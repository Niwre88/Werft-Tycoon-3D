/* ==========================================================================
   Werft-Tycoon – 3D-Ansicht mit Three.js (lib/three.js). Liest nur den
   Spielstand. Die Maße der Werft kommen aus werftplan.js
   (WT.Werftplan.welt).
   Funken, Rauch, Texte, Lichtschein und Regen zeichnet render.js weiter auf
   der 2D-Fläche, die über dem 3D-Bild liegt. Dafür rechnet bild() einen
   3D-Punkt in Bildpunkte der 2D-Fläche um.

   Koordinaten wie im Werftplan: x von den Hallen zum Wasser, y quer
   dazu, z nach oben. Three.js rechnet andersherum (rechtshändig), darum wird
   y beim Übergeben gespiegelt: Welt (x, y, z) = Three.js (x, -y, z).
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T) return;   // ohne lib/three.js gibt es keine 3D-Ansicht

  var I, M;                                  // Hilfen aus render.js, Maße aus werftplan.js
  var renderer = null, welt3, kamera, cv3, cv2, fehler = false;
  var breite = 0, hoehe = 0, FOV = 38;
  var EINHEIT = new T.BoxGeometry(1, 1, 1), EBENE = new T.PlaneGeometry(1, 1);
  var KUGEL = new T.IcosahedronGeometry(1, 1);
  var KUGEL_GLATT = new T.SphereGeometry(1, 28, 18);
  KUGEL_GLATT.rotateX(Math.PI / 2);
  KUGEL_GLATT.userData.geteilt = true;
  [EINHEIT, EBENE, KUGEL].forEach(function (g) { g.userData.geteilt = true; });   // werden nie freigegeben
  var licht = {}, himmel = {}, wasserMat, wellen, wellenZeit = { value: 0 };
  var fluter = null, hallenBlink = new T.MeshStandardMaterial({ color: '#5a1a10', emissive: '#ff3c28', emissiveIntensity: 0 });
  var hallenGruppe = null, hallenStand = '', hallen = [], kraene = [], lagerGruppe = null, lagerStand = -1;
  var festeZonen = [], hallenZonen = [], zonen = [];
  var ortGruppe = null, ortStand = -1, ortZonen = [], rotoren = [];
  var schiffe = {}, geister = [], modelle = {}, schlepperPool = [], lotsenPool = [], repSchiff = {};
  var deckSchiffe = [];                      // Schiffe mit Leuten auf dem Sonnendeck (menschen.js)
  var imDock = [], amKai = [];               // Schiffe dieses Bilds, für Gerüste und Leute (render-3d-leben.js)
  var nachtMats = [], lampenMats = [], lampen = [], nachtLichter = [];   // Lampen: Orte für den Lichtschein
  // Ebbe und Flut auf der Ems (Spielwerte): Wasserstand schwankt um hub, eine Tide dauert dauer Sekunden Spielzeit
  var GEZEIT = { hub: 3, dauer: 31 }, wasserTeile = [];
  var E = WT.Effekte3D;                      // render-3d-effekte.js: Spiegelung, Rauch, Lichtkegel, gemeinsame Werte
  function gezeit() { return zt ? Math.sin(zt.animT / GEZEIT.dauer * 2 * Math.PI) * GEZEIT.hub : 0; }
  var winter = false, nass = false, saison = '', hell = 1, zt = null, letzteAnimT = 0, umgebungUhr = 0;
  var markiert = null, marke, warnung, stoerZiel = null;

  /* ---------- Bausteine ---------------------------------------------------- */
  function V(x, y, z) { return new T.Vector3(x, -y, z || 0); }
  function setzen(o, ziel, schatten) {
    o.castShadow = schatten !== false;
    o.receiveShadow = true;
    if (ziel) ziel.add(o);
    return o;
  }
  var matCache = {};
  function mat(farbe, extra) {
    var key = farbe + JSON.stringify(extra || {});
    if (!matCache[key]) matCache[key] = new T.MeshStandardMaterial(Object.assign({ color: farbe, roughness: 0.85 }, extra || {}));
    return matCache[key];
  }
  // Gebrauchsspuren für Stahl und Beton (Hallen, Kräne, Kaimauer, Pier): Rostfahnen laufen senkrecht herab,
  // unten Schmutz, dazu ungleichmäßige Flecken. Nach Weltkoordinaten, passt also auf jede Größe.
  function verwittern(m) {
    var vorher = m.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      if (vorher) vorher.call(m, sh, r);
      sh.uniforms.rostBild = { value: bodenBild('beton') };
      sh.vertexShader = 'varying vec3 vRost;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvRost = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform sampler2D rostBild;\nvarying vec3 vRost;\n' + sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float rSpur = texture2D(rostBild, vec2((vRost.x - vRost.y) * 0.031, vRost.z * 0.0021)).r;',
        'float rFleck = texture2D(rostBild, vec2(vRost.x * 0.0047 + vRost.z * 0.002, vRost.y * 0.0047 + 0.3)).g;',
        'float rost = smoothstep(0.58, 0.8, rSpur) * smoothstep(0.35, 0.7, rFleck);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.085, 0.035), rost * 0.6);',
        'diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(7.0, 0.0, vRost.z) * (0.5 + rFleck);',
        'diffuseColor.rgb *= 0.9 + 0.2 * rFleck;'
      ].join('\n'));
    };
    m.customProgramCacheKey = function () { return 'rost' + (vorher ? '+' : ''); };
    return m;
  }
  function altMat(farbe, extra) { var key = 'alt|' + farbe + JSON.stringify(extra || {}); return matCache[key] || (matCache[key] = verwittern(new T.MeshStandardMaterial(Object.assign({ color: farbe, roughness: 0.85 }, extra || {})))); }
  // Material, das im Winter weiß und bei Nässe dunkler wird. art: Körnung des Bodens (siehe bodenMat)
  var jahresListe = [];
  // glanz: bei Regen nass glänzend (Straßen, Dächer, Decks)
  function jahresMat(sommer, schnee, regen, art, glanz) {
    var m = new T.MeshStandardMaterial({ color: sommer, roughness: 0.95, side: T.DoubleSide });
    jahresListe.push({ m: m, f: [sommer, schnee || '#e6ecef', regen], glanz: glanz });
    if (art) bodenMat(m, art);
    return m;
  }

  /* ---------- Bodenkörnung: Gras, Beton, Teer, Acker ------------------------ */
  // Kachelbares Graubild 256×256. Rot: feine Körnung der Art, Grün: weiche große Flecken.
  var bodenBilder = {};
  function bodenBild(art) {
    if (bodenBilder[art]) return bodenBilder[art];
    var n = 256, c = document.createElement('canvas');
    c.width = c.height = n;
    var g = c.getContext('2d'), b = g.createImageData(n, n);
    function gitter(f, saat) {   // Wertrauschen, das sich am Rand wiederholt
      return function (x, y) {
        var u = x / n * f, v = y / n * f, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
        function w(a, b) { return zufall(((a % f) + f) % f * 131 + ((b % f) + f) % f * 17 + saat * 977); }
        fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv);
        return (w(i, j) * (1 - fu) + w(i + 1, j) * fu) * (1 - fv) + (w(i, j + 1) * (1 - fu) + w(i + 1, j + 1) * fu) * fv;
      };
    }
    var stufen = [gitter(4, 1), gitter(8, 2), gitter(16, 3), gitter(32, 4), gitter(64, 5)];
    function wolke(x, y, ab) {   // mehrere Größen übereinander, Ergebnis 0..1
      var s = 0, gew = 0, k = 0.5;
      for (var o = ab; o < stufen.length; o++) { s += stufen[o](x, y) * k; gew += k; k *= 0.6; }
      return s / gew;
    }
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        var fein = zufall(x * 7.3 + y * 311.1 + art.length) - 0.5, grob = wolke(x, y, 0), v;
        if (art === 'gras' || art === 'rasen') {
          v = 0.5 + (wolke(x, y, 2) - 0.5) * 0.7 + fein * 0.22;
          if (art === 'rasen') v += Math.floor(x / 32) % 2 ? 0.05 : -0.05;   // gemähte Bahnen
        } else if (art === 'beton') {
          v = 0.53 + (wolke(x, y, 1) - 0.5) * 0.3 + fein * 0.08;
          if (x % 64 < 2 || y % 64 < 2) v -= 0.16;                          // Fugen zwischen den Platten
          if (wolke(x + 91, y + 37, 1) > 0.68) v -= 0.08;                   // Flecken
        } else if (art === 'teer') {
          v = 0.5 + fein * 0.3 + (wolke(x, y, 3) - 0.5) * 0.2;
        } else {   // acker / feld: Reihen
          v = 0.5 + Math.sin(y / n * Math.PI * 2 * 24) * 0.1 + (wolke(x, y, 2) - 0.5) * 0.4 + fein * 0.12;
        }
        var i = (y * n + x) * 4;
        b.data[i] = I.klemm(v, 0, 1) * 255;
        b.data[i + 1] = grob * 255;
        b.data[i + 2] = 0;
        b.data[i + 3] = 255;
      }
    }
    g.putImageData(b, 0, 0);
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    return (bodenBilder[art] = t);
  }
  // Legt die Körnung nach Weltkoordinaten auf (so passt sie auf jede Fläche, egal wie groß)
  var KORN_GROESSE = { gras: 34, rasen: 26, beton: 40, teer: 18, acker: 30, feld: 60 };
  function weltKorn(m, bild, name, code) {
    m.onBeforeCompile = function (sh) {
      sh.uniforms.kornBild = { value: bild() };
      sh.vertexShader = 'varying vec2 vWelt;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvWelt = (modelMatrix * vec4(transformed, 1.0)).xy;');
      sh.fragmentShader = 'uniform sampler2D kornBild;\nvarying vec2 vWelt;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + code);
    };
    m.customProgramCacheKey = function () { return name; };
  }
  function bodenMat(m, art) {
    var gr = KORN_GROESSE[art].toFixed(1);
    weltKorn(m, function () { return bodenBild(art === 'feld' ? 'acker' : art); }, 'boden-' + art,
      'float korn = texture2D(kornBild, vWelt / ' + gr + ').r;\n' +
      'float flecken = texture2D(kornBild, vWelt / (' + gr + ' * 29.3) + 0.37).g;\n' +
      'diffuseColor.rgb *= (0.62 + 0.76 * korn) * (0.8 + 0.4 * flecken);' + (art === 'gras' || art === 'rasen' ?
      // Wiese: trockene, gelbliche Stellen und sattere Mulden (nur wenn sie grün ist, also nicht bei Schnee)
      '\nfloat gruen = clamp((diffuseColor.g - diffuseColor.b) * 5.0, 0.0, 1.0);' +
      '\nfloat trocken = texture2D(kornBild, vWelt / (' + gr + ' * 9.7) + 0.71).g;' +
      '\nfloat satt = texture2D(kornBild, vWelt / (' + gr + ' * 3.1) + 0.13).g;' +
      '\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.22, 1.1, 0.7), smoothstep(0.48, 0.78, trocken) * 0.75 * gruen);' +
      '\ndiffuseColor.rgb *= mix(1.0, mix(0.86, 1.07, smoothstep(0.3, 0.7, satt)), gruen);' : '') +
      (art === 'gras' || art === 'feld' ?   // Windwellen über Wiese und Feld (helle Bahnen, die mit dem Wind wandern)
      '\nfloat welle = sin(dot(vWelt, vec2(0.021, 0.013)) - weltWerte.y * (0.6 + 0.5 * weltWerte.z) + flecken * 4.0);' +
      '\ndiffuseColor.rgb *= 1.0 + 0.055 * min(weltWerte.z, 2.0) * welle * clamp((diffuseColor.g - diffuseColor.b) * 6.0, 0.0, 1.0);' : ''));
    if (art !== 'beton' && art !== 'teer') return;
    // Pfützen auf Beton und Teer: bei Regen glatt und dunkel (spiegeln den Himmel), trocknen langsam ab
    var korn = m.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      korn(sh, r);
      sh.uniforms.pfuetzen = pfuetzen;
      sh.fragmentShader = 'uniform float pfuetzen;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', [
        '#include <roughnessmap_fragment>',
        'float pf = smoothstep(0.5, 0.56, texture2D(kornBild, vWelt / (' + gr + ' * 9.0) + 0.53).g) * pfuetzen;',
        'roughnessFactor = mix(roughnessFactor, 0.03, pf);',
        'diffuseColor.rgb *= 1.0 - 0.62 * pf;'
      ].join('\n'));
    };
  }
  var pfuetzen = { value: 0 };
  function jahreszeit() {
    jahresListe.forEach(function (e) {
      var sf = e.m.userData.saison && e.m.userData.saison[saison];
      e.m.color.set(winter ? e.f[1] : (nass && e.f[2]) || sf || e.f[0]);
      if (e.glanz) e.m.roughness = nass && !winter ? 0.32 : 0.95;
    });
  }
  var BM = {
    wiese: jahresMat('#6a8150', '#dfe6ea', null, 'gras'), beton: jahresMat('#9a9b98', '#dde3e7', '#767876', 'beton', true),
    teer: jahresMat('#55585b', '#c3cad0', '#3f4245', 'teer', true), rasen: jahresMat('#708a4f', '#e8eef1', null, 'rasen'),
    acker: jahresMat('#86754d', '#e3e8eb', null, 'acker'), garten: jahresMat('#68844a', '#e8eef1', null, 'gras'),
    deich: jahresMat('#6a844c', '#e3e9ec', null, 'gras'),
    hecke: jahresMat('#3f6236', '#e8eef1'), krone: jahresMat('#557a3e', '#e3e9ec'), nadel: jahresMat('#2f4a32', '#d5dde0'),
    erde: jahresMat('#857358', '#dfe4e6', null, 'acker')
  };
  var GLAS = new T.MeshStandardMaterial({ color: '#e9eef2', transparent: true, opacity: 0.13, depthWrite: false, side: T.DoubleSide, roughness: 0.3 });

  /* ---------- Abgerundete Kanten ------------------------------------------
     Jeder Kasten bekommt eine eigene Form mit runden Kanten und Ecken. Der Radius gilt in
     Weltmaßen (kleine Teile kaum, große deutlich), die Form liegt aber im Einheitswürfel,
     damit der Körper wie bisher über scale auf seine Größe kommt. Je Größe einmal gerechnet. */
  var RUND = { anteil: 0.16, max: 1.6, min: 0.07 };
  var rundCache = {};
  // Bilder an allen vier Seiten aufrecht (oben = z), damit Fenster nicht liegen; c = Punkt im Einheitswürfel
  function gebUV(uv, i, c, nx, ny) {
    if (Math.abs(nx) > 0.5) uv.setXY(i, (nx > 0 ? c[1] : -c[1]) + 0.5, c[2] + 0.5);
    else if (Math.abs(ny) > 0.5) uv.setXY(i, (ny > 0 ? -c[0] : c[0]) + 0.5, c[2] + 0.5);
  }
  // Bildkoordinaten wie bei BoxGeometry, aber aus der fertigen (gerundeten) Lage q: [Achse u, Richtung u, Achse v, Richtung v]
  var BOX_UV = { px: [2, -1, 1, -1], nx: [2, 1, 1, -1], py: [0, 1, 2, 1], ny: [0, 1, 2, -1], pz: [0, 1, 1, -1], nz: [0, -1, 1, -1] };
  function boxUV(uv, i, q, nx, ny, nz) {
    var f = Math.abs(nx) > 0.5 ? (nx > 0 ? 'px' : 'nx') : Math.abs(ny) > 0.5 ? (ny > 0 ? 'py' : 'ny') : (nz > 0 ? 'pz' : 'nz'), b = BOX_UV[f];
    uv.setXY(i, b[1] * q[b[0]] + 0.5, 0.5 - b[3] * q[b[2]]);
  }
  function rundForm(sx, sy, sz, fuerGebaeude) {
    var r = Math.min(RUND.max, RUND.anteil * Math.min(sx, sy, sz));
    if (r < RUND.min) return fuerGebaeude ? GEB_GEO : EINHEIT;
    var key = sx.toFixed(1) + '|' + sy.toFixed(1) + '|' + sz.toFixed(1) + (fuerGebaeude ? 'g' : '');
    if (rundCache[key]) return rundCache[key];
    // Würfel mit drei Feldern je Kante: Rand, Fläche, Rand. Die Randpunkte wandern auf die Rundung.
    var g = new T.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    var gr = [sx, sy, sz], c = [0, 0, 0], d = new T.Vector3(), basis = [0, 0, 0];
    for (var i = 0; i < p.count; i++) {
      c[0] = p.getX(i); c[1] = p.getY(i); c[2] = p.getZ(i);
      var rich = [0, 0, 0], fx = n.getX(i), fy = n.getY(i), fz = n.getZ(i);
      for (var a = 0; a < 3; a++) {
        var k = Math.round((c[a] + 0.5) * 3), vz = k < 2 ? -1 : 1;   // k: 0 Kante, 1/2 innen, 3 Kante
        basis[a] = vz * (gr[a] / 2 - r);
        if (k === 0 || k === 3) rich[a] = vz;
      }
      d.set(rich[0], rich[1], rich[2]).normalize();
      c[0] = (basis[0] + d.x * r) / sx; c[1] = (basis[1] + d.y * r) / sy; c[2] = (basis[2] + d.z * r) / sz;
      p.setXYZ(i, c[0], c[1], c[2]);
      if (fuerGebaeude) gebUV(uv, i, c, fx, fy); else boxUV(uv, i, c, fx, fy, fz);
      // Normale so ablegen, dass sie nach dem Strecken (scale) wieder senkrecht auf der Rundung steht
      n.setXYZ(i, d.x * sx, d.y * sy, d.z * sz);
      d.fromBufferAttribute(n, i).normalize();
      n.setXYZ(i, d.x, d.y, d.z);
    }
    g.userData.geteilt = true;
    return (rundCache[key] = g);
  }

  function kasten(x0, y0, z0, x1, y1, z1, m, ziel) {
    var sx = Math.max(0.05, x1 - x0), sy = Math.max(0.05, y1 - y0), sz = Math.max(0.05, z1 - z0);
    var k = new T.Mesh(m === GLAS ? EINHEIT : rundForm(sx, sy, sz), m);
    k.scale.set(sx, sy, sz);
    k.position.set((x0 + x1) / 2, -(y0 + y1) / 2, (z0 + z1) / 2);
    return setzen(k, ziel, m !== GLAS);
  }
  function platte(x0, y0, x1, y1, z, m, ziel) {
    var p = new T.Mesh(EBENE, m);
    p.scale.set(x1 - x0, y1 - y0, 1);
    p.position.set((x0 + x1) / 2, -(y0 + y1) / 2, z);
    return setzen(p, ziel, false);
  }
  var geoCache = {};
  function walze(x, y, z0, z1, r, m, ziel) {   // stehender Zylinder
    var key = r + '|' + (z1 - z0);
    if (!geoCache[key]) { geoCache[key] = rundWalze(r, z1 - z0, r > 5 ? 28 : 10); geoCache[key].rotateX(Math.PI / 2); geoCache[key].userData.geteilt = true; }
    var w = new T.Mesh(geoCache[key], m);
    w.position.set(x, -y, (z0 + z1) / 2);
    return setzen(w, ziel);
  }
  // Zylinder mit gerundeter Ober- und Unterkante: Profil (Achse → Rand → Rundung → Wand …) um die Achse gedreht
  function rundWalze(r, h, segmente) {
    var c = Math.min(RUND.max, RUND.anteil * Math.min(2 * r, h), r * 0.5);
    if (c < RUND.min) return new T.CylinderGeometry(r, r, h, segmente);
    var profil = [new T.Vector2(0, -h / 2)];
    for (var s = 0; s <= 3; s++) { var w = s / 3 * Math.PI / 2; profil.push(new T.Vector2(r - c + Math.sin(w) * c, -h / 2 + c - Math.cos(w) * c)); }
    for (s = 0; s <= 3; s++) { w = s / 3 * Math.PI / 2; profil.push(new T.Vector2(r - c + Math.cos(w) * c, h / 2 - c + Math.sin(w) * c)); }
    profil.push(new T.Vector2(0, h / 2));
    return new T.LatheGeometry(profil, segmente);
  }
  // Körper mit gleichem Querschnitt, z. B. Deich oder Satteldach. punkte: [[quer, z], ...].
  // achse 'x': quer ist y, der Körper läuft von x = von bis x = bis; achse 'y': quer ist x.
  // Die Ecken des Querschnitts werden gerundet, die Stirnseiten bekommen eine Fase; danach glättet glaetten() die Übergänge.
  function prisma(punkte, achse, von, bis, m, ziel) {
    var qs = punkte.map(function (p) { return p[0]; }), zs = punkte.map(function (p) { return p[1]; });
    var mass = Math.min(Math.max.apply(null, qs) - Math.min.apply(null, qs), Math.max.apply(null, zs) - Math.min.apply(null, zs));
    var tiefe = bis - von, r = Math.min(RUND.max * 0.75, RUND.anteil * Math.min(mass, tiefe));
    if (m === GLAS || r < 0.12) r = 0;
    var form = new T.Shape((r ? abrunden(punkte, r) : punkte).map(function (p) { return new T.Vector2(achse === 'x' ? -p[0] : p[0], p[1]); }));
    var g = new T.ExtrudeGeometry(form, r ? { depth: tiefe - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: 2 }
      : { depth: tiefe, bevelEnabled: false });
    if (r) { g.translate(0, 0, r); glaetten(g, 50); }
    var mt = new T.Matrix4();
    if (achse === 'x') mt.set(0, 0, 1, von, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
    else mt.set(1, 0, 0, 0, 0, 0, -1, -von, 0, 1, 0, 0, 0, 0, 0, 1);
    g.applyMatrix4(mt);
    return setzen(new T.Mesh(g, m), ziel, m !== GLAS);
  }
  // Ecken eines geschlossenen Linienzugs [[a, b], ...] durch kurze Bögen ersetzen (höchstens bis zur halben Kante)
  function abrunden(punkte, r) {
    var aus = [], n = punkte.length, SCHRITTE = 3;
    for (var i = 0; i < n; i++) {
      var p = punkte[i], v = punkte[(i + n - 1) % n], w = punkte[(i + 1) % n];
      var l1 = Math.hypot(v[0] - p[0], v[1] - p[1]), l2 = Math.hypot(w[0] - p[0], w[1] - p[1]), rr = Math.min(r, l1 * 0.45, l2 * 0.45);
      var a = [p[0] + (v[0] - p[0]) / l1 * rr, p[1] + (v[1] - p[1]) / l1 * rr], b = [p[0] + (w[0] - p[0]) / l2 * rr, p[1] + (w[1] - p[1]) / l2 * rr];
      for (var s = 0; s <= SCHRITTE; s++) {   // quadratische Kurve a → b mit der Ecke als Stützpunkt
        var t = s / SCHRITTE, u = 1 - t;
        aus.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]);
      }
    }
    return aus;
  }
  // Normalen weich rechnen: an gleicher Stelle werden die Flächen gemittelt, die weniger als grad voneinander abweichen.
  // Stärkere Knicke bleiben scharf. Für Körper ohne Index (z. B. ExtrudeGeometry).
  function glaetten(g, grad) {
    var p = g.attributes.position, anz = p.count, grenze = Math.cos(grad * Math.PI / 180), i, j, k;
    var q = new Int32Array(anz * 3), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (i = 0; i < anz; i++) {
      q[i * 3] = Math.round(p.getX(i) * 50); q[i * 3 + 1] = Math.round(p.getY(i) * 50); q[i * 3 + 2] = Math.round(p.getZ(i) * 50);
      for (k = 0; k < 3; k++) { min[k] = Math.min(min[k], q[i * 3 + k]); max[k] = Math.max(max[k], q[i * 3 + k]); }
    }
    // Flächennormale je Ecke (Länge = doppelte Fläche, größere Flächen zählen mehr) und ihre Länge
    var fn = new Float32Array(anz * 3), lang = new Float32Array(anz), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    for (i = 0; i < anz; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      c.sub(b); a.sub(b); c.cross(a);
      for (k = i; k < i + 3; k++) { fn[k * 3] = c.x; fn[k * 3 + 1] = c.y; fn[k * 3 + 2] = c.z; lang[k] = c.length(); }
    }
    // Ecken am gleichen Ort verketten: erste je Ort in orte, dann immer weiter[i] (-1 = Ende)
    var nx = max[0] - min[0] + 1, ny = max[1] - min[1] + 1, orte = new Map(), weiter = new Int32Array(anz), ort = new Float64Array(anz);
    for (i = 0; i < anz; i++) {
      ort[i] = q[i * 3] - min[0] + nx * (q[i * 3 + 1] - min[1] + ny * (q[i * 3 + 2] - min[2]));
      var erste = orte.get(ort[i]);
      weiter[i] = erste === undefined ? -1 : erste;
      orte.set(ort[i], i);
    }
    var nor = new Float32Array(anz * 3);
    for (i = 0; i < anz; i++) {
      var x = fn[i * 3], y = fn[i * 3 + 1], z = fn[i * 3 + 2], sx = 0, sy = 0, sz = 0;
      for (j = orte.get(ort[i]); j >= 0; j = weiter[j]) {
        var u = fn[j * 3], v = fn[j * 3 + 1], w = fn[j * 3 + 2];
        if (lang[i] * lang[j] > 0 && x * u + y * v + z * w >= grenze * lang[i] * lang[j]) { sx += u; sy += v; sz += w; }
      }
      c.set(sx, sy, sz).normalize();
      nor[i * 3] = c.x; nor[i * 3 + 1] = c.y; nor[i * 3 + 2] = c.z;
    }
    g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    return g;
  }
  // Ebene Fläche mit rechteckigen Löchern (für die Dockgruben)
  function flaeche(x0, y0, x1, y1, loecher, z, m, ziel) {
    function ring(a, b, c, d) { return [new T.Vector2(a, -b), new T.Vector2(c, -b), new T.Vector2(c, -d), new T.Vector2(a, -d)]; }
    var f = new T.Shape(ring(x0, y0, x1, y1));
    loecher.forEach(function (r) {
      if (r[0] > x0 && r[2] < x1 && r[1] > y0 && r[3] < y1) f.holes.push(new T.Path(ring(r[0], r[1], r[2], r[3])));
    });
    var mesh = new T.Mesh(new T.ShapeGeometry(f), m);
    mesh.position.z = z;
    return setzen(mesh, ziel, false);
  }
  // Laubbaum aus drei Kronenballen (Farbe je Baum etwas anders)
  var KRONEN = [BM.krone, jahresMat('#47693a', '#e3e9ec'), jahresMat('#6d8946', '#e3e9ec')];
  [['#6f9a45', '#b8772f'], ['#5e8a3e', '#9a5a2a'], ['#86a552', '#c99a3a']].forEach(function (f, i) { KRONEN[i].userData.saison = { fruehling: f[0], herbst: f[1] }; });
  BM.hecke.userData.saison = { herbst: '#7a6a34' };
  BM.wiese.userData.saison = { herbst: '#71784a' };
  // Wind: Kronen wiegen sich (oben mehr als unten), jeder Baum etwas anders, in Böen stärker
  function windMat(m) {
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  vec3 mitte = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '#else',
        '  vec3 mitte = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '#endif',
        'float boe = 0.6 + 0.4 * sin(weltWerte.y * 0.37 + mitte.x * 0.004 + mitte.y * 0.003);',
        'float wiegen = sin(weltWerte.y * 1.3 + mitte.x * 0.031 + mitte.y * 0.021) + 0.35 * sin(weltWerte.y * 3.1 + mitte.y * 0.05);',
        'transformed.xy += vec2(0.8, 0.5) * wiegen * 0.045 * weltWerte.z * boe * clamp(transformed.z + 0.7, 0.0, 1.7);'
      ].join('\n'));
    };
    m.customProgramCacheKey = function () { return 'wind'; };
  }
  KRONEN.concat([BM.nadel, BM.hecke]).forEach(windMat);
  function baum(x, y, gr, ziel) {
    var m = KRONEN[Math.floor(zufall(x * 3.1 + y * 0.7) * 3)];
    walze(x, y, 0, gr * 1.1, gr * 0.1, mat('#5a4636'), ziel);
    [[0, 0, 1.5, 0.72, 0.8], [0.4, 0.25, 1.15, 0.5, 0.55], [-0.35, -0.3, 1.2, 0.5, 0.55]].forEach(function (b) {
      var k = setzen(new T.Mesh(KUGEL, m), ziel);
      k.scale.set(gr * b[3], gr * b[3], gr * b[4]);
      k.position.set(x + b[0] * gr, -y - b[1] * gr, gr * b[2]);
    });
  }

  /* ---------- Landschaft rund um Werft und Ort: Felder, Hecken, Wäldchen ----- */
  var feldMats = {};
  function feldMat(farbe) {
    if (!feldMats[farbe]) {
      feldMats[farbe] = jahresMat(farbe, '#e3e8eb', null, 'feld');
      feldMats[farbe].userData.saison = FELD_SAISON[farbe];
    }
    return feldMats[farbe];
  }
  var feldFarben = ['#7d9452', '#a19c58', '#86704b', '#6c8a4b', '#ad9f62', '#748c48'];
  // Advent (KW 48 bis KW 1): Lichterketten, Tannen auf den Kränen und am Haus der Reedereien.
  // Die Teile sind immer gebaut, sichtbar schaltet sie nur das Material (adventSchalten).
  var ADVENT_MAT = null;
  function adventMat() {
    if (!ADVENT_MAT) ADVENT_MAT = {
      licht: new T.MeshBasicMaterial({ color: new T.Color('#ffcf6a').multiplyScalar(4) }),   // hell genug für den Lichtschein
      tanne: new T.MeshStandardMaterial({ color: '#1f4a2c', roughness: 0.9 }),
      kugel: new T.MeshBasicMaterial({ color: new T.Color('#ff5a4a').multiplyScalar(3) })
    };
    return ADVENT_MAT;
  }
  function tanne(x, y, z, h, ziel) {
    var A = adventMat(), g = new T.Group();
    g.position.set(x, -y, z);
    [[0, 0.5, 0.42], [0.3, 0.8, 0.32], [0.58, 1, 0.22]].forEach(function (st) {
      var k = new T.Mesh(new T.ConeGeometry(h * st[2], h * (st[1] - st[0]) * 1.4, 8), A.tanne);
      k.rotation.x = Math.PI / 2; k.position.z = h * (st[0] + (st[1] - st[0]) * 0.7);
      g.add(k);
    });
    for (var i = 0; i < 14; i++) {   // Lichter in einer Spirale, oben ein Stern
      var t = i / 14, w = i * 2.4, r = h * 0.4 * (1 - t) + 0.6;
      var l = new T.Mesh(KUGEL, i % 3 ? A.licht : A.kugel);
      l.scale.setScalar(h * 0.035 + 0.25);
      l.position.set(Math.cos(w) * r, Math.sin(w) * r, h * (0.12 + t * 0.85));
      g.add(l);
    }
    var stern = new T.Mesh(KUGEL, A.licht);
    stern.scale.setScalar(h * 0.07 + 0.4); stern.position.z = h * 1.04;
    g.add(stern);
    g.traverse(function (o) { o.castShadow = false; });
    if (ziel) ziel.add(g);
    return g;
  }
  var adventAn = null;
  function adventZeit(s) { var kw = WT.Logic.kalender(s.woche).kw; return kw >= 48 || kw <= 1; }
  function adventSchalten(s) {
    var an = adventZeit(s);
    if (an === adventAn) return;
    adventAn = an;
    var A = adventMat();
    A.licht.visible = A.tanne.visible = A.kugel.visible = an;
  }
  // Silvester: in KW 52 und KW 1 steigen nachts Raketen über der Ems auf
  function silvester(s, dt) {
    var kw = WT.Logic.kalender(s.woche).kw;
    if ((kw !== 52 && kw !== 1) || hell > 0.45 || !(dt > 0) || Math.random() > dt * 3) return;
    var q = bild(950 + Math.random() * 450, -350 + Math.random() * 700, 160 + Math.random() * 160);   // über der Ems vor dem Pier
    if (q) I.feuerwerk(q[0], q[1]);
  }

  // Regenbogen nach dem Regen: ein Bogen gegenüber der Kamera, blendet sich ein und langsam wieder aus
  var bogen = null, bogenZeit = 0, wetterVorher = null;
  function regenbogen(s, dt) {
    if (!bogen) {
      var geo = new T.RingGeometry(2300, 2700, 96, 1, 0, Math.PI);
      bogen = new T.Mesh(geo, new T.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending,
        uniforms: { staerke: { value: 0 } },
        vertexShader: 'varying vec2 vP; varying float vHoch; void main() { vP = position.xy; vHoch = (modelMatrix * vec4(position, 1.0)).z;' +
          ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float staerke; varying vec2 vP; varying float vHoch;' +
          'void main() { float t = clamp((length(vP) - 2300.0) / 400.0, 0.0, 1.0);' +
          ' vec3 f = clamp(abs(mod(t * 0.8 * 6.0 + vec3(4.0, 2.0, 0.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);' +
          ' float rand = smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.8, t) * smoothstep(0.0, 900.0, vHoch);' +   // steht im Regen hinter dem Horizont, nie vor dem Wasser
          ' gl_FragColor = vec4(f * staerke * rand * 0.55, 1.0); }'
      }));
      bogen.rotation.x = Math.PI / 2;   // aufrecht stellen
      bogen.renderOrder = -1;
      welt3.add(bogen);
    }
    var trocken = s.wetter === 'sonnig' || s.wetter === 'wolkig';
    if (wetterVorher && (wetterVorher === 'regen' || wetterVorher === 'sturm') && trocken && hell > 0.55) bogenZeit = 30;
    if (!trocken) bogenZeit = Math.min(bogenZeit, 3);   // regnet es wieder, verblasst er
    wetterVorher = s.wetter;
    bogenZeit = Math.max(0, bogenZeit - (dt || 0));
    var st = Math.min(1, bogenZeit / 6, (30 - bogenZeit) / 3) * I.klemm((hell - 0.4) * 3, 0, 1);
    bogen.visible = st > 0.01;
    if (!bogen.visible) return;
    bogen.material.uniforms.staerke.value = st;
    var az = kam.az + Math.PI, ziel = new T.Vector3(kam.x + Math.cos(az) * 14000, -kam.y + Math.sin(az) * 14000, -1400);
    bogen.position.copy(ziel);
    bogen.scale.setScalar(2.7);
    bogen.rotation.set(Math.PI / 2, kam.az + Math.PI / 2, 0, 'ZXY');
  }

  // Jahreszeiten (KW aus dem Spielkalender, Schnee kommt vom Wetter): Raps blüht im Frühling, im Herbst
  // sind die Felder abgeerntet und gepflügt und das Laub färbt sich
  var SAISON = { fruehling: [16, 21], herbst: [40, 47] };
  var FELD_SAISON = {
    '#a19c58': { fruehling: '#e8d12a', herbst: '#7a6446' }, '#ad9f62': { fruehling: '#9bb35a', herbst: '#a88a52' },
    '#7d9452': { herbst: '#8a7a4c' }, '#748c48': { fruehling: '#dcc62c', herbst: '#6f5c40' }
  };
  function saisonVon(s) {
    var kw = WT.Logic.kalender(s.woche).kw;
    return Object.keys(SAISON).filter(function (k) { return kw >= SAISON[k][0] && kw <= SAISON[k][1]; })[0] || '';
  }
  // Viele Bäume auf einmal: je Kachel von 1200 × 1200 ein Körper für Stämme, Kronen und Nadelbäume.
  // Die Kacheln sorgen dafür, dass nur Bäume im Bild (und im Schattenbereich) gezeichnet werden.
  var BAUM_GEO = null;
  function baumGruppe(liste, ziel) {
    if (!BAUM_GEO) {
      BAUM_GEO = { stamm: new T.CylinderGeometry(1, 1, 1, 5, 1, true), ball: new T.IcosahedronGeometry(1, 1), kegel: new T.ConeGeometry(1, 1, 7, 1, true) };
      BAUM_GEO.stamm.rotateX(Math.PI / 2); BAUM_GEO.kegel.rotateX(Math.PI / 2);
      // Kronen weich schattieren: Normale zeigt vom Mittelpunkt nach außen (wirkt rund, kostet nichts)
      var bp = BAUM_GEO.ball.attributes.position, bn = BAUM_GEO.ball.attributes.normal, v = new T.Vector3();
      for (var i = 0; i < bp.count; i++) { v.fromBufferAttribute(bp, i).normalize(); bn.setXYZ(i, v.x, v.y, v.z); }
    }
    var kacheln = {};
    liste.forEach(function (b) {
      var k = Math.floor(b.x / 1200) + ',' + Math.floor(b.y / 1200);
      (kacheln[k] = kacheln[k] || []).push(b);
    });
    Object.keys(kacheln).forEach(function (k) { baumKachel(kacheln[k], ziel); });
  }
  function baumKachel(liste, ziel) {
    var laub = liste.filter(function (b) { return !b.nadel; }), nadel = liste.filter(function (b) { return b.nadel; });
    var stamme = new T.InstancedMesh(BAUM_GEO.stamm, mat('#5a4636'), liste.length);
    var kronen = new T.InstancedMesh(BAUM_GEO.ball, BM.krone, laub.length * 2), spitzen = new T.InstancedMesh(BAUM_GEO.kegel, BM.nadel, nadel.length);
    var m4 = new T.Matrix4(), q = new T.Quaternion(), farbe = new T.Color(), TOENE = ['#ffffff', '#e3eccf', '#cfdcc2', '#f2e6c4', '#c4d3b2'];
    function setze(im, i, x, y, z, sx, sy, sz, ton) {
      m4.compose(V(x, y, z), q, new T.Vector3(sx, sy, sz));
      im.setMatrixAt(i, m4);
      if (ton != null) im.setColorAt(i, farbe.set(TOENE[ton % TOENE.length]).multiplyScalar(0.85 + zufall(x * 0.17 + i) * 0.3));
    }
    liste.forEach(function (b, i) { setze(stamme, i, b.x, b.y, b.g * 0.5, b.g * 0.09, b.g * 0.09, b.g * (b.nadel ? 0.6 : 1.1)); });
    laub.forEach(function (b, i) {
      var r = b.g * 0.7, ton = Math.floor(zufall(b.x + b.y * 3) * 5);
      setze(kronen, 2 * i, b.x, b.y, b.g * 1.45, r, r, r * 1.1, ton);
      setze(kronen, 2 * i + 1, b.x + r * 0.5, b.y + r * 0.3, b.g * 1.1, r * 0.7, r * 0.7, r * 0.75, ton);
    });
    nadel.forEach(function (b, i) { setze(spitzen, i, b.x, b.y, b.g * 1.35, b.g * 0.42, b.g * 0.42, b.g * 1.9, i); });
    [stamme, kronen, spitzen].forEach(function (im) {
      if (!im.count) return;
      im.computeBoundingSphere();
      setzen(im, ziel);
    });
  }
  function landschaft(g) {
    var K = M.KAI, belegt = [[-1580, -660, K + 10, 950], [100, -2600, M.DEICH.x1 + 10, -380], [-1620, 140, M.TOR_X, 570], [K - 40, -9000, M.UFER + 80, 9000]];
    M.ORT_BAUTEN.forEach(function (b) { if (b.art === 'windrad') belegt.push([b.x - 30, b.y - 30, b.x + 30, b.y + 30]); });
    M.strassen.concat([[-2500, -240, 0, -205], [-2500, 570, 0, 610]]).forEach(function (r) {   // Querstraßen laufen bis zum Rand
      if (r[0] < 0 && r[2] - r[0] > 3 * (r[3] - r[1])) belegt.push([-4600, r[1] - 6, r[2], r[3] + 6]);
    });
    function frei(x0, y0, x1, y1) {
      return !belegt.some(function (b) { return x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]; });
    }
    var felder = new T.Group(), baeume = [], n = 0;
    function pflanzen(x, y, gr, nadel) { if (frei(x - gr, y - gr, x + gr, y + gr)) baeume.push({ x: x, y: y, g: gr, nadel: nadel }); }
    // Felder im Raster mit Wegen dazwischen; an manchen Rändern Baumreihen (Wallhecken)
    [[-4000, K - 60], [M.UFER + 90, 4200]].forEach(function (seite) {
      for (var x = seite[0]; x + 200 < seite[1]; x += 250) {
        for (var y = -3800; y < 3800; y += 170) {
          n++;
          var w = 238 - zufall(n) * 16, x1 = x + w, y1 = y + 162;
          if (!frei(x, y, x1, y1)) continue;
          var r = zufall(n * 3.3);
          if (r < 0.16) {   // Wäldchen statt Feld
            for (var t = 0; t < 45; t++) pflanzen(x + zufall(n + t * 0.37) * w, y + zufall(n * 2 + t * 0.71) * 160, 9 + zufall(t + n) * 7, zufall(t * 5 + n) < 0.4);
            continue;
          }
          if (r < 0.26) continue;   // Weide (bleibt Wiese)
          platte(x, y, x1, y1, 0.25, feldMat(feldFarben[Math.floor(zufall(n * 7.1) * 6)]), felder);
          if (zufall(n * 1.9) < 0.5) for (var bx = x + 6; bx < x1; bx += 12 + zufall(bx) * 8) pflanzen(bx, y - 4, 8 + zufall(bx + n) * 5);
        }
      }
    });
    g.add(zusammenfassen(felder));
    ortBaeume(baeume);
    baumGruppe(baeume, g);
  }
  // Bäume im Ort: zu beiden Seiten der langen Straßen und locker verteilt, wo nichts anderes steht
  function ortBaeume(baeume) {
    var K = M.KAI, Kn = M.KANAL, D = M.DEICH;
    var innen = [[Kn.x0, Kn.y0 - 6, K, Kn.y1 + 6], [D.x0 - 10, -6000, K, D.y + 10], [-1620, 140, M.TOR_X, 570], [100, -2600, D.x1 + 10, -380]];
    M.ORT_BAUTEN.forEach(function (b) { if (b.art === 'windrad') innen.push([b.x - 30, b.y - 30, b.x + 30, b.y + 30]); });
    M.haeuser.forEach(function (h) { innen.push([h.x - 10, h.y - 6, h.x + h.w + 10, h.y + h.d + 18]); });   // mit Garten
    Object.keys(M).forEach(function (k) {
      var r = M[k];
      if (r && r.x0 != null && r.x1 != null && r.y0 != null && r.y1 != null) innen.push([r.x0 - 8, r.y0 - 8, r.x1 + 8, r.y1 + 8]);
    });
    M.HALLEN.forEach(function (h) { innen.push([h.x0 - 10, h.y0 - 10, K, h.y1 + 10]); });
    M.LATERNEN.forEach(function (l) { innen.push([l[0] - 8, l[1] - 8, l[0] + 8, l[1] + 8]); });
    var strassen = M.strassen.concat(M.ORT_BAUTEN.filter(function (b) { return b.art === 'strasse'; }).map(function (b) { return b.r; }));
    M.ORT_BAUTEN.forEach(function (b) { if (b.r) innen.push([b.r[0] - 6, b.r[1] - 6, b.r[2] + 6, b.r[3] + 6]); });
    strassen.forEach(function (r) { innen.push([r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3]); });
    function setzen(x, y, gr) {
      if (innen.some(function (b) { return x + gr > b[0] && x - gr < b[2] && y + gr > b[1] && y - gr < b[3]; })) return;
      baeume.push({ x: x, y: y, g: gr, nadel: zufall(x - y) < 0.15 });
      innen.push([x - gr * 0.6, y - gr * 0.6, x + gr * 0.6, y + gr * 0.6]);
    }
    strassen.forEach(function (r) {
      if (r[2] - r[0] < 4 * (r[3] - r[1])) return;
      for (var x = Math.max(r[0], -1560) + 15; x < Math.min(r[2], K - 20); x += 30) {
        setzen(x + zufall(x) * 6, r[1] - 12, 9 + zufall(x * 0.3) * 3);
        setzen(x + zufall(x + 1) * 6, r[3] + 12, 9 + zufall(x * 0.7) * 3);
      }
    });
    for (var i = 0; i < 900; i++) setzen(-1560 + zufall(i * 1.31) * (K + 1540), -640 + zufall(i * 2.77) * 1590, 8 + zufall(i * 0.9) * 5);
  }
  function auto(x, y, laengs, farbe, ziel) {
    var nr = Math.floor(zufall(x * 0.7 + y) * 3), a = WT.Modelle3D.teil(['limousine', 'kombi', 'kleinwagen'][nr], farbe);
    a.scale.setScalar(0.62);   // die Häuser im Ort sind kleiner gezeichnet als die Werft
    a.position.set(x, -y, 0.5);
    a.rotation.z = (laengs ? 0 : Math.PI / 2) + (zufall(x + y * 0.3) < 0.5 ? Math.PI : 0);
    ziel.add(a);
  }

  /* ---------- Fenster als Bild (nachts leuchten sie über emissiveMap) ------- */
  function zufall(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  var texCache = {};
  // Wandbild mit Fenstern: Rahmen, Sprosse, Fensterbank, Himmel im Glas, unten etwas Schmutz.
  // Zweites Bild: welche Fenster nachts leuchten.
  function fensterBild(wand, spalten, reihen, rund) {
    var key = [wand, spalten, reihen, rund].join('|');
    if (texCache[key]) return texCache[key];
    var w = Math.min(2048, spalten * 32), h = Math.min(1024, reihen * 40);
    var bilder = [0, 1].map(function () { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
    var a = bilder[0].getContext('2d'), b = bilder[1].getContext('2d');
    var wc = new T.Color(wand), hellWand = wc.r * 0.3 + wc.g * 0.59 + wc.b * 0.11 > 0.55;
    var rahmen = hellWand ? '#59616a' : '#e4e1d8';
    a.fillStyle = wand; a.fillRect(0, 0, w, h);
    var dreck = a.createLinearGradient(0, 0, 0, h);   // oben eine helle Kante, unten dunkler
    dreck.addColorStop(0, 'rgba(255,255,255,0.10)'); dreck.addColorStop(0.04, 'rgba(255,255,255,0)');
    dreck.addColorStop(0.75, 'rgba(0,0,0,0)'); dreck.addColorStop(1, 'rgba(40,30,20,0.16)');
    a.fillStyle = dreck; a.fillRect(0, 0, w, h);
    b.fillStyle = '#000'; b.fillRect(0, 0, w, h);
    var sx = w / spalten, sy = h / reihen;
    for (var r = 0; r < reihen; r++) {
      for (var s = 0; s < spalten; s++) {
        var x = s * sx + sx * 0.2, y = r * sy + sy * 0.22, fw = sx * 0.6, fh = sy * 0.56, mx = x + fw / 2, my = y + fh / 2;
        var an = zufall(s * 31 + r * 7 + spalten), glas = a.createLinearGradient(x, y, x + fw * 0.4, y + fh);
        glas.addColorStop(0, '#9db8cc'); glas.addColorStop(0.45, '#4a6378'); glas.addColorStop(1, '#202c38');
        var licht = b.createLinearGradient(0, y, 0, y + fh);
        licht.addColorStop(0, an < 0.25 ? '#ffd68f' : '#ffe9bd'); licht.addColorStop(1, an < 0.25 ? '#c98a3c' : '#ffc66e');
        if (rund) {
          var rr = Math.min(fw, fh) / 2;
          a.fillStyle = rahmen; a.beginPath(); a.arc(mx, my, rr + 1.5, 0, Math.PI * 2); a.fill();
          a.fillStyle = glas; a.beginPath(); a.arc(mx, my, rr, 0, Math.PI * 2); a.fill();
          if (an < 0.7) { b.fillStyle = licht; b.beginPath(); b.arc(mx, my, rr, 0, Math.PI * 2); b.fill(); }
          continue;
        }
        a.fillStyle = 'rgba(0,0,0,0.18)'; a.fillRect(x - 1, y - 1, fw + 3, fh + 3);   // Laibung
        a.fillStyle = rahmen; a.fillRect(x - 1.5, y - 1.5, fw + 3, fh + 3);
        a.fillStyle = glas; a.fillRect(x, y, fw, fh);
        a.fillStyle = 'rgba(255,255,255,0.18)';                                      // Spiegelung
        a.beginPath(); a.moveTo(x + fw * 0.15, y); a.lineTo(x + fw * 0.45, y); a.lineTo(x, y + fh * 0.5); a.lineTo(x, y + fh * 0.25); a.fill();
        a.fillStyle = rahmen;
        if (fw > 9) a.fillRect(mx - 0.75, y, 1.5, fh);                              // Sprosse
        a.fillRect(x, y + fh * 0.3, fw, 1.2);                                         // Kämpfer
        a.fillStyle = hellWand ? 'rgba(255,255,255,0.55)' : 'rgba(230,226,215,0.6)';
        a.fillRect(x - 3, y + fh + 1.5, fw + 6, 2.5);                                 // Fensterbank
        if (an < 0.7) { b.fillStyle = licht; b.fillRect(x, y, fw, fh); }
      }
    }
    texCache[key] = bilder.map(function (c) { var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; });
    return texCache[key];
  }
  // Trapezblech: senkrechte Rillen, anzahl = Wiederholungen über die Breite
  function blechMat(farbe, anzahl) {
    var key = 'blech|' + farbe + '|' + anzahl;
    if (matCache[key]) return matCache[key];
    var c = document.createElement('canvas'); c.width = 64; c.height = 4;
    var g = c.getContext('2d');
    g.fillStyle = farbe; g.fillRect(0, 0, 64, 4);
    for (var i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(i * 16 + 2, 0, 5, 4);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(i * 16 + 7, 0, 2, 4);
    }
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.repeat.set(anzahl, 1); t.anisotropy = 8;
    return (matCache[key] = verwittern(new T.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0.2 })));
  }
  // Würfel für Gebäude: Bilder an allen vier Seiten aufrecht (oben = z), damit Fenster nicht liegen
  var GEB_GEO = (function () {
    var g = EINHEIT.clone(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (var i = 0; i < p.count; i++) gebUV(uv, i, [p.getX(i), p.getY(i), p.getZ(i)], n.getX(i), n.getY(i));
    g.userData.geteilt = true;
    return g;
  })();
  function fensterMat(wand, spalten, reihen, rund, leuchtet) {
    var key = ['f', wand, spalten, reihen, rund, leuchtet].join('|');
    if (matCache[key]) return matCache[key];
    var t = fensterBild(wand, spalten, reihen, rund);
    var m = new T.MeshStandardMaterial({ map: t[0], roughness: 0.75 });
    if (leuchtet) { m.emissiveMap = t[1]; m.emissive = new T.Color('#ffffff'); m.emissiveIntensity = 0; nachtMats.push(m); }
    if (!rund) innenRaum(m, spalten, reihen);
    matCache[key] = m;
    return m;
  }
  // Fenster mit Tiefe: hinter jeder Scheibe ein Raum (Rückwand, Seitenwände, Boden, Decke). Der Blick hinein
  // wird je Bildpunkt gerechnet („Interior Mapping“), so verschiebt sich der Raum beim Drehen der Kamera.
  // Das Fenster liegt in jeder Zelle bei x 0,2–0,8 und y 0,22–0,78 (wie in fensterBild gemalt).
  function innenRaum(m, spalten, reihen) {
    m.onBeforeCompile = function (sh) {
      sh.uniforms.fZellen = { value: new T.Vector2(spalten, reihen) };
      sh.fragmentShader = 'uniform vec2 fZellen;\n' + sh.fragmentShader.replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'float innenLicht = 1.0;',
        'vec2 zelle = vMapUv * fZellen, zp = fract(zelle), zi = floor(zelle);',
        'vec2 lokal = vec2((zp.x - 0.5) / 0.3, (zp.y - 0.5) / 0.28);',
        'if (abs(lokal.x) < 1.0 && abs(lokal.y) < 1.0) {',
        '  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);',
        '  vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);',
        '  vec3 N = normalize(vNormal);',
        '  vec3 q1p = cross(q1, N), q0p = cross(N, q0);',
        '  vec3 Tg = q1p * s0.x + q0p * s1.x, Bg = q1p * s0.y + q0p * s1.y;',
        '  float sk = inversesqrt(max(max(dot(Tg, Tg), dot(Bg, Bg)), 1e-12));',
        '  vec3 v = normalize(vViewPosition);',
        '  vec3 rd = vec3(dot(-v, Tg * sk), dot(-v, Bg * sk), -max(abs(dot(v, N)), 0.05));',
        '  rd.xy += sign(rd.xy) * 1e-4;',
        '  vec3 grenze = vec3(rd.x > 0.0 ? 1.0 : -1.0, rd.y > 0.0 ? 1.0 : -1.0, -2.5);',
        '  vec3 tt = (grenze - vec3(lokal, 0.0)) / rd;',
        '  float t = min(min(tt.x, tt.y), tt.z);',
        '  vec3 treffer = vec3(lokal, 0.0) + rd * t;',
        '  float zz = fract(sin(dot(zi, vec2(12.9898, 78.233))) * 43758.5);',
        '  vec3 wand = mix(vec3(0.55, 0.5, 0.42), vec3(0.42, 0.48, 0.52), step(0.5, zz));',
        '  vec3 raum; float lampe;',
        '  if (t == tt.z) { raum = wand * 0.85; lampe = 0.9; }',                       // Rückwand
        '  else if (t == tt.x) { raum = wand * 0.65; lampe = 0.75; }',                 // Seitenwand
        '  else if (rd.y < 0.0) { raum = vec3(0.24, 0.2, 0.17); lampe = 0.55; }',      // Boden
        '  else { raum = vec3(0.8, 0.79, 0.76); lampe = 1.35; }',                      // Decke mit Lampe
        '  if (t == tt.z && abs(treffer.x + 0.3 - zz) < 0.35 && treffer.y < -0.25) raum *= 0.55;',   // Schrank oder Regal an der Rückwand
        '  float tiefe = clamp(-treffer.z / 2.5, 0.0, 1.0);',
        '  raum *= 1.0 - 0.35 * tiefe;',
        '  innenLicht = lampe * (1.0 - 0.3 * tiefe);',
        '  diffuseColor.rgb = mix(raum * 0.55, diffuseColor.rgb, 0.3);',   // tagsüber ist es drinnen dunkler, das Glas spiegelt etwas
        '}'
      ].join('\n')).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= innenLicht;');
    };
    m.customProgramCacheKey = function () { return 'fenster-raum'; };
  }
  // Fahne, die im Wind flattert: Wellen laufen vom Mast weg, außen schlägt sie stärker aus
  var FAHNE = new T.PlaneGeometry(1, 1, 14, 2), fahnenMats = {};
  FAHNE.translate(0.5, 0.5, 0); FAHNE.rotateX(Math.PI / 2);
  function fahne(x, y, z, l, h, farbe, ziel) {
    var m = fahnenMats[farbe];
    if (!m) {
      m = fahnenMats[farbe] = new T.MeshStandardMaterial({ color: farbe, roughness: 0.8, side: T.DoubleSide });
      m.onBeforeCompile = function (sh) {
        sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'transformed.y += sin(transformed.x * 7.0 - weltWerte.y * 6.5) * 0.35 * transformed.x * min(weltWerte.z, 2.5);\n' +
          'transformed.z -= transformed.x * transformed.x * 0.08 * max(0.0, 1.6 - weltWerte.z);');   // bei wenig Wind hängt sie etwas
      };
      m.customProgramCacheKey = function () { return 'fahne'; };
    }
    var f = new T.Mesh(FAHNE, m);
    f.position.copy(V(x, y, z)); f.scale.set(l, 1, h);
    return setzen(lebt(f), ziel);
  }
  // Kasten mit Fenstern: lang = Anzahl an den y-Seiten, kurz = an den x-Seiten; dunkel = leuchten nachts nicht
  function gebaeude(r, z0, h, wand, dach, lang, kurz, reihen, ziel, rund, dunkel) {
    var seiteL = lang ? fensterMat(wand, lang, reihen, rund, !dunkel) : mat(wand);
    var seiteK = kurz ? fensterMat(wand, kurz, reihen, rund, !dunkel) : mat(wand);
    var k = new T.Mesh(rundForm(r[2] - r[0], r[3] - r[1], h, true), [seiteK, seiteK, seiteL, seiteL, jahresDach(dach), mat(dach)]);
    k.scale.set(r[2] - r[0], r[3] - r[1], h);
    k.position.set((r[0] + r[2]) / 2, -(r[1] + r[3]) / 2, z0 + h / 2);
    return setzen(k, ziel);
  }
  // Licht, das nur nachts brennt (ohne Schatten, wird zum Rand hin schwächer)
  function nachtLicht(x, y, z, weite, ziel) {
    var l = new T.PointLight('#ffe2b0', 0, weite, 0);
    l.position.copy(V(x, y, z));
    ziel.add(l);
    nachtLichter.push(l);
  }
  function lampenMat(farbe) {
    var m = new T.MeshStandardMaterial({ color: '#d8d4c8', emissive: farbe || '#ffe2a8', emissiveIntensity: 0 });
    lampenMats.push(m);
    return m;
  }

  /* ---------- Hover-Bereiche (für Hinweise und Klickfenster) --------------- */
  function zone(liste, id, x0, y0, z0, x1, y1, z1) {
    liste.push({ id: id, box: new T.Box3(new T.Vector3(x0, -y1, z0), new T.Vector3(x1, -y0, z1)) });
  }

  /* ---------- Feste Welt: Gelände, Wasser, Gebäude, Siedlung --------------- */
  function gruben() { return M.HALLEN.map(function (h) { return [h.g.x0, h.g.y0, M.KAI - 0.5, h.g.y1]; }); }

  function wellenKarte() {
    var n = 256, c = document.createElement('canvas');
    c.width = c.height = n;
    var g = c.getContext('2d'), bild = g.createImageData(n, n), a = 2 * Math.PI / n;
    function hoch(x, y) {
      return Math.sin(x * a * 3 + Math.sin(y * a * 2) * 1.5) + 0.6 * Math.sin(y * a * 5 + x * a) + 0.3 * Math.sin((x + y) * a * 9) +
        0.18 * Math.sin(x * a * 17 - y * a * 6) + 0.12 * Math.sin(y * a * 23 + x * a * 11);   // feine Kräuselung
    }
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        var dx = hoch(x + 1, y) - hoch(x - 1, y), dy = hoch(x, y + 1) - hoch(x, y - 1);
        var l = Math.sqrt(dx * dx * 1.44 + dy * dy * 1.44 + 1), i = (y * n + x) * 4;
        bild.data[i] = (-dx * 1.2 / l * 0.5 + 0.5) * 255;
        bild.data[i + 1] = (-dy * 1.2 / l * 0.5 + 0.5) * 255;
        bild.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
        bild.data[i + 3] = 255;
      }
    }
    g.putImageData(bild, 0, 0);
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;   // scharf und ruhig auch bei flachem Blick
    return t;
  }

  var WELT_RAND = 24000;   // so weit reichen Fluss, Ufer und Wiese
  function weltBauen() {
    var g = new T.Group(), K = M.KAI, G = M.GELAENDE, L = gruben(), z = [], W = WELT_RAND;
    // Weit draußen: Wiese bis zum Horizont, damit kein Rand der Welt zu sehen ist (der Dunst verschluckt sie)
    flaeche(-W, -W, K, -6000, [], -0.05, BM.wiese, g);
    flaeche(-W, 6000, K, W, [], -0.05, BM.wiese, g);
    flaeche(-W, -6000, -6000, 6000, [], -0.05, BM.wiese, g);
    // Land diesseits (mit Gruben), Ems, anderes Ufer
    flaeche(-6000, -6000, K, 6000, L, 0, BM.wiese, g);
    wellen = wellenKarte();
    wellen.repeat.set((M.UFER - K) / 70, 12000 / 70);
    wasserMat = new T.MeshStandardMaterial({ color: '#41686f', roughness: 0.1, metalness: 0, envMapIntensity: 1.6, normalMap: wellen, normalScale: new T.Vector2(0.5, 0.5) });
    weltKorn(wasserMat, function () { return bodenBild('gras'); }, 'wasser',   // hellere und dunklere Bahnen im Fluss
      'float schlick = texture2D(kornBild, vWelt * vec2(0.0012, 0.0003) + 0.21).g;\n' +
      'diffuseColor.rgb *= mix(vec3(0.82, 0.86, 0.9), vec3(1.15, 1.1, 0.98), schlick);');
    // Zweite Wellenlage: kleiner, schräg und gegenläufig. Zusammen wiederholt sich das Muster nicht mehr sichtbar.
    var kornAnpassen = wasserMat.onBeforeCompile;
    wasserMat.onBeforeCompile = function (sh) {
      kornAnpassen(sh);
      sh.uniforms.wellenZeit = wellenZeit;
      sh.fragmentShader = 'uniform float wellenZeit;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n' +
        'vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * vWelt / 29.0 + vec2(-0.013, 0.021) * wellenZeit;\n' +
        'vec3 mapN2 = texture2D(normalMap, q).xyz * 2.0 - 1.0;\n' +
        'mapN2.xy *= normalScale * 0.6;\n' +
        'normal = normalize(normal + tbn * vec3(mapN2.xy, 0.0));\n' +
        // dritte, große Lage und Windfelder: ruhige und kabbelige Flächen wechseln sich ab, kein sichtbares Raster mehr
        'vec3 mapN3 = texture2D(normalMap, vWelt / 190.0 + vec2(0.007, -0.004) * wellenZeit).xyz * 2.0 - 1.0;\n' +
        'normal = normalize(normal + tbn * vec3(mapN3.xy * normalScale * 0.8, 0.0));\n' +
        'float windFeld = texture2D(kornBild, vWelt * 0.0006 + vec2(0.37, 0.11) + vec2(0.00004, 0.00002) * wellenZeit).g;\n' +
        'normal = normalize(mix(normalize(vNormal), normal, 0.45 + 0.9 * smoothstep(0.25, 0.75, windFeld)));\n' +
        // in der Ferne glatter: sonst flimmert das Wellenbild bei flachem Blick zu einem Rautenmuster
        'normal = normalize(mix(normal, normalize(vNormal), smoothstep(500.0, 3500.0, length(vViewPosition)) * 0.75));');
      if (E) E.wasserShader(sh, { kai: K, ufer: M.UFER, pier: [M.PIER.x0, -M.PIER.y1, M.PIER.x1, -M.PIER.y0],
        bojen: M.BOJEN.map(function (b) { return [b.x, -b.y]; }) });
    };
    wasserMat.defines = { OHNE_SCHNEE: '' };
    // Wasserfläche in drei Teilen: in der Mitte fein unterteilt (dort heben und senken Wellen die Fläche), außen glatt
    var wb = M.UFER - K + 20;
    wasserTeile = [[-W, -2000, 1], [-2000, 2000, 10], [2000, W, 0]].map(function (t) {
      var lang = t[1] - t[0], fein = t[2] === 10, geo = new T.PlaneGeometry(wb, lang, fein ? Math.round(wb / 10) : 1, fein ? Math.round(lang / 10) : 1);
      var uv = geo.attributes.uv, pos = geo.attributes.position;
      for (var i = 0; i < uv.count; i++) uv.setY(i, (pos.getY(i) + (t[0] + t[1]) / 2 + 6000) / 12000);   // Bildkoordinaten wie bei einer Fläche
      var w = new T.Mesh(geo, wasserMat);
      w.position.set((K + M.UFER) / 2, (t[0] + t[1]) / 2, M.WZ);
      return lebt(setzen(w, g, false));
    });
    // Nasser, dunkler Streifen mit Algen an Kaimauer und Ufer: bei Ebbe sichtbar
    kasten(M.UFER - 0.1, -W, M.WZ - GEZEIT.hub, M.UFER + 0.3, W, M.WZ + GEZEIT.hub * 0.8, mat('#4a4636'), g);
    kasten(K - 30, -W, -60, M.UFER + 30, W, M.WZ - 25, mat('#2a3a40'), g);   // Flussbett
    flaeche(M.UFER, -W, W, W, [], 0, BM.wiese, g);
    kasten(M.UFER - 3, -W, M.WZ - 20, M.UFER, W, 0.2, mat('#6e6a5e'), g);
    prisma([[M.UFER + 15, 0], [M.UFER + 35, 8], [M.UFER + 45, 8], [M.UFER + 65, 0]], 'y', -W, W, BM.deich, g);
    // Kaimauer zwischen den Dockgruben
    var kanten = [-W];
    M.HALLEN.forEach(function (h) { kanten.push(h.g.y0, h.g.y1); });
    kanten.push(W);
    for (var k = 0; k < kanten.length; k += 2) {
      kasten(K - 3, kanten[k], M.WZ - 25, K, kanten[k + 1], 0.2, altMat('#5d636a'), g);
      kasten(K - 3.4, kanten[k], M.WZ - GEZEIT.hub, K - 3, kanten[k + 1], M.WZ + GEZEIT.hub * 0.8, mat('#2c3328'), g);   // nasser Streifen
    }
    // Deich und Felder hinter dem Ort, Fehnkanal
    var D = M.DEICH;
    prisma([[D.x0, 0], [D.k0, D.h], [D.k1, D.h], [D.x1, 0]], 'y', -6000, D.y, BM.deich, g);
    for (var i = 0, x = 112; x < D.x0 - 20; i++, x += 46) platte(x, -2500, x + 42, -392, 0.2, feldMat(feldFarben[i % 6]), g);
    var Kn = M.KANAL;
    platte(Kn.x0, Kn.y0, K, Kn.y1, 0.35, mat('#3f6f8c', { roughness: 0.2 }), g);
    kasten(Kn.x0, Kn.y0 - 2, 0, K, Kn.y0, 1.2, mat('#7e4636'), g);
    kasten(Kn.x0, Kn.y1, 0, K, Kn.y1 + 2, 1.2, mat('#7e4636'), g);
    // Acker, Beton, Rasen, Straßen
    platte(-1600, 150, M.TOR_X - 60, 560, 0.2, BM.acker, g);
    [[G.x0, G.ecke, G.x1, G.y1], [G.knick, G.y0, G.x1, G.ecke], [520, -198, K, G.y0]].forEach(function (r) {
      flaeche(r[0], r[1], r[2], r[3], L, 0.3, BM.beton, g);
    });
    var VW = M.VERWALTUNG;
    [[VW.x0 - 10, VW.y1, VW.x1 + 10, 343], [G.x0, G.y1 - 12, G.x1, G.y1], [G.x0, G.y1 + 2, K, M.VORSTADT - 12]].forEach(function (r) {
      platte(r[0], r[1], r[2], r[3], 0.4, BM.rasen, g);
    });
    var striche = new T.Group(), alleStrassen = alleStrassenFlaechen();
    M.strassen.forEach(function (r) {
      var x0 = r[0] < 0 && r[2] - r[0] > 3 * (r[3] - r[1]) ? -2500 : r[0];   // Querstraßen laufen bis zum Rand weiter
      platte(x0, r[1], r[2], r[3], 0.5, BM.teer, g);
      markierung([x0, r[1], r[2], r[3]], alleStrassen, striche);
    });
    g.add(zusammenfassen(striche));
    // Gebäude der Werft
    gebaeude([VW.x0, VW.y0, VW.x1, VW.y1], 0, VW.h, '#d9d4c7', '#5d6268', 12, 7, 4, g);
    kasten(VW.x0 + 50, VW.y1, 12, VW.x0 + 90, VW.y1 + 14, 14, mat('#5d6268'), g);   // Vordach am Eingang
    zone(z, 'verwaltung', VW.x0, VW.y0, 0, VW.x1, VW.y1, VW.h);
    // Haus der Reedereien: Backstein-Kontorhaus mit Satteldach und drei Fahnen an der Straße
    var RE = M.REEDEREIEN, ry = (RE.y0 + RE.y1) / 2;
    gebaeude([RE.x0, RE.y0, RE.x1, RE.y1], 0, RE.h, '#8e4a38', '#3f4a52', 9, 5, 2, g);
    prisma([[RE.y0 - 2, RE.h], [RE.y1 + 2, RE.h], [ry, RE.h + 16]], 'x', RE.x0 - 2, RE.x1 + 2, jahresDach('#3f4a52'), g);
    kasten(RE.x0 + 45, RE.y0 - 8, 9, RE.x0 + 70, RE.y0, 10, mat('#3f4a52'), g);   // Vordach
    ['#2e5d8c', '#e9e5da', '#b03a2e'].forEach(function (farbe, i) {
      var fx = RE.x0 + 12 + i * 14;
      walze(fx, RE.y0 - 6, 0, 30, 0.5, mat('#d9d9d9'), g);
      fahne(fx + 0.5, RE.y0 - 6, 22, 9.5, 7, farbe, g);
    });
    tanne(RE.x1 - 14, RE.y0 - 14, 0, 24, g);   // großer Weihnachtsbaum vor dem Haus (nur im Advent)
    zone(z, 'reedereien', RE.x0, RE.y0, 0, RE.x1, RE.y1, RE.h + 16);
    var KT = M.KANTINE;
    gebaeude([KT.x0, KT.y0, KT.x1, KT.y1], 0, KT.h, '#b8643f', '#4a4f55', 8, 6, 1, g);
    zone(z, 'kantine', KT.x0, KT.y0, 0, KT.x1, KT.y1, KT.h);
    var SO = M.SOZIAL;
    gebaeude([SO.x0, SO.y0, SO.x1, SO.y1], 0, SO.h, '#e6e1d6', '#5d6268', 8, 5, 2, g);
    zone(z, 'sozial', SO.x0, SO.y0, 0, SO.x1, SO.y1, SO.h);
    var F = M.FERTIGUNG, fy = (F.y0 + F.y1) / 2;
    gebaeude([F.x0, F.y0, F.x1, F.y1], 0, F.h - 12, '#9fb0bd', '#7d8a94', 14, 0, 1, g);
    prisma([[F.y0 - 1, F.h - 12], [F.y1 + 1, F.h - 12], [fy, F.h]], 'x', F.x0 - 1, F.x1 + 1, jahresDach('#6f7c86'), g);
    kasten(F.x1, fy - 18, 0, F.x1 + 0.6, fy + 18, 30, mat('#3d4248'), g);   // großes Tor
    zone(z, 'fertigung', F.x0, F.y0, 0, F.x1, F.y1, F.h);
    var S = M.STAHL;
    for (var p = 0; p < 6; p++) {
      var px = S.x0 + 8 + (p % 3) * 34, py = S.y0 + 10 + Math.floor(p / 3) * 40;
      kasten(px, py, 0, px + 28, py + 30, 3 + zufall(p) * 8, mat(p % 2 ? '#7a6a5e' : '#6d6f73', { metalness: 0.5, roughness: 0.6 }), g);
    }
    zone(z, 'stahllager', S.x0, S.y0, 0, S.x1, S.y1, 25);
    var C = M.CONTAINER, cf = ['#b03a2e', '#2e5d8c', '#c9a227', '#4f7f4a', '#7a7f85'];
    for (var c = 0; c < 5; c++) {   // drei nebeneinander, zwei obendrauf
      var ct = WT.Modelle3D.teil('last_container', cf[c]);
      ct.position.set((C.x0 + C.x1) / 2 + zufall(c + 3) * 3, -(C.y0 + 7 + (c % 3) * 12.6 + (c > 2 ? 6 : 0)), (c > 2 ? 14.2 : 0) - 5.85);   // die Ladung liegt im Modell 5,85 hoch (Lkw)
      g.add(ct);
    }
    // Pier mit Kranschienen, Pollern und Laternen
    var P = M.PIER;
    kasten(K - 2, P.y0, -9, P.x1, P.y1, 2, altMat('#8d9298'), g);
    [P.y0 + 4, P.y0 + 20].forEach(function (y) { kasten(P.x0, y - 0.6, 2, P.x1, y + 0.6, 2.6, mat('#3c4046', { metalness: 0.6 }), g); });
    for (var bx = P.x0 + 10; bx < P.x1; bx += 40) {
      walze(bx + 2, P.y1 - 3, 2, 6, 1.6, mat('#26292d'), g);
      kasten(bx + 14, P.y1, -8, bx + 24, P.y1 + 2, 0, mat('#1b1b1b'), g);
    }
    var pierLampe = lampenMat();
    for (var lx = P.x0 + 40; lx < P.x1; lx += 120) {
      walze(lx, P.y0 + 4, 2, 34, 0.6, mat('#3a3f44'), g);
      kasten(lx - 2.4, P.y0 + 1.6, 34, lx + 2.4, P.y0 + 6.4, 35.4, mat('#3a3f44'), g);   // dunkles Gehäuse oben, leuchtet nur nach unten
      kasten(lx - 1.8, P.y0 + 2.2, 33.4, lx + 1.8, P.y0 + 5.8, 34, pierLampe, g);
      lampen.push([lx, P.y0 + 4, 34]);
    }
    nachtLicht((P.x0 + P.x1) / 2, P.y1 + 40, 60, 700, g);
    zone(z, 'pier', K - 2, P.y0, -9, P.x1, P.y1, 30);
    // Bäume und Siedlung
    for (var b = 0; b < 9; b++) baum(-420 + b * 31 + zufall(b) * 8, 120 + zufall(b + 9) * 55, 9 + zufall(b + 3) * 3, g);
    for (var tx = M.TOR_X + 20; tx < K; tx += 46) baum(tx + zufall(tx) * 10, G.y1 + 10, 9 + zufall(tx + 1) * 3, g);
    landschaft(g);
    festeZonen = z;   // Häuser des Orts: ortBauen (wachsen mit der Werft)
    return buendeln(g);
  }

  /* ---------- Fahrbahnmarkierung: gestrichelte Mittellinie auf langen Straßen ---- */
  function alleStrassenFlaechen() {
    return M.strassen.concat(M.ORT_BAUTEN.filter(function (b) { return b.art === 'strasse'; }).map(function (b) { return b.r; }));
  }
  // Striche nur auf Straßen mit Fahrbahnbreite und nicht auf Kreuzungen (dort liegt eine andere Straße quer)
  function markierung(r, alle, ziel) {
    var dx = r[2] - r[0], dy = r[3] - r[1], quer = Math.min(dx, dy), langX = dx > dy;
    if (quer < 14 || quer > 26 || Math.max(dx, dy) < quer * 4) return;
    var weiss = mat('#e6e3da', { roughness: 0.7 }), mitte = langX ? (r[1] + r[3]) / 2 : (r[0] + r[2]) / 2;
    var von = (langX ? r[0] : r[1]) + 4, bis = langX ? r[2] : r[3];
    function kreuzung(x, y) {
      return alle.some(function (o) {
        var andersrum = (o[2] - o[0] > o[3] - o[1]) !== langX;
        return andersrum && x > o[0] - 3 && x < o[2] + 3 && y > o[1] - 3 && y < o[3] + 3;
      });
    }
    for (var a = von; a + 9 < bis - 4; a += 18) {
      var x = langX ? a + 4.5 : mitte, y = langX ? mitte : a + 4.5;
      if (kreuzung(x, y)) continue;
      if (langX) platte(a, mitte - 0.35, a + 9, mitte + 0.35, 0.6, weiss, ziel);
      else platte(mitte - 0.35, a, mitte + 0.35, a + 9, 0.6, weiss, ziel);
    }
  }

  /* ---------- Der Ort: Häuser, Straßen, Markt, Schule, Kirche, Windräder ---- */
  // Gleiche Materialien werden zu einem Körper zusammengefasst: wenige Zeichenaufrufe für Hunderte Häuser.
  function zusammenfassen(quelle) {
    quelle.updateMatrixWorld(true);
    var toepfe = new Map(), nm = new T.Matrix3(), g = new T.Group();
    function anzahlVon(geo) { return geo.index ? geo.index.count : geo.attributes.position.count; }
    quelle.traverse(function (o) {   // erst zählen, damit die Felder gleich die richtige Größe haben
      if (!o.isMesh) return;
      var geo = o.geometry, mats = [].concat(o.material), anzahl = anzahlVon(geo);
      (geo.groups.length ? geo.groups : [{ start: 0, count: anzahl, materialIndex: 0 }]).forEach(function (t) {
        var m = mats[t.materialIndex] || mats[0], topf = toepfe.get(m), bis = Math.min(t.start + t.count, anzahl);
        if (!topf) toepfe.set(m, topf = { n: 0, teile: [], schatten: false });
        topf.schatten = topf.schatten || o.castShadow;
        topf.n += bis - t.start;
        topf.teile.push({ o: o, von: t.start, bis: bis });
      });
    });
    toepfe.forEach(function (topf, m) {
      var pos = new Float32Array(topf.n * 3), nor = new Float32Array(topf.n * 3), uvs = new Float32Array(topf.n * 2), n = 0;
      var extra = m.vertexColors ? { color: new Float32Array(topf.n * 3), aStoff: new Float32Array(topf.n * 3) } : {};   // Modelle aus Blender
      topf.teile.forEach(function (t) {
        var A = t.o.geometry.attributes, idx = t.o.geometry.index, e = t.o.matrixWorld.elements, f = nm.getNormalMatrix(t.o.matrixWorld).elements;
        var P = A.position.array, N = A.normal.array, U = A.uv && A.uv.array;
        for (var i = t.von; i < t.bis; i++, n++) {
          var k = idx ? idx.array[i] : i, x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
          pos[n * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[n * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[n * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          x = N[k * 3]; y = N[k * 3 + 1]; z = N[k * 3 + 2];
          var a = f[0] * x + f[3] * y + f[6] * z, b = f[1] * x + f[4] * y + f[7] * z, c = f[2] * x + f[5] * y + f[8] * z, l = Math.sqrt(a * a + b * b + c * c) || 1;
          nor[n * 3] = a / l; nor[n * 3 + 1] = b / l; nor[n * 3 + 2] = c / l;
          if (U) { uvs[n * 2] = U[k * 2]; uvs[n * 2 + 1] = U[k * 2 + 1]; }
          for (var name in extra) for (var j = 0; j < 3; j++) if (A[name]) extra[name][n * 3 + j] = A[name].array[k * 3 + j];
        }
      });
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
      Object.keys(extra).forEach(function (name) { geo.setAttribute(name, new T.BufferAttribute(extra[name], 3)); });
      setzen(new T.Mesh(geo, m), g, topf.schatten);
    });
    quelle.traverse(function (o) { if (o.isMesh && !o.geometry.userData.geteilt) o.geometry.dispose(); });
    return g;
  }
  // Weniger Zeichenaufträge: unbewegte Einzelteile einer Gruppe mit gleichem Material zu einem Körper zusammenfassen.
  // Was später bewegt, aus- oder eingeblendet wird, vorher mit lebt(teil) kennzeichnen. Durchsichtiges bleibt einzeln.
  function lebt(o) { o.userData.lebt = true; return o; }
  function buendeln(g) {
    var toepfe = new Map();
    g.children.forEach(function (o) {
      if (!o.isMesh || o.isInstancedMesh || o.userData.lebt || !o.visible || o.renderOrder || o.children.length) return;
      var mats = [].concat(o.material);
      if (mats.some(function (m) { return m.transparent; })) return;
      var key = mats.map(function (m) { return m.id; }).join() + o.castShadow;
      if (!toepfe.has(key)) toepfe.set(key, []);
      toepfe.get(key).push(o);
    });
    toepfe.forEach(function (teile) {
      if (teile.length < 2) return;
      var roh = new T.Group();
      teile.forEach(function (o) { roh.add(o); });
      zusammenfassen(roh).children.slice().forEach(function (o) { g.add(o); });
    });
    return g;
  }

  function ortBauen(stufe) {
    var roh = new T.Group(), z = [], weiss = mat('#eef0f2', { roughness: 0.5 });
    rotoren = [];
    M.haeuser.forEach(function (h) { if (h.ort <= stufe) haus(h, roh); });   // geparkte Autos der Werft: render-3d-leben.js
    M.ortFlaechen.forEach(function (f) { if (f.ort <= stufe) zone(z, 'ort', f.x0, f.y0 - 4, 0, f.x1, f.y1, 25); });
    M.ORT_BAUTEN.forEach(function (b) {
      if (b.ort > stufe) return;
      var r = b.r;
      if (r) zone(z, 'ort', r[0], r[1], 0, r[2], r[3], 30);
      if (b.art === 'strasse') { platte(r[0], r[1], r[2], r[3], 0.5, BM.teer, roh); markierung(r, alleStrassenFlaechen(), roh); }
      if (b.art === 'parkplatz') {
        platte(r[0], r[1], r[2], r[3], 0.5, BM.teer, roh);
        for (var a = 0; a < 6; a++) if (zufall(a + 40) < 0.7) auto(r[0] + 10 + a * 18, (r[1] + r[3]) / 2, false, M.AUTO_FARBEN[a % M.AUTO_FARBEN.length], roh);
      }
      if (b.art === 'markt') {   // flacher Markt mit rotem Band und Glaseingang zum Parkplatz
        gebaeude(r, 0, 12, '#e9e5da', '#5d6268', 6, 3, 1, roh);
        kasten(r[0], r[1] - 0.8, 8, r[2], r[1], 12, mat('#c0392b'), roh);
        kasten(r[0] + 45, r[1] - 0.6, 0, r[0] + 75, r[1], 7, mat('#5d8fb0', { metalness: 0.3, roughness: 0.2 }), roh);
      }
      if (b.art === 'schule') {
        gebaeude(r, 0, 18, '#c9a66b', '#5e3a2c', 10, 3, 2, roh);
        kasten(r[0] + 70, r[3], 0, r[0] + 100, r[3] + 8, 8, mat('#5e3a2c'), roh);   // Vordach
      }
      if (b.art === 'sportplatz') {
        platte(r[0], r[1], r[2], r[3], 0.4, mat('#a04a3a'), roh);
        platte(r[0] + 10, r[1] + 10, r[2] - 10, r[3] - 10, 0.45, mat('#4f8a3c'), roh);
        platte((r[0] + r[2]) / 2 - 0.5, r[1] + 10, (r[0] + r[2]) / 2 + 0.5, r[3] - 10, 0.5, weiss, roh);
        [r[0] + 12, r[2] - 14].forEach(function (x) { kasten(x, (r[1] + r[3]) / 2 - 6, 0, x + 2, (r[1] + r[3]) / 2 + 6, 5, weiss, roh); });
      }
      if (b.art === 'kirche') {   // Backsteinkirche: Schiff mit Satteldach, Turm mit Spitzhelm zur Straße
        var x0 = r[0], x1 = r[2], ym = r[3] - 18, tx = (x0 + x1) / 2;
        gebaeude([x0, r[1], x1, ym], 0, 16, '#8e4a38', '#4a4f55', 0, 0, 1, roh, false, true);
        prisma([[x0 - 1.5, 16], [x1 + 1.5, 16], [tx, 32]], 'y', r[1] - 1.5, ym + 1.5, jahresDach('#4a4f55'), roh);
        gebaeude([tx - 8, ym, tx + 8, r[3]], 0, 40, '#8e4a38', '#4a4f55', 0, 0, 1, roh, false, true);
        var helm = setzen(new T.Mesh(new T.ConeGeometry(11.3, 26, 4), jahresDach('#3f5a52')), roh);
        helm.rotation.set(Math.PI / 2, Math.PI / 4, 0);
        helm.position.copy(V(tx, (ym + r[3]) / 2, 53));
      }
      if (b.art === 'gemeinde') {
        gebaeude(r, 0, 10, '#d8cdb8', '#7b3b30', 5, 3, 1, roh);
        prisma([[r[1] - 1.5, 10], [r[3] + 1.5, 10], [(r[1] + r[3]) / 2, 20]], 'x', r[0] - 1.5, r[2] + 1.5, jahresDach('#7b3b30'), roh);
      }
      if (b.art === 'windrad') {   // Turm und Gondel fest, der Rotor dreht sich (szene)
        walze(b.x, b.y, 0, 110, 2.2, weiss, roh);
        kasten(b.x - 4, b.y - 2.5, 107, b.x + 7, b.y + 2.5, 113, weiss, roh);
        var rotor = new T.Group();
        rotor.position.copy(V(b.x + 8, b.y, 110));
        rotor.rotation.x = zufall(b.y) * 6;
        for (var f = 0; f < 3; f++) {
          var blatt = new T.Group();
          kasten(-0.5, -1.4, 2, 0.5, 1.4, 48, weiss, blatt).castShadow = false;
          blatt.rotation.x = f * Math.PI * 2 / 3;
          rotor.add(blatt);
        }
        rotoren.push(rotor);
      }
    });
    var g = zusammenfassen(roh);
    rotoren.forEach(function (r) { g.add(r); });
    ortZonen = z;
    return g;
  }
  var dachCache = {};
  function jahresDach(farbe) {
    return dachCache[farbe] || (dachCache[farbe] = jahresMat(farbe, '#eef2f4', '#' + new T.Color(farbe).multiplyScalar(0.72).getHexString(), null, true));
  }

  function haus(h, g) {
    var x0 = h.x, y0 = h.y, x1 = h.x + h.w, y1 = h.y + h.d;
    if (h.garten) {
      platte(x0 - 8, y0 - 4, x1 + 8, y1 + 14, 0.45, BM.garten, g);
      kasten(x0 - 8, y1 + 12, 0, x1 + 8, y1 + 15, 4, BM.hecke, g);
    }
    var flach = h.art === 'flach' || h.art === 'block', stock = Math.max(1, Math.floor(h.h / 8.5));
    gebaeude([x0, y0, x1, y1], 0, h.h, h.wand, h.dach, h.art === 'block' ? 5 : (h.w >= 46 ? 4 : 2), h.d >= 36 ? 2 : 1, stock, g);
    if (!flach) {
      var dach = jahresDach(h.dach);
      if (h.art === 'giebelX') prisma([[y0 - 1.5, h.h], [y1 + 1.5, h.h], [(y0 + y1) / 2, h.h + h.dh]], 'x', x0 - 1.5, x1 + 1.5, dach, g);
      else prisma([[x0 - 1.5, h.h], [x1 + 1.5, h.h], [(x0 + x1) / 2, h.h + h.dh]], 'y', y0 - 1.5, y1 + 1.5, dach, g);
      if (h.schorn) kasten(x0 + h.w * 0.7, y0 + h.d * 0.3, h.h, x0 + h.w * 0.7 + 3, y0 + h.d * 0.3 + 3, h.h + h.dh + 3, mat('#6b4a3e'), g);
    }
    if (h.art !== 'block') { var tx = (x0 + x1) / 2; kasten(tx - 2.5, y1, 0, tx + 2.5, y1 + 0.4, 7, mat(h.tuer), g); }
    kasten(x0, y1 + 0.2, h.h - 0.9, x1, y1 + 0.7, h.h - 0.4, adventMat().licht, g);   // Lichterkette (nur im Advent sichtbar)
    if (h.baum) baum(x0 - 3, y1 + 9, 8 + (h.id % 3) * 1.5, g);
    if (h.auto) auto(x1 + 6, y1 + 6, false, h.auto, g);
  }

  /* ---------- Dockhallen, Bauplatz und Pierkräne (neu, wenn Halle 2 kommt) -- */
  function hallenBauen(s) {
    var g = new T.Group(), K = M.KAI, z = [];
    hallen = [];
    nachtLichter = nachtLichter.filter(function (l) { return l.parent !== hallenGruppe; });   // Lichter der alten Hallen weg
    M.HALLEN.forEach(function (h, i) {
      var gr = h.g, cy = (gr.y0 + gr.y1) / 2;
      if (i >= s.docks.length) {   // Bauplatz: Grube abgedeckt, Kies, ein paar Stapel
        platte(h.x0, h.y0, K, h.y1, 0.6, BM.erde, g);
        kasten(K - 3, gr.y0, M.WZ - 25, K, gr.y1, 0.6, altMat('#5d636a'), g);   // Kaimauer vor der künftigen Grube
        for (var b = 0; b < 4; b++) kasten(h.x0 + 40 + b * 90, h.y0 + 30, 0, h.x0 + 70 + b * 90, h.y0 + 50, 6 + b * 2, mat(M.ROH.rumpf), g);
        zone(z, 'bauplatz', h.x0, h.y0, 0, h.x1, h.y1, 30);
        hallen.push(null);
        return;
      }
      var grau = altMat('#6b7075'), weiss = mat('#ecebe6'), stahl = altMat('#5f666d', { metalness: 0.5, roughness: 0.5 });
      // Dockgrube mit Sohle, Wänden und Pallen
      kasten(gr.x0 - 3, gr.y0 - 3, -gr.t - 2, K, gr.y1 + 3, -gr.t, mat('#4f555b'), g);
      kasten(gr.x0 - 3, gr.y0 - 3, -gr.t, gr.x0, gr.y1 + 3, 0, grau, g);
      kasten(gr.x0, gr.y0 - 3, -gr.t, K - 0.5, gr.y0, 0, grau, g);
      kasten(gr.x0, gr.y1, -gr.t, K - 0.5, gr.y1 + 3, 0, grau, g);
      for (var x = gr.x0 + 18; x < K - 20; x += 26) kasten(x, cy - 4, -gr.t, x + 6, cy + 4, -gr.t + 4, mat('#3a3d40'), g);
      // Hülle: unten feste Wand, oben Glas. Die Wand zur Kamera hin wird ausgeblendet (aufgeschnitten).
      var sockel = h.h * 0.28, seiten = {};
      var rueck = kasten(h.x0, h.y0, 0, h.x0 + 3, h.y1, h.h, blechMat('#e4e3de', (h.y1 - h.y0) / 24), g);
      rueck.geometry = rundForm(3, h.y1 - h.y0, h.h, true);   // Trapezblech mit senkrechten Rillen
      seiten.hinten = [rueck];
      [['y0', h.y0, h.y0 + 2], ['y1', h.y1 - 2, h.y1]].forEach(function (w) {
        var ab = w[0] === 'y1' ? M.TOR_BREITE : 0;   // an der Straßenseite bleibt die Einfahrt für den Blocktransporter frei
        seiten[w[0]] = [kasten(h.x0 + ab, w[1], 0, K, w[2], sockel, fensterMat('#ecebe6', ab ? 22 : 24, 1, false, true), g),
          kasten(h.x0, w[1], sockel, K, w[2], h.h, GLAS, g)];
        [0.36, 0.68].forEach(function (a) {   // Riegel in der Glaswand
          var zr = sockel + (h.h - sockel) * a;
          seiten[w[0]].push(kasten(h.x0, w[1] - 0.3, zr, K, w[2] + 0.3, zr + 1.6, stahl, g));
        });
      });
      prisma([[h.y0, h.h], [h.y1, h.h], [cy, h.h + 14]], 'x', h.x0, K, GLAS, g);
      kasten(h.x0, cy - 1.5, h.h + 12.6, K, cy + 1.5, h.h + 14.6, stahl, g);   // First
      [h.x0 + 2, K - 4].forEach(function (x) { kasten(x, cy - 1, h.h + 14.6, x + 2, cy + 1, h.h + 16.6, hallenBlink, g); });   // Flugwarnlichter
      [h.y0, h.y1].forEach(function (y) { kasten(h.x0, y - 1.5, h.h - 1, K, y + 1.5, h.h + 1, stahl, g); });   // Traufe
      var lampe = lampenMat('#fff1d0');
      nachtLicht((h.x0 + K) / 2, cy, h.h * 0.7, 520, g);
      var stuetzen = { y0: new T.Group(), y1: new T.Group() };   // je Seite ein Körper: das Minispiel am Kran blendet die vordere Reihe aus
      for (var sx = h.x0 + 20; sx < K; sx += 45) {
        kasten(sx, h.y0 - 1, 0, sx + 3, h.y0 + 2.3, h.h, stahl, stuetzen.y0);
        kasten(sx, h.y1 - 2.3, sx < h.x0 + M.TOR_BREITE ? sockel : 0, sx + 3, h.y1 + 1, h.h, stahl, stuetzen.y1);
        kasten(sx, h.y0, h.h - 3, sx + 3, h.y1, h.h, stahl, g);
        kasten(sx + 0.5, cy - 20, h.h - 4, sx + 2.5, cy + 20, h.h - 3, lampe, g);
      }
      ['y0', 'y1'].forEach(function (k) { g.add(lebt(buendeln(stuetzen[k]))); });
      // Hallentor (rollt nach oben), Docktor in der Grube, Flutwasser
      var tor = new T.Group();
      tor.position.set(K - 1, -cy, h.h);
      kasten(-1, -(h.y1 - h.y0) / 2, -h.h, 1, (h.y1 - h.y0) / 2, -h.h + sockel, mat('#d9d6cc'), tor);
      kasten(-1, -(h.y1 - h.y0) / 2, -h.h + sockel, 1, (h.y1 - h.y0) / 2, 0, GLAS, tor);
      g.add(tor);
      // Einfahrt mit Rolltor, gelb-schwarzem Sturz und Pfosten; dahinter der Stapel Blöcke für den Brückenkran
      var TB = M.TOR_BREITE, rolltor = kasten(h.x0 + 3, h.y1 - 1.6, 0, h.x0 + TB - 1, h.y1 - 0.4, sockel - 3, blechMat('#9aa1a7', 8), g);
      seiten.y1.push(rolltor, kasten(h.x0 + TB - 1, h.y1 - 2.6, 0, h.x0 + TB + 2, h.y1 + 0.6, sockel, stahl, g),
        kasten(h.x0, h.y1 - 2.6, sockel - 3, h.x0 + TB + 2, h.y1 + 0.6, sockel, blechMat('#e0a526', 6), g));
      var stapel = [0, 1, 2].map(function (n) {
        return kasten(M.STAPEL_X - 9.5, cy - 16, n * 12, M.STAPEL_X + 9.5, cy + 16, n * 12 + 11.6, mat(M.ROH.rumpf), g);
      });
      var docktor = kasten(K - 4, gr.y0, -gr.t, K - 0.5, gr.y1, 0, mat('#3d4248'), g);
      var flut = platte(gr.x0, gr.y0, K - 0.5, gr.y1, -gr.t, wasserMat, g);
      flut.visible = false;
      // Ausbau Dockhallen: zweiter, schwerer Brückenkran (Stufe 1), Klimageräte auf dem First (Stufe 2)
      var dockStufe = WT.Logic.ausbauStufe(s, 'docks');
      if (dockStufe >= 1) {
        kasten(K - 66, h.y0 + 2, h.h - 18, K - 56, h.y1 - 2, h.h - 8, mat('#c8502a'), g);
        kasten(K - 68, cy - 8, h.h - 22, K - 54, cy + 8, h.h - 8, mat('#3d4248'), g);
      }
      if (dockStufe >= 2) for (var kx = h.x0 + 40; kx < K - 40; kx += 90) kasten(kx, cy - 6, h.h + 13, kx + 20, cy + 6, h.h + 20, mat('#c9ccd0'), g);
      // Brückenkran unter dem Dach
      var kran = new T.Group(), gelb = altMat('#e0a526');
      kasten(-3, h.y0 + 2, h.h - 16, 3, h.y1 - 2, h.h - 9, gelb, kran);
      var katze = kasten(-5, -6, h.h - 19, 5, 6, h.h - 9, mat('#3d4248'), kran);
      var seil = kasten(-0.3, -0.3, 0, 0.3, 0.3, 1, mat('#222222'), kran);
      var last = kasten(-9.5, -16, 0, 9.5, 16, 12, mat(M.ROH.rumpf), kran);   // Block quer zum Schiff, wie auf dem Stapel
      g.add(kran);
      Object.keys(seiten).forEach(function (k) { seiten[k].forEach(lebt); });
      stapel.concat(docktor, flut, rolltor).forEach(lebt);
      hallen.push({ h: h, seiten: seiten, stuetzen: stuetzen, tor: tor, docktor: docktor, flut: flut, kran: kran, katze: katze, seil: seil, last: last,
        rolltor: rolltor, sockel: sockel, auf: 0, stapel: stapel, animT: null });
      zone(z, 'halle:' + i, h.x0, h.y0, -gr.t, h.x1, h.y1, h.h + 3);
    });
    // Pierkräne: der zweite kommt mit der zweiten Dockhalle
    kraene = M.kraeneVon(s).map(function (k) {
      var farbe = altMat(k.farbe), dunkel = altMat(k.dunkel);
      kasten(k.x - 11, k.y - 9, 2, k.x + 11, k.y + 9, 9, dunkel, g);
      kasten(k.x - 6, k.y - 6, 9, k.x + 6, k.y + 6, k.h, farbe, g);
      for (var zz = 20; zz < k.h; zz += 22) kasten(k.x - 6.5, k.y - 6.5, zz, k.x + 6.5, k.y + 6.5, zz + 1.5, dunkel, g);
      var dreh = new T.Group();
      dreh.position.set(k.x, -k.y, 0);
      var reich = 170 + k.kai * 35, zk = k.h + 6;
      kasten(-9, -9, k.h, 9, 9, k.h + 12, farbe, dreh);
      kasten(-12, -10, k.h + 2, -4, -4, k.h + 10, mat('#e9e5da'), dreh);   // Führerhaus
      kasten(-45, -3, zk - 1, reich, 3, zk + 4, farbe, dreh);
      kasten(-52, -7, zk - 10, -38, 7, zk + 4, mat('#6b6f73'), dreh);       // Gegengewicht
      kasten(-1.5, -1.5, zk + 4, 1.5, 1.5, zk + 26, farbe, dreh);
      dreh.add(tanne(0, 0, zk + 26, 24));   // Weihnachtsbaum oben am Kran (nur im Advent)
      var seil = lebt(kasten(-0.3, -0.3, 0, 0.3, 0.3, 1, mat('#222222'), dreh));
      // Last am Haken: je Gewerk ein anderes Ausrüstungsteil unter einer gelben Traverse mit Anschlagseilen
      var last = new T.Group(), teile = {};
      kasten(-7, -0.8, 11.5, 7, 0.8, 12.7, mat('#e0a526'), last);   // Traverse
      [-5, 5].forEach(function (x) { kasten(x - 0.2, -0.2, 8, x + 0.2, 0.2, 11.5, mat('#222222'), last); });
      AUSRUEST_TEILE.forEach(function (g) { teile[g] = new T.Group(); last.add(teile[g]); });
      kasten(-6.5, -5, 0, 6.5, 5, 1.2, mat('#3d4248'), teile.maschine);    // Motor auf Grundrahmen
      kasten(-6, -4, 1.2, 6, 4, 6.5, mat('#4f6b5a'), teile.maschine);
      kasten(-4, -2.5, 6.5, 3, 2.5, 8, mat('#6d747a'), teile.maschine);
      kasten(3.5, -3, 1.2, 6.5, 3, 5, mat('#b03a2e'), teile.maschine);
      [-3.4, 3.4].forEach(function (x) {                                // zwei Kabeltrommeln
        walze(x, -2.5, 0, 7, 3.2, mat('#8a6d3b'), teile.elektro);
        walze(x, -2.5, 1, 6, 3.35, mat('#2b2f33'), teile.elektro);
      });
      kasten(-6, -3, 0, 6, 3, 8.5, mat('#a3abb3'), teile.technik);      // Schaltschrank-Reihe
      [-3, 0, 3].forEach(function (x) { kasten(x - 1.3, 3, 1.5, x + 1.3, 3.2, 7.5, mat('#2f6fb0'), teile.technik); });
      kasten(-6.5, -4.5, 0, 6.5, 4.5, 7.5, mat('#ecebe6'), teile.innenausbau);   // Kabinenmodul mit Fensterband
      kasten(-5.5, 4.4, 3, 5.5, 4.7, 5.5, mat('#3b5566'), teile.innenausbau);
      dreh.add(last);
      fluter = fluter || lampenMat('#fff3d6');   // Flutlichter unter dem Ausleger, nachts an
      [0.45, 0.8].forEach(function (a) {
        kasten(reich * a - 2.5, -2.5, zk - 3, reich * a + 2.5, 2.5, zk - 1, fluter, dreh);
        kegel(reich * a, 0, zk - 3, 15, zk + 5, dreh);
      });
      var warn = new T.MeshStandardMaterial({ color: '#5a1a10', emissive: '#ff3c28', emissiveIntensity: 0 });
      kasten(-1.5, -1.5, zk + 26, 1.5, 1.5, zk + 28, warn, dreh);
      g.add(buendeln(dreh));
      return { k: k, dreh: dreh, seil: seil, last: last, teile: teile, reich: reich, zk: zk, warn: warn };
    });
    hallenZonen = z;
    return buendeln(g);
  }

  // aus: seitlicher Ausschlag der Last am unteren Ende (quer = entlang y, sonst entlang x)
  function seilSetzen(seil, x, y, oben, unten, aus, quer) {
    var l = Math.max(0.5, oben - unten), d = aus || 0;
    seil.position.set(x + (quer ? 0 : d / 2), y + (quer ? d / 2 : 0), (oben + unten) / 2);
    seil.scale.set(0.6, 0.6, Math.hypot(l, d));
    seil.rotation.set(quer ? Math.atan2(d, l) : 0, quer ? 0 : -Math.atan2(d, l), 0);
  }
  // Pendel der Last: fährt der Aufhängepunkt an oder bremst, bleibt die Last zurück und schwingt nach.
  // z merkt sich den Zustand, punkt = Lage des Aufhängepunkts (in Bewegungsrichtung), dt = Spielzeit der Animation.
  var SCHWERE = 49;   // Einheiten/s² (1 Einheit ≈ 0,2 m)
  function pendel(z, punkt, dt, laenge) {
    if (z.pp == null || dt <= 0) { z.pp = punkt; z.pv0 = 0; z.px = z.px || 0; z.pv = z.pv || 0; return z.px; }
    var v = (punkt - z.pp) / dt;
    z.pv -= v - z.pv0;   // Ruck am Aufhängepunkt: die Last will bleiben, wo sie ist
    z.pp = punkt; z.pv0 = v;
    z.pv += -SCHWERE / Math.max(10, laenge) * z.px * dt;
    z.pv *= Math.exp(-0.45 * dt);
    z.px = I.klemm(z.px + z.pv * dt, -laenge * 0.25, laenge * 0.25);
    return z.px;
  }

  // Minispiel am Kran: { halle, x (Kranbahn), haken (Höhe), aus (Ausschlag), c (gesetzte Blöcke) } oder null
  var gefuehrt = null;
  // Aufschnitt, Tore, Flutwasser und Brückenkran je Halle
  function hallenAnimieren(s, aus) {
    var kx = kamera.position.x, ky = -kamera.position.y;
    hallen.forEach(function (e, i) {
      if (!e) return;
      var h = e.h, gr = h.g, cy = (gr.y0 + gr.y1) / 2, a = aus && aus.dock === i ? aus : null;
      e.seiten.y0.forEach(function (m) { m.visible = ky > h.y0; });
      e.seiten.y1.forEach(function (m) { m.visible = ky < h.y1; });
      var spiel = gefuehrt && gefuehrt.halle === i;
      e.stuetzen.y0.visible = !spiel || ky > h.y0; e.stuetzen.y1.visible = !spiel || ky < h.y1;
      e.seiten.hinten[0].visible = kx > h.x0;
      e.tor.visible = kx < M.KAI || !!a;
      e.tor.scale.z = 1 - 0.85 * (a ? a.tor : 0);
      e.docktor.position.z = -gr.t / 2 - (a ? a.senkung : 0) * gr.t * 0.95;
      e.flut.visible = !!a && a.wasser > -gr.t + 0.3;
      if (a) e.flut.position.z = a.wasser;
      var p = s.projekte.filter(function (x) { return x.phase === 'dock' && x.dock === i; })[0];
      var dA = e.animT == null ? 0 : Math.max(0, zt.animT - e.animT);
      e.animT = zt.animT;
      var k = kranTakt(e, p, !!p && I.aktiv(p, 'dock') && !a && !spiel, dA);
      if (spiel && e.takt) {   // Minispiel (kran.js) steuert Kran, Seil und Zahl der gesetzten Blöcke
        e.takt.c = gefuehrt.c; e.takt.schritt = 0; e.takt.t = 0;
        k = { x: gefuehrt.x, haken: gefuehrt.haken, last: false, stapel: k.stapel };
        dA = 0;
      }
      e.kran.position.x = k.x;
      e.katze.position.set(0, -cy, h.h - 14);
      var ausH = pendel(e.schwung || (e.schwung = {}), k.x, dA, h.h - 19 - k.haken);
      if (spiel) ausH = gefuehrt.aus;
      seilSetzen(e.seil, 0, -cy, h.h - 19, k.haken, ausH);
      e.last.visible = k.last;
      e.last.position.set(ausH, -cy, k.haken - 6);
      e.last.rotation.y = -Math.atan2(ausH, h.h - 19 - k.haken) * 0.6;
      e.stapel.forEach(function (b, n) { b.visible = n < k.stapel; });
      // Rolltor fährt hoch, wenn der Blocktransporter davor steht
      var wagen = WT.Leben3D && WT.Leben3D.blockwagen[i], nah = wagen && Math.abs(wagen.x - h.x0 - M.TOR_BREITE / 2) < 30 && Math.abs(wagen.y - h.y1) < 75;
      e.auf = I.klemm(e.auf + (nah ? 1 : -1) * dA * 0.8, 0, 1);
      e.rolltor.scale.z = Math.max(0.5, (e.sockel - 3) * (1 - e.auf));
      e.rolltor.position.z = e.sockel - 3 - e.rolltor.scale.z / 2;
    });
    hallenBlink.emissiveIntensity = hell < 0.55 && Math.sin(zt.echtT * 2.4) > 0.2 ? 3 : 0;
  }

  // Brückenkran im Takt: Block vom Stapel an der Einfahrt holen, über das Dock fahren und vorn am Schiff absetzen.
  // Erst beim Absetzen wächst der Rumpf um eine Sektion (k.c). Läuft das Spiel schneller, holt k.c auf.
  var TAKT = [['senken', 0.5], ['anschlagen', 0.25], ['heben', 0.5], ['hin', 0], ['ab', 0.6], ['loesen', 0.25], ['auf', 0.4], ['zurueck', 0]];
  function kranTakt(e, p, arbeitet, dA) {
    var h = e.h, gr = h.g, oben = h.h - 30;
    if (!p) { e.takt = null; return { x: gr.x0 + 25, haken: oben, last: false, stapel: 0 }; }
    var N = I.bloeckeVon(p), soll = I.platzierteSektionen(p, N), k = e.takt;
    if (!k || k.id !== p.id) k = e.takt = { id: p.id, c: Math.max(0, soll - 1), schritt: 0, t: 0 };
    k.c = I.klemm(k.c, soll - 1, soll);
    var m = M.masse(p.typ, 0, 0, -gr.t + 4);
    var zielX = gr.x0 + (gr.x1 - gr.x0 - m.L) / 2 + (Math.min(k.c, N - 1) + 0.5) / N * m.L, zielH = m.zk + m.top * 0.9;
    var rest = N - k.c, greifH = Math.min(3, rest) * 12, weg = Math.max(0.5, Math.abs(zielX - M.STAPEL_X) / 170);
    if (arbeitet && (k.schritt > 0 || k.t > 0 || k.c < soll)) {
      k.t += dA;
      while (k.t >= (TAKT[k.schritt][1] || weg)) {
        k.t -= TAKT[k.schritt][1] || weg;
        if (TAKT[k.schritt][0] === 'loesen') k.c = Math.min(k.c + 1, N);
        k.schritt = (k.schritt + 1) % TAKT.length;
        if (k.schritt === 0) { if (k.c >= soll) k.t = 0; break; }
      }
    }
    var name = TAKT[k.schritt][0], u = k.t / (TAKT[k.schritt][1] || weg), w = u * u * (3 - 2 * u);
    var traegt = ['heben', 'hin', 'ab', 'loesen'].indexOf(name) >= 0;
    var x = { hin: M.STAPEL_X + (zielX - M.STAPEL_X) * w, zurueck: zielX + (M.STAPEL_X - zielX) * w }[name];
    if (x == null) x = ['ab', 'loesen', 'auf'].indexOf(name) >= 0 ? zielX : M.STAPEL_X;
    var haken = { senken: oben + (greifH - oben) * w, anschlagen: greifH, heben: greifH + (oben - greifH) * w,
      ab: oben + (zielH - oben) * w, loesen: zielH, auf: zielH + (oben - zielH) * w }[name];
    return { x: x, haken: haken == null ? oben : haken, last: traegt, stapel: Math.min(3, rest) - (traegt ? 1 : 0) };
  }

  // Pierkran im Takt: am Pier anschlagen, heben, zum Schiff schwenken, an Deck absetzen, zurück.
  // Das Teil passt zum Gewerk, das gerade am Schiff arbeitet (reihum, wenn mehrere arbeiten).
  var AUSRUEST_TEILE = ['maschine', 'elektro', 'technik', 'innenausbau'];
  var PIER_TAKT = [['anschlagen', 1.2], ['heben', 1.6], ['hin', 0], ['senken', 1.4], ['loesen', 1], ['auf', 1.2], ['zurueck', 0]];
  function kraneZiel(s, e) {
    var k = e.k, ziel = null;
    amKai.forEach(function (a) {
      var p = a.p;
      if (!a.liegt || p.gestoppt || (p.phase !== 'ausruestung' && p.phase !== 'nachbesserung')) return;
      if (s.docks.length > 1 && (p.kai || 0) !== k.kai) return;
      var gewerke = AUSRUEST_TEILE.filter(function (g) { return p.arbeit[g] && I.anteil(p, g) < 1; });
      if (!gewerke.length) gewerke = ['technik'];   // Nachbesserung: Ersatzteile
      ziel = { m: a.m, gewerke: gewerke };
    });
    return ziel;
  }
  function kraeneAnimieren(s) {
    var dA = Math.max(0, Math.min(1, zt.animT - (kraeneAnimieren.t == null ? zt.animT : kraeneAnimieren.t)));
    kraeneAnimieren.t = zt.animT;
    kraene.forEach(function (e) {
      var k = e.k, ziel = kraneZiel(s, e), tk = e.takt;
      var ruheW = k.w0 + Math.sin(zt.animT * 0.12 + k.kai * 2) * 0.05, ruheR = e.reich - 20;
      var w = ruheW, r = ruheR, haken = e.zk - 30, traegt = false;
      if (ziel || tk) {
        if (!tk) {   // neuer Takt: Teil am Pier (landseitig neben dem Kran), Ziel an Deck nahe beim Kran
          var m = ziel.m, n = (e.zaehler = (e.zaehler || 0) + 1);
          var tx = Math.max(m.x + 15, Math.min(m.x + m.L - 15, k.x + ((n * 37) % 80) - 40));
          var ty = m.y + ((n * 13) % 3 - 1) * m.B * 0.2, ax = k.x - 38, ay = k.y;
          tk = e.takt = { schritt: 0, t: 0, teil: ziel.gewerke[n % ziel.gewerke.length],
            w0: Math.atan2(ay - k.y, ax - k.x), r0: Math.hypot(ax - k.x, ay - k.y),
            w1: Math.atan2(ty - k.y, tx - k.x), r1: Math.min(e.reich - 4, Math.hypot(tx - k.x, ty - k.y)),
            z1: m.zk + m.top + 1 };
          tk.weg = Math.max(1.5, Math.abs(winkelDiff(tk.w1, tk.w0)) * 2.2);
        }
        tk.t += dA;
        var schritt = PIER_TAKT[tk.schritt], dauer = schritt[1] || tk.weg;
        if (tk.t >= dauer) {
          tk.t -= dauer; tk.schritt++;
          if (tk.schritt >= PIER_TAKT.length) { e.takt = null; tk.schritt = PIER_TAKT.length - 1; tk.t = dauer; }
        }
        var name = PIER_TAKT[tk.schritt][0], f = Math.min(1, tk.t / (PIER_TAKT[tk.schritt][1] || tk.weg));
        var glatt = f * f * (3 - 2 * f), oben = Math.min(e.zk - 30, 125), unten = 3;
        var beiPier = name === 'anschlagen' || name === 'heben';
        if (name === 'hin' || name === 'zurueck') {
          var von = name === 'hin' ? 0 : 1, nach = 1 - von;
          w = [tk.w0, tk.w1][von] + winkelDiff([tk.w1, tk.w0][von], [tk.w0, tk.w1][von]) * glatt;
          r = [tk.r0, tk.r1][von] + ([tk.r0, tk.r1][nach] - [tk.r0, tk.r1][von]) * glatt;
          haken = oben;
        } else {
          w = beiPier ? tk.w0 : tk.w1; r = beiPier ? tk.r0 : tk.r1;
          haken = { anschlagen: unten, heben: unten + (oben - unten) * glatt, senken: oben + (tk.z1 - oben) * glatt,
            loesen: tk.z1, auf: tk.z1 + (oben - tk.z1) * glatt }[name];
        }
        traegt = name === 'heben' || name === 'hin' || name === 'senken' || (name === 'anschlagen' && f > 0.5) || (name === 'loesen' && f < 0.5);
        if (!ziel && !traegt && (name === 'anschlagen' || name === 'zurueck')) e.takt = null;   // Arbeit vorbei: Takt endet ohne Last
        AUSRUEST_TEILE.forEach(function (g) { e.teile[g].visible = g === tk.teil; });
      }
      e.dreh.rotation.z = -w;
      var ausP = pendel(e.schwung || (e.schwung = {}), w * r, dA, e.zk - haken - 12);   // Bogen, den die Laufkatze zurücklegt
      seilSetzen(e.seil, r, 0, e.zk, haken + 12, -ausP, true);
      e.last.visible = traegt;
      e.last.position.set(r, -ausP, haken);   // Bogenrichtung (wachsendes w) ist im gedrehten Ausleger −y
      e.last.rotation.x = Math.atan2(-ausP, e.zk - haken - 12) * 0.6;
      e.warn.emissiveIntensity = hell < 0.55 && Math.sin(zt.echtT * 3 + 1 + k.kai) > 0 ? 3 : 0;
      if (hell < 0.45) [0.45, 0.8].forEach(function (a) {   // Lichtschein der Flutlichter (Ausleger dreht um -w)
        var rr = e.reich * a;
        lichtPunkt(k.x + Math.cos(w) * rr, k.y + Math.sin(w) * rr, e.zk - 3, 22, 'rgba(255,240,205,0.5)');
      });
    });
  }
  function winkelDiff(nach, von) { return Math.atan2(Math.sin(nach - von), Math.cos(nach - von)); }

  // Blocklager: fertige Blöcke warten auf die Montage im Dock
  function blocklager(s) {
    var n = 0;
    s.projekte.forEach(function (p) {
      var N = I.bloeckeVon(p);
      if (p.phase === 'bloecke') n += Math.floor(I.anteil(p, 'bloecke') * N + 1e-6);
      if (p.phase === 'dock') n += N - I.platzierteSektionen(p, N);
    });
    n = Math.min(n, 20);
    if (n === lagerStand) return;
    lagerStand = n;
    if (lagerGruppe) welt3.remove(lagerGruppe);
    lagerGruppe = new T.Group();
    var Lg = M.LAGER;
    for (var i = 0; i < n; i++) {
      var x = Lg.x0 + (i % 5) * 31, y = Lg.y0 + Math.floor(i / 5) % 2 * 30, z = Math.floor(i / 10) * 15;
      kasten(x, y, z, x + 27, y + 26, z + 14, mat(M.ROH.rumpf), lagerGruppe);
    }
    welt3.add(lagerGruppe);
  }

  /* ---------- Schiffe ------------------------------------------------------ */
  // Rumpf von tau0 bis tau1 (0 = Kiel, 1 = Deck), vom Heck bis zum Anteil sicht
  // t0 und t1 dürfen Funktionen von u sein (geschwungener Streifen)
  function rumpfBand(m, sicht, t0, t1, weit, ab) {
    var us = [], pos = [];
    for (var u = ab || 0; u < sicht - 1e-4; u += 0.02) us.push(u);
    us.push(sicht);
    function tau(u, k) { var a = typeof t0 === 'function' ? t0(u) : t0, b = typeof t1 === 'function' ? t1(u) : t1; return a + (b - a) * k / 8; }
    for (u = Math.max(0.9, ab || 0); u < sicht - 1e-4; u += 0.005) us.push(u);   // Bug feiner: Wulst und Steven
    us.sort(function (a, b) { return a - b; });
    us = us.filter(function (u, i) { return i === 0 || u - us[i - 1] > 1e-3; });
    function p(u, t, s) { return [(u + M.vorbau(u, t, m.f)) * m.L, -s * M.breite(u, t, m.f) * m.B / 2 * weit, rumpfZ(m, u, t)]; }
    function w(u, t) { return [u * m.L / 24, t * m.top / 6]; }   // Bildkoordinaten: eine Platte 12 × 3
    var uv = [];
    [1, -1].forEach(function (s) {
      for (var j = 0; j < us.length - 1; j++) {
        for (var k = 0; k < 8; k++) {
          var ta = tau(us[j], k), tb = tau(us[j + 1], k), tc = tau(us[j + 1], k + 1), td = tau(us[j], k + 1);
          var a = p(us[j], ta, s), b = p(us[j + 1], tb, s), c = p(us[j + 1], tc, s), d = p(us[j], td, s);
          pos.push.apply(pos, a.concat(b, c, a, c, d));
          var wa = w(us[j], ta), wb = w(us[j + 1], tb), wc = w(us[j + 1], tc), wd = w(us[j], td);
          uv.push.apply(uv, wa.concat(wb, wc, wa, wc, wd));
        }
      }
    });
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
  // Höhe eines Rumpfpunkts: tau 0 = Kiel, 1 = Deck; zum Bug hin hebt der Sprung das Deck an
  function rumpfZ(m, u, t) { return (t + t * t * M.sprung(u, m.f)) * m.top; }
  function deckZ(m, u) { return rumpfZ(m, u, 1); }
  // Querschnitt des Rumpfs an der Stelle u (für Schnittfläche und Blocknähte)
  function querschnitt(m, u, weit) {
    var oben = [], unten = [];
    for (var k = 0; k <= 6; k++) {
      var t = k / 6, b = M.breite(u, t, m.f) * m.B / 2 * weit;
      oben.push([b, rumpfZ(m, u, t)]);
      unten.unshift([-b, rumpfZ(m, u, t)]);
    }
    return oben.concat(unten);
  }
  // Einzelner Rumpfblock von Anteil u0 bis u1 (Minispiel am Kran), Ursprung oben in der Mitte des Blocks.
  // vorschau: durchscheinend gelb für die Stelle, an die er gehört
  function rumpfStueck(m, u0, u1, vorschau) {
    var g = new T.Group(), innen = new T.Group(), far = M.ROH;
    var gelb = vorschau && new T.MeshBasicMaterial({ color: '#ffd23c', transparent: true, opacity: 0.15, depthWrite: false, side: T.DoubleSide, fog: false });
    function haut(geo, material) {
      var k = new T.Mesh(geo, gelb || material);
      if (!vorschau) k.castShadow = k.receiveShadow = true;
      innen.add(k);
    }
    haut(rumpfBand(m, u1, 0, m.tw, 1, u0), rumpfMat(far.boden));
    haut(rumpfBand(m, u1, m.tw, 1, 1, u0), rumpfMat(far.rumpf));
    if (u0 === 0) { haut(heckFlaeche(m, 0, m.tw), rumpfMat(far.boden)); haut(heckFlaeche(m, m.tw, 1), rumpfMat(far.rumpf)); }
    var us = [];
    for (var u = u0; u < u1 - 1e-4; u += 0.02) us.push(u);
    us.push(u1);
    haut(deckFlaeche(m, us), jahresDach('#7d6a5e'));
    // Schnittkanten: beim Block dunkle Stirnflächen mit heller Kante, bei der Vorschau Leuchtlinien
    [u0, u1].forEach(function (us0) {
      var q = querschnitt(m, us0, 1.012), x = us0 * m.L;
      if (!vorschau && (us0 > 0 && us0 < 1)) prisma(querschnitt(m, us0, 0.99), 'x', x + (us0 === u0 ? 0.1 : -0.7), x + (us0 === u0 ? 0.7 : -0.1), mat('#3b3f44'), innen);
      var linie = new T.Line(new T.BufferGeometry().setFromPoints(q.concat([q[0]]).map(function (p) { return new T.Vector3(x, -p[0], p[1]); })),
        new T.LineBasicMaterial({ color: vorschau ? '#ffe27a' : '#d9d3c4', fog: false }));
      innen.add(linie);
    });
    var top = deckZ(m, u1), mitte = (u0 + u1) / 2 * m.L;
    if (!vorschau) {   // Anschlagseile von der Traverse zu den vier Ecken
      [[u0, 1], [u0, -1], [u1, 1], [u1, -1]].forEach(function (e) {
        var u = e[0] + (e[0] === u0 ? 0.15 : -0.15) * (u1 - u0);
        stange(mitte, 0, top + 9, u * m.L, e[1] * M.breite(u, 1, m.f) * m.B * 0.38, deckZ(m, u), 0.45, mat('#22262a'), innen);
      });
      kasten(mitte - 2, -m.B * 0.12, top + 8, mitte + 2, m.B * 0.12, top + 10.5, mat('#e0a526'), innen);
    }
    innen.position.set(-mitte, 0, -top);
    g.add(innen);
    g.userData.mat = gelb;
    return g;
  }
  // Heck: Fläche zwischen linker und rechter Hinterkante (folgt auch dem überhängenden runden Heck)
  function heckFlaeche(m, t0, t1) {
    var pos = [];
    for (var k = 0; k < 8; k++) {
      var ta = t0 + (t1 - t0) * k / 8, tb = t0 + (t1 - t0) * (k + 1) / 8;
      function pk(t, s) { return [M.vorbau(0, t, m.f) * m.L, -s * M.breite(0, t, m.f) * m.B / 2, rumpfZ(m, 0, t)]; }
      var a = pk(ta, 1), b = pk(ta, -1), c = pk(tb, -1), d = pk(tb, 1);
      pos.push.apply(pos, a.concat(b, c, a, c, d));
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(pos.map(function () { return 0; }).slice(0, pos.length / 3 * 2), 2));
    g.computeVertexNormals();
    return g;
  }

  // Stahlplatten: helles Bild mit versetzten Nähten und leichten Laufspuren, eingefärbt mit der Rumpffarbe
  var plattenBild = null, nahtBild = null;
  function rumpfMat(farbe) {
    var key = 'rumpf|' + farbe, roh = Object.keys(M.ROH).some(function (k) { return M.ROH[k] === farbe; });
    if (matCache[key]) return matCache[key];
    if (!plattenBild) {
      var c = document.createElement('canvas');
      c.width = c.height = 128;
      var g = c.getContext('2d');
      g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 128, 128);
      for (var i = 0; i < 60; i++) {
        var x = zufall(i * 3.7) * 128, y = zufall(i * 5.1) * 128, l = 15 + zufall(i * 1.3) * 50;
        var v = g.createLinearGradient(0, y, 0, y + l);
        v.addColorStop(0, 'rgba(70,55,45,0.12)'); v.addColorStop(1, 'rgba(70,55,45,0)');
        g.fillStyle = v; g.fillRect(x, y, 1 + zufall(i) * 2, l);
      }
      g.fillStyle = 'rgba(0,0,0,0.2)';
      g.fillRect(0, 0, 128, 1.5); g.fillRect(0, 64, 128, 1.5);   // Längsnähte
      g.fillRect(0, 0, 1.5, 64); g.fillRect(64, 64, 1.5, 64);    // Stoßnähte, versetzt
      plattenBild = new T.CanvasTexture(c);
      plattenBild.colorSpace = T.SRGBColorSpace;
      plattenBild.wrapS = plattenBild.wrapT = T.RepeatWrapping;
      plattenBild.anisotropy = 8;
      // Rohbau in Grundierung: blanke, helle Schweißnähte mit Raupen auf denselben Stößen (eigenes Bild)
      var c2 = document.createElement('canvas');
      c2.width = c2.height = 128;
      g = c2.getContext('2d');
      g.drawImage(c, 0, 0);
      g.fillStyle = 'rgba(232,230,222,0.75)';
      g.fillRect(0, 0, 128, 1.2); g.fillRect(0, 64, 128, 1.2); g.fillRect(0, 0, 1.2, 64); g.fillRect(64, 64, 1.2, 64);
      g.fillStyle = 'rgba(255,255,250,0.5)';
      for (i = 0; i < 128; i += 3) { g.fillRect(i, 0.2, 1.4, 0.8); g.fillRect(i, 64.2, 1.4, 0.8); }
      nahtBild = new T.CanvasTexture(c2);
      nahtBild.colorSpace = T.SRGBColorSpace;
      nahtBild.wrapS = nahtBild.wrapT = T.RepeatWrapping;
      nahtBild.anisotropy = 8;
    }
    return (matCache[key] = new T.MeshStandardMaterial({ color: farbe, map: roh ? nahtBild : plattenBild, roughness: roh ? 0.7 : 0.45, metalness: roh ? 0.05 : 0.2, side: T.DoubleSide }));
  }
  // Stab von Punkt zu Punkt (Weltkoordinaten), d = Dicke
  var X_ACHSE = new T.Vector3(1, 0, 0);
  function stange(x0, y0, z0, x1, y1, z1, d, m, ziel) {
    var dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return null;
    var k = new T.Mesh(rundForm(l, d, d), m);
    k.scale.set(l, d, d);
    k.position.set((x0 + x1) / 2, -(y0 + y1) / 2, (z0 + z1) / 2);
    k.quaternion.setFromUnitVectors(X_ACHSE, new T.Vector3(dx / l, -dy / l, dz / l));
    return setzen(k, ziel, false);
  }
  // Reling entlang eines Linienzugs [[x, y], ...] in Höhe z: Handlauf, Mitteldraht, Stützen
  // Ein dritter Wert je Punkt hebt die Reling dort an (Sprung zum Bug)
  function reling(punkte, z, m, ziel) {
    var rest = 0;
    for (var i = 0; i < punkte.length - 1; i++) {
      var a = punkte[i], b = punkte[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), za = z + (a[2] || 0), zb = z + (b[2] || 0);
      stange(a[0], a[1], za + 1.8, b[0], b[1], zb + 1.8, 0.35, m, ziel);
      stange(a[0], a[1], za + 0.9, b[0], b[1], zb + 0.9, 0.18, m, ziel);
      for (var d = rest; d < l; d += 4) {
        var q = d / l, x = a[0] + (b[0] - a[0]) * q, y = a[1] + (b[1] - a[1]) * q, zz = za + (zb - za) * q;
        kasten(x - 0.15, y - 0.15, zz, x + 0.15, y + 0.15, zz + 1.8, m, ziel).castShadow = false;
      }
      rest = d - l;
    }
  }
  var BULLAUGE = new T.CylinderGeometry(1, 1, 2, 12);   // Achse quer zum Schiff
  BULLAUGE.userData.geteilt = true;
  // Reling an Deck, Bullaugen, Ankertaschen (nur fertig lackierte, ganze Rümpfe)
  function rumpfDetails(m, us, fein) {
    var weiss = mat('#eeeeea'), glas = mat('#1c2630', { roughness: 0.15, metalness: 0.4 }), rand = mat('#c9ced3', { metalness: 0.5, roughness: 0.4 });
    [1, -1].forEach(function (s) {
      reling(us.map(function (u) { return [(u + M.vorbau(u, 1, m.f)) * m.L, s * (M.breite(u, 1, m.f) * m.B / 2 - 0.4), deckZ(m, u) - m.top]; }), m.top, weiss, fein);
      // Poller paarweise an Bug und Heck, dicht an der Bordwand
      [0.05, 0.11, 0.86, 0.9].forEach(function (u) {
        var yp = s * (M.breite(u, 1, m.f) * m.B / 2 - 2.2);
        [-1.1, 1.1].forEach(function (d) { walze(u * m.L + d, -yp, deckZ(m, u), deckZ(m, u) + 1.4, 0.55, mat('#2b2e33', { metalness: 0.5 }), fein); });
      });
      var tb = m.tw + (0.84 - m.tw) * 0.55;
      for (var x = m.L * 0.1; x < m.L * 0.86; x += 7) {
        var u = x / m.L, y = s * (M.breite(u, tb, m.f) * m.B / 2 + 0.05), z = tb * m.top;
        if (u > 0.62 && u < 0.86) continue;   // dort steht der Name
        [[1.5, 0.2, rand], [1, 0.35, glas]].forEach(function (b) {
          var bu = new T.Mesh(BULLAUGE, b[2]);
          bu.scale.set(b[0], b[1], b[0]);
          bu.position.set(x, -y, z);
          fein.add(bu);
        });
      }
      var ya = s * M.breite(0.92, 0.82, m.f) * m.B / 2, xa = M.vorbau(0.92, 0.82, m.f) * m.L;
      kasten(m.L * 0.92 + xa - 1.8, ya - 0.5, 0.78 * m.top, m.L * 0.92 + xa + 1.8, ya + 0.5, 0.86 * m.top, mat('#1b1d20'), fein);   // Ankertasche
    });
    var xh = M.vorbau(0, 1, m.f) * m.L + 0.4;
    reling([[xh, -M.breite(0, 1, m.f) * m.B / 2 + 0.4], [xh, M.breite(0, 1, m.f) * m.B / 2 - 0.4]], m.top, weiss, fein);   // am Heck
    // Ankerwinden auf dem Vorschiff: Sockel und liegende Kettentrommel
    [-1, 1].forEach(function (s) {
      var yw = s * m.B * 0.17, xw = m.L * 0.885, zw = deckZ(m, 0.885);
      kasten(xw - 2.2, yw - 1.6, zw, xw + 2.2, yw + 1.6, zw + 1.2, mat('#3d6b4a'), fein);
      walze(xw, yw, zw + 0.6, zw + 3.8, 1.3, mat('#2b2e33', { metalness: 0.5 }), fein).rotation.x = Math.PI / 2;   // liegende Trommel
    });
  }

  // Schaum rund ums Schiff an der Wasserlinie, vorn breiter. Dazu eine Bugwelle, die nur in Fahrt sichtbar ist.
  var schaumBild = null, schaumMat = null, KIEL_GEO = null;
  function schaumBauen(m, g) {
    if (!schaumMat) {
      var c = document.createElement('canvas');
      c.width = 256; c.height = 32;
      var k = c.getContext('2d'), b = k.createImageData(256, 32);
      function flocken(x, y, f) {   // weiches Rauschen, wiederholt sich nach 256 Bildpunkten
        var u = x / 256 * f, v = y / 8, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
        function w(a, bb) { return zufall((a % f) * 13.7 + bb * 91.3 + f); }
        fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv);
        return (w(i, j) * (1 - fu) + w(i + 1, j) * fu) * (1 - fv) + (w(i, j + 1) * (1 - fu) + w(i + 1, j + 1) * fu) * fv;
      }
      for (var y = 0; y < 32; y++) {
        for (var x = 0; x < 256; x++) {
          var f = Math.pow(1 - y / 31, 1.4), n = flocken(x, y, 32) * 0.6 + flocken(x, y * 2, 64) * 0.4 + (zufall(x * 0.37 + y * 7.1) - 0.5) * 0.25;
          var a = I.klemm((n - 0.35) * 1.8 * f, 0, 0.85) * 255, i = (y * 256 + x) * 4;
          b.data[i] = b.data[i + 1] = b.data[i + 2] = a; b.data[i + 3] = 255;
        }
      }
      k.putImageData(b, 0, 0);
      schaumBild = new T.CanvasTexture(c);
      schaumBild.wrapS = T.RepeatWrapping;
      schaumMat = new T.MeshStandardMaterial({ color: '#eef3f2', alphaMap: schaumBild, transparent: true, depthWrite: false, roughness: 0.9 });
    }
    var tw = m.tw, z = tw * m.top + 0.25, pos = [], uv = [], rand = [];
    for (var u = 0; u <= 1.0001; u += 0.025) rand.push([u, 1]);
    for (u = 1; u >= -0.0001; u -= 0.025) rand.push([u, -1]);
    var s = 0, alt = null;
    rand.forEach(function (r, i) {
      var vor = rand[Math.max(0, i - 1)], nach = rand[Math.min(rand.length - 1, i + 1)];
      function pt(q) { return [q[0] * m.L, q[1] * M.breite(q[0], tw, m.f) * m.B / 2]; }
      var p = pt(r), a = pt(vor), c = pt(nach), tx = c[0] - a[0], ty = c[1] - a[1], tl = Math.hypot(tx, ty) || 1;
      var nx = ty / tl, ny = -tx / tl;
      if (nx * (p[0] - m.L / 2) + ny * p[1] < 0) { nx = -nx; ny = -ny; }   // nach außen (weg von der Schiffsmitte)
      var breit = 4 + 10 * Math.max(0, (r[0] - 0.8) / 0.2) + 4 * Math.max(0, (0.1 - r[0]) / 0.1);
      if (alt) s += Math.hypot(p[0] - alt[0], p[1] - alt[1]);
      alt = p;
      pos.push(p[0], -p[1], z, p[0] + nx * breit, -(p[1] + ny * breit), z);
      uv.push(s / 40, 0, s / 40, 1);
    });
    var idx = [];
    for (var i = 0; i < rand.length - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new T.Float32BufferAttribute(pos.map(function (v, j) { return j % 3 === 2 ? 1 : 0; }), 3));
    geo.setIndex(idx);
    var ring = new T.Mesh(geo, schaumMat);
    ring.renderOrder = 1;
    // Bugwelle: zwei Streifen schräg nach hinten außen, Länge je nach Fahrt (scale.x)
    var welle = new T.Group();
    welle.position.set(m.L, 0, z);
    [1, -1].forEach(function (seite) {
      var st = new T.Mesh(EBENE, schaumMat);
      st.scale.set(m.L * 0.45, 7, 1);
      st.position.set(-m.L * 0.21, -seite * m.B * 0.42, 0.05);
      st.rotation.z = seite * 0.32;
      welle.add(st);
    });
    // Kielwasser hinter dem Heck (Spitze am Heck, läuft nach hinten breit und durchsichtig aus)
    var kiel = null;
    if (E) {
      if (!KIEL_GEO) { KIEL_GEO = new T.ShapeGeometry(new T.Shape([new T.Vector2(1, 0.5), new T.Vector2(0, 0), new T.Vector2(0, 1)])); KIEL_GEO.translate(-1, -0.5, 0); KIEL_GEO.userData.geteilt = true; }
      kiel = new T.Mesh(KIEL_GEO, E.kielMat());
      kiel.position.set(0, 0, z + 0.1);
      kiel.renderOrder = 1;
      kiel.visible = false;
      g.add(kiel);
    }
    welle.visible = false;
    g.add(ring, welle);
    g.userData.schaum = { ring: ring, welle: welle, kiel: kiel, hoehe: tw * m.top, L: m.L, B: m.B };
  }

  var namenCache = {};
  function namensSchild(name, farbe) {
    var key = name + farbe;
    if (!namenCache[key]) {
      var c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = 512; c.height = 64;
      g.font = '700 44px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = farbe; g.fillText(name, 256, 34);
      var t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      namenCache[key] = new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
    }
    return namenCache[key];
  }

  // Deck über den Stützstellen us (Anteile der Schiffslänge), hebt sich mit dem Sprung zum Bug
  function deckFlaeche(m, us) {
    var rand = us.map(function (u) { return new T.Vector2((u + M.vorbau(u, 1, m.f)) * m.L, -M.breite(u, 1, m.f) * m.B / 2); })
      .concat(us.slice().reverse().map(function (u) { return new T.Vector2((u + M.vorbau(u, 1, m.f)) * m.L, M.breite(u, 1, m.f) * m.B / 2); }));
    var geo = new T.ShapeGeometry(new T.Shape(rand)), dp = geo.attributes.position;
    for (var i = 0; i < dp.count; i++) dp.setZ(i, deckZ(m, I.klemm(dp.getX(i) / m.L, 0, 1)));
    geo.computeVertexNormals();
    return geo;
  }
  function schiffBauen(m, st) {
    var g = new T.Group(), f = m.f, far = st.lackiert ? f.farben : M.ROH, sicht = st.sicht == null ? 1 : st.sicht;
    if (st.lackiert && (st.extras || []).indexOf('eisklasse') >= 0) far = Object.assign({}, far, { rumpf: '#a3302a', streifen: '#f4f4f0' });   // Eisklasse: roter Rumpf
    function huelle(geo, farbe) { setzen(new T.Mesh(geo, rumpfMat(farbe)), g); }
    huelle(rumpfBand(m, sicht, 0, m.tw, 1), far.boden);
    huelle(rumpfBand(m, sicht, m.tw, 1, 1), far.rumpf);
    huelle(heckFlaeche(m, 0, m.tw), far.boden);
    huelle(heckFlaeche(m, m.tw, 1), far.rumpf);
    if (st.lackiert) {
      var sw = f.schwung;
      if (sw) {   // geschwungener Streifen: steigt vom Heck zum Bug an
        var t0 = function (u) { return sw[0] + (sw[1] - sw[0]) * Math.pow(u, 1.6); };
        huelle(rumpfBand(m, sicht, t0, function (u) { return Math.min(0.97, t0(u) + sw[2]); }, 1.006), far.streifen);
        huelle(rumpfBand(m, sicht, 0.9, 0.92, 1.006), far.streifen);   // dünne Linie unter dem Deck
      } else huelle(rumpfBand(m, sicht, 0.84, 0.88, 1.01), far.streifen);
      huelle(rumpfBand(m, sicht, m.tw, m.tw + 0.03, 1.004), '#2a2d31');   // Wasserpass
    }
    if (f.fender) {   // Schlepper: dicker Gummifender rundherum
      setzen(new T.Mesh(rumpfBand(m, sicht, 0.8, 0.95, 1.08), mat('#1d1f22', { roughness: 0.9 })), g);
    }
    // Deck, Heckspiegel, Schnittfläche des unfertigen Rumpfs, Blocknähte
    var us = [];
    for (var u = 0; u < sicht - 1e-4; u += 0.02) us.push(u);
    us.push(sicht);
    setzen(new T.Mesh(deckFlaeche(m, us), jahresDach(st.lackiert ? '#5b6168' : '#7d6a5e')), g);   // Schnee und Nässe wie Dächer
    if (sicht < 0.999) prisma(querschnitt(m, sicht, 1), 'x', sicht * m.L - 0.3, sicht * m.L + 0.3, mat('#3b3f44'), g);
    if (!st.lackiert || st.naehte) {
      var N = st.sektionen || 8;
      for (var b = 1; b < N; b++) {
        var ub = b / N;
        if (ub < sicht) prisma(querschnitt(m, ub, 1.012), 'x', ub * m.L - 0.4, ub * m.L + 0.4, mat('#3a2e28'), g);
      }
    }
    var fein = new T.Group();   // kleine Teile, am Ende zu wenigen Körpern zusammengefasst
    aufbautenBauen(m, st, far, g, fein);
    ausstattungBauen(m, st, far, g, fein);
    if (f.sonnendeck && st.lackiert && (st.fertig || st.stufe >= 0.9)) {
      var deckPlan = sonnendeckBauen(m, f.sonnendeck, fein);
      if (deckPlan && st.fertig) {   // Leute gibt es nur am fertigen Schiff
        g.userData.deck = deckPlan;
        if (deckPlan.platz && deckPlan.platz.ball) g.add(lebt(deckPlan.platz.ball));
      }
    }
    if (st.lackiert && sicht >= 1) rumpfDetails(m, us, fein);
    zusammenfassen(fein).children.slice().forEach(function (o) { g.add(o); });
    buendeln(g);
    if (st.lackiert && sicht >= 1) schaumBauen(m, g);
    if (st.lackiert && sicht >= 1 && m.name) {
      var hell = new T.Color(far.rumpf), w = m.L * 0.2, yb = M.breite(0.64, 0.6, m.f) * m.B / 2 + 0.4;
      var schild = namensSchild(m.name, hell.r + hell.g + hell.b > 2 ? '#1f3f6b' : '#f2f2f2');
      [1, -1].forEach(function (seite) {
        var n = new T.Mesh(EBENE, schild);
        n.scale.set(w, w / 8, 1);
        n.position.set(m.L * 0.74, -seite * yb, m.top * 0.58);
        if (seite > 0) n.rotation.x = Math.PI / 2; else n.rotation.set(Math.PI / 2, 0, Math.PI, 'ZYX');
        g.add(n);
      });
    }
    return g;
  }

  // Positionslichter (Backbord rot, Steuerbord grün) an der Brücke, weißes Topplicht auf einem kleinen Mast.
  // Leuchten nur nachts (lampenMats), mit Lichtschein durch die Nachbearbeitung.
  var LICHT = null;
  function schiffsLichter(x1, y0, y1, z1, ziel) {
    if (!LICHT) LICHT = { rot: lampenMat('#ff2a1a'), gruen: lampenMat('#22ff6a'), weiss: lampenMat('#fff6dc') };
    kasten(x1 - 3, y0 - 0.6, z1 - 0.6, x1 - 1.4, y0 + 0.6, z1 + 0.8, LICHT.rot, ziel);   // Bug zeigt nach +x: Backbord liegt bei y0
    kasten(x1 - 3, y1 - 0.6, z1 - 0.6, x1 - 1.4, y1 + 0.6, z1 + 0.8, LICHT.gruen, ziel);
    kasten(x1 - 10.4, -0.4, z1, x1 - 9.6, 0.4, z1 + 9, mat('#6b737b'), ziel);
    kasten(x1 - 10.8, -0.8, z1 + 9, x1 - 9.2, 0.8, z1 + 10.6, LICHT.weiss, ziel);
  }

  // Gelbes Baugerüst rund um einen Aufbau, folgt dem Umriss (auch um die runde Front): Stiele alle 10 Einheiten, Riegel je Lage
  function geruest(U, z0, z1, ziel) {
    var gelb = mat('#e0a526', { roughness: 0.6 }), ab = 1.8, xs = [], k;
    for (k = 0; k < U.xs.length - 1; k += 2) xs.push(U.xs[k]);
    xs.push(U.x1 - 0.5);
    var pkt = xs.map(function (x) { return [x, -(U.halb(x) + ab)]; }).concat([[U.x1 + ab, 0]],
      xs.slice().reverse().map(function (x) { return [x, U.halb(x) + ab]; }));
    var rest = 0;
    for (k = 0; k < pkt.length - 1; k++) {
      var a = pkt[k], b = pkt[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (var z = z0 + 3.5; z <= z1 + 1.5; z += 3.5) stange(a[0], a[1], z, b[0], b[1], z, 0.45, gelb, ziel);
      for (var d = rest; d < l; d += 10) {
        var q = d / l, x = a[0] + (b[0] - a[0]) * q, y = a[1] + (b[1] - a[1]) * q;
        kasten(x - 0.45, y - 0.45, z0, x + 0.45, y + 0.45, z1 + 1.5, gelb, ziel);
      }
      rest = d - l;
    }
  }

  // Aufbau von oben: folgt der Rumpfform (zum Bug schmaler), um ab eingerückt, vorn rund (bei rund weit ausladend), achtern abgerundet.
  // halb(x) = halbe Breite an der Stelle x, xs = Stützstellen, bogen = Bogenlänge entlang der Seite (für das Fensterband)
  function aufbauUmriss(m, a) {
    var x0 = a.x0 * m.L, x1 = a.x1 * m.L, len = x1 - x0, ein = 1 + (a.ab || 0) * m.B * 0.22;
    function rumpfHalb(x) { return Math.max(2, M.breite(I.klemm(x / m.L, 0, 1), 1, m.f) * m.B / 2 - ein); }
    var hw = rumpfHalb((x0 + x1) / 2);
    var cF = a.rund ? Math.min(hw * 1.1, len * 0.3) : Math.min(hw * 0.5, len * 0.2);
    var cA = a.rund === 'beide' ? Math.min(hw * 0.6, len * 0.2) : Math.min(hw * 0.2, len * 0.1);
    function ende(q) { return Math.pow(Math.max(0, 1 - Math.pow(q, 2.4)), 1 / 2.4); }   // Superellipse: voller als ein Halbkreis
    function halb(x) {
      var q = 1;
      if (x > x1 - cF) q = ende((x - x1 + cF) / cF);
      if (x < x0 + cA) q = Math.min(q, ende((x0 + cA - x) / cA));
      return rumpfHalb(x) * q;
    }
    var xs = [], k;
    for (k = 0; k <= 10; k++) xs.push(x0 + cA * (1 - Math.cos(k / 10 * Math.PI / 2)));
    for (k = 1; k < 24; k++) xs.push(x0 + cA + (len - cA - cF) * k / 24);
    for (k = 0; k <= 16; k++) xs.push(x1 - cF + cF * Math.sin(k / 16 * Math.PI / 2));
    var bogen = [0];
    for (k = 1; k < xs.length; k++) bogen.push(bogen[k - 1] + Math.hypot(xs[k] - xs[k - 1], halb(xs[k]) - halb(xs[k - 1])));
    return { x0: x0, x1: x1, cF: cF, cA: cA, hw: hw, halb: halb, xs: xs, bogen: bogen, lehne: 0 };
  }
  // Wie weit ein Punkt nach vorn geneigt zurückweicht (0 hinten, 1 an der Nase)
  function vornGewicht(U, x) { return I.klemm((x - (U.x1 - U.cF * 1.6)) / (U.cF * 1.6), 0, 1); }
  // Körper eines Aufbaus aus dem Umriss: Wände leicht eingezogen, Front nach hinten geneigt (lehne), Fensterband rundum.
  // aus = Rand nach außen (Deckskante), versatz = feste Neigung von unten an (für die Kante oben auf einem geneigten Deck)
  function aufbauKoerper(U, z0, z1, wandM, dachM, abstand, ziel, aus, versatz) {
    var h = z1 - z0, pts = [], k;
    for (k = 0; k < U.xs.length; k++) pts.push(new T.Vector2(U.xs[k], -Math.max(0.2, U.halb(U.xs[k]) + (aus || 0))));
    for (k = U.xs.length - 2; k > 0; k--) pts.push(new T.Vector2(U.xs[k], Math.max(0.2, U.halb(U.xs[k]) + (aus || 0))));
    var geo = new T.ExtrudeGeometry(new T.Shape(pts), { depth: h, bevelEnabled: false, curveSegments: 1 });
    var p = geo.attributes.position, uv = geo.attributes.uv, seite = geo.groups[1] || { start: p.count, count: 0 };
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), q = p.getZ(i) / h, w = vornGewicht(U, x);
      if (i >= seite.start && i < seite.start + seite.count) {   // Fensterband: Bogenlänge entlang der Seite
        var j = 1;
        while (j < U.xs.length - 1 && U.xs[j] < x) j++;
        var t = I.klemm((x - U.xs[j - 1]) / Math.max(1e-6, U.xs[j] - U.xs[j - 1]), 0, 1);
        uv.setXY(i, (U.bogen[j - 1] + (U.bogen[j] - U.bogen[j - 1]) * t) / abstand, q);
      } else uv.setXY(i, x / 30, y / 30);
      p.setX(i, x - ((versatz || 0) + U.lehne * q) * w);
      p.setY(i, y * (1 - 0.03 * q));
    }
    glaetten(geo, 40);
    var k3 = new T.Mesh(geo, [dachM, wandM]);
    k3.position.z = z0;
    return setzen(k3, ziel);
  }
  // Fensterband: ein Fenster je Bildbreite, wiederholt sich entlang des Aufbaus
  function bandMat(wand, reihen, rund, leuchtet) {
    var key = ['band', wand, reihen, rund, leuchtet].join('|');
    if (matCache[key]) return matCache[key];
    var t = fensterBild(wand, 1, reihen, rund).map(function (b) { var c = b.clone(); c.wrapS = T.RepeatWrapping; c.needsUpdate = true; return c; });
    var m = new T.MeshStandardMaterial({ map: t[0], roughness: 0.6 });
    if (leuchtet) { m.emissiveMap = t[1]; m.emissive = new T.Color('#ffffff'); m.emissiveIntensity = 0; nachtMats.push(m); }
    if (!rund) innenRaum(m, 1, reihen);
    return (matCache[key] = m);
  }

  // Viehdeck: offene Lüftungsschlitze mit schrägen Lamellen, reihen = Schlitze übereinander, ein Feld je Bildbreite
  function lamellenMat(wand, reihen) {
    var key = 'lam|' + wand + '|' + reihen;
    if (matCache[key]) return matCache[key];
    var c = document.createElement('canvas'), h = reihen * 48;
    c.width = 64; c.height = h;
    var k = c.getContext('2d');
    k.fillStyle = wand; k.fillRect(0, 0, 64, h);
    for (var r = 0; r < reihen; r++) {
      var y = r * 48;
      k.fillStyle = '#1c2023'; k.fillRect(7, y + 9, 50, 30);
      k.fillStyle = I.mischenHex(wand, '#000000', 0.3);
      for (var j = 0; j < 5; j++) k.fillRect(7, y + 11 + j * 6, 50, 2.5);
      k.fillStyle = 'rgba(70,55,35,0.18)'; k.fillRect(0, y + 39, 64, 9);   // Schmutzkante unter dem Schlitz
    }
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.anisotropy = 8;
    return (matCache[key] = new T.MeshStandardMaterial({ map: t, roughness: 0.75 }));
  }

  function aufbautenBauen(m, st, far, g, fein) {
    var f = m.f, n = f.aufbauten.length;
    var zeigen = st.fertig ? n : Math.min(n, Math.ceil(st.stufe * (n + 0.6)));
    var leuchten = st.elektro > 0.4 || st.fertig;
    f.aufbauten.slice(0, zeigen).forEach(function (a, i) {
      var roh = !st.fertig && i === zeigen - 1 && st.stufe < 0.9;   // oberster Teil noch im Rohbau
      var U = aufbauUmriss(m, a), z0 = a.y0 * m.hd, z1 = a.y1 * m.hd, h = z1 - z0;
      U.lehne = h * (a.lamellen ? 0 : a.rund ? 0.3 : 0.14);
      var anzahl = a.fenster || a.luken || a.bullaugen, abstand = a.lamellen ? 9 : (U.x1 - U.x0) / (anzahl || 1);
      var wand = roh ? M.ROH.aufbau : (a.farbe === 'rumpf' && st.lackiert ? far.rumpf : far.aufbau);
      var wandM = a.lamellen ? lamellenMat(wand, a.lamellen)
        : anzahl ? bandMat(wand, a.reihen || 1, !!a.bullaugen, !roh && leuchten && !a.luken) : mat(wand);
      aufbauKoerper(U, z0, z1, wandM, jahresDach(roh ? M.ROH.rumpf : I.mischenHex(far.aufbau, '#9aa3aa', 0.25)), abstand, g);
      if (roh) { geruest(U, z0, z1, fein); return; }   // Deck im Bau: Grundierung, Gerüst außen herum
      var letzte = i === n - 1;
      if (letzte && st.lackiert) {   // Brücke: Nock quer über die volle Breite, Positionslichter an den Enden
        var xn = U.x1 - U.cF - U.lehne - 7, bn = U.halb(xn) + 3;
        if (a.fenster) kasten(xn, -bn, z1 - 1.6, xn + 6, bn, z1 - 0.6, mat(far.aufbau), g);
        schiffsLichter(xn + 7, -(a.fenster ? bn : U.halb(xn)), a.fenster ? bn : U.halb(xn), z1, fein);
      }
      if (st.lackiert) {   // Deckskante, oben ein wenig über die Wand hinaus, mit Reling
        aufbauKoerper(U, z1 - 0.4, z1 + 0.3, mat(I.mischenHex(far.aufbau, '#6b737b', 0.35)), mat(I.mischenHex(far.aufbau, '#6b737b', 0.35)), 10, g, 0.7, U.lehne);
        var rand = [];
        for (var k = 0; k < U.xs.length; k += 2) rand.push([U.xs[k] - U.lehne * vornGewicht(U, U.xs[k]), U.halb(U.xs[k]) * 0.97]);
        var zur = rand.slice().reverse().map(function (r) { return [r[0], -r[1]]; });
        reling(rand.concat(zur, [rand[0]]), z1 + 0.3, mat('#eeeeea'), fein);
      }
    });
    var boote = { kreuzfahrtschiff: [8, 0.2, 0.075], grosskreuzer: [9, 0.18, 0.07], faehre: [5, 0.3, 0.09] }[m.typ];
    if (boote && zeigen >= 2 && st.lackiert) {
      var zB = f.aufbauten[1].y0 * m.hd + 1.5, U1 = aufbauUmriss(m, f.aufbauten[1]);
      for (var b = 0; b < boote[0]; b++) {
        var bx = m.L * (boote[1] + b * boote[2]), yB = U1.halb(bx + m.L * 0.025) + 1.6;   // an der Seitenwand des zweiten Decks
        if (yB < 3) continue;
        [1, -1].forEach(function (s) {
          var bl = m.L * 0.05;
          kasten(bx, s * yB - 1.5, zB, bx + bl, s * yB + 1.5, zB + 1.8, mat('#f07a1a'), fein);
          kasten(bx + bl * 0.08, s * yB - 1.2, zB + 1.8, bx + bl * 0.92, s * yB + 1.2, zB + 3, mat('#f3f1ea'), fein);
          [bx + bl * 0.15, bx + bl * 0.85].forEach(function (dx) { kasten(dx - 0.3, s * yB - 2.2 * s - 0.3, zB, dx + 0.3, s * yB + 0.3, zB + 4.5, mat('#8c939a'), fein); });   // Davits
        });
      }
    }
  }

  // Schornstein im Seitenriss: nach hinten geneigt, oben schmaler, mit Kappe, Band und Zeichen der (erfundenen) Reederei
  function schornsteinBauen(m, sch, far, lackiert, g) {
    var bw = m.B * (sch.b || 0.16), yc = (sch.yc || 0) * m.B, xa = sch.x0 * m.L, xb = sch.x1 * m.L, za = sch.y0 * m.hd, zb = sch.y1 * m.hd;
    var h = zb - za, neig = h * (sch.neig == null ? 0.2 : sch.neig), schmal = (xb - xa) * 0.15;
    function kante(z) { var q = (z - za) / h; return [xa - neig * q, xb - (neig + schmal) * q]; }   // [hinten, vorn] in Höhe z
    function stueck(z0, z1, rand, farbe) {
      var u = kante(z0), o = kante(z1);
      prisma([[u[0] - rand, z0], [u[1] + rand, z0], [o[1] + rand, z1], [o[0] - rand, z1]], 'y', yc - bw - rand, yc + bw + rand, mat(farbe), g);
    }
    stueck(za, zb - 2.6, 0, far.schornstein);
    stueck(zb - 2.6, zb, 0.15, lackiert ? far.kappe || '#1b1d20' : '#1b1d20');
    if (lackiert) {
      var band = far.streifen === far.schornstein ? '#f4f4f0' : far.streifen, zBand = zb - h * 0.3;
      stueck(zBand - 1.4, zBand + 1.4, 0.35, band);
      if (m.f.emblem) {   // Zeichen auf beiden Seiten, mittig zwischen Fuß und Band
        var zm = za + (zBand - 1.4 - za) * 0.55, km = kante(zm), gr = Math.min((zBand - 1.4 - za) * 0.8, (km[1] - km[0]) * 0.75);
        [1, -1].forEach(function (seite) {
          var e = new T.Mesh(EBENE, emblemMat(m.f.emblem, far.emblem || '#f4f4f0'));
          e.scale.set(gr, gr, 1);
          e.position.set((km[0] + km[1]) / 2, -(yc + seite * (bw + 0.08)), zm);
          if (seite > 0) e.rotation.x = Math.PI / 2; else e.rotation.set(Math.PI / 2, 0, Math.PI, 'ZYX');
          g.add(e);
        });
      }
    }
    if (!g.userData.rauch) g.userData.rauch = [(kante(zb)[0] + kante(zb)[1]) / 2, zb + 2];
  }
  // Zeichen der erfundenen Reedereien als einfache Formen (keine echten Logos)
  var emblemCache = {};
  function emblemMat(art, farbe) {
    var key = art + farbe;
    if (emblemCache[key]) return emblemCache[key];
    var c = document.createElement('canvas'), k = c.getContext('2d'), i;
    c.width = c.height = 128;
    k.fillStyle = k.strokeStyle = farbe; k.lineCap = k.lineJoin = 'round';
    k.beginPath();
    if (art === 'stern') {
      for (i = 0; i < 10; i++) { var r = i % 2 ? 22 : 56, w = -Math.PI / 2 + i * Math.PI / 5; k.lineTo(64 + Math.cos(w) * r, 66 + Math.sin(w) * r); }
      k.fill();
    } else if (art === 'welle') {
      k.lineWidth = 11;
      for (i = 0; i < 3; i++) { k.moveTo(12, 36 + i * 28); k.bezierCurveTo(40, 16 + i * 28, 60, 56 + i * 28, 88, 36 + i * 28); k.quadraticCurveTo(104, 26 + i * 28, 116, 36 + i * 28); }
      k.stroke();
    } else if (art === 'moewe') {
      k.lineWidth = 12;
      k.moveTo(10, 58); k.quadraticCurveTo(36, 26, 64, 70); k.quadraticCurveTo(92, 26, 118, 58);
      k.stroke();
      k.beginPath(); k.arc(64, 64, 58, 0.15 * Math.PI, 0.85 * Math.PI); k.lineWidth = 7; k.stroke();
    } else if (art === 'sonne') {
      k.arc(64, 84, 30, Math.PI, 0); k.fill();
      k.lineWidth = 8;
      for (i = 0; i < 7; i++) { var a = Math.PI + (i + 0.5) * Math.PI / 7; k.moveTo(64 + Math.cos(a) * 40, 84 + Math.sin(a) * 40); k.lineTo(64 + Math.cos(a) * 58, 84 + Math.sin(a) * 58); }
      k.moveTo(8, 96); k.lineTo(120, 96); k.stroke();
    } else {   // raute
      k.moveTo(64, 6); k.lineTo(122, 64); k.lineTo(64, 122); k.lineTo(6, 64); k.closePath(); k.fill();
      k.globalCompositeOperation = 'destination-out';
      k.beginPath(); k.moveTo(64, 34); k.lineTo(94, 64); k.lineTo(64, 94); k.lineTo(34, 64); k.closePath(); k.fill();
    }
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return (emblemCache[key] = new T.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.4, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  }

  function ausstattungBauen(m, st, far, g, fein) {
    var f = m.f;
    if (f.luefter && (st.technik > 0.5 || st.fertig)) {   // Lüfterhauben auf dem Viehdeck, je Seite eine Reihe, dazwischen ein Laufsteg
      var lf = f.luefter, va = f.aufbauten.filter(function (a) { return a.lamellen; }).pop(), UL = aufbauUmriss(m, va), zl = va.y1 * m.hd + 0.3;
      var hauben = mat(st.lackiert ? far.aufbau : M.ROH.aufbau), gitter = mat('#2e3338');
      for (var k = 0; k < lf.n; k++) {
        var xl = (lf.x0 + (lf.x1 - lf.x0) * (k + 0.5) / lf.n) * m.L;
        [-1, 1].forEach(function (sd) {
          var yl = sd * UL.halb(xl) * 0.55;
          kasten(xl - 2.6, yl - 2.6, zl, xl + 2.6, yl + 2.6, zl + 3.6, hauben, fein);
          kasten(xl - 2.1, yl - 2.1, zl + 3.6, xl + 2.1, yl + 2.1, zl + 4.6, gitter, fein);
          kasten(xl - 2.9, yl - 2.9, zl + 4.6, xl + 2.9, yl + 2.9, zl + 5.1, hauben, fein);
        });
      }
      kasten(lf.x0 * m.L, -1.4, zl, lf.x1 * m.L, 1.4, zl + 0.5, mat('#8c939a'), fein);   // Laufsteg
    }
    if (f.ladung === 'container') {   // Stapel in Reihen, Farbe je Container
      var cf = ['#b03a2e', '#2e6f9e', '#c9a227', '#4f7f4a', '#d9d9d9', '#7a3b8c', '#c8662e', '#3d5a80'];
      for (var bay = 0; bay < 8; bay++) {
        var cx0 = (0.21 + bay * 0.085) * m.L, cx1 = cx0 + 0.08 * m.L, cHalb = M.breite((cx0 + cx1) / 2 / m.L, 1, m.f) * m.B / 2 - 1.2;
        var reihen = Math.max(2, Math.floor(cHalb * 2 / 3.3)), cb = cHalb * 2 / reihen;
        for (var r = 0; r < reihen; r++) {
          var lagen = 1 + Math.floor(zufall(bay * 7 + r * 3 + 1) * 3.2);
          for (var lg = 0; lg < lagen; lg++) {
            var cy = -cHalb + r * cb, cz = m.top + 0.8 + lg * 3.1;
            kasten(cx0, cy + 0.12, cz, cx1, cy + cb - 0.12, cz + 3, mat(cf[Math.floor(zufall(bay * 31 + r * 5 + lg * 11) * cf.length)]), fein);
          }
        }
      }
    }
    if (f.ladung === 'kies') {   // offener Laderaum mit Süllrand, darin ein Kieshaufen
      var kx0 = 0.2 * m.L, kx1 = 0.9 * m.L, kh = M.breite(0.55, 1, m.f) * m.B / 2 - 1.5, sull = mat('#3b3f44');
      kasten(kx0, -kh, m.top, kx1, -kh + 0.8, m.top + 2, sull, fein);
      kasten(kx0, kh - 0.8, m.top, kx1, kh, m.top + 2, sull, fein);
      kasten(kx0, -kh, m.top, kx0 + 0.8, kh, m.top + 2, sull, fein);
      kasten(kx1 - 0.8, -kh, m.top, kx1, kh, m.top + 2, sull, fein);
      kasten(kx0 + 0.8, -kh + 0.8, m.top + 0.6, kx1 - 0.8, kh - 0.8, m.top + 1, mat('#b39a72', { roughness: 1 }), g);
      [0.32, 0.55, 0.78].forEach(function (u) {
        var berg = setzen(new T.Mesh(KUGEL_GLATT, mat('#c2a77c', { roughness: 1 })), g);
        berg.scale.set(0.11 * m.L, kh * 0.8, 3.2); berg.position.set(u * m.L, 0, m.top + 0.8);
      });
    }
    if (f.kuppeln && (st.stufe > 0.1 || st.fertig)) {
      f.kuppeln.forEach(function (u, i) {
        if (!st.fertig && i / f.kuppeln.length > st.stufe * 1.3) return;
        var r = m.B * 0.36, farbe = mat(st.lackiert ? far.kuppel || '#e9e6dd' : M.ROH.kuppel, { roughness: 0.5 });
        var k = setzen(new T.Mesh(KUGEL_GLATT, farbe), g);
        k.scale.set(r, r, r);
        k.position.set(u * m.L, 0, m.top + r * 0.55);
        walze(u * m.L, 0, m.top, m.top + r * 0.55, r * 0.99, farbe, g);   // Sockel bis zur Mitte der Kugel
      });
    }
    if ((st.extras || []).length && (st.fertig || st.stufe > 0.7)) extrasBauen(m, st.extras, g);
    if (f.schornstein && (st.maschine > 0.4 || st.fertig)) {
      [].concat(f.schornstein).forEach(function (sch) { schornsteinBauen(m, sch, far, st.lackiert, g); });
    }
    var ma = f.mast;
    if (ma && (st.technik > 0.5 || st.fertig)) {
      var mx = ma.x * m.L, mz1 = ma.y1 * m.hd;
      walze(mx, 0, ma.y0 * m.hd, mz1, 0.7, mat('#d8d8d8'), g);
      var radar = kasten(-5, -0.6, -0.6, 5, 0.6, 0.6, mat('#f4f4f4'), g);
      radar.position.set(mx, 0, mz1 - 3);
      g.userData.radar = lebt(radar);
      // Antennen: zwei Funkstäbe, Satellitenkuppel, kleine Rahe mit Signalleuchten
      var weissM = mat('#f4f4f4');
      [-1.6, 1.6].forEach(function (d) { walze(mx - 2, d, mz1 - 1, mz1 + 7, 0.12, weissM, g); });
      var dom = setzen(new T.Mesh(KUGEL_GLATT, weissM), g);
      dom.scale.set(1.4, 1.4, 1.4); dom.position.set(mx + 2.5, 0, mz1 + 0.4);
      kasten(mx - 0.2, -3.5, mz1 - 6, mx + 0.2, 3.5, mz1 - 5.6, mat('#d8d8d8'), g);
      if ((st.flagge || st.fertig) && !st.deko) {   // über die Toppen geflaggt
        var farben = ['#ff4d4d', '#ffd23f', '#3ec1ff', '#ffffff'], top = [mx, mz1], enden = [[0, m.top + 4], [m.L, deckZ(m, 1) + 4]];
        enden.forEach(function (e) {
          for (var k = 1; k < 9; k++) {
            var q = k / 9, x = e[0] + (top[0] - e[0]) * q, z = e[1] + (top[1] - e[1]) * q - Math.sin(q * Math.PI) * 6;
            kasten(x - 1.2, -0.2, z - 1.2, x + 1.2, 0.2, z + 1.2, mat(farben[k % 4]), g);
          }
        });
      }
    }
  }

  /* ---------- Sonnendeck: Außendeck oben auf Kreuzfahrtschiffen und Fähren ----------
     Holzdeck auf dem höchsten langen Aufbau, frei ist, was nicht von Schornstein, Brücke oder Mast belegt ist.
     Im größten freien Stück das Becken mit Whirlpools, an den Rändern Liegen mit Schirmen, achtern eine Rutsche oder ein
     Sportplatz. Auf den runden Heckterrassen darunter ebenfalls Liegen. Gibt den Plan für die Leute zurück (deckLeben in menschen.js),
     dort zeigt y nach links wie bei Three.js. */
  // Holzdeck aus Planken längs des Schiffs: jede etwas anders getönt, dunkle Fugen, nur aus der Nähe zu sehen
  var planken = null;
  function plankenMat() {
    if (planken) return planken;
    planken = new T.MeshStandardMaterial({ color: '#b08a62', roughness: 0.8 });
    planken.onBeforeCompile = function (sh) {
      sh.vertexShader = 'varying vec3 vPlanke;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlanke = position;');
      sh.fragmentShader = 'varying vec3 vPlanke;\n' + sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float pq = vPlanke.y / 0.5, pr = floor(pq), pl = vPlanke.x / 9.0 + fract(pr * 0.37), pn = smoothstep(0.7, 0.15, fwidth(pq));',
        'float pt = fract(sin(pr * 12.9 + floor(pl) * 78.2) * 4375.5), pf = max(step(0.9, fract(pq)), step(0.99, fract(pl)));',
        'diffuseColor.rgb *= 1.0 + pn * ((pt - 0.5) * 0.28 - pf * 0.4);'
      ].join('\n')).replace('#include <emissivemap_fragment>', [   // nachts Lichtinseln der Decklampen (alle 10 Einheiten, siehe liegen)
        '#include <emissivemap_fragment>',
        'float insel = 0.5 + 0.5 * cos(vPlanke.x * 0.62832);',
        'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * (0.16 + 0.34 * insel * insel) * smoothstep(0.6, 0.15, weltWerte.w);'
      ].join('\n'));
    };
    planken.customProgramCacheKey = function () { return 'planken'; };
    return planken;
  }
  // Beckenwasser: Fliesen am Grund (je nach Blickwinkel versetzt, dadurch wirkt es tief), tanzende Lichtnetze, kleine Wellen.
  // sprudeln: Whirlpool mit Blasen
  var beckenMats = {};
  function beckenMat(sprudeln) {
    var m = beckenMats[sprudeln];
    if (m) return m;
    m = beckenMats[sprudeln] = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.09 });
    m.defines.OHNE_SCHNEE = '';
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = 'varying vec3 vBecken; varying vec3 vBlick;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvBecken = position; vBlick = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;');
      sh.fragmentShader = 'varying vec3 vBecken; varying vec3 vBlick;\n' + sh.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float bt = weltWerte.y; vec2 bq = vBecken.xy; vec3 bv = normalize(vBlick);',
        'vec2 bw = vec2(cos(bq.x * 1.3 + bt * 1.7) + cos(dot(bq, vec2(0.9, 1.6)) - bt * 2.1), cos(bq.y * 1.5 - bt * 1.4) + cos(dot(bq, vec2(-1.4, 1.1)) + bt * 1.9));',
        'vec2 grund = bq + bv.xy / max(0.3, -bv.z) * 1.6 + bw * 0.09;',
        'float nahGenug = smoothstep(0.5, 0.12, max(fwidth(bq.x), fwidth(bq.y)));',
        'vec2 fl = abs(fract(grund / 0.9) - 0.5); float fuge = smoothstep(0.43, 0.48, max(fl.x, fl.y)) * nahGenug;',
        'vec2 lp = grund * 0.95 + vec2(sin(grund.y * 1.2 + bt * 0.9), cos(grund.x * 1.1 - bt * 0.8)) * 0.8;',
        'float netz = pow(1.0 - 0.5 * abs(sin(lp.x + bt * 0.4) + sin(lp.y - bt * 0.3)), 5.0);',
        'vec3 wasser = mix(vec3(0.05, 0.42, 0.56), vec3(0.13, 0.62, 0.7), 0.5 + 0.5 * sin(grund.x * 0.35 + grund.y * 0.2));',
        'wasser *= 1.0 - 0.16 * fuge; wasser += vec3(0.2, 0.26, 0.24) * netz * (0.35 + 0.65 * nahGenug);',
        sprudeln ? 'vec2 bz = bq * 2.6 + bw * 0.5; float blasen = sin(bz.x * 1.9 + bt * 5.0) * sin(bz.y * 2.1 - bt * 4.3) + sin(bz.x * 3.7 - bt * 6.1) * sin(bz.y * 3.3 + bt * 5.2); wasser = mix(wasser, vec3(0.8, 0.9, 0.92), smoothstep(0.1, 1.1, blasen) * 0.75);'
          : 'float bahn = abs(mod(grund.y + 2.3, 4.6) - 2.3); wasser = mix(wasser, vec3(0.03, 0.16, 0.34), smoothstep(0.24, 0.16, bahn) * 0.7);',   // dunkle Bahnlinien
        'diffuseColor.rgb = wasser;'
      ].join('\n')).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(bw * 0.07, 0.0, 0.0)).xyz);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.55 * smoothstep(0.6, 0.15, weltWerte.w);');   // nachts von unten beleuchtet
    };
    m.customProgramCacheKey = function () { return 'becken' + sprudeln; };
    return m;
  }
  // Runder Körper aus einem Profil [[Radius, Höhe], …], außen von unten nach oben
  function drehkoerper(x, y, z, profil, m, ziel) {
    var geo = new T.LatheGeometry(profil.map(function (p) { return new T.Vector2(p[0], p[1]); }), profil[0][0] > 1 ? 36 : 9).toNonIndexed();
    geo.rotateX(Math.PI / 2);
    var k = setzen(new T.Mesh(glaetten(geo, 50), m), ziel);
    k.position.set(x, -y, z);
    return k;
  }
  var decklampe = null;
  // Sonnenschirm aus acht Stoffbahnen, dazwischen leicht durchhängend, mit kurzem Volant. teil 0/1: jede zweite Bahn
  var SCHIRM = [];
  function schirmGeo(teil) {
    if (SCHIRM[teil]) return SCHIRM[teil];
    var pos = [], idx = [], R = 3.4;
    for (var p = teil; p < 8; p += 2) for (var i = 0; i <= 6; i++) for (var j = 0; j <= 6; j++) {
      var ro = Math.min(1, i / 5), w = (p + j / 6) / 8 * 2 * Math.PI, bauch = Math.sin(j / 6 * Math.PI), rr = R * ro * (1 - 0.05 * bauch * ro);
      pos.push(Math.cos(w) * rr, Math.sin(w) * rr, 0.75 - 1.15 * ro * ro - 0.25 * ro - 0.1 * ro * bauch - (i === 6 ? 0.3 + 0.12 * bauch : 0));
      if (i < 6 && j < 6) { var a = pos.length / 3 - 1; idx.push(a, a + 7, a + 8, a, a + 8, a + 1); }
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.userData.geteilt = true;
    return (SCHIRM[teil] = g);
  }
  function sonnendeckBauen(m, sd, ziel) {
    var A = m.f.aufbauten, L = m.L, oi = 0;
    A.forEach(function (a, i) { if (a.x1 - a.x0 > 0.3 && a.y1 >= A[oi].y1) oi = i; });
    var a = A[oi], U = aufbauUmriss(m, a), z = a.y1 * m.hd + 0.3, weiss = mat('#f4f2ec'), n = 0;
    // Holzdeck, etwas eingerückt
    var holz = plankenMat();
    aufbauKoerper(U, z - 0.05, z + 0.12, holz, holz, 10, ziel, -1.4, U.lehne || 0);
    // freie Stücke zwischen Schornsteinen, oberen Aufbauten und Mast
    var belegt = [].concat(m.f.schornstein || []).map(function (sc) { return [sc.x0 - 0.012, sc.x1 + 0.012]; });
    A.forEach(function (b, j) { if (j !== oi && b.y0 >= a.y1 - 0.01) belegt.push([b.x0 - 0.02, b.x1 + 0.01]); });
    if (m.f.mast) belegt.push([m.f.mast.x - 0.012, m.f.mast.x + 0.012]);
    var frei = [[a.x0 + 0.015, a.x1 - 0.03]];
    belegt.forEach(function (bl) {
      frei = [].concat.apply([], frei.map(function (fr) {
        if (bl[1] <= fr[0] || bl[0] >= fr[1]) return [fr];
        return [[fr[0], bl[0]], [bl[1], fr[1]]].filter(function (q) { return q[1] - q[0] > 0.012; });
      }));
    });
    if (!frei.length) return null;
    var plan = { sperren: [], liegen: [], whirl: [], rand: 8.4, anzahl: sd.leute || 20 };
    var groesst = frei.reduce(function (p, q) { return q[1] - q[0] > p[1] - p[0] ? q : p; });
    var hinten = frei[0], pool = null, sport = null;
    if (sd.pool !== false) {
      var pm = (groesst[0] + groesst[1]) / 2 * L, pl = Math.min((groesst[1] - groesst[0]) * L * 0.5, 0.09 * L), pb = U.halb(pm) * 0.42;
      pool = [pm - pl / 2, pm + pl / 2, pb];
      plan.pool = [pool[0], pool[1], pb, z + 0.95];
      plan.sperren.push([pool[0] - 1, pool[1] + 1, -pb - 1, pb + 1], [pool[1] + 1.5, pool[1] + 9.5, -pb * 0.6 - 4, pb * 0.6 + 4]);
      // Beckenrand mit blauer Fliesenkante, Wasser etwas tiefer, an den Ecken Leitern aus Edelstahl
      [[pool[0] - 1, -pb - 1, pool[1] + 1, -pb], [pool[0] - 1, pb, pool[1] + 1, pb + 1], [pool[0] - 1, -pb, pool[0], pb], [pool[1], -pb, pool[1] + 1, pb]].forEach(function (k) {
        kasten(k[0], k[1], z, k[2], k[3], z + 1.35, weiss, ziel);
      });
      [[pool[0], -pb, pool[1], -pb + 0.12], [pool[0], pb - 0.12, pool[1], pb], [pool[0], -pb, pool[0] + 0.12, pb], [pool[1] - 0.12, -pb, pool[1], pb]].forEach(function (k) {
        kasten(k[0], k[1], z + 0.5, k[2], k[3], z + 1.2, mat('#1d5f96', { roughness: 0.3 }), ziel);
      });
      platte(pool[0], -pb, pool[1], pb, z + 0.95, beckenMat(false), ziel);
      var stahl = mat('#c9d0d5', { metalness: 0.7, roughness: 0.25 });
      [[pool[0] + 2, 1], [pool[1] - 2, -1]].forEach(function (l) {
        [-0.45, 0.45].forEach(function (d) {
          var bogen = [[-0.5, 1.3], [-0.45, 2.6], [0.1, 3.0], [0.55, 2.6], [0.6, 0.7]].map(function (q) { return new T.Vector3(l[0] + d, l[1] * (pb + 0.4 - q[0] - 0.5), z + q[1]); });
          setzen(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(bogen), 14, 0.08, 7), stahl), ziel);
        });
      });
      [-1, 1].forEach(function (sg) {   // Whirlpools vorn neben dem Becken
        drehkoerper(pool[1] + 5.5, sg * pb * 0.6, z, [[4, 0], [4.05, 1.2], [3.95, 1.45], [3.7, 1.5], [3.45, 1.45], [3.38, 1.2], [3.38, 0.6]], weiss, ziel);
        drehkoerper(pool[1] + 5.5, sg * pb * 0.6, z, [[3.4, 1.12], [0, 1.12]], beckenMat(true), ziel);
        plan.whirl.push([pool[1] + 5.5, sg * pb * 0.6, z + 1.12, 2.2]);
      });
    }
    if (sd.platz && hinten !== groesst && (hinten[1] - hinten[0]) * L > 20) {   // Sportplatz mit Netz achtern
      var sx0 = hinten[0] * L + 2, sx1 = hinten[1] * L - 2, sb = Math.min(U.halb((sx0 + sx1) / 2) - 3, 10);
      sport = [sx0, sx1];
      plan.sperren.push([sx0, sx1, -sb, sb]);
      plan.platz = { x0: sx0, x1: sx1, b: sb, z: z + 0.3, ball: setzen(new T.Mesh(KUGEL, mat('#f7f7f2'))) };
      plan.platz.ball.scale.setScalar(0.42);
      kasten(sx0, -sb, z + 0.1, sx1, sb, z + 0.25, mat('#3f7f5a'), ziel);
      kasten(sx0 + 1, -sb + 1, z + 0.25, sx1 - 1, sb - 1, z + 0.3, mat('#4f9a6c'), ziel);
      kasten((sx0 + sx1) / 2 - 0.15, -sb, z + 0.25, (sx0 + sx1) / 2 + 0.15, sb, z + 3.4, mat('#e8e8e2'), ziel);
    }
    if (sd.rutsche && hinten !== groesst && (hinten[1] - hinten[0]) * L > 14) {   // Wasserrutsche: zwei Schläuche um einen Turm
      var rx = hinten[0] * L + 7, ry = 0, rh = 15;
      walze(rx, ry, z, z + rh + 1.5, 1.7, weiss, ziel);
      ['#f2b705', '#e2462f'].forEach(function (farbe, k) {
        var pts = [];
        for (var q = 0; q <= 1.0001; q += 0.04) {
          var w = q * Math.PI * 4.4 + k * Math.PI;
          pts.push(new T.Vector3(rx + Math.cos(w) * 4.6, -(ry + Math.sin(w) * 4.6), z + rh - q * (rh - 1.5)));
        }
        setzen(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 70, 0.95, 8, false), mat(farbe, { roughness: 0.3 })), ziel);
      });
      sport = [rx - 7, rx + 7];
      plan.sperren.push([rx - 6, rx + 6, -6, 6]);
    }
    // Liegen an beiden Rändern, jede dritte mit Schirm
    var zweiseitig = { side: T.DoubleSide, roughness: 0.9 }, polster = mat('#2f6fb0'), stab = mat('#8c939a');
    var stoff = ['#f2c230', '#e2462f', '#2f8f9a'].map(function (f) { return mat(f, zweiseitig); }), hellStoff = mat('#f6f3ea', zweiseitig);
    var tuecher = ['#e9e4d4', '#e58a5a', '#7fb8a8', '#d9c24f'].map(function (f) { return mat(f, { roughness: 1 }); });
    function schirm(x, y, zz, farbe) {
      walze(x, y, zz, zz + 5.9, 0.13, stab, ziel);
      [farbe, hellStoff].forEach(function (m, teil) { setzen(new T.Mesh(schirmGeo(teil), m), ziel).position.set(x, -y, zz + 5.3); });
      drehkoerper(x, y, zz, [[0.75, 0], [0.75, 0.18], [0.15, 0.35], [0, 0.35]], stab, ziel);   // Fuß
    }
    function liegen(x0, x1, zz, halb, aussen) {
      for (var x = x0 + 2.5; x < x1 - 2; x += 5) {
        if (sport && x > sport[0] - 3 && x < sport[1] + 3) continue;
        [-1, 1].forEach(function (sg) {
          var yy = sg * (halb(x) - aussen);
          if (Math.abs(yy) < 5) return;
          if (pool && x > pool[0] - 2 && x < pool[1] + 10 && Math.abs(yy) < pool[2] + 5) return;
          kasten(x - 0.9, yy - 2, zz, x + 0.9, yy + 2, zz + 0.65, weiss, ziel);
          kasten(x - 0.75, yy - 1.85, zz + 0.65, x + 0.75, yy + 1.85, zz + 0.9, polster, ziel);
          var lehne = kasten(x - 0.75, yy - 0.9, zz, x + 0.75, yy + 0.9, zz + 0.25, polster, ziel);   // Rückenlehne, schräg nach außen
          lehne.position.set(x, -(yy + sg * 1.1), zz + 1.3);
          lehne.rotation.x = -sg * 0.5;
          var tuch = zufall(x * 1.7 + yy);   // auf manchen Liegen liegt ein Handtuch
          if (tuch < 0.55) {
            kasten(x - 0.6, yy - 1.75, zz + 0.88, x + 0.6, yy + 1.75, zz + 0.95, tuecher[Math.floor(tuch * 7.2)], ziel);
            var kopfteil = kasten(x - 0.6, yy - 0.8, zz, x + 0.6, yy + 0.8, zz + 0.06, tuecher[Math.floor(tuch * 7.2)], ziel);
            kopfteil.position.set(x, -(yy + sg * 1.05), zz + 1.46);
            kopfteil.rotation.x = -sg * 0.5;
          }
          plan.liegen.push({ x: x, y: -(yy + sg * 0.3), z: zz + 0.94 });
          if (++n % 3 === 0) {
            schirm(x + 2.4, yy - sg * 0.6, zz, stoff[(n / 3) % 3]);
          }
        });
      }
    }
    frei.forEach(function (fr) { liegen(fr[0] * L, fr[1] * L, z + 0.12, U.halb, 4.6); });
    if (!decklampe) decklampe = lampenMat('#ffd9a0');
    for (var lx = Math.ceil(frei[0][0] * L / 10) * 10; lx < frei[frei.length - 1][1] * L; lx += 10) [-1, 1].forEach(function (sg) {   // Lampen an der Reling
      var ly = sg * (U.halb(lx) - 1.6);
      if (Math.abs(ly) < 4) return;
      walze(lx, ly, z, z + 4.4, 0.09, weiss, ziel);
      drehkoerper(lx, ly, z + 4.3, [[0.1, 0], [0.42, 0.25], [0.42, 0.5], [0.1, 0.75], [0, 0.75]], decklampe, ziel);
    });
    // Heckterrassen: wo der nächste Aufbau weiter vorn beginnt, ist achtern ein offenes Deck
    var terrassen = [];
    A.forEach(function (b, j) {
      var drauf = A.filter(function (c) { return Math.abs(c.y0 - b.y1) < 0.01 && c.x1 - c.x0 > 0.3; })[0];
      if (j === oi || !drauf || drauf.x0 - b.x0 < 0.025 || !b.rund) return;
      var Ub = aufbauUmriss(m, b), zb = b.y1 * m.hd + 0.3;
      terrassen.push({ terrasse: true, x0: (b.x0 + 0.012) * L, x1: (drauf.x0 - 0.004) * L, z: zb, halb: Ub.halb });
      liegen((b.x0 + 0.012) * L, (drauf.x0 - 0.004) * L, zb, Ub.halb, 4.2);
    });
    // Wo man gehen kann: das ganze Deck bis zum Brückenhaus, an Schornsteinen und Mast geht es außen vorbei
    var haus = A.filter(function (b, j) { return j !== oi && b.y0 >= a.y1 - 0.01; })[0];
    plan.orte = [{ x0: frei[0][0] * L, x1: frei[frei.length - 1][1] * L, z: z + 0.12, halb: U.halb }].concat(terrassen);
    if (haus) plan.sperren.push([(haus.x0 - 0.01) * L, (haus.x1 + 0.01) * L, -99, 99]);
    [].concat(m.f.schornstein || []).forEach(function (sc) {
      var yc = -(sc.yc || 0) * m.B, bw = (sc.b || 0.16) * m.B;
      plan.sperren.push([sc.x0 * L, sc.x1 * L, yc - bw, yc + bw]);
    });
    if (m.f.mast && m.f.mast.y0 <= a.y1 + 0.01) plan.sperren.push([m.f.mast.x * L - 1, m.f.mast.x * L + 1, -1, 1]);
    // Bar mit Hockern rundherum in einer Lücke der Deckmitte, wenn Platz genug ist: möglichst nah am Becken
    var luecke = null, von = plan.orte[0].x0;
    plan.sperren.filter(function (s) { return s[2] < 6 && s[3] > -6; }).sort(function (p, q) { return p[0] - q[0]; }).concat([[plan.orte[0].x1]]).forEach(function (s) {
      if (s[0] - von > 16 && (!luecke || !pool || s[0] <= pool[0])) luecke = [von, s[0]];
      von = Math.max(von, s[1] || 0);
    });
    if (luecke) barBauen((luecke[0] + luecke[1]) / 2);
    function barBauen(bx) {
      var bz = z + 0.12, holzBar = mat('#7a4f30', { roughness: 0.6 }), platteBar = mat('#efe9dc', { roughness: 0.3 }), k;
      drehkoerper(bx, 0, bz, [[3.2, 0], [3.2, 2.5], [2.5, 2.5], [2.5, 0]], holzBar, ziel);
      drehkoerper(bx, 0, bz, [[2.3, 2.5], [3.65, 2.5], [3.72, 2.62], [3.65, 2.74], [2.3, 2.74], [2.3, 2.5]], platteBar, ziel);   // Theke
      for (k = 0; k < 12; k++) drehkoerper(bx + Math.cos(k * 0.5236) * 3.45, Math.sin(k * 0.5236) * 3.45, bz + 5.75, [[0.05, 0], [0.2, 0.15], [0.2, 0.3], [0, 0.45]], decklampe, ziel);   // Lichterkette am Dachrand
      for (k = 0; k < 4; k++) walze(bx + Math.cos(k * 1.571 + 0.785) * 2.5, Math.sin(k * 1.571 + 0.785) * 2.5, bz, bz + 6.6, 0.13, weiss, ziel);
      [stoff[2], hellStoff].forEach(function (s, teil) {   // Dach wie ein großer, flacher Schirm
        var d = setzen(new T.Mesh(schirmGeo(teil), s), ziel);
        d.position.set(bx, 0, bz + 7.4); d.scale.set(1.12, 1.12, 1.1);
      });
      plan.bar = { x: bx, z: bz, hocker: [] };
      for (k = 0; k < 10; k++) {
        var w = k / 10 * 2 * Math.PI, hx = bx + Math.cos(w) * 4.75, hy = Math.sin(w) * 4.75;
        drehkoerper(hx, -hy, bz, [[0.5, 0], [0.5, 0.08], [0.1, 0.16], [0.1, 1.55], [0.5, 1.6], [0.55, 1.72], [0.45, 1.82], [0, 1.84]], k % 2 ? stab : holzBar, ziel);
        plan.bar.hocker.push([hx, hy, w + Math.PI]);
      }
      for (k = 0; k < 9; k++) {   // Gläser und Flaschen auf der Theke
        w = k * 0.698 + 0.2;
        drehkoerper(bx + Math.cos(w) * 3.1, Math.sin(w) * 3.1, bz + 2.74, k % 3 ? [[0.1, 0], [0.16, 0.45], [0, 0.4]] : [[0.13, 0], [0.13, 0.5], [0.05, 0.7], [0.05, 0.9], [0, 0.9]], mat(['#3f7f4a', '#f2c9a0', '#e9803a'][k % 3], { roughness: 0.15 }), ziel);
      }
      plan.sperren.push([bx - 5.4, bx + 5.4, -5.4, 5.4]);
    }
    return plan;
  }

  // Sonderwünsche an Deck, oben auf dem höchsten Aufbau an der Stelle u (0 = Heck, 1 = Bug)
  function oben(m, u) {
    var z = deckZ(m, u), b = M.breite(u, 1, m.f) * m.B / 2;
    m.f.aufbauten.forEach(function (a) {
      if (u >= a.x0 && u <= a.x1 && a.y1 * m.hd > z) { z = a.y1 * m.hd; b = Math.max(2, aufbauUmriss(m, a).halb(u * m.L)); }
    });
    return { z: z, b: b };
  }
  var obenAuf = function (m, u) { return oben(m, u); };
  function extrasBauen(m, ex, g) {
    var L = m.L, weiss = mat('#f2f2f2'), grau = mat('#4a5058');
    if (ex.indexOf('pool') >= 0) {
      var p = oben(m, 0.155), pb = p.b * 0.55;   // achtern, das Kreuzfahrtschiff hat mittschiffs schon ein Becken
      kasten(0.12 * L, -pb - 1, p.z, 0.19 * L, pb + 1, p.z + 0.8, weiss, g);
      kasten(0.12 * L + 1, -pb, p.z + 0.8, 0.19 * L - 1, pb, p.z + 0.9, mat('#3fb6d9', { roughness: 0.1 }), g);
    }
    if (ex.indexOf('glasdach') >= 0) {
      var d = oben(m, 0.54), db = d.b * 0.6;
      kasten(0.5 * L, -db, d.z, 0.58 * L, db, d.z + 5, mat('#9fd3ea', { transparent: true, opacity: 0.55, metalness: 0.3, roughness: 0.1 }), g);
      kasten(0.5 * L, -0.4, d.z + 5, 0.58 * L, 0.4, d.z + 5.6, weiss, g);   // First
    }
    if (ex.indexOf('helideck') >= 0) {
      var h = oben(m, 0.9), hs = m.B * 0.2, hz = h.z + 4, hx = 0.9 * L;
      walze(hx, 0, h.z, hz, 1.5, mat('#9aa3aa'), g);
      kasten(hx - hs, -hs, hz, hx + hs, hs, hz + 0.6, grau, g);
      kasten(hx - hs * 0.75, -hs * 0.75, hz + 0.6, hx + hs * 0.75, hs * 0.75, hz + 0.7, mat('#e0b020'), g);   // gelber Ring
      kasten(hx - hs * 0.6, -hs * 0.6, hz + 0.7, hx + hs * 0.6, hs * 0.6, hz + 0.8, grau, g);
      [-1, 1].forEach(function (v) { kasten(hx - hs * 0.35, v * hs * 0.3 - 0.8, hz + 0.8, hx + hs * 0.35, v * hs * 0.3 + 0.8, hz + 0.9, weiss, g); });   // H
      kasten(hx - 0.8, -hs * 0.3, hz + 0.8, hx + 0.8, hs * 0.3, hz + 0.9, weiss, g);
    }
    if (ex.indexOf('rotorsegel') >= 0) {
      [0.385, 0.725].forEach(function (u) {
        var r = oben(m, u), rr = m.B * 0.07, rh = L * 0.12;
        walze(u * L, 0, r.z, r.z + rh, rr, weiss, g);
        walze(u * L, 0, r.z + rh, r.z + rh + 0.8, rr * 1.5, mat('#2e5d8c'), g);   // Endscheibe
      });
    }
  }

  // Höchstens ein Schiffsmodell je Bild neu bauen, sonst ruckelt es; wer warten muss, zeigt so lange das alte Modell
  var bauBild = -1;
  function bauFrei() {
    if (bauBild === bildNr) return false;
    bauBild = bildNr;
    return true;
  }
  // Alles, woran man einen Baufortschritt sieht (Schwellen wie in schiffBauen, aufbautenBauen und ausstattungBauen)
  function sichtbarerStand(m, st) {
    var f = m.f, n = f.aufbauten.length, x = st.extras || [], teile = [m.typ, m.name, st.sicht, !!st.lackiert, x.join(',')];
    if (!st.lackiert || st.naehte) teile.push('naht' + st.sektionen);
    if (st.fertig) return teile.concat('fertig').join('|');
    var kuppeln = st.stufe > 0.1 && f.kuppeln ? f.kuppeln.filter(function (u, i) { return i / f.kuppeln.length <= st.stufe * 1.3; }).length : 0;
    return teile.concat(Math.min(n, Math.ceil(st.stufe * (n + 0.6))), st.stufe >= 0.9, x.length > 0 && st.stufe > 0.7, kuppeln,
      st.maschine > 0.4, st.technik > 0.5, st.elektro > 0.4, !!st.flagge).join('|');
  }

  // Zeichnet ein Schiff: Modell aus dem Zwischenspeicher, neu gebaut nur bei sichtbarer Änderung
  function schiffZeigen(id, m, st, kurs, benutzt) {
    var schluessel = sichtbarerStand(m, st), e = modelle[id];
    if (!e || e.schluessel !== schluessel) {
      // Dasselbe Schiff unter anderer Nummer (Dock → Ausdocken → Pier → Abfahrt)? Dann das fertige Modell übernehmen
      var gleich = Object.keys(modelle).filter(function (x) { return x !== id && !benutzt[x] && modelle[x].schluessel === schluessel; })[0];
      if (gleich || !e || bauFrei()) {
        if (e) modellWeg(id);
        if (gleich) { modelle[id] = modelle[gleich]; delete modelle[gleich]; }
        else {
          bauBild = bildNr;
          modelle[id] = { schluessel: schluessel, gruppe: schiffBauen(m, st) };
          welt3.add(modelle[id].gruppe);
        }
        e = modelle[id];
      }
    }
    benutzt[id] = true;
    var h = kurs || 0, g = e.gruppe;
    if (g.userData.deck) deckSchiffe.push(g);
    g.position.set(m.x, -m.y, m.zk);
    g.rotation.z = -h;
    var sm = g.userData.schaum;
    if (sm) {   // Schaum nur, wenn das Schiff im Wasser schwimmt; Bugwelle je nach Fahrt
      var t = zt.echtT, v = e.t != null && t > e.t ? Math.hypot(m.x - e.px, m.y - e.py) / (t - e.t) : 0;
      e.fahrt = (e.fahrt || 0) + (I.klemm(v / 25, 0, 1) - (e.fahrt || 0)) * 0.1;
      e.px = m.x; e.py = m.y; e.t = t;
      sm.ring.visible = Math.abs(m.zk + sm.hoehe - M.WZ - gezeit()) < 1.5;
      sm.welle.visible = sm.ring.visible && e.fahrt > 0.05;
      sm.welle.scale.set(0.4 + e.fahrt * 0.6, 0.6 + e.fahrt * 0.6, 1);
      if (sm.kiel) { sm.kiel.visible = sm.welle.visible; sm.kiel.scale.set(sm.L * (0.6 + e.fahrt * 1.2), sm.B * (1.6 + e.fahrt), 1); }
    }
    if (g.userData.radar) g.userData.radar.rotation.z = zt.echtT * 2.5;
    if (st.rauch && g.userData.rauch && Math.random() < 0.3) {
      var r = g.userData.rauch;
      if (E) E.rauchAus(m.x + Math.cos(h) * r[0], m.y + Math.sin(h) * r[0], m.zk + r[1], st.rauchDunkel, I.klemm(m.B / 25, 0.7, 1.6));
    }
    if (st.schweissen && zt.funkenTempo > 0 && Math.random() < 0.3) {
      var fx = m.x + m.L * st.schweissen, fy = m.y + m.B / 2, fz = m.zk + m.top * Math.random(), sp = bild(fx, fy, fz);
      if (E) E.funkenAus(fx, fy, fz, 6, m.zk); else if (sp) I.funken(sp[0], sp[1], 2);
      if (sp) I.licht({ x: sp[0], y: sp[1], r: 18, farbe: 'rgba(150,200,255,0.5)' });
    }
    return g;
  }
  function modellWeg(id) {
    var e = modelle[id];
    welt3.remove(e.gruppe);
    e.gruppe.traverse(function (o) { if (o.geometry && !o.geometry.userData.geteilt) o.geometry.dispose(); });
    delete modelle[id];
  }

  // Festmacherleinen: liegt ein Schiff direkt am Pier, gehen vier Leinen zu den Pollern (Vor- und Achterleine,
  // zwei Springs). Leicht durchhängend; neu gebaut nur, wenn sich die Lage des Schiffs ändert.
  var leinen = {}, leinenMat = null;
  function leinenZeigen() {
    if (!leinenMat) leinenMat = new T.MeshStandardMaterial({ color: '#e3c766', roughness: 0.9 });
    var P = M.PIER, da = {};
    amKai.forEach(function (a) {
      var m = a.m, seite = m.y - m.B / 2;   // Bordwand zum Pier
      if (!a.liegt || Math.abs(seite - P.y1) > 12) return;
      var key = a.p.id + '|' + Math.round(m.x) + '|' + Math.round(m.y), e = leinen[a.p.id];
      da[a.p.id] = true;
      if (e && e.key === key) { e.g.visible = true; e.g.position.z = m.zk - e.zk; return; }
      if (e) { welt3.remove(e.g); e.g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }
      var g = new T.Group();
      [[0.04, -28], [0.2, 22], [0.8, -22], [0.95, 30]].forEach(function (l) {   // [Stelle am Schiff, Versatz am Pier]
        var yb = m.y - M.breite(l[0], 1, m.f) * m.B / 2 + 1, xb = m.x + l[0] * m.L;
        var a3 = new T.Vector3(xb, -yb, m.zk + m.top + 1), b3 = new T.Vector3(xb + l[1], -(P.y1 - 2), 3.2);
        var mitte = a3.clone().lerp(b3, 0.5);
        mitte.z -= a3.distanceTo(b3) * 0.12;   // durchhängen
        g.add(new T.Mesh(new T.TubeGeometry(new T.QuadraticBezierCurve3(a3, mitte, b3), 14, 0.28, 5), leinenMat));
      });
      welt3.add(g);
      leinen[a.p.id] = { key: key, g: g, zk: m.zk };
    });
    Object.keys(leinen).forEach(function (id) {   // abgelegt: Leinen weg
      if (da[id]) return;
      welt3.remove(leinen[id].g);
      leinen[id].g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
      delete leinen[id];
    });
  }

  // Schlepper, mehrfach verwendet
  function schlepper(nr, x, y, h) {
    var s = schlepperPool[nr];
    if (!s) {
      s = schlepperPool[nr] = WT.Modelle3D.teil('schlepper', '#c0392b', true);
      welt3.add(s);
    }
    s.visible = true;
    s.position.set(x, -y, M.WZ + gezeit() + Math.sin(zt.echtT * 2 + nr) * 0.6);
    s.rotation.z = -h;
    if (E && Math.random() < 0.25) E.rauchAus(x - Math.cos(h) * 5.5, y - Math.sin(h) * 5.5, M.WZ + gezeit() + 11.5, true, 0.6);   // Schlepper arbeiten mit Volldampf
  }

  // Lotsenboot: schwarzer Rumpf, weißes Steuerhaus, orange Kennung
  function lotse(nr, x, y, h) {
    var b = lotsenPool[nr];
    if (!b) {
      b = lotsenPool[nr] = WT.Modelle3D.teil('lotsenboot', '#23282d', true);
      welt3.add(b);
    }
    b.visible = true;
    b.position.set(x, -y, M.WZ + gezeit() + Math.sin(zt.echtT * 2.6 + nr) * 0.7);
    b.rotation.z = -h;
  }

  // Reparatur: fremdes Schiff außen am Pier. Kommt aus der Ems herein, legt nach getaner Arbeit wieder ab.
  function reparaturSchiff(s, dt, tempo, benutzt, mitSchleppern, schiffZone) {
    var x = s.reparatur, r = repSchiff, v = 120 * Math.max(1, tempo) * dt;
    if (x && r.name !== x.name) r = repSchiff = { name: x.name, typ: x.typ, art: x.art, d: 700 };
    if (!r.name) return;
    if (x) r.d = Math.max(0, r.d - v); else r.d += v;
    if (!x && r.d > 1500) { repSchiff = {}; return; }
    var m = M.masse(r.typ, 0, 0, 0), A = WT.Logic.reparaturArt(r.art);
    m.x = M.PIER_X + r.d; m.y = M.PIER.y0 - 4 - m.B / 2;
    m.zk = M.kielSchwimmend(m) + gezeit() + Math.sin(zt.echtT * 1.6 + 7) * 0.8;
    m.name = r.name;
    var arbeitet = x && r.d === 0 && x.leute > 0;
    schiffZeigen('rep:' + r.name, m, { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, flagge: true,
      rauch: r.d > 0, schweissen: arbeitet && A.gewerk === 'stahl' ? 0.88 : 0 }, 0, benutzt);
    if (r.d > 0) mitSchleppern(m, 0);
    if (x) schiffZone('rep', m, 0);
    var vor = r.d > 0 ? (x ? -360 : 360) : 0;   // kommt herein (−x) oder legt ab (+x)
    kapselnMerken([{ ax: m.x - 35 + Math.min(0, vor), ay: m.y, bx: m.x + m.L + 90 + Math.max(0, vor), by: m.y, r: m.B / 2 + 35 }]);
  }

  /* ---------- Fahrten auf dem Wasser ---------------------------------------- */
  // Weg vom Liegeplatz in die Ems und flussabwärts: [x, y, kurs] zur Strecke d
  var MITTE_X = 1150, KEHRE = 160;   // hier dreht das Schiff, frei vom Pierende
  function wegPunkt(m, y0, d) {
    var ax = M.PIER_X + m.L / 2, bx = MITTE_X, by = y0 + 60, ab = Math.hypot(bx - ax, by - y0);
    if (d <= ab) { var t = d / ab; return [ax + (bx - ax) * t, y0 + (by - y0) * t, 0]; }
    d -= ab;
    if (d <= KEHRE) return [bx, by - d * 0.3, -Math.PI / 2 * I.weich(d / KEHRE)];
    return [bx, by - KEHRE * 0.3 - (d - KEHRE), -Math.PI / 2];
  }
  var WEG_ENDE = 4200;
  // Mittelpunkt und Kurs in Heck-Position des Modells umrechnen
  function aufWeg(m, y0, d) {
    var w = wegPunkt(m, y0, d), c = Math.cos(w[2]), s = Math.sin(w[2]);
    m.x = w[0] - c * m.L / 2; m.y = w[1] - s * m.L / 2;
    return w[2];
  }

  function ausdocken(s, dt) {
    var sl = I.stapellauf();
    if (!sl) return null;
    sl.t += dt;
    var t = sl.t, i = sl.dock || 0, g = M.HALLEN[i].g, p = WT.Logic.projekt(s, sl.projekt);
    var m = M.masse(sl.typ, 0, 0, 0), dockY = (g.y0 + g.y1) / 2, dockX = g.x0 + (g.x1 - g.x0 - m.L) / 2;
    var zielY = p ? M.liegeY(s, p) : M.PIER.y1 + 4 + m.B / 2;
    var wasser = -g.t + (M.WZ + g.t) * I.weich((t - 0.6) / 3.6);
    if (t > 9.8) wasser = M.WZ - (M.WZ + g.t) * I.weich((t - 9.8) / 1.1);
    var kiel = -g.t + 4 + 4 * I.weich((t - 2.6) / 1.4);
    kiel += (M.kielSchwimmend(m) - kiel) * I.weich((t - 6.2) / 2.4);
    function text(txt, x, y, z, farbe, gr) { var q = bild(x, y, z); if (q) I.schwebeText(txt, q[0], q[1], farbe, gr); }
    if (t > 0.3 && !sl.d3Ventile) { sl.d3Ventile = true; I.klang('wasser', hoeren(M.KAI, dockY, 0)); text('Flutventile auf!', M.KAI, dockY, 30, '#bfe9ff', 24); }
    if (t > 0.3 && t < 4.5) {
      for (var k = 0; k < 3; k++) {
        var q = bild(M.KAI - 2, dockY + I.zz(-g.t, g.t), -6 - k * 8);
        if (q) I.teilchen({ x: q[0], y: q[1], vx: I.zz(-150, -80), vy: I.zz(-70, -20), g: 260, leben: 0.6, max: 0.6, farbe: '#d8f3ff', r: I.zz(1.5, 3), alpha: 0.8 });
      }
    }
    if (t > 3.2 && !sl.d3Schwimmt) { sl.d3Schwimmt = true; text('Sie schwimmt!', dockX + m.L / 2, dockY, 90, '#ffffff', 28); }
    var tor = I.weich((t - 4.2) / 1.4), senkung = I.weich((t - 4.6) / 1);
    if (t > 9.8) { tor = 1 - I.weich((t - 9.8) / 1); senkung = 1 - I.weich((t - 9.8) / 0.8); }
    if (t > 5.2 && !sl.d3Hupe) { sl.d3Hupe = true; I.wackeln(0.3); I.klang('horn', hoeren(dockX + m.L, dockY, 60)); text('TUUUUUT!', dockX + m.L, dockY, 130, '#ffe08a', 34); }
    if (t > 5.6 && t < 9.5) {
      sl.d3Feuer = (sl.d3Feuer || 0) - dt;
      if (sl.d3Feuer <= 0) { var fp = bild(I.zz(800, 1200), I.zz(-300, 150), I.zz(220, 320)); if (fp) I.feuerwerk(fp[0], fp[1]); sl.d3Feuer = I.zz(0.25, 0.6); }
    }
    if (t > 7 && !sl.d3Konfetti) { sl.d3Konfetti = true; I.klang('jubel'); var kp = bild(M.KAI - 20, 330, 10); if (kp) I.konfetti(kp[0], kp[1], 140); }
    m.x = dockX + (M.PIER_X - dockX) * I.weich((t - 5.8) / 3.2);
    m.y = dockY + (zielY - dockY) * I.weich((t - 9) / 1.7);
    m.zk = kiel; m.name = sl.name;
    if (t >= sl.dauer) {
      schiffe[sl.projekt] = { d: 0, y: zielY };
      I.stapellaufEnde();
    }
    return { p: p, m: m, dock: i, wasser: wasser, tor: tor, senkung: senkung, drinnen: m.x < M.KAI - 30, faehrt: t > 5.8 && t < 10.8,
      st: { sicht: 1, stufe: 0, lackiert: true, fertig: false, rauch: t > 5.8 } };
  }

  function dockSchiff(s, i, aus) {
    var g = M.HALLEN[i].g;
    if (aus && aus.dock === i && aus.drinnen) return null;   // fährt gerade hinaus, wird mit den Schwimmern gezeichnet
    var p = s.projekte.filter(function (x) { return x.phase === 'dock' && x.dock === i; })[0], st;
    if (p) {
      st = I.zustandFuer(p, { hell: hell });
      var takt = hallen[i] && hallen[i].takt;
      if (takt && takt.id === p.id && !st.lackiert) {
        st.sicht = takt.c / I.bloeckeVon(p);
        if (st.schweissen) st.schweissen = Math.max(0.05, st.sicht - 0.02 - Math.random() * 0.15);
      }
    } else {
      var w = I.stapelWarte().filter(function (x) { return x.dock === i; })[0];
      p = w && WT.Logic.projekt(s, w.id);
      if (!p) return null;
      st = { sicht: 1, stufe: 0, lackiert: true };
    }
    st.sektionen = I.bloeckeVon(p); st.naehte = true;
    var m = M.masse(p.typ, 0, (g.y0 + g.y1) / 2, -g.t + 4);
    m.x = g.x0 + (g.x1 - g.x0 - m.L) / 2; m.name = p.name;
    return { p: p, m: m, st: st };
  }

  // Platz, den ein Schiff mit Schleppern und Lotsenboot jetzt und auf den nächsten Metern seines Wegs braucht:
  // je Stützstelle eine Kapsel (Strecke Heck → Bug mit Radius), dazu ein Rahmen um alles zum schnellen Aussortieren.
  // render-3d-leben.js lässt den Ems-Verkehr davor ausweichen oder warten. weiter < 0 = fährt rückwärts den Weg entlang
  var hindernis = [];
  function kapselnMerken(teile) {
    var r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, teile: teile };
    teile.forEach(function (t) {
      r.x0 = Math.min(r.x0, t.ax - t.r, t.bx - t.r); r.x1 = Math.max(r.x1, t.ax + t.r, t.bx + t.r);
      r.y0 = Math.min(r.y0, t.ay - t.r, t.by - t.r); r.y1 = Math.max(r.y1, t.ay + t.r, t.by + t.r);
    });
    hindernis.push(r);
    return r;
  }
  function hindernisMerken(m, y0, d, weiter) {
    var q = { L: m.L, B: m.B }, teile = [], hinten = weiter ? 35 : 10, vorn = weiter ? 90 : 10, jetzt = null;
    var n = weiter ? Math.max(4, Math.ceil(Math.abs(weiter) / 120)) : 0;
    for (var k = 0; k <= n; k++) {
      var h = aufWeg(q, y0, Math.max(0, d + (n ? weiter * k / n : 0))), c = Math.cos(h), sn = Math.sin(h);
      teile.push({ ax: q.x - c * hinten, ay: q.y - sn * hinten, bx: q.x + c * (m.L + vorn), by: q.y + sn * (m.L + vorn), r: m.B / 2 + (weiter ? 35 : 10) });
      if (k === 0) jetzt = { x: q.x, y: q.y, c: c, s: sn, L: m.L, B: m.B };   // Lage jetzt, nur für Tests
    }
    kapselnMerken(teile).jetzt = jetzt;
  }

  // Eigene Schiffe passen auch auf: Liegt ein Boot vom Ems-Verkehr auf den nächsten Metern des Wegs, wartet das Schiff
  // (höchstens WARTEN Sekunden, dann fährt es trotzdem). weiter < 0 = rückwärts den Weg entlang
  var WARTEN = 20;
  function wegFrei(m, y0, d, weiter, e, dt) {
    var boote = WT.Leben3D && WT.Leben3D.boote ? WT.Leben3D.boote() : [], q = { L: m.L, B: m.B };
    for (var k = 0; k <= 3; k++) {
      var h = aufWeg(q, y0, Math.max(0, d + weiter * k / 3)), c = Math.cos(h), sn = Math.sin(h);
      var t = { ax: q.x - c * 10, ay: q.y - sn * 10, bx: q.x + c * (m.L + 40), by: q.y + sn * (m.L + 40), r: m.B / 2 + 12 };
      for (var i = 0; i < boote.length; i++) {
        var b = boote[i], f = { x0: b.x - b.B / 2, x1: b.x + b.B / 2, y0: b.y - b.L / 2, y1: b.y + b.L / 2 };
        for (var j = 0; j <= 12; j++) {
          var px = t.ax + (t.bx - t.ax) * j / 12, py = t.ay + (t.by - t.ay) * j / 12;
          if (Math.hypot(Math.max(f.x0 - px, 0, px - f.x1), Math.max(f.y0 - py, 0, py - f.y1)) < t.r) {
            e.warte = (e.warte || 0) + dt;
            return e.warte > WARTEN;
          }
        }
      }
    }
    e.warte = 0;
    return true;
  }

  function schiffeZeichnen(s, dt, tempo, aus, z) {
    var benutzt = {}, warte = I.stapelWarte(), schlepperNr = 0, lotseNr = 0, dynZonen = [];
    imDock = []; amKai = []; hindernis = [];
    function mitSchleppern(m, h, lotsenboot) {
      var c = Math.cos(h), sn = Math.sin(h);
      schlepper(schlepperNr++, m.x + c * (m.L + 28), m.y + sn * (m.L + 28), h);
      schlepper(schlepperNr++, m.x - c * 28, m.y - sn * 28, h);
      // Probefahrt: das Lotsenboot fährt voraus, leicht seitlich versetzt
      if (!lotsenboot) return;
      var lx = m.x + c * (m.L + 75) - sn * (m.B / 2 + 22), ly = m.y + sn * (m.L + 75) + c * (m.B / 2 + 22);
      // Vor dem anderen Ufer biegt es schon ab, sonst führe es in der Kurve über den Deich
      var zuviel = Math.max(0, lx - (M.UFER - 25)), ab = Math.sign(wegPunkt(m, 0, WEG_ENDE)[2]);
      lotse(lotseNr++, lx - zuviel, ly + ab * zuviel, h + (ab * Math.PI / 2 - h) * Math.min(1, zuviel / 40));
    }
    function schiffZone(id, m, h) {
      var c = Math.abs(Math.cos(h)), sn = Math.abs(Math.sin(h)), cx = m.x + Math.cos(h) * m.L / 2, cy = m.y + Math.sin(h) * m.L / 2;
      var hx = (c * m.L + sn * m.B) / 2, hy = (sn * m.L + c * m.B) / 2;
      zone(dynZonen, 'schiff:' + id, cx - hx, cy - hy, m.zk, cx + hx, cy + hy, m.zk + m.f.oben * m.hd);
    }
    M.HALLEN.forEach(function (h, i) {
      if (i >= s.docks.length) return;
      var e = dockSchiff(s, i, aus);
      if (!e) return;
      schiffZeigen('dock' + i + ':' + e.p.id, e.m, e.st, 0, benutzt);
      imDock.push({ i: i, p: e.p, m: e.m, st: e.st });
    });
    // Blaues Flackern an der Schweißstelle, nachts kräftiger; steht das Spiel, ruht auch der Schweißer
    licht.schweissen.forEach(function (l, i) {
      var e = imDock.filter(function (d) { return d.i === i; })[0], st = e && e.st;
      if (!st || !st.schweissen || !zt.funkenTempo || Math.random() < 0.25) { l.intensity = 0; return; }
      var m = e.m;
      l.position.copy(V(m.x + m.L * st.schweissen, m.y + m.B / 2 + 4, m.zk + m.top * (0.4 + 0.4 * Math.random())));
      l.intensity = (0.5 + Math.random()) * (10 + 40 * (1 - hell));
    });
    if (aus) {
      var a = aus;
      schiffZeigen('aus:' + (a.p ? a.p.id : 0), a.m, a.st, 0, benutzt);
      if (a.faehrt && !a.drinnen) mitSchleppern(a.m, 0);
    }
    s.projekte.forEach(function (p) {
      if (!M.amPier(p) || (aus && aus.p === p)) return;
      if (warte.some(function (w) { return w.id === p.id; })) return;
      var m = M.masse(p.typ, 0, 0, 0), zielY = M.liegeY(s, p);
      var r = schiffe[p.id] || (schiffe[p.id] = { d: 0, y: zielY });
      var draussen = p.phase === 'probefahrt' && p.probefahrtRest > 0, ziel = draussen ? WEG_ENDE : 0;
      var v = 170 * Math.max(1, tempo) * dt, faehrt = false;
      if (r.d < 1 && Math.abs(zielY - r.y) > 0.5) { r.y += I.klemm(zielY - r.y, -v * 0.3, v * 0.3); faehrt = true; }
      else if (Math.abs(ziel - r.d) > 1 && wegFrei(m, r.y, r.d, Math.sign(ziel - r.d) * 300, r, dt)) { r.d += I.klemm(ziel - r.d, -v, v); faehrt = true; }
      if (r.d > WEG_ENDE - 5) return;
      var h = aufWeg(m, r.y, r.d);
      m.zk = M.kielSchwimmend(m) + gezeit() + Math.sin(zt.echtT * 1.6 + p.id) * (s.wetter === 'sturm' ? 2.2 : 0.8);
      m.name = p.name;
      var st = I.zustandFuer(p, z);
      st.rauch = faehrt || p.phase === 'probefahrt';
      st.rauchDunkel = p.ergebnis && p.ergebnis.some(function (b) { return b.gewerk === 'maschine' && !b.ok; });
      schiffZeigen('p' + p.id, m, st, h, benutzt);
      schiffZone(p.id, m, h);
      amKai.push({ p: p, m: m, h: h, liegt: !faehrt && r.d < 1 });
      hindernisMerken(m, r.y, r.d, faehrt || draussen ? Math.sign(ziel - r.d || 1) * 170 * Math.max(1, tempo) * 5 : 0);   // auch kurz vor dem Ablegen
      if (faehrt) mitSchleppern(m, h, p.phase === 'probefahrt');
    });
    reparaturSchiff(s, dt, tempo, benutzt, mitSchleppern, schiffZone);
    leinenZeigen();
    geister = geister.filter(function (gs, k) {
      var m = M.masse(gs.typ, 0, 0, 0);
      if (!gs.taufe && wegFrei(m, gs.y, gs.d, 300, gs, dt)) gs.d += 150 * dt;
      var h = aufWeg(m, gs.y, gs.d);
      m.zk = M.kielSchwimmend(m) + gezeit();
      schiffZeigen('geist' + gs.nr, m, { sicht: 1, stufe: 1, maschine: 1, elektro: 1, technik: 1, lackiert: true, fertig: true, flagge: true, rauch: true }, h, benutzt);
      if (gs.taufe) taufeSchritt(gs, m);
      hindernisMerken(m, gs.y, gs.d, 750);   // auch während der Taufe: die Ems wird schon freigemacht
      mitSchleppern(m, h, !gs.taufe);
      return gs.d < WEG_ENDE;
    });
    Object.keys(modelle).forEach(function (id) { if (!benutzt[id]) modellWeg(id); });
    for (var n = schlepperNr; n < schlepperPool.length; n++) schlepperPool[n].visible = false;
    for (var l = lotseNr; l < lotsenPool.length; l++) lotsenPool[l].visible = false;
    return dynZonen;
  }

  /* ---------- Schiffstaufe bei der Ablieferung ------------------------------
     Das Schiff bleibt am Pier, bis die Taufe vorbei ist: Wimpelkette über Bug, Mast und Heck,
     Flasche am Seil schwingt gegen den Bug und zerschellt, dann Horn und Ablegen.
     Läuft in Spielzeit: Während der Ablieferungsbericht offen ist, wartet die Taufe. */
  var TAUFE = { warten: 1.5, schwung: 1, nachher: 2.5 };
  var WIMPEL = ['#d23b2e', '#f2c230', '#2f6fb0', '#f4f2ec', '#3f9a54'];
  function taufeSchritt(gs, m) {
    var tk = gs.taufe, e = modelle['geist' + gs.nr];
    if (!e) return;
    var u = 0.93, bug = { x: m.x + m.L * u, y: m.y - M.breite(u, 0.8, m.f) * m.B / 2, z: m.zk + 0.75 * m.top };
    var dreh = { x: bug.x, y: bug.y - 14, z: bug.z + 22 }, laenge = Math.hypot(14, 22), treffWinkel = Math.atan2(14, 22);
    if (!tk.gruppe) {
      tk.t = 0; tk.letzt = zt.animT;
      // Wimpelkette am Schiffsmodell, fährt danach mit hinaus
      var w = new T.Group(), pkt = [[m.L, m.top + 2], [m.L * 0.82, oben(m, 0.82).z + 10], [m.L * 0.2, oben(m, 0.2).z + 10], [0, m.top + 2]];
      for (var a = 0; a < 3; a++) {
        var n = Math.max(6, Math.round(Math.abs(pkt[a + 1][0] - pkt[a][0]) / 4));
        for (var i = 0; i < n; i++) {
          var q = i / n, x = pkt[a][0] + (pkt[a + 1][0] - pkt[a][0]) * q, z = pkt[a][1] + (pkt[a + 1][1] - pkt[a][1]) * q - Math.sin(q * Math.PI) * 3;
          kasten(x - 1.2, -0.15, z - 3, x + 1.2, 0.15, z, mat(WIMPEL[(a * 7 + i) % WIMPEL.length]), w);
        }
      }
      e.gruppe.add(w);
      // Taufgalgen auf dem Pier mit Flasche am Seil
      tk.gruppe = new T.Group();
      kasten(dreh.x - 0.8, dreh.y - 0.8, 2, dreh.x + 0.8, dreh.y + 0.8, dreh.z + 1, mat('#e9e5da'), tk.gruppe);
      tk.seil = kasten(-0.12, -0.12, 0, 0.12, 0.12, 1, mat('#222222'), tk.gruppe);
      tk.flasche = new T.Group();
      walze(0, 0, -3.2, 0, 0.9, mat('#2e6b3a', { roughness: 0.15 }), tk.flasche);
      walze(0, 0, 0, 1.4, 0.35, mat('#2e6b3a', { roughness: 0.15 }), tk.flasche);
      walze(0, 0, -2.4, -1.2, 0.95, mat('#f4f2ec'), tk.flasche);   // Etikett
      tk.flasche.scale.setScalar(2);
      tk.gruppe.add(tk.flasche);
      welt3.add(tk.gruppe);
    }
    tk.t += Math.max(0, Math.min(0.5, zt.animT - tk.letzt)); tk.letzt = zt.animT;
    var t = tk.t - TAUFE.warten, f = I.klemm(t / TAUFE.schwung, 0, 1);
    var winkel = t < 0 ? -0.55 + Math.sin(zt.echtT * 1.3) * 0.05 : -0.55 + (treffWinkel + 0.55) * f * f;
    var fy = dreh.y + Math.sin(winkel) * laenge, fz = dreh.z - Math.cos(winkel) * laenge;
    tk.flasche.position.set(bug.x, -fy, fz);
    tk.flasche.rotation.x = -winkel;
    tk.flasche.visible = f < 1;
    tk.seil.visible = f < 1;
    if (f < 1) { tk.seil.position.set(bug.x, -(dreh.y + fy) / 2, (dreh.z + fz) / 2); tk.seil.scale.set(0.24, 0.24, laenge); tk.seil.rotation.x = -winkel; }
    if (f >= 1 && !tk.zerschellt) {
      tk.zerschellt = true;
      var b = bild(bug.x, bug.y, bug.z);
      if (b) { I.funken(b[0], b[1], 30); I.konfetti(b[0], b[1] - 30, 120); }
      I.klang('klonk', hoeren(bug.x, bug.y, bug.z)); I.klang('jubel', hoeren(bug.x, bug.y, bug.z));
    }
    if (tk.t > TAUFE.warten + TAUFE.schwung + 0.6 && !tk.horn) { tk.horn = true; I.klang('horn', hoeren(m.x + m.L / 2, m.y, m.zk + m.top)); }
    if (tk.t > TAUFE.warten + TAUFE.schwung + TAUFE.nachher) {
      welt3.remove(tk.gruppe);
      tk.gruppe.traverse(function (o) { if (o.geometry && !o.geometry.userData.geteilt) o.geometry.dispose(); });
      gs.taufe = null;
    }
  }
  function taufeOrt() {
    var g = geister.filter(function (gs) { return gs.taufe; })[0];
    if (!g) return null;
    var m = M.masse(g.typ, 0, 0, 0);
    aufWeg(m, g.y, g.d);
    return { x: m.x + m.L * 0.93, y: M.PIER.y0 + 4, L: m.L, xs: m.x };
  }

  /* ---------- Himmel, Licht, Wetter ---------------------------------------- */
  function himmelBauen() {
    himmel.mat = new T.ShaderMaterial({
      uniforms: { oben: { value: new T.Color() }, unten: { value: new T.Color() }, glanz: { value: new T.Color() }, sonneDir: { value: new T.Vector3(0, 0, 1) },
        klar: { value: 0 }, trueb: { value: 3 }, physHell: { value: 1 } },
      vertexShader: 'varying vec3 vR;\nvoid main() { vR = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Klarer Himmel: Licht wird in der Luft gestreut (blau oben, Abendrot, heller Hof um die Sonne; Preetham-Modell wie
      // in Three.js' Sky). Bei Wolken und nachts der alte Verlauf. Am Horizont geht beides in die Nebelfarbe über.
      fragmentShader: [
        'uniform vec3 oben;', 'uniform vec3 unten;', 'uniform vec3 glanz;', 'uniform vec3 sonneDir;', 'uniform float klar;', 'uniform float trueb;',
        'uniform float physHell;', 'varying vec3 vR;',
        'const vec3 RAYLEIGH = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);',
        'const vec3 MIE = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);',
        'vec3 streuung(vec3 dir, vec3 sonne) {',
        '  float sonneE = 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(clamp(sonne.z, -1.0, 1.0))) / 1.5)));',
        '  float fade = 1.0 - clamp(1.0 - exp(sonne.z * 0.889), 0.0, 1.0);',
        '  vec3 bR = RAYLEIGH * (2.0 - (1.0 - fade));',
        '  vec3 bM = 0.434 * (0.2 * trueb) * 10E-18 * MIE * 0.005;',
        '  float zenit = acos(max(0.0, dir.z));',
        '  float inv = 1.0 / (cos(zenit) + 0.15 * pow(93.885 - zenit * 57.29578, -1.253));',
        '  vec3 Fex = exp(-(bR * 8.4E3 * inv + bM * 1.25E3 * inv));',
        '  float c = dot(dir, sonne);',
        '  vec3 bRT = bR * 0.0596831 * (1.0 + pow(c * 0.5 + 0.5, 2.0));',
        '  float g2 = 0.64; vec3 bMT = bM * 0.0795775 * (1.0 - g2) / pow(1.0 - 1.6 * c + g2, 1.5);',
        '  vec3 Lin = pow(sonneE * ((bRT + bMT) / (bR + bM)) * (1.0 - Fex), vec3(1.5));',
        '  Lin *= mix(vec3(1.0), pow(sonneE * ((bRT + bMT) / (bR + bM)) * Fex, vec3(0.5)), clamp(pow(1.0 - sonne.z, 5.0), 0.0, 1.0));',
        '  vec3 farbe = (Lin + vec3(0.1) * Fex) * 0.04 + vec3(0.0, 0.0003, 0.00075);',
        '  return pow(farbe, vec3(1.0 / (1.2 + 1.2 * fade)));',
        '}',
        'void main() { vec3 r = normalize(vR); float h = clamp(r.z, 0.0, 1.0);',
        '  vec3 c = mix(unten, oben, pow(h, 0.55));',
        // etwas höher ansetzen: so bleibt der Himmel über dem Horizont blau statt weiß
        '  if (klar > 0.01) c = mix(c, streuung(normalize(vec3(r.xy, max(r.z, 0.0) + 0.1)), sonneDir) * physHell, klar);',
        '  c = mix(c, unten * 1.05, (1.0 - smoothstep(0.0, 0.08, h)) * 0.5);',   // Horizontdunst = Nebelfarbe
        '  c = mix(c, unten, 1.0 - smoothstep(-0.02, 0.03, r.z));',
        '  float s = max(dot(r, sonneDir), 0.0);',
        '  c += glanz * (pow(s, 5.0) * 0.3 + pow(s, 48.0) * 0.5);',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <colorspace_fragment>',
        '}'].join('\n'),
      side: T.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false
    });
    himmel.gruppe = new T.Group();
    var kuppel = new T.Mesh(new T.SphereGeometry(9000, 32, 16), himmel.mat);
    kuppel.renderOrder = -1;
    himmel.gruppe.add(kuppel);
    // Sterne
    var pos = [];
    for (var i = 0; i < 500; i++) {
      var a = Math.random() * Math.PI * 2, e = Math.asin(Math.random() * 0.95 + 0.03);
      pos.push(Math.cos(e) * Math.cos(a) * 8500, Math.cos(e) * Math.sin(a) * 8500, Math.sin(e) * 8500);
    }
    var sg = new T.BufferGeometry();
    sg.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    himmel.sterne = new T.Points(sg, new T.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
    himmel.gruppe.add(himmel.sterne);
    // Sonne und Mond als leuchtende Scheiben
    function scheibe(innen, aussen) {
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext('2d'), v = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      v.addColorStop(0, innen); v.addColorStop(0.25, innen); v.addColorStop(0.32, aussen); v.addColorStop(1, 'rgba(255,220,150,0)');
      g.fillStyle = v; g.fillRect(0, 0, 128, 128);
      var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
      return new T.Sprite(new T.SpriteMaterial({ map: t, fog: false, depthWrite: false, transparent: true, toneMapped: false }));
    }
    himmel.sonne = scheibe('#fff6cf', 'rgba(255,220,120,0.55)');
    himmel.sonne.scale.set(1100, 1100, 1);
    himmel.mond = scheibe('#e8ecf2', 'rgba(200,215,240,0.25)');
    himmel.mond.scale.set(500, 500, 1);
    himmel.gruppe.add(himmel.sonne, himmel.mond);
    welt3.add(himmel.gruppe);
    // Für Spiegelungen: derselbe Himmel als kleine Kugel in einer eigenen Szene
    himmel.umgebung = new T.Scene();
    himmel.umgebung.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), himmel.mat));
    himmel.pmrem = new T.PMREMGenerator(renderer);
  }

  // Sonnenrichtung: aufgehend hinter dem Ort, mittags von der Wasserseite, abends über den Feldern
  function richtung(phase, hoehe) {
    var a = (phase - 0.25) / 0.5 * Math.PI, e = Math.asin(I.klemm(hoehe, -1, 1));
    var x = Math.cos(a) * 0.3 + Math.sin(a) * 1, y = -Math.cos(a) * 1 + Math.sin(a) * 0.6, l = Math.hypot(x, y);
    return V(x / l * Math.cos(e), y / l * Math.cos(e), Math.sin(e));
  }

  function lichtBauen() {
    licht.blitz = new T.DirectionalLight('#dfe8ff', 0);
    licht.blitz.position.set(600, 300, 2500);   // bleibt immer in der Szene (an/aus würde alle Shader neu bauen)
    licht.sonne = new T.DirectionalLight('#ffffff', 3);
    licht.sonne.castShadow = true;
    // Am PC doppelt so feine Schatten (Handys und schwache Grafik bleiben bei 2048)
    var fein = renderer.capabilities.maxTextureSize >= 8192 && !(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
    licht.sonne.shadow.mapSize.set(fein ? 4096 : 2048, fein ? 4096 : 2048);
    var sc = licht.sonne.shadow.camera;
    sc.left = -1000; sc.right = 1000; sc.top = 1000; sc.bottom = -1000; sc.near = 10; sc.far = 7000;
    licht.sonne.shadow.bias = -0.0004;
    licht.sonne.shadow.normalBias = 0.6;
    licht.sonne.shadow.radius = 3;   // weiche Schattenkanten
    licht.sonne.target.position.copy(V(330, 150, 0));
    // Ultra: zweite, grobe Schattenkarte für die Ferne (leuchtet nicht selbst, siehe Kaskaden in render-3d-effekte.js)
    licht.fern = new T.DirectionalLight('#ffffff', 0);
    licht.fern.castShadow = false;
    licht.sonne.shadow.autoUpdate = licht.fern.shadow.autoUpdate = false;   // siehe bildZeichnen
    licht.fern.shadow.mapSize.set(4096, 4096);
    var fc = licht.fern.shadow.camera;
    fc.left = -1500; fc.right = 1500; fc.top = 1500; fc.bottom = -1500; fc.near = 10; fc.far = 7000;
    licht.fern.shadow.bias = -0.0004;
    licht.fern.shadow.normalBias = 0.8;
    licht.fern.shadow.radius = 3;
    licht.fern.target.position.copy(V(330, 150, 0));
    licht.mond = new T.DirectionalLight('#9fb4d8', 0);
    licht.mond.target = licht.sonne.target;
    licht.himmel = new T.HemisphereLight('#bcd8ef', '#5a6b4a', 0.8);
    welt3.add(licht.sonne, licht.sonne.target, licht.fern, licht.fern.target, licht.mond, licht.himmel, licht.blitz);
    // Schweißlicht je Dockhalle: feste Anzahl Lichter (sonst müssten alle Shader neu übersetzt werden), aus = Stärke 0
    licht.schweissen = M.HALLEN.map(function () {
      var l = new T.PointLight('#8fc0ff', 0, 230, 1);
      welt3.add(l);
      return l;
    });
  }

  // Schattenbereich folgt der Kamera: nah herangezoomt werden die Schatten schärfer
  // Ultra: die feine Karte deckt nur die Gegend um den Blickpunkt ab (zur Kamera hin verschoben), die grobe den Rest.
  function schattenNachfuehren() {
    var kaskade = grafik === 3, hs = Math.round(I.klemm(kam.ab * 0.85, 260, 1300) / 20) * 20;
    var mx = kam.x, my = kam.y;
    if (kaskade) {
      schattenFeld(licht.fern, Math.round(I.klemm(kam.ab * 1.1, 400, 1700) / 20) * 20, kam.x, kam.y);
      hs = Math.round(I.klemm(kam.ab * 0.3, 90, 460) / 10) * 10;
      mx += Math.cos(kam.az) * hs * 0.45; my -= Math.sin(kam.az) * hs * 0.45;
    }
    licht.sonne.shadow.normalBias = kaskade ? 0.3 : 0.6;
    schattenFeld(licht.sonne, hs, mx, my);
  }
  function schattenFeld(l, hs, x, y) {
    var sc = l.shadow.camera, raster = hs / 256;   // in groben Schritten verschieben, sonst flimmern die Schattenkanten
    l.target.position.set(Math.round(x / raster) * raster, Math.round(-y / raster) * raster, 0);
    l.target.updateMatrixWorld();
    if (sc.right !== hs) { sc.left = -hs; sc.right = hs; sc.top = hs; sc.bottom = -hs; sc.updateProjectionMatrix(); }
  }

  var sonneJetzt = new T.Vector3(0, 0, 1);   // für Wolken in render-3d-leben.js
  function himmelUndLicht(z, wetter, s, dt) {
    var f = I.himmelFarben(z, wetter);
    himmel.mat.uniforms.oben.value.set(f.oben);
    himmel.mat.uniforms.unten.value.set(f.unten);
    himmel.gruppe.position.copy(kamera.position);
    var sonnenDir = richtung(z.phase, z.hoehe);
    himmel.mat.uniforms.sonneDir.value.copy(sonnenDir);
    sonneJetzt.copy(sonnenDir);
    var hu = himmel.mat.uniforms;
    // Streuhimmel vor allem bei tiefer Sonne (Morgen- und Abendrot über blauem Himmel); mittags wirkt er zu blass
    hu.klar.value = (1 - wetter.wolken * 0.9) * I.klemm((z.hoehe + 0.06) * 6, 0, 1) * (1 - 0.65 * I.klemm((z.hoehe - 0.2) / 0.4, 0, 1));
    hu.trueb.value = s.wetter === 'nebel' ? 9 : 2.6 + wetter.wolken * 4;
    himmel.mat.uniforms.glanz.value.set(I.mischenHex('#ff9a4a', '#fff1d0', I.klemm(z.hoehe / 0.35, 0, 1)))
      .multiplyScalar(I.klemm((z.hoehe + 0.08) * 6, 0, 1) * (1 - wetter.wolken * 0.8));
    var mphase = (z.phase + 0.5) % 1, mh = Math.sin(2 * Math.PI * (mphase - 0.25)), mondDir = richtung(mphase, mh);
    himmel.sonne.position.copy(sonnenDir).multiplyScalar(8000);
    himmel.sonne.material.opacity = (1 - wetter.wolken * 0.85) * I.klemm((z.hoehe + 0.15) * 4, 0, 1);
    himmel.mond.position.copy(mondDir).multiplyScalar(8000);
    himmel.mond.material.opacity = 0.9 * (1 - wetter.wolken * 0.7) * I.klemm((mh + 0.1) * 4, 0, 1);
    himmel.sterne.material.opacity = I.klemm(1 - z.hell * 2, 0, 1) * (1 - wetter.wolken);
    // Sonne: warm am Horizont, schwächer bei Wolken
    var hoch = I.klemm(z.hoehe / 0.5, 0, 1);   // tief: kräftiges Orange, dann golden, mittags fast weiß
    licht.sonne.color.set(hoch < 0.5 ? I.mischenHex('#ff7a36', '#ffc27a', hoch * 2) : I.mischenHex('#ffc27a', '#fff4e0', (hoch - 0.5) * 2));
    licht.sonne.intensity = 3.6 * I.klemm(z.hoehe * 4, 0, 1) * (1 - wetter.wolken * 0.6);
    schattenNachfuehren();
    licht.sonne.position.copy(licht.sonne.target.position).addScaledVector(sonnenDir, 3000);
    // Nachts ruhen die Schattenkarten nur (bildZeichnen). castShadow umschalten hieße: alle Shader neu übersetzen, das ruckelt
    schattenAn = licht.sonne.intensity > 0.2;
    licht.fern.position.copy(licht.fern.target.position).addScaledVector(sonnenDir, 3000);
    licht.mond.intensity = 0.7 * I.klemm(mh * 4, 0, 1) * (1 - wetter.wolken * 0.5) * (1 - z.hell);
    licht.mond.position.copy(licht.sonne.target.position).addScaledVector(mondDir, 3000);
    licht.himmel.color.set(I.mischenHex('#4a5d82', I.mischenHex(f.oben, '#fff3e2', 0.45), z.hell));   // nachts bleibt ein bläulicher Schimmer
    licht.himmel.groundColor.set(winter ? '#c9d2d8' : '#6a6a4c');
    var abend = I.daemmerung(z);   // goldene Stunde: weniger Streulicht, dafür warm (Sonne malt die Kanten)
    licht.himmel.intensity = (0.5 + 0.35 * z.hell) * (1 - 0.25 * abend);
    if (abend > 0) licht.himmel.color.lerp(new T.Color('#ffc59a'), abend * 0.35);
    welt3.environmentIntensity = 0.25 + 0.2 * z.hell;
    wasserMat.envMapIntensity = 0.3 + 0.35 * z.hell;   // Wasser spiegelt den Himmel kräftiger als Wände
    // Nebel je nach Wetter
    var weit = { nebel: [700, 4500], regen: [1200, 7000], sturm: [900, 5500], schnee: [1000, 6000] }[s.wetter] || [3000, 15000];   // render.js legt bei Nebel noch Schwaden darüber
    welt3.fog.color.set(f.unten);
    welt3.fog.near = weit[0]; welt3.fog.far = weit[1];
    // Fenster und Lampen leuchten nachts
    var nacht = 1 - z.hell;
    nachtMats.forEach(function (m) { m.emissiveIntensity = nacht * 1.4; });
    var an = nacht > 0.35;
    lampenMats.forEach(function (m) { m.emissiveIntensity = an ? 1.6 : 0; });
    nachtLichter.forEach(function (l) { l.intensity = an ? 1.6 * Math.min(1, (nacht - 0.35) * 4) : 0; });
    if (an) lampen.forEach(function (p) { lichtPunkt(p[0], p[1], p[2], 26, 'rgba(255,230,170,0.3)'); });
    wasserMat.color.set(s.wetter === 'sturm' ? '#3a4d52' : I.mischenHex('#1d3139', '#41686f', z.hell));
    var wind = s.wetter === 'sturm' ? 3 : 1;
    wellen.offset.x += dt * 0.02 * wind; wellen.offset.y += dt * 0.012 * wind;
    wellenZeit.value += dt * wind;
    if (schaumBild) schaumBild.offset.x -= dt * 0.03;
    wasserMat.normalScale.set(0.35 * wind, 0.35 * wind);
    effekteSchritt(z, wetter, s, dt, sonnenDir, abend);
    // Spiegelungen: Himmel ab und zu neu einfangen (kostet etwas Zeit)
    umgebungUhr -= dt;
    if (umgebungUhr <= 0) {
      umgebungUhr = 1.5;
      var alt = himmel.ziel;
      himmel.ziel = himmel.pmrem.fromScene(himmel.umgebung, 0, 0.1, 100);
      welt3.environment = himmel.ziel.texture;
      wasserMat.envMap = himmel.ziel.texture;   // eigene Spiegelung, damit envMapIntensity des Wassers gilt
      if (alt) alt.dispose();
    }
  }

  // Gemeinsame Werte (Schnee, Zeit, Wind), Wellen und Regen auf dem Wasser, Rauch, Farbstimmung, Lichtstrahlen der Sonne
  var stimmung = { gain: [1.03, 1, 0.94], lift: [0, 0, 0], saett: 1.04 }, strahlen = { staerke: 0, x: 0.5, y: 0.5, farbe: new T.Color() };
  var WIND = { sonnig: 1, wolkig: 1.3, regen: 1.9, nebel: 0.5, schnee: 1.4, sturm: 3.2 };
  function effekteSchritt(z, wetter, s, dt, sonnenDir, abend) {
    if (!E) return;
    var W = E.welt, a = Math.min(1, (dt || 0) * 0.4), wind = WIND[s.wetter] || 1;
    W.x += ((winter ? 1 : 0) - W.x) * a;   // Schnee bleibt liegen und taut langsam
    W.y = zt.echtT; W.z += (wind - W.z) * a; W.w = z.hell;
    var nassJetzt = s.wetter === 'regen' || s.wetter === 'sturm';
    E.wasserU.regen.value += ((nassJetzt ? 1 : 0) - E.wasserU.regen.value) * a;
    pfuetzen.value = nassJetzt && !winter ? Math.min(1, pfuetzen.value + (dt || 0) * 0.3) : Math.max(0, pfuetzen.value - (dt || 0) * 0.03);   // trocknen langsam
    // Blitz: grelles, bläuliches Licht von oben für einen Augenblick, mit Flackern
    var bz = I.blitz ? I.blitz() : 0;
    licht.blitz.intensity = bz > 0 ? I.klemm(bz / 0.35, 0, 1) * (Math.random() < 0.7 ? 7 : 2) : 0;
    // Gischt im Sturm: Wellen schlagen an Kaimauer und Pier, Spritzer fliegen hoch und fallen zurück
    if (s.wetter === 'sturm' && dt > 0) {
      for (var gi = 0; gi < 3; gi++) {
        var P = M.PIER, ort = Math.random() < 0.5 ? [M.KAI + 2, -700 + Math.random() * 1500] : [P.x0 + Math.random() * (P.x1 - P.x0), P.y1 + 1];
        E.gischtAus(ort[0], ort[1], M.WZ + gezeit() + 1);
      }
    }
    E.wasserU.wellenHub.value += (({ sturm: 1.2, regen: 0.45, schnee: 0.35, wolkig: 0.28 }[s.wetter] || 0.2) - E.wasserU.wellenHub.value) * a;
    var rl = new T.Color('#363e4d').lerp(new T.Color('#f1efe9'), z.hell);
    if (abend > 0) rl.lerp(new T.Color('#ffc08a'), abend * 0.5);
    var b = renderer.getDrawingBufferSize(new T.Vector2());
    E.rauchSchritt(welt3, dt || 0, { x: 4 + wind * 4, y: -2 - wind }, rl, b.y);
    E.funkenSchritt(welt3, dt || 0, b.y);
    lichtKegel(z, s, wetter, sonnenDir);
    // Farbstimmung: abends warm und kräftig, nachts kühl und blasser, bei Regen und Nebel grauer, im Schnee kühler
    var nachtA = I.klemm(1 - z.hell * 1.6, 0, 1), grau = { regen: 1, sturm: 1, nebel: 0.8 }[s.wetter] || 0;
    stimmung.gain = [1.03 + 0.07 * abend - 0.1 * nachtA - 0.02 * grau, 1 - 0.02 * abend - 0.02 * nachtA,
      0.94 - 0.1 * abend + 0.14 * nachtA + 0.07 * grau + (winter ? 0.05 : 0)];
    stimmung.lift = [0, 0.004 * nachtA, 0.014 * nachtA];
    stimmung.saett = 1.04 + 0.1 * abend - 0.15 * nachtA - 0.16 * grau;
    // Lichtstrahlen: nur wenn die Sonne im Bild oder knapp daneben steht, am stärksten bei tiefer Sonne
    var p = kamera.position.clone().addScaledVector(sonnenDir, 8000), vorn = new T.Vector3();
    kamera.getWorldDirection(vorn);
    p.project(kamera);
    var rand = Math.max(Math.abs(p.x), Math.abs(p.y));
    strahlen.x = p.x * 0.5 + 0.5; strahlen.y = p.y * 0.5 + 0.5;
    strahlen.staerke = vorn.dot(sonnenDir) > 0.05 ? I.klemm((z.hoehe + 0.02) * 8, 0, 1) * (1 - I.klemm(z.hoehe / 0.7, 0, 1) * 0.6) *
      (1 - wetter.wolken) * I.klemm(1.8 - rand, 0, 1) * (s.wetter === 'nebel' ? 1.6 : 1) : 0;
    strahlen.farbe.copy(licht.sonne.color);
  }

  // Lichtkegel nachts unter Pierlampen und Flutlichtern (kräftiger bei Dunst, Regen, Nebel, Schnee),
  // tagsüber Sonnenstrahlen durch das Glasdach der Dockhallen
  var KEGEL = new T.ConeGeometry(1, 1, 18, 1, true), STRAHL = new T.PlaneGeometry(1, 1);
  KEGEL.rotateX(Math.PI / 2); KEGEL.translate(0, 0, -0.5);   // Spitze oben im Ursprung, Boden bei z = -1
  STRAHL.rotateX(Math.PI / 2); STRAHL.translate(0, 0, -0.5);
  var kegelM = null, strahlM = null, lampenKegel = null, kegelAnzahl = -1, hallenStrahlen = null, strahlStand = '';
  function kegelMat() {
    if (!kegelM && E) { kegelM = E.strahlMat('#ffe2b0', 0); strahlM = E.strahlMat('#fff1d6', 0, true); }
    return kegelM;
  }
  function kegel(x, y, z, r, h, ziel) {   // einzelner Kegel (Flutlichter an den Kränen)
    if (!kegelMat()) return;
    var k = new T.Mesh(KEGEL, kegelM);
    k.position.copy(V(x, y, z)); k.scale.set(r, r, h);
    k.renderOrder = 3;
    ziel.add(k);
  }
  function lichtKegel(z, s, wetter, sonnenDir) {
    if (!kegelMat()) return;
    var dunst = { nebel: 1, regen: 0.7, sturm: 0.6, schnee: 0.8 }[s.wetter] || 0.25;
    kegelM.uniforms.staerke.value = grafik >= 2 ? (0.05 + 0.12 * dunst) * I.klemm((0.62 - z.hell) * 4, 0, 1) : 0;
    if (lampen.length !== kegelAnzahl) {
      if (lampenKegel) welt3.remove(lampenKegel);
      kegelAnzahl = lampen.length;
      lampenKegel = new T.InstancedMesh(KEGEL, kegelM, kegelAnzahl);
      var m4 = new T.Matrix4(), q = new T.Quaternion();
      lampen.forEach(function (p, i) { lampenKegel.setMatrixAt(i, m4.compose(V(p[0], p[1], p[2] - 1), q, new T.Vector3(p[2] * 0.45, p[2] * 0.45, p[2] - 1))); });
      lampenKegel.frustumCulled = false;
      lampenKegel.renderOrder = 3;
      welt3.add(lampenKegel);
    }
    lampenKegel.visible = kegelM.uniforms.staerke.value > 0.001;
    // Sonnenstrahlen in den Hallen: zwei gekreuzte Flächen je Strahl, schräg wie das Sonnenlicht
    if (hallenStand !== strahlStand) {
      strahlStand = hallenStand;
      if (hallenStrahlen) welt3.remove(hallenStrahlen);
      var orte = [];
      M.HALLEN.slice(0, s.docks.length).forEach(function (h) {
        var cy = (h.y0 + h.y1) / 2, b = h.y1 - h.y0;
        for (var x = h.x0 + 35, n = 0; x < M.KAI - 30; x += 58, n++) orte.push({ x: x, y: cy + (n % 2 ? 0.18 : -0.22) * b, z: h.h + 6, w: 9, d: b * 0.2 });
      });
      hallenStrahlen = new T.InstancedMesh(STRAHL, strahlM, orte.length * 2);
      hallenStrahlen.userData.orte = orte;
      hallenStrahlen.frustumCulled = false;
      hallenStrahlen.renderOrder = 3;
      welt3.add(hallenStrahlen);
    }
    // nur bei flachem Blick: von oben sähe man die gekreuzten Flächen als helle Kreuze am Boden
    var st = grafik >= 2 ? 0.05 * I.klemm((sonnenDir.z - 0.12) * 5, 0, 1) * (1 - wetter.wolken) * I.klemm((0.75 - kam.el) / 0.35, 0, 1) : 0;
    strahlM.uniforms.staerke.value = st;
    strahlM.uniforms.farbe.value.copy(licht.sonne.color);
    hallenStrahlen.visible = st > 0.001;
    if (!hallenStrahlen.visible) return;
    var m = new T.Matrix4(), sd = sonnenDir;
    hallenStrahlen.userData.orte.forEach(function (o, i) {
      var L = o.z / Math.max(0.15, sd.z), c2 = sd.clone().multiplyScalar(L);
      [[o.w, 0, 0], [0, o.d, 0]].forEach(function (c0, k) {
        var a = new T.Vector3(c0[0], c0[1], 0), n = new T.Vector3().crossVectors(sd, a).normalize(), p = V(o.x, o.y, o.z);
        m.set(a.x, n.x, c2.x, p.x, a.y, n.y, c2.y, p.y, a.z, n.z, c2.z, p.z, 0, 0, 0, 1);
        hallenStrahlen.setMatrixAt(i * 2 + k, m);
      });
    });
    hallenStrahlen.instanceMatrix.needsUpdate = true;
  }

  /* ---------- Kamera: drehen, kippen, zoomen, verschieben ------------------ */
  var kam = { x: 0, y: 0, z: 0, az: 0, el: 0, ab: 1, soll: null, start: null, selbst: false, vorher: null }, linseArt = 0;
  function startAnsicht() {
    var asp = Math.max(1.3, breite / Math.max(1, hoehe));
    return { x: 440, y: 90, az: -Math.PI / 4, el: 0.6, ab: 1600 / (2 * Math.tan(FOV / 2 * Math.PI / 180) * asp) * 1.45 };
  }
  function begrenzen(k) {
    k.x = I.klemm(k.x, -900, 1500); k.y = I.klemm(k.y, -800, 900);
    k.el = I.klemm(k.el, 0.12, 1.4);
    k.ab = I.klemm(k.ab, 90, kam.start.ab * 1.8);
  }
  function kameraBewegen(dt) {
    var a = 1 - Math.exp(-dt * 8);
    var ziel = feste || kam.soll;
    ['x', 'y', 'z', 'az', 'el', 'ab'].forEach(function (n) { kam[n] += ((ziel[n] || 0) - kam[n]) * a; });
    var c = Math.cos(kam.el);
    kamera.position.set(kam.x + c * Math.cos(kam.az) * kam.ab, -kam.y + c * Math.sin(kam.az) * kam.ab, kam.z + Math.sin(kam.el) * kam.ab);
    kamera.lookAt(kam.x, -kam.y, kam.z);
    kamera.updateMatrixWorld();
  }
  // Feste Kamera für das Minispiel am Kran: { x, y, z, az, el, ab }, null = zurück zur Ansicht des Spielers
  var feste = null;
  function fest(k) {
    if (!kam.soll) return;
    var az = k ? k.az : kam.soll.az;
    if (!k !== !feste) kam.az = az - winkelDiff(az, kam.az);   // beim Wechsel den kurzen Weg drehen
    feste = k;
  }
  function selbst() { kam.selbst = true; begrenzen(kam.soll); }
  // Punkt auf dem Boden unter einem Bildpunkt der 2D-Fläche
  function bodenPunkt(bx, by) {
    var R = I.rahmen(), ndc = new T.Vector2((bx - R.LI) / R.W * 2 - 1, 1 - by / R.H * 2);
    var ray = new T.Raycaster();
    ray.setFromCamera(ndc, kamera);
    var p = new T.Vector3();
    return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), 0), p) ? p : null;
  }
  function zoomen(faktor, bx, by) {
    if (!kam.soll) return;
    var alt = kam.soll.ab;
    kam.soll.ab = I.klemm(alt / faktor, 90, kam.start.ab * 1.8);
    var p = bx != null && bodenPunkt(bx, by), anteil = 1 - kam.soll.ab / alt;
    if (p) { kam.soll.x += (p.x - kam.soll.x) * anteil; kam.soll.y += (-p.y - kam.soll.y) * anteil; }
    selbst();
  }
  function schieben(dx, dy) {
    if (!kam.soll) return;
    var s = 2 * kam.ab * Math.tan(FOV / 2 * Math.PI / 180) / I.rahmen().H;
    var rx = -Math.sin(kam.az), ry = Math.cos(kam.az), vx = -Math.cos(kam.az), vy = -Math.sin(kam.az);
    var vor = dy * s / Math.max(0.35, Math.sin(kam.el));
    var X = -rx * dx * s + vx * vor, Y = -ry * dx * s + vy * vor;   // in Three.js-Achsen
    kam.soll.x += X; kam.soll.y -= Y; kam.x += X; kam.y -= Y;
    selbst();
  }
  function drehen(dAz, dEl) {
    if (!kam.soll) return;
    kam.soll.az += dAz; kam.soll.el += dEl || 0;
    selbst();
  }
  function fokus(id) {
    var zo = zonen.filter(function (z) { return z.id === id; })[0];
    if (!zo || !kam.soll) return;
    var c = zo.box.getCenter(new T.Vector3()), g = zo.box.getSize(new T.Vector3());
    kam.soll.x = c.x; kam.soll.y = -c.y;
    kam.soll.ab = Math.min(kam.soll.ab, Math.max(300, Math.max(g.x, g.y, g.z) * 2.2));
    selbst();
  }
  function ganz() { if (kam.start) { kam.soll = Object.assign({}, kam.start); kam.selbst = false; } }
  // Kamera auf einen Weltpunkt (x, y) mit Abstand ab richten (Testwerkzeuge)
  function blick(x, y, ab) { if (kam.soll) { kam.soll.x = x; kam.soll.y = y; kam.soll.ab = ab; selbst(); } }
  // Blick in die Dockhalle: nah heran und flach, die Glaswand zur Kamera blendet sich aus
  function halle(i) {
    var h = M.HALLEN[i];
    if (!h || !kam.soll) return;
    kam.soll.el = 0.3;
    blick((h.x0 + h.x1) / 2, (h.g.y0 + h.g.y1) / 2, 230);
  }
  // Beim Ausdocken fährt die Kamera mit dem Schiff mit, danach zurück (außer der Spieler steuert selbst)
  // Kino-Kamera: beim Ausdocken immer, bei Taufe und Probefahrt nach Einstellung („kino“).
  // Fährt nur, solange du die Kamera nicht selbst bewegst; danach geht sie zurück, wo sie war.
  function kinoAn() { var e = WT.Main && WT.Main.einstellungen && WT.Main.einstellungen(); return !e || e.kino !== false; }
  function kinoZiel(aus) {
    if (aus) return { x: aus.m.x + aus.m.L / 2, y: aus.m.y, ab: 0.7 };
    if (!kinoAn()) return null;
    var t = taufeOrt();
    if (t) return { x: t.x - 25, y: t.y + 25, ab: 0.32, az: 1.05, el: -0.12 };
    var f = amKai.filter(function (a) { return a.p.phase === 'probefahrt' && !a.liegt; })[0];
    if (f) return { x: f.m.x + f.m.L / 2, y: f.m.y, ab: 0.55, el: -0.08, dreh: 0.05 };
    return null;
  }
  function kameraKino(aus, dt) {
    var z = kinoZiel(aus);
    if (z && !kam.vorher) { kam.vorher = Object.assign({}, kam.soll); kam.selbst = false; }
    if (z && !kam.selbst) {
      kam.soll.x = z.x; kam.soll.y = z.y;
      kam.soll.ab = Math.min(kam.vorher.ab, kam.start.ab * z.ab);
      if (z.az != null) kam.soll.az = kam.az + winkelDiff(z.az, kam.az);
      if (z.dreh) kam.soll.az += z.dreh * dt;
      if (z.el) kam.soll.el = Math.max(0.35, kam.vorher.el + z.el);
    }
    if (!z && kam.vorher) {
      if (!kam.selbst) kam.soll = kam.vorher;
      kam.vorher = null;
    }
  }

  /* ---------- Bildpunkte, Treffer, Markierung, Störfall -------------------- */
  // 3D-Punkt (Weltkoordinaten) → Punkt auf der 2D-Fläche von render.js; null, wenn hinter der Kamera
  var tmp = new T.Vector3();
  function bild(x, y, z) {
    tmp.set(x, -y, z || 0).project(kamera);
    if (tmp.z > 1) return null;
    var R = I.rahmen();
    return [R.LI + (tmp.x + 1) / 2 * R.W, (1 - tmp.y) / 2 * R.H];
  }
  // Wie hört man etwas an dieser Stelle? nah: 1 = direkt vor der Kamera, in der Gesamtansicht etwa 0,07; seite −1 links bis 1 rechts
  function hoeren(x, y, z) {
    if (!renderer) return { nah: 0.5, seite: 0 };
    tmp.set(x, -y, z || 0).sub(kamera.position);
    var d = Math.max(1, tmp.length());
    return { nah: Math.min(1, Math.pow(200 / d, 1.2)), seite: (-Math.sin(kam.az) * tmp.x + Math.cos(kam.az) * tmp.y) / d * 1.2 };
  }
  // Lichtschein auf der 2D-Fläche, kleiner in der Ferne. r: Größe in der Startansicht
  var strahl = new T.Ray(), tmp2 = new T.Vector3();
  function lichtPunkt(x, y, z, r, farbe) {
    var q = bild(x, y, z);
    if (!q) return;
    var d = kamera.position.distanceTo(tmp.set(x, -y, z || 0));
    // Liegt ein Schiff davor, scheint das Licht nicht hindurch
    strahl.origin.copy(kamera.position); strahl.direction.copy(tmp).sub(kamera.position).normalize();
    if (zonen.some(function (zo) { return /^schiff/.test(zo.id) && !zo.box.containsPoint(tmp) && strahl.intersectBox(zo.box, tmp2) && tmp2.distanceTo(kamera.position) < d; })) return;
    I.licht({ x: q[0], y: q[1], r: I.klemm(r * kam.start.ab / d, r * 0.2, r * 2), farbe: farbe });
  }
  function treffer(bx, by) {
    if (!renderer || !kam.soll) return null;
    var R = I.rahmen(), ray = new T.Raycaster(), p = new T.Vector3(), best = null, weit = Infinity;
    ray.setFromCamera(new T.Vector2((bx - R.LI) / R.W * 2 - 1, 1 - by / R.H * 2), kamera);
    zonen.forEach(function (z) {
      if (ray.ray.intersectBox(z.box, p)) {
        var d = p.distanceTo(ray.ray.origin);
        if (d < weit - 1) { weit = d; best = z.id; }
      }
    });
    return best;
  }
  function markeZeigen(s) {
    var zo = markiert && zonen.filter(function (z) { return z.id === markiert; })[0];
    marke.visible = !!zo;
    if (zo) { zo.box.getCenter(marke.position); zo.box.getSize(marke.scale); }
    stoerZiel = null;
    var sf = s.stoerfall, zs = sf && zonen.filter(function (z) { return z.id === sf.ort; })[0];
    warnung.visible = !!zs;
    warnung.userData.box.visible = !!zs;
    if (!zs) return;
    var puls = 0.5 + 0.5 * Math.sin(Date.now() / 1000 * 7);   // pulsiert auch in der Pause
    var c = zs.box.getCenter(new T.Vector3()), g = zs.box.getSize(new T.Vector3());
    var gr = Math.max(26, kamera.position.distanceTo(c) * 0.04) * (1 + puls * 0.15);
    warnung.position.set(c.x, c.y, zs.box.max.z + gr * 0.8 + puls * 4);
    warnung.scale.set(gr, gr, 1);
    warnung.userData.box.position.copy(c);
    warnung.userData.box.scale.copy(g).addScalar(2);
    warnung.userData.box.material.opacity = 0.12 + 0.18 * puls;
    var q = bild(warnung.position.x, -warnung.position.y, warnung.position.z);
    if (q) stoerZiel = { id: zs.id, x: q[0], y: q[1], r: 22 };
  }
  function warnZeichen() {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    g.beginPath(); g.moveTo(64, 8); g.lineTo(122, 112); g.lineTo(6, 112); g.closePath();
    g.fillStyle = '#ffcf3a'; g.fill(); g.lineWidth = 8; g.strokeStyle = '#3a1a10'; g.stroke();
    g.fillStyle = '#3a1a10'; g.font = '900 64px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', 64, 76);
    var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    var s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true, toneMapped: false }));
    s.renderOrder = 10;
    s.userData.box = new T.Mesh(EINHEIT, new T.MeshBasicMaterial({ color: '#ff503c', transparent: true, depthWrite: false }));
    welt3.add(s, s.userData.box);
    return s;
  }
  function stoerfallTreffer(bx, by) {
    if (!stoerZiel) return false;
    var dx = bx - stoerZiel.x, dy = by - stoerZiel.y;
    return dx * dx + dy * dy < Math.pow(stoerZiel.r * 1.8, 2) || treffer(bx, by) === stoerZiel.id;
  }

  /* ---------- Aufbau und Bild für Bild ------------------------------------- */
  function bereit() {
    if (renderer) return true;
    if (fehler) return false;
    try {
      I = WT.Render.intern;
      M = WT.Werftplan.welt();
      cv2 = document.getElementById('werft');
      cv3 = document.createElement('canvas');
      cv3.id = 'werft3d';
      cv2.parentNode.insertBefore(cv3, cv2);
      renderer = new T.WebGLRenderer({ canvas: cv3, antialias: true, logarithmicDepthBuffer: true });
    } catch (e) {
      fehler = true;
      if (cv3 && cv3.parentNode) cv3.parentNode.removeChild(cv3);
      if (root.console) console.warn('3D-Ansicht nicht möglich:', e);
      return false;
    }
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;   // Schatten einmal je Bild (bildZeichnen), nicht noch einmal für die Spiegelung
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    welt3 = new T.Scene();
    welt3.fog = new T.Fog('#cfe6f2', 2500, 11000);
    kamera = new T.PerspectiveCamera(FOV, 2.4, 4, 20000);
    kamera.up.set(0, 0, 1);
    lichtBauen();
    himmelBauen();
    welt3.add(weltBauen());
    marke = new T.LineSegments(new T.EdgesGeometry(EINHEIT), new T.LineBasicMaterial({ color: '#ffd23f', depthTest: false, transparent: true }));
    marke.renderOrder = 9;
    welt3.add(marke);
    warnung = warnZeichen();
    jahreszeit();
    return true;
  }

  function groesseAnpassen() {
    var w = cv2.clientWidth, h = cv2.clientHeight;
    if (w === breite && h === hoehe) return;
    breite = w; hoehe = h;
    renderer.setSize(w, h, false);
    cv3.style.width = w + 'px'; cv3.style.height = h + 'px';
    cv3.style.top = cv2.offsetTop + 'px'; cv3.style.left = cv2.offsetLeft + 'px';
    kamera.aspect = w / Math.max(1, h);
    kamera.updateProjectionMatrix();
    var neu = startAnsicht();
    if (!kam.start || !kam.selbst) { kam.soll = Object.assign({}, neu); if (!kam.start) Object.assign(kam, neu); }
    kam.start = neu;
  }

  function szene(s, dt, tempo, z, wetter) {
    if (!bereit()) return false;
    zt = I.zeit(); hell = z.hell;
    letzteAnimT = zt.animT;
    var w = s.wetter === 'schnee', n = wetter.draussen < 0.9 && !w, sz = saisonVon(s);
    if (w !== winter || n !== nass || sz !== saison) { winter = w; nass = n; saison = sz; jahreszeit(); }
    var stand = [s.docks.length, WT.Logic.ausbauStufe(s, 'pier'), WT.Logic.ausbauStufe(s, 'docks')].join('|');
    if (stand !== hallenStand) {
      if (hallenGruppe) welt3.remove(hallenGruppe);
      hallenGruppe = hallenBauen(s);
      welt3.add(hallenGruppe);
      hallenStand = stand;
    }
    if ((s.ort || 0) !== ortStand) {   // Ort neu bauen, wenn er gewachsen ist
      if (ortGruppe) {
        welt3.remove(ortGruppe);
        ortGruppe.traverse(function (o) { if (o.isMesh && !o.geometry.userData.geteilt) o.geometry.dispose(); });
      }
      ortStand = s.ort || 0;
      ortGruppe = ortBauen(ortStand);
      welt3.add(ortGruppe);
    }
    rotoren.forEach(function (r) { r.rotation.x += dt * 1.1; });
    wasserTeile.forEach(function (w) { w.position.z = M.WZ + gezeit(); });
    grafikStufe();
    groesseAnpassen();
    var aus = ausdocken(s, dt);
    kameraKino(aus, dt);
    kameraBewegen(dt);
    himmelUndLicht(z, wetter, s, dt);
    hallenAnimieren(s, aus);
    blocklager(s);
    deckSchiffe = [];
    var dyn = schiffeZeichnen(s, dt, tempo, aus, z);
    kraeneAnimieren(s);
    adventSchalten(s);
    silvester(s, dt);
    regenbogen(s, dt);
    WT.Modelle3D.licht(Math.max(0, Math.min(1, (0.6 - hell) * 4)));   // Scheinwerfer der Fahrzeuge und Boote
    var leben = WT.Leben3D ? WT.Leben3D.schritt(s, dt, z, wetter, aus) : [];   // Fahrzeuge, Leute, Tiere, Verkehr
    zonen = festeZonen.concat(hallenZonen, ortZonen, dyn, leben);
    fertigungFunken(s);
    markeZeigen(s);
    bildZeichnen();
    return true;
  }

  // Mit Nachbearbeitung (render-3d-nach.js: Umgebungsverdeckung, Farben). Klappt sie auf einem Gerät
  // nicht, wird ab dann einfach direkt gezeichnet.
  var nachAus = false;
  // Grafikstufe aus den Einstellungen (0 niedrig, 1 mittel, 2 hoch, 3 ultra): Auflösung, Schatten, Nachbearbeitung.
  // Ultra nur am PC (auf Handys gilt dort Hoch): Spiegelung im Wasser, Kaskaden-Schatten, Kantenglättung, mehr Bildpunkte.
  var grafik = -1, bildNr = 0, schattenAn = true;
  function grafikStufe() {
    var e = WT.Main && WT.Main.einstellungen && WT.Main.einstellungen(), g = e && e.grafik != null ? e.grafik : 3;
    var fein = renderer.capabilities.maxTextureSize >= 8192 && !(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
    if (g === 3 && !fein) g = 2;
    if (g === grafik) return;
    grafik = g;
    var dpr = root.devicePixelRatio || 1;
    renderer.setPixelRatio(g === 3 ? Math.min(2, dpr * 1.35) : Math.min(dpr, [1, 1.25, 1.5][g]));
    breite = 0;   // groesseAnpassen rechnet die Bildgröße neu
    var gr = g >= 2 && fein ? 4096 : g === 1 ? 2048 : 1024;
    licht.sonne.castShadow = g > 0;
    licht.fern.castShadow = g === 3;
    if (licht.sonne.shadow.mapSize.x !== gr) {
      licht.sonne.shadow.mapSize.set(gr, gr);
      if (licht.sonne.shadow.map) { licht.sonne.shadow.map.dispose(); licht.sonne.shadow.map = null; }
    }
  }
  function bildZeichnen() {
    var ungerade = ++bildNr % 2 === 1;
    renderer.shadowMap.needsUpdate = true;
    licht.sonne.shadow.needsUpdate = schattenAn || !licht.sonne.shadow.map;
    licht.fern.shadow.needsUpdate = ungerade && schattenAn || !licht.fern.shadow.map;   // ferne Schatten nur in jedem zweiten Bild, das sieht man nicht
    // Spiegelung in den Bildern dazwischen: Das Wasser merkt sich, von wo aus gespiegelt wurde, sie bleibt also auch bei Kamerafahrt am Platz
    if (E && !(ungerade && grafik === 3 && E.spiegelAn())) E.spiegeln(renderer, welt3, kamera, bogen ? wasserTeile.concat(bogen) : wasserTeile, M.WZ + gezeit(), grafik === 3 ? 0.5 : 0);   // Regenbogen nicht spiegeln
    if (WT.Nach3D && !nachAus && grafik > 0) {
      try {
        WT.Nach3D.zeichnen(renderer, welt3, kamera, { ao: grafik >= 2, staerke: 1.4, radius: I.klemm(kam.ab * 0.012, 4, 30),
          nebelNah: welt3.fog.near * 0.6, nebelFern: welt3.fog.far * 0.7,
          glanz: 0.1 + 0.3 * (1 - hell), schwelle: 0.8 + 0.6 * hell,   // nachts leuchten Lampen stärker
          fxaa: grafik === 3, belichtung: renderer.toneMappingExposure, farbe: stimmung, strahlen: strahlen,
          blende: grafik >= 2, linse: { art: linseArt, fokus: kam.ab } });
        return;
      } catch (e) {
        nachAus = true;
        renderer.setRenderTarget(null);
        if (root.console) console.warn('Nachbearbeitung abgeschaltet:', e);
      }
    }
    renderer.render(welt3, kamera);
  }

  // Funkenflug am Tor der Fertigung, solange dort gearbeitet wird
  function fertigungFunken(s) {
    if (zt.funkenTempo <= 0 || Math.random() > 0.08) return;
    var an = s.projekte.some(function (p) { return ['paneele', 'sektionen', 'bloecke'].indexOf(p.phase) >= 0 && I.aktiv(p, p.phase); });
    var F = M.FERTIGUNG, q = an && bild(F.x1 + 1, (F.y0 + F.y1) / 2 + I.zz(-12, 12), I.zz(4, 20));
    if (q) I.funken(q[0], q[1], 3);
  }

  /* ---------- Schnittstelle ------------------------------------------------ */
  function ort(name) {
    var p = { fertigung: [65, 440, 90], dock: [400, 140, 150] }[name] || [860, -60, 150];
    return (renderer && bild(p[0], p[1], p[2])) || [640, 200];
  }
  var geistNr = 0;
  function signal(sig, s) {
    if (sig.typ !== 'ablieferung' || !M) return;
    var r = schiffe[sig.projekt], p = WT.Logic.projekt(s, sig.projekt);
    geister.push({ nr: geistNr++, typ: sig.typSchiff, d: r ? r.d : 0, y: r ? r.y : M.PIER.y1 + 40, taufe: r && r.d < 1 ? {} : null });
    delete schiffe[sig.projekt];
    if (p) delete schiffe[p.id];
  }

  WT.Render3D = { szene: szene, ort: ort, signal: signal, treffer: treffer, stoerfallTreffer: stoerfallTreffer,
    moeglich: function () { return !fehler; },
    bereit: bereit,   // legt die Werft beim ersten Aufruf an (die Emsfahrt kann nach dem Neuladen vor dem ersten Bild starten)
    markieren: function (id) { markiert = id; },
    // Fotomodus: 0 normal, 1 Miniatur (Tilt-Shift), 2 Tiefenschärfe (scharf ist, was in der Bildmitte liegt)
    linse: function (art) { linseArt = art || 0; },
    kamera: { zoomen: zoomen, schieben: schieben, drehen: drehen, fokus: fokus, ganz: ganz, blick: blick, halle: halle, fest: fest,
      zoom: function () { return kam.start && kam.soll ? kam.start.ab / kam.soll.ab : 1; } },
    // Bausteine für render-3d-leben.js und emsfahrt-3d.js
    intern: { V: V, kasten: kasten, platte: platte, walze: walze, prisma: prisma, mat: mat, jahresMat: jahresMat, BM: BM,
      EINHEIT: EINHEIT, KUGEL: KUGEL, rundForm: rundForm, glaetten: glaetten, lampenMat: lampenMat, fensterMat: fensterMat, gebaeude: gebaeude, zufall: zufall,
      zone: zone, bild: bild, hoeren: hoeren, lichtPunkt: lichtPunkt, schiffBauen: schiffBauen, rumpfStueck: rumpfStueck, kranFuehren: function (k) { gefuehrt = k; }, bauFrei: bauFrei, wellenKarte: wellenKarte,
      buendeln: buendeln, lebt: lebt, welt3: function () { return welt3; }, kamera: function () { return kamera; }, deckSchiffe: function () { return deckSchiffe; }, winter: function () { return winter; }, nass: function () { return nass; }, lampen: function () { return lampen; }, hindernisse: function () { return hindernis; },
      imDock: function () { return imDock; }, amKai: function () { return amKai; }, taufeOrt: taufeOrt, gezeit: gezeit, kraene: function () { return kraene; },
      himmel: function () { return { sonne: sonneJetzt, sonnenFarbe: licht.sonne.color, dunst: welt3.fog.color, fern: welt3.fog.far }; } } };
})(typeof window !== 'undefined' ? window : globalThis);
