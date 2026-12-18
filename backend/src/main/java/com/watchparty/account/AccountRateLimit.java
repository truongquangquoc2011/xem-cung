package com.watchparty.account;

import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

final class AccountRateLimit {
    private static final long WINDOW_MS = Duration.ofMinutes(10).toMillis();
    private final Clock clock;
    private final Map<String, Bucket> buckets = new LinkedHashMap<>();
    private record Bucket(long until, int count) {}

    AccountRateLimit(Clock clock) { this.clock = clock; }

    synchronized boolean allow(String operation, String peer, String username) {
        long now = clock.millis();
        buckets.entrySet().removeIf(e -> e.getValue().until() <= now);
        if (buckets.size() >= 10_000) return false;
        if ("web-visit".equals(operation))
            return take("web-visit:global", 2000, now) && take("web-visit:peer:" + peer, 40, now);
        int serverLimit = "register".equals(operation) ? 80 : 600;
        int peerLimit = "register".equals(operation) ? 15 : 100;
        boolean outboundMail = "forgot-password".equals(operation) || "link-email".equals(operation);
        return take(operation + ":global", outboundMail ? 80 : serverLimit, now)
                && take(operation + ":peer:" + peer, outboundMail ? 12 : peerLimit, now)
                && take(operation + ":pair:" + peer + ":" + username, outboundMail ? 4 : 10, now)
                && (!outboundMail || take(operation + ":account:" + username, 4, now));
    }

    private boolean take(String key, int limit, long now) {
        Bucket current = buckets.get(key);
        if (current != null && current.count() >= limit) return false;
        buckets.put(key, current == null ? new Bucket(now + WINDOW_MS, 1) : new Bucket(current.until(), current.count() + 1));
        return true;
    }
}
