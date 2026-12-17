# Regatta-Countdown

Web-App auf GitHub Pages: https://henningd1.github.io/Regatta-Countdown-/

## Versionierung (bei jeder Änderung an der App)
1. Versionsnummer um eins erhöhen (V05, V06, …) und Datum setzen: `VERSION` und `STAND` in `index.html`
2. Dieselbe Nummer in `version.json` eintragen, sonst erscheint der Hinweis auf die neue Version nicht
3. Eintrag oben in `CHANGELOG.md`, in einfachen Worten
4. Commit-Text beginnt mit der Nummer, danach Git-Tag mit derselben Nummer setzen und mit hochladen

Gespeicherte Daten (localStorage, Schlüssel `regatta:…`) und alte Sicherungen müssen mit neuen Versionen lesbar bleiben.
