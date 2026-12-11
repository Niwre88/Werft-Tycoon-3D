/* ==========================================================================
   Werft-Tycoon – Töne. Alles wird mit der Web-Audio-Schnittstelle erzeugt,
   es gibt keine Audiodateien. Browser erlauben Ton erst nach dem ersten
   Klick oder Tastendruck; bis dahin bleibt es still.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  var ac = null, haupt = null, rauschen = null, hall = null, kulisse = null;
  var an = true, geraeusche = true, lautstaerke = 0.6;
  var zuletzt = {};   // Name -> Zeit des letzten Abspielens (gegen Dauerfeuer)

  // iPhone/iPad: Ohne diese Angabe gilt Web Audio als „Umgebungston“ und bleibt stumm,
  // sobald der Lautlos-Schalter an ist. „playback“ klingt wie ein Video (Safari ab 16.4).
  // Zweiter Weg für iPhone/iPad, falls audioSession nicht greift (z. B. im eingebetteten Artefakt):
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
    rauschen = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    var d = rauschen.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    kulisseSetzen();
    if (WT.Musik) WT.Musik.start(ac, haupt);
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

  // Leise Hafenkulisse: Wind und Wasser, langsam an- und abschwellend
  function kulisseSetzen() {
    if (!ac) return;
    var soll = an && geraeusche;
    if (soll && !kulisse) {
      var q = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      var lfo = ac.createOscillator(), tiefe = ac.createGain();
      q.buffer = rauschen; q.loop = true;
      f.type = 'lowpass'; f.frequency.value = 420;
      g.gain.value = 0.035;
      lfo.frequency.value = 0.09; tiefe.gain.value = 0.02;
      lfo.connect(tiefe); tiefe.connect(g.gain);
      q.connect(f); f.connect(g); g.connect(haupt);
      q.start(); lfo.start();
      kulisse = { q: q, lfo: lfo };
    } else if (!soll && kulisse) {
      kulisse.q.stop(); kulisse.lfo.stop(); kulisse = null;
    }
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
    o.connect(g); g.connect(haupt);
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
    q.connect(f); f.connect(g); g.connect(haupt);
    q.start(t, Math.random()); q.stop(t + dauer + 0.05);
  }

  // Glocke: Grundton plus unharmonische Obertöne, klingt nach Metall statt Piepser
  function glocke(f, t0, dauer, laut) {
    ton(f, t0, dauer, laut, 'sine');
    ton(f * 2.76, t0, dauer * 0.6, laut * 0.35, 'sine');
    ton(f * 5.4, t0, dauer * 0.3, laut * 0.15, 'sine');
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
      f.connect(g); g.connect(haupt);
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
    feuerwerk: function () { geraeusch(0, 0.25, 0.3, 'lowpass', 900); for (var i = 0; i < 5; i++) geraeusch(0.25 + Math.random() * 0.5, 0.05, 0.08, 'highpass', 4000); },
    jubel: function () { geraeusch(0, 2.5, 0.18, 'bandpass', 1100, 0.4); geraeusch(0.1, 2.2, 0.08, 'bandpass', 2200, 0.5); },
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
    moewe: function () { ton(1500, 0, 0.18, 0.05, 'sine', 900); ton(1450, 0.22, 0.2, 0.04, 'sine', 850); }
  };
  // Werftgeräusche (leise, ständig) lassen sich getrennt abschalten
  var HINTERGRUND = { schweissen: 0.15, moewe: 6, klonk: 1.5, bruecke: 20, schaf: 25 };   // Mindestabstand in Sekunden

  function spiele(name) {
    if (!an || !ac || ac.state !== 'running' || !KLAENGE[name]) return;
    var abstand = HINTERGRUND[name];
    if (abstand != null) {
      if (!geraeusche) return;
      var jetzt = ac.currentTime;
      if (zuletzt[name] && jetzt - zuletzt[name] < abstand) return;
      zuletzt[name] = jetzt;
    }
    try { KLAENGE[name](); } catch (e) { if (root.console) console.warn('Ton ' + name + ':', e); }   // Ton ist Beiwerk: Spiel läuft weiter
  }

  function einstellen(e) {
    an = !!e.ton; geraeusche = !!e.geraeusche; lautstaerke = e.lautstaerke;
    if (haupt) haupt.gain.value = lautstaerke;
    kulisseSetzen();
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

  // Für den Knopf „Ton testen“ in den Einstellungen: spielt das Horn, auch wenn Töne aus sind,
  // und beschreibt, was der Browser meldet (hilft bei der Fehlersuche auf dem Handy).
  function testen() {
    starten();
    if (ac && KLAENGE.horn) { try { KLAENGE.horn(); } catch (e) { /* siehe Bericht */ } }
  }
  function bericht() {
    var namen = { running: 'läuft', suspended: 'angehalten (einmal tippen)', interrupted: 'unterbrochen (einmal tippen)', closed: 'geschlossen' };
    var teile = ['Ton: ' + (ac ? (namen[ac.state] || ac.state) : 'noch nicht gestartet (einmal tippen)')];
    if (root.navigator && root.navigator.audioSession) teile.push('Wiedergabe-Art: ' + root.navigator.audioSession.type);
    if (IOS) teile.push('iPhone-Freischaltung: ' + (stille && !stille.paused ? 'aktiv' : 'noch nicht aktiv'));
    return teile.join(' · ');
  }
  WT.Sound = { spiele: spiele, einstellen: einstellen, zustand: zustand, testen: testen, bericht: bericht, namen: Object.keys(KLAENGE) };
})(typeof window !== 'undefined' ? window : globalThis);
