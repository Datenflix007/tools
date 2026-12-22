/* Statistik über den Stammbaum und zusammengesetzte Abfragen. Alles rechnet im Browser. */
import { zeitraum } from "./daten.js";
import { vorfahrenAbstand } from "./fragen.js";
import { klang } from "./klug.js";

const genau = (s) => s && s[0] === s[1];
const geburt = (p) => zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
const tod = (p) => zeitraum(p.tod_datum) ?? zeitraum(p.begraebnis_datum);
const mittel = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
const ortKern = (o) => o.split(/[,(]/)[0].trim();
const tagMonat = (t) => { const m = String(t).match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };

function haeufig(werte, anzahl = 8) {
  const n = new Map();
  for (const w of werte) if (w) n.set(w, (n.get(w) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de")).slice(0, anzahl);
}

export function statistik(baum, mitte) {
  const personen = [...baum.personen.values()];
  // Plätze in der Ahnentafel zählen mehrfach, wenn dieselbe Person mehrere Plätze füllt.
  const generationen = [];
  let ebene = mitte ? [mitte] : [];
  let plaetze = 0;
  for (let g = 0; ebene.length && g < 12; g++) {
    generationen.push({ g, bekannt: ebene.length, moeglich: 2 ** g });
    if (g) plaetze += ebene.length;
    ebene = ebene.flatMap((id) => baum.elternplaetze(id).filter(Boolean));
  }
  const abstand = vorfahrenAbstand(baum, mitte);
  const ahnen = [...abstand.keys()].filter((id) => id !== mitte);
  const teil = (pruefen) => ({ hat: ahnen.filter((id) => pruefen(baum.personen.get(id), id)).length, von: ahnen.length });
  const guete = [
    ["Geburt oder Taufe auf den Tag genau", teil((p) => Boolean(tagMonat(p.geburt_datum) || tagMonat(p.taufe_datum)))],
    ["Geburtsort bekannt", teil((p) => Boolean(p.geburt_ort || p.taufe_ort))],
    ["Todesjahr bekannt oder noch lebend", teil((p, id) => Boolean(tod(p)) || baum.moeglicherweiseLebend(id))],
    ["Mit mindestens einer Quelle", teil((p, id) => baum.quellenzahl.has(id))],
    ["Mit Bild oder Dokument", teil((p, id) => baum.medienVon.has(id))],
    ["Mit Biographie", teil((p, id) => [...baum.artikel.values()].some((a) => a.person_id === id))]
  ];
  const alter = personen.map((p) => { const [g, t] = [geburt(p), tod(p)]; return genau(g) && genau(t) && t[0] >= g[0] ? { id: p.id, jahr: g[0], alter: t[0] - g[0] } : null; }).filter(Boolean);
  const abschnitte = new Map();
  for (const a of alter) { const k = Math.floor(a.jahr / 25) * 25; abschnitte.set(k, [...(abschnitte.get(k) || []), a.alter]); }
  const heirat = { m: [], w: [] };
  const kinderJePaar = [];
  for (const p of personen) {
    for (const e of baum.partnerVon.get(p.id) || []) {
      const [g, h] = [geburt(p), zeitraum(e.datum)];
      if (e.art === "Ehe" && genau(g) && genau(h) && heirat[p.geschlecht] && h[0] - g[0] > 12) heirat[p.geschlecht].push(h[0] - g[0]);
      if (e.art === "Ehe" && e.partner === e.person_b) kinderJePaar.push(baum.familien(p.id).find((f) => f.ehe?.id === e.id)?.kinder.length || 0);
    }
  }
  const monate = Array(12).fill(0);
  for (const p of personen) { const t = tagMonat(p.geburt_datum); if (t && t[1] >= 1 && t[1] <= 12) monate[t[1] - 1]++; }
  const rekorde = [...alter].sort((a, b) => b.alter - a.alter);
  return {
    generationen, guete, monate,
    lebensdauer: [...abschnitte].sort((a, b) => a[0] - b[0]).map(([von, l]) => ({ von, mittel: mittel(l), anzahl: l.length })),
    nachnamen: haeufig(personen.map((p) => p.nachname)), orte: haeufig(personen.flatMap((p) => [...new Set([p.geburt_ort, p.taufe_ort, p.tod_ort, p.begraebnis_ort].filter(Boolean).map(ortKern))])), berufe: haeufig(personen.map((p) => p.beruf)),
    heiratsalter: { m: mittel(heirat.m), w: mittel(heirat.w), anzahl: heirat.m.length + heirat.w.length }, kinder: { mittel: mittel(kinderJePaar), paare: kinderJePaar.length },
    aelteste: rekorde[0] || null, schwund: { plaetze, verschieden: ahnen.length }, frueheste: [...abstand.keys()].map((id) => [id, baum.geburtsjahr(id)]).filter(([, j]) => j).sort((a, b) => a[1] - b[1])[0] || null
  };
}

/** Geburts-, Heirats- und Todestage in den nächsten Tagen. */
export function jahrestage(baum, tage = 14, heute = new Date()) {
  const start = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
  const liste = [];
  const pruefen = (datum, text, person) => {
    const t = tagMonat(datum);
    if (!t) return;
    let d = new Date(start.getFullYear(), t[1] - 1, t[0]);
    if (d < start) d = new Date(start.getFullYear() + 1, t[1] - 1, t[0]);
    const in_ = Math.round((d - start) / 864e5);
    if (in_ <= tage) liste.push({ in: in_, tag: `${t[0]}.${t[1]}.`, jahre: d.getFullYear() - t[2], text, person });
  };
  for (const p of baum.personen.values()) {
    pruefen(p.geburt_datum, "Geburtstag", p.id);
    pruefen(p.tod_datum, "Todestag", p.id);
    for (const e of baum.partnerVon.get(p.id) || []) if (e.art === "Ehe" && e.person_a === p.id) pruefen(e.datum, "Hochzeitstag", p.id);
  }
  return liste.sort((a, b) => a.in - b.in).slice(0, 12);
}

/* ---------- Abfragen ---------- */

const TEXT = { enthaelt: "enthält", ist: "ist genau", beginnt: "beginnt mit", klingt: "klingt wie", nicht: "enthält nicht", leer: "ist leer", gefuellt: "ist ausgefüllt" };
const ZAHL = { gleich: "=", min: "mindestens", max: "höchstens", leer: "unbekannt" };
const JANEIN = { ja: "ja", nein: "nein" };

const alleOrte = (baum, p) => [p.geburt_ort, p.taufe_ort, p.tod_ort, p.begraebnis_ort, ...(baum.partnerVon.get(p.id) || []).map((e) => e.ort), ...(baum.ereignisseVon.get(p.id) || []).map((e) => e.ereignis.ort)].filter(Boolean).join(" | ");
export const ABFRAGEFELDER = {
  vorname: ["Vorname", "text", (b, p) => p.vorname],
  nachname: ["Geburts- oder Ehename", "text", (b, p) => [p.nachname, p.ehename].filter(Boolean).join(" | ")],
  ort: ["Irgendein Ort", "text", alleOrte],
  geburtsort: ["Geburtsort", "text", (b, p) => p.geburt_ort || p.taufe_ort],
  todesort: ["Sterbeort", "text", (b, p) => p.tod_ort || p.begraebnis_ort],
  beruf: ["Beruf", "text", (b, p) => p.beruf],
  notiz: ["Notiz oder Biographie", "text", (b, p) => [p.notiz, ...[...b.artikel.values()].filter((a) => a.person_id === p.id).map((a) => a.text)].filter(Boolean).join(" ")],
  angabe: ["Metadaten", "text", (b, p) => b.metadaten("person", p.id).map((m) => `${m.feld} ${m.wert}`).join(" | ")],
  ereignis: ["Ereignis oder Rolle", "text", (b, p) => (b.ereignisseVon.get(p.id) || []).map((e) => `${e.rolle} ${e.ereignis.art} ${e.ereignis.beschreibung}`).join(" | ")],
  geburtsjahr: ["Geburtsjahr", "zahl", (b, p) => b.geburtsjahr(p.id)],
  todesjahr: ["Todesjahr", "zahl", (b, p) => b.todesjahr(p.id)],
  alter: ["Erreichtes Alter", "zahl", (b, p) => { const [g, t] = [geburt(p), tod(p)]; return genau(g) && genau(t) ? t[0] - g[0] : null; }],
  kinder: ["Zahl der Kinder", "zahl", (b, p) => (b.kinderVon.get(p.id) || []).length],
  ehen: ["Zahl der Ehen", "zahl", (b, p) => (b.partnerVon.get(p.id) || []).filter((e) => e.art === "Ehe").length],
  quellen: ["Zahl der Quellen", "zahl", (b, p) => b.quellenzahl.get(p.id) || 0],
  weiblich: ["Weiblich", "janein", (b, p) => p.geschlecht === "w"],
  maennlich: ["Männlich", "janein", (b, p) => p.geschlecht === "m"],
  vorfahre: ["Vorfahre der Ausgangsperson", "janein", (b, p, k) => k.ahnen.has(p.id)],
  nachfahre: ["Nachfahre der Ausgangsperson", "janein", (b, p, k) => b.istVorfahre(k.mitte, p.id) && p.id !== k.mitte],
  lebend: ["Möglicherweise lebend", "janein", (b, p) => b.moeglicherweiseLebend(p.id)],
  eltern: ["Beide Eltern bekannt", "janein", (b, p) => (b.elternVon.get(p.id) || []).length > 1],
  bild: ["Hat Bild oder Dokument", "janein", (b, p) => b.medienVon.has(p.id)],
  widerspruch: ["Widerspruch in den Daten", "janein", (b, p) => b.auffaelligkeiten(p.id).length > 0],
  frage: ["Hat offene Frage", "janein", (b, p, k) => k.fragen.has(p.id)]
};
export const VERGLEICHE = { text: TEXT, zahl: ZAHL, janein: JANEIN };

/** Prüft alle Personen gegen eine Abfrage { alle: true|false, regeln: [{ feld, vergleich, wert }] }. */
export function abfragen(baum, mitte, { alle, regeln }) {
  const gueltig = regeln.filter((r) => ABFRAGEFELDER[r.feld]);
  if (!gueltig.length) return [];
  const kontext = { mitte, ahnen: vorfahrenAbstand(baum, mitte), fragen: new Set(baum.q("SELECT DISTINCT person_id FROM frage WHERE erledigt = 0").map((f) => f.person_id)) };
  kontext.ahnen.delete(mitte);
  const pruefen = (p, r) => {
    const [, sorte, lesen] = ABFRAGEFELDER[r.feld];
    const w = lesen(baum, p, kontext);
    if (sorte === "janein") return w === (r.vergleich !== "nein");
    if (sorte === "zahl") {
      if (r.vergleich === "leer") return w === null;
      const z = Number(r.wert);
      if (w === null || r.wert === "" || Number.isNaN(z)) return false;
      return r.vergleich === "min" ? w >= z : r.vergleich === "max" ? w <= z : w === z;
    }
    const [text, suche] = [String(w || "").toLowerCase(), String(r.wert || "").trim().toLowerCase()];
    switch (r.vergleich) {
      case "leer": return !text;
      case "gefuellt": return Boolean(text);
      case "ist": return text.split(" | ").includes(suche);
      case "beginnt": return Boolean(suche) && text.split(" | ").some((t) => t.startsWith(suche));
      case "klingt": { const k = klang(suche); return Boolean(k) && text.split(/[^\p{L}]+/u).some((t) => t && klang(t) === k); }
      case "nicht": return !suche || !text.includes(suche);
      default: return Boolean(suche) && text.includes(suche);
    }
  };
  return [...baum.personen.values()].filter((p) => (alle ? gueltig.every((r) => pruefen(p, r)) : gueltig.some((r) => pruefen(p, r)))).map((p) => p.id);
}

export const SQL_BEISPIELE = {
  "Kinder je Elternteil": "SELECT p.vorname, p.nachname, COUNT(*) AS kinder\nFROM elternschaft e JOIN person p ON p.id = e.elternteil_id\nGROUP BY p.id ORDER BY kinder DESC",
  "Alle Vorfahren rekursiv": "WITH RECURSIVE ahn(id, generation) AS (\n  SELECT CAST(wert AS INTEGER), 0 FROM info WHERE schluessel = 'mittelpunkt'\n  UNION\n  SELECT e.elternteil_id, a.generation + 1\n  FROM elternschaft e JOIN ahn a ON e.kind_id = a.id\n)\nSELECT generation, p.id, vorname, nachname, geburt_datum\nFROM ahn a JOIN person p ON p.id = a.id\nORDER BY generation, nachname",
  "Paten und Zeugen": "SELECT e.art, e.datum, b.rolle, p.vorname, p.nachname\nFROM ereignis_person b\nJOIN ereignis e ON e.id = b.ereignis_id\nJOIN person p ON p.id = b.person_id\nWHERE b.rolle <> 'Hauptperson' ORDER BY e.datum",
  "Personen ohne Quelle": "SELECT id, vorname, nachname FROM person\nWHERE id NOT IN (SELECT person_id FROM quelle)\nORDER BY nachname, vorname"
};

/** Führt genau eine lesende Anweisung aus. Schreiben ist währenddessen abgeschaltet. */
export function sqlLesen(baum, sql, hoechstens = 1000) {
  const rein = sql.replace(/--[^\n]*/g, "").trim();
  if (!/^(select|with|explain|pragma\s+table_info)\b/i.test(rein)) throw new Error("Hier sind nur lesende Abfragen möglich, also SELECT oder WITH.");
  baum.db.run("PRAGMA query_only = ON");
  let abfrage;
  try {
    abfrage = baum.db.prepare(sql);
    const zeilen = [];
    let mehr = false;
    while (abfrage.step()) { if (zeilen.length >= hoechstens) { mehr = true; break; } zeilen.push(abfrage.get().map((w) => (w instanceof Uint8Array ? `[${w.length} Bytes]` : w))); }
    return { spalten: abfrage.getColumnNames(), zeilen, mehr };
  } finally {
    abfrage?.free();
    baum.db.run("PRAGMA query_only = OFF");
  }
}

/** CSV für Tabellenprogramme: Semikolon, und Zellen, die wie Formeln beginnen, werden entschärft. */
export function alsCsv(spalten, zeilen) {
  const zelle = (w) => { let t = w === null || w === undefined ? "" : String(w); if (/^[=+@\t\r]|^-(?!\d)/.test(t)) t = `'${t}`; return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  return `\uFEFF${[spalten, ...zeilen].map((z) => z.map(zelle).join(";")).join("\r\n")}\r\n`;
}
