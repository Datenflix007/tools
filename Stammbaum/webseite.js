/* Baut aus dem Stammbaum eine eigenständige Webseite in einer Datei: Suche, Personenseiten, Ahnentafel. */
import { entwurf, textZuHtml } from "./artikel.js";
import { vorfahrenAbstand } from "./fragen.js";
import { lebenslauf } from "./klug.js";
import { esc, langname, vollname } from "./text.js";

const alsUrl = (bytes) => new Promise((ok) => { const l = new FileReader(); l.onload = () => ok(l.result); l.readAsDataURL(new Blob([bytes], { type: "image/jpeg" })); });

/** Läuft in der fertigen Datei; bewusst ohne Abhängigkeiten. */
function seite() {
  const D = JSON.parse(document.getElementById("daten").textContent);
  const P = new Map(D.personen.map((p) => [p.id, p]));
  const $ = (s) => document.querySelector(s);
  const e = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const link = (id) => (P.has(id) ? `<a href="#p${id}">${e(P.get(id).name)}</a>` : "Unbekannt");
  const jahre = (p) => (p.jahre ? ` <small>${e(p.jahre)}</small>` : "");
  const kasten = (id, tiefe) => {
    const p = P.get(id);
    const [v, m] = p ? p.plaetze : [null, null];
    return `<li>${p ? `<a href="#p${id}"><b>${e(p.name)}</b><small>${e(p.jahre)}</small></a>` : "<span>unbekannt</span>"}${tiefe && p && (v || m) ? `<ul>${kasten(v, tiefe - 1)}${kasten(m, tiefe - 1)}</ul>` : ""}</li>`;
  };
  function person(p) {
    const zeile = (n, w) => (w ? `<div><dt>${n}</dt><dd>${w}</dd></div>` : "");
    document.title = `${p.name} · ${D.titel}`;
    $("main").innerHTML = `<article><h1>${e(p.name)}</h1><div class="kasten">${p.bild ? `<img src="${p.bild}" alt="Porträt von ${e(p.name)}">` : ""}<dl>${p.daten.map(([n, w]) => zeile(e(n), e(w))).join("")}${zeile("Eltern", p.eltern.map(link).join("<br>"))}${zeile("Geschwister", p.geschwister.map(link).join("<br>"))}${p.familien.map((f) => zeile(e(f.art), `${f.mit ? link(f.mit) : "Unbekannt"}${f.wann ? `<br><small>${e(f.wann)}</small>` : ""}`) + zeile(f.kinder.length === 1 ? "Kind" : "Kinder", f.kinder.map((k) => link(k) + jahre(P.get(k) || {})).join("<br>"))).join("")}</dl></div>
      <div class="text">${p.text}</div>${p.plaetze.some(Boolean) ? `<h2>Ahnentafel</h2><div class="tafel"><ul>${kasten(p.id, 3)}</ul></div>` : ""}${p.lauf.length > 2 ? `<h2>Lebenslauf</h2><ol class="lauf">${p.lauf.map(([d, t, o]) => `<li><b>${e(d || "?")}</b><span>${e(t)}${o ? `<small> ${e(o)}</small>` : ""}</span></li>`).join("")}</ol>` : ""}${p.quellen.length ? `<h2>Quellen</h2><ol>${p.quellen.map((q) => `<li>${e(q)}</li>`).join("")}</ol>` : ""}</article>`;
  }
  function start() {
    document.title = D.titel;
    const gruppen = new Map();
    const offen = D.personen.filter((p) => !p.lebt), rest = D.personen.length - offen.length;
    for (const p of offen) { const b = (p.nachname[0] || "?").toUpperCase(); gruppen.set(b, [...(gruppen.get(b) || []), p]); }
    const sortiert = [...gruppen].sort((a, b) => a[0].localeCompare(b[0], "de"));
    $("main").innerHTML = `<div class="start"><h1>${e(D.titel)}</h1>${D.text ? D.text.split(/\n+/).map((t) => `<p>${e(t)}</p>`).join("") : ""}${P.has(D.mitte) ? `<p><a class="knopf" href="#p${D.mitte}">Bei ${e(P.get(D.mitte).name)} beginnen</a></p>` : ""}<h2>${offen.length === 1 ? "1 Person" : `${offen.length} Personen`}</h2>${rest ? `<p><small>${rest === 1 ? "Eine lebende Person ist" : `${rest} lebende Personen sind`} zum Schutz nur ohne Namen in den Familien vermerkt.</small></p>` : ""}${sortiert.map(([b, l]) => `<details${offen.length < 60 ? " open" : ""}><summary>${e(b)} <small>${l.length}</small></summary><ul>${l.map((p) => `<li><a href="#p${p.id}">${e(p.nachname)}${p.vorname ? `, ${e(p.vorname)}` : ""}</a>${jahre(p)}</li>`).join("")}</ul></details>`).join("")}</div>`;
  }
  function zeigen() { const id = Number(location.hash.slice(2)); if (P.has(id)) person(P.get(id)); else start(); scrollTo(0, 0); $("#treffer").hidden = true; }
  $("#suche").addEventListener("input", (ev) => {
    const w = ev.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    const l = w.length ? D.personen.filter((p) => { if (p.lebt) return false; const t = `${p.name} ${p.vorname} ${p.nachname} ${p.jahre} ${p.daten.map((d) => d[1]).join(" ")}`.toLowerCase(); return w.every((x) => t.includes(x)); }).slice(0, 20) : [];
    $("#treffer").hidden = !w.length;
    $("#treffer").innerHTML = l.map((p) => `<a href="#p${p.id}">${e(p.name)}${jahre(p)}</a>`).join("") || "<p>Nichts gefunden.</p>";
  });
  $("#suche").addEventListener("keydown", (ev) => { const a = $("#treffer a"); if (ev.key === "Enter" && a) { location.hash = a.getAttribute("href"); ev.target.value = ""; zeigen(); } });
  addEventListener("hashchange", () => { $("#suche").value = ""; zeigen(); });
  zeigen();
}

const STIL = `:root{color-scheme:light dark;--bg:#edf1ee;--f:#fbfcfb;--t:#17272b;--l:#52666b;--r:#bccac7;--a:#0f6472;--s:#a5402d;--k:#0e3b44}@media(prefers-color-scheme:dark){:root{--bg:#0f1a1d;--f:#162529;--t:#e4eceb;--l:#9bb0b2;--r:#38535a;--a:#74c7d1;--s:#eb927b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:17px/1.55 Georgia,"Times New Roman",serif}a{color:var(--a)}small{color:var(--l);font-size:.86em}h1{margin:0 0 14px;font-size:clamp(1.8rem,5vw,2.6rem);font-weight:500;line-height:1.12}h2{margin:34px 0 8px;font-size:1.35rem;font-weight:500}
header{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:10px 24px;align-items:center;padding:10px 20px;background:var(--k)}header>a{color:#fff;text-decoration:none;font-size:1.1rem}.suche{position:relative;flex:1 1 220px;max-width:420px;margin-left:auto}input{width:100%;min-height:40px;padding:6px 12px;border:0;border-radius:6px;background:#fff;color:#17272b;font:16px system-ui,sans-serif}
#treffer{position:absolute;left:0;right:0;top:44px;max-height:60vh;overflow:auto;border:1px solid var(--r);background:var(--f)}#treffer a,#treffer p{display:block;margin:0;padding:8px 12px;text-decoration:none}#treffer a:hover{background:var(--bg)}
main{max-width:940px;margin:0 auto;padding:34px 20px 80px}.start{max-width:680px}.knopf{display:inline-block;padding:10px 18px;border-radius:6px;background:var(--a);color:var(--f);text-decoration:none}details{border-top:1px solid var(--r);padding:8px 0}summary{cursor:pointer;font-size:1.15rem}ul{margin:6px 0;padding-left:20px}
.kasten{float:right;width:min(330px,100%);margin:0 0 18px 28px;border:1px solid var(--r);background:var(--f);font-size:.92em;line-height:1.4}.kasten img{display:block;width:100%;max-height:360px;object-fit:contain}dl{margin:0}dl div{display:grid;grid-template-columns:6.4rem 1fr;gap:10px;padding:7px 12px}dl div+div{border-top:1px solid var(--r)}dt{font-weight:700}dd{margin:0}
.lauf{padding:0;list-style:none}.lauf li{display:grid;grid-template-columns:7rem 1fr;gap:14px;padding:5px 0}.lauf b{font-weight:400;color:var(--l)}.tafel{clear:both;overflow-x:auto;padding-bottom:10px}.tafel ul{display:flex;flex-direction:column;justify-content:space-around;margin:0;padding:0;list-style:none;gap:8px}.tafel li{display:flex;align-items:center;gap:22px;position:relative}.tafel li>ul{border-left:2px solid var(--s);padding-left:14px}.tafel a,.tafel span{flex:none;width:190px;padding:7px 11px;border:1px solid var(--r);border-radius:4px;background:var(--f);text-decoration:none;color:var(--t);font-size:.86em;line-height:1.3}.tafel b,.tafel small{display:block}.tafel span{color:var(--l);border-style:dashed}
footer{padding:20px;text-align:center;color:var(--l);font-size:.86em}:focus-visible{outline:2px solid var(--a);outline-offset:2px}@media(max-width:640px){.kasten{float:none;margin:0 0 18px}}@media print{header{display:none}}`;

/** Nächster Vorfahre, der gezeigt werden darf: Bei einer geschützten Person soll niemand anfangen. */
function ersterVorfahre(baum, id, lebende) {
  for (const x of vorfahrenAbstand(baum, id).keys()) if (!lebende.has(x)) return x;
  return null;
}

export async function webseiteBauen(baum, { titel, text, ids, mitte, bilder, lebende = new Set() }) {
  const personen = [];
  for (const id of ids) {
    const p = baum.personen.get(id);
    if (!p) continue;
    const da = (l) => l.filter((x) => ids.has(x));
    const datumOrt = (f) => [p[`${f}_datum`], p[`${f}_ort`]].filter(Boolean).join(", ");
    const bio = [...baum.artikel.values()].find((a) => a.person_id === id && a.text.trim());
    const portraet = bilder && baum.portraetVon.get(id);
    const bytes = portraet && baum.mediumBytes(portraet, "vorschau");
    const jahre = [baum.geburtsjahr(id) && `* ${baum.geburtsjahr(id)}`, baum.todesjahr(id) && `† ${baum.todesjahr(id)}`].filter(Boolean).join(" ").replace(/ (?=\d)/g, "\u00a0");
    // Verweise auf Personen werden zu Links, sofern die Person auf der Webseite vorkommt.
    const html = textZuHtml(baum, bio ? bio.text : entwurf(baum, id).split("\n\nWeitere Stationen:")[0], { klickbar: false }).replace(/<span class="sb-verweis" data-verweis="(\d+)">([^<]*)<\/span>/g, (_, nr, name) => (ids.has(Number(nr)) ? `<a href="#p${nr}">${name}</a>` : name)).replace(/<sup[^>]*>\d+<\/sup>/g, "");
    personen.push({
      id, lebt: lebende.has(id), name: langname(p), vorname: p.vorname, nachname: p.nachname || p.ehename || "", jahre, bild: bytes ? await alsUrl(bytes) : "",
      daten: [["Geboren", datumOrt("geburt")], ["Getauft", datumOrt("taufe")], ["Gestorben", datumOrt("tod")], ["Begraben", datumOrt("begraebnis")], ["Beruf", p.beruf], ...baum.metadaten("person", id).map((m) => [m.feld, m.wert])].filter(([, w]) => w),
      eltern: da((baum.elternVon.get(id) || []).map((e) => e.id)), geschwister: da(baum.geschwister(id)), plaetze: baum.elternplaetze(id).map((x) => (ids.has(x) ? x : null)),
      familien: baum.familien(id).filter((f) => f.partner || f.kinder.length).map((f) => ({ art: f.ehe ? (f.ehe.art === "Ehe" ? "Verheiratet" : f.ehe.art) : "Kinder mit", mit: ids.has(f.partner) ? f.partner : null, wann: f.ehe ? [f.ehe.datum, f.ehe.ende_art && f.ehe.ende_art !== "verwitwet" ? `${f.ehe.ende_art} ${f.ehe.ende_datum}`.trim() : ""].filter(Boolean).join(", ") : "", kinder: da(f.kinder.map((k) => k.id)) })).filter((f) => f.mit || f.kinder.length),
      text: html, lauf: lebenslauf(baum, id, (x) => vollname(baum.personen.get(x))).map((l) => [l.datum, l.text, l.ort]),
      quellen: [...baum.quellen.values()].filter((q) => q.person_id === id).map((q) => [q.titel || "Quelle ohne Titel", q.fundstelle].filter(Boolean).join(", "))
    });
  }
  personen.sort((a, b) => a.nachname.localeCompare(b.nachname, "de") || a.vorname.localeCompare(b.vorname, "de"));
  const daten = JSON.stringify({ titel, text, mitte: lebende.has(mitte) ? ersterVorfahre(baum, mitte, lebende) : mitte, personen }).replace(/</g, "\\u003c");
  const m = baum.stammdaten();
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><meta name="robots" content="noindex"><title>${esc(titel)}</title><style>${STIL}</style></head>
<body><header><a href="#">${esc(titel)}</a><div class="suche"><input id="suche" type="search" placeholder="Name, Ort oder Jahr" aria-label="Personen suchen" autocomplete="off"><div id="treffer" hidden></div></div></header><main></main><footer>${esc([m.bearbeitung && `Zusammengestellt von ${m.bearbeitung}`, `Stand ${new Date().toLocaleDateString("de-DE")}`, m.rechte].filter(Boolean).join(", "))}</footer>
<script type="application/json" id="daten">${daten}</script><script>(${seite.toString()})();</script></body></html>`;
}
