/* Familienquiz: Fragen aus den eingetragenen Daten, allein oder reihum. */
import { vorfahrenAbstand } from "./fragen.js";
import { verwandtschaft } from "./klug.js";
import { esc, vollname } from "./text.js";

const mischen = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const kernort = (o) => o.replace(/\s*\(.*\)$/, "");
const WORTE = { m: ["Vater", "Großvater", "Urgroßvater", "Ururgroßvater", "Onkel", "Großonkel", "Bruder", "Cousin", "Sohn", "Schwager"], w: ["Mutter", "Großmutter", "Urgroßmutter", "Ururgroßmutter", "Tante", "Großtante", "Schwester", "Cousine", "Tochter", "Schwägerin"] };

/** Nahe Familie: Vorfahren mit ihren Kindern, dazu Partner und Kinder der Ausgangsperson. */
export function kreis(baum, mitte, tiefe) {
  const ids = new Set([mitte]);
  for (const [id, n] of vorfahrenAbstand(baum, mitte)) if (n <= tiefe) { ids.add(id); if (n < tiefe || n === 1) for (const k of baum.kinderVon.get(id) || []) ids.add(k.id); }
  for (const e of baum.partnerVon.get(mitte) || []) ids.add(e.partner);
  for (const k of baum.kinderVon.get(mitte) || []) ids.add(k.id);
  return [...ids].filter((id) => baum.personen.get(id).vorname);
}

/** Alle möglichen Fragen; jede hat genau eine richtige und drei sicher falsche Antworten. */
export function quizfragen(baum, mitte, tiefe) {
  const ids = kreis(baum, mitte, tiefe);
  const P = (id) => baum.personen.get(id);
  const name = (id) => vollname(P(id));
  const wer = (id) => { const j = baum.geburtsjahr(id); return j ? `${name(id)} (Jahrgang ${j})` : name(id); };
  const lebt = (id) => baum.moeglicherweiseLebend(id);
  const l = [];
  const dazu = (art, frage, richtig, falsch, person, mehr = {}) => { const f = [...new Set(falsch.filter((x) => x && x !== richtig))].slice(0, 3); if (richtig && f.length === 3) l.push({ art, frage, richtig, antworten: mischen([richtig, ...f]), person, ...mehr }); };
  const orte = mischen([...new Set(ids.flatMap((id) => [P(id).geburt_ort, P(id).tod_ort]).filter(Boolean).map(kernort))]);
  // Nur Berufe von Menschen gleichen Geschlechts, sonst verrät die Endung die Antwort.
  const berufe = (g) => [...new Set([...baum.personen.values()].filter((p) => p.beruf && p.geschlecht === g).map((p) => p.beruf))];
  const berufeJe = { m: berufe("m"), w: berufe("w") };
  for (const id of ids) {
    const p = P(id), j = baum.geburtsjahr(id);
    const [vater, mutter] = baum.elternplaetze(id);
    for (const [e, g, wort] of [[vater, "m", "der Vater"], [mutter, "w", "die Mutter"]]) if (e && P(e).geschlecht === g && P(e).vorname) {
      const nah = ids.filter((x) => P(x).geschlecht === g && x !== e && x !== id && !(baum.elternVon.get(id) || []).some((y) => y.id === x)).sort((a, b) => Math.abs((baum.geburtsjahr(a) ?? 0) - (baum.geburtsjahr(e) ?? 0)) - Math.abs((baum.geburtsjahr(b) ?? 0) - (baum.geburtsjahr(e) ?? 0))).slice(0, 7);
      dazu("eltern", `Wie ${lebt(e) ? "heißt" : "hieß"} ${wort} von ${wer(id)}?`, name(e), mischen(nah.map(name)), e);
    }
    if (p.beruf && berufeJe[p.geschlecht]) dazu("beruf", `Was ${lebt(id) ? "ist" : "war"} ${wer(id)} von Beruf?`, p.beruf, mischen(berufeJe[p.geschlecht].filter((b) => !b.toLowerCase().includes(p.beruf.toLowerCase()) && !p.beruf.toLowerCase().includes(b.toLowerCase()))), id);
    if (p.geburt_ort) dazu("ort", `Wo wurde ${wer(id)} geboren?`, kernort(p.geburt_ort), orte, id);
    if (j && /^(\d{1,2}\.\d{1,2}\.)?\d{4}$/.test(p.geburt_datum)) { const heute = new Date().getFullYear(); dazu("jahr", `In welchem Jahr wurde ${name(id)} geboren?`, String(j), mischen([-14, -9, -6, -4, 4, 7, 10, 13].map((d) => j + d).filter((x) => x <= heute)).map(String), id); }
    if (id !== mitte) {
      const v = verwandtschaft(baum, mitte, id)?.wort;
      if (WORTE[p.geschlecht]?.includes(v)) dazu("verwandt", `Was ${lebt(id) ? "ist" : "war"} ${wer(id)} für ${name(mitte)}?`, v, mischen(WORTE[p.geschlecht]), id);
    }
    const bild = baum.portraetVon.get(id);
    if (bild) dazu("bild", "Wer ist auf diesem Bild?", name(id), mischen(ids.filter((x) => x !== id && P(x).geschlecht === p.geschlecht && baum.portraetVon.get(x) !== bild)).map(name), id, { bild });
    for (const e of baum.partnerVon.get(id) || []) if (e.art === "Ehe" && e.ort && e.person_a === id && P(e.partner).vorname && (baum.partnerVon.get(id) || []).filter((x) => x.partner === e.partner).length === 1) dazu("hochzeit", `Wo haben ${name(id)} und ${name(e.partner)} geheiratet?`, kernort(e.ort), orte, id);
  }
  const mitJahr = mischen(ids.filter((id) => baum.geburtsjahr(id)));
  for (let i = 0; i + 4 <= mitJahr.length; i += 4) {
    const vier = mitJahr.slice(i, i + 4).sort((a, b) => baum.geburtsjahr(a) - baum.geburtsjahr(b));
    if (baum.geburtsjahr(vier[1]) - baum.geburtsjahr(vier[0]) >= 3 && new Set(vier.map(name)).size === 4) dazu("zuerst", "Wer von diesen vieren wurde zuerst geboren?", name(vier[0]), vier.slice(1).map(name), vier[0]);
  }
  return l;
}

/** Abwechslungsreiche Auswahl: jede Fragenart kommt reihum dran, keine Person zu oft. */
export function auswaehlen(alle, anzahl) {
  const je = new Map();
  for (const f of mischen(alle)) je.set(f.art, [...(je.get(f.art) || []), f]);
  const aus = [], personen = new Map();
  for (const grenze of [1, 2, 99]) for (let weiter = true; weiter && aus.length < anzahl;) {
    weiter = false;
    for (const l of mischen([...je.values()])) {
      const i = l.findIndex((f) => (personen.get(f.person) || 0) < grenze && !aus.some((x) => x.frage === f.frage && x.richtig === f.richtig));
      if (i < 0 || aus.length >= anzahl) continue;
      const [f] = l.splice(i, 1);
      personen.set(f.person, (personen.get(f.person) || 0) + 1);
      aus.push(f);
      weiter = true;
    }
  }
  return mischen(aus);
}

export function quiz(k) {
  const { z, melden } = k;
  let s = null, stand = null, namen = "", tiefe = 3;
  const punkte = (n) => `${n} ${n === 1 ? "Punkt" : "Punkte"}`;

  function html() {
    if (s && stand !== z.baum) s = null;
    if (!s) return `<p>Wer kennt die Familie am besten? Zehn Fragen zu Eltern, Berufen, Orten und Bildern, alle aus deinem Stammbaum. Allein oder reihum am Kaffeetisch.</p>
      <form data-form="quiz" class="sb-rechner"><label class="sb-feld">Wer spielt mit?<input name="namen" value="${esc(namen)}" placeholder="z. B. Oma, Paul, Mia" autocomplete="off"></label><p class="sb-leise sb-klein">Namen mit Komma trennen, bis zu acht. Leer lassen, wenn du allein spielst.</p>
      <label class="sb-feld">Schwierigkeit<select name="tiefe">${[[2, "Leicht, bis zu den Großeltern"], [3, "Mittel, bis zu den Urgroßeltern"], [5, "Schwer, fünf Generationen"]].map(([w, t]) => `<option value="${w}"${w === tiefe ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt">Quiz starten</button></div></form>`;
    if (s.nr >= s.fragen.length) {
      const l = [...s.spieler].sort((a, b) => b.punkte - a.punkte), je = s.fragen.length / s.spieler.length;
      const sieger = l.filter((x) => x.punkte === l[0].punkte);
      return `<section class="sb-interview"><p class="sb-interviewfrage">${l.length === 1 ? `${l[0].punkte} von ${je} richtig` : sieger.length > 1 ? `Gleichstand: ${sieger.map((x) => esc(x.name)).join(" und ")}` : `${esc(l[0].name)} gewinnt`}</p>
        ${l.length > 1 ? `<ol class="sb-rang">${l.map((x) => `<li><b>${esc(x.name)}</b> ${x.punkte} von ${je}</li>`).join("")}</ol>` : ""}<div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-quiz="nochmal">Noch eine Runde</button><button class="sb-knopf" data-quiz="ende">Beenden</button></div></section>`;
    }
    const f = s.fragen[s.nr], dran = s.spieler[s.nr % s.spieler.length];
    const klasse = (a) => (s.wahl === null ? "" : a === f.richtig ? " ist-richtig" : a === s.wahl ? " ist-falsch" : " ist-aus");
    return `<section class="sb-interview sb-quiz"><p class="sb-leise">Frage ${s.nr + 1} von ${s.fragen.length}${s.spieler.length > 1 ? `, <b>${esc(dran.name)}</b> ist dran` : ""}</p>
      ${f.bild ? `<img class="sb-quizbild" src="${k.bildadresse(f.bild, "daten") || k.bildadresse(f.bild, "vorschau")}" alt="Porträt zur Frage">` : ""}<p class="sb-interviewfrage">${esc(f.frage)}</p>
      <div class="sb-antworten">${f.antworten.map((a, i) => `<button class="sb-quizantwort${klasse(a)}" data-quiz="antwort" data-wert="${i}"${s.wahl === null ? "" : " disabled"}>${esc(a)}${s.wahl !== null && a === f.richtig ? "<span>richtig</span>" : s.wahl === a ? "<span>leider nein</span>" : ""}</button>`).join("")}</div>
      <div class="sb-knoepfe" aria-live="polite">${s.wahl === null ? "" : `<button class="sb-knopf sb-knopf--haupt" data-quiz="weiter">${s.nr + 1 < s.fragen.length ? "Nächste Frage" : "Ergebnis zeigen"}</button><button class="sb-knopf" data-person="${f.person}">${esc(vollname(k.person(f.person)))} ansehen</button>`}<button class="sb-link" data-quiz="ende">Abbrechen</button></div>
      ${s.spieler.length > 1 ? `<p class="sb-leise">${s.spieler.map((x) => `${esc(x.name)}: ${punkte(x.punkte)}`).join(", ")}</p>` : ""}</section>`;
  }
  function starten() {
    const spieler = namen.split(",").map((n) => n.trim()).filter(Boolean).slice(0, 8);
    if (!spieler.length) spieler.push("Du");
    const alle = quizfragen(z.baum, z.mitte, tiefe);
    const soll = spieler.length === 1 ? 10 : spieler.length * Math.max(2, Math.ceil(10 / spieler.length));
    const l = auswaehlen(alle, soll);
    const passt = Math.floor(l.length / spieler.length) * spieler.length;
    if (passt < Math.max(4, spieler.length)) { melden("Für ein Quiz fehlen noch Angaben. Trage bei Eltern und Großeltern Orte, Jahre und Berufe ein oder wähle eine höhere Schwierigkeit."); return; }
    s = { spieler: spieler.map((name) => ({ name, punkte: 0 })), fragen: l.slice(0, passt), nr: 0, wahl: null };
    stand = z.baum;
  }
  return {
    html, nach() {}, feld: () => false,
    absenden(form) { const w = new FormData(form); namen = w.get("namen"); tiefe = Number(w.get("tiefe")); starten(); k.auffrischen(); },
    klick(d) {
      if (d.quiz === "antwort") { if (s.wahl !== null) return; const f = s.fragen[s.nr]; s.wahl = f.antworten[Number(d.wert)]; if (s.wahl === f.richtig) s.spieler[s.nr % s.spieler.length].punkte++; }
      else if (d.quiz === "weiter") { s.nr++; s.wahl = null; }
      else if (d.quiz === "nochmal") starten();
      else s = null;
      k.auffrischen();
      document.querySelector(d.quiz === "antwort" ? "[data-quiz=weiter]" : ".sb-quizantwort")?.focus({ preventScroll: true });
    }
  };
}
