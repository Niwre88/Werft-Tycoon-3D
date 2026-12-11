/* Einfacher Test-Bot: spielt nach festen Regeln. Läuft in Node und im Browser.
   Wird für Schnelltests, Vorschaubilder und später für Balancing-Simulationen genutzt. */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  var ZIEL = { stahl: 10, maschine: 5, elektro: 5, technik: 3, innenausbau: 5 };

  // Spielt eine Woche: Entscheidungen treffen, Aufträge annehmen, Personal halten, Tick.
  function woche(s, opts) {
    var L = WT.Logic;
    opts = opts || {};
    var lieferant = opts.lieferant || 'solide';
    var signale = [];
    while (s.entscheidung && s.status === 'laeuft') {
      if (s.entscheidung.typ === 'lieferanten') {
        var wahl = {}, p = L.projekt(s, s.entscheidung.projekt);
        Object.keys(WT.DATA.schiffe[p.typ].material).forEach(function (m) { wahl[m] = lieferant; });
        L.lieferantenWaehlen(s, wahl);
      } else if (s.entscheidung.id === 'ems') {
        // Ems: bei Sturm/Nebel warten, ohne Stau-Fenster auf das Fenster warten
        var pe = L.projekt(s, s.entscheidung.ctx.projekt);
        var wahlEms = !L.emsBedarf(s, pe, s.woche).moeglich ? 2 : (s.wetter === 'sturm' || s.wetter === 'nebel' ? 1 : 0);
        signale = signale.concat(L.entscheiden(s, wahlEms));
      } else {
        var anzahl = L.entscheidungAnzeige(s).optionen.length;   // nie eine Option wählen, die es nicht gibt
        signale = signale.concat(L.entscheiden(s, Math.min(opts.option || 0, anzahl - 1)));
      }
    }
    // Störfälle: der Bot reagiert meistens rechtzeitig (opts.klickt = Anteil, Standard 0,7)
    if (s.stoerfall) signale = signale.concat(L.stoerfallLoesen(s, (s.woche * 7 % 10) / 10 < (opts.klickt != null ? opts.klickt : 0.7)));
    var passend = s.angebote.filter(function (a) { return (!opts.typ || a.typ === opts.typ) && L.kannAnnehmen(s, a.typ); });
    // Vorsichtig: nur so viele Schiffe vor dem Ausdocken wie Docks (opts.vorbau = auch das nächste schon vorfertigen)
    var vorAusdocken = s.projekte.filter(function (p) { return p.phase === 'planung' || L.ablaufIndex(p.phase) >= 0; }).length;
    if (!opts.vorbau && vorAusdocken >= s.docks.length) passend = [];
    passend.sort(function (a, b) { return b.preis - a.preis; });   // das größte Schiff zuerst
    // Wie ein Einsteiger nach dem Tutorial: ganz am Anfang den kleinen Einstiegsauftrag nehmen
    if (!s.projekte.length && !s.stats.abgeliefert) {
      var klein = passend.filter(function (a) { return WT.DATA.schiffe[a.typ].nurAmStart; });
      if (klein.length) passend = klein;
    }
    if (passend.length) L.annehmen(s, passend[0].id);
    // Standorte: den größten erlaubten Auftrag starten, wenn Geld da ist
    Object.keys(WT.DATA.standorte).forEach(function (ort) {
      if ((s.standorte && s.standorte[ort]) || s.geld < 1500000) return;
      var moeglich = WT.DATA.standorte[ort].auftraege.filter(function (a) { return s.ruf >= a.ruf; });
      if (moeglich.length) L.standortStarten(s, ort, moeglich[moeglich.length - 1].id);
    });
    // Ausbau, sobald Ruf und Geld reichen
    var A = WT.DATA.ausbau.dockhalle2;
    if (!(s.ausbau && s.ausbau.dockhalle2) && s.ruf >= A.ruf && s.geld + L.kreditLinie(s) - s.kredit > A.kosten + 2000000) {
      while (s.geld < A.kosten + 500000 && L.kreditAufnehmen(s).ok) { /* finanzieren */ }
      L.ausbauen(s, 'dockhalle2');
    }
    // Sozialgebäude, wenn ein Gewerk an die Grenze stößt
    var bedarfJetzt = L.bedarf(s);
    if (!(s.ausbau && s.ausbau.umkleide) && L.GEWERKE.some(function (g) { return bedarfJetzt[g] > L.maxProGewerk(s); }) && s.geld > WT.DATA.ausbau.umkleide.kosten + 800000) L.ausbauen(s, 'umkleide');
    if (opts.stil === 'passiv') {
      // Wer nicht eingreift: einmal eine feste Mannschaft, danach nichts mehr ändern
      if (!s.botStart) {
        s.botStart = true;
        L.GEWERKE.forEach(function (g) { while (s.personal[g].stamm < ZIEL[g]) L.personalAendern(s, g, 'stamm', 1); });
      }
    } else if (opts.stil === 'alles') {
      // Hektisch: sofort alle Leute einstellen
      L.GEWERKE.forEach(function (g) { while (s.personal[g].stamm < ZIEL[g]) L.personalAendern(s, g, 'stamm', 1); });
    } else {
      // Nach Bedarf: Stammleute behalten, Lücken mit Leiharbeitern füllen, Überschuss abbauen
      var bedarf = L.bedarf(s);
      L.GEWERKE.forEach(function (g) {
        var pers = s.personal[g];
        while (pers.stamm + pers.leih < bedarf[g] && L.personalAendern(s, g, 'leih', 1).ok) { /* auffüllen */ }
        // Leihmarkt leer: Stammkräfte einstellen, wenn die Lücke groß ist
        while (pers.stamm + pers.leih < bedarf[g] - 1 && L.personalAendern(s, g, 'stamm', 1).ok) { /* auffüllen */ }
        while (pers.leih > 0 && pers.stamm + pers.leih > bedarf[g] && L.personalAendern(s, g, 'leih', -1).ok) { /* abbauen */ }
      });
    }
    // Kredit: knapp bei Kasse -> aufnehmen, viel Geld -> tilgen
    while (s.geld < 300000 && L.kreditAufnehmen(s).ok) { /* Geld leihen */ }
    while (s.kredit > 0 && s.geld > 1500000 && L.kreditTilgen(s).ok) { /* zurückzahlen */ }
    return signale.concat(L.tick(s));
  }

  WT.Bot = { woche: woche };
})(typeof window !== 'undefined' ? window : globalThis);
