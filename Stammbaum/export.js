/* Export der aktuellen Darstellung als PDF oder eigenständige HTML-Datei. Beides entsteht im Browser. */
import { Stammbaum } from "./daten.js";
import { zeichnen } from "./darstellung.js";
import { esc, langname, lebenszeit, paarzeichen } from "./text.js";

/** Kopie des Baums für die Weitergabe; auf Wunsch ohne Daten möglicherweise Lebender. */
export function exportkopie(SQL, baum, { lebendeSchuetzen }) {
  const kopie = new Stammbaum(SQL, baum.bytes());
  if (!lebendeSchuetzen) return kopie;
  const ids = [...kopie.personen.keys()].filter((id) => kopie.moeglicherweiseLebend(id));
  kopie.transaktion(() => {
    for (const id of ids) {
      kopie.db.run("UPDATE person SET vorname = 'Lebende Person', nachname = '', ehename = '', geburt_datum = '', geburt_ort = '', taufe_datum = '', taufe_ort = '', beruf = '', notiz = '' WHERE id = ?", [id]);
      kopie.db.run("UPDATE partnerschaft SET datum = '', ort = '', ende_datum = '', ende_art = '' WHERE person_a = ? OR person_b = ?", [id, id]);
      kopie.db.run("DELETE FROM quelle WHERE person_id = ?", [id]);
      kopie.db.run("DELETE FROM frage WHERE person_id = ?", [id]);
      // Auch Gruppenbilder zeigen die Person, deshalb fällt das ganze Medium weg.
      kopie.db.run("DELETE FROM medium WHERE id IN (SELECT medium_id FROM medium_person WHERE person_id = ?)", [id]);
    }
  });
  return kopie;
}

/** Eigene Stammbaum-Datei nur mit den angegebenen Personen. */
export function teilbaumBytes(kopie, ids, mitte) {
  kopie.transaktion(() => {
    for (const id of kopie.personen.keys()) if (!ids.has(id)) kopie.loeschen("person", id);
    kopie.setInfo("mittelpunkt", ids.has(mitte) ? mitte : [...ids][0]);
    kopie.db.run("DELETE FROM info WHERE schluessel LIKE 'anordnung:%'");
  });
  return kopie.bytes();
}

const alsDatenUrl = (bytes) => new Promise((ok) => { const l = new FileReader(); l.onload = () => ok(l.result); l.readAsDataURL(new Blob([bytes], { type: "image/jpeg" })); });

/** Zeichnet unsichtbar in Originalgröße. Rückgabe: { plan, element, weg }. */
async function buehne(baum, z, stil) {
  const bilder = new Map();
  for (const [person, medium] of baum.portraetVon) { const b = baum.mediumBytes(medium, "vorschau"); if (b) bilder.set(person, await alsDatenUrl(b)); }
  const plan = zeichnen(baum, { ...z, export: true, gewaehlt: null, stil }, { portraet: (id) => bilder.get(id) || "" });
  const rahmen = document.createElement("div");
  rahmen.className = "sb-exportbuehne";
  rahmen.dataset.stil = stil;
  rahmen.innerHTML = `<div class="sb-baum" style="width:${plan.breite}px;${plan.hoehe ? `height:${plan.hoehe}px` : ""}">${plan.html}</div>`;
  document.body.append(rahmen);
  const element = rahmen.firstChild;
  await Promise.all([...element.querySelectorAll("img")].map((b) => b.decode().catch(() => {})));
  plan.hoehe ||= element.scrollHeight + 20;
  return { plan, element, weg: () => rahmen.remove() };
}

/* ---------- Vom Browser gesetzte Seite in Zeichenbefehle übersetzen ---------- */

function farbe(text) {
  const m = text.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).map(Number);
  return a > 0 ? { r: r / 255, g: g / 255, b: b / 255, a } : null;
}

async function zuschneiden(img, breite, hoehe) {
  const flaeche = document.createElement("canvas");
  [flaeche.width, flaeche.height] = [breite * 3, hoehe * 3];
  const f = Math.max(flaeche.width / img.naturalWidth, flaeche.height / img.naturalHeight);
  const [w, h] = [img.naturalWidth * f, img.naturalHeight * f];
  flaeche.getContext("2d").drawImage(img, (flaeche.width - w) / 2, (flaeche.height - h) / 2, w, h);
  const blob = await new Promise((ok) => flaeche.toBlob(ok, "image/jpeg", 0.88));
  return new Uint8Array(await blob.arrayBuffer());
}

async function befehle(element) {
  const liste = [];
  const null0 = element.getBoundingClientRect();
  const lage = (r) => ({ x: r.left - null0.left, y: r.top - null0.top, b: r.width, h: r.height });

  const textzeilen = (knoten, stil) => {
    const fs = parseFloat(stil.fontSize);
    const fett = Number(stil.fontWeight) >= 600;
    const f = farbe(stil.color);
    const bereich = document.createRange();
    const zeilen = [];
    for (const m of knoten.data.matchAll(/\S+/g)) {
      bereich.setStart(knoten, m.index);
      bereich.setEnd(knoten, m.index + m[0].length);
      const r = lage(bereich.getBoundingClientRect());
      if (!r.b) continue;
      const letzte = zeilen[zeilen.length - 1];
      if (letzte && Math.abs(letzte.y - r.y) < 3) { letzte.text += ` ${m[0]}`; letzte.b = r.x + r.b - letzte.x; } else zeilen.push({ ...r, text: m[0] });
    }
    // Was der Bildschirm mit „…“ abschneidet, wird im PDF stattdessen etwas kleiner gesetzt.
    let kasten = knoten.parentElement;
    while (kasten !== element && getComputedStyle(kasten).display === "inline") kasten = kasten.parentElement;
    const k = lage(kasten.getBoundingClientRect());
    const rechts = getComputedStyle(kasten).overflow === "hidden" ? k.x + k.b - parseFloat(getComputedStyle(kasten).paddingRight) : Infinity;
    for (const t of zeilen) liste.push({ art: "text", text: t.text, x: t.x, y: t.y + t.h / 2 + fs * 0.35, fs, fett, farbe: f, breite: Math.max(20, Math.min(t.b, rechts - t.x)) });
  };

  const svgText = (el) => {
    const stil = getComputedStyle(el);
    const ganz = el.textContent;
    const n = el.getNumberOfChars();
    if (!n || !ganz.trim()) return;
    const fs = parseFloat(stil.fontSize);
    const fett = Number(stil.fontWeight) >= 600;
    const f = farbe(stil.fill);
    const svg = el.ownerSVGElement;
    const m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
    const dreh = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    const versatz = lage(svg.getBoundingClientRect());
    const ort = (i) => { const p = el.getStartPositionOfChar(i).matrixTransform(m); return { x: p.x + versatz.x, y: p.y + versatz.y, w: el.getRotationOfChar(i) + dreh }; };
    const zeichen = Array.from({ length: Math.min(n, ganz.length) }, (_, i) => ort(i));
    if (zeichen.every((c) => Math.abs(c.w - zeichen[0].w) < 0.5)) liste.push({ art: "text", text: ganz, ...zeichen[0], fs, fett, farbe: f, breite: el.getSubStringLength(0, n) });
    else zeichen.forEach((c, i) => ganz[i].trim() && liste.push({ art: "text", text: ganz[i], ...c, fs, fett, farbe: f, breite: fs * 2 })); // einzelne Zeichen nicht stauchen
  };

  const svgInhalt = (svg) => {
    const o = lage(svg.getBoundingClientRect());
    for (const el of svg.querySelectorAll("path, line, circle, text, tspan")) {
      if (el.closest("defs")) continue;
      if (el.tagName === "text" || el.tagName === "tspan") { if (![...el.children].length) svgText(el); else if (el.tagName === "text" && el.querySelector("textPath") && !el.querySelector("tspan")) svgText(el); continue; }
      const s = getComputedStyle(el);
      const strich = s.stroke === "none" ? null : farbe(s.stroke);
      const g = { x: o.x, y: o.y, strich, staerke: parseFloat(s.strokeWidth), gestrichelt: s.strokeDasharray === "none" ? null : s.strokeDasharray.split(/[\s,]+/).map(parseFloat), deckung: Number(s.opacity) };
      if (el.tagName === "path") liste.push({ art: "pfad", d: el.getAttribute("d"), fuellung: s.fill === "none" ? null : farbe(s.fill), ...g });
      else if (el.tagName === "line") liste.push({ art: "pfad", d: `M${el.x1.baseVal.value} ${el.y1.baseVal.value}L${el.x2.baseVal.value} ${el.y2.baseVal.value}`, fuellung: null, ...g });
      else { const [cx, cy, r] = [el.cx.baseVal.value, el.cy.baseVal.value, el.r.baseVal.value]; liste.push({ art: "pfad", d: `M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}A${r} ${r} 0 0 1 ${cx - r} ${cy}Z`, fuellung: farbe(s.fill), ...g }); }
    }
  };

  const gehen = async (el) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return;
    if (el instanceof SVGSVGElement) { svgInhalt(el); return; }
    const r = lage(el.getBoundingClientRect());
    if (el.tagName === "IMG") { if (el.naturalWidth) liste.push({ art: "bild", ...r, bytes: await zuschneiden(el, r.b, r.h) }); return; }
    const hintergrund = farbe(s.backgroundColor);
    if (s.borderTopLeftRadius === "50%") {
      const [cx, cy, rad] = [r.x + r.b / 2, r.y + r.h / 2, r.b / 2 - 0.5];
      liste.push({ art: "pfad", d: `M${cx - rad} ${cy}A${rad} ${rad} 0 0 1 ${cx + rad} ${cy}A${rad} ${rad} 0 0 1 ${cx - rad} ${cy}Z`, x: 0, y: 0, fuellung: hintergrund, strich: farbe(s.borderTopColor), staerke: parseFloat(s.borderTopWidth), deckung: 1 });
      for (const kind of el.childNodes) if (kind.nodeType === Node.TEXT_NODE) textzeilen(kind, s);
      return;
    }
    const verblasst = (s.maskImage || s.webkitMaskImage || "none") !== "none";
    if (hintergrund && r.b && r.h) liste.push({ art: "flaeche", ...r, farbe: hintergrund, deckung: verblasst ? 0.45 : 1 });
    const seiten = [["Top", r.x, r.y, r.b, 0], ["Bottom", r.x, r.y + r.h, r.b, 0], ["Left", r.x, r.y, 0, r.h], ["Right", r.x + r.b, r.y, 0, r.h]];
    for (const [name, x, y, b, h] of seiten) {
      const staerke = parseFloat(s[`border${name}Width`]);
      const f = farbe(s[`border${name}Color`]);
      if (!staerke || !f || s[`border${name}Style`] === "none") continue;
      const innen = staerke / 2;
      const [vx, vy] = { Top: [0, innen], Bottom: [0, -innen], Left: [innen, 0], Right: [-innen, 0] }[name];
      liste.push({ art: "pfad", d: `M${x + vx} ${y + vy}l${b} ${h}`, x: 0, y: 0, strich: f, staerke, fuellung: null, deckung: 1 });
    }
    for (const kind of el.childNodes) {
      if (kind.nodeType === Node.TEXT_NODE) textzeilen(kind, s);
      else if (kind.nodeType === Node.ELEMENT_NODE) await gehen(kind);
    }
  };
  await gehen(element);
  return liste;
}

/* ---------- PDF ---------- */

const skript = (datei, name) => window[name] ? Promise.resolve() : new Promise((ok, nein) => {
  const s = document.createElement("script");
  s.src = new URL(`vendor/${datei}`, import.meta.url).href;
  s.onload = ok;
  s.onerror = () => nein(new Error("Die PDF-Bibliothek konnte nicht geladen werden. Prüfe die Internetverbindung."));
  document.head.append(s);
});
const holen = async (datei) => {
  const antwort = await fetch(new URL(`vendor/${datei}`, import.meta.url));
  if (!antwort.ok) throw new Error("Eine Schriftdatei konnte nicht geladen werden.");
  return antwort.arrayBuffer();
};

export const PAPIER = { plakat: "Eine Seite in passender Größe (Plakat)", "a4": "Auf eine A4-Seite eingepasst", "a3": "Auf eine A3-Seite eingepasst", "a4teile": "In lesbarer Größe auf mehrere A4-Seiten verteilt" };
const MASSE = { a4: [595.28, 841.89], a3: [841.89, 1190.55] };
const PT = 0.75;

export async function alsPdf(baum, z, { stil, papier, titel }) {
  await Promise.all([skript("pdf-lib.min.js", "PDFLib"), skript("fontkit.umd.min.js", "fontkit")]);
  const { PDFDocument, rgb, degrees } = window.PDFLib;
  const { plan, element, weg } = await buehne(baum, z, stil);
  let liste, grund, textfarbe, schnitte;
  try {
    liste = await befehle(element);
    grund = farbe(getComputedStyle(element.parentElement).backgroundColor) || { r: 1, g: 1, b: 1 };
    textfarbe = farbe(getComputedStyle(element.parentElement).color);
    const oben = element.getBoundingClientRect().top;
    schnitte = [...element.querySelectorAll(".sb-ahne")].map((a) => a.getBoundingClientRect().top - oben);
  } finally { weg(); }

  const doc = await PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  const [normalDatei, fettDatei] = await Promise.all([holen("DejaVuSansCondensed.ttf"), holen("DejaVuSansCondensed-Bold.ttf")]);
  const schriften = [await doc.embedFont(normalDatei, { subset: true }), await doc.embedFont(fettDatei, { subset: true })];
  const vorrat = schriften.map((s) => new Set(s.getCharacterSet()));
  const c = (f) => rgb(f.r, f.g, f.b);
  const KOPFHOEHE = titel ? 46 : 12;
  const [B, H] = [plan.breite, plan.hoehe + KOPFHOEHE];
  const [bPt, hPt] = [B * PT, H * PT];
  if (Math.max(bPt, hPt) > 14400) throw new Error("Diese Darstellung ist zu groß für eine PDF-Seite (über 5 Meter). Zeige weniger Generationen oder einen Teilbaum.");
  const seite = doc.addPage([bPt, hPt]);
  seite.drawRectangle({ x: 0, y: 0, width: bPt, height: hPt, color: c(grund) });
  const X = (x) => x * PT;
  const Y = (y) => hPt - (y + KOPFHOEHE) * PT;
  const schreiben = (t) => {
    const nr = t.fett ? 1 : 0;
    const text = [...t.text].map((z) => (vorrat[nr].has(z.codePointAt(0)) ? z : "□")).join("");
    let groesse = t.fs * PT;
    const soll = t.breite * PT;
    const ist = schriften[nr].widthOfTextAtSize(text, groesse);
    if (ist > soll) groesse *= Math.max(0.55, soll / ist);
    seite.drawText(text, { x: X(t.x), y: Y(t.y), size: groesse, font: schriften[nr], color: c(t.farbe || textfarbe), rotate: degrees(-(t.w || 0)) });
  };
  if (titel) schreiben({ text: titel, x: 20, y: -14, fs: 20, fett: true, farbe: textfarbe, breite: B - 40 });
  const bilder = new Map();
  for (const b of liste) {
    if (b.art === "flaeche") seite.drawRectangle({ x: X(b.x), y: Y(b.y + b.h), width: b.b * PT, height: b.h * PT, color: c(b.farbe), opacity: b.farbe.a * b.deckung });
    else if (b.art === "text") { if (b.farbe) schreiben(b); }
    else if (b.art === "bild") seite.drawImage(bilder.get(b.bytes) || await doc.embedJpg(b.bytes), { x: X(b.x), y: Y(b.y + b.h), width: b.b * PT, height: b.h * PT });
    else if (b.strich || b.fuellung) {
      seite.drawSvgPath(b.d, {
        x: X(b.x), y: Y(b.y), scale: PT,
        ...(b.fuellung ? { color: c(b.fuellung), opacity: b.fuellung.a * b.deckung } : {}),
        ...(b.strich ? { borderColor: c(b.strich), borderWidth: b.staerke, borderOpacity: b.strich.a * b.deckung, ...(b.gestrichelt ? { borderDashArray: b.gestrichelt } : {}) } : {})
      });
    }
  }
  const beschriften = (d) => { d.setTitle(titel || "Stammbaum"); d.setCreator("Datenflix007 Ahnenforschung"); d.setLanguage("de-DE"); };
  if (papier === "plakat" && z.form !== "liste") { beschriften(doc); return { bytes: await doc.save(), seiten: 1 }; }

  // Fertige Zeichnung in eine oder mehrere Papierseiten einsetzen.
  const ziel = await PDFDocument.create();
  beschriften(ziel);
  const quelle = await PDFDocument.load(await doc.save());
  const RAND = 28.35;
  const liste1 = z.form === "liste";
  const gewaehlt = MASSE[papier === "a3" ? "a3" : "a4"];
  const quer = [gewaehlt[1], gewaehlt[0]];
  // Beim Verteilen zählt die Ausrichtung mit weniger Blättern, sonst die passende Form.
  const blaetter = ([b, h]) => Math.ceil((bPt - 1) / (b - 2 * RAND)) * Math.ceil((hPt - 1) / (h - 2 * RAND - 14));
  const format = !liste1 && (papier === "a4teile" ? blaetter(quer) < blaetter(gewaehlt) : bPt > hPt) ? quer : gewaehlt;
  const [nutzB, nutzH] = [format[0] - 2 * RAND, format[1] - 2 * RAND];
  const fuellen = (s) => s.drawRectangle({ x: 0, y: 0, width: format[0], height: format[1], color: c(grund) });
  if (papier !== "a4teile" && !liste1) {
    const [bild] = await ziel.embedPages([quelle.getPage(0)]);
    const f = Math.min(nutzB / bPt, nutzH / hPt, 1.4);
    const s = ziel.addPage(format);
    fuellen(s);
    s.drawPage(bild, { x: (format[0] - bPt * f) / 2, y: (format[1] - hPt * f) / 2, xScale: f, yScale: f });
    return { bytes: await ziel.save(), seiten: 1 };
  }
  const f = liste1 ? Math.min(1, nutzB / bPt) : 1;
  const [teilB, teilH] = [nutzB / f, (nutzH - 14) / f];
  const stufen = [];
  if (liste1) {
    // Seitenumbruch nur zwischen Einträgen
    const grenzen = [...schnitte.map((y) => (y + KOPFHOEHE) * PT), hPt];
    let von = 0;
    while (von < hPt - 1) { const passend = grenzen.filter((g) => g > von + 1 && g <= von + teilH); const bis = passend.length ? passend[passend.length - 1] : Math.min(hPt, von + teilH); stufen.push([von, bis]); von = bis; }
  } else for (let y = 0; y < hPt - 1; y += teilH) stufen.push([y, Math.min(hPt, y + teilH)]);
  const spalten = Math.max(1, Math.ceil((bPt - 1) / teilB));
  if (stufen.length * spalten > 120) throw new Error(`Das wären ${stufen.length * spalten} Seiten. Zeige weniger Generationen, einen Teilbaum oder wähle das Plakat.`);
  const schrift = await (ziel.registerFontkit(window.fontkit), ziel.embedFont(normalDatei, { subset: true }));
  let nr = 0;
  for (const [y1, y2] of stufen) for (let s = 0; s < spalten; s++) {
    const x1 = s * teilB;
    const kasten = { left: x1, right: Math.min(bPt, x1 + teilB), top: hPt - y1, bottom: hPt - y2 };
    const stueck = await ziel.embedPage(quelle.getPage(0), kasten);
    const blatt = ziel.addPage(format);
    fuellen(blatt);
    blatt.drawPage(stueck, { x: RAND, y: format[1] - RAND - (y2 - y1) * f, xScale: f, yScale: f });
    nr++;
    blatt.drawText(spalten > 1 ? `Blatt ${nr} von ${stufen.length * spalten}: Reihe ${stufen.findIndex((t) => t[0] === y1) + 1}, Spalte ${s + 1}` : `Seite ${nr} von ${stufen.length}`, { x: RAND, y: RAND - 12, size: 7.5, font: schrift, color: c(textfarbe) });
  }
  return { bytes: await ziel.save(), seiten: nr };
}

/* ---------- HTML ---------- */

/** Läuft in der exportierten Datei; bewusst ohne Abhängigkeiten. */
function betrachter() {
  const daten = JSON.parse(document.getElementById("daten").textContent);
  const rolle = document.querySelector(".sb-rolle"), huelle = document.querySelector(".sb-huelle"), baum = document.querySelector(".sb-baum"), blatt = document.querySelector("aside");
  const [B, H] = [baum.offsetWidth, baum.offsetHeight];
  let zoom = 1, gezogen = false, zug = null;
  const setze = (z, px = rolle.clientWidth / 2, py = rolle.clientHeight / 2) => {
    const n = Math.min(2.5, Math.max(0.1, z));
    const [x, y] = [(rolle.scrollLeft + px) / zoom, (rolle.scrollTop + py) / zoom];
    zoom = n;
    baum.style.transform = `scale(${n})`;
    huelle.style.width = `${B * n}px`;
    huelle.style.height = `${H * n}px`;
    rolle.scrollLeft = x * n - px;
    rolle.scrollTop = y * n - py;
  };
  const einpassen = () => setze(Math.min(1, rolle.clientWidth / B, rolle.clientHeight / H));
  document.getElementById("plus").onclick = () => setze(zoom * 1.25);
  document.getElementById("minus").onclick = () => setze(zoom / 1.25);
  document.getElementById("passt").onclick = einpassen;
  rolle.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); const r = rolle.getBoundingClientRect(); setze(zoom * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  rolle.addEventListener("pointerdown", (e) => { gezogen = false; if (e.pointerType === "mouse") zug = [e.clientX, e.clientY, rolle.scrollLeft, rolle.scrollTop]; });
  addEventListener("pointermove", (e) => { if (!zug) return; const [dx, dy] = [e.clientX - zug[0], e.clientY - zug[1]]; if (Math.hypot(dx, dy) > 5) gezogen = true; if (gezogen) { rolle.scrollLeft = zug[2] - dx; rolle.scrollTop = zug[3] - dy; } });
  addEventListener("pointerup", () => { zug = null; });
  const zeigen = (id) => {
    const p = daten[id];
    if (!p) return;
    document.querySelectorAll(".ist-gewaehlt").forEach((k) => k.classList.remove("ist-gewaehlt"));
    document.querySelectorAll(`.sb-baum [data-person="${id}"]`).forEach((k) => k.classList.add("ist-gewaehlt"));
    blatt.replaceChildren();
    const neu = (tag, text, ziel = blatt) => { const el = document.createElement(tag); el.textContent = text; ziel.append(el); return el; };
    if (p.bild) { const b = new Image(); b.src = p.bild; b.alt = ""; blatt.append(b); }
    neu("h2", p.name);
    p.zeilen.forEach((z) => neu("p", z));
    p.gruppen.forEach(([titel, leute]) => {
      neu("h3", titel);
      leute.forEach(([nr, name]) => { if (daten[nr]) neu("button", name, neu("p", "")).onclick = () => { zeigen(nr); document.querySelector(`.sb-baum [data-person="${nr}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" }); }; else neu("p", name); });
    });
    p.texte.forEach(([titel, text]) => { neu("h3", titel); neu("p", text).className = "text"; });
    neu("button", "Schließen").onclick = () => { blatt.hidden = true; };
    blatt.hidden = false;
    blatt.scrollTop = 0;
  };
  baum.addEventListener("click", (e) => { const k = e.target.closest("[data-person]"); if (k && !gezogen) zeigen(k.dataset.person); });
  baum.addEventListener("keydown", (e) => { const k = e.target.closest("g[data-person]"); if (k && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); zeigen(k.dataset.person); } });
  einpassen();
}

export async function alsHtml(baum, z, { stil, titel, notizen }) {
  const { plan, element, weg } = await buehne(baum, z, stil);
  let markup;
  try {
    element.style.width = `${plan.breite}px`;
    element.style.height = `${plan.hoehe}px`;
    markup = element.outerHTML;
  } finally { weg(); }
  const daten = {};
  for (const id of plan.ids) {
    const p = baum.personen.get(id);
    const ort = (zeichen, d, o) => (d || o ? [`${zeichen} ${[d, o].filter(Boolean).join(", ")}`] : []);
    const leute = (liste) => liste.map((x) => [x, langname(baum.personen.get(x))]);
    const gruppen = [["Eltern", leute((baum.elternVon.get(id) || []).map((e) => e.id))]];
    for (const e of baum.partnerVon.get(id) || []) gruppen.push([[paarzeichen(e), e.art, e.datum, e.ort, e.ende_art && `(${[e.ende_art, e.ende_datum].filter(Boolean).join(" ")})`].filter(Boolean).join(" "), leute([e.partner])]);
    gruppen.push(["Kinder", leute((baum.kinderVon.get(id) || []).map((k) => k.id))], ["Geschwister", leute(baum.geschwister(id))]);
    const texte = [];
    if (notizen) {
      if (p.notiz) texte.push(["Notizen", p.notiz]);
      const quellen = baum.q("SELECT titel, fundstelle, url FROM quelle WHERE person_id = ?", [id]).map((q) => [q.titel, q.fundstelle, q.url].filter(Boolean).join(", ")).filter(Boolean);
      if (quellen.length) texte.push(["Quellen", quellen.join("\n")]);
    }
    const bild = baum.portraetVon.has(id) ? baum.mediumBytes(baum.portraetVon.get(id), "vorschau") : null;
    daten[id] = {
      name: langname(p), bild: bild ? await alsDatenUrl(bild) : "", texte, gruppen: gruppen.filter((g) => g[1].length),
      zeilen: [...ort("Geboren", p.geburt_datum, p.geburt_ort), ...ort("Getauft", p.taufe_datum, p.taufe_ort), ...ort("Gestorben", p.tod_datum, p.tod_ort), ...ort("Begraben", p.begraebnis_datum, p.begraebnis_ort), ...(p.beruf ? [`Beruf ${p.beruf}`] : [])]
    };
    if (!daten[id].zeilen.length) daten[id].zeilen.push(lebenszeit(p) || "Keine Lebensdaten");
  }
  const antwort = await fetch(new URL("app.css", import.meta.url));
  if (!antwort.ok) throw new Error("Die Gestaltung konnte nicht geladen werden. Prüfe die Internetverbindung.");
  const css = (await antwort.text()).replace(/@font-face\s*{[^}]*}/g, "");
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${esc(titel || "Stammbaum")}</title>
<style>${css}
body{margin:0}.seite{display:flex;flex-direction:column;height:100dvh;background:var(--bg);color:var(--text)}.kopf{display:flex;align-items:center;gap:8px;padding:10px 18px;border-bottom:1px solid var(--rand)}.kopf h1{flex:1;min-width:0;font-size:1.2rem}.kopf button{min-width:40px}.sb-rolle{flex:1}aside{position:fixed;right:0;top:0;bottom:0;width:min(340px,100%);overflow:auto;padding:20px;background:var(--hoch);border-left:1px solid var(--rand);z-index:20}aside h2{font-size:1.25rem}aside h3{margin:18px 0 4px;font-size:.92rem;color:var(--leise)}aside img{width:110px;border-radius:4px;margin-bottom:12px}aside p>button{padding:2px 0;border:0;background:none;color:var(--akzent);text-decoration:underline;cursor:pointer;text-align:left}aside>button{margin-top:20px;min-height:40px;padding:6px 14px;border:1px solid var(--rand);border-radius:8px;background:none;color:var(--text);cursor:pointer}.text{white-space:pre-wrap;overflow-wrap:anywhere}@media print{.kopf button,aside{display:none!important}.seite{height:auto}.sb-rolle{overflow:visible}}
</style></head><body><div class="seite" data-stil="${esc(stil)}"><div class="kopf"><h1>${esc(titel || "Stammbaum")}</h1><button class="sb-knopf" id="minus" aria-label="Verkleinern">−</button><button class="sb-knopf" id="plus" aria-label="Vergrößern">+</button><button class="sb-knopf" id="passt">Einpassen</button></div>
<div class="sb-rolle"><div class="sb-huelle ist-mittig">${markup}</div></div><aside hidden aria-label="Person"></aside></div>
<script type="application/json" id="daten">${JSON.stringify(daten).replace(/</g, "\\u003c")}</script><script>(${betrachter})()</script></body></html>`;
}
