/* Lesepult: Scan und Abschrift nebeneinander, dazu eine Hilfe für schwer lesbare Wörter. */
import { entziffern, woerterbuch } from "./entziffern.js";
import { esc, vollname } from "./text.js";

const ZEICHEN = [["[?]", "unsichere Lesung"], ["[…]", "unleserlich"], ["ſ", "langes s"], ["†", "gestorben"], ["⚭", "verheiratet"], ["~", "getauft"], ["ß", "sz"], ["ÿ", "y mit Punkten"]];

export function lesepult(k) {
  const { z, $, melden } = k;
  const NEU = () => ({ zoom: 0, x: 0, y: 0, dreh: 0, hell: 100, kontrast: 100, grau: false, negativ: false, lineal: false });
  Object.assign(z, { pult: null, pultsicht: NEU(), entziffern: "", entzifferart: "" });
  let woerter = null, stand = null, speicheruhr = 0;

  const medium = () => z.pult && z.baum.medien.get(z.pult);
  /** Die Abschrift gehört zur Quelle, wenn es eine gibt, sonst zum Bild selbst. */
  const abschrift = (m) => (m.quelle_id && z.baum.quellen.get(m.quelle_id) ? z.baum.quellen.get(m.quelle_id).wortlaut : z.baum.metadaten("medium", m.id).find((x) => x.feld === "Abschrift")?.wert || "");
  function sichern() {
    clearTimeout(speicheruhr);
    speicheruhr = 0;
    const feld = $("#pulttext");
    const m = medium();
    if (!feld || !m || Number(feld.dataset.medium) !== m.id || feld.value === abschrift(m)) return;
    if (m.quelle_id && z.baum.quellen.get(m.quelle_id)) z.baum.setzen("quelle", m.quelle_id, "wortlaut", feld.value);
    else {
      const da = z.baum.metadaten("medium", m.id).find((x) => x.feld === "Abschrift");
      if (da) z.baum.setzen("metadatum", da.id, "wert", feld.value);
      else z.baum.einfuegen("metadatum", { objekt: "medium", objekt_id: m.id, feld: "Abschrift", wert: feld.value });
    }
    k.geaendert();
  }

  function zeigen() {
    const f = $("#ansicht");
    const m = medium();
    const bilder = [...z.baum.medien.values()].filter((x) => k.bildadresse(x.id, "daten") || x.typ === "application/pdf");
    if (!m) {
      z.pult = null;
      f.innerHTML = `<div class="sb-liste"><h2>Lesepult</h2><p>Scan links, Abschrift rechts. Wähle ein Bild oder PDF aus deinem Stammbaum, oder füge ein neues hinzu.</p>
        <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-tun="anhang">Scan hinzufügen</button></div>
        ${bilder.length ? `<div class="sb-kacheln sb-kacheln--gross">${bilder.map((b) => `<button class="sb-kachel" data-pult="${b.id}">${k.bildadresse(b.id, "vorschau") ? `<img src="${k.bildadresse(b.id, "vorschau")}" alt="">` : '<span class="sb-dateiart">PDF</span>'}<span>${esc(b.titel || b.dateiname)}</span></button>`).join("")}</div>` : ""}</div>`;
      return;
    }
    if ($("#pulttext")?.dataset.medium === String(m.id)) {
      // Eingabe nicht stören; nach „Rückgängig“ aber den alten Text zeigen.
      const feld = $("#pulttext");
      if (document.activeElement !== feld && !speicheruhr && feld.value !== abschrift(m)) feld.value = abschrift(m);
      ausrichten();
      return;
    }
    const s = z.pultsicht;
    const bild = k.bildadresse(m.id, "daten");
    const quelle = m.quelle_id && z.baum.quellen.get(m.quelle_id);
    f.innerHTML = `<div class="sb-pult"><div class="sb-pultkopf"><button class="sb-link" data-pulttun="zurueck">Alle Scans</button><strong>${esc(m.titel || m.dateiname)}</strong><span class="sb-leise">${esc(m.personen.map((id) => vollname(k.person(id))).slice(0, 3).join(", "))}</span></div>
      <div class="sb-pultflaeche">
        <div class="sb-scan" id="scan" tabindex="0" aria-label="Scan. Ziehen verschiebt, Mausrad vergrößert, auch mit Pfeiltasten, Plus und Minus.">${bild ? `<img id="scanbild" src="${bild}" alt="${esc(m.titel || m.dateiname)}" draggable="false"><div class="sb-lineal"${s.lineal ? "" : " hidden"}></div>` : `<iframe title="${esc(m.titel || m.dateiname)}" src="${k.dateiadresse(m.id)}"></iframe>`}</div>
        ${bild ? `<div class="sb-scanknoepfe"><button class="sb-knopf" data-pulttun="minus" aria-label="Verkleinern">−</button><button class="sb-knopf" data-pulttun="plus" aria-label="Vergrößern">+</button><button class="sb-knopf" data-pulttun="passend">Einpassen</button><button class="sb-knopf" data-pulttun="drehen">Drehen</button><button class="sb-knopf" data-pulttun="grau" aria-pressed="${s.grau}">Grau</button><button class="sb-knopf" data-pulttun="negativ" aria-pressed="${s.negativ}">Negativ</button><button class="sb-knopf" data-pulttun="lineal" aria-pressed="${s.lineal}">Lineal</button>
          <label class="sb-inline">Helligkeit<input type="range" data-pultregler="hell" min="40" max="220" value="${s.hell}"></label><label class="sb-inline">Kontrast<input type="range" data-pultregler="kontrast" min="50" max="350" value="${s.kontrast}"></label></div>` : ""}
      </div>
      <div class="sb-pultseite">
        <label class="sb-feld">Abschrift<textarea id="pulttext" data-medium="${m.id}" spellcheck="false" placeholder="Zeile für Zeile, so wie es dasteht">${esc(abschrift(m))}</textarea></label>
        <p class="sb-leise sb-klein">${quelle ? `Wird bei der Quelle „${esc(quelle.titel || "ohne Titel")}“ gespeichert.` : "Wird beim Bild gespeichert."}</p>
        <div class="sb-knoepfe">${ZEICHEN.map(([c, t]) => `<button class="sb-wort" data-zeichen="${c}" title="${t}">${c}</button>`).join("")}</div>
        <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-pulttun="auslesen">Personen und Daten auslesen</button></div>
        <div id="entzifferkasten">${entzifferteil()}</div></div></div>`;
    const b = $("#scanbild");
    if (b) { if (b.complete) ausrichten(); else b.addEventListener("load", ausrichten, { once: true }); }
  }

  const entzifferteil = () => `<h3>Wort nicht lesbar?</h3><p class="sb-leise">Schreib hin, was du erkennst, „?“ für einen Buchstaben, „*“ für mehrere. Ich suche Wörter, die in Kurrentschrift ähnlich aussehen.</p>
    <div class="sb-paar"><label class="sb-feld">Gelesen<input id="entziffern" value="${esc(z.entziffern)}" autocomplete="off" spellcheck="false" placeholder="Reb?nst*k"></label><label class="sb-feld">Vermutlich ein<select id="entzifferart">${[["", "beliebiges Wort"], ["Familienname", "Familienname"], ["Vorname", "Vorname"], ["Ort", "Ort"], ["Beruf", "Beruf"], ["Formel", "Formelwort"], ["Krankheiten", "Todesursache"], ["Latein", "lateinisches Wort"]].map(([w, t]) => `<option value="${w}"${w === z.entzifferart ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
    <div id="lesarten" aria-live="polite">${lesarten()}</div>`;
  function lesarten() {
    if (!z.entziffern.trim()) return "";
    if (stand !== z.baum.personen) { woerter = woerterbuch(z.baum); stand = z.baum.personen; }
    const l = entziffern(woerter, z.entziffern, z.entzifferart);
    return l.length ? `<ul class="sb-lesarten">${l.map((w) => `<li><button class="sb-link" data-lesart="${esc(w.wort)}">${esc(w.wort)}</button> <span class="sb-leise">${esc([...w.arten].slice(0, 2).join(", "))}${w.anzahl ? `, ${w.anzahl}-mal in deinem Stammbaum` : ""}</span></li>`).join("")}</ul>` : '<p class="sb-leise">Nichts Ähnliches bekannt. Ersetze unsichere Buchstaben durch „?“.</p>';
  }

  /* ---------- Scan bewegen ---------- */

  const masse = () => { const [f, b] = [$("#scan"), $("#scanbild")]; const quer = z.pultsicht.dreh % 180 !== 0; return { F: [f.clientWidth, f.clientHeight], B: quer ? [b.naturalHeight, b.naturalWidth] : [b.naturalWidth, b.naturalHeight] }; };
  function ausrichten() {
    const b = $("#scanbild");
    if (!b?.naturalWidth) return;
    const s = z.pultsicht;
    const { F, B } = masse();
    // Zum Lesen auf volle Breite, nicht auf die ganze Seite einpassen.
    if (!s.zoom) { s.zoom = Math.min(F[0] / B[0], 4); [s.x, s.y] = [F[0] / 2, Math.max(F[1] / 2, (B[1] * s.zoom) / 2)]; }
    const rand = 60;
    s.x = Math.min(F[0] - rand + (B[0] * s.zoom) / 2, Math.max(rand - (B[0] * s.zoom) / 2, s.x));
    s.y = Math.min(F[1] - rand + (B[1] * s.zoom) / 2, Math.max(rand - (B[1] * s.zoom) / 2, s.y));
    b.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%) rotate(${s.dreh}deg) scale(${s.zoom})`;
    b.style.filter = `${s.grau ? "grayscale(1) " : ""}brightness(${s.hell}%) contrast(${s.kontrast}%)${s.negativ ? " invert(1)" : ""}`;
  }
  function zoomen(f, px, py) {
    const s = z.pultsicht;
    if (!$("#scanbild") || !s.zoom) return;
    const { F } = masse();
    px ??= F[0] / 2; py ??= F[1] / 2;
    const neu = Math.min(12, Math.max(0.05, s.zoom * f));
    s.x = px + (s.x - px) * (neu / s.zoom);
    s.y = py + (s.y - py) * (neu / s.zoom);
    s.zoom = neu;
    ausrichten();
  }
  let griff = null;
  const finger = new Map();
  k.app.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#scan") || !$("#scanbild")) return;
    finger.set(e.pointerId, [e.clientX, e.clientY]);
    griff = { x: e.clientX, y: e.clientY, von: { ...z.pultsicht } };
  });
  addEventListener("pointermove", (e) => {
    const flaeche = $("#scan");
    if (!griff) { if (flaeche && z.pultsicht.lineal && e.target.closest?.("#scan")) $(".sb-lineal", flaeche).style.top = `${e.clientY - flaeche.getBoundingClientRect().top}px`; return; }
    if (finger.size === 2 && finger.has(e.pointerId)) {
      const weite = () => { const [a, b] = [...finger.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      const vorher = weite();
      finger.set(e.pointerId, [e.clientX, e.clientY]);
      const r = flaeche.getBoundingClientRect(), [a, b] = [...finger.values()];
      zoomen(weite() / Math.max(1, vorher), (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      griff = { x: e.clientX, y: e.clientY, von: { ...z.pultsicht } };
      return;
    }
    Object.assign(z.pultsicht, { x: griff.von.x + e.clientX - griff.x, y: griff.von.y + e.clientY - griff.y });
    ausrichten();
  });
  const los = (e) => { finger.delete(e.pointerId); if (!finger.size) griff = null; };
  addEventListener("pointerup", los);
  addEventListener("pointercancel", los);
  k.app.addEventListener("wheel", (e) => { const f = e.target.closest("#scan"); if (!f || !$("#scanbild")) return; e.preventDefault(); const r = f.getBoundingClientRect(); zoomen(Math.exp(-e.deltaY / 500), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  k.app.addEventListener("keydown", (e) => {
    if (e.target.id !== "scan") return;
    const weg = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key];
    if (weg) { z.pultsicht.x += weg[0]; z.pultsicht.y += weg[1]; ausrichten(); } else if (e.key === "+") zoomen(1.25); else if (e.key === "-") zoomen(0.8); else return;
    e.preventDefault();
  });
  addEventListener("resize", () => { if (z.ansicht === "lesepult") ausrichten(); });

  const einsetzen = (t) => { const f = $("#pulttext"); if (!f) return false; f.focus(); f.setRangeText(t, f.selectionStart, f.selectionEnd, "end"); f.dispatchEvent(new Event("input", { bubbles: true })); return true; };
  const TUN = {
    zurueck: () => { sichern(); z.pult = null; zeigen(); },
    plus: () => zoomen(1.3), minus: () => zoomen(1 / 1.3),
    passend: () => { z.pultsicht.zoom = 0; ausrichten(); },
    drehen: () => { z.pultsicht.dreh = (z.pultsicht.dreh + 90) % 360; z.pultsicht.zoom = 0; ausrichten(); },
    auslesen: () => {
      const text = $("#pulttext").value;
      if (text.trim().length < 12) { melden("Tippe zuerst den Eintrag ab, dann lese ich Personen und Daten heraus."); return; }
      sichern();
      k.auslesen(text, z.pult);
    }
  };
  return {
    zeigen, sichern, entzifferteil,
    oeffnen(id) { sichern(); z.pult = id; z.pultsicht = NEU(); k.reiterWaehlen("lesepult"); document.body.classList.remove("blatt-offen"); },
    klick(d, ziel) {
      if (d.pult) this.oeffnen(Number(d.pult));
      else if (d.zeichen) einsetzen(d.zeichen);
      else if (d.lesart) { if (!einsetzen(d.lesart)) { navigator.clipboard?.writeText(d.lesart); melden(`„${d.lesart}“ kopiert.`); } }
      else if (d.pulttun) { if (TUN[d.pulttun]) TUN[d.pulttun](); else { z.pultsicht[d.pulttun] = !z.pultsicht[d.pulttun]; ziel.setAttribute("aria-pressed", String(z.pultsicht[d.pulttun])); if (d.pulttun === "lineal") $(".sb-lineal").hidden = !z.pultsicht.lineal; ausrichten(); } }
      else return false;
      return true;
    },
    eingabe(f) {
      if (f.id === "pulttext") { clearTimeout(speicheruhr); speicheruhr = setTimeout(sichern, 900); }
      else if (f.id === "entziffern" || f.id === "entzifferart") { z[f.id] = f.value; $("#lesarten").innerHTML = lesarten(); }
      else if (f.dataset.pultregler) { z.pultsicht[f.dataset.pultregler] = Number(f.value); ausrichten(); }
      else return false;
      return true;
    }
  };
}
