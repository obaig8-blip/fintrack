import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import AuthForm from './components/AuthForm.jsx';
import Dashboard from './components/Dashboard.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);

  // On page load, if we have a saved token, ask the server who we are
  useEffect(() => {
    if (!getToken()) return setChecking(false);
    api('/me')
      .then(setUser)
      .catch(() => setToken(null)) // expired or invalid: back to login
      .finally(() => setChecking(false));
  }, []);

  function logout() {
    setToken(null);
    setUser(null);
  }

  if (checking) return <main><p className="muted">Loading…</p></main>;
  if (!user) return <AuthForm onLoggedIn={setUser} />;
  return (
    <Dashboard
      user={user}
      onLogout={logout}
      onBankLinked={() => setUser({ ...user, bankLinked: true })}
    />
  );
}
