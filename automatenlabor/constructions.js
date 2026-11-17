/**
 * Verifizierbare Konstruktionen fuer die Automatenlabor-Oberflaeche.
 *
 * Dieses Modul interpretiert bewusst nur eine kleine, explizite CFG-Syntax.
 * Es versucht nicht, frei formulierte Mathematik oder beliebiges LaTeX zu
 * erraten. Alle erzeugten Modelle benutzen das bereits dokumentierte
 * JSON-Schema aus simulator.js.
 */

import {EPSILON} from './simulator.js';

const ARROW = /(?:->|\u2192)/;
const EPSILON_SPELLINGS = new Set([EPSILON, '\\epsilon', '\\varepsilon']);

function fail(message) { throw new Error(message); }

function codePointCount(value) { return [...value].length; }

function withoutSpace(value) { return value.replace(/\s+/gu, ''); }

/**
 * Parse a deliberately small context-free grammar notation.
 *
 * Supported form (one production per line or semicolon):
 *
 *     S -> aSb | \u03b5
 *     S \u2192 aSb | \u03b5
 *
 * Left-hand sides are one uppercase Latin character. The right-hand side is
 * a sequence of single Unicode symbols; all uppercase LHS symbols are
 * variables and every other symbol is a terminal. `\u03b5`, `\\epsilon`, and
 * `\\varepsilon` may only occur by themselves as the empty alternative.
 */
export function parseSimpleCfg(source) {
  if (typeof source !== 'string' || source.trim() === '') {
    fail('Grammatik fehlt. Erwartet wird zum Beispiel: S -> aSb | \u03b5');
  }

  const lines = source
    .replace(/\r\n?/gu, '\n')
    .split(/[;\n]/u)
    .map(line => line.trim())
    .filter(Boolean);
  if (lines.length === 0) fail('Grammatik enthält keine Produktion.');

  const rawLines = lines.map((line, lineIndex) => {
    const pieces = line.split(ARROW);
    if (pieces.length !== 2) {
      fail(`Produktion ${lineIndex + 1}: genau ein Pfeil (-> oder \u2192) erwartet.`);
    }
    const left = withoutSpace(pieces[0]);
    if (!/^[A-Z]$/u.test(left)) {
      fail(`Produktion ${lineIndex + 1}: linke Seite muss genau eine Variable A–Z sein.`);
    }
    const rightText = pieces[1].trim();
    if (rightText === '') fail(`Produktion ${lineIndex + 1}: rechte Seite fehlt.`);
    return {left, rightText, lineIndex};
  });

  const nonterminals = [...new Set(rawLines.map(line => line.left))];
  if (nonterminals.length !== rawLines.length) {
    const seen = new Set();
    for (const {left, lineIndex} of rawLines) {
      if (seen.has(left)) fail(`Produktion ${lineIndex + 1}: Variable ${left} wurde bereits definiert. Fasse ihre Alternativen in einer Zeile zusammen.`);
      seen.add(left);
    }
  }

  const terminalSet = new Set();
  const productions = [];
  for (const {left, rightText, lineIndex} of rawLines) {
    const alternatives = rightText.split('|').map(part => withoutSpace(part));
    if (alternatives.some(part => part === '')) {
      fail(`Produktion ${lineIndex + 1}: leere Alternative bitte als \u03b5 schreiben.`);
    }
    for (const alternative of alternatives) {
      let right;
      if (EPSILON_SPELLINGS.has(alternative)) {
        right = [];
      } else {
        if ([...EPSILON_SPELLINGS].some(epsilon => alternative.includes(epsilon))) {
          fail(`Produktion ${lineIndex + 1}: \u03b5 darf nur allein stehen.`);
        }
        right = [...alternative];
        for (const symbol of right) {
          if (symbol === '|' || symbol === '-' || symbol === '>' || symbol === '\u2192') {
            fail(`Produktion ${lineIndex + 1}: „${symbol}“ ist auf der rechten Seite nicht erlaubt.`);
          }
          if (!nonterminals.includes(symbol)) terminalSet.add(symbol);
        }
      }
      productions.push({left, right});
    }
  }

  if (terminalSet.size === 0 && productions.every(production => production.right.length > 0)) {
    fail('Die Grammatik besitzt kein Terminalalphabet.');
  }
  return {
    start: rawLines[0].left,
    nonterminals,
    terminals: [...terminalSet],
    productions
  };
}

function validateGrammar(grammar) {
  if (!grammar || typeof grammar !== 'object') fail('Ungültige Grammatik.');
  const {start, nonterminals, terminals, productions} = grammar;
  if (typeof start !== 'string' || !Array.isArray(nonterminals) || !nonterminals.includes(start)) {
    fail('Ungültige Grammatik: Startvariable fehlt.');
  }
  if (!Array.isArray(terminals) || !Array.isArray(productions) || productions.length === 0) {
    fail('Ungültige Grammatik: Terminals oder Produktionen fehlen.');
  }
  for (const symbol of [...nonterminals, ...terminals]) {
    if (typeof symbol !== 'string' || codePointCount(symbol) !== 1) {
      fail('Ungültige Grammatik: alle Symbole müssen genau ein Unicode-Zeichen sein.');
    }
  }
  const alphabet = new Set(terminals);
  const variables = new Set(nonterminals);
  for (const production of productions) {
    if (!production || !variables.has(production.left) || !Array.isArray(production.right)) {
      fail('Ungültige Grammatikproduktion.');
    }
    for (const symbol of production.right) {
      if (!variables.has(symbol) && !alphabet.has(symbol)) {
        fail(`Ungültige Grammatikproduktion: unbekanntes Symbol ${String(symbol)}.`);
      }
    }
  }
}

function freshBottomSymbol(grammar) {
  const used = new Set([...grammar.nonterminals, ...grammar.terminals]);
  let candidate = '⊥';
  let suffix = 0;
  while (used.has(candidate)) candidate = `⊥${++suffix}`;
  return candidate;
}

/**
 * Standard construction of an NPDA accepting a CFG by final state.
 *
 * The returned `machine` can be passed directly to parseMachine()/simulate().
 * `steps` describes the exact construction rather than claiming that arbitrary
 * natural-language descriptions are context-free.
 */
export function cfgToPda(grammar) {
  validateGrammar(grammar);
  const bottom = freshBottomSymbol(grammar);
  const qStart = 'qStart';
  const qLoop = 'qLoop';
  const qAccept = 'qAccept';
  const transitions = [
    {from:qStart, read:EPSILON, pop:bottom, to:qLoop, push:[grammar.start, bottom]}
  ];

  for (const production of grammar.productions) {
    transitions.push({
      from:qLoop,
      read:EPSILON,
      pop:production.left,
      to:qLoop,
      // The simulator's push list is top-first, exactly the left-to-right RHS.
      push:[...production.right]
    });
  }
  for (const terminal of grammar.terminals) {
    transitions.push({from:qLoop, read:terminal, pop:terminal, to:qLoop, push:[]});
  }
  transitions.push({from:qLoop, read:EPSILON, pop:bottom, to:qAccept, push:[]});

  const machine = {
    type:'pda',
    states:[qStart, qLoop, qAccept],
    alphabet:[...grammar.terminals],
    start:qStart,
    accept:[qAccept],
    initialStack:[bottom],
    acceptance:'final',
    transitions
  };
  const renderedProductions = grammar.productions
    .map(production => `${production.left} → ${production.right.join('') || EPSILON}`)
    .join(', ');
  return {
    machine,
    steps:[
      `Initialisiere den Keller mit dem Bodensymbol ${bottom} und lege die Startvariable ${grammar.start} darauf.`,
      `Ersetze obenliegende Variablen nichtdeterministisch durch Produktionen: ${renderedProductions}.`,
      'Gleiche ein obenliegendes Terminal mit demselben Eingabesymbol ab und entferne es vom Keller.',
      `Wenn das Wort vollständig gelesen und nur noch ${bottom} vorhanden ist, wechselt der Automat nach ${qAccept}.`
    ]
  };
}

/** The documented grammar for L = { a^n b^n | n >= 0 }. */
export function anbnCfg() {
  return parseSimpleCfg(`S -> aSb | ${EPSILON}`);
}

function tmTransition(from, read, write, move, to) {
  return {from, read, write, move, to};
}

/**
 * A deterministic single-tape TM for L = { a^n b^n c^n | n >= 0 }.
 *
 * In each round it marks one `a` as X, one following `b` as Y, and one
 * following `c` as Z. After no `a` remains, it verifies the Y*Z* suffix.
 * There is no general claim to synthesize Turing machines from arbitrary
 * formulas: this is an explicit, inspectable template.
 */
export function anbncnTm() {
  const blank = '□';
  const states = ['qScanA', 'qFindB', 'qFindC', 'qReturn', 'qCheckY', 'qCheckZ', 'qAccept', 'qReject'];
  const transitions = [
    // qScanA: choose the next still-unmarked a, or begin final validation.
    tmTransition('qScanA','X','X','R','qScanA'),
    tmTransition('qScanA','a','X','R','qFindB'),
    tmTransition('qScanA','Y','Y','R','qCheckY'),
    tmTransition('qScanA','Z','Z','S','qReject'),
    tmTransition('qScanA','b','b','S','qReject'),
    tmTransition('qScanA','c','c','S','qReject'),
    tmTransition('qScanA',blank,blank,'S','qAccept'),

    // qFindB: after an a, find the next unmarked b.
    tmTransition('qFindB','a','a','R','qFindB'),
    tmTransition('qFindB','X','X','R','qFindB'),
    tmTransition('qFindB','Y','Y','R','qFindB'),
    tmTransition('qFindB','b','Y','R','qFindC'),
    tmTransition('qFindB','c','c','S','qReject'),
    tmTransition('qFindB','Z','Z','S','qReject'),
    tmTransition('qFindB',blank,blank,'S','qReject'),

    // qFindC: after a b, find the next unmarked c.
    tmTransition('qFindC','b','b','R','qFindC'),
    tmTransition('qFindC','Y','Y','R','qFindC'),
    tmTransition('qFindC','Z','Z','R','qFindC'),
    tmTransition('qFindC','c','Z','L','qReturn'),
    tmTransition('qFindC','a','a','S','qReject'),
    tmTransition('qFindC','X','X','S','qReject'),
    tmTransition('qFindC',blank,blank,'S','qReject'),

    // qReturn: go back to the first tape cell for the next round.
    ...['a','b','c','X','Y','Z'].map(symbol => tmTransition('qReturn',symbol,symbol,'L','qReturn')),
    tmTransition('qReturn',blank,blank,'R','qScanA'),

    // qCheckY/qCheckZ: no unmarked b or c may remain after matching rounds.
    tmTransition('qCheckY','Y','Y','R','qCheckY'),
    tmTransition('qCheckY','Z','Z','R','qCheckZ'),
    tmTransition('qCheckY','a','a','S','qReject'),
    tmTransition('qCheckY','b','b','S','qReject'),
    tmTransition('qCheckY','c','c','S','qReject'),
    tmTransition('qCheckY','X','X','S','qReject'),
    tmTransition('qCheckY',blank,blank,'S','qReject'),
    tmTransition('qCheckZ','Z','Z','R','qCheckZ'),
    tmTransition('qCheckZ','a','a','S','qReject'),
    tmTransition('qCheckZ','b','b','S','qReject'),
    tmTransition('qCheckZ','c','c','S','qReject'),
    tmTransition('qCheckZ','X','X','S','qReject'),
    tmTransition('qCheckZ','Y','Y','S','qReject'),
    tmTransition('qCheckZ',blank,blank,'S','qAccept')
  ];
  return {
    type:'tm',
    states,
    alphabet:['a','b','c'],
    start:'qScanA',
    accept:['qAccept'],
    reject:['qReject'],
    blank,
    transitions
  };
}
