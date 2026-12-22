/*
 * Regeln, die mitdenken: Hinweise auf Fehler und fehlende Verbindungen, Plan für Archivbesuche,
 * Fragen in normalem Deutsch. Alles rechnet auf dem eigenen Gerät, jeder Vorschlag nennt seinen Grund.
 */
import { zeitraum } from "./daten.js";
import { geburtSchaetzen, klang, verwandtschaft } from "./klug.js";
import { vorfahrenAbstand } from "./fragen.js";
import { abfragen, ABFRAGEFELDER } from "./auswertung.js";
import { langname, vollname, mehrzahl } from "./text.js";

export const kern = (ort) => String(ort || "").split(/[,(/]/)[0].trim();
const tag = (t) => { const m = String(t).match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m && [Number(m[3]), Number(m[2]), Number(m[1])]; };
const zahl = (t) => Date.UTC(t[0], t[1] - 1, t[2]) / 864e5;
const genau = (s) => s && s[0] === s[1];
const geburt = (p) => zeitraum(p.geburt_datum) ?? zeitraum(p.taufe_datum);
const tod = (p) => zeitraum(p.tod_datum) ?? zeitraum(p.begraebnis_datum);

/** Zahl der Tippfehler zwischen zwei Wörtern, ab `grenze` wird abgebrochen. */
export function abstand(a, b, grenze = 3) {
  if (Math.abs(a.length - b.length) >= grenze) return grenze;
  let alt = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const neu = [i];
    for (let j = 1; j <= b.length; j++) neu[j] = Math.min(alt[j] + 1, neu[j - 1] + 1, alt[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...neu) >= grenze) return grenze;
    alt = neu;
  }
  return alt[b.length];
}

/** Lernt aus dem eigenen Stammbaum, welcher Vorname zu welchem Geschlecht gehört. */
const WEIBLICH = "anna maria dorothea magdalena rosina sabina elisabeth christina regina eva johanna barbara susanna friederike christiane wilhelmine caroline johanne amalie henriette auguste louise luise emma martha minna bertha helene clara ida hedwig elsa frieda margarethe gertrud ilse hildegard erika ursula käthe edith ruth katharina catharina julia sophia sophie charlotte marie";
const MAENNLICH = "hans georg andreas christoph martin michael tobias johann christian gottfried caspar balthasar adam gottlob friedrich august gottlieb wilhelm ferdinand traugott ernst heinrich eduard hermann otto paul richard franz emil max gustav albert robert bruno karl carl werner heinz kurt gerhard helmut rudolf walter peter jakob jacob joseph josef thomas matthias philipp samuel david";
export function geschlechtskunde(baum) {
  const n = new Map();
  const dazu = (w, m, f) => { const x = n.get(w) || [0, 0]; n.set(w, [x[0] + m, x[1] + f]); };
  WEIBLICH.split(" ").forEach((w) => dazu(w, 0, 2));
  MAENNLICH.split(" ").forEach((w) => dazu(w, 2, 0));
  for (const p of baum.personen.values()) if (p.geschlecht === "m" || p.geschlecht === "w") for (const w of p.vorname.toLowerCase().split(/[\s-]+/)) if (w) dazu(w, p.geschlecht === "m" ? 1 : 0, p.geschlecht === "w" ? 1 : 0);
  return (vorname) => {
    let [m, f] = [0, 0];
    for (const w of vorname.toLowerCase().split(/[\s-]+/)) { const x = n.get(w); if (x && x[0] + x[1] > 1) { const anteil = x[0] / (x[0] + x[1]); if (anteil > 0.9) m++; else if (anteil < 0.1) f++; } }
    return m && !f ? "m" : f && !m ? "w" : "";
  };
}

/* ---------- Hinweise ---------- */

export const HINWEISARTEN = {
  fehler: ["Wahrscheinlich ein Fehler", "Hier passen Angaben nicht zusammen."],
  verbindung: ["Vielleicht gehören sie zusammen", "Nur eine Spur: Prüfe sie an einer Quelle, bevor du sie übernimmst."],
  schreibweise: ["Verschiedene Schreibweisen", "Meinen diese Namen dasselbe?"],
  luecke: ["Hier könnte etwas fehlen", "Muster, die auf unbekannte Kinder oder Ehen deuten."],
  ergaenzen: ["Schnell ergänzt", "Das ergibt sich aus dem, was du schon eingetragen hast."]
};

export function hinweise(baum, mitte = null) {
  const liste = [];
  const dazu = (art, schluessel, gewicht, text, personen, taten = []) => liste.push({ art, schluessel: `h:${schluessel}`, gewicht, text, personen, taten });
  const n = (id) => vollname(baum.personen.get(id));
  const personen = [...baum.personen.values()];

  /* Tage, die nicht zueinander passen */
  for (const p of personen) {
    for (const [a, b, was, wasB] of [["geburt_datum", "taufe_datum", "Taufe", "Geburt"], ["tod_datum", "begraebnis_datum", "Begräbnis", "Tod"]]) {
      const [x, y] = [tag(p[a]), tag(p[b])];
      if (!x || !y) continue;
      const tage = zahl(y) - zahl(x);
      if (tage >= 0 && tage < 400) continue;
      const taten = [];
      // Oft sind nur Tag und Monat vertauscht.
      for (const [feld, t] of [[a, x], [b, y]]) {
        if (t[2] > 12 || t[1] === t[2]) continue;
        const neu = [t[0], t[2], t[1]];
        const d = feld === a ? zahl(y) - zahl(neu) : zahl(neu) - zahl(x);
        const text = `${String(neu[2]).padStart(2, "0")}.${String(neu[1]).padStart(2, "0")}.${neu[0]}`;
        if (d >= 0 && d < 60) taten.push({ text: `${feld === a ? wasB : was} auf ${text} ändern`, los: (bm) => bm.setzen("person", p.id, feld, text) });
      }
      dazu("fehler", `tage${p.id}${a}`, 5, tage < 0 ? `Bei ${n(p.id)} liegt die ${was === "Taufe" ? "Taufe" : "Beerdigung"} (${p[b]}) vor ${was === "Taufe" ? "der Geburt" : "dem Tod"} (${p[a]}).${taten.length ? " Sind Tag und Monat vertauscht?" : ""}` : `Bei ${n(p.id)} liegen zwischen ${wasB} (${p[a]}) und ${was} (${p[b]}) ${Math.round(tage / 365) || 1} ${Math.round(tage / 365) > 1 ? "Jahre" : "Jahr"}. ${was === "Taufe" ? "Gehört der Taufeintrag zu einem Geschwisterkind?" : "Stimmt das Jahr?"}`, [p.id], taten);
    }
  }

  /* Familien */
  const paare = [];
  for (const p of personen) for (const e of baum.partnerVon.get(p.id) || []) if (e.person_a === p.id) paare.push(e);
  const kinderVon = (a, b) => (baum.kinderVon.get(a) || []).filter((k) => k.art === "leiblich" && (baum.elternVon.get(k.id) || []).some((x) => x.id === b)).map((k) => baum.personen.get(k.id));
  for (const e of paare) {
    const [a, b] = [baum.personen.get(e.person_a), baum.personen.get(e.person_b)];
    const mutter = a.geschlecht === "w" ? a : b.geschlecht === "w" ? b : null;
    const kinder = kinderVon(a.id, b.id).map((k) => [k, geburt(k)]).filter(([, s]) => genau(s)).sort((x, y) => x[1][0] - y[1][0]);
    for (let i = 1; i < kinder.length; i++) {
      const [x, y] = [tag(kinder[i - 1][0].geburt_datum), tag(kinder[i][0].geburt_datum)];
      const tage = x && y && Math.abs(zahl(y) - zahl(x));
      if (tage && tage > 2 && tage < 240) dazu("fehler", `nah${kinder[i - 1][0].id}-${kinder[i][0].id}`, 4, `${n(kinder[i - 1][0].id)} und ${n(kinder[i][0].id)} haben dieselben Eltern, sind aber nur ${tage} Tage auseinander geboren.`, [kinder[i - 1][0].id, kinder[i][0].id]);
    }
    const mg = mutter && geburt(mutter);
    if (e.art === "Ehe" && kinder.length > 1 && mg && genau(mg) && kinder[0][1][0] < 1900) {
      const stellen = [];
      if (genau(zeitraum(e.datum)) && kinder[0][1][0] - zeitraum(e.datum)[0] >= 4) stellen.push([zeitraum(e.datum)[0] + 1, kinder[0][1][0] - 1]);
      for (let i = 1; i < kinder.length; i++) if (kinder[i][1][0] - kinder[i - 1][1][0] >= 6 && kinder[i][1][0] - mg[0] < 44) stellen.push([kinder[i - 1][1][0] + 2, kinder[i][1][0] - 2]);
      if (stellen.length) {
        const text = stellen.map(([v, w]) => (v === w ? v : `${v} bis ${w}`)).join(" und ");
        const ort = kern(kinder[0][0].geburt_ort || mutter.geburt_ort);
        dazu("luecke", `kind${e.id}`, 1 + stellen.length * 0.2, `${n(a.id)} und ${n(b.id)}: In den Jahren ${text} ist kein Kind bekannt. Vielleicht fehlt ein früh gestorbenes.`, [a.id, b.id], [{ text: "Als Frage notieren", los: (bm) => bm.einfuegen("frage", { person_id: mutter.id, text: `Hatten ${n(a.id)} und ${n(b.id)} in den Jahren ${text} weitere Kinder?`, hinweis: `Tauf- und Begräbnisbuch${ort ? ` ${ort}` : ""} für diese Jahre durchsehen.` }) }]);
      }
    }
    // Gleicher Vorname bei Geschwistern: Das ältere Kind war dann fast immer schon tot.
    for (let i = 0; i < kinder.length; i++) for (let j = i + 1; j < kinder.length; j++) {
      const [x, y] = [kinder[i][0], kinder[j][0]];
      if (!x.vorname || x.vorname.toLowerCase() !== y.vorname.toLowerCase() || tod(x) || kinder[j][1][0] > 1920 || baum.kinderVon.has(x.id)) continue;
      dazu("luecke", `name${x.id}`, 2.5, `${n(x.id)} (${kinder[i][1][0]}) hat ein Geschwister mit demselben Vornamen (${kinder[j][1][0]}). Vermutlich starb das ältere Kind vorher.`, [x.id, y.id], [{ text: `Gestorben „vor ${kinder[j][1][0]}“ eintragen`, los: (bm) => { bm.setzen("person", x.id, "tod_datum", `vor ${kinder[j][1][0]}`); bm.setzen("person", x.id, "verstorben", 1); } }]);
    }
  }
  for (const p of personen) {
    const ehen = (baum.partnerVon.get(p.id) || []).filter((e) => e.art === "Ehe" && genau(zeitraum(e.datum)));
    for (let i = 0; i + 1 < ehen.length; i++) {
      const [e, f] = [ehen[i], ehen[i + 1]];
      const q = baum.personen.get(e.partner);
      if (e.ende_art || tod(q) || e.partner === f.partner || f.beginn > 1900) continue;
      dazu("ergaenzen", `witwe${e.id}`, 2.2, `${n(p.id)} heiratete ${f.beginn} erneut. ${n(q.id)} war dann vermutlich schon tot, denn Scheidungen waren damals selten.`, [p.id, q.id], [{ text: `Tod „vor ${f.beginn}“ eintragen`, los: (bm) => { bm.setzen("person", q.id, "tod_datum", `vor ${f.beginn}`); bm.setzen("person", q.id, "verstorben", 1); } }]);
    }
  }

  /* Eltern, die schon im Stammbaum stehen könnten */
  const vaeter = new Map();
  for (const e of paare) {
    const [a, b] = [baum.personen.get(e.person_a), baum.personen.get(e.person_b)];
    const [v, m] = a.geschlecht === "w" ? [b, a] : [a, b];
    if (!v.nachname || v.geschlecht === "w" || m.geschlecht === "m") continue;
    const k = klang(v.nachname);
    vaeter.set(k, [...(vaeter.get(k) || []), { e, v, m }]);
  }
  for (const p of personen) {
    const g = geburt(p);
    if (!p.nachname || (baum.elternVon.get(p.id) || []).length || !g || g[1] - g[0] > 4) continue;
    const j = Math.round((g[0] + g[1]) / 2);
    const ort = kern(p.geburt_ort || p.taufe_ort).toLowerCase();
    if (!ort) continue;
    const treffer = [];
    for (const { e, v, m } of vaeter.get(klang(p.nachname)) || []) {
      const [gv, gm] = [geburt(v), geburt(m)];
      if (v.id === p.id || m.id === p.id || !gv || !gm || !genau(gv) || !genau(gm)) continue;
      if (j - gv[0] < 19 || j - gv[0] > 58 || j - gm[0] < 17 || j - gm[0] > 45) continue;
      if ((tod(v) && tod(v)[1] < j - 1) || (tod(m) && tod(m)[1] < j) || (e.beginn && e.beginn > j + 1)) continue;
      const kinder = kinderVon(v.id, m.id);
      const jahre = kinder.map((k) => geburt(k)).filter(genau).map((s) => s[0]);
      if (jahre.some((x) => Math.abs(x - j) < 1)) continue;
      if (kinder.some((k) => k.vorname.toLowerCase() === p.vorname.toLowerCase() && (!tod(k) || tod(k)[1] > j))) continue;
      const gruende = [];
      let punkte = v.nachname.toLowerCase() === p.nachname.toLowerCase() ? 1 : 0.5;
      if (kinder.some((k) => kern(k.geburt_ort).toLowerCase() === ort)) { punkte += 2; gruende.push(`weitere Kinder in ${kern(p.geburt_ort || p.taufe_ort)}`); } else if ([v.geburt_ort, m.geburt_ort, e.ort, v.tod_ort].some((o) => kern(o).toLowerCase() === ort)) { punkte += 1; gruende.push(`Bezug zu ${kern(p.geburt_ort || p.taufe_ort)}`); } else continue;
      const vornamen = p.vorname.toLowerCase().split(/\s+/);
      const ahnen = [v, m, ...[v, m].flatMap((x) => (baum.elternVon.get(x.id) || []).map((y) => baum.personen.get(y.id)))];
      const vorbild = ahnen.find((x) => x.geschlecht === p.geschlecht && x.vorname && x.vorname.toLowerCase().split(/\s+/).some((w) => w.length > 3 && vornamen.includes(w)));
      if (vorbild) { punkte += 1; gruende.push(`Vorname wie ${n(vorbild.id)}`); }
      if (jahre.length && j > Math.min(...jahre) - 3 && j < Math.max(...jahre) + 4) { punkte += 0.6; gruende.push("passt in die Geburtenfolge"); }
      if (p.beruf && p.beruf === v.beruf) { punkte += 0.4; gruende.push(`gleicher Beruf ${p.beruf}`); }
      treffer.push({ v, m, punkte, gruende });
    }
    treffer.sort((x, y) => y.punkte - x.punkte);
    const t = treffer[0];
    if (!t || t.punkte < 3.5 || baum.istVorfahre(p.id, t.v.id) || baum.istVorfahre(p.id, t.m.id)) continue;
    const auch = treffer.filter((x) => t.punkte - x.punkte < 0.5).length - 1;
    dazu("verbindung", `eltern${p.id}-${t.v.id}-${t.m.id}`, 2 + t.punkte / 3 - auch * 0.5, `${n(p.id)}, geboren ${p.geburt_datum || p.taufe_datum}, könnte ein Kind von ${n(t.v.id)} und ${langname(t.m)} sein: gleicher Familienname, ${t.gruende.join(", ")}.${auch ? ` ${mehrzahl(auch, "weiteres Paar käme", "weitere Paare kämen")} ebenso infrage.` : ""}`, [p.id, t.v.id, t.m.id], [
      { text: "Als Eltern eintragen", los: (bm) => { bm.elternteilVerbinden(p.id, t.v.id); bm.elternteilVerbinden(p.id, t.m.id); } },
      { text: "Als Frage notieren", los: (bm) => bm.einfuegen("frage", { person_id: p.id, text: `Waren ${n(t.v.id)} und ${langname(t.m)} die Eltern von ${n(p.id)}?`, hinweis: `Taufbuch ${kern(p.geburt_ort || p.taufe_ort)} ${j} prüfen.` }) }
    ]);
  }

  /* Paten mit dem Namen der Eltern sind oft Onkel, Tanten oder Großeltern */
  for (const e of baum.ereignisse.values()) {
    if (!/taufe/i.test(e.art)) continue;
    const kind = e.beteiligte.find((b) => b.rolle === "Hauptperson");
    if (!kind) continue;
    const eltern = (baum.elternVon.get(kind.id) || []).map((x) => baum.personen.get(x.id));
    for (const b of e.beteiligte) {
      if (!/pat(e|in)/i.test(b.rolle)) continue;
      const p = baum.personen.get(b.id);
      const gleich = eltern.find((x) => x.nachname && p.nachname && klang(x.nachname) === klang(p.nachname));
      if (gleich && !verwandtschaft(baum, gleich.id, p.id)) dazu("verbindung", `pate${kind.id}-${p.id}`, 2.1, `${n(p.id)} war ${b.rolle} von ${n(kind.id)} und heißt wie ${gleich.geschlecht === "w" ? "die Mutter" : "der Vater"}. Paten waren oft Geschwister der Eltern.`, [p.id, gleich.id], [{ text: "Als Frage notieren", los: (bm) => bm.einfuegen("frage", { person_id: gleich.id, text: `Waren ${n(gleich.id)} und ${n(p.id)} Geschwister?`, hinweis: `${n(p.id)} war ${b.rolle} von ${n(kind.id)}${e.datum ? ` (${e.datum})` : ""}. Taufeinträge und Erbsachen beider prüfen.` }) }]);
    }
  }

  /* Orte und Namen, die sich nur in einem Buchstaben unterscheiden */
  const orte = new Map();
  for (const p of personen) for (const f of ["geburt_ort", "taufe_ort", "tod_ort", "begraebnis_ort"]) if (p[f]) orte.set(p[f], (orte.get(p[f]) || 0) + 1);
  for (const e of [...paare, ...baum.ereignisse.values()]) if (e.ort) orte.set(e.ort, (orte.get(e.ort) || 0) + 1);
  const namen = [...orte].sort((a, b) => b[1] - a[1]).slice(0, 900).map(([ort, anzahl]) => ({ ort, anzahl, k: kern(ort).toLowerCase() }));
  for (let i = 0; i < namen.length; i++) for (let j = i + 1; j < namen.length; j++) {
    const [a, b] = [namen[i], namen[j]];
    const gleich = a.k === b.k;
    if (!gleich && (a.k.length < 5 || b.k.length < 5 || abstand(a.k, b.k, 2) > 1)) continue;
    if (gleich && /\(|,/.test(a.ort) && /\(|,/.test(b.ort)) continue; // zwei verschiedene Zusätze sind Absicht
    const ziel = gleich && b.ort.length > a.ort.length && /\(|,/.test(b.ort) ? b : a;
    const weg = ziel === a ? b : a;
    dazu("schreibweise", `ort${[a.ort, b.ort].sort().join("|")}`, gleich ? 2.4 : b.anzahl * 6 <= a.anzahl ? 3 : 2, `„${a.ort}“ (${a.anzahl}-mal) und „${b.ort}“ (${b.anzahl}-mal) könnten derselbe Ort sein.`, [], [
      { text: `Überall „${ziel.ort}“ schreiben`, los: (bm) => bm.ortSetzen(weg.ort, { name: ziel.ort }) },
      { text: `Überall „${weg.ort}“ schreiben`, los: (bm) => bm.ortSetzen(ziel.ort, { name: weg.ort }) }
    ]);
  }
  for (const p of personen) for (const e of baum.elternVon.get(p.id) || []) {
    const v = baum.personen.get(e.id);
    if (e.art !== "leiblich" || v.geschlecht === "w" || !p.nachname || !v.nachname || p.nachname === v.nachname) continue;
    if (klang(p.nachname) !== klang(v.nachname) && abstand(p.nachname.toLowerCase(), v.nachname.toLowerCase(), 3) > 2) continue;
    const paar = [p.nachname, v.nachname].sort();
    if (liste.some((h) => h.schluessel === `h:name${paar.join("|")}`)) continue;
    dazu("schreibweise", `name${paar.join("|")}`, 1.8, `${n(p.id)} heißt etwas anders als der Vater ${n(v.id)}. Wechselnde Schreibweisen waren üblich, suche in Registern nach beiden.`, [p.id, v.id], [{ text: `${vollname(p)} wie den Vater schreiben`, los: (bm) => bm.setzen("person", p.id, "nachname", v.nachname) }]);
  }

  /* Sammelvorschläge */
  const raten = geschlechtskunde(baum);
  const sammel = (schluessel, l, text, knopf, los) => { if (l.length) dazu("ergaenzen", schluessel, 2.8, text(l.length), l.slice(0, 40).map((x) => x.id), [{ text: knopf, los: (bm) => l.forEach((x) => los(bm, x)) }]); };
  sammel("geschlecht", personen.filter((p) => !p.geschlecht && raten(p.vorname)), (m) => `Bei ${mehrzahl(m, "Person fehlt", "Personen fehlt")} das Geschlecht, der Vorname ist aber eindeutig.`, "Geschlecht ergänzen", (bm, p) => bm.setzen("person", p.id, "geschlecht", raten(p.vorname)));
  const jetzt = new Date().getFullYear();
  sammel("verstorben", personen.filter((p) => { const g = geburt(p); return !p.verstorben && !tod(p) && g && jetzt - g[1] > 110; }), (m) => `${mehrzahl(m, "Person wurde", "Personen wurden")} vor mehr als 110 Jahren geboren, ${m === 1 ? "ist" : "sind"} aber nicht als verstorben markiert.`, "Als verstorben markieren", (bm, p) => bm.setzen("person", p.id, "verstorben", 1));
  const ohneEhename = [];
  for (const p of personen) {
    if (p.geschlecht !== "w" || p.ehename || !p.nachname) continue;
    const e = (baum.partnerVon.get(p.id) || []).filter((x) => x.art === "Ehe" && x.beginn && x.beginn < 1977).at(-1);
    const mann = e && baum.personen.get(e.partner);
    if (mann?.nachname && mann.geschlecht === "m" && mann.nachname !== p.nachname) ohneEhename.push({ id: p.id, name: mann.nachname });
  }
  sammel("ehename", ohneEhename, (m) => `Bei ${mehrzahl(m, "verheirateter Frau fehlt", "verheirateten Frauen fehlt")} der Ehename. Bis 1976 trugen Ehefrauen in Deutschland in der Regel den Namen des Mannes.`, "Ehenamen ergänzen", (bm, x) => bm.setzen("person", x.id, "ehename", x.name));

  // Was die eigenen Vorfahren betrifft, steht vorn.
  const nah = vorfahrenAbstand(baum, mitte);
  for (const h of liste) if (h.personen.length < 5 && h.personen.some((id) => nah.has(id))) h.gewicht += nah.has(h.personen[0]) ? 1.2 : 0.5;
  return liste.sort((a, b) => b.gewicht - a.gewicht);
}

/* ---------- Plan für den Archivbesuch ---------- */

const FRIST = { Geburt: 110, Heirat: 80, Tod: 30 };
const BUCH = { Geburt: ["Taufbuch", "Geburtsregister"], Heirat: ["Traubuch", "Heiratsregister"], Tod: ["Begräbnisbuch", "Sterberegister"] };

/** Was in welchem Buch zu suchen wäre, gruppiert nach Ort und Band. Der größte Gewinn steht oben. */
export function archivplan(baum, mitte) {
  const gruppen = new Map();
  const gesucht = new Map();
  for (const e of baum.q("SELECT person_id, bestand, archiv, ergebnis FROM protokoll WHERE person_id IS NOT NULL")) gesucht.set(e.person_id, [...(gesucht.get(e.person_id) || []), e]);
  const belegt = new Set([...baum.quellen.values()].map((q) => `${q.person_id}|${q.bezug}`));
  const exakt = (d) => Boolean(tag(d));
  const dazu = (id, art, spanne, ort, vermutet, wozu, wert) => {
    if (!spanne || !Number.isFinite(spanne[0]) || !Number.isFinite(spanne[1]) || spanne[1] - spanne[0] > 40) return;
    const amt = spanne[0] >= 1875;
    const buch = BUCH[art][amt ? 1 : 0];
    const name = kern(ort) || "Ort unbekannt";
    const k = `${name}|${buch}`;
    if (!gruppen.has(k)) gruppen.set(k, { ort: name, buch, amt, eintraege: [], wert: 0 });
    const g = gruppen.get(k);
    const gesperrt = amt && new Date().getFullYear() - spanne[1] <= FRIST[art];
    const schon = (gesucht.get(id) || []).filter((e) => new RegExp(`${buch.slice(0, 4)}|${{ Geburt: "geb|tauf", Heirat: "heirat|trau|ehe", Tod: "tod|sterbe|begr" }[art]}`, "i").test(e.bestand) && e.ergebnis !== "offen");
    g.eintraege.push({ id, art, von: spanne[0], bis: spanne[1], wozu, wert, vermutet, gesperrt, schon: schon.map((e) => [e.archiv, e.bestand].filter(Boolean).join(", ")) });
    g.wert += schon.length ? wert / 4 : wert;
  };
  const kinderort = (id) => { const k = (baum.kinderVon.get(id) || []).map((x) => baum.personen.get(x.id)).find((x) => x.geburt_ort || x.taufe_ort); return k ? k.geburt_ort || k.taufe_ort : ""; };
  const paare = new Set();
  for (const [id, stufe] of vorfahrenAbstand(baum, mitte)) {
    const p = baum.personen.get(id);
    const nah = 1 / (1 + stufe * 0.12);
    const s = geburt(p);
    const geschaetzt = s ? null : geburtSchaetzen(baum, id);
    const spanne = s || (geschaetzt && [geschaetzt.von, geschaetzt.bis]);
    const ort = p.geburt_ort || p.taufe_ort;
    const fehltEltern = 2 - (baum.elternVon.get(id) || []).length;
    const gruende = [fehltEltern === 2 && "Eltern unbekannt", fehltEltern === 1 && "ein Elternteil unbekannt", !exakt(p.geburt_datum) && !exakt(p.taufe_datum) && "genauer Tag fehlt", !belegt.has(`${id}|Geburt`) && !belegt.has(`${id}|Taufe`) && "ohne Beleg"].filter(Boolean);
    if (gruende.length && !(gruende.length === 1 && gruende[0] === "ohne Beleg" && stufe > 6)) dazu(id, "Geburt", spanne, ort || kinderort(id), !ort, gruende, nah * (fehltEltern * 2 + (gruende.length > 1 || !fehltEltern ? 1 : 0.5)));
    if (!baum.moeglicherweiseLebend(id)) {
      const t = tod(p);
      if (!t || !exakt(p.tod_datum) || !belegt.has(`${id}|Tod`)) {
        const spaet = Math.max(0, ...(baum.kinderVon.get(id) || []).map((k) => baum.geburtsjahr(k.id) || 0));
        dazu(id, "Tod", t && genau(t) ? t : t && Number.isFinite(t[0]) ? [t[0], Math.min(t[1], t[0] + 30)] : null, p.tod_ort || p.begraebnis_ort || ort || kinderort(id), !(p.tod_ort || p.begraebnis_ort), [!exakt(p.tod_datum) && "genauer Tag fehlt", !belegt.has(`${id}|Tod`) && "ohne Beleg"].filter(Boolean), nah * (exakt(p.tod_datum) ? 0.4 : 1));
        if (!t && spanne && spaet) dazu(id, "Tod", [spaet, Math.min(spaet + 40, spanne[1] + 90)], p.tod_ort || ort || kinderort(id), true, ["Tod unbekannt"], nah);
      }
    }
    for (const e of baum.partnerVon.get(id) || []) {
      if (e.art !== "Ehe" || paare.has(e.id)) continue;
      paare.add(e.id);
      if (exakt(e.datum) && (belegt.has(`${e.person_a}|Heirat`) || belegt.has(`${e.person_b}|Heirat`))) continue;
      const erstes = Math.min(...(baum.kinderVon.get(id) || []).map((k) => baum.geburtsjahr(k.id) || 9999));
      const h = zeitraum(e.datum);
      const braut = [p, baum.personen.get(e.partner)].find((x) => x.geschlecht === "w");
      dazu(id, "Heirat", genau(h) ? h : erstes < 9999 ? [erstes - 5, erstes] : null, e.ort || braut?.geburt_ort || ort, !e.ort, [!exakt(e.datum) && "genauer Tag fehlt", "ohne Beleg", `mit ${vollname(baum.personen.get(e.partner))}`].filter(Boolean), nah * (exakt(e.datum) ? 0.6 : 1.4));
    }
  }
  for (const g of gruppen.values()) {
    g.eintraege.sort((a, b) => a.von - b.von);
    [g.von, g.bis] = [Math.min(...g.eintraege.map((e) => e.von)), Math.max(...g.eintraege.map((e) => e.bis))];
    g.gesperrt = g.eintraege.every((e) => e.gesperrt);
  }
  return [...gruppen.values()].sort((a, b) => (a.ort === "Ort unbekannt") - (b.ort === "Ort unbekannt") || a.gesperrt - b.gesperrt || b.wert - a.wert);
}

/* ---------- Fragen in normalem Deutsch ---------- */

const FRAGEWORT = /^(wer|wo|wann|wie|was|welche[rsmn]?|wieviele?|zeig\w*|liste|finde|alle|gib|suche|hatte|hat|ist|war|wurde)\b/i;
const wortgrenze = (w) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu");

/** Findet Personen, deren Vor- und Nachname im Text stehen; nahe Verwandte der Ausgangsperson zuerst. */
export function personenIm(baum, mitte, text) {
  const worte = new Set(text.toLowerCase().split(/[^\p{L}]+/u).flatMap((w) => (w.length > 4 && w.endsWith("s") ? [w, w.slice(0, -1)] : [w])).filter(Boolean));
  const jahre = (text.match(/\b1\d{3}\b|\b20\d\d\b/g) || []).map(Number);
  const nah = vorfahrenAbstand(baum, mitte);
  const treffer = [];
  for (const p of baum.personen.values()) {
    const vor = p.vorname.toLowerCase().split(/[\s-]+/).filter((w) => worte.has(w)).length;
    const nachs = [p.nachname, p.ehename].filter((x) => x && x.toLowerCase().split(/\s+/).every((w) => worte.has(w))).length;
    if (!vor || !nachs) continue;
    treffer.push({ id: p.id, punkte: vor * 3 + nachs * 2 - (p.vorname.split(/[\s-]+/).length - vor) * 1.5 + (jahre.includes(baum.geburtsjahr(p.id)) ? 5 : 0) + (nah.has(p.id) ? 1 : 0) - (nah.get(p.id) || 0) * 0.02 });
  }
  if (!treffer.length && /\b(ich|mein\w*|mir)\b/i.test(text) && mitte) return [mitte];
  if (!treffer.length) {
    // Ein seltener Vorname allein genügt, wenn er eindeutig ist.
    const eindeutig = [...baum.personen.values()].filter((p) => p.vorname && p.vorname.toLowerCase().split(/[\s-]+/).every((w) => worte.has(w)));
    return eindeutig.length === 1 ? [eindeutig[0].id] : [];
  }
  return treffer.sort((a, b) => b.punkte - a.punkte).map((t) => t.id);
}

export function verstehen(baum, mitte, roh) {
  const text = roh.trim().replace(/[?!.]+$/, "");
  if (text.split(/\s+/).length < 2 || (!FRAGEWORT.test(text) && !/\?\s*$/.test(roh) && !/\b(geboren|gestorben|getauft|ohne quelle|von)\b/i.test(text))) return null;
  const n = (id) => vollname(baum.personen.get(id));
  const klein = text.toLowerCase();
  const reihe = (ids) => [...new Set(ids)];

  /* Verwandtschaft zweier Personen */
  let m = klein.match(/verwandt|verwandtschaft/) && text.replace(/^(wie|ist|sind|war|waren|in welcher|welche)\s+/gi, "").match(/^(.*?)\s+(?:mit|und|zu)\s+(.*)$/i);
  if (m) {
    const [a, b] = [personenIm(baum, mitte, m[1])[0], personenIm(baum, mitte, m[2])[0]];
    if (a && b && a !== b) {
      const v = verwandtschaft(baum, a, b);
      return { satz: v ? `${n(b)} ist aus Sicht von ${n(a)}: ${v.wort}.${v.gemeinsam?.length && !v.gemeinsam.includes(a) && !v.gemeinsam.includes(b) ? ` Gemeinsame Vorfahren: ${v.gemeinsam.map(n).join(" und ")}.` : ""}` : `Zwischen ${n(a)} und ${n(b)} ist keine Verwandtschaft bekannt.`, ids: [a, b], verbindung: [a, b] };
    }
  }

  /* Eine Person und ihre Angehörigen */
  const eltern = (id) => (baum.elternVon.get(id) || []).map((e) => e.id);
  const kinder = (id) => (baum.kinderVon.get(id) || []).map((k) => k.id);
  const partner = (id) => (baum.partnerVon.get(id) || []).map((e) => e.partner);
  const g = (l, s) => l.filter((id) => baum.personen.get(id).geschlecht === s);
  const alleAb = (id, weiter) => { const s = new Set([id]); for (const x of s) for (const y of weiter(x)) s.add(y); s.delete(id); return [...s]; };
  const BEZUG = [
    [/ur-?großeltern/, "Urgroßeltern", (id) => eltern(id).flatMap(eltern).flatMap(eltern)], [/großeltern/, "Großeltern", (id) => eltern(id).flatMap(eltern)],
    [/großvater|großväter|opa/, "Großväter", (id) => g(eltern(id).flatMap(eltern), "m")], [/großmutter|großmütter|oma/, "Großmütter", (id) => g(eltern(id).flatMap(eltern), "w")],
    [/ur-?enkel/, "Urenkel", (id) => kinder(id).flatMap(kinder).flatMap(kinder)], [/enkel/, "Enkel", (id) => kinder(id).flatMap(kinder)],
    [/eltern/, "Eltern", eltern], [/\bvater/, "Vater", (id) => g(eltern(id), "m")], [/\bmutter/, "Mutter", (id) => g(eltern(id), "w")],
    [/geschwister/, "Geschwister", (id) => baum.geschwister(id)], [/br[uü]der/, "Brüder", (id) => g(baum.geschwister(id), "m")], [/schwester/, "Schwestern", (id) => g(baum.geschwister(id), "w")],
    [/s[oö]hne?/, "Söhne", (id) => g(kinder(id), "m")], [/t[oö]chter/, "Töchter", (id) => g(kinder(id), "w")], [/kind(er)?(?!heit)/, "Kinder", kinder],
    [/\bpat(e|en|in|innen)\b|taufpat/, "Paten", (id) => (baum.ereignisseVon.get(id) || []).filter((e) => e.rolle === "Hauptperson").flatMap((e) => e.ereignis.beteiligte.filter((b) => /pat(e|in)/i.test(b.rolle)).map((b) => b.id))],
    [/verheiratet|ehemann|ehefrau|\bfrau(en)?\b|\bmann\b|\bmänner\b|partner|gatt|heirat/, "Ehen und Beziehungen", partner],
    [/nachkommen|nachfahren/, "Nachkommen", (id) => alleAb(id, kinder)], [/vorfahren|ahnen/, "Vorfahren", (id) => alleAb(id, eltern)]
  ];
  const gefunden = personenIm(baum, mitte, text);
  const p = gefunden[0] && baum.personen.get(gefunden[0]);
  const andere = gefunden.slice(1, 4);
  if (p) {
    const antwort = (satz, ids = [p.id]) => ({ satz, ids: reihe(ids), auch: andere });
    if (/wie alt/.test(klein)) {
      const [a, b] = [tag(p.geburt_datum), tag(p.tod_datum)];
      const [s, t] = [geburt(p), tod(p)];
      if (a && b) return antwort(`${n(p.id)} wurde ${b[0] - a[0] - (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2]) ? 1 : 0)} Jahre alt.`);
      if (genau(s) && genau(t)) return antwort(`${n(p.id)} wurde etwa ${t[0] - s[0]} Jahre alt.`);
      return antwort(`Das Alter von ${n(p.id)} lässt sich nicht berechnen, ${s ? "das Todesdatum" : "das Geburtsdatum"} fehlt.`);
    }
    const b = BEZUG.find(([muster]) => muster.test(klein));
    if (b) {
      const ids = reihe(b[2](p.id));
      return antwort(ids.length ? `${b[1]} von ${n(p.id)}: ${ids.length > 12 ? mehrzahl(ids.length, "Person", "Personen") : ids.map((id) => `${n(id)}${baum.geburtsjahr(id) ? ` (${baum.geburtsjahr(id)})` : ""}`).join(", ")}.` : `Zu ${n(p.id)} ist dazu nichts eingetragen.`, ids.length ? ids : [p.id]);
    }
    const daten = (f, verb, was) => antwort(p[`${f}_datum`] || p[`${f}_ort`] ? `${n(p.id)} ${verb} ${[tag(p[`${f}_datum`]) ? `am ${p[`${f}_datum`]}` : p[`${f}_datum`], p[`${f}_ort`] && `in ${p[`${f}_ort`]}`].filter(Boolean).join(" ")}${was}.` : `Dazu ist bei ${n(p.id)} nichts eingetragen.`);
    if (/gestorben|starb|tod\b|todes/.test(klein)) return daten("tod", "starb", "");
    if (/begraben|beerdigt/.test(klein)) return daten("begraebnis", "wurde", " begraben");
    if (/getauft|taufe/.test(klein)) return daten("taufe", "wurde", " getauft");
    if (/geboren|geburt/.test(klein)) return daten("geburt", "wurde", " geboren");
    if (/beruf|arbeit/.test(klein)) return antwort(p.beruf ? `Beruf von ${n(p.id)}: ${p.beruf}.` : `Ein Beruf von ${n(p.id)} ist nicht eingetragen.`);
    if (/^(wer|was)\b/.test(klein)) return antwort(`${langname(p)}${p.beruf ? `, ${p.beruf}` : ""}${p.geburt_datum ? `, geboren ${p.geburt_datum}` : ""}${p.geburt_ort ? ` in ${p.geburt_ort}` : ""}${p.tod_datum ? `, gestorben ${p.tod_datum}` : ""}.`);
  }

  /* Listen: aus der Frage werden Bedingungen */
  const regeln = [];
  const verstanden = [];
  const regel = (feld, vergleich, wert, worte) => { if (!ABFRAGEFELDER[feld]) return; regeln.push({ feld, vergleich, wert: String(wert) }); if (worte) verstanden.push(worte); };
  const starb = /gestorben|starb|gefallen|\btod/.test(klein);
  const jahrfeld = starb ? "todesjahr" : "geburtsjahr";
  const j = starb ? "gestorben" : "geboren";
  if ((m = klein.match(/zwischen\s+(\d{3,4})\s+und\s+(\d{3,4})|von\s+(\d{3,4})\s+bis\s+(\d{3,4})/))) { regel(jahrfeld, "min", m[1] || m[3], `${j} ab ${m[1] || m[3]}`); regel(jahrfeld, "max", m[2] || m[4], `bis ${m[2] || m[4]}`); }
  else if ((m = klein.match(/(\d{1,2})\.\s*(?:jahrhundert|jh)/))) { regel(jahrfeld, "min", (m[1] - 1) * 100 + 1, `${j} im ${m[1]}. Jahrhundert`); regel(jahrfeld, "max", m[1] * 100, ""); }
  else if ((m = klein.match(/\b(vor|bis)\s+(\d{3,4})/))) regel(jahrfeld, "max", m[1] === "vor" ? m[2] - 1 : m[2], `${j} ${m[1]} ${m[2]}`);
  else if ((m = klein.match(/\b(nach|ab|seit)\s+(\d{3,4})/))) regel(jahrfeld, "min", m[1] === "nach" ? Number(m[2]) + 1 : m[2], `${j} ${m[1]} ${m[2]}`);
  else if ((m = klein.match(/\bum\s+(\d{3,4})/))) { regel(jahrfeld, "min", m[1] - 5, `${j} um ${m[1]}`); regel(jahrfeld, "max", Number(m[1]) + 5, "fünf Jahre Spielraum"); }
  else if ((m = klein.match(/\b(1\d{3}|20\d\d)\b/))) regel(jahrfeld, "gleich", m[1], `${j} ${m[1]}`);
  const orte = [...new Set([...baum.personen.values()].flatMap((q) => [q.geburt_ort, q.tod_ort, q.taufe_ort]).filter(Boolean).map(kern))].sort((a, b) => b.length - a.length);
  const ort = orte.find((o) => o.length > 2 && wortgrenze(o).test(text));
  if (ort) regel(starb ? "todesort" : /geboren/.test(klein) ? "geburtsort" : "ort", "enthaelt", ort, starb ? `gestorben in ${ort}` : /geboren/.test(klein) ? `geboren in ${ort}` : `mit Bezug zu ${ort}`);
  const berufe = [...new Set([...baum.personen.values()].flatMap((q) => q.beruf.split(/[,;/]/)).map((b) => b.trim()).filter((b) => b.length > 3))].sort((a, b) => b.length - a.length);
  const beruf = berufe.find((b) => new RegExp(`(?<!\\p{L})${b.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/e$/, "")}(e|n|en|er|innen|s)?(?!\\p{L})`, "u").test(klein));
  if (beruf) regel("beruf", "enthaelt", beruf, `Beruf ${beruf}`);
  const familie = [...new Set([...baum.personen.values()].flatMap((q) => [q.nachname, q.ehename]).filter((x) => x && x !== beruf))].find((x) => x.length > 2 && x !== ort && wortgrenze(x).test(text.replace(/(\p{L}{4,})s\b/gu, (w, a) => (x === a ? a : w))));
  if (familie && familie !== beruf) regel("nachname", "enthaelt", familie, `Familie ${familie}`);
  if (/\bfrauen\b|\bweiblich|mädchen/.test(klein)) regel("weiblich", "ja", "", "Frauen");
  if (/\bmänner\b|\bmännlich|jungen\b/.test(klein)) regel("maennlich", "ja", "", "Männer");
  if (/ohne (quelle|beleg|nachweis)|unbelegt/.test(klein)) regel("quellen", "max", 0, "ohne Quelle");
  if (/ohne eltern|eltern (fehlen|unbekannt)/.test(klein)) regel("eltern", "nein", "", "nicht beide Eltern bekannt");
  if (/\bleb(en|t|ende[nr]?)\b(?!.*(18|17|16)\d\d)/.test(klein) && !starb) regel("lebend", "ja", "", "möglicherweise lebend");
  if (/(mit|haben|hat).*\bbild|foto/.test(klein)) regel("bild", "ja", "", "mit Bild oder Dokument");
  if (/\bvorfahren\b|\bahnen\b/.test(klein)) regel("vorfahre", "ja", "", "Vorfahren der Ausgangsperson");
  if ((m = klein.match(/(?:mehr als|über|mindestens)\s+(\d+)\s+kinder/))) regel("kinder", "min", /mindestens/.test(m[0]) ? m[1] : Number(m[1]) + 1, m[0].replace("kinder", "Kinder"));
  const rang = /meisten kinder/.test(klein) ? ["kinder", "die meisten Kinder", -1] : /(am )?ältesten? (wurde|geworden)|wurde am ältesten|höchstes? alter|älteste person/.test(klein) ? ["alter", "das höchste Alter", -1] : /früheste|erste[rn]? (vorfahr|person)|am weitesten zurück/.test(klein) ? ["geburtsjahr", "das früheste Geburtsjahr", 1] : /jüngste/.test(klein) ? ["geburtsjahr", "das späteste Geburtsjahr", -1] : null;
  if (!regeln.length && !rang) return null;
  let ids = regeln.length ? abfragen(baum, mitte, { alle: true, regeln }) : [...baum.personen.keys()];
  if (rang) {
    const lesen = ABFRAGEFELDER[rang[0]][2];
    const mit = ids.map((id) => [id, lesen(baum, baum.personen.get(id))]).filter(([, w]) => w !== null).sort((a, b) => (a[1] - b[1]) * rang[2]);
    ids = mit.slice(0, 10).map(([id]) => id);
    if (!mit.length) return { satz: "Dafür fehlen die Daten.", ids: [], verstanden };
    const gleich = mit.filter(([, w]) => w === mit[0][1]);
    if (gleich.length > 1) return { satz: `${gleich.length > 3 ? `${gleich.length} Personen haben` : `${gleich.map(([id]) => n(id)).join(" und ")} haben`} ${rang[1]}: ${mit[0][1]}${rang[0] === "alter" ? " Jahre" : ""}.`, ids: gleich.map(([id]) => id), verstanden };
    return { satz: `${n(mit[0][0])} hat ${rang[1]}: ${mit[0][1]}${rang[0] === "alter" ? " Jahre" : ""}.${mit[1] ? ` Danach folgt ${n(mit[1][0])} mit ${mit[1][1]}.` : ""}`, ids, verstanden };
  }
  return { satz: `${mehrzahl(ids.length, "Person passt", "Personen passen")}.`, ids, verstanden, abfrage: { alle: true, regeln } };
}
