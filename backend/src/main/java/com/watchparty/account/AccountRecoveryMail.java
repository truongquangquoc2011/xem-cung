package com.watchparty.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;

final class AccountRecoveryMail implements AutoCloseable {
    private final ObjectMapper json;
    private final URI origin;
    private final String key;
    private final String from;
    private final Path outbox;
    private final HttpClient http;
    private final ThreadPoolExecutor queue;

    AccountRecoveryMail(ObjectMapper json, boolean production, String publicOrigin, String key, String from,
                        String localOutbox) {
        this.json = json;
        this.key = key;
        this.from = from;
        this.outbox = !production && !localOutbox.isBlank() ? Path.of(localOutbox).toAbsolutePath() : null;
        boolean active = outbox != null || !key.isBlank() && !from.isBlank();
        origin = active ? checkedOrigin(publicOrigin, production) : null;
        http = active && outbox == null ? HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build() : null;
        queue = http == null ? null : new ThreadPoolExecutor(1, 1, 0L, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(32), task -> { Thread t = new Thread(task, "account-mail"); t.setDaemon(true); return t; });
    }

    boolean available() { return origin != null; }

    void send(String recipient, String username, String token, boolean verification) {
        String link = origin.resolve("/#account-" + (verification ? "verify" : "reset") + "=" + username + "." + token).toString();
        String subject = verification ? "Xác minh email khôi phục Xem Cùng" : "Đặt lại mật khẩu Xem Cùng";
        String body = "Tài khoản: " + username + "\n\n" + subject + ":\n" + link
            + "\n\nLiên kết chỉ dùng một lần và hết hạn sau "
            + (verification ? "30" : "15") + " phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.";
        if (outbox != null) {
            try {
                Files.createDirectories(outbox, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
                Path file = Files.createTempFile(outbox, "xem-cung-", ".txt",
                    PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
                Files.writeString(file, "To: " + recipient + "\nSubject: " + subject + "\n\n" + body);
            } catch (IOException | UnsupportedOperationException e) { failure(); }
            return;
        }
        try {
            queue.execute(() -> {
                try {
                    HttpRequest request = HttpRequest.newBuilder(URI.create("https://api.resend.com/emails"))
                        .timeout(Duration.ofSeconds(5)).header("Authorization", "Bearer " + key)
                        .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                            json.writeValueAsString(Map.of("from", from, "to", List.of(recipient), "subject", subject, "text", body))))
                        .build();
                    if (http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode() / 100 != 2) failure();
                } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                catch (IOException | RuntimeException e) { failure(); }
            });
        } catch (RejectedExecutionException e) { failure(); }
    }

    private static void failure() { System.getLogger(AccountRecoveryMail.class.getName()).log(System.Logger.Level.WARNING,
        "Account recovery email could not be sent."); }

    private static URI checkedOrigin(String value, boolean production) {
        URI url = URI.create(value);
        boolean loopback = "http".equals(url.getScheme())
            && ("localhost".equals(url.getHost()) || "127.0.0.1".equals(url.getHost()));
        if (url.getHost() == null || url.getRawUserInfo() != null || url.getRawQuery() != null || url.getRawFragment() != null
            || !url.getPath().matches("/?") || !("https".equals(url.getScheme()) || !production && loopback))
            throw new IllegalArgumentException("Invalid account public origin");
        return url;
    }

    @Override public void close() { if (queue != null) queue.shutdownNow(); }
}
