/* ==========================================================================
   Werft-Tycoon – Minispiel „Selbst an den Kran“: Rumpfblöcke im Dock absetzen.
   Der Block hängt am Brückenkran und pendelt. Über den fertigen Rumpf heben,
   vorn auspendeln lassen, ohne Spalt danebensetzen.
   Physik (welt/schritt) ist von der Anzeige getrennt und läuft auch in Node.
   Gezeichnet wird in der echten Dockhalle (render-3d.js), hier kommen nur der
   Block, die Vorschau am Ziel und die Kamera dazu.
   Maße in Welt-Einheiten (1 Einheit = 20 cm), alle Werte aus data.js (kran).
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var SCHWERE = 49;   // Einheiten/s²

  /* ---------- Physik ------------------------------------------------------- */
  // Alle Strecken gemessen vom Ziel: 0 = Block sitzt genau, minus = Richtung Landseite (dort steht schon der Rumpf)
  // werte: { typ, halle, bloecke (N), c (schon gesetzt), anzahl } aus L.kranWerte
  function welt(werte, c) {
    var F = WT.DATA.kran, M = WT.Werftplan.welt(), h = M.HALLEN[werte.halle], g = h.g, N = werte.bloecke;
    var m = M.masse(werte.typ, 0, (g.y0 + g.y1) / 2, -g.t + 4);
    m.x = g.x0 + (g.x1 - g.x0 - m.L) / 2;
    function hoch(u) { return m.top * (1 + M.sprung(u, m.f)); }
    var bl = m.L / N, dach = h.h - 19, top = hoch((c + 1) / N);
    return { F: F, werte: werte, m: m, h: h, c: c, N: N, bl: bl, mitte: m.x + (c + 0.5) * bl, dach: dach, top: top,
      deck: c > 0 ? hoch(c / N) : 0, hMax: dach - 6 - m.zk - top, hStart: 6 - m.zk,
      kMin: h.x0 + 5 - (m.x + c * bl), kMax: Math.min(90, h.x1 - 8 - (m.x + (c + 1) * bl)), schwung: F.schwung[werte.typ] || 1 };
  }
  // k: Kran, v: sein Tempo, px/pv: Ausschlag und Tempo der pendelnden Last, h: Höhe über dem Sitz
  function neuerZustand(w) {
    return { k: w.kMin, v: 0, px: 0, pv: 0, h: w.hStart, t: 0, aussen: w.c === 0, sperre: 0, anecken: 0, gesetzt: false, zuWeit: 0 };
  }
  function lage(z) { return z.k + z.px; }
  function seilLaenge(w, z) { return w.dach - (w.m.zk + z.h + w.top); }

  // Ein Zeitschritt. fahrt: −1 landwärts, +1 wasserwärts; hub: +1 heben, −1 senken. Gibt zurück: '' | 'anecken' | 'gesetzt' | 'zuWeit'
  function schritt(w, z, dt, fahrt, hub) {
    if (z.gesetzt) return '';
    var F = w.F, meldung = '';
    function anecken() { if (z.sperre > 0) return; z.anecken++; z.sperre = 1.2; meldung = 'anecken'; }
    z.t += dt; z.sperre = Math.max(0, z.sperre - dt); z.zuWeit = Math.max(0, z.zuWeit - dt);
    var dv = Math.max(-F.beschleunigung * dt, Math.min(F.beschleunigung * dt, fahrt * F.tempo - z.v));
    if ((z.k <= w.kMin && z.v + dv < 0) || (z.k >= w.kMax && z.v + dv > 0)) dv = -z.v;   // Endanschlag der Kranbahn
    z.v += dv; z.k += z.v * dt;
    // Pendel: Beschleunigt der Kran, bleibt die Last zurück. Langes Seil schwingt langsam und weit, kurzes schnell und wenig.
    var l = Math.max(20, seilLaenge(w, z) + w.top / 2);
    z.pv += -dv * w.schwung - SCHWERE / l * z.px * dt;
    z.pv *= Math.exp(-F.daempfung * dt);
    z.px += z.pv * dt;
    z.h = Math.min(w.hMax, z.h + hub * F.heben * (hub < 0 && z.h < 8 ? 0.45 : 1) * dt);   // kurz vor dem Aufsetzen im Kriechgang
    var d = lage(z), tempo = z.v + z.pv, ueber = w.c > 0 && d < 0 && d > -(w.c + 1) * w.bl;
    if (ueber && z.h < w.deck) {
      if (z.aussen) {   // seitlich gegen den fertigen Rumpf: sanft anlegen ist erlaubt, Anstoßen nicht
        if (-tempo > F.sanft) anecken();
        if (z.k < -3) { z.k = -3; z.v = Math.max(0, z.v); }
        z.px = -z.k; z.pv = -z.v + Math.max(0, -tempo) * 0.2;
      } else if (d > -F.fuehrung) { z.pv += 40 * dt; z.h = Math.max(z.h, w.deck - 0.5); }   // knapp daneben: Führungsbleche schieben ihn nach vorn
      else { z.h = w.deck; if (hub < 0) anecken(); }                   // auf das Deck gesetzt
    }
    if (!ueber || z.h >= w.deck) z.aussen = lage(z) >= -0.01 || w.c === 0;
    if (z.h <= 0) {
      z.h = 0; d = lage(z);
      if (Math.abs(d) <= F.weit && Math.abs(tempo) < F.ruhig) { z.gesetzt = true; return 'gesetzt'; }
      z.pv -= tempo * Math.min(1, 4 * dt);   // schleift über die Pallen
      if (Math.abs(d) > F.weit && !z.zuWeit) { z.zuWeit = 2.5; meldung = meldung || 'zuWeit'; }
    }
    return meldung;
  }
  // Wie gut sitzt der Block? spalt in Einheiten
  function note(spalt) { var F = WT.DATA.kran; return spalt <= F.sauber ? 'sauber' : spalt <= F.gut ? 'gut' : 'schief'; }

  // Testhilfe: ein Block mit Autopilot. art: { traege: Reaktionszeit in s, genau: Toleranz beim Absenken, hast: 0..1 }
  function autopilot(w, art) {
    var alt = [];
    return function (z) {
      alt.push([z.k, z.v, z.px, z.pv, z.h]);
      var s = alt[Math.max(0, alt.length - 1 - Math.round(art.traege * 60))], k = s[0], v = s[1], pv = s[3], h = s[4], d = k + s[2], ziel = w.c > 0 ? 1.2 : 0;
      var drueber = d > -0.5, hoch = w.c > 0 && h < w.deck + 4 && !z.aussen;
      // Wunschtempo: so schnell, dass der Bremsweg reicht; dazu dem Pendel nachfahren, das nimmt den Schwung heraus
      var weit = ziel - k, wunsch = Math.sign(weit) * Math.min(w.F.tempo, Math.sqrt(2 * w.F.beschleunigung * Math.abs(weit)) * 0.8);
      if (Math.abs(weit) < 25) wunsch += pv * 0.5;
      var fahrt = Math.abs(wunsch) < 0.8 ? 0 : wunsch > 0 ? (v < wunsch ? 1 : 0) : (v > wunsch ? -1 : 0);
      if (hoch && k > w.kMin + 4) fahrt = Math.min(0, fahrt);
      var ruhig = Math.abs(d - ziel) < art.genau && Math.abs(v + pv) < 1.5 + art.genau;
      return [hoch && k <= w.kMin + 4 && d + w.bl > -w.c * w.bl - 10 ? 0 : fahrt, hoch ? 1 : ruhig || (drueber && h > w.deck + 6) ? -1 : 0];
    };
  }
  function simuliere(werte, c, art) {
    var w = welt(werte, c), z = neuerZustand(w), pilot = autopilot(w, art);
    while (!z.gesetzt && z.t < w.F.frist) { var u = pilot(z); schritt(w, z, 1 / 60, u[0], u[1]); }
    return { zeit: z.t, spalt: z.gesetzt ? Math.abs(lage(z)) : null, anecken: z.anecken };
  }

  /* ---------- Ablauf ------------------------------------------------------- */
  var box = null, el = {}, w = null, z = null, werte = null, melden = null, nr = 0, liste = [], anecken = 0;
  var phase = '', uhr = 0, pausiert = false, tasten = {}, finger = {}, piepUhr = 0, bewegt = 0, rufText = '', rufZeit = 0;
  var R = null, last = null, geist = null, spiegel = 1;

  function offen() { return !!box; }
  function klang(n) { if (WT.Sound) WT.Sound.spiele(n, R && w ? R.hoeren(w.mitte, w.m.y, 20) : null); }
  function meter(e) { return (Math.abs(e) * 0.2).toFixed(1).replace('.', ',') + ' m'; }

  function starten(neueWerte, fertig) {
    if (box || !WT.Render3D || !WT.Render3D.intern || !WT.Render3D.moeglich()) return;
    R = WT.Render3D.intern; werte = neueWerte; melden = fertig; nr = 0; liste = []; anecken = 0; pausiert = false; tasten = {}; finger = {};
    // Dockhalle 1 liegt hinter Halle 2, dort schaut man von der anderen Seite herein. Links und rechts gelten immer so, wie man es sieht.
    spiegel = werte.halle === 0 ? -1 : 1;
    box = document.createElement('div');
    box.id = 'kranspiel';
    box.innerHTML = '<div class="kran-kopf"><b></b><span class="kran-nr"></span><i class="kran-uhr"><i></i></i></div>' +
      '<div class="kran-ruf" aria-live="polite"></div>' +
      '<div class="kran-skala"><i class="gut"></i><i class="sauber"></i><i class="zeiger"></i></div>' +
      '<div class="kran-knoepfe"><span><button data-kran="links" aria-label="Kran nach links">◀</button><button data-kran="rechts" aria-label="Kran nach rechts">▶</button></span>' +
      '<button data-kran="abbruch" class="leise">Kranführer übernimmt</button>' +
      '<span><button data-kran="hoch" aria-label="Heben">▲</button><button data-kran="runter" aria-label="Senken">▼</button></span></div>' +
      '<div class="spiel-ende"><h2></h2><p></p><button class="aktiv" data-kran="weiter"></button> <button class="leise" data-kran="abbruch">Doch nicht</button></div>';
    document.getElementById('buehne').appendChild(box);
    ['kopf b', 'nr', 'uhr i', 'ruf', 'skala', 'knoepfe'].forEach(function (k) { el[k.split(' ')[0]] = box.querySelector('.kran-' + k); });
    el.zeiger = box.querySelector('.zeiger'); el.ende = box.querySelector('.spiel-ende');
    var F = WT.DATA.kran, p = function (e) { return (e / F.weit * 50) + '%'; };
    [['gut', F.gut], ['sauber', F.sauber]].forEach(function (s) { var q = box.querySelector('.' + s[0]); q.style.left = 'calc(50% - ' + p(s[1]) + ')'; q.style.width = p(s[1] * 2); });
    el.kopf.textContent = '„' + werte.name + '“';
    document.body.classList.add('kranspiel');
    WT.Render.groesse();
    ['keydown', 'keyup'].forEach(function (a) { root.addEventListener(a, taste, true); });
    root.addEventListener('blur', loslassen);
    ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave'].forEach(function (a) { box.addEventListener(a, zeiger); });
    box.addEventListener('click', geklickt);
    box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    WT.Render.zeitSetzen(0.38);   // Tagschicht: im Dunkeln sieht man den Spalt nicht
    blockVorbereiten();
    phase = 'anleitung';
    tafel('Selbst an den Kran', 'Setze ' + (werte.anzahl > 1 ? werte.anzahl + ' Blöcke' : 'den letzten Block') + ' auf den gelben Umriss, möglichst ohne Spalt zum fertigen Rumpf. ' +
      'Hebe den Block zuerst über das Deck. Fährst du ruckartig, pendelt er: rechtzeitig bremsen und kurz warten.\n\n' +
      (root.matchMedia && root.matchMedia('(pointer: coarse)').matches ? 'Links fahren, rechts heben und senken.' : 'Pfeiltasten oder WASD: ← → fahren, ↑ heben, ↓ senken. Leertaste: Pause.'), 'An die Steuerung');
  }

  function blockVorbereiten() {
    w = welt(werte, werte.c + nr); z = neuerZustand(w); uhr = w.F.frist; rufText = '';
    teileWeg();
    last = R.rumpfStueck(w.m, w.c / w.N, (w.c + 1) / w.N, false);
    geist = R.rumpfStueck(w.m, w.c / w.N, (w.c + 1) / w.N, true);
    R.welt3().add(last, geist);
    el.nr.textContent = 'Block ' + (nr + 1) + ' von ' + werte.anzahl;
  }
  function teileWeg() {
    [last, geist].forEach(function (g) {
      if (!g) return;
      R.welt3().remove(g);
      g.traverse(function (o) { if (o.geometry && !o.geometry.userData.geteilt) o.geometry.dispose(); });
    });
    last = geist = null;
  }
  function tafel(titel, text, knopf) {
    el.ende.querySelector('h2').textContent = titel;
    el.ende.querySelector('p').textContent = text;
    el.ende.querySelector('button').textContent = knopf;
    el.ende.querySelector('.leise').hidden = phase === 'ende';
    el.ende.classList.remove('versteckt');
    box.classList.add('tafel');
  }
  function schliessen() {
    ['keydown', 'keyup'].forEach(function (a) { root.removeEventListener(a, taste, true); });
    root.removeEventListener('blur', loslassen);
    teileWeg();
    R.kranFuehren(null);
    WT.Render3D.kamera.fest(null);
    WT.Render.zeitSetzen(null);
    box.remove(); box = null; phase = '';
    document.body.classList.remove('kranspiel');
    WT.Render.groesse();
  }

  var TASTE = { ArrowLeft: 'links', a: 'links', ArrowRight: 'rechts', d: 'rechts', ArrowUp: 'hoch', w: 'hoch', ArrowDown: 'runter', s: 'runter' };
  function taste(e) {
    var k = TASTE[e.key] || TASTE[e.key.toLowerCase()], runter = e.type === 'keydown';
    e.stopPropagation();   // Tempo, Fotomodus und Kamera hören hier nicht mit
    if (k) { e.preventDefault(); tasten[k] = runter; return; }
    if (!runter || e.repeat) return;
    if (e.code === 'Space' || e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      if (!el.ende.classList.contains('versteckt')) knopf('weiter');
      else if (e.key !== 'Enter' && phase === 'fahrt') pausiert = !pausiert;
    }
  }
  function zeiger(e) {
    var b = e.target.closest && e.target.closest('[data-kran]'), art = b && b.dataset.kran;
    if (e.type !== 'pointerdown') { delete finger[e.pointerId]; return; }
    if (!art) { if (pausiert) pausiert = false; return; }
    if (['links', 'rechts', 'hoch', 'runter'].indexOf(art) >= 0) { finger[e.pointerId] = art; pausiert = false; }
  }
  function geklickt(e) { var b = e.target.closest('[data-kran]'); if (b) knopf(b.dataset.kran); }   // Fahrtasten ignoriert knopf()
  function loslassen() { tasten = {}; finger = {}; }   // Fenster gewechselt: keine Taste bleibt hängen
  function gedrueckt(art) { return tasten[art] || Object.keys(finger).some(function (k) { return finger[k] === art; }) ? 1 : 0; }

  function knopf(art) {
    if (art === 'weiter' && phase === 'anleitung') { phase = 'fahrt'; el.ende.classList.add('versteckt'); box.classList.remove('tafel'); klang('klick'); }
    else if (art === 'weiter' && phase === 'ende') schliessen();
    else if (art === 'abbruch' && phase !== 'ende') {
      if (!liste.length) { schliessen(); return; }   // noch nichts gesetzt: zählt nicht, später noch einmal möglich
      beenden();
    }
  }
  function rufen(text, art, zeit) { rufText = text; rufZeit = zeit || 0; el.ruf.className = 'kran-ruf ' + (art || ''); el.ruf.textContent = text; }

  var LOB = { sauber: 'Passt wie angegossen!', gut: 'Sitzt. Den Rest zieht der Schweißer bei.', schief: 'Da passt noch eine Hand dazwischen. Nacharbeit!' };
  function gesetzt() {
    var spalt = Math.abs(lage(z)), n = note(spalt);
    liste.push({ note: n, spalt: spalt });
    phase = 'sitzt'; bewegt = 0;
    klang('absetzen'); if (n !== 'schief') klang('gut');
    rufen(LOB[n] + ' Spalt ' + Math.round(spalt * 20) + ' cm', n, 9);
    if (WT.Effekte3D) for (var i = 0; i < 8; i++) WT.Effekte3D.rauchAus(w.mitte + (i % 4 - 1.5) * w.bl * 0.3, w.m.y + (i < 4 ? -1 : 1) * w.m.B * 0.5, w.m.zk + 1, false, 0.5);
  }
  function beenden() {
    phase = 'ende'; teileWeg();
    var text = melden({ bloecke: liste, anecken: anecken }), sauber = liste.filter(function (b) { return b.note === 'sauber'; }).length;
    var alle = sauber === werte.anzahl && !anecken, schief = liste.some(function (b) { return b.note === 'schief'; });
    klang(alle ? 'jubel' : 'gut');
    tafel(alle ? 'Meisterhaft gesetzt!' : schief && !sauber ? 'Das übt sich noch' : 'Schicht geschafft', text, 'Zurück zur Werft');
  }

  // Der Einweiser am Boden sagt, was als Nächstes zu tun ist
  function einweiser() {
    if (rufZeit > 0) return;
    var d = lage(z), rechts = spiegel > 0, F = w.F, text, art = '';
    if (pausiert) text = 'Pause. Leertaste oder Antippen zum Weitermachen';
    else if (w.c > 0 && !z.aussen && d < -F.fuehrung && z.h < w.deck + 1) text = 'Höher! Noch ' + meter(w.deck + 1.5 - z.h) + ' bis übers Deck';
    else if (Math.abs(d) > F.weit) text = (d < 0) === rechts ? 'Noch ' + meter(d) + ' nach rechts ▶' : '◀ Noch ' + meter(d) + ' nach links';
    else if (Math.abs(z.v + z.pv) > 7) text = 'Er pendelt noch. Ruhig!';
    else if (Math.abs(d) <= F.sauber) { text = z.h > 12 ? 'Passt! Ablassen ▼' : 'Langsam ab …'; art = 'gut'; }
    else { text = (Math.abs(d) <= F.gut ? 'Fast! ' : '') + 'Noch ' + meter(d); text = (d < 0) === rechts ? text + ' ▶' : '◀ ' + text; }
    if (text !== rufText) rufen(text, art);
  }

  // Jedes Bild, aufgerufen aus main.js vor dem Zeichnen der Werft
  function bild(dt) {
    if (!box) return;
    dt = Math.min(0.05, dt);
    if (root.document.hidden && phase === 'fahrt') pausiert = true;
    rufZeit = Math.max(0, rufZeit - dt);
    if (phase === 'fahrt' && !pausiert) {
      var fahrt = (gedrueckt('rechts') - gedrueckt('links')) * spiegel, hub = gedrueckt('hoch') - gedrueckt('runter');
      for (var n = Math.ceil(dt * 120), i = 0; i < n && phase === 'fahrt'; i++) {
        var m = schritt(w, z, dt / n, fahrt, hub);
        if (m === 'anecken') { anecken++; klang('anecken'); rufen('Rums! Angeeckt', 'schief', 1.4); funken(); }
        if (m === 'zuWeit') { klang('absetzen'); rufen('Zu weit weg. Noch einmal anheben ▲', 'schief', 2); }
        if (m === 'gesetzt') gesetzt();
      }
      bewegt += ((Math.abs(z.v) / w.F.tempo * 0.7 + Math.abs(hub) * 0.4) - bewegt) * Math.min(1, dt * 8);
      uhr -= dt;
      // Der Einweiser piept schneller, je näher der Block am Ziel ist
      piepUhr -= dt;
      var d = Math.abs(lage(z));
      if (phase === 'fahrt' && d < 30 && z.h < w.deck + 14 && piepUhr <= 0) { klang('piep'); piepUhr = 0.15 + d * 0.03; }
      if (phase === 'fahrt' && uhr <= 0) {   // Schicht vorbei: der Kranführer setzt ihn, ohne Vor- und Nachteil
        liste.push({ note: 'profi', spalt: 0 });
        phase = 'sitzt'; rufen('Schichtwechsel! Den Block setzt der Kranführer.', '', 9); klang('pause');
      }
      if (phase === 'fahrt') einweiser();
    } else if (phase === 'fahrt') einweiser();
    else if (phase === 'sitzt') {   // beiziehen, Haken lösen, zurückfahren, nächster Block
      var zug = Math.min(1, dt * 5), weg = lage(z);
      z.k += z.px * zug; z.px *= 1 - zug;
      if (Math.abs(weg) > w.F.weit && z.h < w.deck + 2) z.h += 30 * dt;   // der Kranführer hebt ihn erst übers Deck
      else if (Math.abs(weg) > w.F.weit) z.k -= Math.sign(weg) * 60 * dt;
      else { z.k -= weg * zug; z.h = Math.max(0, z.h - Math.max(z.h * zug, 6 * dt)); }
      if (z.h < 0.5) bewegt += dt;
      if (z.h < 0.5 && bewegt < 1.6 && Math.random() < 0.5) funken();
      if (bewegt > 2.4) { nr++; if (nr >= werte.anzahl) { teileWeg(); beenden(); } else { blockVorbereiten(); phase = 'fahrt'; bewegt = 0; } }
    }
    if (!box) return;
    zeigen(dt);
  }
  function funken() { if (WT.Effekte3D) WT.Effekte3D.funkenAus(w.m.x + w.c * w.bl, w.m.y - spiegel * -w.m.B * 0.5, w.m.zk + w.top * Math.random(), 5, w.m.zk); }

  function zeigen(dt) {
    var fertig = phase === 'ende', d = lage(z), m = w.m, x = w.mitte + z.k, oben = m.zk + z.h + w.top + 9;
    if (last) { last.position.set(w.mitte + d, -m.y, m.zk + z.h + w.top); last.rotation.y = -Math.atan2(z.px, Math.max(20, seilLaenge(w, z))) * 0.35; }
    if (geist) { geist.position.set(w.mitte, -m.y, m.zk + w.top); geist.visible = phase === 'fahrt' || phase === 'anleitung'; geist.userData.mat.opacity = 0.13 + 0.05 * Math.sin(Date.now() / 260); }
    R.kranFuehren({ halle: werte.halle, x: x, haken: fertig ? w.dach - 12 : oben, aus: fertig ? 0 : z.px, c: werte.c + (fertig ? liste.length : nr) });
    // Kamera: von der Seite, folgt der Last und schaut ein Stück voraus zum Ziel. Beim Absetzen genau quer, damit man den Spalt sieht
    var nah = Math.max(0, 1 - Math.abs(d) / 60), asp = box.clientWidth / Math.max(1, box.clientHeight);
    // (in der Anleitung weiter weg, damit Block und Ziel zusammen im Bild sind)
    var ganz = phase === 'anleitung' && asp > 1, voraus = 70 * Math.min(1, asp), blickX = w.mitte + d - (ganz ? d * 0.5 : Math.max(-voraus, Math.min(voraus, d * 0.5)));
    WT.Render3D.kamera.fest({ x: blickX, y: m.y, z: m.zk + w.top * 0.5 + z.h * 0.45 + (asp < 1 ? -14 : 4), ab: (205 - 30 * nah + (ganz ? Math.abs(d) * 0.6 : 0)) * Math.max(1, Math.min(1.4, 1.05 / asp)),
      az: spiegel * -(Math.PI / 2 - 0.45 * (1 - nah)), el: 0.13 + 0.07 * (1 - nah) });
    el.uhr.style.width = Math.max(0, uhr / w.F.frist * 100) + '%';
    el.uhr.classList.toggle('knapp', uhr < 10);
    var zeig = phase === 'fahrt' && Math.abs(d) < w.F.weit * 1.6;
    el.skala.classList.toggle('sichtbar', zeig);
    if (zeig) el.zeiger.style.left = Math.max(0, Math.min(100, 50 + spiegel * d / w.F.weit * 50)) + '%';
  }

  WT.Kran = { starten: starten, offen: offen, bild: bild, welt: welt, schritt: schritt, neuerZustand: neuerZustand, lage: lage, note: note, simuliere: simuliere, autopilot: autopilot,
    motor: function () { return box && phase === 'fahrt' && !pausiert ? Math.min(1, bewegt) : 0; },
    stand: function () { return { w: w, z: z, phase: phase, uhr: uhr, liste: liste }; } };
})(typeof window !== 'undefined' ? window : globalThis);
