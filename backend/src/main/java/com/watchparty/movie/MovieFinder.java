package com.watchparty.movie;

import com.watchparty.movie.GeminiMovieAssistant.Answer;
import com.watchparty.movie.GeminiMovieAssistant.Guess;
import com.watchparty.movie.MovieModels.MovieDetail;
import com.watchparty.movie.MovieModels.MovieSummary;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.*;

@Service
public class MovieFinder {
    private final SmartMovieSearch search;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(4, 4, 0L, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(8), new ThreadPoolExecutor.AbortPolicy());

    public MovieFinder(SmartMovieSearch search) {
        this.search = search;
    }

    @PreDestroy void close() { workers.shutdownNow(); }

    public record Match(String id, String title, String year, String poster, String reason, String unverified, String catalogStatus) {}
    public record Reply(String message, List<Match> matches, String question, boolean newSearch) {}

    public Reply verify(Answer answer) {
        Map<Guess, Future<Match>> pending = new LinkedHashMap<>();
        for (Guess guess : answer.movies()) {
            try { pending.put(guess, workers.submit(() -> resolve(guess))); }
            catch (RejectedExecutionException e) { pending.put(guess, CompletableFuture.completedFuture(unverified(guess))); }
        }
        var matches = new ArrayList<Match>();
        var seen = new HashSet<String>();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(6);
        for (var entry : pending.entrySet()) {
            Match match;
            try { match = entry.getValue().get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS); }
            catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                entry.getValue().cancel(true);
                match = unverified(entry.getKey());
            } catch (ExecutionException | TimeoutException e) {
                entry.getValue().cancel(true);
                match = unverified(entry.getKey());
            }
            if (seen.add(match.id() != null ? match.id() : "title:" + normalized(match.title()))) matches.add(match);
        }
        workers.purge();
        String message = matches.isEmpty() ? "Mình chưa nhận diện được phim từ các chi tiết này."
            : matches.size() == 1 ? "Mình nghi nhiều nhất là phim này." : "Có hai phim có thể khớp với manh mối.";
        String question = answer.question();
        if (matches.isEmpty() && question.isBlank()) question = "Bạn nhớ thêm tên nhân vật hoặc một cảnh đặc biệt nào không?";
        return new Reply(message, List.copyOf(matches), question, answer.newSearch());
    }

    private Match resolve(Guess guess) {
        LinkedHashSet<String> aliases = new LinkedHashSet<>(List.of(guess.title(), guess.originalTitle()));
        aliases.removeIf(String::isBlank);
        for (MovieDetail cached : search.cachedDetails()) {
            if (sameFilm(guess, cached.title(), cached.originalTitle(), cached.year())) return verified(guess, cached);
        }
        boolean hadCatalogResponse = false;
        boolean failedDetail = false;
        for (String alias : aliases) {
            if (Thread.currentThread().isInterrupted()) return unverified(guess);
            List<MovieSummary> hits;
            try {
                // Only titles from the model go to the existing catalog, not the user's full request.
                hits = search.titleCandidates(alias);
                hadCatalogResponse = true;
            } catch (RuntimeException e) { continue; }
            for (MovieSummary hit : hits) {
                if (Thread.currentThread().isInterrupted()) return unverified(guess);
                if (!sameFilm(guess, hit.title(), hit.originalTitle(), hit.year())) continue;
                if (hit.id() == null || hit.id().isBlank()) continue;
                try {
                    MovieDetail detail = search.detail(hit.id());
                    if (detail != null && sameFilm(guess, detail.title(), detail.originalTitle(), detail.year()))
                        return verified(guess, detail);
                } catch (RuntimeException ex) { failedDetail = true; }
            }
        }
        return hadCatalogResponse && !failedDetail ? absent(guess) : unverified(guess);
    }

    static boolean sameFilm(Guess guess, String title, String original, String year) {
        String a = normalized(guess.title()), b = normalized(guess.originalTitle());
        String x = normalized(title), y = normalized(original);
        String catalogYear = year == null ? "" : year.strip();
        if (!guess.year().isBlank() && !guess.year().equals(catalogYear)) return false;
        if (sameAlias(a, x) || sameAlias(a, y) || sameAlias(b, x) || sameAlias(b, y)) return true;
        // Loosen formatting only when the release year independently agrees.
        return !guess.year().isBlank() && guess.year().equals(catalogYear) &&
            (sameAlias(aliasCore(a), aliasCore(x)) || sameAlias(aliasCore(a), aliasCore(y))
                || sameAlias(aliasCore(b), aliasCore(x)) || sameAlias(aliasCore(b), aliasCore(y)));
    }

    private static boolean sameAlias(String a, String b) { return !a.isBlank() && a.equals(b); }

    private static String aliasCore(String alias) {
        String core = alias.replaceFirst("^(?:(?:the )?adventures of|cuoc phieu luu cua) ", "")
            .replaceFirst(" (?:in )?3 ?d$", "")
            .replaceAll("\\bva\\b", "and").strip();
        // Don't let a short generic phrase turn into a match after dropping the wrapper.
        return Arrays.stream(core.split(" ")).filter(w -> !w.equals("and")).count() >= 2 ? core : "";

    }

    private static String normalized(String text) {
        return SmartMovieSearch.normalize(text);
    }

    private static Match verified(Guess guess, MovieDetail detail) {
        return new Match(detail.id(), detail.title(), detail.year(), detail.poster(),
            guess.reason(), guess.unverified(), "matched");
    }

    private static Match absent(Guess guess) {
        return new Match(null, guess.title(), guess.year(), null, guess.reason(), guess.unverified(), "not_found");
    }

    private static Match unverified(Guess guess) {
        return new Match(null, guess.title(), guess.year(), null, guess.reason(), guess.unverified(), "unverified");
    }
}
