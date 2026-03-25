/**
 * ExploreLimits Role System — explorelimits-roles.js
 * ═══════════════════════════════════════════════════════════════════
 * Handles all role-based UI changes across the site.
 * Include on every page after explorelimits-auth-guard.js:
 *   <script src="explorelimits-roles.js"></script>
 *
 * Roles: student(0) < contributor(1) < moderator(2) < teacher(3) < admin(99)
 *
 * Usage in HTML:
 *   <div data-min-role="contributor">Only visible to contributor+</div>
 *   <div data-max-role="student">Only visible to students</div>
 *   <div data-exact-role="admin">Only admins</div>
 *   <button data-role-action="approve-problem">Shown to moderator+</button>
 */
(function(){
'use strict';

const LEVELS = { student:0, contributor:1, moderator:2, teacher:3, admin:99 };

// Credentials из ExploreLimitsConfig (explorelimits-db.js) — единый источник
const _rc = window.ExploreLimitsConfig || {};
const SB   = _rc.SUPABASE_URL || 'https://iplgyolprjffsmzlygpk.supabase.co';
const KEY  = _rc.SUPABASE_KEY || '';
const LS_KEY = (_rc.LS_KEYS || {}).user || 'explorelimits_user_v1';

function getUser(){
  try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); }
  catch(e){ return null; }
}

// Хелпер: заголовки для Supabase REST API (с токеном юзера, если есть)
function _sbHeaders() {
  const u = getUser();
  const token = (u && u.accessToken) ? u.accessToken : KEY;
  return { 'apikey': KEY, 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' };
}

function level(role){ return LEVELS[role] || 0; }

const RoleSystem = {
  user: null,
  role: 'student',
  lvl: 0,

  init() {
    this.user = getUser();
    this.role = this.user?.role || 'student';
    this.lvl  = level(this.role);
    this.applyAll();
    this.injectRoleUI();
  },

  is(r)    { return this.role === r; },
  atLeast(r){ return this.lvl >= level(r); },
  atMost(r) { return this.lvl <= level(r); },

  // Hide/show elements based on data-min-role / data-max-role / data-exact-role
  applyAll() {
    const self = this;

    document.querySelectorAll('[data-min-role]').forEach(el => {
      const min = el.dataset.minRole;
      el.style.display = self.atLeast(min) ? '' : 'none';
    });
    document.querySelectorAll('[data-max-role]').forEach(el => {
      const max = el.dataset.maxRole;
      el.style.display = self.atMost(max) ? '' : 'none';
    });
    document.querySelectorAll('[data-exact-role]').forEach(el => {
      const exact = el.dataset.exactRole;
      el.style.display = self.is(exact) ? '' : 'none';
    });
    document.querySelectorAll('[data-role-hide]').forEach(el => {
      const hide = el.dataset.roleHide;
      el.style.display = self.is(hide) ? 'none' : '';
    });
  },

  // Inject role-specific UI into the page
  injectRoleUI() {
    const self = this;
    if (!self.user?.loggedIn) return;

    // 1. Nav: inject role-aware action buttons into every .n-links nav
    document.querySelectorAll('.n-links').forEach(nav => {
      if (nav.dataset.roleInjected) return;
      nav.dataset.roleInjected = '1';

      if (self.atLeast('contributor')) {
        const btn = document.createElement('a');
        btn.className = 'nl nl-action';
        btn.href = 'explorelimits-add-problem.html';
        btn.style.cssText = 'color:var(--lime,#C8FF47);background:rgba(200,255,71,.07);border:1px solid rgba(200,255,71,.18);border-radius:6px;padding:4px 11px;font-size:12px';
        btn.innerHTML = '+ Problem';
        btn.title = 'Submit a problem (contributor)';
        nav.appendChild(btn);
      }

      if (self.atLeast('moderator')) {
        const btn = document.createElement('a');
        btn.className = 'nl nl-action';
        btn.href = 'explorelimits-admin.html';
        btn.style.cssText = 'color:var(--sky,#5EB4F4);background:rgba(94,180,244,.07);border:1px solid rgba(94,180,244,.18);border-radius:6px;padding:4px 11px;font-size:12px';
        btn.innerHTML = '🛡 Moderate';
        nav.appendChild(btn);
      }

      if (self.is('admin')) {
        const btn = document.createElement('a');
        btn.className = 'nl nl-action';
        btn.href = 'explorelimits-admin.html';
        btn.style.cssText = 'color:var(--rose,#EE6868);background:rgba(238,104,104,.07);border:1px solid rgba(238,104,104,.18);border-radius:6px;padding:4px 11px;font-size:12px';
        btn.innerHTML = '⚡ Admin';
        nav.appendChild(btn);
      }
    });

    // 2. Mobile menu: inject role items
    document.querySelectorAll('#op-mob-menu').forEach(menu => {
      if (menu.dataset.roleInjected) return;
      menu.dataset.roleInjected = '1';

      if (self.atLeast('contributor')) {
        const a = document.createElement('a');
        a.className = 'op-mm-a';
        a.href = 'explorelimits-add-problem.html';
        a.style.color = 'var(--lime,#C8FF47)';
        a.textContent = '✍️ Submit Problem';
        menu.appendChild(a);
      }
      if (self.atLeast('moderator')) {
        const a = document.createElement('a');
        a.className = 'op-mm-a';
        a.href = 'explorelimits-admin.html';
        a.style.color = 'var(--sky,#5EB4F4)';
        a.textContent = '🛡 Review Queue';
        menu.appendChild(a);
      }
    });

    // 3. Role badge in profile avatar area (if exists)
    const profBadge = document.getElementById('prof-lvl-badge');
    if (profBadge && self.role !== 'student') {
      const roleBadge = document.createElement('span');
      const roleColors = { contributor:'var(--violet)', moderator:'var(--sky)', teacher:'var(--gold)', admin:'var(--rose)' };
      const roleIcons  = { contributor:'✍️', moderator:'🛡', teacher:'🎓', admin:'⚡' };
      roleBadge.textContent = (roleIcons[self.role]||'') + ' ' + self.role.charAt(0).toUpperCase()+self.role.slice(1);
      roleBadge.style.cssText = `font-family:var(--fm,monospace);font-size:9px;letter-spacing:.06em;color:${roleColors[self.role]||'var(--t2)'};background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:5px;padding:2px 8px;margin-left:6px`;
      profBadge.parentNode.insertBefore(roleBadge, profBadge.nextSibling);
    }

    // 4. Problems page: show approve/reject buttons to moderator+
    if (self.atLeast('moderator') && document.querySelector('.prob-card, .p-card')) {
      document.querySelectorAll('[data-problem-status="review"]').forEach(card => {
        if (card.querySelector('.mod-actions')) return;
        const bar = document.createElement('div');
        bar.className = 'mod-actions';
        bar.style.cssText = 'display:flex;gap:6px;padding:8px 14px;border-top:1px solid rgba(255,255,255,.06);background:rgba(238,104,104,.03)';
        bar.innerHTML = `
          <span style="font-family:var(--fm,monospace);font-size:9px;color:var(--sky,#5EB4F4);letter-spacing:.08em;margin-right:auto;align-self:center">⏳ AWAITING REVIEW</span>
          <button onclick="RoleSystem.approveProb(this)" data-id="${card.dataset.id||''}"
            style="padding:4px 12px;background:rgba(82,212,156,.12);border:1px solid rgba(82,212,156,.3);border-radius:6px;font-family:var(--fu,sans-serif);font-size:11px;font-weight:700;color:var(--sage,#52D49C);cursor:pointer">✓ Approve</button>
          <button onclick="RoleSystem.rejectProb(this)" data-id="${card.dataset.id||''}"
            style="padding:4px 12px;background:rgba(238,104,104,.08);border:1px solid rgba(238,104,104,.2);border-radius:6px;font-family:var(--fu,sans-serif);font-size:11px;font-weight:700;color:var(--rose,#EE6868);cursor:pointer">✗ Reject</button>
        `;
        card.appendChild(bar);
      });
    }

    // 5. Forum: moderator pin/delete controls
    if (self.atLeast('moderator') && document.querySelector('.post-card')) {
      document.querySelectorAll('.post-card').forEach(card => {
        if (card.querySelector('.mod-post-actions')) return;
        const pid = card.dataset.id || '';
        const bar = document.createElement('div');
        bar.className = 'mod-post-actions';
        bar.style.cssText = 'display:flex;gap:5px;padding:4px 14px 8px;justify-content:flex-end';
        bar.innerHTML = `
          <button onclick="RoleSystem.pinPost('${pid}',this)" style="padding:2px 8px;background:none;border:1px solid rgba(255,255,255,.1);border-radius:4px;font-family:var(--fm,monospace);font-size:8.5px;color:var(--t3);cursor:pointer;transition:all .12s">📌 Pin</button>
          <button onclick="RoleSystem.deletePost('${pid}',this)" style="padding:2px 8px;background:none;border:1px solid rgba(238,104,104,.15);border-radius:4px;font-family:var(--fm,monospace);font-size:8.5px;color:var(--rose,#EE6868);cursor:pointer;transition:all .12s">🗑 Delete</button>
        `;
        card.appendChild(bar);
      });
    }
  },

  // Moderator actions
  async approveProb(btn) {
    const id = btn.dataset.id;
    btn.textContent = 'Approving…'; btn.disabled = true;
    try {
      await fetch(`${SB}/rest/v1/problems?id=eq.${id}`, {
        method:'PATCH',
        headers: _sbHeaders(),
        body: JSON.stringify({status:'published', published_at: new Date().toISOString()})
      });
      const card = btn.closest('[data-problem-status]');
      if (card) { card.dataset.problemStatus='published'; card.querySelector('.mod-actions')?.remove(); }
      this._toast('✓','Problem published!','Now visible to all students.',3500);
    } catch(e) { btn.textContent='✓ Approve'; btn.disabled=false; }
  },

  async rejectProb(btn) {
    const id = btn.dataset.id;
    const reason = prompt('Reason for rejection (will be sent to author):');
    if (!reason) return;
    btn.textContent = 'Rejecting…'; btn.disabled = true;
    try {
      await fetch(`${SB}/rest/v1/problems?id=eq.${id}`, {
        method:'PATCH',
        headers: _sbHeaders(),
        body: JSON.stringify({status:'rejected', reject_reason:reason})
      });
      const card = btn.closest('[data-problem-status]');
      if (card) card.style.opacity = '0.4';
      this._toast('✗','Problem rejected','The author has been notified.',3500);
    } catch(e) { btn.textContent='✗ Reject'; btn.disabled=false; }
  },

  async pinPost(id, btn) {
    const isPinned = btn.textContent.includes('Unpin');
    try {
      await fetch(`${SB}/rest/v1/forum_posts?id=eq.${id}`, {
        method:'PATCH',
        headers: _sbHeaders(),
        body: JSON.stringify({pinned: !isPinned})
      });
      btn.textContent = isPinned ? '📌 Pin' : '📍 Unpin';
      const card = btn.closest('.post-card');
      if (card) card.classList.toggle('pinned', !isPinned);
      this._toast('📌', isPinned ? 'Post unpinned' : 'Post pinned', '', 2000);
    } catch(e) {}
  },

  async deletePost(id, btn) {
    if (!confirm('Delete this post? This cannot be undone.')) return;
    try {
      await fetch(`${SB}/rest/v1/forum_posts?id=eq.${id}`, {
        method:'DELETE',
        headers: _sbHeaders()
      });
      const card = btn.closest('.post-card');
      if (card) { card.style.transition = 'all .3s'; card.style.opacity='0'; card.style.height='0'; card.style.overflow='hidden'; setTimeout(()=>card.remove(),350); }
      this._toast('🗑','Post deleted','',2500);
    } catch(e) {}
  },

  _toast(icon, title, msg, ms) {
    const tray = document.getElementById('toast-tray');
    if (!tray) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<div class="t-ico">${icon}</div><div><div class="t-t">${title}</div><div class="t-m">${msg}</div></div>`;
    tray.appendChild(el);
    setTimeout(()=>{ el.classList.add('out'); setTimeout(()=>el.remove(), 320); }, ms||3000);
  },
};

// Run after DOM
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => RoleSystem.init());
} else {
  RoleSystem.init();
}

// Re-run after dynamically rendered content
document.addEventListener('explorelimits:rendered', () => RoleSystem.injectRoleUI());

window.RoleSystem = RoleSystem;
})();
