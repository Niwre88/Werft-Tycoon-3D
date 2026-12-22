/* ==========================================================================
   Werft-Tycoon – Klangwelt: Dauergeräusche der Umgebung (Wasser, Wind, Regen,
   Werkhalle, Sonnendeck, Vögel, Grillen, Schiffsmotor, Kran).
   Jedes Geräusch ist eine Schleife, die beim ersten Gebrauch einmal nebenher
   ausgerechnet wird (keine Audiodateien). Wie laut, wie nah und von welcher
   Seite, melden render-3d-leben.js, emsfahrt.js und kran.js über melden().
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var RATE = 32000, PEGEL = 0.06, NAHT = 1;   // Naht: so viele Sekunden werden Ende und Anfang ineinander geblendet

  var ac = null, bus = null, laut = 0, laeuft = {}, puffer = {}, letzte = 0, wache = null;

  function wieder(anzahl, tun) { for (var i = 0; i < anzahl; i++) tun(i); }

  /* ---------- Die Geräusche: [Länge in Sekunden, Bauplan] ----------------- */
  // B = Bausteine aus sound.js: ton(f, start, dauer, laut, welle, fEnde) klingt aus, dauernd(...) bleibt gleich laut, geraeusch(start, dauer, laut, filter, f, anschwellen), silbe(...)
  var PLAN = {
    // Plätschern an der Kaimauer: ruhiges Rauschen, dazu einzelne kleine Wellen
    wasser: [11, function (B) {
      B.dauernd({ art: 'lowpass', f: 380 }, 0, 12, 0.05);
      wieder(16, function (i) { var t = i * 0.72 + B.wuerfel(0, 0.4); B.geraeusch(t, B.wuerfel(0.6, 1.3), B.wuerfel(0.05, 0.13), 'bandpass', B.wuerfel(500, 1100), 0.25); });
      wieder(26, function () { B.ton(B.wuerfel(420, 900), B.wuerfel(0, 11.5), 0.07, B.wuerfel(0.006, 0.02), 'sine', B.wuerfel(900, 1500)); });   // Gluckern
    }],
    wind: [13, function (B) {
      B.dauernd({ art: 'lowpass', f: 320 }, 0, 14, 0.08);
      wieder(6, function (i) { B.geraeusch(i * 2.2 + B.wuerfel(0, 0.8), B.wuerfel(2.5, 4), B.wuerfel(0.05, 0.12), 'bandpass', B.wuerfel(350, 750), 1.3); });
    }],
    regen: [7, function (B) {
      B.dauernd({ art: 'bandpass', f: 2600 }, 0, 8, 0.07); B.dauernd({ art: 'lowpass', f: 700 }, 0, 8, 0.07);
      wieder(150, function () { B.geraeusch(B.wuerfel(0, 7.9), 0.02, B.wuerfel(0.02, 0.09), 'bandpass', B.wuerfel(1800, 5200)); });
    }],
    // Werkhalle: Brummen der Maschinen, Hammerschläge in Gruppen, Winkelschleifer, Lüftung
    werkhalle: [15, function (B) {
      B.dauernd(50, 0, 16, 0.02, 'sawtooth'); B.dauernd(100.4, 0, 16, 0.015, 'triangle'); B.dauernd({ art: 'lowpass', f: 500 }, 0, 16, 0.03);
      [1.2, 6.4, 11.3].forEach(function (t0) {
        wieder(4 + Math.floor(B.wuerfel(0, 4)), function (i) {
          var f = B.wuerfel(620, 700), t = t0 + i * 0.36 + B.wuerfel(0, 0.03);
          [1, 1.52, 2.31, 3.4].forEach(function (k, n) { B.ton(f * k, t, 0.28 - n * 0.05, 0.07 / (n + 1)); });
          B.geraeusch(t, 0.05, 0.12, 'bandpass', 1500);
        });
      });
      [[3.6, 1.7], [9.2, 1.2]].forEach(function (s) {   // Winkelschleifer: heult hoch und setzt an
        B.ton(380, s[0], 0.4, 0.02, 'sawtooth', 640); B.dauernd(628, s[0] + 0.35, s[1], 0.01, 'sawtooth');
        B.dauernd({ art: 'bandpass', f: 3800 }, s[0] + 0.4, s[1], 0.05);
      });
    }],
    // Lichtbogen: Knistern über einem Netzbrummen, in Abschnitten wie echte Nähte
    schweissen: [8, function (B) {
      [[0.3, 2.3], [3.3, 1.4], [5.2, 2.6]].forEach(function (n) {
        B.dauernd(100, n[0], n[1], 0.02, 'sawtooth'); B.dauernd({ art: 'highpass', f: 2600 }, n[0], n[1], 0.02);
        wieder(Math.round(n[1] * 38), function () { B.geraeusch(n[0] + B.wuerfel(0, n[1]), 0.012, B.wuerfel(0.05, 0.22), 'highpass', B.wuerfel(1800, 4200)); });
      });
    }],
    // Stimmen auf dem Sonnendeck: Gemurmel vieler Leute, Lachen, Kinder, Wasserplatschen
    stimmen: [17, function (B) {
      B.dauernd({ art: 'bandpass', f: 620 }, 0, 18, 0.012);   // leises Grundgemurmel
      wieder(7, function (p) {   // sieben Leute, jeder redet in Sätzen mit Pausen
        var f = p % 2 ? B.wuerfel(185, 250) : B.wuerfel(100, 145), t = B.wuerfel(0, 2), l = B.wuerfel(0.012, 0.03);
        while (t < 17.5) {
          var n = 4 + Math.floor(B.wuerfel(0, 9));
          for (var i = 0; i < n && t < 17.8; i++) {
            var d = B.wuerfel(0.1, 0.24), h = f * (1.12 - 0.22 * i / n) * B.wuerfel(0.94, 1.08);   // Satzmelodie fällt zum Ende
            B.silbe('aeiou'.charAt(Math.floor(B.wuerfel(0, 5))), h, h * B.wuerfel(0.93, 1.05), t, d, l);
            if (B.wuerfel(0, 1) < 0.35) B.geraeusch(t + d * 0.9, 0.05, l * 0.7, 'highpass', 3500);   // Zischlaute
            t += d + B.wuerfel(0.01, 0.06);
          }
          t += B.wuerfel(0.5, 2.6);
        }
      });
      [[4, 230], [11.5, 150], [14.2, 260]].forEach(function (a) {   // Lachen: „ha ha ha“, wird tiefer und leiser
        wieder(5, function (i) { B.silbe('a', a[1] * (1.25 - i * 0.07), a[1] * (1.12 - i * 0.07), a[0] + i * 0.17, 0.11, 0.05 * (1 - i * 0.13)); });
      });
      [[2.2, 'i'], [8.1, 'a'], [12.8, 'i']].forEach(function (k) { B.silbe(k[1], 420, 560, k[0], 0.35, 0.03); B.silbe('a', 540, 430, k[0] + 0.4, 0.3, 0.025); });   // Kinder
      [3.1, 9.4, 13.6].forEach(function (t) { B.geraeusch(t, 0.7, 0.07, 'bandpass', 1500, 0.03); B.ton(230, t, 0.12, 0.04, 'sine', 90); });   // Sprung ins Becken
    }],
    // Morgens im Frühling und Sommer: Amsel (Flöten), Spatzen (Tschilpen)
    voegel: [14, function (B) {
      [0.6, 4.1, 8.0, 11.2].forEach(function (t0) {
        var t = t0;
        wieder(5, function () { var f = B.wuerfel(1700, 2700), d = B.wuerfel(0.1, 0.28); B.ton(f, t, d, 0.035, 'sine', f * B.wuerfel(0.8, 1.25)); t += d + B.wuerfel(0.02, 0.09); });
        B.ton(4200, t, 0.12, 0.012, 'sine', 5600);
      });
      wieder(24, function () { var t = B.wuerfel(0, 14.5), f = B.wuerfel(3300, 4600); B.ton(f, t, 0.06, 0.013, 'sine', f * 1.25); B.ton(f * 1.2, t + 0.06, 0.07, 0.01, 'sine', f * 0.9); });
    }],
    grillen: [6, function (B) {
      [[4300, 0.42, 0], [4650, 0.55, 0.2], [4050, 0.61, 0.33]].forEach(function (g) {
        for (var t = g[2]; t < 6.9; t += g[1]) wieder(3, function (i) { B.ton(g[0], t + i * 0.045, 0.035, 0.018, 'sine'); });
      });
    }],
    // Schiffsdiesel: langsames, tiefes Stampfen
    motor: [6, function (B) {
      for (var t = 0; t < 7; t += 0.25) { B.ton(62, t, 0.2, 0.14, 'triangle', 44); B.geraeusch(t, 0.12, 0.07, 'lowpass', 260); }
      B.dauernd(41, 0, 7, 0.05); B.dauernd({ art: 'bandpass', f: 420 }, 0, 7, 0.03);
    }],
    // Kranmotor: Elektromotor mit Getriebe, nur solange der Spieler fährt (Lautstärke folgt dem Tempo)
    kranmotor: [4, function (B) {
      B.dauernd(118, 0, 5, 0.04, 'sawtooth'); B.dauernd(236.7, 0, 5, 0.02, 'triangle'); B.dauernd(709, 0, 5, 0.008); B.dauernd({ art: 'bandpass', f: 900 }, 0, 5, 0.04);
      for (var t = 0; t < 5; t += 0.5) B.geraeusch(t, 0.04, 0.05, 'bandpass', 1900);   // Schienenstöße
    }]
  };

  /* ---------- Schleifen ausrechnen ---------------------------------------- */
  // Das überstehende Ende weich über den Anfang legen, dann hört man die Naht nicht. ausklang: nur dazuzählen (Musik)
  function schliessen(roh, dauer, ausklang, kontext) {
    var n = Math.round(dauer * roh.sampleRate), b = (kontext || ac).createBuffer(1, n, roh.sampleRate), q = roh.getChannelData(0), z = b.getChannelData(0);
    z.set(q.subarray(0, n));
    for (var i = 0, k = Math.min(n, q.length - n); i < k; i++) {
      var u = i / k;
      z[i] = ausklang ? z[i] + q[n + i] : z[i] * Math.sqrt(u) + q[n + i] * Math.sqrt(1 - u);
    }
    // Alle Schleifen auf dieselbe Lautstärke bringen (Mittel PEGEL, einzelne Spitzen höchstens 0,6)
    for (var s = 0, sp = 0, j = 0; j < n; j++) { s += z[j] * z[j]; sp = Math.max(sp, Math.abs(z[j])); }
    var v = Math.min(PEGEL / Math.sqrt(s / n), 0.6 / sp);
    for (j = 0; j < n; j++) z[j] *= v;
    return b;
  }
  function holen(name) {
    if (puffer[name]) return;
    puffer[name] = 'rechnet';
    var S = WT.Sound, fertig;
    if (name === 'deckmusik') {
      var dauer = WT.Musik.laenge('sonnendeck');
      fertig = WT.Musik.probe(['sonnendeck'], RATE, 0).then(function (b) { return schliessen(b, dauer, true); });
    } else fertig = S.rechnen(PLAN[name][0] + NAHT, RATE, function () { PLAN[name][1](S.bau); }).then(function (b) { return schliessen(b, PLAN[name][0]); });
    fertig.then(function (b) { puffer[name] = b; }, function (e) { if (root.console) console.warn('Klangwelt ' + name + ':', e); });
  }

  /* ---------- Mischpult ---------------------------------------------------- */
  function anwerfen(name) {
    var q = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
    q.buffer = puffer[name]; q.loop = true;
    f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0;
    q.connect(f); f.connect(g); g.connect(p); p.connect(bus);
    q.start(0, Math.random() * q.buffer.duration);
    return { q: q, f: f, g: g, p: p, still: 0 };
  }
  // liste: { name: { laut: 0..1, nah: 0..1 (Klangfarbe), seite: -1..1 } }. Was fehlt, blendet aus.
  function melden(liste) {
    if (!ac || laut <= 0 || ac.state !== 'running') return;
    var t = ac.currentTime;
    if (t - letzte < 0.1 && t >= letzte) return;   // zehnmal je Sekunde genügt, die Regler gleiten
    letzte = t;
    Object.keys(liste).forEach(function (n) { if (liste[n].laut > 0.004 && !laeuft[n]) { if (typeof puffer[n] === 'object') laeuft[n] = anwerfen(n); else holen(n); } });
    Object.keys(laeuft).forEach(function (n) {
      var e = laeuft[n], w = liste[n], l = w ? Math.min(1, w.laut) : 0;
      e.g.gain.setTargetAtTime(l, t, n === 'kranmotor' ? 0.08 : 0.35);
      if (w) {
        e.f.frequency.setTargetAtTime(WT.Sound.bau.dumpf(w.nah == null ? 0.5 : w.nah), t, 0.3);
        if (e.p.pan) e.p.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, w.seite || 0)), t, 0.3);
      }
      e.still = l > 0.004 ? 0 : e.still + 1;
      if (e.still > 40) { e.q.stop(); e.p.disconnect(); delete laeuft[n]; }   // vier Sekunden unhörbar: abschalten
    });
    // Spielt die Bordkapelle in der Nähe, tritt die Hintergrundmusik zurück
    if (WT.Musik && WT.Musik.ducken) WT.Musik.ducken(laeuft.deckmusik && liste.deckmusik ? Math.min(0.9, liste.deckmusik.laut * 1.6) : 0);
  }
  // Meldet niemand mehr (Fenster verdeckt, Werft wird nicht gezeichnet), wird es still
  function wachen() {
    if (!ac || !bus) return;
    var da = ac.currentTime - letzte < 0.6 && !(root.document && root.document.hidden);
    bus.gain.setTargetAtTime(da ? laut : 0, ac.currentTime, 0.25);
    if (!da && WT.Musik && WT.Musik.ducken) WT.Musik.ducken(0);
  }
  function einstellen(kontext, ausgang, lautNeu) {
    if (ac !== kontext) { ac = kontext; bus = ac.createGain(); bus.gain.value = 0; bus.connect(ausgang); laeuft = {}; }
    laut = lautNeu;
    if (laut <= 0) { Object.keys(laeuft).forEach(function (n) { laeuft[n].q.stop(); laeuft[n].p.disconnect(); }); laeuft = {}; }
    if (!wache) wache = setInterval(wachen, 300);
    wachen();
  }
  // Hörprobe eines Geräuschs als fertige Schleife (zum Testen, ohne Lautsprecher)
  function probe(name) {
    return WT.Sound.rechnen(PLAN[name][0] + NAHT, RATE, function () { PLAN[name][1](WT.Sound.bau); }).then(function (b) {
      return schliessen(b, PLAN[name][0], false, new root.OfflineAudioContext(1, 1, RATE));
    });
  }

  WT.Klangwelt = { melden: melden, einstellen: einstellen, probe: probe, namen: Object.keys(PLAN), laufende: function () { return Object.keys(laeuft); } };
})(typeof window !== 'undefined' ? window : globalThis);
