/* Schnelltest der Spiellogik ohne Browser:  node tools/test-logik.js [saat] */
require('../js/data.js');
require('../js/logic.js');
var L = globalThis.WT.Logic, D = globalThis.WT.DATA;

var saat = Number(process.argv[2] || 42);
var s = L.neuesSpiel(saat);
var ziel = { stahl: 10, maschine: 5, elektro: 5, technik: 3, innenausbau: 5 };

for (var w = 0; w < 200 && s.status === 'laeuft'; w++) {
  while (s.entscheidung) {
    if (s.entscheidung.typ === 'lieferanten') {
      L.lieferantenWaehlen(s, { stahl: 'solide', maschine: 'solide', elektro: 'solide', technik: 'solide', innenausbau: 'solide' });
    } else {
      var anz = L.entscheidungAnzeige(s);
      console.log('  [Wo ' + s.woche + '] ENTSCHEIDUNG: ' + anz.titel + ' -> ' + anz.optionen[0].label);
      L.entscheiden(s, 0);
    }
  }
  if (s.angebote.length && L.kannAnnehmen(s, s.angebote[0].typ)) L.annehmen(s, s.angebote[0].id);
  L.GEWERKE.forEach(function (g) { while (s.personal[g].stamm < ziel[g]) L.personalAendern(s, g, 'stamm', 1); });
  var sig = L.tick(s);
  sig.forEach(function (x) { console.log('  [Wo ' + s.woche + '] SIGNAL ' + x.typ + (x.zahlung ? ' ' + L.euro(x.zahlung) : '')); });
}
console.log('Status:', s.status, '| Woche', s.woche, '| Geld', L.euro(s.geld), '| Kredit', L.euro(s.kredit), '| Index', s.preisIndex.toFixed(2), '| Ruf', s.ruf, '| Abgeliefert', s.stats.abgeliefert);
console.log('Log (neueste 12):');
s.log.slice(0, 12).forEach(function (e) { console.log('  Wo ' + e.woche + ': ' + e.text); });
