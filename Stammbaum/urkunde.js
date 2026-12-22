/* Liest abgetippte Tauf-, Heirats- und Sterbeeinträge und macht daraus Personen, Ereignis und Quelle. */
import { alsText, ausTageszahl, festtage, geburtAusAlter, tagLesen } from "./kalender.js";
import { STRITTIG, klang } from "./klug.js";
import { geschlechtskunde, kern } from "./verstand.js";

const MONATE = [/^jan/i, /^feb|^hornung/i, /^m(ä|ae|a)r|^lenz/i, /^apr/i, /^ma[iyj]/i, /^jun/i, /^jul/i, /^aug/i, /^sept?|^7b/i, /^o[kc]t|^8b/i, /^nov|^9b/i, /^de[zc]|^(x|10)b/i];
const MONATSWORT = "(?:Jan\\p{L}*|Jän\\p{L}*|Feb\\p{L}*|Hornung|März|Mart\\p{L}*|Maer\\p{L}*|Mär\\p{L}*|Apr\\p{L}*|Mai\\p{L}*|May\\p{L}*|Maj\\p{L}*|Jun\\p{L}*|Jul\\p{L}*|Aug\\p{L}*|Sep\\p{L}*|O[kc]t\\p{L}*|Nov\\p{L}*|De[zc]\\p{L}*|(?:7|8|9|10|X)br\\p{L}*)\\.?";
const DATUM = new RegExp(`(\\d{1,2})(?:\\.|ten|sten|ter|t)?\\s*(?:${MONATSWORT.replace("(?:", "(")})\\s*(?:anno\\s*)?(\\d{4})|(\\d{1,2})\\.\\s?(\\d{1,2})\\.\\s?(\\d{4})`, "giu");
const BERUFE = "winzer|müller|hintersättler|leineweber|weber|tuchmacher|schmied|hufschmied|böttcher|böttchermeister|schäfer|fischer|zimmermann|schulmeister|steinmetz|handarbeiter|tagelöhner|schuhmacher|schuster|schneider|gastwirt|küster|kantor|pfarrer|pastor|bauer|landmann|anspänner|hüfner|kossät|häusler|einwohner|nachbar|bürger|bäcker|fleischer|metzger|tischler|maurer|schlosser|gärtner|soldat|musketier|bergmann|salzsieder|flößer|kaufmann|krämer|lehrer|amtmann|richter|schulze|schultheiß|knecht|magd|hebamme|näherin|witwer|witwe|köhler|gerber|wagner|stellmacher|sattler|seiler|glaser|töpfer|ziegler|förster|jäger|barbier|bader|chirurgus|apotheker|drechsler|eisenbahner|arbeiter|kutscher|briefträger|rentier";
const FUELL = new Set("herr herrn hr frau fr meister mstr mstrs jungfer jungfrau jgfr junggeselle junggesell witwe wwe witwer weiland verstorbenen verstorbene seligen sel hiesigen hiesiger ehrbare ehrsame ehrsamen tugendsame eheliche ehelicher ehelichen den dem des der die das ein eine einen einem einer und mit von allhier alhier allda ist war worden zu in am im".split(" "));
const STOPP = new Set("anno sonntag dom dominica paten pathen gevattern zeugen taufzeugen taufpaten vater mutter kind sohn söhnlein tochter töchterlein ehefrau eheweib hausfrau weib namens nahmens taufe trauung tod alt jahre jahr monate tage bräutigam braut täufling getauft geboren begraben gestorben getraut copuliert ehegattin".split(" "));

export const ROLLENTEXT = { kind: "Kind", vater: "Vater", mutter: "Mutter", mann: "Bräutigam", frau: "Braut", vaterMann: "Vater des Bräutigams", vaterFrau: "Vater der Braut", tot: "Verstorbene Person", pate: "Pate oder Patin", zeuge: "Zeuge oder Zeugin" };
export const BEISPIEL = "Den 14. März 1842 ist dem Winzer Johann Gottfried Rebenstock allhier in Freyburg und seiner Ehefrau Friederike geb. Hopfgarth ein Söhnlein getauft worden, namens Carl August. Paten: 1. Martin Feldkeller, Müller; 2. Jungfer Henriette Rebenstock; 3. Ernst Kirschhang, Schulmeister in Laucha.";

export function eintragLesen(baum, roh) {
  const text = roh.replace(/\s+/g, " ").trim();
  const berufe = new Set([...BERUFE.split("|"), ...[...baum.personen.values()].flatMap((p) => p.beruf.toLowerCase().split(/[,;/]\s*/))].filter((b) => b.length > 3));
  const familien = new Set([...baum.personen.values()].flatMap((p) => [p.nachname, p.ehename]).filter(Boolean).map((x) => x.toLowerCase()));
  const raten = geschlechtskunde(baum);
  const hinweise = [];

  const patenAb = text.search(/(?:tauf)?(?:paten|pathen|gevattern|zeugen|patrini|levantes|testes)\b/i);
  const haupt = patenAb >= 0 ? text.slice(0, patenAb) : text;
  const neben = patenAb >= 0 ? text.slice(patenAb).replace(/^\S+\s*(?:waren|sind)?\s*[:,.]?\s*/i, "") : "";
  const art = /getraut|trauung|[ck]opul|vere?helicht|verheirath?et|ehelich verbunden|bräutigam|hochzeit/i.test(haupt) ? "heirat"
    : /getauft|taufe|baptiz|söhnlein|töchterlein|täufling|renat/i.test(haupt) ? "taufe"
      : /gestorben|starb|begraben|beerdigt|verstarb|denat|sepult|obiit|verschied/i.test(haupt) ? "tod" : /geb(?:oren|ohren)|natus|nata/i.test(haupt) ? "taufe" : "tod";

  /* Tage: auch „Dom. Jubilate 1742“ und „3. p. Trin. 1742“ */
  const tage = [...haupt.matchAll(DATUM)].map((m) => {
    if (m[4]) return { bei: m.index, tag: [Number(m[4]), Number(m[5]), Number(m[6])] };
    return { bei: m.index, tag: [Number(m[1]), MONATE.findIndex((x) => x.test(m[2])) + 1, Number(m[3])] };
  }).filter((t) => tagLesen(t.tag.join(".")));
  if (!tage.length) {
    const jahr = Number(haupt.match(/\b(1[4-9]\d\d|20\d\d)\b/)?.[1]);
    const trin = haupt.match(/(\d{1,2})\.?\s*(?:p\.?|post|nach|s\.\s*n\.|sonntag nach)\s*(trin|epiph)/i);
    const feste = jahr ? festtage(jahr) : [];
    const fest = trin ? feste.find(([n]) => n.startsWith(`${trin[1]}. Sonntag nach ${/trin/i.test(trin[2]) ? "Trin" : "Epiph"}`)) : feste.find(([n]) => { const w = n.toLowerCase().split(/[\s,(]/)[0]; return w.length > 4 && !/^\d/.test(n) && haupt.toLowerCase().includes(w); });
    if (fest) { tage.push({ bei: 0, tag: ausTageszahl(fest[1]) }); hinweise.push(`„${fest[0]}“ war ${jahr} der ${alsText(ausTageszahl(fest[1]))} (gregorianisch gerechnet).`); } else if (jahr) tage.push({ bei: 0, jahr });
  }
  const vorDatum = (t, muster) => { const davor = haupt.slice(Math.max(0, t.bei - 45), t.bei), danach = haupt.slice(t.bei, t.bei + 45); return muster.test(davor) || (!/geb|get|gest|begr|starb/i.test(davor) && muster.test(danach)); };
  const schreib = (t) => (t ? (t.tag ? alsText(t.tag) : String(t.jahr)) : "");
  const finde = (muster) => tage.find((t) => vorDatum(t, muster));

  /* Ort: bekannte Orte zuerst, sonst das Wort nach „in“ oder „zu“ */
  const orte = [...new Set([...baum.personen.values()].flatMap((p) => [p.geburt_ort, p.taufe_ort, p.tod_ort]).filter(Boolean))].sort((a, b) => b.length - a.length);
  const kernOrt = (o) => o.split(/[,(]/)[0].trim();
  const bekannt = orte.find((o) => new RegExp(`(?:in|zu|aus|von|allhier)\\s+${kernOrt(o).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "iu").test(haupt));
  const ort = bekannt || haupt.match(/(?:\bin|\bzu|allhier in)\s+(\p{Lu}\p{Ll}{2,}(?:\s\p{Lu}\p{Ll}+)?)/u)?.[1] || "";

  /** Liest ab einer Stelle Titel, Beruf und Namen. */
  const lesen = (stueck, { nurVornamen = false } = {}) => {
    const p = { vorname: "", nachname: "", ehename: "", beruf: "" };
    const namen = [];
    let ende = false;
    let davor = "";
    const teile = stueck.replace(/\bgeb(?:\.|orene?r?|ohrene?r?)\s+/i, "§").split(/\s+/);
    for (const roh2 of teile) {
      if (ende) break;
      const geborene = roh2.includes("§");
      const w = roh2.replace("§", "").replace(/[,;:.()]+$/, "");
      const klein = w.toLowerCase();
      const nachOrt = /^(in|zu|aus|allhier)$/.test(davor) && !namen.length;
      davor = klein;
      if (nachOrt && /^\p{Lu}/u.test(w)) continue;
      if (geborene) { p.nachname = w; ende = true; break; }
      if (!w) continue;
      const amt = [klein, klein.replace(/e?s$/, ""), klein.replace(/n$/, "")].find((x) => berufe.has(x));
      if (amt && !(namen.length && familien.has(klein))) { if (!/^(witwer?|einwohner|bürger|nachbar)$/.test(amt) && !p.beruf) p.beruf = w.slice(0, amt.length); if (namen.length) break; continue; }
      if (FUELL.has(klein)) { if (namen.length && !/^(von|zu)$/.test(klein)) break; if (namen.length && klein === "von") namen.push(w); continue; }
      if (STOPP.has(klein) || !/^\p{Lu}/u.test(w)) { if (namen.length) break; continue; }
      namen.push(w);
      if (/[,;.]$/.test(roh2) && w.length > 2 && roh2.length > w.length) ende = true;
    }
    if (!p.beruf) { const b = stueck.slice(0, 160).match(/,\s*(?:ein\s+|der\s+)?(\p{L}+)/u)?.[1]; if (b && berufe.has(b.toLowerCase()) && !/^(witwer?|einwohner|bürger|nachbar)$/i.test(b)) p.beruf = b; }
    if (p.nachname || nurVornamen) p.vorname = namen.join(" ");
    else if (namen.length > 1) { p.nachname = namen.pop(); p.vorname = namen.join(" "); } else if (namen.length) p.vorname = namen[0];
    return p.vorname || p.nachname ? p : null;
  };
  const nach = (muster, quelle = haupt) => { const m = quelle.match(muster); return m ? quelle.slice(m.index + m[0].length) : ""; };
  const leute = [];
  let eheleute = false;
  const dazu = (rolle, p, geschlecht = "") => { if (p) leute.push({ rolle, ...p, geschlecht: geschlecht || raten(p.vorname) }); return p; };

  if (art === "taufe") {
    const g = /söhnlein|\bsohn\b|knäblein|filius|\bknabe/i.test(haupt) ? "m" : /töchterlein|\btochter\b|mägdlein|filia|mädchen/i.test(haupt) ? "w" : "";
    const vater = lesen(nach(/\bvater\s*:?\s*(?:ist|war)?\b/i) || nach(/\b(?:dem|des|herrn|meister)\s+/i));
    const mutterText = nach(/\b(?:ehefrau|eheweib|hausfrau|ehegattin|weib|mutter|uxor)\b\s*[:,]?\s*/i);
    const mutter = mutterText ? lesen(mutterText) : null;
    if (mutter && !/^[^,;]{0,60}geb(\.|or|ohr)/i.test(mutterText) && mutter.nachname) {
      // Ohne „geb.“ ist der letzte Name nur dann ein Nachname, wenn er als solcher bekannt ist.
      if (vater?.nachname && mutter.nachname.replace(/in$/, "") === vater.nachname) { mutter.ehename = vater.nachname; mutter.nachname = ""; } else if (!familien.has(mutter.nachname.toLowerCase()) && raten(mutter.nachname)) { mutter.vorname = `${mutter.vorname} ${mutter.nachname}`.trim(); mutter.nachname = ""; }
    }
    const verheiratet = /ehefrau|eheweib|hausfrau|ehegattin|\bweib\b|uxor|ehelich/i.test(haupt) && !/unehelich|illegit|spuri/i.test(haupt);
    if (mutter && verheiratet && vater?.nachname && mutter.nachname && mutter.nachname !== vater.nachname) mutter.ehename = vater.nachname;
    const kind = lesen(nach(/\b(?:nam?h?ens|genannt|mit namen|nomine|täufling\s*:|kind\s*:|den namen|die namen)\s*/i) || nach(/[Gg]etauft(?:\s+(?:worden|den|am))*\s*[:,]?\s*(?=\p{Lu})/u, haupt.replace(DATUM, " ")), { nurVornamen: true }) || { vorname: "", beruf: "" };
    const familienname = vater?.nachname || mutter?.nachname || "";
    if (familienname && kind.vorname.endsWith(` ${familienname}`)) kind.vorname = kind.vorname.slice(0, -familienname.length - 1);
    dazu("kind", { ...kind, nachname: familienname, ehename: "", beruf: "" }, g);
    dazu("vater", vater, "m");
    dazu("mutter", mutter, "w");
    if (/unehelich|illegit|spuri/i.test(haupt)) hinweise.push("Der Eintrag nennt das Kind unehelich.");
    eheleute = Boolean(verheiratet && vater && mutter);
  } else if (art === "heirat") {
    const start = haupt.replace(DATUM, " ").replace(/^.*?(?:getraut|[ck]opuliert|trauung)\s*(?:worden|wurden|sind)?\s*[:,]?\s*/i, (g) => (g.length < haupt.length * 0.6 ? "" : g));
    const teil = start.search(/\b(?:mit|und)\s+(?:der\s+)?(?:jungfer|jungfrau|jgfr|frau|witwe|\p{Lu})/iu);
    const mann = lesen(nach(/bräutigam\s*:?\s*/i) || (teil > 0 ? start.slice(0, teil) : start));
    const frau = lesen(nach(/\bbraut\s*:\s*/i) || nach(/\b(?:jungfer|jungfrau|jgfr\.?)\s+/i, start) || (teil > 0 ? start.slice(teil).replace(/^\S+\s+/, "") : ""));
    dazu("mann", mann, "m");
    dazu("frau", frau, "w");
    dazu("vaterMann", lesen(nach(/\bsohn\s+(?:des|von|vom)\s+/i)), "m");
    dazu("vaterFrau", lesen(nach(/\btochter\s+(?:des|von|vom)\s+/i)), "m");
    eheleute = true;
  } else {
    const start = haupt.replace(DATUM, " ").replace(/\b\d{4}\b/, " ");
    const g = /\bwitwe\b|ehefrau|eheweib|tochter|töchterlein|\bfrau\b/i.test(start) ? "w" : /witwer|\bsohn|söhnlein|\bherr/i.test(start) ? "m" : "";
    dazu("tot", lesen(nach(/(?:gestorben|starb|begraben|beerdigt|verstarb|verstorbene[rn]?\s*:)(?:\s+(?:worden|ist|wurde))?\s*[:,]?\s*/i, start)) || lesen(start), g);
  }
  for (const stueck of neben.split(/;|\n|\s*\(?\d+[.)]\s*|,\s+(?=(?:und\s+)?(?:jungfer|frau|herr|meister|witwe)\b)|\s+und\s+(?=(?:\p{Lu}|jungfer|frau|herr|meister))/iu)) {
    if (!stueck || stueck.trim().length < 4) continue;
    // „Anna Müller, Martin Schulze“: Komma trennt Personen, wenn danach kein Beruf steht.
    const teile = stueck.split(/,\s*/).reduce((l, t) => { const erstes = t.trim().split(/\s+/)[0]?.replace(/\W+$/, "").toLowerCase(); if (l.length && (berufe.has(erstes) || !/^\p{Lu}\p{Ll}+\s+\p{Lu}/u.test(t.trim()))) l[l.length - 1] += `, ${t}`; else l.push(t); return l; }, []);
    for (const t of teile) { const p = lesen(t.trim()); if (p) dazu(art === "taufe" ? "pate" : "zeuge", p, /jungfer|\bfrau\b|witwe|jgfr/i.test(t) ? "w" : ""); }
  }

  const e = { art, ort, hinweise, eheleute, leute, wortlaut: roh.trim() };
  if (art === "taufe") { e.geburt = schreib(finde(/geb(oren|ohren|\.)|natus|nata/i)); e.datum = schreib(finde(/getauft|taufe|baptiz/i) || tage.find((t) => schreib(t) !== e.geburt)) || (e.geburt ? "" : schreib(tage[0])); }
  else if (art === "tod") {
    e.begraebnis = schreib(finde(/begraben|beerdigt|sepult/i));
    e.datum = schreib(finde(/gestorben|starb|verstarb|obiit|denat|verschied/i) || tage.find((t) => schreib(t) !== e.begraebnis));
    if (e.datum === e.begraebnis && /begraben|beerdigt|sepult/i.test(haupt) && !/gestorben|starb|obiit|denat/i.test(haupt)) e.datum = "";
    const a = haupt.match(/(\d{1,3})\s*(?:jahre?n?|j\.)\s*(?:alt)?(?:[\s,]*(?:und\s+)?(\d{1,2})\s*(?:monat\w*|m\.|mon\.))?(?:[\s,]*(?:und\s+)?(\d{1,2})\s*(?:tage?n?|t\.))?/i);
    const bezug = tagLesen(e.datum) || tagLesen(e.begraebnis);
    if (a && Number(a[1]) < 115) {
      const jahr = bezug?.[2] || Number((e.datum || e.begraebnis).match(/\d{4}/)?.[0]);
      if (bezug && a[2] && a[3]) { const g = geburtAusAlter(bezug, Number(a[1]), Number(a[2]), Number(a[3])); e.geburt = `um ${g[2]}`; hinweise.push(`Aus dem Alter ergibt sich eine Geburt etwa am ${alsText(g)}.`); } else if (jahr) { e.geburt = `um ${jahr - Number(a[1])}`; hinweise.push(`Aus dem Alter ergibt sich eine Geburt um ${jahr - Number(a[1])}.`); }
    }
  } else e.datum = schreib(tage[0]);
  if (!leute.length || leute.every((p) => !p.vorname)) hinweise.push("Ich habe keine Namen erkannt. Ergänze sie unten von Hand.");
  if (e.datum && /^\d{4}$/.test(e.datum)) hinweise.push("Ein genauer Tag war nicht zu erkennen.");
  const jahr = Number((e.datum || e.geburt || e.begraebnis || "").match(/\d{4}/)?.[0]) || null;
  for (const p of leute) p.kandidaten = passende(baum, p, jahr);
  // Wer laut Stammbaum mit jemand anderem verheiratet ist oder andere Eltern hat, wird nicht vorausgewählt.
  const wie = (id, p) => { const q = baum.personen.get(id); return !p || [p.nachname, p.ehename].filter(Boolean).some((x) => [q.nachname, q.ehename].some((y) => y && klang(x) === klang(y))) && p.vorname.toLowerCase().split(/[\s-]+/).some((w) => q.vorname.toLowerCase().split(/[\s-]+/).includes(w)); };
  const rolle = (r) => leute.find((p) => p.rolle === r);
  for (const [r, s] of [["vater", "mutter"], ["mutter", "vater"], ["mann", "frau"], ["frau", "mann"]]) {
    const [c, anderer] = [rolle(r)?.kandidaten[0], rolle(s)];
    const ehen = c ? baum.partnerVon.get(c.id) || [] : [];
    if (ehen.length && anderer && !ehen.some((x) => wie(x.partner, anderer.nachname || anderer.ehename ? anderer : null))) c.sicher = false;
  }
  const kindC = rolle("kind")?.kandidaten[0];
  if (kindC && (baum.elternVon.get(kindC.id) || []).some((x) => !wie(x.id, baum.personen.get(x.id).geschlecht === "w" ? rolle("mutter") : rolle("vater")))) kindC.sicher = false;
  for (const p of leute) p.person = p.kandidaten[0]?.sicher ? p.kandidaten[0].id : null;
  return e;
}

/** Wer im Stammbaum könnte gemeint sein? Vorname, Klang des Nachnamens und Lebenszeit müssen passen. */
export function passende(baum, p, jahr) {
  const vor = p.vorname.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (!vor.length) return [];
  const [nn, en] = [p.nachname && klang(p.nachname), p.ehename && klang(p.ehename)];
  const spanne = { kind: [-1, 1], vater: [17, 65], mutter: [15, 50], mann: [17, 80], frau: [15, 70], tot: [0, 105], vaterMann: [35, 110], vaterFrau: [35, 110] }[p.rolle] || [12, 90];
  const l = [];
  for (const q of baum.personen.values()) {
    if (p.geschlecht && q.geschlecht && p.geschlecht !== q.geschlecht) continue;
    const qv = q.vorname.toLowerCase().split(/[\s-]+/);
    const gleich = vor.filter((w) => qv.includes(w)).length;
    if (!gleich) continue;
    const familie = (nn && [q.nachname, q.ehename].some((x) => x && klang(x) === nn)) || (!nn && en && [q.nachname, q.ehename].some((x) => x && klang(x) === en));
    if (!familie) continue;
    const g = baum.geburtsjahr(q.id), t = baum.todesjahr(q.id);
    if (jahr && g && (jahr - g < spanne[0] || jahr - g > spanne[1])) continue;
    if (p.rolle === "tot" && jahr && t && Math.abs(t - jahr) > 1) continue; // schon zu anderer Zeit gestorben
    if (jahr && t && t < jahr - (p.rolle === "tot" ? 1 : 0) && !/^vater(Mann|Frau)$/.test(p.rolle)) continue;
    const punkte = gleich * 2 - Math.abs(vor.length - gleich) * 0.7 - Math.abs(qv.length - gleich) * 0.7 + (g ? 0.5 : 0) + (p.beruf && q.beruf && p.beruf.toLowerCase() === q.beruf.toLowerCase() ? 1 : 0);
    l.push({ id: q.id, punkte, voll: gleich === vor.length && gleich === qv.length && Boolean(g && jahr) });
  }
  l.sort((a, b) => b.punkte - a.punkte);
  if (l[0]) l[0].sicher = l[0].voll && (!l[1] || l[0].punkte - l[1].punkte > 0.6);
  return l.slice(0, 6);
}

/**
 * Schreibt den geprüften Eintrag in den Stammbaum. Vorhandene Angaben werden nie überschrieben;
 * weicht der Eintrag ab, stehen danach beide Angaben unter „Widersprüchliche Angaben“.
 */
export function eintragUebernehmen(baum, e, { titel, fundstelle }) {
  return baum.transaktion(() => {
    const ids = new Map();
    const abweichend = [];
    const fuellen = (id, werte) => { const p = baum.q("SELECT * FROM person WHERE id = ?", [id])[0]; for (const [f, w] of Object.entries(werte)) { if (w && !p[f]) baum.setzen("person", id, f, w); else if (w && STRITTIG[f] && p[f] !== w && (f.endsWith("_ort") ? kern(p[f]).toLowerCase() !== kern(w).toLowerCase() : /^\d{2}\.\d{2}\.\d{4}$/.test(w))) abweichend.push([id, f, p[f], w]); } };
    e.leute.forEach((p, i) => {
      if (!p.vorname && !p.nachname) return;
      const werte = { vorname: p.vorname, nachname: p.nachname, ehename: p.ehename, geschlecht: p.geschlecht, beruf: p.beruf };
      if (p.person) fuellen(p.person, { beruf: p.beruf, geschlecht: p.geschlecht, ehename: p.ehename, nachname: p.nachname });
      ids.set(i, p.person || baum.einfuegen("person", werte));
    });
    const mit = (rolle) => { const i = e.leute.findIndex((p) => p.rolle === rolle); return i >= 0 ? ids.get(i) : null; };
    const verbinden = (kind, elternteil) => {
      if (!kind || !elternteil) return;
      baum.laden();
      const da = baum.elternVon.get(kind) || [];
      if (da.some((x) => x.id === elternteil)) return;
      baum.elternteilVerbinden(kind, elternteil);
    };
    const ehe = (a, b, werte = {}) => {
      if (!a || !b) return;
      const da = baum.q("SELECT * FROM partnerschaft WHERE (person_a = ? AND person_b = ?) OR (person_a = ? AND person_b = ?)", [a, b, b, a])[0];
      if (!da) { baum.einfuegen("partnerschaft", { person_a: a, person_b: b, art: "Ehe", datum: werte.datum || "", ort: werte.ort || "" }); return; }
      for (const f of ["datum", "ort"]) if (werte[f] && !da[f]) baum.setzen("partnerschaft", da.id, f, werte[f]);
    };
    let haupt, bezug, ereignisart;
    if (e.art === "taufe") {
      [haupt, bezug, ereignisart] = [mit("kind"), "Taufe", "Taufe"];
      if (haupt) fuellen(haupt, { taufe_datum: e.datum, taufe_ort: e.datum ? e.ort : "", geburt_datum: e.geburt || (e.datum.match(/\d{4}/)?.[0] ?? ""), geburt_ort: e.ort });
      verbinden(haupt, mit("vater"));
      verbinden(haupt, mit("mutter"));
      if (e.eheleute) ehe(mit("vater"), mit("mutter"));
    } else if (e.art === "heirat") {
      [haupt, bezug, ereignisart] = [mit("mann") || mit("frau"), "Heirat", "Heirat"];
      ehe(mit("mann"), mit("frau"), { datum: e.datum, ort: e.ort });
      verbinden(mit("mann"), mit("vaterMann"));
      verbinden(mit("frau"), mit("vaterFrau"));
    } else {
      [haupt, bezug, ereignisart] = [mit("tot"), "Tod", "Begräbnis"];
      if (haupt) { fuellen(haupt, { tod_datum: e.datum || (e.begraebnis ? `um ${e.begraebnis.slice(-4)}` : ""), tod_ort: e.ort, begraebnis_datum: e.begraebnis, begraebnis_ort: e.begraebnis ? e.ort : "", geburt_datum: e.geburt }); baum.setzen("person", haupt, "verstorben", 1); }
    }
    if (!haupt) throw new Error("Es fehlt die Hauptperson. Trage mindestens einen Vornamen ein.");
    const quelle = baum.einfuegen("quelle", { person_id: haupt, bezug, titel, fundstelle, wortlaut: e.wortlaut });
    for (const [id, feld, alt, wert] of abweichend) {
      const schon = (baum.aussagenVon.get(id) || []).filter((a) => a.feld === feld).map((a) => a.wert);
      if (!schon.includes(alt)) baum.einfuegen("aussage", { person_id: id, feld, wert: alt, gewicht: 2, begruendung: "Bisherige Angabe" });
      if (!schon.includes(wert)) baum.einfuegen("aussage", { person_id: id, feld, wert, quelle_id: quelle, gewicht: 3, begruendung: `Laut ${titel}` });
    }
    const weitere = e.leute.map((p, i) => [p, ids.get(i)]).filter(([p, id]) => id && (p.rolle === "pate" || p.rolle === "zeuge"));
    if (weitere.length) {
      const er = baum.einfuegen("ereignis", { art: ereignisart, datum: e.datum || e.begraebnis || "", ort: e.ort, quelle_id: quelle });
      baum.beteiligen(er, haupt);
      if (e.art === "heirat" && mit("frau")) baum.beteiligen(er, mit("frau"));
      for (const [p, id] of weitere) baum.beteiligen(er, id, p.rolle === "pate" ? (p.geschlecht === "w" ? "Patin" : "Pate") : p.geschlecht === "w" ? "Zeugin" : "Zeuge");
    }
    return haupt;
  });
}
