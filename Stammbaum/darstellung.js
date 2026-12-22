/*
 * Zeichnet den Stammbaum. Jede Darstellung liefert { html, breite, hoehe, mitteX, mitteY, ids };
 * Knotenbäume liefern zusätzlich knoten und linien, damit sich Knoten verschieben lassen.
 */
import { jahr, zeitraum } from "./daten.js";
import { verbindungsweg } from "./klug.js";
import { ehelicherName, esc, geborene, hatEhename, kuerzen, langname, lebenszeit, mehrzahl, paarzeichen, vollname } from "./text.js";

export const DARSTELLUNGEN = {
  vorfahren: "Vorfahren", nachfahren: "Nachfahren", sanduhr: "Sanduhr", klassisch: "Klassisch", familie: "Ganze Familie",
  faecher: "Fächer", kreis: "Kreis", zeitleiste: "Zeitleiste", orte: "Orte", liste: "Ahnenliste", netz: "Netzwerk", verbindung: "Verbindung"
};
export const STILE = { haus: "Wie die Oberfläche", nacht: "Nacht", papier: "Papier", urkunde: "Urkunde", kontrast: "Schwarz-Weiß" };
export const LINIENARTEN = { eckig: "Eckig", rund: "Geschwungen", gerade: "Gerade" };
export const FARBEN = { ohne: "Keine", linien: "Großelternlinien", geschlecht: "Geschlecht", quellen: "Quellenlage" };
/** Darstellungen aus einzelnen Knoten, die man anordnen kann. */
export const VERSCHIEBBAR = new Set(["vorfahren", "nachfahren", "sanduhr", "klassisch", "familie", "netz", "verbindung"]);

const B = 210, H = 64, H_GEB = 81, PLATZ_H = 34, LUECKE = 56, RAND = 20, KOPF = 60, PUNKT = 26;
const HOECHSTENS = 600; // Personen in „Ganze Familie“; darüber wird der Browser zäh
const AHNEN = ["Ausgangsperson", "Eltern", "Großeltern", "Urgroßeltern", "Ururgroßeltern"];
const NACHKOMMEN = ["Ausgangsperson", "Kinder", "Enkel", "Urenkel", "Ururenkel"];
const wurzel = (z) => z.teil ?? z.mitte;

/** Kurzform für enge Stellen: „1841–1910“, „* 1841“ oder „† 1910“. */
function lebensjahre(baum, id) {
  const [g, t] = [baum.geburtsjahr(id), baum.todesjahr(id)];
  return g && t ? `${g}–${t}` : g ? `* ${g}` : t ? `† ${t}` : "";
}

/** Kekulé-Nummer der Teilbaumwurzel, damit Nummern auch im Teilbaum zur Ausgangsperson passen. */
export function kekule(baum, von, ziel) {
  let ebene = [[von, 1n]];
  const gesehen = new Set();
  while (ebene.length) {
    const naechste = [];
    for (const [id, nr] of ebene) {
      if (id === ziel) return nr;
      if (gesehen.has(id)) continue;
      gesehen.add(id);
      baum.elternplaetze(id).forEach((e, i) => e && naechste.push([e, nr * 2n + BigInt(i)]));
    }
    ebene = naechste;
  }
  return null;
}

/* ---------- Knotenbäume ---------- */

const eingeklappt = (z, seite, id) => z.zu?.has(`${seite}${id}`);

const ahnenKinder = (baum, z) => (k, ebene) => {
  if (!k.id) return [];
  const plaetze = baum.elternplaetze(k.id).map((id) => (id && k.pfad.includes(id) ? null : id));
  if (plaetze.some(Boolean)) k.falt = "a";
  if (ebene + 1 >= z.tiefe || eingeklappt(z, "a", k.id)) { k.verdeckt = plaetze.some(Boolean); return []; }
  return plaetze.map((id, i) => ({ id, nr: k.nr && k.nr * 2n + BigInt(i), pfad: [...k.pfad, id], kind: k.id, rolle: i ? "mutter" : "vater", ast: ebene === 0 ? [i ? 2 : 0, i ? 3 : 1] : ebene === 1 ? [k.ast[i], k.ast[i]] : k.ast }))
    .filter((n) => n.id || !z.export);
};

/** Zwischen Eltern und Kindern steht je Beziehung ein eigener Knoten, so bleiben mehrere Ehen unterscheidbar. */
const nachfahrenKinder = (baum, z) => (k, ebene) => {
  if (k.familie) return k.familie.kinder.filter((c) => !k.pfad.includes(c.id)).map((c) => ({ id: c.id, pfad: [...k.pfad, c.id] }));
  const familien = baum.familien(k.id);
  if (familien.length) k.falt = "n";
  if (eingeklappt(z, "n", k.id)) { k.verdeckt = familien.length > 0; return []; }
  const letzte = ebene / 2 + 1 >= z.tiefe;
  return familien.map((f) => ({ familie: letzte ? { ...f, kinder: [] } : f, elter: k.id, pfad: k.pfad }));
};

/**
 * Ordnet einen Baum an; jeder Zweig bekommt nur so viel Platz, wie er braucht.
 * Ergebnis sind Koordinaten relativ zur Wurzel: `tief` entlang der Generationen, `quer` als Knotenmitte.
 */
function anordnen(baum, start, folgende, { hoch = false } = {}) {
  const knoten = [];
  const linien = [];
  const abstand = hoch ? 20 : 14;
  let ende = 0;
  const setze = (k, ebene) => {
    k.ebene = ebene;
    k.b = B;
    k.h = !k.id ? PLATZ_H : hatEhename(baum.personen.get(k.id)) ? H_GEB : H;
    const mass = hoch ? k.b : k.h;
    const zweige = folgende(k, ebene);
    knoten.push(k);
    if (!zweige.length) {
      k.quer = ende + mass / 2;
      ende += mass + abstand;
      return;
    }
    const anfang = ende;
    zweige.forEach((n) => setze(n, ebene + 1));
    k.quer = Math.max(anfang + mass / 2, (zweige[0].quer + zweige[zweige.length - 1].quer) / 2);
    ende = Math.max(ende, k.quer + mass / 2 + abstand);
    for (const n of zweige) linien.push({ von: k, nach: n });
  };
  setze(start, 0);
  const null0 = start.quer;
  for (const k of knoten) k.quer -= null0;
  return { knoten, linien };
}

/** Legt Generationen waagerecht (dx) oder senkrecht (dy) aus. */
function auslegen(plan, { dx = 0, dy = 0 }) {
  for (const k of plan.knoten) {
    k.x = dx ? k.ebene * dx - k.b / 2 : k.quer - k.b / 2;
    k.y = dy ? k.ebene * dy - k.h / 2 : k.quer - k.h / 2;
  }
  return plan;
}

const spaltenkopf = (x, text, zahl = "") => ({ x, text, zahl });

function ahnenplan(baum, z, hoch = false) {
  const id = wurzel(z);
  const plan = auslegen(anordnen(baum, { id, nr: kekule(baum, z.mitte, id), pfad: [id] }, ahnenKinder(baum, z), { hoch }), hoch ? { dy: -150 } : { dx: B + LUECKE });
  const ebenen = Math.max(...plan.knoten.map((k) => k.ebene)) + 1;
  plan.koepfe = Array.from({ length: ebenen }, (_, i) => spaltenkopf(i * (B + LUECKE) - B / 2, i ? AHNEN[i] || `${i + 1}. Generation` : kopfText(z), i ? `${plan.knoten.filter((k) => k.id && k.ebene === i).length} von ${(2 ** i).toLocaleString("de-DE")} bekannt` : ""));
  return plan;
}
const kopfText = (z) => (z.teil ? "Teilbaum ab hier" : "Ausgangsperson");

function nachfahrenplan(baum, z, { hoch = false, links = false } = {}) {
  const id = wurzel(z);
  const plan = auslegen(anordnen(baum, { id, pfad: [id] }, nachfahrenKinder(baum, z), { hoch }), hoch ? { dy: 105 } : { dx: links ? -(B + LUECKE) : B + LUECKE });
  const ebenen = Math.max(...plan.knoten.map((k) => k.ebene)) + 1;
  plan.koepfe = Array.from({ length: ebenen }, (_, i) => {
    const x = (links ? -1 : 1) * i * (B + LUECKE) - B / 2;
    if (i % 2) return spaltenkopf(x, "Beziehungen");
    return spaltenkopf(x, i ? NACHKOMMEN[i / 2] || `${i / 2 + 1}. Generation` : kopfText(z), i ? mehrzahl(plan.knoten.filter((k) => k.id && k.ebene === i).length, "Person", "Personen") : "");
  });
  return plan;
}

/** Vorfahren auf der einen, Nachfahren auf der anderen Seite; die Wurzel steht in der Mitte. */
function doppelplan(baum, z, hoch) {
  const ahnen = ahnenplan(baum, z, hoch);
  const nach = nachfahrenplan(baum, z, { hoch, links: !hoch });
  const [a, n] = [ahnen, nach].map((p) => p.knoten.find((k) => k.ebene === 0));
  a.falt2 = n.falt;
  a.verdeckt2 = n.verdeckt;
  return {
    knoten: [...ahnen.knoten, ...nach.knoten.filter((k) => k !== n)],
    linien: [...ahnen.linien, ...nach.linien.map((l) => (l.von === n ? { von: a, nach: l.nach } : l))],
    koepfe: hoch ? [] : [...ahnen.koepfe, ...nach.koepfe.slice(1)]
  };
}

/**
 * Alle Verwandten und Angeheirateten in Generationsreihen. Paare stehen nebeneinander, Reihenfolge und
 * Position werden wiederholt an Eltern und Kindern ausgerichtet, damit sich wenige Linien kreuzen.
 */
function familienplan(baum, z, nur = null) {
  const start = wurzel(z);
  const ebene = new Map([[start, 0]]);
  const schlange = [start];
  let mehr = false;
  for (let i = 0; i < schlange.length; i++) {
    const id = schlange[i];
    const e = ebene.get(id);
    const nachbarn = [
      ...(baum.partnerVon.get(id) || []).map((x) => [x.partner, e]),
      ...(eingeklappt(z, "a", id) ? [] : (baum.elternVon.get(id) || []).map((x) => [x.id, e - 1])),
      ...(eingeklappt(z, "n", id) ? [] : (baum.kinderVon.get(id) || []).map((x) => [x.id, e + 1]))
    ];
    for (const [n, stufe] of nachbarn) {
      if (ebene.has(n) || (nur ? !nur.has(n) : Math.abs(stufe) >= z.tiefe)) continue;
      if (ebene.size >= HOECHSTENS) { mehr = true; continue; }
      ebene.set(n, stufe);
      schlange.push(n);
    }
  }
  // Paare bilden Blöcke; wer die meisten Partner hat, steht in der Mitte.
  const blockVon = new Map();
  const reihen = new Map();
  for (const id of schlange) {
    if (blockVon.has(id)) continue;
    const glieder = new Set([id]);
    const offen = [id];
    while (offen.length) for (const p of baum.partnerVon.get(offen.pop()) || []) if (ebene.get(p.partner) === ebene.get(id) && !glieder.has(p.partner)) { glieder.add(p.partner); offen.push(p.partner); }
    const mitte = [...glieder].sort((a, b) => (baum.partnerVon.get(b)?.length || 0) - (baum.partnerVon.get(a)?.length || 0))[0];
    const folge = [mitte];
    const andere = [...glieder].filter((g) => g !== mitte);
    if (andere.length === 1) baum.personen.get(mitte).geschlecht === "w" ? folge.unshift(andere[0]) : folge.push(andere[0]);
    else andere.forEach((g, i) => (i % 2 ? folge.push(g) : folge.unshift(g)));
    const block = { folge, breite: folge.length * (B + 30) + 14, x: 0, ziel: 0 };
    folge.forEach((g) => blockVon.set(g, block));
    const stufe = ebene.get(id);
    if (!reihen.has(stufe)) reihen.set(stufe, []);
    reihen.get(stufe).push(block);
  }
  const ortVon = (id) => { const b = blockVon.get(id); return b.x + (b.folge.indexOf(id) - (b.folge.length - 1) / 2) * (B + 30); };
  const versatz = (id) => { const b = blockVon.get(id); return (b.folge.indexOf(id) - (b.folge.length - 1) / 2) * (B + 30); };
  for (const reihe of reihen.values()) { let x = 0; for (const b of reihe) { b.x = x + b.breite / 2; x += b.breite; } }
  /** Kleinste Verschiebung ohne Überlappung bei fester Reihenfolge (Pool-Adjacent-Violators). */
  const setzen = (reihe) => {
    const pools = [];
    let vorlauf = 0;
    for (const b of reihe) {
      b.vor = vorlauf + b.breite / 2;
      vorlauf += b.breite;
      let pool = { summe: b.ziel - b.vor, n: 1, teile: [b] };
      while (pools.length && pools[pools.length - 1].summe / pools[pools.length - 1].n > pool.summe / pool.n) {
        const v = pools.pop();
        pool = { summe: v.summe + pool.summe, n: v.n + pool.n, teile: [...v.teile, ...pool.teile] };
      }
      pools.push(pool);
    }
    for (const p of pools) for (const b of p.teile) b.x = p.summe / p.n + b.vor;
  };
  const stufen = [...reihen.keys()].sort((a, b) => a - b);
  const mittel = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  for (let runde = 0; runde < 24; runde++) {
    const abwaerts = runde % 2 === 0;
    for (const s of abwaerts ? stufen : [...stufen].reverse()) {
      const reihe = reihen.get(s);
      for (const b of reihe) {
        const ziele = [];
        for (const id of b.folge) {
          const oben = (baum.elternVon.get(id) || []).filter((e) => ebene.has(e.id)).map((e) => ortVon(e.id));
          const unten = (baum.kinderVon.get(id) || []).filter((k) => ebene.has(k.id)).map((k) => ortVon(k.id));
          if (oben.length && (abwaerts || runde > 15)) ziele.push(mittel(oben) - versatz(id));
          if (unten.length && (!abwaerts || runde > 15)) ziele.push(mittel(unten) - versatz(id) / 2);
        }
        b.ziel = ziele.length ? mittel(ziele) : b.x;
      }
      if (runde < 16) reihe.sort((a, b) => a.ziel - b.ziel);
      setzen(reihe);
    }
  }
  const knoten = [];
  const linien = [];
  const null0 = ortVon(start);
  const ZEILE = 178;
  const jePerson = new Map();
  for (const id of schlange) {
    const k = { id, ebene: ebene.get(id) === 0 && id === start ? 0 : 1, b: B, h: hatEhename(baum.personen.get(id)) ? H_GEB : H };
    k.x = ortVon(id) - null0 - B / 2;
    k.y = ebene.get(id) * ZEILE - H / 2;
    if (baum.elternVon.has(id)) { k.falt = "a"; k.verdeckt = eingeklappt(z, "a", id) && baum.elternVon.get(id).some((e) => !ebene.has(e.id)); }
    if (baum.kinderVon.has(id)) { k.falt2 = "n"; k.verdeckt2 = eingeklappt(z, "n", id) && baum.kinderVon.get(id).some((e) => !ebene.has(e.id)); }
    jePerson.set(id, k);
    knoten.push(k);
  }
  const punkte = new Map();
  const punkt = (eltern, ehe) => {
    const schluessel = [...eltern].sort((a, b) => a - b).join("+");
    if (!punkte.has(schluessel)) {
      const karten = eltern.map((e) => jePerson.get(e));
      const unten = Math.max(...karten.map((k) => k.y + k.h));
      const p = { punkt: schluessel, ehe, b: PUNKT, h: PUNKT, ebene: 1, x: mittel(karten.map((k) => k.x + B / 2)) - PUNKT / 2, y: unten + 12 };
      punkte.set(schluessel, p);
      knoten.push(p);
      karten.forEach((k) => linien.push({ von: k, nach: p }));
    }
    const p = punkte.get(schluessel);
    if (ehe) p.ehe = ehe;
    return p;
  };
  for (const id of schlange) {
    for (const e of baum.partnerVon.get(id) || []) if (ebene.has(e.partner) && ebene.get(e.partner) === ebene.get(id)) punkt([id, e.partner], e);
    const eltern = (baum.elternVon.get(id) || []).map((e) => e.id).filter((e) => ebene.has(e) && ebene.get(e) < ebene.get(id));
    if (eltern.length && !(eingeklappt(z, "a", id) && eltern.length === 0)) linien.push({ von: punkt(eltern, null), nach: jePerson.get(id) });
  }
  return { knoten, linien, koepfe: [], hinweis: mehr ? `Gezeigt werden ${HOECHSTENS} Personen rund um die Mitte. Klappe Zweige ein oder zeige einen Teilbaum.` : "" };
}

/* ---------- Netzwerk ---------- */

const NETZ_HOECHSTENS = 180;

/**
 * Familie und Bezugspersonen (Paten, Zeugen, Vormünder …) als Netz. Die Lage entsteht durch
 * ein Kräftemodell: Verbundene ziehen sich an, alle anderen stoßen sich ab.
 */
function netzplan(baum, z) {
  const start = wurzel(z);
  const kanten = new Map();
  const kante = (a, b, art, text) => {
    const k = [a, b].sort((x, y) => x - y).join("-") + art;
    if (!kanten.has(k)) kanten.set(k, { a, b, art, texte: [] });
    if (text && !kanten.get(k).texte.includes(text)) kanten.get(k).texte.push(text);
  };
  const nachbarn = (id) => {
    const l = [];
    for (const e of baum.elternVon.get(id) || []) l.push([e.id, "familie", ""]);
    for (const k of baum.kinderVon.get(id) || []) l.push([k.id, "familie", ""]);
    for (const e of baum.partnerVon.get(id) || []) l.push([e.partner, "paar", e.art]);
    for (const { ereignis: e } of baum.ereignisseVon.get(id) || []) for (const b of e.beteiligte) if (b.id !== id) l.push([b.id, "bezug", `${b.rolle === "Hauptperson" ? "" : `${b.rolle}, `}${e.art}`]);
    return l;
  };
  const stufe = new Map([[start, 0]]);
  const schlange = [start];
  let mehr = false;
  for (let i = 0; i < schlange.length; i++) {
    const id = schlange[i];
    if (stufe.get(id) + 1 >= z.tiefe) continue;
    // Bezugspersonen zuerst, sie sind der Zweck dieser Darstellung.
    for (const [n] of nachbarn(id).sort((x, y) => (y[1] === "bezug") - (x[1] === "bezug"))) {
      if (stufe.has(n)) continue;
      if (stufe.size >= NETZ_HOECHSTENS) { mehr = true; continue; }
      stufe.set(n, stufe.get(id) + 1);
      schlange.push(n);
    }
  }
  for (const id of schlange) for (const [n, art, text] of nachbarn(id)) if (stufe.has(n)) kante(id, n, art, text);
  // Sind zwei Personen ein Paar, genügt die Beziehungslinie.
  for (const [k, v] of [...kanten]) {
    const paar = v.art === "bezug" && kanten.get(k.replace(/bezug$/, "paar"));
    if (paar) { paar.texte.push(...v.texte); kanten.delete(k); }
  }
  const index = new Map(schlange.map((id, i) => [id, i]));
  const n = schlange.length;
  // Fester Startplatz auf einer Spirale: gleiche Daten ergeben immer dasselbe Bild.
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { const w = i * 2.39996, r = 70 * Math.sqrt(i); x[i] = r * Math.cos(w) * 1.5; y[i] = r * Math.sin(w); }
  const paare = [...kanten.values()].map((k) => [index.get(k.a), index.get(k.b), k.art === "paar" ? 150 : k.art === "familie" ? 175 : 210]);
  const runden = n > 120 ? 220 : 400;
  for (let r = 0; r < runden; r++) {
    const waerme = 42 * (1 - r / runden) + 0.6;
    const fx = new Float64Array(n), fy = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      // Knoten sind breit und flach, deshalb zählt der senkrechte Abstand mehr.
      const dx = (x[i] - x[j]) / 1.9 || 0.01, dy = y[i] - y[j] || 0.01;
      const d2 = dx * dx + dy * dy;
      const f = Math.min(60, 15000 / d2);
      const d = Math.sqrt(d2);
      fx[i] += (dx / d) * f; fy[i] += (dy / d) * f; fx[j] -= (dx / d) * f; fy[j] -= (dy / d) * f;
    }
    for (const [a, b, laenge] of paare) {
      const dx = x[b] - x[a], dy = (y[b] - y[a]) * 1.5;
      const d = Math.hypot(dx, dy) || 1;
      const f = (d - laenge) * 0.09;
      fx[a] += (dx / d) * f; fy[a] += (dy / d) * f; fx[b] -= (dx / d) * f; fy[b] -= (dy / d) * f;
    }
    for (let i = 0; i < n; i++) { const f = Math.hypot(fx[i], fy[i]) || 1, s = Math.min(f, waerme) / f; x[i] += (fx[i] - x[i] * 0.012) * s; y[i] += (fy[i] - y[i] * 0.02) * s; }
  }
  // Zum Schluss Überlappungen auflösen: immer in der Richtung, in der weniger zu schieben ist.
  for (let r = 0, eng = true; eng && r < 300; r++) {
    eng = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = x[j] - x[i], dy = y[j] - y[i];
      const zx = 194 - Math.abs(dx), zy = 74 - Math.abs(dy);
      if (zx <= 0.5 || zy <= 0.5) continue;
      eng = true;
      if (zx < zy * 1.6) { const s = (zx / 2) * (dx < 0 ? -1 : 1); x[i] -= s; x[j] += s; } else { const s = (zy / 2) * (dy < 0 ? -1 : 1); y[i] -= s; y[j] += s; }
    }
  }
  const grad = new Map();
  for (const k of kanten.values()) if (k.art === "bezug") for (const id of [k.a, k.b]) grad.set(id, (grad.get(id) || 0) + 1);
  const knoten = schlange.map((id, i) => ({ id, netz: true, grad: grad.get(id) || 0, ebene: i ? 1 : 0, b: 168, h: 42, x: x[i] - x[0] - 84, y: y[i] - y[0] - 21 }));
  const jeId = new Map(knoten.map((k) => [k.id, k]));
  return {
    knoten, koepfe: [], linienart: "mitte",
    linien: [...kanten.values()].map((k) => ({ von: jeId.get(k.a), nach: jeId.get(k.b), art: `netz-${k.art}`, titel: `${vollname(baum.personen.get(k.a))} und ${vollname(baum.personen.get(k.b))}: ${k.texte.filter(Boolean).join("; ") || "Eltern und Kind"}` })),
    hinweis: mehr ? `Gezeigt werden die nächsten ${NETZ_HOECHSTENS} Personen.` : grad.size ? "" : "Noch gibt es hier nur Familie. Trage bei Ereignissen Paten, Zeugen oder Vormünder ein, dann wächst das Netz.",
    legende: [["netz-familie", "Eltern und Kind"], ["netz-paar", "Beziehung"], ["netz-bezug", "Pate, Zeuge und andere"]]
  };
}

/** Nur der Weg zwischen zwei Personen. */
function verbindungsplan(baum, z) {
  const start = wurzel(z);
  const ziel = baum.personen.has(z.ziel) ? z.ziel : start;
  const weg = verbindungsweg(baum, start, ziel);
  const plan = familienplan(baum, { ...z, zu: new Set() }, weg ? weg.ids : new Set([start]));
  for (const k of plan.knoten) { k.falt = k.falt2 = null; k.aufWeg = weg?.weg.includes(k.id); }
  return plan;
}

/* ---------- Linien und Knoten zeichnen ---------- */

/** Verbindet zwei Knoten an den passenden Seiten, auch wenn sie von Hand verschoben wurden. */
export function linienpfad(a, b, art, hoch) {
  const mitte = (k) => [k.x + k.b / 2, k.y + k.h / 2];
  const [[ax, ay], [bx, by]] = [mitte(a), mitte(b)];
  if (art === "mitte") return `M${Math.round(ax)} ${Math.round(ay)}L${Math.round(bx)} ${Math.round(by)}`; // Netz: Karten liegen über den Linien
  const nebeneinander = b.x >= a.x + a.b || b.x + b.b <= a.x;
  const uebereinander = b.y >= a.y + a.h || b.y + b.h <= a.y;
  const senkrecht = hoch ? uebereinander : !nebeneinander && uebereinander;
  const f = (n) => Math.round(n * 10) / 10;
  if (senkrecht) {
    const [y1, y2] = by > ay ? [a.y + a.h, b.y] : [a.y, b.y + b.h];
    const m = (y1 + y2) / 2;
    if (art === "rund") return `M${f(ax)} ${f(y1)}C${f(ax)} ${f(m)} ${f(bx)} ${f(m)} ${f(bx)} ${f(y2)}`;
    if (art === "gerade") return `M${f(ax)} ${f(y1)}L${f(bx)} ${f(y2)}`;
    return `M${f(ax)} ${f(y1)}V${f(m)}H${f(bx)}V${f(y2)}`;
  }
  const [x1, x2] = bx > ax ? [a.x + a.b, b.x] : [a.x, b.x + b.b];
  const m = (x1 + x2) / 2;
  if (art === "rund") return `M${f(x1)} ${f(ay)}C${f(m)} ${f(ay)} ${f(m)} ${f(by)} ${f(x2)} ${f(by)}`;
  if (art === "gerade") return `M${f(x1)} ${f(ay)}L${f(x2)} ${f(by)}`;
  return `M${f(x1)} ${f(ay)}H${f(m)}V${f(by)}H${f(x2)}`;
}

function knotenfarbe(baum, z, k) {
  if (z.farben === "linien") return k.ast && k.ast[0] === k.ast[1] ? `var(--linie${k.ast[0]})` : k.ast ? `var(--${k.ast[0] === 0 ? "vater" : "mutter"})` : "";
  if (z.farben === "geschlecht") return { m: "var(--vater)", w: "var(--mutter)" }[baum.personen.get(k.id).geschlecht] || "";
  if (z.farben === "quellen") return baum.quellenzahl.get(k.id) ? "var(--belegt)" : "var(--unbelegt)";
  return "";
}

/** Bei hervorgehobenen Abfragetreffern treten alle anderen zurück. */
const matt = (z, id) => (z.treffer ? (z.treffer.has(id) ? " ist-treffer" : " ist-matt") : "");

function karte(baum, z, k, stil, bild) {
  const { id, nr } = k;
  const p = baum.personen.get(id);
  const klassen = ["sb-karte", nr && "hat-nr", bild && "hat-bild", id === z.gewaehlt && "ist-gewaehlt", id === z.mitte && "ist-mitte"].filter(Boolean).join(" ");
  const farbe = knotenfarbe(baum, z, k);
  if (k.netz) return `<button class="sb-netzknoten${id === z.gewaehlt ? " ist-gewaehlt" : ""}${id === z.mitte ? " ist-mitte" : ""}${k.grad > 2 ? " ist-wichtig" : ""}${matt(z, id)}" style="${stil}${farbe ? `;background:${farbe}` : ""}" data-person="${id}" data-knoten="${k.schluessel}" title="${esc([langname(p), k.grad && mehrzahl(k.grad, "Bezug", "Bezüge")].filter(Boolean).join(", "))}"><b>${esc(ehelicherName(p))}</b><span>${esc(lebensjahre(baum, id)) || "ohne Jahr"}</span></button>`;
  return `<button class="${klassen}${matt(z, id)}" style="${stil}${farbe ? `;background:${farbe}` : ""}" data-person="${id}" data-knoten="${k.schluessel}" title="${esc(langname(p))}">${bild ? `<img src="${bild}" alt="" draggable="false">` : ""}<b>${esc(ehelicherName(p))}</b>${geborene(p) ? `<span>${esc(geborene(p))}</span>` : ""}<span>${esc(bild ? lebensjahre(baum, id) : lebenszeit(p)) || "Keine Lebensdaten"}</span><span>${esc(p.geburt_ort || p.taufe_ort || p.beruf)}</span>${nr ? `<i title="Kekulé-Nummer ${nr}">${nr}</i>` : ""}</button>`;
}

function beziehungstext(baum, ehe, partner) {
  const ende = jahr(ehe?.ende_datum);
  const zeit = ehe?.beginn ? `${ehe.beginn}${ende ? `–${ende}` : ""}` : ende ? `bis ${ende}` : "";
  const titel = [ehe?.art, partner && langname(baum.personen.get(partner)), ehe?.datum, ehe?.ende_art && `${ehe.ende_art}${ehe.ende_datum ? ` ${ehe.ende_datum}` : ""}`].filter(Boolean).join(", ");
  return { zeit, titel };
}

function knotenHtml(baum, z, k, hilfen) {
  const stil = `left:${k.x}px;top:${k.y}px${k.id && !k.netz && k.h !== H ? `;height:${k.h}px` : ""}`;
  if (k.punkt) {
    const { titel } = beziehungstext(baum, k.ehe);
    return `<span class="sb-punkt" style="${stil}" data-knoten="${k.schluessel}" title="${esc(titel || "Gemeinsame Kinder")}">${k.ehe ? paarzeichen(k.ehe) : "•"}</span>`;
  }
  if (k.familie) {
    const { ehe, partner } = k.familie;
    if (!partner) return `<span class="sb-paarknoten" style="${stil}" data-knoten="${k.schluessel}">Anderer Elternteil unbekannt</span>`;
    const { zeit, titel } = beziehungstext(baum, ehe, partner);
    return `<button class="sb-paarknoten" style="${stil}" data-person="${partner}" data-knoten="${k.schluessel}" title="${esc(titel)}">${ehe ? paarzeichen(ehe) : "⚯"} ${esc(langname(baum.personen.get(partner)))}${zeit ? ` <small>${zeit}</small>` : ""}</button>`;
  }
  if (!k.id) return `<button class="sb-platz" style="${stil}" data-knoten="${k.schluessel}" data-ergaenze="${k.rolle}" data-id="${k.kind}">${k.rolle === "vater" ? "Vater" : "Mutter"} von ${esc(baum.personen.get(k.kind).vorname || "unbekannt")} ergänzen</button>`;
  return karte(baum, z, k, stil, hilfen.portraet(k.id));
}

/** Klappknopf an der Seite, auf der die Verwandten hängen. */
function faltknopf(z, k, seite, verdeckt, form) {
  const nachfahr = seite === "n";
  const ort = form === "klassisch" || form === "familie"
    ? [k.x + (form === "familie" && nachfahr ? 22 : k.b / 2) - 9, nachfahr ? k.y + k.h - 9 : k.y - 9]
    : [form === "sanduhr" && nachfahr ? k.x - 9 : k.x + k.b - 9, k.y + k.h / 2 - 9];
  const text = `${nachfahr ? "Nachfahren" : "Vorfahren"} ${verdeckt ? "ausklappen" : "einklappen"}`;
  return `<button class="sb-falt${verdeckt ? " ist-zu" : ""}" style="left:${ort[0]}px;top:${ort[1]}px" data-falt="${seite}${k.id}" data-an="${k.schluessel}" aria-label="${text}" title="${text}">${verdeckt ? "+" : "−"}</button>`;
}

function knotenbaum(baum, z, plan, hilfen) {
  const { knoten, linien, koepfe } = plan;
  const hoch = ["klassisch", "familie", "verbindung"].includes(z.form);
  const linienart = plan.linienart || z.linien;
  // Eindeutige, dauerhafte Schlüssel: Beim Ahnenschwund kommt eine Person mehrfach vor.
  const zaehler = new Map();
  for (const k of knoten) {
    const grund = k.punkt ? `e${k.punkt}` : k.familie ? `f${k.elter}-${k.familie.ehe?.id ?? `k${k.familie.partner ?? 0}`}` : k.id ? `p${k.id}` : `${k.rolle[0]}${k.kind}`;
    const n = zaehler.get(grund) || 0;
    zaehler.set(grund, n + 1);
    k.schluessel = n ? `${grund}.${n}` : grund;
  }
  const minKopf = koepfe.length ? Math.min(...koepfe.map((k) => k.x)) : Infinity;
  const versatz = z.anordnung || {};
  for (const k of knoten) { const v = versatz[k.schluessel]; if (v) { k.x += v[0]; k.y += v[1]; } }
  const dx = RAND - Math.min(minKopf, ...knoten.map((k) => k.x));
  const dy = (koepfe.length ? KOPF : RAND + 8) - Math.min(...knoten.map((k) => k.y));
  for (const k of knoten) { k.x += dx; k.y += dy; }
  const breite = Math.max(...knoten.map((k) => k.x + k.b), ...koepfe.map((k) => k.x + dx + B)) + RAND;
  const hoehe = Math.max(...knoten.map((k) => k.y + k.h)) + (z.export ? RAND : 90);
  const leer = (n) => !n.id && !n.familie && !n.punkt;
  const pfade = linien.map((l, i) => `<path data-linie="${i}"${leer(l.nach) ? ' class="ist-leer"' : l.art ? ` class="${l.art}"` : ""} d="${linienpfad(l.von, l.nach, linienart, hoch)}">${l.titel ? `<title>${esc(l.titel)}</title>` : ""}</path>`).join("");
  // Tabulator und Vorlesen folgen den Generationen.
  const sortiert = [...knoten].sort((a, b) => (hoch ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y));
  const falten = z.export ? "" : sortiert.flatMap((k) => [k.falt && faltknopf(z, k, k.falt, k.verdeckt, z.form), k.falt2 && faltknopf(z, k, k.falt2, k.verdeckt2, z.form)]).filter(Boolean).join("");
  const mitte = knoten.find((k) => k.ebene === 0);
  return {
    breite, hoehe, mitteX: mitte.x + mitte.b / 2, mitteY: mitte.y + mitte.h / 2, knoten, linien, hoch, linienart, legende: plan.legende, hinweis: plan.hinweis,
    ids: new Set(knoten.flatMap((k) => [k.id, k.familie?.partner]).filter(Boolean)),
    html: `${koepfe.length ? `<div class="sb-gen">${koepfe.map(({ x, text, zahl }) => `<div style="left:${x + dx}px">${text}<span>${zahl}</span></div>`).join("")}</div>` : ""}<svg width="${breite}" height="${hoehe}" aria-hidden="true">${pfade}</svg>${sortiert.map((k) => knotenHtml(baum, z, k, hilfen)).join("")}${falten}`
  };
}

/* ---------- Fächer und Kreis ---------- */

function faecher(baum, z, voll) {
  const start = wurzel(z);
  const generationen = Math.min(z.tiefe, 8);
  const besetzt = [[{ id: start, pfad: [start] }]];
  for (let g = 1; g < generationen; g++) {
    besetzt[g] = besetzt[g - 1].flatMap((k) => (k?.id && !eingeklappt(z, "a", k.id) ? baum.elternplaetze(k.id).map((id, i) => ({ id: id && k.pfad.includes(id) ? null : id, kind: k.id, rolle: i ? "mutter" : "vater", pfad: [...k.pfad, id] })) : [null, null]));
    if (!besetzt[g].some((k) => k?.id)) { besetzt.length = z.export ? g : g + 1; break; }
  }
  const innen = 74;
  const radius = [innen];
  for (let g = 1; g < besetzt.length; g++) radius[g] = radius[g - 1] + (g <= 3 ? 62 : 118);
  const R = radius[radius.length - 1];
  const [von, bis] = voll ? [-270, 90] : [-200, 20]; // Grad; 220° geben dem Fächer mehr Platz als ein Halbkreis
  const cx = R + RAND, cy = R + RAND + 10;
  const punkt = (r, grad) => [cx + r * Math.cos((grad * Math.PI) / 180), cy + r * Math.sin((grad * Math.PI) / 180)].map((v) => v.toFixed(1)).join(" ");
  const teile = [];
  const boegen = [];
  const ids = new Set([start]);

  for (let g = besetzt.length - 1; g > 0; g--) {
    const winkel = (bis - von) / 2 ** g;
    besetzt[g].forEach((k, i) => {
      if (!k || (!k.id && z.export)) return;
      const [w1, w2] = [von + i * winkel, von + (i + 1) * winkel];
      const [r1, r2] = [radius[g - 1], radius[g]];
      const flaeche = `M${punkt(r1, w1)}A${r1} ${r1} 0 0 1 ${punkt(r1, w2)}L${punkt(r2, w2)}A${r2} ${r2} 0 0 0 ${punkt(r2, w1)}Z`;
      if (!k.id) {
        const titel = `${k.rolle === "vater" ? "Vater" : "Mutter"} von ${vollname(baum.personen.get(k.kind))} ergänzen`;
        const [x, y] = punkt((r1 + r2) / 2, (w1 + w2) / 2).split(" ");
        teile.push(`<g class="sb-sektor ist-leer" role="button" tabindex="0" aria-label="${esc(titel)}" data-ergaenze="${k.rolle}" data-id="${k.kind}"><title>${esc(titel)}</title><path d="${flaeche}"/><text x="${x}" y="${Number(y) + 6}" text-anchor="middle">+</text></g>`);
        return;
      }
      ids.add(k.id);
      const p = baum.personen.get(k.id);
      const farbe = z.farben === "geschlecht" || z.farben === "quellen" ? knotenfarbe(baum, z, k) || "var(--flaeche)" : g === 1 ? `var(--${i ? "mutter" : "vater"})` : `var(--linie${Math.floor((i * 4) / 2 ** g)})`;
      const mitte = (w1 + w2) / 2;
      const unten = Math.sin((mitte * Math.PI) / 180) > 0.35;
      const jahre = lebensjahre(baum, k.id);
      let beschriftung;
      if (g <= 3) {
        const zeile = (r, inhalt, klasse, n) => {
          if (!inhalt) return "";
          const id = `${z.export ? "export" : ""}bogen${g}-${i}-${n}`; // eigene Namen, sonst greift der Export auf die Bögen der Anzeige zu
          const zeichen = Math.floor(((winkel * Math.PI) / 180) * r / 7.6) - 1;
          boegen.push(`<path id="${id}" d="${unten ? `M${punkt(r, w2)}A${r} ${r} 0 0 0 ${punkt(r, w1)}` : `M${punkt(r, w1)}A${r} ${r} 0 0 1 ${punkt(r, w2)}`}"/>`);
          return `<text text-anchor="middle"><textPath href="#${id}" startOffset="50%"><tspan class="${klasse}">${esc(kuerzen(inhalt, zeichen))}</tspan></textPath></text>`;
        };
        const eng = ((winkel * Math.PI) / 180) * r1 < 150 && p.vorname && p.nachname;
        const zeilen = eng ? [[p.vorname, "ist-name"], [p.nachname, "ist-name"], [jahre, "ist-jahr"]] : [[vollname(p), "ist-name"], [jahre, "ist-jahr"]];
        // In der unteren Hälfte laufen die Bögen andersherum, sonst stünde die Schrift auf dem Kopf.
        const radien = unten ? (eng ? [21, 37, 53] : [28, 46]) : eng ? [41, 25, 9] : [34, 15];
        beschriftung = zeilen.map(([inhalt, klasse], n) => zeile(r1 + radien[n], inhalt, klasse, n)).join("");
      } else {
        const links = Math.cos((mitte * Math.PI) / 180) < 0;
        const platz = ((winkel * Math.PI) / 180) * r1;
        const zweizeilig = platz > 27;
        const groesse = Math.min(13, Math.max(6, platz * 0.8));
        const [x, y] = punkt((r1 + r2) / 2, mitte).split(" ");
        beschriftung = `<text transform="translate(${x} ${y}) rotate(${links ? mitte + 180 : mitte})" text-anchor="middle" style="font-size:${groesse}px"><tspan class="ist-name" x="0" y="${zweizeilig ? -2 : groesse * 0.35}">${esc(kuerzen(vollname(p), Math.floor(108 / (groesse * 0.56))))}</tspan>${zweizeilig && jahre ? `<tspan class="ist-jahr" x="0" y="12">${esc(jahre)}</tspan>` : ""}</text>`;
      }
      const titel = [langname(p), lebenszeit(p), p.geburt_ort].filter(Boolean).join(", ");
      teile.push(`<g class="sb-sektor${k.id === z.gewaehlt ? " ist-gewaehlt" : ""}" role="button" tabindex="0" aria-label="${esc(titel)}" data-person="${k.id}"><title>${esc(titel)}</title><path d="${flaeche}" style="fill:${farbe}"/>${beschriftung}</g>`);
    });
  }
  const p = baum.personen.get(start);
  teile.push(`<g class="sb-sektor ist-mitte${start === z.gewaehlt ? " ist-gewaehlt" : ""}" role="button" tabindex="0" aria-label="${esc(vollname(p))}" data-person="${start}"><circle cx="${cx}" cy="${cy}" r="${innen - 4}"/><text x="${cx}" y="${cy - 10}" text-anchor="middle"><tspan class="ist-name" x="${cx}">${esc(kuerzen(p.vorname || "Unbekannt", 16))}</tspan><tspan class="ist-name" x="${cx}" dy="18">${esc(kuerzen(p.nachname, 16))}</tspan><tspan class="ist-jahr" x="${cx}" dy="18">${esc(lebensjahre(baum, start))}</tspan></text></g>`);
  const breite = 2 * (R + RAND);
  const hoehe = (voll ? cy + R : cy + Math.max(innen, R * Math.sin((20 * Math.PI) / 180))) + (z.export ? RAND : 80);
  return { breite, hoehe, mitteX: cx, mitteY: voll ? cy : hoehe / 2, ids, mittig: true, html: `<svg class="sb-faecher" width="${breite}" height="${hoehe}" role="group" aria-label="${voll ? "Kreis" : "Fächer"} der Vorfahren"><defs>${boegen.join("")}</defs>${teile.join("")}</svg>` };
}

/* ---------- Zeitleiste und Orte ---------- */

/** Wurzel, Vorfahren, Nachfahren und Partner bis zur gewählten Tiefe. */
function umkreis(baum, z) {
  const start = wurzel(z);
  const ids = new Set([start]);
  const sammeln = (weiter) => {
    let ebene = [start];
    for (let g = 1; g < z.tiefe && ebene.length; g++) ebene = ebene.flatMap(weiter).filter((id) => !ids.has(id) && ids.add(id));
  };
  sammeln((id) => (baum.elternVon.get(id) || []).map((e) => e.id));
  sammeln((id) => (baum.kinderVon.get(id) || []).map((e) => e.id));
  for (const e of baum.partnerVon.get(start) || []) ids.add(e.partner);
  return ids;
}
const mittleresJahr = (spanne) => { const l = spanne?.filter(Number.isFinite) || []; return l.length ? Math.round(l.reduce((a, b) => a + b) / l.length) : null; };
const leernotiz = (text) => ({ breite: 640, hoehe: 200, mitteX: 0, mitteY: 0, ids: new Set(), html: `<p class="sb-leernotiz">${text}</p>` });

function skala(min, max, x, hoehe) {
  const jahre = [], marken = [];
  for (let j = min; j <= max; j += 25) {
    jahre.push(`<div style="left:${x(j) + 4}px;width:auto">${j}</div>`);
    marken.push(`<line x1="${x(j)}" x2="${x(j)}" y1="8" y2="${hoehe}"/>`);
  }
  return [jahre.join(""), marken.join("")];
}

function zeitleiste(baum, z) {
  const ids = umkreis(baum, z);
  const start = wurzel(z);
  const heute = new Date().getFullYear();
  const reihen = [];
  let ohne = 0;
  for (const id of ids) {
    const p = baum.personen.get(id);
    const g = zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
    const t = zeitraum(p.tod_datum) ?? zeitraum(p.begraebnis_datum);
    const [geboren, gestorben] = [mittleresJahr(g), mittleresJahr(t)];
    if (geboren === null && gestorben === null) { ohne++; continue; }
    const lebt = !t && baum.moeglicherweiseLebend(id);
    // Fehlt ein Ende, steht der verblassende Teil für „unbekannt“ und behauptet keine Lebensdauer.
    const anfang = geboren ?? gestorben - 25;
    const ende = gestorben ?? (lebt ? heute : geboren + 25);
    reihen.push({ id, p, start: anfang, ende: Math.max(ende, anfang + 1), offenLinks: geboren === null || !Number.isFinite(g[0]), offenRechts: !lebt && (gestorben === null || !Number.isFinite(t[1])) });
  }
  reihen.sort((a, b) => a.start - b.start);
  if (!reihen.length) return leernotiz("Für die Zeitleiste fehlen noch Lebensdaten. Trage bei mindestens einer Person ein Geburts- oder Todesjahr ein.");
  const min = Math.floor((Math.min(...reihen.map((r) => r.start)) - 5) / 25) * 25;
  const max = Math.ceil((Math.max(...reihen.map((r) => r.ende)) + 5) / 25) * 25;
  const JAHR = 5, ZEILE = 38;
  const x = (j) => 30 + (j - min) * JAHR;
  const breite = x(max) + 320;
  const hoehe = KOPF + reihen.length * ZEILE + (z.export ? 40 : 110);
  const [jahre, marken] = skala(min, max, x, KOPF + reihen.length * ZEILE + 10);
  const balken = reihen.map((r, i) => {
    const w = Math.max(6, (r.ende - r.start) * JAHR);
    const ehen = (baum.partnerVon.get(r.id) || []).filter((e) => e.beginn && e.beginn >= r.start && e.beginn <= r.ende).map((e) => `<em style="left:${(e.beginn - r.start) * JAHR - 8}px" title="${esc(`${e.art} mit ${vollname(baum.personen.get(e.partner))}, ${e.datum}`)}">${paarzeichen(e)}</em>`).join("");
    const klassen = ["sb-leben", r.offenLinks && "offen-links", r.offenRechts && "offen-rechts", r.id === z.gewaehlt && "ist-gewaehlt", r.id === start && "ist-mitte"].filter(Boolean).join(" ");
    const farbe = knotenfarbe(baum, { farben: z.farben === "linien" ? "ohne" : z.farben }, r);
    return `<button class="${klassen}" style="left:${x(r.start)}px;top:${KOPF + i * ZEILE}px" data-person="${r.id}"><span class="sb-balken" style="width:${w}px${farbe ? `;background:${farbe}` : ""}">${ehen}</span><span class="sb-lebenstext">${esc(langname(r.p))} <small>${esc(lebenszeit(r.p))}</small></span></button>`;
  }).join("");
  const i = Math.max(0, reihen.findIndex((r) => r.id === start));
  return {
    breite, hoehe, mitteX: x(reihen[i].start), mitteY: KOPF + i * ZEILE, ids: new Set(reihen.map((r) => r.id)),
    html: `<div class="sb-gen sb-gen--jahre">${jahre}</div><svg width="${breite}" height="${hoehe}" aria-hidden="true">${marken}</svg>${balken}${ohne ? `<p class="sb-leernotiz" style="top:${KOPF + reihen.length * ZEILE + 14}px">${mehrzahl(ohne, "Person fehlt", "Personen fehlen")} hier, weil kein Jahr bekannt ist.</p>` : ""}`
  };
}

/** Lebenswege: eine Zeile je Ort, waagerecht die Zeit. Umzüge werden als Linien zwischen den Orten sichtbar. */
function orte(baum, z) {
  const ids = umkreis(baum, z);
  const wege = [];
  const zeilen = new Map();
  for (const id of ids) {
    const p = baum.personen.get(id);
    const halte = [];
    const halt = (datum, ort, zeichen, was) => {
      const j = mittleresJahr(zeitraum(datum));
      const name = ort.split(/[,(]/)[0].trim();
      if (j === null || !name) return;
      halte.push({ j, name, zeichen, text: `${was}: ${vollname(p)}, ${datum}, ${ort}` });
      zeilen.set(name, Math.min(zeilen.get(name) ?? Infinity, j));
    };
    if (p.geburt_datum && p.geburt_ort) halt(p.geburt_datum, p.geburt_ort, "*", "Geburt"); else halt(p.taufe_datum, p.taufe_ort, "~", "Taufe");
    for (const e of baum.partnerVon.get(id) || []) halt(e.datum, e.ort, paarzeichen(e), e.art);
    for (const { ereignis: e, rolle } of baum.ereignisseVon.get(id) || []) if (rolle === "Hauptperson") halt(e.datum, e.ort, "•", e.art);
    if (p.tod_datum && p.tod_ort) halt(p.tod_datum, p.tod_ort, "†", "Tod"); else halt(p.begraebnis_datum, p.begraebnis_ort, "†", "Begräbnis");
    halte.sort((a, b) => a.j - b.j);
    if (halte.length) wege.push({ id, p, halte });
  }
  if (!wege.length) return leernotiz("Für die Orte fehlen noch Angaben. Es zählen Ereignisse, bei denen Jahr und Ort eingetragen sind.");
  const namen = [...zeilen].sort((a, b) => a[1] - b[1]).map(([n]) => n);
  const alle = wege.flatMap((w) => w.halte.map((h) => h.j));
  const min = Math.floor((Math.min(...alle) - 5) / 25) * 25, max = Math.ceil((Math.max(...alle) + 5) / 25) * 25;
  const JAHR = 6, links = 190;
  const x = (j) => links + (j - min) * JAHR;
  // Mehrere Ereignisse im selben Jahr und Ort werden gestapelt.
  const belegt = new Map();
  for (const w of wege) for (const h of w.halte) {
    const liste = belegt.get(h.name) || belegt.set(h.name, []).get(h.name);
    h.stufe = 0;
    while (liste.some((o) => o.stufe === h.stufe && Math.abs(o.j - h.j) * JAHR < 24)) h.stufe++;
    liste.push(h);
  }
  let y = KOPF;
  const lage = new Map();
  for (const n of namen) { const stufen = Math.max(...belegt.get(n).map((h) => h.stufe)) + 1; lage.set(n, { y, h: stufen * 26 + 22 }); y += stufen * 26 + 22; }
  const punkt = (h) => [x(h.j), lage.get(h.name).y + 24 + h.stufe * 26];
  const breite = x(max) + 60;
  const [jahre, marken] = skala(min, max, x, y);
  const streifen = namen.map((n) => `<line x1="${RAND}" x2="${breite - RAND}" y1="${lage.get(n).y}" y2="${lage.get(n).y}"/>`).join("");
  const pfade = wege.filter((w) => w.halte.length > 1).map((w) => `<path class="sb-weg${w.id === z.gewaehlt ? " ist-gewaehlt" : ""}" data-weg-person="${w.id}" d="${w.halte.map((h, i) => { const [px, py] = punkt(h); if (!i) return `M${px} ${py}`; const [vx, vy] = punkt(w.halte[i - 1]); const m = (vx + px) / 2; return `C${m} ${vy} ${m} ${py} ${px} ${py}`; }).join("")}"/>`).join("");
  const marker = wege.flatMap((w) => w.halte.map((h) => { const [px, py] = punkt(h); return `<button class="sb-halt${w.id === z.gewaehlt ? " ist-gewaehlt" : ""}" style="left:${px - 11}px;top:${py - 11}px" data-person="${w.id}" title="${esc(h.text)}">${h.zeichen}</button>`; })).join("");
  return {
    breite, hoehe: y + (z.export ? RAND : 100), mitteX: x(alle[0]), mitteY: 0, ids: new Set(wege.map((w) => w.id)),
    html: `<div class="sb-gen sb-gen--jahre">${jahre}</div><svg width="${breite}" height="${y + 40}" aria-hidden="true">${marken}${streifen}${pfade}</svg>${namen.map((n) => `<b class="sb-ortname" style="top:${lage.get(n).y + 12}px">${esc(n)}</b>`).join("")}${marker}`
  };
}

/* ---------- Ahnenliste ---------- */

function ahnenliste(baum, z) {
  const start = wurzel(z);
  const ids = new Set();
  const teile = [];
  let ebene = [[start, kekule(baum, z.mitte, start) ?? 1n]];
  for (let g = 0; g < z.tiefe && ebene.length; g++) {
    teile.push(`<h3 class="sb-ahne">${g ? AHNEN[g] || `${g + 1}. Generation` : kopfText(z)}</h3>`);
    const naechste = [];
    for (const [id, nr] of ebene) {
      const p = baum.personen.get(id);
      const doppelt = ids.has(id);
      ids.add(id);
      const ereignis = (zeichen, d, o) => (d || o ? `${zeichen} ${[d, o].filter(Boolean).join(" ")}` : "");
      const daten = [ereignis("*", p.geburt_datum, p.geburt_ort), ereignis("~", p.taufe_datum, p.taufe_ort), ereignis("†", p.tod_datum, p.tod_ort) || (p.verstorben ? "†" : ""), ereignis("▭", p.begraebnis_datum, p.begraebnis_ort), p.beruf].filter(Boolean).join(", ");
      const ehen = (baum.partnerVon.get(id) || []).map((e) => `${paarzeichen(e)} ${[e.datum, e.ort].filter(Boolean).join(" ")}${e.datum || e.ort ? " " : ""}mit ${vollname(baum.personen.get(e.partner))}`).join("; ");
      teile.push(`<button class="sb-ahne${id === z.gewaehlt ? " ist-gewaehlt" : ""}" data-person="${id}"><i>${nr}</i><span><b>${esc(langname(p))}</b>${doppelt ? "<small>siehe oben (Ahnenschwund)</small>" : `<span>${esc(daten) || "Keine Lebensdaten"}</span>${ehen ? `<small>${esc(ehen)}</small>` : ""}`}</span></button>`);
      if (!doppelt && !eingeklappt(z, "a", id)) baum.elternplaetze(id).forEach((e, i) => e && naechste.push([e, nr * 2n + BigInt(i)]));
    }
    ebene = naechste;
  }
  return { breite: 760, hoehe: null, mitteX: 380, mitteY: 0, ids, mittig: true, html: `<div class="sb-ahnenliste">${teile.join("")}</div>` };
}

export function zeichnen(baum, z, hilfen) {
  switch (z.form) {
    case "faecher": return faecher(baum, z, false);
    case "kreis": return faecher(baum, z, true);
    case "zeitleiste": return zeitleiste(baum, z);
    case "orte": return orte(baum, z);
    case "liste": return ahnenliste(baum, z);
    case "nachfahren": return knotenbaum(baum, z, nachfahrenplan(baum, z), hilfen);
    case "sanduhr": return knotenbaum(baum, z, doppelplan(baum, z, false), hilfen);
    case "klassisch": return knotenbaum(baum, z, doppelplan(baum, z, true), hilfen);
    case "netz": return knotenbaum(baum, z, netzplan(baum, z), hilfen);
    case "verbindung": return knotenbaum(baum, z, verbindungsplan(baum, z), hilfen);
    case "familie": return knotenbaum(baum, z, familienplan(baum, z), hilfen);
    default: return knotenbaum(baum, z, ahnenplan(baum, z), hilfen);
  }
}
