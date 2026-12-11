/* ==========================================================================
   Werft-Tycoon – Schrägansicht (isometrisch, schräg von oben). Liest nur den
   Spielstand. Himmel, Partikel, Wetter, Licht und Figuren kommen aus render.js.

   Welt-Koordinaten: x läuft von den Hallen zum Hafenbecken (im Bild nach
   rechts unten), y quer dazu (nach links unten), z nach oben.
   Boden z = 0, Wasserspiegel z = -8. Alle Schiffe liegen in x-Richtung.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var I, ctx, R;              // Hilfen aus render.js, Zeichenfläche, Bildrahmen
  var K = 1, OX = 0, OY = 0;  // Maßstab und Verschiebung der Projektion
  var C = 0.42;               // wie steil wir von oben schauen (0,5 wäre klassisch isometrisch)
  var BLICK = [1, 1, 2 * C];  // Richtung zum Betrachter: nur Flächen, die dorthin zeigen, sind sichtbar
  var spiegel = false;        // true: alles als Spiegelbild im Wasser zeichnen
  var sonne = [0.5, 0.3, 0.8], hell = 1, zt = null;

  var WZ = -8;                // Wasserspiegel
  var KAI = 620;              // Kaikante, dahinter das Hafenbecken
  var UFER = 1380;            // anderes Emsufer
  var HORIZONT = -260;        // auf der Linie x + y = HORIZONT liegt der Horizont
  var HALLEN = [
    { x0: 150, x1: KAI, y0: 0, y1: 120, h: 115, g: { x0: 175, x1: KAI - 4, y0: 18, y1: 102, t: 18 } },
    { x0: 150, x1: KAI, y0: 200, y1: 340, h: 135, g: { x0: 170, x1: KAI - 4, y0: 218, y1: 322, t: 22 } }
  ];
  var STRASSE = [160, 360];   // y der Fahrwege: zwischen den Hallen und Hauptstraße vor Halle 2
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
  var PARKPLATZ = { x0: -425, x1: -235, y0: 395, y1: 545 };
  var LAGER = { x0: 180, x1: 340, y0: 395, y1: 455 };
  var STAHL = { x0: -170, x1: -60, y0: 395, y1: 485 };
  var CONTAINER = { x0: 535, x1: 595, y0: -192, y1: -152 };
  var PIER = { x0: 640, x1: 1060, y0: -150, y1: -126 };
  var PIER_X = 670;           // Heck der Schiffe am Pier
  var AUSSER = 2600;          // so weit fahren Schiffe zur Probefahrt hinaus
  var ROH = { rumpf: '#8b7262', boden: '#7a5f52', aufbau: '#a29384', schornstein: '#8b7262', streifen: '#8b7262', kuppel: '#a29384' };
  var AUTO = ['#b03a2e', '#2e5d8c', '#d9d9d9', '#2b2b2b', '#c9a227', '#4f7f4a', '#7a7f85', '#f2f2f2', '#6b3e8c'];
  var schiffe = {}, geister = [], wolkenSchatten = [];
  var zTag = null, dA = 0, letzteAnimT = 0, leute = 0, winter = false;   // Tageszeit, Spielzeit seit dem letzten Bild, Belegschaft
  var zonen = [], hallenUmriss = [], markiert = null, beweglich = [], torOffen = false, torWinkel = 0;

  /* ---------- Projektion ------------------------------------------------- */
  function P(x, y, z) {
    z = z || 0;
    if (spiegel) z = 2 * WZ - z;
    return [OX + (x - y) * K, OY + ((x + y) * C - z) * K];
  }

  // Maßstab so wählen, dass Hallen, Fertigung und Pier mit großem Schiff ins Bild passen
  function einpassen() {
    R = I.rahmen();
    var pkt = [[-10, 495, 0], [150, 0, 130], [KAI, 340, 0], [1075, -90, 0], [1075, -150, 0], [340, 455, 0]];
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    pkt.forEach(function (p) {
      var sx = p[0] - p[1], sy = (p[0] + p[1]) * C - p[2];
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    });
    var oben = 92;   // Platz für Himmel und Horizont
    K0 = Math.min((R.W - 40) / (x1 - x0), (R.H - oben - 24) / (y1 - y0));
    OX0 = (R.LI + R.RE) / 2 - (x0 + x1) / 2 * K0;
    OY0 = Math.max(oben, (R.H - (y1 - y0) * K0) / 2 + 10) - y0 * K0;
    // Kamera: Bildpunkt (fx, fy) des Grundbilds steht in der Bildmitte, um z vergrößert
    var mx = (R.LI + R.RE) / 2, my = R.H / 2;
    if (kam.fx === null) { kam.fx = kam.zfx = mx; kam.fy = kam.zfy = my; }
    begrenzen();
    K = K0 * kam.z;
    OX = mx + (OX0 - kam.fx) * kam.z;
    OY = my + (OY0 - kam.fy) * kam.z;
  }

  /* ---------- Kamera: Zoom und Verschieben ------------------------------- */
  // Alles in Punkten des Grundbilds (Zoom 1). z/fx/fy ist der Stand, zz/zfx/zfy das Ziel, das weich angefahren wird.
  var K0, OX0, OY0, ZOOM_MAX = 4;
  var kam = { z: 1, fx: null, fy: null, zz: 1, zfx: null, zfy: null, vorher: null, selbst: false };
  // Nie über den Bildrand hinaus schieben
  function begrenzen() {
    if (!R || kam.fx === null) return;
    [['z', 'fx', 'fy'], ['zz', 'zfx', 'zfy']].forEach(function (n) {
      var hw = R.W / 2 / kam[n[0]], hh = R.H / 2 / kam[n[0]];
      kam[n[1]] = I.klemm(kam[n[1]], R.LI + hw, R.RE - hw);
      kam[n[2]] = I.klemm(kam[n[2]], hh, R.H - hh);
    });
  }
  function kameraBewegen(dt) {
    if (kam.fx === null) return;   // erstes Bild: einpassen setzt den Anfang
    var k = 1 - Math.exp(-dt * 9);
    ['z', 'fx', 'fy'].forEach(function (n) {
      var ziel = kam[n === 'z' ? 'zz' : 'z' + n];
      kam[n] += (ziel - kam[n]) * k;
      if (Math.abs(ziel - kam[n]) < (n === 'z' ? 0.002 : 0.2)) kam[n] = ziel;   // einrasten, damit der Zwischenspeicher ruht
    });
  }
  // Bildpunkt des Grundbilds zu einem Punkt auf dem Bildschirm
  function grundPunkt(x, y) {
    return [kam.fx + (x - (R.LI + R.RE) / 2) / kam.z, kam.fy + (y - R.H / 2) / kam.z];
  }
  function selbstGesteuert() { kam.selbst = true; }
  // faktor > 1 vergrößert; der Punkt (x, y) unter der Maus bleibt dabei stehen
  function zoomen(faktor, x, y) {
    if (!R) return;
    var mx = (R.LI + R.RE) / 2, my = R.H / 2;
    if (x == null) { x = mx; y = my; }
    var b = grundPunkt(x, y), z1 = I.klemm(kam.zz * faktor, 1, ZOOM_MAX);
    kam.zz = z1; kam.zfx = b[0] - (x - mx) / z1; kam.zfy = b[1] - (y - my) / z1;
    selbstGesteuert(); begrenzen();
  }
  // Verschieben um dx, dy Bildpunkte (sofort, ohne Nachlauf)
  function schieben(dx, dy) {
    if (!R) return;
    kam.fx = kam.zfx = kam.fx - dx / kam.z;
    kam.fy = kam.zfy = kam.fy - dy / kam.z;
    selbstGesteuert(); begrenzen();
  }
  // Doppelklick: zum Gebäude fahren und vergrößern
  function fokus(id) {
    var zo = zonen.filter(function (z) { return z.id === id; })[0];
    if (!zo) return;
    var sx = 0, sy = 0;
    zo.huelle.forEach(function (q) { sx += q[0]; sy += q[1]; });
    var b = grundPunkt(sx / zo.huelle.length, sy / zo.huelle.length);
    kam.zz = Math.max(kam.zz * 1.4, 2.2); kam.zfx = b[0]; kam.zfy = b[1];
    selbstGesteuert(); begrenzen();
  }
  function ganz() { if (!R) return; kam.zz = 1; kam.zfx = (R.LI + R.RE) / 2; kam.zfy = R.H / 2; selbstGesteuert(); }
  // Beim Ausdocken fährt die Kamera mit dem Schiff mit, danach zurück (außer der Spieler steuert selbst)
  function kameraAusdocken(aus) {
    if (aus && !kam.vorher) { kam.vorher = { zz: kam.zz, zfx: kam.zfx, zfy: kam.zfy }; kam.selbst = false; }
    if (aus && !kam.selbst) {
      var m = aus.m, x = m.x + m.L / 2;
      kam.zz = Math.max(kam.vorher.zz, 1.8);
      kam.zfx = OX0 + (x - m.y) * K0;
      kam.zfy = OY0 + ((x + m.y) * C - 20) * K0;
      begrenzen();
    }
    if (!aus && kam.vorher) {
      if (!kam.selbst) { kam.zz = kam.vorher.zz; kam.zfx = kam.vorher.zfx; kam.zfy = kam.vorher.zfy; }
      kam.vorher = null;
    }
  }

  /* ---------- Flächen, Licht, Kästen ------------------------------------- */
  function norm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  // Sonnenstand aus der Tageszeit: Flächen zur Sonne hin sind heller
  function sonneSetzen(z) {
    hell = z.hell;
    var a = z.phase * Math.PI * 2;
    sonne = norm([0.35 + Math.cos(a) * 0.6, 0.25 + Math.sin(a) * 0.45, 0.55 + Math.max(0, z.hoehe) * 0.7]);
  }
  function schattiert(farbe, n) {
    var d = n[0] * sonne[0] + n[1] * sonne[1] + n[2] * sonne[2];
    var f = 0.6 + 0.4 * Math.max(0, d);
    return I.mischenHex(farbe, '#0b1016', 1 - f);
  }
  function pfad(pts) {
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      var s = P(pts[i][0], pts[i][1], pts[i][2]);
      if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]);
    }
    ctx.closePath();
  }
  function fuellen(pts, farbe) { pfad(pts); ctx.fillStyle = farbe; ctx.fill(); }
  function linie(a, b, farbe, breite) {
    var p = P(a[0], a[1], a[2]), q = P(b[0], b[1], b[2]);
    ctx.strokeStyle = farbe; ctx.lineWidth = Math.max(0.6, breite * K);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
  }

  // Fläche mit Außen-Normale n. Rückseiten (vom Betrachter weg) werden nicht gezeichnet.
  function flaeche(pts, farbe, n, alpha) {
    var nz = spiegel ? -n[2] : n[2];
    if (n[0] * BLICK[0] + n[1] * BLICK[1] + nz * BLICK[2] <= 0.001) return false;
    pfad(pts);
    ctx.fillStyle = schattiert(farbe, n);
    if (alpha != null) { var a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * alpha; ctx.fill(); ctx.globalAlpha = a0; }
    else ctx.fill();
    return true;
  }
  // Normale aus drei Punkten; zeigt sie ins Innere (Punkt innen), wird sie umgedreht
  function normale(a, b, c, innen) {
    var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if ((n[0] * (a[0] - innen[0]) + n[1] * (a[1] - innen[1]) + n[2] * (a[2] - innen[2])) < 0) n = [-n[0], -n[1], -n[2]];
    return norm(n);
  }

  // Quader von (x0,y0,z0) bis (x1,y1,z1). dach: eigene Farbe für die Oberseite
  function quader(x0, y0, z0, x1, y1, z1, farbe, dach, alpha) {
    flaeche([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], dach || farbe, [0, 0, 1], alpha);
    flaeche([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], farbe, [0, 0, -1], alpha);
    flaeche([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], farbe, [1, 0, 0], alpha);
    flaeche([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], farbe, [0, 1, 0], alpha);
    flaeche([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], farbe, [-1, 0, 0], alpha);
    flaeche([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], farbe, [0, -1, 0], alpha);
  }

  // Schrift auf einer Wand. achse 'x': Wand zeigt nach +y, Schrift läuft mit x.
  // achse 'y': Wand zeigt nach +x, Schrift läuft gegen y (so liest man sie von links nach rechts).
  function schrift(text, x, y, z, achse, groesse, farbe) {
    var s = P(x, y, z);
    ctx.save();
    ctx.translate(s[0], s[1]);
    if (achse === 'x') ctx.transform(K, K * C, 0, K, 0, 0); else ctx.transform(K, -K * C, 0, K, 0, 0);
    ctx.font = '800 ' + groesse + 'px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = farbe;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  /* ---------- Schatten der Gebäude (auf eine eigene Ebene, dann halbdurchsichtig) */
  var schattenCv = null, sctx = null;
  function schattenStart() {
    var cv = ctx.canvas;
    if (!schattenCv) { schattenCv = document.createElement('canvas'); sctx = schattenCv.getContext('2d'); }
    if (schattenCv.width !== cv.width || schattenCv.height !== cv.height) { schattenCv.width = cv.width; schattenCv.height = cv.height; }
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, cv.width, cv.height);
    sctx.setTransform(ctx.getTransform());
    sctx.fillStyle = '#000';
  }
  function schattenKasten(x0, y0, x1, y1, h) {
    var dx = -sonne[0] / sonne[2] * h, dy = -sonne[1] / sonne[2] * h;
    var f = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    function viereck(pts) {
      sctx.beginPath();
      pts.forEach(function (p, i) { var s = P(p[0], p[1], 0); if (i) sctx.lineTo(s[0], s[1]); else sctx.moveTo(s[0], s[1]); });
      sctx.closePath(); sctx.fill();
    }
    viereck(f);
    viereck(f.map(function (p) { return [p[0] + dx, p[1] + dy]; }));
    for (var i = 0; i < 4; i++) {
      var a = f[i], b = f[(i + 1) % 4];
      viereck([a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy]]);
    }
  }
  function schattenZeigen() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.24 * hell;
    ctx.drawImage(schattenCv, 0, 0);
    ctx.restore();
  }

  /* ---------- Horizont, Boden, Wasser ------------------------------------ */
  function horizont(wetter) {
    var yH = OY + HORIZONT * C * K, t = zt.echtT;
    var dunst = I.mischenHex(I.mischenHex('#1d2735', '#8fa3ae', hell), '#7d878f', wetter.wolken * 0.6);
    var dunkel = I.mischenHex(dunst, '#26332a', 0.3);
    ctx.fillStyle = dunst;
    for (var x = R.LI - 30; x < R.RE + 30; x += 26) {   // Baumreihen und Höfe
      var hb = (8 + (Math.sin(x * 0.071) + Math.sin(x * 0.023)) * 4) * K;
      ctx.beginPath(); ctx.ellipse(x, yH + 1, 18 * K + 6, Math.max(2, hb), 0, Math.PI, 0); ctx.fill();
    }
    ctx.fillStyle = dunkel; ctx.strokeStyle = dunkel;
    // Kirchturm
    var kx = R.LI + R.W * 0.3;
    ctx.fillRect(kx - 5 * K, yH - 46 * K, 10 * K, 46 * K);
    ctx.beginPath(); ctx.moveTo(kx - 6 * K, yH - 46 * K); ctx.lineTo(kx, yH - 80 * K); ctx.lineTo(kx + 6 * K, yH - 46 * K); ctx.fill();
    // Windmühle mit drehenden Flügeln
    var mx = R.LI + R.W * 0.17, my = yH - 34 * K;
    ctx.beginPath(); ctx.moveTo(mx - 11 * K, yH); ctx.lineTo(mx - 7 * K, my); ctx.lineTo(mx + 7 * K, my); ctx.lineTo(mx + 11 * K, yH); ctx.fill();
    ctx.beginPath(); ctx.arc(mx, my, 7 * K, Math.PI, 0); ctx.fill();
    ctx.lineWidth = Math.max(1, 2.2 * K);
    for (var f = 0; f < 4; f++) {
      var w = t * 0.6 + f * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(w) * 24 * K, my + Math.sin(w) * 24 * K); ctx.stroke();
    }
    // Windräder am anderen Emsufer
    [0.72, 0.8, 0.88, 0.95].forEach(function (a, i) {
      var wx = R.LI + R.W * a, hoch = (58 + i * 6) * K, nx = wx, ny = yH - hoch;
      ctx.lineWidth = Math.max(1, 1.6 * K);
      ctx.beginPath(); ctx.moveTo(wx, yH); ctx.lineTo(nx, ny); ctx.stroke();
      ctx.lineWidth = Math.max(0.8, 1.2 * K);
      for (var b = 0; b < 3; b++) {
        var bw = t * (1.1 + i * 0.13) + i + b * Math.PI * 2 / 3;
        ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(nx + Math.cos(bw) * 22 * K, ny + Math.sin(bw) * 22 * K); ctx.stroke();
      }
      if (hell < 0.5 && Math.sin(t * 2 + i) > 0) I.licht({ x: nx, y: ny - 2, r: 7, farbe: 'rgba(255,50,40,0.8)' });
    });
  }

  // Rechteck am Boden; was hinter dem Horizont läge, wird abgeschnitten
  function bodenRechteck(x0, y0, x1, y1, farbe) {
    var ecken = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], aus = [], H = HORIZONT + 2;
    for (var i = 0; i < 4; i++) {
      var a = ecken[i], b = ecken[(i + 1) % 4], ia = a[0] + a[1] >= H, ib = b[0] + b[1] >= H;
      if (ia) aus.push([a[0], a[1], 0]);
      if (ia !== ib) {
        var t = (H - a[0] - a[1]) / (b[0] + b[1] - a[0] - a[1]);
        aus.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]);
      }
    }
    if (aus.length > 2) fuellen(aus, farbe);
  }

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

  function boden(s, wetter) {
    var nass = wetter.draussen < 0.9 && !winter;
    var wiese = winter ? '#dfe6ea' : '#6f8a57', beton = winter ? '#dde3e7' : (nass ? '#73797f' : '#9097a0');
    var teer = winter ? '#c3cad0' : (nass ? '#454a50' : '#5b6167'), rasen = winter ? '#e8eef1' : '#78965c';
    var H0 = HORIZONT, G = GELAENDE;
    fuellen([[-3000, H0 + 3000, 0], [KAI, H0 - KAI, 0], [KAI, 3000, 0], [-3000, 3000, 0]], wiese);
    // Hafenbecken und Ems: oben spiegelt sich der Himmel, unten ist das Wasser tiefer
    var yH = OY + H0 * C * K;
    var g = ctx.createLinearGradient(0, yH, 0, R.H);
    g.addColorStop(0, I.mischenHex('#9cc0d4', '#6f8590', wetter.wolken * 0.6));
    g.addColorStop(1, s.wetter === 'sturm' ? '#34505f' : '#2f6f97');
    pfad([[KAI, H0 - KAI, WZ], [UFER, H0 - UFER, WZ], [UFER, 3000, WZ], [KAI, 3000, WZ]]);
    ctx.fillStyle = g; ctx.fill();
    // anderes Ufer mit Deich
    fuellen([[UFER, H0 - UFER, 0], [4000, H0 - 4000, 0], [4000, 3000, 0], [UFER, 3000, 0]], wiese);
    linie([UFER + 25, H0 - UFER - 25, 6], [UFER + 25, 3000, 6], I.mischenHex(wiese, '#ffffff', 0.15), 10);
    fuellen([[KAI, H0 - KAI, 0], [KAI, 3000, 0], [KAI, 3000, WZ], [KAI, H0 - KAI, WZ]], '#5d636a');   // Kaimauer
    // Acker links neben der Werft
    bodenRechteck(-900, 150, TOR_X - 60, 560, winter ? '#e3e8eb' : '#8a7a4f');
    ctx.globalAlpha = 0.25;
    for (var a = 170; a < 560; a += 14) linie([Math.max(-900, H0 - a + 2), a, 0], [TOR_X - 60, a, 0], winter ? '#ffffff' : '#5f8a45', 1.4);
    ctx.globalAlpha = 1;
    // Werftgelände aus Beton mit Fugen, Zufahrt zum Pier
    bodenRechteck(G.x0, G.ecke, G.x1, G.y1, beton);
    bodenRechteck(G.knick, G.y0, G.x1, G.ecke, beton);
    bodenRechteck(520, -198, KAI, G.y0, beton);
    ctx.globalAlpha = 0.1;
    for (var x = G.x0; x <= KAI; x += 50) linie([x, Math.max(x < G.knick ? G.ecke : G.y0, H0 - x + 2), 0], [x, G.y1, 0], '#000000', 1);
    for (var y = G.y0; y <= G.y1; y += 50) linie([Math.max(y < G.ecke ? G.knick : G.x0, H0 - y + 2), y, 0], [KAI, y, 0], '#000000', 1);
    ctx.globalAlpha = 1;
    bodenStruktur(nass);
    // Rasen vor der Verwaltung und am Zaun
    bodenRechteck(VERWALTUNG.x0 - 10, VERWALTUNG.y1, VERWALTUNG.x1 + 10, 343, rasen);
    bodenRechteck(G.x0, G.y1 - 12, G.x1, G.y1, rasen);
    bodenRechteck(G.x0, G.y1 + 2, KAI, VORSTADT - 12, rasen);
    // Straßen, Wege und Parkplätze
    strassen().forEach(function (r) { bodenRechteck(r[0], r[1], r[2], r[3], teer); });
    parkLinien(PARKPLATZ.x0 + 4, PARKPLATZ.y0 + 4, 13, 4, 37);
    parkLinien(165, -120, 28, 2, 42);
    ctx.setLineDash([10 * K, 10 * K]);
    linie([150, STRASSE[0], 0], [KAI, STRASSE[0], 0], '#e8c547', 1.5);
    linie([G.x0, STRASSE[1], 0], [KAI, STRASSE[1], 0], '#e8c547', 1.5);
    linie([H0 - STADT + 2, STADT, 0], [PIERWEG, STADT, 0], 'rgba(255,255,255,0.7)', 1.2);
    linie([H0 - VORSTADT + 2, VORSTADT, 0], [KAI, VORSTADT, 0], 'rgba(255,255,255,0.7)', 1.2);
    ctx.setLineDash([]);
    if (nass) {   // nasser Boden glänzt
      ctx.globalAlpha = 0.18;
      bodenRechteck(G.x0, G.ecke, G.x1, G.y1, '#a9c4d6');
      bodenRechteck(G.knick, G.y0, G.x1, G.ecke, '#a9c4d6');
      ctx.globalAlpha = 1;
    }
  }

  // Unregelmäßigkeiten im Boden (im Zwischenspeicher, kostet also kaum Zeit)
  function weicherFleck(x, y, rx, ry, rgb, a) {
    if (x + y < HORIZONT + 10) return;
    var p = P(x, y, 0), r = rx * K, g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.save(); ctx.translate(p[0], p[1]); ctx.scale(1, ry / rx);
    ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  function bodenStruktur(nass) {
    var G = GELAENDE, i, x, y;
    if (!winter) for (i = 0; i < 70; i++) {   // Wiesen: hellere und dunklere Stellen
      x = -900 + zufall(i * 3.1) * 1500; y = -700 + zufall(i * 5.7) * 1350;
      var aufWerft = x > G.x0 && x < KAI && y > (x < G.knick ? G.ecke : G.y0) && y < G.y1;
      if (!aufWerft && x < KAI - 10) weicherFleck(x, y, 40 + zufall(i) * 50, 18 + zufall(i + 1) * 12, i % 2 ? '120,150,70' : '60,90,45', 0.18);
    }
    for (i = 0; i < 45; i++) {   // Beton: Ölflecken und Reifenabrieb
      x = G.x0 + zufall(i * 7.3) * (KAI - G.x0); y = G.y0 + zufall(i * 2.9) * (G.y1 - G.y0);
      if (x < G.knick && y < G.ecke) continue;
      weicherFleck(x, y, 6 + zufall(i + 4) * 12, 3 + zufall(i + 5) * 5, '30,32,36', winter ? 0.05 : 0.16);
    }
    if (nass) for (i = 0; i < 26; i++) {   // Pfützen spiegeln den Himmel
      x = G.x0 + zufall(i * 4.7 + 1) * (KAI - G.x0); y = G.y0 + zufall(i * 8.3 + 2) * (G.y1 - G.y0);
      if (x < G.knick && y < G.ecke) continue;
      weicherFleck(x, y, 10 + zufall(i + 7) * 14, 4 + zufall(i + 8) * 4, '170,195,215', 0.45);
    }
  }
  // Weiße Striche für Stellplätze: Spalten je 15 breit, Reihen je 18 tief
  function parkLinien(x0, y0, spalten, reihen, abstand) {
    ctx.globalAlpha = 0.55;
    for (var r = 0; r < reihen; r++) {
      for (var c = 0; c <= spalten; c++) linie([x0 + c * 15, y0 + r * abstand, 0], [x0 + c * 15, y0 + r * abstand + 18, 0], '#ffffff', 0.7);
    }
    ctx.globalAlpha = 1;
  }

  // Wellen und Glitzern auf dem Wasser
  function wellen() {
    var t = zt.echtT;
    for (var i = 0; i < 110; i++) {
      var wx = KAI + 15 + (i * 97.3) % (UFER - KAI - 30), wy = -420 + (i * 61.7) % 1500 + Math.sin(t * 0.4 + i) * 8;
      if (wx + wy < HORIZONT + 30) continue;
      var a = Math.sin(t * 1.3 + i * 2.1);
      if (a < 0.2) continue;
      var p = P(wx, wy, WZ);
      ctx.fillStyle = 'rgba(255,255,255,' + (a * (0.1 + 0.25 * hell)) + ')';
      ctx.fillRect(p[0], p[1], (6 + i % 4 * 2) * K, Math.max(1, K));
    }
  }

  function wolkenSchattenZeichnen(dt, wetter) {
    if (!wolkenSchatten.length) for (var i = 0; i < 5; i++) wolkenSchatten.push({ x: -600 + i * 420, y: -100 + (i * 173) % 600 });
    var a = (0.03 + wetter.wolken * 0.06) * hell;
    ctx.fillStyle = 'rgba(10,20,30,' + a + ')';
    wolkenSchatten.forEach(function (w) {
      w.x += 9 * dt; if (w.x > 1700) w.x = -900;
      var p = P(w.x, w.y, 0);
      ctx.beginPath(); ctx.ellipse(p[0], p[1], 150 * K, 52 * K, 0, 0, Math.PI * 2); ctx.fill();
    });
  }

  function baum(x, y, gr) {
    if (x + y < HORIZONT + 10) return;
    var f = P(x, y, 0), k = P(x, y, gr * 1.6);
    ctx.strokeStyle = '#4a3b2c'; ctx.lineWidth = Math.max(1, 1.5 * K);
    ctx.beginPath(); ctx.moveTo(f[0], f[1]); ctx.lineTo(k[0], k[1]); ctx.stroke();
    ctx.fillStyle = winter ? '#c9d2d6' : I.mischenHex('#3f6b3a', '#2c4a2a', zufall(x * 7 + y) / 2);
    ctx.beginPath(); ctx.arc(k[0], k[1] - gr * 0.4 * K, gr * K, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.arc(k[0] - gr * 0.3 * K, k[1] - gr * 0.7 * K, gr * 0.5 * K, 0, Math.PI * 2); ctx.fill();
  }

  // Fester Zufallswert 0..1 zu einer Zahl: jedes Haus sieht bei jedem Bild gleich aus
  function zufall(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  // Ein Fenster (Viereck auf einer Wand). Nachts brennt in einem Teil Licht, das wechselt langsam.
  function fenster(q, n, nacht, anteil) {
    var an = nacht && zufall(n * 3.7 + Math.floor(zt.echtT / 40 + zufall(n) * 4)) < (anteil == null ? 0.4 : anteil);
    fuellen(q, an ? '#ffd98a' : (hell > 0.5 ? '#3d5566' : '#26323c'));
    if (!an) return;
    var a = P(q[0][0], q[0][1], q[0][2]), b = P(q[2][0], q[2][1], q[2][2]);
    // Der Lichtschein liegt über allem: hinter einer Halle (Umriss aus dem letzten Bild) lieber keiner
    if (hallenUmriss.some(function (h) { return innen(h, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); })) return;
    I.lichtFlaeche({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]) + 1, h: Math.abs(b[1] - a[1]) + 1, farbe: 'rgba(255,205,120,0.45)' });
  }
  // Fenster in Reihen auf einer sichtbaren Wand von Punkt a nach b (Grundriss), zwischen z0 und z1
  function fensterWand(a, b, z0, z1, n, reihen, seed, nacht, anteil, breit) {
    var hz = (z1 - z0) / reihen, rand = breit ? 0.08 : 0.22;
    for (var r = 0; r < reihen; r++) {
      var za = z0 + r * hz + hz * 0.28, zb = z0 + r * hz + hz * 0.8;
      for (var k = 0; k < n; k++) {
        var q0 = (k + rand) / n, q1 = (k + 1 - rand) / n;
        var p0 = [a[0] + (b[0] - a[0]) * q0, a[1] + (b[1] - a[1]) * q0], p1 = [a[0] + (b[0] - a[0]) * q1, a[1] + (b[1] - a[1]) * q1];
        fenster([[p0[0], p0[1], za], [p1[0], p1[1], za], [p1[0], p1[1], zb], [p0[0], p0[1], zb]], seed + r * 31 + k, nacht, anteil);
      }
    }
  }

  /* ---------- Wohngebiet ---------------------------------------------------- */
  var WAND = ['#a1543f', '#8e4a38', '#b8643f', '#c9a66b', '#e6e1d6', '#d8cdb8', '#b9b6ae', '#7e4636'];
  var DACH = ['#9c4a3a', '#7b3b30', '#4a4f55', '#5e3a2c', '#3f4a52', '#8a5a3a'];
  var TUER = ['#2d5a3c', '#7b2d26', '#24476b', '#e9e5da', '#c9a227'];
  var haeuser = null;

  // Häuser einmal anlegen: Reihen entlang der Straßen, jedes etwas anders
  function siedlungAnlegen() {
    haeuser = [];
    var n = 0;
    function reihe(x0, x1, y, d) {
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
        if (hs.x + hs.y + (w + dd) / 2 > HORIZONT + 40) haeuser.push(hs);
        x += w + 24 + Math.floor(r(14) * 3) * 8;
      }
    }
    reihe(110, 530, -382, 38);    // hinterste Reihe, nördlich vom Kanal
    reihe(10, 590, -298, 38);     // an der Straße, Nordseite
    reihe(10, 515, -201, 34);     // Südseite, Gärten zur Werft
    reihe(-860, 260, 618, 36);    // vor der Werft
    // zwei Bauernhöfe zwischen den Feldern: lang, flach, großes Dach
    [[250, -470], [436, -585]].forEach(function (q, i) {
      haeuser.push({ id: 900 + i, x: q[0], y: q[1], w: 34, d: 62, art: 'giebelY', h: 10, dh: 20, wand: '#8e4a38', dach: i ? '#4a4f55' : '#9c4a3a',
        tuer: '#2d5a3c', schorn: true, garten: false, baum: true, auto: i ? null : '#4f7f4a' });
    });
    haeuser.sort(function (a, b) { return (a.x + a.y + (a.w + a.d) / 2) - (b.x + b.y + (b.w + b.d) / 2); });
  }

  function haus(h, nacht) {
    var x0 = h.x, y0 = h.y, x1 = h.x + h.w, y1 = h.y + h.d;
    if (h.garten) {
      bodenRechteck(x0 - 8, y0 - 4, x1 + 8, y1 + 14, winter ? '#e8eef1' : '#6a8f4e');
      quader(x0 - 8, y1 + 12, 0, x1 + 8, y1 + 15, 4, '#3f6b3a', winter ? '#e8eef1' : '#4d7d45');   // Hecke
    }
    var flach = h.art === 'flach' || h.art === 'block';
    quader(x0, y0, 0, x1, y1, h.h, h.wand, flach ? (winter ? '#e8eef1' : h.dach) : null);
    var stock = Math.max(1, Math.floor(h.h / 8.5)), fx = h.art === 'block' ? 5 : (h.w >= 46 ? 4 : 2);
    fensterWand([x0, y1], [x1, y1], 0, stock * 8.5, fx, stock, h.id * 50, nacht);
    fensterWand([x1, y1], [x1, y0], 0, stock * 8.5, h.d >= 36 ? 2 : 1, stock, h.id * 50 + 20, nacht);
    if (h.art !== 'block') {
      var tx = (x0 + x1) / 2;
      fuellen([[tx - 2.5, y1, 0], [tx + 2.5, y1, 0], [tx + 2.5, y1, 7], [tx - 2.5, y1, 7]], h.tuer);
    }
    if (!flach) hausDach(h);
    if (h.baum) baum(x0 - 3, y1 + 9, 8 + (h.id % 3) * 1.5);
    if (h.auto) pkw({ x: x1 + 5, y: y1 + 4, z: 0, ach: 'y', s: 1 }, h.auto, true);
  }

  // Satteldach: First in x- oder y-Richtung, dazu der sichtbare Giebel und manchmal ein Schornstein
  function hausDach(h) {
    var x0 = h.x - 1.5, x1 = h.x + h.w + 1.5, y0 = h.y - 1.5, y1 = h.y + h.d + 1.5, z = h.h, t = h.h + h.dh;
    var farbe = winter ? I.mischenHex(h.dach, '#f4f7f9', 0.75) : h.dach, innen = [(x0 + x1) / 2, (y0 + y1) / 2, z - 1], a, b;
    if (h.art === 'giebelX') {
      var ym = h.y + h.d / 2;
      flaeche([[h.x + h.w, h.y, z], [h.x + h.w, h.y + h.d, z], [h.x + h.w, ym, t]], h.wand, [1, 0, 0]);
      a = [[x0, y0, z], [x1, y0, z], [x1, ym, t], [x0, ym, t]];
      b = [[x0, y1, z], [x1, y1, z], [x1, ym, t], [x0, ym, t]];
    } else {
      var xm = h.x + h.w / 2;
      flaeche([[h.x, h.y + h.d, z], [h.x + h.w, h.y + h.d, z], [xm, h.y + h.d, t]], h.wand, [0, 1, 0]);
      a = [[x0, y0, z], [x0, y1, z], [xm, y1, t], [xm, y0, t]];
      b = [[x1, y0, z], [x1, y1, z], [xm, y1, t], [xm, y0, t]];
    }
    flaeche(a, farbe, normale(a[0], a[1], a[2], innen));
    flaeche(b, farbe, normale(b[0], b[1], b[2], innen));
    if (h.schorn) {
      var cx = h.x + h.w * 0.7, cy = h.y + h.d * 0.3;
      quader(cx, cy, z, cx + 3.5, cy + 3.5, t + 2, '#7e4636');
    }
  }
  function schornsteinRauch() {
    if (!winter && hell >= 0.5) return;
    haeuser.forEach(function (h) {
      if (!h.schorn || h.art === 'flach' || Math.random() > 0.004) return;
      var r = P(h.x + h.w * 0.7 + 1.7, h.y + h.d * 0.3 + 1.7, h.h + h.dh + 3);
      I.rauch(r[0], r[1]);
    });
  }

  // Leute ohne Helm (Wohngebiet, Büro). rad: fährt Fahrrad
  function passant(x, y, jacke, phase, richtung, gr, rad) {
    ctx.save(); ctx.translate(x, y); ctx.scale(gr * richtung, gr);
    var bein = Math.sin(phase * 8) * 2.2;
    if (rad) {
      ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.arc(-4, -2.6, 2.6, 0, Math.PI * 2); ctx.moveTo(6.6, -2.6); ctx.arc(4, -2.6, 2.6, 0, Math.PI * 2);
      ctx.moveTo(-4, -2.6); ctx.lineTo(-0.5, -6); ctx.lineTo(4, -2.6); ctx.moveTo(-0.5, -6); ctx.lineTo(3, -7.5); ctx.stroke();
      ctx.translate(0, -5); bein = Math.sin(phase * 10) * 1.5;
    }
    ctx.strokeStyle = '#2b2f36'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(-1.3 + bein, 0); ctx.moveTo(0, -5); ctx.lineTo(1.3 - bein, 0); ctx.stroke();
    ctx.fillStyle = jacke; ctx.fillRect(-2.1, -10.5, 4.2, 6);
    ctx.fillStyle = '#e9c39b'; ctx.beginPath(); ctx.arc(0, -12.3, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3b2a20'; ctx.beginPath(); ctx.arc(0, -12.8, 1.9, Math.PI, 0); ctx.fill();
    ctx.restore();
  }
  function hund(x, y, phase, richtung, gr) {
    ctx.save(); ctx.translate(x, y); ctx.scale(gr * richtung, gr);
    var b = Math.sin(phase * 12);
    ctx.strokeStyle = '#5a3d26'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(-2 + b, 0); ctx.moveTo(2, -2); ctx.lineTo(2 - b, 0); ctx.stroke();
    ctx.fillStyle = '#7a5232'; ctx.fillRect(-3, -4.2, 6, 2.4); ctx.fillRect(2.5, -5.6, 2.2, 2.2);
    ctx.restore();
  }

  // Verkehr im Wohngebiet: Autos zur Werft und zurück, Spaziergänger mit Hund, Radfahrer
  function stadtVerkehr(strasseY, wege) {
    wege.forEach(function (v, i) {
      var Lw = wegLaenge(v.weg), d = (zt.echtT * v.v + v.versatz) % Lw, q = wegPunkt(v.weg, d);
      if (q.x + q.y < HORIZONT + 6) return;
      var a0 = ctx.globalAlpha;
      ctx.globalAlpha = a0 * I.klemm(Math.min(d, Lw - d) / 30, 0, 1);   // am Ende ein- und ausblenden
      pkw({ x: q.x, y: q.y, z: 0, ach: q.ach, s: q.s, licht: true }, AUTO[(i * 3 + 1) % AUTO.length]);
      ctx.globalAlpha = a0;
    });
    var gr = 0.45 + 0.4 * K;
    var g = pendel([[20, strasseY - 19], [560, strasseY - 19]], zt.echtT, 6, [3, 3]), gp = P(g.x, g.y, 0);
    passant(gp[0], gp[1], '#8c3b3b', zt.echtT, g.s, gr);
    hund(gp[0] + 9 * g.s, gp[1] + 1, zt.echtT, g.s, gr);
    var rd = pendel([[-20, strasseY + 15], [600, strasseY + 15]], zt.echtT + 40, 26, [1, 1]), rp = P(rd.x, rd.y, 0);
    if (rd.x + rd.y > HORIZONT + 6) passant(rp[0], rp[1], '#2e6f9e', zt.echtT, rd.s, gr, true);
  }


  /* ---------- Fehnkanal, Schleuse, Klappbrücke, Deich ------------------------ */
  // Vorbild: Papenburgs Kanäle mit Klappbrücken und verankerten Schiffsnachbauten (RECHERCHE.md, „Stadtbild“)
  var KANAL = { y0: -326, y1: -310, x0: 70, tore: [556, 594] };
  var DEICH = { x0: 545, k0: 578, k1: 590, x1: 618, y: -345, h: 7 };
  var KZ = -3;                        // Wasserstand im Kanal
  var klappe = 0;                     // Klappbrücke: 0 zu, 1 offen

  // Ruhende Teile (im Zwischenspeicher): Wasser, Ufermauer, Brigg, Kahn
  function kanalBett() {
    var Kn = KANAL, wasser = I.mischenHex('#1d3546', winter ? '#7f9fb2' : '#4d87a6', hell);
    fuellen([[Kn.x0, Kn.y0, KZ], [KAI, Kn.y0, KZ], [KAI, Kn.y1, KZ], [Kn.x0, Kn.y1, KZ]], wasser);
    fuellen([[Kn.x0, Kn.y0, KZ], [KAI, Kn.y0, KZ], [KAI, Kn.y0, 0], [Kn.x0, Kn.y0, 0]], '#7e4636');   // Klinkermauer
    linie([Kn.x0, Kn.y0, 0], [KAI, Kn.y0, 0], '#cfc8bb', 0.8);
    linie([Kn.x0, Kn.y1, 0], [KAI, Kn.y1, 0], '#cfc8bb', 0.8);
    ctx.globalAlpha = 0.25;   // Himmel spiegelt sich
    for (var x = Kn.x0 + 20; x < KAI - 10; x += 37) linie([x, Kn.y0 + 4 + (x % 3) * 3, KZ], [x + 9, Kn.y0 + 4 + (x % 3) * 3, KZ], '#ffffff', 0.8);
    ctx.globalAlpha = 1;
    // Schleusenkammer: Poller und Steuerhäuschen
    Kn.tore.forEach(function (x) { quader(x - 3, Kn.y0 - 9, 0, x + 3, Kn.y0 - 3, 6, '#e6e1d6', '#5e3a2c'); });
    for (var px = Kn.tore[0] + 8; px < Kn.tore[1]; px += 10) quader(px, Kn.y1 + 1, 0, px + 1.5, Kn.y1 + 2.5, 1.5, '#2b2b2b');
    kahn(205, '#3d3a33');
    kahn(255, '#2d4a5e');
    brigg(390);
  }
  function kahn(x, farbe) {
    var f = { x: x, y: KANAL.y1 - 5, z: KZ, ach: 'x', s: 1 };
    teile(f, [[-14, -3.5, 0, 14, 3.5, 4.5, farbe, '#6b5a3a'], [-14, -3, 4.5, -8, 3, 7, '#e9e5da', '#7b3b30']]);
  }
  // Verankerter Nachbau einer Brigg: zwei Masten mit Rahen, Segel aufgetucht
  function brigg(x) {
    var f = { x: x, y: (KANAL.y0 + KANAL.y1) / 2, z: KZ, ach: 'x', s: -1 }, z0 = KZ + 7;
    teile(f, [[-32, -5, 0, 28, 5, 7, '#2a2522', '#8a6a48'], [-32, -4.5, 7, -22, 4.5, 11, '#5a3a26', '#6b4a32'], [28, -1, 5.5, 42, 1, 6.5, '#5a3a26']]);
    var a = welt(f, -32, 5.1), b = welt(f, 28, 5.1);
    linie([a[0], a[1], KZ + 4.5], [b[0], b[1], KZ + 4.5], '#e9e5da', 0.9);   // weißer Streifen
    var bug = welt(f, 42, 0), heck = welt(f, -32, 0), segel = hell > 0.5 ? '#efe7d2' : '#8d8a80';
    [[12, 48], [-12, 44]].forEach(function (m) {
      var p = welt(f, m[0], 0), top = KZ + m[1];
      linie([p[0], p[1], z0], [p[0], p[1], top], '#3b2a1c', 1);
      [0.45, 0.66, 0.85].forEach(function (h, i) {   // Rahen mit aufgetuchten Segeln
        var zr = z0 + (top - z0) * h, br = 8 - i * 2, l = welt(f, m[0], -br), r = welt(f, m[0], br);
        linie([l[0], l[1], zr], [r[0], r[1], zr], segel, 1.6);
      });
      ctx.globalAlpha = 0.55;   // Wanten und Stage
      linie([p[0], p[1], top], [bug[0], bug[1], KZ + 6], '#2b2b2b', 0.4);
      linie([p[0], p[1], top], [heck[0], heck[1], KZ + 11], '#2b2b2b', 0.4);
      ctx.globalAlpha = 1;
    });
  }
  // Deich an der Ems, nördlich der Kanalmündung
  function deich() {
    var D = DEICH, H = HORIZONT + 2, hz = HORIZONT + 2 + D.h / C;   // hohe Punkte reichen weiter nach vorn bis zum Horizont
    var gras = winter ? '#e3e9ec' : '#6f9254', hang = winter ? '#d5dde1' : '#7d9f5e';
    flaeche([[D.x0, D.y, 0], [D.k0, D.y, D.h], [D.k0, hz - D.k0, D.h], [D.x0, H - D.x0, 0]], hang, norm([-D.h, 0, D.k0 - D.x0]));
    flaeche([[D.k0, D.y, D.h], [D.k1, D.y, D.h], [D.k1, hz - D.k1, D.h], [D.k0, hz - D.k0, D.h]], gras, [0, 0, 1]);
    flaeche([[D.k1, D.y, D.h], [D.x1, D.y, 0], [D.x1, H - D.x1, 0], [D.k1, hz - D.k1, D.h]], hang, norm([D.h, 0, D.x1 - D.k1]));
    flaeche([[D.x0, D.y, 0], [D.x1, D.y, 0], [D.k1, D.y, D.h], [D.k0, D.y, D.h]], gras, [0, 1, 0]);
    linie([(D.k0 + D.k1) / 2, D.y, D.h], [(D.k0 + D.k1) / 2, hz - (D.k0 + D.k1) / 2, D.h], 'rgba(160,140,100,0.5)', 1.5);   // Trampelpfad
  }
  // Lange, schmale Felder hinter dem Ort, getrennt durch Gräben
  function felder() {
    var farben = winter ? ['#e3e9ec', '#dbe2e6'] : ['#7d9a55', '#a3a35a', '#8a6f4c', '#6f8f50', '#b5a866', '#768f4c'];
    for (var i = 0, x = 112; x < DEICH.x0 - 20; i++, x += 46) {
      var f = farben[i % farben.length], y1 = -392;
      bodenRechteck(x, -2000, x + 42, y1, f);
      if (!winter && f === '#8a6f4c') {   // gepflügt: Furchen
        ctx.globalAlpha = 0.25;
        for (var fx = x + 4; fx < x + 42; fx += 5) linie([fx, HORIZONT + 4 - fx, 0], [fx, y1, 0], '#5e4630', 0.8);
        ctx.globalAlpha = 1;
      }
      linie([x + 44, HORIZONT + 4 - x - 44, 0], [x + 44, y1, 0], winter ? '#c9d6dd' : '#4f7f8f', 1.2);   // Graben
    }
  }
  // Schafe: grasen langsam hin und her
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
  function schafe(weide) {
    var t = zt.echtT, wolle = winter ? '#f4f4f0' : (hell > 0.5 ? '#ecebe4' : '#9c9e9c');
    SCHAFE.forEach(function (s) {
      if (!!s.weide !== weide) return;
      var dx = Math.sin(t * 0.05 + s.p) * 6, x = s.x + dx, y = s.y + Math.cos(t * 0.037 + s.p) * 4;
      if (x + y < HORIZONT + 8) return;
      var z = schafHoehe({ x: x, weide: s.weide }), fr = Math.cos(t * 0.05 + s.p) > 0 ? 1 : -1;
      var kopfAb = Math.sin(t * 0.7 + s.p * 3) > 0 ? -0.8 : 0;   // grasen: Kopf runter
      teile({ x: x, y: y, z: z, ach: 'x', s: fr }, [[-2.5, -0.5, 0, -1.8, 0.5, 1.6, '#2b2b2b'], [1.6, -0.5, 0, 2.3, 0.5, 1.6, '#2b2b2b'],
        [-3, -1.6, 1.4, 3, 1.6, 4, wolle], [3, -0.9, 2.2 + kopfAb, 4.6, 0.9, 3.8 + kopfAb, '#2b2b2b']]);
    });
  }
  // Bewegte Teile am Kanal: ein Boot fährt zur Ems und zurück, Schleusentore und Klappbrücke öffnen für es
  function kanalVerkehr(dt) {
    var Kn = KANAL, ym = (Kn.y0 + Kn.y1) / 2;
    var b = pendel([[Kn.x0 + 220, ym + 3], [720, ym + 3]], zt.echtT + 30, 12, [30, 10]);
    var nah = function (x, r) { return Math.abs(b.x - x) < r; };
    var zuVorher = klappe === 0;
    klappe = I.klemm(klappe + (nah(PIERWEG, 70) ? dt : -dt) * 0.6, 0, 1);
    if (zuVorher && klappe > 0) I.klang('bruecke');   // Warnglocke, wenn die Brücke hochgeht
    if (dt > 0 && Math.random() < dt * 0.03) I.klang('schaf');
    Kn.tore.forEach(function (x) {   // Stemmtore: zu = quer über den Kanal, offen = an die Mauer geklappt
      if (nah(x, 26)) {
        quader(x - 9, Kn.y0, KZ, x, Kn.y0 + 1.5, 1.5, '#4a3b2c');
        quader(x - 9, Kn.y1 - 1.5, KZ, x, Kn.y1, 1.5, '#4a3b2c');
      } else quader(x - 1, Kn.y0, KZ, x + 1, Kn.y1, 1.5, '#4a3b2c', '#6b5a3a');
    });
    var f = { x: b.x, y: b.y, z: KZ, ach: 'x', s: b.s };
    if (b.faehrt) kielwasserKlein(f);
    if (b.x < KAI + 120) teile(f, BOOTE.motorboot.teile);
    if (hell < 0.5) { var l = P(b.x, b.y, KZ + 6); I.licht({ x: l[0], y: l[1], r: 7, farbe: 'rgba(255,230,170,0.7)' }); }
    klappbruecke();
    schafe(false);
  }
  function kielwasserKlein(f) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (var k = 1; k < 5; k++) {
      var w = welt(f, -8 - k * 6, 0), q = P(w[0], w[1], f.z);
      ctx.fillRect(q[0] - 2 * K, q[1], (4 + k) * K, Math.max(1, K * 0.8));
    }
  }
  // Klappbrücke mit weißem Portal und Gegengewicht, Drehachse am Südufer
  function klappbruecke() {
    var Kn = KANAL, x0 = PIERWEG - 9, x1 = PIERWEG + 9, ya = Kn.y1 + 2, L = Kn.y1 - Kn.y0 + 4, w = klappe * 1.25;
    var yE = ya - Math.cos(w) * L, zE = Math.sin(w) * L;
    quader(x0, Kn.y1, KZ, x1, ya + 1, 0.5, '#8e8f90');   // Widerlager
    var deck = [[x0, ya, 0.8], [x1, ya, 0.8], [x1, yE, zE + 0.8], [x0, yE, zE + 0.8]];
    flaeche([[x0, ya, 0], [x1, ya, 0], [x1, yE, zE], [x0, yE, zE]], '#6b5a3a', [0, Math.sin(w), -Math.cos(w)]);
    flaeche(deck, '#7a6a52', [0, -Math.sin(w), Math.cos(w)]);
    flaeche([[x1, ya, 0], [x1, yE, zE], [x1, yE, zE + 0.8], [x1, ya, 0.8]], '#5a4a36', [1, 0, 0]);
    // Portal: zwei Pfosten, Querbalken, Waagebalken zum Brückenende
    var weiss = hell > 0.5 ? '#f2f0ea' : '#9aa0a5', zt2 = 16;
    [x0 - 1.5, x1 + 1.5].forEach(function (x) {
      quader(x - 0.8, ya + 1, 0, x + 0.8, ya + 2.6, zt2, weiss);
      var by = ya + 1.8 + Math.cos(w) * 9, bz = zt2 - Math.sin(w) * 9;   // Gegengewicht hinten
      linie([x, by, bz], [x, yE, zE + 2], weiss, 1.1);
      linie([x, yE, zE + 2], [x, yE, zE + 0.8], weiss, 0.5);
      quader(x - 1, by - 1.5, bz - 2.5, x + 1, by + 1.5, bz, '#3b3f44');
    });
    linie([x0 - 1.5, ya + 1.8, zt2], [x1 + 1.5, ya + 1.8, zt2], weiss, 1.1);
    if (klappe > 0.05 && Math.sin(zt.echtT * 6) > 0) { var r = P(x1 + 3, ya + 4, 3); I.licht({ x: r[0], y: r[1], r: 5, farbe: 'rgba(255,60,40,0.9)' }); }
  }

  /* ---------- Bojen, Möwen, Nebel ------------------------------------------ */
  // Fahrwasser der Ems: grüne spitze Tonnen am Werftufer, rote stumpfe am anderen Ufer
  var BOJEN = [];
  (function () { for (var y = -1000; y < 500; y += 250) BOJEN.push({ x: 1095, y: y, gruen: true }, { x: 1345, y: y + 125, gruen: false }); })();
  function bojen() {
    var t = zt.echtT;
    BOJEN.forEach(function (b, i) {
      if (b.x + b.y < HORIZONT + 30) return;
      var z = WZ + Math.sin(t * 1.6 + i) * 0.6, farbe = b.gruen ? '#2f7d4a' : '#b8352a';
      quader(b.x - 1.8, b.y - 1.8, z - 1, b.x + 1.8, b.y + 1.8, z + 4, farbe);
      if (b.gruen) {   // Spitze
        var sp = [b.x, b.y, z + 8];
        flaeche([[b.x + 1.8, b.y - 1.8, z + 4], [b.x + 1.8, b.y + 1.8, z + 4], sp], farbe, norm([1, 0, 0.5]));
        flaeche([[b.x - 1.8, b.y + 1.8, z + 4], [b.x + 1.8, b.y + 1.8, z + 4], sp], farbe, norm([0, 1, 0.5]));
      }
      if (hell < 0.5 && Math.sin(t * 2.2 + i * 1.3) > 0.6) {
        var l = P(b.x, b.y, z + 8);
        I.licht({ x: l[0], y: l[1], r: 7, farbe: b.gruen ? 'rgba(80,255,120,0.9)' : 'rgba(255,70,50,0.9)' });
      }
    });
  }
  // Möwen kreisen über Pier und Fluss, im Sturm bleiben sie am Boden
  var MOEWEN = [[820, -170, 60, 70], [700, -120, 40, 55], [1000, -60, 80, 85], [1180, -320, 70, 65], [900, 120, 50, 75], [640, -330, 35, 50]];
  function moewen(s, dt) {
    if (s.wetter === 'sturm' || hell < 0.3) return;
    if (dt > 0 && Math.random() < dt * 0.05) I.klang('moewe');
    var t = zt.echtT;
    ctx.strokeStyle = hell > 0.5 ? '#f4f4f0' : '#b8bec4';
    ctx.lineWidth = Math.max(1, 1.1 * K);
    MOEWEN.forEach(function (m, i) {
      var w = t * (0.35 + i * 0.04) * (i % 2 ? 1 : -1) + i, x = m[0] + Math.cos(w) * m[2], y = m[1] + Math.sin(w) * m[2] * 0.6;
      var p = P(x, y, m[3] + Math.sin(t * 0.7 + i) * 6), fl = Math.sin(t * 8 + i * 2) * 2.5 * K, b = 4.5 * K;
      ctx.beginPath();
      ctx.moveTo(p[0] - b, p[1] - fl); ctx.quadraticCurveTo(p[0] - b / 2, p[1] - 2 * K, p[0], p[1]);
      ctx.quadraticCurveTo(p[0] + b / 2, p[1] - 2 * K, p[0] + b, p[1] - fl);
      ctx.stroke();
    });
  }
  // Morgens liegt Dunst über Ems und Feldern, bei Nebel über allem
  function nebel(s, z) {
    var morgen = Math.max(0, 1 - Math.abs(z.phase - 0.29) / 0.09) * (s.wetter === 'sturm' ? 0 : 0.7);
    var dicht = s.wetter === 'nebel' ? 1 : morgen;
    if (dicht < 0.02) return;
    var t = zt.echtT, farbe = hell > 0.5 ? '235,240,242' : '150,160,170';
    for (var i = 0; i < 16; i++) {
      var ufer = i < 10, x = ufer ? KAI + 60 + (i * 83) % (UFER - KAI - 60) : 150 + (i * 97) % 380;
      var y = (ufer ? -900 : -760) + (i * 157) % 1100 + (t * 4 + i * 40) % 160;
      if (!ufer) y = Math.min(y, -400);
      if (x + y < HORIZONT + 20) continue;
      var p = P(x, y, ufer ? WZ + 3 : 2), rx = (120 + (i % 4) * 30) * K, ry = (16 + (i % 3) * 5) * K;
      // weich auslaufender Fleck: Kreisverlauf, flach gedrückt
      var g0 = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g0.addColorStop(0, 'rgba(' + farbe + ',' + (0.3 * dicht) + ')');
      g0.addColorStop(1, 'rgba(' + farbe + ',0)');
      ctx.save();
      ctx.translate(p[0], p[1]); ctx.scale(1, ry / rx);
      ctx.fillStyle = g0; ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      ctx.restore();
    }
    if (s.wetter === 'nebel') {   // Dunstschleier: zum Horizont hin dichter
      var yH = OY + HORIZONT * C * K, g = ctx.createLinearGradient(0, 0, 0, R.H);
      var h = I.klemm(yH / R.H, 0.05, 0.9);
      g.addColorStop(0, 'rgba(' + farbe + ',0.15)');
      g.addColorStop(h, 'rgba(' + farbe + ',0.45)');
      g.addColorStop(Math.min(1, h + 0.25), 'rgba(' + farbe + ',0.16)');
      g.addColorStop(1, 'rgba(' + farbe + ',0.06)');
      ctx.fillStyle = g; ctx.fillRect(R.LI, 0, R.W, R.H);
    }
  }

  /* ---------- Zwischenspeicher für ruhende Teile -------------------------- */
  // Boden, Felder, Kanal, Wohnhäuser, Schatten und Parkplätze ändern sich kaum. Sie werden in vier eigene Bilder gezeichnet
  // und nur neu erstellt, wenn sich Bildgröße, Wetter oder Belegschaft ändern, sonst alle 1,5 s
  // (für Licht und Sonnenstand). Dazwischen wird das fertige Bild eingesetzt: das spart viel Rechenzeit.
  var ebenen = [], ebenenSchluessel = '', ebenenZeit = -99, ebenenLicht = [], ebenenT = null;
  function ruheEbenen(s, wetter) {
    var cv = ctx.canvas;
    var schluessel = [cv.width, cv.height, K.toFixed(4), OX.toFixed(1), OY.toFixed(1), s.wetter, Math.round(leute / 3), s.docks.length].join('|');
    if (schluessel === ebenenSchluessel && zt.echtT - ebenenZeit < 1.5 && zt.echtT >= ebenenZeit) return;
    ebenenSchluessel = schluessel; ebenenZeit = zt.echtT; ebenenLicht = [];
    var haupt = ctx, lichtFlaeche = I.lichtFlaeche, nacht = hell < 0.55;
    ebenenT = haupt.getTransform();
    I.lichtFlaeche = function (l) { ebenenLicht.push(l); };   // Fensterlicht merken und jedes Bild neu setzen
    [function () {
        boden(s, wetter);
        felder();
        deich();
        haeuser.forEach(function (h) { if (h.y < KANAL.y0) haus(h, nacht); });
        kanalBett();
      },
      function () { haeuser.forEach(function (h) { if (h.y > KANAL.y0 && h.y < STADT) haus(h, nacht); }); },
      function () {
        haeuser.forEach(function (h) { if (h.y > STADT && h.y < 0) haus(h, nacht); });
        parken(165, -120, 28, 2, 42, Math.round(I.klemm(leute / 5, 4, 56)), 7);   // hinter der Halle
        containerLager();
        parken(PARKPLATZ.x0 + 4, PARKPLATZ.y0 + 4, 13, 4, 37, Math.round(I.klemm(leute / 3, 6, 52)), 3);   // am Werkstor
        schatten(s);
      },
      function () { haeuser.forEach(function (h) { if (h.y > VORSTADT) haus(h, nacht); }); }
    ].forEach(function (zeichnen, k) {
      var e = ebenen[k] || (ebenen[k] = document.createElement('canvas'));
      if (e.width !== cv.width || e.height !== cv.height) { e.width = cv.width; e.height = cv.height; }
      ctx = e.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, e.width, e.height);
      ctx.setTransform(ebenenT);
      zeichnen();
    });
    ctx = haupt;
    I.lichtFlaeche = lichtFlaeche;
  }
  // Schatten der Gebäude (Teil des Zwischenspeichers, die Sonne wandert langsam)
  function schatten(s) {
    schattenStart();
    HALLEN.forEach(function (h, i) { if (i < s.docks.length) schattenKasten(h.x0, h.y0, h.x1, h.y1, h.h * 0.7); });
    [FERTIGUNG, SOZIAL, VERWALTUNG, KANTINE].forEach(function (b) { schattenKasten(b.x0, b.y0, b.x1, b.y1, b.h + 6); });
    kraeneVon(s).forEach(function (k) { schattenKasten(k.x - 6, k.y - 6, k.x + 6, k.y + 6, k.h); });
    haeuser.forEach(function (h) { if (h.y < 0) schattenKasten(h.x, h.y, h.x + h.w, h.y + h.d, h.h + h.dh * 0.5); });
    schattenZeigen();
  }
  // Fertiges Bild einsetzen; wackelt das Bild gerade (Horn), wackelt es mit
  function ebeneZeigen(k) {
    var m = ctx.getTransform();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ebenen[k], m.e - ebenenT.e, m.f - ebenenT.f);
    ctx.restore();
    if (k === 3) ebenenLicht.forEach(function (l) { I.lichtFlaeche(l); });
  }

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
  function stadtVerkehrHinten() { stadtVerkehr(STADT, STADT_WEGE); }
  function siedlungVorn() {
    stadtVerkehr(VORSTADT, VORSTADT_WEGE);
    ebeneZeigen(3);
  }

  // Geparkte Autos in Reihen (je Reihe abwechselnd vorwärts und rückwärts eingeparkt)
  function parken(x0, y0, spalten, reihen, abstand, anzahl, seed) {
    for (var r = 0; r < reihen; r++) {
      for (var c = 0; c < spalten; c++) {
        var i = r * spalten + c;
        if (zufall(i + seed * 100) * spalten * reihen >= anzahl) continue;   // gleichmäßig verteilt freie Plätze
        pkw({ x: x0 + c * 15 + 7.5, y: y0 + r * abstand + 9, z: 0, ach: 'y', s: r % 2 ? -1 : 1 }, AUTO[Math.floor(zufall(i * 7 + seed) * AUTO.length)], true);
      }
    }
  }

  // Container und Kisten für die Ausrüstung, an der Zufahrt zum Pier
  function containerLager() {
    var Cl = CONTAINER, farben = ['#b03a2e', '#2e6f9e', '#4f7f4a', '#c8662e', '#7a7f85'];
    for (var i = 0; i < 5; i++) {
      var y = Cl.y0 + i * 8;
      quader(Cl.x0, y, 0, Cl.x0 + 26, y + 7.5, 8, farben[i]);
      if (i < 3) quader(Cl.x0, y, 8, Cl.x0 + 26, y + 7.5, 16, farben[(i + 2) % 5]);
    }
    for (var k = 0; k < 6; k++) {
      var kx = Cl.x0 + 32 + (k % 3) * 9, ky = Cl.y0 + 6 + Math.floor(k / 3) * 14;
      quader(kx, ky, 0, kx + 7, ky + 7, 6, '#b98a4f', '#c99c62');
    }
  }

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
  function emsVerkehr(dt) {
    VERKEHR.forEach(function (b) {
      b.y += b.v * dt;
      if (b.y < -1100) b.y = 100;   // nur der Abschnitt vor der Werft ist zu sehen
      if (b.y > 100) b.y = -1100;
    });
    VERKEHR.slice().sort(function (a, b) { return a.x + a.y - b.x - b.y; }).forEach(function (b) {
      if (b.x + b.y < HORIZONT + 50) return;
      var B = BOOTE[b.art], f = { x: b.x, y: b.y, z: WZ, ach: 'y', s: b.v > 0 ? 1 : -1 };
      kielwasser(f, B.L);
      teile(f, B.teile);
      if (b.art === 'segel') {
        var m = welt(f, 2, 0), baum2 = welt(f, -10, 0), bug = welt(f, 12, 0);
        linie([m[0], m[1], WZ + 5], [m[0], m[1], WZ + 42], '#d8d8d8', 0.8);
        fuellen([[m[0], m[1], WZ + 41], [m[0], m[1], WZ + 7], [baum2[0], baum2[1], WZ + 7]], hell > 0.5 ? '#fbfbf7' : '#9aa3aa');
        fuellen([[m[0], m[1], WZ + 36], [bug[0], bug[1], WZ + 4], [m[0], m[1], WZ + 6]], hell > 0.5 ? '#ecebe5' : '#8a939a');
      }
      if (hell < 0.5 && b.art !== 'segel') { var l = P(f.x, f.y, WZ + 26); I.licht({ x: l[0], y: l[1], r: 9, farbe: 'rgba(255,230,170,0.7)' }); }
    });
  }
  // Bugwelle und Kielwasser hinter einem fahrenden Boot
  function kielwasser(f, L) {
    var b = welt(f, L / 2 + 2, 0), p = P(b[0], b[1], WZ);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(p[0], p[1], 7 * K, 3 * K, 0, 0, Math.PI * 2); ctx.fill();
    for (var k = 1; k < 7; k++) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.45 - k * 0.06) + ')';
      [-1, 1].forEach(function (sd) {
        var w = welt(f, -L / 2 - k * 10, sd * (3 + k * 3)), q = P(w[0], w[1], WZ);
        ctx.fillRect(q[0], q[1], 5 * K, Math.max(1, K));
      });
    }
  }

  /* ---------- Fahrzeuge ------------------------------------------------------ */
  // Fahrzeug-Koordinaten: u zeigt nach vorn, v quer dazu. f = { x, y, z, ach: 'x' oder 'y', s: 1 oder -1 }
  function welt(f, u, v) { return f.ach === 'x' ? [f.x + f.s * u, f.y - f.s * v] : [f.x + f.s * v, f.y + f.s * u]; }
  // Teile als Kästen [u0, v0, z0, u1, v1, z1, farbe, dach], von hinten nach vorn gezeichnet
  function teile(f, liste) {
    liste.map(function (t) {
      var a = welt(f, t[0], t[1]), b = welt(f, t[3], t[4]);
      return { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]),
        z0: f.z + t[2], z1: f.z + t[5], farbe: t[6], dach: t[7], tiefe: a[0] + a[1] + b[0] + b[1] };
    }).sort(function (a, b) { return a.tiefe - b.tiefe || a.z0 - b.z0; })
      .forEach(function (k) { quader(k.x0, k.y0, k.z0, k.x1, k.y1, k.z1, k.farbe, k.dach); });
  }
  function raeder(u, v, r) { return [[u[0] - r, -v - 1.5, 0, u[0] + r, -v, r * 1.4, '#1d1f22'], [u[0] - r, v, 0, u[0] + r, v + 1.5, r * 1.4, '#1d1f22'], [u[1] - r, -v - 1.5, 0, u[1] + r, -v, r * 1.4, '#1d1f22'], [u[1] - r, v, 0, u[1] + r, v + 1.5, r * 1.4, '#1d1f22']]; }
  // Orange Rundumleuchte auf dem Dach, wenn das Fahrzeug fährt
  function rundumlicht(f, z) {
    if ((zt.echtT * 3) % 1 > 0.5) return;
    var p = welt(f, -1, 0), q = P(p[0], p[1], f.z + z);
    ctx.fillStyle = '#ff9a2a'; ctx.fillRect(q[0] - 1.2, q[1] - 1.2, 2.4, 2.4);
    I.licht({ x: q[0], y: q[1], r: 10, farbe: 'rgba(255,150,40,0.6)' });
  }

  // Gabelstapler mit Fahrerschutzdach, Hubmast und Gabeln. last: Farbe der Ladung oder null
  function stapler(f, last) { teile(f, staplerTeile(last)); }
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
  function blockwagen(f, block) { teile(f, blockwagenTeile(block)); }
  function blockwagenTeile(block) {
    var L = [];
    for (var u = -20; u <= 20; u += 8) L.push([u - 2.5, -10, 0, u + 2.5, -7.5, 3.5, '#1d1f22'], [u - 2.5, 7.5, 0, u + 2.5, 10, 3.5, '#1d1f22']);
    L.push([-24, -9.5, 2.5, 24, 9.5, 6, '#3c4650', '#56616c'], [24, -6, 2.5, 29, 6, 11, '#e0b020', '#e9c449']);
    if (block) L.push([-19, -9.5, 6, 19, 9.5, 24, '#8b7262', '#a08676']);
    return L;
  }
  // Lastwagen. ladung: 'stahl', 'container' oder null
  function lkw(f, farbe, ladung) {
    teile(f, lkwTeile(farbe, ladung));
    scheinwerfer(f, 31.5, 5);
  }
  function lkwTeile(farbe, ladung) {
    var L = raeder([-14, 24], 6, 2.6).concat([[-24, -6, 3, 20, 6, 5.5, '#4a4f55'], [21, -6.5, 2.5, 31, 6.5, 16, farbe, I.mischenHex(farbe, '#ffffff', 0.2)],
      [30.6, -5.5, 9.5, 31.3, 5.5, 14.5, '#2c3e50']]);
    if (ladung === 'stahl') L.push([-22, -5.5, 5.5, 18, 5.5, 10, '#6f777e', '#9aa3aa']);
    if (ladung === 'container') L.push([-23, -6, 5.5, 19, 6, 21, '#2e6f9e', '#3f86b8']);
    return L;
  }
  // Auto. einfach: geparkt, ohne Räder (spart Rechenzeit)
  function pkw(f, farbe, einfach) {
    if (f.x + f.y < HORIZONT + 6) return;
    teile(f, pkwTeile(farbe, einfach));
    if (f.licht) scheinwerfer(f, 9.5, 3.5);
  }
  function pkwTeile(farbe, einfach) {
    var hell2 = I.mischenHex(farbe, '#ffffff', 0.2);
    var L = [[-9, -4, 1.5, 9, 4, 5.2, farbe, hell2], [-5, -3.6, 5.2, 4, 3.6, 8.2, '#2c3e50'], [-4.6, -3.6, 8.2, 3.4, 3.6, 9, farbe, hell2]];
    return einfach ? L : raeder([-5.5, 5.5], 4, 1.8).concat(L);
  }
  function scheinwerfer(f, u, z) {
    if (hell > 0.55) return;
    [-2.5, 2.5].forEach(function (v) {
      var w = welt(f, u, v), p = P(w[0], w[1], f.z + z);
      I.licht({ x: p[0], y: p[1], r: 14, farbe: 'rgba(255,240,200,0.75)' });
    });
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
  // Uhr je Fahrzeug: läuft, solange es Arbeit gibt. Ohne Arbeit fährt es die Runde zu Ende und bleibt daheim stehen.
  var fahrten = {};
  function fahrt(name, weg, v, pausen, aktiv) {
    var zyklus = 2 * wegLaenge(weg) / v + pausen[0] + pausen[1];
    var f = fahrten[name] || (fahrten[name] = { t: 0 });
    var vorher = f.t % zyklus;
    if (aktiv || vorher > 0) {
      f.t += dA;
      if (!aktiv && f.t % zyklus < vorher) f.t = 0;
    }
    if (!aktiv && f.t === 0) return wegPunkt(weg, 0);   // steht daheim, leer
    return pendel(weg, f.t, v, pausen);
  }

  /* ---------- Schiffe ----------------------------------------------------- */
  // Rumpf von oben gesehen: halbe Breite (0..1) entlang der Länge u (0 = Heck, 1 = Bug)
  var PROFIL = [[0, 0.8], [0.05, 0.97], [0.12, 1], [0.7, 1], [0.84, 0.86], [0.94, 0.48], [1, 0]];
  var STUETZ = [0, 0.05, 0.12, 0.3, 0.5, 0.7, 0.84, 0.94, 1];
  function breiteOben(u) {
    for (var i = 1; i < PROFIL.length; i++) {
      if (u <= PROFIL[i][0]) {
        var a = PROFIL[i - 1], b = PROFIL[i];
        return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]);
      }
    }
    return 0;
  }
  // tau: 0 = Kiel, 1 = Deck. Unten ist der Rumpf schmaler, Heck und Bug laufen zu.
  function breite(u, tau) {
    var oben = breiteOben(u);
    var unten = oben * 0.72 * I.klemm(u / 0.12, 0, 1) * I.klemm((0.97 - u) / 0.12, 0, 1);
    return unten + (oben - unten) * Math.pow(tau, 0.6);
  }

  function masse(typ, x, y, zk) {
    var f = I.form(typ), L = f.L * 0.95, hd = f.H * 0.8, deck = f.deck[f.deck.length - 1][1];
    return { f: f, typ: typ, x: x, y: y, zk: zk, L: L, B: L * (typ === 'kreuzfahrtschiff' ? 0.17 : 0.155), hd: hd, top: deck * hd, tw: f.tiefgang / deck * 0.6 };
  }
  function kielSchwimmend(m) { return WZ - m.tw * m.top; }

  function rumpf(m, st, far, schwimmt) {
    var sicht = st.sicht == null ? 1 : st.sicht;
    var U = STUETZ.filter(function (u) { return u < sicht - 0.005; }).concat([sicht]);
    var stufen = schwimmt ? [m.tw, 1] : [0, m.tw, 1];
    var innen = [m.x + m.L * sicht / 2, m.y, m.zk + m.top / 2];
    function punkt(u, tau, seite) { return [m.x + u * m.L, m.y + seite * breite(u, tau) * m.B / 2, m.zk + tau * m.top]; }
    for (var k = 0; k < stufen.length - 1; k++) {
      var farbe = stufen[k] < m.tw - 1e-6 ? far.boden : far.rumpf;
      [1, -1].forEach(function (seite) {
        for (var j = 0; j < U.length - 1; j++) {
          var q = [punkt(U[j], stufen[k], seite), punkt(U[j + 1], stufen[k], seite), punkt(U[j + 1], stufen[k + 1], seite), punkt(U[j], stufen[k + 1], seite)];
          if (U[j + 1] >= 0.999 && breite(1, 1) === 0) q.splice(2, 1);   // Bugspitze: Dreieck
          flaeche(q, farbe, normale(q[0], q[1], q[3] || q[2], innen));
        }
      });
    }
    // Spiegel (Heck) und Deck
    var t0 = stufen[0];
    flaeche([punkt(0, t0, 1), punkt(0, 1, 1), punkt(0, 1, -1), punkt(0, t0, -1)], far.rumpf, [-1, 0, 0]);
    var deck = U.map(function (u) { return punkt(u, 1, 1); }).concat(U.slice().reverse().map(function (u) { return punkt(u, 1, -1); }));
    flaeche(deck, st.lackiert ? '#5b6168' : '#7d6a5e', [0, 0, 1]);
    if (spiegel) return;
    // Schnittfläche, solange der Rumpf noch nicht fertig ist: man sieht die Spanten
    if (sicht < 0.999) {
      var sq = [punkt(sicht, t0, 1), punkt(sicht, 1, 1), punkt(sicht, 1, -1), punkt(sicht, t0, -1)];
      flaeche(sq, '#3b3f44', [1, 0, 0]);
      for (var r = 0.2; r < 1; r += 0.2) linie(punkt(sicht, t0 + (1 - t0) * r, 1), punkt(sicht, t0 + (1 - t0) * r, -1), 'rgba(160,150,140,0.5)', 1);
    }
    // Zierstreifen und Blocknähte
    if (st.lackiert) {
      ctx.strokeStyle = far.streifen; ctx.lineWidth = Math.max(1, 2 * K);
      ctx.beginPath();
      U.forEach(function (u, i) { var p = P.apply(null, punkt(u, 0.86, 1)); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.stroke();
    }
    if (!st.lackiert || st.naehte) {
      var N = st.sektionen || 8;
      for (var b = 1; b < N; b++) {
        var u = b / N;
        if (u < sicht) linie(punkt(u, t0, 1), punkt(u, 1, 1), 'rgba(40,30,25,0.45)', 1);
      }
    }
  }

  // Fensterreihen auf der Seite (+y) eines Aufbaus
  function fensterReihen(x0, x1, y, z0, z1, anzahl, reihen, rund, leuchten) {
    var w = (x1 - x0) / anzahl, hh = Math.min(2.2, (z1 - z0) / (reihen * 3.2));
    var farbe = leuchten ? '#ffd98a' : '#2c3e50';
    for (var r = 0; r < reihen; r++) {
      var zc = z0 + (z1 - z0) * (r + 0.5) / reihen;
      for (var k = 0; k < anzahl; k++) {
        var xa = x0 + w * (k + 0.2), xb = x0 + w * (k + (rund ? 0.45 : 0.8));
        fuellen([[xa, y, zc - hh], [xb, y, zc - hh], [xb, y, zc + hh], [xa, y, zc + hh]], farbe);
        if (leuchten && hell < 0.6) {
          var p = P(xa, y, zc + hh);
          I.lichtFlaeche({ x: p[0], y: p[1], w: Math.max(1.5, (xb - xa) * K), h: Math.max(1.5, 2 * hh * K), farbe: 'rgba(255,205,120,0.55)' });
        }
      }
    }
  }

  function aufbauten(m, st, far) {
    var f = m.f, n = f.aufbauten.length;
    var zeigen = st.fertig ? n : Math.min(n, Math.ceil(st.stufe * (n + 0.6)));
    var leuchten = st.elektro > 0.4 || st.fertig;
    var liste = f.aufbauten.slice(0, zeigen);
    liste.forEach(function (a, i) {
      var roh = !st.fertig && i === zeigen - 1 && st.stufe < 0.9;   // oberster Teil noch im Rohbau
      var wf = Math.max(0.55, 0.9 - i * 0.07);
      var x0 = m.x + a.x0 * m.L, x1 = m.x + a.x1 * m.L, y0 = m.y - m.B / 2 * wf, y1 = m.y + m.B / 2 * wf;
      var z0 = m.zk + a.y0 * m.hd, z1 = m.zk + a.y1 * m.hd;
      quader(x0, y0, z0, x1, y1, z1, roh ? ROH.aufbau : far.aufbau, roh ? '#8f8173' : I.mischenHex(far.aufbau, '#9aa3aa', 0.25));
      if (spiegel || roh) return;
      if (a.fenster) fensterReihen(x0, x1, y1, z0, z1, a.fenster, 1, false, leuchten);
      if (a.luken) fensterReihen(x0, x1, y1, z0, z1, a.luken, a.reihen || 1, false, false);
      if (a.bullaugen) fensterReihen(x0, x1, y1, z0, z1, a.bullaugen, 1, true, leuchten);
      var bruecke = a.fenster && i === f.aufbauten.length - 1;
      if (bruecke) {   // Brückennock: Flügel links und rechts, Brückenfenster vorne
        quader(x1 - 7, y0 - 3, z1 - 1.6, x1, y1 + 3, z1 - 0.6, far.aufbau);
        fuellen([[x1, y1 - 3, z1 - 4], [x1, y0 + 3, z1 - 4], [x1, y0 + 3, z1 - 1.5], [x1, y1 - 3, z1 - 1.5]], leuchten && hell < 0.6 ? '#ffd98a' : '#2c3e50');
      }
      if (st.lackiert) {   // Reling an der Oberkante, zwei Holme
        var rf = hell > 0.5 ? 'rgba(240,240,236,0.85)' : 'rgba(150,160,170,0.7)';
        [0.7, 1.4].forEach(function (h) {
          linie([x0, y1, z1 + h], [x1, y1, z1 + h], rf, 0.35);
          linie([x1, y1, z1 + h], [x1, y0, z1 + h], rf, 0.35);
        });
      }
    });
    var boote = { kreuzfahrtschiff: [8, 0.2, 0.075], faehre: [5, 0.3, 0.09] }[m.typ];
    if (boote && zeigen >= 2 && !spiegel && st.lackiert) {   // Rettungsboote an der Bordwand
      var zB = m.zk + f.aufbauten[1].y0 * m.hd + 1.5, yB = m.y + m.B / 2 * 0.86 + 1.5;
      for (var b = 0; b < boote[0]; b++) {
        var bx = m.x + m.L * (boote[1] + b * boote[2]);
        quader(bx, yB, zB, bx + m.L * 0.05, yB + 3, zB + 3, '#f07a1a', '#f4f4f0');
      }
    }
    if (st.fertig && !spiegel && m.typ === 'kreuzfahrtschiff') {   // Pool auf dem Oberdeck
      var oben = f.aufbauten[3], zp = m.zk + oben.y1 * m.hd + 0.2;
      fuellen([[m.x + m.L * 0.4, m.y - 8, zp], [m.x + m.L * 0.52, m.y - 8, zp], [m.x + m.L * 0.52, m.y + 8, zp], [m.x + m.L * 0.4, m.y + 8, zp]], '#47c1e8');
    }
  }

  function ausstattung(m, st, far) {
    var f = m.f;
    // Ladetanks des Gastankers als Kugeln
    if (f.kuppeln && (st.stufe > 0.1 || st.fertig)) {
      f.kuppeln.forEach(function (u, i) {
        if (!st.fertig && i / f.kuppeln.length > st.stufe * 1.3) return;
        var r = m.B * 0.36, c = P(m.x + u * m.L, m.y, m.zk + m.top + r * 0.55);
        var g = ctx.createRadialGradient(c[0] - r * K * 0.35, c[1] - r * K * 0.4, r * K * 0.1, c[0], c[1], r * K);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, spiegel ? '#9aa3aa' : (st.lackiert ? far.kuppel || '#e9e6dd' : ROH.kuppel));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(c[0], c[1], r * K, r * K * 0.92, 0, 0, Math.PI * 2); ctx.fill();
      });
    }
    var sch = f.schornstein;
    if (sch && (st.maschine > 0.4 || st.fertig)) {
      var x0 = m.x + sch.x0 * m.L, x1 = m.x + sch.x1 * m.L, bw = m.B * 0.16;
      var z0 = m.zk + sch.y0 * m.hd, z1 = m.zk + sch.y1 * m.hd;
      quader(x0, m.y - bw, z0, x1, m.y + bw, z1, far.schornstein);
      quader(x0, m.y - bw, z1 - 2.5, x1, m.y + bw, z1, '#1b1d20');
      if (!spiegel && st.rauch && Math.random() < 0.35) { var r = P((x0 + x1) / 2, m.y, z1 + 2); I.rauch(r[0], r[1], st.rauchDunkel); }
    }
    if (spiegel) return;
    var ma = f.mast;
    if (ma && (st.technik > 0.5 || st.fertig)) {
      var mx = m.x + ma.x * m.L, mz0 = m.zk + ma.y0 * m.hd, mz1 = m.zk + ma.y1 * m.hd;
      linie([mx, m.y, mz0], [mx, m.y, mz1], '#d8d8d8', 1.4);
      var w = zt.echtT * 2.5;   // Radar dreht sich
      linie([mx - Math.cos(w) * 5, m.y - Math.sin(w) * 5, mz1 - 3], [mx + Math.cos(w) * 5, m.y + Math.sin(w) * 5, mz1 - 3], '#f4f4f4', 1.6);
      if (hell < 0.6 && (st.elektro > 0.5 || st.fertig)) {
        var l = P(mx, m.y, mz1);
        I.licht({ x: l[0], y: l[1], r: 9, farbe: 'rgba(255,255,240,0.8)' });
      }
      // Über die Toppen geflaggt, wenn das Schiff fertig ist
      if (st.flagge || st.fertig) {
        var farben = ['#ff4d4d', '#ffd23f', '#3ec1ff', '#ffffff'];
        var bug = [m.x + m.L, m.y, m.zk + m.top + 4], heck = [m.x, m.y, m.zk + m.top + 4], top = [mx, m.y, mz1];
        [[heck, top], [top, bug]].forEach(function (seg) {
          for (var k = 1; k < 9; k++) {
            var q = k / 9, p = P(seg[0][0] + (seg[1][0] - seg[0][0]) * q, m.y, seg[0][2] + (seg[1][2] - seg[0][2]) * q - Math.sin(q * Math.PI) * 6);
            ctx.fillStyle = farben[k % 4]; ctx.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3);
          }
        });
      }
    }
  }

  function schiffZeichnen(m, st, schwimmt) {
    var far = st.lackiert ? m.f.farben : ROH;
    if (spiegel) { aufbauten(m, st, far); ausstattung(m, st, far); rumpf(m, st, far, true); return; }
    rumpf(m, st, far, schwimmt);
    aufbauten(m, st, far);
    ausstattung(m, st, far);
    if (st.lackiert && st.sicht >= 1 && m.name) {
      var hellerRumpf = far.rumpf === '#f4f2ec';
      schrift(m.name, m.x + m.L * 0.8, m.y + m.B / 2 * breite(0.8, 0.6), m.zk + m.top * 0.55, 'x', Math.max(6, m.L * 0.022), hellerRumpf ? '#1f3f6b' : '#f2f2f2');
    }
    if (st.schweissen && zt.funkenTempo > 0 && Math.random() < 0.3) {
      var sp = P(m.x + m.L * st.schweissen, m.y + m.B / 2, m.zk + m.top * Math.random());
      I.funken(sp[0], sp[1], 2);
      I.licht({ x: sp[0], y: sp[1], r: 18, farbe: 'rgba(150,200,255,0.5)' });
    }
  }

  // Kleiner Schlepper
  function schlepper(x, y) {
    quader(x - 14, y - 5, WZ, x + 14, y + 5, WZ + 6, '#c8402e', '#3b3f44');
    quader(x - 6, y - 3, WZ + 6, x + 4, y + 3, WZ + 12, '#f0ede4');
    if (Math.random() < 0.06) { var r = P(x - 4, y, WZ + 16); I.rauch(r[0], r[1]); }
  }

  /* ---------- Gebäude ----------------------------------------------------- */
  // Verwaltung: Glas-Erdgeschoss, darüber Bürogeschosse mit Fensterbändern, Fahnen am Eingang
  function verwaltung(s) {
    var V = VERWALTUNG, nacht = hell < 0.55;
    quader(V.x0 + 4, V.y0 + 4, 0, V.x1 - 4, V.y1 - 4, 11, nacht ? '#e9d7a8' : '#3f6478');
    quader(V.x0, V.y0, 11, V.x1, V.y1, V.h, '#e4e6e3', winter ? '#eef2f4' : '#8e969c');
    for (var f = 0; f < 4; f++) {
      var za = 12 + f * 10;
      fensterWand([V.x0, V.y1], [V.x1, V.y1], za, za + 10, 12, 1, 3000 + f * 40, nacht, 0.45, true);
      fensterWand([V.x1, V.y1], [V.x1, V.y0], za, za + 10, 8, 1, 3500 + f * 40, nacht, 0.45, true);
    }
    quader(V.x0 + 18, V.y0 + 14, V.h, V.x0 + 62, V.y0 + 50, V.h + 7, '#a7adb2');   // Technik auf dem Dach
    quader(V.x0 + 48, V.y1, 10, V.x0 + 92, V.y1 + 14, 11.5, '#cfd3d6');            // Vordach
    [V.x0 + 50, V.x0 + 90].forEach(function (x) { linie([x, V.y1 + 13, 0], [x, V.y1 + 13, 10], '#8e969c', 1); });
    var wind = s.wetter === 'sturm' ? 3 : 1.4;
    fahne(V.x0 + 106, V.y1 + 20, ['#1b1b1b', '#d0312d', '#f2c230'], wind, 0);
    fahne(V.x0 + 120, V.y1 + 20, ['#1f4e9c'], wind, 1, true);
    fahne(V.x0 + 134, V.y1 + 20, ['#1f3f6b', '#f4f4f4', '#1f3f6b'], wind, 2);
    baum(V.x0 - 4, V.y1 + 16, 10); baum(V.x0 + 30, V.y1 + 22, 8);
    zone('verwaltung', V.x0, V.y0, 0, V.x1, V.y1, V.h + 7);
  }
  // Fahne am Mast, weht in x-Richtung. sterne: blau mit Sternenkreis
  function fahne(x, y, farben, wind, nr, sterne) {
    var top = 46, lang = 16, hoch = 10, n = 6;
    linie([x, y, 0], [x, y, top + 1], '#d8dcdf', 0.8);
    function punkt(k, q) {
      var welle = Math.sin(zt.echtT * 4 * wind - k * 0.9 + nr) * (0.6 + k * 0.35) * wind * 0.5;
      return [x + k / n * lang, y + welle * 0.6, top - q * hoch + welle * 0.5];
    }
    farben.forEach(function (fa, j) {
      for (var k = 0; k < n; k++) {
        var q0 = j / farben.length, q1 = (j + 1) / farben.length;
        fuellen([punkt(k, q0), punkt(k + 1, q0), punkt(k + 1, q1), punkt(k, q1)], I.mischenHex(fa, '#000000', (k % 2) * 0.12));
      }
    });
    if (sterne) {
      ctx.fillStyle = '#f2c230';
      for (var i = 0; i < 12; i++) {
        var w = i / 12 * Math.PI * 2, pk = punkt(3 + Math.cos(w) * 1.6, 0.5 + Math.sin(w) * 0.3), p = P(pk[0], pk[1], pk[2]);
        ctx.fillRect(p[0] - 0.6, p[1] - 0.6, 1.2, 1.2);
      }
    }
  }

  // Kantine: Glaspavillon mit Terrasse, mittags sitzen dort Leute
  function kantine(s) {
    var Ka = KANTINE, nacht = hell < 0.55, mittag = hell > 0.6 && Math.abs(zTag.phase - 0.5) < 0.09;
    var draussen = mittag && ['sturm', 'regen', 'schnee'].indexOf(s.wetter) < 0;
    quader(Ka.x0 + 3, Ka.y0 + 3, 0, Ka.x1 - 3, Ka.y1 - 3, Ka.h - 2, nacht ? '#f1d9a0' : '#4f7d96');
    for (var x = Ka.x0 + 3; x <= Ka.x1 - 3; x += 19) quader(x, Ka.y1 - 4, 0, x + 1.5, Ka.y1 - 2.5, Ka.h - 2, '#e6e6e6');
    quader(Ka.x0 - 1, Ka.y0 - 1, Ka.h - 2, Ka.x1 + 2, Ka.y1 + 3, Ka.h, '#e3e1dc', winter ? '#f2f5f7' : '#b9b4aa');
    quader(Ka.x0 + 20, Ka.y0 + 20, Ka.h, Ka.x1 - 20, Ka.y1 - 30, Ka.h + 3, '#9aa0a6');   // Lüftung
    // Terrasse mit Tischen und Sonnenschirmen
    fuellen([[Ka.x0, Ka.y1 + 6, 0], [Ka.x1, Ka.y1 + 6, 0], [Ka.x1, Ka.y1 + 40, 0], [Ka.x0, Ka.y1 + 40, 0]], winter ? '#e3e7ea' : '#b9a88e');
    var schirm = ['#c8402e', '#2e6f9e', '#e8a317', '#3fb36b'];
    for (var i = 0; i < 4; i++) {
      var tx = Ka.x0 + 16 + i * 28, ty = Ka.y1 + 23;
      quader(tx - 4, ty - 4, 3.5, tx + 4, ty + 4, 4.2, '#e6e6e6');
      if (draussen) {
        [[-6, 0], [6, 0]].forEach(function (o, k) { var p = P(tx + o[0], ty + o[1], 0); I.figur(p[0], p[1], I.HELM[['stahl', 'elektro', 'maschine', 'technik'][(i + k) % 4]], 'stehen', zt.animT * 0.3 + i + k, k ? -1 : 1, 0.5 + 0.4 * K); });
      }
      if (s.wetter !== 'sturm' && hell > 0.4) {
        linie([tx, ty, 4], [tx, ty, 15], '#dddddd', 0.8);
        fuellen([[tx - 8, ty - 8, 14], [tx + 8, ty - 8, 14], [tx + 8, ty + 8, 14], [tx - 8, ty + 8, 14]], schirm[i]);
      }
    }
    zone('kantine', Ka.x0 - 4, Ka.y0 - 4, 0, Ka.x1 + 4, Ka.y1 + 40, Ka.h);
  }

  // Sozialgebäude: Klinkersockel, darüber helle Platten mit Feldern in den Helmfarben der Gewerke
  function sozialgebaeude(s) {
    var S = SOZIAL, nacht = hell < 0.55, u = s.ausbau && s.ausbau.umkleide, ym = (S.y0 + S.y1) / 2;
    quader(S.x0, S.y0, 0, S.x1, S.y1, 10, '#9c5a44');
    quader(S.x0, S.y0, 10, S.x1, S.y1, S.h, '#d9dcd8', winter ? '#eef2f4' : '#8b9094');
    fensterWand([S.x0, S.y1], [S.x1, S.y1], 0, S.h, 8, 3, 4000, nacht, 0.7);
    fensterWand([S.x1, S.y1], [S.x1, S.y0], 10, S.h, 5, 2, 4100, nacht, 0.7);
    [I.HELM.stahl, I.HELM.maschine, I.HELM.elektro, I.HELM.technik].forEach(function (fa, k) {
      var x = S.x0 + 13 + k * 30;
      fuellen([[x, S.y1, 11], [x + 3.5, S.y1, 11], [x + 3.5, S.y1, S.h - 1], [x, S.y1, S.h - 1]], fa);
    });
    // Eingang zum Werftweg mit Vordach, davor eine Bank
    fuellen([[S.x1, ym - 6, 0], [S.x1, ym + 6, 0], [S.x1, ym + 6, 8], [S.x1, ym - 6, 8]], nacht ? '#ffd98a' : '#2c3e50');
    quader(S.x1, ym - 10, 8.5, S.x1 + 9, ym + 10, 9.5, '#cfd3d6');
    quader(S.x1 + 3, S.y1 - 14, 0, S.x1 + 6, S.y1 - 2, 2.5, '#7a5a3a');
    // Solarmodule auf dem Dach
    for (var r = 0; r < 3; r++) {
      var y = S.y0 + 10 + r * 24;
      fuellen([[S.x0 + 10, y, S.h + 1], [S.x1 - 10, y, S.h + 1], [S.x1 - 10, y + 14, S.h + 5], [S.x0 + 10, y + 14, S.h + 5]], winter ? '#e9eef1' : '#22354d');
    }
    if (u) {   // Anbau mit zusätzlichen Umkleiden
      var A = { x0: S.x0, x1: S.x0 + 75, y0: S.y1 + 6, y1: S.y1 + 44 };
      if (u.done) {
        quader(A.x0, A.y0, 0, A.x1, A.y1, 22, '#9c5a44', winter ? '#eef2f4' : '#8b9094');
        fensterWand([A.x0, A.y1], [A.x1, A.y1], 0, 22, 5, 2, 4200, nacht, 0.7);
      } else {
        quader(A.x0, A.y0, 0, A.x1, A.y1, 10, '#a7a097', '#6f655d');
        for (var x = A.x0; x <= A.x1; x += 15) linie([x, A.y1 + 2, 0], [x, A.y1 + 2, 20], '#8c7a5a', 1.2);
        linie([A.x0, A.y1 + 2, 10], [A.x1, A.y1 + 2, 10], '#8c7a5a', 1);
        linie([A.x0, A.y1 + 2, 20], [A.x1, A.y1 + 2, 20], '#8c7a5a', 1);
      }
    }
    zone('sozial', S.x0, S.y0, 0, S.x1 + 9, u ? S.y1 + 44 : S.y1, S.h + 5);
  }

  function fertigung(s) {
    var F = FERTIGUNG, wand = '#8996a0', zahn = (F.x1 - F.x0) / 5, nacht = hell < 0.55;
    quader(F.x0, F.y0, 0, F.x1, F.y1, F.h, wand, '#77838d');
    for (var x = F.x0 + 15; x < F.x1; x += 15) linie([x, F.y1, 0], [x, F.y1, F.h - 22], 'rgba(0,0,0,0.12)', 1);
    fensterWand([F.x0, F.y1], [F.x1, F.y1], F.h - 22, F.h - 6, 9, 1, 7000, nacht, 0.9, true);
    // Sheddach: schräge Flächen mit Oberlicht
    for (var k = 0; k < 5; k++) {
      var a = F.x0 + k * zahn, b = a + zahn;
      var q = [[a, F.y0, F.h + 14], [a, F.y1, F.h + 14], [b, F.y1, F.h], [b, F.y0, F.h]];
      flaeche(q, winter ? '#eef2f4' : '#a3adb5', normale(q[0], q[1], q[2], [a + zahn / 2, (F.y0 + F.y1) / 2, 0]));
      flaeche([[a, F.y1, F.h], [b, F.y1, F.h], [a, F.y1, F.h + 14]], wand, [0, 1, 0]);
    }
    // Tor zur Werft hin, drinnen liegen fertige Sektionen und arbeiten Schweißer
    var t0 = F.y0 + 14, t1 = F.y1 - 14;
    fuellen([[F.x1, t0, 0], [F.x1, t1, 0], [F.x1, t1, 42], [F.x1, t0, 42]], '#1e252c');
    linie([F.x1, t0, 42], [F.x1, t1, 42], '#e8c547', 2.5);
    var p = s.projekte.filter(function (x) { return ['paneele', 'sektionen', 'bloecke'].indexOf(x.phase) >= 0; })[0];
    if (p) {
      var fort = p.phase === 'paneele' ? I.anteil(p, 'paneele') * 0.3 : (p.phase === 'sektionen' ? 0.3 + I.anteil(p, 'sektionen') * 0.7 : 1);
      var n = Math.round(fort * 6);
      for (var i = 0; i < n; i++) quader(F.x1 - 22, t0 + 6 + i * 13, 0, F.x1 - 4, t0 + 16 + i * 13, 8 + (i % 2) * 4, '#8b7262');
      if (hell < 0.6) { var g = P(F.x1, (t0 + t1) / 2, 20); I.licht({ x: g[0], y: g[1], r: 60 * K, farbe: 'rgba(255,220,160,0.35)' }); }
      if (!p.gestoppt) {
        var nf = I.figurenZahl(s, 'stahl', 6);
        for (var f = 0; f < nf; f++) {
          var fp = P(F.x1 - 3, t0 + 6 + f * 11, 0);
          I.figur(fp[0], fp[1], I.HELM.stahl, f % 2 ? 'schweissen' : 'stehen', zt.animT + f, f % 2 ? 1 : -1, 0.6 + 0.5 * K);
        }
        if (nf && Math.random() < 0.04) I.klang('klonk');
      }
    }
    quader(F.x0 + 14, F.y0 + 12, F.h + 14, F.x0 + 22, F.y0 + 20, F.h + 30, '#5c666e');   // Absaugung
    if (p && !p.gestoppt && Math.random() < 0.05) { var r = P(F.x0 + 18, F.y0 + 16, F.h + 32); I.rauch(r[0], r[1]); }
    zone('fertigung', F.x0, F.y0, 0, F.x1, F.y1, F.h + 14);
  }

  function stahllager(s) {
    var S = STAHL;
    for (var i = 0; i < 6; i++) {
      var x = S.x0 + 6 + (i % 3) * 34, y = S.y0 + 6 + Math.floor(i / 3) * 42, h = 6 + ((i * 7) % 5) * 2;
      quader(x, y, 0, x + 28, y + 34, h, '#6f777e', winter ? '#eef2f4' : '#9aa3aa');
    }
    zone('stahllager', S.x0, S.y0, 0, S.x1, S.y1, 16);
  }

  // Blocklager: fertige Blöcke warten auf die Montage im Dock
  function blocklager(s) {
    var n = 0;
    s.projekte.forEach(function (p) {
      var N = I.bloeckeVon(p);
      if (p.phase === 'bloecke') n += Math.floor(I.anteil(p, 'bloecke') * N + 1e-6);
      if (p.phase === 'dock') n += N - I.platzierteSektionen(p, N);
    });
    n = Math.min(n, 20);
    for (var i = 0; i < n; i++) {
      var spalte = i % 5, reihe = Math.floor(i / 5) % 2, lage = Math.floor(i / 10);
      var x = LAGER.x0 + spalte * 31, y = LAGER.y0 + reihe * 30, z = lage * 15;
      quader(x, y, z, x + 27, y + 26, z + 14, '#8b7262', '#a08676');
    }
    zone('blocklager', LAGER.x0, LAGER.y0, 0, LAGER.x1, LAGER.y1, 30);
  }

  // Pförtnerhaus mit Schranke; sie geht hoch, wenn ein Lastwagen kommt
  function pfoertner(dt) {
    var x = TOR_X + 6, nacht = hell < 0.55;
    quader(x, 318, 0, x + 26, 340, 12, '#e4e6e3');
    fensterWand([x, 340], [x + 26, 340], 1, 11, 3, 1, 9001, nacht, 0.95);
    fensterWand([x + 26, 340], [x + 26, 318], 1, 11, 2, 1, 9002, nacht, 0.95);
    quader(x - 2, 316, 12, x + 28, 342, 13.5, '#5d6873');
    torWinkel += ((torOffen ? 1 : 0) - torWinkel) * Math.min(1, dt * 3);
    var w = torWinkel * 1.35, py = 344, ey = py + 26 * Math.cos(w), ez = 5 + 26 * Math.sin(w);
    quader(TOR_X + 0.5, py - 3, 0, TOR_X + 3.5, py, 6, '#d23b2a');
    for (var k = 0; k < 4; k++) {
      var a = k / 4, b = (k + 1) / 4;
      linie([TOR_X + 2, py + (ey - py) * a, 5 + (ez - 5) * a], [TOR_X + 2, py + (ey - py) * b, 5 + (ez - 5) * b], k % 2 ? '#f4f4f4' : '#d23b2a', 1.6);
    }
  }
  // Zaun mit Pfosten
  function zaun(x0, y0, x1, y1) {
    var n = Math.max(1, Math.round((Math.abs(x1 - x0) + Math.abs(y1 - y0)) / 22));
    for (var i = 0; i <= n; i++) {
      var x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
      if (x + y > HORIZONT + 4) linie([x, y, 0], [x, y, 10], '#6d747b', 0.9);
    }
    linie([x0, y0, 9.5], [x1, y1, 9.5], 'rgba(120,128,135,0.9)', 0.8);
    linie([x0, y0, 4], [x1, y1, 4], 'rgba(120,128,135,0.6)', 0.6);
  }

  /* ---------- Leben auf der Werft: Fahrzeuge, Fußgänger, Laternen ---------- */
  var WEGE = {
    stahl: [[HORIZONT - 355 + 2, 355], [-105, 355]],
    pier: [[HORIZONT - 355 + 2, 355], [GASSE, 355], [GASSE, HINTEN], [PIERWEG, HINTEN], [PIERWEG, -112]],
    stapler: [[-115, 505], [155, 505], [155, 440]],
    pierStapler: [[570, -140], [845, -140]],
    block0: [[230, 472], [230, 366], [GASSE, 366], [GASSE, 160], [190, 160], [190, 140]],
    block1: [[300, 472], [300, 366], [190, 366]]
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

  function werftVerkehr(s) {
    beweglich = []; torOffen = false;
    var stahlArbeit = s.projekte.some(function (p) { return (p.phase === 'paneele' || p.phase === 'sektionen') && !p.gestoppt; });
    var ausr = s.projekte.filter(function (p) { return (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && !p.gestoppt; });
    fahrzeug('stahl', WEGE.stahl, 45, [30, 8], stahlArbeit, function (f, q) { lkw(f, '#2e5d8c', q.hin ? 'stahl' : null); if (q.faehrt) rundumlicht(f, 17); });
    fahrzeug('pier', WEGE.pier, 50, [40, 10], ausr.length > 0, function (f, q) { lkw(f, '#c8402e', q.hin ? 'container' : null); });
    fahrzeug('stapler', WEGE.stapler, 26, [4, 4], stahlArbeit, function (f, q) { stapler(f, q.hin ? '#6f777e' : null); if (q.faehrt) rundumlicht(f, 17); });
    fahrzeug('pierStapler', WEGE.pierStapler, 26, [5, 5], ausr.some(function (p) { return s.docks.length < 2 || (p.kai || 0) === 0; }),
      function (f, q) { f.z = 2; stapler(f, q.hin ? '#b98a4f' : null); if (q.faehrt) rundumlicht(f, 17); });
    [0, 1].forEach(function (i) {
      var p = s.projekte.filter(function (x) { return x.phase === 'dock' && x.dock === i; })[0];
      var arbeit = !!p && !p.gestoppt && I.aktiv(p, 'dock') && I.anteil(p, 'dock') < 0.97;
      fahrzeug('block' + i, WEGE['block' + i], 20, [6, 6], arbeit, function (f, q) { blockwagen(f, q.hin); if (q.faehrt) rundumlicht(f, 12); });
    });
    // Leute zu Fuß: tagsüber je nach Belegschaft mehr
    var n = Math.min(GAENGE.length, Math.ceil(leute / 10));
    if (hell < 0.4) n = Math.min(n, 2);
    for (var i = 0; i < n; i++) fussgaenger(i);
    LATERNEN.forEach(function (l) { beweglich.push({ x: l[0], y: l[1], zeichnen: function () { laterne(l[0], l[1]); } }); });
  }
  function fahrzeug(name, weg, v, pausen, aktiv, zeichnen) {
    var q = fahrt(name, weg, v, pausen, aktiv);
    if ((name === 'stahl' || name === 'pier') && Math.abs(q.x - TOR_X) < 70 && q.y > 340) torOffen = true;
    if (q.x + q.y < HORIZONT + 6) return;
    var f = { x: q.x, y: q.y, z: 0, ach: q.ach, s: q.s };
    beweglich.push({ x: q.x, y: q.y, zeichnen: function () { zeichnen(f, q); } });
  }
  function fussgaenger(i) {
    var q = pendel(GAENGE[i], zt.animT * 0.9 + i * 23.7, 11, [6, 5]);
    var richtung = q.ach === 'x' ? q.s : -q.s;   // auf dem Bild: +x nach rechts, +y nach links
    beweglich.push({ x: q.x, y: q.y, zeichnen: function () {
      var p = P(q.x, q.y, q.x > KAI && q.y < PIER.y1 ? 2 : 0), gr = 0.5 + 0.45 * K;
      if (GANG_HELM[i]) I.figur(p[0], p[1], I.HELM[GANG_HELM[i]], q.faehrt ? 'gehen' : 'stehen', zt.animT + i, richtung, gr);
      else passant(p[0], p[1], '#2f3b4c', q.faehrt ? zt.animT + i : 0, richtung, gr);
    } });
  }
  function laterne(x, y) {
    linie([x, y, 0], [x, y, 30], '#4a5058', 1);
    linie([x, y, 30], [x + 4, y + 4, 31], '#4a5058', 1);
    if (hell >= 0.6) return;
    var p = P(x + 4, y + 4, 30), b = P(x + 6, y + 6, 0);
    I.licht({ x: p[0], y: p[1], r: 8, farbe: 'rgba(255,240,200,0.9)' });
    I.licht({ x: b[0], y: b[1], r: 34 * K, farbe: 'rgba(255,225,160,0.22)' });
  }
  // In welcher Zeichen-Schicht liegt ein Punkt? 0: hinter Halle 1, 1: zwischen den Hallen, 2: vor Halle 2, 3: vorn
  function schicht(x, y) {
    if (y < 0 || (x < 150 && y < 130)) return 0;
    if (y < 200 || (x < 150 && y < 345)) return 1;
    return y < 380 ? 2 : 3;
  }
  function beweglichZeichnen(k) {
    beweglich.filter(function (b) { return schicht(b.x, b.y) === k; })
      .sort(function (a, b) { return a.x + a.y - b.x - b.y; })
      .forEach(function (b) { b.zeichnen(); });
  }

  /* ---------- Dockhallen -------------------------------------------------- */
  // Schiff in einer Dockhalle: im Bau, wartend aufs Ausdocken oder gerade beim Ausdocken
  function dockSchiff(s, i, aus) {
    var h = HALLEN[i], g = h.g;
    if (aus && aus.dock === i && aus.drinnen) return aus;
    var p = s.projekte.filter(function (x) { return x.phase === 'dock' && x.dock === i; })[0];
    var st;
    if (p) st = I.zustandFuer(p, { hell: hell });
    else {
      var w = I.stapelWarte().filter(function (x) { return x.dock === i; })[0];
      p = w && WT.Logic.projekt(s, w.id);
      if (!p) return null;
      st = { sicht: 1, stufe: 0, lackiert: true, sektionen: I.bloeckeVon(p) };
    }
    st.sektionen = I.bloeckeVon(p); st.naehte = true;
    var m = masse(p.typ, 0, (g.y0 + g.y1) / 2, -g.t + 4);
    m.x = g.x0 + (g.x1 - g.x0 - m.L) / 2; m.name = p.name;
    return { p: p, m: m, st: st, arbeitet: p.phase === 'dock' && I.aktiv(p, 'dock') };
  }

  function halle(s, i, aus) {
    var h = HALLEN[i], g = h.g, cy = (g.y0 + g.y1) / 2;
    if (i >= s.docks.length) { bauplatz(s, h); return; }
    zone('halle:' + i, h.x0, h.y0, -g.t, h.x1, h.y1, h.h + 3);
    var e = dockSchiff(s, i, aus);
    var flut = aus && aus.dock === i ? aus : null;
    // 1) Boden um die Grube, Grube mit Wänden und Pallen (Kielstapel)
    var bo = '#a2a8ad';
    fuellen([[h.x0, h.y0, 0], [h.x1, h.y0, 0], [h.x1, g.y0, 0], [h.x0, g.y0, 0]], bo);
    fuellen([[h.x0, g.y1, 0], [h.x1, g.y1, 0], [h.x1, h.y1, 0], [h.x0, h.y1, 0]], bo);
    fuellen([[h.x0, g.y0, 0], [g.x0, g.y0, 0], [g.x0, g.y1, 0], [h.x0, g.y1, 0]], bo);
    fuellen([[g.x0, g.y0, -g.t], [g.x1, g.y0, -g.t], [g.x1, g.y1, -g.t], [g.x0, g.y1, -g.t]], '#4d5257');
    flaeche([[g.x0, g.y0, -g.t], [g.x0, g.y1, -g.t], [g.x0, g.y1, 0], [g.x0, g.y0, 0]], '#6b7177', [1, 0, 0]);
    flaeche([[g.x0, g.y0, -g.t], [g.x1, g.y0, -g.t], [g.x1, g.y0, 0], [g.x0, g.y0, 0]], '#5f656b', [0, 1, 0]);
    for (var x = g.x0 + 18; x < g.x1 - 14; x += 26) quader(x, cy - 5, -g.t, x + 8, cy + 5, -g.t + 5, '#33383d');
    ctx.setLineDash([6 * K, 6 * K]);
    linie([g.x0, g.y1 + 3, 0], [g.x1, g.y1 + 3, 0], '#e8c547', 1.5);
    ctx.setLineDash([]);
    // 2) hintere Wände: Stirnwand immer, Längswand nur bei Halle 1 ganz hoch (sonst Brüstung)
    flaeche([[h.x0, h.y0, 0], [h.x0, h.y1, 0], [h.x0, h.y1, h.h], [h.x0, h.y0, h.h]], '#7d8b97', [1, 0, 0]);
    for (var yy = h.y0 + 10; yy < h.y1; yy += 10) linie([h.x0, yy, 0], [h.x0, yy, h.h], 'rgba(0,0,0,0.12)', 1);
    if (i === 0) {
      flaeche([[h.x0, h.y0, 0], [h.x1, h.y0, 0], [h.x1, h.y0, h.h], [h.x0, h.y0, h.h]], '#74818c', [0, 1, 0]);
      for (var xx = h.x0 + 12; xx < h.x1; xx += 12) linie([xx, h.y0, 0], [xx, h.y0, h.h], 'rgba(0,0,0,0.1)', 1);
      schrift('FEHNWERFT', (h.x0 + h.x1) / 2, h.y0 + 0.5, h.h - 22, 'x', 30, 'rgba(255,255,255,0.85)');
    } else {
      quader(h.x0, h.y0 - 3, 0, h.x1, h.y0, 16, '#6e7b86');
      for (var xs = h.x0; xs <= h.x1 - 5; xs += 67) quader(xs, h.y0 - 5, 0, xs + 5, h.y0, h.h, '#5b6670');
    }
    // 3) Schiff, Gerüst und Leute, Flutwasser
    if (e) {
      schiffZeichnen(e.m, e.st, false);
      if (!flut) dockArbeiter(s, e);
    }
    if (flut && flut.wasser > -g.t + 0.5) {
      var a0 = ctx.globalAlpha;
      ctx.globalAlpha = 0.72;
      fuellen([[g.x0, g.y0, flut.wasser], [g.x1, g.y0, flut.wasser], [g.x1, g.y1, flut.wasser], [g.x0, g.y1, flut.wasser]], '#3f7fa6');
      ctx.globalAlpha = a0;
      if (Math.random() < 0.7) {
        var bp = P(I.zz(g.x0, g.x1), I.zz(g.y0, g.y1), flut.wasser);
        I.teilchen({ x: bp[0], y: bp[1], vx: I.zz(-8, 8), vy: I.zz(-40, -15), g: 0, leben: 0.5, max: 0.5, farbe: '#d8f3ff', r: I.zz(1.2, 2.6), alpha: 0.8 });
      }
    }
    // 4) Brückenkran
    hallenKran(h, i, e);
    // 5) vordere Seite aufgeschnitten: Brüstung, Stützen, Traufträger
    quader(h.x0, h.y1, 0, h.x1, h.y1 + 3, 5, '#6e7b86');
    for (var xv = h.x0; xv <= h.x1 - 5; xv += 67) quader(xv, h.y1, 0, xv + 5, h.y1 + 5, h.h, '#5b6670');
    quader(h.x0, h.y1, h.h - 10, h.x1, h.y1 + 5, h.h, '#5b6670');
    if (i === 1) quader(h.x0, h.y0 - 5, h.h - 10, h.x1, h.y0, h.h, '#5b6670');
    // 6) Torseite zum Hafen: Rahmen, Rolltor (fährt beim Ausdocken hoch), Docktor unten
    var offen = flut ? flut.tor : 0;
    quader(h.x1 - 6, h.y0, 0, h.x1, h.y0 + 6, h.h, '#5b6670');
    quader(h.x1 - 6, h.y1 - 6, 0, h.x1, h.y1, h.h, '#5b6670');
    quader(h.x1 - 6, h.y0, h.h - 20, h.x1, h.y1, h.h, '#8796a2');
    var torUnten = 2 + (h.h - 22) * offen;
    if (torUnten < h.h - 21) {
      var a1 = ctx.globalAlpha;
      ctx.globalAlpha = a1 * 0.32;
      fuellen([[h.x1, h.y0 + 6, torUnten], [h.x1, h.y1 - 6, torUnten], [h.x1, h.y1 - 6, h.h - 20], [h.x1, h.y0 + 6, h.h - 20]], '#cfd8de');
      ctx.globalAlpha = a1;
      for (var zl = torUnten; zl < h.h - 20; zl += 8) linie([h.x1, h.y0 + 6, zl], [h.x1, h.y1 - 6, zl], 'rgba(220,230,235,0.35)', 1);
    }
    var docktor = flut ? -g.t * flut.senkung : 0;
    quader(g.x1, g.y0, -g.t, h.x1 + 3, g.y1, docktor, '#3f4850', '#59636c');
    // 7) Dach: offenes Fachwerk, hinten ein Stück Dach, Lampen
    quader(h.x0, h.y0, h.h, h.x1, h.y0 + 18, h.h + 3, '#5d6873');
    for (var xd = h.x0; xd <= h.x1; xd += 44) {
      linie([xd, h.y0, h.h + 1], [xd, h.y1, h.h + 1], '#46515b', 2.4);
      if (hell < 0.6) {
        var lp = P(xd + 22, cy, h.h - 4);
        I.licht({ x: lp[0], y: lp[1], r: 48 * K, farbe: 'rgba(255,226,160,0.38)' });
      }
    }
    linie([h.x0, h.y1, h.h + 1], [h.x1, h.y1, h.h + 1], '#46515b', 3);
    linie([h.x1, h.y0, h.h + 1], [h.x1, h.y1, h.h + 1], '#46515b', 3);
    if (hell < 0.55 && Math.sin(zt.echtT * 3 + i) > 0) {   // Warnlicht auf dem Dach
      var wl = P(h.x1 - 3, h.y0 + 3, h.h + 6);
      I.licht({ x: wl[0], y: wl[1], r: 12, farbe: 'rgba(255,60,40,0.75)' });
    }
  }

  function dockArbeiter(s, e) {
    if (!e.arbeitet || e.p.gestoppt) return;
    var m = e.m, ys = m.y + m.B / 2 + 7, xa = m.x + 6, xb = m.x + m.L * e.st.sicht - 4;
    if (xb - xa < 20) return;
    for (var x = xa; x <= xb; x += 30) linie([x, ys, m.zk], [x, ys, m.zk + m.top + 4], 'rgba(150,130,95,0.95)', 1.1);
    [0.35, 0.85].forEach(function (q) { linie([xa, ys, m.zk + m.top * q], [xb, ys, m.zk + m.top * q], 'rgba(150,130,95,0.95)', 2.2); });
    var n = I.figurenZahl(s, 'stahl', 8);
    for (var i = 0; i < n; i++) {
      var fx = xa + (xb - xa) * ((i + 0.5) / n), fz = m.zk + m.top * (i % 2 ? 0.85 : 0.35);
      var sp = P(fx, ys, fz);
      I.figur(sp[0], sp[1], I.HELM.stahl, 'schweissen', zt.animT * 1.3 + i, i % 3 ? 1 : -1, 0.6 + 0.5 * K);
    }
    if (n && Math.random() < 0.03) I.klang('klonk');
  }

  // Brückenkran: holt Blöcke am hinteren Hallenende und setzt sie im Dock ab
  function hallenKran(h, i, e) {
    var zb = h.h - 16, cy = (h.y0 + h.y1) / 2;
    quader(h.x0, h.y0, zb - 6, h.x1, h.y0 + 5, zb, '#c9a21c');
    quader(h.x0, h.y1 - 5, zb - 6, h.x1, h.y1, zb, '#c9a21c');
    var kx = h.x1 - 80, haken = zb - 24, last = false;
    if (e && e.arbeitet && !e.p.gestoppt && e.st.sicht < 1) {
      var ph = (zt.animT * 0.16 + i * 0.37) % 1, hol = h.x0 + 34;
      var ziel = e.m.x + e.m.L * Math.min(0.95, e.st.sicht + 0.03);
      if (ph < 0.15) { kx = hol; haken = zb - 24 - 50 * Math.sin(ph / 0.15 * Math.PI); last = ph > 0.075; }
      else if (ph < 0.5) { kx = hol + (ziel - hol) * I.weich((ph - 0.15) / 0.35); last = true; }
      else if (ph < 0.65) { kx = ziel; haken = zb - 24 - 50 * Math.sin((ph - 0.5) / 0.15 * Math.PI); last = ph < 0.575; }
      else kx = ziel + (hol - ziel) * I.weich((ph - 0.65) / 0.35);
    }
    if (last) {
      var bl = e.m.L / (e.st.sektionen || 8), bb = e.m.B * 0.45;
      quader(kx + 6 - bl / 2, cy - bb, haken - 16, kx + 6 + bl / 2, cy + bb, haken - 2, '#8b7262', '#a08676');
    }
    linie([kx + 6, cy, zb + 8], [kx + 6, cy, haken], '#2a2a2a', 1);
    quader(kx + 3, cy - 2, haken - 3, kx + 9, cy + 2, haken, '#d23b2a');
    quader(kx, h.y0 + 2, zb, kx + 12, h.y1 - 2, zb + 8, '#e3b51f');
    quader(kx - 3, cy - 9, zb + 8, kx + 15, cy + 9, zb + 14, '#3c4650');
  }

  // Dockhalle 2 noch nicht gebaut: freie Schotterfläche oder Baustelle
  function bauplatz(s, h) {
    var a = s.ausbau && s.ausbau.dockhalle2, A = WT.DATA.ausbau.dockhalle2;
    zone('bauplatz', h.x0, h.y0, 0, h.x1, h.y1, a ? h.h : 12);
    if (!a) {
      bodenRechteck(h.x0, h.y0, h.x1, h.y1, winter ? '#e3e7ea' : '#a59d8a');
      for (var i = 0; i < 90; i++) {   // Steinchen im Schotter
        var p = P(h.x0 + zufall(i) * (h.x1 - h.x0), h.y0 + zufall(i + 99) * (h.y1 - h.y0), 0);
        ctx.fillStyle = i % 3 ? 'rgba(60,50,40,0.22)' : 'rgba(255,255,255,0.25)';
        ctx.fillRect(p[0], p[1], 2 * K, Math.max(1, K));
      }
      ctx.fillStyle = winter ? 'rgba(255,255,255,0.5)' : 'rgba(95,130,70,0.75)';
      for (var k = 0; k < 16; k++) {   // Gras wächst am Rand
        var g = P(h.x0 + zufall(k + 300) * (h.x1 - h.x0), k % 2 ? h.y0 + 5 : h.y1 - 5, 0);
        ctx.beginPath(); ctx.ellipse(g[0], g[1], 10 * K, 3 * K, 0, 0, Math.PI * 2); ctx.fill();
      }
      quader(h.x1 - 80, h.y0 + 22, 0, h.x1 - 54, h.y0 + 30, 8, '#2e6f9e');
      quader(h.x1 - 80, h.y0 + 31, 0, h.x1 - 54, h.y0 + 39, 8, '#b03a2e');
      for (var r = 0; r < 3; r++) quader(h.x0 + 40, h.y0 + 70 + r * 5, 0, h.x0 + 130, h.y0 + 74 + r * 5, 4, '#7d858c', '#9aa3aa');
      return;
    }
    var f = I.klemm(1 - (a.fertig - s.woche) / A.wochen, 0, 1), gr = h.g;
    bodenRechteck(h.x0, h.y0, h.x1, h.y1, '#b4b8bb');
    fuellen([[gr.x0, gr.y0, -gr.t * f], [gr.x1, gr.y0, -gr.t * f], [gr.x1, gr.y1, -gr.t * f], [gr.x0, gr.y1, -gr.t * f]], '#6b5f50');
    var hoch = h.h * I.klemm(f * 1.4 - 0.2, 0, 1);
    if (hoch > 2) {
      for (var xs = h.x0; xs <= h.x1 - 5; xs += 67) {
        quader(xs, h.y0 - 5, 0, xs + 5, h.y0, hoch, '#5b6670');
        quader(xs, h.y1, 0, xs + 5, h.y1 + 5, hoch, '#5b6670');
      }
    }
    turmkran(h.x0 + 230, h.y1 + 22, 170, zt.animT * 0.15);
  }

  function turmkran(x, y, hoch, winkel) {
    quader(x - 4, y - 4, 0, x + 4, y + 4, hoch, '#e0b020');
    for (var z = 10; z < hoch; z += 14) linie([x + 4, y + 4, z], [x + 4, y + 4, z + 14], '#8a6d10', 1);
    var cx = Math.cos(winkel), cy = Math.sin(winkel);
    linie([x - cx * 40, y - cy * 40, hoch + 4], [x + cx * 150, y + cy * 150, hoch + 4], '#e0b020', 3);
    quader(x - cx * 40 - 6, y - cy * 40 - 6, hoch - 4, x - cx * 40 + 6, y - cy * 40 + 6, hoch + 6, '#6b6f73');
    var tx = x + cx * 110, ty = y + cy * 110, haken = hoch * 0.45 + Math.sin(zt.animT * 0.7) * 20;
    linie([tx, ty, hoch + 4], [tx, ty, haken], '#222', 1);
    quader(tx - 8, ty - 5, haken - 8, tx + 8, ty + 5, haken, '#7d858c');
    if (hell < 0.55 && Math.sin(zt.echtT * 3) > 0) { var l = P(x, y, hoch + 8); I.licht({ x: l[0], y: l[1], r: 12, farbe: 'rgba(255,60,40,0.75)' }); }
  }

  /* ---------- Ausrüstungspier mit Kaikränen --------------------------------- */
  // Kran 2 kommt mit Dockhalle 2 dazu und bedient das äußere Schiff im Päckchen
  var KRAENE = [
    { x: 900, y: -141, h: 250, kai: 0, farbe: '#2f6fb0', dunkel: '#1d4a78', w0: 1.75 },
    { x: 760, y: -141, h: 225, kai: 1, farbe: '#c0392b', dunkel: '#7d2318', w0: 1.4 }
  ];
  function kraeneVon(s) { return s.docks.length > 1 ? KRAENE : KRAENE.slice(0, 1); }

  function pier(s) {
    quader(KAI - 2, PIER.y0, -9, PIER.x0, PIER.y1, 2, '#8d9298', '#a5aaaf');
    quader(PIER.x0, PIER.y0, -9, PIER.x1, PIER.y1, 2, '#8d9298', '#a5aaaf');
    [PIER.y0 + 4, PIER.y0 + 20].forEach(function (y) { linie([PIER.x0, y, 2], [PIER.x1, y, 2], 'rgba(60,64,70,0.7)', 0.8); });   // Kranschienen
    for (var x = PIER.x0 + 10; x < PIER.x1; x += 40) {
      quader(x, PIER.y1 - 5, 2, x + 4, PIER.y1 - 1, 6, '#26292d');
      quader(x + 14, PIER.y1, -8, x + 24, PIER.y1 + 2, 0, '#1b1b1b');
    }
    for (var xl = PIER.x0 + 40; xl < PIER.x1; xl += 120) {
      linie([xl, PIER.y0 + 4, 2], [xl, PIER.y0 + 4, 34], '#3a3f44', 1.2);
      if (hell < 0.6) { var l = P(xl, PIER.y0 + 4, 34); I.licht({ x: l[0], y: l[1], r: 40 * K, farbe: 'rgba(255,230,170,0.45)' }); }
    }
    zone('pier', KAI - 2, PIER.y0, -9, PIER.x1, PIER.y1, 30);
    kraeneVon(s).forEach(kranTurm);
  }
  function kranTurm(k) {
    quader(k.x - 11, k.y - 9, 2, k.x + 11, k.y + 9, 9, k.dunkel);
    quader(k.x - 6, k.y - 6, 9, k.x + 6, k.y + 6, k.h, k.farbe);
    for (var z = 14; z < k.h; z += 16) linie([k.x + 6, k.y + 6, z], [k.x + 6, k.y - 6, z + 16], k.dunkel, 1);
  }
  // Ausleger über den Schiffen (wird nach den Schiffen gezeichnet, er ist höher als sie)
  function kranAusleger(s, k) {
    var arbeit = s.projekte.some(function (p) {
      return (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && !p.gestoppt && (s.docks.length < 2 || (p.kai || 0) === k.kai);
    });
    var reich = 170 + k.kai * 35, w = k.w0 + Math.sin(zt.animT * 0.12 + k.kai * 2) * (arbeit ? 0.45 : 0.05);
    var cx = Math.cos(w), cy = Math.sin(w), z = k.h + 6;
    quader(k.x - 9, k.y - 9, k.h, k.x + 9, k.y + 9, k.h + 12, k.farbe, '#e9e5da');
    linie([k.x - cx * 45, k.y - cy * 45, z], [k.x + cx * reich, k.y + cy * reich, z + 10], k.farbe, 3.2);
    linie([k.x, k.y, z + 26], [k.x + cx * reich, k.y + cy * reich, z + 10], k.farbe, 1);
    quader(k.x - cx * 45 - 7, k.y - cy * 45 - 7, z - 10, k.x - cx * 45 + 7, k.y - cy * 45 + 7, z + 4, '#6b6f73');
    var tx = k.x + cx * (reich - 20), ty = k.y + cy * (reich - 20);
    var haken = arbeit ? 70 + Math.sin(zt.animT * 0.5 + k.kai) * 40 : z - 30;
    linie([tx, ty, z + 8], [tx, ty, haken], '#222', 1);
    if (arbeit) quader(tx - 7, ty - 6, haken - 12, tx + 7, ty + 6, haken, k.kai ? '#8a6d3b' : '#3f7f6a');
    if (hell < 0.55 && Math.sin(zt.echtT * 3 + 1 + k.kai) > 0) { var l = P(k.x, k.y, z + 18); I.licht({ x: l[0], y: l[1], r: 12, farbe: 'rgba(255,60,40,0.75)' }); }
  }
  // Zwei Schlepper liegen am Ende des Piers bereit
  function schlepperAmPier() {
    [1005, 1040].forEach(function (x, i) {
      var y = -163, b = Math.sin(zt.echtT * 1.4 + i) * 0.5;
      quader(x - 14, y - 5, WZ + b, x + 14, y + 5, WZ + 6 + b, '#c8402e', '#3b3f44');
      quader(x - 6, y - 3, WZ + 6 + b, x + 4, y + 3, WZ + 12 + b, '#f0ede4');
    });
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

  function ausdocken(s, dt) {
    var sl = I.stapellauf();
    if (!sl) return null;
    sl.t += dt;
    var t = sl.t, i = sl.dock || 0, g = HALLEN[i].g, p = WT.Logic.projekt(s, sl.projekt);
    var m = masse(sl.typ, 0, 0, 0), dockY = (g.y0 + g.y1) / 2, dockX = g.x0 + (g.x1 - g.x0 - m.L) / 2;
    var zielY = p ? liegeY(s, p) : PIER.y1 + 4 + m.B / 2;
    var wasser = -g.t + (WZ + g.t) * I.weich((t - 0.6) / 3.6);
    if (t > 9.8) wasser = WZ - (WZ + g.t) * I.weich((t - 9.8) / 1.1);
    // Im Dock hebt das Flutwasser das Schiff von den Pallen, draußen liegt es tiefer im Wasser
    var kiel = -g.t + 4 + 4 * I.weich((t - 2.6) / 1.4);
    kiel += (kielSchwimmend(m) - kiel) * I.weich((t - 6.2) / 2.4);
    var oben = P(g.x1, dockY, 20);
    if (t > 0.3 && !sl.isoVentile) { sl.isoVentile = true; I.klang('wasser'); I.schwebeText('Flutventile auf!', oben[0], oben[1] - 20, '#bfe9ff', 24); }
    if (t > 0.3 && t < 4.5) {
      for (var k = 0; k < 3; k++) {
        var q = P(g.x1 - 2, dockY + I.zz(-g.t, g.t), -6 - k * 8);
        I.teilchen({ x: q[0], y: q[1], vx: I.zz(-150, -80), vy: I.zz(-70, -20), g: 260, leben: 0.6, max: 0.6, farbe: '#d8f3ff', r: I.zz(1.5, 3), alpha: 0.8 });
      }
    }
    if (t > 3.2 && !sl.isoSchwimmt) { sl.isoSchwimmt = true; var sp = P(dockX + m.L / 2, dockY, 90); I.schwebeText('Sie schwimmt!', sp[0], sp[1], '#ffffff', 28); }
    var tor = I.weich((t - 4.2) / 1.4), senkung = I.weich((t - 4.6) / 1);
    if (t > 9.8) { tor = 1 - I.weich((t - 9.8) / 1); senkung = 1 - I.weich((t - 9.8) / 0.8); }
    if (t > 5.2 && !sl.isoHupe) { sl.isoHupe = true; I.wackeln(0.3); I.klang('horn'); var hp = P(dockX + m.L, dockY, 130); I.schwebeText('TUUUUUT!', hp[0], hp[1], '#ffe08a', 34); }
    if (t > 5.6 && t < 9.5) {
      sl.isoFeuer = (sl.isoFeuer || 0) - dt;
      if (sl.isoFeuer <= 0) { var fp = P(I.zz(800, 1100), I.zz(-250, 150), I.zz(220, 300)); I.feuerwerk(fp[0], fp[1]); sl.isoFeuer = I.zz(0.25, 0.6); }
    }
    if (t > 7 && !sl.isoKonfetti) { sl.isoKonfetti = true; I.klang('jubel'); var kp = P(KAI - 20, 330, 10); I.konfetti(kp[0], kp[1], 140); }
    var x = dockX + (PIER_X - dockX) * I.weich((t - 5.8) / 3.2);
    var y = dockY + (zielY - dockY) * I.weich((t - 9) / 1.7);
    m.x = x; m.y = y; m.zk = kiel; m.name = sl.name;
    if (t >= sl.dauer) {
      schiffe[sl.projekt] = { x: PIER_X, y: zielY };
      I.stapellaufEnde();
    }
    return { p: p, m: m, dock: i, wasser: wasser, tor: tor, senkung: senkung, drinnen: x < KAI - 30,
      st: { sicht: 1, stufe: 0, lackiert: true, fertig: false, rauch: t > 5.8 }, faehrt: t > 5.8 && t < 10.8 };
  }

  // Alle schwimmenden Schiffe: Position fortschreiben, Liste zum Zeichnen
  function schwimmer(s, dt, tempo, aus, z) {
    var liste = [], warte = I.stapelWarte();
    s.projekte.forEach(function (p) {
      if (!amPier(p) || (aus && aus.p === p)) return;
      if (warte.some(function (w) { return w.id === p.id; })) return;
      var zielY = liegeY(s, p), zielX = p.phase === 'probefahrt' && p.probefahrtRest > 0 ? AUSSER : PIER_X;
      var r = schiffe[p.id] || (schiffe[p.id] = { x: PIER_X, y: zielY });
      var v = 170 * Math.max(1, tempo) * dt, faehrt = false;
      if (Math.abs(zielY - r.y) > 0.5 && Math.abs(r.x - PIER_X) < 2) { r.y += I.klemm(zielY - r.y, -v * 0.3, v * 0.3); faehrt = true; }
      else if (Math.abs(zielX - r.x) > 1) { r.x += I.klemm(zielX - r.x, -v, v); faehrt = true; }
      if (r.x > AUSSER - 5) return;
      var m = masse(p.typ, r.x, r.y, 0);
      m.zk = kielSchwimmend(m) + Math.sin(zt.echtT * 1.6 + p.id) * (s.wetter === 'sturm' ? 2.2 : 0.8);
      m.name = p.name;
      var st = I.zustandFuer(p, z);
      st.rauch = faehrt || p.phase === 'probefahrt';
      st.rauchDunkel = p.ergebnis && p.ergebnis.some(function (b) { return b.gewerk === 'maschine' && !b.ok; });
      liste.push({ p: p, m: m, st: st, faehrt: faehrt, arbeitet: !faehrt && (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && !p.gestoppt });
    });
    if (aus && !aus.drinnen) liste.push(aus);
    geister = geister.filter(function (g) {
      g.x += 150 * dt;
      var m = masse(g.typ, g.x, g.y, 0);
      m.zk = kielSchwimmend(m);
      liste.push({ m: m, st: { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, flagge: true, rauch: true }, faehrt: true });
      return g.x < AUSSER;
    });
    return liste.sort(function (a, b) { return a.m.y - b.m.y; });
  }

  function schwimmerZeichnen(e, s) {
    schiffZeichnen(e.m, e.st, true);
    var m = e.m;
    if (e.p) zone('schiff:' + e.p.id, m.x, m.y - m.B / 2, m.zk, m.x + m.L, m.y + m.B / 2, m.zk + m.f.oben * m.hd);
    // Bugwelle und Kielwasser
    if (e.faehrt) {
      var bw = P(m.x + m.L, m.y, WZ);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.ellipse(bw[0], bw[1], 10 * K, 4 * K, 0, 0, Math.PI * 2); ctx.fill();
      schlepper(m.x + m.L + 28, m.y);
      schlepper(m.x - 28, m.y);
    }
    if (!e.arbeitet) return;
    // Ausrüster an Deck, einer läuft auf dem Pier
    var gewerke = ['maschine', 'elektro', 'technik', 'innenausbau'].filter(function (g) { return I.aktiv(e.p, g); });
    var k = 0;
    gewerke.forEach(function (g) {
      var n = I.figurenZahl(s, g, 3);
      for (var i = 0; i < n; i++, k++) {
        var gehen = k % 3 === 0, fx = m.x + m.L * (0.12 + (k * 0.17) % 0.72) + (gehen ? Math.sin(zt.animT * 0.6 + k) * 14 : 0);
        var fp = P(fx, m.y + m.B * (k % 2 ? 0.32 : 0.1), m.zk + m.top);
        I.figur(fp[0], fp[1], I.HELM[g], gehen ? 'gehen' : (g === 'elektro' || g === 'maschine' ? 'schweissen' : 'stehen'), zt.animT + k, k % 2 ? 1 : -1, 0.55 + 0.45 * K);
      }
    });
    if (gewerke.length && e.p.kai !== 1) {
      var px = PIER.x0 + 40 + (Math.sin(zt.animT * 0.3) + 1) / 2 * (PIER.x1 - PIER.x0 - 80);
      var pp = P(px, PIER.y0 + 12, 2);
      I.figur(pp[0], pp[1], I.HELM[gewerke[0]], 'gehen', zt.animT, Math.cos(zt.animT * 0.3) > 0 ? 1 : -1, 0.55 + 0.45 * K);
    }
    if (zt.funkenTempo > 0 && Math.random() < 0.06) {
      var fu = P(m.x + m.L * I.zz(0.3, 0.8), m.y + m.B / 2, m.zk + m.top + I.zz(5, 30));
      I.funken(fu[0], fu[1], 3);
    }
  }

  // Spiegelbilder der schwimmenden Schiffe, nur auf dem Wasser
  function spiegelbilder(liste) {
    ctx.save();
    pfad([[KAI, HORIZONT - KAI, WZ], [UFER, HORIZONT - UFER, WZ], [UFER, 3000, WZ], [KAI, 3000, WZ]]);
    ctx.clip();
    ctx.globalAlpha = 0.16;
    spiegel = true;
    liste.forEach(function (e) { if (e.m.x > KAI - 10) schiffZeichnen(e.m, e.st, true); });
    spiegel = false;
    ctx.restore();
  }

  function beschriftung(liste, s, aus) {
    var alle = liste.slice();
    HALLEN.forEach(function (h, i) { if (i < s.docks.length) { var e = dockSchiff(s, i, aus); if (e) alle.push(e); } });
    alle.forEach(function (e) {
      if (!e.p) return;
      var m = e.m, oben = e.p.phase === 'dock' || (e.st.stufe || 0) < 0.05 ? m.top + 14 : m.f.oben * m.hd + 10;
      var aussen = e.p.kai === 1 && m.y > PIER.y1 + 10 + m.B / 2;   // Päckchen: Schild unter den Rumpf
      var a = aussen ? P(m.x + m.L * 0.45, m.y + m.B / 2, m.zk) : P(m.x + m.L / 2, m.y, m.zk + oben);
      if (aussen) a[1] += 22;
      ctx.font = '600 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      var name = '„' + e.p.name + '"' + (aussen ? ' · Pierplatz 2' : '');
      ctx.strokeText(name, a[0], a[1]);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(name, a[0], a[1]);
      ctx.textAlign = 'left';
      var p = e.p, y = aussen ? a[1] + 22 : a[1] - 18;
      if (p.gestoppt) I.schild('Stillstand', a[0], y, '#ff6b5b');
      else if (p.wartetAuf && p.wartetAuf.length && p.phase !== 'dock') I.schild('Wartet auf Material/Leute', a[0], y, '#f2b927');
      else if (p.wartetAufKai) I.schild('Kai belegt', a[0], y, '#f2b927');
      else if (p.phase === 'ueberfuehrung') I.schild('Wartet auf die Emsüberführung', a[0], y, '#6cb6ff');
    });
  }

  /* ---------- Maus: Bereiche zum Überfahren und Anklicken ----------------- */
  // Merkt sich die Umrisslinie (konvexe Hülle) eines Kastens auf dem Bild
  function zone(id, x0, y0, z0, x1, y1, z1) {
    if (spiegel) return;
    var pts = [];
    [x0, x1].forEach(function (x) { [y0, y1].forEach(function (y) { [z0, z1].forEach(function (z) { pts.push(P(x, y, z)); }); }); });
    pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function kreuz(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    function haelfte(liste) {
      var h = [];
      liste.forEach(function (p) {
        while (h.length > 1 && kreuz(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
        h.push(p);
      });
      return h.slice(0, -1);
    }
    zonen.push({ id: id, huelle: haelfte(pts).concat(haelfte(pts.slice().reverse())) });
  }
  function innen(poly, x, y) {
    var drin = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) drin = !drin;
    }
    return drin;
  }
  // Oberster Bereich unter dem Mauszeiger (zuletzt gezeichnet = vorn)
  function treffer(x, y) {
    for (var i = zonen.length - 1; i >= 0; i--) if (innen(zonen[i].huelle, x, y)) return zonen[i].id;
    return null;
  }
  function markeZeichnen() {
    zonen.forEach(function (z) {
      if (z.id !== markiert) return;
      ctx.save();
      ctx.beginPath();
      z.huelle.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,215,110,0.08)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,215,110,0.95)'; ctx.lineWidth = 2; ctx.shadowColor = '#ffcf5a'; ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.restore();
    });
  }

  // Störfall: Gebäude rot umranden, darüber ein pulsierendes Warnzeichen (Klickziel, siehe stoerfallTreffer)
  var stoerZiel = null;
  function stoerfallZeichnen(s) {
    stoerZiel = null;
    var sf = s.stoerfall, zo = sf && zonen.filter(function (z) { return z.id === sf.ort; })[0];
    if (!zo) return;
    var puls = 0.5 + 0.5 * Math.sin(Date.now() / 1000 * 7), x = 0, y = Infinity;   // pulsiert auch in der Pause
    zo.huelle.forEach(function (q) { x += q[0] / zo.huelle.length; y = Math.min(y, q[1]); });
    var r = I.klemm(12 * kam.zz, 12, 26);
    y -= r * 1.6 + puls * 4;
    stoerZiel = { id: zo.id, x: x, y: y, r: r };
    ctx.save();
    ctx.beginPath();
    zo.huelle.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,80,60,' + (0.06 + 0.1 * puls) + ')'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,70,0.9)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.shadowColor = '#ff5a3c'; ctx.shadowBlur = 10 + 10 * puls;
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.95, y + r * 0.7); ctx.lineTo(x - r * 0.95, y + r * 0.7); ctx.closePath();
    ctx.fillStyle = puls > 0.5 ? '#ffcf3a' : '#ff9d2e'; ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#3a1a10'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#3a1a10'; ctx.font = '900 ' + Math.round(r) + 'px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y + r * 0.15);
    ctx.restore();
  }
  // Klick trifft das Warnzeichen (großzügig) oder das betroffene Gebäude
  function stoerfallTreffer(x, y) {
    if (!stoerZiel) return false;
    var dx = x - stoerZiel.x, dy = y - stoerZiel.y;
    if (dx * dx + dy * dy < Math.pow(stoerZiel.r * 1.8, 2)) return true;
    var zo = zonen.filter(function (z) { return z.id === stoerZiel.id; })[0];
    return !!zo && innen(zo.huelle, x, y);
  }

  /* ---------- Szene --------------------------------------------------------- */
  function szene(s, dt, tempo, z, wetter) {
    I = WT.Render.intern;
    ctx = I.ctx();
    zt = I.zeit();
    zTag = z;
    winter = s.wetter === 'schnee';
    dA = I.klemm(zt.animT - letzteAnimT, 0, 0.5); letzteAnimT = zt.animT;
    leute = Object.keys(s.personal).reduce(function (a, g) { return a + s.personal[g].stamm + s.personal[g].leih; }, 0);
    zonen = [];
    kameraBewegen(dt);
    einpassen();
    sonneSetzen(z);
    var aus = ausdocken(s, dt);
    kameraAusdocken(aus);
    var liste = schwimmer(s, dt, tempo, aus, z);
    var kraene = kraeneVon(s);

    if (!haeuser) siedlungAnlegen();
    horizont(wetter);
    ruheEbenen(s, wetter);
    ebeneZeigen(0);
    wellen();
    bojen();
    emsVerkehr(dt);
    kanalVerkehr(dt);
    ebeneZeigen(1);
    stadtVerkehrHinten();
    ebeneZeigen(2);
    schornsteinRauch();
    wolkenSchattenZeichnen(dt, wetter);
    spiegelbilder(liste);
    werftVerkehr(s);

    zaun(TOR_X, GELAENDE.ecke, TOR_X, 343);
    zaun(TOR_X, GELAENDE.ecke, GELAENDE.knick, GELAENDE.ecke);
    zaun(GELAENDE.knick, Math.max(GELAENDE.y0, HORIZONT - GELAENDE.knick + 6), GELAENDE.knick, GELAENDE.ecke);
    schafe(true);
    for (var b = 0; b < 9; b++) baum(-420 + b * 31 + zufall(b) * 8, 120 + zufall(b + 9) * 55, 9 + zufall(b + 3) * 3);
    verwaltung(s);
    pfoertner(dt);
    kantine(s);
    sozialgebaeude(s);
    schlepperAmPier();
    pier(s);
    beweglichZeichnen(0);
    halle(s, 0, aus);
    beweglichZeichnen(1);
    liste.forEach(function (e) { if (e.m.y < 190) schwimmerZeichnen(e, s); });
    kraene.forEach(function (k) { kranAusleger(s, k); });
    halle(s, 1, aus);
    liste.forEach(function (e) { if (e.m.y >= 190) schwimmerZeichnen(e, s); });
    beweglichZeichnen(2);
    blocklager(s);
    stahllager(s);
    fertigung(s);
    beweglichZeichnen(3);
    zaun(TOR_X, 377, TOR_X, GELAENDE.y1);
    zaun(TOR_X, GELAENDE.y1, KAI, GELAENDE.y1);
    for (var x = TOR_X + 20; x < KAI; x += 46) baum(x + zufall(x) * 10, GELAENDE.y1 + 10, 9 + zufall(x + 1) * 3);
    siedlungVorn();
    hallenUmriss = zonen.filter(function (z) { return z.id.indexOf('halle:') === 0; }).map(function (z) { return z.huelle; });
    moewen(s, dt);
    nebel(s, z);
    markeZeichnen();
    stoerfallZeichnen(s);
    beschriftung(liste, s, aus);
  }

  /* ---------- Schnittstelle --------------------------------------------- */
  // Wo Texte zu Signalen erscheinen
  function ort(name) {
    if (!I) { I = WT.Render.intern; ctx = I.ctx(); einpassen(); }
    if (name === 'fertigung') return P(65, 440, 90);
    if (name === 'dock') return P(400, 140, 150);
    return P(860, -60, 150);
  }

  function signal(sig, s) {
    if (sig.typ === 'ablieferung') {
      var r = schiffe[sig.projekt];
      var p = WT.Logic.projekt(s, sig.projekt);
      geister.push({ typ: sig.typSchiff, x: Math.min(r ? r.x : PIER_X, PIER_X), y: r ? r.y : PIER.y1 + 40 });
      delete schiffe[sig.projekt];
      if (p) delete schiffe[p.id];
    }
  }

  // Maße und Hilfen für die 3D-Ansicht (render-3d.js): beide Ansichten zeigen dieselbe Werft
  function weltFuer3D() {
    I = I || WT.Render.intern;
    if (!haeuser) siedlungAnlegen();
    return { WZ: WZ, KAI: KAI, UFER: UFER, HALLEN: HALLEN, GELAENDE: GELAENDE, TOR_X: TOR_X, FERTIGUNG: FERTIGUNG,
      SOZIAL: SOZIAL, KANTINE: KANTINE, VERWALTUNG: VERWALTUNG, LAGER: LAGER, STAHL: STAHL, CONTAINER: CONTAINER,
      PIER: PIER, PIER_X: PIER_X, AUSSER: AUSSER, KRAENE: KRAENE, KANAL: KANAL, DEICH: DEICH, VORSTADT: VORSTADT,
      PARKPLATZ: PARKPLATZ, ROH: ROH, haeuser: haeuser, strassen: strassen(), masse: masse, breite: breite, kielSchwimmend: kielSchwimmend,
      liegeY: liegeY, amPier: amPier, kraeneVon: kraeneVon,
      // für Fahrzeuge, Leute und Verkehr (render-3d-leben.js)
      HORIZONT: HORIZONT, STADT: STADT, PIERWEG: PIERWEG, WEGE: WEGE, GAENGE: GAENGE, GANG_HELM: GANG_HELM, LATERNEN: LATERNEN,
      STADT_WEGE: STADT_WEGE, VORSTADT_WEGE: VORSTADT_WEGE, SCHAFE: SCHAFE, MOEWEN: MOEWEN, BOJEN: BOJEN, VERKEHR: VERKEHR,
      BOOTE: BOOTE, AUTO: AUTO, schafHoehe: schafHoehe, wegLaenge: wegLaenge, wegPunkt: wegPunkt, pendel: pendel,
      staplerTeile: staplerTeile, blockwagenTeile: blockwagenTeile, lkwTeile: lkwTeile, pkwTeile: pkwTeile };
  }

  WT.RenderIso = { szene: szene, ort: ort, signal: signal, treffer: treffer, stoerfallTreffer: stoerfallTreffer, welt: weltFuer3D,
    markieren: function (id) { markiert = id; },
    kamera: { zoomen: zoomen, schieben: schieben, fokus: fokus, ganz: ganz, zoom: function () { return kam.zz; } } };
})(typeof window !== 'undefined' ? window : globalThis);
