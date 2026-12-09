# FitPulse

> Train smarter. Together, if you like.

A fitness tracker with a gym-poster look, a **couple mode** for two people, and **Dev**, an animated AI gym buddy. Plain Node.js and vanilla JavaScript: no framework, no build step, no runtime dependencies.

Made by **Adhi** for **Mithu** ♥

**Live site:** https://fitpulse-gym-beta.vercel.app

---

## Features

### Solo
- **Daily log:** did you train, which exercises (sets / reps / kg / minutes), what each one targets.
- **Food log:** 65+ foods (many Indian) with calories and macros, custom foods, junk-food flag, skipped meals, "copy yesterday".
- **Body & goals:** height, weight, BMI, auto calorie and protein targets, personal goals, weekly workout target.
- **Wellness:** water glasses, sleep, mood, steps, and a **daily challenge**.
- **Weekly planner** with a **guided workout player** (animated demo, set counter, rest timer with beeps).
- **Exercise library:** 22 exercises with procedurally animated demos, plus a "best workout for today" picker by muscle group, level and equipment.
- **XP, levels and 18 badges**, personal records, and a **Progress** page (consistency heatmap, weight trend, weekly volume, muscle balance, habits).
- **Monthly report:** what you ate, skipped workout days, printable as PDF.
- **Toolkit:** 1RM calculator, plate calculator, pace calculator, interval timer.
- **Profile:** avatar, bio, motto, data export (JSON / CSV), light and dark theme.

### Couple mode
- Connect with a private **4-digit code**.
- See each other's workouts, missed days, junk food and skipped meals.
- **Weekly duel** (points race with stakes), 30-day comparison, **couple streak** with milestones and a shared weekly goal.
- Assign workouts to each other, plan **date workouts**, **chat with emojis**, send cheers.
- Shared **bucket list**, anniversary counter, couple badges, and each other's profiles.

### Dev, the AI gym buddy
- Animated character (blinking, talking, thinking, flexing) with an optional "use my face" photo.
- Recommends workouts, plays animated demos in chat, answers form, nutrition and recovery questions.
- Works offline with a built-in rule-based brain. With an API key it becomes a full conversational AI.

---

## Quick start

Requires Node.js 18 or newer.

```bash
git clone https://github.com/theadhidevsuneesh-prog/fitpulse.git
cd fitpulse
npm start          # http://localhost:3000
```

Data is stored in `data/db.json` (created on first run). Passwords are hashed with scrypt.

## Configuration

All optional, set as environment variables.

| Variable | Purpose |
| --- | --- |
| `PORT` | Server port (default `3000`) |
| `DATA_DIR` | Where `db.json` lives (default `./data`) |
| `NVIDIA_API_KEY`, `NVIDIA_MODEL` | Power Dev with an NVIDIA NIM model (OpenAI-compatible API) |
| `ANTHROPIC_API_KEY`, `DEV_MODEL` | Power Dev with Claude instead |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Store data in Supabase Postgres instead of a local file (needed on serverless hosts) |

Without any AI key Dev uses the built-in brain. Never commit keys: `.env*` is git-ignored.

### Supabase tables

```sql
create table fp_users    (id text primary key, email text unique, data jsonb);
create table fp_couples  (code text primary key, data jsonb);
create table fp_sessions (token text primary key, uid text, t bigint);
alter table fp_users enable row level security;
alter table fp_couples enable row level security;
alter table fp_sessions enable row level security;
```

The server uses the service-role key, so no policies are needed. Never expose that key to the browser.

## Deploying to Vercel

`vercel.json` serves `public/` as static files and routes `/api/*` to a single serverless function (`api/index.js`). It is pinned to the Mumbai region (`bom1`) to sit next to the database; change `regions` to suit yours.

```bash
vercel deploy --prod
```

Add the environment variables above in the Vercel dashboard (mark secrets as Sensitive).

## Project structure

```
api/index.js        Vercel function entry (re-exports the server)
lib/backend.js      HTTP server, auth, storage (file or Supabase), couple API, Dev brain
public/index.html   App shell
public/style.css    Gym-poster design system
public/fitpulse.js  Core app: auth, Today, Workouts, Goals, Report, Together, Dev panel
public/features.js  Feature pack: profiles, XP and badges, wellness, Progress, player, Toolkit, couple extras
public/anim.js      Canvas exercise animations and Dev's SVG character
public/data.js      Exercises, pose sequences and food database
```

Note: the Vercel file names avoid `app.js`, `main.js` and `server.js` on purpose, because Vercel treats those as server entry points.

## Notes

- Exercise "videos" are procedural animations (2-bone IK on a canvas), so there are no video files to host.
- Chat and the partner's logs are polled every few seconds (paused when the tab is hidden).
- FitPulse is not medical advice. See a professional for injuries or health conditions.

## License

MIT
