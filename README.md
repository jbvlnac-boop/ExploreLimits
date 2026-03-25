<p align="center">
  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Crect width='512' height='512' fill='%23060509' rx='72'/%3E%3Ccircle cx='256' cy='256' r='190' fill='none' stroke='rgba(82,212,156,.25)' stroke-width='8'/%3E%3Ccircle cx='256' cy='256' r='128' fill='none' stroke='rgba(200,255,71,.15)' stroke-width='5'/%3E%3Cpolygon points='256,76 288,216 256,192 224,216' fill='%23C8FF47'/%3E%3Cpolygon points='256,436 224,296 256,320 288,296' fill='%2352D49C' opacity='.5'/%3E%3Ccircle cx='256' cy='256' r='24' fill='%23C8FF47'/%3E%3Cpath d='M256 256L392 120' stroke='%23C8FF47' stroke-width='12' stroke-linecap='round'/%3E%3Ccircle cx='392' cy='120' r='20' fill='%23C8FF47' opacity='.7'/%3E%3C/svg%3E" width="120" alt="ExploreLimits Logo"/>
</p>

<h1 align="center">ExploreLimits</h1>

<p align="center">
  <strong>Free, open-source platform for systematic chemistry olympiad preparation.</strong><br/>
  Knowledge maps · Spaced repetition · 250+ problems · Smart checker · Offline-first
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> · <a href="#features">Features</a> · <a href="#deploy">Deploy</a> · <a href="#contributing">Contributing</a> · <a href="#license">License</a>
</p>

---

## Why ExploreLimits?

Chemistry olympiad prep is broken. PDFs are scattered across forums. Knowledge is gatekept in paid courses. Progress tracking means nothing more than a spreadsheet.

ExploreLimits fixes this. It's a free platform that gives every student — from ВсОШ beginners to IChO finalists — the same systematic toolkit: structured topic maps, spaced repetition, instant answer checking, and real progress analytics.

No paywalls. No ads. No hidden limits. Open source, forever.

---

## Quick Start

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USERNAME/explorelimits.git
cd explorelimits

# 2. Start local server
node server.js
# → http://localhost:8000

# 3. Open in browser — that's it
# Works immediately with localStorage (offline mode)
```

No build tools. No npm install. No webpack config. Open an HTML file and you're ready.

For full Supabase backend setup, see [SETUP.md](SETUP.md).

---

## Features

### Core Platform (31 pages)

**Learning Engine**
- **Knowledge Map** — Interactive 18-topic map with SM-2 spaced repetition. Each topic tracks mastery, time spent, and review schedule.
- **Problems** — 250+ curated problems with smart chemistry answer checker (12 answer types: formulas, equations, pH, molarity, electron configs, and more).
- **Flashcards** — SRS-powered flashcard system with quality-based intervals.
- **Study Plan** — Personalized roadmap based on target olympiad and deadline.

**Content & Community**
- **Blog** — Study articles written by contributors. KaTeX-powered chemical formulas.
- **Library** — Curated reading list: textbooks, past papers (VsOSh, Mendeleev, IChO archives).
- **Forum** — Threaded discussions with upvotes.
- **Contests** — Virtual olympiad mode with timed problem sets.

**Analytics & Progress**
- **Dashboard** — XP, streak, level, olympiad readiness at a glance.
- **Analytics** — Detailed stats: topic mastery heatmap, solve speed trends, weak areas.
- **Leaderboard** — Global rankings by XP.
- **Progress** — Per-topic drill-down with SRS scheduling.

**User System**
- **Auth** — Google OAuth + email/password via Supabase Auth.
- **Profiles** — Public profiles with solve history and badges.
- **Roles** — student → contributor → moderator → teacher → admin.
- **Onboarding** — First-time flow: pick olympiad target, set goal date.

**Contributor Tools**
- **Add Problem** — Structured submission form (metadata, statement, hints, solution).
- **Write Article** — Rich editor for study articles.
- **Admin Panel** — Content moderation queue, user management, analytics.
- **PDF Solver** — Parse olympiad PDFs into problem sets.

### Chemistry Answer Checker

The checker (`explorelimits-checker-v2.js`) validates 12 answer types:

| Type | Example | Features |
|------|---------|----------|
| `numeric` | 2.45 × 10³ | Tolerance, sig figs, unit conversion |
| `formula` | H₂SO₄ | Subscript normalization |
| `equation` | 2H₂ + O₂ → 2H₂O | Balance verification |
| `config` | [Ar] 3d¹⁰ 4s² | Noble gas core shorthand |
| `name` | 2-methylpropan-1-ol | IUPAC nomenclature |
| `oxidation` | +7 | State validation |
| `molar_mass` | 98.08 g/mol | Periodic table (118 elements) |
| `molarity` | 0.5 mol/L | Concentration units |
| `pH` | 3.2 | Range 1–14 |
| `pressure` | 1.5 atm | atm ↔ Pa ↔ mmHg ↔ bar |
| `temperature` | 273.15 K | °C ↔ K ↔ °F |
| `ratio` | 2:3:1 | Stoichiometric ratios |

### Offline-First Architecture

Every page follows the same pattern:

1. Read from `localStorage` → show instantly
2. Fetch from Supabase in background
3. Update UI only if data changed
4. If network fails → buffer writes in queue → auto-flush on reconnect

Users on slow or unreliable connections get the same experience. The write queue (`explorelimits-db.js`) handles `QuotaExceededError` gracefully and retries failed syncs every 5 seconds.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Vanilla HTML / CSS / JS — no frameworks, no build step |
| Backend | Supabase (PostgreSQL + Auth + Storage + Realtime) |
| Hosting | Vercel (CDN, security headers, clean URL rewrites) |
| PWA | Web App Manifest, installable on mobile |
| Fonts | Cormorant Garamond, Syne, DM Mono, Lora (Google Fonts) |
| Formulas | KaTeX for chemical notation rendering |

### Why No Framework?

- **Zero build time.** Edit HTML, refresh, done.
- **No dependency risk.** No npm audit nightmares.
- **Offline-first by nature.** Static files cache perfectly.
- **Accessible to contributors.** Any student who knows HTML can contribute.

---

## Architecture

```
┌──────────────────────────────────────────┐
│  Browser                                 │
│                                          │
│  31 HTML pages (flat structure)          │
│  13 JS modules (db, auth, checker, nav…) │
│  localStorage + offline write queue      │
└─────────────────┬────────────────────────┘
                  │ REST API (anon key + RLS)
                  ▼
┌──────────────────────────────────────────┐
│  Supabase                                │
│  ├── Auth (Google OAuth + email)         │
│  ├── PostgreSQL (14 tables, RLS)         │
│  ├── Storage (avatars, PDFs)             │
│  └── Realtime (live leaderboard, forum)  │
└─────────────────┬────────────────────────┘
                  │
                  ▼
┌──────────────────────────────────────────┐
│  Vercel                                  │
│  CDN · Security headers · URL rewrites   │
└──────────────────────────────────────────┘
```

### File Naming Convention

All files live in root — no nested folders.

- Pages: `explorelimits-[name].html`
- Modules: `explorelimits-[name].js`
- Styles: `explorelimits-[name].css`
- Config source: `explorelimits-db.js` (single source of truth for Supabase credentials)
- Auth guard: `explorelimits-auth-guard.js` (route protection)

### Role System

| Level | Role | Capabilities |
|-------|------|-------------|
| 0 | `student` | Solve problems, track progress, use flashcards |
| 1 | `contributor` | + Submit problems, write articles |
| 2 | `moderator` | + Approve/reject content, manage forum |
| 3 | `teacher` | + Manage contests, elevated moderation |
| 99 | `admin` | Full access, user management, analytics |

---

## Deploy

### Prerequisites

- A [Supabase](https://supabase.com) project (free tier works)
- A [Vercel](https://vercel.com) account (free tier works)
- A [Google Cloud](https://console.cloud.google.com) project for OAuth (optional but recommended)

### Step 1: Set Up Supabase

```sql
-- In Supabase SQL Editor, run the schema:
-- Copy contents of explorelimits-supabase-schema.sql
-- This creates 14 tables + RLS policies + triggers
```

Then configure Auth:

1. **Site URL:** `https://your-domain.vercel.app`
2. **Redirect URLs:** `https://your-domain.vercel.app/explorelimits-auth.html`
3. **Google OAuth:** Add Client ID + Secret from Google Cloud Console
4. **Disable email confirmation** for testing (enable in production)

Full Supabase setup: [SETUP.md](SETUP.md)

### Step 2: Update Credentials

Edit `explorelimits-db.js` — update these two values:

```javascript
const _OP_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://YOUR_PROJECT.supabase.co',
  SUPABASE_KEY: 'YOUR_ANON_KEY_HERE',
  // ...
});
```

> **Note:** The anon key is safe to expose publicly — Supabase RLS policies enforce row-level security. Every table has policies ensuring users can only access their own data.

### Step 3: Deploy to Vercel

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod

# Custom domain (optional)
vercel domains add explorelimits.io
```

The `vercel.json` is already configured with:

- Clean URL rewrites (`/dashboard` → `explorelimits-dashboard.html`)
- Security headers (X-Frame-Options, CSP, XSS protection)
- Cache strategy (1yr for CSS/JS, no-cache for HTML)
- Custom 404 page

### Step 4: Post-Deploy Smoke Test

Verify these work after deployment:

- [ ] Landing page loads with correct branding
- [ ] Google OAuth sign-in completes
- [ ] Dashboard shows user data after login
- [ ] Knowledge Map renders 18 topics
- [ ] Problem solver accepts and checks answers
- [ ] XP and streak persist across page refreshes
- [ ] Mobile layout renders correctly
- [ ] Offline mode: disconnect WiFi, app still works
- [ ] No console errors in production

### Step 5: Grant Admin Access

```sql
-- In Supabase SQL Editor:
UPDATE profiles SET role = 'admin' WHERE email = 'your@email.com';
```

### Rollback

```bash
# Instant rollback to previous deployment
vercel rollback
```

Trigger rollback if: white screen on load, auth redirect loop, 401 errors on protected pages, data not persisting after refresh.

---

## Publishing to GitHub

### What's Safe to Publish

The Supabase **anon key** embedded in `explorelimits-db.js` is designed to be public. Supabase enforces security through Row-Level Security (RLS) policies on every table — the anon key alone cannot bypass them.

### What to Check Before Publishing

1. **No `.env` files** — already in `.gitignore`
2. **No service_role key** — only anon key is used
3. **RLS policies active** — run `SELECT tablename, policyname FROM pg_policies;` in Supabase to verify
4. **No hardcoded user data** — all demo data is generated client-side
5. **Google OAuth Client Secret** — stored in Supabase dashboard, never in code

### Publishing Checklist

```bash
# Verify nothing sensitive is tracked
git status

# Check for accidental secrets
grep -r "service_role" --include="*.js" .
grep -r "password" --include="*.js" .
# Both should return 0 results

# Push
git add -A
git commit -m "Initial release: ExploreLimits v1.0"
git push origin main
```

---

## Contributing

ExploreLimits is built by the community, for the community.

### Ways to Contribute

1. **Submit Problems** — Use the Add Problem form (requires contributor role)
2. **Write Articles** — Study guides, topic deep-dives, competition strategies
3. **Report Bugs** — Open a GitHub issue with reproduction steps
4. **Improve Code** — PRs welcome for any of the 47 source files
5. **Translate** — Help make the platform multilingual

### Problem Submission Pipeline

1. Contributor submits via `explorelimits-add-problem.html`
2. Problem enters moderation queue
3. Moderator reviews: correctness, difficulty rating, topic tagging
4. Approved → goes live in problem bank

### Code Conventions

- Comments in Russian
- CSS variables over hardcoded colors
- `explorelimits-db.js` is the only file that touches Supabase credentials
- `explorelimits-auth-guard.js` is the only file that handles route protection
- Existing CSS classes before new ones

---

## Design System

| Token | Value | Usage |
|-------|-------|-------|
| `--bg` | `#060509` | Page background |
| `--lime` | `#C8FF47` | Primary accent |
| `--sage` | `#52D49C` | Secondary accent |
| `--gold` | `#F2C240` | Warm highlights |
| `--rose` | `#EE6868` | Errors, alerts |
| `--sky` | `#5EB4F4` | Info, links |
| `--t1` | `#EDE8DC` | Primary text |
| `--fd` | Cormorant Garamond | Display headings |
| `--fu` | Syne | UI elements |
| `--fm` | DM Mono | Code, data |

Dark theme by default. Chemistry is done at midnight — the interface should feel like it.

---

## Roadmap

### v1.0 (Current)

- [x] 31 pages, full UI
- [x] Supabase integration
- [x] Offline-first with write queue
- [x] Chemistry answer checker (12 types)
- [x] Google OAuth + email auth
- [x] Role-based access
- [x] PWA installable

### v1.1 (Next)

- [ ] Server-side answer checking (Edge Functions)
- [ ] Fix duplicate `problems` table schema
- [ ] Auto-generate usernames on signup
- [ ] IndexedDB for large datasets

### v1.2+

- [ ] Multi-language support (EN, RU, KZ)
- [ ] Mobile app (PWA improvements)
- [ ] AI-powered hints
- [ ] Live contests with real-time scoring
- [ ] Video lessons integration

### v2.0

- [ ] Expand beyond chemistry: math, physics, biology
- [ ] Global olympiad coverage
- [ ] Community-driven content platform

---

## Database Schema

14 tables in Supabase PostgreSQL:

`profiles` · `topic_progress` · `problem_attempts` · `srs_data` · `notes` · `study_sessions` · `user_achievements` · `problems` · `forum_posts` · `forum_replies` · `forum_post_votes` · `user_flashcards` · `contest_registrations` · `contest_attempts`

Full schema: [`explorelimits-supabase-schema.sql`](explorelimits-supabase-schema.sql)

Migration: [`explorelimits-schema-v8-migration.sql`](explorelimits-schema-v8-migration.sql)

---

## Local Development

```bash
node server.js
# Serves on http://localhost:8000
# Auto-detects MIME types
# Blocks directory traversal
# Custom 404 page
```

No hot-reload needed — just refresh. The server is 74 lines of pure Node.js with zero dependencies.

---

## License

MIT — use it, fork it, build on it. Free forever.

---

<p align="center">
  <sub>Built with focus by students, for students.</sub><br/>
  <sub>Every design decision is pedagogical.</sub>
</p>
