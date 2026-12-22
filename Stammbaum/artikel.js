/*
 * Biographien und Artikel: Auszeichnung lesen, Entwürfe aus den Daten formulieren, Seiten für Anzeige und Export bauen.
 * Der Text bleibt gut lesbares Markdown; Verweise stehen als [[Person 12|Otto]], [[Bild 3|Titel]], [[Quelle 4]], [[Artikel 2|Titel]].
 */
import { zeitraum } from "./daten.js";
import { esc, langname, lebenszeit, mehrzahl, vollname } from "./text.js";

export const ARTEN = ["Biographie", "Artikel", "Familiengeschichte", "Ort", "Ereignis", "Transkription", "Forschungsnotiz"];
const VERWEIS = /\[\[(Person|Bild|Quelle|Artikel)\s+(\d+)(?:\|([^\]\n]*))?\]\]/g;

/** Kennungen aller Verweise einer Sorte in einem Text. */
export const verweise = (text, sorte) => [...new Set([...text.matchAll(VERWEIS)].filter((m) => m[1] === sorte).map((m) => Number(m[2])))];

/** Text ohne Auszeichnung, etwa für Suche, Vorschau und GEDCOM. */
export function klartext(baum, text) {
  return text.replace(VERWEIS, (_, sorte, id, name) => (sorte === "Quelle" || sorte === "Bild" ? "" : name || (sorte === "Person" && baum.personen.has(Number(id)) ? vollname(baum.personen.get(Number(id))) : baum.artikel.get(Number(id))?.titel || "")))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1").replace(/^#{1,3}\s+|^>\s?|^[-*]\s+/gm, "").replace(/\*\*?([^*\n]+)\*\*?/g, "$1").replace(/[ \t]+([.,;])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}

/** Wandelt Text in sicheres HTML um. Alles wird zuerst maskiert, erst danach kommt die Auszeichnung dazu. */
export function textZuHtml(baum, text, { bild = () => "", fussnoten = [], klickbar = true, marke = "" } = {}) {
  const knopf = (sorte, id, name) => (klickbar ? `<button type="button" class="sb-link" data-${sorte}="${id}">${esc(name)}</button>` : `<span class="sb-verweis"${sorte === "person" ? ` data-verweis="${id}"` : ""}>${esc(name)}</span>`);
  const zeile = (roh) => {
    const teile = [];
    const merken = (html) => `\u0001${teile.push(html) - 1}\u0002`;
    const t = roh.replace(/[\u0001\u0002]/g, "").replace(VERWEIS, (_, sorte, nr, name) => {
      const id = Number(nr);
      if (sorte === "Person") return merken(baum.personen.has(id) ? knopf("person", id, name || vollname(baum.personen.get(id))) : esc(name || "Unbekannte Person"));
      if (sorte === "Artikel") return merken(baum.artikel.has(id) ? knopf("artikel", id, name || baum.artikel.get(id).titel || "Artikel") : esc(name || ""));
      if (sorte === "Bild") return merken(esc(name || baum.medien.get(id)?.titel || "Bild"));
      if (!baum.quellen.has(id)) return "";
      if (!fussnoten.includes(id)) fussnoten.push(id);
      return merken(`<sup title="${esc([baum.quellen.get(id).titel, baum.quellen.get(id).fundstelle].filter(Boolean).join(", "))}">${fussnoten.indexOf(id) + 1}</sup>`);
    }).replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, name, url) => merken(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`));
    return esc(t).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*\n]+)\*/g, "<em>$1</em>").replace(/\u0001(\d+)\u0002/g, (_, n) => teile[n]);
  };
  const html = [];
  for (const block of text.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    let zeilen = block.split("\n").filter((z) => z.trim());
    while (zeilen.length) {
      const erste = zeilen[0];
      const nimm = (passt) => { const n = []; while (zeilen.length && passt(zeilen[0])) n.push(zeilen.shift()); return n; };
      let m;
      if ((m = erste.match(/^(#{1,3})\s+(.+)$/))) { zeilen.shift(); html.push(`<h${m[1].length + 2}>${zeile(m[2])}</h${m[1].length + 2}>`); }
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(erste)) { zeilen.shift(); html.push("<hr>"); }
      else if (/^[-*]\s+/.test(erste)) html.push(`<ul>${nimm((z) => /^[-*]\s+/.test(z)).map((z) => `<li>${zeile(z.replace(/^[-*]\s+/, ""))}</li>`).join("")}</ul>`);
      else if (/^\d+[.)]\s+/.test(erste) && !/^\d{1,2}\.\s*\d{1,2}\.|^\d{1,2}\.\s+[A-ZÄ][a-zä]+\s+\d{4}/.test(erste)) html.push(`<ol>${nimm((z) => /^\d+[.)]\s+/.test(z)).map((z) => `<li>${zeile(z.replace(/^\d+[.)]\s+/, ""))}</li>`).join("")}</ol>`);
      else if (/^>\s?/.test(erste)) html.push(`<blockquote>${nimm((z) => /^>\s?/.test(z)).map((z) => zeile(z.replace(/^>\s?/, ""))).join("<br>")}</blockquote>`);
      else if ((m = erste.trim().match(/^\[\[Bild\s+(\d+)(?:\|([^\]]*))?\]\]$/))) {
        zeilen.shift();
        const id = Number(m[1]);
        const medium = baum.medien.get(id);
        const url = medium && bild(id);
        const legende = m[2] || medium?.titel || "";
        if (url) html.push(`<figure><img src="${url}" alt="${esc(medium.beschreibung || legende)}"${klickbar ? ` data-medium="${id}"` : ""}><figcaption>${esc([legende, medium.datum].filter(Boolean).join(", "))}</figcaption></figure>`);
        else if (medium) html.push(`<p class="sb-leise">${klickbar ? knopf("medium", id, legende || medium.dateiname) : esc(legende || medium.dateiname)}</p>`);
        else html.push('<p class="sb-leise">Dieses Bild ist nicht mehr im Stammbaum.</p>');
      } else html.push(`<p>${nimm((z) => !/^(#{1,3}\s|[-*]\s|>|\[\[Bild\s)/.test(z)).map(zeile).join(" ") || zeile(zeilen.shift())}</p>`);
    }
  }
  return html.join(marke);
}

/** Ganze Seite: Kopf, Lebensdaten bei Biographien, Text, Quellen. */
export function artikelSeite(baum, a, { bild, portraet = "", klickbar = true, ebene = "h2" } = {}) {
  const fussnoten = [];
  const text = textZuHtml(baum, a.text, { bild, fussnoten, klickbar });
  const p = a.person_id && baum.personen.get(a.person_id);
  const daten = p ? [["Geboren", [p.geburt_datum, p.geburt_ort]], ["Getauft", [p.taufe_datum, p.taufe_ort]], ["Gestorben", [p.tod_datum, p.tod_ort]], ["Begraben", [p.begraebnis_datum, p.begraebnis_ort]], ["Beruf", [p.beruf]], ...baum.metadaten("person", p.id).map((m) => [m.feld, [m.wert]])].map(([n, w]) => [n, w.filter(Boolean).join(", ")]).filter(([, w]) => w) : [];
  const angaben = [a.art, a.verfasser && `von ${a.verfasser}`, a.datum, a.stand === "Entwurf" ? "Entwurf" : ""].filter(Boolean).join(", ");
  const weitere = baum.metadaten("artikel", a.id);
  const tafel = (zeilen) => `<dl class="sb-angaben">${zeilen.map(([n, w]) => `<div><dt>${esc(n)}</dt><dd>${esc(w)}</dd></div>`).join("")}</dl>`;
  return `<article class="sb-text"><header>${portraet ? `<img class="sb-textbild" src="${portraet}" alt="">` : ""}<div><${ebene}>${esc(a.titel || "Ohne Titel")}</${ebene}><p class="sb-leise">${esc(angaben)}</p>${daten.length ? tafel(daten) : ""}</div></header>
    ${text || '<p class="sb-leise">Noch kein Text.</p>'}
    ${fussnoten.length ? `<h3>Quellen</h3><ol class="sb-fussnoten">${fussnoten.map((id) => { const q = baum.quellen.get(id); return `<li>${esc([q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "))}${/^https?:\/\//i.test(q.url) ? `, <a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${esc(q.url)}</a>` : ""}</li>`; }).join("")}</ol>` : ""}
    ${weitere.length || a.schlagworte ? tafel([...weitere.map((m) => [m.feld, m.wert]), ...(a.schlagworte ? [["Schlagworte", a.schlagworte]] : [])]) : ""}</article>`;
}

/* ---------- Entwurf aus den Daten ---------- */

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** „09.08.1899“ wird zu „am 9. August 1899“, „1899“ bleibt „1899“, „um 1868“ bleibt „um 1868“. */
export function datumSatz(text) {
  const t = text.trim();
  let m;
  if ((m = t.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{3,4})$/)) && MONATE[m[2] - 1]) return `am ${Number(m[1])}. ${MONATE[m[2] - 1]} ${m[3]}`;
  if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)) && MONATE[m[2] - 1]) return `am ${Number(m[3])}. ${MONATE[m[2] - 1]} ${m[1]}`;
  if ((m = t.match(/^(\d{1,2})[./](\d{4})$/)) && MONATE[m[1] - 1]) return `im ${MONATE[m[1] - 1]} ${m[2]}`;
  if (/^\d{1,2}\.\s*[A-Za-zä]+\s+\d{4}$/.test(t)) return `am ${t}`;
  if (/^[A-Za-zä]+\s+\d{4}$/.test(t) && MONATE.some((n) => t.startsWith(n))) return `im ${t}`;
  return t;
}
const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const aufzaehlen = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} und ${l[l.length - 1]}`);
const zahlwort = (n) => ["null", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"][n] ?? String(n);

/** Alter bei einem Ereignis; ohne Tagesangaben bleiben zwei Möglichkeiten. */
function alterBei(p, datum) {
  const tag = (t) => { const m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m && [Number(m[3]), Number(m[2]), Number(m[1])]; };
  const [a, b] = [tag(p.geburt_datum), tag(datum)];
  if (a && b) { const n = b[0] - a[0] - (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2]) ? 1 : 0); return n >= 0 ? `${n}` : ""; }
  const [g, e] = [zeitraum(p.geburt_datum), zeitraum(datum)];
  if (!g || !e || g[0] !== g[1] || e[0] !== e[1] || e[0] <= g[0]) return "";
  return `${e[0] - g[0] - 1} oder ${e[0] - g[0]}`;
}

/** Formuliert eine Lebensbeschreibung. Sie enthält ausschließlich, was eingetragen ist. */
export function entwurf(baum, id) {
  const p = baum.personen.get(id);
  const er = { m: "Er", w: "Sie" }[p.geschlecht] || p.vorname || "Die Person";
  const er2 = { m: "er", w: "sie" }[p.geschlecht] || p.vorname || "die Person";
  const link = (x, lang = true) => { const q = baum.personen.get(x); return `[[Person ${x}|${(lang ? langname(q) : q.vorname || vollname(q)).replace(/[\]|]/g, "")}]]`; };
  const belege = (bezug) => [...baum.quellen.values()].filter((q) => q.person_id === id && q.bezug === bezug).map((q) => `[[Quelle ${q.id}]]`).join("");
  const wann = (d) => (d ? ` ${datumSatz(d)}` : "");
  const wo = (o) => (o ? ` in ${o}` : "");
  const absaetze = [];
  const eltern = (baum.elternVon.get(id) || []).filter((e) => e.art === "leiblich");
  const alsKind = eltern.length ? ` als ${{ m: "Sohn", w: "Tochter" }[p.geschlecht] || "Kind"} von ${aufzaehlen(eltern.map((e) => link(e.id) + (baum.personen.get(e.id).beruf ? ` (${baum.personen.get(e.id).beruf})` : "")))}` : "";
  const start = [];
  if (p.geburt_datum || p.geburt_ort || alsKind) start.push(`**${langname(p)}** wurde${wann(p.geburt_datum)}${wo(p.geburt_ort)}${alsKind} geboren.${belege("Geburt")}`);
  else start.push(`Über Geburt und Herkunft von **${langname(p)}** ist bisher nichts bekannt.`);
  if (p.taufe_datum || p.taufe_ort) start.push(`Die Taufe fand${wann(p.taufe_datum)}${wo(p.taufe_ort)} statt.${belege("Taufe")}`);
  for (const e of (baum.elternVon.get(id) || []).filter((x) => x.art !== "leiblich")) start.push(`${er} wuchs als ${e.art === "adoptiert" ? "Adoptivkind" : "Pflegekind"} bei ${link(e.id)} auf.`);
  const geschwister = baum.geschwister(id);
  if (geschwister.length) start.push(`${geschwister.length === 1 ? "Bekannt ist ein Geschwisterteil" : `Bekannt sind ${zahlwort(geschwister.length)} Geschwister`}: ${aufzaehlen(geschwister.map((g) => link(g, false) + (baum.geburtsjahr(g) ? ` (${baum.geburtsjahr(g)})` : "")))}.`);
  absaetze.push(start.join(" "));
  const mitte = [];
  if (p.beruf) mitte.push(`Als Beruf oder Stand ist überliefert: ${p.beruf}.${belege("Beruf")}`);
  if (mitte.length) absaetze.push(mitte.join(" "));

  const familien = baum.familien(id).filter((f) => f.ehe || f.kinder.length);
  familien.forEach((f, i) => {
    const s = [];
    const e = f.ehe;
    if (e?.art === "Ehe") {
      const alter = e.datum ? alterBei(p, e.datum) : "";
      s.push(`${e.datum ? gross(datumSatz(e.datum)) : "Zu unbekannter Zeit"} heiratete ${er2}${alter ? ` im Alter von ${alter} Jahren` : ""}${wo(e.ort)} ${link(f.partner)}.${i ? "" : belege("Heirat")}`);
    } else if (e) s.push(`${e.datum ? gross(datumSatz(e.datum)) : "Zu unbekannter Zeit"} begann die ${e.art} mit ${link(f.partner)}.`);
    else if (f.partner) s.push(`Mit ${link(f.partner)} hatte ${er2} gemeinsame Kinder; eine Ehe ist nicht belegt.`);
    if (f.kinder.length) s.push(`${f.partner ? "Aus dieser Verbindung" : "Außerdem"} ${f.kinder.length === 1 ? "ist ein Kind" : `sind ${zahlwort(f.kinder.length)} Kinder`} bekannt: ${aufzaehlen(f.kinder.map((k) => link(k.id, false) + (baum.geburtsjahr(k.id) ? ` (${baum.geburtsjahr(k.id)})` : "")))}.`);
    const ende = { geschieden: "wurde geschieden", getrennt: "endete mit der Trennung", annulliert: "wurde annulliert" }[e?.ende_art];
    if (ende) { const [verb, ...rest] = ende.split(" "); s.push(`Die ${e.art} ${verb}${wann(e.ende_datum)} ${rest.join(" ")}.`); }
    if (e?.ende_art === "verwitwet") { const q = baum.personen.get(f.partner); s.push(`Sie endete mit dem Tod${q.tod_datum ? ` von ${q.vorname || vollname(q)} (${q.tod_datum})` : ""}.`); }
    absaetze.push(s.join(" "));
  });
  const stationen = (baum.ereignisseVon.get(id) || []).filter((x) => x.ereignis.art !== "Verbindung" && !(x.rolle === "Hauptperson" && /^(taufe|heirat)$/i.test(x.ereignis.art)));
  if (stationen.length) absaetze.push(`Weitere Stationen:\n\n${stationen.map(({ ereignis: e, rolle }) => { const haupt = e.beteiligte.find((b) => b.rolle === "Hauptperson" && b.id !== id); return `- ${[e.datum, e.ort].filter(Boolean).join(", ") || "Undatiert"}: ${rolle === "Hauptperson" ? e.art : `${rolle} bei ${e.art}${haupt ? ` von ${link(haupt.id)}` : ""}`}${e.beschreibung ? `. ${e.beschreibung}` : ""}`; }).join("\n")}`);
  if (p.tod_datum || p.tod_ort) {
    const alter = p.tod_datum ? alterBei(p, p.tod_datum) : "";
    let s = `${er} starb${wann(p.tod_datum)}${wo(p.tod_ort)}${alter ? ` im Alter von ${alter} Jahren` : ""}.${belege("Tod")}`;
    if (p.begraebnis_datum || p.begraebnis_ort) s += ` Das Begräbnis war${wann(p.begraebnis_datum)}${wo(p.begraebnis_ort)}.${belege("Begräbnis")}`;
    absaetze.push(s);
  } else if (p.verstorben) absaetze.push(`Wann und wo ${er2} starb, ist noch nicht bekannt.`);
  return absaetze.join("\n\n");
}

/** Allgemein bekannte Daten zur deutschen Geschichte als Einordnung. */
export const EREIGNISSE = [[1789, "Beginn der Französischen Revolution"], [1806, "Schlacht bei Jena und Auerstedt, Ende des Heiligen Römischen Reiches"], [1813, "Völkerschlacht bei Leipzig"], [1815, "Wiener Kongress; Naumburg und Umgebung kommen an Preußen"], [1848, "Revolution in den deutschen Staaten"], [1871, "Gründung des Deutschen Reiches"], [1914, "Beginn des Ersten Weltkriegs"], [1918, "Kriegsende und Novemberrevolution"], [1923, "Höhepunkt der Inflation"], [1933, "Machtübernahme der Nationalsozialisten"], [1939, "Beginn des Zweiten Weltkriegs"], [1945, "Ende des Zweiten Weltkriegs"], [1949, "Gründung der Bundesrepublik und der DDR"], [1961, "Bau der Berliner Mauer"], [1989, "Fall der Berliner Mauer"], [1990, "Deutsche Einheit"]];
export function zeitgeschichte(baum, id) {
  const [g, t] = [baum.geburtsjahr(id), baum.todesjahr(id)];
  if (!g) return "";
  const p = baum.personen.get(id);
  const genau = (zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum))?.every((x) => x === g);
  const bis = t ?? (baum.moeglicherweiseLebend(id) ? new Date().getFullYear() : g + 60);
  const liste = EREIGNISSE.filter(([j]) => j > g && j <= bis);
  return liste.length ? `## Zeitgeschichte\n\n${liste.map(([j, text]) => `- **${j}:** ${text} (Alter ${genau ? `${j - g - 1} oder ${j - g}` : `ungefähr ${j - g}`})`).join("\n")}` : "";
}

/** Verlinkt vollständige Namen aus dem Stammbaum, sofern sie dort nur einmal vorkommen. */
export function namenVerknuepfen(baum, text, ohne) {
  const namen = new Map();
  for (const p of baum.personen.values()) for (const n of new Set([p.nachname, p.ehename].filter(Boolean).map((f) => `${p.vorname} ${f}`))) if (p.vorname) namen.set(n, namen.has(n) ? null : p.id);
  let anzahl = 0;
  const liste = [...namen].filter(([, id]) => id && id !== ohne).sort((a, b) => b[0].length - a[0].length).filter(([n]) => text.includes(n));
  // Bestehende Verweise und Links bleiben unangetastet.
  const teile = text.split(/(\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\))/);
  for (let i = 0; i < teile.length; i += 2) {
    const platz = [];
    for (const [n, id] of liste) teile[i] = teile[i].replace(new RegExp(`(?<![\\p{L}\\d])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "gu"), () => { anzahl++; return `\u0001${platz.push(`[[Person ${id}|${n}]]`) - 1}\u0002`; });
    teile[i] = teile[i].replace(/\u0001(\d+)\u0002/g, (_, n) => platz[n]);
  }
  return { text: teile.join(""), anzahl };
}

/** Auftrag an ein KI-Programm, aus den belegten Angaben einen flüssigen Text zu machen. */
export function kiBiographie(baum, a) {
  const id = a.person_id;
  return `Formuliere aus den Angaben unten eine kleine Biographie auf Deutsch, etwa 200 bis 400 Wörter, sachlich und gut lesbar.

Regeln:
- Verwende nur die Angaben unten. Erfinde keine Daten, Orte, Gefühle oder Erlebnisse.
- Allgemeines zur Zeit darf vorkommen, aber nur als solches erkennbar.
- Lass Verweise wie [[Person 12|Name]] und [[Quelle 3]] genau so stehen, wo sie inhaltlich passen.
- Zwischenüberschriften mit ##, sonst kein Markdown. Antworte nur mit dem Text.

Angaben:
${entwurf(baum, id)}
${baum.metadaten("person", id).map((m) => `${m.feld}: ${m.wert}`).join("\n")}
${baum.personen.get(id).notiz ? `\nNotizen: ${baum.personen.get(id).notiz}` : ""}${a.text.trim() ? `\n\nBisheriger Text:\n${a.text}` : ""}`;
}

/* ---------- Familienbuch ---------- */

/** Ein zusammenhängendes Buch: Titel, Biographien in Ahnenfolge, übrige Artikel, Ahnenliste. */
export function familienbuch(baum, { titel, meta, folge, liste, bild, portraet }) {
  const biographien = [];
  const gesehen = new Set();
  for (const id of [...folge, ...baum.personen.keys()]) {
    if (gesehen.has(id)) continue;
    gesehen.add(id);
    for (const a of baum.artikel.values()) if (a.person_id === id) biographien.push(a);
  }
  const artikel = [...baum.artikel.values()].filter((a) => !a.person_id);
  const teile = [`<header class="sb-buchtitel"><h1>${esc(titel)}</h1>${meta.beschreibung ? `<p>${esc(meta.beschreibung)}</p>` : ""}<p class="sb-leise">${esc([meta.bearbeitung && `Bearbeitet von ${meta.bearbeitung}`, `Stand ${new Date().toLocaleDateString("de-DE")}`, mehrzahl(baum.personen.size, "Person", "Personen")].filter(Boolean).join(", "))}</p>${meta.rechte ? `<p class="sb-leise">${esc(meta.rechte)}</p>` : ""}</header>`];
  const kapitel = (name, l) => l.length && teile.push(`<h2 class="sb-kapitel">${name}</h2>`, ...l.map((a) => artikelSeite(baum, a, { bild, portraet: a.person_id ? portraet(a.person_id) : "", klickbar: false, ebene: "h2" })));
  const inhalt = [...biographien, ...artikel];
  if (inhalt.length > 1) teile.push(`<h3>Inhalt</h3><ul>${inhalt.map((a) => `<li>${esc(a.titel || "Ohne Titel")}</li>`).join("")}<li>Ahnenliste</li></ul>`);
  kapitel("Lebensbilder", biographien);
  kapitel("Artikel", artikel);
  teile.push(`<h2 class="sb-kapitel">Ahnenliste</h2>${liste}`);
  return `<div class="sb-text sb-buch">${teile.join("")}</div>`;
}

export const kurzfassung = (baum, a, laenge = 180) => { const t = klartext(baum, a.text).replace(/\s+/g, " "); return t.length > laenge ? `${t.slice(0, laenge).replace(/\s\S*$/, "")} …` : t; };
export const personZeile = (p) => [langname(p), lebenszeit(p)].filter(Boolean).join(", ");

/** Kurzfassung in ganzen Sätzen: aus der Biographie, sonst aus den eingetragenen Daten. */
export function kurztext(baum, id, laenge) {
  const bio = [...baum.artikel.values()].find((a) => a.person_id === id && a.text.trim());
  const text = klartext(baum, (bio ? bio.text : entwurf(baum, id)).split(/\n\n(?:Weitere Stationen|## )/)[0]).replace(/\*\*/g, "").split(/\n+/).filter((t) => t.trim()).join(" ");
  let kurz = "";
  for (const s of text.match(/[^.!?]+(?:\d{1,2}\.\s[^.!?]+)*[.!?]+/g) || [text]) { if (kurz.length + s.length > laenge && kurz) break; kurz += s; }
  return kurz.trim();
}
