/**
 * ExploreLimits Universal Nav v3.0 — explorelimits-nav.js
 * ═══════════════════════════════════════════════════════════
 * Единый навбар для ВСЕХ страниц приложения.
 * Автоопределение текущей страницы, подсветка активного пункта.
 * Адаптивное мобильное меню.
 * Role-aware: показывает contributor/moderator/admin-элементы.
 *
 * Подключение (ОДИН раз, в конце <body>):
 *   <script src="explorelimits-nav.js"></script>
 *
 * Пометить страницу: <body data-page="blog">
 * Nav НЕ инжектится на: auth, onboarding, landing-страницы
 */
(function(){
'use strict';

// ─── КОНФИГ ─────────────────────────────────────────────────────────────────
const _cfg = window.ExploreLimitsConfig || {};
const LS_KEY = (_cfg.LS_KEYS || {}).user || 'explorelimits_user_v1';

// Главные ссылки навбара — показываются ВСЕМ авторизованным
const NAV_LINKS = [
  { href: 'explorelimits-dashboard.html',   label: 'Dashboard',   key: 'dashboard' },
  { href: 'explorelimits-map-v8.html',      label: 'Map',         key: 'map' },
  { href: 'explorelimits-problems-v2.html', label: 'Problems',    key: 'problems' },
  { href: 'explorelimits-blog.html',        label: 'Study',       key: 'blog' },
  { href: 'explorelimits-contests.html',    label: 'Contests',    key: 'contests' },
  { href: 'explorelimits-forum.html',       label: 'Forum',       key: 'forum' },
  { href: 'explorelimits-library.html',     label: 'Library',     key: 'library' },
  { href: 'explorelimits-leaderboard.html', label: 'Rankings',    key: 'leaderboard' },
];

// Дополнительные ссылки — показываются в мобильном меню
const EXTRA_LINKS = [
  { href: 'explorelimits-analytics.html',   label: 'Analytics',   key: 'analytics' },
  { href: 'explorelimits-flashcards.html',  label: 'Flashcards',  key: 'flashcards' },
  { href: 'explorelimits-notebook.html',    label: 'Notebook',    key: 'notebook' },
  { href: 'explorelimits-study-plan.html',  label: 'Study Plan',  key: 'study-plan' },
  { href: 'explorelimits-progress.html',    label: 'Progress',    key: 'progress' },
  { href: 'explorelimits-about.html',       label: 'About',       key: 'about' },
];

// Страницы, где навбар НЕ инжектится (собственная навигация)
const SKIP_PAGES = [
  'explorelimits-auth.html',
  'explorelimits-onboarding.html',
  'explorelimits-landing-v4.html',
  'explorelimits-v4r.html',
  'index.html',
  'explorelimits-404.html',
  'explorelimits-home.html',
];

// ─── УТИЛИТЫ ────────────────────────────────────────────────────────────────
function getCurrentPage() {
  const path = location.pathname;
  const file = path.split('/').pop() || 'index.html';
  // Чистые URL (vercel rewrites): /blog → explorelimits-blog.html
  if (!file.includes('.html') && file !== '') {
    return 'explorelimits-' + file + '.html';
  }
  return file;
}

function getUser() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); }
  catch(e) { return null; }
}

function getLevel(role) {
  return { student:0, contributor:1, moderator:2, teacher:3, admin:99 }[role] || 0;
}

// Определяем key текущей страницы
function getActiveKey() {
  // Приоритет: data-page атрибут
  const dp = document.body?.dataset?.page;
  if (dp) return dp;
  // Фолбэк: сопоставление файла
  const page = getCurrentPage();
  const all = [...NAV_LINKS, ...EXTRA_LINKS];
  const match = all.find(l => l.href === page);
  return match?.key || '';
}

// ─── CSS ────────────────────────────────────────────────────────────────────
const CSS = `
/* Навбар — основной */
.op-auto-nav{position:fixed;top:0;left:0;right:0;z-index:900;height:56px;display:flex;align-items:center;padding:0 20px;gap:10px;background:rgba(6,5,9,.92);backdrop-filter:blur(24px) saturate(1.6);-webkit-backdrop-filter:blur(24px) saturate(1.6);border-bottom:1px solid rgba(255,255,255,.06);transition:all .35s cubic-bezier(.16,1,.3,1)}
/* Градиентная полоска */
.op-auto-nav::before{content:"";position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,rgba(200,255,71,.55) 30%,rgba(82,212,156,.32) 60%,transparent);opacity:.9}
/* Ссылки */
.op-nl{font-family:var(--fu,'Syne',sans-serif);font-size:12.5px;font-weight:600;color:rgba(173,168,156,1);text-decoration:none;padding:6px 11px;border-radius:8px;transition:all .18s cubic-bezier(.16,1,.3,1);white-space:nowrap;position:relative}
.op-nl:hover{color:rgb(237,232,220);background:rgba(255,255,255,.06)}
.op-nl.on{color:rgb(237,232,220);background:rgba(200,255,71,.06)}
.op-nl.on::after{content:"";position:absolute;bottom:2px;left:12px;right:12px;height:2px;background:linear-gradient(90deg,#C8FF47,#52D49C);border-radius:1px;animation:opNavLineIn .3s cubic-bezier(.16,1,.3,1) both}
@keyframes opNavLineIn{from{transform:scaleX(0);opacity:0}to{transform:scaleX(1);opacity:1}}
/* Лого */
.op-nav-logo{display:flex;align-items:center;gap:9px;text-decoration:none;flex-shrink:0;margin-right:12px;transition:transform .15s}
.op-nav-logo:hover{transform:scale(1.02)}
.op-nav-logo-text{font-family:var(--fd,'Cormorant Garamond',Georgia,serif);font-size:20px;font-weight:700;font-style:italic;color:rgb(237,232,220);letter-spacing:-.01em}
.op-nav-logo-text em{color:rgb(200,255,71);font-style:normal}
/* Контейнеры */
.op-nav-links{display:flex;gap:2px;margin-right:auto;flex-wrap:nowrap;overflow:hidden}
.op-nav-right{display:flex;align-items:center;gap:8px;flex-shrink:0}
/* XP пилюля */
.op-nav-xp{font-family:var(--fm,'DM Mono',monospace);font-size:10px;color:rgb(200,255,71);background:rgba(200,255,71,.07);border:1px solid rgba(200,255,71,.18);border-radius:20px;padding:4px 12px;white-space:nowrap;transition:all .2s;cursor:default}
.op-nav-xp:hover{background:rgba(200,255,71,.12);box-shadow:0 0 12px rgba(200,255,71,.15)}
/* Streak */
.op-nav-streak{font-family:var(--fm,'DM Mono',monospace);font-size:10px;color:rgb(242,196,64);background:rgba(242,196,64,.07);border:1px solid rgba(242,196,64,.18);border-radius:20px;padding:4px 12px;white-space:nowrap;transition:all .2s;cursor:default}
.op-nav-streak:hover{background:rgba(242,196,64,.12);box-shadow:0 0 12px rgba(242,196,64,.15)}
/* Уведомления */
.op-nav-notif{position:relative;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);font-size:14px;text-decoration:none;transition:all .18s;cursor:pointer;line-height:1}
.op-nav-notif:hover{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.15)}
.op-nav-notif-dot{position:absolute;top:4px;right:4px;width:7px;height:7px;background:var(--rose,#EE6868);border-radius:50%;border:1.5px solid rgba(6,5,9,.9);display:none}
.op-nav-notif-dot.show{display:block;animation:opNotifPulse 2s ease infinite}
@keyframes opNotifPulse{0%,100%{opacity:1}50%{opacity:.5}}
/* Поиск */
.op-nav-search{padding:6px 11px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);font-family:var(--fu,'Syne',sans-serif);font-size:12px;color:rgba(173,168,156,1);text-decoration:none;transition:all .18s;display:inline-flex;align-items:center;gap:6px}
.op-nav-search:hover{background:rgba(255,255,255,.08);color:rgb(237,232,220);border-color:rgba(255,255,255,.15)}
/* Аватар */
.op-nav-ava{width:30px;height:30px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-family:var(--fd,'Cormorant Garamond',serif);font-weight:700;font-size:14px;font-style:italic;color:#060509;text-decoration:none;flex-shrink:0;cursor:pointer;transition:all .18s cubic-bezier(.16,1,.3,1);box-shadow:0 2px 8px rgba(0,0,0,.3)}
.op-nav-ava:hover{transform:scale(1.1);box-shadow:0 4px 16px rgba(0,0,0,.5)}
/* Login кнопка (для незалогиненных) */
.op-nav-login{padding:5px 14px;border-radius:8px;font-family:var(--fu,'Syne',sans-serif);font-size:12px;font-weight:600;color:rgb(200,255,71);background:rgba(200,255,71,.07);border:1px solid rgba(200,255,71,.18);text-decoration:none;transition:all .18s;white-space:nowrap}
.op-nav-login:hover{background:rgba(200,255,71,.14);box-shadow:0 0 12px rgba(200,255,71,.15)}
/* Бургер */
.op-nav-burger{display:none;width:34px;height:34px;border-radius:9px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:rgba(237,232,220,1);cursor:pointer;font-size:15px;align-items:center;justify-content:center;flex-shrink:0;transition:all .15s}
.op-nav-burger:hover{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.18)}
/* Мобильное меню */
.op-mob-menu{position:fixed;top:56px;left:0;right:0;bottom:0;z-index:899;background:rgba(6,5,9,.97);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);padding:16px 20px;display:flex;flex-direction:column;gap:3px;overflow-y:auto;animation:opMenuIn .3s cubic-bezier(.16,1,.3,1)}
@keyframes opMenuIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}
.op-mob-link{padding:11px 16px;border-radius:10px;font-family:var(--fu,'Syne',sans-serif);font-size:14.5px;font-weight:600;color:rgba(173,168,156,1);text-decoration:none;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.05);transition:all .18s cubic-bezier(.16,1,.3,1)}
.op-mob-link:hover{background:rgba(255,255,255,.06)}
.op-mob-link.on{color:var(--lime,#C8FF47);background:rgba(200,255,71,.06);border-color:rgba(200,255,71,.18)}
.op-mob-sep{height:1px;background:rgba(255,255,255,.06);margin:8px 0}
.op-mob-section{font-family:var(--fm,'DM Mono',monospace);font-size:9px;color:var(--t3,#847E79);letter-spacing:.12em;text-transform:uppercase;padding:8px 16px 2px}
/* Адаптив */
@media(max-width:1100px){.op-nav-links .op-nl:nth-child(n+7){display:none}}
@media(max-width:900px){.op-nav-links .op-nl:nth-child(n+5){display:none}}
@media(max-width:640px){
  .op-nav-links{display:none}
  .op-nav-xp,.op-nav-streak,.op-nav-search,.op-nav-notif{display:none}
  .op-nav-burger{display:flex}
}
/* Padding для контента под навбаром */
body:has(.op-auto-nav){padding-top:56px}
`;

// ─── BUILD NAV ──────────────────────────────────────────────────────────────
function buildNav() {
  const page = getCurrentPage();
  if (SKIP_PAGES.includes(page)) return;
  // Не инжектить повторно
  if (document.querySelector('.op-auto-nav')) return;
  // Удалить любой старый хардкоженный <nav> (для страниц, где он был встроен)
  const oldNav = document.querySelector('nav:not(.op-auto-nav)');
  if (oldNav && oldNav.closest('.op-auto-nav') === null) {
    // Не удаляем навы внутри контента (например sidebar-nav в admin)
    const isAppNav = oldNav.querySelector('.n-links, .nl, .nb-links, .n-link');
    if (isAppNav) oldNav.remove();
  }

  const user = getUser();
  const role = user?.role || 'student';
  const lvl  = getLevel(role);
  const activeKey = getActiveKey();

  // Ссылки
  const linksHTML = NAV_LINKS.map(l => {
    const isOn = l.key === activeKey;
    return `<a class="op-nl${isOn ? ' on' : ''}" href="${l.href}">${l.label}</a>`;
  }).join('');

  // Role-specific кнопки
  let roleItems = '';
  if (lvl >= 1) {
    roleItems += `<a class="op-nl" href="explorelimits-add-problem.html" style="color:var(--lime,#C8FF47);background:rgba(200,255,71,.06);border:1px solid rgba(200,255,71,.15);border-radius:6px;padding:4px 10px;font-size:11.5px">+ Task</a>`;
  }
  if (lvl >= 2) {
    roleItems += `<a class="op-nl" href="explorelimits-admin.html" style="color:var(--sky,#5EB4F4);background:rgba(94,180,244,.06);border:1px solid rgba(94,180,244,.15);border-radius:6px;padding:4px 10px;font-size:11.5px">Mod</a>`;
  }

  // Аватар / логин
  const letter   = (user?.fname || user?.username || 'A').charAt(0).toUpperCase();
  const gradient  = user?.avatarGradient || 'linear-gradient(135deg,#52D49C,#C8FF47)';
  const xp        = user?.xp || 0;
  const streak    = user?.streak || 0;
  const loggedIn  = user?.loggedIn;

  const nav = document.createElement('nav');
  nav.className = 'op-auto-nav';
  nav.setAttribute('aria-label', 'Main navigation');
  nav.innerHTML = `
    <a class="op-nav-logo" href="explorelimits-landing-v4.html" aria-label="ExploreLimits Home">
      <svg width="22" height="22" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(82,212,156,.25)" stroke-width="1.5"/>
        <circle cx="32" cy="32" r="18" fill="none" stroke="rgba(200,255,71,.2)" stroke-width="1"/>
        <polygon points="32,8 37,28 32,24 27,28" fill="#C8FF47"/>
        <polygon points="32,56 27,36 32,40 37,36" fill="#52D49C" opacity=".5"/>
        <circle cx="32" cy="32" r="4" fill="#C8FF47"/>
        <path d="M32 32L50 14" stroke="#C8FF47" stroke-width="2" stroke-linecap="round"/>
        <circle cx="50" cy="14" r="3" fill="#C8FF47" opacity=".7"/>
      </svg>
      <span class="op-nav-logo-text">Explore<em>Limits</em></span>
    </a>
    <div class="op-nav-links">${linksHTML}</div>
    <div class="op-nav-right">
      ${loggedIn ? `
        <span class="op-nav-xp" id="op-nav-xp" title="Experience points">⚡ ${xp.toLocaleString()}</span>
        <span class="op-nav-streak" id="op-nav-streak" title="Daily streak">🔥 ${streak}</span>
      ` : ''}
      <a class="op-nav-search" href="explorelimits-search.html" aria-label="Search">⌕</a>
      <a class="op-nav-notif" href="#" id="op-nav-notif" aria-label="Notifications" style="${loggedIn ? '' : 'display:none'}">
        🔔<span class="op-nav-notif-dot" id="op-nav-notif-dot"></span>
      </a>
      ${roleItems}
      ${loggedIn
        ? `<a class="op-nav-ava" href="explorelimits-profile.html" id="op-nav-ava" style="background:${gradient}" title="Profile">${letter}</a>`
        : `<a class="op-nav-login" href="explorelimits-auth.html">Sign in</a>`}
      <button class="op-nav-burger" id="op-nav-burger" aria-label="Menu" aria-expanded="false">☰</button>
    </div>
  `;

  // Стили (инжектим один раз)
  if (!document.getElementById('op-nav-css')) {
    const style = document.createElement('style');
    style.id = 'op-nav-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // Вставляем навбар в начало body
  document.body.insertBefore(nav, document.body.firstChild);

  // Обработчик бургер-кнопки
  const burger = document.getElementById('op-nav-burger');
  if (burger) burger.addEventListener('click', toggleMenu);

  // Проверяем уведомления (если есть ContentAPI)
  if (loggedIn && window.ELContentAPI?.getUnreadCount) {
    window.ELContentAPI.getUnreadCount().then(count => {
      const dot = document.getElementById('op-nav-notif-dot');
      if (dot && count > 0) dot.classList.add('show');
    }).catch(() => {});
  }
}

// ─── MOBILE MENU ────────────────────────────────────────────────────────────
function toggleMenu() {
  const existing = document.getElementById('op-nav-mobile-menu');
  const burger   = document.getElementById('op-nav-burger');

  if (existing) {
    existing.remove();
    if (burger) burger.setAttribute('aria-expanded', 'false');
    return;
  }

  if (burger) burger.setAttribute('aria-expanded', 'true');

  const menu = document.createElement('div');
  menu.id = 'op-nav-mobile-menu';
  menu.className = 'op-mob-menu';

  const user = getUser();
  const lvl  = getLevel(user?.role);
  const activeKey = getActiveKey();

  // Основные ссылки
  let html = '<div class="op-mob-section">Navigation</div>';
  html += NAV_LINKS.map(l =>
    `<a class="op-mob-link${l.key === activeKey ? ' on' : ''}" href="${l.href}">${l.label}</a>`
  ).join('');

  // Разделитель + дополнительные ссылки
  html += '<div class="op-mob-sep"></div>';
  html += '<div class="op-mob-section">Tools</div>';
  html += EXTRA_LINKS.map(l =>
    `<a class="op-mob-link${l.key === activeKey ? ' on' : ''}" href="${l.href}">${l.label}</a>`
  ).join('');

  // Role-specific
  if (lvl >= 1) {
    html += '<div class="op-mob-sep"></div>';
    html += '<div class="op-mob-section">Contributor</div>';
    html += `<a class="op-mob-link" href="explorelimits-add-problem.html" style="color:var(--lime,#C8FF47);border-color:rgba(200,255,71,.15)">+ Submit Problem</a>`;
    html += `<a class="op-mob-link" href="explorelimits-write.html" style="color:var(--lime,#C8FF47);border-color:rgba(200,255,71,.15)">+ Write Article</a>`;
  }
  if (lvl >= 2) {
    html += `<a class="op-mob-link" href="explorelimits-admin.html" style="color:var(--sky,#5EB4F4);border-color:rgba(94,180,244,.15)">Moderation Panel</a>`;
  }

  // User info в мобильном меню
  if (user?.loggedIn) {
    html += '<div class="op-mob-sep"></div>';
    html += `<a class="op-mob-link" href="explorelimits-profile.html" style="color:var(--sage,#52D49C);border-color:rgba(82,212,156,.15)">My Profile</a>`;
    html += `<a class="op-mob-link" href="explorelimits-search.html">Search</a>`;
  } else {
    html += '<div class="op-mob-sep"></div>';
    html += `<a class="op-mob-link" href="explorelimits-auth.html" style="color:var(--lime,#C8FF47);border-color:rgba(200,255,71,.2)">Sign in / Register</a>`;
  }

  menu.innerHTML = html;
  document.body.appendChild(menu);

  // Закрытие по клику вне меню
  function closeOnOutsideClick(e) {
    const burger = document.getElementById('op-nav-burger');
    if (!menu.contains(e.target) && !burger?.contains(e.target)) {
      menu.remove();
      if (burger) burger.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', closeOnOutsideClick);
    }
  }
  // Небольшая задержка чтобы текущий клик не закрыл сразу
  setTimeout(() => document.addEventListener('click', closeOnOutsideClick), 10);
}

// ─── XP / STREAK EVENTS ────────────────────────────────────────────────────
document.addEventListener('explorelimits:xp_updated', function(e) {
  const el = document.getElementById('op-nav-xp');
  if (el) el.textContent = '⚡ ' + (e.detail?.xp || 0).toLocaleString();
});
document.addEventListener('explorelimits:streak_updated', function(e) {
  const el = document.getElementById('op-nav-streak');
  if (el) el.textContent = '🔥 ' + (e.detail?.streak || 0);
});

// ─── INIT ───────────────────────────────────────────────────────────────────
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', buildNav);
} else {
  buildNav();
}

// API для внешнего использования
window.ELNav = {
  toggleMenu,
  NAV_LINKS,
  EXTRA_LINKS,
  refresh() {
    const old = document.querySelector('.op-auto-nav');
    if (old) old.remove();
    buildNav();
  }
};

})();
