/* ==========================================================================
   Werft-Tycoon – Bedienoberfläche (Panels, Knöpfe, Entscheidungsfenster).
   Liest den Spielstand und ruft für jede Aktion WT.Main.aktion(...) auf.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var D = WT.DATA, L = WT.Logic;

  var el = {};
  var lieferWahl = null;        // Auswahl im Lieferantenfenster
  var modalSchluessel = null;   // damit das Fenster nicht bei jedem Update flackert

  function $(id) { return document.getElementById(id); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function kw(woche) { var k = L.kalender(woche); return 'KW ' + k.kw + '/' + k.jahr; }
  function prozent(x) { return Math.round(Math.max(0, Math.min(1, x)) * 100); }

  // Eigene Liniensymbole statt Emojis: sehen in jedem Browser gleich aus und passen zur Schrift.
  // Jedes Symbol ist ein SVG-Pfad auf einem 24×24-Raster. kreis() schreibt einen Kreis als Pfad.
  function kreis(x, y, r) { return 'M' + (x - r) + ' ' + y + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0'; }
  var WOLKE = 'M7 16h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 16z';
  var SYMBOLE = {
    anker: kreis(12, 4.5, 2) + 'M12 6.5V21M8 10h8M4.5 14a7.5 7.5 0 0 0 15 0M3 15.5l1.5-1.5 1.5 1.5M18 15.5l1.5-1.5 1.5 1.5',
    zahnrad: kreis(12, 12, 3) + kreis(12, 12, 6.5) + 'M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
    haken: 'M5 12.5l4.5 4.5L19 7',
    pause: 'M9 6v12M15 6v12',
    kamera: 'M3.5 8h3.5l2-3h6l2 3h3.5v11h-17z' + kreis(12, 13, 3.6),
    play: 'M8 5l11 7-11 7z',
    vor: 'M3 6l8 6-8 6zM12 6l8 6-8 6z',
    vorvor: 'M1.5 7l6.5 5-6.5 5zM8.75 7l6.5 5-6.5 5zM16 7l6.5 5-6.5 5z',
    uhr: kreis(12, 12, 9) + 'M12 7v5l3.5 2',
    stopp: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 12h8',
    warnung: 'M12 3l10 18H2zM12 10v5M12 18v.01',
    fabrik: 'M3 21V10l6 4v-4l6 4V4h4v17zM2 21h20M7 17h2M12 17h2',
    kran: 'M7 21V3M3 5h18M7 3L3 5M7 3l9 2M18 5v7M16 12h4v2.5h-4zM4 21h6',
    ort: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11z' + kreis(12, 10, 2),
    buch: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7.5h6M9 11h6',
    leute: kreis(9, 8, 3) + kreis(17, 9.5, 2.3) + 'M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15.5 14.6c3 0 5.5 2 5.5 5.4',
    kurve: 'M3 20h18M4 16l5-5 4 3 7-8M16 6h4v4',
    saeulen: 'M3 9h18L12 4zM6 9v9M10 9v9M14 9v9M18 9v9M3 20.5h18',
    auge: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z' + kreis(12, 12, 3),
    pokal: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6',
    abwaerts: 'M3 6l6 6 4-4 8 8M15 16h6v-6',
    seite: 'M3 5h18v14H3zM3 15h18M8 15v-5h8v5',
    wuerfel: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12L4 7.5M12 12v9',
    buero: 'M5 21V4h14v17M3 21h18M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4',
    besteck: 'M7 3v18M5 3v5a2 2 0 0 0 4 0V3M17 21V3c-2 1-3 3-3 6v4h3',
    dusche: 'M5 21V7a3 3 0 0 1 6 0v1M7.5 8h7M9 12v1M11 12v2M13 12v1M10 15.5v1M12 15.5v1',
    kiste: 'M2 20h20M4 20v-6h7v6zM13 20v-6h7v6zM8 14V8h8v6z',
    schiff: 'M2 14h20l-3 6H5zM6 14V9h9v5M11 9V5h3v4',
    // Gewerke (Name = Schlüssel in data.js)
    stahl: 'M5 4h14v3h-5v10h5v3H5v-3h5V7H5z',
    maschine: kreis(12, 12, 2) + 'M12 10c0-4 1-7.5 3-7.5s1 5-3 7.5M13.7 13c3.5 2 5.6 5.4 4 6.6s-4.4-2.7-4-6.6M10.3 13c-3.5 2-7.6 2.2-8 .4s4.4-3.1 8-.4',
    elektro: 'M13 2L4 14h7l-1 8 9-12h-7z',
    technik: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
    innenausbau: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2zM5 18v2M19 18v2',
    // Wetter (Name = Schlüssel in data.js)
    sonnig: kreis(12, 12, 4) + 'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
    wolkig: 'M5 3.5v1.5M1.5 7H3M2.5 4.5l1 1M8.5 4.5l-1 1M3.6 9.6a3 3 0 1 1 5-3M8 20h10a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 8 20z',
    regen: WOLKE + 'M8.5 19l-1 2.5M12.5 19l-1 2.5M16.5 19l-1 2.5',
    sturm: WOLKE + 'M13 15.5l-3 4h4l-2 3',
    nebel: 'M3 7h18M5 11h14M3 15h18M7 19h10',
    schnee: 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.5L12 5l2.5-1.5M9.5 20.5L12 19l2.5 1.5'
  };
  var VOLL = { play: 1, vor: 1, vorvor: 1 };   // gefüllt statt Linie
  function sym(name) { return '<svg class="sym" aria-hidden="true"><use href="#s-' + name + '"/></svg>'; }
  function symboleAnlegen() {
    var inhalt = Object.keys(SYMBOLE).map(function (k) {
      return '<symbol id="s-' + k + '" viewBox="0 0 24 24"><path d="' + SYMBOLE[k] + '"' + (VOLL[k] ? ' fill="currentColor"' : '') + '/></symbol>';
    }).join('');
    document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' + inhalt + '</svg>');
  }

  function init() {
    symboleAnlegen();
    ['w-geld', 'w-kredit', 'w-ruf', 'w-zeit', 'w-wetter', 'projekte', 'angebote', 'personal', 'log', 'modal', 'modal-box', 'pause-hinweis', 'pause-grund', 'leiste', 'ziele', 'stoerfall', 'finanzen', 'reiter'].forEach(function (id) { el[id] = $(id); });
    document.body.classList.add('reiter-' + reiter);
    el['w-geld'].title = 'Antippen: Finanzen mit Verlauf und Bilanz';
    el['w-geld'].addEventListener('click', function (ev) { if (!ev.target.closest('button')) bereichZeigen('finanzen'); });
    // Spielstand aus einer Datei laden
    el['modal-box'].addEventListener('change', function (ev) {
      if (ev.target.id !== 'datei-laden' || !ev.target.files[0]) return;
      var leser = new FileReader();
      leser.onload = function () { ladenPruefen(String(leser.result)); };
      leser.readAsText(ev.target.files[0]);
    });
    // Ein Klick-Verteiler für alle Knöpfe mit data-aktion
    document.body.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-aktion]');
      if (!b || b.disabled) return;
      if (WT.Sound) WT.Sound.spiele('klick');
      klick(b.dataset);
    });
    werftMaus();
    // Schalter und Regler im Einstellungsfenster
    el['modal-box'].addEventListener('change', function (ev) {
      var e = ev.target.dataset.einst;
      if (!e) return;
      WT.Main.einstellungSetzen(e, ev.target.type === 'checkbox' ? ev.target.checked : Number(ev.target.value));
      if (WT.Sound) WT.Sound.spiele('klick');
    });
  }

  function klick(d) {
    var M = WT.Main;
    switch (d.aktion) {
      case 'annehmen':
        M.aktion(function (s) { return L.annehmen(s, Number(d.id)); });
        break;
      case 'personal':
        M.aktion(function (s) { return L.personalAendern(s, d.gewerk, d.art, Number(d.delta)); });
        break;
      case 'tempo':
        M.aktion(function (s) { return L.tempoSetzen(s, Number(d.id), d.wert); });
        break;
      case 'essen':
        M.aktion(function (s) { return L.essenSetzen(s, d.id); });
        break;
      case 'meister':
        M.aktion(function (s) { return L.meisterEinstellen(s, d.id); });
        break;
      case 'weiterspielen':
        M.aktion(function (s) { return L.weiterspielen(s); });
        break;
      case 'extra':
        M.aktion(function (s) { return L.extraUmschalten(s, Number(d.id), d.extra); });
        break;
      case 'besuch':
        M.aktion(function (s) { return L.besuchen(s, D.kunden[Number(d.id)].name); });
        break;
      case 'fest':
        M.aktion(function (s) { return L.werftfest(s); });
        break;
      case 'forschung':
        M.aktion(function (s) { return L.forschungStarten(s, d.id); });
        break;
      case 'gf':
        M.aktion(function (s) { return d.id === 'weg' ? L.gfEntlassen(s) : L.gfEinstellen(s, d.id); });
        break;
      case 'partner':
        M.aktion(function (s) { return L.partnerBestellen(s, Number(d.id), d.partner); });
        break;
      case 'standort':
        M.aktion(function (s) { return L.standortStarten(s, d.ort, d.id); });
        break;
      case 'rueckkauf':
        M.aktion(function (s) { return L.staatsanteilZurueckkaufen(s); });
        break;
      case 'ausbau':
        M.aktion(function (s) { return L.ausbauen(s, d.id); });
        break;
      case 'vorrat':
        M.aktion(function (s) { return L.vorratKaufen(s); });
        break;
      case 'kredit':
        M.aktion(function (s) { return d.art === 'auf' ? L.kreditAufnehmen(s) : L.kreditTilgen(s); });
        break;
      case 'liefer':
        lieferWahl[d.material] = d.lieferant;
        modalSchluessel = null;
        aktualisieren(M.stand());
        break;
      case 'bestellen':
        M.aktion(function (s) { return L.lieferantenWaehlen(s, lieferWahl); });
        break;
      case 'option':
        M.aktion(function (s) { return L.entscheiden(s, Number(d.index)); });
        break;
      case 'neustart':
        frageOffen = false;
        M.neustart(true, d.id || null);
        break;
      case 'hineinschauen':
        tippZeigen(null);
        if (bild3d()) { kam().halle(Number(d.id)); kameraGeaendert(); }
        break;
      case 'neustart-frage':
        neustartFragen();
        break;
      case 'gebot':
        M.aktion(function (s) { return L.gebotSetzen(s, Number(d.id), d.wert); });
        break;
      case 'kran':
        tippZeigen(null);
        M.kranStarten(Number(d.id));
        break;
      case 'reparatur-an':
        M.aktion(function (s) { return L.reparaturAnnehmen(s); });
        break;
      case 'reparatur-ab':
        M.aktion(function (s) { return L.reparaturAblehnen(s); });
        break;
      case 'rueckblick-zu':
        M.aktion(function (s) { s.rueckblick = null; return { ok: true }; });
        break;
      case 'platz-sichern':
        if (M.platzSichern(Number(d.id))) { modalSchluessel = null; aktualisieren(M.stand()); }
        break;
      case 'platz-laden':
        ladenPruefen(M.platzText(Number(d.id)));
        break;
      case 'neustart-nein':
        frageOffen = false;
        modalSchluessel = null;
        aktualisieren(M.stand());
        break;
      case 'werft-zu':
        tippZeigen(null);
        break;
      case 'foto':
        fotomodus(!fotoAn);
        break;
      case 'foto-rundflug':
        rundflug = !rundflug;
        document.querySelector('[data-aktion=foto-rundflug]').classList.toggle('an', rundflug);
        if (rundflug) rundflugSchritt();
        break;
      case 'foto-speichern':
        fotoSpeichern();
        break;
      case 'zoom':
        if (!bild3d()) break;
        if (d.wert === 'ganz') kam().ganz();
        else if (d.wert === 'links' || d.wert === 'rechts') kam().drehen(d.wert === 'links' ? 0.35 : -0.35, 0);
        else kam().zoomen(d.wert === 'rein' ? 1.5 : 1 / 1.5);
        kameraGeaendert();
        break;
      case 'bericht-zu':
        M.aktion(function (s) { s.bericht = null; return { ok: true }; });
        break;
      case 'stufe':
        M.einstellungSetzen('stufe', d.id);
        modalSchluessel = null;
        aktualisieren(M.stand());
        break;
      case 'tut-weiter': case 'tut-zurueck': case 'tut-ok': case 'tut-aus':
        tutKlick(d.aktion);
        break;
      case 'tutorial-neu':
        hilfeOffen = false;
        modalSchluessel = null;
        M.aktion(function (s) { return L.tutorialSetzen(s, true); });
        break;
      case 'hilfe-zu':
        modalSchluessel = null;
        hilfeOffen = false;
        einstOffen = false;
        aktualisieren(M.stand());
        break;
      case 'weiter':
        M.weiter();
        break;
      case 'reiter':     // Handy: Bereich wechseln
        bereichZeigen(d.id);
        break;
      case 'rechts':     // PC: rechte Spalte Logbuch oder Finanzen
        rechts = d.id;
        aktualisieren(M.stand());
        break;
      case 'fin-bereich':
        WT.Finanzen.bereich(d.id);
        aktualisieren(M.stand());
        break;
      case 'sichern':
        spielstandSichern();
        break;
      case 'datei-waehlen':
        $('datei-laden').click();
        break;
      case 'text-laden':
        ladenPruefen($('stand-text').value);
        break;
      case 'text-kopieren':
        var feld = $('stand-text');
        feld.value = M.spielstandText();
        feld.select();
        try { navigator.clipboard.writeText(feld.value); } catch (e) { /* markiert ist er trotzdem */ }
        break;
      case 'laden-ja':
        var neu = ladenStand;
        ladenStand = null; einstOffen = false; modalSchluessel = null;
        M.spielstandSetzen(neu);
        break;
      case 'laden-nein':
        ladenStand = null; modalSchluessel = null;
        aktualisieren(M.stand());
        break;
      case 'stoerfall':      // Eingreifen: Kamera fährt zur Stelle (damit man sieht, wo es war) und der Störfall ist behoben
        if (bild3d() && M.stand().stoerfall) { kam().fokus(M.stand().stoerfall.ort); kameraGeaendert(); }
        tippZeigen(null);
        M.stoerfallBeheben();
        break;
      case 'einklappen':     // Entscheidung kurz wegklappen, Spiel bleibt pausiert
        eingeklappt = true;
        modalSchluessel = null;
        aktualisieren(M.stand());
        break;
      case 'aufklappen':
        eingeklappt = false;
        modalSchluessel = null;
        aktualisieren(M.stand());
        break;
    }
  }

  /* ---------- Kopfzeile -------------------------------------------------- */
  function kreditKnopf(s, art, text, klasse) {
    var geht = art === 'auf' ? s.kredit < L.kreditLinie(s) : s.kredit > 0 && s.geld > 0;
    return '<button class="' + (klasse || '') + '" data-aktion="kredit" data-art="' + art + '" title="' + L.euro(D.finanzen.kreditSchritt) + (art === 'auf' ? ' aufnehmen' : ' tilgen') + '"' +
      (geht ? '' : ' disabled') + '>' + text + '</button>';
  }
  /* ---------- Zahlen laufen sanft zum neuen Wert ------------------------ */
  // zeigen(wert) schreibt den Zwischenwert; große Sprünge blinken kurz und zeigen den Betrag.
  var laeufe = {}, kopfWoche = 0;
  var ruhig = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function zahlLaufen(art, ziel, zeigen, schwelle, sprungText) {
    var l = laeufe[art];
    if (!l || ruhig) { laeufe[art] = { wert: ziel, nach: ziel }; zeigen(ziel); return; }
    l.zeigen = zeigen;
    if (ziel !== l.nach) {
      var diff = ziel - l.nach;
      if (Math.abs(diff) >= schwelle) sprungZeigen(el['w-' + art], diff, sprungText(diff));
      l.von = l.wert; l.nach = ziel; l.t0 = performance.now();
      root.cancelAnimationFrame(l.bild);
      l.bild = root.requestAnimationFrame(function schritt(jetzt) {
        var a = Math.min(1, (jetzt - l.t0) / 700), weich = 1 - Math.pow(1 - a, 3);
        l.wert = l.von + (l.nach - l.von) * weich;
        l.zeigen(l.wert);
        if (a < 1) l.bild = root.requestAnimationFrame(schritt);
      });
      // Falls der Browser keine Bilder malt (Fenster verdeckt): Endwert trotzdem zeigen
      setTimeout(function () { if (performance.now() - l.t0 >= 700) { l.wert = l.nach; l.zeigen(l.wert); } }, 750);
    }
    zeigen(l.wert);
  }
  function sprungZeigen(kachel, diff, text) {
    var art = diff > 0 ? 'plus' : 'minus', r = kachel.getBoundingClientRect(), z = document.createElement('span');
    kachel.classList.remove('blitz-plus', 'blitz-minus');
    void kachel.offsetWidth;   // Animation neu starten
    kachel.classList.add('blitz-' + art);
    z.className = 'sprung ' + art; z.textContent = text;
    z.style.left = (r.left + r.width / 2) + 'px'; z.style.top = (r.bottom + 2) + 'px';
    document.body.appendChild(z);
    setTimeout(function () { z.remove(); }, 1700);
  }

  function kopf(s) {
    if (s.woche < kopfWoche) laeufe = {};   // neues Spiel: nicht vom alten Stand aus zählen
    kopfWoche = s.woche;
    var b = s.bilanz, saldo = b.lohn + b.fix + b.zinsen + b.material + b.einnahmen + b.sonstiges;
    el['w-geld'].innerHTML = '<span class="label" title="So weit darf das Konto kurz ins Minus. Darunter springt die Bank mit Notkredit ein, solange die Kreditlinie reicht.">Kontostand · Dispo ' + L.euro(L.dispoRahmen(s)) + '</span><b class="' + (s.geld < 0 ? 'minus' : '') + '">' +
      L.euro(s.geld) + '</b><small class="' + (saldo < 0 ? 'minus' : 'plus') + '">' + (saldo >= 0 ? '+' : '') + L.euro(saldo) + '/Wo</small>';
    var linie = L.kreditLinie(s), idx = s.preisIndex;
    el['w-kredit'].innerHTML = '<span class="label" title="Baukredit: rund 6 % Zinsen im Jahr. Die Kreditlinie wächst mit Ruf und offenen Restzahlungen deiner Kunden.">Baukredit · Linie ' + L.euro(linie) + '</span>' +
      '<b>' + L.euro(s.kredit) + '</b>' +
      kreditKnopf(s, 'auf', '+', 'mini') + kreditKnopf(s, 'ab', '−', 'mini') +
      ' <span class="index ' + (idx > 1.05 ? 'teuer' : (idx < 0.95 ? 'billig' : '')) + '" title="Materialpreis-Index. Bezahlt wird bei Lieferung zum Tagespreis, außer beim Festpreis-Lieferanten.">Material ' + Math.round(idx * 100) + ' %</span>';
    el['w-ruf'].innerHTML = '<span class="label">Ruf</span><b>' + Math.round(s.ruf) + '</b> / 100<div class="rufbalken"><i style="width:' + s.ruf + '%"></i></div>';
    zahlLaufen('geld', s.geld, function (w) { el['w-geld'].querySelector('b').textContent = L.euro(Math.round(w)); }, 200000,
      function (d) { return (d > 0 ? '+' : '−') + L.euro(Math.abs(d)); });
    zahlLaufen('ruf', s.ruf, function (w) {
      el['w-ruf'].querySelector('b').textContent = Math.round(w);
      el['w-ruf'].querySelector('.rufbalken i').style.width = w + '%';
    }, 1, function (d) { return (d > 0 ? '+' : '−') + Math.round(Math.abs(d)) + ' Ruf'; });
    el['w-zeit'].innerHTML = '<span class="label">Datum</span><b>' + kw(s.woche) + '</b>';
    var w = D.wetter.arten[s.wetter];
    el['w-wetter'].innerHTML = '<span class="label">Wetter an der Ems</span><b>' + sym(s.wetter) + ' ' + w.name + '</b>';
  }

  /* ---------- Projekte --------------------------------------------------- */
  var PIPELINE = D.ablauf.map(function (a) { return [a.id, a.name]; }).concat([['ausruestung', 'Ausrüstung'], ['ueberfuehrung', 'Ems'], ['probefahrt', 'Probefahrt']]);
  var RUMPF = ['paneele', 'sektionen', 'bloecke', 'dock'];   // in der Karte zu einer Zeile zusammengefasst

  function paketStatus(s, p, paket) {
    var a = p.arbeit[paket];
    if (L.fertig(p, paket)) return ['ok', 'fertig', 'haken'];
    if (paket === 'dock' && p.wartetAufDock) return ['warn', 'wartet auf freies Dock', 'uhr'];
    var mat = p.material[D.pakete[paket].material];
    var aktivListe = L.aktivePakete(p);
    if (aktivListe.indexOf(paket) < 0) return ['', 'später'];
    if (p.gestoppt || p.stopp > 0) return ['warn', 'Stillstand', 'stopp'];
    if (mat && !mat.da) return ['warn', 'Material ' + kw(mat.ankunft), 'uhr'];
    if (paket === 'technik' && p.arbeit.elektro.ist < p.arbeit.elektro.soll * 0.5) return ['warn', 'wartet auf Elektro', 'uhr'];
    var g = L.GEWERK_VON[paket];
    if (s.personal[g].stamm + s.personal[g].leih === 0) return ['warn', 'keine Leute', 'warnung'];
    if (p.wartetAuf && p.wartetAuf.indexOf(paket) >= 0) return ['warn', 'alle Leute am anderen Schiff', 'uhr'];
    return ['', 'läuft (' + Math.round(a.soll - a.ist) + ' MW offen)'];
  }

  function launeText(w) { return w >= 0.6 ? 'ändert gern noch was' : (w >= 0.4 ? 'ab und zu Sonderwünsche' : 'weiß, was er will'); }

  // Vertragsdaten oben in der Auftragskarte, so wie bei der Anfrage
  function vertragKopf(s, p) {
    var T = D.schiffe[p.typ], rest = p.frist - s.woche;
    var preis = p.preis * (1 + p.preisAenderung) * (1 - p.nachlass);
    var aenderung = [];
    if (p.preisAenderung) aenderung.push((p.preisAenderung > 0 ? '+' : '−') + Math.round(Math.abs(p.preisAenderung) * 100) + ' % Änderung');
    if (p.nachlass) aenderung.push('−' + Math.round(p.nachlass * 100) + ' % Nachlass');
    var strafeBisher = rest < 0 ? Math.min(-rest * p.strafe, p.preis * T.maxStrafeAnteil) : 0;
    var felder = [
      ['Preis', L.euro(preis) + (aenderung.length ? '<small>' + aenderung.join(', ') + '</small>' : '')],
      ['Anzahlung', L.euro(p.anzahlung)],
      ['Bei Ablieferung', L.euro(preis - p.anzahlung - strafeBisher) + (strafeBisher ? '<small>nach Strafe</small>' : '')],
      ['Strafe/Woche', L.euro(p.strafe) + (strafeBisher ? '<small class="frist-spaet">bisher ' + L.euro(strafeBisher) + '</small>' : '<small>max. ' + L.euro(p.preis * T.maxStrafeAnteil) + '</small>')]
    ];   // Mindestqualität steht bei den Qualitätsbalken
    return '<div class="titel"><b>' + T.name + ' „' + esc(p.name) + '"</b><span class="klein">' + esc(p.kunde) + kundeMarke(s, p.kunde) + ' · Kunde ' + launeText(p.wankelmut) +
      (p.prototyp ? ' · <b title="Neue Technik an Bord: Die erste Probefahrt ist schwerer.">Prototyp: ' + esc(p.prototyp) + '</b>' : '') +
      ((p.extras || []).length ? ' · <b title="Sonderwünsche: Die erste Probefahrt ist schwerer.">' + p.extras.map(function (id) { return esc(D.extras.liste[id].name); }).join(', ') + '</b>' : '') + '</span></div>' +
      '<div class="vertrag">' + felder.map(function (f) { return '<span><small>' + f[0] + '</small><b>' + f[1] + '</b></span>'; }).join('') + '</div>';
  }

  // Terminleiste: Bahn vom Vertragsstart bis zur Frist, heute, voraussichtliches Ende. Farbe nach Prognose (L.termine).
  var ENGPASS = { material: 'wartet auf Material', dock: 'das Dock ist noch belegt', stopp: 'Stillstand auf der Baustelle', ems: 'wartet auf genug Wasser in der Ems' };
  function engpassText(e) {
    if (!e) return '';
    if (e.indexOf('leute:') === 0) return 'Engpass: zu wenig Leute im Gewerk ' + D.gewerke[e.slice(6)].name + '. Mehr Leute einstellen oder schneller arbeiten.';
    return 'Engpass: ' + ENGPASS[e] + '.';
  }
  function terminLeiste(s, p, t) {
    var T = D.schiffe[p.typ], ende = t.ende, rest = p.frist - s.woche;
    var bis = Math.max(p.frist, ende || p.frist + 6, s.woche) + 1, spanne = Math.max(1, bis - p.start);
    function pos(w) { return (Math.max(0, Math.min(1, (w - p.start) / spanne)) * 100).toFixed(1) + '%'; }
    var kopf, unter;
    if (ende == null) {
      kopf = 'Mit der heutigen Belegschaft nicht absehbar';
      unter = 'Frist ' + kw(p.frist);
    } else {
      kopf = 'Voraussichtlich fertig ' + kw(ende);
      if (t.puffer > 0) unter = t.puffer + (t.puffer === 1 ? ' Woche' : ' Wochen') + ' vor der Frist';
      else if (t.puffer === 0) unter = 'genau zur Frist';
      else unter = -t.puffer + (t.puffer === -1 ? ' Woche' : ' Wochen') + ' nach der Frist, Strafe ca. ' + L.euro(Math.min(-t.puffer * p.strafe, p.preis * T.maxStrafeAnteil));
    }
    if (rest < 0) unter = 'Frist ' + kw(p.frist) + ' ist seit ' + -rest + (rest === -1 ? ' Woche' : ' Wochen') + ' vorbei. ' + unter;
    var hinweis = t.stufe === 'gut' ? '' : engpassText(t.engpass) ||
      (p.tempo !== 'druck' ? 'Es ist einfach viel Arbeit. „Unter Druck“ holt Zeit auf, kostet aber Qualität und Kraft.' : '');
    return '<div class="termin ' + t.stufe + '" title="Prognose mit der heutigen Belegschaft und dem gewählten Tempo, ohne Zwischenfälle">' +
      '<div class="termin-text"><b>' + kopf + '</b><span>' + unter + '</span></div>' +
      '<div class="termin-bahn">' +
        '<i class="vorbei" style="width:' + pos(s.woche) + '"></i>' +
        (ende != null ? '<i class="rest" style="left:' + pos(s.woche) + ';width:calc(' + pos(ende) + ' - ' + pos(s.woche) + ')"></i><i class="ende" style="left:' + pos(ende) + '"></i>' : '') +
        '<i class="frist" style="left:' + pos(p.frist) + '"><span>Frist ' + kw(p.frist) + '</span></i>' +
      '</div>' +
      (hinweis ? '<div class="termin-hinweis">' + hinweis + '</div>' : '') +
      '</div>';
  }

  function projektKarte(s, p, t) {
    var T = D.schiffe[p.typ];
    var phaseIdx = p.phase === 'nachbesserung' ? PIPELINE.length - 2 : -1;
    PIPELINE.forEach(function (ph, i) { if (ph[0] === p.phase) phaseIdx = i; });
    var pipe = PIPELINE.map(function (ph, i) {
      var cls = i < phaseIdx ? 'fertig' : (i === phaseIdx ? 'jetzt' : '');
      var name = (p.phase === 'nachbesserung' && ph[0] === 'ausruestung') ? 'Nachbesserung' : ph[1];
      return '<span class="' + cls + '">' + name + '</span>';
    }).join('');

    function zeile(name, ist, soll, st) {
      return '<span>' + name + '</span><div class="balken"><i style="width:' + prozent(soll ? ist / soll : 1) + '%"></i></div><span class="status ' + st[0] + '" title="' + esc(st[1]) + '">' + (st[2] ? sym(st[2]) + ' ' : '') + st[1] + '</span>';
    }
    // Rumpf = Paneele + Sektionen + Blöcke + Dockmontage; Status kommt vom gerade laufenden Teil
    var rIst = 0, rSoll = 0, rAktiv = null;
    RUMPF.forEach(function (k) { rIst += p.arbeit[k].ist; rSoll += p.arbeit[k].soll; if (!rAktiv && !L.fertig(p, k)) rAktiv = k; });
    var rSt = rAktiv ? paketStatus(s, p, rAktiv) : ['ok', 'fertig', 'haken'];
    if (rAktiv && rSt[1].indexOf('läuft') === 0) rSt = ['', D.pakete[rAktiv].name + ': ' + rSt[1].replace('läuft (', '').replace(')', '')];
    var zeilen = zeile('Rumpf (Stahl)', rIst, rSoll, rSt);
    ['leitungen'].concat(L.AUSRUESTUNG).forEach(function (k) {
      zeilen += zeile(D.pakete[k].name, p.arbeit[k].ist, p.arbeit[k].soll, paketStatus(s, p, k));
    });

    var qual = '';
    L.GEWERKE.forEach(function (g) {
      var q = L.qualitaet(p, g), hat = p.qual[g].menge > 0;
      qual += '<span>' + D.gewerke[g].name + '</span><div class="balken q' + (hat && q < p.minQualitaet ? ' schwach' : '') + '"><i style="width:' + (hat ? q : 0) + '%"></i><span class="marke" style="left:' + p.minQualitaet + '%"></span></div>' +
        '<span class="status">' + (hat ? Math.round(q) : '–') + ' / min. ' + p.minQualitaet + '</span>';
    });

    var chips = Object.keys(p.material).map(function (m) {
      var mat = p.material[m], Lf = L.lieferant(mat.lieferant);
      var cls = mat.da ? 'da' : (mat.gemeldet ? 'spaet' : '');
      var text = D.material[m].name + ': ' + (mat.da ? '✓ da' : kw(mat.ankunft));
      return '<span class="chip ' + cls + '" title="' + esc(Lf.name) + '">' + esc(text) + '</span>';
    }).join('');

    var tempo = tempoKnoepfe(s, p);

    // Partnerwerften: Module bestellen oder Ankunft anzeigen
    var spaet = ['ausruestung', 'ueberfuehrung', 'probefahrt', 'nachbesserung'].indexOf(p.phase) >= 0;
    var partner = Object.keys(D.partner).map(function (id) {
      var P = D.partner[id], x = p.partner && p.partner[id];
      if (x) chips += '<span class="chip ' + (x.da ? 'da' : '') + '">' + esc(P.modul) + ': ' + (x.da ? '✓ da' : kw(x.ankunft)) + '</span>';
      if (x || spaet) return '';
      return '<button data-aktion="partner" data-id="' + p.id + '" data-partner="' + id + '" title="' + esc(P.text) + '">' + sym('fabrik') + ' ' + esc(P.modul) + ' aus ' + esc(P.name) + ' · ' + L.euro(L.partnerKosten(p, id)) +
        ' · −' + Math.round(P.anteil * 100) + ' % ' + esc(D.pakete[P.paket].name) + '</button>';
    }).join('');

    return '<div class="projekt ' + t.stufe + '">' + vertragKopf(s, p) + terminLeiste(s, p, t) +
      '<div class="pipeline">' + pipe + '</div>' +
      '<div class="spalten"><div><h3>Arbeit (MW = Mann-Wochen)</h3><div class="zeilen">' + zeilen + '</div></div>' +
      '<div><h3>Qualität (weiße Marke = Vertrag)</h3><div class="zeilen">' + qual + '</div></div></div>' +
      '<div class="chips">' + chips + '</div>' +
      '<div class="tempo"><span class="klein">Arbeitstempo:</span>' + tempo + '</div>' +
      (kranKnopf(s, p) ? '<div class="tempo">' + kranKnopf(s, p) + '<span class="klein">freiwillig, einmal je Schiff</span></div>' : '') +
      (partner ? '<div class="tempo partner"><span class="klein">Partnerwerften:</span>' + partner + '</div>' : '') +
      '</div>';
  }

  function tempoKnoepfe(s, p) {
    return Object.keys(D.tempo).map(function (t) {
      var staat = t === 'druck' && s.krise && s.krise.staat && !s.krise.zurueckgekauft;   // Auflage des Staates
      var rat = t === 'druck' && L.betriebsrat(s) === 'streng';                           // Betriebsrat stimmt nicht zu
      return '<button data-aktion="tempo" data-id="' + p.id + '" data-wert="' + t + '" class="' + (p.tempo === t ? 'aktiv' : '') + '"' +
        (staat ? ' disabled title="Auflage des Staates"' : rat ? ' disabled title="Der Betriebsrat stimmt nicht zu (Stimmung unter ' + L.ratGrenze(s) + ')"' : '') + '>' + D.tempo[t].name + '</button>';
    }).join('');
  }

  function projekte(s) {
    var t = L.termine(s);
    var html = s.projekte.map(function (p) { return projektKarte(s, p, t[p.id]); }).join('');
    el.projekte.innerHTML = html || '<p class="leer">Kein Schiff in Arbeit. Die Halle hallt. Nimm unten einen Auftrag an.</p>';
  }

  // Werft ausbauen: je Gebäude die nächste Stufe. Ausführlich im Fenster des Gebäudes (Klick ins Werftbild).
  function ausbauBox(s) {
    var stand = L.ausbauStand(s);
    var zeilen = Object.keys(D.ausbau).map(function (id) {
      var x = stand[id], st = L.ausbauNaechste(s, id), name = esc(D.ausbau[id].name) + ': <b>' + (st ? esc(st.name) : '') + '</b>';
      if (!st) return '';
      if (x && x.bauBis != null) return '<div class="ausbau-zeile"><span>' + name + '<small>im Bau, fertig ' + kw(x.bauBis) + '</small></span></div>';
      if (s.ruf < st.ruf) return '';
      return '<div class="ausbau-zeile"><span>' + name + '<small>' + wirkungText(st.wirkung) + '</small><small>' + L.euro(st.kosten) +
        (st.unterhalt ? ', danach ' + L.euro(st.unterhalt) + '/Wo' : '') + '</small></span><button data-aktion="ausbau" data-id="' + id + '">Bauen</button></div>';
    }).join('');
    var stamm = D.kunden.filter(function (k) { return L.kundenStatus(s, k.name) === 'stamm'; }).length;
    var sauer = D.kunden.filter(function (k) { return L.kundenStatus(s, k.name) === 'veraergert'; }).length;
    zeilen += '<div class="ausbau-zeile"><span>Reedereien: <b>' + (stamm ? stamm + ' Stammkunde' + (stamm > 1 ? 'n' : '') : 'noch keine Stammkunden') + '</b>' +
      (sauer ? ' · ' + sauer + ' verärgert' : '') + '<small>Pflegen im Haus der Reedereien am Hafen (Werftbild)</small></span></div>';
    var ch = s.chronik || [];
    if (ch.length) zeilen += '<div class="ausbau-zeile"><span>Werftchronik: <b>' + ch.length + ' Schiff' + (ch.length > 1 ? 'e' : '') + ' abgeliefert</b>' +
      '<small>Rekorde und Modelle im Pavillon hinter dem Haus der Reedereien (Werftbild)</small></span></div>';
    var F = L.forschungStand(s);
    if (L.wirkung(s, 'forschung')) {
      zeilen += '<div class="ausbau-zeile"><span>Forschung: <b>' + (F.laeuft ? esc(D.forschung.projekte[F.laeuft.id].name) : 'nichts in Arbeit') + '</b><small>' +
        (F.laeuft ? 'fertig ' + kw(F.laeuft.bis) : F.fertig.length + ' von ' + Object.keys(D.forschung.projekte).length + ' fertig · Projekte im Technischen Büro wählen') + '</small></span></div>';
    }
    var gf = L.gfAktuell(s);
    if (gf || s.ruf >= D.geschaeftsfuehrer.ab) {
      zeilen += '<div class="ausbau-zeile"><span>Geschäftsführung: <b>' + (gf ? esc(gf.name) : 'noch niemand') + '</b><small>' +
        (gf ? esc(gf.titel) + ' · ' + esc(gf.vorteil) : 'Kandidaten stellen sich in der Verwaltung vor.') + '</small></span></div>';
    }
    return zeilen ? '<div class="angebot ausbau"><div><b>' + sym('kran') + ' Werft ausbauen</b>' + zeilen +
      '<div class="daten">Mehr zu jedem Ausbau: aufs Gebäude im Werftbild tippen.</div></div></div>' : '';
  }
  // Wirkung einer Ausbaustufe in kurzen Worten (gleiche Werte werden zusammengefasst)
  function wirkungText(w) {
    var teile = [];
    function gruppiert(obj, muster) {
      var nachWert = {};
      Object.keys(obj).forEach(function (k) { (nachWert[obj[k]] = nachWert[obj[k]] || []).push(k === 'alle' ? 'alle Arbeiten' : D.pakete[k].name); });
      Object.keys(nachWert).forEach(function (v) { teile.push(muster(nachWert[v].join(', '), Number(v))); });
    }
    if (w.leistung) gruppiert(w.leistung, function (n, v) { return n + ' +' + Math.round(v * 100) + ' % schneller'; });
    if (w.qualitaet) gruppiert(w.qualitaet, function (n, v) { return 'Qualität ' + n + ' +' + v; });
    if (w.seltener) teile.push('weniger Störungen');
    if (w.verzug) teile.push('Lieferverzug −' + Math.round(w.verzug * 100) + ' %');
    if (w.rabatt) teile.push('Material −' + Math.round(w.rabatt * 100) + ' %');
    if (w.kreditLinie) teile.push('Kreditlinie +' + L.euro(w.kreditLinie));
    if (w.zins) teile.push('Zinsen −' + Math.round(w.zins * 100) + ' %');
    if (w.stimmung) teile.push('Stimmung +' + w.stimmung);
    if (w.besucher) teile.push('Führungen ca. ' + L.euro(D.besucher.proWoche * w.besucher) + '/Wo');
    if (w.ausdockKunde) teile.push('Kunde +' + w.ausdockKunde + ' Zufriedenheit beim Ausdocken');
    if (w.ausdockRuf) teile.push('Ruf +' + w.ausdockRuf + ' bei jedem Ausdocken');
    if (w.azubis) teile.push(w.azubis + ' Azubis je Jahr');
    if (w.forschung) teile.push('eigene Forschung möglich');
    if (w.abnahme) teile.push('Klassenabnahme ' + Math.round(w.abnahme * 100) + ' % seltener durchgefallen');
    if (w.mangelFinden) teile.push('findet versteckte Mängel vor der Probefahrt');
    if (w.forschungTempo) teile.push('Forschung ' + Math.round(w.forschungTempo * 100) + ' % schneller');
    if (w.tiefgang) teile.push('Tiefgang −' + String(w.tiefgang).replace('.', ',') + ' m');
    if (w.preisTyp) Object.keys(w.preisTyp).forEach(function (t) { teile.push(D.schiffe[t].name + ' +' + Math.round(w.preisTyp[t] * 100) + ' % Preis'); });
    if (w.erholung) teile.push('Erschöpfung sinkt schneller');
    if (w.plusProGewerk) teile.push('+' + w.plusProGewerk + ' Leute je Gewerk');
    if (w.lager) teile.push('Lagerplatz +' + L.euro(w.lager) + ' für Stahl auf Vorrat');
    if (w.neueHalle) teile.push('zweite Dockhalle und zweiter Pierplatz');
    return teile.join(' · ');
  }
  // Ausbau eines Gebäudes im Fenster: fertige Stufen, nächste Stufe mit Knopf
  function ausbauEintrag(s, id) {
    var A = D.ausbau[id], x = L.ausbauStand(s)[id], n = L.ausbauStufe(s, id), st = L.ausbauNaechste(s, id), knopf = '';
    var kopf = '<b>' + sym('kran') + ' Ausbau ' + esc(A.name) + '</b>' + (A.stufen.length > 1 ? ' <span class="klein">Stufe ' + n + ' von ' + A.stufen.length + '</span>' : '');
    var fertig = A.stufen.slice(0, n).map(function (f) { return '<div class="daten">✓ ' + esc(f.name) + ': ' + wirkungText(f.wirkung) + '</div>'; }).join('');
    var inhalt;
    if (!st) inhalt = '<div class="daten">Voll ausgebaut.</div>';
    else if (x && x.bauBis != null) inhalt = '<div class="daten">Im Bau: <b>' + esc(st.name) + '</b>, fertig ' + kw(x.bauBis) + '.</div>';
    else {
      inhalt = '<div class="daten">Nächste Stufe: <b>' + esc(st.name) + '</b>. ' + esc(st.text) + '</div><div class="daten">Wirkung: ' + wirkungText(st.wirkung) + '</div>' +
        '<div class="daten">Kosten <b>' + L.euro(st.kosten) + '</b> · Bauzeit <b>' + st.wochen + ' Wo.</b>' + (st.unterhalt ? ' · danach <b>' + L.euro(st.unterhalt) + '</b>/Wo' : '') +
        (st.ruf ? ' · ab Ruf <b>' + st.ruf + '</b>' : '') + '</div>';
      knopf = '<button data-aktion="ausbau" data-id="' + id + '"' + (s.ruf >= st.ruf ? '' : ' disabled title="Ruf zu niedrig"') + '>Bauen</button>';
    }
    return '<div class="angebot ausbau"><div>' + kopf + fertig + inhalt + '</div>' + knopf + '</div>';
  }

  // Standorte: eigener Auftrag läuft oder kann gestartet werden
  function standorteBox(s) {
    return Object.keys(D.standorte).map(function (ort) {
      var O = D.standorte[ort], x = s.standorte && s.standorte[ort], inhalt;
      if (x) {
        var A = O.auftraege.filter(function (a) { return a.id === x.id; })[0];
        inhalt = '<div class="daten">Baut: <b>' + esc(A.name) + '</b> · noch ' + x.rest + ' Wo.' + (x.verzug ? ' · ' + x.verzug + ' Wo. Sturmverzug' : '') +
          ' · kostet ' + L.euro(A.kostenProWoche) + '/Wo</div>';
      } else {
        inhalt = O.auftraege.map(function (A) {
          var gewinn = A.preis - A.wochen * A.kostenProWoche;
          return '<button data-aktion="standort" data-ort="' + ort + '" data-id="' + A.id + '"' + (s.ruf >= A.ruf ? '' : ' disabled title="Ab Ruf ' + A.ruf + '"') + '>' +
            esc(A.name) + ' · ' + L.euro(A.preis) + ' · ' + A.wochen + ' Wo. · ca. ' + L.euro(gewinn) + ' Gewinn' + (s.ruf >= A.ruf ? '' : ' (ab Ruf ' + A.ruf + ')') + '</button>';
        }).join('');
      }
      return '<div class="angebot standort"><div><b>' + sym('ort') + ' ' + esc(O.name) + '</b>' + (O.wetterAnfaellig ? ' <span class="klein">· Montage im Freien, Sturm hält auf</span>' : '') + '<div class="knoepfe">' + inhalt + '</div></div></div>';
    }).join('');
  }

  // Krise: Hinweis und Rückkauf der Staatsanteile
  function kriseBox(s) {
    var k = s.krise, html = '';
    if (!k) return '';
    if (L.kriseLaeuft(s)) html += '<div class="angebot krise"><div><b>' + sym('warnung') + ' Krise bis ' + kw(k.ende) + '</b><div class="daten">Keine neuen Anfragen, höhere Stahlpreise. Kunden in früher Bauphase können stornieren.</div></div></div>';
    if (k.staat && !k.zurueckgekauft) {
      var R = D.krise.staat;
      html += '<div class="angebot krise"><div><b>' + sym('saeulen') + ' Staat hält ' + R.anteil + ' %</b><div class="daten">Auflagen: kein „Unter Druck“, höhere Löhne. ' +
        (s.zielErreicht ? 'Das Kreuzfahrtschiff ist abgeliefert, nur noch der Rückkauf fehlt zum Sieg!' : 'Für den Sieg musst du die Anteile zurückkaufen.') + '</div></div>' +
        '<button data-aktion="rueckkauf"' + (s.geld >= R.rueckkauf ? '' : ' disabled title="Dafür fehlt das Geld"') + '>Zurückkaufen · ' + L.euro(R.rueckkauf) + '</button></div>';
    }
    return html;
  }

  // Schafft die Werft die Frist, wenn sie die Anfrage heute annimmt?
  function angebotTermin(s, a) {
    var t = L.angebotTermin(s, a), text;
    if (t.ende == null) text = 'mit der heutigen Belegschaft nicht absehbar';
    else if (t.puffer >= 0) text = 'zu schaffen, fertig etwa ' + kw(t.ende) + (t.puffer ? ' (' + t.puffer + ' Wo. Puffer)' : ' (ohne Puffer)');
    else text = 'eher nicht zu schaffen: etwa ' + -t.puffer + ' Wo. zu spät' +
      (t.engpass && t.engpass.indexOf('leute:') === 0 ? ', es fehlen Leute im Gewerk ' + D.gewerke[t.engpass.slice(6)].name : '');
    return '<div class="daten termin-kurz ' + t.stufe + '" title="Prognose mit der heutigen Belegschaft, ohne Zwischenfälle"><i></i>Termin ' + text + '</div>';
  }

  // Ausschreibung: Gebot wählen, Chance auf den Zuschlag
  function ausschreibungZeile(s, a) {
    if (!a.ausschreibung) return '';
    var AS = D.ausschreibung, G = AS.gebote;
    var knoepfe = Object.keys(G).map(function (id) {
      return '<button class="gebot' + (a.ausschreibung.gebot === id ? ' aktiv' : '') + '" data-aktion="gebot" data-id="' + a.id + '" data-wert="' + id + '" title="' + esc(G[id].text) + '">' + esc(G[id].name) + '</button>';
    }).join('');
    return '<div class="daten" title="Ruf der ' + esc(AS.rivale.name) + ': ' + Math.round(L.rivaleRuf(s)) + '">Ausschreibung gegen die ' + esc(AS.rivale.name) + ' · Zuschlag etwa <b>' +
      Math.round(L.zuschlagChance(s, a) * 100) + ' %</b></div><div class="knoepfe">' + knoepfe + '</div>';
  }

  // Reparatur und Umbau außen am Pier: laufender Auftrag oder Anfrage
  function reparaturBox(s) {
    var x = s.reparatur, a = s.reparaturAnfrage, A;
    if (x) {
      A = L.reparaturArt(x.art);
      var anteil = Math.round(x.ist / A.arbeit * 100), spaet = s.woche > x.frist;
      return '<div class="angebot reparatur"><div><b>' + sym(A.gewerk) + ' ' + esc(A.name) + ' „' + esc(x.name) + '“</b>' +
        '<div class="daten">' + anteil + ' % · fertig bis <b class="' + (spaet ? 'minus' : '') + '">' + kw(x.frist) + '</b> · ' +
        (x.leute == null ? 'startet nächste Woche' : x.leute ? x.leute + ' ' + D.gewerke[A.gewerk].name + ' arbeiten' :
          '<span class="minus">niemand frei im Gewerk ' + D.gewerke[A.gewerk].name + '</span>') +
        ' · bringt ' + L.euro(A.preis) + '</div><div class="fortschritt"><i style="width:' + anteil + '%"></i></div></div></div>';
    }
    if (!a) return '';
    A = L.reparaturArt(a.art);
    return '<div class="angebot reparatur"><div><b>' + sym(A.gewerk) + ' Reparatur: ' + esc(A.name) + '</b> <span class="klein">· „' + esc(a.name) + '“, ' + esc(a.kunde) + '</span>' +
      '<div class="daten">' + esc(A.text) + '</div>' +
      '<div class="daten">Bringt <b>' + L.euro(A.preis) + '</b> · Material <b>' + L.euro(A.material) + '</b> sofort · <b>' + A.frist + ' Wo.</b> Zeit · bis ' + A.leute + ' Leute ' + D.gewerke[A.gewerk].name + '</div>' +
      '<div class="daten">Gearbeitet wird nur mit Leuten, die bei den Neubauten nichts zu tun haben. Anfrage gilt bis ' + kw(a.gueltigBis) + '.</div></div>' +
      '<div class="knoepfe"><button data-aktion="reparatur-an">Annehmen</button><button data-aktion="reparatur-ab">Ablehnen</button></div></div>';
  }

  function angebote(s) {
    var html = s.angebote.map(function (a) {
      var T = D.schiffe[a.typ];
      var dockFrei = L.kannAnnehmen(s, a.typ);
      var laune = launeText(a.wankelmut), v = L.mitExtras(a), gew = a.gewaehlt || [];
      var wuensche = (a.extras || []).map(function (id) {
        var X = D.extras.liste[id], an = gew.indexOf(id) >= 0;
        return '<button class="extra' + (an ? ' aktiv' : '') + '" data-aktion="extra" data-id="' + a.id + '" data-extra="' + id + '" title="' +
          esc(X.text + ' Frist +' + X.wochen + ' Wo., mehr Arbeit, erste Probefahrt schwerer.') + '">' + (an ? '✓ ' : '+ ') + esc(X.name) + ' +' + Math.round(X.preis * 100) + ' %</button>';
      }).join('');
      return '<div class="angebot"><div><b>' + T.name + ' „' + esc(a.name) + '"</b> <span class="klein">· ' + esc(a.kunde) + kundeMarke(s, a.kunde) + '</span>' +
        '<div class="daten">Preis <b>' + L.euro(v.preis) + '</b> · Frist <b>' + v.fristWochen + ' Wo.</b> · Strafe <b>' + L.euro(v.strafe) + '</b>/Wo · Qualität min. <b>' + a.minQualitaet + '</b></div>' +
        (dockFrei ? angebotTermin(s, a) : '') +
        (wuensche ? '<div class="daten">Sonderwünsche: ' + wuensche + '</div>' : '') + ausschreibungZeile(s, a) +
        '<div class="daten">Kunde ' + laune + ' · Angebot gilt bis ' + kw(a.gueltigBis) + '</div></div>' +
        '<button data-aktion="annehmen" data-id="' + a.id + '"' + (dockFrei ? '' : ' disabled title="Fertigungshalle und Docks sind voll verplant"') + '>Annehmen</button></div>';
    }).join('');
    el.angebote.innerHTML = kriseBox(s) + reparaturBox(s) + (html || '<p class="leer">Gerade keine Anfragen. Das Telefon schweigt beleidigt.</p>') + ausbauBox(s) + standorteBox(s);
  }

  /* ---------- Personal --------------------------------------------------- */
  // Zähler mit − und + für Stamm- oder Leihpersonal eines Gewerks
  function zaehler(s, g, art) {
    var pers = s.personal[g], n = pers.stamm + pers.leih;
    return '<span class="zaehler"><button data-aktion="personal" data-gewerk="' + g + '" data-art="' + art + '" data-delta="-1"' + (pers[art] ? '' : ' disabled') + '>−</button><b>' + pers[art] +
      '</b><button data-aktion="personal" data-gewerk="' + g + '" data-art="' + art + '" data-delta="1"' + (n >= L.maxProGewerk(s) ? ' disabled title="Umkleide voll: Sozialgebäude bauen"' : '') + '>+</button></span>';
  }
  function personal(s) {
    var bedarf = L.bedarf(s), einsatz = s.einsatz || {};
    var P = D.personal;
    var zeilen = L.GEWERKE.map(function (g) {
      var pers = s.personal[g], n = pers.stamm + pers.leih, e = einsatz[g] || 0, b = bedarf[g];
      // Lage in Worten statt drei nackter Zahlen
      var lage;
      if (n > b) lage = ['leerlauf', (n - b) + ' zu viel', b ? b + ' gebraucht' : 'keine Arbeit'];
      else if (n < b) lage = ['mangel', (b - n) + ' fehlen', b + ' gebraucht'];
      else if (b) lage = ['passt', '✓ passt', b + ' gebraucht'];
      else lage = ['', '–', 'keine Arbeit'];
      return '<tr><td>' + sym(g) + ' ' + D.gewerke[g].name + '</td><td>' + zaehler(s, g, 'stamm') + '</td><td>' + zaehler(s, g, 'leih') + '</td>' +
        '<td class="lage ' + lage[0] + '" title="' + e + ' arbeiten gerade">' + lage[1] + '<small>' + lage[2] + '</small></td><td>' + meisterZelle(s, g) + '</td></tr>';
    }).join('');
    el.personal.innerHTML =
      '<table class="personal"><tr><th>Gewerk</th><th>Stamm</th><th>Leih</th><th>Lage</th><th>Meister</th></tr>' + zeilen + '</table>' +
      '<div class="kosten">' +
      '<span>Erschöpfung' + (L.krankFaktor(s) < 1 ? ' – Krankmeldungen!' : '') + '</span><b class="' + ((s.muede || 0) >= D.erschoepfung.krankAb ? 'minus' : (s.muede || 0) >= 30 ? 'warn' : '') + '">' + Math.round(s.muede || 0) + ' %</b>' +
      '<span>Stimmung · Betriebsrat</span><b class="' + stimmungKlasse(s) + '">' + Math.round(L.stimmung(s)) + ' · ' + RAT[L.betriebsrat(s)] + '</b>' +
      '<span>Leiharbeiter am Markt noch frei</span><b>' + Math.max(0, L.leihFrei(s)) + ' von ' + L.leihMarkt(s) + '</b>' +
      '<span>Lohnkosten pro Woche</span><b>' + L.euro(L.lohnProWoche(s)) + '</b>' +
      '<span>Fixkosten, Unterhalt, Essen, Gehälter pro Woche</span><b>' + L.euro(L.fixProWoche(s)) + '</b>' +
      '</div>' +
      '<div class="hinweis"><b>Stamm:</b> ' + L.euro(P.stamm.lohn) + '/Wo, einstellen ' + L.euro(P.stamm.einstellen) + ', entlassen ' + L.euro(P.stamm.entlassen) + '.<br>' +
      '<b>Leih:</b> ' + L.euro(P.leih.lohn) + '/Wo, einstellen ' + L.euro(P.leih.einstellen) + ', jederzeit weg. Etwas langsamer und schlampiger. Der Markt ist begrenzt.<br>' +
      '<b>Meister:</b> ' + L.euro(D.meister.gehalt) + '/Wo, ab Ruf ' + D.meister.ab + '. Das Gewerk arbeitet ' + Math.round(D.meister.leistung * 100) + ' % schneller und ' +
      D.meister.qualitaet + ' Punkte sauberer, nach ' + D.meister.einarbeitung + ' Wochen Einarbeitung. Geht die Person in Rente, rechtzeitig eine Nachfolge einstellen.<br>' +
      '<b>Erschöpfung:</b> steigt bei „Unter Druck“. Müde Leute arbeiten langsamer und pfuschen, ab ' + D.erschoepfung.krankAb + ' % melden sich welche krank. Normal oder sorgfältig arbeiten lässt sie sinken.<br>' +
      '<b>Lage:</b> „gebraucht“ heißt, so viele Leute können an den gerade laufenden Arbeiten gleichzeitig mitmachen. ' +
      'Mehr Leute stehen nur herum und kosten trotzdem Lohn (gelb). Fehlen welche (rot), dauert der Bau länger. ' +
      'Wartet ein Schiff auf Material, wird in dem Gewerk niemand gebraucht.</div>';
  }

  /* ---------- Logbuch ---------------------------------------------------- */
  function logbuch(s) {
    el.log.innerHTML = s.log.slice(0, 50).map(function (e) {
      return '<li class="' + e.art + '"><span class="kw">' + kw(e.woche) + '</span>' + esc(e.text) + '</li>';
    }).join('');
  }

  /* ---------- Entscheidungsfenster -------------------------------------- */
  var hilfeOffen = false, frageOffen = false, einstOffen = false;
  var eingeklappt = false, letzteEntscheidung = null;

  function einstellungenFenster() {
    var E = WT.Main.einstellungen();
    var pausen = Object.keys(D.pauseTexte).map(function (k) {
      return '<label><input type="checkbox" data-einst="pause.' + k + '"' + (E.pause[k] ? ' checked' : '') + '>' + esc(D.pauseTexte[k].name) + '</label>';
    }).join('');
    var s = WT.Main.stand();
    var stufen = Object.keys(D.schwierigkeit).map(function (k) {
      var St = D.schwierigkeit[k];
      return '<button class="option' + (E.stufe === k ? ' gewaehlt' : '') + '" data-aktion="stufe" data-id="' + k + '"><b>' + esc(St.name) + '</b><span>' + esc(St.text) + '</span></button>';
    }).join('');
    return '<h2>Einstellungen</h2>' +
      '<h3>Schwierigkeit</h3><div class="optionen stufen">' + stufen + '</div>' +
      '<p class="klein">Gilt ab dem nächsten Neustart. Dieses Spiel läuft auf „' + esc(L.stufe(s).name) + '“.</p>' +
      '<h3>Automatisch pausieren, wenn …</h3><div class="einst">' + pausen + '</div>' +
      '<p class="klein">Bei Entscheidungen hält das Spiel immer an. Wer weniger Pausen einstellt, muss besser aufpassen. Das macht das Spiel schwerer.</p>' +
      '<h3>Tempo</h3><div class="einst">' +
      '<label><input type="checkbox" data-einst="eilen"' + (E.eilen ? ' checked' : '') + '>Ruhige Wochen schneller (wenn keine Anfrage annehmbar ist, » am Tempoknopf)</label>' +
      '<label><input type="checkbox" data-einst="stoerfaelle"' + (E.stoerfaelle ? ' checked' : '') + '>Störfälle im Werftbild (rechtzeitig anklicken, sonst kostet es)</label></div>' +
      '<h3>Bild</h3><div class="einst">' +
      '<label><input type="checkbox" data-einst="kino"' + (E.kino ? ' checked' : '') + '>Kino-Kamera: fährt bei Ausdocken, Taufe und Probefahrt selbst mit</label>' +
      '<label>Grafik <select data-einst="grafik">' + ['Niedrig (schwache Geräte)', 'Mittel', 'Hoch', 'Ultra (nur PC: Spiegelung im Wasser, schärfere Schatten, Kantenglättung)'].map(function (t, i) {
        return '<option value="' + i + '"' + (E.grafik === i ? ' selected' : '') + '>' + t + '</option>';
      }).join('') + '</select></label>' +
      '<label><input type="checkbox" data-einst="farbenblind"' + (E.farbenblind ? ' checked' : '') + '>Farbenblind-Modus: Blau, Gelb, Orange statt Grün, Gelb, Rot, dazu ✓ ! ✗</label></div>' +
      '<h3>Ton</h3><div class="einst">' +
      '<label><input type="checkbox" data-einst="ton"' + (E.ton ? ' checked' : '') + '>Töne an (Horn, Kasse, Warnungen)</label>' +
      '<label><input type="checkbox" data-einst="geraeusche"' + (E.geraeusche ? ' checked' : '') + '>Geräusche der Umgebung (Halle, Wasser, Wetter, Tiere, Sonnendeck)</label>' +
      '<label><input type="checkbox" data-einst="musik"' + (E.musik ? ' checked' : '') + '>Musik im Hintergrund</label>' +
      '<label>Lautstärke <input type="range" min="0" max="1" step="0.05" value="' + E.lautstaerke + '" data-einst="lautstaerke"></label>' +
      '<label>Geräusche leiser / lauter <input type="range" min="0" max="1" step="0.05" value="' + E.geraeuscheLaut + '" data-einst="geraeuscheLaut"></label>' +
      '<label>Musik leiser / lauter <input type="range" min="0" max="1" step="0.05" value="' + E.musikLaut + '" data-einst="musikLaut"></label>' +
      '</div>' +
      (document.querySelector('link[rel="manifest"]') ? '<h3>Aufs Handy legen</h3><p class="klein">Öffne diese Seite auf dem Handy im Browser ' +
        'und wähle im Menü „Zum Startbildschirm“ (iPhone: Teilen-Knopf, dann „Zum Home-Bildschirm“). Dann startet die Werft wie eine App, ' +
        'auch ohne Internet.</p>' : '') +
      '<h3>Spielstand</h3><p class="klein">Das Spiel speichert laufend von selbst. Zusätzlich gibt es drei Plätze in diesem Browser. Als Datei gesichert geht ein Stand nie verloren und lässt sich auf einem anderen Gerät weiterspielen.</p>' +
      '<div class="plaetze">' + [1, 2, 3].map(function (n) {
        var x = WT.Main.platzInfo(n);
        return '<div class="platz"><span><b>Platz ' + n + '</b> · ' + (x ? kw(x.stand.woche) + ', ' + L.euro(x.stand.geld) + ', Ruf ' + Math.round(x.stand.ruf) + ' <small>(' + esc(x.datum) + ')</small>' : 'leer') + '</span>' +
          '<button data-aktion="platz-sichern" data-id="' + n + '">Sichern</button><button data-aktion="platz-laden" data-id="' + n + '"' + (x ? '' : ' disabled') + '>Laden</button></div>';
      }).join('') + '</div>' +
      '<div class="tempo"><button data-aktion="sichern">' + sym('abwaerts') + ' Als Datei sichern</button><button data-aktion="datei-waehlen">' + sym('seite') + ' Aus Datei laden</button>' +
      '<input type="file" id="datei-laden" accept=".json,application/json" hidden></div>' +
      '<details class="ohne-datei"><summary>Klappt das Herunterladen nicht? Als Text kopieren und einfügen</summary>' +
      '<textarea id="stand-text" rows="3" spellcheck="false" placeholder="Hier den kopierten Spielstand einfügen"></textarea>' +
      '<div class="tempo"><button data-aktion="text-kopieren">Spielstand als Text kopieren</button><button data-aktion="text-laden">Text laden</button></div></details>' +
      '<p class="klein" id="laden-fehler"></p>' +
      '<button class="aktiv" data-aktion="hilfe-zu">Fertig</button>';
  }

  // Als Claude-Artefakt sind normale Downloads gesperrt; dort speichert die Seite über claude.use('downloads').
  // Früh anfragen, weil die Antwort dauern kann (null = nicht verfügbar, dann normaler Download)
  var artefaktSpeicher = null;
  if (root.claude && typeof root.claude.use === 'function') {
    root.claude.use('downloads').then(function (d) { artefaktSpeicher = d; }, function () { /* bleibt null */ });
  }

  /* ---------- Fotomodus: Werft bildschirmfüllend, Spiel steht, Tageszeit wählbar, Bild als PNG ---------- */
  var fotoAn = false, rundflug = false, rundflugZeit = 0;
  function fotomodus(an) {
    if (!bild3d() || an === fotoAn) return;
    fotoAn = an;
    document.body.classList.toggle('fotomodus', an);
    $('foto-leiste').classList.toggle('versteckt', !an);
    tippZeigen(null);
    if (an) $('foto-zeit').value = WT.Render.tageszeit().phase;
    else {
      WT.Render.zeitSetzen(null); rundflug = false; document.querySelector('[data-aktion=foto-rundflug]').classList.remove('an');
      WT.Render3D.linse(0); $('foto-linse').value = '0';   // Linse gilt nur im Fotomodus
    }
    WT.Render.groesse();
    kameraGeaendert();
  }
  // Kamera kreist langsam um die Werft, solange der Rundflug an ist
  function rundflugSchritt(t) {
    if (!rundflug || !fotoAn) { rundflugZeit = 0; return; }
    if (rundflugZeit && t) kam().drehen(-(t - rundflugZeit) / 1000 * 0.08, 0);
    rundflugZeit = t || 0;
    root.requestAnimationFrame(rundflugSchritt);
  }
  // 3D-Bild und 2D-Fläche (Rauch, Funken, Lichtschein) zu einem Bild zusammensetzen. Direkt nach dem Zeichnen lesen,
  // sonst ist das WebGL-Bild schon wieder leer.
  function fotoSpeichern() {
    var c2 = $('werft'), c3 = $('werft3d'), bild = document.createElement('canvas');
    WT.Render.zeichne(WT.Main.stand(), 16, 0);
    bild.width = c2.width; bild.height = c2.height;
    var g = bild.getContext('2d');
    if (c3) g.drawImage(c3, 0, 0, bild.width, bild.height);
    g.drawImage(c2, 0, 0);
    var k = L.kalender(WT.Main.stand().woche), name = 'fehnwerft-foto-' + k.jahr + '-KW' + (k.kw < 10 ? '0' : '') + k.kw + '.png';
    bild.toBlob(function (blob) {
      if (!blob) { WT.Main.toast('Das Bild ließ sich hier nicht erstellen.'); return; }
      if (artefaktSpeicher) {
        artefaktSpeicher.save({ filename: name, data: blob }).then(function () { WT.Main.toast('Bild gespeichert'); }, function (e) {
          if (e && e.code !== 'declined') WT.Main.toast('Speichern ging hier nicht.');
        });
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      WT.Main.toast('Bild gespeichert');
    }, 'image/png');
  }

  // Spielstand als Datei herunterladen (Name mit Kalenderwoche, damit mehrere Stände unterscheidbar sind)
  function spielstandSichern() {
    var s = WT.Main.stand(), k = L.kalender(s.woche);
    var name = 'fehnwerft-' + k.jahr + '-KW' + (k.kw < 10 ? '0' : '') + k.kw + '.json';
    if (artefaktSpeicher) {
      artefaktSpeicher.save({ filename: name, data: WT.Main.spielstandText() }).catch(function (e) {
        var fehler = $('laden-fehler');
        if (fehler && e && e.code !== 'declined') fehler.textContent = 'Speichern ging hier nicht. Nimm unten „Als Text kopieren“.';
      });
      return;
    }
    var blob = new Blob([WT.Main.spielstandText()], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // Geladenen Text prüfen; passt er, fragt ein Fenster, ob das laufende Spiel ersetzt werden soll
  var ladenStand = null;
  function ladenPruefen(text) {
    var r = WT.Main.spielstandLesen(text), fehler = $('laden-fehler');
    if (!r.ok) { if (fehler) fehler.textContent = r.grund; return; }
    ladenStand = r.stand;
    modalSchluessel = null;
    aktualisieren(WT.Main.stand());
  }
  function ladenFenster() {
    var n = ladenStand;
    return '<h2>Spielstand laden?</h2><p>Gesichert in ' + kw(n.woche) + ': Konto ' + L.euro(n.geld) + ', Ruf ' + Math.round(n.ruf) + ', ' +
      n.projekte.length + (n.projekte.length === 1 ? ' Schiff' : ' Schiffe') + ' im Bau. Das laufende Spiel wird dabei ersetzt.</p>' +
      '<div class="optionen"><button class="option" data-aktion="laden-ja"><b>Ja, laden</b><span>Weiter mit dem gesicherten Stand.</span></button>' +
      '<button class="option" data-aktion="laden-nein"><b>Abbrechen</b><span>Das laufende Spiel bleibt.</span></button></div>';
  }

  function frageFenster() {
    var laeuft = WT.Main.stand().status === 'laeuft';
    var H = D.herausforderungen, heraus = Object.keys(H).map(function (id) {
      return '<button class="option" data-aktion="neustart" data-id="' + id + '"><b>' + esc(H[id].name) + '</b><span>' + esc(H[id].text) + '</span></button>';
    }).join('');
    return '<h2>' + (laeuft ? 'Wirklich neu anfangen?' : 'Neues Spiel') + '</h2>' +
      (laeuft ? '<p>Der aktuelle Spielstand geht verloren (außer du hast ihn auf einem Platz oder als Datei gesichert).</p>' : '') +
      '<div class="optionen"><button class="option" data-aktion="neustart"><b>Freies Spiel</b><span>Vom Tiertransporter bis zum Kreuzfahrtschiff, ohne Zeitlimit.</span></button></div>' +
      '<h3>Oder eine Herausforderung</h3><div class="optionen">' + heraus + '</div>' +
      '<p class="klein">Schwierigkeit: ' + esc(D.schwierigkeit[WT.Main.einstellungen().stufe].name) + ' (änderbar in den Einstellungen).</p>' +
      '<div class="optionen"><button class="option" data-aktion="neustart-nein"><b>Abbrechen</b><span>' + (laeuft ? 'Weiterspielen wie bisher.' : 'Zurück') + '</span></button></div>';
  }

  // Skala unter der Lieferantenwahl: Mindestqualität aus dem Vertrag und wohin die gewählten Lieferanten führen
  function qualitaetsSkala(s, p, T) {
    var min = p.minQualitaet, tempo = D.tempo[p.tempo || 'normal'];
    function stelle(q) { return Math.max(0, Math.min(100, (q - 50) * 2)) + '%'; }   // Skala von 50 bis 100
    var reihen = Object.keys(T.material).map(function (m) {
      var q = L.qualitaetSchaetzung(s, p, m, lieferWahl[m]);
      var lage = q >= min + 5 ? 'gut' : (q >= min ? 'knapp' : 'schlecht');
      return '<span>' + D.material[m].name + '</span>' +
        '<span class="qbahn" style="--min:' + stelle(min) + '"><i class="qmin"></i><b class="qpunkt ' + lage + '" style="left:' + stelle(q) + '"></b></span>' +
        '<span class="qwert ' + lage + '">ca. ' + q + '</span>';
    }).join('');
    return '<div class="qskala"><div class="qkopf">Mindestqualität im Vertrag: <b>' + min + '</b>' +
      '<small>Geschätzt bei Tempo „' + esc(tempo.name) + '“ und deiner jetzigen Belegschaft. Bei der Probefahrt muss jedes Gewerk das Minimum schaffen.</small></div>' +
      '<div class="qreihen">' + reihen + '</div>' +
      '<small class="klein">Unter Druck −9 · Sorgfältig +8 · nur Leiharbeit −10 · Zufall ±6 je Woche. ' +
      'Billigware bringt öfter verdeckte Mängel, jeder kostet bei der Probefahrt 6 Punkte.</small></div>';
  }

  function lieferFenster(s) {
    var p = L.projekt(s, s.entscheidung.projekt), T = D.schiffe[p.typ];
    if (!lieferWahl) {
      lieferWahl = {};
      Object.keys(T.material).forEach(function (m) { lieferWahl[m] = 'solide'; });
    }
    var summe = 0;
    var kopfZeile = '<span class="kopf">Material</span>' + D.lieferanten.map(function (Lf) {
      return '<span class="kopf" title="' + esc(Lf.text) + '">' + esc(Lf.name) + '<br><i>' + esc(Lf.text) + '</i></span>';
    }).join('');
    var zeilen = Object.keys(T.material).map(function (m) {
      var basis = T.material[m];
      return '<span><b>' + D.material[m].name + '</b><br><small class="klein">Lieferzeit ' + basis.lieferzeit + ' Wo.</small></span>' +
        D.lieferanten.map(function (Lf) {
          var kosten = Math.round(basis.kosten * Lf.preis * s.preisIndex);
          var aktiv = lieferWahl[m] === Lf.id;
          if (aktiv) summe += kosten;
          var risiko = Lf.verzugChance > 0.3 ? 'Verzug: oft' : (Lf.verzugChance > 0.1 ? 'Verzug: manchmal' : 'Verzug: selten');
          return '<button data-aktion="liefer" data-material="' + m + '" data-lieferant="' + Lf.id + '" class="' + (aktiv ? 'aktiv' : '') + '">' +
            L.euro(kosten) + '<small>' + risiko + (Lf.qualitaet ? ' · Qualität ' + (Lf.qualitaet > 0 ? '+' : '') + Lf.qualitaet : '') +
            (Lf.festpreis ? ' · Festpreis' : '') + '</small></button>';
        }).join('');
    }).join('');
    return '<h2>Lieferanten für die „' + esc(p.name) + '"</h2>' +
      '<p>Wer liefert was? Bezahlt wird bei Lieferung zum dann gültigen Materialpreis (jetzt ' + Math.round(s.preisIndex * 100) + ' %). ' +
      'Nur der Premium-Lieferant garantiert den heutigen Preis. Billige Ware kommt gern zu spät und bringt manchmal verdeckte Mängel mit.</p>' +
      '<div class="lieferwahl">' + kopfZeile + zeilen + '</div>' + qualitaetsSkala(s, p, T) +
      '<div class="summe"><span>Materialkosten gesamt: <b>' + L.euro(summe) + '</b> · Vertragspreis ' + L.euro(p.preis) + '</span>' +
      '<button class="aktiv" data-aktion="bestellen">Bestellen</button></div>' + EINKLAPPEN;
  }

  var EINKLAPPEN = '<button class="einklappen" data-aktion="einklappen">' + sym('auge') + ' Fenster einklappen und Zahlen ansehen (Spiel bleibt pausiert)</button>';

  // Leiste unten, solange eine Entscheidung eingeklappt ist
  function leiste(s) {
    var zeigen = eingeklappt && s.entscheidung && s.status === 'laeuft';
    el.leiste.classList.toggle('versteckt', !zeigen);
    if (!zeigen) return;
    var titel = s.entscheidung.typ === 'lieferanten' ? 'Lieferanten wählen' : L.entscheidungAnzeige(s).titel;
    el.leiste.innerHTML = '<span>' + sym('pause') + ' Entscheidung offen: <b>' + esc(titel) + '</b></span><button class="aktiv" data-aktion="aufklappen">Fenster öffnen</button>';
  }

  function ereignisFenster(s) {
    var a = L.entscheidungAnzeige(s);
    var befunde = '';
    if (a.projekt && a.projekt.ergebnis && (a.id === 'probefahrt_ok' || a.id === 'probefahrt_mangel')) {
      befunde = '<ul class="befunde">' + a.projekt.ergebnis.map(function (b) {
        return '<li><span class="' + (b.ok ? 'ok' : 'nok') + '">' + (b.ok ? '✓' : '✗') + ' ' + D.gewerke[b.gewerk].name + '</span> (' + b.wert + ' / min. ' + a.projekt.minQualitaet + '): ' + esc(b.text) + '</li>';
      }).join('') + '</ul>';
    }
    var opts = a.optionen.map(function (o, i) {
      return '<button class="option" data-aktion="option" data-index="' + i + '"><b>' + esc(o.label) + '</b><span>' + esc(o.desc) + '</span></button>';
    }).join('');
    return '<h2>' + esc(a.titel) + '</h2><p>' + esc(a.text) + '</p>' + befunde + '<div class="optionen">' + opts + '</div>' + EINKLAPPEN;
  }

  // Bericht nach der Ablieferung: Was hat das Schiff eingebracht, wo ging Geld verloren?
  function berichtFenster(s) {
    var b = s.bericht, T = D.schiffe[b.typ], k = b.kosten;
    var kosten = k.lohn + k.material + k.sonstiges, gewinn = b.einnahmen - kosten;
    var zeile = function (name, wert, cls) { return '<span>' + name + '</span><b class="' + (cls || '') + '">' + wert + '</b>'; };
    // Wo ging das meiste Geld hin?
    var fazit = [];
    if (b.strafe > 0) fazit.push('Die Verspätung von ' + b.verspaetung + ' Wochen hat ' + L.euro(b.strafe) + ' Strafe gekostet.');
    if (k.lohn > b.einnahmen * 0.5) fazit.push('Die Löhne haben über die Hälfte des Preises gefressen. Weniger Leerlauf und weniger Überstunden helfen.');
    if (k.material > b.einnahmen * 0.45) fazit.push('Das Material war teuer. Lieferanten und Materialpreis im Blick behalten.');
    if (k.sonstiges > b.einnahmen * 0.08) fazit.push('Sonderkosten (Express, Ems, Partnerwerften, Ereignisse) waren hoch.');
    if (!fazit.length) fazit.push(gewinn > 0 ? 'Sauber kalkuliert. So darf es weitergehen.' : 'Knapp daneben. Kein einzelner großer Fehler, eher viele kleine.');
    var qual = L.GEWERKE.map(function (g) {
      var q = b.qualitaet[g];
      return zeile(D.gewerke[g].name, q == null ? '–' : q + ' / min. ' + b.minQualitaet, q != null && q < b.minQualitaet ? 'minus' : '');
    }).join('');
    return '<h2>' + sym('anker') + ' „' + esc(b.name) + '" abgeliefert</h2>' +
      '<p class="klein">' + T.name + ' für ' + esc(b.kunde) + ' · Bauzeit ' + b.bauzeit + ' von ' + b.fristWochen + ' Wochen' +
      (b.verspaetung ? ' · <span class="minus">' + b.verspaetung + ' Wo. zu spät</span>' : ' · pünktlich') + ' · Ruf ' + (b.ruf >= 0 ? '+' : '') + b.ruf + '</p>' +
      '<div class="spalten"><div><h3>Abrechnung</h3><div class="ende-werte">' +
      zeile('Vertragspreis', L.euro(b.preis)) +
      (b.endpreis !== b.preis ? zeile('Nach Änderungen/Nachlass', L.euro(b.endpreis)) : '') +
      (b.strafe ? zeile('Vertragsstrafe', '−' + L.euro(b.strafe), 'minus') : '') +
      zeile('Einnahmen gesamt', L.euro(b.einnahmen), 'plus') +
      zeile('Löhne (eingesetzte Leute)', '−' + L.euro(k.lohn)) +
      zeile('Material', '−' + L.euro(k.material)) +
      zeile('Sonstiges', '−' + L.euro(k.sonstiges)) +
      zeile(gewinn >= 0 ? 'Gewinn' : 'Verlust', L.euro(gewinn), gewinn >= 0 ? 'plus' : 'minus') +
      '</div></div><div><h3>Qualität</h3><div class="ende-werte">' + qual + '</div></div></div>' +
      '<p>' + fazit.join(' ') + '</p>' +
      '<p class="klein">Nicht eingerechnet: Löhne für Leute ohne Arbeit, Fixkosten und Zinsen. Die zahlt die ganze Werft.</p>' +
      '<button class="aktiv" data-aktion="bericht-zu">Weiter</button>';
  }

  function endeFenster(s) {
    var gewonnen = s.status === 'gewonnen', H = D.herausforderungen[s.herausforderung];
    var titel = gewonnen ? sym('pokal') + (H ? ' Herausforderung geschafft!' : ' Gewonnen!') :
      s.status === 'verloren' ? sym('uhr') + ' Herausforderung verloren' : sym('abwaerts') + ' Pleite';
    var text = gewonnen ? (H ? '„' + esc(H.name) + '“ ist geschafft. In Papenburg wird schon darüber geredet.' :
      'Das Kreuzfahrtschiff ist abgeliefert. Im Hafen wird von dir gesprochen. Meistens gut.') :
      s.status === 'verloren' ? esc(s.verlorenGrund || '') + ' Die Werft gibt es noch, nur die Wette ist verloren.' :
      'Konto überzogen, Kreditlinie ausgeschöpft. Die Bank übernimmt die Schlüssel. Die Hallenkatze darf bleiben.';
    return '<h2>' + titel + '</h2><p>' + text + '</p>' +
      '<div class="ende-werte"><span>Spieldauer</span><b>' + s.woche + ' Wochen</b><span>Abgelieferte Schiffe</span><b>' + s.stats.abgeliefert + '</b>' +
      '<span>Kontostand</span><b>' + L.euro(s.geld) + '</b><span>Ruf</span><b>' + Math.round(s.ruf) + '</b></div>' +
      bestenText() +
      (gewonnen ? '<p>Im freien Spiel geht es weiter, mit größeren Schiffen und ohne Zeitdruck.</p><button class="aktiv" data-aktion="weiterspielen">Weiterspielen</button> ' : '') +
      '<button' + (gewonnen ? '' : ' class="aktiv"') + ' data-aktion="neustart-frage">Neues Spiel</button>';
  }

  // Jahresrückblick: Zahlen des alten Jahres und eine Zeitungsmeldung
  function rueckblickFenster(s) {
    var r = s.rueckblick, T = r.bestes && D.schiffe[r.bestes.typ];
    var zeile = function (name, wert, cls) { return '<span>' + name + '</span><b class="' + (cls || '') + '">' + wert + '</b>'; };
    return '<h2>' + sym('buch') + ' Rückblick auf ' + r.jahr + '</h2>' +
      '<div class="zeitung"><div class="kopf"><b>' + esc(D.rueckblick.zeitung) + '</b><span>Papenburg, Januar ' + (r.jahr + 1) + '</span></div>' +
      '<h3>' + esc(r.titel) + '</h3><p>' + esc(r.text) + '</p></div>' +
      '<div class="ende-werte">' +
      zeile('Abgelieferte Schiffe', r.schiffe + (r.schiffe ? ' (' + r.puenktlich + ' pünktlich)' : '')) +
      zeile('Vermögen (Konto − Kredit)', L.euro(r.vermoegen)) +
      zeile('Im Jahr', (r.wert >= 0 ? '+' : '') + L.euro(r.wert), r.wert >= 0 ? 'plus' : 'minus') +
      zeile('Ruf', r.ruf + (r.rufVorher != null ? ' (vorher ' + r.rufVorher + ')' : '')) +
      zeile('Belegschaft', r.belegschaft + ' Leute') +
      (r.bestes ? zeile('Bestes Schiff', T.name + ' „' + esc(r.bestes.name) + '“, ' + L.euro(r.bestes.gewinn) + ' Gewinn') : '') +
      '</div><button class="aktiv" data-aktion="rueckblick-zu">Auf ins neue Jahr</button>';
  }

  // Bestenliste aus allen Spielen auf diesem Gerät
  function bestenText() {
    var b = WT.Main.bestenliste(), stufen = { leicht: 'Leicht', normal: 'Normal', schwer: 'Schwer' };
    function liste(titel, eintraege, wert) {
      if (!eintraege.length) return '';
      return '<div><b>' + titel + '</b>' + eintraege.slice(0, 5).map(function (e, i) {
        return '<div class="daten">' + (i + 1) + '. ' + wert(e.wert) + ' · ' + (stufen[e.stufe] || e.stufe) + ' · ' + esc(e.datum) + '</div>';
      }).join('') + '</div>';
    }
    var html = liste('Schnellster Sieg', b.sieg, function (w) { return 'Woche ' + w; }) +
      liste('Vermögen in Woche ' + D.bestenWoche, b.wert400, function (w) { return L.euro(w); });
    return html ? '<h3>Bestenliste</h3>' + html : '';
  }

  function hilfeFenster() {
    return '<h2>Kurzanleitung</h2><p>' +
      '1. Auftrag annehmen (Anfragen unten links). Die Dockhalle muss frei sein. Fähren und Gastanker gibt es erst mit mehr Ruf.\n' +
      '2. Lieferanten wählen: billig und unzuverlässig, solide, oder teuer, pünktlich und zum Festpreis.\n' +
      '3. Blockbau mit Stahlbau: Platten schneiden und Paneele schweißen, Sektionen bauen (Elektro verlegt gleichzeitig die Leitungen), Blöcke fügen, Blöcke im Dock montieren. Leitungen, die beim Sektionsbau nicht fertig werden, kosten später im fertigen Rumpf 50 % mehr Arbeit.\n' +
      'Wenn du magst, setzt du im Dock ein paar Blöcke selbst: „Selbst an den Kran“ in der Auftragskarte, einmal je Schiff. Ohne Spalt gesetzt spart es Arbeit und hebt die Qualität, schief gesetzt kostet es Nacharbeit.\n' +
      '4. Nach Klassenabnahme wird ausgedockt: Das Dock wird geflutet, das Schiff schwimmt zum Ausrüstungspier. Die Halle ist frei für den nächsten Auftrag.\n' +
      '5. Ausrüstung am Pier: Maschine, Elektro, Technik (braucht halbfertige Elektrik), Innenausbau.\n' +
      '6. Emsüberführung: Das fertige Schiff muss die Ems hinab. Tiefe Schiffe brauchen einen Aufstau am Sperrwerk, der große Stau ist nur im Herbst und Winter erlaubt. Sturm und Nebel erhöhen das Risiko einer Grundberührung.\n\n' +
      '7. Probefahrt: Jetzt zeigt sich, wie sauber gearbeitet wurde. Verdeckte Mängel ziehen die Qualität runter.\n\n' +
      'Partnerwerften: Rostock-Warnemünde baut Maschinenraummodule, Turku fertige Kabinen. Das spart Arbeit in Papenburg, kostet aber Geld, und das Modul braucht ein paar Wochen bis hierher. Bestellen geht nur bis zum Ausdocken.\n\n' +
      'Standorte: Rostock und Turku nehmen eigene Aufträge an, die im Hintergrund laufen. Du bekommst 20 % sofort und den Rest am Ende, zahlst aber jede Woche die Kosten. In Turku wird im Freien montiert: Sturm kostet dort Wochen.\n\n' +
      'Krise: Irgendwann nach dem zweiten Jahr kommt eine Auftragsflaute mit steigenden Stahlpreisen. Halte Geld zurück! Wird es eng, entscheidest du über die Rettung: Sanierung aus eigener Kraft, Staatseinstieg (dann musst du für den Sieg die Anteile zurückkaufen) oder Verkauf von Turku.\n\n' +
      'Mehrere Aufträge: Das Dock wird erst belegt, wenn die Blöcke fertig sind. Während ein Schiff im Dock liegt, kannst du das nächste schon in der Fertigungshalle vorbauen. Aber Vorsicht: Mehr Aufträge heißt mehr Leute und mehr Terminrisiko.\n\n' +
      'Termine: Jede Auftragskarte rechnet mit deiner heutigen Belegschaft voraus, wann das Schiff fertig wird. Grün heißt Puffer, gelb knapp, rot zu spät. Darunter steht der Engpass, meist fehlen Leute in einem Gewerk. Auch jede Anfrage zeigt vorher, ob die Frist zu schaffen ist.\n\n' +
      'Ausbau: Ab Ruf 50 kannst du unter „Anfragen“ die Dockhalle 2 bauen. Erst dann kommen Anfragen für Kreuzfahrtschiffe (ab Ruf 60). Wer eins abliefert, gewinnt.\n\n' +
      'Geld: Der Kunde zahlt 20 % bei Vertrag und 80 % bei Ablieferung. Dazwischen finanzierst du den Bau mit Baukredit (oben: + aufnehmen, − tilgen). Material zahlst du bei Lieferung zum Tagespreis, der Preisindex schwankt.\n' +
      'Rutscht das Konto unter den Dispo, gibt die Bank Notkredit und dein Ruf leidet. Pleite bist du erst, wenn auch die Kreditlinie ausgeschöpft ist.\n\n' +
      'Arbeitstempo: „Unter Druck" ist schneller, kostet Überstunden und erzeugt Pfusch. „Sorgfältig" ist langsamer, aber sauber.\n\n' +
      'Personal: Jedes Gewerk hat Stammkräfte (günstiger pro Woche, aber teuer zu entlassen) und Leiharbeiter (teurer, jederzeit weg, etwas langsamer und schlampiger). ' +
      'Die Spalte „Lage“ sagt dir, ob Leute fehlen (rot), ob es passt (grün) oder ob welche ohne Arbeit herumstehen (gelb). Wie viele gleichzeitig arbeiten können, hängt vom Bauabschnitt ab: Im Dock gibt es mehr Platz als in der Technik.\n\n' +
      'Pausen: Bei Entscheidungen hält das Spiel an. Mit „Fenster einklappen“ siehst du dir vorher in Ruhe die Zahlen an. Außerdem hält das Spiel bei Ablieferung, Ausdocken und Geldproblemen automatisch an. Das stellst du über das Zahnrad oben rechts ein, ebenso den Ton.\n\n' +
      'Tasten: Leertaste = Pause, 1/2/4 = Tempo, Q/E drehen, +/− zoomen, F = Fotomodus (Tageszeit wählen, Bild speichern).</p>' +
      '<div class="optionen"><button class="aktiv" data-aktion="hilfe-zu">Verstanden</button>' +
      '<button data-aktion="tutorial-neu">Tutorial neu starten (Führung und Erklärungen)</button></div>';
  }

  function modal(s) {
    var schluessel, html;
    // Neue Entscheidung: Fenster wieder aufklappen und Ton spielen
    var entsch = s.entscheidung ? (s.entscheidung.typ + '-' + (s.entscheidung.id || s.entscheidung.projekt) + '-' + s.woche) : null;
    if (entsch !== letzteEntscheidung) {
      eingeklappt = false;
      var TOENE = { probefahrt_ok: 'gut', krise_ende: 'gut', probefahrt_mangel: 'schlecht', krise_beginn: 'schlecht', storno: 'schlecht', rettung: 'warnung' };
      if (entsch && WT.Sound) WT.Sound.spiele(TOENE[s.entscheidung.id] || 'ereignis');
      letzteEntscheidung = entsch;
    }
    leiste(s);
    if (ladenStand) { schluessel = 'laden'; html = ladenFenster(); }
    else if (frageOffen) { schluessel = 'frage'; html = frageFenster(); }
    else if (einstOffen) { schluessel = 'einst'; html = einstellungenFenster(); }
    else if (hilfeOffen) { schluessel = 'hilfe'; html = hilfeFenster(); }
    else if (eingeklappt && s.entscheidung && s.status === 'laeuft') { html = null; }
    else if (s.status !== 'laeuft') { schluessel = 'ende-' + s.status; html = endeFenster(s); }
    else if (s.entscheidung && s.entscheidung.typ === 'lieferanten') { schluessel = 'liefer-' + s.entscheidung.projekt + JSON.stringify(lieferWahl); html = lieferFenster(s); }
    else if (s.entscheidung) { schluessel = 'ereignis-' + s.entscheidung.id + '-' + s.woche + '-' + s.log.length; html = ereignisFenster(s); }
    else if (s.bericht) { schluessel = 'bericht-' + s.bericht.name + '-' + s.woche; html = berichtFenster(s); }
    else if (s.rueckblick) { schluessel = 'rueckblick-' + s.rueckblick.jahr; html = rueckblickFenster(s); }
    if (!s.entscheidung || s.entscheidung.typ !== 'lieferanten') lieferWahl = null;
    if (!html) { el.modal.classList.add('versteckt'); modalSchluessel = null; return; }
    if (schluessel === modalSchluessel) return;
    modalSchluessel = schluessel;
    el['modal-box'].innerHTML = html;
    el.modal.classList.remove('versteckt');
  }

  /* ---------- Werftbild: Hinweis beim Überfahren, Einstellungen beim Klick -- */
  var tipp = null;   // { id, x, y, fest } solange das Fenster zu sehen ist

  function werftMaus() {
    var cv = $('werft'), box = document.createElement('div');
    box.id = 'werft-tipp'; box.className = 'versteckt';
    $('buehne').appendChild(box); el.tipp = box;
    function bereich(ev) {
      if (!bild3d()) return null;
      var p = WT.Render.punkt(ev);
      return WT.Render3D.treffer(p.x, p.y);
    }
    // Ziehen mit gedrückter Maustaste: { x, y, bewegt, dreh }. In 3D dreht die rechte Taste (oder Umschalt + links).
    var zug = null;
    cv.addEventListener('mousedown', function (ev) {
      if (ev.button === 0 || ev.button === 2) zug = { x: ev.clientX, y: ev.clientY, bewegt: false, dreh: ev.button === 2 || ev.shiftKey };
    });
    cv.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    window.addEventListener('mouseup', function () { if (zug) setTimeout(function () { zug = null; }, 0); });
    cv.addEventListener('mousemove', function (ev) {
      if (zug && (ev.buttons & 3) && bild3d()) {
        if (zug.bewegt || Math.abs(ev.clientX - zug.x) + Math.abs(ev.clientY - zug.y) > 5) {
          if (!zug.bewegt) tippZeigen(null);
          zug.bewegt = true;
          if (zug.dreh) kam().drehen(-(ev.clientX - zug.x) * 0.008, (ev.clientY - zug.y) * 0.005);
          else verschieben(zug.x, zug.y, ev.clientX, ev.clientY);
          zug.x = ev.clientX; zug.y = ev.clientY;
          cv.style.cursor = 'grabbing';
          return;
        }
      }
      var id = bereich(ev);
      cv.style.cursor = id ? 'pointer' : (bild3d() ? 'grab' : '');
      if (tipp && tipp.fest) return;
      tippZeigen(id ? { id: id, x: ev.clientX, y: ev.clientY, fest: false } : null);
    });
    cv.addEventListener('mouseleave', function () { if (!tipp || !tipp.fest) tippZeigen(null); });
    cv.addEventListener('click', function (ev) {
      if (zug && zug.bewegt) return;   // war Verschieben, kein Klick
      if (bild3d() && WT.Main.stand().stoerfall) {
        var q = WT.Render.punkt(ev);
        if (WT.Render3D.stoerfallTreffer(q.x, q.y)) { WT.Main.stoerfallBeheben(); return; }
      }
      var id = bereich(ev);
      tippZeigen(id ? { id: id, x: ev.clientX, y: ev.clientY, fest: true } : null);
    });
    // Mausrad zoomt an der Mausposition, Doppelklick fährt zum Gebäude
    cv.addEventListener('wheel', function (ev) {
      if (!bild3d()) return;
      ev.preventDefault();
      var p = WT.Render.punkt(ev);
      kam().zoomen(ev.deltaY < 0 ? 1.25 : 0.8, p.x, p.y);
      kameraGeaendert();
    }, { passive: false });
    cv.addEventListener('dblclick', function (ev) {
      if (!bild3d()) return;
      var id = bereich(ev), p = WT.Render.punkt(ev);
      if (id) kam().fokus(id); else kam().zoomen(2, p.x, p.y);
      kameraGeaendert();
    });
    // Touch: ein Finger verschiebt (nur vergrößert), zwei Finger zoomen und verschieben
    var finger = null;
    function fingerStand(ev) {
      var t = ev.touches, a = t[0], b = t[1] || t[0];
      return { n: t.length, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        w: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) };
    }
    cv.addEventListener('touchstart', function (ev) { if (bild3d()) finger = fingerStand(ev); }, { passive: true });
    cv.addEventListener('touchmove', function (ev) {
      if (!finger || !bild3d()) return;
      var neu = fingerStand(ev);
      if (neu.n !== finger.n) { finger = neu; return; }
      if (neu.n === 1 && kam().zoom() <= 1.01 && !fotoAn) return;   // ungezoomt scrollt ein Finger die Seite (außer im Fotomodus)
      ev.preventDefault();
      if (neu.n === 2 && finger.d > 0) {
        var p = WT.Render.punkt({ clientX: neu.x, clientY: neu.y });
        kam().zoomen(neu.d / finger.d, p.x, p.y);
        kam().drehen(-(neu.w - finger.w), 0);   // zwei Finger drehen
      }
      verschieben(finger.x, finger.y, neu.x, neu.y);
      finger = neu;
      tippZeigen(null);
    }, { passive: false });
    cv.addEventListener('touchend', function (ev) { finger = ev.touches.length ? fingerStand(ev) : null; kameraGeaendert(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && tipp) tippZeigen(null); });
    // Fest geöffnetes Fenster: Klick irgendwo daneben (außerhalb des Werftbilds) schließt es.
    // Ein Knopf im Fenster ist nach dem Klick schon ersetzt (Inhalt neu aufgebaut), das zählt nicht als daneben.
    document.addEventListener('click', function (ev) {
      if (tipp && tipp.fest && ev.target !== cv && ev.target.isConnected && !box.contains(ev.target)) tippZeigen(null);
    });
    // Knöpfe + / − / Gesamtansicht unten rechts im Werftbild
    var knoepfe = document.createElement('div');
    knoepfe.id = 'kamera';
    if (!bild3d()) knoepfe.className = 'versteckt';
    knoepfe.innerHTML = '<button data-aktion="zoom" data-wert="links" class="dreh" title="Nach links drehen (Taste Q, rechte Maustaste ziehen)">⟲</button>' +
      '<button data-aktion="zoom" data-wert="rechts" class="dreh" title="Nach rechts drehen (Taste E)">⟳</button>' +
      '<button data-aktion="zoom" data-wert="rein" title="Vergrößern (Taste +, Mausrad)">+</button>' +
      '<button data-aktion="zoom" data-wert="raus" title="Verkleinern (Taste −)">−</button>' +
      '<button data-aktion="zoom" data-wert="ganz" title="Ganze Werft (Taste 0)">⤢</button>' +
      '<button data-aktion="foto" title="Fotomodus (Taste F)">' + sym('kamera') + '</button>';
    $('buehne').appendChild(knoepfe);
    // Leiste des Fotomodus: Tageszeit, Rundflug, Bild speichern
    var leiste = document.createElement('div');
    leiste.id = 'foto-leiste';
    leiste.className = 'versteckt';
    leiste.innerHTML = '<label>Tageszeit <input type="range" id="foto-zeit" min="0.2" max="0.85" step="0.002"></label>' +
      '<label>Linse <select id="foto-linse"><option value="0">Normal</option><option value="1">Miniatur</option>' +
      '<option value="2">Tiefenschärfe</option></select></label>' +
      '<button data-aktion="foto-rundflug">Rundflug</button>' +
      '<button class="aktiv" data-aktion="foto-speichern">Bild speichern</button>' +
      '<button data-aktion="foto" title="Fotomodus beenden (Esc)">Schließen</button>';
    $('buehne').appendChild(leiste);
    $('foto-zeit').addEventListener('input', function (e) { WT.Render.zeitSetzen(Number(e.target.value)); });
    $('foto-linse').addEventListener('change', function (e) { WT.Render3D.linse(Number(e.target.value)); });
  }
  // 3D-Bild da? (ohne WebGL gibt es kein Werftbild, das Spiel läuft trotzdem über die Spalten)
  function bild3d() { return !!(WT.Render3D && WT.Render3D.moeglich()); }
  function kam() { return WT.Render3D.kamera; }
  // Bildschirmbewegung (CSS-Pixel) in Bildpunkte umrechnen und die Kamera mitnehmen
  function verschieben(x0, y0, x1, y1) {
    var a = WT.Render.punkt({ clientX: x0, clientY: y0 }), b = WT.Render.punkt({ clientX: x1, clientY: y1 });
    kam().schieben(b.x - a.x, b.y - a.y);
  }
  // Ungezoomt darf ein Finger die Seite scrollen, gezoomt verschiebt er das Bild
  function kameraGeaendert() {
    $('werft').style.touchAction = bild3d() && (fotoAn || kam().zoom() > 1.01) ? 'none' : 'pan-y';
  }

  function tippZeigen(neu) {
    tipp = neu;
    if (WT.Render3D) WT.Render3D.markieren(neu && neu.id);
    var s = WT.Main.stand(), info = neu && bild3d() && werftInfo(s, neu.id);
    if (!info) { el.tipp.className = 'versteckt'; tipp = null; return; }
    var html = (neu.fest ? '<button class="leise zu" data-aktion="werft-zu" title="Schließen (Esc)">✕</button>' : '') +
      '<b class="titel">' + info.titel + '</b>' + info.text +
      (neu.fest ? (info.knoepfe ? '<div class="knoepfe">' + info.knoepfe + '</div>' : '') : (info.knoepfe ? '<div class="hinweis">Klicken zum Einstellen</div>' : ''));
    if (el.tipp.innerHTML !== html) el.tipp.innerHTML = html;
    el.tipp.className = neu.fest ? 'fest' : '';
    // neben den Mauszeiger, aber innerhalb des Werftbilds
    var b = $('buehne').getBoundingClientRect(), w = el.tipp.offsetWidth, h = el.tipp.offsetHeight;
    var bildHoehe = $('werft').offsetHeight;   // nur das Werftbild, nicht die Zeitleiste darunter
    var x = neu.x - b.left + 16, y = neu.y - b.top + 16;
    if (x + w > b.width - 6) x = neu.x - b.left - w - 16;
    if (y + h > bildHoehe - 6) y = Math.max(6, bildHoehe - h - 6);
    el.tipp.style.left = Math.max(6, x) + 'px';
    el.tipp.style.top = y + 'px';
  }

  // Fortschritt der aktuellen Bauphase eines Schiffs (0..1)
  function phasenAnteil(p) {
    var ab = D.ablauf.filter(function (a) { return a.id === p.phase; })[0];
    var pakete = ab ? ab.pakete : (p.phase === 'ausruestung' || p.phase === 'nachbesserung' ? L.AUSRUESTUNG : []);
    var ist = 0, soll = 0;
    pakete.forEach(function (k) { ist += p.arbeit[k].ist; soll += p.arbeit[k].soll; });
    return soll ? ist / soll : 1;
  }
  function schiffZeile(s, p) {
    var rest = p.frist - s.woche, t = L.termine(s)[p.id];
    var prognose = t.ende == null ? 'Ende offen' : t.puffer >= 0 ? 'fertig ' + kw(t.ende) : -t.puffer + ' Wo. zu spät';
    return '<div>' + D.schiffe[p.typ].name + ' <b>„' + esc(p.name) + '"</b><br><span class="klein">' + esc(D.phasen[p.phase]) +
      (phasenAnteil(p) < 1 ? ' · ' + prozent(phasenAnteil(p)) + ' %' : '') + ' · Frist ' + (rest >= 0 ? 'noch ' + rest + ' Wo.' : Math.abs(rest) + ' Wo. drüber') +
      ' · <b class="ampel ' + t.stufe + '">' + prognose + '</b></span></div>';
  }
  // Personal als kleine Tabelle: je Gewerk eine Zeile, Stamm und Leih in festen Spalten
  function personalTabelle(s, gewerke) {
    return '<div class="personal-tabelle"><span></span><span class="klein">Stamm</span><span class="klein">Leih</span>' +
      gewerke.map(function (g) {
        return '<span>' + sym(g) + ' ' + D.gewerke[g].name + '</span>' + zaehler(s, g, 'stamm') + zaehler(s, g, 'leih');
      }).join('') + '</div>';
  }
  // Minispiel: Blöcke im Dock selbst absetzen (freiwillig, einmal je Schiff)
  function kranKnopf(s, p) {
    var w = WT.Render3D && WT.Render3D.moeglich() && L.kranWerte(s, p);
    return w ? '<button class="kran-knopf" data-aktion="kran" data-id="' + p.id + '" title="Freiwillig: Setz ' + (w.anzahl > 1 ? w.anzahl + ' Blöcke' : 'einen Block') +
      ' selbst ins Dock. Sauber gesetzt spart Arbeit und hebt die Qualität, schief kostet Nacharbeit.">' + sym('kran') + ' Selbst an den Kran</button>' : '';
  }
  function tempoZeile(s, p) { return '<div><div class="klein">Tempo „' + esc(p.name) + '":</div><div class="zeile">' + tempoKnoepfe(s, p) + '</div></div>'; }

  // Werftchronik: Summen, Rekorde und die letzten Schiffe
  function chronikText(s) {
    var ch = s.chronik || [];
    if (!ch.length) return '<div>Noch kein Schiff abgeliefert. Das erste Modell bekommt hier einen Ehrenplatz.</div>';
    function bestes(liste, wert) { return liste.reduce(function (a, b) { return wert(b) > wert(a) ? b : a; }); }
    var puenktlich = ch.filter(function (c) { return !c.verspaetung; }).length;
    var summe = ch.reduce(function (a, c) { return a + c.gewinn; }, 0);
    var reich = bestes(ch, function (c) { return c.gewinn; }), gut = bestes(ch, function (c) { return c.qualitaet; });
    var schnell = Object.keys(D.schiffe).map(function (t) {
      var eigene = ch.filter(function (c) { return c.typ === t; });
      if (!eigene.length) return '';
      var b = bestes(eigene, function (c) { return -c.bauzeit; });
      return '<div class="klein">' + D.schiffe[t].name + ' (' + eigene.length + '×): schnellster Bau „' + esc(b.name) + '“ in ' + b.bauzeit + ' Wochen</div>';
    }).join('');
    return '<div><b>' + ch.length + '</b> Schiffe abgeliefert, <b>' + puenktlich + '</b> davon pünktlich. Gewinn zusammen <b class="' + (summe < 0 ? 'minus' : 'plus') + '">' + L.euro(summe) + '</b>.</div>' +
      '<div class="klein">Bester Gewinn: „' + esc(reich.name) + '“ mit ' + L.euro(reich.gewinn) + ' · Beste Qualität: „' + esc(gut.name) + '“ mit ' + gut.qualitaet + '</div>' + schnell +
      '<div class="angebot ausbau"><div>' + ch.slice(-10).reverse().map(function (c) {
        return '<div class="ausbau-zeile"><span><b>' + D.schiffe[c.typ].name + ' „' + esc(c.name) + '“</b><small>' + esc(c.kunde) + ' · ' + kw(c.woche) + ' · ' + c.bauzeit + ' Wo. Bauzeit' +
          (c.verspaetung ? ', ' + c.verspaetung + ' Wo. zu spät' : ', pünktlich') + ' · Qualität ' + c.qualitaet + (c.prototyp ? ' · Prototyp' : '') + '</small></span>' +
          '<b class="' + (c.gewinn < 0 ? 'minus' : 'plus') + '">' + L.euro(c.gewinn) + '</b></div>';
      }).join('') + (ch.length > 10 ? '<div class="klein">… und ' + (ch.length - 10) + ' ältere.</div>' : '') + '</div></div>';
  }

  // Meister eines Gewerks: Name mit Stand oder Knopf zum Einstellen
  function meisterZelle(s, g) {
    var m = (s.meister || {})[g], MS = D.meister;
    if (!m) return '<button class="klein" data-aktion="meister" data-id="' + g + '"' + (s.ruf < MS.ab ? ' disabled title="ab Ruf ' + MS.ab + '"' : ' title="' +
      'Meister einstellen: ' + L.euro(MS.antritt) + ' Antrittsgeld, ' + L.euro(MS.gehalt) + '/Wo"') + ' aria-label="Meister einstellen">+</button>';
    var stand = m.ab > s.woche ? 'Einarbeitung bis ' + kw(m.ab) : m.rente - s.woche <= MS.vorwarnung ? 'Rente ' + kw(m.rente) : 'seit ' + kw(m.ab);
    var nach = m.nachfolger ? '<small>Nachfolge: ' + esc(m.nachfolger.name) + '</small>'
      : m.rente - s.woche <= MS.vorwarnung ? '<button class="klein" data-aktion="meister" data-id="' + g + '">Nachfolge</button>' : '';
    return '<b>' + esc(m.name) + '</b><small' + (m.rente - s.woche <= MS.vorwarnung && !m.nachfolger ? ' class="minus"' : '') + '>' + stand + '</small>' + nach;
  }

  // Stammkunde oder verärgert hinter dem Namen einer Reederei
  function kundeMarke(s, name) {
    var st = L.kundenStatus(s, name);
    return st === 'stamm' ? ' <b class="plus" title="Stammkunde: fragt öfter an und zahlt mehr">★ Stammkunde</b>'
      : st === 'veraergert' ? ' <b class="minus" title="Fragt nicht mehr an, bis die Zufriedenheit wieder steigt">verärgert</b>' : '';
  }

  // Forschung: fertige mit Haken, laufende mit Termin, übrige mit Start-Knopf
  function forschungListe(s) {
    var F = L.forschungStand(s), bereit = L.wirkung(s, 'forschung');
    var zeilen = Object.keys(D.forschung.projekte).map(function (id) {
      var pr = D.forschung.projekte[id], fertig = F.fertig.indexOf(id) >= 0, laeuft = F.laeuft && F.laeuft.id === id;
      var info = '<b>' + (fertig ? '✓ ' : '') + esc(pr.name) + '</b><small>' + esc(pr.text) + '</small><small>' + wirkungText(pr.wirkung) +
        (pr.prototyp ? ' · erstes Schiff ist ein Prototyp' : '') + '</small>';
      var rechts = fertig ? '' : laeuft ? '<small>fertig ' + kw(F.laeuft.bis) + '</small>'
        : '<button data-aktion="forschung" data-id="' + id + '"' + (!bereit || F.laeuft || (pr.ruf && s.ruf < pr.ruf) ? ' disabled' : '') +
          ' title="' + (pr.ruf && s.ruf < pr.ruf ? 'ab Ruf ' + pr.ruf : L.forschungWochen(s, id) + ' Wochen') + '">Starten<br><small>' + L.euro(pr.kosten) + '</small></button>';
      return '<div class="ausbau-zeile"><span>' + info + '</span>' + rechts + '</div>';
    }).join('');
    return '<div class="angebot ausbau"><div><b>' + sym('zahnrad') + ' Forschung</b>' + zeilen + '</div></div>';
  }

  // Geschäftsführung: wer da ist (mit Entlassen-Knopf) oder wer sich bewirbt
  function gfEintrag(s) {
    var G = D.geschaeftsfuehrer, gf = L.gfAktuell(s);
    function person(k) {
      return '<b>' + esc(k.name) + '</b> · ' + esc(k.titel) + '<div class="daten">' + esc(k.text) + '</div>' +
        '<div class="daten">+ ' + esc(k.vorteil) + ' · − ' + esc(k.nachteil) + ' · Gehalt ' + L.euro(k.gehalt) + '/Wo</div>';
    }
    var inhalt;
    if (gf) inhalt = person(gf) + '<button data-aktion="gf" data-id="weg" title="Abfindung: ' + G.abfindungWochen + ' Wochengehälter">Entlassen (' + L.euro(L.gfAbfindung(s)) + ')</button>';
    else if (s.ruf < G.ab) inhalt = '<div class="daten">Ab Ruf ' + G.ab + ' bewerben sich Leute für die Geschäftsführung.</div>';
    else inhalt = Object.keys(G.kandidaten).map(function (id) {
      var k = G.kandidaten[id];
      return '<div class="ausbau-zeile"><span>' + person(k) + '</span><button data-aktion="gf" data-id="' + id + '">Einstellen<br><small>' + L.euro(k.antritt) + '</small></button></div>';
    }).join('');
    return '<div class="angebot ausbau"><div><b>' + sym('buero') + ' Geschäftsführung</b>' + inhalt + '</div></div>';
  }

  // Stimmung der Belegschaft und Betriebsrat in Worten
  var RAT = { streng: 'verärgert', normal: 'ruhig', hilft: 'zufrieden' };
  var RAT_TEXT = {
    streng: 'verärgert. Kein „Unter Druck“, weniger Leiharbeit, Entlassungen doppelt so teuer.',
    normal: 'ruhig. Er schaut genau hin, legt sich aber nicht quer.',
    hilft: 'zufrieden. In einer Krise würde er eine Sanierung mittragen.'
  };
  function stimmungKlasse(s) { var r = L.betriebsrat(s); return r === 'streng' ? 'minus' : r === 'hilft' ? 'plus' : ''; }

  // Stahl auf Vorrat: Stand und Kaufknopf (nur mit ausgebautem Lager)
  function vorratZeile(s) {
    var platz = L.lagerPlatz(s), v = s.vorrat || { menge: 0, index: 1 };
    if (!platz) return '';
    var preis = Math.round(D.vorrat.schritt * s.preisIndex);
    return '<div class="angebot"><div><b>' + sym('stahl') + ' Stahlvorrat</b><div class="daten">Im Lager <b>' + L.euro(v.menge) + '</b> von ' + L.euro(platz) +
      (v.menge ? ' · gekauft zu ' + Math.round(v.index * 100) + ' %' : '') + ' · heute ' + Math.round(s.preisIndex * 100) + ' %</div>' +
      '<div class="daten">Kaufen lohnt, wenn der Preis unter 100 % liegt. Der Vorrat wird beim nächsten Stahl (Tagespreis) für ein Schiff verrechnet.</div></div>' +
      '<button data-aktion="vorrat"' + (v.menge + D.vorrat.schritt > platz + 1 ? ' disabled title="Lager voll"' : '') + '>Kaufen ' + L.euro(preis) + '</button></div>';
  }

  // Was zeigt das Fenster zu einem Bereich? { titel, text, knoepfe }
  function werftInfo(s, id) {
    var teil = id.split(':'), nr = Number(teil[1]);
    function inPhase(liste) { return s.projekte.filter(function (p) { return liste.indexOf(p.phase) >= 0; }); }
    var leute = L.GEWERKE.reduce(function (a, g) { return a + s.personal[g].stamm + s.personal[g].leih; }, 0);
    switch (teil[0]) {
      case 'verwaltung':
        return { titel: sym('buero') + ' Verwaltung', text: '<div>Konto <b>' + L.euro(s.geld) + '</b> · Baukredit <b>' + L.euro(s.kredit) + '</b> von ' + L.euro(L.kreditLinie(s)) +
          '</div><div class="klein">Ruf ' + Math.round(s.ruf) + ' · Materialpreis ' + Math.round(s.preisIndex * 100) + ' %</div>',
          knoepfe: '<div class="zeile">' + kreditKnopf(s, 'auf', 'Kredit aufnehmen') + kreditKnopf(s, 'ab', 'Kredit tilgen') + '</div>' + gfEintrag(s) + ausbauEintrag(s, 'verwaltung') };
      case 'ort':
        var ortN = s.ort || 0, naechste = D.ort.stufen[ortN];
        return { titel: sym('ort') + ' Papenburg', text: '<div>' + (ortN ? 'Zuletzt gebaut: <b>' + D.ort.stufen[ortN - 1].name + '</b>' : 'Ein ruhiger Ort an der Ems.') + '</div>' +
          '<div class="klein">' + leute + ' Leute auf der Werft · ' + Math.max(0, L.leihFrei(s)) + ' Leiharbeiter frei auf dem Markt</div>' +
          '<div class="klein">' + (naechste ? 'Ab ' + naechste.ab + ' Leuten auf der Werft: ' + naechste.name + ' (Leiharbeitsmarkt +' + D.ort.leihMarkt + ').' : 'Der Ort ist fertig gewachsen.') + '</div>' };
      case 'reedereien':
        var fest = s.fest && s.fest.sperre > s.woche, FE = D.reedereien.fest;
        return { titel: sym('anker') + ' Haus der Reedereien', text: '<div>Hier sitzen die Vertretungen deiner Kunden. Pünktliche, gute Schiffe machen sie zufrieden, ' +
          'Verspätung, Nachlass und Gewährleistung nicht. Ab ' + D.reedereien.stammAb + ' wird eine Reederei Stammkunde (bis sie unter ' + D.reedereien.stammBis + ' fällt): fragt öfter an, zahlt ' +
          Math.round(D.reedereien.stamm.preis * 100) + ' % mehr und bestellt gern nach. Unter ' + D.reedereien.veraergert + ' fragt sie nicht mehr an.</div>',
          knoepfe: '<div class="angebot ausbau"><div>' + D.kunden.map(function (k, i) {
            var r = L.reederei(s, k.name), st = L.kundenStatus(s, k.name);
            return '<div class="ausbau-zeile"><span><b>' + esc(k.name) + '</b>' + kundeMarke(s, k.name) + '<small>Zufriedenheit <b class="' +
              (st === 'stamm' ? 'plus' : st === 'veraergert' ? 'minus' : '') + '">' + Math.round(r.zufrieden) + '</b> von 100</small></span>' +
              '<button data-aktion="besuch" data-id="' + i + '"' + (r.besuchBis > s.woche ? ' disabled title="wieder ab ' + kw(r.besuchBis) + '"' : '') +
              '>Besuchen<br><small>' + L.euro(D.reedereien.besuch.kosten) + '</small></button></div>';
          }).join('') + '<div class="ausbau-zeile"><span><b>Werftfest</b><small>Alle Reedereien +' + FE.plus + ', ' + FE.wochen + ' Wochen lang doppelt so viele Anfragen. Höchstens einmal im Jahr.</small></span>' +
          '<button data-aktion="fest"' + (fest ? ' disabled title="wieder ab ' + kw(s.fest.sperre) + '"' : '') + '>Feiern<br><small>' + L.euro(FE.kosten) + '</small></button></div></div></div>' };
      case 'besucher':
        var gaeste = L.besucherEinnahmen(s);
        return { titel: sym('auge') + ' Besucherzentrum', text: '<div>' + (gaeste ? 'Führungen bringen diese Woche <b class="plus">' + L.euro(gaeste) + '</b>. ' : '') +
          'Im Sommer kommen mehr Busse, im Winter weniger. Je bekannter die Werft (Ruf), desto mehr Gäste.</div>', knoepfe: ausbauEintrag(s, 'besucher') };
      case 'chronik':
        return { titel: sym('pokal') + ' Werftchronik', text: chronikText(s) + bestenText() };
      case 'lehre':
        var azubis = s.azubis || [];
        return { titel: sym('haken') + ' Lehrwerkstatt', text: '<div>' + (azubis.length ? '<b>' + azubis.length + '</b> Azubis in der Ausbildung' : 'Gerade keine Azubis.') +
          ' Neue fangen jedes Jahr in KW ' + D.lehre.startKw + ' an und sind nach zwei Jahren Stammkräfte, ohne Einstellkosten. Lohn ' + L.euro(D.lehre.lohn) + '/Wo. Schon vorher helfen sie mit: je Azubi ' +
          Math.round(D.lehre.hilfe * 100) + ' % mehr Leistung im Gewerk.</div>' +
          '<div class="klein">Selbst ausgebildete Stammkräfte arbeiten sauberer: je Kopf +' + D.lehre.qualitaetJe + ' Qualität im Gewerk, höchstens +' + D.lehre.qualitaetMax +
          '. Mit eigenem Nachwuchs kommt auch die Nachfolge eines Meisters aus den eigenen Reihen: ohne Antrittsgeld, ohne Einarbeitung.</div>' +
          '<div class="personal-tabelle"><span></span><span class="klein">Azubis</span><span class="klein">Eigene</span>' + L.GEWERKE.map(function (g) {
            var n = azubis.filter(function (a) { return a.gewerk === g; }).length;
            return '<span>' + sym(g) + ' ' + D.gewerke[g].name + '</span><span>' + n + '</span><span>' + L.eigene(s, g) +
              (L.eigeneQualitaet(s, g) ? ' <small class="plus">+' + L.eigeneQualitaet(s, g) + '</small>' : '') + '</span>';
          }).join('') + '</div>',
          knoepfe: ausbauEintrag(s, 'lehre') };
      case 'klasse':
        return { titel: sym('haken') + ' Klassifikation Seefest e.V.', text: '<div>Die Gutachter nehmen jedes Schiff ab, bevor es ausdocken darf. Mit eigenem Büro auf der Werft ' +
          'finden sie Mängel schon während des Baus. Das kostet ein wenig, ist aber viel billiger als eine Gewährleistung.</div>',
          knoepfe: ausbauEintrag(s, 'klasse') };
      case 'tbuero':
        return { titel: sym('zahnrad') + ' Technisches Büro', text: '<div>Konstruktion und Entwicklung. Immer ein Forschungsprojekt nach dem anderen.</div>',
          knoepfe: forschungListe(s) + ausbauEintrag(s, 'tbuero') };
      case 'kantine':
        var essen = L.essenWahl(s);
        return { titel: sym('besteck') + ' Kantine', text: '<div>' + leute + ' Leute auf der Werft · Stimmung <b class="' + stimmungKlasse(s) + '">' + Math.round(L.stimmung(s)) +
          '</b> · Erschöpfung <b>' + Math.round(s.muede || 0) + ' %</b></div>' +
          '<div class="klein">Betriebsrat: ' + RAT_TEXT[L.betriebsrat(s)] + '</div>' +
          '<div class="klein">Essen: ' + essen.text + (essen.proKopf ? ' Zuschuss ' + L.euro(essen.proKopf * leute) + ' je Woche.' : '') + '</div>',
          knoepfe: '<div class="zeile">' + Object.keys(D.essen).map(function (k) {
            var e = D.essen[k];
            return '<button data-aktion="essen" data-id="' + k + '" class="' + (s.essen === k || (!s.essen && k === 'einfach') ? 'aktiv' : '') + '" title="' +
              (e.proKopf ? L.euro(e.proKopf) + ' je Kopf und Woche, Stimmung +' + e.stimmung : 'kostet nichts, Stimmung +0') + '">' + e.name + '</button>';
          }).join('') + '</div><div class="klein">Stimmung steigt mit gutem Essen und der Kantine, sinkt bei „Unter Druck“, Erschöpfung und Entlassungen.</div>' +
          ausbauEintrag(s, 'kantine') };
      case 'sozial':
        return { titel: sym('dusche') + ' Sozialgebäude', text: '<div>Umkleiden für <b>' + L.maxProGewerk(s) + '</b> Leute je Gewerk.</div>',
          knoepfe: ausbauEintrag(s, 'sozial') };
      case 'fertigung':
        var f = inPhase(['paneele', 'sektionen', 'bloecke']);
        return { titel: sym('fabrik') + ' Fertigungshalle', text: (f.map(function (p) { return schiffZeile(s, p); }).join('') || '<div>Gerade nichts in Arbeit.</div>') +
          '<div class="klein">Hier entstehen Paneele, Sektionen und Blöcke.</div>',
          knoepfe: personalTabelle(s, ['stahl', 'elektro']) + f.map(function (p) { return tempoZeile(s, p); }).join('') + ausbauEintrag(s, 'fertigung') };
      case 'stahllager':
        var offen = [];
        s.projekte.forEach(function (p) { Object.keys(p.material).forEach(function (m) { if (!p.material[m].da) offen.push(D.material[m].name + ' für „' + esc(p.name) + '": ' + kw(p.material[m].ankunft)); }); });
        return { titel: sym('stahl') + ' Stahllager', text: '<div>Materialpreis <b>' + Math.round(s.preisIndex * 100) + ' %</b></div>' +
          (offen.length ? '<div class="klein">Unterwegs: ' + offen.join(' · ') + '</div>' : '<div class="klein">Keine Lieferung unterwegs.</div>'),
          knoepfe: vorratZeile(s) + ausbauEintrag(s, 'lager') };
      case 'blocklager':
        return { titel: sym('kiste') + ' Blocklager', text: '<div class="klein">Fertige Blöcke warten hier, bis der Transporter sie zur Dockhalle bringt.</div>' };
      case 'halle':
        var p = s.projekte.filter(function (x) { return x.phase === 'dock' && x.dock === nr; })[0];
        var warte = WT.Render.intern.stapelWarte().filter(function (w) { return w.dock === nr; })[0], wp = warte && L.projekt(s, warte.id);
        return { titel: sym('anker') + ' Dockhalle ' + (nr + 1),
          text: p ? schiffZeile(s, p) : (wp ? '<div><b>„' + esc(wp.name) + '"</b> ist fertig und wartet aufs Ausdocken.</div>' : '<div>Leer, bereit für das nächste Schiff.</div>'),
          knoepfe: (p ? kranKnopf(s, p) + personalTabelle(s, ['stahl']) + tempoZeile(s, p) : '') + ausbauEintrag(s, 'docks') +
            '<button data-aktion="hineinschauen" data-id="' + nr + '">' + sym('auge') + ' Hineinschauen</button>' };
      case 'bauplatz':
        return { titel: sym('kran') + ' Erweiterungsfläche', text: '<div class="klein">Hier ist Platz für eine zweite, größere Dockhalle.</div>',
          knoepfe: ausbauEintrag(s, 'dockhalle2') };
      case 'pier':
        var am = inPhase(['ausruestung', 'nachbesserung', 'ueberfuehrung']);
        return { titel: sym('kran') + ' Ausrüstungspier', text: am.map(function (p) { return schiffZeile(s, p); }).join('') || '<div>Kein Schiff am Pier.</div>',
          knoepfe: personalTabelle(s, L.AUSRUESTUNG) + ausbauEintrag(s, 'pier') };
      case 'schiff':
        if (teil[1] === 'rep') return s.reparatur ? { titel: sym('kran') + ' Reparatur außen am Pier', text: reparaturBox(s) } : null;
        var sp = L.projekt(s, nr);
        if (!sp) return null;
        return { titel: sym('schiff') + ' ' + D.schiffe[sp.typ].name, text: schiffZeile(s, sp), knoepfe: tempoZeile(s, sp) };
    }
    return null;
  }

  /* ---------- Tutorial: Tour mit Lichtkegel, danach Erklärungen beim ersten Mal ---------- */
  // Wann eine Erklärung kommt (Reihenfolge = Vorrang). Texte stehen in data.js (tutorial.erstesMal).
  function inPhase(s, phasen) { return s.projekte.some(function (p) { return phasen.indexOf(p.phase) >= 0; }); }
  var TUT_WANN = {
    lieferanten: function (s) { return s.entscheidung && s.entscheidung.typ === 'lieferanten'; },
    ems: function (s) { return s.entscheidung && s.entscheidung.id === 'ems'; },
    entscheidung: function (s) { return s.entscheidung && s.entscheidung.typ === 'ereignis' && ['willkommen', 'ems'].indexOf(s.entscheidung.id) < 0; },
    stoerfall: function (s) { return !!s.stoerfall; },
    geld: function (s) { return s.geld < 0; },
    bau: function (s) { return inPhase(s, ['paneele', 'sektionen', 'bloecke']); },
    dock: function (s) { return inPhase(s, ['dock']); },
    ausruestung: function (s) { return inPhase(s, ['ausruestung']); },
    probefahrt: function (s) { return inPhase(s, ['probefahrt']); },
    bericht: function (s) { return !!s.bericht; }
  };
  var tut = null;   // { art: 'tour' | Schlüssel aus TUT_WANN, nr } solange eine Karte offen ist

  function tutorialPruefen(s) {
    if (tut || !s.tutorial || s.status !== 'laeuft' || WT.Emsfahrt.offen() || WT.Kran.offen()) return;   // nicht über dem Minispiel
    var g = s.tutorial.gesehen;
    if (!g.tour) { if (!s.entscheidung) tutZeigen('tour', 0); return; }   // Tour erst nach dem Willkommensfenster
    for (var art in TUT_WANN) if (!g[art] && TUT_WANN[art](s)) { tutZeigen(art, 0); return; }
  }

  function tutZeigen(art, nr) {
    var T = D.tutorial, tour = art === 'tour', k = tour ? T.tour[nr] : T.erstesMal[art];
    tut = { art: art, nr: nr };
    if (!el.tutKarte) {
      document.body.insertAdjacentHTML('beforeend', '<div id="tut-fang"></div><div id="tut-licht"></div><div id="tut-karte" role="dialog" aria-live="polite"></div>');
      el.tutFang = $('tut-fang'); el.tutLicht = $('tut-licht'); el.tutKarte = $('tut-karte');
      window.addEventListener('scroll', tutLage, { passive: true });
      window.addEventListener('resize', tutLage);
    }
    var knoepfe = tour
      ? '<span class="zaehler">' + (nr + 1) + ' / ' + T.tour.length + '</span>' +
        '<button class="leise" data-aktion="tut-aus">Tutorial beenden</button>' +
        (nr > 0 ? '<button data-aktion="tut-zurueck">Zurück</button>' : '') +
        '<button class="aktiv" data-aktion="tut-weiter">' + (nr < T.tour.length - 1 ? 'Weiter' : 'Los geht’s') + '</button>'
      : '<button class="leise" data-aktion="tut-aus">Tutorial ausschalten</button><button class="aktiv" data-aktion="tut-ok">Verstanden</button>';
    el.tutKarte.innerHTML = '<b class="titel">' + esc(k.titel) + '</b><p>' + esc(k.text) + '</p><div class="tut-knoepfe">' + knoepfe + '</div>';
    [el.tutFang, el.tutLicht, el.tutKarte].forEach(function (e) { e.hidden = false; });
    var ziel = k.ziel && document.querySelector(k.ziel);
    if (ziel) { bereichVon(ziel); tutRollen(ziel); }
    tutLage();
    el.tutKarte.querySelector('button.aktiv').focus({ preventScroll: true });
  }

  // Ziel in den sichtbaren Bereich rollen. Auf dem Handy klebt das Werftbild oben (sticky), darunter ist Platz.
  // Hohe Bereiche (z. B. Personal) beginnen oben, damit die Karte unten Platz hat.
  function tutRollen(ziel) {
    if (ziel.closest('#modal')) { ziel.scrollIntoView({ block: 'center' }); return; }
    var spalte = ziel.closest('.panel');   // am PC scrollen die Spalten einzeln: Ziel dort nach oben holen
    if (spalte) spalte.scrollTop += ziel.getBoundingClientRect().top - spalte.getBoundingClientRect().top - 30;
    var buehne = $('buehne'), oben = 0;
    if (getComputedStyle(buehne).position === 'sticky' && !buehne.contains(ziel) && !$('kopf').contains(ziel)) oben = buehne.offsetHeight;
    var r = ziel.getBoundingClientRect(), platz = window.innerHeight - oben;
    var soll = r.height > platz * 0.55 ? oben + 10 : oben + (platz - r.height) / 2;
    window.scrollBy(0, r.top - soll);
  }

  // Lichtkegel auf den Zielbereich legen, Karte in die andere Bildschirmhälfte (bei hohen Bereichen nach unten)
  function tutLage() {
    if (!tut) return;
    var k = tut.art === 'tour' ? D.tutorial.tour[tut.nr] : D.tutorial.erstesMal[tut.art];
    var ziel = k.ziel && document.querySelector(k.ziel), r = ziel && ziel.getBoundingClientRect();
    var spalte = ziel && ziel.closest('.panel');
    if (r && spalte) {   // nur den sichtbaren Teil innerhalb der Spalte hervorheben
      var sp = spalte.getBoundingClientRect(), o = Math.max(r.top, sp.top), u = Math.min(r.bottom, sp.bottom);
      r = { left: r.left, width: r.width, top: o, height: Math.max(0, u - o) };
    }
    var licht = el.tutLicht.style, karte = el.tutKarte.style;
    if (r && r.width && r.height) {
      licht.left = (r.left - 6) + 'px'; licht.top = (r.top - 6) + 'px';
      licht.width = (r.width + 12) + 'px'; licht.height = (r.height + 12) + 'px';
      el.tutLicht.classList.remove('ohne');
      var unten = r.height > window.innerHeight * 0.45 || r.top + r.height / 2 < window.innerHeight / 2;
      karte.top = unten ? 'auto' : '12px'; karte.bottom = unten ? '12px' : 'auto';
    } else {
      el.tutLicht.classList.add('ohne');
      karte.top = '50%'; karte.bottom = 'auto';
    }
    el.tutKarte.classList.toggle('mitte', !(r && r.width && r.height));
  }

  function tutSchliessen() {
    tut = null;
    [el.tutFang, el.tutLicht, el.tutKarte].forEach(function (e) { e.hidden = true; });
  }

  function tutKlick(aktion) {
    var M = WT.Main, war = tut;
    if (!war) return;
    if (aktion === 'tut-weiter' && war.nr < D.tutorial.tour.length - 1) { tutZeigen('tour', war.nr + 1); return; }
    if (aktion === 'tut-zurueck') { tutZeigen('tour', Math.max(0, war.nr - 1)); return; }
    tutSchliessen();
    if (aktion === 'tut-aus') M.aktion(function (s) { return L.tutorialSetzen(s, false); });
    else M.aktion(function (s) { return L.tutorialGesehen(s, war.art); });   // Tour fertig oder Erklärung gelesen
  }
  function tutorialOffen() { return !!tut; }

  function aktualisieren(s) {
    document.body.classList.toggle('cvd', !!WT.Main.einstellungen().farbenblind);
    kopf(s);
    projekte(s);
    angebote(s);
    personal(s);
    logbuch(s);
    finanzenZeigen(s);
    reiterMarken(s);
    zieleZeigen(s);
    modal(s);
    if (tipp) tippZeigen(tipp);
    tutorialPruefen(s);
  }

  /* ---------- Bereiche: Reiter auf dem Handy, rechte Spalte am PC --------- */
  // reiter: welcher Bereich auf dem Handy zu sehen ist; rechts: Logbuch oder Finanzen in der rechten Spalte
  var reiter = 'auftraege', rechts = 'log';
  function handy() { return window.matchMedia('(max-width: 700px)').matches; }
  function bereichZeigen(id) {
    if (id === 'log' || id === 'finanzen') rechts = id;
    reiter = id;
    document.body.className = document.body.className.replace(/\breiter-\S+/g, '').trim() + ' reiter-' + id;
    aktualisieren(WT.Main.stand());
    if (handy()) {   // Bereich oben unter dem klebenden Werftbild beginnen lassen
      var oben = $('panels').getBoundingClientRect().top + window.scrollY - $('buehne').offsetHeight;
      if (window.scrollY > oben) window.scrollTo(0, oben);
    }
  }
  // Zu dem Bereich wechseln, in dem ein Element steht (Tutorial, Einblendung „Neue Anfrage“)
  function bereichVon(ziel) {
    var p = ziel && ziel.closest('[data-bereich]');
    if (!p) return;
    var id = p.dataset.bereich === 'rechts' ? (ziel.closest('#finanzen') ? 'finanzen' : 'log') : p.dataset.bereich;
    if ((handy() && id !== reiter) || (p.dataset.bereich === 'rechts' && id !== rechts)) bereichZeigen(id);
  }
  function finanzenZeigen(s) {
    var zeigen = rechts === 'finanzen';
    el.finanzen.hidden = !zeigen;
    el.log.hidden = zeigen;
    document.querySelectorAll('[data-aktion=rechts]').forEach(function (b) { b.classList.toggle('aktiv', b.dataset.id === rechts); });
    document.querySelectorAll('[data-aktion=reiter]').forEach(function (b) { b.classList.toggle('aktiv', b.dataset.id === reiter); });
    if (!zeigen || !el.finanzen.offsetParent) return;   // unsichtbar: nicht rechnen
    var fang = el.finanzen.querySelector('.fang');
    if (fang && fang.matches(':active')) return;          // nicht unter dem Finger neu zeichnen
    el.finanzen.innerHTML = WT.Finanzen.html(s, el.finanzen.clientWidth);
    WT.Finanzen.anbinden(el.finanzen);
  }
  // Punkte an den Reitern: eine Anfrage wäre annehmbar (gelb), in einem Gewerk fehlen Leute (rot)
  function reiterMarken(s) {
    var b = L.bedarf(s), fehlt = L.GEWERKE.some(function (g) { return s.personal[g].stamm + s.personal[g].leih < b[g]; });
    var anfrage = s.angebote.some(function (a) { return L.kannAnnehmen(s, a.typ); });
    var marke = { auftraege: anfrage ? 'gelb' : '', personal: fehlt ? 'rot' : '' };
    el.reiter.querySelectorAll('button').forEach(function (k) { k.querySelector('i').className = marke[k.dataset.id] || ''; });
  }

  function zieleZeigen(s) {
    var html = L.zieleAnzeige(s).map(function (z) {
      return '<li><span class="ziel-text">' + esc(z.text) + '</span>' + (z.soll > 1 ? '<span class="ziel-stand">' + z.ist + ' / ' + z.soll + '</span>' : '') +
        '<span class="ziel-lohn">' + esc(z.belohnung) + '</span></li>';
    }).join('');
    html = html ? '<ul>' + html + '</ul>' : '<p class="klein">Alle Werftziele erreicht. Hut ab!</p>';
    var h = L.herausforderungStand(s);
    if (h && !h.fertig) html = '<div class="herausforderung" title="' + esc(h.text) + '"><b>' + esc(h.name) + '</b>: ' + h.ist + ' / ' + h.soll +
      (h.bis ? ' · noch ' + Math.max(0, h.bis - s.woche) + ' Wo.' : '') + '</div>' + html;
    if (el.ziele.innerHTML !== html) el.ziele.innerHTML = html;
  }

  // Hinweisleiste zum Störfall, läuft jedes Bild: nur Breite der Uhr ändern, Text nur bei Wechsel
  var stoerVorher = '';
  function stoerfallAnzeigen(info, anteil) {
    var box = el.stoerfall, schluessel = info ? info.titel : '';
    if (schluessel !== stoerVorher) {
      stoerVorher = schluessel;
      box.classList.toggle('versteckt', !info);
      if (info) {
        box.querySelector('b').textContent = info.titel + '!';
        box.querySelector('button').textContent = 'Eingreifen';
        box.title = 'Behebt den Störfall. Geht auch per Klick aufs blinkende Warnzeichen im Werftbild.';
      }
    }
    if (info) box.querySelector('.uhr i').style.width = Math.round(anteil * 100) + '%';
  }

  var tempoVorher = null;
  function tempoAnzeigen(tempo, pausiert, grund, eilt) {   // läuft jedes Bild: Knöpfe nur bei Änderung anfassen
    var schluessel = tempo + (eilt ? '+' : '');
    if (schluessel !== tempoVorher) {
      tempoVorher = schluessel;
      document.querySelectorAll('[data-tempo]').forEach(function (b) {
        var an = Number(b.dataset.tempo) === tempo;
        b.classList.toggle('aktiv', an);
        b.classList.toggle('eilt', an && !!eilt);
      });
    }
    var s = WT.Main.stand(), entscheidung = !!(s && s.entscheidung);
    var text = entscheidung ? (eingeklappt ? 'Entscheidung offen, unten wieder öffnen' : '') : (grund || '');
    el['pause-hinweis'].classList.toggle('an', pausiert);
    el['pause-hinweis'].classList.toggle('entscheidung', entscheidung || s.status !== 'laeuft');
    if (el['pause-grund'].textContent !== text) el['pause-grund'].textContent = text;
    if (tut) tutLage();   // Ziel kann erst nach der Karte sichtbar werden (z. B. Störfall-Leiste)
  }

  function einstellungenZeigen() { einstOffen = true; modalSchluessel = null; aktualisieren(WT.Main.stand()); }
  function neustartFragen() { frageOffen = true; modalSchluessel = null; aktualisieren(WT.Main.stand()); }
  function hilfeZeigen() { hilfeOffen = true; modalSchluessel = null; aktualisieren(WT.Main.stand()); }
  function modalOffen() { return !el.modal.classList.contains('versteckt'); }

  WT.UI = { init: init, aktualisieren: aktualisieren, tempoAnzeigen: tempoAnzeigen, stoerfallAnzeigen: stoerfallAnzeigen, hilfeZeigen: hilfeZeigen, neustartFragen: neustartFragen, einstellungenZeigen: einstellungenZeigen, modalOffen: modalOffen, tutorialOffen: tutorialOffen, bereichVon: bereichVon,
    fotomodus: fotomodus, fotoOffen: function () { return fotoAn; } };
})(typeof window !== 'undefined' ? window : globalThis);
