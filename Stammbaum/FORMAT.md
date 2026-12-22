# Dateiformat des Stammbaums

Ein Stammbaum ist eine einzelne SQLite-3-Datei (`.sqlite`). Sie lässt sich auch mit
[DB Browser for SQLite](https://sqlitebrowser.org/), Python (`sqlite3`) oder R auswerten.

- `PRAGMA application_id` = `0x53544d42` („STMB“)
- `PRAGMA user_version` = Schemaversion, derzeit `3`. Dateien der Versionen 1 und 2 stellt die Seite beim Öffnen um.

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
| `metadatum` | freie Angaben als Paar `feld` und `wert`; `objekt` (`person`, `medium`, `quelle`, `artikel`) und `objekt_id` sagen, wozu |
| `info` | Einstellungen: `mittelpunkt` = ID der Ausgangsperson, `stammdaten` (JSON mit Titel, Bearbeitung, Beschreibung, Rechten), `darstellung`, `aussehen` (JSON), `anordnung:<Darstellung>:<ID>` = von Hand verschobene Knoten (JSON, Versatz in Pixeln) |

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

## Bibliothek

`vendor/` enthält [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (MIT-Lizenz, siehe
`vendor/sql.js-LICENSE.txt`).
Für den PDF-Export kommen erst bei Bedarf hinzu: [pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 und
[@pdf-lib/fontkit](https://github.com/Hopding/fontkit) 1.1.1 (beide MIT-Lizenz) sowie die Schrift DejaVu Sans Condensed 2.37
(siehe `vendor/DejaVu-LICENSE.txt`).
