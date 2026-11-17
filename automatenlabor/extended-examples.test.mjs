import test from 'node:test';
import assert from 'node:assert/strict';
import {examples} from './examples.js';
import {parseMachine, simulate} from './simulator.js';
import {constructRegularExpression} from './regular.js';

function accepts(machine, word, options = {}) {
  return simulate(parseMachine(machine), word, {
    maxSteps: 1000, maxConfigs: 20000, maxStack: 200, maxTapeCells: 300, maxHeadDistance: 300,
    ...options
  }).status === 'accepted';
}

test('erweitertes DFA-Beispiel für gerade viele a stimmt mit den Testwörtern überein', () => {
  const machine = examples['even-a'].machine;
  for (const word of ['', 'bb', 'aab', 'aba']) assert.equal(accepts(machine, word), true, word);
  for (const word of ['a', 'ab', 'ba']) assert.equal(accepts(machine, word), false, word);
});

test('RegEx-Beispiel (a|b)*abb liefert einen prüfbaren minimalen DFA', () => {
  const machine = constructRegularExpression(examples['regex-abb'].regex).minimizedDfa;
  for (const word of ['abb', 'aabb', 'babb']) assert.equal(accepts(machine, word), true, word);
  for (const word of ['', 'ab', 'abba']) assert.equal(accepts(machine, word), false, word);
});

test('W/X/Y/Z-Diagrammbeispiel erfüllt die dokumentierten DFA-Invarianten', () => {
  const machine = parseMachine(examples['diagram-wxyz'].machine);
  assert.equal(machine.start, 'W');
  assert.deepEqual(machine.accept, ['W', 'X', 'Y']);
  assert.equal(machine.accept.includes('Z'), false);
  for (const state of machine.states) {
    for (const symbol of machine.alphabet) {
      assert.equal(machine.transitions.filter(item => item.from === state && item.read === symbol).length, 1);
    }
  }
  assert.equal(simulate(machine, 'ab').status, 'accepted');
  assert.equal(simulate(machine, 'bb').status, 'rejected');
});

test('erweitertes TM-Beispiel stimmt mit seinen dokumentierten Wörtern überein', () => {
  const machine = examples['tm-anbncn'].machine;
  for (const word of ['', 'abc', 'aabbcc', 'aaabbbccc']) assert.equal(accepts(machine, word), true, word);
  for (const word of ['ab', 'aabbc', 'aabbbcc', 'acb']) assert.equal(accepts(machine, word), false, word);
});
