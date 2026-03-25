/**
 * ExploreLimits Live Data Module — explorelimits-live.js
 * ═══════════════════════════════════════════════════════════════
 * Fetches real counts/stats from Supabase and updates every
 * placeholder number across the site.
 *
 * Include on any page AFTER explorelimits-db.js:
 *   <script src="explorelimits-live.js"></script>
 *
 * Exposes: window.ELLive  { stats, refresh(), updateEl(id,val) }
 */
(function(){
'use strict';

// Credentials из единого источника — explorelimits-db.js
const _lc = window.ExploreLimitsConfig || {};
const SB  = _lc.SUPABASE_URL || 'https://iplgyolprjffsmzlygpk.supabase.co';
const KEY = _lc.SUPABASE_KEY || '';
const HDR = { 'apikey': KEY, 'Authorization': 'Bearer ' + KEY };
const CACHE_KEY = 'explorelimits_live_stats_v1';
const CACHE_TTL = 5 * 60 * 1000; // 5 min

/* ── Stats object (fallbacks = realistic defaults until real data loads) ── */
const stats = {
  users:        0,
  activeToday:  0,
  totalSolved:  0,
  countries:    0,
  problems:     0,
  topicsDone:   0,
  forumPosts:   0,
  lastUpdated:  null,
};

/* ── Helpers ── */
function set(id, val) {
  document.querySelectorAll('[data-live="' + id + '"]').forEach(el => {
    const formatted = typeof val === 'number' ? val.toLocaleString() : val;
    if (el.dataset.liveFormat === 'compact') {
      el.textContent = val >= 1000 ? (val/1000).toFixed(1) + 'k' : formatted;
    } else {
      el.textContent = formatted;
    }
  });
}

function animCount(el, from, to, duration) {
  const start = performance.now();
  function step(ts) {
    const p = Math.min((ts - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(from + (to - from) * ease).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function setAll() {
  set('users',       stats.users);
  set('activeToday', stats.activeToday);
  set('totalSolved', stats.totalSolved);
  set('countries',   stats.countries);
  set('problems',    stats.problems);
  set('forumPosts',  stats.forumPosts);

  // Animated counters (data-live-anim attribute)
  document.querySelectorAll('[data-live-anim]').forEach(el => {
    const key = el.dataset.liveAnim;
    const val = stats[key];
    if (val == null) return;
    const prev = parseInt(el.textContent.replace(/,/g,'')) || 0;
    animCount(el, prev, val, 1200);
  });
}

/* ── Fetch from Supabase ── */
async function fetchCount(table, filter) {
  try {
    const url = `${SB}/rest/v1/${table}?${filter||''}&select=id`;
    const r = await fetch(url, {
      headers: { ...HDR, 'Prefer': 'count=exact', 'Range': '0-0' }
    });
    const ct = r.headers.get('Content-Range');
    return ct ? parseInt(ct.split('/')[1]) : 0;
  } catch(e) { return 0; }
}

async function fetchStats() {
  // Try cache first
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached && (Date.now() - cached.ts) < CACHE_TTL) {
      Object.assign(stats, cached.data);
      setAll();
    }
  } catch(e) {}

  // Fetch in parallel
  const [users, solved, problems, posts] = await Promise.all([
    fetchCount('profiles'),
    fetchCount('problem_attempts'),
    fetchCount('problems', 'status=eq.published'),
    fetchCount('forum_posts'),
  ]);

  if (users > 0)   stats.users       = users;
  if (solved > 0)  stats.totalSolved = solved;
  // problems table may not exist yet — fall back to static count
  stats.problems   = problems > 0 ? problems : 248;
  stats.forumPosts = posts;

  // Active today — count profiles with updated_at today
  const today = new Date().toISOString().split('T')[0];
  const activeCount = await fetchCount('profiles', `updated_at=gte.${today}T00:00:00`);
  if (activeCount > 0) stats.activeToday = activeCount;

  // Countries — rough count from distinct country values
  try {
    const r = await fetch(`${SB}/rest/v1/profiles?select=country`, { headers: HDR });
    if (r.ok) {
      const rows = await r.json();
      const uniq = new Set(rows.map(x => x.country).filter(Boolean));
      stats.countries = uniq.size || 0;
    }
  } catch(e) {}

  stats.lastUpdated = new Date().toISOString();

  // Cache
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: { ...stats } }));
  } catch(e) {}

  setAll();
}

/* ── Leaderboard: real data ── */
async function fetchLeaderboard(metric, limit) {
  metric = metric || 'xp';
  limit  = limit  || 100;
  // Map metric to actual Supabase column
  const colMap = { xp:'xp', solved:'xp', streak:'streak', accuracy:'xp', topics:'xp' };
  const orderCol = colMap[metric] || 'xp';
  const select = 'id,fname,lname,username,school,city,country,xp,streak,level,avatar_gradient,role,profile_public';
  try {
    const r = await fetch(
      `${SB}/rest/v1/profiles?select=${select}&${orderCol}=not.is.null&order=${orderCol}.desc.nullslast&limit=${limit}`,
      { headers: HDR }
    );
    if (!r.ok) return null;
    const rows = await r.json();
    // Filter: only public profiles (profile_public != false)
    return rows.filter(r => r.profile_public !== false);
  } catch(e) { return null; }
}

/* ── FETCH MY RANK ── */
async function fetchMyRank(userId, xp) {
  if (!userId || xp == null) return null;
  try {
    const r = await fetch(
      `${SB}/rest/v1/profiles?xp=gt.${xp}&select=id`,
      { headers: { ...HDR, 'Prefer': 'count=exact', 'Range': '0-0' } }
    );
    const ct = r.headers.get('Content-Range');
    return ct ? (parseInt(ct.split('/')[1]) || 0) + 1 : null;
  } catch(e) { return null; }
}

/* ── Forum posts: real data ── */
async function fetchForumPosts(limit) {
  limit = limit || 20;
  try {
    const r = await fetch(
      `${SB}/rest/v1/forum_posts?select=*&order=created_at.desc&limit=${limit}`,
      { headers: HDR }
    );
    if (!r.ok) return null;
    return await r.json();
  } catch(e) { return null; }
}

/* ── Problems: real data ── */
async function fetchProblems(filter) {
  const q = filter ? '&' + filter : '';
  try {
    const r = await fetch(
      `${SB}/rest/v1/problems?select=*&status=eq.published${q}&order=created_at.desc&limit=100`,
      { headers: HDR }
    );
    if (!r.ok) return null;
    return await r.json();
  } catch(e) { return null; }
}

/* ── User's real problem attempts ── */
async function fetchUserAttempts(userId) {
  if (!userId) return null;
  try {
    const r = await fetch(
      `${SB}/rest/v1/problem_attempts?user_id=eq.${userId}&select=*&order=solved_at.desc`,
      { headers: HDR }
    );
    if (!r.ok) return null;
    return await r.json();
  } catch(e) { return null; }
}

/* ── Public profile fetch ── */
async function fetchPublicProfile(usernameOrId) {
  const isUUID = /^[0-9a-f-]{36}$/.test(usernameOrId);
  const filter = isUUID ? `id=eq.${usernameOrId}` : `username=eq.${encodeURIComponent(usernameOrId)}`;
  try {
    const r = await fetch(
      `${SB}/rest/v1/profiles?${filter}&select=id,fname,lname,username,school,city,country,bio,xp,streak,level,avatar_gradient,avatar_url,oly,oly_results,telegram,github,vk,website,grade,role,created_at`,
      { headers: HDR }
    );
    if (!r.ok) return null;
    const rows = await r.json();
    return rows[0] || null;
  } catch(e) { return null; }
}

/* ── Token refresh ── */
async function refreshToken() {
  try {
    const u = JSON.parse(localStorage.getItem('explorelimits_user_v1') || 'null');
    if (!u?.refreshToken) return;
    const r = await fetch(`${SB}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { 'apikey': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: u.refreshToken })
    });
    if (!r.ok) return;
    const d = await r.json();
    if (d.access_token) {
      u.accessToken  = d.access_token;
      u.refreshToken = d.refresh_token;
      localStorage.setItem('explorelimits_user_v1', JSON.stringify(u));
    }
  } catch(e) {}
}

/* ── Session check on page load ── */
async function checkSession() {
  const u = JSON.parse(localStorage.getItem('explorelimits_user_v1') || 'null');
  if (!u?.loggedIn || !u?.accessToken) return;
  // Refresh token if close to expiry (crude check: just refresh once per hour)
  const lastRefresh = parseInt(localStorage.getItem('explorelimits_last_token_refresh') || '0');
  if (Date.now() - lastRefresh > 55 * 60 * 1000) {
    await refreshToken();
    localStorage.setItem('explorelimits_last_token_refresh', Date.now().toString());
  }
}

/* ── Init ── */
document.addEventListener('DOMContentLoaded', function() {
  checkSession();
  fetchStats();
  // Re-fetch every 5 minutes if tab stays open
  setInterval(fetchStats, 5 * 60 * 1000);
});


/* ── REALTIME SUBSCRIPTIONS (Supabase Websocket) ── */
let realtimeChannel = null;
let retryCount = 0;
const MAX_RETRY = 5;

function connectRealtime(){
  // Supabase Realtime requires the JS client — skip if not loaded
  if (!window.supabase || realtimeChannel) return;
  try {
    const sb = window.supabase.createClient(SB, KEY);
    realtimeChannel = sb
      .channel('explorelimits-public')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'profiles' }, payload => {
        // New user joined
        if (stats.users) stats.users++;
        setAll();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'problem_attempts' }, payload => {
        if (stats.totalSolved) stats.totalSolved++;
        setAll();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'forum_posts' }, payload => {
        if (stats.forumPosts !== undefined) stats.forumPosts++;
        setAll();
        // If we're on forum page, trigger feed refresh
        if (typeof renderFeed === 'function') {
          setTimeout(() => {
            if (window.ELLive) ELLive.fetchForumPosts(1).then(posts => {
              if (posts && posts[0]) {
                const existing = window.posts || [];
                if (!existing.find(p => p.id === posts[0].id)) {
                  if (typeof showToast === 'function') showToast('💬','New post!',posts[0].title?.slice(0,60)||'',4000);
                }
              }
            });
          }, 500);
        }
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          retryCount = 0;
        } else if (status === 'CHANNEL_ERROR') {
          realtimeChannel = null;
          // Exponential backoff retry
          if (retryCount < MAX_RETRY) {
            const delay = Math.min(1000 * Math.pow(2, retryCount), 30000);
            retryCount++;
            setTimeout(connectRealtime, delay);
          }
        }
      });
  } catch(e) {}
}

/* ── RETRY LOGIC FOR fetchStats ── */
async function fetchWithRetry(url, opts, retries) {
  for (let i = 0; i <= (retries||2); i++) {
    try {
      const r = await fetch(url, opts);
      if (r.ok || r.status === 206) return r;
    } catch(e) {
      if (i === (retries||2)) throw e;
      await new Promise(res => setTimeout(res, 500 * Math.pow(2, i)));
    }
  }
}

// Try to connect realtime after Supabase JS loads
setTimeout(() => {
  if (window.supabase) connectRealtime();
  else {
    // Load Supabase JS client if not present
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
    s.onload = () => setTimeout(connectRealtime, 500);
    document.head.appendChild(s);
  }
}, 2000);


// fetchMyRank already defined above

window.ELLive = {
  stats,
  refresh: fetchStats,
  updateEl: set,
  fetchLeaderboard,
  fetchForumPosts,
  fetchProblems,
  fetchUserAttempts,
  fetchPublicProfile,
  fetchMyRank,
};

})();
