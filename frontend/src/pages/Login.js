import React, {useState, useEffect} from 'react';
import { useNavigate } from 'react-router-dom';
import { register, login } from '../api';

export default function Login(){
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [msg,setMsg]=useState('');
  const navigate = useNavigate();

  // if already logged in, send to datasets
  useEffect(() => {
    if(localStorage.getItem('token')){
      navigate('/datasets/view', { replace: true });
    }
  }, [navigate]);


  async function handleRegister(e){
    e.preventDefault();
    try{
      const res = await register(email,password);
      console.log('register response', res);
      setMsg('Registered. Token received.');
      localStorage.setItem('token', res.access_token);
      window.dispatchEvent(new Event('auth-changed'));
      navigate('/datasets/view', { replace: true });
    }catch(err){ setMsg(err.response?.data?.detail || err.message) }
  }
  async function handleLogin(e){
    e.preventDefault();
    try{
      const res = await login(email,password);
      console.log('login response', res);
      setMsg('Logged in.');
      localStorage.setItem('token', res.access_token);
      window.dispatchEvent(new Event('auth-changed'));
      navigate('/datasets/view', { replace: true });
    }catch(err){ setMsg(err.response?.data?.detail || err.message) }
  }
  return (
    <div className="col-md-4 offset-md-4">
      <h2>Auth</h2>
      <form>
        <div className="form-group">
          <label>Email</label>
          <input className="form-control" placeholder="email" value={email} onChange={e=>setEmail(e.target.value)} />
        </div>
        <div className="form-group">
          <label>Password</label>
          <input className="form-control" placeholder="password" type="password" value={password} onChange={e=>setPassword(e.target.value)} />
        </div>
        {/* use explicit button types to avoid accidental form submission */}
        <button type="button" className="btn btn-primary mr-2" onClick={handleRegister}>Register</button>
        <button type="button" className="btn btn-success" onClick={handleLogin}>Login</button>
      </form>
      {msg && <div className="mt-2 alert alert-info">{msg}</div>}
    </div>
  )
}
