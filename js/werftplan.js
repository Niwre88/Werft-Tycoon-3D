/* ==========================================================================
   Werft-Tycoon – Werftplan: Maße und Lage aller Gebäude, Straßen, Wege,
   Häuser, Schiffsformen und Fahrzeugteile. Zeichnet nichts, render-3d.js und
   render-3d-leben.js bauen daraus die 3D-Werft (WT.Werftplan.welt()).

   Koordinaten: x läuft von den Hallen zum Hafenbecken, y quer dazu, z nach
   oben. Boden z = 0, Wasserspiegel z = -8. Alle Schiffe liegen in x-Richtung.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var I;                     // Hilfen aus render.js

  var WZ = -8;                // Wasserspiegel
  var KAI = 620;              // Kaikante, dahinter das Hafenbecken
  var UFER = 1380;            // anderes Emsufer
  var HORIZONT = -260;        // auf der Linie x + y = HORIZONT liegt der Horizont
  var HALLEN = [
    { x0: 150, x1: KAI, y0: 0, y1: 120, h: 115, g: { x0: 175, x1: KAI - 4, y0: 18, y1: 102, t: 18 } },
    { x0: 150, x1: KAI, y0: 200, y1: 340, h: 135, g: { x0: 170, x1: KAI - 4, y0: 218, y1: 322, t: 22 } }
  ];
  var STRASSE = [160, 360];   // y der Fahrwege: zwischen den Hallen und Hauptstraße vor Halle 2
  var TOR_BREITE = 30;        // Einfahrt am landseitigen Ende jeder Dockhalle (Straßenseite)
  var STAPEL_X = 162.5;       // dort stehen die Blöcke für den Brückenkran bereit (vor der Dockgrube)
  var GASSE = 140;            // x des Wegs zwischen Sozialgebäude und Hallen
  var HINTEN = -30;           // y des Wegs hinter Halle 1 zum Pier
  var PIERWEG = 612;          // x des Wegs vom Wohngebiet zum Pier
  var STADT = -227, VORSTADT = 590;   // y der Wohnstraßen hinter und vor der Werft
  var TOR_X = -440;           // Werkstor an der Hauptstraße
  var GELAENDE = { x0: TOR_X, x1: KAI, y0: -40, y1: 560, knick: -150, ecke: 190 };   // links hinten (x < knick, y < ecke) ist Wiese
  var FERTIGUNG = { x0: -10, x1: 140, y0: 385, y1: 495, h: 58 };
  var SOZIAL = { x0: 0, x1: 120, y0: 215, y1: 300, h: 30 };
  var KANTINE = { x0: -10, x1: 110, y0: 40, y1: 140, h: 20 };
  var VERWALTUNG = { x0: -330, x1: -190, y0: 220, y1: 315, h: 52 };
  var TBUERO = { x0: -430, x1: -320, y0: 0, y1: 105, h: 38 };   // Technisches Büro (Ausbau), auf der Wiese hinten links
  var LEHRE = { x0: -135, x1: -35, y0: 222, y1: 298, h: 13 };    // Lehrwerkstatt (Ausbau), zwischen Verwaltung und Sozialgebäude
  var KLASSE = { x0: -420, x1: -350, y0: 215, y1: 285, h: 20 };   // Büro der Klassifikation (Ausbau), links neben der Verwaltung
  var BESUCHER = { x0: -650, x1: -530, y0: 392, y1: 462, h: 18 };   // Besucherzentrum (Ausbau), vor dem Werkstor an der Hauptstraße
  var CHRONIK = { x0: 465, x1: 565, y0: 694, y1: 734, h: 9 };    // Modellpavillon der Werftchronik, hinter dem Haus der Reedereien
  var REEDEREIEN = { x0: 455, x1: 570, y0: 616, y1: 680, h: 26 };   // Haus der Reedereien, an der Straße vor der Werft
  var PARKPLATZ = { x0: -425, x1: -235, y0: 395, y1: 545 };
  var LAGER = { x0: 180, x1: 340, y0: 395, y1: 455 };
  var STAHL = { x0: -170, x1: -60, y0: 395, y1: 485 };
  var CONTAINER = { x0: 535, x1: 595, y0: -192, y1: -152 };
  var PIER = { x0: 640, x1: 1060, y0: -150, y1: -126 };
  var PIER_X = 670;           // Heck der Schiffe am Pier
  var AUSSER = 2600;          // so weit fahren Schiffe zur Probefahrt hinaus
  var ROH = { rumpf: '#8c4a35', boden: '#7a3d2b', aufbau: '#95563f', schornstein: '#8c4a35', streifen: '#8c4a35', kuppel: '#95563f' };   // rotbraune Grundierung
  var AUTO = ['#b03a2e', '#2e5d8c', '#d9d9d9', '#2b2b2b', '#c9a227', '#4f7f4a', '#7a7f85', '#f2f2f2', '#6b3e8c'];

  // Straßen, Wege und Parkplätze als Rechtecke [x0, y0, x1, y1] (auch für die 3D-Ansicht)
  function strassen() {
    var H0 = HORIZONT;
    return [[H0 - STRASSE[1], STRASSE[1] - 11, KAI, STRASSE[1] + 11],
      [150, STRASSE[0] - 10, KAI, STRASSE[0] + 10],
      [GASSE - 8, HINTEN - 9, GASSE + 8, STRASSE[1]],
      [GASSE - 8, HINTEN - 9, PIERWEG + 8, HINTEN + 9],
      [PIERWEG - 8, STADT - 11, PIERWEG + 8, HINTEN + 9],
      [PIERWEG - 8, DEICH.y - 6, PIERWEG + 8, KANAL.y0 - 2],
      [PIERWEG - 8, KANAL.y1 + 2, PIERWEG + 8, STADT - 11],
      [H0 - STADT, STADT - 11, PIERWEG + 8, STADT + 11],
      [H0 - VORSTADT, VORSTADT - 10, KAI, VORSTADT + 10],
      [TOR_X - 48, 150, TOR_X - 32, VORSTADT],
      [PARKPLATZ.x0, PARKPLATZ.y0, PARKPLATZ.x1, PARKPLATZ.y1],
      [160, -124, 600, -52]
    ];
  }

  // Fester Zufallswert 0..1 zu einer Zahl: jedes Haus sieht bei jedem Bild gleich aus
  function zufall(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---------- Wohngebiet ---------------------------------------------------- */
  var WAND = ['#a1543f', '#8e4a38', '#b8643f', '#c9a66b', '#e6e1d6', '#d8cdb8', '#b9b6ae', '#7e4636'];
  var DACH = ['#9c4a3a', '#7b3b30', '#4a4f55', '#5e3a2c', '#3f4a52', '#8a5a3a'];
  var TUER = ['#2d5a3c', '#7b2d26', '#24476b', '#e9e5da', '#c9a227'];
  var haeuser = null;

  // Was im Ort je Wachstumsstufe dazukommt (ort = ab welcher Stufe, siehe data.js „ort“)
  var ORT_BAUTEN = [
    { art: 'strasse', ort: 2, r: [-1500, 710, 288, 730] }, { art: 'strasse', ort: 2, r: [272, 600, 288, 730] },
    { art: 'parkplatz', ort: 2, r: [300, 602, 420, 634] }, { art: 'markt', ort: 2, r: [300, 640, 420, 700] },
    { art: 'schule', ort: 3, r: [-780, -200, -610, -150] }, { art: 'sportplatz', ort: 3, r: [-780, -135, -610, -50] },
    { art: 'strasse', ort: 4, r: [-1500, 820, 288, 840] }, { art: 'strasse', ort: 4, r: [272, 730, 288, 840] },
    { art: 'kirche', ort: 4, r: [305, 750, 345, 805] }, { art: 'gemeinde', ort: 4, r: [365, 760, 440, 805] },
    { art: 'windrad', ort: 4, x: 180, y: -950 }, { art: 'windrad', ort: 4, x: 430, y: -1180 },
    { art: 'windrad', ort: 4, x: 210, y: -1450 }, { art: 'windrad', ort: 4, x: 470, y: -1720 }
  ];
  var ortFlaechen = [];   // Umriss je Häuserreihe für das Hinweisfenster

  // Häuser einmal anlegen: Reihen entlang der Straßen, jedes etwas anders.
  // Hinter dem früheren Horizont (Schrägansicht) und in neuen Reihen stehen Häuser erst ab Ortsstufe „ort“.
  function siedlungAnlegen() {
    haeuser = [];
    var n = 0;
    function reihe(x0, x1, y, d, ort) {
      var flaeche = { x0: x1, x1: x0, y0: y, y1: y + d + 14, ort: 9 };
      for (var x = x0; x < x1; n++) {
        var r = function (k) { return zufall(n * 13 + k); };
        var w = 30 + Math.floor(r(1) * 4) * 8, wahl = r(2), dd = d - Math.floor(r(5) * 3) * 4;
        if (x + w > x1) break;
        var art = wahl < 0.1 ? 'flach' : (wahl < 0.2 && w >= 46 ? 'block' : (r(3) < 0.5 ? 'giebelX' : 'giebelY'));
        var hs = { id: n, x: x, y: y + d - dd, w: w, d: dd, art: art, dh: 8 + r(6) * 6,
          h: art === 'block' ? 26 : (art === 'flach' || r(4) < 0.35 ? 9 : 17),
          wand: WAND[Math.floor(r(7) * WAND.length)], dach: DACH[Math.floor(r(8) * DACH.length)], tuer: TUER[Math.floor(r(9) * TUER.length)],
          schorn: art !== 'block' && r(10) < 0.6, garten: art !== 'block', baum: r(11) < 0.55,
          auto: r(12) < 0.5 ? AUTO[Math.floor(r(13) * AUTO.length)] : null };
        hs.ort = Math.max(ort || 0, hs.x + hs.y + (w + dd) / 2 > HORIZONT + 40 ? 0 : 1);
        haeuser.push(hs);
        flaeche.x0 = Math.min(flaeche.x0, x - 8); flaeche.x1 = Math.max(flaeche.x1, x + w + 8); flaeche.ort = Math.min(flaeche.ort, hs.ort);
        x += w + 24 + Math.floor(r(14) * 3) * 8;
      }
      ortFlaechen.push(flaeche);
    }
    reihe(110, 530, -382, 38);    // hinterste Reihe, nördlich vom Kanal
    reihe(10, 590, -298, 38);     // an der Straße, Nordseite
    reihe(10, 515, -201, 34);     // Südseite, Gärten zur Werft
    reihe(-860, 260, 618, 36);    // vor der Werft
    reihe(-560, 10, -298, 38, 1);         // Ort wächst: Kanalstraße nach Westen
    reihe(-560, 0, -201, 34, 1);
    reihe(-1500, -870, 618, 36, 1);       // Vorstadt nach Westen
    reihe(-1450, 250, 745, 36, 2);        // Neubaugebiet am Acker
    reihe(-1500, -600, -298, 38, 3);      // Kanalstraße, weiter draußen
    reihe(-1500, -800, -201, 34, 3);
    reihe(-1450, 250, 855, 36, 4);        // zweites Neubaugebiet
    // zwei Bauernhöfe zwischen den Feldern: lang, flach, großes Dach
    [[250, -470], [436, -585]].forEach(function (q, i) {
      haeuser.push({ id: 900 + i, x: q[0], y: q[1], w: 34, d: 62, art: 'giebelY', h: 10, dh: 20, wand: '#8e4a38', dach: i ? '#4a4f55' : '#9c4a3a',
        tuer: '#2d5a3c', schorn: true, garten: false, baum: true, auto: i ? null : '#4f7f4a' });
    });
    haeuser.sort(function (a, b) { return (a.x + a.y + (a.w + a.d) / 2) - (b.x + b.y + (b.w + b.d) / 2); });
  }

  /* ---------- Fehnkanal, Schleuse, Klappbrücke, Deich ------------------------ */
  // Vorbild: Papenburgs Kanäle mit Klappbrücken und verankerten Schiffsnachbauten (RECHERCHE.md, „Stadtbild“)
  var KANAL = { y0: -326, y1: -310, x0: 70, tore: [556, 594] };
  var DEICH = { x0: 545, k0: 578, k1: 590, x1: 618, y: -345, h: 7 };

  // Schafe auf dem Deich und der Weide neben der Werft
  var SCHAFE = [];
  (function () {
    for (var i = 0; i < 9; i++) SCHAFE.push({ x: DEICH.x0 + 8 + (i * 37) % (DEICH.x1 - DEICH.x0 - 14), y: -380 - i * 46, p: i * 1.7 });
    for (var k = 0; k < 11; k++) {   // Weide neben der Werft, nur der Teil vor dem Horizont
      var x = -300 + (k * 47) % 135, ymin = Math.max(-205 - x, -30);
      SCHAFE.push({ x: x, y: ymin + (k * 71) % 100 / 100 * (108 - ymin), p: k * 2.3, weide: true });
    }
  })();
  function schafHoehe(s) {
    if (s.weide) return 0;
    var D = DEICH;
    if (s.x < D.k0) return D.h * (s.x - D.x0) / (D.k0 - D.x0);
    if (s.x > D.k1) return D.h * (D.x1 - s.x) / (D.x1 - D.k1);
    return D.h;
  }

  /* ---------- Bojen und Möwen ---------------------------------------------- */
  // Fahrwasser der Ems: grüne spitze Tonnen am Werftufer, rote stumpfe am anderen Ufer
  var BOJEN = [];
  (function () { for (var y = -1000; y < 500; y += 250) BOJEN.push({ x: 1095, y: y, gruen: true }, { x: 1345, y: y + 125, gruen: false }); })();
  // Möwen kreisen über Pier und Fluss, im Sturm bleiben sie am Boden
  var MOEWEN = [[820, -170, 60, 70], [700, -120, 40, 55], [1000, -60, 80, 85], [1180, -320, 70, 65], [900, 120, 50, 75], [640, -330, 35, 50]];

  // Autos auf den Wohnstraßen: erster bzw. letzter Punkt liegt am Horizont (die 3D-Ansicht verlängert ihn)
  var STADT_WEGE = [
    { weg: [[HORIZONT - STADT + 4, STADT + 5], [PIERWEG + 3, STADT + 5], [PIERWEG + 3, -80]], v: 34, versatz: 0 },
    { weg: [[HORIZONT - STADT + 4, STADT + 5], [PIERWEG + 3, STADT + 5], [PIERWEG + 3, -80]], v: 30, versatz: 520 },
    { weg: [[PIERWEG - 3, -80], [PIERWEG - 3, STADT - 5], [HORIZONT - STADT + 4, STADT - 5]], v: 32, versatz: 260 },
    { weg: [[PIERWEG - 3, -80], [PIERWEG - 3, STADT - 5], [HORIZONT - STADT + 4, STADT - 5]], v: 36, versatz: 720 }
  ];
  var VORSTADT_WEGE = [
    { weg: [[HORIZONT - VORSTADT + 4, VORSTADT - 5], [KAI - 10, VORSTADT - 5]], v: 30, versatz: 300 },
    { weg: [[KAI - 10, VORSTADT + 5], [HORIZONT - VORSTADT + 4, VORSTADT + 5]], v: 34, versatz: 100 }
  ];

  /* ---------- Schiffsverkehr auf der Ems ------------------------------------ */
  var VERKEHR = [
    { art: 'kies', x: 1140, v: -20, y: -200 },
    { art: 'container', x: 1262, v: 16, y: -900 },
    { art: 'segel', x: 1330, v: -7, y: -600 },
    { art: 'motorboot', x: 1205, v: 46, y: -400 }
  ];
  var BOOTE = {
    kies: { L: 130, teile: [[-65, -11, 0, 65, 11, 7, '#24384f', '#3b3f44'], [-50, -9, 7, 44, 9, 12, '#6b5a3a', '#7d6a48'],
      [-63, -8, 7, -50, 8, 17, '#e9e5da'], [-61, -7, 17, -52, 7, 21, '#2c3e50', '#e9e5da']] },
    container: { L: 140, teile: (function () {
      var t = [[-70, -11, 0, 70, 11, 7, '#3b2626', '#3b3f44']], f = ['#b03a2e', '#2e6f9e', '#c9a227', '#4f7f4a', '#d9d9d9', '#7a3b8c', '#c8662e'];
      for (var k = 0; k < 7; k++) {
        var u = -52 + k * 16;
        t.push([u, -10, 7, u + 15, -0.5, 15, f[k % 7]], [u, 0.5, 7, u + 15, 10, 15, f[(k + 3) % 7]]);
        if (k % 3 !== 1) t.push([u, -10, 15, u + 15, -0.5, 23, f[(k + 5) % 7]]);
      }
      return t.concat([[-68, -8, 7, -56, 8, 20, '#e9e5da'], [-66, -7, 20, -58, 7, 24, '#2c3e50', '#e9e5da']]);
    })() },
    segel: { L: 26, teile: [[-12, -4, 0, 12, 4, 3, '#f4f4f4', '#d8c9a8'], [-4, -2.5, 3, 4, 2.5, 5.5, '#e0ddd5']] },
    motorboot: { L: 16, teile: [[-8, -3.5, 0, 8, 3.5, 2.6, '#f4f4f4', '#e9e5da'], [-3, -2.6, 2.6, 2, 2.6, 5.4, '#2c3e50', '#f4f4f4']] }
  };

  /* ---------- Fahrzeuge ------------------------------------------------------ */
  // Fahrzeug-Koordinaten: u zeigt nach vorn, v quer dazu. f = { x, y, z, ach: 'x' oder 'y', s: 1 oder -1 }
  // Teile als Kästen [u0, v0, z0, u1, v1, z1, farbe, dach], von hinten nach vorn gezeichnet
  function raeder(u, v, r) { return [[u[0] - r, -v - 1.5, 0, u[0] + r, -v, r * 1.4, '#1d1f22'], [u[0] - r, v, 0, u[0] + r, v + 1.5, r * 1.4, '#1d1f22'], [u[1] - r, -v - 1.5, 0, u[1] + r, -v, r * 1.4, '#1d1f22'], [u[1] - r, v, 0, u[1] + r, v + 1.5, r * 1.4, '#1d1f22']]; }

  // Gabelstapler mit Fahrerschutzdach, Hubmast und Gabeln. last: Farbe der Ladung oder null
  function staplerTeile(last) {
    var gabel = last ? 3 : 1.5, dunkel = '#2a2a2a';
    var L = raeder([-4, 5], 4.5, 2).concat([
      [-8, -4.5, 2, 7, 4.5, 7, '#e8a317', '#f0b52a'], [-9.5, -4.5, 2, -6, 4.5, 9.5, '#3a3f44'],
      [7, -3.5, 1, 8.5, 3.5, 18, '#4a4f55'], [8.5, -3, gabel, 17, 3, gabel + 0.8, '#5a5f64'],
      [-4, -4.2, 7, -3.3, -3.5, 15.5, dunkel], [-4, 3.5, 7, -3.3, 4.2, 15.5, dunkel], [3, -4.2, 7, 3.7, -3.5, 15.5, dunkel], [3, 3.5, 7, 3.7, 4.2, 15.5, dunkel],
      [-4.5, -4.5, 15.5, 4, 4.5, 16.3, dunkel]]);
    if (last) L.push([9, -4.5, gabel + 0.8, 17, 4.5, gabel + 5, last, I.mischenHex(last, '#ffffff', 0.25)]);
    return L;
  }
  // Selbstfahrender Schwerlasttransporter mit vielen Rädern, bringt Blöcke in die Halle
  function blockwagenTeile(block) {
    var L = [];
    for (var u = -20; u <= 20; u += 8) L.push([u - 2.5, -10, 0, u + 2.5, -7.5, 3.5, '#1d1f22'], [u - 2.5, 7.5, 0, u + 2.5, 10, 3.5, '#1d1f22']);
    L.push([-24, -9.5, 2.5, 24, 9.5, 6, '#3c4650', '#56616c'], [24, -6, 2.5, 29, 6, 11, '#e0b020', '#e9c449']);
    if (block) L.push([-19, -9.5, 6, 19, 9.5, 24, '#8b7262', '#a08676']);
    return L;
  }
  // Lastwagen. ladung: 'stahl', 'container' oder null
  function lkwTeile(farbe, ladung) {
    var L = raeder([-14, 24], 6, 2.6).concat([[-24, -6, 3, 20, 6, 5.5, '#4a4f55'], [21, -6.5, 2.5, 31, 6.5, 16, farbe, I.mischenHex(farbe, '#ffffff', 0.2)],
      [30.6, -5.5, 9.5, 31.3, 5.5, 14.5, '#2c3e50']]);
    if (ladung === 'stahl') L.push([-22, -5.5, 5.5, 18, 5.5, 10, '#6f777e', '#9aa3aa']);
    if (ladung === 'container') L.push([-23, -6, 5.5, 19, 6, 21, '#2e6f9e', '#3f86b8']);
    return L;
  }
  // Auto. einfach: geparkt, ohne Räder (spart Rechenzeit)
  function pkwTeile(farbe, einfach) {
    var hell2 = I.mischenHex(farbe, '#ffffff', 0.2);
    var L = [[-9, -4, 1.5, 9, 4, 5.2, farbe, hell2], [-5, -3.6, 5.2, 4, 3.6, 8.2, '#2c3e50'], [-4.6, -3.6, 8.2, 3.4, 3.6, 9, farbe, hell2]];
    return einfach ? L : raeder([-5.5, 5.5], 4, 1.8).concat(L);
  }

  /* ---------- Wege: Fahrzeuge und Leute pendeln auf festen Strecken -------- */
  function wegLaenge(w) {
    var l = 0;
    for (var i = 1; i < w.length; i++) l += Math.abs(w[i][0] - w[i - 1][0]) + Math.abs(w[i][1] - w[i - 1][1]);
    return l;
  }
  // Punkt nach der Strecke d, dazu die Fahrtrichtung (Achse und Vorzeichen). Alle Stücke laufen parallel zu x oder y.
  function wegPunkt(w, d) {
    for (var i = 1; i < w.length; i++) {
      var a = w[i - 1], b = w[i], l = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      if (d <= l || i === w.length - 1) {
        var q = l ? I.klemm(d / l, 0, 1) : 0, ach = b[0] !== a[0] ? 'x' : 'y';
        return { x: a[0] + (b[0] - a[0]) * q, y: a[1] + (b[1] - a[1]) * q, ach: ach, s: ach === 'x' ? Math.sign(b[0] - a[0]) : Math.sign(b[1] - a[1]) };
      }
      d -= l;
    }
  }
  // Hinfahrt (beladen), Pause am Ziel, Rückfahrt, Pause daheim. pausen = [daheim, am Ziel]
  function pendel(w, t, v, pausen) {
    var L = wegLaenge(w), fahr = L / v, u = t % (2 * fahr + pausen[0] + pausen[1]), p;
    if (u < fahr) { p = wegPunkt(w, u * v); p.hin = true; p.faehrt = true; }
    else if (u < fahr + pausen[1]) { p = wegPunkt(w, L); p.hin = true; }
    else if (u < 2 * fahr + pausen[1]) { p = wegPunkt(w, L - (u - fahr - pausen[1]) * v); p.s = -p.s; p.faehrt = true; }
    else p = wegPunkt(w, 0);
    return p;
  }

  /* ---------- Schiffe ----------------------------------------------------- */
  /* Schiffsformen: Bruchteile von Länge (x) und Rumpfhöhe (y, nach oben). Heck links, Bug rechts.
     Aufbauten: fenster = Fensterreihe, bullaugen = runde Fenster, luken = Lüftungsöffnungen in Reihen.
     breite = Breite im Verhältnis zur Länge (Standard 0,155). */
  var FORMEN = {
    hafenschlepper: {
      L: 95, H: 34, tiefgang: 0.5, oben: 3.0, breite: 0.3,
      rumpf: [[0, 0.95], [0.03, 0.5], [0.1, 0.12], [0.2, 0], [0.78, 0], [0.92, 0.35], [1.0, 1.25]],
      deck: [[0.97, 1.2], [0.7, 1.05], [0.03, 1.0]],
      aufbauten: [
        { x0: 0.46, x1: 0.78, y0: 1.0, y1: 1.55, ab: 0.1, bullaugen: 4 },
        { x0: 0.54, x1: 0.74, y0: 1.55, y1: 2.1, ab: 0.4, fenster: 4 }
      ],
      schornstein: { x0: 0.36, x1: 0.44, y0: 1.0, y1: 2.0, ab: 0.3 },
      mast: { x: 0.64, y0: 2.1, y1: 2.7 },
      farben: { rumpf: '#c8402e', boden: '#2b2b2b', aufbau: '#f4f4f0', schornstein: '#d9a42b', streifen: '#f4f4f0' }
    },
    tiertransporter: {
      L: 290, H: 56, tiefgang: 0.45, oben: 3.1,
      rumpf: [[0, 1.05], [0.02, 0.5], [0.06, 0.12], [0.12, 0], [0.86, 0], [0.95, 0.3], [1.0, 1.12]],
      deck: [[0.97, 1.08], [0.9, 1.0], [0.03, 1.0]],
      aufbauten: [
        { x0: 0.2, x1: 0.88, y0: 1.0, y1: 1.95, ab: 0.05, reihen: 3, luken: 16 },
        { x0: 0.04, x1: 0.2, y0: 1.0, y1: 2.0, ab: 0.3, bullaugen: 3 },
        { x0: 0.05, x1: 0.19, y0: 2.0, y1: 2.45, ab: 0.6, fenster: 3 }
      ],
      schornstein: { x0: 0.08, x1: 0.13, y0: 2.45, y1: 2.85, ab: 0.6 },
      mast: { x: 0.16, y0: 2.45, y1: 3.0 },
      farben: { rumpf: '#2d5a3d', boden: '#8f2e22', aufbau: '#f0ede4', schornstein: '#d9a42b', streifen: '#f0ede4' }
    },
    faehre: {
      L: 360, H: 58, tiefgang: 0.4, oben: 3.3,
      rumpf: [[0, 1.1], [0.01, 0.45], [0.05, 0.1], [0.1, 0], [0.84, 0], [0.94, 0.25], [1.0, 1.2]],
      deck: [[0.96, 1.12], [0.9, 1.05], [0.02, 1.05]],
      aufbauten: [
        { x0: 0.06, x1: 0.88, y0: 1.05, y1: 1.7, ab: 0.05, reihen: 1, luken: 22 },
        { x0: 0.12, x1: 0.86, y0: 1.7, y1: 2.35, ab: 0.3, fenster: 12 },
        { x0: 0.5, x1: 0.82, y0: 2.35, y1: 2.8, ab: 0.6, fenster: 6 }
      ],
      schornstein: { x0: 0.2, x1: 0.3, y0: 2.35, y1: 3.05, ab: 0.3 },
      mast: { x: 0.7, y0: 2.8, y1: 3.25 },
      farben: { rumpf: '#1f3f6b', boden: '#9e3121', aufbau: '#f6f4ee', schornstein: '#2f8fbf', streifen: '#2f8fbf' }
    },
    gastanker: {
      L: 400, H: 60, tiefgang: 0.5, oben: 3.1,
      rumpf: [[0, 1.05], [0.01, 0.5], [0.05, 0.12], [0.1, 0], [0.88, 0], [0.96, 0.3], [1.0, 1.12]],
      deck: [[0.98, 1.08], [0.9, 1.0], [0.02, 1.0]],
      aufbauten: [
        { x0: 0.03, x1: 0.17, y0: 1.0, y1: 1.8, ab: 0.05, bullaugen: 3 },
        { x0: 0.04, x1: 0.16, y0: 1.8, y1: 2.5, ab: 0.4, fenster: 3 }
      ],
      kuppeln: [0.3, 0.47, 0.64, 0.81],   // Ladetanks als Kuppeln an Deck
      schornstein: { x0: 0.05, x1: 0.1, y0: 2.5, y1: 2.95, ab: 0.4 },
      mast: { x: 0.13, y0: 2.5, y1: 3.0 },
      farben: { rumpf: '#3b4752', boden: '#9e3121', aufbau: '#f1ede2', schornstein: '#c8402e', streifen: '#f1ede2', kuppel: '#e9e6dd' }
    },
    kreuzfahrtschiff: {
      L: 420, H: 58, tiefgang: 0.45, oben: 4.7, breite: 0.17,
      rumpf: [[0, 1.15], [0.01, 0.5], [0.05, 0.1], [0.1, 0], [0.86, 0], [0.95, 0.3], [1.0, 1.25]],
      deck: [[0.97, 1.18], [0.9, 1.1], [0.02, 1.1]],
      aufbauten: [
        { x0: 0.03, x1: 0.93, y0: 1.1, y1: 1.75, ab: 0.05, reihen: 2, luken: 30 },
        { x0: 0.05, x1: 0.9, y0: 1.75, y1: 2.45, ab: 0.2, fenster: 26 },
        { x0: 0.07, x1: 0.88, y0: 2.45, y1: 3.15, ab: 0.35, fenster: 24 },
        { x0: 0.1, x1: 0.86, y0: 3.15, y1: 3.75, ab: 0.5, fenster: 20 },
        { x0: 0.62, x1: 0.84, y0: 3.75, y1: 4.15, ab: 0.7, fenster: 6 }
      ],
      schornstein: { x0: 0.26, x1: 0.36, y0: 3.75, y1: 4.45, ab: 0.6 },
      mast: { x: 0.74, y0: 4.15, y1: 4.6 },
      farben: { rumpf: '#f4f2ec', boden: '#9e3121', aufbau: '#f8f7f2', schornstein: '#1f6f9f', streifen: '#1f6f9f' }
    },
    grosskreuzer: {   // nur im freien Spiel: länger, ein Deck mehr, dunkler Rumpf
      L: 450, H: 66, tiefgang: 0.42, oben: 5.2, breite: 0.17,
      rumpf: [[0, 1.15], [0.01, 0.5], [0.05, 0.1], [0.1, 0], [0.86, 0], [0.95, 0.3], [1.0, 1.25]],
      deck: [[0.97, 1.18], [0.9, 1.1], [0.02, 1.1]],
      aufbauten: [
        { x0: 0.03, x1: 0.93, y0: 1.1, y1: 1.7, ab: 0.05, reihen: 2, luken: 32 },
        { x0: 0.05, x1: 0.91, y0: 1.7, y1: 2.3, ab: 0.2, fenster: 28 },
        { x0: 0.06, x1: 0.89, y0: 2.3, y1: 2.9, ab: 0.3, fenster: 26 },
        { x0: 0.08, x1: 0.87, y0: 2.9, y1: 3.5, ab: 0.4, fenster: 24 },
        { x0: 0.11, x1: 0.85, y0: 3.5, y1: 4.05, ab: 0.5, fenster: 20 },
        { x0: 0.62, x1: 0.83, y0: 4.05, y1: 4.45, ab: 0.7, fenster: 6 }
      ],
      schornstein: { x0: 0.24, x1: 0.34, y0: 4.05, y1: 4.8, ab: 0.6 },
      mast: { x: 0.73, y0: 4.45, y1: 4.95 },
      farben: { rumpf: '#1f3550', boden: '#9e3121', aufbau: '#f8f7f2', schornstein: '#d9a42b', streifen: '#d9a42b' }
    }
  };
  function form(typ) { return FORMEN[typ] || FORMEN.tiertransporter; }
  // Rumpf von oben gesehen: halbe Breite (0..1) entlang der Länge u (0 = Heck, 1 = Bug)
  var PROFIL = [[0, 0.8], [0.05, 0.97], [0.12, 1], [0.7, 1], [0.84, 0.86], [0.94, 0.48], [1, 0]];
  function breiteOben(u) {
    for (var i = 1; i < PROFIL.length; i++) {
      if (u <= PROFIL[i][0]) {
        var a = PROFIL[i - 1], b = PROFIL[i], q = (u - a[0]) / (b[0] - a[0]);
        q = q * q * (3 - 2 * q);   // weich ineinander übergehen: geschwungene Wasserlinie ohne Knicke
        return a[1] + (b[1] - a[1]) * q;
      }
    }
    return 0;
  }
  // tau: 0 = Kiel, 1 = Deck. Unten ist der Rumpf schmaler, Heck und Bug laufen zu.
  // Runde Kimm: unten flach, zur Bordwand hin rund (Viertelkreis statt gerader Schräge)
  function breite(u, tau) {
    var oben = breiteOben(u);
    var unten = oben * 0.72 * I.klemm(u / 0.12, 0, 1) * I.klemm((0.97 - u) / 0.12, 0, 1);
    var b = unten + (oben - unten) * Math.sqrt(Math.sin(Math.min(1, tau * 1.6) * Math.PI / 2));
    return Math.max(b, wulst(u, tau) * 0.11);
  }
  // Bugwulst: runde Nase unter Wasser, vorn über den Steven hinaus (Anteil an der Höhe tau)
  function wulst(u, tau) {
    var hoehe = Math.exp(-Math.pow((tau - 0.2) / 0.13, 2)), q = (u - 0.9) / 0.1;
    return u < 0.9 ? 0 : hoehe * Math.sqrt(Math.max(0, 1 - q * q * q * q));
  }
  // Verschiebung nach vorn (Anteil der Länge): geneigter Vorsteven oben, Bugwulst unten
  function vorbau(u, tau) {
    var bug = I.klemm((u - 0.84) / 0.16, 0, 1);
    return bug * bug * (tau * 0.04 + Math.exp(-Math.pow((tau - 0.2) / 0.13, 2)) * 0.035);
  }

  function masse(typ, x, y, zk) {
    var f = form(typ), L = f.L * 0.95, hd = f.H * 0.8, deck = f.deck[f.deck.length - 1][1];
    return { f: f, typ: typ, x: x, y: y, zk: zk, L: L, B: L * (f.breite || 0.155), hd: hd, top: deck * hd, tw: f.tiefgang / deck * 0.6 };
  }
  function kielSchwimmend(m) { return WZ - m.tw * m.top; }

  /* ---------- Leben auf der Werft: Fahrzeuge, Fußgänger, Laternen ---------- */
  var WEGE = {
    stahl: [[HORIZONT - 355 + 2, 355], [-105, 355]],
    pier: [[HORIZONT - 355 + 2, 355], [GASSE, 355], [GASSE, HINTEN], [PIERWEG, HINTEN], [PIERWEG, -112]],
    stapler: [[-115, 505], [155, 505], [155, 440]],
    pierStapler: [[570, -140], [845, -140]],
    // Blocktransporter: vom Blocklager durch die Einfahrt an der Straßenseite in die Dockhalle
    block0: [[205, 384], [205, 366], [GASSE, 366], [GASSE, 160], [150 + TOR_BREITE / 2, 160], [150 + TOR_BREITE / 2, 128]],
    block1: [[300, 384], [300, 366], [150 + TOR_BREITE / 2, 366], [150 + TOR_BREITE / 2, 334]]
  };
  var GAENGE = [
    [[125, 262], [GASSE, 262], [GASSE, 168], [330, 168]],
    [[125, 280], [GASSE, 280], [GASSE, 374], [150, 374], [150, 412]],
    [[125, 245], [GASSE, 245], [GASSE, HINTEN + 12], [PIERWEG - 14, HINTEN + 12], [PIERWEG - 14, -136], [720, -136]],
    [[-262, 322], [-262, 344], [GASSE - 12, 344], [GASSE - 12, 296], [122, 296]],
    [[113, 95], [GASSE, 95], [GASSE, 172], [260, 172]],
    [[125, 270], [GASSE + 6, 270], [GASSE + 6, HINTEN + 6], [420, HINTEN + 6]],
    [[-380, 380], [-380, 344], [-280, 344]]
  ];
  var GANG_HELM = ['stahl', 'elektro', 'maschine', 'technik', 'stahl', 'innenausbau', null];   // null: Büro, ohne Helm
  var LATERNEN = [[-400, 346], [-250, 346], [-100, 346], [60, 346], [230, 376], [400, 376], [560, 376],
    [128, 190], [128, 25], [300, HINTEN - 12], [480, HINTEN - 12], [600, -100], [-330, 390], [-330, 550]];

  /* ---------- Ausrüstungspier mit Kaikränen --------------------------------- */
  // Kran 2 kommt mit Dockhalle 2 dazu und bedient das äußere Schiff im Päckchen
  var KRAENE = [
    { x: 900, y: -141, h: 250, kai: 0, farbe: '#2f6fb0', dunkel: '#1d4a78', w0: 1.75 },
    { x: 760, y: -141, h: 225, kai: 1, farbe: '#c0392b', dunkel: '#7d2318', w0: 1.4 }
  ];
  var SCHWERLAST = { x: 1035, y: -141, h: 275, kai: 0, farbe: '#e0b020', dunkel: '#9a7a12', w0: 2.1 };   // Ausbau Pier, Stufe 1
  function kraeneVon(s) {
    var k = s.docks.length > 1 ? KRAENE : KRAENE.slice(0, 1);
    return WT.Logic.ausbauStufe(s, 'pier') ? k.concat([SCHWERLAST]) : k;
  }

  /* ---------- Schiffe im Hafen: Bewegung ----------------------------------- */
  function amPier(p) { return p.phase !== 'planung' && WT.Logic.ablaufIndex(p.phase) < 0; }

  // Liegeplatz quer zum Pier: Platz 2 liegt im Päckchen außen am ersten Schiff
  function liegeY(s, p) {
    var B = masse(p.typ, 0, 0, 0).B, y = PIER.y1 + 4 + B / 2;
    if (p.kai === 1 && p.phase !== 'probefahrt') {
      var q = s.projekte.filter(function (x) { return x !== p && x.kai === 0 && amPier(x) && x.phase !== 'probefahrt'; })[0];
      if (q) y = PIER.y1 + 4 + masse(q.typ, 0, 0, 0).B + 8 + B / 2;
    }
    return y;
  }

  /* ---------- Schnittstelle --------------------------------------------- */
  function welt() {
    I = I || WT.Render.intern;
    if (!haeuser) siedlungAnlegen();
    return { WZ: WZ, KAI: KAI, UFER: UFER, GASSE: GASSE, HALLEN: HALLEN, GELAENDE: GELAENDE, TOR_X: TOR_X, FERTIGUNG: FERTIGUNG,
      SOZIAL: SOZIAL, KANTINE: KANTINE, VERWALTUNG: VERWALTUNG, TBUERO: TBUERO, KLASSE: KLASSE, LEHRE: LEHRE, REEDEREIEN: REEDEREIEN, CHRONIK: CHRONIK, BESUCHER: BESUCHER, LAGER: LAGER, STAHL: STAHL, CONTAINER: CONTAINER,
      PIER: PIER, PIER_X: PIER_X, AUSSER: AUSSER, KRAENE: KRAENE, KANAL: KANAL, DEICH: DEICH, VORSTADT: VORSTADT,
      PARKPLATZ: PARKPLATZ, ROH: ROH, haeuser: haeuser, ORT_BAUTEN: ORT_BAUTEN, AUTO_FARBEN: AUTO, ortFlaechen: ortFlaechen, strassen: strassen(), masse: masse, breite: breite, kielSchwimmend: kielSchwimmend,
      liegeY: liegeY, amPier: amPier, kraeneVon: kraeneVon,
      // für Fahrzeuge, Leute und Verkehr (render-3d-leben.js)
      HORIZONT: HORIZONT, STADT: STADT, TOR_BREITE: TOR_BREITE, STAPEL_X: STAPEL_X, PIERWEG: PIERWEG, WEGE: WEGE, GAENGE: GAENGE, GANG_HELM: GANG_HELM, LATERNEN: LATERNEN,
      STADT_WEGE: STADT_WEGE, VORSTADT_WEGE: VORSTADT_WEGE, SCHAFE: SCHAFE, MOEWEN: MOEWEN, BOJEN: BOJEN, VERKEHR: VERKEHR,
      vorbau: vorbau, BOOTE: BOOTE, AUTO: AUTO, schafHoehe: schafHoehe, wegLaenge: wegLaenge, wegPunkt: wegPunkt, pendel: pendel,
      staplerTeile: staplerTeile, blockwagenTeile: blockwagenTeile, lkwTeile: lkwTeile, pkwTeile: pkwTeile };
  }

  WT.Werftplan = { welt: welt };
})(typeof window !== 'undefined' ? window : globalThis);
