/* Wanderungskarte: Wo lebten die Vorfahren, und wie zogen sie im Lauf der Jahre um? */
import { vorfahrenAbstand } from "./fragen.js";
import { jahr } from "./daten.js";
import { esc, mehrzahl, vollname } from "./text.js";

const GRAD = Math.PI / 180;
export const LINIEN = ["#2f7fd6", "#c2452d", "#8a5cc2", "#2f8a4e"];
/** Jahr mit Nachkommastelle, damit Ereignisse im selben Jahr in der richtigen Folge stehen. */
const zeitpunkt = (datum) => { const j = jahr(datum); if (!j) return null; const m = datum.match(/^(\d{1,2})\.(\d{1,2})\.\d{4}$/); return j + (m ? (Number(m[2]) - 1) / 12 + Number(m[1]) / 372 : 0.5); };
export const entfernung = (a, b) => { const [p, q] = [a.b * GRAD, b.b * GRAD]; const h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((b.l - a.l) * GRAD) / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); };

/** Belegte Aufenthaltsorte einer Person in zeitlicher Folge. */
export function stationen(baum, id, lage) {
  const p = baum.personen.get(id);
  const l = [];
  const dazu = (datum, ort, was, rang = 1) => { const t = zeitpunkt(datum || ""); const wo = ort && lage(ort); if (t && wo) l.push({ t, ort, wo, was, rang }); };
  if (p.geburt_ort && p.geburt_datum) dazu(p.geburt_datum, p.geburt_ort, "geboren", 0);
  else dazu(p.taufe_datum || p.geburt_datum, p.taufe_ort || p.geburt_ort, "getauft", 0);
  for (const e of baum.partnerVon.get(id) || []) if (e.art === "Ehe") dazu(e.datum, e.ort, "heiratet");
  for (const { ereignis: e, rolle } of baum.ereignisseVon.get(id) || []) if (rolle === "Hauptperson" && !/^(verbindung|begräbnis)$/i.test(e.art)) dazu(e.datum, e.ort, e.art);
  for (const { id: kind, art } of baum.kinderVon.get(id) || []) if (!art || art === "leiblich") { const k = baum.personen.get(kind); dazu(k.geburt_datum, k.geburt_ort, "Geburt eines Kindes"); }
  dazu(p.tod_datum, p.tod_ort, "gestorben", 2);
  return l.sort((a, b) => a.rang === 0 || b.rang === 2 ? -1 : b.rang === 0 || a.rang === 2 ? 1 : a.t - b.t).filter((s, i, a) => !i || s.t >= a[0].t);
}

export function wanderung(k) {
  const { z, $ } = k;
  let daten = null, jetzt = null, laeuft = 0, zuletzt = 0;

  function sammeln() {
    const b = z.baum;
    if (daten?.stand === b.personen && daten.mitte === z.mitte) return daten;
    const ahnen = vorfahrenAbstand(b, z.mitte);
    const gross = b.elternplaetze(z.mitte).flatMap((e) => (e ? b.elternplaetze(e) : [null, null]));
    const linie = new Map();
    gross.forEach((g, i) => { if (g) for (const id of vorfahrenAbstand(b, g).keys()) if (!linie.has(id)) linie.set(id, i); });
    const lagen = new Map();
    const lage = (o) => { if (!lagen.has(o)) lagen.set(o, k.karten.lage(o)); return lagen.get(o); };
    const leute = [], zuege = [];
    for (const [id, tiefe] of ahnen) {
      const s = stationen(b, id, lage);
      if (!s.length) continue;
      const p = b.personen.get(id);
      const tot = zeitpunkt(p.tod_datum || p.begraebnis_datum || "");
      const ende = tot || (b.moeglicherweiseLebend(id) ? new Date().getFullYear() + 1 : s[s.length - 1].t + 5);
      const wege = [];
      s.forEach((x, i) => { if (i && x.ort !== s[i - 1].ort && entfernung(x.wo, s[i - 1].wo) > 0.5) wege.push({ id, von: s[i - 1], nach: x, km: entfernung(x.wo, s[i - 1].wo) }); });
      leute.push({ id, tiefe, linie: linie.get(id) ?? -1, s, ende, wege });
      zuege.push(...wege);
    }
    zuege.sort((x, y) => x.nach.t - y.nach.t);
    const t = leute.flatMap((l) => [l.s[0].t, l.ende]);
    daten = { stand: b.personen, mitte: z.mitte, leute, zuege, gross, ahnen: ahnen.size, von: t.length ? Math.floor(t.reduce((x, y) => Math.min(x, y))) : 0, bis: t.length ? Math.min(new Date().getFullYear(), Math.ceil(t.reduce((x, y) => Math.max(x, y)))) : 0 };
    jetzt = null;
    return daten;
  }

  function html() {
    const d = sammeln();
    if (!d.leute.length) return "<p>Für die Wanderung brauchen die Vorfahren deiner Ausgangsperson Geburtsjahre und Orte. Trage ein paar davon ein, dann erscheint hier die Karte.</p>";
    const weit = d.zuege.reduce((a, x) => (!a || x.km > a.km ? x : a), null);
    const km = (n) => `${Math.round(n).toLocaleString("de-DE")} km`;
    return `<p>So zogen die Vorfahren von ${esc(vollname(k.person(z.mitte)))} durchs Land. Jeder Punkt ist ein Mensch, die Farbe zeigt, über welchen Großelternteil er zu dir gehört.</p>
      <div class="sb-kartenleiste"><button class="sb-knopf sb-knopf--haupt" id="wanderspiel" data-wander="spielen">Abspielen</button><input type="range" id="wanderjahr" min="${d.von}" max="${d.bis}" value="${Math.floor(jetzt ?? d.bis)}" aria-label="Jahr"><b class="sb-wanderjahr" id="wanderjahrwert"></b>
        <label class="sb-inline">Ausschnitt <select id="wanderblick"><option value="nah"${z.wanderblick === "nah" ? " selected" : ""}>Heimatgegend</option><option value="alle"${z.wanderblick === "alle" ? " selected" : ""}>alle Orte</option></select></label></div>
      <div id="wanderkarte" class="sb-landkarte sb-landkarte--wander" role="img" aria-label="Karte mit den Umzügen der Vorfahren; alle Umzüge stehen auch als Liste darunter"><div class="sb-kacheln-ebene"></div><canvas></canvas><div class="sb-herkunft"></div></div>
      <div class="sb-legende">${d.gross.map((g, i) => (g ? `<span><i style="background:${LINIEN[i]}"></i>${esc(vollname(k.person(g)))}</span>` : "")).join("")}</div>
      <p id="wandertext" class="sb-wandertext"></p>
      <h3>${mehrzahl(d.zuege.length, "Umzug", "Umzüge")}</h3>
      <p>${weit ? `Der weiteste führte ${km(weit.km)} von ${esc(weit.von.ort)} nach ${esc(weit.nach.ort)}. ` : ""}Bei ${d.leute.length} von ${d.ahnen} Personen sind Jahr und Ort bekannt. Als Wohnort zählt auch, wo ein Kind geboren wurde; das Jahr sagt, seit wann der neue Ort spätestens belegt ist.</p>
      <ol class="sb-zuege">${d.zuege.slice(0, z.wandermehr ? 5000 : 40).map((x) => `<li><span>${Math.floor(x.nach.t)}</span><div><button class="sb-link" data-person="${x.id}">${esc(vollname(k.person(x.id)))}</button> von ${esc(x.von.ort)} nach ${esc(x.nach.ort)} <span class="sb-leise">${km(Math.max(1, x.km))}, ${esc(x.nach.was)}</span></div></li>`).join("")}</ol>${d.zuege.length > 40 && !z.wandermehr ? `<button class="sb-link" data-wander="mehr">Alle ${d.zuege.length} zeigen</button>` : ""}`;
  }

  const dauer = (weg) => Math.min(3, Math.max(0.3, weg.nach.t - weg.von.t));
  const bogen = ([x1, y1], [x2, y2]) => [(x1 + x2) / 2 - (y2 - y1) * 0.14, (y1 + y2) / 2 + (x2 - x1) * 0.14];
  let sicht = null, sichtFuer = "";

  function zeichnen() {
    const el = $("#wanderkarte");
    if (!el || !el.clientWidth || !daten) return;
    const [B, H] = [el.clientWidth, el.clientHeight];
    const t = jetzt ?? daten.bis + 0.99;
    const schluessel = `${B}|${H}|${z.wanderblick}|${z.kacheln}|${daten.mitte}`;
    const welt = (wo) => k.karten.nachWelt(wo.b, wo.l);
    if (sichtFuer !== schluessel || sicht?.daten !== daten) {
      const orte = new Map();
      for (const l of daten.leute) for (const s of l.s) orte.set(s.ort, { n: (orte.get(s.ort)?.n || 0) + 1, p: welt(s.wo) });
      sicht = { ...k.karten.ausschnitt(el, { alle: z.wanderblick === "alle", punkte: [...orte.values()] }), daten };
      sichtFuer = schluessel;
    }
    const { x, y, s } = sicht;
    const [ox, oy] = [x * s - B / 2, y * s - H / 2];
    const echt = z.kacheln && !z.kachelfehler;
    k.karten.kachelnLegen($(".sb-kacheln-ebene", el), echt, s, ox, oy, B, H);
    $(".sb-herkunft", el).innerHTML = echt ? '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>' : z.kachelfehler ? "Die Landkarte ist gerade nicht erreichbar." : "";
    const c = $("canvas", el), dicht = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(B * dicht) || c.height !== Math.round(H * dicht)) { c.width = Math.round(B * dicht); c.height = Math.round(H * dicht); }
    const g = c.getContext("2d");
    g.setTransform(dicht, 0, 0, dicht, 0, 0);
    g.clearRect(0, 0, B, H);
    const stil = getComputedStyle(el), [tinte, papier] = [stil.getPropertyValue("--text"), stil.getPropertyValue("--feld")];
    const punkt = (wo) => { const [a, b] = welt(wo); return [a * s - ox, b * s - oy]; };
    const farbe = (l) => (l.linie < 0 ? tinte : LINIEN[l.linie]);
    if (!echt) {
      g.font = `600 13px ${stil.fontFamily}`;
      g.fillStyle = tinte;
      const da = new Set();
      for (const l of daten.leute) for (const st of l.s) if (!da.has(st.ort)) { da.add(st.ort); const [px, py] = punkt(st.wo); g.fillText(st.ort, px + 10, py - 8); }
    }
    // Spuren: abgeschlossene Wege bleiben stehen, der laufende wächst mit.
    const plaetze = new Map();
    g.lineCap = "round";
    for (const l of daten.leute) {
      if (l.s[0].t > t) continue;
      let ort = l.s[0].ort, stelle = null;
      for (const w of l.wege) {
        const start = w.nach.t - dauer(w), anteil = Math.min(1, (t - start) / dauer(w));
        if (anteil <= 0) break;
        const [a, b] = [punkt(w.von.wo), punkt(w.nach.wo)], m = bogen(a, b);
        const e = anteil * anteil * (3 - 2 * anteil);
        const q1 = [a[0] + (m[0] - a[0]) * e, a[1] + (m[1] - a[1]) * e], q2 = [m[0] + (b[0] - m[0]) * e, m[1] + (b[1] - m[1]) * e];
        const spitze = [q1[0] + (q2[0] - q1[0]) * e, q1[1] + (q2[1] - q1[1]) * e];
        g.globalAlpha = anteil < 1 ? 1 : jetzt === null ? 0.3 : Math.max(0.07, 0.85 - (t - w.nach.t) / 25);
        g.strokeStyle = farbe(l);
        g.lineWidth = anteil < 1 ? 3 : 2;
        g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...q1, ...spitze); g.stroke();
        ort = w.nach.ort;
        stelle = anteil < 1 ? spitze : null;
      }
      if (t > l.ende) continue;
      if (stelle) plaetze.set(l.id, [{ l, p: stelle }]);
      else plaetze.set(`o${ort}`, [...(plaetze.get(`o${ort}`) || []), { l, p: punkt(l.s.find((st) => st.ort === ort).wo) }]);
    }
    g.globalAlpha = 1;
    // Wer am selben Ort lebt, steht in einer Spirale um ihn herum.
    for (const gruppe of plaetze.values()) gruppe.forEach(({ l, p }, i) => {
      const r = i ? 9 * Math.sqrt(i) : 0, w = i * 2.4;
      g.beginPath(); g.arc(p[0] + r * Math.cos(w), p[1] + r * Math.sin(w), l.tiefe ? 5.5 : 8, 0, 7);
      g.fillStyle = farbe(l); g.fill(); g.lineWidth = 2; g.strokeStyle = papier; g.stroke();
    });
    $("#wanderjahrwert").textContent = Math.floor(t);
    $("#wanderjahr").value = Math.floor(t);
    const letzte = daten.zuege.filter((w) => w.nach.t <= t + 0.5).slice(-1)[0];
    const lebend = daten.leute.filter((l) => l.s[0].t <= t && l.ende >= t).length;
    const text = `${mehrzahl(lebend, "Vorfahre lebt", "Vorfahren leben")} in diesem Jahr.${letzte ? ` Zuletzt umgezogen: ${vollname(k.person(letzte.id))} von ${letzte.von.ort} nach ${letzte.nach.ort}, spätestens ${Math.floor(letzte.nach.t)}.` : ""}`;
    if ($("#wandertext").textContent !== text) $("#wandertext").textContent = text;
  }

  function anhalten() { cancelAnimationFrame(laeuft); laeuft = 0; const b = $("#wanderspiel"); if (b) b.textContent = "Abspielen"; }
  function schritt(zeit) {
    if (!$("#wanderkarte")) { anhalten(); return; }
    // Etwa 45 Sekunden für die ganze Zeit, höchstens fünf Jahre je Sekunde.
    const tempo = Math.min(9, Math.max(2, (daten.bis - daten.von) / 45));
    jetzt += Math.min(0.1, (zeit - zuletzt) / 1000) * tempo;
    zuletzt = zeit;
    if (jetzt >= daten.bis + 0.99) { jetzt = null; zeichnen(); anhalten(); return; }
    zeichnen();
    laeuft = requestAnimationFrame(schritt);
  }
  const beobachter = typeof ResizeObserver === "function" ? new ResizeObserver(() => zeichnen()) : null;
  k.karten.auffrischen.push(() => zeichnen());

  return {
    html,
    nach() { anhalten(); const el = $("#wanderkarte"); if (el) { beobachter?.disconnect(); beobachter?.observe(el); zeichnen(); } },
    anhalten,
    klick(d) {
      if (d.wander === "mehr") { z.wandermehr = true; return "neu"; }
      if (laeuft) { anhalten(); return true; }
      if (jetzt === null) jetzt = daten.von;
      $("#wanderspiel").textContent = "Anhalten";
      zuletzt = performance.now();
      laeuft = requestAnimationFrame(schritt);
      return true;
    },
    feld(f) {
      if (f.id === "wanderjahr") { anhalten(); jetzt = Number(f.value) >= daten.bis ? null : Number(f.value) + 0.99; zeichnen(); return true; }
      if (f.id === "wanderblick") { z.wanderblick = f.value; zeichnen(); return true; }
      return false;
    }
  };
}
