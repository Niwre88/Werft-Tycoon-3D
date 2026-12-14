/* ==========================================================================
   Werft-Tycoon – Nachbearbeitung des 3D-Bilds (gehört zu render-3d.js).
   Statt direkt auf den Bildschirm wird die Szene erst in ein Zwischenbild
   gezeichnet. Daraus entsteht in zwei Schritten das fertige Bild:
   1. Umgebungsverdeckung (Ambient Occlusion, „AO“): Aus der Tiefe jedes
      Bildpunkts wird geschätzt, wie stark er von Wänden und Gegenständen in
      der Nähe verdeckt ist. Ecken, Fugen und Boden an Gebäuden werden
      dunkler. Läuft in halber Auflösung, damit es schnell bleibt.
   2. Leuchten (Bloom): Sehr helle Stellen (Sonne auf dem Wasser, Lampen in der
      Nacht) werden in Viertel- und Achtelauflösung herausgesucht, weich-
      gezeichnet und als sanfter Lichtschein wieder dazugegeben.
   3. Zusammensetzen: Farbe × weichgezeichnete Verdeckung + Leuchten, dann
      Farbumwandlung (Tone Mapping), ein wenig mehr Kontrast und Farbe und
      ein leichter dunkler Rand.
   Die Kamera nutzt einen logarithmischen Tiefenpuffer (gegen Flimmern bei
   übereinanderliegenden Flächen), darum rechnet tiefe() die Tiefe zurück.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T) return;

  var bild = null, aoBild = null, aoMat, zusammenMat, quad, quadSzene, quadKamera, groesse = new T.Vector2();
  var glanz = [], hellMat, weichMat;   // glanz: [Viertel A, Viertel B, Achtel A, Achtel B]

  // Gemeinsamer Teil beider Schritte: Tiefe zurückrechnen und Bildpunkt → Kamera-Raum
  var TIEFE = [
    'uniform sampler2D tiefenBild;',
    'uniform float logFern;',          // log2(far + 1)
    'uniform vec2 proj;',              // projectionMatrix[0][0], [1][1]
    'float abstand(vec2 uv) {',        // Entfernung vor der Kamera (positiv)
    '  float d = textureLod(tiefenBild, uv, 0.0).x;',
    '  return d >= 1.0 ? 1e6 : exp2(d * logFern) - 1.0;',
    '}',
    'vec3 ort(vec2 uv) {',
    '  float w = abstand(uv);',
    '  return vec3((uv * 2.0 - 1.0) / proj * w, -w);',
    '}'
  ].join('\n');

  var ECKE = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function aufbauen() {
    aoMat = new T.ShaderMaterial({
      uniforms: {
        tiefenBild: { value: null }, logFern: { value: 1 }, proj: { value: new T.Vector2() },
        aufloesung: { value: new T.Vector2() }, radius: { value: 10 }, staerke: { value: 1 }
      },
      vertexShader: ECKE,
      fragmentShader: [
        'varying vec2 vUv;', 'uniform vec2 aufloesung;', 'uniform float radius;', 'uniform float staerke;', TIEFE,
        'void main() {',
        '  vec3 p = ort(vUv);',
        '  if (-p.z > 9e5) { gl_FragColor = vec4(1.0); return; }',
        // Fläche aus den Nachbarn schätzen; je Richtung den näheren Nachbarn nehmen (sauberere Kanten)
        '  vec2 px = 1.0 / aufloesung;',
        '  vec3 r = ort(vUv + vec2(px.x, 0.0)) - p, l = p - ort(vUv - vec2(px.x, 0.0));',
        '  vec3 o = ort(vUv + vec2(0.0, px.y)) - p, u = p - ort(vUv - vec2(0.0, px.y));',
        '  vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(o.z) < abs(u.z) ? o : u;',
        '  vec3 n = normalize(cross(dx, dy));',
        // Radius in Bildpunkten aus dem Radius in der Welt
        '  float rpx = radius * proj.y * 0.5 * aufloesung.y / -p.z;',
        '  if (rpx < 1.0) { gl_FragColor = vec4(1.0); return; }',
        '  rpx = min(rpx, 60.0);',
        '  float dreh = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;',
        '  float summe = 0.0, r2 = radius * radius;',
        '  for (int i = 0; i < 12; i++) {',
        '    float a = (float(i) + 0.5) / 12.0;',
        '    float w = a * 6.2831 * 3.0 + dreh;',
        '    vec2 versatz = vec2(cos(w), sin(w)) * rpx * a * px;',
        '    vec3 v = ort(vUv + versatz) - p;',
        '    float vv = dot(v, v);',
        '    float nah = max(1.0 - vv / r2, 0.0);',
        '    summe += max(dot(v, n) * inversesqrt(vv + 0.01) - 0.08, 0.0) * nah;',
        '  }',
        '  gl_FragColor = vec4(vec3(clamp(1.0 - summe / 12.0 * staerke * 2.2, 0.0, 1.0)), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    zusammenMat = new T.ShaderMaterial({
      uniforms: {
        farbBild: { value: null }, aoBild: { value: null }, tiefenBild: { value: null }, logFern: { value: 1 },
        proj: { value: new T.Vector2() }, aoPixel: { value: new T.Vector2() }, nebel: { value: new T.Vector2(1e4, 2e4) },
        mitAo: { value: 1 }, glanzNah: { value: null }, glanzFern: { value: null }, glanzStaerke: { value: 0 }, rand: { value: 0.18 }
      },
      vertexShader: ECKE,
      fragmentShader: [
        'varying vec2 vUv;', 'uniform sampler2D farbBild;', 'uniform sampler2D aoBild;', 'uniform vec2 aoPixel;',
        'uniform vec2 nebel;', 'uniform float mitAo;', 'uniform sampler2D glanzNah;', 'uniform sampler2D glanzFern;',
        'uniform float glanzStaerke;', 'uniform float rand;', TIEFE,
        'void main() {',
        '  vec4 c = texture2D(farbBild, vUv);',
        '  if (mitAo > 0.5) {',
        '    float w0 = abstand(vUv), summe = 0.0, gew = 0.0;',
        // weichzeichnen, aber nur über Bildpunkte mit ähnlicher Tiefe (Kanten bleiben scharf)
        '    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {',
        '      vec2 q = vUv + vec2(float(x), float(y)) * aoPixel * 1.5;',
        '      float g = 1.0 / (0.02 + abs(abstand(q) - w0) / w0 * 30.0);',
        '      summe += textureLod(aoBild, q, 0.0).r * g; gew += g;',
        '    }',
        '    float ao = summe / gew;',
        '    ao = mix(ao, 1.0, smoothstep(nebel.x, nebel.y, w0));',   // im Nebel und in der Ferne weniger
        '    c.rgb *= ao;',
        '  }',
        '  c.rgb += (texture2D(glanzNah, vUv).rgb * 0.6 + texture2D(glanzFern, vUv).rgb * 0.8) * glanzStaerke;',
        '  vec2 mitte = vUv - 0.5;',
        '  c.rgb *= 1.0 - rand * smoothstep(0.25, 0.75, dot(mitte, mitte) * 2.0);',     // Rand etwas dunkler, lenkt den Blick zur Mitte
        '  gl_FragColor = c;',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '  float hell = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));',
        '  gl_FragColor.rgb = mix(vec3(hell), gl_FragColor.rgb, 1.04);',                         // etwas kräftigere Farben
        '  gl_FragColor.rgb = clamp((gl_FragColor.rgb - 0.5) * 1.05 + 0.5, 0.0, 1.0);',          // etwas mehr Kontrast
        '  gl_FragColor.rgb *= vec3(1.03, 1.0, 0.94);',                                           // etwas wärmer
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false, toneMapped: true
    });
    // Helle Stellen heraussuchen (4 Proben gemittelt, weicher Übergang ab der Schwelle)
    hellMat = new T.ShaderMaterial({
      uniforms: { quelle: { value: null }, pixel: { value: new T.Vector2() }, schwelle: { value: 1 } },
      vertexShader: ECKE,
      fragmentShader: [
        'varying vec2 vUv;', 'uniform sampler2D quelle;', 'uniform vec2 pixel;', 'uniform float schwelle;',
        'void main() {',
        '  vec3 c = (texture2D(quelle, vUv + pixel * vec2(-1.0, -1.0)).rgb + texture2D(quelle, vUv + pixel * vec2(1.0, -1.0)).rgb +',
        '            texture2D(quelle, vUv + pixel * vec2(-1.0, 1.0)).rgb + texture2D(quelle, vUv + pixel * vec2(1.0, 1.0)).rgb) * 0.25;',
        '  c = min(c, vec3(40.0));',                                   // einzelne Glanzpunkte nicht ausbrennen lassen
        '  float h = max(max(c.r, c.g), c.b);',
        '  float knie = clamp(h - schwelle + 0.5, 0.0, 1.0);',
        '  float w = max(h - schwelle, knie * knie * 0.5) / max(h, 1e-4);',
        '  gl_FragColor = vec4(c * w, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    // Weichzeichnen in eine Richtung (9 Proben, Gauß)
    weichMat = new T.ShaderMaterial({
      uniforms: { quelle: { value: null }, schritt: { value: new T.Vector2() } },
      vertexShader: ECKE,
      fragmentShader: [
        'varying vec2 vUv;', 'uniform sampler2D quelle;', 'uniform vec2 schritt;',
        'void main() {',
        '  vec3 c = texture2D(quelle, vUv).rgb * 0.2270;',
        '  c += (texture2D(quelle, vUv + schritt * 1.3846).rgb + texture2D(quelle, vUv - schritt * 1.3846).rgb) * 0.3162;',
        '  c += (texture2D(quelle, vUv + schritt * 3.2308).rgb + texture2D(quelle, vUv - schritt * 3.2308).rgb) * 0.0703;',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), aoMat);
    quad.frustumCulled = false;
    quadSzene = new T.Scene();
    quadSzene.add(quad);
    quadKamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  function zielBauen(renderer, w, h) {
    if (bild) { bild.dispose(); bild.depthTexture.dispose(); aoBild.dispose(); glanz.forEach(function (g) { g.dispose(); }); }
    var ext = renderer.extensions, hdr = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
    var art = { type: hdr ? T.HalfFloatType : T.UnsignedByteType, depthBuffer: false };
    glanz = [4, 4, 8, 8].map(function (teiler) { return new T.WebGLRenderTarget(Math.ceil(w / teiler), Math.ceil(h / teiler), art); });
    bild = new T.WebGLRenderTarget(w, h, { type: hdr ? T.HalfFloatType : T.UnsignedByteType, samples: 4 });
    bild.depthTexture = new T.DepthTexture(w, h, T.FloatType);
    aoBild = new T.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { depthBuffer: false });
    aoWeiss = false;
  }

  // Zeichnet die Szene mit Nachbearbeitung. opt: { ao: true/false, radius, nebelNah, nebelFern }
  var aoWeiss = false;
  function zeichnen(renderer, szene, kamera, opt) {
    if (!aoMat) aufbauen();
    renderer.getDrawingBufferSize(groesse);
    if (!bild || bild.width !== groesse.x || bild.height !== groesse.y) zielBauen(renderer, groesse.x, groesse.y);
    var logFern = Math.log2(kamera.far + 1), pe = kamera.projectionMatrix.elements;
    renderer.setRenderTarget(bild);
    renderer.render(szene, kamera);
    [aoMat, zusammenMat].forEach(function (m) {
      m.uniforms.tiefenBild.value = bild.depthTexture;
      m.uniforms.logFern.value = logFern;
      m.uniforms.proj.value.set(pe[0], pe[5]);
    });
    if (opt.ao) {
      aoMat.uniforms.aufloesung.value.set(aoBild.width, aoBild.height);
      aoMat.uniforms.radius.value = opt.radius;
      aoMat.uniforms.staerke.value = opt.staerke == null ? 1 : opt.staerke;
      quad.material = aoMat;
      renderer.setRenderTarget(aoBild);
      renderer.render(quadSzene, quadKamera);
    } else if (!aoWeiss) {   // ohne Umgebungsverdeckung: Bild einmal weiß füllen (= nichts verdeckt)
      var alt = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(aoBild);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear(true, false, false);
      renderer.setClearColor(alt, alpha);
    }
    aoWeiss = !opt.ao;
    var z = zusammenMat.uniforms;
    if (opt.glanz) leuchten(renderer, opt.schwelle || 1.2);
    z.glanzNah.value = glanz[0].texture;
    z.glanzFern.value = glanz[2].texture;
    z.glanzStaerke.value = opt.glanz || 0;
    z.rand.value = opt.rand == null ? 0.18 : opt.rand;
    z.farbBild.value = bild.texture;
    z.aoBild.value = aoBild.texture;
    z.aoPixel.value.set(1 / aoBild.width, 1 / aoBild.height);
    z.nebel.value.set(opt.nebelNah, opt.nebelFern);
    z.mitAo.value = opt.ao ? 1 : 0;
    quad.material = zusammenMat;
    renderer.setRenderTarget(null);
    renderer.render(quadSzene, quadKamera);
  }

  function durchgang(renderer, material, ziel) {
    quad.material = material;
    renderer.setRenderTarget(ziel);
    renderer.render(quadSzene, quadKamera);
  }
  // Leuchten: hell heraussuchen (Viertel), weichzeichnen; daraus Achtel, nochmals weichzeichnen (breiterer Schein)
  function leuchten(renderer, schwelle) {
    var h = hellMat.uniforms, w = weichMat.uniforms;
    h.quelle.value = bild.texture; h.pixel.value.set(1 / bild.width, 1 / bild.height); h.schwelle.value = schwelle;
    durchgang(renderer, hellMat, glanz[0]);
    for (var stufe = 0; stufe < 2; stufe++) {
      var a = glanz[stufe * 2], b = glanz[stufe * 2 + 1];
      if (stufe === 1) {   // Viertel → Achtel verkleinern (über die Weichzeichnung mit Schritt 0)
        w.quelle.value = glanz[0].texture; w.schritt.value.set(0, 0);
        durchgang(renderer, weichMat, a);
      }
      w.quelle.value = a.texture; w.schritt.value.set(1 / a.width, 0);
      durchgang(renderer, weichMat, b);
      w.quelle.value = b.texture; w.schritt.value.set(0, 1 / a.height);
      durchgang(renderer, weichMat, a);
    }
  }

  WT.Nach3D = { zeichnen: zeichnen };
})(typeof window !== 'undefined' ? window : globalThis);
