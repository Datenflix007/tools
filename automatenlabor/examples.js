import {anbncnTm} from './constructions.js';

/** Example models, using the identical JSON schema accepted by the editor. */
export const examples = {
  dfa: {
    title: 'DFA — Wörter enden auf ab',
    machine: {
      type:'dfa', states:['q0','q1','q2'], alphabet:['a','b'], start:'q0', accept:['q2'],
      transitions:[
        {from:'q0',read:'a',to:'q1'}, {from:'q0',read:'b',to:'q0'},
        {from:'q1',read:'a',to:'q1'}, {from:'q1',read:'b',to:'q2'},
        {from:'q2',read:'a',to:'q1'}, {from:'q2',read:'b',to:'q0'}
      ]
    }, reference:'ends-ab', word:'aab'
  },
  nfa: {
    title: 'NFA — Wörter enden auf ab',
    machine: {
      type:'nfa', states:['q0','q1','q2'], alphabet:['a','b'], start:'q0', accept:['q2'],
      transitions:[
        {from:'q0',read:'a',to:'q0'}, {from:'q0',read:'b',to:'q0'},
        {from:'q0',read:'a',to:'q1'}, {from:'q1',read:'b',to:'q2'}
      ]
    }, reference:'ends-ab', word:'aab'
  },
  pda: {
    title: 'PDA — L = { aⁿbⁿ | n ≥ 0 }',
    machine: {
      type:'pda', states:['q0','q1','qAccept'], alphabet:['a','b'], start:'q0', accept:['qAccept'],
      initialStack:['Z'], acceptance:'final',
      transitions:[
        {from:'q0',read:'a',pop:'ε',to:'q0',push:['A']},
        {from:'q0',read:'b',pop:'A',to:'q1',push:[]},
        {from:'q1',read:'b',pop:'A',to:'q1',push:[]},
        {from:'q0',read:'ε',pop:'Z',to:'qAccept',push:[]},
        {from:'q1',read:'ε',pop:'Z',to:'qAccept',push:[]}
      ]
    }, reference:'anbn', word:'aaabbb'
  },
  tm: {
    title: 'TM — Wörter mit mindestens einem b',
    machine: {
      type:'tm', states:['q0','qAccept','qReject'], alphabet:['a','b'], start:'q0',
      accept:['qAccept'], reject:['qReject'], blank:'□',
      transitions:[
        {from:'q0',read:'a',write:'a',move:'R',to:'q0'},
        {from:'q0',read:'b',write:'b',move:'S',to:'qAccept'},
        {from:'q0',read:'□',write:'□',move:'S',to:'qReject'}
      ]
    }, reference:'contains-b', word:'aaab'
  },
  'even-a': {
    title: 'DFA — gerade Anzahl von a',
    description: 'Der Automat merkt nur die Parität der bisher gelesenen a-Symbole.',
    method: 'DFA über zwei Restklassen modulo 2.',
    kind: 'modulo-count',
    machine: {
      type:'dfa', states:['qEven','qOdd'], alphabet:['a','b'], start:'qEven', accept:['qEven'],
      transitions:[
        {from:'qEven',read:'a',to:'qOdd'}, {from:'qEven',read:'b',to:'qEven'},
        {from:'qOdd',read:'a',to:'qEven'}, {from:'qOdd',read:'b',to:'qOdd'}
      ]
    }, reference:'even-a', word:'aab'
  },
  'regex-abb': {
    title: 'Regulärer Ausdruck — (a|b)*abb',
    inputMode:'regex',
    regex:'(a|b)*abb',
    target:'min-dfa',
    word:'aabb'
  },
  'diagram-wxyz': {
    title: 'DFA — Diagrammreferenz W/X/Y/Z',
    description: 'Diagramm-Prüffall: W ist Startzustand; W, X und Y sind akzeptierend; Z ist nicht akzeptierend. Selbstschleifen, Gegenkanten und gebündelte Kanten bleiben aus dem echten DFA-Modell ableitbar.',
    method: 'Vollständiger DFA-Prüffall für Zustandsdiagramm, Layout und Simulation.',
    kind: 'json',
    machine: {
      type:'dfa', states:['W','X','Y','Z'], alphabet:['a','b'], start:'W', accept:['W','X','Y'],
      transitions:[
        {from:'W',read:'a',to:'W'}, {from:'W',read:'b',to:'X'},
        {from:'X',read:'a',to:'Y'}, {from:'X',read:'b',to:'Z'},
        {from:'Y',read:'a',to:'X'}, {from:'Y',read:'b',to:'Y'},
        {from:'Z',read:'a',to:'Z'}, {from:'Z',read:'b',to:'Z'}
      ]
    },
    word:'aba',
    steps:[
      'W ist Start- und Endzustand; X und Y sind Endzustände, Z nicht.',
      'Die Schleifen W —a→ W, Y —b→ Y und Z —a,b→ Z testen die Schleifendarstellung.',
      'X ↔ Y testet gegenläufige, getrennt gekrümmte Kanten.'
    ]
  },
  'tm-anbncn': {
    title: 'TM — L = { aⁿbⁿcⁿ | n ≥ 0 }',
    description: 'Die Vorlage markiert nacheinander passende a-, b- und c-Symbole und prüft danach den Rest.',
    method: 'Geprüfte TM-Vorlage mit X/Y/Z-Bandmarkierungen.',
    kind: 'anbncn',
    machine: anbncnTm(),
    reference:'anbncn',
    word:'aabbcc',
    steps:[
      'Markiere pro Durchlauf ein a als X, ein b als Y und ein c als Z.',
      'Kehre zum Bandanfang zurück und wiederhole.',
      'Prüfe abschließend, dass nur Y*Z* verbleibt.'
    ]
  }
};
