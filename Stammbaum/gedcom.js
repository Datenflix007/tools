/* GEDCOM 5.5.1 lesen und schreiben, damit der Stammbaum mit anderer Software austauschbar bleibt. */

import { klartext } from "./artikel.js";

const MONATE = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONATSNAMEN = ["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"];
const zwei = (n) => String(n).padStart(2, "0");

/** GEDCOM-Kennzeichen, die hier als Metadaten stehen. */
const MERKMALE = { RELI: "Konfession", EDUC: "Ausbildung", TITL: "Titel", NATI: "Nationalität", RESI: "Wohnort", EMIG: "Auswanderung", IMMI: "Einwanderung", CONF: "Konfirmation", GRAD: "Abschluss", RETI: "Ruhestand", WILL: "Testament", CENS: "Volkszählung", DSCR: "Beschreibung", PROP: "Besitz", CAST: "Stand", _MILT: "Militärdienst", _MILI: "Militärdienst" };

/* ---------- Datumsangaben ---------- */

function einzelnNachGedcom(text) {
  const t = text.trim();
  let m;
  if (/^\d{3,4}$/.test(t)) return t;
  if ((m = t.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{3,4})$/)) && m[2] >= 1 && m[2] <= 12) return `${Number(m[1])} ${MONATE[m[2] - 1]} ${m[3]}`;
  if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)) && m[2] >= 1 && m[2] <= 12) return `${Number(m[3])} ${MONATE[m[2] - 1]} ${m[1]}`;
  if ((m = t.match(/^(\d{1,2})[./](\d{4})$/)) && m[1] >= 1 && m[1] <= 12) return `${MONATE[m[1] - 1]} ${m[2]}`;
  if ((m = t.match(/^(?:(\d{1,2})\.\s*)?([a-zä]+)\.?\s+(\d{3,4})$/i))) {
    const monat = MONATSNAMEN.findIndex((n) => m[2].length >= 3 && n.startsWith(m[2].toLowerCase()));
    if (monat >= 0) return `${m[1] ? `${Number(m[1])} ` : ""}${MONATE[monat]} ${m[3]}`;
  }
  return null;
}

export function datumNachGedcom(text) {
  let t = String(text || "").trim();
  if (!t) return "";
  const original = t;
  const julianisch = /\(julianisch\)$/i.test(t);
  if (julianisch) t = t.replace(/\s*\(julianisch\)$/i, "");
  const kalender = julianisch ? "@#DJULIAN@ " : "";
  let m;
  if ((m = t.match(/^zwischen\s+(.+?)\s+und\s+(.+)$/i))) {
    const [a, b] = [einzelnNachGedcom(m[1]), einzelnNachGedcom(m[2])];
    if (a && b) return `BET ${kalender}${a} AND ${kalender}${b}`;
  }
  if ((m = t.match(/^von\s+(.+?)\s+bis\s+(.+)$/i))) {
    const [a, b] = [einzelnNachGedcom(m[1]), einzelnNachGedcom(m[2])];
    if (a && b) return `FROM ${kalender}${a} TO ${kalender}${b}`;
  }
  for (const [muster, kuerzel] of [[/^(?:um|ca\.?|circa|etwa|ungefähr)\s+/i, "ABT "], [/^vor\s+/i, "BEF "], [/^nach\s+/i, "AFT "], [/^(?:errechnet)\s+/i, "CAL "], [/^(?:geschätzt)\s+/i, "EST "], [/^/, ""]]) {
    if (!muster.test(t)) continue;
    const datum = einzelnNachGedcom(t.replace(muster, ""));
    return datum ? `${kuerzel}${kalender}${datum}` : `(${original})`;
  }
  return `(${original})`;
}

function einzelnVonGedcom(text) {
  const t = text.trim();
  const m = t.match(/^(?:(\d{1,2})\s+)?(?:([A-Z]{3})\s+)?(\d{3,4}(?:\/\d{2})?)$/i);
  if (!m) return t;
  if (!m[2]) return m[1] ? t : m[3];
  const monat = MONATE.indexOf(m[2].toUpperCase()) + 1;
  if (!monat) return t;
  return m[1] ? `${zwei(m[1])}.${zwei(monat)}.${m[3]}` : `${zwei(monat)}.${m[3]}`;
}

export function datumVonGedcom(text) {
  let t = String(text || "").trim();
  const julianisch = /@#DJULIAN@/i.test(t);
  t = t.replace(/@#DJULIAN@\s*|@#DGREGORIAN@\s*/gi, "").trim();
  const ende = julianisch ? " (julianisch)" : "";
  let m;
  if ((m = t.match(/^\((.*)\)$/))) return m[1];
  if ((m = t.match(/^BET\s+(.+?)\s+AND\s+(.+)$/i))) return `zwischen ${einzelnVonGedcom(m[1])} und ${einzelnVonGedcom(m[2])}${ende}`;
  if ((m = t.match(/^FROM\s+(.+?)\s+TO\s+(.+)$/i))) return `von ${einzelnVonGedcom(m[1])} bis ${einzelnVonGedcom(m[2])}${ende}`;
  if ((m = t.match(/^(ABT|BEF|AFT|CAL|EST)\.?\s+(.+)$/i))) {
    const wort = { ABT: "um", BEF: "vor", AFT: "nach", CAL: "errechnet", EST: "geschätzt" }[m[1].toUpperCase()];
    return `${wort} ${einzelnVonGedcom(m[2])}${ende}`;
  }
  return einzelnVonGedcom(t) + ende;
}

/* ---------- Lesen ---------- */

export function gedcomText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function zerlegen(text) {
  const wurzel = { tag: "", wert: "", kinder: [] };
  const stapel = [wurzel];
  for (const zeile of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const m = zeile.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?: (.*))?$/);
    if (!m) {
      // Manche Programme umbrechen lange Notizen ohne CONT.
      const letzter = stapel[stapel.length - 1];
      if (zeile.trim() && letzter !== wurzel) letzter.wert += `\n${zeile.trim()}`;
      continue;
    }
    const ebene = Number(m[1]);
    const knoten = { xref: m[2] || "", tag: m[3].toUpperCase(), wert: m[4] || "", kinder: [] };
    stapel.length = Math.min(stapel.length, ebene + 1);
    const eltern = stapel[stapel.length - 1];
    if (knoten.tag === "CONT") { eltern.wert += `\n${knoten.wert}`; continue; }
    if (knoten.tag === "CONC") { eltern.wert += knoten.wert; continue; }
    eltern.kinder.push(knoten);
    stapel.push(knoten);
  }
  return wurzel.kinder;
}

const kind = (knoten, tag) => knoten?.kinder.find((k) => k.tag === tag);
const alle = (knoten, tag) => knoten.kinder.filter((k) => k.tag === tag);
const wert = (knoten, tag) => (kind(knoten, tag)?.wert || "").replaceAll("@@", "@").trim();

/** Übernimmt eine GEDCOM-Datei in einen leeren Stammbaum und meldet, was nicht übernommen wurde. */
export function gedcomEinlesen(baum, text) {
  const saetze = zerlegen(text);
  if (saetze[0]?.tag !== "HEAD") throw new Error("Das ist keine gültige GEDCOM-Datei (der Dateikopf fehlt).");
  const nachXref = new Map(saetze.filter((s) => s.xref).map((s) => [s.xref, s]));
  const ausgelassen = new Map();
  const auslassen = (tag) => ausgelassen.set(tag, (ausgelassen.get(tag) || 0) + 1);
  const ids = new Map();
  const ereignisse = { BIRT: ["geburt", "Geburt"], CHR: ["taufe", "Taufe"], BAPM: ["taufe", "Taufe"], DEAT: ["tod", "Tod"], BURI: ["begraebnis", "Begräbnis"] };
  const bekannt = new Set(["NAME", "SEX", "OCCU", "NOTE", "SOUR", "FAMS", "FAMC", "CHAN", "RIN", "REFN", "_UID", "UID", "_MARNM", "FACT", "EVEN", "ASSO", ...Object.keys(MERKMALE), ...Object.keys(ereignisse)]);

  baum.transaktion(() => {
    const quellen = (knoten, person, bezug) => {
      for (const q of alle(knoten, "SOUR")) {
        const satz = nachXref.get(q.wert.trim());
        baum.einfuegen("quelle", {
          person_id: person, bezug,
          titel: satz ? wert(satz, "TITL") || wert(satz, "ABBR") || "Quelle ohne Titel" : q.wert.trim() || "Quelle ohne Titel",
          fundstelle: wert(q, "PAGE"),
          url: wert(q, "WWW") || (satz ? wert(satz, "WWW") : ""),
          wortlaut: wert(kind(q, "DATA") || { kinder: [] }, "TEXT") || wert(q, "TEXT")
        });
      }
    };

    for (const satz of saetze.filter((s) => s.tag === "INDI")) {
      const name = kind(satz, "NAME");
      const teile = (name?.wert || "").match(/^([^/]*)(?:\/([^/]*)\/?)?(.*)$/) || [];
      const p = {
        vorname: (name && wert(name, "GIVN")) || (teile[1] || "").trim(),
        nachname: (name && wert(name, "SURN")) || (teile[2] || "").trim(),
        ehename: (name && wert(name, "_MARNM")) || wert(satz, "_MARNM"),
        geschlecht: { M: "m", F: "w", X: "d" }[wert(satz, "SEX").toUpperCase()] || "",
        beruf: alle(satz, "OCCU").map((o) => o.wert.trim()).filter(Boolean).join(", "),
        notiz: alle(satz, "NOTE").map((n) => (nachXref.get(n.wert.trim())?.wert ?? n.wert).replaceAll("@@", "@").trim()).filter(Boolean).join("\n\n")
      };
      for (const [tag, [feld]] of Object.entries(ereignisse)) {
        const e = kind(satz, tag);
        if (!e) continue;
        p[`${feld}_datum`] ||= datumVonGedcom(wert(e, "DATE"));
        p[`${feld}_ort`] ||= wert(e, "PLAC");
        if (tag === "DEAT" || tag === "BURI") p.verstorben = 1;
      }
      const id = baum.einfuegen("person", p);
      ids.set(satz.xref, id);
      quellen(satz, id, "");
      if (name) quellen(name, id, "Name");
      for (const [tag, [, bezug]] of Object.entries(ereignisse)) for (const e of alle(satz, tag)) quellen(e, id, bezug);
      for (const k of satz.kinder) {
        const feld = MERKMALE[k.tag] || (k.tag === "FACT" || k.tag === "EVEN" ? wert(k, "TYPE") || "Merkmal" : "");
        const inhalt = [k.wert === "Y" ? "" : k.wert.replaceAll("@@", "@").trim(), datumVonGedcom(wert(k, "DATE")), wert(k, "PLAC")].filter(Boolean).join(", ");
        // Mit Datum oder Ort ist es ein Ereignis im Leben, sonst ein dauerhaftes Merkmal.
        if (feld && (wert(k, "DATE") || wert(k, "PLAC"))) {
          const e = baum.einfuegen("ereignis", { art: feld, datum: datumVonGedcom(wert(k, "DATE")), ort: wert(k, "PLAC"), beschreibung: k.wert === "Y" ? "" : k.wert.replaceAll("@@", "@").trim() });
          baum.beteiligen(e, id);
        } else if (feld && inhalt) baum.einfuegen("metadatum", { objekt: "person", objekt_id: id, feld, wert: inhalt });
      }
      satz.kinder.filter((k) => !bekannt.has(k.tag)).forEach((k) => auslassen(k.tag));
    }

    // Paten, Zeugen und andere Bezugspersonen
    for (const satz of saetze.filter((s) => s.tag === "INDI")) for (const a of alle(satz, "ASSO")) {
      const andere = ids.get(a.wert.trim());
      if (!andere || andere === ids.get(satz.xref)) continue;
      const e = baum.einfuegen("ereignis", { art: "Verbindung" });
      baum.beteiligen(e, ids.get(satz.xref));
      baum.beteiligen(e, andere, wert(a, "RELA") || "Beteiligt");
    }

    for (const fam of saetze.filter((s) => s.tag === "FAM")) {
      const eltern = [...alle(fam, "HUSB"), ...alle(fam, "WIFE")].map((e) => ids.get(e.wert.trim())).filter(Boolean);
      if (eltern.length === 2 && eltern[0] !== eltern[1]) {
        const heiraten = alle(fam, "MARR");
        const enden = [
          ...alle(fam, "DIV").map((e) => [e, "geschieden"]), ...alle(fam, "ANUL").map((e) => [e, "annulliert"]),
          ...alle(fam, "EVEN").filter((e) => /^(separation|trennung)$/i.test(wert(e, "TYPE"))).map((e) => [e, "getrennt"])
        ];
        for (let i = 0; i < Math.max(1, heiraten.length); i++) {
          const heirat = heiraten[i];
          const [ende, ende_art] = enden[i] || [];
          baum.einfuegen("partnerschaft", {
            person_a: eltern[0], person_b: eltern[1], art: heirat ? "Ehe" : "Partnerschaft",
            datum: heirat ? datumVonGedcom(wert(heirat, "DATE")) : "", ort: heirat ? wert(heirat, "PLAC") : "",
            ende_datum: ende ? datumVonGedcom(wert(ende, "DATE")) : "", ende_art: ende_art || ""
          });
          if (heirat) quellen(heirat, eltern[0], "Heirat");
        }
      }
      for (const c of alle(fam, "CHIL")) {
        const kindId = ids.get(c.wert.trim());
        if (!kindId) continue;
        const verweis = alle(nachXref.get(c.wert.trim()), "FAMC").find((f) => f.wert.trim() === fam.xref);
        const art = { adopted: "adoptiert", foster: "Pflegekind" }[verweis ? wert(verweis, "PEDI").toLowerCase() : ""] || "leiblich";
        for (const e of eltern) if (e !== kindId) baum.db.run("INSERT OR IGNORE INTO elternschaft VALUES (?, ?, ?)", [kindId, e, art]);
      }
    }
  });
  if (!ids.size) throw new Error("In der GEDCOM-Datei stehen keine Personen.");
  // Koordinaten, die manche Programme zu Orten mitschreiben
  const lagen = new Map();
  const suchen = (knoten) => { for (const k of knoten) { const m = k.tag === "PLAC" && kind(k, "MAP"); if (m) lagen.set(k.wert.replaceAll("@@", "@").trim(), [wert(m, "LATI"), wert(m, "LONG")]); suchen(k.kinder); } };
  suchen(saetze);
  const grad = (t) => { const n = Number(t.replace(/^[NSEW]\s*/i, "")); return t && !Number.isNaN(n) ? (/^[SW]/i.test(t) ? -n : n) : null; };
  baum.transaktion(() => { for (const [name, [b, l]] of lagen) if (name && grad(b) !== null && grad(l) !== null) baum.db.run("INSERT OR IGNORE INTO ort (name, breite, laenge) VALUES (?, ?, ?)", [name, grad(b), grad(l)]); });
  return { personen: ids.size, ausgelassen: [...ausgelassen].sort((a, b) => b[1] - a[1]), ansel: /^1 CHAR ANSEL/m.test(text) };
}

/* ---------- Schreiben ---------- */

export function gedcomSchreiben(baum, { lebendeSchuetzen = false } = {}) {
  const zeilen = [];
  const schreiben = (ebene, tag, inhalt = "") => {
    const teile = String(inhalt).replace(/\r\n?/g, "\n").replace(/@(?!#D)/g, "@@").split("\n");
    teile.forEach((teil, i) => {
      // 255 Byte je Zeile sind erlaubt; 80 Zeichen bleiben auch mit Umlauten sicher darunter.
      const stuecke = teil.match(/.{1,80}/gsu) || [""];
      // Ein Stück darf nicht mit Leerzeichen enden, sonst verlieren manche Leser es.
      for (let s = 0; s < stuecke.length - 1; s++) {
        const m = stuecke[s].match(/^(.*\S)(\S\s*)$/su) || stuecke[s].match(/^(.*\S)(\s+)$/su);
        if (/\s$/.test(stuecke[s]) && m) { stuecke[s] = m[1]; stuecke[s + 1] = m[2] + stuecke[s + 1]; }
      }
      stuecke.forEach((stueck, j) => {
        const kopf = i === 0 && j === 0 ? `${ebene} ${tag}` : `${ebene + 1} ${j === 0 ? "CONT" : "CONC"}`;
        zeilen.push(stueck ? `${kopf} ${stueck}` : kopf);
      });
    });
  };
  const platz = (name) => {
    schreiben(2, "PLAC", name);
    const o = baum.orte.get(name);
    if (!o || o.breite === null) return;
    schreiben(3, "MAP");
    schreiben(4, "LATI", `${o.breite < 0 ? "S" : "N"}${Math.abs(o.breite)}`);
    schreiben(4, "LONG", `${o.laenge < 0 ? "W" : "E"}${Math.abs(o.laenge)}`);
  };
  const verweis = (ebene, tag, ziel) => zeilen.push(`${ebene} ${tag} ${ziel}`);
  const geschuetzt = new Set(lebendeSchuetzen ? [...baum.personen.keys()].filter((id) => baum.moeglicherweiseLebend(id)) : []);

  // Familien: jede Partnerschaft und jede Elternkombination mit Kindern.
  const familien = new Map();
  const familie = (eltern) => {
    const schluessel = [...eltern].sort((a, b) => a - b).join("+");
    if (!familien.has(schluessel)) familien.set(schluessel, { nr: familien.size + 1, eltern, kinder: [], ehen: [] });
    return familien.get(schluessel);
  };
  for (const liste of baum.partnerVon.values()) for (const p of liste) if (p.partner === p.person_b) familie([p.person_a, p.person_b]).ehen.push(p);
  for (const [kindId, eltern] of baum.elternVon) familie(eltern.slice(0, 2).map((e) => e.id)).kinder.push({ id: kindId, art: eltern[0].art });

  zeilen.push("0 HEAD", "1 SOUR DATENFLIX_STAMMBAUM", "2 VERS 1", "1 SUBM @U1@", "1 GEDC", "2 VERS 5.5.1", "2 FORM LINEAGE-LINKED", "1 CHAR UTF-8", "0 @U1@ SUBM");
  const stamm = baum.stammdaten();
  schreiben(1, "NAME", stamm.bearbeitung || "Unbekannt");
  if (stamm.rechte) zeilen.splice(zeilen.indexOf("1 GEDC"), 0, `1 COPR ${stamm.rechte.replace(/\s+/g, " ").slice(0, 200)}`);

  const quellen = [];
  for (const [id, p] of baum.personen) {
    zeilen.push(`0 @I${id}@ INDI`);
    const schutz = geschuetzt.has(id);
    schreiben(1, "NAME", schutz ? "Lebende Person //" : `${p.vorname.replaceAll("/", "-")} /${p.nachname.replaceAll("/", "-")}/`.trim());
    if (!schutz && p.ehename) schreiben(2, "_MARNM", p.ehename);
    if (p.geschlecht) schreiben(1, "SEX", { m: "M", w: "F", d: "X" }[p.geschlecht]);
    if (!schutz) {
      const belege = baum.q("SELECT * FROM quelle WHERE person_id = ? ORDER BY id", [id]);
      const beleg = (ebene, q) => {
        quellen.push(q);
        verweis(ebene, "SOUR", `@S${q.id}@`);
        if (q.fundstelle) schreiben(ebene + 1, "PAGE", q.fundstelle);
        if (q.wortlaut) { schreiben(ebene + 1, "DATA"); schreiben(ebene + 2, "TEXT", q.wortlaut); }
      };
      for (const [tag, feld, bezug] of [["BIRT", "geburt", "Geburt"], ["CHR", "taufe", "Taufe"], ["DEAT", "tod", "Tod"], ["BURI", "begraebnis", "Begräbnis"]]) {
        const zugehoerig = belege.filter((q) => q.bezug === bezug);
        const datum = p[`${feld}_datum`];
        const ort = p[`${feld}_ort`];
        const nurTot = tag === "DEAT" && p.verstorben && !datum && !ort;
        if (!datum && !ort && !zugehoerig.length && !nurTot) continue;
        schreiben(1, tag, !datum && !ort && tag !== "BURI" ? "Y" : "");
        if (datum) schreiben(2, "DATE", datumNachGedcom(datum));
        if (ort) platz(ort);
        zugehoerig.forEach((q) => beleg(2, q));
      }
      if (p.beruf) schreiben(1, "OCCU", p.beruf);
      if (p.notiz) schreiben(1, "NOTE", p.notiz);
      for (const a of baum.artikel.values()) if (a.person_id === id && a.text.trim()) schreiben(1, "NOTE", `${a.titel || a.art}\n\n${klartext(baum, a.text)}`);
      for (const { ereignis: e, rolle } of baum.ereignisseVon.get(id) || []) {
        if (rolle !== "Hauptperson") continue;
        const tag = Object.keys(MERKMALE).find((t) => MERKMALE[t] === e.art && ["RESI", "EMIG", "IMMI", "CONF", "GRAD", "RETI", "WILL", "CENS"].includes(t));
        if (e.art !== "Verbindung") {
          schreiben(1, tag || "EVEN", e.beschreibung);
          if (!tag) schreiben(2, "TYPE", e.art);
          if (e.datum) schreiben(2, "DATE", datumNachGedcom(e.datum));
          if (e.ort) platz(e.ort);
        }
        for (const b of e.beteiligte) if (b.id !== id && !geschuetzt.has(b.id)) { verweis(1, "ASSO", `@I${b.id}@`); schreiben(2, "RELA", b.rolle); }
      }
      for (const m of baum.metadaten("person", id)) {
        const tag = Object.keys(MERKMALE).find((t) => MERKMALE[t] === m.feld && ["RELI", "EDUC", "TITL", "NATI", "DSCR", "PROP"].includes(t));
        schreiben(1, tag || "FACT", m.wert);
        if (!tag) schreiben(2, "TYPE", m.feld || "Merkmal");
      }
      belege.filter((q) => !["Geburt", "Taufe", "Tod", "Begräbnis"].includes(q.bezug)).forEach((q) => beleg(1, q));
    }
    for (const f of familien.values()) {
      if (f.eltern.includes(id)) verweis(1, "FAMS", `@F${f.nr}@`);
      const alsKind = f.kinder.find((k) => k.id === id);
      if (alsKind) {
        verweis(1, "FAMC", `@F${f.nr}@`);
        const pedi = { adoptiert: "adopted", Pflegekind: "foster" }[alsKind.art];
        if (pedi && !schutz) schreiben(2, "PEDI", pedi);
      }
    }
  }
  for (const f of familien.values()) {
    zeilen.push(`0 @F${f.nr}@ FAM`);
    const [a, b] = f.eltern;
    const tauschen = b !== undefined ? baum.personen.get(a).geschlecht === "w" || (baum.personen.get(b).geschlecht === "m" && baum.personen.get(a).geschlecht !== "m") : baum.personen.get(a).geschlecht === "w";
    const [mann, frau] = tauschen ? [b, a] : [a, b];
    if (mann !== undefined) verweis(1, "HUSB", `@I${mann}@`);
    if (frau !== undefined) verweis(1, "WIFE", `@I${frau}@`);
    f.kinder.forEach((k) => verweis(1, "CHIL", `@I${k.id}@`));
    if (f.eltern.some((e) => geschuetzt.has(e))) continue;
    for (const ehe of f.ehen) {
      if (ehe.art === "Ehe") {
        schreiben(1, "MARR", ehe.datum || ehe.ort ? "" : "Y");
        if (ehe.datum) schreiben(2, "DATE", datumNachGedcom(ehe.datum));
        if (ehe.ort) platz(ehe.ort);
      }
      const tag = { geschieden: "DIV", annulliert: "ANUL", getrennt: "EVEN" }[ehe.ende_art];
      if (tag) {
        schreiben(1, tag, ehe.ende_datum || tag === "EVEN" ? "" : "Y");
        if (tag === "EVEN") schreiben(2, "TYPE", "Separation");
        if (ehe.ende_datum) schreiben(2, "DATE", datumNachGedcom(ehe.ende_datum));
      }
    }
  }
  for (const q of quellen) {
    zeilen.push(`0 @S${q.id}@ SOUR`);
    schreiben(1, "TITL", q.titel || "Quelle ohne Titel");
    if (q.url) schreiben(1, "WWW", q.url);
  }
  zeilen.push("0 TRLR");
  return { text: `\uFEFF${zeilen.join("\r\n")}\r\n`, geschuetzt: geschuetzt.size };
}
