package com.watchparty.room;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"server.address=127.0.0.1", "app.accounts.enabled=false"})
class RoomModerationIntegrationTest {
    @LocalServerPort int port;
    @Autowired RoomService rooms;

    @Test
    void onlyCurrentHostCanRemoveViewerAndOtherConnectionsStayOpen() throws Exception {
        Room room = rooms.create("Moderation test", null);
        try (var host = new Viewer(port); var guest = new Viewer(port); var other = new Viewer(port)) {
            host.join(room.getId(), "Host", room.getHostToken());
            guest.join(room.getId(), "Guest", "");
            other.join(room.getId(), "Other", "");
            String guestId = room.members().stream().filter(m -> m.name().equals("Guest")).findFirst().orElseThrow().id();
            String hostId = room.members().stream().filter(Member::host).findFirst().orElseThrow().id();
            guest.remove(room.getId(), hostId);
            assertThat(guest.waitFor("Chỉ chủ phòng")).contains("quyền mời");
            host.remove(room.getId(), hostId);
            assertThat(host.waitFor("chính mình")).contains("chính mình");
            assertThat(room.memberCount()).isEqualTo(3);

            host.remove(room.getId(), guestId);
            assertThat(guest.closed.get(5, TimeUnit.SECONDS)).isEqualTo(4001);
            assertThat(other.waitFor("Guest đã được mời ra")).contains("Guest đã được mời ra");
            assertThat(room.members()).extracting(Member::name).containsExactly("Host", "Other");
            assertThat(other.closed).isNotCompleted();
            assertThat(host.closed).isNotCompleted();
        }
    }

    private static final class Viewer implements WebSocket.Listener, AutoCloseable {
        private final WebSocket socket;
        private final BlockingQueue<String> frames = new LinkedBlockingQueue<>();
        private final StringBuilder message = new StringBuilder();
        private final CompletableFuture<Integer> closed = new CompletableFuture<>();

        Viewer(int port) throws Exception {
            socket = HttpClient.newHttpClient().newWebSocketBuilder()
                    .connectTimeout(Duration.ofSeconds(4)).subprotocols("v12.stomp")
                    .buildAsync(URI.create("ws://127.0.0.1:" + port + "/ws"), this).get(5, TimeUnit.SECONDS);
            send("CONNECT\naccept-version:1.2\nhost:localhost\nheart-beat:0,0\n\n");
            waitFor("CONNECTED");
        }

        void join(String roomId, String name, String hostToken) throws Exception {
            send("SUBSCRIBE\nid:snapshot\ndestination:/user/queue/snapshot\n\n");
            send("SUBSCRIBE\nid:errors\ndestination:/user/queue/errors\n\n");
            send("SUBSCRIBE\nid:room\ndestination:/topic/room/" + roomId + "\n\n");
            send("SEND\ndestination:/app/room/" + roomId + "/join\ncontent-type:application/json\n\n"
                    + "{\"name\":\"" + name + "\",\"hostToken\":\"" + hostToken + "\"}");
            waitFor("subscription:snapshot");
        }

        void remove(String roomId, String memberId) {
            send("SEND\ndestination:/app/room/" + roomId + "/members/remove\ncontent-type:application/json\n\n"
                    + "{\"memberId\":\"" + memberId + "\"}");
        }

        String waitFor(String needle) throws Exception {
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (System.nanoTime() < deadline) {
                String value = frames.poll(100, TimeUnit.MILLISECONDS);
                if (value != null && value.contains(needle)) return value;
            }
            throw new AssertionError("Did not receive STOMP frame containing " + needle);
        }

        private void send(String value) {
            socket.sendText(value + '\0', true).join();
        }

        @Override public void onOpen(WebSocket webSocket) { webSocket.request(1); }
        @Override public java.util.concurrent.CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            message.append(data);
            if (last) {
                frames.add(message.toString());
                message.setLength(0);
            }
            webSocket.request(1);
            return null;
        }
        @Override public java.util.concurrent.CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            closed.complete(statusCode);
            return null;
        }

        @Override public void close() { socket.abort(); }
    }
}
