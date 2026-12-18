package com.watchparty.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AccountControllerTest {
    @TempDir Path directory;
    private final ObjectMapper json = new ObjectMapper();

    private MockMvc app(Path file) throws Exception {
        return MockMvcBuilders.standaloneSetup(new AccountController(json, file.toString())).build();
    }

    private ResultActions submit(MockMvc app, String route, Object payload, Cookie... cookies) throws Exception {
        var request = post("/api/account/" + route).header("X-XemCung-Account", "1")
                .contentType(APPLICATION_JSON).content(json.writeValueAsBytes(payload));
        if (cookies.length > 0) request.cookie(cookies);
        return app.perform(request);
    }

    private Cookie session(ResultActions result) throws Exception {
        var response = result.andExpect(status().isOk()).andReturn().getResponse();
        String header = response.getHeader(HttpHeaders.SET_COOKIE);
        assertThat(header).contains("HttpOnly", "SameSite=Strict", "Path=/api/account");
        return new Cookie("xemcung_session", header.split(";", 2)[0].split("=", 2)[1]);
    }

    @Test void visitTotalIsPublicReadOnlyOnGetAndPersistsAcrossRestart() throws Exception {
        Path file = directory.resolve("accounts.json");
        MockMvc server = app(file);
        String route = "/api/account/web-visits";
        server.perform(get(route)).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(0));
        server.perform(post(route)).andExpect(status().isBadRequest());
        for (int expected : new int[] {1, 2}) {
            server.perform(post(route).header("X-XemCung-Visit", "1"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(expected));
        }
        server.perform(get(route)).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(2));
        app(file).perform(get(route)).andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.total").value(2));
        assertThat(file).doesNotExist();
    }

    @Test void syncsAcrossSessionsAndRestartWithoutLeakingAcrossAccounts() throws Exception {
        Path file = directory.resolve("accounts.json");
        MockMvc server = app(file);
        Map<String, String> a = Map.of("username", "khoa-test", "password", "local-only-test-pass");
        Cookie first = session(submit(server, "register", a));
        submit(server, "login", Map.of("username", "khoa-test", "password", "wrong-password"))
                .andExpect(status().isUnauthorized());
        var saveLater = Map.of("username", "khoa-test", "kind", "save-later", "movieId", "example",
                "movie", Map.of("title", "Demo movie"));
        var saveProgress = Map.of("username", "khoa-test", "kind", "save-progress", "movieId", "example",
                "progress", Map.of("title", "Demo movie", "epIndex", 4, "position", 1260, "duration", 2500));
        submit(server, "library", saveLater).andExpect(status().isUnauthorized());
        server.perform(post("/api/account/library").cookie(first).contentType(APPLICATION_JSON)
                .content(json.writeValueAsBytes(saveLater))).andExpect(status().isBadRequest());
        submit(server, "library", saveLater, first).andExpect(status().isOk());
        submit(server, "library", saveProgress, first).andExpect(status().isOk());
        Cookie second = session(submit(server, "login", a));
        server.perform(get("/api/account/session").cookie(second)).andExpect(status().isOk())
                .andExpect(jsonPath("$.watchLater[0].movieId").value("example"))
                .andExpect(jsonPath("$.progress[0].epIndex").value(4))
                .andExpect(jsonPath("$.progress[0].position").value(1260));

        Cookie other = session(submit(server, "register", Map.of("username", "other-test", "password", "another-test-pass")));
        server.perform(get("/api/account/session").cookie(other)).andExpect(status().isOk())
                .andExpect(jsonPath("$.watchLater").isEmpty()).andExpect(jsonPath("$.progress").isEmpty());
        submit(server, "library", saveLater, other).andExpect(status().isUnauthorized());
        submit(server, "logout", Map.of(), first).andExpect(status().isOk());
        submit(server, "library", saveLater, first).andExpect(status().isUnauthorized());
        assertThat(Files.readString(file)).doesNotContain(a.get("password"));

        MockMvc restarted = app(file);
        Cookie afterRestart = session(submit(restarted, "login", a));
        restarted.perform(get("/api/account/session").cookie(afterRestart))
                .andExpect(jsonPath("$.progress[0].position").value(1260));
        submit(restarted, "library", Map.of("username", "khoa-test", "kind", "remove-later", "movieId", "example"), afterRestart)
                .andExpect(status().isOk()).andExpect(jsonPath("$.watchLater").isEmpty());
    }

    @Test void favoritesKeepOldAccountsReadableAndArePrivateAcrossSessions() throws Exception {
        Path file = directory.resolve("favorites.json");
        MockMvc server = app(file);
        var owner = Map.of("username", "owner-test", "password", "local-only-test-pass");
        Cookie first = session(submit(server, "register", owner));
        // Empty favorites are omitted from stored JSON, matching a pre-feature account.
        assertThat(Files.readString(file)).doesNotContain("favorites");
        server = app(file);
        first = session(submit(server, "login", owner));
        var save = Map.of("username", "owner-test", "movieId", "example",
                "kind", "save-favorite", "movie", Map.of("title", "Demo movie"));
        submit(server, "library", save).andExpect(status().isUnauthorized());
        submit(server, "library", save, first).andExpect(status().isOk())
                .andExpect(jsonPath("$.favorites[0].movieId").value("example"))
                .andExpect(jsonPath("$.watchLater").isEmpty());
        Cookie second = session(submit(server, "login", owner));
        server.perform(get("/api/account/session").cookie(second))
                .andExpect(jsonPath("$.favorites[0].title").value("Demo movie"));
        Cookie other = session(submit(server, "register", Map.of("username", "other-user", "password", "only-test-password")));
        submit(server, "library", save, other).andExpect(status().isUnauthorized());
        server.perform(get("/api/account/session").cookie(other)).andExpect(jsonPath("$.favorites").isEmpty());
        Cookie changed = session(submit(server, "change-password", Map.of(
                "currentPassword", owner.get("password"), "newPassword", "new-local-test-password"), first));
        submit(server, "library", Map.of("username", "owner-test", "movieId", "example",
                "kind", "save-later", "movie", Map.of("title", "Demo movie")), changed)
                .andExpect(jsonPath("$.favorites[0].movieId").value("example"));
        submit(server, "library", Map.of("username", "owner-test", "movieId", "example",
                "kind", "remove-favorite"), changed).andExpect(status().isOk())
                .andExpect(jsonPath("$.favorites").isEmpty())
                .andExpect(jsonPath("$.watchLater[0].movieId").value("example"));
    }

    @Test void changesPasswordAndRecoversOnlyThroughVerifiedEmailWithSingleUseLinks() throws Exception {
        Path store = directory.resolve("accounts.json");
        Path mailbox = directory.resolve("mail");
        var controller = new AccountController(json, store.toString(), "", "", "", false,
                "http://localhost:5175", "", "", mailbox.toString());
        MockMvc server = MockMvcBuilders.standaloneSetup(controller).build();
        String username = "demo-account";
        String firstPassword = "first-pass-123";
        String newPassword = "second-pass-123";
        Cookie first = session(submit(server, "register", Map.of("username", username, "password", firstPassword)));
        Cookie other = session(submit(server, "login", Map.of("username", username, "password", firstPassword)));
        submit(server, "change-password", Map.of("currentPassword", "wrong-password", "newPassword", newPassword), first)
                .andExpect(status().isUnauthorized());
        Cookie changed = session(submit(server, "change-password",
                Map.of("currentPassword", firstPassword, "newPassword", newPassword), first));
        server.perform(get("/api/account/session").cookie(other)).andExpect(jsonPath("$.username").doesNotExist());
        submit(server, "login", Map.of("username", username, "password", firstPassword)).andExpect(status().isUnauthorized());

        submit(server, "forgot-password", Map.of("username", username)).andExpect(status().isOk());
        assertThat(Files.exists(mailbox)).isFalse();
        submit(server, "link-email", Map.of("currentPassword", newPassword, "email", "demo@example.test"), changed)
                .andExpect(status().isOk()).andExpect(jsonPath("$.emailVerified").value(false));
        String verify = tokenFrom(mailbox, "verify", username);
        assertThat(Files.readString(store)).doesNotContain(verify);
        Map<String, String> verification = Map.of("username", username, "token", verify);
        submit(server, "verify-email", verification).andExpect(status().isUnauthorized());
        submit(server, "verify-email", verification, changed).andExpect(status().isOk()).andExpect(jsonPath("$.emailVerified").value(true));
        submit(server, "verify-email", verification, changed).andExpect(status().isGone());

        submit(server, "library", Map.of("username", username, "kind", "save-later", "movieId", "movie",
                "movie", Map.of("title", "Movie")), changed).andExpect(status().isOk());
        submit(server, "forgot-password", Map.of("username", username)).andExpect(status().isOk());
        String reset = tokenFrom(mailbox, "reset", username);
        assertThat(Files.readString(store)).doesNotContain(reset);
        String resetPassword = "final-pass-123";
        var resetBody = Map.of("username", username, "token", reset, "newPassword", resetPassword);

        // A valid link survives a restart; it cannot be reused after the first reset.
        var restarted = MockMvcBuilders.standaloneSetup(new AccountController(json, store.toString(), "", "", "", false,
                "http://localhost:5175", "", "", mailbox.toString())).build();
        submit(restarted, "reset-password", resetBody).andExpect(status().isOk());
        submit(restarted, "reset-password", resetBody).andExpect(status().isGone());
        submit(restarted, "login", Map.of("username", username, "password", newPassword)).andExpect(status().isUnauthorized());
        submit(restarted, "login", Map.of("username", username, "password", resetPassword))
                .andExpect(status().isOk()).andExpect(jsonPath("$.watchLater[0].movieId").value("movie"))
                .andExpect(jsonPath("$.emailVerified").value(true));
    }

    @Test void roomDirectoryRequiresSessionAndIdentifiesLockedRoomsWithoutDisclosingPin() throws Exception {
        var rooms = new com.watchparty.room.RoomService();
        var publicRoom = rooms.create("Room open for everyone with a link", null);
        var pinRoom = rooms.create("PIN protected room", "1234");
        var accounts = new AccountController(json, rooms, directory.resolve("rooms.json").toString(),
                "", "", "", false, "", "", "", "");
        var server = MockMvcBuilders.standaloneSetup(accounts).build();
        server.perform(get("/api/account/rooms")).andExpect(status().isUnauthorized());
        var signedIn = session(submit(server, "register", Map.of("username", "room-guest", "password", "room-test-123")));
        server.perform(get("/api/account/rooms").cookie(signedIn))
                .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.id == '%s')].hasPin", publicRoom.getId()).value(org.hamcrest.Matchers.contains(false)))
                .andExpect(jsonPath("$[?(@.id == '%s')].hasPin", pinRoom.getId()).value(org.hamcrest.Matchers.contains(true)))
                .andExpect(jsonPath("$[*].pin").isEmpty())
                .andExpect(jsonPath("$[*].hostToken").isEmpty());
        assertThat(rooms.find(pinRoom.getId())).isPresent();
        submit(server, "logout", Map.of(), signedIn).andExpect(status().isOk());
        server.perform(get("/api/account/rooms").cookie(signedIn)).andExpect(status().isUnauthorized());
    }

    private static String tokenFrom(Path mailbox, String kind, String username) throws Exception {
        try (var paths = Files.list(mailbox)) {
            for (Path path : paths.toList()) {
                var matcher = java.util.regex.Pattern.compile("#account-" + kind + "=" + username + "\\.(?<token>[A-Za-z0-9_-]{43})")
                        .matcher(Files.readString(path));
                if (matcher.find()) return matcher.group("token");
            }
        }
        throw new AssertionError("Message not found");
    }
}
