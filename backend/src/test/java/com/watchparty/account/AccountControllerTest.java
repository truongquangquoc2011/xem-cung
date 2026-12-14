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
}
