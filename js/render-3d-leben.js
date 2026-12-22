/* Fehnwerft 3D – Leben auf der Werft: Fahrzeuge, Leute, Tiere, Verkehr auf Ems und Kanal, Wolken, Ausbauten.
   Die Wege, Bauteillisten und Orte kommen aus werftplan.js (WT.Werftplan.welt()).
   Bausteine wie kasten() und mat() kommen aus render-3d.js (WT.Render3D.intern).
   Alles wird einmal gebaut und dann Bild für Bild nur verschoben, gedreht oder ein-/ausgeblendet. */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T) return;

  var R, I, M;                         // render-3d intern, render.js intern, Maße und Wege
  var E = WT.Effekte3D, fertigungStufe = 0;   // Rauch und Dampf (render-3d-effekte.js)
  var gruppe = null, zt = null, hell = 1, dA = 0, letzteAnimT = null, leute = 0;

  function mat(f) { return R.mat(f); }
  function neueGruppe() { var g = new T.Group(); gruppe.add(g); return g; }
  function stellen(o, x, y, z, h) { o.position.set(x, -y, z); o.rotation.z = -(h || 0); o.visible = true; }
  // Fahrtrichtung eines Wegpunkts (Achse und Vorzeichen) als Winkel
  function kurs(q) { return q.ach === 'x' ? (q.s > 0 ? 0 : Math.PI) : (q.s > 0 ? Math.PI / 2 : -Math.PI / 2); }
  // Teile [u0, v0, z0, u1, v1, z1, farbe, dach] aus werftplan.js als Kästen; u zeigt nach vorn
  function teileBauen(liste, ziel) {
    var g = ziel || new T.Group();
    liste.forEach(function (t) {
      var seite = mat(t[6]), m = t[7] ? [seite, seite, seite, seite, mat(t[7]), seite] : seite;
      R.kasten(t[0], t[1], t[2], t[3], t[4], t[5], m, g);
    });
    return g;
  }
  // Einfache Sammlung gleicher Modelle: pro Bild von vorn verteilen, Rest ausblenden
  function sammlung(bauen) {
    var liste = [], nr = 0;
    return {
      nimm: function () { var o = liste[nr] || (liste[nr] = bauen()); nr++; return o; },
      fertig: function () { for (var i = nr; i < liste.length; i++) (liste[i].g || liste[i]).visible = false; nr = 0; }
    };
  }

  /* ---------- Fahrzeuge der Werft ------------------------------------------ */
  var modelle = {}, rundumMat;
  // Ein Fahrzeug in Varianten (z. B. beladen/leer); nur die gewählte ist sichtbar
  function modell(name, variante, bauen) {
    var e = modelle[name] || (modelle[name] = {});
    if (!e[variante]) { e[variante] = R.buendeln(bauen()); gruppe.add(e[variante]); }
    Object.keys(e).forEach(function (k) { e[k].visible = k === variante; });
    return e[variante];
  }
  function verstecken(name) { var e = modelle[name]; if (e) Object.keys(e).forEach(function (k) { e[k].visible = false; }); }
  // Orange Rundumleuchte, blinkt während der Fahrt
  function rundum(g, z) {
    var l = R.kasten(-2, -1, z, 0, 1, z + 1.4, rundumMat, g);
    l.castShadow = false;
    g.userData.rundum = R.lebt(l);
    return g;
  }

  // Uhr je Fahrzeug: läuft, solange es Arbeit gibt. Ohne Arbeit fährt es die Runde zu Ende und bleibt daheim.
  var fahrten = {};
  function fahrt(name, weg, v, pausen, aktiv) {
    var zyklus = 2 * M.wegLaenge(weg) / v + pausen[0] + pausen[1];
    var f = fahrten[name] || (fahrten[name] = { t: 0 });
    var vorher = f.t % zyklus;
    if (aktiv || vorher > 0) {
      f.t += dA;
      if (!aktiv && f.t % zyklus < vorher) f.t = 0;
    }
    if (!aktiv && f.t === 0) return M.wegPunkt(weg, 0);
    return M.pendel(weg, f.t, v, pausen);
  }
  // Lastwagen kommen von weit her (im Werftplan endet die Straße am Horizont)
  function vonWeiter(weg) { var w = weg.slice(); w[0] = [Math.min(w[0][0], -1300), w[0][1]]; return w; }

  var torOffen = false, schranke = null, torWinkel = 0, blockwagen = [];   // blockwagen: Lage je Halle, für das Rolltor
  function fahrzeuge(s) {
    var W = M.WEGE;
    var stahlArbeit = s.projekte.some(function (p) { return (p.phase === 'paneele' || p.phase === 'sektionen') && !p.gestoppt; });
    var ausr = s.projekte.filter(function (p) { return (p.phase === 'ausruestung' || p.phase === 'nachbesserung') && !p.gestoppt; });
    torOffen = false;
    function zeigen(name, weg, v, pausen, aktiv, teile, rundumZ, z, abladen) {
      var q = fahrt(name, weg, v, pausen, aktiv), voll = !!q.hin;
      // abladen: Ladung verschwindet mitten in der Pause am Ziel (der Brückenkran übernimmt sie)
      if (abladen && voll && fahrten[name].t % (2 * M.wegLaenge(weg) / v + pausen[0] + pausen[1]) > M.wegLaenge(weg) / v + pausen[1] * 0.5) voll = false;
      var g = modell(name, voll ? 'voll' : 'leer', function () {
        var neu = teileBauen(teile(voll));
        return rundumZ ? rundum(neu, rundumZ) : neu;
      });
      stellen(g, q.x, q.y, z || 0, kurs(q));
      var blinkt = q.faehrt && (zt.echtT * 3) % 1 < 0.5;
      if (g.userData.rundum) {
        g.userData.rundum.visible = blinkt;
        if (blinkt) R.lichtPunkt(q.x, q.y, (z || 0) + rundumZ + 1, 10, 'rgba(255,150,40,0.6)');
      }
      if (hell < 0.55 && q.faehrt) {   // Scheinwerfer
        var c = Math.cos(kurs(q)), sn = Math.sin(kurs(q)), vorn = name === 'stahl' || name === 'pier' ? 32 : 10;
        R.lichtPunkt(q.x + c * vorn, q.y + sn * vorn, (z || 0) + 4, 14, 'rgba(255,240,200,0.7)');
      }
      if ((name === 'stahl' || name === 'pier') && Math.abs(q.x - M.TOR_X) < 70 && q.y > 340) torOffen = true;
      return q;
    }
    zeigen('stahl', vonWeiter(W.stahl), 45, [30, 8], stahlArbeit, function (v) { return M.lkwTeile('#2e5d8c', v ? 'stahl' : null); }, 17);
    zeigen('pier', vonWeiter(W.pier), 50, [40, 10], ausr.length > 0, function (v) { return M.lkwTeile('#c8402e', v ? 'container' : null); });
    zeigen('stapler', W.stapler, 26, [4, 4], stahlArbeit, function (v) { return M.staplerTeile(v ? '#6f777e' : null); }, 17);
    zeigen('pierStapler', W.pierStapler, 26, [5, 5], ausr.some(function (p) { return s.docks.length < 2 || (p.kai || 0) === 0; }),
      function (v) { return M.staplerTeile(v ? '#b98a4f' : null); }, 17, 2);
    [0, 1].forEach(function (i) {
      var p = s.projekte.filter(function (x) { return x.phase === 'dock' && x.dock === i; })[0];
      var arbeit = !!p && !p.gestoppt && I.aktiv(p, 'dock') && I.anteil(p, 'dock') < 0.97;
      if (i >= s.docks.length) { verstecken('block' + i); blockwagen[i] = null; return; }
      blockwagen[i] = zeigen('block' + i, W['block' + i], 40, [4, 6], arbeit, function (v) { return M.blockwagenTeile(v); }, 12, 0, true);
    });
  }

  /* ---------- Leute ------------------------------------------------------- */
  // Figuren kommen aus menschen.js, etwa 8,5 Einheiten groß. Blickrichtung h wie bei stellen().
  var figuren, hunde, raeder, GROSS = 8.3, OVERALL = '#24476b';
  var GEHPHASE = WT.Menschen.schritte(1, GROSS);   // Gehphase je Einheit Weg
  // haltung: siehe HALTUNG in menschen.js. phase: beim Gehen der zurückgelegte Weg, sonst Zeit in Sekunden.
  // nr: feste Nummer der Person, daraus folgen Gesicht, Haare und Kleidung
  function figur(x, y, z, h, jacke, helm, haltung, phase, nr) {
    var p = WT.Menschen.person(nr, jacke === OVERALL ? 'arbeit' : (R.winter() || R.nass() ? 'winter' : 'alltag'), jacke, helm);
    var rad = haltung === 'rad';
    figuren.setze(x, -y, z + (rad ? 0.6 : 0), -h, GROSS, p, haltung, haltung === 'gehen' ? phase * GEHPHASE : (rad ? phase * 0.45 : phase), nr);
    if (rad) {
      var r = raeder.nimm();
      stellen(r, x, y, z, h);
      r.userData.raeder.forEach(function (m) { m.rotation.y = phase / 2.2; });
    }
  }
  // Fahrrad: Räder mit Speichen, Rahmen aus Rohren, Sattel und Lenker
  function radBauen() {
    var g = new T.Group(), schwarz = mat('#23262a'), rahmen = mat('#2e6f9e', { roughness: 0.4 }), silber = mat('#b9bec2', { metalness: 0.6, roughness: 0.35 });
    function rohr(a, b, r, farbe) {
      var p = new T.Vector3(a[0], a[2] || 0, a[1]), q = new T.Vector3(b[0], b[2] || 0, b[1]);
      g.add(new T.Mesh(new T.TubeGeometry(new T.LineCurve3(p, q), 1, r, 7), farbe));
    }
    g.userData.raeder = [-3.4, 3.4].map(function (u) {
      var rad = new T.Group(), reifen = new T.TorusGeometry(2.0, 0.2, 8, 26), speiche = new T.CylinderGeometry(0.04, 0.04, 4, 4);
      reifen.rotateX(Math.PI / 2);
      rad.add(new T.Mesh(reifen, schwarz));
      for (var k = 0; k < 5; k++) { var sp = new T.Mesh(speiche, silber); sp.rotation.set(Math.PI / 2, 0, 0); sp.rotation.order = 'YXZ'; sp.rotation.y = k / 5 * Math.PI; rad.add(sp); }
      rad.position.set(u, 0, 2.2);
      g.add(rad);
      return rad;
    });
    var tret = [-0.5, 2.3], sattel = [-1.5, 4.9], lenk = [2.6, 5.2];
    rohr([-3.4, 2.2], tret, 0.14, rahmen); rohr([-3.4, 2.2], [-1.3, 4.3], 0.12, rahmen); rohr(tret, sattel, 0.17, rahmen);
    rohr([-1.3, 4.3], [2.4, 4.5], 0.17, rahmen); rohr(tret, [2.4, 4.4], 0.17, rahmen); rohr([3.4, 2.2], lenk, 0.15, rahmen);
    rohr([2.6, 5.4, -1.2], [2.6, 5.4, 1.2], 0.13, schwarz);
    var sitz = new T.Mesh(R.KUGEL, schwarz); sitz.scale.set(0.95, 0.5, 0.25); sitz.position.set(-1.5, 0, 5); g.add(sitz);
    g.traverse(function (o) { o.castShadow = true; });
    g.userData.raeder.forEach(R.buendeln);
    gruppe.add(R.buendeln(g));
    return g;
  }
  // Hund: runder Körper, Kopf mit Schnauze und Ohren, vier Beine und Schwanz
  function hundBauen() {
    var g = new T.Group(), fell = mat('#7a5232'), dunkel = mat('#4a3020');
    function rund(x, y, z, rx, ry, rz, m) { var k = new T.Mesh(R.KUGEL, m); k.scale.set(rx, ry, rz); k.position.set(x, y, z); k.castShadow = true; g.add(k); return k; }
    rund(0, 0, 2.6, 2.4, 0.85, 0.95, fell); rund(1.3, 0, 2.8, 1.1, 0.9, 1.1, fell);   // Rumpf und Brust
    rund(2.3, 0, 3.6, 0.6, 0.5, 0.95, fell); rund(2.9, 0, 4.3, 0.85, 0.65, 0.7, fell); rund(3.7, 0, 4.1, 0.6, 0.35, 0.33, fell);
    rund(4.2, 0, 4.2, 0.16, 0.18, 0.15, dunkel);
    [-1, 1].forEach(function (v) { rund(2.7, v * 0.6, 4.3, 0.3, 0.15, 0.6, dunkel); });
    g.userData.beine = [[-1.6, -0.5], [-1.6, 0.5], [1.5, -0.5], [1.5, 0.5]].map(function (b) {
      var bein = new T.Group(); bein.position.set(b[0], b[1], 2.3);
      var k = new T.Mesh(R.KUGEL, fell); k.scale.set(0.32, 0.28, 1.25); k.position.z = -1.1; k.castShadow = true;
      bein.add(k); g.add(bein);
      return bein;
    });
    g.userData.schwanz = R.lebt(rund(-2.6, 0, 3.4, 0.22, 0.22, 1, fell));
    g.userData.schwanz.rotation.y = -0.6;
    gruppe.add(R.buendeln(g));
    return g;
  }
  function hund(x, y, h, weg, geht) {
    var g = hunde.nimm();
    stellen(g, x, y, 0, h);
    g.userData.beine.forEach(function (b, i) { b.rotation.y = geht ? Math.sin(weg * 1.1 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.5 : 0; });
    g.userData.schwanz.rotation.x = Math.sin(zt.echtT * 9) * 0.45;
  }
  function funkenBei(x, y, z) {
    if (zt.funkenTempo <= 0 || Math.random() > 0.04) return;
    var q = R.bild(x, y, z);
    if (E) E.funkenAus(x, y, z, 5, z - 4); else if (q) I.funken(q[0], q[1], 2);
    if (q) I.licht({ x: q[0], y: q[1], r: 14, farbe: 'rgba(150,200,255,0.5)' });
  }

  // Beim Ausdocken: Zuschauer auf dem Deich, mit Besucherzentrum viele
  var JACKEN = ['#b03a2e', '#2e5d8c', '#e0b020', '#4f7f4a', '#f2f2f2', '#6b3e8c', '#d9772b'];
  function zuschauer(s) {
    var t = R.taufeOrt();   // Taufe: Gäste auf dem Pier hinter dem Taufgalgen
    if (t && hell >= 0.3) for (var k = 0; k < 16; k++) {
      figur(t.x - 70 + (k % 8) * 7 + (k < 8 ? 0 : 3), t.y + (k < 8 ? 0 : 6), 2, Math.PI / 2, JACKEN[k % JACKEN.length], null, (k + Math.floor(zt.echtT / 4)) % 5 ? 'stehen' : 'jubeln', zt.echtT, 600 + k);
    }
    if (!I.stapellauf() || hell < 0.3) return;
    var D = M.DEICH, n = WT.Logic.ausbauStufe(s, 'besucher') ? 40 : 10;
    for (var i = 0; i < n; i++) {
      var x = (D.k0 + D.k1) / 2 + (i % 2 ? 3 : -3), y = D.y - 20 - i * 4;
      figur(x, y, D.h, 0, JACKEN[i % JACKEN.length], null, (i + Math.floor(zt.echtT / 3)) % 3 ? 'stehen' : 'jubeln', zt.echtT, 700 + i);
    }
  }

  // Passagiere auf den Sonnendecks der fertigen Schiffe
  function deckLeute(dt) {
    R.deckSchiffe().forEach(function (g) {
      g.updateMatrixWorld();
      WT.Menschen.deckLeben(figuren, g.userData.deck, g.matrixWorld, zt.echtT, Math.min(dt, 0.1), { hell: hell, nass: R.nass(), kalt: R.winter() }, 1000);
    });
  }

  // Leute zu Fuß über das Gelände, tagsüber je nach Belegschaft mehr
  function fussgaenger() {
    var n = Math.min(M.GAENGE.length, Math.ceil(leute / 10));
    if (hell < 0.4) n = Math.min(n, 2);
    for (var i = 0; i < n; i++) {
      var q = M.pendel(M.GAENGE[i], zt.animT * 0.7 + i * 23.7, 11, [6, 5]), g = M.GANG_HELM[i];
      var z = q.x > M.KAI && q.y < M.PIER.y1 ? 2 : 0;
      figur(q.x, q.y, z, kurs(q), g ? OVERALL : '#2f3b4c', g ? I.HELM[g] : null, q.faehrt ? 'gehen' : 'stehen', q.faehrt ? zt.animT * 0.7 * 11 : zt.echtT, 100 + i);
    }
  }
  // Schweißer vor dem Tor der Fertigung
  function fertigungLeute(s) {
    var p = s.projekte.filter(function (x) { return ['paneele', 'sektionen', 'bloecke'].indexOf(x.phase) >= 0 && !x.gestoppt; })[0];
    if (!p) return;
    var F = M.FERTIGUNG, fy = (F.y0 + F.y1) / 2, n = I.figurenZahl(s, 'stahl', 6);
    for (var i = 0; i < n; i++) {
      var y = fy - 15 + i * 6, schweisst = i % 2 === 1;
      figur(F.x1 + 5, y, 0, schweisst ? 0 : Math.PI, OVERALL, I.HELM.stahl, schweisst ? 'schweissen' : 'reden', schweisst ? zt.animT + i : zt.echtT, 200 + i);
      if (schweisst) funkenBei(F.x1 + 8, y, 4);
    }
  }
  // Gerüst an der Bordwand und Schweißer darauf, solange im Dock montiert wird
  var gerueste = {};
  function dockLeute(s, aus) {
    var benutzt = {};
    R.imDock().forEach(function (e) {
      var p = e.p, m = e.m;
      if (p.phase !== 'dock' || p.gestoppt || !I.aktiv(p, 'dock') || (aus && aus.dock === e.i)) return;
      var xa = m.x + 6, xb = m.x + m.L * e.st.sicht - 4, ys = m.y + m.B / 2 + 6;
      if (xb - xa < 20) return;
      var key = e.i + '|' + Math.round(xa) + '|' + Math.round(xb / 10) + '|' + Math.round(m.top);
      benutzt[e.i] = true;
      if (!gerueste[e.i] || gerueste[e.i].key !== key) {
        if (gerueste[e.i]) wegwerfen(gerueste[e.i].g);
        var g = new T.Group(), holz = mat('#b08d5a'), rohr = mat('#a7a9ab');
        for (var x = xa; x <= xb; x += 30) R.walze(x, ys, m.zk, m.zk + m.top + 4, 0.5, rohr, g);
        [0.35, 0.85].forEach(function (q) { R.kasten(xa, ys - 2.5, m.zk + m.top * q - 0.6, xb, ys + 2.5, m.zk + m.top * q, holz, g); });
        gruppe.add(R.buendeln(g));
        gerueste[e.i] = { key: key, g: g };
      }
      gerueste[e.i].g.visible = true;
      var n = I.figurenZahl(s, 'stahl', 8);
      for (var i = 0; i < n; i++) {
        var fx = xa + (xb - xa) * ((i + 0.5) / n), fz = m.zk + m.top * (i % 2 ? 0.85 : 0.35);
        figur(fx, ys, fz, -Math.PI / 2, OVERALL, I.HELM.stahl, 'schweissen', zt.animT * 1.3 + i, 300 + i);
        funkenBei(fx, ys - 3, fz + 5);
      }
      if (n && Math.random() < 0.03) I.klang('klonk', R.hoeren((xa + xb) / 2, ys, m.zk + m.top / 2));
    });
    Object.keys(gerueste).forEach(function (k) { if (!benutzt[k]) gerueste[k].g.visible = false; });
  }
  // Ausrüster an Deck der Schiffe am Pier, einer läuft auf dem Pier
  function pierLeute(s) {
    R.amKai().forEach(function (e) {
      var p = e.p, m = e.m;
      if (!e.liegt || (p.phase !== 'ausruestung' && p.phase !== 'nachbesserung') || p.gestoppt) return;
      var gewerke = ['maschine', 'elektro', 'technik', 'innenausbau'].filter(function (g) { return I.aktiv(p, g); });
      var k = 0, c = Math.cos(e.h), sn = Math.sin(e.h);
      gewerke.forEach(function (g) {
        var n = I.figurenZahl(s, g, 3);
        for (var i = 0; i < n; i++, k++) {
          var gehen = k % 3 === 0, u = m.L * (0.12 + (k * 0.17) % 0.72) + (gehen ? Math.sin(zt.animT * 0.6 + k) * 14 : 0);
          var v = m.B * (k % 2 ? 0.32 : 0.1), pose = gehen ? 'gehen' : (g === 'elektro' || g === 'maschine' ? 'schweissen' : 'stehen');
          var richtung = gehen ? (Math.cos(zt.animT * 0.6 + k) > 0 ? 0 : Math.PI) : (k % 2 ? Math.PI / 2 : -Math.PI / 2);
          var x = m.x + c * u - sn * v, y = m.y + sn * u + c * v;
          figur(x, y, m.zk + m.top, e.h + richtung, OVERALL, I.HELM[g], pose, gehen ? Math.sin(zt.animT * 0.6 + k) * 14 * (richtung ? -1 : 1) : zt.echtT, 400 + k);
          if (pose === 'schweissen') funkenBei(x, y, m.zk + m.top + 4);
        }
      });
      if (gewerke.length && p.kai !== 1) {
        var P = M.PIER, px = P.x0 + 40 + (Math.sin(zt.animT * 0.3) + 1) / 2 * (P.x1 - P.x0 - 80);
        figur(px, P.y0 + 12, 2, Math.cos(zt.animT * 0.3) > 0 ? 0 : Math.PI, OVERALL, I.HELM[gewerke[0]], 'gehen', px * (Math.cos(zt.animT * 0.3) > 0 ? 1 : -1), 450);
      }
    });
  }

  /* ---------- Wohngebiet: Autos, Spaziergänger mit Hund, Radfahrer ---------- */
  var stadtAutos = [];
  // Wege aus dem Werftplan, deren Enden am Horizont liegen, laufen hier bis zum Rand weiter
  function stadtWeg(weg) {
    return weg.map(function (pt, k) { return (k === 0 || k === weg.length - 1) && pt[0] < 0 ? [-2500, pt[1]] : pt; });
  }
  function stadtVerkehr() {
    var wege = M.STADT_WEGE.concat(M.VORSTADT_WEGE);
    wege.forEach(function (v, i) {
      var weg = v.weg3 || (v.weg3 = stadtWeg(v.weg)), L = M.wegLaenge(weg);
      var q = M.wegPunkt(weg, (zt.echtT * v.v + v.versatz) % L);
      var g = stadtAutos[i] || (stadtAutos[i] = teileBauen(M.pkwTeile(M.AUTO[(i * 3 + 1) % M.AUTO.length], false), neueGruppe()));
      stellen(g, q.x, q.y, 0, kurs(q));
      if (hell < 0.55) R.lichtPunkt(q.x + Math.cos(kurs(q)) * 10, q.y + Math.sin(kurs(q)) * 10, 3.5, 12, 'rgba(255,240,200,0.7)');
    });
    [M.STADT, M.VORSTADT].forEach(function (y, k) {
      var g = M.pendel([[20, y - 15], [560, y - 15]], zt.echtT + k * 50, 6, [3, 3]);
      figur(g.x, g.y, 0, kurs(g), k ? '#4f7f4a' : '#8c3b3b', null, g.faehrt ? 'gehen' : 'stehen', g.faehrt ? zt.echtT * 6 : zt.echtT, 500 + k);
      hund(g.x + 8 * g.s, g.y + 2.5, kurs(g), zt.echtT * 6, g.faehrt);
      var r = M.pendel([[-20, y + 15], [600, y + 15]], zt.echtT + 40 + k * 70, 26, [1, 1]);
      figur(r.x, r.y, 0, kurs(r), '#2e6f9e', null, 'rad', zt.echtT * 26, 520 + k);
    });
  }

  /* ---------- Schafe und Möwen --------------------------------------------- */
  var schafe = [];
  function schafBauen() {
    var g = new T.Group(), schwarz = mat('#2b2b2b');
    [[-2.5, -1.2], [-2.5, 0.6], [1.6, -1.2], [1.6, 0.6]].forEach(function (b) { R.kasten(b[0], b[1], 0, b[0] + 0.7, b[1] + 0.6, 1.6, schwarz, g); });
    var wolle = new T.Mesh(R.KUGEL, mat('#ecebe4', { roughness: 1 }));   // runder Wollkörper
    wolle.scale.set(3.3, 1.9, 1.5); wolle.position.z = 2.8;
    wolle.castShadow = wolle.receiveShadow = true;
    g.add(wolle);
    var kopf = R.lebt(R.kasten(3, -0.9, 2.2, 4.6, 0.9, 3.8, schwarz, g));
    gruppe.add(R.buendeln(g));
    return { g: g, kopf: kopf };
  }
  function schafeZeigen() {
    var t = zt.echtT;
    M.SCHAFE.forEach(function (s, i) {
      var e = schafe[i] || (schafe[i] = schafBauen());
      var x = s.x + Math.sin(t * 0.05 + s.p) * 6, y = s.y + Math.cos(t * 0.037 + s.p) * 4;
      stellen(e.g, x, y, M.schafHoehe({ x: x, weide: s.weide }), Math.cos(t * 0.05 + s.p) > 0 ? 0 : Math.PI);
      e.kopf.position.z = Math.sin(t * 0.7 + s.p * 3) > 0 ? 2.2 : 3;   // grasen: Kopf runter
    });
  }
  var moewen = [];
  function moeweBauen() {
    var g = new T.Group(), weiss = mat('#f4f4f0');
    R.kasten(-1.6, -0.6, -0.5, 1.8, 0.6, 0.6, weiss, g);
    var fluegel = [-1, 1].map(function (sd) {
      var f = new T.Group();
      R.kasten(-0.9, 0, -0.1, 0.9, sd * 4.5, 0.1, weiss, f);
      R.kasten(-0.7, sd * 3.6, -0.1, 0.7, sd * 4.6, 0.12, mat('#3a3d40'), f);   // dunkle Spitzen
      g.add(f);
      return f;
    });
    g.traverse(function (o) { o.castShadow = false; });
    gruppe.add(g);
    return { g: g, fluegel: fluegel };
  }
  function moewenZeigen(s, dt) {
    var weg = s.wetter === 'sturm' || hell < 0.3, t = zt.echtT;
    M.MOEWEN.forEach(function (m, i) {
      var e = moewen[i] || (moewen[i] = moeweBauen());
      e.g.visible = !weg;
      if (weg) return;
      var dreh = (0.35 + i * 0.04) * (i % 2 ? 1 : -1), w = t * dreh + i;
      var x = m[0] + Math.cos(w) * m[2], y = m[1] + Math.sin(w) * m[2] * 0.6;
      var h = Math.atan2(Math.cos(w) * m[2] * 0.6 * dreh, -Math.sin(w) * m[2] * dreh);   // entlang der Kreisbahn
      stellen(e.g, x, y, m[3] + Math.sin(t * 0.7 + i) * 6, h);
      var fl = Math.sin(t * 8 + i * 2) * 0.5;
      e.fluegel[0].rotation.x = -fl; e.fluegel[1].rotation.x = fl;
    });
    if (!weg && dt > 0 && Math.random() < dt * 0.05) { var mw = M.MOEWEN[Math.floor(Math.random() * M.MOEWEN.length)], o = R.hoeren(mw[0], mw[1], mw[3]); I.klang('moewe', { nah: Math.max(0.25, o.nah), seite: o.seite }); }
  }

  // Störche staksen von KW 14 bis 30 über die Weiden. Gänse ziehen im Herbst (KW 38 bis 46) und im
  // Vorfrühling (KW 8 bis 12) in Keilformation über die Werft.
  var stoerche = [], gaense = [], zug = null, zugPause = 8;
  function storchBauen() {
    var g = new T.Group(), weiss = mat('#f2f1ec'), schwarz = mat('#1e1e1e'), rot = mat('#d2452c');
    R.kasten(-1.8, -0.9, 3.2, 1.8, 0.9, 5, weiss, g);
    R.kasten(-2, -0.95, 3.4, 0, 0.95, 4.7, schwarz, g);          // schwarze Schwungfedern
    R.kasten(1.3, -0.35, 4.4, 1.9, 0.35, 7, weiss, g);           // Hals
    var kopf = new T.Group();
    kopf.position.set(1.6, 0, 7);
    R.kasten(-0.2, -0.4, -0.3, 0.9, 0.4, 0.5, weiss, kopf);
    R.kasten(0.9, -0.13, -0.2, 2.9, 0.13, 0.15, rot, kopf);     // langer roter Schnabel
    g.add(kopf);
    [-0.45, 0.45].forEach(function (y) { R.kasten(-0.12, y - 0.12, 0, 0.14, y + 0.12, 3.3, rot, g); });
    gruppe.add(g);
    return { g: g, kopf: kopf };
  }
  function gansBauen() {
    var g = new T.Group(), grau = mat('#4a443c'), dunkel = mat('#1c1b1a');
    R.kasten(-1.6, -0.6, -0.5, 1.6, 0.6, 0.6, grau, g);
    R.kasten(1.5, -0.25, -0.2, 3.2, 0.25, 0.3, dunkel, g);       // langer dunkler Hals
    var fluegel = [-1, 1].map(function (sd) {
      var f = new T.Group();
      R.kasten(-0.8, Math.min(0, sd * 4), -0.1, 0.9, Math.max(0, sd * 4), 0.1, grau, f);
      g.add(f);
      return f;
    });
    g.traverse(function (o) { o.castShadow = false; });
    g.scale.setScalar(3.5);   // größer als echt, aus der Ferne sonst kaum zu sehen
    gruppe.add(g);
    return { g: g, fluegel: fluegel };
  }
  function tiereDerSaison(s, dt) {
    var kw = WT.Logic.kalender(s.woche).kw, t = zt.echtT;
    var storchZeit = kw >= 14 && kw <= 30 && hell > 0.25 && s.wetter !== 'schnee';
    M.SCHAFE.filter(function (sf) { return sf.weide; }).slice(0, 4).forEach(function (sf, i) {   // auf der Weide neben der Werft
      var e = stoerche[i] || (stoerche[i] = storchBauen());
      e.g.visible = storchZeit;
      if (!storchZeit) return;
      var w = t * 0.04 + i * 1.7, x = sf.x + 12 + Math.sin(w) * 10, y = sf.y + 8 + Math.cos(w * 0.8) * 10;
      stellen(e.g, x, y, 0, Math.cos(w) > 0 ? 0.4 : Math.PI + 0.4);
      e.kopf.rotation.y = Math.sin(t * 0.9 + i * 2) > 0.6 ? 1.1 : 0;   // pickt im Gras
    });
    var zugZeit = ((kw >= 38 && kw <= 46) || (kw >= 8 && kw <= 12)) && hell > 0.2;
    if (!zug && zugZeit && dt > 0 && (zugPause -= dt) <= 0) {
      var herbst = kw >= 38;
      zug = { d: 0, x0: herbst ? 2600 : -2800, y0: herbst ? -2400 : 2600, x1: herbst ? -2800 : 2600, y1: herbst ? 2600 : -2400, n: 9 + Math.floor(Math.random() * 6) };
      zugPause = 50 + Math.random() * 70;
    }
    var laenge = zug ? Math.hypot(zug.x1 - zug.x0, zug.y1 - zug.y0) : 0;
    gaense.forEach(function (e) { e.g.visible = false; });
    if (!zug) return;
    zug.d += 95 * dt;
    if (zug.d > laenge + 300) { zug = null; return; }
    var rx = (zug.x1 - zug.x0) / laenge, ry = (zug.y1 - zug.y0) / laenge, h = Math.atan2(ry, rx);
    for (var i = 0; i < zug.n; i++) {
      var e = gaense[i] || (gaense[i] = gansBauen());
      var reihe = Math.ceil(i / 2), seite = i % 2 ? 1 : -1, zurueck = reihe * 40, quer = reihe * 32 * seite;
      var x = zug.x0 + rx * (zug.d - zurueck) - ry * quer, y = zug.y0 + ry * (zug.d - zurueck) + rx * quer;
      stellen(e.g, x, y, 190 + Math.sin(t * 0.8 + i) * 3, h);
      var fl = Math.sin(t * 5 + i * 0.7) * 0.5;
      e.fluegel[0].rotation.x = -fl; e.fluegel[1].rotation.x = fl;
    }
  }

  /* ---------- Ems: Schiffsverkehr und Fahrwassertonnen ---------------------- */
  var boote = [], bojen = [], kielGeo = null, kielMat = null;
  // Kielwasser: Keil mit der Spitze am Heck, nach hinten durchsichtig auslaufend
  function kielBauen() {
    kielMat = E.kielMat();
    // Form im Bereich 0..1, damit die Bildkoordinaten passen; Spitze danach auf den Ursprung schieben
    kielGeo = new T.ShapeGeometry(new T.Shape([new T.Vector2(1, 0.5), new T.Vector2(0, 0), new T.Vector2(0, 1)]));
    kielGeo.translate(-1, -0.5, 0);
  }
  var EMS = { von: -5000, bis: 3000 };   // so weit fahren die Boote, dann tauchen sie am anderen Ende wieder auf
  function bootBauen(art) {
    var B = M.BOOTE[art], g = new T.Group();
    teileBauen(B.teile, g);
    if (art === 'segel') {
      R.walze(2, 0, 5, 42, 0.4, mat('#d8d8d8'), g);
      [[[2, 41], [2, 7], [-10, 7]], [[2, 36], [12, 4], [2, 6]]].forEach(function (pts, k) {
        var form = new T.Shape(pts.map(function (p) { return new T.Vector2(p[0], p[1]); }));
        var segel = new T.Mesh(new T.ShapeGeometry(form), R.mat(k ? '#ecebe5' : '#fbfbf7', { side: T.DoubleSide }));
        segel.rotation.x = Math.PI / 2;
        segel.castShadow = true;
        g.add(segel);
      });
    } else {
      R.kasten(-B.L * 0.4, -1, 24, -B.L * 0.4 + 2, 1, 26, R.lampenMat('#fff0c0'), g);   // Topplicht
    }
    // Kielwasser: heller Keil hinter dem Heck
    var kiel = new T.Mesh(kielGeo, kielMat);
    kiel.scale.set(B.L * 1.3, B.L * 0.5, 1);
    kiel.position.set(-B.L / 2, 0, 0.3);
    g.add(kiel);
    gruppe.add(R.buendeln(g));
    return g;
  }
  /* Ems-Verkehr mit Ausweichen: Jedes Boot fährt auf seiner Spur, schaut voraus und prüft, ob eigene Schiffe (mit Schleppern,
     Lotsenboot und dem Stück Weg, das sie gleich fahren, aus R.hindernisse()) oder andere Boote im Weg sind. Ist die Spur
     belegt, sucht es die nächste freie Spur seitlich davon; gibt es keine, bremst es und wartet. Danach zurück auf die eigene Spur.
     Frachter sind echte Schiffsmodelle aus render-3d.js (FORMEN.kuemo/feeder), Segel- und Motorboot einfache Teile. */
  var EMS_SPUR = { links: 1088, rechts: 1362 };
  function bootAnlegen(b, k, nr) {
    var lang = EMS.bis - EMS.von, bt = { b: b, x: b.x, v: Math.abs(b.v), quer: 0, h: b.v > 0 ? Math.PI / 2 : -Math.PI / 2 };
    bt.y = EMS.von + ((((b.y + k * lang / 2 + b.v * zt.echtT - EMS.von) % lang) + lang) % lang);
    if (b.typ) {
      bt.m = M.masse(b.typ, 0, 0, 0);
      bt.g = R.schiffBauen(bt.m, { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, deko: true });
      bt.L = bt.m.L; bt.B = bt.m.B;
      gruppe.add(bt.g);
    } else {
      bt.g = bootBauen(b.art); bt.L = M.BOOTE[b.art].L; bt.B = 9;
    }
    bt.nr = nr;
    return bt;
  }
  function ueberlappt(a, r) { return a.x0 < r.x1 && a.x1 > r.x0 && a.y0 < r.y1 && a.y1 > r.y0; }
  // Wie tief Kapseln (Strecke mit Radius) in ein Rechteck ragen; Punkte alle 20 Einheiten entlang der Strecke
  function kapselTiefe(f, teile) {
    var tief = 0;
    teile.forEach(function (t) {
      var l = Math.hypot(t.bx - t.ax, t.by - t.ay), n = Math.max(1, Math.ceil(l / 20));
      for (var i = 0; i <= n; i++) {
        var px = t.ax + (t.bx - t.ax) * i / n, py = t.ay + (t.by - t.ay) * i / n;
        var d = Math.hypot(Math.max(f.x0 - px, 0, px - f.x1), Math.max(f.y0 - py, 0, py - f.y1));
        if (d < t.r) tief = Math.max(tief, t.r - d + 1);
      }
    });
    return tief;
  }
  function emsVerkehr(s, dt) {
    var lang = EMS.bis - EMS.von, t = zt.echtT, hin = R.hindernisse ? R.hindernisse() : [];
    dt = I.klemm(dt || 0, 0, 0.1);
    M.VERKEHR.forEach(function (b, i) {
      [0, 1].forEach(function (k) { var nr = i * 2 + k; if (!boote[nr]) boote[nr] = bootAnlegen(b, k, nr); });
    });
    var platz = boote.map(function (bt) { return { x0: bt.x - bt.B / 2 - 6, x1: bt.x + bt.B / 2 + 6, y0: bt.y - bt.L / 2 - 6, y1: bt.y + bt.L / 2 + 6 }; });
    boote.forEach(function (bt, nr) {
      var b = bt.b, dir = Math.sign(b.v), blick = bt.L / 2 + 60 + Math.abs(b.v) * 6;
      function feld(x, von, bis) {   // Streifen auf Spur x von „von“ bis „bis“ voraus (negativ = hinter der Mitte)
        var y0 = bt.y + dir * von, y1 = bt.y + dir * bis;
        return { x0: x - bt.B / 2 - 10, x1: x + bt.B / 2 + 10, y0: Math.min(y0, y1), y1: Math.max(y0, y1) };
      }
      function belegt(f, auchBoote) {   // wie stark ein Streifen belegt ist (wie tief Schiffe und Boote hineinragen)
        var summe = 0;
        hin.forEach(function (h) { if (ueberlappt(f, h)) summe += kapselTiefe(f, h.teile); });
        if (auchBoote) platz.forEach(function (p, q) { if (q !== nr && ueberlappt(f, p)) summe += Math.min(f.x1, p.x1) - Math.max(f.x0, p.x0) + 1; });
        return summe;
      }
      // Spur wählen: am liebsten die eigene, sonst die nächste freie; ist keine frei, die am wenigsten belegte
      var lo = EMS_SPUR.links + bt.B / 2, hi = EMS_SPUR.rechts - bt.B / 2, ziel = null, kosten = Infinity;
      if (!belegt(feld(b.x, -bt.L / 2 - 15, blick), true)) ziel = b.x;
      else {
        for (var x = lo; x <= hi + 0.1; x += 12) {
          var k2 = belegt(feld(x, -bt.L / 2 - 15, blick), true) * 1000 + Math.abs(x - bt.x);
          if (k2 < kosten) { kosten = k2; ziel = x; }
        }
      }
      // Bremsen nur, wenn vorn etwas quert, das nicht ohnehin schon über dem Boot liegt (wer überholt wird, fährt weiter und weicht aus)
      var vorn = belegt(feld(bt.x, bt.L / 2, bt.L / 2 + 25 + bt.v * 3), true) > 0, drauf = belegt(feld(bt.x, -bt.L / 2, bt.L / 2), false) > 0;
      var vSoll = drauf ? Math.max(Math.abs(b.v), 15) * 3 : vorn ? 0 : Math.abs(b.v);   // wer schon im Weg ist, macht zügig Platz
      bt.v += (vSoll - bt.v) * Math.min(1, dt * 0.9);
      bt.quer = I.klemm((ziel - bt.x) * 1.2, -50, 50);
      bt.x += bt.quer * dt;
      bt.y += dir * bt.v * dt;
      if (bt.y < EMS.von || bt.y > EMS.bis) { bt.y = bt.y < EMS.von ? bt.y + lang : bt.y - lang; bt.x = b.x; bt.v = Math.abs(b.v); }
      var hSoll = Math.atan2(dir * Math.max(bt.v, 4), bt.quer);
      bt.h += Math.atan2(Math.sin(hSoll - bt.h), Math.cos(hSoll - bt.h)) * Math.min(1, dt * 2);
      var wellen = s.wetter === 'sturm' ? 1.5 : 0.4, bob = Math.sin(t * 1.3 + nr) * wellen, g = bt.g;
      if (bt.m) {   // Schiffsmodell: Heck im Ursprung, Bug nach +x
        var c2 = Math.cos(bt.h), s2 = Math.sin(bt.h), sm = g.userData.schaum, fahrt = I.klemm(bt.v / 25, 0, 1);
        g.position.set(bt.x - c2 * bt.L / 2, -(bt.y - s2 * bt.L / 2), M.kielSchwimmend(bt.m) + R.gezeit() + bob);
        g.rotation.z = -bt.h;
        if (sm) {
          sm.welle.visible = fahrt > 0.1; sm.welle.scale.set(0.4 + fahrt * 0.6, 0.6 + fahrt * 0.6, 1);
          if (sm.kiel) { sm.kiel.visible = sm.welle.visible; sm.kiel.scale.set(sm.L * (0.6 + fahrt * 1.2), sm.B * (1.6 + fahrt), 1); }
        }
        var rr = g.userData.rauch;
        if (rr && E && Math.random() < 0.08) E.rauchAus(bt.x + c2 * (rr[0] - bt.L / 2), bt.y + s2 * (rr[0] - bt.L / 2), g.position.z + rr[1], false, 0.8);
      } else {
        stellen(g, bt.x, bt.y, M.WZ + R.gezeit() + bob, bt.h);
        if (hell < 0.5 && b.art !== 'segel') R.lichtPunkt(bt.x, bt.y, M.WZ + 26, 9, 'rgba(255,230,170,0.7)');
      }
    });
    bojen.forEach(function (e, i) {
      var b = M.BOJEN[i];
      e.g.position.z = M.WZ + R.gezeit() + Math.sin(t * 1.6 + i) * 0.6;
      var an = hell < 0.5 && Math.sin(t * 2.2 + i * 1.3) > 0.6;
      e.licht.emissiveIntensity = an ? 3 : 0;
      if (an) R.lichtPunkt(b.x, b.y, M.WZ + 9, 7, b.gruen ? 'rgba(80,255,120,0.9)' : 'rgba(255,70,50,0.9)');
    });
  }
  // Grüne spitze Tonnen am Werftufer, rote stumpfe am anderen Ufer
  function bojenBauen() {
    var kegel = new T.ConeGeometry(2.2, 4.5, 10); kegel.rotateX(Math.PI / 2);
    M.BOJEN.forEach(function (b) {
      var g = new T.Group(), farbe = b.gruen ? '#2f7d4a' : '#b8352a';
      g.position.set(b.x, -b.y, M.WZ);
      R.walze(0, 0, -1, 4, 1.9, mat(farbe), g);
      if (b.gruen) { var k = new T.Mesh(kegel, mat(farbe)); k.position.z = 6.2; g.add(k); }
      var licht = new T.MeshStandardMaterial({ color: '#333333', emissive: b.gruen ? '#50ff78' : '#ff4632', emissiveIntensity: 0 });
      R.kasten(-0.6, -0.6, b.gruen ? 8.4 : 4, 0.6, 0.6, b.gruen ? 9.4 : 5, licht, g);
      gruppe.add(g);
      bojen.push({ g: g, licht: licht });
    });
  }

  /* ---------- Fehnkanal: Brigg, Kähne, Boot, Schleusentore, Klappbrücke ----- */
  var kanal = { boot: null, tore: [], bruecke: null, klappe: 0 };
  function kanalBauen() {
    var Kn = M.KANAL, ym = (Kn.y0 + Kn.y1) / 2, wz = 0.35;
    // Verankerter Nachbau einer Brigg mit zwei Masten und aufgetuchten Segeln
    var brigg = new T.Group();
    brigg.position.set(390, -ym, wz);
    brigg.rotation.z = Math.PI;
    teileBauen([[-32, -5, 0, 28, 5, 7, '#2a2522', '#8a6a48'], [-32, -4.5, 7, -22, 4.5, 11, '#5a3a26', '#6b4a32'],
      [28, -1, 5.5, 42, 1, 6.5, '#5a3a26'], [-32, -5.1, 4.2, 28, 5.1, 4.8, '#e9e5da']], brigg);
    [[12, 48], [-12, 44]].forEach(function (m) {
      R.walze(m[0], 0, 7, m[1], 0.6, mat('#3b2a1c'), brigg);
      [0.45, 0.66, 0.85].forEach(function (h, i) {
        var zr = 7 + (m[1] - 7) * h, br = 8 - i * 2;
        R.kasten(m[0] - 0.8, -br, zr - 0.8, m[0] + 0.8, br, zr + 0.8, mat('#efe7d2'), brigg);
      });
    });
    gruppe.add(R.buendeln(brigg));
    [[205, '#3d3a33'], [255, '#2d4a5e']].forEach(function (k) {   // Kähne am Ufer
      var g = new T.Group();
      g.position.set(k[0], -(Kn.y1 - 5), wz);
      teileBauen([[-14, -3.5, 0, 14, 3.5, 4.5, k[1], '#6b5a3a'], [-14, -3, 4.5, -8, 3, 7, '#e9e5da', '#7b3b30']], g);
      gruppe.add(g);
    });
    kanal.boot = teileBauen(M.BOOTE.motorboot.teile, neueGruppe());
    // Stemmtore der Schleuse: zu = quer über den Kanal, offen = zwei Flügel an der Mauer
    var holz = mat('#4a3b2c');
    Kn.tore.forEach(function (x) {
      var zu = R.lebt(R.kasten(x - 1, Kn.y0, wz - 1, x + 1, Kn.y1, wz + 2, holz, gruppe));
      var offen = new T.Group();
      R.kasten(x - 9, Kn.y0, wz - 1, x, Kn.y0 + 1.5, wz + 2, holz, offen);
      R.kasten(x - 9, Kn.y1 - 1.5, wz - 1, x, Kn.y1, wz + 2, holz, offen);
      gruppe.add(offen);
      R.kasten(x - 3, Kn.y0 - 9, 0, x + 3, Kn.y0 - 3, 6, mat('#e6e1d6'), gruppe);   // Steuerhäuschen
      kanal.tore.push({ x: x, zu: zu, offen: offen });
    });
    // Klappbrücke mit weißem Portal; das Deck dreht sich um die Achse am Südufer
    var x0 = M.PIERWEG - 9, x1 = M.PIERWEG + 9, ya = Kn.y1 + 2, L = Kn.y1 - Kn.y0 + 4, weiss = mat('#f2f0ea');
    R.kasten(x0, Kn.y1, 0, x1, ya + 1, 0.8, mat('#8e8f90'), gruppe);
    var deck = new T.Group();
    deck.position.set(M.PIERWEG, -ya, 0.8);
    R.kasten(-9, -L, -0.8, 9, 0, 0, mat('#7a6a52'), deck);
    gruppe.add(deck);
    [x0 - 1.5, x1 + 1.5].forEach(function (x) { R.kasten(x - 0.8, ya + 1, 0, x + 0.8, ya + 2.6, 16, weiss, gruppe); });
    R.kasten(x0 - 2.3, ya + 1, 15, x1 + 2.3, ya + 2.6, 16.2, weiss, gruppe);
    kanal.bruecke = deck;
  }
  function kanalVerkehr(dt) {
    var Kn = M.KANAL, ym = (Kn.y0 + Kn.y1) / 2;
    var b = M.pendel([[Kn.x0 + 220, ym + 3], [720, ym + 3]], zt.echtT + 30, 12, [30, 10]);
    var z = b.x < Kn.tore[1] ? 0.35 : 0.35 + (M.WZ - 0.35) * I.klemm((b.x - Kn.tore[1]) / (M.KAI - Kn.tore[1]), 0, 1);
    stellen(kanal.boot, b.x, b.y, z, kurs(b));
    if (hell < 0.5) R.lichtPunkt(b.x, b.y, z + 6, 7, 'rgba(255,230,170,0.7)');
    kanal.tore.forEach(function (t) {
      var offen = Math.abs(b.x - t.x) < 26;
      t.zu.visible = !offen; t.offen.visible = offen;
    });
    var zuVorher = kanal.klappe === 0;
    kanal.klappe = I.klemm(kanal.klappe + (Math.abs(b.x - M.PIERWEG) < 70 ? dt : -dt) * 0.6, 0, 1);
    if (zuVorher && kanal.klappe > 0) I.klang('bruecke', R.hoeren(M.PIERWEG, Kn.y1, 10));   // Warnglocke, wenn die Brücke hochgeht
    kanal.bruecke.rotation.x = kanal.klappe * 1.25;
    if (kanal.klappe > 0.05 && Math.sin(zt.echtT * 6) > 0) R.lichtPunkt(M.PIERWEG + 12, Kn.y1 + 4, 3, 5, 'rgba(255,60,40,0.9)');
    if (dt > 0 && Math.random() < dt * 0.03) { var sch = M.SCHAFE[Math.floor(Math.random() * M.SCHAFE.length)]; I.klang('schaf', R.hoeren(sch.x, sch.y, 5)); }
  }

  /* ---------- Klang: was man wo hört (abgespielt in js/klangwelt.js) ------- */
  var WIND = { sonnig: 0.12, wolkig: 0.22, regen: 0.4, nebel: 0.1, schnee: 0.45, sturm: 1 }, kircheTag = null;
  function klangwelt(s, z) {
    if (!WT.Klangwelt) return;
    var liste = {}, K = R.kamera().position, hoch = I.klemm(K.z / 900, 0, 1), arbeitet = zt.funkenTempo > 0;
    // Mehrere Quellen derselben Art: die lauteste zählt
    function quelle(name, x, y, zz, staerke) {
      var o = R.hoeren(x, y, zz), l = o.nah * staerke;
      if (!liste[name] || l > liste[name].laut) liste[name] = { laut: l, nah: o.nah, seite: o.seite };
    }
    function ueberall(name, l, nah) { if (l > 0.004) liste[name] = { laut: l, nah: nah == null ? 0.5 : nah, seite: 0 }; }
    // Wetter: in der Höhe mehr Wind, am Boden mehr Regen
    ueberall('wind', (WIND[s.wetter] || 0.15) * (0.45 + 0.55 * hoch));
    if (s.wetter === 'regen' || s.wetter === 'sturm') ueberall('regen', (s.wetter === 'sturm' ? 0.55 : 0.4) * (1 - 0.5 * hoch), 0.7);
    quelle('wasser', I.klemm(K.x, M.KAI, M.UFER), I.klemm(-K.y, -900, 900), 0, 0.55);   // nächste Stelle am Wasser
    if (!liste.wasser || liste.wasser.laut < 0.1) ueberall('wasser', 0.1, 0.3);
    if (arbeitet) {
      if (s.projekte.some(function (p) { return ['paneele', 'sektionen', 'bloecke'].indexOf(p.phase) >= 0 && I.aktiv(p, p.phase); })) {
        quelle('werkhalle', M.FERTIGUNG.x1, (M.FERTIGUNG.y0 + M.FERTIGUNG.y1) / 2, 20, 0.9);
      }
      R.imDock().forEach(function (e) {
        if (e.p.phase !== 'dock' || !I.aktiv(e.p, 'dock')) return;
        var x = e.m.x + e.m.L * (e.st.sicht || 0) * 0.8, y = e.m.y;
        quelle('schweissen', x, y, 10, 1); quelle('werkhalle', x, y, 30, 0.7);
      });
      R.amKai().forEach(function (e) { if (e.p.phase === 'ausruestung') quelle('werkhalle', e.m.x + e.m.L * 0.4, e.m.y, 30, 0.45); });
    }
    // Sonnendeck: tagsüber bei schönem Wetter voll, abends nur noch die Bar mit Musik
    if (!R.nass() && !R.winter()) R.deckSchiffe().forEach(function (g) {
      var plan = g.userData.deck, p = new T.Vector3((plan.pool ? (plan.pool[0] + plan.pool[1]) / 2 : plan.bar ? plan.bar.x : 0), 0, plan.pool ? plan.pool[3] : 40).applyMatrix4(g.matrixWorld);
      quelle('stimmen', p.x, -p.y, p.z, hell > 0.45 ? 1 : 0.5);
      if (plan.bar || plan.pool) quelle('deckmusik', p.x, -p.y, p.z, 0.75);
    });
    if (WT.Kran && WT.Kran.offen()) liste.kranmotor = { laut: Math.min(1, WT.Kran.motor() * 1.2), nah: 0.8, seite: 0 };
    R.amKai().forEach(function (e) { if (!e.liegt && e.p.phase === 'probefahrt') quelle('motor', e.m.x + e.m.L * 0.2, e.m.y, 10, 1); });
    boote.forEach(function (b) { if (b.g && b.g.visible) quelle('motor', b.g.position.x, -b.g.position.y, 5, b.b.art === 'segel' ? 0 : 0.7); });
    // Vögel am Tag von KW 10 bis 32 (morgens am lautesten), Grillen in Sommernächten, dazu die Kirche, wenn der Ort sie hat
    var kw = WT.Logic.kalender(s.woche).kw, ruhig = s.wetter === 'sonnig' || s.wetter === 'wolkig';
    if (ruhig && kw >= 10 && kw <= 32 && hell > 0.35) ueberall('voegel', (z.phase < 0.42 ? 0.35 : 0.15) * (1 - 0.7 * hoch), 0.6);
    if (ruhig && kw >= 24 && kw <= 36 && hell < 0.3) ueberall('grillen', 0.3 * (1 - 0.7 * hoch), 0.6);
    var glocke = z.phase >= 0.5 && z.phase < 0.52;
    if (glocke && !kircheTag && s.ort >= 4) { var ki = M.ORT_BAUTEN.filter(function (b) { return b.art === 'kirche'; })[0]; if (ki) { var ok = R.hoeren(ki.r[0], ki.r[1], 60); I.klang('kirche', { nah: Math.max(0.2, ok.nah), seite: ok.seite }); } }
    kircheTag = glocke;
    WT.Klangwelt.melden(liste);
  }

  /* ---------- Wolken ------------------------------------------------------ */
  // Jede Wolke besteht aus mehreren weichen Bildern, die immer zur Kamera zeigen (Billboards). Das Bild ist
  // ein gemalter Haufen aus vielen runden Ballen. Der Shader hellt oben auf, macht unten grau und lässt die
  // Ränder leuchten, wenn die Sonne dahinter steht (Silberrand). In der Ferne verschwinden sie im Dunst.
  var wolken = [], wolkenMat, wolkenTeile = null, WOLKE_TEILE = 7;
  function wolkenBild() {
    var c = document.createElement('canvas'), n = 256;
    c.width = c.height = n;
    var g = c.getContext('2d');
    for (var k = 0; k < 70; k++) {   // Ballen: unten breit und flach, oben runde Türme
      var w = R.zufall(k * 7.1) * Math.PI, rx = Math.cos(w) * 0.34, ry = Math.sin(w) * 0.2;
      var x = (0.5 + rx * (R.zufall(k * 3.3) * 2 - 1)) * n, y = (0.6 - ry * R.zufall(k * 5.7)) * n, r = (0.07 + R.zufall(k * 1.9) * 0.11) * n;
      var v = g.createRadialGradient(x, y, 0, x, y, r);
      v.addColorStop(0, 'rgba(255,255,255,0.55)'); v.addColorStop(0.6, 'rgba(255,255,255,0.25)'); v.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = v;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    var t = new T.CanvasTexture(c);
    return t;
  }
  function wolkenBauen() {
    wolkenMat = new T.ShaderMaterial({
      uniforms: { bild: { value: wolkenBild() }, sonne: { value: new T.Vector3(0, 0, 1) }, licht: { value: new T.Color(1, 1, 1) },
        schatten: { value: new T.Color(0.6, 0.65, 0.72) }, dunst: { value: new T.Color(1, 1, 1) }, fern: { value: 15000 }, deck: { value: 0.95 } },
      vertexShader: [
        '#include <common>', '#include <logdepthbuf_pars_vertex>',
        'varying vec2 vUv; varying vec3 vBlick; varying float vAb;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mitte = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
        '  float gross = length(instanceMatrix[0].xyz);',
        '  vec4 mv = mitte + vec4(position.xy * gross * vec2(1.0, 0.62), 0.0, 0.0);',   // flach: breiter als hoch
        '  vBlick = normalize((inverse(viewMatrix) * vec4(normalize(mv.xyz), 0.0)).xyz);',
        '  vAb = -mitte.z;',
        '  gl_Position = projectionMatrix * mv;',
        '  #include <logdepthbuf_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        '#include <common>', '#include <logdepthbuf_pars_fragment>',
        'uniform sampler2D bild; uniform vec3 sonne; uniform vec3 licht; uniform vec3 schatten; uniform vec3 dunst;',
        'uniform float fern; uniform float deck;',
        'varying vec2 vUv; varying vec3 vBlick; varying float vAb;',
        'void main() {',
        '  #include <logdepthbuf_fragment>',
        '  float d = texture2D(bild, vUv).a;',
        '  if (d < 0.01) discard;',
        '  float oben = smoothstep(0.15, 0.85, vUv.y);',
        '  vec3 c = mix(schatten, licht, clamp(oben * 0.8 + (1.0 - d) * 0.45, 0.0, 1.0));',   // dünne Stellen lassen Licht durch
        '  float gegen = pow(max(dot(vBlick, sonne), 0.0), 6.0);',
        '  c += licht * gegen * (1.0 - d) * 1.4;',                    // Silberrand bei Gegenlicht
        '  c = mix(c, dunst, smoothstep(fern * 0.15, fern * 0.75, vAb));',
        '  gl_FragColor = vec4(c, min(1.0, d * 1.6) * deck);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, fog: false
    });
    wolkenTeile = new T.InstancedMesh(new T.PlaneGeometry(1, 1), wolkenMat, 22 * WOLKE_TEILE);
    wolkenTeile.frustumCulled = false;
    wolkenTeile.renderOrder = -1;
    gruppe.add(wolkenTeile);
    for (var i = 0; i < 22; i++) {
      var teile = [];
      for (var k = 0; k < WOLKE_TEILE; k++) {
        teile.push({ x: (k - WOLKE_TEILE / 2) * 95 + R.zufall(i + k * 7) * 70, y: R.zufall(i * 5 + k) * 140 - 70, z: R.zufall(k + i) * 70 - 20,
          r: 260 + R.zufall(i * 11 + k) * 260 });
      }
      // Ring um die Werft, damit die Kamera nicht durch Wolken schaut
      var w = R.zufall(i * 17) * Math.PI * 2, ab = 2800 + R.zufall(i * 23) * 5500;
      wolken.push({ teile: teile, x: 440 + Math.cos(w) * ab, y: 90 + Math.sin(w) * ab, z: 500 + R.zufall(i * 29) * 300 });
    }
    // Wolken über der Werft selbst: unsichtbar, werfen aber Schatten, die über Gelände und Dächer ziehen
    var nurSchatten = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (var j = 0; j < 8; j++) {
      var sg = new T.Group(), m = 6 + Math.floor(R.zufall(j * 13 + 5) * 4);
      for (var q = 0; q < m; q++) {   // viele kleine Ballen, damit der Schatten zerfasert aussieht
        var kb = new T.Mesh(R.KUGEL, nurSchatten), rr = 30 + R.zufall(j * 7 + q) * 45, wq = R.zufall(j * 11 + q * 3) * Math.PI * 2;
        var weit = R.zufall(j * 5 + q * 9) * 110;
        kb.scale.set(rr * 1.4, rr, rr * 0.4);
        kb.position.set(Math.cos(wq) * weit * 1.4, Math.sin(wq) * weit * 0.8, R.zufall(q + j * 17) * 30);
        kb.castShadow = true;
        sg.add(kb);
      }
      schattenWolken.push({ g: sg, x: SCHATTEN.x0 + R.zufall(j * 31) * (SCHATTEN.x1 - SCHATTEN.x0), y: SCHATTEN.y0 + R.zufall(j * 37) * (SCHATTEN.y1 - SCHATTEN.y0) });
      gruppe.add(R.buendeln(sg));
    }
  }
  var schattenWolken = [], SCHATTEN = { x0: -900, x1: 1700, y0: -1100, y1: 1200 };
  var wolkenM = new T.Matrix4();
  function wolkenZeigen(s, wetter, dt) {
    var anzahl = Math.round(5 + wetter.wolken * 17), wind = s.wetter === 'sturm' ? 40 : 8, hm = R.himmel(), u = wolkenMat.uniforms;
    var abend = WT.Render.daemmerung(WT.Render.tageszeit());   // Wolken färben sich abends rosa-orange
    var grau = wetter.wolken * 0.8, nacht = 1 - hell;
    u.licht.value.set(I.mischenHex(I.mischenHex('#ffffff', '#ffb08a', abend), '#9aa3ab', grau)).multiplyScalar(0.25 + 0.75 * hell);
    u.schatten.value.set(I.mischenHex(I.mischenHex('#8c97a6', '#8a6f86', abend), '#5f6870', grau)).multiplyScalar(0.2 + 0.8 * hell);
    u.sonne.value.copy(hm.sonne); u.dunst.value.copy(hm.dunst); u.fern.value = hm.fern;
    u.deck.value = 0.95 - nacht * 0.3;
    var n = 0;
    wolken.forEach(function (w, i) {
      w.x += wind * dt; w.y += wind * 0.3 * dt;
      if (w.x > 8400) w.x -= 15000;   // weiterziehen und von der anderen Seite wiederkommen
      if (w.y > 7000) w.y -= 13000;
      w.teile.forEach(function (t) {
        var r = i < anzahl ? t.r * (1 + wetter.wolken * 0.5) : 0;   // bei Grau größer und dichter
        wolkenM.makeScale(r, r, r).setPosition(w.x + t.x, -(w.y + t.y), w.z + t.z);
        wolkenTeile.setMatrixAt(n++, wolkenM);
      });
    });
    wolkenTeile.instanceMatrix.needsUpdate = true;
    // Schattenwolken: bei klarem Himmel und Dauergrau keine, sonst je nach Bewölkung
    var schatten = wetter.wolken < 0.9 ? Math.round(1 + wetter.wolken * 7) : 0;
    schattenWolken.forEach(function (w, i) {
      w.g.visible = i < schatten;
      w.x += wind * 1.5 * dt; w.y += wind * 0.5 * dt;
      if (w.x > SCHATTEN.x1) w.x -= SCHATTEN.x1 - SCHATTEN.x0;
      if (w.y > SCHATTEN.y1) w.y -= SCHATTEN.y1 - SCHATTEN.y0;
      w.g.position.set(w.x, -w.y, 420);
    });
  }

  /* ---------- Geparkte Autos: so viele, wie Leute auf der Werft arbeiten ---- */
  var parkplaetze = [];
  // Reihen mit abwechselnd vorwärts/rückwärts eingeparkten Autos. Ein InstancedMesh je
  // Parkplatz, die Autos sind nach Zufallsrang sortiert, so dass „count“ die freien Plätze gleichmäßig verteilt.
  function parkplatzBauen(x0, y0, spalten, reihen, abstand, seed, teiler, min, max) {
    var plaetze = [];
    for (var r = 0; r < reihen; r++) {
      for (var c = 0; c < spalten; c++) plaetze.push({ x: x0 + c * 15 + 7.5, y: y0 + r * abstand + 9, h: r % 2 ? -Math.PI / 2 : Math.PI / 2, rang: R.zufall(r * spalten + c + seed * 100) });
    }
    plaetze.sort(function (a, b) { return a.rang - b.rang; });
    // Je Autoteil ein InstancedMesh mit passend gerundeter Form (gleiche Teile, nur Lage und Farbe je Auto)
    var teile = M.pkwTeile('#ffffff', true), lackMat = new T.MeshStandardMaterial({ roughness: 0.45, metalness: 0.2 });
    var meshes = teile.map(function (t) {
      var m = new T.InstancedMesh(R.rundForm(t[3] - t[0], t[4] - t[1], t[5] - t[2]), lackMat, plaetze.length);
      m.castShadow = m.receiveShadow = true;
      gruppe.add(m);
      return m;
    });
    var o = new T.Object3D(), farbe = new T.Color();
    plaetze.forEach(function (p, i) {
      var lack = M.AUTO[Math.floor(R.zufall(i * 7 + seed) * M.AUTO.length)], c = Math.cos(p.h), sn = Math.sin(p.h);
      teile.forEach(function (t, k) {
        var u = (t[0] + t[3]) / 2, v = (t[1] + t[4]) / 2;
        o.position.set(p.x + c * u - sn * v, -(p.y + sn * u + c * v), (t[2] + t[5]) / 2);
        o.rotation.z = -p.h;
        o.scale.set(t[3] - t[0], t[4] - t[1], t[5] - t[2]);
        o.updateMatrix();
        meshes[k].setMatrixAt(i, o.matrix);
        meshes[k].setColorAt(i, farbe.set(t[6] === '#ffffff' ? lack : t[6]));
      });
    });
    parkplaetze.push({ meshes: meshes, teiler: teiler, min: min, max: max });
  }
  // Schichtwechsel: tagsüber ist die ganze Belegschaft da, nachts nur die Nachtschicht (ein Viertel).
  // Morgens fahren Autos über die Hauptstraße auf den Parkplatz und die Leute gehen zum Sozialgebäude,
  // abends umgekehrt. Zeiten als Tagesphase (0.25 = Sonnenaufgang, 0.75 = Sonnenuntergang).
  var SCHICHT = { kommen: [0.22, 0.31], gehen: [0.84, 0.93], nacht: 0.25 };
  var SCHICHT_FAHRT = [[-1000, 365], [-340, 365], [-340, 420]];
  var schichtAutos = [];
  function schichtAnteil() {
    var ph = WT.Render.tageszeit().phase, an = I.weich((ph - SCHICHT.kommen[0]) / 0.07), ab = I.weich((ph - SCHICHT.gehen[0]) / 0.07);
    return SCHICHT.nacht + (1 - SCHICHT.nacht) * an * (1 - ab);
  }
  function schichtwechsel() {
    var ph = WT.Render.tageszeit().phase, benutzt = 0;
    ['kommen', 'gehen'].forEach(function (art) {
      var z = SCHICHT[art], f = (ph - z[0]) / (z[1] - z[0]);
      if (f < 0 || f > 1 || leute < 5) return;
      var n = Math.min(8, Math.ceil(leute / 25)), L = M.wegLaenge(SCHICHT_FAHRT), G = M.wegLaenge(gang());
      for (var i = 0; i < n; i++) {
        var t = f * 1.5 - i * 0.06;
        if (t > 0 && t < 1) {   // Auto: morgens zum Parkplatz, abends weg
          var weg = art === 'kommen' ? SCHICHT_FAHRT : SCHICHT_FAHRT.slice().reverse();
          var q = M.wegPunkt(weg, t * L);
          var g = schichtAutos[benutzt] || (schichtAutos[benutzt] = teileBauen(M.pkwTeile(M.AUTO[(benutzt * 5 + 2) % M.AUTO.length], false), neueGruppe()));
          g.visible = true; benutzt++;
          stellen(g, q.x, q.y, 0, kurs(q));
          if (hell < 0.55) R.lichtPunkt(q.x + Math.cos(kurs(q)) * 10, q.y + Math.sin(kurs(q)) * 10, 3.5, 12, 'rgba(255,240,200,0.7)');
        }
        for (var k = 0; k < 2; k++) {   // je Auto zwei Leute zu Fuß
          var u = (art === 'kommen' ? f * 1.5 - 0.35 : f * 1.5) - i * 0.06 - k * 0.025;
          if (u <= 0 || u >= 1) continue;
          var gw = art === 'kommen' ? gang() : gang().slice().reverse(), r = M.wegPunkt(gw, u * G);
          figur(r.x + k * 3, r.y, 0, kurs(r), JACKEN[(i * 2 + k) % JACKEN.length], null, 'gehen', u * G, 800 + i * 2 + k);
        }
      }
    });
    for (var j = benutzt; j < schichtAutos.length; j++) schichtAutos[j].visible = false;
  }
  // Fußweg vom Parkplatz zum Sozialgebäude (hinter dem Werkstor über die Gasse)
  function gang() { return [[-330, 420], [-330, 380], [-262, 380], [-262, 344], [M.GASSE - 12, 344], [M.GASSE - 12, 296], [122, 296]]; }
  function parkenZeigen() {
    var anteil = schichtAnteil();
    parkplaetze.forEach(function (p) {
      var autos = Math.round(I.klemm(leute * anteil / p.teiler, p.min * anteil, p.max));
      p.meshes.forEach(function (m) { m.count = autos; });
    });
  }

  /* ---------- Pförtner, Zaun, Laternen, Details am Sozialgebäude ------------ */
  function geraeteBauen() {
    var Tx = M.TOR_X, G = M.GELAENDE;
    // Pförtnerhaus mit Schranke
    R.gebaeude([Tx + 6, 318, Tx + 32, 340], 0, 12, '#e4e6e3', '#5d6873', 3, 2, 1, gruppe);
    R.kasten(Tx + 4, 316, 12, Tx + 34, 342, 13.5, mat('#5d6873'), gruppe);
    R.kasten(Tx + 0.5, 341, 0, Tx + 3.5, 344, 6, mat('#d23b2a'), gruppe);
    schranke = new T.Group();
    schranke.position.set(Tx + 2, -344, 5);
    for (var k = 0; k < 4; k++) R.kasten(-0.5, k * 6.5, -0.5, 0.5, (k + 1) * 6.5, 0.5, mat(k % 2 ? '#f4f4f4' : '#d23b2a'), schranke);
    gruppe.add(schranke);
    // Zaun: Pfosten als ein gemeinsames Modell (spart Rechenzeit), zwei Drähte
    var stuecke = [[Tx, G.ecke, Tx, 343], [Tx, G.ecke, G.knick, G.ecke], [G.knick, G.y0, G.knick, G.ecke],
      [Tx, 377, Tx, G.y1], [Tx, G.y1, M.KAI, G.y1]];
    var pfosten = [];
    stuecke.forEach(function (st) {
      var n = Math.max(1, Math.round((Math.abs(st[2] - st[0]) + Math.abs(st[3] - st[1])) / 22));
      for (var i = 0; i <= n; i++) pfosten.push([st[0] + (st[2] - st[0]) * i / n, st[1] + (st[3] - st[1]) * i / n]);
      [4, 9.5].forEach(function (z) {
        R.kasten(Math.min(st[0], st[2]) - 0.15, Math.min(st[1], st[3]) - 0.15, z - 0.15, Math.max(st[0], st[2]) + 0.15, Math.max(st[1], st[3]) + 0.15, z + 0.15, mat('#7a8187'), gruppe).castShadow = false;
      });
    });
    var zaun = new T.InstancedMesh(R.rundForm(0.8, 0.8, 10), mat('#6d747b'), pfosten.length), m4 = new T.Matrix4();
    pfosten.forEach(function (p, i) { m4.makeScale(0.8, 0.8, 10).setPosition(p[0], -p[1], 5); zaun.setMatrixAt(i, m4); });
    zaun.castShadow = true;
    gruppe.add(zaun);
    // Laternen am Werftweg
    var lampe = R.lampenMat();
    M.LATERNEN.forEach(function (l) {
      R.walze(l[0], l[1], 0, 30, 0.6, mat('#4a5058'), gruppe);
      R.kasten(l[0], l[1] - 0.4, 29.4, l[0] + 4.5, l[1] + 0.4, 30.2, mat('#4a5058'), gruppe);
      R.kasten(l[0] + 3, l[1] - 1.2, 28.4, l[0] + 6, l[1] + 1.2, 29.6, lampe, gruppe);
      R.lampen().push([l[0] + 4.5, l[1], 29]);
    });
    // Sozialgebäude: Streifen in den Helmfarben, Vordach, Bank, Solarmodule
    var S = M.SOZIAL, ym = (S.y0 + S.y1) / 2;
    ['stahl', 'maschine', 'elektro', 'technik'].forEach(function (g, k) {
      var x = S.x0 + 13 + k * 30;
      R.kasten(x, S.y1, 11, x + 3.5, S.y1 + 0.4, S.h - 1, mat(I.HELM[g]), gruppe);
    });
    R.kasten(S.x1, ym - 10, 8.5, S.x1 + 9, ym + 10, 9.5, mat('#cfd3d6'), gruppe);
    R.kasten(S.x1 + 3, S.y1 - 14, 0, S.x1 + 6, S.y1 - 2, 2.5, mat('#7a5a3a'), gruppe);
    for (var r = 0; r < 3; r++) {
      var y = S.y0 + 10 + r * 24;
      R.kasten(S.x0 + 10, y, S.h, S.x1 - 10, y + 14, S.h + 1.2, R.mat('#22354d', { roughness: 0.3, metalness: 0.4 }), gruppe);
    }
  }

  /* ---------- Ausbauten: was an Gebäuden dazukommt, Baustellen, Dockhalle 2 im Bau -------- */
  // Dockhallen-Kräne und der Schwerlastkran am Pier entstehen in render-3d.js (hallenBauen).
  var ausbauGruppe = null, ausbauStand = '', turmkran = null, ausbauZonen = [];
  // Die letzten acht Schiffe der Chronik als Modelle. Jedes wird nur einmal gebaut und rückt danach auf, höchstens eins je Bild.
  var teich = [];   // [{ c: Eintrag der Chronik, g: Modell }]
  function modellteich(s) {
    var CH = M.CHRONIK, liste = (s.chronik || []).slice(-8);
    teich = teich.filter(function (t) {
      var bleibt = liste.indexOf(t.c) >= 0;
      if (!bleibt) wegwerfen(t.g);
      return bleibt;
    });
    liste.forEach(function (c, i) {
      var t = teich.filter(function (x) { return x.c === c; })[0], m = M.masse(c.typ, 0, 0, 0), k = 21 / m.L;
      if (!t) {
        if (!R.bauFrei()) return;
        t = { c: c, g: R.schiffBauen(m, { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, extras: c.extras || [] }) };
        t.g.scale.set(k, k, k);
        teich.push(t);
        gruppe.add(t.g);
      }
      t.g.position.set(CH.x0 + 3 + (i % 4) * 24, -(CH.y0 + 11 + Math.floor(i / 4) * 18), 1.7 - m.tw * m.top * k);   // bis zur Wasserlinie eingetaucht
    });
  }
  function ausbauten(s) {
    var L = WT.Logic, A = L.ausbauStand(s), stufe = function (id) { return L.ausbauStufe(s, id); };
    fertigungStufe = stufe('fertigung');
    var baut = function (id) { return A[id] && A[id].bauBis != null; };
    var d = A.dockhalle2, A2 = WT.DATA.ausbau.dockhalle2.stufen[0];
    var f = d && d.bauBis != null ? I.klemm(1 - (d.bauBis - s.woche) / A2.wochen, 0, 1) : 0;
    var stand = Object.keys(WT.DATA.ausbau).map(function (id) { return stufe(id) + (baut(id) ? 'b' : ''); }).join('|') + '|' + Math.round(f * 10) + '|' + (s.gf ? s.gf.id : '');
    modellteich(s);
    if (stand === ausbauStand) return;
    ausbauStand = stand;
    if (ausbauGruppe) wegwerfen(ausbauGruppe);
    ausbauGruppe = new T.Group();
    turmkran = null;
    ausbauZonen = [];
    var g = ausbauGruppe, S = M.SOZIAL, F = M.FERTIGUNG, ST = M.STAHL, VW = M.VERWALTUNG, P = M.PIER, fy = (F.y0 + F.y1) / 2;
    var grauHell = mat('#c9ccd0'), gelb = mat('#e0b020');
    // Sozialgebäude: Anbau mit Umkleiden (Stufe 1, im Bau als Rohbau), Gesundheitsraum (Stufe 2)
    var U = { x0: S.x0, x1: S.x0 + 75, y0: S.y1 + 6, y1: S.y1 + 44 };
    if (stufe('sozial') >= 1) R.gebaeude([U.x0, U.y0, U.x1, U.y1], 0, 22, '#d9d4c7', '#8b9094', 5, 3, 2, g);
    else if (baut('sozial')) {   // Rohbau mit Gerüst
      R.kasten(U.x0, U.y0, 0, U.x1, U.y1, 10, mat('#a7a097'), g);
      for (var x = U.x0; x <= U.x1; x += 15) R.walze(x, U.y1 + 2, 0, 20, 0.5, mat('#a7a9ab'), g);
      [10, 20].forEach(function (z) { R.kasten(U.x0, U.y1 + 0.5, z - 0.6, U.x1, U.y1 + 3.5, z, mat('#9a8260'), g); });
    }
    if (stufe('sozial') || baut('sozial')) R.zone(ausbauZonen, 'sozial', U.x0, U.y0, 0, U.x1, U.y1, 22);
    if (stufe('sozial') >= 2) {
      R.gebaeude([U.x1 + 8, U.y0 + 4, U.x1 + 40, U.y1], 0, 12, '#e8efe9', '#5d6268', 3, 2, 1, g);
      R.kasten(U.x1 + 20, U.y1, 7, U.x1 + 28, U.y1 + 0.6, 9, mat('#2f9e5a'), g);   // grünes Kreuz
      R.kasten(U.x1 + 23, U.y1, 4, U.x1 + 25, U.y1 + 0.6, 12, mat('#2f9e5a'), g);
    }
    // Kantine: Wintergarten (1), Dachterrasse mit Geländer und Sonnenschirmen (2)
    var KT = M.KANTINE;
    if (stufe('kantine') >= 1) {
      R.kasten(KT.x0 + 15, KT.y0 - 22, 0, KT.x1 - 15, KT.y0, 9, mat('#9fc3d6', { metalness: 0.2, roughness: 0.15 }), g);
      R.kasten(KT.x0 + 13, KT.y0 - 24, 9, KT.x1 - 13, KT.y0, 10, mat('#5d6268'), g);
      R.walze(KT.x1 - 20, (KT.y0 + KT.y1) / 2, KT.h, KT.h + 9, 1.8, mat('#8a9096'), g);   // Abzug der Küche
    }
    if (stufe('kantine') >= 2) {
      [[KT.x0, KT.y0, KT.x1, KT.y0 + 1], [KT.x0, KT.y1 - 1, KT.x1, KT.y1], [KT.x0, KT.y0, KT.x0 + 1, KT.y1], [KT.x1 - 1, KT.y0, KT.x1, KT.y1]].forEach(function (r) {
        R.kasten(r[0], r[1], KT.h, r[2], r[3], KT.h + 3.5, mat('#dfe3e6'), g);
      });
      [[20, 65], [50, 95], [80, 65], [35, 115]].forEach(function (q, i) {
        R.walze(KT.x0 + q[0], KT.y0 + q[1] - 40, KT.h, KT.h + 7, 0.3, mat('#5d6268'), g);
        R.kasten(KT.x0 + q[0] - 6, KT.y0 + q[1] - 46, KT.h + 7, KT.x0 + q[0] + 6, KT.y0 + q[1] - 34, KT.h + 8, mat(i % 2 ? '#e8e1cf' : '#c0392b'), g);
      });
    }
    // Fertigungshalle: Absaugung auf dem First (1), Schornstein (2), Anbau Vormontage (3)
    if (stufe('fertigung') >= 1) [F.x0 + 25, F.x0 + 75].forEach(function (x) { R.kasten(x, fy - 7, F.h - 1, x + 22, fy + 7, F.h + 6, grauHell, g); });
    if (stufe('fertigung') >= 2) { R.walze(F.x1 - 25, fy, 0, F.h + 30, 4, mat('#8a9096'), g); R.kasten(F.x0 + 110, fy - 7, F.h - 1, F.x0 + 128, fy + 7, F.h + 6, grauHell, g); }
    if (stufe('fertigung') >= 3) {
      R.gebaeude([F.x0 + 10, F.y1 + 6, F.x1 - 10, F.y1 + 42], 0, 26, '#9fb0bd', '#7d8a94', 8, 0, 1, g);
      R.zone(ausbauZonen, 'fertigung', F.x0 + 10, F.y1 + 6, 0, F.x1 - 10, F.y1 + 42, 26);
    }
    // Stahllager: Dach (1), Hallenkran darüber (2)
    if (stufe('lager') >= 1) {
      [[ST.x0 - 4, ST.y0 - 4], [ST.x1, ST.y0 - 4], [ST.x0 - 4, ST.y1], [ST.x1, ST.y1]].forEach(function (q) { R.kasten(q[0], q[1], 0, q[0] + 4, q[1] + 4, 24, mat('#5f666d'), g); });
      R.kasten(ST.x0 - 6, ST.y0 - 6, 24, ST.x1 + 6, ST.y1 + 6, 26, mat('#7d8a94'), g);
    }
    if (stufe('lager') >= 2) {
      R.kasten(ST.x0 - 6, ST.y0 - 6, 26, ST.x1 + 6, ST.y1 + 6, 36, mat('#9fb0bd'), g);
      R.kasten(ST.x0 + 30, ST.y0 - 8, 36, ST.x0 + 36, ST.y1 + 8, 40, gelb, g);
    }
    // Technisches Büro: moderner Bau mit Glasfront (1), Rechnerkühlung und Antenne auf dem Dach (2)
    var TB = M.TBUERO;
    if (stufe('tbuero') >= 1) {
      R.gebaeude([TB.x0, TB.y0, TB.x1, TB.y1], 0, TB.h, '#e8ebee', '#5d6268', 9, 8, 4, g);
      R.kasten(TB.x1, TB.y0 + 20, 0, TB.x1 + 1, TB.y1 - 20, TB.h - 4, mat('#5d8fb0', { metalness: 0.3, roughness: 0.2 }), g);   // Glasfront
      R.kasten(TB.x1 - 2, TB.y0 + 40, 9, TB.x1 + 12, TB.y1 - 40, 10, mat('#5d6268'), g);   // Vordach
      R.zone(ausbauZonen, 'tbuero', TB.x0, TB.y0, 0, TB.x1, TB.y1, TB.h);
    }
    else if (baut('tbuero')) rohbau(TB);
    // Lehrwerkstatt: kleine Halle mit Satteldach und Rolltor (1), Anbau der Schweißschule mit Absaugrohren (2)
    var LW = M.LEHRE, lm = (LW.y0 + LW.y1) / 2;
    if (stufe('lehre') >= 1) {
      R.gebaeude([LW.x0, LW.y0, LW.x1, LW.y1], 0, LW.h, '#c9cfd4', '#6f7c86', 6, 0, 1, g);
      R.prisma([[LW.y0 - 1, LW.h], [LW.y1 + 1, LW.h], [lm, LW.h + 9]], 'x', LW.x0 - 1, LW.x1 + 1, mat('#6f7c86'), g);
      R.kasten(LW.x1, lm - 10, 0, LW.x1 + 0.6, lm + 10, 10, mat('#c9a227'), g);   // Rolltor
      R.zone(ausbauZonen, 'lehre', LW.x0, LW.y0, 0, LW.x1, LW.y1, LW.h + 9);
    } else if (baut('lehre')) rohbau(LW);
    if (stufe('lehre') >= 2) {
      R.gebaeude([LW.x0 + 10, LW.y1 + 4, LW.x0 + 55, LW.y1 + 30], 0, 10, '#e6e1d6', '#5d6268', 3, 2, 1, g);
      [LW.x0 + 18, LW.x0 + 32, LW.x0 + 46].forEach(function (x) { R.walze(x, LW.y1 + 17, 10, 17, 1, mat('#a7a9ab', { metalness: 0.6 }), g); });
    }
    // Büro der Klassifikation: weißer Flachbau mit blauem Band
    var KL = M.KLASSE;
    if (stufe('klasse') >= 1) {
      R.gebaeude([KL.x0, KL.y0, KL.x1, KL.y1], 0, KL.h, '#eef0f2', '#4a4f55', 6, 4, 2, g);
      R.kasten(KL.x0 - 0.3, KL.y0 - 0.3, KL.h - 5, KL.x1 + 0.3, KL.y1 + 0.3, KL.h - 2, mat('#2e5d8c'), g);
      R.zone(ausbauZonen, 'klasse', KL.x0, KL.y0, 0, KL.x1, KL.y1, KL.h);
    } else if (baut('klasse')) rohbau(KL);
    if (stufe('tbuero') >= 2) {
      [TB.x0 + 15, TB.x0 + 45].forEach(function (x) { R.kasten(x, TB.y0 + 15, TB.h, x + 20, TB.y0 + 35, TB.h + 6, mat('#c9ccd0'), g); });
      R.walze(TB.x1 - 20, TB.y1 - 20, TB.h, TB.h + 22, 0.6, mat('#3a3f44'), g);
      R.walze(TB.x1 - 20, TB.y1 - 20, TB.h + 18, TB.h + 19, 4, mat('#e8ebee'), g);   // Schüssel
    }
    // Besucherzentrum: Glasbau mit Busparkplatz (1), Aussichtsturm (2)
    var BZ = M.BESUCHER;
    if (stufe('besucher') >= 1) {
      R.platte(BZ.x0 - 15, BZ.y0 - 12, BZ.x1 + 15, BZ.y1 + 80, 0.45, R.BM.beton, g);
      R.gebaeude([BZ.x0, BZ.y0, BZ.x1, BZ.y1], 0, BZ.h, '#e8ebee', '#3f4a52', 8, 5, 2, g);
      R.kasten(BZ.x0 + 25, BZ.y0 - 0.6, 0, BZ.x1 - 25, BZ.y0, BZ.h - 2, mat('#5d8fb0', { metalness: 0.3, roughness: 0.2 }), g);   // Glasfront
      R.kasten(BZ.x0 - 4, BZ.y0 - 10, BZ.h, BZ.x1 + 4, BZ.y1 + 4, BZ.h + 1.5, mat('#3f4a52'), g);   // Dach mit Überstand
      [['#f2f2f2', '#2e5d8c'], ['#f2f2f2', '#b03a2e'], ['#e0b020', '#3a3f44']].forEach(function (f, i) {   // Reisebusse
        var by = BZ.y1 + 16 + i * 18;
        R.kasten(BZ.x0 + 10, by, 1, BZ.x0 + 58, by + 10, 13, mat(f[0]), g);
        R.kasten(BZ.x0 + 10, by - 0.3, 6, BZ.x0 + 58, by + 10.3, 10, mat('#22354d', { roughness: 0.3 }), g);
        R.kasten(BZ.x0 + 10, by - 0.4, 2, BZ.x0 + 58, by + 10.4, 3.5, mat(f[1]), g);
      });
      R.zone(ausbauZonen, 'besucher', BZ.x0, BZ.y0, 0, BZ.x1, BZ.y1, BZ.h);
    } else if (baut('besucher')) rohbau(BZ);
    if (stufe('besucher') >= 2) {
      var tx = BZ.x1 - 12, ty = BZ.y1 + 30;
      R.walze(tx, ty, 0, 48, 3, mat('#c9ccd0'), g);
      R.walze(tx, ty, 48, 50, 9, mat('#3f4a52'), g);
      R.walze(tx, ty, 50, 55, 8.6, mat('#5d8fb0', { metalness: 0.3, roughness: 0.2 }), g);
      R.walze(tx, ty, 55, 56.5, 9.5, mat('#3f4a52'), g);
    }
    // Werftchronik: Modellteich mit den letzten acht Schiffen (wie die Schiffsnachbauten in Papenburgs Kanälen)
    var CH = M.CHRONIK;   // die Schiffe darin: modellteich
    R.kasten(CH.x0, CH.y0, 0, CH.x1, CH.y1, 1.6, mat('#b9b6ae'), g);   // Steinkante
    R.kasten(CH.x0 + 2, CH.y0 + 2, 1.6, CH.x1 - 2, CH.y1 - 2, 1.7, mat('#3d6f8e', { roughness: 0.15, metalness: 0.2 }), g);
    R.zone(ausbauZonen, 'chronik', CH.x0, CH.y0, 0, CH.x1, CH.y1, CH.h);
    // Rohbau eines Neubaus: Bodenplatte und Stützen
    function rohbau(r) {
      R.kasten(r.x0, r.y0, 0, r.x1, r.y1, 2, mat('#a7a097'), g);
      for (var x = r.x0 + 5; x < r.x1; x += 25) [r.y0 + 5, r.y1 - 9].forEach(function (y) { R.kasten(x, y, 2, x + 4, y + 4, 20, mat('#8b9094'), g); });
    }
    // Dienstwagen der Geschäftsführung vor dem Eingang der Verwaltung
    if (s.gf) {
      var dx = VW.x0 + 100, dy = VW.y1 + 10, schwarz = mat('#1f2328', { roughness: 0.3, metalness: 0.5 });
      R.kasten(dx - 2.5, dy - 5.5, 0.6, dx + 2.5, dy + 5.5, 3.2, schwarz, g);
      R.kasten(dx - 2, dy - 3, 3.2, dx + 2, dy + 2.5, 4.8, mat('#2a3138', { roughness: 0.2 }), g);
      R.kasten(dx - 6, dy - 9, 0.4, dx + 6, dy + 9, 0.6, mat('#7d8a94'), g);   // gepflasterter Stellplatz
      R.kasten(dx + 6, dy - 9, 0, dx + 6.6, dy - 8.4, 5, mat('#3a3f44'), g);    // Schild „Geschäftsführung“
      R.kasten(dx + 5.5, dy - 10, 5, dx + 7.1, dy - 7.4, 7, mat('#24476b'), g);
    }
    // Verwaltung: Seitenflügel (1), Glasgeschoss oben (2)
    if (stufe('verwaltung') >= 1) R.gebaeude([VW.x1 + 6, VW.y0 + 12, VW.x1 + 48, VW.y1 - 12], 0, 30, '#d8cdb8', '#5d6268', 4, 3, 2, g);
    if (stufe('verwaltung') >= 2) R.kasten(VW.x0 + 12, VW.y0 + 12, VW.h, VW.x1 - 12, VW.y1 - 12, VW.h + 11, mat('#5d8fb0', { metalness: 0.3, roughness: 0.2 }), g);
    // Pier, Stufe 2: Landstrom-Kästen und Zelte
    if (stufe('pier') >= 2) {
      for (var px = P.x0 + 40; px < P.x1 - 20; px += 80) {
        R.kasten(px, P.y0 + 2, 0, px + 6, P.y0 + 8, 7, mat('#3f7f6a'), g);
        R.prisma([[P.y0 + 12, 0], [P.y1 - 2, 0], [(P.y0 + P.y1) / 2 + 5, 9]], 'x', px + 14, px + 34, mat('#f0ede4'), g);
      }
    }
    // Baustellen: Bauzaun und kleiner Kran neben dem Gebäude, solange eine Stufe gebaut wird
    var BAU = { fertigung: [F.x1 + 6, F.y1 - 30], docks: [M.HALLEN[0].x0 + 20, M.HALLEN[0].y1 + 18], pier: [P.x0 + 10, P.y1 + 30],
      lager: [ST.x1 + 12, ST.y0], verwaltung: [VW.x1 + 12, VW.y1 + 8], sozial: [S.x1 + 12, S.y1 + 10], kantine: [KT.x0 - 60, KT.y0 + 20], tbuero: [M.TBUERO.x0 + 20, M.TBUERO.y0 + 30], klasse: [M.KLASSE.x0 + 20, M.KLASSE.y1 + 12], lehre: [M.LEHRE.x0 + 20, M.LEHRE.y1 + 12] };
    Object.keys(BAU).forEach(function (id) {
      if (!baut(id) || (id === 'sozial' && !stufe('sozial'))) return;
      var b = BAU[id];
      for (var k = 0; k < 4; k++) R.kasten(b[0] + k * 9, b[1], 0, b[0] + k * 9 + 7, b[1] + 1, 4, mat(k % 2 ? '#f2f2f2' : '#e0662a'), g);
      R.kasten(b[0] + 14, b[1] + 6, 0, b[0] + 18, b[1] + 10, 60, gelb, g);
      R.kasten(b[0] - 10, b[1] + 6.5, 60, b[0] + 60, b[1] + 9.5, 63, gelb, g);
      R.kasten(b[0] + 50, b[1] + 7.5, 40, b[0] + 50.6, b[1] + 8.5, 60, mat('#222222'), g);
    });
    if (s.docks.length < 2 && d) {   // Baustelle Dockhalle 2: Stützen wachsen, Turmkran dreht sich
      var h = M.HALLEN[1], hoch = h.h * I.klemm(f * 1.4 - 0.2, 0, 1), grau = mat('#5b6670');
      if (hoch > 2) {
        for (var xs = h.x0; xs <= M.KAI - 5; xs += 67) {
          R.kasten(xs, h.y0 - 5, 0, xs + 5, h.y0, hoch, grau, g);
          R.kasten(xs, h.y1, 0, xs + 5, h.y1 + 5, hoch, grau, g);
        }
      }
      if (f > 0.75) for (var xt = h.x0; xt <= M.KAI - 5; xt += 67) R.kasten(xt, h.y0, hoch - 4, xt + 5, h.y1, hoch, grau, g);
      var kx = h.x0 + 230, ky = h.y1 + 22;
      R.kasten(kx - 4, ky - 4, 0, kx + 4, ky + 4, 170, gelb, g);
      turmkran = new T.Group();
      turmkran.position.set(kx, -ky, 170);
      R.kasten(-40, -2.5, 0, 150, 2.5, 6, gelb, turmkran);
      R.kasten(-45, -6, -6, -25, 6, 4, mat('#6b6f73'), turmkran);
      R.kasten(-4, -4, 6, 6, 4, 16, mat('#e9e5da'), turmkran);
      R.kasten(119.7, -0.3, -90, 120.3, 0.3, 0, mat('#222222'), turmkran);
      R.kasten(112, -6, -100, 128, 6, -90, mat('#7d858c'), turmkran);
      g.add(turmkran);
    }
    gruppe.add(R.buendeln(g));
  }
  // Gruppe aus der Szene nehmen und ihre eigenen Formen freigeben
  function wegwerfen(g) {
    if (g.parent) g.parent.remove(g);
    g.traverse(function (o) { if (o.geometry && o.geometry !== R.EINHEIT && !o.geometry.userData.geteilt) o.geometry.dispose(); });
  }

  /* ---------- Aufbau und Bild für Bild ------------------------------------- */
  function bauen() {
    R = WT.Render3D.intern; I = WT.Render.intern; M = WT.Werftplan.welt();
    gruppe = new T.Group();
    R.welt3().add(gruppe);
    rundumMat = new T.MeshStandardMaterial({ color: '#ff9a2a', emissive: '#ff9a2a', emissiveIntensity: 2 });
    kielBauen();
    figuren = WT.Menschen.schar(R.welt3(), R.kamera(), 500);
    hunde = sammlung(hundBauen);
    raeder = sammlung(radBauen);
    geraeteBauen();
    bojenBauen();
    kanalBauen();
    wolkenBauen();
    parkplatzBauen(165, -120, 28, 2, 42, 7, 5, 4, 56);                                // hinter der Halle
    parkplatzBauen(M.PARKPLATZ.x0 + 4, M.PARKPLATZ.y0 + 4, 13, 4, 37, 3, 3, 6, 52);   // am Werkstor
    R.buendeln(gruppe);
  }

  function schritt(s, dt, z, wetter, aus) {
    if (!gruppe) bauen();
    zt = I.zeit(); hell = z.hell;
    dA = letzteAnimT === null ? 0 : I.klemm(zt.animT - letzteAnimT, 0, 0.5);
    letzteAnimT = zt.animT;
    leute = Object.keys(s.personal).reduce(function (a, g) { return a + s.personal[g].stamm + s.personal[g].leih; }, 0);
    ausbauten(s);
    if (turmkran) turmkran.rotation.z = -zt.animT * 0.15;
    // Schornstein der Fertigung (Ausbau Stufe 2): Dampf, solange dort gearbeitet wird
    var F = M.FERTIGUNG;
    if (E && fertigungStufe >= 2 && zt.funkenTempo > 0 && Math.random() < 0.3) E.rauchAus(F.x1 - 25, (F.y0 + F.y1) / 2, F.h + 30, false, 1.3);
    fahrzeuge(s);
    torWinkel += ((torOffen ? 1 : 0) - torWinkel) * Math.min(1, dt * 3);
    schranke.rotation.x = -torWinkel * 1.35;
    fussgaenger();
    fertigungLeute(s);
    dockLeute(s, aus);
    pierLeute(s);
    stadtVerkehr();
    zuschauer(s);
    deckLeute(dt);
    figuren.fertig(); hunde.fertig(); raeder.fertig();
    schafeZeigen();
    moewenZeigen(s, dt);
    tiereDerSaison(s, dt);
    emsVerkehr(s, dt);
    kanalVerkehr(dt);
    wolkenZeigen(s, wetter, dt);
    parkenZeigen();
    schichtwechsel();
    klangwelt(s, z);
    return ausbauZonen;
  }

  WT.Leben3D = { schritt: schritt, blockwagen: blockwagen, boote: function () { return boote; } };
})(typeof window !== 'undefined' ? window : globalThis);
