# FinTrack

A personal finance tracker. Users create an account, connect their bank through Plaid, and see where their money actually goes: month by month, against their own budgets.

**Stack:** React (Vite) · Node.js / Express · MongoDB (Mongoose) · Plaid API · JWT auth

**Live demo:** https://fintrack-qt40.onrender.com Click **Try the demo** to look around without signing up.

## Features

- **Accounts:** sign up and log in. Passwords are hashed with bcrypt; sessions use signed JWTs.
- **Bank connection:** Plaid Link, with the token exchange done server-side.
- **Incremental sync:** `/transactions/sync` with a cursor saved per user, so each sync fetches only what changed.
- **Persistence:** transactions are stored in MongoDB, so data survives restarts and the dashboard loads without calling Plaid.
- **Real spending:** transfers between your own accounts and credit card payments are excluded from totals.
- **Monthly view:** spent, income, net, and a spending-by-category breakdown for any month.
- **Trend chart:** spent vs. income for the last six months, drawn in plain SVG.
- **Budgets:** set a monthly limit per category; the dashboard shows progress and flags categories that are over budget.
- **One-click demo:** a shared sandbox account with a test bank already connected, so anyone can try the app in seconds.

## How it works

1. The user logs in. The server returns a JWT, which the browser sends with every request.
2. The React app asks the server for a short-lived `link_token` for that user.
3. The user logs into their bank in Plaid Link. Plaid returns a one-time `public_token`.
4. The server exchanges the `public_token` for a permanent `access_token` and stores it on the user's record. It is never sent to the browser.
5. On sync, the server calls `/transactions/sync` with the user's saved cursor, upserts new and changed transactions into MongoDB, deletes removed ones, and saves the new cursor.
6. The demo account skips Plaid Link: in sandbox, the server creates a test `public_token` with `/sandbox/public_token/create` and runs the same exchange and sync.

## Run locally

1. Get Plaid sandbox keys at https://dashboard.plaid.com and a free MongoDB Atlas cluster at https://www.mongodb.com/atlas.
2. Start the server:
   ```bash
   cd server
   cp .env.example .env   # fill in Plaid keys, MONGODB_URI, JWT_SECRET
   npm install
   npm run dev
   ```
3. In a second terminal, start the client:
   ```bash
   cd client
   npm install
   npm run dev
   ```
4. Open http://localhost:5173. Either click **Try the demo**, or sign up, click **Connect a bank**, and log in with the sandbox credentials `user_good` / `pass_good`.

## Deploy (Render, free)

The app deploys as one Render web service: Express serves the API and the built React app from the same URL.

1. In Render, choose **New > Blueprint** and select this repo. `render.yaml` configures the service.
2. Enter `PLAID_CLIENT_ID`, `PLAID_SECRET`, and `MONGODB_URI` when prompted. `JWT_SECRET` is generated automatically.
3. In MongoDB Atlas > Network Access, allow connections from anywhere (`0.0.0.0/0`), since Render's free tier has no fixed IP.
4. Open the URL Render gives you and add it to the top of this README.

## Roadmap

- [x] Plaid Link and transaction sync
- [x] MongoDB persistence and user accounts
- [x] Exclude transfers and credit card payments from spending
- [x] Monthly trend chart and budget limits
- [x] One-click demo account
- [x] Deploy config (Render)
- [ ] AI spending insights
