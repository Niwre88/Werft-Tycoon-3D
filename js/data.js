/* ==========================================================================
   Werft-Tycoon – ALLE Spielwerte und Texte.
   Wer am Balancing dreht, dreht hier. Logik und Anzeige lesen nur.
   ========================================================================== */
(function (root) {
  'use strict';
  var WT = root.WT = root.WT || {};

  WT.DATA = {
    version: 2,
    werftName: 'Fehnwerft',
    standort: 'Papenburg',

    zeit: {
      wocheMs: 4500,          // so lange dauert eine Spielwoche bei 1x
      eilFaktor: 1.6,         // ruhige Wochen (keine Anfrage annehmbar) laufen bei 1× und 2× so viel schneller
      startJahr: 2027
    },

    // Einstellungen des Spielers (Standard). Werden getrennt vom Spielstand gespeichert.
    // Entscheidungen pausieren immer; die automatischen Pausen hier lassen sich abschalten.
    einstellungen: {
      stufe: 'normal',        // Schwierigkeit, gilt ab dem nächsten Neustart
      ton: true,
      geraeusche: true,       // Geräusche der Umgebung: Halle, Wasser, Wetter, Tiere, Sonnendeck (js/klangwelt.js)
      geraeuscheLaut: 0.7,
      lautstaerke: 0.6,
      musik: true,            // Hintergrundmusik (js/musik.js), braucht „ton“
      musikLaut: 0.5,
      eilen: true,            // ruhige Wochen schneller laufen lassen (zeit.eilFaktor)
      stoerfaelle: true,      // Störfälle im Werftbild (stoerfall), die man anklicken muss
      kino: true,             // Kamera fährt bei Ausdocken, Taufe und Probefahrt selbst mit
      grafik: 3,              // Grafikstufe: 0 niedrig, 1 mittel, 2 hoch, 3 ultra (nur PC, sonst hoch; render-3d.js, render-3d-nach.js)
      farbenblind: false,     // Ampelfarben Blau/Orange statt Grün/Rot, zusätzlich Zeichen
      pause: {
        ausdocken: true,
        geld: true,
        leerAnfrage: true,
        phase: false,
        ausbau: true,
        anfrage: false
      }
    },
    pauseTexte: {
      ausdocken:   { name: 'Ausdocken (die Dockhalle wird frei)', grund: 'Ausgedockt. Das Dock ist frei, und eine Anfrage wartet auf dich.' },
      geld:        { name: 'Konto rutscht ins Minus oder die Bank gibt Notkredit', grund: 'Achtung Geld: Das Konto ist im Minus. Kredit, Personal und Aufträge prüfen.' },
      leerAnfrage: { name: 'Neue Anfrage, die du sofort annehmen könntest', grund: 'Neue Anfrage, und du hast Platz für einen weiteren Auftrag.' },
      phase:       { name: 'Ein Bauabschnitt ist fertig (Paneele, Sektionen, Blöcke)', grund: 'Bauabschnitt fertig.' },
      ausbau:      { name: 'Ein Ausbau der Werft ist fertig', grund: 'Ausbau fertig. Die Werft ist jetzt größer.' },
      anfrage:     { name: 'Jede neue Anfrage', grund: 'Neue Anfrage eingegangen.' }
    },

    start: {
      geld: 1500000,
      ruf: 30,                // 0 bis 100
      docks: 1,               // Dockhalle 1 (370 m). Halle 2 (504 m) kommt mit Etappe 3.
      kais: 1,                // Ausrüstungspier im Werfthafen
      personal: {
        stahl:       { stamm: 8, leih: 0 },
        maschine:    { stamm: 2, leih: 0 },
        elektro:     { stamm: 3, leih: 0 },
        technik:     { stamm: 1, leih: 0 },
        innenausbau: { stamm: 2, leih: 0 }
      }
    },

    // Schwierigkeitsstufen. Faktoren wirken auf Angebotspreise, Fristen, Löhne, Ereignishäufigkeit.
    // leihMarkt: so viele Leiharbeiter gibt der Markt insgesamt her (alle Gewerke zusammen).
    // Fristen (frist) bestimmen fast allein, ob man Ruf aufbaut: verspätet = Ruf −2 je Woche.
    // Abgestimmt am 11.12. mit tools/tuning.js (20 Spiele, 450 Wochen).
    schwierigkeit: {
      leicht: { name: 'Leicht', text: 'Großzügige Kunden, viele Leiharbeiter, wenig Ärger. Zum Kennenlernen.',
        startGeld: 1.3, preis: 1.06, frist: 1.15, lohn: 0.92, ereignis: 0.7, leihMarkt: 40, erschoepfung: 0.6 },
      normal: { name: 'Normal', text: 'Knappe Margen, enge Fristen. Wer nicht plant, zahlt drauf.',
        startGeld: 1.0, preis: 0.95, frist: 0.96, lohn: 1.0, ereignis: 1.3, leihMarkt: 18, erschoepfung: 1.0 },
      schwer: { name: 'Schwer', text: 'Die Bank misstraut dir, die Kunden feilschen, der Markt ist leergefegt.',
        startGeld: 0.85, preis: 0.92, frist: 0.95, lohn: 1.04, ereignis: 1.6, leihMarkt: 12, erschoepfung: 1.25 }
    },

    // Erschöpfung (0-100): steigt bei „Unter Druck“, sinkt bei normalem Tempo.
    // Müde Leute arbeiten langsamer und schlampiger, ab krankAb melden sich welche krank.
    // Stimmung der Belegschaft (0-100). Läuft jede Woche ein Stück (anpassung) auf einen Zielwert zu:
    // basis + Essen + Kantinen-Ausbau (wirkung stimmung) − druck × Anteil der Leute unter Druck − muede × Erschöpfung.
    // Jede entlassene Stammkraft drückt sofort um entlassen. Leistung je Punkt über/unter 50: leistung.
    // Unter kuendigungUnter kündigt mit kuendigungChance je Woche eine Stammkraft.
    stimmung: { start: 60, basis: 55, anpassung: 0.2, druck: 30, muede: 0.25, entlassen: 3, sanierung: 15,
      leistung: 0.003, kuendigungUnter: 25, kuendigungChance: 0.3 },
    // Essen in der Kantine: Zuschuss je Kopf und Woche, hebt das Stimmungsziel und die Erholung
    essen: {
      einfach:    { name: 'Einfach',    text: 'Erbsensuppe aus dem großen Topf. Satt wird man.', proKopf: 0, stimmung: 0, erholung: 0 },
      ordentlich: { name: 'Ordentlich', text: 'Zwei Gerichte, Salat und Kaffee umsonst.', proKopf: 60, stimmung: 10, erholung: 1 },
      gut:        { name: 'Gut',        text: 'Frisch gekocht, freitags Matjes. Es spricht sich herum.', proKopf: 150, stimmung: 20, erholung: 2 }
    },
    // Geschäftsführung (ab Ruf ab; Personen erfunden). wirkung wie bei den Ausbauten („alle“ = jedes Arbeitspaket),
    // dazu preis (Angebotspreise +x), ereignisse (so viel seltener) und unruhe (Betriebsrat so viele Punkte früher verärgert). Das Gehalt je Woche zählt zu den Fixkosten.
    // Einstellen kostet antritt, Entlassen eine Abfindung von abfindungWochen Gehältern.
    geschaeftsfuehrer: {
      ab: 30, abfindungWochen: 26,
      kandidaten: {
        sparfuchs: { name: 'Gesa Wübbena', titel: 'Die Sparfüchsin', gehalt: 4000, antritt: 60000,
          text: 'Verhandelt jeden Lieferschein nach. Die Belegschaft findet sie streng.',
          vorteil: 'Material −8 %', nachteil: 'Betriebsrat schon unter 45 verärgert', wirkung: { rabatt: 0.08, unruhe: 10 } },
        macher: { name: 'Jan Hinrichs', titel: 'Der Macher', gehalt: 5000, antritt: 80000,
          text: 'Will alles gestern fertig haben. Klappt oft, nicht immer sauber.',
          vorteil: 'alle Arbeiten +10 % schneller', nachteil: 'Qualität −3 überall', wirkung: { leistung: { alle: 0.1 }, qualitaet: { alle: -3 } } },
        diplomat: { name: 'Dr. Ute Jansen', titel: 'Die Diplomatin', gehalt: 5500, antritt: 100000,
          text: 'Kennt jede Reederei persönlich. Ärger beruhigt sie mit einem Anruf.',
          vorteil: 'Angebotspreise +5 %, Ereignisse 25 % seltener', nachteil: 'das höchste Gehalt', wirkung: { preis: 0.05, ereignisse: 0.25 } },
        kumpel: { name: 'Hero Ackermann', titel: 'Der Kumpel', gehalt: 4000, antritt: 50000,
          text: 'War selbst Schweißer. Steht morgens am Tor und kennt alle beim Vornamen.',
          vorteil: 'Stimmung +6, Erschöpfung sinkt schneller', nachteil: 'bringt sonst nichts mit', wirkung: { stimmung: 6, erholung: 1 } }
      }
    },
    // Betriebsrat: Unter streng stimmt er keinem „Unter Druck“ zu, gibt nur leihAnteil der Leiharbeit frei und
    // Entlassen kostet entlassenFaktor-mal so viel. Ab hilft trägt er eine Sanierung mit (Ruf nur sanierungRuf).
    betriebsrat: { streng: 35, hilft: 65, leihAnteil: 0.5, entlassenFaktor: 2, sanierungRuf: -2 },

    erschoepfung: {
      plusDruck: 9,          // pro Woche, wenn alle Eingesetzten unter Druck arbeiten
      erholung: 4,           // pro Woche ohne Druck
      erholungSorgfalt: 2,   // zusätzlich je sorgfältig gebautem Schiff
      leistung: 0.004,       // Leistungsverlust je Punkt (100 = -40 %)
      qualitaet: 0.12,       // Qualitätsverlust je Punkt
      krankAb: 60,
      krankAnteil: 0.25      // so viele fehlen, wenn die Erschöpfung über krankAb liegt
    },

    finanzen: {
      fixkostenProWoche: 12000,     // Strom, Verwaltung, Kantine, Kranwartung
      anzahlung: 0.2,               // 20 % bei Vertrag, 80 % bei Ablieferung
      // Baukredit: wird vom Spieler aufgenommen und getilgt
      kreditSchritt: 500000,
      kreditZinsProWoche: 0.0012,   // rund 6 % im Jahr
      kreditLinieBasis: 800000,
      kreditLinieAnteil: 0.6,       // Anteil der noch offenen Restzahlungen aller Aufträge
      kreditLinieProRuf: 10000,
      // Dispo: kurzfristiges Minus auf dem Konto, teuer. Darunter ist die Werft pleite.
      dispoBasis: 300000,
      dispoProRuf: 5000,
      dispoZinsProWoche: 0.004
    },

    // Materialpreis-Index: schwankt jede Woche. Festpreisverträge mit Kunden werden so riskant.
    materialpreis: {
      start: 1.0,
      schwankung: 0.012,   // zufällige Änderung pro Woche
      rueckzug: 0.02,      // zieht langsam Richtung 1,0 zurück
      min: 0.8,
      max: 1.6
    },

    gewerke: {
      stahl:       { name: 'Stahlbau' },
      maschine:    { name: 'Maschinenbau' },
      elektro:     { name: 'Elektro' },
      technik:     { name: 'Technik' },
      innenausbau: { name: 'Innenausbau' }
    },

    // Arbeitspakete: welches Gewerk, welches Material, Anzeigename
    pakete: {
      paneele:     { gewerk: 'stahl',       material: 'stahl',       name: 'Paneele' },
      sektionen:   { gewerk: 'stahl',       material: 'stahl',       name: 'Sektionen' },
      leitungen:   { gewerk: 'elektro',     material: 'elektro',     name: 'Leitungen' },
      bloecke:     { gewerk: 'stahl',       material: 'stahl',       name: 'Blöcke' },
      dock:        { gewerk: 'stahl',       material: 'stahl',       name: 'Dockmontage' },
      maschine:    { gewerk: 'maschine',    material: 'maschine',    name: 'Maschine' },
      elektro:     { gewerk: 'elektro',     material: 'elektro',     name: 'Elektro' },
      technik:     { gewerk: 'technik',     material: 'technik',     name: 'Technik' },
      innenausbau: { gewerk: 'innenausbau', material: 'innenausbau', name: 'Innenausbau' }
    },
    // Leitungen, die beim Sektionsbau nicht fertig wurden, kosten später im fertigen Rumpf mehr
    leitungenNachholFaktor: 1.5,
    // Terminprognose in der Auftragskarte: unter `knapp` Wochen Puffer gelb, über der Frist rot. horizont = so weit rechnet sie voraus
    termin: { knapp: 3, horizont: 260 },
    verlaufWochen: 520,   // so viele Wochen Geldverlauf merkt sich das Spiel für die Finanzen-Ansicht (10 Jahre)

    personal: {
      stamm: { name: 'Stamm', lohn: 2800, einstellen: 6000, entlassen: 10000, leistung: 1.0, qualitaet: 0 },
      leih:  { name: 'Leih',  lohn: 3900, einstellen: 800,  entlassen: 0,    leistung: 0.9, qualitaet: -10 },
      maxProGewerk: 30
    },

    tempo: {
      sorgfaeltig: { name: 'Sorgfältig',  leistung: 0.8, qualitaet: 8,   lohn: 1.0 },
      normal:      { name: 'Normal',      leistung: 1.0, qualitaet: 0,   lohn: 1.0 },
      druck:       { name: 'Unter Druck', leistung: 1.3, qualitaet: -9,  lohn: 1.4 }
    },

    qualitaet: {
      basis: 78,               // Grundqualität pro Arbeitswoche
      streuung: 6,             // Zufall +/- pro Woche
      mangelBasis: 0.01,       // Chance auf verdeckten Mangel pro Arbeitswoche
      mangelSteigung: 0.006,   // + je Qualitätspunkt unter 70
      mangelGewicht: 6,        // so viel zieht ein Mangel bei der Probefahrt ab
      probefahrtStreuung: 5,
      nachbesserungAnteil: 0.15,   // Mehrarbeit pro durchgefallenem System
      nachbesserungBonus: 5,
      gewaehrleistungChance: 0.35, // je verbliebenem Mangel nach Ablieferung
      gewaehrleistungAnteil: 0.02, // Kosten je Mangel (Anteil am Preis)
      fruehAnteil: 0.003,          // Kosten je Mangel, den die Klassifikation früh findet
      schweigenChance: 0.8,        // „Augen zu": Chance je Befund auf späteren Ärger
      schweigenAnteil: 0.06
    },

    abnahme: {
      chanceProMangel: 0.22,
      chanceUnterMinimum: 0.25,
      maxChance: 0.9
    },

    wetter: {
      arten: {
        sonnig: { name: 'Sonnig', draussen: 1.0,  wolken: 0.1 },
        wolkig: { name: 'Bewölkt', draussen: 1.0,  wolken: 0.5 },
        regen:  { name: 'Regen', draussen: 0.85, wolken: 0.85 },
        sturm:  { name: 'Sturm', draussen: 0.5,  wolken: 1.0 },
        nebel:  { name: 'Nebel', draussen: 0.9,  wolken: 0.6 },
        schnee: { name: 'Schnee', draussen: 0.7,  wolken: 0.8 }
      },
      sommer: { sonnig: 40, wolkig: 30, regen: 20, sturm: 6, nebel: 4 },
      winter: { sonnig: 15, wolkig: 30, regen: 20, sturm: 15, nebel: 8, schnee: 12 },
      winterWochen: [45, 10],   // ab KW 45 bis KW 10
      bleibChance: 0.45
    },

    lieferanten: [
      { id: 'billig',  name: 'Billigheimer Handels-KG', preis: 0.8, verzugChance: 0.45, verzug: [2, 6], qualitaet: -6, mangelChance: 0.3,
        text: 'Günstig. Pünktlichkeit gilt dort als Gerücht.' },
      { id: 'solide',  name: 'Hanse Solide GmbH',      preis: 1.0, verzugChance: 0.18, verzug: [1, 3], qualitaet: 0,   mangelChance: 0.08,
        text: 'Ordentlich. Meistens.' },
      { id: 'premium', name: 'Nordlicht Präzisionswerke AG', preis: 1.1, verzugChance: 0.04, verzug: [1, 1], qualitaet: 5, mangelChance: 0,
        festpreis: true, text: 'Teuer und pünktlich. Liefert zum Festpreis.' }
    ],
    expressAnteil: 0.4,       // Expresslieferung kostet diesen Anteil zusätzlich
    improvisierenAnteil: 0.7, // Restbestände kosten diesen Anteil

    material: {
      stahl:       { name: 'Stahl' },
      maschine:    { name: 'Hauptmaschine' },
      elektro:     { name: 'Kabel & Schaltanlagen' },
      technik:     { name: 'Technikanlagen' },
      innenausbau: { name: 'Innenausstattung' }
    },

    // Reihenfolge des Baus. Jede Phase nennt ihre Arbeitspakete.
    ablauf: [
      { id: 'paneele',   name: 'Paneele',   pakete: ['paneele'] },
      { id: 'sektionen', name: 'Sektionen', pakete: ['sektionen', 'leitungen'] },
      { id: 'bloecke',   name: 'Blöcke',    pakete: ['bloecke'] },
      { id: 'dock',      name: 'Dock',      pakete: ['dock'] }
    ],
    phasen: {
      planung:       'Lieferanten wählen',
      paneele:       'Platten schneiden, Paneele schweißen',
      sektionen:     'Sektionsbau mit Leitungen',
      bloecke:       'Blockbau',
      dock:          'Blockmontage im Dock',
      ausruestung:   'Ausrüstung am Pier',
      ueberfuehrung: 'Wartet auf Emsüberführung',
      probefahrt:    'Probefahrt auf der Nordsee',
      nachbesserung: 'Nachbesserung'
    },

    // Schiffstypen. Preise, Arbeit und Material sind Spielwerte (erfunden).
    // Arbeit in Mann-Wochen (MW). maxPersonal = so viele Leute können gleichzeitig daran arbeiten.
    schiffe: {
      // Kleiner Einstiegsauftrag: in rund 15 Wochen fertig, damit man früh Ausdocken, Probefahrt und Zahlung erlebt.
      hafenschlepper: {
        name: 'Hafenschlepper',
        ruf: 0,
        nurAmStart: true,             // nur einmal als feste Anfrage beim Spielstart
        kunde: { name: 'Schleppreederei Dollart', wankelmut: 0.2 },
        rufFaktor: 0.4,               // Ruf bei Ablieferung (Plus wie Minus) zählt nur zu 40 %
        preis: 1900000,
        fristWochen: 23,
        strafeAnteil: 0.025,
        maxStrafeAnteil: 0.3,
        minQualitaet: [50, 62],
        bloecke: 3,
        tiefgang: 4.8,
        probefahrtWochen: 1,
        arbeit:      { paneele: 12, sektionen: 16, leitungen: 4, bloecke: 8,  dock: 10, maschine: 8,  elektro: 8,  technik: 4, innenausbau: 6 },
        maxPersonal: { paneele: 8,  sektionen: 8,  leitungen: 3, bloecke: 6,  dock: 6,  maschine: 3,  elektro: 3,  technik: 2, innenausbau: 3 },
        material: {
          stahl:       { kosten: 140000, lieferzeit: 2 },
          elektro:     { kosten: 70000,  lieferzeit: 4 },
          maschine:    { kosten: 220000, lieferzeit: 7 },
          technik:     { kosten: 60000,  lieferzeit: 6 },
          innenausbau: { kosten: 40000,  lieferzeit: 5 }
        },
        namen: ['Fehnbulle', 'Emsknecht', 'Wattwurm', 'Dollartstier', 'Hafenkater', 'Pollerfritz']
      },
      tiertransporter: {
        name: 'Tiertransporter',
        ruf: 0,                       // nötiger Ruf für Angebote
        preis: 4300000,
        fristWochen: 40,
        strafeAnteil: 0.025,          // Vertragsstrafe pro Woche Verspätung
        maxStrafeAnteil: 0.3,
        minQualitaet: [55, 66],
        bloecke: 6,
        tiefgang: 6.2,                // Meter, wichtig für die Emsüberführung
        probefahrtWochen: 2,
        arbeit:      { paneele: 40, sektionen: 60, leitungen: 14, bloecke: 30, dock: 40, maschine: 40, elektro: 26, technik: 20, innenausbau: 26 },
        maxPersonal: { paneele: 8,  sektionen: 10, leitungen: 4,  bloecke: 8,  dock: 8,  maschine: 5,  elektro: 5,  technik: 3,  innenausbau: 5 },
        material: {
          stahl:       { kosten: 380000, lieferzeit: 3 },
          elektro:     { kosten: 180000, lieferzeit: 8 },
          maschine:    { kosten: 460000, lieferzeit: 20 },
          technik:     { kosten: 170000, lieferzeit: 18 },
          innenausbau: { kosten: 140000, lieferzeit: 16 }
        },
        namen: ['Weidegrund', 'Herdenstolz', 'Morgenweide', 'Grasland', 'Kleeblatt', 'Wiesental']
      },
      faehre: {
        name: 'Fähre',
        ruf: 42,
        preis: 7900000,
        fristWochen: 52,
        strafeAnteil: 0.025,
        maxStrafeAnteil: 0.3,
        minQualitaet: [58, 68],
        bloecke: 10,
        tiefgang: 6.9,
        probefahrtWochen: 2,
        arbeit:      { paneele: 60, sektionen: 90, leitungen: 26, bloecke: 50, dock: 60, maschine: 55, elektro: 50, technik: 30, innenausbau: 90 },
        maxPersonal: { paneele: 10, sektionen: 12, leitungen: 6,  bloecke: 10, dock: 10, maschine: 6,  elektro: 7,  technik: 4,  innenausbau: 10 },
        material: {
          stahl:       { kosten: 620000, lieferzeit: 3 },
          elektro:     { kosten: 360000, lieferzeit: 9 },
          maschine:    { kosten: 720000, lieferzeit: 24 },
          technik:     { kosten: 280000, lieferzeit: 20 },
          innenausbau: { kosten: 520000, lieferzeit: 20 }
        },
        namen: ['Inselwind', 'Wattenperle', 'Möwenblick', 'Dünenstern', 'Fehnsonne', 'Gezeitenlicht']
      },
      gastanker: {
        name: 'Gastanker',
        ruf: 52,
        preis: 9200000,
        fristWochen: 56,
        strafeAnteil: 0.025,
        maxStrafeAnteil: 0.3,
        minQualitaet: [60, 70],
        bloecke: 12,
        tiefgang: 7.6,
        probefahrtWochen: 3,
        arbeit:      { paneele: 80, sektionen: 110, leitungen: 24, bloecke: 60, dock: 75, maschine: 60, elektro: 45, technik: 70, innenausbau: 25 },
        maxPersonal: { paneele: 12, sektionen: 14, leitungen: 6,  bloecke: 12, dock: 12, maschine: 6,  elektro: 6,  technik: 7,  innenausbau: 4 },
        material: {
          stahl:       { kosten: 950000, lieferzeit: 4 },
          elektro:     { kosten: 330000, lieferzeit: 10 },
          maschine:    { kosten: 820000, lieferzeit: 26 },
          technik:     { kosten: 900000, lieferzeit: 24 },
          innenausbau: { kosten: 120000, lieferzeit: 16 }
        },
        namen: ['Polarflamme', 'Frostgas', 'Eiskristall', 'Kaltfront', 'Raureif', 'Nordfrost']
      },
      kreuzfahrtschiff: {
        name: 'Kreuzfahrtschiff',
        ruf: 64,
        grossesDock: true,            // passt nur in Dockhalle 2
        preis: 42000000,
        fristWochen: 100,
        strafeAnteil: 0.01,
        maxStrafeAnteil: 0.25,
        minQualitaet: [66, 74],
        bloecke: 24,
        tiefgang: 8.3,
        probefahrtWochen: 3,
        arbeit:      { paneele: 220, sektionen: 330, leitungen: 120, bloecke: 180, dock: 240, maschine: 160, elektro: 220, technik: 160, innenausbau: 420 },
        maxPersonal: { paneele: 16, sektionen: 20, leitungen: 10, bloecke: 16, dock: 18, maschine: 10, elektro: 14, technik: 10, innenausbau: 24 },
        material: {
          stahl:       { kosten: 3600000, lieferzeit: 5 },
          elektro:     { kosten: 2400000, lieferzeit: 12 },
          maschine:    { kosten: 4200000, lieferzeit: 34 },
          technik:     { kosten: 2600000, lieferzeit: 28 },
          innenausbau: { kosten: 5200000, lieferzeit: 30 }
        },
        namen: ['Emsprinzessin', 'Nordlichtzauber', 'Fehnkönigin', 'Meeresbrise', 'Sternenfahrt']
      },
      grosskreuzer: {
        name: 'Großes Kreuzfahrtschiff',
        ruf: 70,
        nurFrei: true,                // erst im freien Spiel nach dem Sieg
        grossesDock: true,
        preis: 60000000,
        fristWochen: 120,
        strafeAnteil: 0.01,
        maxStrafeAnteil: 0.25,
        minQualitaet: [68, 76],
        bloecke: 28,
        tiefgang: 8.5,                // geht gerade noch mit dem großen Aufstau
        probefahrtWochen: 3,
        arbeit:      { paneele: 300, sektionen: 450, leitungen: 160, bloecke: 245, dock: 325, maschine: 215, elektro: 300, technik: 215, innenausbau: 570 },
        maxPersonal: { paneele: 18, sektionen: 22, leitungen: 12, bloecke: 18, dock: 20, maschine: 12, elektro: 16, technik: 12, innenausbau: 28 },
        material: {
          stahl:       { kosten: 4900000, lieferzeit: 5 },
          elektro:     { kosten: 3200000, lieferzeit: 12 },
          maschine:    { kosten: 5700000, lieferzeit: 34 },
          technik:     { kosten: 3500000, lieferzeit: 28 },
          innenausbau: { kosten: 7000000, lieferzeit: 30 }
        },
        namen: ['Ozeanjuwel', 'Emsstern', 'Weltenbummlerin', 'Horizontkönigin', 'Nordseeperle']
      }
    },

    // Ausbau der Werft: jedes Gebäude hat Stufen, die nacheinander gebaut werden (Dockhalle 2 nach dem Vorbild der
    // 504-m-Halle, siehe RECHERCHE.md; alle Werte erfunden). kosten einmalig, wochen Bauzeit, unterhalt je Woche ab
    // Fertigstellung, ruf = nötiger Ruf. Wirkungen zählen ab Fertigstellung, mehrere Stufen addieren sich:
    //   leistung: { paket: Anteil }   schneller in diesem Arbeitspaket (0.2 = 20 %)
    //   qualitaet: { paket: Punkte }   bessere Qualitätsproben
    //   seltener: { id: Anteil }       Ereignis oder Störfall mit dieser id kommt seltener (1 = nie)
    //   verzug: Anteil                 Lieferverzug seltener          rabatt: Anteil   Material billiger
    //   kreditLinie: Euro              höhere Kreditlinie             zins: Anteil     weniger Kreditzinsen
    //   erholung: Punkte je Woche      Erschöpfung sinkt schneller    plusProGewerk:   mehr Leute je Gewerk
    //   lager: Euro                    Platz für Stahl auf Vorrat     neueHalle: 1     zweite Dockhalle mit Pierplatz
    ausbau: {
      fertigung: { name: 'Fertigungshalle', stufen: [
        { name: 'Laserschneidanlage', kosten: 1400000, wochen: 6, unterhalt: 2000, ruf: 0,
          text: 'Schneidet Platten schneller und sauberer als der alte Plasmabrenner.',
          wirkung: { leistung: { paneele: 0.3 }, qualitaet: { paneele: 3 }, seltener: { schneidanlage: 0.6 } } },
        { name: 'Schweißroboter', kosten: 3200000, wochen: 10, unterhalt: 4000, ruf: 40,
          text: 'Roboter schweißen die langen, geraden Nähte an Paneelen und Sektionen.',
          wirkung: { leistung: { paneele: 0.15, sektionen: 0.3 }, qualitaet: { sektionen: 3 }, seltener: { funken: 0.5 } } },
        { name: 'Vormontage mit Leitungsstraße', kosten: 5500000, wochen: 14, unterhalt: 6000, ruf: 55,
          text: 'Kabeltrassen und Rohre kommen schon in der Halle in die Blöcke, nicht erst im Dock.',
          wirkung: { leistung: { bloecke: 0.3, leitungen: 0.4 }, qualitaet: { bloecke: 3 } } }
      ] },
      docks: { name: 'Dockhallen', stufen: [
        { name: 'Stärkere Portalkräne', kosten: 2000000, wochen: 8, unterhalt: 3000, ruf: 35,
          text: 'Größere Kräne heben schwerere Blöcke: weniger Einzelteile, schnellere Montage. Gilt für alle Dockhallen.',
          wirkung: { leistung: { dock: 0.25 }, seltener: { kran: 0.6 } } },
        { name: 'Lackier- und Klimatechnik', kosten: 3000000, wochen: 10, unterhalt: 4000, ruf: 48,
          text: 'Gleichmäßige Wärme und trockene Luft: Lack und Schweißnähte werden besser. Gilt für alle Dockhallen.',
          wirkung: { qualitaet: { dock: 5 }, leistung: { dock: 0.1 } } }
      ] },
      dockhalle2: { name: 'Dockhalle 2', stufen: [
        { name: 'Dockhalle 2 (504 m)', kosten: 9000000, wochen: 30, unterhalt: 0, ruf: 55,
          text: 'Groß genug für Kreuzfahrtschiffe, dazu ein zweiter Platz am Ausrüstungspier. Danach baust du zwei Schiffe gleichzeitig.',
          wirkung: { neueHalle: 1 } }
      ] },
      pier: { name: 'Ausrüstungspier', stufen: [
        { name: 'Schwerlastkran', kosten: 1800000, wochen: 6, unterhalt: 2000, ruf: 30,
          text: 'Ein dritter, kräftiger Kran hebt Maschinen, Kabeltrommeln und Kabinen gleichzeitig an Bord.',
          wirkung: { leistung: { maschine: 0.15, elektro: 0.15, technik: 0.15, innenausbau: 0.15 } } },
        { name: 'Landstrom und Wetterschutz', kosten: 2400000, wochen: 8, unterhalt: 3000, ruf: 42,
          text: 'Strom vom Land statt Bordgenerator, Zelte über den Luken: Sturm und Regen machen am Pier weniger aus.',
          wirkung: { seltener: { sturmwarnung: 0.7, kabel: 0.5, helm: 0.3 }, qualitaet: { maschine: 2, elektro: 2, technik: 2, innenausbau: 2 } } }
      ] },
      lager: { name: 'Stahllager', stufen: [
        { name: 'Überdachtes Vorratslager', kosten: 700000, wochen: 4, unterhalt: 1000, ruf: 0,
          text: 'Platz für Stahl auf Vorrat: kaufen, wenn der Preis niedrig ist. Er wird beim nächsten Stahl für ein Schiff verrechnet.',
          wirkung: { lager: 1500000 } },
        { name: 'Hochregal mit Hallenkran', kosten: 1500000, wochen: 6, unterhalt: 2000, ruf: 40,
          text: 'Mehr als doppelt so viel Platz für Stahl auf Vorrat.',
          wirkung: { lager: 2000000 } }
      ] },
      verwaltung: { name: 'Verwaltung', stufen: [
        { name: 'Einkaufsabteilung', kosten: 600000, wochen: 4, unterhalt: 2000, ruf: 0,
          text: 'Zwei Leute, die bei Lieferanten nachhaken und verhandeln: Lieferungen kommen seltener zu spät, Material wird etwas billiger.',
          wirkung: { verzug: 0.5, rabatt: 0.05 } },
        { name: 'Controlling und Bankkontakte', kosten: 900000, wochen: 4, unterhalt: 3000, ruf: 40,
          text: 'Saubere Zahlen machen die Bank freundlicher: mehr Kreditlinie, weniger Zinsen.',
          wirkung: { kreditLinie: 3000000, zins: 0.2 } }
      ] },
      sozial: { name: 'Sozialgebäude', stufen: [
        { name: 'Neues Sozialgebäude mit Umkleiden', kosten: 1200000, wochen: 8, unterhalt: 0, ruf: 0,
          text: 'Mehr Spinde, Duschen und eine größere Kantine: pro Gewerk passen 20 Leute mehr auf die Werft.',
          wirkung: { plusProGewerk: 20 } },
        { name: 'Gesundheitsraum mit Physiotherapie', kosten: 900000, wochen: 6, unterhalt: 2000, ruf: 35,
          text: 'Rücken, Knie, Schultern: Wer hier behandelt wird, erholt sich schneller von harten Wochen.',
          wirkung: { erholung: 3 } }
      ] },
      kantine: { name: 'Kantine', stufen: [
        { name: 'Neue Küche mit Wintergarten', kosten: 800000, wochen: 6, unterhalt: 1500, ruf: 0,
          text: 'Eine richtige Küche statt Großtopf und ein heller Wintergarten zum Essen. Die Stimmung steigt.',
          wirkung: { stimmung: 8 } },
        { name: 'Dachterrasse mit Ems-Blick', kosten: 1300000, wochen: 8, unterhalt: 2500, ruf: 45,
          text: 'Mittagspause mit Blick auf die Ems. Wer hier oben sitzt, erholt sich schneller.',
          wirkung: { stimmung: 8, erholung: 1 } }
      ] },
      tbuero: { name: 'Technisches Büro', stufen: [
        { name: 'Technisches Büro (Neubau)', kosten: 1800000, wochen: 10, unterhalt: 3000, ruf: 35,
          text: 'Konstruktion und Entwicklung unter einem Dach. Erst damit kann die Werft eigene Technik entwickeln.',
          wirkung: { forschung: 1 } },
        { name: 'Simulationsrechner', kosten: 1200000, wochen: 8, unterhalt: 2000, ruf: 50,
          text: 'Strömung und Festigkeit am Rechner statt im Versuch: Forschung geht ein Drittel schneller.',
          wirkung: { forschungTempo: 0.33 } }
      ] },
      lehre: { name: 'Lehrwerkstatt', stufen: [
        { name: 'Lehrwerkstatt', kosten: 600000, wochen: 8, unterhalt: 1500, ruf: 30,
          text: 'Eine Halle mit Werkbänken und Schweißkabinen. Jeden August fangen Azubis an, nach zwei Jahren sind sie Stammkräfte.',
          wirkung: { azubis: 3 } },
        { name: 'Ausbildungszentrum mit Schweißschule', kosten: 1100000, wochen: 10, unterhalt: 3000, ruf: 50,
          text: 'Doppelt so viele Plätze und eine eigene Schweißschule: Alle arbeiten etwas sauberer.',
          wirkung: { azubis: 3, qualitaet: { alle: 1 } } }
      ] },
      besucher: { name: 'Besucherzentrum', stufen: [
        { name: 'Besucherzentrum mit Führungen', kosten: 1200000, wochen: 10, unterhalt: 2500, ruf: 40,
          text: 'Busse voller Gäste, Führungen durch die Hallen, ein Café mit Blick aufs Dock. Kunden freuen sich über Publikum beim Ausdocken.',
          wirkung: { besucher: 1, ausdockKunde: 5 } },
        { name: 'Aussichtsturm und Ausdockfest', kosten: 800000, wochen: 8, unterhalt: 1500, ruf: 55,
          text: 'Ein Turm mit Blick über Werft und Ems. Jedes Ausdocken wird ein kleines Volksfest, das macht die Werft bekannter.',
          wirkung: { besucher: 0.5, ausdockRuf: 1 } }
      ] },
      klasse: { name: 'Klassifikation', stufen: [
        { name: 'Büro von Seefest e.V. auf der Werft', kosten: 500000, wochen: 6, unterhalt: 2500, ruf: 40,
          text: 'Die Gutachter ziehen aufs Gelände. Sie schauen öfter vorbei, finden Mängel früher, und die Abnahme geht leichter.',
          wirkung: { abnahme: 0.5, mangelFinden: 0.06, leistung: { dock: 0.05 } } }
      ] }
    },
    // Forschung im Technischen Büro: immer nur ein Projekt, Kosten beim Start. wirkung wie bei den Ausbauten,
    // dazu preisTyp (Angebotspreis je Schiffstyp +x) und tiefgang (so viele Meter weniger, hilft bei der Ems).
    // prototyp: Das erste passende Schiff danach (typen, ohne = jedes) ist ein Prototyp, seine erste Probefahrt
    // ist um prototypMalus Punkte je Gewerk schwerer.
    forschung: {
      prototypMalus: 6,
      projekte: {
        standard: { name: 'Standardsektionen', kosten: 600000, wochen: 10,
          text: 'Gleiche Sektionen für viele Schiffe: Paneele und Sektionen gehen schneller.', wirkung: { leistung: { paneele: 0.15, sektionen: 0.25 } } },
        planung: { name: 'Digitale Bauplanung', kosten: 900000, wochen: 12,
          text: 'Das ganze Schiff als 3D-Modell: Blöcke passen beim ersten Mal.', wirkung: { leistung: { bloecke: 0.15, dock: 0.2 } } },
        kabinen: { name: 'Kabinen in Serie', kosten: 1000000, wochen: 14,
          text: 'Fertige Kabinen aus der Halle, an Bord nur noch einschieben und anschließen.', wirkung: { leistung: { innenausbau: 0.3 } } },
        hybrid: { name: 'Hybridantrieb für Fähren', kosten: 1200000, wochen: 16, prototyp: true, typen: ['faehre'],
          text: 'Batterie und Diesel im Wechsel: Fährreedereien zahlen dafür mehr.', wirkung: { preisTyp: { faehre: 0.1 } } },
        leichtbau: { name: 'Leichtbau', kosten: 1500000, wochen: 16, prototyp: true,
          text: 'Dünnere, festere Bleche: Jedes Schiff liegt 0,3 m weniger tief. Die Ems dankt.', wirkung: { tiefgang: 0.3 } },
        lng: { name: 'Flüssiggas-Antrieb', kosten: 2000000, wochen: 20, prototyp: true, ruf: 50, typen: ['gastanker', 'kreuzfahrtschiff'],
          text: 'Sauberer fahren mit Flüssiggas: Gastanker und Kreuzfahrtschiffe bringen mehr ein.', wirkung: { preisTyp: { gastanker: 0.1, kreuzfahrtschiff: 0.1 } } }
      }
    },
    vorrat: { schritt: 250000 },    // Stahl auf Vorrat kaufen: so viel (zum Preis 100 %) je Klick

    // Der Ort wächst mit der Werft: Eine Stufe kommt dazu, sobald die Belegschaft (Stamm + Leih) einmal
    // so groß war. Häuser bleiben stehen, auch wenn später Leute gehen. Je Stufe gibt der Markt
    // leihMarkt Leiharbeiter mehr her (es wohnen mehr Leute in der Gegend). Wo gebaut wird: werftplan.js.
    ort: {
      leihMarkt: 3,
      stufen: [
        { ab: 30, name: 'Neue Häuser an der Kanalstraße', text: 'Die Lücken an der Kanalstraße und an der Vorstadt werden zugebaut.' },
        { ab: 45, name: 'Neubaugebiet am Acker mit Supermarkt', text: 'Hinter der Vorstadt entsteht eine neue Straße. Der Supermarkt hat sonntags zu.' },
        { ab: 65, name: 'Neue Grundschule', text: 'Die Kinder der Werftleute brauchen Platz. Die Schule bekommt einen Sportplatz.' },
        { ab: 90, name: 'Gemeindezentrum und Windpark', text: 'Ein zweites Neubaugebiet, ein Gemeindezentrum mit Kirchturm und Windräder auf den Feldern.' }
      ]
    },

    // Partnerwerften (Vorbild: Rostock-Warnemünde und Turku, siehe RECHERCHE.md). Werte erfunden.
    // Sie bauen einen Teil der Arbeit vorab; das Modul kommt schwimmend bzw. per Schiff nach Papenburg.
    partner: {
      rostock: { name: 'Rostock-Warnemünde', modul: 'Maschinenraummodul', paket: 'maschine', anteil: 0.5,
        kostenAnteil: 0.03, wochen: 10, text: 'Baut den Maschinenraum als fertiges Modul. Es kommt schwimmend über die Ostsee.' },
      turku: { name: 'Turku', modul: 'Kabinenmodule', paket: 'innenausbau', anteil: 0.45,
        kostenAnteil: 0.025, wochen: 8, text: 'Die Kabinenfabrik liefert fertige Kabinen, die nur noch eingeschoben werden.' }
    },

    // Eigene Aufträge der Standorte. Laufen ohne Personalplanung im Hintergrund (Werte erfunden).
    // Turku montiert im offenen Trockendock: Sturm und Schnee dort halten die Montage an.
    standorte: {
      rostock: { name: 'Rostock-Warnemünde', wetterAnfaellig: false, auftraege: [
        { id: 'flusskreuzer', name: 'Flusskreuzfahrtschiff', preis: 2600000, wochen: 30, kostenProWoche: 70000, ruf: 35 },
        { id: 'konverter', name: 'Konverterplattform (Offshore-Wind)', preis: 6000000, wochen: 44, kostenProWoche: 115000, ruf: 50 }
      ] },
      turku: { name: 'Turku', wetterAnfaellig: true, sturmChance: 0.1, sturmChanceWinter: 0.3, auftraege: [
        { id: 'riese', name: 'Riesen-Kreuzfahrtschiff', preis: 30000000, wochen: 80, kostenProWoche: 320000, ruf: 70 }
      ] }
    },

    // Kapitel „Krise“ (Etappe 4). Vorbild: öffentliche Berichte zur Werftkrise, siehe RECHERCHE.md.
    // Ablauf: Auftragsflaute + Preissprung, Stornos möglich. Wird das Geld knapp, kommt die Rettungsfrage.
    krise: {
      abWoche: 110,           // frühestens ab dieser Woche ...
      abRuf: 55,              // ... und wenn Ruf so hoch ist oder Dockhalle 2 steht
      spaetestens: 170,       // spätestens dann kommt sie sowieso
      dauer: 40,              // Wochen ohne neue Anfragen
      stornoChance: 0.035,    // je Woche und Auftrag in früher Bauphase
      halteNachlass: 0.08,    // Preisnachlass, um einen Kunden zu halten
      rettungUnterLinie: 0.9, // Rettungsfrage, wenn Kredit über diesem Anteil der Linie und Konto im Minus
      sanierung: { stammAnteil: 0.25, ruf: -4, linieBonus: 3000000 },
      staat: { geld: 15000000, anteil: 80, stammAnteil: 0.1, lohnFaktor: 0.03, rueckkauf: 18000000, linieBonus: 6000000 },
      turku: { geld: 10000000, rivaleChance: 0.5 }
    },

    // Emsüberführung. Fakten in RECHERCHE.md, Stufen und Kosten sind vereinfachte Spielwerte.
    ems: {
      ohneStau: 7.3,                  // bis zu diesem Tiefgang geht es ohne Aufstau
      stau: [
        { id: 'klein', name: 'kleiner Stau', bis: 8.0, kosten: 150000 },
        { id: 'gross', name: 'großer Stau (2,70 m)', bis: 8.5, kosten: 300000, wochen: [36, 12] }  // nur KW 36 bis KW 12
      ],
      stauStunden: 12,                // ein Staufall
      stundenProJahr: 104,            // Höchstgrenze laut Genehmigung
      schlepper: 60000,               // Schlepper, Lotsen, Brückenöffnung je Überführung
      warten: 20000,                  // je Woche Wartebereitschaft
      risiko: { grund: 0.03, ohneWasser: 0.55, wetter: { sonnig: 0, wolkig: 0.02, regen: 0.06, nebel: 0.18, schnee: 0.12, sturm: 0.5 } },
      schadenAnteil: 0.03,            // Reparatur nach Grundberührung, Anteil am Preis
      schadenWochen: 2,
      // Minispiel „Selbst ans Steuer“ (js/emsfahrt.js). Alle Maße sind Spielwerte, keine echten Daten.
      fahrt: {
        dauer: 55,                    // Sekunden von Papenburg bis zum Sperrwerk
        rinne: 100,                   // Breite der tiefen Fahrrinne in Metern (mit genug Wasser)
        ohneWasser: 0.72,             // ohne nötigen Aufstau ist die nutzbare Rinne schmaler
        engstellen: { schleuse: 70, bruecke: 80, sperrwerk: 90 },   // Durchfahrtsbreiten in Metern
        schiffe: {                    // Breite und Länge in Metern (Spielwerte)
          hafenschlepper: [11, 32], tiertransporter: [20, 110], faehre: [27, 160], gastanker: [30, 175], kreuzfahrtschiff: [40, 280], grosskreuzer: [42, 300]
        },
        wind: { sonnig: 0.15, wolkig: 0.3, regen: 0.45, nebel: 0.2, schnee: 0.5, sturm: 0.8 },
        sauberRuf: 1,                 // Ruf für eine Fahrt ganz ohne Berührung
        maxSchaeden: 3                // mehr Grundberührungen werden nicht mehr zusätzlich berechnet
      }
    },
    // Minispiel „Selbst an den Kran“ (js/kran.js): einmal je Schiff während der Blockmontage, freiwillig.
    // Strecken in Welt-Einheiten (1 Einheit = 20 cm), Tempo in Einheiten je Sekunde. Alles Spielwerte.
    kran: {
      anzahl: 3,                      // so viele Blöcke setzt der Spieler
      frist: 75,                      // Sekunden je Block, danach übernimmt der Kranführer (ohne Vor- und Nachteil)
      tempo: 58, beschleunigung: 20,  // Kranfahrt
      heben: 26,                      // Heben und Senken
      daempfung: 0.4,                 // wie schnell das Pendeln von selbst nachlässt
      schwung: { hafenschlepper: 0.6, tiertransporter: 0.7, faehre: 0.8, gastanker: 0.8, kreuzfahrtschiff: 0.95, grosskreuzer: 1 },   // wie stark die Last pendelt
      sauber: 1.5, gut: 4,            // Spalt bis hierhin „sauber“ bzw. „gut“, darüber „schief“
      weit: 14,                       // weiter weg darf der Block nicht abgesetzt werden
      ruhig: 14,                      // schneller darf die Last beim Aufsetzen nicht pendeln
      sanft: 7,                       // langsamer darf der Block seitlich an den Rumpf anlegen
      fuehrung: 3,                    // so knapp überlappend helfen Führungsbleche beim Absenken
      // Folgen je Block: arbeit = Anteil der Dockmontage eines Blocks, der gespart (plus) oder zusätzlich nötig ist (minus)
      folgen: { sauber: { arbeit: 0.5, qualitaet: 1 }, gut: { arbeit: 0.25 }, schief: { arbeit: -0.3 }, profi: {} },
      aneckenQualitaet: -1, aneckenMax: 3,   // je Anecken, höchstens so oft
      meisterRuf: 1                   // alle Blöcke sauber und nirgends angeeckt
    },
    zielSchiff: 'kreuzfahrtschiff',   // Sieg nach Ablieferung dieses Typs (ab Etappe 3)
    bestenWoche: 400,                 // Bestenliste: Vermögen (Konto − Kredit) in dieser Woche

    // Werftziele: kurze Etappen mit Belohnung. Angezeigt werden die ersten offenen (zieleSichtbar).
    // bedingung.art: abgeliefert, puenktlich, sauberGefahren, besteQualitaet (Schnitt bei Ablieferung),
    // gleichzeitig (Aufträge in Arbeit), ruf, typ (id = Schiffstyp abgeliefert), ausbau (id = Gebäude mit mind. einer Stufe),
    // ausbauten (Anzahl fertiger Ausbaustufen). soll: Zielwert (Standard 1)
    zieleSichtbar: 3,

    // Störfälle: erscheinen im Werftbild und müssen in „frist“ Sekunden (echte Zeit, ohne Pausen) angeklickt werden.
    // ort: Gebäude im Bild (fertigung, stahllager, blocklager, kantine, pier, dock = Dockhalle des Schiffs).
    // phasen: nur, wenn ein Schiff in dieser Phase ist (dann treffen die Folgen dieses Schiff). verpasst: Effekte wie bei Ereignissen.
    stoerfall: {
      chance: 0.07,           // je Woche (mal Ereignisfaktor der Schwierigkeit); vorher 0.14, zu viele Unterbrechungen
      frist: 9,
      liste: [
        { id: 'funken', ort: 'fertigung', phasen: ['paneele', 'sektionen'], titel: 'Funkenflug in der Fertigung',
          behoben: 'Funkenflug gelöscht, bevor die Abdeckplane Feuer fing.',
          verpasst: { geld: -30000, mehrarbeit: { aktiv: 0.05 }, text: 'Die Abdeckplane hat gebrannt. Löschen, lüften, aufräumen: Die Fertigung verliert Zeit.' } },
        { id: 'kran', ort: 'dock', phasen: ['dock'], titel: 'Brückenkran klemmt mit Block am Haken',
          behoben: 'Kranführerin und Elektriker haben die Bremse gelöst. Der Block hängt wieder ruhig.',
          verpasst: { geld: -20000, mehrarbeit: { dock: 0.08 }, text: 'Der Block hing eine Schicht lang fest. Die Montage im Dock muss das aufholen.' } },
        { id: 'helm', ort: 'pier', phasen: ['ausruestung', 'nachbesserung'], titel: 'Jemand steht ohne Helm unter dem Pierkran',
          behoben: 'Helm auf, Kaffee danach. Keiner hat etwas abbekommen.',
          verpasst: { geld: -25000, ruf: -1, text: 'Das Amt für Arbeitsschutz war zufällig da. Bußgeld und eine Notiz in der Akte.' } },
        { id: 'kabel', ort: 'pier', phasen: ['ausruestung'], titel: 'Kabeltrommel rollt auf die Kaikante zu',
          behoben: 'Trommel gestoppt, Keil drunter. Das Kabel bleibt trocken.',
          verpasst: { geld: -35000, text: 'Platsch. Die Kabeltrommel liegt im Hafenbecken, neues Kabel ist bestellt.' } },
        { id: 'lkw', ort: 'stahllager', titel: 'Lkw mit Stahlplatten wartet, keiner lädt ab',
          behoben: 'Stapler ist da, die Platten liegen im Lager.',
          verpasst: { geld: -15000, text: 'Der Fahrer hat stundenlang gewartet. Die Spedition berechnet Standgeld.' } },
        { id: 'stapler', ort: 'blocklager', phasen: ['bloecke'], titel: 'Stapler hat Paletten mit Schweißdraht umgefahren',
          behoben: 'Paletten wieder aufgestellt, der Draht ist trocken geblieben.',
          verpasst: { geld: -20000, text: 'Der Schweißdraht lag im Regen und ist hin. Neuer Draht kostet.' } },
        { id: 'fritteuse', ort: 'kantine', titel: 'In der Kantine qualmt die Fritteuse',
          behoben: 'Deckel drauf, Fenster auf. Es gibt trotzdem Pommes.',
          verpasst: { geld: -12000, muede: 8, text: 'Die Kantine bleibt heute zu. Mittag aus der Brotdose, die Laune sinkt.' } }
      ]
    },
    ziele: [
      { id: 'erstes',     text: 'Das erste Schiff abliefern',                bedingung: { art: 'abgeliefert' },              belohnung: { geld: 150000 } },
      { id: 'steuer',     text: 'Selbst die Ems hinab, ohne Grundberührung', bedingung: { art: 'sauberGefahren' },           belohnung: { geld: 100000 } },
      { id: 'kran',       text: 'Selbst am Kran: alle Blöcke sauber gesetzt', bedingung: { art: 'sauberGesetzt' },            belohnung: { geld: 100000 } },
      { id: 'stoerung',   text: 'Fünf Störfälle rechtzeitig beheben',        bedingung: { art: 'stoerfaelleBehoben', soll: 5 }, belohnung: { geld: 150000 } },
      { id: 'puenktlich', text: 'Zwei Schiffe pünktlich abliefern',          bedingung: { art: 'puenktlich', soll: 2 },      belohnung: { ruf: 2 } },
      { id: 'qualitaet',  text: 'Ein Schiff mit Qualität 80 im Schnitt',     bedingung: { art: 'besteQualitaet', soll: 80 }, belohnung: { ruf: 2 } },
      { id: 'sozial',     text: 'Das neue Sozialgebäude bauen',              bedingung: { art: 'ausbau', id: 'sozial' },     belohnung: { ruf: 1 } },
      { id: 'ausbau3',    text: 'Drei Ausbauten fertigstellen',              bedingung: { art: 'ausbauten', soll: 3 },       belohnung: { geld: 250000 } },
      { id: 'faehre',     text: 'Eine Fähre abliefern',                      bedingung: { art: 'typ', id: 'faehre' },        belohnung: { geld: 300000 } },
      { id: 'drei',       text: 'Drei Aufträge gleichzeitig in Arbeit',      bedingung: { art: 'gleichzeitig', soll: 3 },    belohnung: { geld: 250000 } },
      { id: 'ruf50',      text: 'Ruf 50 erreichen',                          bedingung: { art: 'ruf', soll: 50 },            belohnung: { geld: 400000 } },
      { id: 'gastanker',  text: 'Einen Gastanker abliefern',                 bedingung: { art: 'typ', id: 'gastanker' },     belohnung: { geld: 500000 } },
      { id: 'halle2',     text: 'Dockhalle 2 in Betrieb nehmen',             bedingung: { art: 'ausbau', id: 'dockhalle2' }, belohnung: { ruf: 2 } },
      { id: 'zehn',       text: 'Zehn Schiffe abliefern',                    bedingung: { art: 'abgeliefert', soll: 10 },    belohnung: { geld: 1000000 } }
    ],

    // Alle Kunden erfunden.
    // Ausbildung: Azubis beginnen jedes Jahr in KW startKw (1. August), lernen dauer Wochen, kosten lohn je Woche und werden dann
    // Stammkräfte ohne Einstellkosten. Jede selbst ausgebildete Stammkraft hebt die Qualität im Gewerk um qualitaetJe (höchstens max).
    // reihe: in diese Gewerke gehen die Azubis der Reihe nach. Schon in der Ausbildung helfen sie mit: je Azubi hilfe mehr Leistung im Gewerk.
    lehre: { startKw: 32, dauer: 104, lohn: 900, hilfe: 0.03, qualitaetJe: 1, qualitaetMax: 4,
      reihe: ['stahl', 'elektro', 'maschine', 'stahl', 'innenausbau', 'technik'] },
    // Meister: höchstens eine Person je Gewerk, ab Ruf ab. Erst nach der Einarbeitung wirksam. Nach dienst Wochen Ruhestand,
    // vorwarnung Wochen vorher kommt der Hinweis: Wer jetzt eine Nachfolge einstellt, hat keine Lücke.
    // Mit eigenem Nachwuchs (Lehrwerkstatt) kommt die Nachfolge aus den eigenen Reihen: ohne Antrittsgeld und gleich eingearbeitet.
    meister: { ab: 30, gehalt: 3200, antritt: 30000, einarbeitung: 8, vorwarnung: 26, dienst: [180, 300], leistung: 0.06, qualitaet: 4,
      namen: {
        stahl: ['Anke Tammen', 'Hinrich Bruns', 'Okke Janssen', 'Gesine Poppen'],
        maschine: ['Gerd Ihnen', 'Talea Freese', 'Remmer Lüpkes', 'Hilke Bents'],
        elektro: ['Insa Wübben', 'Folkert Gerdes', 'Imke Saathoff', 'Uwe Kramer'],
        technik: ['Tjark Buss', 'Swantje Hayen', 'Enno Schoon', 'Meike Rademacher'],
        innenausbau: ['Wiebke Dirks', 'Harm Ennen', 'Frauke Lammers', 'Bernd Oltmanns']
      } },
    // Sonderwünsche beim Vertrag: im Angebot ankreuzen. preis = Aufschlag aufs Angebot, wochen = mehr Frist,
    // arbeit = Mehrarbeit je Arbeitspaket (Anteil), risiko = erste Probefahrt je Gewerk um so viel schwerer.
    // Jedes Angebot bringt mit chance einen Wunsch mit, dann mit chance noch einen (höchstens).
    extras: {
      chance: 0.7, hoechstens: 2,
      liste: {
        pool: { name: 'Pool an Deck', typen: ['faehre', 'kreuzfahrtschiff', 'grosskreuzer'], preis: 0.04, wochen: 2,
          arbeit: { innenausbau: 0.15, technik: 0.1 }, risiko: { technik: 4 }, text: 'Ein Becken auf dem Sonnendeck mit Pumpen und Filtern.' },
        glasdach: { name: 'Glasdach über dem Atrium', typen: ['faehre', 'kreuzfahrtschiff', 'grosskreuzer'], preis: 0.05, wochen: 2,
          arbeit: { sektionen: 0.1, innenausbau: 0.15 }, risiko: { innenausbau: 4 }, text: 'Viel Licht für die Gäste, viel Dichtungsarbeit für die Werft.' },
        eisklasse: { name: 'Eisklasse', typen: ['tiertransporter', 'faehre', 'gastanker'], preis: 0.06, wochen: 2,
          arbeit: { paneele: 0.15, sektionen: 0.15, bloecke: 0.1 }, risiko: { stahl: 4 }, text: 'Dickere Platten und ein verstärkter Bug für Fahrten im Eis.' },
        helideck: { name: 'Hubschrauberdeck', typen: ['gastanker', 'kreuzfahrtschiff', 'grosskreuzer'], preis: 0.03, wochen: 1,
          arbeit: { sektionen: 0.05, technik: 0.1 }, risiko: { technik: 3 }, text: 'Eine Landefläche am Bug mit Befeuerung.' },
        rotorsegel: { name: 'Rotorsegel', typen: ['tiertransporter', 'faehre', 'gastanker'], preis: 0.05, wochen: 2,
          arbeit: { maschine: 0.2, elektro: 0.08 }, risiko: { maschine: 4 }, text: 'Drehende Zylinder an Deck, die Wind in Vortrieb verwandeln.' }
      }
    },
    // Reparatur und Umbau: fremde Schiffe liegen außen am Pier. Gearbeitet wird nur mit Leuten, die bei den Neubauten
    // nichts zu tun haben (Lückenfüller). arbeit in Mann-Wochen, höchstens leute gleichzeitig, frist in Wochen ab Annahme.
    // Bezahlt wird bei Fertigstellung: preis − material (bei Annahme fällig), je Woche Verspätung strafe vom Preis weniger.
    // Je Woche kommt mit chance eine Anfrage (wenn keine offen ist und der Liegeplatz frei), gültig gueltig Wochen.
    reparatur: {
      chance: 0.15, gueltig: [4, 7], strafe: 0.05, rufPuenktlich: 1, rufSpaet: -1,
      namen: ['Gretje', 'Nordstern', 'Borkumer Möwe', 'Leda', 'Hilde Behrens', 'Ostfriesland II', 'Dollart', 'Jümme', 'Wattläufer', 'Seehund', 'Marienhafe', 'Rheiderland'],
      arten: [
        { id: 'rumpf',    name: 'Rumpfschaden ausbessern',         gewerk: 'stahl',       arbeit: 30, leute: 8, frist: 7,  preis: 300000,  material: 110000, ruf: 0,
          typen: ['hafenschlepper', 'tiertransporter'], text: 'Eine Beule am Bug nach einer Begegnung mit der Kaimauer.' },
        { id: 'maschine', name: 'Hauptmaschine überholen',         gewerk: 'maschine',    arbeit: 26, leute: 5, frist: 9,  preis: 390000,  material: 170000, ruf: 0,
          typen: ['tiertransporter', 'faehre'], text: 'Zerlegen, Lager tauschen, neu einstellen.' },
        { id: 'ballast',  name: 'Ballastwasser-Anlage nachrüsten',  gewerk: 'elektro',     arbeit: 24, leute: 5, frist: 8,  preis: 340000,  material: 160000, ruf: 35,
          typen: ['tiertransporter', 'faehre', 'gastanker'], text: 'Filter und Steuerung, damit keine fremden Arten im Ballastwasser reisen.' },
        { id: 'kabinen',  name: 'Kabinen erneuern',                gewerk: 'innenausbau', arbeit: 40, leute: 8, frist: 10, preis: 520000,  material: 230000, ruf: 38,
          typen: ['faehre'], text: 'Neue Betten, neue Bäder, neuer Teppich. Der alte roch nach 1998.' },
        { id: 'lng',      name: 'Umbau auf Flüssiggas',            gewerk: 'technik',     arbeit: 36, leute: 6, frist: 12, preis: 800000,  material: 420000, ruf: 45,
          typen: ['faehre', 'gastanker'], text: 'Neue Tanks, neue Leitungen, neue Steuerung: sauberer fahren.' }
      ]
    },
    // Ausschreibung: Bei großen Anfragen (ab abPreis) bietet mit chance eine Konkurrenzwerft mit (erfunden).
    // Zuschlag = basis + (eigener Ruf − Ruf der Konkurrenz) × proRuf + Gebot, begrenzt auf min bis max.
    // Gewinnt die Konkurrenz, steigt ihr Ruf um sieg, verliert sie, sinkt er um niederlage (zwischen rufMin und rufMax).
    ausschreibung: {
      abPreis: 6500000, chance: 0.6, basis: 0.55, proRuf: 0.012, min: 0.1, max: 0.92,
      rivale: { name: 'Kranstedt-Werft', ort: 'an der Weser', ruf: 42, sieg: 1, niederlage: -1, rufMin: 30, rufMax: 80 },
      gebote: {
        knapp:  { name: 'Knapp', text: 'Preis −8 %', preis: -0.08, chance: 0.22 },
        normal: { name: 'Normal', text: 'Preis wie angefragt', preis: 0, chance: 0 },
        hoch:   { name: 'Mit Aufschlag', text: 'Preis +8 %', preis: 0.08, chance: -0.22 }
      }
    },
    // Herausforderungen: Startszenarien mit eigenem Ziel (Wahl beim Neustart). start ersetzt Startwerte (geld, ruf, preisIndex),
    // bevorzugt = dieser Schiffstyp kommt bei Anfragen mit anteil häufiger. ziel: abgeliefert/puenktlich (Anzahl) oder typ + anzahl.
    // bis = spätestens in dieser Spielwoche, ohneVerspaetung = das erste verspätete Schiff beendet die Herausforderung.
    herausforderungen: {
      kasse: { name: 'Knappe Kasse', text: 'Nur 700.000 € auf dem Konto, der Stahl ist teuer. Liefere 5 Schiffe ab, bevor Woche 125 um ist.',
        start: { geld: 700000, preisIndex: 1.2 }, ziel: { art: 'abgeliefert', anzahl: 5 }, bis: 125 },
      faehren: { name: 'Fährlinie', text: 'Eine Fährreederei will ihre Flotte erneuern. Start mit Ruf 40. Liefere 4 Fähren ab, bis Woche 230.',
        start: { ruf: 40, geld: 2200000 }, bevorzugt: { typ: 'faehre', anteil: 0.6 }, ziel: { art: 'typ', typ: 'faehre', anzahl: 4 }, bis: 230 },
      ehrenwort: { name: 'Ehrenwort', text: 'Liefere 5 Schiffe pünktlich ab. Ein einziges verspätetes Schiff, und die Herausforderung ist verloren.',
        ziel: { art: 'puenktlich', anzahl: 5 }, ohneVerspaetung: true },
      wettlauf: { name: 'Wettlauf', text: 'Liefere ein Kreuzfahrtschiff ab, bevor Woche 280 um ist. Die Uhr läuft ab dem ersten Tag.',
        start: { geld: 1800000 }, ziel: { art: 'typ', typ: 'kreuzfahrtschiff', anzahl: 1 }, bis: 280 }
    },
    // Jahresrückblick in KW 1: Zahlen des alten Jahres und eine Schlagzeile aus dem „Ems-Kurier“ (Zeitung erfunden).
    // Die erste passende Schlagzeile gilt (wann: gewinn, verlust, rekord, puenktlich, keine, sonst).
    rueckblick: {
      zeitung: 'Ems-Kurier',
      schlagzeilen: [
        { wann: 'keine', titel: 'Fehnwerft übt noch', text: 'Kein einziges Schiff hat in diesem Jahr die Halle verlassen. Die Werft spricht von „Vorbereitung“. Die Möwen am Pier warten geduldig.' },
        { wann: 'rekord', titel: 'Rekordjahr an der Ems', text: 'So viele Schiffe wie nie, und alle schwimmen. In der Kantine gab es Kuchen, sogar für die Leiharbeiter.' },
        { wann: 'puenktlich', titel: 'Pünktlich wie die Ebbe', text: 'Jedes Schiff kam rechtzeitig. Die Reedereien sind so zufrieden, dass sie schon wieder anrufen.' },
        { wann: 'gewinn', titel: 'Fehnwerft schreibt schwarze Zahlen', text: 'Die Kasse stimmt. Die Geschäftsführung bleibt bescheiden und bestellt nur eine zweite Kaffeemaschine.' },
        { wann: 'verlust', titel: 'Schweres Wasser für die Fehnwerft', text: 'Das Jahr hat Geld gekostet. Die Belegschaft bleibt gelassen: „Schiffe bauen war noch nie ein Sprint.“' },
        { wann: 'sonst', titel: 'Ein Jahr wie ein Werktag', text: 'Viel Arbeit, ein paar Sorgen, ein paar Schiffe. In Papenburg nennt man das solide.' }
      ]
    },
    // Besucherzentrum: Einnahmen je Woche = proWoche × wirkung.besucher × Saison × (1 + (Ruf − 40) × rufFaktor).
    // Im Sommer (KW sommer[0] bis sommer[1]) kommen mehr Gäste, im Winter weniger.
    besucher: { proWoche: 10000, sommer: [18, 40], sommerFaktor: 1.5, winterFaktor: 0.6, rufFaktor: 0.02 },
    // Reedereien: Zufriedenheit 0–100 je Kunde (nicht beim festen Kunden des Hafenschleppers).
    // Ab stammAb Stammkunde: fragt öfter an (gewicht), zahlt mehr (preis), bestellt nach guter Ablieferung oft nach (folge).
    // Unter veraergert fragt die Reederei nicht mehr an. Jede Woche läuft der Wert um anpassung zurück zu start.
    reedereien: {
      start: 50, anpassung: 0.015, stammAb: 75, stammBis: 65, veraergert: 25,   // Stammkunde ab 75, bleibt es bis unter 65
      stamm: { gewicht: 3, preis: 0.05, folge: 0.5 },
      ablieferung: { puenktlich: 12, gut: 8, proWocheSpaet: -3, maxSpaet: -24, nachlass: -10 },
      gewaehrleistung: -8,
      besuch: { kosten: 40000, plus: 12, sperre: 10 },
      fest: { kosten: 250000, plus: 10, sperre: 52, wochen: 20, abstand: 0.5 }
    },
    kunden: [
      { name: 'Reederei Kielwasser & Söhne', wankelmut: 0.3 },
      { name: 'Wattenblick Fährlinien',      wankelmut: 0.5 },
      { name: 'Nordkap Gasfahrt KG',         wankelmut: 0.2 },
      { name: 'Levante Viehfracht AG',       wankelmut: 0.4 },
      { name: 'Fischkopp Logistik GmbH',     wankelmut: 0.6 },
      { name: 'Seebären Charter AG',         wankelmut: 0.8 }
    ],

    angebote: {
      anzahl: 3,
      abstandWochen: [3, 6],
      gueltigWochen: [8, 14],
      preisStreuung: [0.92, 1.12],
      fristStreuung: [0.85, 1.3],
      fristPreisKopplung: 0.5    // knappe Frist = mehr Geld
    },

    ruf: {
      abgeliefert: 2,
      puenktlich: 5,
      proWocheVerspaetet: -2,
      maxVerspaetung: -15,
      qualitaetGutAb: 80,
      qualitaetGut: 4,
      preisBonusProRuf: 0.003,
      rufBonusChance: 0.004       // Ruf-Punkte erhöhen Verhandlungschancen
    },

    ereignisse: {
      chanceProWoche: 0.08,   // vorher 0.12: zu viele Unterbrechungen (11.12.)
      pause: 6,
      flavorChance: 0.06
    },

    /* --- Ereignisse ------------------------------------------------------
       zufall:true  -> kann jede Woche auftreten, wenn "wann" passt
       Platzhalter in {geschweiften Klammern} füllt die Logik.
       Effekte: geld, geldProKopf, ruf, stopp, stoppAlle, mehrarbeit, qualitaet,
       maengel, maengelWeg, muede (Erschöpfung +/-), preisAnteil, frist, lohnFaktor, personal,
       materialAufschlag, preisIndex, expressLieferung, improvisieren, abnahmeOk,
       kontextGeld, chance, wennMaengel, spezial, text, tutorial (true = Tutorial an, false = aus)
       beimAusloesen: Effekte, die schon beim Auftreten wirken (z. B. Preissprung)
       ohneKlick: true -> Ereignis mit nur einer Antwort wird sofort ausgeführt (main.js), kein Fenster
       -------------------------------------------------------------------- */
    ereignisListe: [
      {
        id: 'willkommen',
        titel: 'Willkommen bei der Fehnwerft in Papenburg',
        text: 'Du leitest jetzt die Fehnwerft an der Ems: eine überdachte Dockhalle, eine Fertigungshalle, ein Ausrüstungspier und eine Belegschaft, die ihr Handwerk kann. Die Bank glaubt an dich. Vorsichtig.\n\nSo geht es: Nimm links unten einen Auftrag an und wähle Lieferanten. Gebaut wird in Blöcken: Platten schneiden, Paneele schweißen, Sektionen mit Leitungen bauen, Blöcke fügen, im Dock montieren. Danach wird ausgedockt und am Pier ausgerüstet.\n\nDie Kunden zahlen 20 % an und 80 % erst bei Ablieferung. Den Rest finanzierst du mit Baukredit. Leute ohne Arbeit kosten trotzdem Lohn.\n\nTermin, Budget, Qualität: Such dir zwei aus. Meistens eins.',
        optionen: [
          { label: 'Mit Tutorial starten', desc: 'Kurze Führung durch die Werft, danach Erklärungen immer dann, wenn etwas zum ersten Mal passiert. Empfohlen beim ersten Spiel.', effekt: { tutorial: true } },
          { label: 'Ohne Tutorial, an die Arbeit', desc: 'Der Kaffee in der Meisterbude ist schon kalt. Die Anleitung gibt es jederzeit unter „?“.', effekt: { tutorial: false } }
        ]
      },
      {
        id: 'lieferverzug',
        titel: 'Lieferung kommt zu spät',
        text: '{lieferant} meldet: Die Lieferung „{material}" für die „{schiff}" verspätet sich um {wochen} Wochen. Begründung: „Logistik". Mehr war nicht zu erfahren.',
        optionen: [
          { label: 'Abwarten', desc: 'Kostet nichts außer {wochen} Wochen und Nerven.',
            effekt: { text: 'Wir warten. Die Kaffeemaschine freut sich über die Auslastung.' } },
          { label: 'Express beim Premium-Lieferanten', desc: 'Kommt nächste Woche. Kostet {express} zusätzlich.',
            effekt: { expressLieferung: true, text: 'Express bestellt. Der Lieferwagen hat sogar geblinkt.' } },
          { label: 'Mit Restbeständen improvisieren', desc: 'Sofort weiter mit dem, was im Lager liegt ({improvisieren}). Qualität leidet, Mängel wahrscheinlich.',
            effekt: { improvisieren: true, text: 'Improvisiert. Das Lager ist jetzt aufgeräumter als je zuvor.' } }
        ]
      },
      {
        id: 'abnahme',
        titel: 'Klassenabnahme durchgefallen',
        text: 'Der Gutachter von „Seefest e.V." hat an den Schweißnähten der „{schiff}" geklopft, die Stirn gerunzelt und „So nicht" gesagt. Ohne Abnahme wird nicht ausgedockt.',
        optionen: [
          { label: 'Nacharbeiten', desc: 'Nähte auffräsen und neu schweißen: rund 20 % mehr Dockarbeit, danach sauber.',
            effekt: { mehrarbeit: { dock: 0.2 }, maengelWeg: 'stahl', qualitaet: { stahl: 4 }, text: 'Es wird nachgeschweißt. Die Funken sind diesmal ehrlicher.' } },
          { label: 'Sonderprüfung mit Ultraschall', desc: 'Kostet 60.000 €. Mit Glück war alles ein Missverständnis.',
            effekt: { geld: -60000, chance: { p: 0.55,
              ja: { abnahmeOk: true, text: 'Ultraschall sagt: geht so. Gutachter sagt: geht.' },
              nein: { mehrarbeit: { dock: 0.2 }, maengelWeg: 'stahl', text: 'Ultraschall sagt: Löcher. Also doch nacharbeiten.' } } } },
          { label: 'Mit Auflage weiterbauen', desc: 'Sofort weiter. Der Ruf leidet, und die Mängel bleiben im Schiff.',
            effekt: { abnahmeOk: true, ruf: -4, text: 'Mit Auflage weiter. Der Gutachter hat sich deinen Namen notiert.' } }
        ]
      },
      {
        id: 'krise_beginn',
        titel: 'Die Krise ist da',
        text: 'Die Reedereien sind verunsichert, Neubauten werden verschoben. Gleichzeitig steigen die Stahlpreise, und deine Verträge sind Festpreisverträge.\n\nRund {kriseWochen} Wochen lang kommen keine neuen Anfragen. Kunden in früher Bauphase könnten stornieren. Wird das Geld knapp, musst du über die Rettung der Werft entscheiden.',
        beimAusloesen: { preisIndex: 0.25 },
        optionen: [
          { label: 'Gürtel enger schnallen', desc: 'Leiharbeit prüfen, Kredit im Blick behalten, durchhalten.', effekt: {} }
        ]
      },
      {
        id: 'storno',
        titel: 'Storno: „{schiff}"',
        text: '{kunde} will den Auftrag für die „{schiff}" stornieren. Die Anzahlung von {anzahlung} bleibt bei dir, mehr gibt es nicht. Geleistete Arbeit und schon bezahltes Material sind verloren.',
        optionen: [
          { label: 'Storno annehmen', desc: 'Das Dock wird frei für den nächsten Auftrag. Ruf −1.', effekt: { spezial: 'storno' } },
          { label: 'Kunden mit Nachlass halten', desc: 'Preis sinkt um {halteNachlass}, dafür bleibt der Auftrag.', effekt: { spezial: 'halten' } }
        ]
      },
      {
        id: 'rettung',
        titel: 'Rettung der Werft',
        text: 'Das Konto ist im Minus, die Kreditlinie fast ausgeschöpft. Die Bank will einen Plan sehen, und zwar heute.',
        optionen: [
          { label: 'Sanierung aus eigener Kraft', desc: '{sanierungStamm} % der Stammbelegschaft gehen, Ruf {sanierungRuf}. Die Bank erhöht dafür die Kreditlinie um {sanierungLinie}.', effekt: { spezial: 'sanierung' } },
          { label: 'Staatseinstieg', desc: 'Bund und Land übernehmen {staatAnteil} % und geben {staatGeld} plus Bürgschaften. Auflagen: weniger Stammpersonal, höhere Löhne durch Mitbestimmung, kein „Unter Druck“. Für den Sieg musst du die Anteile später für {staatRueckkauf} zurückkaufen.', effekt: { spezial: 'staat' } },
          { label: 'Turku verkaufen', desc: '{turkuGeld} sofort. Turku baut danach auf eigene Rechnung Kreuzfahrtschiffe und schnappt dir Anfragen weg.', effekt: { spezial: 'turku' } }
        ]
      },
      {
        id: 'krise_ende',
        ohneKlick: true,   // nur eine Antwort: läuft ohne Fenster durch, Titel als Einblendung
        titel: 'Die Krise flaut ab',
        text: 'Die ersten Reedereien rufen wieder an. Der Stahlpreis gibt etwas nach. Wer jetzt noch steht, hat gute Karten.',
        beimAusloesen: { preisIndex: -0.15 },
        optionen: [
          { label: 'Durchatmen', desc: 'Und dann sofort Angebote schreiben.', effekt: {} }
        ]
      },
      {
        id: 'ems',
        titel: 'Emsüberführung der „{schiff}"',
        text: 'Die „{schiff}" ist fertig ausgerüstet und muss die Ems hinab zur Nordsee: rückwärts, mit Schleppern, durch geöffnete Brücken und das Emssperrwerk. Tiefgang {tiefgang} m.\n\n{emsLage}\n\nRisiko einer Grundberührung jetzt: {emsRisiko}.',
        optionen: [
          { label: 'Jetzt überführen (Lotsen fahren)', desc: 'Kosten {emsKosten}. Bei einer Grundberührung wird es teuer und dauert länger.', effekt: { spezial: 'emsJetzt' } },
          { label: 'Eine Woche warten', desc: 'Schlepper und Lotsen bleiben in Bereitschaft: {emsWarten}. Vielleicht wird das Wetter besser.', effekt: { spezial: 'emsWarten' } },
          { label: 'Auf ein passendes Stau-Fenster warten', desc: '{emsFenster}', effekt: { spezial: 'emsFenster' } },
          { label: 'Selbst ans Steuer', desc: 'Kosten {emsKosten}. Du lenkst die „{schiff}" mit den Schleppern die Ems hinab. Saubere Fahrt bringt Ruf, jede Grundberührung kostet.',
            effekt: { spezial: 'emsSteuern' } }
        ]
      },
      {
        id: 'probefahrt_ok',
        ohneKlick: true,   // danach kommt ohnehin der Ablieferungsbericht
        titel: 'Probefahrt bestanden!',
        text: 'Die „{schiff}" ist zurück. Alles hat gehalten, sogar der Kapitän. Der Kunde sucht noch nach etwas zum Meckern und findet nichts.',
        optionen: [
          { label: 'Abliefern', desc: 'Unterschrift, Handschlag, Sekt aus Plastikbechern.', effekt: { spezial: 'abliefern' } }
        ]
      },
      {
        id: 'probefahrt_mangel',
        titel: 'Probefahrt: {anzahl} System(e) durchgefallen',
        text: 'Die „{schiff}" ist zurück. Der Kunde auch, mit Klemmbrett. Vertraglich verlangte Qualität: {minQ}.',
        optionen: [
          { label: 'Nachbessern', desc: 'Zurück an den Kai, gezielt nacharbeiten, noch einmal raus. Kostet Zeit und Löhne.',
            effekt: { spezial: 'nachbessern' } },
          { label: 'Mit Preisnachlass abliefern', desc: 'Wir räumen ein, was nicht zu leugnen ist: {nachlass} weniger, Ruf −{rufNachlass}.',
            effekt: { spezial: 'nachlass' } },
          { label: 'Augen zu und abliefern', desc: 'Volles Geld, kleiner Ruf-Kratzer. Mängel melden sich aber gern später als Gewährleistungsfall.',
            effekt: { spezial: 'schweigen' } }
        ]
      },
      {
        id: 'gewaehrleistung',
        titel: 'Gewährleistung: „{schiff}"',
        text: '{kunde} meldet sich. Mängel, die wir „übersehen" haben, haben sich zurückgemeldet. Gefordert werden {kosten}.',
        optionen: [
          { label: 'Zahlen', desc: 'Teuer, aber leise.', effekt: { kontextGeld: -1, text: 'Gezahlt. Leise, aber teuer.' } },
          { label: 'Auf einen Streit ankommen lassen', desc: 'Mit gutem Ruf vielleicht gratis. Wenn nicht: teurer und laut.',
            effekt: { chance: { p: 0.35, rufBonus: true,
              ja: { text: 'Der Anwalt des Kunden ist im Urlaub. Wir zahlen nichts.' },
              nein: { kontextGeld: -1.5, ruf: -5, text: 'Verloren. Teurer als Zahlen und in der Zeitung.' } } } }
        ]
      },
      {
        id: 'stahlpreis', zufall: true, gewicht: 8, wann: { materialOffen: 'stahl' },
        beimAusloesen: { preisIndex: 0.2 },
        titel: 'Stahlpreis springt',
        text: 'Über Nacht ist der Materialpreis-Index um 20 Punkte gestiegen. Alle offenen Bestellungen ohne Festpreis werden teurer, auch der Stahl für die „{schiff}". Der Vertrag mit dem Kunden ist aber ein Festpreisvertrag.',
        optionen: [
          { label: 'Hinnehmen', desc: 'Die Mehrkosten trägt die Werft. Sonst bleibt alles, wie es ist.',
            effekt: { text: 'Hingenommen. Der Stahlhändler hat sich bedankt. Glaubhaft.' } },
          { label: 'Stahl aus einem Restposten nehmen', desc: 'Gleicht den Preissprung beim Stahl aus, aber der Restposten ist nicht erste Wahl. Rumpfqualität leidet.',
            effekt: { materialAufschlag: { stahl: -0.17 }, qualitaet: { stahl: -7 }, maengel: { stahl: 1 }, text: 'Restposten bestellt. Auf einigen Platten steht noch „Muster".' } },
          { label: 'Kunden um eine Preisgleitklausel bitten', desc: 'Mit gutem Ruf zahlt der Kunde einen Teil mit. Sonst ist er verstimmt.',
            effekt: { chance: { p: 0.3, rufBonus: true,
              ja: { preisAnteil: 0.03, text: 'Der Kunde zahlt einen Zuschlag. Er war gut gelaunt, es war Freitag.' },
              nein: { ruf: -3, text: 'Der Kunde lehnt ab und erzählt es weiter.' } } } }
        ]
      },
      {
        id: 'grippe', zufall: true, gewicht: 4, wann: { phase: ['paneele', 'sektionen', 'bloecke', 'dock', 'ausruestung'] },
        titel: 'Grippewelle',
        text: 'Die halbe Mannschaft liegt flach, die andere Hälfte hustet. Die „{schiff}" wartet nicht.',
        optionen: [
          { label: 'Leiharbeiter als Ersatz', desc: 'Kostet 45.000 €, die Arbeit läuft weiter.',
            effekt: { geld: -45000, text: 'Ersatz ist da. Die Einarbeitung läuft nebenher, die Arbeit auch.' } },
          { label: 'Durchziehen mit Überstunden', desc: 'Kein Stillstand, aber müde Leute machen mehr Fehler. Erschöpfung +25 %.',
            effekt: { qualitaet: { aktiv: -5 }, maengel: { aktiv: 1 }, muede: 25, text: 'Durchgezogen. Das Pensum steht, schön sind nicht alle Nähte geworden.' } },
          { label: 'Auskurieren lassen', desc: '2 Wochen Stillstand an diesem Schiff. Danach sind alle wieder fit.',
            effekt: { stopp: 2, ruf: 1, text: 'Alle kurieren aus. Die Werft riecht nach Erkältungsbad.' } }
        ]
      },
      {
        id: 'gewerkschaft', zufall: true, gewicht: 2, wann: { minWoche: 12 },
        titel: 'Der Betriebsrat klopft an',
        text: 'Der Betriebsrat fordert mehr Lohn. Begründung: „Inflation, Rücken und Kran Nummer 2". Er meint es ernst, er hat Kekse mitgebracht.',
        optionen: [
          { label: 'Lohnerhöhung um 5 %', desc: 'Dauerhaft höhere Lohnkosten, dafür Frieden und etwas Ansehen.',
            effekt: { lohnFaktor: 0.05, ruf: 2, text: 'Lohnerhöhung beschlossen. Die Kekse waren gut.' } },
          { label: 'Einmalzahlung', desc: '{bonusKosten} sofort (1.500 € pro Kopf), dann ist erst mal Ruhe.',
            effekt: { geldProKopf: -1500, text: 'Einmalzahlung überwiesen. Die Stimmung hält bis zur nächsten Mail der Geschäftsleitung.' } },
          { label: 'Ablehnen', desc: 'Kostet nichts. Vielleicht. Streikgefahr.',
            effekt: { chance: { p: 0.5,
              ja: { text: 'Der Betriebsrat grummelt und geht. Die Kekse lässt er da.' },
              nein: { stoppAlle: 2, ruf: -2, text: 'Streik! Zwei Wochen steht alles still.' } } } }
        ]
      },
      {
        id: 'sturmwarnung', zufall: true, gewicht: 10, wann: { phase: ['ausruestung'], wetter: ['sturm'] },
        titel: 'Sturm über der Ems',
        text: 'Windstärke 9 am Ausrüstungspier. Die Dockhalle ist überdacht, der Pier nicht. Die „{schiff}" zerrt an den Festmachern.',
        optionen: [
          { label: 'Arbeiten an Deck einstellen', desc: '1 Woche Stillstand an diesem Schiff. Sicher ist sicher.',
            effekt: { stopp: 1, text: 'Deck geräumt, Leinen doppelt belegt. Drinnen wird Kaffee getrunken und gewartet.' } },
          { label: 'Weiterarbeiten', desc: 'Der Zeitplan hält. Wenn nichts passiert.',
            effekt: { chance: { p: 0.7,
              ja: { text: 'Alles hat gehalten. Die Leinen auch.' },
              nein: { geld: -90000, ruf: -5, stopp: 1, text: 'Eine Leine ist gebrochen, das Schiff hat den Pier geküsst. Teuer und gut sichtbar.' } } } }
        ]
      },
      {
        id: 'kran_defekt', zufall: true, gewicht: 3, wann: { phase: ['bloecke', 'dock'] },
        titel: 'Der Hallenkran macht Geräusche',
        text: 'Der große Brückenkran unter dem Hallendach quietscht in einer Tonart, die der Wartungsplan nicht kennt. Und er trägt gleich einen Block mit ein paar hundert Tonnen.',
        optionen: [
          { label: 'Sofort reparieren', desc: '50.000 € und 1 Woche Stillstand im Dock.',
            effekt: { geld: -50000, stopp: 1, text: 'Repariert. Der Kran quietscht jetzt in Dur.' } },
          { label: 'Mobilkran dazumieten', desc: '80.000 €, aber es geht ohne Pause weiter.',
            effekt: { geld: -80000, text: 'Mobilkran da. Er ist gelb und sehr selbstbewusst.' } },
          { label: 'Weiterlaufen lassen', desc: 'Wird schon. Oder er gibt ganz auf.',
            effekt: { chance: { p: 0.6,
              ja: { text: 'Das Quietschen hat aufgehört. Niemand weiß warum. Niemand fragt.' },
              nein: { geld: -120000, stopp: 3, text: 'Getriebeschaden. Drei Wochen Stillstand und eine sehr teure Rechnung.' } } } }
        ]
      },
      {
        id: 'kunde_aenderung', zufall: true, gewicht: 6, wann: { phase: ['ausruestung'], minFortschritt: 0.5, wankelmut: true },
        titel: 'Der Kunde hat eine Idee',
        text: '{kunde} möchte an der „{schiff}" „nur eine Kleinigkeit" ändern: andere Kabinenaufteilung, mehr Steckdosen, eine Espressomaschine auf der Brücke. Die Frist endet in {restWochen} Wochen.',
        optionen: [
          { label: 'Gegen Aufpreis umsetzen', desc: '+{aufpreis} und 2 Wochen mehr Frist, aber deutlich Mehrarbeit für Elektro und Innenausbau.',
            effekt: { preisAnteil: 0.05, frist: 2, mehrarbeit: { innenausbau: 0.3, elektro: 0.15 }, text: 'Umbau beschlossen. Die Espressomaschine bekommt einen eigenen Stromkreis.' } },
          { label: 'Freundlich ablehnen', desc: 'Kein Aufwand. Der Kunde ist beleidigt.',
            effekt: { ruf: -4, text: 'Abgelehnt. Der Kunde schreibt jetzt nur noch in Großbuchstaben.' } },
          { label: 'Aus Kulanz umsetzen', desc: 'Kostenlos und ohne mehr Frist. Der Kunde wird dich lieben, deine Buchhaltung nicht.',
            effekt: { mehrarbeit: { innenausbau: 0.3, elektro: 0.15 }, ruf: 5, text: 'Kulanz! Der Kunde erzählt es überall herum.' } }
        ]
      },
      {
        id: 'kunde_rumpf', zufall: true, gewicht: 5, wann: { phase: ['paneele', 'sektionen'], wankelmut: true },
        titel: 'Der Kunde will mehr Schiff',
        text: '{kunde} hat nachgerechnet: Die „{schiff}" soll einen zusätzlichen Tankraum und eine verstärkte Bugsektion bekommen. Jetzt, wo der Rumpf noch in Teilen in der Halle liegt. Die Frist endet in {restWochen} Wochen.',
        optionen: [
          { label: 'Gegen Aufpreis umsetzen', desc: '+{aufpreis} und 3 Wochen mehr Frist, aber deutlich mehr Arbeit an Blöcken, Dock und Maschine.',
            effekt: { preisAnteil: 0.05, frist: 3, mehrarbeit: { bloecke: 0.25, dock: 0.15, maschine: 0.1 }, text: 'Umgeplant. Die Konstrukteure zeichnen, die Schweißer seufzen.' } },
          { label: 'Freundlich ablehnen', desc: 'Kein Aufwand. Der Kunde ist verstimmt.',
            effekt: { ruf: -3, text: 'Abgelehnt. Der Kunde schreibt jetzt „mit freundlichen Grüßen" ohne „freundlichen".' } },
          { label: 'Aus Kulanz umsetzen', desc: 'Kostenlos und ohne mehr Frist. Gut für den Ruf, schlecht für den Termin.',
            effekt: { mehrarbeit: { bloecke: 0.25, dock: 0.15, maschine: 0.1 }, ruf: 4, text: 'Kulanz! Im Hafenbüro wird von dir gesprochen.' } }
        ]
      },
      {
        id: 'schneidanlage', zufall: true, gewicht: 4, wann: { phase: ['paneele', 'sektionen'] },
        titel: 'Die Schneidanlage steht',
        text: 'Die Plasmaschneidanlage in der Fertigungshalle hat mit einem Knall aufgehört zu schneiden. Ohne zugeschnittene Platten gibt es keine Paneele und keine Sektionen für die „{schiff}".',
        optionen: [
          { label: 'Ersatzteil per Express', desc: '70.000 € und 1 Woche Stillstand an diesem Schiff.',
            effekt: { geld: -70000, stopp: 1, text: 'Ersatzteil eingebaut. Die Anlage schneidet wieder, als wäre nichts gewesen.' } },
          { label: 'Zuschnitt auswärts vergeben', desc: '120.000 €, dafür kein Stillstand.',
            effekt: { geld: -120000, text: 'Ein Stahlhändler schneidet zu. Teuer, aber pünktlich.' } },
          { label: 'Mit Brennern von Hand', desc: 'Kostet nichts, aber 15 % mehr Sektionsarbeit und schlechtere Nähte.',
            effekt: { mehrarbeit: { sektionen: 0.15 }, qualitaet: { stahl: -4 }, muede: 10, text: 'Von Hand geschnitten. Die Kanten sind kreativ.' } }
        ]
      },
      {
        id: 'abwerbung', zufall: true, gewicht: 3, wann: { minWoche: 8, minStamm: 4 },
        titel: 'Abwerbeversuch',
        text: 'Die Yachtwerft „Glanz & Gloria" auf der anderen Hafenseite lockt deine Leute aus dem Gewerk {gewerkName} mit Dienstwagen und Obstkorb.',
        optionen: [
          { label: 'Gegenangebot: mehr Lohn', desc: 'Alle Lohnkosten steigen dauerhaft um 3 %.',
            effekt: { lohnFaktor: 0.03, text: 'Gegenangebot angenommen. Den Obstkorb gibt es jetzt auch bei uns. Ohne Obst.' } },
          { label: 'Ziehen lassen', desc: '2 Stammkräfte aus {gewerkName} gehen. Keine Abfindung, keine Tränen.',
            effekt: { personal: -2, text: 'Zwei Leute sind weg. Ihre Spinde sind noch abgeschlossen.' } },
          { label: 'Teamabend mit Grill', desc: '20.000 €. Klappt meistens.',
            effekt: { geld: -20000, chance: { p: 0.6,
              ja: { text: 'Bratwurst wirkt. Alle bleiben.' },
              nein: { personal: -1, text: 'Einer geht trotzdem. Zum Abschied gab es noch eine Wurst und gute Wünsche.' } } } }
        ]
      },
      {
        id: 'presse', zufall: true, gewicht: 3, wann: { phase: ['dock', 'ausruestung'] },
        titel: 'Die Lokalzeitung ruft an',
        text: 'Der „Hafenbote" möchte eine Reportage über die „{schiff}" machen. Mit Fotograf. Und Fragen.',
        optionen: [
          { label: 'Zulassen', desc: 'Gut für den Ruf. Außer, der Fotograf findet Pfusch.',
            effekt: { wennMaengel: {
              ja: { chance: { p: 0.5,
                ja: { ruf: 4, text: 'Schöne Fotos, nette Zeilen. Der Pfusch war gut versteckt.' },
                nein: { ruf: -5, text: 'Schlagzeile: „Werft mit Lücken". Mit Foto der Lücke.' } } },
              nein: { ruf: 4, text: 'Eine glänzende Reportage. Die Mutter des Schweißers hat sie eingerahmt.' } } } },
          { label: 'Ablehnen', desc: 'Keine Presse, kein Risiko, keine Werbung.',
            effekt: { text: 'Der Hafenbote schreibt stattdessen über einen entlaufenen Seehund.' } }
        ]
      },
      {
        id: 'verbesserung', zufall: true, gewicht: 3, wann: { phase: ['paneele', 'sektionen', 'bloecke', 'dock', 'ausruestung'] },
        titel: 'Ein Verbesserungsvorschlag',
        text: 'Ein Team aus der Fertigung schlägt vor, die Arbeitsfolge an der „{schiff}" umzustellen. Auf dem Papier spart das einiges. Auf dem Papier spart vieles einiges.',
        optionen: [
          { label: 'Sofort umstellen', desc: 'Wenn es klappt: weniger Arbeit. Wenn nicht: eine Woche Umstellung und ein paar Fehler.',
            effekt: { chance: { p: 0.5,
              ja: { mehrarbeit: { aktiv: -0.12 }, text: 'Es funktioniert. Das Team bekommt die Prämie aus dem Ideenwettbewerb.' },
              nein: { maengel: { aktiv: 1 }, stopp: 1, text: 'Die Umstellung braucht länger als gedacht. Eine Woche Eingewöhnung.' } } } },
          { label: 'Erst am nächsten Schiff testen', desc: 'Bewährt ist bewährt. Das Team ist etwas enttäuscht.',
            effekt: { text: 'Der Vorschlag kommt auf die Liste für das nächste Schiff.' } }
        ]
      },
      {
        id: 'arbeitsschutz', zufall: true, gewicht: 2, wann: { phase: ['paneele', 'sektionen', 'bloecke', 'dock', 'ausruestung'] },
        titel: 'Besuch vom Amt für Arbeitssicherheit',
        text: 'Eine Prüferin geht mit Klemmbrett über die Werft. Sie hat schon drei fehlende Helme notiert und einen Gabelstapler, der „anders" fährt.',
        optionen: [
          { label: 'Sofort alles abstellen', desc: '30.000 € und 1 Woche Stillstand. Danach vorbildlich.',
            effekt: { geld: -30000, stopp: 1, ruf: 2, text: 'Alles abgestellt. Sogar der Gabelstapler fährt jetzt geradeaus.' } },
          { label: 'Charmant diskutieren', desc: 'Vielleicht bleibt es bei einer Verwarnung.',
            effekt: { chance: { p: 0.45, rufBonus: true,
              ja: { text: 'Verwarnung. Und ein Lächeln. Diesmal.' },
              nein: { geld: -110000, ruf: -3, text: 'Bußgeld. Der Gabelstapler ist jetzt amtlich stillgelegt.' } } } }
        ]
      }
    ],

    probefahrtTexte: {
      stahl: {
        gut: ['Rumpf dicht. Der Gutachter wirkt enttäuscht.', 'Kein Tropfen im Vorschiff. Der Bootsmann sucht trotzdem.'],
        schlecht: ['Im Vorschiff steht Wasser. Der Bootsmann nennt es „Bonus-Ballast".', 'Eine Schweißnaht singt bei Seegang. Leider falsch.', 'Der Rumpf knarzt wie eine alte Treppe.']
      },
      maschine: {
        gut: ['Die Hauptmaschine schnurrt wie eine satte Katze.', 'Volle Fahrt voraus, ohne Gebet.'],
        schlecht: ['Die Hauptmaschine springt an. Beim dritten Versuch. Mit Gebet.', 'Schwarzer Qualm. Die Möwen haben Beschwerde eingereicht.', 'Bei Volllast vibriert der Kaffee aus der Tasse.']
      },
      elektro: {
        gut: ['Alle Lichter an, kein Funke, wo keiner hingehört.', 'Bordnetz stabil. Der Elektriker grinst.'],
        schlecht: ['Wer in der Messe Licht macht, startet das Bugstrahlruder.', 'Der Sicherungskasten wird warm. Sehr warm.', 'Halbes Schiff dunkel. Die andere Hälfte flackert dekorativ.']
      },
      technik: {
        gut: ['Lüftung, Pumpen und Ladungsanlage laufen wie im Lehrbuch.', 'Die Brücke tut, was man ihr sagt. Fast unheimlich.'],
        schlecht: ['Die Lüftung heizt im Sommerbetrieb.', 'Eine Pumpe läuft nur, wenn man freundlich mit ihr spricht.', 'Die Anzeige auf der Brücke meldet „Alles in Ordnung", während der Alarm piept.']
      },
      innenausbau: {
        gut: ['Türen schließen, Schränke klemmen nicht. Ein Wunder.', 'Der Kunde setzt sich in die Messe und will nicht mehr aufstehen.'],
        schlecht: ['Die Kabinentüren schließen. Manche sogar die richtigen.', 'Die Duschkabine entwässert in die Messe.', 'Bei Seegang wandern die Sofas.']
      }
    },

    logTexte: {
      flavor: [
        'Die Möwen am Werfthafen haben das Pierdach wieder zu ihrem Eigentum erklärt.',
        'Die Kaffeemaschine in der Meisterbude ist defekt. Die Krisensitzung dazu ist gut besucht.',
        'Die Kantine bietet heute Grünkohl. Die Schlange reicht fast bis zur Plasmabrennanlage.',
        'Der Werkschutz meldet: Eine Katze wohnt jetzt in der Fertigungshalle. Sie heißt ab sofort „Inspektorin".',
        'Ein Besucherbus bestaunt die Dockhalle. Sie lässt es sich nicht anmerken.',
        'Nebel über der Ems. Die Dockhalle ist trotzdem gut zu sehen. Sie ist schwer zu übersehen.',
        'Im Pausenraum wird darüber gestritten, ob eine Fähre ein Schiff oder ein Lebensgefühl ist.',
        'Ein Lehrling hat seine erste Naht geprüft bekommen: einwandfrei. Die Meisterbude spendiert Kuchen.'
      ]
    },

    // Tutorial: erst die Tour (ziel = CSS-Auswahl des hervorgehobenen Bereichs), dann Erklärungen beim ersten Mal.
    // Wann eine Erklärung kommt, steht in ui.js (TUT_WANN). Das Spiel ist angehalten, solange eine Karte offen ist.
    tutorial: {
      tour: [
        { ziel: null, titel: 'Kurze Führung',
          text: 'In zwei Minuten zeige ich dir, wo was steht und warum es wichtig ist. Das Spiel ist so lange angehalten. Später erkläre ich Neues genau dann, wenn es zum ersten Mal passiert.' },
        { ziel: '#buehne', titel: 'Deine Werft',
          text: 'Fertigungshalle, Dockhalle und Ausrüstungspier an der Ems. Was du entscheidest, siehst du hier passieren. Tippst du ein Gebäude an, öffnet sich ein Fenster mit passenden Einstellungen, zum Beispiel fürs Personal. Ziehen verschiebt das Bild, zwei Finger oder das Mausrad zoomen.' },
        { ziel: '#zeitleiste', titel: 'Die Zeit',
          text: 'Das Spiel läuft in Wochen. Pause hält alles an, 1×, 2× und 4× bestimmen das Tempo. Bei wichtigen Ereignissen hält das Spiel von selbst an. Pause kostet nichts: Lass dir am Anfang ruhig Zeit.' },
        { ziel: '#w-geld', titel: 'Kontostand',
          text: 'Dein Geld. Darunter steht, was jede Woche rein- oder rausgeht: Löhne, Material, Zinsen. Wichtig: Kunden zahlen 20 % bei Vertrag und 80 % erst bei Ablieferung. Bis dahin baust du auf eigene Rechnung.' },
        { ziel: '#w-kredit', titel: 'Baukredit und Materialpreis',
          text: 'Mit + nimmst du 500.000 € Kredit auf, mit − zahlst du zurück (rund 6 % Zinsen im Jahr). So überbrückst du die Zeit bis zur Restzahlung. Die Kreditlinie wächst mit Ruf und offenen Restzahlungen. „Material“ ist der Stahlpreis-Index: über 100 % ist Material gerade teurer als sonst.' },
        { ziel: '#w-ruf', titel: 'Ruf',
          text: 'Pünktliche, saubere Schiffe bringen Ruf, Verspätung und Mängel kosten ihn. Mehr Ruf bringt größere Aufträge: Fähre ab 38, Gastanker ab 48, Dockhalle 2 ab 50, Kreuzfahrtschiff ab 60. Wer ein Kreuzfahrtschiff abliefert, gewinnt das Spiel.' },
        { ziel: '#angebote', titel: 'Anfragen',
          text: 'Hier kommen Aufträge rein. Vier Zahlen zählen: Preis (was du bekommst), Frist (bis wann), Strafe pro Woche Verspätung und Mindestqualität (die muss jedes Gewerk bei der Probefahrt schaffen). Ein hoher Preis nützt nichts, wenn die Frist nicht zu halten ist.' },
        { ziel: '#personal', titel: 'Personal',
          text: 'Fünf Gewerke. Stammkräfte sind pro Woche günstiger, aber teuer zu entlassen. Leiharbeiter sind teurer, etwas langsamer und schlampiger, dafür jederzeit wieder weg. „Lage“: rot = es fehlen Leute, grün = passt, gelb = Leute ohne Arbeit. Auch wer nichts zu tun hat, kostet Lohn.' },
        { ziel: '#ziele', titel: 'Werftziele',
          text: 'Kleine Etappen mit Belohnung. Ein guter Wegweiser, wenn du nicht weißt, was als Nächstes dran ist.' },
        { ziel: '#log', titel: 'Logbuch',
          text: 'Hier steht, was passiert ist: Lieferungen, Zahlungen, Fortschritt. Wenn dich etwas überrascht, schau hier nach.' },
        { ziel: '#b-hilfe', titel: 'Anleitung und Einstellungen',
          text: 'Das ? öffnet die Anleitung zum Nachlesen. Dort kannst du das Tutorial auch neu starten. Das Zahnrad daneben stellt Ton, automatische Pausen und Schwierigkeit ein.' },
        { ziel: '#angebote', titel: 'Los geht’s',
          text: 'Nimm jetzt einen Auftrag an: Tippe bei einer Anfrage auf „Annehmen“. Für den Anfang ist der Hafenschlepper die sichere Wahl: klein und in rund 15 Wochen fertig. So siehst du schnell einmal den ganzen Ablauf bis zur Ablieferung. Danach wählst du Lieferanten, das erkläre ich dir dann.' }
      ],
      erstesMal: {
        lieferanten: { ziel: '.qskala', titel: 'Lieferanten wählen',
          text: 'Für jedes Material wählst du einen Lieferanten. Billig spart Geld, liefert aber oft zu spät und bringt versteckte Mängel. Solide ist der sichere Mittelweg. Premium ist teurer, pünktlich und liefert zum Festpreis, egal wie der Stahlpreis schwankt. Die Skala zeigt, ob deine Wahl reicht: gelber Strich = Mindestqualität, Punkt = voraussichtliche Qualität. Beim ersten Schiff: überall „Solide“ lassen und „Bestellen“.' },
        bau: { ziel: '#projekte', titel: 'Der Bau läuft',
          text: 'Gebaut wird in Blöcken: Platten schneiden und zu Paneelen schweißen, Sektionen bauen (Elektro verlegt dabei schon die Leitungen), Blöcke fügen. Fortschritt und Frist stehen in der Auftragskarte. Der Terminbalken zeigt, wann das Schiff mit deiner heutigen Belegschaft voraussichtlich fertig ist: grün mit Puffer, gelb knapp, rot zu spät. Dort stellst du auch das Arbeitstempo ein: „Unter Druck“ ist schneller, kostet Überstunden und bringt Pfusch, „Sorgfältig“ ist langsamer, aber sauber. Stell das Spiel jetzt auf 1× und schau zu.' },
        entscheidung: { ziel: null, titel: 'Eine Entscheidung',
          text: 'Ab und zu passiert etwas und du musst wählen. Das Spiel hält dafür an. Jede Möglichkeit hat Folgen für Geld, Termin oder Qualität. Mit „Fenster einklappen“ siehst du dir vorher in Ruhe die Zahlen an.' },
        stoerfall: { ziel: '#stoerfall', titel: 'Störfall',
          text: 'Ein Störfall muss behoben werden, bevor der Balken abläuft: Tippe auf „Eingreifen“ (oder aufs blinkende Warnzeichen im Bild). Verpasst du ihn, kostet das Geld, Zeit oder Qualität. Die Uhr steht, solange dieses Fenster offen ist.' },
        geld: { ziel: '#w-kredit', titel: 'Konto im Minus',
          text: 'Kein Grund zur Panik, das ist beim Bauen normal: Die 80 % vom Kunden kommen erst bei Ablieferung. Nimm hier beim Baukredit mit + Geld auf. Gefährlich wird es erst, wenn auch die Kreditlinie ausgeschöpft ist. Prüf auch das Personal: Leute ohne Arbeit kosten trotzdem Lohn.' },
        dock: { ziel: '#buehne', titel: 'Ab ins Dock',
          text: 'Die Blöcke sind fertig und werden in der überdachten Dockhalle zum Rumpf zusammengesetzt. Erst jetzt ist das Dock belegt. Die Fertigungshalle ist wieder frei: Wenn Geld und Leute reichen, kannst du schon den nächsten Auftrag annehmen und vorbauen.' },
        ausruestung: { ziel: '#buehne', titel: 'Ausgedockt',
          text: 'Das Dock wurde geflutet, das Schiff liegt am Ausrüstungspier. Jetzt kommen Maschine, Elektro, Technik und Innenausbau dran. Die Technik beginnt erst, wenn die Elektrik zur Hälfte steht. Jetzt brauchst du Leute in diesen Gewerken, Stahlbauer haben am Pier wenig zu tun.' },
        ems: { ziel: null, titel: 'Emsüberführung',
          text: 'Das Schiff muss von Papenburg die schmale Ems hinab zur Nordsee. Tiefe Schiffe brauchen einen Aufstau am Sperrwerk. Wetter und Tiefgang bestimmen das Risiko einer Grundberührung. Du kannst Lotsen fahren lassen oder selbst ans Steuer gehen.' },
        probefahrt: { ziel: '#projekte', titel: 'Probefahrt',
          text: 'Auf der Nordsee wird jedes Gewerk geprüft und muss die Mindestqualität aus dem Vertrag schaffen. Pfusch und versteckte Mängel aus dem Bau zeigen sich genau hier. Fällt etwas durch, wird nachgebessert, und das kostet Zeit.' },
        bericht: { ziel: null, titel: 'Erste Ablieferung',
          text: 'Geschafft! Der Bericht zeigt, was das Schiff gekostet und eingebracht hat. Daraus lernst du am meisten: Wo ist das Geld geblieben? Damit ist das Tutorial durch. Die Anleitung bleibt unter „?“.' }
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
