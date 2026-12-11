/* ==========================================================================
   Three.js als normales Skript bauen (ohne ES-Module, damit das Spiel per
   Doppelklick läuft). Three.js gibt es nur noch als ES-Modul: zwei Dateien,
   three.core.js und three.module.js, mit import/export-Zeilen. Dieses Werkzeug
   packt beide in eine Funktion und hängt das Ergebnis als window.THREE an.

   Quelle: Ordner "build" aus dem Three.js-Paket (GitHub-Release oder npm).
   Aufruf:  node tools/three-bauen.js <ordner-mit-three.core.js>
   Ergebnis: lib/three.js
   ========================================================================== */
'use strict';
var fs = require('fs');
var path = require('path');

var quelle = process.argv[2];
if (!quelle) {
  console.error('Bitte den Ordner mit three.core.js und three.module.js angeben.');
  process.exit(1);
}

function lesen(name) {
  var datei = path.join(quelle, name);
  if (!fs.existsSync(datei)) { console.error('Fehlt: ' + datei); process.exit(1); }
  return fs.readFileSync(datei, 'utf8');
}

// Namen aus "{ A, B, C }" holen. Umbenennungen ("A as B") kommen in Three.js nicht vor;
// falls doch einmal, lieber abbrechen als still falsch bauen.
function namen(zeile) {
  var innen = zeile.slice(zeile.indexOf('{') + 1, zeile.lastIndexOf('}'));
  var liste = innen.split(',').map(function (n) { return n.trim(); }).filter(Boolean);
  liste.forEach(function (n) {
    if (!/^[A-Za-z_$][\w$]*$/.test(n)) { console.error('Unbekannte Schreibweise: ' + n); process.exit(1); }
  });
  return liste;
}

// Zerlegt eine Moduldatei in Code, Importe, Weiterleitungen und eigene Exporte
function zerlegen(text, dateiName) {
  var teile = { code: [], importe: [], weiter: [], exporte: [] };
  text.split('\n').forEach(function (zeile) {
    if (/^import\s*\{.*\}\s*from\s*'\.\/three\.core\.js';\s*$/.test(zeile)) teile.importe = namen(zeile);
    else if (/^export\s*\{.*\}\s*from\s*'\.\/three\.core\.js';\s*$/.test(zeile)) teile.weiter = namen(zeile);
    else if (/^export\s*\{.*\};\s*$/.test(zeile)) teile.exporte = namen(zeile);
    else if (/^\s*(import|export)\b/.test(zeile)) { console.error(dateiName + ': unerwartete Zeile: ' + zeile.slice(0, 80)); process.exit(1); }
    else teile.code.push(zeile);
  });
  if (/\bimport\s*\(|import\.meta/.test(text)) { console.error(dateiName + ': dynamischer Import gefunden'); process.exit(1); }
  return teile;
}

function objekt(liste) { return '{ ' + liste.join(', ') + ' }'; }

var kern = zerlegen(lesen('three.core.js'), 'three.core.js');
var modul = zerlegen(lesen('three.module.js'), 'three.module.js');
var version = (lesen('three.core.js').match(/REVISION\s*=\s*'(\d+)'/) || [])[1] || '?';

var aus = [
  '/* Three.js r' + version + ' (MIT-Lizenz, Copyright 2010-2026 Three.js Authors, https://threejs.org)',
  '   Mit tools/three-bauen.js in ein normales Skript umgewandelt: stellt window.THREE bereit. */',
  '(function (root) {',
  "'use strict';",
  'var KERN = (function () {',
  kern.code.join('\n'),
  'return ' + objekt(kern.exporte) + ';',
  '})();',
  'var MODUL = (function () {',
  'var ' + objekt(modul.importe) + ' = KERN;',
  modul.code.join('\n'),
  'return ' + objekt(modul.exporte) + ';',
  '})();',
  'var THREE = {};',
  modul.weiter.map(function (n) { return 'THREE.' + n + ' = KERN.' + n + ';'; }).join('\n'),
  'Object.keys(MODUL).forEach(function (n) { THREE[n] = MODUL[n]; });',
  'root.THREE = THREE;',
  "})(typeof window !== 'undefined' ? window : globalThis);",
  ''
].join('\n');

var ziel = path.join(__dirname, '..', 'lib', 'three.js');
fs.mkdirSync(path.dirname(ziel), { recursive: true });
fs.writeFileSync(ziel, aus);
console.log('Fertig: ' + ziel + ' (r' + version + ', ' + Math.round(aus.length / 1024) + ' KB, ' +
  (modul.weiter.length + modul.exporte.length) + ' Namen)');
