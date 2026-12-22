/* Mitdenkende Helfer: Verwandtschaft benennen, Doppelungen finden, Lebensdaten eingrenzen, Freitext verstehen. Alles läuft lokal. */
import { jahr, zeitraum } from "./daten.js";

/* ---------- Verwandtschaft ---------- */

const jeGeschlecht = (p, m, w, d) => ({ m, w }[p.geschlecht] ?? d);
const uhr = (n) => (n <= 0 ? "" : n <= 2 ? "Ur" + "ur".repeat(n - 1) : `${n}×Ur-`);
const mitUr = (n, wort) => (n <= 0 ? wort : n <= 2 ? uhr(n) + wort.toLowerCase() : uhr(n) + wort);

function abstaende(baum, id) {
  const karte = new Map([[id, 0]]);
  let ebene = [id];
  for (let n = 1; ebene.length; n++) {
    ebene = ebene.flatMap((e) => (baum.elternVon.get(e) || []).map((x) => x.id)).filter((x) => !karte.has(x) && karte.set(x, n));
  }
  return karte;
}

/** Blutsverwandtschaft: Was ist b für a? Liefert { wort, gemeinsam } oder null. */
function blut(baum, a, b) {
  const [ka, kb] = [abstaende(baum, a), abstaende(baum, b)];
  let summe = Infinity;
  let gemeinsam = [];
  for (const [id, da] of ka) {
    if (!kb.has(id)) continue;
    const s = da + kb.get(id);
    if (s < summe) { summe = s; gemeinsam = [id]; } else if (s === summe) gemeinsam.push(id);
  }
  if (!gemeinsam.length) return null;
  const [da, db] = [ka.get(gemeinsam[0]), kb.get(gemeinsam[0])];
  const p = baum.personen.get(b);
  const w = (m, f, d) => jeGeschlecht(p, m, f, d);
  let wort;
  if (db === 0) wort = da === 1 ? w("Vater", "Mutter", "Elternteil") : mitUr(da - 2, w("Großvater", "Großmutter", "Großelternteil"));
  else if (da === 0) wort = db === 1 ? w("Sohn", "Tochter", "Kind") : mitUr(db - 2, w("Enkel", "Enkelin", "Enkelkind"));
  else if (da === 1 && db === 1) {
    const eltern = [a, b].map((x) => baum.elternVon.get(x) || []);
    const halb = gemeinsam.length === 1 && eltern.every((e) => e.length === 2);
    wort = halb ? w("Halbbruder", "Halbschwester", "Halbgeschwister") : w("Bruder", "Schwester", "Geschwister");
  } else if (db === 1) wort = da === 2 ? w("Onkel", "Tante", "Onkel oder Tante") : mitUr(da - 3, w("Großonkel", "Großtante", "Großonkel oder Großtante"));
  else if (da === 1) wort = db === 2 ? w("Neffe", "Nichte", "Neffe oder Nichte") : mitUr(db - 3, w("Großneffe", "Großnichte", "Großneffe oder Großnichte"));
  else {
    const grad = Math.min(da, db) - 1;
    const versatz = Math.abs(da - db);
    wort = `${w("Cousin", "Cousine", "Cousin oder Cousine")}${grad > 1 ? ` ${grad}. Grades` : ""}${versatz ? `, um ${versatz === 1 ? "eine Generation" : `${versatz} Generationen`} versetzt` : ""}`;
  }
  return { wort, gemeinsam };
}

/** Was ist b für a? Berücksichtigt auch Ehen und Beziehungen. */
export function verwandtschaft(baum, a, b) {
  if (a === b) return { wort: "dieselbe Person", gemeinsam: [] };
  const direkt = blut(baum, a, b);
  if (direkt) return direkt;
  const p = baum.personen.get(b);
  const w = (m, f, d) => jeGeschlecht(p, m, f, d);
  const partnerA = baum.partnerVon.get(a) || [];
  const partnerB = baum.partnerVon.get(b) || [];
  const ehe = partnerA.findLast((e) => e.partner === b);
  if (ehe) {
    const wort = ehe.art === "Ehe" ? w("Ehemann", "Ehefrau", "Ehepartner") : ehe.art === "Verlobung" ? w("Verlobter", "Verlobte", "Verlobte Person") : w("Partner", "Partnerin", "Partner");
    return { wort: ["geschieden", "getrennt", "annulliert"].includes(ehe.ende_art) ? `Früher ${wort}` : wort, gemeinsam: [] };
  }
  // b ist mit jemandem aus der Familie von a verbunden
  for (const e of partnerB) {
    const nah = blut(baum, a, e.partner);
    if (!nah) continue;
    const kurz = { Vater: w("Stiefvater", "Stiefmutter", "Stiefelternteil"), Mutter: w("Stiefvater", "Stiefmutter", "Stiefelternteil"), Sohn: w("Schwiegersohn", "Schwiegertochter", "Schwiegerkind"), Tochter: w("Schwiegersohn", "Schwiegertochter", "Schwiegerkind"), Bruder: w("Schwager", "Schwägerin", "Schwager oder Schwägerin"), Schwester: w("Schwager", "Schwägerin", "Schwager oder Schwägerin") }[nah.wort];
    return { wort: kurz || `${w("Partner", "Partnerin", "Partner")} von: ${nah.wort}`, gemeinsam: [], ueber: e.partner };
  }
  for (const e of partnerA) {
    const nah = blut(baum, e.partner, b);
    if (!nah) continue;
    const kurz = { Vater: "Schwiegervater", Mutter: "Schwiegermutter", Sohn: "Stiefsohn", Tochter: "Stieftochter", Bruder: "Schwager", Schwester: "Schwägerin" }[nah.wort];
    return { wort: kurz || `Angeheiratet: ${nah.wort} des Partners oder der Partnerin`, gemeinsam: nah.gemeinsam, ueber: e.partner };
  }
  return null;
}

/** Genetischer Verwandtschaftskoeffizient, auch bei Ahnenschwund: 0,5 für Eltern und Kind, 0,125 für Cousins. */
export function koeffizient(baum, a, b) {
  const tiefe = new Map();
  const hoehe = (id, pfad = new Set()) => {
    if (tiefe.has(id)) return tiefe.get(id);
    if (pfad.has(id)) return 0;
    const e = (baum.elternVon.get(id) || []).filter((x) => x.art === "leiblich");
    const t = e.length ? 1 + Math.max(...e.map((x) => hoehe(x.id, new Set([...pfad, id])))) : 0;
    tiefe.set(id, t);
    return t;
  };
  const merk = new Map();
  const phi = (x, y) => {
    if (!x || !y) return 0;
    if (hoehe(x) < hoehe(y)) [x, y] = [y, x];
    const k = `${x}|${y}`;
    if (merk.has(k)) return merk.get(k);
    const [v, m] = (baum.elternVon.get(x) || []).filter((e) => e.art === "leiblich").map((e) => e.id);
    const w = x === y ? 0.5 * (1 + phi(v, m)) : v || m ? 0.5 * (phi(v, y) + phi(m, y)) : 0;
    merk.set(k, w);
    return w;
  };
  return 2 * phi(a, b);
}

/** Personen auf dem kürzesten Weg von a nach b über Eltern, Kinder und Beziehungen; beide Eltern gehören dazu. */
export function verbindungsweg(baum, a, b) {
  const vorher = new Map([[a, null]]);
  const schlange = [a];
  for (let i = 0; i < schlange.length && !vorher.has(b); i++) {
    const id = schlange[i];
    const nachbarn = [...(baum.elternVon.get(id) || []).map((e) => e.id), ...(baum.kinderVon.get(id) || []).map((k) => k.id), ...(baum.partnerVon.get(id) || []).map((e) => e.partner)];
    for (const n of nachbarn) if (!vorher.has(n)) { vorher.set(n, id); schlange.push(n); }
  }
  if (!vorher.has(b)) return null;
  const weg = [];
  for (let x = b; x !== null; x = vorher.get(x)) weg.unshift(x);
  const ids = new Set(weg);
  for (const id of weg) { const e = (baum.elternVon.get(id) || []).map((x) => x.id); if (e.some((x) => weg.includes(x))) e.forEach((x) => ids.add(x)); }
  return { weg, ids };
}

/* ---------- Aussagen abwägen ---------- */

export const GEWICHTE = [[3, "Stark, etwa Originalurkunde"], [2, "Mittel, etwa Abschrift oder späterer Eintrag"], [1, "Schwach, etwa Erzählung oder Onlinebaum"]];
export const STRITTIG = { vorname: "Vorname", nachname: "Geburtsname", geburt_datum: "Geburtsdatum", geburt_ort: "Geburtsort", taufe_datum: "Taufdatum", taufe_ort: "Taufort", tod_datum: "Todesdatum", tod_ort: "Todesort", begraebnis_datum: "Begräbnisdatum", begraebnis_ort: "Begräbnisort", beruf: "Beruf" };

/** Gewichtet widersprüchliche Angaben. Eine starke Quelle zählt mehr als zwei mittlere. */
export function abwaegen(baum, id) {
  const p = baum.personen.get(id);
  const felder = new Map();
  for (const a of baum.aussagenVon.get(id) || []) {
    if (!STRITTIG[a.feld]) continue;
    if (!felder.has(a.feld)) felder.set(a.feld, new Map());
    const werte = felder.get(a.feld);
    const schluessel = a.wert.trim().toLowerCase();
    if (!werte.has(schluessel)) werte.set(schluessel, { wert: a.wert, punkte: 0, aussagen: [] });
    const w = werte.get(schluessel);
    w.punkte += [0, 1, 3, 7][a.gewicht] ?? 3;
    w.aussagen.push(a);
  }
  return [...felder].map(([feld, werte]) => {
    const liste = [...werte.values()].sort((a, b) => b.punkte - a.punkte);
    const klar = liste.length < 2 || liste[0].punkte > liste[1].punkte;
    return { feld, name: STRITTIG[feld], werte: liste, klar, aktuell: p[feld], abweichend: klar && Boolean(liste[0].wert) && liste[0].wert.trim().toLowerCase() !== p[feld].trim().toLowerCase() };
  });
}

/* ---------- Lebenslauf ---------- */

const vorGeburtstag = (m, geburt) => { const [tag, monat] = geburt.split(".").map(Number); return Number(m[2]) < monat || (Number(m[2]) === monat && Number(m[1]) < tag); };

/** Alle datierten und undatierten Stationen eines Lebens in zeitlicher Folge. */
export function lebenslauf(baum, id, name) {
  const p = baum.personen.get(id);
  const geboren = zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
  const liste = [];
  const dazu = (datum, ort, text, rang, mehr = {}) => {
    const s = zeitraum(datum);
    const j = s ? (Number.isFinite(s[0]) ? (Number.isFinite(s[1]) ? (s[0] + s[1]) / 2 : s[0] + 0.5) : s[1] - 0.5) : null;
    const m = datum.match(/^(\d{1,2})\.(\d{1,2})\.\d{4}$/);
    const genau = s && geboren && s[0] === s[1] && geboren[0] === geboren[1];
    liste.push({ datum, ort, text, folge: j === null ? null : j + (m ? (Number(m[2]) * 31 + Number(m[1])) / 400 - 0.5 : 0), rang, alter: genau && s[0] > geboren[0] ? `${m && /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(p.geburt_datum) ? s[0] - geboren[0] - (vorGeburtstag(m, p.geburt_datum) ? 1 : 0) : `etwa ${s[0] - geboren[0]}`}` : null, ...mehr });
  };
  if (p.geburt_datum || p.geburt_ort) dazu(p.geburt_datum, p.geburt_ort, "Geburt", 0);
  if (p.taufe_datum || p.taufe_ort) dazu(p.taufe_datum, p.taufe_ort, "Taufe", 1);
  for (const e of baum.partnerVon.get(id) || []) {
    dazu(e.datum, e.ort, `${e.art === "Ehe" ? "Heirat" : e.art} mit ${name(e.partner)}`, 3, { person: e.partner });
    if (e.ende_art && e.ende_art !== "verwitwet") dazu(e.ende_datum, "", `Beziehung mit ${name(e.partner)} ${e.ende_art}`, 5, { person: e.partner });
    const q = baum.personen.get(e.partner);
    const [tq, tp] = [baum.todesjahr(e.partner), baum.todesjahr(id)];
    if (tq && !["geschieden", "getrennt", "annulliert"].includes(e.ende_art) && (!tp || tq < tp)) dazu(q.tod_datum || q.begraebnis_datum, q.tod_ort, `Tod von ${name(e.partner)}`, 6, { person: e.partner });
  }
  for (const k of baum.kinderVon.get(id) || []) { const q = baum.personen.get(k.id); dazu(q.geburt_datum || q.taufe_datum, q.geburt_ort || q.taufe_ort, `Geburt von ${name(k.id)}`, 4, { person: k.id }); }
  for (const { ereignis: e, rolle } of baum.ereignisseVon.get(id) || []) {
    // Eine als Ereignis erfasste Heirat (etwa wegen der Trauzeugen) nicht doppelt aufführen.
    if (rolle === "Hauptperson" && /^(heirat|trauung|hochzeit|eheschließung)$/i.test(e.art)) {
      const ehe = (baum.partnerVon.get(id) || []).find((x) => e.beteiligte.some((b) => b.id === x.partner && b.rolle === "Hauptperson"));
      const schon = ehe && liste.find((x) => x.person === ehe.partner && x.rang === 3);
      if (schon) { Object.assign(schon, { ereignis: e.id, datum: schon.datum || e.datum, ort: schon.ort || e.ort }); continue; }
    }
    const taufe = rolle === "Hauptperson" && /^taufe$/i.test(e.art) && liste.find((x) => x.text === "Taufe");
    if (taufe) { taufe.ereignis = e.id; continue; }
    const haupt = e.beteiligte.find((b) => b.rolle === "Hauptperson" && b.id !== id);
    dazu(e.datum, e.ort, [rolle === "Hauptperson" ? e.art : `${rolle} bei: ${e.art}${haupt ? ` von ${name(haupt.id)}` : ""}`, e.beschreibung].filter(Boolean).join(". "), 4, { ereignis: e.id });
  }
  if (p.tod_datum || p.tod_ort || p.verstorben) dazu(p.tod_datum, p.tod_ort, "Tod", 8);
  if (p.begraebnis_datum || p.begraebnis_ort) dazu(p.begraebnis_datum, p.begraebnis_ort, "Begräbnis", 9);
  // Undatiertes steht nach seinem üblichen Platz im Leben, Tod und Begräbnis immer am Ende.
  const datiert = liste.filter((x) => x.folge !== null && x.rang < 8).sort((a, b) => a.folge - b.folge || a.rang - b.rang);
  const offen = liste.filter((x) => x.folge === null && x.rang < 8).sort((a, b) => a.rang - b.rang);
  return [...offen.filter((x) => x.rang < 2), ...datiert, ...offen.filter((x) => x.rang >= 2), ...liste.filter((x) => x.rang >= 8)];
}

/* ---------- Doppelungen ---------- */

/** Kölner Phonetik: gleich klingende Namen bekommen denselben Code (Meyer, Maier, Mayr). */
export function klang(name) {
  const t = name.toUpperCase().replace(/Ä/g, "A").replace(/Ö/g, "O").replace(/Ü/g, "U").replace(/ß/g, "S").replace(/ẞ/g, "S").replace(/PH/g, "F").replace(/[^A-Z]/g, "");
  let code = "";
  for (let i = 0; i < t.length; i++) {
    const [c, vor, nach] = [t[i], t[i - 1] || "", t[i + 1] || ""];
    let z = "";
    if ("AEIJOUY".includes(c)) z = "0";
    else if (c === "B" || c === "P") z = "1";
    else if (c === "D" || c === "T") z = "CSZ".includes(nach) && nach ? "8" : "2";
    else if ("FVW".includes(c)) z = "3";
    else if ("GKQ".includes(c)) z = "4";
    else if (c === "C") z = (i === 0 ? "AHKLOQRUX" : "AHKOQUX").includes(nach) && nach && !(i > 0 && "SZ".includes(vor)) ? "4" : "8";
    else if (c === "X") z = "CKQ".includes(vor) && vor ? "8" : "48";
    else if (c === "L") z = "5";
    else if (c === "M" || c === "N") z = "6";
    else if (c === "R") z = "7";
    else if (c === "S" || c === "Z") z = "8";
    code += z;
  }
  return code.replace(/(.)\1+/g, "$1").replace(/(?!^)0/g, "");
}

const spanneVon = (p) => zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
const ueberlappt = (a, b, spiel = 0) => a[0] - spiel <= b[1] && b[0] - spiel <= a[1];
const vornamen = (p) => p.vorname.toLowerCase().split(/[\s-]+/).filter((v) => v.length > 1);

/** Paare, die vermutlich dieselbe Person meinen, mit Begründung. */
export function doppelungen(baum, abgelehnt = new Set()) {
  const gruppen = new Map();
  for (const p of baum.personen.values()) {
    for (const name of new Set([p.nachname, p.ehename].filter(Boolean).map(klang))) {
      if (!name || !p.vorname) continue;
      if (!gruppen.has(name)) gruppen.set(name, []);
      gruppen.get(name).push(p);
    }
  }
  const paare = new Map();
  for (const gruppe of gruppen.values()) {
    const jeVorname = new Map();
    for (const p of gruppe) for (const v of new Set(vornamen(p).map(klang))) { if (!jeVorname.has(v)) jeVorname.set(v, []); jeVorname.get(v).push(p); }
    for (const liste of jeVorname.values()) {
      for (let i = 0; i < Math.min(liste.length, 60); i++) for (let j = i + 1; j < Math.min(liste.length, 60); j++) {
        const [a, b] = liste[i].id < liste[j].id ? [liste[i], liste[j]] : [liste[j], liste[i]];
        const schluessel = `doppelt:${a.id}-${b.id}`;
        if (a === b || paare.has(schluessel) || abgelehnt.has(schluessel)) continue;
        if (a.geschlecht && b.geschlecht && a.geschlecht !== b.geschlecht) continue;
        const [ga, gb] = [spanneVon(a), spanneVon(b)];
        // Ohne Jahr bei beiden gäbe es zu viele Zufallstreffer (gleiche Namen über Generationen).
        if (!ga || !gb || !ueberlappt(ga, gb, 1)) continue;
        const [ta, tb] = [zeitraum(a.tod_datum), zeitraum(b.tod_datum)];
        if (ta && tb && !ueberlappt(ta, tb, 1)) continue;
        if (baum.istVorfahre(a.id, b.id) || baum.istVorfahre(b.id, a.id)) continue;
        const gruende = ["ähnlicher Name", "passende Geburt"];
        const eltern = (id) => (baum.elternVon.get(id) || []).map((e) => e.id);
        if (eltern(a.id).some((e) => eltern(b.id).includes(e))) gruende.push("gleiche Eltern");
        if (a.geburt_ort && a.geburt_ort.toLowerCase() === b.geburt_ort.toLowerCase()) gruende.push("gleicher Geburtsort");
        if (ta && tb) gruende.push("passender Tod");
        // Nur Name und ungefähres Jahr reicht nicht.
        const genau = ga[0] === ga[1] && gb[0] === gb[1];
        if (gruende.length > 2 || genau) paare.set(schluessel, { a: a.id, b: b.id, gruende, schluessel });
      }
    }
  }
  return [...paare.values()].sort((x, y) => y.gruende.length - x.gruende.length);
}

/** Führt b in a zusammen. Abweichende Angaben gehen nicht verloren, sie landen in der Notiz. */
export function zusammenfuehren(baum, a, b) {
  if (baum.istVorfahre(a, b) || baum.istVorfahre(b, a)) throw new Error("Die beiden sind Vorfahre und Nachkomme und können nicht dieselbe Person sein.");
  const [pa, pb] = [baum.personen.get(a), baum.personen.get(b)];
  const eltern = new Set([...(baum.elternVon.get(a) || []), ...(baum.elternVon.get(b) || [])].map((e) => e.id));
  if (eltern.size > 2) throw new Error("Bei beiden sind verschiedene Eltern eingetragen. Führe zuerst die doppelten Eltern zusammen oder löse eine Verbindung.");
  const kinderB = (baum.kinderVon.get(b) || []).map((k) => k.id);
  const zuViele = kinderB.some((k) => new Set((baum.elternVon.get(k) || []).map((e) => (e.id === b ? a : e.id))).size > 2);
  if (zuViele) throw new Error("Ein Kind hätte danach mehr als zwei Eltern.");
  const namen = { vorname: "Vorname", nachname: "Geburtsname", ehename: "Ehename", geburt_datum: "Geburt", geburt_ort: "Geburtsort", taufe_datum: "Taufe", taufe_ort: "Taufort", tod_datum: "Tod", tod_ort: "Todesort", begraebnis_datum: "Begräbnis", begraebnis_ort: "Begräbnisort", beruf: "Beruf" };
  baum.transaktion(() => {
    const abweichend = [];
    for (const [feld, text] of Object.entries(namen)) {
      if (!pb[feld] || pb[feld] === pa[feld]) continue;
      if (!pa[feld]) baum.setzen("person", a, feld, pb[feld]);
      else abweichend.push(`${text}: ${pb[feld]}`);
    }
    if (!pa.geschlecht && pb.geschlecht) baum.setzen("person", a, "geschlecht", pb.geschlecht);
    if (pb.verstorben) baum.setzen("person", a, "verstorben", 1);
    const notiz = [pa.notiz, pb.notiz, abweichend.length ? `Abweichende Angaben aus der Zusammenführung: ${abweichend.join("; ")}` : ""].filter(Boolean).join("\n\n");
    if (notiz !== pa.notiz) baum.setzen("person", a, "notiz", notiz);
    const db = baum.db;
    db.run("INSERT OR IGNORE INTO elternschaft SELECT ?, elternteil_id, art FROM elternschaft WHERE kind_id = ?", [a, b]);
    db.run("INSERT OR IGNORE INTO elternschaft SELECT kind_id, ?, art FROM elternschaft WHERE elternteil_id = ?", [a, b]);
    const paareA = baum.partnerVon.get(a) || [];
    for (const e of baum.partnerVon.get(b) || []) {
      const gleich = paareA.find((x) => x.partner === e.partner && (!x.beginn || !e.beginn || x.beginn === e.beginn));
      if (e.partner === a) continue;
      if (gleich) for (const feld of ["datum", "ort", "ende_datum", "ende_art"]) { if (!gleich[feld] && e[feld]) baum.setzen("partnerschaft", gleich.id, feld, e[feld]); }
      else db.run("UPDATE partnerschaft SET person_a = ?, person_b = ? WHERE id = ?", [a, e.partner, e.id]);
    }
    db.run("UPDATE quelle SET person_id = ? WHERE person_id = ?", [a, b]);
    db.run("UPDATE frage SET person_id = ? WHERE person_id = ?", [a, b]);
    db.run("UPDATE aussage SET person_id = ? WHERE person_id = ?", [a, b]);
    db.run("UPDATE OR IGNORE ereignis_person SET person_id = ? WHERE person_id = ?", [a, b]);
    db.run("INSERT OR IGNORE INTO medium_person SELECT medium_id, ?, CASE WHEN ? THEN 0 ELSE portraet END FROM medium_person WHERE person_id = ?", [a, baum.portraetVon.has(a) ? 1 : 0, b]);
    db.run("UPDATE artikel SET person_id = ? WHERE person_id = ?", [a, b]);
    db.run("UPDATE metadatum SET objekt_id = ? WHERE objekt = 'person' AND objekt_id = ?", [a, b]);
    for (const ende of ["|", "]]"]) db.run("UPDATE artikel SET text = REPLACE(text, ?, ?)", [`[[Person ${b}${ende}`, `[[Person ${a}${ende}`]);
    baum.loeschen("person", b);
  });
}

/* ---------- Geburt eingrenzen ---------- */

/** Grenzt die Geburt aus Kindern, Eltern, Heirat und Geschwistern ein. Übliche Altersgrenzen, keine Gewissheit. */
export function geburtSchaetzen(baum, id) {
  const p = baum.personen.get(id);
  if (spanneVon(p)) return null;
  let [von, bis] = [-Infinity, Infinity];
  const gruende = new Set();
  const grenze = (a, b, grund) => { von = Math.max(von, a); bis = Math.min(bis, b); gruende.add(grund); };
  const jahrVon = (x) => { const s = spanneVon(baum.personen.get(x)); return s && Number.isFinite(s[0]) && Number.isFinite(s[1]) ? s : null; };
  const hoch = p.geschlecht === "w" ? 50 : 70;
  for (const k of baum.kinderVon.get(id) || []) { const s = k.art === "leiblich" && jahrVon(k.id); if (s) grenze(s[0] - hoch, s[1] - 16, "Kinder"); }
  for (const e of baum.elternVon.get(id) || []) {
    if (e.art !== "leiblich") continue;
    const s = jahrVon(e.id);
    const w = baum.personen.get(e.id).geschlecht === "w";
    if (s) grenze(s[0] + 16, s[1] + (w ? 50 : 70), "Eltern");
  }
  for (const e of baum.partnerVon.get(id) || []) if (e.art === "Ehe" && e.beginn) grenze(e.beginn - 60, e.beginn - 16, "Heirat");
  for (const g of baum.geschwister(id)) { const s = jahrVon(g); if (s) grenze(s[0] - 30, s[1] + 30, "Geschwister"); }
  const t = jahr(p.tod_datum);
  if (t) grenze(t - 105, t, "Tod");
  if (!Number.isFinite(von) || !Number.isFinite(bis) || von > bis || bis - von > 60) return null;
  return { von, bis, gruende: [...gruende] };
}

/* ---------- Schnelleingabe ---------- */

const MONATE = "januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|mär|apr|jun|jul|aug|sept|sep|okt|nov|dez";
const TAG = `(?:\\d{1,2}\\.\\s?\\d{1,2}\\.\\s?\\d{3,4}|\\d{4}-\\d{2}-\\d{2}|(?:\\d{1,2}\\.\\s*)?(?:${MONATE})\\.?\\s+\\d{3,4}|\\d{1,2}[./]\\d{4}|\\d{3,4})`;
const DATUM = new RegExp(`^(?:am\\s+|im\\s+(?:jahr\\s+)?)?((?:zwischen\\s+${TAG}\\s+und\\s+${TAG})|(?:(?:um|ca\\.?|circa|etwa|vor|nach)\\s+)?${TAG})`, "i");
const MARKEN = [["geburt", "\\*|geboren|geb\\.?(?=\\s*(?:am|im|um|vor|nach|ca|zwischen|in\\s|\\d))"], ["taufe", "~|getauft|get\\.(?=\\s)"], ["tod", "†|\\+|gestorben|gest\\."], ["begraebnis", "▭|begraben|begr\\."]];

/** Versteht Zeilen wie „Anna Mustermann geb. Probst, * 22.5.1872 Freyburg, † nach 1935, Winzerin“. */
export function freitextVerstehen(text) {
  const t = text.replace(/\s+/g, " ").trim();
  const p = {};
  if (!t) return p;
  const alle = new RegExp(`(?<![\\p{L}\\d])(?:${MARKEN.map(([n, m]) => `(?<${n}>${m})`).join("|")})(?![\\p{L}])`, "giu");
  const stellen = [...t.matchAll(alle)].map((m) => ({ feld: MARKEN.find(([n]) => m.groups[n])[0], von: m.index, bis: m.index + m[0].length }));
  const rest = [];
  stellen.forEach((s, i) => {
    let teil = t.slice(s.bis, stellen[i + 1]?.von ?? t.length).trim().replace(/^[:,;]\s*/, "");
    const datum = teil.match(DATUM);
    if (datum) { p[`${s.feld}_datum`] ||= datum[1].replace(/(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{3,4})/g, (_, a, b, c) => `${a.padStart(2, "0")}.${b.padStart(2, "0")}.${c}`); teil = teil.slice(datum[0].length); }
    const [ort, ...weiter] = teil.replace(/^[\s,;]*(?:in|zu)\s+/i, " ").split(/[,;]/);
    const sauber = ort.replace(/\b(?:und|sowie)\s*$/i, "").trim();
    if (sauber) p[`${s.feld}_ort`] ||= sauber;
    rest.push(...weiter);
    if (s.feld === "tod" || s.feld === "begraebnis") p.verstorben = 1;
  });
  let kopf = t.slice(0, stellen[0]?.von ?? t.length).replace(/[\s,;]+$/, "");
  const geb = kopf.match(/^(.*?)[\s,]+(?:geb\.?|geborene?r?)\s+([^,;]+)(.*)$/i);
  let ledig = "";
  if (geb) { ledig = geb[2].trim(); kopf = geb[1].trim() + geb[3]; }
  const teile = kopf.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  let name = teile.shift() || "";
  // „Probst, Anna“: ein einzelnes Wort vor dem Komma ist der Nachname.
  if (teile.length && !name.includes(" ") && /^\p{Lu}/u.test(teile[0]) && !geb) name = `${teile.shift()} ${name}`;
  const nachname = name.match(/\s((?:(?:von der|von dem|von|vom|van der|van|zu|zur|zum|de|di|du|le|la)\s+)*[^\s]+)$/i);
  p.vorname = (nachname ? name.slice(0, nachname.index) : name).trim();
  const familie = nachname ? nachname[1].trim() : "";
  if (ledig) { p.nachname = ledig; if (familie && familie !== ledig) p.ehename = familie; } else p.nachname = familie;
  const beruf = [...teile, ...rest].map((x) => x.trim()).filter((x) => x.length > 2 && !/\d/.test(x))[0];
  if (beruf) p.beruf = beruf.replace(/^(?:beruf:?|von beruf)\s+/i, "");
  return p;
}
