/* Export der aktuellen Darstellung als PDF oder eigenständige HTML-Datei. Beides entsteht im Browser. */
import { Stammbaum } from "./daten.js";
import { zeichnen } from "./darstellung.js";
import { artikelSeite, familienbuch, klartext, verweise } from "./artikel.js";
import { esc, langname, lebenszeit, paarzeichen } from "./text.js";

/** Kopie des Baums für die Weitergabe; auf Wunsch ohne Daten möglicherweise Lebender. */
export function exportkopie(SQL, baum, { lebendeSchuetzen }) {
  const kopie = new Stammbaum(SQL, baum.bytes());
  if (!lebendeSchuetzen) return kopie;
  const ids = [...kopie.personen.keys()].filter((id) => kopie.moeglicherweiseLebend(id));
  // Texte, die eine lebende Person verlinken oder mit vollem Namen nennen, fallen ganz weg.
  const namen = ids.flatMap((id) => { const p = kopie.personen.get(id); return [p.nachname, p.ehename].filter((n) => n && p.vorname).map((n) => `${p.vorname} ${n}`); });
  const heikel = [...kopie.artikel.values()].filter((a) => verweise(a.text, "Person").some((v) => ids.includes(v)) || namen.some((n) => `${a.titel} ${a.text}`.includes(n))).map((a) => a.id);
  kopie.transaktion(() => {
    for (const id of heikel) kopie.db.run("DELETE FROM artikel WHERE id = ?", [id]);
    for (const id of ids) {
      kopie.db.run("UPDATE person SET vorname = 'Lebende Person', nachname = '', ehename = '', geburt_datum = '', geburt_ort = '', taufe_datum = '', taufe_ort = '', beruf = '', notiz = '' WHERE id = ?", [id]);
      kopie.db.run("UPDATE partnerschaft SET datum = '', ort = '', ende_datum = '', ende_art = '' WHERE person_a = ? OR person_b = ?", [id, id]);
      kopie.db.run("DELETE FROM metadatum WHERE objekt = 'person' AND objekt_id = ?", [id]);
      kopie.db.run("DELETE FROM artikel WHERE person_id = ?", [id]);
      kopie.db.run("DELETE FROM quelle WHERE person_id = ?", [id]);
      kopie.db.run("DELETE FROM frage WHERE person_id = ?", [id]);
      kopie.db.run("DELETE FROM aussage WHERE person_id = ?", [id]);
      kopie.db.run("DELETE FROM protokoll WHERE person_id = ?", [id]);
      kopie.db.run("DELETE FROM ereignis WHERE id IN (SELECT ereignis_id FROM ereignis_person WHERE person_id = ?)", [id]);
      // Auch Gruppenbilder zeigen die Person, deshalb fällt das ganze Medium weg.
      kopie.db.run("DELETE FROM medium WHERE id IN (SELECT medium_id FROM medium_person WHERE person_id = ?)", [id]);
    }
  });
  return kopie;
}

/** Eigene Stammbaum-Datei nur mit den angegebenen Personen. */
export function teilbaumBytes(kopie, ids, mitte) {
  // Artikel bleiben, wenn sie niemanden oder mindestens eine der Personen nennen.
  const fremd = [...kopie.artikel.values()].filter((a) => { const v = verweise(a.text, "Person"); return !a.person_id && v.length && !v.some((x) => ids.has(x)); });
  kopie.transaktion(() => {
    for (const a of fremd) kopie.loeschen("artikel", a.id);
    for (const id of kopie.personen.keys()) if (!ids.has(id)) kopie.loeschen("person", id);
    kopie.ereignisseAufraeumen();
    kopie.db.run("DELETE FROM protokoll WHERE person_id IS NULL");
    kopie.db.run("DELETE FROM info WHERE schluessel = 'lesezeichen'");
    kopie.setInfo("mittelpunkt", ids.has(mitte) ? mitte : [...ids][0]);
    kopie.db.run("DELETE FROM info WHERE schluessel LIKE 'anordnung:%'");
  });
  return kopie.bytes();
}

const alsDatenUrl = (bytes) => new Promise((ok) => { const l = new FileReader(); l.onload = () => ok(l.result); l.readAsDataURL(new Blob([bytes], { type: "image/jpeg" })); });

/** Zeichnet unsichtbar in Originalgröße. Rückgabe: { plan, element, weg }. */
async function buehne(baum, z, stil, inhalt) {
  const bilder = new Map();
  for (const [person, medium] of baum.portraetVon) { const b = baum.mediumBytes(medium, "vorschau"); if (b) bilder.set(person, await alsDatenUrl(b)); }
  const plan = inhalt ? { breite: 760, hoehe: null, html: inhalt, ids: new Set() } : zeichnen(baum, { ...z, export: true, gewaehlt: null, stil }, { portraet: (id) => bilder.get(id) || "" });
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
    const hochgestellt = knoten.parentElement.tagName === "SUP";
    const ueberschrift = Boolean(knoten.parentElement.closest("h1, h2, h3, h4, h5"));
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
    for (const t of zeilen) liste.push({ art: "text", text: t.text, x: t.x, y: t.y + t.h / 2 + fs * 0.35, oben: hochgestellt ? undefined : t.y - 3, ueberschrift, fs, fett, farbe: f, breite: Math.max(Math.min(20, t.b), Math.min(t.b, rechts - t.x)) });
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
      liste.push({ art: "flaeche", x: name === "Right" ? x - staerke : x, y: name === "Bottom" ? y - staerke : y, b: b || staerke, h: h || staerke, farbe: f, deckung: 1 });
    }
    const vorher = liste.length;
    for (const kind of el.childNodes) {
      if (kind.nodeType === Node.TEXT_NODE) textzeilen(kind, s);
      else if (kind.nodeType === Node.ELEMENT_NODE) await gehen(kind);
    }
    // Aufzählungszeichen setzt der Browser ohne eigenes Element, deshalb kommen sie hier dazu.
    const ersterText = el.tagName === "LI" && s.listStyleType !== "none" && liste.slice(vorher).find((b) => b.art === "text");
    if (ersterText) {
      const nummer = el.parentElement.tagName === "OL" ? `${[...el.parentElement.children].indexOf(el) + 1}.` : "•";
      liste.push({ art: "text", text: nummer, x: r.x - (nummer === "•" ? 14 : 20), y: ersterText.y, fs: ersterText.fs, fett: false, farbe: farbe(s.color), breite: 60 });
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

export const pdfLaden = () => Promise.all([skript("pdf-lib.min.js", "PDFLib"), skript("fontkit.umd.min.js", "fontkit")]);

/**
 * Erzeugt ein PDF. Mit `inhalt` (fertiges HTML) oder in der Ahnenliste läuft der Text über A4-Seiten,
 * sonst wird die Darstellung als Plakat, eingepasst oder auf Blätter verteilt.
 */
export async function alsPdf(baum, z, { stil, papier, titel, meta = {}, inhalt = null }) {
  await pdfLaden();
  const { PDFDocument, rgb, degrees } = window.PDFLib;
  const fliesstext = Boolean(inhalt) || z.form === "liste";
  const { plan, element, weg } = await buehne(baum, z, stil, inhalt);
  let liste, grund, textfarbe;
  try {
    liste = await befehle(element);
    grund = farbe(getComputedStyle(element.parentElement).backgroundColor) || { r: 1, g: 1, b: 1 };
    textfarbe = farbe(getComputedStyle(element.parentElement).color);
  } finally { weg(); }

  const [normalDatei, fettDatei] = await Promise.all([holen("DejaVuSansCondensed.ttf"), holen("DejaVuSansCondensed-Bold.ttf")]);
  const c = (f) => rgb(f.r, f.g, f.b);
  const KOPFHOEHE = titel && !inhalt ? 46 : 12;
  const [B, H] = [plan.breite, plan.hoehe + KOPFHOEHE];
  const [bPt, hPt] = [B * PT, H * PT];
  const anlegen = async () => {
    const doc = await PDFDocument.create();
    doc.registerFontkit(window.fontkit);
    doc.setTitle(titel || "Stammbaum");
    doc.setCreator("Datenflix007 Ahnenforschung");
    doc.setLanguage("de-DE");
    if (meta.bearbeitung) doc.setAuthor(meta.bearbeitung);
    if (meta.beschreibung) doc.setSubject(meta.beschreibung);
    const schriften = [await doc.embedFont(normalDatei, { subset: true }), await doc.embedFont(fettDatei, { subset: true })];
    return { doc, schriften };
  };
  const { doc, schriften } = await anlegen();
  const vorrat = schriften.map((s) => new Set(s.getCharacterSet()));
  const bilder = new Map();
  for (const b of liste) if (b.art === "bild") bilder.set(b, await doc.embedJpg(b.bytes));

  /** Zeichnet den Ausschnitt von..bis (in Pixeln der Vorlage) auf eine Seite. */
  const malen = (seite, { links, oben, faktor, von = -Infinity, bis = Infinity }) => {
    const s = PT * faktor;
    const X = (x) => links + x * s;
    const Y = (y) => oben - (y - (Number.isFinite(von) ? von : -KOPFHOEHE)) * s;
    const drin = (y) => y >= von && y < bis;
    const schreiben = (t) => {
      const nr = t.fett ? 1 : 0;
      const text = [...t.text].map((q) => (vorrat[nr].has(q.codePointAt(0)) ? q : "□")).join("");
      let groesse = t.fs * s;
      const soll = t.breite * s;
      const ist = schriften[nr].widthOfTextAtSize(text, groesse);
      // Die PDF-Schrift läuft etwas anders als die Bildschirmschrift; so bleiben Wortabstände stimmig.
      if (ist > soll) groesse *= Math.max(0.55, soll / ist);
      else if (t.text.length > 1 && soll / ist < 1.15) groesse *= soll / ist;
      seite.drawText(text, { x: X(t.x), y: Y(t.y), size: groesse, font: schriften[nr], color: c(t.farbe || textfarbe), rotate: degrees(-(t.w || 0)) });
    };
    if (KOPFHOEHE > 12 && drin(-14)) schreiben({ text: titel, x: 20, y: -14, fs: 20, fett: true, farbe: textfarbe, breite: B - 40 });
    for (const b of liste) {
      if (b.art === "flaeche") {
        const [y1, y2] = [Math.max(b.y, von), Math.min(b.y + b.h, bis)];
        if (y2 > y1) seite.drawRectangle({ x: X(b.x), y: Y(y2), width: b.b * s, height: (y2 - y1) * s, color: c(b.farbe), opacity: b.farbe.a * b.deckung });
      } else if (b.art === "text") { if (b.farbe && drin(b.y)) schreiben(b); }
      else if (b.art === "bild") { if (drin(b.y)) seite.drawImage(bilder.get(b), { x: X(b.x), y: Y(b.y + b.h), width: b.b * s, height: b.h * s }); }
      else if ((b.strich || b.fuellung) && drin(b.y)) {
        seite.drawSvgPath(b.d, {
          x: X(b.x), y: Y(b.y), scale: s,
          ...(b.fuellung ? { color: c(b.fuellung), opacity: b.fuellung.a * b.deckung } : {}),
          ...(b.strich ? { borderColor: c(b.strich), borderWidth: b.staerke, borderOpacity: b.strich.a * b.deckung, ...(b.gestrichelt ? { borderDashArray: b.gestrichelt } : {}) } : {})
        });
      }
    }
  };
  const fuellen = (s) => s.drawRectangle({ x: 0, y: 0, width: s.getWidth(), height: s.getHeight(), color: c(grund) });
  const RAND = 28.35;

  if (fliesstext) {
    const [b, h] = MASSE.a4;
    const faktor = (b - 2 * RAND) / bPt;
    const platz = (h - 2 * RAND - 16) / (PT * faktor);
    // Umbruch nur über einer Textzeile, die weder ein Bild noch einen Listeneintrag zerteilt.
    const sperren = liste.filter((e) => e.art === "bild").map((e) => [e.y, e.y + e.h + 26]);
    const grenzen = [...new Set(liste.filter((e) => e.art === "text" && e.oben !== undefined).map((e) => Math.floor(e.oben)))].filter((y) => !sperren.some(([a, z2]) => y > a && y < z2)).sort((a, z2) => a - z2);
    const bildstarts = sperren.map(([a]) => Math.floor(a) - 1).filter((y) => !sperren.some(([a, z2]) => y > a && y < z2));
    const fett = new Set(liste.filter((e) => e.art === "text" && e.ueberschrift && e.oben !== undefined).map((e) => Math.floor(e.oben)));
    const stellen = [...grenzen, ...bildstarts].sort((a, z2) => a - z2);
    let von = -KOPFHOEHE;
    const seiten = [];
    while (von < plan.hoehe - 1) {
      let bis = plan.hoehe;
      if (von + platz < plan.hoehe) {
        const moeglich = stellen.filter((y) => y > von + platz * 0.3 && y <= von + platz);
        // Keine Überschrift allein am Seitenende: dann vor ihr umbrechen.
        bis = moeglich.pop() ?? von + platz;
        for (let i = 0; i < 4; i++) {
          const kopf = moeglich.filter((y) => y < bis - 2 && y > bis - 95 && fett.has(y))[0];
          if (kopf === undefined) break;
          bis = kopf;
        }
      }
      seiten.push([von, bis]);
      von = bis;
      if (seiten.length > 800) throw new Error("Der Text ist zu lang für ein einzelnes PDF.");
    }
    seiten.forEach(([v, b2], i) => {
      const s = doc.addPage([b, h]);
      fuellen(s);
      malen(s, { links: RAND, oben: h - RAND, faktor, von: v, bis: b2 });
      s.drawText(`Seite ${i + 1} von ${seiten.length}`, { x: RAND + 15, y: RAND - 12, size: 7.5, font: schriften[0], color: c(textfarbe) });
    });
    return { bytes: await doc.save(), seiten: seiten.length };
  }

  if (papier === "plakat") {
    if (Math.max(bPt, hPt) > 14400) throw new Error("Diese Darstellung ist zu groß für eine PDF-Seite (über 5 Meter). Zeige weniger Generationen oder einen Teilbaum.");
    const s = doc.addPage([bPt, hPt]);
    fuellen(s);
    malen(s, { links: 0, oben: hPt, faktor: 1 });
    return { bytes: await doc.save(), seiten: 1 };
  }
  const hochkant = MASSE[papier === "a3" ? "a3" : "a4"];
  const quer = [hochkant[1], hochkant[0]];
  if (papier !== "a4teile") {
    const format = bPt > hPt ? quer : hochkant;
    const f = Math.min((format[0] - 2 * RAND) / bPt, (format[1] - 2 * RAND) / hPt, 1.4);
    const s = doc.addPage(format);
    fuellen(s);
    malen(s, { links: (format[0] - bPt * f) / 2, oben: (format[1] + hPt * f) / 2, faktor: f });
    return { bytes: await doc.save(), seiten: 1 };
  }

  // Auf Blätter verteilen: die fertige Zeichnung wird je Blatt sauber beschnitten eingesetzt.
  const vorlage = doc.addPage([bPt, hPt]);
  fuellen(vorlage);
  malen(vorlage, { links: 0, oben: hPt, faktor: 1 });
  const quelle = await PDFDocument.load(await doc.save());
  const { doc: ziel, schriften: [schrift] } = await anlegen();
  const blaetter = ([b, h]) => [Math.ceil((bPt - 1) / (b - 2 * RAND)), Math.ceil((hPt - 1) / (h - 2 * RAND - 14))];
  const anzahl = (f) => blaetter(f)[0] * blaetter(f)[1];
  const format = anzahl(quer) < anzahl(hochkant) ? quer : hochkant;
  const [spalten, reihen] = blaetter(format);
  if (spalten * reihen > 120) throw new Error(`Das wären ${spalten * reihen} Seiten. Zeige weniger Generationen, einen Teilbaum oder wähle das Plakat.`);
  const [teilB, teilH] = [format[0] - 2 * RAND, format[1] - 2 * RAND - 14];
  for (let r = 0; r < reihen; r++) for (let s = 0; s < spalten; s++) {
    const kasten = { left: s * teilB, right: Math.min(bPt, (s + 1) * teilB), top: hPt - r * teilH, bottom: Math.max(0, hPt - (r + 1) * teilH) };
    const stueck = await ziel.embedPage(quelle.getPage(0), kasten);
    const blatt = ziel.addPage(format);
    fuellen(blatt);
    blatt.drawPage(stueck, { x: RAND, y: format[1] - RAND - (kasten.top - kasten.bottom) });
    blatt.drawText(`Blatt ${r * spalten + s + 1} von ${reihen * spalten}${spalten > 1 ? `: Reihe ${r + 1}, Spalte ${s + 1}` : ""}`, { x: RAND, y: RAND - 12, size: 7.5, font: schrift, color: c(textfarbe) });
  }
  return { bytes: await ziel.save(), seiten: reihen * spalten };
}

/* ---------- Texte: Artikel und Familienbuch ---------- */

const ANZEIGBAR = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

/** Bilder eines Textes verkleinert als Daten-URL, damit die Exportdatei handlich bleibt. */
async function bildvorrat(baum, texte) {
  const vorrat = new Map();
  for (const id of new Set(texte.flatMap((t) => verweise(t, "Bild")))) {
    const m = baum.medien.get(id);
    if (!m || !ANZEIGBAR.includes(m.typ)) continue;
    try {
      const bild = await createImageBitmap(new Blob([baum.mediumBytes(id)], { type: m.typ }));
      const f = Math.min(1, 1600 / Math.max(bild.width, bild.height));
      const flaeche = document.createElement("canvas");
      [flaeche.width, flaeche.height] = [Math.round(bild.width * f), Math.round(bild.height * f)];
      const stift = flaeche.getContext("2d");
      stift.fillStyle = "#fff";
      stift.fillRect(0, 0, flaeche.width, flaeche.height);
      stift.drawImage(bild, 0, 0, flaeche.width, flaeche.height);
      bild.close();
      vorrat.set(id, flaeche.toDataURL("image/jpeg", 0.85));
    } catch { /* unlesbares Bild: die Legende bleibt stehen */ }
  }
  return vorrat;
}

async function portraetvorrat(baum) {
  const vorrat = new Map();
  for (const [person, medium] of baum.portraetVon) { const b = baum.mediumBytes(medium, "vorschau"); if (b) vorrat.set(person, await alsDatenUrl(b)); }
  return vorrat;
}

export async function artikelInhalt(baum, a) {
  const [bilder, portraets] = [await bildvorrat(baum, [a.text]), await portraetvorrat(baum)];
  return artikelSeite(baum, a, { bild: (id) => bilder.get(id) || "", portraet: portraets.get(a.person_id) || "", klickbar: false });
}

export async function buchInhalt(baum, z, { titel, folge }) {
  const [bilder, portraets] = [await bildvorrat(baum, [...baum.artikel.values()].map((a) => a.text)), await portraetvorrat(baum)];
  const liste = zeichnen(baum, { ...z, teil: null, zu: new Set(), form: "liste", tiefe: 99, export: true, gewaehlt: null }, { portraet: () => "" }).html;
  return familienbuch(baum, { titel, meta: baum.stammdaten(), folge, liste, bild: (id) => bilder.get(id) || "", portraet: (id) => portraets.get(id) || "" });
}

async function gestaltung() {
  const antwort = await fetch(new URL("app.css", import.meta.url));
  if (!antwort.ok) throw new Error("Die Gestaltung konnte nicht geladen werden. Prüfe die Internetverbindung.");
  return (await antwort.text()).replace(/@font-face\s*{[^}]*}/g, "");
}

const kopfdaten = (titel, meta, csp) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${csp}"><title>${esc(titel || "Stammbaum")}</title>${meta.bearbeitung ? `<meta name="author" content="${esc(meta.bearbeitung)}">` : ""}${meta.beschreibung ? `<meta name="description" content="${esc(meta.beschreibung)}">` : ""}${meta.rechte ? `<meta name="copyright" content="${esc(meta.rechte)}">` : ""}`;

/** Eigenständige Leseseite für einen Artikel oder das Familienbuch. */
export async function textAlsHtml({ inhalt, titel, meta, stil }) {
  return `<!doctype html>
<html lang="de"><head>${kopfdaten(titel, meta, "default-src 'none'; img-src data:; style-src 'unsafe-inline'")}
<style>${await gestaltung()}
.seite{min-height:100dvh;padding:40px 20px 80px;background:var(--bg);color:var(--text)}.seite>*{max-width:760px;margin:0 auto}@media print{.seite{padding:0}figure,.sb-ahne{break-inside:avoid}h2,h3,h4{break-after:avoid}}
</style></head><body><main class="seite" data-stil="${esc(stil)}">${inhalt}</main></body></html>`;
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
      for (const a of baum.artikel.values()) if (a.person_id === id && a.text.trim()) texte.push([a.titel || a.art, klartext(baum, a.text)]);
      if (p.notiz) texte.push(["Notizen", p.notiz]);
      const quellen = baum.q("SELECT titel, fundstelle, url FROM quelle WHERE person_id = ?", [id]).map((q) => [q.titel, q.fundstelle, q.url].filter(Boolean).join(", ")).filter(Boolean);
      if (quellen.length) texte.push(["Quellen", quellen.join("\n")]);
    }
    const bild = baum.portraetVon.has(id) ? baum.mediumBytes(baum.portraetVon.get(id), "vorschau") : null;
    daten[id] = {
      name: langname(p), bild: bild ? await alsDatenUrl(bild) : "", texte, gruppen: gruppen.filter((g) => g[1].length),
      zeilen: [...ort("Geboren", p.geburt_datum, p.geburt_ort), ...ort("Getauft", p.taufe_datum, p.taufe_ort), ...ort("Gestorben", p.tod_datum, p.tod_ort), ...ort("Begraben", p.begraebnis_datum, p.begraebnis_ort), ...(p.beruf ? [`Beruf ${p.beruf}`] : []), ...baum.metadaten("person", id).map((m) => `${m.feld}: ${m.wert}`)]
    };
    if (!daten[id].zeilen.length) daten[id].zeilen.push(lebenszeit(p) || "Keine Lebensdaten");
  }
  const css = await gestaltung();
  return `<!doctype html>
<html lang="de"><head>${kopfdaten(titel, baum.stammdaten(), "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'")}
<style>${css}
body{margin:0}.seite{display:flex;flex-direction:column;height:100dvh;background:var(--bg);color:var(--text)}.kopf{display:flex;align-items:center;gap:8px;padding:10px 18px;border-bottom:1px solid var(--rand)}.kopf h1{flex:1;min-width:0;font-size:1.2rem}.kopf button{min-width:40px}.sb-rolle{flex:1}aside{position:fixed;right:0;top:0;bottom:0;width:min(340px,100%);overflow:auto;padding:20px;background:var(--hoch);border-left:1px solid var(--rand);z-index:20}aside h2{font-size:1.25rem}aside h3{margin:18px 0 4px;font-size:.92rem;color:var(--leise)}aside img{width:110px;border-radius:4px;margin-bottom:12px}aside p>button{padding:2px 0;border:0;background:none;color:var(--akzent);text-decoration:underline;cursor:pointer;text-align:left}aside>button{margin-top:20px;min-height:40px;padding:6px 14px;border:1px solid var(--rand);border-radius:8px;background:none;color:var(--text);cursor:pointer}.text{white-space:pre-wrap;overflow-wrap:anywhere}@media print{.kopf button,aside{display:none!important}.seite{height:auto}.sb-rolle{overflow:visible}}
</style></head><body><div class="seite" data-stil="${esc(stil)}"><div class="kopf"><h1>${esc(titel || "Stammbaum")}</h1><button class="sb-knopf" id="minus" aria-label="Verkleinern">−</button><button class="sb-knopf" id="plus" aria-label="Vergrößern">+</button><button class="sb-knopf" id="passt">Einpassen</button></div>
<div class="sb-rolle"><div class="sb-huelle ist-mittig">${markup}</div></div><aside hidden aria-label="Person"></aside></div>
<script type="application/json" id="daten">${JSON.stringify(daten).replace(/</g, "\\u003c")}</script><script>(${betrachter})()</script></body></html>`;
}
