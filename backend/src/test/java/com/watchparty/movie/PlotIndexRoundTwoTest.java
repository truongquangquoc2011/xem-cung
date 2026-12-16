package com.watchparty.movie;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class PlotIndexRoundTwoTest {
    @Test void compareWithFirstIndexOnOneHundredDifferentFilms() throws Exception {
        var baseline = new PlotIndex(false);
        var expanded = new PlotIndex();
        var csv = new ArrayList<>(List.of("stt,nhom,prompt,dap_an,nam,bot_cu,trang_thai_cu,bo_tra_moi,trang_thai_moi,ung_vien"));
        var counts = new TreeMap<String,Integer>();
        var ids = new HashSet<String>();
        try (var f = new BufferedReader(new InputStreamReader(Objects.requireNonNull(
                getClass().getResourceAsStream("/finder/benchmark-round2.tsv")), StandardCharsets.UTF_8))) {
            for (String line; (line = f.readLine()) != null;) {
                String[] r = line.split("\t", 5);
                assertThat(ids.add(r[0])).isTrue();
                var previous = originalDecision(baseline.rank(List.of(r[4])));
                var hits = expanded.rank(List.of(r[4]));
                var candidate = PlotIndex.confident(hits);
                String before = grade(previous, r[0]);
                String after = grade(candidate, r[0]);
                counts.merge("cu/" + r[3] + "/" + before, 1, Integer::sum);
                counts.merge("moi/" + r[3] + "/" + after, 1, Integer::sum);
                csv.add(ids.size() + "," + r[3] + "," + quote(r[4]) + "," + quote(r[1]) + "," + r[2] + "," +
                    quote(previous.map(h -> h.entry().title()).orElse("")) + "," + before + "," +
                    quote(candidate.map(h -> h.entry().title()).orElse("")) + "," + after + "," +
                    quote(String.join(" | ", hits.stream().map(h -> h.entry().title()).toList())));
            }
        }
        assertThat(ids).hasSize(100);
        assertThat(counts.entrySet().stream().filter(e -> e.getKey().startsWith("moi/ngoai/")).mapToInt(Map.Entry::getValue).sum()).isEqualTo(20);
        Files.createDirectories(Path.of("target"));
        Files.writeString(Path.of("target/finder-round2.csv"), "\uFEFF" + String.join("\n", csv) + "\n");
        System.out.println("FINDER_ROUND2 " + counts);
    }

    // Comparison rule for the original 45-entry prototype; not used by the chatbot.
    private static Optional<PlotIndex.Hit> originalDecision(List<PlotIndex.Hit> hits) {
        if (hits.isEmpty()) return Optional.empty();
        var top = hits.get(0);
        double gap = top.score() - (hits.size() == 1 ? 0 : hits.get(1).score());
        boolean enough = (top.phrases() >= 1 && top.terms() >= 3 && top.score() >= 8)
            || (top.terms() >= 5 && top.score() >= 12.5);
        return enough && gap >= 3.8 ? Optional.of(top) : Optional.empty();
    }

    private static String grade(Optional<PlotIndex.Hit> actual, String expected) {
        return actual.map(h -> h.entry().id().equals(expected) ? "DUNG" : "SAI").orElse("CHUYEN_GEMINI");
    }
    private static String quote(String s) { return "\"" + s.replace("\"", "\"\"") + "\""; }
}
