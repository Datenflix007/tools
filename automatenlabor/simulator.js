/**
 * Automatenlabor — reine, deterministische Algorithmen; keine KI und keine API.
 * Akzeptanz wird durch BFS/DFS des Konfigurationsgraphen geprüft.
 */
export const EPSILON = 'ε';
const TYPES = new Set(['dfa', 'nfa', 'pda', 'tm']);

function fail(message) { throw new Error(message); }
function nonemptyString(value, label) {
  if (typeof value !== 'string' || value.length === 0) fail(`${label}: nichtleere Zeichenkette erwartet.`);
  return value;
}
function uniqueStrings(value, label, allowEmpty = true) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) fail(`${label}: Liste erwartet.`);
  for (const [i, v] of value.entries()) nonemptyString(v, `${label}[${i}]`);
  if (new Set(value).size !== value.length) fail(`${label}: doppelte Einträge.`);
  return [...value];
}
function oneSymbol(s, label) {
  nonemptyString(s, label);
  if ([...s].length !== 1) fail(`${label}: genau ein Unicode-Zeichen erwartet.`);
}
function isEpsilon(s) { return s === EPSILON || s === ''; }
function readSymbol(s, label, alphabet, allowEpsilon) {
  if (allowEpsilon && isEpsilon(s)) return EPSILON;
  if (!alphabet.includes(s)) fail(`${label}: „${s}“ liegt nicht im Eingabealphabet.`);
  return s;
}

/** Parses and validates a JSON machine. All errors are shown before any simulation. */
export function parseMachine(source) {
  let obj;
  try { obj = typeof source === 'string' ? JSON.parse(source) : source; }
  catch (err) { fail(`Ungültiges JSON: ${err.message}`); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail('Automatenbeschreibung muss ein JSON-Objekt sein.');
  const type = obj.type;
  if (!TYPES.has(type)) fail('type muss dfa, nfa, pda oder tm sein.');
  const states = uniqueStrings(obj.states, 'states', false);
  const alphabet = uniqueStrings(obj.alphabet, 'alphabet');
  for (const symbol of alphabet) {
    oneSymbol(symbol, 'alphabet');
    if (isEpsilon(symbol)) fail('ε darf nicht Teil des Eingabealphabets sein.');
  }
  if (alphabet.includes('')) fail('Leere Alphabetzeichen sind nicht erlaubt.');
  const start = nonemptyString(obj.start, 'start');
  if (!states.includes(start)) fail('start ist kein Zustand aus states.');
  const accept = uniqueStrings(obj.accept, 'accept');
  for (const state of accept) if (!states.includes(state)) fail(`Unbekannter Endzustand: ${state}`);
  if (!Array.isArray(obj.transitions)) fail('transitions muss eine Liste sein.');

  const m = {
    type, states, alphabet, start, accept,
    transitions: [], reject: [], initialStack: null, acceptance: null, blank: null
  };
  if (type === 'pda') {
    m.initialStack = uniqueStrings(obj.initialStack ?? ['Z'], 'initialStack');
    m.acceptance = obj.acceptance ?? 'final';
    if (!['final', 'empty', 'both'].includes(m.acceptance)) fail('acceptance: final, empty oder both erwartet.');
  }
  if (type === 'tm') {
    m.blank = obj.blank ?? '□';
    oneSymbol(m.blank, 'blank');
    if (alphabet.includes(m.blank)) fail('Das Blankzeichen darf nicht im Eingabealphabet liegen.');
    m.reject = uniqueStrings(obj.reject ?? [], 'reject');
    for (const state of m.reject) {
      if (!states.includes(state)) fail(`Unbekannter Ablehnungszustand: ${state}`);
      if (accept.includes(state)) fail(`Zustand ${state} ist gleichzeitig akzeptierend und ablehnend.`);
    }
  }
  const seenDfa = new Set();
  for (const [i, raw] of obj.transitions.entries()) {
    const label = `transitions[${i}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`${label}: Objekt erwartet.`);
    const from = nonemptyString(raw.from, `${label}.from`);
    const to = nonemptyString(raw.to, `${label}.to`);
    if (!states.includes(from) || !states.includes(to)) fail(`${label}: unbekannter Zustand.`);
    const t = {from, to};
    if (type === 'dfa' || type === 'nfa') {
      t.read = readSymbol(raw.read, `${label}.read`, alphabet, type === 'nfa');
      if (type === 'dfa') {
        const key = JSON.stringify([from, t.read]);
        if (seenDfa.has(key)) fail(`${label}: DFA hat mehrere Übergänge für (${from}, ${t.read}).`);
        seenDfa.add(key);
      }
    } else if (type === 'pda') {
      t.read = readSymbol(raw.read, `${label}.read`, alphabet, true);
      t.pop = raw.pop ?? EPSILON;
      if (t.pop !== EPSILON && t.pop !== '') nonemptyString(t.pop, `${label}.pop`);
      if (t.pop === '') t.pop = EPSILON;
      if (!Array.isArray(raw.push)) fail(`${label}.push: Liste erwartet (oberstes Symbol zuerst).`);
      t.push = raw.push.map((s, j) => nonemptyString(s, `${label}.push[${j}]`));
    } else {
      t.read = raw.read;
      t.write = raw.write;
      t.move = raw.move;
      oneSymbol(t.read, `${label}.read`);
      oneSymbol(t.write, `${label}.write`);
      if (!['L', 'R', 'S'].includes(t.move)) fail(`${label}.move: L, R oder S erwartet.`);
    }
    m.transitions.push(t);
  }
  if (type === 'dfa') {
    for (const state of states) for (const symbol of alphabet) {
      if (!seenDfa.has(JSON.stringify([state, symbol]))) {
        fail(`DFA unvollständig: Übergang (${state}, ${symbol}) fehlt. Ein DFA benötigt genau einen Übergang je Zustand und Eingabesymbol.`);
      }
    }
  }
  m.byState = new Map(states.map(s => [s, []]));
  for (const t of m.transitions) m.byState.get(t.from).push(t);
  return m;
}

function machineInput(word, alphabet) {
  if (typeof word !== 'string') fail('Das Wort muss eine Zeichenkette sein.');
  const symbols = [...word];
  for (const sym of symbols) if (!alphabet.includes(sym)) fail(`Eingabewort enthält „${sym}“, nicht im Alphabet.`);
  return symbols;
}
function currentTapeSymbol(node, blank) { return node.tape.get(node.head) ?? blank; }
function keyFor(node, type) {
  if (type === 'dfa' || type === 'nfa') return JSON.stringify([node.state, node.index]);
  if (type === 'pda') return JSON.stringify([node.state, node.index, node.stack]);
  const entries = [...node.tape.entries()].sort((a,b)=>a[0]-b[0]);
  return JSON.stringify([node.state, node.head, entries]);
}
function snapshot(node, machine, symbols) {
  const obj = {
    state: node.state, position: node.index ?? null,
    remaining: node.index == null ? null : symbols.slice(node.index).join(''),
    depth: node.depth, action: node.action
  };
  if (machine.type === 'pda') obj.stackTopFirst = [...node.stack].reverse();
  if (machine.type === 'tm') {
    obj.head = node.head;
    obj.tape = [];
    for (let p = node.head - 4; p <= node.head + 4; p++) {
      obj.tape.push({position: p, symbol: node.tape.get(p) ?? machine.blank, atHead: p === node.head});
    }
  }
  return obj;
}
function traceOf(node, machine, symbols) {
  const path = [];
  for (let n = node; n; n = n.parent) path.push(snapshot(n, machine, symbols));
  return path.reverse();
}
function accepts(node, machine, size) {
  if (machine.type === 'tm') return machine.accept.includes(node.state);
  if (node.index !== size) return false;
  if (machine.type === 'pda') {
    const byFinal = machine.accept.includes(node.state);
    const byEmpty = node.stack.length === 0;
    return machine.acceptance === 'final' ? byFinal
      : machine.acceptance === 'empty' ? byEmpty : byFinal && byEmpty;
  }
  return machine.accept.includes(node.state);
}
function actionOf(t, type) {
  if (type === 'pda') return `${t.from} — ${t.read}, pop ${t.pop}, push ${t.push.join(' ') || 'ε'} → ${t.to}`;
  if (type === 'tm') return `${t.from} — ${t.read} / ${t.write}, ${t.move} → ${t.to}`;
  return `${t.from} — ${t.read} → ${t.to}`;
}
function successors(node, machine, symbols, limits) {
  const output = [];
  let blockedByLimit = false;
  for (const t of machine.byState.get(node.state)) {
    if (machine.type === 'dfa' || machine.type === 'nfa') {
      if (t.read !== EPSILON && symbols[node.index] !== t.read) continue;
      const nextIndex = node.index + (t.read === EPSILON ? 0 : 1);
      output.push({...node, state:t.to, index:nextIndex, depth:node.depth+1, parent:node, action:actionOf(t,machine.type)});
    } else if (machine.type === 'pda') {
      if (t.read !== EPSILON && symbols[node.index] !== t.read) continue;
      if (t.pop !== EPSILON && node.stack.at(-1) !== t.pop) continue;
      const stack = t.pop === EPSILON ? [...node.stack] : node.stack.slice(0,-1);
      for (let i=t.push.length-1;i>=0;i--) stack.push(t.push[i]);
      if (stack.length > limits.maxStack) { blockedByLimit = true; continue; }
      output.push({...node, state:t.to, index:node.index+(t.read===EPSILON?0:1), stack, depth:node.depth+1, parent:node, action:actionOf(t,machine.type)});
    } else {
      if (currentTapeSymbol(node, machine.blank) !== t.read) continue;
      const tape = new Map(node.tape);
      if (t.write === machine.blank) tape.delete(node.head);
      else tape.set(node.head, t.write);
      const head = node.head + (t.move==='L' ? -1 : t.move==='R' ? 1 : 0);
      if (tape.size > limits.maxTapeCells || Math.abs(head) > limits.maxHeadDistance) {
        blockedByLimit = true; continue;
      }
      output.push({...node, state:t.to, tape, head, depth:node.depth+1, parent:node, action:actionOf(t,machine.type)});
    }
  }
  return {output, blockedByLimit};
}

/**
 * Result status: accepted, rejected, unknown.
 * A rejected result is conclusive for the configured finite configuration graph
 * only when no resource bounds were reached. PDA/TM may return unknown.
 */
export function simulate(machine, word, options={}) {
  const symbols = machineInput(word, machine.alphabet);
  const strategy = options.strategy === 'dfs' ? 'dfs' : 'bfs';
  const unlimitedFinite = machine.type === 'dfa' || machine.type === 'nfa';
  const bounds = {
    maxConfigs: unlimitedFinite ? Infinity : Math.max(1, Number(options.maxConfigs ?? 3000)),
    maxSteps: unlimitedFinite ? Infinity : Math.max(0, Number(options.maxSteps ?? 120)),
    maxStack: Math.max(1, Number(options.maxStack ?? 60)),
    maxTapeCells: Math.max(1, Number(options.maxTapeCells ?? 80)),
    maxHeadDistance: Math.max(1, Number(options.maxHeadDistance ?? 120))
  };
  const initial = {state:machine.start, index:0, stack:null, tape:null, head:0, depth:0, parent:null, action:'Start'};
  if (machine.type === 'pda') initial.stack = [...machine.initialStack].reverse();
  if (machine.type === 'tm') {
    initial.index = null;
    initial.tape = new Map(symbols.map((sym,i) => [i,sym]));
    // Initial tape and stack can already exceed configured limits.
    if (initial.tape.size > bounds.maxTapeCells) fail('Eingabewort überschreitet die Bandzellen-Grenze.');
  }
  const visited = new Set([keyFor(initial, machine.type)]);
  const frontier = [initial];
  let bfsHead = 0, explored = 0, truncated = false;
  let representative = initial, bestScore = -Infinity;
  const searchLog = [];
  while (strategy === 'dfs' ? frontier.length > 0 : bfsHead < frontier.length) {
    const node = strategy === 'dfs' ? frontier.pop() : frontier[bfsHead++];
    explored++;
    if (searchLog.length < (options.logLimit ?? 70)) searchLog.push(snapshot(node,machine,symbols));
    const score = (node.index ?? 0)*10000 + node.depth;
    if (score > bestScore) {bestScore = score; representative=node;}
    if (accepts(node,machine,symbols.length)) {
      return {status:'accepted', reason:'Ein akzeptierender Berechnungspfad wurde gefunden.', explored, visited:visited.size,
        trace:traceOf(node,machine,symbols), searchLog};
    }
    if (machine.type === 'tm' && machine.reject.includes(node.state)) continue;
    if (machine.type === 'tm' && machine.accept.includes(node.state)) continue;
    const {output,blockedByLimit} = successors(node,machine,symbols,bounds);
    if (blockedByLimit) truncated = true;
    if (node.depth >= bounds.maxSteps) {
      if (output.some(n=>!visited.has(keyFor(n,machine.type)))) truncated = true;
      continue;
    }
    for (const next of output) {
      const key=keyFor(next,machine.type);
      if (visited.has(key)) continue;
      if (visited.size >= bounds.maxConfigs) {truncated = true; continue;}
      visited.add(key);
      frontier.push(next);
    }
  }
  return {
    status:truncated?'unknown':'rejected',
    reason:truncated
      ? 'Suchgrenze erreicht. Es wurde kein akzeptierender Pfad gefunden; über Ablehnung lässt sich damit nichts Sicheres aussagen.'
      : 'Der erreichbare Konfigurationsgraph wurde vollständig durchsucht; kein akzeptierender Pfad vorhanden.',
    explored, visited:visited.size,
    trace:traceOf(representative,machine,symbols), searchLog
  };
}
