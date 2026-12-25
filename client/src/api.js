// Small helper so every request automatically sends the login token.
const TOKEN_KEY = 'fintrack_token';

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage blocked: user just has to log in again next time */ }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the FinTrack server. Is it running? (cd server && npm run dev)");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Our server always answers errors with JSON. No JSON means the request never
    // reached it (usually the server isn't running, or it crashed on startup).
    const fallback = res.status >= 500
      ? "Can't reach the FinTrack server. Check the server terminal: is it running, and did it connect to MongoDB?"
      : 'Something went wrong';
    const err = new Error(data.error || fallback);
    err.status = res.status;
    throw err;
  }
  return data;
}
