# MERRYMADE

A retro ASCII-art AI Christmas host for friend groups: create a group, friends
join with an invite code, then the AI host plans the party (blueprint), runs
Secret Santa, hosts the Christmas Chaos challenge game, and delivers a recap.

**Live: https://merrymade-kgmo.vercel.app/**

## Stack

- React + Vite frontend, plain CSS, terminal/ASCII styling
- Vercel serverless functions in `/api` (Node)
- Firebase Firestore + Anonymous Auth (no signup friction — just a nickname)
- ILMU AI (called only from serverless functions; key lives in Vercel env vars)

## How to use

1. Open the live URL. You're signed in anonymously.
2. **Create group** — name, event date, gift budget → you get an invite code
   like `NOEL-4K7Q`.
3. Share the code; friends **join with code** + nickname, interests, wishlist,
   food preference. The lobby shows everyone in realtime.
4. Owner generates the **AI blueprint** (schedule, potluck, 3 challenges,
   special recommendation). Regenerating is rate-limited (1/min).
5. Owner runs the **Secret Santa draw** (3+ members; optional exclusions like
   `alice-bob`). Everyone privately reveals their own mission — nobody,
   including the owner, can see others' assignments. Per-member AI gift ideas
   are one tap away (labelled *suggestions, not purchases*).
6. Owner starts the **Christmas Chaos rounds** one at a time; members submit
   answers; owner closes each round; everyone votes for a favourite (not
   self). Scoring is computed server-side: +10 per submission, +5 per vote.
7. Owner triggers the **AI announcement** (funny lines + an award per member).
8. **Christmas Recap** page: winner, awards, plan title, member list, and a
   share link. Music toggle (`♪ MUSIC`) plays public-domain carols as 8-bit
   chiptune — no copyrighted recordings.

## Setup for development

```bash
npm install
cp .env.example .env.local   # fill in the values (see below)
npm run dev                  # frontend on :5173
node scripts/dev-server.mjs  # real /api functions on :3001 (vite proxies /api)
```

`scripts/` also contains clearly-labelled test harnesses and E2E scripts
(`test-santa-cycle.mjs`, `test-santa-e2e.mjs`, `test-chaos-e2e.mjs`,
`test-real-blueprint.mjs`). None of them ship to production; the local JSON
test harness (`local-api.mjs`) is a stand-in used before real credentials
existed and is never deployed.

## Firebase setup (one time)

1. Create a project at https://console.firebase.google.com.
2. **Build → Firestore Database → Create database** (production mode).
3. **Build → Authentication → Sign-in method → enable Anonymous**.
4. **Project settings → Your apps → Web app (`</>`)**: the config values go
   into the `VITE_FIREBASE_*` env vars.
5. **Project settings → Service accounts → Generate new private key**:
   the JSON's `project_id`, `client_email`, `private_key` go into the server
   env vars. Store the key as a single line with literal `\n` for newlines.
6. **Firestore → Rules**: paste the contents of `firestore.rules` and click
   Publish. Re-paste whenever `firestore.rules` changes in the repo.

## Environment variables (placeholders — never commit real values)

Copy `.env.example` to `.env.local` and fill in:

| Variable | Source | Used by |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase web config | client (baked at build) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase web config | client |
| `VITE_FIREBASE_PROJECT_ID` | Firebase web config | client |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase web config | client |
| `VITE_FIREBASE_APP_ID` | Firebase web config | client |
| `FIREBASE_PROJECT_ID` | service-account JSON | `/api` functions |
| `FIREBASE_CLIENT_EMAIL` | service-account JSON | `/api` functions |
| `FIREBASE_PRIVATE_KEY` | service-account JSON (single line, `\n` escaped) | `/api` functions |
| `ILMU_API_BASE` | ILMU AI docs (`https://api.ilmu.ai/v1/chat/completions`) | `/api` AI calls |
| `ILMU_API_KEY` | ILMU AI key | `/api` AI calls (server-only) |
| `ILMU_MODEL` | ILMU AI model name | `/api` AI calls |

On Vercel, set the same variables in **Settings → Environment Variables**.
`VITE_*` values must be present before the build (redeploy after changing).

## Deploy: GitHub → Vercel

**Important:** `package.json` pins Node 22 (`engines`) and overrides
`jwks-rsa`'s `jose` to v5 (CJS) — both are required or /api functions
crash on Vercel with ERR_REQUIRE_ESM. Don't remove them.

1. Push the repo to GitHub (`.env.local` and service-account keys are
   gitignored — verify with `git status`).
2. https://vercel.com → Add New → Project → import the repo (Vite preset).
3. Add the environment variables above (all environments).
4. Deploy. Every push to `main` auto-deploys.

## Data model (Firestore)

```
groups/{inviteCode}            name, eventDate, budget, ownerId, status
  members/{uid}                nickname, interests, wishlist, food
  santa/{giverUid}             own mission only (rules-enforced)
  blueprint/doc                AI-generated plan (server write)
  chaos/{1..3}                 round doc + submissions/{uid} + votes/{voterUid}
  leaderboard/doc              server-computed standings
  announcement/doc             AI farewell + awards
groupsByUser/{uid}             server-managed user→group map (client: no access)
```

## Chaos voting flow

The owner opens a round → members submit answers → the owner closes the
round → members then vote ("vote for your favourite, not your own").
Vote points are computed when the owner presses **"score round N now
(count latest votes)"** on the closed round — press it again after
everyone has voted so the +5s land on the leaderboard.

## Security notes

- AI calls run only in `/api`; the API key never reaches the client.
- All privileged writes (groups, santa, blueprint, chaos rounds, scoring,
  announcement) go through serverless functions using the Admin SDK.
- Firestore rules: members read their group's data; santa docs are readable
  only by their own giver; clients may write only their own member doc,
  their own chaos submissions (no points fields), and their own vote doc.
- Only nicknames, interests, wishlists, and food preferences are collected —
  no emails, IDs, or sensitive data.
- **firestore.rules must be pasted into the Firebase console**
  (Firestore → Rules → Publish) and re-pasted whenever the repo copy
  changes — rules are not deployed automatically.
