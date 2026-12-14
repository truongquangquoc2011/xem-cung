package com.watchparty.config;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.WebSocketHandlerDecorator;

/** Giữ kết nối thực để máy chủ có thể ngắt người được mời ra, kể cả khi họ không dùng giao diện chuẩn. */
@Component
public class RoomSocketSessions {
    private static final CloseStatus REMOVED = new CloseStatus(4001, "Removed by room host");
    private final Map<String, WebSocketSession> sessions = new ConcurrentHashMap<>();

    WebSocketHandler decorate(WebSocketHandler delegate) {
        return new WebSocketHandlerDecorator(delegate) {
            @Override
            public void afterConnectionEstablished(WebSocketSession session) throws Exception {
                sessions.put(session.getId(), session);
                try {
                    super.afterConnectionEstablished(session);
                } catch (Exception ex) {
                    sessions.remove(session.getId(), session);
                    throw ex;
                }
            }

            @Override
            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) throws Exception {
                sessions.remove(session.getId(), session);
                super.afterConnectionClosed(session, status);
            }
        };
    }

    public void closeRemovedViewer(String sessionId) {
        WebSocketSession session = sessions.get(sessionId);
        if (session == null || !session.isOpen()) return;
        try {
            session.close(REMOVED);
        } catch (IOException e) {
            LoggerFactory.getLogger(RoomSocketSessions.class).warn("Could not close a removed room socket", e);
        }
    }
}
