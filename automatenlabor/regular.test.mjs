import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMachine, simulate} from './simulator.js';
import {
  EPSILON, EMPTY_SET, RegularExpressionSyntaxError,
  parseRegularExpression, formatRegularExpression, astToTree,
  buildThompsonNfa, determinizeNfa, minimizeDfa,
  constructRegularExpression, equivalentRegularMachines
} from './regular.js';

function accepts(machine, word) {
  return simulate(parseMachine(machine), word).status === 'accepted';
}

test('RE-Parser beachtet Alternative, Konkatenation und Postfix-Priorität', () => {
  const ast = parseRegularExpression('a|bc*');
  assert.equal(ast.type, 'union');
  assert.equal(ast.left.type, 'literal');
  assert.equal(ast.right.type, 'concat');
  assert.equal(ast.right.right.type, 'star');
  assert.equal(formatRegularExpression(ast), 'a|bc*');
  assert.deepEqual(astToTree(ast).children.map(item => item.label), ['Symbol: a', 'Konkatenation']);
});

test('RE-Parser akzeptiert ε, ∅, Unicode und die Abkürzungen + und ?', () => {
  const ast = parseRegularExpression(`(${EPSILON}|ä+)b?${EMPTY_SET}`);
  assert.equal(formatRegularExpression(ast), `(ε|ä+)b?∅`);
  assert.equal(ast.type, 'concat');
});

test('RE-Parser meldet konkrete, nicht stillschweigend reparierte Syntaxfehler', () => {
  for (const source of ['', 'a|', '|a', 'a||b', '()', '(ab', 'a)']) {
    assert.throws(() => parseRegularExpression(source), error => (
      error instanceof RegularExpressionSyntaxError && Number.isInteger(error.offset) && /Position/.test(error.message)
    ), source);
  }
});

test('Thompson-ε-NFA wird im bestehenden JSON-Schema erzeugt', () => {
  const nfa = buildThompsonNfa('(a|b)*abb');
  assert.equal(nfa.type, 'nfa');
  assert.deepEqual(nfa.alphabet, ['a', 'b']);
  assert.ok(nfa.transitions.some(transition => transition.read === EPSILON));
  for (const word of ['abb', 'aabb', 'babb', 'aaabb']) assert.equal(accepts(nfa, word), true, word);
  for (const word of ['', 'ab', 'abba', 'bba']) assert.equal(accepts(nfa, word), false, word);
});

test('Thompson-Konstruktion behandelt ε und ∅ mathematisch korrekt', () => {
  const epsilonNfa = buildThompsonNfa('ε');
  assert.equal(accepts(epsilonNfa, ''), true);
  const emptyNfa = buildThompsonNfa('a∅');
  assert.equal(accepts(emptyNfa, ''), false);
  assert.equal(accepts(emptyNfa, 'a'), false);
});

test('Potenzmengenkonstruktion liefert einen vollständigen DFA', () => {
  const nfa = buildThompsonNfa('a?b');
  const dfa = determinizeNfa(nfa);
  assert.equal(dfa.type, 'dfa');
  for (const state of dfa.states) {
    for (const symbol of dfa.alphabet) {
      assert.equal(dfa.transitions.filter(t => t.from === state && t.read === symbol).length, 1);
    }
  }
  for (const word of ['', 'a', 'b', 'ab', 'bb', 'aab']) {
    assert.equal(accepts(dfa, word), accepts(nfa, word), word);
  }
});

test('DFA-Minimierung reduziert gleichwertige Zustände und erhält die Sprache', () => {
  const construction = constructRegularExpression('(a|b)*abb');
  const minimal = construction.minimizedDfa;
  assert.equal(minimal.states.length, 4);
  for (const word of ['', 'a', 'abb', 'aabb', 'babb', 'abba', 'abab']) {
    assert.equal(accepts(minimal, word), accepts(construction.nfa, word), word);
  }
});

test('DFA/NFA-Äquivalenz liefert den kürzesten Gegenbeweis', () => {
  const left = buildThompsonNfa('a*');
  const right = buildThompsonNfa('(aa)*');
  const result = equivalentRegularMachines(left, right);
  assert.deepEqual(result, {equivalent: false, witness: 'a', alphabet: ['a']});
  const equal = equivalentRegularMachines(left, minimizeDfa(determinizeNfa(left)));
  assert.deepEqual(equal, {equivalent: true, witness: null, alphabet: ['a']});
});

test('Äquivalenz erkennt ε als Gegenbeispiel', () => {
  const result = equivalentRegularMachines(buildThompsonNfa('a*'), buildThompsonNfa('aa*'));
  assert.equal(result.equivalent, false);
  assert.equal(result.witness, '');
});
