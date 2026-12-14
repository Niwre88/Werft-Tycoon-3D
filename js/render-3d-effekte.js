/* ==========================================================================
   Werft-Tycoon – Effekte für die 3D-Ansicht (gehört zu render-3d.js)
   - Gemeinsame Werte für alle Standard-Materialien (Schnee, Zeit, Wind):
     liegender Schnee auf allem, was nach oben zeigt (Dächer, Kräne, Decks).
   - Kaskaden-Schatten: eine feine Schattenkarte nah an der Kamera, eine grobe
     für den Rest. Jeder Bildpunkt nimmt die feine, wenn er darin liegt.
   - Spiegelung im Wasser: die Szene wird gespiegelt (Kamera unter der
     Wasserfläche) in ein eigenes Bild gezeichnet, das Wasser liest es aus.
   - Rauch und Dampf als Teilchen im Raum (verdeckt von Gebäuden, treibt im Wind).
   - Lichtkegel und Lichtstrahlen (additiv, weich am Rand).
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T) return;

  /* ---------- Gemeinsame Werte ------------------------------------------------
     Three.js kopiert die Uniforms je Material. Ein Vector4, dessen clone() sich selbst
     liefert, wird von allen Materialien geteilt: x Schnee 0..1, y Zeit in s, z Wind, w Tageshelligkeit. */
  var welt = new T.Vector4(0, 0, 1, 0);
  welt.clone = function () { return this; };
  var SCHNEE = [
    '#include <normal_fragment_maps>',
    '#ifndef OHNE_SCHNEE',
    '  float obenAuf = dot(normal, normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz));',
    '  float schneeHier = weltWerte.x * smoothstep(0.5, 0.82, obenAuf);',
    '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), schneeHier);',
    '  roughnessFactor = mix(roughnessFactor, 0.8, schneeHier);',
    '  metalnessFactor = mix(metalnessFactor, 0.0, schneeHier);',
    '#endif'
  ].join('\n');
  ['standard', 'physical'].forEach(function (n) {
    var L = T.ShaderLib[n];
    if (!L) return;
    L.uniforms.weltWerte = { value: welt };
    L.vertexShader = 'uniform vec4 weltWerte;\n' + L.vertexShader;
    L.fragmentShader = 'uniform vec4 weltWerte;\n' + L.fragmentShader.replace('#include <normal_fragment_maps>', SCHNEE);
  });

  /* ---------- Kaskaden-Schatten -------------------------------------------------
     Zwei Sonnenlichter mit Schatten: [0] fein und nah (leuchtet), [1] grob und weit (Stärke 0,
     liefert nur die Schattenkarte). Ohne zweites Schattenlicht bleibt alles wie bei Three.js. */
  var C = T.ShaderChunk;
  C.shadowmap_pars_fragment += [
    '',
    '#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1',
    'float kaskade() {',
    '  vec3 k = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;',
    '  float rand = max(abs(k.x - 0.5), abs(k.y - 0.5));',
    '  float fern = getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity,',
    '    directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );',
    '  if (rand > 0.5) return fern;',
    '  float nah = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity,',
    '    directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );',
    '  return mix(nah, fern, smoothstep(0.42, 0.5, rand));',
    '}',
    '#endif'
  ].join('\n');
  var ALT = 'directionalLightShadow = directionalLightShadows[ i ];\n\t\tdirectLight.color *=';
  var stelle = C.lights_fragment_begin.indexOf(ALT);
  if (stelle >= 0) {
    var ende = C.lights_fragment_begin.indexOf('\n', stelle + ALT.length);
    var zeile = C.lights_fragment_begin.slice(stelle, ende);
    C.lights_fragment_begin = C.lights_fragment_begin.slice(0, stelle) +
      '#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0\n' +
      '\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ? kaskade() : 1.0;\n' +
      '\t\t#elif NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1\n' +
      '\t\tdirectLight.color = vec3( 0.0 );\n' +
      '\t\t#else\n\t\t' + zeile + '\n\t\t#endif' + C.lights_fragment_begin.slice(ende);
  }

  /* ---------- Spiegelung im Wasser ----------------------------------------------
     Wie Three.js' Reflector: Kamera an der Wasserfläche spiegeln, die Nah-Ebene schräg auf
     die Wasserfläche legen (so verschwindet alles darunter), Bild in halber Größe. */
  var sp = { ziel: null, kamera: new T.PerspectiveCamera(), matrix: new T.Matrix4(), an: false };
  var spU = { spiegelBild: { value: null }, spiegelMatrix: { value: sp.matrix }, spiegelAn: { value: 0 } };
  var v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), rot = new T.Matrix4(), ebene = new T.Plane(), q = new T.Vector4();
  function spiegeln(renderer, szene, kamera, wasser, h, anteil) {
    if (!anteil) { sp.an = false; spU.spiegelAn.value = 0; return; }
    var b = renderer.getDrawingBufferSize(new T.Vector2()), w = Math.ceil(b.x * anteil), hh = Math.ceil(b.y * anteil);
    if (!sp.ziel || sp.ziel.width !== w || sp.ziel.height !== hh) {
      if (sp.ziel) sp.ziel.dispose();
      var hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
      sp.ziel = new T.WebGLRenderTarget(w, hh, { type: hdr ? T.HalfFloatType : T.UnsignedByteType });
    }
    var oben = new T.Vector3(0, 0, 1), kp = v1.setFromMatrixPosition(kamera.matrixWorld);
    if (kp.z <= h + 1) { sp.an = false; spU.spiegelAn.value = 0; return; }
    rot.extractRotation(kamera.matrixWorld);
    var ziel = v2.set(0, 0, -1).applyMatrix4(rot).add(kp);
    var K = sp.kamera;
    K.position.set(kp.x, kp.y, 2 * h - kp.z);
    ziel.set(ziel.x, ziel.y, 2 * h - ziel.z);
    K.up.set(0, 1, 0).applyMatrix4(rot).reflect(oben);
    K.lookAt(ziel);
    K.far = kamera.far; K.near = kamera.near;
    K.updateMatrixWorld();
    K.projectionMatrix.copy(kamera.projectionMatrix);
    K.projectionMatrixInverse.copy(kamera.projectionMatrixInverse);
    sp.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(K.projectionMatrix).multiply(K.matrixWorldInverse);
    // Schräge Nah-Ebene: schneidet alles unter dem Wasser ab
    ebene.setFromNormalAndCoplanarPoint(oben, v3.set(0, 0, h - 0.3)).applyMatrix4(K.matrixWorldInverse);
    var e = K.projectionMatrix.elements, c = new T.Vector4(ebene.normal.x, ebene.normal.y, ebene.normal.z, ebene.constant);
    q.x = (Math.sign(c.x) + e[8]) / e[0]; q.y = (Math.sign(c.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
    c.multiplyScalar(2 / c.dot(q));
    e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w;
    var sichtbar = wasser.map(function (m) { var v = m.visible; m.visible = false; return v; });
    renderer.setRenderTarget(sp.ziel);
    renderer.render(szene, K);
    renderer.setRenderTarget(null);
    wasser.forEach(function (m, i) { m.visible = sichtbar[i]; });
    sp.an = true;
    spU.spiegelBild.value = sp.ziel.texture;
    spU.spiegelAn.value = 1;
  }

  /* ---------- Wasser: Wellen, Spiegelung, Schaum, Regenringe -------------------
     Wird in die onBeforeCompile des Wasser-Materials eingehängt (render-3d.js).
     opt: { kai, ufer, pier: [x0, y0, x1, y1] (Three-Achsen), bojen: [[x, y], ...] (Three-Achsen) } */
  var wasserU = { wellenHub: { value: 0.2 }, regen: { value: 0 } };
  function wasserShader(sh, opt) {
    Object.assign(sh.uniforms, spU, wasserU);
    sh.uniforms.bojen = { value: opt.bojen.map(function (b) { return new T.Vector2(b[0], b[1]); }) };
    var nb = opt.bojen.length;
    var welle = [
      'float wHoehe(vec2 p) {',
      '  float t = weltWerte.y;',
      '  float h = sin(dot(p, vec2(0.071, 0.052)) + t * 1.1) * 0.5 + sin(dot(p, vec2(-0.043, 0.094)) + t * 1.4) * 0.3',
      '    + sin(dot(p, vec2(0.13, -0.06)) + t * 2.1) * 0.2;',
      '  float lage = smoothstep(' + (opt.kai + 4).toFixed(1) + ', ' + (opt.kai + 30).toFixed(1) + ', p.x) * smoothstep(' + opt.ufer.toFixed(1) + ', ' + (opt.ufer - 30).toFixed(1) + ', p.x)',
      '    * (1.0 - smoothstep(1700.0, 2000.0, abs(p.y)));',
      '  return h * wellenHub * lage;',
      '}'
    ].join('\n');
    sh.vertexShader = 'uniform float wellenHub;\nuniform mat4 spiegelMatrix;\nvarying vec4 vSpiegel;\n' + sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + welle)
      .replace('#include <beginnormal_vertex>', [
        'vec3 objectNormal = vec3( normal );',
        'vec2 wp0 = (modelMatrix * vec4(position, 1.0)).xy;',
        'float hx = wHoehe(wp0 + vec2(1.0, 0.0)) - wHoehe(wp0 - vec2(1.0, 0.0));',
        'float hy = wHoehe(wp0 + vec2(0.0, 1.0)) - wHoehe(wp0 - vec2(0.0, 1.0));',
        'objectNormal = normalize(vec3(-hx * 0.5, -hy * 0.5, 1.0));',
        '#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif'
      ].join('\n'))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += wHoehe((modelMatrix * vec4(position, 1.0)).xy);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSpiegel = spiegelMatrix * modelMatrix * vec4(transformed, 1.0);');
    var foam = [
      'float wRausch(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
      '  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5), b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5);',
      '  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5), d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5);',
      '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }'
    ].join('\n');
    sh.fragmentShader = 'uniform sampler2D spiegelBild;\nuniform float spiegelAn;\nuniform float regen;\nuniform float wellenHub;\n' +
      'uniform vec2 bojen[' + nb + '];\nvarying vec4 vSpiegel;\n' + foam + '\n' + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        // Regentropfen: Ringe, die auf der Fläche aufgehen (Gitter mit zufälligem Takt je Zelle)
        // nur in der Nähe (weiter weg flimmern die kleinen Zellen zu einem Kachelmuster), Ringe bleiben in ihrer Zelle
        'float regenNah = regen * (1.0 - smoothstep(30.0, 110.0, length(vViewPosition)));',
        'if (regenNah > 0.01) {',
        '  for (int r = 0; r < 2; r++) {',
        '    vec2 zp = vWelt / (2.2 + float(r) * 1.3) + float(r) * 7.1;',
        '    vec2 zi = floor(zp), zf = fract(zp) - 0.5;',
        '    float zz = fract(sin(dot(zi, vec2(12.9898, 78.233))) * 43758.5);',
        '    vec2 mitte = (vec2(fract(zz * 13.7), fract(zz * 71.3)) - 0.5) * 0.36;',
        '    float alter = fract(weltWerte.y * 0.9 + zz);',
        '    vec2 d = zf - mitte; float l = length(d);',
        '    float ring = sin((l - alter * 0.24) * 60.0) * smoothstep(0.06, 0.0, abs(l - alter * 0.24)) * (1.0 - alter) * regenNah;',
        '    ring *= clamp((1.0 / max(fwidth(zp.x), 1e-4) - 10.0) / 20.0, 0.0, 1.0);',   // Zelle unter ~30 Bildpunkten: Ringe ausblenden
        '    normal = normalize(normal + tbn * vec3(d / max(l, 0.001) * ring * 0.4, 0.0));',
        '  }',
        '}'
      ].join('\n'))
      .replace('#include <opaque_fragment>', [
        // Schaum an Kaimauer, Ufer, Pier und Tonnen; bei Sturm Schaumkronen
        'float schaum = 0.0;',
        'vec2 wp = vWelt;',
        'float rnd = wRausch(wp * 0.35 + vec2(weltWerte.y * 0.4, 0.0)) * 0.6 + wRausch(wp * 1.1 - weltWerte.y * 0.3) * 0.4;',
        'schaum += smoothstep(5.0, 0.0, wp.x - ' + opt.kai.toFixed(1) + ') * step(abs(wp.y), 6000.0);',
        'schaum += smoothstep(6.0, 0.0, ' + opt.ufer.toFixed(1) + ' - wp.x);',
        'vec2 pd = max(vec2(' + opt.pier[0].toFixed(1) + ', ' + opt.pier[1].toFixed(1) + ') - wp, wp - vec2(' + opt.pier[2].toFixed(1) + ', ' + opt.pier[3].toFixed(1) + '));',
        'schaum += smoothstep(3.5, 0.0, length(max(pd, 0.0)));',
        'for (int i = 0; i < ' + nb + '; i++) schaum += smoothstep(4.5, 1.2, length(wp - bojen[i])) * 0.9;',
        'schaum = clamp(schaum, 0.0, 1.0) * smoothstep(0.35, 0.75, rnd);',
        'schaum += smoothstep(0.78, 0.95, rnd) * smoothstep(0.6, 1.2, wellenHub) * 0.7;',
        // Spiegelung: Bild der gespiegelten Szene, von den Wellen verzerrt, stärker bei flachem Blick
        'if (spiegelAn > 0.5) {',
        '  vec2 suv = vSpiegel.xy / vSpiegel.w + (normal.xy - normalize(vNormal).xy) * 0.05;',
        // weich: fünf Proben, in der Ferne und senkrecht stärker verwischt (wie auf echtem, kabbeligem Wasser)
        '  float weich = 0.002 + 0.012 * clamp(length(vViewPosition) / 1800.0, 0.0, 1.0) * (0.6 + wellenHub);',
        '  vec2 sd = vec2(weich * 0.3, weich);',
        '  vec3 spiegel = (texture2D(spiegelBild, suv).rgb * 2.0 + texture2D(spiegelBild, suv + sd).rgb + texture2D(spiegelBild, suv - sd).rgb',
        '    + texture2D(spiegelBild, suv + sd * vec2(-1.0, 0.5)).rgb + texture2D(spiegelBild, suv + sd * vec2(1.0, -0.5)).rgb) / 6.0;',
        '  float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);',
        '  outgoingLight = mix(outgoingLight, spiegel * vec3(0.68, 0.74, 0.76), clamp(0.1 + fres * 1.1, 0.0, 0.72));',   // Emswasser färbt die Spiegelung
        '}',
        'outgoingLight = mix(outgoingLight, vec3(0.82, 0.86, 0.88) * (0.35 + 0.65 * weltWerte.w), clamp(schaum, 0.0, 1.0) * 0.8);',
        '#include <opaque_fragment>'
      ].join('\n'));
  }

  /* ---------- Rauch und Dampf als Teilchen im Raum ----------------------------- */
  var RAUCH_MAX = 600, rauch = null, rauchListe = [];
  function rauchBauen(szene) {
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(RAUCH_MAX * 3), 3));
    geo.setAttribute('daten', new T.BufferAttribute(new Float32Array(RAUCH_MAX * 3), 3));   // Größe, Deckkraft, Helligkeit
    geo.setDrawRange(0, 0);
    var mat = new T.ShaderMaterial({
      uniforms: { licht: { value: new T.Color(1, 1, 1) }, hoehePx: { value: 600 } },
      vertexShader: [
        '#include <common>', '#include <logdepthbuf_pars_vertex>',
        'attribute vec3 daten;', 'uniform float hoehePx;', 'varying vec2 vD;',
        'void main() {',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = daten.x * hoehePx * projectionMatrix[1][1] * 0.5 / -mv.z;',
        '  vD = daten.yz;',
        '  #include <logdepthbuf_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        '#include <common>', '#include <logdepthbuf_pars_fragment>',
        'uniform vec3 licht;', 'varying vec2 vD;',
        'void main() {',
        '  #include <logdepthbuf_fragment>',
        '  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p);',
        '  if (r > 1.0) discard;',
        '  float a = (1.0 - r) * (1.0 - r) * vD.x;',
        '  float oben = 0.75 + 0.25 * (-p.y);',   // oben etwas heller (Licht von oben)
        '  gl_FragColor = vec4(licht * vD.y * oben, a);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false
    });
    rauch = new T.Points(geo, mat);
    rauch.frustumCulled = false;
    rauch.renderOrder = 2;
    szene.add(rauch);
  }
  // x, y, z in Spielkoordinaten (y wie in werftplan.js), dunkel: Abgas statt Dampf
  function rauchAus(x, y, z, dunkel, gross) {
    if (rauchListe.length >= RAUCH_MAX) return;
    var g = gross || 1;
    rauchListe.push({ x: x + (Math.random() - 0.5) * 1.5 * g, y: -y + (Math.random() - 0.5) * 1.5 * g, z: z, vz: (5 + Math.random() * 4) * g,
      alter: 0, dauer: 5 + Math.random() * 3, r: (2.5 + Math.random() * 1.5) * g, hell: dunkel ? 0.22 + Math.random() * 0.08 : 0.85 + Math.random() * 0.1,
      deck: dunkel ? 0.75 : 0.5 });
  }
  // Gischt: weiße Spritzer, die hochfliegen und zurückfallen (Sturm an Kaimauer und Pier)
  function gischtAus(x, y, z) {
    if (rauchListe.length >= RAUCH_MAX) return;
    rauchListe.push({ x: x + (Math.random() - 0.5) * 6, y: -y + (Math.random() - 0.5) * 6, z: z, vz: 14 + Math.random() * 16,
      alter: 0, dauer: 1.2 + Math.random() * 0.6, r: 2 + Math.random() * 2, hell: 1, deck: 0.7, fall: true });
  }
  function rauchSchritt(szene, dt, wind, lichtFarbe, hoehePx) {
    if (!rauch) rauchBauen(szene);
    var pos = rauch.geometry.attributes.position, dat = rauch.geometry.attributes.daten, n = 0;
    rauchListe = rauchListe.filter(function (t) { t.alter += dt; return t.alter < t.dauer; });
    rauchListe.forEach(function (t) {
      var a = t.alter / t.dauer;
      t.z += t.vz * dt;
      if (t.fall) t.vz -= 30 * dt; else t.vz *= Math.exp(-dt * 0.5);
      t.x += wind.x * dt * (0.3 + a); t.y += wind.y * dt * (0.3 + a);
      pos.setXYZ(n, t.x, t.y, t.z);
      dat.setXYZ(n, t.r * (1 + a * (t.fall ? 1.5 : 3.5)), t.deck * Math.min(1, t.alter * (t.fall ? 12 : 3)) * (1 - a) * (1 - a), t.hell);
      n++;
    });
    pos.needsUpdate = dat.needsUpdate = true;
    rauch.geometry.setDrawRange(0, n);
    rauch.material.uniforms.licht.value.copy(lichtFarbe);
    rauch.material.uniforms.hoehePx.value = hoehePx;
  }

  /* ---------- Schweißfunken als Teilchen ---------------------------------------
     Fliegen hell und heiß los, fallen, springen vom Boden ab und glühen orange aus. */
  var FUNKEN_MAX = 500, funken = null, funkenListe = [];
  function funkenBauen(szene) {
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(FUNKEN_MAX * 3), 3));
    geo.setAttribute('glut', new T.BufferAttribute(new Float32Array(FUNKEN_MAX), 1));   // 1 = weißgelb, 0 = verglüht
    geo.setDrawRange(0, 0);
    var m = new T.ShaderMaterial({
      uniforms: { hoehePx: { value: 600 } },
      vertexShader: [
        '#include <common>', '#include <logdepthbuf_pars_vertex>',
        'attribute float glut;', 'uniform float hoehePx;', 'varying float vG;',
        'void main() {',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = max(1.6, 0.45 * hoehePx * projectionMatrix[1][1] * 0.5 / -mv.z);',
        '  vG = glut;',
        '  #include <logdepthbuf_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        '#include <common>', '#include <logdepthbuf_pars_fragment>',
        'varying float vG;',
        'void main() {',
        '  #include <logdepthbuf_fragment>',
        '  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p);',
        '  if (r > 1.0) discard;',
        '  vec3 farbe = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.95, 0.75), vG) * (1.0 + 3.0 * vG);',   // heiß: hell über 1, damit der Lichtschein greift
        '  gl_FragColor = vec4(farbe * (1.0 - r) * vG, 1.0);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    funken = new T.Points(geo, m);
    funken.frustumCulled = false;
    funken.renderOrder = 3;
    szene.add(funken);
  }
  // x, y, z in Spielkoordinaten; boden: Höhe, an der die Funken abprallen
  function funkenAus(x, y, z, anzahl, boden) {
    for (var i = 0; i < anzahl && funkenListe.length < FUNKEN_MAX; i++) {
      var w = Math.random() * Math.PI * 2, v = 6 + Math.random() * 22;
      funkenListe.push({ x: x, y: -y, z: z, vx: Math.cos(w) * v, vy: Math.sin(w) * v, vz: Math.random() * 18 - 2,
        alter: 0, dauer: 0.5 + Math.random() * 0.9, boden: boden == null ? z - 30 : boden });
    }
  }
  function funkenSchritt(szene, dt, hoehePx) {
    if (!funken) funkenBauen(szene);
    var pos = funken.geometry.attributes.position, gl = funken.geometry.attributes.glut, n = 0;
    funkenListe = funkenListe.filter(function (f) { f.alter += dt; return f.alter < f.dauer; });
    funkenListe.forEach(function (f) {
      f.vz -= 49 * dt;
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      if (f.z < f.boden) { f.z = f.boden; f.vz = -f.vz * 0.35; f.vx *= 0.5; f.vy *= 0.5; }   // abprallen
      pos.setXYZ(n, f.x, f.y, f.z);
      gl.setX(n, 1 - f.alter / f.dauer);
      n++;
    });
    pos.needsUpdate = gl.needsUpdate = true;
    funken.geometry.setDrawRange(0, n);
    funken.material.uniforms.hoehePx.value = hoehePx;
  }

  /* ---------- Lichtkegel und Strahlen -------------------------------------------
     Additiv und ohne Tiefe schreiben. Weich am Rand: je flacher man auf die Fläche schaut,
     desto schwächer (so wirkt ein offener Kegel wie ein Lichtvolumen). v: 1 an der Lampe, 0 am Boden. */
  // quer = 1: zusätzlich weich zu den Seiten (flache Strahlen aus zwei gekreuzten Flächen)
  function strahlMat(farbe, staerke, quer) {
    return new T.ShaderMaterial({
      uniforms: { farbe: { value: new T.Color(farbe) }, staerke: { value: staerke || 0 }, quer: { value: quer ? 1 : 0 } },
      vertexShader: [
        '#include <common>', '#include <logdepthbuf_pars_vertex>',
        'varying vec2 vUv;', 'varying vec3 vN;', 'varying vec3 vV;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  #ifdef USE_INSTANCING',
        '    mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
        '    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);',
        '  #else',
        '    vN = normalize(normalMatrix * normal);',
        '  #endif',
        '  vV = -mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '  #include <logdepthbuf_vertex>',
        '}'
      ].join('\n'),
      fragmentShader: [
        '#include <common>', '#include <logdepthbuf_pars_fragment>',
        'uniform vec3 farbe;', 'uniform float staerke;', 'uniform float quer;', 'varying vec2 vUv;', 'varying vec3 vN;', 'varying vec3 vV;',
        'void main() {',
        '  #include <logdepthbuf_fragment>',
        '  float lN = length(vN), lV = length(vV);',
        '  float rand = lN > 1e-5 && lV > 1e-5 ? pow(abs(dot(vN / lN, vV / lV)), 1.6) : 0.0;',
        '  float laenge = pow(clamp(vUv.y, 0.0, 1.0), 1.4) * 0.85 + 0.15 * smoothstep(0.0, 0.08, vUv.y);',
        '  float seite = mix(1.0, pow(abs(sin(vUv.x * 3.14159)), 2.0), quer);',
        '  vec3 c = farbe * staerke * rand * laenge * seite;',
        '  gl_FragColor = vec4(any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : c, 1.0);',   // ungültige Werte würden im Lichtschein zu hellen Ringen
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false
    });
  }

  /* ---------- Kielwasser ------------------------------------------------------
     Bild: u = 1 am Heck, 0 weit hinten; v quer. Zwei helle Wellenarme an den Rändern (Kelvin-Wellen),
     in der Mitte aufgewühltes Schraubenwasser, alles in Schaumflocken zerrissen und nach hinten auslaufend.
     Auf einen Keil legen: Spitze (u = 1) am Heck, v quer. */
  function zufall(n) { var x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }
  var kielM = null;
  function kielMat() {
    if (kielM) return kielM;
    var W = 128, H = 64, c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d'), b = g.createImageData(W, H);
    function rausch(x, y, f) {
      var i = Math.floor(x * f), j = Math.floor(y * f), fx = x * f - i, fy = y * f - j;
      function w(a, bb) { return zufall(a * 13.7 + bb * 91.3 + f * 7); }
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      return (w(i, j) * (1 - fx) + w(i + 1, j) * fx) * (1 - fy) + (w(i, j + 1) * (1 - fx) + w(i + 1, j + 1) * fx) * fy;
    }
    for (var py = 0; py < H; py++) {
      for (var px = 0; px < W; px++) {
        var u = px / (W - 1), v = py / (H - 1), rand = Math.min(Math.abs(v - u / 2), Math.abs(1 - u / 2 - v));
        var arm = Math.exp(-rand * rand * 900) * 0.8, mitte = Math.exp(-Math.pow((v - 0.5) / (0.06 + (1 - u) * 0.12), 2)) * Math.pow(u, 1.5);
        var flocken = rausch(u, v, 9) * 0.55 + rausch(u, v, 23) * 0.45;
        var a = Math.min(1, (arm + mitte) * (0.35 + flocken)) * Math.pow(u, 0.8) * 0.75, i = (py * W + px) * 4;
        b.data[i] = b.data[i + 1] = b.data[i + 2] = 255; b.data[i + 3] = a * 255;
      }
    }
    g.putImageData(b, 0, 0);
    var t = new T.CanvasTexture(c);
    return (kielM = new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  }

  WT.Effekte3D = {
    welt: welt, spiegeln: spiegeln, wasserShader: wasserShader, wasserU: wasserU,
    rauchAus: rauchAus, gischtAus: gischtAus, rauchSchritt: rauchSchritt, funkenAus: funkenAus, funkenSchritt: funkenSchritt, strahlMat: strahlMat, kielMat: kielMat,
    spiegelAn: function () { return sp.an; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
