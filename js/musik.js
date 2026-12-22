/* ==========================================================================
   Werft-Tycoon – Hintergrundmusik. Eigene Stücke, im Browser erzeugt (Web Audio),
   keine Musikdateien. Stimmung nach Spielstand: tagsüber Walzer und Arbeitslied,
   nachts ruhige Flächen, in der Krise Moll. Gewechselt wird nur am Stückende.
   Noten: Name + Oktave, z. B. 'C5', 'Bb4', 'F#5'; ':2' = zwei Schläge, '-' = Pause.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  /* ---------- Die Stücke ------------------------------------------------- */
  var STUECKE = {
    // „Fehnwalzer“: F-Dur, 3/4, um-pa-pa
    walzer: { bpm: 100, schlaege: 3, begleitung: 'walzer', form: ['A', 'A2', 'B', 'A2'], teile: {
      A:  { akkorde: 'F C Dm Bb F Gm C F', melodie: ['C5 A4 C5', 'E5:2 D5', 'F5 E5 D5', 'D5:2 Bb4', 'A4 C5 F5', 'G5 F5 D5', 'E5 G5 E5', 'F5:3'] },
      A2: { akkorde: 'F C Dm Bb F Gm C F', melodie: ['C5 A4 C5', 'E5:2 D5', 'F5 E5 D5', 'D5:2 Bb4', 'A4 C5 F5', 'G5 F5 D5', 'E5 G5 E5', 'F5:2 C5'] },
      B:  { akkorde: 'Bb F Gm C Dm Bb C F', melodie: ['D5 F5 D5', 'C5:2 A4', 'Bb4 D5 G5', 'E5:2 C5', 'D5 F5 A5', 'G5 F5 D5', 'C5 E5 G5', 'F5:3'] }
    } },
    // „Arbeitslied“: G-Dur, 4/4, flott wie ein Seemannslied
    arbeit: { bpm: 112, schlaege: 4, begleitung: 'marsch', form: ['A', 'B', 'A', 'B2'], teile: {
      A:  { akkorde: 'G C G D G C D G', melodie: ['D5 B4 G4 B4', 'C5 E5 G5:2', 'D5 B4 D5 G5', 'F#5:2 A5 F#5', 'G5 F#5 E5 D5', 'E5:2 C5 E5', 'D5 C5 B4 A4', 'G4:4'] },
      B:  { akkorde: 'Em C G D Em C D G', melodie: ['E5 G5 B5 G5', 'A5:2 G5 E5', 'D5:2 B4 D5', 'A4 D5 F#5:2', 'G5 F#5 E5 B4', 'C5 E5 G5:2', 'F#5 E5 D5 A4', 'G5:2 D5 B4'] },
      B2: { akkorde: 'Em C G D Em C D G', melodie: ['E5 G5 B5 G5', 'A5:2 G5 E5', 'D5:2 B4 D5', 'A4 D5 F#5:2', 'G5 F#5 E5 B4', 'C5 E5 G5:2', 'F#5 E5 D5 A4', 'G5:4'] }
    } },
    // „Feierabend“: C-Dur, 3/4, ruhig, für die goldene Stunde
    abend: { bpm: 84, schlaege: 3, begleitung: 'walzer', form: ['A', 'B', 'A'], teile: {
      A: { akkorde: 'C Am F G Em Am Dm G', melodie: ['E5:2 G5', 'C5:3', 'A4 C5 F5', 'D5:3', 'G5:2 E5', 'C5:2 A4', 'F5 E5 D5', 'G4:3'] },
      B: { akkorde: 'F G Em Am F C G C', melodie: ['A5:2 F5', 'G5:2 D5', 'E5:2 G5', 'C5:3', 'A4 C5 F5', 'E5:2 C5', 'D5 F5 B4', 'C5:3'] }
    } },
    // „Sonnendeck“: G-Dur, lockerer Bossa der Bordkapelle. Klingt nur vom Schiff her (js/klangwelt.js), nicht als Hintergrundmusik
    sonnendeck: { bpm: 126, schlaege: 4, begleitung: 'bossa', form: ['A', 'B', 'A'], teile: {
      A: { akkorde: 'G Em Am D G Em C D', melodie: ['B4:2 D5 G5', 'E5:3 -', 'C5:2 E5 A5', 'F#5:3 -', 'G5 F#5 E5 D5', 'B4:2 G4 B4', 'C5 D5 E5 G5', 'A5:3 -'] },
      B: { akkorde: 'C D Bm Em Am D G G', melodie: ['E5:2 G5 E5', 'F#5:2 A5:2', 'D5:2 F#5 B5', 'G5:3 -', 'A5 G5 E5 C5', 'D5:2 F#5 A5', 'G5:4', '-:4'] }
    } },
    // „Nachtwache“: d-Moll, langsam, Flächen und Harfe, ohne feste Melodie
    nacht: { bpm: 56, schlaege: 4, begleitung: 'flaeche', form: ['A', 'A'], teile: {
      A: { akkorde: 'Dm Bb F C Dm Bb Gm A', melodie: [] }
    } },
    // „Schwere See“: d-Moll, gedämpft, für die Krise
    krise: { bpm: 76, schlaege: 4, begleitung: 'puls', form: ['A', 'A2'], teile: {
      A:  { akkorde: 'Dm Bb Gm A Dm Bb Gm A', melodie: ['D5:2 C5 A4', 'Bb4:3 A4', 'G4:2 Bb4 D5', 'C#5:4', 'F5:2 E5 D5', 'D5:2 F5 D5', 'Bb4 A4 G4:2', 'A4:4'] },
      A2: { akkorde: 'Dm Bb Gm A Dm Bb Gm Dm', melodie: ['D5:2 C5 A4', 'Bb4:3 A4', 'G4:2 Bb4 D5', 'C#5:4', 'F5:2 E5 D5', 'D5:2 F5 D5', 'Bb4 A4 G4 E4', 'D4:4'] }
    } }
  };

  /* ---------- Notenschrift lesen ----------------------------------------- */
  var STUFE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function midi(name) {   // 'Bb4' -> 70
    var m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) throw new Error('Note unbekannt: ' + name);
    return 12 * (Number(m[3]) + 1) + STUFE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  }
  function akkord(name) {   // 'Dm' -> Grundton (Oktave 3) und Dreiklang
    var m = /^([A-G][#b]?)(m?)$/.exec(name), g = midi(m[1] + '3');
    return { grund: g, toene: [g, g + (m[2] ? 3 : 4), g + 7] };
  }
  function takt(text) {   // 'E5:2 D5' -> [[76, 0, 2], [74, 2, 1]]  (Ton, Start, Länge in Schlägen)
    var t = 0;
    return text.split(' ').filter(Boolean).map(function (n) {
      var teil = n.split(':'), lang = Number(teil[1] || 1), ton = teil[0] === '-' ? null : midi(teil[0]);
      var ein = [ton, t, lang]; t += lang; return ein;
    });
  }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------- Instrumente ------------------------------------------------ */
  var ac = null, bus = null, akkBus = null, wege = {}, rauschen = null;

  function weg(pan) {   // Ausgang mit Stereo-Position, damit die Instrumente nebeneinander klingen
    if (wege[pan]) return wege[pan];
    var p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
    if (p.pan) p.pan.value = pan;
    p.connect(bus);
    return (wege[pan] = p);
  }
  function huelle(g, t, v, an, d, aus) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + an);
    g.gain.setValueAtTime(v, t + Math.max(an, d - aus));
    g.gain.linearRampToValueAtTime(0.0001, t + d + aus);
  }
  // Akkordeon: zwei leicht verstimmte Sägezähne, gefiltert; das Zittern kommt vom gemeinsamen akkBus
  function akkordeon(m, t, d, v, hell, pan) {
    var g = ac.createGain(), lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = hell; lp.Q.value = 0.8;
    [-8, 8].forEach(function (cent) {
      var o = ac.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = cent;
      o.connect(lp); o.start(t); o.stop(t + d + 0.3);
    });
    huelle(g, t, v, 0.05, d, 0.12);
    lp.connect(g); g.connect(akkBus[pan]);
  }
  // Gezupft (Harfe/Gitarre): weicher Anschlag, klingt von selbst aus
  function zupf(m, t, v, dauer, pan) {
    var g = ac.createGain();
    [[1, 'triangle', 1], [2, 'sine', 0.35], [3, 'sine', 0.12]].forEach(function (o) {
      var osz = ac.createOscillator(), og = ac.createGain();
      osz.type = o[1]; osz.frequency.value = hz(m) * o[0]; og.gain.value = o[2];
      osz.connect(og); og.connect(g); osz.start(t); osz.stop(t + dauer + 0.1);
    });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
    g.connect(weg(pan));
  }
  function bass(m, t, d, v) {
    var g = ac.createGain(), o = ac.createOscillator(), s = ac.createOscillator(), sg = ac.createGain();
    o.type = 'triangle'; o.frequency.value = hz(m);
    s.type = 'sine'; s.frequency.value = hz(m); sg.gain.value = 0.8;
    o.connect(g); s.connect(sg); sg.connect(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    g.connect(weg(0));
    o.start(t); s.start(t); o.stop(t + d + 0.05); s.stop(t + d + 0.05);
  }
  // Fläche: sanft an- und abschwellender Akkord
  function flaeche(toene, t, d, v) {
    var g = ac.createGain(), lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1100;
    toene.forEach(function (m, i) {
      var o = ac.createOscillator();
      o.type = i ? 'sine' : 'triangle'; o.frequency.value = hz(m); o.detune.value = (i - 1) * 4;
      o.connect(lp); o.start(t); o.stop(t + d + 1.6);
    });
    huelle(g, t, v, 1.2, d, 1.4);
    lp.connect(g); g.connect(weg(0));
  }
  function rassel(t, v) {
    if (!rauschen || rauschen.sampleRate !== ac.sampleRate) {
      rauschen = ac.createBuffer(1, Math.round(ac.sampleRate * 0.2), ac.sampleRate);
      for (var d = rauschen.getChannelData(0), i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var q = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    q.buffer = rauschen; f.type = 'highpass'; f.frequency.value = 6000;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    q.connect(f); f.connect(g); g.connect(weg(0.2)); q.start(t); q.stop(t + 0.1);
  }
  function glocke(m, t, v) {
    [[1, 1], [2.76, 0.3], [5.4, 0.12]].forEach(function (p) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = hz(m) * p[0];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v * p[1], t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5 / p[0]);
      o.connect(g); g.connect(weg(0.3)); o.start(t); o.stop(t + 3.6);
    });
  }

  /* ---------- Einen Takt spielen ----------------------------------------- */
  function locker() { return (Math.random() - 0.5) * 0.016; }   // winzige Ungenauigkeit klingt menschlicher
  function taktSpielen(st, tk, t, variante) {
    var s = 60 / st.bpm, a = tk.akkord, oben = a.toene.map(function (m) { return m + 12; });
    if (st.begleitung === 'walzer') {
      bass(a.grund - 12, t, s * 0.9, 0.3);
      [1, 2].forEach(function (b) { oben.forEach(function (m) { akkordeon(m, t + b * s + locker(), s * 0.45, 0.026, 1400, -0.25); }); });
    } else if (st.begleitung === 'marsch') {
      bass(a.grund - 12, t, s * 0.9, 0.3); bass(a.grund - 5, t + 2 * s, s * 0.9, 0.24);
      [1, 3].forEach(function (b) { oben.forEach(function (m) { akkordeon(m, t + b * s + locker(), s * 0.4, 0.026, 1500, -0.25); }); });
    } else if (st.begleitung === 'flaeche') {
      flaeche(a.toene.map(function (m) { return m + 12; }), t, s * st.schlaege, 0.05);
      bass(a.grund - 12, t, s * 3, 0.16);
      [0, 1, 2, 1].forEach(function (k, b) {   // Harfe: Akkord nach oben und zurück, mal mit Oktave
        if (Math.random() < 0.75) zupf(oben[k] + (Math.random() < 0.2 ? 12 : 0), t + b * s + locker(), 0.07, 2.6, 0.3);
      });
      if (tk.nr === 0) glocke(oben[0] + 12, t, 0.035);
    } else if (st.begleitung === 'puls') {
      for (var b = 0; b < st.schlaege; b++) bass(a.grund - (b % 2 ? 0 : 12), t + b * s, s * 0.8, b ? 0.13 : 0.2);
      a.toene.forEach(function (m) { akkordeon(m + 12, t, s * st.schlaege - 0.05, 0.018, 800, -0.25); });
    }
    else if (st.begleitung === 'bossa') {   // Bass auf 1, 2+ und 3, Gitarre gegen den Takt, Rassel in Achteln
      [[0, -12, 0.26], [1.5, -5, 0.16], [2, -5, 0.22], [3.5, -12, 0.16]].forEach(function (b) { bass(a.grund + b[1], t + b[0] * s, s * 0.8, b[2]); });
      [0, 1, 2.5, 3.5].forEach(function (b) { oben.forEach(function (m) { zupf(m, t + b * s + locker(), 0.045, 0.5, -0.25); }); });
      for (var r = 0; r < 8; r++) rassel(t + r * s / 2, r % 2 ? 0.012 : 0.022);
    }
    tk.melodie.forEach(function (n) {
      if (n[0] === null) return;
      var start = t + n[1] * s + locker(), lang = n[2] * s;
      if (variante || st.begleitung === 'bossa') zupf(n[0], start, 0.12, Math.max(1.2, lang * 1.4), 0.2);
      else akkordeon(n[0], start, lang * 0.92, 0.05, st.begleitung === 'puls' ? 1300 : 2400, 0.2);
    });
  }

  /* ---------- Ablauf: Stück wählen, Takte vorausplanen ------------------- */
  var an = true, laut = 0.5, geduckt = 0, uhr = null, zeit = 0, stueck = null, runde = 0;

  function stimmung() {
    var s = WT.Main && WT.Main.stand && WT.Main.stand();
    if (s && WT.Logic && WT.Logic.kriseLaeuft(s)) return 'krise';
    var z = WT.Render && WT.Render.tageszeit && WT.Render.tageszeit();
    if (z && z.hell < 0.25) return 'nacht';
    if (z && WT.Render.daemmerung && WT.Render.daemmerung(z) > 0.35) return 'abend';
    return runde % 2 ? 'arbeit' : 'walzer';
  }
  function stueckBauen(name, variante) {
    var st = STUECKE[name], takte = [];
    st.form.forEach(function (teil) {
      var T = st.teile[teil], akk = T.akkorde.split(' ');
      akk.forEach(function (a, i) { takte.push({ akkord: akkord(a), melodie: takt(T.melodie[i] || ''), nr: takte.length }); });
    });
    takte.push({ akkord: akkord(st.teile[st.form[st.form.length - 1]].akkorde.split(' ').pop()), melodie: [], nr: -1, pause: true });   // Atempause
    return { name: name, st: st, takte: takte, pos: 0, variante: variante };
  }
  function planen(bis) {
    while (zeit < bis) {
      if (!stueck || stueck.pos >= stueck.takte.length) { stueck = stueckBauen(stimmung(), runde % 3 === 1); runde++; }
      var tk = stueck.takte[stueck.pos++], dauer = 60 / stueck.st.bpm * stueck.st.schlaege;
      if (!tk.pause) taktSpielen(stueck.st, tk, zeit, stueck.variante);
      zeit += dauer;
    }
  }
  function laufen() { if (ac && an) planen(ac.currentTime + 1.2); }

  function lautSetzen(sofort) {
    if (!bus) return;
    var ziel = an && !(root.document && root.document.hidden) ? laut * 0.7 * (1 - geduckt) : 0;
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setTargetAtTime(ziel, ac.currentTime, sofort ? 0.05 : 1.2);
  }
  // Leiser werden, wenn im Bild selbst Musik spielt (Bordkapelle auf dem Sonnendeck). anteil 0..1
  function ducken(anteil) {
    if (Math.abs(anteil - geduckt) < 0.05 && (anteil || !geduckt)) return;
    geduckt = anteil; lautSetzen();
  }
  function weiter() {   // Planung (neu) anwerfen, wenn Musik an und Fenster sichtbar
    var soll = ac && an && !(root.document && root.document.hidden);
    if (soll && !uhr) { zeit = Math.max(zeit, ac.currentTime + 0.4); stueck = null; uhr = setInterval(laufen, 200); laufen(); }
    if (!soll && uhr) { clearInterval(uhr); uhr = null; }
    lautSetzen();
  }

  // Ausgänge aufbauen: Musik-Bus -> Hauptregler (dort hängen Hall und Kompressor)
  function verkabeln(kontext, ziel) {
    ac = kontext; wege = {};
    bus = ac.createGain(); bus.gain.value = 0; bus.connect(ziel);
    // Akkordeon-Zittern: ein langsamer Schwinger moduliert die Lautstärke aller Akkordeontöne
    akkBus = {};
    [-0.25, 0.2].forEach(function (pan) {
      var g = ac.createGain(), lfo = ac.createOscillator(), tiefe = ac.createGain();
      g.gain.value = 1; lfo.frequency.value = 5.2; tiefe.gain.value = 0.12;
      lfo.connect(tiefe); tiefe.connect(g.gain); lfo.start();
      g.connect(weg(pan)); akkBus[pan] = g;
    });
  }

  function start(kontext, ziel) { verkabeln(kontext, ziel); weiter(); }
  function einstellen(e) { an = !!(e.ton && e.musik); laut = e.musikLaut; if (ac) weiter(); }
  if (root.document) root.document.addEventListener('visibilitychange', function () { if (ac) weiter(); });

  // Hörprobe ohne Lautsprecher: Stücke nacheinander in einen Puffer rechnen (zum Testen)
  // pausen: Atempausen zwischen den Stücken (0 für Schleifen)
  function laenge(n) { var st = STUECKE[n]; return st.form.length * 8 * 60 / st.bpm * st.schlaege; }
  function probe(namen, rate, pausen) {
    if (pausen == null) pausen = 1;
    var gesamt = namen.reduce(function (sum, n) { return sum + laenge(n) + pausen * 60 / STUECKE[n].bpm * STUECKE[n].schlaege; }, 0) + 3;
    var off = new root.OfflineAudioContext(1, Math.ceil(gesamt * rate), rate);
    var alt = { ac: ac, bus: bus, akkBus: akkBus, wege: wege };
    verkabeln(off, off.destination); bus.gain.value = 0.7;
    var t = pausen ? 0.2 : 0.01;
    namen.forEach(function (n) {
      var s = stueckBauen(n, false), dauer = 60 / s.st.bpm * s.st.schlaege;
      s.takte.forEach(function (tk) { if (tk.pause && !pausen) return; if (!tk.pause) taktSpielen(s.st, tk, t, false); t += dauer; });
    });
    ac = alt.ac; bus = alt.bus; akkBus = alt.akkBus; wege = alt.wege;
    return off.startRendering();
  }

  // Prüft, ob jeder Takt genau so viele Schläge hat, wie das Stück verlangt (für den Test)
  function pruefen() {
    var fehler = [];
    Object.keys(STUECKE).forEach(function (n) {
      var st = STUECKE[n];
      Object.keys(st.teile).forEach(function (k) {
        var T = st.teile[k];
        if (T.akkorde.split(' ').length !== 8) fehler.push(n + '/' + k + ': nicht 8 Akkorde');
        T.akkorde.split(' ').forEach(akkord);
        T.melodie.forEach(function (m, i) {
          var summe = takt(m).reduce(function (a, x) { return a + x[2]; }, 0);
          if (summe !== st.schlaege) fehler.push(n + '/' + k + ' Takt ' + (i + 1) + ': ' + summe + ' Schläge');
        });
      });
    });
    return fehler;
  }

  WT.Musik = { start: start, pruefen: pruefen, einstellen: einstellen, probe: probe, laenge: laenge, ducken: ducken, stuecke: Object.keys(STUECKE), jetzt: function () { return stueck && stueck.name; } };
})(typeof window !== 'undefined' ? window : globalThis);
