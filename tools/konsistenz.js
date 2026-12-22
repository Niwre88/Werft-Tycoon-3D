/* Konsistenzcheck: spielt viele Spiele mit allen Bot-Stilen und prüft jede Woche, ob der Spielstand stimmig ist.
   node tools/konsistenz.js [anzahl] [wochen]
   Meldet jede Art von Fehler einmal mit Beispiel (Saat, Woche). */
require('../js/data.js'); require('../js/logic.js'); require('./bot.js');
var WT = globalThis.WT, L = WT.Logic, D = WT.DATA;
var n = Number(process.argv[2] || 12), wochen = Number(process.argv[3] || 400);
var fehler = {}, spiele = 0, festSeit = {};

function melde(art, saat, s, info) {
  if (!fehler[art]) fehler[art] = { anzahl: 0, beispiel: 'Saat ' + saat + ', Woche ' + s.woche + (info ? ': ' + info : '') };
  fehler[art].anzahl++;
}

function pruefe(s, saat) {
  ['geld', 'kredit', 'ruf', 'preisIndex'].forEach(function (k) { if (!isFinite(s[k])) melde('Zahl ungültig: ' + k, saat, s); });
  if (!isFinite(s.muede || 0) || s.muede < 0 || s.muede > 100) melde('Erschöpfung außerhalb 0–100', saat, s);
  if (s.ruf < 0 || s.ruf > 100) melde('Ruf außerhalb 0–100', saat, s);
  var leih = 0;
  L.GEWERKE.forEach(function (g) {
    var p = s.personal[g];
    if (p.stamm < 0 || p.leih < 0) melde('Personal negativ', saat, s, g);
    if (p.stamm + p.leih > L.maxProGewerk(s)) melde('Mehr Leute als Umkleide-Grenze', saat, s, g);
    leih += p.leih;
  });
  if (L.leihFrei(s) < 0 && L.betriebsrat(s) !== 'streng') melde('Mehr Leiharbeiter als der Markt hergibt', saat, s);
  s.docks.forEach(function (d, i) {
    if (d.projekt == null) return;
    var p = L.projekt(s, d.projekt);
    if (!p) melde('Dock belegt von verschwundenem Auftrag', saat, s, 'Dock ' + i);
    else if (p.dock !== i || p.phase !== 'dock') melde('Dock und Auftrag passen nicht zusammen', saat, s, p.name + ' ' + p.phase);
  });
  s.kais.forEach(function (k, i) {
    if (k.projekt == null) return;
    var p = L.projekt(s, k.projekt);
    if (!p) melde('Pierplatz belegt von verschwundenem Auftrag', saat, s, 'Platz ' + i);
    else if (p.kai !== i) melde('Pierplatz und Auftrag passen nicht zusammen', saat, s, p.name);
  });
  var vorAusdocken = 0;
  s.projekte.forEach(function (p) {
    if (p.phase === 'planung' || L.ablaufIndex(p.phase) >= 0) vorAusdocken++;
    if (p.phase === 'dock' && (p.dock == null || s.docks[p.dock].projekt !== p.id)) melde('Schiff im Dock ohne Dockplatz', saat, s, p.name);
    if (['ausruestung', 'ueberfuehrung', 'nachbesserung'].indexOf(p.phase) >= 0 && p.kai == null) melde('Schiff am Pier ohne Pierplatz', saat, s, p.name + ' ' + p.phase);
    if (D.schiffe[p.typ].grossesDock && p.dock != null && !s.docks[p.dock].gross) melde('Großes Schiff in kleinem Dock', saat, s, p.name);
    Object.keys(p.arbeit).forEach(function (k) {
      var a = p.arbeit[k];
      if (!isFinite(a.ist) || !isFinite(a.soll) || a.ist > a.soll + 1e-6 || a.ist < 0) melde('Arbeitswerte unstimmig', saat, s, p.name + ' ' + k);
    });
    // Hängt ein Schiff ungewöhnlich lange in derselben Phase?
    var key = saat + '-' + p.id + '-' + p.phase;
    festSeit[key] = festSeit[key] || s.woche;
    if (s.woche - festSeit[key] === 90 && !s.passivTest) melde('Schiff hängt 90 Wochen in einer Phase', saat, s, p.name + ' ' + p.phase);
  });
  if (vorAusdocken > s.docks.length + 1) melde('Zu viele Schiffe vor dem Ausdocken', saat, s);
}

[['bedarf', 'solide'], ['passiv', 'solide'], ['alles', 'billig'], ['bedarf', 'premium']].forEach(function (art) {
  ['leicht', 'normal', 'schwer'].forEach(function (stufe) {
    for (var saat = 1; saat <= n; saat++) {
      var s = L.neuesSpiel(saat, stufe);
      festSeit = {};   // jedes Spiel neu zählen, sonst verwechselt der Check Schiffe gleicher Nummer aus dem vorigen Spiel
      s.passivTest = art[0] !== 'bedarf';   // feste Mannschaft: lange Wartezeiten sind dort gewollt
      spiele++;
      for (var i = 0; i < wochen && s.status === 'laeuft'; i++) {
        try { WT.Bot.woche(s, { stil: art[0], lieferant: art[1], vorbau: saat % 2 === 0, option: saat % 3, extras: saat % 4 < 2, kran: saat % 3 ? ['sauber', 'gut', 'schief', 'profi'] : null }); }
        catch (e) { melde('Absturz: ' + e.message, saat, s); break; }
        pruefe(s, saat);
        if (s.status === 'gewonnen' && saat % 2) L.weiterspielen(s);   // jedes zweite Spiel geht ins freie Spiel
      }
    }
  });
});

var arten = Object.keys(fehler);
console.log(spiele + ' Spiele geprüft. ' + (arten.length ? arten.length + ' Fehlerarten:' : 'Keine Widersprüche gefunden.'));
arten.forEach(function (a) { console.log('- ' + a + ' (' + fehler[a].anzahl + '×), z. B. ' + fehler[a].beispiel); });
