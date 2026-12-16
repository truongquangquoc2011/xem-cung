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

    public record Match(String id, String title, String year, String poster, String reason, String unverified, String catalogStatus, String originalTitle) {}
    public record Reply(String message, List<Match> matches, String question, boolean newSearch, boolean keepClues) {
        public Reply(String message, List<Match> matches, String question, boolean newSearch) {
            this(message, matches, question, newSearch, false);
        }
    }
    record Focus(String id, String title, String originalTitle, String year) {
        private static String safe(String s, int limit) {
            if (s == null) return "";
            String v = s.replaceAll("\\p{Cntrl}"," ").strip();
            return v.length() > limit ? v.substring(0, limit) : v;
        }
        Focus sanitized() {
            String slug=safe(id,180), y=safe(year,4);
            return new Focus(slug.matches("[a-zA-Z0-9_-]{1,180}") ? slug : "",safe(title,140),
                safe(originalTitle,140),y.matches("(19|20)\\d{2}") ? y : "");
        }
    }

    Reply followUp(Focus movie, FinderTurn.Kind kind) {
        if (movie==null || movie.title().isBlank())
            return note("Bạn muốn hỏi về tựa nào? Nếu có hai gợi ý, hãy nói tên bộ bạn đang chọn nhé.", "");
        String title=movie.title();
        if (kind==FinderTurn.Kind.COUNT_UNKNOWN)
            return note("Bạn đang hỏi về “" + title + "” đúng không?",
                "Bạn muốn biết số tập của bản đang nói, số mùa hay số phim điện ảnh?");
        if (kind==FinderTurn.Kind.TITLE)
            return note("Phim mình đang nói tới là “" + title + "”" +
                (movie.originalTitle().isBlank() || movie.originalTitle().equalsIgnoreCase(title) ? "." : " (" + movie.originalTitle() + ")."), "");
        if (kind==FinderTurn.Kind.YEAR)
            return note(movie.year().isBlank() ? "Mình chưa xác định được năm của phiên bản “" + title + "”." :
                "Bản “" + title + "” đang nói tới có năm phát hành " + movie.year() + ".", "");
        if (kind==FinderTurn.Kind.SEASONS || kind==FinderTurn.Kind.MOVIES)
            return note("Mình chưa có danh sách đầy đủ để đếm " +
                (kind==FinderTurn.Kind.SEASONS ? "các mùa" : "phim điện ảnh") + " của “" + title + "”, nên không đoán số.", "");
        MovieDetail film = null;
        if (!movie.id().isBlank()) {
            var identity=new Guess(title,movie.originalTitle(),movie.year(),"","");
            Future<MovieDetail> pending = null;
            try {
                pending = workers.submit(() -> search.detail(movie.id()));
                var detail=pending.get(4, TimeUnit.SECONDS);
                if (detail!=null && sameFilm(identity,detail.title(),detail.originalTitle(),detail.year())) film=detail;
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (ExecutionException | TimeoutException | RejectedExecutionException e) {
                // A temporarily unavailable catalog never justifies inventing metadata.
            } finally { if (pending!=null && !pending.isDone()) pending.cancel(true); }
        }
        if (kind==FinderTurn.Kind.EPISODES) {
            if (film==null || film.episodes()==null || film.episodes().isEmpty())
                return note("Mình chưa xác minh được số tập của “" + title + "”.", "");
            long count=film.episodes().stream().map(e -> normalized(e.name())).filter(n -> !n.isBlank()).distinct().count();
            return note(count>0 ? "Kho Xem Cùng hiện liệt kê " + count + " tập cho “" + title + "”. Đây là số tập trong kho, không nhất thiết là tổng số tập đã phát hành." :
                "Mình chưa xác minh được số tập của “" + title + "”.", "");
        }
        if (kind==FinderTurn.Kind.CAST && film!=null && film.actors()!=null && !film.actors().isEmpty())
            return note("Diễn viên của “" + title + "” theo kho Xem Cùng: " + String.join(", ",film.actors().stream().limit(5).toList()) + ".", "");
        return note("Mình chưa có thông tin diễn viên đã xác minh cho “" + title + "”.", "");
    }

    static Reply note(String message, String question) { return new Reply(message,List.of(),question,false,true); }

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
            : matches.size() == 1 ? "Mình nghi nhiều nhất là phim này." : "Có hai tựa cùng khớp với những manh mối chính.";
        String question = answer.question();
        if (question.isBlank() && matches.stream().anyMatch(m -> m.catalogStatus().equals("edition_unconfirmed")))
            question = "Bạn nhớ phim là hoạt hình 2D hay 3D, hoặc xem vào khoảng năm nào không?";
        if (matches.isEmpty() && question.isBlank()) question = "Bạn nhớ thêm tên nhân vật hoặc một cảnh đặc biệt nào không?";
        return new Reply(message, List.copyOf(matches), question, answer.newSearch());
    }

    private Match resolve(Guess guess) {
        if (guess.editionUnclear()) return new Match(null, guess.title(), "", null,
            guess.reason(), "", "edition_unconfirmed", guess.originalTitle());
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
            guess.reason(), guess.unverified(), "matched", detail.originalTitle());
    }

    private static Match absent(Guess guess) {
        return new Match(null, guess.title(), guess.year(), null, guess.reason(), guess.unverified(), "not_found", guess.originalTitle());
    }

    private static Match unverified(Guess guess) {
        return new Match(null, guess.title(), guess.year(), null, guess.reason(), guess.unverified(), "unverified", guess.originalTitle());
    }
}
