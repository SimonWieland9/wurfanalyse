# Wurfanalyse Speer und Ball

Eine Seite, die Speer- und Ballwürfe aus einem seitlich gefilmten Video auswertet. Alles läuft im Browser, das Video bleibt auf deinem Gerät.

## Was sie misst

- Abwurfgeschwindigkeit, Abwurfwinkel, Abwurfhöhe, beim Speer auch Speerlage und Anstellwinkel
- Anlauftempo und Tempo der Hüfte bei Stemmkontakt und Abwurf
- Zeit vom hinteren Fuss bis zum Stemmkontakt und vom Stemmkontakt bis zum Abwurf
- Winkel von Knie und Rumpf, dazu Verlaufskurven
- eine geschätzte Weite, die sich an eingetragene, gemessene Weiten anpasst

Die Kamera darf mitschwenken. Wie schief sie gehalten wurde, misst die Seite an senkrechten Kanten wie Masten oder Pfosten.

## Starten

Die Seite braucht einen Webserver, ein Doppelklick auf `index.html` genügt nicht:

```sh
python3 -m http.server 8000
```

Danach <http://localhost:8000> öffnen, ein Video wählen, den Regler kurz vor den Abwurf ziehen und starten.

## Von Hand korrigieren

«Korrigieren» zeigt die Speerpunkte. Mit Mausrad, zwei Fingern oder den Knöpfen lässt sich das Bild bis 24-fach vergrössern, «Zur Spitze» und «Zum Ende» springen direkt hin. Beim Blättern folgt der Ausschnitt dem gewählten Ende.

## Gut filmen

- rechtwinklig zum Anlauf, aus 10 bis 20 m
- 60 Bilder pro Sekunde oder mehr
- ein Mast oder Pfosten im Bild
- iPhone-Videos im HEVC-Format liest nicht jeder Browser, H.264 geht überall

## Genauigkeit

Die Werte sind nicht mit Radar oder Lichtschranke verglichen. Der Massstab kommt beim Speer aus der Speerlänge, beim Ball aus der Körpergrösse. Knie- und Rumpfwinkel stammen aus der Körpererkennung und können um mehrere Grad danebenliegen. Die geschätzte Weite ist ohne eingetragene Weiten nur ein Richtwert. Steht die Kamera stark schräg zum Wurf, zeigt die Seite kein Tempo an.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `core.js` | Rechenkern ohne Abhängigkeiten: Kamerabewegung, Neigung, Speer, Ball, Flugbahn, Kennwerte |
| `ablauf.js` | Ablauf der Analyse, Person finden und verfolgen |
| `film.js` | Bilder der Reihe nach aus MP4 und MOV lesen (WebCodecs), sonst springt die Seite im Video |
| `bild-arbeiter.js`, `rtm/arbeiter.js` | Bildverarbeitung und Körpererkennung auf mehreren Prozessorkernen |
| `app.js` | Oberfläche, Korrektur von Hand, Wurfliste |
| `rtm/` | Körpererkennung RTMPose-m und Laufzeit ONNX Runtime Web |
| `modell/`, `rt/` | Personensuche, Ersatzmodell für den Körper und Laufzeit LiteRT.js |

Gespeicherte Würfe liegen im Speicher des Browsers.

## Rechte

© 2026. Alle Rechte vorbehalten. Nur eingeladene Mitarbeitende dieses Repositorys dürfen den Code verwenden und verändern.

Davon ausgenommen sind die mitgelieferten Modelle und Bibliotheken in `modell/`, `rt/` und `rtm/`. Für sie gelten Apache-2.0 oder MIT, siehe [lizenzen/DRITTE.md](lizenzen/DRITTE.md).
