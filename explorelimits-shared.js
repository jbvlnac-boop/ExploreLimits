/**
 * ExploreLimits Shared Utils — explorelimits-shared.js
 * ═══════════════════════════════════════════════════════════════════
 * THE core issue: XP and streak are written to 3 different stores:
 *   explorelimits_user_v1  (auth/profile - what dashboard reads)
 *   explorelimits_probs_v2 (problems page state)
 *   explorelimits_v9       (map page state)
 * This module is the single source of truth that keeps them in sync.
 *
 * Include on every page FIRST (before other scripts):
 *   <script src="explorelimits-shared.js"></script>
 */
(function(){
'use strict';

const KEYS = {
  user:  'explorelimits_user_v1',
  probs: 'explorelimits_probs_v2',
  map:   'explorelimits_v9',
};

// Credentials берём из explorelimits-db.js (единый источник)
const _cfg = window.ExploreLimitsConfig || {};
const SB  = _cfg.SUPABASE_URL || 'https://iplgyolprjffsmzlygpk.supabase.co';
const KEY = _cfg.SUPABASE_KEY || '';
function _getHDR() {
  if (_cfg.getAuthHeaders) return _cfg.getAuthHeaders();
  return { 'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
}
const HDR = { 'apikey': KEY, 'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };

/* ── Helpers ── */
function get(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch(e) { return null; } }
function set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch(e) {} }
function patchSB(table, filter, payload) {
  if (!get(KEYS.user)?.id) return;
  fetch(`${SB}/rest/v1/${table}?${filter}`, { method:'PATCH', headers: { ...HDR, 'Authorization': 'Bearer ' + (get(KEYS.user)?.accessToken || KEY) }, body: JSON.stringify(payload) }).catch(()=>{});
}

/* ═══════════════════════════════════════════════════════════════
   XP SYSTEM — writes to all 3 stores simultaneously
═══════════════════════════════════════════════════════════════ */
const LEVELS = [
  {xp:0,     n:'Apprentice'},
  {xp:300,   n:'Student'},
  {xp:700,   n:'Practitioner'},
  {xp:1400,  n:'Analyst'},
  {xp:2500,  n:'Expert'},
  {xp:4000,  n:'Master'},
  {xp:6000,  n:'IChO Contender'},
];
function getLvl(xp) { let l=0; for(let i=LEVELS.length-1;i>=0;i--){if(xp>=LEVELS[i].xp){l=i;break}} return l; }
function getLvlName(xp) { return LEVELS[getLvl(xp)].n; }

function getXP() {
  const user  = get(KEYS.user);
  const probs = get(KEYS.probs);
  // Take max across sources (problems page XP is ground truth if higher)
  const userXP  = user?.xp  || 0;
  const probsXP = probs?.xp || 0;
  return Math.max(userXP, probsXP);
}

function addXP(amount, source) {
  const oldXP = getXP();
  const newXP = oldXP + Math.round(amount);
  const oldLvl = getLvl(oldXP);
  const newLvl = getLvl(newXP);

  // Write to user store
  const user = get(KEYS.user) || {};
  user.xp = newXP;
  user.level = newLvl + 1;
  set(KEYS.user, user);

  // Write to probs store
  const probs = get(KEYS.probs) || {};
  probs.xp = newXP;
  set(KEYS.probs, probs);

  // Supabase async
  if (user.id) {
    patchSB('profiles', `id=eq.${user.id}`, { xp: newXP, level: newLvl + 1 });
  }

  // Показать XP gain popup если DOM доступен
  try {
    if (typeof document !== 'undefined' && source !== 'silent') {
      const popup = document.createElement('div');
      popup.className = 'xp-popup';
      popup.textContent = '+' + Math.round(amount) + ' XP';
      popup.style.cssText = `
        left: ${Math.random() * 40 + 30}%;
        top: ${Math.random() * 20 + 60}%;
      `;
      document.body.appendChild(popup);
      popup.addEventListener('animationend', () => popup.remove());
    }
  } catch(e) {}

  // Dispatch XP update event so nav updates live
  try {
    document.dispatchEvent(new CustomEvent('explorelimits:xp_updated', { detail: { xp: newXP, level: newLvl+1 } }));
    broadcastChange('xp_update', { xp: newXP });
  } catch(e) {}

  // Level up toast
  if (newLvl > oldLvl) {
    ELShared.toast('⬆️', `Level up! ${LEVELS[newLvl].n}`, `You reached level ${newLvl + 1}`, 5000);
  }

  // Refresh any XP displays on current page
  document.querySelectorAll('[data-xp-display]').forEach(el => { el.textContent = newXP.toLocaleString(); });
  document.querySelectorAll('[data-level-display]').forEach(el => { el.textContent = getLvlName(newXP); });

  return { newXP, oldLvl, newLvl };
}

/* ═══════════════════════════════════════════════════════════════
   STREAK SYSTEM — unified across all pages
═══════════════════════════════════════════════════════════════ */
function getStreak() {
  const user = get(KEYS.user);
  const probs = get(KEYS.probs);
  return Math.max(user?.streak || 0, probs?.streak || 0);
}

function updateStreak() {
  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

  // Check user store
  const user = get(KEYS.user) || {};
  const lastDay = user.lastStudyDay || user.lastDay || null;
  let streak = user.streak || 0;

  if (lastDay === today) {
    // Already updated today
  } else if (lastDay === yesterday) {
    streak++;
  } else {
    streak = 1;
  }
  const best = Math.max(streak, user.bestStreak || 0);
  user.streak = streak; user.bestStreak = best; user.lastStudyDay = today;
  set(KEYS.user, user);

  // Sync to probs store
  const probs = get(KEYS.probs) || {};
  probs.streak = streak; probs.lastDay = today;
  // Activity log
  probs.activity = probs.activity || {};
  probs.activity[today] = (probs.activity[today] || 0) + 1;
  set(KEYS.probs, probs);

  // Supabase
  if (user.id) {
    patchSB('profiles', `id=eq.${user.id}`, { streak, best_streak: best, last_study_day: today });
  }

  document.querySelectorAll('[data-streak-display]').forEach(el => { el.textContent = streak; });
  return streak;
}

/* ═══════════════════════════════════════════════════════════════
   PROBLEM SOLVE — unified record keeping
═══════════════════════════════════════════════════════════════ */
function recordSolve(probId, data) {
  // data: { score, time, hints, title }
  const probs = get(KEYS.probs) || { solved:{}, failed:{}, activity:{}, xp:0, streak:0 };
  const today = new Date().toISOString().split('T')[0];
  probs.solved = probs.solved || {};
  probs.solved[probId] = { score: data.score, time: data.time, penalty: data.hints*5, date: new Date().toISOString() };
  if (probs.failed) delete probs.failed[probId];
  probs.activity = probs.activity || {};
  probs.activity[today] = (probs.activity[today] || 0) + 1;
  set(KEYS.probs, probs);

  // Update user solved count display
  const solvedCount = Object.keys(probs.solved).length;
  document.querySelectorAll('[data-solved-display]').forEach(el => { el.textContent = solvedCount; });

  // Supabase async
  const user = get(KEYS.user);
  if (user?.id) {
    fetch(`${SB}/rest/v1/problem_attempts`, {
      method: 'POST',
      headers: { ...HDR, 'Authorization': 'Bearer ' + (user.accessToken || KEY) },
      body: JSON.stringify({ user_id: user.id, problem_id: probId, score: data.score, time_sec: data.time, hints_used: data.hints || 0, solved_at: new Date().toISOString() })
    }).catch(()=>{});
    fetch(`${SB}/rest/v1/activity_log?user_id=eq.${user.id}&activity_date=eq.${today}`, {
      method: 'POST', headers: { ...HDR, 'Prefer': 'resolution=merge-duplicates', 'Authorization': 'Bearer ' + (user.accessToken || KEY) },
      body: JSON.stringify({ user_id: user.id, activity_date: today, count: 1 })
    }).catch(()=>{});
  }
  return solvedCount;
}

/* ═══════════════════════════════════════════════════════════════
   MAP TOPIC DONE — sync to user profile
═══════════════════════════════════════════════════════════════ */
function recordTopicDone(topicId, score) {
  const map = get(KEYS.map) || { ns:{} };
  map.ns = map.ns || {};
  map.ns[topicId] = 'done';
  set(KEYS.map, map);

  // XP for completing a topic
  const xpGain = 120;
  addXP(xpGain, 'topic');
  updateStreak();

  // Supabase
  const user = get(KEYS.user);
  if (user?.id) {
    fetch(`${SB}/rest/v1/topic_progress`, {
      method: 'POST',
      headers: { ...HDR, 'Prefer': 'resolution=merge-duplicates', 'Authorization': 'Bearer ' + (user.accessToken || KEY) },
      body: JSON.stringify({ user_id: user.id, topic_id: topicId, status: 'done', score: score || 100, completed_at: new Date().toISOString() })
    }).catch(()=>{});
  }
  return xpGain;
}

/* ═══════════════════════════════════════════════════════════════
   TOAST SYSTEM — unified, works on all pages
═══════════════════════════════════════════════════════════════ */
const TOAST_STYLES = `
.op-toast-tray{position:fixed;top:64px;right:16px;z-index:99999;display:flex;flex-direction:column;gap:6px;pointer-events:none;max-width:320px}
.op-toast{display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(13,11,19,.96);backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.1);border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.7);pointer-events:auto;animation:opToastIn .28s cubic-bezier(.16,1,.3,1);transform-origin:right top}
.op-toast.xp{border-color:rgba(200,255,71,.35);background:rgba(13,19,4,.96)}
.op-toast.error{border-color:rgba(238,104,104,.3)}
.op-toast.info{border-color:rgba(94,180,244,.25)}
.op-toast.out{animation:opToastOut .24s ease forwards}
.op-t-ico{font-size:16px;flex-shrink:0;line-height:1}
.op-t-body{flex:1;min-width:0}
.op-t-title{font-family:var(--fu,'Syne',sans-serif);font-size:12px;font-weight:700;color:#EDE8DC;margin-bottom:1px;line-height:1.3}
.op-t-msg{font-family:var(--fm,'DM Mono',monospace);font-size:9.5px;color:#8A8478;line-height:1.4}
.op-t-close{font-size:10px;color:#504A44;cursor:pointer;padding:2px 4px;border-radius:4px;transition:color .12s;flex-shrink:0}
.op-t-close:hover{color:#EDE8DC}
@keyframes opToastIn{from{opacity:0;transform:translateX(16px) scale(.95)}to{opacity:1;transform:translateX(0) scale(1)}}
@keyframes opToastOut{from{opacity:1;transform:translateX(0) scale(1)}to{opacity:0;transform:translateX(10px) scale(.95)}}
@media(max-width:640px){.op-toast-tray{top:auto;bottom:max(70px,env(safe-area-inset-bottom,0px)+70px);right:12px;left:12px;max-width:none}}
`;
function injectToastStyles() {
  if (document.getElementById('op-toast-styles')) return;
  const st = document.createElement('style');
  st.id = 'op-toast-styles';
  st.textContent = TOAST_STYLES;
  document.head.appendChild(st);
}
function getToastTray() {
  let tray = document.getElementById('op-toast-tray');
  if (!tray) {
    tray = document.createElement('div');
    tray.id = 'op-toast-tray';
    tray.className = 'op-toast-tray';
    document.body.appendChild(tray);
  }
  return tray;
}
function toast(icon, title, msg, ms, cls) {
  injectToastStyles();
  const tray = getToastTray();
  const el = document.createElement('div');
  el.className = 'op-toast' + (cls ? ' ' + cls : '');
  el.innerHTML = `<span class="op-t-ico">${icon}</span><div class="op-t-body"><div class="op-t-title">${title}</div>${msg ? `<div class="op-t-msg">${msg}</div>` : ''}</div><span class="op-t-close" onclick="this.parentNode.classList.add('out');setTimeout(()=>this.parentNode.remove(),260)">✕</span>`;
  tray.appendChild(el);
  if (tray.children.length > 4) tray.children[0].remove();
  const dismiss = ms || 3500;
  const t = setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }, dismiss);
  el.addEventListener('click', (e) => { if (e.target.className !== 'op-t-close') { clearTimeout(t); el.classList.add('out'); setTimeout(() => el.remove(), 260); } });
  return el;
}

/* ═══════════════════════════════════════════════════════════════
   PAGE TRANSITIONS
═══════════════════════════════════════════════════════════════ */
const TRANSITION_CSS = `
.op-page-transition{position:fixed;inset:0;z-index:99990;background:rgba(6,5,9,1);pointer-events:none;opacity:0;transition:opacity .18s ease}
.op-page-transition.in{opacity:1}
`;
function navigate(url, delay) {
  if (!document.getElementById('op-trans-styles')) {
    const st = document.createElement('style'); st.id = 'op-trans-styles'; st.textContent = TRANSITION_CSS; document.head.appendChild(st);
  }
  let ov = document.getElementById('op-page-overlay');
  if (!ov) { ov = document.createElement('div'); ov.id = 'op-page-overlay'; ov.className = 'op-page-transition'; document.body.appendChild(ov); }
  ov.classList.add('in');
  setTimeout(() => { window.location.href = url; }, delay || 160);
}
// Fade-in on page load
document.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('op-trans-styles')) {
    const st = document.createElement('style'); st.id = 'op-trans-styles'; st.textContent = TRANSITION_CSS; document.head.appendChild(st);
  }
  document.body.style.opacity = '0';
  document.body.style.transition = 'opacity .22s ease';
  requestAnimationFrame(() => { requestAnimationFrame(() => { document.body.style.opacity = '1'; }); });
});

/* ═══════════════════════════════════════════════════════════════
   SESSION CHECK — refresh token, stay logged in
═══════════════════════════════════════════════════════════════ */
async function checkSession() {
  const user = get(KEYS.user);
  if (!user?.loggedIn || !user?.refreshToken) return;
  const lastRefresh = parseInt(localStorage.getItem('op_last_refresh') || '0');
  if (Date.now() - lastRefresh < 50 * 60 * 1000) return; // < 50 min, skip
  try {
    const r = await fetch(`${SB}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { 'apikey': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: user.refreshToken })
    });
    if (!r.ok) return;
    const d = await r.json();
    if (d.access_token) {
      user.accessToken  = d.access_token;
      user.refreshToken = d.refresh_token;
      set(KEYS.user, user);
      localStorage.setItem('op_last_refresh', Date.now().toString());
    }
  } catch(e) { /* offline — stay logged in with cached data */ }
}

/* ═══════════════════════════════════════════════════════════════
   LOADING SKELETON
═══════════════════════════════════════════════════════════════ */
const SKELETON_CSS = `
.op-skel{background:linear-gradient(90deg,rgba(255,255,255,.04) 25%,rgba(255,255,255,.08) 50%,rgba(255,255,255,.04) 75%);background-size:200% 100%;animation:opSkelShim 1.4s ease-in-out infinite;border-radius:6px}
@keyframes opSkelShim{0%{background-position:200% 0}100%{background-position:-200% 0}}
.op-skel-text{height:12px;margin-bottom:6px;border-radius:4px}
.op-skel-title{height:20px;margin-bottom:8px;border-radius:5px;width:60%}
.op-skel-card{border-radius:12px;height:80px;margin-bottom:10px}
`;
function injectSkeletonStyles() {
  if (document.getElementById('op-skel-styles')) return;
  const st = document.createElement('style'); st.id = 'op-skel-styles'; st.textContent = SKELETON_CSS; document.head.appendChild(st);
}
function skeleton(type) {
  injectSkeletonStyles();
  const cls = { text: 'op-skel op-skel-text', title: 'op-skel op-skel-title', card: 'op-skel op-skel-card' }[type] || 'op-skel op-skel-card';
  return `<div class="${cls}"></div>`;
}

/* ═══════════════════════════════════════════════════════════════
   EMPTY STATE
═══════════════════════════════════════════════════════════════ */
function emptyState(icon, title, subtitle, cta) {
  return `<div style="text-align:center;padding:48px 24px;display:flex;flex-direction:column;align-items:center;gap:10px">
    <div style="font-size:36px;opacity:.25">${icon}</div>
    <div style="font-family:var(--fd,'Cormorant Garamond',serif);font-size:20px;font-weight:600;font-style:italic;color:var(--t2,#8A8478)">${title}</div>
    ${subtitle ? `<div style="font-family:var(--fb,'Lora',serif);font-size:13px;color:var(--t3,#504A44);max-width:300px;line-height:1.6">${subtitle}</div>` : ''}
    ${cta ? `<a href="${cta.href}" style="margin-top:6px;padding:9px 20px;background:var(--lime,#C8FF47);color:#060509;border:none;border-radius:9px;font-family:var(--fu,'Syne',sans-serif);font-size:13px;font-weight:700;text-decoration:none;display:inline-block;transition:all .15s" onmouseover="this.style.background='#dcff50'" onmouseout="this.style.background='var(--lime,#C8FF47)'">${cta.label}</a>` : ''}
  </div>`;
}

/* ═══════════════════════════════════════════════════════════════
   INIT
═══════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  checkSession();
  injectToastStyles();
  injectSkeletonStyles();
});

window.ELShared = {
  // XP
  addXP, getXP, getLvl, getLvlName, LEVELS,
  // Streak
  updateStreak, getStreak,
  // Records
  recordSolve, recordTopicDone,
  // Toast
  toast,
  // Navigation
  navigate,
  // UI
  skeleton, emptyState,
  // Utils
  get, set, KEYS,
};

// Expose common toast shortcut used across pages
window.showToast = function(icon, title, msg, ms, cls) {
  return toast(icon, title, msg, ms, cls);
};

})();

/* ═══════════════════════════════════════════════════════════════
   BROADCAST CHANNEL — sync across tabs
═══════════════════════════════════════════════════════════════ */
const BC_CHAN = 'explorelimits_sync_v1';
let _bc = null;
try {
  _bc = new BroadcastChannel(BC_CHAN);
  _bc.onmessage = (ev) => {
    const { type, payload } = ev.data || {};
    if (type === 'xp_update') {
      const user = get(KEYS.user) || {};
      if (payload.xp > (user.xp || 0)) {
        user.xp = payload.xp;
        set(KEYS.user, user);
        // Update nav XP display if on screen
        const el = document.getElementById('nav-xp');
        if (el) el.textContent = payload.xp.toLocaleString();
      }
    }
    if (type === 'streak_update') {
      const el = document.getElementById('nav-streak');
      if (el) el.textContent = payload.streak;
      const el2 = document.getElementById('qs-streak-n');
      if (el2) el2.textContent = payload.streak;
    }
  };
} catch(e) {}

function broadcastChange(type, payload) {
  try { if (_bc) _bc.postMessage({ type, payload }); } catch(e) {}
}

/* ═══════════════════════════════════════════════════════════════
   LEADERBOARD POSITION
═══════════════════════════════════════════════════════════════ */
async function getLeaderboardPosition() {
  const user = get(KEYS.user);
  if (!user?.id || !user?.xp) return null;
  try {
    const r = await fetch(
      `${SB}/rest/v1/profiles?xp=gt.${user.xp}&select=id`,
      { headers: { ...HDR, 'Prefer': 'count=exact', 'Range': '0-0' } }
    );
    const ct = r.headers.get('Content-Range');
    const higher = ct ? parseInt(ct.split('/')[1]) : 0;
    return higher + 1;
  } catch(e) { return null; }
}

/* ═══════════════════════════════════════════════════════════════
   TOKEN REFRESH GUARD — call before any Supabase write
═══════════════════════════════════════════════════════════════ */
async function ensureFreshToken() {
  const user = get(KEYS.user);
  if (!user?.refreshToken) return user?.accessToken || KEY;
  // Refresh if token hasn't been refreshed in 50 minutes
  const lastRefresh = parseInt(localStorage.getItem('explorelimits_last_token_refresh') || '0');
  if (Date.now() - lastRefresh < 50 * 60 * 1000) return user.accessToken || KEY;
  try {
    const r = await fetch(`${SB}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { 'apikey': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: user.refreshToken })
    });
    if (r.ok) {
      const d = await r.json();
      if (d.access_token) {
        user.accessToken = d.access_token;
        user.refreshToken = d.refresh_token;
        set(KEYS.user, user);
        localStorage.setItem('explorelimits_last_token_refresh', Date.now().toString());
        return d.access_token;
      }
    }
  } catch(e) {}
  return user.accessToken || KEY;
}

/* ═══════════════════════════════════════════════════════════════
   FETCH RECENT ACTIVITY (for dashboard feed)
═══════════════════════════════════════════════════════════════ */
async function fetchRecentActivity(userId, limit) {
  limit = limit || 10;
  if (!userId) return [];
  try {
    const r = await fetch(
      `${SB}/rest/v1/problem_attempts?user_id=eq.${userId}&select=*&order=solved_at.desc&limit=${limit}`,
      { headers: HDR }
    );
    if (!r.ok) return [];
    return await r.json();
  } catch(e) { return []; }
}

/* ═══════════════════════════════════════════════════════════════
   GRACEFUL LOGOUT — preserve data backup
═══════════════════════════════════════════════════════════════ */
function logout() {
  const user = get(KEYS.user);
  // Keep a backup with loggedIn=false (not deleted)
  if (user) {
    user.loggedIn = false;
    user.accessToken = null;
    user.refreshToken = null;
    set(KEYS.user, user);
  }
  // Clean session-specific state but keep progress backup
  localStorage.removeItem('explorelimits_last_token_refresh');
  window.location.href = 'explorelimits-auth.html';
}

// Extend exports

/* ═══════════════════════════════════════════════════════════════
   FULL SYNC — upload complete progress snapshot
═══════════════════════════════════════════════════════════════ */
async function syncAllToCloud() {
  const user = get(KEYS.user);
  if (!user?.id) return { success: false, reason: 'not_logged_in' };

  const token = await ensureFreshToken();
  const probs = get(KEYS.probs) || {};
  const map   = get(KEYS.map)   || {};

  // 1. Update profile stats
  const profilePayload = {
    xp:    user.xp    || 0,
    streak: user.streak || 0,
    level:  user.level  || 1,
    best_streak: user.bestStreak || user.streak || 0,
    last_study_day: new Date().toISOString().split('T')[0],
  };

  let synced = 0;
  try {
    await fetch(`${SB}/rest/v1/profiles?id=eq.${user.id}`, {
      method: 'PATCH',
      headers: { ...HDR, 'Authorization': 'Bearer ' + token, 'Prefer': 'return=minimal' },
      body: JSON.stringify(profilePayload)
    });
    synced++;
  } catch(e) {}

  // 2. Sync topic progress
  const ns = map.ns || {};
  for (const [topicId, status] of Object.entries(ns)) {
    if (status !== 'done' && status !== 'active') continue;
    try {
      await fetch(`${SB}/rest/v1/topic_progress`, {
        method: 'POST',
        headers: { ...HDR, 'Authorization': 'Bearer ' + token, 'Prefer': 'resolution=merge-duplicates' },
        body: JSON.stringify({
          user_id: user.id,
          topic_id: parseInt(topicId),
          status,
          score: status === 'done' ? 100 : 0,
          completed_at: status === 'done' ? new Date().toISOString() : null
        })
      });
      synced++;
    } catch(e) {}
  }

  // 3. Sync solved problems
  for (const [probId, data] of Object.entries(probs.solved || {})) {
    try {
      await fetch(`${SB}/rest/v1/problem_attempts`, {
        method: 'POST',
        headers: { ...HDR, 'Authorization': 'Bearer ' + token, 'Prefer': 'return=minimal' },
        body: JSON.stringify({
          user_id: user.id,
          problem_id: probId,
          score: data.score || 0,
          time_sec: data.time || 0,
          hints_used: data.penalty ? Math.round(data.penalty / 5) : 0,
          solved_at: data.date || new Date().toISOString()
        })
      });
      synced++;
    } catch(e) {} // ignore duplicates
  }

  return { success: true, synced };
}


const _prevExports = window.ELShared || {};
window.ELShared = {
  ..._prevExports,
  broadcastChange,
  getLeaderboardPosition,
  ensureFreshToken,
  fetchRecentActivity,
  logout,
};


/* ═══════════════════════════════════════════════════════════════
   RATE LIMITING & DEBOUNCING for Supabase writes
═══════════════════════════════════════════════════════════════ */
function debounce(fn, delay) {
  let timer;
  return function(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

// Debounced profile PATCH — max 1 write per 300ms
const debouncedPatchProfile = debounce(async function(userId, payload, token) {
  try {
    await fetch(`${SB}/rest/v1/profiles?id=eq.${userId}`, {
      method: 'PATCH',
      headers: {
        ...HDR,
        'Authorization': 'Bearer ' + (token || KEY),
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify(payload)
    });
  } catch(e) {}
}, 300);

// Queue multiple field updates and batch them
const _patchQueue = {};
let _patchTimer = null;
function queueProfilePatch(fields) {
  Object.assign(_patchQueue, fields);
  clearTimeout(_patchTimer);
  _patchTimer = setTimeout(async () => {
    const user = get(KEYS.user);
    if (!user?.id) return;
    const token = await ensureFreshToken();
    await debouncedPatchProfile(user.id, { ..._patchQueue }, token);
    Object.keys(_patchQueue).forEach(k => delete _patchQueue[k]);
  }, 300);
}

window.ELShared = {
  ...window.ELShared,
  debounce,
  queueProfilePatch,
  syncAllToCloud,
};

/* ═══════════════════════════════════════════════════════════════
   SCROLL REVEAL — плавное появление элементов при скролле
═══════════════════════════════════════════════════════════════ */
(function initScrollReveal() {
  if (typeof IntersectionObserver === 'undefined') return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

  function observe() {
    document.querySelectorAll('.reveal').forEach(el => {
      if (!el.classList.contains('visible')) {
        observer.observe(el);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observe);
  } else {
    observe();
  }

  // Повторно подписываемся при динамическом добавлении контента
  try {
    new MutationObserver(() => observe()).observe(document.body, { childList: true, subtree: true });
  } catch(e) {}
})();

/* ═══════════════════════════════════════════════════════════════
   CARD MOUSE TRACKING — подсветка карточки за курсором
═══════════════════════════════════════════════════════════════ */
(function initCardTracking() {
  document.addEventListener('mousemove', (e) => {
    const cards = document.querySelectorAll('.card-interactive');
    cards.forEach(card => {
      const rect = card.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width * 100).toFixed(1);
      const y = ((e.clientY - rect.top) / rect.height * 100).toFixed(1);
      card.style.setProperty('--mouse-x', x + '%');
      card.style.setProperty('--mouse-y', y + '%');
    });
  });
})();

/* ═══════════════════════════════════════════════════════════════
   SMOOTH COUNTER — анимация числовых значений
═══════════════════════════════════════════════════════════════ */
function animateCounter(el, target, duration) {
  duration = duration || 1200;
  const start = parseInt(el.textContent) || 0;
  const diff = target - start;
  if (diff === 0) return;
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    // Ease-out quad
    const eased = 1 - (1 - progress) * (1 - progress);
    el.textContent = Math.round(start + diff * eased).toLocaleString();
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

window.ELShared = {
  ...window.ELShared,
  animateCounter,
};
