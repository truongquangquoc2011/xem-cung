package com.watchparty.movie;

import org.junit.jupiter.api.Test;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;

class PlotIndexBenchmarkTest {
    @Test void scoreOneHundredHintsAndExportEachDecision() throws Exception {
        var index = new PlotIndex();
        var rows = new ArrayList<String>();
        rows.add("stt,nhom,prompt,dap_an,ket_qua,top_1,ung_vien_tham_khao");
        Map<String,Integer> counts = new LinkedHashMap<>();
        try (var r = new BufferedReader(new InputStreamReader(
                Objects.requireNonNull(getClass().getResourceAsStream("/finder/benchmark.tsv")), StandardCharsets.UTF_8))) {
            String line;
            int no = 0;
            while ((line = r.readLine()) != null) {
                String[] fields = line.split("\t", 2);
                String expected = fields[0], prompt = fields[1];
                var ranked = index.rank(List.of(prompt));
                var hit = PlotIndex.confident(ranked);
                boolean ambiguous = expected.equals("ask"), outside = expected.startsWith("outside:");
                String result = hit.isEmpty() ? (ambiguous ? "HOI_THEM_DUNG" : "CHUA_RA_TUA")
                    : hit.get().entry().id().equals(expected) ? "DUNG" : "SAI";
                String group = ambiguous ? "mo_ho" : outside ? "ngoai_chi_muc" : "trong_chi_muc";
                counts.merge(group + ":" + result, 1, Integer::sum);
                rows.add(++no + "," + group + "," + q(prompt) + "," + q(expected) + "," + result + "," +
                    q(hit.map(x -> x.entry().title()).orElse("")) + "," +
                    q(String.join(" | ", ranked.stream().map(x -> x.entry().title()).toList())));
            }
            assertThat(no).isEqualTo(100);
        }
        Files.createDirectories(Path.of("target"));
        Files.writeString(Path.of("target/finder-benchmark.csv"), "\uFEFF"+String.join("\n",rows)+"\n");
        System.out.println("FINDER_BENCHMARK " + counts);
        assertThat(counts.getOrDefault("trong_chi_muc:DUNG", 0)).isGreaterThanOrEqualTo(60);
        assertThat(counts.getOrDefault("mo_ho:HOI_THEM_DUNG", 0)).isGreaterThanOrEqualTo(4);
    }

    @Test void shortAnimeClarificationUsesEarlierPlotAndDoesNotGuessFromGenreAlone() {
        var plots = new PlotIndex();
        var hint = "đội trưởng đi săn những đồng đội đã hóa thú";
        assertThat(PlotIndex.confident(plots.rank(List.of(hint, "anime"))))
            .map(h -> h.entry().id()).contains("sacred");
        assertThat(PlotIndex.confident(plots.rank(List.of("anime")))).isEmpty();
    }

    private static String q(String s) { return "\"" + s.replace("\"", "\"\"") + "\""; }
}
