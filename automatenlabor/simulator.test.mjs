import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMachine,simulate} from './simulator.js';
import {examples} from './examples.js';
import {createReference,enumerateWords,wordCount} from './reference.js';

for (const type of ['dfa','nfa','pda','tm']) {
  test(`${type}: Beispiel stimmt bis Wortlänge 5 mit Referenzsprache überein`,()=>{
    const item=examples[type];
    const m=parseMachine(item.machine),expected=createReference(item.reference);
    let checked=0;
    for (const word of enumerateWords(m.alphabet,5)) {
      const result=simulate(m,word,{maxSteps:200,maxConfigs:6000});
      assert.notEqual(result.status,'unknown',`${type} ${JSON.stringify(word)} unknown`);
      assert.equal(result.status==='accepted',expected(word),`${type} Wort ${JSON.stringify(word)}`);
      checked++;
    }
    assert.equal(checked,63);
  });
}

test('DFA: fehlende Kante und doppelte Kanten sind verboten',()=>{
  const model=structuredClone(examples.dfa.machine);
  model.transitions.pop();
  assert.throws(()=>parseMachine(model),/unvollständig/i);
  model.transitions.push({...model.transitions[0]});
  assert.throws(()=>parseMachine(model),/mehrere Übergänge/i);
});

test('NFA: Epsilon-Zyklus wird besucht, aber blockiert die Suche nicht',()=>{
  const m=parseMachine({type:'nfa',states:['q0','q1'],alphabet:['a'],start:'q0',accept:['q1'],transitions:[
    {from:'q0',read:'ε',to:'q0'},{from:'q0',read:'a',to:'q1'}
  ]});
  assert.equal(simulate(m,'a').status,'accepted');
  assert.equal(simulate(m,'').status,'rejected');
});

test('PDA: begrenzte unendliche Epsilon-Kellererzeugung => unknown',()=>{
  const m=parseMachine({type:'pda',states:['q0'],alphabet:['a'],start:'q0',accept:[],initialStack:[],transitions:[
    {from:'q0',read:'ε',pop:'ε',push:['A'],to:'q0'}
  ]});
  assert.equal(simulate(m,'',{maxSteps:3,maxConfigs:100}).status,'unknown');
});

test('TM: endloser Rechtslauf => unknown',()=>{
  const m=parseMachine({type:'tm',states:['q0'],alphabet:['a'],start:'q0',accept:[],transitions:[
    {from:'q0',read:'a',write:'a',move:'R',to:'q0'},
    {from:'q0',read:'□',write:'□',move:'R',to:'q0'}
  ]});
  assert.equal(simulate(m,'a',{maxSteps:3,maxConfigs:100}).status,'unknown');
});

test('TM: Schleifen-Konfiguration mit identischem Zustand/Band/Kopf ist vollständig erkannt',()=>{
  const m=parseMachine({type:'tm',states:['q0'],alphabet:['a'],start:'q0',accept:[],transitions:[
    {from:'q0',read:'a',write:'a',move:'S',to:'q0'},
    {from:'q0',read:'□',write:'□',move:'S',to:'q0'}
  ]});
  assert.equal(simulate(m,'a',{maxSteps:3,maxConfigs:100}).status,'rejected');
});

test('Referenz-RegEx ist vollständig verankert',()=>{
  const regex=createReference('regex','ab');
  assert.equal(regex('ab'),true);assert.equal(regex('aab'),false);
});

test('enumerateWords inklusive Epsilon und korrekter Anzahl',()=>{
  assert.deepEqual([...enumerateWords(['a','b'],2)],['','a','b','aa','ab','ba','bb']);
  assert.equal(wordCount(2,2),7);
  assert.deepEqual([...enumerateWords([],4)],['']);
});

test('PDA mit Akzeptanz über leeren Keller',()=>{
  const m=parseMachine({type:'pda',states:['q0'],alphabet:['a'],start:'q0',accept:[],initialStack:['Z'],acceptance:'empty',transitions:[
    {from:'q0',read:'ε',pop:'Z',push:[],to:'q0'}
  ]});
  assert.equal(simulate(m,'').status,'accepted');
  assert.equal(simulate(m,'a').status,'rejected');
});
