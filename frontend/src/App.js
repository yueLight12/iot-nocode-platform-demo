import React, { useEffect } from 'react';
import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import Login from './pages/Login';
import Datasets from './pages/Datasets';
import Train from './pages/Train';
import IoT from './pages/IoT';

export default function App(){
  const token = localStorage.getItem('token');
  function handleLogout(){
    localStorage.removeItem('token');
    window.location.href = '/';
  }

  return (
    <div className="container py-4">
      <nav className="navbar navbar-expand-lg navbar-light bg-light mb-4">
        <Link className="navbar-brand" to="/">No‑Code IoT</Link>
        <div className="collapse navbar-collapse">
          <ul className="navbar-nav mr-auto">
            <li className="nav-item"><Link className="nav-link" to="/datasets">Datasets</Link></li>
            <li className="nav-item"><Link className="nav-link" to="/train">Train</Link></li>
            <li className="nav-item"><Link className="nav-link" to="/iot">IoT</Link></li>
          </ul>
          {token && (
            <span className="navbar-text mr-2">Logged in</span>
          )}
          {token && <button className="btn btn-outline-secondary btn-sm" onClick={handleLogout}>Logout</button>}
        </div>
      </nav>
      <Routes>
        <Route path="/" element={<Login/>} />
        <Route path="/datasets" element={<RequireAuth><Datasets/></RequireAuth>} />
        <Route path="/train" element={<RequireAuth><Train/></RequireAuth>} />
        <Route path="/iot" element={<RequireAuth><IoT/></RequireAuth>} />
      </Routes>
    </div>
  )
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
