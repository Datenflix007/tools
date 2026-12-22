# Dateiformat des Stammbaums

Ein Stammbaum ist eine einzelne SQLite-3-Datei (`.sqlite`). Sie lässt sich auch mit
[DB Browser for SQLite](https://sqlitebrowser.org/), Python (`sqlite3`) oder R auswerten.

- `PRAGMA application_id` = `0x53544d42` („STMB“)
- `PRAGMA user_version` = Schemaversion, derzeit `5`. Dateien der Versionen 1 bis 4 stellt die Seite beim Öffnen um.

| Tabelle | Inhalt |
| --- | --- |
| `person` | Namen, Geschlecht (`m`, `w`, `d`, leer), Datum und Ort von Geburt, Taufe, Tod, Begräbnis, Beruf, Notiz |
| `elternschaft` | `kind_id`, `elternteil_id`, `art` (`leiblich`, `adoptiert`, `Pflegekind`) |
| `partnerschaft` | `person_a`, `person_b`, `art` (`Ehe`, `Partnerschaft`, `Verlobung`), Datum, Ort, `ende_datum`, `ende_art` (`geschieden`, `getrennt`, `annulliert`, `verwitwet`, leer). Mehrere Einträge je Person sind möglich. |
| `quelle` | Beleg zu einer Person: worauf er sich bezieht, Titel, Fundstelle, URL, Wortlaut |
| `frage` | offene Forschungsfragen je Person, `erledigt` = 0 oder 1, `hinweis` zum Suchort, `ergebnis` |
| `medium` | Bilder und Dokumente: `daten` enthält die vollständige Datei, `vorschau` ein kleines JPEG, `quelle_id` die zugehörige Quelle |
| `medium_person` | wer zu einem Medium gehört; `portraet` = 1 für das Bild im Stammbaum |
| `artikel` | Biographien (mit `person_id`) und freie Artikel: `art`, `titel`, `text`, `verfasser`, `datum`, `schlagworte`, `stand` |
| `ereignis` | Stationen und Anlässe: `art`, `datum`, `ort`, `beschreibung`, `quelle_id` |
| `ereignis_person` | wer beteiligt war und in welcher `rolle` (`Hauptperson`, `Pate`, `Trauzeugin`, …) |
| `aussage` | was eine Quelle zu einem Feld der Person behauptet: `feld` (Spalte in `person`), `wert`, `quelle_id`, `gewicht` (0 bis 3), `begruendung` |
| `metadatum` | freie Angaben als Paar `feld` und `wert`; `objekt` (`person`, `medium`, `quelle`, `artikel`) und `objekt_id` sagen, wozu |
| `ort` | Zusatzangaben zu Ortsnamen: `name` (wie in den Datensätzen), `breite` und `laenge` in Dezimalgrad, `frueher`, `notiz`. Fehlt ein Ort hier, nutzt die Karte eine ungefähre Lage aus `nachschlagen.js`. |
| `protokoll` | Forschungsprotokoll: `person_id`, `datum`, `archiv`, `bestand`, `gesucht`, `ergebnis` (`offen`, `gefunden`, `teilweise`, `nichts`), `notiz` |
| `info` | Einstellungen: `mittelpunkt` = ID der Ausgangsperson, `stammdaten` (JSON mit Titel, Bearbeitung, Beschreibung, Rechten), `darstellung`, `aussehen` (JSON), `abfragen` (JSON, gespeicherte Abfragen), `lesezeichen` (JSON, Personen-IDs), `anordnung:<Darstellung>:<ID>` = von Hand verschobene Knoten (JSON, Versatz in Pixeln) |

`nachname` ist der Geburtsname, der Ehename steht in `ehename`. Datumsangaben sind freier Text
(`12.03.1784`, `um 1780`, `vor 1802`, `zwischen 1810 und 1815`, `12.03.1690 (julianisch)`).
Beim GEDCOM-Export werden sie in die Schreibweise von GEDCOM 5.5.1 übersetzt; was sich nicht
übersetzen lässt, wird als Freitext in Klammern übernommen. Bilder und Dokumente sind im
GEDCOM-Export nicht enthalten.

## Texte

Artikel sind einfaches Markdown (Überschriften mit `##`, `**fett**`, `*kursiv*`, Listen, Zitate mit `>`, Links).
Dazu kommen Verweise auf Einträge derselben Datei: `[[Person 12|Otto]]`, `[[Bild 3|Unterschrift]]`,
`[[Quelle 4]]` (Fußnote) und `[[Artikel 2|Titel]]`.

## Abfragen

Beispiel: alle Kinder mit ihren Eltern

```sql
SELECT k.vorname, k.nachname, e.vorname AS elternteil
FROM elternschaft
JOIN person k ON k.id = kind_id
JOIN person e ON e.id = elternteil_id;
```

Unter „Abfragen“ und „SQL verwenden“ lassen sich solche Abfragen direkt auf der Seite ausführen, nur lesend.

Der Verlauf für „Rückgängig“ liegt nur im Arbeitsspeicher und steht nicht in der Datei.

## Aufnahmen aus Interviews

Eine Aufnahme ist ein gewöhnliches Medium mit Ton (`audio/webm`, `audio/mp4` oder `audio/ogg`). Zeitmarken stehen als Metadaten
am Medium: Feld `Zeitmarke 12:34` (bei langen Aufnahmen `Zeitmarke 1:02:34`), der Wert ist die Frage oder Notiz dazu. Das
Feld `Dauer` nennt die Länge.

## Kopie mit Passwort (`.stammbaum`)

Eine verschlüsselte Kopie derselben SQLite-Datei. Sie lässt sich auch ohne diese Seite entschlüsseln, wenn man das Passwort kennt:

| Bytes | Inhalt |
| --- | --- |
| 0 bis 16 | Kennung `STAMMBAUM-TRESOR1` |
| 17 bis 32 | Salz |
| 33 bis 44 | Startwert (IV) |
| ab 45 | Datei, AES-256-GCM, Prüfsumme (16 Byte) am Ende |

Schlüssel: PBKDF2 mit SHA-256 und 600 000 Runden aus dem Passwort (UTF-8, NFC) und dem Salz. Die Kennung ist als
zusätzliche Angabe (AAD) mit gesichert. Ohne Passwort ist die Kopie verloren.

## Ohne Internet

`sw.js` hält das Programm im Browser bereit. Neue `.js`-Dateien müssen dort in `DATEIEN` eingetragen werden, sonst fehlen
sie ohne Verbindung, bis sie einmal online geladen wurden. Stammbaum-Dateien gehen nie durch `sw.js`.

## Bibliothek

`vendor/` enthält [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (MIT-Lizenz, siehe
`vendor/sql.js-LICENSE.txt`).
Für den PDF-Export kommen erst bei Bedarf hinzu: [pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 und
[@pdf-lib/fontkit](https://github.com/Hopding/fontkit) 1.1.1 (beide MIT-Lizenz) sowie die Schrift DejaVu Sans Condensed 2.37
(siehe `vendor/DejaVu-LICENSE.txt`).
`schriften/` enthält Alegreya und Alegreya Sans von Juan Pablo del Peral (SIL Open Font License, siehe Lizenzdateien dort).
`Alegreya-Bold.ttf` und `AlegreyaSans-Regular.ttf` sind dieselben Schriften, für das Wandposter ins TTF-Format umgewandelt.
