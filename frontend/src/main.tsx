import { MovieFinderChat } from './components/MovieFinderChat';
import { AccountDialog } from './components/AccountControls';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { NoelTheme } from './components/NoelTheme';
import { HomePage } from './pages/HomePage';
import { MovieDetailPage } from './pages/MovieDetailPage';
import { movieDetailPath } from './components/MovieSocialActions';
import { MovieBrowsePage } from './pages/MovieBrowsePage';
import { RoomPage } from './pages/RoomPage';
import { WatchPage } from './pages/WatchPage';
import { webVisitTotal } from './webVisits';
import './styles.css';
import './noel.css';

function HomeEntry() {
  const [params] = useSearchParams();
  const film = params.get('phim');
  return film && film.length <= 300 ? <Navigate to={movieDetailPath(film)} replace /> : <HomePage />;
}

void webVisitTotal();

// Không dùng StrictMode: nó mount 2 lần khi dev, làm WebSocket vào/ra phòng 2 lần.
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <NoelTheme />
    <DesktopUpdateBanner />
    <AccountDialog />
    <MovieFinderChat />
    <Routes>
      <Route path="/" element={<HomeEntry />} />
      <Route path="/phim/:movieId" element={<MovieDetailPage />} />
      <Route path="/movies" element={<MovieBrowsePage />} />
      <Route path="/room/:roomId" element={<RoomPage />} />
      <Route path="/xem/:movieId" element={<WatchPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>,
);
