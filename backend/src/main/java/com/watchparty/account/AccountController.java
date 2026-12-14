package com.watchparty.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.*;

@RestController
@ConditionalOnProperty(name = "app.accounts.enabled", havingValue = "true")
@RequestMapping("/api/account")
public class AccountController {
    private static final String COOKIE = "xemcung_session";
    private static final Duration SESSION_AGE = Duration.ofDays(7);
    private static final SecureRandom RANDOM = new SecureRandom();
    private final AccountStorage storage;
    private final Map<String, Session> tokens = new HashMap<>();
    private final AccountRateLimit rateLimit = new AccountRateLimit(Clock.systemUTC());
    private final byte[] dummySalt = random(16);

    @Autowired
    public AccountController(ObjectMapper json,
            @Value("${app.accounts.file:${user.home}/.xem-cung/accounts.json}") String location,
            @Value("${app.accounts.jdbc-url:${APP_ACCOUNTS_JDBC_URL:}}") String jdbcUrl,
            @Value("${app.accounts.jdbc-username:${APP_ACCOUNTS_JDBC_USERNAME:}}") String dbUsername,
            @Value("${app.accounts.jdbc-password:${APP_ACCOUNTS_JDBC_PASSWORD:}}") String dbPassword,
            @Value("${app.accounts.production:false}") boolean production) throws IOException {
        if (production && (jdbcUrl.isBlank() || dbUsername.isBlank() || dbPassword.isBlank())) {
            throw new IllegalStateException("Production account storage requires dedicated PostgreSQL credentials");
        }
        storage = jdbcUrl.isBlank() ? AccountStorage.local(json, location)
                : AccountStorage.postgres(json, jdbcUrl, dbUsername, dbPassword);
    }

    AccountController(ObjectMapper json, String location) throws IOException {
        this(json, location, "", "", "", false);
    }

    @PreDestroy
    public void closeStorage() { storage.close(); }

    public record Credentials(String username, String password) {}
    public record Progress(String movieId, String title, String poster, String backdrop, int epIndex, String epName,
                           boolean multiEpisode, double position, double duration, long updatedAt) {}
    public record SavedMovie(String movieId, String title, String poster, long savedAt) {}
    public record Update(String username, String kind, String movieId, Progress progress, SavedMovie movie) {}
    public record Library(String username, List<Progress> progress, List<SavedMovie> watchLater) {}
    public record Account(String salt, String hash, Map<String, Progress> progress, Map<String, SavedMovie> later) {}
    public record Database(Map<String, Account> accounts) {}
    private record Session(String username, long expires) {}

    @GetMapping("/session")
    public synchronized Library session(@CookieValue(name = COOKIE, required = false) String token,
                                        HttpServletResponse response) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        String username = owner(token);
        return username == null ? new Library(null, List.of(), List.of()) : library(username);
    }

    @PostMapping("/register")
    public synchronized Library register(@RequestHeader("X-XemCung-Account") String header, @RequestBody Credentials input,
            @CookieValue(name = COOKIE, required = false) String token, HttpServletRequest request, HttpServletResponse response)
            throws IOException {
        String username = normalized(input.username());
        String password = input.password();
        if (!username.matches("[a-z0-9._-]{3,32}") || password == null || password.length() < 8 || password.length() > 128)
            throw invalid();
        limit("register", request, username);
        if (storage.find(username) != null) throw duplicate();
        byte[] salt = random(16);
        Account created = new Account(encode(salt), encode(derive(password, salt)), Map.of(), Map.of());
        if (!storage.replace(username, null, created)) throw duplicate();
        signIn(username, token, request, response);
        return library(username);
    }

    @PostMapping("/login")
    public synchronized Library login(@RequestHeader("X-XemCung-Account") String header, @RequestBody Credentials input,
            @CookieValue(name = COOKIE, required = false) String token, HttpServletRequest request, HttpServletResponse response) throws IOException {
        String username = normalized(input.username());
        if (!username.matches("[a-z0-9._-]{3,32}") || input.password() == null || input.password().length() > 128) throw invalid();
        limit("login", request, username);
        Account account = storage.find(username);
        byte[] computed = derive(input.password(), account == null ? dummySalt : Base64.getDecoder().decode(account.salt()));
        if (account == null || !MessageDigest.isEqual(computed, Base64.getDecoder().decode(account.hash())))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sai tên đăng nhập hoặc mật khẩu.");
        signIn(username, token, request, response);
        return library(username);
    }

    @PostMapping("/logout")
    public synchronized Library logout(@RequestHeader("X-XemCung-Account") String header,
            @CookieValue(name = COOKIE, required = false) String token, HttpServletRequest request, HttpServletResponse response) {
        tokens.remove(token);
        cookie("", Duration.ZERO, request, response);
        return new Library(null, List.of(), List.of());
    }

    @PostMapping("/library")
    public synchronized Library update(@RequestHeader("X-XemCung-Account") String header, @RequestBody Update input,
            @CookieValue(name = COOKIE, required = false) String token, HttpServletResponse response) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        String username = owner(token);
        if (username == null || !username.equals(input.username()))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Bạn cần đăng nhập lại.");
        String id = input.movieId();
        if (id == null || id.isBlank() || id.length() > 300 || input.kind() == null) throw invalid();
        for (int i = 0; i < 4; i++) {
            Account current = storage.find(username);
            if (current == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Bạn cần đăng nhập lại.");
            Account next = apply(current, id, input);
            if (next.equals(current) || storage.replace(username, current, next)) return library(username);
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Dữ liệu vừa thay đổi, vui lòng thử lại.");
    }

    private Account apply(Account current, String id, Update input) {
        Map<String, Progress> progress = new HashMap<>(current.progress());
        Map<String, SavedMovie> later = new HashMap<>(current.later());
        long now = System.currentTimeMillis();
        switch (input.kind()) {
            case "save-progress" -> {
                Progress p = input.progress();
                if (p == null || p.epIndex() < 0 || p.epIndex() > 10_000 || !validTime(p.position()) || !validTime(p.duration()))
                    throw invalid();
                progress.put(id, new Progress(id, bounded(p.title(), 300), bounded(p.poster(), 1500), bounded(p.backdrop(), 1500),
                        p.epIndex(), bounded(p.epName(), 150), p.multiEpisode(), p.position(), p.duration(), now));
                trim(progress, Comparator.comparingLong(Progress::updatedAt), 30);
            }
            case "remove-progress" -> progress.remove(id);
            case "save-later" -> {
                SavedMovie m = input.movie();
                if (m == null) throw invalid();
                later.put(id, new SavedMovie(id, bounded(m.title(), 300), bounded(m.poster(), 1500), now));
                trim(later, Comparator.comparingLong(SavedMovie::savedAt), 200);
            }
            case "remove-later" -> later.remove(id);
            default -> throw invalid();
        }
        return new Account(current.salt(), current.hash(), progress, later);
    }

    private Library library(String username) throws IOException {
        Account account = storage.find(username);
        if (account == null) return new Library(null, List.of(), List.of());
        return new Library(username, account.progress().values().stream().sorted(Comparator.comparingLong(Progress::updatedAt).reversed()).toList(),
                account.later().values().stream().sorted(Comparator.comparingLong(SavedMovie::savedAt).reversed()).toList());
    }

    private void limit(String operation, HttpServletRequest request, String username) {
        if (!rateLimit.allow(operation, request.getRemoteAddr(), username))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Thử quá nhiều lần. Vui lòng chờ.");
    }

    private static ResponseStatusException duplicate() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Tên đăng nhập đã tồn tại.");
    }

    private String owner(String token) {
        if (token == null) return null;
        Session s = tokens.get(token);
        if (s == null) return null;
        if (s.expires() > System.currentTimeMillis()) return s.username();
        tokens.remove(token);
        return null;
    }

    private void signIn(String username, String previousToken, HttpServletRequest request, HttpServletResponse response) {
        long now = System.currentTimeMillis();
        tokens.values().removeIf(s -> s.expires() <= now);
        tokens.remove(previousToken);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(random(32));
        tokens.put(token, new Session(username, now + SESSION_AGE.toMillis()));
        cookie(token, SESSION_AGE, request, response);
    }

    private void cookie(String token, Duration maxAge, HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(COOKIE, token)
                .httpOnly(true).secure(storage.secureCookie() || request.isSecure()).sameSite("Strict").path("/api/account").maxAge(maxAge).build().toString());
    }

    private static String normalized(String value) { return value == null ? "" : value.trim().toLowerCase(Locale.ROOT); }
    private static boolean validTime(double value) { return Double.isFinite(value) && value >= 0 && value <= 604_800; }
    private static String bounded(String value, int max) { return value == null ? "" : value.substring(0, Math.min(value.length(), max)); }
    private static String encode(byte[] b) { return Base64.getEncoder().encodeToString(b); }
    private static byte[] random(int size) { byte[] b = new byte[size]; RANDOM.nextBytes(b); return b; }
    private static byte[] derive(String password, byte[] salt) {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 600_000, 256);
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); }
        catch (Exception e) { throw new IllegalStateException("Password hashing unavailable", e); }
        finally { spec.clearPassword(); }
    }
    private static <T> void trim(Map<String, T> map, Comparator<T> byTime, int limit) {
        map.entrySet().stream().sorted(Map.Entry.comparingByValue(byTime.reversed())).skip(limit)
            .map(Map.Entry::getKey).toList().forEach(map::remove);
    }
    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Dữ liệu không hợp lệ."); }
}
