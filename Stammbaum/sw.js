/*
 * Macht die Ahnenforschung ohne Internet nutzbar, etwa im Archiv. Mit Verbindung kommt immer die neueste
 * Fassung aus dem Netz, ohne Verbindung die zuletzt geladene. Stammbaum-Dateien laufen hier nie durch.
 */
const LAGER = "ahnenforschung-1";
const DATEIEN = ["./", "abgleich.js", "app.css", "app.js", "artikel.js", "assistent.js", "auswertung.js", "beispiel-gross.js", "beispiel.js", "berichte.js", "darstellung.js", "daten.js", "entziffern.js", "erzaehlen.js", "export.js", "fest.js", "fassungen.js", "fragen.js", "gedcom.js", "interview.js", "kalender.js", "klug.js", "lesen.js", "lesepult.js", "nachschlagen.js", "poster.js", "quiz.js", "text.js", "tresor.js", "urkunde.js", "vergleich.js", "verstand.js", "wanderung.js", "webseite.js", "werkstatt.js", "zusammen.js", "manifest.webmanifest", "vendor/sql-wasm.js", "vendor/sql-wasm.wasm", "schriften/Alegreya-Bold.ttf", "schriften/AlegreyaSans-Regular.ttf", "vendor/pdf-lib.min.js", "vendor/fontkit.umd.min.js", "schriften/alegreya-latin-500-normal.woff2", "schriften/alegreya-latin-700-normal.woff2", "schriften/alegreya-latin-ext-500-normal.woff2", "schriften/alegreya-latin-ext-700-normal.woff2", "schriften/alegreya-sans-latin-400-italic.woff2", "schriften/alegreya-sans-latin-400-normal.woff2", "schriften/alegreya-sans-latin-500-normal.woff2", "schriften/alegreya-sans-latin-700-normal.woff2", "schriften/alegreya-sans-latin-ext-400-italic.woff2", "schriften/alegreya-sans-latin-ext-400-normal.woff2", "schriften/alegreya-sans-latin-ext-500-normal.woff2", "schriften/alegreya-sans-latin-ext-700-normal.woff2", "bilder/symbol-192.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(LAGER).then((l) => l.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((n) => Promise.all(n.filter((x) => x.startsWith("ahnenforschung-") && x !== LAGER).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const lager = await caches.open(LAGER);
    const adresse = request.url.split(/[?#]/)[0];
    try {
      const antwort = await fetch(request, { cache: "no-cache" });
      if (antwort.ok) e.waitUntil(lager.put(adresse, antwort.clone()));
      return antwort;
    } catch (fehler) {
      const da = await lager.match(adresse) || (request.mode === "navigate" ? await lager.match("./") : null);
      if (da) return da;
      throw fehler;
    }
  })());
});
