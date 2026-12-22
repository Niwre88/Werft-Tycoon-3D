/* ==========================================================================
   Werft-Tycoon – Minispiel „Selbst ans Steuer“ in 3D (Three.js).
   Zeichnet nur. Strecke, Physik und Steuerung bleiben in emsfahrt.js; diese
   Datei bekommt jedes Bild die Welt w und den Zustand z und malt daraus die
   Fahrt mit Verfolgerkamera hinter dem Schiff. Ohne 3D-Ansicht oder WebGL
   fährt das Minispiel wie bisher von oben.
   Koordinaten wie im Minispiel: x quer in Metern (rechts positiv), y die
   Strecke entlang, z nach oben. Das ist schon rechtshändig wie in Three.js.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T) return;

  var renderer = null, szene, kamera, sonne, cv, breite = 0, hoehe = 0;
  var E, wet, R3, cache = {}, eigen = [];   // eigen: Materialien/Texturen dieser Fahrt, werden beim Schließen freigegeben
  var schiff, schlepper = [], leinen = [], tonnen = [], rotoren = [], zuschauer = [], leute, wellen;
  var spur = [], kiel, rauch = [], schlamm = [], rauchUhr = 0, uhr = 0, endeT = 0, kontaktVorher = 0, kam = null;
  var SPUR = 160;

  // Geometrien, die alle Fahrten teilen (werden nie freigegeben)
  var KASTEN = new T.BoxGeometry(1, 1, 1), SCHEIBE = new T.CircleGeometry(1, 24);
  var DACH = new T.CylinderGeometry(1, 1, 1, 3).rotateZ(Math.PI / 2).translate(0, 0, 0.5);
  var STAMM = new T.CylinderGeometry(0.25, 0.35, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  var TURM = new T.CylinderGeometry(1.4, 2.6, 1, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  var TONNE = new T.CylinderGeometry(1.3, 1.3, 3.2, 10).rotateX(Math.PI / 2);
  var SPITZE = new T.ConeGeometry(1.5, 3.6, 10).rotateX(Math.PI / 2);
  [KASTEN, SCHEIBE, DACH, STAMM, TURM, TONNE, SPITZE].forEach(function (g) { g.userData.geteilt = true; });

  // Himmel (oben/Horizont), Sichtweite ab dem Schiff, Sonnenstärke
  var WETTER = {
    sonnig: { oben: '#5f9fd6', himmel: '#bcdcf0', nah: 1400, fern: 5600, sonne: 2.6 },
    wolkig: { oben: '#8ea4b5', himmel: '#c9d4dc', nah: 1000, fern: 4400, sonne: 1.6 },
    regen:  { oben: '#6f7b86', himmel: '#a3adb5', nah: 500, fern: 2600, sonne: 1.0 },
    nebel:  { oben: '#d2d8dd', himmel: '#d2d8dd', nah: -60, fern: 330, sonne: 0.8 },
    schnee: { oben: '#a9b4bd', himmel: '#d5dce1', nah: 400, fern: 2400, sonne: 1.2, schnee: true },
    sturm:  { oben: '#4f5a64', himmel: '#88939c', nah: 350, fern: 2000, sonne: 0.7 }
  };

  /* ---------- Bausteine ---------------------------------------------------- */
  function mat(farbe, extra) {
    var key = farbe + JSON.stringify(extra || {});
    if (!cache[key]) { cache[key] = new T.MeshStandardMaterial(Object.assign({ color: farbe, roughness: 0.85 }, extra || {})); eigen.push(cache[key]); }
    return cache[key];
  }
  function klotz(xa, ya, za, xb, yb, zb, m, ziel) {
    var sx = Math.abs(xb - xa), sy = Math.abs(yb - ya), sz = Math.abs(zb - za), R = WT.Render3D && WT.Render3D.intern;
    var k = new T.Mesh(R ? R.rundForm(Math.max(sx, 0.05), Math.max(sy, 0.05), Math.max(sz, 0.05)) : KASTEN, m);   // runde Kanten wie in der Werft
    k.scale.set(sx, sy, sz);
    k.position.set((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2);
    k.castShadow = k.receiveShadow = true;
    (ziel || szene).add(k);
    return k;
  }
  function weich(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function winter(sommer, schnee) { return wet.schnee ? schnee : sommer; }

  // Band entlang der Strecke. quer: Punkte von links nach rechts als [seite, abstand vom Rinnenrand, z, farbe].
  // hoch(y) skaliert die Höhe (zum sanften Auslaufen des Deichs).
  function band(w, y0, y1, quer, m, hoch) {
    var pos = [], col = [], uv = [], idx = [], c = new T.Color(), reihen = 0;
    for (var y = y0; y <= y1; y += 8, reihen++) {
      var mi = w.mitte(y), b = w.breite(y) / 2, f = hoch ? hoch(y) : 1;
      quer.forEach(function (q) {
        var x = mi + q[0] * (b + q[1]);
        pos.push(x, y, q[2] * f);
        uv.push(x / 50, y / 50);
        if (q[3]) { c.set(q[3]); col.push(c.r, c.g, c.b); }
      });
    }
    var k = quer.length;
    for (var i = 0; i < reihen - 1; i++) {
      for (var j = 0; j < k - 1; j++) { var a = i * k + j, d = a + k; idx.push(a, a + 1, d + 1, a, d + 1, d); }
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (col.length) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    var mesh = new T.Mesh(g, m);
    mesh.receiveShadow = true;
    szene.add(mesh);
    return mesh;
  }

  /* ---------- Landschaft --------------------------------------------------- */
  // Tageszeit der Werft übernehmen: Abendrot in der goldenen Stunde, dunkler Himmel nachts
  // (Emsüberführungen laufen oft nachts). dunkel: 0 = Tag, 1 = Nacht
  function tageszeitWetter(basis) {
    var Rn = WT.Render, tz = Rn && Rn.tageszeit ? Rn.tageszeit() : { hell: 1 }, abend = Rn && Rn.daemmerung ? Rn.daemmerung(tz) : 0;
    var dunkel = 1 - tz.hell, c = new T.Color(), mix = function (a, b, f) { return '#' + c.set(a).lerp(new T.Color(b), f).getHexString(); };
    var w = Object.assign({}, basis, { dunkel: dunkel });
    w.oben = mix(mix(basis.oben, '#4a4a86', abend * 0.7), '#0b1426', dunkel * 0.9);
    w.himmel = mix(mix(basis.himmel, '#f2a05a', abend * 0.8), '#1c2740', dunkel * 0.85);
    w.sonne = basis.sonne * (1 - 0.8 * dunkel);
    w.sonnenFarbe = mix(mix('#fff3dc', '#ffb070', abend), '#9fb4d8', dunkel);
    return w;
  }
  // Leuchtende Teile am Schiffsmodell (Positionslichter, Topplicht, Fenster) für Nacht und Dämmerung
  var schiffsLichter = [];
  function lichterSammeln() {
    var gesehen = {};
    schiffsLichter = [];
    schiff.traverse(function (o) {
      var m = o.material;
      if (!m || !m.emissive || gesehen[m.uuid] || (m.emissive.getHex() === 0 && !m.emissiveMap)) return;
      gesehen[m.uuid] = true;
      m.userData.fenster = !!m.emissiveMap;
      schiffsLichter.push(m);
    });
  }

  function himmelBild() {
    var c = document.createElement('canvas'); c.width = 2; c.height = 256;
    var g = c.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 256);
    v.addColorStop(0, wet.oben); v.addColorStop(0.75, wet.himmel); v.addColorStop(1, wet.himmel);
    g.fillStyle = v; g.fillRect(0, 0, 2, 256);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    eigen.push(t);
    return t;
  }

  function flussBauen(w, Y0, Y1) {
    var F = E.FLACH + 6;
    // Boden unter allem
    var boden = new T.Mesh(new T.PlaneGeometry(9000, Y1 - Y0 + 8000), mat(winter('#7da552', '#dfe6ea'), { roughness: 1 }));
    boden.position.set(0, (Y0 + Y1) / 2, -0.4);
    boden.receiveShadow = true;
    szene.add(boden);
    // Wasser: dunkle Rinne mit scharfer Sandkante, außen flaches helles Wasser
    wellen = R3.wellenKarte();
    eigen.push(wellen);
    var wm = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.05, normalMap: wellen, normalScale: new T.Vector2(0.35, 0.35) });
    eigen.push(wm);
    var tief = '#235f86', kante = '#b3bf9c', sand = '#86a9b0', flach = '#6f9fb8';
    band(w, Y0, Y1, [[-1, F, 0, flach], [-1, 16, 0, sand], [-1, 0.3, 0, kante], [-1, 0, 0, tief],
      [1, 0, 0, tief], [1, 0.3, 0, kante], [1, 16, 0, sand], [1, F, 0, flach]], wm);
    // Deich auf beiden Seiten, läuft hinter der Schleuse flach aus
    var dm = mat(winter('#6f9254', '#cfd8dc'), { roughness: 1 });
    function auslauf(y) { return weich((y - E.SCHLEUSE - 10) / 70); }
    band(w, E.SCHLEUSE, Y1, [[-1, F + 28, 0], [-1, F + 18, 7], [-1, F + 8, 7], [-1, F - 2, 0]], dm, auslauf);
    band(w, E.SCHLEUSE, Y1, [[1, F - 2, 0], [1, F + 8, 7], [1, F + 18, 7], [1, F + 28, 0]], dm, auslauf);
  }

  // Felder, Höfe, Dörfer, Bäume und Windräder hinter dem Deich
  function landBauen(w, r, Y0, Y1) {
    var baeume = [], feldFarben = ['#6f9a4a', '#86a957', '#5d8a43', '#a3b35c', '#7aa04d', '#9a8a55'];
    function aussen(y, s, ab) { return w.mitte(y) + s * (w.breite(y) / 2 + E.FLACH + ab); }
    for (var y = Y0; y < Y1 + 600; y += 150 + r() * 80) {
      [-1, 1].forEach(function (s) {
        if (y < E.SCHLEUSE + 40) return;
        var lang = 120 + r() * 100, x0 = aussen(y, s, 45), wf = 240 + r() * 120;
        klotz(x0, y, 0, x0 + s * wf, y + lang, 0.25, mat(winter(feldFarben[Math.floor(r() * 6)], '#eef2f4'), { roughness: 1 })).castShadow = false;
        if (r() < 0.45) for (var k = 0; k < 6; k++) baeume.push([x0 + s * (wf + 6), y + k * lang / 6 + r() * 8, 7 + r() * 5]);
      });
    }
    function haus(x, y, lang, tief, h, wand, dach) {
      var g = new T.Group();
      klotz(-lang / 2, -tief / 2, 0, lang / 2, tief / 2, h, mat(wand), g);
      var d = new T.Mesh(DACH, mat(winter(dach, '#e8edf0')));
      d.scale.set(lang + 1, (tief + 1.5) / 1.732, tief * 0.45);
      d.position.z = h;
      d.castShadow = true;
      g.add(d);
      g.position.set(x, y, 0);
      g.rotation.z = (r() < 0.5 ? 0 : Math.PI / 2) + (r() - 0.5) * 0.3;
      szene.add(g);
    }
    var waende = ['#9b4a3a', '#b5654a', '#8a3f33', '#d8d2c4'], daecher = ['#3d4248', '#7a3a2c', '#4a3a34'];
    function dorf(y0, y1, anzahl) {
      for (var i = 0; i < anzahl; i++) {
        var yy = y0 + r() * (y1 - y0), s = r() < 0.5 ? -1 : 1, x = aussen(yy, s, 60 + r() * 360);
        haus(x, yy, 12 + r() * 10, 9 + r() * 3, 4 + r() * 2.5, waende[Math.floor(r() * 4)], daecher[Math.floor(r() * 3)]);
        if (r() < 0.5) baeume.push([x + (r() - 0.5) * 30, yy + (r() - 0.5) * 30, 8 + r() * 5]);
      }
    }
    dorf(E.SCHLEUSE + 60, E.SCHLEUSE + 600, 26);   // Papenburg
    dorf(w.bruecke - 450, w.bruecke + 450, 34);    // Weener
    dorf(w.ende - 500, w.ende + 400, 16);          // Gandersum
    // Gulfhöfe: großes Dach, Bäume rundherum
    for (var hof = 0; hof < (Y1 - Y0) / 420; hof++) {
      var hy = Y0 + 500 + hof * 420 + r() * 200, hs = hof % 2 ? 1 : -1, hx = aussen(hy, hs, 120 + r() * 600);
      haus(hx, hy, 40 + r() * 12, 22, 5, waende[Math.floor(r() * 3)], daecher[Math.floor(r() * 3)]);
      for (var b = 0; b < 8; b++) { var wnk = b / 8 * Math.PI * 2; baeume.push([hx + Math.cos(wnk) * 38, hy + Math.sin(wnk) * 34, 9 + r() * 5]); }
    }
    // Bäume als zwei InstancedMeshes (Stamm, Krone): viele Bäume, wenig Aufwand
    var n = baeume.length, stamm = new T.InstancedMesh(STAMM, mat('#5a4030'), n);
    var krone = new T.InstancedMesh(R3.KUGEL, mat(winter('#4d7d45', '#9fae9f'), { flatShading: true }), n);
    var o = new T.Object3D();
    baeume.forEach(function (bm, i) {
      o.position.set(bm[0], bm[1], 0); o.scale.set(1.4, 1.4, bm[2] * 0.6); o.updateMatrix(); stamm.setMatrixAt(i, o.matrix);
      o.position.z = bm[2] * 0.85; o.scale.set(bm[2] * 0.45, bm[2] * 0.45, bm[2] * 0.5); o.updateMatrix(); krone.setMatrixAt(i, o.matrix);
    });
    krone.castShadow = true;
    szene.add(stamm, krone);
    // Windräder weit hinter dem Deich, der Rotor dreht sich
    var weiss = mat('#eef0f2', { roughness: 0.5 });
    for (var y2 = Y0 + 300, k2 = 0; y2 < Y1 + 2500; y2 += 380 + r() * 260, k2++) {
      var s2 = k2 % 2 ? 1 : -1, wx = w.mitte(Math.min(y2, Y1)) + s2 * (650 + r() * 900), hoch = 85 + r() * 25;
      var turm = new T.Mesh(TURM, weiss); turm.scale.set(1, 1, hoch); turm.position.set(wx, y2, 0); szene.add(turm);
      klotz(wx - 2.5, y2 - 6, hoch - 2, wx + 2.5, y2 + 4, hoch + 3, weiss);
      var rotor = new T.Group();
      rotor.position.set(wx, y2 - 6.5, hoch + 0.5);
      rotor.rotation.order = 'YXZ';
      for (var f = 0; f < 3; f++) {
        var blatt = new T.Group(), flg = klotz(-1.2, -0.4, 2, 1.2, 0.4, 42, weiss, blatt);
        flg.castShadow = false;
        blatt.rotation.y = f * Math.PI * 2 / 3;
        rotor.add(blatt);
      }
      rotor.userData.tempo = 0.8 + r() * 0.5 + (w.werte.wind || 0);
      rotor.rotation.y = r() * 6;
      szene.add(rotor);
      rotoren.push(rotor);
    }
  }

  // Fahrwassertonnen: grüne Spitztonnen links, rote Stumpftonnen rechts (auf dem Weg zur See)
  function tonnenBauen(w) {
    var gruen = mat('#2e9b4f'), rot = mat('#d23a2f');
    var lichtG = new T.MeshStandardMaterial({ color: '#2e9b4f', emissive: '#6dff8f', emissiveIntensity: 0 });
    var lichtR = new T.MeshStandardMaterial({ color: '#d23a2f', emissive: '#ff6a5a', emissiveIntensity: 0 });
    eigen.push(lichtG, lichtR);
    for (var by = Math.ceil((E.SCHLEUSE + 100) / 220) * 220; by < w.ende - 100; by += 220) {
      if (Math.abs(by - w.bruecke) < 80) continue;
      [[-1, SPITZE, gruen, lichtG], [1, TONNE, rot, lichtR]].forEach(function (t, i) {
        var g = new T.Group(), k = new T.Mesh(t[1], t[2]);
        k.position.z = 1.4; k.castShadow = true; g.add(k);
        var l = new T.Mesh(SCHEIBE, t[3]); l.scale.set(0.5, 0.5, 0.5); l.position.z = 3.6; l.rotation.x = Math.PI / 2; g.add(l);
        g.position.set(w.mitte(by) + t[0] * (w.breite(by) / 2 + 5), by, 0);
        g.userData.p = by * 0.01 + i;
        szene.add(g);
        tonnen.push(g);
      });
    }
    tonnen.lichter = [lichtG, lichtR];
  }

  /* ---------- Bauwerke: Schleuse mit Werfthalle, Friesenbrücke, Sperrwerk ---- */
  function schleuseBauen(w) {
    var b = w.werte.engstellen.schleuse / 2, beton = mat('#9aa3ab'), dunkel = mat('#4b5560'), platz = mat(winter('#8f969c', '#d9dfe3'));
    var hinten = -w.werte.laenge / 2 - 50;
    [-1, 1].forEach(function (s) {
      klotz(s * (b + 2), hinten - 200, -3, s * (b + 22), E.SCHLEUSE, 6, beton);                       // Schleusenmauer
      klotz(s * (b + 22), hinten - 400, -1, s * (b + 380), E.SCHLEUSE + 40, 1.5, platz).castShadow = false;   // Werftgelände
      [20, E.SCHLEUSE - 38].forEach(function (ty) {   // offene Tore liegen an der Mauer
        var tor = klotz(-1, -14, -2, 1, 14, 7, dunkel);
        tor.position.set(s * (b - 1.5), ty + 14, 2.5);
        tor.rotation.z = s * 0.12;
      });
      for (var p = 10; p < E.SCHLEUSE; p += 45) klotz(s * (b + 4), p, 6, s * (b + 5.2), p + 1.2, 7.2, dunkel);   // Poller
    });
    // Dockhalle der Werft hinter der Schleuse, das große Tor steht offen
    var hb = b + 170;
    klotz(-hb, hinten - 340, 0, hb, hinten, 74, mat('#dfe3e6', { roughness: 0.6 }));
    klotz(-hb - 0.5, hinten - 340, 60, hb + 0.5, hinten + 0.5, 66, mat('#2f5f9a'));
    klotz(-b + 2, hinten - 2, -2, b - 2, hinten + 0.8, 56, mat('#1d2328'));
    klotz(b + 60, hinten - 260, 0, b + 140, hinten - 120, 30, mat('#c8ccd0'));   // Nebengebäude
  }

  function brueckeBauen(w) {
    var yb = w.bruecke, mx = w.mitte(yb), b = w.werte.engstellen.bruecke / 2, aussen = w.breite(yb) / 2 + E.FLACH + 90;
    var stahl = mat('#55616c', { roughness: 0.6, metalness: 0.3 }), beton = mat('#9aa1a6'), rot = mat('#c23b2e'), weiss = mat('#efefef');
    function bogen(xa, xe, ya, ye) {   // Fahrbahn mit Fachwerk an beiden Seiten
      klotz(xa, ya, 9, xe, ye, 11.5, stahl);
      [ya, ye].forEach(function (yy) {
        klotz(xa, yy - 0.4, 18.5, xe, yy + 0.4, 19.5, stahl);
        var n = Math.max(1, Math.round(Math.abs(xe - xa) / 9));
        for (var i = 0; i <= n; i++) { var x = xa + (xe - xa) * i / n; klotz(x - 0.35, yy - 0.35, 11.5, x + 0.35, yy + 0.35, 18.5, stahl); }
      });
    }
    // links fest bis an die Durchfahrt, rechts erst hinter dem Drehpfeiler
    [[-1, b + 3], [1, b + 24]].forEach(function (e) {
      var s = e[0], xa = mx + s * e[1], xe = mx + s * aussen;
      bogen(xa, xe, yb - 5, yb + 5);
      for (var x = e[1] + 34; x < aussen; x += 34) klotz(mx + s * x - 2.5, yb - 6, -3, mx + s * x + 2.5, yb + 6, 9, beton);
    });
    // Pfeiler an der Durchfahrt in Warnfarben
    [[-1, b + 3, b + 9], [1, b + 4, b + 24]].forEach(function (e) {
      var s = e[0];
      for (var z = -3, k = 0; z < 9; z += 2, k++) klotz(mx + s * e[1], yb - 7, z, mx + s * e[2], yb + 7, z + 2, k % 2 ? weiss : rot);
    });
    // Das Drehteil steht geöffnet längs zur Ems auf seinem Pfeiler
    var xd0 = mx + b + 8, xd1 = mx + b + 20;
    klotz(xd0, yb - 46, 9, xd1, yb + 46, 11.5, stahl);
    [xd0, xd1].forEach(function (x) {
      klotz(x - 0.4, yb - 46, 18.5, x + 0.4, yb + 46, 19.5, stahl);
      for (var i = 0; i <= 10; i++) { var yy = yb - 46 + i * 9.2; klotz(x - 0.35, yy - 0.35, 11.5, x + 0.35, yy + 0.35, 18.5, stahl); }
    });
  }

  function sperrwerkBauen(w) {
    var ye = w.ende, mx = w.mitte(ye), b = w.werte.engstellen.sperrwerk / 2, aussen = w.breite(ye) / 2 + E.FLACH + 110;
    var beton = mat('#a9b0b6'), hell = mat('#c4cacf'), stahl = mat('#5d6a74', { metalness: 0.3, roughness: 0.6 }), dach = mat('#2f5f7a');
    [-1, 1].forEach(function (s) {
      klotz(mx + s * (b + 2), ye - 14, -3, mx + s * aussen, ye + 14, 10, beton);
      for (var k = 0; k < 5; k++) {
        var x = mx + s * (b + 2 + k * 24);
        klotz(x - 3.5, ye - 9, 10, x + 3.5, ye + 9, k ? 30 : 38, hell);                  // Torpfeiler
        if (k < 4) klotz(x + s * 3.5, ye - 2.5, 24, x + s * 20.5, ye + 2.5, 29, stahl);   // hochgezogenes Tor
      }
      klotz(mx + s * (b - 1), ye - 10, 38, mx + s * (b + 8), ye + 10, 41, dach);
    });
    klotz(mx - b - 4, ye + 4, 34, mx + b + 4, ye + 8, 36.5, stahl);   // Steg über der Schifffahrtsöffnung
  }

  // Zuschauer an Schleuse, Brücke und Sperrwerk (wie im 2D-Minispiel)
  function zuschauerBauen(w, r) {
    [[60, E.SCHLEUSE], [w.bruecke - 220, w.bruecke + 220], [w.ende - 300, w.ende - 30]].forEach(function (g) {
      for (var i = 0; i < 80; i++) {
        var y = g[0] + r() * (g[1] - g[0]), s = r() < 0.5 ? -1 : 1, ab = r(), x, z;
        if (y < E.SCHLEUSE) { x = w.mitte(y) + s * (w.breite(y) / 2 + 5 + ab * 14); z = 6; }
        else { x = w.mitte(y) + s * (w.breite(y) / 2 + E.FLACH + 16 + ab * 7); z = 7; }
        zuschauer.push({ x: x, y: y, z: z, w: s > 0 ? Math.PI : 0 });   // Blick zum Wasser
      }
    });
    leute = WT.Menschen.schar(szene, kamera, 400);   // Zuschauer und Passagiere
  }

  /* ---------- Schiff, Schlepper, Kielwasser, Rauch, Schlamm ---------------- */
  function schiffBauen(w) {
    var v = w.werte, M = WT.Werftplan.welt(), mm = M.masse(v.typ, 0, 0, 0);
    mm.name = v.name;
    var modell = R3.schiffBauen(mm, { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, flagge: true });
    var s = v.laenge / mm.L, tauch = mm.tw * mm.top * s;
    modell.scale.set(s, v.breite / mm.B, s);
    modell.position.set(-v.laenge / 2, 0, -tauch);
    schiff = new T.Group();
    schiff.rotation.order = 'ZYX';   // erst krängen, dann auf Kurs drehen
    schiff.add(modell);
    szene.add(schiff);
    var rq = modell.userData.rauch;
    schiff.userData.rauch = rq ? new T.Vector3(rq[0] * s - v.laenge / 2, 0, rq[1] * s - tauch) : null;
    schiff.userData.radar = modell.userData.radar;
    schiff.userData.modell = modell;
    // zwei Schlepper mit Leinen
    var rot = mat('#c8402e'), weiss = mat('#f4f4f0'), schwarz = mat('#222222');
    for (var i = 0; i < 2; i++) {
      var g = new T.Group();
      klotz(-13, -5, -2, 10, 5, 3, rot, g);
      klotz(10, -3.4, -2, 14, 3.4, 3, rot, g);
      klotz(-13.3, -5.3, 1.4, 10.3, 5.3, 2.4, schwarz, g);
      klotz(-6, -3.6, 3, 4, 3.6, 8, weiss, g);
      klotz(-2, -3, 8, 3, 3, 10.5, weiss, g);
      klotz(-9.5, -1.2, 3, -7, 1.2, 11, schwarz, g);
      szene.add(g);
      schlepper.push(g);
      var lg = new T.BufferGeometry();
      lg.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3));
      var lm = new T.LineBasicMaterial({ color: '#f2f2f2' });
      eigen.push(lm);
      var linie = new T.Line(lg, lm);
      linie.frustumCulled = false;
      szene.add(linie);
      leinen.push(linie);
    }
  }

  function kielBauen() {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(SPUR * 6 * 3), 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(SPUR * 6 * 4), 4).setUsage(T.DynamicDrawUsage));
    var idx = [];
    for (var i = 0; i < SPUR - 1; i++) for (var j = 0; j < 5; j++) { var a = i * 6 + j, d = a + 6; idx.push(a, a + 1, d + 1, a, d + 1, d); }
    g.setIndex(idx);
    var m = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
    eigen.push(m);
    kiel = new T.Mesh(g, m);
    kiel.frustumCulled = false;
    kiel.position.z = 0.15;
    szene.add(kiel);
  }

  function weicheTextur() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), v = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(0.5, 'rgba(255,255,255,0.55)'); v.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = v; g.fillRect(0, 0, 64, 64);
    var t = new T.CanvasTexture(c);
    eigen.push(t);
    return t;
  }
  function rauchUndSchlammBauen() {
    var tex = weicheTextur(), farbe = wet === WETTER.sturm ? '#8c8f92' : '#d4d4d4';
    for (var i = 0; i < 46; i++) {
      var sm = new T.SpriteMaterial({ map: tex, color: farbe, transparent: true, depthWrite: false, opacity: 0 });
      eigen.push(sm);
      var sp = new T.Sprite(sm);
      sp.visible = false;
      szene.add(sp);
      rauch.push({ sp: sp, t: 0, leben: 0 });
    }
    for (var k = 0; k < 14; k++) {
      var mm = new T.MeshBasicMaterial({ color: '#8a7650', map: tex, transparent: true, opacity: 0, depthWrite: false });
      eigen.push(mm);
      var sch = new T.Mesh(SCHEIBE, mm);
      sch.position.z = 0.25;
      sch.visible = false;
      szene.add(sch);
      schlamm.push({ m: sch, t: 0, leben: 0 });
    }
  }

  function schiffSetzen(w, z) {
    var v = w.werte, g = Math.atan2(z.vx, E.TEMPO), dx = Math.sin(g), dy = Math.cos(g), see = v.wetter === 'sturm' ? 1 : 0.35;
    schiff.position.set(z.x, z.y, Math.sin(uhr * 1.3) * 0.5 * see);
    schiff.rotation.set(-z.vx * 0.004 + Math.sin(uhr * 0.9) * 0.015 * see, 0, Math.PI / 2 - g);
    if (schiff.userData.radar) schiff.userData.radar.rotation.z = uhr * 2.5;
    // Schlepper vorn (zieht) und hinten (bremst, mit dem Heck zum Schiff)
    [[1, v.laenge / 2 + 34], [-1, -(v.laenge / 2 + 30)]].forEach(function (e, i) {
      var t = schlepper[i], vorn = e[0];
      t.position.set(z.x + dx * e[1], z.y + dy * e[1], Math.sin(uhr * 2 + i * 2) * 0.5 * see);
      t.rotation.z = Math.PI / 2 - g + (vorn > 0 ? 0 : Math.PI);
      var a = vorn * v.laenge / 2, p = leinen[i].geometry.attributes.position;
      p.setXYZ(0, z.x + dx * a, z.y + dy * a, 7);
      p.setXYZ(1, t.position.x - vorn * dx * 12, t.position.y - vorn * dy * 12, 3);
      p.needsUpdate = true;
    });
    return [dx, dy];
  }

  function kielwasser(w, z, dt, phase, rich) {
    var v = w.werte, dx = rich[0], dy = rich[1];
    spur.forEach(function (s) { s.a -= dt * 0.35; });
    while (spur.length && spur[spur.length - 1].a <= 0) spur.pop();
    var hx = z.x - dx * v.laenge / 2, hy = z.y - dy * v.laenge / 2, letzte = spur[0];
    if (phase !== 'start' && (!letzte || Math.hypot(hx - letzte.x, hy - letzte.y) > 3)) spur.unshift({ x: hx, y: hy, a: 1, qx: dy, qy: -dx });
    if (spur.length > SPUR) spur.length = SPUR;
    var pos = kiel.geometry.attributes.position, col = kiel.geometry.attributes.color;
    var auf = [-1, 0, 1, -1, 0, 1], alpha = [0, 0.6, 0.15, 0.15, 0.6, 0];
    spur.forEach(function (s, i) {
      var wq = v.breite * 0.4 + (1 - s.a) * 34;
      for (var j = 0; j < 6; j++) {
        var q = (j < 3 ? -wq : wq) + auf[j] * 6;
        pos.setXYZ(i * 6 + j, s.x + s.qx * q, s.y + s.qy * q, 0);
        col.setXYZW(i * 6 + j, 1, 1, 1, alpha[j] * s.a * 0.85);
      }
    });
    pos.needsUpdate = col.needsUpdate = true;
    kiel.geometry.setDrawRange(0, Math.max(0, spur.length - 1) * 30);
  }

  function rauchZeigen(dt, wind) {
    var quelle = schiff.userData.rauch;
    rauchUhr -= dt;
    if (quelle && rauchUhr <= 0) {
      rauchUhr = 0.09;
      var frei = rauch.filter(function (p) { return p.t >= p.leben; })[0];
      if (frei) {
        schiff.updateMatrixWorld();
        frei.sp.position.copy(schiff.localToWorld(quelle.clone()));
        frei.t = 0; frei.leben = 2.6; frei.vx = wind * 7; frei.sp.visible = true;
      }
    }
    rauch.forEach(function (p) {
      if (p.t >= p.leben) { p.sp.visible = false; return; }
      p.t += dt;
      p.sp.position.x += p.vx * dt; p.sp.position.z += 5 * dt;
      var gr = 6 + p.t * 9;
      p.sp.scale.set(gr, gr, 1);
      p.sp.material.opacity = 0.5 * (1 - p.t / p.leben);
    });
  }

  function schlammZeigen(w, z, dt) {
    if (z.kontakt > kontaktVorher || (z.kontakt > 0 && Math.random() < dt * 8)) {
      var frei = schlamm.filter(function (p) { return p.t >= p.leben; })[0];
      if (frei) {
        var y = z.y + (Math.random() - 0.5) * w.werte.laenge * 0.7;
        frei.m.position.x = z.x + z.seite * (w.werte.breite / 2 + 2);
        frei.m.position.y = y;
        frei.t = 0; frei.leben = 2.2; frei.m.visible = true;
      }
    }
    kontaktVorher = z.kontakt;
    schlamm.forEach(function (p) {
      if (p.t >= p.leben) { p.m.visible = false; return; }
      p.t += dt;
      var gr = 6 + p.t * 16;
      p.m.scale.set(gr, gr * 1.6, 1);
      p.m.material.opacity = 0.9 * (1 - p.t / p.leben);
    });
  }

  /* ---------- Kamera --------------------------------------------------------- */
  function kameraSetzen(w, z, info, dt) {
    var Lg = w.werte.laenge, hinten = 100 + Lg * 0.75, hoch = 80 + Lg * 0.55, vor = 180 + Lg * 0.4, k = Math.min(1, dt * 2.5);
    if (!kam) kam = { px: z.x, lx: z.x };
    kam.px += (z.x * 0.7 + w.mitte(z.y - hinten) * 0.3 - kam.px) * k;
    kam.lx += (z.x * 0.5 + w.mitte(z.y + vor) * 0.5 - kam.lx) * k;
    var pos = new T.Vector3(kam.px, z.y - hinten, hoch), ziel = new T.Vector3(kam.lx, z.y + vor, 0);
    if (info.phase === 'start') {   // Einflug: von der Seite hinter das Schiff
      var a = weich(info.start / 3.2);
      pos.lerp(new T.Vector3(z.x + 150 + Lg * 0.8, z.y + Lg * 0.3, 40 + Lg * 0.2), a);
      ziel.lerp(new T.Vector3(z.x, z.y, 10), a);
    }
    if (info.phase === 'ende') {   // nach dem Ziel schwenkt die Kamera zur Seite
      var e = weich(endeT / 4);
      pos.lerp(new T.Vector3(z.x - 180 - Lg, z.y + 140, 80 + Lg * 0.2), e);
      ziel.lerp(new T.Vector3(z.x, z.y + 40, 10), e);
    }
    if (info.wackeln > 0) { pos.x += (Math.random() - 0.5) * 7 * info.wackeln; pos.z += (Math.random() - 0.5) * 5 * info.wackeln; }
    kamera.position.copy(pos);
    kamera.lookAt(ziel);
    return Math.hypot(pos.x - z.x, pos.y - z.y, pos.z);
  }

  /* ---------- Start, Bild, Ende ----------------------------------------------- */
  function starten(canvas, w) {
    R3 = WT.Render3D && WT.Render3D.intern;
    E = WT.Emsfahrt;
    if (!R3 || !R3.schiffBauen || !WT.Werftplan || !WT.Render3D.bereit()) return false;
    try {
      renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true });
    } catch (e) {
      renderer = null;
      return false;
    }
    cv = canvas; breite = hoehe = 0; cache = {}; eigen = [];
    schlepper = []; leinen = []; tonnen = []; rotoren = []; zuschauer = []; spur = []; rauch = []; schlamm = [];
    uhr = 0; endeT = 0; kontaktVorher = 0; kam = null;
    wet = tageszeitWetter(WETTER[w.werte.wetter] || WETTER.wolkig);
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    szene = new T.Scene();
    szene.background = himmelBild();
    szene.fog = new T.Fog(wet.himmel, 1000, 5000);
    kamera = new T.PerspectiveCamera(50, 1, 2, 9000);
    kamera.up.set(0, 0, 1);
    szene.add(new T.HemisphereLight(wet.himmel, winter('#55663f', '#b8c0c6'), 1.3 * (1 - 0.7 * wet.dunkel)));
    sonne = new T.DirectionalLight(wet.sonnenFarbe, wet.sonne);
    sonne.castShadow = true;
    sonne.shadow.mapSize.set(2048, 2048);
    var ab = w.werte.laenge * 0.7 + 70, sc = sonne.shadow.camera;
    sc.left = sc.bottom = -ab; sc.right = sc.top = ab; sc.near = 1; sc.far = 1400;
    sonne.shadow.bias = -0.0006;
    szene.add(sonne, sonne.target);
    var r = E.zufallVon(w.werte.saat + 11), Y0 = -500, Y1 = w.ende + 1000;
    flussBauen(w, Y0, Y1);
    landBauen(w, r, Y0, Y1);
    tonnenBauen(w);
    schleuseBauen(w);
    brueckeBauen(w);
    sperrwerkBauen(w);
    zuschauerBauen(w, r);
    schiffBauen(w);
    lichterSammeln();
    kielBauen();
    rauchUndSchlammBauen();
    return true;
  }

  // Ein Bild. info: phase ('start' | 'fahrt' | 'ende'), start (Countdown), wackeln, dt, wind.
  // Gibt Schilder für Orte zurück, die emsfahrt.js als Text auf die 2D-Fläche schreibt.
  function zeichnen(w, z, info) {
    if (!renderer) return [];
    var dt = info.dt || 0;
    uhr += dt;
    if (info.phase === 'ende') endeT += dt;
    var bw = cv.clientWidth, bh = cv.clientHeight;
    if (bw !== breite || bh !== hoehe) {
      breite = bw; hoehe = bh;
      renderer.setSize(bw, bh, false);
      kamera.aspect = bw / Math.max(1, bh);
      kamera.updateProjectionMatrix();
    }
    var rich = schiffSetzen(w, z);
    kielwasser(w, z, dt, info.phase, rich);
    rauchZeigen(dt, info.wind || 0);
    schlammZeigen(w, z, dt);
    wellen.offset.set(uhr * 0.004 + (info.wind || 0) * uhr * 0.01, -uhr * 0.02);
    // Positionslichter und Kabinenfenster leuchten in der Dämmerung und nachts
    schiffsLichter.forEach(function (m) { m.emissiveIntensity = wet.dunkel > 0.35 ? (m.userData.fenster ? 1.2 : 3) : 0; });
    // Tonnen schaukeln und blinken
    var an = Math.sin(uhr * 3) > 0.55 ? 2.5 + wet.dunkel * 2 : 0;
    tonnen.lichter[0].emissiveIntensity = an;
    tonnen.lichter[1].emissiveIntensity = Math.sin(uhr * 3 + 1.6) > 0.55 ? 2.5 : 0;
    tonnen.forEach(function (t) { t.rotation.x = Math.sin(uhr * 1.7 + t.userData.p) * 0.08; t.position.z = Math.sin(uhr * 1.3 + t.userData.p) * 0.3 - 0.5; });
    rotoren.forEach(function (rt) { rt.rotation.y += rt.userData.tempo * dt; });
    // Zuschauer winken und hüpfen, wenn das Schiff vorbeikommt
    var art = winter('alltag', 'winter');
    zuschauer.forEach(function (p, i) {
      leute.setze(p.x, p.y, p.z, p.w, 4.8, WT.Menschen.person(2000 + i, art), Math.abs(p.y - z.y) < 350 ? 'jubeln' : 'stehen', uhr, i);
    });
    var modell = schiff.userData.modell;
    if (modell.userData.deck) {   // Passagiere auf dem Sonnendeck
      schiff.updateMatrixWorld(true);
      WT.Menschen.deckLeben(leute, modell.userData.deck, modell.matrixWorld, uhr, dt, { hell: 1 - wet.dunkel, nass: w.werte.wetter === 'regen' || w.werte.wetter === 'sturm', kalt: winter(false, true) }, 1000);
    }
    leute.fertig();
    var abstand = kameraSetzen(w, z, info, dt);
    szene.fog.near = Math.max(1, abstand + wet.nah);
    szene.fog.far = abstand + wet.fern;
    sonne.position.set(z.x - 320, z.y - 260, 460);
    sonne.target.position.set(z.x, z.y, 0);
    renderer.render(szene, kamera);
    // Ortsschilder
    var schilder = [], b = w.werte.engstellen;
    [[w.mitte(130) - b.schleuse / 2 - 40, 130, 14, 'Dockschleuse Papenburg'],
      [w.mitte(w.bruecke) - b.bruecke / 2 - 50, w.bruecke, 26, 'Friesenbrücke (Weener)'],
      [w.mitte(w.ende) - b.sperrwerk / 2 - 60, w.ende, 46, 'Emssperrwerk Gandersum']].forEach(function (s) {
      if (Math.abs(s[1] - z.y) > 900) return;
      var p = new T.Vector3(s[0], s[1], s[2]).project(kamera);
      if (p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05) schilder.push({ text: s[3], x: (p.x + 1) / 2 * breite, y: (1 - p.y) / 2 * hoehe });
    });
    return schilder;
  }

  function schliessen() {
    if (!renderer) return;
    szene.traverse(function (o) {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.geteilt) o.geometry.dispose();
    });
    eigen.forEach(function (x) { x.dispose(); });
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null; szene = null; schiff = null; eigen = []; cache = {};
  }

  WT.Emsfahrt3D = { starten: starten, zeichnen: zeichnen, schliessen: schliessen };
})(typeof window !== 'undefined' ? window : globalThis);
