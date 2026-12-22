/* Berichte zum Drucken oder Weitergeben. Jeder liefert fertiges, maskiertes HTML. */
import { verwandtschaft, lebenslauf } from "./klug.js";
import { esc, langname, vollname, lebenszeit, mehrzahl } from "./text.js";

export const BERICHTE = {
  person: ["Personenblatt", "Alles zu einer Person auf einem Blatt"],
  familie: ["Familienblatt", "Eltern, Ehen und Kinder mit Lebensdaten"],
  nachkommen: ["Nachkommenliste", "Alle Nachkommen, nach Generationen nummeriert"],
  verwandte: ["Verwandtschaftsliste", "Alle Blutsverwandten mit Verwandtschaftsgrad"],
  orte: ["Ortsregister", "Wer kommt an welchem Ort vor?"],
  quellen: ["Quellenverzeichnis", "Alle Quellen mit den Personen, die sie belegen"]
};
const NUR_PERSON = new Set(["person", "familie", "nachkommen", "verwandte"]);
export const brauchtPerson = (art) => NUR_PERSON.has(art);

const datumOrt = (d, o) => [d, o].filter(Boolean).join(", ");
const daten = (p) => [["*", p.geburt_datum, p.geburt_ort], ["~", p.taufe_datum, p.taufe_ort], ["†", p.tod_datum, p.tod_ort], ["▭", p.begraebnis_datum, p.begraebnis_ort]].filter(([, d, o]) => d || o).map(([z, d, o]) => `${z} ${datumOrt(d, o)}`).join("; ");
const tafel = (kopf, zeilen) => `<table class="sb-bericht"><thead><tr>${kopf.map((k) => `<th>${esc(k)}</th>`).join("")}</tr></thead><tbody>${zeilen.map((z) => `<tr>${z.map((x) => `<td>${esc(x ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const angaben = (zeilen) => `<dl class="sb-angaben">${zeilen.filter(([, w]) => w).map(([n, w]) => `<div><dt>${esc(n)}</dt><dd>${esc(w)}</dd></div>`).join("")}</dl>`;

/** Orte mit allen Personen und Anlässen. */
export function ortsverzeichnis(baum) {
  const orte = new Map();
  const dazu = (ort, person, anlass, datum) => {
    if (!ort) return;
    if (!orte.has(ort)) orte.set(ort, []);
    orte.get(ort).push({ person, anlass, datum });
  };
  for (const p of baum.personen.values()) for (const [f, a] of [["geburt", "geboren"], ["taufe", "getauft"], ["tod", "gestorben"], ["begraebnis", "begraben"]]) dazu(p[`${f}_ort`], p.id, a, p[`${f}_datum`]);
  for (const p of baum.personen.values()) for (const e of baum.partnerVon.get(p.id) || []) dazu(e.ort, p.id, e.art === "Ehe" ? "Heirat" : e.art, e.datum);
  for (const e of baum.ereignisse.values()) for (const b of e.beteiligte) dazu(e.ort, b.id, b.rolle === "Hauptperson" ? e.art : `${b.rolle} bei ${e.art}`, e.datum);
  return orte;
}

/** Gleiche Quellen werden über Titel und Adresse zusammengefasst. */
export function quellenverzeichnis(baum) {
  const l = new Map();
  for (const q of baum.quellen.values()) { const k = q.titel.trim() || "Quelle ohne Titel"; if (!l.has(k)) l.set(k, []); l.get(k).push(q); }
  return [...l].sort((a, b) => a[0].localeCompare(b[0], "de"));
}

function personenblatt(baum, id) {
  const p = baum.personen.get(id);
  const quellen = [...baum.quellen.values()].filter((q) => q.person_id === id);
  const fragen = baum.q("SELECT text FROM frage WHERE person_id = ? AND erledigt = 0", [id]);
  const eltern = (baum.elternVon.get(id) || []).map((e) => `${langname(baum.personen.get(e.id))}${e.art === "leiblich" ? "" : ` (${e.art})`}`).join(" und ");
  return `${angaben([["Geboren", datumOrt(p.geburt_datum, p.geburt_ort)], ["Getauft", datumOrt(p.taufe_datum, p.taufe_ort)], ["Gestorben", datumOrt(p.tod_datum, p.tod_ort)], ["Begraben", datumOrt(p.begraebnis_datum, p.begraebnis_ort)], ["Beruf", p.beruf], ["Eltern", eltern], ...baum.metadaten("person", id).map((m) => [m.feld, m.wert])])}
    <h3>Lebenslauf</h3>${tafel(["Datum", "Alter", "Ereignis", "Ort"], lebenslauf(baum, id, (x) => vollname(baum.personen.get(x))).map((l) => [l.datum || "?", l.alter || "", l.text, l.ort]))}
    ${p.notiz ? `<h3>Notizen</h3>${p.notiz.split(/\n+/).map((t) => `<p>${esc(t)}</p>`).join("")}` : ""}
    ${quellen.length ? `<h3>Quellen</h3><ol>${quellen.map((q) => `<li>${esc([q.titel || "Quelle ohne Titel", q.fundstelle, q.bezug && `belegt: ${q.bezug}`].filter(Boolean).join(", "))}</li>`).join("")}</ol>` : ""}
    ${fragen.length ? `<h3>Offene Fragen</h3><ul>${fragen.map((f) => `<li>${esc(f.text)}</li>`).join("")}</ul>` : ""}`;
}

function familienblatt(baum, id) {
  const zeile = (x, art) => { const p = baum.personen.get(x); return [art, langname(p), datumOrt(p.geburt_datum, p.geburt_ort), datumOrt(p.tod_datum, p.tod_ort), p.beruf]; };
  const kopf = ["", "Name", "Geboren", "Gestorben", "Beruf"];
  const eltern = baum.elternVon.get(id) || [];
  return `${tafel(kopf, [zeile(id, "Person"), ...eltern.map((e) => zeile(e.id, { m: "Vater", w: "Mutter" }[baum.personen.get(e.id).geschlecht] || "Elternteil"))])}
    ${baum.familien(id).map((f) => `<h3>${esc(f.partner ? `${f.ehe ? f.ehe.art : "Kinder"} mit ${langname(baum.personen.get(f.partner))}` : "Weitere Kinder")}</h3>${f.ehe && (f.ehe.datum || f.ehe.ort || f.ehe.ende_art) ? `<p>${esc([datumOrt(f.ehe.datum, f.ehe.ort), [f.ehe.ende_art, f.ehe.ende_datum].filter(Boolean).join(" ")].filter(Boolean).join("; "))}</p>` : ""}${tafel(kopf, [...(f.partner ? [zeile(f.partner, "Partner")] : []), ...f.kinder.map((k, i) => zeile(k.id, `Kind ${i + 1}`))])}`).join("")}`;
}

/** Nummerierung nach d'Aboville: 1.2.3 ist das dritte Kind des zweiten Kindes. */
function nachkommenliste(baum, id) {
  const zeilen = [];
  const gesehen = new Set();
  const gehen = (x, nummer, tiefe) => {
    const p = baum.personen.get(x);
    const schon = gesehen.has(x);
    const paare = (baum.partnerVon.get(x) || []).map((e) => `${e.art === "Ehe" ? "⚭" : "⚯"} ${[datumOrt(e.datum, e.ort), langname(baum.personen.get(e.partner))].filter(Boolean).join(" ")}`);
    zeilen.push(`<div class="sb-nachkomme" style="margin-left:${Math.min(tiefe, 9) * 18}px"><p><strong>${nummer} ${esc(langname(p))}</strong>${p.beruf ? `, ${esc(p.beruf)}` : ""}</p>${schon ? "<p>Siehe oben.</p>" : [daten(p), ...paare].filter(Boolean).map((t) => `<p class="sb-leise">${esc(t)}</p>`).join("")}</div>`);
    if (schon || zeilen.length > 3000) return;
    gesehen.add(x);
    (baum.kinderVon.get(x) || []).forEach((k, i) => gehen(k.id, `${nummer}.${i + 1}`, tiefe + 1));
  };
  gehen(id, "1", 0);
  return `<p>${mehrzahl(gesehen.size - 1, "Nachkomme", "Nachkommen")}. Die Nummer zeigt den Weg: 1.2.3 ist das dritte Kind des zweiten Kindes.</p>${zeilen.join("")}`;
}

/** Alle Blutsverwandten: erst hinauf zu den Vorfahren, dann von dort hinab. */
export function verwandte(baum, id) {
  const ahnen = new Set([id]);
  for (const x of ahnen) for (const e of baum.elternVon.get(x) || []) if (e.art === "leiblich") ahnen.add(e.id);
  const alle = new Set(ahnen);
  for (const x of alle) for (const k of baum.kinderVon.get(x) || []) if (k.art === "leiblich") alle.add(k.id);
  alle.delete(id);
  return [...alle].slice(0, 3000).map((x) => ({ id: x, wort: verwandtschaft(baum, id, x)?.wort || "" }));
}

export function bericht(baum, art, id) {
  const [name] = BERICHTE[art];
  const p = id && baum.personen.get(id);
  const vergleich = new Intl.Collator("de").compare;
  const inhalt = {
    person: () => personenblatt(baum, id), familie: () => familienblatt(baum, id), nachkommen: () => nachkommenliste(baum, id),
    verwandte: () => { const l = verwandte(baum, id); return `<p>${mehrzahl(l.length, "Verwandte oder Verwandter", "Verwandte")}</p>${tafel(["Verhältnis", "Name", "Lebenszeit"], l.sort((a, b) => vergleich(a.wort, b.wort) || vergleich(baum.personen.get(a.id).nachname, baum.personen.get(b.id).nachname)).map((v) => [v.wort, langname(baum.personen.get(v.id)), lebenszeit(baum.personen.get(v.id))]))}`; },
    orte: () => [...ortsverzeichnis(baum)].sort((a, b) => vergleich(a[0], b[0])).map(([ort, l]) => { const je = new Map(); for (const x of l) je.set(x.person, [...(je.get(x.person) || []), [x.anlass, x.datum].filter(Boolean).join(" ")]); return `<h3>${esc(ort)}</h3><ul>${[...je].sort((a, b) => vergleich(baum.personen.get(a[0]).nachname, baum.personen.get(b[0]).nachname)).map(([x, w]) => `<li>${esc(`${langname(baum.personen.get(x))}: ${w.join(", ")}`)}</li>`).join("")}</ul>`; }).join(""),
    quellen: () => quellenverzeichnis(baum).map(([t, l]) => `<h3>${esc(t)}</h3><ul>${l.map((q) => `<li>${esc([q.fundstelle, langname(baum.personen.get(q.person_id)), q.bezug].filter(Boolean).join(", "))}</li>`).join("")}</ul>`).join("")
  }[art]();
  return { titel: brauchtPerson(art) ? `${name} ${vollname(p)}` : name, inhalt: `<article class="sb-text sb-buch"><h2>${esc(brauchtPerson(art) ? langname(p) : name)}</h2>${brauchtPerson(art) ? `<p class="sb-leise">${esc(name)}, Stand ${new Date().toLocaleDateString("de-DE")}</p>` : ""}${inhalt}</article>` };
}
