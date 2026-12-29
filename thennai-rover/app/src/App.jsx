import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ConnectivityProvider } from './context/ConnectivityContext.jsx';
import Assistant from './pages/Assistant.jsx';
import Drive from './pages/Drive.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Logs from './pages/Logs.jsx';
import Settings from './pages/Settings.jsx';
import Splash from './pages/Splash.jsx';

export default function App() {
  return (
    <ConnectivityProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Splash />} />
          <Route path="/login" element={<Login />} />
          <Route path="/home" element={<Home />} />
          <Route path="/drive" element={<Drive />} />
          <Route path="/logs" element={<Logs />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ConnectivityProvider>
  );
}
