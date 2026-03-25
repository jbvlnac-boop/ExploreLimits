/**
 * ExploreLimits Auth Guard v2.0 — explorelimits-auth-guard.js
 * ─────────────────────────────────────────────
 * Использование: <script src="explorelimits-auth-guard.js" data-role="student"></script>
 * Роли: student(0) | contributor(1) | moderator(2) | teacher(3) | admin(99)
 *
 * Подключать в <head> каждой защищённой страницы.
 * Редирект ДО рендера — нет вспышки контента.
 *
 * v2.0:
 *  - Credentials из ExploreLimitsConfig (explorelimits-db.js)
 *  - JWT expiry проверка с автообновлением
 *  - Fetch interceptor для 401
 *  - Session staleness check (30 дней)
 *  - Graceful offline mode
 */
(function() {
  'use strict';

  // ─── CONFIG (из explorelimits-db.js или fallback) ────────────────────────────────
  const cfg = window.ExploreLimitsConfig || {};
  const SB_URL = cfg.SUPABASE_URL || 'https://iplgyolprjffsmzlygpk.supabase.co';
  const SB_KEY = cfg.SUPABASE_KEY || '';
  const LS_USER_KEY = (cfg.LS_KEYS || {}).user || 'explorelimits_user_v1';

  // ─── ROLE LEVELS ────────────────────────────────────────────────────────────
  const ROLE_LEVELS = {
    student: 0,
    contributor: 1,
    moderator: 2,
    teacher: 3,
    admin: 99
  };

  // Определяем требуемую роль из data-атрибута скрипта
  const scripts = document.getElementsByTagName('script');
  const thisScript = scripts[scripts.length - 1];
  const requiredRole = (thisScript && thisScript.dataset && thisScript.dataset.role) || 'student';

  // ─── LOAD USER ──────────────────────────────────────────────────────────────
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem(LS_USER_KEY) || 'null');
  } catch(e) {
    user = null;
  }

  // Не залогинен → редирект на авторизацию
  if (!user || !user.loggedIn) {
    const redirect = encodeURIComponent(window.location.href);
    window.location.replace('explorelimits-auth.html?redirect=' + redirect);
    return;
  }

  // ─── SESSION STALENESS CHECK ────────────────────────────────────────────────
  // Если сессия старше 30 дней и нет refresh token — считаем протухшей
  const MAX_SESSION_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней
  const sessionAge = Date.now() - new Date(user.updatedAt || user.createdAt || 0).getTime();
  if (sessionAge > MAX_SESSION_AGE_MS && !user.refreshToken) {
    console.warn('[ExploreLimits Auth] Session stale (>30 days, no refresh token)');
    user.loggedIn = false;
    localStorage.setItem(LS_USER_KEY, JSON.stringify(user));
    window.location.replace('explorelimits-auth.html?redirect=' + encodeURIComponent(window.location.href) + '&reason=session_stale');
    return;
  }

  // ─── ROLE CHECK ─────────────────────────────────────────────────────────────
  const userLevel = ROLE_LEVELS[user.role || 'student'] || 0;
  const requiredLevel = ROLE_LEVELS[requiredRole] || 0;

  if (userLevel < requiredLevel) {
    const errorMsg = encodeURIComponent('You need ' + requiredRole + ' access for this page.');
    window.location.replace('explorelimits-home.html?error=forbidden&msg=' + errorMsg);
    return;
  }

  // Экспортируем user глобально
  window.__OP_USER = user;

  // ─── JWT TOKEN MANAGEMENT ──────────────────────────────────────────────────
  // Проверяем expiry JWT и обновляем заранее
  (function checkTokenExpiry() {
    if (!user.accessToken) return;
    try {
      // Безопасный decode JWT payload
      const base64 = user.accessToken.split('.')[1];
      const payload = JSON.parse(atob(base64.replace(/-/g, '+').replace(/_/g, '/')));
      const expiresAt = payload.exp * 1000;
      const msLeft = expiresAt - Date.now();

      if (msLeft < 0) {
        // Уже истёк — обновляем немедленно
        refreshAccessToken();
      } else if (msLeft < 5 * 60 * 1000) {
        // Истекает < 5 мин — обновим за 1 мин до
        setTimeout(refreshAccessToken, Math.max(0, msLeft - 60000));
      } else {
        // Запланируем обновление за 5 мин до истечения
        setTimeout(refreshAccessToken, msLeft - 5 * 60 * 1000);
      }
    } catch(e) {
      console.warn('[ExploreLimits Auth] JWT decode failed:', e.message);
    }
  })();

  async function refreshAccessToken() {
    if (!user.refreshToken) return;
    if (!navigator.onLine) {
      // Оффлайн — не трогаем, работаем с кэшированными данными
      console.log('[ExploreLimits Auth] Offline — skipping token refresh');
      return;
    }
    try {
      const r = await fetch(SB_URL + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: user.refreshToken })
      });
      if (r.ok) {
        const d = await r.json();
        if (d.access_token) {
          user.accessToken = d.access_token;
          user.refreshToken = d.refresh_token;
          user.updatedAt = new Date().toISOString();
          localStorage.setItem(LS_USER_KEY, JSON.stringify(user));
          window.__OP_USER = user;
          console.log('[ExploreLimits Auth] Token refreshed successfully');
          // Планируем следующее обновление через 50 мин
          setTimeout(refreshAccessToken, 50 * 60 * 1000);
        }
      } else if (r.status === 401 || r.status === 400) {
        // Refresh token протух — принудительный re-login
        console.warn('[ExploreLimits Auth] Refresh token expired — forcing re-login');
        user.loggedIn = false;
        user.accessToken = null;
        user.refreshToken = null;
        localStorage.setItem(LS_USER_KEY, JSON.stringify(user));
        const redirect = encodeURIComponent(window.location.href);
        window.location.replace('explorelimits-auth.html?redirect=' + redirect + '&reason=session_expired');
      }
    } catch(e) {
      // Сеть упала — молча продолжаем с кэшированным токеном
      console.warn('[ExploreLimits Auth] Token refresh failed (network?):', e.message);
    }
  }

  // ─── GLOBAL 401 INTERCEPTOR ─────────────────────────────────────────────────
  // Перехватываем все fetch-запросы к Supabase — при 401 обновляем токен
  (function patchFetch() {
    const origFetch = window.fetch;
    let _refreshing = false; // защита от параллельных refresh

    window.fetch = async function(...args) {
      const resp = await origFetch.apply(this, args);
      if (resp.status === 401 && !_refreshing) {
        const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        if (url.includes('supabase.co') && !url.includes('/auth/v1/')) {
          _refreshing = true;
          await refreshAccessToken();
          _refreshing = false;
          // Retry оригинальный запрос с новым токеном
          if (user.accessToken) {
            const newArgs = [...args];
            if (newArgs[1] && newArgs[1].headers) {
              newArgs[1].headers = { ...newArgs[1].headers, 'Authorization': 'Bearer ' + user.accessToken };
            }
            return origFetch.apply(this, newArgs);
          }
        }
      }
      return resp;
    };
  })();

  // ─── VISIT TRACKING ─────────────────────────────────────────────────────────
  function checkStreak() {
    try {
      const today = new Date().toISOString().split('T')[0];
      if (user.lastVisitDay !== today) {
        user.lastVisitDay = today;
        localStorage.setItem(LS_USER_KEY, JSON.stringify(user));
      }
    } catch(e) {}
  }
  checkStreak();

  // ─── HELPER FUNCTIONS (глобальные) ─────────────────────────────────────────
  window.getOPUser = function() {
    try { return JSON.parse(localStorage.getItem(LS_USER_KEY) || 'null'); }
    catch(e) { return null; }
  };

  window.saveOPUser = function(updates) {
    try {
      const current = JSON.parse(localStorage.getItem(LS_USER_KEY) || '{}');
      const merged = Object.assign({}, current, updates, { updatedAt: new Date().toISOString() });
      localStorage.setItem(LS_USER_KEY, JSON.stringify(merged));
      window.__OP_USER = merged;
      return merged;
    } catch(e) { return null; }
  };

  window.opLogout = function() {
    try {
      const u = JSON.parse(localStorage.getItem(LS_USER_KEY) || '{}');
      u.loggedIn = false;
      u.accessToken = null;
      u.refreshToken = null;
      localStorage.setItem(LS_USER_KEY, JSON.stringify(u));
    } catch(e) {}
    window.location.href = 'explorelimits-auth.html';
  };

  // ─── URL ERROR HANDLING ─────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', function() {
    const params = new URLSearchParams(location.search);
    const error = params.get('error');
    const msg = params.get('msg');
    if (error === 'forbidden' && msg) {
      setTimeout(function() {
        if (typeof showToast === 'function') {
          showToast('⚠', 'Access denied', decodeURIComponent(msg), 4000);
        }
      }, 500);
    }
    const reason = params.get('reason');
    if (reason === 'session_expired' || reason === 'session_stale') {
      setTimeout(function() {
        if (typeof showToast === 'function') {
          const titles = { session_expired: 'Session expired', session_stale: 'Session expired' };
          showToast('🔑', titles[reason] || 'Session ended', 'Please sign in again to continue.', 5000);
        }
      }, 500);
    }

    // Очищаем URL от параметров ошибок (чтобы не мешали при refresh)
    if (error || reason) {
      const clean = new URL(location.href);
      clean.searchParams.delete('error');
      clean.searchParams.delete('msg');
      clean.searchParams.delete('reason');
      history.replaceState(null, '', clean.toString());
    }
  });

})();
