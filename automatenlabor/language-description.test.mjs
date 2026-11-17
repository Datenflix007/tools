import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMachine, simulate } from './simulator.js';
import { interpretLanguageDescription, moduloCountDfa, predicateForDescription, suffixDfa } from './language-description.js';

test('LaTeX-Subset: Endungsbedingung wird nur mit Alphabet erkannt', () => {
  const description = interpretLanguageDescription(String.raw`L = \{ w \in \{a,b\}^{*} \mid w \text{ endet auf } ab \}`);
  assert.equal(description.status, 'supported');
  assert.equal(description.kind, 'ends-with');
  const machine = parseMachine(suffixDfa(description.alphabet, description.suffix));
  assert.equal(simulate(machine, 'aab').status, 'accepted');
  assert.equal(simulate(machine, 'aba').status, 'rejected');
});

test('LaTeX-Subset: gerade Anzahl wird als DFA-Restklasse erkannt', () => {
  const description = interpretLanguageDescription(String.raw`L = \{w \in \{a,b\}^{*} \mid \#_a(w) \equiv 0 \pmod 2\}`);
  assert.equal(description.kind, 'modulo-count');
  const machine = parseMachine(moduloCountDfa(description));
  assert.equal(simulate(machine, 'aab').status, 'accepted');
  assert.equal(simulate(machine, 'aba').status, 'accepted');
  assert.equal(simulate(machine, 'ab').status, 'rejected');
  assert.equal(predicateForDescription(description)('bb'), true);
});

test('LaTeX-Subset: a^n b^n und a^n b^n c^n bleiben bewusst Vorlagen', () => {
  const contextFree = interpretLanguageDescription(String.raw`L = \{ a^n b^n \mid n \geq 0 \}`);
  const contextSensitive = interpretLanguageDescription(String.raw`L = \{ a^n b^n c^n \mid n \geq 0 \}`);
  assert.deepEqual([contextFree.status, contextFree.kind, contextFree.target], ['supported', 'anbn', 'pda']);
  assert.deepEqual([contextSensitive.status, contextSensitive.kind, contextSensitive.target], ['supported', 'anbncn', 'tm']);
});

test('LaTeX-Subset: nicht dokumentierte Aussage wird nicht geraten', () => {
  const description = interpretLanguageDescription(String.raw`L = \{ w \mid w \text{ hat genau doppelt so viele a wie b} \}`);
  assert.equal(description.status, 'unsupported');
});
