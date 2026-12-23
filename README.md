# Fehnwerft – Werft-Tycoon 3D

Ein Browserspiel auf Deutsch: Du leitest eine Werft an der Ems in Papenburg und arbeitest dich
vom kleinen Hafenschlepper über Tiertransporter, Fähre und Gastanker bis zum Kreuzfahrtschiff hoch.
Termin, Budget und Qualität ziehen dabei ständig in verschiedene Richtungen.

**▶ Direkt spielen:** https://niwre88.github.io/Werft-Tycoon-3D/

Die 3D-Fassung von [Werft-Tycoon](https://github.com/Niwre88/Werft-Tycoon). Die 2D-Fassung dort wird nicht mehr weiterentwickelt.

## Worum es geht
- Schiffe entstehen im Blockbau: Platten schneiden, Sektionen, Blöcke, Montage in der überdachten Dockhalle.
- Wer mag, setzt sich selbst an den Brückenkran und stellt Rumpfblöcke möglichst ohne Spalt ins Dock.
- Ausdocken, Ausrüstung am Pier, Überführung über die Ems (auf Wunsch selbst am Steuer), Probefahrt, Ablieferung.
- Personal je Gewerk (Stamm oder Leiharbeit), Lieferanten, Baukredit, schwankender Stahlpreis.
- Ereignisse mit Entscheidungen, Störfälle, Werftziele, Erschöpfung bei zu viel Druck, eine Krise, die man überstehen muss.
- Werft ausbauen: Laserschneidanlage, Schweißroboter, stärkere Kräne, Schwerlastkran, Stahllager für Vorratskäufe,
  Einkauf und Controlling, Gesundheitsraum, Dockhalle 2. Jeder Ausbau kostet, braucht Bauzeit und Unterhalt und ist in 3D zu sehen.
- Papenburg wächst mit deiner Werft: neue Straßenzüge, Supermarkt, Schule, Kirche und Windräder, dazu mehr Leiharbeiter auf dem Markt.
- Kantine mit Essen in drei Stufen, eine Stimmung der Belegschaft und ein Betriebsrat, der bei schlechter Stimmung Überstunden verweigert.
- Eine Geschäftsführung einstellen: Sparfüchsin, Macher, Diplomatin oder Kumpel, jede Person mit Stärken und Schwächen.
- Eine Lehrwerkstatt bauen: Azubis werden nach zwei Jahren eigene Fachkräfte. Meister mit Namen machen ihr Gewerk schneller und sauberer, bis sie in Rente gehen.
- Nach dem Sieg im freien Spiel weitermachen: Das große Kreuzfahrtschiff wartet, und die Bestenliste merkt sich den schnellsten Sieg und das Vermögen in Woche 400.
- Sonderwünsche der Kunden annehmen: Pool, Glasdach, Eisklasse, Hubschrauberdeck oder Rotorsegel bringen mehr Geld, aber auch mehr Arbeit und eine schwerere erste Probefahrt. Man sieht sie später am Schiff.
- Ein Besucherzentrum bauen: Führungen bringen Geld, und beim Ausdocken stehen die Zuschauer am Deich.
- In der Werftchronik nachlesen, was man geschafft hat: Rekorde und kleine Modelle aller Schiffe im Modellteich.
- Reedereien zufrieden halten: Stammkunden fragen öfter an und zahlen mehr. Besuche und ein Werftfest helfen nach.
- Die Klassifikationsgesellschaft auf die Werft holen: Abnahmen gehen leichter, Mängel fallen früher auf.
- Ein Technisches Büro bauen und forschen: Standardsektionen, Leichtbau, neue Antriebe und mehr. Das erste Schiff mit neuer Technik ist ein Prototyp.
- Terminampel: Jede Auftragskarte rechnet voraus, wann das Schiff fertig wird (grün mit Puffer, gelb knapp, rot zu spät) und nennt den Engpass. Auch Anfragen zeigen vorher, ob die Frist zu schaffen ist.
- Finanzen: Vermögensverlauf als Kurve (mit Hinweis beim Überfahren), Gewinn je abgeliefertem Schiff und Wochen-/Quartalsbilanz. Antippen des Kontos öffnet sie.
- Handy: Reiterleiste unten (Aufträge, Personal, Finanzen, Logbuch) mit Punkt, wenn dort etwas zu tun ist.
- Spielstand als Datei sichern und laden (Einstellungen), zum Beispiel um vom PC aufs Handy zu wechseln.
- Drei Schwierigkeitsstufen, Tag und Nacht, Wetter, Jahreszeiten.

## Die 3D-Werft
Frei drehbare Werft mit Hallen, Kränen, Fahrzeugen, Leuten, Verkehr auf Ems und Fehnkanal, Schatten und Spiegelungen.
Die Emsfahrt „Selbst ans Steuer“ fährst du ebenfalls in 3D, und am Kran arbeitest du direkt in der Dockhalle.
Geräusche kommen von dort, wo etwas passiert: Zoomst du heran, hörst du Schweißer, Wasser oder die Musik auf dem Sonnendeck.
Bedienung: links ziehen = schieben, rechts ziehen = drehen, Mausrad = zoomen, auf dem Handy mit zwei Fingern.
Beim ersten Spiel erklärt ein Tutorial die Werft Schritt für Schritt.

## Spielen ohne Internet
Projekt herunterladen und `index.html` doppelt anklicken. Es braucht keinen Server und keine Installation.
Der Spielstand wird automatisch im Browser gespeichert (Edge, Chrome).

## Technik
HTML, CSS und JavaScript ohne Framework. Grafik und Töne werden im Browser erzeugt, es gibt keine Bild- oder Tondateien.
Die 3D-Werft nutzt [Three.js](https://threejs.org) r187 (MIT-Lizenz), umgewandelt in ein normales Skript (`lib/three.js`),
damit das Spiel auch per Doppelklick ohne Server startet.

| Datei | Aufgabe |
|---|---|
| `js/data.js` | alle Spielwerte, Ereignisse, Texte |
| `js/logic.js` | Spiellogik (läuft auch in Node) |
| `js/render-3d.js`, `js/render-3d-leben.js` | 3D-Werft und das Leben darauf |
| `js/render-3d-nach.js` | Nachbearbeitung des 3D-Bilds: Umgebungsverdeckung (Ambient Occlusion), Farben |
| `js/werftplan.js` | Lage und Maße der Werft, Wege, Schiffsformen |
| `js/render.js` | Funken, Texte, Regen und Licht über dem 3D-Bild |
| `js/emsfahrt.js`, `js/emsfahrt-3d.js` | Minispiel Emsfahrt (Steuerung und 3D-Bild) |
| `js/modelle.js`, `js/render-3d-modelle.js` | Fahrzeuge und kleine Boote, gebaut mit Blender (`tools/blender-modelle.py`) |
| `js/kran.js` | Minispiel am Brückenkran |
| `js/ui.js`, `js/main.js` | Bedienung, Zeittakt |
| `js/sound.js`, `js/klangwelt.js`, `js/musik.js` | Töne, Dauergeräusche, Musik |
| `tools/` | Test- und Simulationsprogramme, z. B. `node tools/konsistenz.js` |

## Hinweis
Orte, Fluss und Abläufe sind an öffentlich beschriebene Werftabläufe angelehnt (Quellen in `RECHERCHE.md`).
Die Werft, alle Schiffe, Reedereien und Personen sind erfunden.
