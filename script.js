/*
  Barista Shorthand Converter
  - Converts plain-English drink descriptions to Starbucks-style cup codes
  - Output order: Decaf → Shots → Syrup → Milk → Custom → Drink (bottom)
*/

/** @typedef {{
 *  decaf: string | null;     // X, 1/2
 *  shots: string | null;     // 1,2,3,4
 *  syrups: string[];         // V, C, H, CL, R, MO, WM, ...
 *  milks: string[];          // N, WH, B, S, A, O, CO, ...
 *  custom: string[];         // CR, D, F, XH, W, K, WC, LT, LI, NI, XI, NW, ...
 *  drink: string | null;     // L, M, C, A, CH, CM, WM, HC, IC, ...
 * }} ParsedOrder */

const ELEMENTS = {
  input: /** @type {HTMLTextAreaElement} */ (document.getElementById('order-input')),
  codes: /** @type {HTMLDivElement} */ (document.getElementById('codes-output')),
  debug: /** @type {HTMLDivElement} */ (document.getElementById('debug-output')),
  copyBtn: /** @type {HTMLButtonElement} */ (document.getElementById('copy-btn')),
  clearBtn: /** @type {HTMLButtonElement} */ (document.getElementById('clear-btn')),
  speechBtn: /** @type {HTMLButtonElement} */ (document.getElementById('speech-btn')),
};

/** Canonical vocab mapping from normalized tokens/phrases to Starbucks-style codes */
const VOCAB = {
  // Decaf
  decaf: new Map([
    ['decaf', 'Decaf'],
    ['decaffeinated', 'Decaf'],
    ['half caf', '1/2'],
    ['half-caf', '1/2'],
  ]),

  // Shots (numbers are preferred: 1,2,3,4)
  shots: new Map([
    ['1', '1'],
    ['single shot', '1'],
    ['2', '2'],
    ['double', '2'],
    ['double shot', '2'],
    ['3', '3'],
    ['triple', '3'],
    ['triple shot', '3'],
    ['4', '4'],
    ['quad', '4'],
    ['quad shot', '4'],
  ]),

  // Syrups / sauces
  syrups: new Map([
    ['almond', 'al'],
    ['caramel', 'car'],
    ['hazelnut', 'h'],
    ['raspberry', 'r'],
    ['vanilla', 'v'],
    ['sugar free almond', 'sfa'],
    ['sugar-free almond', 'sfa'],
    ['sugar free caramel', 'sfc'],
    ['sugar-free caramel', 'sfc'],
    ['sugar free hazelnut', 'sfh'],
    ['sugar-free hazelnut', 'sfh'],
    ['sugar free vanilla', 'sfv'],
    ['sugar-free vanilla', 'sfv'],
    // Keep a few common Starbucks syrup codes for compatibility
    ['classic', 'CL'],
    ['toffee nut', 'TN'],
    ['peppermint', 'P'],
    ['chai', 'CH'],
    ['mocha', 'MO'],
    ['white chocolate mocha', 'WM'],
  ]),

  // Milk types
  milks: new Map([
    ['low fat', '%'],
    ['low-fat', '%'],
    ['2% milk', '%'],
    ['two percent', '%'],
    ['nonfat', 'NF'],
    ['nonfat milk', 'NF'],
    ['skim', 'NF'],
    ['breve', 'B'],
    ['half and half', 'B'],
    ['soy milk', 'S'],
    ['soy', 'S'],
    ['almond milk', 'A'],
    ['almond', 'A'],
    ['oat milk', 'O'],
    ['oat', 'O'],
    ['coconut milk', 'C'],
    ['coconut', 'C'],
    // keep whole/other for compatibility
    ['whole milk', 'WH'],
    ['whole', 'WH'],
  ]),

  // Custom modifiers
  custom: new Map([
    ['caramel drizzle', 'CR'],
    ['caramel sauce', 'CR'],
    ['dry', 'D'],
    ['wet', 'W'],
    ['foamy', 'F'],
    ['more foam', 'XF'],
    ['extra foam', 'XF'],
    ['extra hot', 'XH'],
    ['less hot', 'LTH'],
    ['kid temp', 'K'],
    ['kid', 'K'],
    ['whipped cream', 'WC'],
    ['whip', 'WC'],
    ['no water', 'NW'],
    ['light', 'LT'],
    ['extra', 'X'],
    ['light ice', 'LI'],
    ['no ice', 'NI'],
    ['extra ice', 'XI'],
    ['iced', 'I'],
    ['blended', 'BL'],
    ['split shot', '/'],
  ]),

  // Drink IDs
  drinks: new Map([
    ['espresso', 'ESP'],
    ['macchiato', 'MAC'],
    ['cortado', 'CORT'],
    ['cappuccino', 'CAP'],
    ['latte', 'L'],
    ['mocha', 'M'],
    ['white mocha', 'WM'],
    ['americano', 'AM'],
    ['drip coffee', 'COD'],
    // keep common Starbucks IDs for compatibility
    ['flat white', 'FW'],
    ['caffe americano', 'A'],
    ['brew', 'BC'],
    ['drip', 'BC'],
    ['cold brew', 'CB'],
    ['iced coffee', 'IC'],
    ['chai latte', 'CH'],
    ['hot chocolate', 'HC'],
  ]),
};

/** Aliases and phrase canonicalization */
const NORMALIZE_REPLACEMENTS = [
  // Quantities for shots → will also be captured numerically
  [/\bone\b/g, '1'],
  [/\btwo\b/g, '2'],
  [/\bthree\b/g, '3'],
  [/\bfour\b/g, '4'],
  [/\btriple\b/g, '3'],
  [/\btriple shot\b/g, '3'],
  [/\bdouble shot\b/g, '2'],
  [/\bdouble\b/g, '2'],
  [/\bsingle\b/g, '1'],

  // Milk shorthand
  [/\boatmilk\b/g, 'oat milk'],
  [/\balmondmilk\b/g, 'almond milk'],
  [/\bsoymilk\b/g, 'soy milk'],
  [/\bcoconutmilk\b/g, 'coconut milk'],
  [/\bnon-fat\b/g, 'nonfat'],
  [/\bnon fat\b/g, 'nonfat'],

  // Decaf variations
  [/\bdecaff?\b/g, 'decaf'],
  [/\bhalf-caf\b/g, 'half caf'],
  
  // Conversational filler and variants
  [/\b(can i get|i'd like|i would like|may i have|can i have|i want|give me)\b/g, ' '],
  [/\bwith\b/g, ' '],
  [/\ban?\b/g, ' '],
  [/\ba\b/g, ' '],
  [/\bthe\b/g, ' '],
  [/\bplease\b/g, ' '],
  [/\bshots?\b/g, 'shots'],
  [/\bounces?\b/g, 'ounces'],
  [/\bflavour?s?\b/g, ' '],
  [/\b(iced|ice|on ice|with ice)\b/g, 'iced'],

  // Whitespace and punctuation normalizations handled separately
];

/**
 * Parse free-form order text into categories
 * @param {string} input
 * @returns {ParsedOrder}
 */
function parseOrder(input) {
  const normalized = normalizeText(input);

  const tokens = tokenize(normalized);

  /** @type {ParsedOrder} */
  const result = { decaf: null, shots: null, syrups: [], milks: [], custom: [], drink: null };

  // Try to match multi-word phrases first (e.g., "white mocha", "oat milk") by sliding window
  const phrases = buildPhraseIndex();

  const consumed = new Array(tokens.length).fill(false);
  for (let windowSize = 3; windowSize >= 1; windowSize -= 1) {
    for (let i = 0; i <= tokens.length - windowSize; i += 1) {
      if (consumed.slice(i, i + windowSize).some(Boolean)) continue;
      const phrase = tokens.slice(i, i + windowSize).join(' ');
      const hit = phrases.get(phrase);
      if (!hit) continue;

      consumed.fill(true, i, i + windowSize);
      if (hit.kind === 'decaf' && !result.decaf) result.decaf = hit.code;
      else if (hit.kind === 'shots') result.shots = hit.code;
      else if (hit.kind === 'syrup') result.syrups.push(hit.code);
      else if (hit.kind === 'milk') result.milks.push(hit.code);
      else if (hit.kind === 'custom') result.custom.push(hit.code);
      else if (hit.kind === 'drink' && !result.drink) result.drink = hit.code;
    }
  }

  // After phrase matching, check for numeric shots not caught by phrases (e.g., "3 shots")
  const numericShotMatch = normalized.match(/\b(\d+)\s*shots?\b/);
  if (!result.shots && numericShotMatch) {
    const count = Number(numericShotMatch[1]);
    if (count > 0 && count <= 4) { // Limit to 1-4 shots for standard codes
      result.shots = String(count);
    }
  }

  // As a fallback, if drink not found, check for common drink keywords inside the string
  if (!result.drink) {
    for (const [key, code] of VOCAB.drinks.entries()) {
      if (normalized.includes(key)) {
        result.drink = code;
        break;
      }
    }
  }

  // De-duplicate while preserving order
  result.syrups = uniquePreserveOrder(result.syrups);
  result.milks = uniquePreserveOrder(result.milks);
  result.custom = uniquePreserveOrder(result.custom);

  return result;
}

function normalizeText(text) {
  let t = text.toLowerCase();
  t = t.replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, ' ');
  for (const [regex, repl] of NORMALIZE_REPLACEMENTS) t = t.replace(regex, repl);
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

function tokenize(text) {
  return text.split(' ').filter(Boolean);
}

function buildPhraseIndex() {
  /** @type {Map<string, {kind: 'decaf'|'shots'|'syrup'|'milk'|'custom'|'drink', code: string}>} */
  const index = new Map();

  for (const [k, v] of VOCAB.decaf.entries()) index.set(k, { kind: 'decaf', code: v });
  for (const [k, v] of VOCAB.shots.entries()) index.set(k, { kind: 'shots', code: v });
  for (const [k, v] of VOCAB.syrups.entries()) index.set(k, { kind: 'syrup', code: v });
  for (const [k, v] of VOCAB.milks.entries()) index.set(k, { kind: 'milk', code: v });
  for (const [k, v] of VOCAB.custom.entries()) index.set(k, { kind: 'custom', code: v });
  for (const [k, v] of VOCAB.drinks.entries()) index.set(k, { kind: 'drink', code: v });

  return index;
}

function uniquePreserveOrder(arr) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function formatVerticalCodes(parsed) {
  const lines = [];
  if (parsed.decaf) lines.push(parsed.decaf);
  if (parsed.shots) lines.push(parsed.shots);
  lines.push(...parsed.syrups);
  lines.push(...parsed.milks);
  lines.push(...parsed.custom);
  if (parsed.drink) lines.push(parsed.drink);
  return lines.join('\n');
}

function render() {
  const text = ELEMENTS.input.value;
  const parsed = parseOrder(text);
  ELEMENTS.codes.textContent = formatVerticalCodes(parsed);
  updateShareUrl(text);
}

ELEMENTS.input.addEventListener('input', render);
ELEMENTS.clearBtn.addEventListener('click', () => {
  ELEMENTS.input.value = '';
  render();
  ELEMENTS.input.focus();
});

ELEMENTS.copyBtn.addEventListener('click', async () => {
  const text = ELEMENTS.codes.textContent || '';
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    ELEMENTS.copyBtn.textContent = 'Copied!';
    setTimeout(() => (ELEMENTS.copyBtn.textContent = 'Copy Codes'), 900);
  } catch {
    // no-op
  }
});


// Speech recognition
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;
let isListening = false;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-US';

  recognition.onstart = () => {
    isListening = true;
    ELEMENTS.speechBtn.classList.add('speech-active');
    ELEMENTS.speechBtn.textContent = 'Listening...';
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    ELEMENTS.input.value = transcript;
    render();
  };

  recognition.onend = () => {
    isListening = false;
    ELEMENTS.speechBtn.classList.remove('speech-active');
    ELEMENTS.speechBtn.textContent = 'Speak Order';
  };

  recognition.onerror = (event) => {
    console.error('Speech recognition error', event.error);
    ELEMENTS.speechBtn.textContent = 'Error! Try again.';
    setTimeout(() => {
      ELEMENTS.speechBtn.textContent = 'Speak Order';
      ELEMENTS.speechBtn.classList.remove('speech-active');
    }, 2000);
  };

  ELEMENTS.speechBtn.addEventListener('click', () => {
    if (isListening) {
      recognition.stop();
    } else {
      ELEMENTS.input.value = ''; // Clear input before listening
      render();
      recognition.start();
    }
  });
} else {
  ELEMENTS.speechBtn.disabled = true;
  ELEMENTS.speechBtn.textContent = 'Speech Not Supported';
  console.warn('Web Speech API not supported in this browser.');
}


// Shareable URL
function updateShareUrl(text) {
  const params = new URLSearchParams(location.search);
  if (text.trim()) params.set('q', text.trim()); else params.delete('q');
  const newUrl = `${location.pathname}?${params.toString()}`;
  history.replaceState(null, '', newUrl);
}

function hydrateFromUrl() {
  const params = new URLSearchParams(location.search);
  const q = params.get('q');
  if (q) {
    ELEMENTS.input.value = q;
  }
}

// Initial render
hydrateFromUrl();
render();


