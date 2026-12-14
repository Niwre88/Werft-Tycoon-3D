/* ==========================================================================
   Werft-Tycoon – Finanzen-Ansicht (WT.Finanzen): Vermögensverlauf als Linie,
   Gewinn je abgeliefertem Schiff, Wochen- und Quartalsbilanz.
   Liest nur den Spielstand (s.verlauf, s.chronik, s.bilanz) und ändert nichts.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var D = WT.DATA, L = WT.Logic;

  // Plus/Minus im Diagramm. Mit dem Palettenprüfer getestet: farbenblind unterscheidbar, Kontrast auf dem dunklen Grund
  var FARBE = { plus: '#4fa3ea', minus: '#d9774a' };
  var BEREICHE = [['jahr', '1 Jahr', 52], ['fuenf', '5 Jahre', 260], ['alles', 'Alles', Infinity]];
  var HOEHE = 180, RAND = { l: 58, r: 10, o: 10, u: 22 };
  var bereich = 'fuenf';
  var maus = null;   // letzte Zeigerposition (0..1) über dem Diagramm: der Hinweis übersteht so das Neuzeichnen jede Woche
  var letzte = null; // Punkte und Maßstab des zuletzt gezeichneten Diagramms (für den Hinweis)

  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function kw(w) { var k = L.kalender(w); return 'KW ' + k.kw + '/' + k.jahr; }
  function vorzeichen(x) { return (x > 0 ? '+' : x < 0 ? '−' : '') + L.euro(Math.abs(x)); }
  function klasse(x) { return x < 0 ? 'minus' : x > 0 ? 'plus' : ''; }

  // Kurze Achsenbeschriftung: 12 Mio. / 500 Tsd. / 0
  function kurz(x) {
    var a = Math.abs(x), z = x < 0 ? '−' : '';
    if (a >= 1e6) return z + String(Math.round(a / 1e5) / 10).replace('.', ',') + ' Mio.';
    if (a >= 1e3) return z + Math.round(a / 1e3) + ' Tsd.';
    return '0';
  }
  // Runde Schrittweite für etwa drei Gitterlinien (1, 2 oder 5 mal Zehnerpotenz)
  function schritt(spanne) {
    var roh = spanne / 3, p = Math.pow(10, Math.floor(Math.log(roh) / Math.LN10)), f = roh / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  // Punkte im gewählten Zeitraum, dazu die laufende Woche
  function punkte(s) {
    var n = BEREICHE.filter(function (b) { return b[0] === bereich; })[0][2];
    var v = (s.verlauf || []).map(function (e) { return { w: e.w, g: e.g, k: e.k }; });
    if (!v.length || v[v.length - 1].w < s.woche) v.push({ w: s.woche, g: Math.round(s.geld), k: Math.round(s.kredit) });
    return v.slice(-n);
  }

  function diagramm(s, breite) {
    var p = punkte(s);
    if (p.length < 3) return '<p class="leer">Der Verlauf beginnt ab jetzt. Nach ein paar Wochen steht hier eine Kurve.</p>';
    var werte = p.map(function (x) { return x.g - x.k; });
    var lo = Math.min(0, Math.min.apply(null, werte)), hi = Math.max(0, Math.max.apply(null, werte));
    var st = schritt(hi - lo || 1e6);
    lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st || st;
    var b = breite - RAND.l - RAND.r, h = HOEHE - RAND.o - RAND.u;
    function x(i) { return RAND.l + (p.length > 1 ? i / (p.length - 1) : 0) * b; }
    function y(v) { return RAND.o + (hi - v) / (hi - lo) * h; }
    letzte = { p: p, werte: werte, x: x, y: y, breite: breite };

    var gitter = '';
    for (var g = lo; g <= hi + st / 2; g += st) {
      gitter += '<line x1="' + RAND.l + '" x2="' + (RAND.l + b) + '" y1="' + y(g) + '" y2="' + y(g) + '" class="' + (Math.abs(g) < st / 2 ? 'null' : 'gitter') + '"/>' +
        '<text x="' + (RAND.l - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + kurz(g) + '</text>';
    }
    var jahre = '', letztesX = -99;
    p.forEach(function (e, i) {   // Jahreswechsel als Marke unten, nicht zu dicht
      if (L.kalender(e.w).kw !== 1 || x(i) - letztesX < 34) return;
      letztesX = x(i);
      jahre += '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + (RAND.o + h) + '" y2="' + (RAND.o + h + 4) + '" class="gitter"/>' +
        '<text x="' + x(i) + '" y="' + (HOEHE - 6) + '" text-anchor="middle">' + L.kalender(e.w).jahr + '</text>';
    });
    var linie = werte.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join('');
    var flaeche = linie + 'L' + x(p.length - 1).toFixed(1) + ' ' + y(0) + 'L' + RAND.l + ' ' + y(0) + 'Z';
    // Über null blau, darunter rostrot: zwei Kopien, je an der Nulllinie abgeschnitten
    var oben = 'M0 0H' + breite + 'V' + y(0) + 'H0Z', unten = 'M0 ' + y(0) + 'H' + breite + 'V' + HOEHE + 'H0Z';
    return '<svg class="fin-svg" width="' + breite + '" height="' + HOEHE + '" role="img" aria-label="Vermögen (Konto minus Kredit) im Verlauf">' +
      '<defs><clipPath id="fin-oben"><path d="' + oben + '"/></clipPath><clipPath id="fin-unten"><path d="' + unten + '"/></clipPath></defs>' +
      gitter + jahre +
      '<g clip-path="url(#fin-oben)"><path d="' + flaeche + '" fill="' + FARBE.plus + '" opacity="0.14"/><path d="' + linie + '" stroke="' + FARBE.plus + '" class="linie"/></g>' +
      '<g clip-path="url(#fin-unten)"><path d="' + flaeche + '" fill="' + FARBE.minus + '" opacity="0.16"/><path d="' + linie + '" stroke="' + FARBE.minus + '" class="linie"/></g>' +
      '<g class="zeiger" style="display:none"><line y1="' + RAND.o + '" y2="' + (RAND.o + h) + '"/><circle r="5"/></g>' +
      '<rect class="fang" x="' + RAND.l + '" y="0" width="' + b + '" height="' + HOEHE + '"/></svg>' +
      '<div class="fin-tipp" hidden></div>';
  }

  // Gewinn je Schiff: waagerechte Balken um die Nulllinie, Wert steht daneben
  function schiffe(s) {
    var alleSchiffe = (s.chronik || []).filter(function (c) { return typeof c.gewinn === 'number'; }), ch = alleSchiffe.slice(-10).reverse();
    if (!ch.length) return '<p class="leer">Noch kein Schiff abgeliefert. Dann steht hier, was jedes Schiff eingebracht hat.</p>';
    var lo = Math.min(0, Math.min.apply(null, ch.map(function (c) { return c.gewinn; })));
    var hi = Math.max(0, Math.max.apply(null, ch.map(function (c) { return c.gewinn; })));
    var spanne = hi - lo || 1, null0 = -lo / spanne * 100;
    var alle = alleSchiffe.reduce(function (a, c) { return a + c.gewinn; }, 0) / alleSchiffe.length;
    return '<div class="fin-schiffe">' + ch.map(function (c) {
      var breite = Math.abs(c.gewinn) / spanne * 100, links = c.gewinn >= 0 ? null0 : null0 - breite;
      return '<span class="name" title="' + esc(D.schiffe[c.typ].name + ' für ' + c.kunde + ', abgeliefert ' + kw(c.woche)) + '">' + esc(D.schiffe[c.typ].name) + ' „' + esc(c.name) + '“</span>' +
        '<span class="bahn"><i class="' + (c.gewinn >= 0 ? 'plus' : 'minus') + '" style="left:' + links.toFixed(1) + '%;width:' + Math.max(breite, 0.8).toFixed(1) + '%"></i>' +
        (lo < 0 ? '<b class="achse" style="left:' + null0.toFixed(1) + '%"></b>' : '') + '</span>' +
        '<span class="betrag ' + klasse(c.gewinn) + '">' + vorzeichen(c.gewinn) + '</span>';
    }).join('') + '</div><p class="klein">Im Schnitt ' + vorzeichen(Math.round(alle)) + ' je Schiff über alle ' + alleSchiffe.length + ' Ablieferungen. ' +
      'Gewinn = Endpreis minus Strafe minus Lohn, Material und Sonstiges für das Schiff.</p>';
  }

  // Bilanz: letzte Woche und letzte 13 Wochen (ein Quartal)
  function bilanz(s) {
    var b = s.bilanz, v = (s.verlauf || []).slice(-12);
    var quartal = v.concat([{ e: b.einnahmen, l: b.lohn, m: b.material, f: b.fix, z: b.zinsen, so: b.sonstiges }]);
    var zeilen = [['Einnahmen', 'e'], ['Löhne', 'l'], ['Material', 'm'], ['Fixkosten, Unterhalt, Essen', 'f'], ['Zinsen', 'z'], ['Sonstiges', 'so']];
    var woche = { e: b.einnahmen, l: b.lohn, m: b.material, f: b.fix, z: b.zinsen, so: b.sonstiges };
    function summe(feld) { return quartal.reduce(function (a, x) { return a + (x[feld] || 0); }, 0); }
    function ergebnis(x) { return zeilen.reduce(function (a, z) { return a + (x(z[1]) || 0); }, 0); }
    var html = zeilen.map(function (z) {
      return '<span>' + z[0] + '</span><b class="' + klasse(woche[z[1]]) + '">' + vorzeichen(Math.round(woche[z[1]])) + '</b><b class="' + klasse(summe(z[1])) + '">' + vorzeichen(Math.round(summe(z[1]))) + '</b>';
    }).join('');
    var ew = ergebnis(function (f) { return woche[f]; }), eq = ergebnis(summe);
    return '<div class="fin-bilanz"><span></span><small>letzte Woche</small><small>letzte ' + quartal.length + ' Wochen</small>' + html +
      '<span class="summe">Ergebnis</span><b class="summe ' + klasse(ew) + '">' + vorzeichen(Math.round(ew)) + '</b><b class="summe ' + klasse(eq) + '">' + vorzeichen(Math.round(eq)) + '</b></div>';
  }

  // Statistik über das ganze Spiel: Kennzahlen, Gewinn je Schiffstyp, Qualität je Gewerk (aus s.chronik und s.stats)
  function reihe(name, anteil, wert, cls, titel) {
    return '<div class="reihe"' + (titel ? ' title="' + esc(titel) + '"' : '') + '><span>' + name + '</span><span class="bahn"><i class="' + (cls || '') + '" style="width:' +
      Math.max(1, Math.min(100, anteil * 100)).toFixed(1) + '%"></i></span><b class="' + (cls || '') + '">' + wert + '</b></div>';
  }
  function statistik(s) {
    var ch = s.chronik || [], st = s.stats;
    if (!ch.length) return '<p class="leer">Nach der ersten Ablieferung steht hier, wie die Werft arbeitet.</p>';
    var puenktlich = ch.filter(function (c) { return !c.verspaetung; }).length;
    var html = reihe('Pünktlich', puenktlich / ch.length, Math.round(puenktlich / ch.length * 100) + ' %', '', puenktlich + ' von ' + ch.length + ' Schiffen') +
      reihe('Qualität im Schnitt', ch.reduce(function (a, c) { return a + c.qualitaet; }, 0) / ch.length / 100,
        Math.round(ch.reduce(function (a, c) { return a + c.qualitaet; }, 0) / ch.length));
    var typen = {};
    ch.forEach(function (c) { var x = typen[c.typ] = typen[c.typ] || { n: 0, g: 0 }; x.n += 1; x.g += c.gewinn || 0; });
    var max = Math.max.apply(null, Object.keys(typen).map(function (t) { return Math.abs(typen[t].g / typen[t].n); })) || 1;
    html += '<h4>Gewinn je Schiff, nach Typ</h4>' + Object.keys(typen).map(function (t) {
      var x = typen[t], g = x.g / x.n;
      return reihe(esc(D.schiffe[t].name), Math.abs(g) / max, vorzeichen(Math.round(g / 1000) * 1000), g < 0 ? 'minus' : '', x.n + ' abgeliefert, zusammen ' + L.euro(x.g));
    }).join('');
    var mitQ = ch.filter(function (c) { return c.q; });
    if (mitQ.length) html += '<h4>Qualität je Gewerk</h4>' + L.GEWERKE.map(function (g) {
      var werte = mitQ.map(function (c) { return c.q[g]; }).filter(function (q) { return q != null; });
      if (!werte.length) return '';
      var q = werte.reduce(function (a, b) { return a + b; }, 0) / werte.length;
      return reihe(D.gewerke[g].name, q / 100, Math.round(q));
    }).join('');
    var extra = [];
    if (st.reparaturen) extra.push(st.reparaturen + ' Reparaturen, zusammen ' + vorzeichen(Math.round(st.reparaturGewinn || 0)));
    if (st.ausschreibungGewonnen || st.ausschreibungVerloren) extra.push('Ausschreibungen ' + (st.ausschreibungGewonnen || 0) + ' gewonnen, ' + (st.ausschreibungVerloren || 0) + ' verloren');
    return '<div class="statistik">' + html + '</div>' + (extra.length ? '<p class="klein">' + extra.join(' · ') + '.</p>' : '');
  }

  function html(s, breite) {
    var p = punkte(s), jetzt = s.geld - s.kredit, vorher = p.length ? p[0].g - p[0].k : jetzt;
    var knoepfe = BEREICHE.map(function (b) {
      return '<button data-aktion="fin-bereich" data-id="' + b[0] + '" class="' + (bereich === b[0] ? 'aktiv' : '') + '">' + b[1] + '</button>';
    }).join('');
    return '<h3>Vermögen (Konto minus Kredit)</h3>' +
      '<p class="fin-satz">Jetzt <b class="' + klasse(jetzt) + '">' + L.euro(Math.round(jetzt)) + '</b>' +
      (p.length > 2 ? ', seit ' + kw(p[0].w) + ' <b class="' + klasse(jetzt - vorher) + '">' + vorzeichen(Math.round(jetzt - vorher)) + '</b>' : '') + '</p>' +
      '<div class="fin-bereich">' + knoepfe + '</div>' +
      '<div class="fin-diagramm">' + diagramm(s, Math.max(240, Math.floor(breite))) + '</div>' +
      '<h3>Gewinn je Schiff (die letzten 10)</h3>' + schiffe(s) +
      '<h3>Einnahmen und Ausgaben</h3>' + bilanz(s) +
      '<h3>Statistik</h3>' + statistik(s);
  }

  // Zeiger mit Hinweis: Woche, Vermögen, Konto, Kredit am nächsten Punkt
  function zeigen(box, anteil) {
    var d = letzte, svg = box.querySelector('.fin-svg');
    if (!d || !svg) return;
    var z = svg.querySelector('.zeiger'), tipp = box.querySelector('.fin-tipp');
    if (anteil == null) { z.style.display = 'none'; tipp.hidden = true; return; }
    var i = Math.round(anteil * (d.p.length - 1)), e = d.p[i], v = d.werte[i], px = d.x(i);
    z.style.display = '';
    z.querySelector('line').setAttribute('x1', px); z.querySelector('line').setAttribute('x2', px);
    z.querySelector('circle').setAttribute('cx', px); z.querySelector('circle').setAttribute('cy', d.y(v));
    z.querySelector('circle').setAttribute('fill', v < 0 ? FARBE.minus : FARBE.plus);
    tipp.innerHTML = '<b>' + kw(e.w) + '</b><span>Vermögen</span><b>' + L.euro(v) + '</b><span>Konto</span><b>' + L.euro(e.g) + '</b><span>Kredit</span><b>' + L.euro(e.k) + '</b>';
    tipp.hidden = false;
    var links = px + 12;
    if (links + tipp.offsetWidth > d.breite) links = px - 12 - tipp.offsetWidth;
    tipp.style.left = Math.max(0, links) + 'px';
  }

  function anbinden(box) {
    var fang = box.querySelector('.fang');
    if (!fang) return;
    function bewegen(ev) {
      var r = fang.getBoundingClientRect();
      maus = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      zeigen(box, maus);
    }
    fang.addEventListener('pointermove', bewegen);
    fang.addEventListener('pointerdown', bewegen);
    fang.addEventListener('pointerleave', function () { maus = null; zeigen(box, null); });
    if (maus != null) zeigen(box, maus);
  }

  WT.Finanzen = {
    html: html, anbinden: anbinden,
    bereich: function (id) { bereich = id; maus = null; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
