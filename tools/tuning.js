/* Balancing ausprobieren, ohne data.js zu ändern:
   node tools/tuning.js '{"personal.stamm.lohn":4500}' [anzahl] [wochen]
   Spielt je Spielweise (bedarf/alles, solide/billig) und meldet Pleiten, Siege und Geld. */
require('../js/data.js'); require('../js/logic.js'); require('./bot.js');
var WT = globalThis.WT, L = WT.Logic, D = WT.DATA;
var aenderungen = JSON.parse(process.argv[2] || '{}');
var n = Number(process.argv[3] || 20), wochen = Number(process.argv[4] || 300);

// "a.b.c": Wert  ->  D.a.b.c = Wert   (Faktor mit "*" davor: "*0.9" multipliziert)
Object.keys(aenderungen).forEach(function (pfad) {
  var teile = pfad.split('.'), ziel = D;
  teile.slice(0, -1).forEach(function (t) { ziel = ziel[t]; });
  var letzter = teile[teile.length - 1], wert = aenderungen[pfad];
  ziel[letzter] = (typeof wert === 'string' && wert[0] === '*') ? ziel[letzter] * Number(wert.slice(1)) : wert;
});
// Kurzform "schiffe.*.preis": für alle Schiffstypen
Object.keys(aenderungen).forEach(function (pfad) {
  var m = pfad.match(/^schiffe\.\*\.(\w+)$/);
  if (!m) return;
  Object.keys(D.schiffe).forEach(function (t) { D.schiffe[t][m[1]] = Math.round(D.schiffe[t][m[1]] * Number(String(aenderungen[pfad]).slice(1))); });
});

var stufeId = process.env.STUFE || 'normal';
console.log('Schwierigkeit: ' + stufeId + (process.env.OHNE_AUSBAU ? ' (ohne Ausbauten)' : ''));
[['passiv', 'solide'], ['bedarf', 'solide'], ['bedarf', 'billig'], ['alles', 'solide'], ['bedarf', 'premium']].forEach(function (art) {
  var pleite = 0, siege = 0, geld = 0, wocheSieg = 0;
  for (var saat = 1; saat <= n; saat++) {
    var s = L.neuesSpiel(saat, stufeId);
    for (var i = 0; i < wochen && s.status === 'laeuft'; i++) WT.Bot.woche(s, { stil: art[0], lieferant: art[1], investieren: !process.env.OHNE_AUSBAU });
    if (s.status === 'pleite') pleite++;
    if (s.status === 'gewonnen') { siege++; wocheSieg += s.woche; }
    geld += s.geld;
  }
  console.log((art[0] + '/' + art[1] + '         ').slice(0, 16) + ' Pleite ' + pleite + '/' + n + ' | Siege ' + siege + (siege ? ' (Wo ~' + Math.round(wocheSieg / siege) + ')' : '') +
    ' | Geld Ende ~' + L.euro(geld / n));
});
