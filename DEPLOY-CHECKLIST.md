# Deploy Checklist: ExploreLimits v1.0

**Date:** 2026-03-25 | **Platform:** Vercel | **DB:** Supabase

---

## Pre-Deploy

- [ ] Run Supabase schema: execute `explorelimits-supabase-schema.sql` in SQL Editor
- [ ] Verify RLS policies are active on all tables (profiles, topic_progress, problem_attempts, srs_data, notes, study_sessions, user_achievements, activity_log)
- [ ] Enable Google OAuth in Supabase: Dashboard → Authentication → Providers → Google
- [ ] Set redirect URL in Supabase Auth: `https://YOUR_DOMAIN.vercel.app/explorelimits-auth.html`
- [ ] Verify Supabase credentials in `explorelimits-db.js` match your project
- [ ] No other file contains hardcoded Supabase URL/KEY (all use `window.OlymConfig`)
- [ ] Test auth flow locally: sign up → sign in → sign out → redirect guard
- [ ] Test offline mode: disconnect network → verify localStorage reads work → reconnect → verify queue flushes
- [ ] Verify `vercel.json` rewrites match all pages
- [ ] Verify `.gitignore` excludes `.env`, `node_modules/`, `.claude/`

## Deploy

- [ ] `git add -A && git commit -m "v1.0.0 release"`
- [ ] `vercel --prod` (or push to main for auto-deploy)
- [ ] Verify deploy URL loads (no 404, no white screen)
- [ ] Test clean URL rewrites: `/dashboard`, `/problems`, `/map`, `/auth`
- [ ] Verify security headers in Network tab (X-Content-Type-Options, X-Frame-Options)
- [ ] Test CSS/JS caching: design.css should have `max-age=31536000`

## Post-Deploy — Smoke Tests

- [ ] Landing page loads with all animations
- [ ] Auth: register a new account (email/password)
- [ ] Auth: Google OAuth sign-in works
- [ ] Dashboard loads, shows XP/streak/level correctly
- [ ] Knowledge Map renders 18 topics, SRS indicators work
- [ ] Problems page loads problems from Supabase (or shows offline data)
- [ ] Solve a problem → XP popup appears → streak updates
- [ ] Navigate between pages: no console errors, smooth transitions
- [ ] Mobile: test on phone (nav, cards, bottom nav, touch targets)
- [ ] Check console for `[ExploreLimits] DB v2.0 — ☁️ Supabase | Queue: 0 pending`

## Rollback Triggers

- White screen on any main page (landing, dashboard, problems, map)
- Auth loop (redirect to auth → back → redirect again)
- Console shows repeated 401 errors
- XP/streak data not persisting between page loads
- Supabase connection errors > 50% of requests

## Rollback Procedure

```bash
# Revert to previous deployment
vercel rollback

# Or revert git commit
git revert HEAD
git push
```

## Post-Launch

- [ ] Monitor Supabase dashboard: active connections, query latency
- [ ] Check Vercel Analytics: load times, error rates
- [ ] Announce on social media / olympiad communities
- [ ] Collect first user feedback (24-48h window)
