/**
 * ExploreLimits Chemistry Toolbar
 * ══════════════════════════════════════════════════════════════════
 * Attaches a rich chemical / math input toolbar to any textarea or input.
 *
 * Usage:
 *   ChemToolbar.attach('my-textarea-id', { mode: 'latex' | 'unicode' });
 *   ChemToolbar.attachAll('.chem-input', { mode: 'unicode' });
 *
 * Modes:
 *   'latex'   — inserts LaTeX e.g.  \text{Fe}^{3+}   (for KaTeX rendered areas)
 *   'unicode' — inserts Unicode e.g. Fe³⁺              (for answer inputs)
 */
const ChemToolbar = (() => {
  'use strict';

  // ── Unicode superscript/subscript maps ──────────────────────────
  const SUP = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','n':'ⁿ' };
  const SUB = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉' };
  function toSup(s){ return String(s).split('').map(c=>SUP[c]||c).join(''); }
  function toSub(s){ return String(s).split('').map(c=>SUB[c]||c).join(''); }

  // ── Insert text at cursor ────────────────────────────────────────
  function insertAt(el, before, after='', moveTo=null) {
    const s = el.selectionStart, e = el.selectionEnd;
    const sel = el.value.substring(s, e);
    const ins = sel ? before + sel + after : before + after;
    el.value = el.value.substring(0, s) + ins + el.value.substring(e);
    // Position cursor
    const pos = moveTo !== null ? moveTo : sel ? s + ins.length : s + before.length;
    el.setSelectionRange(pos, pos);
    el.focus();
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ── TOOLBAR DEFINITIONS ──────────────────────────────────────────
  function getGroups(mode) {
    const latex = mode === 'latex';
    return [
      {
        label: 'Charges & States',
        btns: [
          { label: '⁺', title: 'Positive charge',    click: el => insertAt(el, latex ? '^{+}' : '⁺') },
          { label: '⁻', title: 'Negative charge',    click: el => insertAt(el, latex ? '^{-}' : '⁻') },
          { label: '²⁺',title: '2+ charge',          click: el => insertAt(el, latex ? '^{2+}' : '²⁺') },
          { label: '²⁻',title: '2- charge',          click: el => insertAt(el, latex ? '^{2-}' : '²⁻') },
          { label: '³⁺',title: '3+ charge',          click: el => insertAt(el, latex ? '^{3+}' : '³⁺') },
          { label: '³⁻',title: '3- charge',          click: el => insertAt(el, latex ? '^{3-}' : '³⁻') },
          { label: '·', title: 'Dot (hydrate)',      click: el => insertAt(el, '·') },
          { label: '(aq)',title:'Aqueous',            click: el => insertAt(el, latex ? '\\text{(aq)}' : '(aq)') },
          { label: '(s)', title:'Solid',             click: el => insertAt(el, latex ? '\\text{(s)}' : '(s)') },
          { label: '(g)', title:'Gas',               click: el => insertAt(el, latex ? '\\text{(g)}' : '(g)') },
          { label: '(l)', title:'Liquid',            click: el => insertAt(el, latex ? '\\text{(l)}' : '(l)') },
        ]
      },
      {
        label: 'Sub / Super',
        btns: [
          { label: 'xₙ', title: 'Subscript digit',  click: el => { const d=prompt('Subscript number:','2'); if(d) insertAt(el, latex ? '_{'+d+'}' : toSub(d)); } },
          { label: 'xⁿ', title: 'Superscript',      click: el => { const d=prompt('Superscript (e.g. 2+ or 3):','2+'); if(d) insertAt(el, latex ? '^{'+d+'}' : toSup(d)); } },
          { label: '₂',  title: 'Sub 2',            click: el => insertAt(el, latex ? '_{2}' : '₂') },
          { label: '₃',  title: 'Sub 3',            click: el => insertAt(el, latex ? '_{3}' : '₃') },
          { label: '₄',  title: 'Sub 4',            click: el => insertAt(el, latex ? '_{4}' : '₄') },
          { label: '₂₋', title: 'Sub 2- (ion)',     click: el => insertAt(el, latex ? '_{2}^{-}' : '₂⁻') },
          { label: '²', title: 'Sup 2',             click: el => insertAt(el, latex ? '^{2}' : '²') },
          { label: '³', title: 'Sup 3',             click: el => insertAt(el, latex ? '^{3}' : '³') },
        ]
      },
      {
        label: 'Common Ions',
        btns: [
          { label:'Fe²⁺', title:'Iron(II)',          click: el => insertAt(el, latex ? '\\text{Fe}^{2+}' : 'Fe²⁺') },
          { label:'Fe³⁺', title:'Iron(III)',         click: el => insertAt(el, latex ? '\\text{Fe}^{3+}' : 'Fe³⁺') },
          { label:'Cu²⁺', title:'Copper(II)',        click: el => insertAt(el, latex ? '\\text{Cu}^{2+}' : 'Cu²⁺') },
          { label:'Zn²⁺', title:'Zinc',             click: el => insertAt(el, latex ? '\\text{Zn}^{2+}' : 'Zn²⁺') },
          { label:'SO₄²⁻',title:'Sulfate',          click: el => insertAt(el, latex ? '\\text{SO}_4^{2-}' : 'SO₄²⁻') },
          { label:'NO₃⁻', title:'Nitrate',          click: el => insertAt(el, latex ? '\\text{NO}_3^{-}' : 'NO₃⁻') },
          { label:'OH⁻',  title:'Hydroxide',        click: el => insertAt(el, latex ? '\\text{OH}^{-}' : 'OH⁻') },
          { label:'NH₄⁺', title:'Ammonium',         click: el => insertAt(el, latex ? '\\text{NH}_4^{+}' : 'NH₄⁺') },
          { label:'CO₃²⁻',title:'Carbonate',        click: el => insertAt(el, latex ? '\\text{CO}_3^{2-}' : 'CO₃²⁻') },
          { label:'PO₄³⁻',title:'Phosphate',        click: el => insertAt(el, latex ? '\\text{PO}_4^{3-}' : 'PO₄³⁻') },
          { label:'MnO₄⁻',title:'Permanganate',     click: el => insertAt(el, latex ? '\\text{MnO}_4^{-}' : 'MnO₄⁻') },
          { label:'Cr₂O₇²⁻',title:'Dichromate',    click: el => insertAt(el, latex ? '\\text{Cr}_2\\text{O}_7^{2-}' : 'Cr₂O₇²⁻') },
        ]
      },
      {
        label: 'Arrows & Symbols',
        btns: [
          { label:'→',  title:'Reaction arrow',     click: el => insertAt(el, latex ? '\\rightarrow' : ' → ') },
          { label:'⇌',  title:'Equilibrium',        click: el => insertAt(el, latex ? '\\rightleftharpoons' : ' ⇌ ') },
          { label:'⇒',  title:'Implies',            click: el => insertAt(el, ' ⇒ ') },
          { label:'↑',  title:'Gas evolved',        click: el => insertAt(el, latex ? '\\uparrow' : '↑') },
          { label:'↓',  title:'Precipitate',        click: el => insertAt(el, latex ? '\\downarrow' : '↓') },
          { label:'Δ',  title:'Delta / heat',       click: el => insertAt(el, latex ? '\\Delta' : 'Δ') },
          { label:'°C', title:'Degrees Celsius',    click: el => insertAt(el, latex ? '^\\circ\\text{C}' : '°C') },
          { label:'±',  title:'Plus-minus',         click: el => insertAt(el, latex ? '\\pm' : '±') },
          { label:'∞',  title:'Infinity',           click: el => insertAt(el, '∞') },
        ]
      },
    ];
  }

  // LaTeX-only groups (for rich editors, not answer inputs)
  function getLatexGroups() {
    return [
      {
        label: 'Math',
        btns: [
          { label:'a/b',   title:'Fraction',       click: el => insertAt(el, '\\frac{', '}{}') },
          { label:'√',     title:'Square root',    click: el => insertAt(el, '\\sqrt{', '}') },
          { label:'$…$',   title:'Inline math',    click: el => insertAt(el, '$', '$') },
          { label:'$$…$$', title:'Display math',   click: el => { const s=el.selectionStart,e=el.selectionEnd,sel=el.value.substring(s,e); el.value=el.value.substring(0,s)+(sel?'$$'+sel+'$$':'\n$$\n\n$$\n')+el.value.substring(e); el.setSelectionRange(s+4,s+4); el.focus(); el.dispatchEvent(new Event('input',{bubbles:true})); } },
          { label:'log',   title:'Logarithm',      click: el => insertAt(el, '\\log') },
          { label:'ln',    title:'Natural log',    click: el => insertAt(el, '\\ln') },
          { label:'Σ',     title:'Sum',            click: el => insertAt(el, '\\sum_{i=1}^{n}') },
          { label:'∫',     title:'Integral',       click: el => insertAt(el, '\\int_{a}^{b}') },
        ]
      }
    ];
  }

  // ── BUILD TOOLBAR DOM ────────────────────────────────────────────
  function buildToolbar(el, opts) {
    const { mode = 'unicode', latex: showLatex = (mode === 'latex') } = opts;
    const wrap = document.createElement('div');
    wrap.className = 'ct-wrap';
    wrap.innerHTML = `<style>
.ct-wrap{display:flex;flex-direction:column;border:1.5px solid rgba(255,255,255,.1);border-radius:10px;overflow:hidden;background:var(--bg2,#141119)}
.ct-bars{display:flex;flex-direction:column;gap:0;background:rgba(255,255,255,.025);border-bottom:1px solid rgba(255,255,255,.08)}
.ct-group{display:flex;align-items:center;gap:0;padding:4px 6px;border-bottom:1px solid rgba(255,255,255,.05);flex-wrap:wrap}
.ct-group:last-child{border-bottom:none}
.ct-lbl{font-family:var(--fm,monospace);font-size:7.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--t3,#504A44);padding:0 6px 0 2px;white-space:nowrap;flex-shrink:0;min-width:56px}
.ct-btn{padding:3px 7px;border-radius:5px;font-family:var(--fm,monospace);font-size:11.5px;color:var(--t2,#8A8478);background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);cursor:pointer;transition:all .12s;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;min-height:24px;line-height:1}
.ct-btn:hover{background:rgba(200,255,71,.1);color:var(--lime,#C8FF47);border-color:rgba(200,255,71,.3)}
.ct-btn:active{transform:scale(.94)}
.ct-field{width:100%;border:none;resize:vertical;padding:10px 12px;background:transparent;color:var(--t1,#EDE8DC);font-family:var(--fb,serif);font-size:14px;line-height:1.7;outline:none;min-height:var(--ct-min-h,80px)}
.ct-field::placeholder{color:var(--t3,#504A44);font-style:italic}
.ct-footer{display:flex;align-items:center;justify-content:space-between;padding:4px 8px;background:rgba(255,255,255,.02);border-top:1px solid rgba(255,255,255,.05)}
.ct-hint{font-family:var(--fm,monospace);font-size:8.5px;color:var(--t3,#504A44)}
.ct-chars{font-family:var(--fm,monospace);font-size:8.5px;color:var(--t3,#504A44)}
    </style>`;

    const bars = document.createElement('div');
    bars.className = 'ct-bars';

    const allGroups = [...getGroups(mode), ...(showLatex ? getLatexGroups() : [])];
    allGroups.forEach(g => {
      const row = document.createElement('div');
      row.className = 'ct-group';
      row.innerHTML = `<span class="ct-lbl">${g.label}</span>`;
      g.btns.forEach(b => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ct-btn';
        btn.textContent = b.label;
        btn.title = b.title;
        btn.addEventListener('click', () => b.click(el));
        row.appendChild(btn);
      });
      bars.appendChild(row);
    });

    // Move the textarea inside our wrapper
    el.parentNode.insertBefore(wrap, el);
    wrap.appendChild(bars);
    wrap.appendChild(el);
    el.className = (el.className + ' ct-field').trim();

    // Footer with char count
    const footer = document.createElement('div');
    footer.className = 'ct-footer';
    footer.innerHTML = `<span class="ct-hint">${mode === 'latex' ? '$…$ inline · $$…$$ block · Ctrl+Enter preview' : 'Unicode mode — paste directly into answer'}</span><span class="ct-chars" id="ct-chars-${el.id}">0 chars</span>`;
    wrap.appendChild(footer);

    el.addEventListener('input', () => {
      const c = document.getElementById(`ct-chars-${el.id}`);
      if(c) c.textContent = el.value.length + ' chars';
    });
  }

  // ── PUBLIC API ───────────────────────────────────────────────────
  function attach(idOrEl, opts = {}) {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if(!el) return;
    buildToolbar(el, opts);
  }

  function attachAll(selector, opts = {}) {
    document.querySelectorAll(selector).forEach(el => attach(el, opts));
  }

  // Lightweight inline version — just add a compact icon bar above an input
  function attachInline(idOrEl, opts = {}) {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if(!el || el.dataset.ctAttached) return;
    el.dataset.ctAttached = '1';
    const { mode = 'unicode' } = opts;

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:3px;flex-wrap:wrap;padding:4px 0 5px;';

    const QUICK = [
      ['Fe²⁺', mode==='latex'?'\\text{Fe}^{2+}':'Fe²⁺'],
      ['Fe³⁺', mode==='latex'?'\\text{Fe}^{3+}':'Fe³⁺'],
      ['Cu²⁺', mode==='latex'?'\\text{Cu}^{2+}':'Cu²⁺'],
      ['SO₄²⁻',mode==='latex'?'\\text{SO}_4^{2-}':'SO₄²⁻'],
      ['OH⁻',  mode==='latex'?'\\text{OH}^{-}':'OH⁻'],
      ['NH₄⁺', mode==='latex'?'\\text{NH}_4^{+}':'NH₄⁺'],
      ['→',    mode==='latex'?'\\rightarrow':' → '],
      ['⇌',    mode==='latex'?'\\rightleftharpoons':' ⇌ '],
      ['↑',    '↑'],['↓','↓'],
      ['(aq)', mode==='latex'?'\\text{(aq)}':'(aq)'],
      ['(s)',  mode==='latex'?'\\text{(s)}':'(s)'],
      ['(g)',  mode==='latex'?'\\text{(g)}':'(g)'],
      ['²⁺','²⁺'],['²⁻','²⁻'],['³⁺','³⁺'],['³⁻','³⁻'],
      ['₂','₂'],['₃','₃'],['₄','₄'],
      ['Δ',   mode==='latex'?'\\Delta':'Δ'],
      ['°C',  mode==='latex'?'^\\circ\\text{C}':'°C'],
    ];

    const style = `
      padding:2px 7px;border-radius:4px;font-size:11px;font-family:monospace;
      color:#8A8478;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);
      cursor:pointer;transition:all .1s;white-space:nowrap;line-height:1.6;
    `;
    QUICK.forEach(([lbl, ins]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = lbl;
      b.style.cssText = style;
      b.onmouseenter = () => { b.style.background='rgba(200,255,71,.1)'; b.style.color='#C8FF47'; b.style.borderColor='rgba(200,255,71,.3)'; };
      b.onmouseleave = () => { b.style.background='rgba(255,255,255,.04)'; b.style.color='#8A8478'; b.style.borderColor='rgba(255,255,255,.08)'; };
      b.onclick = () => {
        const s=el.selectionStart, e2=el.selectionEnd;
        el.value = el.value.substring(0,s) + ins + el.value.substring(e2);
        el.setSelectionRange(s+ins.length, s+ins.length);
        el.focus();
        el.dispatchEvent(new Event('input',{bubbles:true}));
      };
      bar.appendChild(b);
    });

    el.parentNode.insertBefore(bar, el);
  }

  return { attach, attachAll, attachInline };
})();

window.ChemToolbar = ChemToolbar;
