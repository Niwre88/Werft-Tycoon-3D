/* Wie oft bestehen Schlepper die erste Probefahrt? node tools/probefahrt-stat.js [tempo] [lieferant] */
require('../js/data.js'); require('../js/logic.js'); require('./bot.js');
var WT = globalThis.WT, L = WT.Logic;
var tempo = process.argv[2] || 'normal', lief = process.argv[3] || 'solide';
var bestanden = 0, gesamt = 0, fehlerSumme = 0;
for (var saat = 1; saat <= 80; saat++) {
  var s = L.neuesSpiel(saat), gesehen = {};
  for (var i = 0; i < 120 && s.status === 'laeuft'; i++) {
    s.projekte.forEach(function (p) { p.tempo = tempo; });
    if (s.entscheidung && s.entscheidung.id && s.entscheidung.id.indexOf('probefahrt') === 0) {
      var p = L.projekt(s, s.entscheidung.ctx.projekt);
      if (p && !gesehen[p.id]) {
        gesehen[p.id] = true; gesamt++;
        var f = p.ergebnis.filter(function (b) { return !b.ok; }).length;
        fehlerSumme += f; if (!f) bestanden++;
      }
    }
    WT.Bot.woche(s, { lieferant: lief });
  }
}
console.log(tempo + '/' + lief + ': erste Probefahrt bestanden ' + Math.round(100 * bestanden / gesamt) + ' % (' + gesamt + ' Schiffe), Ø durchgefallene Systeme ' + (fehlerSumme / gesamt).toFixed(2));
