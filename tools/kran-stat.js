/* Schwierigkeit des Kran-Minispiels: setzt je Schiffstyp viele Blöcke mit drei gedachten Spielern.
   node tools/kran-stat.js */
global.window = global;
require('../js/data.js'); require('../js/logic.js'); require('../js/render.js'); require('../js/werftplan.js'); require('../js/kran.js');
var K = WT.Kran, D = WT.DATA, SPIELER = { geuebt: { traege: 0.1, genau: 1.2 }, normal: { traege: 0.25, genau: 2.5 }, hastig: { traege: 0.35, genau: 6 } };
Object.keys(D.schiffe).forEach(function (typ) {
  var N = D.schiffe[typ].bloecke, halle = D.schiffe[typ].grossesDock ? 1 : 0, zeile = '';
  Object.keys(SPIELER).forEach(function (sp) {
    var z = { sauber: 0, gut: 0, schief: 0, offen: 0 }, zeit = 0, stoss = 0;
    for (var c = 0; c < N; c++) {
      var e = K.simuliere({ typ: typ, halle: halle, bloecke: N, c: c, anzahl: 1 }, c, SPIELER[sp]);
      z[e.spalt == null ? 'offen' : K.note(e.spalt)]++; zeit += e.zeit; stoss += e.anecken;
    }
    zeile += '  | ' + sp + ' ' + Object.keys(z).map(function (k) { return z[k]; }).join('/') + ' Ø' + (zeit / N).toFixed(0) + 's Stöße ' + stoss;
  });
  var w = K.welt({ typ: typ, halle: halle, bloecke: N, c: N - 1 }, N - 1);
  console.log((typ + '                ').slice(0, 17) + 'Luft über Deck ' + (w.hMax - w.deck).toFixed(1) + zeile);
});
console.log('(sauber/gut/schief/nicht fertig)');
