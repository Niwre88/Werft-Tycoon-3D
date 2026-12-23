/* Fehnwerft 3D – fertige Körper aus Blender (Fahrzeuge, kleine Boote).
   Die Daten stehen in js/modelle.js (erzeugt mit tools/blender-modelle.py). Hier werden sie ausgepackt:
   ein Körper je Modell mit einem gemeinsamen Material, also ein Zeichenauftrag je Fahrzeug.
   Farbe und Umgebungsschatten stecken in den Eckpunkten (color), Rauheit, Metall und Art in aStoff.
   Art: 0 fest, 1 Lack (nimmt die Wagenfarbe an), 2 Scheinwerfer, 3 Rücklicht (leuchten nachts beim Fahren). */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var T = root.THREE;
  if (!T || !WT.MODELLE) return;

  var LACK = 1, licht = { value: 0 }, roh = {}, koerper = {};

  function stoff(faehrt) {
    var m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uLicht = faehrt ? licht : { value: 0 };
      // Farbe je Auto (InstancedMesh) nur auf den Lack, nicht auf Scheiben und Reifen
      sh.vertexShader = 'attribute vec3 aStoff;\nvarying vec3 vStoff;\n' + sh.vertexShader.replace('#include <color_vertex>', [
        'vStoff = aStoff;',
        'vColor = vec4(1.0);',
        'vColor.rgb *= color;',
        '#ifdef USE_INSTANCING_COLOR',
        '  if (abs(aStoff.z - 1.0) < 0.5) vColor.rgb *= instanceColor.rgb;',
        '#endif'].join('\n'));
      sh.fragmentShader = 'uniform float uLicht;\nvarying vec3 vStoff;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vStoff.x;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vStoff.y;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vStoff.z > 1.5) totalEmissiveRadiance += (vStoff.z > 2.5 ? vec3(1.6, 0.05, 0.03) : vec3(3.0, 2.6, 1.9)) * uLicht;');
    };
    m.customProgramCacheKey = function () { return 'fertigmodell'; };
    return m;
  }
  var STEHT = stoff(false), FAEHRT = stoff(true);

  function auspacken(name) {
    if (roh[name]) return roh[name];
    var q = WT.MODELLE.modelle[name], text = root.atob(q.d), bytes = new Uint8Array(text.length), i;
    for (i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
    var n = q.n, b = bytes.buffer, ort = 0;
    function stueck(Art, anzahl) { var a = new Art(b.slice(ort, ort += anzahl * Art.BYTES_PER_ELEMENT)); return a; }
    var p = stueck(Int16Array, n * 3), idx = stueck(Uint16Array, q.i), nor = stueck(Int8Array, n * 3), schatten = stueck(Uint8Array, n), nr = stueck(Uint8Array, n);
    // Float statt kleiner Ganzzahlen: zusammenfassen() in render-3d.js rechnet direkt mit den Feldern
    var g = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), stoff: new Float32Array(n * 3), farbe: new Float32Array(n * 3), idx: idx, lack: [] };
    var farben = WT.MODELLE.stoffe.map(function (s) { return new T.Color(s[1]); });
    for (i = 0; i < n * 3; i++) { g.pos[i] = p[i] / 32767 * q.g; g.nor[i] = nor[i] / 127; }
    for (i = 0; i < n; i++) {
      var s = WT.MODELLE.stoffe[nr[i]], f = farben[nr[i]], a = schatten[i] / 255;
      g.stoff.set([s[2], s[3], s[4]], i * 3);
      g.farbe.set([f.r * a, f.g * a, f.b * a], i * 3);
      if (s[4] === LACK) g.lack.push(i);
    }
    return (roh[name] = g);
  }
  // Körper eines Modells in einer Wagenfarbe (ohne Farbe bleibt der Lack weiß und nimmt die Farbe je Auto an)
  function form(name, farbe) {
    var key = name + '|' + (farbe || '');
    if (koerper[key]) return koerper[key];
    var q = auspacken(name), f = q.farbe;
    if (farbe) {
      var c = new T.Color(farbe);
      f = f.slice();
      q.lack.forEach(function (i) { f[i * 3] *= c.r; f[i * 3 + 1] *= c.g; f[i * 3 + 2] *= c.b; });
    }
    var g = new T.BufferGeometry();
    g.setIndex(new T.BufferAttribute(q.idx, 1));
    g.setAttribute('position', new T.BufferAttribute(q.pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(q.nor, 3));
    g.setAttribute('color', new T.BufferAttribute(f, 3));
    g.setAttribute('aStoff', new T.BufferAttribute(q.stoff, 3));
    g.userData.geteilt = true;   // wird nie freigegeben
    return (koerper[key] = g);
  }
  // Ein Modell als fertiges Objekt. faehrt: Lampen leuchten nachts
  function teil(name, farbe, faehrt) {
    var m = new T.Mesh(form(name, farbe), faehrt ? FAEHRT : STEHT);
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  // Viele gleiche Modelle auf einmal (geparkte Autos), Lage und Farbe je Stück setzt der Aufrufer
  function viele(name, anzahl) {
    var m = new T.InstancedMesh(form(name), STEHT, anzahl);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  WT.Modelle3D = { teil: teil, viele: viele, licht: function (staerke) { licht.value = staerke; } };
})(typeof window !== 'undefined' ? window : globalThis);
