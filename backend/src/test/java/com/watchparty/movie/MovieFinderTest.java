package com.watchparty.movie;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.watchparty.movie.GeminiMovieAssistant.Answer;
import com.watchparty.movie.GeminiMovieAssistant.Guess;
import com.watchparty.movie.MovieModels.MovieDetail;
import com.watchparty.movie.MovieModels.MoviePage;
import com.watchparty.movie.MovieModels.MovieSummary;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import java.util.List;
import java.util.Map;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class MovieFinderTest {
    private final ObjectMapper json = new ObjectMapper();
    private final String clue = "Phim Thái Lan: cô gái thích thầm rồi cưới, hình như có cảnh xe lao xuống sông.";
    private static final Guess GUESS = new Guess("Yêu Thầm Anh Xã", "My Husband in Law", "2020",
        "Thích thầm và cưới trước yêu sau.", "Chưa xác nhận cảnh xe lao xuống sông.");
    private static final Guess OTHER = new Guess("Phim không có", "Unknown Movie", "2020", "Giống mô-típ.", "");

    private static MovieProvider provider(int year, boolean detailFound) {
        return new MovieProvider() {
            public MoviePage search(String query, int page) {
                return new MoviePage(List.of(new MovieSummary("yeu-tham-anh-xa", "Yêu Thầm Anh Xã", "" + year, "/example.webp",
                        "", "", "", "My Husband in Law")), 1, 1);
            }
            public MovieDetail detail(String id) {
                return detailFound ? new MovieDetail(id, "Yêu Thầm Anh Xã", "My Husband in Law", "Mô-típ cưới trước yêu sau.",
                    "" + year, "/example.webp", List.of()) : null;
            }
        };
    }

    @Test void interpretsTheExactUserExampleWithMockedGeminiAndPointsOnlyToAVerifiedCatalogId() throws Exception {
        var builder = RestClient.builder().baseUrl("https://generativelanguage.googleapis.com");
        var mock = MockRestServiceServer.bindTo(builder).build();
        var assistant = new GeminiMovieAssistant(builder.build(), json, "test-key-never-used-on-network", "gemini-3.5-flash-lite", "");
        var match = Map.of("title", GUESS.title(), "originalTitle", GUESS.originalTitle(), "year", GUESS.year(),
            "reason", GUESS.reason(), "unverified", GUESS.unverified(), "fit", "KEY_MATCH", "editionUnclear", false);
        var weak = Map.of("title", OTHER.title(), "originalTitle", OTHER.originalTitle(), "year", OTHER.year(),
            "reason", OTHER.reason(), "unverified", OTHER.unverified(), "fit", "WEAK_MATCH");
        var answer = Map.of("question", "Chi tiết chiếc xe có phải ở tập cuối không?", "movies", List.of(match, weak));
        var upstream = Map.of("candidates", List.of(Map.of("finishReason", "STOP", "content",
            Map.of("parts", List.of(Map.of("text", json.writeValueAsString(answer)))))));
        mock.expect(requestTo("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"))
            .andExpect(header("x-goog-api-key", "test-key-never-used-on-network"))
            .andExpect(jsonPath("$.generationConfig.responseMimeType").value("application/json"))
            .andExpect(jsonPath("$.contents[0].parts[0].text").value(org.hamcrest.Matchers.containsString(clue)))
            .andRespond(withSuccess(json.writeValueAsString(upstream), MediaType.APPLICATION_JSON));
        MovieProvider provider = provider(2020, true);
        var finder = new MovieFinder(new SmartMovieSearch(provider));
        try {
            var result = finder.verify(assistant.identify(List.of(clue)));
            assertThat(result.matches()).extracting(MovieFinder.Match::catalogStatus).containsExactly("matched");
            assertThat(result.matches().get(0).id()).isEqualTo("yeu-tham-anh-xa");
            assertThat(result.matches().get(0).unverified()).contains("xe lao xuống sông");
            assertThat(result.question()).contains("tập cuối");
            mock.verify();
        } finally { finder.close(); }
    }

    @Test void weakAnimationMatchesAreOmittedAndTheBotCanAskForADistinctiveClue() throws Exception {
        var weak = Map.of("title", "Madagascar 2", "fit", "WEAK_MATCH", "reason", "Có động vật trong thiên nhiên.");
        var ungraded = Map.of("title", "Cậu Bé Rừng Xanh", "reason", "Có một con mèo lớn.");
        var answer = Map.of("question", "Con vật đó có chiếc đuôi rất dài không?", "movies", List.of(weak, ungraded));
        var response = json.valueToTree(Map.of("candidates", List.of(Map.of("finishReason", "STOP", "content",
            Map.of("parts", List.of(Map.of("text", json.writeValueAsString(answer))))))));
        var decoded = GeminiMovieAssistant.decode(json, response);
        assertThat(decoded.movies()).isEmpty();
        assertThat(decoded.question()).contains("đuôi rất dài");
    }

    @Test void unclearVersionNeverShowsAnInventedYearOrCatalogAbsence() throws Exception {
        var guess = Map.of("title", "Marsupilami", "year", "2012", "fit", "KEY_MATCH", "editionUnclear", true);
        var answer = Map.of("question", "", "movies", List.of(guess));
        var response = json.valueToTree(Map.of("candidates", List.of(Map.of("finishReason", "STOP", "content",
            Map.of("parts", List.of(Map.of("text", json.writeValueAsString(answer))))))));
        var finder = new MovieFinder(new SmartMovieSearch(provider(2012, true)));
        try {
            var result = finder.verify(GeminiMovieAssistant.decode(json, response));
            var match = result.matches().get(0);
            assertThat(match.title()).isEqualTo("Marsupilami");
            assertThat(match.year()).isEmpty();
            assertThat(match.id()).isNull();
            assertThat(match.catalogStatus()).isEqualTo("edition_unconfirmed");
            assertThat(result.question()).endsWith("?");
        } finally { finder.close(); }
    }

    @Test void freshWitchQuestionDropsPreviousThaiMovieClues() {
        String witches = "phim gì mà có mụ phù thủy biến mấy đứa nhóc thành chuột á";
        assertThat(MovieFinderController.currentClues(List.of(clue, "nam chính tên Mark", witches)))
            .containsExactly(witches);
        assertThat(MovieFinderController.currentClues(List.of(clue, witches, "bản cũ hơn á")))
            .containsExactly(witches, "bản cũ hơn á");
    }

    @Test void aNewPlotCanBeAStatementRatherThanAQuestion() {
        String shark = "không phải, bộ tôi nói là được đóng bởi người thật, cậu bé cá mập và cô gái dung nham phiêu lưu cùng với nhau á bạn";
        String maze = "tôi thích cái bộ phim có một đám người khá là trẻ được đưa vào một nơi gọi là trảng và họ phải tìm cách thoát ra khỏi mê cung";
        assertThat(MovieFinderController.currentClues(List.of("Phim cậu bé cá mập là phim gì?", shark, maze)))
            .containsExactly(maze);
        assertThat(MovieFinderController.currentClues(List.of(shark, maze, "bản đầu tiên á")))
            .containsExactly(maze, "bản đầu tiên á");
        assertThat(MovieFinderController.currentClues(List.of(clue, "không phải, phim tôi nói là bản người thật")))
            .containsExactly(clue, "không phải, phim tôi nói là bản người thật");
    }

    @Test void briefFollowUpKeepsCurrentMovieContext() {
        assertThat(MovieFinderController.currentClues(List.of(clue, "xe lao xuống sông", "nam chính tên Mark")))
            .containsExactly(clue, "xe lao xuống sông", "nam chính tên Mark");
    }

    @Test void verifiesMixedSharkboyTitleUsingTheSameSearchVariantsAsTheBrowsePage() {
        String localized = "Cuộc Phiêu Lưu của Cậu Bé Cá Mập và Cô Gái Nham Thạch";
        String original = "The Adventures of Sharkboy and Lavagirl";
        String id = "cuoc-phieu-luu-cua-cau-be-ca-map-va-co-gai-nham-thach";
        Guess guess = new Guess("Cuộc phiêu lưu của Sharkboy và Lavagirl",
            "The Adventures of Sharkboy and Lavagirl in 3-D", "2005", "Đúng hai nhân vật.", "");
        MovieProvider variantOnly = new MovieProvider() {
            @Override public MoviePage search(String query, int page) {
                var items = query.contains("cuoc phieu luu") ?
                    List.of(new MovieSummary(id, localized, "2005", "", "", "", "", original)) : List.<MovieSummary>of();
                return new MoviePage(items, 1, 1);
            }
            @Override public MovieDetail detail(String movieId) {
                return new MovieDetail(movieId, localized, original, "", "2005", "", List.of());
            }
        };
        var finder = new MovieFinder(new SmartMovieSearch(variantOnly));
        try {
            var result = finder.verify(new Answer("", List.of(guess))).matches().get(0);
            assertThat(result.id()).isEqualTo(id);
            assertThat(result.catalogStatus()).isEqualTo("matched");
        } finally { finder.close(); }
        assertThat(MovieFinder.sameFilm(guess, localized, original, "2020")).isFalse();
        assertThat(MovieFinder.sameFilm(guess, localized, "We Can Be Heroes", "2005")).isFalse();
    }

    @Test void lookupRefusesDifferentYearAndMissingDetails() {
        for (MovieProvider candidate : List.of(provider(2024, true), provider(2020, false))) {
            var finder = new MovieFinder(new SmartMovieSearch(candidate));
            try {
                assertThat(finder.verify(new Answer("", List.of(GUESS))).matches().get(0).id()).isNull();
            } finally { finder.close(); }
        }
    }

    @Test void asksForMoreInsteadOfPretendingAGuessWasGenerated() {
        var p = provider(2020, true);
        var finder = new MovieFinder(new SmartMovieSearch(p));
        try {
            var result = finder.verify(new Answer("", List.of()));
            assertThat(result.matches()).isEmpty();
            assertThat(result.question()).endsWith("?");
        } finally { finder.close(); }
    }
}
