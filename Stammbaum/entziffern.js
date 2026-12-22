/* Hilft beim Entziffern: sucht bekannte Wörter, die wie das Gelesene aussehen, und kennt die typischen Verwechslungen der Kurrentschrift. */
import { GLOSSAR, ortsnamen } from "./nachschlagen.js";

/* In deutscher Schreibschrift leicht zu verwechseln; der Wert sagt, wie wenig ein Tausch zählt. */
const AEHNLICH = new Map();
for (const [gruppe, kosten] of [["enu", 0.25], ["nrvw", 0.4], ["mnw", 0.4], ["hsf", 0.35], ["ij", 0.15], ["iy", 0.25], ["ck", 0.4], ["kt", 0.45], ["ao", 0.4], ["ceo", 0.45], ["gpqy", 0.4], ["ld", 0.5], ["bl", 0.45], ["lt", 0.45], ["zx", 0.4], ["sß", 0.2], ["uü", 0.15], ["aä", 0.15], ["oö", 0.15], ["dt", 0.3], ["bp", 0.3], ["fv", 0.2], ["gk", 0.4], ["rx", 0.45]]) {
  for (const a of gruppe) for (const b of gruppe) if (a !== b) AEHNLICH.set(a + b, Math.min(kosten, AEHNLICH.get(a + b) ?? 1));
}
/* Große Anfangsbuchstaben sehen einander anders ähnlich als kleine. */
const GROSS = new Map();
for (const [gruppe, kosten] of [["BLC", 0.35], ["KRN", 0.35], ["GSE", 0.4], ["ESC", 0.4], ["IJT", 0.25], ["UAO", 0.45], ["VWN", 0.35], ["FTJ", 0.4], ["MNW", 0.35], ["DO", 0.45], ["PV", 0.45], ["HS", 0.45]]) {
  for (const a of gruppe) for (const b of gruppe) if (a !== b) GROSS.set((a + b).toLowerCase(), Math.min(kosten, GROSS.get((a + b).toLowerCase()) ?? 1));
}

const VORNAMEN = "Johann Georg|Johannes|Christoph|Christian|Gottfried|Gottlieb|Gottlob|Friedrich|Heinrich|Andreas|Michael|Martin|Matthias|Nikolaus|Philipp|Tobias|Valentin|Balthasar|Caspar|Melchior|Zacharias|Samuel|David|Adam|Abraham|Elias|Jakob|Joachim|Wilhelm|August|Traugott|Leberecht|Ferdinand|Anna|Maria|Magdalena|Margaretha|Dorothea|Elisabeth|Christina|Christiane|Rosina|Regina|Sabina|Susanna|Barbara|Catharina|Eva|Sophia|Johanna|Friederike|Wilhelmine|Henriette|Charlotte|Amalie|Caroline|Ernestine|Juliane|Ursula|Gertrud|Kunigunde|Apollonia|Brigitta".split("|");
const BERUFE = "Winzer|Müller|Leineweber|Tuchmacher|Hufschmied|Böttcher|Schäfer|Fischer|Zimmermann|Schulmeister|Steinmetz|Handarbeiter|Tagelöhner|Schuhmacher|Schneider|Gastwirt|Küster|Kantor|Pfarrer|Anspänner|Hüfner|Kossät|Häusler|Einwohner|Nachbar|Bürger|Bäcker|Fleischer|Tischler|Maurer|Schlosser|Gärtner|Soldat|Musketier|Bergmann|Flößer|Kaufmann|Krämer|Amtmann|Richter|Schultheiß|Hebamme|Köhler|Gerber|Wagner|Stellmacher|Sattler|Seiler|Glaser|Töpfer|Förster|Barbier|Bader|Apotheker|Drechsler|Hintersättler|Gerichtsschöppe|Landrichter|Kirchenvorsteher|Posamentierer|Seifensieder".split("|");
const FORMELN = "ehelicher|unehelicher|hinterlassener|hinterlassene|nachgelassene|weiland|allhier|daselbst|gewesener|ehrbar|tugendsame|Jungfer|Junggeselle|Hausfrau|Eheweib|Söhnlein|Töchterlein|Gevattern|Taufzeugen|proklamiert|copuliert|begraben|gestorben|getauft|geboren|Auszehrung|Schlagfluss|Blattern|Wassersucht|Stickfluss|Altersschwäche".split("|");

export function woerterbuch(baum) {
  const w = new Map(); // Wort -> { arten, anzahl }
  const dazu = (wort, art, n = 1) => { const t = wort.trim(); if (t.length < 2 || /\d/.test(t)) return; const k = t.toLowerCase(); const e = w.get(k) || { wort: t, arten: new Set(), anzahl: 0 }; e.arten.add(art); e.anzahl += n; w.set(k, e); };
  for (const p of baum.personen.values()) {
    for (const x of p.vorname.split(/[\s-]+/)) dazu(x, "Vorname");
    for (const x of [p.nachname, p.ehename]) if (x) dazu(x, "Familienname");
    for (const x of [p.geburt_ort, p.taufe_ort, p.tod_ort, p.begraebnis_ort]) if (x) dazu(x.split(/[,(]/)[0], "Ort");
    for (const x of p.beruf.split(/[,;/]/)) if (x) dazu(x, "Beruf");
  }
  VORNAMEN.flatMap((x) => x.split(" ")).forEach((x) => dazu(x, "Vorname", 0));
  BERUFE.forEach((x) => dazu(x, "Beruf", 0));
  FORMELN.forEach((x) => dazu(x, "Formel", 0));
  ortsnamen().forEach((x) => dazu(x, "Ort", 0));
  for (const [gruppe, l] of GLOSSAR) if (gruppe !== "Zeichen") for (const [worte] of l) for (const x of worte.split(/[,/]/)) if (/^\s*\p{L}[\p{L}\s]+$/u.test(x)) dazu(x, gruppe === "Berufe" ? "Beruf" : gruppe, 0);
  return [...w.values()];
}

/** Gewichteter Abstand; „?“ steht für einen beliebigen Buchstaben, „*“ für beliebig viele. */
function schreibabstand(gelesen, wort, grenze) {
  const [a, b] = [gelesen, wort];
  let vorletzte = null;
  let alt = Array.from({ length: b.length + 1 }, (_, j) => j * 0.9);
  if (a[0] === "*") alt = alt.map(() => 0);
  for (let i = 1; i <= a.length; i++) {
    const c = a[i - 1];
    const stern = c === "*";
    const neu = [stern ? alt[0] : alt[0] + (c === "?" ? 0.6 : 0.9)];
    for (let j = 1; j <= b.length; j++) {
      const d = b[j - 1];
      if (stern) { neu[j] = Math.min(alt[j], neu[j - 1], alt[j - 1]); continue; }
      const tausch = c === "?" || c === d ? 0 : (i === 1 && j === 1 ? GROSS.get(c + d) : undefined) ?? AEHNLICH.get(c + d) ?? 1;
      neu[j] = Math.min(alt[j - 1] + tausch, alt[j] + (c === "?" ? 0.6 : 0.9), neu[j - 1] + 0.9);
      // Doppelte Verwechslung: „m“ für „nn“ oder „in“, „w“ für „ru“, „ch“ für „h“
      if (j > 1 && /^(m(nn|in|ni|un|nu|en)|w(ru|ri|nr|vi)|n(ii|ri)|ß(ss|sz)|h(ch|sch))$/.test(c + b.slice(j - 2, j))) neu[j] = Math.min(neu[j], alt[j - 2] + 0.35);
      if (i > 1 && /^((nn|in|ni|un|nu|en)m|(ru|ri|vi)w|ssß|(ch)h)$/.test(a.slice(i - 2, i) + d) && vorletzte) neu[j] = Math.min(neu[j], vorletzte[j - 1] + 0.35);
    }
    if (Math.min(...neu) > grenze) return Infinity;
    [vorletzte, alt] = [alt, neu];
  }
  return alt[b.length];
}

/** Die besten Lesarten, häufige Wörter aus dem eigenen Stammbaum zuerst. */
export function entziffern(woerter, eingabe, art = "") {
  const gelesen = eingabe.trim().toLowerCase().replace(/[.…]{2,}/g, "*").replace(/\s+/g, " ");
  if (gelesen.replace(/[?*]/g, "").length < 2) return [];
  const grenze = Math.max(0.9, gelesen.replace(/\*/g, "").length * 0.28);
  return woerter.filter((w) => !art || w.arten.has(art)).map((w) => ({ ...w, abstand: schreibabstand(gelesen, w.wort.toLowerCase(), grenze) }))
    .filter((w) => w.abstand <= grenze).map((w) => ({ ...w, punkte: w.abstand - Math.min(0.5, Math.log1p(w.anzahl) * 0.09) }))
    .sort((a, b) => a.punkte - b.punkte).slice(0, 14);
}
