/* Zeichnet den Stammbaum in fünf Darstellungen. Alle Funktionen liefern { html, breite, hoehe, mitteX, mitteY }. */
import { jahr, zeitraum } from "./daten.js";
import { ehelicherName, esc, geborene, hatEhename, kuerzen, langname, lebenszeit, mehrzahl, paarzeichen, vollname } from "./text.js";

export const DARSTELLUNGEN = { vorfahren: "Vorfahren", nachfahren: "Nachfahren", sanduhr: "Sanduhr", faecher: "Fächer", zeitleiste: "Zeitleiste" };

const B = 210, H = 64, PLATZ_H = 34, H_GEB = 81, LUECKE = 56, ABSTAND = 14, RAND = 20, KOPF = 60;
const AHNEN = ["Ausgangsperson", "Eltern", "Großeltern", "Urgroßeltern", "Ururgroßeltern"];
const NACHKOMMEN = ["Ausgangsperson", "Kinder", "Enkel", "Urenkel", "Ururenkel"];

const ahnenKinder = (baum, tiefe) => (k, ebene) => {
  if (!k.id || ebene + 1 >= tiefe) return [];
  return baum.elternplaetze(k.id).map((id, i) => ({ id: id && k.pfad.includes(id) ? null : id, nr: k.nr * 2n + BigInt(i), pfad: [...k.pfad, id], kind: k.id, rolle: i ? "mutter" : "vater" }));
};
/** Zwischen Eltern und Kindern steht je Beziehung ein eigener Knoten, so bleiben mehrere Ehen unterscheidbar. */
const nachfahrenKinder = (baum, tiefe) => (k, ebene) => {
  if (k.familie) return k.familie.kinder.filter((c) => !k.pfad.includes(c.id)).map((c) => ({ id: c.id, pfad: [...k.pfad, c.id] }));
  const letzte = ebene / 2 + 1 >= tiefe;
  return baum.familien(k.id).filter((f) => f.ehe || f.partner || f.kinder.length).map((f) => ({ familie: letzte ? { ...f, kinder: [] } : f, pfad: k.pfad }));
};

/** Ordnet Knoten spaltenweise an; jeder Zweig bekommt nur so viel Höhe, wie er braucht. */
function anordnen(baum, wurzel, folgende) {
  const knoten = [];
  const linien = [];
  let unten = KOPF;
  const setze = (k, ebene) => {
    k.ebene = ebene;
    k.x = RAND + ebene * (B + LUECKE);
    k.h = !k.id ? PLATZ_H : hatEhename(baum.personen.get(k.id)) ? H_GEB : H;
    const zweige = folgende(k, ebene);
    knoten.push(k);
    if (!zweige.length) {
      k.y = unten;
      unten += k.h + ABSTAND;
      return;
    }
    const anfang = unten;
    zweige.forEach((n) => setze(n, ebene + 1));
    const [erste, letzte] = [zweige[0], zweige[zweige.length - 1]];
    k.y = Math.max(anfang, (erste.y + erste.h / 2 + letzte.y + letzte.h / 2) / 2 - k.h / 2);
    unten = Math.max(unten, k.y + k.h + ABSTAND);
    for (const n of zweige) linien.push({ von: k, nach: n });
  };
  setze(wurzel, 0);
  return { knoten, linien, unten };
}

/** Kurzform für enge Stellen: „1841–1910“, „* 1841“ oder „† 1910“. */
function lebensjahre(baum, id) {
  const [g, t] = [baum.geburtsjahr(id), baum.todesjahr(id)];
  return g && t ? `${g}–${t}` : g ? `* ${g}` : t ? `† ${t}` : "";
}

function karte(baum, id, stil, { nr, mitte, gewaehlt, bild }) {
  const p = baum.personen.get(id);
  const klassen = ["sb-karte", nr && "hat-nr", bild && "hat-bild", id === gewaehlt && "ist-gewaehlt", mitte && "ist-mitte"].filter(Boolean).join(" ");
  const dritte = p.geburt_ort || p.taufe_ort || p.beruf;
  return `<button class="${klassen}" style="${stil}" data-person="${id}" title="${esc(langname(p))}">${bild ? `<img src="${bild}" alt="">` : ""}<b>${esc(ehelicherName(p))}</b>${geborene(p) ? `<span>${esc(geborene(p))}</span>` : ""}<span>${esc(bild ? lebensjahre(baum, id) : lebenszeit(p)) || "Keine Lebensdaten"}</span><span>${esc(dritte)}</span>${nr ? `<i title="Kekulé-Nummer ${nr}">${nr}</i>` : ""}</button>`;
}

function familienknoten(baum, k, stil) {
  const { ehe, partner } = k.familie;
  const name = partner ? langname(baum.personen.get(partner)) : "Anderer Elternteil unbekannt";
  const jahre = ehe ? [ehe.datum, ehe.ende_datum && `bis ${ehe.ende_datum}`].filter(Boolean).join(" ") : "";
  const ende = jahr(ehe?.ende_datum);
  const zeit = ehe?.beginn ? `${ehe.beginn}${ende ? `–${ende}` : ""}` : ende ? `bis ${ende}` : "";
  const titel = [ehe?.art, name, jahre, ehe?.ende_art].filter(Boolean).join(", ");
  return partner
    ? `<button class="sb-paarknoten" style="${stil}" data-person="${partner}" title="${esc(titel)}">${ehe ? paarzeichen(ehe) : "⚯"} ${esc(name)}${zeit ? ` <small>${zeit}</small>` : ""}</button>`
    : `<span class="sb-paarknoten" style="${stil}">${name}</span>`;
}

function kasten(baum, z, plan, hilfen) {
  const { knoten, linien } = plan;
  const breite = Math.max(...knoten.map((k) => k.x)) + B + RAND;
  const hoehe = Math.max(...knoten.map((k) => k.y + k.h)) + 90;
  const pfade = linien.map(({ von, nach }) => {
    const links = nach.x < von.x;
    const [x1, x2] = links ? [von.x, nach.x + B] : [von.x + B, nach.x];
    const m = (x1 + x2) / 2;
    return `<path${nach.id || nach.familie ? "" : ' class="ist-leer"'} d="M${x1} ${von.y + von.h / 2}H${m}V${nach.y + nach.h / 2}H${x2}"/>`;
  });
  const karten = [...knoten].sort((a, b) => a.x - b.x || a.y - b.y).map((k) => {
    const stil = `left:${k.x}px;top:${k.y}px${k.id && k.h !== H ? `;height:${k.h}px` : ""}`;
    if (k.familie) return familienknoten(baum, k, stil);
    if (!k.id) return `<button class="sb-platz" style="${stil}" data-ergaenze="${k.rolle}" data-id="${k.kind}">${k.rolle === "vater" ? "Vater" : "Mutter"} von ${esc(baum.personen.get(k.kind).vorname || "unbekannt")} ergänzen</button>`;
    return karte(baum, k.id, stil, { nr: k.nr, mitte: k.ebene === 0, gewaehlt: z.gewaehlt, bild: hilfen.portraet(k.id) });
  });
  const kopf = plan.koepfe.map(({ x, text, zahl }) => `<div style="left:${x}px">${text}<span>${zahl}</span></div>`).join("");
  const mitte = knoten.find((k) => k.ebene === 0);
  return {
    breite, hoehe, mitteX: mitte.x + B / 2, mitteY: mitte.y + mitte.h / 2,
    html: `<div class="sb-gen">${kopf}</div><svg width="${breite}" height="${hoehe}" aria-hidden="true">${pfade.join("")}</svg>${karten.join("")}`
  };
}

function ahnenplan(baum, z) {
  const plan = anordnen(baum, { id: z.mitte, nr: 1n, pfad: [z.mitte] }, ahnenKinder(baum, z.tiefe));
  const ebenen = Math.max(...plan.knoten.map((k) => k.ebene)) + 1;
  plan.koepfe = Array.from({ length: ebenen }, (_, i) => ({
    x: RAND + i * (B + LUECKE), text: AHNEN[i] || `${i + 1}. Generation`,
    zahl: i ? `${plan.knoten.filter((k) => k.id && k.ebene === i).length} von ${(2 ** i).toLocaleString("de-DE")} bekannt` : ""
  }));
  return plan;
}

function nachfahrenplan(baum, z) {
  const plan = anordnen(baum, { id: z.mitte, pfad: [z.mitte] }, nachfahrenKinder(baum, z.tiefe));
  const ebenen = Math.max(...plan.knoten.map((k) => k.ebene)) + 1;
  plan.koepfe = Array.from({ length: ebenen }, (_, i) => {
    const x = RAND + i * (B + LUECKE);
    if (i % 2) return { x, text: "Beziehungen", zahl: "" };
    const n = plan.knoten.filter((k) => k.id && k.ebene === i).length;
    return { x, text: NACHKOMMEN[i / 2] || `${i / 2 + 1}. Generation`, zahl: i ? mehrzahl(n, "Person", "Personen") : "" };
  });
  return plan;
}

/** Nachfahren links, Vorfahren rechts, die Ausgangsperson in der Taille. */
function sanduhrplan(baum, z) {
  const ahnen = ahnenplan(baum, z);
  const nach = nachfahrenplan(baum, z);
  const [a, n] = [ahnen, nach].map((plan) => plan.knoten.find((k) => k.ebene === 0));
  const versatzX = Math.max(...nach.knoten.map((k) => k.x)) - RAND;
  const versatzY = n.y - a.y;
  for (const k of ahnen.knoten) { k.x += versatzX; k.y += Math.max(0, versatzY); }
  for (const k of nach.knoten) { k.x = versatzX + 2 * RAND - k.x; k.y += Math.max(0, -versatzY); }
  return {
    knoten: [...ahnen.knoten, ...nach.knoten.filter((k) => k !== n)],
    linien: [...ahnen.linien, ...nach.linien.map((l) => (l.von === n ? { von: a, nach: l.nach } : l))],
    koepfe: [...ahnen.koepfe.map((k) => ({ ...k, x: k.x + versatzX })), ...nach.koepfe.slice(1).map((k) => ({ ...k, x: versatzX + 2 * RAND - k.x }))]
  };
}

/* ---------- Fächer ---------- */

/** Vier Farbfamilien für die vier Großeltern; so ist jede Linie bis zum Rand erkennbar. */
const LINIEN = ["#23445c", "#255049", "#5a4426", "#56334b"];

function faecher(baum, z) {
  const generationen = Math.min(z.tiefe, 8);
  const besetzt = [[{ id: z.mitte, pfad: [z.mitte] }]];
  for (let g = 1; g < generationen; g++) {
    besetzt[g] = besetzt[g - 1].flatMap((k) => (k?.id ? baum.elternplaetze(k.id).map((id, i) => ({ id: id && k.pfad.includes(id) ? null : id, kind: k.id, rolle: i ? "mutter" : "vater", pfad: [...k.pfad, id] })) : [null, null]));
    if (!besetzt[g].some((k) => k?.id)) { besetzt.length = g + 1; break; }
  }
  const innen = 74;
  const ringe = besetzt.map((_, g) => (g === 0 ? 0 : g <= 3 ? 62 : 118));
  const radius = [innen];
  for (let g = 1; g < besetzt.length; g++) radius[g] = radius[g - 1] + ringe[g];
  const R = radius[radius.length - 1];
  const [von, bis] = [-200, 20]; // Grad; 220° geben mehr Platz als ein Halbkreis
  const cx = R + RAND, cy = R + RAND + 10;
  const punkt = (r, grad) => [cx + r * Math.cos((grad * Math.PI) / 180), cy + r * Math.sin((grad * Math.PI) / 180)].map((v) => v.toFixed(1)).join(" ");
  const teile = [];
  const boegen = [];
  const text = (inhalt, klasse) => `<tspan class="${klasse}">${esc(inhalt)}</tspan>`;

  for (let g = besetzt.length - 1; g > 0; g--) {
    const winkel = (bis - von) / 2 ** g;
    besetzt[g].forEach((k, i) => {
      if (!k) return;
      const [w1, w2] = [von + i * winkel, von + (i + 1) * winkel];
      const [r1, r2] = [radius[g - 1], radius[g]];
      const gross = winkel > 180 ? 1 : 0;
      const flaeche = `M${punkt(r1, w1)}A${r1} ${r1} 0 ${gross} 1 ${punkt(r1, w2)}L${punkt(r2, w2)}A${r2} ${r2} 0 ${gross} 0 ${punkt(r2, w1)}Z`;
      if (!k.id) {
        const titel = `${k.rolle === "vater" ? "Vater" : "Mutter"} von ${vollname(baum.personen.get(k.kind))} ergänzen`;
        const [x, y] = punkt((r1 + r2) / 2, (w1 + w2) / 2).split(" ");
        teile.push(`<g class="sb-sektor ist-leer" role="button" tabindex="0" aria-label="${esc(titel)}" data-ergaenze="${k.rolle}" data-id="${k.kind}"><title>${esc(titel)}</title><path d="${flaeche}"/><text x="${x}" y="${Number(y) + 6}" text-anchor="middle">+</text></g>`);
        return;
      }
      const p = baum.personen.get(k.id);
      const farbe = g === 1 ? ["#24384a", "#40333a"][i] : LINIEN[Math.floor((i * 4) / 2 ** g)];
      let beschriftung;
      const jahre = lebensjahre(baum, k.id);
      if (g <= 3) {
        const zeile = (r, inhalt, klasse, n) => {
          const id = `bogen${g}-${i}-${n}`;
          const zeichen = Math.floor(((winkel * Math.PI) / 180) * r / 7.6) - 1;
          boegen.push(`<path id="${id}" d="M${punkt(r, w1)}A${r} ${r} 0 ${gross} 1 ${punkt(r, w2)}"/>`);
          return `<text text-anchor="middle"><textPath href="#${id}" startOffset="50%">${text(kuerzen(inhalt, zeichen), klasse)}</textPath></text>`;
        };
        const eng = ((winkel * Math.PI) / 180) * r1 < 150;
        beschriftung = eng && p.vorname && p.nachname
          ? zeile(r1 + 41, p.vorname, "ist-name", 0) + zeile(r1 + 25, p.nachname, "ist-name", 1) + zeile(r1 + 9, jahre, "ist-jahr", 2)
          : zeile(r1 + 34, vollname(p), "ist-name", 0) + zeile(r1 + 15, jahre, "ist-jahr", 1);
      } else {
        const mitte = (w1 + w2) / 2;
        const links = mitte < -90;
        const platz = ((winkel * Math.PI) / 180) * r1;
        const zweizeilig = platz > 27;
        const groesse = Math.min(13, Math.max(6, platz * 0.8));
        const [x, y] = punkt((r1 + r2) / 2, mitte).split(" ");
        const zeichen = Math.floor(108 / (groesse * 0.56));
        beschriftung = `<text transform="translate(${x} ${y}) rotate(${links ? mitte + 180 : mitte})" text-anchor="middle" style="font-size:${groesse}px"><tspan class="ist-name" x="0" y="${zweizeilig ? -2 : groesse * 0.35}">${esc(kuerzen(vollname(p), zeichen))}</tspan>${zweizeilig ? `<tspan class="ist-jahr" x="0" y="12">${esc(jahre)}</tspan>` : ""}</text>`;
      }
      const titel = [langname(p), lebenszeit(p), p.geburt_ort].filter(Boolean).join(", ");
      teile.push(`<g class="sb-sektor${k.id === z.gewaehlt ? " ist-gewaehlt" : ""}" role="button" tabindex="0" aria-label="${esc(titel)}" data-person="${k.id}"><title>${esc(titel)}</title><path d="${flaeche}" style="fill:${farbe}"/>${beschriftung}</g>`);
    });
  }
  const p = baum.personen.get(z.mitte);
  teile.push(`<g class="sb-sektor ist-mitte${z.mitte === z.gewaehlt ? " ist-gewaehlt" : ""}" role="button" tabindex="0" aria-label="${esc(vollname(p))}" data-person="${z.mitte}"><circle cx="${cx}" cy="${cy}" r="${innen - 4}"/><text x="${cx}" y="${cy - 10}" text-anchor="middle"><tspan class="ist-name" x="${cx}">${esc(kuerzen(p.vorname || "Unbekannt", 16))}</tspan><tspan class="ist-name" x="${cx}" dy="18">${esc(kuerzen(p.nachname, 16))}</tspan><tspan class="ist-jahr" x="${cx}" dy="18">${esc(lebensjahre(baum, z.mitte))}</tspan></text></g>`);
  const breite = 2 * (R + RAND);
  const hoehe = cy + Math.max(innen, R * Math.sin((20 * Math.PI) / 180)) + 80;
  return { breite, hoehe, mitteX: cx, mitteY: hoehe / 2, html: `<svg class="sb-faecher" width="${breite}" height="${hoehe}" role="group" aria-label="Fächer der Vorfahren"><defs>${boegen.join("")}</defs>${teile.join("")}</svg>` };
}

/* ---------- Zeitleiste ---------- */

function zeitleiste(baum, z) {
  const ids = new Set([z.mitte]);
  const sammeln = (weiter) => {
    let ebene = [z.mitte];
    for (let g = 1; g < z.tiefe && ebene.length; g++) ebene = ebene.flatMap(weiter).filter((id) => !ids.has(id) && ids.add(id));
  };
  sammeln((id) => (baum.elternVon.get(id) || []).map((e) => e.id));
  sammeln((id) => (baum.kinderVon.get(id) || []).map((e) => e.id));
  for (const e of baum.partnerVon.get(z.mitte) || []) ids.add(e.partner);
  const heute = new Date().getFullYear();
  const endlich = (paar) => paar?.filter(Number.isFinite) || [];
  const reihen = [];
  let ohne = 0;
  for (const id of ids) {
    const p = baum.personen.get(id);
    const g = zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
    const t = zeitraum(p.tod_datum) ?? zeitraum(p.begraebnis_datum);
    if (!endlich(g).length && !endlich(t).length) { ohne++; continue; }
    const geboren = endlich(g).length ? Math.round(endlich(g).reduce((a, b) => a + b) / endlich(g).length) : null;
    const gestorben = endlich(t).length ? Math.round(endlich(t).reduce((a, b) => a + b) / endlich(t).length) : null;
    const lebt = !t && baum.moeglicherweiseLebend(id);
    // Fehlt ein Ende, steht der gestrichelte Teil für „unbekannt“ und behauptet keine Lebensdauer.
    const start = geboren ?? gestorben - 25;
    const ende = gestorben ?? (lebt ? heute : geboren + 25);
    reihen.push({ id, p, start, ende: Math.max(ende, start + 1), offenLinks: geboren === null || !Number.isFinite(g[0]), offenRechts: !lebt && (gestorben === null || !Number.isFinite(t[1])) });
  }
  reihen.sort((a, b) => a.start - b.start);
  if (!reihen.length) return { breite: 600, hoehe: 200, mitteX: 0, mitteY: 0, html: '<p class="sb-leernotiz">Für die Zeitleiste fehlen noch Lebensdaten. Trage bei mindestens einer Person ein Geburts- oder Todesjahr ein.</p>' };
  const min = Math.floor((Math.min(...reihen.map((r) => r.start)) - 5) / 25) * 25;
  const max = Math.ceil((Math.max(...reihen.map((r) => r.ende)) + 5) / 25) * 25;
  const JAHR = 5, ZEILE = 38, links = 30;
  const x = (jahr) => links + (jahr - min) * JAHR;
  const breite = x(max) + 240;
  const hoehe = KOPF + reihen.length * ZEILE + 110;
  const skala = [];
  const marken = [];
  for (let j = min; j <= max; j += 25) {
    skala.push(`<div style="left:${x(j) + 4}px;width:auto">${j}</div>`);
    marken.push(`<line x1="${x(j)}" x2="${x(j)}" y1="8" y2="${hoehe - 90}"/>`);
  }
  const balken = reihen.map((r, i) => {
    const y = KOPF + i * ZEILE;
    const w = Math.max(6, (r.ende - r.start) * JAHR);
    const ehen = (baum.partnerVon.get(r.id) || []).filter((e) => e.beginn && e.beginn >= r.start && e.beginn <= r.ende).map((e) => `<em style="left:${(e.beginn - r.start) * JAHR - 8}px" title="${esc(`${e.art} mit ${vollname(baum.personen.get(e.partner))}, ${e.datum}`)}">${paarzeichen(e)}</em>`).join("");
    const klassen = ["sb-leben", r.offenLinks && "offen-links", r.offenRechts && "offen-rechts", r.id === z.gewaehlt && "ist-gewaehlt", r.id === z.mitte && "ist-mitte"].filter(Boolean).join(" ");
    return `<button class="${klassen}" style="left:${x(r.start)}px;top:${y}px" data-person="${r.id}"><span class="sb-balken" style="width:${w}px">${ehen}</span><span class="sb-lebenstext">${esc(langname(r.p))} <small>${esc(lebenszeit(r.p))}</small></span></button>`;
  }).join("");
  const i = reihen.findIndex((r) => r.id === z.mitte);
  return {
    breite, hoehe, mitteX: i >= 0 ? x(reihen[i].start) : 0, mitteY: KOPF + Math.max(0, i) * ZEILE,
    html: `<div class="sb-gen sb-gen--jahre">${skala.join("")}</div><svg width="${breite}" height="${hoehe}" aria-hidden="true">${marken.join("")}</svg>${balken}${ohne ? `<p class="sb-leernotiz" style="top:${hoehe - 92}px">${mehrzahl(ohne, "Person fehlt", "Personen fehlen")} hier, weil kein Jahr bekannt ist.</p>` : ""}`
  };
}

export function zeichnen(baum, z, hilfen) {
  if (z.form === "faecher") return faecher(baum, z);
  if (z.form === "zeitleiste") return zeitleiste(baum, z);
  return kasten(baum, z, { vorfahren: ahnenplan, nachfahren: nachfahrenplan, sanduhr: sanduhrplan }[z.form](baum, z), hilfen);
}
