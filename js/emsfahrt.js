/* ==========================================================================
   Werft-Tycoon – Minispiel „Selbst ans Steuer“: Emsüberführung von oben.
   Das Schiff fährt mit Schleppern von der Dockschleuse Papenburg unter der
   Friesenbrücke (Weener) hindurch bis zum Emssperrwerk (Gandersum).
   Physik (welt/schritt) ist von der Anzeige getrennt und läuft auch in Node.
   Maße in Metern, Zeit in Sekunden. Alle Werte kommen aus data.js (ems.fahrt).
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  /* ---------- Strecke und Physik ---------------------------------------- */
  var TEMPO = 50;          // Meter pro Sekunde auf dem Bildschirm (Spielwert, nicht echt)
  var SCHLEUSE = 260;      // Länge der Dockschleuse am Start
  var FLACH = 70;          // flaches Wasser neben der Rinne, je Seite
  var SCHUB = 9, DAEMPFUNG = 0.5, WIND = 5;

  function zufallVon(saat) {   // kleiner Zufallsgenerator mit Saat, damit eine Fahrt wiederholbar ist
    var a = saat >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  function welt(werte) {
    var r = zufallVon(werte.saat), ende = TEMPO * werte.dauer, bruecke = Math.round(ende * 0.55);
    var ph = [r() * 6.3, r() * 6.3, r() * 6.3], amp = 120 + r() * 50;
    var boeen = [];
    for (var t = 3; t < werte.dauer; t += 4 + r() * 6) boeen.push({ t: t, lang: 1.5 + r() * 2, staerke: 0.6 + r() * 0.8 });
    function ruhe(y, mitte, breite) { var d = (y - mitte) / breite; return Math.exp(-d * d); }
    function mitte(y) {   // Mittellinie der Fahrrinne: sanfte Kurven, gerade an Schleuse, Brücke und Sperrwerk
      var an = Math.max(0, Math.min(1, (y - SCHLEUSE - 60) / 450));
      var still = 1 - 0.8 * ruhe(y, bruecke, 260) - 0.9 * ruhe(y, ende, 320);
      return amp * an * still * (0.7 * Math.sin(y / 520 + ph[0]) + 0.3 * Math.sin(y / 270 + ph[1]));
    }
    function breite(y) {   // nutzbare Breite der tiefen Rinne
      var E = werte.engstellen, b = werte.rinne;
      if (y < SCHLEUSE) return E.schleuse;
      if (y < SCHLEUSE + 120) b = E.schleuse + (b - E.schleuse) * (y - SCHLEUSE) / 120;
      if (Math.abs(y - bruecke) < 45) b = Math.min(b, E.bruecke);
      if (y > ende - 60) b = Math.min(b, E.sperrwerk);
      return b;
    }
    return { werte: werte, ende: ende, bruecke: bruecke, mitte: mitte, breite: breite, boeen: boeen, windRichtung: r() < 0.5 ? -1 : 1, phWind: ph[2] };
  }

  function neuerZustand(w) {
    return { y: 0, x: w.mitte(0), vx: 0, t: 0, beruehrungen: 0, sperre: 0, kontakt: 0, seite: 0, fertig: false };
  }

  function windJetzt(w, t) {
    var stark = w.werte.wind * (0.75 + 0.25 * Math.sin(t * 0.7 + w.phWind));
    w.boeen.forEach(function (b) { if (t >= b.t && t < b.t + b.lang) stark += w.werte.wind * b.staerke * Math.sin(Math.PI * (t - b.t) / b.lang); });
    return w.windRichtung * stark;
  }

  // Bug und Heck schwenken aus, wenn das Schiff schräg läuft (lange Schiffe stärker)
  function rumpfPunkte(w, z) {
    var gier = Math.atan2(z.vx, TEMPO), h = w.werte.laenge / 4, s = Math.sin(gier) * h, c = Math.cos(gier) * h;
    return [[z.x + s, z.y + c], [z.x, z.y], [z.x - s, z.y - c]];
  }

  // Ein Zeitschritt. steuer: −1 links, 0, +1 rechts. Gibt true zurück, wenn es gerade gerumpelt hat.
  function schritt(w, z, dt, steuer) {
    if (z.fertig) return false;
    z.t += dt;
    z.vx += (steuer * SCHUB + windJetzt(w, z.t) * WIND) * dt;
    z.vx *= Math.exp(-DAEMPFUNG * dt);
    z.x += z.vx * dt;
    z.y += TEMPO * dt;
    z.sperre = Math.max(0, z.sperre - dt);
    z.kontakt = Math.max(0, z.kontakt - dt);
    var neu = false, halb = w.werte.breite / 2;
    rumpfPunkte(w, z).forEach(function (pt) {
      var m = w.mitte(pt[1]), b = w.breite(pt[1]) / 2, ab = pt[0] - m;
      var zuviel = Math.abs(ab) + halb - b;
      if (zuviel > 0) {
        var seite = ab > 0 ? 1 : -1;
        z.x -= seite * zuviel;   // zurück in die Rinne drücken
        if (z.vx * seite > 0) z.vx = -z.vx * 0.3;
        z.kontakt = 0.4; z.seite = seite;
        if (z.sperre === 0) { z.beruehrungen++; z.sperre = 1.5; neu = true; }
      }
    });
    if (z.y >= w.ende + 40) z.fertig = true;
    return neu;
  }

  // Testhilfe: ganze Fahrt mit einer Steuerfunktion (z. B. Autopilot) durchrechnen
  function simuliere(werte, lenker) {
    var w = welt(werte), z = neuerZustand(w);
    while (!z.fertig && z.t < werte.dauer * 3) schritt(w, z, 1 / 60, lenker(w, z));
    return z.beruehrungen;
  }
  function autopilot(vorausSek, staerke) {
    return function (w, z) {
      var ziel = w.mitte(z.y + TEMPO * vorausSek), fehler = ziel - z.x - z.vx * 1.1;
      return Math.abs(fehler) < 2 / staerke ? 0 : (fehler > 0 ? 1 : -1);
    };
  }

  /* ---------- Anzeige ---------------------------------------------------- */
  var box = null, cv = null, ctx = null, W = 0, H = 0, dpr = 1;
  var w = null, z = null, bild = null, zuletzt = 0, steuer = 0, tasten = {}, finger = 0;
  var phase = 'start', startUhr = 0, pausiert = false, fertigMeldung = null, ergebnisText = '';
  var wackeln = 0, spur = [], schriften = [], zuschauer = [], felder = [];
  var drei = false, schilder = [], gegruesst = false;   // drei: Fahrt wird in 3D gezeichnet (emsfahrt-3d.js)

  function offen() { return !!box; }
  function klang(n) { if (WT.Sound) WT.Sound.spiele(n); }

  function starten(werte, fertig) {
    if (box) return;
    w = welt(werte); z = neuerZustand(w);
    fertigMeldung = fertig; phase = 'start'; startUhr = 3.2; pausiert = false; ergebnisText = '';
    spur = []; schriften = []; tasten = {}; finger = 0; steuer = 0; wackeln = 0; schilder = []; gegruesst = false;
    var r = zufallVon(werte.saat + 7);
    zuschauer = [];
    [[60, 380], [w.bruecke - 160, w.bruecke + 160], [w.ende - 260, w.ende - 40]].forEach(function (b) {
      for (var i = 0; i < 70; i++) zuschauer.push({ y: b[0] + r() * (b[1] - b[0]), seite: r() < 0.5 ? -1 : 1, ab: r() * 14, f: ['#e04848', '#f2b927', '#4a90d9', '#f4f4f0', '#5fcf7a'][Math.floor(r() * 5)], p: r() * 6 });
    });
    felder = [];
    for (var y = -400; y < w.ende + 800; y += 140 + r() * 80) [-1, 1].forEach(function (s) { felder.push({ y: y, seite: s, lang: 120 + r() * 100, f: ['#6f9a4a', '#86a957', '#5d8a43', '#a3b35c', '#7aa04d'][Math.floor(r() * 5)] }); });

    box = document.createElement('div');
    box.id = 'emsfahrt';
    box.innerHTML = '<canvas class="ems-3d"></canvas><canvas></canvas>' +
      '<div class="ems-knoepfe"><button data-ems="links" aria-label="Nach links steuern">◀</button>' +
      '<button data-ems="lotse" class="leise">Lotsen übernehmen</button>' +
      '<button data-ems="rechts" aria-label="Nach rechts steuern">▶</button></div>' +
      '<div class="ems-ende versteckt"><h2></h2><p></p><button class="aktiv" data-ems="weiter">Weiter</button></div>';
    document.body.appendChild(box);
    cv = box.querySelector('canvas:not(.ems-3d)'); ctx = cv.getContext('2d');
    // In der 3D-Ansicht fährt man auch hier in 3D; sonst (oder ohne WebGL) bleibt es bei der Draufsicht
    var cv3 = box.querySelector('.ems-3d');
    drei = !!(WT.Emsfahrt3D && WT.Render && WT.Render.modus() === '3d' && WT.Emsfahrt3D.starten(cv3, w));
    if (!drei) cv3.remove();
    groesse();
    root.addEventListener('resize', groesse);
    root.addEventListener('keydown', tasteRunter, true);
    root.addEventListener('keyup', tasteHoch, true);
    box.addEventListener('pointerdown', zeigerRunter);
    box.addEventListener('pointerup', zeigerHoch);
    box.addEventListener('pointercancel', zeigerHoch);
    box.addEventListener('pointerleave', zeigerHoch);
    zuletzt = 0;
    bild = root.requestAnimationFrame(takt);
  }

  function schliessen() {
    root.removeEventListener('resize', groesse);
    root.removeEventListener('keydown', tasteRunter, true);
    root.removeEventListener('keyup', tasteHoch, true);
    root.cancelAnimationFrame(bild);
    if (drei) WT.Emsfahrt3D.schliessen();
    drei = false;
    if (box) box.remove();
    box = null;
  }

  function groesse() {
    dpr = Math.min(root.devicePixelRatio || 1, 2);
    W = box.clientWidth; H = box.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }

  function tasteRunter(e) {
    var k = e.key;
    if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D', ' ', 'Escape'].indexOf(k) < 0 && e.code !== 'Space') return;
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Space' || k === 'Escape') { if (phase === 'fahrt') pausiert = !pausiert; return; }
    tasten[k.toLowerCase()] = true;
  }
  function tasteHoch(e) { tasten[e.key.toLowerCase()] = false; }
  function zeigerRunter(e) {
    var b = e.target.closest('[data-ems]');
    if (b) {
      var art = b.dataset.ems;
      if (art === 'links') finger = -1;
      else if (art === 'rechts') finger = 1;
      else if (art === 'lotse' && phase !== 'ende') beenden({ lotse: true });
      else if (art === 'weiter') schliessen();
      return;
    }
    if (e.target === cv) finger = e.clientX < box.getBoundingClientRect().left + W / 2 ? -1 : 1;
  }
  function zeigerHoch() { finger = 0; }

  function beenden(ergebnis) {
    if (phase === 'ende') return;
    phase = 'ende';
    var text = fertigMeldung ? fertigMeldung(ergebnis) : '';
    ergebnisText = text || '';
    if (!ergebnis.lotse) klang(ergebnis.beruehrungen ? 'schlecht' : 'jubel');
    var ende = box.querySelector('.ems-ende');
    ende.querySelector('h2').textContent = ergebnis.lotse ? 'Die Lotsen übernehmen' : ergebnis.beruehrungen ? 'Am Sperrwerk, mit Schrammen' : 'Saubere Fahrt bis zum Sperrwerk!';
    ende.querySelector('p').textContent = ergebnisText;
    ende.classList.remove('versteckt');
    box.querySelector('.ems-knoepfe').classList.add('versteckt');
  }

  function takt(jetzt) {
    var dt = zuletzt ? Math.min(0.05, (jetzt - zuletzt) / 1000) : 0;
    zuletzt = jetzt;
    if (!box) return;
    if (root.document.hidden && phase === 'fahrt') pausiert = true;
    steuer = finger || ((tasten.arrowleft || tasten.a) ? -1 : 0) + ((tasten.arrowright || tasten.d) ? 1 : 0);
    if (phase === 'start' && !pausiert) {
      var vorher = Math.ceil(startUhr);
      startUhr -= dt;
      if (Math.ceil(startUhr) !== vorher && startUhr > 0.2) klang('klick');
      if (startUhr <= 0) { phase = 'fahrt'; klang('horn'); }
    } else if (phase === 'fahrt' && !pausiert) {
      // in kleinen Schritten rechnen, damit die Physik nicht vom Bildtakt abhängt
      for (var n = Math.ceil(dt / (1 / 120)), i = 0; i < n; i++) {
        if (schritt(w, z, dt / n, steuer)) { klang('schrammen'); wackeln = 0.5; schriften.push({ t: 1.6, text: 'Grundberührung!' }); }
      }
      if (!gegruesst && z.y > w.bruecke - 260) { gegruesst = true; klang('horn'); }   // Gruß an die Leute auf der Brücke
      if (z.fertig) beenden({ beruehrungen: z.beruehrungen });
    }
    if (phase === 'ende' && z.y < w.ende + 400) z.y += TEMPO * dt * 0.5;   // nach dem Ziel noch ein Stück weiterfahren
    wackeln = Math.max(0, wackeln - dt);
    schriften.forEach(function (s) { s.t -= dt; });
    schriften = schriften.filter(function (s) { return s.t > 0; });
    zeichnen(dt);
    bild = root.requestAnimationFrame(takt);
  }

  /* ---------- Zeichnen --------------------------------------------------- */
  var ppm = 1, kameraX = 0;
  function sx(x) { return W / 2 + (x - kameraX) * ppm; }
  function sy(y) { return H * 0.7 - (y - z.y) * ppm; }

  function ufer(seite, abstand, y0, y1) {   // Punkte einer Kante: mitte ± (breite/2 + abstand)
    var pts = [];
    for (var y = y0; y <= y1; y += 8) pts.push([sx(w.mitte(y) + seite * (w.breite(y) / 2 + abstand)), sy(y)]);
    return pts;
  }
  function band(innen, aussen, y0, y1, farbe) {   // Fläche zwischen zwei Abständen, auf beiden Seiten
    [-1, 1].forEach(function (s) {
      var a = ufer(s, innen, y0, y1), b = ufer(s, aussen, y0, y1).reverse();
      ctx.beginPath(); a.concat(b).forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.closePath(); ctx.fillStyle = farbe; ctx.fill();
    });
  }
  function flaecheZwischen(links, rechts, y0, y1, farbe) {
    var a = ufer(-1, links, y0, y1), b = ufer(1, rechts, y0, y1).reverse();
    ctx.beginPath(); a.concat(b).forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
    ctx.closePath(); ctx.fillStyle = farbe; ctx.fill();
  }
  function text(t, x, y, groesse, farbe, ausrichtung) {
    ctx.font = '700 ' + groesse + 'px "Segoe UI", sans-serif';
    ctx.textAlign = ausrichtung || 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,15,20,0.75)'; ctx.strokeText(t, x, y);
    ctx.fillStyle = farbe || '#fff'; ctx.fillText(t, x, y);
  }

  function zeichnen(dt) {
    var wind = windJetzt(w, z.t);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (drei) {   // Landschaft und Schiff kommen aus emsfahrt-3d.js, hier nur Anzeigen darüber
      ctx.clearRect(0, 0, W, H);
      schilder = WT.Emsfahrt3D.zeichnen(w, z, { phase: phase, start: startUhr, wackeln: wackeln, dt: dt, wind: wind });
      schilder.forEach(function (s) { text(s.text, s.x, s.y, 14, '#fff'); });
      if (z.kontakt > 0) {   // roter Rand bei Grundberührung
        var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
        g.addColorStop(0, 'rgba(255,60,40,0)'); g.addColorStop(1, 'rgba(255,60,40,' + (z.kontakt * 1.2).toFixed(2) + ')');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
    } else landschaft(dt, wind);
    wetterUndHud(wind);
    schriften.forEach(function (s) { text(s.text, W / 2, H * 0.45 - (1.6 - s.t) * 30, 26, '#ff8a7a'); });
    if (phase === 'start') text(startUhr > 0.6 ? String(Math.ceil(startUhr - 0.2)) : 'Leinen los!', W / 2, H * 0.42, 56, '#ffd36b');
    if (pausiert) text('Pause – Leertaste zum Weiterfahren', W / 2, H * 0.42, 24, '#ffd36b');
  }

  // Draufsicht (ohne 3D): Land, Fluss, Bauwerke, Schiff
  function landschaft(dt, wind) {
    var v = w.werte;
    ppm = Math.min(W / 430, H / 420);
    kameraX += ((z.x * 0.55 + w.mitte(z.y + 120) * 0.45) - kameraX) * Math.min(1, dt * 3 || 1);
    if (wackeln > 0) ctx.translate((Math.random() - 0.5) * 8 * wackeln, (Math.random() - 0.5) * 8 * wackeln);
    var y0 = z.y - (H * 0.3) / ppm - 40, y1 = z.y + (H * 0.7) / ppm + 40;

    // Land, Felder, Deich
    ctx.fillStyle = v.wetter === 'schnee' ? '#dfe6ea' : '#7da552'; ctx.fillRect(-20, -20, W + 40, H + 40);
    felder.forEach(function (f) {
      if (f.y + f.lang < y0 || f.y > y1) return;
      var m = w.mitte(f.y), x0 = m + f.seite * (w.breite(f.y) / 2 + FLACH + 45);
      ctx.fillStyle = v.wetter === 'schnee' ? '#eef2f4' : f.f;
      var a = sx(x0), b = sx(x0 + f.seite * 260);
      ctx.fillRect(Math.min(a, b), sy(f.y + f.lang), Math.abs(b - a), f.lang * ppm - 3);
    });
    band(FLACH + 6, FLACH + 30, y0, y1, v.wetter === 'schnee' ? '#c9d3d8' : '#93bf63');   // Deich
    flaecheZwischen(FLACH + 6, FLACH + 6, y0, y1, '#6f9fb8');                          // flaches Wasser
    band(0, 18, y0, y1, 'rgba(194,178,128,0.35)');                                       // Sandkante
    flaecheZwischen(0, 0, y0, y1, '#2f6f96');                                            // Fahrrinne
    // Wellen ziehen mit dem Wind
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.2;
    for (var i = 0; i < 40; i++) {
      var wy = Math.floor(y0 / 40) * 40 + i * 40, wx = w.mitte(wy) + ((i * 53 + z.t * 12 * wind) % 160) - 80;
      ctx.beginPath(); ctx.moveTo(sx(wx), sy(wy)); ctx.lineTo(sx(wx + 10 + Math.abs(wind) * 14), sy(wy)); ctx.stroke();
    }

    zeichneSchleuse(y0); zeichneBruecke(y0, y1); zeichneSperrwerk(y0, y1);
    // Tonnen an der Rinne: auf dem Weg zur See grün links, rot rechts
    for (var by = Math.ceil(y0 / 220) * 220; by < y1; by += 220) {
      if (by < SCHLEUSE + 100 || by > w.ende - 100 || Math.abs(by - w.bruecke) < 80) continue;
      [[-1, '#2e9b4f'], [1, '#d23a2f']].forEach(function (t) {
        var x = sx(w.mitte(by) + t[0] * (w.breite(by) / 2 + 5)), y = sy(by);
        ctx.fillStyle = t[1]; ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, 3.5 * ppm), 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
      });
    }
    // Zuschauer auf dem Deich winken
    zuschauer.forEach(function (p) {
      if (p.y < y0 || p.y > y1) return;
      var x = sx(w.mitte(p.y) + p.seite * (w.breite(p.y) / 2 + FLACH + 12 + p.ab)), y = sy(p.y) + Math.sin(z.t * 6 + p.p) * 1.2;
      ctx.fillStyle = p.f; ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    });

    // Kielwasser
    if (phase === 'fahrt' || phase === 'ende') spur.push({ x: z.x, y: z.y - v.laenge / 2, a: 1 });
    spur.forEach(function (s) { s.a -= dt * 0.35; });
    spur = spur.filter(function (s) { return s.a > 0; }).slice(-260);
    ctx.fillStyle = '#ffffff';
    spur.forEach(function (s, i) {
      if (i % 3) return;
      var breit = (1 - s.a) * 30 + v.breite / 2;
      ctx.globalAlpha = s.a * 0.35;
      ctx.fillRect(sx(s.x - breit), sy(s.y), 2, 2); ctx.fillRect(sx(s.x + breit), sy(s.y), 2, 2);
    });
    ctx.globalAlpha = 1;

    zeichneSchiff();
  }

  function zeichneSchleuse(y0) {
    if (y0 > SCHLEUSE + 40) return;
    var b = w.werte.engstellen.schleuse / 2;
    ctx.fillStyle = '#9aa3ab';
    [-1, 1].forEach(function (s) {
      var a = sx(s * (b + 2)), c = sx(s * (b + 22));
      ctx.fillRect(Math.min(a, c), sy(SCHLEUSE), Math.abs(c - a), SCHLEUSE * ppm + 200);
      // offene Tore als Striche an der Wand
      ctx.strokeStyle = '#4b5560'; ctx.lineWidth = 3;
      [20, SCHLEUSE - 10].forEach(function (ty) { ctx.beginPath(); ctx.moveTo(sx(s * b), sy(ty)); ctx.lineTo(sx(s * (b - 4)), sy(ty + 28)); ctx.stroke(); });
    });
    ctx.fillStyle = '#6d7680'; ctx.fillRect(sx(-b - 120), sy(-30), (2 * b + 240) * ppm, 140 * ppm);   // Werfthallen hinter der Schleuse
    text('Dockschleuse Papenburg', sx(-b - 26), sy(SCHLEUSE * 0.5), 13, '#fff', 'right');
  }
  function zeichneBruecke(y0, y1) {
    var yb = w.bruecke;
    if (yb < y0 - 40 || yb > y1 + 40) return;
    var m = w.mitte(yb), b = w.werte.engstellen.bruecke / 2, aussen = w.breite(yb) / 2 + FLACH + 60;
    ctx.fillStyle = '#5f6973';
    [-1, 1].forEach(function (s) {
      var a = sx(m + s * (b + 3)), c = sx(m + s * aussen);
      ctx.fillRect(Math.min(a, c), sy(yb + 6), Math.abs(c - a), 12 * ppm);
      ctx.fillStyle = '#c23b2e'; ctx.fillRect(sx(m + s * (b + 3)) - (s > 0 ? 0 : 6), sy(yb + 9), 6, 18 * ppm);   // Pfeiler mit Warnfarbe
      ctx.fillStyle = '#5f6973';
    });
    // Das bewegliche Brückenteil steht offen neben der Durchfahrt
    ctx.fillStyle = 'rgba(95,105,115,0.85)'; ctx.fillRect(sx(m + b + 8), sy(yb + 40), 14 * ppm, 34 * ppm);
    text('Friesenbrücke (Weener)', sx(m - b - 10), sy(yb + 30), 13, '#fff', 'right');
  }
  function zeichneSperrwerk(y0, y1) {
    var ye = w.ende;
    if (ye < y0 - 60 || ye > y1 + 60) return;
    var m = w.mitte(ye), b = w.werte.engstellen.sperrwerk / 2, aussen = w.breite(ye) / 2 + FLACH + 80;
    ctx.fillStyle = '#a9b0b6';
    [-1, 1].forEach(function (s) {
      var a = sx(m + s * (b + 2)), c = sx(m + s * aussen);
      ctx.fillRect(Math.min(a, c), sy(ye + 14), Math.abs(c - a), 28 * ppm);
      for (var k = 1; k < 4; k++) { ctx.fillStyle = '#7d868e'; ctx.fillRect(sx(m + s * (b + 2 + k * 18)) - 2, sy(ye + 16), 4, 32 * ppm); }
      ctx.fillStyle = '#a9b0b6';
    });
    text('Emssperrwerk Gandersum', sx(m - b - 10), sy(ye + 50), 13, '#fff', 'right');
  }

  function zeichneSchiff() {
    var v = w.werte, F = WT.Render && WT.Render.intern ? WT.Render.intern.form(v.typ).farben : { rumpf: '#2d5a3d', aufbau: '#f0ede4', schornstein: '#d9a42b' };
    var gier = Math.atan2(z.vx, TEMPO), L = v.laenge * ppm, B = v.breite * ppm;
    ctx.save();
    ctx.translate(sx(z.x), sy(z.y)); ctx.rotate(gier);
    // Schlepper vorn und hinten mit Leinen
    [-(L / 2 + 34 * ppm), L / 2 + 30 * ppm].forEach(function (ty) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, ty < 0 ? -L / 2 : L / 2); ctx.lineTo(0, ty); ctx.stroke();
      ctx.fillStyle = '#c8402e'; ctx.beginPath(); ctx.ellipse(0, ty, 5 * ppm + 2, 11 * ppm + 3, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#f4f4f0'; ctx.fillRect(-2.5 * ppm - 1, ty - 3 * ppm, 5 * ppm + 2, 5 * ppm);
    });
    if (z.kontakt > 0) { ctx.shadowColor = '#ff5a4a'; ctx.shadowBlur = 18; }
    // Rumpf: spitzer Bug oben
    ctx.fillStyle = F.rumpf;
    ctx.beginPath();
    ctx.moveTo(0, -L / 2); ctx.quadraticCurveTo(B / 2, -L / 2 + B * 0.9, B / 2, -L / 2 + B * 1.6);
    ctx.lineTo(B / 2, L / 2 - B * 0.3); ctx.quadraticCurveTo(B / 2, L / 2, B * 0.3, L / 2);
    ctx.lineTo(-B * 0.3, L / 2); ctx.quadraticCurveTo(-B / 2, L / 2, -B / 2, L / 2 - B * 0.3);
    ctx.lineTo(-B / 2, -L / 2 + B * 1.6); ctx.quadraticCurveTo(-B / 2, -L / 2 + B * 0.9, 0, -L / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Deck, Aufbau, Schornstein
    ctx.fillStyle = '#8d8a80'; ctx.fillRect(-B * 0.38, -L * 0.3, B * 0.76, L * 0.7);
    ctx.fillStyle = F.aufbau; ctx.fillRect(-B * 0.42, L * 0.02, B * 0.84, L * 0.36);
    ctx.fillStyle = F.schornstein; ctx.fillRect(-B * 0.14, L * 0.18, B * 0.28, B * 0.4);
    ctx.restore();
  }

  function wetterUndHud(wind) {
    var v = w.werte;
    if (v.wetter === 'nebel' && !drei) {   // Nebel verdeckt (in 3D macht das der Nebel der Szene), was weiter vorn kommt
      var g = ctx.createLinearGradient(0, 0, 0, H * 0.75);
      g.addColorStop(0, 'rgba(205,212,218,0.97)'); g.addColorStop(0.55, 'rgba(205,212,218,0.75)'); g.addColorStop(1, 'rgba(205,212,218,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (v.wetter === 'regen' || v.wetter === 'sturm' || v.wetter === 'schnee') {
      ctx.strokeStyle = v.wetter === 'schnee' ? 'rgba(255,255,255,0.8)' : 'rgba(200,215,230,0.45)'; ctx.lineWidth = v.wetter === 'schnee' ? 2 : 1;
      for (var i = 0; i < (v.wetter === 'sturm' ? 140 : 80); i++) {
        var x = (i * 97 + z.t * (60 + wind * 120)) % W, y = (i * 53 + z.t * (v.wetter === 'schnee' ? 60 : 420)) % H;
        x = (x + W) % W;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + wind * 6, y + (v.wetter === 'schnee' ? 2 : 10)); ctx.stroke();
      }
    }
    // Fortschritt: Papenburg – Weener – Gandersum
    var x0 = 20, x1 = W - 20, yl = 22, anteil = Math.min(1, z.y / w.ende);
    ctx.fillStyle = 'rgba(10,15,20,0.75)'; ctx.fillRect(0, 0, W, 44);
    ctx.strokeStyle = '#5b6b7a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, yl); ctx.lineTo(x1, yl); ctx.stroke();
    ctx.strokeStyle = '#f2b927'; ctx.beginPath(); ctx.moveTo(x0, yl); ctx.lineTo(x0 + (x1 - x0) * anteil, yl); ctx.stroke();
    [[0, 'Papenburg'], [w.bruecke / w.ende, 'Weener'], [1, 'Gandersum']].forEach(function (m, i) {
      var x = x0 + (x1 - x0) * m[0];
      ctx.fillStyle = '#e6ebef'; ctx.beginPath(); ctx.arc(x, yl, 4, 0, 7); ctx.fill();
      ctx.font = '11px "Segoe UI", sans-serif'; ctx.textAlign = i === 0 ? 'left' : i === 2 ? 'right' : 'center'; ctx.fillText(m[1], i === 0 ? x - 4 : i === 2 ? x + 4 : x, yl + 16);
    });
    ctx.fillStyle = '#f2b927'; ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * anteil, yl, 6, 0, 7); ctx.fill();
    // Berührungen und Wind
    ctx.fillStyle = 'rgba(10,15,20,0.75)'; ctx.fillRect(8, 52, 170, 46);
    ctx.font = '700 13px "Segoe UI", sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = z.beruehrungen ? '#ff8a7a' : '#9fe3b0';
    ctx.fillText('Grundberührungen: ' + z.beruehrungen, 16, 70);
    ctx.fillStyle = '#e6ebef';
    var staerke = Math.abs(wind);
    ctx.fillText('Wind ' + (wind < 0 ? '←' : '→') + ' ' + (staerke < 0.25 ? 'schwach' : staerke < 0.6 ? 'mittel' : 'stark'), 16, 90);
    ctx.font = '12px "Segoe UI", sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(230,235,239,0.85)';
    ctx.fillText('„' + v.name + '“', W - 12, 66);
    if (W > 640) ctx.fillText('← → oder A/D lenken · Leertaste Pause', W - 12, 84);
  }

  WT.Emsfahrt = { starten: starten, offen: offen, welt: welt, schritt: schritt, neuerZustand: neuerZustand, simuliere: simuliere, autopilot: autopilot,
    zufallVon: zufallVon, TEMPO: TEMPO, FLACH: FLACH, SCHLEUSE: SCHLEUSE };
})(typeof window !== 'undefined' ? window : globalThis);
