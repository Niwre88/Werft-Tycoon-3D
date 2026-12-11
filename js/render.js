/* ==========================================================================
   Werft-Tycoon – Anzeige der Werft (Canvas). Liest nur den Spielstand,
   verändert ihn nie. Alle Grafik ist hier selbst gezeichnet.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  // Die Szene ist für 1280 x 520 gebaut. Auf breiten Bildschirmen wird sie seitlich erweitert:
  // W = sichtbare Breite, LI/RE = linker/rechter Rand in Szenen-Koordinaten (LI ist dann negativ).
  var BASIS = 1280, W = 1280, H = 520, LI = 0, RE = 1280;
  var BODEN = 360, WASSER = 392;
  var DOCK = { x0: 310, x1: 822, boden: 478 };
  var TOR = { x0: 822, x1: 838 };
  var KAI_X = 866, AUSSER_SICHT = 1500;   // AUSSER_SICHT wächst mit der Bildbreite
  var HALLE = { x0: 20, x1: 230, oben: 200, tor0: 48, tor1: 202, torOben: 252 };   // Fertigungshalle
  var DOCKHALLE = { x0: 232, x1: 852, dach: 70, innen: 96 };                        // überdachtes Baudock
  var STAPEL_X = 240;   // Blocklager in der Dockhalle, links vom Dock
  var KRAN = { links: 240, rechts: 836, y: 116 };   // Brückenkran unter dem Hallendach
  var TAGESLAENGE = 60;   // Sekunden Spielanimation für einen Tag

  /* Schiffsformen: Bruchteile von Länge (x) und Rumpfhöhe (y, nach oben). Heck links, Bug rechts.
     Aufbauten: fenster = Fensterreihe, bullaugen = runde Fenster, luken = Lüftungsöffnungen in Reihen. */
  var FORMEN = {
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
      L: 420, H: 58, tiefgang: 0.45, oben: 4.7,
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
    }
  };

  var cv, ctx;
  var animT = 0, echtT = 0;
  var partikel = [], texte = [], geister = [], wolken = [], sterne = [], moewen = [];
  var lichter = [], lichtFlaechen = [];
  var schiffe = {};
  var stapellauf = null;
  var stapelWarte = [];   // zweites Ausdocken wartet, bis das erste fertig ist
  var ansicht = 0;        // welche Dockhalle aufgeschnitten gezeigt wird (0 = Halle 1, 1 = Halle 2)
  var modus = 'iso';      // '3d' = 3D-Ansicht (render-3d.js), 'iso' = Schrägansicht (render-iso.js), 'seite' = Seitenansicht
  var blitz = 0, wackeln = 0, blitzPfad = null;

  /* ---------- Hilfen ---------------------------------------------------- */
  function hex(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function mischen(a, b, t) {
    var x = hex(a), y = hex(b);
    return 'rgb(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' + Math.round(x[1] + (y[1] - x[1]) * t) + ',' + Math.round(x[2] + (y[2] - x[2]) * t) + ')';
  }
  function mischenHex(a, b, t) {
    var x = hex(a), y = hex(b), r = '#';
    for (var i = 0; i < 3; i++) { var v = Math.round(x[i] + (y[i] - x[i]) * t); r += (v < 16 ? '0' : '') + v.toString(16); }
    return r;
  }
  function klang(name) { if (WT.Sound) WT.Sound.spiele(name); }
  function klemm(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function weich(t) { t = klemm(t, 0, 1); return t * t * (3 - 2 * t); }
  function zz(a, b) { return a + Math.random() * (b - a); }

  function form(typ) { return FORMEN[typ] || FORMEN.tiertransporter; }
  function bloeckeVon(p) { return WT.DATA.schiffe[p.typ].bloecke; }
  // Das Schiff im Dock der gerade gezeigten Halle
  function dockProjekt(s) {
    if (stapellauf) return null;
    return s.projekte.filter(function (x) { return x.phase === 'dock' && (x.dock === ansicht || (x.dock == null && ansicht === 0)); })[0];
  }
  function halleZeigen(i) { ansicht = i; }
  function anteil(p, paket) { return p.arbeit[paket].soll ? p.arbeit[paket].ist / p.arbeit[paket].soll : 1; }
  function dockX(f) { return DOCK.x0 + (DOCK.x1 - DOCK.x0 - f.L) / 2; }
  function dockKiel() { return DOCK.boden - 8; }
  function schwimmKiel(f) { return WASSER + f.H * f.tiefgang; }

  /* ---------- Start ------------------------------------------------------ */
  function init(canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
    for (var i = 0; i < 14; i++) wolken.push({ x: zz(-800, 2100), y: zz(30, 170), s: zz(0.6, 1.4), v: zz(4, 12) });
    for (var k = 0; k < 160; k++) sterne.push({ x: zz(-800, 2100), y: zz(0, 260), r: zz(0.4, 1.4), f: zz(0, 6) });
    for (var m = 0; m < 6; m++) moewen.push({ x: zz(-600, 1900), y: zz(60, 200), v: zz(20, 45), p: zz(0, 6) });
    groesse();
    window.addEventListener('resize', groesse);
  }

  // Höchstens so viele Bildpunkte wie ein scharfes 2560er-Bild. Auf 4K-Schirmen mit Skalierung wäre
  // es sonst ein Vielfaches, und Szene plus Zwischenbilder kosten entsprechend mehr Zeit und Speicher.
  var MAX_PIXEL = 4200000;
  function groesse() {
    var breite = cv.clientWidth || BASIS, hoehe = cv.clientHeight || Math.round(breite * H / BASIS);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (breite * hoehe * dpr * dpr > MAX_PIXEL) dpr = Math.sqrt(MAX_PIXEL / (breite * hoehe));
    // Sichtbare Breite: so breit wie das Fenster es verlangt, höchstens 2,2-fach
    W = Math.round(Math.min(BASIS * 2.2, Math.max(BASIS, H * breite / hoehe)));
    LI = -Math.round((W - BASIS) / 2);
    RE = LI + W;
    AUSSER_SICHT = Math.max(1500, RE + 260);
    cv.width = Math.round(breite * dpr);
    cv.height = Math.round(hoehe * dpr);
  }

  /* ---------- Partikel --------------------------------------------------- */
  function teilchen(o) { if (partikel.length < 900) partikel.push(o); }

  function funken(x, y, n) {
    for (var i = 0; i < n; i++) {
      teilchen({ x: x, y: y, vx: zz(-80, 80), vy: zz(-140, -30), g: 420, leben: zz(0.3, 0.7), max: 0.7,
        farbe: Math.random() < 0.5 ? '#ffd36b' : '#ff9a3c', r: zz(1, 2), leuchtet: true });
    }
  }
  function rauch(x, y, dunkel) {
    teilchen({ x: x, y: y, vx: zz(8, 22), vy: zz(-30, -18), g: 0, leben: 2.5, max: 2.5,
      farbe: dunkel ? '#26221f' : '#b7bcc0', r: zz(4, 7), wachsen: 6, alpha: dunkel ? 0.75 : 0.5 });
  }
  function scherben(x, y) {
    for (var i = 0; i < 40; i++) {
      teilchen({ x: x, y: y, vx: zz(-160, 160), vy: zz(-220, 40), g: 500, leben: zz(0.6, 1.3), max: 1.3,
        farbe: i % 3 ? '#7fd18b' : '#ffffff', r: zz(1.5, 3), eckig: true });
    }
    for (var k = 0; k < 30; k++) {
      teilchen({ x: x, y: y, vx: zz(-90, 90), vy: zz(-120, 10), g: 200, leben: zz(0.8, 1.6), max: 1.6,
        farbe: '#fff8e1', r: zz(3, 6), wachsen: 3, alpha: 0.8 });
    }
  }
  function konfetti(x, y, n) {
    var farben = ['#ff4d4d', '#ffd23f', '#3ec1ff', '#7cff6b', '#ff7ae0', '#ffffff'];
    for (var i = 0; i < n; i++) {
      teilchen({ x: x, y: y, vx: zz(-220, 220), vy: zz(-380, -120), g: 260, leben: zz(2, 3.5), max: 3.5,
        farbe: farben[i % farben.length], r: zz(2, 4), eckig: true, flattern: zz(0, 6) });
    }
  }
  function feuerwerk(x, y) {
    klang('feuerwerk');
    var farbe = ['#ffcf4d', '#ff6b6b', '#7ad7ff', '#b6ff7a', '#ff9df0'][Math.floor(Math.random() * 5)];
    for (var i = 0; i < 60; i++) {
      var w = Math.random() * Math.PI * 2, v = zz(60, 190);
      teilchen({ x: x, y: y, vx: Math.cos(w) * v, vy: Math.sin(w) * v, g: 90, leben: zz(1, 1.8), max: 1.8,
        farbe: farbe, r: zz(1.2, 2.4), leuchtet: true });
    }
  }
  function blasen(x0, x1, y) {
    teilchen({ x: zz(x0, x1), y: y, vx: zz(-10, 10), vy: zz(-60, -20), g: 0, leben: zz(0.3, 0.7), max: 0.7,
      farbe: '#d8f3ff', r: zz(1.5, 3.5), alpha: 0.8 });
  }

  function partikelBewegen(dt) {
    for (var i = partikel.length - 1; i >= 0; i--) {
      var p = partikel[i];
      p.leben -= dt;
      if (p.leben <= 0) { partikel.splice(i, 1); continue; }
      p.vy += p.g * dt;
      if (p.flattern != null) { p.vx *= 0.97; p.vy = Math.min(p.vy, 70); p.x += Math.sin(echtT * 6 + p.flattern) * 20 * dt; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.wachsen) p.r += p.wachsen * dt;
    }
  }

  function partikelZeichnen(leuchtend) {
    ctx.save();
    if (leuchtend) ctx.globalCompositeOperation = 'lighter';
    partikel.forEach(function (p) {
      if (!!p.leuchtet !== leuchtend) return;
      ctx.globalAlpha = klemm(p.leben / p.max, 0, 1) * (p.alpha || 1);
      ctx.fillStyle = p.farbe;
      if (p.eckig) ctx.fillRect(p.x - p.r, p.y - p.r / 2, p.r * 2, p.r);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    });
    ctx.restore();
  }

  function schwebeText(text, x, y, farbe, groesse) {
    texte.push({ text: text, x: x, y: y, farbe: farbe || '#ffe08a', g: groesse || 22, leben: 2.6, max: 2.6 });
  }

  /* ---------- Himmel und Hintergrund ------------------------------------ */
  function tageszeit() {
    var phase = (animT / TAGESLAENGE + 0.32) % 1;
    var hoehe = Math.sin(2 * Math.PI * (phase - 0.25));
    return { phase: phase, hoehe: hoehe, hell: klemm((hoehe + 0.2) / 0.55, 0, 1) };
  }

  // Himmelsfarbe oben und am Horizont, je nach Tageszeit und Wetter (auch für die 3D-Ansicht)
  function himmelFarben(z, wetter) {
    var dammer = Math.max(0, 1 - Math.abs(z.hoehe) / 0.3) * 0.7;
    var oben = mischenHex(mischenHex('#07101f', '#4f9fd6', z.hell), '#3d3f6e', dammer);
    var unten = mischenHex(mischenHex('#1b2a48', '#cfe6f2', z.hell), '#f2a25c', dammer);
    var grau = wetter.wolken * 0.65;
    var duester = wetter.draussen <= 0.5 ? 0.85 : (wetter.draussen < 0.9 ? 0.35 : 0);   // Sturm, Regen, Schnee
    oben = mischenHex(oben, z.hell > 0.5 ? mischenHex('#7d878f', '#3c434b', duester) : '#1f242a', grau + duester * 0.25);
    unten = mischenHex(unten, z.hell > 0.5 ? mischenHex('#a9b1b7', '#5c646b', duester) : '#2c3238', grau + duester * 0.25);
    return { oben: oben, unten: unten };
  }

  function himmel(z, wetter) {
    var f = himmelFarben(z, wetter);
    var g = ctx.createLinearGradient(0, 0, 0, BODEN);
    g.addColorStop(0, f.oben);
    g.addColorStop(1, f.unten);
    ctx.fillStyle = g;
    ctx.fillRect(LI, 0, W, H);

    // Sterne
    if (z.hell < 0.5) {
      ctx.fillStyle = '#ffffff';
      sterne.forEach(function (s) {
        ctx.globalAlpha = (1 - z.hell * 2) * (1 - wetter.wolken) * (0.6 + 0.4 * Math.sin(echtT * 2 + s.f));
        ctx.fillRect(s.x, s.y, s.r, s.r);
      });
      ctx.globalAlpha = 1;
    }
    // Sonne und Mond
    var sx = LI + ((z.phase - 0.25) / 0.5) * W, sy = 300 - z.hoehe * 250;
    if (z.hoehe > -0.15) {
      ctx.globalAlpha = 1 - wetter.wolken * 0.8;
      var sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 60);
      sg.addColorStop(0, '#fff6cf'); sg.addColorStop(0.3, 'rgba(255,220,120,0.6)'); sg.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 60, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(sx, sy, 18, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    var mphase = (z.phase + 0.5) % 1, mh = Math.sin(2 * Math.PI * (mphase - 0.25));
    if (mh > -0.1) {
      var mx = LI + ((mphase - 0.25) / 0.5) * W, my = 300 - mh * 240;
      ctx.globalAlpha = 0.9 * (1 - wetter.wolken * 0.7);
      ctx.fillStyle = '#e8ecf2'; ctx.beginPath(); ctx.arc(mx, my, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = mischen('#07101f', '#4f9fd6', z.hell); ctx.beginPath(); ctx.arc(mx + 6, my - 3, 12, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function wolkenZeichnen(dt, wetter, z) {
    var anzahl = Math.round(2 + wetter.wolken * 7);
    var farbe = mischenHex(mischenHex('#2a3140', '#f4f6f8', z.hell), '#5d646b', wetter.wolken > 0.8 ? 0.6 : 0);
    wolken.forEach(function (w, i) {
      w.x += w.v * dt * (wetter.wolken > 0.9 ? 3 : 1);
      if (w.x > RE + 160) w.x = LI - 220;
      if (i >= anzahl) return;
      ctx.fillStyle = farbe;
      ctx.globalAlpha = 0.85;
      [[0, 0, 34], [30, -12, 30], [60, 0, 32], [28, 8, 30], [-26, 6, 24]].forEach(function (k) {
        ctx.beginPath(); ctx.arc(w.x + k[0] * w.s, w.y + k[1] * w.s, k[2] * w.s, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
    });
  }

  function hintergrund(z) {
    // Hügel
    ctx.fillStyle = mischen('#18222e', '#6f8a9a', z.hell);
    ctx.beginPath(); ctx.moveTo(LI, BODEN);
    for (var x = LI; x <= RE + 20; x += 20) ctx.lineTo(x, 318 - Math.sin(x * 0.006) * 22 - Math.sin(x * 0.017) * 8);
    ctx.lineTo(RE + 20, BODEN); ctx.fill();
    ferneOrte(z);
    // Ferne Häuser am anderen Ufer, mit Kirchturm
    ctx.fillStyle = mischen('#141b25', '#55707f', z.hell);
    [[900, 14], [922, 22], [946, 12], [1040, 18], [1062, 10], [1110, 16]].forEach(function (h) {
      ctx.fillRect(h[0], BODEN - h[1] - 24, 20, h[1] + 24);
    });
    ctx.fillRect(1000, BODEN - 74, 12, 74);
    ctx.beginPath(); ctx.moveTo(998, BODEN - 74); ctx.lineTo(1006, BODEN - 100); ctx.lineTo(1014, BODEN - 74); ctx.fill();
    if (z.hell < 0.5) [[904, 0], [950, 1], [1044, 0], [1114, 1]].forEach(function (f) {
      lichtFlaechen.push({ x: f[0] + 6, y: BODEN - 30 - f[1] * 6, w: 5, h: 5, farbe: 'rgba(255,210,130,0.8)' });
    });
    // Fehn-Windmühle (Galerieholländer, frei gezeichnet)
    var mx = 1155, my = BODEN - 8;
    ctx.fillStyle = mischen('#1d2228', '#5b5048', z.hell);
    ctx.beginPath(); ctx.moveTo(mx - 16, my); ctx.lineTo(mx - 9, my - 62); ctx.lineTo(mx + 9, my - 62); ctx.lineTo(mx + 16, my); ctx.fill();
    ctx.fillStyle = mischen('#15191d', '#3c3630', z.hell);
    ctx.fillRect(mx - 18, my - 30, 36, 3);
    ctx.beginPath(); ctx.arc(mx, my - 62, 10, Math.PI, 0); ctx.fill();
    ctx.save();
    ctx.translate(mx, my - 64);
    ctx.rotate(echtT * 0.6);
    ctx.fillStyle = mischen('#2a2f35', '#e9e4da', z.hell * 0.8);
    for (var f = 0; f < 4; f++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillRect(-1.5, 0, 3, 46);
      ctx.fillRect(1.5, 10, 8, 34);
    }
    ctx.restore();
  }

  function moewenZeichnen(dt, z) {
    ctx.strokeStyle = z.hell > 0.4 ? '#2b2f33' : '#9aa3ab';
    ctx.lineWidth = 1.5;
    moewen.forEach(function (m) {
      m.x += m.v * dt;
      if (m.x > RE + 30) { m.x = LI - 30; m.y = zz(60, 200); }
      if (dt > 0 && Math.random() < dt * 0.04) klang('moewe');
      var fl = Math.sin(echtT * 7 + m.p) * 4;
      ctx.beginPath();
      ctx.moveTo(m.x - 8, m.y - fl); ctx.quadraticCurveTo(m.x - 4, m.y - 4, m.x, m.y);
      ctx.quadraticCurveTo(m.x + 4, m.y - 4, m.x + 8, m.y - fl);
      ctx.stroke();
    });
  }

  /* ---------- Werftgelände ---------------------------------------------- */
  function gelaende(z, torSenkung) {
    var hell = z.hell;
    // Boden links und zwischen Halle und Dock
    ctx.fillStyle = mischen('#24282c', '#6a6f74', hell);
    ctx.fillRect(LI, BODEN, DOCK.x0 - LI, H - BODEN);
    ctx.fillStyle = mischen('#2f3338', '#8b9096', hell);
    ctx.fillRect(LI, BODEN, DOCK.x0 - LI, 5);
    // Dockgrube
    ctx.fillStyle = mischen('#1a1d20', '#474c51', hell);
    ctx.fillRect(DOCK.x0, BODEN, TOR.x1 - DOCK.x0, H - BODEN);
    ctx.fillStyle = mischen('#15181b', '#3a3e42', hell);
    ctx.fillRect(DOCK.x0, DOCK.boden, TOR.x1 - DOCK.x0, H - DOCK.boden);
    // Stufen an der Dockwand
    ctx.strokeStyle = mischen('#2a2e33', '#5f656b', hell);
    ctx.lineWidth = 1;
    for (var i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.moveTo(DOCK.x0, BODEN + 18 * i + 10); ctx.lineTo(DOCK.x0 + 10 + i * 3, BODEN + 18 * i + 10); ctx.stroke();
    }
    // Pallen (Kielblöcke)
    ctx.fillStyle = mischen('#2b2117', '#6b4f33', hell);
    for (var x = DOCK.x0 + 40; x < DOCK.x1 - 30; x += 34) ctx.fillRect(x, DOCK.boden - 8, 16, 8);
    // Außenhafen in der Ferne und Hafenbecken (Hintergrund-Wasser)
    ctx.fillStyle = mischen('#0e1e2c', '#4f86a3', hell);
    ctx.fillRect(TOR.x1, BODEN - 6, RE - TOR.x1, WASSER - BODEN + 6);
    ctx.fillStyle = mischen('#0b1a28', '#2f6a8a', hell);
    ctx.fillRect(TOR.x1, WASSER, RE - TOR.x1, H - WASSER);
    // Ausrüstungspier (Längskaje hinter dem Schiff) mit Pollern
    ctx.fillStyle = mischen('#24282c', '#7a7f84', hell);
    ctx.fillRect(TOR.x1, BODEN - 4, RE - TOR.x1, 12);
    ctx.fillStyle = mischen('#1b1e21', '#55595e', hell);
    ctx.fillRect(TOR.x1, BODEN + 8, RE - TOR.x1, 6);
    ctx.fillStyle = '#2a2a2a';
    for (var px = 880; px < RE; px += 70) ctx.fillRect(px, BODEN - 10, 7, 6);
    vorfeld(z);
  }

  // Nur auf breiten Bildschirmen sichtbar: links Verwaltung, Stahllager und Parkplatz
  function vorfeld(z) {
    if (LI > -40) return;
    var hell = z.hell;
    // Stahllager: gestapelte Platten unter freiem Himmel
    ctx.fillStyle = mischen('#2b2f33', '#6e757b', hell);
    for (var i = 0; i < 5; i++) {
      var sx = -60 - i * 46;
      if (sx < LI + 10) break;
      for (var j = 0; j < 3 + (i % 3); j++) ctx.fillRect(sx - 18, BODEN - 4 - j * 5, 36, 4);
    }
    // Verwaltungsgebäude mit Fensterreihen
    var vx = -420, vb = 150;
    if (vx + vb > LI + 10) {
      var x0 = Math.max(vx, LI + 10);
      ctx.fillStyle = mischen('#20262d', '#8a929a', hell);
      ctx.fillRect(x0, BODEN - 86, vx + vb - x0, 86);
      ctx.fillStyle = mischen('#171c22', '#5a636c', hell);
      ctx.fillRect(x0, BODEN - 90, vx + vb - x0, 5);
      for (var r = 0; r < 4; r++) for (var f = vx + 10; f < vx + vb - 12; f += 18) {
        if (f < x0) continue;
        ctx.fillStyle = hell < 0.5 && (r + f) % 3 ? 'rgba(255,215,140,0.9)' : mischen('#2c3640', '#b9d2e0', hell);
        ctx.fillRect(f, BODEN - 78 + r * 19, 10, 9);
        if (hell < 0.5 && (r + f) % 3) lichtFlaechen.push({ x: f, y: BODEN - 78 + r * 19, w: 10, h: 9, farbe: 'rgba(255,210,130,0.5)' });
      }
      if (vx + 40 > LI) {
        ctx.fillStyle = mischen('#d9b24a', '#f0c75a', hell);
        ctx.font = '700 10px "Segoe UI", sans-serif';
        ctx.fillText('VERWALTUNG', Math.max(vx + 30, LI + 14), BODEN - 94);
      }
    }
    // Parkplatz mit ein paar Autos
    var farben = ['#8c2f2f', '#2f5a8c', '#d0d0d0', '#3d6b3d', '#222'];
    for (var a = 0; a < 7; a++) {
      var ax = -200 - a * 36;
      if (ax < LI + 6 || (ax > vx - 10 && ax < vx + vb + 10)) continue;
      ctx.fillStyle = mischen('#1a1d20', farben[a % farben.length], 0.25 + hell * 0.75);
      ctx.fillRect(ax, BODEN + 24, 24, 9);
      ctx.fillRect(ax + 5, BODEN + 18, 14, 7);
      ctx.fillStyle = '#111'; ctx.fillRect(ax + 3, BODEN + 32, 5, 3); ctx.fillRect(ax + 16, BODEN + 32, 5, 3);
    }
  }

  // Rechts am anderen Ufer: weitere Häuser und ein Leuchtfeuer, nur auf breiten Bildschirmen
  function ferneOrte(z) {
    if (RE < BASIS + 40) return;
    ctx.fillStyle = mischen('#141b25', '#55707f', z.hell);
    for (var x = 1300; x < RE - 20; x += 64) {
      var h = 10 + ((x * 7) % 17);
      ctx.fillRect(x, BODEN - h - 20, 22, h + 20);
      if (z.hell < 0.5 && (x / 64) % 2 < 1) lichtFlaechen.push({ x: x + 7, y: BODEN - h - 8, w: 5, h: 5, farbe: 'rgba(255,210,130,0.8)' });
    }
    var lx = Math.min(RE - 60, 1560);
    if (lx > 1340) {
      ctx.fillStyle = mischen('#2a1e1e', '#b8463c', z.hell);
      ctx.fillRect(lx - 6, BODEN - 96, 12, 96);
      ctx.fillStyle = mischen('#2a2a2a', '#eeeeee', z.hell);
      ctx.fillRect(lx - 6, BODEN - 70, 12, 10); ctx.fillRect(lx - 6, BODEN - 40, 12, 10);
      ctx.fillStyle = '#ffe9a8'; ctx.fillRect(lx - 4, BODEN - 104, 8, 8);
      lichter.push({ x: lx, y: BODEN - 100, w: echtT * 0.9, strahl: true });
    }
  }

  // Zuschauer am Pier: beim Ausdocken viele, sonst ein paar Spaziergänger
  function zuschauer(z, viele) {
    var farben = ['#c0392b', '#2f8fbf', '#e0b52b', '#7c4dbe', '#3a9d5d', '#e8e4da'];
    var n = viele ? 34 : 4;
    for (var i = 0; i < n; i++) {
      var x = 900 + i * 9.5 + (i % 3) * 3, y = BODEN - 4;
      var hops = viele ? Math.max(0, Math.sin(echtT * 9 + i * 1.7)) * 3 : 0;
      ctx.fillStyle = mischen('#20242a', farben[i % farben.length], z.hell * 0.8 + 0.2);
      ctx.fillRect(x, y - 11 - hops, 5, 8);
      ctx.fillStyle = mischen('#20242a', '#e9c9a8', z.hell * 0.8 + 0.2);
      ctx.beginPath(); ctx.arc(x + 2.5, y - 14 - hops, 2.5, 0, Math.PI * 2); ctx.fill();
      if (viele && i % 2) {
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x + 5, y - 10 - hops); ctx.lineTo(x + 8, y - 18 - hops + Math.sin(echtT * 12 + i) * 2); ctx.stroke();
      }
    }
  }

  // Docktor im Boden (senkt sich) und Hallentor darüber (fährt nach oben, offen = 0 bis 1)
  function dockTor(z, senkung, offen) {
    ctx.fillStyle = mischen('#22292f', '#56636e', z.hell);
    ctx.fillRect(TOR.x0, BODEN - 6 + senkung, TOR.x1 - TOR.x0, DOCK.boden - BODEN + 6);
    ctx.fillStyle = '#e0b52b';
    for (var y = 0; y < 3; y++) ctx.fillRect(TOR.x0, BODEN - 6 + senkung + y * 14, TOR.x1 - TOR.x0, 4);
    var d = DOCKHALLE, hoehe = (BODEN - d.innen) * (1 - offen);
    ctx.fillStyle = mischen('#26323c', '#a9b7c1', z.hell);
    ctx.fillRect(TOR.x1, d.innen, d.x1 - TOR.x1, hoehe);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
    for (var k = d.innen + 12; k < d.innen + hoehe; k += 12) { ctx.beginPath(); ctx.moveTo(TOR.x1, k); ctx.lineTo(d.x1, k); ctx.stroke(); }
  }

  function halle(z, s) {
    var h = HALLE, hell = z.hell;
    ctx.fillStyle = mischen('#2a323a', '#73838f', hell);
    ctx.fillRect(h.x0, h.oben, h.x1 - h.x0, BODEN - h.oben);
    // Sheddach
    ctx.fillStyle = mischen('#1f262d', '#5a6873', hell);
    for (var x = h.x0; x < h.x1; x += 42) {
      ctx.beginPath(); ctx.moveTo(x, h.oben); ctx.lineTo(x + 30, h.oben - 22); ctx.lineTo(x + 42, h.oben); ctx.fill();
      ctx.fillStyle = hell < 0.5 ? '#ffd98a' : mischen('#1f262d', '#9fc3d6', hell);
      ctx.beginPath(); ctx.moveTo(x + 30, h.oben - 22); ctx.lineTo(x + 42, h.oben); ctx.lineTo(x + 39, h.oben); ctx.lineTo(x + 30, h.oben - 16); ctx.fill();
      ctx.fillStyle = mischen('#1f262d', '#5a6873', hell);
    }
    // Wellblech-Linien
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    for (var k = h.x0 + 6; k < h.x1; k += 8) { ctx.beginPath(); ctx.moveTo(k, h.oben); ctx.lineTo(k, BODEN); ctx.stroke(); }
    // Tor (Innenraum)
    ctx.fillStyle = mischen('#0f1215', '#2b3137', hell);
    ctx.fillRect(h.tor0, h.torOben, h.tor1 - h.tor0, BODEN - h.torOben);
    ctx.fillStyle = '#e0b52b';
    ctx.fillRect(h.tor0, h.torOben, h.tor1 - h.tor0, 4);
    // Schriftzug
    ctx.fillStyle = mischen('#9aa4ac', '#f4f1ea', hell);
    ctx.font = '700 13px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FERTIGUNG', (h.x0 + h.x1) / 2, h.oben + 30);
    ctx.textAlign = 'left';
    if (hell < 0.6) lichtFlaechen.push({ x: h.tor0, y: h.torOben + 4, w: h.tor1 - h.tor0, h: BODEN - h.torOben - 4, farbe: 'rgba(255,214,140,0.22)' });

    // Vorfertigung: Platten schneiden -> Paneele -> Sektionen mit Leitungen -> Blöcke
    var p = s.projekte.filter(function (x) { return x.phase === 'planung' || WT.Logic.ablaufIndex(x.phase) >= 0 && x.phase !== 'dock'; })[0];
    if (!p) return;
    var mitte = (h.tor0 + h.tor1) / 2;
    if (p.phase === 'paneele') {
      // Stapel fertiger Paneele links, Schneidtisch mit Brenner rechts
      var a = anteil(p, 'paneele'), stueck = Math.floor(a * 12);
      ctx.fillStyle = '#8d979f';
      for (var i = 0; i < stueck; i++) ctx.fillRect(h.tor0 + 8, BODEN - 5 - i * 5, 56, 4);
      ctx.fillStyle = '#4a4f55'; ctx.fillRect(h.tor0 + 80, BODEN - 22, 66, 4); ctx.fillRect(h.tor0 + 84, BODEN - 18, 4, 18); ctx.fillRect(h.tor0 + 138, BODEN - 18, 4, 18);
      ctx.fillStyle = '#9aa4ac'; ctx.fillRect(h.tor0 + 82, BODEN - 26, 62, 4);
      if (aktiv(p, 'paneele')) funkenRegen(h.tor0 + 82 + (animT * 30 % 62), BODEN - 26, 1.5);
    } else if (p.phase === 'sektionen') {
      // Eine Sektion wächst, gelbe Linien = verlegte Leitungen
      var S = bloeckeVon(p) * 3, as = anteil(p, 'sektionen') * S;
      var fertigeS = Math.floor(as + 1e-6), teil = as - fertigeS;
      var bw = 70, bh = 46, bx = mitte - bw / 2, by = BODEN - bh;
      ctx.strokeStyle = 'rgba(200,210,220,0.5)'; ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#7f8b93'; ctx.fillRect(bx, by + bh * (1 - teil), bw, bh * teil);
      var leit = anteil(p, 'leitungen');
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.5;
      for (var l = 0; l < 3; l++) {
        var ly = by + 10 + l * 12;
        if (ly < by + bh * (1 - teil)) continue;
        ctx.beginPath(); ctx.moveTo(bx + 4, ly); ctx.lineTo(bx + 4 + (bw - 8) * klemm(leit * 1.2, 0, 1), ly); ctx.stroke();
      }
      ctx.lineWidth = 1;
      if (aktiv(p, 'sektionen')) funkenRegen(bx + Math.random() * bw, by + bh * (1 - teil), 1.2);
      schild('Sektion ' + Math.min(S, fertigeS + 1) + '/' + S, mitte, h.torOben + 30);
    } else if (p.phase === 'bloecke') {
      // Ein Block wird aus Sektionen gefügt
      var ab = anteil(p, 'bloecke') * bloeckeVon(p), tb = ab - Math.floor(ab + 1e-6);
      for (var k = 0; k < 4; k++) {
        var sx = mitte - 44 + (k % 2) * 44, sy = BODEN - 32 - Math.floor(k / 2) * 32;
        ctx.fillStyle = k < Math.ceil(tb * 4) ? '#7f8b93' : 'rgba(127,139,147,0.25)';
        ctx.fillRect(sx, sy, 42, 30);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.strokeRect(sx, sy, 42, 30);
      }
      if (aktiv(p, 'bloecke')) funkenRegen(mitte + zz(-40, 40), BODEN - zz(5, 60), 1.4);
    }
    if (p.phase !== 'planung' && !(p.material.stahl && p.material.stahl.da)) schild('Warten auf Stahl', mitte, h.torOben + 56, '#f2b927');
    if (p.gestoppt) schild('Stillstand', mitte, h.torOben + 82, '#ff6b5b');
  }

  /* ---------- Dockhalle (Vorderwand aufgeschnitten) --------------------- */
  function dockhalle2(z, s) {
    var a = s.ausbau && s.ausbau.dockhalle2;
    if (!a) return;
    var x0 = 250, x1 = 880, y0 = 34, y1 = DOCKHALLE.dach + 2;
    if (!a.done) {
      var anteilFertig = 1 - Math.max(0, a.fertig - s.woche) / WT.DATA.ausbau.dockhalle2.wochen;
      ctx.strokeStyle = 'rgba(150,160,170,0.8)'; ctx.lineWidth = 1;
      for (var x = x0; x < x0 + (x1 - x0) * anteilFertig; x += 18) {
        ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y0); ctx.lineTo(x + 18, y1); ctx.stroke();
      }
      schild('Dockhalle 2 im Bau: ' + Math.round(anteilFertig * 100) + ' %', (x0 + x1) / 2, y0 - 4, '#f2b927');
      return;
    }
    ctx.fillStyle = mischen('#2a3138', '#7d8b96', z.hell);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = mischen('#20262c', '#66737e', z.hell);
    ctx.fillRect(x0, y0, x1 - x0, 5);
    ctx.font = '700 11px "Segoe UI", sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
    var andere = 1 - ansicht;
    ctx.fillText('DOCKHALLE ' + (andere + 1) + (andere === 1 ? ' · 504 m' : ''), x0 + 10, y0 + 18);
    // Schiff in der anderen Halle als Text anzeigen
    var drin = s.projekte.filter(function (p) { return p.phase === 'dock' && p.dock === andere; })[0];
    ctx.fillText(drin ? 'drin: „' + drin.name + '" ' + Math.round(anteil(drin, 'dock') * 100) + ' %  (oben links umschalten)' : 'leer', x0 + 170, y0 + 18);
  }

  function dockhalleHinten(z, s) {
    var d = DOCKHALLE, hell = z.hell;
    var innenHell = 0.45 + hell * 0.4;   // Hallenlicht brennt immer
    ctx.fillStyle = mischen('#1a2026', '#56636e', innenHell);
    ctx.fillRect(d.x0, d.innen, d.x1 - d.x0, BODEN - d.innen);
    ctx.fillStyle = mischen('#151a1f', '#46525c', innenHell);
    for (var x = d.x0 + 20; x < d.x1; x += 62) ctx.fillRect(x, d.innen, 7, BODEN - d.innen);   // Stützen
    ctx.fillRect(d.x0, d.innen + 8, d.x1 - d.x0, 4);   // Kranbahn
    // Lampen
    for (var k = d.x0 + 50; k < d.x1; k += 96) {
      ctx.fillStyle = '#fff3c4'; ctx.fillRect(k - 6, d.innen + 14, 12, 3);
      lichter.push({ x: k, y: d.innen + 16, r: 16, farbe: 'rgba(255,240,200,0.5)' });
    }
    if (hell < 0.55) lichtFlaechen.push({ x: d.x0, y: d.innen, w: d.x1 - d.x0, h: BODEN - d.innen, farbe: 'rgba(255,225,170,0.22)' });
    // Blocklager links vom Dock
    stapelZeichnen(lagerBloecke(s));
  }

  function dockhalleVorne(z) {
    var d = DOCKHALLE, hell = z.hell;
    var aussen = mischen('#26323c', '#b9c6cf', hell);
    ctx.fillStyle = aussen;
    ctx.fillRect(d.x0, d.dach, d.x1 - d.x0, d.innen - d.dach);
    ctx.fillRect(d.x0, d.dach, 8, BODEN - d.dach);
    ctx.fillStyle = mischen('#1b242c', '#8395a3', hell);
    ctx.fillRect(d.x0, d.innen - 4, d.x1 - d.x0, 4);
    ctx.fillRect(d.x0 - 4, d.dach - 6, d.x1 - d.x0 + 8, 6);
    ctx.fillStyle = mischen('#9aa4ac', '#24313c', hell);
    ctx.font = '700 15px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(WT.DATA.werftName.toUpperCase() + ' · DOCKHALLE ' + (ansicht + 1) + (ansicht === 1 ? ' · 504 m' : ''), (d.x0 + d.x1) / 2, d.dach + 19);
    ctx.textAlign = 'left';
    if (Math.sin(echtT * 4) > 0) lichter.push({ x: d.x1 - 6, y: d.dach - 8, r: 10, farbe: 'rgba(255,60,40,0.9)' });
  }

  // Wie viele fertige Blöcke im Lager stehen
  function lagerBloecke(s) {
    var p = dockProjekt(s) || s.projekte.filter(function (x) { return x.phase === 'bloecke'; })[0];
    if (!p) return 0;
    var N = bloeckeVon(p);
    if (p.phase === 'bloecke') return Math.floor(anteil(p, 'bloecke') * N + 1e-6);
    return N - platzierteSektionen(p, N);
  }

  // Lager: zwei Spalten, Blöcke 26 x 16
  function lagerPlatz(i) { return { x: STAPEL_X + (i % 2) * 28, y: BODEN - 16 * (Math.floor(i / 2) + 1) }; }
  function stapelZeichnen(anzahl) {
    for (var i = 0; i < anzahl; i++) {
      var pl = lagerPlatz(i);
      ctx.fillStyle = '#7f8b93'; ctx.fillRect(pl.x, pl.y, 26, 15);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.strokeRect(pl.x, pl.y, 26, 15);
    }
  }

  // Schild mit Text; farbe zeichnet vorne einen Punkt (rot = Stillstand, gelb = wartet, blau = Ems)
  function schild(text, x, y, farbe) {
    ctx.font = '600 12px "Segoe UI", sans-serif';
    var punkt = farbe ? 12 : 0, b = ctx.measureText(text).width + 14 + punkt;
    ctx.fillStyle = 'rgba(15,20,26,0.85)';
    ctx.fillRect(x - b / 2, y - 14, b, 20);
    if (farbe) {
      ctx.fillStyle = farbe;
      ctx.beginPath(); ctx.arc(x - b / 2 + 10, y - 4, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffd36b';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + punkt / 2, y);
    ctx.textAlign = 'left';
  }

  var funkenUhr = 0, funkenTempo = 0;
  function funkenRegen(x, y, staerke) {
    if (funkenTempo <= 0) return;
    if (Math.random() < 0.25 * staerke * Math.min(2, funkenTempo)) {
      funken(x, y, 3 + Math.floor(Math.random() * 4));
      klang('schweissen');
      lichter.push({ x: x, y: y, r: 22, farbe: 'rgba(160,200,255,0.55)' });
    }
  }

  function aktiv(p, paket) {
    return !p.gestoppt && WT.Logic.kannArbeiten(p, paket);
  }

  /* ---------- Brückenkran in der Dockhalle ------------------------------ */
  function kran(z, s, dt) {
    var hell = 0.5 + z.hell * 0.5;   // innen beleuchtet
    var gelb = mischen('#5a4a16', '#e2b12a', hell);
    var dunkel = mischen('#3a300f', '#a88317', hell);
    // Träger mit Fachwerk
    ctx.fillStyle = gelb;
    ctx.fillRect(KRAN.links, KRAN.y - 8, KRAN.rechts - KRAN.links, 16);
    ctx.strokeStyle = dunkel; ctx.lineWidth = 1.5;
    for (var x = KRAN.links; x < KRAN.rechts; x += 20) {
      ctx.beginPath(); ctx.moveTo(x, KRAN.y - 8); ctx.lineTo(x + 10, KRAN.y + 8); ctx.lineTo(x + 20, KRAN.y - 8); ctx.stroke();
    }
    // Führerhaus
    ctx.fillStyle = dunkel; ctx.fillRect(KRAN.links + 60, KRAN.y + 8, 26, 22);
    ctx.fillStyle = z.hell < 0.5 ? '#ffd98a' : '#9fc3d6'; ctx.fillRect(KRAN.links + 64, KRAN.y + 12, 18, 9);
    if (z.hell < 0.55) {
      lichter.push({ kegel: true, x: 450, y: KRAN.y + 8 });
      lichter.push({ kegel: true, x: 690, y: KRAN.y + 8 });
    }

    // Laufkatze: was hängt am Haken?
    var p = dockProjekt(s);
    var katzeX = 560, hakenY = 170, last = null;
    if (p && !stapellaufVon(p.id)) {
      var f = form(p.typ), N = bloeckeVon(p);
      var platziert = platzierteSektionen(p, N);
      var x0 = dockX(f);
      if (platziert < N && aktiv(p, 'dock')) {
        var t = (animT % 7) / 7;
        var lager = lagerPlatz(Math.max(0, N - platziert - 1));
        var stapelMitte = lager.x + 13, ziel = x0 + (platziert + 0.5) / N * f.L;
        var stapelOben = lager.y - 2, zielY = dockKiel() - f.H;
        if (t < 0.15) { katzeX = stapelMitte; hakenY = stapelOben - 8 - Math.sin(t / 0.15 * Math.PI) * 30; last = t > 0.07; }
        else if (t < 0.5) { katzeX = stapelMitte + (ziel - stapelMitte) * weich((t - 0.15) / 0.35); hakenY = stapelOben - 60; last = true; }
        else if (t < 0.65) { katzeX = ziel; hakenY = stapelOben - 60 + (zielY - stapelOben + 40) * weich((t - 0.5) / 0.15); last = true; }
        else { katzeX = ziel + (stapelMitte - ziel) * weich((t - 0.65) / 0.35); hakenY = 170; last = false; }
        if (last) {
          var bw = f.L / N, bh = f.H * 0.9;
          ctx.fillStyle = '#7f8b93';
          ctx.fillRect(katzeX - bw / 2, hakenY + 10, bw, bh);
          ctx.strokeStyle = 'rgba(0,0,0,0.4)';
          ctx.strokeRect(katzeX - bw / 2, hakenY + 10, bw, bh);
        }
      } else if (p) {
        katzeX = x0 + f.L * (0.5 + Math.sin(animT * 0.3) * 0.3);
        hakenY = 190 + Math.sin(animT * 0.8) * 20;
      }
    }
    ctx.fillStyle = dunkel;
    ctx.fillRect(katzeX - 16, KRAN.y + 8, 32, 12);
    ctx.strokeStyle = '#222'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(katzeX - 3, KRAN.y + 20); ctx.lineTo(katzeX - 3, hakenY); ctx.moveTo(katzeX + 3, KRAN.y + 20); ctx.lineTo(katzeX + 3, hakenY); ctx.stroke();
    ctx.fillStyle = '#d63b2a'; ctx.fillRect(katzeX - 7, hakenY, 14, 10);
  }

  function platzierteSektionen(p, N) {
    var a = p.arbeit.dock.ist / p.arbeit.dock.soll;
    return klemm(Math.ceil(a * N * 1.25), a > 0 ? 1 : 0, N);
  }

  /* ---------- Ausrüstungskran am Kai ------------------------------------ */
  function kaiKran(z, s) {
    var hell = z.hell;
    var fuss = 1238, turmOben = 170;
    ctx.fillStyle = mischen('#2b3b4a', '#4c7ea6', hell);
    ctx.fillRect(fuss - 8, turmOben, 16, BODEN - turmOben);
    ctx.fillRect(fuss - 18, BODEN - 12, 36, 12);
    var arbeitet = s.projekte.some(function (p) { return (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && !p.gestoppt; });
    var winkel = arbeitet ? 0.32 + Math.sin(animT * 0.6) * 0.12 : 0.55;
    var laenge = 260;
    var ex = fuss - Math.cos(winkel) * laenge, ey = turmOben - Math.sin(winkel) * laenge * 0.35;
    ctx.strokeStyle = mischen('#2b3b4a', '#4c7ea6', hell); ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(fuss, turmOben + 6); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = '#222';
    var hy = arbeitet ? 230 + Math.sin(animT * 1.1) * 30 : 200;
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex, hy); ctx.stroke();
    ctx.fillStyle = '#d63b2a'; ctx.fillRect(ex - 5, hy, 10, 7);
    if (arbeitet) { ctx.fillStyle = '#8a6b3c'; ctx.fillRect(ex - 12, hy + 7, 24, 16); }
    ctx.fillStyle = mischen('#1c2733', '#36597a', hell); ctx.fillRect(fuss - 14, turmOben - 6, 28, 18);
  }

  /* ---------- Schiffe --------------------------------------------------- */
  function zeichneSchiff(f, x0, kiel, z) {
    var L = f.L, Hh = f.H, F = f.farben;
    function px(fx) { return x0 + fx * L; }
    function py(fy) { return kiel - fy * Hh; }
    function rumpfPfad() {
      ctx.beginPath();
      f.rumpf.forEach(function (pt, i) { if (i) ctx.lineTo(px(pt[0]), py(pt[1])); else ctx.moveTo(px(pt[0]), py(pt[1])); });
      f.deck.forEach(function (pt) { ctx.lineTo(px(pt[0]), py(pt[1])); });
      ctx.closePath();
    }
    ctx.save();
    if (z.sicht < 1) { ctx.beginPath(); ctx.rect(x0 - 10, kiel - Hh * 4, L * z.sicht + 10, Hh * 5); ctx.clip(); }
    rumpfPfad();
    if (z.lackiert) {
      ctx.fillStyle = F.rumpf; ctx.fill();
      ctx.save(); rumpfPfad(); ctx.clip();
      ctx.fillStyle = F.boden; ctx.fillRect(x0 - 5, py(f.tiefgang), L + 10, Hh * f.tiefgang + 5);
      ctx.fillStyle = F.streifen; ctx.fillRect(x0 - 5, py(0.92), L + 10, 4);
      ctx.restore();
    } else {
      ctx.fillStyle = '#7f8b93'; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1;
      var N = z.sektionen || 4;
      for (var i = 1; i < N; i++) { ctx.beginPath(); ctx.moveTo(px(i / N), py(0)); ctx.lineTo(px(i / N), py(1.15)); ctx.stroke(); }
      if (z.schweissen != null) funkenRegen(px(z.schweissen), py(0.3 + Math.random() * 0.7), 1);
    }
    rumpfPfad();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
    if (z.sicht < 1) return;

    // Fender (Reifen) am Bug
    if (f.fender && z.lackiert) {
      ctx.fillStyle = '#151515';
      for (var k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(px(0.9 + k * 0.025), py(0.75 - k * 0.1), 5, 0, Math.PI * 2); ctx.fill(); }
    }
    // Aufbauten
    f.aufbauten.forEach(function (a) {
      if (z.stufe < a.ab) return;
      var wachsen = klemm((z.stufe - a.ab) / 0.15, 0, 1);
      var oben = py(a.y0 + (a.y1 - a.y0) * wachsen);
      ctx.fillStyle = z.fertig ? F.aufbau : '#a9b2b8';
      ctx.fillRect(px(a.x0), oben, px(a.x1) - px(a.x0), py(a.y0) - oben);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.strokeRect(px(a.x0), oben, px(a.x1) - px(a.x0), py(a.y0) - oben);
      if (wachsen < 1) return;
      var licht = z.licht > 0.4 && z.elektro >= 0.6;
      var breite = px(a.x1) - px(a.x0);
      if (a.fenster) {
        for (var i = 0; i < a.fenster; i++) {
          var fx = px(a.x0) + 5 + i * (breite - 10) / a.fenster, fy = oben + 6, fw = (breite - 10) / a.fenster - 3, fh = (py(a.y0) - oben) * 0.4;
          ctx.fillStyle = '#26394b'; ctx.fillRect(fx, fy, fw, fh);
          if (licht) lichtFlaechen.push({ x: fx, y: fy, w: fw, h: fh, farbe: 'rgba(255,215,120,0.95)' });
        }
      }
      if (a.bullaugen) {
        for (var b = 0; b < a.bullaugen; b++) {
          var bx = px(a.x0) + 8 + b * (breite - 16) / (a.bullaugen - 1), by = (oben + py(a.y0)) / 2;
          ctx.fillStyle = '#26394b'; ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, Math.PI * 2); ctx.fill();
          if (licht) lichter.push({ x: bx, y: by, r: 6, farbe: 'rgba(255,215,120,0.9)' });
        }
      }
      if (a.luken) {
        var hoehe = (py(a.y0) - oben) / a.reihen;
        ctx.fillStyle = '#2b3540';
        for (var r = 0; r < a.reihen; r++) {
          for (var lk = 0; lk < a.luken; lk++) {
            var lx = px(a.x0) + 4 + lk * (breite - 8) / a.luken;
            ctx.fillRect(lx, oben + r * hoehe + hoehe * 0.3, (breite - 8) / a.luken - 3, hoehe * 0.35);
          }
        }
      }
    });
    // Tankkuppeln (Gastanker)
    if (f.kuppeln && z.lackiert) {
      f.kuppeln.forEach(function (kx) {
        ctx.fillStyle = z.fertig || z.stufe >= 0.3 ? F.kuppel : '#a9b2b8';
        ctx.beginPath(); ctx.arc(px(kx), py(1.0), 0.075 * L, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.stroke();
      });
    }
    // Schornstein (erst, wenn der Aufbau darunter steht)
    var S = f.schornstein;
    if (z.maschine >= 0.4 && z.stufe >= (S.ab || 0) + 0.15) {
      ctx.fillStyle = z.fertig ? F.schornstein : '#9aa3a9';
      ctx.beginPath(); ctx.moveTo(px(S.x0), py(S.y0)); ctx.lineTo(px(S.x0 + 0.01), py(S.y1)); ctx.lineTo(px(S.x1 + 0.01), py(S.y1)); ctx.lineTo(px(S.x1), py(S.y0)); ctx.fill();
      ctx.fillStyle = '#1b1b1b'; ctx.fillRect(px(S.x0 + 0.01), py(S.y1), px(S.x1) - px(S.x0), 5);
      if (z.rauch && Math.random() < 0.3) rauch(px((S.x0 + S.x1) / 2 + 0.01), py(S.y1) - 4, z.rauchDunkel);
    }
    // Mast mit Radar
    var M = f.mast;
    if (z.technik >= 0.3 && z.stufe >= 0.5) {
      ctx.strokeStyle = '#3b3f44'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(px(M.x), py(M.y0)); ctx.lineTo(px(M.x), py(M.y1)); ctx.stroke();
      ctx.lineWidth = 1;
      if (z.technik >= 0.9) {
        var rb = 16 * Math.abs(Math.cos(animT * 2));
        ctx.fillStyle = '#e8e8e8'; ctx.fillRect(px(M.x) - rb / 2, py(M.y1) + 8, rb, 3);
      }
      if (z.licht > 0.4 && z.elektro >= 0.9) {
        lichter.push({ x: px(M.x), y: py(M.y1), r: 7, farbe: 'rgba(255,255,255,0.95)' });
        lichter.push({ x: px(0.98), y: py(1.05), r: 5, farbe: 'rgba(60,255,90,0.9)' });
      }
    }
    if (z.flagge) {
      var fy2 = py(M.y1) - 2;
      ctx.fillStyle = '#d63b2a';
      ctx.beginPath(); ctx.moveTo(px(M.x), fy2); ctx.lineTo(px(M.x) + 16, fy2 + 4 + Math.sin(echtT * 8) * 2); ctx.lineTo(px(M.x), fy2 + 9); ctx.fill();
    }
  }

  function ausruestungsStand(p) {
    var A = WT.Logic.AUSRUESTUNG, soll = 0, ist = 0, z = {};
    A.forEach(function (k) { soll += p.arbeit[k].soll; ist += p.arbeit[k].ist; z[k] = p.arbeit[k].ist / p.arbeit[k].soll; });
    z.stufe = ist / soll;
    return z;
  }

  function zustandFuer(p, z) {
    var N = bloeckeVon(p);
    var st = { sicht: 1, stufe: 0, maschine: 0, elektro: 0, technik: 0, lackiert: false, fertig: false, licht: 1 - z.hell, sektionen: N };
    if (p.phase === 'dock') {
      st.sicht = platzierteSektionen(p, N) / N;
      st.lackiert = p.arbeit.dock.ist / p.arbeit.dock.soll > 0.92;
      if (aktiv(p, 'dock')) st.schweissen = Math.max(0.05, st.sicht - 0.02 - Math.random() * 0.15);
      return st;
    }
    var a = ausruestungsStand(p);
    st.lackiert = true;
    st.stufe = a.stufe; st.maschine = a.maschine; st.elektro = a.elektro; st.technik = a.technik;
    st.fertig = p.phase === 'probefahrt' || p.phase === 'ueberfuehrung' || a.stufe >= 0.98;
    return st;
  }

  function stapellaufVon(id) { return stapellauf && stapellauf.projekt === id ? stapellauf : null; }

  // Kleiner Schlepper mit Schleppleine zum Schiff
  function schlepper(x, wasser, leineX, leineY) {
    ctx.strokeStyle = 'rgba(240,240,240,0.7)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 14, wasser - 10); ctx.lineTo(leineX, leineY); ctx.stroke();
    ctx.fillStyle = '#c8402e';
    ctx.beginPath(); ctx.moveTo(x - 18, wasser - 6); ctx.lineTo(x + 20, wasser - 6); ctx.lineTo(x + 14, wasser + 4); ctx.lineTo(x - 14, wasser + 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f0ede4'; ctx.fillRect(x - 6, wasser - 15, 14, 9);
    ctx.fillStyle = '#2a2f35'; ctx.fillRect(x - 3, wasser - 21, 5, 6);
    if (Math.random() < 0.08) rauch(x - 1, wasser - 22);
  }

  function schiffeZeichnen(s, dt, tempo) {
    var gezeigt = dockProjekt(s);
    // Pierplatz 2 liegt im Päckchen längsseits vor dem ersten Schiff: erst Platz 1 zeichnen, dann Platz 2
    var reihe = s.projekte.slice().sort(function (a, b) { return (a.kai === 1) - (b.kai === 1); });
    var platz1Belegt = s.kais[0] && s.kais[0].projekt != null;
    reihe.forEach(function (p) {
      if (p.phase === 'planung' || (WT.Logic.ablaufIndex(p.phase) >= 0 && p.phase !== 'dock')) return;
      if (p.phase === 'dock' && p !== gezeigt) return;
      if (stapelWarte.some(function (w) { return w.id === p.id; })) return;   // wartet noch im Dock aufs Ausdocken
      var paeckchen = p.kai === 1 && p.phase !== 'probefahrt' && platz1Belegt;
      var f = form(p.typ);
      var st = zustandFuer(p, tageszeit());
      var rs = schiffe[p.id] || (schiffe[p.id] = { x: p.phase === 'dock' ? dockX(f) : KAI_X });
      var x, kiel;
      var sl = stapellaufVon(p.id);
      if (sl) {
        x = sl.x; kiel = sl.kiel;
        st.lackiert = true; st.sicht = 1; st.stufe = 0; st.maschine = 0;
      } else if (p.phase === 'dock') {
        rs.x = dockX(f); x = rs.x; kiel = dockKiel();
      } else {
        var ziel = (p.phase === 'probefahrt' && p.probefahrtRest > 0) ? AUSSER_SICHT : KAI_X;
        var tempoPx = 180 * Math.max(1, tempo);
        var unterwegs = Math.abs(ziel - rs.x) > 1;
        if (unterwegs) rs.x += klemm(ziel - rs.x, -tempoPx * dt, tempoPx * dt);
        x = rs.x;
        kiel = schwimmKiel(f) + Math.sin(echtT * 1.6 + p.id) * (s.wetter === 'sturm' ? 3 : 1.2);
        st.rauch = unterwegs || p.phase === 'probefahrt';
        st.rauchDunkel = p.ergebnis && p.ergebnis.some(function (b) { return b.gewerk === 'maschine' && !b.ok; });
        if (!unterwegs && (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && !p.gestoppt && tempo > 0) {
          if (Math.random() < 0.08) funkenRegen(x + f.L * zz(0.3, 0.8), kiel - f.H * zz(1, 1.5), 3);
        }
      }
      if (x > RE + 40) return;
      // Bei der Überführung ziehen zwei Schlepper das Schiff rückwärts aus dem Hafen
      if (!sl && p.phase === 'probefahrt' && p.probefahrtRest > 0 && rs.x < RE) {
        var wl = WASSER + 4;
        schlepper(x + f.L + 60, wl, x + f.L, kiel - f.H * 0.9);
        schlepper(x - 50, wl, x, kiel - f.H * 0.9);
      }
      if (paeckchen) {
        x += 36; kiel += 12;
        // Fender zwischen den beiden Rümpfen
        ctx.fillStyle = '#1b1b1b';
        for (var fx = 0.2; fx < 0.9; fx += 0.2) { ctx.beginPath(); ctx.arc(x + f.L * fx, kiel - f.H * 0.75, 3.5, 0, Math.PI * 2); ctx.fill(); }
      }
      if (p.phase !== 'dock' && !sl) spiegelung(f, x, kiel, st);
      zeichneSchiff(f, x, kiel, st);
      if (p.phase === 'dock' && !sl) arbeiterDock(s, p, f, x, kiel);
      else if (!sl && (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && Math.abs(rs.x - KAI_X) < 2) arbeiterPier(s, p, f, x, kiel);
      // Namensschild (beim Päckchen unter dem Rumpf, damit sich die Namen nicht überdecken)
      ctx.font = '600 12px "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.textAlign = 'center';
      var unten = paeckchen || p.phase === 'dock';   // im Dock unter den Rumpf, sonst hängt der Name am Kranhaken
      ctx.fillText('„' + p.name + '"' + (paeckchen ? ' · Pierplatz 2' : ''), x + f.L / 2, unten ? kiel + 16 : kiel - f.H * (f.oben + 0.25));
      ctx.textAlign = 'left';
      if (p.gestoppt) schild('Stillstand', x + f.L / 2, kiel - f.H * (f.oben + 0.6), '#ff6b5b');
      else if (p.wartetAuf && p.wartetAuf.length && p.phase !== 'dock') schild('Wartet auf Material/Leute', x + f.L / 2, kiel - f.H * (f.oben + 0.6), '#f2b927');
      else if (p.wartetAufKai) schild('Kai belegt', x + f.L / 2, kiel - f.H * (f.oben + 0.6), '#f2b927');
      else if (p.phase === 'ueberfuehrung') schild('Wartet auf die Emsüberführung', x + f.L / 2, kiel - f.H * (f.oben + 0.6), '#6cb6ff');
    });

    // Abgelieferte Schiffe fahren davon
    geister = geister.filter(function (g) {
      g.x += 140 * dt;
      var f = form(g.typ);
      var kiel = schwimmKiel(f) + Math.sin(echtT * 1.6) * 1.2;
      zeichneSchiff(f, g.x, kiel, { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, licht: 1 - tageszeit().hell, rauch: true, flagge: true });
      return g.x < RE + 60;
    });
  }

  /* ---------- Wasser vorne (für Tiefgang-Effekt) ------------------------ */
  function wasserVorne(z, wetter, dockWasser) {
    var welle = wetter.wolken > 0.9 ? 4 : 1.8;
    ctx.fillStyle = z.hell > 0.3 ? 'rgba(40,110,150,0.78)' : 'rgba(10,30,50,0.82)';
    ctx.beginPath();
    ctx.moveTo(TOR.x1, H);
    for (var x = TOR.x1; x <= RE + 10; x += 10) ctx.lineTo(x, WASSER + Math.sin(x * 0.04 + echtT * 2) * welle);
    ctx.lineTo(RE + 10, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var k = TOR.x1; k <= RE + 10; k += 10) { var y = WASSER + Math.sin(k * 0.04 + echtT * 2) * welle; if (k === TOR.x1) ctx.moveTo(k, y); else ctx.lineTo(k, y); }
    ctx.stroke();
    if (dockWasser != null && dockWasser < DOCK.boden) {
      ctx.fillStyle = z.hell > 0.3 ? 'rgba(40,110,150,0.78)' : 'rgba(10,30,50,0.82)';
      ctx.fillRect(DOCK.x0, dockWasser, TOR.x1 - DOCK.x0, DOCK.boden - dockWasser);   // das Docktor wird danach darübergezeichnet
    }
  }

  /* ---------- Wetter ---------------------------------------------------- */
  function niederschlag(wetterId, dt) {
    // Unter den Hallendächern regnet und schneit es nicht
    ctx.save();
    ctx.beginPath();
    ctx.rect(LI, 0, W, H);
    if (modus === 'seite') {
      ctx.rect(DOCKHALLE.x0, DOCKHALLE.dach, DOCKHALLE.x1 - DOCKHALLE.x0, BODEN - DOCKHALLE.dach);
      ctx.rect(HALLE.x0, HALLE.oben, HALLE.x1 - HALLE.x0, BODEN - HALLE.oben);
    }
    ctx.clip('evenodd');
    regenUndSchnee(wetterId);
    ctx.restore();
    nebelUndBlitz(wetterId, dt);
  }

  function regenUndSchnee(wetterId) {
    if (wetterId === 'regen' || wetterId === 'sturm') {
      var n = Math.round((wetterId === 'sturm' ? 220 : 120) * W / BASIS), schraeg = wetterId === 'sturm' ? 10 : 3;
      ctx.strokeStyle = 'rgba(190,210,230,0.45)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        var x = LI + (i * 97.3 + echtT * 60 * schraeg) % (W + 40) - 20;
        var y = (i * 53.7 + echtT * 700) % H;
        ctx.moveTo(x, y); ctx.lineTo(x - schraeg, y + 14);
      }
      ctx.stroke();
    }
    if (wetterId === 'schnee') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (var k = 0; k < 140 * W / BASIS; k++) {
        var sx = LI + (k * 91.7 + Math.sin(echtT + k) * 20 + echtT * 15) % W;
        var sy = (k * 37.1 + echtT * 45) % H;
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
  }

  function nebelUndBlitz(wetterId, dt) {
    if (wetterId === 'nebel') {
      var g = ctx.createLinearGradient(0, 150, 0, H);
      g.addColorStop(0, 'rgba(220,225,230,0)'); g.addColorStop(1, 'rgba(220,225,230,0.55)');
      ctx.fillStyle = g; ctx.fillRect(LI, 0, W, H);
    }
    if (wetterId === 'sturm') {
      if (blitz <= 0 && Math.random() < dt * 0.25) {
        blitz = 0.35;
        var bx = zz(300, 1100), pfad = [[bx, 0]];
        for (var y = 0; y < 300; y += 30) pfad.push([pfad[pfad.length - 1][0] + zz(-25, 25), y + 30]);
        blitzPfad = pfad;
      }
    }
    if (blitz > 0) {
      blitz -= dt;
      ctx.fillStyle = 'rgba(255,255,255,' + klemm(blitz, 0, 0.35) + ')';
      ctx.fillRect(LI, 0, W, H);
      if (blitzPfad && blitz > 0.2) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath();
        blitzPfad.forEach(function (pt, i) { if (i) ctx.lineTo(pt[0], pt[1]); else ctx.moveTo(pt[0], pt[1]); });
        ctx.stroke();
      }
    }
  }

  /* ---------- Licht (nach der Nacht-Abdunklung) -------------------------- */
  function lichterZeichnen() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    lichtFlaechen.forEach(function (l) { ctx.fillStyle = l.farbe; ctx.fillRect(l.x, l.y, l.w, l.h); });
    lichter.forEach(function (l) {
      if (l.strahl) {
        var len = 260, a = Math.cos(l.w);
        if (Math.abs(a) < 0.15) return;
        var g = ctx.createLinearGradient(l.x, l.y, l.x + a * len, l.y);
        g.addColorStop(0, 'rgba(255,240,180,0.35)'); g.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(l.x + a * len, l.y - 18 * Math.abs(a)); ctx.lineTo(l.x + a * len, l.y + 18 * Math.abs(a)); ctx.fill();
        return;
      }
      if (l.kegel) {
        var k = ctx.createLinearGradient(l.x, l.y, l.x, BODEN + 60);
        k.addColorStop(0, 'rgba(255,235,190,0.28)'); k.addColorStop(1, 'rgba(255,235,190,0)');
        ctx.fillStyle = k;
        ctx.beginPath(); ctx.moveTo(l.x - 6, l.y); ctx.lineTo(l.x + 6, l.y); ctx.lineTo(l.x + 110, BODEN + 60); ctx.lineTo(l.x - 110, BODEN + 60); ctx.fill();
        return;
      }
      var r = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      r.addColorStop(0, l.farbe); r.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = r;
      ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }


  /* ---------- Arbeiter: kleine Figuren mit Helmfarbe je Gewerk ---------- */
  var HELM = { stahl: '#f08a24', maschine: '#2f7fd6', elektro: '#f2d024', technik: '#3fb36b', innenausbau: '#f4f4f4' };

  // Eine Figur. pose: 'schweissen', 'gehen', 'stehen'. phase = Animationszeit, richtung = 1 oder -1
  function figur(x, y, helm, pose, phase, richtung, groesse) {
    var s = richtung || 1, GR = groesse || 1.4, ox = x, oy = y;
    ctx.save(); ctx.translate(x, y); ctx.scale(GR, GR); x = 0; y = 0;   // etwas größer als die Grundmaße
    var bein = pose === 'gehen' ? Math.sin(phase * 8) * 2.5 : 0;
    ctx.strokeStyle = '#1d2a3a'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x - 1.5 + bein, y); ctx.moveTo(x, y - 5); ctx.lineTo(x + 1.5 - bein, y); ctx.stroke();
    ctx.fillStyle = '#24476b'; ctx.fillRect(x - 2.2, y - 11, 4.4, 6.5);   // Blaumann
    ctx.fillStyle = '#e9c39b'; ctx.beginPath(); ctx.arc(x, y - 12.8, 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = helm; ctx.beginPath(); ctx.arc(x, y - 13.3, 2.3, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#24476b';
    ctx.beginPath(); ctx.moveTo(x, y - 9.5);
    if (pose === 'schweissen') {
      ctx.lineTo(x + 4 * s, y - 7 + Math.sin(phase * 30) * 0.4);
      ctx.stroke();
      // Schweißlicht: flackert bläulich, ab und zu ein Funken
      if (Math.random() < 0.5) lichter.push({ x: ox + 5 * s * GR, y: oy - 7 * GR, r: 9 + Math.random() * 8, farbe: 'rgba(150,200,255,0.55)' });
      if (funkenTempo > 0 && Math.random() < 0.12) funken(ox + 5 * s * GR, oy - 7 * GR, 2);
    } else {
      ctx.lineTo(x + Math.sin(phase * 8) * 2 * s, y - 5.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Wie viele Figuren zeigen? Eine Figur steht für etwa zwei Leute, höchstens 'max'
  function figurenZahl(s, gewerk, max) {
    var e = (s.einsatz && s.einsatz[gewerk]) || 0;
    return Math.min(max, Math.ceil(e / 2));
  }

  // Fertigungshalle: Schweißer am Tor, ein Gabelstapler bringt Platten vom Stahllager
  function arbeiterFertigung(s) {
    var p = s.projekte.filter(function (x) { return ['paneele', 'sektionen', 'bloecke'].indexOf(x.phase) >= 0 && !x.gestoppt; })[0];
    if (!p) return;
    var n = figurenZahl(s, 'stahl', 5);
    for (var i = 0; i < n; i++) {
      var fx = HALLE.tor0 + 20 + i * 30;
      figur(fx, BODEN - 2, HELM.stahl, i % 2 ? 'schweissen' : 'stehen', animT + i, i % 2 ? 1 : -1);
    }
    if (n > 0) stapler(animT);
    if (n > 0 && funkenTempo > 0 && Math.random() < 0.03) klang('klonk');
    if (n > 0 && Math.random() < 0.04) rauch(HALLE.x0 + 30, HALLE.oben - 30);   // Absaugung auf dem Dach
  }

  // Gabelstapler pendelt zwischen Stahllager (links) und Fertigung
  function stapler(t) {
    var links = Math.max(LI + 20, -150), rechts = HALLE.x0 - 10;
    if (rechts - links < 40) return;
    var weg = (Math.sin(t * 0.5) + 1) / 2, x = links + (rechts - links) * weg, dir = Math.cos(t * 0.5) > 0 ? 1 : -1;
    var y = BODEN + 22;
    ctx.fillStyle = '#e0a21b'; ctx.fillRect(x - 10, y - 9, 18, 8);
    ctx.fillStyle = '#2a2a2a'; ctx.fillRect(x - 6, y - 17, 2, 8); ctx.fillRect(x - 6, y - 17, 10, 1.5);
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x - 6, y, 3, 0, 7); ctx.arc(x + 5, y, 3, 0, 7); ctx.fill();
    ctx.fillStyle = '#444'; ctx.fillRect(x + 8 * dir, y - 12, 2, 12); ctx.fillRect(x + 8 * dir, y - 2, 7 * dir, 1.5);
    if (dir > 0) { ctx.fillStyle = '#8b9096'; ctx.fillRect(x + 9, y - 6, 12, 3); }   // Platten auf der Gabel
  }

  // Dock: Schweißer auf Gerüsten am Rumpf
  function arbeiterDock(s, p, f, x0, kiel) {
    if (p.gestoppt) return;
    var n = figurenZahl(s, 'stahl', 8);
    for (var i = 0; i < n; i++) {
      var fx = x0 + f.L * (0.12 + 0.76 * (i / Math.max(1, n - 1)));
      var stufe = i % 2;
      var fy = kiel - f.H * (0.35 + stufe * 0.55);
      ctx.fillStyle = 'rgba(120,110,90,0.9)'; ctx.fillRect(fx - 7, fy, 14, 1.6);   // Gerüstbrett
      figur(fx, fy, HELM.stahl, 'schweissen', animT * 1.3 + i, i % 3 ? 1 : -1);
    }
    if (n > 0 && funkenTempo > 0 && Math.random() < 0.03) klang('klonk');
  }

  // Pier: Leute der Ausrüstung an Deck, einer läuft am Pier
  function arbeiterPier(s, p, f, x0, kiel) {
    if (p.gestoppt) return;
    var gewerke = ['maschine', 'elektro', 'technik', 'innenausbau'].filter(function (g) { return aktiv(p, g); });
    var k = 0;
    gewerke.forEach(function (g) {
      var n = figurenZahl(s, g, 3);
      for (var i = 0; i < n; i++, k++) {
        var fx = x0 + f.L * (0.15 + ((k * 0.17) % 0.7));
        var pose = k % 3 === 0 ? 'gehen' : (g === 'elektro' || g === 'maschine' ? 'schweissen' : 'stehen');
        figur(fx + (pose === 'gehen' ? Math.sin(animT * 0.6 + k) * 18 : 0), kiel - f.H * 1.02, HELM[g], pose, animT + k, k % 2 ? 1 : -1);
      }
    });
    if (gewerke.length) {
      var px = x0 + f.L * 0.5 + Math.sin(animT * 0.35) * f.L * 0.4;
      figur(px, BODEN - 4, HELM[gewerke[0]], 'gehen', animT, Math.cos(animT * 0.35) > 0 ? 1 : -1);
    }
  }

  /* ---------- Tiefe: Spiegelung im Wasser, Schatten, Glitzern, Vignette --- */
  function spiegelung(f, x, kiel, st) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 20, WASSER, f.L + 40, H - WASSER); ctx.clip();
    ctx.globalAlpha = 0.16;
    ctx.translate(0, WASSER * 2 + 6);
    ctx.scale(1, -1);
    zeichneSchiff(f, x, kiel - (kiel - WASSER) * 2, st);
    ctx.restore();
  }

  function glitzern(z) {
    if (z.hell < 0.35) return;
    ctx.fillStyle = 'rgba(255,255,240,' + (0.35 * z.hell) + ')';
    for (var i = 0; i < 40 * W / BASIS; i++) {
      var gx = TOR.x1 + ((i * 137.7 + echtT * 9) % (RE - TOR.x1));
      var gy = WASSER + 8 + (i * 29.3 % (H - WASSER - 12));
      if (Math.sin(echtT * 3 + i * 1.7) > 0.7) ctx.fillRect(gx, gy, 4 + (i % 3), 1);
    }
  }

  // Schlagschatten der Gebäude auf dem Boden, je nach Sonnenstand
  function schatten(z) {
    if (z.hell < 0.3) return;
    var richtung = z.phase < 0.5 ? 1 : -1, a = 0.18 * z.hell;
    ctx.fillStyle = 'rgba(0,0,0,' + a + ')';
    [[HALLE.x0, HALLE.x1], [DOCKHALLE.x0, DOCKHALLE.x1]].forEach(function (b) {
      ctx.beginPath();
      ctx.moveTo(b[0], BODEN); ctx.lineTo(b[1], BODEN);
      ctx.lineTo(b[1] + 40 * richtung, BODEN + 14); ctx.lineTo(b[0] + 40 * richtung, BODEN + 14);
      ctx.fill();
    });
  }

  // Seitenwand der Dockhalle in Perspektive: wirkt räumlicher
  function hallenTiefe(z) {
    var d = DOCKHALLE, tiefe = 26;
    ctx.fillStyle = mischen('#161b20', '#5b6670', z.hell * 0.85);
    ctx.beginPath();
    ctx.moveTo(d.x1, d.dach); ctx.lineTo(d.x1 + tiefe, d.dach - 14); ctx.lineTo(d.x1 + tiefe, BODEN - 14); ctx.lineTo(d.x1, BODEN);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
    for (var y = d.dach + 20; y < BODEN; y += 24) { ctx.beginPath(); ctx.moveTo(d.x1, y); ctx.lineTo(d.x1 + tiefe, y - 14); ctx.stroke(); }
    ctx.fillStyle = mischen('#20262c', '#8a96a0', z.hell);   // Dachkante
    ctx.beginPath(); ctx.moveTo(d.x0, d.dach); ctx.lineTo(d.x0 + tiefe, d.dach - 14); ctx.lineTo(d.x1 + tiefe, d.dach - 14); ctx.lineTo(d.x1, d.dach); ctx.fill();
  }

  // Kranbefeuerung: rote Lampen blinken nachts oben auf den Kränen
  function warnlichter(z) {
    if (z.hell > 0.6 || Math.sin(echtT * 3) < 0) return;
    [[DOCKHALLE.x1 - 6, DOCKHALLE.dach - 4], [KAI_X + 380, 150]].forEach(function (l) {
      ctx.fillStyle = '#ff3b30'; ctx.fillRect(l[0] - 2, l[1] - 2, 4, 4);
      lichter.push({ x: l[0], y: l[1], r: 14, farbe: 'rgba(255,60,40,0.6)' });
    });
  }

  function vignette() {
    var g = ctx.createRadialGradient(LI + W / 2, H * 0.55, H * 0.4, LI + W / 2, H * 0.55, W * 0.65);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g; ctx.fillRect(LI, 0, W, H);
  }

  /* ---------- Ausdocken: Dock fluten, aufschwimmen, raus aus der Halle --- */
  function stapellaufStarten(p, dock) {
    if (stapellauf) { stapelWarte.push({ id: p.id, dock: dock }); return; }
    if (dock != null) ansicht = dock;
    var f = form(p.typ);
    stapellauf = { projekt: p.id, name: p.name, typ: p.typ, dock: dock || 0, t: 0, dauer: 11, x: dockX(f), kiel: dockKiel(),
      wasser: DOCK.boden + 10, tor: 0, offen: 0, feuerwerk: 0 };
  }

  function stapellaufBewegen(dt) {
    var sl = stapellauf, f = form(sl.typ);
    sl.t += dt;
    var t = sl.t;
    // 1) Flutventile auf: Wasser schießt durch die Öffnungen im Docktor
    if (t > 0.3 && !sl.ventile) { sl.ventile = true; klang('wasser'); schwebeText('Flutventile auf!', TOR.x0 - 60, BODEN - 20, '#bfe9ff', 24); }
    if (t > 0.3 && t < 4.5) {
      for (var i = 0; i < 3; i++) {
        teilchen({ x: TOR.x0, y: DOCK.boden - 10 - i * 14, vx: zz(-160, -90), vy: zz(-40, 10), g: 300, leben: 0.6, max: 0.6,
          farbe: '#d8f3ff', r: zz(1.5, 3), alpha: 0.8 });
      }
    }
    // 2) Dock flutet, Schiff schwimmt auf
    if (t > 0.6) {
      sl.wasser = DOCK.boden + 10 - (DOCK.boden + 10 - WASSER) * weich((t - 0.6) / 3.6);
      if (Math.random() < 0.6) blasen(DOCK.x0 + 10, TOR.x0 - 10, sl.wasser);
      sl.kiel = Math.min(dockKiel(), sl.wasser + f.H * f.tiefgang);
      if (sl.kiel < dockKiel() - 1 && !sl.schwimmt) { sl.schwimmt = true; schwebeText('Sie schwimmt!', dockX(f) + f.L / 2, dockKiel() - f.H * 2.5, '#ffffff', 28); }
    }
    // 3) Hallentor fährt hoch, Docktor senkt sich, Hupe, Feuerwerk über dem Hafen
    if (t > 4.2) sl.offen = weich((t - 4.2) / 1.4);
    if (t > 4.6) sl.tor = 120 * weich((t - 4.6) / 1);
    if (t > 5.2 && !sl.hupe) { sl.hupe = true; wackeln = 0.3; klang('horn'); schwebeText('TUUUUUT!', dockX(f) + f.L * 0.5, dockKiel() - f.H * 3, '#ffe08a', 34); }
    if (t > 5.6 && t < 9.5) {
      sl.feuerwerk -= dt;
      if (sl.feuerwerk <= 0) { feuerwerk(zz(880, 1240), zz(60, 200)); sl.feuerwerk = zz(0.25, 0.6); }
    }
    if (t > 7 && !sl.konfetti) { sl.konfetti = true; klang('jubel'); konfetti(1040, BODEN - 30, 140); }
    // 4) Schiff gleitet aus der Halle an den Ausrüstungspier, danach schließt alles wieder
    if (t > 5.8) sl.x = dockX(f) + (KAI_X - dockX(f)) * weich((t - 5.8) / 3.8);
    if (t > 9.8) {
      sl.offen = 1 - weich((t - 9.8) / 1);
      sl.tor = 120 * (1 - weich((t - 9.8) / 0.8));
      sl.wasser += (DOCK.boden + 10 - sl.wasser) * dt * 2;
    }
    stapellaufEnde();
  }

  // Ausdocken fertig: Schiff liegt am Pier, ein wartendes zweites Ausdocken beginnt
  function stapellaufEnde() {
    var sl = stapellauf;
    if (!sl || sl.t < sl.dauer) return;
    schiffe[sl.projekt] = { x: KAI_X };
    stapellauf = null;
    var naechster = stapelWarte.shift();
    var pn = naechster && letzterStand && WT.Logic.projekt(letzterStand, naechster.id);
    if (pn) stapellaufStarten(pn, naechster.dock);
  }

  function bannerZeichnen() {
    if (!stapellauf) return;
    var t = stapellauf.t, a = klemm(Math.min(t / 0.5, (stapellauf.dauer - t) / 0.8), 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,16,24,0.7)';
    ctx.fillRect(BASIS / 2 - 260, 28, 520, 74);
    ctx.fillStyle = '#ffd36b';
    ctx.font = '800 36px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    var schwung = 1 + Math.sin(t * 6) * 0.03;
    ctx.translate(BASIS / 2, 70); ctx.scale(schwung, schwung);
    ctx.fillText('AUSDOCKEN!', 0, 0);
    ctx.font = '600 16px "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('„' + stapellauf.name + '" schwimmt auf und verlässt die Dockhalle', 0, 24);
    ctx.restore();
  }

  /* ---------- Hauptzeichnung -------------------------------------------- */
  var letzterStand = null;
  function zeichne(s, dtMs, tempo) {
    if (!ctx) return;
    letzterStand = s;
    var dt = Math.min(0.1, dtMs / 1000);
    echtT += dt;
    animT += dt * (tempo > 0 ? Math.min(tempo, 2) : 0) + (stapellauf ? dt : 0);
    funkenTempo = tempo > 0 || stapellauf ? Math.max(1, tempo) : 0;
    lichter = []; lichtFlaechen = [];
    var wetter = WT.DATA.wetter.arten[s.wetter] || WT.DATA.wetter.arten.sonnig;
    var z = tageszeit();

    // 3D-Ansicht: Three.js zeichnet die Werft darunter, hier bleiben nur Funken, Texte, Licht und Regen
    if (modus === '3d') {
      if (wackeln > 0) wackeln -= dt;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.setTransform(cv.width / W, 0, 0, cv.height / H, -LI * cv.width / W, 0);
      if (WT.Render3D.szene(s, dt, tempo, z, wetter)) { ueberlagerung(s, dt, z, false); return; }
      modus = 'iso';   // WebGL geht nicht: zurück zur Schrägansicht
      WT.Render3D.zeigen(false);
    }
    ctx.setTransform(cv.width / W, 0, 0, cv.height / H, -LI * cv.width / W, 0);
    ctx.save();
    if (wackeln > 0) { wackeln -= dt; ctx.translate(zz(-6, 6) * wackeln * 2, zz(-6, 6) * wackeln * 2); }

    himmel(z, wetter);
    wolkenZeichnen(dt, wetter, z);
    moewenZeichnen(dt, z);
    if (modus === 'iso' && WT.RenderIso) WT.RenderIso.szene(s, dt, tempo, z, wetter);
    else seitenSzene(s, dt, tempo, z, wetter);
    ueberlagerung(s, dt, z, true);
    ctx.restore();
  }

  // Was über jeder Ansicht liegt: Teilchen, Nacht, Lichtschein, Regen, Texte, Rand, Banner
  function ueberlagerung(s, dt, z, nachtDunkeln) {
    partikelBewegen(dt);
    partikelZeichnen(false);
    var nacht = (1 - z.hell) * 0.62;
    if (nachtDunkeln && nacht > 0.01) { ctx.fillStyle = 'rgba(6,12,30,' + nacht + ')'; ctx.fillRect(LI - 20, -20, W + 40, H + 40); }
    if (modus === 'seite') warnlichter(z);
    lichterZeichnen();
    partikelZeichnen(true);
    niederschlag(s.wetter, dt);
    schwebetexte(dt);
    vignette();
    bannerZeichnen();
  }

  // Seitenansicht: Fertigungshalle, aufgeschnittene Dockhalle, Pier
  function seitenSzene(s, dt, tempo, z, wetter) {
    hintergrund(z);
    gelaende(z);
    schatten(z);
    hallenTiefe(z);
    halle(z, s);
    arbeiterFertigung(s);
    dockhalle2(z, s);
    dockhalleHinten(z, s);
    kaiKran(z, s);
    zuschauer(z, !!stapellauf);
    schiffeZeichnen(s, dt, tempo);
    if (stapellauf) stapellaufBewegen(dt);
    wasserVorne(z, wetter, stapellauf ? stapellauf.wasser : null);
    glitzern(z);
    dockTor(z, stapellauf ? stapellauf.tor : 0, stapellauf ? stapellauf.offen : 0);
    kran(z, s, dt);
    dockhalleVorne(z);
  }

  function schwebetexte(dt) {
    texte = texte.filter(function (t) {
      t.leben -= dt; t.y -= 22 * dt;
      ctx.globalAlpha = klemm(t.leben / t.max * 1.5, 0, 1);
      ctx.font = '800 ' + t.g + 'px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.farbe; ctx.fillText(t.text, t.x, t.y);
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      return t.leben > 0;
    });
  }

  /* ---------- Signale aus der Logik ------------------------------------- */
  // Wo Texte zu einem Signal erscheinen (in der Schrägansicht liegen Pier und Hallen anders)
  function ort(name) {
    if (modus === '3d') return WT.Render3D.ort(name);
    if (modus === 'iso' && WT.RenderIso) return WT.RenderIso.ort(name);
    return { pier: [1000, 230], fertigung: [130, 230], dock: [400, 230] }[name];
  }

  function signale(liste, s) {
    (liste || []).forEach(function (sig) {
      var p = WT.Logic.projekt(s, sig.projekt);
      if (WT.RenderIso) WT.RenderIso.signal(sig, s);
      if (WT.Render3D) WT.Render3D.signal(sig, s);
      if (sig.typ === 'stapellauf' && p) stapellaufStarten(p, sig.dock);
      if (sig.typ === 'phaseFertig') {
        var name = (WT.DATA.ablauf.filter(function (a) { return a.id === sig.phase; })[0] || {}).name;
        var o = ort(sig.phase === 'bloecke' ? 'dock' : 'fertigung');
        schwebeText(name + ' fertig!', o[0], o[1], '#ffe08a', 20);
      }
      if (sig.typ === 'probefahrtStart' && p) {
        klang('horn');
        schwebeText('Leinen los! Ab auf die Ems', ort('pier')[0], ort('pier')[1], '#bfe9ff', 22);
      }
      if (sig.typ === 'ablieferung' && sig.typSchiff === WT.DATA.zielSchiff) {   // die große Feier
        klang('horn');
        for (var i = 0; i < 6; i++) setTimeout(function () { feuerwerk(300 + Math.random() * 800, 60 + Math.random() * 120); }, i * 450);
        konfetti(640, 200, 220);
        schwebeText('Das Kreuzfahrtschiff ist abgeliefert!', 640, 150, '#ffe08a', 34);
      }
      if (sig.typ === 'probefahrtEnde' && p) schwebeText(sig.fehler ? 'Probefahrt: ' + sig.fehler + ' Mängel' : 'Probefahrt bestanden!', ort('pier')[0], ort('pier')[1], sig.fehler ? '#ff8a7a' : '#9dff8a', 22);
      if (sig.typ === 'ablieferung') {
        var x = schiffe[sig.projekt] ? schiffe[sig.projekt].x : KAI_X;
        geister.push({ typ: sig.typSchiff, x: Math.min(x, KAI_X) });
        delete schiffe[sig.projekt];
        schwebeText('+' + WT.Logic.euro(sig.zahlung), ort('pier')[0], ort('pier')[1] + 20, '#9dff8a', 26);
        konfetti(ort('pier')[0], ort('pier')[1] + 100, 80);
      }
    });
  }

  function blockiert() { return !!stapellauf; }

  WT.Render = { init: init, zeichne: zeichne, tageszeit: tageszeit, signale: signale, blockiert: blockiert, groesse: groesse,
    halleZeigen: halleZeigen, ansicht: function () { return ansicht; },
    // Mausposition in Bild-Koordinaten (wie beim Zeichnen)
    punkt: function (ev) { var r = cv.getBoundingClientRect(); return { x: LI + (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H }; },
    modus: function (m) {
      if (m === '3d' && !(WT.Render3D && WT.Render3D.moeglich())) m = 'iso';
      if (m === '3d' || m === 'iso' || m === 'seite') modus = m;
      if (WT.Render3D) WT.Render3D.zeigen(modus === '3d');
      return modus;
    } };

  // Hilfen für die Schrägansicht (render-iso.js): gemeinsamer Himmel, Partikel, Licht, Figuren
  WT.Render.intern = {
    ctx: function () { return ctx; },
    rahmen: function () { return { W: W, H: H, LI: LI, RE: RE }; },
    zeit: function () { return { animT: animT, echtT: echtT, funkenTempo: funkenTempo }; },
    mischenHex: mischenHex, himmelFarben: himmelFarben, klemm: klemm, weich: weich, zz: zz, klang: klang,
    form: form, bloeckeVon: bloeckeVon, platzierteSektionen: platzierteSektionen, zustandFuer: zustandFuer,
    aktiv: aktiv, anteil: anteil, teilchen: teilchen, funken: funken, rauch: rauch, konfetti: konfetti,
    feuerwerk: feuerwerk, schwebeText: schwebeText, schild: schild, figur: figur, figurenZahl: figurenZahl, HELM: HELM,
    licht: function (l) { lichter.push(l); }, lichtFlaeche: function (l) { lichtFlaechen.push(l); },
    stapellauf: function () { return stapellauf; }, stapelWarte: function () { return stapelWarte; },
    stapellaufEnde: stapellaufEnde, wackeln: function (w) { wackeln = w; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
