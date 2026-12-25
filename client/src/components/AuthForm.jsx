import { useState } from 'react';
import { api, setToken } from '../api.js';

export default function AuthForm({ onLoggedIn }) {
  const [mode, setMode] = useState('login'); // 'login' or 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api(`/auth/${mode}`, { method: 'POST', body: { email, password } });
      setToken(data.token);
      onLoggedIn({ email: data.email, bankLinked: data.bankLinked });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function tryDemo() {
    setError('');
    setBusy(true);
    try {
      const data = await api('/auth/demo', { method: 'POST' });
      setToken(data.token);
      onLoggedIn({ email: data.email, bankLinked: true, isDemo: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <h1>FinTrack</h1>
      <p className="muted">See where your money actually goes.</p>
      <form onSubmit={submit} className="card">
        <h2>{mode === 'login' ? 'Log in' : 'Create an account'}</h2>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={mode === 'register' ? 8 : undefined}
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}
        </button>
        <p className="muted small">
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Sign up' : 'Log in'}
          </button>
        </p>
      </form>
      <div className="demo">
        <p className="muted small">Just looking around?</p>
        <button type="button" className="secondary" onClick={tryDemo} disabled={busy}>
          Try the demo (no sign-up)
        </button>
      </div>
    </main>
  );
}
