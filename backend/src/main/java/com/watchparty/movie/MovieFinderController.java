package com.watchparty.movie;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/movies/finder")
public class MovieFinderController {
    public record Input(List<String> clues) {}

    // A new description can be phrased as a statement, not only as "phim gì mà...".
    private static final Pattern NEW_MOVIE = Pattern.compile(
        "^(?:phim (?:gi ma|gi co|nao ma|nao co|khac)|(?:co|con) phim (?:gi|nao|khac)" +
        "|(?:minh |toi |tui |em )?(?:muon |can )?tim (?:mot |bo )?phim" +
        "|doi phim|chu de moi|another (?:movie|film)" +
        "|(?:(?:toi|minh|tui|em) )?(?:thich|dang tim|muon tim|dang nho|nho) " +
        "(?:den )?(?:(?:cai|mot|bo) )*(?:phim|phim bo) (?:co|ma|ve|noi ve|ke ve)" +
        "|(?:(?:cai|mot|bo) )*phim (?:khac|ma co|noi ve|ke ve))\\b");
    private static final Pattern FOLLOW_UP = Pattern.compile(
        "^(?:khong phai|khong dung|y (?:toi|minh|em) la|(?:toi |minh |em )?nho them|them mot chi tiet" +
        "|phim (?:do|nay)|bo (?:do|nay)|ve phim (?:do|nay)|ban cu hon|ban moi hon)\\b");

    static List<String> currentClues(List<String> clues) {
        for (int i = clues.size() - 1; i >= 1; i--) {
            String turn = SmartMovieSearch.normalize(clues.get(i));
            if (!FOLLOW_UP.matcher(turn).find() && NEW_MOVIE.matcher(turn).find()) return clues.subList(i, clues.size());
        }
        return clues;
    }

    private final MovieFinder finder;
    private final GeminiMovieAssistant gemini;
    private final Semaphore slots = new Semaphore(2, true);
    private long minute = System.currentTimeMillis() / 60_000L;
    private int calls = 0;
    private long day = System.currentTimeMillis() / 86_400_000L;
    private int dailyCalls = 0;

    public MovieFinderController(MovieFinder finder, GeminiMovieAssistant gemini) {
        this.finder = finder;
        this.gemini = gemini;
    }

    @PostMapping
    public ResponseEntity<MovieFinder.Reply> find(@RequestBody Input input) {
        if (input.clues() == null || input.clues().isEmpty() || input.clues().size() > 4 ||
            input.clues().stream().anyMatch(s -> s == null || s.isBlank() || s.length() > 360)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bạn nhập mô tả ngắn hơn nhé.");
        }
        if (!gemini.configured()) return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(new MovieFinder.Reply("Gemini chưa được kết nối với Xem Cùng. Cần cài khóa API ở máy chủ để dùng trợ lý.", List.of(), "", false));
        if (!slots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Đang có nhiều lượt tìm. Bạn thử lại nhé.");
        try {
            limit();
            List<String> current = currentClues(input.clues());
            var answer = gemini.identify(current);
            boolean fresh = current.size() != input.clues().size();
            if (!fresh && current.size() > 1 && answer.newSearch()) {
                // Once the model detects an implicit switch, do not display an answer written
                // while it was still looking at both films. Reissue using only the latest clue.
                limit();
                answer = gemini.identify(List.of(current.get(current.size() - 1)));
                fresh = true;
            }
            if (fresh && !answer.newSearch()) {
                answer = new GeminiMovieAssistant.Answer(answer.question(), answer.movies(), true);
            }
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(finder.verify(answer));
        } finally { slots.release(); }
    }

    private synchronized void limit() {
        long now = System.currentTimeMillis();
        long nextMinute = now / 60_000L, nextDay = now / 86_400_000L;
        if (nextMinute != minute) { minute = nextMinute; calls = 0; }
        if (nextDay != day) { day = nextDay; dailyCalls = 0; }
        if (calls >= 6 || dailyCalls >= 60) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Đã chạm giới hạn thử Gemini. Bạn thử lại sau nhé.");
        calls++;
        dailyCalls++;
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<java.util.Map<String, String>> error(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).cacheControl(CacheControl.noStore())
            .body(java.util.Map.of("message", error.getReason() == null ? "Chưa kết nối được với Gemini." : error.getReason()));
    }
}
