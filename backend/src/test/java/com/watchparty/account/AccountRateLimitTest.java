package com.watchparty.account;

import org.junit.jupiter.api.Test;
import java.time.*;
import static org.junit.jupiter.api.Assertions.*;

class AccountRateLimitTest {
    @Test void limitsRepeatedAttemptsAndAllowsRetryAfterWindow() {
        var clock = new Clock() {
            Instant time = Instant.EPOCH;
            public Instant instant() { return time; }
            public ZoneId getZone() { return ZoneOffset.UTC; }
            public Clock withZone(ZoneId zone) { return this; }
        };
        var limiter = new AccountRateLimit(clock);
        for (int i = 0; i < 10; i++) assertTrue(limiter.allow("login", "test-peer", "demo"));
        assertFalse(limiter.allow("login", "test-peer", "demo"));
        assertTrue(limiter.allow("login", "test-peer", "other"));
        clock.time = clock.time.plus(Duration.ofMinutes(10));
        assertTrue(limiter.allow("login", "test-peer", "demo"));
    }
}
