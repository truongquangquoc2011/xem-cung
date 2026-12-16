package com.watchparty.movie;

import com.watchparty.movie.GeminiMovieAssistant.Answer;
import com.watchparty.movie.GeminiMovieAssistant.Guess;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/** Small, local reference index. Identification is separate from watch availability. */
@Service
final class PlotIndex {
    private static final Set<String> STOP = Set.of(("ai ay co cai con va thi khi la gi phim bo mot nhung cac " +
        "qua toi minh tui em ban nay do no nhu trong bang lai da bi duoc ra vao den voi ve sao nao muon " +
        "giong roi xem nho tung nguoi chuyen lam nam nua tim cho rat cau anh be chi " +
        "anime movie series hoat hinh le lan the").split(" "));
    private static final String[][] PARAPHRASES = {
        {"hoa thanh thu|bien thanh thu|bien thanh quai vat|hoa quai vat|bien hinh thanh thu|thanh quai thu","hoa thu"},
        {"dong doi cu|chien huu|binh linh cu|linh cu|thanh vien cu","dong doi"},
        {"chi huy|nguoi dan dau|ong dung dau|truong nhom|thu linh|doi truong cu","doi truong"},
        {"di giet|di kiem tung|lan luot giet|lan luot san|truy lung|san lung|tim tung","san tung"},
        {"don phuong|yeu don phuong|cam men tham","yeu tham"},
        {"lay chong|cuoi chong|lay nguoi minh thich|cuoi dung nguoi minh thich","cuoi nguoi minh thich"},
        {"cham den|dom mau den|vang co dom|vang dom dom","vang dom den"},
        {"du day|chuyen nhanh|chuyen canh","du cay"},
        {"tau thuy bi dam chim|tau thuy chim|dam bang|va phai bang","tau chim"},
        {"dem noel|le noel|noel","giang sinh"},
        {"viet ten|dien ten","ghi ten"},
        {"me cung bien doi|tuong dich chuyen","tuong di chuyen"},
        {"doi xac|doi than the|doi co the","doi than xac"},
        {"tu nhien thanh ba lao|tre thanh gia|ba cu","ba lao"},
        {"he thong gia lap|the gioi ao","the gioi mo phong"},
        {"kiem si tru quy|tho san quy","diet quy"},
        {"cuoc song len song|song tren song truyen hinh|doi minh duoc quay","cuoc doi phat song"},
        {"meo xe buyt|xe bus meo","xe buyt meo"},
        {"lam lai cung mot ngay|bi ket trong mot ngay|ngay lap di lap lai","lap lai cung ngay"},
        {"phi hanh doan|nha du hanh vu tru","phi hanh gia"},
        {"rung ram|rung gia|rung sau","rung"},
        {"cai duoi sieu dai|duoi rat dai|duoi dai ngoang","duoi cuc dai"},
        {"viet thu ho|viet thu gium|viet thu giup","viet thu thue"},
        {"hai tay may|tay chan gia","tay gia"}
    };

    record Entry(String id, String title, String original, String year, String genre, String summary,
                 List<String> phrases, Set<String> tokens) {}
    record Hit(Entry entry, double score, int terms, int phrases, double coverage) {}
    private final List<Entry> entries;
    private final Map<String,Integer> documentFrequency = new HashMap<>();

    PlotIndex() { this(true); }

    PlotIndex(boolean expanded) {
        var loaded = new ArrayList<Entry>();
        loaded.addAll(read("/finder/plots.tsv"));
        if (expanded) loaded.addAll(read("/finder/plots-wave2.tsv"));
        if (loaded.stream().map(Entry::id).distinct().count() != loaded.size())
            throw new IllegalStateException("Duplicate title identifiers in plot index");
        entries = List.copyOf(loaded);
        for (Entry e : entries) for (String t : e.tokens()) documentFrequency.merge(t, 1, Integer::sum);
    }

    private static List<Entry> read(String path) {
        try (InputStream raw = PlotIndex.class.getResourceAsStream(path)) {
            if (raw == null) throw new IOException("Missing plot index: " + path);
            try (var reader = new BufferedReader(new InputStreamReader(raw, StandardCharsets.UTF_8))) {
                return reader.lines().filter(l -> !l.isBlank()).map(PlotIndex::parse).toList();
            }
        } catch (IOException e) { throw new UncheckedIOException(e); }
    }

    private static Entry parse(String row) {
        String[] col = row.split("\t", -1);
        if (col.length != 7) throw new IllegalArgumentException("Invalid plot index row: " + col[0]);
        List<String> anchors = Arrays.stream(col[6].split("\\|")).map(PlotIndex::normalize)
            .filter(s -> s.contains(" ")).distinct().toList();
        return new Entry(col[0], col[1], col[2], col[3], col[4], col[5], anchors,
            tokens(normalize(String.join(" ", col[1], col[2], col[5], col[6]))));
    }

    private static String normalize(String input) {
        String s = " " + SmartMovieSearch.normalize(input) + " ";
        for (String[] row : PARAPHRASES) {
            for (String from : row[0].split("\\|")) s = s.replace(" " + from + " ", " " + row[1] + " ");
        }
        return s.strip();
    }

    private static Set<String> tokens(String text) {
        return Arrays.stream(text.split(" ")).filter(w -> w.length() >= 2 && !STOP.contains(w))
            .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    List<Hit> rank(List<String> clues) {
        String q = normalize(String.join(" ", clues)), padded = " " + q + " ";
        Set<String> terms = tokens(q);
        if (terms.size() < 2) return List.of();
        var qWeight = terms.stream().mapToDouble(this::weight).sum();
        List<Hit> hits = new ArrayList<>();
        for (Entry e : entries) {
            double score = 0;
            int overlap = 0;
            for (String t : terms) if (e.tokens().contains(t)) {
                score += weight(t);
                overlap++;
            }
            double coverage = score / qWeight;
            Set<String> found = new HashSet<>();
            for (String p : e.phrases()) if (padded.contains(" " + p + " ")) found.add(p);
            // Nested phrases describe the same clue, not two independent facts.
            List<String> distinct = found.stream().filter(p -> found.stream().noneMatch(other ->
                other.length() > p.length() && (" " + other + " ").contains(" " + p + " "))).toList();
            for (String anchor : distinct) score += 2.0 + .5 * Math.min(4, tokens(anchor).size());
            if (overlap < 2) continue;
            if ((padded.contains(" anime ") || padded.contains(" hoat hinh nhat ")) && e.genre().equals("anime")) score += 1.4;
            if (padded.contains(" hoat hinh ") && Set.of("hoạt hình", "anime").contains(e.genre())) score += 1;
            if (padded.contains(" thai ") && e.genre().equals("phim thái")) score += 2;
            hits.add(new Hit(e, score, overlap, distinct.size(), coverage));
        }
        return hits.stream().sorted(Comparator.comparingDouble(Hit::score).reversed().thenComparing(h -> h.entry().id()))
            .limit(5).toList();
    }

    private double weight(String t) {
        return Math.log(1 + (double) entries.size() / documentFrequency.getOrDefault(t, 2));
    }

    static Optional<Hit> confident(List<Hit> hits) {
        if (hits.isEmpty()) return Optional.empty();
        Hit top = hits.get(0);
        double gap = top.score() - (hits.size() == 1 ? 0 : hits.get(1).score());
        // One familiar motif with many unexplained query words is not strong evidence.
        // Weight unknown words too: a name missing from our corpus can be the key clue.
        boolean enough = (top.phrases() >= 2 && top.terms() >= 3 && top.coverage() >= .35)
            || (top.phrases() >= 1 && top.terms() >= 4 && top.coverage() >= .45)
            || (top.terms() >= 6 && top.coverage() >= .68);
        return enough && gap >= Math.max(3.8, top.score() * .16) ? Optional.of(top) : Optional.empty();
    }

    static Answer identified(Hit hit, boolean fresh) {
        Entry e = hit.entry();
        String question = e.year().isEmpty() ? "Bạn nhớ nét vẽ hoặc khoảng năm mình xem để phân biệt các phiên bản không?" : "";
        return new Answer(question, List.of(new Guess(e.title(), e.original(), e.year(), e.summary(), "", e.year().isEmpty())), fresh);
    }

    static List<Map<String,String>> references(List<Hit> hits) {
        return hits.stream().filter(h -> h.score() >= 5).limit(4).map(h -> Map.of(
            "title", h.entry().title(), "originalTitle", h.entry().original(), "year", h.entry().year(),
            "genre", h.entry().genre(), "summary", h.entry().summary())).toList();
    }
}
