package com.watchparty.movie;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import java.util.concurrent.Semaphore;


@RestController
@RequestMapping("/api/movies/finder")
public class MovieFinderController {
    public record Input(List<String> clues, MovieFinder.Focus focus) {}
    static List<String> currentClues(List<String> clues) {
        for (int i = clues.size() - 1; i >= 1; i--) {
            var kind = FinderTurn.route(clues.get(i));
            if (kind == FinderTurn.Kind.NEW || kind == FinderTurn.Kind.OTHER) return clues.subList(i, clues.size());
        }
        return clues;
    }

    private final MovieFinder finder;
    private final GeminiMovieAssistant gemini;
    private final PlotIndex plots;
    private final Semaphore slots = new Semaphore(2, true);
    private long minute = System.currentTimeMillis() / 60_000L;
    private int calls = 0;
    private long day = System.currentTimeMillis() / 86_400_000L;
    private int dailyCalls = 0;

    public MovieFinderController(MovieFinder finder, GeminiMovieAssistant gemini, PlotIndex plots) {
        this.finder = finder;
        this.gemini = gemini;
        this.plots = plots;
    }

    @PostMapping
    public ResponseEntity<MovieFinder.Reply> find(@RequestBody Input input) {
        if (input.clues() == null || input.clues().isEmpty() || input.clues().size() > 4 ||
            input.clues().stream().anyMatch(s -> s == null || s.isBlank() || s.length() > 360)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bạn nhập mô tả ngắn hơn nhé.");
        }
        String latest = input.clues().get(input.clues().size() - 1);
        var kind = FinderTurn.route(latest);
        var focus = input.focus() == null ? null : input.focus().sanitized();
        if (kind == FinderTurn.Kind.GREETING)
            return reply(MovieFinder.note("Chào bạn! Bạn kể một cảnh hoặc nhân vật bạn nhớ nhé.", ""));
        if (kind == FinderTurn.Kind.OTHER)
            return reply(new MovieFinder.Reply("Kể mình một manh mối về phim mới nhé.", List.of(), "", true));
        var routed = currentClues(input.clues());
        var current = routed.stream().filter(c -> {
            var k = FinderTurn.route(c);
            return k != FinderTurn.Kind.GREETING && k != FinderTurn.Kind.OTHER && !FinderTurn.isFact(k);
        }).toList();
        boolean fresh = routed.size() != input.clues().size()
            || (kind == FinderTurn.Kind.NEW && focus != null);
        boolean correction = kind == FinderTurn.Kind.CORRECTION || FinderTurn.pointsToCurrent(latest);
        if (fresh && !FinderTurn.isFact(kind)) focus = null;
        if (!slots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Đang có nhiều lượt tìm. Bạn thử lại nhé.");
        try {
            limit();
            if (FinderTurn.isFact(kind)) return reply(finder.followUp(focus, kind));
            if (current.isEmpty()) return reply(MovieFinder.note("Bạn kể thêm một manh mối nhé.", ""));
            var ranked = plots.rank(current);
            if (!fresh && !correction && current.size() > 1 && FinderTurn.looksIndependent(latest)) {
                var latestHits = plots.rank(List.of(latest));
                var latestTop = PlotIndex.confident(latestHits);
                if (latestTop.isPresent() && (focus == null ||
                    !MovieFinder.sameFilm(new GeminiMovieAssistant.Guess(focus.title(),focus.originalTitle(),focus.year(),"",""),
                        latestTop.get().entry().title(),latestTop.get().entry().original(),latestTop.get().entry().year()))) {
                    return reply(finder.verify(PlotIndex.identified(latestTop.get(), true)));
                }
            }
            var confident = correction ? java.util.Optional.<PlotIndex.Hit>empty() : PlotIndex.confident(ranked);
            // With a current film and a new free-form sentence, let Gemini judge context instead
            // of letting the old clue make the local index reassert the old title.
            if (confident.isPresent() && focus == null)
                return reply(finder.verify(PlotIndex.identified(confident.get(), fresh)));
            if (!gemini.configured()) return reply(MovieFinder.note(
                "Chưa kết nối được Gemini để phân tích thêm manh mối.", ""));
            var answer = gemini.identify(current, PlotIndex.references(ranked), focus);
            if (!fresh && !correction && current.size() > 1 && answer.newSearch()) {
                limit();
                var onlyLatest = List.of(latest);
                var latestRanked = plots.rank(onlyLatest);
                var best = PlotIndex.confident(latestRanked);
                answer = best.isPresent() ? PlotIndex.identified(best.get(), true)
                    : gemini.identify(onlyLatest, PlotIndex.references(latestRanked));
                fresh = true;
            }
            if (answer.newSearch() != fresh)
                answer = new GeminiMovieAssistant.Answer(answer.question(), answer.movies(), fresh);
            return reply(finder.verify(answer));
        } finally { slots.release(); }
    }

    private static ResponseEntity<MovieFinder.Reply> reply(MovieFinder.Reply data) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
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
