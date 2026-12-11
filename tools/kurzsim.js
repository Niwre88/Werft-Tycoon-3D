/* Kurze Simulation: node tools/kurzsim.js [stil] [lieferant] [anzahl] */
require('../js/data.js'); require('../js/logic.js'); require('./bot.js');
var WT = globalThis.WT, L = WT.Logic;
var stil = process.argv[2] || 'bedarf', lief = process.argv[3] || 'solide', n = Number(process.argv[4] || 50);
var pleite = 0, ersteLieferung = [], geld = [];
for (var saat = 1; saat <= n; saat++) {
  var s = L.neuesSpiel(saat), erste = null;
  for (var i = 0; i < 160 && s.status === 'laeuft'; i++) {
    WT.Bot.woche(s, { stil: stil, lieferant: lief });
    if (erste === null && s.stats.abgeliefert > 0) erste = s.woche;
  }
  if (s.status === 'pleite') pleite++;
  if (erste) ersteLieferung.push(erste);
  geld.push(s.geld);
}
var schnitt = function (a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : '-'; };
console.log(stil + '/' + lief + ': pleite ' + pleite + '/' + n + ' | erste Ablieferung Wo ~' + schnitt(ersteLieferung) + ' | Geld nach 160 Wo ~' + L.euro(schnitt(geld)));
