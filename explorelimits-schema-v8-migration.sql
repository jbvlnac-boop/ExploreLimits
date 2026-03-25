-- ══════════════════════════════════════════════════════════════════
--  ExploreLimits Schema v8 — Миграция
--  Дата: 2026-03-25
--  Запускать в: Supabase Dashboard → SQL Editor → New Query
--  Безопасно запускать повторно (все операции идемпотентны)
-- ══════════════════════════════════════════════════════════════════

-- ─── 1. SCHEMA MIGRATIONS TABLE ────────────────────────────────
-- Отслеживает все применённые миграции
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO schema_migrations (version, name) VALUES
  (1, 'initial_schema'),
  (2, 'profile_extensions'),
  (3, 'problems_forum'),
  (4, 'contests_votes_comments'),
  (5, 'flashcards_search'),
  (6, 'notes_sessions'),
  (7, 'pdf_problem_system'),
  (8, 'library_reviews_fixes')
ON CONFLICT (version) DO NOTHING;

-- ─── 2. FIX: problems TABLE — добавить недостающие колонки ──────
-- (вместо дублирования таблицы — дополняем первую)
ALTER TABLE problems ADD COLUMN IF NOT EXISTS avg_score FLOAT DEFAULT 0;
ALTER TABLE problems ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE problems ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Убедиться что difficulty имеет ограничение
-- (ALTER CHECK нельзя через IF NOT EXISTS, но это safe:
--  constraint уже может существовать)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.check_constraints
    WHERE constraint_name = 'problems_difficulty_range'
  ) THEN
    ALTER TABLE problems ADD CONSTRAINT problems_difficulty_range
      CHECK (difficulty BETWEEN 1 AND 5);
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ─── 3. FIX: problem_attempts.problem_id тип UUID ──────────────
-- Если problem_id сейчас INTEGER — добавляем UUID-колонку
DO $$
BEGIN
  -- Проверяем тип колонки
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'problem_attempts'
      AND column_name = 'problem_id'
      AND data_type = 'integer'
  ) THEN
    -- Добавить UUID-колонку
    ALTER TABLE problem_attempts ADD COLUMN IF NOT EXISTS problem_uuid UUID;

    -- Если были данные с integer ID — их не связать с UUID problems
    -- (они были demo-данными), помечаем старую колонку deprecated
    -- В следующей миграции (v9) удалим problem_id INTEGER

    RAISE NOTICE 'problem_attempts.problem_id is INTEGER — added problem_uuid column. Migrate data manually if needed.';
  END IF;
END $$;

-- ─── 4. LIBRARY BOOKS ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS library_books (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  author          TEXT,
  description     TEXT,
  cover_url       TEXT,
  pdf_url         TEXT,
  pdf_path        TEXT,
  external_url    TEXT,
  isbn            TEXT,
  language        TEXT DEFAULT 'ru',
  category        TEXT DEFAULT 'textbook'
                  CHECK (category IN ('textbook','olympiad','reference','workbook','article')),
  subject         TEXT DEFAULT 'chemistry'
                  CHECK (subject IN ('chemistry','physics','math','biology')),
  difficulty      INTEGER DEFAULT 3 CHECK (difficulty BETWEEN 1 AND 5),
  roadmap_order   INTEGER,
  roadmap_stage   TEXT
                  CHECK (roadmap_stage IN ('beginner','intermediate','advanced','olympiad')),
  topic_ids       INTEGER[] DEFAULT '{}',
  page_count      INTEGER,
  year_published  INTEGER,
  tags            TEXT[] DEFAULT '{}',
  status          TEXT DEFAULT 'draft'
                  CHECK (status IN ('draft','review','published','archived')),
  added_by        UUID REFERENCES profiles(id) ON DELETE SET NULL,
  published_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_books_status ON library_books(status);
CREATE INDEX IF NOT EXISTS idx_books_category ON library_books(category);
CREATE INDEX IF NOT EXISTS idx_books_roadmap ON library_books(roadmap_order)
  WHERE roadmap_order IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_subject ON library_books(subject);

ALTER TABLE library_books ENABLE ROW LEVEL SECURITY;

-- Политики (создаём через DO-блок чтобы не падало при повторном запуске)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Published books visible to all') THEN
    CREATE POLICY "Published books visible to all" ON library_books
      FOR SELECT USING (status = 'published');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Contributors can add books') THEN
    CREATE POLICY "Contributors can add books" ON library_books
      FOR INSERT TO authenticated
      WITH CHECK (
        (SELECT role FROM profiles WHERE id = auth.uid())
        IN ('contributor','moderator','teacher','admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Moderators manage books') THEN
    CREATE POLICY "Moderators manage books" ON library_books
      FOR UPDATE TO authenticated
      USING (
        (SELECT role FROM profiles WHERE id = auth.uid())
        IN ('moderator','teacher','admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Admins delete books') THEN
    CREATE POLICY "Admins delete books" ON library_books
      FOR DELETE TO authenticated
      USING (
        (SELECT role FROM profiles WHERE id = auth.uid()) IN ('admin')
      );
  END IF;
END $$;

-- Trigger: auto-update updated_at
CREATE TRIGGER IF NOT EXISTS books_updated_at
  BEFORE UPDATE ON library_books
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─── 5. CONTENT REVIEWS (review pipeline) ──────────────────────
CREATE TABLE IF NOT EXISTS content_reviews (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_type  TEXT NOT NULL
                CHECK (content_type IN ('problem','paper','book','forum_post')),
  content_id    UUID NOT NULL,
  reviewer_id   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action        TEXT NOT NULL
                CHECK (action IN ('submit','approve','reject','archive','restore','edit')),
  comment       TEXT,
  metadata      JSONB DEFAULT '{}',
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_content
  ON content_reviews(content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewer
  ON content_reviews(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_reviews_date
  ON content_reviews(created_at DESC);

ALTER TABLE content_reviews ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Reviews visible to moderators') THEN
    CREATE POLICY "Reviews visible to moderators" ON content_reviews
      FOR SELECT TO authenticated
      USING (
        reviewer_id = auth.uid()
        OR (SELECT role FROM profiles WHERE id = auth.uid())
           IN ('moderator','teacher','admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Moderators can insert reviews') THEN
    CREATE POLICY "Moderators can insert reviews" ON content_reviews
      FOR INSERT TO authenticated
      WITH CHECK (
        (SELECT role FROM profiles WHERE id = auth.uid())
        IN ('moderator','teacher','admin')
        OR reviewer_id = auth.uid()
      );
  END IF;
END $$;

-- ─── 6. USER READING PROGRESS (для library) ────────────────────
CREATE TABLE IF NOT EXISTS user_book_progress (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  book_id     UUID REFERENCES library_books(id) ON DELETE CASCADE NOT NULL,
  status      TEXT DEFAULT 'want_to_read'
              CHECK (status IN ('want_to_read','reading','completed','dropped')),
  current_page INTEGER DEFAULT 0,
  rating      INTEGER CHECK (rating BETWEEN 1 AND 5),
  notes       TEXT,
  started_at  TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, book_id)
);

CREATE INDEX IF NOT EXISTS idx_book_progress_user ON user_book_progress(user_id);
ALTER TABLE user_book_progress ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Own book progress') THEN
    CREATE POLICY "Own book progress" ON user_book_progress
      FOR ALL TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

-- ─── 7. УЛУЧШИТЬ handle_new_user ───────────────────────────────
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (
    id, email, fname, lname, username,
    role, profile_public, onboarded
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NEW.raw_user_meta_data->>'fname',
      NEW.raw_user_meta_data->>'full_name',
      SPLIT_PART(NEW.email, '@', 1)
    ),
    COALESCE(NEW.raw_user_meta_data->>'lname', ''),
    -- Генерируем username: email prefix + 4 символа UUID (уникальность)
    COALESCE(
      NEW.raw_user_meta_data->>'username',
      LOWER(REGEXP_REPLACE(SPLIT_PART(NEW.email, '@', 1), '[^a-zA-Z0-9]', '', 'g'))
        || '_' || SUBSTR(NEW.id::TEXT, 1, 4)
    ),
    'student',
    TRUE,
    FALSE  -- → redirect на onboarding при первом входе
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── 8. NOTIFICATIONS (in-app) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS user_notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  type        TEXT NOT NULL
              CHECK (type IN (
                'content_approved','content_rejected',
                'role_changed','achievement_earned',
                'reply_received','mention',
                'system'
              )),
  title       TEXT NOT NULL,
  body        TEXT,
  link        TEXT,                  -- URL для перехода при клике
  read        BOOLEAN DEFAULT FALSE,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_user ON user_notifications(user_id, read, created_at DESC);
ALTER TABLE user_notifications ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Own notifications') THEN
    CREATE POLICY "Own notifications" ON user_notifications
      FOR ALL TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
END $$;

-- Хелпер: отправить уведомление
CREATE OR REPLACE FUNCTION notify_user(
  p_user_id UUID,
  p_type TEXT,
  p_title TEXT,
  p_body TEXT DEFAULT NULL,
  p_link TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  notif_id UUID;
BEGIN
  INSERT INTO user_notifications (user_id, type, title, body, link)
  VALUES (p_user_id, p_type, p_title, p_body, p_link)
  RETURNING id INTO notif_id;
  RETURN notif_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── 9. AUTO-NOTIFY при approve/reject задачи ──────────────────
CREATE OR REPLACE FUNCTION notify_on_problem_status_change()
RETURNS TRIGGER AS $$
BEGIN
  -- Только при смене статуса
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status = 'published' AND NEW.submitted_by IS NOT NULL THEN
      PERFORM notify_user(
        NEW.submitted_by,
        'content_approved',
        'Задача опубликована!',
        'Ваша задача "' || NEW.title || '" одобрена и доступна всем.',
        '/problems'
      );
    ELSIF NEW.status = 'rejected' AND NEW.submitted_by IS NOT NULL THEN
      PERFORM notify_user(
        NEW.submitted_by,
        'content_rejected',
        'Задача отклонена',
        COALESCE('Причина: ' || NEW.reject_reason, 'Задача "' || NEW.title || '" отклонена. Проверьте комментарии.'),
        '/problems'
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Безопасное создание триггера (DROP IF EXISTS + CREATE)
DROP TRIGGER IF EXISTS trg_problem_status_notify ON problems;
CREATE TRIGGER trg_problem_status_notify
  AFTER UPDATE ON problems
  FOR EACH ROW EXECUTE FUNCTION notify_on_problem_status_change();

-- Аналогично для olympiad_papers
DROP TRIGGER IF EXISTS trg_paper_status_notify ON olympiad_papers;
CREATE TRIGGER trg_paper_status_notify
  AFTER UPDATE ON olympiad_papers
  FOR EACH ROW EXECUTE FUNCTION notify_on_problem_status_change();

-- ══════════════════════════════════════════════════════════════════
--  SCHEMA v8 COMPLETE
--  Добавлено:
--    - schema_migrations (версионирование)
--    - library_books (библиотека + roadmap)
--    - content_reviews (пайплайн ревью)
--    - user_book_progress (прогресс чтения)
--    - user_notifications (in-app уведомления)
--    - notify_user() хелпер
--    - Триггер авто-уведомления при approve/reject
--    - Улучшенный handle_new_user (username, onboarded)
--    - Фиксы: problems columns, problem_attempts UUID prep
-- ══════════════════════════════════════════════════════════════════
