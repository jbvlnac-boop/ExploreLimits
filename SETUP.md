# ExploreLimits — Supabase Setup Guide

Complete step-by-step instructions for setting up the backend.

---

## Step 1: Create Supabase Project

1. Go to [app.supabase.com](https://app.supabase.com)
2. Click **New project**
3. Choose a name (e.g., `explorelimits`), strong password, region closest to your users
4. Wait ~2 minutes for provisioning

---

## Step 2: Run the Schema

1. In your project, go to **SQL Editor**
2. Click **New query**
3. Paste the entire contents of `explorelimits-supabase-schema.sql`
4. Click **Run** (F5)

This creates all tables, indexes, RLS policies, triggers, and functions.

**Tables created:**
- `profiles` — user profiles (extended from auth.users)
- `topic_progress` — per-user topic status (locked/active/done)
- `problem_attempts` — solved problem records with scores
- `problems` — contributor-submitted problems
- `forum_posts` — forum threads
- `forum_replies` — threaded replies
- `forum_post_votes` — upvote/downvote records
- `user_flashcards` — SRS flashcard data
- `user_notes` — notebook entries
- `study_sessions` — pomodoro / timer data
- `contest_registrations` — contest signups
- `contest_attempts` — contest answer submissions
- `problem_comments` — solver notes / solution discussion

---

## Step 3: Grant First Admin

After someone registers, grant them admin via SQL:

```sql
UPDATE profiles 
SET role = 'admin' 
WHERE email = 'admin@yourdomain.com';
```

Verify:
```sql
SELECT email, role FROM profiles WHERE role = 'admin';
```

---

## Step 4: Configure Auth Settings

In Supabase Dashboard → **Authentication → Settings:**

1. **Site URL:** Set to your deployment URL (e.g., `https://yoursite.vercel.app`)
2. **Redirect URLs:** Add your site URL
3. **Email Confirmations:** Enable or disable depending on preference
   - Enabled: users must click email link before logging in
   - Disabled (easier for testing): accounts activate immediately

**Forgot Password redirect:**
- The app sends users to `https://yoursite.com/explorelimits-auth.html?reset=1`
- This is handled automatically by `checkLoggedIn()` in auth.html

---

## Step 5: (Optional) Enable Realtime

For live leaderboard updates and forum post notifications:

1. Dashboard → **Database → Replication**
2. Enable replication for tables: `profiles`, `problem_attempts`, `forum_posts`
3. The app will auto-detect Supabase JS client and subscribe

---

## Step 6: (Optional) Storage for Avatars

For user avatar uploads (instead of base64):

1. Dashboard → **Storage → New bucket**
2. Name: `avatars`, Public: ✓
3. In the bucket settings, add policy: allow authenticated users to upload

---

## Step 7: Deploy

**Vercel (recommended):**
```bash
npm i -g vercel
vercel deploy
```

**Netlify:**
Drag and drop the project folder into [app.netlify.com](https://app.netlify.com)

**Any static host:**
Upload all `.html`, `.js`, `.sql`, `.md` files to your hosting provider.

---

## Environment Variables

ExploreLimits embeds the Supabase anon key directly in JavaScript files. This is **safe** — the anon key is designed to be public. Row-Level Security (RLS) policies protect your data.

If you fork this project with your own Supabase project, update these values in all JS files:

```
SUPABASE_URL = 'https://YOUR_PROJECT_REF.supabase.co'
SUPABASE_ANON_KEY = 'eyJ...' (from Project Settings → API)
```

Files to update: `explorelimits-live.js`, `explorelimits-shared.js`, `explorelimits-roles.js`,
`explorelimits-auth.html`, `explorelimits-auth-guard.js`, `explorelimits-db.js`, `explorelimits-nav.js`,
and all `.html` files that contain Supabase fetch calls.

---

## Supabase SQL Reference

### Add a new admin
```sql
UPDATE profiles SET role = 'admin' WHERE email = 'user@example.com';
```

### List all users by role
```sql
SELECT email, fname, lname, role, xp, streak 
FROM profiles 
ORDER BY role DESC, xp DESC;
```

### See pending problem submissions
```sql
SELECT title, submitted_by, submitted_at, difficulty, olympiad
FROM problems 
WHERE status = 'review'
ORDER BY submitted_at ASC;
```

### Approve a problem
```sql
UPDATE problems 
SET status = 'published', published_at = NOW() 
WHERE id = 'PROBLEM_UUID';
```

### View leaderboard
```sql
SELECT * FROM leaderboard LIMIT 50;
```

### Reset a user's streak (if stuck)
```sql
UPDATE profiles SET streak = 0 WHERE email = 'user@example.com';
```

### Export all user data (GDPR)
```sql
SELECT 
  p.email, p.fname, p.lname, p.xp, p.streak, p.role,
  COUNT(DISTINCT pa.id) as problems_solved,
  COUNT(DISTINCT tp.topic_id) as topics_done
FROM profiles p
LEFT JOIN problem_attempts pa ON pa.user_id = p.id
LEFT JOIN topic_progress tp ON tp.user_id = p.id AND tp.status = 'done'
GROUP BY p.id;
```

---

## Troubleshooting

**"Failed to fetch" errors:**
- Check that Supabase URL and anon key match your project
- Verify RLS policies were created (run the schema SQL)
- Check browser console for specific error messages

**Users can't log in after email confirmation:**
- In Auth Settings, set the correct Site URL
- Redirect URLs must include your domain

**Profile not created after registration:**
- Check that the `handle_new_user` trigger was created in the schema
- Run manually: `SELECT * FROM profiles WHERE email = 'user@example.com';`

**Admin panel shows "access denied":**
- Verify role is set to 'admin' in profiles table
- User must log out and back in after role change (JWT needs to refresh)

---

## Development

```bash
# Install dev server (optional)
npm install

# Start with live reload
node server.js
# → http://localhost:3000
```

The `server.js` adds proper MIME types and CORS headers for local development.

---

## Contributing Problems

1. Create a contributor account (or have admin grant you the role)
2. Go to **Add Problem** in the nav menu
3. Fill in all 4 steps: metadata, statement, hints, solution
4. Submit for review — a moderator will publish it within 24h

Quality checklist:
- Problem must have a unique, specific title
- Statement must be fully self-contained (all data provided)
- Answer must include value + unit
- Solution must show full working, step by step
- At least 2 hints (first hint always free)
