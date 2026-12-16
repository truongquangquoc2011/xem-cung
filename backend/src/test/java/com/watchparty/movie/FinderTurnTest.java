package com.watchparty.movie;

import com.watchparty.movie.MovieModels.MoviePage;
import com.watchparty.movie.MovieModels.MovieDetail;
import com.watchparty.movie.MovieModels.Episode;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class FinderTurnTest {
    private static final String CONAN="bộ phim gì mà bị đầu độc biến thành nhỏ con";
    private static final MovieFinder.Focus CURRENT=new MovieFinder.Focus("conan", "Thám Tử Lừng Danh Conan", "Detective Conan", "1996");
    private MovieFinder finder() {
        var provider=new MovieProvider() {
            public MoviePage search(String query,int page) { return new MoviePage(List.of(),1,1); }
            public MovieDetail detail(String id) {
                if (!id.equals("conan")) return null;
                return new MovieDetail(id,"Thám Tử Lừng Danh Conan","Detective Conan","","1996","",
                    List.of(new Episode("Tập 1","https://a.example/1"),new Episode("Tập 2","https://a.example/2")));
            }
        };
        return new MovieFinder(new SmartMovieSearch(provider));
    }

    @Test void greetingAndAmbiguousCountDoNotGoToModel() {
        try (var ignored = new AutoCloseable() {public void close() {}}) {
            var g=mock(GeminiMovieAssistant.class);var f=finder();
            try {
                var c=new MovieFinderController(f,g,new PlotIndex());
                var hi=c.find(new MovieFinderController.Input(List.of("hi"),null)).getBody();
                assertThat(hi.keepClues()).isTrue();
                assertThat(hi.message()).startsWith("Chào");
                var next=c.find(new MovieFinderController.Input(List.of("phim có cưa máy ở đầu",CONAN,"có mấy bộ vậy"),CURRENT)).getBody();
                assertThat(next.keepClues()).isTrue();
                assertThat(next.newSearch()).isFalse();
                assertThat(next.message()).contains("Conan").doesNotContain("Chainsaw");
                assertThat(next.question()).contains("số tập","số mùa","phim điện ảnh");
                assertThat(next.matches()).isEmpty();
                verifyNoInteractions(g);
            } finally { f.close(); }
        } catch(Exception e) {throw new AssertionError(e);}
    }

    @Test void exactQuestionCountsOnlyTheCurrentCatalogTitle() {
        var f=finder();
        try {
            var r=f.followUp(CURRENT,FinderTurn.Kind.EPISODES);
            assertThat(r.message()).contains("2 tập","Conan","trong kho");
            assertThat(f.followUp(new MovieFinder.Focus("conan","Không phải Conan","Other","1996"),FinderTurn.Kind.EPISODES)
                .message()).contains("chưa xác minh");
        } finally { f.close(); }
    }

    @Test void newPlotDropsEarlierMovieAndCorrectionsStayInCurrentTurn() {
        String next="bộ phim gì mà mấy đứa trẻ phải tìm cách thoát khỏi mê cung trong trảng";
        assertThat(FinderTurn.route(next)).isEqualTo(FinderTurn.Kind.NEW);
        assertThat(MovieFinderController.currentClues(List.of(CONAN,next,"bản đầu tiên á"))).containsExactly(next,"bản đầu tiên á");
        assertThat(FinderTurn.route("không phải, phim tôi nói là bản người thật")).isEqualTo(FinderTurn.Kind.CORRECTION);
        assertThat(FinderTurn.route("có mấy bộ vậy")).isEqualTo(FinderTurn.Kind.COUNT_UNKNOWN);
        assertThat(FinderTurn.route("phim này có bao nhiêu tập vậy")).isEqualTo(FinderTurn.Kind.EPISODES);
        assertThat(FinderTurn.route("phim khác đi")).isEqualTo(FinderTurn.Kind.OTHER);
    }
}
