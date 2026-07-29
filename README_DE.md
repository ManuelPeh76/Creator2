# Creator2

Creator2 ist eine lokale Electron-Anwendung zur Verwaltung, Bearbeitung, Vorschau, Archivierung und zum Export von Webprojekten.

Die App verbindet einen Ace-basierten Code-Editor mit einem JSON-basierten Projektmodell, Importfunktionen für Dateien, Ordner, ZIP-/JSON-Projekte und Websites sowie einer integrierten Preview-Laufzeitumgebung. Ziel ist es, eigene oder importierte Web-Tools lokal editierbar, dauerhaft speicherbar und möglichst offline lauffähig zu machen.

---

## Kurzüberblick

Creator2 verwaltet Webprojekte nicht primär als lose Dateibäume, sondern als strukturierte JSON-Projekte unter:

```txt
projects/*.json
```

Ein Projekt besteht aus Metadaten und einer Liste logischer Dateien:

```js
{
  meta: {
    name: "Projektname",
    saved: true,
    ctime: 0,
    mtime: 0
  },
  files: [
    {
      path: "index.html",
      type: "entry",
      contains: "text",
      content: "<html>...</html>",
      size: 0,
      edit: 0,
      mode: "ace/mode/html"
    }
  ]
}
```

Die JSON-Projektdatei ist dabei die zentrale Quelle der Wahrheit. Preview und Export werden daraus erzeugt.

---

## Hauptfunktionen

- lokale Projektverwaltung
- Ace-basierter Editor für HTML, CSS, JavaScript, JSON und weitere Dateitypen
- Dateiverwaltung innerhalb eines Projekts
- Import von Dateien und Ordnern
- Import vorhandener Creator-/JSON-Projekte
- ZIP-Import und ZIP-Export
- Website-Import über einen lokalen Downloader
- Live-/Auto-Preview in einem separaten Electron-Fenster
- Export als JSON, ZIP oder eigenständige HTML-Datei
- Einstellungen, Sprachdateien und Themes
- Formatieren, Minifizieren und Entfernen von Kommentaren für unterstützte Dateitypen

---

## Architektur

Creator2 besteht im Kern aus folgenden Bereichen:

```txt
app/main.js                Electron Main Process, IPC, Fenster, Dateisystem
app/preload.js             sichere Bridge zwischen Renderer und Main Process
app/index.html             Hauptoberfläche
app/renderer.js            zentrale UI- und Projekt-Orchestrierung
app/app/import.js          Import-Pipeline
app/app/export.js          Export-Pipeline
app/app/preview.html       Preview-Fenster
app/app/preview-engine.js  virtuelle Preview-Laufzeit
app/app/export-engine.js   Runtime für exportierte Single-HTML-Dateien
projects/                  lokale Creator2-Projekte
backup/                    Sicherungen
out/                       Exportausgaben
```

Die Preview-Laufzeit ist ein wichtiger Bestandteil des Projekts. Importierte Webprojekte laufen nicht einfach direkt als normale Dateien, sondern in einer virtuellen Runtime mit einem In-Memory-Asset-Index. Dadurch können Ressourcen, Requests, iframes, Skripte, Styles und weitere Browsermechanismen innerhalb der App abgefangen und auf die gespeicherten Projektdateien umgeleitet werden.

---

## Installation

### Voraussetzungen

- Node.js
- npm
- Windows als aktuelles Build-Ziel

### Abhängigkeiten installieren

Nach dem Klonen des Repositorys zuerst die npm-Abhängigkeiten installieren:

```bash
npm install
```

### Entwicklungsmodus starten

Für die lokale Entwicklung kann Creator2 mit Electron/Electronmon gestartet werden:

```bash
npm run dev
```

Dieser Befehl nutzt das Skript:

```json
"dev": "electronmon ."
```

Alternativ existiert auch:

```bash
npm start
```

Das startet Electron mit gesetztem Development-Environment und Trace-Warnings.

### Anwendung bauen

Ein Windows-Build wird mit folgendem Befehl erzeugt:

```bash
npm run build
```

Das Skript verwendet `electron-packager` und schreibt die gebaute Anwendung nach:

```txt
dist/creator-win32-x64
```

### Installer erstellen

Nach einem erfolgreichen Build kann ein Windows-Installer erzeugt werden:

```bash
npm run setup
```

Das Skript verwendet `electron-installer-windows` und erwartet den vorherigen Build unter:

```txt
dist/creator-win32-x64/
```

Der Installer wird nach:

```txt
dist/installers/
```

geschrieben.

> Hinweis: Falls versehentlich `npn run setup` eingegeben wurde: korrekt ist `npm run setup`.

---

## Nützliche npm-Skripte

```bash
npm run dev
```

Startet Creator2 im Entwicklungsmodus mit `electronmon`.

```bash
npm run build
```

Erzeugt einen Windows-Build unter `dist/creator-win32-x64`.

```bash
npm run setup
```

Erzeugt aus dem Build einen Windows-Installer.

```bash
npm run convert
```

Konvertiert Legacy-Projekte aus `legacy-projects` nach `projects`.

```bash
npm run alter
```

Führt das Skript `scripts/alter-projects.js` aus.

---

## Projektmodell

Creator2 speichert Projekte als JSON-Dateien. Jede Projektdatei enthält:

- Metadaten wie Name, Speicherstatus und Zeitstempel
- eine Liste logischer Dateien
- Pfade, Dateitypen und Inhaltsformate
- Editor-Modusinformationen

Unterstützte Inhaltsformen sind unter anderem:

```txt
text
object
datauri
bytearray
```

Unterstützte Dateitypen umfassen unter anderem:

```txt
entry
site
script
module
stylesheet
json
shader
image
font
application
video
audio
folder
other
```

---

## Import und Export

Creator2 kann externe Inhalte in das Projektmodell übernehmen, darunter:

- einzelne Dateien
- komplette Ordner
- ZIP-Dateien
- bestehende JSON-Projekte
- Websites

Beim Export können Projekte wieder ausgegeben werden als:

- JSON-Projektdatei
- ZIP-Archiv
- eigenständige HTML-Datei

Der HTML-Export enthält ebenfalls eine Runtime-Schicht, damit Projekte möglichst ähnlich zur internen Preview funktionieren und nicht zurück in einen realen Dateibaum konvertiert werden müssen.

---

## Preview Runtime

Die Preview Runtime ist dafür zuständig, gespeicherte Projektdateien im Browserkontext ausführbar zu machen. Sie verwaltet unter anderem:

- Asset-Auflösung
- interne Ressourcenpfade
- Skript- und Modulverarbeitung
- Fetch-/XHR-Umleitungen
- Medien- und Bildressourcen
- iframes und `srcdoc`
- Worker
- dynamische DOM-Änderungen

Dadurch können auch importierte Web-Tools innerhalb von Creator2 weiterverwendet werden, selbst wenn sie ursprünglich nicht für diese Umgebung gebaut wurden.

---

## Entwicklungsstand

Creator2 ist eine aktive Weiterentwicklung des ursprünglichen Creator-Konzepts. Ein Schwerpunkt liegt aktuell auf:

- weiterer Entflechtung der Renderer-Logik
- Stabilisierung der Preview-/Export-Runtime
- besserer Modularisierung
- robusterem Import und Export
- Regressionstests mit realen Beispielprojekten

---

## Lizenz

MIT License
