/* src/sales.js */
/* Nota V4 — Vue Givaudan (espace commercial), multilingual.
   window.NotaSales = { mount(el), unmount() } — the client shell calls mount(section) on #givaudan, unmount() on leave.

   One idea per screen: two kinds of orders. « Commandes directes » are confirmed with no human; « Commandes accompagnées »
   are assigned to a sales rep. The page is: two lane cards (they are also filters) → one toolbar → one list → a drawer.

   Data: NotaStore.pipeline() / kpis() / NotaEngine.REPS (SPEC_V3 §B7). Feature-detected: without pipeline() the rows are
   derived from dossiers(), so the view still works on a V2 store. Icons: window.NotaIcons when present (inline fallback).
   Rendering: the shell is built once; lanes, counts and rows are patched (string memo per region), rows are keyed so live
   rows slide in and nothing else re-animates; the drawer re-renders only when its content changes and keeps focus.

   V4 i18n (SPEC_V4 §1): every string lives in DICT (fr/en/de/es/it) registered as NotaI18n namespace 'sales'. Static shell
   strings carry data-t / data-ta so a language change relabels them in place (no DOM rebuild: search, filters, popovers,
   open drawer, focus and scroll are kept); dynamic parts re-render from the memo. Numbers, money, dates and relative times
   go through NotaI18n formatters (Intl fallback). Without window.NotaI18n the view keeps a local region (same behaviour). */
(function () {
  'use strict';

  var NB = ' '; // espace insécable
  var NNB = ' '; // espace fine insécable
  var ME_NAME = 'Camille Roux';
  var THRESHOLD_MIN = 1000,
    THRESHOLD_MAX = 20000,
    THRESHOLD_STEP = 500;
  var NS = 'sales';

  /* ================================================================== copy (native B2B copy, not literal translation) */

  var DICT = {
    fr: {
      brandSub: 'Espace commercial',
      simTag: 'Simulation',
      simTagMore: " · ce que voit l'équipe commerciale",
      protoTag: 'Givaudan AI Challenge 2026',
      protoTagEvent: '',
      protoTagData: ' · données fictives',
      mePrefix: 'Connectée :',
      clientView: 'Vue client',
      brandHome: 'Nota · accueil client',
      h1: 'Commandes',
      flowLive: 'Routage en direct',
      skyThr: 'Seuil {amount}',
      skyHint: 'Hauteur = montant HT',
      skyAria:
        'Dossiers des {days} derniers jours : {n}. Directes : {d}, accompagnées : {a}, demandes d’expert : {x}. Hauteur selon le montant, seuil à {th}.',
      lanesAria: 'Les deux types de commandes (cliquer pour filtrer)',
      laneDirect: 'Commandes directes',
      laneDirectSub: 'Confirmées sans intervention',
      laneAssisted: 'Commandes accompagnées',
      laneAssistedSub: 'Assignées à un commercial',
      filtered: 'Filtré',
      orderUnit: { one: 'commande', other: 'commandes' },
      ordersN: { one: '{n} commande', other: '{n} commandes' },
      noAction: 'Aucune action requise',
      shareOfOrders: '{pct} des commandes',
      pendingLane: '{count} à valider',
      nothingPending: 'Rien à valider',
      repsAria: 'Commerciaux : {names}',
      ruleSentence:
        'Sous {th}, la commande est confirmée sans intervention ; à partir de {th}, ou hors conditionnement standard, elle est assignée à un commercial.',
      ruleBtn: 'Règle',
      ruleAria: 'Règle de répartition',
      ruleTitle: 'Seuil de validation commerciale',
      ruleSlider: 'Seuil de validation commerciale, en euros hors taxes',
      ruleBelow: 'Moins de {th} : commande directe',
      ruleAbove: '{th} et plus : commande accompagnée',
      ruleNote:
        "S'applique aux prochaines commandes. Les commandes déjà reçues gardent leur parcours.",
      listTitle: 'Dossiers',
      search: 'Rechercher',
      searchPh: 'Client, référence, produit',
      segAria: 'Type de dossier',
      segAll: 'Toutes',
      segDirect: 'Directes',
      segAssisted: 'Accompagnées',
      segExpert: 'Experts',
      filters: 'Filtres',
      fStatus: 'Statut',
      fRep: 'Responsable',
      fTier: 'Potentiel',
      fPeriod: 'Période',
      stPending: 'À valider',
      stProgress: 'En cours',
      stDone: 'Terminées',
      pToday: "Aujourd'hui",
      p7: '7 derniers jours',
      p30: '30 derniers jours',
      myCases: 'Mes dossiers',
      tier_strategique: 'Stratégique',
      tier_croissance: 'Croissance',
      tier_decouverte: 'Découverte',
      tierToken: 'Potentiel {tierLower}',
      clearFilters: 'Effacer les filtres',
      done: 'Terminé',
      reset: 'Réinitialiser',
      removeFilter: 'Retirer le filtre {label}',
      casesN: { one: '{n} dossier', other: '{n} dossiers' },
      casesOf: { one: '{v} sur {n} dossier', other: '{v} sur {n} dossiers' },
      thClient: 'Client',
      thProduct: 'Produit',
      thAmount: 'Montant HT',
      thType: 'Type',
      thStatus: 'Statut',
      thRep: 'Responsable',
      thReceived: 'Reçue',
      emptyT: 'Aucun dossier ne correspond',
      emptyD: 'Élargissez la recherche ou retirez un filtre.',
      emptyBtn: 'Réinitialiser les filtres',
      type_directe: 'Directe',
      type_accompagnee: 'Accompagnée',
      type_expert: 'Expert',
      kind_directe: 'Commande directe',
      kind_accompagnee: 'Commande accompagnée',
      kind_expert: "Demande d'expert",
      s_confirmee: 'Confirmée',
      s_revue: 'À valider',
      s_validee: 'Validée',
      s_conditions: 'Conditions proposées',
      s_preparation: 'En préparation',
      s_expediee: 'Expédiée',
      s_livree: 'Livrée',
      s_transmise: 'Nouvelle demande',
      's_prise-en-charge': 'Prise en charge',
      s_repondue: 'Réponse envoyée',
      repLine: 'Commercial : {name}',
      noRep: 'Aucun commercial',
      custom: 'Sur mesure',
      number: 'n° {n}',
      closeCase: 'Fermer le dossier',
      exclTax: 'HT',
      moneyHT: '{amount} HT',
      promise: 'Réponse promise sous 24 h ouvrées',
      validate: 'Valider au tarif catalogue',
      offerTerms: 'Proposer des conditions de volume',
      scheduleCall: 'Planifier un appel',
      callWith: 'Appel planifié {when} avec {name}',
      callNoName: 'Appel planifié {when}',
      callCancel: 'Annuler',
      assignedTo: 'Assignée à',
      reassign: 'Réassigner la commande',
      me: '(moi)',
      doneTerms: 'Conditions de volume proposées',
      doneValidated: 'Validée au tarif catalogue',
      by: 'par {name}',
      handledBy: 'Traitée par {name}',
      aRep: 'un commercial',
      statusIs: 'Statut : {status}',
      clientSees: 'Le client voit sa commande validée dans Nota.',
      discountNote: 'Remise de {pct}',
      fDiscount: 'Remise volume',
      fMessage: 'Message au client',
      optional: '(facultatif)',
      fMessagePh: 'Ex. tarif garanti 12 mois',
      cancel: 'Annuler',
      sendOffer: 'Envoyer la proposition',
      pctRange: 'Entre {min} et {max}',
      insteadOf: '{new} au lieu de {old}',
      pctError: 'Indiquez une remise entre {min} et {max}.',
      whyK: 'Pourquoi accompagnée',
      whyAmount:
        '{amount}, au-dessus du seuil de {th} : un commercial confirme prix et planning.',
      whyDirect:
        '{amount}, sous le seuil de {th} : la commande passe en direct, sans intervention.',
      whyDefault:
        'Commande au-delà des conditions standard : un commercial confirme prix et planning.',
      autoT: 'Confirmée automatiquement le {date}',
      autoNoAction: 'Aucune action requise',
      deliveryOn: 'livraison prévue le {date}',
      expertAssigned: 'Assignée à {name}',
      expertAssignedAny: 'Assignée à un expert application',
      expertRole: 'Expert application',
      wantsT: 'Ce que veut le client',
      critAria: 'Critères compris',
      closest: 'piste la plus proche',
      chosenRef: 'référence choisie par le client',
      origLang: "Langue d'origine : {lang}",
      aiSynth: 'Synthèse rédigée par {model}',
      potT: 'Potentiel',
      hide: 'Masquer',
      details: 'Détail',
      scoreAria: 'Score de potentiel {score} sur 100',
      perYear: '≈ {amount} par an au tarif catalogue',
      volUnknown: 'Volume annuel non communiqué',
      c_value: 'Volume annuel estimé',
      c_stage: 'Stade du projet',
      c_company: "Taille de l'entreprise",
      c_horizon: 'Horizon de lancement',
      c_category: 'Catégorie porteuse',
      c_history: 'Historique de commandes',
      crit_family: 'Goût',
      crit_taste: 'Saveur',
      crit_product: 'Type de produit',
      crit_format: 'Format',
      crit_natural: 'Naturel',
      crit_target: 'Cible',
      crit_stage: 'Stade du projet',
      proofT: 'Avant / Avec Nota',
      proofAria: 'Comparer avant et avec Nota',
      before: 'Avant',
      withNota: 'Avec Nota',
      infoRequest: "Demande d'information",
      roundTrips: { one: '≈ {n} aller-retour', other: '≈ {n} allers-retours' },
      beforeClear: "{trips} avant d'avoir un besoin clair",
      estimate: '(estimation)',
      freeMailK: 'Un e-mail libre',
      freeMail:
        '{strong} : référence, volume annuel et potentiel à reconstituer à la main',
      zeroTrips: '0 aller-retour',
      zeroTripsTail: '{strong} : le dossier arrive complet',
      ok1: 'Besoin compris, critères structurés',
      ok2: 'Référence choisie dans le catalogue',
      ok3: 'Volume annuel et potentiel estimés',
      newCase: 'Nouveau dossier : {details}.',
      announceAssigned: 'assignée à {name}',
      reassigned: 'Commande réassignée à {name}.',
      justNow: "à l'instant",
      tomorrowAt: 'demain à {time}',
      weekdayAt: '{day} à {time}',
      dayAt: '{date} à {time}',
      regionAria: 'Pays et langue : {current}',
      regionTitle: 'Pays et langue',
      regionSearch: 'Rechercher un pays',
      regionEmpty: 'Aucun résultat',
      regionList: 'Pays et langues disponibles',
      rulePack: 'Conditionnement hors fiche : commande accompagnée',
      expertLine: 'Expert application : {name}',
      requestedNote: 'note demandée par le client',
      whyMultiple:
        '{qty} : pas un multiple du conditionnement de {pack}. Un commercial ajuste la quantité.',
      whyPack:
        'Conditionnement de {pack} hors fiche ({ref} est livrée en {packs}) : un commercial confirme.',
      whyMoq:
        'Quantité sous le minimum de commande ({moq}) : un commercial confirme.',
      whyRef: 'Référence absente du catalogue : un commercial vérifie.',
      whyQty: 'Quantité à préciser : un commercial confirme avec le client.',
      protoTagShort: 'Démo',
    },
    en: {
      brandSub: 'Sales workspace',
      simTag: 'Simulation',
      simTagMore: ' · what the sales team sees',
      protoTag: 'Givaudan AI Challenge 2026',
      protoTagEvent: '',
      protoTagData: ' · fictional data',
      mePrefix: 'Signed in as',
      clientView: 'Client view',
      brandHome: 'Nota · client home',
      h1: 'Orders',
      flowLive: 'Live routing',
      skyThr: 'Threshold {amount}',
      skyHint: 'Height = order value',
      skyAria:
        'Cases from the last {days} days: {n}. Direct: {d}, assisted: {a}, expert requests: {x}. Height shows the amount; threshold at {th}.',
      lanesAria: 'The two order types (select one to filter)',
      laneDirect: 'Direct orders',
      laneDirectSub: 'Confirmed automatically',
      laneAssisted: 'Assisted orders',
      laneAssistedSub: 'Assigned to a sales rep',
      filtered: 'Filtered',
      orderUnit: { one: 'order', other: 'orders' },
      ordersN: { one: '{n} order', other: '{n} orders' },
      noAction: 'No action needed',
      shareOfOrders: '{pct} of orders',
      pendingLane: '{count} to approve',
      nothingPending: 'Nothing to approve',
      repsAria: 'Sales reps: {names}',
      ruleSentence:
        'Below {th}, orders are confirmed automatically; from {th}, or with a non-standard pack size, they are assigned to a sales rep.',
      ruleBtn: 'Rule',
      ruleAria: 'Routing rule',
      ruleTitle: 'Sales approval threshold',
      ruleSlider: 'Sales approval threshold, in euros excluding VAT',
      ruleBelow: 'Under {th}: direct order',
      ruleAbove: '{th} and above: assisted order',
      ruleNote:
        'Applies to new orders. Orders already received keep their current route.',
      listTitle: 'Cases',
      search: 'Search',
      searchPh: 'Client, reference, product',
      segAria: 'Case type',
      segAll: 'All',
      segDirect: 'Direct',
      segAssisted: 'Assisted',
      segExpert: 'Expert',
      filters: 'Filters',
      fStatus: 'Status',
      fRep: 'Owner',
      fTier: 'Potential',
      fPeriod: 'Period',
      stPending: 'To approve',
      stProgress: 'In progress',
      stDone: 'Completed',
      pToday: 'Today',
      p7: 'Last 7 days',
      p30: 'Last 30 days',
      myCases: 'My cases',
      tier_strategique: 'Strategic',
      tier_croissance: 'Growth',
      tier_decouverte: 'Discovery',
      tierToken: '{tier} potential',
      clearFilters: 'Clear filters',
      done: 'Done',
      reset: 'Reset',
      removeFilter: 'Remove filter: {label}',
      casesN: { one: '{n} case', other: '{n} cases' },
      casesOf: { one: '{v} of {n} case', other: '{v} of {n} cases' },
      thClient: 'Client',
      thProduct: 'Product',
      thAmount: 'Net amount',
      thType: 'Type',
      thStatus: 'Status',
      thRep: 'Owner',
      thReceived: 'Received',
      emptyT: 'No matching cases',
      emptyD: 'Broaden your search or remove a filter.',
      emptyBtn: 'Reset filters',
      type_directe: 'Direct',
      type_accompagnee: 'Assisted',
      type_expert: 'Expert',
      kind_directe: 'Direct order',
      kind_accompagnee: 'Assisted order',
      kind_expert: 'Expert request',
      s_confirmee: 'Confirmed',
      s_revue: 'To approve',
      s_validee: 'Approved',
      s_conditions: 'Terms proposed',
      s_preparation: 'In preparation',
      s_expediee: 'Shipped',
      s_livree: 'Delivered',
      s_transmise: 'New request',
      's_prise-en-charge': 'In progress',
      s_repondue: 'Reply sent',
      repLine: 'Sales rep: {name}',
      noRep: 'No sales rep',
      custom: 'Custom',
      number: 'No. {n}',
      closeCase: 'Close case',
      exclTax: 'excl. VAT',
      moneyHT: '{amount} excl. VAT',
      promise: 'Reply promised within 24 business hours',
      validate: 'Approve at list price',
      offerTerms: 'Offer volume terms',
      scheduleCall: 'Schedule a call',
      callWith: 'Call scheduled {when} with {name}',
      callNoName: 'Call scheduled {when}',
      callCancel: 'Cancel',
      assignedTo: 'Assigned to',
      reassign: 'Reassign order',
      me: '(me)',
      doneTerms: 'Volume terms offered',
      doneValidated: 'Approved at list price',
      by: 'by {name}',
      handledBy: 'Handled by {name}',
      aRep: 'a sales rep',
      statusIs: 'Status: {status}',
      clientSees: 'The client sees the approved order in Nota.',
      discountNote: '{pct} discount',
      fDiscount: 'Volume discount',
      fMessage: 'Message to the client',
      optional: '(optional)',
      fMessagePh: 'e.g. price guaranteed for 12 months',
      cancel: 'Cancel',
      sendOffer: 'Send offer',
      pctRange: 'Between {min} and {max}',
      insteadOf: '{new} instead of {old}',
      pctError: 'Enter a discount between {min} and {max}.',
      whyK: 'Why assisted',
      whyAmount:
        '{amount}, above the {th} threshold: a sales rep confirms price and schedule.',
      whyDirect:
        '{amount}, below the {th} threshold: the order goes through directly, with no intervention.',
      whyDefault:
        'Order outside standard terms: a sales rep confirms price and schedule.',
      autoT: 'Confirmed automatically on {date}',
      autoNoAction: 'No action needed',
      deliveryOn: 'delivery expected {date}',
      expertAssigned: 'Assigned to {name}',
      expertAssignedAny: 'Assigned to an application expert',
      expertRole: 'Application expert',
      wantsT: 'What the client wants',
      critAria: 'Criteria understood',
      closest: 'closest match',
      chosenRef: 'reference chosen by the client',
      origLang: 'Original language: {lang}',
      aiSynth: 'Summary written by {model}',
      potT: 'Potential',
      hide: 'Hide',
      details: 'Details',
      scoreAria: 'Potential score: {score} out of 100',
      perYear: '≈ {amount} per year at list price',
      volUnknown: 'Annual volume not provided',
      c_value: 'Estimated annual volume',
      c_stage: 'Project stage',
      c_company: 'Company size',
      c_horizon: 'Launch timing',
      c_category: 'Growth category',
      c_history: 'Order history',
      crit_family: 'Taste',
      crit_taste: 'Flavour',
      crit_product: 'Product type',
      crit_format: 'Format',
      crit_natural: 'Natural',
      crit_target: 'Target',
      crit_stage: 'Project stage',
      proofT: 'Before / With Nota',
      proofAria: 'Compare before and with Nota',
      before: 'Before',
      withNota: 'With Nota',
      infoRequest: 'Information request',
      roundTrips: {
        one: '≈ {n} email round trip',
        other: '≈ {n} email round trips',
      },
      beforeClear: '{trips} before the need is clear',
      estimate: '(estimate)',
      freeMailK: 'A free-form email',
      freeMail:
        '{strong}: reference, annual volume and potential to piece together by hand',
      zeroTrips: 'No round trips',
      zeroTripsTail: '{strong}: the case arrives complete',
      ok1: 'Need understood, criteria structured',
      ok2: 'Reference chosen from the catalogue',
      ok3: 'Annual volume and potential estimated',
      newCase: 'New case: {details}.',
      announceAssigned: 'assigned to {name}',
      reassigned: 'Order reassigned to {name}.',
      justNow: 'just now',
      tomorrowAt: 'tomorrow at {time}',
      weekdayAt: '{day} at {time}',
      dayAt: '{date} at {time}',
      regionAria: 'Country and language: {current}',
      regionTitle: 'Country and language',
      regionSearch: 'Search for a country',
      regionEmpty: 'No results',
      regionList: 'Available countries and languages',
      rulePack: 'Non-standard pack size: assisted order',
      expertLine: 'Application expert: {name}',
      requestedNote: 'flavour requested by the client',
      whyMultiple:
        '{qty} is not a multiple of the {pack} pack size: a sales rep adjusts the quantity.',
      whyPack:
        '{pack} is not a listed pack size ({ref} ships in {packs}): a sales rep confirms.',
      whyMoq: 'Below the minimum order quantity ({moq}): a sales rep confirms.',
      whyRef: 'Reference not in the catalogue: a sales rep checks it.',
      whyQty:
        'Quantity still to be specified: a sales rep confirms with the client.',
      protoTagShort: 'Demo',
    },
    de: {
      brandSub: 'Vertriebsbereich',
      simTag: 'Simulation',
      simTagMore: ' · Ansicht des Vertriebsteams',
      protoTag: 'Givaudan AI Challenge 2026',
      protoTagEvent: '',
      protoTagData: ' · fiktive Daten',
      mePrefix: 'Angemeldet als',
      clientView: 'Kundenansicht',
      brandHome: 'Nota · Kundenstartseite',
      h1: 'Bestellungen',
      flowLive: 'Live-Routing',
      skyThr: 'Schwelle {amount}',
      skyHint: 'Höhe = Auftragswert',
      skyAria:
        'Vorgänge der letzten {days} Tage: {n}. Direkt: {d}, begleitet: {a}, Expertenanfragen: {x}. Die Höhe zeigt den Betrag; Schwelle bei {th}.',
      lanesAria: 'Die zwei Bestellarten (zum Filtern auswählen)',
      laneDirect: 'Direktbestellungen',
      laneDirectSub: 'Ohne Rückfrage bestätigt',
      laneAssisted: 'Begleitete Bestellungen',
      laneAssistedSub: 'Vom Vertrieb betreut',
      filtered: 'Gefiltert',
      orderUnit: { one: 'Bestellung', other: 'Bestellungen' },
      ordersN: { one: '{n} Bestellung', other: '{n} Bestellungen' },
      noAction: 'Keine Aktion erforderlich',
      shareOfOrders: '{pct} aller Bestellungen',
      pendingLane: '{count} zur Freigabe',
      nothingPending: 'Nichts freizugeben',
      repsAria: 'Zuständig: {names}',
      ruleSentence:
        'Unter {th} wird eine Bestellung automatisch bestätigt; ab {th} oder bei Sondergebinden übernimmt sie der Vertrieb.',
      ruleBtn: 'Regel',
      ruleAria: 'Zuordnungsregel',
      ruleTitle: 'Freigabeschwelle Vertrieb',
      ruleSlider: 'Freigabeschwelle Vertrieb, in Euro netto',
      ruleBelow: 'Unter {th}: Direktbestellung',
      ruleAbove: 'Ab {th}: begleitete Bestellung',
      ruleNote:
        'Gilt für neue Bestellungen. Bereits eingegangene Bestellungen behalten ihren Ablauf.',
      listTitle: 'Vorgänge',
      search: 'Suchen',
      searchPh: 'Kunde, Referenz, Produkt',
      segAria: 'Vorgangsart',
      segAll: 'Alle',
      segDirect: 'Direkt',
      segAssisted: 'Begleitet',
      segExpert: 'Experten',
      filters: 'Filter',
      fStatus: 'Status',
      fRep: 'Zuständig',
      fTier: 'Potenzial',
      fPeriod: 'Zeitraum',
      stPending: 'Zur Freigabe',
      stProgress: 'In Bearbeitung',
      stDone: 'Abgeschlossen',
      pToday: 'Heute',
      p7: 'Letzte 7 Tage',
      p30: 'Letzte 30 Tage',
      myCases: 'Meine Vorgänge',
      tier_strategique: 'Strategisch',
      tier_croissance: 'Wachstum',
      tier_decouverte: 'Einstieg',
      tierToken: 'Potenzial: {tier}',
      clearFilters: 'Alle Filter entfernen',
      done: 'Fertig',
      reset: 'Zurücksetzen',
      removeFilter: 'Filter entfernen: {label}',
      casesN: { one: '{n} Vorgang', other: '{n} Vorgänge' },
      casesOf: { one: '{v} von {n} Vorgang', other: '{v} von {n} Vorgängen' },
      thClient: 'Kunde',
      thProduct: 'Produkt',
      thAmount: 'Nettobetrag',
      thType: 'Art',
      thStatus: 'Status',
      thRep: 'Zuständig',
      thReceived: 'Eingang',
      emptyT: 'Keine passenden Vorgänge',
      emptyD: 'Erweitern Sie die Suche oder entfernen Sie einen Filter.',
      emptyBtn: 'Filter zurücksetzen',
      type_directe: 'Direkt',
      type_accompagnee: 'Begleitet',
      type_expert: 'Experte',
      kind_directe: 'Direktbestellung',
      kind_accompagnee: 'Begleitete Bestellung',
      kind_expert: 'Expertenanfrage',
      s_confirmee: 'Bestätigt',
      s_revue: 'Zur Freigabe',
      s_validee: 'Freigegeben',
      s_conditions: 'Konditionen angeboten',
      s_preparation: 'In Vorbereitung',
      s_expediee: 'Versandt',
      s_livree: 'Geliefert',
      s_transmise: 'Neue Anfrage',
      's_prise-en-charge': 'In Bearbeitung',
      s_repondue: 'Beantwortet',
      repLine: 'Vertrieb: {name}',
      noRep: 'Nicht zugewiesen',
      custom: 'Individuell',
      number: 'Nr. {n}',
      closeCase: 'Vorgang schließen',
      exclTax: 'netto',
      moneyHT: '{amount} netto',
      promise: 'Antwort binnen 24 Std. (werktags) zugesagt',
      validate: 'Zum Listenpreis freigeben',
      offerTerms: 'Mengenkonditionen anbieten',
      scheduleCall: 'Anruf planen',
      callWith: 'Anruf mit {name} geplant: {when}',
      callNoName: 'Anruf geplant: {when}',
      callCancel: 'Absagen',
      assignedTo: 'Zugewiesen an',
      reassign: 'Bestellung neu zuweisen',
      me: '(ich)',
      doneTerms: 'Mengenkonditionen angeboten',
      doneValidated: 'Zum Listenpreis freigegeben',
      by: 'von {name}',
      handledBy: 'Bearbeitet von {name}',
      aRep: 'dem Vertrieb',
      statusIs: 'Status: {status}',
      clientSees: 'Der Kunde sieht die Freigabe direkt in Nota.',
      discountNote: '{pct} Rabatt',
      fDiscount: 'Mengenrabatt',
      fMessage: 'Nachricht an den Kunden',
      optional: '(optional)',
      fMessagePh: 'z. B. Preisgarantie für 12 Monate',
      cancel: 'Abbrechen',
      sendOffer: 'Angebot senden',
      pctRange: 'Zwischen {min} und {max}',
      insteadOf: '{new} statt {old}',
      pctError: 'Bitte einen Rabatt zwischen {min} und {max} eingeben.',
      whyK: 'Warum begleitet',
      whyAmount:
        '{amount}, über der Schwelle von {th}: Der Vertrieb bestätigt Preis und Liefertermin.',
      whyDirect:
        '{amount}, unter der Schwelle von {th}: Die Bestellung läuft direkt, ohne Eingriff.',
      whyDefault:
        'Bestellung außerhalb der Standardkonditionen: Der Vertrieb bestätigt Preis und Liefertermin.',
      autoT: 'Automatisch bestätigt am {date}',
      autoNoAction: 'Keine Aktion erforderlich',
      deliveryOn: 'Lieferung voraussichtlich am {date}',
      expertAssigned: 'Zugewiesen an {name}',
      expertAssignedAny: 'Von der Anwendungsberatung betreut',
      expertRole: 'Anwendungsberatung',
      wantsT: 'Was der Kunde möchte',
      critAria: 'Erkannte Kriterien',
      closest: 'nächstliegende Option',
      chosenRef: 'vom Kunden gewählte Referenz',
      origLang: 'Originalsprache: {lang}',
      aiSynth: 'Zusammenfassung von {model}',
      potT: 'Potenzial',
      hide: 'Ausblenden',
      details: 'Details',
      scoreAria: 'Potenzialwert {score} von 100',
      perYear: '≈ {amount} pro Jahr zum Listenpreis',
      volUnknown: 'Jahresvolumen nicht angegeben',
      c_value: 'Geschätztes Jahresvolumen',
      c_stage: 'Projektphase',
      c_company: 'Unternehmensgröße',
      c_horizon: 'Markteinführung',
      c_category: 'Wachstumskategorie',
      c_history: 'Bestellhistorie',
      crit_family: 'Geschmack',
      crit_taste: 'Note',
      crit_product: 'Produktart',
      crit_format: 'Format',
      crit_natural: 'Natürlich',
      crit_target: 'Zielgruppe',
      crit_stage: 'Projektphase',
      proofT: 'Vorher / Mit Nota',
      proofAria: 'Vorher und mit Nota vergleichen',
      before: 'Vorher',
      withNota: 'Mit Nota',
      infoRequest: 'Informationsanfrage',
      roundTrips: { one: '≈ {n} Rückfrage', other: '≈ {n} Rückfragen' },
      beforeClear: '{trips}, bis der Bedarf klar ist',
      estimate: '(Schätzung)',
      freeMailK: 'Eine formlose E-Mail',
      freeMail:
        '{strong}: Referenz, Jahresvolumen und Potenzial müssen von Hand ermittelt werden',
      zeroTrips: 'Keine Rückfragen',
      zeroTripsTail: '{strong}: Der Vorgang kommt vollständig an',
      ok1: 'Bedarf verstanden, Kriterien strukturiert',
      ok2: 'Referenz aus dem Katalog gewählt',
      ok3: 'Jahresvolumen und Potenzial geschätzt',
      newCase: 'Neuer Vorgang: {details}.',
      announceAssigned: 'zugewiesen an {name}',
      reassigned: 'Bestellung an {name} neu zugewiesen.',
      justNow: 'gerade eben',
      tomorrowAt: 'morgen um {time}',
      weekdayAt: '{day} um {time}',
      dayAt: '{date} um {time}',
      regionAria: 'Land und Sprache: {current}',
      regionTitle: 'Land und Sprache',
      regionSearch: 'Land suchen',
      regionEmpty: 'Keine Treffer',
      regionList: 'Verfügbare Länder und Sprachen',
      rulePack: 'Sondergebinde: begleitete Bestellung',
      expertLine: 'Anwendungsberatung: {name}',
      requestedNote: 'vom Kunden gewünschte Note',
      whyMultiple:
        '{qty} ist kein Vielfaches der Gebindegröße {pack}: Der Vertrieb passt die Menge an.',
      whyPack:
        'Gebinde {pack} nicht im Datenblatt ({ref}: {packs}): Der Vertrieb bestätigt.',
      whyMoq: 'Unter der Mindestbestellmenge ({moq}): Der Vertrieb bestätigt.',
      whyRef: 'Referenz nicht im Katalog: Der Vertrieb prüft sie.',
      whyQty: 'Menge noch offen: Der Vertrieb klärt sie mit dem Kunden.',
      protoTagShort: 'Demo',
    },
    es: {
      brandSub: 'Espacio comercial',
      simTag: 'Simulación',
      simTagMore: ' · lo que ve el equipo comercial',
      protoTag: 'Givaudan AI Challenge 2026',
      protoTagEvent: '',
      protoTagData: ' · datos ficticios',
      mePrefix: 'Conectada como',
      clientView: 'Vista cliente',
      brandHome: 'Nota · inicio del cliente',
      h1: 'Pedidos',
      flowLive: 'Enrutamiento en directo',
      skyThr: 'Umbral {amount}',
      skyHint: 'Altura = importe del pedido',
      skyAria:
        'Expedientes de los últimos {days} días: {n}. Directos: {d}, acompañados: {a}, consultas a un experto: {x}. La altura indica el importe; umbral en {th}.',
      lanesAria: 'Los dos tipos de pedido (seleccione uno para filtrar)',
      laneDirect: 'Pedidos directos',
      laneDirectSub: 'Confirmados sin intervención',
      laneAssisted: 'Pedidos acompañados',
      laneAssistedSub: 'Asignados a un comercial',
      filtered: 'Filtrado',
      orderUnit: { one: 'pedido', other: 'pedidos' },
      ordersN: { one: '{n} pedido', other: '{n} pedidos' },
      noAction: 'Sin acciones pendientes',
      shareOfOrders: '{pct} de los pedidos',
      pendingLane: '{count} por aprobar',
      nothingPending: 'Nada que aprobar',
      repsAria: 'Comerciales: {names}',
      ruleSentence:
        'Por debajo de {th}, el pedido se confirma sin intervención; a partir de {th}, o con un envase fuera de ficha técnica, se asigna a un comercial.',
      ruleBtn: 'Regla',
      ruleAria: 'Regla de asignación',
      ruleTitle: 'Umbral de aprobación comercial',
      ruleSlider: 'Umbral de aprobación comercial, en euros sin IVA',
      ruleBelow: 'Menos de {th}: pedido directo',
      ruleAbove: '{th} o más: pedido acompañado',
      ruleNote:
        'Se aplica a los próximos pedidos. Los pedidos ya recibidos mantienen su circuito.',
      listTitle: 'Expedientes',
      search: 'Buscar',
      searchPh: 'Cliente, referencia, producto',
      segAria: 'Tipo de expediente',
      segAll: 'Todos',
      segDirect: 'Directos',
      segAssisted: 'Acompañados',
      segExpert: 'Expertos',
      filters: 'Filtros',
      fStatus: 'Estado',
      fRep: 'Responsable',
      fTier: 'Potencial',
      fPeriod: 'Periodo',
      stPending: 'Por aprobar',
      stProgress: 'En curso',
      stDone: 'Finalizados',
      pToday: 'Hoy',
      p7: 'Últimos 7 días',
      p30: 'Últimos 30 días',
      myCases: 'Mis expedientes',
      tier_strategique: 'Estratégico',
      tier_croissance: 'Crecimiento',
      tier_decouverte: 'Exploración',
      tierToken: 'Potencial: {tierLower}',
      clearFilters: 'Borrar filtros',
      done: 'Listo',
      reset: 'Restablecer',
      removeFilter: 'Quitar el filtro {label}',
      casesN: { one: '{n} expediente', other: '{n} expedientes' },
      casesOf: {
        one: '{v} de {n} expediente',
        other: '{v} de {n} expedientes',
      },
      thClient: 'Cliente',
      thProduct: 'Producto',
      thAmount: 'Importe neto',
      thType: 'Tipo',
      thStatus: 'Estado',
      thRep: 'Responsable',
      thReceived: 'Recibido',
      emptyT: 'Ningún expediente coincide',
      emptyD: 'Amplíe la búsqueda o quite un filtro.',
      emptyBtn: 'Restablecer filtros',
      type_directe: 'Directo',
      type_accompagnee: 'Acompañado',
      type_expert: 'Experto',
      kind_directe: 'Pedido directo',
      kind_accompagnee: 'Pedido acompañado',
      kind_expert: 'Consulta a un experto',
      s_confirmee: 'Confirmado',
      s_revue: 'Por aprobar',
      s_validee: 'Aprobado',
      s_conditions: 'Condiciones propuestas',
      s_preparation: 'En preparación',
      s_expediee: 'Enviado',
      s_livree: 'Entregado',
      s_transmise: 'Nueva solicitud',
      's_prise-en-charge': 'En curso',
      s_repondue: 'Respuesta enviada',
      repLine: 'Comercial: {name}',
      noRep: 'Sin comercial',
      custom: 'A medida',
      number: 'n.º {n}',
      closeCase: 'Cerrar expediente',
      exclTax: 'sin IVA',
      moneyHT: '{amount} sin IVA',
      promise: 'Respuesta garantizada en 24 h laborables',
      validate: 'Aprobar a precio de catálogo',
      offerTerms: 'Proponer condiciones por volumen',
      scheduleCall: 'Programar una llamada',
      callWith: 'Llamada con {name} programada {when}',
      callNoName: 'Llamada programada {when}',
      callCancel: 'Cancelar',
      assignedTo: 'Asignado a',
      reassign: 'Reasignar el pedido',
      me: '(yo)',
      doneTerms: 'Condiciones por volumen propuestas',
      doneValidated: 'Aprobado a precio de catálogo',
      by: 'por {name}',
      handledBy: 'Gestionado por {name}',
      aRep: 'un comercial',
      statusIs: 'Estado: {status}',
      clientSees: 'El cliente ve su pedido aprobado en Nota.',
      discountNote: 'Descuento del {pct}',
      fDiscount: 'Descuento por volumen',
      fMessage: 'Mensaje al cliente',
      optional: '(opcional)',
      fMessagePh: 'p. ej., precio garantizado durante 12 meses',
      cancel: 'Cancelar',
      sendOffer: 'Enviar propuesta',
      pctRange: 'Entre el {min} y el {max}',
      insteadOf: '{new} en lugar de {old}',
      pctError: 'Indique un descuento entre el {min} y el {max}.',
      whyK: 'Por qué acompañado',
      whyAmount:
        '{amount}, por encima del umbral de {th}: un comercial confirma precio y plazos.',
      whyDirect:
        '{amount}, por debajo del umbral de {th}: el pedido pasa directo, sin intervención.',
      whyDefault:
        'Pedido fuera de las condiciones estándar: un comercial confirma precio y plazos.',
      autoT: 'Confirmado automáticamente el {date}',
      autoNoAction: 'Sin acciones pendientes',
      deliveryOn: 'entrega prevista el {date}',
      expertAssigned: 'Asignada a {name}',
      expertAssignedAny: 'Asignada a un experto en aplicación',
      expertRole: 'Experto en aplicación',
      wantsT: 'Lo que quiere el cliente',
      critAria: 'Criterios identificados',
      closest: 'opción más cercana',
      chosenRef: 'referencia elegida por el cliente',
      origLang: 'Idioma original: {lang}',
      aiSynth: 'Síntesis redactada por {model}',
      potT: 'Potencial',
      hide: 'Ocultar',
      details: 'Detalle',
      scoreAria: 'Puntuación de potencial: {score} sobre 100',
      perYear: '≈ {amount} al año a precio de catálogo',
      volUnknown: 'Volumen anual no indicado',
      c_value: 'Volumen anual estimado',
      c_stage: 'Fase del proyecto',
      c_company: 'Tamaño de la empresa',
      c_horizon: 'Plazo de lanzamiento',
      c_category: 'Categoría en crecimiento',
      c_history: 'Historial de pedidos',
      crit_family: 'Familia',
      crit_taste: 'Sabor',
      crit_product: 'Tipo de producto',
      crit_format: 'Formato',
      crit_natural: 'Natural',
      crit_target: 'Público',
      crit_stage: 'Fase del proyecto',
      proofT: 'Antes / Con Nota',
      proofAria: 'Comparar antes y con Nota',
      before: 'Antes',
      withNota: 'Con Nota',
      infoRequest: 'Solicitud de información',
      roundTrips: {
        one: '≈ {n} ida y vuelta de correos',
        other: '≈ {n} idas y vueltas de correos',
      },
      beforeClear: '{trips} antes de tener una necesidad clara',
      estimate: '(estimación)',
      freeMailK: 'Un correo libre',
      freeMail:
        '{strong}: referencia, volumen anual y potencial por reconstruir a mano',
      zeroTrips: 'Ninguna ida y vuelta',
      zeroTripsTail: '{strong}: el expediente llega completo',
      ok1: 'Necesidad entendida, criterios estructurados',
      ok2: 'Referencia elegida en el catálogo',
      ok3: 'Volumen anual y potencial estimados',
      newCase: 'Nuevo expediente: {details}.',
      announceAssigned: 'asignado a {name}',
      reassigned: 'Pedido reasignado a {name}.',
      justNow: 'ahora mismo',
      tomorrowAt: 'mañana a las {time}',
      weekdayAt: 'el {day} a las {time}',
      dayAt: '{date} a las {time}',
      regionAria: 'País e idioma: {current}',
      regionTitle: 'País e idioma',
      regionSearch: 'Buscar un país',
      regionEmpty: 'Sin resultados',
      regionList: 'Países e idiomas disponibles',
      rulePack: 'Envase fuera de ficha técnica: pedido acompañado',
      expertLine: 'Experto en aplicación: {name}',
      requestedNote: 'sabor solicitado por el cliente',
      whyMultiple:
        '{qty} no es múltiplo del envase de {pack}: un comercial ajusta la cantidad.',
      whyPack:
        'Envase de {pack} fuera de la ficha técnica ({ref} se suministra en {packs}): un comercial lo confirma.',
      whyMoq: 'Por debajo del pedido mínimo ({moq}): un comercial lo confirma.',
      whyRef: 'Referencia fuera del catálogo: un comercial la verifica.',
      whyQty: 'Cantidad por precisar: un comercial la confirma con el cliente.',
      protoTagShort: 'Demo',
    },
    it: {
      brandSub: 'Area commerciale',
      simTag: 'Simulazione',
      simTagMore: ' · ciò che vede il team commerciale',
      protoTag: 'Givaudan AI Challenge 2026',
      protoTagEvent: '',
      protoTagData: ' · dati fittizi',
      mePrefix: 'Connessa come',
      clientView: 'Vista cliente',
      brandHome: 'Nota · home cliente',
      h1: 'Ordini',
      flowLive: 'Instradamento in diretta',
      skyThr: 'Soglia {amount}',
      skyHint: 'Altezza = valore dell’ordine',
      skyAria:
        'Pratiche degli ultimi {days} giorni: {n}. Dirette: {d}, assistite: {a}, richieste all’esperto: {x}. L’altezza indica l’importo; soglia a {th}.',
      lanesAria: 'I due tipi di ordine (selezioni per filtrare)',
      laneDirect: 'Ordini diretti',
      laneDirectSub: 'Confermati senza intervento',
      laneAssisted: 'Ordini assistiti',
      laneAssistedSub: 'Affidati a un commerciale',
      filtered: 'Filtrato',
      orderUnit: { one: 'ordine', other: 'ordini' },
      ordersN: { one: '{n} ordine', other: '{n} ordini' },
      noAction: 'Nessuna azione richiesta',
      shareOfOrders: '{pct} degli ordini',
      pendingLane: '{count} da approvare',
      nothingPending: 'Niente da approvare',
      repsAria: 'Commerciali: {names}',
      ruleSentence:
        "Sotto i {th} l'ordine è confermato senza intervento; da {th} in su, o con una confezione non standard, viene assegnato a un commerciale.",
      ruleBtn: 'Regola',
      ruleAria: 'Regola di assegnazione',
      ruleTitle: 'Soglia di approvazione commerciale',
      ruleSlider: 'Soglia di approvazione commerciale, in euro IVA esclusa',
      ruleBelow: 'Sotto {th}: ordine diretto',
      ruleAbove: 'Da {th} in su: ordine assistito',
      ruleNote:
        'Vale per i prossimi ordini. Gli ordini già ricevuti mantengono il loro percorso.',
      listTitle: 'Pratiche',
      search: 'Cerca',
      searchPh: 'Cliente, referenza, prodotto',
      segAria: 'Tipo di pratica',
      segAll: 'Tutti',
      segDirect: 'Diretti',
      segAssisted: 'Assistiti',
      segExpert: 'Esperti',
      filters: 'Filtri',
      fStatus: 'Stato',
      fRep: 'Referente',
      fTier: 'Potenziale',
      fPeriod: 'Periodo',
      stPending: 'Da approvare',
      stProgress: 'In corso',
      stDone: 'Conclusi',
      pToday: 'Oggi',
      p7: 'Ultimi 7 giorni',
      p30: 'Ultimi 30 giorni',
      myCases: 'Le mie pratiche',
      tier_strategique: 'Strategico',
      tier_croissance: 'Crescita',
      tier_decouverte: 'Esplorazione',
      tierToken: 'Potenziale: {tierLower}',
      clearFilters: 'Cancella i filtri',
      done: 'Fatto',
      reset: 'Reimposta',
      removeFilter: 'Rimuovi il filtro {label}',
      casesN: { one: '{n} pratica', other: '{n} pratiche' },
      casesOf: { one: '{v} di {n} pratica', other: '{v} di {n} pratiche' },
      thClient: 'Cliente',
      thProduct: 'Prodotto',
      thAmount: 'Imponibile',
      thType: 'Tipo',
      thStatus: 'Stato',
      thRep: 'Referente',
      thReceived: 'Ricevuto',
      emptyT: 'Nessuna pratica corrisponde',
      emptyD: 'Ampli la ricerca o rimuova un filtro.',
      emptyBtn: 'Reimposta i filtri',
      type_directe: 'Diretto',
      type_accompagnee: 'Assistito',
      type_expert: 'Esperto',
      kind_directe: 'Ordine diretto',
      kind_accompagnee: 'Ordine assistito',
      kind_expert: "Richiesta all'esperto",
      s_confirmee: 'Confermato',
      s_revue: 'Da approvare',
      s_validee: 'Approvato',
      s_conditions: 'Condizioni proposte',
      s_preparation: 'In preparazione',
      s_expediee: 'Spedito',
      s_livree: 'Consegnato',
      s_transmise: 'Nuova richiesta',
      's_prise-en-charge': 'Presa in carico',
      s_repondue: 'Risposta inviata',
      repLine: 'Commerciale: {name}',
      noRep: 'Nessun commerciale',
      custom: 'Su misura',
      number: 'n. {n}',
      closeCase: 'Chiudi la pratica',
      exclTax: 'IVA esclusa',
      moneyHT: '{amount} IVA esclusa',
      promise: 'Risposta garantita entro 24 h lavorative',
      validate: 'Approva a prezzo di listino',
      offerTerms: 'Proponi condizioni sui volumi',
      scheduleCall: 'Pianifica una chiamata',
      callWith: 'Chiamata con {name} pianificata {when}',
      callNoName: 'Chiamata pianificata {when}',
      callCancel: 'Annulla',
      assignedTo: 'Assegnato a',
      reassign: "Riassegna l'ordine",
      me: '(io)',
      doneTerms: 'Condizioni sui volumi proposte',
      doneValidated: 'Approvato a prezzo di listino',
      by: 'da {name}',
      handledBy: 'Gestito da {name}',
      aRep: 'un commerciale',
      statusIs: 'Stato: {status}',
      clientSees: "Il cliente vede l'ordine approvato in Nota.",
      discountNote: 'Sconto del {pct}',
      fDiscount: 'Sconto volume',
      fMessage: 'Messaggio al cliente',
      optional: '(facoltativo)',
      fMessagePh: 'es. prezzo garantito per 12 mesi',
      cancel: 'Annulla',
      sendOffer: 'Invia la proposta',
      pctRange: 'Tra {min} e {max}',
      insteadOf: '{new} invece di {old}',
      pctError: 'Inserisca uno sconto tra {min} e {max}.',
      whyK: 'Perché assistito',
      whyAmount:
        '{amount}, sopra la soglia di {th}: un commerciale conferma prezzo e tempi.',
      whyDirect:
        '{amount}, sotto la soglia di {th}: l’ordine passa diretto, senza intervento.',
      whyDefault:
        'Ordine fuori dalle condizioni standard: un commerciale conferma prezzo e tempi.',
      autoT: 'Confermato automaticamente il {date}',
      autoNoAction: 'Nessuna azione richiesta',
      deliveryOn: 'consegna prevista il {date}',
      expertAssigned: 'Affidata a {name}',
      expertAssignedAny: 'Affidata a un esperto applicativo',
      expertRole: 'Esperto applicativo',
      wantsT: 'Cosa vuole il cliente',
      critAria: 'Criteri compresi',
      closest: 'pista più vicina',
      chosenRef: 'referenza scelta dal cliente',
      origLang: 'Lingua originale: {lang}',
      aiSynth: 'Sintesi redatta da {model}',
      potT: 'Potenziale',
      hide: 'Nascondi',
      details: 'Dettagli',
      scoreAria: 'Punteggio di potenziale {score} su 100',
      perYear: "≈ {amount} all'anno a prezzo di listino",
      volUnknown: 'Volume annuo non comunicato',
      c_value: 'Volume annuo stimato',
      c_stage: 'Fase del progetto',
      c_company: 'Dimensione aziendale',
      c_horizon: 'Tempi di lancio',
      c_category: 'Categoria trainante',
      c_history: 'Storico ordini',
      crit_family: 'Gusto',
      crit_taste: 'Aroma',
      crit_product: 'Tipo di prodotto',
      crit_format: 'Formato',
      crit_natural: 'Naturale',
      crit_target: 'Target',
      crit_stage: 'Fase del progetto',
      proofT: 'Prima / Con Nota',
      proofAria: 'Confronta prima e con Nota',
      before: 'Prima',
      withNota: 'Con Nota',
      infoRequest: 'Richiesta di informazioni',
      roundTrips: {
        one: '≈ {n} scambio di e-mail',
        other: '≈ {n} scambi di e-mail',
      },
      beforeClear: "{trips} prima di avere un'esigenza chiara",
      estimate: '(stima)',
      freeMailK: "Un'e-mail libera",
      freeMail:
        '{strong}: referenza, volume annuo e potenziale da ricostruire a mano',
      zeroTrips: 'Nessuno scambio',
      zeroTripsTail: '{strong}: la pratica arriva completa',
      ok1: 'Esigenza compresa, criteri strutturati',
      ok2: 'Referenza scelta dal catalogo',
      ok3: 'Volume annuo e potenziale stimati',
      newCase: 'Nuova pratica: {details}.',
      announceAssigned: 'assegnato a {name}',
      reassigned: 'Ordine riassegnato a {name}.',
      justNow: 'proprio ora',
      tomorrowAt: 'domani alle {time}',
      weekdayAt: '{day} alle {time}',
      dayAt: '{date} alle {time}',
      regionAria: 'Paese e lingua: {current}',
      regionTitle: 'Paese e lingua',
      regionSearch: 'Cerca un paese',
      regionEmpty: 'Nessun risultato',
      regionList: 'Paesi e lingue disponibili',
      rulePack: 'Confezione fuori scheda tecnica: ordine assistito',
      expertLine: 'Esperto applicativo: {name}',
      requestedNote: 'aroma richiesto dal cliente',
      whyMultiple:
        '{qty} non è un multiplo della confezione da {pack}: un commerciale adegua la quantità.',
      whyPack:
        'Confezione da {pack} non prevista dalla scheda tecnica ({ref} è fornita in {packs}): un commerciale conferma.',
      whyMoq: "Sotto l'ordine minimo ({moq}): un commerciale conferma.",
      whyRef: 'Referenza non presente a catalogo: un commerciale la verifica.',
      whyQty:
        'Quantità da precisare: un commerciale la conferma con il cliente.',
      protoTagShort: 'Demo',
    },
  };

  /* Job titles are client data written in French by the store; shown in the reader's language (unknown titles pass through). */
  var ROLES = {
    dirigeant: [
      'Managing director',
      'Geschäftsführer',
      'Director general',
      'Amministratore',
    ],
    fondatrice: ['Founder', 'Gründerin', 'Fundadora', 'Fondatrice'],
    fondateur: ['Founder', 'Gründer', 'Fundador', 'Fondatore'],
    cofondateur: ['Co-founder', 'Mitgründer', 'Cofundador', 'Cofondatore'],
    cofondatrice: ['Co-founder', 'Mitgründerin', 'Cofundadora', 'Cofondatrice'],
    'responsable-produits': [
      'Head of products',
      'Leitung Produkte',
      'Responsable de productos',
      'Responsabile prodotti',
    ],
    'responsable-achats': [
      'Purchasing manager',
      'Leitung Einkauf',
      'Responsable de compras',
      'Responsabile acquisti',
    ],
    'maitre-brasseur': [
      'Head brewer',
      'Braumeister',
      'Maestro cervecero',
      'Mastro birraio',
    ],
    'directrice-r-d': [
      'R&D director',
      'Leiterin F&E',
      'Directora de I+D',
      'Direttrice R&S',
    ],
    gerante: ['Managing director', 'Geschäftsführerin', 'Gerente', 'Titolare'],
    'responsable-marketing': [
      'Marketing manager',
      'Leitung Marketing',
      'Responsable de marketing',
      'Responsabile marketing',
    ],
    'directeur-de-production': [
      'Production director',
      'Produktionsleiter',
      'Director de producción',
      'Direttore di produzione',
    ],
    'chef-de-produit': [
      'Product manager',
      'Produktmanager',
      'Jefe de producto',
      'Product manager',
    ],
    'commerciale-grands-comptes': [
      'Key account manager',
      'Key-Account-Managerin',
      'Comercial de grandes cuentas',
      'Key account manager',
    ],
    'commercial-grands-comptes': [
      'Key account manager',
      'Key-Account-Manager',
      'Comercial de grandes cuentas',
      'Key account manager',
    ],
    'experte-application-boissons': [
      'Beverage application expert',
      'Anwendungsexpertin Getränke',
      'Experta en aplicaciones de bebidas',
      'Esperta applicativa bevande',
    ],
    'expert-application-boissons': [
      'Beverage application expert',
      'Anwendungsexperte Getränke',
      'Experto en aplicaciones de bebidas',
      'Esperto applicativo bevande',
    ],
  };
  (function () {
    var order = ['en', 'de', 'es', 'it'];
    Object.keys(ROLES).forEach(function (slug) {
      order.forEach(function (l, i) {
        DICT[l]['role_' + slug] = ROLES[slug][i];
      });
    });
  })();

  /* Regions (SPEC_V4 §1) — used only while window.NotaI18n is not available. */
  var FALLBACK_REGIONS = [
    {
      id: 'fr-FR',
      country: 'FR',
      countryLabel: 'France',
      lang: 'fr',
      langLabel: 'Français',
    },
    {
      id: 'fr-BE',
      country: 'BE',
      countryLabel: 'Belgique',
      lang: 'fr',
      langLabel: 'Français',
    },
    {
      id: 'fr-CH',
      country: 'CH',
      countryLabel: 'Suisse',
      lang: 'fr',
      langLabel: 'Français',
    },
    {
      id: 'fr-CA',
      country: 'CA',
      countryLabel: 'Canada',
      lang: 'fr',
      langLabel: 'Français',
    },
    {
      id: 'en-GB',
      country: 'GB',
      countryLabel: 'United Kingdom',
      lang: 'en',
      langLabel: 'English',
    },
    {
      id: 'en-US',
      country: 'US',
      countryLabel: 'United States',
      lang: 'en',
      langLabel: 'English',
    },
    {
      id: 'de-DE',
      country: 'DE',
      countryLabel: 'Deutschland',
      lang: 'de',
      langLabel: 'Deutsch',
    },
    {
      id: 'de-AT',
      country: 'AT',
      countryLabel: 'Österreich',
      lang: 'de',
      langLabel: 'Deutsch',
    },
    {
      id: 'de-CH',
      country: 'CH',
      countryLabel: 'Schweiz',
      lang: 'de',
      langLabel: 'Deutsch',
    },
    {
      id: 'es-ES',
      country: 'ES',
      countryLabel: 'España',
      lang: 'es',
      langLabel: 'Español',
    },
    {
      id: 'es-MX',
      country: 'MX',
      countryLabel: 'México',
      lang: 'es',
      langLabel: 'Español',
    },
    {
      id: 'it-IT',
      country: 'IT',
      countryLabel: 'Italia',
      lang: 'it',
      langLabel: 'Italiano',
    },
  ];

  /* ================================================================== helpers */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[c];
    });
  }
  /* French typography (idempotent). Applied to the fr copy at registration and to French engine strings. */
  function typo(s) {
    return String(s == null ? '' : s)
      .replace(/'/g, '’')
      .replace(/ ([?!;:»])/g, NNB + '$1')
      .replace(/« /g, '«' + NNB)
      .replace(
        /(\d) (?=(?:€|kg|g|%|cl|L|j|h|min|k€|M€)(?![\p{L}\d]))/gu,
        '$1' + NB,
      )
      .replace(/(\d) (?=\d{3}(?!\d))/g, '$1' + NNB);
  }
  /* Other languages: apostrophes and number–unit no-break spaces only. */
  function typoLite(s) {
    return String(s == null ? '' : s)
      .replace(/(\w)'(?=\w)/g, '$1’')
      .replace(/(\d) (?=(?:€|kg|g|%|h|Std\.|min)(?![\p{L}\d]))/gu, '$1' + NB)
      .replace(/\b(z\.|p\.|n\.º|Nr\.|No\.|n\.) (?=\S)/g, '$1' + NB);
  }
  (function () {
    Object.keys(DICT).forEach(function (l) {
      var d = DICT[l],
        f = l === 'fr' ? typo : typoLite;
      Object.keys(d).forEach(function (k) {
        var v = d[k];
        if (typeof v === 'string') d[k] = f(v);
        else if (v && typeof v === 'object')
          Object.keys(v).forEach(function (form) {
            v[form] = f(v[form]);
          });
      });
    });
  })();

  /* ---------------------------------------------------------------- i18n bridge (window.NotaI18n, feature-detected) */

  var localRegion = 'fr-FR';
  var localListeners = [];
  function I18() {
    var i = window.NotaI18n;
    return i && typeof i === 'object' ? i : null;
  }
  function regions() {
    var i = I18(),
      list = i && (Array.isArray(i.REGIONS) ? i.REGIONS : null);
    return list && list.length ? list : FALLBACK_REGIONS;
  }
  function regionId() {
    var i = I18(),
      r = null;
    if (i) {
      r =
        typeof i.region === 'function'
          ? safe(function () {
              return i.region();
            }, null)
          : i.region;
    }
    if (r && typeof r === 'object') r = r.id;
    return String(r || localRegion);
  }
  function regionOf(id) {
    var l = regions();
    for (var k = 0; k < l.length; k++) if (l[k].id === id) return l[k];
    return null;
  }
  function lang() {
    var i = I18(),
      l = null;
    if (i) {
      l =
        typeof i.lang === 'function'
          ? safe(function () {
              return i.lang();
            }, null)
          : i.lang;
    }
    if (!l) {
      var rg = regionOf(regionId());
      l = rg ? rg.lang : regionId();
    }
    l = String(l || 'fr')
      .slice(0, 2)
      .toLowerCase();
    return DICT[l] ? l : 'fr';
  }
  /* BCP-47 locale for Intl: the region id when it is one (fr-FR, de-CH…), else the language. */
  function loc() {
    var id = regionId();
    return /^[a-z]{2}-[A-Z]{2}$/.test(id) ? id : lang();
  }
  function setRegion(id) {
    var i = I18();
    if (i && typeof i.setRegion === 'function') {
      try {
        i.setRegion(id);
        return;
      } catch {
        /* local below */
      }
    }
    if (!regionOf(id) || id === localRegion) return;
    localRegion = id;
    localListeners.slice().forEach(function (fn) {
      try {
        fn();
      } catch {
        /* listener error */
      }
    });
  }
  function onLangChange(fn) {
    var i = I18();
    if (i && typeof i.onChange === 'function') {
      var off = safe(function () {
        return i.onChange(fn);
      }, null);
      if (typeof off === 'function') return off;
    }
    localListeners.push(fn);
    return function () {
      localListeners = localListeners.filter(function (x) {
        return x !== fn;
      });
    };
  }
  var registered = false;
  function registerCopy() {
    var i = I18();
    if (registered || !i || typeof i.register !== 'function') return;
    try {
      i.register(NS, DICT);
      registered = true;
    } catch {
      /* local copy stays authoritative */
    }
  }

  /* raw template for a key in the active language (fr fallback) — local table. */
  function raw(key, l) {
    l = l || lang();
    var d = DICT[l] || DICT.fr;
    var v = d[key];
    if (v == null) v = DICT.fr[key];
    return v;
  }
  function hasKey(key) {
    return raw(key) != null;
  }
  function pluralForm(n) {
    try {
      return new Intl.PluralRules(loc()).select(n);
    } catch {
      return n === 1 ? 'one' : 'other';
    }
  }
  function pick(v, n) {
    if (v && typeof v === 'object') {
      var f = pluralForm(n);
      return v[f] != null ? v[f] : v.other;
    }
    return v;
  }
  /* Template in the active region: NotaI18n.t (regional spelling en-US / de-CH, typography) when the namespace is registered,
     else the local table. Placeholders other than {n} are left in place. */
  function template(key, n) {
    var i = I18();
    if (registered && i && typeof i.t === 'function' && hasKey(key)) {
      var s = safe(function () {
        return i.t(NS + '.' + key, n != null ? { n: n } : undefined);
      }, null);
      if (typeof s === 'string' && s !== NS + '.' + key) return s;
    }
    var v = pick(raw(key), n != null ? Number(n) : 1);
    if (v == null) return null;
    return String(v)
      .replace(/\{n\}/g, n != null ? fmtInt(n) : '{n}')
      .replace(/#/g, n != null ? fmtInt(n) : '#');
  }
  /* tr(key, vars) → plain text (not escaped). Plural keys use vars.n. */
  function tr(key, vars) {
    var v = template(key, vars && vars.n != null ? Number(vars.n) : null);
    if (v == null) return key;
    return v.replace(/\{(\w+)\}/g, function (m, k) {
      return vars && vars[k] != null ? String(vars[k]) : m;
    });
  }
  /* trh(key, vars) → HTML: literal parts escaped, vars escaped unless given as {html}. */
  function trh(key, vars) {
    var v = template(key, vars && vars.n != null ? Number(vars.n) : null);
    if (v == null) return esc(key);
    var out = '',
      re = /\{(\w+)\}/g,
      last = 0,
      m;
    while ((m = re.exec(v))) {
      out += esc(v.slice(last, m.index));
      var x = vars ? vars[m[1]] : null;
      out += x == null ? esc(m[0]) : x.html != null ? x.html : esc(x);
      last = m.index + m[0].length;
    }
    return out + esc(v.slice(last));
  }
  function H(html) {
    return { html: html };
  }
  /* static string holders, relabelled in place on language change */
  function T(key, tag) {
    return (
      '<' +
      (tag || 'span') +
      ' data-t="' +
      key +
      '">' +
      esc(tr(key)) +
      '</' +
      (tag || 'span') +
      '>'
    );
  }
  function TA(map) {
    // { 'aria-label': 'key', placeholder: 'key2' } → attributes + data-ta
    var spec = Object.keys(map)
      .map(function (a) {
        return a + '=' + map[a];
      })
      .join(';');
    return (
      Object.keys(map)
        .map(function (a) {
          return a + '="' + esc(tr(map[a])) + '"';
        })
        .join(' ') +
      ' data-ta="' +
      spec +
      '"'
    );
  }
  function relabel(root) {
    var els = root.querySelectorAll('[data-t]');
    for (var i = 0; i < els.length; i++) {
      var s = tr(els[i].getAttribute('data-t'));
      if (els[i].textContent !== s) els[i].textContent = s;
    }
    els = root.querySelectorAll('[data-ta]');
    for (var j = 0; j < els.length; j++) {
      els[j]
        .getAttribute('data-ta')
        .split(';')
        .forEach(function (pair) {
          var p = pair.split('=');
          if (p.length === 2) els[j].setAttribute(p[0], tr(p[1]));
        });
    }
  }
  /* Lower-case the first letter where the language allows it inside a sentence (never in German: nouns). */
  function lcIn(s) {
    return lang() === 'de' ? String(s || '') : lowerFirst(s);
  }

  function num(v) {
    var n = typeof v === 'string' ? parseFloat(v) : v;
    return typeof n === 'number' && isFinite(n) ? n : null;
  }
  function toDate(v) {
    if (v == null) return null;
    var d = v instanceof Date ? v : new Date(v);
    return isNaN(d) ? null : d;
  }
  function arr(v) {
    return Array.isArray(v) ? v : [];
  }
  function first() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return null;
  }
  function fold(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }
  function hex(c) {
    return /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(c || ''))
      ? String(c)
      : null;
  }
  function stripDot(s) {
    return String(s || '').replace(/\s*\.\s*$/, '');
  }
  function lowerFirst(s) {
    s = String(s || '');
    return s.charAt(0).toLowerCase() + s.slice(1);
  }
  function slug(s) {
    return fold(s)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
  /* engine strings: French typography only when the UI is French */
  function ty(s) {
    return lang() === 'fr' ? typo(s) : String(s == null ? '' : s);
  }
  function t(s) {
    return esc(ty(s));
  }

  /* ---------------------------------------------------------------- formatters (NotaI18n first, Intl fallback) */

  var fmtCache = {};
  function nf(kind, opts) {
    var key = loc() + '|' + kind;
    if (!fmtCache[key]) {
      try {
        fmtCache[key] = new Intl.NumberFormat(loc(), opts);
      } catch {
        fmtCache[key] = new Intl.NumberFormat('fr-FR', opts);
      }
    }
    return fmtCache[key];
  }
  function df(kind, opts) {
    var key = loc() + '|d|' + kind;
    if (!fmtCache[key]) {
      try {
        fmtCache[key] = new Intl.DateTimeFormat(loc(), opts);
      } catch {
        fmtCache[key] = new Intl.DateTimeFormat('fr-FR', opts);
      }
    }
    return fmtCache[key];
  }
  function viaI18n(name, args) {
    var i = I18();
    if (!i || typeof i[name] !== 'function') return null;
    var s = safe(function () {
      return i[name].apply(i, args);
    }, null);
    return typeof s === 'string' && s ? s : null;
  }
  function fmtInt(n) {
    n = Math.round(n || 0);
    return (
      viaI18n('num', [n, { maximumFractionDigits: 0 }]) ||
      nf('int', { maximumFractionDigits: 0 }).format(n)
    );
  }
  function fmtDec(n) {
    return (
      viaI18n('num', [n, { maximumFractionDigits: 1 }]) ||
      nf('dec1', { maximumFractionDigits: 1 }).format(n)
    );
  }
  function fmtPct(n) {
    return (
      viaI18n('pct', [n || 0]) ||
      nf('pct', { style: 'percent', maximumFractionDigits: 1 }).format(
        (n || 0) / 100,
      )
    );
  }
  function fmtEur(n) {
    if (n == null) return '—';
    n = Math.round(n);
    return (
      viaI18n('money', [n, { decimals: 0 }]) ||
      nf('eur', {
        style: 'currency',
        currency: 'EUR',
        maximumFractionDigits: 0,
        minimumFractionDigits: 0,
      }).format(n)
    );
  }
  function fmtEurHT(n) {
    return n == null ? '—' : tr('moneyHT', { amount: fmtEur(n) });
  }
  function fmtKg(n) {
    if (n == null) return '';
    var v = Math.abs(n) >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
    try {
      return nf('kg', {
        style: 'unit',
        unit: 'kilogram',
        unitDisplay: 'short',
        maximumFractionDigits: 1,
      }).format(v);
    } catch {
      return fmtDec(v) + NB + 'kg';
    }
  }
  /* plural key with {n} formatted per locale (+ extra vars) */
  function pn(key, n, extra) {
    return tr(key, Object.assign({}, extra || {}, { n: n }));
  }

  /* « 1er » for the first day of the month (French typography) */
  function first1(str) {
    return lang() === 'fr'
      ? String(str).replace(/(^|\s)1(?=[\s\u00a0\u202f][a-zéû])/, '$11er')
      : String(str);
  }
  function fmtDay(d) {
    return first1(
      viaI18n('date', [d, 'short']) ||
        df('day', { day: 'numeric', month: 'short' }).format(d),
    );
  }
  function fmtTime(d) {
    return (
      viaI18n('date', [d, 'time']) ||
      df('time', { hour: 'numeric', minute: '2-digit' }).format(d)
    );
  }
  function fmtLongDate(d) {
    return first1(
      viaI18n('date', [
        d,
        { weekday: 'long', day: 'numeric', month: 'long' },
      ]) ||
        df('long', { weekday: 'long', day: 'numeric', month: 'long' }).format(
          d,
        ),
    );
  }
  function fmtWeekday(d) {
    return (
      viaI18n('date', [d, { weekday: 'long' }]) ||
      df('wd', { weekday: 'long' }).format(d)
    );
  }
  function now() {
    var E = engine();
    try {
      if (E && typeof E.today === 'function') {
        var d = toDate(E.today());
        if (d) return d;
      }
    } catch {
      /* real clock */
    }
    return new Date();
  }
  function dayStart(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  function rtf() {
    var key = loc() + '|rtf';
    if (!fmtCache[key]) {
      try {
        fmtCache[key] = new Intl.RelativeTimeFormat(loc(), {
          numeric: 'auto',
          style: 'short',
        });
      } catch {
        fmtCache[key] = new Intl.RelativeTimeFormat('fr-FR', {
          numeric: 'auto',
          style: 'short',
        });
      }
    }
    return fmtCache[key];
  }
  function relTime(d) {
    d = toDate(d);
    if (!d) return '';
    var n = now(),
      diff = n.getTime() - d.getTime();
    if (diff < 0) return fmtDay(d);
    var min = Math.floor(diff / 60000),
      days = Math.round((dayStart(n) - dayStart(d)) / 86400000),
      s;
    if (min < 1) s = tr('justNow');
    else if (min < 60) s = rtf().format(-min, 'minute');
    else if (days === 0) s = rtf().format(-Math.floor(min / 60), 'hour');
    else if (days < 7)
      s = viaI18n('relative', [d, n]) || rtf().format(-days, 'day');
    else s = fmtDay(d);
    return s.replace(/(\d)[ \u00a0\u202f](?=\D)/g, '$1' + NB);
  }
  function fmtDayTime(d) {
    d = toDate(d);
    return d ? tr('dayAt', { date: fmtDay(d), time: fmtTime(d) }) : '';
  }
  function langName(code) {
    try {
      return new Intl.DisplayNames([loc()], { type: 'language' }).of(code);
    } catch {
      return code;
    }
  }

  function luminance(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    var c = [0, 2, 4].map(function (i) {
      var v = parseInt(h.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function inkFor(c) {
    var E = engine();
    try {
      if (E && typeof E.contrastInk === 'function') {
        var k = hex(E.contrastInk(c));
        if (k) return k;
      }
    } catch {
      /* computed below */
    }
    var L = luminance(c);
    return 1.05 / (L + 0.05) > (L + 0.05) / (0.0484 + 0.05)
      ? '#FFFFFF'
      : '#0B1215';
  }

  function reducedMotion() {
    var M = window.NotaMotion;
    if (M && typeof M.reduced === 'boolean') return M.reduced;
    return !!(
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  /* ================================================================== icons */

  var UI = {
    back: '<path d="M16 10H4M8.5 5.5 4 10l4.5 4.5"/>',
    eye: '<path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2.2"/>',
    search:
      '<circle cx="8.75" cy="8.75" r="5.25"/><path d="m12.75 12.75 4 4"/>',
    filter: '<path d="M3.5 5.5h13M6 10h8M8.5 14.5h3"/>',
    sliders:
      '<path d="M3.5 6.5h7M14.5 6.5h2M3.5 13.5h2M9.5 13.5h7"/><circle cx="12.5" cy="6.5" r="2"/><circle cx="7.5" cy="13.5" r="2"/>',
    close: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
    check: '<path d="M4.75 10.5l3.25 3.25 7.25-7.5"/>',
    chevron: '<path d="M6 8l4 4 4-4"/>',
    bolt: '<path d="M11 2.75 4.75 11h4.5l-.75 6.25L14.75 9h-4.5z"/>',
    person:
      '<circle cx="10" cy="6.75" r="3"/><path d="M4.25 16.5c.55-3 2.85-4.75 5.75-4.75s5.2 1.75 5.75 4.75"/>',
    flask:
      '<path d="M8 2.75h4M8.5 2.75v4.75L4.4 15a1.4 1.4 0 0 0 1.25 2.1h8.7A1.4 1.4 0 0 0 15.6 15L11.5 7.5V2.75M6.6 12.5h6.8"/>',
    phone:
      '<path d="M5.2 3.5h2.3l1.2 3.2-1.6 1.2a8.5 8.5 0 0 0 4 4l1.2-1.6 3.2 1.2v2.3a1.2 1.2 0 0 1-1.3 1.2C8.4 16.4 3.6 11.6 4 5.8a1.2 1.2 0 0 1 1.2-1.3z"/>',
    mail: '<rect x="3" y="4.5" width="14" height="11" rx="1.5"/><path d="M3.5 6l6.5 4.8L16.5 6"/>',
    spark:
      '<path d="M10 3v3.2M10 13.8V17M3 10h3.2M13.8 10H17M5.2 5.2l2.2 2.2M12.6 12.6l2.2 2.2M14.8 5.2l-2.2 2.2M7.4 12.6l-2.2 2.2"/>',
    drop: '<path d="M10 3.25s-5 5.4-5 8.9a5 5 0 0 0 10 0c0-3.5-5-8.9-5-8.9z"/>',
    globe:
      '<circle cx="10" cy="10" r="7.25"/><path d="M2.75 10h14.5M10 2.75c1.9 2 2.9 4.45 2.9 7.25S11.9 15.25 10 17.25C8.1 15.25 7.1 12.8 7.1 10S8.1 4.75 10 2.75z"/>',
  };
  function ico(name, cls) {
    return (
      '<svg class="s-ico' +
      (cls ? ' ' + cls : '') +
      '" viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
      (UI[name] || UI.drop) +
      '</svg>'
    );
  }
  function noteIcon(id, size, fallback) {
    var I = window.NotaIcons;
    if (
      I &&
      fallback &&
      typeof I.has === 'function' &&
      id &&
      !safe(function () {
        return I.has(String(id));
      }, false)
    )
      id = fallback;
    if (I && typeof I.svg === 'function' && id) {
      try {
        var s = I.svg(String(id), { size: size || 16 });
        if (s && /<svg/i.test(s))
          return /aria-hidden/.test(s.slice(0, s.indexOf('>')))
            ? s
            : s.replace(/<svg\b/i, '<svg aria-hidden="true" focusable="false"');
      } catch {
        /* fallback */
      }
    }
    return ico('drop');
  }

  /* ================================================================== data layer (contract SPEC_V3 §B7) */

  function store() {
    return window.NotaStore || null;
  }
  function engine() {
    return window.NotaEngine || null;
  }
  function safe(fn, dflt) {
    try {
      var v = fn();
      return v === undefined ? dflt : v;
    } catch {
      return dflt;
    }
  }

  var FALLBACK_REPS = [
    {
      id: 'camille-roux',
      name: 'Camille Roux',
      initials: 'CR',
      role: 'Commerciale grands comptes',
      region: 'Sud-Est',
      color: '#4C5300',
    },
    {
      id: 'thomas-nguyen',
      name: 'Thomas Nguyen',
      initials: 'TN',
      role: 'Grands comptes',
      region: 'Nord',
      color: '#2F5D7C',
    },
    {
      id: 'lea-bernard',
      name: 'Léa Bernard',
      initials: 'LB',
      role: 'Expert application boissons',
      region: 'France',
      color: '#6E4A86',
    },
  ];
  function reps() {
    var E = engine();
    return E && Array.isArray(E.REPS) && E.REPS.length ? E.REPS : FALLBACK_REPS;
  }
  function normRep(r) {
    if (!r) return null;
    if (typeof r === 'string') r = repById(r) || { id: r, name: r };
    var name = String(r.name || '');
    var initials =
      r.initials ||
      name
        .split(/\s+/)
        .map(function (w) {
          return w.charAt(0);
        })
        .join('')
        .slice(0, 2)
        .toUpperCase();
    return {
      id: String(r.id || name),
      name: name,
      initials: initials,
      role: r.role || '',
      region: r.region || '',
      color: hex(r.color) || '#4A5256',
      ink: hex(r.ink),
    };
  }
  function repById(id) {
    var list = reps();
    for (var i = 0; i < list.length; i++)
      if (String(list[i].id) === String(id)) return list[i];
    return null;
  }
  function me() {
    var list = reps();
    for (var i = 0; i < list.length; i++)
      if (list[i].name === ME_NAME) return normRep(list[i]);
    return normRep(list[0]);
  }

  /* Labels are resolved at render time (language can change while mounted). */
  function typeLabel(type) {
    return tr('type_' + type);
  }
  function kindLabel(type) {
    return tr('kind_' + type);
  }
  var STATUS_IDS = {
    confirmee: 1,
    revue: 1,
    validee: 1,
    conditions: 1,
    preparation: 1,
    expediee: 1,
    livree: 1,
    transmise: 1,
    'prise-en-charge': 1,
    repondue: 1,
  };
  /* Sales-side status wording, keyed by status id (the store's statusLabel is only a fallback for unknown ids). */
  function statusLabel(r) {
    var id =
      r.status === 'validee' && r.decision && r.decision.type === 'conditions'
        ? 'conditions'
        : r.status;
    if (STATUS_IDS[id]) return tr('s_' + id);
    return ty(stripDot(r.storeStatusLabel || ''));
  }
  var DONE = { livree: 1, repondue: 1 };
  var TIER_IDS = ['strategique', 'croissance', 'decouverte'];
  function tierLabel(id, fallback) {
    return TIER_IDS.indexOf(id) >= 0 ? tr('tier_' + id) : ty(fallback || '');
  }
  /* Job titles: stored in French; translated for the other languages when known. */
  function roleLabel(role) {
    if (!role) return '';
    if (lang() === 'fr') return ty(role);
    return hasKey('role_' + slug(role))
      ? tr('role_' + slug(role))
      : String(role);
  }
  function repRole(rep) {
    return rep ? roleLabel(rep.role) : '';
  }
  /* Catalogue names come from the engine (localised there); re-read them by id so a language change shows at once. */
  function productName(p) {
    if (!p) return tr('custom');
    var E = engine();
    var ref =
      p.refId && E && typeof E.getRef === 'function'
        ? safe(function () {
            return E.getRef(p.refId);
          }, null)
        : null;
    var note =
      !ref && p.noteId && E && typeof E.note === 'function'
        ? safe(function () {
            return E.note(p.noteId);
          }, null)
        : null;
    return ty(first(ref && ref.name, note && note.label, p.name, tr('custom')));
  }

  function normRow(r) {
    if (!r || r.id == null) return null;
    var kind = r.kind === 'expert' ? 'expert' : 'commande';
    var type =
      kind === 'expert'
        ? 'expert'
        : r.lane === 'accompagnee'
          ? 'accompagnee'
          : 'directe';
    var c = r.client || {},
      ct = r.contact || {},
      p = r.product || null;
    /* expert requests: the note the client asked for wins over a « closest » catalogue reference (QA m10: « banane ») */
    var rn = r.requestedNote || (p && p.requestedNote) || null;
    if (
      kind === 'expert' &&
      rn &&
      typeof rn === 'object' &&
      (rn.label || rn.id)
    ) {
      p = {
        refId: '',
        name: rn.label || rn.custom || '',
        noteId: rn.id || rn.noteId || null,
        color: rn.color || null,
        ink: rn.ink || null,
        icon: rn.icon || rn.id || null,
        iconFallback: rn.iconFallback || null,
      };
    } else if (kind === 'expert' && typeof rn === 'string' && rn) {
      p = {
        refId: '',
        name: rn,
        noteId: null,
        color: null,
        ink: null,
        icon: null,
      };
    }
    var assignee = normRep(r.assignee);
    if (S && S.assignOverride[String(r.id)])
      assignee = normRep(S.assignOverride[String(r.id)]);
    var tier = r.tier || null;
    return {
      id: String(r.id),
      dossierId: r.dossierId != null ? String(r.dossierId) : null,
      kind: kind,
      type: type,
      orderId: kind === 'commande' ? String(first(r.orderId, r.id)) : null,
      client: { name: first(c.name, '—'), city: c.city || '' },
      contact: { name: ct.name || '', role: ct.role || '' },
      product: p
        ? {
            refId: p.refId || '',
            name: first(p.name, ''),
            color: hex(p.color),
            ink: hex(p.ink),
            icon: p.icon || null,
            iconFallback: p.iconFallback || null,
            noteId: p.noteId || null,
          }
        : null,
      qtyKg: num(r.qtyKg),
      amountEur: num(r.amountEur),
      status: String(r.status || ''),
      storeStatusLabel: r.statusLabel || '',
      decision: r.decision || null,
      needsAction: !!r.needsAction,
      assignee: assignee,
      tier: tier,
      storeTierLabel: r.tierLabel || '',
      receivedAt: toDate(r.receivedAt),
      live: !!r.live,
      number: first(r.number, null),
    };
  }

  /* Fallback (no pipeline() yet): orders + expert requests derived from V2 dossiers(). */
  function deriveRows() {
    var st = store(),
      E = engine();
    var ds = safe(function () {
      return st.dossiers();
    }, []);
    var out = [];
    arr(ds).forEach(function (d) {
      var co = (d.client && d.client.company) || {},
        ct = (d.client && d.client.contact) || {};
      var pot = d.potential || {};
      var ref = d.chosenRef || null;
      var product = ref
        ? {
            refId: ref.id,
            name: ref.name,
            color: ref.color,
            ink: ref.ink || (hex(ref.color) ? inkFor(ref.color) : null),
            icon: ref.icon || (ref.noteIds || [])[0] || ref.family,
          }
        : null;
      var mode = d.routing && d.routing.mode;
      var base = {
        dossierId: d.id,
        client: { name: co.name, city: co.city },
        contact: { name: ct.name, role: ct.role },
        product: product,
        tier: pot.tier,
        tierLabel: pot.tierLabel,
        live: !!d.live,
      };
      if (d.kind === 'expert' || mode === 'expert') {
        var expRep =
          safe(function () {
            return E.assignRep({ company: co, ref: ref, kind: 'expert' });
          }, null) || FALLBACK_REPS[2];
        out.push(
          Object.assign({}, base, {
            id: d.requestId || d.id,
            kind: 'expert',
            lane: 'accompagnee',
            status: d.status,
            statusLabel: d.statusLabel,
            needsAction: false,
            assignee: expRep,
            receivedAt: d.createdAt,
            number: d.number,
          }),
        );
      } else if (d.order) {
        var o =
          safe(function () {
            return st.order(d.order.id);
          }, null) || d.order;
        var review =
          (o.mode || (o.routing && o.routing.mode)) === 'review' ||
          o.status === 'revue';
        var rep = review
          ? o.assignee ||
            safe(function () {
              return E.assignRep({ company: co, ref: ref, kind: 'commande' });
            }, null) ||
            FALLBACK_REPS[0]
          : null;
        out.push(
          Object.assign({}, base, {
            id: o.id,
            orderId: o.id,
            kind: 'commande',
            lane: review ? 'accompagnee' : 'directe',
            qtyKg: o.qtyKg,
            amountEur: o.amountEur,
            status: o.status,
            statusLabel: o.statusLabel,
            needsAction: o.status === 'revue',
            assignee: rep,
            receivedAt: o.createdAt || d.createdAt,
            number: o.number,
          }),
        );
      }
    });
    return out;
  }

  function loadRows() {
    var st = store();
    if (!st) return [];
    var raw = null;
    if (typeof st.pipeline === 'function')
      raw = safe(function () {
        return st.pipeline();
      }, null);
    if (!Array.isArray(raw)) {
      raw = deriveRows();
      if (S) S.derived = true;
    } else if (S) S.derived = false;
    return raw.map(normRow).filter(Boolean);
  }

  function computeKpis(rows) {
    var k = {
      directes: { count: 0, amountEur: 0 },
      accompagnees: { count: 0, amountEur: 0, pending: 0 },
      directRatePct: 0,
    };
    rows.forEach(function (r) {
      if (r.type === 'directe') {
        k.directes.count++;
        k.directes.amountEur += r.amountEur || 0;
      } else if (r.type === 'accompagnee') {
        k.accompagnees.count++;
        k.accompagnees.amountEur += r.amountEur || 0;
        if (r.needsAction) k.accompagnees.pending++;
      }
    });
    var tot = k.directes.count + k.accompagnees.count;
    k.directRatePct = tot ? Math.round((100 * k.directes.count) / tot) : 0;
    return k;
  }
  function laneKpis(rows) {
    var k =
      safe(function () {
        return store().kpis();
      }, null) || {};
    var c = computeKpis(rows);
    var okD = k.directes && num(k.directes.count) != null,
      okA = k.accompagnees && num(k.accompagnees.count) != null;
    return {
      directes: okD
        ? {
            count: num(k.directes.count),
            amountEur: num(k.directes.amountEur) || 0,
          }
        : c.directes,
      accompagnees: okA
        ? {
            count: num(k.accompagnees.count),
            amountEur: num(k.accompagnees.amountEur) || 0,
            pending: num(k.accompagnees.pending) || 0,
          }
        : c.accompagnees,
      directRatePct:
        num(k.directRatePct) != null
          ? Math.round(num(k.directRatePct))
          : c.directRatePct,
    };
  }
  function threshold() {
    var st = store();
    return (st && st.settings && num(st.settings.reviewThresholdEur)) || 5000;
  }
  function dossierOf(r) {
    var st = store();
    if (!st || typeof st.dossier !== 'function') return null;
    return (
      safe(function () {
        return st.dossier(r.dossierId || r.id);
      }, null) ||
      (r.orderId
        ? safe(function () {
            return st.dossier(r.orderId);
          }, null)
        : null)
    );
  }
  function orderOf(r) {
    var st = store();
    if (!r.orderId || !st || typeof st.order !== 'function') return null;
    return safe(function () {
      return st.order(r.orderId);
    }, null);
  }

  /* ================================================================== module state */

  var S = null; // per-mount state
  var seen = null; // row ids already shown (module-level: rows created while away animate on return)
  var local = {}; // id → { call: Date } (simulated actions)

  function bucket(r) {
    return r.needsAction ? 'pending' : DONE[r.status] ? 'done' : 'progress';
  }
  var STATUS_OPTS = [
    { id: 'pending', key: 'stPending' },
    { id: 'progress', key: 'stProgress' },
    { id: 'done', key: 'stDone' },
  ];
  var PERIOD_OPTS = [
    { id: 'today', key: 'pToday' },
    { id: '7d', key: 'p7' },
    { id: '30d', key: 'p30' },
  ];
  var SEGS = [
    { id: 'all', key: 'segAll' },
    { id: 'directe', key: 'segDirect' },
    { id: 'accompagnee', key: 'segAssisted' },
    { id: 'expert', key: 'segExpert' },
  ];
  function optLabel(o) {
    return o.key ? tr(o.key) : o.label;
  }

  function periodStart(id) {
    var n = now();
    if (id === 'today') return new Date(dayStart(n));
    return new Date(dayStart(n) - (id === '7d' ? 6 : 29) * 86400000);
  }
  function repOpts() {
    var m = me(),
      out = [{ id: m.id, key: 'myCases', rep: m }];
    reps().forEach(function (r) {
      var n = normRep(r);
      if (n.id !== m.id) out.push({ id: n.id, label: n.name, rep: n });
    });
    return out;
  }
  function filterCount() {
    return (
      S.f.status.length +
      S.f.rep.length +
      S.f.tier.length +
      (S.f.period ? 1 : 0)
    );
  }
  function anyActive() {
    return !!(S.q.trim() || S.seg !== 'all' || filterCount());
  }

  function matches(r, ignoreSeg) {
    if (!ignoreSeg && S.seg !== 'all' && r.type !== S.seg) return false;
    var q = fold(S.q).trim();
    if (q) {
      var hay = fold(
        [
          r.client.name,
          r.client.city,
          r.contact.name,
          r.product && r.product.name,
          r.product && productName(r.product),
          r.product && r.product.refId,
          r.number != null
            ? 'n° ' + r.number + ' ' + tr('number', { n: r.number })
            : '',
          typeLabel(r.type),
          kindLabel(r.type),
        ].join(' '),
      );
      var parts = q.split(/\s+/);
      for (var i = 0; i < parts.length; i++)
        if (hay.indexOf(parts[i]) < 0) return false;
    }
    if (S.f.status.length && S.f.status.indexOf(bucket(r)) < 0) return false;
    if (S.f.rep.length && !(r.assignee && S.f.rep.indexOf(r.assignee.id) >= 0))
      return false;
    if (S.f.tier.length && S.f.tier.indexOf(r.tier) < 0) return false;
    if (
      S.f.period &&
      !(r.receivedAt && r.receivedAt >= periodStart(S.f.period))
    )
      return false;
    return true;
  }
  function sortRows(rows) {
    return rows.slice().sort(function (a, b) {
      if (a.needsAction !== b.needsAction) return a.needsAction ? -1 : 1;
      return (
        (b.receivedAt ? b.receivedAt.getTime() : 0) -
        (a.receivedAt ? a.receivedAt.getTime() : 0)
      );
    });
  }
  function rowById(id) {
    for (var i = 0; i < S.rows.length; i++)
      if (S.rows[i].id === id) return S.rows[i];
    return null;
  }

  /* ================================================================== small view pieces */

  function avatar(rep, cls) {
    if (!rep) return '';
    var c = rep.color,
      k = rep.ink || inkFor(c);
    return (
      '<span class="s-av' +
      (cls ? ' ' + cls : '') +
      '" style="--av:' +
      c +
      ';--av-ink:' +
      k +
      '" aria-hidden="true">' +
      esc(rep.initials) +
      '</span>'
    );
  }
  function swatch(p, cls, size) {
    var A = window.NotaArt,
      art =
        p && A && typeof A.svg === 'function'
          ? safe(function () {
              var id =
                (A.has && A.has(p.noteId) && p.noteId) ||
                (A.has && A.has(p.icon) && p.icon) ||
                null;
              return id ? A.svg(id, { size: (size || 16) * 2 }) : null;
            }, null)
          : null;
    if (art)
      return (
        '<span class="s-sw s-sw--art' +
        (cls ? ' ' + cls : '') +
        '" style="--sw:' +
        ((p && p.color) || '#E4E2DA') +
        '" aria-hidden="true">' +
        art +
        '</span>'
      );
    var c = (p && p.color) || '#E4E2DA';
    var k = (p && p.ink) || inkFor(c);
    return (
      '<span class="s-sw' +
      (cls ? ' ' + cls : '') +
      '" style="--sw:' +
      c +
      ';--sw-ink:' +
      k +
      '" aria-hidden="true">' +
      (p ? noteIcon(p.icon, size || 16, p.iconFallback) : ico('flask')) +
      '</span>'
    );
  }
  function typePill(type) {
    return (
      '<span class="s-type s-type--' +
      type +
      '"><i aria-hidden="true"></i>' +
      esc(typeLabel(type)) +
      '</span>'
    );
  }
  function statusHtml(r) {
    if (r.needsAction)
      return (
        '<span class="s-status is-pending" title="' +
        esc(tr('s_revue')) +
        '"><i aria-hidden="true"></i><span class="s-ell">' +
        esc(tr('s_revue')) +
        '</span></span>'
      );
    var label = statusLabel(r) || '—';
    return (
      '<span class="s-status' +
      (DONE[r.status] ? ' is-done' : '') +
      '" title="' +
      esc(label) +
      '"><i aria-hidden="true"></i><span class="s-ell">' +
      esc(label) +
      '</span></span>'
    );
  }

  /* ================================================================== shell */

  function laneHtml(id) {
    var isD = id === 'directe';
    return (
      '<button type="button" class="s-lane s-lane--' +
      id +
      '" data-act="lane" data-lane="' +
      id +
      '" aria-pressed="false" aria-describedby="s-lane-' +
      id +
      '-sub">' +
      '<span class="s-lane__head">' +
      '<span class="s-lane__ico" aria-hidden="true">' +
      ico(isD ? 'bolt' : 'person') +
      '</span>' +
      '<span class="s-lane__titles"><span class="s-lane__title" data-t="' +
      (isD ? 'laneDirect' : 'laneAssisted') +
      '">' +
      esc(tr(isD ? 'laneDirect' : 'laneAssisted')) +
      '</span>' +
      '<span class="s-lane__sub" id="s-lane-' +
      id +
      '-sub" data-t="' +
      (isD ? 'laneDirectSub' : 'laneAssistedSub') +
      '">' +
      esc(tr(isD ? 'laneDirectSub' : 'laneAssistedSub')) +
      '</span></span>' +
      '<span class="s-lane__filter" aria-hidden="true">' +
      ico('check') +
      T('filtered') +
      '</span>' +
      '</span>' +
      '<span class="s-lane__nums">' +
      '<span class="s-lane__count"><span class="s-lane__n s-num" data-s="' +
      id +
      '-n">0</span><span class="s-lane__unit" data-s="' +
      id +
      '-unit"></span></span>' +
      '<span class="s-lane__amount s-num" data-s="' +
      id +
      '-eur"></span>' +
      '</span>' +
      '<span class="s-lane__foot" data-s="' +
      id +
      '-foot"></span>' +
      '</button>'
    );
  }

  function chipGroup(group, titleKey, opts, single) {
    return (
      '<fieldset class="s-fgroup"><legend data-t="' +
      titleKey +
      '">' +
      esc(tr(titleKey)) +
      '</legend><div class="s-fchips">' +
      opts
        .map(function (o) {
          return (
            '<button type="button" class="s-fchip" data-act="fchip" data-group="' +
            group +
            '" data-value="' +
            esc(o.id) +
            '" aria-pressed="false"' +
            (single ? ' data-single="1"' : '') +
            '>' +
            (o.rep ? avatar(o.rep, 's-av--xs') : '') +
            (o.key ? T(o.key) : '<span>' + esc(o.label) + '</span>') +
            '</button>'
          );
        })
        .join('') +
      '</div></fieldset>'
    );
  }

  /* Region / language control (SPEC_V4 §1): globe + « France · Français », popover grouped by language, search, keyboard. */
  function regionHtml() {
    return (
      '<div class="s-popwrap s-region" data-popwrap="region">' +
      '<button type="button" class="s-regbtn" data-act="pop" data-pop="region" aria-expanded="false" aria-controls="s-pop-region" aria-haspopup="dialog" data-s="reg-btn">' +
      ico('globe') +
      '<span class="s-regbtn__l" data-s="reg-label"></span>' +
      '<span class="s-regbtn__code s-num" data-s="reg-code" aria-hidden="true"></span>' +
      ico('chevron', 's-regbtn__chev') +
      '</button>' +
      '<div class="s-pop s-pop--region" id="s-pop-region" role="dialog" aria-labelledby="s-reg-title" hidden>' +
      '<p class="s-pop__title s-reg__title" id="s-reg-title" data-t="regionTitle">' +
      esc(tr('regionTitle')) +
      '</p>' +
      '<label class="s-regq">' +
      ico('search') +
      '<span class="ui-sr" data-t="regionSearch">' +
      esc(tr('regionSearch')) +
      '</span>' +
      '<input type="search" data-s="reg-q" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="s-reg-list" autocomplete="off" spellcheck="false" ' +
      TA({ placeholder: 'regionSearch' }) +
      '>' +
      '</label>' +
      '<div class="s-reglist" id="s-reg-list" role="listbox" data-s="reg-list" ' +
      TA({ 'aria-label': 'regionList' }) +
      '></div>' +
      '<p class="s-reg__empty" data-s="reg-empty" data-t="regionEmpty" hidden>' +
      esc(tr('regionEmpty')) +
      '</p>' +
      '</div>' +
      '</div>'
    );
  }

  function shellHtml() {
    var m = me();
    var segs = SEGS.map(function (s, i) {
      return (
        '<button type="button" role="radio" class="s-seg__btn" data-act="seg" data-seg="' +
        s.id +
        '" aria-checked="' +
        (i === 0) +
        '" tabindex="' +
        (i === 0 ? 0 : -1) +
        '">' +
        T(s.key) +
        '<span class="s-seg__n s-num" data-s="segn-' +
        s.id +
        '"></span></button>'
      );
    }).join('');
    return (
      '' +
      '<header class="s-bar" data-s="bar">' +
      '<button type="button" class="s-brand" data-act="home" ' +
      TA({ 'aria-label': 'brandHome', title: 'brandHome' }) +
      '><span class="s-brand__word">Nota<i aria-hidden="true"></i></span>' +
      T('brandSub').replace('<span ', '<span class="s-brand__sub" ') +
      '</button>' +
      '<div class="s-bar__tags" data-s="tags">' +
      '<span class="s-tag s-tag--sim">' +
      ico('eye') +
      '<span>' +
      T('simTag') +
      '<span class="s-fit-1" data-t="simTagMore">' +
      esc(tr('simTagMore')) +
      '</span></span></span>' +
      '<span class="s-tag s-tag--proto"><span>' +
      T('protoTag').replace('<span ', '<span class="s-fit-long" ') +
      T('protoTagShort').replace('<span ', '<span class="s-fit-short" ') +
      '<span class="s-fit-2" data-t="protoTagEvent">' +
      esc(tr('protoTagEvent')) +
      '</span>' +
      T('protoTagData') +
      '</span></span>' +
      '</div>' +
      '<div class="s-bar__end">' +
      regionHtml() +
      '<span class="s-me">' +
      avatar(m, 's-av--sm') +
      '<span class="s-me__txt"><span class="s-fit-3"><span data-t="mePrefix">' +
      esc(tr('mePrefix')) +
      '</span> </span>' +
      esc(m.name) +
      '</span></span>' +
      '<button type="button" class="s-barbtn" data-act="client">' +
      ico('back') +
      T('clientView') +
      '</button>' +
      '</div>' +
      '</header>' +
      '<main class="s-main" data-s="main">' +
      '<section class="s-hero" data-s="hero">' +
      '<div class="s-head">' +
      '<h1 class="s-h1" data-t="h1">' +
      esc(tr('h1')) +
      '</h1>' +
      '<p class="s-head__date" data-s="date"></p>' +
      '<span class="s-live"><i aria-hidden="true"></i>' +
      T('flowLive') +
      '</span>' +
      '</div>' +
      '<div class="s-hero__grid">' +
      '<div class="s-sky" data-s="sky" role="img" aria-label="">' +
      '<div class="s-sky__top" data-sky-top>' +
      '<ul class="s-sky__legend">' +
      SKY_KEYS.map(function (k) {
        return (
          '<li class="s-sky__key s-sky__key--' +
          k.id +
          '"><i></i>' +
          T(k.key) +
          '<b class="s-num" data-s="sky-' +
          k.id +
          '"></b></li>'
        );
      }).join('') +
      '<li class="s-sky__key s-sky__key--pending" data-s="sky-pending-k"><i></i>' +
      T('stPending') +
      '<b class="s-num" data-s="sky-pending"></b></li></ul>' +
      '<span class="s-sky__hint" data-t="skyHint">' +
      esc(tr('skyHint')) +
      '</span>' +
      '</div>' +
      '</div>' +
      '<div class="s-lanes" role="group" ' +
      TA({ 'aria-label': 'lanesAria' }) +
      '>' +
      laneHtml('directe') +
      laneHtml('accompagnee') +
      '</div>' +
      '</div>' +
      '</section>' +
      '<div class="s-rule">' +
      '<p class="s-rule__txt" data-s="rule"></p>' +
      '<div class="s-popwrap" data-popwrap="rule">' +
      '<button type="button" class="s-btn s-btn--quiet s-btn--sm" data-act="pop" data-pop="rule" aria-expanded="false" aria-controls="s-pop-rule" aria-haspopup="dialog">' +
      ico('sliders') +
      T('ruleBtn') +
      '</button>' +
      '<div class="s-pop s-pop--rule" id="s-pop-rule" role="dialog" ' +
      TA({ 'aria-label': 'ruleAria' }) +
      ' hidden>' +
      '<p class="s-pop__title" data-t="ruleTitle">' +
      esc(tr('ruleTitle')) +
      '</p>' +
      '<div class="s-range"><input type="range" data-s="thr" min="' +
      THRESHOLD_MIN +
      '" max="' +
      THRESHOLD_MAX +
      '" step="' +
      THRESHOLD_STEP +
      '" ' +
      TA({ 'aria-label': 'ruleSlider' }) +
      '>' +
      '<output class="s-range__val s-num" data-s="thr-val"></output></div>' +
      '<div class="s-range__scale s-num" aria-hidden="true"><span data-s="thr-min"></span><span data-s="thr-max"></span></div>' +
      '<ul class="s-pop__rules">' +
      '<li><span class="s-dotk s-dotk--directe"></span><span data-s="thr-d"></span></li>' +
      '<li><span class="s-dotk s-dotk--accompagnee"></span><span data-s="thr-a"></span></li>' +
      '<li><span class="s-dotk s-dotk--accompagnee"></span>' +
      T('rulePack') +
      '</li>' +
      '</ul>' +
      '<p class="s-pop__note" data-t="ruleNote">' +
      esc(tr('ruleNote')) +
      '</p>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<section class="s-panel" aria-labelledby="s-list-title">' +
      '<h2 class="ui-sr" id="s-list-title" data-t="listTitle">' +
      esc(tr('listTitle')) +
      '</h2>' +
      '<div class="s-toolbar">' +
      '<label class="s-search">' +
      ico('search') +
      '<span class="ui-sr" data-t="search">' +
      esc(tr('search')) +
      '</span>' +
      '<input type="search" data-s="q" autocomplete="off" spellcheck="false" ' +
      TA({ placeholder: 'searchPh' }) +
      '>' +
      '</label>' +
      '<div class="s-seg" role="radiogroup" data-s="seg" ' +
      TA({ 'aria-label': 'segAria' }) +
      '><span class="s-seg__thumb" aria-hidden="true" data-s="thumb"></span>' +
      segs +
      '</div>' +
      '<div class="s-popwrap" data-popwrap="filters">' +
      '<button type="button" class="s-btn s-btn--field" data-act="pop" data-pop="filters" aria-expanded="false" aria-controls="s-pop-filters" aria-haspopup="dialog">' +
      ico('filter') +
      T('filters') +
      '<span class="s-badge s-num" data-s="fbadge" hidden></span></button>' +
      '<div class="s-pop s-pop--filters" id="s-pop-filters" role="dialog" ' +
      TA({ 'aria-label': 'filters' }) +
      ' hidden>' +
      chipGroup('status', 'fStatus', STATUS_OPTS) +
      chipGroup('rep', 'fRep', repOpts()) +
      chipGroup(
        'tier',
        'fTier',
        TIER_IDS.map(function (id) {
          return { id: id, key: 'tier_' + id };
        }),
      ) +
      chipGroup('period', 'fPeriod', PERIOD_OPTS, true) +
      '<div class="s-pop__foot"><button type="button" class="s-link" data-act="fclear" data-t="clearFilters">' +
      esc(tr('clearFilters')) +
      '</button>' +
      '<button type="button" class="s-btn s-btn--primary s-btn--sm" data-act="pop-close" data-t="done">' +
      esc(tr('done')) +
      '</button></div>' +
      '</div>' +
      '</div>' +
      '<div class="s-toolbar__end">' +
      '<span class="s-count s-num" data-s="count" aria-live="polite"></span>' +
      '<button type="button" class="s-link" data-act="reset" data-s="reset" data-t="reset">' +
      esc(tr('reset')) +
      '</button>' +
      '</div>' +
      '</div>' +
      '<div class="s-tokens" data-s="tokens" hidden></div>' +
      '<div class="s-table">' +
      '<div class="s-thead" aria-hidden="true">' +
      T('thClient') +
      T('thProduct') +
      T('thAmount').replace('<span ', '<span class="s-r" ') +
      T('thType') +
      T('thStatus') +
      T('thRep') +
      T('thReceived').replace('<span ', '<span class="s-r" ') +
      '</div>' +
      '<ul class="s-list" data-s="list"></ul>' +
      '<div class="s-empty" data-s="empty" hidden>' +
      '<p class="s-empty__t" data-t="emptyT">' +
      esc(tr('emptyT')) +
      '</p>' +
      '<p class="s-empty__d" data-t="emptyD">' +
      esc(tr('emptyD')) +
      '</p>' +
      '<button type="button" class="s-btn s-btn--sm" data-act="reset" data-t="emptyBtn">' +
      esc(tr('emptyBtn')) +
      '</button>' +
      '</div>' +
      '</div>' +
      '</section>' +
      '</main>' +
      '<div class="s-drawer" data-s="drawer" hidden>' +
      '<div class="s-scrim" data-act="close"></div>' +
      '<aside class="s-sheet" role="dialog" aria-modal="true" aria-labelledby="s-dr-title" tabindex="-1" data-s="sheet"></aside>' +
      '</div>' +
      '<p class="ui-sr" aria-live="polite" data-s="announce"></p>'
    );
  }

  /* ================================================================== render: lanes, rule, toolbar */

  function q(sel) {
    return S.el.querySelector(sel);
  }
  function setText(el, txt) {
    if (el && el.textContent !== txt) el.textContent = txt;
  }
  function setHtml(key, el, html) {
    if (!el) return;
    if (S.memo[key] !== html) {
      el.innerHTML = html;
      S.memo[key] = html;
    }
  }

  function countTo(el, to, fmt) {
    if (!el) return;
    var prev = el.getAttribute('data-v');
    el.setAttribute('data-v', String(to));
    var M = window.NotaMotion;
    if (
      prev != null &&
      Number(prev) !== to &&
      M &&
      typeof M.countUp === 'function' &&
      !reducedMotion() &&
      !fmt
    ) {
      try {
        M.countUp(el, to, { from: Number(prev), duration: 600, locale: loc() });
        return;
      } catch {
        /* plain */
      }
    }
    setText(el, fmt ? fmt(to) : fmtInt(to));
  }

  /* V5 — « Paysage des commandes »: the order book as a lit 3D landscape (src/skyline3d.js, raw WebGL1). One column per
     case: x = received day (today at the front right), lane = type, height = amount; the routing threshold is a fine level
     across the scene. The scene mirrors the table: filtered-out cases dim, hover shows the case, click opens its drawer.
     Without WebGL (or without the module) the area is dropped and the two lane cards take the full width. */
  var SKY_KEYS = [
    { id: 'directe', key: 'segDirect' },
    { id: 'accompagnee', key: 'segAssisted' },
    { id: 'expert', key: 'segExpert' },
  ];
  function renderSky() {
    var host = q('[data-s="sky"]'),
      grid = q('.s-hero__grid');
    if (!host || !grid) return;
    if (S.sky === undefined) {
      var M = window.NotaSkyline3D;
      S.sky =
        M && typeof M.mount === 'function'
          ? safe(function () {
              return M.mount(host, {
                pick: skyPick,
                tip: skyTip,
                fail: skyFail,
                reduced: reducedMotion(),
              });
            }, null)
          : null;
    }
    if (grid.classList.contains('is-flat') !== !S.sky)
      grid.classList.toggle('is-flat', !S.sky);
    if (!S.sky) return;
    var n = now(),
      today0 = dayStart(n),
      oldest = today0;
    S.rows.forEach(function (r) {
      if (r.receivedAt) {
        var d0 = dayStart(r.receivedAt);
        if (d0 < oldest) oldest = d0;
      }
    });
    var days = Math.max(
      14,
      Math.min(30, Math.round((today0 - oldest) / 864e5) + 1),
    );
    var start = new Date(
      n.getFullYear(),
      n.getMonth(),
      n.getDate() - (days - 1),
    ).getTime();
    var cnt = { directe: 0, accompagnee: 0, expert: 0 },
      rows = [],
      hot = 0;
    S.rows.forEach(function (r) {
      var at = r.receivedAt ? r.receivedAt.getTime() : n.getTime();
      if (at < start) return;
      var type = r.type in cnt ? r.type : 'accompagnee';
      cnt[type]++;
      if (r.needsAction) hot++;
      rows.push({
        id: r.id,
        type: type,
        amount: r.amountEur,
        at: Math.min(at, n.getTime()),
        hot: r.needsAction,
        dim: S.skyPeek ? S.skyPeek !== type || !matches(r, true) : !matches(r),
        sel: S.openId === r.id,
        fresh: !!S.fresh[r.id],
      });
    });
    var ticks = [];
    for (var k = 0; ; k++) {
      var t = new Date(
        n.getFullYear(),
        n.getMonth(),
        n.getDate() - 7 * k,
        12,
      ).getTime();
      if (t < start) break;
      ticks.unshift({
        t: t,
        text: k ? fmtDay(new Date(t)) : tr('pToday'),
        accent: !k,
      });
    }
    var th = threshold();
    SKY_KEYS.forEach(function (x) {
      setText(q('[data-s="sky-' + x.id + '"]'), fmtInt(cnt[x.id]));
    });
    setText(q('[data-s="sky-pending"]'), fmtInt(hot));
    q('[data-s="sky-pending-k"]').hidden = !hot;
    var aria = tr('skyAria', {
      days: fmtInt(days),
      n: rows.length,
      d: fmtInt(cnt.directe),
      a: fmtInt(cnt.accompagnee),
      x: fmtInt(cnt.expert),
      th: fmtEurHT(th),
    });
    if (host.getAttribute('aria-label') !== aria)
      host.setAttribute('aria-label', aria);
    S.sky.data({
      rows: rows,
      start: start,
      days: days,
      now: n.getTime(),
      threshold: th,
      thrLabel: tr('skyThr', { amount: fmtEurHT(th) }),
      ticks: ticks,
    });
  }
  /* click on a column = click on its table row (same drawer, focus returns to the row) */
  function skyPick(id) {
    if (!S || !rowById(id)) return;
    var li = S.rowEls[id];
    openDrawer(id, li ? li.firstElementChild : null);
  }
  function skyTip(id) {
    var r = S && rowById(id);
    if (!r) return '';
    var p = r.product,
      c = (p && p.color) || '#E4E2DA';
    return (
      '<span class="nsky-tip__k nsky-tip__k--' +
      r.type +
      '"><i></i>' +
      esc(kindLabel(r.type)) +
      '</span>' +
      '<strong class="nsky-tip__t" translate="no">' +
      esc(r.client.name) +
      '</strong>' +
      '<span class="nsky-tip__p"><i style="background:' +
      c +
      '"></i>' +
      esc(productName(p)) +
      '</span>' +
      '<span class="nsky-tip__row">' +
      (r.amountEur != null
        ? '<b class="nsky-tip__a">' + esc(fmtEurHT(r.amountEur)) + '</b>'
        : '') +
      '<span class="nsky-tip__w">' +
      esc(relTime(r.receivedAt)) +
      '</span></span>' +
      (r.needsAction
        ? '<span class="nsky-tip__s"><i></i>' + esc(tr('s_revue')) + '</span>'
        : '')
    );
  }
  /* hovering (mouse) or focusing a lane card previews its columns in the scene; the click still filters */
  function onLanePeek(ev) {
    if (!S || !S.sky) return;
    if (
      ev.pointerType &&
      ev.pointerType !== 'mouse' &&
      ev.pointerType !== 'pen'
    )
      return;
    var lane = ev.target.closest ? ev.target.closest('.s-lane') : null;
    var to =
      ev.type === 'pointerover' || ev.type === 'focusin'
        ? (lane && lane.getAttribute('data-lane')) || null
        : null;
    if (ev.type === 'pointerout' || ev.type === 'focusout') {
      var next =
        ev.relatedTarget && ev.relatedTarget.closest
          ? ev.relatedTarget.closest('.s-lane')
          : null;
      to = next ? next.getAttribute('data-lane') : null;
    }
    if (to === S.skyPeek) return;
    S.skyPeek = to;
    renderSky();
  }
  function skyFail() {
    if (!S || !S.sky) return;
    try {
      S.sky.destroy();
    } catch {
      /* ignore */
    }
    S.sky = null;
    renderSky();
  }
  function renderLanes(k) {
    var seg = S.seg;
    ['directe', 'accompagnee'].forEach(function (id) {
      var btn = q('.s-lane--' + id);
      var on = seg === id;
      if (btn.getAttribute('aria-pressed') !== String(on))
        btn.setAttribute('aria-pressed', String(on));
    });
    var d = k.directes,
      a = k.accompagnees;
    countTo(q('[data-s="directe-n"]'), d.count);
    countTo(q('[data-s="accompagnee-n"]'), a.count);
    setText(q('[data-s="directe-unit"]'), tr('orderUnit', { n: d.count }));
    setText(q('[data-s="accompagnee-unit"]'), tr('orderUnit', { n: a.count }));
    setText(q('[data-s="directe-eur"]'), fmtEurHT(d.amountEur));
    setText(q('[data-s="accompagnee-eur"]'), fmtEurHT(a.amountEur));

    setHtml(
      'dfoot',
      q('[data-s="directe-foot"]'),
      '<span class="s-lane__state">' +
        ico('check') +
        '<span class="s-lane__txt">' +
        esc(tr('noAction')) +
        '</span></span>' +
        '<span class="s-lane__meta s-num">' +
        esc(tr('shareOfOrders', { pct: fmtPct(k.directRatePct) })) +
        '</span>',
    );

    var team = [],
      ids = {};
    S.rows.forEach(function (r) {
      if (r.type === 'accompagnee' && r.assignee && !ids[r.assignee.id]) {
        ids[r.assignee.id] = 1;
        team.push(r.assignee);
      }
    });
    var avs =
      '<span class="s-avs" role="img" aria-label="' +
      esc(
        tr('repsAria', {
          names: team
            .map(function (x) {
              return x.name;
            })
            .join(', '),
        }),
      ) +
      '">' +
      team
        .slice(0, 4)
        .map(function (x) {
          return avatar(x, 's-av--sm');
        })
        .join('') +
      '</span>';
    setHtml(
      'afoot',
      q('[data-s="accompagnee-foot"]'),
      (a.pending
        ? '<span class="s-lane__state is-pending"><i aria-hidden="true"></i><span class="s-lane__txt">' +
          trh('pendingLane', {
            count: H(
              '<strong class="s-num">' +
                esc(pn('ordersN', a.pending)) +
                '</strong>',
            ),
          }) +
          '</span></span>'
        : '<span class="s-lane__state">' +
          ico('check') +
          '<span class="s-lane__txt">' +
          esc(tr('nothingPending')) +
          '</span></span>') + avs,
    );
  }

  function renderRule() {
    var th = threshold();
    var strong = H('<strong class="s-num">' + esc(fmtEurHT(th)) + '</strong>');
    setHtml('rule', q('[data-s="rule"]'), trh('ruleSentence', { th: strong }));
    var input = q('[data-s="thr"]');
    if (input && document.activeElement !== input && Number(input.value) !== th)
      input.value = String(th);
    if (input) input.setAttribute('aria-valuetext', fmtEurHT(th));
    setText(q('[data-s="thr-val"]'), fmtEurHT(th));
    setText(q('[data-s="thr-min"]'), fmtEur(THRESHOLD_MIN));
    setText(q('[data-s="thr-max"]'), fmtEur(THRESHOLD_MAX));
    setText(q('[data-s="thr-d"]'), tr('ruleBelow', { th: fmtEurHT(th) }));
    setText(q('[data-s="thr-a"]'), tr('ruleAbove', { th: fmtEurHT(th) }));
  }

  function renderToolbar(visible) {
    // segmented control: counts for each segment under the other filters
    SEGS.forEach(function (s) {
      var n = 0;
      S.rows.forEach(function (r) {
        if (matches(r, true) && (s.id === 'all' || r.type === s.id)) n++;
      });
      setText(q('[data-s="segn-' + s.id + '"]'), fmtInt(n));
      var b = q('[data-seg="' + s.id + '"]');
      var on = S.seg === s.id;
      if (b.getAttribute('aria-checked') !== String(on)) {
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
    });
    placeThumb();
    // popover chips
    var chips = S.el.querySelectorAll('.s-fchip');
    for (var i = 0; i < chips.length; i++) {
      var g = chips[i].getAttribute('data-group'),
        v = chips[i].getAttribute('data-value');
      var on2 = g === 'period' ? S.f.period === v : S.f[g].indexOf(v) >= 0;
      if (chips[i].getAttribute('aria-pressed') !== String(on2))
        chips[i].setAttribute('aria-pressed', String(on2));
    }
    var fc = filterCount(),
      badge = q('[data-s="fbadge"]');
    badge.hidden = !fc;
    setText(badge, fmtInt(fc));
    q('[data-act="pop"][data-pop="filters"]').classList.toggle(
      'is-active',
      fc > 0,
    );
    // tokens
    var tokens = [];
    function lbl(list, id) {
      for (var j = 0; j < list.length; j++)
        if (list[j].id === id) return optLabel(list[j]);
      return id;
    }
    S.f.status.forEach(function (v) {
      tokens.push({ g: 'status', v: v, label: lbl(STATUS_OPTS, v) });
    });
    S.f.rep.forEach(function (v) {
      tokens.push({ g: 'rep', v: v, label: lbl(repOpts(), v) });
    });
    S.f.tier.forEach(function (v) {
      var tl = tierLabel(v);
      tokens.push({
        g: 'tier',
        v: v,
        label: tr('tierToken', { tier: tl, tierLower: lowerFirst(tl) }),
      });
    });
    if (S.f.period)
      tokens.push({
        g: 'period',
        v: S.f.period,
        label: lbl(PERIOD_OPTS, S.f.period),
      });
    var tk = q('[data-s="tokens"]');
    tk.hidden = !tokens.length;
    setHtml(
      'tokens',
      tk,
      tokens
        .map(function (x) {
          return (
            '<span class="s-token">' +
            esc(x.label) +
            '<button type="button" class="s-token__x" data-act="token" data-group="' +
            x.g +
            '" data-value="' +
            esc(x.v) +
            '" data-fk="tok:' +
            x.g +
            ':' +
            esc(x.v) +
            '" aria-label="' +
            esc(tr('removeFilter', { label: x.label })) +
            '">' +
            ico('close') +
            '</button></span>'
          );
        })
        .join(''),
    );
    // count + reset
    var total = S.rows.length;
    setText(
      q('[data-s="count"]'),
      visible === total
        ? pn('casesN', total)
        : pn('casesOf', total, { v: fmtInt(visible) }),
    );
    q('[data-s="reset"]').classList.toggle('is-off', !anyActive());
    q('[data-s="reset"]').tabIndex = anyActive() ? 0 : -1;
    q('[data-s="reset"]').setAttribute('aria-hidden', String(!anyActive()));
  }
  function placeThumb() {
    var b = q('.s-seg__btn[aria-checked="true"]'),
      th = q('[data-s="thumb"]');
    if (!b || !th) return;
    th.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    th.style.width = b.offsetWidth + 'px';
  }

  /* ================================================================== render: list (keyed rows) */

  function rowHtml(r) {
    var p = r.product,
      pname = productName(p);
    var xp = r.assignee && (r.kind === 'expert' || isExpertRep(r.assignee));
    var who = r.assignee
      ? avatar(r.assignee, 's-av--md' + (xp ? ' s-av--expert' : '')) +
        '<span class="ui-sr">' +
        esc(tr(xp ? 'expertLine' : 'repLine', { name: r.assignee.name })) +
        '</span>'
      : '<span class="ui-sr">' + esc(tr('noRep')) + '</span>';
    var when = r.receivedAt ? r.receivedAt.getTime() : '';
    return (
      '' +
      '<span class="s-c s-c--client"><span class="s-strong s-ell" translate="no" title="' +
      esc(r.client.name) +
      '">' +
      esc(r.client.name) +
      '</span>' +
      '<span class="s-sub s-ell"><span translate="no">' +
      esc(r.client.city) +
      '</span><span class="s-c--when-inline"> · <span data-time="' +
      when +
      '">' +
      esc(relTime(r.receivedAt)) +
      '</span></span></span></span>' +
      '<span class="s-c s-c--product">' +
      swatch(p) +
      '<span class="s-c__txt"><span class="s-ell" title="' +
      esc(pname) +
      '">' +
      esc(pname) +
      '</span>' +
      '<span class="s-sub s-ell s-num">' +
      esc(
        r.qtyKg != null
          ? fmtKg(r.qtyKg)
          : r.kind === 'expert'
            ? kindLabel('expert')
            : '',
      ) +
      '</span></span></span>' +
      '<span class="s-c s-c--amount s-num">' +
      (r.amountEur != null
        ? '<span class="s-strong">' + esc(fmtEur(r.amountEur)) + '</span>'
        : '<span class="s-muted">—</span>') +
      '</span>' +
      '<span class="s-c s-c--type">' +
      typePill(r.type) +
      '</span>' +
      '<span class="s-c s-c--status">' +
      statusHtml(r) +
      '</span>' +
      '<span class="s-c s-c--rep">' +
      who +
      '</span>' +
      '<span class="s-c s-c--when s-sub" data-time="' +
      when +
      '">' +
      esc(relTime(r.receivedAt)) +
      '</span>'
    );
  }

  function renderList(visible) {
    var list = q('[data-s="list"]');
    var keep = {};
    var cursor = list.firstElementChild;
    var animate = [];
    visible.forEach(function (r) {
      keep[r.id] = 1;
      var li = S.rowEls[r.id];
      var html = rowHtml(r);
      if (!li) {
        li = document.createElement('li');
        li.className = 's-li';
        li.innerHTML =
          '<button type="button" class="s-row" data-act="row" data-id="' +
          esc(r.id) +
          '" aria-haspopup="dialog"></button>';
        S.rowEls[r.id] = li;
        if (S.fresh[r.id]) animate.push(li);
      }
      var btn = li.firstElementChild;
      if (btn.__html !== html) {
        btn.innerHTML = html;
        btn.__html = html;
      }
      btn.classList.toggle('is-pending', r.needsAction);
      btn.classList.toggle('is-open', S.openId === r.id);
      if (li !== cursor) list.insertBefore(li, cursor);
      else cursor = cursor.nextElementSibling;
    });
    Object.keys(S.rowEls).forEach(function (id) {
      if (!keep[id]) {
        var el = S.rowEls[id];
        if (el.parentNode) el.parentNode.removeChild(el);
        delete S.rowEls[id];
      }
    });
    animate.forEach(function (li) {
      li.classList.add('is-new');
      li.addEventListener('animationend', function onEnd(ev) {
        if (ev.animationName.indexOf('s-glow') === 0) {
          li.classList.remove('is-new');
          li.removeEventListener('animationend', onEnd);
        }
      });
    });
    var empty = q('[data-s="empty"]');
    empty.hidden = visible.length > 0;
    q('.s-thead').classList.toggle('is-off', !visible.length);
  }

  /* ================================================================== render: drawer */

  function caseNumber(r, d, o) {
    var n =
      o && o.number != null
        ? o.number
        : r.number != null
          ? r.number
          : d && d.number;
    return n != null ? tr('number', { n: n }) : '';
  }
  function isExpertRep(rep) {
    if (!rep) return false;
    var full = repById(rep.id) || rep;
    return full.kind === 'expert' || /expert/i.test(String(full.role || ''));
  }
  function callLabel(at) {
    var d = toDate(at);
    if (!d) return '';
    var n = now(),
      tomorrow = new Date(
        n.getFullYear(),
        n.getMonth(),
        n.getDate() + 1,
      ).getTime();
    return dayStart(d) === tomorrow
      ? tr('tomorrowAt', { time: fmtTime(d) })
      : tr('weekdayAt', { day: fmtWeekday(d), time: fmtTime(d) });
  }
  function quote(s) {
    var viaApi = viaI18n('quote', [s]);
    if (viaApi) return viaApi;
    var l = lang();
    if (l === 'fr') return '«' + NNB + s + NNB + '»';
    if (l === 'de') return '„' + s + '“';
    if (l === 'en') return '“' + s + '”';
    return '«' + s + '»';
  }

  function decisionHtml(r, o) {
    var dec = r.decision || (o && o.decision) || null;
    if (r.needsAction) {
      var form = S.form && S.form.id === r.id;
      var call = local[r.id] && local[r.id].call;
      var opts = reps()
        .map(function (x) {
          var n = normRep(x);
          return (
            '<option value="' +
            esc(n.id) +
            '"' +
            (r.assignee && r.assignee.id === n.id ? ' selected' : '') +
            '>' +
            esc(n.name) +
            (n.name === ME_NAME ? ' ' + esc(tr('me')) : '') +
            '</option>'
          );
        })
        .join('');
      var callTxt = call
        ? r.contact.name
          ? tr('callWith', { when: callLabel(call.at), name: r.contact.name })
          : tr('callNoName', { when: callLabel(call.at) })
        : '';
      return (
        '<section class="s-dec" aria-labelledby="s-dec-t">' +
        '<div class="s-dec__head"><h3 class="s-dec__t" id="s-dec-t"><i class="s-dotk s-dotk--accompagnee" aria-hidden="true"></i>' +
        esc(tr('s_revue')) +
        '</h3>' +
        '<span class="s-dec__promise">' +
        esc(tr('promise')) +
        '</span></div>' +
        '<div class="s-dec__btns">' +
        '<button type="button" class="s-btn s-btn--primary s-btn--lg" data-act="validate" data-fk="validate">' +
        ico('check') +
        '<span>' +
        esc(tr('validate')) +
        '</span></button>' +
        '<button type="button" class="s-btn s-btn--lg" data-act="cond-open" data-fk="cond" aria-expanded="' +
        form +
        '" aria-controls="s-cond">' +
        esc(tr('offerTerms')) +
        '</button>' +
        '</div>' +
        (form ? condFormHtml(r) : '') +
        '<div class="s-dec__more">' +
        (call
          ? '<span class="s-dec__call">' +
            ico('phone') +
            '<span>' +
            esc(callTxt) +
            '</span>' +
            '<button type="button" class="s-link" data-act="call-cancel" data-fk="call-cancel">' +
            esc(tr('callCancel')) +
            '</button></span>'
          : '<button type="button" class="s-link s-link--ico" data-act="call" data-fk="call">' +
            ico('phone') +
            esc(tr('scheduleCall')) +
            '</button>') +
        '<label class="s-assign"><span>' +
        esc(tr('assignedTo')) +
        '</span>' +
        avatar(r.assignee, 's-av--xs') +
        '<select data-s="assign" data-fk="assign" aria-label="' +
        esc(tr('reassign')) +
        '">' +
        opts +
        '</select>' +
        ico('chevron', 's-assign__chev') +
        '</label>' +
        '</div>' +
        '</section>'
      );
    }
    var title, sub;
    if (dec) {
      var cond = dec.type === 'conditions';
      title = cond ? tr('doneTerms') : tr('doneValidated');
      var by = (local[r.id] && local[r.id].by) || r.assignee;
      var lc = local[r.id] && local[r.id].cond;
      var note = cond
        ? lc
          ? tr('discountNote', { pct: fmtPct(lc.pct) }) +
            (lc.note ? ' · ' + quote(lc.note) : '')
          : dec.note
            ? ty(stripDot(dec.note))
            : ''
        : '';
      sub = [note, relTime(dec.at), by ? tr('by', { name: by.name }) : '']
        .filter(Boolean)
        .join(' · ');
    } else {
      title = tr('handledBy', {
        name: r.assignee ? r.assignee.name : tr('aRep'),
      });
      sub = tr('statusIs', { status: lcIn(statusLabel(r)) });
    }
    var just = S.justDecided === r.id;
    return (
      '<section class="s-done' +
      (just ? ' is-just' : '') +
      '" aria-labelledby="s-done-t">' +
      '<span class="s-done__ico" aria-hidden="true">' +
      ico('check') +
      '</span>' +
      '<div><h3 class="s-done__t" id="s-done-t" tabindex="-1" data-fk="done">' +
      esc(title) +
      '</h3>' +
      '<p class="s-done__d">' +
      esc(sub) +
      '</p>' +
      (just ? '<p class="s-done__d">' + esc(tr('clientSees')) + '</p>' : '') +
      '</div>' +
      '</section>'
    );
  }

  var PCT_MIN = 1,
    PCT_MAX = 30;
  function condFormHtml(r) {
    var f = S.form;
    return (
      '<form class="s-cond" id="s-cond" data-form="cond" novalidate>' +
      '<div class="s-cond__row">' +
      '<label class="s-field s-field--pct"><span class="s-field__l">' +
      esc(tr('fDiscount')) +
      '</span>' +
      '<span class="s-field__box"><input name="pct" inputmode="decimal" autocomplete="off" size="4" value="' +
      esc(f.pct) +
      '" data-fk="pct" aria-describedby="s-cond-calc s-cond-err"' +
      (f.err ? ' aria-invalid="true"' : '') +
      '><span aria-hidden="true">%</span></span></label>' +
      '<p class="s-cond__calc s-num" id="s-cond-calc" data-s="calc">' +
      esc(calcLine(r, f.pct)) +
      '</p>' +
      '</div>' +
      '<label class="s-field"><span class="s-field__l">' +
      esc(tr('fMessage')) +
      ' <span class="s-muted">' +
      esc(tr('optional')) +
      '</span></span>' +
      '<span class="s-field__box"><input name="note" autocomplete="off" value="' +
      esc(f.note) +
      '" data-fk="note" placeholder="' +
      esc(tr('fMessagePh')) +
      '"></span></label>' +
      '<p class="s-cond__err" id="s-cond-err" data-s="cond-err" role="alert">' +
      esc(f.err || '') +
      '</p>' +
      '<div class="s-cond__act"><button type="button" class="s-btn s-btn--quiet s-btn--sm" data-act="cond-cancel" data-fk="cond-cancel">' +
      esc(tr('cancel')) +
      '</button>' +
      '<button type="submit" class="s-btn s-btn--primary s-btn--sm" data-fk="cond-send">' +
      esc(tr('sendOffer')) +
      '</button></div>' +
      '</form>'
    );
  }
  /* Strict: optional sign, digits, one decimal separator, optional %. « −10 », « 0,5 », « abc » are rejected by the range check. */
  function parsePct(v) {
    var s = String(v == null ? '' : v)
      .trim()
      .replace(/[−‒–—]/g, '-')
      .replace(/\s*%$/, '')
      .replace(',', '.');
    if (!/^[-+]?\d+(?:\.\d+)?$/.test(s)) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function pctValid(p) {
    return p != null && p >= PCT_MIN && p <= PCT_MAX;
  }
  function pctRangeVars() {
    return { min: fmtInt(PCT_MIN), max: fmtPct(PCT_MAX) };
  }
  function calcLine(r, pctTxt) {
    var p = parsePct(pctTxt);
    if (r.amountEur == null) return '';
    if (!pctValid(p)) return tr('pctRange', pctRangeVars());
    return tr('insteadOf', {
      new: fmtEurHT(r.amountEur * (1 - p / 100)),
      old: fmtEurHT(r.amountEur),
    });
  }

  /* The rule that actually fired (engine `primaryRule`, else `rule`), worded per language with the order's own numbers. */
  function whyHtml(r, d, o) {
    var routing = (o && o.routing) || (d && d.routing) || {};
    /* fine rule id (engine V4: reasonsDetail[0].id; primaryRule is the coarse kind amount|pack|moq|reference|quantity) */
    var KIND = {
      amount: 'montant-seuil',
      moq: 'sous-minimum',
      reference: 'reference-inconnue',
      quantity: 'quantite-invalide',
    };
    var det = arr(routing.reasonsDetail)[0];
    var rule = first(
      det && det.id,
      routing.rule,
      arr(routing.rules)[0],
      KIND[routing.primaryRule],
    );
    if (!rule && routing.primaryRule === 'pack')
      rule = 'conditionnement-hors-fiche';
    var E = engine();
    var refId =
      (o && (o.refId || (o.ref && o.ref.id))) ||
      (r.product && r.product.refId) ||
      null;
    var ref =
      refId && E && typeof E.getRef === 'function'
        ? safe(function () {
            return E.getRef(refId);
          }, null)
        : null;
    var amount = num(first(routing.amountEur, r.amountEur)),
      th = threshold();
    var qty = num(first(o && o.qtyKg, r.qtyKg)),
      pack = num(o && o.packKg);
    var line = null;
    // V6.5 — the amount rule is read under the current threshold (the slider), like the lanes
    if (
      (!rule || rule === 'standard' || rule === 'montant-seuil') &&
      amount != null
    ) {
      if (r.type === 'accompagnee' && amount >= th) rule = 'montant-seuil';
      else if (r.type === 'directe')
        line = tr('whyDirect', { amount: fmtEurHT(amount), th: fmtEurHT(th) });
    }
    if (line) {
      /* already read under the current threshold */
    } else if (rule === 'montant-seuil' && amount != null && th != null)
      line = tr('whyAmount', { amount: fmtEurHT(amount), th: fmtEurHT(th) });
    else if (rule === 'quantite-non-multiple' && qty != null && pack != null)
      line = tr('whyMultiple', { qty: fmtKg(qty), pack: fmtKg(pack) });
    else if (
      rule === 'conditionnement-hors-fiche' &&
      pack != null &&
      ref &&
      arr(ref.packsKg).length
    )
      line = tr('whyPack', {
        pack: fmtKg(pack),
        ref: ref.id,
        packs: listOr(arr(ref.packsKg).map(fmtKg)),
      });
    else if (rule === 'sous-minimum' && ref && num(ref.moqKg) != null)
      line = tr('whyMoq', { moq: fmtKg(ref.moqKg) });
    else if (rule === 'reference-inconnue') line = tr('whyRef');
    else if (rule === 'quantite-invalide') line = tr('whyQty');
    if (!line) {
      var reason = first(
        det && det.text,
        routing.primaryReason,
        arr(routing.reasons)[0],
      );
      line = reason ? ty(reason) : tr('whyDefault');
    }
    return (
      '<p class="s-why" data-rule="' +
      esc(rule || '') +
      '"><span class="s-why__k">' +
      esc(tr('whyK')) +
      '</span><span class="s-why__v">' +
      esc(line) +
      '</span></p>'
    );
  }
  function listOr(items) {
    var viaApi = viaI18n('list', [items, 'or']);
    if (viaApi) return viaApi;
    try {
      return new Intl.ListFormat(loc(), {
        style: 'long',
        type: 'disjunction',
      }).format(items);
    } catch {
      return items.join(', ');
    }
  }

  function autoHtml(r, o) {
    var at = (o && o.createdAt) || r.receivedAt;
    var parts = [tr('autoNoAction'), statusLabel(r)];
    if (o && o.deliveryDate && !DONE[r.status])
      parts.push(tr('deliveryOn', { date: fmtDay(toDate(o.deliveryDate)) }));
    return (
      '<section class="s-auto" ' +
      'aria-label="' +
      esc(kindLabel('directe')) +
      '">' +
      '<span class="s-auto__ico" aria-hidden="true">' +
      ico('bolt') +
      '</span>' +
      '<div><p class="s-auto__t">' +
      esc(tr('autoT', { date: fmtDayTime(at) })) +
      '</p>' +
      '<p class="s-auto__d">' +
      esc(parts.join(' · ')) +
      '</p></div>' +
      '</section>'
    );
  }

  function expertHtml(r) {
    var a = r.assignee;
    return (
      '<section class="s-auto s-auto--expert" aria-label="' +
      esc(kindLabel('expert')) +
      '">' +
      (a
        ? avatar(a, 's-av--md s-av--expert')
        : '<span class="s-auto__ico" aria-hidden="true">' +
          ico('flask') +
          '</span>') +
      '<div><p class="s-auto__t">' +
      esc(
        a ? tr('expertAssigned', { name: a.name }) : tr('expertAssignedAny'),
      ) +
      '</p>' +
      '<p class="s-auto__d">' +
      esc(
        (a && a.role ? repRole(a) : tr('expertRole')) + ' · ' + statusLabel(r),
      ) +
      '</p></div>' +
      '</section>'
    );
  }

  /* Language of the client's words: engine field when exposed, else a light stop-word guess (5 languages). */
  var STOP = {
    fr: /\b(le|la|les|des|une|est|pour|avec|mais|pas|nous|notre|nos|du|au|aux|que|qui|dans|cette|très|plus|moins|il|faut|comme|même)\b/g,
    en: /\b(the|and|for|with|but|not|we|our|is|are|of|to|my|this|that|more|less|very|like|same|need|an)\b/g,
    de: /\b(der|die|das|und|für|mit|aber|nicht|wir|unser|unsere|ist|ein|eine|zu|mein|meine|mehr|weniger|sehr|wie|für|brauchen)\b/g,
    es: /\b(el|los|las|y|para|con|pero|no|nosotros|nuestro|nuestra|es|una|un|de|mi|más|menos|muy|como|necesitamos|del)\b/g,
    it: /\b(il|lo|gli|e|per|con|ma|non|noi|nostro|nostra|è|una|un|di|mio|più|meno|molto|come|abbiamo|serve|della)\b/g,
  };
  function verbatimLang(d, r) {
    var v = first(
      d && d.verbatimLang,
      d && d.brief && d.brief.verbatimLang,
      r && r.verbatimLang,
      d && d.lang,
    );
    if (v) return String(v).slice(0, 2).toLowerCase();
    var text = ' ' + fold(d && d.verbatim) + ' ';
    if (text.length < 12) return null;
    var best = null,
      bestN = 0,
      second = 0;
    Object.keys(STOP).forEach(function (l) {
      var m = text.match(STOP[l]);
      var n = m ? m.length : 0;
      if (n > bestN) {
        second = bestN;
        bestN = n;
        best = l;
      } else if (n > second) second = n;
    });
    return bestN >= 2 && bestN > second ? best : null;
  }

  function wantsHtml(r, d) {
    if (!d) return '';
    var crit = arr(d.brief && d.brief.criteria).filter(function (c) {
      return c && c.valueLabel;
    });
    var ref = d.chosenRef || null;
    var p =
      r.product ||
      (ref
        ? {
            name: ref.name,
            refId: ref.id,
            color: hex(ref.color),
            icon: ref.icon,
          }
        : null);
    var vl = d.verbatim ? verbatimLang(d, r) : null;
    var hint =
      vl && vl !== lang()
        ? '<p class="s-quote__lang">' +
          ico('globe') +
          esc(tr('origLang', { lang: langName(vl) })) +
          '</p>'
        : '';
    var refDesc = p
      ? p.refId
        ? r.kind === 'expert'
          ? tr('closest')
          : tr('chosenRef')
        : tr('requestedNote')
      : '';
    return (
      '<section class="s-sec" aria-labelledby="s-want-t"><h3 class="s-sec__t" id="s-want-t">' +
      esc(tr('wantsT')) +
      '</h3>' +
      (d.verbatim
        ? '<blockquote class="s-quote"' +
          (vl ? ' lang="' + esc(vl) + '"' : '') +
          ' translate="no"><p>' +
          esc(quote((vl === 'fr' ? typo : String)(stripDot(d.verbatim)))) +
          '</p>' +
          (r.contact.name
            ? '<footer lang="' +
              lang() +
              '"><span translate="no">' +
              esc(r.contact.name) +
              '</span>' +
              (r.contact.role
                ? ', ' + esc(lcIn(roleLabel(r.contact.role)))
                : '') +
              '</footer>'
            : '') +
          '</blockquote>' +
          hint
        : '') +
      // ADR 0005 : synthèse rédigée par le modèle pour l'expert (jamais de chiffre inventé)
      (d.aiSynthesis && d.aiSynthesis.text
        ? '<p class="s-quote__ai">' +
          ico('spark') +
          '<span><strong>' +
          esc(tr('aiSynth', { model: d.aiSynthesis.model })) +
          '</strong> ' +
          esc(d.aiSynthesis.text) +
          '</span></p>'
        : '') +
      (crit.length
        ? '<ul class="s-crit" aria-label="' +
          esc(tr('critAria')) +
          '">' +
          crit
            .map(function (c) {
              var k =
                c.slot && hasKey('crit_' + c.slot)
                  ? tr('crit_' + c.slot)
                  : ty(c.label);
              return (
                '<li><span class="s-crit__k">' +
                esc(k) +
                '</span>' +
                t(c.valueLabel) +
                '</li>'
              );
            })
            .join('') +
          '</ul>'
        : '') +
      (p
        ? '<div class="s-ref">' +
          swatch(p, 's-sw--lg', 20) +
          '<div class="s-ref__txt"><p class="s-ref__n">' +
          esc(productName(p)) +
          '</p>' +
          '<p class="s-ref__d s-num">' +
          (p.refId
            ? '<span translate="no">' + esc(p.refId) + '</span> · '
            : '') +
          esc(refDesc) +
          '</p></div></div>'
        : '') +
      '</section>'
    );
  }

  function potentialHtml(r, d) {
    var pot = d && d.potential;
    if (!pot) return '';
    var score = Math.max(0, Math.min(100, num(pot.score) || 0));
    var C = 2 * Math.PI * 26;
    var contrib = arr(pot.contributions)
      .slice()
      .sort(function (a, b) {
        return (num(b.points) || 0) - (num(a.points) || 0);
      });
    var top = contrib.slice(0, 3),
      rest = contrib.slice(3);
    var open = !!S.potOpen[r.id];
    var eur = d.volume && num(d.volume.eurPerYear);
    var line = eur
      ? tr('perYear', { amount: fmtEur(eur) })
      : d.volume && d.volume.known === false
        ? tr('volUnknown')
        : '';
    function item(c) {
      var pts = num(c.points) || 0,
        max = num(c.max) || 1;
      var label =
        c.key && hasKey('c_' + c.key) ? tr('c_' + c.key) : ty(c.label);
      return (
        '<li><span class="s-contrib__l" title="' +
        esc(ty(c.detail || '')) +
        '">' +
        esc(label) +
        '</span>' +
        '<span class="s-contrib__bar" aria-hidden="true"><i style="width:' +
        Math.round((100 * pts) / max) +
        '%"></i></span>' +
        '<span class="s-contrib__v s-num">' +
        esc(fmtInt(pts)) +
        '<span>' +
        NNB +
        '/' +
        NNB +
        esc(fmtInt(max)) +
        '</span></span></li>'
      );
    }
    return (
      '<section class="s-sec" aria-labelledby="s-pot-t">' +
      '<div class="s-sec__h"><h3 class="s-sec__t" id="s-pot-t">' +
      esc(tr('potT')) +
      '</h3>' +
      (rest.length
        ? '<button type="button" class="s-link" data-act="pot-more" data-fk="pot-more" aria-expanded="' +
          open +
          '" aria-controls="s-pot-rest">' +
          esc(open ? tr('hide') : tr('details')) +
          '</button>'
        : '') +
      '</div>' +
      '<div class="s-pot">' +
      '<div class="s-ring" role="img" aria-label="' +
      esc(tr('scoreAria', { score: fmtInt(score) })) +
      '">' +
      '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" class="s-ring__bg"/><circle cx="32" cy="32" r="26" class="s-ring__fg" stroke-dasharray="' +
      ((C * score) / 100).toFixed(1) +
      ' ' +
      C.toFixed(1) +
      '"/></svg>' +
      '<span class="s-num" aria-hidden="true">' +
      esc(fmtInt(score)) +
      '</span></div>' +
      '<div><p class="s-pot__tier">' +
      esc(
        tierLabel(
          pot.tier || r.tier,
          first(pot.tierLabel, r.storeTierLabel, ''),
        ),
      ) +
      '</p>' +
      (line ? '<p class="s-pot__d s-num">' + esc(line) + '</p>' : '') +
      '</div>' +
      '</div>' +
      '<ul class="s-contrib">' +
      top.map(item).join('') +
      '</ul>' +
      (rest.length
        ? '<ul class="s-contrib" id="s-pot-rest"' +
          (open ? '' : ' hidden') +
          '>' +
          rest.map(item).join('') +
          '</ul>'
        : '') +
      '</section>'
    );
  }

  var GREET =
    /^(bonjour|madame|monsieur|merci|cordialement|bien à vous|hello|hi|dear|thanks|thank you|best|kind regards|regards|hallo|guten tag|sehr geehrte|vielen dank|mit freundlichen|beste grüße|hola|estimad|buenos días|gracias|saludos|un saludo|atentamente|buongiorno|gentile|salve|grazie|cordiali saluti|distinti saluti)/i;
  function proofHtml(r, d) {
    var eb = d && d.emailBefore;
    if (!eb) return '';
    var mode = S.proof;
    var trips = num(eb.estimatedRoundTrips) || 0;
    var seg =
      '<div class="s-mseg" role="radiogroup" aria-label="' +
      esc(tr('proofAria')) +
      '">' +
      '<button type="button" role="radio" data-act="proof" data-mode="avant" data-fk="proof-avant" aria-checked="' +
      (mode === 'avant') +
      '" tabindex="' +
      (mode === 'avant' ? 0 : -1) +
      '">' +
      esc(tr('before')) +
      '</button>' +
      '<button type="button" role="radio" data-act="proof" data-mode="avec" data-fk="proof-avec" aria-checked="' +
      (mode === 'avec') +
      '" tabindex="' +
      (mode === 'avec' ? 0 : -1) +
      '">' +
      esc(tr('withNota')) +
      '</button></div>';
    var body;
    if (mode === 'avant') {
      var from = eb.from || {};
      body =
        '<div class="s-mail">' +
        '<p class="s-mail__meta">' +
        ico('mail') +
        '<span class="s-mail__subj"><span translate="no">' +
        esc(first(from.name, r.contact.name, '')) +
        '</span> · ' +
        t(eb.subject || tr('infoRequest')) +
        '</span></p>' +
        '<p class="s-mail__body" translate="no">' +
        t(
          String(eb.body || '')
            .split(/\n+/)
            .filter(function (l) {
              l = l.trim();
              return (
                l &&
                !GREET.test(l) &&
                l !== (from.name || '') &&
                l !== (from.company || '')
              );
            })
            .slice(0, 2)
            .join(' '),
        ) +
        '</p>' +
        '</div>' +
        (trips
          ? '<p class="s-proof__k">' +
            trh('beforeClear', {
              trips: H(
                '<strong class="s-num">' +
                  esc(pn('roundTrips', trips)) +
                  '</strong>',
              ),
            }) +
            ' <span class="s-muted">' +
            esc(tr('estimate')) +
            '</span></p>'
          : '<p class="s-proof__k">' +
            trh('freeMail', {
              strong: H('<strong>' + esc(tr('freeMailK')) + '</strong>'),
            }) +
            '</p>') +
        (arr(eb.missing).length
          ? '<ul class="s-proof__miss">' +
            arr(eb.missing)
              .slice(0, 4)
              .map(function (m) {
                return '<li>' + t(m) + '</li>';
              })
              .join('') +
            '</ul>'
          : '');
    } else {
      body =
        '<p class="s-proof__k">' +
        trh('zeroTripsTail', {
          strong: H(
            '<strong class="s-num">' + esc(tr('zeroTrips')) + '</strong>',
          ),
        }) +
        '</p>' +
        '<ul class="s-proof__ok">' +
        '<li>' +
        ico('check') +
        esc(tr('ok1')) +
        '</li>' +
        '<li>' +
        ico('check') +
        esc(tr('ok2')) +
        '</li>' +
        '<li>' +
        ico('check') +
        esc(tr('ok3')) +
        '</li>' +
        '</ul>';
    }
    return (
      '<section class="s-sec s-proof" aria-labelledby="s-proof-t"><div class="s-sec__h"><h3 class="s-sec__t" id="s-proof-t">' +
      esc(tr('proofT')) +
      '</h3>' +
      seg +
      '</div>' +
      '<div class="s-proof__body" data-mode="' +
      mode +
      '">' +
      body +
      '</div></section>'
    );
  }

  function drawerHtml(r) {
    var d = dossierOf(r),
      o = orderOf(r);
    var p = r.product;
    var head =
      '<header class="s-dh">' +
      '<div class="s-dh__top"><span class="s-dh__eyebrow">' +
      typePill(r.type) +
      '<span class="s-num">' +
      esc(caseNumber(r, d, o)) +
      '</span></span>' +
      '<button type="button" class="s-x" data-act="close" data-fk="close" aria-label="' +
      esc(tr('closeCase')) +
      '">' +
      ico('close') +
      '</button></div>' +
      '<h2 class="s-dh__t" id="s-dr-title" translate="no">' +
      esc(r.client.name) +
      '</h2>' +
      '<p class="s-dh__d"><span translate="no">' +
      esc(r.client.city) +
      '</span>' +
      (r.contact.name
        ? (r.client.city ? ' · ' : '') +
          '<span translate="no">' +
          esc(r.contact.name) +
          '</span>' +
          (r.contact.role ? ', ' + esc(lcIn(roleLabel(r.contact.role))) : '')
        : '') +
      '</p>' +
      '<div class="s-dh__sum">' +
      swatch(p) +
      '<span class="s-dh__prod"><span class="s-dh__pname">' +
      esc(productName(p)) +
      '</span><span class="s-sub s-num">' +
      esc(
        [
          r.qtyKg != null ? fmtKg(r.qtyKg) : '',
          p && p.refId ? p.refId : '',
          relTime(r.receivedAt),
        ]
          .filter(Boolean)
          .join(' · '),
      ) +
      '</span></span>' +
      (r.amountEur != null
        ? '<span class="s-dh__amt s-num">' +
          esc(fmtEur(r.amountEur)) +
          '<span>' +
          NB +
          esc(tr('exclTax')) +
          '</span></span>'
        : '') +
      '</div>' +
      '</header>';
    var lead =
      r.type === 'accompagnee'
        ? decisionHtml(r, o) + whyHtml(r, d, o)
        : r.type === 'directe'
          ? autoHtml(r, o)
          : expertHtml(r);
    return (
      head +
      '<div class="s-dbody" data-s="dbody">' +
      '<div class="s-lead">' +
      lead +
      '</div>' +
      wantsHtml(r, d) +
      potentialHtml(r, d) +
      proofHtml(r, d) +
      '</div>'
    );
  }

  function renderDrawer(force) {
    if (!S.openId) return;
    var r = rowById(S.openId);
    if (!r) {
      closeDrawer();
      return;
    }
    var html = drawerHtml(r);
    if (!force && html === S.memo.drawer) return;
    var sheet = S.sheet;
    var a = document.activeElement;
    var fk = a && sheet.contains(a) ? a.getAttribute('data-fk') : null;
    var body = sheet.querySelector('[data-s="dbody"]');
    var top = body ? body.scrollTop : 0;
    sheet.innerHTML = html;
    S.memo.drawer = html;
    body = sheet.querySelector('[data-s="dbody"]');
    if (body) body.scrollTop = top;
    var want = S.focusNext || fk;
    S.focusNext = null;
    if (want) {
      var el = sheet.querySelector('[data-fk="' + want + '"]');
      if (el) {
        el.focus({ preventScroll: false });
        if (want === 'pct' && el.select) el.select();
      } else if (
        a &&
        sheet.contains(a) &&
        !sheet.contains(document.activeElement)
      )
        sheet.focus();
    }
  }

  /* ================================================================== render (all) */

  function render() {
    if (!S) return;
    S.raf = 0;
    S.rows = loadRows();
    // live rows: ids never shown before (after the first render ever)
    S.fresh = {};
    var added = [];
    if (!seen) {
      seen = {};
      S.rows.forEach(function (r) {
        seen[r.id] = 1;
      });
    } else
      S.rows.forEach(function (r) {
        if (!seen[r.id]) {
          seen[r.id] = 1;
          S.fresh[r.id] = 1;
          added.push(r);
        }
      });
    var k = laneKpis(S.rows);
    var visible = sortRows(
      S.rows.filter(function (r) {
        return matches(r);
      }),
    );
    setText(q('[data-s="date"]'), fmtLongDate(now()));
    renderRegion();
    renderLanes(k);
    renderSky();
    renderRule();
    renderToolbar(visible.length);
    renderList(visible);
    renderDrawer(false);
    if (added.length && !S.first) announce(added);
    S.first = false;
  }
  function schedule() {
    if (S && !S.raf) S.raf = requestAnimationFrame(render);
  }
  function announce(rows) {
    var r = rows[0];
    var txt = tr('newCase', {
      details: [
        lcIn(kindLabel(r.type)),
        r.client.name,
        r.amountEur != null ? fmtEurHT(r.amountEur) : '',
        r.assignee ? tr('announceAssigned', { name: r.assignee.name }) : '',
      ]
        .filter(Boolean)
        .join(', '),
    });
    var el = q('[data-s="announce"]');
    el.textContent = '';
    setTimeout(function () {
      if (S) el.textContent = txt;
    }, 60);
  }
  function refreshTimes() {
    if (!S) return;
    var els = S.el.querySelectorAll('[data-time]');
    for (var i = 0; i < els.length; i++) {
      var v = Number(els[i].getAttribute('data-time'));
      if (v) setText(els[i], relTime(new Date(v)));
    }
  }

  /* ================================================================== popovers */

  function openPop(id) {
    if (S.pop === id) return;
    closePop(false);
    S.pop = id;
    var wrap = q('[data-popwrap="' + id + '"]'),
      btn = wrap.querySelector('[data-act="pop"]'),
      pop = wrap.querySelector('.s-pop');
    btn.setAttribute('aria-expanded', 'true');
    pop.hidden = false;
    placePop(pop);
    requestAnimationFrame(function () {
      pop.classList.add('is-open');
    });
    if (id === 'region') {
      S.reg = { q: '', active: regionId() };
      var qi = q('[data-s="reg-q"]');
      qi.value = '';
      renderRegionList(true);
      qi.focus();
      return;
    }
    var f = pop.querySelector(id === 'rule' ? 'input' : '.s-fchip');
    if (f) f.focus();
  }

  /* ================================================================== region / language control */

  function regionLabel(rg) {
    return rg ? rg.countryLabel + ' · ' + rg.langLabel : regionId();
  }
  function renderRegion() {
    var rg = regionOf(regionId()) || regions()[0];
    var lbl = q('[data-s="reg-label"]');
    setHtml(
      'reglabel',
      lbl,
      rg
        ? '<span class="s-regbtn__c">' +
            esc(rg.countryLabel) +
            '</span><span class="s-regbtn__sep" aria-hidden="true"> · </span><span class="s-regbtn__lang">' +
            esc(rg.langLabel) +
            '</span>'
        : '',
    );
    setText(
      q('[data-s="reg-code"]'),
      String(rg ? rg.lang : lang()).toUpperCase(),
    );
    var btn = q('[data-s="reg-btn"]');
    var aria = tr('regionAria', { current: regionLabel(rg) });
    if (btn.getAttribute('aria-label') !== aria)
      btn.setAttribute('aria-label', aria);
    if (btn.getAttribute('title') !== tr('regionTitle'))
      btn.setAttribute('title', tr('regionTitle'));
    if (S.pop === 'region') renderRegionList(false);
  }
  function displayName(type, code) {
    try {
      return new Intl.DisplayNames([loc()], { type: type }).of(code) || '';
    } catch {
      return '';
    }
  }
  /* Regions grouped by language (in list order), filtered by the search (accent/case-insensitive; also matches names in the UI language). */
  function regionGroups() {
    var qv = fold(S.reg ? S.reg.q : '').trim();
    var groups = [],
      byLang = {};
    regions().forEach(function (rg) {
      var cName =
          viaI18n('countryName', [rg.country]) ||
          displayName('region', rg.country),
        lName = displayName('language', rg.lang);
      var hay = fold(
        [rg.countryLabel, rg.langLabel, cName, lName, rg.id, rg.country].join(
          ' ',
        ),
      );
      if (
        qv &&
        qv.split(/\s+/).some(function (w) {
          return hay.indexOf(w) < 0;
        })
      )
        return;
      if (!byLang[rg.lang]) {
        byLang[rg.lang] = {
          lang: rg.lang,
          label: rg.langLabel,
          alt: lName,
          items: [],
        };
        groups.push(byLang[rg.lang]);
      }
      byLang[rg.lang].items.push({ rg: rg, alt: cName });
    });
    return groups;
  }
  function regionOptionIds() {
    var ids = [];
    regionGroups().forEach(function (g) {
      g.items.forEach(function (it) {
        ids.push(it.rg.id);
      });
    });
    return ids;
  }
  function renderRegionList(scrollToActive) {
    var groups = regionGroups(),
      cur = regionId();
    var ids = [];
    groups.forEach(function (g) {
      g.items.forEach(function (it) {
        ids.push(it.rg.id);
      });
    });
    if (ids.indexOf(S.reg.active) < 0) S.reg.active = ids[0] || null;
    var html = groups
      .map(function (g) {
        var alt =
          g.alt && fold(g.alt) !== fold(g.label)
            ? '<span class="s-reggrp__alt">' + esc(g.alt) + '</span>'
            : '';
        return (
          '<div class="s-reggrp" role="group" aria-labelledby="s-rg-' +
          esc(g.lang) +
          '">' +
          '<p class="s-reggrp__t" id="s-rg-' +
          esc(g.lang) +
          '" lang="' +
          esc(g.lang) +
          '">' +
          esc(g.label) +
          alt +
          '</p>' +
          g.items
            .map(function (it) {
              var rg = it.rg,
                on = rg.id === cur,
                act = rg.id === S.reg.active;
              var alt2 =
                it.alt && fold(it.alt) !== fold(rg.countryLabel)
                  ? '<span class="s-regopt__alt">' + esc(it.alt) + '</span>'
                  : '';
              return (
                '<div class="s-regopt' +
                (act ? ' is-active' : '') +
                '" role="option" id="s-ro-' +
                esc(rg.id) +
                '" data-act="region" data-region="' +
                esc(rg.id) +
                '" aria-selected="' +
                on +
                '" lang="' +
                esc(rg.lang) +
                '">' +
                '<span class="s-regopt__c">' +
                esc(rg.countryLabel) +
                alt2 +
                '</span>' +
                (on ? ico('check', 's-regopt__ok') : '') +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        );
      })
      .join('');
    var list = q('[data-s="reg-list"]');
    setHtml('reglist', list, html);
    q('[data-s="reg-empty"]').hidden = ids.length > 0;
    var input = q('[data-s="reg-q"]');
    if (S.reg.active)
      input.setAttribute('aria-activedescendant', 's-ro-' + S.reg.active);
    else input.removeAttribute('aria-activedescendant');
    if (S.reg.active) {
      var el = list.querySelector('[data-region="' + S.reg.active + '"]');
      if (el) {
        if (scrollToActive) {
          // show the active option with its language header
          var grp = el.closest('.s-reggrp');
          var top = grp ? grp.offsetTop : el.offsetTop;
          list.scrollTop =
            el.offsetTop + el.offsetHeight - top <= list.clientHeight
              ? top
              : Math.max(0, el.offsetTop - list.clientHeight / 2);
        } else if (el.offsetTop < list.scrollTop)
          list.scrollTop = el.offsetTop - 28;
        else if (
          el.offsetTop + el.offsetHeight >
          list.scrollTop + list.clientHeight
        )
          list.scrollTop =
            el.offsetTop + el.offsetHeight - list.clientHeight + 4;
      }
    }
  }
  function moveRegion(delta, abs) {
    var ids = regionOptionIds();
    if (!ids.length) return;
    var i = ids.indexOf(S.reg.active);
    i =
      abs === 'first'
        ? 0
        : abs === 'last'
          ? ids.length - 1
          : i < 0
            ? 0
            : (i + delta + ids.length) % ids.length;
    S.reg.active = ids[i];
    renderRegionList(false);
  }
  function chooseRegion(id) {
    if (!id) return;
    closePop(true);
    if (id !== regionId()) setRegion(id);
  }
  /* keep an anchored popover inside the viewport (flip to the other edge of its button when needed) */
  function placePop(pop) {
    pop.classList.remove('is-flip');
    if (getComputedStyle(pop).position === 'fixed') return;
    var r = pop.getBoundingClientRect(),
      vw = document.documentElement.clientWidth;
    if (r.right > vw - 8 || r.left < 8) pop.classList.add('is-flip');
  }
  function closePop(returnFocus) {
    if (!S || !S.pop) return;
    var wrap = q('[data-popwrap="' + S.pop + '"]'),
      btn = wrap.querySelector('[data-act="pop"]'),
      pop = wrap.querySelector('.s-pop');
    S.pop = null;
    btn.setAttribute('aria-expanded', 'false');
    pop.classList.remove('is-open');
    pop.hidden = true;
    if (returnFocus) btn.focus();
  }
  function onDocPointer(ev) {
    if (!S || !S.pop) return;
    var wrap = q('[data-popwrap="' + S.pop + '"]');
    if (wrap && !wrap.contains(ev.target)) closePop(false);
  }

  /* ================================================================== drawer open / close */

  function openDrawer(id, opener) {
    var r = rowById(id);
    if (!r) return;
    closePop(false);
    var wasOpen = !!S.openId;
    S.openId = id;
    S.form = null;
    S.justDecided = null;
    S.proof = 'avec';
    if (!wasOpen) S.lastFocus = opener || document.activeElement;
    var dr = S.drawer;
    dr.hidden = false;
    S.main.inert = true;
    S.bar.inert = true;
    lockScroll(true);
    renderDrawer(true);
    var body = S.sheet.querySelector('[data-s="dbody"]');
    if (body) body.scrollTop = 0;
    requestAnimationFrame(function () {
      if (S && S.openId) dr.classList.add('is-open');
    });
    var focus = S.sheet.querySelector(
      r.needsAction ? '[data-fk="validate"]' : '[data-fk="close"]',
    );
    (focus || S.sheet).focus({ preventScroll: true });
    renderListState();
  }
  function closeDrawer() {
    if (!S || !S.openId) return;
    S.openId = null;
    S.form = null;
    var dr = S.drawer;
    dr.classList.remove('is-open');
    S.main.inert = false;
    S.bar.inert = false;
    lockScroll(false);
    var done = function () {
      if (S && !S.openId) {
        dr.hidden = true;
        S.sheet.innerHTML = '';
        S.memo.drawer = null;
      }
    };
    if (reducedMotion()) done();
    else setTimeout(done, 240);
    var back = S.lastFocus;
    S.lastFocus = null;
    if (back && back.isConnected) back.focus({ preventScroll: true });
    else {
      var r1 = q('.s-row');
      if (r1) r1.focus();
    }
    renderListState();
  }
  function renderListState() {
    var rows = S.el.querySelectorAll('.s-row');
    for (var i = 0; i < rows.length; i++)
      rows[i].classList.toggle(
        'is-open',
        rows[i].getAttribute('data-id') === S.openId,
      );
  }
  function lockScroll(on) {
    var de = document.documentElement;
    if (on) {
      if (S.lock) return;
      var sb = window.innerWidth - de.clientWidth;
      S.lock = { o: de.style.overflow, p: de.style.paddingRight };
      de.style.overflow = 'hidden';
      if (sb > 0) de.style.paddingRight = sb + 'px';
    } else if (S.lock) {
      de.style.overflow = S.lock.o;
      de.style.paddingRight = S.lock.p;
      S.lock = null;
    }
  }
  function focusables(root) {
    return Array.prototype.filter.call(
      root.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
      function (el) {
        return (
          !el.disabled &&
          el.offsetParent !== null &&
          el.getAttribute('tabindex') !== '-1'
        );
      },
    );
  }

  /* ================================================================== actions */

  function decide(type, note) {
    var r = rowById(S.openId);
    if (!r || !r.needsAction || !r.orderId) return;
    var st = store();
    S.justDecided = r.id;
    (local[r.id] = local[r.id] || {}).by = me();
    S.form = null;
    S.focusNext = 'done';
    var res = safe(function () {
      return st.salesDecision(r.orderId, type, note);
    }, null);
    if (!res) {
      S.justDecided = null;
      S.focusNext = null;
      if (local[r.id]) delete local[r.id].by;
    }
    schedule();
  }
  function reassign(repId) {
    var r = rowById(S.openId);
    if (!r) return;
    var st = store();
    var ok = false;
    if (st && typeof st.assign === 'function')
      ok = !!safe(function () {
        return st.assign(r.orderId || r.id, repId);
      }, null);
    if (!ok) {
      S.assignOverride[r.id] = repById(repId) || repId;
    }
    S.focusNext = 'assign';
    var rep = normRep(repById(repId));
    var el = q('[data-s="announce"]');
    if (el && rep) el.textContent = tr('reassigned', { name: rep.name });
    if (ok) schedule();
    else render();
  }
  function nextCallSlot() {
    var d = now();
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 10, 0);
    while (d.getDay() === 0 || d.getDay() === 6)
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 10, 0);
    return d;
  }

  function onClick(ev) {
    if (!S) return;
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el || !S.el.contains(el)) return;
    var act = el.getAttribute('data-act');
    var r = S.openId ? rowById(S.openId) : null;
    switch (act) {
      case 'client':
        window.location.hash = '#client';
        break;
      case 'home':
        window.location.hash = '#accueil';
        break;
      case 'lane': {
        var lane = el.getAttribute('data-lane');
        S.seg = S.seg === lane ? 'all' : lane;
        render();
        break;
      }
      case 'seg':
        S.seg = el.getAttribute('data-seg');
        render();
        break;
      case 'pop': {
        var id = el.getAttribute('data-pop');
        if (S.pop === id) closePop(true);
        else openPop(id);
        break;
      }
      case 'pop-close':
        closePop(true);
        break;
      case 'fchip': {
        var g = el.getAttribute('data-group'),
          v = el.getAttribute('data-value');
        if (g === 'period') S.f.period = S.f.period === v ? null : v;
        else {
          var i = S.f[g].indexOf(v);
          if (i >= 0) S.f[g].splice(i, 1);
          else S.f[g].push(v);
        }
        render();
        break;
      }
      case 'fclear':
        S.f = { status: [], rep: [], tier: [], period: null };
        render();
        break;
      case 'token': {
        var g2 = el.getAttribute('data-group'),
          v2 = el.getAttribute('data-value');
        if (g2 === 'period') S.f.period = null;
        else
          S.f[g2] = S.f[g2].filter(function (x) {
            return x !== v2;
          });
        render();
        var nextTok =
          q('.s-token__x') || q('[data-act="pop"][data-pop="filters"]');
        if (nextTok) nextTok.focus();
        break;
      }
      case 'reset': {
        S.q = '';
        S.seg = 'all';
        S.f = { status: [], rep: [], tier: [], period: null };
        q('[data-s="q"]').value = '';
        render();
        q('[data-s="q"]').focus();
        break;
      }
      case 'region':
        chooseRegion(el.getAttribute('data-region'));
        break;
      case 'row':
        openDrawer(el.getAttribute('data-id'), el);
        break;
      case 'close':
        closeDrawer();
        break;
      case 'validate':
        decide('validate');
        break;
      case 'cond-open':
        if (!r) break;
        S.form =
          S.form && S.form.id === r.id
            ? null
            : { id: r.id, pct: '5', note: '', err: '' };
        S.focusNext = S.form ? 'pct' : 'cond';
        renderDrawer(true);
        break;
      case 'cond-cancel':
        S.form = null;
        S.focusNext = 'cond';
        renderDrawer(true);
        break;
      case 'call':
        if (r) {
          (local[r.id] = local[r.id] || {}).call = { at: nextCallSlot() };
          S.focusNext = 'call-cancel';
          renderDrawer(true);
        }
        break;
      case 'call-cancel':
        if (r) {
          if (local[r.id]) delete local[r.id].call;
          S.focusNext = 'call';
          renderDrawer(true);
        }
        break;
      case 'pot-more':
        if (r) {
          S.potOpen[r.id] = !S.potOpen[r.id];
          S.focusNext = 'pot-more';
          renderDrawer(true);
        }
        break;
      case 'proof':
        S.proof = el.getAttribute('data-mode') === 'avant' ? 'avant' : 'avec';
        S.focusNext = 'proof-' + S.proof;
        renderDrawer(true);
        break;
    }
  }

  function onSubmit(ev) {
    if (!S) return;
    var form = ev.target;
    if (!form || form.getAttribute('data-form') !== 'cond') return;
    ev.preventDefault();
    var pct = parsePct(form.elements.pct.value);
    S.form.pct = form.elements.pct.value;
    S.form.note = form.elements.note.value;
    if (!pctValid(pct)) {
      S.form.err = tr('pctError', pctRangeVars());
      S.focusNext = 'pct';
      renderDrawer(true);
      return;
    }
    var note = String(form.elements.note.value || '').trim();
    var rid = S.openId;
    (local[rid] = local[rid] || {}).cond = { pct: pct, note: note };
    decide(
      'conditions',
      tr('discountNote', { pct: fmtPct(pct) }) + (note ? ' · ' + note : ''),
    );
  }

  function onInput(ev) {
    if (!S) return;
    var el = ev.target;
    var k = el.getAttribute('data-s');
    if (k === 'q') {
      S.q = el.value;
      render();
      return;
    }
    if (k === 'reg-q') {
      S.reg.q = el.value;
      S.reg.active = null;
      renderRegionList(true);
      return;
    }
    if (k === 'thr') {
      var v = num(el.value);
      if (v != null)
        safe(function () {
          return store().setThreshold(v);
        }, null);
      renderRule();
      return;
    }
    if (S.form && (el.name === 'pct' || el.name === 'note')) {
      S.form[el.name] = el.value;
      if (el.name === 'pct') {
        S.form.err = '';
        var r = rowById(S.openId);
        var bad =
          String(el.value).trim() !== '' && !pctValid(parsePct(el.value));
        setText(q('[data-s="calc"]'), r ? calcLine(r, el.value) : '');
        q('[data-s="calc"]').classList.toggle('is-bad', bad);
        if (bad) el.setAttribute('aria-invalid', 'true');
        else el.removeAttribute('aria-invalid');
        setText(q('[data-s="cond-err"]'), '');
      }
      var cur = rowById(S.openId);
      if (cur) S.memo.drawer = drawerHtml(cur); // keep the memo aligned: a store event will not rebuild mid-typing
    }
  }
  function onChange(ev) {
    if (!S) return;
    if (ev.target.getAttribute('data-s') === 'assign')
      reassign(ev.target.value);
  }

  function onKey(ev) {
    if (!S) return;
    var key = ev.key;
    if (key === 'Escape') {
      if (S.pop) {
        closePop(true);
        ev.preventDefault();
        return;
      }
      if (S.openId) {
        if (S.form) {
          S.form = null;
          S.focusNext = 'cond';
          renderDrawer(true);
        } else closeDrawer();
        ev.preventDefault();
        return;
      }
      if (
        ev.target.getAttribute &&
        ev.target.getAttribute('data-s') === 'q' &&
        S.q
      ) {
        S.q = '';
        ev.target.value = '';
        render();
        ev.preventDefault();
      }
      return;
    }
    if (key === 'Tab' && S.openId && S.sheet.contains(ev.target)) {
      var f = focusables(S.sheet);
      if (!f.length) {
        ev.preventDefault();
        return;
      }
      var i = f.indexOf(document.activeElement);
      if (ev.shiftKey && i <= 0) {
        ev.preventDefault();
        f[f.length - 1].focus();
      } else if (!ev.shiftKey && (i === f.length - 1 || i < 0)) {
        ev.preventDefault();
        f[0].focus();
      }
      return;
    }
    if (
      S.pop === 'region' &&
      ev.target.getAttribute &&
      ev.target.getAttribute('data-s') === 'reg-q'
    ) {
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        ev.preventDefault();
        moveRegion(key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (key === 'PageDown' || key === 'PageUp') {
        ev.preventDefault();
        moveRegion(key === 'PageDown' ? 4 : -4);
        return;
      }
      if ((key === 'Home' || key === 'End') && !ev.target.value) {
        ev.preventDefault();
        moveRegion(0, key === 'Home' ? 'first' : 'last');
        return;
      }
      if (key === 'Enter') {
        ev.preventDefault();
        chooseRegion(S.reg.active);
        return;
      }
    }
    if (key === 'Tab' && S.pop) {
      // leaving a popover with Tab closes it (non-modal)
      var wrap = q('[data-popwrap="' + S.pop + '"]');
      setTimeout(function () {
        if (S && S.pop && wrap && !wrap.contains(document.activeElement))
          closePop(false);
      }, 0);
      return;
    }
    var radio = ev.target.closest ? ev.target.closest('[role="radio"]') : null;
    if (
      radio &&
      /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End)$/.test(key)
    ) {
      var group = radio.parentNode,
        items = Array.prototype.slice.call(
          group.querySelectorAll('[role="radio"]'),
        );
      var idx = items.indexOf(radio);
      var n =
        key === 'Home'
          ? 0
          : key === 'End'
            ? items.length - 1
            : (idx +
                (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1) +
                items.length) %
              items.length;
      ev.preventDefault();
      items[n].click();
      var again =
        group.querySelectorAll('[role="radio"]')[n] ||
        S.sheet.querySelector(
          '[data-fk="' + items[n].getAttribute('data-fk') + '"]',
        );
      if (again) again.focus();
      return;
    }
    if (
      (key === 'ArrowDown' || key === 'ArrowUp') &&
      ev.target.classList &&
      ev.target.classList.contains('s-row')
    ) {
      var li = ev.target.parentNode;
      var next =
        key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling;
      if (next && next.firstElementChild) {
        ev.preventDefault();
        next.firstElementChild.focus();
      }
    }
    if (
      key === 'ArrowDown' &&
      ev.target.getAttribute &&
      ev.target.getAttribute('data-s') === 'q'
    ) {
      var r0 = q('.s-row');
      if (r0) {
        ev.preventDefault();
        r0.focus();
      }
    }
  }
  function onResize() {
    if (!S || S.resizeRaf) return;
    S.resizeRaf = requestAnimationFrame(function () {
      if (!S) return;
      S.resizeRaf = 0;
      placeThumb();
      fitBar();
    });
  }

  /* Top bar auto-fit: tags and labels condense step by step until nothing is clipped, whatever the language. */
  /* 1 sim tail · 2 event name · 3 « Connectée : » · 4 country in the selector · 5 rep name · 6 selector = code · 7 short prototype
     label · 8 selector = globe only · 9 tags wrap (last resort) */
  var FIT = [
    'fit-1',
    'fit-2',
    'fit-3',
    'fit-4',
    'fit-5',
    'fit-6',
    'fit-7',
    'fit-8',
    'fit-9',
  ];
  function fitBar() {
    if (!S) return;
    var bar = S.bar,
      tags = q('[data-s="tags"]');
    FIT.forEach(function (c) {
      bar.classList.remove('is-' + c);
    });
    var brand = q('.s-brand'),
      btn = q('.s-barbtn');
    /* clipped tags, a bar wider than the screen, or (two-row layouts) the « Vue client » button pushed off the first row */
    function over() {
      return (
        tags.scrollWidth > tags.clientWidth + 1 ||
        bar.scrollWidth > bar.clientWidth + 1 ||
        btn.offsetTop > brand.offsetTop + brand.offsetHeight
      );
    }
    var applied = [];
    for (var i = 0; i < FIT.length && over(); i++) {
      bar.classList.add('is-' + FIT[i]);
      applied.push(FIT[i]);
    }
    /* give back every step that is not needed (in two-row layouts the tag steps rarely are) */
    applied.forEach(function (c) {
      bar.classList.remove('is-' + c);
      if (over()) bar.classList.add('is-' + c);
    });
  }

  /* Language / region change: relabel in place (no rebuild), then re-render the dynamic parts. State, focus and scroll stay. */
  function onLang() {
    if (!S) return;
    S.el.setAttribute('lang', lang());
    relabel(S.el);
    S.memo = {};
    render();
    fitBar();
    placeThumb();
    if (!reducedMotion()) {
      S.el.classList.remove('is-relang');
      void S.el.offsetWidth;
      S.el.classList.add('is-relang');
      clearTimeout(S.relangT);
      S.relangT = setTimeout(function () {
        if (S) S.el.classList.remove('is-relang');
      }, 500);
    }
  }

  /* ================================================================== mount / unmount */

  function mount(el) {
    if (!el) return;
    if (S && S.el === el) {
      render();
      return;
    }
    if (S) unmount();
    S = {
      el: el,
      hadRoot: el.classList.contains('s-root'),
      rows: [],
      rowEls: {},
      memo: {},
      fresh: {},
      first: true,
      derived: false,
      q: '',
      seg: 'all',
      f: { status: [], rep: [], tier: [], period: null },
      pop: null,
      openId: null,
      lastFocus: null,
      form: null,
      proof: 'avec',
      potOpen: {},
      justDecided: null,
      focusNext: null,
      assignOverride: {},
      raf: 0,
      lock: null,
      reg: { q: '', active: null },
      hadLang: el.getAttribute('lang'),
    };
    registerCopy();
    el.classList.add('s-root');
    el.setAttribute('lang', lang());
    el.innerHTML = shellHtml();
    S.main = q('[data-s="main"]');
    S.bar = q('[data-s="bar"]');
    S.drawer = q('[data-s="drawer"]');
    S.sheet = q('[data-s="sheet"]');
    el.addEventListener('click', onClick);
    el.addEventListener('submit', onSubmit);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);
    el.addEventListener('keydown', onKey);
    ['pointerover', 'pointerout', 'focusin', 'focusout'].forEach(function (t) {
      el.addEventListener(t, onLanePeek);
    });
    document.addEventListener('pointerdown', onDocPointer, true);
    window.addEventListener('resize', onResize);
    var st = store();
    if (st && typeof st.subscribe === 'function') {
      var un = st.subscribe(schedule);
      S.unsub = typeof un === 'function' ? un : null;
    }
    S.offLang = onLangChange(onLang);
    S.tick = setInterval(refreshTimes, 30000);
    render();
    fitBar();
    if (document.fonts && document.fonts.ready)
      document.fonts.ready.then(function () {
        if (S) {
          placeThumb();
          fitBar();
        }
      });
    var M = window.NotaMotion;
    if (M && typeof M.reveal === 'function' && !reducedMotion()) {
      try {
        M.reveal(q('.s-lanes'), { stagger: 60, y: 8, duration: 480 });
      } catch {
        /* visible at rest */
      }
    }
  }

  function unmount() {
    if (!S) return;
    var el = S.el;
    if (S.openId) {
      S.openId = null;
      lockScroll(false);
    }
    if (S.unsub) {
      try {
        S.unsub();
      } catch {
        /* ignore */
      }
    }
    if (S.offLang) {
      try {
        S.offLang();
      } catch {
        /* ignore */
      }
    }
    if (S.sky) {
      try {
        S.sky.destroy();
      } catch {
        /* ignore */
      }
      S.sky = null;
    }
    if (S.raf) cancelAnimationFrame(S.raf);
    if (S.resizeRaf) cancelAnimationFrame(S.resizeRaf);
    clearTimeout(S.relangT);
    clearInterval(S.tick);
    el.removeEventListener('click', onClick);
    el.removeEventListener('submit', onSubmit);
    el.removeEventListener('input', onInput);
    el.removeEventListener('change', onChange);
    el.removeEventListener('keydown', onKey);
    ['pointerover', 'pointerout', 'focusin', 'focusout'].forEach(function (t) {
      el.removeEventListener(t, onLanePeek);
    });
    document.removeEventListener('pointerdown', onDocPointer, true);
    window.removeEventListener('resize', onResize);
    el.innerHTML = '';
    if (!S.hadRoot) el.classList.remove('s-root', 'is-relang');
    if (S.hadLang == null) el.removeAttribute('lang');
    else el.setAttribute('lang', S.hadLang);
    S = null;
  }

  registerCopy();
  window.NotaSales = { mount: mount, unmount: unmount };
})();
