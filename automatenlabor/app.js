import {parseMachine, simulate} from './simulator.js';
import {createReference, enumerateWords, wordCount} from './reference.js';
import {examples} from './examples.js';
import {astToTree, constructRegularExpression, equivalentRegularMachines} from './regular.js';
import {interpretLanguageDescription, moduloCountDfa, predicateForDescription, suffixDfa} from './language-description.js';
import {cfgToPda, parseSimpleCfg, anbncnTm} from './constructions.js';
import {
  downloadPng, downloadSvg, downloadText, renderMachineDiagram,
  renderTransitionTable, transitionTableCsv
} from './diagram.js';
import {installImageImporter} from './image-import.js';

const $ = id => document.getElementById(id);
const state = {
  machine: null,
  rawMachine: null,
  description: null,
  referencePredicate: null,
  constructionSteps: [],
  diagramSvg: null,
  diagramPositions: null,
  lastSimulation: null,
  cancelled: false,
  running: false,
  trace: [],
  traceIndex: 0,
  autoplay: null,
  lastReport: null
};

function textElement(tagName, content, className = '') {
  const element = document.createElement(tagName);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}

function tag(text, className) {
  return textElement('span', text, className);
}

function readableWord(word) {
  return word === '' ? 'ε (leeres Wort)' : word;
}

function statusLabel(status) {
  return ({accepted: 'Akzeptiert', rejected: 'Abgelehnt', unknown: 'Unbekannt', invalid: 'Ungültig'})[status] || status;
}

function number(id, low, high) {
  const value = Number($(id).value);
  if (!Number.isInteger(value) || value < low || value > high) {
    throw new Error((($(id).previousElementSibling?.textContent || id)) + ': bitte Zahl zwischen ' + low + ' und ' + high + ' eintragen.');
  }
  return value;
}

function options() {
  return {
    strategy: $('strategy').value,
    maxSteps: number('max-steps', 1, 1000),
    maxConfigs: number('max-configs', 10, 20000),
    maxStack: number('max-stack', 1, 500),
    maxTapeCells: 100,
    maxHeadDistance: 150,
    logLimit: 70
  };
}

function setNotice(message, kind = 'neutral') {
  $('validation').textContent = message;
  $('validation').className = 'notice ' + kind;
}

function showError(cause) {
  setNotice(cause?.message || String(cause), 'error');
}

function rawMachine(machine) {
  const result = {
    type: machine.type,
    states: [...machine.states],
    alphabet: [...machine.alphabet],
    start: machine.start,
    accept: [...machine.accept],
    transitions: machine.transitions.map(transition => ({
      ...transition,
      ...(Array.isArray(transition.push) ? {push: [...transition.push]} : {})
    }))
  };
  if (machine.type === 'pda') {
    result.initialStack = [...machine.initialStack];
    result.acceptance = machine.acceptance;
  }
  if (machine.type === 'tm') {
    result.blank = machine.blank;
    result.reject = [...machine.reject];
  }
  return result;
}

function sameRaw(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function clearAutoplay() {
  if (state.autoplay) window.clearInterval(state.autoplay);
  state.autoplay = null;
  $('auto-play').textContent = 'Automatisch abspielen';
}

function resetTrace() {
  clearAutoplay();
  state.trace = [];
  state.traceIndex = 0;
  state.lastSimulation = null;
  for (const id of ['step-back', 'step-forward', 'auto-play', 'reset-trace']) $(id).disabled = true;
  $('current-configuration').textContent = 'Noch keine Konfiguration ausgewählt.';
}

function renderConstructionSteps(steps, machine) {
  const box = $('construction-steps');
  box.replaceChildren();
  const list = document.createElement('ol');
  for (const step of steps || []) {
    const item = document.createElement('li');
    if (typeof step === 'string') item.textContent = step;
    else {
      item.append(textElement('strong', step.title + ': '));
      item.append(document.createTextNode(step.description));
    }
    list.append(item);
  }
  if (machine.type === 'dfa') {
    list.append(textElement('li', 'DFA-Invarianten geprüft: genau ein Startzustand, je Zustand und Alphabetsymbol genau eine Kante, keine ε-Kante und nur bekannte Zielzustände.'));
  }
  if (!list.children.length) list.append(textElement('li', 'JSON-Automat übernommen und gegen das gemeinsame Schema validiert.'));
  box.append(list);
}

function validDiagramPositions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = {};
  for (const [stateName, position] of Object.entries(value)) {
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
      result[stateName] = {x: position.x, y: position.y};
    }
  }
  return Object.keys(result).length ? result : null;
}

function importedDiagramLayout(source) {
  let object = source;
  if (typeof source === 'string') {
    try { object = JSON.parse(source); } catch { return null; }
  }
  const layout = object?.diagramLayout;
  if (!layout || typeof layout !== 'object') return null;
  return {
    mode: ['radial', 'horizontal', 'vertical'].includes(layout.mode) ? layout.mode : null,
    positions: validDiagramPositions(layout.positions)
  };
}

function machineForExport(machine = state.machine) {
  const raw = rawMachine(machine);
  if (state.diagramPositions) {
    raw.diagramLayout = {
      mode: $('diagram-layout').value,
      positions: state.diagramPositions
    };
  }
  return raw;
}

function visualDiagramState() {
  const step = state.trace[state.traceIndex] || null;
  const mode = $('diagram-trace-mode').value;
  const visitedStates = mode === 'explored'
    ? (state.lastSimulation?.searchLog || []).map(entry => entry.state)
    : state.trace.slice(0, state.traceIndex + 1).map(entry => entry.state);
  const activeTransition = state.traceIndex > 0
    ? {from: state.trace[state.traceIndex - 1].state, to: state.trace[state.traceIndex].state}
    : null;
  return {activeState: step?.state || null, activeTransition, visitedStates};
}

function renderDiagramLegend(machine) {
  const box = $('diagram-legend');
  const text = machine.type === 'pda'
    ? 'Grün: Zustand; Doppelkreis: akzeptierend; Startpfeil: Anfang. Kante „Eingabe, Pop → Push“; Push ist oben zuerst.'
    : machine.type === 'tm'
      ? 'Grün: Zustand; Doppelkreis: akzeptierend; Startpfeil: Anfang. Kante „lesen / schreiben, Bewegung“, mit L, R oder S.'
      : 'Grün: Zustand; Doppelkreis: akzeptierend; Startpfeil: Anfang. Gleiches Ziel bündelt mehrere Symbole auf einer Kante.';
  const suffix = state.trace.length
    ? ' Orange markiert den letzten Übergang; hellgrün markiert besuchte Zustände. Bei NFA/PDA/TM können mehrere Konfigurationen besucht sein.'
    : ' Zustände können per Drag-and-drop verschoben werden; die Positionen lassen sich optional im JSON-Export speichern.';
  box.textContent = text + suffix;
}

function renderDiagram() {
  if (!state.machine) return;
  const visual = visualDiagramState();
  state.diagramSvg = renderMachineDiagram($('diagram'), state.machine, {
    layout: $('diagram-layout').value,
    positions: state.diagramPositions,
    activeState: visual.activeState,
    activeTransition: visual.activeTransition,
    visitedStates: visual.visitedStates,
    onPositionsChange: positions => {
      state.diagramPositions = positions;
      $('reset-diagram-layout').disabled = false;
      $('machine-json-output').value = JSON.stringify(machineForExport(), null, 2);
      setNotice('Zustandspositionen lokal angepasst. Sie werden optional im JSON-Export als diagramLayout gespeichert.', 'success');
    }
  });
  renderDiagramLegend(state.machine);
}

function activateMachine(source, {
  steps = [],
  description = state.description,
  referencePredicate = state.referencePredicate,
  updateEditor = true
} = {}) {
  const incomingLayout = importedDiagramLayout(source);
  const machine = parseMachine(source);
  const raw = rawMachine(machine);
  state.machine = machine;
  state.rawMachine = raw;
  state.description = description;
  state.referencePredicate = referencePredicate;
  state.constructionSteps = steps;
  state.diagramPositions = incomingLayout?.positions || null;
  if (incomingLayout?.mode) $('diagram-layout').value = incomingLayout.mode;
  if (updateEditor) $('machine').value = JSON.stringify(machineForExport(machine), null, 2);
  $('machine-json-output').value = JSON.stringify(machineForExport(machine), null, 2);
  $('machine-tag').textContent = machine.type.toUpperCase();
  $('export-svg').disabled = false;
  $('export-png').disabled = false;
  $('export-table').disabled = false;
  $('reset-diagram-layout').disabled = !state.diagramPositions;
  renderTransitionTable($('transition-table'), machine);
  renderConstructionSteps(steps, machine);
  resetTrace();
  renderDiagram();
  setNotice('Gültiger ' + machine.type.toUpperCase() + ' · ' + machine.states.length + ' Zustände · ' + machine.transitions.length + ' Übergänge.', 'success');
  return machine;
}

function currentMachine() {
  const machine = parseMachine($('machine').value);
  const raw = rawMachine(machine);
  if (!state.rawMachine || !sameRaw(raw, state.rawMachine)) {
    activateMachine(raw, {
      steps: ['Manuell bearbeitete JSON-Beschreibung gegen das gemeinsame Schema validiert.'],
      description: null,
      referencePredicate: null,
      updateEditor: false
    });
  }
  return state.machine;
}

function switchMode(mode) {
  const modes = ['json', 'latex', 'regex', 'image'];
  for (const name of modes) {
    const active = name === mode;
    $('mode-' + name).classList.toggle('hidden', !active);
    const button = $('tab-' + name);
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  }
  if (mode === 'latex') $('target-model').value = 'auto';
  $('input-mode-tag').textContent = ({json: 'JSON', latex: 'LaTeX', regex: 'RegEx', image: 'lokal'})[mode];
}

function renderLatex(source) {
  const target = $('latex-preview');
  target.replaceChildren();
  target.classList.remove('latex-fallback');
  if (!source.trim()) {
    target.textContent = 'Noch keine Formel eingegeben.';
    target.classList.add('latex-fallback');
    return;
  }
  if (window.katex?.render) {
    try {
      window.katex.render(source, target, {displayMode: true, throwOnError: true, strict: 'warn'});
      return;
    } catch (cause) {
      target.textContent = 'LaTeX-Renderfehler: ' + cause.message;
      target.classList.add('latex-fallback');
      return;
    }
  }
  target.textContent = source + '\n\nKaTeX ist gerade nicht verfügbar; die Quelle bleibt unverändert sichtbar.';
  target.classList.add('latex-fallback');
}

function addDescriptionRow(list, term, value) {
  list.append(textElement('dt', term));
  list.append(textElement('dd', value));
}

function kindLabel(kind) {
  return ({
    'ends-with': 'Endungsbedingung',
    'modulo-count': 'Restklassenbedingung',
    anbn: 'Kontextfreie Vorlage aⁿbⁿ',
    anbncn: 'TM-Vorlage aⁿbⁿcⁿ',
    'regular-expression': 'Formaler regulärer Ausdruck',
    cfg: 'Kontextfreie Grammatik',
    json: 'JSON-Automat'
  })[kind] || kind;
}

function renderInterpretation(description) {
  const box = $('recognition-output');
  const marker = $('recognition-tag');
  box.replaceChildren();
  if (!description) {
    marker.textContent = 'wartet';
    box.className = 'interpretation muted';
    box.textContent = 'Die Eingabe wird nur anhand der dokumentierten Formen eingeordnet. Mehrdeutige oder nicht unterstützte Fälle erzeugen keinen geratenen Automaten.';
    return;
  }
  if (description.status !== 'supported') {
    marker.textContent = description.status === 'invalid' ? 'ungültig' : 'nicht unterstützt';
    box.className = 'interpretation';
    box.append(textElement('p', description.message, 'unsupported'));
    if (description.normalised) box.append(textElement('p', 'Unverändert normalisierte Darstellung: ' + description.normalised, 'minor'));
    return;
  }
  marker.textContent = 'unterstützt';
  box.className = 'interpretation';
  const list = document.createElement('dl');
  addDescriptionRow(list, 'Sprachstruktur', kindLabel(description.kind));
  addDescriptionRow(list, 'Eingabealphabet', description.alphabet?.join(', ') || '–');
  addDescriptionRow(list, 'Zielautomat', description.target?.toUpperCase() || '–');
  addDescriptionRow(list, 'Konstruktionsmethode', description.method || '–');
  addDescriptionRow(list, 'Begründung', description.reason || '–');
  if (description.grammar) addDescriptionRow(list, 'Verwendete CFG', description.grammar);
  box.append(list);
}

function renderSyntaxTree(tree) {
  function branch(node) {
    const item = document.createElement('li');
    item.append(document.createTextNode(node.label));
    if (node.children?.length) {
      const children = document.createElement('ul');
      for (const child of node.children) children.append(branch(child));
      item.append(children);
    }
    return item;
  }
  const box = $('syntax-tree');
  const list = document.createElement('ul');
  list.append(branch(tree));
  box.replaceChildren(list);
  box.classList.remove('muted');
}

function formalTarget() {
  return $('target-model').value;
}

function verifyTarget(requested, supported, label) {
  if (requested === 'auto' || requested === supported) return;
  if (supported === 'dfa' && (requested === 'nfa' || requested === 'min-dfa')) return;
  throw new Error(label + ' kann nur als ' + supported.toUpperCase() + ' konstruiert werden; die manuelle Auswahl ' + requested.toUpperCase() + ' ist hierfür nicht begründet.');
}

function buildDescriptionMachine(description) {
  const requested = formalTarget();
  switch (description.kind) {
    case 'ends-with':
      verifyTarget(requested, 'dfa', 'Diese Endungsbedingung');
      return {
        machine: suffixDfa(description.alphabet, description.suffix),
        steps: [
          'Erzeuge Zustände für die Länge des aktuell passenden Präfixes des Suffixes.',
          'Für jedes Symbol folgt die Kante zum längsten passenden Suffix-Präfix.',
          'Akzeptiere genau im Zustand, in dem das gewünschte Suffix vollständig passt.'
        ]
      };
    case 'modulo-count':
      verifyTarget(requested, 'dfa', 'Diese Restklassenbedingung');
      return {
        machine: moduloCountDfa(description),
        steps: [
          'Erzeuge einen Zustand für jede Restklasse modulo 2.',
          'Beim Lesen des gezählten Symbols wird zur nächsten Restklasse gewechselt.',
          'Alle anderen Alphabetsymbole erhalten die Restklasse; akzeptiert wird Rest 0.'
        ]
      };
    case 'anbn': {
      verifyTarget(requested, 'pda', 'Die Vorlage aⁿbⁿ');
      return cfgToPda(parseSimpleCfg(description.grammar));
    }
    case 'anbncn':
      verifyTarget(requested, 'tm', 'Die Vorlage aⁿbⁿcⁿ');
      return {
        machine: anbncnTm(),
        steps: [
          'Markiere pro Durchlauf ein a als X, danach ein passendes b als Y und ein c als Z.',
          'Kehre zum Bandanfang zurück und wiederhole den Durchlauf.',
          'Nach dem letzten a prüft die Maschine, dass nur Y*Z* übrig bleibt; ε wird akzeptiert.'
        ]
      };
    default:
      throw new Error('Für diese erkannte Form ist keine Konstruktion implementiert.');
  }
}

function analyseLatex(construct = false) {
  const source = $('latex-source').value;
  renderLatex(source);
  const description = interpretLanguageDescription(source);
  state.description = description;
  renderInterpretation(description);
  if (description.status !== 'supported') {
    setNotice(description.message, description.status === 'invalid' ? 'error' : 'neutral');
    return;
  }
  state.referencePredicate = predicateForDescription(description);
  if (!construct) {
    setNotice(kindLabel(description.kind) + ' erkannt. Prüfe die Einordnung und starte die Konstruktion erst nach deiner Bestätigung.', 'success');
    return;
  }
  const construction = buildDescriptionMachine(description);
  activateMachine(construction.machine, {
    steps: construction.steps,
    description,
    referencePredicate: state.referencePredicate
  });
  $('reference').value = 'active-description';
}

function constructCfg() {
  const grammar = parseSimpleCfg($('cfg-source').value);
  const construction = cfgToPda(grammar);
  const description = {
    status: 'supported',
    kind: 'cfg',
    alphabet: grammar.terminals,
    target: 'pda',
    method: 'Standardkonstruktion CFG → NPDA.',
    reason: 'Die CFG wurde nur nach der dokumentierten Ein-Zeichen-Grammatik geparst.'
  };
  renderInterpretation(description);
  activateMachine(construction.machine, {
    steps: construction.steps,
    description,
    referencePredicate: null
  });
  setNotice('Kellerautomat aus der formalen CFG konstruiert. Eine allgemeine CFG-Mitgliedschaft wird nicht als Referenzprüfer behauptet.', 'success');
}

function constructRegex() {
  const source = $('formal-regex').value;
  const construction = constructRegularExpression(source);
  const requested = formalTarget();
  if (requested === 'pda' || requested === 'tm') {
    throw new Error('Ein formaler regulärer Ausdruck erzeugt hier nur ε-NFA, DFA oder minimalen DFA – keinen PDA oder TM.');
  }
  const chosen = requested === 'nfa' ? construction.nfa
    : requested === 'dfa' ? construction.dfa
      : construction.minimizedDfa;
  const referenceNfa = parseMachine(construction.nfa);
  const description = {
    status: 'supported',
    kind: 'regular-expression',
    alphabet: [...chosen.alphabet],
    target: chosen.type,
    method: 'Syntaxbaum → Thompson-ε-NFA → Potenzmengenkonstruktion → DFA-Minimierung.',
    reason: 'Die Konstruktion folgt ausschließlich den Regeln der dokumentierten formalen RegEx-Grammatik.'
  };
  const referencePredicate = word => simulate(referenceNfa, word).status === 'accepted';
  renderInterpretation(description);
  renderSyntaxTree(astToTree(construction.ast));
  activateMachine(chosen, {
    steps: construction.steps,
    description,
    referencePredicate
  });
  $('reference').value = 'active-description';
}

function loadExample() {
  const item = examples[$('example').value];
  if (!item) return;
  if (item.inputMode === 'regex') {
    switchMode('regex');
    $('formal-regex').value = item.regex;
    $('target-model').value = item.target || 'min-dfa';
    $('word').value = item.word || '';
    constructRegex();
    return;
  }
  switchMode('json');
  $('word').value = item.word || '';
  $('reference').value = item.reference || 'active-description';
  const description = item.description ? {
    status: 'supported',
    kind: item.kind || 'json',
    alphabet: [...item.machine.alphabet],
    target: item.machine.type,
    method: item.method || 'Vollständige Beispielmaschine.',
    reason: item.description
  } : null;
  const predicate = item.reference ? createReference(item.reference) : null;
  renderInterpretation(description);
  activateMachine(item.machine, {
    steps: item.steps || ['Vollständiges Beispiel im bestehenden JSON-Schema geladen.'],
    description,
    referencePredicate: predicate
  });
}

function detailsOf(step) {
  if (step.stackTopFirst) return 'Keller (Top →): ' + (step.stackTopFirst.length ? step.stackTopFirst.join(' ') : '∅');
  if (step.tape) return 'Kopf ' + step.head + ': ' + step.tape.map(cell => cell.atHead ? '[' + cell.symbol + ']' : cell.symbol).join(' ');
  return '—';
}

function positionOf(step) {
  return step.position === null ? 'Bandposition ' + step.head : step.position + ' · Rest: ' + (step.remaining || 'ε');
}

function addTableRow(body, values) {
  const row = document.createElement('tr');
  for (const value of values) row.append(textElement('td', String(value)));
  body.append(row);
  return row;
}

function renderSingle(result, word) {
  const box = $('single-result');
  box.replaceChildren();
  box.className = 'output';
  const headline = document.createElement('div');
  headline.className = 'result-headline';
  headline.append(tag(statusLabel(result.status), 'result-tag ' + result.status));
  headline.append(textElement('span', 'Wort: ' + readableWord(word), 'mono word-label'));
  box.append(headline);
  box.append(textElement('p', result.reason));
  box.append(textElement('p', 'Explorierte Konfigurationen: ' + result.explored + ' · Unterschiedliche Konfigurationen: ' + result.visited, 'minor'));
}

function renderInvalidResult(cause) {
  const box = $('single-result');
  box.replaceChildren();
  box.className = 'output';
  box.append(tag('Ungültige Automatenbeschreibung', 'result-tag invalid'));
  box.append(textElement('p', cause?.message || String(cause)));
}

function updateTracePosition() {
  const step = state.trace[state.traceIndex];
  const active = Boolean(step);
  $('step-back').disabled = !active || state.traceIndex === 0;
  $('step-forward').disabled = !active || state.traceIndex >= state.trace.length - 1;
  $('auto-play').disabled = !active || state.trace.length < 2;
  $('reset-trace').disabled = !active;
  if (!active) {
    $('current-configuration').textContent = 'Noch keine Konfiguration ausgewählt.';
    renderDiagram();
    return;
  }
  $('current-configuration').textContent = 'Schritt ' + state.traceIndex + '/' + (state.trace.length - 1) + ': ' + step.action + ' · Zustand ' + step.state + ' · ' + positionOf(step) + ' · ' + detailsOf(step);
  [...$('trace-body').children].forEach((row, index) => row.classList.toggle('current-step', index === state.traceIndex));
  renderDiagram();
}

function renderTrace(result) {
  $('diagnostics').classList.remove('hidden');
  const trace = $('trace-body');
  const log = $('log-body');
  trace.replaceChildren();
  log.replaceChildren();
  result.trace.forEach((entry, index) => addTableRow(trace, [index, entry.action, entry.state, positionOf(entry), detailsOf(entry)]));
  result.searchLog.forEach((entry, index) => addTableRow(log, [index + 1, entry.state, positionOf(entry), detailsOf(entry)]));
  clearAutoplay();
  state.lastSimulation = result;
  state.trace = result.trace;
  state.traceIndex = 0;
  updateTracePosition();
}

function executeWord() {
  try {
    const machine = currentMachine();
    const word = $('word').value;
    const result = simulate(machine, word, options());
    renderSingle(result, word);
    renderTrace(result);
  } catch (cause) {
    renderInvalidResult(cause);
    showError(cause);
  }
}

function setRunning(value) {
  state.running = value;
  $('cancel').classList.toggle('hidden', !value);
  $('run-language').disabled = value;
  $('run-word').disabled = value;
  $('load-example').disabled = value;
}

function summaryLine(parent, title, value) {
  const line = document.createElement('p');
  line.append(textElement('strong', title));
  line.append(document.createTextNode(value));
  parent.append(line);
}

function renderLanguageProgress(data, done) {
  const box = $('progress');
  box.replaceChildren();
  box.className = 'output';
  box.append(textElement('p', (done ? 'Auswertung' : 'Prüfung läuft') + ': ' + data.tested + ' Wörter untersucht (von ' + data.totalToCheck + ' vorgesehen).', 'report-title'));
  summaryLine(box, 'Akzeptiert: ', String(data.accepted));
  summaryLine(box, 'Abgelehnt: ', String(data.rejected));
  summaryLine(box, 'Unbekannt / Grenze: ', String(data.unknown.length));
  summaryLine(box, 'Gegenbeispiele: ', String(data.mismatches.length));
  if (data.mismatches.length) {
    box.append(textElement('h4', 'Gefundene Gegenbeispiele'));
    const table = document.createElement('table');
    table.className = 'witness-table';
    const header = document.createElement('thead');
    const headerRow = document.createElement('tr');
    for (const value of ['Wort', 'Referenz', 'Automat', 'Simulation']) headerRow.append(textElement('th', value));
    header.append(headerRow);
    table.append(header);
    const body = document.createElement('tbody');
    for (const item of data.mismatches.slice(0, 20)) {
      const witness = document.createElement('tr');
      witness.append(textElement('td', readableWord(item.word)));
      witness.append(textElement('td', item.expected ? 'akzeptieren' : 'ablehnen'));
      witness.append(textElement('td', statusLabel(item.actual)));
      const cell = document.createElement('td');
      const button = textElement('button', 'Spur ansehen', 'link-button');
      button.type = 'button';
      button.addEventListener('click', () => {
        $('word').value = item.word;
        executeWord();
        $('diagnostics').scrollIntoView({behavior: 'smooth'});
      });
      cell.append(button);
      witness.append(cell);
      body.append(witness);
    }
    table.append(body);
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    wrap.append(table);
    box.append(wrap);
  }
  if (done) {
    let conclusion;
    if (state.cancelled) conclusion = 'Manuell abgebrochen; nur die bisher geprüften Wörter sind berücksichtigt.';
    else if (data.mismatches.length) conclusion = 'Die Automaten-Sprache weicht nachweislich von der gewählten Referenzsprache ab.';
    else if (data.unknown.length) conclusion = 'Kein Gegenbeispiel gefunden, jedoch mindestens ein unbekanntes Ergebnis. Keine Aussage über Gleichheit.';
    else if (data.tested < data.totalPossible) conclusion = 'Kein Gegenbeispiel unter den geprüften Wörtern; das Wortlimit wurde erreicht.';
    else conclusion = 'Alle Wörter bis zur gewählten Länge stimmen überein. Dies ist ein begrenzter Worttest, kein allgemeiner Äquivalenzbeweis.';
    box.append(textElement('p', conclusion, 'conclusion'));
  }
}

function selectedReference() {
  if ($('reference').value === 'active-description') {
    if (!state.referencePredicate) {
      throw new Error('Für die aktive Eingabe gibt es keinen implementierten, entscheidbaren Referenzprüfer. Wähle eine ausdrücklich angebotene Referenzsprache.');
    }
    return state.referencePredicate;
  }
  return createReference($('reference').value, $('regex').value);
}

async function executeLanguage() {
  if (state.running) return;
  let machine;
  let predicate;
  let limit;
  let wordLimit;
  let simOptions;
  try {
    machine = currentMachine();
    predicate = selectedReference();
    limit = number('max-length', 0, 10);
    wordLimit = number('max-words', 1, 5000);
    simOptions = options();
  } catch (cause) {
    showError(cause);
    return;
  }
  state.cancelled = false;
  setRunning(true);
  const totalPossible = wordCount(machine.alphabet.length, limit);
  const data = {
    tested: 0, accepted: 0, rejected: 0, mismatches: [], unknown: [], entries: [],
    totalPossible, totalToCheck: Math.min(totalPossible, wordLimit)
  };
  try {
    for (const word of enumerateWords(machine.alphabet, limit, wordLimit)) {
      if (state.cancelled) break;
      const expected = predicate(word);
      const result = simulate(machine, word, simOptions);
      data.tested++;
      if (result.status === 'accepted') data.accepted++;
      else if (result.status === 'rejected') data.rejected++;
      else data.unknown.push(word);
      const entry = {word, expected, actual: result.status};
      data.entries.push(entry);
      if (result.status !== 'unknown' && (result.status === 'accepted') !== expected) data.mismatches.push(entry);
      if (data.tested % 8 === 0) {
        renderLanguageProgress(data, false);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
  } catch (cause) {
    showError(cause);
  } finally {
    state.lastReport = data;
    $('export-results-json').disabled = false;
    $('export-results-csv').disabled = false;
    renderLanguageProgress(data, true);
    setRunning(false);
  }
}

function executeEquivalence() {
  try {
    const first = currentMachine();
    const second = parseMachine($('comparison-machine').value);
    if (!['dfa', 'nfa'].includes(first.type) || !['dfa', 'nfa'].includes(second.type)) {
      throw new Error('Eine allgemeine Äquivalenzentscheidung wird nur für DFA und NFA angeboten, nicht für PDA oder TM.');
    }
    const result = equivalentRegularMachines(rawMachine(first), rawMachine(second));
    const output = $('equivalence-output');
    output.replaceChildren();
    output.className = 'output';
    if (result.equivalent) {
      output.append(tag('Äquivalent', 'result-tag accepted'));
      output.append(textElement('p', 'Die Produktsuche der symmetrischen Differenz hat keinen erreichbaren akzeptierenden Unterschied gefunden (Alphabet: ' + (result.alphabet.join(', ') || '∅') + ').'));
    } else {
      output.append(tag('Nicht äquivalent', 'result-tag rejected'));
      output.append(textElement('p', 'Kürzestes Gegenbeispiel: ' + readableWord(result.witness) + '.'));
      output.append(textElement('p', 'Das Wort wird genau von einer der beiden endlichen Maschinen akzeptiert.', 'minor'));
    }
  } catch (cause) {
    $('equivalence-output').textContent = cause.message || String(cause);
    $('equivalence-output').className = 'output result-error';
  }
}

function copyLatex() {
  const value = $('latex-source').value;
  if (!value) return;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value).then(
      () => setNotice('LaTeX-Quelle in die Zwischenablage kopiert.', 'success'),
      () => {
        $('latex-source').select();
        setNotice('Bitte LaTeX-Quelle mit Strg+C kopieren.', 'neutral');
      }
    );
  } else {
    $('latex-source').select();
    setNotice('Bitte LaTeX-Quelle mit Strg+C kopieren.', 'neutral');
  }
}

function importJsonFile(file) {
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    setNotice('Die JSON-Datei ist größer als 2 MB und wurde nicht geladen.', 'error');
    return;
  }
  file.text().then(text => {
    $('machine').value = text;
    const machine = activateMachine(text, {
      steps: ['JSON-Datei importiert und gegen das gemeinsame Schema validiert.'],
      description: null,
      referencePredicate: null
    });
    switchMode('json');
    setNotice('JSON-Import erfolgreich: ' + machine.type.toUpperCase() + '.', 'success');
  }).catch(showError);
}

function exportReportJson() {
  if (!state.lastReport) return;
  downloadText(JSON.stringify({
    generatedAt: new Date().toISOString(),
    machine: machineForExport(),
    report: state.lastReport
  }, null, 2), 'automatenlabor-sprachpruefung.json', 'application/json;charset=utf-8');
}

function exportReportCsv() {
  if (!state.lastReport) return;
  const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
  const rows = state.lastReport.entries.map(entry => [
    entry.word || 'ε',
    entry.expected ? 'ja' : 'nein',
    statusLabel(entry.actual)
  ].map(quote).join(','));
  downloadText(['word,referenz,automat', ...rows].join('\r\n'), 'automatenlabor-sprachpruefung.csv', 'text/csv;charset=utf-8');
}

function installImporter() {
  installImageImporter({
    fileInput: $('image-file'),
    dropTarget: $('image-drop'),
    preview: $('image-preview'),
    kindInput: $('image-kind'),
    cropInputs: {x: $('crop-x'), y: $('crop-y'), width: $('crop-width'), height: $('crop-height')},
    cropButton: $('crop-image'),
    ocrButton: $('run-ocr'),
    mathOcrButton: $('run-math-ocr'),
    onStatus: setNotice,
    onImage: meta => setNotice(meta.name + ': ' + meta.width + ' × ' + meta.height + ' Pixel, ausschließlich lokal geladen.', 'success'),
    onRawOcr: text => { $('ocr-text').value = text; },
    onMathOcr: ({latex, warnings}) => {
      $('latex-source').value = latex;
      renderLatex(latex);
      switchMode('latex');
      setNotice(warnings.length ? 'Mathe-OCR liefert LaTeX mit Hinweisen: ' + warnings.join(' ') : 'Mathe-OCR liefert editierbaren LaTeX-Text. Bitte jedes Symbol prüfen und erst dann konstruieren.', 'neutral');
    }
  });
  $('use-ocr').addEventListener('click', () => {
    const text = $('ocr-text').value;
    if (!text.trim()) {
      setNotice('Es gibt noch keinen OCR-Text zur Übernahme.', 'error');
      return;
    }
    $('latex-source').value = text;
    renderLatex(text);
    switchMode('latex');
    setNotice('OCR-Rohtext wurde unverändert als editierbare LaTeX-Quelle übernommen. Prüfe und korrigiere ihn, bevor du „Automaten konstruieren“ wählst.', 'neutral');
  });
}

function bindEvents() {
  for (const button of document.querySelectorAll('.mode-tab')) {
    button.addEventListener('click', () => switchMode(button.dataset.mode));
  }
  $('load-example').addEventListener('click', () => {
    try { loadExample(); } catch (cause) { showError(cause); }
  });
  $('use-json').addEventListener('click', () => {
    try {
      activateMachine($('machine').value, {
        steps: ['JSON-Automat gegen das gemeinsame Schema validiert.'],
        description: null,
        referencePredicate: null
      });
    } catch (cause) { showError(cause); }
  });
  $('machine').addEventListener('input', () => setNotice('JSON-Beschreibung geändert – vor der nächsten Simulation oder dem Export wird sie erneut validiert.'));
  $('import-json').addEventListener('click', () => $('json-file').click());
  $('json-file').addEventListener('change', () => importJsonFile($('json-file').files?.[0]));
  $('export-json').addEventListener('click', () => {
    try {
      downloadText(JSON.stringify(machineForExport(currentMachine()), null, 2), 'automat.json', 'application/json;charset=utf-8');
    } catch (cause) { showError(cause); }
  });
  $('diagram-layout').addEventListener('change', () => {
    state.diagramPositions = null;
    $('reset-diagram-layout').disabled = true;
    if (state.machine) {
      $('machine-json-output').value = JSON.stringify(machineForExport(), null, 2);
      renderDiagram();
    }
  });
  $('diagram-trace-mode').addEventListener('change', () => {
    if (state.machine) renderDiagram();
  });
  $('reset-diagram-layout').addEventListener('click', () => {
    state.diagramPositions = null;
    $('reset-diagram-layout').disabled = true;
    $('machine-json-output').value = JSON.stringify(machineForExport(), null, 2);
    renderDiagram();
    setNotice('Automatisches Layout wiederhergestellt.', 'success');
  });
  $('analyse-latex').addEventListener('click', () => {
    try { analyseLatex(false); } catch (cause) { showError(cause); }
  });
  $('construct-latex').addEventListener('click', () => {
    try { analyseLatex(true); } catch (cause) { showError(cause); }
  });
  $('latex-source').addEventListener('input', () => renderLatex($('latex-source').value));
  $('copy-latex').addEventListener('click', copyLatex);
  $('construct-cfg').addEventListener('click', () => {
    try { constructCfg(); } catch (cause) { showError(cause); }
  });
  $('construct-regex').addEventListener('click', () => {
    try { constructRegex(); } catch (cause) { showError(cause); }
  });
  $('formal-regex').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      try { constructRegex(); } catch (cause) { showError(cause); }
    }
  });
  $('run-word').addEventListener('click', executeWord);
  $('word').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      executeWord();
    }
  });
  $('step-back').addEventListener('click', () => {
    clearAutoplay();
    state.traceIndex--;
    updateTracePosition();
  });
  $('step-forward').addEventListener('click', () => {
    clearAutoplay();
    state.traceIndex++;
    updateTracePosition();
  });
  $('reset-trace').addEventListener('click', () => {
    clearAutoplay();
    state.traceIndex = 0;
    updateTracePosition();
  });
  $('auto-play').addEventListener('click', () => {
    if (state.autoplay) {
      clearAutoplay();
      return;
    }
    $('auto-play').textContent = 'Wiedergabe stoppen';
    state.autoplay = window.setInterval(() => {
      if (state.traceIndex >= state.trace.length - 1) {
        clearAutoplay();
        return;
      }
      state.traceIndex++;
      updateTracePosition();
    }, 650);
  });
  $('reference').addEventListener('change', () => $('regex-row').classList.toggle('hidden', $('reference').value !== 'regex'));
  $('run-language').addEventListener('click', executeLanguage);
  $('cancel').addEventListener('click', () => { state.cancelled = true; });
  $('run-equivalence').addEventListener('click', executeEquivalence);
  $('export-results-json').addEventListener('click', exportReportJson);
  $('export-results-csv').addEventListener('click', exportReportCsv);
  $('export-svg').addEventListener('click', () => {
    if (state.diagramSvg) downloadSvg(state.diagramSvg, 'automatenlabor-diagramm.svg');
  });
  $('export-png').addEventListener('click', async () => {
    try {
      if (state.diagramSvg) await downloadPng(state.diagramSvg, 'automatenlabor-diagramm.png');
    } catch (cause) { showError(cause); }
  });
  $('export-table').addEventListener('click', () => {
    try {
      downloadText(transitionTableCsv(currentMachine()), 'automatenlabor-uebergangstabelle.csv', 'text/csv;charset=utf-8');
    } catch (cause) { showError(cause); }
  });
}

bindEvents();
installImporter();
renderLatex($('latex-source').value);
loadExample();
