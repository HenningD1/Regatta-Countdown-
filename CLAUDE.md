# Regatta-Countdown

Web-App auf GitHub Pages: https://henningd1.github.io/Regatta-Countdown-/

## Versionierung (bei jeder Änderung an der App)
1. Versionsnummer um eins erhöhen (V05, V06, …) und Datum setzen: `VERSION` und `STAND` in `index.html`
2. Dieselbe Nummer in `version.json` eintragen, sonst erscheint der Hinweis auf die neue Version nicht
3. Eintrag oben in `CHANGELOG.md`, in einfachen Worten
4. Commit-Text beginnt mit der Nummer, z. B. „V06: …“. Darüber findet man jede alte Version wieder (Git-Tags sind optional, aus Claude heraus lassen sie sich nicht hochladen)

Gespeicherte Daten (localStorage, Schlüssel `regatta:…`) und alte Sicherungen müssen mit neuen Versionen lesbar bleiben.

## Dateien
- `index.html`: die ganze App
- `einlesen.js`: liest Bootslisten (Excel, CSV, PDF, Foto) und Briefpapier (PDF, Bild), wird erst bei Bedarf geladen
- `ansagen-3.mp3`: alle gesprochenen Ansagen hintereinander, am Anfang ein Messton. Beginn und Länge jeder Ansage stehen in `index.html` (`CLIP`). Neue Aufnahmen bekommen eine neue Nummer im Dateinamen, auch in `sw.js` und `ANSF`, weil die Handys die Datei dauerhaft behalten. Fehlt eine Aufnahme, spricht die Stimme des Handys
- `lib/`: pdf.js von Mozilla (Apache 2.0). Die Texterkennung für Fotos (Tesseract.js 5.1.1) kommt bei Bedarf von cdn.jsdelivr.net
- `LIZENZEN.md`: Herkunft der Stimme und fremder Programmteile. Die Stimme darf nur nicht-kommerziell genutzt werden, der Hinweis unten in der App muss stehen bleiben
- `sw.js`: hält die Seite für den Start ohne Netz bereit

## Sicherheit
- Die Content-Security-Policy in `index.html` enthält die Prüfsummen der drei eingebetteten Skripte (das kleine im Kopf setzt Hell oder Dunkel vor dem ersten Zeichnen). Nach jeder Änderung an einem Skript neu berechnen (sha256 des Inhalts zwischen den script-Tags), sonst startet die Seite nicht
- Neue Server oder Programme von außen müssen dort eingetragen werden
- Text von außen nur mit `textContent` oder `esc()` anzeigen
- Nachrichten sind mit AES-GCM verschlüsselt. Kanalname und Schlüssel entstehen aus dem Teil des Links hinter dem #. Dieser Teil darf nie an einen Server gehen
- Abgleich zwischen Handys der Leitung: eigener Kanal und Schlüssel, abgeleitet aus dem geheimen Teil des Leitungs-Links. Boote dürfen davon nichts lesen können
- Steuermann und Crew werden nie übertragen (`n|`-Einträge nur lokal), Ergebnisse nie an die Boote
- Das Briefpapier liegt nur auf dem Gerät (IndexedDB `regatta`, Eintrag `bogen`) und in der Sicherung. Es wird nie übertragen
- Änderungen an Läufen und Booten immer über `saveRuns()` oder `saveBoats()` speichern, sonst kommen sie auf den anderen Handys nicht an. „Rückgängig“ immer über `undoable()`
- Andere Regatten der Liste werden nur mit ihrem eigenen Code und Schlüssel gelesen (`W`, `peek()`) und erst nach geprüfter Unterschrift (`proof()`) gespeichert

- Kurzer Code (acht Zeichen): folgt rechnerisch aus dem Regatta-Code (`shortOf`). Eine Antwort zählt nur, wenn sich daraus wieder derselbe kurze Code ergibt. Salz und Rundenzahl nie ändern, sonst gelten alte Codes nicht mehr

## Gestaltung
- Abstände zum Displayrand nur über die Variablen `--st`, `--sb`, `--sl`, `--sr` (Uhrzeit-Leiste, Home-Balken, Kamera quer)
- `icon.png` ist das Symbol der Segler, `icon-leitung.png` das der Regattaleitung
- Hell und Dunkel: Werte für Dunkel stehen zweimal, unter `prefers-color-scheme` mit `:root:not(.light)` und unter `:root.dark`. Immer beide ändern
- Rückfragen immer über `frage()`, nie `confirm()`. Rot (`rot`) nur für Tasten, die etwas löschen, die Möglichkeit ohne Änderung steht unten als Text (`nur`)

## Regatten, Läufe, Papierkorb
- Welche Läufe zusammengehören, rechnet `gruppen()`: gleicher Name, höchstens drei Tage Abstand, egal unter welchem Code. Serien stehen in `regatta:serien` und werden als `g|`-Einträge mit den anderen Leitungs-Handys abgeglichen
- Wertungen immer über `series(g)` und `mit(g, …)`, damit Boote und Regeln der richtigen Regatta gelten
- Beginnt eine neue Regatta, kürzt `schnitt()` den Laufplan. Protokoll und Regeln der alten liegen danach unter `regatta:<Code>:alt`
- Löschen legt einen Eintrag in `regatta:korb` an. Die Daten bleiben unter ihren Schlüsseln, bis sie nach 30 Tagen oder von Hand endgültig gelöscht werden. Von den Servern verschwinden sie sofort (`wipes()`), ohne Netz wird es nachgeholt
- `data-t` mit zwei Angaben: erst der Bereich bei der Leitung, dann der bei den Seglern
