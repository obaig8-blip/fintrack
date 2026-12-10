import { useCallback, useEffect, useState } from 'react';
import { usePlaidLink } from 'react-plaid-link';
import { api } from '../api.js';

export default function Dashboard({ user, onLogout, onBankLinked }) {
  const [linkToken, setLinkToken] = useState(null);
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [month, setMonth] = useState('');
  const [status, setStatus] = useState('');

  // Load the summary + transactions for a month from OUR database (no Plaid call)
  const load = useCallback(async (m) => {
    const s = await api(`/summary${m ? `?month=${m}` : ''}`);
    setSummary(s);
    setMonth(s.month || '');
    if (s.month) {
      const t = await api(`/transactions?month=${s.month}`);
      setTransactions(t.transactions);
    } else {
      setTransactions([]);
    }
  }, []);

  // Fetch new transactions from Plaid into the database, then reload
  async function sync() {
    try {
      setStatus('Syncing with your bank…');
      const r = await api('/transactions/sync', { method: 'POST' });
      await load(month);
      setStatus(
        r.added + r.modified + r.removed === 0
          ? 'Up to date. (New sandbox data can take a few seconds. Try Sync again.)'
          : `Synced: ${r.added} new, ${r.modified} updated, ${r.removed} removed.`
      );
    } catch (err) {
      setStatus(err.message);
    }
  }

  useEffect(() => {
    api('/link-token', { method: 'POST' })
      .then((d) => setLinkToken(d.link_token))
      .catch((err) => setStatus(err.message));
    if (user.bankLinked) load().catch((err) => setStatus(err.message));
  }, [user.bankLinked, load]);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: async (public_token) => {
      setStatus('Linking bank…');
      await api('/exchange', { method: 'POST', body: { public_token } });
      onBankLinked();
      await sync();
    },
  });

  return (
    <main>
      <header className="topbar">
        <h1>FinTrack</h1>
        <div className="user">
          <span className="muted">{user.email}</span>
          <button className="secondary" onClick={onLogout}>Log out</button>
        </div>
      </header>

      <div className="actions">
        <button onClick={() => open()} disabled={!ready}>
          {user.bankLinked ? 'Reconnect bank' : 'Connect a bank'}
        </button>
        <button onClick={sync} disabled={!user.bankLinked}>Sync</button>
        {summary?.months?.length > 0 && (
          <select value={month} onChange={(e) => load(e.target.value)}>
            {summary.months.map((m) => (
              <option key={m} value={m}>{formatMonth(m)}</option>
            ))}
          </select>
        )}
      </div>
      {status && <p className="status">{status}</p>}

      {!user.bankLinked && (
        <p className="muted">Connect a bank to get started. In Sandbox, log in with user_good / pass_good.</p>
      )}

      {summary?.month && (
        <>
          <section className="stats">
            <Stat label="Spent" value={summary.spent} tone="out" />
            <Stat label="Income" value={summary.income} tone="in" />
            <Stat label="Net" value={summary.net} tone={summary.net >= 0 ? 'in' : 'out'} />
          </section>

          <section>
            <h2>Spending by category · {formatMonth(summary.month)}</h2>
            <p className="muted small">Transfers between your own accounts and credit card payments are not counted.</p>
            {summary.byCategory.length === 0 ? (
              <p className="muted">No spending this month.</p>
            ) : (
              <ul className="categories">
                {summary.byCategory.map(({ category, total }) => (
                  <li key={category}>
                    <div className="cat-row">
                      <span>{prettify(category)}</span>
                      <strong>${total.toFixed(2)}</strong>
                    </div>
                    <div className="bar">
                      <div style={{ width: `${(total / summary.byCategory[0].total) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2>Transactions</h2>
            <table>
              <thead>
                <tr><th>Date</th><th>Merchant</th><th>Category</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id} className={t.excluded ? 'excluded' : ''} title={t.excluded ? 'Not counted as spending' : ''}>
                    <td>{t.date}</td>
                    <td>{t.name}</td>
                    <td>{prettify(t.category)}</td>
                    <td className={t.amount > 0 ? 'out' : 'in'}>
                      {t.amount > 0 ? '-' : '+'}${Math.abs(t.amount).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </main>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="stat">
      <span className="muted small">{label}</span>
      <strong className={tone}>${Math.abs(value).toFixed(2)}</strong>
    </div>
  );
}

function prettify(s) {
  return s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
}
