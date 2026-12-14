/* Packt das Spiel in EINE HTML-Datei (CSS und Skripte eingebettet), z. B. zum Öffnen auf dem Handy.
   Aufruf: node tools/einzeldatei.js   ->  schreibt dist/fehnwerft.html */
var fs = require('fs'), path = require('path');
var wurzel = path.join(__dirname, '..');
function lies(datei) { return fs.readFileSync(path.join(wurzel, datei), 'utf8'); }

var html = lies('index.html');

// Stylesheet einbetten
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, function (_, datei) {
  return '<style>\n' + lies(datei) + '\n</style>';
});
// Handy-App-Teile (Manifest, Symbole) gibt es nur in der Online-Fassung mit eigenen Dateien
html = html.replace(/  <link rel="(manifest|icon|apple-touch-icon)"[^>]*>\r?\n/g, '');
// Skripte einbetten. "</script" im Code würde den Block vorzeitig beenden -> entschärfen.
html = html.replace(/<script src="([^"]+)"><\/script>/g, function (_, datei) {
  return '<script>\n' + lies(datei).replace(/<\/script/gi, '<\\/script') + '\n</script>';
});
// Kurzbeschreibung für die Suche in claude.ai
html = html.replace('</title>', '</title>\n  <meta name="claude:search" content="Werft-Tycoon im Browser: Man leitet eine Werft an der Ems, baut Schiffe in Blöcken, stellt Personal ein, wählt Lieferanten und finanziert mit Baukredit. Frei drehbare 3D-Werft mit Hallen, Kränen, Fahrzeugen, Wetter und Tag und Nacht, dazu eine Emsfahrt am Steuer. Wirtschaftssimulation und Aufbauspiel.">');

if (/<script src=|<link rel="(stylesheet|manifest)"/.test(html)) throw new Error('Nicht alles eingebettet.');
fs.mkdirSync(path.join(wurzel, 'dist'), { recursive: true });
var ziel = path.join(wurzel, 'dist', 'fehnwerft.html');
fs.writeFileSync(ziel, html);
console.log('Geschrieben: ' + ziel + ' (' + Math.round(html.length / 1024) + ' KB)');
