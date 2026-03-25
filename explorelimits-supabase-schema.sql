-- ═══════════════════════════════════════════════════════════════════
--  ExploreLimits — Supabase Database Schema
--  Run this in Supabase SQL Editor: Dashboard > SQL Editor > New query
-- ═══════════════════════════════════════════════════════════════════

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ─── PROFILES ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id          UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email       TEXT UNIQUE NOT NULL,
  fname       TEXT,
  lname       TEXT,
  username    TEXT UNIQUE,
  school      TEXT,
  city        TEXT,
  country     TEXT DEFAULT 'kz',
  oly         TEXT DEFAULT 'vsosh' CHECK (oly IN ('vsosh','mendeleev','icho','explore')),
  avatar_url  TEXT,
  avatar_gradient TEXT DEFAULT 'linear-gradient(135deg,#52D49C,#C8FF47)',
  xp          INTEGER DEFAULT 0,
  streak      INTEGER DEFAULT 0,
  best_streak INTEGER DEFAULT 0,
  level       INTEGER DEFAULT 1,
  last_study_day DATE,
  target_date DATE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── TOPIC PROGRESS ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS topic_progress (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  topic_id    INTEGER NOT NULL,  -- 1-18 from NODES array
  status      TEXT NOT NULL CHECK (status IN ('locked','active','done')),
  score       INTEGER DEFAULT 0, -- mastery score 0-100
  time_spent  INTEGER DEFAULT 0, -- seconds
  completed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, topic_id)
);

-- ─── PROBLEM ATTEMPTS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS problem_attempts (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  problem_id  INTEGER NOT NULL,
  score       INTEGER, -- 0-100
  time_sec    INTEGER, -- time taken
  hints_used  INTEGER DEFAULT 0,
  solved_at   TIMESTAMPTZ DEFAULT NOW()
);
-- One row per attempt (multiple allowed)
CREATE INDEX IF NOT EXISTS idx_attempts_user ON problem_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_attempts_prob ON problem_attempts(problem_id);

-- ─── SRS DATA ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS srs_data (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  topic_id    INTEGER NOT NULL,
  interval    INTEGER DEFAULT 1,     -- days
  ease        FLOAT DEFAULT 2.5,     -- easiness factor
  reps        INTEGER DEFAULT 0,
  lapses      INTEGER DEFAULT 0,
  next_review DATE,
  last_quality INTEGER,              -- 1-5
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, topic_id)
);

-- ─── NOTES ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notes (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  topic_id    INTEGER NOT NULL,
  content     TEXT NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, topic_id)
);

-- ─── STUDY SESSIONS (Pomodoro) ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS study_sessions (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  topic_id    INTEGER,
  duration_sec INTEGER NOT NULL,
  session_type TEXT DEFAULT 'focus' CHECK (session_type IN ('focus','short_break','long_break')),
  started_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── ACHIEVEMENTS ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_achievements (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  ach_id      TEXT NOT NULL,         -- e.g. 'first_done', 'streak7'
  earned_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, ach_id)
);

-- ─── ACTIVITY LOG ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS activity_log (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  activity_date DATE NOT NULL,
  count       INTEGER DEFAULT 1,
  UNIQUE(user_id, activity_date)
);

-- ─── ROW LEVEL SECURITY ──────────────────────────────────────────────────────
-- Users can only read/write their own data
ALTER TABLE profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE topic_progress    ENABLE ROW LEVEL SECURITY;
ALTER TABLE problem_attempts  ENABLE ROW LEVEL SECURITY;
ALTER TABLE srs_data          ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes             ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_sessions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log      ENABLE ROW LEVEL SECURITY;

-- Profiles: own + public read for leaderboard
CREATE POLICY "Profiles are public for leaderboard" ON profiles FOR SELECT USING (TRUE);
CREATE POLICY "Users manage own profile"            ON profiles FOR ALL USING (auth.uid() = id);

-- Everything else: own only
CREATE POLICY "Own topic progress"   ON topic_progress    FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Own problem attempts" ON problem_attempts  FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Own SRS data"         ON srs_data          FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Own notes"            ON notes             FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Own sessions"         ON study_sessions    FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Own achievements"     ON user_achievements FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Own activity"         ON activity_log      FOR ALL USING (auth.uid() = user_id);

-- ─── LEADERBOARD VIEW ────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW leaderboard AS
SELECT
  p.id, p.fname, p.lname, p.username, p.school, p.city, p.country,
  p.xp, p.streak, p.level, p.avatar_gradient,
  COUNT(DISTINCT pa.id)    AS total_solved,
  ROUND(AVG(pa.score), 1)  AS avg_accuracy,
  COUNT(DISTINCT tp.topic_id) FILTER (WHERE tp.status = 'done') AS topics_done,
  RANK() OVER (ORDER BY p.xp DESC)      AS xp_rank,
  RANK() OVER (ORDER BY p.streak DESC)  AS streak_rank
FROM profiles p
LEFT JOIN problem_attempts pa ON pa.user_id = p.id
LEFT JOIN topic_progress tp   ON tp.user_id = p.id
GROUP BY p.id;

-- ─── AUTO UPDATE TIMESTAMPS ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE TRIGGER profiles_updated_at    BEFORE UPDATE ON profiles    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER srs_updated_at         BEFORE UPDATE ON srs_data    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER notes_updated_at       BEFORE UPDATE ON notes       FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─── ACTIVITY UPSERT HELPER ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION log_activity(p_user_id UUID, p_date DATE DEFAULT CURRENT_DATE)
RETURNS VOID AS $$
BEGIN
  INSERT INTO activity_log (user_id, activity_date, count)
  VALUES (p_user_id, p_date, 1)
  ON CONFLICT (user_id, activity_date) DO UPDATE SET count = activity_log.count + 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── SEED: Insert yourself when you create an account ────────────────────────
-- This is handled automatically by auth trigger below:
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, email, fname, lname)
  VALUES (NEW.id, NEW.email,
          NEW.raw_user_meta_data->>'fname',
          NEW.raw_user_meta_data->>'lname');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ═══════════════════════════════════════════════════════════════════
--  SETUP COMPLETE!
--  Next steps:
--  1. Copy your Project URL + anon key from Settings > API
--  2. Paste them into explorelimits-db.js (SUPABASE_URL, SUPABASE_KEY)
--  3. Add <script src="explorelimits-db.js"></script> to each HTML page
--  4. Replace all localStorage.setItem/getItem with DB.* calls
-- ═══════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════
--  ExploreLimits — Schema Additions v2
--  Run these in Supabase SQL Editor if upgrading from v1
-- ═══════════════════════════════════════════════════════════════════

-- ─── ADD NEW PROFILE COLUMNS ─────────────────────────────────────
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS bio          TEXT,
  ADD COLUMN IF NOT EXISTS telegram     TEXT,
  ADD COLUMN IF NOT EXISTS github       TEXT,
  ADD COLUMN IF NOT EXISTS vk           TEXT,
  ADD COLUMN IF NOT EXISTS website      TEXT,
  ADD COLUMN IF NOT EXISTS grade        TEXT,
  ADD COLUMN IF NOT EXISTS oly_results  TEXT,
  ADD COLUMN IF NOT EXISTS avatar_url   TEXT,
  ADD COLUMN IF NOT EXISTS role         TEXT DEFAULT 'student'
    CHECK (role IN ('student','contributor','moderator','teacher','admin')),
  ADD COLUMN IF NOT EXISTS best_streak  INTEGER DEFAULT 0;

-- ─── ADD PROBLEMS TABLE ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS problems (
  id            UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  title         TEXT NOT NULL,
  topic_id      INTEGER,
  difficulty    INTEGER DEFAULT 3,
  olympiad      TEXT DEFAULT 'vsosh',
  year          INTEGER,
  time_min      INTEGER DEFAULT 10,
  points        INTEGER DEFAULT 5,
  statement     TEXT NOT NULL,
  solution      TEXT,
  answer        TEXT,
  hints         JSONB,
  formulas      TEXT,
  status        TEXT DEFAULT 'draft' CHECK (status IN ('draft','review','published','rejected')),
  submitted_by  UUID REFERENCES profiles(id) ON DELETE SET NULL,
  submitted_at  TIMESTAMPTZ DEFAULT NOW(),
  published_at  TIMESTAMPTZ,
  reject_reason TEXT,
  view_count    INTEGER DEFAULT 0,
  solve_count   INTEGER DEFAULT 0
);

-- RLS for problems
ALTER TABLE problems ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Published problems visible to all" ON problems
  FOR SELECT USING (status = 'published');
CREATE POLICY "Contributors manage own drafts" ON problems
  FOR ALL USING (auth.uid() = submitted_by);
CREATE POLICY "Moderators manage all problems" ON problems
  FOR ALL USING (
    EXISTS (SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN ('moderator','admin'))
  );

-- ─── ADD FORUM POSTS TABLE ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS forum_posts (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  category    TEXT DEFAULT 'general',
  tags        TEXT[],
  votes       INTEGER DEFAULT 0,
  views       INTEGER DEFAULT 0,
  is_solved   BOOLEAN DEFAULT FALSE,
  is_pinned   BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS forum_replies (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  post_id     UUID REFERENCES forum_posts(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  body        TEXT NOT NULL,
  votes       INTEGER DEFAULT 0,
  is_accepted BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE forum_posts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE forum_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Forum posts visible to all"     ON forum_posts   FOR SELECT USING (TRUE);
CREATE POLICY "Authenticated can post"         ON forum_posts   FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authors can edit own posts"     ON forum_posts   FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Forum replies visible to all"   ON forum_replies FOR SELECT USING (TRUE);
CREATE POLICY "Authenticated can reply"        ON forum_replies FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Authors can edit own replies"   ON forum_replies FOR UPDATE USING (auth.uid() = user_id);

-- ─── INDEX FOR PERFORMANCE ──────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_problems_status   ON problems(status);
CREATE INDEX IF NOT EXISTS idx_problems_topic    ON problems(topic_id);
CREATE INDEX IF NOT EXISTS idx_forum_posts_cat   ON forum_posts(category);
CREATE INDEX IF NOT EXISTS idx_forum_posts_date  ON forum_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_role     ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_xp       ON profiles(xp DESC);

-- ─── UPDATE LEADERBOARD VIEW ────────────────────────────────────
CREATE OR REPLACE VIEW leaderboard AS
SELECT
  p.id, p.fname, p.lname, p.username, p.school, p.city, p.country,
  p.xp, p.streak, p.best_streak, p.level, p.avatar_gradient, p.role,
  p.bio, p.telegram, p.github,
  COUNT(DISTINCT pa.id)    AS total_solved,
  ROUND(AVG(pa.score), 1)  AS avg_accuracy,
  COUNT(DISTINCT tp.topic_id) FILTER (WHERE tp.status = 'done') AS topics_done,
  COUNT(DISTINCT fp.id)    AS forum_posts,
  RANK() OVER (ORDER BY p.xp DESC)      AS xp_rank,
  RANK() OVER (ORDER BY p.streak DESC)  AS streak_rank
FROM profiles p
LEFT JOIN problem_attempts pa ON pa.user_id = p.id
LEFT JOIN topic_progress tp   ON tp.user_id = p.id
LEFT JOIN forum_posts fp      ON fp.user_id = p.id
GROUP BY p.id;

-- ═══════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════
--  ADDITIONAL TABLES (run after initial schema)
-- ═══════════════════════════════════════════════════════════════════

-- ─── PROBLEMS TABLE ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS problems (
  id            UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  title         TEXT NOT NULL,
  topic_id      INTEGER REFERENCES topic_progress(topic_id) DEFAULT 1,
  difficulty    INTEGER DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 5),
  olympiad      TEXT DEFAULT 'vsosh' CHECK (olympiad IN ('vsosh','mendeleev','icho','explore')),
  year          INTEGER,
  time_min      INTEGER DEFAULT 10,
  points        INTEGER DEFAULT 5,
  statement     TEXT,
  solution      TEXT,
  answer        TEXT,
  hints         JSONB DEFAULT '[]',
  formulas      TEXT,
  status        TEXT DEFAULT 'review' CHECK (status IN ('draft','review','published','rejected')),
  reject_reason TEXT,
  submitted_by  UUID REFERENCES profiles(id) ON DELETE SET NULL,
  submitted_at  TIMESTAMPTZ DEFAULT NOW(),
  published_at  TIMESTAMPTZ,
  solve_count   INTEGER DEFAULT 0,
  avg_score     FLOAT DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_problems_status ON problems(status);
CREATE INDEX IF NOT EXISTS idx_problems_topic  ON problems(topic_id);
CREATE INDEX IF NOT EXISTS idx_problems_oly    ON problems(olympiad);

ALTER TABLE problems ENABLE ROW LEVEL SECURITY;
-- Everyone can read published problems
CREATE POLICY "Published problems are public" ON problems FOR SELECT USING (status = 'published');
-- Contributors+ can insert
CREATE POLICY "Contributors can submit problems" ON problems FOR INSERT
  WITH CHECK (auth.uid() = submitted_by);
-- Admins/moderators can update
CREATE POLICY "Moderators can update problems" ON problems FOR UPDATE
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('moderator','teacher','admin')));

-- ─── FORUM POSTS ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forum_posts (
  id            UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id       UUID REFERENCES profiles(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  category      TEXT DEFAULT 'general' CHECK (category IN ('general','help','solution','resource','experience','announcement')),
  votes         INTEGER DEFAULT 0,
  reply_count   INTEGER DEFAULT 0,
  views         INTEGER DEFAULT 0,
  pinned        BOOLEAN DEFAULT FALSE,
  solved        BOOLEAN DEFAULT FALSE,
  author_name   TEXT,
  author_school TEXT,
  author_gradient TEXT,
  author_role   TEXT DEFAULT 'student',
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forum_cat     ON forum_posts(category);
CREATE INDEX IF NOT EXISTS idx_forum_user    ON forum_posts(user_id);
CREATE INDEX IF NOT EXISTS idx_forum_created ON forum_posts(created_at DESC);

ALTER TABLE forum_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Forum posts are public"      ON forum_posts FOR SELECT USING (TRUE);
CREATE POLICY "Users can post"             ON forum_posts FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can edit own posts"   ON forum_posts FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own posts" ON forum_posts FOR DELETE USING (auth.uid() = user_id);

-- ─── FORUM REPLIES ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forum_replies (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  post_id     UUID REFERENCES forum_posts(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  votes       INTEGER DEFAULT 0,
  is_solution BOOLEAN DEFAULT FALSE,
  author_name TEXT,
  author_gradient TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE forum_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Replies are public"     ON forum_replies FOR SELECT USING (TRUE);
CREATE POLICY "Users can reply"       ON forum_replies FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can edit reply"  ON forum_replies FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete reply"ON forum_replies FOR DELETE USING (auth.uid() = user_id);

-- ─── ADD MISSING COLUMNS TO PROFILES ─────────────────────────────
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS role     TEXT DEFAULT 'student'
  CHECK (role IN ('student','contributor','moderator','teacher','admin'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bio          TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS telegram     TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS github       TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS vk           TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS website      TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS grade        TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS oly_results  TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_url   TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS best_streak  INTEGER DEFAULT 0;

-- ─── UPDATE AUTO-TIMESTAMPS ──────────────────────────────────────
CREATE TRIGGER problems_updated_at BEFORE UPDATE ON problems
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER forum_posts_updated_at BEFORE UPDATE ON forum_posts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─── AUTO-FILL AUTHOR INFO ON FORUM POST ─────────────────────────
CREATE OR REPLACE FUNCTION fill_forum_author()
RETURNS TRIGGER AS $$
DECLARE p profiles%ROWTYPE;
BEGIN
  SELECT * INTO p FROM profiles WHERE id = NEW.user_id;
  IF FOUND THEN
    NEW.author_name      := COALESCE(p.fname, '') || ' ' || COALESCE(p.lname, '');
    NEW.author_school    := p.school;
    NEW.author_gradient  := p.avatar_gradient;
    NEW.author_role      := p.role;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_forum_post_insert
  BEFORE INSERT ON forum_posts
  FOR EACH ROW EXECUTE FUNCTION fill_forum_author();

-- ─── AUTO-INCREMENT reply_count ──────────────────────────────────
CREATE OR REPLACE FUNCTION increment_reply_count()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE forum_posts SET reply_count = reply_count + 1 WHERE id = NEW.post_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_reply_insert
  AFTER INSERT ON forum_replies
  FOR EACH ROW EXECUTE FUNCTION increment_reply_count();

-- ─── UPDATE PROBLEM STATS AFTER ATTEMPT ──────────────────────────
CREATE OR REPLACE FUNCTION update_problem_stats()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE problems SET
    solve_count = (SELECT COUNT(*) FROM problem_attempts WHERE problem_id::TEXT = NEW.problem_id::TEXT),
    avg_score   = (SELECT ROUND(AVG(score),1) FROM problem_attempts WHERE problem_id::TEXT = NEW.problem_id::TEXT)
  WHERE id::TEXT = NEW.problem_id::TEXT;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ═══════════════════════════════════════════════════════════════════
--  FULL SCHEMA COMPLETE
-- ═══════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════
--  ADDITIONAL TABLES v5
-- ═══════════════════════════════════════════════════════════════════

-- ─── CONTEST ATTEMPTS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contest_attempts (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id      UUID REFERENCES profiles(id) ON DELETE CASCADE,
  contest_id   TEXT NOT NULL,
  problem_id   TEXT NOT NULL,
  answer       TEXT,
  score        INTEGER DEFAULT 0,
  time_sec     INTEGER DEFAULT 0,
  submitted_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contest_user    ON contest_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_contest_id      ON contest_attempts(contest_id);
ALTER TABLE contest_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own contest attempts" ON contest_attempts FOR ALL USING (auth.uid() = user_id);

-- ─── CONTEST REGISTRATIONS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS contest_registrations (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  contest_id      TEXT NOT NULL,
  user_id         UUID REFERENCES profiles(id) ON DELETE CASCADE,
  registered_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(contest_id, user_id)
);
ALTER TABLE contest_registrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own registrations" ON contest_registrations FOR ALL USING (auth.uid() = user_id);

-- ─── FORUM VOTES ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forum_post_votes (
  id      UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  post_id UUID REFERENCES forum_posts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  vote    INTEGER DEFAULT 1 CHECK (vote IN (-1, 0, 1)),
  UNIQUE(post_id, user_id)
);
ALTER TABLE forum_post_votes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Forum votes public read"  ON forum_post_votes FOR SELECT USING (TRUE);
CREATE POLICY "Forum votes own write"    ON forum_post_votes FOR ALL USING (auth.uid() = user_id);

-- ─── PROBLEM COMMENTS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS problem_comments (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  problem_id  UUID REFERENCES problems(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  is_hint     BOOLEAN DEFAULT FALSE,
  author_name TEXT,
  votes       INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE problem_comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Comments public"      ON problem_comments FOR SELECT USING (TRUE);
CREATE POLICY "Users can comment"    ON problem_comments FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Own comment update"   ON problem_comments FOR UPDATE USING (auth.uid() = user_id);

-- ─── ADD profile_public COLUMN ───────────────────────────────────
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_public BOOLEAN DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS codeforces TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS kaggle TEXT;

-- Update the handle_new_user trigger to set profile_public = true
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, email, fname, lname, profile_public)
  VALUES (
    NEW.id, NEW.email,
    NEW.raw_user_meta_data->>'fname',
    NEW.raw_user_meta_data->>'lname',
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── LEADERBOARD VIEW UPDATE ─────────────────────────────────────
-- Only show public profiles in leaderboard
CREATE OR REPLACE VIEW leaderboard AS
SELECT
  p.id, p.fname, p.lname, p.username, p.school, p.city, p.country,
  p.xp, p.streak, p.level, p.avatar_gradient, p.role,
  COUNT(DISTINCT pa.id)    AS total_solved,
  ROUND(AVG(pa.score), 1)  AS avg_accuracy,
  COUNT(DISTINCT tp.topic_id) FILTER (WHERE tp.status = 'done') AS topics_done,
  RANK() OVER (ORDER BY p.xp DESC)      AS xp_rank,
  RANK() OVER (ORDER BY p.streak DESC)  AS streak_rank
FROM profiles p
LEFT JOIN problem_attempts pa ON pa.user_id = p.id
LEFT JOIN topic_progress tp   ON tp.user_id = p.id
WHERE p.profile_public = TRUE OR p.profile_public IS NULL
GROUP BY p.id;

-- ═══════════════════════════════════════════════════════════════════
--  SCHEMA v5 COMPLETE
-- ═══════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════
--  TIER 4 ADDITIONS — v6
-- ═══════════════════════════════════════════════════════════════════

-- ─── USER FLASHCARDS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_flashcards (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id      UUID REFERENCES profiles(id) ON DELETE CASCADE,
  topic_id     INTEGER,
  front        TEXT NOT NULL,
  back         TEXT NOT NULL,
  source       TEXT DEFAULT 'manual' CHECK (source IN ('manual','topic_import','problem')),
  -- SRS fields
  ease_factor  FLOAT DEFAULT 2.5,
  interval     INTEGER DEFAULT 1,   -- days
  repetitions  INTEGER DEFAULT 0,
  next_review  DATE DEFAULT CURRENT_DATE,
  last_review  DATE,
  lapses       INTEGER DEFAULT 0,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fc_user       ON user_flashcards(user_id);
CREATE INDEX IF NOT EXISTS idx_fc_review     ON user_flashcards(user_id, next_review);
ALTER TABLE user_flashcards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own flashcards" ON user_flashcards FOR ALL USING (auth.uid() = user_id);

-- ─── AUTO-TIMESTAMP ───────────────────────────────────────────────
CREATE TRIGGER fc_updated_at BEFORE UPDATE ON user_flashcards
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─── SEARCH INDEX for problems ────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_problems_title_search ON problems USING GIN(to_tsvector('english', title));
CREATE INDEX IF NOT EXISTS idx_forum_title_search ON forum_posts USING GIN(to_tsvector('english', title));

-- ─── ONBOARDING FLAG in profiles ─────────────────────────────────
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarded BOOLEAN DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS oly_results TEXT;  -- safe re-run
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_study_day DATE;

-- ─── problem_attempts: add missing columns ────────────────────────
ALTER TABLE problem_attempts ADD COLUMN IF NOT EXISTS time_sec  INTEGER DEFAULT 0;
ALTER TABLE problem_attempts ADD COLUMN IF NOT EXISTS hints_used INTEGER DEFAULT 0;

-- ═══════════════════════════════════════════════════════════════════
--  SCHEMA v6 COMPLETE
-- ═══════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════
--  SCHEMA v7 ADDITIONS
-- ═══════════════════════════════════════════════════════════════════

-- ─── USER NOTES (proper notebook storage) ────────────────────────
CREATE TABLE IF NOT EXISTS user_notes (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT 'Untitled',
  content     TEXT NOT NULL DEFAULT '',
  tags        TEXT[] DEFAULT '{}',
  topic_id    INTEGER,
  word_count  INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notes_user    ON user_notes(user_id);
CREATE INDEX IF NOT EXISTS idx_notes_topic   ON user_notes(user_id, topic_id);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON user_notes(user_id, updated_at DESC);
ALTER TABLE user_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own notes" ON user_notes FOR ALL USING (auth.uid() = user_id);
CREATE TRIGGER notes_updated_at BEFORE UPDATE ON user_notes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─── STUDY SESSIONS (timer data per topic) ───────────────────────
CREATE TABLE IF NOT EXISTS study_sessions (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id    UUID REFERENCES profiles(id) ON DELETE CASCADE,
  topic_id   INTEGER,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at   TIMESTAMPTZ,
  duration_sec INTEGER DEFAULT 0,
  session_type TEXT DEFAULT 'study' CHECK (session_type IN ('study','practice','review','pomodoro'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user  ON study_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_topic ON study_sessions(user_id, topic_id);
ALTER TABLE study_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own sessions" ON study_sessions FOR ALL USING (auth.uid() = user_id);

-- ─── ADD notebook_json to profiles (blob storage for offline) ────
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notebook_json TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS study_plan_generated TIMESTAMPTZ;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS target_oly TEXT DEFAULT 'vsosh';

-- ─── LEADERBOARD PERFORMANCE INDEXES ─────────────────────────────
CREATE INDEX IF NOT EXISTS idx_profiles_xp_desc      ON profiles(xp DESC NULLS LAST) WHERE profile_public IS DISTINCT FROM FALSE;
CREATE INDEX IF NOT EXISTS idx_profiles_streak_desc  ON profiles(streak DESC NULLS LAST) WHERE profile_public IS DISTINCT FROM FALSE;
CREATE INDEX IF NOT EXISTS idx_profiles_level_desc   ON profiles(level DESC NULLS LAST);

-- ─── PROBLEM ATTEMPTS: compound index for user stats ─────────────
CREATE INDEX IF NOT EXISTS idx_attempts_user_solved ON problem_attempts(user_id, solved_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_problem     ON problem_attempts(problem_id);

-- ═══════════════════════════════════════════════════════════════════
--  SCHEMA v7 COMPLETE
-- ═══════════════════════════════════════════════════════════════════
-- ══════════════════════════════════════════════════════════════════
-- ExploreLimits Supabase Schema v2 — PDF Problem System
-- Run in: Supabase Dashboard → SQL Editor → New Query
-- ══════════════════════════════════════════════════════════════════

-- Enable pgcrypto for encryption
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── OLYMPIAD PAPERS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS olympiad_papers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title             TEXT NOT NULL,
  year              INTEGER,
  stage             TEXT,                              -- regional|district|national|international
  olympiad_type     TEXT DEFAULT 'vsosh',              -- vsosh|mendeleev|icho|custom
  paper_pdf_url     TEXT,                              -- Supabase Storage URL
  markscheme_pdf_url TEXT,                             -- Supabase Storage URL
  paper_pdf_path    TEXT,                              -- Storage path for signed URLs
  markscheme_pdf_path TEXT,
  total_points      INTEGER DEFAULT 0,
  duration_min      INTEGER DEFAULT 240,
  difficulty        INTEGER CHECK (difficulty BETWEEN 1 AND 5),
  num_problems      INTEGER DEFAULT 0,
  language          TEXT DEFAULT 'ru',
  description       TEXT,
  tags              TEXT[] DEFAULT '{}',
  status            TEXT DEFAULT 'draft'
                    CHECK (status IN ('draft','review','published','archived')),
  uploaded_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ── PAPER PROBLEMS ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS paper_problems (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id          UUID NOT NULL REFERENCES olympiad_papers(id) ON DELETE CASCADE,
  problem_number    INTEGER NOT NULL,
  title             TEXT,
  short_desc        TEXT,
  topic_id          INTEGER,                           -- 1-18 from knowledge map
  subtopic          TEXT,
  page_start        INTEGER DEFAULT 1,                 -- PDF page range
  page_end          INTEGER DEFAULT 1,
  max_points        INTEGER DEFAULT 10,
  difficulty        INTEGER CHECK (difficulty BETWEEN 1 AND 5),
  num_parts         INTEGER DEFAULT 1,
  time_estimate_min INTEGER DEFAULT 20,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(paper_id, problem_number)
);

-- ── PROBLEM PARTS ─────────────────────────────────────────────────
-- RLS: expected_answer is NEVER exposed to students
CREATE TABLE IF NOT EXISTS problem_parts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id        UUID NOT NULL REFERENCES paper_problems(id) ON DELETE CASCADE,
  part_label        TEXT NOT NULL DEFAULT 'a',         -- a, b, c, d, i, ii...
  part_order        INTEGER DEFAULT 0,

  -- Answer configuration
  answer_type       TEXT DEFAULT 'numeric'
                    CHECK (answer_type IN (
                      'numeric','formula','equation','config',
                      'text','multi','select'
                    )),
  -- SECURITY: this column is protected by RLS
  -- Students cannot SELECT this through normal queries
  -- Only accessible via Edge Function with service_role key
  expected_answer   TEXT,                              -- THE SECRET
  accepted_forms    JSONB DEFAULT '[]',                -- ["6.84","6.8 atm"]
  keywords          JSONB DEFAULT '[]',                -- for text type
  tolerance_pct     NUMERIC DEFAULT 2.0,               -- ±2% for numeric
  require_units     BOOLEAN DEFAULT FALSE,
  case_sensitive    BOOLEAN DEFAULT FALSE,

  -- Scoring
  points_max        INTEGER DEFAULT 5,
  points_partial_pct NUMERIC DEFAULT 50,               -- % credit for partial

  -- Hints (no penalty by default for first hint)
  hints             JSONB DEFAULT '[]',
  -- Format: [{"text":"...", "penalty_pct":0}, {"text":"...", "penalty_pct":10}]

  -- Display
  description       TEXT,                              -- shown to student
  solution_text     TEXT,                              -- model solution (shown after)
  solution_latex    TEXT,                              -- LaTeX model solution

  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ── PAPER ATTEMPTS (student sessions) ────────────────────────────
CREATE TABLE IF NOT EXISTS paper_attempts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  paper_id          UUID NOT NULL REFERENCES olympiad_papers(id) ON DELETE CASCADE,
  started_at        TIMESTAMPTZ DEFAULT NOW(),
  last_active_at    TIMESTAMPTZ DEFAULT NOW(),
  submitted_at      TIMESTAMPTZ,
  time_spent_sec    INTEGER DEFAULT 0,
  total_score       NUMERIC DEFAULT 0,
  max_possible      NUMERIC DEFAULT 0,
  status            TEXT DEFAULT 'in_progress'
                    CHECK (status IN ('in_progress','submitted','reviewed')),
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, paper_id)                           -- one attempt per user per paper
);

-- ── PART ATTEMPTS (individual answers) ───────────────────────────
CREATE TABLE IF NOT EXISTS part_attempts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id        UUID NOT NULL REFERENCES paper_attempts(id) ON DELETE CASCADE,
  part_id           UUID NOT NULL REFERENCES problem_parts(id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Student work
  student_answer    TEXT,                              -- final answer string
  student_work      TEXT,                              -- full written solution (LaTeX)
  student_work_html TEXT,                              -- rendered preview

  -- Check result
  score             NUMERIC DEFAULT 0,                 -- 0 to 1
  points_earned     NUMERIC DEFAULT 0,
  correct           BOOLEAN DEFAULT FALSE,
  partial           BOOLEAN DEFAULT FALSE,
  feedback          TEXT,                              -- from checker
  breakdown         JSONB DEFAULT '{}',                -- detailed breakdown
  checker_type      TEXT,                              -- detected answer type

  -- Attempt tracking
  attempt_number    INTEGER DEFAULT 1,
  hints_used        INTEGER[] DEFAULT '{}',            -- indices of revealed hints
  hint_penalty_pct  NUMERIC DEFAULT 0,
  time_spent_sec    INTEGER DEFAULT 0,
  submitted_at      TIMESTAMPTZ DEFAULT NOW(),
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ── PROBLEM DRAFTS (autosave) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS student_drafts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  paper_id          UUID NOT NULL REFERENCES olympiad_papers(id) ON DELETE CASCADE,
  part_id           UUID REFERENCES problem_parts(id) ON DELETE CASCADE,
  draft_content     TEXT,                              -- LaTeX work in progress
  draft_answer      TEXT,                              -- answer field
  hints_used        INTEGER[] DEFAULT '{}',
  updated_at        TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, part_id)
);

-- ══════════════════════════════════════════════════════════════════
-- INDEXES
-- ══════════════════════════════════════════════════════════════════

CREATE INDEX IF NOT EXISTS idx_paper_problems_paper_id ON paper_problems(paper_id);
CREATE INDEX IF NOT EXISTS idx_problem_parts_problem_id ON problem_parts(problem_id);
CREATE INDEX IF NOT EXISTS idx_paper_attempts_user ON paper_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_paper_attempts_paper ON paper_attempts(paper_id);
CREATE INDEX IF NOT EXISTS idx_part_attempts_attempt ON part_attempts(attempt_id);
CREATE INDEX IF NOT EXISTS idx_part_attempts_user ON part_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_part_attempts_part ON part_attempts(part_id);
CREATE INDEX IF NOT EXISTS idx_student_drafts_user_part ON student_drafts(user_id, part_id);
CREATE INDEX IF NOT EXISTS idx_olympiad_papers_status ON olympiad_papers(status);

-- ══════════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE olympiad_papers     ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_problems      ENABLE ROW LEVEL SECURITY;
ALTER TABLE problem_parts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_attempts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE part_attempts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_drafts      ENABLE ROW LEVEL SECURITY;

-- ── olympiad_papers policies ──────────────────────────────────────
CREATE POLICY "published papers visible to all authenticated"
  ON olympiad_papers FOR SELECT
  TO authenticated
  USING (status = 'published');

CREATE POLICY "admins and contributors see all papers"
  ON olympiad_papers FOR SELECT
  TO authenticated
  USING (
    (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator','contributor')
    OR uploaded_by = auth.uid()
  );

CREATE POLICY "contributors and admins can insert papers"
  ON olympiad_papers FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator','contributor')
  );

CREATE POLICY "uploaders and admins can update papers"
  ON olympiad_papers FOR UPDATE
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator')
  );

-- ── paper_problems policies ───────────────────────────────────────
CREATE POLICY "problems of published papers visible"
  ON paper_problems FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM olympiad_papers
      WHERE id = paper_problems.paper_id
        AND (status = 'published'
          OR uploaded_by = auth.uid()
          OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'))
    )
  );

CREATE POLICY "contributors insert problems"
  ON paper_problems FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM olympiad_papers
      WHERE id = paper_id
        AND (uploaded_by = auth.uid()
          OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'))
    )
  );

CREATE POLICY "contributors update their problems"
  ON paper_problems FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM olympiad_papers
      WHERE id = paper_id
        AND (uploaded_by = auth.uid()
          OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'))
    )
  );

-- ── problem_parts: THE CRITICAL SECURITY POLICY ──────────────────
-- Students can see part metadata BUT NOT expected_answer
-- expected_answer is only readable by service_role (Edge Function)

CREATE POLICY "authenticated users see part metadata (NOT expected_answer)"
  ON problem_parts FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM paper_problems pp
      JOIN olympiad_papers op ON op.id = pp.paper_id
      WHERE pp.id = problem_parts.problem_id
        AND (op.status = 'published'
          OR op.uploaded_by = auth.uid()
          OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'))
    )
  );
-- NOTE: Even with this policy, the column is returned.
-- Additional protection: use a VIEW that masks expected_answer for non-admins
-- OR rely on Edge Function as the ONLY path to check answers.

-- View for students: strips expected_answer
CREATE OR REPLACE VIEW problem_parts_safe AS
  SELECT
    id, problem_id, part_label, part_order,
    answer_type, accepted_forms, keywords,
    tolerance_pct, require_units, case_sensitive,
    points_max, points_partial_pct,
    hints, description, solution_text, solution_latex,
    created_at
    -- expected_answer intentionally OMITTED
  FROM problem_parts;

GRANT SELECT ON problem_parts_safe TO authenticated;

CREATE POLICY "contributors manage parts"
  ON problem_parts FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM paper_problems pp
      JOIN olympiad_papers op ON op.id = pp.paper_id
      WHERE pp.id = problem_id
        AND (op.uploaded_by = auth.uid()
          OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'))
    )
  );

CREATE POLICY "contributors update parts"
  ON problem_parts FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM paper_problems pp
      JOIN olympiad_papers op ON op.id = pp.paper_id
      WHERE pp.id = problem_parts.problem_id
        AND (op.uploaded_by = auth.uid()
          OR (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'))
    )
  );

-- ── paper_attempts policies ───────────────────────────────────────
CREATE POLICY "users manage own attempts"
  ON paper_attempts FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "admins view all attempts"
  ON paper_attempts FOR SELECT
  TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator'));

-- ── part_attempts policies ────────────────────────────────────────
CREATE POLICY "users manage own part attempts"
  ON part_attempts FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ── student_drafts policies ───────────────────────────────────────
CREATE POLICY "users manage own drafts"
  ON student_drafts FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ══════════════════════════════════════════════════════════════════
-- TRIGGERS
-- ══════════════════════════════════════════════════════════════════

-- Auto-update timestamps
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_olympiad_papers_updated
  BEFORE UPDATE ON olympiad_papers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Auto-count problems in paper
CREATE OR REPLACE FUNCTION sync_paper_problem_count()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE olympiad_papers
  SET num_problems = (
    SELECT COUNT(*) FROM paper_problems WHERE paper_id = COALESCE(NEW.paper_id, OLD.paper_id)
  ),
  total_points = (
    SELECT COALESCE(SUM(max_points), 0)
    FROM paper_problems
    WHERE paper_id = COALESCE(NEW.paper_id, OLD.paper_id)
  )
  WHERE id = COALESCE(NEW.paper_id, OLD.paper_id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_problem_count
  AFTER INSERT OR UPDATE OR DELETE ON paper_problems
  FOR EACH ROW EXECUTE FUNCTION sync_paper_problem_count();

-- Auto-update attempt score when part_attempt saved
CREATE OR REPLACE FUNCTION sync_attempt_score()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE paper_attempts
  SET total_score = (
    SELECT COALESCE(SUM(points_earned), 0)
    FROM part_attempts
    WHERE attempt_id = NEW.attempt_id
  ),
  last_active_at = NOW()
  WHERE id = NEW.attempt_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_attempt_score
  AFTER INSERT OR UPDATE ON part_attempts
  FOR EACH ROW EXECUTE FUNCTION sync_attempt_score();

-- ══════════════════════════════════════════════════════════════════
-- STORAGE BUCKETS
-- ══════════════════════════════════════════════════════════════════

-- Run in Supabase Dashboard → Storage
-- Or via API:
-- INSERT INTO storage.buckets (id, name, public) VALUES ('olympiad-papers', 'olympiad-papers', false);

-- Storage policies (run after creating bucket):
/*
CREATE POLICY "authenticated users can upload PDFs"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'olympiad-papers'
    AND (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin','moderator','contributor')
  );

CREATE POLICY "authenticated users can read papers"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'olympiad-papers');
*/

-- ══════════════════════════════════════════════════════════════════
-- HELPER FUNCTIONS
-- ══════════════════════════════════════════════════════════════════

-- Get student progress on a paper
CREATE OR REPLACE FUNCTION get_paper_progress(
  p_user_id UUID,
  p_paper_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'attempt_id', pa.id,
    'status', pa.status,
    'total_score', pa.total_score,
    'max_possible', pa.max_possible,
    'parts_attempted', (
      SELECT COUNT(*) FROM part_attempts WHERE attempt_id = pa.id
    ),
    'parts_correct', (
      SELECT COUNT(*) FROM part_attempts WHERE attempt_id = pa.id AND correct = TRUE
    ),
    'time_spent_sec', pa.time_spent_sec
  )
  INTO result
  FROM paper_attempts pa
  WHERE pa.user_id = p_user_id AND pa.paper_id = p_paper_id;

  RETURN COALESCE(result, '{}'::jsonb);
END;
$$;

-- Leaderboard for a paper
CREATE OR REPLACE FUNCTION get_paper_leaderboard(p_paper_id UUID)
RETURNS TABLE (
  rank BIGINT,
  user_id UUID,
  username TEXT,
  fname TEXT,
  total_score NUMERIC,
  submitted_at TIMESTAMPTZ
) LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    ROW_NUMBER() OVER (ORDER BY pa.total_score DESC, pa.submitted_at ASC) AS rank,
    pa.user_id,
    pr.username,
    pr.fname,
    pa.total_score,
    pa.submitted_at
  FROM paper_attempts pa
  JOIN profiles pr ON pr.id = pa.user_id
  WHERE pa.paper_id = p_paper_id
    AND pa.status = 'submitted'
  ORDER BY pa.total_score DESC;
END;
$$;


-- Schema v2 tables appended from upload (olympiad_papers, paper_problems, problem_parts, paper_attempts, part_attempts, student_drafts)
