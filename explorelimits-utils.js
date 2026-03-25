/**
 * ExploreLimits — Shared Utilities
 * Include in every page: <script src="explorelimits-utils.js"></script>
 * Provides: auth guard, XP system, streak tracking, toast, cursor, SRS helpers
 */

/* ── CONSTANTS ── */
const LS_AUTH   = 'explorelimits_user_v1';
const LS_MAP    = 'explorelimits_v9';
const LS_PROBS  = 'explorelimits_probs_v2';
const LS_TASKS  = 'explorelimits_tasks_v1';
const LS_NB     = 'explorelimits_notebook_v1';
const LS_FC     = 'explorelimits_flashcards_v1';

/* ── XP LEVELS ── */
const XP_LEVELS = [
  {xp:0,    name:'Apprentice',     emoji:'🧪'},
  {xp:300,  name:'Student',        emoji:'📐'},
  {xp:700,  name:'Practitioner',   emoji:'⚗️'},
  {xp:1400, name:'Analyst',        emoji:'🔬'},
  {xp:2500, name:'Expert',         emoji:'⭐'},
  {xp:4000, name:'Master',         emoji:'🏆'},
  {xp:6000, name:'IChO Contender', emoji:'🌍'},
];

/* ── USER HELPERS ── */
function opGetUser() {
  try { return JSON.parse(localStorage.getItem(LS_AUTH) || 'null'); }
  catch(e) { return null; }
}

function opSaveUser(u) {
  try { localStorage.setItem(LS_AUTH, JSON.stringify(u)); }
  catch(e) { console.error('opSaveUser failed:', e); }
}

function opLogout() {
  localStorage.removeItem(LS_AUTH);
  window.location.href = 'explorelimits-auth.html';
}

function opRequireAuth(minRole = 'student') {
  const u = opGetUser();
  if (!u?.loggedIn) {
    window.location.href = 'explorelimits-auth.html?redirect=' + encodeURIComponent(location.href);
    return null;
  }
  const ROLES = {student:0,contributor:1,moderator:2,teacher:3,admin:99};
  const userLevel = ROLES[u.role || 'student'] ?? 0;
  const reqLevel  = ROLES[minRole] ?? 0;
  if (userLevel < reqLevel) {
    window.location.href = 'explorelimits-home.html?error=forbidden';
    return null;
  }
  return u;
}

/* ── INITIAL USER STRUCTURE ── */
function opCreateUser(fields = {}) {
  return {
    id: fields.id || 'u_' + Date.now(),
    fname: fields.fname || '',
    lname: fields.lname || '',
    email: fields.email || '',
    username: fields.username || '',
    school: fields.school || '',
    city: fields.city || '',
    country: fields.country || 'KZ',
    grade: fields.grade || '',
    oly: fields.oly || 'vsosh',
    targetDate: fields.targetDate || (() => {
      const d = new Date(); d.setMonth(d.getMonth() + 6);
      return d.toISOString().split('T')[0];
    })(),
    role: fields.role || 'student',
    loggedIn: true,
    xp: fields.xp || 0,
    streak: fields.streak || 0,
    bestStreak: fields.bestStreak || 0,
    lastActiveDate: fields.lastActiveDate || new Date().toISOString().split('T')[0],
    level: fields.level || 1,
    avatarColor: fields.avatarColor || 0,
    avatarGradient: fields.avatarGradient || 'linear-gradient(135deg,#52D49C,#C8FF47)',
    achievements: fields.achievements || [],
    settings: fields.settings || {
      theme: 'dark',
      fontSize: 'medium',
      editorMode: 'write',
      notifications: true,
      soundEffects: false,
      autoSave: true,
    },
    createdAt: fields.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/* ── XP SYSTEM ── */
function opGetLevel(xp) {
  let level = 0;
  for (let i = 0; i < XP_LEVELS.length; i++) {
    if (xp >= XP_LEVELS[i].xp) level = i;
    else break;
  }
  return Math.min(level, XP_LEVELS.length - 1);
}

function opAddXP(amount, reason = '') {
  const u = opGetUser();
  if (!u) return 0;
  const before = opGetLevel(u.xp || 0);
  u.xp = (u.xp || 0) + amount;
  u.updatedAt = new Date().toISOString();
  const after = opGetLevel(u.xp);
  opSaveUser(u);
  // Level up notification
  if (after > before && window.opShowToast) {
    opShowToast('🎉', `Level up! → ${XP_LEVELS[after].name}`, `+${amount} XP`, 4000);
  }
  // Update map data XP
  try {
    const md = JSON.parse(localStorage.getItem(LS_MAP) || '{}');
    md.xp = u.xp;
    localStorage.setItem(LS_MAP, JSON.stringify(md));
  } catch(e) {}
  return u.xp;
}

/* ── STREAK TRACKING ── */
function opUpdateStreak() {
  const u = opGetUser();
  if (!u) return;
  const today = new Date().toISOString().split('T')[0];
  const last  = u.lastActiveDate || '';
  if (last === today) return; // already counted today
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yStr = yesterday.toISOString().split('T')[0];
  if (last === yStr) {
    u.streak = (u.streak || 0) + 1;
    u.bestStreak = Math.max(u.streak, u.bestStreak || 0);
  } else if (last !== today) {
    u.streak = 1; // reset
  }
  u.lastActiveDate = today;
  u.updatedAt = new Date().toISOString();
  opSaveUser(u);
  // Update activity log in map data
  try {
    const md = JSON.parse(localStorage.getItem(LS_MAP) || '{}');
    if (!md.activityLog) md.activityLog = {};
    md.activityLog[today] = (md.activityLog[today] || 0) + 1;
    localStorage.setItem(LS_MAP, JSON.stringify(md));
  } catch(e) {}
}

/* ── MAP DATA HELPERS ── */
function opGetMapData() {
  try { return JSON.parse(localStorage.getItem(LS_MAP) || '{}'); }
  catch(e) { return {}; }
}

function opSaveMapData(md) {
  try { localStorage.setItem(LS_MAP, JSON.stringify(md)); }
  catch(e) {}
}

function opGetTopicStatus(topicId) {
  const md = opGetMapData();
  return md.ns?.[topicId] || 'locked';
}

function opGetDoneTopics() {
  const md = opGetMapData();
  return Object.entries(md.ns || {})
    .filter(([,v]) => v === 'done')
    .map(([k]) => parseInt(k));
}

/* ── SRS HELPERS ── */
function opSRS_isDue(cardId) {
  const md = opGetMapData();
  const d = md.srs?.[cardId];
  if (!d?.nextReview) return true;
  const today = new Date().toISOString().split('T')[0];
  return d.nextReview <= today;
}

function opSRS_countDue() {
  const md = opGetMapData();
  const srs = md.srs || {};
  const today = new Date().toISOString().split('T')[0];
  return Object.values(srs).filter(d => !d.nextReview || d.nextReview <= today).length;
}

/* ── TOAST (global) ── */
function opShowToast(ico, title, msg, ms = 3000) {
  let tray = document.getElementById('toast-tray');
  if (!tray) {
    tray = document.createElement('div');
    tray.id = 'toast-tray';
    tray.className = 'toast-tray';
    tray.style.cssText = 'position:fixed;top:64px;right:14px;z-index:9999;display:flex;flex-direction:column;gap:5px;pointer-events:none';
    document.body.appendChild(tray);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.cssText = 'background:rgba(13,11,19,.96);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:9px 13px;display:flex;align-items:center;gap:9px;box-shadow:0 8px 26px rgba(0,0,0,.65);max-width:290px;pointer-events:auto;animation:toastIn .3s ease both';
  el.innerHTML = `<div style="font-size:14px;flex-shrink:0">${ico}</div><div><div style="font-family:var(--fu,Syne,sans-serif);font-size:11.5px;font-weight:700;color:var(--t1,#EDE8DC);margin-bottom:1px">${title}</div><div style="font-family:var(--fm,'DM Mono',monospace);font-size:9px;color:var(--t2,#8A8478)">${msg}</div></div>`;
  tray.appendChild(el);
  setTimeout(() => { el.style.animation = 'toastOut .28s ease forwards'; setTimeout(() => el.remove(), 320); }, ms);
}
window.opShowToast = opShowToast;

/* ── CUSTOM CURSOR (auto-init) ── */
function opInitCursor() {
  if (window.matchMedia('(pointer: coarse)').matches) return; // skip on touch
  const cur  = document.createElement('div');
  const curR = document.createElement('div');
  cur.id = 'op-cur';  curR.id = 'op-cur-r';
  cur.style.cssText  = 'position:fixed;z-index:9999;pointer-events:none;width:8px;height:8px;background:var(--lime,#C8FF47);border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 6px rgba(200,255,71,.5);transition:width .2s,height .2s';
  curR.style.cssText = 'position:fixed;z-index:9998;pointer-events:none;width:28px;height:28px;border:1.5px solid rgba(200,255,71,.22);border-radius:50%;transform:translate(-50%,-50%);transition:width .32s ease,height .32s ease';
  document.body.appendChild(cur); document.body.appendChild(curR);
  let mx=0,my=0,rx=0,ry=0;
  document.addEventListener('mousemove', e => {
    mx = e.clientX; my = e.clientY;
    cur.style.left = mx + 'px'; cur.style.top = my + 'px';
  });
  (function t() {
    rx += (mx - rx) * .12; ry += (my - ry) * .12;
    curR.style.left = rx + 'px'; curR.style.top = ry + 'px';
    requestAnimationFrame(t);
  })();
  // Don't set cursor:none on touch devices
  if (!window.matchMedia('(pointer: coarse)').matches) document.body.style.cursor = 'none';
}

/* ── AUTO INIT on DOMContentLoaded ── */
document.addEventListener('DOMContentLoaded', () => {
  opInitCursor();
  opUpdateStreak();
  // Sync nav avatar if present
  const ava = document.getElementById('nav-ava');
  const u = opGetUser();
  if (ava && u) {
    ava.textContent = (u.fname || u.email || 'A').charAt(0).toUpperCase();
    if (u.avatarGradient) ava.style.background = u.avatarGradient;
  }
});

/* ── FORMAT HELPERS ── */
function opFormatNumber(n) {
  return n >= 1000 ? (n/1000).toFixed(1)+'k' : String(n);
}
function opFormatDate(iso) {
  return new Date(iso).toLocaleDateString('en', {year:'numeric',month:'short',day:'numeric'});
}
function opTimeAgo(iso) {
  const diff = (Date.now() - new Date(iso)) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff/60) + 'm ago';
  if (diff < 86400) return Math.floor(diff/3600) + 'h ago';
  return Math.floor(diff/86400) + 'd ago';
}
function opSecToHMS(sec) {
  const h = Math.floor(sec/3600), m = Math.floor((sec%3600)/60), s = sec%60;
  return h ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
           : `${m}:${String(s).padStart(2,'0')}`;
}
