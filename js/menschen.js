/* ==========================================================================
   Werft-Tycoon – Menschen für die 3D-Ansicht (Werft, Schiffsdecks, Emsfahrt)
   - Eine runde Figur mit Gelenken (Hüfte, Knie, Schulter, Ellbogen, Rücken, Kopf), Höhe 1,
     Blick nach +x. Kleidung, Haare, Helm und Hut sind schon dran und werden je Person
     ein- oder ausgeblendet.
   - Alle Menschen einer Szene stecken in zwei Sammelkörpern (fein für nah, grob für fern).
     Die Grafikkarte beugt die Gelenke, hier werden nur die Winkel je Person gerechnet.
   - deckLeben: Passagiere auf dem Sonnendeck (gehen, baden, liegen, an der Reling stehen, spielen).
   Koordinaten: die von Three.js (z oben, y nach links).
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T) return;

  /* ---------- Körper bauen --------------------------------------------------- */
  // Körperteile, gleiche Nummern wie im Shader
  var RUMPF = 0, KOPF = 1, HAAR = 2, LANGHAAR = 3, HELM = 4, HUT = 5, AUGE = 6, BEIN_L = 7, BEIN_R = 8, SCHUH_L = 9, SCHUH_R = 10,
    ARM_L = 11, ARM_R = 12, ROCK = 13, REIF = 14;
  // Was eine Person trägt (Summe dieser Werte)
  var KURZARM = 1, KURZHOSE = 2, MIT_HELM = 4, LANG = 8, MIT_ROCK = 16, MIT_HUT = 32, STREIFEN = 64, FRAU = 128, BADE = 256,
    KIND = 512, MIT_REIF = 1024, BRILLE = 2048, RINGEL = 4096;
  var HUEFTE = 0.52, KNIE = 0.285, SCHULTER = 0.805, ELLBOGEN = 0.645;

  // Glatte Kurve durch Stützwerte (Catmull-Rom), t von 0 bis Anzahl − 1
  function kurve(liste, t, k) {
    var i = Math.min(liste.length - 2, Math.floor(t)), f = t - i;
    function w(n) { return liste[Math.max(0, Math.min(liste.length - 1, n))][k]; }
    var a = w(i - 1), b = w(i), c = w(i + 1), d = w(i + 2);
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  // Runder Körper aus Querschnitten [Höhe, Mitte x, Mitte y, Radius x, Radius y]; formen(p) verschiebt einzelne Punkte
  function schlauch(sammel, teil, ringe, n, rund, formen) {
    var start = sammel.pos.length / 3, m = Math.max(2, Math.round((ringe.length - 1) * n)), i, j;
    for (i = 0; i <= m; i++) {
      var t = i / m * (ringe.length - 1), q = [0, 1, 2, 3, 4].map(function (k) { return kurve(ringe, t, k); });
      for (j = 0; j < rund; j++) {
        var w = j / rund * 2 * Math.PI, p = [q[1] + Math.cos(w) * Math.max(0, q[3]), q[2] + Math.sin(w) * Math.max(0, q[4]), q[0]];
        if (formen) formen(p);
        sammel.pos.push(p[0], p[1], p[2]); sammel.teil.push(teil);
        if (i < m) {
          var a = start + i * rund + j, b = start + i * rund + (j + 1) % rund;
          if (ringe[0][0] > ringe[ringe.length - 1][0]) sammel.idx.push(a, b + rund, b, a, a + rund, b + rund);   // von oben nach unten gebaut
          else sammel.idx.push(a, b, b + rund, a, b + rund, a + rund);
        }
      }
    }
  }
  function ei(sammel, teil, x, y, z, rx, ry, rz, rund) {   // Ellipsoid
    var ringe = [];
    for (var i = 0; i <= 4; i++) { var w = i / 4 * Math.PI; ringe.push([z - Math.cos(w) * rz, x, y, Math.sin(w) * rx, Math.sin(w) * ry]); }
    schlauch(sammel, teil, ringe, rund > 7 ? 1.5 : 1, rund);
  }
  function weich(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  var KOPF_RINGE = [[0.853, 0.024, 0, 0, 0], [0.861, 0.024, 0, 0.026, 0.024], [0.88, 0.016, 0, 0.044, 0.037], [0.908, 0.009, 0, 0.057, 0.047],
    [0.94, 0.004, 0, 0.065, 0.053], [0.97, 0, 0, 0.061, 0.05], [0.992, -0.003, 0, 0.04, 0.034], [1.002, -0.003, 0, 0, 0]];

  function koerperBauen(fein) {
    var s = { pos: [], teil: [], idx: [] }, n = fein ? 1.5 : 0.8, r = fein ? 14 : 7, rs = fein ? 9 : 5;
    // Rumpf vom Schritt bis zum Hals
    schlauch(s, RUMPF, [[0.462, 0, 0, 0, 0], [0.472, 0, 0, 0.048, 0.07], [0.5, -0.004, 0, 0.064, 0.09], [0.535, -0.005, 0, 0.065, 0.089], [0.575, -0.002, 0, 0.06, 0.082], [0.63, 0.002, 0, 0.056, 0.077],
      [0.7, 0.004, 0, 0.064, 0.09], [0.75, 0.002, 0, 0.067, 0.104], [0.79, -0.002, 0, 0.059, 0.116], [0.815, -0.004, 0, 0.046, 0.098], [0.83, -0.004, 0, 0.038, 0.06],
      [0.843, 0, 0, 0.032, 0.034], [0.88, 0.006, 0, 0.03, 0.03]], fein ? 1.5 : 1, r);
    // Kopf mit Nase und Ohren, Augen nur an der feinen Figur
    schlauch(s, KOPF, KOPF_RINGE, n, fein ? 14 : 8);
    if (fein) {
      ei(s, KOPF, 0.068, 0, 0.915, 0.013, 0.008, 0.015, 6);
      [1, -1].forEach(function (v) {
        ei(s, KOPF, 0.004, v * 0.053, 0.922, 0.012, 0.006, 0.017, 6);
        ei(s, AUGE, 0.0595, v * 0.022, 0.935, 0.006, 0.0105, 0.0065, 8);
      });
    }
    // Kurzes Haar: etwas größerer Kopf, unterhalb des Haaransatzes nach innen gezogen
    schlauch(s, HAAR, KOPF_RINGE, n, fein ? 16 : 8, function (p) {
      var drauf = weich(-0.008, 0.01, p[2] - (0.927 + p[0] * 0.56)), f = 0.86 + drauf * 0.25;
      p[0] = p[0] * f - 0.002; p[1] *= f; p[2] = 0.93 + (p[2] - 0.93) * (0.86 + drauf * 0.25);
    });
    schlauch(s, LANGHAAR, [[0.765, -0.06, 0, 0, 0], [0.78, -0.06, 0, 0.016, 0.034], [0.84, -0.05, 0, 0.026, 0.05], [0.9, -0.036, 0, 0.034, 0.058],
      [0.95, -0.026, 0, 0.042, 0.055], [0.985, -0.02, 0, 0.03, 0.034], [0.998, -0.02, 0, 0, 0]], n, rs);
    // Schutzhelm mit Schirm, Sonnenhut mit Krempe
    schlauch(s, HELM, [[0.953, 0.012, 0, 0.05, 0.045], [0.95, 0.016, 0, 0.098, 0.074], [0.958, 0.014, 0, 0.096, 0.073], [0.963, 0.001, 0, 0.076, 0.067],
      [0.99, -0.002, 0, 0.07, 0.061], [1.015, -0.004, 0, 0.044, 0.038], [1.024, -0.004, 0, 0, 0]], n, r);
    schlauch(s, HUT, [[0.958, 0, 0, 0.05, 0.05], [0.953, 0, 0, 0.125, 0.118], [0.96, 0, 0, 0.125, 0.118], [0.968, 0, 0, 0.072, 0.064],
      [1.005, 0, 0, 0.064, 0.056], [1.02, 0, 0, 0.04, 0.035], [1.024, 0, 0, 0, 0]], n, r);
    [1, -1].forEach(function (v) {
      var l = v > 0, y = v * 0.046, ya = v * 0.128;
      schlauch(s, l ? BEIN_L : BEIN_R, [[0.03, -0.006, y, 0.016, 0.016], [0.06, -0.006, y, 0.025, 0.023], [0.13, -0.01, y, 0.032, 0.029], [0.21, -0.012, y, 0.042, 0.036],
        [0.285, 0, y, 0.039, 0.036], [0.36, 0.002, y, 0.046, 0.041], [0.44, 0, y, 0.057, 0.045], [0.49, -0.004, y, 0.058, 0.043], [0.52, -0.004, y, 0.04, 0.03], [0.53, -0.004, y, 0, 0]], n, rs);
      // Schuh: Ferse bis Zehen, Sohle flach
      schlauch(s, l ? SCHUH_L : SCHUH_R, [[0, 0.022, y, 0.056, 0.022], [0.002, 0.026, y, 0.072, 0.029], [0.018, 0.024, y, 0.071, 0.029], [0.031, 0.01, y, 0.05, 0.025],
        [0.046, -0.006, y, 0.029, 0.024], [0.054, -0.006, y, 0, 0]], fein ? 1.4 : 1, rs);
      schlauch(s, l ? ARM_L : ARM_R, [[0.4, 0.01, ya * 1.09, 0, 0], [0.404, 0.01, ya * 1.09, 0.013, 0.008], [0.43, 0.008, ya * 1.09, 0.021, 0.011], [0.46, 0.004, ya * 1.09, 0.021, 0.013], [0.482, 0, ya * 1.09, 0.0165, 0.0135],
        [0.5, 0, ya * 1.09, 0.0175, 0.016], [0.57, 0, ya * 1.08, 0.024, 0.022], [0.645, 0, ya * 1.06, 0.026, 0.025], [0.72, 0, ya * 1.02, 0.032, 0.03],
        [0.775, 0, ya * 0.94, 0.037, 0.035], [0.805, -0.002, ya * 0.82, 0.034, 0.036], [0.822, -0.002, ya * 0.66, 0.02, 0.026], [0.828, -0.002, ya * 0.55, 0, 0]], n, rs);
      if (fein) ei(s, l ? ARM_L : ARM_R, 0.027, ya * 1.06, 0.452, 0.008, 0.008, 0.02, 6);   // Daumen
    });
    schlauch(s, ROCK, [[0.6, 0, 0, 0.056, 0.078], [0.54, -0.002, 0, 0.074, 0.095], [0.44, 0, 0, 0.092, 0.108], [0.33, 0, 0, 0.108, 0.12], [0.331, 0, 0, 0.1, 0.112], [0.42, 0, 0, 0.05, 0.06]], n, r);
    schlauch(s, REIF, [[0.71, 0, 0, 0.1, 0.12], [0.69, 0, 0, 0.14, 0.16], [0.71, 0, 0, 0.18, 0.2], [0.735, 0, 0, 0.19, 0.21], [0.76, 0, 0, 0.18, 0.2],
      [0.78, 0, 0, 0.14, 0.16], [0.76, 0, 0, 0.1, 0.12]], n, fein ? 20 : 10);   // Schwimmreif
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(s.pos, 3));
    g.setAttribute('teil', new T.Float32BufferAttribute(s.teil, 1));
    g.setIndex(s.idx);
    g.computeVertexNormals();
    // Hose ohne Kante: Becken und Oberschenkel bekommen rund um die Hüfte dieselben Normalen
    var P = g.attributes.position, N = g.attributes.normal, v = new T.Vector3(), q = new T.Vector3();
    for (var i = 0; i < P.count; i++) {
      var te = s.teil[i], zz = P.getZ(i), f = te === RUMPF ? weich(0.56, 0.51, zz) : (te === BEIN_L || te === BEIN_R ? weich(0.4, 0.47, zz) : 0);
      if (!f) continue;
      q.set(P.getX(i) * 1.7, P.getY(i), 0).normalize();
      v.fromBufferAttribute(N, i).lerp(q, f).normalize();
      N.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }

  /* ---------- Shader ---------------------------------------------------------- */
  // Gelenke beugen. aBein: Hüfte links/rechts, Knie links/rechts. aArm: Schulter links/rechts, Ellbogen links/rechts.
  // aLage: Rücken (vor), Kopf (seitlich), Arme abspreizen, Höhe.
  var GELENKE = [
    'attribute float teil; attribute vec4 aBein; attribute vec4 aArm; attribute vec4 aLage; attribute vec4 aFarben; attribute float aTrage;',
    'bool traegt(float was) { return mod(floor(aTrage / was + 0.001), 2.0) > 0.5; }',
    'void dreh(inout vec3 p, inout vec3 n, float z0, float a) {',   // um die Querachse: positiv = nach vorn heben
    '  float c = cos(a), s = sin(a); p.z -= z0;',
    '  p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c + z0); n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);',
    '}',
    'void mensch(inout vec3 p, inout vec3 n) {',
    '  int t = int(teil + 0.5); float z = p.z;',
    '  bool weg = (t == 2 && traegt(32.0)) || (t == 3 && !traegt(8.0)) || (t == 4 && !traegt(4.0)) || (t == 5 && !traegt(32.0)) || (t == 13 && !traegt(16.0)) || (t == 14 && !traegt(1024.0));',
    '  if (weg) { p = vec3(0.0, 0.0, 0.6); return; }',
    '  if (traegt(512.0) && t >= 1 && t <= 6) p = vec3(p.xy * 1.3, (p.z - 0.86) * 1.3 + 0.86);',   // Kind: größerer Kopf
    '  if (traegt(128.0)) {',   // Frau: schmalere Schultern und Taille, breitere Hüfte, Brust
    '    if (t == 0) { p.y *= 1.0 + 0.07 * smoothstep(0.6, 0.52, z) - 0.13 * smoothstep(0.55, 0.63, z) * smoothstep(0.73, 0.65, z) - 0.1 * smoothstep(0.72, 0.8, z);',
    '      p.x *= 1.0 - 0.1 * smoothstep(0.55, 0.63, z) * smoothstep(0.7, 0.65, z); p.x += step(0.0, p.x) * 0.02 * smoothstep(0.69, 0.735, z) * smoothstep(0.785, 0.745, z) * smoothstep(0.1, 0.04, abs(p.y)); }',
    '    if (t == 11 || t == 12) { p.y -= sign(p.y) * 0.012; }',
    '  }',
    '  if (t >= 7 && t <= 10) {',
    '    bool l = t == 7 || t == 9;',
    '    dreh(p, n, 0.285, -(l ? aBein.z : aBein.w) * smoothstep(0.33, 0.24, z));',
    '    dreh(p, n, 0.52, (l ? aBein.x : aBein.y) * smoothstep(0.57, 0.47, z));',
    '  } else if (t == 13) {',   // Rock folgt beiden Beinen
    '    dreh(p, n, 0.52, mix(aBein.y, aBein.x, smoothstep(-0.07, 0.07, p.y)) * 0.85 * smoothstep(0.56, 0.4, z));',
    '  } else {',
    '    if (t == 11 || t == 12) {',
    '      bool l = t == 11; float v = l ? 1.0 : -1.0;',
    '      dreh(p, n, 0.645, (l ? aArm.z : aArm.w) * smoothstep(0.68, 0.61, z));',
    '      float a = aLage.z * v, c = cos(a), s = sin(a); p -= vec3(0.0, v * 0.112, 0.805);',
    '      p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c) + vec3(0.0, v * 0.112, 0.805); n = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);',
    '      dreh(p, n, 0.805, l ? aArm.x : aArm.y);',
    '    } else if (t >= 1 && t != 14) {',
    '      float c = cos(aLage.y), s = sin(aLage.y); p.xy = mat2(c, s, -s, c) * p.xy; n.xy = mat2(c, s, -s, c) * n.xy;',
    '      dreh(p, n, 0.86, aLage.x * (aLage.x < -0.5 ? 0.35 : 0.6));',   // Kopf bleibt aufrechter als der Rücken
    '    }',
    '    dreh(p, n, 0.52, -aLage.x * (t == 0 ? smoothstep(0.48, 0.6, z) : 1.0));',
    '  }',
    '  p.z += aLage.w;',
    '}'
  ].join('\n');
  var FARBEN = [
    'flat in highp vec4 vFarben; flat in highp float vTrage; varying vec3 vRuhe; varying float vTeil;',
    'bool traegt(float was) { return mod(floor(vTrage / was + 0.001), 2.0) > 0.5; }',
    'vec3 farbe(highp float f) { return pow(vec3(floor(f / 65536.0), mod(floor(f / 256.0), 256.0), mod(f, 256.0)) / 255.0, vec3(2.2)); }',
    'vec3 kleidung() {',
    '  int t = int(vTeil + 0.5); float z = vRuhe.z; vec3 haut = farbe(vFarben.x), oben = farbe(vFarben.y), hose = farbe(vFarben.z), haar = farbe(vFarben.w);',
    '  bool bade = traegt(256.0), frau = traegt(128.0);',
    '  if (t == 0) {',
    '    float kragen = 0.838 - (vRuhe.x > 0.0 && !traegt(64.0) ? 0.03 * smoothstep(0.045, 0.0, abs(vRuhe.y)) : 0.0);',
    '    if (z > kragen) return haut;',
    '    if (bade) return frau ? (z > 0.775 ? haut : hose) : (z > 0.56 ? haut : hose);',
    '    if (traegt(64.0) && ((z > 0.625 && z < 0.65) || (z > 0.715 && z < 0.74))) return vec3(0.75, 0.78, 0.7);',   // Reflexstreifen
    '    if (z < 0.55 && !traegt(16.0)) return hose;',
    '    return traegt(4096.0) && mod(z * 45.0, 2.0) < 1.0 ? vec3(0.84, 0.83, 0.8) : oben;',
    '  }',
    '  if (t == 1) {',   // Gesicht: Lippen und Augenbrauen, nur vorn
    '    float vorn = step(0.035, vRuhe.x), ay = abs(vRuhe.y);',
    '    if (traegt(2048.0) && vorn > 0.5 && abs(z - 0.936) < 0.0095 - 0.006 * step(ay, 0.006) && ay < 0.043) return vec3(0.015, 0.014, 0.016);',   // Sonnenbrille
    '    float lippe = vorn * smoothstep(1.0, 0.6, length(vec2(ay / 0.019, (z - 0.886 - ay * ay * 13.0) / 0.0055)));',
    '    float braue = vorn * smoothstep(1.0, 0.6, length(vec2((ay - 0.023) / 0.0135, (z - 0.951 + (ay - 0.02) * 0.05 + ay * ay * 2.0) / 0.0036)));',
    '    return mix(mix(haut, haut * vec3(0.72, 0.42, 0.4), lippe * 0.8), (traegt(4.0) ? vec3(0.06, 0.04, 0.03) : haar * 0.6), braue * 0.75);',
    '  }',
    '  if (t == 2) return traegt(4.0) ? vec3(0.06, 0.04, 0.03) : haar;',
    '  if (t == 3 || t == 4) return haar;',
    '  if (t == 5) return z > 0.966 && z < 0.98 ? oben : vec3(0.72, 0.55, 0.3);',
    '  if (t == 6 && traegt(2048.0)) return vec3(0.015, 0.014, 0.016);',
    '  if (t == 14) return mod(floor(atan(vRuhe.y, vRuhe.x) * 1.2733 + 8.0), 2.0) < 1.0 ? oben : vec3(0.86, 0.85, 0.82);',
    '  if (t == 6) return length(vec2(abs(vRuhe.y) - 0.0215, z - 0.935)) < 0.0052 ? vec3(0.03, 0.02, 0.015) : vec3(0.75, 0.73, 0.7);',
    '  if (t == 7 || t == 8) { float saum = bade ? (frau ? 0.5 : 0.41) : (traegt(16.0) ? 0.5 : (traegt(2.0) ? 0.345 : 0.0));',
    '    if (traegt(64.0) && z > 0.15 && z < 0.175) return vec3(0.75, 0.78, 0.7); return z < saum ? haut : hose; }',
    '  if (t == 9 || t == 10) return bade ? haut : (traegt(2.0) || traegt(16.0) ? vec3(0.62, 0.58, 0.5) : vec3(0.035, 0.03, 0.028));',
    '  if (t == 11 || t == 12) { if (z < 0.487 || bade) return haut; if (traegt(1.0) && z < 0.715) return haut; return traegt(4096.0) && mod(z * 45.0, 2.0) < 1.0 ? vec3(0.84, 0.83, 0.8) : oben; }',
    '  return oben;',
    '}'
  ].join('\n');
  function gelenkig(sh) {
    sh.vertexShader = GELENKE + '\n' + sh.vertexShader;
    return sh;
  }
  function stoffMat() {
    var m = new T.MeshStandardMaterial({ roughness: 0.78 });
    m.defines.OHNE_SCHNEE = '';
    m.onBeforeCompile = function (sh) {
      gelenkig(sh);
      sh.vertexShader = 'flat out highp vec4 vFarben; flat out highp float vTrage; varying vec3 vRuhe; varying float vTeil;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal), mPos = position;\nvFarben = aFarben; vTrage = aTrage; vRuhe = position; vTeil = teil;\nmensch(mPos, objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = mPos;');
      sh.fragmentShader = FARBEN + '\n' + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = kleidung();');
    };
    m.customProgramCacheKey = function () { return 'mensch'; };
    return m;
  }
  function schattenMat() {
    var m = new T.MeshDepthMaterial();
    m.onBeforeCompile = function (sh) {
      gelenkig(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position, mN = vec3(0.0, 0.0, 1.0);\nmensch(transformed, mN);');
    };
    m.customProgramCacheKey = function () { return 'menschSchatten'; };
    return m;
  }

  /* ---------- Aussehen --------------------------------------------------------- */
  function zufall(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function aus(liste, z) { return liste[Math.floor(z * liste.length) % liste.length]; }
  function zahl(farbe) { return new T.Color(farbe).getHex(T.SRGBColorSpace); }
  var HAUT = ['#e6b797', '#dfab87', '#d49c74', '#bd835b', '#a06c48', '#6e4630'];
  var HAARE = ['#2a1d15', '#4a3020', '#6b4526', '#a9783f', '#d3b06a', '#8a8580', '#c9c6c0', '#1a1614'];
  var BUNT = ['#c8402e', '#2f6fb0', '#e9bd3a', '#f4f2ec', '#3f8f5a', '#d9772b', '#7b4fa0', '#dfe6ea', '#e58fa0', '#2b4a6b', '#57b5b0'];
  var HOSEN = ['#2b3a52', '#3c4a5e', '#22262c', '#8a7a60', '#5a5044'], SOMMERHOSEN = ['#b8a888', '#3c5878', '#dcd6c6', '#4a5a4a', '#7a8894'];
  var JACKEN = ['#7a2f2a', '#26415e', '#3d4a3a', '#51483f', '#b58a2c', '#5b3b5e', '#20252b'];
  // art: 'arbeit' (Overall mit Reflexstreifen und Helm), 'alltag', 'urlaub', 'bade', 'winter'. oben/kopf: feste Farben.
  var personen = {};
  function person(nr, art, oben, kopf, kind) {
    var key = nr + '|' + art + '|' + oben + '|' + kopf + '|' + kind, p = personen[key];
    if (p) return p;
    function z(k) { return zufall(nr * 7.13 + k * 3.7 + art.length); }
    var frau = z(1) < (art === 'arbeit' ? 0.2 : 0.5), t = frau ? FRAU : 0, stoff = oben || aus(art === 'winter' ? JACKEN : BUNT, z(4)), hose = aus(HOSEN, z(5));
    var haar = aus(HAARE, z(3));
    if (frau && z(6) < 0.75) t += LANG;
    if (art === 'arbeit') { t += STREIFEN; hose = stoff; if (z(7) < 0.3) stoff = '#e8702a'; }
    if (art === 'urlaub') {
      hose = aus(SOMMERHOSEN, z(5));
      t += KURZARM;
      if (frau && z(8) < 0.55) t += MIT_ROCK; else if (z(8) < 0.8) t += KURZHOSE;
      if (z(9) < 0.25) t += MIT_HUT;
    }
    if (art === 'alltag') { if (z(8) < 0.4) t += KURZARM; if (frau && z(7) < 0.25) t += MIT_ROCK; }
    if (art === 'bade') { t += BADE; hose = aus(BUNT, z(5)); }
    if ((art === 'urlaub' || art === 'bade') && z(12) < 0.35) t += BRILLE;
    if ((art === 'urlaub' || art === 'alltag') && !(t & MIT_ROCK) && z(13) < 0.25) t += RINGEL;
    if (kind) {
      t = (t & ~(FRAU | BRILLE)) | KIND;
      if (art === 'bade' && z(14) < 0.6) t |= MIT_REIF;
    }
    if (kopf) { t += MIT_HELM; haar = kopf; t = t & ~LANG; }
    p = personen[key] = { farben: [zahl(aus(HAUT, Math.pow(z(2), 1.5))), zahl(stoff), zahl(hose), zahl(haar)], trage: t, gross: kind ? 0.56 + z(10) * 0.14 : (frau ? 0.95 : 1.02) + (z(10) - 0.5) * 0.08 };
    return p;
  }

  /* ---------- Haltung ------------------------------------------------------------ */
  // phase: Gehphase im Bogenmaß (siehe schritte) oder Zeit in Sekunden. Ergebnis h: [Hüfte l, r, Knie l, r, Schulter l, r, Ellbogen l, r, Rücken, Kopf, abspreizen, Höhe]
  var h = new Float32Array(12);
  function setzeH(a, b, c, d, e, f, g, i, k, l, m, n) { h[0] = a; h[1] = b; h[2] = c; h[3] = d; h[4] = e; h[5] = f; h[6] = g; h[7] = i; h[8] = k; h[9] = l; h[10] = m; h[11] = n; }
  var OBER = HUEFTE - KNIE, UNTER = KNIE;
  function bodenkontakt() {   // Figur so weit absenken, dass der tiefere Fuß den Boden berührt
    function lang(a, k) { return OBER * Math.cos(a) + UNTER * Math.cos(a - k); }
    h[11] = Math.max(lang(h[0], h[2]), lang(h[1], h[3])) - HUEFTE;
  }
  function schritte(weg, gross) { return weg / (gross * 0.84) * 2 * Math.PI; }   // zurückgelegter Weg → Gehphase
  var HALTUNG = {
    gehen: function (p) {
      var s = Math.sin(p), c = Math.cos(p + 0.35);
      setzeH(0.4 * s + 0.04, -0.4 * s + 0.04, 0.08 + 0.95 * Math.max(0, c), 0.08 + 0.95 * Math.max(0, -c), -0.42 * s, 0.42 * s, 0.28 - 0.2 * s, 0.28 + 0.2 * s, 0.04, 0, 0.03, 0);
      bodenkontakt();
    },
    rennen: function (p) {
      var s = Math.sin(p), c = Math.cos(p + 0.35);
      setzeH(0.7 * s + 0.15, -0.7 * s + 0.15, 0.25 + 1.4 * Math.max(0, c), 0.25 + 1.4 * Math.max(0, -c), -0.8 * s, 0.8 * s, 1.4, 1.4, 0.16, 0, 0.12, 0);
      bodenkontakt(); h[11] += Math.abs(Math.cos(p)) * 0.03;
    },
    stehen: function (t, nr) {   // Gewicht verlagern, umsehen; manche halten etwas in der Hand
      var w = Math.sin(t * 0.5 + nr * 2.1) * 0.03, halten = zufall(nr + 0.3);
      setzeH(0.05 + w, -0.05 - w, 0.06, 0.04, 0.04 + w, 0.02, 0.2, 0.15, 0.01, Math.sin(t * 0.37 + nr * 1.7) * 0.6, 0.04, 0);
      if (halten < 0.35) { h[5] = 0.45; h[7] = 1.5 + Math.sin(t * 0.8 + nr) * 0.15; }
      bodenkontakt();
    },
    reden: function (t, nr) {   // mit Gesten, wer gerade spricht
      HALTUNG.stehen(t, nr);
      var dran = Math.max(0, Math.sin(t * 0.45 + nr * 3.1));
      h[4] = 0.1 + dran * (0.4 + Math.sin(t * 3.1 + nr) * 0.2); h[6] = 0.3 + dran * (1.1 + Math.sin(t * 2.3 + nr) * 0.3);
      h[9] = Math.sin(t * 0.6 + nr) * 0.25;
    },
    reling: function (t, nr) { setzeH(-0.12, -0.02, 0.05, 0.02, 0.95, 0.95, 0.5, 0.5, 0.22, Math.sin(t * 0.3 + nr) * 0.7, 0.12, 0); bodenkontakt(); },
    schweissen: function (t) { setzeH(0.5, 0.15, 0.75, 0.5, 1.2 + Math.sin(t * 23) * 0.03, 1.1, 0.35, 0.5, 0.45, 0, 0.02, 0); bodenkontakt(); },
    rad: function (p) {
      setzeH(1.0 + 0.4 * Math.sin(p), 1.0 - 0.4 * Math.sin(p), 1.15 + 0.4 * Math.sin(p + 1.2), 1.15 - 0.4 * Math.sin(p + 1.2), 1.05, 1.05, 0.25, 0.25, 0.4, 0, 0.1, 0);
    },
    liegen: function (t, nr) {   // halb aufgerichtet auf der Liege; Hüfte auf Höhe 0
      var bein = zufall(nr + 0.7) < 0.5 ? 0.45 : 0;
      setzeH(1.52 + bein, 1.5, bein * 2, 0.02, 0.25, 0.3, 0.3, 0.5, -1.1, Math.sin(t * 0.2 + nr) * 0.4, 0.16, -HUEFTE + 0.05);
      if (zufall(nr + 0.1) < 0.4) { h[4] = h[5] = 1.0; h[6] = h[7] = 1.1; h[10] = 0; }   // liest
    },
    sitzen: function (t, nr) {   // auf dem Barhocker, ein Arm auf der Theke, die andere Hand am Glas
      var trinkt = Math.max(0, Math.sin(t * 0.4 + nr * 2.3) - 0.6) * 2.5;
      setzeH(1.25, 1.15, 1.0, 0.9, 0.75, 0.7 + trinkt * 0.3, 0.8, 0.8 + trinkt * 1.1, 0.12, Math.sin(t * 0.5 + nr * 1.9) * 0.7, 0.12, 0);
    },
    schwimmen: function (t, nr) {   // Brustschwimmen; Hüfte auf Höhe 0 (Wasserlinie)
      var s = Math.sin(t * 2.2 + nr), z = Math.max(0, s);
      setzeH(-1.5 + z * 0.12, -1.56 + z * 0.2, 0.05 + z * 0.2, 0.1 + z * 0.1, 2.6 - z * 0.9, 2.6 - z * 0.9, z * 1.3, z * 1.3, 1.42, 0, 0.1 + Math.max(0, -s) * 0.8, -HUEFTE - 0.015);
    },
    baden: function (t, nr) {   // steht bis zur Brust im Wasser
      var s = Math.sin(t * 1.3 + nr * 2);
      setzeH(0, 0, 0, 0, 0.9 + s * 0.15, 0.9 - s * 0.15, 0.4, 0.4, 0.02, Math.sin(t * 0.4 + nr) * 0.8, 0.5 + s * 0.25, -0.72 + Math.sin(t * 1.1 + nr) * 0.015);
    },
    jubeln: function (t, nr) {
      var s = Math.sin(t * 7 + nr * 2);
      setzeH(0.05, -0.05, 0.08, 0.08, 2.6 + s * 0.25, nr % 3 ? 2.6 - s * 0.25 : 0.1, 0.3, 0.3, 0, 0, 0.25, 0);
      bodenkontakt(); h[11] += Math.max(0, Math.sin(t * 6 + nr * 1.3)) * 0.07;
    }
  };

  /* ---------- Schar: alle Menschen einer Szene -------------------------------------- */
  var geo = {};
  var WERTE = { aBein: 4, aArm: 4, aLage: 4, aFarben: 4, aTrage: 1 };
  function schar(szene, kamera, max) {
    var stoff = stoffMat(), schatten = schattenMat(), sichtbar = {};
    ['fein', 'grob'].forEach(function (art) {
      if (!geo[art]) geo[art] = koerperBauen(art === 'fein');
      var g = new T.BufferGeometry(), q = geo[art];
      g.setIndex(q.index);
      Object.keys(q.attributes).forEach(function (n) { g.setAttribute(n, q.attributes[n]); });
      Object.keys(WERTE).forEach(function (n) {
        g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(max * WERTE[n]), WERTE[n]).setUsage(T.DynamicDrawUsage));
      });
      var m = new T.InstancedMesh(g, stoff, max);
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.customDepthMaterial = schatten;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.count = 0;
      szene.add(m);
      sichtbar[art] = { mesh: m, n: 0 };
    });
    var mx = new T.Matrix4(), ort = new T.Vector3(), dreh = new T.Quaternion(), mass = new T.Vector3(), Z = new T.Vector3(0, 0, 1);
    var dreh2 = new T.Quaternion(), weg = new T.Vector3(), mass2 = new T.Vector3();
    return {
      // Eine Person in diesem Bild: Ort, Blickrichtung w (Winkel um z), Höhe gross, Person p, Haltung, Phase oder Zeit, Nummer.
      // basis: Matrix des Schiffs, auf dem sie steht (Ort und Winkel gelten dann auf dem Schiff)
      setze: function (x, y, z, w, gross, p, haltung, phase, nr, basis) {
        ort.set(x, y, z); dreh.setFromAxisAngle(Z, w);
        var g = gross * p.gross;
        if (basis) {
          ort.applyMatrix4(basis);
          basis.decompose(weg, dreh2, mass2);
          dreh.premultiply(dreh2); g *= mass2.z;
        }
        var s = kamera.position.distanceTo(ort) < g * 42 ? sichtbar.fein : sichtbar.grob, n = s.n;
        if (n >= max) return;
        mx.compose(ort, dreh, mass.set(g, g, g)).toArray(s.mesh.instanceMatrix.array, n * 16);
        HALTUNG[haltung](phase, nr || 0);
        var a = s.mesh.geometry.attributes;
        for (var i = 0; i < 4; i++) {
          a.aBein.array[n * 4 + i] = h[i]; a.aArm.array[n * 4 + i] = h[4 + i]; a.aLage.array[n * 4 + i] = h[8 + i];
          a.aFarben.array[n * 4 + i] = p.farben[i];
        }
        a.aTrage.array[n] = p.trage;
        s.n++;
      },
      // Ende des Bilds: Anzahl übernehmen und nur den benutzten Teil zur Grafikkarte schicken
      fertig: function () {
        ['fein', 'grob'].forEach(function (art) {
          var s = sichtbar[art], a = s.mesh.geometry.attributes;
          s.mesh.count = s.n; s.mesh.visible = s.n > 0;
          if (s.n) [s.mesh.instanceMatrix].concat(Object.keys(WERTE).map(function (k) { return a[k]; })).forEach(function (b) {
            b.clearUpdateRanges(); b.addUpdateRange(0, s.n * b.itemSize); b.needsUpdate = true;
          });
          s.n = 0;
        });
      },
      anzahl: function () { return sichtbar.fein.mesh.count + sichtbar.grob.mesh.count; }
    };
  }

  /* ---------- Leben auf dem Sonnendeck ------------------------------------------------
     deck (aus sonnendeckBauen in render-3d.js), Maße auf dem Schiff, x zum Bug:
     rand (Streifen für Liegen am Deckrand), orte [{x0, x1, z, halb(x)}], sperren [[x0, x1, y0, y1]], pool [x0, x1, halbe Breite, Wasserhöhe], whirl [[x, y, z, Abstand]], liegen [{x, y, z}],
     platz {x0, x1, b, z, ball}, bar {x, z, hocker [[x, y, Blickrichtung]]}, anzahl. Wer geht, sucht sich ein Ziel, geht um Becken und andere Leute herum und bleibt dort
     etwas stehen. lage: hell 0..1, nass, kalt. */
  var GROSS = 3.8, GEHEN = 2.9;   // Höhe und Tempo auf dem Schiff (etwas größer als maßstäblich, damit man sie sieht)
  function frei(deck, o, x, y) {
    if (x < o.x0 + 0.8 || x > o.x1 - 0.8 || Math.abs(y) > Math.max(1, o.halb(x) - deck.rand)) return false;
    return o.terrasse || !deck.sperren.some(function (s) { return x > s[0] - 1 && x < s[1] + 1 && y > s[2] - 1 && y < s[3] + 1; });
  }
  function platzSuchen(deck, o) {
    for (var i = 0; i < 40; i++) {
      var x = o.x0 + 0.8 + Math.random() * (o.x1 - o.x0 - 1.6), b = Math.max(1, o.halb(x) - deck.rand), y = (Math.random() * 2 - 1) * b;
      if (frei(deck, o, x, y)) return [x, y];
    }
    return null;
  }
  function wegFrei(deck, o, x0, y0, x1, y1) {
    for (var i = 1; i <= 16; i++) if (!frei(deck, o, x0 + (x1 - x0) * i / 16, y0 + (y1 - y0) * i / 16)) return false;
    return true;
  }
  // Ecken um Becken, Schornsteine und Sportplatz: darüber führen die Wege, wenn es geradeaus nicht geht.
  // Welche Ecken einander sehen, wird einmal je Deck berechnet.
  function ecken(deck, o) {
    if (o.ecken) return o.ecken;
    var E = o.ecken = [];
    if (!o.terrasse) deck.sperren.forEach(function (s) {
      [[s[0] - 1.6, s[2] - 1.6], [s[0] - 1.6, s[3] + 1.6], [s[1] + 1.6, s[2] - 1.6], [s[1] + 1.6, s[3] + 1.6]].forEach(function (e) { if (frei(deck, o, e[0], e[1])) E.push({ p: e, nach: [] }); });
    });
    E.forEach(function (a) { E.forEach(function (b) { if (a !== b && sicht(deck, o, a.p, b.p)) a.nach.push(b); }); });
    return E;
  }
  function sicht(deck, o, a, b) { return wegFrei(deck, o, a[0], a[1], b[0], b[1]); }
  function weit(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  // Kürzester Weg über die Ecken (Dijkstra). Eine zufällige Lieblingsseite verteilt die Leute auf Backbord und Steuerbord.
  function wegSuchen(deck, o, von, nach) {
    if (sicht(deck, o, von, nach)) return [nach];
    var seite = Math.random() < 0.5 ? -1 : 1, offen = [], E = ecken(deck, o);
    E.forEach(function (e) { e.vor = null; e.fertig = false; e.d = sicht(deck, o, von, e.p) ? weit(von, e.p) : Infinity; if (e.d < Infinity) offen.push(e); });
    while (offen.length) {
      offen.sort(function (a, b) { return b.d - a.d; });
      var e = offen.pop();
      if (e.fertig) continue;
      e.fertig = true;
      if (sicht(deck, o, e.p, nach)) {
        var weg = [nach];
        for (; e; e = e.vor) weg.unshift(e.p);
        return weg;
      }
      e.nach.forEach(function (n) {
        var d = e.d + weit(e.p, n.p) * (n.p[1] * seite > 0 ? 1 : 1.6);
        if (d < n.d) { n.d = d; n.vor = e; offen.push(n); }
      });
    }
    return null;
  }
  // Ziel dort, wo gerade wenig los ist
  function neuesZiel(deck, l) {
    var best = null, voll = Infinity;
    for (var i = 0; i < 4; i++) {
      var z = platzSuchen(deck, l.o);
      if (!z || weit(z, [l.x, l.y]) < 5) continue;
      var n = deck.leute.filter(function (a) { return a !== l && a.x != null && (Math.hypot(a.x - z[0], a.y - z[1]) < 8 || (a.ende && weit(a.ende, z) < 8)); }).length;
      if (n < voll) { voll = n; best = z; }
    }
    var weg = best && wegSuchen(deck, l.o, [l.x, l.y], best);
    if (weg) { l.ende = best; l.weg = weg; l.ziel = weg.shift(); return; }
    l.ziel = null; l.pause = 1 + Math.random() * 2;
  }
  function deckBesetzen(deck, nr0) {
    var leute = deck.leute = [], gesamt = deck.orte.reduce(function (a, o) { return a + o.x1 - o.x0; }, 0);
    var liegen = deck.liegen.slice(), i, bad = 0, hocker = deck.bar ? deck.bar.hocker.slice() : [];
    function ortWahl() {
      var r = Math.random() * gesamt;
      for (var k = 0; k < deck.orte.length; k++) { if (r < deck.orte[k].x1 - deck.orte[k].x0) return deck.orte[k]; r -= deck.orte[k].x1 - deck.orte[k].x0; }
      return deck.orte[0];
    }
    if (deck.platz) for (i = 0; i < 4; i++) leute.push({ art: 'spiel', nr: nr0 + 900 + i, seite: i < 2 ? -1 : 1, quer: i % 2 ? 0.5 : -0.5 });
    if (deck.bar) leute.push({ art: 'wirt', nr: nr0 + 950 });
    for (i = 0; i < deck.anzahl; i++) {
      var q = i % 20, l = { nr: nr0 + i, pause: Math.random() * 4, phase: Math.random() * 6, w: Math.random() * 6 }, p;
      if (q < 4 && liegen.length) { l.art = 'liege'; l.l = liegen.splice(Math.floor(Math.random() * liegen.length), 1)[0]; leute.push(l); continue; }
      if (q === 4 && deck.whirl.length) { l.art = 'whirl'; l.l = deck.whirl[i % deck.whirl.length]; l.w = i * 1.9; leute.push(l); continue; }
      if (q < 8 && deck.pool) {
        l.art = 'bad'; bad++; l.schwimmt = q === 5; l.kind = q === 7;
        l.bx = (0.5 + bad * 0.7549) % 1;   // gleichmäßig verteilt, damit sich niemand überdeckt
        l.by = l.schwimmt ? 0.35 + Math.floor(i / 20) % 4 * 0.2 : (0.5 + bad * 0.5698) % 1 * 1.15 - 0.95;   // Schwimmer haben eigene Bahnen
        leute.push(l); continue;
      }
      if (q > 17 && hocker.length) { l.art = 'bar'; l.l = hocker.splice(Math.floor(Math.random() * hocker.length), 1)[0]; leute.push(l); continue; }
      l.o = ortWahl();
      if (q < 10) {   // an der Reling, Blick aufs Wasser
        l.art = 'reling'; l.s = i % 2 ? 1 : -1; l.x = l.o.x0 + 2 + Math.random() * (l.o.x1 - l.o.x0 - 4); l.y = l.s * (l.o.halb(l.x) - 1.5);
        if (l.o.halb(l.x) > 3) leute.push(l);
        continue;
      }
      p = platzSuchen(deck, l.o);
      if (!p) continue;
      l.x = p[0]; l.y = p[1]; l.art = 'geht';
      leute.push(l);
      if (q === 17) l.kind = true;   // Kind läuft allein herum, rennt auch mal
      if (q === 15 || q === 16) leute.push({ art: 'mit', mit: l, kind: q === 16, seite: i % 40 < 20 ? 1 : -1, nr: l.nr + 500, x: l.x, y: l.y - 0.5, o: l.o, w: l.w, phase: 0 });   // Paar oder Kind an der Seite
      if (q === 10 || q === 11) {   // Grüppchen: zwei, drei Leute im Gespräch
        l.art = 'gruppe'; l.w = Math.random() * 6;
        for (var k = 1; k < 2 + q % 2; k++) {
          var w = l.w + (k - 1) * 0.9, gx = l.x + Math.cos(w) * 2.3, gy = l.y + Math.sin(w) * 2.3;
          if (frei(deck, l.o, gx, gy)) leute.push({ art: 'gruppe', nr: l.nr + 300 + k * 50, x: gx, y: gy, o: l.o, w: w + Math.PI });
        }
      }
    }
  }
  function winkelZu(von, nach, schritt) {
    var d = Math.atan2(Math.sin(nach - von), Math.cos(nach - von));
    return von + Math.max(-schritt, Math.min(schritt, d));
  }
  function gehe(deck, l, dt, tempo) {
    if (l.pause > 0) {
      l.pause -= dt; l.tempo = 0;
      if (l.pause <= 0) neuesZiel(deck, l);
      return;
    }
    if (!l.ziel) { neuesZiel(deck, l); return; }
    var dx = l.ziel[0] - l.x, dy = l.ziel[1] - l.y, d = Math.hypot(dx, dy);
    // An einer Ecke nicht bis auf den Punkt gehen: sobald der nächste Punkt frei zu sehen ist, dorthin abbiegen
    if (l.weg.length && d < 4 && wegFrei(deck, l.o, l.x, l.y, l.weg[0][0], l.weg[0][1])) { l.ziel = l.weg.shift(); return; }
    l.gesamt = (l.gesamt || 0) + dt;
    if (l.gesamt > 4) {   // steckt fest (Gedränge): anderes Ziel
      if (Math.hypot(l.x - (l.vx || 0), l.y - (l.vy || 0)) < 3) neuesZiel(deck, l);
      l.gesamt = 0; l.vx = l.x; l.vy = l.y;
      if (!l.ziel) return;
    }
    if (d < 0.6) { l.ziel = null; l.pause = Math.random() < 0.5 ? 0.1 : 2 + Math.random() * 7; return; }
    dx /= d; dy /= d;
    deck.leute.forEach(function (a) {   // anderen ausweichen: rechts vorbei
      if (a === l || a.o !== l.o || a.x == null || a.mit === l || a.art === 'spiel') return;
      var ax = a.x - l.x, ay = a.y - l.y, ab = Math.hypot(ax, ay);
      if (ab > 3.6 || ab < 0.01) return;
      var k = (3.6 - ab) / 3.6 * 1.5;
      if (ax * dx + ay * dy > 0) { dx += ay / ab * k; dy -= ax / ab * k; }
      dx -= ax / ab * k * 0.6; dy -= ay / ab * k * 0.6;
    });
    l.w = winkelZu(l.w, Math.atan2(dy, dx), dt * 4);
    var v = tempo * dt, nx = l.x + Math.cos(l.w) * v, ny = l.y + Math.sin(l.w) * v;
    if (!frei(deck, l.o, nx, ny)) {   // Rand oder Becken: direkt aufs Ziel zu, sonst neues Ziel
      nx = l.x + (l.ziel[0] - l.x) / d * v; ny = l.y + (l.ziel[1] - l.y) / d * v;
      if (!frei(deck, l.o, nx, ny)) { neuesZiel(deck, l); return; }
      l.w = winkelZu(l.w, Math.atan2(l.ziel[1] - l.y, l.ziel[0] - l.x), dt * 8);
    }
    l.phase += schritte(Math.hypot(nx - l.x, ny - l.y), GROSS * (l.kind ? 0.63 : 1));
    if (!l.spur) l.spur = [];
    if (!l.spur.length || weit(l.spur[0], [nx, ny]) > 1) { l.spur.unshift([nx, ny]); l.spur.length = Math.min(l.spur.length, 14); }
    l.x = nx; l.y = ny; l.tempo = tempo;
  }
  // Wer zu jemandem gehört, geht neben ihm her; wird es eng, auf seiner Spur hinterher
  function mitgehen(deck, l, dt) {
    var f = l.mit, spur = f.spur || [], hier = [l.x, l.y], z = [f.x - Math.sin(f.w) * l.seite * 1.9, f.y + Math.cos(f.w) * l.seite * 1.9];
    if (!sicht(deck, l.o, hier, z)) z = spur.filter(function (p, i) { return i > 1 && sicht(deck, l.o, hier, p); })[0] || hier;
    var d = weit(hier, z), v = d > (f.tempo > 0 ? 0.1 : 0.7) ? Math.min(d, Math.min(GEHEN * 1.6, (f.tempo || 1.5) * 0.7 + d * 0.9) * dt) : 0;
    l.tempo = v / Math.max(dt, 1e-3);
    if (v > 0) {
      var dx = (z[0] - l.x) / d, dy = (z[1] - l.y) / d;
      if (frei(deck, l.o, l.x + dx * v, l.y + dy * v)) { l.x += dx * v; l.y += dy * v; }
      l.phase += schritte(v, GROSS * (l.kind ? 0.63 : 1));
      l.w = winkelZu(l.w, d > 0.8 ? Math.atan2(dy, dx) : f.w, dt * 5);
    } else l.w = winkelZu(l.w, Math.atan2(f.y - l.y, f.x - l.x), dt * 2);   // stehen: einander ansehen
  }
  function spielen(deck, l, t, dt, s, basis) {   // zwei gegen zwei, der Ball fliegt übers Netz
    var P = deck.platz, mitte = (P.x0 + P.x1) / 2, weit = (P.x1 - P.x0) / 4, takt = t / 1.5, flug = Math.floor(takt), f = takt - flug;
    function treffpunkt(n) { var seite = n % 2 ? 1 : -1; return [mitte + seite * weit * (0.8 + zufall(n) * 0.7), (zufall(n + 0.5) * 2 - 1) * P.b * 0.65]; }
    var a = treffpunkt(flug), b = treffpunkt(flug + 1);
    if (P.ball) P.ball.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, P.z + 3.6 + 4 * f * (1 - f) * 3.6);
    var zielSeite = b[0] > mitte ? 1 : -1, meiner = l.seite === zielSeite && (b[1] > 0) === (l.quer > 0);
    var zx = meiner ? b[0] + l.seite * 0.6 : mitte + l.seite * weit, zy = meiner ? b[1] : l.quer * P.b;
    if (l.x == null) { l.x = zx; l.y = zy; l.phase = 0; l.w = 0; }
    var dx = zx - l.x, dy = zy - l.y, d = Math.hypot(dx, dy), v = Math.min(d, dt * (meiner ? 7.5 : 4));
    if (d > 0.15) { l.x += dx / d * v; l.y += dy / d * v; l.phase += schritte(v, GROSS); }
    l.w = winkelZu(l.w, d > 0.6 ? Math.atan2(dy, dx) : (l.seite > 0 ? Math.PI : 0), dt * 9);
    s.setze(l.x, l.y, P.z, l.w, GROSS, person(l.nr, 'urlaub'), d > 0.6 ? 'rennen' : (meiner && f > 0.7 ? 'jubeln' : 'stehen'), d > 0.6 ? l.phase : t, l.nr, basis);
  }
  function deckLeben(s, deck, basis, t, dt, lage, nr0) {
    if (!deck.leute) deckBesetzen(deck, nr0 || 0);
    var sommer = !lage.nass && !lage.kalt, art = lage.kalt || lage.nass ? 'winter' : 'urlaub';
    var anteil = lage.nass ? 0.2 : (lage.hell < 0.35 ? 0.45 : (lage.kalt ? 0.5 : 1)), badezeit = sommer && lage.hell > 0.45;
    if (deck.platz && deck.platz.ball) deck.platz.ball.visible = badezeit;
    deck.leute.forEach(function (l, i) {
      if (l.art === 'bar' || l.art === 'wirt') { if (!sommer) return; }   // die Bar hat auch abends offen
      else if (l.art === 'liege' || l.art === 'bad' || l.art === 'whirl' || l.art === 'spiel') { if (!badezeit) return; }
      else if (zufall((l.mit ? l.mit.nr : l.nr) + 0.9) > anteil) return;
      if (l.art === 'spiel') return spielen(deck, l, t, dt, s, basis);
      if (l.art === 'liege') return s.setze(l.l.x, l.l.y, l.l.z, l.l.y > 0 ? -Math.PI / 2 : Math.PI / 2, GROSS, person(l.nr, l.nr % 4 ? 'bade' : 'urlaub'), 'liegen', t, l.nr, basis);
      if (l.art === 'bar') return s.setze(l.l[0], l.l[1], deck.bar.z, l.l[2], GROSS, person(l.nr, 'urlaub'), 'sitzen', t, l.nr, basis);
      if (l.art === 'wirt') return s.setze(deck.bar.x, 0, deck.bar.z, Math.sin(t * 0.23) * 2.5, GROSS, person(l.nr, 'alltag', '#f4f2ec'), 'reden', t, l.nr, basis);
      if (l.art === 'whirl') return s.setze(l.l[0] + Math.cos(l.w) * l.l[3], l.l[1] + Math.sin(l.w) * l.l[3], l.l[2], l.w + Math.PI, GROSS, person(l.nr, 'bade'), 'baden', t * 0.6, l.nr, basis);
      if (l.art === 'bad') {
        var P = deck.pool, lang = P[1] - P[0] - 5, px, py = l.by * (P[2] - 1.8), w;
        if (l.schwimmt) {   // Bahnen schwimmen
          var bahn = (t * 1.8 / Math.max(1, lang) + l.bx * 2) % 2;
          px = P[0] + 2.5 + (bahn < 1 ? bahn : 2 - bahn) * lang; w = bahn < 1 ? 0 : Math.PI;
        } else { px = P[0] + 2.5 + l.bx * lang + Math.sin(t * 0.13 + l.nr) * 0.6; w = l.w + Math.sin(t * 0.2 + l.nr); }
        return s.setze(px, py, P[3], w, GROSS, person(l.nr, 'bade', null, null, l.kind), l.schwimmt ? 'schwimmen' : 'baden', t, l.nr, basis);
      }
      var rennt = l.kind && l.art === 'geht' && (t * 0.1 + l.nr * 0.37) % 1 < 0.45;
      if (l.art === 'geht') gehe(deck, l, dt, GEHEN * (rennt ? 1.9 : 0.8 + zufall(l.nr) * 0.4));
      if (l.art === 'mit') mitgehen(deck, l, dt);
      var geht = (l.art === 'geht' || l.art === 'mit') && l.tempo > 0.2, hal = l.art === 'reling' ? 'reling' : (l.art === 'gruppe' ? 'reden' : (geht ? (rennt ? 'rennen' : 'gehen') : 'stehen'));
      s.setze(l.x, l.y, l.o.z, l.art === 'reling' ? l.s * Math.PI / 2 : l.w, GROSS, person(l.nr, art, null, null, l.kind), hal, geht ? l.phase : t, l.nr, basis);
    });
  }

  WT.Menschen = { schar: schar, person: person, schritte: schritte, deckLeben: deckLeben };
})(typeof window !== 'undefined' ? window : globalThis);
