/* ==========================================================================
   Werft-Tycoon – Spiellogik. Kein DOM, kein Canvas: nur Spielstand rein,
   Spielstand raus. Läuft im Browser und in Node (für Simulationen).
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};
  var D = WT.DATA;

  var GEWERKE = Object.keys(D.gewerke);
  var AUSRUESTUNG = ['maschine', 'elektro', 'technik', 'innenausbau'];
  // Arbeitspaket -> Gewerk, das es erledigt, und Material, das vorher da sein muss
  var GEWERK_VON = {}, MATERIAL_VON = {};
  Object.keys(D.pakete).forEach(function (k) { GEWERK_VON[k] = D.pakete[k].gewerk; MATERIAL_VON[k] = D.pakete[k].material; });
  // Gewerk -> Arbeitspaket für Nachbesserungen
  var NACHBESSER_PAKET = { stahl: 'dock', maschine: 'maschine', elektro: 'elektro', technik: 'technik', innenausbau: 'innenausbau' };

  function ablaufIndex(phase) {
    for (var i = 0; i < D.ablauf.length; i++) if (D.ablauf[i].id === phase) return i;
    return -1;
  }

  /* ---------- Hilfen ---------------------------------------------------- */

  // Eigener Zufallsgenerator mit Startwert: gleiche Saat = gleiches Spiel.
  function zufall(s) {
    var t = s.rng = (s.rng + 0x6D2B79F5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function zwischen(s, a, b) { return a + (b - a) * zufall(s); }
  function ganz(s, a, b) { return Math.floor(zwischen(s, a, b + 1)); }
  function waehle(s, liste) { return liste[Math.floor(zufall(s) * liste.length)]; }
  function begrenzen(x, min, max) { return Math.max(min, Math.min(max, x)); }
  function kopie(o) { return JSON.parse(JSON.stringify(o)); }

  function gewichtet(s, eintraege) {   // [{wert, gewicht}]
    var summe = 0;
    eintraege.forEach(function (e) { summe += e.gewicht; });
    var r = zufall(s) * summe;
    for (var i = 0; i < eintraege.length; i++) {
      r -= eintraege[i].gewicht;
      if (r <= 0) return eintraege[i].wert;
    }
    return eintraege[eintraege.length - 1].wert;
  }

  function euro(betrag) {
    var abs = Math.abs(betrag), vz = betrag < 0 ? '−' : '';
    if (abs >= 1000000) return vz + (abs / 1000000).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Mio. €';
    return vz + Math.round(abs).toLocaleString('de-DE') + ' €';
  }

  function log(s, text, art) {
    s.log.unshift({ woche: s.woche, text: text, art: art || 'info' });
    if (s.log.length > 80) s.log.length = 80;
  }

  function projekt(s, id) {
    for (var i = 0; i < s.projekte.length; i++) if (s.projekte[i].id === id) return s.projekte[i];
    return null;
  }
  function typVon(p) { return D.schiffe[p.typ]; }
  function fertig(p, paket) { return p.arbeit[paket].ist >= p.arbeit[paket].soll - 1e-6; }

  function kalender(woche) {
    return { kw: (woche % 52) + 1, jahr: D.zeit.startJahr + Math.floor(woche / 52) };
  }

  // Wie weit das Konto kurzfristig ins Minus darf. Darunter: Pleite.
  function dispoRahmen(s) {
    return D.finanzen.dispoBasis + s.ruf * D.finanzen.dispoProRuf;
  }

  // Noch offene Zahlungen der Kunden (Sicherheit für die Bank)
  function offeneRestzahlungen(s) {
    var summe = 0;
    s.projekte.forEach(function (p) { summe += p.preis * (1 + p.preisAenderung) - p.anzahlung; });
    Object.keys(s.standorte || {}).forEach(function (ort) {   // Aufträge in Rostock und Turku zählen mit
      var x = s.standorte[ort];
      if (x) summe += standortAuftrag(ort, x.id).preis * (1 - D.finanzen.anzahlung);
    });
    return summe;
  }

  // Wie viel Baukredit die Bank insgesamt gibt
  function kreditLinie(s) {
    var F = D.finanzen;
    var bonus = (s.krise && s.krise.linieBonus) || 0;   // Bürgschaften nach Sanierung oder Staatseinstieg
    return Math.round((F.kreditLinieBasis + bonus + wirkung(s, 'kreditLinie') + s.ruf * F.kreditLinieProRuf + offeneRestzahlungen(s) * F.kreditLinieAnteil) / 100000) * 100000;
  }

  function koepfe(s, g) { return s.personal[g].stamm + s.personal[g].leih; }
  function koepfeGesamt(s) {
    var n = 0;
    GEWERKE.forEach(function (g) { n += koepfe(s, g); });
    return n;
  }

  function qualitaet(p, g) {
    var q = p.qual[g];
    var schnitt = q.menge > 0 ? q.sum / q.menge : D.qualitaet.basis;
    return begrenzen(schnitt + q.bonus, 0, 100);
  }

  // Erwartete Qualität eines Gewerks für die Lieferantenwahl: wie die Wochenprobe in arbeitsWoche, aber ohne Zufall,
  // Erschöpfung und verdeckte Mängel (die kommen erst bei der Probefahrt dazu).
  function qualitaetSchaetzung(s, p, gewerk, lieferantId) {
    var pers = s.personal[gewerk], koepfe = pers.stamm + pers.leih;
    var leihAnteil = koepfe > 0 ? pers.leih / koepfe : 0;
    var wert = D.qualitaet.basis + leihAnteil * D.personal.leih.qualitaet + D.tempo[p.tempo || 'normal'].qualitaet + lieferant(lieferantId).qualitaet;
    return Math.round(begrenzen(wert, 0, 100));
  }

  // Tutorial: { gesehen: { tour: true, lieferanten: true, … } } oder null (aus)
  function tutorialSetzen(s, an) { s.tutorial = an ? { gesehen: {} } : null; return { ok: true }; }
  function tutorialGesehen(s, art) { if (s.tutorial) s.tutorial.gesehen[art] = true; return { ok: true }; }

  function lieferant(id) {
    for (var i = 0; i < D.lieferanten.length; i++) if (D.lieferanten[i].id === id) return D.lieferanten[i];
    return D.lieferanten[1];
  }

  /* ---------- Neues Spiel ----------------------------------------------- */

  // Schwierigkeitsstufe des Spielstands (alte Spielstände: normal)
  function stufe(s) { return D.schwierigkeit[s.stufe] || D.schwierigkeit.normal; }

  function neuesSpiel(saat, stufeId, herausId) {
    if (saat == null) saat = Math.floor(Math.random() * 2147483647);
    var st = D.start;
    stufeId = D.schwierigkeit[stufeId] ? stufeId : 'normal';
    var s = {
      version: D.version,
      rng: saat,
      stufe: stufeId,
      muede: 0,
      stimmung: D.stimmung.start,
      essen: 'einfach',
      woche: 0,
      geld: Math.round(st.geld * D.schwierigkeit[stufeId].startGeld),
      kredit: 0,
      preisIndex: D.materialpreis.start,
      ruf: st.ruf,
      lohnFaktor: 1,
      personal: kopie(st.personal),
      docks: [],
      kais: [],
      projekte: [],
      angebote: [],
      naechstesAngebot: 0,
      wetter: 'sonnig',
      entscheidung: null,
      warteschlange: [],
      gewaehrleistungen: [],
      log: [],
      status: 'laeuft',
      ereignisPause: 3,
      naechsteId: 1,
      bilanz: { lohn: 0, fix: 0, zinsen: 0, material: 0, einnahmen: 0, sonstiges: 0 },
      stats: { abgeliefert: 0, umsatz: 0, verspaetungWochen: 0, gewinnSumme: 0 },
      gesehen: {}
    };
    var H = D.herausforderungen[herausId];
    if (H) {   // Herausforderung: eigene Startwerte
      s.herausforderung = herausId;
      Object.keys(H.start || {}).forEach(function (k) { s[k] = H.start[k]; });
    }
    for (var i = 0; i < st.docks; i++) s.docks.push({ projekt: null });
    for (var k = 0; k < st.kais; k++) s.kais.push({ projekt: null });
    Object.keys(D.schiffe).forEach(function (t) { if (D.schiffe[t].nurAmStart) s.angebote.push(neuesAngebot(s, t)); });
    angeboteAuffuellen(s, true);
    log(s, 'Erster Arbeitstag in Papenburg. Die Dockhalle ist größer als auf den Fotos.', 'gut');
    if (H) log(s, 'Herausforderung „' + H.name + '“: ' + H.text, 'neu');
    ereignisAusloesen(s, 'willkommen', {});
    return s;
  }

  /* ---------- Angebote --------------------------------------------------- */

  function verfuegbareTypen(s) {
    var gross = s.docks.some(function (d) { return d.gross; });
    return Object.keys(D.schiffe).filter(function (t) {
      var T = D.schiffe[t];
      return !T.nurAmStart && (!T.nurFrei || s.frei) && s.ruf >= T.ruf && (gross || !T.grossesDock);
    });
  }

  // Reedereien: Zufriedenheit je Kunde
  function reederei(s, name) {
    s.reedereien = s.reedereien || {};
    if (!D.kunden.some(function (k) { return k.name === name; })) return null;
    return s.reedereien[name] = s.reedereien[name] || { zufrieden: D.reedereien.start, besuchBis: 0 };
  }
  function kundenStatus(s, name) {
    var r = reederei(s, name);
    if (!r) return 'neu';
    return r.stamm ? 'stamm' : r.zufrieden < D.reedereien.veraergert ? 'veraergert' : 'normal';
  }
  // Stammkunde ab stammAb, bleibt es bis unter stammBis (sonst wechselt es bei jeder Kleinigkeit)
  function stammPruefen(s, name, grund) {
    var r = reederei(s, name), vorher = kundenStatus(s, name), RD = D.reedereien;
    if (r.zufrieden >= RD.stammAb) r.stamm = true;
    if (r.zufrieden < RD.stammBis) r.stamm = false;
    var jetzt = kundenStatus(s, name);
    if (jetzt === vorher) return;
    if (jetzt === 'stamm') log(s, name + ' ist jetzt Stammkunde. ' + (grund || ''), 'gut');
    else if (jetzt === 'veraergert') log(s, name + ' ist verärgert und fragt vorerst nicht mehr an.', 'schlecht');
    else if (vorher === 'stamm') log(s, name + ' ist kein Stammkunde mehr.', 'schlecht');
  }
  function kundeWaehlen(s) {
    var G = { stamm: D.reedereien.stamm.gewicht, normal: 1, veraergert: 0 };
    var gewichte = D.kunden.map(function (k) { return G[kundenStatus(s, k.name)]; });
    var summe = gewichte.reduce(function (a, b) { return a + b; }, 0);
    if (!summe) return waehle(s, D.kunden);
    var z = zufall(s) * summe;
    for (var i = 0; i < D.kunden.length; i++) { z -= gewichte[i]; if (z < 0) return D.kunden[i]; }
    return D.kunden[D.kunden.length - 1];
  }
  function zufriedenAendern(s, name, wert, grund) {
    var r = reederei(s, name);
    if (!r || !wert) return;
    r.zufrieden = begrenzen(r.zufrieden + wert, 0, 100);
    stammPruefen(s, name, grund);
  }
  function reedereienWoche(s) {
    Object.keys(s.reedereien || {}).forEach(function (name) {
      var r = s.reedereien[name];
      r.zufrieden += (D.reedereien.start - r.zufrieden) * D.reedereien.anpassung;
      stammPruefen(s, name);
    });
  }
  // Nach der Ablieferung: Zufriedenheit des Kunden, bei Stammkunden vielleicht gleich ein Folgeauftrag
  function kundeBewerten(s, p, verspaetung, schnitt) {
    var A = D.reedereien.ablieferung;
    var wert = (verspaetung === 0 ? A.puenktlich : Math.max(A.maxSpaet, verspaetung * A.proWocheSpaet)) +
      (schnitt >= D.ruf.qualitaetGutAb ? A.gut : 0) + (p.nachlass > 0 ? A.nachlass : 0);
    zufriedenAendern(s, p.kunde, wert, 'Gute Arbeit spricht sich herum.');
    if (kundenStatus(s, p.kunde) !== 'stamm' || zufall(s) >= D.reedereien.stamm.folge || kriseLaeuft(s)) return;
    var typ = verfuegbareTypen(s).indexOf(p.typ) >= 0 ? p.typ : null;
    if (!typ) return;
    var a = neuesAngebot(s, typ, p.kunde);
    s.angebote.push(a);
    log(s, p.kunde + ' ist zufrieden und fragt gleich das nächste Schiff an: ' + D.schiffe[typ].name + ' „' + a.name + '“.', 'neu');
  }
  function besuchen(s, name) {
    var B = D.reedereien.besuch, r = reederei(s, name);
    if (!kannHandeln(s) || !r) return { ok: false };
    if (r.besuchBis > s.woche) return { ok: false, grund: 'Dort warst du gerade erst.' };
    r.besuchBis = s.woche + B.sperre;
    s.geld -= B.kosten; s.bilanz.sonstiges -= B.kosten;
    zufriedenAendern(s, name, B.plus);
    log(s, 'Besuch bei ' + name + ': Kaffee, Pläne, ein Rundgang. Kostet ' + euro(B.kosten) + '.');
    return { ok: true };
  }
  function werftfest(s) {
    var F = D.reedereien.fest;
    s.fest = s.fest || { sperre: 0, bis: 0 };
    if (!kannHandeln(s)) return { ok: false };
    if (s.fest.sperre > s.woche) return { ok: false, grund: 'Das nächste Werftfest gibt es frühestens in KW ' + kalender(s.fest.sperre).kw + '/' + kalender(s.fest.sperre).jahr + '.' };
    s.fest = { sperre: s.woche + F.sperre, bis: s.woche + F.wochen };
    s.geld -= F.kosten; s.bilanz.sonstiges -= F.kosten;
    D.kunden.forEach(function (k) { zufriedenAendern(s, k.name, F.plus); });
    log(s, 'Werftfest! Blasmusik in der Halle, Fischbrötchen am Pier, alle Reedereien sind da. Kostet ' + euro(F.kosten) + '.', 'gut');
    return [{ typ: 'fest' }];
  }
  function naechsteAnfrage(s) {
    var A = D.angebote.abstandWochen, f = s.fest && s.fest.bis > s.woche ? D.reedereien.fest.abstand : 1;
    return s.woche + Math.max(1, Math.round(ganz(s, A[0], A[1]) * f));
  }

  // Besucherzentrum: Führungen bringen jede Woche etwas Geld, im Sommer mehr
  function besucherEinnahmen(s) {
    var B = D.besucher, w = wirkung(s, 'besucher'), kw = kalender(s.woche).kw;
    if (!w) return 0;
    var saison = kw >= B.sommer[0] && kw <= B.sommer[1] ? B.sommerFaktor : (kw < 10 || kw > 46 ? B.winterFaktor : 1);
    return Math.round(B.proWoche * w * saison * Math.max(0.5, 1 + (s.ruf - 40) * B.rufFaktor) / 100) * 100;
  }
  function besucherWoche(s) {
    var e = besucherEinnahmen(s);
    s.geld += e; s.bilanz.einnahmen += e;
  }

  // Klassifikation auf der Werft: findet Mängel vor der Probefahrt, die Reparatur ist billig
  function klasseWoche(s) {
    var chance = wirkung(s, 'mangelFinden');
    if (!chance) return;
    s.projekte.forEach(function (p) {
      if (p.phase === 'planung' || p.probefahrten > 0) return;
      var gefunden = 0;
      GEWERKE.forEach(function (g) {
        for (var i = p.maengel[g]; i > 0; i--) if (zufall(s) < chance) { p.maengel[g] -= 1; gefunden += 1; }
      });
      if (!gefunden) return;
      var kosten = Math.round(gefunden * p.preis * D.qualitaet.fruehAnteil / 1000) * 1000;
      s.geld -= kosten; s.bilanz.sonstiges -= kosten;
      log(s, 'Die Gutachter von Seefest haben an der „' + p.name + '“ ' + (gefunden === 1 ? 'einen Mangel' : gefunden + ' Mängel') + ' früh gefunden. Reparatur ' + euro(kosten) + '.');
    });
  }

  function neuesAngebot(s, festerTyp, festerKunde) {
    var A = D.angebote;
    var typen = verfuegbareTypen(s), H = D.herausforderungen[s.herausforderung];
    var bevorzugt = H && H.bevorzugt && typen.indexOf(H.bevorzugt.typ) >= 0 && zufall(s) < H.bevorzugt.anteil ? H.bevorzugt.typ : null;
    var typId = festerTyp || bevorzugt || waehle(s, typen);
    if (typId === 'kreuzfahrtschiff' && s.krise && s.krise.turkuVerkauft && zufall(s) < D.krise.turku.rivaleChance) {
      log(s, 'Eine Reederei hat ihr Kreuzfahrtschiff in Turku bestellt. Die Konkurrenz schläft nicht.');
      typId = waehle(s, verfuegbareTypen(s).filter(function (x) { return x !== 'kreuzfahrtschiff'; }));
    }
    var T = D.schiffe[typId];
    var kunde = T.kunde || (festerKunde && D.kunden.filter(function (k) { return k.name === festerKunde; })[0]) || kundeWaehlen(s);
    var fristF = zwischen(s, A.fristStreuung[0], A.fristStreuung[1]);
    var preisF = zwischen(s, A.preisStreuung[0], A.preisStreuung[1]) *
      (1 + (1.1 - fristF) * A.fristPreisKopplung) *
      (1 + (s.ruf - 30) * D.ruf.preisBonusProRuf) * stufe(s).preis * (1 + wirkung(s, 'preis') + wirkung(s, 'preisTyp', typId) +
      (kundenStatus(s, kunde.name) === 'stamm' ? D.reedereien.stamm.preis : 0));
    var preis = Math.round(T.preis * preisF / 10000) * 10000;
    var E = D.extras, extras = [];
    var moeglich = Object.keys(E.liste).filter(function (id) { return E.liste[id].typen.indexOf(typId) >= 0; });
    while (moeglich.length && extras.length < E.hoechstens && zufall(s) < E.chance) {
      var x = waehle(s, moeglich);
      extras.push(x);
      moeglich.splice(moeglich.indexOf(x), 1);
    }
    var AS = D.ausschreibung, rivale = !festerKunde && !T.nurAmStart && preis >= AS.abPreis && zufall(s) < AS.chance;
    var vergeben = s.angebote.concat(s.projekte).map(function (x) { return x.name; });
    var freieNamen = T.namen.filter(function (n) { return vergeben.indexOf(n) < 0; });
    return {
      id: s.naechsteId++,
      typ: typId,
      name: waehle(s, freieNamen.length ? freieNamen : T.namen),
      kunde: kunde.name,
      wankelmut: kunde.wankelmut,
      preis: preis,
      fristWochen: Math.round(T.fristWochen * fristF * stufe(s).frist),
      strafe: Math.round(preis * T.strafeAnteil / 1000) * 1000,
      minQualitaet: ganz(s, T.minQualitaet[0], T.minQualitaet[1]),
      gueltigBis: s.woche + ganz(s, A.gueltigWochen[0], A.gueltigWochen[1]),
      extras: extras, gewaehlt: [],
      ausschreibung: rivale ? { gebot: 'normal' } : null
    };
  }

  /* ---------- Ausschreibung gegen die Konkurrenzwerft --------------------- */
  function rivaleRuf(s) { return s.rivaleRuf == null ? D.ausschreibung.rivale.ruf : s.rivaleRuf; }
  function gebotSetzen(s, angebotId, gebot) {
    var a = s.angebote.filter(function (x) { return x.id === angebotId; })[0];
    if (!a || !a.ausschreibung || !D.ausschreibung.gebote[gebot]) return { ok: false };
    a.ausschreibung.gebot = gebot;
    return { ok: true };
  }
  function zuschlagChance(s, a) {
    var AS = D.ausschreibung;
    if (!a.ausschreibung) return 1;
    return begrenzen(AS.basis + (s.ruf - rivaleRuf(s)) * AS.proRuf + AS.gebote[a.ausschreibung.gebot].chance, AS.min, AS.max);
  }
  function rivaleAendern(s, wert) {
    var R = D.ausschreibung.rivale;
    s.rivaleRuf = begrenzen(rivaleRuf(s) + wert, R.rufMin, R.rufMax);
  }

  // Sonderwünsche: im Angebot an- und abwählen, Preis, Frist und Strafe mit den gewählten Wünschen
  function extraUmschalten(s, angebotId, id) {
    var a = s.angebote.filter(function (x) { return x.id === angebotId; })[0];
    if (!a || (a.extras || []).indexOf(id) < 0) return { ok: false };
    a.gewaehlt = a.gewaehlt || [];
    var i = a.gewaehlt.indexOf(id);
    if (i >= 0) a.gewaehlt.splice(i, 1); else a.gewaehlt.push(id);
    return { ok: true };
  }
  function mitExtras(a) {
    var E = D.extras.liste, gew = a.gewaehlt || [];
    var aufschlag = gew.reduce(function (x, id) { return x + E[id].preis; }, 0) +
      (a.ausschreibung ? D.ausschreibung.gebote[a.ausschreibung.gebot].preis : 0);
    var preis = Math.round(a.preis * (1 + aufschlag) / 10000) * 10000;
    return {
      preis: preis,
      fristWochen: a.fristWochen + gew.reduce(function (x, id) { return x + E[id].wochen; }, 0),
      strafe: Math.round(a.strafe * preis / a.preis / 1000) * 1000
    };
  }
  // Wie viel schwerer die erste Probefahrt für ein Gewerk durch die Sonderwünsche ist
  function extraRisiko(p, g) {
    return (p.extras || []).reduce(function (x, id) { return x + (D.extras.liste[id].risiko[g] || 0); }, 0);
  }

  function angeboteAuffuellen(s, sofort) {
    s.angebote = s.angebote.filter(function (a) {
      if (a.gueltigBis <= s.woche) { log(s, a.kunde + ' hat den Auftrag „' + a.name + '" anderweitig vergeben.'); return false; }
      return true;
    });
    if (sofort) {
      while (s.angebote.length < D.angebote.anzahl) s.angebote.push(neuesAngebot(s));
      s.naechstesAngebot = naechsteAnfrage(s);
      return;
    }
    if (kriseLaeuft(s)) return;
    if (s.woche >= s.naechstesAngebot && s.angebote.length < D.angebote.anzahl) {
      var a = neuesAngebot(s);
      s.angebote.push(a);
      log(s, 'Neue Anfrage: ' + D.schiffe[a.typ].name + ' für ' + a.kunde + '.', 'neu');
      s.naechstesAngebot = naechsteAnfrage(s);
    }
  }

  /* ---------- Spieleraktionen -------------------------------------------- */

  function kannHandeln(s) { return s.status === 'laeuft'; }

  // Platz für einen neuen Auftrag? Vorgebaut wird in der Fertigungshalle, ins Dock geht es erst nach den Blöcken.
  // Gleichzeitig vor dem Ausdocken: so viele Schiffe wie Docks plus eins (das nächste wird schon vorgefertigt).
  function vorAusdocken(p) { return p.phase === 'planung' || ablaufIndex(p.phase) >= 0; }
  function kannAnnehmen(s, typId) {
    var T = D.schiffe[typId];
    var imBau = s.projekte.filter(vorAusdocken);
    if (imBau.length >= s.docks.length + 1) return false;
    if (!T.grossesDock) return true;
    var grosseDocks = s.docks.filter(function (d) { return d.gross; }).length;
    var grosseImBau = imBau.filter(function (p) { return typVon(p).grossesDock; }).length;
    return grosseImBau < grosseDocks;
  }

  function freiesDock(s, typId) {
    var gross = typId && D.schiffe[typId].grossesDock, fallback = -1;
    for (var i = 0; i < s.docks.length; i++) {
      var d = s.docks[i];
      if (d.projekt !== null || (gross && !d.gross)) continue;
      if (!d.gross || gross) return i;
      fallback = i;
    }
    return fallback;
  }
  function freierKai(s) {
    for (var i = 0; i < s.kais.length; i++) if (s.kais[i].projekt === null) return i;
    return -1;
  }

  /* ---------- Ausbau in Stufen ------------------------------------------- */
  // Stand je Gebäude: { stufe: fertige Stufen, bauBis: Woche, in der die nächste Stufe fertig wird (oder null) }
  function ausbauStand(s) {
    var a = s.ausbau = s.ausbau || {};
    Object.keys(a).forEach(function (id) {   // Spielstand von vor den Ausbaustufen umschreiben
      var x = a[id];
      if (x.done === undefined) return;
      var neu = id === 'umkleide' ? 'sozial' : id;
      a[neu] = x.done ? { stufe: 1, bauBis: null } : { stufe: 0, bauBis: x.fertig };
      if (neu !== id) delete a[id];
    });
    return a;
  }
  function ausbauStufe(s, id) { var x = ausbauStand(s)[id]; return x ? x.stufe : 0; }
  function ausbauNaechste(s, id) { return D.ausbau[id].stufen[ausbauStufe(s, id)] || null; }

  // Summe einer Wirkung über alle fertigen Stufen. teil: z. B. Arbeitspaket bei leistung/qualitaet
  // Summe einer Wirkung aus fertigen Ausbaustufen und der Geschäftsführung
  function wirkung(s, art, teil) {
    var quellen = [], summe = 0, gf = gfAktuell(s);
    Object.keys(D.ausbau).forEach(function (id) {
      D.ausbau[id].stufen.slice(0, ausbauStufe(s, id)).forEach(function (st) { quellen.push(st.wirkung); });
    });
    if (gf) quellen.push(gf.wirkung);
    ((s.forschung && s.forschung.fertig) || []).forEach(function (id) { quellen.push(D.forschung.projekte[id].wirkung); });
    quellen.forEach(function (q) {
      var w = q[art];
      if (w != null) summe += typeof w === 'object' ? (w[teil] || w.alle || 0) : w;
    });
    return summe;
  }
  // Laufende Kosten außer Löhnen und Zinsen: Fixkosten, Unterhalt der Ausbauten, Essenszuschuss, Gehalt der Geschäftsführung
  function fixProWoche(s) {
    var gf = gfAktuell(s);
    return D.finanzen.fixkostenProWoche + unterhaltProWoche(s) + essenWahl(s).proKopf * belegschaft(s) + (gf ? gf.gehalt : 0) +
      ((s.azubis || []).length * D.lehre.lohn) + meisterZahl(s) * D.meister.gehalt;
  }

  // Ausbildung: Azubis je Gewerk, selbst ausgebildete Stammkräfte (s.eigene) heben die Qualität
  function eigene(s, g) { return Math.min((s.eigene || {})[g] || 0, s.personal[g].stamm); }
  function eigeneQualitaet(s, g) { return Math.min(D.lehre.qualitaetMax, eigene(s, g) * D.lehre.qualitaetJe); }
  function azubiHilfe(s, g) { return (s.azubis || []).filter(function (a) { return a.gewerk === g; }).length * D.lehre.hilfe; }
  function lehreWoche(s, signale) {
    var LE = D.lehre;
    s.azubis = (s.azubis || []).filter(function (a) {
      if (s.woche < a.fertig) return true;
      s.eigene = s.eigene || {};
      if (koepfe(s, a.gewerk) >= maxProGewerk(s)) {
        log(s, 'Ausgelernt, aber in der Umkleide ist kein Spind mehr frei: Eine junge Fachkraft (' + D.gewerke[a.gewerk].name + ') geht zu einer anderen Firma.', 'schlecht');
        return false;
      }
      s.personal[a.gewerk].stamm += 1;
      s.eigene[a.gewerk] = eigene(s, a.gewerk) + 1;
      signale.push({ typ: 'azubi', gewerk: a.gewerk });
      log(s, 'Prüfung bestanden: eine neue Stammkraft im ' + D.gewerke[a.gewerk].name + ', selbst ausgebildet.', 'gut');
      return false;
    });
    var neu = wirkung(s, 'azubis');
    if (!neu || kalender(s.woche).kw !== LE.startKw) return;
    for (var i = 0; i < neu; i++) {
      s.lehreNr = (s.lehreNr || 0) + 1;
      s.azubis.push({ gewerk: LE.reihe[s.lehreNr % LE.reihe.length], fertig: s.woche + LE.dauer });
    }
    log(s, 'Ausbildungsbeginn: ' + neu + ' Azubis fangen in der Lehrwerkstatt an. Die Blaumänner sind noch steif.', 'neu');
  }

  // Meister: eine Person je Gewerk, mit Einarbeitung, Ruhestand und Nachfolge
  function meisterZahl(s) {
    return GEWERKE.reduce(function (n, g) { var m = (s.meister || {})[g]; return n + (m ? 1 + (m.nachfolger ? 1 : 0) : 0); }, 0);
  }
  function meisterAktiv(s, g) { var m = (s.meister || {})[g]; return m && s.woche >= m.ab ? m : null; }
  function meisterName(s, g) {
    s.meisterNr = s.meisterNr || {};
    var liste = D.meister.namen[g], nr = s.meisterNr[g] || 0;
    s.meisterNr[g] = nr + 1;
    return liste[nr % liste.length];
  }
  function meisterEinstellen(s, g) {
    var MS = D.meister, m = (s.meister = s.meister || {})[g];
    if (!kannHandeln(s) || !MS.namen[g]) return { ok: false };
    if (s.ruf < MS.ab) return { ok: false, grund: 'Meister kommen erst zu einer Werft mit Ruf ab ' + MS.ab + '.' };
    if (m && (m.nachfolger || m.rente - s.woche > MS.vorwarnung)) return { ok: false, grund: 'Das Gewerk hat schon einen Meister.' };
    var eigen = eigene(s, g) > 0;   // Nachwuchs aus der Lehrwerkstatt kennt den Laden schon
    var neu = { name: meisterName(s, g), ab: s.woche + (eigen ? 0 : MS.einarbeitung), eigen: eigen };
    if (m) m.nachfolger = neu;
    else s.meister[g] = { name: neu.name, ab: neu.ab, eigen: eigen, rente: s.woche + ganz(s, MS.dienst[0], MS.dienst[1]) };
    var kosten = eigen ? 0 : MS.antritt;
    s.geld -= kosten; s.bilanz.sonstiges -= kosten;
    log(s, (m ? 'Nachfolge im ' : 'Neuer Meister im ') + D.gewerke[g].name + ': ' + neu.name +
      (eigen ? ', aus den eigenen Reihen und gleich eingearbeitet.' : '. Einarbeitung bis KW ' + kalender(neu.ab).kw + '/' + kalender(neu.ab).jahr + '.'));
    return { ok: true };
  }
  function meisterWoche(s, signale) {
    Object.keys(s.meister || {}).forEach(function (g) {
      var m = s.meister[g], name = m.name;
      if (s.woche === m.rente - D.meister.vorwarnung && !m.nachfolger) {
        log(s, name + ' (' + D.gewerke[g].name + ') geht in einem halben Jahr in Rente. Zeit, eine Nachfolge einzuarbeiten.', 'schlecht');
        signale.push({ typ: 'meister', text: name + ' geht bald in Rente. Nachfolge im Personal-Bereich einstellen.' });
      }
      if (s.woche < m.rente) return;
      log(s, name + ' geht in den Ruhestand. Es gab Butterkuchen und eine Rede, die keiner vergessen wird.', 'neu');
      var n = m.nachfolger;
      if (n) s.meister[g] = { name: n.name, ab: n.ab, eigen: n.eigen, rente: s.woche + ganz(s, D.meister.dienst[0], D.meister.dienst[1]) };
      else delete s.meister[g];
    });
  }

  // Forschung im Technischen Büro: ein Projekt nach dem anderen
  function forschungStand(s) { return s.forschung = s.forschung || { laeuft: null, fertig: [], prototyp: [] }; }
  function forschungWochen(s, id) { return Math.ceil(D.forschung.projekte[id].wochen * (1 - wirkung(s, 'forschungTempo'))); }
  function forschungStarten(s, id) {
    var F = forschungStand(s), pr = D.forschung.projekte[id];
    if (!kannHandeln(s) || !pr || F.fertig.indexOf(id) >= 0) return { ok: false };
    if (!wirkung(s, 'forschung')) return { ok: false, grund: 'Erst das Technische Büro bauen.' };
    if (F.laeuft) return { ok: false, grund: 'Das Technische Büro arbeitet schon an „' + D.forschung.projekte[F.laeuft.id].name + '“.' };
    if (pr.ruf && s.ruf < pr.ruf) return { ok: false, grund: 'Dafür fehlt noch Erfahrung: ab Ruf ' + pr.ruf + '.' };
    F.laeuft = { id: id, bis: s.woche + forschungWochen(s, id) };
    s.geld -= pr.kosten; s.bilanz.sonstiges -= pr.kosten;
    log(s, 'Forschung gestartet: ' + pr.name + ' (' + euro(pr.kosten) + ', fertig in ' + forschungWochen(s, id) + ' Wochen).');
    return { ok: true };
  }
  function forschungWoche(s, signale) {
    var F = s.forschung;
    if (!F || !F.laeuft || s.woche < F.laeuft.bis) return;
    var pr = D.forschung.projekte[F.laeuft.id];
    F.fertig.push(F.laeuft.id);
    if (pr.prototyp) F.prototyp.push(F.laeuft.id);
    F.laeuft = null;
    signale.push({ typ: 'forschung', name: pr.name });
    log(s, 'Forschung abgeschlossen: ' + pr.name + '.' + (pr.prototyp ? ' Das erste passende Schiff wird ein Prototyp, seine erste Probefahrt ist schwerer.' : ''), 'gut');
  }
  // Neuer Auftrag: offene Prototypen, die zum Schiffstyp passen, gehen auf dieses Schiff über
  function prototypZuordnen(s, p) {
    var F = s.forschung;
    if (!F || !F.prototyp.length) return;
    F.prototyp = F.prototyp.filter(function (id) {
      var pr = D.forschung.projekte[id];
      if (pr.typen && pr.typen.indexOf(p.typ) < 0) return true;
      p.prototyp = (p.prototyp ? p.prototyp + ', ' : '') + pr.name;
      return false;
    });
  }
  function tiefgang(s, p) { return Math.round((typVon(p).tiefgang - wirkung(s, 'tiefgang')) * 10) / 10; }

  // Geschäftsführung: höchstens eine Person, einstellen ab Ruf, entlassen gegen Abfindung
  function gfAktuell(s) { return s.gf ? D.geschaeftsfuehrer.kandidaten[s.gf.id] : null; }
  function gfAbfindung(s) { var gf = gfAktuell(s); return gf ? gf.gehalt * D.geschaeftsfuehrer.abfindungWochen : 0; }
  function gfEinstellen(s, id) {
    var G = D.geschaeftsfuehrer, k = G.kandidaten[id];
    if (!kannHandeln(s) || !k) return { ok: false };
    if (s.gf) return { ok: false, grund: 'Es gibt schon eine Geschäftsführung. Erst die alte verabschieden.' };
    if (s.ruf < G.ab) return { ok: false, grund: 'Für so eine kleine Werft bewirbt sich noch niemand. Ab Ruf ' + G.ab + '.' };
    s.gf = { id: id, seit: s.woche };
    s.geld -= k.antritt; s.bilanz.sonstiges -= k.antritt;
    log(s, k.name + ' (' + k.titel + ') übernimmt die Geschäftsführung. Antrittsprämie ' + euro(k.antritt) + '.', 'gut');
    return { ok: true };
  }
  function gfEntlassen(s) {
    var k = gfAktuell(s), betrag = gfAbfindung(s);
    if (!kannHandeln(s) || !k) return { ok: false };
    s.gf = null;
    s.geld -= betrag; s.bilanz.sonstiges -= betrag;
    log(s, k.name + ' räumt den Schreibtisch. Abfindung ' + euro(betrag) + '.', 'schlecht');
    return { ok: true };
  }
  function unterhaltProWoche(s) {
    var summe = 0;
    Object.keys(D.ausbau).forEach(function (id) {
      D.ausbau[id].stufen.slice(0, ausbauStufe(s, id)).forEach(function (st) { summe += st.unterhalt || 0; });
    });
    return summe;
  }

  function ausbauen(s, id) {
    var A = D.ausbau[id], x = ausbauStand(s)[id], st = A && ausbauNaechste(s, id);
    if (!kannHandeln(s) || !st) return { ok: false, grund: 'Schon voll ausgebaut.' };
    if (x && x.bauBis != null) return { ok: false, grund: 'Hier wird schon gebaut.' };
    if (s.ruf < st.ruf) return { ok: false, grund: 'Die Bank will erst Ruf ' + st.ruf + ' sehen.' };
    s.ausbau[id] = { stufe: x ? x.stufe : 0, bauBis: s.woche + st.wochen };
    s.geld -= st.kosten; s.bilanz.sonstiges -= st.kosten;
    log(s, 'Ausbau beauftragt: ' + st.name + ' (' + A.name + ') für ' + euro(st.kosten) + '. Fertig in ' + st.wochen + ' Wochen.', 'gut');
    return { ok: true };
  }

  function ausbauWoche(s, signale) {
    var a = ausbauStand(s);
    Object.keys(a).forEach(function (id) {
      var x = a[id];
      if (x.bauBis == null || s.woche < x.bauBis) return;
      var st = D.ausbau[id].stufen[x.stufe];
      x.stufe += 1; x.bauBis = null;
      if (st.wirkung.neueHalle) { s.docks.push({ projekt: null, gross: true }); s.kais.push({ projekt: null }); }
      signale.push({ typ: 'ausbau', id: id, name: st.name });
      log(s, st.name + ' ist fertig! Richtfest mit Fischbrötchen.' + (st.unterhalt ? ' Laufende Kosten: ' + euro(st.unterhalt) + ' je Woche.' : ''), 'gut');
    });
  }

  // Der Ort wächst mit der Belegschaft (Stufe sinkt nie wieder)
  function belegschaft(s) { return GEWERKE.reduce(function (a, g) { return a + s.personal[g].stamm + s.personal[g].leih; }, 0); }
  function ortWoche(s, signale) {
    var st = D.ort.stufen[s.ort || 0];
    if (!st || belegschaft(s) < st.ab) return;
    s.ort = (s.ort || 0) + 1;
    signale.push({ typ: 'ort', name: st.name });
    log(s, 'Papenburg wächst: ' + st.name + '. ' + st.text + ' Leiharbeitsmarkt +' + D.ort.leihMarkt + '.', 'gut');
  }

  // Stahl auf Vorrat: menge = Grundwert in Euro (Preis 100 %), index = durchschnittlicher Einkaufspreis
  function lagerPlatz(s) { return wirkung(s, 'lager'); }
  function vorratKaufen(s) {
    var v = s.vorrat = s.vorrat || { menge: 0, index: 1 }, n = D.vorrat.schritt;
    if (!kannHandeln(s)) return { ok: false };
    if (v.menge + n > lagerPlatz(s) + 1) return { ok: false, grund: 'Das Lager ist voll.' };
    var preis = Math.round(n * s.preisIndex);
    v.index = (v.menge * v.index + n * s.preisIndex) / (v.menge + n);
    v.menge += n;
    s.geld -= preis; s.bilanz.material -= preis;
    log(s, 'Stahl auf Vorrat gekauft: ' + euro(preis) + ' (Preis ' + Math.round(s.preisIndex * 100) + ' %).');
    return { ok: true };
  }

  /* ---------- Emsüberführung --------------------------------------------- */
  function emsJahr(s) {
    var j = kalender(s.woche).jahr;
    if (s.emsJahr !== j) { s.emsJahr = j; s.emsStunden = 0; }
  }
  function stauErlaubt(stufe, woche) {
    if (!stufe.wochen) return true;
    var kw = kalender(woche).kw;
    return kw >= stufe.wochen[0] || kw <= stufe.wochen[1];
  }
  // Was braucht die Überführung? { stufe (null = ohne Stau), moeglich, grund }
  function emsBedarf(s, p, woche) {
    var E = D.ems, tg = tiefgang(s, p);
    if (tg <= E.ohneStau) return { stufe: null, moeglich: true };
    var stufe = E.stau.filter(function (x) { return tg <= x.bis; })[0];
    if (!stufe) return { stufe: null, moeglich: false, grund: 'Zu tief für die Ems.' };
    if (!stauErlaubt(stufe, woche)) return { stufe: stufe, moeglich: false, grund: 'Der Aufstau „' + stufe.name + '“ ist nur von KW ' + stufe.wochen[0] + ' bis KW ' + stufe.wochen[1] + ' erlaubt.' };
    if ((s.emsStunden || 0) + E.stauStunden > E.stundenProJahr) return { stufe: stufe, moeglich: false, grund: 'Die erlaubten ' + E.stundenProJahr + ' Stau-Stunden für dieses Jahr sind verbraucht.' };
    return { stufe: stufe, moeglich: true };
  }
  function emsRisiko(s, p) {
    var R = D.ems.risiko, b = emsBedarf(s, p, s.woche);
    return Math.min(0.9, R.grund + (R.wetter[s.wetter] || 0) + (b.moeglich ? 0 : R.ohneWasser));
  }
  function emsKosten(s, p) {
    var b = emsBedarf(s, p, s.woche);
    return D.ems.schlepper + (b.stufe && b.moeglich ? b.stufe.kosten : 0);
  }
  function naechstesFenster(s, p) {
    for (var w = s.woche + 1; w < s.woche + 60; w++) if (emsBedarf(s, p, w).moeglich) return w;
    return s.woche + 1;
  }
  function emsSpezial(s, p, art) {
    var E = D.ems;
    if (art === 'emsWarten' || art === 'emsFenster') {
      var bis = art === 'emsWarten' ? s.woche + 1 : naechstesFenster(s, p);
      var kosten = E.warten * (bis - s.woche);
      s.geld -= kosten; s.bilanz.sonstiges -= kosten;
      projektKosten(p, 'sonstiges', kosten);
      p.emsAb = bis;
      return 'Die „' + p.name + '" wartet bis KW ' + kalender(bis).kw + ' am Pier. Bereitschaft kostet ' + euro(kosten) + '.';
    }
    var b = emsBedarf(s, p, s.woche), risiko = emsRisiko(s, p), k = emsKosten(s, p);
    s.geld -= k; s.bilanz.sonstiges -= k;
    projektKosten(p, 'sonstiges', k);
    if (b.stufe && b.moeglich) s.emsStunden = (s.emsStunden || 0) + E.stauStunden;
    p.emsAb = null;
    if (art === 'emsSteuern') {   // Der Spieler fährt selbst: Ergebnis kommt aus dem Minispiel (emsGefahren)
      p.emsFahrt = emsFahrtWerte(s, p, b);
      return 'Leinen los! Du stehst selbst auf der Brücke der „' + p.name + '".';
    }
    return emsAusgang(s, p, b, zufall(s) < risiko ? 1 : 0, false);
  }
  // Was das Minispiel wissen muss (alles aus Spielstand und data.js, damit es nachvollziehbar bleibt)
  function emsFahrtWerte(s, p, b) {
    var F = D.ems.fahrt, m = F.schiffe[p.typ] || [25, 150];
    return { typ: p.typ, name: p.name, wetter: s.wetter, wind: F.wind[s.wetter] || 0, dauer: F.dauer,
      rinne: Math.round(F.rinne * (b.moeglich ? 1 : F.ohneWasser)), engstellen: F.engstellen,
      breite: m[0], laenge: m[1], saat: s.woche * 31 + p.id };
  }
  // Ausgang der Überführung: anzahl Grundberührungen (Lotsenfahrt: 0 oder 1), selbst = Spieler stand am Steuer
  function emsAusgang(s, p, b, anzahl, selbst) {
    var E = D.ems;
    p.phase = 'probefahrt';
    p.probefahrtRest = typVon(p).probefahrtWochen;
    if (anzahl > 0) {
      var n = Math.min(anzahl, E.fahrt.maxSchaeden), schaden = Math.round(p.preis * E.schadenAnteil) * n, wochen = E.schadenWochen + n - 1;
      s.geld -= schaden; s.bilanz.sonstiges -= schaden;
      projektKosten(p, 'sonstiges', schaden);
      p.maengel.stahl += n;
      s.ruf = begrenzen(s.ruf - 2, 0, 100);
      p.probefahrtRest += wochen;
      return (anzahl > 1 ? anzahl + ' Grundberührungen!' : 'Grundberührung!') + ' Die „' + p.name + '" kam frei, aber der Rumpf muss geprüft werden: ' +
        euro(schaden) + ' Reparatur, ' + wochen + ' Wochen Verzug, Ruf −2.';
    }
    if (selbst) {
      s.ruf = begrenzen(s.ruf + E.fahrt.sauberRuf, 0, 100);
      s.stats.sauberGefahren = (s.stats.sauberGefahren || 0) + 1;
    }
    return 'Die „' + p.name + '" ist sicher die Ems hinab' + (b && b.stufe ? ' (mit Aufstau: ' + b.stufe.name + ')' : '') + ' und auf Probefahrt. ' +
      (selbst ? 'Saubere Fahrt, ohne eine einzige Berührung! Die Lotsen nicken anerkennend (Ruf +' + E.fahrt.sauberRuf + ').' : 'Am Ufer winken Tausende.');
  }
  // Ergebnis des Minispiels übernehmen: { beruehrungen } oder { lotse: true } (Abbruch, normales Risiko)
  function emsGefahren(s, id, ergebnis) {
    var p = projekt(s, id);
    if (!p || !p.emsFahrt) return [];
    p.emsFahrt = null;
    var anzahl = ergebnis && ergebnis.lotse ? (zufall(s) < emsRisiko(s, p) ? 1 : 0) : Math.max(0, Math.round((ergebnis && ergebnis.beruehrungen) || 0));
    var text = (ergebnis && ergebnis.lotse ? 'Die Lotsen übernehmen das Steuer. ' : '') + emsAusgang(s, p, null, anzahl, !(ergebnis && ergebnis.lotse));
    log(s, text, anzahl ? 'schlecht' : 'gut');
    var signale = [{ typ: 'probefahrtStart', projekt: p.id }, { typ: 'emsText', text: text }];
    zielePruefen(s, signale);
    pleitePruefen(s);
    return signale;
  }

  /* ---------- Blockmontage und Minispiel am Kran (js/kran.js) ------------- */
  // Wie viele Rumpfblöcke stehen schon im Dock? Gesetzt wird schneller als geschweißt (Faktor 1,25).
  // Vom Spieler gesetzte Blöcke bleiben stehen, auch wenn die Schweißer noch nicht so weit sind (p.kran.bis).
  function bloeckeGesetzt(p) {
    var N = typVon(p).bloecke, a = p.arbeit.dock.ist / p.arbeit.dock.soll;
    return begrenzen(Math.max(Math.ceil(a * N * 1.25), p.kran ? p.kran.bis : 0), a > 0 ? 1 : 0, N);
  }
  // Was das Minispiel wissen muss; null = gerade nicht möglich (nur in der Blockmontage, einmal je Schiff)
  function kranWerte(s, p) {
    if (!kannHandeln(s) || !p || p.phase !== 'dock' || p.kran || !p.material.stahl.da) return null;
    var N = typVon(p).bloecke, c = bloeckeGesetzt(p);
    if (c >= N) return null;
    return { typ: p.typ, name: p.name, halle: p.dock, bloecke: N, c: c, anzahl: Math.min(D.kran.anzahl, N - c) };
  }
  // Ergebnis übernehmen: { bloecke: [{ note: 'sauber' | 'gut' | 'schief' | 'profi' }], anecken }
  function kranFertig(s, id, ergebnis) {
    var p = projekt(s, id), w = kranWerte(s, p), K = D.kran;
    if (!w || !ergebnis.bloecke.length) return [];
    var liste = ergebnis.bloecke.slice(0, w.anzahl), a = p.arbeit.dock, jeBlock = typVon(p).arbeit.dock / w.bloecke, arbeit = 0, qual = 0, zahl = {};
    liste.forEach(function (b) {
      var f = K.folgen[b.note] || {};
      zahl[b.note] = (zahl[b.note] || 0) + 1;
      arbeit += (f.arbeit || 0) * jeBlock; qual += f.qualitaet || 0;
    });
    var stoesse = Math.min(K.aneckenMax, ergebnis.anecken || 0);
    qual += stoesse * K.aneckenQualitaet;
    p.kran = { bis: w.c + liste.length };
    if (arbeit > 0) a.ist = Math.min(a.soll, a.ist + arbeit); else a.soll -= arbeit;
    p.qual.stahl.bonus += qual;
    var meister = zahl.sauber === w.anzahl && !stoesse;
    if (meister) { s.ruf = begrenzen(s.ruf + K.meisterRuf, 0, 100); s.stats.sauberGesetzt = (s.stats.sauberGesetzt || 0) + 1; }
    var teile = [['sauber', 'sauber'], ['gut', 'ordentlich'], ['schief', 'schief'], ['profi', 'vom Kranführer']].filter(function (t) { return zahl[t[0]]; })
      .map(function (t) { return (liste.length > 1 ? zahl[t[0]] + ' ' : '') + t[1]; });
    var mw = Math.round(Math.abs(arbeit) * 10) / 10;
    var text = (liste.length > 1 ? liste.length + ' Blöcke' : 'Ein Block') + ' der „' + p.name + '" gesetzt: ' + teile.join(', ') + '.' +
      (mw ? ' Dockmontage ' + (arbeit > 0 ? 'spart ' : 'braucht zusätzlich ') + String(mw).replace('.', ',') + ' Mann-Wochen.' : '') +
      (stoesse ? ' ' + stoesse + '× angeeckt.' : '') + (qual ? ' Qualität Stahl ' + (qual > 0 ? '+' : '−') + Math.abs(qual) + '.' : '') + (meister ? ' Die Kollegen klatschen: Ruf +' + K.meisterRuf + '.' : '');
    log(s, text, arbeit >= 0 && qual >= 0 ? 'gut' : 'schlecht');
    var signale = [{ typ: 'kranText', text: text }];
    zielePruefen(s, signale);
    return signale;
  }

  // Partnerwerft beauftragen: weniger Arbeit in Papenburg, dafür Kosten und Lieferzeit
  function partnerBestellen(s, projektId, id) {
    var p = projekt(s, projektId), P = D.partner[id];
    if (!kannHandeln(s) || !p || !P) return { ok: false, grund: 'Geht gerade nicht.' };
    p.partner = p.partner || {};
    if (p.partner[id]) return { ok: false, grund: 'Schon bestellt.' };
    if (p.phase === 'ausruestung' || p.phase === 'ueberfuehrung' || p.phase === 'probefahrt' || p.phase === 'nachbesserung')
      return { ok: false, grund: 'Zu spät: Die Ausrüstung läuft schon.' };
    var kosten = Math.round(p.preis * P.kostenAnteil / 1000) * 1000;
    var a = p.arbeit[P.paket];
    a.soll = Math.max(a.ist, Math.round(a.soll * (1 - P.anteil)));
    p.partner[id] = { ankunft: s.woche + P.wochen };
    s.geld -= kosten; s.bilanz.sonstiges -= kosten;
    projektKosten(p, 'sonstiges', kosten);
    log(s, P.name + ' baut ' + P.modul + ' für die „' + p.name + '" (' + euro(kosten) + '). Ankunft ' + 'KW ' + kalender(s.woche + P.wochen).kw + '.', 'gut');
    return { ok: true };
  }
  function partnerKosten(p, id) { return Math.round(p.preis * D.partner[id].kostenAnteil / 1000) * 1000; }

  /* ---------- Aufträge der Standorte Rostock und Turku ------------------ */
  function standortAuftrag(ort, id) {
    return D.standorte[ort].auftraege.filter(function (a) { return a.id === id; })[0];
  }
  function standortStarten(s, ort, id) {
    var A = standortAuftrag(ort, id);
    s.standorte = s.standorte || {};
    if (!kannHandeln(s) || !A) return { ok: false, grund: 'Geht gerade nicht.' };
    if (s.standorte[ort]) return { ok: false, grund: D.standorte[ort].name + ' ist schon ausgelastet.' };
    if (s.ruf < A.ruf) return { ok: false, grund: 'Dafür braucht es Ruf ' + A.ruf + '.' };
    var anzahlung = Math.round(A.preis * D.finanzen.anzahlung);
    s.standorte[ort] = { id: id, rest: A.wochen, verzug: 0 };
    s.geld += anzahlung; s.bilanz.einnahmen += anzahlung;
    log(s, D.standorte[ort].name + ' baut jetzt: ' + A.name + '. Anzahlung ' + euro(anzahlung) + '.', 'gut');
    return { ok: true };
  }
  function standorteWoche(s, signale) {
    Object.keys(s.standorte || {}).forEach(function (ort) {
      var x = s.standorte[ort];
      if (!x) return;
      var O = D.standorte[ort], A = standortAuftrag(ort, x.id);
      s.geld -= A.kostenProWoche; s.bilanz.lohn -= A.kostenProWoche;
      if (O.wetterAnfaellig) {
        var winter = kalender(s.woche).kw >= D.wetter.winterWochen[0] || kalender(s.woche).kw <= D.wetter.winterWochen[1];
        if (zufall(s) < (winter ? O.sturmChanceWinter : O.sturmChance)) {
          x.verzug += 1;
          log(s, 'Sturm in ' + O.name + ': Die Montage im offenen Trockendock ruht eine Woche.', 'schlecht');
          return;
        }
      }
      x.rest -= 1;
      if (x.rest > 0) return;
      var restzahlung = A.preis - Math.round(A.preis * D.finanzen.anzahlung);
      s.geld += restzahlung; s.bilanz.einnahmen += restzahlung;
      s.ruf = begrenzen(s.ruf + 2, 0, 100);
      s.standorte[ort] = null;
      signale.push({ typ: 'standortFertig', ort: ort });
      log(s, O.name + ' hat abgeliefert: ' + A.name + (x.verzug ? ' (' + x.verzug + ' Wochen Sturmverzug)' : '') + '. Restzahlung ' + euro(restzahlung) + ', Ruf +2.', 'gut');
    });
  }

  /* ---------- Kapitel Krise --------------------------------------------- */
  function kriseLaeuft(s) { return !!(s.krise && !s.krise.vorbei); }
  function kriseWoche(s) {
    var K = D.krise;
    if (!s.krise) {
      var reif = s.woche >= K.abWoche && (s.ruf >= K.abRuf || s.docks.length > 1);
      if (reif || s.woche >= K.spaetestens) {
        s.krise = { ende: s.woche + K.dauer, linieBonus: 0 };
        ereignisAusloesen(s, 'krise_beginn', {});
      }
      return;
    }
    if (s.krise.vorbei) return;
    if (s.woche >= s.krise.ende) {
      s.krise.vorbei = true;
      s.naechstesAngebot = s.woche;
      ereignisAusloesen(s, 'krise_ende', {});
      return;
    }
    // Stornos: nur Aufträge, an denen noch kaum gebaut wurde
    s.projekte.forEach(function (p) {
      if (['planung', 'paneele', 'sektionen'].indexOf(p.phase) < 0 || p.gehalten) return;
      if (zufall(s) < K.stornoChance) ereignisAusloesen(s, 'storno', { projekt: p.id });
    });
    // Rettungsfrage, wenn es eng wird (nur einmal)
    if (!s.krise.rettung && s.geld < 0 && s.kredit >= kreditLinie(s) * K.rettungUnterLinie) {
      s.krise.rettung = true;
      ereignisAusloesen(s, 'rettung', {});
    }
  }

  function stammKuerzen(s, anteil) {
    GEWERKE.forEach(function (g) { s.personal[g].stamm = Math.floor(s.personal[g].stamm * (1 - anteil)); });
    s.stimmung = begrenzen(stimmung(s) - D.stimmung.sanierung, 0, 100);
  }

  function kriseSpezial(s, p, art) {
    var K = D.krise;
    if (art === 'storno') {
      s.ruf = begrenzen(s.ruf - 1, 0, 100);
      if (p.dock != null) s.docks[p.dock].projekt = null;
      if (p.kai != null) s.kais[p.kai].projekt = null;
      s.projekte = s.projekte.filter(function (x) { return x.id !== p.id; });
      return 'Auftrag „' + p.name + '" storniert. Die Anzahlung bleibt hier, das Dock ist wieder frei.';
    }
    if (art === 'halten') {
      p.preisAenderung -= K.halteNachlass;
      p.gehalten = true;
      return p.kunde + ' bleibt, aber zum günstigeren Preis.';
    }
    if (art === 'sanierung') {
      var traegtMit = betriebsrat(s) === 'hilft';   // vor dem Kürzen prüfen, danach sinkt die Stimmung
      stammKuerzen(s, K.sanierung.stammAnteil);
      s.ruf = begrenzen(s.ruf + sanierungRuf(s, traegtMit), 0, 100);
      s.krise.linieBonus += K.sanierung.linieBonus;
      return 'Sanierung aus eigener Kraft. Ein harter Tag in der Kantine.' + (traegtMit ? ' Der Betriebsrat trägt sie mit, das schont den Ruf.' : '') + ' Die Bank erhöht die Kreditlinie.';
    }
    if (art === 'staat') {
      s.geld += K.staat.geld; s.bilanz.einnahmen += K.staat.geld;
      stammKuerzen(s, K.staat.stammAnteil);
      s.lohnFaktor += K.staat.lohnFaktor;
      s.krise.staat = true;
      s.krise.linieBonus += K.staat.linieBonus;
      s.projekte.forEach(function (x) { if (x.tempo === 'druck') x.tempo = 'normal'; });
      return 'Bund und Land steigen ein. Der Aufsichtsrat tagt jetzt mit Betriebsrat, und auf dem Konto ist wieder Luft.';
    }
    if (art === 'turku') {
      s.geld += K.turku.geld; s.bilanz.einnahmen += K.turku.geld;
      s.krise.turkuVerkauft = true;
      if (s.standorte) s.standorte.turku = null;
      return 'Turku ist verkauft. Ab jetzt ist die Werft dort ein Rivale.';
    }
    return '';
  }

  // Sieg: Woche merken (für die Bestenliste). Danach kann man im freien Spiel weitermachen.
  function siegen(s, text) {
    s.status = 'gewonnen';
    s.sieg = s.sieg || { woche: s.woche };
    log(s, text, 'gut');
  }
  function weiterspielen(s) {
    if (s.status !== 'gewonnen') return { ok: false };
    s.status = 'laeuft';
    s.frei = true;
    s.naechstesAngebot = Math.min(s.naechstesAngebot, s.woche + 1);
    log(s, 'Freies Spiel: Die Werft läuft weiter. Ab Ruf ' + D.schiffe.grosskreuzer.ruf + ' fragen Reedereien nach dem großen Kreuzfahrtschiff.', 'neu');
    return { ok: true };
  }

  function staatsanteilZurueckkaufen(s) {
    var K = D.krise;
    if (!kannHandeln(s) || !s.krise || !s.krise.staat || s.krise.zurueckgekauft) return { ok: false, grund: 'Gibt es nichts zurückzukaufen.' };
    if (s.geld < K.staat.rueckkauf) return { ok: false, grund: 'Dafür fehlt das Geld auf dem Konto.' };
    s.geld -= K.staat.rueckkauf; s.bilanz.sonstiges -= K.staat.rueckkauf;
    s.krise.zurueckgekauft = true;
    s.lohnFaktor -= K.staat.lohnFaktor;
    log(s, 'Die Anteile sind zurückgekauft. Die Fehnwerft gehört wieder dir.', 'gut');
    if (s.zielErreicht && !s.frei) siegen(s, 'Kreuzfahrtschiff abgeliefert und die Werft wieder in eigener Hand: Das ist der Sieg!');
    return { ok: true };
  }

  function annehmen(s, angebotId) {
    if (!kannHandeln(s) || s.entscheidung) return { ok: false, grund: 'Erst die offene Entscheidung treffen.' };
    var idx = -1;
    s.angebote.forEach(function (a, i) { if (a.id === angebotId) idx = i; });
    if (idx < 0) return { ok: false, grund: 'Angebot gibt es nicht mehr.' };
    var typ = s.angebote[idx].typ;
    if (!kannAnnehmen(s, typ)) return { ok: false, grund: D.schiffe[typ].grossesDock ? 'Dockhalle 2 ist schon verplant.' : 'Fertigungshalle und Docks sind voll verplant.' };

    var a = s.angebote.splice(idx, 1)[0];
    if (a.ausschreibung) {
      var R = D.ausschreibung.rivale;
      if (zufall(s) >= zuschlagChance(s, a)) {
        rivaleAendern(s, R.sieg);
        s.stats.ausschreibungVerloren = (s.stats.ausschreibungVerloren || 0) + 1;
        var text = 'Ausschreibung verloren: Die ' + R.name + ' ' + R.ort + ' baut die „' + a.name + '“ für ' + a.kunde + '.';
        log(s, text, 'schlecht');
        return [{ typ: 'hinweis', text: text }];
      }
      rivaleAendern(s, R.niederlage);
      s.stats.ausschreibungGewonnen = (s.stats.ausschreibungGewonnen || 0) + 1;
      log(s, 'Zuschlag! Die ' + R.name + ' geht bei der „' + a.name + '“ leer aus.', 'gut');
    }
    var T = D.schiffe[a.typ], p = vertragAus(s, a), extras = p.extras;
    prototypZuordnen(s, p);
    s.projekte.push(p);
    s.geld += p.anzahlung;
    s.bilanz.einnahmen += p.anzahlung;
    log(s, 'Vertrag unterschrieben: ' + T.name + ' „' + p.name + '" für ' + p.kunde + '. Anzahlung ' + euro(p.anzahlung) + '.' +
      (extras.length ? ' Sonderwünsche: ' + extras.map(function (id) { return D.extras.liste[id].name; }).join(', ') + '.' : ''), 'gut');
    s.entscheidung = { typ: 'lieferanten', projekt: p.id };
    return { ok: true };
  }

  // Auftrag, wie er aus einer Anfrage entsteht (noch ohne Lieferanten)
  function vertragAus(s, a) {
    var T = D.schiffe[a.typ], vertrag = mitExtras(a), extras = (a.gewaehlt || []).slice();
    var p = {
      id: a.id, typ: a.typ, name: a.name, kunde: a.kunde, wankelmut: a.wankelmut,
      preis: vertrag.preis, strafe: vertrag.strafe, minQualitaet: a.minQualitaet,
      start: s.woche, frist: s.woche + vertrag.fristWochen, extras: extras,
      anzahlung: Math.round(vertrag.preis * D.finanzen.anzahlung),
      phase: 'planung', tempo: 'normal', stopp: 0,
      dock: null, kai: null,   // das Dock wird erst nach dem Blockbau belegt
      preisAenderung: 0, nachlass: 0,
      arbeit: {}, qual: {}, maengel: {}, material: {},
      abnahmeOk: false, abnahmeVersuche: 0,
      probefahrtRest: 0, probefahrten: 0, nachbessern: [], ergebnis: null
    };
    Object.keys(T.arbeit).forEach(function (k) { p.arbeit[k] = { soll: T.arbeit[k], ist: 0 }; });
    extras.forEach(function (id) {
      var mehr = D.extras.liste[id].arbeit;
      Object.keys(mehr).forEach(function (k) { p.arbeit[k].soll *= 1 + mehr[k]; });
    });
    GEWERKE.forEach(function (g) { p.qual[g] = { sum: 0, menge: 0, bonus: 0 }; p.maengel[g] = 0; });
    return p;
  }

  // wahl: { stahl: 'billig', maschine: 'solide', ... }
  function lieferantenWaehlen(s, wahl) {
    var e = s.entscheidung;
    if (!e || e.typ !== 'lieferanten') return { ok: false };
    var p = projekt(s, e.projekt), T = typVon(p);
    Object.keys(T.material).forEach(function (m) {
      var L = lieferant(wahl[m]);
      var verzug = zufall(s) < L.verzugChance * (1 - wirkung(s, 'verzug')) ? ganz(s, L.verzug[0], L.verzug[1]) : 0;
      p.material[m] = {
        lieferant: L.id,
        kosten: Math.round(T.material[m].kosten * L.preis * (1 - wirkung(s, 'rabatt'))),   // Grundpreis, bei Lieferung mal Preisindex
        festIndex: L.festpreis ? s.preisIndex : null,          // Festpreis: Index vom Bestelltag gilt
        ankunft: s.woche + T.material[m].lieferzeit,
        verzug: verzug, gemeldet: false, da: false
      };
    });
    p.phase = D.ablauf[0].id;
    log(s, 'Material für die „' + p.name + '" bestellt. Jetzt heißt es warten auf den Stahl.');
    s.entscheidung = null;
    naechsteEntscheidung(s);
    return { ok: true };
  }

  // Wie viele Leute passen pro Gewerk auf die Werft? Mehr mit dem Ausbau des Sozialgebäudes.
  function maxProGewerk(s) {
    return D.personal.maxProGewerk + wirkung(s, 'plusProGewerk');
  }

  // Wie viele Leiharbeiter gibt der Markt her? Mehr mit dem Ort, weniger bei strengem Betriebsrat.
  function leihMarkt(s) {
    var n = stufe(s).leihMarkt + (s.ort || 0) * D.ort.leihMarkt;
    return betriebsrat(s) === 'streng' ? Math.floor(n * D.betriebsrat.leihAnteil) : n;
  }
  function leihFrei(s) {
    var summe = 0;
    GEWERKE.forEach(function (g) { summe += s.personal[g].leih; });
    return leihMarkt(s) - summe;
  }

  // Stimmung und Betriebsrat
  function stimmung(s) { return s.stimmung == null ? D.stimmung.start : s.stimmung; }
  function ratGrenze(s) { return D.betriebsrat.streng + wirkung(s, 'unruhe'); }   // darunter ist der Betriebsrat verärgert
  function betriebsrat(s) {
    var st = stimmung(s);
    return st < ratGrenze(s) ? 'streng' : (st >= D.betriebsrat.hilft + wirkung(s, 'unruhe') ? 'hilft' : 'normal');
  }
  function sanierungRuf(s, traegtMit) { return traegtMit ? D.betriebsrat.sanierungRuf : D.krise.sanierung.ruf; }
  function essenWahl(s) { return D.essen[s.essen] || D.essen.einfach; }
  function essenSetzen(s, art) {
    if (!D.essen[art]) return { ok: false };
    s.essen = art;
    return { ok: true };
  }
  function stimmungWoche(s, unterDruckAnteil) {
    var S = D.stimmung, vorher = betriebsrat(s);
    var ziel = S.basis + essenWahl(s).stimmung + wirkung(s, 'stimmung') - S.druck * unterDruckAnteil - S.muede * (s.muede || 0);
    s.stimmung = begrenzen(stimmung(s) + (ziel - stimmung(s)) * S.anpassung, 0, 100);
    var jetzt = betriebsrat(s);
    if (jetzt === 'streng' && vorher !== 'streng') {
      s.projekte.forEach(function (p) { if (p.tempo === 'druck') p.tempo = 'normal'; });
      log(s, 'Der Betriebsrat ist unzufrieden: keine Überstunden unter Druck mehr, weniger Leiharbeit, Entlassungen werden teurer.', 'schlecht');
    }
    if (vorher === 'streng' && jetzt !== 'streng') log(s, 'Die Stimmung erholt sich. Der Betriebsrat lenkt wieder ein.', 'gut');
    if (stimmung(s) < S.kuendigungUnter && zufall(s) < S.kuendigungChance) {
      var g = GEWERKE.filter(function (x) { return s.personal[x].stamm > 0; }).sort(function (a, b) { return s.personal[b].stamm - s.personal[a].stamm; })[0];
      if (g) {
        s.personal[g].stamm -= 1;
        log(s, 'Kündigung im ' + D.gewerke[g].name + ': Eine Stammkraft geht zur Konkurrenz. Die Stimmung ist im Keller.', 'schlecht');
      }
    }
  }

  // Wie viele Leute fehlen wegen Erschöpfung (krank)?
  function krankFaktor(s) { return (s.muede || 0) >= D.erschoepfung.krankAb ? 1 - D.erschoepfung.krankAnteil : 1; }

  // Kosten je Auftrag mitschreiben (für den Ablieferungsbericht)
  function projektKosten(p, art, betrag) {
    if (!p) return;
    p.kosten = p.kosten || { lohn: 0, material: 0, sonstiges: 0 };
    p.kosten[art] += betrag;
  }

  function personalAendern(s, g, art, delta) {
    if (!kannHandeln(s)) return { ok: false };
    var P = D.personal[art], pers = s.personal[g];
    if (delta > 0) {
      if (art === 'leih' && leihFrei(s) <= 0) return { ok: false, grund: 'Der Leiharbeitsmarkt ist leergefegt. Mehr Leiharbeiter gibt es gerade nicht, nur Stammkräfte.' };
      if (koepfe(s, g) >= maxProGewerk(s)) return { ok: false, grund: 'Mehr Leute passen nicht in die Umkleide. Abhilfe: Sozialgebäude unter „Anfragen“ bauen.' };
      pers[art] += 1;
      s.geld -= P.einstellen;
      s.bilanz.sonstiges -= P.einstellen;
    } else {
      if (pers[art] <= 0) return { ok: false };
      var kosten = P.entlassen * (art === 'stamm' && betriebsrat(s) === 'streng' ? D.betriebsrat.entlassenFaktor : 1);
      pers[art] -= 1;
      s.geld -= kosten;
      s.bilanz.sonstiges -= kosten;
      if (art === 'stamm') s.stimmung = begrenzen(stimmung(s) - D.stimmung.entlassen, 0, 100);
    }
    return { ok: true };
  }

  function kreditAufnehmen(s) {
    if (!kannHandeln(s)) return { ok: false };
    var frei = kreditLinie(s) - s.kredit;
    var betrag = Math.min(D.finanzen.kreditSchritt, frei);
    if (betrag <= 0) return { ok: false, grund: 'Die Bank sagt: Kreditlinie ausgeschöpft. Erst Aufträge, dann Geld.' };
    s.kredit += betrag;
    s.geld += betrag;
    log(s, 'Baukredit aufgenommen: ' + euro(betrag) + '. Stand ' + euro(s.kredit) + '.');
    return { ok: true };
  }

  function kreditTilgen(s) {
    if (!kannHandeln(s)) return { ok: false };
    var betrag = Math.min(D.finanzen.kreditSchritt, s.kredit, Math.max(0, s.geld));
    if (betrag <= 0) return { ok: false, grund: s.kredit ? 'Für eine Tilgung fehlt das Geld auf dem Konto.' : 'Es gibt keinen Kredit zu tilgen.' };
    s.kredit -= betrag;
    s.geld -= betrag;
    log(s, 'Baukredit getilgt: ' + euro(betrag) + '. Stand ' + euro(s.kredit) + '.');
    return { ok: true };
  }

  function tempoSetzen(s, projektId, tempo) {
    var p = projekt(s, projektId);
    if (!p || !D.tempo[tempo]) return { ok: false };
    if (tempo === 'druck' && s.krise && s.krise.staat && !s.krise.zurueckgekauft) return { ok: false, grund: 'Auflage des Staates: kein Arbeiten unter Druck.' };
    if (tempo === 'druck' && betriebsrat(s) === 'streng') return { ok: false, grund: 'Der Betriebsrat stimmt Überstunden nicht zu. Erst muss die Stimmung über ' + ratGrenze(s) + ' steigen: besseres Essen, weniger Druck.' };
    p.tempo = tempo;
    return { ok: true };
  }

  /* ---------- Ereignisse und Entscheidungen ------------------------------- */

  function ereignisDef(id) {
    for (var i = 0; i < D.ereignisListe.length; i++) if (D.ereignisListe[i].id === id) return D.ereignisListe[i];
    return null;
  }

  function ereignisAusloesen(s, id, ctx) {
    var e = { typ: 'ereignis', id: id, ctx: ctx || {} };
    var def = ereignisDef(id);
    if (def && def.beimAusloesen) wende(s, def.beimAusloesen, e.ctx);
    if (s.entscheidung) s.warteschlange.push(e);
    else s.entscheidung = e;
  }

  function naechsteEntscheidung(s) {
    while (!s.entscheidung && s.warteschlange.length) {
      var e = s.warteschlange.shift();
      // Ereignisse für bereits abgelieferte Schiffe verfallen
      if (e.ctx.projekt != null && !projekt(s, e.ctx.projekt) && e.id !== 'gewaehrleistung') continue;
      s.entscheidung = e;
    }
  }

  function platzhalter(s, ctx) {
    var w = {};
    var p = ctx.projekt != null ? projekt(s, ctx.projekt) : null;
    if (p) {
      w.schiff = p.name;
      w.kunde = p.kunde;
      w.minQ = p.minQualitaet;
      w.restWochen = Math.max(0, p.frist - s.woche);
      w.aufpreis = euro(p.preis * 0.05);
      if (ctx.material) {
        var mat = p.material[ctx.material];
        w.material = D.material[ctx.material].name;
        w.lieferant = lieferant(mat.lieferant).name;
        w.express = euro(mat.kosten * D.expressAnteil);
        w.improvisieren = euro(mat.kosten * D.improvisierenAnteil);
      }
      if (ctx.anzahl != null) {
        w.anzahl = ctx.anzahl;
        w.nachlass = euro(p.preis * 0.04 * ctx.anzahl);
        w.rufNachlass = 2 * ctx.anzahl;
      }
    }
    if (p && p.phase === 'ueberfuehrung') {
      var b = emsBedarf(s, p, s.woche), E = D.ems;
      w.tiefgang = String(tiefgang(s, p)).replace('.', ',');
      w.emsLage = (b.stufe ? 'Dafür braucht es einen Aufstau am Sperrwerk: ' + b.stufe.name + '. ' : 'Das geht ohne Aufstau. ') +
        (b.moeglich ? '' : b.grund + ' ') +
        'Wetter: ' + D.wetter.arten[s.wetter].name + '. Stau-Stunden dieses Jahr: ' + (s.emsStunden || 0) + ' von ' + E.stundenProJahr + '.';
      w.emsRisiko = Math.round(emsRisiko(s, p) * 100) + ' %';
      w.emsKosten = euro(emsKosten(s, p));
      w.emsWarten = euro(E.warten);
      var f = naechstesFenster(s, p);
      w.emsFenster = b.moeglich ? 'Ein Stau-Fenster gibt es schon jetzt, also nur eine Woche warten (' + euro(E.warten) + ').'
        : 'Nächstes Fenster: KW ' + kalender(f).kw + ' (' + (f - s.woche) + ' Wochen, ' + euro(E.warten * (f - s.woche)) + ' Bereitschaft). Die Frist läuft weiter.';
    }
    var K = D.krise;
    w.kriseWochen = K.dauer;
    w.halteNachlass = Math.round(K.halteNachlass * 100) + ' %';
    if (p) w.anzahlung = euro(p.anzahlung);
    w.sanierungStamm = Math.round(K.sanierung.stammAnteil * 100);
    w.sanierungRuf = '−' + Math.abs(sanierungRuf(s, betriebsrat(s) === 'hilft')) + (betriebsrat(s) === 'hilft' ? ' (der Betriebsrat trägt sie mit)' : '');
    w.sanierungLinie = euro(K.sanierung.linieBonus);
    w.staatAnteil = K.staat.anteil;
    w.staatGeld = euro(K.staat.geld);
    w.staatRueckkauf = euro(K.staat.rueckkauf);
    w.turkuGeld = euro(K.turku.geld);
    if (ctx.schiff) w.schiff = ctx.schiff;
    if (ctx.kunde) w.kunde = ctx.kunde;
    if (ctx.kosten != null) w.kosten = euro(ctx.kosten);
    if (ctx.wochen != null) w.wochen = ctx.wochen;
    if (ctx.gewerk) w.gewerkName = D.gewerke[ctx.gewerk].name;
    w.bonusKosten = euro(koepfeGesamt(s) * 1500);
    return w;
  }

  function fuelle(text, werte) {
    return String(text).replace(/\{(\w+)\}/g, function (m, k) { return werte[k] != null ? werte[k] : m; });
  }

  // Für die Anzeige: fertige Texte der offenen Entscheidung
  function entscheidungAnzeige(s) {
    var e = s.entscheidung;
    if (!e || e.typ !== 'ereignis') return null;
    var def = ereignisDef(e.id), w = platzhalter(s, e.ctx);
    return {
      id: e.id,
      titel: fuelle(def.titel, w),
      text: fuelle(def.text, w),
      projekt: e.ctx.projekt != null ? projekt(s, e.ctx.projekt) : null,
      optionen: def.optionen.map(function (o) { return { label: fuelle(o.label, w), desc: fuelle(o.desc, w) }; })
    };
  }

  function aktivePakete(p) {
    var i = ablaufIndex(p.phase);
    if (i >= 0) return D.ablauf[i].pakete.filter(function (k) { return !fertig(p, k); });
    switch (p.phase) {
      case 'ausruestung': return AUSRUESTUNG.filter(function (k) { return !fertig(p, k); });
      case 'nachbesserung': return p.nachbessern.filter(function (k) { return !fertig(p, k); });
      default: return [];
    }
  }

  function gewerkeAus(p, ziel) {   // 'aktiv' | 'alle' | Gewerkname
    if (ziel === 'alle') return GEWERKE.slice();
    if (ziel === 'aktiv') {
      var g = aktivePakete(p).map(function (k) { return GEWERK_VON[k]; });
      return g.length ? g.filter(function (x, i) { return g.indexOf(x) === i; }) : ['stahl'];
    }
    return [ziel];
  }

  // Effekte anwenden. Gibt den Text für das Logbuch zurück.
  function wende(s, eff, ctx) {
    var p = ctx.projekt != null ? projekt(s, ctx.projekt) : null;
    var texte = [], geldVorher = s.geld;
    if (eff.geld) { s.geld += eff.geld; s.bilanz.sonstiges += eff.geld; }
    if (eff.geldProKopf) { var b = eff.geldProKopf * koepfeGesamt(s); s.geld += b; s.bilanz.sonstiges += b; }
    if (eff.kontextGeld && ctx.kosten) { var k = eff.kontextGeld * ctx.kosten; s.geld += k; s.bilanz.sonstiges += k; }
    if (eff.ruf) s.ruf = begrenzen(s.ruf + eff.ruf, 0, 100);
    if (eff.tutorial != null) tutorialSetzen(s, eff.tutorial);
    if (eff.muede) s.muede = begrenzen((s.muede || 0) + eff.muede, 0, 100);
    if (eff.preisIndex) s.preisIndex = begrenzen(s.preisIndex + eff.preisIndex, D.materialpreis.min, D.materialpreis.max);
    if (eff.lohnFaktor) s.lohnFaktor += eff.lohnFaktor;
    if (eff.stoppAlle) s.projekte.forEach(function (x) { x.stopp = Math.max(x.stopp, eff.stoppAlle); });
    if (eff.personal && ctx.gewerk) {
      var pers = s.personal[ctx.gewerk];
      pers.stamm = Math.max(0, pers.stamm + eff.personal);
    }
    if (p) {
      var T = typVon(p);
      if (eff.stopp) p.stopp = Math.max(p.stopp, eff.stopp);
      if (eff.preisAnteil) p.preisAenderung += eff.preisAnteil;
      if (eff.frist) p.frist += eff.frist;
      if (eff.abnahmeOk) p.abnahmeOk = true;
      if (eff.maengelWeg) p.maengel[eff.maengelWeg] = 0;
      if (eff.mehrarbeit) Object.keys(eff.mehrarbeit).forEach(function (key) {
        var pakete = key === 'aktiv' ? aktivePakete(p) : [key];
        pakete.forEach(function (pk) {
          var a = p.arbeit[pk];
          a.soll = Math.max(a.ist, a.soll + T.arbeit[pk] * eff.mehrarbeit[key]);
        });
      });
      if (eff.qualitaet) Object.keys(eff.qualitaet).forEach(function (z) {
        gewerkeAus(p, z).forEach(function (g) { p.qual[g].bonus += eff.qualitaet[z]; });
      });
      if (eff.maengel) Object.keys(eff.maengel).forEach(function (z) {
        gewerkeAus(p, z).forEach(function (g) { p.maengel[g] += eff.maengel[z]; });
      });
      if (eff.materialAufschlag) Object.keys(eff.materialAufschlag).forEach(function (m) {
        if (p.material[m] && !p.material[m].da) p.material[m].kosten = Math.round(p.material[m].kosten * (1 + eff.materialAufschlag[m]));
      });
      if (eff.expressLieferung && ctx.material) {
        var mat = p.material[ctx.material];
        var extra = Math.round(mat.kosten * D.expressAnteil);
        s.geld -= extra; s.bilanz.sonstiges -= extra;
        mat.ankunft = s.woche + 1;
      }
      if (eff.improvisieren && ctx.material) {
        var mi = p.material[ctx.material];
        mi.kosten = Math.round(mi.kosten * D.improvisierenAnteil);
        mi.ankunft = s.woche;
        mi.verzug = 0;
        materialAnnehmen(s, p, ctx.material);
        p.qual[ctx.material].bonus -= 8;
        p.maengel[ctx.material] += 2;
      }
      if (eff.wennMaengel) {
        var summe = 0;
        GEWERKE.forEach(function (g) { summe += p.maengel[g]; });
        texte.push(wende(s, summe > 0 ? eff.wennMaengel.ja : eff.wennMaengel.nein, ctx));
      }
    }
    if (eff.chance) {
      var c = eff.chance;
      var pr = c.p + (c.rufBonus ? (s.ruf - 30) * D.ruf.rufBonusChance : 0);
      texte.push(wende(s, zufall(s) < pr ? c.ja : c.nein, ctx));
    }
    if (eff.spezial && !p && ['sanierung', 'staat', 'turku'].indexOf(eff.spezial) >= 0) texte.push(kriseSpezial(s, null, eff.spezial));
    if (eff.spezial && p) {
      texte.push(spezial(s, p, eff.spezial, ctx));
      if (eff.spezial === 'emsJetzt' && ctx.signale) ctx.signale.push({ typ: 'probefahrtStart', projekt: p.id });
      if (eff.spezial === 'emsSteuern' && ctx.signale) ctx.signale.push({ typ: 'emsFahrt', projekt: p.id });
    }
    if (eff.text) texte.unshift(eff.text);
    if (p && projekt(s, p.id)) projektKosten(p, 'sonstiges', geldVorher - s.geld);
    return texte.filter(Boolean).join(' ');
  }

  function entscheiden(s, index) {
    var e = s.entscheidung;
    if (!e || e.typ !== 'ereignis') return [];
    var def = ereignisDef(e.id);
    var opt = def.optionen[index];
    if (!opt) return [];
    var signale = [];
    var ctx = Object.assign({ signale: signale }, e.ctx);
    s.entscheidung = null;
    var text = wende(s, opt.effekt || {}, ctx);
    if (text) log(s, text, 'entscheidung');
    zielePruefen(s, signale);
    pleitePruefen(s);
    naechsteEntscheidung(s);
    return signale;
  }

  /* ---------- Probefahrt und Ablieferung --------------------------------- */

  function probefahrtAuswerten(s, p, signale) {
    var Q = D.qualitaet;
    p.probefahrten += 1;
    var malus = p.prototyp && p.probefahrten === 1 ? D.forschung.prototypMalus : 0;   // neue Technik, erste Fahrt
    p.ergebnis = GEWERKE.map(function (g) {
      var q = qualitaet(p, g);
      var wert = q - p.maengel[g] * Q.mangelGewicht - malus - (p.probefahrten === 1 ? extraRisiko(p, g) : 0) +
        zwischen(s, -Q.probefahrtStreuung, Q.probefahrtStreuung);
      var ok = wert >= p.minQualitaet;
      var texte = D.probefahrtTexte[g];
      return { gewerk: g, qualitaet: Math.round(q), wert: Math.round(wert), ok: ok, text: waehle(s, ok ? texte.gut : texte.schlecht) };
    });
    var fehler = p.ergebnis.filter(function (b) { return !b.ok; }).length;
    signale.push({ typ: 'probefahrtEnde', projekt: p.id, fehler: fehler });
    if (fehler === 0) {
      log(s, 'Probefahrt der „' + p.name + '" bestanden.' + (malus ? ' Der Prototyp hat sich bewährt.' : ''), 'gut');
      ereignisAusloesen(s, 'probefahrt_ok', { projekt: p.id });
    } else {
      log(s, 'Probefahrt der „' + p.name + '": ' + fehler + ' System(e) durchgefallen.', 'schlecht');
      ereignisAusloesen(s, 'probefahrt_mangel', { projekt: p.id, anzahl: fehler });
    }
  }

  function spezial(s, p, art, ctx) {
    if (art.indexOf('ems') === 0) return emsSpezial(s, p, art);
    if (['storno', 'halten'].indexOf(art) >= 0) return kriseSpezial(s, p, art);
    var Q = D.qualitaet;
    var durchgefallen = (p.ergebnis || []).filter(function (b) { return !b.ok; });
    if (art === 'nachbessern') {
      var T = typVon(p);
      p.nachbessern = [];
      durchgefallen.forEach(function (b) {
        var paket = NACHBESSER_PAKET[b.gewerk];
        p.arbeit[paket].soll += T.arbeit[paket] * Q.nachbesserungAnteil;
        p.nachbessern.push(paket);
        p.maengel[b.gewerk] = 0;
        p.qual[b.gewerk].sum *= 0.5;     // neue, gezielte Arbeit zählt stärker
        p.qual[b.gewerk].menge *= 0.5;
        p.qual[b.gewerk].bonus += Q.nachbesserungBonus;
      });
      p.phase = 'nachbesserung';
      ctx.signale.push({ typ: 'nachbesserung', projekt: p.id });
      return 'Die „' + p.name + '" geht zurück an den Kai. Nachbessern ist auch eine Art Fortschritt.';
    }
    if (art === 'nachlass') {
      p.nachlass = 0.04 * durchgefallen.length;
      s.ruf = begrenzen(s.ruf - 2 * durchgefallen.length, 0, 100);
      return abliefern(s, p, ctx.signale);
    }
    if (art === 'schweigen') {
      s.ruf = begrenzen(s.ruf - durchgefallen.length, 0, 100);
      durchgefallen.forEach(function () {
        if (zufall(s) < Q.schweigenChance) {
          s.gewaehrleistungen.push({ woche: s.woche + ganz(s, 4, 12), schiff: p.name, kunde: p.kunde,
            kosten: Math.round(p.preis * Q.schweigenAnteil), ruf: -4 });
        }
      });
      return abliefern(s, p, ctx.signale);
    }
    if (art === 'abliefern') return abliefern(s, p, ctx.signale);
    return '';
  }

  function abliefern(s, p, signale) {
    var T = typVon(p), R = D.ruf, Q = D.qualitaet;
    var verspaetung = Math.max(0, s.woche - p.frist);
    var strafe = Math.min(verspaetung * p.strafe, p.preis * T.maxStrafeAnteil);
    var endpreis = p.preis * (1 + p.preisAenderung) * (1 - p.nachlass);
    var zahlung = Math.round(endpreis - p.anzahlung - strafe);
    s.geld += zahlung;
    s.bilanz.einnahmen += zahlung;

    var ruf = R.abgeliefert + (verspaetung === 0 ? R.puenktlich : Math.max(R.maxVerspaetung, verspaetung * R.proWocheVerspaetet));
    var schnitt = 0;
    GEWERKE.forEach(function (g) { schnitt += qualitaet(p, g) / GEWERKE.length; });
    if (schnitt >= R.qualitaetGutAb) ruf += R.qualitaetGut;
    if (T.rufFaktor) ruf = Math.round(ruf * T.rufFaktor);   // kleines Schiff: weniger Ruf, im Guten wie im Schlechten
    s.ruf = begrenzen(s.ruf + ruf, 0, 100);

    // Verdeckte Mängel, die keiner gefunden hat, kommen manchmal wieder
    GEWERKE.forEach(function (g) {
      for (var i = 0; i < p.maengel[g]; i++) {
        if (zufall(s) < Q.gewaehrleistungChance) {
          s.gewaehrleistungen.push({ woche: s.woche + ganz(s, 6, 20), schiff: p.name, kunde: p.kunde,
            kosten: Math.round(p.preis * Q.gewaehrleistungAnteil), ruf: -2 });
        }
      }
    });

    kundeBewerten(s, p, verspaetung, schnitt);
    s.stats.abgeliefert += 1;
    if (verspaetung === 0) s.stats.puenktlich = (s.stats.puenktlich || 0) + 1;
    s.stats.besteQualitaet = Math.max(s.stats.besteQualitaet || 0, schnitt);
    s.stats.typen = s.stats.typen || {};
    s.stats.typen[p.typ] = (s.stats.typen[p.typ] || 0) + 1;
    s.stats.umsatz += endpreis - strafe;
    s.stats.verspaetungWochen += verspaetung;
    if (p.kai != null) s.kais[p.kai].projekt = null;
    if (p.dock != null) s.docks[p.dock].projekt = null;
    s.projekte = s.projekte.filter(function (x) { return x.id !== p.id; });
    var k = p.kosten || { lohn: 0, material: 0, sonstiges: 0 };
    var qualitaeten = {};
    GEWERKE.forEach(function (g) { qualitaeten[g] = p.qual[g].menge ? Math.round(qualitaet(p, g)) : null; });
    s.bericht = {
      name: p.name, typ: p.typ, kunde: p.kunde, preis: p.preis, endpreis: Math.round(endpreis), strafe: Math.round(strafe),
      einnahmen: Math.round(endpreis - strafe), kosten: { lohn: Math.round(k.lohn), material: Math.round(k.material), sonstiges: Math.round(k.sonstiges) },
      bauzeit: s.woche - p.start, fristWochen: p.frist - p.start, verspaetung: verspaetung, ruf: ruf,
      qualitaet: qualitaeten, minQualitaet: p.minQualitaet
    };
    // Werftchronik: jedes abgelieferte Schiff mit den wichtigsten Zahlen
    (s.chronik = s.chronik || []).push({ name: p.name, typ: p.typ, kunde: p.kunde, woche: s.woche, bauzeit: s.woche - p.start,
      verspaetung: verspaetung, qualitaet: Math.round(schnitt), q: qualitaeten, prototyp: p.prototyp || null, extras: p.extras || [],
      gewinn: Math.round(endpreis - strafe - k.lohn - k.material - k.sonstiges) });
    if (signale) signale.push({ typ: 'ablieferung', projekt: p.id, typSchiff: p.typ, name: p.name, zahlung: zahlung });

    if (s.frei) {
      if (p.typ === 'grosskreuzer') log(s, 'Das große Kreuzfahrtschiff ist abgeliefert. In Papenburg hängen sie Fähnchen raus.', 'gut');
    } else if (p.typ === D.zielSchiff && s.krise && s.krise.staat && !s.krise.zurueckgekauft) {
      s.zielErreicht = true;
      log(s, 'Das Kreuzfahrtschiff ist abgeliefert! Aber noch gehören dem Staat ' + D.krise.staat.anteil + ' %. Kauf die Anteile zurück, dann ist der Sieg deiner.', 'gut');
    } else if (p.typ === D.zielSchiff) {
      siegen(s, 'Das Kreuzfahrtschiff ist abgeliefert. Die Werft ist eine Legende. Zumindest im Hafenbüro.');
    }
    var text = '„' + p.name + '" abgeliefert. Schlusszahlung ' + euro(zahlung);
    if (verspaetung > 0) text += ' (nach ' + verspaetung + ' Wochen Verspätung, Strafe ' + euro(strafe) + ')';
    text += '. Ruf ' + (ruf >= 0 ? '+' : '') + ruf + '.';
    return text;
  }

  /* ---------- Der Wochentakt -------------------------------------------- */

  function wetterWuerfeln(s) {
    var W = D.wetter;
    if (zufall(s) < W.bleibChance) return;
    var kw = kalender(s.woche).kw;
    var winter = kw >= W.winterWochen[0] || kw <= W.winterWochen[1];
    var tabelle = winter ? W.winter : W.sommer;
    s.wetter = gewichtet(s, Object.keys(tabelle).map(function (k) { return { wert: k, gewicht: tabelle[k] }; }));
  }

  function materialAnnehmen(s, p, m) {
    var mat = p.material[m];
    mat.da = true;
    var index = mat.festIndex != null ? mat.festIndex : s.preisIndex;
    // Stahl zum Tagespreis kommt zuerst aus dem eigenen Vorrat (schon bezahlt, zum damaligen Preis)
    var v = s.vorrat, ausVorrat = m === 'stahl' && mat.festIndex == null && v ? Math.min(v.menge, mat.kosten) : 0;
    if (ausVorrat) v.menge -= ausVorrat;
    var zahlen = Math.round((mat.kosten - ausVorrat) * index);
    mat.bezahlt = zahlen + Math.round(ausVorrat * (ausVorrat ? v.index : 0));
    s.geld -= zahlen;
    s.bilanz.material -= zahlen;
    projektKosten(p, 'material', mat.bezahlt);
    if (zufall(s) < lieferant(mat.lieferant).mangelChance) p.maengel[m] += 1;   // merkt keiner. Noch nicht.
    log(s, D.material[m].name + ' für die „' + p.name + '" geliefert (' + euro(mat.bezahlt) +
      (mat.festIndex != null ? ', Festpreis' : ', Tagespreis') + (ausVorrat ? ', davon ' + euro(ausVorrat * v.index) + ' aus dem Vorrat' : '') + ').');
  }

  // Verspätete Lieferung: gefragt wird nur, wenn sie den Termin gefährdet (Prognose nicht mehr grün), sonst nur Logbuch und Einblendung
  function lieferungen(s, signale) {
    s.projekte.forEach(function (p) {
      Object.keys(p.material).forEach(function (m) {
        var mat = p.material[m];
        if (mat.da || s.woche < mat.ankunft) return;
        if (mat.verzug > 0 && !mat.gemeldet) {
          mat.gemeldet = true;
          mat.ankunft += mat.verzug;
          if (termine(s)[p.id].stufe === 'gut') {
            var text = lieferant(mat.lieferant).name + ' liefert „' + D.material[m].name + '" für die „' + p.name + '" ' + mat.verzug +
              (mat.verzug === 1 ? ' Woche' : ' Wochen') + ' später. Der Termin hält trotzdem.';
            log(s, text, 'schlecht');
            signale.push({ typ: 'hinweis', text: text });
            return;
          }
          ereignisAusloesen(s, 'lieferverzug', { projekt: p.id, material: m, wochen: mat.verzug });
          return;
        }
        materialAnnehmen(s, p, m);
      });
    });
  }

  function kannArbeiten(p, paket) {
    if (fertig(p, paket)) return false;
    var m = MATERIAL_VON[paket];
    if (!p.material[m] || !p.material[m].da) return false;
    if (paket === 'technik' && p.phase === 'ausruestung' && p.arbeit.elektro.ist < p.arbeit.elektro.soll * 0.5) return false;
    if (p.modulFehlt && p.modulFehlt[paket]) return false;   // Modul der Partnerwerft noch unterwegs
    return true;
  }

  // Verteilt die Leute auf die Projekte (ältestes zuerst) und lässt sie arbeiten.
  // Mann-Wochen, die ein Kopf des Gewerks in einer Woche an diesem Paket schafft (ohne Zufall)
  function kopfLeistung(s, g, paket, tempoId) {
    var P = D.personal, pers = s.personal[g], n = pers.stamm + pers.leih;
    var leih = n ? pers.leih / n : 0, meister = meisterAktiv(s, g) ? 1 : 0;
    return ((1 - leih) * P.stamm.leistung + leih * P.leih.leistung) * D.tempo[tempoId].leistung * (1 - (s.muede || 0) * D.erschoepfung.leistung) *
      (1 + wirkung(s, 'leistung', paket) + meister * D.meister.leistung + azubiHilfe(s, g)) * (1 + (stimmung(s) - 50) * D.stimmung.leistung);
  }

  // Terminprognose: spielt den Bau aller Schiffe ohne Zufall mit der heutigen Belegschaft durch
  // (älteste zuerst, wie arbeitsWoche; Abnahme und Probefahrt gelten als bestanden).
  // Gewerke, die gerade Arbeit haben, rechnen mit der heutigen Zahl an Leuten. Gewerke ohne Arbeit stellen ein,
  // sobald ihr Teil dran ist (so viele, wie die Pakete brauchen, höchstens bis zur Umkleide-Grenze).
  // Ergebnis je Auftrag-ID: { ende: Woche der Ablieferung oder null, puffer: Frist − ende, stufe: 'gut' | 'knapp' | 'spaet', engpass }
  function termine(s) {
    var Z = D.termin, kf = krankFaktor(s), cache = {}, ergebnis = {}, jetzt = bedarf(s), spaeter = {};
    var docks = s.docks.map(function (d) { return d.projekt; });
    var sim = s.projekte.map(function (p) {
      var a = {};
      Object.keys(p.arbeit).forEach(function (k) { a[k] = { soll: p.arbeit[k].soll, ist: p.arbeit[k].ist }; });
      return { p: p, T: typVon(p), phase: p.phase === 'planung' ? D.ablauf[0].id : p.phase, arbeit: a, stopp: p.stopp, dock: p.dock,
        rest: p.probefahrtRest, emsAb: p.emsAb, ende: null, grund: {} };
    });
    function fertigSim(x, k) { return x.arbeit[k].ist >= x.arbeit[k].soll - 1e-6; }
    function aktiv(x) {
      var i = ablaufIndex(x.phase);
      if (i >= 0) return D.ablauf[i].pakete;
      if (x.phase === 'ausruestung') return AUSRUESTUNG;
      return x.phase === 'nachbesserung' ? x.p.nachbessern : [];
    }
    function materialDa(x, paket, w) {
      var m = MATERIAL_VON[paket], mat = x.p.material[m];
      if (!mat) return w >= s.woche + 1 + x.T.material[m].lieferzeit;   // noch nicht bestellt
      var modul = Object.keys(x.p.partner || {}).filter(function (id) { return D.partner[id].paket === paket && w < x.p.partner[id].ankunft; });
      return (mat.da || w >= mat.ankunft) && !modul.length;
    }
    function zaehlen(x, grund) { x.grund[grund] = (x.grund[grund] || 0) + 1; }
    for (var w = s.woche + 1; w <= s.woche + Z.horizont && sim.some(function (x) { return x.ende == null; }); w++) {
      var frei = {}, braucht = {};
      sim.forEach(function (x) {
        if (x.ende == null && !(x.stopp > 0)) aktiv(x).forEach(function (k) { var g = GEWERK_VON[k]; braucht[g] = (braucht[g] || 0) + x.T.maxPersonal[k]; });
      });
      GEWERKE.forEach(function (g) {
        if (!jetzt[g]) spaeter[g] = Math.min(maxProGewerk(s), Math.max(spaeter[g] || 0, braucht[g] || 0));
        frei[g] = Math.floor(Math.max(koepfe(s, g), spaeter[g] || 0) * kf);
      });
      sim.forEach(function (x) {
        if (x.ende != null) return;
        if (x.stopp > 0) { x.stopp -= 1; zaehlen(x, 'stopp'); return; }
        aktiv(x).forEach(function (paket) {
          if (fertigSim(x, paket)) return;
          if (!materialDa(x, paket, w)) { zaehlen(x, 'material'); return; }
          if (paket === 'technik' && x.phase === 'ausruestung' && x.arbeit.elektro.ist < x.arbeit.elektro.soll * 0.5) return;
          var g = GEWERK_VON[paket], max = x.T.maxPersonal[paket], n = Math.min(max, frei[g]);
          var nebenbei = ablaufIndex(x.phase) >= 0 && paket !== aktiv(x)[0];   // z. B. Leitungen: halten die Phase nicht auf
          if (n < max && !nebenbei) zaehlen(x, 'leute:' + g);
          if (n <= 0) return;
          frei[g] -= n;
          var key = g + paket + x.p.tempo;
          if (cache[key] == null) cache[key] = kopfLeistung(s, g, paket, x.p.tempo);
          var a = x.arbeit[paket];
          a.ist = Math.min(a.soll, a.ist + n * cache[key]);
        });
      });
      sim.forEach(function (x) {   // Phasenwechsel wie in phasenPruefen
        if (x.ende != null) return;
        var i = ablaufIndex(x.phase), phase = D.ablauf[i];
        if (phase && phase.id !== 'dock' && fertigSim(x, phase.pakete[0])) {
          phase.pakete.slice(1).forEach(function (k) {
            var rest = x.arbeit[k].soll - x.arbeit[k].ist;
            if (rest <= 0) return;
            x.arbeit[k].soll = x.arbeit[k].ist;
            if (k === 'leitungen') x.arbeit.elektro.soll += Math.round(rest * D.leitungenNachholFaktor);
          });
          var naechste = D.ablauf[i + 1];
          if (naechste.id === 'dock' && x.dock == null) {
            var gross = x.T.grossesDock, d = -1;
            s.docks.forEach(function (dk, j) { if (d < 0 && docks[j] === null && (!gross || dk.gross)) d = j; });
            if (d < 0) { zaehlen(x, 'dock'); return; }
            x.dock = d; docks[d] = x.p.id;
          }
          x.phase = naechste.id;
        } else if (x.phase === 'dock' && fertigSim(x, 'dock')) {
          docks[x.dock] = null; x.dock = null;
          x.phase = 'ausruestung';
        } else if (x.phase === 'ausruestung' && AUSRUESTUNG.every(function (k) { return fertigSim(x, k); })) {
          x.phase = 'ueberfuehrung'; x.emsAb = w;
        } else if (x.phase === 'ueberfuehrung' && (x.emsAb == null || w >= x.emsAb)) {
          if (emsBedarf(s, x.p, w).moeglich) { x.phase = 'probefahrt'; x.rest = x.T.probefahrtWochen; }
          else { x.emsAb = w + 1; zaehlen(x, 'ems'); }
        } else if (x.phase === 'nachbesserung' && x.p.nachbessern.every(function (k) { return fertigSim(x, k); })) {
          x.phase = 'probefahrt'; x.rest = 1;
        } else if (x.phase === 'probefahrt') {
          x.rest -= 1;
          if (x.rest <= 0) x.ende = w;
        }
      });
    }
    sim.forEach(function (x) {
      var puffer = x.ende == null ? null : x.p.frist - x.ende, engpass = null, meist = 0;
      Object.keys(x.grund).forEach(function (k) { if (x.grund[k] > meist) { meist = x.grund[k]; engpass = k; } });
      ergebnis[x.p.id] = { ende: x.ende, puffer: puffer, engpass: engpass,
        stufe: puffer == null || puffer < 0 ? 'spaet' : (puffer < Z.knapp ? 'knapp' : 'gut') };
    });
    return ergebnis;
  }

  // Prognose für eine Anfrage: als wäre sie heute angenommen (mit den gewählten Sonderwünschen)
  function angebotTermin(s, a) {
    var probe = Object.assign({}, s, { projekte: s.projekte.concat([vertragAus(s, a)]) });
    return termine(probe)[a.id];
  }

  function arbeitsWoche(s) {
    var Q = D.qualitaet, P = D.personal;
    var frei = {}, druck = {};
    s.einsatz = {};
    var E = D.erschoepfung, muede = s.muede || 0, kf = krankFaktor(s);
    GEWERKE.forEach(function (g) { frei[g] = Math.floor(koepfe(s, g) * kf); druck[g] = 0; s.einsatz[g] = 0; });
    var sorgfalt = 0;

    s.projekte.forEach(function (p) {
      p.wartetAuf = [];
      p.einsatz = {};
      if (p.stopp > 0) { p.stopp -= 1; p.gestoppt = true; return; }
      p.gestoppt = false;
      var T = typVon(p), tempo = D.tempo[p.tempo];
      if (p.tempo === 'sorgfaeltig' && aktivePakete(p).length) sorgfalt += 1;
      aktivePakete(p).forEach(function (paket) {
        if (!kannArbeiten(p, paket)) {
          if (!fertig(p, paket)) p.wartetAuf.push(paket);
          return;
        }
        var g = GEWERK_VON[paket];
        var n = Math.min(T.maxPersonal[paket], frei[g]);
        if (n <= 0) { p.wartetAuf.push(paket); return; }
        frei[g] -= n;
        s.einsatz[g] += n;
        p.einsatz[g] = (p.einsatz[g] || 0) + n;
        if (p.tempo === 'druck') druck[g] += n;

        var pers = s.personal[g];
        var leihAnteil = pers.leih / (pers.stamm + pers.leih);
        // Papenburg baut in überdachten Hallen: Das Wetter bremst hier nicht.
        var meister = meisterAktiv(s, g) ? 1 : 0;
        var leistung = n * kopfLeistung(s, g, paket, p.tempo);
        var a = p.arbeit[paket];
        a.ist = Math.min(a.soll, a.ist + leistung);

        var mat = p.material[MATERIAL_VON[paket]];
        var probe = Q.basis + leihAnteil * P.leih.qualitaet + tempo.qualitaet +
          lieferant(mat.lieferant).qualitaet - muede * E.qualitaet + wirkung(s, 'qualitaet', paket) + meister * D.meister.qualitaet +
          eigeneQualitaet(s, g) + zwischen(s, -Q.streuung, Q.streuung);
        probe = begrenzen(probe, 0, 100);
        p.qual[g].sum += probe * leistung;
        p.qual[g].menge += leistung;
        if (zufall(s) < Q.mangelBasis + Math.max(0, 70 - probe) * Q.mangelSteigung) p.maengel[g] += 1;
      });
    });
    reparaturArbeit(s, frei);
    // Erschöpfung: steigt mit dem Anteil der Leute unter Druck, sinkt sonst langsam
    var eingesetzt = 0, unterDruck = 0;
    GEWERKE.forEach(function (g) { eingesetzt += s.einsatz[g]; unterDruck += druck[g]; });
    var vorher = muede;
    if (unterDruck > 0) muede += E.plusDruck * stufe(s).erschoepfung * unterDruck / eingesetzt;
    else muede -= E.erholung + E.erholungSorgfalt * sorgfalt + wirkung(s, 'erholung') + essenWahl(s).erholung;
    s.muede = begrenzen(muede, 0, 100);
    stimmungWoche(s, eingesetzt ? unterDruck / eingesetzt : 0);
    if (vorher < E.krankAb && s.muede >= E.krankAb) log(s, 'Die Leute sind erschöpft. Erste Krankmeldungen: ein Viertel der Belegschaft fehlt, bis wieder normal gearbeitet wird.', 'schlecht');
    if (vorher >= E.krankAb && s.muede < E.krankAb) log(s, 'Die Belegschaft hat sich erholt. Alle wieder an Bord.', 'gut');
    return druck;
  }

  function kostenWoche(s, druck) {
    var P = D.personal, lohn = 0;
    GEWERKE.forEach(function (g) {
      var pers = s.personal[g];
      var summe = pers.stamm * P.stamm.lohn + pers.leih * P.leih.lohn;
      var n = pers.stamm + pers.leih;
      var zuschlag = n > 0 ? druck[g] * (summe / n) * (D.tempo.druck.lohn - 1) : 0;   // Überstundenzuschlag
      lohn += summe + zuschlag;
      s.projekte.forEach(function (p) {
        var e = p.einsatz && p.einsatz[g];
        if (e && n > 0) projektKosten(p, 'lohn', Math.round((summe * e / n + (p.tempo === 'druck' ? zuschlag * e / Math.max(1, druck[g]) : 0)) * s.lohnFaktor * stufe(s).lohn));
      });
    });
    lohn = Math.round(lohn * s.lohnFaktor * stufe(s).lohn);
    var fix = fixProWoche(s);
    var zinsen = Math.round(s.kredit * D.finanzen.kreditZinsProWoche * (1 - wirkung(s, 'zins'))) +
      (s.geld < 0 ? Math.round(-s.geld * D.finanzen.dispoZinsProWoche) : 0);
    s.geld -= lohn + fix + zinsen;
    s.bilanz.lohn -= lohn;
    s.bilanz.fix -= fix;
    s.bilanz.zinsen -= zinsen;
  }

  function phasenPruefen(s, signale) {
    s.projekte.slice().forEach(function (p) {
      var T = typVon(p);
      var i = ablaufIndex(p.phase);
      var phase = D.ablauf[i];
      // Vorfertigung: Phase ist fertig, wenn ihr Hauptpaket (das erste) fertig ist
      if (phase && phase.id !== 'dock' && fertig(p, phase.pakete[0])) {
        phase.pakete.slice(1).forEach(function (k) {
          if (fertig(p, k)) return;
          var rest = p.arbeit[k].soll - p.arbeit[k].ist;
          p.arbeit[k].soll = p.arbeit[k].ist;
          if (k === 'leitungen') {
            var nachholen = Math.round(rest * D.leitungenNachholFaktor);
            p.arbeit.elektro.soll += nachholen;
            log(s, 'Leitungen der „' + p.name + '" nicht fertig: ' + nachholen + ' MW Elektro müssen später im geschlossenen Rumpf nachgeholt werden.', 'schlecht');
          }
        });
        var naechste = D.ablauf[i + 1];
        if (naechste.id === 'dock' && p.dock == null) {
          var d = freiesDock(s, p.typ);
          if (d < 0) {
            if (!p.wartetAufDock) log(s, 'Die Blöcke der „' + p.name + '" sind fertig, aber das Dock ist noch belegt. Sie warten im Blocklager.');
            p.wartetAufDock = true;
            return;
          }
          p.wartetAufDock = false;
          p.dock = d;
          s.docks[d].projekt = p.id;
        }
        p.phase = naechste.id;
        signale.push({ typ: 'phaseFertig', projekt: p.id, phase: phase.id });
        log(s, phase.name + ' der „' + p.name + '" fertig. Weiter mit: ' + D.phasen[naechste.id] + '.');
      } else if (p.phase === 'dock' && fertig(p, 'dock')) {
        if (!p.abnahmeOk) {
          var A = D.abnahme;
          p.abnahmeVersuche += 1;
          var chance = p.maengel.stahl * A.chanceProMangel + (qualitaet(p, 'stahl') < p.minQualitaet ? A.chanceUnterMinimum : 0);
          chance = Math.min(A.maxChance, chance) / p.abnahmeVersuche * (1 - wirkung(s, 'abnahme'));
          if (zufall(s) < chance) {
            if (!(s.entscheidung && s.entscheidung.id === 'abnahme')) ereignisAusloesen(s, 'abnahme', { projekt: p.id });
            return;
          }
          p.abnahmeOk = true;
          log(s, 'Klassenabnahme der „' + p.name + '" bestanden. Der Gutachter hat sogar genickt.', 'gut');
        }
        var kai = freierKai(s);
        if (kai < 0) { p.wartetAufKai = true; return; }
        p.wartetAufKai = false;
        var ausDock = p.dock;
        s.docks[p.dock].projekt = null;
        p.dock = null;
        p.kai = kai;
        s.kais[kai].projekt = p.id;
        p.phase = 'ausruestung';
        signale.push({ typ: 'stapellauf', projekt: p.id, dock: ausDock });
        if (wirkung(s, 'besucher')) {   // Publikum am Deich
          s.ruf = begrenzen(s.ruf + wirkung(s, 'ausdockRuf'), 0, 100);
          zufriedenAendern(s, p.kunde, wirkung(s, 'ausdockKunde'));
          log(s, 'Hunderte Zuschauer stehen am Deich und winken. ' + p.kunde + ' ist sichtlich stolz.', 'gut');
        }
        log(s, 'Ausdocken der „' + p.name + '"! Das Dock wird geflutet, das Schiff schwimmt auf und verlässt die Halle Richtung Ausrüstungspier.', 'gut');
      } else if (p.phase === 'ausruestung' && AUSRUESTUNG.every(function (k) { return fertig(p, k); })) {
        p.phase = 'ueberfuehrung';
        p.emsAb = s.woche;
        log(s, 'Die „' + p.name + '" ist fertig ausgerüstet. Jetzt die Emsüberführung planen.');
      } else if (p.phase === 'ueberfuehrung' && p.emsAb != null && s.woche >= p.emsAb) {
        p.emsAb = null;
        ereignisAusloesen(s, 'ems', { projekt: p.id });
      } else if (p.phase === 'nachbesserung' && p.nachbessern.every(function (k) { return fertig(p, k); })) {
        p.phase = 'probefahrt';
        p.probefahrtRest = 1;
        signale.push({ typ: 'probefahrtStart', projekt: p.id });
        log(s, 'Nachbesserung der „' + p.name + '" erledigt. Zweiter Versuch auf See.');
      } else if (p.phase === 'probefahrt') {
        p.probefahrtRest -= 1;
        if (p.probefahrtRest <= 0) probefahrtAuswerten(s, p, signale);
      }
    });
  }

  function bedingungErfuellt(s, wann) {
    // Gibt {projekt, gewerk} zurück, wenn das Ereignis passt, sonst null.
    wann = wann || {};
    if (wann.minWoche && s.woche < wann.minWoche) return null;
    if (wann.wetter && wann.wetter.indexOf(s.wetter) < 0) return null;
    var ergebnis = {};
    if (wann.minStamm) {
      var best = null;
      GEWERKE.forEach(function (g) { if (s.personal[g].stamm >= wann.minStamm && (!best || s.personal[g].stamm > s.personal[best].stamm)) best = g; });
      if (!best) return null;
      ergebnis.gewerk = best;
    }
    if (wann.phase || wann.materialOffen) {
      var passend = s.projekte.filter(function (p) {
        if (p.stopp > 0) return false;
        if (wann.phase && wann.phase.indexOf(p.phase) < 0) return false;
        if (wann.materialOffen && !(p.material[wann.materialOffen] && !p.material[wann.materialOffen].da)) return false;
        if (wann.minFortschritt) {
          var soll = 0, ist = 0;
          AUSRUESTUNG.forEach(function (k) { soll += p.arbeit[k].soll; ist += p.arbeit[k].ist; });
          if (ist / soll < wann.minFortschritt) return false;
        }
        if (wann.wankelmut && zufall(s) > p.wankelmut) return false;
        return true;
      });
      if (!passend.length) return null;
      ergebnis.projekt = waehle(s, passend).id;
    }
    return ergebnis;
  }

  function zufallsEreignis(s) {
    if (s.ereignisPause > 0) { s.ereignisPause -= 1; return; }
    if (zufall(s) > D.ereignisse.chanceProWoche * stufe(s).ereignis * (1 - wirkung(s, 'ereignisse'))) return;
    var kandidaten = [];
    D.ereignisListe.forEach(function (def) {
      if (!def.zufall) return;
      var ctx = bedingungErfuellt(s, def.wann);
      var gewicht = (def.gewicht || 1) * Math.max(0, 1 - wirkung(s, 'seltener', def.id));
      if (ctx && gewicht > 0) kandidaten.push({ wert: { def: def, ctx: ctx }, gewicht: gewicht });
    });
    if (!kandidaten.length) return;
    var wahl = gewichtet(s, kandidaten);
    ereignisAusloesen(s, wahl.def.id, wahl.ctx);
    s.ereignisPause = D.ereignisse.pause;
  }

  function gewaehrleistungenPruefen(s) {
    s.gewaehrleistungen = s.gewaehrleistungen.filter(function (g) {
      if (s.woche < g.woche) return true;
      ereignisAusloesen(s, 'gewaehrleistung', { schiff: g.schiff, kunde: g.kunde, kosten: g.kosten });
      zufriedenAendern(s, g.kunde, D.reedereien.gewaehrleistung);
      s.ruf = begrenzen(s.ruf + g.ruf, 0, 100);
      return false;
    });
  }

  function pleitePruefen(s) {
    if (s.status !== 'laeuft' || s.geld >= -dispoRahmen(s)) return;
    // Notkredit: Die Bank gleicht das Konto aus, solange die Kreditlinie reicht. Kostet Ruf.
    var noetig = Math.ceil(-s.geld / D.finanzen.kreditSchritt) * D.finanzen.kreditSchritt;
    var frei = kreditLinie(s) - s.kredit;
    if (frei > 0) {
      var betrag = Math.min(noetig, frei);
      s.kredit += betrag;
      s.geld += betrag;
      s.ruf = begrenzen(s.ruf - 1, 0, 100);
      log(s, 'Notkredit: Die Bank hat ' + euro(betrag) + ' nachgeschossen, weil das Konto überzogen war. Begeistert war sie nicht (Ruf −1).', 'schlecht');
    }
    if (s.geld < -dispoRahmen(s)) {
      s.status = 'pleite';
      log(s, 'Die Bank hat angerufen. Sie wollte nicht plaudern. Die Werft ist zahlungsunfähig.', 'schlecht');
    }
  }

  // Materialpreise schwanken; die Bank kürzt den Kredit, wenn die Sicherheiten fehlen.
  function marktWoche(s) {
    var M = D.materialpreis;
    s.preisIndex += zwischen(s, -M.schwankung, M.schwankung) + (1 - s.preisIndex) * M.rueckzug;
    s.preisIndex = begrenzen(s.preisIndex, M.min, M.max);
    var zuviel = s.kredit - kreditLinie(s);
    if (zuviel > 0) {
      var tilgung = Math.min(zuviel, Math.max(0, s.geld));
      if (tilgung > 0) {
        s.kredit -= tilgung;
        s.geld -= tilgung;
        log(s, 'Die Bank verlangt eine Tilgung von ' + euro(tilgung) + ', weil die Sicherheiten gesunken sind.', 'schlecht');
      }
    }
  }

  // Eine Woche Spielzeit. Gibt Signale für die Anzeige zurück (z. B. Stapellauf).
  function tick(s) {
    if (s.status !== 'laeuft' || s.entscheidung) return [];
    var signale = [];
    verlaufMerken(s);   // die abgelaufene Woche, samt Zahlungen aus Entscheidungen zwischen den Ticks
    s.woche += 1;
    if (s.woche === D.bestenWoche && s.wert400 == null) s.wert400 = Math.round(s.geld - s.kredit);
    s.bilanz = { lohn: 0, fix: 0, zinsen: 0, material: 0, einnahmen: 0, sonstiges: 0 };
    wetterWuerfeln(s);
    marktWoche(s);
    lieferungen(s, signale);
    s.projekte.forEach(function (p) {   // Module der Partnerwerften
      p.modulFehlt = {};
      Object.keys(p.partner || {}).forEach(function (id) {
        var P = D.partner[id], x = p.partner[id];
        if (s.woche < x.ankunft) p.modulFehlt[P.paket] = true;
        else if (!x.da) { x.da = true; log(s, 'Lieferung aus ' + P.name + ' ist in Papenburg: ' + P.modul + ' für die „' + p.name + '“.', 'gut'); }
      });
    });
    var druck = arbeitsWoche(s);
    kostenWoche(s, druck);
    emsJahr(s);
    kriseWoche(s);
    ausbauWoche(s, signale);
    ortWoche(s, signale);
    forschungWoche(s, signale);
    reedereienWoche(s);
    lehreWoche(s, signale);
    besucherWoche(s);
    meisterWoche(s, signale);
    klasseWoche(s);
    standorteWoche(s, signale);
    phasenPruefen(s, signale);
    angeboteAuffuellen(s, false);
    gewaehrleistungenPruefen(s);
    if (!s.entscheidung) zufallsEreignis(s);
    if (zufall(s) < D.ereignisse.flavorChance) log(s, waehle(s, D.logTexte.flavor), 'flavor');
    if (!s.entscheidung) stoerfallWoche(s, signale);
    reparaturWoche(s, signale);
    zielePruefen(s, signale);
    pleitePruefen(s);
    jahresrueckblick(s);
    return signale;
  }

  // Geldverlauf für die Finanzen-Ansicht: je Woche Konto, Kredit und Wochenbilanz (höchstens D.verlaufWochen Einträge)
  // w Woche, g Konto, k Kredit, e Einnahmen, l Löhne, m Material, f Fixkosten, z Zinsen, so Sonstiges (Kosten negativ)
  function verlaufMerken(s) {
    var b = s.bilanz, v = s.verlauf = s.verlauf || [];
    if (!b || (v.length && v[v.length - 1].w === s.woche)) return;
    v.push({ w: s.woche, g: Math.round(s.geld), k: Math.round(s.kredit), e: Math.round(b.einnahmen), l: Math.round(b.lohn),
      m: Math.round(b.material), f: Math.round(b.fix), z: Math.round(b.zinsen), so: Math.round(b.sonstiges) });
    if (v.length > D.verlaufWochen) v.splice(0, v.length - D.verlaufWochen);
  }

  /* ---------- Störfälle zum Anklicken ------------------------------------ */
  function stoerfallDef(id) { return D.stoerfall.liste.filter(function (d) { return d.id === id; })[0]; }
  function stoerfallWoche(s, signale) {
    if (s.stoerfall || s.stoerfaelleAus) return;
    if (zufall(s) > D.stoerfall.chance * stufe(s).ereignis) return;
    var kandidaten = [];
    D.stoerfall.liste.forEach(function (d) {
      var passend = s.projekte.filter(function (p) { return !d.phasen || d.phasen.indexOf(p.phase) >= 0; });
      if (!passend.length) return;
      var p = waehle(s, passend);
      if (d.ort === 'dock' && p.dock == null) return;
      if (zufall(s) < wirkung(s, 'seltener', d.id)) return;   // Ausbau verhindert diesen Störfall oft
      kandidaten.push({ id: d.id, projekt: d.phasen ? p.id : null, ort: d.ort === 'dock' ? 'halle:' + p.dock : d.ort });
    });
    if (!kandidaten.length) return;
    s.stoerfall = waehle(s, kandidaten);
    signale.push({ typ: 'stoerfallNeu' });
  }
  // behoben = rechtzeitig angeklickt
  function stoerfallLoesen(s, behoben) {
    var sf = s.stoerfall, d = sf && stoerfallDef(sf.id);
    s.stoerfall = null;
    if (!d) return [];
    var text;
    if (behoben) {
      s.stats.stoerfaelleBehoben = (s.stats.stoerfaelleBehoben || 0) + 1;
      text = d.behoben;
    } else {
      text = wende(s, d.verpasst, { projekt: sf.projekt != null && projekt(s, sf.projekt) ? sf.projekt : null });
    }
    log(s, text, behoben ? 'gut' : 'schlecht');
    var signale = [{ typ: 'stoerfall', behoben: behoben, text: text }];
    zielePruefen(s, signale);
    pleitePruefen(s);
    return signale;
  }
  // Für die Anzeige: { titel, ort } des offenen Störfalls
  function stoerfallAnzeige(s) {
    var d = s.stoerfall && stoerfallDef(s.stoerfall.id);
    return d ? { titel: d.titel, ort: s.stoerfall.ort } : null;
  }

  /* ---------- Reparatur und Umbau (Lückenfüller am Pier) ------------------ */
  function reparaturArt(id) { return D.reparatur.arten.filter(function (a) { return a.id === id; })[0]; }
  // Paket, dessen Leistungs-Wirkungen für die Reparatur gelten (Stahlbau arbeitet am Pier wie im Dock)
  function reparaturPaket(g) { return g === 'stahl' ? 'dock' : g; }
  function reparaturWoche(s, signale) {
    var R = D.reparatur, x = s.reparatur;
    if (x) {
      var A = reparaturArt(x.art);
      if (x.ist < A.arbeit - 1e-6) return;
      var spaet = Math.max(0, s.woche - x.frist), zahlung = Math.round(A.preis * Math.max(0, 1 - spaet * R.strafe) / 1000) * 1000;
      s.geld += zahlung; s.bilanz.einnahmen += zahlung;
      s.ruf = begrenzen(s.ruf + (spaet ? R.rufSpaet : R.rufPuenktlich), 0, 100);
      s.stats.reparaturen = (s.stats.reparaturen || 0) + 1;
      s.stats.reparaturGewinn = (s.stats.reparaturGewinn || 0) + zahlung - A.material;
      var text = A.name + ' an der „' + x.name + '“ fertig. ' + euro(zahlung) + ' kommen rein' + (spaet ? ' (' + spaet + ' Wo. zu spät, Ruf −1).' : ', pünktlich (Ruf +1).');
      log(s, text, 'gut');
      signale.push({ typ: 'reparaturFertig', text: text });
      s.reparatur = null;
      return;
    }
    var a = s.reparaturAnfrage;
    if (a && a.gueltigBis <= s.woche) { log(s, 'Die „' + a.name + '“ lässt sich woanders reparieren.'); s.reparaturAnfrage = a = null; }
    if (a || zufall(s) >= R.chance) return;
    var arten = R.arten.filter(function (A) { return s.ruf >= A.ruf; }), A2 = waehle(s, arten);
    s.reparaturAnfrage = { art: A2.id, name: waehle(s, R.namen), typ: waehle(s, A2.typen), kunde: waehle(s, D.kunden).name,
      gueltigBis: s.woche + ganz(s, R.gueltig[0], R.gueltig[1]) };
    log(s, 'Reparaturanfrage: ' + A2.name + ' an der „' + s.reparaturAnfrage.name + '“.', 'neu');
  }
  function reparaturAnnehmen(s) {
    var a = s.reparaturAnfrage;
    if (!kannHandeln(s) || !a) return { ok: false };
    if (s.reparatur) return { ok: false, grund: 'Am Reparaturplatz liegt schon ein Schiff.' };
    var A = reparaturArt(a.art);
    s.geld -= A.material; s.bilanz.material -= A.material;
    s.reparatur = { art: a.art, name: a.name, typ: a.typ, kunde: a.kunde, ist: 0, start: s.woche, frist: s.woche + A.frist };
    s.reparaturAnfrage = null;
    log(s, 'Die „' + a.name + '“ macht außen am Pier fest: ' + A.name + '. Material ' + euro(A.material) + '.', 'gut');
    return { ok: true };
  }
  function reparaturAblehnen(s) {
    if (!s.reparaturAnfrage) return { ok: false };
    s.reparaturAnfrage = null;
    return { ok: true };
  }
  // Arbeitet mit den Leuten, die bei den Neubauten übrig sind (aus arbeitsWoche)
  function reparaturArbeit(s, frei) {
    var x = s.reparatur;
    if (!x) return;
    var A = reparaturArt(x.art), g = A.gewerk, n = Math.min(A.leute, frei[g]);
    x.leute = n;
    if (n <= 0) return;
    frei[g] -= n;
    s.einsatz[g] += n;
    x.ist = Math.min(A.arbeit, x.ist + n * kopfLeistung(s, g, reparaturPaket(g), 'normal'));
  }

  /* ---------- Herausforderungen ------------------------------------------ */
  function herausforderungStand(s) {
    var H = D.herausforderungen[s.herausforderung];
    if (!H) return null;
    var z = H.ziel, st = s.stats;
    var ist = z.art === 'typ' ? (st.typen || {})[z.typ] || 0 : st[z.art] || 0;
    return { name: H.name, text: H.text, ist: Math.min(ist, z.anzahl), soll: z.anzahl, bis: H.bis || null, fertig: !!s.herausforderungFertig };
  }
  function herausforderungPruefen(s) {
    var H = D.herausforderungen[s.herausforderung];
    if (!H || s.herausforderungFertig || s.status !== 'laeuft') return;
    var x = herausforderungStand(s);
    if (x.ist >= x.soll) {
      s.herausforderungFertig = true;
      siegen(s, 'Herausforderung „' + H.name + '“ geschafft! ' + x.soll + ' von ' + x.soll + ', in Woche ' + s.woche + '.');
      return;
    }
    var grund = H.ohneVerspaetung && s.stats.verspaetungWochen > 0 ? 'Ein Schiff kam zu spät. Das Ehrenwort ist gebrochen.' :
      H.bis && s.woche >= H.bis ? 'Woche ' + H.bis + ' ist um, das Ziel nicht erreicht (' + x.ist + ' von ' + x.soll + ').' : null;
    if (!grund) return;
    s.status = 'verloren';
    s.verlorenGrund = grund;
    log(s, 'Herausforderung „' + H.name + '“ verloren. ' + grund, 'schlecht');
  }

  /* ---------- Jahresrückblick -------------------------------------------- */
  // In KW 1: Zahlen des vergangenen Jahres aus Verlauf und Chronik, dazu eine Schlagzeile
  function jahresrueckblick(s) {
    var k = kalender(s.woche);
    if (k.kw !== 1 || s.woche < 52) return;
    var von = s.woche - 52, jahr = k.jahr - 1;
    var wochen = (s.verlauf || []).filter(function (v) { return v.w >= von && v.w < s.woche; });
    var schiffe = (s.chronik || []).filter(function (c) { return c.woche > von && c.woche <= s.woche; });
    var anfang = wochen.length ? wochen[0].g - wochen[0].k : null, ende = Math.round(s.geld - s.kredit);
    var puenktlich = schiffe.filter(function (c) { return !c.verspaetung; }).length;
    var bestes = schiffe.slice().sort(function (a, b) { return b.gewinn - a.gewinn; })[0] || null;
    var rekord = schiffe.length >= 3 && (s.rueckblicke || []).every(function (r) { return r.schiffe < schiffe.length; });
    var wert = anfang == null ? 0 : ende - anfang;
    var wann = !schiffe.length ? 'keine' : rekord ? 'rekord' : puenktlich === schiffe.length ? 'puenktlich' : wert > 0 ? 'gewinn' : wert < 0 ? 'verlust' : 'sonst';
    var z = D.rueckblick.schlagzeilen.filter(function (x) { return x.wann === wann; })[0];
    var r = { jahr: jahr, schiffe: schiffe.length, puenktlich: puenktlich, wert: wert, vermoegen: ende, ruf: Math.round(s.ruf),
      rufVorher: s.rufJahr == null ? null : Math.round(s.rufJahr), belegschaft: belegschaft(s),
      bestes: bestes && { name: bestes.name, typ: bestes.typ, gewinn: bestes.gewinn }, titel: z.titel, text: z.text };
    (s.rueckblicke = s.rueckblicke || []).push(r);
    s.rufJahr = s.ruf;
    s.rueckblick = r;   // die Anzeige zeigt das Fenster, bis es geschlossen wird
  }

  /* ---------- Werftziele ------------------------------------------------- */
  function zielIst(s, b) {
    var st = s.stats;
    if (b.art === 'ruf') return s.ruf;
    if (b.art === 'gleichzeitig') return s.projekte.length;
    if (b.art === 'ausbau') return ausbauStufe(s, b.id) > 0 ? 1 : 0;
    if (b.art === 'ausbauten') return Object.keys(D.ausbau).reduce(function (n, id) { return n + ausbauStufe(s, id); }, 0);
    if (b.art === 'typ') return (st.typen || {})[b.id] || 0;
    return st[b.art] || 0;
  }
  function belohnungText(b) {
    return [b.geld ? '+' + euro(b.geld) : '', b.ruf ? 'Ruf +' + b.ruf : ''].filter(Boolean).join(', ');
  }
  function zielePruefen(s, signale) {
    s.zieleFertig = s.zieleFertig || [];
    D.ziele.forEach(function (z) {
      if (s.zieleFertig.indexOf(z.id) >= 0 || zielIst(s, z.bedingung) < (z.bedingung.soll || 1)) return;
      s.zieleFertig.push(z.id);
      var b = z.belohnung;
      if (b.geld) { s.geld += b.geld; s.bilanz.sonstiges += b.geld; }
      if (b.ruf) s.ruf = begrenzen(s.ruf + b.ruf, 0, 100);
      log(s, 'Werftziel erreicht: ' + z.text + ' (' + belohnungText(b) + ').', 'gut');
      if (signale) signale.push({ typ: 'ziel', text: z.text, belohnung: belohnungText(b) });
    });
    herausforderungPruefen(s);   // läuft überall mit, wo Schiffe abgeliefert werden können
  }
  // Für die Anzeige: die nächsten offenen Ziele mit Stand
  function zieleAnzeige(s) {
    var fertig = s.zieleFertig || [];
    return D.ziele.filter(function (z) { return fertig.indexOf(z.id) < 0; }).slice(0, D.zieleSichtbar).map(function (z) {
      var soll = z.bedingung.soll || 1;
      return { text: z.text, ist: Math.min(soll, Math.round(zielIst(s, z.bedingung))), soll: soll, belohnung: belohnungText(z.belohnung) };
    });
  }

  /* ---------- Auskünfte für die Anzeige ---------------------------------- */

  // Wie viele Leute je Gewerk könnten gerade sinnvoll arbeiten?
  function bedarf(s) {
    var b = {};
    GEWERKE.forEach(function (g) { b[g] = 0; });
    s.projekte.forEach(function (p) {
      var T = typVon(p);
      aktivePakete(p).forEach(function (paket) {
        if (kannArbeiten(p, paket)) b[GEWERK_VON[paket]] += T.maxPersonal[paket];
      });
    });
    if (s.reparatur) { var A = reparaturArt(s.reparatur.art); b[A.gewerk] += A.leute; }
    return b;
  }

  function lohnProWoche(s) {
    var P = D.personal, summe = 0;
    GEWERKE.forEach(function (g) { summe += s.personal[g].stamm * P.stamm.lohn + s.personal[g].leih * P.leih.lohn; });
    return Math.round(summe * s.lohnFaktor * stufe(s).lohn);
  }

  WT.Logic = {
    GEWERKE: GEWERKE, AUSRUESTUNG: AUSRUESTUNG, GEWERK_VON: GEWERK_VON,
    neuesSpiel: neuesSpiel, tick: tick,
    annehmen: annehmen, lieferantenWaehlen: lieferantenWaehlen, qualitaetSchaetzung: qualitaetSchaetzung, tutorialSetzen: tutorialSetzen, tutorialGesehen: tutorialGesehen,
    personalAendern: personalAendern, tempoSetzen: tempoSetzen, entscheiden: entscheiden,
    entscheidungAnzeige: entscheidungAnzeige, qualitaet: qualitaet, kalender: kalender,
    dispoRahmen: dispoRahmen, kreditLinie: kreditLinie, kreditAufnehmen: kreditAufnehmen, kreditTilgen: kreditTilgen,
    belegschaft: belegschaft, stimmung: stimmung, betriebsrat: betriebsrat, ratGrenze: ratGrenze, essenWahl: essenWahl, essenSetzen: essenSetzen,
    leihMarkt: leihMarkt, fixProWoche: fixProWoche, gfAktuell: gfAktuell, gfAbfindung: gfAbfindung, gfEinstellen: gfEinstellen, gfEntlassen: gfEntlassen,
    besucherEinnahmen: besucherEinnahmen, weiterspielen: weiterspielen, extraUmschalten: extraUmschalten, mitExtras: mitExtras,
    eigene: eigene, eigeneQualitaet: eigeneQualitaet, meisterAktiv: meisterAktiv, meisterEinstellen: meisterEinstellen,
    reederei: reederei, kundenStatus: kundenStatus, besuchen: besuchen, werftfest: werftfest,
    forschungStand: forschungStand, forschungWochen: forschungWochen, forschungStarten: forschungStarten, tiefgang: tiefgang, ausbauen: ausbauen, ausbauStufe: ausbauStufe, ausbauNaechste: ausbauNaechste, ausbauStand: ausbauStand, wirkung: wirkung,
    unterhaltProWoche: unterhaltProWoche, lagerPlatz: lagerPlatz, vorratKaufen: vorratKaufen, emsBedarf: emsBedarf, emsGefahren: emsGefahren, bloeckeGesetzt: bloeckeGesetzt, kranWerte: kranWerte, kranFertig: kranFertig, zieleAnzeige: zieleAnzeige, stoerfallLoesen: stoerfallLoesen, stoerfallAnzeige: stoerfallAnzeige, kriseLaeuft: kriseLaeuft, staatsanteilZurueckkaufen: staatsanteilZurueckkaufen, standortStarten: standortStarten, partnerBestellen: partnerBestellen, partnerKosten: partnerKosten,
    freiesDock: freiesDock, stufe: stufe, leihFrei: leihFrei, krankFaktor: krankFaktor, maxProGewerk: maxProGewerk, kannAnnehmen: kannAnnehmen, aktivePakete: aktivePakete, ablaufIndex: ablaufIndex,
    kannArbeiten: kannArbeiten, bedarf: bedarf, termine: termine, angebotTermin: angebotTermin, lohnProWoche: lohnProWoche,
    lieferant: lieferant, projekt: projekt, euro: euro, fertig: fertig,
    reparaturArt: reparaturArt, reparaturAnnehmen: reparaturAnnehmen, reparaturAblehnen: reparaturAblehnen,
    gebotSetzen: gebotSetzen, zuschlagChance: zuschlagChance, rivaleRuf: rivaleRuf, herausforderungStand: herausforderungStand
  };
})(typeof window !== 'undefined' ? window : globalThis);
