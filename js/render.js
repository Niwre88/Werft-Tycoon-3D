/* ==========================================================================
   Werft-Tycoon – 2D-Fläche über dem 3D-Bild: Funken, Rauch, Konfetti,
   schwebende Texte, Lichtschein, Regen, Schnee, Blitz und das Ausdock-Banner.
   Dazu Tageszeit, Himmelsfarben und Hilfen für render-3d.js. Liest nur den
   Spielstand, verändert ihn nie.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  // Die Szene ist für 1280 x 520 gebaut. Auf breiten Bildschirmen wird sie seitlich erweitert:
  // W = sichtbare Breite, LI/RE = linker/rechter Rand in Szenen-Koordinaten (LI ist dann negativ).
  var BASIS = 1280, W = 1280, H = 520, LI = 0, RE = 1280;
  var BODEN = 360;   // Höhe des Bodens im Bild (Lichtkegel enden dort)
  var TAGESLAENGE = 60;   // Sekunden Spielanimation für einen Tag

  var cv, ctx;
  var animT = 0, echtT = 0;
  var partikel = [], texte = [], lichter = [];
  var stapellauf = null;
  var stapelWarte = [];   // zweites Ausdocken wartet, bis das erste fertig ist
  var blitz = 0, wackeln = 0, blitzPfad = null;

  /* ---------- Hilfen ---------------------------------------------------- */
  function hex(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function mischenHex(a, b, t) {
    var x = hex(a), y = hex(b), r = '#';
    for (var i = 0; i < 3; i++) { var v = Math.round(x[i] + (y[i] - x[i]) * t); r += (v < 16 ? '0' : '') + v.toString(16); }
    return r;
  }
  function klang(name, ort) { if (WT.Sound) WT.Sound.spiele(name, ort); }   // ort: { nah, seite } aus render-3d.js (hoeren)
  function klemm(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function weich(t) { t = klemm(t, 0, 1); return t * t * (3 - 2 * t); }
  function zz(a, b) { return a + Math.random() * (b - a); }

  function bloeckeVon(p) { return WT.DATA.schiffe[p.typ].bloecke; }
  function anteil(p, paket) { return p.arbeit[paket].soll ? p.arbeit[paket].ist / p.arbeit[paket].soll : 1; }

  /* ---------- Start ------------------------------------------------------ */
  function init(canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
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
  // Fotomodus: feste Tageszeit (0..1, 0,25 = Sonnenaufgang, 0,5 = Mittag, 0,75 = Sonnenuntergang), null = läuft normal
  var zeitFest = null;
  function zeitSetzen(phase) { zeitFest = phase; }
  function tageszeit() {
    var phase = zeitFest != null ? zeitFest : (animT / TAGESLAENGE + 0.32) % 1;
    var hoehe = Math.sin(2 * Math.PI * (phase - 0.25));
    return { phase: phase, hoehe: hoehe, hell: klemm((hoehe + 0.2) / 0.55, 0, 1) };
  }

  // Goldene Stunde: 0 am Tag und in der Nacht, bis 0,9 kurz vor Sonnenuntergang. Hält über dem Horizont länger
  // als darunter (danach nur noch ein kurzes Nachglühen).
  function daemmerung(z) {
    var a = z.hoehe >= 0 ? 1 - z.hoehe / 0.5 : 1 + z.hoehe / 0.16;
    return Math.pow(klemm(a, 0, 1), 1.1);
  }

  // Himmelsfarbe oben und am Horizont, je nach Tageszeit und Wetter (auch für die 3D-Ansicht)
  function himmelFarben(z, wetter) {
    var dammer = daemmerung(z);
    var oben = mischenHex(mischenHex('#07101f', '#4f9fd6', z.hell), '#4a4a86', dammer * 0.75);
    var unten = mischenHex(mischenHex('#1b2a48', '#cfe6f2', z.hell), mischenHex('#ff8c4a', '#f7c27c', klemm(z.hoehe / 0.3, 0, 1)), dammer);
    var grau = wetter.wolken * 0.65;
    var duester = wetter.draussen <= 0.5 ? 0.85 : (wetter.draussen < 0.9 ? 0.35 : 0);   // Sturm, Regen, Schnee
    oben = mischenHex(oben, z.hell > 0.5 ? mischenHex('#7d878f', '#3c434b', duester) : '#1f242a', grau + duester * 0.25);
    unten = mischenHex(unten, z.hell > 0.5 ? mischenHex('#a9b1b7', '#5c646b', duester) : '#2c3238', grau + duester * 0.25);
    return { oben: oben, unten: unten };
  }

  /* ---------- Baufortschritt (für die Schiffe in 3D) ------------------- */
  var funkenTempo = 0;   // 0 = Pause: keine Funken

  function aktiv(p, paket) {
    return !p.gestoppt && WT.Logic.kannArbeiten(p, paket);
  }

  function platzierteSektionen(p) { return WT.Logic.bloeckeGesetzt(p); }

  function ausruestungsStand(p) {
    var A = WT.Logic.AUSRUESTUNG, soll = 0, ist = 0, z = {};
    A.forEach(function (k) { soll += p.arbeit[k].soll; ist += p.arbeit[k].ist; z[k] = p.arbeit[k].ist / p.arbeit[k].soll; });
    z.stufe = ist / soll;
    return z;
  }

  function zustandFuer(p, z) {
    var N = bloeckeVon(p);
    var st = { sicht: 1, stufe: 0, maschine: 0, elektro: 0, technik: 0, lackiert: false, fertig: false, licht: 1 - z.hell, sektionen: N, extras: p.extras || [] };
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

  /* ---------- Wetter ---------------------------------------------------- */
  function niederschlag(wetterId, dt) {
    regenUndSchnee(wetterId);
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
        setTimeout(function () { klang('donner'); }, 500 + Math.random() * 2000);   // der Schall kommt später an
        var bx = zz(300, 1100), pfad = [[bx, 0]];
        for (var y = 0; y < 300; y += 30) pfad.push([pfad[pfad.length - 1][0] + zz(-25, 25), y + 30]);
        blitzPfad = pfad;
      }
    }
    if (blitz > 0) {
      blitz -= dt;
      ctx.fillStyle = 'rgba(255,255,255,' + klemm(blitz, 0, 0.35) * 0.45 + ')';   // den Rest macht das Blitzlicht in 3D
      ctx.fillRect(LI, 0, W, H);
      if (blitzPfad && blitz > 0.2) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath();
        blitzPfad.forEach(function (pt, i) { if (i) ctx.lineTo(pt[0], pt[1]); else ctx.moveTo(pt[0], pt[1]); });
        ctx.stroke();
      }
    }
  }

  /* ---------- Lichtschein (Laternen, Scheinwerfer aus der 3D-Ansicht) ---- */
  function lichterZeichnen() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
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

  // Wie viele Figuren zeigen? Eine Figur steht für etwa zwei Leute, höchstens 'max'
  function figurenZahl(s, gewerk, max) {
    var e = (s.einsatz && s.einsatz[gewerk]) || 0;
    return Math.min(max, Math.ceil(e / 2));
  }

  /* ---------- Rand abdunkeln -------------------------------------------- */
  function vignette() {
    var g = ctx.createRadialGradient(LI + W / 2, H * 0.55, H * 0.4, LI + W / 2, H * 0.55, W * 0.65);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g; ctx.fillRect(LI, 0, W, H);
  }

  /* ---------- Ausdocken: Ablauf und Banner (das Bild macht render-3d.js) - */
  function stapellaufStarten(p, dock) {
    if (stapellauf) { stapelWarte.push({ id: p.id, dock: dock }); return; }
    stapellauf = { projekt: p.id, name: p.name, typ: p.typ, dock: dock || 0, t: 0, dauer: 11 };
  }

  // Ausdocken fertig: Schiff liegt am Pier, ein wartendes zweites Ausdocken beginnt
  function stapellaufEnde() {
    var sl = stapellauf;
    if (!sl || sl.t < sl.dauer) return;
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
    lichter = [];
    var wetter = WT.DATA.wetter.arten[s.wetter] || WT.DATA.wetter.arten.sonnig;
    var z = tageszeit();

    // Three.js zeichnet die Werft darunter (render-3d.js), hier bleiben nur Funken, Texte, Licht und Regen
    if (wackeln > 0) wackeln -= dt;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(cv.width / W, 0, 0, cv.height / H, -LI * cv.width / W, 0);
    if (WT.Render3D && WT.Render3D.szene(s, dt, tempo, z, wetter)) { ueberlagerung(s, dt); return; }
    // ohne WebGL kein Werftbild: kurzer Hinweis, gespielt wird über die Spalten
    ctx.fillStyle = '#16202a'; ctx.fillRect(LI, 0, W, H);
    ctx.fillStyle = '#e8edf2'; ctx.font = '600 22px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Dieser Browser kann kein 3D (WebGL). Bitte Chrome oder Edge in aktueller Version nutzen.', LI + W / 2, H / 2);
    ctx.textAlign = 'left';
  }

  // Was über dem 3D-Bild liegt: Teilchen, Lichtschein, Regen, Texte, Rand, Banner
  function ueberlagerung(s, dt) {
    partikelBewegen(dt);
    partikelZeichnen(false);
    lichterZeichnen();
    partikelZeichnen(true);
    niederschlag(s.wetter, dt);
    schwebetexte(dt);
    vignette();
    bannerZeichnen();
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
  // Wo Texte zu einem Signal erscheinen (Bildpunkte aus der 3D-Ansicht)
  function ort(name) {
    return WT.Render3D ? WT.Render3D.ort(name) : [640, 200];
  }

  function signale(liste, s) {
    (liste || []).forEach(function (sig) {
      var p = WT.Logic.projekt(s, sig.projekt);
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
      if (sig.typ === 'fest') {
        for (var f = 0; f < 4; f++) setTimeout(function () { feuerwerk(ort('pier')[0] + Math.random() * 300 - 150, ort('pier')[1] - 80 - Math.random() * 80); }, f * 500);
        schwebeText('Werftfest!', ort('pier')[0], ort('pier')[1], '#ffe08a', 28);
      }
      if (sig.typ === 'probefahrtEnde' && p) schwebeText(sig.fehler ? 'Probefahrt: ' + sig.fehler + ' Mängel' : 'Probefahrt bestanden!', ort('pier')[0], ort('pier')[1], sig.fehler ? '#ff8a7a' : '#9dff8a', 22);
      if (sig.typ === 'ablieferung') {
        schwebeText('+' + WT.Logic.euro(sig.zahlung), ort('pier')[0], ort('pier')[1] + 20, '#9dff8a', 26);
        konfetti(ort('pier')[0], ort('pier')[1] + 100, 80);
      }
    });
  }

  function blockiert() { return !!stapellauf; }

  WT.Render = { init: init, zeichne: zeichne, tageszeit: tageszeit, daemmerung: daemmerung, zeitSetzen: zeitSetzen, signale: signale, blockiert: blockiert, groesse: groesse,
    // Mausposition in Bild-Koordinaten (wie beim Zeichnen)
    punkt: function (ev) { var r = cv.getBoundingClientRect(); return { x: LI + (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H }; } };

  // Hilfen für die 3D-Ansicht (render-3d.js, render-3d-leben.js) und die Werftmaße (werftplan.js)
  WT.Render.intern = { daemmerung: daemmerung, blitz: function () { return blitz; },
    rahmen: function () { return { W: W, H: H, LI: LI, RE: RE }; },
    zeit: function () { return { animT: animT, echtT: echtT, funkenTempo: funkenTempo }; },
    mischenHex: mischenHex, himmelFarben: himmelFarben, klemm: klemm, weich: weich, zz: zz, klang: klang,
    bloeckeVon: bloeckeVon, platzierteSektionen: platzierteSektionen, zustandFuer: zustandFuer,
    aktiv: aktiv, anteil: anteil, teilchen: teilchen, funken: funken, rauch: rauch, konfetti: konfetti,
    feuerwerk: feuerwerk, schwebeText: schwebeText, figurenZahl: figurenZahl, HELM: HELM,
    licht: function (l) { lichter.push(l); },
    stapellauf: function () { return stapellauf; }, stapelWarte: function () { return stapelWarte; },
    stapellaufEnde: stapellaufEnde, wackeln: function (w) { wackeln = w; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
