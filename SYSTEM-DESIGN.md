# ExploreLimits — System Design & Roadmap v1.0

**Дата:** 2026-03-25 | **Автор:** AI Architect + TopCoder
**Статус:** RFC (Request for Comments) → утвердить перед реализацией

---

## 1. Текущее состояние (As-Is)

### 1.1 Архитектура

```
┌──────────────────────────────────────────────────────────┐
│  Browser (клиент)                                        │
│  ┌──────────┐  ┌──────────┐  ┌────────────┐            │
│  │ HTML/CSS │  │ JS-модули│  │ localStorage│            │
│  │ (16 стр.)│  │ (db, auth│  │ (offline)   │            │
│  │          │  │  roles…) │  │             │            │
│  └────┬─────┘  └────┬─────┘  └──────┬──────┘            │
│       │              │               │                    │
│       └──────────┬───┘───────────────┘                    │
│                  │                                        │
│           OlymConfig (единый конфиг)                      │
│           ExploreLimitsDB (обёртка: local → cloud)             │
│           OlymWriteQueue (очередь записи)                 │
└──────────┬───────────────────────────────────────────────┘
           │  REST API (anon key)
           ▼
┌──────────────────────────────────────────────────────────┐
│  Supabase                                                │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐              │
│  │ Auth     │  │ PostgreSQL│ │ Storage   │              │
│  │ (Google  │  │ (RLS)    │  │ (PDFs)   │              │
│  │  OAuth)  │  │          │  │          │              │
│  └──────────┘  └──────────┘  └──────────┘              │
└──────────────────────────────────────────────────────────┘
           │
           ▼
┌──────────────────┐
│  Vercel (CDN)    │
│  static hosting  │
└──────────────────┘
```

### 1.2 Таблицы БД (текущая схема v7 + PDF-система)

**User data (8 таблиц):**
profiles, topic_progress, problem_attempts, srs_data, notes, study_sessions, user_achievements, activity_log

**Content (6 таблиц — PDF-система):**
olympiad_papers, paper_problems, problem_parts, paper_attempts, part_attempts, student_drafts

**Social (5 таблиц):**
forum_posts, forum_replies, forum_post_votes, problem_comments, contest_attempts / contest_registrations

**Дополнительно:** user_flashcards, user_notes, problems (старая, дублирована!)

### 1.3 Критические проблемы

1. **Дубликат таблицы `problems`** — определена дважды с разными схемами (строки 215 и 317 в SQL). Нужно оставить только одну.
2. **Нет таблицы `library_books`** — страница Library существует, но без таблицы.
3. **Нет content versioning** — при редактировании задачи старая версия теряется.
4. **RLS для `problem_parts.expected_answer`** — VIEW создан, но клиентский код может не использовать VIEW.
5. **Роли проверяются только на клиенте** — moderator/admin действия через anon key (не service_role). Любой может подделать role в localStorage.
6. **Нет Edge Functions** — answer checking на клиенте (expected_answer видна в network tab).
7. **`problem_attempts.problem_id` — INTEGER**, а `problems.id` — UUID. Тип-мисматч.
8. **handle_new_user** не заполняет `username` — потенциальный NULL.

---

## 2. Целевая архитектура (To-Be)

### 2.1 Принципы

- **Security-first:** expected_answer НИКОГДА не уходит клиенту
- **Offline-first:** всё работает без сети, sync в фоне
- **Migration-safe:** UUID везде, schema versioning, export/import API
- **Role enforcement:** критичные действия через Edge Functions с проверкой role

### 2.2 Архитектура (Target)

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser (клиент)                                               │
│                                                                  │
│  HTML/CSS ──── JS-модули ──── localStorage/IndexedDB            │
│       │              │               │                           │
│       └──────────────┴───────────────┘                           │
│                      │                                           │
│              OlymConfig + ExploreLimitsDB + WriteQueue                │
└──────────┬───────────────────┬───────────────────────────────────┘
           │                   │
           │ REST (чтение,     │ Edge Functions
           │ non-sensitive)     │ (ответы, роли,
           ▼                   ▼  модерация)
┌──────────────────────────────────────────────────────────────────┐
│  Supabase                                                        │
│                                                                  │
│  Auth ── PostgreSQL (RLS) ── Storage ── Edge Functions           │
│          │                               │                       │
│          │  ┌─────────────────────────┐  │                       │
│          │  │ problem_parts           │  │  Buckets:             │
│          │  │ .expected_answer ──────────── olympiad-papers      │
│          │  │ (hidden via VIEW)       │  │  library-books        │
│          │  └─────────────────────────┘  │  user-avatars         │
│          │                               │                       │
│          │  Materialized views:          │                       │
│          │  - leaderboard                │                       │
│          │  - problem_stats              │                       │
└──────────────────────────────────────────────────────────────────┘
```

### 2.3 Edge Functions (новые)

| Function | Метод | Назначение |
|---|---|---|
| `check-answer` | POST | Принимает `{part_id, answer}`, проверяет через service_role, возвращает `{correct, score, feedback}` |
| `moderate-content` | POST | Approve/reject задачи, pin/delete посты (проверка role через JWT) |
| `export-user-data` | GET | GDPR-compliant экспорт всех данных юзера в JSON |
| `promote-role` | POST | Повышение/понижение роли (только admin) |
| `submit-paper` | POST | Финальная отправка работы — подсчёт баллов серверно |

---

## 3. Приоритетный план (Phased Roadmap)

### Phase 1: Безопасность и data integrity (1-2 недели)

**Приоритет: КРИТИЧЕСКИЙ** — без этого нельзя выходить в продакшен.

#### 3.1.1 Исправить дубликат `problems`

```sql
-- Удалить вторую (строка 317), оставить первую (строка 215)
-- Первая уже имеет: UUID PK, status, submitted_by, published_at, reject_reason
-- Второй добавлены: avg_score, created_at/updated_at — перенести в первую
ALTER TABLE problems
  ADD COLUMN IF NOT EXISTS avg_score FLOAT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
```

#### 3.1.2 Edge Function: `check-answer`

Сейчас `expected_answer` доступен клиенту через `problem_parts`. Нужно:

1. Клиент вызывает Edge Function вместо прямого SELECT
2. Edge Function использует `service_role` key для чтения `expected_answer`
3. Вызывает ChemChecker-логику серверно
4. Возвращает только `{correct, score, feedback}`

```
POST /functions/v1/check-answer
Authorization: Bearer <user_jwt>
Body: { "part_id": "uuid", "answer": "6.84 atm", "attempt_id": "uuid" }
→ Response: { "correct": true, "score": 1.0, "feedback": "Верно!", "points_earned": 5 }
```

#### 3.1.3 Edge Function: `moderate-content`

Заменяет прямые PATCH-запросы из `explorelimits-roles.js`:

```
POST /functions/v1/moderate-content
Authorization: Bearer <user_jwt>
Body: { "action": "approve_problem", "target_id": "uuid" }
→ Проверяет JWT → читает role из profiles → выполняет действие
```

#### 3.1.4 Исправить type mismatch

`problem_attempts.problem_id` = INTEGER, но `problems.id` = UUID.
Решение: миграция `problem_attempts.problem_id` → UUID с FK constraint.

```sql
-- Шаг 1: Добавить новую колонку
ALTER TABLE problem_attempts ADD COLUMN problem_uuid UUID;
-- Шаг 2: Мигрировать (если есть данные)
-- Шаг 3: DROP старую, RENAME новую
ALTER TABLE problem_attempts DROP COLUMN problem_id;
ALTER TABLE problem_attempts RENAME COLUMN problem_uuid TO problem_id;
ALTER TABLE problem_attempts ADD CONSTRAINT fk_problem
  FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE CASCADE;
```

---

### Phase 2: Auth и user data future-proofing (1 неделя)

#### 3.2.1 Улучшить регистрацию

**Текущее:** handle_new_user заполняет только id, email, fname, lname.
**Нужно:**

```sql
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, email, fname, lname, username, role, profile_public, onboarded)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'fname', NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'lname', ''),
    -- Auto-generate username из email prefix
    COALESCE(
      NEW.raw_user_meta_data->>'username',
      SPLIT_PART(NEW.email, '@', 1) || '_' || SUBSTR(NEW.id::TEXT, 1, 4)
    ),
    'student',
    TRUE,
    FALSE  -- → redirect на onboarding
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

#### 3.2.2 Data export/import для миграции

Для future-proofing: Edge Function `export-user-data`:

```javascript
// Собирает ВСЕ данные юзера в один JSON
const tables = [
  'profiles', 'topic_progress', 'problem_attempts',
  'srs_data', 'notes', 'user_notes', 'user_flashcards',
  'study_sessions', 'user_achievements', 'activity_log',
  'paper_attempts', 'part_attempts', 'student_drafts'
];
// Для каждой: SELECT * WHERE user_id = auth.uid()
// Результат: { version: "1.0", exported_at: ..., data: { profiles: [...], ... } }
```

Это позволяет:
- GDPR compliance (право на экспорт данных)
- Миграция на другой сервис (import endpoint принимает тот же формат)
- Backup пользовательских данных

#### 3.2.3 Schema versioning

Добавить таблицу `schema_migrations`:

```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TIMESTAMPTZ DEFAULT NOW()
);

-- Вставить текущие версии
INSERT INTO schema_migrations VALUES
  (1, 'initial_schema', '2026-03-01'),
  (2, 'profile_extensions', '2026-03-10'),
  (3, 'problems_forum', '2026-03-15'),
  (4, 'contests_votes_comments', '2026-03-18'),
  (5, 'flashcards_search', '2026-03-20'),
  (6, 'notes_sessions', '2026-03-22'),
  (7, 'pdf_problem_system', '2026-03-25')
ON CONFLICT DO NOTHING;
```

Каждая будущая миграция: проверяет `MAX(version)` → выполняет только нужные ALTER/CREATE.

---

### Phase 3: Контент-менеджмент (2-3 недели)

#### 3.3.1 Таблица `library_books`

```sql
CREATE TABLE IF NOT EXISTS library_books (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  author          TEXT,
  description     TEXT,
  cover_url       TEXT,                  -- Storage URL обложки
  pdf_url         TEXT,                  -- Storage URL файла (если есть)
  pdf_path        TEXT,                  -- Storage path для signed URL
  external_url    TEXT,                  -- Внешняя ссылка (если книга не в Storage)
  isbn            TEXT,
  language        TEXT DEFAULT 'ru',
  category        TEXT DEFAULT 'textbook'
                  CHECK (category IN ('textbook','olympiad','reference','workbook','article')),
  subject         TEXT DEFAULT 'chemistry'
                  CHECK (subject IN ('chemistry','physics','math','biology')),
  difficulty      INTEGER DEFAULT 3 CHECK (difficulty BETWEEN 1 AND 5),
  -- Для roadmap: в какой последовательности читать
  roadmap_order   INTEGER,               -- NULL = не в roadmap
  roadmap_stage   TEXT                    -- 'beginner','intermediate','advanced','olympiad'
                  CHECK (roadmap_stage IN ('beginner','intermediate','advanced','olympiad')),
  -- Связь с темами knowledge map
  topic_ids       INTEGER[] DEFAULT '{}', -- какие темы покрывает (1-18)
  -- Метаданные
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
CREATE INDEX IF NOT EXISTS idx_books_roadmap ON library_books(roadmap_order) WHERE roadmap_order IS NOT NULL;

ALTER TABLE library_books ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Published books visible to all" ON library_books
  FOR SELECT USING (status = 'published');
CREATE POLICY "Contributors can add books" ON library_books
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT role FROM profiles WHERE id = auth.uid()) IN ('contributor','moderator','teacher','admin'));
CREATE POLICY "Moderators manage books" ON library_books
  FOR ALL TO authenticated
  USING ((SELECT role FROM profiles WHERE id = auth.uid()) IN ('moderator','teacher','admin'));
```

#### 3.3.2 Content review pipeline

Единый флоу для всего контента (задачи, книги, олимпиадные работы):

```
Contributor создаёт → status: 'draft'
           ↓
Contributor отправляет на ревью → status: 'review'
           ↓
     ┌─────┴─────┐
     ↓           ↓
 Moderator    Moderator
 approves     rejects (+ reason)
     ↓           ↓
 status:      status:
 'published'  'rejected'
     ↓           ↓
 Visible      Author sees
 to all       rejection reason
              → может исправить
              → re-submit
```

Таблица для отслеживания review history:

```sql
CREATE TABLE IF NOT EXISTS content_reviews (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_type  TEXT NOT NULL CHECK (content_type IN ('problem','paper','book','forum_post')),
  content_id    UUID NOT NULL,
  reviewer_id   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action        TEXT NOT NULL CHECK (action IN ('submit','approve','reject','archive','restore')),
  comment       TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviews_content ON content_reviews(content_type, content_id);
```

#### 3.3.3 File attachments (Supabase Storage)

Storage buckets:

| Bucket | Доступ | Содержимое |
|---|---|---|
| `olympiad-papers` | authenticated (read), contributor+ (write) | PDF варианты, марксхемы |
| `library-books` | authenticated (read), contributor+ (write) | PDF книги, обложки |
| `user-avatars` | own (read/write) | Аватары пользователей |
| `problem-images` | authenticated (read), contributor+ (write) | Изображения в условиях задач |

Upload flow:
```
1. Клиент → Supabase Storage upload (signed URL)
2. Получает path → сохраняет в таблицу (pdf_path)
3. При чтении: createSignedUrl(path, 3600) → временная ссылка на 1 час
```

#### 3.3.4 Редактор решений (Solution Editor)

Текущее: простой `<textarea>` в `explorelimits-add-problem.html`.
Нужно: полноценный редактор с:

- **KaTeX live preview** — набираешь LaTeX, видишь формулу справа
- **Chemical equation builder** — UI для записи $\text{H}_2\text{SO}_4$
- **Image upload** — вставка картинки в условие
- **Multi-part builder** — добавление подпунктов (a, b, c...) с типом ответа для каждого
- **Hint editor** — добавление подсказок с настройкой штрафа
- **Preview mode** — как увидит студент

Технически: один HTML-файл `explorelimits-editor.html` с секциями-шагами:

```
Step 1: Метаданные (название, олимпиада, год, тема, сложность)
Step 2: Условие (LaTeX-редактор + image upload)
Step 3: Ответы — для каждого подпункта:
         - Тип: numeric | formula | equation | text | multi | select
         - Правильный ответ
         - Допуск (±%)
         - Единицы измерения
         - Альтернативные формы записи
Step 4: Решение (LaTeX-редактор) + марксхема (по шагам, с баллами)
Step 5: Подсказки (text + penalty)
Step 6: Preview → Submit for review
```

---

### Phase 4: Роли и модерация (1 неделя)

#### 3.4.1 Server-side role enforcement

**Проблема:** сейчас role хранится в localStorage. Злоумышленник может:
```javascript
// Подделать роль
localStorage.setItem('explorelimits_user_v1', JSON.stringify({...user, role: 'admin'}));
```

**Решение:** двухуровневая проверка:

1. **Клиент** (UI only): `explorelimits-roles.js` скрывает/показывает элементы — это UX, не security
2. **Сервер** (RLS + Edge Functions): все действия модерации через Edge Functions, которые:
   - Декодируют JWT → получают `auth.uid()`
   - SELECT role FROM profiles WHERE id = uid
   - Проверяют role >= required_role
   - Только потом выполняют действие

RLS-политики уже частично это делают (через `EXISTS (SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN (...))`), но для answer checking и модерации нужны Edge Functions.

#### 3.4.2 Role promotion flow

```
Admin заходит на admin-panel
  → Видит список юзеров с текущими ролями
  → Нажимает "Promote to contributor"
  → Edge Function: promote-role
    → Проверяет: caller.role === 'admin'
    → UPDATE profiles SET role = 'contributor' WHERE id = target_id
    → INSERT INTO activity_log (...)
    → Возвращает success
```

Ограничения:
- Только admin может менять роли
- admin не может понизить другого admin (защита)
- Каждое изменение логируется в content_reviews

---

### Phase 5: Автоматический чекер (улучшения) (1-2 недели)

#### 3.5.1 Текущее состояние ChemChecker v2

12 типов ответов: numeric, formula, equation, config, name, oxidation, molar_mass, molarity, pH, pressure, temperature, ratio.

**Что работает хорошо:**
- Периодическая таблица (118 элементов, молярные массы)
- Unit conversions (температура, давление)
- Tolerance-based comparison
- Significant figures
- Noble gas core electron configs
- IUPAC name matching

**Что нужно улучшить:**

1. **Нормализация формул:** `H2SO4` = `H₂SO₄` = `\text{H}_2\text{SO}_4` → каноническая форма
2. **Уравнения реакций:** проверка баланса (атомы и заряды обеих сторон)
3. **Множественные ответы:** задачи где правильных ответов > 1
4. **Partial credit:** если из 3 подпунктов верны 2 → частичный балл
5. **Step-by-step grading:** по марксхеме: каждый шаг решения = определённые баллы

#### 3.5.2 Серверная версия ChemChecker

Перенести `explorelimits-checker-v2.js` логику в Edge Function:

```typescript
// supabase/functions/check-answer/index.ts
import { serve } from 'https://deno.land/std/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js'

serve(async (req) => {
  const { part_id, answer, attempt_id } = await req.json()

  // 1. Получить expected_answer через service_role (минуя RLS)
  const supabase = createClient(SB_URL, SERVICE_ROLE_KEY)
  const { data: part } = await supabase
    .from('problem_parts')
    .select('expected_answer, answer_type, tolerance_pct, accepted_forms, keywords')
    .eq('id', part_id)
    .single()

  // 2. Запустить ChemChecker
  const result = checkAnswer(answer, part)

  // 3. Сохранить результат
  await supabase.from('part_attempts').upsert({
    attempt_id, part_id, user_id: userIdFromJWT,
    student_answer: answer,
    score: result.score,
    correct: result.correct,
    feedback: result.feedback,
    checker_type: result.detectedType,
    points_earned: result.score * part.points_max
  })

  return new Response(JSON.stringify(result))
})
```

#### 3.5.3 Formula normalization engine

```
Входы, которые должны быть эквивалентны:
  "H2SO4"  ↔  "H₂SO₄"  ↔  "$\\text{H}_2\\text{SO}_4$"
  "Ca(OH)2" ↔ "Ca(OH)₂"
  "Fe2O3"   ↔ "Fe₂O₃"

Алгоритм:
1. Strip LaTeX: убрать \text{}, $, _, ^, {, }
2. Unicode → ASCII: ₂→2, ₃→3, ...
3. Parse: "Ca(OH)2" → {Ca:1, O:2, H:2}
4. Canonical string: sorted alphabetically → "CaH2O2"
5. Compare canonical forms
```

#### 3.5.4 Reaction balancing checker

```
Вход: "2H2 + O2 -> 2H2O"
       "H2 + O2 = H2O"  (неуравнено!)

Алгоритм:
1. Split по "→", "->", "=", "=="
2. Parse каждую сторону: список {formula, coefficient}
3. Для каждого элемента: sum(coefficient × count_in_formula)
4. left_atoms == right_atoms для каждого элемента
5. Если заряды указаны — проверить баланс зарядов тоже
```

---

### Phase 6: UX-улучшения и polish (ongoing)

#### 3.6.1 Onboarding flow

```
Первый вход → /onboarding
  Step 1: "Как тебя зовут?" (fname, username)
  Step 2: "К какой олимпиаде готовишься?" (oly: vsosh/mendeleev/icho)
  Step 3: "Когда олимпиада?" (target_date)
  Step 4: "Оцени свой уровень" (self-assessment → начальный topic_progress)
  → Redirect на /dashboard с персонализированным study plan
```

#### 3.6.2 Library / Roadmap интеграция

```
/library → показывает книги из library_books
  Фильтры: category, difficulty, roadmap_stage

  Roadmap view:
  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
  │  Beginner    │ →  │Intermediate │ →  │  Advanced   │ →  │  Olympiad   │
  │             │    │             │    │             │    │             │
  │ Хомченко    │    │ Кузьменко   │    │ Ерёмин      │    │ IChO Tasks  │
  │ Рудзитис    │    │ Лунин       │    │ Третьяков   │    │ Mendeleev   │
  └─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
```

#### 3.6.3 IndexedDB для больших данных

localStorage ограничен ~5-10MB. Для offline-хранения PDF-кэша, больших решений:

```javascript
// Обёртка: localStorage для мелочи, IndexedDB для данных > 100KB
const OlymStore = {
  async get(key) {
    if (size < 100_000) return localStorage.getItem(key);
    return await idb.get('explorelimits', key);
  },
  async set(key, value) {
    if (size < 100_000) { localStorage.setItem(key, value); return; }
    await idb.set('explorelimits', key, value);
  }
};
```

---

## 4. Data Migration Strategy

### 4.1 Принцип: никогда не ломать существующие данные

Все миграции — **additive only**:
- Новые колонки: `ADD COLUMN IF NOT EXISTS` с `DEFAULT`
- Новые таблицы: `CREATE TABLE IF NOT EXISTS`
- Переименования: добавить новую → скопировать данные → убрать старую через 2 релиза
- Удаления: пометить `deprecated` → удалить через 3 релиза

### 4.2 Если придётся переехать с Supabase

Export endpoint даёт полный JSON. Import endpoint принимает тот же формат.
UUID'ы сохраняются → связи между таблицами не ломаются.
Пароли: Supabase хранит в auth.users (bcrypt). При переезде:
- Google OAuth: просто подключить к новому провайдеру
- Email/password: нужен экспорт хешей (Supabase API позволяет через admin API)

### 4.3 Backward compatibility

Клиентский код (`explorelimits-db.js`) абстрагирует БД:
```javascript
// Сейчас внутри — Supabase REST API
// Завтра — можно заменить на любой другой бэкенд
// Интерфейс ExploreLimitsDB не меняется
ExploreLimitsDB.updateProfile({ fname: 'Нурбек' })
ExploreLimitsDB.markProblemSolved(problemId, score)
```

---

## 5. Сводная таблица приоритетов

| # | Задача | Приоритет | Сложность | Зависимости |
|---|--------|-----------|-----------|-------------|
| 1 | Исправить дубликат `problems` | 🔴 Critical | Низкая | — |
| 2 | Edge Function: check-answer | 🔴 Critical | Средняя | service_role key |
| 3 | Edge Function: moderate-content | 🔴 Critical | Средняя | #2 |
| 4 | Fix problem_attempts type mismatch | 🔴 Critical | Средняя | #1 |
| 5 | Улучшить handle_new_user | 🟡 High | Низкая | — |
| 6 | Schema versioning (migrations table) | 🟡 High | Низкая | — |
| 7 | Data export/import API | 🟡 High | Средняя | Edge Functions |
| 8 | Таблица library_books | 🟠 Medium | Низкая | — |
| 9 | Content review pipeline | 🟠 Medium | Средняя | #8 |
| 10 | Storage buckets + upload flow | 🟠 Medium | Средняя | Supabase Storage |
| 11 | Solution editor (explorelimits-editor.html) | 🟠 Medium | Высокая | #8, #9, #10 |
| 12 | Server-side role enforcement | 🟡 High | Средняя | #3 |
| 13 | Role promotion flow | 🟠 Medium | Низкая | #12 |
| 14 | ChemChecker серверный | 🟡 High | Высокая | #2 |
| 15 | Formula normalization | 🟠 Medium | Средняя | #14 |
| 16 | Reaction balancing checker | 🟠 Medium | Средняя | #14, #15 |
| 17 | Onboarding flow | 🟢 Nice-to-have | Средняя | #5 |
| 18 | IndexedDB для офлайна | 🟢 Nice-to-have | Средняя | — |
| 19 | Library roadmap view | 🟢 Nice-to-have | Низкая | #8 |

---

## 6. Дополнительные топики на обсуждение

### 6.1 Rate limiting

Без rate limiting один юзер может:
- Спамить check-answer для brute-force ответов
- DDoS Edge Functions
- Создать 1000 draft задач

**Решение:** Supabase rate limiting через pgbouncer + Edge Function middleware.

### 6.2 Analytics / метрики

Какие данные собирать для улучшения платформы:
- Среднее время решения по задаче → выявить слишком сложные/лёгкие
- Drop-off rate: на каком шаге ученики бросают работу
- Популярные темы и книги
- SRS effectiveness: улучшается ли retention

### 6.3 i18n (интернационализация)

Сейчас: смесь RU/EN в интерфейсе. Для "мирового импакта":
- Ключи перевода в JSON файлах: `lang/ru.json`, `lang/en.json`, `lang/kz.json`
- `data-i18n="key"` атрибуты на HTML-элементах
- Автопереключение по browser language

### 6.4 Notifications system

Когда модератор одобрил/отклонил задачу → автор должен узнать.
Варианты:
- In-app badge на иконке уведомлений
- Telegram bot (через webhook)
- Email (Supabase Auth + Resend)

### 6.5 Anti-cheat для контестов

При живых контестах (v2.0):
- Tab visibility API: трекинг переключения вкладок
- Copy-paste detection
- Timestamp validation (ответ отправлен после открытия задачи)
- IP-based session locking

---

## 7. Рекомендуемый порядок реализации

```
Неделя 1-2:  Phase 1 (Security) — fix duplicates, Edge Functions, type fixes
Неделя 3:    Phase 2 (Auth) — registration, export, schema versioning
Неделя 4-5:  Phase 3 (Content) — library_books, review pipeline, storage
Неделя 6:    Phase 4 (Roles) — server enforcement, promotion flow
Неделя 7-8:  Phase 5 (Checker) — server ChemChecker, formula normalization
Неделя 9+:   Phase 6 (Polish) — onboarding, IndexedDB, i18n
```

---

*Документ подготовлен на основе аудита кодовой базы ExploreLimits (16 HTML-страниц, 12 JS-модулей, SQL-схема v7). Все рекомендации учитывают существующий стек (Supabase + Vercel + vanilla JS) и принцип offline-first.*
