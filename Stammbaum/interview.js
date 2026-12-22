/* Interview: ein Gespräch aufnehmen, dabei Fragen zeigen und Zeitmarken setzen. Die Aufnahme verlässt das Gerät nicht. */
import { esc, mehrzahl, vollname } from "./text.js";

const THEMEN = {
  Kindheit: ["Was ist deine früheste Erinnerung?", "Wie sah das Haus oder die Wohnung aus, in der du aufgewachsen bist?", "Wer schlief wo, und wer saß wo am Tisch?", "Was habt ihr gespielt, und mit wem?", "Wofür gab es Ärger?", "Welche Aufgaben hattest du zu Hause?", "Wonach roch es in der Küche deiner Großeltern?"],
  Schule: ["Wie war dein Schulweg?", "An welche Lehrerin oder welchen Lehrer erinnerst du dich am besten?", "Was wolltest du werden?", "Wie war dein erster Arbeitstag?", "Welche Arbeit hat dir gefallen, welche nicht?"],
  "Eltern und Großeltern": ["Wie haben sich deine Eltern kennengelernt?", "Wie würdest du deine Mutter jemandem beschreiben, der sie nie getroffen hat?", "Und deinen Vater?", "Was haben deine Großeltern von früher erzählt?", "Gab es einen Satz, der bei euch immer wieder fiel?", "Woher kam die Familie ursprünglich?", "Über wen oder was wurde bei euch nicht gesprochen?"],
  Liebe: ["Wie habt ihr euch kennengelernt?", "Wie war eure Hochzeit?", "Wie war es, als das erste Kind kam?", "Worüber habt ihr gestritten, und worüber gelacht?"],
  Alltag: ["Was kam sonntags auf den Tisch?", "Wie habt ihr Weihnachten gefeiert?", "Was war euer erster großer Kauf?", "Welche Lieder wurden bei euch gesungen?", "Wohin ging eure schönste Reise?"],
  "Fotos und Dinge": ["Wer ist auf diesem Foto, und wann war das?", "Gibt es ein Erbstück mit einer Geschichte?", "Hat jemand Briefe, Urkunden oder ein Kochbuch aufgehoben?"],
  Rückblick: ["Worauf bist du stolz?", "Was würdest du deinem zwanzigjährigen Ich sagen?", "Was sollen deine Enkel über dich wissen?", "Wen sollte ich noch fragen?"]
};
const ZEIT = (j) => [
  j <= 1940 && ["Krieg und Nachkriegszeit", ["Was weißt du noch vom Krieg?", "Wie hast du das Kriegsende erlebt?", "Wer aus der Familie kam nicht zurück?", "Musstet ihr fort, oder kamen Fremde zu euch?", "Was habt ihr nach dem Krieg gegessen?"]],
  j <= 1982 && ["Teilung und Wende", ["Wie hast du die Zeit vor 1989 erlebt?", "Gab es Verwandte auf der anderen Seite der Grenze?", "Wo warst du, als die Mauer fiel?", "Was hat sich danach für euch verändert?"]]
].filter(Boolean);

/** Fragen, die sich aus Lücken in der nahen Verwandtschaft ergeben. */
export function lueckenfragen(baum, id) {
  const l = [];
  const wort = (g, stufe) => { const [a, b] = g === "w" ? ["deine", "mutter"] : ["dein", "vater"]; const w = stufe === 1 ? b : `${"ur".repeat(stufe - 2)}groß${b}`; return `${a} ${w[0].toUpperCase()}${w.slice(1)}`; };
  let ebene = [id];
  for (let stufe = 1; stufe <= 3 && ebene.length; stufe++) {
    const naechste = [];
    for (const kind of ebene) {
      const eltern = (baum.elternVon.get(kind) || []).map((e) => e.id);
      if (eltern.length < 2) {
        const bekannt = eltern.length && baum.personen.get(eltern[0]);
        const fehlt = bekannt ? (bekannt.geschlecht === "m" ? "die Mutter" : bekannt.geschlecht === "w" ? "der Vater" : "der andere Elternteil") : null;
        const von = kind === id ? "dir" : vollname(baum.personen.get(kind));
        l.push(fehlt ? `Wie hieß ${fehlt} von ${von}?` : `Wie hießen die Eltern von ${von}?`);
      }
      for (const e of eltern) {
        const p = baum.personen.get(e);
        const wer = p.geschlecht ? `${wort(p.geschlecht, stufe)} ${p.vorname}`.trim() : vollname(p);
        if (p.geschlecht === "w" && !p.nachname) l.push(`Wie hieß ${wer} vor der Heirat?`);
        if (!p.geburt_datum && !p.geburt_ort) l.push(`Wann und wo wurde ${wer} geboren?`);
        else if (!p.geburt_datum) l.push(`Wann hatte ${wer} Geburtstag?`);
        else if (!p.geburt_ort) l.push(`Wo wurde ${wer} geboren?`);
        if (!p.beruf) l.push(`Womit hat ${wer} sein Geld verdient?`.replace("sein Geld", p.geschlecht === "w" ? "ihr Geld" : "sein Geld"));
        if (!p.tod_datum && (p.verstorben || !baum.moeglicherweiseLebend(e))) l.push(`Wann ist ${wer} gestorben, und wo ist das Grab?`);
        if (!baum.portraetVon.has(e)) l.push(`Gibt es ein Foto, auf dem ${wer} zu sehen ist?`);
        naechste.push(e);
      }
    }
    ebene = naechste;
  }
  return [...new Set(l)].slice(0, 30);
}

export const uhr = (s) => { const n = Math.max(0, Math.floor(s)); const [h, m] = [Math.floor(n / 3600), Math.floor((n % 3600) / 60)]; return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; };
const sekunden = (t) => t.split(":").reduce((a, x) => a * 60 + Number(x), 0);
/** Zeitmarken stehen als Metadaten am Medium: Feld „Zeitmarke 12:34“, Wert ist der Text. */
export const markenVon = (baum, id) => baum.metadaten("medium", id).filter((m) => /^Zeitmarke [\d:]+$/.test(m.feld)).map((m) => ({ id: m.id, s: sekunden(m.feld.slice(10)), text: m.wert })).sort((a, b) => a.s - b.s);
export const istTon = (m) => m.typ.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|opus|webm|flac)$/i.test(m.dateiname) && !m.typ.startsWith("video/");

export function interview(k) {
  const { z, $, melden, merker } = k;
  Object.assign(z, { ithema: null, ifrage: 0 });
  let r = null, rest = null, geprueft = false;

  const themen = () => {
    const j = z.baum.geburtsjahr(z.gewaehlt) || 1950;
    const luecken = lueckenfragen(z.baum, z.gewaehlt);
    const alle = Object.entries(THEMEN);
    return new Map([...(luecken.length ? [["Lücken im Stammbaum", luecken]] : []), ...alle.slice(0, 3), ...ZEIT(j), ...alle.slice(3)]);
  };
  const aktuell = () => { const t = themen(); if (!t.has(z.ithema)) { z.ithema = "Kindheit"; z.ifrage = 0; } const l = t.get(z.ithema); z.ifrage = Math.min(z.ifrage, l.length - 1); return { t, l, frage: l[z.ifrage] }; };
  const dauer = () => (r ? r.vorher + (r.seit ? (performance.now() - r.seit) / 1000 : 0) : 0);
  const marke = (text) => { if (!r) return; const s = dauer(); const letzte = r.marken[r.marken.length - 1]; if (letzte && s - letzte.s < 3) letzte.text = text; else r.marken.push({ s, text }); sichern(); };
  const sichern = () => merker.setzen("interview", { person: r.person, name: r.name, typ: r.typ, marken: r.marken, anzahl: r.stuecke.length, dauer: dauer(), beginn: r.beginn, notiz: r.notiz });
  const spaetereWeg = async (n) => { await merker.weg("interview"); for (let i = 0; i < n; i++) await merker.weg(`interview-${i}`); };

  function html() {
    if (!z.gewaehlt) return "<p>Wähle zuerst die Person aus, die erzählt.</p>";
    if (!geprueft) { geprueft = true; merker.lesen("interview").then((w) => { if (w?.anzahl && !r) { rest = w; k.auffrischen(); } }); }
    const p = k.person(r?.person ?? z.gewaehlt);
    const { t, l, frage } = aktuell();
    const fertige = [...z.baum.medien.values()].filter(istTon);
    return `${rest && !r ? `<div class="sb-hinweiskasten"><p><b>Eine Aufnahme mit ${esc(rest.name)} wurde unterbrochen.</b> ${uhr(rest.dauer)} Minuten sind noch da.</p><div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-interview="retten">Aufnahme übernehmen</button><button class="sb-knopf" data-interview="verwerfen">Verwerfen</button></div></div>` : ""}
      ${r ? "" : `<p>Setz dich mit ${esc(vollname(p))} zusammen, leg das Handy auf den Tisch und lass erzählen. Die Aufnahme kommt danach in deine Stammbaum-Datei, zu jeder Frage kannst du später direkt hinspringen.</p><p class="sb-leise">Erzählt jemand anderes, wähle zuerst diese Person aus. Sag vorher, dass du aufnimmst, und frag, ob das in Ordnung ist.</p>`}
      <section class="sb-interview${r ? " laeuft" : ""}">
        <label class="sb-inline">Thema <select id="ithema">${[...t].map(([n, x]) => `<option${n === z.ithema ? " selected" : ""} value="${esc(n)}">${esc(n)} (${x.length})</option>`).join("")}</select></label>
        <p class="sb-interviewfrage" aria-live="polite">${esc(frage)}</p>
        <div class="sb-knoepfe"><button class="sb-knopf" data-interview="vorige"${z.ifrage ? "" : " disabled"}>Vorige</button><button class="sb-knopf" data-interview="naechste"${z.ifrage < l.length - 1 ? "" : " disabled"}>Nächste Frage</button><span class="sb-leise">${z.ifrage + 1} von ${l.length}</span></div>
        <div class="sb-aufnahme">${r ? `<b class="sb-aufnahmezeit" id="izeit">${uhr(dauer())}</b><span class="sb-pegel" aria-hidden="true"><i id="ipegel"></i></span><button class="sb-knopf" data-interview="marke">Marke setzen</button><button class="sb-knopf" data-interview="pause">${r.seit ? "Pause" : "Weiter aufnehmen"}</button><button class="sb-knopf sb-knopf--haupt" data-interview="fertig">Beenden und sichern</button>` : '<button class="sb-knopf sb-knopf--haupt" data-interview="start">Aufnahme starten</button>'}</div>
        ${r ? `<label class="sb-feld">Notizen<textarea id="inotiz" placeholder="Namen, Jahreszahlen, was du nachschlagen willst">${esc(r.notiz)}</textarea></label>${r.marken.length ? `<ol class="sb-marken">${r.marken.map((m) => `<li><span>${uhr(m.s)}</span>${esc(m.text)}</li>`).join("")}</ol>` : ""}` : ""}
      </section>
      ${!r && fertige.length ? `<h3>${mehrzahl(fertige.length, "Aufnahme", "Aufnahmen")}</h3><ul>${fertige.map((m) => `<li class="sb-zeile"><span><b>${esc(m.titel || m.dateiname)}</b><br><span class="sb-leise">${esc([m.datum, z.baum.metadaten("medium", m.id).find((x) => x.feld === "Dauer")?.wert, k.groesse(m.groesse)].filter(Boolean).join(", "))}</span></span><button class="sb-knopf" data-medium="${m.id}">Anhören</button></li>`).join("")}</ul>` : ""}`;
  }

  async function starten() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== "function") { melden("Dieser Browser kann hier nicht aufnehmen. Du kannst eine Aufnahme aus einer anderen App als Datei anhängen."); return; }
    if (rest) { melden("Entscheide zuerst, was mit der unterbrochenen Aufnahme passieren soll."); return; }
    let strom;
    try { strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); } catch (fehler) { melden(fehler.name === "NotFoundError" ? "Es wurde kein Mikrofon gefunden." : "Ohne Zugriff auf das Mikrofon geht es nicht. Erlaube ihn in den Einstellungen des Browsers für diese Seite."); return; }
    if (r) { strom.getTracks().forEach((t) => t.stop()); return; }
    const typ = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
    const geraet = new MediaRecorder(strom, { ...(typ ? { mimeType: typ } : {}), audioBitsPerSecond: 48000 });
    r = { geraet, strom, typ: (geraet.mimeType || typ || "audio/webm").split(";")[0], stuecke: [], marken: [], person: z.gewaehlt, name: vollname(k.person(z.gewaehlt)), vorher: 0, seit: performance.now(), beginn: new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }), notiz: "" };
    geraet.addEventListener("dataavailable", (e) => {
      if (!e.data.size || !r) return;
      r.stuecke.push(e.data);
      // Laufend zwischenspeichern: Stürzt etwas ab, fehlen höchstens zehn Sekunden.
      merker.setzen(`interview-${r.stuecke.length - 1}`, e.data).then(() => r && sichern());
    });
    geraet.start(10000);
    strom.getAudioTracks()[0].addEventListener("ended", () => { if (r?.geraet.state !== "inactive") beenden(); });
    try { r.wach = await navigator.wakeLock?.request("screen"); } catch { /* Bildschirm darf dann ausgehen */ }
    try {
      r.ton = new AudioContext();
      const messer = r.ton.createAnalyser();
      messer.fftSize = 512;
      r.ton.createMediaStreamSource(strom).connect(messer);
      const puffer = new Uint8Array(messer.fftSize);
      r.anzeige = () => { messer.getByteTimeDomainData(puffer); return Math.min(1, puffer.reduce((a, x) => Math.max(a, Math.abs(x - 128)), 0) / 70); };
    } catch { r.anzeige = () => 0; }
    r.takt = setInterval(() => {
      const [zeit, pegel, leiste] = [$("#izeit"), $("#ipegel"), $("#aufnahmeleiste")];
      if (zeit) zeit.textContent = uhr(dauer());
      if (pegel) pegel.style.width = `${Math.round((r.seit ? r.anzeige() : 0) * 100)}%`;
      if (leiste) { leiste.hidden = Boolean(zeit); $("b", leiste).textContent = uhr(dauer()); }
    }, 150);
    const leiste = document.createElement("button");
    leiste.id = "aufnahmeleiste";
    leiste.className = "sb-aufnahmeleiste";
    leiste.dataset.interview = "zurueck";
    leiste.hidden = true;
    leiste.innerHTML = "<i></i>Aufnahme läuft <b></b>";
    k.app.append(leiste);
    marke(aktuell().frage);
    k.auffrischen();
  }

  async function beenden() {
    const a = r;
    if (a.geraet.state !== "inactive") { const aus = new Promise((ok) => a.geraet.addEventListener("stop", ok, { once: true })); a.vorher = dauer(); a.seit = null; a.geraet.stop(); await aus; }
    clearInterval(a.takt);
    a.strom.getTracks().forEach((t) => t.stop());
    a.ton?.close();
    a.wach?.release?.().catch(() => {});
    $("#aufnahmeleiste")?.remove();
    r = null;
    await ablegen({ ...a, dauer: a.vorher }, a.stuecke);
  }

  async function ablegen(a, stuecke) {
    const daten = new Uint8Array(await new Blob(stuecke).arrayBuffer());
    const person = z.baum.personen.has(a.person) && vollname(k.person(a.person)) === a.name ? a.person : z.gewaehlt;
    const endung = { "audio/mp4": "m4a", "audio/ogg": "ogg" }[a.typ] || "webm";
    k.mitRueckweg("Die Aufnahme liegt jetzt in deinem Stammbaum. Speichere ihn, damit sie erhalten bleibt.", () => {
      const id = z.baum.mediumAnlegen(person, { titel: `Gespräch mit ${a.name}`, datum: a.beginn, beschreibung: a.notiz || "", dateiname: `Gespräch ${a.name} ${a.beginn}.${endung}`, typ: a.typ, daten });
      z.baum.einfuegen("metadatum", { objekt: "medium", objekt_id: id, feld: "Dauer", wert: `${uhr(a.dauer)} Minuten` });
      for (const m of a.marken) z.baum.einfuegen("metadatum", { objekt: "medium", objekt_id: id, feld: `Zeitmarke ${uhr(m.s)}`, wert: m.text });
    });
    await spaetereWeg(stuecke.length);
    k.auffrischen();
  }

  return {
    html, nach() {},
    laeuft: () => Boolean(r),
    async klick(d) {
      const w = d.interview;
      if (w === "start") await starten();
      else if (w === "zurueck") { z.erzaehlteil = "interview"; k.reiterWaehlen("erzaehlen"); return; }
      else if (w === "retten") { const a = rest; rest = null; const l = []; for (let i = 0; i < a.anzahl; i++) { const s = await merker.lesen(`interview-${i}`); if (s) l.push(s); } await ablegen(a, l); }
      else if (w === "verwerfen") { const n = rest.anzahl; rest = null; await spaetereWeg(n); }
      else if (w === "fertig") { await beenden(); return; }
      else if (w === "pause") { if (r.seit) { r.vorher = dauer(); r.seit = null; r.geraet.pause(); } else { r.seit = performance.now(); r.geraet.resume(); } }
      else if (w === "marke") r.marken.push({ s: dauer(), text: "Wichtige Stelle" });
      else { z.ifrage += w === "naechste" ? 1 : -1; marke(aktuell().frage); }
      k.auffrischen();
    },
    feld(f) {
      if (f.id === "ithema") { z.ithema = f.value; z.ifrage = 0; if (r) marke(aktuell().frage); k.auffrischen(); return true; }
      if (f.id === "inotiz") { if (r) r.notiz = f.value; return true; }
      return false;
    }
  };
}
