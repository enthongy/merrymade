# MERRYMADE

A retro ASCII-art AI Christmas host for friend groups: create a group, friends
join with an invite code, then an AI host plans the party, runs Secret Santa,
and hosts a chaos challenge game.

## Stack

- React + Vite frontend, plain CSS, terminal/ASCII styling
- Vercel serverless functions in `/api` (Node)
- Firebase Firestore + Anonymous Auth
- ILMU AI (called only from serverless functions; key lives in Vercel env vars)

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the VITE_FIREBASE_* values
npm run dev
```

## Firebase setup (one time)

1. Create a project at https://console.firebase.google.com.
2. **Build -> Firestore Database -> Create database** (production mode).
3. **Build -> Authentication -> Sign-in method -> enable Anonymous**.
4. **Project settings -> Your apps -> Web app (`</>`)**: copy the config values
   (apiKey, authDomain, projectId, messagingSenderId, appId) into `.env.local`
   as the `VITE_FIREBASE_*` variables, and into Vercel (below).
5. **Project settings -> Service accounts -> Generate new private key**:
   use the JSON's `project_id`, `client_email`, `private_key` for the server
   env vars.
6. **Firestore -> Rules**: paste the contents of `firestore.rules` and click
   Publish. Do not leave test-mode rules in place.

## Deploy: GitHub -> Vercel

1. Push this repo to GitHub (never commit `.env.local` or any private key).
2. https://vercel.com -> Add New -> Project -> Import the GitHub repo.
3. Framework preset: Vite (auto-detected). Keep default build settings
   (`npm run build`, output `dist`).
4. Open **Settings -> Environment Variables** and add:

   | Variable | Source |
   |---|---|
   | `VITE_FIREBASE_API_KEY` | Firebase web app config |
   | `VITE_FIREBASE_AUTH_DOMAIN` | Firebase web app config |
   | `VITE_FIREBASE_PROJECT_ID` | Firebase web app config |
   | `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase web app config |
   | `VITE_FIREBASE_APP_ID` | Firebase web app config |
   | `FIREBASE_PROJECT_ID` | service-account JSON `project_id` |
   | `FIREBASE_CLIENT_EMAIL` | service-account JSON `client_email` |
   | `FIREBASE_PRIVATE_KEY` | service-account JSON `private_key` (paste the whole `-----BEGIN PRIVATE KEY-----...` string) |
   | `ILMU_API_BASE`, `ILMU_API_KEY`, `ILMU_MODEL` | ILMU AI API docs |

   `VITE_*` vars are needed at **build** time (Vite bakes them into the client
   bundle), so add them before the first deploy.
5. Deploy. Every push to the default branch auto-deploys. Your live URL is
   `https://<project-name>.vercel.app`.

To run functions locally the way Vercel does: `npx vercel dev` (needs the env
vars in `.env.local` plus the server-only ones).

## Project layout

```
api/           serverless functions (AI + privileged writes, Admin SDK)
src/           React app
  components/  AsciiBox, Host (kaomoji), Snow, ...
  constants/   ASCII art (max ~40 columns wide)
  lib/         firebase init, api client helpers
firestore.rules  paste into Firebase console
```

## Notes

- AI runs only in `/api`; the API key never reaches client code.
- Secret Santa assignments are deterministic code (not AI) and are enforced
  by Firestore rules: a member can read only their own assignment.
- Falling snow respects `prefers-reduced-motion`.
