/** Browser-native SVG rendering and export for machines in the shared JSON schema. */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

function htmlElement(name, attributes = {}) {
  const element = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === 'text') element.textContent = value;
    else element.setAttribute(key, String(value));
  }
  return element;
}

function machineLabel(transition, type) {
  if (type === 'pda') return `${transition.read}, ${transition.pop} → ${transition.push.length ? transition.push.join('') : 'ε'}`;
  if (type === 'tm') return `${transition.read} / ${transition.write}, ${transition.move}`;
  return transition.read;
}

function radialPositions(states, width, height) {
  const result = new Map();
  if (states.length === 1) {
    result.set(states[0], {x: width / 2, y: height / 2});
    return result;
  }
  if (states.length <= 8) {
    const radius = Math.min(width, height) * 0.33;
    states.forEach((state, index) => {
      const angle = -Math.PI / 2 + (index / states.length) * Math.PI * 2;
      result.set(state, {x: width / 2 + Math.cos(angle) * radius, y: height / 2 + Math.sin(angle) * radius});
    });
    return result;
  }
  const columns = Math.ceil(Math.sqrt(states.length));
  const rows = Math.ceil(states.length / columns);
  const stepX = width / (columns + 1);
  const stepY = height / (rows + 1);
  states.forEach((state, index) => result.set(state, {
    x: stepX * (index % columns + 1), y: stepY * (Math.floor(index / columns) + 1)
  }));
  return result;
}

function layeredPositions(machine, width, height, direction) {
  const level = new Map([[machine.start, 0]]);
  const agenda = [machine.start];
  const byState = new Map(machine.states.map(state => [state, []]));
  for (const transition of machine.transitions) byState.get(transition.from).push(transition.to);
  while (agenda.length) {
    const current = agenda.shift();
    for (const next of byState.get(current)) {
      if (!level.has(next)) {
        level.set(next, level.get(current) + 1);
        agenda.push(next);
      }
    }
  }
  let largest = Math.max(0, ...level.values());
  for (const state of machine.states) {
    if (!level.has(state)) level.set(state, ++largest);
  }
  const buckets = new Map();
  for (const state of machine.states) {
    const itemLevel = level.get(state);
    if (!buckets.has(itemLevel)) buckets.set(itemLevel, []);
    buckets.get(itemLevel).push(state);
  }
  const result = new Map();
  const maxLevel = Math.max(...buckets.keys(), 0);
  for (const [itemLevel, states] of buckets) {
    states.forEach((state, index) => {
      const primary = maxLevel === 0 ? 0.5 : (itemLevel + 1) / (maxLevel + 2);
      const secondary = (index + 1) / (states.length + 1);
      result.set(state, direction === 'vertical'
        ? {x: width * secondary, y: height * primary}
        : {x: width * primary, y: height * secondary});
    });
  }
  return result;
}

function positionsFor(machine, width, height, layout) {
  if (layout === 'horizontal' || layout === 'vertical') return layeredPositions(machine, width, height, layout);
  return radialPositions(machine.states, width, height);
}

function applyManualPositions(positions, supplied, states) {
  if (!supplied || typeof supplied !== 'object') return;
  for (const state of states) {
    const position = supplied instanceof Map ? supplied.get(state) : supplied[state];
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
      positions.set(state, {x: position.x, y: position.y});
    }
  }
}

function groupedTransitions(machine) {
  const groups = new Map();
  for (const transition of machine.transitions) {
    const key = `${transition.from}\u0000${transition.to}`;
    if (!groups.has(key)) groups.set(key, {from: transition.from, to: transition.to, transitions: []});
    groups.get(key).transitions.push(transition);
  }
  return [...groups.values()];
}

function addText(parent, text, x, y, className = 'diagram-label') {
  const label = svgElement('text', {x, y, 'text-anchor': 'middle', class: className});
  label.textContent = text;
  parent.append(label);
  return label;
}

function installPanAndZoom(svg, width, height) {
  let view = {x: 0, y: 0, width, height};
  let dragged = null;
  const apply = () => svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  apply();
  svg.addEventListener('wheel', event => {
    event.preventDefault();
    const bounds = svg.getBoundingClientRect();
    const pointerX = (event.clientX - bounds.left) / bounds.width;
    const pointerY = (event.clientY - bounds.top) / bounds.height;
    const factor = event.deltaY < 0 ? 0.88 : 1.14;
    const newWidth = Math.max(180, Math.min(width * 4, view.width * factor));
    const newHeight = Math.max(120, Math.min(height * 4, view.height * factor));
    view.x += (view.width - newWidth) * pointerX;
    view.y += (view.height - newHeight) * pointerY;
    view.width = newWidth;
    view.height = newHeight;
    apply();
  }, {passive: false});
  svg.addEventListener('pointerdown', event => {
    dragged = {x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y};
    svg.setPointerCapture?.(event.pointerId);
    svg.classList.add('is-panning');
  });
  svg.addEventListener('pointermove', event => {
    if (!dragged) return;
    const bounds = svg.getBoundingClientRect();
    view.x = dragged.viewX - ((event.clientX - dragged.x) / bounds.width) * view.width;
    view.y = dragged.viewY - ((event.clientY - dragged.y) / bounds.height) * view.height;
    apply();
  });
  const stop = event => {
    if (!dragged) return;
    dragged = null;
    svg.releasePointerCapture?.(event.pointerId);
    svg.classList.remove('is-panning');
  };
  svg.addEventListener('pointerup', stop);
  svg.addEventListener('pointercancel', stop);
}

/** Render a diagram without relying on untrusted strings as HTML. */
export function createMachineSvg(machine) {
  const width = 840, height = 490, nodeRadius = 31;
  const svg = svgElement('svg', {
    xmlns: SVG_NS, viewBox: `0 0 ${width} ${height}`, width, height,
    role: 'img', 'aria-label': `Zustandsdiagramm eines ${machine.type.toUpperCase()}`
  });
  svg.classList.add('machine-diagram');
  const title = svgElement('title');
  title.textContent = `Zustandsdiagramm: ${machine.type.toUpperCase()}`;
  svg.append(title);
  const defs = svgElement('defs');
  const marker = svgElement('marker', {id: 'diagram-arrow', viewBox: '0 0 10 10', refX: '8.5', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse'});
  marker.append(svgElement('path', {d: 'M 0 0 L 10 5 L 0 10 z', fill: '#3c536f'}));
  defs.append(marker);
  svg.append(defs);
  const background = svgElement('rect', {x: 0, y: 0, width, height, rx: 12, fill: '#fbfcff'});
  svg.append(background);
  const layer = svgElement('g', {class: 'diagram-layer'});
  svg.append(layer);
  const positions = positionsFor(machine.states, width, height);
  const groups = groupedTransitions(machine);
  const pairs = new Set(groups.map(group => `${group.from}\u0000${group.to}`));

  for (const group of groups) {
    const from = positions.get(group.from), to = positions.get(group.to);
    const label = group.transitions.map(item => machineLabel(item, machine.type)).join(', ');
    if (group.from === group.to) {
      const path = svgElement('path', {
        d: `M ${from.x - 17} ${from.y - 24} C ${from.x - 78} ${from.y - 88}, ${from.x + 78} ${from.y - 88}, ${from.x + 17} ${from.y - 24}`,
        class: 'diagram-edge', 'marker-end': 'url(#diagram-arrow)'
      });
      layer.append(path);
      addText(layer, label, from.x, from.y - 82);
      continue;
    }
    const dx = to.x - from.x, dy = to.y - from.y;
    const distance = Math.hypot(dx, dy) || 1;
    const ux = dx / distance, uy = dy / distance;
    const reverse = pairs.has(`${group.to}\u0000${group.from}`);
    const curve = reverse ? (group.from < group.to ? 28 : -28) : 0;
    const normalX = -uy, normalY = ux;
    const startX = from.x + ux * nodeRadius, startY = from.y + uy * nodeRadius;
    const endX = to.x - ux * nodeRadius, endY = to.y - uy * nodeRadius;
    const controlX = (from.x + to.x) / 2 + normalX * curve;
    const controlY = (from.y + to.y) / 2 + normalY * curve;
    layer.append(svgElement('path', {
      d: `M ${startX} ${startY} Q ${controlX} ${controlY} ${endX} ${endY}`,
      class: 'diagram-edge', 'marker-end': 'url(#diagram-arrow)'
    }));
    const labelOffset = curve || -13;
    addText(layer, label, controlX + normalX * labelOffset, controlY + normalY * labelOffset);
  }

  const start = positions.get(machine.start);
  layer.append(svgElement('path', {
    d: `M ${start.x - 84} ${start.y} L ${start.x - nodeRadius - 3} ${start.y}`,
    class: 'diagram-edge diagram-start', 'marker-end': 'url(#diagram-arrow)'
  }));
  for (const state of machine.states) {
    const position = positions.get(state);
    const node = svgElement('g', {class: 'diagram-node'});
    node.append(svgElement('circle', {cx: position.x, cy: position.y, r: nodeRadius}));
    if (machine.accept.includes(state)) node.append(svgElement('circle', {cx: position.x, cy: position.y, r: nodeRadius - 5, class: 'diagram-accept'}));
    addText(node, state, position.x, position.y + 5, 'diagram-state');
    layer.append(node);
  }
  installPanAndZoom(svg, width, height);
  return svg;
}

function pointInSvg(svg, event) {
  const rect = svg.getBoundingClientRect();
  const view = svg.viewBox.baseVal;
  return {
    x: view.x + (event.clientX - rect.left) / rect.width * view.width,
    y: view.y + (event.clientY - rect.top) / rect.height * view.height
  };
}

function exportedPositions(positions, states) {
  const result = {};
  for (const state of states) {
    const position = positions.get(state);
    result[state] = {x: Math.round(position.x * 100) / 100, y: Math.round(position.y * 100) / 100};
  }
  return result;
}

function stateFromTarget(target, svg) {
  let current = target;
  while (current && current !== svg) {
    const value = current.getAttribute?.('data-state');
    if (value) return value;
    current = current.parentNode;
  }
  return null;
}

/**
 * The interactive renderer shares the exact JSON model with the simulator.
 * Options are visual only; they cannot alter the accepted language.
 */
function createInteractiveMachineSvg(machine, options = {}) {
  const width = 840, height = 490, nodeRadius = 31;
  const positions = positionsFor(machine, width, height, options.layout || 'radial');
  applyManualPositions(positions, options.positions, machine.states);
  const groups = groupedTransitions(machine);
  const pairs = new Set(groups.map(group => group.from + '\u0000' + group.to));
  const visited = new Set(options.visitedStates || []);
  const active = options.activeTransition || null;
  const svg = svgElement('svg', {
    xmlns: SVG_NS, viewBox: '0 0 ' + width + ' ' + height, width, height,
    role: 'img', 'aria-label': 'Interaktives Zustandsdiagramm eines ' + machine.type.toUpperCase()
  });
  svg.classList.add('machine-diagram');
  const title = svgElement('title');
  title.textContent = 'Zustandsdiagramm: ' + machine.type.toUpperCase() + '. Zustände können verschoben werden.';
  svg.append(title);
  const defs = svgElement('defs');
  const marker = svgElement('marker', {id: 'diagram-arrow-interactive', viewBox: '0 0 10 10', refX: '8.5', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse'});
  marker.append(svgElement('path', {d: 'M 0 0 L 10 5 L 0 10 z', fill: '#35566f'}));
  defs.append(marker);
  svg.append(defs);
  svg.append(svgElement('rect', {x: 0, y: 0, width, height, rx: 12, fill: '#fbfffc'}));
  const layer = svgElement('g', {class: 'diagram-layer'});
  svg.append(layer);

  function draw() {
    layer.replaceChildren();
    for (const group of groups) {
      const from = positions.get(group.from);
      const to = positions.get(group.to);
      const label = group.transitions.map(item => machineLabel(item, machine.type)).join(', ');
      const isActive = active && active.from === group.from && active.to === group.to;
      const edgeClass = 'diagram-edge' + (isActive ? ' is-active' : '');
      if (group.from === group.to) {
        layer.append(svgElement('path', {
          d: 'M ' + (from.x - 17) + ' ' + (from.y - 24) + ' C ' + (from.x - 78) + ' ' + (from.y - 88) + ', ' + (from.x + 78) + ' ' + (from.y - 88) + ', ' + (from.x + 17) + ' ' + (from.y - 24),
          class: edgeClass, 'marker-end': 'url(#diagram-arrow-interactive)'
        }));
        addText(layer, label, from.x, from.y - 82, 'diagram-label' + (isActive ? ' is-active' : ''));
        continue;
      }
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy) || 1;
      const ux = dx / distance;
      const uy = dy / distance;
      const curve = pairs.has(group.to + '\u0000' + group.from) ? (group.from < group.to ? 31 : -31) : 0;
      const normalX = -uy;
      const normalY = ux;
      const startX = from.x + ux * nodeRadius;
      const startY = from.y + uy * nodeRadius;
      const endX = to.x - ux * nodeRadius;
      const endY = to.y - uy * nodeRadius;
      const controlX = (from.x + to.x) / 2 + normalX * curve;
      const controlY = (from.y + to.y) / 2 + normalY * curve;
      layer.append(svgElement('path', {
        d: 'M ' + startX + ' ' + startY + ' Q ' + controlX + ' ' + controlY + ' ' + endX + ' ' + endY,
        class: edgeClass, 'marker-end': 'url(#diagram-arrow-interactive)'
      }));
      const labelOffset = curve || -13;
      addText(layer, label, controlX + normalX * labelOffset, controlY + normalY * labelOffset, 'diagram-label' + (isActive ? ' is-active' : ''));
    }
    const start = positions.get(machine.start);
    layer.append(svgElement('path', {
      d: 'M ' + (start.x - 84) + ' ' + start.y + ' L ' + (start.x - nodeRadius - 3) + ' ' + start.y,
      class: 'diagram-edge diagram-start', 'marker-end': 'url(#diagram-arrow-interactive)'
    }));
    for (const state of machine.states) {
      const position = positions.get(state);
      const classNames = ['diagram-node'];
      if (visited.has(state)) classNames.push('is-visited');
      if (options.activeState === state) classNames.push('is-current');
      const node = svgElement('g', {class: classNames.join(' '), 'data-state': state, tabindex: '0', role: 'button', 'aria-label': 'Zustand ' + state + ', zum Verschieben ziehen'});
      node.append(svgElement('circle', {cx: position.x, cy: position.y, r: nodeRadius}));
      if (machine.accept.includes(state)) node.append(svgElement('circle', {cx: position.x, cy: position.y, r: nodeRadius - 5, class: 'diagram-accept'}));
      addText(node, state, position.x, position.y + 5, 'diagram-state');
      layer.append(node);
    }
  }

  let draggedState = null;
  svg.addEventListener('pointerdown', event => {
    const stateName = stateFromTarget(event.target, svg);
    if (!stateName) return;
    draggedState = stateName;
    svg.setPointerCapture?.(event.pointerId);
    svg.classList.add('is-moving-node');
    event.stopImmediatePropagation();
  });
  svg.addEventListener('pointermove', event => {
    if (!draggedState) return;
    const point = pointInSvg(svg, event);
    positions.set(draggedState, {
      x: Math.max(nodeRadius + 9, Math.min(width - nodeRadius - 9, point.x)),
      y: Math.max(nodeRadius + 54, Math.min(height - nodeRadius - 9, point.y))
    });
    draw();
    event.stopImmediatePropagation();
  });
  const stopNodeDrag = event => {
    if (!draggedState) return;
    draggedState = null;
    svg.releasePointerCapture?.(event.pointerId);
    svg.classList.remove('is-moving-node');
    options.onPositionsChange?.(exportedPositions(positions, machine.states));
    event.stopImmediatePropagation();
  };
  svg.addEventListener('pointerup', stopNodeDrag);
  svg.addEventListener('pointercancel', stopNodeDrag);
  draw();
  installPanAndZoom(svg, width, height);
  return svg;
}

export function renderMachineDiagram(container, machine, options = {}) {
  const svg = createInteractiveMachineSvg(machine, options);
  container.replaceChildren(svg);
  return svg;
}

export function renderTransitionTable(container, machine) {
  const table = htmlElement('table');
  table.className = 'transition-table';
  const header = document.createElement('thead');
  const headerRow = document.createElement('tr');
  const columns = machine.type === 'pda'
    ? ['Von', 'Lese', 'Pop', 'Push (oben zuerst)', 'Nach']
    : machine.type === 'tm'
      ? ['Von', 'Lese', 'Schreibe', 'Bewege', 'Nach']
      : ['Von', 'Lese', 'Nach'];
  for (const column of columns) headerRow.append(htmlElement('th', {text: column}));
  header.append(headerRow); table.append(header);
  const body = document.createElement('tbody');
  for (const transition of machine.transitions) {
    const row = document.createElement('tr');
    const values = machine.type === 'pda'
      ? [transition.from, transition.read, transition.pop, transition.push.length ? transition.push.join(' ') : 'ε', transition.to]
      : machine.type === 'tm'
        ? [transition.from, transition.read, transition.write, transition.move, transition.to]
        : [transition.from, transition.read, transition.to];
    for (const value of values) row.append(htmlElement('td', {text: value}));
    body.append(row);
  }
  table.append(body);
  container.replaceChildren(table);
  return table;
}

export function transitionTableCsv(machine) {
  const columns = machine.type === 'pda'
    ? ['from', 'read', 'pop', 'push_top_first', 'to']
    : machine.type === 'tm' ? ['from', 'read', 'write', 'move', 'to'] : ['from', 'read', 'to'];
  const quote = value => `"${String(value).replaceAll('"', '""')}"`;
  const rows = machine.transitions.map(transition => {
    const values = machine.type === 'pda'
      ? [transition.from, transition.read, transition.pop, transition.push.join(' '), transition.to]
      : machine.type === 'tm'
        ? [transition.from, transition.read, transition.write, transition.move, transition.to]
        : [transition.from, transition.read, transition.to];
    return values.map(quote).join(',');
  });
  return [columns.join(','), ...rows].join('\r\n');
}

export function downloadText(text, name, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], {type});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name; link.hidden = true;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function svgSource(svg) {
  const copy = svg.cloneNode(true);
  copy.setAttribute('xmlns', SVG_NS);
  copy.setAttribute('width', copy.getAttribute('width') || '840');
  copy.setAttribute('height', copy.getAttribute('height') || '490');
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(copy)}`;
}

export function downloadSvg(svg, name = 'automat.svg') {
  downloadText(svgSource(svg), name, 'image/svg+xml;charset=utf-8');
}

export async function downloadPng(svg, name = 'automat.png') {
  const source = svgSource(svg);
  const url = URL.createObjectURL(new Blob([source], {type: 'image/svg+xml;charset=utf-8'}));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve; image.onerror = () => reject(new Error('Das SVG konnte nicht in PNG umgewandelt werden.'));
      image.src = url;
    });
    const scale = 2, canvas = document.createElement('canvas');
    canvas.width = (Number(svg.getAttribute('width')) || 840) * scale;
    canvas.height = (Number(svg.getAttribute('height')) || 490) * scale;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fbfcff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Der Browser konnte kein PNG erzeugen.');
    const pngUrl = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = pngUrl; link.download = name; link.hidden = true;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 0);
  } finally {
    URL.revokeObjectURL(url);
  }
}
