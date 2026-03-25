/**
 * ExploreLimits Chemistry Checker v2
 * 12 answer types, richer diagnostics, significant figures,
 * IUPAC names, molar mass, oxidation states, percent composition
 */

const ChemChecker = (() => {

/* ── PERIODIC TABLE (molar masses) ── */
const ELEMENTS = {
  H:1.008,He:4.003,Li:6.941,Be:9.012,B:10.811,C:12.011,N:14.007,O:15.999,
  F:18.998,Ne:20.18,Na:22.99,Mg:24.305,Al:26.982,Si:28.086,P:30.974,S:32.065,
  Cl:35.453,Ar:39.948,K:39.098,Ca:40.078,Sc:44.956,Ti:47.867,V:50.942,
  Cr:51.996,Mn:54.938,Fe:55.845,Co:58.933,Ni:58.693,Cu:63.546,Zn:65.38,
  Ga:69.723,Ge:72.64,As:74.922,Se:78.96,Br:79.904,Kr:83.798,Rb:85.468,
  Sr:87.62,Y:88.906,Zr:91.224,Nb:92.906,Mo:95.96,Tc:98,Ru:101.07,Rh:102.906,
  Pd:106.42,Ag:107.868,Cd:112.411,In:114.818,Sn:118.71,Sb:121.76,Te:127.6,
  I:126.904,Xe:131.293,Cs:132.905,Ba:137.327,La:138.905,Ce:140.116,
  Hf:178.49,Ta:180.948,W:183.84,Re:186.207,Os:190.23,Ir:192.217,Pt:195.084,
  Au:196.967,Hg:200.59,Tl:204.383,Pb:207.2,Bi:208.98,Po:209,At:210,Rn:222,
  Fr:223,Ra:226,Ac:227,Th:232.038,Pa:231.036,U:238.029,
};

/* ── UNIT CONVERSION TABLE ── */
const UNITS = {
  // Energy
  j:1,kj:1e3,mj:1e6,cal:4.184,kcal:4184,ev:1.60218e-19,
  // Pressure
  pa:1,kpa:1e3,mpa:1e6,gpa:1e9,atm:101325,bar:1e5,mmhg:133.322,torr:133.322,'n/m2':1,
  // Volume
  m3:1,l:0.001,ml:1e-6,dl:1e-4,cl:1e-5,'dm3':0.001,'cm3':1e-6,'mm3':1e-9,
  // Amount
  mol:1,mmol:0.001,umol:1e-6,nmol:1e-9,
  // Mass
  kg:1,g:0.001,mg:1e-6,ug:1e-9,ng:1e-12,
  // Concentration
  'mol/l':1,'mol/dm3':1,'m':1,'mm':0.001,'um':1e-6,
  // Voltage
  v:1,mv:0.001,
  // Time
  s:1,ms:0.001,min:60,h:3600,
  // Length
  'm_len':1,'cm_len':0.01,'mm_len':0.001,'nm':1e-9,'pm':1e-12,'a':1e-10,
  // Electric
  c:1,f:1,a_curr:1,
};

/* ── NOBLE GAS CORES ── */
const NOBLE_CORES = {
  '[He]':'1s2','[Ne]':'1s2 2s2 2p6','[Ar]':'1s2 2s2 2p6 3s2 3p6',
  '[Kr]':'1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6',
  '[Xe]':'1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6 4d10 5s2 5p6',
  '[Rn]':'1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6 4d10 5s2 5p6 4f14 5d10 6s2 6p6',
};

/* ── ANOMALOUS ELECTRON CONFIGS ── */
const ANOMALOUS_CONFIGS = {
  24:['[Ar] 3d5 4s1','[Ar]3d54s1'],  // Cr
  29:['[Ar] 3d10 4s1','[Ar]3d104s1'], // Cu
  42:['[Kr] 4d5 5s1','[Kr]4d55s1'],   // Mo
  47:['[Kr] 4d10 5s1','[Kr]4d105s1'], // Ag
  78:['[Xe] 4f14 5d9 6s1'],           // Pt
  79:['[Xe] 4f14 5d10 6s1'],          // Au
  46:['[Kr] 4d10'],                   // Pd
};

/* ═══════════════════════════════════════════════════
   CORE: detect + dispatch
═══════════════════════════════════════════════════ */
function check(student, expected, config = {}) {
  const {
    tolerance = 0.02,
    type = null,
    acceptedForms = [],
    keywords = [],
    requireUnits = false,
    caseSensitive = false,
    partialCredit = true,
    sigFigs = null,
  } = config;

  const s = (student || '').trim();
  const e = (expected || '').trim();
  if (!s) return mk(0, false, false, '❌ No answer provided.', 'empty');

  // Fast path: exact match or accepted form
  if (normalize(s) === normalize(e)) return mk(1, true, false, '✓ Correct!', type || 'exact');
  if (acceptedForms.some(f => normalize(f) === normalize(s))) {
    return mk(1, true, false, '✓ Correct! (alternative form accepted)', type || 'alt_form');
  }

  // Dispatch to type-specific checker
  const t = type || detectType(s, e);
  let result;
  switch(t) {
    case 'numeric':      result = checkNumeric(s, e, tolerance, partialCredit, sigFigs); break;
    case 'formula':      result = checkFormula(s, e, partialCredit); break;
    case 'equation':     result = checkEquation(s, e, partialCredit); break;
    case 'config':       result = checkConfig(s, e, partialCredit); break;
    case 'molar_mass':   result = checkMolarMass(s, e, tolerance); break;
    case 'oxidation':    result = checkOxidation(s, e); break;
    case 'percent':      result = checkPercent(s, e, tolerance, partialCredit); break;
    case 'iupac':        result = checkIUPAC(s, e, keywords, caseSensitive); break;
    case 'multi':        result = checkMulti(s, e, tolerance, partialCredit); break;
    case 'range':        result = checkRange(s, e); break;
    case 'select':       result = checkSelect(s, e, caseSensitive); break;
    case 'text':         result = checkText(s, e, keywords, caseSensitive, partialCredit); break;
    default:             result = checkFuzzy(s, e);
  }
  result.type = t;
  result.scorePercent = Math.round((result.score || 0) * 100);
  return result;
}

/* ── TYPE DETECTOR ── */
function detectType(s, e) {
  if (s.includes(';') && /[\d.]+/.test(s)) return 'multi';
  if (/^\d+(\.\d+)?\s*[–\-]\s*\d+(\.\d+)?(\s*[a-zA-Z]+)?$/.test(s)) return 'range';
  if (/\d[spdf]\d/.test(s) || /\[(?:he|ne|ar|kr|xe|rn)\]/i.test(s)) return 'config';
  if (/[→⇌=►]+/.test(s) && /[A-Z][a-z]?\d*/.test(s)) return 'equation';
  if (/[→⇌=►]+/.test(e) && /[A-Z][a-z]?\d*/.test(e)) return 'equation';
  if (/^[-+]?\d+$/.test(s.trim()) && Math.abs(parseInt(s)) <= 8) return 'oxidation';
  if (/^\d*\.?\d+([eE][+-]?\d+)?\s*(g\/mol|g·mol|g mol|gmol|g\/mole)/i.test(s.trim())) return 'molar_mass';
  if (/^-?\d*\.?\d+([eE][+-]?\d+)?$/.test(s.trim())) {
    const v = parseFloat(s);
    // Molar mass if 1-600 and expected is also in that range
    if (v >= 1 && v <= 700 && parseFloat(e) >= 1 && parseFloat(e) <= 700) return 'molar_mass';
  }
  if (/^\d+\.?\d*\s*%$/.test(s)) return 'percent';
  if (/^-?\d*\.?\d+([eE][+-]?\d+)?(\s*[a-zA-Z\/°·]+)?$/.test(s.trim())) return 'numeric';
  if (/^[A-Z][a-z]?[\d+\-\[\]()·•]+/.test(s) && !/\s/.test(s)) return 'formula';
  return 'text';
}

/* ═══════════════════════════════════════════════════
   TYPE 1: NUMERIC  
═══════════════════════════════════════════════════ */
function checkNumeric(s, e, tol, partial, sigFigs) {
  const ps = parseNum(s), pe = parseNum(e);
  if (!ps) return mk(0, false, false,
    `❌ Cannot parse "${s}" as a number.\n💡 Examples: 1.234 kJ/mol  |  -273.15  |  6.022×10²³`, 'numeric');
  if (!pe) return mk(1, true, false, '✓ Noted.', 'numeric'); // expected is non-numeric, just accept

  // Convert to SI for comparison
  let sv = ps.value, ev = pe.value;
  if (ps.unit && pe.unit) {
    if (ps.unit === pe.unit) {
      // Same unit — compare directly, no conversion needed
    } else {
      const ssi = toSI(sv, ps.unit), esi = toSI(ev, pe.unit);
      if (ssi !== null && esi !== null) { sv = ssi; ev = esi; }
    }
  } else if (!ps.unit && pe.unit) {
    // Student gave no unit — compare values directly (common in olympiad)
    // Don't convert expected; just compare numerically
  } else if (ps.unit && !pe.unit) {
    // Student gave unit but expected has none — ignore unit, compare numerically
  }

  const diags = [];

  if (Math.abs(ev) < 1e-15) {
    const ok = Math.abs(sv) < 1e-10;
    return mk(ok ? 1 : 0, ok, false, ok ? '✓ Correct (zero).' : '❌ Expected 0.', 'numeric');
  }

  const rel = Math.abs((sv - ev) / ev);
  const pctOff = (rel * 100).toFixed(2);

  // Check significant figures if required
  if (sigFigs && ps.sigFigs && Math.abs(ps.sigFigs - sigFigs) > 0) {
    diags.push(`📝 Note: Expected ${sigFigs} sig. figs, you gave ${ps.sigFigs}.`);
  }

  if (rel <= tol) {
    return mk(1, true, false, `✓ Correct! ±${pctOff}% (within ±${(tol*100).toFixed(0)}% tolerance)${diags.join('\n')}`, 'numeric');
  }
  if (partial && rel <= tol * 5) {
    return mk(0.5, false, true,
      `~ Close! Off by ${pctOff}%. Your: ${fmtNum(sv)}, Expected: ~${fmtNum(ev)}\n${diags.join('\n')}`,
      'numeric');
  }

  // Diagnose common mistakes
  const checks = [
    [Math.abs(sv + ev) / Math.abs(ev) < 0.02, '💡 Sign error? Your answer = −expected.'],
    [Math.abs(sv * 1000 - ev) / Math.abs(ev) < 0.02, '💡 Unit factor? ×1000 ≈ expected (kJ↔J, L↔mL?)'],
    [Math.abs(sv / 1000 - ev) / Math.abs(ev) < 0.02, '💡 Unit factor? ÷1000 ≈ expected (J↔kJ?)'],
    [Math.abs(sv - 273.15 - ev) / Math.abs(ev) < 0.02, '💡 Temperature? Subtract 273.15 (K→°C)'],
    [Math.abs(sv + 273.15 - ev) / Math.abs(ev) < 0.02, '💡 Temperature? Add 273.15 (°C→K)'],
    [Math.abs(sv * 8.314 - ev) / Math.abs(ev) < 0.05, '💡 Missing R = 8.314 J/mol·K?'],
    [Math.abs(sv * 96485 - ev) / Math.abs(ev) < 0.05, '💡 Missing Faraday F = 96485 C/mol?'],
    [Math.abs(sv * 6.022e23 - ev) / Math.abs(ev) < 0.05, '💡 Missing Nₐ = 6.022×10²³?'],
    [Math.abs(sv - ev * ev) / Math.abs(ev) < 0.05, '💡 Did you forget to take the square root?'],
    [ps.value > 0 && ev > 0 && Math.abs(Math.log10(sv) - Math.log10(ev)) < 0.05, '💡 Order of magnitude matches — check decimal point?'],
  ];
  const hints = checks.filter(([cond]) => cond).map(([,msg]) => msg);

  return mk(0, false, false,
    `❌ Incorrect. Your: ${fmtNum(sv)}, Expected: ~${fmtNum(ev)} (off by ${pctOff}%)\n${hints.join('\n')}`.trim(),
    'numeric');
}

/* ═══════════════════════════════════════════════════
   TYPE 2: CHEMICAL FORMULA
═══════════════════════════════════════════════════ */
function checkFormula(s, e, partial) {
  const se = parseFormula(s), ee = parseFormula(e);
  if (!se || Object.keys(se.elements).length === 0) {
    return mk(0, false, false, `❌ Cannot parse "${s}" as a chemical formula.\n💡 Examples: H₂SO₄, [Cu(NH₃)₄]²⁺, CuSO₄·5H₂O`, 'formula');
  }

  const all = new Set([...Object.keys(se.elements), ...Object.keys(ee.elements)]);
  const errors = [];
  let correct = 0;

  all.forEach(el => {
    const sc = se.elements[el] || 0, ec = ee.elements[el] || 0;
    if (sc === ec) correct++;
    else errors.push(`${el}: you have ${sc}, need ${ec}`);
  });

  // Check charge if present
  let chargeOk = true;
  if (se.charge !== undefined && ee.charge !== undefined) {
    chargeOk = se.charge === ee.charge;
    if (!chargeOk) errors.push(`Charge: ${se.charge > 0 ? '+'+se.charge : se.charge} vs expected ${ee.charge > 0 ? '+'+ee.charge : ee.charge}`);
  }

  // Check empirical formula (partial credit)
  const empMatch = checkEmpiricalFormula(se.elements, ee.elements);

  if (errors.length === 0 && chargeOk) {
    return mk(1, true, false, '✓ Formula correct!', 'formula');
  }
  if (empMatch && partial) {
    return mk(0.6, false, true, `~ Empirical formula matches but not molecular formula.\nErrors: ${errors.join(', ')}`, 'formula');
  }
  const ps = partial ? (correct / all.size) * 0.65 : 0;
  return mk(ps, false, ps > 0, `❌ Formula errors: ${errors.join(', ')}`, 'formula');
}

function checkEmpiricalFormula(sEls, eEls) {
  const sKeys = Object.keys(sEls).sort(), eKeys = Object.keys(eEls).sort();
  if (sKeys.join() !== eKeys.join()) return false;
  // Check if ratios are equal (same empirical formula)
  const sVals = sKeys.map(k => sEls[k]);
  const eVals = eKeys.map(k => eEls[k]);
  const gcdS = gcd(...sVals), gcdE = gcd(...eVals);
  return sVals.map(v => v/gcdS).join() === eVals.map(v => v/gcdE).join();
}

/* ═══════════════════════════════════════════════════
   TYPE 3: CHEMICAL EQUATION
═══════════════════════════════════════════════════ */
function checkEquation(s, e, partial) {
  const normEq = str => str.replace(/\s/g,'').replace(/\((?:s|aq|g|l|solid|liquid|gas|aqueous)\)/gi,'').toLowerCase();
  const parseEq = str => {
    str = str.replace(/[→⇌=►]+/g,'→').replace(/⇒/g,'→');
    const parts = str.split('→');
    if (parts.length !== 2) return null;
    const parseSide = side => side.split('+').map(x => x.trim()).filter(Boolean).map(x => {
      const m = x.match(/^(\d+)?\s*(.+)$/);
      return { coeff: parseInt(m?.[1] || '1'), f: (m?.[2] || x).trim() };
    });
    return { r: parseSide(parts[0]), p: parseSide(parts[1]) };
  };

  const ps = parseEq(s), pe = parseEq(e);
  if (!ps) return mk(0, false, false, '❌ Cannot parse equation. Use → or ⇌ between reactants and products.', 'equation');
  if (!pe) return mk(0.5, false, true, '~ Equation noted.', 'equation');

  // Check species
  const setEq = (a, b) => {
    const as = a.map(normEq).sort(), bs = b.map(normEq).sort();
    return as.length === bs.length && as.every((x,i) => x === bs[i]);
  };
  const rm = setEq(ps.r.map(x=>x.f), pe.r.map(x=>x.f));
  const pm = setEq(ps.p.map(x=>x.f), pe.p.map(x=>x.f));

  // Check coefficients
  const coeffStr = sp => sp.map(x => `${x.coeff}${normEq(x.f)}`).sort().join(',');
  const cm = coeffStr(ps.r) + ';' + coeffStr(ps.p) === coeffStr(pe.r) + ';' + coeffStr(pe.p);

  // Check atom balance
  const countAtoms = side => {
    let total = {};
    side.forEach(sp => {
      const els = parseFormula(sp.f);
      if (!els) return;
      Object.entries(els.elements).forEach(([el, n]) => {
        total[el] = (total[el] || 0) + n * sp.coeff;
      });
    });
    return total;
  };
  const sa = countAtoms(ps.r), pa = countAtoms(ps.p);
  const ea = countAtoms(pe.r);
  const balanced = Object.keys({ ...sa, ...pa }).every(el => (sa[el] || 0) === (pa[el] || 0));
  const correct_balance = Object.keys({ ...sa, ...ea }).every(el => (sa[el] || 0) === (ea[el] || 0));

  const lines = [
    `${rm ? '✓' : '✗'} Reactants: ${rm ? 'correct' : `check (expected: ${pe.r.map(x=>x.f).join(' + ')})`}`,
    `${pm ? '✓' : '✗'} Products: ${pm ? 'correct' : `check (expected: ${pe.p.map(x=>x.f).join(' + ')})`}`,
    `${balanced ? '✓' : '✗'} Atom balance: ${balanced ? 'balanced' : 'NOT balanced'}`,
    `${cm ? '✓' : '~'} Coefficients: ${cm ? 'correct' : 'check stoichiometry'}`,
  ];

  const score = (rm ? 0.3 : 0) + (pm ? 0.3 : 0) + (balanced ? 0.2 : 0) + (cm ? 0.2 : 0);
  return mk(partial ? score : score >= 1 ? 1 : 0, score >= 0.99, score > 0 && score < 1,
    lines.join('\n'), 'equation');
}

/* ═══════════════════════════════════════════════════
   TYPE 4: ELECTRON CONFIGURATION
═══════════════════════════════════════════════════ */
function checkConfig(s, e, partial) {
  const SUPER_MAP = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
  const expand = str => {
    let ex = str.trim()
      // Convert superscript electrons: 3d⁶ → 3d6
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => SUPER_MAP[c]||c)
      // Handle subscripts in config notation (rare but seen)
      .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, c => '0123456789'['₀₁₂₃₄₅₆₇₈₉'.indexOf(c)])
      // Normalize spaces around orbital notation
      .replace(/([spdf])\s+(\d)/g, '$1$2');
    for (const [k, v] of Object.entries(NOBLE_CORES)) ex = ex.replace(new RegExp(k.replace(/[[\]]/g,'\\$&'),'g'), v);
    return ex;
  };
  const parseConf = str => {
    const ex = expand(str);
    const orbs = {}, re = /(\d)([spdf])(\d+)/g;
    let m, total = 0;
    while ((m = re.exec(ex)) !== null) {
      const key = m[1] + m[2];
      orbs[key] = (orbs[key] || 0) + parseInt(m[3]);
      total += parseInt(m[3]);
    }
    return { orbs, total, valid: Object.keys(orbs).length > 0 };
  };

  const ps = parseConf(s), pe = parseConf(e);
  if (!ps.valid) return mk(0, false, false,
    `❌ Cannot parse "${s.slice(0,40)}" as electron configuration.\n💡 Format: [Ar] 3d⁶ 4s² or 1s² 2s² 2p⁶...`, 'config');

  const diags = [];

  // Check for anomalous config acceptance
  const atomicNum = pe.total; // total electrons = atomic number (for neutral atoms)
  const anomalous = ANOMALOUS_CONFIGS[atomicNum] || [];
  if (anomalous.some(a => expand(a).replace(/\s/g,'') === expand(s).replace(/\s/g,''))) {
    return mk(1, true, false, '✓ Correct! (anomalous configuration recognized)', 'config');
  }

  if (ps.total !== pe.total) {
    if (Math.abs(ps.total - pe.total) === 1) {
      diags.push('💡 Off by 1 electron — check the ion charge (e.g. Fe²⁺ has 2 fewer electrons than Fe).');
    } else if (Math.abs(ps.total - pe.total) === 2) {
      diags.push('💡 Off by 2 electrons — check the ion charge or noble gas core expansion.');
    }
    return mk(0, false, false, `❌ Wrong electron count: ${ps.total} vs expected ${pe.total}.\n${diags.join('\n')}`, 'config');
  }

  const all = new Set([...Object.keys(ps.orbs), ...Object.keys(pe.orbs)]);
  const errors = [];
  let correct = 0;
  all.forEach(k => {
    const sc = ps.orbs[k] || 0, ec = pe.orbs[k] || 0;
    if (sc === ec) correct++;
    else errors.push(`${k}: have ${sc}, need ${ec}`);
  });

  // Check Pauli violation
  const pauliViolation = Object.entries(ps.orbs).some(([k, v]) => {
    const maxOccupancy = {'s':2,'p':6,'d':10,'f':14}[k[1]] || 2;
    return v > maxOccupancy;
  });
  if (pauliViolation) diags.push('⚠ Pauli violation: an orbital is over-occupied.');

  if (errors.length === 0) return mk(1, true, false, '✓ Electron configuration correct!', 'config');
  const score = partial ? (correct / all.size) * 0.7 : 0;
  return mk(score, false, score > 0, `❌ Config errors: ${errors.join(', ')}\n${diags.join('\n')}`, 'config');
}

/* ═══════════════════════════════════════════════════
   TYPE 5: MOLAR MASS
═══════════════════════════════════════════════════ */
function checkMolarMass(s, e, tol) {
  // Calculate expected molar mass from formula
  const calcMM = formula => {
    const els = parseFormula(formula);
    if (!els) return null;
    let mm = 0;
    for (const [el, n] of Object.entries(els.elements)) {
      if (!ELEMENTS[el]) return null;
      mm += ELEMENTS[el] * n;
    }
    return mm;
  };

  const sv = parseFloat(s.replace(/[^\d.]/g, ''));
  if (isNaN(sv)) return mk(0, false, false, `❌ Cannot parse "${s}" as a molar mass.`, 'molar_mass');

  // Try to calculate expected MM from formula
  let ev = parseFloat(e);
  if (isNaN(ev)) {
    const calc = calcMM(e);
    ev = calc;
  }
  if (!ev) return mk(0.5, false, true, '~ Molar mass noted.', 'molar_mass');

  const rel = Math.abs((sv - ev) / ev);
  if (rel <= tol) return mk(1, true, false, `✓ Correct! M = ${sv.toFixed(2)} g/mol`, 'molar_mass');
  if (rel <= tol * 5) return mk(0.5, false, true, `~ Close: you have ${sv.toFixed(2)}, expected ${ev.toFixed(2)} g/mol`, 'molar_mass');
  return mk(0, false, false, `❌ Incorrect M = ${sv.toFixed(2)}, expected M = ${ev.toFixed(2)} g/mol\n💡 Check atomic masses: ${Object.entries(parseFormula(e)?.elements||{}).map(([el,n])=>`${el}(${ELEMENTS[el]?.toFixed(3)||'?'}×${n})`).join(', ')}`, 'molar_mass');
}

/* ═══════════════════════════════════════════════════
   TYPE 6: OXIDATION STATE
═══════════════════════════════════════════════════ */
function checkOxidation(s, e) {
  const parseOS = str => {
    str = str.trim().replace('−','-').replace('–','-');
    const m = str.match(/^([+-]?\d+)(?:\+|-)?$/);
    if (!m) {
      // Try Roman numerals
      const romans = {'I':1,'II':2,'III':3,'IV':4,'V':5,'VI':6,'VII':7,
                      'VIII':8,'-I':-1,'-II':-2,'-III':-3,'0':0};
      return romans[str.toUpperCase()] ?? null;
    }
    return parseInt(m[1]);
  };
  const sv = parseOS(s), ev = parseOS(e);
  if (sv === null) return mk(0, false, false, `❌ Cannot parse "${s}" as an oxidation state. Use integers: +3, -2, 0.`, 'oxidation');
  if (sv === ev) return mk(1, true, false, `✓ Oxidation state ${sv > 0 ? '+'+sv : sv} is correct!`, 'oxidation');
  const diff = Math.abs(sv - ev);
  let diag = '';
  if (diff === 1) diag = '\n💡 Off by 1 — check your electron counting.';
  if (diff === 2) diag = '\n💡 Off by 2 — could be wrong ion (e.g. Fe²⁺ vs Fe³⁺).';
  if (sv === -ev) diag = '\n💡 Sign error! You have the opposite sign.';
  return mk(0, false, false, `❌ Oxidation state: you got ${sv>0?'+'+sv:sv}, expected ${ev>0?'+'+ev:ev}${diag}`, 'oxidation');
}

/* ═══════════════════════════════════════════════════
   TYPE 7: PERCENT COMPOSITION
═══════════════════════════════════════════════════ */
function checkPercent(s, e, tol, partial) {
  const parseP = str => parseFloat(str.replace(/[%\s]/g,'').replace(',','.'));
  const sv = parseP(s), ev = parseP(e);
  if (isNaN(sv)) return mk(0, false, false, `❌ Cannot parse "${s}" as a percentage.`, 'percent');
  if (isNaN(ev)) return mk(0.5, false, true, '~ Percentage noted.', 'percent');
  const rel = Math.abs(sv - ev) / Math.abs(ev || 1);
  if (rel <= tol) return mk(1, true, false, `✓ Correct! ${sv.toFixed(2)}%`, 'percent');
  if (partial && rel <= tol * 5) return mk(0.5, false, true, `~ Close: ${sv.toFixed(2)}% vs ${ev.toFixed(2)}%`, 'percent');
  return mk(0, false, false, `❌ ${sv.toFixed(2)}% ≠ ${ev.toFixed(2)}% (off by ${Math.abs(sv-ev).toFixed(2)}%)`, 'percent');
}

/* ═══════════════════════════════════════════════════
   TYPE 8: IUPAC NAME
═══════════════════════════════════════════════════ */
function checkIUPAC(s, e, keywords, cs) {
  const sn = cs ? s : s.toLowerCase();
  const en = cs ? e : e.toLowerCase();
  // Direct match
  if (sn.trim() === en.trim()) return mk(1, true, false, '✓ Correct IUPAC name!', 'iupac');
  // Remove common formatting differences
  const clean = str => str.replace(/[-\s]+/g,'-').replace(/\s+/g,'').toLowerCase();
  if (clean(s) === clean(e)) return mk(1, true, false, '✓ Correct! (formatting variation)', 'iupac');
  // Keyword scoring
  if (keywords.length) {
    const matched = keywords.filter(k => sn.includes(cs ? k : k.toLowerCase()));
    if (matched.length === keywords.length) return mk(1, true, false, '✓ All key terms present!', 'iupac');
    if (matched.length > 0) {
      const fb = keywords.map(k => `${sn.includes(cs?k:k.toLowerCase())?'✓':'✗'} "${k}"`).join('\n');
      return mk(matched.length/keywords.length*0.7, false, true, `~ Partial:\n${fb}`, 'iupac');
    }
  }
  // Levenshtein similarity
  const sim = 1 - levenshtein(sn.trim(), en.trim()) / Math.max(sn.length, en.length, 1);
  if (sim > 0.85) return mk(0.9, false, true, `~ Very close IUPAC name (sim: ${(sim*100).toFixed(0)}%). Check spelling.`, 'iupac');
  if (sim > 0.65) return mk(0.5, false, true, `~ Partially correct IUPAC name.`, 'iupac');
  return mk(0, false, false, `❌ IUPAC name not matching. Expected: "${e}"`, 'iupac');
}

/* ═══════════════════════════════════════════════════
   TYPE 9: MULTI-VALUE (semicolon separated)
═══════════════════════════════════════════════════ */
function checkMulti(s, e, tol, partial) {
  const ss = s.split(';').map(x => x.trim()).filter(Boolean);
  const es = e.split(';').map(x => x.trim()).filter(Boolean);
  if (ss.length !== es.length) {
    return mk(0, false, false,
      `❌ Expected ${es.length} values separated by ";", got ${ss.length}.\n💡 Format: val1; val2; val3`, 'multi');
  }
  const results = ss.map((sv, i) => {
    const t = detectType(sv, es[i]);
    return check(sv, es[i], { tolerance: tol, type: t, partialCredit: partial });
  });
  const score = results.reduce((a, r) => a + r.score, 0) / results.length;
  const fb = results.map((r, i) => `(${i+1}) ${r.feedback.split('\n')[0]}`).join('\n');
  return mk(score, results.every(r => r.correct), !results.every(r => r.correct) && score > 0, fb, 'multi');
}

/* ═══════════════════════════════════════════════════
   TYPE 10: NUMERIC RANGE  e.g. "280 – 320 K"
═══════════════════════════════════════════════════ */
function checkRange(s, e) {
  const parseRange = str => {
    const m = str.match(/(-?[\d.]+)\s*[–\-to]+\s*(-?[\d.]+)/);
    return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
  };
  const sRange = parseRange(s), eRange = parseRange(e);
  if (!sRange) {
    // student gave single value — check if it's in expected range
    const sv = parseFloat(s);
    if (isNaN(sv)) return mk(0, false, false, `❌ Expected a range like "280–320 K".`, 'range');
    if (eRange && sv >= eRange[0] && sv <= eRange[1]) return mk(1, true, false, `✓ ${sv} is within the expected range ${eRange[0]}–${eRange[1]}`, 'range');
    if (eRange) return mk(0, false, false, `❌ ${sv} is outside ${eRange[0]}–${eRange[1]}`, 'range');
  }
  if (!eRange) return mk(0.5, false, true, '~ Range noted.', 'range');
  // Both are ranges — check overlap
  const overlapMin = Math.max(sRange[0], eRange[0]);
  const overlapMax = Math.min(sRange[1], eRange[1]);
  if (overlapMin <= overlapMax) return mk(1, true, false, `✓ Range overlaps correctly.`, 'range');
  return mk(0, false, false, `❌ Range ${sRange[0]}–${sRange[1]} doesn't include expected ${eRange[0]}–${eRange[1]}`, 'range');
}

/* ═══════════════════════════════════════════════════
   TYPE 11: SELECT / MULTIPLE CHOICE
═══════════════════════════════════════════════════ */
function checkSelect(s, e, cs) {
  const sn = cs ? s.trim() : s.trim().toLowerCase();
  const en = cs ? e.trim() : e.trim().toLowerCase();
  if (sn === en) return mk(1, true, false, `✓ Correct! "${s.trim()}"`, 'select');
  // Handle "A" vs "a" or "(A)" vs "A"
  const cleanOpt = str => str.replace(/[()\.]/g,'').trim().toLowerCase();
  if (cleanOpt(s) === cleanOpt(e)) return mk(1, true, false, '✓ Correct!', 'select');
  return mk(0, false, false, `❌ Incorrect option. You chose "${s.trim()}", correct is "${e.trim()}".`, 'select');
}

/* ═══════════════════════════════════════════════════
   TYPE 12: TEXT / KEYWORDS
═══════════════════════════════════════════════════ */
function checkText(s, e, keywords, cs, partial) {
  const sl = cs ? s : s.toLowerCase();
  const el = cs ? e : e.toLowerCase();
  if (sl.trim() === el.trim()) return mk(1, true, false, '✓ Correct!', 'text');
  if (!keywords.length) {
    const sim = 1 - levenshtein(sl.trim(), el.trim()) / Math.max(sl.length, el.length, 1);
    if (sim > 0.92) return mk(1, true, false, '✓ Correct (minor variation).', 'text');
    if (sim > 0.72) return mk(0.6, false, true, `~ Close. Similarity: ${(sim*100).toFixed(0)}%.`, 'text');
    return mk(0, false, false, '❌ Answer does not match.', 'text');
  }
  const matched = keywords.filter(k => sl.includes(cs ? k : k.toLowerCase()));
  const score = partial ? matched.length / keywords.length : matched.length === keywords.length ? 1 : 0;
  const fb = keywords.map(k => `${sl.includes(cs?k:k.toLowerCase())?'✓':'✗'} ${k}`).join('\n');
  return mk(score, matched.length === keywords.length, matched.length > 0 && matched.length < keywords.length, fb, 'text');
}

function checkFuzzy(s, e) {
  const sim = 1 - levenshtein(normalize(s), normalize(e)) / Math.max(s.length, e.length, 1);
  if (sim > 0.92) return mk(1, true, false, '✓ Correct.', 'fuzzy');
  return mk(0, false, false, '❌ Does not match expected answer.', 'fuzzy');
}

/* ═══════════════════════════════════════════════════
   PARSERS
═══════════════════════════════════════════════════ */
function parseNum(str) {
  let s = str.trim()
    // Handle scientific notation variants: 6.022×10²³, 6.022·10^23, 6.022e23
    .replace(/[×x·]\s*10\s*[\^]?\s*([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺−\-]?[⁰¹²³⁴⁵⁶⁷⁸⁹\d]+)/gi, (_, e) => {
      const sup = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+'};
      const converted = e.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, c => sup[c]||c);
      return `e${converted.replace(/[−\u2212]/g,'-')}`;
    })
    .replace(/[×x·]\s*10\s*\^?\s*([−\-]?\d+)/gi, (_, e) => `e${e.replace(/[−\u2212]/g,'-')}`)
    .replace(/[−\u2212\u2013\u2212]/g, '-')
    .replace(/[°℃]$/i, '')   // strip degree symbols from end
    .replace(/\s+/g, ' ');
  
  const m = s.match(/^(-?[\d,.]+(?:[eE][+-]?\d+)?)(?:\s*(.+))?$/);
  if (!m) return null;
  const value = parseFloat(m[1].replace(/,/g,''));
  if (isNaN(value)) return null;
  const unit = (m[2] || '').trim().toLowerCase().replace(/\s+/g,'');
  
  // Count significant figures
  const numStr = m[1].replace(/,/g,'');
  const sigFigs = countSigFigs(numStr);
  
  return { value, unit: unit || null, sigFigs };
}

function countSigFigs(str) {
  // Remove leading zeros and decimal point
  const clean = str.replace(/^-/, '').replace(/^0+\./, '0.').replace(/\./,'');
  const significant = clean.replace(/^0+/, '');
  return significant.length || 1;
}

function toSI(v, unit) {
  const u = unit.toLowerCase().replace(/°/,'').replace(/\s/g,'');
  if (u === 'celsius' || u === 'c' || u === '°c') return v + 273.15;
  if (u === 'k' || u === 'kelvin') return v;
  if (UNITS[u] !== undefined) return v * UNITS[u];
  // Try compound units like mol/l, g/mol
  const parts = u.split('/');
  if (parts.length === 2 && UNITS[parts[0]] && UNITS[parts[1]]) {
    return v * (UNITS[parts[0]] / UNITS[parts[1]]);
  }
  return null;
}

function parseFormula(str) {
  if (!str || typeof str !== 'string') return null;
  let s = str.replace(/\s/g,'')
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, c => '0123456789'['₀₁₂₃₄₅₆₇₈₉'.indexOf(c)])
    .replace(/[²³⁴⁵⁶⁷⁸⁹¹⁰]+(?=[A-Z])/g, '') // remove isotope mass numbers like ²³⁵U → U
    .replace(/^\d+_?\d*\s*/,'')              // remove leading mass number like "235U" → "U"
    .replace(/\((?:s|aq|g|l|solid|liquid|gas|aqueous)\)/gi,'')
    .replace(/·/g,'·'); // keep hydrate dots

  // Parse charge if present
  let charge = undefined;
  const chargeMatch = s.match(/([²³⁴⁵]?[+-]?\d*[+-])$/);
  if (chargeMatch) {
    const cs = chargeMatch[1];
    charge = cs === '+' ? 1 : cs === '-' ? -1 : parseInt(cs.replace(/[²³⁴⁵]/g,'').replace(/\+/,'+'));
    s = s.slice(0, -chargeMatch[1].length);
  }
  // Remove brackets like [Fe(CN)₆]³⁻
  s = s.replace(/^\[|\]$/g,'');

  // Expand brackets iteratively
  for (let iter = 0; iter < 5; iter++) {
    const prev = s;
    s = s.replace(/\(([^()]+)\)(\d+)/g, (_, inner, n) =>
      inner.replace(/([A-Z][a-z]?)(\d*)/g, (_m, el, c) => el + (parseInt(c||'1') * parseInt(n)))
    );
    if (s === prev) break;
  }
  // Handle hydrates like ·5H₂O
  s = s.replace(/·(\d+)([A-Z])/g, (_, n, el) => el.repeat(parseInt(n)));

  const elements = {};
  const re = /([A-Z][a-z]?)(\d*)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (!m[1].match(/^[A-Z][a-z]?$/)) continue;
    elements[m[1]] = (elements[m[1]] || 0) + parseInt(m[2] || '1');
  }
  return { elements, charge };
}

function gcd(a, ...rest) {
  const g = (x, y) => y === 0 ? x : g(y, x % y);
  return rest.length ? g(a, gcd(...rest)) : a;
}

function normalize(s) {
  return s.toLowerCase().replace(/\s+/g,' ').trim().replace(/[^\w\s]/g,'');
}

function fmtNum(n) {
  if (Math.abs(n) < 0.001 || Math.abs(n) > 99999) return n.toExponential(4);
  return parseFloat(n.toPrecision(6)).toString();
}

function levenshtein(a, b) {
  if (a.length > 300) a = a.slice(0, 300);
  if (b.length > 300) b = b.slice(0, 300);
  const m = a.length, n = b.length;
  const dp = Array.from({length:m+1}, (_,i) => Array.from({length:n+1}, (_,j) => i===0?j:j===0?i:0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i-1] === b[j-1] ? dp[i-1][j-1] : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
  return dp[m][n];
}

function mk(score, correct, partial, feedback, type = 'unknown') {
  return { score, correct, partial, feedback: (feedback || '').trim(), type, scorePercent: Math.round(score*100) };
}

/* ── PUBLIC API ── */
return {
  check,
  detectType,
  parseFormula,
  parseNum,
  checkNumeric,
  checkFormula,
  checkEquation,
  checkConfig,
  checkMolarMass,
  checkOxidation,
  checkPercent,
  checkIUPAC,
  checkMulti,
  calculateMolarMass: formula => {
    const els = parseFormula(formula);
    if (!els) return null;
    let mm = 0;
    for (const [el, n] of Object.entries(els.elements)) {
      if (!ELEMENTS[el]) return null;
      mm += ELEMENTS[el] * n;
    }
    return Math.round(mm * 1000) / 1000;
  },
  ELEMENTS,
  VERSION: '2.1.0',
};
})();

window.ChemChecker = ChemChecker;
