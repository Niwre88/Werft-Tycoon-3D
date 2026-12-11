/* Wie gut trifft die Terminprognose? node tools/termin-check.js [spiele] [wochen]
   Merkt sich je Schiff die Prognose zu verschiedenen Zeitpunkten und vergleicht sie mit der echten Ablieferung. */
require('../js/data.js'); require('../js/logic.js'); require('./bot.js');
var WT = globalThis.WT, L = WT.Logic;
var n = Number(process.argv[2] || 20), wochen = Number(process.argv[3] || 300);
var fehler = { frueh: [], mitte: [], spaet: [] }, ampel = { treffer: 0, falsch: 0 };
for (var saat = 1; saat <= n; saat++) {
  var s = L.neuesSpiel(saat), merk = {};
  for (var i = 0; i < wochen && s.status === 'laeuft'; i++) {
    var t = L.termine(s);
    s.projekte.forEach(function (p) {
      var m = merk[p.id] = merk[p.id] || { frist: p.frist, start: p.start, prognosen: [] };
      m.frist = p.frist;
      if (p.phase !== 'planung') m.prognosen.push({ woche: s.woche, ende: t[p.id].ende, stufe: t[p.id].stufe });
    });
    WT.Bot.woche(s, { stil: 'bedarf', lieferant: 'solide' });
    Object.keys(merk).forEach(function (id) {
      var m = merk[id];
      if (m.fertig || s.projekte.some(function (p) { return String(p.id) === id; })) return;
      m.fertig = s.woche;   // seit dieser Woche weg = abgeliefert (oder storniert)
      var dauer = m.fertig - m.start;
      m.prognosen.forEach(function (x) {
        if (x.ende == null) return;
        var anteil = (x.woche - m.start) / dauer, f = x.ende - m.fertig;
        (anteil < 0.33 ? fehler.frueh : anteil < 0.66 ? fehler.mitte : fehler.spaet).push(f);
        var echtSpaet = m.fertig > m.frist;
        if ((x.stufe === 'spaet') === echtSpaet) ampel.treffer++; else ampel.falsch++;
      });
    });
  }
}
function info(a) {
  a.sort(function (x, y) { return x - y; });
  var sum = a.reduce(function (x, y) { return x + y; }, 0), abs = a.reduce(function (x, y) { return x + Math.abs(y); }, 0);
  return 'n ' + a.length + ' | Mittel ' + (sum / a.length).toFixed(1) + ' Wo | Betrag ' + (abs / a.length).toFixed(1) + ' Wo | Median ' + a[Math.floor(a.length / 2)];
}
console.log('Prognose − echt (negativ = zu optimistisch)');
console.log('erstes Drittel: ' + info(fehler.frueh));
console.log('zweites Drittel: ' + info(fehler.mitte));
console.log('letztes Drittel: ' + info(fehler.spaet));
console.log('Rot/nicht rot richtig: ' + Math.round(100 * ampel.treffer / (ampel.treffer + ampel.falsch)) + ' %');
