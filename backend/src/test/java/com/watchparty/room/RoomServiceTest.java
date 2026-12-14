package com.watchparty.room;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;

class RoomServiceTest {

    private static final VideoSource VIDEO = new VideoSource("youtube", "abcdefghijk", "Test video");
    private static final long ONE_MINUTE = 60_000L;

    @Test
    void startsWithoutAnyDefaultRooms() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.registerBean(RoomService.class, () -> new RoomService());
            context.refresh();
            assertTrue(context.getBean(RoomService.class).listDiscoverableRooms().isEmpty());
        }
    }

    @Test
    void keepsRoomWithMembersWhileVideoIsPlaying() {
        RoomService service = new RoomService();
        Room room = service.create("Đang xem", null);
        long startedAt = System.currentTimeMillis();
        room.join("session-1", "Người xem");
        room.control(new Requests.Control("load", 0.0, VIDEO), startedAt);

        service.cleanup(startedAt + 46 * ONE_MINUTE);

        assertTrue(service.find(room.getId()).isPresent());
    }

    @Test
    void removesRoomAfterLongInactivityWhenPlaybackIsPaused() {
        RoomService service = new RoomService();
        Room room = service.create("Đã dừng", null);
        long startedAt = System.currentTimeMillis();
        room.join("session-1", "Người xem");
        room.control(new Requests.Control("load", 0.0, VIDEO), startedAt);
        room.control(new Requests.Control("pause", 0.0, null), startedAt + ONE_MINUTE);

        service.cleanup(startedAt + 46 * ONE_MINUTE);

        assertFalse(service.find(room.getId()).isPresent());
    }
}
