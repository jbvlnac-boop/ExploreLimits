/**
 * ExploreLimits Chemistry Answer Checker
 * ════════════════════════════════════════════════════════════════════
 * Standalone module — no dependencies.
 * 
 * Usage:
 *   const result = ChemChecker.check(studentAnswer, expectedAnswer, config);
 *   // result: { score, correct, partial, feedback, breakdown, expected }
 * 
 * Answer types detected automatically:
 *   'numeric'   — "1.234 kJ/mol", "-273.15 °C", "6.022e23"
 *   'formula'   — "H2O", "Fe2O3", "CuSO4·5H2O", "[Cu(NH3)4]2+"
 *   'equation'  — "2H2 + O2 → 2H2O"
 *   'config'    — "1s2 2s2 2p6", "[Ar] 3d5 4s1"
 *   'multi'     — multiple values separated by ;
 *   'text'      — keyword-matched explanation
 */

const ChemChecker = (() => {
  'use strict';

  // ══════════════════════════════════════════════════════════════════
  // UNIT CONVERSION TABLE (everything → SI base)
  // ══════════════════════════════════════════════════════════════════
  const UNIT_FACTORS = {
    // Energy
    'j':1, 'kj':1e3, 'mj':1e6, 'cal':4.184, 'kcal':4184,
    'ev':1.60218e-19, 'kev':1.60218e-16,
    // Pressure
    'pa':1, 'kpa':1e3, 'mpa':1e6, 'atm':101325, 'bar':1e5,
    'mmhg':133.322, 'torr':133.322, 'psi':6894.76,
    // Temperature — handled separately (offset units)
    'k':1, '°c':'celsius', '°f':'fahrenheit', 'c':'celsius',
    // Volume
    'l':0.001, 'ml':1e-6, 'cm3':1e-6, 'm3':1, 'dm3':0.001,
    // Concentration
    'mol/l':1, 'm':1, 'mm':0.001, 'μm':1e-6, 'nm':1e-9,
    // Amount
    'mol':1, 'mmol':0.001, 'μmol':1e-6,
    // Mass
    'g':0.001, 'kg':1, 'mg':1e-6, 'μg':1e-9,
    // Time
    's':1, 'min':60, 'h':3600, 'ms':0.001,
    // Charge
    'c':1,
    // Electric potential
    'v':1, 'mv':0.001,
    // Frequency
    'hz':1, 'khz':1e3, 'mhz':1e6,
    // Length
    'm':1, 'cm':0.01, 'mm':0.001, 'nm':1e-9, 'pm':1e-12, 'Å':1e-10, 'a':1e-10,
  };

  const TEMPERATURE_OFFSETS = {
    'celsius': { toK: (v) => v + 273.15, fromK: (v) => v - 273.15 },
    'fahrenheit': { toK: (v) => (v - 32) * 5/9 + 273.15, fromK: (v) => (v - 273.15) * 9/5 + 32 }
  };

  // Elements for formula parsing
  const ELEMENT_SYMBOLS = new Set([
    'H','He','Li','Be','B','C','N','O','F','Ne',
    'Na','Mg','Al','Si','P','S','Cl','Ar','K','Ca',
    'Sc','Ti','V','Cr','Mn','Fe','Co','Ni','Cu','Zn',
    'Ga','Ge','As','Se','Br','Kr','Rb','Sr','Y','Zr',
    'Nb','Mo','Tc','Ru','Rh','Pd','Ag','Cd','In','Sn',
    'Sb','Te','I','Xe','Cs','Ba','La','Ce','Pr','Nd',
    'Pm','Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb',
    'Lu','Hf','Ta','W','Re','Os','Ir','Pt','Au','Hg',
    'Tl','Pb','Bi','Po','At','Rn','Fr','Ra','Ac','Th',
    'Pa','U','Np','Pu','Am','Cm','Bk','Cf','Es','Fm'
  ]);

  // Electron configuration exceptions (ground state anomalies)
  const CONFIG_EXCEPTIONS = {
    24: '1s2 2s2 2p6 3s2 3p6 3d5 4s1',   // Cr
    29: '1s2 2s2 2p6 3s2 3p6 3d10 4s1',  // Cu
    42: '[Kr] 4d5 5s1',                    // Mo
    47: '[Kr] 4d10 5s1',                   // Ag
    79: '[Xe] 4f14 5d10 6s1',              // Au
    78: '[Xe] 4f14 5d9 6s1',               // Pt
    46: '[Kr] 4d10',                        // Pd
  };

  // Noble gas cores
  const NOBLE_GAS_CORES = {
    '[He]': '1s2',
    '[Ne]': '1s2 2s2 2p6',
    '[Ar]': '1s2 2s2 2p6 3s2 3p6',
    '[Kr]': '1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6',
    '[Xe]': '1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6 4d10 5s2 5p6',
    '[Rn]': '1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6 4d10 4f14 5s2 5p6 5d10 6s2 6p6'
  };

  // ══════════════════════════════════════════════════════════════════
  // MAIN ENTRY POINT
  // ══════════════════════════════════════════════════════════════════
  function check(studentRaw, expectedRaw, config = {}) {
    const {
      tolerance = 0.02,         // ±2% for numeric
      sigfigs = null,           // null = don't check, or number
      requireUnits = false,     // flag if units must be present
      acceptedForms = [],       // array of additional acceptable answers
      keywords = [],            // required keywords for text answers
      type = null,              // force type ('numeric'|'formula'|'equation'|'config'|'text'|'multi')
      partialCredit = true,     // allow partial credit
      caseSensitive = false,
      strictBalance = true,     // for equations: must be balanced
      requirePhase = false,     // for equations: require (s)(aq) etc.
    } = config;

    const student = studentRaw?.toString().trim() || '';
    const expected = expectedRaw?.toString().trim() || '';

    if (!student) {
      return makeResult(0, false, false, 'No answer provided.', null, expected);
    }

    // Check accepted alternative forms first
    if (acceptedForms.length > 0) {
      const altMatch = acceptedForms.some(form =>
        normalizeText(form) === normalizeText(student)
      );
      if (altMatch) return makeResult(1, true, false, 'Correct! (alternative form)', null, expected);
    }

    // Detect or use forced type
    const detectedType = type || detectType(student, expected);

    let result;
    switch(detectedType) {
      case 'numeric':
        result = checkNumeric(student, expected, { tolerance, sigfigs, requireUnits, partialCredit });
        break;
      case 'formula':
        result = checkFormula(student, expected, { partialCredit, requirePhase });
        break;
      case 'equation':
        result = checkEquation(student, expected, { partialCredit, strictBalance, requirePhase });
        break;
      case 'config':
        result = checkConfig(student, expected, { partialCredit });
        break;
      case 'multi':
        result = checkMulti(student, expected, { tolerance, partialCredit });
        break;
      case 'text':
        result = checkText(student, expected, { keywords, caseSensitive, partialCredit });
        break;
      default:
        result = checkFuzzyText(student, expected);
    }

    result.type = detectedType;
    return result;
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE DETECTION
  // ══════════════════════════════════════════════════════════════════
  function detectType(student, expected) {
    const s = student.toLowerCase();
    const e = expected.toLowerCase();
    const combined = s + ' ' + e;

    // Multi: separated by semicolons or commas with multiple values
    if (s.includes(';') || (s.match(/,\s*[-\d]/) && s.split(',').length > 2)) return 'multi';

    // Electron configuration
    if (/\d[spdf]\d/.test(s) || /\[(?:he|ne|ar|kr|xe|rn)\]/i.test(s)) return 'config';

    // Chemical equation: contains → or = with multiple species
    if (/→|→|\u2192|→|=/.test(s) && /[A-Z][a-z]?\d*/.test(s)) return 'equation';
    if (/→|→|\u2192|→|=/.test(e) && /[A-Z][a-z]?\d*/.test(e)) return 'equation';

    // Chemical formula: uppercase start, element symbols pattern, but no →
    const formulaPattern = /^[\[\(]?[A-Z][a-z]?[\d\+\-\[\]\(\)·]*/;
    const hasNumber = /\d/.test(s);
    const hasElements = /[A-Z][a-z]?/.test(s);
    if (formulaPattern.test(student) && hasElements && !s.includes(' ') && hasNumber) return 'formula';
    if (formulaPattern.test(student) && hasElements && !s.includes(' ') && !isNaN(parseFloat(s)) === false) return 'formula';

    // Numeric: starts with digit or minus sign, may have units
    if (/^-?[\d\.]+(?:\s*[×x]\s*10\^?[-\d]+)?(?:\s*[a-zA-Z\/°·\^²³]+)?$/.test(s.replace(/\s+/g,' ').trim())) return 'numeric';
    if (/^-?[\d\.]+e[-+]?\d+/.test(s)) return 'numeric';

    // Text/keyword
    return 'text';
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE 1: NUMERIC CHECKER
  // ══════════════════════════════════════════════════════════════════
  function checkNumeric(student, expected, opts) {
    const { tolerance, sigfigs, requireUnits, partialCredit } = opts;
    const parsed_s = parseNumericAnswer(student);
    const parsed_e = parseNumericAnswer(expected);

    const feedback = [];
    const breakdown = {};

    if (parsed_s === null) {
      return makeResult(0, false, false,
        `Could not parse "${student}" as a number. Check your format.`,
        { hint: 'Example: 1.234 kJ/mol or -273.15 °C or 6.022×10²³' },
        expected
      );
    }

    // Convert both to same SI unit if possible
    let sv = parsed_s.value;
    let ev = parsed_e.value;
    let conversionNote = '';

    if (parsed_s.unit && parsed_e.unit) {
      const sv_si = toSI(parsed_s.value, parsed_s.unit);
      const ev_si = toSI(parsed_e.value, parsed_e.unit);
      if (sv_si !== null && ev_si !== null) {
        sv = sv_si;
        ev = ev_si;
        if (parsed_s.unit !== parsed_e.unit) {
          conversionNote = ` (converted: ${formatNum(sv_si)} ${parsed_e.unit})`;
        }
      }
    }

    // Check units present
    if (requireUnits && !parsed_s.unit) {
      feedback.push('⚠ Units are missing from your answer.');
    }

    // Check units match (warn if different family)
    if (parsed_s.unit && parsed_e.unit && !unitsCompatible(parsed_s.unit, parsed_e.unit)) {
      feedback.push(`⚠ Unit mismatch: you used "${parsed_s.unit}", expected "${parsed_e.unit}"`);
    }

    // Core value check
    if (ev === 0) {
      const isZero = Math.abs(sv) < 1e-10;
      if (isZero) {
        breakdown.value = { correct: true };
        feedback.push('✓ Value is correct (zero).');
        return makeResult(1, true, false, feedback.join('\n'), breakdown, expected);
      } else {
        breakdown.value = { correct: false };
        return makeResult(0, false, false,
          `✗ Expected 0, got ${formatNum(sv)}`, breakdown, expected);
      }
    }

    const relErr = Math.abs((sv - ev) / ev);
    const absErr = Math.abs(sv - ev);

    let score = 0;
    let correct = false;
    let partial = false;

    if (relErr <= tolerance) {
      score = 1; correct = true;
      feedback.push(`✓ Correct!${conversionNote} (within ${(tolerance*100).toFixed(0)}% tolerance)`);
      breakdown.value = { correct: true, relErr: relErr * 100 };
    } else if (partialCredit && relErr <= tolerance * 5) {
      score = 0.5; partial = true;
      feedback.push(`~ Close, but off by ${(relErr*100).toFixed(1)}%.${conversionNote}`);
      breakdown.value = { correct: false, close: true, relErr: relErr * 100 };
    } else {
      score = 0;
      feedback.push(`✗ Incorrect. Your answer: ${formatNum(sv)}${conversionNote}, Expected: ${formatNum(ev)}`);
      // Diagnose common errors
      const diagnoses = diagnoseNumericError(sv, ev);
      diagnoses.forEach(d => feedback.push(d));
      breakdown.value = { correct: false, relErr: relErr * 100, absErr };
    }

    // Significant figures check
    if (sigfigs !== null && parsed_s.sigfigs !== null) {
      const sfDiff = Math.abs(parsed_s.sigfigs - sigfigs);
      breakdown.sigfigs = { yours: parsed_s.sigfigs, expected: sigfigs };
      if (sfDiff === 0) {
        feedback.push(`✓ Significant figures correct (${sigfigs} s.f.)`);
      } else if (sfDiff <= 1) {
        feedback.push(`⚠ Sig figs: you gave ${parsed_s.sigfigs}, expected ${sigfigs}.`);
        if (score === 1) score = 0.9; // small penalty
      } else {
        feedback.push(`✗ Sig figs: you gave ${parsed_s.sigfigs}, expected ${sigfigs}.`);
        if (score === 1) score = 0.75;
      }
    }

    return makeResult(score, correct, partial, feedback.join('\n'), breakdown, expected);
  }

  function diagnoseNumericError(sv, ev) {
    const hints = [];
    // Sign flip
    if (Math.abs(sv + ev) / Math.abs(ev) < 0.02) hints.push('💡 Hint: You may have the sign wrong (your answer = −expected).');
    // Off by factor 1000 (unit error: kJ vs J)
    if (Math.abs(sv * 1000 - ev) / Math.abs(ev) < 0.02) hints.push('💡 Possible unit error: your answer × 1000 = expected (kJ vs J?)');
    if (Math.abs(sv / 1000 - ev) / Math.abs(ev) < 0.02) hints.push('💡 Possible unit error: your answer ÷ 1000 = expected (J vs kJ?)');
    // Off by factor R (missing gas constant)
    if (Math.abs(sv * 8.314 - ev) / Math.abs(ev) < 0.05) hints.push('💡 Did you forget to multiply by R (8.314 J/mol·K)?');
    // Off by Faraday constant
    if (Math.abs(sv * 96485 - ev) / Math.abs(ev) < 0.05) hints.push('💡 Did you forget to multiply by Faraday constant F (96485 C/mol)?');
    // Off by Avogadro
    if (Math.abs(sv * 6.022e23 - ev) / Math.abs(ev) < 0.05) hints.push('💡 Did you forget to multiply by Avogadro\'s number?');
    // Temperature: forgot K to °C
    if (Math.abs(sv - 273.15 - ev) / Math.abs(ev) < 0.02) hints.push('💡 Did you forget to convert K → °C (subtract 273.15)?');
    if (Math.abs(sv + 273.15 - ev) / Math.abs(ev) < 0.02) hints.push('💡 Did you forget to convert °C → K (add 273.15)?');
    return hints;
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE 2: CHEMICAL FORMULA CHECKER
  // ══════════════════════════════════════════════════════════════════
  function checkFormula(student, expected, opts) {
    const { partialCredit, requirePhase } = opts;
    const parsed_s = parseFormula(student);
    const parsed_e = parseFormula(expected);
    const feedback = [];
    const breakdown = {};

    if (!parsed_s.valid) {
      return makeResult(0, false, false,
        `Could not parse "${student}" as a chemical formula.`,
        { hint: 'Example: H2O, CuSO4, [Cu(NH3)4]2+, Fe3O4' }, expected);
    }

    // Compare element composition
    const match = formulasEqual(parsed_s, parsed_e);
    breakdown.composition = { yours: parsed_s.elements, expected: parsed_e.elements };

    if (match.exact) {
      // Check charge
      if (parsed_s.charge !== parsed_e.charge) {
        feedback.push(`⚠ Composition is correct but charge is wrong: you have ${formatCharge(parsed_s.charge)}, expected ${formatCharge(parsed_e.charge)}.`);
        const score = partialCredit ? 0.7 : 0;
        return makeResult(score, false, partialCredit, feedback.join('\n'), breakdown, expected);
      }
      // Check phase
      if (requirePhase && parsed_s.phase !== parsed_e.phase) {
        const msg = parsed_e.phase ?
          `⚠ Phase label wrong: expected (${parsed_e.phase}), got ${parsed_s.phase ? '(' + parsed_s.phase + ')' : 'none'}.` :
          '✓ Formula correct.';
        feedback.push(msg);
        const score = parsed_e.phase ? (partialCredit ? 0.85 : 0) : 1;
        return makeResult(score, !parsed_e.phase || parsed_s.phase === parsed_e.phase, false, feedback.join('\n'), breakdown, expected);
      }
      feedback.push('✓ Correct formula!');
      return makeResult(1, true, false, feedback.join('\n'), breakdown, expected);
    }

    if (match.empiricalMatch) {
      feedback.push(`⚠ Empirical formula is correct, but molecular formula differs.`);
      feedback.push(`  Your formula: ${student}, Expected: ${expected}`);
      return makeResult(partialCredit ? 0.6 : 0, false, partialCredit, feedback.join('\n'), breakdown, expected);
    }

    // Element-by-element diff
    const allElements = new Set([...Object.keys(parsed_s.elements), ...Object.keys(parsed_e.elements)]);
    const errors = [];
    let correctElements = 0;
    allElements.forEach(el => {
      const sc = parsed_s.elements[el] || 0;
      const ec = parsed_e.elements[el] || 0;
      if (sc === ec) {
        correctElements++;
      } else if (sc === 0) {
        errors.push(`Missing ${el}`);
      } else if (ec === 0) {
        errors.push(`Extra ${el}${sc > 1 ? sc : ''}`);
      } else {
        errors.push(`${el}: have ${sc}, need ${ec}`);
      }
    });

    const totalElements = allElements.size;
    const partScore = partialCredit ? correctElements / totalElements * 0.5 : 0;
    feedback.push(`✗ Formula incorrect. Issues: ${errors.join(', ')}.`);
    return makeResult(partScore, false, partScore > 0, feedback.join('\n'), breakdown, expected);
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE 3: CHEMICAL EQUATION CHECKER
  // ══════════════════════════════════════════════════════════════════
  function checkEquation(student, expected, opts) {
    const { partialCredit, strictBalance, requirePhase } = opts;
    const feedback = [];
    const breakdown = {};

    const parsed_s = parseEquation(student);
    const parsed_e = parseEquation(expected);

    if (!parsed_s.valid) {
      return makeResult(0, false, false,
        `Cannot parse "${student}" as a chemical equation. Use → or = between reactants and products.`,
        { hint: 'Example: 2H2 + O2 → 2H2O or Zn + 2HCl → ZnCl2 + H2↑' }, expected);
    }

    // Check balance
    const balance_s = checkBalance(parsed_s);
    const balance_e = checkBalance(parsed_e);
    breakdown.balance = balance_s;

    if (strictBalance && !balance_s.balanced) {
      feedback.push('✗ Your equation is NOT balanced!');
      balance_s.errors.forEach(e => feedback.push(`  ${e}`));
      // Still check if products are correct (partial credit)
    }

    // Compare species
    const speciesMatch = compareEquationSpecies(parsed_s, parsed_e);
    breakdown.species = speciesMatch;

    let score = 0;
    const components = [
      { key: 'reactants', weight: 0.3, match: speciesMatch.reactantsMatch },
      { key: 'products', weight: 0.3, match: speciesMatch.productsMatch },
      { key: 'coefficients', weight: 0.2, match: speciesMatch.coeffsMatch },
      { key: 'balance', weight: 0.2, match: balance_s.balanced },
    ];

    if (requirePhase) {
      // Adjust for phase labels
    }

    components.forEach(c => {
      if (c.match) score += c.weight;
      feedback.push(`${c.match ? '✓' : '✗'} ${c.key.charAt(0).toUpperCase() + c.key.slice(1)}: ${c.match ? 'correct' : 'incorrect'}`);
    });

    if (score >= 0.99) {
      return makeResult(1, true, false, '✓ Equation correct and balanced!', breakdown, expected);
    }
    if (!partialCredit && score < 1) score = 0;
    return makeResult(score, false, score > 0.4, feedback.join('\n'), breakdown, expected);
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE 4: ELECTRON CONFIGURATION CHECKER
  // ══════════════════════════════════════════════════════════════════
  function checkConfig(student, expected, opts) {
    const { partialCredit } = opts;
    const feedback = [];
    const breakdown = {};

    const parsed_s = parseConfig(student);
    const parsed_e = parseConfig(expected);

    if (!parsed_s.valid) {
      return makeResult(0, false, false,
        `Cannot parse "${student}" as an electron configuration.`,
        { hint: 'Example: 1s2 2s2 2p6 or [Ar] 3d10 4s1' }, expected);
    }

    // Compare orbital maps
    const s_orbs = parsed_s.orbitals;
    const e_orbs = parsed_e.orbitals;

    breakdown.totalElectrons = { yours: parsed_s.total, expected: parsed_e.total };
    breakdown.orbitals = { yours: s_orbs, expected: e_orbs };

    // Check total electrons first
    if (parsed_s.total !== parsed_e.total) {
      feedback.push(`✗ Wrong total electron count: you have ${parsed_s.total}, expected ${parsed_e.total}.`);
      if (Math.abs(parsed_s.total - parsed_e.total) === 1) {
        feedback.push('💡 Off by one electron — check the charge (ion vs neutral atom).');
      }
      return makeResult(0, false, false, feedback.join('\n'), breakdown, expected);
    }

    // Check for anomalous configuration (Cr, Cu etc.)
    const isException = Object.values(CONFIG_EXCEPTIONS)
      .some(exc => parseConfig(exc).total === parsed_e.total);
    if (isException && !configsEqual(s_orbs, e_orbs)) {
      feedback.push('⚠ This is an anomalous configuration (Cr, Cu, etc.)');
      feedback.push(`  Your config: ${student}`);
      feedback.push(`  Expected: ${expected}`);
      feedback.push('💡 Remember: half-filled (d⁵) and fully-filled (d¹⁰) subshells are especially stable.');
    }

    if (configsEqual(s_orbs, e_orbs)) {
      feedback.push('✓ Electron configuration is correct!');
      // Check notation format
      if (parsed_s.hasCore !== parsed_e.hasCore) {
        feedback.push('(Note: abbreviated core notation is also acceptable)');
      }
      return makeResult(1, true, false, feedback.join('\n'), breakdown, expected);
    }

    // Find differences
    const allOrbs = new Set([...Object.keys(s_orbs), ...Object.keys(e_orbs)]);
    const orbErrors = [];
    let correct = 0;
    allOrbs.forEach(orb => {
      const sc = s_orbs[orb] || 0;
      const ec = e_orbs[orb] || 0;
      if (sc === ec) correct++;
      else orbErrors.push(`${orb}: have ${sc}, need ${ec}`);
    });

    feedback.push(`✗ Configuration incorrect.`);
    orbErrors.forEach(e => feedback.push(`  ${e}`));

    // Check Aufbau order
    const aufbauOk = checkAufbau(s_orbs);
    if (!aufbauOk) feedback.push('⚠ Aufbau principle violated — check filling order.');

    // Check Pauli/Hund
    const hund = checkMaxOccupancy(s_orbs);
    if (!hund) feedback.push('⚠ Pauli exclusion principle violated — max 2e per orbital.');

    const score = partialCredit ? (correct / allOrbs.size * 0.7) : 0;
    return makeResult(score, false, score > 0, feedback.join('\n'), breakdown, expected);
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE 5: TEXT / KEYWORD CHECKER
  // ══════════════════════════════════════════════════════════════════
  function checkText(student, expected, opts) {
    const { keywords, caseSensitive, partialCredit } = opts;
    const feedback = [];
    const breakdown = { keywords: {} };
    const s = caseSensitive ? student : student.toLowerCase();
    const e = caseSensitive ? expected : expected.toLowerCase();

    // Exact match first
    if (s === e || levenshtein(s, e) <= 2) {
      return makeResult(1, true, false, '✓ Correct!', breakdown, expected);
    }

    // Keyword check
    const requiredKws = keywords.length > 0 ? keywords : extractKeywords(expected);
    let matched = 0;
    requiredKws.forEach(kw => {
      const kw_n = caseSensitive ? kw : kw.toLowerCase();
      const found = s.includes(kw_n);
      breakdown.keywords[kw] = found;
      if (found) {
        matched++;
        feedback.push(`✓ Key concept: "${kw}"`);
      } else {
        feedback.push(`✗ Missing: "${kw}"`);
      }
    });

    if (requiredKws.length === 0) {
      return makeResult(0.5, false, true, '~ Answer noted — manual review recommended.', breakdown, expected);
    }

    const score = partialCredit ? (matched / requiredKws.length) : (matched === requiredKws.length ? 1 : 0);
    const correct = matched === requiredKws.length;
    return makeResult(score, correct, !correct && score > 0,
      feedback.join('\n'), breakdown, expected);
  }

  // ══════════════════════════════════════════════════════════════════
  // TYPE 6: MULTI-VALUE CHECKER
  // ══════════════════════════════════════════════════════════════════
  function checkMulti(student, expected, opts) {
    const { tolerance, partialCredit } = opts;
    const sep = /;|,(?=\s*-?[\d])/;
    const s_parts = student.split(sep).map(x => x.trim()).filter(Boolean);
    const e_parts = expected.split(sep).map(x => x.trim()).filter(Boolean);

    if (s_parts.length !== e_parts.length) {
      return makeResult(0, false, false,
        `Wrong number of values: you gave ${s_parts.length}, expected ${e_parts.length}.`,
        null, expected);
    }

    const results = s_parts.map((sp, i) =>
      check(sp, e_parts[i], { tolerance, partialCredit })
    );
    const score = results.reduce((a, r) => a + r.score, 0) / results.length;
    const correct = results.every(r => r.correct);
    const feedback = results.map((r, i) => `Part ${i+1}: ${r.feedback}`).join('\n');
    return makeResult(score, correct, !correct && score > 0, feedback,
      { parts: results }, expected);
  }

  function checkFuzzyText(student, expected) {
    const s = normalizeText(student);
    const e = normalizeText(expected);
    if (s === e) return makeResult(1, true, false, '✓ Correct!', null, expected);
    const sim = similarity(s, e);
    if (sim > 0.9) return makeResult(1, true, false, '✓ Correct (minor typo tolerated).', null, expected);
    if (sim > 0.7) return makeResult(0.5, false, true, '~ Very close — manual check recommended.', null, expected);
    return makeResult(0, false, false, `✗ Does not match expected answer.`, null, expected);
  }

  // ══════════════════════════════════════════════════════════════════
  // PARSERS
  // ══════════════════════════════════════════════════════════════════
  function parseNumericAnswer(str) {
    // Handle unicode superscripts
    str = str.replace(/×10\^?([−\-]?\d+)/g, (m, e) => `e${e.replace('−','-')}`)
             .replace(/×/g, 'e')
             .replace(/⁻/g, '-')
             .replace(/\u00b2/g, '^2')
             .replace(/\u00b3/g, '^3');

    // Pattern: optional sign, number, optional exponent, optional unit
    const m = str.match(/^([−\-]?\s*[\d,]+\.?\d*(?:[eE][−\-]?\d+)?)(?:\s*([a-zA-Z\/°·\^²³\u00b0⁻\u207b\u2212]+.*))?$/);
    if (!m) return null;

    const valueStr = m[1].replace(/,/g,'').replace(/−/g,'-').replace(/\s/g,'');
    const unitStr = (m[2] || '').trim().toLowerCase();
    const value = parseFloat(valueStr);
    if (isNaN(value)) return null;

    return {
      value,
      unit: unitStr || null,
      sigfigs: countSigFigs(valueStr),
      raw: str
    };
  }

  function countSigFigs(str) {
    const s = str.replace(/[eE].*/, '').replace(/^[−\-]?0*/, '');
    if (!s || s === '.') return 1;
    const cleaned = s.replace('.', '');
    const noLeading = cleaned.replace(/^0+/, '');
    const noTrailingIfNoDecimal = s.includes('.') ? cleaned.length : cleaned.replace(/0+$/, '').length;
    return Math.max(1, noTrailingIfNoDecimal);
  }

  function toSI(value, unit) {
    const u = unit.toLowerCase().trim();
    if (UNIT_FACTORS[u] === undefined) return null;
    if (typeof UNIT_FACTORS[u] === 'string') {
      // Temperature conversion
      const conv = TEMPERATURE_OFFSETS[UNIT_FACTORS[u]];
      if (conv) return conv.toK(value);
      return null;
    }
    return value * UNIT_FACTORS[u];
  }

  function unitsCompatible(u1, u2) {
    const families = [
      ['j','kj','mj','cal','kcal','ev'],
      ['pa','kpa','mpa','atm','bar','mmhg','torr'],
      ['k','°c','c','°f'],
      ['l','ml','cm3','m3','dm3'],
      ['mol/l','m','mm','μm'],
      ['mol','mmol','μmol'],
      ['g','kg','mg','μg'],
      ['v','mv'],
    ];
    for (const fam of families) {
      if (fam.includes(u1.toLowerCase()) && fam.includes(u2.toLowerCase())) return true;
    }
    return u1.toLowerCase() === u2.toLowerCase();
  }

  function parseFormula(str) {
    try {
      // Clean unicode subscripts
      str = str.replace(/₀/g,'0').replace(/₁/g,'1').replace(/₂/g,'2')
               .replace(/₃/g,'3').replace(/₄/g,'4').replace(/₅/g,'5')
               .replace(/₆/g,'6').replace(/₇/g,'7').replace(/₈/g,'8')
               .replace(/₉/g,'9');

      // Extract phase label
      const phaseM = str.match(/\((s|aq|g|l)\)$/i);
      const phase = phaseM ? phaseM[1].toLowerCase() : null;
      str = str.replace(/\((?:s|aq|g|l)\)$/i, '');

      // Extract charge
      const chargeM = str.match(/([²³⁰¹])?(\d+)?([+\-±])$/);
      let charge = 0;
      if (chargeM) {
        const sign = chargeM[3] === '+' ? 1 : chargeM[3] === '-' ? -1 : 0;
        const mag = chargeM[2] ? parseInt(chargeM[2]) : 1;
        charge = sign * mag;
        str = str.replace(/(\d+)?[+\-±]$/, '');
      }
      // Handle 2+ or 3- notation
      const charge2M = str.match(/\[?[A-Za-z\d()·]+\]?(\d*)([+\-])\d*$/);

      const elements = parseFormulaElements(str);
      return { valid: true, elements, charge, phase, raw: str };
    } catch(e) {
      return { valid: false, error: e.message };
    }
  }

  function parseFormulaElements(str) {
    const map = {};
    // Remove brackets handling with multipliers
    str = expandBrackets(str);
    const re = /([A-Z][a-z]?)(\d*)/g;
    let m;
    while ((m = re.exec(str)) !== null) {
      const el = m[1];
      const cnt = parseInt(m[2] || '1');
      if (ELEMENT_SYMBOLS.has(el)) {
        map[el] = (map[el] || 0) + cnt;
      }
    }
    return map;
  }

  function expandBrackets(str) {
    // Expand (abc)n patterns iteratively
    let prev = '';
    while (prev !== str) {
      prev = str;
      str = str.replace(/\(([^()]+)\)(\d+)/g, (m, inner, n) => {
        return inner.replace(/([A-Z][a-z]?)(\d*)/g, (_, el, cnt) => {
          return el + (parseInt(cnt || 1) * parseInt(n));
        });
      });
    }
    return str;
  }

  function formulasEqual(a, b) {
    const aEls = a.elements;
    const bEls = b.elements;
    const allKeys = new Set([...Object.keys(aEls), ...Object.keys(bEls)]);

    // Exact match
    let exact = true;
    for (const k of allKeys) {
      if ((aEls[k] || 0) !== (bEls[k] || 0)) { exact = false; break; }
    }
    if (exact) return { exact: true, empiricalMatch: false };

    // Empirical match (all ratios equal)
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    const aVals = Object.values(aEls);
    const bVals = Object.values(bEls);
    if (aVals.length !== bVals.length) return { exact: false, empiricalMatch: false };
    const aGCD = aVals.reduce(gcd);
    const bGCD = bVals.reduce(gcd);
    const aNorm = {}, bNorm = {};
    Object.entries(aEls).forEach(([k,v]) => aNorm[k] = v/aGCD);
    Object.entries(bEls).forEach(([k,v]) => bNorm[k] = v/bGCD);
    let empirical = true;
    for (const k of allKeys) {
      if ((aNorm[k]||0) !== (bNorm[k]||0)) { empirical = false; break; }
    }
    return { exact: false, empiricalMatch: empirical };
  }

  function formatCharge(c) {
    if (c === 0) return 'neutral';
    if (c === 1) return '+';
    if (c === -1) return '-';
    return c > 0 ? c + '+' : Math.abs(c) + '-';
  }

  function parseEquation(str) {
    // Normalize arrows
    str = str.replace(/→|→|→|→|=>/g, '→').replace(/⇌|⇄/g, '⇌');
    const arrow = str.includes('→') ? '→' : str.includes('⇌') ? '⇌' : '=';
    const parts = str.split(arrow);
    if (parts.length !== 2) return { valid: false };

    const parseSpecies = (side) => {
      return side.split('+').map(s => s.trim()).filter(Boolean).map(s => {
        const m = s.match(/^(\d+)?\s*(.+)$/);
        return { coeff: m ? parseInt(m[1] || 1) : 1, formula: m ? m[2].trim() : s.trim() };
      });
    };

    return {
      valid: true,
      reactants: parseSpecies(parts[0]),
      products: parseSpecies(parts[1]),
      reversible: str.includes('⇌'),
      arrow
    };
  }

  function checkBalance(eq) {
    const countAtoms = (species) => {
      const total = {};
      species.forEach(sp => {
        const parsed = parseFormulaElements(sp.formula.replace(/\((?:s|aq|g|l)\)/ig, ''));
        Object.entries(parsed).forEach(([el, cnt]) => {
          total[el] = (total[el] || 0) + cnt * sp.coeff;
        });
      });
      return total;
    };
    const left = countAtoms(eq.reactants);
    const right = countAtoms(eq.products);
    const allEls = new Set([...Object.keys(left), ...Object.keys(right)]);
    const errors = [];
    let balanced = true;
    allEls.forEach(el => {
      const l = left[el] || 0, r = right[el] || 0;
      if (l !== r) { balanced = false; errors.push(`${el}: left=${l}, right=${r}`); }
    });
    return { balanced, errors, leftAtoms: left, rightAtoms: right };
  }

  function compareEquationSpecies(s, e) {
    const getFormulas = (species) => new Set(species.map(sp => normalizeFormula(sp.formula)));
    const getCoeffs = (species) => species.map(sp => `${sp.coeff}${normalizeFormula(sp.formula)}`).sort().join(',');

    const sr = getFormulas(s.reactants), er = getFormulas(e.reactants);
    const sp = getFormulas(s.products), ep = getFormulas(e.products);

    const setsEqual = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

    return {
      reactantsMatch: setsEqual(sr, er),
      productsMatch: setsEqual(sp, ep),
      coeffsMatch: getCoeffs(s.reactants) === getCoeffs(e.reactants) && getCoeffs(s.products) === getCoeffs(e.products),
      reversibleMatch: s.reversible === e.reversible
    };
  }

  function normalizeFormula(str) {
    return str.replace(/\s/g,'').replace(/\((?:s|aq|g|l)\)/ig,'').toLowerCase();
  }

  function parseConfig(str) {
    try {
      let expanded = str.trim();
      // Expand noble gas cores
      for (const [core, full] of Object.entries(NOBLE_GAS_CORES)) {
        expanded = expanded.replace(core, full);
      }
      const orbitals = {};
      let total = 0;
      const re = /(\d)([spdf])(\d+)/g;
      let m;
      while ((m = re.exec(expanded)) !== null) {
        const key = m[1] + m[2];
        const count = parseInt(m[3]);
        orbitals[key] = (orbitals[key] || 0) + count;
        total += count;
      }
      const hasCore = /\[(?:he|ne|ar|kr|xe|rn)\]/i.test(str);
      return { valid: Object.keys(orbitals).length > 0, orbitals, total, hasCore };
    } catch(e) {
      return { valid: false };
    }
  }

  function configsEqual(a, b) {
    const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of allKeys) {
      if ((a[k] || 0) !== (b[k] || 0)) return false;
    }
    return true;
  }

  const AUFBAU_ORDER = ['1s','2s','2p','3s','3p','4s','3d','4p','5s','4d','5p','6s','4f','5d','6p','7s','5f','6d','7p'];
  const MAX_ELECTRONS = { s: 2, p: 6, d: 10, f: 14 };

  function checkAufbau(orbitals) {
    let lastFilledIdx = -1;
    for (const orb of AUFBAU_ORDER) {
      if (orbitals[orb]) {
        if (AUFBAU_ORDER.indexOf(orb) < lastFilledIdx) return false;
        lastFilledIdx = AUFBAU_ORDER.indexOf(orb);
      }
    }
    return true;
  }

  function checkMaxOccupancy(orbitals) {
    for (const [orb, count] of Object.entries(orbitals)) {
      const type = orb[1];
      if (count > MAX_ELECTRONS[type]) return false;
    }
    return true;
  }

  function extractKeywords(text) {
    // Extract likely key terms (capitalized, chemical terms, technical words)
    const words = text.split(/\s+/).filter(w => w.length > 4);
    return [...new Set(words.filter(w => /[A-Z]/.test(w[0]) || w.length > 7))].slice(0, 8);
  }

  // ══════════════════════════════════════════════════════════════════
  // UTILITY
  // ══════════════════════════════════════════════════════════════════
  function makeResult(score, correct, partial, feedback, breakdown, expected) {
    return {
      score: Math.max(0, Math.min(1, score)),
      correct: !!correct,
      partial: !!partial,
      feedback: feedback || '',
      breakdown: breakdown || {},
      expected,
      scorePercent: Math.round(Math.max(0, Math.min(1, score)) * 100)
    };
  }

  function formatNum(n) {
    if (Math.abs(n) < 0.001 || Math.abs(n) > 99999) {
      return n.toExponential(4);
    }
    return parseFloat(n.toPrecision(6)).toString();
  }

  function normalizeText(str) {
    return str.toLowerCase().replace(/\s+/g, ' ').trim()
              .replace(/[^\w\s]/g, '');
  }

  function similarity(a, b) {
    const dist = levenshtein(a, b);
    return 1 - dist / Math.max(a.length, b.length, 1);
  }

  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({length: m+1}, (_, i) => Array.from({length: n+1}, (_, j) => i === 0 ? j : j === 0 ? i : 0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = a[i-1] === b[j-1] ? dp[i-1][j-1] :
          1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
      }
    }
    return dp[m][n];
  }

  // Public API
  return {
    check,
    checkNumeric: (s, e, opts={}) => checkNumeric(s, e, { tolerance:0.02, sigfigs:null, requireUnits:false, partialCredit:true, ...opts }),
    checkFormula: (s, e, opts={}) => checkFormula(s, e, { partialCredit:true, requirePhase:false, ...opts }),
    checkEquation: (s, e, opts={}) => checkEquation(s, e, { partialCredit:true, strictBalance:true, requirePhase:false, ...opts }),
    checkConfig: (s, e, opts={}) => checkConfig(s, e, { partialCredit:true, ...opts }),
    checkText: (s, e, opts={}) => checkText(s, e, { keywords:[], caseSensitive:false, partialCredit:true, ...opts }),
    detectType,
    parseFormula,
    parseEquation,
    parseConfig,
    parseNumericAnswer,
    VERSION: '1.0.0',
  };
})();

// Export for both browser and Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ChemChecker;
}
