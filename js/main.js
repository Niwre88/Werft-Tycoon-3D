/* ==========================================================================
   Werft-Tycoon – Taktgeber: Zeit, Tempo, Speichern, Neustart.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var D = WT.DATA, L = WT.Logic;
  var SPEICHER = 'werftTycoon3d.spielstand.v' + D.version;
  var EINSTELLUNGEN = 'werftTycoon3d.einstellungen';   // eigene Plätze: die 2D-Fassung im selben Browser bleibt unberührt

  var stand = null;
  var tempo = 1;
  var vorPause = 1;
  var sammler = 0;
  var zuletzt = 0;
  var pauseGrund = '';     // warum automatisch pausiert wurde (für den Hinweis über der Werft)
  var einst = null;        // Einstellungen des Spielers

  /* ---------- Einstellungen (getrennt vom Spielstand gespeichert) ------- */
  function einstellungenLaden() {
    var standard = JSON.parse(JSON.stringify(D.einstellungen));
    try {
      var gespeichert = JSON.parse(localStorage.getItem(EINSTELLUNGEN) || '{}');
      Object.keys(standard).forEach(function (k) {
        if (k === 'pause') Object.keys(standard.pause).forEach(function (p) {
          if (gespeichert.pause && typeof gespeichert.pause[p] === 'boolean') standard.pause[p] = gespeichert.pause[p];
        });
        else if (typeof gespeichert[k] === typeof standard[k]) standard[k] = gespeichert[k];
      });
      // Einmalig: wer noch die alte Höchststufe „Hoch“ hatte, bekommt die neue Stufe Ultra (Handys bleiben bei Hoch)
      if (gespeichert.grafik === 2 && !gespeichert.ultraNeu) standard.grafik = 3;
      standard.ultraNeu = true;
    } catch (e) { /* nicht lesbar: Standard nehmen */ }
    return standard;
  }

  // pfad z. B. 'ton' oder 'pause.ablieferung'
  function einstellungSetzen(pfad, wert) {
    var teile = pfad.split('.');
    if (teile.length === 2) einst.pause[teile[1]] = wert;
    else einst[teile[0]] = wert;
    try { localStorage.setItem(EINSTELLUNGEN, JSON.stringify(einst)); } catch (e) { /* egal */ }
    if (WT.Sound) WT.Sound.einstellen(einst);
    stoerfallSchalter();
  }

  /* Störfälle: die Logik legt sie an, hier läuft die Uhr (echte Zeit, steht bei Pause) */
  var stoerRest = null;
  function stoerfallSchalter() {
    if (!stand) return;
    stand.stoerfaelleAus = !einst.stoerfaelle;
    if (stand.stoerfaelleAus) stand.stoerfall = null;   // abgeschaltet: offener Störfall verschwindet ohne Folgen
  }
  function stoerfallUhr(dt, halt) {
    if (!stand.stoerfall) { stoerRest = null; WT.UI.stoerfallAnzeigen(null); return; }
    var frist = D.stoerfall.frist * 1000;
    if (stoerRest == null) stoerRest = frist;
    if (!halt) stoerRest -= Math.min(dt, 250);
    if (stoerRest <= 0) {
      stoerRest = null;
      aktion(function (s) { return L.stoerfallLoesen(s, false); });
      return;
    }
    WT.UI.stoerfallAnzeigen(L.stoerfallAnzeige(stand), stoerRest / frist);
  }
  function stoerfallBeheben() {
    if (!stand.stoerfall || stand.entscheidung) return;
    stoerRest = null;
    aktion(function (s) { return L.stoerfallLoesen(s, true); });
  }

  function klang(name) { if (WT.Sound) WT.Sound.spiele(name); }

  function laden() {
    try {
      // Spielstände älterer Versionen passen nicht mehr zur Logik -> aufräumen
      for (var v = 1; v < D.version; v++) localStorage.removeItem('werftTycoon3d.spielstand.v' + v);
      var roh = localStorage.getItem(SPEICHER);
      if (!roh) return null;
      var s = JSON.parse(roh);
      return s && s.version === D.version ? s : null;
    } catch (e) {
      return null;   // kaputter Spielstand: neu anfangen
    }
  }

  function speichern() {
    bestenEintragen();
    try { localStorage.setItem(SPEICHER, JSON.stringify(stand)); } catch (e) { /* Speicher voll oder gesperrt */ }
  }

  // Bestenliste über alle Spiele (bleibt beim Neustart): schnellster Sieg, Vermögen in Woche 400
  var BESTEN = 'werftTycoon3d.bestenliste';
  function bestenLesen() {
    try { return JSON.parse(localStorage.getItem(BESTEN)) || { sieg: [], wert400: [] }; }
    catch (e) { return { sieg: [], wert400: [] }; }
  }
  function bestenliste() { bestenEintragen(); return bestenLesen(); }   // neuer Sieg steht so schon im Siegfenster
  function bestenEintragen() {
    var s = stand, b = null;
    if (!s) return;
    function eintrag(liste, wert, kleinerBesser) {
      b = b || bestenLesen();
      b[liste].push({ wert: wert, stufe: s.stufe, datum: new Date().toLocaleDateString('de-DE') });
      b[liste].sort(function (x, y) { return kleinerBesser ? x.wert - y.wert : y.wert - x.wert; });
      b[liste] = b[liste].slice(0, 10);
    }
    if (s.sieg && !s.sieg.gemeldet && !s.herausforderung) { eintrag('sieg', s.sieg.woche, true); s.sieg.gemeldet = true; }
    if (s.wert400 != null && !s.wert400gemeldet) { eintrag('wert400', s.wert400, false); s.wert400gemeldet = true; }
    if (b) try {   // Spielstand gleich mit, damit ein Neuladen nichts doppelt einträgt
      localStorage.setItem(BESTEN, JSON.stringify(b));
      localStorage.setItem(SPEICHER, JSON.stringify(s));
    } catch (e) { /* Speicher voll oder gesperrt */ }
  }

  function pausiert() {
    return tempo === 0 || !!stand.entscheidung || stand.status !== 'laeuft' || WT.UI.modalOffen() || WT.UI.tutorialOffen() || WT.UI.fotoOffen() || WT.Emsfahrt.offen() || WT.Kran.offen();
  }

  // Jede Spieleraktion läuft hier durch: Logik ausführen, speichern, Anzeige neu.
  function aktion(fn) {
    var ergebnis = fn(stand);
    if (Array.isArray(ergebnis)) { WT.Render.signale(ergebnis, stand); signaleAuswerten(ergebnis); }   // z. B. Ablieferung nach der Probefahrt-Entscheidung
    else if (ergebnis && ergebnis.ok === false && ergebnis.grund) zeigeHinweis(ergebnis.grund);
    speichern();
    WT.UI.aktualisieren(stand);
    ohneKlickErledigen();   // z. B. wenn nach einer Entscheidung „Probefahrt bestanden“ aus der Warteschlange nachrückt
    return ergebnis;
  }

  function zeigeHinweis(text) {
    var oben = stand.log[0];
    if (oben && oben.text === text && oben.woche === stand.woche) return;   // nicht doppelt
    stand.log.unshift({ woche: stand.woche, text: text, art: 'schlecht' });
    WT.UI.aktualisieren(stand);
  }

  function tempoSetzen(t) {
    if (t > 0) { vorPause = t; pauseGrund = ''; }
    tempo = t;
    WT.UI.tempoAnzeigen(tempo, pausiert(), pauseGrund);
  }

  // Kurze Einblendung unten, ohne das Spiel anzuhalten
  var toastZeit = null;
  // Kurze Einblendung oben im Werftbild. ziel: Element, zu dem ein Klick auf die Einblendung springt
  function toast(text, ziel) {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div'); el.id = 'toast';
      (document.getElementById('buehne') || document.body).appendChild(el);
      el.addEventListener('click', function () {
        if (el.ziel) { WT.UI.bereichVon(el.ziel); el.ziel.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        el.classList.remove('sichtbar');
      });
    }
    el.textContent = text;
    el.ziel = ziel || null;
    el.classList.toggle('klickbar', !!ziel);
    el.classList.add('sichtbar');
    clearTimeout(toastZeit);
    toastZeit = setTimeout(function () { el.classList.remove('sichtbar'); }, 3500);
  }

  // Ruhige Woche: nichts anzunehmen, also darf die Zeit etwas schneller laufen (nicht bei 4×)
  function eiltGerade() { return einst.eilen && tempo > 0 && tempo < 4 && !annehmbar(stand); }
  function annehmbar(s) { return s.angebote.some(function (a) { return L.kannAnnehmen(s, a.typ); }); }

  function autoPause(art, grundText) {
    if (!einst.pause[art] || tempo === 0) return;
    pauseGrund = grundText || D.pauseTexte[art].grund;
    tempoSetzen(0);
    klang('pause');
  }

  // Signale aus der Logik: Töne und automatische Pausen
  function signaleAuswerten(signale) {
    signale.forEach(function (sig) {
      var p = sig.projekt != null ? L.projekt(stand, sig.projekt) : null;
      if (sig.typ === 'ablieferung') {
        klang('kasse'); klang('jubel');   // der Ablieferungsbericht hält das Spiel ohnehin an
      }
      if (sig.typ === 'stapellauf') {
        // Nur anhalten, wenn du jetzt wirklich einen neuen Auftrag annehmen kannst
        if (annehmbar(stand)) autoPause('ausdocken');
        else toast('Ausgedockt: „' + (p ? p.name : 'Schiff') + '" geht an den Ausrüstungspier.');
      }
      if (sig.typ === 'phaseFertig') { if (einst.pause.phase) autoPause('phase'); else if (p) toast(D.phasen[sig.phase] + ' der „' + p.name + '" fertig.' + (sig.phase === 'bloecke' ? ' Im Dock kannst du selbst an den Kran.' : '')); }
      if (sig.typ === 'standortFertig') { klang('kasse'); toast('Standortauftrag fertig: Geld ist da.'); }
      if (sig.typ === 'meister') { klang('schlecht'); autoPause('ausbau', sig.text); }
      if (sig.typ === 'forschung') { klang('gut'); autoPause('ausbau', 'Forschung fertig: ' + sig.name + '.'); }
      if (sig.typ === 'hinweis') toast(sig.text);
      if (sig.typ === 'ort') { klang('gut'); toast('Papenburg wächst: ' + sig.name + '.'); }
      if (sig.typ === 'ausbau') { klang('gut'); autoPause('ausbau', sig.name + ' ist fertig.'); }
      if (sig.typ === 'emsFahrt' && p) emsfahrtStarten(p);
      if (sig.typ === 'stoerfallNeu') klang('warnung');
      if (sig.typ === 'stoerfall') { klang(sig.behoben ? 'gut' : 'schlecht'); toast(sig.text); }
      if (sig.typ === 'ziel') { klang('gut'); toast('Werftziel erreicht: ' + sig.text + ' (' + sig.belohnung + ')'); }
    });
  }

  // Minispiel „Selbst an den Kran“: freiwillig, einmal je Schiff während der Blockmontage
  function kranStarten(id) {
    var w = L.kranWerte(stand, L.projekt(stand, id));
    if (!w || WT.Kran.offen()) return;
    if (WT.UI.fotoOffen()) WT.UI.fotomodus(false);
    WT.Kran.starten(w, function (ergebnis) {
      var text = '';
      aktion(function (s) {
        var sig = L.kranFertig(s, id, ergebnis);
        sig.forEach(function (x) { if (x.typ === 'kranText') text = x.text; });
        return sig;
      });
      return text;
    });
  }

  // Minispiel „Selbst ans Steuer“: das Ergebnis geht zurück in die Logik, der Text erscheint am Ende der Fahrt
  function emsfahrtStarten(p) {
    if (!p.emsFahrt || WT.Emsfahrt.offen()) return;
    WT.Emsfahrt.starten(p.emsFahrt, function (ergebnis) {
      var text = '';
      aktion(function (s) {
        var sig = L.emsGefahren(s, p.id, ergebnis);
        sig.forEach(function (x) { if (x.typ === 'emsText') text = x.text; });
        return sig;
      });
      return text;
    });
  }

  // Ereignisse mit nur einer Antwort (ohneKlick in data.js) laufen ohne Fenster durch
  function ohneKlickErledigen() {
    var e = stand.entscheidung, def = e && e.typ === 'ereignis' && D.ereignisListe.filter(function (d) { return d.id === e.id; })[0];
    if (!def || !def.ohneKlick) return;
    toast(L.entscheidungAnzeige(stand).titel);
    aktion(function (s) { return L.entscheiden(s, 0); });
  }

  // Nach einer Woche: was ist passiert?
  function wocheAuswerten(vorher, signale) {
    var s = stand;
    signaleAuswerten(signale);
    var notkredit = s.kredit > vorher.kredit;
    if ((vorher.geld >= 0 && s.geld < 0) || notkredit) {
      klang('warnung');
      var ohneReserve = s.geld < 0 && s.kredit >= L.kreditLinie(s);
      autoPause('geld', ohneReserve
        ? 'PLEITEGEFAHR: Konto im Minus und die Kreditlinie ist ausgeschöpft. Leute entlassen oder Aufträge abschließen!'
        : (notkredit ? 'Die Bank hat Notkredit gegeben, das Konto war überzogen. Kredit und Personal prüfen.' : null));
    }
    var neu = s.angebote.some(function (a) { return a.id > vorher.angebotId; });
    if (neu) {
      if (annehmbar(s)) autoPause('leerAnfrage');
      autoPause('anfrage');
      var a = s.angebote[s.angebote.length - 1];
      if (tempo > 0) toast('Neue Anfrage: ' + D.schiffe[a.typ].name + ' für ' + a.kunde + '. Annehmen oder ablehnen unter „Anfragen“ (antippen).',
        document.getElementById('angebote'));
    }
    if (s.status === 'pleite') klang('schlecht');
  }


  // Spielstand als Text (für Datei oder Zwischenablage) und zurück. Lesen prüft nur, setzen ersetzt das Spiel.
  function spielstandText() { speichern(); return JSON.stringify(stand); }
  function spielstandLesen(text) {
    var s;
    try { s = JSON.parse(String(text).trim()); } catch (e) { return { ok: false, grund: 'Das ist kein Spielstand (Datei oder Text unvollständig?).' }; }
    if (!s || typeof s !== 'object' || !Array.isArray(s.projekte) || typeof s.woche !== 'number' || typeof s.geld !== 'number') {
      return { ok: false, grund: 'Das ist kein Spielstand der Fehnwerft.' };
    }
    if (s.version !== D.version) return { ok: false, grund: 'Der Spielstand stammt aus einer anderen Spielversion (' + s.version + ', jetzt ' + D.version + ') und passt nicht mehr.' };
    return { ok: true, stand: s };
  }
  // Drei Speicherplätze im Browser zusätzlich zum automatischen Spielstand
  function platzSchluessel(n) { return 'werftTycoon3d.platz' + n; }
  function platzInfo(n) {
    try { var x = JSON.parse(localStorage.getItem(platzSchluessel(n))); return x && x.stand ? x : null; }
    catch (e) { return null; }
  }
  function platzSichern(n) {
    speichern();
    try {
      localStorage.setItem(platzSchluessel(n), JSON.stringify({ datum: new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }), stand: stand }));
      toast('Spielstand auf Platz ' + n + ' gesichert.');
      return true;
    } catch (e) { toast('Der Speicher im Browser ist voll. Bitte als Datei sichern.'); return false; }
  }
  function platzText(n) { var x = platzInfo(n); return x ? JSON.stringify(x.stand) : null; }

  function spielstandSetzen(s) {
    if (WT.Emsfahrt.offen() || WT.Kran.offen()) return;   // nicht mitten im Minispiel tauschen
    stand = s;
    stoerfallSchalter();
    sammler = 0;
    pauseGrund = '';
    tempoSetzen(0);
    speichern();
    WT.UI.aktualisieren(stand);
    stand.projekte.forEach(function (p) { if (p.emsFahrt) emsfahrtStarten(p); });
    toast('Spielstand geladen. Weiter mit Leertaste oder ▶.');
  }

  // sofort = true: ohne Rückfrage (Rückfrage läuft über ein eigenes Fenster, weil confirm() nicht überall erlaubt ist)
  // herausId: Herausforderung aus data.js (sonst freies Spiel)
  function neustart(sofort, herausId) {
    if (sofort !== true) { WT.UI.neustartFragen(); return; }
    stand = L.neuesSpiel(null, einst.stufe, herausId);
    stoerfallSchalter();
    sammler = 0;
    pauseGrund = '';   // alten Pausentext nicht ins neue Spiel mitnehmen
    WT.UI.tempoAnzeigen(tempo, pausiert(), pauseGrund);
    speichern();
    WT.UI.aktualisieren(stand);
  }

  function bild(jetzt) {
    var dt = zuletzt ? jetzt - zuletzt : 16;
    zuletzt = jetzt;
    var halt = pausiert() || WT.Render.blockiert();
    if (!halt) {
      sammler += Math.min(dt, 250) * tempo * (eiltGerade() ? D.zeit.eilFaktor : 1);
      if (sammler >= D.zeit.wocheMs) {
        sammler -= D.zeit.wocheMs;
        var maxId = 0;
        stand.angebote.forEach(function (a) { maxId = Math.max(maxId, a.id); });
        var vorher = { geld: stand.geld, kredit: stand.kredit, angebotId: maxId };
        var signale = L.tick(stand);
        WT.Render.signale(signale, stand);
        wocheAuswerten(vorher, signale);
        speichern();
        WT.UI.aktualisieren(stand);
        ohneKlickErledigen();
      }
    }
    WT.UI.tempoAnzeigen(tempo, pausiert(), pauseGrund, !halt && eiltGerade());
    stoerfallUhr(dt, halt);
    WT.Kran.bild(dt / 1000);
    if (!WT.Emsfahrt.offen()) WT.Render.zeichne(stand, dt, WT.Kran.offen() ? 1 : halt ? 0 : tempo);   // das Minispiel deckt die Werft ganz ab
    window.requestAnimationFrame(bild);
  }

  // Handy-App: nur in der Online-Fassung (http/https mit Manifest), nicht als Einzeldatei oder im Artefakt
  function handyApp() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    if (!document.querySelector('link[rel="manifest"]')) return;
    try {
      navigator.serviceWorker.register('sw.js').catch(function () { /* ohne Offline-Fassung geht es auch */ });
    } catch (e) { /* manche Browser verbieten Service Worker in privaten Fenstern */ }
  }

  function start() {
    handyApp();
    einst = einstellungenLaden();
    if (WT.Sound) WT.Sound.einstellen(einst);
    stand = laden() || L.neuesSpiel();
    stoerfallSchalter();
    WT.UI.init();
    WT.Render.init(document.getElementById('werft'));
    stand.projekte.forEach(function (p) { if (p.emsFahrt) emsfahrtStarten(p); });   // Seite mitten in der Fahrt neu geladen

    document.querySelectorAll('[data-tempo]').forEach(function (b) {
      b.addEventListener('click', function () { tempoSetzen(Number(b.dataset.tempo)); });
    });
    document.getElementById('b-neu').addEventListener('click', function () { neustart(false); });
    document.getElementById('b-hilfe').addEventListener('click', function () { WT.UI.hilfeZeigen(); });
    document.getElementById('b-einst').addEventListener('click', function () { WT.UI.einstellungenZeigen(); });
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); tempoSetzen(tempo === 0 ? vorPause : 0); }
      if (e.key === '1') tempoSetzen(1);
      if (e.key === '2') tempoSetzen(2);
      if (e.key === '4') tempoSetzen(4);
      if (e.key === 'f' || e.key === 'F') WT.UI.fotomodus(!WT.UI.fotoOffen());
      if (e.key === 'Escape' && WT.UI.fotoOffen()) WT.UI.fotomodus(false);
      var zoom = { '+': 'rein', '-': 'raus', '0': 'ganz', q: 'links', Q: 'links', e: 'rechts', E: 'rechts' }[e.key];
      if (zoom) { var z = document.querySelector('[data-aktion=zoom][data-wert=' + zoom + ']'); if (z) z.click(); }
    });

    WT.UI.aktualisieren(stand);
    ohneKlickErledigen();
    tempoSetzen(1);
    window.requestAnimationFrame(bild);
  }

  WT.Main = {
    bestenliste: bestenliste, kranStarten: kranStarten,
    aktion: aktion, stand: function () { return stand; }, neustart: neustart, tempo: function () { return tempo; },
    weiter: function () { tempoSetzen(vorPause); },
    einstellungen: function () { return einst; }, einstellungSetzen: einstellungSetzen, stoerfallBeheben: stoerfallBeheben,
    spielstandText: spielstandText, platzInfo: platzInfo, platzSichern: platzSichern, platzText: platzText, spielstandLesen: spielstandLesen, spielstandSetzen: spielstandSetzen, toast: toast
  };
  window.addEventListener('DOMContentLoaded', start);
})(typeof window !== 'undefined' ? window : globalThis);
