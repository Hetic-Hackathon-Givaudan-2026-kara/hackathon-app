/* src/store.js */
/*!
 * Nota V4 — store.js
 * In-memory application state shared by the client view and the "Vue Givaudan" page.
 * Seeded at load, no persistence (no localStorage), tiny pub/sub. Depends on NotaEngine only.
 *
 * Every mutation ends with emit(): subscribers re-render from the getters.
 * Objects returned by the getters are the live records: treat them as read-only.
 * V4: records keep ids (status, detail keys, feedback ids, role keys); their labels are re-localised in place when the engine
 * language changes (NotaEngine.onLang → relocalize() → emit()). Client verbatims are never translated (`verbatimLang`).
 */
(function (root) {
  'use strict';

  var Engine = root.NotaEngine;
  if (!Engine)
    throw new Error(
      'NotaStore: NotaEngine introuvable (charger engine.js avant store.js).',
    );
  var fr = Engine.fr;

  /* ---------------------------------------------------------------------- *
   * Store strings per language (status vocabulary, sales wording, roles, seeded notes)
   * ---------------------------------------------------------------------- */
  var STORE_TR = {
    fr: {
      status: {
        sample: {
          envoyee: [
            'Demande envoyée',
            "Givaudan a reçu votre demande d'échantillon.",
          ],
          preparation: [
            'En préparation',
            'Le laboratoire prépare votre échantillon.',
          ],
          expedie: ['Expédié', 'Votre échantillon est en route.'],
          recu: ['Reçu', 'Testez-le et donnez votre avis.'],
        },
        expert: {
          transmise: [
            'Transmise à un expert',
            'Un expert Givaudan a reçu votre demande avec sa synthèse.',
          ],
          'prise-en-charge': [
            'Prise en charge',
            'Un expert étudie votre demande.',
          ],
          repondue: ['Réponse envoyée', "L'expert vous a répondu."],
        },
        order: {
          confirmee: [
            'Commande confirmée',
            'Confirmée immédiatement au tarif catalogue.',
          ],
          revue: [
            'En revue commerciale',
            "Transmise à l'équipe commerciale Givaudan avec le dossier complet. Réponse sous 24 h ouvrées.",
          ],
          validee: [
            'Validée par votre commercial',
            'Prix et planning confirmés par votre commercial.',
          ],
          preparation: [
            'En préparation',
            'Votre commande est en cours de préparation.',
          ],
          expediee: ['Expédiée', 'Votre commande est en route.'],
          livree: ['Livrée', 'Votre commande est arrivée.'],
        },
      },
      valideeF: [
        'Validée par votre commerciale',
        'Prix et planning confirmés par votre commerciale.',
      ],
      decision: {
        validate:
          'Commande validée au tarif catalogue. Prix et planning confirmés.',
        conditionsM:
          'Votre commercial vous propose des conditions de volume. Prix et planning confirmés.',
        conditionsF:
          'Votre commerciale vous propose des conditions de volume. Prix et planning confirmés.',
        note: '{text} « {note} »',
      },
      sales: {
        confirmee: 'Confirmée',
        revue: 'À valider',
        validee: 'Validée',
        preparation: 'En préparation',
        expediee: 'Expédiée',
        livree: 'Livrée',
        transmise: 'Nouvelle demande',
        'prise-en-charge': 'Prise en charge',
        repondue: 'Réponse envoyée',
        conditions: 'Conditions proposées',
        toApprove: 'À valider',
        ruleDirect: 'Directe (nouvelle règle)',
        toPickUp: 'À reprendre',
      },
      expertTitle: 'Demande à un expert',
      offCatalogue: '{name} · hors catalogue',
      lastOrder: '{title}, {qty} kg',
      roles: {
        dirigeant: 'Dirigeant',
        fondatrice: 'Fondatrice',
        'responsable-produits-f': 'Responsable produits',
        cofondateur: 'Cofondateur',
        'responsable-achats-f': 'Responsable achats',
        'maitre-brasseur': 'Maître brasseur',
        'directrice-rd': 'Directrice R&D',
        gerante: 'Gérante',
        'responsable-achats-m': 'Responsable achats',
        'responsable-marketing-f': 'Responsable marketing',
        'directeur-production': 'Directeur de production',
        'chef-de-produit': 'Chef de produit',
        cofondatrice: 'Cofondatrice',
      },
      notes: {
        remise6: 'Remise de 6 % au-delà de 250 kg, livraison en deux fois',
      },
    },
    en: {
      status: {
        sample: {
          envoyee: [
            'Request sent',
            'Givaudan has received your sample request.',
          ],
          preparation: ['In preparation', 'The lab is preparing your sample.'],
          expedie: ['Shipped', 'Your sample is on its way.'],
          recu: ['Received', 'Test it and tell us what you think.'],
        },
        expert: {
          transmise: [
            'Sent to an expert',
            'A Givaudan expert has received your request with its summary.',
          ],
          'prise-en-charge': [
            'In progress',
            'An expert is reviewing your request.',
          ],
          repondue: ['Answer sent', 'The expert has replied to you.'],
        },
        order: {
          confirmee: [
            'Order confirmed',
            'Confirmed immediately at list price.',
          ],
          revue: [
            'Under sales review',
            'Sent to the Givaudan sales team with the complete file. Reply within 24 business hours.',
          ],
          validee: [
            'Approved by your sales rep',
            'Price and schedule confirmed by your sales rep.',
          ],
          preparation: ['In preparation', 'Your order is being prepared.'],
          expediee: ['Shipped', 'Your order is on its way.'],
          livree: ['Delivered', 'Your order has arrived.'],
        },
      },
      valideeF: [
        'Approved by your sales rep',
        'Price and schedule confirmed by your sales rep.',
      ],
      decision: {
        validate: 'Order approved at list price. Price and schedule confirmed.',
        conditionsM:
          'Your sales rep is offering you volume terms. Price and schedule confirmed.',
        conditionsF:
          'Your sales rep is offering you volume terms. Price and schedule confirmed.',
        note: '{text} “{note}”',
      },
      sales: {
        confirmee: 'Confirmed',
        revue: 'To approve',
        validee: 'Approved',
        preparation: 'In preparation',
        expediee: 'Shipped',
        livree: 'Delivered',
        transmise: 'New request',
        'prise-en-charge': 'In progress',
        repondue: 'Answered',
        conditions: 'Terms proposed',
        toApprove: 'To approve',
        ruleDirect: 'Direct (new rule)',
        toPickUp: 'To pick up',
      },
      expertTitle: 'Expert request',
      offCatalogue: '{name} · off-catalogue',
      lastOrder: '{title}, {qty} kg',
      roles: {
        dirigeant: 'Managing director',
        fondatrice: 'Founder',
        'responsable-produits-f': 'Product manager',
        cofondateur: 'Co-founder',
        'responsable-achats-f': 'Purchasing manager',
        'maitre-brasseur': 'Head brewer',
        'directrice-rd': 'R&D director',
        gerante: 'Owner-manager',
        'responsable-achats-m': 'Purchasing manager',
        'responsable-marketing-f': 'Marketing manager',
        'directeur-production': 'Production director',
        'chef-de-produit': 'Product manager',
        cofondatrice: 'Co-founder',
      },
      notes: {
        remise6: '6% discount above 250 kg, delivered in two shipments',
      },
    },
    de: {
      status: {
        sample: {
          envoyee: [
            'Anfrage gesendet',
            'Givaudan hat Ihre Musteranfrage erhalten.',
          ],
          preparation: [
            'In Vorbereitung',
            'Das Labor bereitet Ihr Muster vor.',
          ],
          expedie: ['Versandt', 'Ihr Muster ist unterwegs.'],
          recu: [
            'Erhalten',
            'Testen Sie es und sagen Sie uns, wie es Ihnen gefällt.',
          ],
        },
        expert: {
          transmise: [
            'An die Anwendungsberatung übergeben',
            'Die Anwendungsberatung von Givaudan hat Ihre Anfrage samt Zusammenfassung erhalten.',
          ],
          'prise-en-charge': ['In Bearbeitung', 'Ihre Anfrage wird geprüft.'],
          repondue: [
            'Antwort gesendet',
            'Die Anwendungsberatung hat Ihnen geantwortet.',
          ],
        },
        order: {
          confirmee: [
            'Bestellung bestätigt',
            'Sofort zum Listenpreis bestätigt.',
          ],
          revue: [
            'In Prüfung durch den Vertrieb',
            'Mit vollständiger Akte an den Givaudan-Vertrieb übergeben. Antwort innerhalb von 24 Geschäftsstunden.',
          ],
          validee: [
            'Von Ihrem Kundenbetreuer freigegeben',
            'Preis und Termine von Ihrem Kundenbetreuer bestätigt.',
          ],
          preparation: ['In Vorbereitung', 'Ihre Bestellung wird vorbereitet.'],
          expediee: ['Versandt', 'Ihre Bestellung ist unterwegs.'],
          livree: ['Geliefert', 'Ihre Bestellung ist angekommen.'],
        },
      },
      valideeF: [
        'Von Ihrer Kundenbetreuerin freigegeben',
        'Preis und Termine von Ihrer Kundenbetreuerin bestätigt.',
      ],
      decision: {
        validate:
          'Bestellung zum Listenpreis freigegeben. Preis und Termine bestätigt.',
        conditionsM:
          'Ihr Kundenbetreuer bietet Ihnen Mengenkonditionen an. Preis und Termine bestätigt.',
        conditionsF:
          'Ihre Kundenbetreuerin bietet Ihnen Mengenkonditionen an. Preis und Termine bestätigt.',
        note: '{text} „{note}“',
      },
      sales: {
        confirmee: 'Bestätigt',
        revue: 'Zur Freigabe',
        validee: 'Freigegeben',
        preparation: 'In Vorbereitung',
        expediee: 'Versandt',
        livree: 'Geliefert',
        transmise: 'Neue Anfrage',
        'prise-en-charge': 'In Bearbeitung',
        repondue: 'Beantwortet',
        conditions: 'Konditionen angeboten',
        toApprove: 'Zur Freigabe',
        ruleDirect: 'Direkt (neue Regel)',
        toPickUp: 'Zu übernehmen',
      },
      expertTitle: 'Expertenanfrage',
      offCatalogue: '{name} · nicht im Katalog',
      lastOrder: '{title}, {qty} kg',
      roles: {
        dirigeant: 'Geschäftsführer',
        fondatrice: 'Gründerin',
        'responsable-produits-f': 'Produktmanagerin',
        cofondateur: 'Mitgründer',
        'responsable-achats-f': 'Einkaufsleiterin',
        'maitre-brasseur': 'Braumeister',
        'directrice-rd': 'Leiterin F&E',
        gerante: 'Geschäftsführerin',
        'responsable-achats-m': 'Einkaufsleiter',
        'responsable-marketing-f': 'Marketingleiterin',
        'directeur-production': 'Produktionsleiter',
        'chef-de-produit': 'Produktmanager',
        cofondatrice: 'Mitgründerin',
      },
      notes: { remise6: '6 % Rabatt ab 250 kg, Lieferung in zwei Teilen' },
    },
    es: {
      status: {
        sample: {
          envoyee: [
            'Solicitud enviada',
            'Givaudan ha recibido su solicitud de muestra.',
          ],
          preparation: [
            'En preparación',
            'El laboratorio está preparando su muestra.',
          ],
          expedie: ['Enviada', 'Su muestra está en camino.'],
          recu: ['Recibida', 'Pruébela y denos su opinión.'],
        },
        expert: {
          transmise: [
            'Enviada a un experto',
            'Un experto de Givaudan ha recibido su solicitud con su resumen.',
          ],
          'prise-en-charge': [
            'En curso',
            'Un experto está estudiando su solicitud.',
          ],
          repondue: ['Respuesta enviada', 'El experto le ha respondido.'],
        },
        order: {
          confirmee: [
            'Pedido confirmado',
            'Confirmado al instante al precio de catálogo.',
          ],
          revue: [
            'En revisión comercial',
            'Enviado al equipo comercial de Givaudan con el expediente completo. Respuesta en 24 horas hábiles.',
          ],
          validee: [
            'Aprobado por su comercial',
            'Precio y plazos confirmados por su comercial.',
          ],
          preparation: ['En preparación', 'Su pedido se está preparando.'],
          expediee: ['Enviado', 'Su pedido está en camino.'],
          livree: ['Entregado', 'Su pedido ha llegado.'],
        },
      },
      valideeF: [
        'Aprobado por su comercial',
        'Precio y plazos confirmados por su comercial.',
      ],
      decision: {
        validate:
          'Pedido aprobado al precio de catálogo. Precio y plazos confirmados.',
        conditionsM:
          'Su comercial le propone condiciones por volumen. Precio y plazos confirmados.',
        conditionsF:
          'Su comercial le propone condiciones por volumen. Precio y plazos confirmados.',
        note: '{text} «{note}»',
      },
      sales: {
        confirmee: 'Confirmado',
        revue: 'Por aprobar',
        validee: 'Aprobado',
        preparation: 'En preparación',
        expediee: 'Enviado',
        livree: 'Entregado',
        transmise: 'Nueva solicitud',
        'prise-en-charge': 'En curso',
        repondue: 'Respondida',
        conditions: 'Condiciones propuestas',
        toApprove: 'Por aprobar',
        ruleDirect: 'Directo (nueva regla)',
        toPickUp: 'Por atender',
      },
      expertTitle: 'Consulta a un experto',
      offCatalogue: '{name} · fuera de catálogo',
      lastOrder: '{title}, {qty} kg',
      roles: {
        dirigeant: 'Director general',
        fondatrice: 'Fundadora',
        'responsable-produits-f': 'Responsable de producto',
        cofondateur: 'Cofundador',
        'responsable-achats-f': 'Responsable de compras',
        'maitre-brasseur': 'Maestro cervecero',
        'directrice-rd': 'Directora de I+D',
        gerante: 'Gerente',
        'responsable-achats-m': 'Responsable de compras',
        'responsable-marketing-f': 'Responsable de marketing',
        'directeur-production': 'Director de producción',
        'chef-de-produit': 'Jefe de producto',
        cofondatrice: 'Cofundadora',
      },
      notes: {
        remise6: 'Descuento del 6 % a partir de 250 kg, entrega en dos envíos',
      },
    },
    it: {
      status: {
        sample: {
          envoyee: [
            'Richiesta inviata',
            'Givaudan ha ricevuto la Sua richiesta di campione.',
          ],
          preparation: [
            'In preparazione',
            'Il laboratorio sta preparando il Suo campione.',
          ],
          expedie: ['Spedito', 'Il Suo campione è in viaggio.'],
          recu: ['Ricevuto', 'Lo provi e ci dica cosa ne pensa.'],
        },
        expert: {
          transmise: [
            'Inviata a un esperto',
            'Un esperto Givaudan ha ricevuto la Sua richiesta con la sintesi.',
          ],
          'prise-en-charge': [
            'Presa in carico',
            'Un esperto sta esaminando la Sua richiesta.',
          ],
          repondue: ['Risposta inviata', "L'esperto Le ha risposto."],
        },
        order: {
          confirmee: [
            'Ordine confermato',
            'Confermato subito al prezzo di listino.',
          ],
          revue: [
            'In revisione commerciale',
            'Inviato al team commerciale Givaudan con il dossier completo. Risposta entro 24 ore lavorative.',
          ],
          validee: [
            'Approvato dal Suo referente commerciale',
            'Prezzo e tempi confermati dal Suo referente commerciale.',
          ],
          preparation: ['In preparazione', 'Il Suo ordine è in preparazione.'],
          expediee: ['Spedito', 'Il Suo ordine è in viaggio.'],
          livree: ['Consegnato', 'Il Suo ordine è arrivato.'],
        },
      },
      valideeF: [
        'Approvato dalla Sua referente commerciale',
        'Prezzo e tempi confermati dalla Sua referente commerciale.',
      ],
      decision: {
        validate:
          'Ordine approvato al prezzo di listino. Prezzo e tempi confermati.',
        conditionsM:
          'Il Suo referente commerciale Le propone condizioni di volume. Prezzo e tempi confermati.',
        conditionsF:
          'La Sua referente commerciale Le propone condizioni di volume. Prezzo e tempi confermati.',
        note: '{text} «{note}»',
      },
      sales: {
        confirmee: 'Confermato',
        revue: 'Da approvare',
        validee: 'Approvato',
        preparation: 'In preparazione',
        expediee: 'Spedito',
        livree: 'Consegnato',
        transmise: 'Nuova richiesta',
        'prise-en-charge': 'Presa in carico',
        repondue: 'Risposta inviata',
        conditions: 'Condizioni proposte',
        toApprove: 'Da approvare',
        ruleDirect: 'Diretto (nuova regola)',
        toPickUp: 'Da prendere in carico',
      },
      expertTitle: "Richiesta all'esperto",
      offCatalogue: '{name} · fuori catalogo',
      lastOrder: '{title}, {qty} kg',
      roles: {
        dirigeant: 'Titolare',
        fondatrice: 'Fondatrice',
        'responsable-produits-f': 'Responsabile prodotto',
        cofondateur: 'Cofondatore',
        'responsable-achats-f': 'Responsabile acquisti',
        'maitre-brasseur': 'Mastro birraio',
        'directrice-rd': 'Direttrice R&S',
        gerante: 'Titolare',
        'responsable-achats-m': 'Responsabile acquisti',
        'responsable-marketing-f': 'Responsabile marketing',
        'directeur-production': 'Direttore di produzione',
        'chef-de-produit': 'Responsabile di prodotto',
        cofondatrice: 'Cofondatrice',
      },
      notes: { remise6: 'Sconto del 6% oltre 250 kg, consegna in due tranche' },
    },
  };
  function lang() {
    return STORE_TR[Engine.lang] ? Engine.lang : 'fr';
  }
  function tget(path, l) {
    var o = STORE_TR[l || lang()];
    path.split('.').forEach(function (k) {
      o = o == null ? o : o[k];
    });
    if (o == null && (l || lang()) !== 'fr') return tget(path, 'fr');
    return o;
  }
  /** Store sentence in the current language, {var} filled, typography of the locale. */
  function ts(path, vars) {
    var s0 = String(tget(path) == null ? path : tget(path));
    if (vars)
      s0 = s0.replace(/\{(\w+)\}/g, function (m, k) {
        return vars[k] != null ? String(vars[k]) : '';
      });
    return Engine.typo ? Engine.typo(s0) : fr(s0);
  }
  /** Flat keys of a store table (tests: no missing translation). */
  function storeKeys(l) {
    var out = [];
    (function walk(o, p) {
      Object.keys(o).forEach(function (k) {
        var v = o[k],
          key = p ? p + '.' + k : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, key);
        else out.push(key);
      });
    })(STORE_TR[l], '');
    return out;
  }

  /* ---------------------------------------------------------------------- *
   * Status vocabulary (ids + labels and one-line explanations in the current language)
   * ---------------------------------------------------------------------- */
  var STATUS_CACHE = {};
  function statusTable() {
    var l = Engine.locale || lang();
    if (STATUS_CACHE[l]) return STATUS_CACHE[l];
    var out = {};
    ['sample', 'expert', 'order'].forEach(function (kind) {
      out[kind] = {};
      Object.keys(STORE_TR.fr.status[kind]).forEach(function (st) {
        var d = tget('status.' + kind + '.' + st);
        out[kind][st] = { label: Engine.typo(d[0]), detail: Engine.typo(d[1]) };
      });
    });
    return (STATUS_CACHE[l] = out);
  }

  var FLOWS = {
    sample: ['envoyee', 'preparation', 'expedie', 'recu'],
    expert: ['transmise', 'prise-en-charge', 'repondue'],
    orderAuto: ['confirmee', 'preparation', 'expediee', 'livree'],
    orderReview: ['revue', 'validee', 'preparation', 'expediee', 'livree'],
  };

  /** Who makes each step happen: the client, Nota alone (automatic confirmation) or a person at Givaudan. */
  var ACTORS = {
    envoyee: 'client',
    transmise: 'client',
    revue: 'client',
    confirmee: 'nota',
  };

  /* ---------------------------------------------------------------------- *
   * State
   * ---------------------------------------------------------------------- */
  var db,
    listeners = [],
    version = 0,
    cache = null;

  var lastTick = 0;
  /** Engine clock, made strictly increasing so that two events of the same millisecond keep their order. */
  function now() {
    var t = Engine.today().getTime();
    if (t <= lastTick) t = lastTick + 1;
    lastTick = t;
    return new Date(t);
  }
  function minutesAgo(n) {
    return new Date(Engine.today().getTime() - n * 60000);
  }
  function at(year, month, day, h, m) {
    return new Date(year, month - 1, day, h, m, 0, 0);
  }

  function flowOf(entity) {
    if (entity.type === 'order')
      return entity.mode === 'review' ? FLOWS.orderReview : FLOWS.orderAuto;
    return entity.kind === 'expert' ? FLOWS.expert : FLOWS.sample;
  }
  function statusDef(entity, status) {
    var S0 = statusTable();
    var table =
      entity.type === 'order'
        ? S0.order
        : entity.kind === 'expert'
          ? S0.expert
          : S0.sample;
    return table[status];
  }
  /** Full flow with the state of each step, for the vertical timeline (done / current / todo). */
  /** Status label, agreed with the assigned rep (« Validée par votre commerciale » when Camille or Léa validated). */
  /** « votre commercial » / « votre commerciale », agreed with the rep in charge. */
  function isFemaleRep(entity) {
    return !!(entity && entity.assignee && entity.assignee.gender === 'f');
  }
  function statusLabelOf(entity, status) {
    var def = statusDef(entity, status);
    if (entity.type === 'order' && status === 'validee' && isFemaleRep(entity))
      return ts('valideeF.0');
    return def.label;
  }
  /** Detail line of a timeline entry, from its key (never a stored sentence). */
  function detailText(entity, t) {
    if (!t.detailKey) return statusDef(entity, t.status).detail;
    var text =
      t.detailKey === 'decision.conditions'
        ? ts(
            isFemaleRep(entity)
              ? 'decision.conditionsF'
              : 'decision.conditionsM',
          )
        : ts(t.detailKey);
    var note = t.noteKey ? tget('notes.' + t.noteKey) : t.note;
    return note ? ts('decision.note', { text: text, note: note }) : text;
  }
  function refreshSteps(entity) {
    var flow = flowOf(entity);
    var idx = flow.indexOf(entity.status);
    entity.steps = flow.map(function (status, i) {
      var def = statusDef(entity, status);
      var reached = null;
      entity.timeline.forEach(function (t) {
        if (t.status === status) reached = t;
      });
      var detail = reached
        ? detailText(entity, reached)
        : status === 'validee' && entity.type === 'order'
          ? ts(isFemaleRep(entity) ? 'valideeF.1' : 'status.order.validee.1')
          : def.detail;
      return {
        status: status,
        label: statusLabelOf(entity, status),
        detail: detail,
        at: reached ? reached.at : null,
        state: i < idx ? 'done' : i === idx ? 'current' : 'todo',
      };
    });
    entity.timeline.forEach(function (t) {
      t.label = statusLabelOf(entity, t.status);
      t.detail = detailText(entity, t);
    });
    entity.statusLabel = statusLabelOf(entity, entity.status);
    entity.isFinal = idx === flow.length - 1;
    entity.updatedAt = entity.timeline.length
      ? entity.timeline[entity.timeline.length - 1].at
      : entity.createdAt;
    return entity;
  }
  /** detail: null (the status' own line) or {key:'decision.validate'|'decision.conditions', note?, noteKey?}. */
  function pushStatus(entity, status, when, detail, actor) {
    entity.status = status;
    var t = {
      status: status,
      label: '',
      detail: '',
      at: when || now(),
      actor: actor || ACTORS[status] || 'givaudan',
    };
    if (detail) {
      t.detailKey = detail.key;
      if (detail.note) t.note = detail.note;
      if (detail.noteKey) t.noteKey = detail.noteKey;
    }
    entity.timeline.push(t);
    return refreshSteps(entity);
  }

  var seeding = false;
  function clone(o) {
    return o == null ? o : JSON.parse(JSON.stringify(o));
  }
  function productLine(usage, ref) {
    var parts = [];
    if (usage.product && Engine.LABELS.product[usage.product])
      parts.push(Engine.LABELS.product[usage.product]);
    var fmt = usage.format || (ref && ref.formats[0]);
    if (fmt)
      parts.push(
        Engine.lang === 'de'
          ? Engine.LABELS.format[fmt]
          : Engine.LABELS.format[fmt].toLowerCase(),
      );
    return Engine.typo(parts.join(' · '));
  }
  function findRequest(id) {
    for (var i = 0; i < db.requests.length; i++)
      if (db.requests[i].id === id) return db.requests[i];
    return null;
  }
  function findOrder(id) {
    for (var i = 0; i < db.orders.length; i++)
      if (db.orders[i].id === id) return db.orders[i];
    return null;
  }
  function isAccount(entity) {
    return entity.owner === db.account.company.id;
  }
  function byNewest(a, b) {
    return b.createdAt.getTime() - a.createdAt.getTime() || b.number - a.number;
  }

  /* ---------------------------------------------------------------------- *
   * Creation (shared by the public API and by the seed)
   * ---------------------------------------------------------------------- */
  function party(owner) {
    if (owner) return owner;
    return {
      company: db.account.company,
      contact: db.account.contact,
      address: db.account.address,
    };
  }
  function nextId(prefix, owner, number) {
    if (prefix === 'C') {
      // orders: one global number sequence (n° 562, 563…), seeded numbers given explicitly
      var n =
        number != null
          ? number
          : (db.seq.order = Math.max(db.seq.order || 0, 0) + 1);
      if (number != null) db.seq.order = Math.max(db.seq.order || 0, number);
      return { id: (owner ? 'X' : '') + prefix + n, number: n };
    }
    var key = (owner ? 'x' : 'a') + prefix;
    db.seq[key] = (db.seq[key] || 0) + 1;
    return {
      id: (owner ? 'X' : '') + prefix + db.seq[key],
      number: db.seq[key],
    };
  }
  function stateFor(input) {
    if (input.state && input.state.slots) return input.state;
    return Engine.createState(Engine.analyze(input.text || ''));
  }
  function potentialFor(req) {
    return Engine.scorePotential({
      project: req.project,
      company: req.company,
      state: req.state,
      history: historyFor(req.owner, null),
      ref: req.refId,
    });
  }

  function addRequest(kind, input, owner, when) {
    var p = party(owner);
    var ref = Engine.getRef(input.refId);
    if (kind === 'sample' && !ref) return null; // a sample always targets one catalogue reference
    var ids = nextId('D', owner);
    if (seeding && !input.verbatimLang) input.verbatimLang = 'fr'; // seeded clients write in French
    var req = {
      type: 'request',
      id: ids.id,
      number: ids.number,
      kind: kind,
      owner: p.company.id,
      company: p.company,
      contact: p.contact,
      address: input.address || p.address || '',
      text: String(input.text == null ? '' : input.text),
      state: JSON.parse(JSON.stringify(stateFor(input))),
      project: input.project ? JSON.parse(JSON.stringify(input.project)) : {},
      verbatimLang:
        input.verbatimLang ||
        (input.text
          ? Engine.detectLang
            ? Engine.detectLang(String(input.text))
            : 'fr'
          : null),
      refId: ref ? ref.id : null,
      ref: ref,
      title: ref ? ref.name : ts('expertTitle'),
      feedbackIds: [],
      status: null,
      statusLabel: '',
      timeline: [],
      steps: [],
      feedback: [],
      feedbackAt: null,
      orderIds: [],
      createdAt: when || now(),
      updatedAt: null,
      followedByExpert: false,
      expertFollowLabel: null,
      synthesis: null,
      assignee:
        kind === 'expert'
          ? Engine.assignRep({ company: p.company, ref: ref, kind: 'expert' })
          : null,
      assigneeLabel: null,
      seeded: seeding,
    };
    req.assigneeLabel = Engine.assigneeLabel(req.assignee);
    if (kind === 'expert') synthesize(req);
    var pot = potentialFor(req);
    req.followedByExpert = pot.followedByExpert; // the score itself is never exposed on the client record
    req.expertFollowLabel = pot.followedByExpert
      ? Engine.COPY.expertFollow
      : null;
    db.requests.push(req);
    pushStatus(req, kind === 'expert' ? 'transmise' : 'envoyee', req.createdAt);
    return req;
  }

  function synthesize(req) {
    var sum = Engine.summary(req.state);
    var rec = Engine.recommend(req.state);
    var taste = Engine.taste(req.state);
    req.synthesis = {
      verbatim: req.text,
      verbatimLang: req.verbatimLang,
      understood: sum.understood,
      deductions: sum.deductions,
      missing: sum.missing,
      missingDetail: sum.missingDetail,
      consideredRefIds:
        taste.custom && !taste.notes.length
          ? []
          : rec.picks.map(function (x) {
              return x.ref.id;
            }),
    }; // QA m10: no fake reference for an off-catalogue flavour
  }

  function addOrder(input, owner, when) {
    var linked = input.requestId ? findRequest(input.requestId) : null;
    var ref = Engine.getRef(input.refId) || (linked ? linked.ref : null);
    if (!ref) return null;
    var p = owner
      ? party(owner)
      : linked
        ? {
            company: linked.company,
            contact: linked.contact,
            address: linked.address,
          }
        : party(null);
    var qty = Number(input.qtyKg),
      pack = Number(input.packKg);
    if (!isFinite(qty) || qty <= 0) return null; // nothing to order
    var requested = null;
    if (
      !seeding &&
      Engine.bestPack &&
      (ref.packsKg.indexOf(pack) === -1 ||
        Math.abs(qty / pack - Math.round(qty / pack)) > 1e-9)
    ) {
      // QA B1: a valid pack, never a false review
      var bp = Engine.bestPack(ref, qty);
      requested = { qtyKg: qty, packKg: isFinite(pack) ? pack : null };
      qty = bp.qtyKg;
      pack = bp.packKg;
    }
    var routing = Engine.route({
      ref: ref,
      qtyKg: qty,
      packKg: pack,
      thresholdEur: db.settings.reviewThresholdEur,
      today: when || now(),
    });
    var ids = nextId(
      'C',
      owner || (linked && !isAccount(linked) ? linked : null),
      input.number,
    );
    var st = linked
      ? linked.state
      : input.state && input.state.slots
        ? input.state
        : null;
    var sl = (st && st.slots) || {};
    var usage = input.usage || {
      product: sl.product || ref.usages[0],
      format: sl.format || ref.formats[0],
      natural: sl.natural || (ref.natural ? 'exige' : 'indifferent'),
      target: sl.target || ref.targets[0],
    };
    var assignee =
      routing.mode === 'review'
        ? Engine.assignRep({ company: p.company, ref: ref, kind: 'commande' })
        : null;
    var order = {
      type: 'order',
      id: ids.id,
      number: ids.number,
      requestId: linked ? linked.id : null,
      owner: p.company.id,
      company: p.company,
      contact: p.contact,
      refId: ref.id,
      ref: ref,
      title: ref.name,
      qtyKg: qty,
      packKg: pack,
      packCount: pack > 0 ? Math.round((qty / pack) * 1000) / 1000 : 0,
      address: input.address || p.address || '',
      internalRef: input.internalRef || '',
      pricePerKg: ref.pricePerKg,
      amountEur: routing.amountEur,
      mode: routing.mode,
      routing: routing,
      promise: routing.promise,
      leadDays: routing.leadDays,
      deliveryDate: routing.deliveryDate,
      deliveryEstimated: true,
      status: null,
      statusLabel: '',
      timeline: [],
      steps: [],
      decision: null,
      createdAt: when || now(),
      updatedAt: null,
      // V3
      usage: usage,
      productLine: productLine(usage, ref),
      project: clone(input.project || (linked && linked.project) || null),
      assignee: assignee,
      assigneeLabel: Engine.assigneeLabel(assignee),
      archived: !!input.archived,
      seeded: seeding,
      // V4
      requestedQtyKg: requested ? requested.qtyKg : qty,
      requestedPackKg: requested ? requested.packKg : pack,
      packAdjusted: !!requested,
      routingInput: { qtyKg: qty, packKg: pack },
    };
    db.orders.push(order);
    if (linked) linked.orderIds.push(order.id);
    pushStatus(
      order,
      routing.mode === 'auto' ? 'confirmee' : 'revue',
      order.createdAt,
    );
    return order;
  }

  /** Observed history of a company: seeded past orders + orders placed in this session (minus `exceptOrderId`). */
  function historyFor(companyId, exceptOrderIds) {
    var except = exceptOrderIds || [];
    var orders = db.orders.filter(function (o) {
      return o.owner === companyId && except.indexOf(o.id) === -1;
    });
    var past = db.pastOrders[companyId] || 0;
    var samples = db.requests.filter(function (r) {
      return r.owner === companyId && r.kind === 'sample';
    }).length;
    var last = orders.slice().sort(byNewest)[0];
    return {
      orders: past + orders.length,
      samples: samples,
      lastOrderLabel: last
        ? ts('lastOrder', {
            title: last.ref ? last.ref.name : last.title,
            qty: Engine.formatKg ? Engine.formatKg(last.qtyKg) : last.qtyKg,
          })
        : null,
    };
  }

  /* ---------------------------------------------------------------------- *
   * Seed
   * ---------------------------------------------------------------------- */
  function company(id) {
    return Engine.COMPANIES.filter(function (c) {
      return c.id === id;
    })[0];
  }
  /** Contact with a hidden role id (the role label is re-localised from it). */
  function withRole(contact, roleKey) {
    Object.defineProperty(contact, 'roleKey', {
      value: roleKey,
      enumerable: false,
    });
    return contact;
  }
  function answers(state, map) {
    Object.keys(map).forEach(function (k) {
      state = Engine.answer(state, k, map[k]);
    });
    return state;
  }

  function seed() {
    lastTick = 0;
    seeding = true;
    db = {
      account: {
        contact: withRole(
          {
            name: 'Julien Martin',
            role: 'Dirigeant',
            email: 'julien@pme-boissons.example',
            short: 'Julien',
            phone: '06 14 75 11 33',
          },
          'dirigeant',
        ),
        company: company('pme-boissons'),
        address: '12 rue des Vergers, 69000 Lyon',
      },
      settings: { reviewThresholdEur: Engine.DEFAULT_THRESHOLD_EUR },
      requests: [],
      orders: [],
      seq: {},
      pastOrders: { 'sources-reunies': 6, 'laiterie-val-fleuri': 2 }, // seeded history of fictional clients, before this session
    };
    var today = now();
    // V1 continuity: the Vanille bourbon sample of "31 oct." in the most recent past autumn.
    var year =
      today.getTime() >= at(today.getFullYear(), 11, 21, 0, 0).getTime()
        ? today.getFullYear()
        : today.getFullYear() - 1;
    /** A date n days before today at hh:mm (local), for a history that always reads the same relative to the demo day. */
    function daysAgo(n, h, m) {
      var d = new Date(today.getTime());
      d.setDate(d.getDate() - n);
      d.setHours(h == null ? 9 : h, m || 0, 0, 0);
      return d;
    }
    function plusDays(date, n, h, m) {
      var d = new Date(date.getTime());
      d.setDate(d.getDate() + n);
      if (h != null) d.setHours(h, m || 0, 0, 0);
      return d;
    }
    /** Moves an order along its flow on the given dates (status → date). */
    function walk(order, steps) {
      steps.forEach(function (st) {
        if (st[0] === 'validee') {
          order.decision = {
            type: st[2] || 'validate',
            note: st[3] ? ts('notes.' + st[3]) : '',
            noteKey: st[3] || null,
            at: st[1],
          };
          pushStatus(
            order,
            'validee',
            st[1],
            {
              key:
                st[2] === 'conditions'
                  ? 'decision.conditions'
                  : 'decision.validate',
              noteKey: st[3] || null,
            },
            'givaudan',
          );
          order.deliveryDate = Engine.addBusinessDays(st[1], order.leadDays);
        } else pushStatus(order, st[0], st[1]);
        if (st[0] === 'livree') {
          order.deliveryDate = st[1];
          order.deliveryEstimated = false;
        }
      });
    }

    /* --- Julien (the account) --- */
    var s1 = answers(
      Engine.createState(
        Engine.analyze('Une vanille gourmande pour ma boisson protéinée'),
      ),
      { format: 'poudre', natural: 'exige', target: 'sportifs' },
    );
    var r1 = addRequest(
      'sample',
      {
        text: 'Une vanille gourmande pour ma boisson protéinée',
        state: s1,
        refId: 'SYN-VA-301',
        project: {
          stage: 'lancement',
          unitsPerYear: 10000,
          unitId: 'pot-500g',
          unitGrams: 500,
          horizon: 'moins-3-mois',
        },
      },
      null,
      at(year, 10, 31, 13, 32),
    );
    pushStatus(r1, 'preparation', at(year, 11, 2, 13, 32));
    pushStatus(r1, 'expedie', at(year, 11, 4, 13, 32));
    pushStatus(r1, 'recu', at(year, 11, 6, 13, 32));
    r1.feedbackIds = [0];
    r1.feedbackAt = at(year, 11, 9, 18, 5);

    // Julien's order history (SPEC_V3 §B6), relative to today: two vanilla, two red-fruit orders and one chocolate test.
    var shake = {
      product: 'boisson-proteinee',
      format: 'poudre',
      natural: 'exige',
      target: 'sportifs',
    };
    var history = [
      // V4 (QA): realistic order times, not all at 09:15
      {
        n: 412,
        ref: 'SYN-VA-301',
        kg: 25,
        pack: 25,
        days: 270,
        h: 8,
        m: 42,
        ir: 'BC-0412',
        project: {
          stage: 'production',
          unitsPerYear: 10000,
          unitId: 'pot-500g',
          unitGrams: 500,
        },
      },
      {
        n: 447,
        ref: 'SYN-FR-101',
        kg: 10,
        pack: 5,
        days: 180,
        h: 10,
        m: 7,
        ir: 'BC-0447',
        project: {
          stage: 'production',
          unitsPerYear: 50000,
          unitId: 'sachet-30g',
          unitGrams: 30,
        },
      },
      {
        n: 503,
        ref: 'SYN-VA-301',
        kg: 25,
        pack: 25,
        days: 90,
        h: 14,
        m: 26,
        ir: 'BC-0503',
        project: {
          stage: 'production',
          unitsPerYear: 10000,
          unitId: 'pot-500g',
          unitGrams: 500,
        },
      },
      {
        n: 528,
        ref: 'SYN-CH-401',
        kg: 5,
        pack: 5,
        days: 50,
        h: 11,
        m: 53,
        ir: 'BC-0528',
        project: {
          stage: 'test',
          unitsPerYear: 10000,
          unitId: 'sachet-30g',
          unitGrams: 30,
        },
      },
      {
        n: 561,
        ref: 'SYN-FR-101',
        kg: 10,
        pack: 5,
        days: 6,
        h: 16,
        m: 38,
        ir: 'BC-0561',
        project: {
          stage: 'production',
          unitsPerYear: 50000,
          unitId: 'sachet-30g',
          unitGrams: 30,
        },
      },
    ];
    history.forEach(function (h) {
      var o = addOrder(
        {
          refId: h.ref,
          qtyKg: h.kg,
          packKg: h.pack,
          internalRef: h.ir,
          number: h.n,
          usage: shake,
          project: h.project,
          archived: h.days > 30,
        },
        null,
        daysAgo(h.days, h.h, h.m),
      );
      if (h.days > 30)
        walk(o, [
          ['preparation', plusDays(o.createdAt, 2, 10, 0)],
          ['expediee', plusDays(o.createdAt, 5, 15, 40)],
          ['livree', plusDays(o.createdAt, 8, 11, 20)],
        ]);
      else
        walk(o, [
          ['preparation', plusDays(o.createdAt, 1, 10, 0)],
          ['expediee', plusDays(o.createdAt, 4, 16, 10)],
        ]); // en cours
    });

    /* --- fictional clients, built through the same engine pipeline as a live request --- */
    function owner(id, name, roleKey, email, address) {
      return {
        company: company(id),
        contact: withRole(
          {
            name: name,
            role: tget('roles.' + roleKey, 'fr'),
            email: email,
            short: name.split(' ')[0],
          },
          roleKey,
        ),
        address: address,
      };
    }
    function sampleThenOrder(
      who,
      text,
      ans,
      refId,
      project,
      sampleDays,
      order,
    ) {
      var st = answers(Engine.createState(Engine.analyze(text)), ans || {});
      var req = addRequest(
        'sample',
        { text: text, state: st, refId: refId, project: project },
        who,
        daysAgo(sampleDays, 10, 20),
      );
      walkSample(req, sampleDays);
      if (!order) return req;
      var o = addOrder(
        {
          requestId: req.id,
          refId: refId,
          qtyKg: order.kg,
          packKg: order.pack,
          internalRef: order.ir,
          number: order.n,
        },
        who,
        order.at,
      );
      if (order.steps) walk(o, order.steps(o));
      return req;
    }
    function walkSample(req, d) {
      pushStatus(req, 'preparation', daysAgo(d - 1, 11, 0));
      pushStatus(req, 'expedie', daysAgo(d - 3 > 0 ? d - 3 : d - 1, 15, 30));
      pushStatus(req, 'recu', daysAgo(d - 5 > 0 ? d - 5 : d - 1, 10, 45));
      req.feedbackIds = [0, 1];
      req.feedbackAt = daysAgo(d - 6 > 0 ? d - 6 : d - 1, 17, 30);
    }

    // V2 clients (kept as they were)
    // 1. Organic iced-tea start-up → expert relay, tier "Découverte"
    var teaOwner = owner(
      'atelier-the-clair',
      'Inès Morel',
      'fondatrice',
      'ines@atelier-the-clair.example',
      '8 quai des Tanneurs, 44000 Nantes',
    );
    var teaText =
      'je teste une idée de thé glacé bio à la pêche, pas trop sucré, en petite série';
    addRequest(
      'expert',
      {
        text: teaText,
        state: answers(Engine.createState(Engine.analyze(teaText)), {
          format: 'pret-a-boire',
          target: 'premium',
        }),
        project: {
          stage: 'test',
          unitsPerYear: 5000,
          unitId: 'bouteille-33cl',
          unitGrams: 330,
          horizon: 'plus-6-mois',
        },
      },
      teaOwner,
      minutesAgo(2 * 24 * 60 + 95),
    );

    // 2. Regional dairy → sample received, then a small order confirmed automatically, tier "Croissance"
    var dairyOwner = owner(
      'laiterie-val-fleuri',
      'Claire Dumont',
      'responsable-produits-f',
      'claire.dumont@laiterie-val-fleuri.example',
      '3 route des Alpages, 74000 Annecy',
    );
    var dairyText =
      'Une vanille naturelle pour notre nouveau yaourt à boire, pour toute la famille';
    var dairyReq = addRequest(
      'sample',
      {
        text: dairyText,
        state: answers(Engine.createState(Engine.analyze(dairyText)), {
          format: 'pret-a-boire',
        }),
        refId: 'SYN-VA-311',
        project: {
          stage: 'lancement',
          unitsPerYear: 60000,
          unitId: 'bouteille-33cl',
          unitGrams: 330,
          horizon: '3-6-mois',
        },
      },
      dairyOwner,
      minutesAgo(9 * 24 * 60 + 40),
    );
    pushStatus(dairyReq, 'preparation', minutesAgo(8 * 24 * 60 + 10));
    pushStatus(dairyReq, 'expedie', minutesAgo(6 * 24 * 60 + 200));
    pushStatus(dairyReq, 'recu', minutesAgo(4 * 24 * 60 + 30));
    dairyReq.feedbackIds = [0, 1];
    dairyReq.feedbackAt = minutesAgo(2 * 24 * 60 + 300);
    addOrder(
      {
        requestId: dairyReq.id,
        refId: 'SYN-VA-311',
        qtyKg: 5,
        packKg: 5,
        internalRef: 'LVF-0412',
        number: 566,
      },
      dairyOwner,
      minutesAgo(26 * 60 + 12),
    );

    // 3. Sports-nutrition scale-up → a simple sample request hiding a large project, tier "Stratégique", no human needed
    var sportOwner = owner(
      'kinea-nutrition',
      'Thomas Leroy',
      'cofondateur',
      'thomas@kinea-nutrition.example',
      '21 cours du Médoc, 33300 Bordeaux',
    );
    var sportText =
      'On lance une gamme de whey au chocolat pour sportifs : 2 millions de sachets par an, arôme naturel exigé';
    addRequest(
      'sample',
      {
        text: sportText,
        state: Engine.createState(Engine.analyze(sportText)),
        refId: 'SYN-CH-401',
        project: {
          stage: 'lancement',
          unitsPerYear: 2000000,
          unitId: 'sachet-30g',
          unitGrams: 30,
          horizon: 'moins-3-mois',
        },
      },
      sportOwner,
      minutesAgo(3 * 60 + 10),
    );

    // 4. Large private-label bottler → large order waiting for sales review, tier "Stratégique"
    var bottlerOwner = owner(
      'sources-reunies',
      'Nadia Ferrand',
      'responsable-achats-f',
      'nadia.ferrand@sources-reunies.example',
      'Zone portuaire, bâtiment C, 59000 Lille',
    );
    var bottlerText =
      'Nous produisons déjà des eaux aromatisées pour des marques de distributeur. Il nous faut un arôme citron pour 5 millions de bouteilles de 50 cl par an, pas forcément naturel.';
    var bottlerReq = addRequest(
      'sample',
      {
        text: bottlerText,
        state: Engine.createState(Engine.analyze(bottlerText)),
        refId: 'SYN-AG-211',
        project: {
          stage: 'lancement',
          unitsPerYear: 5000000,
          unitId: 'bouteille-50cl',
          unitGrams: 500,
          horizon: '3-6-mois',
        },
      },
      bottlerOwner,
      minutesAgo(12 * 24 * 60),
    );
    pushStatus(bottlerReq, 'preparation', minutesAgo(11 * 24 * 60));
    pushStatus(bottlerReq, 'expedie', minutesAgo(9 * 24 * 60));
    pushStatus(bottlerReq, 'recu', minutesAgo(7 * 24 * 60));
    bottlerReq.feedbackIds = [0];
    bottlerReq.feedbackAt = minutesAgo(3 * 24 * 60);
    addOrder(
      {
        requestId: bottlerReq.id,
        refId: 'SYN-AG-211',
        qtyKg: 375,
        packKg: 25,
        internalRef: 'ESR-PO-88231',
        number: 570,
      },
      bottlerOwner,
      minutesAgo(38),
    );

    // V3 pipeline clients (Vue Givaudan): ~8 commandes directes, ~5 accompagnées, 2 demandes d'expert in all
    var brasserie = owner(
      'brasserie-quai-nord',
      'Hugo Weber',
      'maitre-brasseur',
      'hugo@brasserie-quai-nord.example',
      '4 quai des Bateliers, 67000 Strasbourg',
    );
    sampleThenOrder(
      brasserie,
      'Une limonade citron vert menthe, façon mojito sans alcool, en canettes',
      { natural: 'exige', target: 'grand-public' },
      'SYN-AG-222',
      {
        stage: 'lancement',
        unitsPerYear: 120000,
        unitId: 'canette-25cl',
        unitGrams: 250,
        horizon: '3-6-mois',
      },
      16,
      {
        kg: 25,
        pack: 25,
        ir: 'BQN-2207',
        n: 559,
        at: daysAgo(7, 14, 5),
        steps: function (o) {
          return [
            ['preparation', plusDays(o.createdAt, 1, 9, 30)],
            ['expediee', plusDays(o.createdAt, 3, 15, 0)],
          ];
        },
      },
    );
    var soda = addOrder(
      {
        refId: 'SYN-AG-213',
        qtyKg: 200,
        packKg: 200,
        internalRef: 'BQN-2190',
        number: 551,
        project: {
          stage: 'production',
          unitsPerYear: 900000,
          unitId: 'canette-25cl',
          unitGrams: 250,
        },
      },
      brasserie,
      daysAgo(18, 11, 40),
    ); // réassort, ≥ seuil → accompagnée
    walk(soda, [
      ['validee', plusDays(soda.createdAt, 0, 16, 10)],
      ['preparation', plusDays(soda.createdAt, 2, 9, 0)],
      ['expediee', plusDays(soda.createdAt, 7, 14, 0)],
      ['livree', daysAgo(4, 10, 30)],
    ]);

    var avena = owner(
      'avena-vegetal',
      'Sophie Le Gall',
      'directrice-rd',
      'sophie.legall@avena-vegetal.example',
      '17 rue de la Mabilais, 35000 Rennes',
    );
    sampleThenOrder(
      avena,
      'Un arôme café caramel naturel pour notre boisson à l’avoine prête à boire',
      { target: 'grand-public' },
      'SYN-CC-721',
      {
        stage: 'lancement',
        unitsPerYear: 400000,
        unitId: 'bouteille-33cl',
        unitGrams: 330,
        horizon: 'moins-3-mois',
      },
      14,
      {
        kg: 25,
        pack: 25,
        ir: 'AV-7781',
        n: 565,
        at: daysAgo(2, 9, 50),
        steps: function (o) {
          return [['preparation', plusDays(o.createdAt, 1, 11, 0)]];
        },
      },
    );
    var cacao = addOrder(
      {
        refId: 'SYN-CH-413',
        qtyKg: 125,
        packKg: 25,
        internalRef: 'AV-7779',
        number: 564,
        project: {
          stage: 'production',
          unitsPerYear: 350000,
          unitId: 'bouteille-33cl',
          unitGrams: 330,
        },
      },
      avena,
      daysAgo(3, 15, 20),
    ); // réassort accompagné, validé
    walk(cacao, [['validee', daysAgo(1, 10, 5)]]);

    var solene = owner(
      'maison-solene',
      'Margaux Fabre',
      'gerante',
      'margaux@maison-solene.example',
      '9 cours Mirabeau, 13100 Aix-en-Provence',
    );
    sampleThenOrder(
      solene,
      'Une verveine douce et naturelle pour nos infusions instantanées',
      { format: 'poudre', target: 'premium' },
      'SYN-MP-803',
      {
        stage: 'production',
        unitsPerYear: 20000,
        unitId: 'sachet-30g',
        unitGrams: 30,
      },
      22,
      {
        kg: 5,
        pack: 5,
        ir: 'MS-118',
        n: 555,
        at: daysAgo(12, 10, 0),
        steps: function (o) {
          return [
            ['preparation', plusDays(o.createdAt, 1, 9, 0)],
            ['expediee', plusDays(o.createdAt, 4, 16, 0)],
            ['livree', daysAgo(3, 11, 0)],
          ];
        },
      },
    );

    var pulpe = owner(
      'pulpe-et-zeste',
      'Karim Belkacem',
      'responsable-achats-m',
      'karim@pulpe-et-zeste.example',
      '28 allée Jean-Jaurès, 31000 Toulouse',
    );
    sampleThenOrder(
      pulpe,
      'Un nectar de mangue bien mûre, sans arôme artificiel',
      { target: 'grand-public' },
      'SYN-TR-511',
      {
        stage: 'production',
        unitsPerYear: 150000,
        unitId: 'bouteille-1l',
        unitGrams: 1000,
      },
      13,
      { kg: 25, pack: 25, ir: 'PZ-5520', n: 567, at: minutesAgo(8 * 60 + 5) },
    );
    sampleThenOrder(
      pulpe,
      'Un soda fraise rhubarbe naturel pour l’été, 300 000 bouteilles de 33 cl',
      { target: 'grand-public' },
      'SYN-FR-125',
      {
        stage: 'lancement',
        unitsPerYear: 300000,
        unitId: 'bouteille-33cl',
        unitGrams: 330,
        horizon: 'moins-3-mois',
      },
      20,
      {
        kg: 300,
        pack: 25,
        ir: 'PZ-5517',
        n: 562,
        at: daysAgo(6, 16, 45),
        steps: function () {
          return [['validee', daysAgo(5, 11, 30), 'conditions', 'remise6']];
        },
      },
    );

    var nectars = owner(
      'nectars-des-alpes',
      'Élodie Chabert',
      'responsable-marketing-f',
      'elodie.chabert@nectars-des-alpes.example',
      '210 rue des Glairons, 38400 Grenoble',
    );
    sampleThenOrder(
      nectars,
      'Un arôme framboise fraîche et naturel pour une eau aromatisée premium',
      {},
      'SYN-FR-111',
      {
        stage: 'lancement',
        unitsPerYear: 250000,
        unitId: 'bouteille-50cl',
        unitGrams: 500,
        horizon: '3-6-mois',
      },
      15,
      {
        kg: 50,
        pack: 25,
        ir: 'NDA-3391',
        n: 563,
        at: daysAgo(4, 9, 10),
        steps: function (o) {
          return [
            ['preparation', plusDays(o.createdAt, 1, 10, 0)],
            ['expediee', plusDays(o.createdAt, 3, 14, 30)],
          ];
        },
      },
    );
    sampleThenOrder(
      nectars,
      'Une mangue naturelle et juteuse pour notre nouveau nectar',
      { format: 'pret-a-boire', target: 'famille' },
      'SYN-TR-511',
      {
        stage: 'lancement',
        unitsPerYear: 1500000,
        unitId: 'bouteille-1l',
        unitGrams: 1000,
        horizon: 'moins-3-mois',
      },
      11,
      {
        kg: 200,
        pack: 25,
        ir: 'NDA-3402',
        n: 568,
        at: minutesAgo(5 * 60 + 12),
      },
    );

    var cidrerie = owner(
      'cidrerie-du-bocage',
      'Paul Lemonnier',
      'directeur-production',
      'paul.lemonnier@cidrerie-du-bocage.example',
      '2 chemin des Pressoirs, 14000 Caen',
    );
    sampleThenOrder(
      cidrerie,
      'Une pomme verte pétillante pour notre cidre sans alcool',
      { natural: 'indifferent', target: 'grand-public' },
      'SYN-VE-613',
      {
        stage: 'production',
        unitsPerYear: 90000,
        unitId: 'bouteille-33cl',
        unitGrams: 330,
      },
      24,
      {
        kg: 25,
        pack: 25,
        ir: 'CB-0098',
        n: 553,
        at: daysAgo(15, 9, 0),
        steps: function (o) {
          return [
            ['preparation', plusDays(o.createdAt, 1, 9, 0)],
            ['expediee', plusDays(o.createdAt, 3, 15, 0)],
            ['livree', daysAgo(10, 10, 0)],
          ];
        },
      },
    );

    var vitalis = owner(
      'vitalis-boissons',
      'Antoine Roche',
      'chef-de-produit',
      'antoine.roche@vitalis-boissons.example',
      '45 boulevard de Paris, 13002 Marseille',
    );
    sampleThenOrder(
      vitalis,
      'Une boisson énergisante citron gingembre, naturelle et sans sucre',
      { target: 'sportifs' },
      'SYN-AG-221',
      {
        stage: 'lancement',
        unitsPerYear: 600000,
        unitId: 'canette-25cl',
        unitGrams: 250,
        horizon: '3-6-mois',
      },
      10,
      { kg: 25, pack: 25, ir: 'VB-1204', n: 569, at: minutesAgo(3 * 60 + 2) },
    );

    var fermente = owner(
      'fermente-et-cie',
      'Nora Haddad',
      'cofondatrice',
      'nora@fermente-et-cie.example',
      '11 rue de la Fontaine-au-Roi, 75011 Paris',
    );
    var komText =
      'Un kombucha au yuzu et au gingembre, peu sucré, pour une gamme premium';
    var kom = addRequest(
      'expert',
      {
        text: komText,
        state: answers(Engine.createState(Engine.analyze(komText)), {
          format: 'pret-a-boire',
          natural: 'exige',
        }),
        project: {
          stage: 'lancement',
          unitsPerYear: 80000,
          unitId: 'bouteille-33cl',
          unitGrams: 330,
          horizon: '3-6-mois',
        },
      },
      fermente,
      minutesAgo(6 * 60 + 40),
    );
    pushStatus(kom, 'prise-en-charge', minutesAgo(4 * 60 + 15));

    db.seq.order = Math.max(db.seq.order || 0, 570);
    seeding = false;
    relocalize(true);
    cache = null;
  }

  /**
   * V4: every label of every record in the current engine language (status, steps, timeline details, titles, assignee labels,
   * product lines, routing reasons, feedback chips, contact roles, expert synthesis). Ids and the client's words are untouched.
   */
  function relocalize(silent) {
    if (!db) return;
    STATUS_CACHE = {};
    var people = [db.account.contact];
    db.requests.forEach(function (req) {
      if (people.indexOf(req.contact) === -1) people.push(req.contact);
      req.title = req.ref ? req.ref.name : ts('expertTitle');
      req.assigneeLabel = Engine.assigneeLabel(req.assignee);
      req.expertFollowLabel = req.followedByExpert
        ? Engine.COPY.expertFollow
        : null;
      req.feedback = (req.feedbackIds || []).map(function (i) {
        return Engine.FEEDBACK_TAGS[i];
      });
      if (req.kind === 'expert') synthesize(req);
      refreshSteps(req);
    });
    db.orders.forEach(function (o) {
      if (people.indexOf(o.contact) === -1) people.push(o.contact);
      o.title = o.ref.name;
      o.productLine = productLine(o.usage || {}, o.ref);
      o.assigneeLabel = Engine.assigneeLabel(o.assignee);
      var r = Engine.route({
        ref: o.ref,
        qtyKg: o.qtyKg,
        packKg: o.packKg,
        thresholdEur: o.routing.thresholdEur,
        today: o.createdAt,
      });
      [
        'reasons',
        'reasonsDetail',
        'clientMessage',
        'promise',
        'primaryReason',
        'primaryRule',
        'primaryKind',
        'suggestion',
      ].forEach(function (k) {
        o.routing[k] = r[k];
      });
      o.promise = o.routing.promise;
      if (o.decision && o.decision.noteKey)
        o.decision.note = ts('notes.' + o.decision.noteKey);
      refreshSteps(o);
    });
    people.forEach(function (c) {
      if (c && c.roleKey) c.role = ts('roles.' + c.roleKey);
    });
    cache = null;
    if (!silent) emit();
  }
  if (typeof Engine.onLang === 'function')
    Engine.onLang(function () {
      relocalize(false);
    });

  /* ---------------------------------------------------------------------- *
   * Pub/sub
   * ---------------------------------------------------------------------- */
  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function unsubscribe() {
      listeners = listeners.filter(function (l) {
        return l !== fn;
      });
    };
  }
  function emit() {
    version++;
    cache = null;
    listeners.slice().forEach(function (fn) {
      try {
        fn(NotaStore);
      } catch {
        /* one failing subscriber must not block the others */
      }
    });
  }

  /* ---------------------------------------------------------------------- *
   * Public API
   * ---------------------------------------------------------------------- */
  function requests() {
    return db.requests.filter(isAccount).sort(byNewest);
  }
  function orders() {
    return db.orders.filter(isAccount).sort(byNewest);
  }

  function createSample(input) {
    var req = addRequest('sample', input || {}, null, null);
    if (req) emit();
    return req;
  }
  function createExpert(input) {
    var req = addRequest('expert', input || {}, null, null);
    emit();
    return req;
  }
  function setFeedback(requestId, tags) {
    var req = findRequest(requestId);
    if (!req) return null;
    var list = Array.isArray(tags) ? tags : [];
    var norm = function (x) {
      return Engine.plain(String(x)).toLowerCase().trim();
    };
    var known = function (i) {
      // a chip label in any language (or the V2 label) → its id
      return ['fr', 'en', 'de', 'es', 'it']
        .map(function (l) {
          return Engine.translationTable
            ? Engine.translationTable(l)['feedback.' + i]
            : null;
        })
        .concat([Engine.FEEDBACK_TAGS[i]])
        .filter(Boolean);
    };
    req.feedbackIds = Engine.FEEDBACK_TAGS.map(function (t, i) {
      return i;
    }).filter(function (i) {
      return list.some(function (x) {
        return (
          known(i).some(function (t) {
            return norm(x) === norm(t);
          }) ||
          (i === 5 && norm(x) === 'je veux un ajustement')
        );
      }); // V2 label still accepted
    });
    req.feedback = req.feedbackIds.map(function (i) {
      return Engine.FEEDBACK_TAGS[i];
    });
    req.feedbackAt = now();
    emit();
    return req;
  }
  /** Demo helper: moves a sample, an expert request or an order to its next status. No-op on a final status. */
  function advance(id) {
    var entity = findRequest(id) || findOrder(id);
    if (!entity) return null;
    var flow = flowOf(entity);
    var idx = flow.indexOf(entity.status);
    if (idx === -1 || idx >= flow.length - 1) return entity;
    var next = flow[idx + 1];
    if (entity.type === 'order' && next === 'validee')
      return salesDecision(entity.id, 'validate');
    pushStatus(entity, next, now());
    if (entity.type === 'order' && next === 'livree') {
      entity.deliveryDate = now();
      entity.deliveryEstimated = false;
    }
    emit();
    return entity;
  }
  function createOrder(input) {
    var order = addOrder(input || {}, null, null);
    if (order) emit();
    return order;
  }
  /** Sales decision on an order waiting for review. Both decisions release the order for the client. */
  function salesDecision(orderId, decision, note) {
    var order = findOrder(orderId);
    if (!order) return null;
    if (
      order.status !== 'revue' ||
      (decision !== 'validate' && decision !== 'conditions')
    )
      return order;
    order.decision = {
      type: decision,
      note: note ? String(note) : '',
      at: now(),
    };
    order.deliveryDate = Engine.addBusinessDays(now(), order.leadDays);
    pushStatus(
      order,
      'validee',
      now(),
      {
        key:
          decision === 'validate' ? 'decision.validate' : 'decision.conditions',
        note: note ? String(note) : null,
      },
      'givaudan',
    );
    emit();
    return order;
  }
  function setThreshold(eur) {
    var v = Number(eur);
    if (
      typeof eur === 'boolean' ||
      eur === null ||
      eur === '' ||
      !isFinite(v) ||
      v < 0
    )
      return db.settings.reviewThresholdEur;
    db.settings.reviewThresholdEur = Math.round(v);
    emit();
    return db.settings.reviewThresholdEur;
  }

  /** One dossier per request (plus one per stand-alone order), most recent activity first. Archived history is not a dossier. */
  function dossiers() {
    if (
      cache &&
      cache.version === version &&
      cache.threshold === db.settings.reviewThresholdEur
    )
      return cache.list;
    var list = db.requests.map(function (req) {
      var linked = req.orderIds.map(findOrder).filter(Boolean);
      var order = linked.length ? linked[linked.length - 1] : null;
      var dos = Engine.buildDossier(req, {
        company: req.company,
        history: historyFor(req.owner, req.orderIds),
        thresholdEur: db.settings.reviewThresholdEur,
        order: order,
        live: isAccount(req),
      });
      dos.verbatimLang = req.verbatimLang || null;
      dos.aiSynthesis = req.aiSynthesis || null; // ADR 0005 : rédigée par Qwen pour l'expert
      return dos;
    });
    db.orders
      .filter(function (o) {
        return !o.requestId && !o.archived;
      })
      .forEach(function (o) {
        // re-order without a new brief
        var pseudo = {
          id: o.id,
          number: o.number,
          kind: 'reorder',
          text: '',
          refId: o.refId,
          project: o.project || {},
          company: o.company,
          contact: o.contact,
          createdAt: o.createdAt,
          status: o.status,
          statusLabel: o.statusLabel,
          timeline: [],
        };
        var dos = Engine.buildDossier(pseudo, {
          company: o.company,
          history: historyFor(o.owner, [o.id]),
          thresholdEur: db.settings.reviewThresholdEur,
          order: o,
          live: isAccount(o),
        });
        dos.verbatimLang = null;
        list.push(dos);
      });
    list.forEach(function (d) {
      var last = d.timeline.length
        ? d.timeline[d.timeline.length - 1].at
        : d.createdAt;
      d.lastActivityAt = last || d.createdAt;
    });
    list.sort(function (a, b) {
      return (
        b.lastActivityAt.getTime() - a.lastActivityAt.getTime() ||
        (a.id < b.id ? 1 : -1)
      );
    });
    cache = {
      version: version,
      threshold: db.settings.reviewThresholdEur,
      list: list,
      pipeline: null,
    };
    return list;
  }

  /** Sales-side status wording (the client sees STATUS labels; the rep sees what to do), in the current language. */
  function salesStatus(status) {
    return tget('sales.' + status) ? ts('sales.' + status) : null;
  }
  function productOf(ref) {
    if (!ref) return null;
    var n = Engine.note(ref.icon);
    return {
      refId: ref.id,
      name: ref.name,
      color: ref.color,
      ink: ref.ink,
      icon: ref.icon,
      iconFallback: n ? n.iconFallback : ref.icon,
    };
  }
  /** QA m10: the flavour an expert request asks for, when no catalogue reference fits (« Banane · hors catalogue »). */
  function requestedFlavour(r) {
    var t = Engine.taste(r.state);
    var fam =
      r.state && r.state.slots && r.state.slots.family
        ? Engine.FAMILY_META[r.state.slots.family]
        : null;
    var name = t.custom || t.label;
    if (!name) return null;
    var cap = String(name).charAt(0).toUpperCase() + String(name).slice(1);
    var n = t.notes.length ? Engine.note(t.notes[0]) : null;
    return {
      refId: null,
      name:
        t.custom && !t.notes.length ? ts('offCatalogue', { name: cap }) : cap,
      color: n ? n.color : fam ? fam.color : '#C9C2B4',
      ink: n ? n.ink : fam ? fam.ink : '#0B1215',
      icon: n ? n.icon : fam ? fam.icon : 'drop',
      iconFallback: n ? n.iconFallback : fam ? fam.icon : 'drop',
      custom: !!(t.custom && !t.notes.length),
    };
  }
  function row(base, entity, d) {
    base.dossierId = d ? d.id : null;
    base.client = {
      name: entity.company.name,
      city: entity.company.city,
      companyId: entity.company.id,
    };
    base.contact = { name: entity.contact.name, role: entity.contact.role };
    base.tier = d ? d.potential.tier : null;
    base.tierLabel = d ? d.potential.tierLabel : null;
    base.receivedAt = entity.createdAt;
    base.updatedAt = entity.updatedAt || entity.createdAt;
    base.live = isAccount(entity);
    base.createdInSession = !entity.seeded;
    return base;
  }
  /**
   * The sales pipeline (Vue Givaudan): every non-archived order (any client) and every expert request, newest activity first.
   * lane 'directe' = confirmed with no human, 'accompagnee' = routed to a rep; expert requests are kind 'expert' (lane 'accompagnee').
   */
  /* V6.5 — the sales view reads every order under the CURRENT approval threshold: the amount rule follows the slider
     (orders move between « directes » and « accompagnées » as it moves); the other rules (pack, minimum, quantity)
     stay as they were decided. Nothing is rewritten in the record. */
  function laneUnderRule(o) {
    var rules = (o.routing && o.routing.rules) || [];
    var other = rules.some(function (r) {
      return r !== 'montant-seuil' && r !== 'standard';
    });
    if (other) return 'accompagnee';
    var amount = Number(
      o.amountEur != null ? o.amountEur : o.routing && o.routing.amountEur,
    );
    if (!isFinite(amount))
      return o.mode === 'review' ? 'accompagnee' : 'directe';
    return amount >= db.settings.reviewThresholdEur ? 'accompagnee' : 'directe';
  }
  function pipeline() {
    var ds = dossiers();
    if (cache.pipeline) return cache.pipeline;
    var byRequest = {};
    ds.forEach(function (d) {
      if (d.requestId) byRequest[d.requestId] = d;
    });
    var rows = [];
    db.orders
      .filter(function (o) {
        return !o.archived;
      })
      .forEach(function (o) {
        var d = byRequest[o.requestId || o.id] || null;
        var lane = laneUnderRule(o);
        // V6.5 — a pending order that the current threshold now lets through shows as direct, without changing its record
        var cleared = o.status === 'revue' && lane === 'directe';
        var conditions =
          o.decision &&
          o.decision.type === 'conditions' &&
          o.status === 'validee';
        rows.push(
          row(
            {
              id: o.id,
              orderId: o.id,
              requestId: o.requestId,
              number: o.number,
              kind: 'commande',
              lane: lane,
              laneLabel: Engine.LABELS.lane[lane],
              segment: lane === 'directe' ? 'directes' : 'accompagnees',
              product: productOf(o.ref),
              qtyKg: o.qtyKg,
              amountEur: o.amountEur,
              status: o.status,
              statusLabel: cleared
                ? ts('sales.ruleDirect')
                : conditions
                  ? ts('sales.conditions')
                  : salesStatus(o.status) || o.statusLabel,
              clientStatusLabel: o.statusLabel,
              needsAction: o.status === 'revue' && !cleared,
              actionLabel:
                o.status === 'revue' && !cleared ? ts('sales.toApprove') : null,
              assignee: o.assignee || null,
              decision: o.decision
                ? {
                    type: o.decision.type,
                    note: o.decision.note,
                    at: o.decision.at,
                  }
                : null,
              reorder: !o.requestId,
            },
            o,
            d,
          ),
        );
      });
    db.requests
      .filter(function (r) {
        return r.kind === 'expert';
      })
      .forEach(function (r) {
        var d = byRequest[r.id] || null;
        var refId =
          r.synthesis &&
          r.synthesis.consideredRefIds &&
          r.synthesis.consideredRefIds[0];
        rows.push(
          row(
            {
              id: r.id,
              orderId: null,
              requestId: r.id,
              number: r.number,
              kind: 'expert',
              lane: 'accompagnee',
              laneLabel: Engine.LABELS.lane.expert,
              segment: 'experts',
              product: refId
                ? productOf(Engine.getRef(refId))
                : requestedFlavour(r),
              qtyKg: null,
              amountEur: null,
              status: r.status,
              statusLabel: salesStatus(r.status) || r.statusLabel,
              clientStatusLabel: r.statusLabel,
              needsAction: false,
              actionLabel:
                r.status === 'transmise' ? ts('sales.toPickUp') : null,
              verbatimLang: r.verbatimLang || null,
              assignee: r.assignee || null,
              decision: null,
              reorder: false,
            },
            r,
            d,
          ),
        );
      });
    rows.sort(function (a, b) {
      return (
        b.updatedAt.getTime() - a.updatedAt.getTime() || (a.id < b.id ? 1 : -1)
      );
    });
    cache.pipeline = rows;
    return rows;
  }

  function kpis() {
    var list = dossiers();
    var auto = list.filter(function (d) {
      return d.routing.mode === 'auto';
    }).length;
    var pending = list.filter(function (d) {
      return d.routing.mode === 'review' && d.routing.status === 'pending';
    }).length;
    var potential = list.reduce(function (sum, d) {
      return sum + (d.volume.eurPerYear || 0);
    }, 0);
    var rows = pipeline().filter(function (r) {
      return r.kind === 'commande';
    });
    var dir = rows.filter(function (r) {
        return r.lane === 'directe';
      }),
      acc = rows.filter(function (r) {
        return r.lane === 'accompagnee';
      });
    var sum = function (l) {
      return (
        Math.round(
          l.reduce(function (t, r) {
            return t + (r.amountEur || 0);
          }, 0) * 100,
        ) / 100
      );
    };
    return {
      received: list.length,
      autoRate: list.length ? auto / list.length : 0, // fraction 0..1
      autoRatePct: list.length ? Math.round((100 * auto) / list.length) : 0,
      autoCount: auto,
      pendingReview: pending,
      potentialEurPerYear: Math.round(potential),
      // V3 (orders of the pipeline)
      directes: { count: dir.length, amountEur: sum(dir) },
      accompagnees: {
        count: acc.length,
        amountEur: sum(acc),
        pending: acc.filter(function (r) {
          return r.needsAction;
        }).length,
      },
      experts: {
        count: pipeline().filter(function (r) {
          return r.kind === 'expert';
        }).length,
      },
      directRatePct: rows.length
        ? Math.round((100 * dir.length) / rows.length)
        : 0,
    };
  }

  /** Re-assigns an order (or an expert request) to a rep of NotaEngine.REPS. Returns the record, or null. */
  function assign(id, repId) {
    var entity = findOrder(id) || findRequest(id);
    var rep = Engine.rep(repId && repId.id ? repId.id : repId);
    if (!entity || !rep) return null;
    if (entity.assignee && entity.assignee.id === rep.id) return entity;
    entity.assignee = rep;
    entity.assigneeLabel = Engine.assigneeLabel(rep);
    refreshSteps(entity);
    emit();
    return entity;
  }

  /* ---------------------------------------------------------------------- *
   * Persistance (ADR 0005) : l'API garde l'état dans PostgreSQL et le front s'y synchronise.
   * Les fiches du catalogue et les entreprises sont remplacées par leur identifiant à l'export et
   * retrouvées dans le moteur à l'import ; les dates voyagent en ISO 8601.
   * ---------------------------------------------------------------------- */
  var ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
  function exportState() {
    return JSON.parse(
      JSON.stringify(db, function (key, value) {
        if (
          value &&
          typeof value === 'object' &&
          typeof value.id === 'string'
        ) {
          if (Engine.getRef(value.id) === value) return { $ref: value.id };
          if (company(value.id) === value) return { $company: value.id };
        }
        return value;
      }),
    );
  }
  function importState(snapshot) {
    if (
      !snapshot ||
      !Array.isArray(snapshot.requests) ||
      !Array.isArray(snapshot.orders) ||
      !snapshot.account
    )
      return false;
    db = JSON.parse(JSON.stringify(snapshot), function (key, value) {
      if (typeof value === 'string' && ISO_DATE.test(value))
        return new Date(value);
      if (value && typeof value === 'object') {
        if (typeof value.$ref === 'string')
          return Engine.getRef(value.$ref) || null;
        if (typeof value.$company === 'string')
          return company(value.$company) || { id: value.$company };
      }
      return value;
    });
    db.seq = db.seq || {};
    relocalize(true);
    cache = null;
    emit();
    return true;
  }

  var NotaStore = {
    FLOWS: FLOWS,
    get account() {
      return db.account;
    },
    get settings() {
      return db.settings;
    },
    subscribe: subscribe,
    emit: emit,
    requests: requests,
    orders: orders,
    createSample: createSample,
    createExpert: createExpert,
    setFeedback: setFeedback,
    advance: advance,
    createOrder: createOrder,
    salesDecision: salesDecision,
    setThreshold: setThreshold,
    dossiers: dossiers,
    kpis: kpis,
    // V3
    pipeline: pipeline,
    assign: assign,
    get REPS() {
      return Engine.REPS;
    },
    // additions
    request: findRequestPublic,
    order: findOrderPublic,
    dossier: dossierById,
    history: function (companyId) {
      return historyFor(companyId || db.account.company.id, null);
    },
    version: function () {
      return version;
    },
    reset: function () {
      seed();
      emit();
    },
    // V4
    relocalize: function () {
      relocalize(false);
    },
    translationKeys: storeKeys,
    exportState: exportState,
    importState: importState,
  };
  Object.defineProperty(NotaStore, 'STATUS', {
    get: function () {
      return statusTable();
    },
    enumerable: true,
  });
  Object.defineProperty(NotaStore, 'FEEDBACK_TAGS', {
    get: function () {
      return Engine.FEEDBACK_TAGS;
    },
    enumerable: true,
  });
  function findRequestPublic(id) {
    return findRequest(id);
  }
  function findOrderPublic(id) {
    return findOrder(id);
  }
  function dossierById(id) {
    return (
      dossiers().filter(function (d) {
        return d.id === id || d.requestId === id;
      })[0] || null
    );
  }

  seed();

  root.NotaStore = NotaStore;
})(typeof window !== 'undefined' ? window : globalThis);
