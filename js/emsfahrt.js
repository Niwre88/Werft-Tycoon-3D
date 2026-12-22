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
  var wackeln = 0, schriften = [], gegruesst = false;

  function offen() { return !!box; }
  function klang(n) { if (WT.Sound) WT.Sound.spiele(n); }

  function starten(werte, fertig) {
    if (box) return;
    w = welt(werte); z = neuerZustand(w);
    fertigMeldung = fertig; phase = 'start'; startUhr = 3.2; pausiert = false; ergebnisText = '';
    schriften = []; tasten = {}; finger = 0; steuer = 0; wackeln = 0; gegruesst = false;
    box = document.createElement('div');
    box.id = 'emsfahrt';
    box.innerHTML = '<canvas class="ems-3d"></canvas><canvas></canvas>' +
      '<div class="ems-knoepfe"><button data-ems="links" aria-label="Nach links steuern">◀</button>' +
      '<button data-ems="lotse" class="leise">Lotsen übernehmen</button>' +
      '<button data-ems="rechts" aria-label="Nach rechts steuern">▶</button></div>' +
      '<div class="ems-ende versteckt"><h2></h2><p></p><button class="aktiv" data-ems="weiter">Weiter</button></div>';
    document.body.appendChild(box);
    cv = box.querySelector('canvas:not(.ems-3d)'); ctx = cv.getContext('2d');
    // Landschaft und Schiff zeichnet emsfahrt-3d.js. Ohne WebGL übernehmen gleich die Lotsen.
    if (!(WT.Emsfahrt3D && WT.Emsfahrt3D.starten(box.querySelector('.ems-3d'), w))) {
      box.remove(); box = null;
      fertig({ lotse: true });
      return;
    }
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
    WT.Emsfahrt3D.schliessen();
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
    if (WT.Klangwelt) {   // Schiffsdiesel, Bugwelle und Wind; die Schlepper hört man beim Lenken stärker
      var bw = Math.abs(windJetzt(w, z.t)), seite = Math.max(-1, Math.min(1, z.vx / 12));
      WT.Klangwelt.melden(pausiert ? {} : { motor: { laut: 0.55 + 0.25 * Math.abs(steuer), nah: 0.7, seite: 0 }, wasser: { laut: 0.6, nah: 0.8, seite: seite * 0.4 },
        wind: { laut: 0.15 + bw * 0.7, nah: 0.6, seite: windJetzt(w, z.t) * 0.5 }, regen: { laut: w.werte.wetter === 'regen' || w.werte.wetter === 'sturm' ? 0.5 : 0, nah: 0.7 } });
    }
    bild = root.requestAnimationFrame(takt);
  }

  /* ---------- Zeichnen: Anzeigen über dem 3D-Bild ------------------------ */
  function text(t, x, y, groesse, farbe, ausrichtung) {
    ctx.font = '700 ' + groesse + 'px "Segoe UI", sans-serif';
    ctx.textAlign = ausrichtung || 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,15,20,0.75)'; ctx.strokeText(t, x, y);
    ctx.fillStyle = farbe || '#fff'; ctx.fillText(t, x, y);
  }

  function zeichnen(dt) {
    var wind = windJetzt(w, z.t);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var schilder = WT.Emsfahrt3D.zeichnen(w, z, { phase: phase, start: startUhr, wackeln: wackeln, dt: dt, wind: wind });
    schilder.forEach(function (s) { text(s.text, s.x, s.y, 14, '#fff'); });
    if (z.kontakt > 0) {   // roter Rand bei Grundberührung
      var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(255,60,40,0)'); g.addColorStop(1, 'rgba(255,60,40,' + (z.kontakt * 1.2).toFixed(2) + ')');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    wetterUndHud(wind);
    schriften.forEach(function (s) { text(s.text, W / 2, H * 0.45 - (1.6 - s.t) * 30, 26, '#ff8a7a'); });
    if (phase === 'start') text(startUhr > 0.6 ? String(Math.ceil(startUhr - 0.2)) : 'Leinen los!', W / 2, H * 0.42, 56, '#ffd36b');
    if (pausiert) text('Pause – Leertaste zum Weiterfahren', W / 2, H * 0.42, 24, '#ffd36b');
  }

  function wetterUndHud(wind) {
    var v = w.werte;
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
