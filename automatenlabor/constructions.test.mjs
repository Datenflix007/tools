import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMachine, simulate} from './simulator.js';
import {anbnCfg, anbncnTm, cfgToPda, parseSimpleCfg} from './constructions.js';

test('CFG parser: documented S -> aSb | epsilon grammar', () => {
  const grammar = parseSimpleCfg('S → aSb | ε');
  assert.equal(grammar.start, 'S');
  assert.deepEqual(grammar.nonterminals, ['S']);
  assert.deepEqual(grammar.terminals, ['a', 'b']);
  assert.deepEqual(grammar.productions, [
    {left:'S', right:['a', 'S', 'b']},
    {left:'S', right:[]}
  ]);
});

test('CFG parser: malformed and ambiguous notations fail explicitly', () => {
  assert.throws(() => parseSimpleCfg('S aSb'), /Pfeil/i);
  assert.throws(() => parseSimpleCfg('SS -> a'), /linke Seite/i);
  assert.throws(() => parseSimpleCfg('S -> aε'), /allein/i);
  assert.throws(() => parseSimpleCfg('S -> a\nS -> b'), /bereits definiert/i);
});

test('standard CFG-to-PDA construction recognizes a^n b^n', () => {
  const {machine, steps} = cfgToPda(anbnCfg());
  const parsed = parseMachine(machine);
  assert.equal(steps.length, 4);
  for (const word of ['', 'ab', 'aabb', 'aaabbb']) {
    assert.equal(simulate(parsed, word, {maxSteps:100, maxConfigs:5000, maxStack:100}).status, 'accepted', word);
  }
  for (const word of ['a', 'b', 'aab', 'abb', 'abab', 'ba']) {
    assert.equal(simulate(parsed, word, {maxSteps:100, maxConfigs:5000, maxStack:100}).status, 'rejected', word);
  }
});

test('TM template recognizes exactly selected a^n b^n c^n samples', () => {
  const parsed = parseMachine(anbncnTm());
  const limits = {maxSteps:1000, maxConfigs:20000, maxTapeCells:200, maxHeadDistance:200};
  for (const word of ['', 'abc', 'aabbcc', 'aaabbbccc']) {
    assert.equal(simulate(parsed, word, limits).status, 'accepted', word);
  }
  for (const word of ['a', 'ab', 'abbcc', 'aabbbcc', 'aabbc', 'acb', 'bac', 'abcc', 'aaccbb']) {
    assert.equal(simulate(parsed, word, limits).status, 'rejected', word);
  }
});
