/**
 * ExploreLimits Database Layer — explorelimits-db.js
 * ─────────────────────────────────────────
 * ЕДИНСТВЕННЫЙ источник конфигурации Supabase для всего сайта.
 * Все модули берут credentials отсюда через window.ExploreLimitsConfig.
 *
 * Архитектура:
 *   1. Config + localStorage обёртка (синхронная)
 *   2. Supabase клиент (async, CDN)
 *   3. Offline Write Queue — буферизация операций при отсутствии сети
 *   4. Unified DB API с retry-логикой
 */

// ─── CONFIG (единственное место с credentials!) ─────────────────────────────
const _OP_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://iplgyolprjffsmzlygpk.supabase.co',
  SUPABASE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlwbGd5b2xwcmpmZnNtemx5Z3BrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQwNzY5NDMsImV4cCI6MjA4OTY1Mjk0M30.8k4tzbfi-avSJILiDHU3Gu7XYNtD1PB_B56reEThEnM',
  LS_KEYS: Object.freeze({
    user:    'explorelimits_user_v1',
    probs:   'explorelimits_probs_v2',
    map:     'explorelimits_v9',
    session: 'explorelimits_session',
    queue:   'explorelimits_write_queue_v1',
  }),
  get OFFLINE_MODE() {
    return !this.SUPABASE_URL.includes('iplgyolprjffsmzlygpk');
  },
});

// Экспортируем конфиг глобально — другие модули читают ТОЛЬКО отсюда
window.ExploreLimitsConfig = _OP_CONFIG;

// Короткие алиасы для внутреннего использования
const SUPABASE_URL = _OP_CONFIG.SUPABASE_URL;
const SUPABASE_KEY = _OP_CONFIG.SUPABASE_KEY;
const OFFLINE_MODE = _OP_CONFIG.OFFLINE_MODE;
const LS = _OP_CONFIG.LS_KEYS;

// ─── localStorage ОБЁРТКА (с защитой от QuotaExceeded) ──────────────────────
const local = {
  _get(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); }
    catch(e) { console.warn('[ExploreLimits] localStorage read error:', key, e); return null; }
  },
  _set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch(e) {
      // QuotaExceededError — попробуем очистить очередь и повторить
      if (e.name === 'QuotaExceededError') {
        console.warn('[ExploreLimits] localStorage full, cleaning write queue...');
        try { localStorage.removeItem(LS.queue); localStorage.setItem(key, JSON.stringify(val)); return true; }
        catch(e2) { console.error('[ExploreLimits] localStorage critically full:', e2); return false; }
      }
      console.error('[ExploreLimits] localStorage write error:', key, e);
      return false;
    }
  },
  getUser:   function() { return this._get(LS.user); },
  setUser:   function(u) { return this._set(LS.user, u); },
  getProbs:  function() { return this._get(LS.probs); },
  setProbs:  function(d) { return this._set(LS.probs, d); },
  getMap:    function() { return this._get(LS.map); },
  setMap:    function(d) { return this._set(LS.map, d); },
  clear:     function() { Object.values(LS).forEach(k => localStorage.removeItem(k)); },
};

// ─── SUPABASE CLIENT (CDN, без npm) ─────────────────────────────────────────
let supabase = null;
let _sbInitPromise = null;

async function initSupabase() {
  if (OFFLINE_MODE) return null;
  if (supabase) return supabase;
  // Синглтон — не инициализируем параллельно
  if (_sbInitPromise) return _sbInitPromise;
  _sbInitPromise = (async () => {
    if (!window.supabase) {
      await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js');
    }
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    return supabase;
  })();
  return _sbInitPromise;
}

function loadScript(src) {
  return new Promise((res, rej) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) { res(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error('Failed to load: ' + src));
    document.head.appendChild(s);
  });
}

// ─── OFFLINE WRITE QUEUE — буфер операций при отсутствии сети ────────────────
const WriteQueue = {
  _getQueue() { return local._get(LS.queue) || []; },
  _setQueue(q) { local._set(LS.queue, q); },

  // Добавить операцию в очередь
  push(operation) {
    const q = this._getQueue();
    q.push({
      ...operation,
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      createdAt: new Date().toISOString(),
      retries: 0,
    });
    this._setQueue(q);
  },

  // Обработать всю очередь (вызывается при появлении сети)
  async flush() {
    if (OFFLINE_MODE) return { processed: 0, failed: 0 };
    const q = this._getQueue();
    if (!q.length) return { processed: 0, failed: 0 };

    const sb = await initSupabase();
    if (!sb) return { processed: 0, failed: 0 };

    let processed = 0, failed = 0;
    const remaining = [];

    for (const op of q) {
      try {
        let result;
        if (op.method === 'upsert') {
          result = await sb.from(op.table).upsert(op.data, op.options || {});
        } else if (op.method === 'insert') {
          result = await sb.from(op.table).insert(op.data);
        } else if (op.method === 'update') {
          let query = sb.from(op.table).update(op.data);
          if (op.filter) query = query.eq(op.filter.column, op.filter.value);
          result = await query;
        }
        if (result?.error) throw result.error;
        processed++;
      } catch(e) {
        op.retries++;
        if (op.retries < 5) {
          remaining.push(op); // повторим позже
        } else {
          console.error('[ExploreLimits] Write queue: operation dropped after 5 retries:', op, e);
          failed++;
        }
      }
    }

    this._setQueue(remaining);
    if (processed > 0) {
      console.log(`[ExploreLimits] Write queue flushed: ${processed} synced, ${remaining.length} pending, ${failed} dropped`);
    }
    return { processed, failed, pending: remaining.length };
  },

  // Количество ожидающих операций
  get size() { return this._getQueue().length; },
};

// Автоматический flush при появлении сети
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    console.log('[ExploreLimits] Network restored — flushing write queue...');
    setTimeout(() => WriteQueue.flush(), 1000);
  });
  // Периодический flush каждые 30 сек (если есть сеть)
  setInterval(() => {
    if (navigator.onLine && WriteQueue.size > 0) WriteQueue.flush();
  }, 30000);
}

// Экспортируем
window.ELWriteQueue = WriteQueue;

// ─── UNIFIED DB API ───────────────────────────────────────────────────────────
const DB = {

  // AUTH ──────────────────────────────────────────────────────────────────────
  async signUp({ email, password, fname, lname, username, school, city, oly }) {
    if (OFFLINE_MODE) {
      const user = { email, fname, lname, username, school, city, oly,
        xp: 0, streak: 0, level: 1, loggedIn: true,
        avatarGradient: 'linear-gradient(135deg,#52D49C,#C8FF47)',
        createdAt: new Date().toISOString() };
      local.setUser(user);
      return { user, error: null };
    }
    const sb = await initSupabase();
    const { data, error } = await sb.auth.signUp({ email, password, options: {
      data: { fname, lname, username, school, city, oly }
    }});
    if (error) return { user: null, error };
    // Insert profile row
    await sb.from('profiles').insert({
      id: data.user.id, email, fname, lname, username, school, city, oly,
      xp: 0, streak: 0, level: 1, created_at: new Date().toISOString()
    });
    return { user: data.user, error: null };
  },

  async signIn({ email, password }) {
    if (OFFLINE_MODE) {
      const stored = local.getUser();
      if (stored && stored.email === email) {
        stored.loggedIn = true; local.setUser(stored);
        return { user: stored, error: null };
      }
      // Demo login — create new user
      const user = { email, fname: 'Demo', lname: 'User', loggedIn: true,
        xp: 0, streak: 0, level: 1,
        avatarGradient: 'linear-gradient(135deg,#52D49C,#C8FF47)',
        createdAt: new Date().toISOString() };
      local.setUser(user);
      return { user, error: null };
    }
    const sb = await initSupabase();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { user: null, error };
    // Load profile
    const { data: profile } = await sb.from('profiles').select('*').eq('id', data.user.id).single();
    const merged = { ...data.user, ...profile, loggedIn: true };
    local.setUser(merged); // cache locally
    return { user: merged, error: null };
  },

  async signOut() {
    local.setUser({ ...local.getUser(), loggedIn: false });
    if (!OFFLINE_MODE && supabase) await supabase.auth.signOut();
  },

  async getSession() {
    if (OFFLINE_MODE) return local.getUser();
    const sb = await initSupabase();
    const { data: { session } } = await sb.auth.getSession();
    return session?.user || null;
  },

  // USER PROFILE ──────────────────────────────────────────────────────────────
  async updateProfile(updates) {
    const user = local.getUser();
    if (!user) return { error: 'No user' };
    const merged = { ...user, ...updates, updatedAt: new Date().toISOString() };
    local.setUser(merged);
    if (OFFLINE_MODE || !user.id) return { error: null };
    try {
      const sb = await initSupabase();
      const { error } = await sb.from('profiles').update(updates).eq('id', user.id);
      if (error) throw error;
      return { error: null };
    } catch(e) {
      // Сеть недоступна — кладём в очередь
      console.warn('[ExploreLimits] updateProfile queued:', e.message || e);
      WriteQueue.push({ method: 'update', table: 'profiles', data: updates, filter: { column: 'id', value: user.id } });
      return { error: null, queued: true };
    }
  },

  async addXP(amount) {
    const user = local.getUser() || {};
    const newXP = (user.xp || 0) + amount;
    const newLevel = getLevelFromXP(newXP);
    await this.updateProfile({ xp: newXP, level: newLevel });
    return { newXP, newLevel };
  },

  // PROGRESS ──────────────────────────────────────────────────────────────────
  async markTopicDone(topicId, { score = 100, xpGained = 120 } = {}) {
    // 1. localStorage мгновенно
    const map = local.getMap() || { ns: {} };
    map.ns = map.ns || {};
    map.ns[topicId] = 'done';
    local.setMap(map);
    await this.addXP(xpGained);

    // 2. Supabase в фоне (или в очередь)
    if (OFFLINE_MODE) return { error: null };
    const user = local.getUser();
    if (!user?.id) return { error: null };
    const payload = { user_id: user.id, topic_id: topicId, status: 'done', score, completed_at: new Date().toISOString() };
    try {
      const sb = await initSupabase();
      const { error } = await sb.from('topic_progress').upsert(payload, { onConflict: 'user_id,topic_id' });
      if (error) throw error;
      return { error: null };
    } catch(e) {
      WriteQueue.push({ method: 'upsert', table: 'topic_progress', data: payload, options: { onConflict: 'user_id,topic_id' } });
      return { error: null, queued: true };
    }
  },

  async markProblemSolved(problemId, { score, timeSec, hintsUsed = 0 } = {}) {
    // 1. localStorage мгновенно
    const probs = local.getProbs() || { solved: {}, failed: {}, activity: {} };
    probs.solved = probs.solved || {};
    probs.solved[problemId] = { score, time: timeSec, penalty: hintsUsed*5, date: new Date().toISOString() };
    const today = new Date().toISOString().split('T')[0];
    probs.activity = probs.activity || {};
    probs.activity[today] = (probs.activity[today] || 0) + 1;
    local.setProbs(probs);
    await this.updateStreak();

    // 2. Supabase в фоне (или в очередь)
    if (OFFLINE_MODE) return { error: null };
    const user = local.getUser();
    if (!user?.id) return { error: null };
    const payload = { user_id: user.id, problem_id: problemId, score, time_sec: timeSec, hints_used: hintsUsed, solved_at: new Date().toISOString() };
    try {
      const sb = await initSupabase();
      const { error } = await sb.from('problem_attempts').insert(payload);
      if (error) throw error;
      return { error: null };
    } catch(e) {
      WriteQueue.push({ method: 'insert', table: 'problem_attempts', data: payload });
      return { error: null, queued: true };
    }
  },

  async updateStreak() {
    const user = local.getUser() || {};
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now()-86400000).toISOString().split('T')[0];
    let streak = user.streak || 0;
    if (user.lastStudyDay === yesterday) streak++;
    else if (user.lastStudyDay !== today) streak = 1;
    await this.updateProfile({ streak, lastStudyDay: today });
    return streak;
  },

  // SRS (SM-2 алгоритм) ───────────────────────────────────────────────────────
  async updateSRS(topicId, quality) { // quality 1-5
    const map = local.getMap() || {};
    map.srs = map.srs || {};
    const s = map.srs[topicId] || { interval: 1, ease: 2.5, reps: 0, lapses: 0 };
    if (quality < 3) { s.interval = 1; s.lapses++; s.reps = 0; }
    else {
      if (s.reps === 0) s.interval = 1;
      else if (s.reps === 1) s.interval = 3;
      else s.interval = Math.round(s.interval * s.ease);
      s.ease = Math.max(1.3, s.ease + 0.1 - (5-quality)*(0.08 + (5-quality)*0.02));
      s.reps++;
    }
    const d = new Date(); d.setDate(d.getDate() + s.interval);
    s.nextReview = d.toISOString().split('T')[0];
    map.srs[topicId] = s;
    local.setMap(map);

    if (OFFLINE_MODE) return { error: null };
    const user = local.getUser();
    if (!user?.id) return { error: null };
    const payload = { user_id: user.id, topic_id: topicId, interval: s.interval, ease: s.ease, reps: s.reps, lapses: s.lapses, next_review: s.nextReview };
    try {
      const sb = await initSupabase();
      const { error } = await sb.from('srs_data').upsert(payload, { onConflict: 'user_id,topic_id' });
      if (error) throw error;
      return { error: null };
    } catch(e) {
      WriteQueue.push({ method: 'upsert', table: 'srs_data', data: payload, options: { onConflict: 'user_id,topic_id' } });
      return { error: null, queued: true };
    }
  },

  // NOTES ─────────────────────────────────────────────────────────────────────
  async saveNote(topicId, text) {
    const map = local.getMap() || {};
    map.nn = map.nn || {};
    map.nn[topicId] = text;
    local.setMap(map);

    if (OFFLINE_MODE) return { error: null };
    const user = local.getUser();
    if (!user?.id) return { error: null };
    const payload = { user_id: user.id, topic_id: topicId, content: text, updated_at: new Date().toISOString() };
    try {
      const sb = await initSupabase();
      const { error } = await sb.from('notes').upsert(payload, { onConflict: 'user_id,topic_id' });
      if (error) throw error;
      return { error: null };
    } catch(e) {
      WriteQueue.push({ method: 'upsert', table: 'notes', data: payload, options: { onConflict: 'user_id,topic_id' } });
      return { error: null, queued: true };
    }
  },

  // LEADERBOARD ───────────────────────────────────────────────────────────────
  async getLeaderboard({ metric = 'xp', limit = 50 } = {}) {
    if (OFFLINE_MODE) return { data: null, error: 'offline' };
    const sb = await initSupabase();
    const { data, error } = await sb.from('profiles')
      .select('id,fname,lname,username,school,city,xp,streak,level')
      .order(metric, { ascending: false })
      .limit(limit);
    return { data, error };
  },

  // SYNC (offline → cloud) — полная синхронизация + flush очереди ──────────────
  async syncToCloud() {
    if (OFFLINE_MODE) return { synced: 0, error: 'No Supabase config' };
    if (!navigator.onLine) return { synced: 0, error: 'No network' };
    const sb = await initSupabase();
    const user = local.getUser();
    if (!user?.id) return { synced: 0, error: 'Not authenticated' };

    let synced = 0;
    const errors = [];

    // 0. Flush write queue (операции, которые не прошли ранее)
    const queueResult = await WriteQueue.flush();
    synced += queueResult.processed;

    // 1. Sync topic progress
    const map = local.getMap() || {};
    const ns = map.ns || {};
    const topicEntries = Object.entries(ns).filter(([,s]) => s === 'done' || s === 'active');
    for (const [topicId, status] of topicEntries) {
      try {
        await sb.from('topic_progress').upsert({
          user_id: user.id, topic_id: parseInt(topicId), status,
          score: status === 'done' ? 100 : 0,
          completed_at: status === 'done' ? new Date().toISOString() : null
        }, { onConflict: 'user_id,topic_id' });
        synced++;
      } catch(e) { errors.push({ type: 'topic', topicId, error: e.message }); }
    }

    // 2. Sync solved problems
    const probs = local.getProbs() || {};
    for (const [probId, data] of Object.entries(probs.solved || {})) {
      try {
        await sb.from('problem_attempts').insert({
          user_id: user.id, problem_id: probId,
          score: data.score || 0, time_sec: data.time || 0,
          hints_used: data.penalty ? Math.round(data.penalty/5) : 0,
          solved_at: data.date || new Date().toISOString()
        });
        synced++;
      } catch(e) { /* дубликаты — норма */ }
    }

    // 3. Sync profile stats
    const profileUpdate = {
      xp: user.xp || 0, streak: user.streak || 0, level: user.level || 1,
      last_study_day: new Date().toISOString().split('T')[0]
    };
    if (user.bestStreak && user.bestStreak > (user.streak||0)) {
      profileUpdate.best_streak = user.bestStreak;
    }
    try {
      await sb.from('profiles').update(profileUpdate).eq('id', user.id);
    } catch(e) { errors.push({ type: 'profile', error: e.message }); }
    if (errors.length) console.warn('[ExploreLimits] Sync completed with errors:', errors);
    return { synced, errors, error: null };
  },
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const LEVELS_XP = [0, 300, 700, 1400, 2500, 4000, 6000];
function getLevelFromXP(xp) {
  let l = 0;
  for (let i = LEVELS_XP.length - 1; i >= 0; i--) {
    if (xp >= LEVELS_XP[i]) { l = i + 1; break; }
  }
  return l;
}

// ─── CONTENT MANAGEMENT API ──────────────────────────────────────────────────
// Библиотека, уведомления, контент-ревью
const ContentAPI = {

  // ── Библиотека ────────────────────────────────────────────
  async getBooks(filters = {}) {
    const sb = await getSB();
    if (!sb) return local._get('explorelimits_books_v1') || [];
    try {
      let q = sb.from('library_books').select('*').eq('status', 'published');
      if (filters.category) q = q.eq('category', filters.category);
      if (filters.subject) q = q.eq('subject', filters.subject);
      if (filters.roadmap_stage) q = q.eq('roadmap_stage', filters.roadmap_stage);
      if (filters.roadmap) q = q.not('roadmap_order', 'is', null).order('roadmap_order');
      else q = q.order('created_at', { ascending: false });
      const { data, error } = await q;
      if (error) throw error;
      local._set('explorelimits_books_v1', data);
      return data;
    } catch(e) {
      console.warn('[ExploreLimits] getBooks error:', e.message);
      return local._get('explorelimits_books_v1') || [];
    }
  },

  async addBook(bookData) {
    const sb = await getSB();
    if (!sb) { WriteQueue.push('insert', 'library_books', bookData); return null; }
    try {
      const user = local.getUser();
      bookData.added_by = user?.id;
      bookData.status = 'draft';
      const { data, error } = await sb.from('library_books').insert(bookData).select().single();
      if (error) throw error;
      return data;
    } catch(e) {
      console.warn('[ExploreLimits] addBook error:', e.message);
      WriteQueue.push('insert', 'library_books', bookData);
      return null;
    }
  },

  async updateBookProgress(bookId, updates) {
    const sb = await getSB();
    const user = local.getUser();
    if (!user?.id) return null;
    const payload = { user_id: user.id, book_id: bookId, ...updates };
    if (!sb) { WriteQueue.push('upsert', 'user_book_progress', payload); return null; }
    try {
      const { data, error } = await sb.from('user_book_progress')
        .upsert(payload, { onConflict: 'user_id,book_id' }).select().single();
      if (error) throw error;
      return data;
    } catch(e) {
      WriteQueue.push('upsert', 'user_book_progress', payload);
      return null;
    }
  },

  async getMyBookProgress() {
    const sb = await getSB();
    const user = local.getUser();
    if (!user?.id) return [];
    if (!sb) return local._get('explorelimits_book_progress_v1') || [];
    try {
      const { data, error } = await sb.from('user_book_progress')
        .select('*, library_books(title, author, cover_url, category)')
        .eq('user_id', user.id);
      if (error) throw error;
      local._set('explorelimits_book_progress_v1', data);
      return data;
    } catch(e) {
      return local._get('explorelimits_book_progress_v1') || [];
    }
  },

  // ── Уведомления ───────────────────────────────────────────
  async getNotifications(limit = 20) {
    const sb = await getSB();
    const user = local.getUser();
    if (!user?.id) return [];
    if (!sb) return local._get('explorelimits_notif_v1') || [];
    try {
      const { data, error } = await sb.from('user_notifications')
        .select('*').eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      local._set('explorelimits_notif_v1', data);
      return data;
    } catch(e) {
      return local._get('explorelimits_notif_v1') || [];
    }
  },

  async getUnreadCount() {
    const sb = await getSB();
    const user = local.getUser();
    if (!user?.id) return 0;
    if (!sb) {
      const cached = local._get('explorelimits_notif_v1') || [];
      return cached.filter(n => !n.read).length;
    }
    try {
      const { count, error } = await sb.from('user_notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id).eq('read', false);
      if (error) throw error;
      return count || 0;
    } catch(e) { return 0; }
  },

  async markNotificationRead(notifId) {
    const sb = await getSB();
    if (!sb) { WriteQueue.push('update', 'user_notifications', { id: notifId, read: true }); return; }
    try {
      await sb.from('user_notifications').update({ read: true }).eq('id', notifId);
    } catch(e) {
      WriteQueue.push('update', 'user_notifications', { id: notifId, read: true });
    }
  },

  async markAllNotificationsRead() {
    const sb = await getSB();
    const user = local.getUser();
    if (!user?.id || !sb) return;
    try {
      await sb.from('user_notifications').update({ read: true })
        .eq('user_id', user.id).eq('read', false);
    } catch(e) { console.warn('[ExploreLimits] markAllRead error:', e.message); }
  },

  // ── Контент-ревью ────────────────────────────────────────
  async submitForReview(contentType, contentId) {
    const sb = await getSB();
    const user = local.getUser();
    if (!sb || !user?.id) return null;
    try {
      // Обновляем статус контента
      const table = contentType === 'book' ? 'library_books'
                  : contentType === 'paper' ? 'olympiad_papers'
                  : 'problems';
      await sb.from(table).update({ status: 'review' }).eq('id', contentId);
      // Записываем в историю ревью
      await sb.from('content_reviews').insert({
        content_type: contentType, content_id: contentId,
        reviewer_id: user.id, action: 'submit'
      });
      return true;
    } catch(e) {
      console.warn('[ExploreLimits] submitForReview error:', e.message);
      return null;
    }
  },

  // ── Экспорт данных пользователя (GDPR) ───────────────────
  async exportUserData() {
    const sb = await getSB();
    const user = local.getUser();
    if (!sb || !user?.id) return null;
    const tables = [
      'profiles', 'topic_progress', 'problem_attempts',
      'srs_data', 'notes', 'user_notes', 'user_flashcards',
      'study_sessions', 'user_achievements', 'activity_log',
      'paper_attempts', 'part_attempts', 'student_drafts',
      'user_book_progress', 'user_notifications'
    ];
    const exported = { version: '1.0', exported_at: new Date().toISOString(), data: {} };
    for (const table of tables) {
      try {
        const col = table === 'profiles' ? 'id' : 'user_id';
        const { data } = await sb.from(table).select('*').eq(col, user.id);
        exported.data[table] = data || [];
      } catch(e) {
        exported.data[table] = { error: e.message };
      }
    }
    return exported;
  },
};

// ─── EXPORT ──────────────────────────────────────────────────────────────────
window.ExploreLimitsDB = DB;
window.ExploreLimitsLocal = local;
window.ELContentAPI = ContentAPI;

// Утилиты для других модулей — берут config из единого источника
window.ExploreLimitsConfig.getAuthHeaders = function() {
  const user = local.getUser();
  return {
    'apikey': SUPABASE_KEY,
    'Authorization': 'Bearer ' + (user?.accessToken || SUPABASE_KEY),
    'Content-Type': 'application/json',
    'Prefer': 'return=minimal',
  };
};

console.log(`%c[ExploreLimits] DB v3.0 — ${OFFLINE_MODE ? '📴 Offline' : '☁️ Supabase'} | Queue: ${WriteQueue.size} pending`, 'color:#C8FF47;font-family:monospace;font-weight:bold');
