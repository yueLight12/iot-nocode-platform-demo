import React, { useEffect, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate } from 'react-router-dom';
import { me } from './api';
import Login from './pages/Login';
import DatasetsView from './pages/DatasetsView';
import DatasetsPreprocess from './pages/DatasetsPreprocess';
import Train from './pages/Train';
import Validate from './pages/Validate';
import IoT from './pages/IoT';
import WorkspaceTransfer from './pages/WorkspaceTransfer';
import RealtimeData from './pages/RealtimeData';

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [openData, setOpenData] = useState(true);
  const [openML, setOpenML] = useState(true);
  const [openIoT, setOpenIoT] = useState(true);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  function handleLogout() {
    localStorage.removeItem('token');
    setToken(null);
    window.location.href = '/';
  }

  useEffect(() => {
    function refreshToken() {
      setToken(localStorage.getItem('token'));
    }
    window.addEventListener('storage', refreshToken);
    window.addEventListener('auth-changed', refreshToken);
    return () => {
      window.removeEventListener('storage', refreshToken);
      window.removeEventListener('auth-changed', refreshToken);
    };
  }, []);

  useEffect(() => {
    async function loadMe() {
      if (!token) {
        setUserEmail('');
        return;
      }
      try {
        const r = await me();
        setUserEmail(r.email || '');
      } catch {
        setUserEmail('');
      }
    }
    loadMe();
  }, [token]);

  if (!token) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`app-sidebar ${sidebarHidden ? 'is-hidden' : ''}`}>
        <div className="app-brand">No-Code IoT Studio</div>
        {userEmail && <div className="user-badge">Logged in as: {userEmail}</div>}

        <div className="side-group">
          <button type="button" className="side-group-toggle" onClick={() => setOpenData(v => !v)}>
            Data {openData ? 'v' : '>'}
          </button>
          {openData && (
            <div className="side-links">
              <NavLink to="/datasets/view" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                Upload / View Datasets
              </NavLink>
              <NavLink to="/datasets/preprocess" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                Preprocess Datasets
              </NavLink>
              <NavLink to="/workspace-transfer" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                Workspace Transfer
              </NavLink>
            </div>
          )}
        </div>

        <div className="side-group">
          <button type="button" className="side-group-toggle" onClick={() => setOpenML(v => !v)}>
            Machine Learning {openML ? 'v' : '>'}
          </button>
          {openML && (
            <div className="side-links">
              <NavLink to="/train" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                Train Models
              </NavLink>
              <NavLink to="/validate" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                Validate Models
              </NavLink>
            </div>
          )}
        </div>

        <div className="side-group">
          <button type="button" className="side-group-toggle" onClick={() => setOpenIoT(v => !v)}>
            IoT {openIoT ? 'v' : '>'}
          </button>
          {openIoT && (
            <div className="side-links">
              <NavLink to="/iot" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                IoT Connection & Device Code
              </NavLink>
              <NavLink to="/iot/realtime" className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                Real-Time Data
              </NavLink>
            </div>
          )}
        </div>

        <button type="button" className="btn btn-outline-light btn-sm mt-auto" onClick={handleLogout}>
          Logout
        </button>
      </aside>

      <main className="app-content">
        <button
          type="button"
          className="btn btn-sm btn-outline-primary menu-toggle-btn"
          onClick={() => setSidebarHidden(v => !v)}
        >
          {sidebarHidden ? 'Show Menu' : 'Hide Menu'}
        </button>
        <Routes>
          <Route path="/" element={<Navigate to="/datasets/view" replace />} />
          <Route path="/login" element={<Navigate to="/datasets/view" replace />} />
          <Route path="/datasets" element={<Navigate to="/datasets/view" replace />} />
          <Route path="/datasets/view" element={<RequireAuth><DatasetsView /></RequireAuth>} />
          <Route path="/datasets/preprocess" element={<RequireAuth><DatasetsPreprocess /></RequireAuth>} />
          <Route path="/workspace-transfer" element={<RequireAuth><WorkspaceTransfer /></RequireAuth>} />
          <Route path="/train" element={<RequireAuth><Train /></RequireAuth>} />
          <Route path="/validate" element={<RequireAuth><Validate /></RequireAuth>} />
          <Route path="/iot" element={<RequireAuth><IoT /></RequireAuth>} />
          <Route path="/iot/realtime" element={<RequireAuth><RealtimeData /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/datasets/view" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function RequireAuth({ children }) {
  const token = localStorage.getItem('token');
  const navigate = useNavigate();
  useEffect(() => {
    if (!token) {
      navigate('/');
    }
  }, [token, navigate]);
  return token ? children : null;
}
