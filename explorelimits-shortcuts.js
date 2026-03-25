/**
 * ExploreLimits Keyboard Shortcuts Overlay — explorelimits-shortcuts.js
 * ════════════════════════════════════════════════════════════
 * Press ? on any page to open the shortcut reference.
 * Pages can register their own shortcuts via ELShortcuts.add()
 */
(function(){
'use strict';

const GLOBAL_SHORTCUTS = [
  { key:'?',          desc:'Show keyboard shortcuts',      section:'Navigation' },
  { key:'/',          desc:'Focus search / filter',        section:'Navigation' },
  { key:'Escape',     desc:'Close panel / overlay',        section:'Navigation' },
  { key:'G then H',   desc:'Go to Dashboard',              section:'Navigation' },
  { key:'G then M',   desc:'Go to Knowledge Map',          section:'Navigation' },
  { key:'G then P',   desc:'Go to Problems',               section:'Navigation' },
  { key:'G then F',   desc:'Go to Forum',                  section:'Navigation' },
  { key:'G then L',   desc:'Go to Leaderboard',            section:'Navigation' },
  { key:'G then A',   desc:'Go to Analytics',              section:'Navigation' },
  { key:'G then U',   desc:'Go to Profile',                section:'Navigation' },
];

let pageShortcuts = [];
let gBuffer = '';
let gTimer  = null;
let overlayOpen = false;

function addShortcuts(list) {
  pageShortcuts = [...pageShortcuts, ...list];
}

/* ── Overlay rendering ── */
const STYLES = `
#op-shortcuts-ov {
  position:fixed;inset:0;z-index:99999;
  background:rgba(6,5,9,.9);backdrop-filter:blur(16px);
  display:flex;align-items:center;justify-content:center;
  padding:20px;opacity:0;pointer-events:none;
  transition:opacity .25s ease;
}
#op-shortcuts-ov.open { opacity:1; pointer-events:auto; }
#op-shortcuts-panel {
  background:rgba(13,11,19,.98);border:1px solid rgba(255,255,255,.1);
  border-radius:20px;max-width:640px;width:100%;
  max-height:85vh;overflow-y:auto;
  scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.1) transparent;
  animation:shortcutsIn .3s cubic-bezier(.16,1,.3,1);
}
@keyframes shortcutsIn{from{opacity:0;transform:scale(.94) translateY(-12px)}to{opacity:1;transform:scale(1) translateY(0)}}
.sc-header {
  padding:22px 24px 16px;border-bottom:1px solid rgba(255,255,255,.07);
  display:flex;align-items:center;justify-content:space-between;
}
.sc-title {
  font-family:var(--fd,'Georgia',serif);font-size:22px;font-weight:700;
  font-style:italic;color:var(--t1,#EDE8DC);font-optical-sizing:auto;
}
.sc-close {
  width:28px;height:28px;border-radius:8px;border:1px solid rgba(255,255,255,.1);
  background:rgba(255,255,255,.05);color:var(--t3,#504A44);
  font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;
  transition:all .14s;
}
.sc-close:hover { background:rgba(255,255,255,.1); color:var(--t1,#EDE8DC); }
.sc-section {
  padding:14px 24px 0;
}
.sc-section-title {
  font-family:var(--fm,'DM Mono',monospace);font-size:9px;color:var(--t3,#504A44);
  letter-spacing:.12em;text-transform:uppercase;margin-bottom:10px;
}
.sc-row {
  display:flex;align-items:center;gap:12px;padding:7px 0;
  border-bottom:1px solid rgba(255,255,255,.04);
}
.sc-row:last-child { border-bottom:none; }
.sc-key {
  display:flex;align-items:center;gap:4px;flex-shrink:0;
}
.sc-kbd {
  display:inline-flex;align-items:center;justify-content:center;
  min-width:26px;height:22px;padding:0 7px;
  background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.15);
  border-bottom-width:2px;border-radius:5px;
  font-family:var(--fm,'DM Mono',monospace);font-size:10px;
  color:var(--t1,#EDE8DC);letter-spacing:0;
}
.sc-then {
  font-family:var(--fm,'DM Mono',monospace);font-size:9px;
  color:var(--t3,#504A44);
}
.sc-desc {
  font-family:var(--fu,'Syne',sans-serif);font-size:12.5px;
  color:var(--t2,#8A8478);flex:1;
}
.sc-footer {
  padding:14px 24px;border-top:1px solid rgba(255,255,255,.07);
  font-family:var(--fm,'DM Mono',monospace);font-size:9px;
  color:var(--t3,#504A44);text-align:center;
}
@media(max-width:600px){
  #op-shortcuts-panel{border-radius:16px 16px 0 0;position:fixed;bottom:0;left:0;right:0;max-width:100%;max-height:80vh;}
  #op-shortcuts-ov{align-items:flex-end;padding:0;}
}
`;

function injectStyles() {
  if (document.getElementById('op-shortcuts-styles')) return;
  const st = document.createElement('style');
  st.id = 'op-shortcuts-styles';
  st.textContent = STYLES;
  document.head.appendChild(st);
}

function renderKey(keyStr) {
  const parts = keyStr.split(' then ');
  if (parts.length > 1) {
    return `<div class="sc-key">${parts.map(k=>`<span class="sc-kbd">${k}</span>`).join('<span class="sc-then">then</span>')}</div>`;
  }
  // Special key labels
  const labels = { 'Escape':'Esc', 'ArrowLeft':'←', 'ArrowRight':'→', 'ArrowUp':'↑', 'ArrowDown':'↓', 'Enter':'↵' };
  const display = labels[keyStr] || keyStr;
  return `<div class="sc-key"><span class="sc-kbd">${display}</span></div>`;
}

function openOverlay() {
  injectStyles();
  let ov = document.getElementById('op-shortcuts-ov');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'op-shortcuts-ov';
    ov.innerHTML = `<div id="op-shortcuts-panel"></div>`;
    ov.addEventListener('click', e => { if (e.target === ov) closeOverlay(); });
    document.body.appendChild(ov);
  }
  
  const all = [...GLOBAL_SHORTCUTS, ...pageShortcuts];
  const sections = {};
  all.forEach(sc => {
    if (!sections[sc.section]) sections[sc.section] = [];
    sections[sc.section].push(sc);
  });
  
  const panel = document.getElementById('op-shortcuts-panel');
  panel.innerHTML = `
    <div class="sc-header">
      <div class="sc-title">Keyboard shortcuts</div>
      <button class="sc-close" onclick="ELShortcuts.close()">✕</button>
    </div>
    ${Object.entries(sections).map(([section, scs]) => `
      <div class="sc-section">
        <div class="sc-section-title">${section}</div>
        ${scs.map(sc => `
          <div class="sc-row">
            ${renderKey(sc.key)}
            <div class="sc-desc">${sc.desc}</div>
          </div>`).join('')}
      </div>`).join('')}
    <div class="sc-footer">Press Escape or ? to close</div>
  `;
  
  requestAnimationFrame(() => {
    ov.classList.add('open');
    overlayOpen = true;
  });
}

function closeOverlay() {
  const ov = document.getElementById('op-shortcuts-ov');
  if (ov) {
    ov.classList.remove('open');
    overlayOpen = false;
  }
}

/* ── Global (G+key) navigation ── */
const NAV_KEYS = { h:'explorelimits-dashboard.html', m:'explorelimits-map-v8.html', p:'explorelimits-problems-v2.html', f:'explorelimits-forum.html', l:'explorelimits-leaderboard.html', a:'explorelimits-analytics.html', u:'explorelimits-profile.html' };

/* ── Event listener ── */
document.addEventListener('keydown', e => {
  // Skip if typing in input/textarea
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.contentEditable === 'true') return;
  // Skip if any modal modifier
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const key = e.key;

  // Toggle overlay
  if (key === '?') {
    e.preventDefault();
    overlayOpen ? closeOverlay() : openOverlay();
    return;
  }

  // Close overlay
  if (key === 'Escape' && overlayOpen) {
    closeOverlay();
    return;
  }

  // G-key navigation
  if (key === 'g' || key === 'G') {
    gBuffer = 'g';
    clearTimeout(gTimer);
    gTimer = setTimeout(() => { gBuffer = ''; }, 1500);
    return;
  }
  if (gBuffer === 'g') {
    const dest = NAV_KEYS[key.toLowerCase()];
    if (dest) {
      e.preventDefault();
      gBuffer = '';
      clearTimeout(gTimer);
      window.location.href = dest;
    }
    gBuffer = '';
    return;
  }
});

window.ELShortcuts = {
  add:   addShortcuts,
  open:  openOverlay,
  close: closeOverlay,
};

// Show hint for new users
setTimeout(() => {
  const shown = localStorage.getItem('explorelimits_shortcuts_hint');
  if (!shown) {
    localStorage.setItem('explorelimits_shortcuts_hint', '1');
    // Only show on dashboard
    if (location.pathname.includes('dashboard') || location.pathname.endsWith('/')) {
      const hint = document.createElement('div');
      hint.style.cssText = 'position:fixed;bottom:80px;right:14px;z-index:8000;padding:7px 12px;background:rgba(13,11,19,.9);border:1px solid rgba(255,255,255,.1);border-radius:8px;font-family:var(--fm,monospace);font-size:10px;color:var(--t3,#504A44);animation:fadeUp .5s ease both;cursor:pointer';
      hint.innerHTML = 'Press <kbd style="background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.15);border-radius:3px;padding:1px 5px">?</kbd> for keyboard shortcuts';
      hint.addEventListener('click', () => { openOverlay(); hint.remove(); });
      document.body.appendChild(hint);
      setTimeout(() => hint.remove(), 8000);
    }
  }
}, 3000);

})();
