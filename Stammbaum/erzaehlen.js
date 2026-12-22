/* Bereich „Erzählen“: Chronik, Vorführung, Wanderungskarte, Interview, Wandposter und Familien-Webseite. */
import { EREIGNISSE, entwurf, klartext } from "./artikel.js";
import { vorfahrenAbstand } from "./fragen.js";
import { verwandtschaft } from "./klug.js";
import { jahr } from "./daten.js";
import { webseiteBauen } from "./webseite.js";
import { wanderung } from "./wanderung.js";
import { poster } from "./poster.js";
import { interview } from "./interview.js";
import { esc, langname, mehrzahl, vollname } from "./text.js";

const TEILE = { chronik: "Chronik", vorfuehren: "Vorführen", wanderung: "Wanderung", interview: "Interview", poster: "Wandposter", webseite: "Familien-Webseite" };

export function erzaehlen(k) {
  const { z, $, melden } = k;
  Object.assign(z, { erzaehlteil: "chronik", chronikwer: "ahnen", chronikwelt: true, folien: null, folie: 0, folienwahl: "alle", folientiefe: 4, wanderblick: "nah", wandermehr: false });
  k.auffrischen = () => { if (z.ansicht === "erzaehlen") zeigen(); };
  const teile = { wanderung: wanderung(k), poster: poster(k), interview: interview(k) };
  const knopf = (id) => `<button class="sb-link" data-person="${id}">${esc(vollname(k.person(id)))}</button>`;

  /** Alle datierten Ereignisse der gewählten Personen, nach Jahren. */
  function ereignisliste(ids) {
    const l = [];
    const b = z.baum;
    const dazu = (datum, html, rang) => { const j = jahr(datum); if (j) { const m = datum.match(/^(\d{1,2})\.(\d{1,2})\./); l.push({ j, datum, html, folge: m ? Number(m[2]) * 31 + Number(m[1]) : 0, rang }); } };
    const ort = (o) => (o ? ` in ${esc(o)}` : "");
    const paare = new Set(), anlaesse = new Set();
    for (const id of ids) {
      const p = k.person(id);
      const eltern = (b.elternVon.get(id) || []).map((e) => knopf(e.id));
      dazu(p.geburt_datum || p.taufe_datum, `${knopf(id)} wird${p.geburt_datum ? "" : " getauft"}${ort(p.geburt_datum ? p.geburt_ort : p.taufe_ort)}${p.geburt_datum ? " geboren" : ""}${eltern.length ? `, ${{ m: "Sohn", w: "Tochter" }[p.geschlecht] || "Kind"} von ${eltern.join(" und ")}` : ""}.`, 1);
      dazu(p.tod_datum || p.begraebnis_datum, `${knopf(id)} stirbt${ort(p.tod_ort)}.`, 3);
      for (const e of b.partnerVon.get(id) || []) if (!paare.has(e.id)) { paare.add(e.id); if (e.art === "Ehe") dazu(e.datum, `${knopf(e.person_a)} und ${knopf(e.person_b)} heiraten${ort(e.ort)}.`, 2); if (e.ende_datum && e.ende_art && e.ende_art !== "verwitwet") dazu(e.ende_datum, `${knopf(e.person_a)} und ${knopf(e.person_b)} gehen auseinander (${esc(e.ende_art)}).`, 2); }
      for (const { ereignis: e, rolle } of b.ereignisseVon.get(id) || []) if (rolle === "Hauptperson" && !anlaesse.has(e.id) && !/^(taufe|heirat|begräbnis|verbindung)$/i.test(e.art)) { anlaesse.add(e.id); dazu(e.datum, `${esc(e.art)}: ${e.beteiligte.filter((x) => x.rolle === "Hauptperson").map((x) => knopf(x.id)).join(" und ")}${ort(e.ort)}${e.beschreibung ? `. ${esc(e.beschreibung)}` : ""}.`, 2); }
    }
    return l;
  }
  function chronik() {
    const ids = z.chronikwer === "ahnen" ? [...vorfahrenAbstand(z.baum, z.mitte).keys()] : z.chronikwer === "person" && z.gewaehlt ? [z.gewaehlt, ...(z.baum.elternVon.get(z.gewaehlt) || []).map((e) => e.id), ...(z.baum.partnerVon.get(z.gewaehlt) || []).map((e) => e.partner), ...(z.baum.kinderVon.get(z.gewaehlt) || []).map((e) => e.id)] : [...z.baum.personen.keys()];
    const l = ereignisliste(new Set(ids));
    if (!l.length) return "<p>Noch keine datierten Ereignisse.</p>";
    const [von, bis] = [l.reduce((a, x) => Math.min(a, x.j), 9999), l.reduce((a, x) => Math.max(a, x.j), 0)];
    if (z.chronikwelt) for (const [j, text] of EREIGNISSE) if (j >= von && j <= bis) l.push({ j, html: esc(text), rang: 0, folge: 0, welt: true });
    l.sort((a, b) => a.j - b.j || a.folge - b.folge || a.rang - b.rang);
    const jahrzehnte = new Map();
    for (const x of l) { const d = Math.floor(x.j / 10) * 10; jahrzehnte.set(d, [...(jahrzehnte.get(d) || []), x]); }
    const viele = l.length > 500;
    return `<p>${mehrzahl(l.filter((x) => !x.welt).length, "Ereignis", "Ereignisse")} von ${von} bis ${bis}.</p>
      ${[...jahrzehnte].map(([d, x]) => `<details class="sb-jahrzehnt"${viele ? "" : " open"}><summary>${d} bis ${d + 9} <span class="sb-leise">${x.filter((y) => !y.welt).length}</span></summary><ol>${x.map((y, i) => `<li${y.welt ? ' class="ist-welt"' : ""}><span>${i && x[i - 1].j === y.j ? "" : y.j}</span><div>${y.html}</div></li>`).join("")}</ol></details>`).join("")}`;
  }

  /* ---------- Vorführen ---------- */

  function folienBauen() {
    const b = z.baum;
    let ids;
    if (z.folienwahl === "vater" || z.folienwahl === "mutter") {
      const platz = z.folienwahl === "vater" ? 0 : 1;
      ids = [];
      for (let id = z.mitte; id && !ids.includes(id); id = b.elternplaetze(id)[platz]) ids.push(id);
    } else ids = [...vorfahrenAbstand(b, z.mitte)].filter(([, n]) => n <= z.folientiefe).map(([id]) => id);
    const stamm = b.stammdaten();
    const zahlen = ids.map((id) => b.geburtsjahr(id)).filter(Boolean);
    return [{ titel: stamm.titel || `Die Familie von ${vollname(k.person(z.mitte))}`, unter: `${mehrzahl(ids.length, "Mensch", "Menschen")}${zahlen.length > 1 ? `, geboren zwischen ${Math.min(...zahlen)} und ${Math.max(...zahlen)}` : ""}` }, ...ids.map((id) => ({ id }))];
  }
  function folieHtml(f) {
    if (!f.id) return `<div class="sb-folie sb-folie--titel"><h2>${esc(f.titel)}</h2><p>${esc(f.unter)}</p></div>`;
    const b = z.baum, p = k.person(f.id);
    const m = b.portraetVon.get(f.id);
    const bild = m && (k.bildadresse(m, "daten") || k.bildadresse(m, "vorschau"));
    const bio = [...b.artikel.values()].find((a) => a.person_id === f.id && a.text.trim());
    const text = klartext(b, (bio ? bio.text : entwurf(b, f.id)).split(/\n\n(?:Weitere Stationen|## )/)[0]).replace(/\*\*/g, "").split(/\n+/).filter((t) => t.trim()).join(" ");
    const saetze = text.match(/[^.!?]+(?:\d{1,2}\.\s[^.!?]+)*[.!?]+/g) || [text];
    let kurz = "";
    for (const s of saetze) { if (kurz.length + s.length > 420 && kurz) break; kurz += s; }
    const v = f.id === z.mitte ? null : verwandtschaft(b, z.mitte, f.id);
    const orte = [p.geburt_ort, p.tod_ort].filter(Boolean).filter((o, i, a) => a.indexOf(o) === i);
    return `<div class="sb-folie${bild ? " mit-bild" : ""}">${bild ? `<img src="${bild}" alt="">` : ""}<div><p class="sb-folienbezug">${v ? esc(v.wort) : f.id === z.mitte ? "Hier beginnt die Reise" : ""}</p><h2>${esc(langname(p))}</h2><p class="sb-folienjahre">${[b.geburtsjahr(f.id) || "?", p.tod_datum || p.verstorben ? b.todesjahr(f.id) || "?" : ""].filter(Boolean).join(" bis ")}</p><p class="sb-folientext">${esc(kurz.trim())}</p><p class="sb-folienort">${[p.beruf, ...orte].filter(Boolean).map(esc).join(", ")}</p></div></div>`;
  }
  let laeuft = 0;
  function anhalten() { clearInterval(laeuft); laeuft = 0; const b = $("#vorfuehrung [data-folie=lauf]"); if (b) b.textContent = "Selbst laufen lassen"; }
  function zeigeFolie(n) {
    z.folie = Math.min(z.folien.length - 1, Math.max(0, n));
    const v = $("#vorfuehrung");
    $(".sb-buehne", v).innerHTML = folieHtml(z.folien[z.folie]);
    $(".sb-folienzahl", v).textContent = `${z.folie + 1} von ${z.folien.length}`;
    $("[data-folie=zurueck]", v).disabled = !z.folie;
    $("[data-folie=weiter]", v).disabled = z.folie === z.folien.length - 1;
    if (z.folie === z.folien.length - 1) anhalten();
  }
  function starten() {
    if (!z.mitte) { melden("Lege zuerst eine Person an."); return; }
    z.folien = folienBauen();
    const v = document.createElement("dialog");
    v.id = "vorfuehrung";
    v.className = "sb-vorfuehrung";
    v.setAttribute("aria-label", "Vorführung");
    v.innerHTML = '<div class="sb-buehne" aria-live="polite"></div><div class="sb-folienleiste"><button data-folie="zurueck">Zurück</button><button data-folie="weiter">Weiter</button><span class="sb-folienzahl"></span><button data-folie="lauf">Selbst laufen lassen</button><button data-folie="voll">Vollbild</button><button data-folie="ende">Beenden</button></div>';
    k.app.append(v);
    v.addEventListener("click", (e) => {
      const d = e.target.closest("[data-folie]")?.dataset.folie;
      if (!d) { if (e.target.closest(".sb-buehne")) zeigeFolie(z.folie + 1); return; }
      e.stopPropagation();
      if (d === "zurueck") { anhalten(); zeigeFolie(z.folie - 1); } else if (d === "weiter") { anhalten(); zeigeFolie(z.folie + 1); } else if (d === "ende") v.close();
      else if (d === "voll") { if (document.fullscreenElement) document.exitFullscreen(); else v.requestFullscreen?.().catch(() => melden("Vollbild ist hier nicht möglich.")); } else if (laeuft) anhalten(); else { laeuft = setInterval(() => zeigeFolie(z.folie + 1), 9000); e.target.textContent = "Anhalten"; }
    });
    v.addEventListener("keydown", (e) => {
      const n = { ArrowRight: 1, PageDown: 1, " ": 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (!n || (e.key === " " && e.target.closest("button"))) return;
      e.preventDefault();
      anhalten();
      zeigeFolie(z.folie + n);
    });
    v.addEventListener("close", () => { anhalten(); if (document.fullscreenElement) document.exitFullscreen(); v.remove(); });
    v.showModal();
    zeigeFolie(0);
    $("[data-folie=weiter]", v).focus();
  }

  /* ---------- Rahmen ---------- */

  function zeigen() {
    const f = $("#ansicht");
    const oben = $(".sb-liste", f)?.scrollTop || 0;
    const wahl = (id, werte, wert) => `<select id="${id}">${werte.map(([w, t]) => `<option value="${w}"${String(w) === String(wert) ? " selected" : ""}>${t}</option>`).join("")}</select>`;
    const lebend = [...z.baum.personen.keys()].filter((id) => z.baum.moeglicherweiseLebend(id)).length;
    const inhalt = teile[z.erzaehlteil] ? () => (z.mitte ? teile[z.erzaehlteil].html() : "<p>Lege zuerst eine Person an.</p>") : {
      chronik: () => `<div class="sb-kartenleiste"><label class="sb-inline">Zeigen ${wahl("chronikwer", [["ahnen", "Vorfahren der Ausgangsperson"], ["person", "gewählte Person mit engster Familie"], ["alle", "alle Personen"]], z.chronikwer)}</label><label class="sb-inline"><input type="checkbox" id="chronikwelt"${z.chronikwelt ? " checked" : ""}> mit Zeitgeschichte</label></div>${chronik()}`,
      vorfuehren: () => `<p>Zeig deine Vorfahren bei der nächsten Familienfeier: ein Mensch je Bild, groß genug für Fernseher oder Beamer. Der Text kommt aus der Biographie, sonst aus den eingetragenen Daten.</p>
        <div class="sb-kartenleiste"><label class="sb-inline">Wer kommt vor? ${wahl("folienwahl", [["alle", "alle Vorfahren"], ["vater", "nur die Vaterlinie"], ["mutter", "nur die Mutterlinie"]], z.folienwahl)}</label>${z.folienwahl === "alle" ? `<label class="sb-inline">Wie weit? ${wahl("folientiefe", [[2, "bis zu den Großeltern"], [3, "bis zu den Urgroßeltern"], [4, "bis zu den Ururgroßeltern"], [99, "so weit bekannt"]], z.folientiefe)}</label>` : ""}</div>
        <div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt" data-erzaehl="starten">Vorführung starten</button></div><p class="sb-leise">Weiter mit Pfeiltaste, Leertaste oder Klick, zurück mit der linken Pfeiltaste.</p>`,
      webseite: () => `<p>Macht aus deinem Stammbaum eine kleine Webseite in einer einzigen Datei: mit Suche, einer Seite je Person und anklickbaren Verwandten. Du kannst sie verschicken oder auf deine eigene Webseite legen, sie braucht kein Internet.</p>
        <form data-form="webseite" class="sb-rechner"><label class="sb-feld">Titel<input name="titel" value="${esc(z.baum.stammdaten().titel || `Familie ${z.mitte ? k.person(z.mitte).nachname : ""}`)}" autocomplete="off"></label><label class="sb-feld">Begrüßung<textarea name="text">${esc(z.baum.stammdaten().beschreibung || "")}</textarea></label>
        <label class="sb-feld">Wer kommt hinein?<select name="umfang"><option value="alle">Alle Personen</option><option value="ahnen">Nur Vorfahren der Ausgangsperson</option></select></label>
        <label class="sb-haken"><input type="checkbox" name="schutz" checked>${mehrzahl(lebend, "möglicherweise lebende Person", "möglicherweise lebende Personen")} ohne Namen und Daten</label><label class="sb-haken"><input type="checkbox" name="bilder" checked>Porträts aufnehmen</label>
        <p class="sb-leise sb-klein">Willst du die Seite ins Internet stellen, lass den Schutz für Lebende eingeschaltet oder frag sie vorher.</p><div class="sb-knoepfe"><button class="sb-knopf sb-knopf--haupt">Webseite erstellen</button></div></form>`
    }[z.erzaehlteil];
    f.innerHTML = `<div class="sb-liste"><h2>Erzählen</h2><div class="sb-knoepfe" role="group" aria-label="Art">${Object.entries(TEILE).map(([w, t]) => `<button class="sb-wort" data-erzaehlteil="${w}" aria-pressed="${w === z.erzaehlteil}">${t}</button>`).join("")}</div><div class="sb-werkzeuginhalt">${inhalt()}</div></div>`;
    $(".sb-liste", f).scrollTop = oben;
    if (z.mitte) teile[z.erzaehlteil]?.nach();
  }

  return {
    zeigen,
    aufnahme: () => teile.interview.laeuft(),
    /** Andere Person gewählt: nur neu zeichnen, wenn der Bereich davon abhängt. */
    gewaehlt() { if (z.erzaehlteil === "interview" ? !teile.interview.laeuft() : z.erzaehlteil === "chronik" && z.chronikwer === "person") zeigen(); },
    eingabe(f) { return (f.id === "wanderjahr" && teile.wanderung.feld(f)) || (f.id === "inotiz" && teile.interview.feld(f)); },
    klick(d) { if (d.erzaehlteil) { z.erzaehlteil = d.erzaehlteil; zeigen(); $(".sb-liste").scrollTop = 0; } else if (d.erzaehl) starten(); else if (d.wander) { if (teile.wanderung.klick(d) === "neu") zeigen(); } else if (d.posterpdf) teile.poster.klick(d); else if (d.interview) teile.interview.klick(d).catch((fehler) => { console.error(fehler); melden(`Das hat nicht geklappt: ${fehler.message}`); }); else return false; return true; },
    geaendertesFeld(f) { if (z.ansicht === "erzaehlen" && teile[z.erzaehlteil]?.feld(f)) return true; if (!["chronikwer", "chronikwelt", "folienwahl", "folientiefe"].includes(f.id)) return false; z[f.id] = f.type === "checkbox" ? f.checked : f.id === "folientiefe" ? Number(f.value) : f.value; zeigen(); return true; },
    async absenden(form) {
      const w = Object.fromEntries(new FormData(form));
      melden("Die Webseite wird erstellt …");
      await new Promise((ok) => setTimeout(ok, 30));
      const lebende = new Set(w.schutz ? [...z.baum.personen.keys()].filter((id) => z.baum.moeglicherweiseLebend(id)) : []);
      const kopie = await k.kopieren(Boolean(w.schutz));
      try {
        const ids = w.umfang === "ahnen" ? new Set(vorfahrenAbstand(kopie, z.mitte).keys()) : new Set(kopie.personen.keys());
        const html = await webseiteBauen(kopie, { titel: w.titel.trim() || "Unsere Familie", text: w.text.trim(), ids, mitte: z.mitte, bilder: Boolean(w.bilder), lebende });
        k.herunterladen(html, `${w.titel.toLowerCase().replace(/[^\p{L}\d]+/gu, "-").replace(/^-|-$/g, "") || "familie"}.html`, "text/html;charset=utf-8");
        melden(`Webseite mit ${mehrzahl(ids.size, "Person", "Personen")} erstellt, ${k.groesse(new Blob([html]).size)}.`);
      } catch (fehler) { console.error(fehler); melden(`Webseite nicht möglich: ${fehler.message}`); } finally { kopie.schliessen(); }
    }
  };
}
