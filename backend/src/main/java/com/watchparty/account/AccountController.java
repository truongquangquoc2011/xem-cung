package com.watchparty.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.watchparty.room.Room.RoomSummary;
import com.watchparty.room.RoomService;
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
import java.nio.charset.StandardCharsets;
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
    private final RoomService rooms;
    private final AccountRecoveryMail mail;
    private final Map<String, Session> tokens = new HashMap<>();
    private final AccountRateLimit rateLimit = new AccountRateLimit(Clock.systemUTC());
    private final AccountRateLimit visitRateLimit = new AccountRateLimit(Clock.systemUTC());
    private final byte[] dummySalt = random(16);

    @Autowired
    public AccountController(ObjectMapper json, RoomService rooms,
            @Value("${app.accounts.file:${user.home}/.xem-cung/accounts.json}") String location,
            @Value("${app.accounts.jdbc-url:${APP_ACCOUNTS_JDBC_URL:}}") String jdbcUrl,
            @Value("${app.accounts.jdbc-username:${APP_ACCOUNTS_JDBC_USERNAME:}}") String dbUsername,
            @Value("${app.accounts.jdbc-password:${APP_ACCOUNTS_JDBC_PASSWORD:}}") String dbPassword,
            @Value("${app.accounts.production:false}") boolean production,
            @Value("${APP_ACCOUNTS_PUBLIC_ORIGIN:}") String publicOrigin,
            @Value("${APP_ACCOUNTS_MAIL_API_KEY:}") String mailKey,
            @Value("${APP_ACCOUNTS_MAIL_FROM:}") String mailFrom,
            @Value("${APP_ACCOUNTS_LOCAL_OUTBOX:}") String localOutbox) throws IOException {
        this.rooms = rooms;
        mail = new AccountRecoveryMail(json, production, publicOrigin, mailKey, mailFrom, localOutbox);
        if (production && (jdbcUrl.isBlank() || dbUsername.isBlank() || dbPassword.isBlank())) {
            throw new IllegalStateException("Production account storage requires dedicated PostgreSQL credentials");
        }
        storage = jdbcUrl.isBlank() ? AccountStorage.local(json, location)
                : AccountStorage.postgres(json, jdbcUrl, dbUsername, dbPassword);
    }

    AccountController(ObjectMapper json, String location, String url, String user, String password,
                      boolean production, String origin, String mailKey, String mailFrom, String outbox) throws IOException {
        this(json, new RoomService(), location, url, user, password, production, origin, mailKey, mailFrom, outbox);
    }

    AccountController(ObjectMapper json, String location, String url, String user, String password, boolean production) throws IOException {
        this(json, location, url, user, password, production, "", "", "", "");
    }

    AccountController(ObjectMapper json, String location) throws IOException {
        this(json, location, "", "", "", false);
    }

    @PreDestroy
    public void closeStorage() { mail.close(); storage.close(); }

    public record Credentials(String username, String password) {}
    public record Progress(String movieId, String title, String poster, String backdrop, int epIndex, String epName,
                           boolean multiEpisode, double position, double duration, long updatedAt) {}
    public record SavedMovie(String movieId, String title, String poster, long savedAt) {}
    public record Update(String username, String kind, String movieId, Progress progress, SavedMovie movie) {}
    public record Library(String username, List<Progress> progress, List<SavedMovie> watchLater, List<SavedMovie> favorites,
                          boolean recoveryAvailable, boolean emailVerified) {}
    public record Account(String salt, String hash, Map<String, Progress> progress, Map<String, SavedMovie> later,
                          @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, SavedMovie> favorites,
                          @JsonInclude(JsonInclude.Include.NON_NULL) String verifiedEmail,
                          @JsonInclude(JsonInclude.Include.NON_NULL) Recovery verify,
                          @JsonInclude(JsonInclude.Include.NON_NULL) Recovery reset) {
        public Account {
            favorites = favorites == null ? Map.of() : Map.copyOf(favorites);
        }
        public Account(String salt, String hash, Map<String, Progress> progress, Map<String, SavedMovie> later) {
            this(salt, hash, progress, later, Map.of(), null, null, null);
        }
    }
    public record Recovery(String digest, long expires, @JsonInclude(JsonInclude.Include.NON_NULL) String email) {}
    public record PasswordChange(String currentPassword, String newPassword) {}
    public record EmailSetup(String currentPassword, String email) {}
    public record RecoveryRequest(String username) {}
    public record RecoveryLink(String username, String token, String newPassword) {}
    public record Database(Map<String, Account> accounts) {}
    private record Session(String username, long expires) {}

    @GetMapping("/session")
    public synchronized Library session(@CookieValue(name = COOKIE, required = false) String token,
                                        HttpServletResponse response) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        String username = owner(token);
        return username == null ? new Library(null, List.of(), List.of(), List.of(), mail.available(), false) : library(username);
    }

    public record VisitTotal(long total) {}

    @GetMapping("/web-visits")
    public VisitTotal webVisits(HttpServletResponse response) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return new VisitTotal(storage.visits(false));
    }

    @PostMapping("/web-visits")
    public VisitTotal recordWebVisit(@RequestHeader("X-XemCung-Visit") String intent, HttpServletRequest request,
                                     HttpServletResponse response) throws IOException {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        if (!"1".equals(intent)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (!visitRateLimit.allow("web-visit", request.getRemoteAddr(), ""))
            return new VisitTotal(storage.visits(false));
        return new VisitTotal(storage.visits(true));
    }

    @GetMapping("/rooms")
    public synchronized List<RoomSummary> openRooms(@CookieValue(name = COOKIE, required = false) String token,
                                                   HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "private, no-store");
        signedIn(token);
        return rooms.listDiscoverableRooms();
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
        return new Library(null, List.of(), List.of(), List.of(), mail.available(), false);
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


    @PostMapping("/change-password")
    public synchronized Library changePassword(@RequestHeader("X-XemCung-Account") String header,
            @RequestBody PasswordChange input, @CookieValue(name = COOKIE, required = false) String token,
            HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireHeader(header);
        String username = signedIn(token);
        limit("password-change", request, username);
        if (!validPassword(input.newPassword()) || Objects.equals(input.currentPassword(), input.newPassword())) throw invalid();
        Account account = storage.find(username);
        verifyPassword(account, input.currentPassword());
        persist(username, account, withPassword(account, input.newPassword()));
        revokeSessions(username);
        signIn(username, token, request, response);
        return library(username);
    }

    @PostMapping("/link-email")
    public synchronized Library linkEmail(@RequestHeader("X-XemCung-Account") String header, @RequestBody EmailSetup input,
            @CookieValue(name = COOKIE, required = false) String token, HttpServletRequest request) throws IOException {
        requireRecovery(header);
        String username = signedIn(token);
        limit("link-email", request, username);
        String email = input.email() == null ? "" : input.email().trim();
        if (!email.matches("[A-Za-z0-9._+%-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,185})\\.[A-Za-z]{2,24}") || email.length() > 254) throw invalid();
        Account account = storage.find(username);
        verifyPassword(account, input.currentPassword());
        if (account.verifiedEmail() != null) throw new ResponseStatusException(HttpStatus.CONFLICT);
        String secret = token();
        Recovery challenge = new Recovery(digest(secret), System.currentTimeMillis() + Duration.ofMinutes(30).toMillis(), email);
        persist(username, account, new Account(account.salt(), account.hash(), account.progress(), account.later(), account.favorites(), null, challenge, null));
        mail.send(email, username, secret, true);
        return library(username);
    }

    @PostMapping("/verify-email")
    public synchronized Library verifyEmail(@RequestHeader("X-XemCung-Account") String header, @RequestBody RecoveryLink input,
            @CookieValue(name = COOKIE, required = false) String token, HttpServletRequest request) throws IOException {
        requireRecovery(header);
        String username = signedIn(token);
        limit("verify-email", request, username);
        Account account = storage.find(username);
        if (!username.equals(normalized(input.username())) || account == null || !matches(account.verify(), input.token()))
            throw invalidLink();
        persist(username, account, new Account(account.salt(), account.hash(), account.progress(), account.later(), account.favorites(),
            account.verify().email(), null, null));
        return library(username);
    }

    @PostMapping("/forgot-password")
    public synchronized Library forgotPassword(@RequestHeader("X-XemCung-Account") String header,
            @RequestBody RecoveryRequest input, HttpServletRequest request) throws IOException {
        requireRecovery(header);
        String username = normalized(input.username());
        if (!validUsername(username)) throw invalid();
        limit("forgot-password", request, username);
        Account account = storage.find(username);
        if (account != null && account.verifiedEmail() != null) {
            long now = System.currentTimeMillis();
            if (account.reset() == null || account.reset().expires() < now + Duration.ofMinutes(14).toMillis()) {
                String secret = token();
                Recovery challenge = new Recovery(digest(secret), now + Duration.ofMinutes(15).toMillis(), null);
                Account next = new Account(account.salt(), account.hash(), account.progress(), account.later(), account.favorites(),
                    account.verifiedEmail(), null, challenge);
                if (storage.replace(username, account, next)) mail.send(account.verifiedEmail(), username, secret, false);
            }
        }
        return library(null);
    }

    @PostMapping("/reset-password")
    public synchronized Library resetPassword(@RequestHeader("X-XemCung-Account") String header,
            @RequestBody RecoveryLink input, @CookieValue(name = COOKIE, required = false) String token,
            HttpServletRequest request, HttpServletResponse response) throws IOException {
        requireRecovery(header);
        String username = normalized(input.username());
        if (!validUsername(username) || !validPassword(input.newPassword())) throw invalid();
        limit("reset-password", request, username);
        Account account = storage.find(username);
        if (account == null || account.verifiedEmail() == null || !matches(account.reset(), input.token())) throw invalidLink();
        String signedIn = owner(token);
        persist(username, account, withPassword(account, input.newPassword()));
        revokeSessions(username);
        if (username.equals(signedIn)) cookie("", Duration.ZERO, request, response);
        return library(username.equals(signedIn) ? null : signedIn);
    }

    private static void requireHeader(String header) {
        if (!"1".equals(header)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private void requireRecovery(String header) {
        requireHeader(header);
        if (!mail.available()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
    }

    private String signedIn(String token) {
        String username = owner(token);
        if (username == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return username;
    }

    private void persist(String username, Account account, Account next) throws IOException {
        if (!storage.replace(username, account, next)) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    private static boolean validUsername(String username) { return username.matches("[a-z0-9._-]{3,32}"); }
    private static boolean validPassword(String value) { return value != null && value.length() >= 8 && value.length() <= 128; }
    private static ResponseStatusException invalidLink() { return new ResponseStatusException(HttpStatus.GONE); }

    private static void verifyPassword(Account account, String password) {
        if (account == null || password == null || password.length() > 128
            || !MessageDigest.isEqual(derive(password, Base64.getDecoder().decode(account.salt())), Base64.getDecoder().decode(account.hash())))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }

    private static Account withPassword(Account account, String password) {
        byte[] salt = random(16);
        return new Account(encode(salt), encode(derive(password, salt)), account.progress(), account.later(), account.favorites(), account.verifiedEmail(), null, null);
    }

    private static String token() { return Base64.getUrlEncoder().withoutPadding().encodeToString(random(32)); }
    private static String digest(String token) {
        try { return encode(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII))); }
        catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private static boolean matches(Recovery recovery, String secret) {
        return recovery != null && recovery.expires() > System.currentTimeMillis() && secret != null
            && secret.matches("[A-Za-z0-9_-]{43}")
            && MessageDigest.isEqual(recovery.digest().getBytes(StandardCharsets.US_ASCII), digest(secret).getBytes(StandardCharsets.US_ASCII));
    }

    private void revokeSessions(String username) { tokens.values().removeIf(s -> username.equals(s.username())); }

    private Account apply(Account current, String id, Update input) {
        Map<String, Progress> progress = new HashMap<>(current.progress());
        Map<String, SavedMovie> later = new HashMap<>(current.later());
        Map<String, SavedMovie> favorites = new HashMap<>(current.favorites());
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
            case "save-later", "save-favorite" -> {
                Map<String, SavedMovie> list = input.kind().equals("save-favorite") ? favorites : later;
                SavedMovie m = input.movie();
                if (m == null) throw invalid();
                list.put(id, new SavedMovie(id, bounded(m.title(), 300), bounded(m.poster(), 1500), now));
                trim(list, Comparator.comparingLong(SavedMovie::savedAt), 200);
            }
            case "remove-later" -> later.remove(id);
            case "remove-favorite" -> favorites.remove(id);
            default -> throw invalid();
        }
        return new Account(current.salt(), current.hash(), progress, later, favorites, current.verifiedEmail(), current.verify(), current.reset());
    }

    private Library library(String username) throws IOException {
        if (username == null) return new Library(null, List.of(), List.of(), List.of(), mail.available(), false);
        Account account = storage.find(username);
        if (account == null) return new Library(null, List.of(), List.of(), List.of(), mail.available(), false);
        return new Library(username, account.progress().values().stream().sorted(Comparator.comparingLong(Progress::updatedAt).reversed()).toList(),
                account.later().values().stream().sorted(Comparator.comparingLong(SavedMovie::savedAt).reversed()).toList(),
                account.favorites().values().stream().sorted(Comparator.comparingLong(SavedMovie::savedAt).reversed()).toList(),
                mail.available(), account.verifiedEmail() != null);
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
