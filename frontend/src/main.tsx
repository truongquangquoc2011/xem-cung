import { MovieFinderChat } from './components/MovieFinderChat';
import { AccountDialog } from './components/AccountControls';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { HomePage } from './pages/HomePage';
import { MovieBrowsePage } from './pages/MovieBrowsePage';
import { RoomPage } from './pages/RoomPage';
import { WatchPage } from './pages/WatchPage';
import { webVisitTotal } from './webVisits';
import './styles.css';

void webVisitTotal();

// Không dùng StrictMode: nó mount 2 lần khi dev, làm WebSocket vào/ra phòng 2 lần.
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <DesktopUpdateBanner />
    <AccountDialog />
    <MovieFinderChat />
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/movies" element={<MovieBrowsePage />} />
      <Route path="/room/:roomId" element={<RoomPage />} />
      <Route path="/xem/:movieId" element={<WatchPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>,
);
