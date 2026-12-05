/* Lernkarten – rein clientseitige Lernkarten-App für GitHub Pages.
 * Sets werden als ZIP (set.json + Bilder) oder als reine JSON-Datei importiert
 * und lokal im Browser (IndexedDB) gespeichert. Format: siehe FORMAT.md. */
(() => {
  "use strict";

  const FORMAT_URL = "https://github.com/Datenflix007/tools/blob/main/Lernkarten/FORMAT.md";
  const DEMO_URL = "sets/demo.zip";
  const TYPES = {
    flip: "Aufdecken",
    mc: "Multiple Choice",
    truefalse: "Wahr / Falsch",
    cloze: "Lückentext",
    match: "Zuordnung",
    order: "Reihenfolge",
  };
  // Leitner-Kästen: Abstand in Tagen bis zur nächsten Wiederholung.
  const BOX_DAYS = [0, 0, 1, 3, 7, 14, 30];
  const MAX_BOX = BOX_DAYS.length - 1;
  const KNOWN_BOX = 4;
  const DAY = 24 * 60 * 60 * 1000;

  const app = document.getElementById("app");
  const fileInput = document.getElementById("fileInput");
  const dropzone = document.getElementById("dropzone");
  const lightbox = document.getElementById("lightbox");
  const toastEl = document.getElementById("toast");

  /* ---------- Hilfsfunktionen ---------- */
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = (value) => String(value || "set").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "set";
  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const norm = (value) => String(value ?? "").toLowerCase().normalize("NFKC").replace(/[„“"'’`.,;:!?()]/g, "").replace(/\s+/g, " ").trim();
  const asArray = (value) => (Array.isArray(value) ? value : value == null || value === "" ? [] : [value]);

  // Minimales, sicheres Markdown: **fett**, *kursiv*, `code`, Zeilen mit "- " als Liste, Leerzeile = Absatz.
  function inline(text) {
    return esc(text)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/-&gt;/g, "→");
  }
  function md(text) {
    if (!text) return "";
    const blocks = String(text).replace(/\r/g, "").split(/\n{2,}/);
    return blocks.map((block) => {
      const lines = block.split("\n");
      if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
        return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-•]\s+/, ""))}</li>`).join("")}</ul>`;
      }
      const out = [];
      let list = null;
      lines.forEach((l) => {
        if (/^\s*[-•]\s+/.test(l)) {
          list = list || [];
          list.push(`<li>${inline(l.replace(/^\s*[-•]\s+/, ""))}</li>`);
        } else {
          if (list) { out.push(`<ul>${list.join("")}</ul>`); list = null; }
          out.push(inline(l));
        }
      });
      if (list) out.push(`<ul>${list.join("")}</ul>`);
      return `<p>${out.join("<br>").replace(/<br><ul>/g, "<ul>").replace(/<\/ul><br>/g, "</ul>")}</p>`;
    }).join("");
  }

  let toastTimer;
  function toast(message, { error = false, details = [], ms = 4200 } = {}) {
    clearTimeout(toastTimer);
    toastEl.className = `lk-toast${error ? " is-error" : ""}`;
    toastEl.innerHTML = `${esc(message)}${details.length ? `<ul>${details.slice(0, 12).map((d) => `<li>${esc(d)}</li>`).join("")}${details.length > 12 ? `<li>… und ${details.length - 12} weitere</li>` : ""}</ul>` : ""}`;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, details.length ? ms + 4000 : ms);
  }

  /* ---------- Speicher (IndexedDB für Sets, localStorage für Fortschritt) ---------- */
  const DB_NAME = "datenflix-lernkarten";
  let dbPromise;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore("sets", { keyPath: "id" });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }
  async function store(mode, fn) {
    const database = await db();
    return new Promise((resolve, reject) => {
      const tx = database.transaction("sets", mode);
      const result = fn(tx.objectStore("sets"));
      tx.oncomplete = () => resolve(result && "result" in result ? result.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("Speichern abgebrochen (evtl. Speicher voll?)"));
    });
  }
  const getAllSets = () => store("readonly", (s) => s.getAll());
  const getSet = (id) => store("readonly", (s) => s.get(id));
  const putSet = (set) => store("readwrite", (s) => s.put(set));
  const deleteSet = (id) => store("readwrite", (s) => s.delete(id));

  const progressKey = (setId) => `lernkarten:progress:${setId}`;
  function loadProgress(setId) {
    try { return JSON.parse(localStorage.getItem(progressKey(setId))) || {}; } catch (_) { return {}; }
  }
  function saveProgress(setId, progress) {
    try { localStorage.setItem(progressKey(setId), JSON.stringify(progress)); } catch (_) { toast("Fortschritt konnte nicht gespeichert werden.", { error: true }); }
  }

  /* ---------- Import & Validierung ---------- */
  function validate(raw) {
    const warnings = [];
    if (!raw || typeof raw !== "object") throw new Error("set.json enthält kein JSON-Objekt.");
    const cards = Array.isArray(raw.cards) ? raw.cards : null;
    if (!cards || !cards.length) throw new Error("set.json braucht ein nicht-leeres Feld \"cards\".");
    const sources = raw.sources && typeof raw.sources === "object" ? raw.sources : {};
    const ids = new Set();
    const clean = [];
    cards.forEach((card, index) => {
      const where = `Karte ${index + 1}${card && card.id ? ` (${card.id})` : ""}`;
      if (!card || typeof card !== "object") { warnings.push(`${where}: kein Objekt – übersprungen.`); return; }
      const c = { ...card };
      c.type = c.type || (c.options ? "mc" : c.pairs ? "match" : c.items ? "order" : c.text && /\{\{/.test(c.text) ? "cloze" : "flip");
      if (!TYPES[c.type]) { warnings.push(`${where}: unbekannter Typ „${c.type}“ – übersprungen.`); return; }
      c.id = String(c.id || `${c.type}-${index + 1}`);
      if (ids.has(c.id)) { c.id = `${c.id}-${index + 1}`; warnings.push(`${where}: doppelte id – umbenannt in ${c.id}.`); }
      ids.add(c.id);
      c.answer = c.answer ?? c.back ?? "";
      c.question = c.question ?? c.front ?? c.statement ?? "";
      c.explanation = c.explanation ?? "";
      c.tags = asArray(c.tags).map(String);
      c.source = asArray(c.source ?? c.sources).map((s) => (typeof s === "string" ? { text: s } : s)).filter(Boolean);
      c.source.forEach((s) => { if (s.ref && !sources[s.ref]) warnings.push(`${where}: Quelle „${s.ref}“ ist in "sources" nicht definiert.`); });
      const bad = (msg) => { warnings.push(`${where}: ${msg} – übersprungen.`); };
      if (c.type === "flip" && !c.question) return bad("Frage fehlt");
      if (c.type === "mc") {
        c.options = asArray(c.options).map((o) => (typeof o === "string" ? { text: o, correct: false } : { text: String(o.text ?? ""), correct: !!o.correct }));
        if (Array.isArray(c.correct)) c.correct.forEach((i) => { if (c.options[i]) c.options[i].correct = true; });
        else if (Number.isInteger(c.correct) && c.options[c.correct]) c.options[c.correct].correct = true;
        if (c.options.length < 2) return bad("mindestens 2 Antwortoptionen nötig");
        if (!c.options.some((o) => o.correct)) return bad("keine Option als richtig markiert");
      }
      if (c.type === "truefalse") {
        if (typeof c.correct !== "boolean") return bad("\"correct\" muss true oder false sein");
      }
      if (c.type === "cloze") {
        if (!/\{\{.+?\}\}/.test(c.text || "")) return bad("Text braucht mindestens eine Lücke {{…}}");
      }
      if (c.type === "match") {
        c.pairs = asArray(c.pairs).map((p) => (Array.isArray(p) ? { left: p[0], right: p[1] } : p)).filter((p) => p && p.left != null && p.right != null);
        if (c.pairs.length < 2) return bad("mindestens 2 Paare nötig");
      }
      if (c.type === "order") {
        c.items = asArray(c.items).map(String);
        if (c.items.length < 2) return bad("mindestens 2 Elemente nötig");
      }
      clean.push(c);
    });
    if (!clean.length) throw new Error("Keine gültige Karte gefunden.");
    const title = String(raw.title || "Unbenanntes Set");
    const chapters = asArray(raw.chapters).map((ch) => (typeof ch === "string" ? { id: ch, title: ch } : { id: String(ch.id), title: String(ch.title || ch.id) }));
    clean.forEach((c) => {
      if (c.chapter && !chapters.some((ch) => ch.id === c.chapter)) chapters.push({ id: c.chapter, title: c.chapter });
    });
    return {
      set: {
        id: slug(raw.id || title),
        title,
        description: String(raw.description || ""),
        author: String(raw.author || ""),
        version: String(raw.version || ""),
        license: String(raw.license || ""),
        sources,
        chapters,
        cards: clean,
      },
      warnings,
    };
  }

  async function importFile(file) {
    if (!file) return;
    try {
      let raw;
      const images = {};
      const isZip = /\.zip$/i.test(file.name) || file.type.includes("zip");
      if (isZip) {
        if (!window.JSZip) throw new Error("ZIP-Bibliothek nicht geladen.");
        const zip = await window.JSZip.loadAsync(file);
        const entries = Object.values(zip.files).filter((f) => !f.dir && !/(^|\/)(__MACOSX|\.)/.test(f.name));
        const jsonEntry = entries.find((f) => /(^|\/)(set|cards|lernkarten)\.json$/i.test(f.name)) || entries.find((f) => /\.json$/i.test(f.name));
        if (!jsonEntry) throw new Error("Im ZIP wurde keine set.json gefunden.");
        const base = jsonEntry.name.includes("/") ? jsonEntry.name.slice(0, jsonEntry.name.lastIndexOf("/") + 1) : "";
        raw = JSON.parse(await jsonEntry.async("string"));
        for (const entry of entries) {
          if (!/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(entry.name)) continue;
          const rel = entry.name.startsWith(base) ? entry.name.slice(base.length) : entry.name;
          const ext = rel.split(".").pop().toLowerCase();
          const mime = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif" }[ext];
          images[rel] = new Blob([await entry.async("arraybuffer")], { type: mime });
        }
      } else {
        raw = JSON.parse(await file.text());
      }
      const { set, warnings } = validate(raw);
      set.images = images;
      set.cards.forEach((c) => {
        if (c.image && !images[c.image] && !/^(https?:|data:)/.test(c.image)) warnings.push(`Karte ${c.id}: Bild „${c.image}“ fehlt im ZIP.`);
      });
      set.importedAt = Date.now();
      const existing = await getSet(set.id);
      await putSet(set);
      toast(`${existing ? "Aktualisiert" : "Importiert"}: „${set.title}“ mit ${set.cards.length} Karten.`, { details: warnings, error: false });
      location.hash = `#/set/${encodeURIComponent(set.id)}`;
      render();
    } catch (error) {
      console.error(error);
      toast(`Import fehlgeschlagen: ${error.message}`, { error: true, ms: 7000 });
    }
  }

  async function importFromUrl(url) {
    try {
      toast("Lade Kartenset …");
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const name = decodeURIComponent(url.split("/").pop().split("?")[0] || "set.zip");
      await importFile(new File([blob], name, { type: blob.type }));
    } catch (error) {
      toast(`Konnte ${url} nicht laden: ${error.message}`, { error: true });
    }
  }

  /* ---------- Bilder ---------- */
  const urlCache = new Map();
  function imageUrl(set, path) {
    if (!path) return "";
    if (/^(https?:|data:)/.test(path)) return path;
    const key = `${set.id}::${path}`;
    if (!urlCache.has(key)) {
      const blob = set.images && set.images[path];
      if (!blob) return "";
      urlCache.set(key, URL.createObjectURL(blob));
    }
    return urlCache.get(key);
  }
  function figure(set, card) {
    const src = imageUrl(set, card.image);
    if (!src) return "";
    return `<figure class="lk-figure"><img src="${esc(src)}" alt="${esc(card.imageAlt || card.imageCaption || "Abbildung zur Karte")}" data-action="zoom" loading="lazy">${card.imageCaption ? `<figcaption>${inline(card.imageCaption)}</figcaption>` : ""}</figure>`;
  }

  /* ---------- Quellen ---------- */
  function sourceLine(set, s) {
    if (s.text && !s.ref) return inline(s.text);
    const def = set.sources[s.ref] || {};
    const title = def.short || def.title || s.ref || "";
    const parts = [];
    if (def.course) parts.push(esc(def.course));
    parts.push(`<b>${esc(title)}</b>`);
    let tail = "";
    const page = s.page ?? s.pages;
    if (page != null && page !== "") tail += `, S. ${esc(page)}`;
    if (s.slide) tail += `, Folie ${esc(s.slide)}`;
    if (s.section) tail += `, ${esc(s.section)}`;
    if (s.note) tail += ` (${esc(s.note)})`;
    const link = def.url ? ` <a href="${esc(def.url)}" target="_blank" rel="noopener">↗</a>` : "";
    return `${parts.join(" · ")}${tail}${link}`;
  }
  function sourcesBlock(set, card) {
    if (!card.source.length) return "";
    return `<div class="lk-sources" aria-label="Belege">${card.source.map((s) => `<div class="lk-source"><span>${sourceLine(set, s)}</span></div>`).join("")}</div>`;
  }
  function backBlock(set, card, { label = "Antwort", showAnswer = true } = {}) {
    const answer = showAnswer ? card.answer : "";
    const parts = [];
    if (answer) parts.push(`<span class="lk-label">${esc(label)}</span><div>${md(answer)}</div>`);
    if (card.explanation) parts.push(`${answer ? '<div style="height:10px"></div>' : ""}<span class="lk-label">Erklärung</span><div>${md(card.explanation)}</div>`);
    if (card.note) parts.push(`<div class="lk-note">${md(card.note)}</div>`);
    parts.push(sourcesBlock(set, card));
    return `<div class="lk-answer">${parts.join("")}</div>`;
  }

  /* ---------- Fortschritt / Statistik ---------- */
  function stats(set, progress) {
    const now = Date.now();
    let fresh = 0; let learning = 0; let known = 0; let due = 0;
    set.cards.forEach((c) => {
      const p = progress[c.id];
      if (!p || !p.box) { fresh += 1; return; }
      if (p.box >= KNOWN_BOX) known += 1; else learning += 1;
      if ((p.due || 0) <= now) due += 1;
    });
    return { fresh, learning, known, due, total: set.cards.length };
  }
  function bar(s) {
    const pct = (n) => (s.total ? (n / s.total) * 100 : 0);
    return `<div class="lk-bar" role="img" aria-label="${s.known} sicher, ${s.learning} in Arbeit, ${s.fresh} neu"><span class="b-known" style="width:${pct(s.known)}%"></span><span class="b-learn" style="width:${pct(s.learning)}%"></span><span class="b-new" style="width:${pct(s.fresh)}%"></span></div>`;
  }
  function applyGrade(setId, progress, card, grade) {
    const p = progress[card.id] || { box: 0, seen: 0, right: 0, wrong: 0 };
    p.seen += 1;
    if (grade === "again") { p.box = 1; p.wrong += 1; } else if (grade === "hard") { p.box = Math.max(1, p.box); p.right += 1; } else if (grade === "good") { p.box = Math.min(MAX_BOX, Math.max(1, p.box) + 1); p.right += 1; } else if (grade === "easy") { p.box = Math.min(MAX_BOX, Math.max(1, p.box) + 2); p.right += 1; }
    p.due = Date.now() + BOX_DAYS[p.box] * DAY - (BOX_DAYS[p.box] ? 2 * 60 * 60 * 1000 : 0);
    p.last = Date.now();
    progress[card.id] = p;
    saveProgress(setId, progress);
  }

  /* ---------- Ansichten ---------- */
  let session = null;

  function route() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    return { view: parts[0] || "home", id: parts[1], sub: parts[2] };
  }

  async function render() {
    const r = route();
    try {
      if (r.view === "set" && r.id) return renderSet(await getSet(r.id));
      if (r.view === "list" && r.id) return renderList(await getSet(r.id));
      if (r.view === "study" && r.id) return renderStudy(await getSet(r.id));
      if (r.view === "format") return renderHelp();
      return renderHome(await getAllSets());
    } catch (error) {
      console.error(error);
      app.innerHTML = `<p class="lk-feedback lk-feedback--bad">Fehler: ${esc(error.message)}</p><p><button class="lk-btn" data-nav="#/">Zur Bibliothek</button></p>`;
    }
    return undefined;
  }

  function renderHome(sets) {
    sets.sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0));
    const cards = sets.map((set) => {
      const s = stats(set, loadProgress(set.id));
      return `<article class="lk-panel lk-set" tabindex="0" role="link" data-nav="#/set/${encodeURIComponent(set.id)}">
        <h3>${esc(set.title)}</h3>
        ${set.description ? `<p class="lk-muted lk-small">${esc(set.description.length > 150 ? `${set.description.slice(0, 147)}…` : set.description)}</p>` : ""}
        <div>${bar(s)}</div>
        <div><span class="lk-tag lk-tag--accent">${s.total} Karten</span>${s.due ? `<span class="lk-tag">${s.due} fällig</span>` : ""}${s.fresh ? `<span class="lk-tag">${s.fresh} neu</span>` : ""}</div>
      </article>`;
    }).join("");
    app.innerHTML = `
      <div class="lk-eyebrow">Tools · Lernen</div>
      <h1 class="lk-h1">Lernkarten</h1>
      <p class="lk-intro">Kartensets als ZIP importieren und mit Aufdeckkarten, Multiple Choice, Lückentexten, Zuordnungen und Reihenfolgen lernen – jede Karte mit Beleg, woher das Wissen stammt. Alles bleibt lokal in deinem Browser.</p>
      <div class="lk-actions">
        <button class="lk-btn lk-btn--primary" data-action="import">＋ Set importieren (ZIP)</button>
        <button class="lk-btn" data-action="demo">Demo-Set laden</button>
        <button class="lk-btn lk-btn--ghost" data-nav="#/format">Wie sieht ein Set aus?</button>
      </div>
      <h2 class="lk-h2">Deine Sets</h2>
      <div class="lk-grid">
        ${cards}
        <div class="lk-panel lk-import" data-action="import" role="button" tabindex="0">
          <strong>ZIP hierher ziehen</strong>
          <span class="lk-muted lk-small">oder tippen, um eine Datei zu wählen<br>(.zip mit set.json und Bildern oder reine .json)</span>
        </div>
      </div>`;
  }

  function renderSet(set) {
    if (!set) { location.hash = "#/"; return; }
    const progress = loadProgress(set.id);
    const s = stats(set, progress);
    const typeCounts = {};
    const chapterCounts = {};
    set.cards.forEach((c) => {
      typeCounts[c.type] = (typeCounts[c.type] || 0) + 1;
      if (c.chapter) chapterCounts[c.chapter] = (chapterCounts[c.chapter] || 0) + 1;
    });
    const saved = loadFilter(set.id);
    const chapterChips = set.chapters.filter((ch) => chapterCounts[ch.id]).map((ch) => `<label class="lk-chip"><input type="checkbox" name="chapter" value="${esc(ch.id)}" ${!saved.chapters || saved.chapters.includes(ch.id) ? "checked" : ""}><span>${esc(ch.title)}<small>${chapterCounts[ch.id]}</small></span></label>`).join("");
    const typeChips = Object.keys(TYPES).filter((t) => typeCounts[t]).map((t) => `<label class="lk-chip"><input type="checkbox" name="type" value="${t}" ${!saved.types || saved.types.includes(t) ? "checked" : ""}><span>${TYPES[t]}<small>${typeCounts[t]}</small></span></label>`).join("");
    const mode = saved.mode || "due";
    const sourceList = Object.entries(set.sources || {});
    app.innerHTML = `
      <nav class="lk-crumbs"><button data-nav="#/">Bibliothek</button><span>/</span><span>${esc(set.title)}</span></nav>
      <h1 class="lk-h1" style="font-size:clamp(1.7rem,4.5vw,2.6rem)">${esc(set.title)}</h1>
      ${set.description ? `<p class="lk-intro">${esc(set.description)}</p>` : ""}
      <div class="lk-legend">${set.author ? `<span>von ${esc(set.author)}</span>` : ""}${set.version ? `<span>Version ${esc(set.version)}</span>` : ""}<span>${s.total} Karten</span></div>
      <div class="lk-stats">
        <div class="lk-stat"><strong>${s.due}</strong>fällig</div>
        <div class="lk-stat"><strong>${s.fresh}</strong>neu</div>
        <div class="lk-stat"><strong>${s.learning}</strong>in Arbeit</div>
        <div class="lk-stat"><strong>${s.known}</strong>sicher</div>
      </div>
      ${bar(s)}
      <div class="lk-legend" style="margin-top:8px"><span><i style="background:var(--mint)"></i>sicher</span><span><i style="background:var(--accent-2)"></i>in Arbeit</span><span><i style="background:#334155"></i>neu</span></div>

      <section class="lk-panel" style="margin-top:22px">
        <form class="lk-filters" id="studyForm">
          <fieldset class="lk-fieldset"><legend>Modus</legend><div class="lk-chips">
            <label class="lk-chip"><input type="radio" name="mode" value="due" ${mode === "due" ? "checked" : ""}><span>Fällige + neue Karten</span></label>
            <label class="lk-chip"><input type="radio" name="mode" value="all" ${mode === "all" ? "checked" : ""}><span>Alle Karten (gemischt)</span></label>
            <label class="lk-chip"><input type="radio" name="mode" value="hard" ${mode === "hard" ? "checked" : ""}><span>Nur Wackelkandidaten</span></label>
          </div></fieldset>
          ${chapterChips ? `<fieldset class="lk-fieldset"><legend>Themen <button type="button" class="lk-btn lk-btn--ghost lk-btn--small" data-action="toggle-all" data-target="chapter">alle / keine</button></legend><div class="lk-chips">${chapterChips}</div></fieldset>` : ""}
          <fieldset class="lk-fieldset"><legend>Frageformate</legend><div class="lk-chips">${typeChips}</div></fieldset>
          <div class="lk-actions">
            <button class="lk-btn lk-btn--primary" type="submit">▶ Lernen starten</button>
            <span class="lk-muted lk-small" id="selCount"></span>
          </div>
        </form>
      </section>

      <div class="lk-actions" style="margin-top:18px">
        <button class="lk-btn" data-nav="#/list/${encodeURIComponent(set.id)}">Alle Karten durchblättern</button>
        <button class="lk-btn lk-btn--ghost" data-action="reset-progress" data-id="${esc(set.id)}">Fortschritt zurücksetzen</button>
        <button class="lk-btn lk-btn--ghost lk-btn--danger" data-action="delete-set" data-id="${esc(set.id)}">Set löschen</button>
      </div>
      ${sourceList.length ? `<h2 class="lk-h2">Quellen in diesem Set</h2><div class="lk-panel lk-sources" style="margin-top:0">${sourceList.map(([key, def]) => `<div class="lk-source"><span><b>${esc(key)}</b> – ${esc([def.course, def.title, def.author, def.year].filter(Boolean).join(", "))}${def.url ? ` <a href="${esc(def.url)}" target="_blank" rel="noopener">↗</a>` : ""}</span></div>`).join("")}</div>` : ""}
      ${set.license ? `<p class="lk-muted lk-small" style="margin-top:14px">${esc(set.license)}</p>` : ""}`;

    const form = document.getElementById("studyForm");
    const countEl = document.getElementById("selCount");
    const update = () => {
      const f = readFilter(form);
      const n = selectCards(set, progress, f).length;
      countEl.textContent = n ? `${n} Karten in dieser Runde` : "Keine Karten passen – Filter ändern oder Modus „Alle Karten“ wählen.";
      form.querySelector("[type=submit]").disabled = !n;
    };
    form.addEventListener("change", update);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const f = readFilter(form);
      saveFilter(set.id, f);
      const queue = selectCards(set, progress, f).map((c) => c.id);
      session = { setId: set.id, queue, index: 0, total: queue.length, results: { right: 0, wrong: 0 }, retried: new Set() };
      location.hash = `#/study/${encodeURIComponent(set.id)}`;
    });
    update();
  }

  function readFilter(form) {
    const data = new FormData(form);
    return {
      mode: data.get("mode") || "due",
      chapters: form.querySelector("[name=chapter]") ? data.getAll("chapter") : null,
      types: data.getAll("type"),
    };
  }
  const filterKey = (id) => `lernkarten:filter:${id}`;
  function loadFilter(id) { try { return JSON.parse(localStorage.getItem(filterKey(id))) || {}; } catch (_) { return {}; } }
  function saveFilter(id, f) { try { localStorage.setItem(filterKey(id), JSON.stringify(f)); } catch (_) { /* egal */ } }

  function selectCards(set, progress, f) {
    const now = Date.now();
    let cards = set.cards.filter((c) => f.types.includes(c.type) && (!f.chapters || !c.chapter || f.chapters.includes(c.chapter)));
    if (f.mode === "due") {
      const due = cards.filter((c) => progress[c.id] && progress[c.id].box && (progress[c.id].due || 0) <= now);
      const fresh = cards.filter((c) => !progress[c.id] || !progress[c.id].box);
      cards = shuffle(due).concat(fresh.slice(0, Math.max(20, 40 - due.length)));
    } else if (f.mode === "hard") {
      cards = shuffle(cards.filter((c) => progress[c.id] && progress[c.id].box && (progress[c.id].box <= 2 || progress[c.id].wrong > progress[c.id].right)));
    } else {
      cards = shuffle(cards);
    }
    return cards;
  }

  function renderList(set) {
    if (!set) { location.hash = "#/"; return; }
    const chapterTitle = (id) => (set.chapters.find((ch) => ch.id === id) || {}).title || "";
    const items = set.cards.map((c) => {
      const text = cardSummary(c);
      return `<details data-search="${esc(norm(`${text} ${c.answer} ${c.explanation} ${c.tags.join(" ")} ${chapterTitle(c.chapter)}`))}">
        <summary><span class="lk-type">${TYPES[c.type]}</span><span>${inline(text)}</span></summary>
        ${figure(set, c)}
        ${solutionBlock(c)}
        ${backBlock(set, c)}
      </details>`;
    }).join("");
    app.innerHTML = `
      <nav class="lk-crumbs"><button data-nav="#/">Bibliothek</button><span>/</span><button data-nav="#/set/${encodeURIComponent(set.id)}">${esc(set.title)}</button><span>/</span><span>Alle Karten</span></nav>
      <h1 class="lk-h1" style="font-size:clamp(1.6rem,4vw,2.3rem)">Alle Karten</h1>
      <p><input class="lk-input lk-search" type="search" id="search" placeholder="Suchen (Begriff, Quelle, Thema …)" aria-label="Karten durchsuchen"></p>
      <p class="lk-muted lk-small" id="hits">${set.cards.length} Karten</p>
      <div class="lk-list">${items}</div>`;
    const input = document.getElementById("search");
    input.addEventListener("input", () => {
      const q = norm(input.value);
      let n = 0;
      app.querySelectorAll(".lk-list details").forEach((d) => {
        const hit = !q || d.dataset.search.includes(q);
        d.hidden = !hit;
        if (hit) n += 1;
      });
      document.getElementById("hits").textContent = `${n} von ${set.cards.length} Karten`;
    });
  }

  function cardSummary(c) {
    if (c.type === "cloze") return c.question || c.text.replace(/\{\{(.+?)\}\}/g, "____");
    if (c.type === "truefalse") return `Wahr oder falsch? ${c.question}`;
    return c.question;
  }
  function solutionBlock(c) {
    if (c.type === "mc") return `<div class="lk-answer"><span class="lk-label">Richtig</span><ul>${c.options.filter((o) => o.correct).map((o) => `<li>${inline(o.text)}</li>`).join("")}</ul></div>`;
    if (c.type === "truefalse") return `<div class="lk-answer"><span class="lk-label">Lösung</span><p>${c.correct ? "Wahr" : "Falsch"}</p></div>`;
    if (c.type === "cloze") return `<div class="lk-answer"><span class="lk-label">Lösung</span><p>${String(c.text).split(/(\{\{.+?\}\})/g).map((part) => { const m = part.match(/^\{\{(.+?)\}\}$/); return m ? `<strong>${esc(m[1].split("|")[0])}</strong>` : inline(part); }).join("")}</p></div>`;
    if (c.type === "match") return `<div class="lk-answer"><span class="lk-label">Zuordnung</span><ul>${c.pairs.map((p) => `<li>${inline(p.left)} → ${inline(p.right)}</li>`).join("")}</ul></div>`;
    if (c.type === "order") return `<div class="lk-answer"><span class="lk-label">Richtige Reihenfolge</span><ol>${c.items.map((i) => `<li>${inline(i)}</li>`).join("")}</ol></div>`;
    return "";
  }

  /* ---------- Lernsitzung ---------- */
  function renderStudy(set) {
    if (!set) { location.hash = "#/"; return; }
    if (!session || session.setId !== set.id) { location.hash = `#/set/${encodeURIComponent(set.id)}`; return; }
    const progress = loadProgress(set.id);
    if (session.index >= session.queue.length) return renderResult(set);
    const card = set.cards.find((c) => c.id === session.queue[session.index]);
    if (!card) { session.index += 1; return renderStudy(set); }
    const chapter = set.chapters.find((ch) => ch.id === card.chapter);
    const done = Math.min(session.index, session.total);
    const p = progress[card.id];
    app.innerHTML = `
      <div class="lk-study">
        <div class="lk-study__top">
          <button class="lk-btn lk-btn--ghost lk-btn--small" data-action="end-session">✕ Beenden</button>
          <div class="lk-study__progress" aria-label="Fortschritt der Runde"><span style="width:${session.total ? (done / session.total) * 100 : 0}%"></span></div>
          <span class="lk-muted lk-small">${Math.min(session.index + 1, session.queue.length)} / ${session.queue.length}</span>
        </div>
        <article class="lk-card" id="card">
          <div class="lk-card__meta"><span class="lk-type">${TYPES[card.type]}</span>${chapter ? `<span>${esc(chapter.title)}</span>` : ""}${p && p.box ? `<span>Kasten ${p.box}</span>` : "<span>neu</span>"}</div>
          <div id="cardBody"></div>
        </article>
        <div class="lk-bottom" id="bottom"></div>
      </div>`;
    const body = document.getElementById("cardBody");
    const bottom = document.getElementById("bottom");
    const ctx = { set, card, progress, body, bottom };
    ({ flip: studyFlip, mc: studyMc, truefalse: studyTf, cloze: studyCloze, match: studyMatch, order: studyOrder })[card.type](ctx);
  }

  function finish(ctx, grade) {
    applyGrade(ctx.set.id, ctx.progress, ctx.card, grade);
    if (grade === "again") {
      session.results.wrong += 1;
      if (!session.retried.has(ctx.card.id)) { session.retried.add(ctx.card.id); session.queue.push(ctx.card.id); }
    } else {
      session.results.right += 1;
    }
    session.index += 1;
    renderStudy(ctx.set);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function rateButtons(ctx) {
    ctx.bottom.innerHTML = `
      <div class="lk-rate" role="group" aria-label="Wie gut wusstest du es?">
        <button class="lk-btn" data-grade="again">Nochmal<small>gleich wieder</small></button>
        <button class="lk-btn" data-grade="hard">Schwer<small>bald</small></button>
        <button class="lk-btn" data-grade="good">Gut<small>${BOX_DAYS[Math.min(MAX_BOX, Math.max(1, (ctx.progress[ctx.card.id] || {}).box || 0) + 1)]} Tg.</small></button>
        <button class="lk-btn" data-grade="easy">Leicht<small>${BOX_DAYS[Math.min(MAX_BOX, Math.max(1, (ctx.progress[ctx.card.id] || {}).box || 0) + 2)]} Tg.</small></button>
      </div>
      <div class="lk-kbd"><kbd>1</kbd>–<kbd>4</kbd> bewerten</div>`;
    ctx.bottom.querySelectorAll("[data-grade]").forEach((b) => b.addEventListener("click", () => finish(ctx, b.dataset.grade)));
    ctx.onKey = (e) => { const g = { 1: "again", 2: "hard", 3: "good", 4: "easy" }[e.key]; if (g) finish(ctx, g); };
    setKeyHandler(ctx.onKey);
  }

  function resultBar(ctx, ratio, extra = "") {
    const ok = ratio >= 1;
    const cls = ok ? "ok" : ratio > 0 ? "part" : "bad";
    const label = ok ? "Richtig!" : ratio > 0 ? `Teilweise richtig (${Math.round(ratio * 100)} %)` : "Leider falsch.";
    if (!ok && ctx.card.type === "order") ctx.body.insertAdjacentHTML("beforeend", solutionBlock(ctx.card));
    ctx.body.insertAdjacentHTML("beforeend", backBlock(ctx.set, ctx.card));
    ctx.bottom.innerHTML = `<div class="lk-feedback lk-feedback--${cls}">${label}${extra}</div>
      <div class="lk-actions" style="justify-content:flex-end">
        ${ok ? "" : '<button class="lk-btn lk-btn--ghost" data-override="good">Ich lag doch richtig</button>'}
        <button class="lk-btn lk-btn--primary" data-next>Weiter ⏎</button>
      </div>`;
    const grade = ok ? "good" : "again";
    ctx.bottom.querySelector("[data-next]").addEventListener("click", () => finish(ctx, grade));
    const ov = ctx.bottom.querySelector("[data-override]");
    if (ov) ov.addEventListener("click", () => finish(ctx, "hard"));
    ctx.bottom.querySelector("[data-next]").focus({ preventScroll: true });
    setKeyHandler((e) => { if (e.key === "Enter") { e.preventDefault(); finish(ctx, grade); } });
  }

  function checkBar(ctx, onCheck, { label = "Prüfen" } = {}) {
    ctx.bottom.innerHTML = `<div class="lk-actions" style="justify-content:flex-end"><button class="lk-btn lk-btn--ghost" data-skip>Lösung zeigen</button><button class="lk-btn lk-btn--primary" data-check>${label} ⏎</button></div>`;
    ctx.bottom.querySelector("[data-check]").addEventListener("click", onCheck);
    ctx.bottom.querySelector("[data-skip]").addEventListener("click", () => onCheck({ giveUp: true }));
    setKeyHandler((e) => { if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); onCheck(); } });
  }

  function questionHtml(ctx, text, hint = "") {
    return `${figure(ctx.set, ctx.card)}<div class="lk-question">${md(text)}</div>${hint ? `<p class="lk-hint">${esc(hint)}</p>` : ""}`;
  }

  function studyFlip(ctx) {
    const { card } = ctx;
    const keywords = asArray(card.keywords);
    ctx.body.innerHTML = `${questionHtml(ctx, card.question)}
      <details class="lk-small" ${loadPref("typeAnswer") ? "open" : ""} id="ownWrap"><summary class="lk-muted" style="cursor:pointer">Eigene Antwort formulieren (optional)</summary>
      <textarea class="lk-input" id="own" placeholder="Erst selbst formulieren, dann aufdecken …" style="margin-top:8px"></textarea></details>`;
    document.getElementById("ownWrap").addEventListener("toggle", (e) => savePref("typeAnswer", e.target.open));
    ctx.bottom.innerHTML = `<button class="lk-btn lk-btn--primary" data-reveal style="width:100%">Antwort aufdecken <span class="lk-muted">(Leertaste)</span></button>`;
    const reveal = () => {
      const own = (document.getElementById("own") || {}).value || "";
      let kw = "";
      if (keywords.length) {
        const n = norm(own);
        kw = `<div class="lk-keywords" aria-label="Schlüsselbegriffe">${keywords.map((k) => `<span class="${own && asArray(k).concat(String(k).split("|")).some((alt) => n.includes(norm(alt))) ? "is-hit" : ""}">${esc(String(k).split("|")[0])}</span>`).join("")}</div>`;
      }
      ctx.body.insertAdjacentHTML("beforeend", backBlock(ctx.set, card).replace('<div class="lk-answer">', `<div class="lk-answer">${keywords.length ? `<span class="lk-label">Schlüsselbegriffe${own ? " (grün = in deiner Antwort)" : ""}</span>${kw}<div style="height:14px"></div>` : ""}`));
      rateButtons(ctx);
    };
    ctx.bottom.querySelector("[data-reveal]").addEventListener("click", reveal);
    setKeyHandler((e) => { if (e.key === " " && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); reveal(); } });
  }

  function studyMc(ctx) {
    const { card } = ctx;
    const multi = card.options.filter((o) => o.correct).length > 1 || card.multiple === true;
    const opts = card.shuffle === false ? card.options.map((o, i) => ({ ...o, i })) : shuffle(card.options.map((o, i) => ({ ...o, i })));
    ctx.body.innerHTML = `${questionHtml(ctx, card.question, multi ? "Mehrere Antworten können richtig sein." : "Eine Antwort ist richtig.")}
      <div class="lk-options" role="group">${opts.map((o, k) => `<button type="button" class="lk-option${multi ? " lk-option--multi" : ""}" aria-pressed="false" data-i="${o.i}"><span class="lk-option__mark">${multi ? "" : String.fromCharCode(65 + k)}</span><span>${inline(o.text)}</span></button>`).join("")}</div>`;
    const buttons = [...ctx.body.querySelectorAll(".lk-option")];
    let locked = false;
    buttons.forEach((b) => b.addEventListener("click", () => {
      if (locked) return;
      if (!multi) buttons.forEach((x) => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      if (!multi) check();
    }));
    const check = (opts2 = {}) => {
      if (locked) return;
      const chosen = buttons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => Number(b.dataset.i));
      if (!chosen.length && !opts2.giveUp) { toast("Bitte erst eine Antwort wählen."); return; }
      locked = true;
      let right = 0; let wrong = 0;
      buttons.forEach((b) => {
        const o = card.options[Number(b.dataset.i)];
        const sel = chosen.includes(Number(b.dataset.i));
        if (o.correct && sel) { b.classList.add("is-correct"); right += 1; } else if (!o.correct && sel) { b.classList.add("is-wrong"); wrong += 1; } else if (o.correct) b.classList.add("is-missed");
        b.disabled = true;
      });
      const total = card.options.filter((o) => o.correct).length;
      const ratio = opts2.giveUp ? 0 : wrong ? 0 : right / total;
      resultBar(ctx, ratio);
    };
    if (multi) checkBar(ctx, check); else {
      ctx.bottom.innerHTML = `<div class="lk-kbd">Antwort antippen oder <kbd>A</kbd>–<kbd>${String.fromCharCode(64 + opts.length)}</kbd></div>`;
      setKeyHandler((e) => { const i = e.key.toUpperCase().charCodeAt(0) - 65; if (e.key.length === 1 && buttons[i]) buttons[i].click(); });
    }
  }

  function studyTf(ctx) {
    const { card } = ctx;
    ctx.body.innerHTML = `${questionHtml(ctx, card.question, "Ist die Aussage wahr oder falsch?")}
      <div class="lk-tf"><button type="button" class="lk-option" data-v="true"><span class="lk-option__mark">W</span><span>Wahr</span></button><button type="button" class="lk-option" data-v="false"><span class="lk-option__mark">F</span><span>Falsch</span></button></div>`;
    const buttons = [...ctx.body.querySelectorAll(".lk-option")];
    const choose = (value) => {
      buttons.forEach((b) => {
        b.disabled = true;
        const v = b.dataset.v === "true";
        if (v === card.correct) b.classList.add(v === value ? "is-correct" : "is-missed");
        else if (v === value) b.classList.add("is-wrong");
      });
      resultBar(ctx, value === card.correct ? 1 : 0);
    };
    buttons.forEach((b) => b.addEventListener("click", () => choose(b.dataset.v === "true")));
    ctx.bottom.innerHTML = '<div class="lk-kbd"><kbd>W</kbd> wahr · <kbd>F</kbd> falsch</div>';
    setKeyHandler((e) => { if (/^[wW]$/.test(e.key)) choose(true); if (/^[fF]$/.test(e.key)) choose(false); });
  }

  function studyCloze(ctx) {
    const { card } = ctx;
    const gaps = [];
    const html = String(card.text).split(/(\{\{.+?\}\})/g).map((part) => {
      const m = part.match(/^\{\{(.+?)\}\}$/);
      if (!m) return inline(part);
      const alts = m[1].split("|").map((x) => x.trim());
      gaps.push(alts);
      const width = Math.max(6, Math.min(28, Math.max(...alts.map((a) => a.length)) + 2));
      return `<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Lücke ${gaps.length}" style="width:${width}ch" data-g="${gaps.length - 1}">`;
    }).join("");
    ctx.body.innerHTML = `${questionHtml(ctx, card.question || "Fülle die Lücken.")}<div class="lk-cloze">${html}</div>${card.wordBank ? `<p class="lk-hint" style="margin-top:12px">Wortspeicher: ${shuffle(gaps.map((g) => g[0])).map(esc).join(" · ")}</p>` : ""}`;
    const inputs = [...ctx.body.querySelectorAll(".lk-cloze input")];
    setTimeout(() => { if (matchMedia("(pointer:fine)").matches && inputs[0]) inputs[0].focus({ preventScroll: true }); }, 30);
    const check = (o = {}) => {
      let right = 0;
      inputs.forEach((inp) => {
        const alts = gaps[Number(inp.dataset.g)];
        const ok = !o.giveUp && alts.some((a) => norm(a) === norm(inp.value));
        inp.classList.add(ok ? "is-correct" : "is-wrong");
        inp.readOnly = true;
        if (ok) right += 1; else inp.insertAdjacentHTML("afterend", ` <span class="lk-solution">${esc(alts[0])}</span>`);
      });
      resultBar(ctx, right / inputs.length);
    };
    checkBar(ctx, check);
  }

  function studyMatch(ctx) {
    const { card } = ctx;
    const rights = shuffle([...new Set(card.pairs.map((p) => String(p.right)).concat(asArray(card.distractors).map(String)))]);
    const lefts = card.shuffle === false ? card.pairs : shuffle(card.pairs);
    ctx.body.innerHTML = `${questionHtml(ctx, card.question || "Ordne passend zu.")}
      <div class="lk-match">${lefts.map((p, k) => `<div class="lk-match__row" data-k="${k}"><div class="lk-match__left">${inline(p.left)}</div>
        <select class="lk-input" aria-label="Zuordnung für ${esc(p.left)}"><option value="">– wählen –</option>${rights.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join("")}</select></div>`).join("")}</div>`;
    const rows = [...ctx.body.querySelectorAll(".lk-match__row")];
    const check = (o = {}) => {
      let right = 0;
      rows.forEach((row) => {
        const pair = lefts[Number(row.dataset.k)];
        const sel = row.querySelector("select");
        const ok = !o.giveUp && sel.value === String(pair.right);
        sel.disabled = true;
        row.classList.add(ok ? "is-correct" : "is-wrong");
        if (ok) right += 1; else row.insertAdjacentHTML("beforeend", `<div class="lk-match__fix">→ ${inline(pair.right)}</div>`);
      });
      resultBar(ctx, right / rows.length);
    };
    checkBar(ctx, check);
  }

  function studyOrder(ctx) {
    const { card } = ctx;
    let order = card.items.map((t, i) => i);
    for (let tries = 0; tries < 10 && order.every((v, i) => v === i); tries += 1) order = shuffle(order);
    ctx.body.innerHTML = `${questionHtml(ctx, card.question || "Bringe in die richtige Reihenfolge.", "Mit ↑ ↓ verschieben.")}<ol class="lk-order" id="orderList"></ol>`;
    const list = document.getElementById("orderList");
    let locked = false;
    const draw = () => {
      list.innerHTML = order.map((itemIndex, pos) => `<li data-pos="${pos}"><span class="lk-order__num">${pos + 1}</span><span class="lk-order__text">${inline(card.items[itemIndex])}</span>
        <span class="lk-order__btns"><button type="button" class="lk-btn lk-btn--ghost" data-move="-1" aria-label="nach oben" ${pos === 0 || locked ? "disabled" : ""}>↑</button><button type="button" class="lk-btn lk-btn--ghost" data-move="1" aria-label="nach unten" ${pos === order.length - 1 || locked ? "disabled" : ""}>↓</button></span></li>`).join("");
    };
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-move]");
      if (!btn || locked) return;
      const pos = Number(btn.closest("li").dataset.pos);
      const to = pos + Number(btn.dataset.move);
      [order[pos], order[to]] = [order[to], order[pos]];
      draw();
      const again = list.querySelector(`li[data-pos="${to}"] [data-move="${btn.dataset.move}"]`);
      if (again && !again.disabled) again.focus(); else list.querySelector(`li[data-pos="${to}"] [data-move]:not([disabled])`)?.focus();
    });
    draw();
    const check = (o = {}) => {
      locked = true;
      draw();
      let right = 0;
      list.querySelectorAll("li").forEach((li, pos) => {
        const ok = !o.giveUp && order[pos] === pos;
        li.classList.add(ok ? "is-correct" : "is-wrong");
        if (ok) right += 1;
      });
      resultBar(ctx, right / order.length);
    };
    checkBar(ctx, check);
  }

  function renderResult(set) {
    const { right, wrong } = session.results;
    const s = stats(set, loadProgress(set.id));
    setKeyHandler(null);
    app.innerHTML = `<div class="lk-study"><div class="lk-card lk-result">
      <div class="lk-eyebrow">Runde geschafft</div>
      <div class="lk-result__big">${right + wrong ? Math.round((right / (right + wrong)) * 100) : 0} %</div>
      <p class="lk-muted">${right} gewusst · ${wrong} nochmal</p>
      <div style="margin:18px 0">${bar(s)}</div>
      <p class="lk-muted lk-small">${s.known} von ${s.total} Karten sitzen sicher. ${s.due ? `${s.due} sind noch heute fällig.` : "Für heute ist nichts mehr fällig."}</p>
      <div class="lk-actions" style="justify-content:center;margin-top:16px">
        <button class="lk-btn lk-btn--primary" data-nav="#/set/${encodeURIComponent(set.id)}">Zurück zum Set</button>
        <button class="lk-btn" data-nav="#/">Bibliothek</button>
      </div></div></div>`;
    session = null;
  }

  function renderHelp() {
    app.innerHTML = `
      <nav class="lk-crumbs"><button data-nav="#/">Bibliothek</button><span>/</span><span>ZIP-Format</span></nav>
      <h1 class="lk-h1" style="font-size:clamp(1.7rem,4.5vw,2.6rem)">So ist ein Kartenset aufgebaut</h1>
      <div class="lk-panel lk-help">
        <p>Ein Set ist eine <code>.zip</code>-Datei mit einer <code>set.json</code> und optional einem Ordner <code>images/</code>. Eine reine <code>.json</code>-Datei (ohne Bilder) geht auch. Wird ein Set mit gleicher <code>id</code> erneut importiert, wird es aktualisiert und der Lernstand bleibt erhalten (pro Karten-<code>id</code>).</p>
<pre>mein-set.zip
├── set.json
└── images/
    └── modell.png</pre>
<pre>{
  "format": "lernkarten/1",
  "id": "stex-ddi",
  "title": "Stex Informatikdidaktik",
  "description": "…",
  "sources": {
    "VL2": { "course": "DDI A", "title": "VL2 Kompetenzorientierung", "author": "Rücker", "year": 2026 },
    "Weinert": { "title": "Weinert (2001): Concept of Competence", "kind": "Literatur" }
  },
  "chapters": [ { "id": "kompetenz", "title": "Kompetenzorientierung" } ],
  "cards": [
    { "id": "k1", "type": "flip", "chapter": "kompetenz",
      "question": "Wie definiert Weinert Kompetenz?",
      "answer": "…", "keywords": ["Fähigkeiten", "Bereitschaften", "variable Situationen"],
      "image": "images/modell.png", "source": [ { "ref": "VL2", "page": 3 } ] }
  ]
}</pre>
        <table><thead><tr><th>type</th><th>Pflichtfelder</th><th>optional</th></tr></thead><tbody>
          <tr><td><code>flip</code></td><td>question, answer</td><td>keywords (Schlüsselbegriffe für den Abgleich mit der eigenen Antwort)</td></tr>
          <tr><td><code>mc</code></td><td>question, options [{text, correct}]</td><td>shuffle: false; mehrere richtige = Mehrfachauswahl</td></tr>
          <tr><td><code>truefalse</code></td><td>question, correct (true/false)</td><td></td></tr>
          <tr><td><code>cloze</code></td><td>text mit Lücken <code>{{Antwort|Alternative}}</code></td><td>question, wordBank: true</td></tr>
          <tr><td><code>match</code></td><td>pairs [{left, right}]</td><td>question, distractors</td></tr>
          <tr><td><code>order</code></td><td>items (in richtiger Reihenfolge)</td><td>question</td></tr>
        </tbody></table>
        <p>Für alle Typen: <code>id</code>, <code>chapter</code>, <code>tags</code>, <code>explanation</code>, <code>note</code> (Prüfungstipp), <code>image</code>, <code>imageAlt</code>, <code>imageCaption</code>, <code>source</code> (Liste aus <code>{ref, page}</code> oder Freitext). Texte können <code>**fett**</code>, <code>*kursiv*</code> und Listen mit <code>- </code> enthalten.</p>
        <p>Ausführliche Beschreibung: <a href="${FORMAT_URL}" target="_blank" rel="noopener">FORMAT.md</a>. Teilen per Link: <code>?set=https://…/mein-set.zip</code> an die Seiten-URL hängen.</p>
      </div>`;
  }

  /* ---------- Einstellungen ---------- */
  function loadPref(k) { try { return JSON.parse(localStorage.getItem(`lernkarten:pref:${k}`)); } catch (_) { return null; } }
  function savePref(k, v) { try { localStorage.setItem(`lernkarten:pref:${k}`, JSON.stringify(v)); } catch (_) { /* egal */ } }

  /* ---------- Tastatur ---------- */
  let keyHandler = null;
  function setKeyHandler(fn) { keyHandler = fn; }
  document.addEventListener("keydown", (e) => {
    if (!lightbox.hidden && e.key === "Escape") { lightbox.hidden = true; return; }
    if (!keyHandler || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
    if (typing && e.key !== "Enter") return;
    if (t instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;
    keyHandler(e);
  });

  /* ---------- Globale Ereignisse ---------- */
  app.addEventListener("click", async (e) => {
    const nav = e.target.closest("[data-nav]");
    if (nav) { e.preventDefault(); location.hash = nav.dataset.nav; return; }
    const act = e.target.closest("[data-action]");
    if (!act) return;
    const action = act.dataset.action;
    if (action === "import") fileInput.click();
    if (action === "demo") importFromUrl(DEMO_URL);
    if (action === "zoom") { lightbox.querySelector("img").src = act.src; lightbox.querySelector("img").alt = act.alt; lightbox.hidden = false; }
    if (action === "end-session") { const id = session && session.setId; if (session && session.index > 0) renderResult(await getSet(id)); else { session = null; location.hash = `#/set/${encodeURIComponent(id || "")}`; } }
    if (action === "toggle-all") {
      const boxes = [...app.querySelectorAll(`[name="${act.dataset.target}"]`)];
      const on = !boxes.every((b) => b.checked);
      boxes.forEach((b) => { b.checked = on; });
      boxes[0]?.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (action === "reset-progress" || action === "delete-set") {
      if (act.dataset.confirm !== "1") {
        act.dataset.confirm = "1";
        act.dataset.label = act.textContent;
        act.textContent = action === "delete-set" ? "Wirklich löschen?" : "Wirklich zurücksetzen?";
        setTimeout(() => { if (act.isConnected) { act.dataset.confirm = ""; act.textContent = act.dataset.label; } }, 4000);
        return;
      }
      localStorage.removeItem(progressKey(act.dataset.id));
      if (action === "delete-set") { await deleteSet(act.dataset.id); localStorage.removeItem(filterKey(act.dataset.id)); toast("Set gelöscht."); location.hash = "#/"; } else { toast("Fortschritt zurückgesetzt."); render(); }
    }
  });
  app.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-nav][tabindex], [data-action][role=button]")) { e.preventDefault(); e.target.click(); }
  });
  lightbox.addEventListener("click", () => { lightbox.hidden = true; });
  fileInput.addEventListener("change", () => { importFile(fileInput.files[0]); fileInput.value = ""; });

  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { dragDepth += 1; dropzone.hidden = false; } });
  window.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dropzone.hidden = true; });
  window.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    dragDepth = 0;
    dropzone.hidden = true;
    importFile(e.dataTransfer.files[0]);
  });

  window.addEventListener("hashchange", () => { setKeyHandler(null); render(); });

  // ?set=URL importiert ein Set direkt (z. B. zum Teilen eines gehosteten Sets).
  const params = new URLSearchParams(location.search);
  if (params.get("set")) {
    const url = params.get("set");
    history.replaceState(null, "", location.pathname + location.hash);
    importFromUrl(url);
  }
  render();
})();
