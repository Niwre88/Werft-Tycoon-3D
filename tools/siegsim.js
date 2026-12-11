/* Langer Durchlauf bis zum Sieg: node tools/siegsim.js [anzahl] [wochen]
   Zeigt je Spiel: wann Dockhalle 2 fertig, wann das Kreuzfahrtschiff angenommen und abgeliefert wurde. */
require('../js/data.js'); require('../js/logic.js'); require('./bot.js');
var WT = globalThis.WT, L = WT.Logic;
var n = Number(process.argv[2] || 20), max = Number(process.argv[3] || 400);
var siege = [], pleite = 0, halle = [];
for (var saat = 1; saat <= n; saat++) {
  var s = L.neuesSpiel(saat), halleFertig = null, kreuzStart = null, gruende = 0;
  for (var i = 0; i < max && s.status === 'laeuft'; i++) {
    WT.Bot.woche(s, {});
    if (halleFertig === null && s.docks.length > 1) halleFertig = s.woche;
    s.projekte.forEach(function (p) { if (p.typ === 'kreuzfahrtschiff' && kreuzStart === null) kreuzStart = s.woche; });
  }
  s.log.forEach(function (e) { if (/Grundberührung/.test(e.text)) gruende++; });
  if (s.status === 'gewonnen') siege.push(s.woche);
  if (s.status === 'pleite') pleite++;
  if (halleFertig) halle.push(halleFertig);
  console.log('Saat ' + saat + ': ' + s.status + ' Wo ' + s.woche + ' | Ruf ' + s.ruf + ' | Halle 2 ab Wo ' + halleFertig +
    ' | Kreuzfahrt ab Wo ' + kreuzStart + ' | Grundberührungen ' + gruende + ' | Geld ' + L.euro(s.geld));
}
var schnitt = function (a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : '-'; };
console.log('Siege ' + siege.length + '/' + n + ' (Wo ~' + schnitt(siege) + ') | Pleite ' + pleite + ' | Halle 2 im Schnitt ab Wo ' + schnitt(halle));
