import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Configuration, PlaidApi, PlaidEnvironments, Products, CountryCode } from 'plaid';
import { connectDB } from './db.js';
import { requireAuth } from './middleware/auth.js';
import User from './models/User.js';
import Transaction from './models/Transaction.js';

const app = express();
// In production the React app is served by this same server (same origin),
// so CORS is only needed for local development (Vite on port 5173).
if (process.env.NODE_ENV !== 'production') app.use(cors());
app.use(express.json());

// Health check for the hosting platform
app.get('/api/health', (req, res) => res.json({ ok: true }));

// --- Plaid client -----------------------------------------------------------
// Secrets live ONLY on the server (.env). The browser never sees them.
const plaid = new PlaidApi(
  new Configuration({
    basePath: PlaidEnvironments[process.env.PLAID_ENV || 'sandbox'],
    baseOptions: {
      headers: {
        'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID,
        'PLAID-SECRET': process.env.PLAID_SECRET,
      },
    },
  })
);

// Money moving between your own accounts, or paying off a credit card,
// is not real spending, so it is left out of the spending totals.
const NOT_SPENDING_CATEGORIES = ['TRANSFER_IN', 'TRANSFER_OUT'];
const NOT_SPENDING_DETAILED = ['LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'];

function isRealSpendingOrIncome(t) {
  return !NOT_SPENDING_CATEGORIES.includes(t.category) && !NOT_SPENDING_DETAILED.includes(t.detailedCategory);
}

function makeToken(user) {
  return jwt.sign({ sub: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

// ============================================================================
// Auth
// ============================================================================

app.post('/api/auth/register', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return res.status(409).json({ error: 'An account with that email already exists' });

    // Store a bcrypt hash, never the password itself. 12 = cost factor (slower = harder to crack).
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ email, passwordHash });
    res.status(201).json({ token: makeToken(user), email: user.email, bankLinked: false });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: (email || '').toLowerCase() });
    // Same message for "no such user" and "wrong password", so attackers can't
    // use the login form to discover which emails have accounts.
    if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }
    res.json({ token: makeToken(user), email: user.email, bankLinked: !!user.plaidAccessToken });
  } catch (err) {
    next(err);
  }
});

app.get('/api/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ error: 'Account not found' });
    res.json({ email: user.email, bankLinked: !!user.plaidAccessToken });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Plaid (all routes below require a logged-in user)
// ============================================================================

// 1) Frontend asks for a short-lived link_token to open Plaid Link
app.post('/api/link-token', requireAuth, async (req, res, next) => {
  try {
    const { data } = await plaid.linkTokenCreate({
      user: { client_user_id: req.userId }, // the real logged-in user now
      client_name: 'FinTrack',
      products: [Products.Transactions],
      country_codes: [CountryCode.Us],
      language: 'en',
    });
    res.json({ link_token: data.link_token });
  } catch (err) {
    next(err);
  }
});

// 2) Swap the one-time public_token for a permanent access_token, server-side,
//    and save it on this user's record in the database.
app.post('/api/exchange', requireAuth, async (req, res, next) => {
  try {
    const { public_token } = req.body;
    const { data } = await plaid.itemPublicTokenExchange({ public_token });
    await User.findByIdAndUpdate(req.userId, { plaidAccessToken: data.access_token, plaidCursor: null });
    await Transaction.deleteMany({ userId: req.userId }); // fresh start for a newly linked bank
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 3) Pull only what changed since this user's last cursor, and save it to MongoDB.
app.post('/api/transactions/sync', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user?.plaidAccessToken) return res.status(400).json({ error: 'No bank linked yet' });

    let cursor = user.plaidCursor;
    let hasMore = true;
    let added = 0, modified = 0, removed = 0;

    while (hasMore) {
      const { data } = await plaid.transactionsSync({
        access_token: user.plaidAccessToken,
        cursor: cursor ?? undefined,
      });

      // Insert new transactions and update changed ones (upsert = update or insert)
      const upserts = [...data.added, ...data.modified].map((t) => ({
        updateOne: {
          filter: { userId: user._id, plaidId: t.transaction_id },
          update: {
            $set: {
              date: t.date,
              name: t.merchant_name || t.name,
              amount: t.amount,
              category: t.personal_finance_category?.primary || 'OTHER',
              detailedCategory: t.personal_finance_category?.detailed || '',
              pending: t.pending,
            },
          },
          upsert: true,
        },
      }));
      if (upserts.length) await Transaction.bulkWrite(upserts);

      const removedIds = data.removed.map((t) => t.transaction_id);
      if (removedIds.length) await Transaction.deleteMany({ userId: user._id, plaidId: { $in: removedIds } });

      added += data.added.length;
      modified += data.modified.length;
      removed += removedIds.length;
      cursor = data.next_cursor;
      hasMore = data.has_more;
    }

    // Save the cursor so the next sync only fetches what changed after this point
    user.plaidCursor = cursor;
    await user.save();

    res.json({ added, modified, removed });
  } catch (err) {
    next(err);
  }
});

// Transactions for one month (?month=YYYY-MM), newest first
app.get('/api/transactions', requireAuth, async (req, res, next) => {
  try {
    const filter = { userId: req.userId };
    if (req.query.month) filter.date = { $regex: `^${req.query.month.replace(/[^0-9-]/g, '')}` };
    const txns = await Transaction.find(filter).sort({ date: -1 }).lean();
    res.json({
      transactions: txns.map((t) => ({
        id: t._id,
        date: t.date,
        name: t.name,
        amount: t.amount,
        category: t.category,
        excluded: !isRealSpendingOrIncome(t), // shown in the table, but greyed out
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Monthly summary: real spending by category, income, and the list of months available
app.get('/api/summary', requireAuth, async (req, res, next) => {
  try {
    const all = await Transaction.find({ userId: req.userId }).lean();
    const months = [...new Set(all.map((t) => t.date.slice(0, 7)))].sort().reverse();
    const month = req.query.month || months[0];
    const inMonth = all.filter((t) => t.date.startsWith(month) && isRealSpendingOrIncome(t));

    const byCategory = {};
    let spent = 0;
    let income = 0;
    for (const t of inMonth) {
      if (t.amount > 0) {
        spent += t.amount;
        byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
      } else {
        income += -t.amount;
      }
    }

    res.json({
      month,
      months,
      spent: round(spent),
      income: round(income),
      net: round(income - spent),
      byCategory: Object.entries(byCategory)
        .map(([category, total]) => ({ category, total: round(total) }))
        .sort((a, b) => b.total - a.total),
    });
  } catch (err) {
    next(err);
  }
});

function round(n) {
  return Math.round(n * 100) / 100;
}

// --- Serve the built React app (production) ----------------------------------
// After `npm run build` in /client, the site lives in client/dist.
// Any non-API route returns index.html so React handles the page.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// Unknown API routes get a JSON 404 instead of HTML
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler: log the real error, send a clean message back
app.use((err, req, res, next) => {
  const plaidError = err.response?.data;
  console.error(plaidError || err);
  res.status(500).json({ error: plaidError?.error_message || 'Server error' });
});

// Fail fast with a clear message if a required setting is missing
const required = ['PLAID_CLIENT_ID', 'PLAID_SECRET', 'MONGODB_URI', 'JWT_SECRET'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const PORT = process.env.PORT || 8000;
connectDB()
  .then(() => app.listen(PORT, () => console.log(`FinTrack API running on http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('Could not connect to MongoDB:', err.message);
    process.exit(1);
  });
