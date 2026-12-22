/* Stammbaum-Datei mit Passwort: AES-256-GCM, Schlüssel per PBKDF2. Alles über die Web-Crypto-Schnittstelle des Browsers. */
const KOPF = new TextEncoder().encode("STAMMBAUM-TRESOR1");
const RUNDEN = 600000;

async function schluessel(passwort, salz) {
  const roh = await crypto.subtle.importKey("raw", new TextEncoder().encode(passwort.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salz, iterations: RUNDEN, hash: "SHA-256" }, roh, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export const istTresor = (bytes) => KOPF.every((b, i) => bytes[i] === b);

/** Aufbau: Kennung (17 Byte), Salz (16), Startwert (12), verschlüsselte Datei. */
export async function abschliessen(bytes, passwort) {
  const [salz, start] = [crypto.getRandomValues(new Uint8Array(16)), crypto.getRandomValues(new Uint8Array(12))];
  const inhalt = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: start, additionalData: KOPF }, await schluessel(passwort, salz), bytes));
  const aus = new Uint8Array(KOPF.length + 28 + inhalt.length);
  aus.set(KOPF); aus.set(salz, KOPF.length); aus.set(start, KOPF.length + 16); aus.set(inhalt, KOPF.length + 28);
  return aus;
}
export async function aufschliessen(bytes, passwort) {
  const n = KOPF.length;
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(n + 16, n + 28), additionalData: KOPF }, await schluessel(passwort, bytes.slice(n, n + 16)), bytes.slice(n + 28)));
  } catch { throw new Error("Das Passwort passt nicht, oder die Datei ist beschädigt."); }
}
