import { useCallback, useEffect, useState } from 'react';
import { usePlaidLink } from 'react-plaid-link';
import { api } from '../api.js';
import TrendChart from './TrendChart.jsx';

export default function Dashboard({ user, onLogout, onBankLinked }) {
  const [linkToken, setLinkToken] = useState(null);
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [trends, setTrends] = useState([]);
  const [month, setMonth] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null); // category whose budget is being edited
  const [draft, setDraft] = useState('');

  // Load the summary, transactions and trend for a month from OUR database (no Plaid call)
  const load = useCallback(async (m) => {
    const [s, tr] = await Promise.all([api(`/summary${m ? `?month=${m}` : ''}`), api('/trends')]);
    setSummary(s);
    setTrends(tr.months);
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
    if (!user.isDemo) {
      api('/link-token', { method: 'POST' })
        .then((d) => setLinkToken(d.link_token))
        .catch((err) => setStatus(err.message));
    }
    if (user.bankLinked) load().catch((err) => setStatus(err.message));
  }, [user.bankLinked, user.isDemo, load]);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: async (public_token) => {
      setStatus('Linking bank…');
      await api('/exchange', { method: 'POST', body: { public_token } });
      onBankLinked();
      await sync();
    },
  });

  async function saveBudget(category, limit) {
    try {
      const { budgets } = await api('/budgets', { method: 'PUT', body: { category, limit } });
      setSummary((s) => ({ ...s, budgets }));
      setEditing(null);
    } catch (err) {
      setStatus(err.message);
    }
  }

  // One row per category that has spending this month or a budget set
  const budgets = summary?.budgets || {};
  const spentBy = Object.fromEntries((summary?.byCategory || []).map((c) => [c.category, c.total]));
  const rows = [...new Set([...Object.keys(spentBy), ...Object.keys(budgets)])]
    .map((category) => ({ category, total: spentBy[category] || 0, limit: budgets[category] }))
    .sort((a, b) => b.total - a.total);
  const maxSpent = Math.max(...rows.map((r) => r.total), 1);
  const overBudget = rows.filter((r) => r.limit && r.total > r.limit);

  return (
    <main>
      <header className="topbar">
        <h1>FinTrack</h1>
        <div className="user">
          <span className="muted">{user.isDemo ? 'Demo account' : user.email}</span>
          <button className="secondary" onClick={onLogout}>Log out</button>
        </div>
      </header>

      {user.isDemo && (
        <p className="banner">
          You're viewing a demo with Plaid sandbox data. Sign up to connect your own bank.
        </p>
      )}

      <div className="actions">
        {!user.isDemo && (
          <button onClick={() => open()} disabled={!ready}>
            {user.bankLinked ? 'Reconnect bank' : 'Connect a bank'}
          </button>
        )}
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

          {trends.length > 1 && (
            <section>
              <h2>Last {trends.length} months</h2>
              <TrendChart months={trends} />
            </section>
          )}

          <section>
            <h2>Spending and budgets · {formatMonth(summary.month)}</h2>
            <p className="muted small">
              Transfers between your own accounts and credit card payments are not counted.
              {overBudget.length > 0 && (
                <strong className="out">
                  {' '}Over budget in {overBudget.length} {overBudget.length === 1 ? 'category' : 'categories'}.
                </strong>
              )}
            </p>
            {rows.length === 0 ? (
              <p className="muted">No spending this month.</p>
            ) : (
              <ul className="categories">
                {rows.map(({ category, total, limit }) => {
                  const over = limit && total > limit;
                  const width = limit ? Math.min(total / limit, 1) * 100 : (total / maxSpent) * 100;
                  return (
                    <li key={category}>
                      <div className="cat-row">
                        <span>{prettify(category)}</span>
                        <span>
                          <strong className={over ? 'out' : ''}>${total.toFixed(2)}</strong>
                          {limit ? <span className="muted"> of ${limit.toFixed(2)}</span> : null}
                          <button
                            className="link small-btn"
                            onClick={() => {
                              setEditing(category);
                              setDraft(limit ? String(limit) : '');
                            }}
                          >
                            {limit ? 'Edit' : 'Set budget'}
                          </button>
                        </span>
                      </div>
                      <div className="bar">
                        <div className={over ? 'over' : limit ? 'budgeted' : ''} style={{ width: `${width}%` }} />
                      </div>
                      {editing === category && (
                        <form
                          className="budget-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveBudget(category, draft === '' ? null : Number(draft));
                          }}
                        >
                          <span className="muted small">Monthly limit $</span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            autoFocus
                          />
                          <button type="submit">Save</button>
                          {limit ? (
                            <button type="button" className="secondary" onClick={() => saveBudget(category, null)}>
                              Remove
                            </button>
                          ) : null}
                          <button type="button" className="link" onClick={() => setEditing(null)}>Cancel</button>
                        </form>
                      )}
                    </li>
                  );
                })}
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
