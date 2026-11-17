/**
 * Formal regular expressions and constructive finite-automata algorithms.
 *
 * Grammar (white space is ignored):
 *
 *   expression   := alternative
 *   alternative  := concatenation ("|" concatenation)*
 *   concatenation := repetition+
 *   repetition   := atom ("*" | "+" | "?")*
 *   atom         := literal | "ε" | "∅" | "(" expression ")"
 *
 * A literal is one Unicode code point other than whitespace and the reserved
 * grammar characters. This deliberately is not JavaScript RegExp syntax.
 */

export const EPSILON = 'ε';
export const EMPTY_SET = '∅';

const RESERVED = new Set(['|', '*', '+', '?', '(', ')', EPSILON, EMPTY_SET]);

export class RegularExpressionSyntaxError extends Error {
  constructor(message, offset) {
    super(`Regulärer Ausdruck: ${message} (Position ${offset + 1}).`);
    this.name = 'RegularExpressionSyntaxError';
    this.offset = offset;
  }
}

function syntaxError(message, offset) {
  throw new RegularExpressionSyntaxError(message, offset);
}

function codePoints(source) {
  const points = [];
  for (let offset = 0; offset < source.length;) {
    const symbol = String.fromCodePoint(source.codePointAt(offset));
    points.push({symbol, offset});
    offset += symbol.length;
  }
  return points;
}

function node(type, properties = {}) {
  return {type, ...properties};
}

function isWhitespace(symbol) {
  return /\s/u.test(symbol);
}

/** Parse a formal regular expression into a deterministic syntax tree. */
export function parseRegularExpression(source) {
  if (typeof source !== 'string') throw new TypeError('Der reguläre Ausdruck muss Text sein.');
  const tokens = codePoints(source).filter(token => !isWhitespace(token.symbol));
  let cursor = 0;
  const current = () => tokens[cursor];
  const consume = () => tokens[cursor++];
  const beginsAtom = token => Boolean(token) && !['|', ')', '*', '+', '?'].includes(token.symbol);

  function parseAtom() {
    const token = current();
    if (!token) syntaxError('Ausdruck erwartet', source.length);
    if (token.symbol === '(') {
      consume();
      if (current()?.symbol === ')') syntaxError('Leere Klammerung ist nicht erlaubt; schreibe ε für das leere Wort', current().offset);
      const inner = parseAlternative();
      if (current()?.symbol !== ')') syntaxError('Schließende Klammer fehlt', token.offset);
      consume();
      return inner;
    }
    if (token.symbol === EPSILON) {
      consume();
      return node('epsilon');
    }
    if (token.symbol === EMPTY_SET) {
      consume();
      return node('empty');
    }
    if (RESERVED.has(token.symbol)) {
      syntaxError(`„${token.symbol}“ kann hier nicht beginnen`, token.offset);
    }
    consume();
    return node('literal', {symbol: token.symbol});
  }

  function parseRepetition() {
    let expression = parseAtom();
    while (['*', '+', '?'].includes(current()?.symbol)) {
      const operator = consume();
      expression = node(operator.symbol === '*' ? 'star' : operator.symbol === '+' ? 'plus' : 'optional', {expression});
    }
    return expression;
  }

  function parseConcatenation() {
    if (!beginsAtom(current())) {
      const at = current()?.offset ?? source.length;
      syntaxError('Term für eine Konkatenation erwartet', at);
    }
    let expression = parseRepetition();
    while (beginsAtom(current())) {
      expression = node('concat', {left: expression, right: parseRepetition()});
    }
    return expression;
  }

  function parseAlternative() {
    let expression = parseConcatenation();
    while (current()?.symbol === '|') {
      const bar = consume();
      if (!beginsAtom(current())) {
        syntaxError('Rechter Term nach „|“ erwartet; ε muss ausdrücklich geschrieben werden', current()?.offset ?? bar.offset + 1);
      }
      expression = node('union', {left: expression, right: parseConcatenation()});
    }
    return expression;
  }

  if (tokens.length === 0) syntaxError('Leerer Ausdruck; schreibe ε für das leere Wort', 0);
  const ast = parseAlternative();
  if (current()) {
    const token = current();
    if (token.symbol === ')') syntaxError('Unerwartete schließende Klammer', token.offset);
    syntaxError(`Unerwartetes Zeichen „${token.symbol}“`, token.offset);
  }
  return ast;
}

function astPrecedence(ast) {
  if (ast.type === 'union') return 1;
  if (ast.type === 'concat') return 2;
  if (['star', 'plus', 'optional'].includes(ast.type)) return 3;
  return 4;
}

function assertAst(ast) {
  if (!ast || typeof ast !== 'object') throw new TypeError('Ein Syntaxbaum-Objekt wird erwartet.');
  switch (ast.type) {
    case 'literal':
      if (typeof ast.symbol !== 'string' || [...ast.symbol].length !== 1 || RESERVED.has(ast.symbol) || isWhitespace(ast.symbol)) {
        throw new TypeError('Ungültiges Literal im Syntaxbaum.');
      }
      return;
    case 'epsilon':
    case 'empty':
      return;
    case 'union':
    case 'concat':
      assertAst(ast.left);
      assertAst(ast.right);
      return;
    case 'star':
    case 'plus':
    case 'optional':
      assertAst(ast.expression);
      return;
    default:
      throw new TypeError(`Unbekannter Syntaxbaum-Knoten „${ast.type}“.`);
  }
}

/** Turn an AST back into the documented, unambiguous formal syntax. */
export function formatRegularExpression(ast) {
  assertAst(ast);
  function write(item, outerPrecedence = 0) {
    const precedence = astPrecedence(item);
    let text;
    switch (item.type) {
      case 'literal': text = item.symbol; break;
      case 'epsilon': text = EPSILON; break;
      case 'empty': text = EMPTY_SET; break;
      case 'union': text = `${write(item.left, precedence)}|${write(item.right, precedence)}`; break;
      case 'concat': text = `${write(item.left, precedence)}${write(item.right, precedence)}`; break;
      case 'star': text = `${write(item.expression, precedence)}*`; break;
      case 'plus': text = `${write(item.expression, precedence)}+`; break;
      case 'optional': text = `${write(item.expression, precedence)}?`; break;
      default: throw new TypeError(`Unbekannter Syntaxbaum-Knoten „${item.type}“.`);
    }
    return precedence < outerPrecedence ? `(${text})` : text;
  }
  return write(ast);
}

/** A small serializable tree intended for an accessible construction view. */
export function astToTree(ast) {
  assertAst(ast);
  const labels = {
    literal: 'Symbol', epsilon: 'ε', empty: '∅', union: 'Alternative |',
    concat: 'Konkatenation', star: 'Kleene-Stern *', plus: 'Plus +', optional: 'Optional ?'
  };
  if (ast.type === 'literal') return {label: `${labels.literal}: ${ast.symbol}`, children: []};
  if (ast.type === 'epsilon' || ast.type === 'empty') return {label: labels[ast.type], children: []};
  if (ast.type === 'union' || ast.type === 'concat') {
    return {label: labels[ast.type], children: [astToTree(ast.left), astToTree(ast.right)]};
  }
  return {label: labels[ast.type], children: [astToTree(ast.expression)]};
}

function collectAlphabet(ast, ordered = []) {
  if (ast.type === 'literal' && !ordered.includes(ast.symbol)) ordered.push(ast.symbol);
  else if (ast.type === 'union' || ast.type === 'concat') {
    collectAlphabet(ast.left, ordered);
    collectAlphabet(ast.right, ordered);
  } else if (['star', 'plus', 'optional'].includes(ast.type)) collectAlphabet(ast.expression, ordered);
  return ordered;
}

/**
 * Build an ε-NFA using Thompson's construction. The return value is directly
 * accepted by the existing `parseMachine` function.
 */
export function buildThompsonNfa(astOrSource) {
  const ast = typeof astOrSource === 'string' ? parseRegularExpression(astOrSource) : astOrSource;
  assertAst(ast);
  let nextState = 0;
  const fresh = () => `r${nextState++}`;
  const transitions = [];
  const connect = (from, read, to) => transitions.push({from, read, to});

  function build(item) {
    const start = fresh();
    const end = fresh();
    switch (item.type) {
      case 'literal':
        connect(start, item.symbol, end);
        break;
      case 'epsilon':
        connect(start, EPSILON, end);
        break;
      case 'empty':
        break;
      case 'concat': {
        const left = build(item.left), right = build(item.right);
        connect(start, EPSILON, left.start);
        connect(left.end, EPSILON, right.start);
        connect(right.end, EPSILON, end);
        break;
      }
      case 'union': {
        const left = build(item.left), right = build(item.right);
        connect(start, EPSILON, left.start);
        connect(start, EPSILON, right.start);
        connect(left.end, EPSILON, end);
        connect(right.end, EPSILON, end);
        break;
      }
      case 'star': {
        const child = build(item.expression);
        connect(start, EPSILON, end);
        connect(start, EPSILON, child.start);
        connect(child.end, EPSILON, child.start);
        connect(child.end, EPSILON, end);
        break;
      }
      case 'plus': {
        const child = build(item.expression);
        connect(start, EPSILON, child.start);
        connect(child.end, EPSILON, child.start);
        connect(child.end, EPSILON, end);
        break;
      }
      case 'optional': {
        const child = build(item.expression);
        connect(start, EPSILON, end);
        connect(start, EPSILON, child.start);
        connect(child.end, EPSILON, end);
        break;
      }
      default:
        throw new TypeError(`Unbekannter Syntaxbaum-Knoten „${item.type}“.`);
    }
    return {start, end};
  }

  const fragment = build(ast);
  const states = Array.from({length: nextState}, (_, index) => `r${index}`);
  return {
    type: 'nfa',
    states,
    alphabet: collectAlphabet(ast),
    start: fragment.start,
    accept: [fragment.end],
    transitions
  };
}

function assertMachine(machine) {
  if (!machine || typeof machine !== 'object' || !['dfa', 'nfa'].includes(machine.type)) {
    throw new TypeError('Ein DFA oder NFA im Automatenlabor-JSON-Format wird erwartet.');
  }
  if (!Array.isArray(machine.states) || !Array.isArray(machine.alphabet) || !Array.isArray(machine.accept) || !Array.isArray(machine.transitions)) {
    throw new TypeError('Der Automat enthält nicht alle erforderlichen Listen.');
  }
  if (!machine.states.includes(machine.start)) throw new TypeError('Der Startzustand fehlt in states.');
  for (const state of machine.accept) if (!machine.states.includes(state)) throw new TypeError('Ein Endzustand fehlt in states.');
}

function orderedUnique(values) {
  const output = [];
  for (const value of values) if (!output.includes(value)) output.push(value);
  return output;
}

function resolveAlphabet(machine, extraAlphabet = []) {
  const alphabet = orderedUnique([...machine.alphabet, ...extraAlphabet]);
  for (const symbol of alphabet) {
    if (typeof symbol !== 'string' || [...symbol].length !== 1 || symbol === EPSILON) {
      throw new TypeError('Das Alphabet muss aus einzelnen Symbolen ohne ε bestehen.');
    }
  }
  return alphabet;
}

function indexedTransitions(machine) {
  const byState = new Map(machine.states.map(state => [state, []]));
  for (const transition of machine.transitions) {
    if (!transition || !machine.states.includes(transition.from) || !machine.states.includes(transition.to)) {
      throw new TypeError('Übergang verweist auf einen unbekannten Zustand.');
    }
    byState.get(transition.from).push(transition);
  }
  return byState;
}

function closure(states, byState) {
  const result = new Set(states);
  const agenda = [...states];
  while (agenda.length) {
    const state = agenda.pop();
    for (const transition of byState.get(state)) {
      if (transition.read === EPSILON && !result.has(transition.to)) {
        result.add(transition.to);
        agenda.push(transition.to);
      }
    }
  }
  return result;
}

function sortedStateSet(states, originalOrder) {
  const selected = new Set(states);
  return originalOrder.filter(state => selected.has(state));
}

/** Convert a DFA/NFA to a complete DFA by ordinary subset construction. */
export function determinizeNfa(machine, extraAlphabet = []) {
  assertMachine(machine);
  const alphabet = resolveAlphabet(machine, extraAlphabet);
  const byState = indexedTransitions(machine);
  const nameForKey = new Map();
  const statesForKey = new Map();
  const queue = [];
  const transitions = [];
  const assign = set => {
    const states = sortedStateSet(set, machine.states);
    const key = JSON.stringify(states);
    if (!nameForKey.has(key)) {
      const name = `D${nameForKey.size}`;
      nameForKey.set(key, name);
      statesForKey.set(key, states);
      queue.push(key);
    }
    return nameForKey.get(key);
  };
  const start = assign(closure([machine.start], byState));
  while (queue.length) {
    const key = queue.shift();
    const from = nameForKey.get(key);
    const sourceStates = statesForKey.get(key);
    for (const symbol of alphabet) {
      const destinations = new Set();
      for (const state of sourceStates) {
        for (const transition of byState.get(state)) {
          if (transition.read === symbol) destinations.add(transition.to);
        }
      }
      const to = assign(closure(destinations, byState));
      transitions.push({from, read: symbol, to});
    }
  }
  const acceptSet = new Set(machine.accept);
  const states = [...nameForKey.values()];
  const accept = states.filter(state => {
    const key = [...nameForKey.entries()].find(([, name]) => name === state)?.[0];
    return statesForKey.get(key).some(original => acceptSet.has(original));
  });
  return {type: 'dfa', states, alphabet, start, accept, transitions};
}

function completeDfa(machine, extraAlphabet = []) {
  const dfa = determinizeNfa(machine, extraAlphabet);
  // determinizeNfa is already complete and removes unreachable states.
  return dfa;
}

function transitionMap(dfa) {
  const map = new Map();
  for (const transition of dfa.transitions) map.set(`${transition.from}\u0000${transition.read}`, transition.to);
  return map;
}

/** Minimize a DFA (or an NFA after determinization) by partition refinement. */
export function minimizeDfa(machine) {
  const dfa = completeDfa(machine);
  const transition = transitionMap(dfa);
  const accepting = dfa.states.filter(state => dfa.accept.includes(state));
  const rejecting = dfa.states.filter(state => !dfa.accept.includes(state));
  let partitions = [accepting, rejecting].filter(group => group.length);
  let changed = true;
  while (changed) {
    changed = false;
    const blockOf = new Map();
    partitions.forEach((group, index) => group.forEach(state => blockOf.set(state, index)));
    const next = [];
    for (const group of partitions) {
      const buckets = new Map();
      for (const state of group) {
        const signature = dfa.alphabet.map(symbol => blockOf.get(transition.get(`${state}\u0000${symbol}`))).join(',');
        if (!buckets.has(signature)) buckets.set(signature, []);
        buckets.get(signature).push(state);
      }
      if (buckets.size > 1) changed = true;
      next.push(...buckets.values());
    }
    partitions = next;
  }

  const finalBlockOf = new Map();
  partitions.forEach((group, index) => group.forEach(state => finalBlockOf.set(state, index)));
  const startBlock = finalBlockOf.get(dfa.start);
  const blockName = new Map([[startBlock, 'M0']]);
  const queue = [startBlock];
  const transitions = [];
  while (queue.length) {
    const block = queue.shift();
    const representative = partitions[block][0];
    for (const symbol of dfa.alphabet) {
      const targetBlock = finalBlockOf.get(transition.get(`${representative}\u0000${symbol}`));
      if (!blockName.has(targetBlock)) {
        blockName.set(targetBlock, `M${blockName.size}`);
        queue.push(targetBlock);
      }
      transitions.push({from: blockName.get(block), read: symbol, to: blockName.get(targetBlock)});
    }
  }
  const states = [...blockName.values()];
  const accept = states.filter(name => {
    const block = [...blockName.entries()].find(([, value]) => value === name)?.[0];
    return partitions[block].some(state => dfa.accept.includes(state));
  });
  return {type: 'dfa', states, alphabet: [...dfa.alphabet], start: 'M0', accept, transitions};
}

/** Build all standard construction stages for a documented regular expression. */
export function constructRegularExpression(source) {
  const ast = parseRegularExpression(source);
  const nfa = buildThompsonNfa(ast);
  const dfa = determinizeNfa(nfa);
  const minimizedDfa = minimizeDfa(dfa);
  return {
    ast,
    nfa,
    dfa,
    minimizedDfa,
    steps: [
      {title: 'Syntaxbaum', description: formatRegularExpression(ast)},
      {title: 'Thompson-Konstruktion', description: `ε-NFA mit ${nfa.states.length} Zuständen`},
      {title: 'Potenzmengenkonstruktion', description: `Vollständiger DFA mit ${dfa.states.length} Zuständen`},
      {title: 'Minimierung', description: `Minimaler DFA mit ${minimizedDfa.states.length} Zuständen`}
    ]
  };
}

/**
 * Decide DFA/NFA equivalence with a product search. A non-null witness is the
 * shortest distinguishing word in the order of the combined alphabets.
 */
export function equivalentRegularMachines(left, right) {
  assertMachine(left);
  assertMachine(right);
  const alphabet = orderedUnique([...left.alphabet, ...right.alphabet]);
  const first = completeDfa(left, alphabet);
  const second = completeDfa(right, alphabet);
  const firstTransition = transitionMap(first);
  const secondTransition = transitionMap(second);
  const acceptingFirst = new Set(first.accept);
  const acceptingSecond = new Set(second.accept);
  const start = [first.start, second.start];
  const keyOf = pair => `${pair[0]}\u0000${pair[1]}`;
  const queue = [{pair: start, word: ''}];
  const visited = new Set([keyOf(start)]);
  while (queue.length) {
    const {pair, word} = queue.shift();
    if (acceptingFirst.has(pair[0]) !== acceptingSecond.has(pair[1])) {
      return {equivalent: false, witness: word, alphabet};
    }
    for (const symbol of alphabet) {
      const next = [
        firstTransition.get(`${pair[0]}\u0000${symbol}`),
        secondTransition.get(`${pair[1]}\u0000${symbol}`)
      ];
      const key = keyOf(next);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({pair: next, word: word + symbol});
      }
    }
  }
  return {equivalent: true, witness: null, alphabet};
}
