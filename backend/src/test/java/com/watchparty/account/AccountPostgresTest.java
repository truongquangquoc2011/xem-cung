package com.watchparty.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import java.util.Map;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class AccountPostgresTest {
    @Test
    void productionDoesNotFallBackToLocalFile() {
        assertThrows(IllegalStateException.class,
                () -> new AccountController(new ObjectMapper(), "unused.json", "", "", "", true));
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "XEMCUNG_TEST_POSTGRES_URL", matches = "^jdbc:postgresql://127\\.0\\.0\\.1:.*$")
    void persistsBetweenInstancesAndRejectsConcurrentOverwrite() throws Exception {
        var mapper = new ObjectMapper();
        String url = System.getenv("XEMCUNG_TEST_POSTGRES_URL");
        String user = System.getenv("XEMCUNG_TEST_POSTGRES_USER");
        String password = System.getenv("XEMCUNG_TEST_POSTGRES_PASSWORD");
        String id = "test-" + UUID.randomUUID().toString().substring(0, 18);
        var original = new AccountController.Account("fixture-salt", "fixture-hash", Map.of(), Map.of());
        var changed = new AccountController.Account("fixture-salt", "fixture-hash", Map.of(),
                Map.of("demo", new AccountController.SavedMovie("demo", "Demo", "", 1L)));
        try (var store = AccountStorage.postgres(mapper, url, user, password)) {
            assertTrue(store.secureCookie());
            assertTrue(store.replace(id, null, original));
            assertFalse(store.replace(id, null, original));
            assertTrue(store.replace(id, original, changed));
        }
        try (var restarted = AccountStorage.postgres(mapper, url, user, password)) {
            assertEquals(changed, restarted.find(id));
            assertFalse(restarted.replace(id, original, original));
        }
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "XEMCUNG_TEST_POSTGRES_URL", matches = "^jdbc:postgresql://127\\.0\\.0\\.1:.*$")
    void visitIncrementsAreAtomicAndPersistAfterRestart() throws Exception {
        var mapper = new ObjectMapper();
        String url = System.getenv("XEMCUNG_TEST_POSTGRES_URL");
        String user = System.getenv("XEMCUNG_TEST_POSTGRES_USER");
        String password = System.getenv("XEMCUNG_TEST_POSTGRES_PASSWORD");
        long before;
        var workers = java.util.concurrent.Executors.newFixedThreadPool(4);
        try (var store = AccountStorage.postgres(mapper, url, user, password)) {
            before = store.visits(false);
            var results = workers.invokeAll(java.util.Collections.<java.util.concurrent.Callable<Long>>nCopies(12,
                    () -> store.visits(true)));
            var totals = new java.util.HashSet<Long>();
            for (var result : results) totals.add(result.get());
            assertEquals(12, totals.size());
            assertEquals(before + 12, store.visits(false));
        } finally {
            workers.shutdownNow();
        }
        try (var restarted = AccountStorage.postgres(mapper, url, user, password)) {
            assertEquals(before + 12, restarted.visits(false));
        }
    }

}
