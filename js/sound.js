/* ==========================================================================
   Werft-Tycoon – Töne. Alles wird mit der Web-Audio-Schnittstelle erzeugt,
   es gibt keine Audiodateien. Browser erlauben Ton erst nach dem ersten
   Klick oder Tastendruck; bis dahin bleibt es still.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  var ac = null, haupt = null, rauschen = null, hall = null, ziel = null;   // ziel: wohin die Bausteine gerade spielen
  var an = true, geraeusche = true, geraeuscheLaut = 0.7, lautstaerke = 0.6;
  var zuletzt = {};   // Name -> Zeit des letzten Abspielens (gegen Dauerfeuer)

  // iPhone/iPad, falls audioSession (siehe iosTonFreigeben) nicht greift, z. B. im eingebetteten Artefakt:
  // Ein stilles, endlos laufendes <audio>-Element stellt das Gerät auf „Medienwiedergabe“.
  // Dann ist auch Web Audio trotz Lautlos-Schalter hörbar. Muss im Antippen starten.
  var IOS = !!(root.navigator && (/iPad|iPhone|iPod/.test(root.navigator.userAgent) ||
    (root.navigator.platform === 'MacIntel' && root.navigator.maxTouchPoints > 1)));
  var stille = null;

  function stilleWav() {   // 0,5 s Stille, 8 Bit, 8000 Hz, mono
    var n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
    function text(o, t) { for (var i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); }
    text(0, 'RIFF'); v.setUint32(4, 36 + n, true); text(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    text(36, 'data'); v.setUint32(40, n, true);
    for (var i = 44; i < b.length; i++) b[i] = 128;   // 128 = Nulllinie bei 8 Bit
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }

  function stilleSpielen() {
    if (!IOS || !root.document || root.document.hidden) return;
    try {
      if (!stille) {
        stille = root.document.createElement('audio');
        stille.src = stilleWav(); stille.loop = true;
        stille.setAttribute('playsinline', ''); stille.setAttribute('x-webkit-airplay', 'deny');
      }
      if (stille.paused) { var p = stille.play(); if (p && p.catch) p.catch(function () { /* nächstes Antippen */ }); }
    } catch (e) { /* Ton ist Beiwerk */ }
  }

  // iPhone/iPad: Ohne diese Angabe gilt Web Audio als „Umgebungston“ und bleibt stumm,
  // sobald der Lautlos-Schalter an ist. „playback“ klingt wie ein Video (Safari ab 16.4).
  function iosTonFreigeben() {
    try { if (root.navigator && root.navigator.audioSession) root.navigator.audioSession.type = 'playback'; } catch (e) { /* älteres Safari */ }
    stilleSpielen();
  }

  // Wieder anwerfen: iOS hält den Ton auch „interrupted“ an (Anruf, App gewechselt), nicht nur „suspended“
  function aufwecken() {
    if (ac && ac.state !== 'running' && ac.state !== 'closed') {
      var p = ac.resume();
      if (p && p.catch) p.catch(function () { /* klappt beim nächsten Antippen */ });
    }
  }

  function starten() {
    iosTonFreigeben();
    if (ac) { aufwecken(); return; }
    var Kontext = root.AudioContext || root.webkitAudioContext;
    if (!Kontext) return;
    ac = new Kontext();
    aufwecken();
    // Kette: alle Töne -> Kompressor (macht es satter und gleichmäßiger) -> Lautsprecher,
    // dazu ein Anteil in den Raumhall (klingt nach großer Halle statt nach Piepser)
    haupt = ac.createGain();
    haupt.gain.value = lautstaerke;
    var komp = ac.createDynamicsCompressor();
    komp.threshold.value = -18; komp.ratio.value = 4;
    haupt.connect(komp); komp.connect(ac.destination);
    hall = ac.createConvolver();
    hall.buffer = hallAntwort(2.4);
    var hallAnteil = ac.createGain(); hallAnteil.gain.value = 0.28;
    haupt.connect(hallAnteil); hallAnteil.connect(hall); hall.connect(komp);
    // Ein Puffer weißes Rauschen für Wasser, Funken, Jubel
    rauschen = rauschPuffer(ac);
    ziel = haupt;
    klangweltSetzen();
    if (WT.Musik) WT.Musik.start(ac, haupt);
  }

  function rauschPuffer(kontext) {
    var b = kontext.createBuffer(1, kontext.sampleRate * 2, kontext.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // Raumhall: abklingendes Rauschen als Impulsantwort (zwei Kanäle für Breite)
  function hallAntwort(sekunden) {
    var n = Math.round(ac.sampleRate * sekunden), b = ac.createBuffer(2, n, ac.sampleRate);
    for (var k = 0; k < 2; k++) {
      var d = b.getChannelData(k);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    return b;
  }

  // Dauergeräusche der Umgebung (Wasser, Wind, Halle, Sonnendeck …) spielt js/klangwelt.js
  function klangweltSetzen() {
    if (ac && WT.Klangwelt) WT.Klangwelt.einstellen(ac, haupt, an && geraeusche ? geraeuscheLaut : 0);
  }

  /* ---------- Bausteine -------------------------------------------------- */
  // Ein Ton mit Hüllkurve: Frequenz f (Hz), Start t0 (s ab jetzt), Dauer, Lautstärke, Wellenform
  function ton(f, t0, dauer, laut, welle, fEnde) {
    var t = ac.currentTime + t0;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = welle || 'sine';
    o.frequency.setValueAtTime(f, t);
    if (fEnde) o.frequency.exponentialRampToValueAtTime(fEnde, t + dauer);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(laut, t + Math.min(0.03, dauer / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
    o.connect(g); g.connect(ziel);
    o.start(t); o.stop(t + dauer + 0.05);
  }

  // Gefiltertes Rauschen: filter = 'lowpass' | 'highpass' | 'bandpass'
  function geraeusch(t0, dauer, laut, filter, freq, anschwellen) {
    var t = ac.currentTime + t0;
    var q = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    q.buffer = rauschen; q.loop = true;
    f.type = filter; f.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(laut, t + (anschwellen || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
    q.connect(f); f.connect(g); g.connect(ziel);
    q.start(t, Math.random()); q.stop(t + dauer + 0.05);
  }

  // Gleichbleibend laut (für Schleifen): f als Zahl = Ton, sonst Rauschen durch den Filter { art, f }
  function dauernd(was, t0, dauer, laut, welle) {
    var t = ac.currentTime + t0, g = ac.createGain(), q;
    if (typeof was === 'number') { q = ac.createOscillator(); q.type = welle || 'sine'; q.frequency.value = was; q.connect(g); }
    else {
      var f = ac.createBiquadFilter();
      q = ac.createBufferSource(); q.buffer = rauschen; q.loop = true;
      f.type = was.art; f.frequency.value = was.f; q.connect(f); f.connect(g);
    }
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(laut, t + 0.04);
    g.gain.setValueAtTime(laut, t + dauer - 0.04); g.gain.linearRampToValueAtTime(0.0001, t + dauer);
    g.connect(ziel); q.start(t); q.stop(t + dauer + 0.02);
  }

  // Glocke: Grundton plus unharmonische Obertöne, klingt nach Metall statt Piepser
  function glocke(f, t0, dauer, laut) {
    ton(f, t0, dauer, laut, 'sine');
    ton(f * 2.76, t0, dauer * 0.6, laut * 0.35, 'sine');
    ton(f * 5.4, t0, dauer * 0.3, laut * 0.15, 'sine');
  }

  // Menschliche Stimme: Sägezahn („Stimmbänder“) durch drei Bandpässe (Mundraum). Die Mitten machen den Vokal.
  var VOKALE = { a: [730, 1150, 2600], e: [430, 1950, 2600], i: [290, 2300, 3000], o: [450, 820, 2600], u: [320, 700, 2400] };
  function silbe(vokal, f, fEnde, t0, dauer, laut) {
    var t = ac.currentTime + t0, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(fEnde, t + dauer);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(laut, t + Math.min(0.05, dauer * 0.3));
    g.gain.setValueAtTime(laut, t + dauer * 0.55);
    g.gain.linearRampToValueAtTime(0.0001, t + dauer);
    VOKALE[vokal].forEach(function (mitte, i) {
      var b = ac.createBiquadFilter(), a = ac.createGain();
      b.type = 'bandpass'; b.frequency.value = mitte * (f > 260 ? 1.15 : 1); b.Q.value = 7;   // Kinder und hohe Stimmen: kleinerer Mundraum
      a.gain.value = [1, 0.6, 0.25][i] * 2;
      o.connect(b); b.connect(a); a.connect(g);
    });
    g.connect(ziel);
    o.start(t); o.stop(t + dauer + 0.05);
  }
  function wuerfel(a, b) { return a + Math.random() * (b - a); }
  // Viele Leute auf einmal: rufen, klatschen, pfeifen
  function menge(rufe, klatscher, dauer, laut) {
    var i, f, t;
    for (i = 0; i < rufe; i++) {
      f = i % 2 ? wuerfel(190, 300) : wuerfel(110, 170); t = Math.pow(Math.random(), 2) * dauer * 0.6;
      silbe(i % 3 === 2 ? 'e' : 'a', f, f * wuerfel(1.15, 1.45), t, wuerfel(0.35, 0.9), laut * wuerfel(0.4, 1));
    }
    for (i = 0; i < klatscher; i++) geraeusch(Math.random() * dauer * 0.92, 0.035, laut * wuerfel(0.3, 1.1), 'bandpass', wuerfel(900, 1900));
    geraeusch(0, dauer, laut * 0.5, 'bandpass', 1100, 0.4);
  }

  /* ---------- Die Töne des Spiels --------------------------------------- */
  var KLAENGE = {
    klick: function () { ton(900, 0, 0.05, 0.05, 'square'); },
    ereignis: function () { glocke(660, 0, 0.6, 0.16); glocke(880, 0.14, 0.8, 0.14); },
    gut: function () { [523, 659, 784, 1047].forEach(function (f, i) { glocke(f, i * 0.09, 0.9, 0.13); }); ton(262, 0, 0.9, 0.08, 'triangle'); },
    schlecht: function () { ton(392, 0, 0.35, 0.14, 'sawtooth', 370); ton(311, 0.24, 0.7, 0.14, 'sawtooth', 280); ton(155, 0.24, 0.8, 0.12, 'triangle'); },
    warnung: function () { ton(988, 0, 0.12, 0.16, 'square'); ton(988, 0.2, 0.12, 0.16, 'square'); },
    pause: function () { ton(520, 0, 0.12, 0.1, 'sine', 380); },
    // Typhon: zwei tiefe, leicht verstimmte Sägezähne hinter einem Tiefpass
    horn: function () {
      var t = ac.currentTime, f = ac.createBiquadFilter(), g = ac.createGain();
      f.type = 'lowpass'; f.frequency.value = 600;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.15);
      g.gain.setValueAtTime(0.35, t + 1.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
      f.connect(g); g.connect(ziel);
      // Drei verstimmte Stimmen mit leichtem Vibrato: voller, wie ein echtes Typhon
      var lfo = ac.createOscillator(), tiefe = ac.createGain();
      lfo.frequency.value = 5; tiefe.gain.value = 0.8; lfo.connect(tiefe); lfo.start(t); lfo.stop(t + 2.2);
      [92, 92.6, 138.5].forEach(function (fr) {
        var o = ac.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = fr;
        tiefe.connect(o.frequency);
        o.connect(f); o.start(t); o.stop(t + 2.2);
      });
      f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.3);
    },
    wasser: function () { geraeusch(0, 3.5, 0.25, 'lowpass', 700, 0.8); geraeusch(0.2, 3, 0.08, 'bandpass', 2500, 0.6); },
    // Feuerwerk: Pfeifen beim Aufstieg, dumpfer Schlag, danach Prasseln
    feuerwerk: function () {
      ton(700, 0, 0.35, 0.02, 'sine', 1900);
      geraeusch(0.35, 0.7, 0.6, 'lowpass', 340); ton(85, 0.35, 0.4, 0.22, 'sine', 38);
      for (var i = 0; i < 14; i++) geraeusch(0.5 + Math.random() * 0.9, 0.03, wuerfel(0.015, 0.06), 'highpass', 3500);
    },
    jubel: function () { menge(16, 70, 2.6, 0.14); },
    kasse: function () { geraeusch(0, 0.06, 0.12, 'highpass', 2500); [1568, 2093, 2637].forEach(function (f, i) { glocke(f, 0.05 + i * 0.07, 0.7, 0.07); }); },
    // Metall auf Metall: kurzes, unharmonisches Klonken aus der Halle
    klonk: function () { var f = 700 + Math.random() * 300; [1, 1.47, 2.09, 2.56].forEach(function (k, i) { ton(f * k, 0, 0.25 - i * 0.04, 0.03 / (i + 1), 'sine'); }); },
    schweissen: function () { geraeusch(0, 0.12 + Math.random() * 0.15, 0.04, 'highpass', 3000); },
    bruecke: function () { [0, 0.42, 0.84, 1.26].forEach(function (t0) { glocke(1180, t0, 0.45, 0.045); }); },
    schaf: function () {   // „Mäh“: schnell zitternder Ton, der leicht abfällt
      for (var i = 0; i < 7; i++) ton(i % 2 ? 330 : 305, i * 0.07, 0.09, 0.022, 'sawtooth', i % 2 ? 300 : 290);
      ton(310, 0, 0.5, 0.02, 'triangle', 270);
    },
    schrammen: function () { geraeusch(0, 0.9, 0.35, 'lowpass', 220, 0.5); geraeusch(0.05, 0.7, 0.1, 'bandpass', 900, 0.4); ton(55, 0, 0.8, 0.12, 'sawtooth', 40); },
    // Möwe: drei bis fünf heisere Rufe, jeder erst hoch, dann abfallend
    moewe: function () {
      for (var i = 0, n = 3 + Math.floor(Math.random() * 3), t = 0; i < n; i++) {
        var f = wuerfel(1250, 1500) * (1 - i * 0.03), d = wuerfel(0.16, 0.3);
        ton(f * 0.75, t, 0.06, 0.02, 'triangle', f); ton(f, t + 0.05, d, 0.09, 'triangle', f * 0.62); ton(f * 2, t + 0.05, d * 0.8, 0.014, 'sawtooth', f * 1.25);
        t += d + wuerfel(0.06, 0.14);
      }
    },
    // Donner: heller Riss, danach langes Grollen in Wellen
    donner: function () {
      geraeusch(0, 0.5, 0.3, 'lowpass', 1400, 0.02);
      for (var i = 0, t = 0.1; i < 6; i++) { geraeusch(t, wuerfel(1, 2), 1.7 / (i + 1.3), 'lowpass', 260 - i * 26, 0.12); t += wuerfel(0.25, 0.7); }
      ton(48, 0.1, 2.5, 0.16, 'sine', 30);
    },
    kirche: function () { [0, 1.5, 3, 4.5, 6].forEach(function (t0, i) { glocke(i % 2 ? 294 : 247, t0, 2.8, 0.07); }); },
    platsch: function () { geraeusch(0, 0.12, 0.09, 'bandpass', 700); geraeusch(0.05, 0.6, 0.07, 'bandpass', 1900, 0.06); ton(260, 0, 0.12, 0.05, 'sine', 90); },
    // Kran-Minispiel: Aufsetzen, Anecken und das Zeichen des Einweisers
    absetzen: function () { ton(70, 0, 0.5, 0.35, 'sine', 40); geraeusch(0, 0.25, 0.25, 'lowpass', 500); [320, 471, 668].forEach(function (f, i) { ton(f, 0.01, 0.7 - i * 0.15, 0.05 / (i + 1)); }); },
    anecken: function () { [180, 263, 431, 610, 893].forEach(function (f, i) { ton(f, 0, 1.1 - i * 0.15, 0.13 / (i + 1), i ? 'sine' : 'triangle'); }); geraeusch(0, 0.35, 0.3, 'bandpass', 700); },
    piep: function () { ton(1320, 0, 0.07, 0.05, 'sine'); }
  };
  // Werftgeräusche (leise, ständig) lassen sich getrennt abschalten
  var HINTERGRUND = { schweissen: 0.15, moewe: 6, klonk: 1.5, bruecke: 20, schaf: 25, platsch: 4, kirche: 60, donner: 1.5 };   // Mindestabstand in Sekunden

  // Ort im Raum: nah 1 = direkt vor der Kamera, 0 = weit weg (leiser und dumpfer), seite −1 links bis 1 rechts
  function imRaum(ort, nach) {
    var g = ac.createGain(), f = ac.createBiquadFilter(), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
    g.gain.value = ort.nah; f.type = 'lowpass'; f.frequency.value = dumpf(ort.nah);
    if (p.pan) p.pan.value = ort.seite || 0;
    g.connect(f); f.connect(p); p.connect(nach);
    return g;
  }
  function dumpf(nah) { return 900 * Math.pow(18, Math.sqrt(Math.max(0, Math.min(1, nah)))); }   // 900 Hz fern bis 16 kHz nah

  // ort (nur bei Tönen aus dem Werftbild): { nah, seite } aus WT.Render3D.intern.hoeren
  function spiele(name, ort) {
    if (!an || !ac || ac.state !== 'running' || !KLAENGE[name]) return;
    var abstand = HINTERGRUND[name];
    if (abstand != null) {
      if (!geraeusche || (ort && ort.nah < 0.02)) return;
      var jetzt = ac.currentTime;
      if (zuletzt[name] && jetzt - zuletzt[name] < abstand) return;
      zuletzt[name] = jetzt;
    }
    try {
      var laut = abstand != null ? geraeuscheLaut * 1.4 : 1;
      // Große Ereignisse (Horn, Jubel) bleiben auch aus der Ferne gut hörbar
      if (ort || abstand != null) ziel = imRaum({ nah: laut * (ort ? (abstand != null ? ort.nah : 0.55 + 0.45 * ort.nah) : 0.6), seite: ort ? ort.seite : 0 }, haupt);
      KLAENGE[name]();
    } catch (e) { if (root.console) console.warn('Ton ' + name + ':', e); }   // Ton ist Beiwerk: Spiel läuft weiter
    ziel = haupt;
  }

  // Etwas ohne Lautsprecher in einen Puffer rechnen (Schleifen der Klangwelt, Hörproben). Läuft nebenher, das Bild ruckelt nicht.
  function rechnen(dauer, rate, bauen) {
    var Off = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    var off = new Off(1, Math.ceil(dauer * rate), rate), alt = [ac, ziel, rauschen];
    try {
      if (!rauschen) rauschen = rauschPuffer(off);
      ac = off; ziel = off.destination;
      bauen();
    } finally { ac = alt[0]; ziel = alt[1]; rauschen = alt[2]; }
    return new Promise(function (gut, schlecht) {
      off.oncomplete = function (e) { gut(e.renderedBuffer); };
      var p = off.startRendering();
      if (p && p.catch) p.catch(schlecht);
    });
  }
  function probe(name, dauer, rate) { return rechnen(dauer, rate, KLAENGE[name]); }

  function einstellen(e) {
    an = !!e.ton; geraeusche = !!e.geraeusche; lautstaerke = e.lautstaerke;
    if (e.geraeuscheLaut != null) geraeuscheLaut = e.geraeuscheLaut;
    if (haupt) haupt.gain.value = lautstaerke;
    klangweltSetzen();
    if (WT.Musik) WT.Musik.einstellen(e);
  }

  // Erste Berührung schaltet den Ton frei. Safari auf dem iPhone erlaubt das erst beim Loslassen
  // (touchend/click), nicht schon beim Aufsetzen des Fingers, deshalb alle vier.
  if (root.document) {
    ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (art) { root.document.addEventListener(art, starten, true); });
    root.document.addEventListener('visibilitychange', function () {
      if (root.document.hidden) { if (stille) stille.pause(); }   // sonst Wiedergabe-Anzeige im Sperrbildschirm
      else { aufwecken(); stilleSpielen(); }
    });
  }

  function zustand() { return ac ? ac.state : 'noch nicht gestartet'; }

  WT.Sound = { spiele: spiele, einstellen: einstellen, zustand: zustand, namen: Object.keys(KLAENGE), probe: probe, rechnen: rechnen,
    bau: { ton: ton, dauernd: dauernd, geraeusch: geraeusch, glocke: glocke, silbe: silbe, wuerfel: wuerfel, dumpf: dumpf } };
})(typeof window !== 'undefined' ? window : globalThis);
