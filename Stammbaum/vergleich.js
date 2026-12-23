/* Vergleicht zwei Stammbäume: Wer ist dieselbe Person, was ist neu, wo widersprechen sich Angaben? */
import { zeitraum } from "./daten.js";
import { klang } from "./klug.js";

export const FELDNAMEN = { vorname: "Vorname", nachname: "Geburtsname", ehename: "Ehename", geschlecht: "Geschlecht", geburt_datum: "Geburt", geburt_ort: "Geburtsort", taufe_datum: "Taufe", taufe_ort: "Taufort", tod_datum: "Tod", tod_ort: "Sterbeort", begraebnis_datum: "Begräbnis", begraebnis_ort: "Begräbnisort", beruf: "Beruf" };
const worte = (t) => t.toLowerCase().split(/[\s-]+/).filter(Boolean);
const gleicherVorname = (a, b) => worte(a.vorname).some((w) => worte(b.vorname).includes(w));
const gleicherName = (a, b) => [a.nachname, a.ehename].filter(Boolean).some((x) => [b.nachname, b.ehename].some((y) => y && klang(x) === klang(y)));
const spanne = (p) => zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
const passtZeit = (a, b, spiel = 2) => { const [x, y] = [spanne(a), spanne(b)]; return !x || !y || (x[0] - spiel <= y[1] && y[0] - spiel <= x[1]); };
const passtTod = (a, b) => { const [x, y] = [zeitraum(a.tod_datum), zeitraum(b.tod_datum)]; return !x || !y || (x[0] - 2 <= y[1] && y[0] - 2 <= x[1]); };
const vertraeglich = (a, b) => (!a.geschlecht || !b.geschlecht || a.geschlecht === b.geschlecht) && passtZeit(a, b) && passtTod(a, b);

/** Zuordnung: Person im eigenen Baum -> Person im anderen. */
export function zuordnen(eigen, fremd) {
  const paare = new Map(), vergeben = new Set();
  const setzen = (a, b) => { if (paare.has(a) || vergeben.has(b)) return false; paare.set(a, b); vergeben.add(b); return true; };
  const [E, F] = [eigen.personen, fremd.personen];

  // Fassungen derselben Datei: Die Nummern stimmen überein.
  const gemeinsam = [...E.keys()].filter((id) => F.has(id));
  const treu = gemeinsam.filter((id) => E.get(id).vorname && E.get(id).vorname === F.get(id).vorname && E.get(id).nachname === F.get(id).nachname);
  const verwandt = gemeinsam.length > 2 && treu.length / gemeinsam.length > 0.7;
  if (verwandt) for (const id of gemeinsam) { const [a, b] = [E.get(id), F.get(id)]; if (gleicherVorname(a, b) || gleicherName(a, b)) setzen(id, id); }

  // Sonst: eindeutige Treffer nach Name und Lebenszeit
  const index = new Map();
  for (const p of F.values()) for (const n of new Set([p.nachname, p.ehename].filter(Boolean).map(klang))) index.set(n, [...(index.get(n) || []), p]);
  for (const p of E.values()) {
    if (paare.has(p.id)) continue;
    const l = [...new Set([p.nachname, p.ehename].filter(Boolean).flatMap((n) => index.get(klang(n)) || []))].filter((q) => !vergeben.has(q.id) && spanne(p) && spanne(q) && gleicherVorname(p, q) && vertraeglich(p, q))
      .map((q) => ({ q, punkte: worte(p.vorname).filter((w) => worte(q.vorname).includes(w)).length + (p.geburt_datum && p.geburt_datum === q.geburt_datum ? 4 : passtZeit(p, q, 0) ? 1 : 0) + (p.geburt_ort && p.geburt_ort.split(/[,(]/)[0].trim() === q.geburt_ort.split(/[,(]/)[0].trim() ? 1 : 0) + (p.tod_datum && p.tod_datum === q.tod_datum ? 3 : 0) + (p.nachname && klang(p.nachname) === klang(q.nachname) ? 1 : 0) })).sort((a, b) => b.punkte - a.punkte);
    if (l[0]?.punkte >= 3 && (!l[1] || l[0].punkte - l[1].punkte >= 1)) setzen(p.id, l[0].q.id);
  }
  // Von sicheren Treffern aus weiter zu Eltern, Partnern und Kindern
  for (const [a, b] of paare) {
    const nachbarn = [
      [(eigen.elternVon.get(a) || []).map((x) => x.id), (fremd.elternVon.get(b) || []).map((x) => x.id), true],
      [(eigen.partnerVon.get(a) || []).map((x) => x.partner), (fremd.partnerVon.get(b) || []).map((x) => x.partner), false],
      [(eigen.kinderVon.get(a) || []).map((x) => x.id), (fremd.kinderVon.get(b) || []).map((x) => x.id), false]
    ];
    for (const [xs, ys, eltern] of nachbarn) for (const x of xs) {
      if (paare.has(x)) continue;
      const p = E.get(x);
      const l = ys.filter((y) => !vergeben.has(y) && vertraeglich(p, F.get(y)) && (gleicherVorname(p, F.get(y)) || (eltern && gleicherName(p, F.get(y)) && p.geschlecht === F.get(y).geschlecht && (!p.vorname || !F.get(y).vorname))));
      if (l.length === 1) setzen(x, l[0]);
    }
  }
  return { paare, verwandt };
}

export function vergleichen(eigen, fremd) {
  const { paare, verwandt } = zuordnen(eigen, fremd);
  const zurueck = new Map([...paare].map(([a, b]) => [b, a]));
  const neu = [], anders = [], verbindungen = [];
  for (const [a, b] of paare) {
    const [p, q] = [eigen.personen.get(a), fremd.personen.get(b)];
    for (const f of Object.keys(FELDNAMEN)) {
      if (!q[f] || p[f] === q[f]) continue;
      if (!p[f]) neu.push({ person: a, feld: f, wert: q[f] });
      else if (f !== "geschlecht") {
        // „1842“ gegen „14.03.1842“ ist kein Widerspruch, sondern genauer.
        const [x, y] = f.endsWith("_datum") ? [zeitraum(p[f]), zeitraum(q[f])] : [];
        const genauer = x && y && /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(q[f]) && !/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(p[f]) && y[0] >= x[0] - 1 && y[1] <= x[1] + 1;
        const ungenauer = x && y && /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(p[f]) && !/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(q[f]) && x[0] >= y[0] - 1 && x[1] <= y[1] + 1;
        if (!ungenauer) (genauer ? neu : anders).push({ person: a, feld: f, wert: q[f], bisher: p[f] });
      }
    }
    for (const e of fremd.elternVon.get(b) || []) {
      const x = zurueck.get(e.id);
      if (x && !(eigen.elternVon.get(a) || []).some((y) => y.id === x) && (eigen.elternVon.get(a) || []).length < 2) verbindungen.push({ art: "eltern", kind: a, elternteil: x, wie: e.art });
    }
    for (const e of fremd.partnerVon.get(b) || []) {
      const x = zurueck.get(e.partner);
      if (x && e.person_a === b && !(eigen.partnerVon.get(a) || []).some((y) => y.partner === x)) verbindungen.push({ art: "paar", a, b: x, ehe: e });
    }
  }
  // Neue Personen, von bekannten aus sortiert: erst wer direkt angrenzt
  const abstand = new Map();
  let rand = [...zurueck.keys()];
  const nachbar = (id) => [...(fremd.elternVon.get(id) || []).map((x) => [x.id, "Elternteil"]), ...(fremd.kinderVon.get(id) || []).map((x) => [x.id, "Kind"]), ...(fremd.partnerVon.get(id) || []).map((x) => [x.partner, "Partner"])];
  rand.forEach((id) => abstand.set(id, { n: 0 }));
  for (let n = 1; rand.length; n++) { const weiter = []; for (const id of rand) for (const [x, wie] of nachbar(id)) if (!abstand.has(x)) { abstand.set(x, { n, wie, von: id }); weiter.push(x); } rand = weiter; }
  const personen = [...fremd.personen.values()].filter((p) => !zurueck.has(p.id)).map((p) => ({ id: p.id, ...(abstand.get(p.id) || { n: Infinity }) })).sort((a, b) => a.n - b.n);
  return { paare, zurueck, verwandt, neu, anders, verbindungen, personen, nurEigen: [...eigen.personen.keys()].filter((id) => !paare.has(id)) };
}

/** Quellen, Zusatzfelder, Aussagen, Ereignisse und Bilder der neuen Personen. */
function beiwerk(eigen, fremd, dazu, karte) {
  const alle = (tabelle) => fremd.q(`SELECT * FROM ${tabelle}`);
  const quellen = new Map(), anlaesse = new Map(), medien = new Map();
  for (const { id, ...q } of alle("quelle")) if (dazu.has(q.person_id)) quellen.set(id, eigen.einfuegen("quelle", { ...q, person_id: karte.get(q.person_id) }));
  for (const { id, ...m } of alle("metadatum")) if (m.objekt === "person" && dazu.has(m.objekt_id)) eigen.einfuegen("metadatum", { ...m, objekt_id: karte.get(m.objekt_id) });
  for (const { id, ...a } of alle("aussage")) if (dazu.has(a.person_id)) eigen.einfuegen("aussage", { ...a, person_id: karte.get(a.person_id), quelle_id: quellen.get(a.quelle_id) ?? null });
  const verknuepfen = (tabelle, zeile) => { const s = Object.keys(zeile); eigen.db.run(`INSERT OR IGNORE INTO ${tabelle} (${s.join(", ")}) VALUES (${s.map(() => "?").join(", ")})`, Object.values(zeile)); };
  // Nur was allein neue Personen betrifft: Anderes könnte es hier schon geben.
  const nurNeue = (zeilen, feld) => { const n = new Map(); for (const v of zeilen) n.set(v[feld], (n.get(v[feld]) ?? true) && dazu.has(v.person_id)); return n; };
  const beteiligt = alle("ereignis_person"), gezeigt = alle("medium_person");
  const [e1, m1] = [nurNeue(beteiligt, "ereignis_id"), nurNeue(gezeigt, "medium_id")];
  for (const { id, ...e } of alle("ereignis")) if (e1.get(id)) anlaesse.set(id, eigen.einfuegen("ereignis", { ...e, quelle_id: quellen.get(e.quelle_id) ?? null }));
  for (const v of beteiligt) if (anlaesse.has(v.ereignis_id)) verknuepfen("ereignis_person", { ...v, ereignis_id: anlaesse.get(v.ereignis_id), person_id: karte.get(v.person_id) });
  for (const [id, neu] of m1) if (neu) { const { id: weg, ...m } = fremd.q("SELECT * FROM medium WHERE id = ?", [id])[0]; medien.set(id, eigen.einfuegen("medium", { ...m, quelle_id: quellen.get(m.quelle_id) ?? null })); }
  for (const v of gezeigt) if (medien.has(v.medium_id)) verknuepfen("medium_person", { ...v, medium_id: medien.get(v.medium_id), person_id: karte.get(v.person_id) });
}

/** Übernimmt die ausgewählten Unterschiede in einem Schritt. */
export function uebernehmenAuswahl(eigen, fremd, v, { neu, anders, verbindungen, personen }, herkunft) {
  const karte = new Map(v.zurueck);
  const zahl = { angaben: 0, personen: 0, verbindungen: 0 };
  eigen.transaktion(() => {
    for (const i of neu) { const n = v.neu[i]; eigen.setzen("person", n.person, n.feld, n.wert); if (n.feld.startsWith("tod") || n.feld.startsWith("begr")) eigen.setzen("person", n.person, "verstorben", 1); zahl.angaben++; }
    for (const [i, wie] of anders) {
      const n = v.anders[i];
      if (wie === "ersetzen") eigen.setzen("person", n.person, n.feld, n.wert);
      else if (wie === "beide") {
        const da = (eigen.aussagenVon.get(n.person) || []).filter((a) => a.feld === n.feld).map((a) => a.wert);
        if (!da.includes(n.bisher)) eigen.einfuegen("aussage", { person_id: n.person, feld: n.feld, wert: n.bisher, gewicht: 2, begruendung: "Bisherige Angabe" });
        if (!da.includes(n.wert)) eigen.einfuegen("aussage", { person_id: n.person, feld: n.feld, wert: n.wert, gewicht: 1, begruendung: `Aus ${herkunft}` });
      } else continue;
      zahl.angaben++;
    }
    const dazu = new Set(personen);
    for (const id of dazu) {
      const { id: weg, angelegt, geaendert, ...p } = fremd.personen.get(id);
      const nr = eigen.einfuegen("person", p);
      karte.set(id, nr);
      zahl.personen++;
    }
    beiwerk(eigen, fremd, dazu, karte);
    eigen.laden();
    const verbinde = (kind, elternteil, art) => { const da = eigen.elternVon.get(kind) || []; if (da.length > 1 || da.some((x) => x.id === elternteil) || eigen.istVorfahre(kind, elternteil)) return; eigen.elternteilVerbinden(kind, elternteil, art); zahl.verbindungen++; };
    const paaren = (a, b, e) => { eigen.einfuegen("partnerschaft", { person_a: a, person_b: b, art: e.art, datum: e.datum, ort: e.ort, ende_datum: e.ende_datum, ende_art: e.ende_art }); zahl.verbindungen++; };
    for (const i of verbindungen) { const n = v.verbindungen[i]; if (n.art === "eltern") verbinde(n.kind, n.elternteil, n.wie); else paaren(n.a, n.b, n.ehe); }
    const fertig = new Set();
    for (const id of dazu) {
      for (const e of fremd.elternVon.get(id) || []) if (karte.has(e.id)) verbinde(karte.get(id), karte.get(e.id), e.art);
      for (const e of fremd.kinderVon.get(id) || []) if (karte.has(e.id)) verbinde(karte.get(e.id), karte.get(id), e.art);
      for (const e of fremd.partnerVon.get(id) || []) if (karte.has(e.partner) && !fertig.has(e.id)) { fertig.add(e.id); paaren(karte.get(e.person_a), karte.get(e.person_b), e); }
    }
  });
  return zahl;
}
