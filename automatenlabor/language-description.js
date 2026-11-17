/**
 * A deliberately small semantic layer for mathematical language descriptions.
 *
 * This module does not try to "understand LaTeX" in general. It normalises a
 * documented subset of presentation commands and recognises only the forms
 * stated in the README. Everything else remains unsupported instead of being
 * guessed or silently converted into an automaton.
 */

const RESERVED = new Set(['|', '*', '+', '?', '(', ')', 'ε', '∅']);

function error(message) { throw new Error(message); }

function uniqueSymbols(symbols, label) {
  if (!Array.isArray(symbols) || symbols.length === 0) error(`${label}: mindestens ein Symbol erwartet.`);
  const result = symbols.map(symbol => String(symbol).trim());
  if (result.some(symbol => [...symbol].length !== 1 || RESERVED.has(symbol))) {
    error(`${label}: nur einzelne, nicht reservierte Symbole sind in diesem Konstrukt unterstützt.`);
  }
  if (new Set(result).size !== result.length) error(`${label}: doppelte Symbole.`);
  return result;
}

/** Converts harmless LaTeX presentation details into a constrained notation. */
export function normaliseLanguageSource(source) {
  if (typeof source !== 'string' || !source.trim()) error('Bitte eine mathematische Sprachbeschreibung eingeben.');
  return source
    .trim()
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}')
    .replace(/\\(?:text|mathrm|operatorname)\s*\{([^}]*)\}/g, '$1')
    .replace(/\\mid\b/g, '|')
    .replace(/\\in\b/g, '∈')
    .replace(/\\(?:geq|ge)\b/g, '≥')
    .replace(/\\equiv\b/g, '≡')
    .replace(/\\(?:pmod|mod)\s*\{?\s*(\d+)\s*\}?/g, 'mod $1')
    .replace(/\\#/g, '#')
    .replace(/\^\s*\{\s*\*\s*\}/g, '*')
    .replace(/\^\s*\{\s*n\s*\}/gi, '^n')
    .replace(/\^\s*n\b/gi, '^n')
    .replace(/ⁿ/g, '^n')
    .replace(/\\varepsilon\b/g, 'ε')
    .replace(/\\emptyset\b/g, '∅')
    .replace(/\s+/g, ' ')
    .trim();
}

function alphabetFrom(source) {
  const matches = [...source.matchAll(/\{\s*([^{}]+?)\s*\}\s*\*/g)];
  if (!matches.length) return null;
  const raw = matches.at(-1)[1];
  const parts = raw.split(',').map(part => part.trim()).filter(Boolean);
  try { return uniqueSymbols(parts, 'Alphabet'); }
  catch { return null; }
}

function countIn(word, symbol) { return [...word].filter(char => char === symbol).length; }

function boundaryDescription(kind, details) {
  return { status: 'supported', kind, ...details };
}

function directSuffixDfa(alphabet, suffix) {
  const symbols = uniqueSymbols(alphabet, 'Alphabet');
  const word = [...suffix];
  if (!word.length || word.some(symbol => !symbols.includes(symbol))) {
    error('Das Suffix muss nichtleer sein und vollständig im angegebenen Alphabet liegen.');
  }
  const states = Array.from({ length: word.length + 1 }, (_, index) => `q${index}`);
  const transitions = [];
  for (let prefixLength = 0; prefixLength <= word.length; prefixLength++) {
    for (const symbol of symbols) {
      const candidate = [...word.slice(0, prefixLength), symbol];
      let targetLength = Math.min(word.length, candidate.length);
      while (targetLength > 0 && candidate.slice(-targetLength).join('') !== word.slice(0, targetLength).join('')) targetLength--;
      transitions.push({ from: `q${prefixLength}`, read: symbol, to: `q${targetLength}` });
    }
  }
  return {
    type: 'dfa', states, alphabet: symbols, start: 'q0', accept: [`q${word.length}`], transitions
  };
}

/** Builds a complete modulo-count DFA, including symbols not being counted. */
export function moduloCountDfa({ alphabet, symbol, modulo = 2, remainder = 0 }) {
  const symbols = uniqueSymbols(alphabet, 'Alphabet');
  if (!symbols.includes(symbol)) error('Das gezählte Symbol muss Teil des Alphabets sein.');
  if (!Number.isInteger(modulo) || modulo < 2 || !Number.isInteger(remainder) || remainder < 0 || remainder >= modulo) {
    error('Modulo und Rest müssen eine gültige Restklasse beschreiben.');
  }
  const states = Array.from({ length: modulo }, (_, index) => `q${index}`);
  const transitions = [];
  for (let state = 0; state < modulo; state++) {
    for (const current of symbols) {
      transitions.push({
        from: `q${state}`,
        read: current,
        to: `q${current === symbol ? (state + 1) % modulo : state}`
      });
    }
  }
  return { type: 'dfa', states, alphabet: symbols, start: 'q0', accept: [`q${remainder}`], transitions };
}

/** Builds a complete DFA for words ending in the supplied nonempty suffix. */
export function suffixDfa(alphabet, suffix) { return directSuffixDfa(alphabet, suffix); }

/** A decidable reference predicate only for the semantic forms represented here. */
export function predicateForDescription(description) {
  if (!description || description.status !== 'supported') error('Für diese Beschreibung ist kein Referenzprüfer verfügbar.');
  switch (description.kind) {
    case 'ends-with': return word => word.endsWith(description.suffix);
    case 'modulo-count': return word => countIn(word, description.symbol) % description.modulo === description.remainder;
    case 'anbn': return word => {
      const chars = [...word]; let index = 0;
      while (chars[index] === description.a) index++;
      const split = index;
      while (chars[index] === description.b) index++;
      return index === chars.length && split === chars.length - split;
    };
    case 'anbncn': return word => {
      const chars = [...word]; let index = 0;
      while (chars[index] === description.a) index++;
      const aCount = index; while (chars[index] === description.b) index++;
      const bCount = index - aCount; while (chars[index] === description.c) index++;
      return index === chars.length && aCount === bCount && bCount === chars.length - aCount - bCount;
    };
    default: error('Für diese Beschreibung ist kein Referenzprüfer implementiert.');
  }
}

/**
 * Interpret the exact, documented mathematical subset.
 *
 * Supported forms:
 *   L = { w ∈ {a,b}* | w endet auf ab }
 *   L = { a^n b^n | n ≥ 0 }
 *   L = { a^n b^n c^n | n ≥ 0 }
 *   L = { w ∈ {a,b}* | #_a(w) ≡ 0 mod 2 }
 */
export function interpretLanguageDescription(source) {
  let normalised;
  try { normalised = normaliseLanguageSource(source); }
  catch (cause) { return { status: 'invalid', message: cause.message, source: String(source ?? '') }; }
  const compact = normalised.replace(/\s+/g, '');
  const alphabet = alphabetFrom(normalised);

  const triple = compact.match(/([^{}|=])\^n([^{}|=])\^n([^{}|=])\^n/);
  if (triple && /n(?:≥|>=)0/.test(compact)) {
    const [, a, b, c] = triple;
    if (new Set([a, b, c]).size !== 3) return { status: 'unsupported', source, normalised, message: 'Die Vorlage a^n b^n c^n benötigt drei verschiedene Terminalsymbole.' };
    return boundaryDescription('anbncn', {
      source, normalised, alphabet: [a, b, c], a, b, c, target: 'tm',
      method: 'Geprüfte TM-Vorlage mit Markierungen X, Y und Z.',
      reason: 'Die Beschreibung stimmt mit der ausdrücklich unterstützten Vorlage a^n b^n c^n überein.'
    });
  }

  const pair = compact.match(/([^{}|=])\^n([^{}|=])\^n/);
  if (pair && /n(?:≥|>=)0/.test(compact)) {
    const [, a, b] = pair;
    if (a === b) return { status: 'unsupported', source, normalised, message: 'Die Vorlage a^n b^n benötigt zwei verschiedene Terminalsymbole.' };
    return boundaryDescription('anbn', {
      source, normalised, alphabet: [a, b], a, b, target: 'pda',
      grammar: `S → ${a}S${b} | ε`,
      method: 'Standardkonstruktion CFG → nichtdeterministischer Kellerautomat.',
      reason: 'Die Beschreibung stimmt mit der ausdrücklich unterstützten Vorlage a^n b^n überein.'
    });
  }

  const count = normalised.match(/#_?\{?([^}\s])\}?\s*\(\s*w\s*\)\s*≡\s*(\d+)\s*mod\s*(\d+)/i);
  if (count) {
    const [, symbol, rawRemainder, rawModulo] = count;
    const modulo = Number(rawModulo), remainder = Number(rawRemainder);
    if (!alphabet) return { status: 'unsupported', source, normalised, message: 'Für eine Zählbedingung fehlt ein eindeutig notiertes Alphabet der Form {a,b}^*.' };
    if (!alphabet.includes(symbol)) return { status: 'unsupported', source, normalised, message: 'Das gezählte Symbol gehört nicht zum erkannten Alphabet.' };
    if (modulo !== 2 || remainder !== 0) return { status: 'unsupported', source, normalised, message: 'Derzeit ist nur „Anzahl eines Symbols gerade“ (≡ 0 mod 2) als Vorlage implementiert.' };
    return boundaryDescription('modulo-count', {
      source, normalised, alphabet, symbol, modulo, remainder, target: 'dfa',
      method: 'DFA über Restklassen modulo 2.',
      reason: `Die Zahl der ${symbol}-Symbole wird durch zwei Restklassen gezählt.`
    });
  }

  const suffix = normalised.match(/\bw\s+(?:endet\s+(?:auf|mit)|ends\s+(?:with|in))\s+([^\s}|]+)/i);
  if (suffix) {
    if (!alphabet) return { status: 'unsupported', source, normalised, message: 'Für die Endungsbedingung fehlt ein eindeutig notiertes Alphabet der Form {a,b}^*.' };
    const word = suffix[1].replace(/[.,;]$/, '');
    try {
      directSuffixDfa(alphabet, word);
      return boundaryDescription('ends-with', {
        source, normalised, alphabet, suffix: word, target: 'dfa',
        method: 'Präfix-/Suffix-DFA (KMP-artige Zustandsbedeutung).',
        reason: `Jeder Zustand speichert, wie viel des Suffixes „${word}“ zuletzt schon passt.`
      });
    } catch (cause) { return { status: 'unsupported', source, normalised, message: cause.message }; }
  }

  return {
    status: 'unsupported', source, normalised,
    message: 'Diese LaTeX-Darstellung liegt außerhalb der dokumentierten Teilgrammatik. Sie wurde nicht geraten oder in einen Automaten umgedeutet.'
  };
}
