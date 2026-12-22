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
    // Minispiel am Kran (opts.kran = Liste von Noten reihum, z. B. ['sauber', 'gut', 'schief']; Standard: spielt nicht)
    if (opts.kran) s.projekte.forEach(function (p) {
      var w = L.kranWerte(s, p), noten = [];
      if (!w) return;
      for (var i = 0; i < w.anzahl; i++) noten.push({ note: opts.kran[(p.id + i) % opts.kran.length] });
      signale = signale.concat(L.kranFertig(s, p.id, { bloecke: noten, anecken: p.id % 3 }));
    });
    // Sonderwünsche: opts.extras = true nimmt alle mit, Standard keine
    if (passend.length && opts.extras) passend[0].extras.forEach(function (id) { L.extraUmschalten(s, passend[0].id, id); });
    if (passend.length) L.annehmen(s, passend[0].id);
    // Reparaturen als Lückenfüller (opts.reparatur), wenn genug Geld da ist
    if (opts.reparatur && s.reparaturAnfrage && !s.reparatur && s.geld > 1000000) L.reparaturAnnehmen(s);
    // Standorte: den größten erlaubten Auftrag starten, wenn Geld da ist
    Object.keys(WT.DATA.standorte).forEach(function (ort) {
      if ((s.standorte && s.standorte[ort]) || s.geld < 1500000) return;
      var moeglich = WT.DATA.standorte[ort].auftraege.filter(function (a) { return s.ruf >= a.ruf; });
      if (moeglich.length) L.standortStarten(s, ort, moeglich[moeglich.length - 1].id);
    });
    // Dockhalle 2, sobald Ruf und Geld reichen (notfalls mit Kredit)
    var H2 = L.ausbauNaechste(s, 'dockhalle2');
    if (H2 && !L.ausbauStand(s).dockhalle2 && s.ruf >= H2.ruf && s.geld + L.kreditLinie(s) - s.kredit > H2.kosten + 2000000) {
      while (s.geld < H2.kosten + 500000 && L.kreditAufnehmen(s).ok) { /* finanzieren */ }
      L.ausbauen(s, 'dockhalle2');
    }
    // Sozialgebäude, wenn ein Gewerk an die Grenze stößt
    var bedarfJetzt = L.bedarf(s), S1 = WT.DATA.ausbau.sozial.stufen[0];
    if (!L.ausbauStufe(s, 'sozial') && !L.ausbauStand(s).sozial && L.GEWERKE.some(function (g) { return bedarfJetzt[g] > L.maxProGewerk(s); }) && s.geld > S1.kosten + 800000) L.ausbauen(s, 'sozial');
    // Geschäftsführung: einmal einstellen, sobald möglich und genug Geld da ist (opts.gf: Kandidat oder false)
    if (opts.gf !== false && opts.stil !== 'passiv' && !s.gf && s.ruf >= WT.DATA.geschaeftsfuehrer.ab && s.geld > 2000000) L.gfEinstellen(s, opts.gf || 'diplomat');
    // Forschung: nächstes Projekt der Reihe, wenn das Technische Büro frei ist und genug Geld da ist
    var F = L.forschungStand(s);
    if (opts.forschen !== false && opts.stil !== 'passiv' && L.wirkung(s, 'forschung') && !F.laeuft && s.kredit === 0) {
      var naechstes = ['standard', 'planung', 'leichtbau', 'kabinen', 'hybrid', 'lng'].filter(function (id) {
        var pr = WT.DATA.forschung.projekte[id];
        return F.fertig.indexOf(id) < 0 && (!pr.ruf || s.ruf >= pr.ruf);
      })[0];
      if (naechstes && s.geld > WT.DATA.forschung.projekte[naechstes].kosten + 2500000) L.forschungStarten(s, naechstes);
    }
    // Meister: je Gewerk einen, sobald Ruf und Geld reichen; Nachfolge, wenn die Rente naht
    if (opts.meister !== false && opts.stil !== 'passiv' && s.ruf >= WT.DATA.meister.ab && s.geld > 5000000 && s.kredit === 0) {
      L.GEWERKE.forEach(function (g) {
        var m = (s.meister || {})[g];
        var leute = s.personal[g].stamm + s.personal[g].leih;   // lohnt nur, wo viele arbeiten
        if (leute >= 8 && (!m || (!m.nachfolger && m.rente - s.woche <= WT.DATA.meister.vorwarnung))) L.meisterEinstellen(s, g);
      });
    }
    // Kundenpflege: Werftfest bei vollem Konto, Besuche bei Reedereien kurz vor Stammkunde oder kurz vor verärgert
    var RD = WT.DATA.reedereien;
    if (opts.pflege !== false && opts.stil !== 'passiv' && s.kredit === 0) {
      if (s.geld > 6000000 && !(s.fest && s.fest.sperre > s.woche)) L.werftfest(s);
      WT.DATA.kunden.forEach(function (k) {
        var r = L.reederei(s, k.name);
        var lohnt = (r.zufrieden >= RD.stammAb - 15 && r.zufrieden < RD.stammAb) || r.zufrieden < RD.veraergert + 8;
        if (lohnt && r.besuchBis <= s.woche && s.geld > 3000000) L.besuchen(s, k.name);
      });
    }
    // Essen: besser, solange genug Geld da ist (opts.essen = false: immer einfach)
    if (opts.essen !== false && opts.stil !== 'passiv') L.essenSetzen(s, s.geld > 8000000 ? 'gut' : s.geld > 2000000 ? 'ordentlich' : 'einfach');
    // Weitere Ausbauten: eins nach dem anderen, nur aus eigenem Geld mit Reserve (opts.investieren = false schaltet ab)
    if (opts.investieren !== false && opts.stil !== 'passiv' && s.kredit === 0) {
      var stand = L.ausbauStand(s), baut = Object.keys(stand).some(function (id) { return stand[id].bauBis != null; });
      var wunsch = ['verwaltung', 'tbuero', 'klasse', 'lehre', 'besucher', 'fertigung', 'pier', 'docks', 'kantine', 'sozial'].filter(function (id) {
        if (id === 'besucher' && opts.besucher === false) return false;
        if (id === 'lehre' && opts.lehre === false) return false;
        if (id === 'tbuero' && opts.forschen === false) return false;
        if (id === 'klasse' && opts.klasse === false) return false;
        var st = L.ausbauNaechste(s, id);
        return st && s.ruf >= st.ruf && (id !== 'sozial' || L.ausbauStufe(s, id) > 0);
      })[0];
      var W = wunsch && L.ausbauNaechste(s, wunsch);
      if (W && !baut && s.geld > W.kosten + 2500000 && (s.ruf < 55 || L.ausbauStufe(s, 'dockhalle2'))) L.ausbauen(s, wunsch);
    }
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
