/* src/app.js */
/* Nota V3 — client application (what Julien sees).
   Architecture: one in-memory `state`, one `go(view)` that repaints <main id="c-screen"> inside NotaMotion.transition(),
   click/input/keydown delegation on `data-act` / `data-in`, and small in-place painters for the live parts
   (composer understanding, history sheet, analysis card, volume read-out, routing banner) so they animate instead of
   re-rendering. Every V3 engine / motion function is feature-detected: the journey never breaks on a missing piece. */
(function () {
  'use strict';

  var E = window.NotaEngine;
  var Store = window.NotaStore;
  // ADR 0005 : le modèle Qwen, via l'API (web/src/api.ts). Absent = lecture par règles, signalée.
  var AI = window.NotaAI || null;
  var RM = window.NotaMotion || {};
  var $screen = document.getElementById('c-screen');
  var $client = document.getElementById('view-client');
  var $sales = document.getElementById('view-givaudan');
  var $main = document.querySelector('.c-main');
  if (!$screen || !E || !Store) return;

  /* ───────────────────────── Text + number helpers (French typography) ───────────────────────── */
  var NB = ' '; // no-break space: numbers + units
  var NN = ' '; // narrow no-break space: before ? ! ; : and inside « »
  /* ───────────────────────── Language & region (V4) ─────────────────────────
     Every visible string of the client app lives in STR: key → [fr, en, de, es, it] (a [one, other] pair for plurals).
     The table is registered with NotaI18n ('app' namespace) and resolved here; NotaI18n owns the region / language,
     its listeners and the formatters. A minimal local fallback keeps the page alive if the module is late. */
  var LANGS = ['fr', 'en', 'de', 'es', 'it'];
  var STR = {
    /* shell */
    'doc.title': [
      'Nota · Commande d’arômes',
      'Nota · Flavour ordering',
      'Nota · Aromen bestellen',
      'Nota · Pedidos de aromas',
      'Nota · Ordini di aromi',
    ],
    skip: [
      'Aller au contenu',
      'Skip to content',
      'Zum Inhalt springen',
      'Ir al contenido',
      'Vai al contenuto',
    ],
    'side.aria': [
      'Navigation principale',
      'Main navigation',
      'Hauptnavigation',
      'Navegación principal',
      'Navigazione principale',
    ],
    'brand.aria': [
      'Nota, plateforme de commande d’arômes : retour à l’accueil',
      'Nota, flavour ordering platform: back to home',
      'Nota, Bestellplattform für Aromen: zur Startseite',
      'Nota, plataforma de pedidos de aromas: volver al inicio',
      'Nota, piattaforma per ordinare aromi: torna alla home',
    ],
    'brand.sub': [
      'Plateforme de commande d’arômes',
      'Flavour ordering platform',
      'Plattform für Aromabestellungen',
      'Plataforma de pedidos de aromas',
      'Piattaforma per ordinare aromi',
    ],
    'nav.aria': ['Sections', 'Sections', 'Bereiche', 'Secciones', 'Sezioni'],
    'nav.home': ['Accueil', 'Home', 'Start', 'Inicio', 'Home'],
    'nav.new': [
      'Nouvelle demande',
      'New request',
      'Neue Anfrage',
      'Nueva solicitud',
      'Nuova richiesta',
    ],
    'nav.list': [
      'Mes demandes',
      'My requests',
      'Meine Anfragen',
      'Mis solicitudes',
      'Le mie richieste',
    ],
    'backstage.k': [
      'Coulisses',
      'Behind the scenes',
      'Hinter den Kulissen',
      'Entre bastidores',
      'Dietro le quinte',
    ],
    'backstage.v': [
      'Vue Givaudan',
      'Givaudan view',
      'Givaudan-Ansicht',
      'Vista Givaudan',
      'Vista Givaudan',
    ],
    proto: [
      'Prototype étudiant · Givaudan AI Challenge 2026 · données fictives',
      'Student prototype · Givaudan AI Challenge 2026 · fictional data',
      'Studentischer Prototyp · Givaudan AI Challenge 2026 · fiktive Daten',
      'Prototipo de estudiantes · Givaudan AI Challenge 2026 · datos ficticios',
      'Prototipo studentesco · Givaudan AI Challenge 2026 · dati fittizi',
    ],
    'err.screen': [
      'Cet écran n’a pas pu s’afficher.',
      'This screen could not be displayed.',
      'Diese Ansicht konnte nicht angezeigt werden.',
      'No se ha podido mostrar esta pantalla.',
      'Non è stato possibile mostrare questa schermata.',
    ],
    'common.backHome': [
      'Retour à l’accueil',
      'Back to home',
      'Zurück zur Startseite',
      'Volver al inicio',
      'Torna alla home',
    ],
    'common.back': ['Retour', 'Back', 'Zurück', 'Volver', 'Indietro'],
    'common.edit': ['Modifier', 'Edit', 'Bearbeiten', 'Editar', 'Modifica'],
    'common.change': ['Changer', 'Change', 'Ändern', 'Cambiar', 'Cambia'],
    'common.optional': [
      'facultatif',
      'optional',
      'optional',
      'opcional',
      'facoltativo',
    ],
    'common.cancel': ['Annuler', 'Cancel', 'Abbrechen', 'Cancelar', 'Annulla'],
    'common.confirm': [
      'Valider',
      'Confirm',
      'Bestätigen',
      'Confirmar',
      'Conferma',
    ],
    'common.close': ['Fermer', 'Close', 'Schließen', 'Cerrar', 'Chiudi'],
    'common.example': [
      'Ex. : {x}',
      'e.g. {x}',
      'z. B. {x}',
      'Ej.: {x}',
      'Es.: {x}',
    ],
    'common.tbd': [
      'À préciser',
      'To be confirmed',
      'Noch offen',
      'Por precisar',
      'Da precisare',
    ],
    'sales.title': [
      'Cette vue n’est pas chargée dans cet aperçu',
      'This view isn’t loaded in this preview',
      'Diese Ansicht ist in dieser Vorschau nicht geladen',
      'Esta vista no está cargada en esta vista previa',
      'Questa vista non è caricata in questa anteprima',
    ],
    'sales.body': [
      'La simulation de ce que reçoit l’équipe commerciale est livrée séparément. Le parcours client reste complet.',
      'The simulation of what the sales team receives ships separately. The client journey remains complete.',
      'Die Simulation dessen, was das Vertriebsteam erhält, wird separat geliefert. Der Kundenpfad bleibt vollständig.',
      'La simulación de lo que recibe el equipo comercial se entrega por separado. El recorrido del cliente sigue completo.',
      'La simulazione di ciò che riceve il team commerciale è fornita a parte. Il percorso cliente resta completo.',
    ],
    'sales.back': [
      'Revenir à l’espace client',
      'Back to the client space',
      'Zurück zum Kundenbereich',
      'Volver al espacio de cliente',
      'Torna all’area clienti',
    ],
    /* keys (hints) */
    'key.enter': ['Entrée', 'Enter', 'Eingabe', 'Intro', 'Invio'],
    'key.shift': ['Maj', 'Shift', 'Umschalt', 'Mayús', 'Maiusc'],
    'key.esc': ['Échap', 'Esc', 'Esc', 'Esc', 'Esc'],
    'hint.continue': [
      '{enter} pour continuer · {shift} + {enter} pour aller à la ligne',
      '{enter} to continue · {shift} + {enter} for a new line',
      '{enter} zum Fortfahren · {shift} + {enter} für eine neue Zeile',
      '{enter} para continuar · {shift} + {enter} para nueva línea',
      '{enter} per continuare · {shift} + {enter} per andare a capo',
    ],
    'hint.send': [
      '{enter} pour envoyer · {shift} + {enter} pour aller à la ligne',
      '{enter} to send · {shift} + {enter} for a new line',
      '{enter} zum Senden · {shift} + {enter} für eine neue Zeile',
      '{enter} para enviar · {shift} + {enter} para nueva línea',
      '{enter} per inviare · {shift} + {enter} per andare a capo',
    ],
    'hint.sheet': [
      '{up} {down} pour choisir · {enter} pour valider',
      '{up} {down} to choose · {enter} to confirm',
      '{up} {down} zum Auswählen · {enter} zum Bestätigen',
      '{up} {down} para elegir · {enter} para confirmar',
      '{up} {down} per scegliere · {enter} per confermare',
    ],
    'hint.region': [
      '{up} {down} pour parcourir · {enter} pour choisir · {esc} pour fermer',
      '{up} {down} to browse · {enter} to choose · {esc} to close',
      '{up} {down} zum Blättern · {enter} zum Auswählen · {esc} zum Schließen',
      '{up} {down} para recorrer · {enter} para elegir · {esc} para cerrar',
      '{up} {down} per scorrere · {enter} per scegliere · {esc} per chiudere',
    ],
    /* region selector */
    'region.title': [
      'Pays et langue',
      'Country and language',
      'Land und Sprache',
      'País e idioma',
      'Paese e lingua',
    ],
    'region.btn': [
      'Pays et langue : {country}, {lang}. Modifier',
      'Country and language: {country}, {lang}. Change',
      'Land und Sprache: {country}, {lang}. Ändern',
      'País e idioma: {country}, {lang}. Cambiar',
      'Paese e lingua: {country}, {lang}. Cambia',
    ],
    'region.search': [
      'Rechercher un pays ou une langue',
      'Search for a country or language',
      'Land oder Sprache suchen',
      'Buscar un país o un idioma',
      'Cerca un paese o una lingua',
    ],
    'region.none': [
      'Aucun pays ne correspond.',
      'No matching country.',
      'Kein passendes Land.',
      'Ningún país coincide.',
      'Nessun paese corrisponde.',
    ],
    'region.note': [
      'La langue s’applique à toute l’interface. Le pays règle les tendances, les dates et les nombres.',
      'Language applies to the whole interface. Country sets trends, dates and numbers.',
      'Die Sprache gilt für die gesamte Oberfläche. Das Land bestimmt Trends, Datums- und Zahlenformate.',
      'El idioma se aplica a toda la interfaz. El país define las tendencias, las fechas y los números.',
      'La lingua vale per tutta l’interfaccia. Il paese imposta tendenze, date e numeri.',
    ],
    'region.toast': [
      '{country} · tendances et formats mis à jour',
      '{country} · trends and formats updated',
      '{country} · Trends und Formate aktualisiert',
      '{country} · tendencias y formatos actualizados',
      '{country} · tendenze e formati aggiornati',
    ],
    'region.current': [
      'sélectionné',
      'selected',
      'ausgewählt',
      'seleccionado',
      'selezionato',
    ],
    'country.FR': ['France', 'France', 'Frankreich', 'Francia', 'Francia'],
    'country.BE': ['Belgique', 'Belgium', 'Belgien', 'Bélgica', 'Belgio'],
    'country.CH': ['Suisse', 'Switzerland', 'Schweiz', 'Suiza', 'Svizzera'],
    'country.CA': ['Canada', 'Canada', 'Kanada', 'Canadá', 'Canada'],
    'country.GB': [
      'Royaume-Uni',
      'United Kingdom',
      'Vereinigtes Königreich',
      'Reino Unido',
      'Regno Unito',
    ],
    'country.US': [
      'États-Unis',
      'United States',
      'Vereinigte Staaten',
      'Estados Unidos',
      'Stati Uniti',
    ],
    'country.DE': [
      'Allemagne',
      'Germany',
      'Deutschland',
      'Alemania',
      'Germania',
    ],
    'country.AT': ['Autriche', 'Austria', 'Österreich', 'Austria', 'Austria'],
    'country.ES': ['Espagne', 'Spain', 'Spanien', 'España', 'Spagna'],
    'country.MX': ['Mexique', 'Mexico', 'Mexiko', 'México', 'Messico'],
    'country.IT': ['Italie', 'Italy', 'Italien', 'Italia', 'Italia'],
    'lang.fr': ['Français', 'French', 'Französisch', 'Francés', 'Francese'],
    'lang.en': ['Anglais', 'English', 'Englisch', 'Inglés', 'Inglese'],
    'lang.de': ['Allemand', 'German', 'Deutsch', 'Alemán', 'Tedesco'],
    'lang.es': ['Espagnol', 'Spanish', 'Spanisch', 'Español', 'Spagnolo'],
    'lang.it': ['Italien', 'Italian', 'Italienisch', 'Italiano', 'Italiano'],
    /* formats */
    no: ['n° {n}', 'No. {n}', 'Nr. {n}', 'n.º {n}', 'n. {n}'],
    'money.net': [
      '{amount} HT',
      '{amount} excl. VAT',
      '{amount} netto',
      '{amount} sin IVA',
      '{amount} IVA esclusa',
    ],
    'money.perKg': [
      '{price}/kg',
      '{price}/kg',
      '{price}/kg',
      '{price}/kg',
      '{price}/kg',
    ],
    'money.perKgNet': [
      '{price}/kg HT',
      '{price}/kg excl. VAT',
      '{price}/kg netto',
      '{price}/kg sin IVA',
      '{price}/kg IVA esclusa',
    ],
    days: [
      ['{n} jour', '{n} jours'],
      ['{n} day', '{n} days'],
      ['{n} Tag', '{n} Tage'],
      ['{n} día', '{n} días'],
      ['{n} giorno', '{n} giorni'],
    ],
    'days.business': [
      ['{n} jour ouvré', '{n} jours ouvrés'],
      ['{n} business day', '{n} business days'],
      ['{n} Werktag', '{n} Werktage'],
      ['{n} día laborable', '{n} días laborables'],
      ['{n} giorno lavorativo', '{n} giorni lavorativi'],
    ],
    'days.within': [
      'sous {n} j',
      'within {n} days',
      'innerhalb von {n} Tagen',
      'en {n} días',
      'entro {n} giorni',
    ],
    'perYear.short': ['{v}/an', '{v}/year', '{v}/Jahr', '{v}/año', '{v}/anno'],
    /* stepper */
    'step.1': ['Besoin', 'Need', 'Bedarf', 'Necesidad', 'Esigenza'],
    'step.2': ['Précisions', 'Details', 'Details', 'Detalles', 'Dettagli'],
    'step.3': [
      'Propositions',
      'Proposals',
      'Vorschläge',
      'Propuestas',
      'Proposte',
    ],
    'step.4': ['Demande', 'Request', 'Anfrage', 'Solicitud', 'Richiesta'],
    'step.prev': [
      'Étape précédente',
      'Previous step',
      'Vorheriger Schritt',
      'Paso anterior',
      'Passaggio precedente',
    ],
    'step.list': [
      'Étapes de la demande',
      'Request steps',
      'Schritte der Anfrage',
      'Pasos de la solicitud',
      'Passaggi della richiesta',
    ],
    'step.back': [
      'Revenir à l’étape {n}, {name}',
      'Back to step {n}, {name}',
      'Zurück zu Schritt {n}, {name}',
      'Volver al paso {n}, {name}',
      'Torna al passaggio {n}, {name}',
    ],
    'step.quit': ['Quitter', 'Exit', 'Beenden', 'Salir', 'Esci'],
    'step.quitAria': [
      'Quitter la demande',
      'Leave this request',
      'Anfrage verlassen',
      'Salir de la solicitud',
      'Esci dalla richiesta',
    ],
    'step.of': [
      'Étape {n} sur {total}',
      'Step {n} of {total}',
      'Schritt {n} von {total}',
      'Paso {n} de {total}',
      'Passaggio {n} di {total}',
    ],
    /* items, lanes, reps */
    'item.request': ['Demande', 'Request', 'Anfrage', 'Solicitud', 'Richiesta'],
    'item.sample': ['Échantillon', 'Sample', 'Muster', 'Muestra', 'Campione'],
    'item.order': [
      'Commande {no}',
      'Order {no}',
      'Bestellung {no}',
      'Pedido {no}',
      'Ordine {no}',
    ],
    follow: [
      'Un expert Givaudan suit votre projet',
      'A Givaudan expert is following your project',
      'Ein Givaudan-Experte begleitet Ihr Projekt',
      'Un experto de Givaudan sigue su proyecto',
      'Un esperto Givaudan segue il Suo progetto',
    ],
    'lane.auto': [
      'Commande directe',
      'Direct order',
      'Direktbestellung',
      'Pedido directo',
      'Ordine diretto',
    ],
    'lane.auto.sub': [
      'Confirmée sans intervention',
      'Confirmed automatically',
      'Ohne Rückfrage bestätigt',
      'Confirmado sin intervención',
      'Confermato senza intervento',
    ],
    'lane.review': [
      'Commande accompagnée',
      'Assisted order',
      'Begleitete Bestellung',
      'Pedido acompañado',
      'Ordine assistito',
    ],
    'lane.review.sub': [
      'Assignée à un commercial',
      'Assigned to a sales rep',
      'Vom Vertrieb betreut',
      'Asignado a un comercial',
      'Affidato a un commerciale',
    ],
    'lane.expert': [
      'Demande d’expert',
      'Expert request',
      'Expertenanfrage',
      'Consulta a un experto',
      'Richiesta all’esperto',
    ],
    'lane.expert.sub': [
      'Assignée à un expert application',
      'Assigned to an application expert',
      'Von der Anwendungsberatung betreut',
      'Asignada a un experto en aplicación',
      'Affidata a un esperto applicativo',
    ],
    'rep.expertF': [
      'Votre experte application',
      'Your application expert',
      'Ihre Anwendungsexpertin',
      'Su experta en aplicación',
      'La Sua esperta applicativa',
    ],
    'rep.expertM': [
      'Votre expert application',
      'Your application expert',
      'Ihr Anwendungsexperte',
      'Su experto en aplicación',
      'Il Suo esperto applicativo',
    ],
    'rep.salesF': [
      'Votre commerciale',
      'Your sales representative',
      'Ihre Kundenberaterin',
      'Su comercial',
      'La Sua commerciale',
    ],
    'rep.salesM': [
      'Votre commercial',
      'Your sales representative',
      'Ihr Kundenberater',
      'Su comercial',
      'Il Suo commerciale',
    ],
    'rep.yoursM': [
      'votre commercial',
      'your sales rep',
      'Ihren Kundenberater',
      'su comercial',
      'il Suo commerciale',
    ],
    /* statuses (client wording, by flow) */
    'st.sample.envoyee': [
      'Demande envoyée',
      'Request sent',
      'Anfrage gesendet',
      'Solicitud enviada',
      'Richiesta inviata',
    ],
    'st.sample.preparation': [
      'En préparation',
      'In preparation',
      'In Vorbereitung',
      'En preparación',
      'In preparazione',
    ],
    'st.sample.expedie': [
      'Expédié',
      'Shipped',
      'Versandt',
      'Enviada',
      'Spedito',
    ],
    'st.sample.recu': ['Reçu', 'Received', 'Erhalten', 'Recibida', 'Ricevuto'],
    'st.expert.transmise': [
      'Transmise à un expert',
      'Sent to an expert',
      'An einen Experten übermittelt',
      'Enviada a un experto',
      'Inviata a un esperto',
    ],
    'st.expert.prise-en-charge': [
      'Prise en charge',
      'In progress',
      'In Bearbeitung',
      'En curso',
      'Presa in carico',
    ],
    'st.expert.repondue': [
      'Réponse envoyée',
      'Answer sent',
      'Antwort gesendet',
      'Respuesta enviada',
      'Risposta inviata',
    ],
    'st.order.confirmee': [
      'Commande confirmée',
      'Order confirmed',
      'Bestellung bestätigt',
      'Pedido confirmado',
      'Ordine confermato',
    ],
    'st.order.revue': [
      'En revue commerciale',
      'In sales review',
      'In Prüfung beim Vertrieb',
      'En revisión comercial',
      'In revisione commerciale',
    ],
    'st.order.validee': [
      'Validée par votre commercial',
      'Approved by your sales rep',
      'Von Ihrem Kundenberater freigegeben',
      'Aprobado por su comercial',
      'Approvato dal Suo commerciale',
    ],
    'st.order.validee.f': [
      'Validée par votre commerciale',
      'Approved by your sales rep',
      'Von Ihrer Kundenberaterin freigegeben',
      'Aprobado por su comercial',
      'Approvato dalla Sua commerciale',
    ],
    'st.order.preparation': [
      'En préparation',
      'In preparation',
      'In Vorbereitung',
      'En preparación',
      'In preparazione',
    ],
    'st.order.expediee': [
      'Expédiée',
      'Shipped',
      'Versandt',
      'Enviado',
      'Spedito',
    ],
    'st.order.livree': [
      'Livrée',
      'Delivered',
      'Geliefert',
      'Entregado',
      'Consegnato',
    ],
    'st.order.conditions': [
      'Conditions proposées',
      'Terms proposed',
      'Konditionen angeboten',
      'Condiciones propuestas',
      'Condizioni proposte',
    ],
    'sd.sample.envoyee': [
      'Givaudan a reçu votre demande d’échantillon.',
      'Givaudan has received your sample request.',
      'Givaudan hat Ihre Musteranfrage erhalten.',
      'Givaudan ha recibido su solicitud de muestra.',
      'Givaudan ha ricevuto la Sua richiesta di campione.',
    ],
    'sd.sample.preparation': [
      'Le laboratoire prépare votre échantillon.',
      'The lab is preparing your sample.',
      'Das Labor bereitet Ihr Muster vor.',
      'El laboratorio está preparando su muestra.',
      'Il laboratorio sta preparando il Suo campione.',
    ],
    'sd.sample.expedie': [
      'Votre échantillon est en route.',
      'Your sample is on its way.',
      'Ihr Muster ist unterwegs.',
      'Su muestra está en camino.',
      'Il Suo campione è in viaggio.',
    ],
    'sd.sample.recu': [
      'Testez-le et donnez votre avis.',
      'Test it and share your feedback.',
      'Testen Sie es und geben Sie uns Ihr Feedback.',
      'Pruébela y denos su opinión.',
      'Lo provi e ci dia il Suo parere.',
    ],
    'sd.expert.transmise': [
      'Un expert Givaudan a reçu votre demande avec sa synthèse.',
      'A Givaudan expert has received your request and its summary.',
      'Ein Givaudan-Experte hat Ihre Anfrage samt Zusammenfassung erhalten.',
      'Un experto de Givaudan ha recibido su solicitud con el resumen.',
      'Un esperto Givaudan ha ricevuto la Sua richiesta con la sintesi.',
    ],
    'sd.expert.prise-en-charge': [
      'Un expert étudie votre demande.',
      'An expert is reviewing your request.',
      'Ein Experte prüft Ihre Anfrage.',
      'Un experto está estudiando su solicitud.',
      'Un esperto sta esaminando la Sua richiesta.',
    ],
    'sd.expert.repondue': [
      'L’expert vous a répondu.',
      'The expert has replied.',
      'Der Experte hat Ihnen geantwortet.',
      'El experto le ha respondido.',
      'L’esperto Le ha risposto.',
    ],
    'sd.order.confirmee': [
      'Confirmée immédiatement au tarif catalogue.',
      'Confirmed instantly at list price.',
      'Sofort zum Listenpreis bestätigt.',
      'Confirmado al instante a precio de catálogo.',
      'Confermato subito al prezzo di listino.',
    ],
    'sd.order.revue': [
      'Transmise à l’équipe commerciale Givaudan avec le dossier complet. Réponse sous 24 h ouvrées.',
      'Sent to the Givaudan sales team with the complete file. Reply within one business day.',
      'Mit den vollständigen Unterlagen an den Givaudan-Vertrieb übermittelt. Antwort innerhalb eines Werktags.',
      'Enviado al equipo comercial de Givaudan con el expediente completo. Respuesta en 24 h laborables.',
      'Trasmesso al team commerciale Givaudan con il dossier completo. Risposta entro 24 ore lavorative.',
    ],
    'sd.order.validee': [
      'Prix et planning confirmés par votre commercial.',
      'Price and schedule confirmed by your sales rep.',
      'Preis und Termine von Ihrem Kundenberater bestätigt.',
      'Precio y plazos confirmados por su comercial.',
      'Prezzo e tempi confermati dal Suo commerciale.',
    ],
    'sd.order.preparation': [
      'Votre commande est en cours de préparation.',
      'Your order is being prepared.',
      'Ihre Bestellung wird vorbereitet.',
      'Su pedido se está preparando.',
      'Il Suo ordine è in preparazione.',
    ],
    'sd.order.expediee': [
      'Votre commande est en route.',
      'Your order is on its way.',
      'Ihre Bestellung ist unterwegs.',
      'Su pedido está en camino.',
      'Il Suo ordine è in viaggio.',
    ],
    'sd.order.livree': [
      'Votre commande est arrivée.',
      'Your order has arrived.',
      'Ihre Bestellung ist angekommen.',
      'Su pedido ha llegado.',
      'Il Suo ordine è arrivato.',
    ],
    'short.confirmee': [
      'Confirmée',
      'Confirmed',
      'Bestätigt',
      'Confirmado',
      'Confermato',
    ],
    'short.preparation': [
      'Préparation',
      'Preparation',
      'Vorbereitung',
      'Preparación',
      'Preparazione',
    ],
    'short.expediee': ['Expédiée', 'Shipped', 'Versandt', 'Enviado', 'Spedito'],
    'short.livree': [
      'Livrée',
      'Delivered',
      'Geliefert',
      'Entregado',
      'Consegnato',
    ],
    'short.revue': [
      'En revue',
      'In review',
      'In Prüfung',
      'En revisión',
      'In revisione',
    ],
    'short.validee': [
      'Validée',
      'Approved',
      'Freigegeben',
      'Aprobado',
      'Approvato',
    ],
    'short.conditions': [
      'Conditions',
      'Terms',
      'Konditionen',
      'Condiciones',
      'Condizioni',
    ],
    'short.envoyee': ['Envoyée', 'Sent', 'Gesendet', 'Enviada', 'Inviata'],
    'short.expedie': ['Expédié', 'Shipped', 'Versandt', 'Enviada', 'Spedito'],
    'short.recu': ['Reçu', 'Received', 'Erhalten', 'Recibida', 'Ricevuto'],
    'short.transmise': [
      'Transmise',
      'Sent',
      'Übermittelt',
      'Enviada',
      'Inviata',
    ],
    'short.prise-en-charge': [
      'En cours',
      'In progress',
      'In Bearbeitung',
      'En curso',
      'In corso',
    ],
    'short.repondue': [
      'Réponse',
      'Answered',
      'Beantwortet',
      'Respondida',
      'Risposta',
    ],
    /* composer */
    'cmp.aria': [
      'Votre besoin, avec vos mots',
      'Your need, in your own words',
      'Ihr Bedarf, in Ihren eigenen Worten',
      'Su necesidad, con sus propias palabras',
      'La Sua esigenza, con parole Sue',
    ],
    'cmp.ph': [
      'Ex. : un arôme fruits rouges naturel pour ma boisson protéinée en poudre',
      'e.g. a natural red-berry flavour for my protein powder drink',
      'z. B. ein natürliches Rote-Beeren-Aroma für mein Proteingetränk in Pulverform',
      'Ej.: un aroma natural de frutos rojos para mi bebida proteica en polvo',
      'Es.: un aroma naturale ai frutti rossi per la mia bevanda proteica in polvere',
    ],
    'cmp.meter': [
      'Précision',
      'Precision',
      'Präzision',
      'Precisión',
      'Precisione',
    ],
    'cmp.listening': [
      'Je vous écoute…',
      'Listening…',
      'Ich höre zu…',
      'Le escucho…',
      'La ascolto…',
    ],
    'cmp.simSmall': [
      'Dictée simulée · micro indisponible dans cet aperçu',
      'Simulated dictation · microphone unavailable in this preview',
      'Simuliertes Diktat · Mikrofon in dieser Vorschau nicht verfügbar',
      'Dictado simulado · micrófono no disponible en esta vista previa',
      'Dettatura simulata · microfono non disponibile in questa anteprima',
    ],
    'cmp.sim': [
      'Dictée simulée',
      'Simulated dictation',
      'Simuliertes Diktat',
      'Dictado simulado',
      'Dettatura simulata',
    ],
    'cmp.mic': [
      'Dicter ma demande',
      'Dictate my request',
      'Anfrage diktieren',
      'Dictar mi solicitud',
      'Detta la richiesta',
    ],
    'cmp.micStop': [
      'Arrêter la dictée',
      'Stop dictation',
      'Diktat beenden',
      'Detener el dictado',
      'Interrompi la dettatura',
    ],
    'cmp.go': ['Continuer', 'Continue', 'Weiter', 'Continuar', 'Continua'],
    'cmp.idle': [
      'Je souligne ce que je reconnais au fil de vos mots.',
      'I highlight what I recognise as you type.',
      'Ich markiere, was ich in Ihren Worten erkenne.',
      'Subrayo lo que reconozco mientras escribe.',
      'Evidenzio ciò che riconosco mentre scrive.',
    ],
    'cmp.nothing': [
      'Rien de reconnu pour l’instant : continuez, mes questions couvriront le reste.',
      'Nothing recognised yet: keep going, my questions will cover the rest.',
      'Noch nichts erkannt. Schreiben Sie weiter, meine Fragen klären den Rest.',
      'Aún no reconozco nada: siga, mis preguntas cubrirán el resto.',
      'Ancora nulla di riconosciuto: continui, le mie domande copriranno il resto.',
    ],
    'cmp.empty': [
      'Écrivez quelques mots, ou dictez votre demande.',
      'Type a few words, or dictate your request.',
      'Schreiben Sie ein paar Worte oder diktieren Sie Ihre Anfrage.',
      'Escriba unas palabras o dicte su solicitud.',
      'Scriva qualche parola o detti la Sua richiesta.',
    ],
    'cmp.pickFirst': [
      'Choisissez d’abord la commande dont vous parlez.',
      'First choose the order you mean.',
      'Wählen Sie zuerst die gemeinte Bestellung.',
      'Elija primero el pedido al que se refiere.',
      'Scelga prima l’ordine a cui si riferisce.',
    ],
    'hist.anchor': [
      'D’après votre commande {no} · {name}',
      'Based on your order {no} · {name}',
      'Basierend auf Ihrer Bestellung {no} · {name}',
      'Según su pedido {no} · {name}',
      'In base al Suo ordine {no} · {name}',
    ],
    'hist.which': [
      'De quelle commande parlez-vous ?',
      'Which order do you mean?',
      'Welche Bestellung meinen Sie?',
      '¿A qué pedido se refiere?',
      'A quale ordine si riferisce?',
    ],
    'hist.matches': [
      ['{n} commande correspond', '{n} commandes correspondent'],
      ['{n} matching order', '{n} matching orders'],
      ['{n} passende Bestellung', '{n} passende Bestellungen'],
      ['{n} pedido coincide', '{n} pedidos coinciden'],
      ['{n} ordine corrisponde', '{n} ordini corrispondono'],
    ],
    'hist.recent': [
      'Vos dernières commandes',
      'Your latest orders',
      'Ihre letzten Bestellungen',
      'Sus últimos pedidos',
      'I Suoi ultimi ordini',
    ],
    'hist.none': [
      'Aucune de celles-ci',
      'None of these',
      'Keine davon',
      'Ninguno de estos',
      'Nessuno di questi',
    ],
    'hist.noMatch': [
      'Aucune commande de {what} dans votre historique.',
      'No {what} order in your history.',
      'Keine Bestellung mit {what} in Ihrem Verlauf.',
      'No hay ningún pedido de {what} en su historial.',
      'Nessun ordine di {what} nella Sua cronologia.',
    ],
    'hist.noMatchAny': [
      'Aucune commande ne correspond dans votre historique.',
      'No matching order in your history.',
      'Keine passende Bestellung in Ihrem Verlauf.',
      'Ningún pedido coincide en su historial.',
      'Nessun ordine corrispondente nella Sua cronologia.',
    ],
    'hist.startNew': [
      'Partir d’une nouvelle demande',
      'Start a new request instead',
      'Stattdessen neue Anfrage',
      'Empezar una nueva solicitud',
      'Inizia una nuova richiesta',
    ],
    'hist.seeOrders': [
      'Voir mes commandes',
      'See my orders',
      'Meine Bestellungen ansehen',
      'Ver mis pedidos',
      'Vedi i miei ordini',
    ],
    'cmp.simMic': [
      'micro indisponible dans cet aperçu',
      'microphone unavailable in this preview',
      'Mikrofon in dieser Vorschau nicht verfügbar',
      'micrófono no disponible en esta vista previa',
      'microfono non disponibile in questa anteprima',
    ],
    'mod.more': [
      'plus {attr}',
      'more {attr}',
      'mehr {attr}',
      'más {attr}',
      'più {attr}',
    ],
    'mod.less': [
      'moins {attr}',
      'less {attr}',
      'weniger {attr}',
      'menos {attr}',
      'meno {attr}',
    ],
    /* examples (native sentences the engine understands) */
    'ex.demo': [
      'un parfum fruité, aux fruits rouges, pour ma nouvelle boisson',
      'a fruity red-berry flavour for my new drink',
      'ein fruchtiges Aroma mit roten Beeren für mein neues Getränk',
      'un aroma afrutado de frutos rojos para mi nueva bebida',
      'un aroma fruttato ai frutti rossi per la mia nuova bevanda',
    ],
    'ex.hist1': [
      'comme ma vanille habituelle, mais un peu moins sucrée',
      'like my usual vanilla, but a bit less sweet',
      'wie meine übliche Vanille, aber etwas weniger süß',
      'como mi vainilla de siempre, pero un poco menos dulce',
      'come la mia solita vaniglia, ma un po’ meno dolce',
    ],
    'ex.hist2': [
      'la même chose que ma commande d’il y a 3 mois, en plus intense',
      'same as my order from 3 months ago, but more intense',
      'wie meine Bestellung von vor 3 Monaten, aber intensiver',
      'lo mismo que mi pedido de hace 3 meses, pero más intenso',
      'come il mio ordine di 3 mesi fa, ma più intenso',
    ],
    'ex.2': [
      'Un arôme fraise basilic pour une eau pétillante',
      'A strawberry and basil flavour for a sparkling water',
      'Ein Erdbeer-Basilikum-Aroma für ein Sprudelwasser',
      'Un aroma de fresa y albahaca para un agua con gas',
      'Un aroma fragola e basilico per un’acqua frizzante',
    ],
    'ex.3': [
      'Un arôme fruits rouges naturel pour ma boisson protéinée en poudre',
      'A natural red-berry flavour for my protein powder drink',
      'Ein natürliches Rote-Beeren-Aroma für mein Proteingetränk in Pulverform',
      'Un aroma natural de frutos rojos para mi bebida proteica en polvo',
      'Un aroma naturale ai frutti rossi per la mia bevanda proteica in polvere',
    ],
    'ex.4': [
      'Une vanille pour un produit laitier prêt à boire',
      'A vanilla for a ready-to-drink dairy product',
      'Eine Vanille für ein trinkfertiges Milchgetränk',
      'Una vainilla para un lácteo listo para beber',
      'Una vaniglia per un latticino pronto da bere',
    ],
    'try.label': ['Essayez', 'Try', 'Probieren Sie', 'Pruebe', 'Provi'],
    'try.1': [
      'Fruits rouges, nouvelle boisson',
      'Red berries, new drink',
      'Rote Beeren, neues Getränk',
      'Frutos rojos, nueva bebida',
      'Frutti rossi, nuova bevanda',
    ],
    'try.2': [
      'Ma vanille, moins sucrée',
      'My vanilla, less sweet',
      'Meine Vanille, weniger süß',
      'Mi vainilla, menos dulce',
      'La mia vaniglia, meno dolce',
    ],
    'try.3': [
      'Il y a 3 mois, plus intense',
      '3 months ago, more intense',
      'Vor 3 Monaten, intensiver',
      'Hace 3 meses, más intenso',
      '3 mesi fa, più intenso',
    ],
    'adjust.text': [
      'Comme ma commande {no} de {name}, mais ',
      'Like my order {no} of {name}, but ',
      'Wie meine Bestellung {no} von {name}, aber ',
      'Como mi pedido {no} de {name}, pero ',
      'Come il mio ordine {no} di {name}, ma ',
    ],
    /* home */
    'home.eyebrow': [
      'Bonjour {name} · {company}',
      'Hello {name} · {company}',
      'Willkommen, {name} · {company}',
      'Hola, {name} · {company}',
      'Buongiorno {name} · {company}',
    ],
    'home.h1': [
      'Quel arôme recherchez-vous ?',
      'Which flavour are you looking for?',
      'Welches Aroma suchen Sie?',
      '¿Qué aroma busca?',
      'Quale aroma sta cercando?',
    ],
    'home.sub': [
      'Décrivez-le avec vos mots, ou partez d’une commande passée. Chaque proposition vient d’une fiche du catalogue de démonstration.',
      'Describe it in your own words, or start from a past order. Every proposal comes from a spec sheet in the demo catalogue.',
      'Beschreiben Sie es in Ihren eigenen Worten oder gehen Sie von einer früheren Bestellung aus. Jeder Vorschlag stammt aus einem Datenblatt des Demo-Katalogs.',
      'Descríbalo con sus palabras o parta de un pedido anterior. Cada propuesta procede de una ficha técnica del catálogo de demostración.',
      'Lo descriva con parole Sue o parta da un ordine passato. Ogni proposta proviene da una scheda tecnica del catalogo dimostrativo.',
    ],
    'home.cmpLabel': [
      'Décrivez l’arôme que vous recherchez',
      'Describe the flavour you’re looking for',
      'Beschreiben Sie das gesuchte Aroma',
      'Describa el aroma que busca',
      'Descriva l’aroma che cerca',
    ],
    'home.ph': [
      'Ex. : une fraise basilic pour mon eau pétillante, ou « comme ma dernière commande »',
      'e.g. strawberry and basil for my sparkling water, or “like my last order”',
      'z. B. Erdbeere-Basilikum für mein Sprudelwasser oder „wie meine letzte Bestellung“',
      'Ej.: fresa y albahaca para mi agua con gas, o «como mi último pedido»',
      'Es.: fragola e basilico per la mia acqua frizzante, o «come il mio ultimo ordine»',
    ],
    'trust.1': [
      'Chaque proposition vient d’une fiche du catalogue',
      'Every proposal comes from a catalogue spec sheet',
      'Jeder Vorschlag stammt aus einem Datenblatt',
      'Cada propuesta procede de una ficha técnica',
      'Ogni proposta viene da una scheda tecnica',
    ],
    'trust.2': [
      'Petites commandes confirmées sans intervention',
      'Small orders confirmed automatically',
      'Kleine Bestellungen ohne Rückfrage bestätigt',
      'Pedidos pequeños confirmados sin intervención',
      'Piccoli ordini confermati senza intervento',
    ],
    'trust.3': [
      'Un expert Givaudan dès qu’il le faut',
      'A Givaudan expert whenever you need one',
      'Ein Givaudan-Experte, wann immer nötig',
      'Un experto de Givaudan cuando haga falta',
      'Un esperto Givaudan quando serve',
    ],
    'again.eyebrow': [
      'Vos références',
      'Your flavours',
      'Ihre Aromen',
      'Sus aromas',
      'I Suoi aromi',
    ],
    'again.title': [
      'Commander à nouveau',
      'Order again',
      'Erneut bestellen',
      'Volver a pedir',
      'Ordina di nuovo',
    ],
    'again.aside': [
      '« Ajuster » repart d’une commande pour la faire évoluer.',
      '“Adjust” starts from an order to refine it.',
      '„Anpassen“ geht von einer Bestellung aus, um sie weiterzuentwickeln.',
      '«Ajustar» parte de un pedido para hacerlo evolucionar.',
      '«Modifica» parte da un ordine per farlo evolvere.',
    ],
    'again.empty': [
      'Vos références commandées apparaîtront ici, prêtes à être commandées à nouveau.',
      'Flavours you order will appear here, ready to reorder.',
      'Ihre bestellten Aromen erscheinen hier, bereit zur Nachbestellung.',
      'Los aromas que pida aparecerán aquí, listos para volver a pedirlos.',
      'Gli aromi ordinati appariranno qui, pronti per essere riordinati.',
    ],
    'again.last': [
      'Dernière commande : {qty} · {ago}',
      'Last order: {qty} · {ago}',
      'Letzte Bestellung: {qty} · {ago}',
      'Último pedido: {qty} · {ago}',
      'Ultimo ordine: {qty} · {ago}',
    ],
    'again.order': ['Commander', 'Order', 'Bestellen', 'Pedir', 'Ordina'],
    'again.adjust': ['Ajuster', 'Adjust', 'Anpassen', 'Ajustar', 'Modifica'],
    'track.eyebrow': [
      'Suivi en direct',
      'Live tracking',
      'Live-Verfolgung',
      'Seguimiento en directo',
      'Monitoraggio in tempo reale',
    ],
    'track.title': [
      'En cours',
      'In progress',
      'In Bearbeitung',
      'En curso',
      'In corso',
    ],
    'track.all': [
      'Tout voir',
      'See all',
      'Alle anzeigen',
      'Ver todo',
      'Vedi tutto',
    ],
    'track.empty': [
      'Aucune demande en cours. Décrivez un arôme ci-dessus pour commencer.',
      'Nothing in progress. Describe a flavour above to get started.',
      'Derzeit nichts in Bearbeitung. Beschreiben Sie oben ein Aroma, um zu beginnen.',
      'No hay nada en curso. Describa un aroma arriba para empezar.',
      'Nessuna richiesta in corso. Descriva un aroma qui sopra per iniziare.',
    ],
    'track.review': [
      'Réponse de votre commercial sous <b>24 h ouvrées</b>',
      'Your sales rep replies within <b>one business day</b>',
      'Antwort Ihres Kundenberaters innerhalb <b>eines Werktags</b>',
      'Respuesta de su comercial en <b>24 h laborables</b>',
      'Risposta del Suo commerciale entro <b>24 ore lavorative</b>',
    ],
    'track.delivered': [
      'Livrée le <b>{date}</b>',
      'Delivered on <b>{date}</b>',
      'Geliefert am <b>{date}</b>',
      'Entregado el <b>{date}</b>',
      'Consegnato il <b>{date}</b>',
    ],
    'track.expected': [
      'Livraison prévue le <b>{date}</b>',
      'Delivery expected on <b>{date}</b>',
      'Lieferung voraussichtlich am <b>{date}</b>',
      'Entrega prevista el <b>{date}</b>',
      'Consegna prevista il <b>{date}</b>',
    ],
    'track.next': [
      'Prochaine étape : <b>{label}</b>',
      'Next step: <b>{label}</b>',
      'Nächster Schritt: <b>{label}</b>',
      'Próximo paso: <b>{label}</b>',
      'Prossimo passaggio: <b>{label}</b>',
    ],
    /* trends */
    'trends.eyebrow': [
      'Tendances',
      'Trends',
      'Trends',
      'Tendencias',
      'Tendenze',
    ],
    'trends.title': [
      'Ce qui monte, ici et ailleurs',
      'What’s rising, here and worldwide',
      'Was im Kommen ist, hier und weltweit',
      'Lo que sube, aquí y en el mundo',
      'Ciò che cresce, qui e nel mondo',
    ],
    'trends.lead': [
      'Chaque tendance ouvre une demande déjà rédigée, à ajuster avec vos mots.',
      'Each trend opens a ready-written request you can adjust in your own words.',
      'Jeder Trend öffnet eine vorformulierte Anfrage, die Sie in eigenen Worten anpassen.',
      'Cada tendencia abre una solicitud ya redactada que puede ajustar con sus palabras.',
      'Ogni tendenza apre una richiesta già scritta, da adattare con parole Sue.',
    ],
    'trends.country': [
      'Tendances · {country}',
      'Trends · {country}',
      'Trends · {country}',
      'Tendencias · {country}',
      'Tendenze · {country}',
    ],
    'trends.world': [
      'Tendances · Monde',
      'Trends · World',
      'Trends · Welt',
      'Tendencias · Mundo',
      'Tendenze · Mondo',
    ],
    'trends.k.country': [
      'Dans votre pays',
      'In your country',
      'In Ihrem Land',
      'En su país',
      'Nel Suo paese',
    ],
    'trends.k.world': [
      'Dans le monde',
      'Worldwide',
      'Weltweit',
      'En el mundo',
      'Nel mondo',
    ],
    'trends.demo': [
      'Sélection de démonstration · données fictives',
      'Demo selection · fictional data',
      'Demo-Auswahl · fiktive Daten',
      'Selección de demostración · datos ficticios',
      'Selezione dimostrativa · dati fittizi',
    ],
    'trends.open': [
      'Partir de cette tendance : {title}',
      'Start from this trend: {title}',
      'Mit diesem Trend beginnen: {title}',
      'Partir de esta tendencia: {title}',
      'Parti da questa tendenza: {title}',
    ],
    /* need */
    'need.h1': [
      'Décrivez votre besoin',
      'Describe your need',
      'Beschreiben Sie Ihren Bedarf',
      'Describa su necesidad',
      'Descriva la Sua esigenza',
    ],
    'need.lead': [
      'Parlez comme à un collègue : le goût, le type de produit, vos contraintes. Vous pouvez aussi partir d’une commande passée.',
      'Talk as you would to a colleague: the taste, the type of product, your constraints. You can also start from a past order.',
      'Sprechen Sie wie mit einem Kollegen: Geschmack, Produktart, Ihre Vorgaben. Sie können auch von einer früheren Bestellung ausgehen.',
      'Hable como con un colega: el sabor, el tipo de producto, sus requisitos. También puede partir de un pedido anterior.',
      'Parli come a un collega: il gusto, il tipo di prodotto, i Suoi vincoli. Può anche partire da un ordine passato.',
    ],
    'legend.direct': [
      'reconnu',
      'recognised',
      'erkannt',
      'reconocido',
      'riconosciuto',
    ],
    'legend.generic': [
      'à préciser ensemble',
      'to refine together',
      'gemeinsam zu klären',
      'por precisar juntos',
      'da precisare insieme',
    ],
    'legend.history': [
      'commande passée',
      'past order',
      'frühere Bestellung',
      'pedido anterior',
      'ordine passato',
    ],
    'need.sim': [
      'Dictée simulée — micro indisponible dans cet aperçu',
      'Simulated dictation — microphone unavailable in this preview',
      'Simuliertes Diktat – Mikrofon in dieser Vorschau nicht verfügbar',
      'Dictado simulado: micrófono no disponible en esta vista previa',
      'Dettatura simulata: microfono non disponibile in questa anteprima',
    ],
    'need.examples': [
      'Exemples',
      'Examples',
      'Beispiele',
      'Ejemplos',
      'Esempi',
    ],
    /* clarify */
    'miss.taste': [
      'Le goût',
      'The taste',
      'Der Geschmack',
      'El sabor',
      'Il gusto',
    ],
    'miss.tasteMode': [
      'Saveur ou accord',
      'Single flavour or pairing',
      'Einzelnote oder Kombination',
      'Sabor o combinación',
      'Sapore o abbinamento',
    ],
    'miss.note': [
      'La saveur',
      'The exact flavour',
      'Das genaue Aroma',
      'El sabor concreto',
      'Il gusto preciso',
    ],
    'miss.pairing': [
      'L’accord',
      'The pairing',
      'Die Kombination',
      'La combinación',
      'L’abbinamento',
    ],
    'miss.product': [
      'Le type de produit',
      'The product type',
      'Die Produktart',
      'El tipo de producto',
      'Il tipo di prodotto',
    ],
    'miss.format': [
      'Le format',
      'The format',
      'Das Format',
      'El formato',
      'Il formato',
    ],
    'miss.natural': [
      'Naturel ou non',
      'Natural or not',
      'Natürlich oder nicht',
      'Natural o no',
      'Naturale o no',
    ],
    'miss.target': [
      'La cible',
      'The target consumers',
      'Die Zielgruppe',
      'El público objetivo',
      'Il target',
    ],
    'miss.stage': [
      'Le stade du projet',
      'The project stage',
      'Die Projektphase',
      'La fase del proyecto',
      'La fase del progetto',
    ],
    'miss.company': [
      'Entreprise et contact',
      'Company and contact',
      'Unternehmen und Kontakt',
      'Empresa y contacto',
      'Azienda e contatto',
    ],
    'miss.volume': [
      'Le volume',
      'The volume',
      'Das Volumen',
      'El volumen',
      'Il volume',
    ],
    'tip.from': [
      'd’après « {words} »',
      'from “{words}”',
      'aus „{words}“',
      'según «{words}»',
      'da «{words}»',
    ],
    'tip.order': [
      'd’après votre commande',
      'from your order',
      'aus Ihrer Bestellung',
      'según su pedido',
      'dal Suo ordine',
    ],
    'tip.answer': [
      'd’après votre réponse',
      'from your answer',
      'aus Ihrer Antwort',
      'según su respuesta',
      'dalla Sua risposta',
    ],
    'tip.request': [
      'd’après votre demande',
      'from your request',
      'aus Ihrer Anfrage',
      'según su solicitud',
      'dalla Sua richiesta',
    ],
    'tip.ai': [
      'compris par {model} d’après « {words} »',
      'understood by {model} from “{words}”',
      'von {model} erkannt aus „{words}“',
      'entendido por {model} según «{words}»',
      'compreso da {model} da «{words}»',
    ],
    'ai.reading': [
      '{model} lit votre demande…',
      '{model} is reading your request…',
      '{model} liest Ihre Anfrage…',
      '{model} lee su solicitud…',
      '{model} legge la Sua richiesta…',
    ],
    'ai.off': [
      'Le modèle {model} ne répond pas : demande lue par les règles seules.',
      'The {model} model is not responding: request read by rules only.',
      'Das Modell {model} antwortet nicht: Anfrage nur per Regeln gelesen.',
      'El modelo {model} no responde: solicitud leída solo con reglas.',
      'Il modello {model} non risponde: richiesta letta solo dalle regole.',
    ],
    'cmp.noVoice': [
      'Dictée indisponible dans ce navigateur : écrivez votre demande.',
      'Dictation is not available in this browser: please type your request.',
      'Diktat in diesem Browser nicht verfügbar: Bitte tippen Sie Ihre Anfrage.',
      'Dictado no disponible en este navegador: escriba su solicitud.',
      'Dettatura non disponibile in questo browser: scriva la richiesta.',
    ],
    'an.full.t': [
      'J’ai tout ce qu’il faut',
      'I have everything I need',
      'Ich habe alles, was ich brauche',
      'Tengo todo lo necesario',
      'Ho tutto ciò che serve',
    ],
    'an.full.s': [
      'Je cherche dans le catalogue dès que vous validez.',
      'I’ll search the catalogue as soon as you confirm.',
      'Ich durchsuche den Katalog, sobald Sie bestätigen.',
      'Busco en el catálogo en cuanto confirme.',
      'Cerco nel catalogo appena conferma.',
    ],
    'an.proj.t': [
      'Votre besoin est clair',
      'Your need is clear',
      'Ihr Bedarf ist klar',
      'Su necesidad está clara',
      'La Sua esigenza è chiara',
    ],
    'an.proj.s': [
      'Votre projet complète le dossier : contact, stade et volume.',
      'Your project completes the file: contact, stage and volume.',
      'Ihr Projekt vervollständigt die Unterlagen: Kontakt, Phase und Volumen.',
      'Su proyecto completa el expediente: contacto, fase y volumen.',
      'Il progetto completa il dossier: contatto, fase e volume.',
    ],
    'an.good.t': [
      'Je cerne bien votre besoin',
      'I have a clear picture of your need',
      'Ich verstehe Ihren Bedarf gut',
      'Entiendo bien su necesidad',
      'Ho un quadro chiaro della Sua esigenza',
    ],
    'an.good.s': [
      'Encore un détail et la recherche sera précise.',
      'One more detail and the search will be precise.',
      'Noch ein Detail, dann wird die Suche präzise.',
      'Un detalle más y la búsqueda será precisa.',
      'Ancora un dettaglio e la ricerca sarà precisa.',
    ],
    'an.start.t': [
      'Je commence à comprendre',
      'I’m starting to understand',
      'Ich beginne zu verstehen',
      'Empiezo a entender',
      'Comincio a capire',
    ],
    'an.start.s': [
      'Quelques précisions et je vous propose des références.',
      'A few details and I’ll propose flavours.',
      'Ein paar Details, dann schlage ich Ihnen Aromen vor.',
      'Unos detalles más y le propongo aromas.',
      'Qualche dettaglio e Le propongo degli aromi.',
    ],
    'an.anchor': [
      'D’après votre commande du {date}',
      'Based on your order of {date}',
      'Basierend auf Ihrer Bestellung vom {date}',
      'Según su pedido del {date}',
      'In base al Suo ordine del {date}',
    ],
    'an.aria': [
      'Analyse de votre demande',
      'Analysis of your request',
      'Analyse Ihrer Anfrage',
      'Análisis de su solicitud',
      'Analisi della Sua richiesta',
    ],
    'an.yours': [
      'Votre demande',
      'Your request',
      'Ihre Anfrage',
      'Su solicitud',
      'La Sua richiesta',
    ],
    'an.understood': [
      'Ce que j’ai compris',
      'What I understood',
      'Was ich verstanden habe',
      'Lo que he entendido',
      'Cosa ho capito',
    ],
    'an.deduce': [
      'Ce que j’en déduis',
      'What I infer',
      'Was ich daraus ableite',
      'Lo que deduzco',
      'Cosa ne deduco',
    ],
    'an.missing': [
      'Ce qu’il me manque',
      'What I still need',
      'Was mir noch fehlt',
      'Lo que me falta',
      'Cosa mi manca',
    ],
    'an.none': [
      'Rien d’identifié pour l’instant.',
      'Nothing identified yet.',
      'Noch nichts erkannt.',
      'Nada identificado por ahora.',
      'Ancora nulla di identificato.',
    ],
    'an.less': [
      'Réduire',
      'Show less',
      'Weniger',
      'Mostrar menos',
      'Mostra meno',
    ],
    'an.more': [
      ['+{n} déduction', '+{n} déductions'],
      ['+{n} more', '+{n} more'],
      ['+{n} weitere', '+{n} weitere'],
      ['+{n} deducción', '+{n} deducciones'],
      ['+{n} deduzione', '+{n} deduzioni'],
    ],
    'an.noDed': [
      'Pas encore de déduction : j’attends vos réponses.',
      'No inference yet: waiting for your answers.',
      'Noch keine Ableitung. Ich warte auf Ihre Antworten.',
      'Aún no hay deducciones: espero sus respuestas.',
      'Ancora nessuna deduzione: attendo le Sue risposte.',
    ],
    'an.allSet': [
      'Rien : j’ai tout ce qu’il me faut.',
      'Nothing: I have all I need.',
      'Nichts. Ich habe alles, was ich brauche.',
      'Nada: tengo todo lo que necesito.',
      'Niente: ho tutto ciò che mi serve.',
    ],
    'mode.unique': [
      'Saveur unique',
      'Single flavour',
      'Einzelnes Aroma',
      'Sabor único',
      'Gusto singolo',
    ],
    'mode.unique.sub': [
      'Une note franche : fraise, citron, vanille…',
      'One clear note: strawberry, lemon, vanilla…',
      'Eine klare Note: Erdbeere, Zitrone, Vanille…',
      'Una nota clara: fresa, limón, vainilla…',
      'Una nota netta: fragola, limone, vaniglia…',
    ],
    'mode.accord': [
      'Accord de saveurs',
      'Flavour pairing',
      'Aromen-Duo',
      'Combinación de sabores',
      'Abbinamento di gusti',
    ],
    'mode.accord.sub': [
      'Deux notes qui se complètent : fraise et basilic, mangue et passion…',
      'Two notes that complement each other: strawberry and basil, mango and passion fruit…',
      'Zwei Noten, die sich ergänzen: Erdbeere und Basilikum, Mango und Maracuja…',
      'Dos notas que se complementan: fresa y albahaca, mango y maracuyá…',
      'Due note che si completano: fragola e basilico, mango e frutto della passione…',
    ],
    'pair.yours': [
      'Votre saveur',
      'Your flavour',
      'Ihr Aroma',
      'Su sabor',
      'Il Suo gusto',
    ],
    'other.note.t': ['Autre…', 'Other…', 'Andere…', 'Otro…', 'Altro…'],
    'other.note.s': [
      'Tapez une saveur : yuzu, rhubarbe…',
      'Type a flavour: yuzu, rhubarb…',
      'Aroma eingeben: Yuzu, Rhabarber…',
      'Escriba un sabor: yuzu, ruibarbo…',
      'Scriva un gusto: yuzu, rabarbaro…',
    ],
    'other.note.p': [
      'Tapez une saveur',
      'Type a flavour',
      'Aroma eingeben',
      'Escriba un sabor',
      'Scriva un gusto',
    ],
    'other.family.s': [
      'Tapez un goût : yuzu, rhubarbe…',
      'Type a taste: yuzu, rhubarb…',
      'Geschmack eingeben: Yuzu, Rhabarber…',
      'Escriba un sabor: yuzu, ruibarbo…',
      'Scriva un gusto: yuzu, rabarbaro…',
    ],
    'other.family.p': [
      'Tapez un goût',
      'Type a taste',
      'Geschmack eingeben',
      'Escriba un sabor',
      'Scriva un gusto',
    ],
    'other.pairing.t': [
      'Autre accord…',
      'Another pairing…',
      'Anderes Duo…',
      'Otra combinación…',
      'Altro abbinamento…',
    ],
    'other.pairing.s': [
      'Une autre note à associer',
      'Another note to pair',
      'Eine weitere Note zum Kombinieren',
      'Otra nota para combinar',
      'Un’altra nota da abbinare',
    ],
    'other.pairing.p': [
      'Tapez une saveur à associer',
      'Type a flavour to pair',
      'Aroma zum Kombinieren eingeben',
      'Escriba un sabor para combinar',
      'Scriva un gusto da abbinare',
    ],
    'other.product.s': [
      'Un autre produit : kombucha, glace…',
      'Another product: kombucha, ice cream…',
      'Ein anderes Produkt: Kombucha, Eis…',
      'Otro producto: kombucha, helado…',
      'Un altro prodotto: kombucha, gelato…',
    ],
    'other.product.p': [
      'Tapez votre type de produit',
      'Type your product type',
      'Produktart eingeben',
      'Escriba su tipo de producto',
      'Scriva il tipo di prodotto',
    ],
    'other.target.s': [
      'Une autre cible : seniors, végans…',
      'Another target: seniors, vegans…',
      'Eine andere Zielgruppe: Senioren, Veganer…',
      'Otro público: mayores, veganos…',
      'Un altro target: senior, vegani…',
    ],
    'other.target.p': [
      'Tapez votre cible',
      'Type your target',
      'Zielgruppe eingeben',
      'Escriba su público',
      'Scriva il Suo target',
    ],
    'other.searchPh': [
      'Autre… : tapez une saveur, yuzu, rhubarbe, cannelle…',
      'Other…: type a flavour, yuzu, rhubarb, cinnamon…',
      'Andere…: Aroma eingeben, Yuzu, Rhabarber, Zimt…',
      'Otro…: escriba un sabor, yuzu, ruibarbo, canela…',
      'Altro…: scriva un gusto, yuzu, rabarbaro, cannella…',
    ],
    'other.searchAria': [
      'Rechercher une saveur',
      'Search for a flavour',
      'Aroma suchen',
      'Buscar un sabor',
      'Cerca un gusto',
    ],
    'other.sug': [
      'Suggestions',
      'Suggestions',
      'Vorschläge',
      'Sugerencias',
      'Suggerimenti',
    ],
    'other.asIs': [
      'Utiliser « {q} » tel quel',
      'Use “{q}” as typed',
      '„{q}“ so übernehmen',
      'Usar «{q}» tal cual',
      'Usa «{q}» così com’è',
    ],
    'grid.popular': [
      'Populaires',
      'Popular',
      'Beliebt',
      'Populares',
      'Più richiesti',
    ],
    'grid.filter': [
      'Filtrer par famille',
      'Filter by family',
      'Nach Familie filtern',
      'Filtrar por familia',
      'Filtra per famiglia',
    ],
    'quit.toast': [
      'Demande fermée.',
      'Request closed.',
      'Anfrage geschlossen.',
      'Solicitud cerrada.',
      'Richiesta chiusa.',
    ],
    'quit.undo': ['Annuler', 'Undo', 'Rückgängig', 'Deshacer', 'Annulla'],
    'q.last': [
      'Dernière question',
      'Last question',
      'Letzte Frage',
      'Última pregunta',
      'Ultima domanda',
    ],
    'q.left': [
      ['Encore {n} question', 'Encore {n} questions'],
      ['{n} question to go', '{n} questions to go'],
      ['Noch {n} Frage', 'Noch {n} Fragen'],
      ['Queda {n} pregunta', 'Quedan {n} preguntas'],
      ['Ancora {n} domanda', 'Ancora {n} domande'],
    ],
    'q.skip': [
      'Ignorer cette question',
      'Skip this question',
      'Frage überspringen',
      'Omitir esta pregunta',
      'Salta questa domanda',
    ],
    'q.props': [
      'Voir les propositions',
      'See proposals',
      'Vorschläge ansehen',
      'Ver propuestas',
      'Vedi le proposte',
    ],
    /* project */
    'stage.test': [
      'Je teste une idée',
      'I’m testing an idea',
      'Ich teste eine Idee',
      'Estoy probando una idea',
      'Sto testando un’idea',
    ],
    'stage.lancement': [
      'Je lance un nouveau produit',
      'I’m launching a new product',
      'Ich bringe ein neues Produkt auf den Markt',
      'Lanzo un nuevo producto',
      'Lancio un nuovo prodotto',
    ],
    'stage.production': [
      'Je produis déjà',
      'I’m already producing',
      'Ich produziere bereits',
      'Ya estoy produciendo',
      'Sono già in produzione',
    ],
    'hz.moins-3-mois': [
      'Moins de 3 mois',
      'Under 3 months',
      'Unter 3 Monaten',
      'Menos de 3 meses',
      'Meno di 3 mesi',
    ],
    'hz.3-6-mois': [
      '3 à 6 mois',
      '3 to 6 months',
      '3 bis 6 Monate',
      'De 3 a 6 meses',
      'Da 3 a 6 mesi',
    ],
    'hz.plus-6-mois': [
      'Plus de 6 mois',
      'Over 6 months',
      'Über 6 Monate',
      'Más de 6 meses',
      'Oltre 6 mesi',
    ],
    'unit.one': ['unité', 'unit', 'Einheit', 'unidad', 'unità'],
    'unit.many': ['unités', 'units', 'Einheiten', 'unidades', 'unità'],
    'unit.label': ['Unité', 'Unit', 'Einheit', 'Unidad', 'Unità'],
    'unit.phrase': [
      '{n} {unit} de {size}',
      '{n} {unit} of {size}',
      '{n} {unit} à {size}',
      '{n} {unit} de {size}',
      '{n} {unit} da {size}',
    ],
    'unit.of': [
      '{unit} de {size}',
      '{unit} of {size}',
      '{unit} à {size}',
      '{unit} de {size}',
      '{unit} da {size}',
    ],
    'reg.none': [
      'Registre des entreprises (simulé) : aucune fiche à ce nom. Vous pouvez continuer, un conseiller complétera.',
      'Company register (simulated): no record under this name. You can continue; an adviser will complete it.',
      'Handelsregister (simuliert): kein Eintrag unter diesem Namen. Sie können fortfahren, ein Berater ergänzt die Angaben.',
      'Registro mercantil (simulado): ninguna ficha con este nombre. Puede continuar, un asesor la completará.',
      'Registro imprese (simulato): nessuna scheda con questo nome. Può continuare, un consulente completerà.',
    ],
    'reg.found': [
      'Registre des entreprises (simulé) : {bits}',
      'Company register (simulated): {bits}',
      'Handelsregister (simuliert): {bits}',
      'Registro mercantil (simulado): {bits}',
      'Registro imprese (simulato): {bits}',
    ],
    'reg.staff': [
      '{n} salariés',
      '{n} employees',
      '{n} Mitarbeitende',
      '{n} empleados',
      '{n} dipendenti',
    ],
    'proj.eyebrow': [
      'Dernière étape · 20 secondes',
      'Last step · 20 seconds',
      'Letzter Schritt · 20 Sekunden',
      'Último paso · 20 segundos',
      'Ultimo passaggio · 20 secondi',
    ],
    'proj.h1': [
      'Parlez-moi de votre projet',
      'Tell me about your project',
      'Erzählen Sie mir von Ihrem Projekt',
      'Hábleme de su proyecto',
      'Mi parli del Suo progetto',
    ],
    'proj.lead': [
      'Trois informations pour dimensionner votre échantillon et vous orienter vers le bon interlocuteur. Vos propositions restent les mêmes.',
      'Three details to size your sample and route you to the right contact. Your proposals stay the same.',
      'Drei Angaben, um Ihr Muster zu dimensionieren und Sie an den richtigen Ansprechpartner zu leiten. Ihre Vorschläge bleiben gleich.',
      'Tres datos para dimensionar su muestra y dirigirle al interlocutor adecuado. Sus propuestas no cambian.',
      'Tre informazioni per dimensionare il campione e indirizzarLa all’interlocutore giusto. Le proposte restano le stesse.',
    ],
    'proj.prefilled': [
      'pré-rempli depuis votre compte',
      'pre-filled from your account',
      'aus Ihrem Konto übernommen',
      'rellenado desde su cuenta',
      'precompilato dal Suo account',
    ],
    'proj.coAria': [
      'Nom de votre entreprise',
      'Your company name',
      'Name Ihres Unternehmens',
      'Nombre de su empresa',
      'Nome della Sua azienda',
    ],
    'cf.name': ['Nom', 'Name', 'Name', 'Nombre', 'Nome'],
    'cf.role': ['Fonction', 'Role', 'Funktion', 'Cargo', 'Ruolo'],
    'cf.email': ['E-mail', 'Email', 'E-Mail', 'Correo electrónico', 'E-mail'],
    'cf.phone': ['Téléphone', 'Phone', 'Telefon', 'Teléfono', 'Telefono'],
    'proj.where': [
      'Où en êtes-vous ?',
      'What stage are you at?',
      'Wo stehen Sie?',
      '¿En qué punto está?',
      'A che punto è?',
    ],
    'proj.fromOrder': [
      'repris de votre commande',
      'taken from your order',
      'aus Ihrer Bestellung übernommen',
      'tomado de su pedido',
      'ripreso dal Suo ordine',
    ],
    'proj.fromReq': [
      'déduit de votre demande',
      'inferred from your request',
      'aus Ihrer Anfrage abgeleitet',
      'deducido de su solicitud',
      'dedotto dalla Sua richiesta',
    ],
    'proj.stageAria': [
      'Stade du projet',
      'Project stage',
      'Projektphase',
      'Fase del proyecto',
      'Fase del progetto',
    ],
    'proj.units': [
      'Combien d’unités prévoyez-vous sur 12 mois ?',
      'How many units do you plan over 12 months?',
      'Wie viele Einheiten planen Sie in 12 Monaten?',
      '¿Cuántas unidades prevé en 12 meses?',
      'Quante unità prevede in 12 mesi?',
    ],
    'proj.unitsPh': [
      'À indiquer',
      'Enter a number',
      'Bitte angeben',
      'Por indicar',
      'Da indicare',
    ],
    'proj.unitsAria': [
      'Nombre d’unités sur 12 mois',
      'Number of units over 12 months',
      'Anzahl Einheiten in 12 Monaten',
      'Número de unidades en 12 meses',
      'Numero di unità in 12 mesi',
    ],
    'proj.range': [
      'Unités sur 12 mois',
      'Units over 12 months',
      'Einheiten in 12 Monaten',
      'Unidades en 12 meses',
      'Unità in 12 mesi',
    ],
    'proj.quick': [
      'Volumes courants',
      'Common volumes',
      'Übliche Volumen',
      'Volúmenes habituales',
      'Volumi comuni',
    ],
    'proj.unitFmt': [
      'Format d’une unité',
      'Unit format',
      'Format einer Einheit',
      'Formato de una unidad',
      'Formato di un’unità',
    ],
    'proj.kgYear': [
      'd’arôme par an, environ',
      'of flavour per year, approx.',
      'Aroma pro Jahr, ca.',
      'de aroma al año, aprox.',
      'di aroma all’anno, circa',
    ],
    'proj.first': [
      'première commande conseillée',
      'suggested first order',
      'empfohlene Erstbestellung',
      'primer pedido recomendado',
      'primo ordine consigliato',
    ],
    'proj.horizon': [
      'Lancement prévu',
      'Planned launch',
      'Geplante Markteinführung',
      'Lanzamiento previsto',
      'Lancio previsto',
    ],
    'proj.unknown': [
      'Je ne sais pas encore',
      'I don’t know yet',
      'Weiß ich noch nicht',
      'Aún no lo sé',
      'Non lo so ancora',
    ],
    'proj.done': [
      'Voir mes propositions',
      'See my proposals',
      'Meine Vorschläge ansehen',
      'Ver mis propuestas',
      'Vedi le mie proposte',
    ],
    'proj.unset': [
      'Volume non renseigné',
      'Volume not set',
      'Volumen nicht angegeben',
      'Volumen sin indicar',
      'Volume non indicato',
    ],
    'proj.basisHint': [
      'Indiquez un volume : je le convertis en kilos d’arôme avec le dosage de la fiche.',
      'Enter a volume: I’ll convert it into kilos of flavouring using the spec sheet’s dosage.',
      'Geben Sie ein Volumen an. Ich rechne es mit der Dosierung aus dem Datenblatt in Kilo Aroma um.',
      'Indique un volumen: lo convierto en kilos de aroma con la dosificación de la ficha técnica.',
      'Indichi un volume: lo converto in chili di aroma con il dosaggio della scheda tecnica.',
    ],
    'proj.calc': [
      'Calcul : {what} · {basis}',
      'Calculation: {what} · {basis}',
      'Berechnung: {what} · {basis}',
      'Cálculo: {what} · {basis}',
      'Calcolo: {what} · {basis}',
    ],
    'proj.dose': [
      '{units} × dosage {pct}',
      '{units} × dosage {pct}',
      '{units} × Dosierung {pct}',
      '{units} × dosificación {pct}',
      '{units} × dosaggio {pct}',
    ],
    'proj.basis': ['catalogue', 'catalogue', 'Katalog', 'catálogo', 'catalogo'],
    /* analyse */
    'lab.1': [
      'Je lis votre demande…',
      'Reading your request…',
      'Ich lese Ihre Anfrage…',
      'Leo su solicitud…',
      'Leggo la Sua richiesta…',
    ],
    'lab.2': [
      'Je parcours le catalogue…',
      'Browsing the catalogue…',
      'Ich durchsuche den Katalog…',
      'Recorro el catálogo…',
      'Scorro il catalogo…',
    ],
    'lab.3': [
      'Je vérifie les sources…',
      'Checking the sources…',
      'Ich prüfe die Quellen…',
      'Verifico las fuentes…',
      'Verifico le fonti…',
    ],
    'lab.4': [
      'Voici ma proposition',
      'Here is my proposal',
      'Hier ist mein Vorschlag',
      'Esta es mi propuesta',
      'Ecco la mia proposta',
    ],
    'lab.p1': ['LECTURE', 'READING', 'LESEN', 'LECTURA', 'LETTURA'],
    'lab.p2': ['RECHERCHE', 'SEARCH', 'SUCHE', 'BÚSQUEDA', 'RICERCA'],
    'lab.p3': ['VÉRIFICATION', 'CHECK', 'PRÜFUNG', 'VERIFICACIÓN', 'VERIFICA'],
    'lab.p4': ['PROPOSITION', 'PROPOSAL', 'VORSCHLAG', 'PROPUESTA', 'PROPOSTA'],
    'lab.c1': [
      'Raisons tirées des fiches',
      'Reasons taken from the spec sheets',
      'Begründungen aus den Datenblättern',
      'Razones tomadas de las fichas técnicas',
      'Motivi tratti dalle schede tecniche',
    ],
    'lab.c2': [
      'Source vérifiée',
      'Source verified',
      'Quelle geprüft',
      'Fuente verificada',
      'Fonte verificata',
    ],
    'lab.c3': [
      'Aucun prix inventé',
      'No invented prices',
      'Keine erfundenen Preise',
      'Ningún precio inventado',
      'Nessun prezzo inventato',
    ],
    'lab.skip': ['Passer', 'Skip', 'Überspringen', 'Omitir', 'Salta'],
    'lab.read1': [
      'référence lue',
      'flavour read',
      'Aroma gelesen',
      'aroma leído',
      'aroma letto',
    ],
    'lab.read': [
      'références lues',
      'flavours read',
      'Aromen gelesen',
      'aromas leídos',
      'aromi letti',
    ],
    'lab.compat1': [
      'compatible',
      'compatible',
      'kompatibel',
      'compatible',
      'compatibile',
    ],
    'lab.compat': [
      'compatibles',
      'compatible',
      'kompatibel',
      'compatibles',
      'compatibili',
    ],
    'lab.kept1': [
      'retenue',
      'shortlisted',
      'ausgewählt',
      'seleccionado',
      'selezionato',
    ],
    'lab.kept': [
      'retenues',
      'shortlisted',
      'ausgewählt',
      'seleccionados',
      'selezionati',
    ],
    'tubes.aria': [
      'Références proposées',
      'Proposed flavours',
      'Vorgeschlagene Aromen',
      'Aromas propuestos',
      'Aromi proposti',
    ],
    'lab.aria': [
      'Recherche dans le catalogue',
      'Catalogue search',
      'Katalogsuche',
      'Búsqueda en el catálogo',
      'Ricerca nel catalogo',
    ],
    'lab.note': [
      'Je cherche uniquement dans les fiches du catalogue synthétique de démonstration.',
      'I only search the spec sheets of the synthetic demo catalogue.',
      'Ich suche ausschließlich in den Datenblättern des synthetischen Demo-Katalogs.',
      'Solo busco en las fichas técnicas del catálogo sintético de demostración.',
      'Cerco solo nelle schede tecniche del catalogo sintetico dimostrativo.',
    ],
    /* proposals */
    'fmt.poudre': [
      'Poudre à mélanger',
      'Dry-mix powder',
      'Pulver zum Anrühren',
      'Polvo para mezclar',
      'Polvere da miscelare',
    ],
    'fmt.pret-a-boire': [
      'Prêt à boire',
      'Ready to drink',
      'Trinkfertig',
      'Listo para beber',
      'Pronto da bere',
    ],
    'dose.of': [
      '{pct} du produit fini',
      '{pct} of the finished product',
      '{pct} des Endprodukts',
      '{pct} del producto final',
      '{pct} del prodotto finito',
    ],
    'fp.eyebrow': [
      'Pour votre projet',
      'For your project',
      'Für Ihr Projekt',
      'Para su proyecto',
      'Per il Suo progetto',
    ],
    'fp.per': [
      'par {unit}',
      'per {unit}',
      'pro {unit}',
      'por {unit}',
      'per {unit}',
    ],
    'fp.year': ['par an', 'per year', 'pro Jahr', 'al año', 'all’anno'],
    'fp.price': [
      'tarif catalogue',
      'list price',
      'Listenpreis',
      'precio de catálogo',
      'prezzo di listino',
    ],
    'fp.lead': ['délai', 'lead time', 'Lieferzeit', 'plazo', 'consegna'],
    'gl.eyebrow': [
      'Comprendre les termes',
      'Key terms explained',
      'Begriffe erklärt',
      'Entender los términos',
      'Capire i termini',
    ],
    'attr.sucre': ['Sucré', 'Sweetness', 'Süße', 'Dulzor', 'Dolcezza'],
    'attr.fruite': [
      'Fruité',
      'Fruitiness',
      'Fruchtigkeit',
      'Afrutado',
      'Fruttato',
    ],
    'attr.intensite': [
      'Intensité',
      'Intensity',
      'Intensität',
      'Intensidad',
      'Intensità',
    ],
    'attr.acidite': ['Acidité', 'Acidity', 'Säure', 'Acidez', 'Acidità'],
    'attr.fraicheur': [
      'Fraîcheur',
      'Freshness',
      'Frische',
      'Frescor',
      'Freschezza',
    ],
    'attr.gourmand': [
      'Gourmandise',
      'Indulgence',
      'Genuss',
      'Gula',
      'Golosità',
    ],
    'vs.yours': [
      'Votre référence',
      'Your flavour',
      'Ihr Aroma',
      'Su aroma',
      'Il Suo aroma',
    ],
    'vs.same': [
      'La référence de votre commande, à l’identique : même fiche, même tarif catalogue.',
      'The flavour from your order, unchanged: same spec sheet, same list price.',
      'Das Aroma Ihrer Bestellung, unverändert: gleiches Datenblatt, gleicher Listenpreis.',
      'El aroma de su pedido, idéntico: misma ficha técnica, mismo precio de catálogo.',
      'L’aroma del Suo ordine, identico: stessa scheda tecnica, stesso prezzo di listino.',
    ],
    'vs.compare': [
      'Par rapport à votre {name}',
      'Compared with your {name}',
      'Im Vergleich zu {name}',
      'Frente a su {name}',
      'Rispetto a {name}',
    ],
    'vs.of5': ['sur 5', 'out of 5', 'von 5', 'sobre 5', 'su 5'],
    'vs.aria': [
      '{attr} : {from} sur 5 avant, {to} sur 5 maintenant',
      '{attr}: {from} out of 5 before, {to} out of 5 now',
      '{attr}: vorher {from} von 5, jetzt {to} von 5',
      '{attr}: {from} sobre 5 antes, {to} sobre 5 ahora',
      '{attr}: {from} su 5 prima, {to} su 5 ora',
    ],
    'fiche.notes': ['Notes', 'Notes', 'Noten', 'Notas', 'Note'],
    'fiche.formats': ['Formats', 'Formats', 'Formate', 'Formatos', 'Formati'],
    'fiche.usages': ['Usages', 'Uses', 'Anwendungen', 'Usos', 'Utilizzi'],
    'fiche.packs': [
      'Conditionnements',
      'Pack sizes',
      'Gebinde',
      'Envases',
      'Confezioni',
    ],
    'fiche.dosage': [
      'Dosage',
      'Dosage',
      'Dosierung',
      'Dosificación',
      'Dosaggio',
    ],
    'fiche.mention': [
      'Mention d’étiquette',
      'Label declaration',
      'Kennzeichnung auf dem Etikett',
      'Denominación en etiqueta',
      'Dicitura in etichetta',
    ],
    'fiche.price': [
      'Tarif catalogue',
      'List price',
      'Listenpreis',
      'Precio de catálogo',
      'Prezzo di listino',
    ],
    'fiche.lead': [
      'Délai',
      'Lead time',
      'Lieferzeit',
      'Plazo de entrega',
      'Tempi di consegna',
    ],
    'prop.same': [
      'Recommander à l’identique',
      'Reorder as is',
      'Unverändert nachbestellen',
      'Repetir el pedido tal cual',
      'Riordina identico',
    ],
    'prop.sample': [
      'Demander un échantillon',
      'Request a sample',
      'Muster anfordern',
      'Pedir una muestra',
      'Richiedi un campione',
    ],
    'prop.best': [
      'Meilleure correspondance',
      'Best match',
      'Beste Übereinstimmung',
      'Mejor coincidencia',
      'Corrispondenza migliore',
    ],
    'prop.option': [
      'Option {n}',
      'Option {n}',
      'Option {n}',
      'Opción {n}',
      'Opzione {n}',
    ],
    'prop.why': [
      'Pourquoi cette référence',
      'Why this flavour',
      'Warum dieses Aroma',
      'Por qué este aroma',
      'Perché questo aroma',
    ],
    'prop.sheet': [
      'Voir la fiche',
      'View spec sheet',
      'Datenblatt ansehen',
      'Ver ficha técnica',
      'Vedi scheda tecnica',
    ],
    'prop.sheetHide': [
      'Masquer la fiche',
      'Hide spec sheet',
      'Datenblatt ausblenden',
      'Ocultar ficha técnica',
      'Nascondi scheda tecnica',
    ],
    'prop.source': [
      'Source : {src}',
      'Source: {src}',
      'Quelle: {src}',
      'Fuente: {src}',
      'Fonte: {src}',
    ],
    'prop.sourceDef': [
      'Catalogue synthétique de démonstration, fiche {id}',
      'Synthetic demo catalogue, spec sheet {id}',
      'Synthetischer Demo-Katalog, Datenblatt {id}',
      'Catálogo sintético de demostración, ficha técnica {id}',
      'Catalogo sintetico dimostrativo, scheda tecnica {id}',
    ],
    'prop.trust': [
      'Tarif et délai repris de la fiche, jamais estimés par l’assistant',
      'Price and lead time taken from the spec sheet, never estimated by the assistant',
      'Preis und Lieferzeit aus dem Datenblatt, nie vom Assistenten geschätzt',
      'Precio y plazo tomados de la ficha técnica, nunca estimados por el asistente',
      'Prezzo e tempi ripresi dalla scheda tecnica, mai stimati dall’assistente',
    ],
    'prop.anchor': [
      'D’après votre commande {no} du {date} · {name}',
      'Based on your order {no} of {date} · {name}',
      'Basierend auf Ihrer Bestellung {no} vom {date} · {name}',
      'Según su pedido {no} del {date} · {name}',
      'In base al Suo ordine {no} del {date} · {name}',
    ],
    'relax.family': [
      'le goût',
      'the taste',
      'den Geschmack',
      'el sabor',
      'il gusto',
    ],
    'relax.product': [
      'le type de produit',
      'the product type',
      'die Produktart',
      'el tipo de producto',
      'il tipo di prodotto',
    ],
    'relax.format': [
      'le format (poudre ou prêt à boire)',
      'the format (powder or ready to drink)',
      'das Format (Pulver oder trinkfertig)',
      'el formato (polvo o listo para beber)',
      'il formato (polvere o pronto da bere)',
    ],
    'relax.natural': [
      'le naturel exigé',
      'the natural requirement',
      'die Natürlichkeit',
      'el requisito de natural',
      'il requisito naturale',
    ],
    'relax.target': [
      'la cible',
      'the target consumers',
      'die Zielgruppe',
      'el público objetivo',
      'il target',
    ],
    'relax.claims': [
      'vos exigences d’étiquette',
      'your label requirements',
      'Ihre Kennzeichnungsvorgaben',
      'sus requisitos de etiqueta',
      'i Suoi requisiti di etichetta',
    ],
    'prop.count': [
      ['{n} référence du catalogue', '{n} références du catalogue'],
      ['{n} catalogue flavour', '{n} catalogue flavours'],
      ['{n} Aroma aus dem Katalog', '{n} Aromen aus dem Katalog'],
      ['{n} aroma del catálogo', '{n} aromas del catálogo'],
      ['{n} aroma del catalogo', '{n} aromi del catalogo'],
    ],
    'prop.h1': [
      'Voici ce que je vous propose',
      'Here’s what I propose',
      'Das schlage ich Ihnen vor',
      'Esto es lo que le propongo',
      'Ecco cosa Le propongo',
    ],
    'prop.lead': [
      'Chaque raison vient de la fiche catalogue. Rien n’est inventé.',
      'Every reason comes from the spec sheet. Nothing is made up.',
      'Jede Begründung stammt aus dem Datenblatt. Nichts ist erfunden.',
      'Cada razón procede de la ficha técnica. Nada es inventado.',
      'Ogni motivo viene dalla scheda tecnica. Nulla è inventato.',
    ],
    'prop.criteria': [
      'Vos critères',
      'Your criteria',
      'Ihre Kriterien',
      'Sus criterios',
      'I Suoi criteri',
    ],
    'prop.noCriteria': [
      'Aucun critère précisé',
      'No criteria specified',
      'Keine Kriterien angegeben',
      'Ningún criterio indicado',
      'Nessun criterio indicato',
    ],
    'prop.edit': [
      'Modifier ma demande',
      'Edit my request',
      'Anfrage bearbeiten',
      'Editar mi solicitud',
      'Modifica la richiesta',
    ],
    'prop.relaxT': [
      'Aucune référence ne coche tous vos critères.',
      'No flavour meets all your criteria.',
      'Kein Aroma erfüllt alle Ihre Kriterien.',
      'Ningún aroma cumple todos sus criterios.',
      'Nessun aroma soddisfa tutti i Suoi criteri.',
    ],
    'prop.relaxB': [
      [
        'J’ai élargi la recherche sur ce point : {list}. Les raisons affichées restent celles des fiches.',
        'J’ai élargi la recherche sur ces points : {list}. Les raisons affichées restent celles des fiches.',
      ],
      [
        'I widened the search on this point: {list}. The reasons shown still come from the spec sheets.',
        'I widened the search on these points: {list}. The reasons shown still come from the spec sheets.',
      ],
      [
        'Ich habe die Suche in diesem Punkt erweitert: {list}. Die Begründungen stammen weiterhin aus den Datenblättern.',
        'Ich habe die Suche in diesen Punkten erweitert: {list}. Die Begründungen stammen weiterhin aus den Datenblättern.',
      ],
      [
        'He ampliado la búsqueda en este punto: {list}. Las razones mostradas siguen siendo las de las fichas técnicas.',
        'He ampliado la búsqueda en estos puntos: {list}. Las razones mostradas siguen siendo las de las fichas técnicas.',
      ],
      [
        'Ho ampliato la ricerca su questo punto: {list}. I motivi indicati restano quelli delle schede tecniche.',
        'Ho ampliato la ricerca su questi punti: {list}. I motivi indicati restano quelli delle schede tecniche.',
      ],
    ],
    'prop.noneFits': [
      'Aucune ne convient ?',
      'None of them fits?',
      'Keiner passt?',
      '¿No le convence ninguna?',
      'Nessuna fa al caso Suo?',
    ],
    'prop.noneFitsB': [
      'Un expert application Givaudan reprend votre demande, sans que vous ayez à la répéter.',
      'A Givaudan application expert takes over your request, with no need to repeat yourself.',
      'Ein Givaudan-Anwendungsexperte übernimmt Ihre Anfrage, ohne dass Sie etwas wiederholen müssen.',
      'Un experto en aplicación de Givaudan retoma su solicitud sin que tenga que repetirla.',
      'Un esperto applicativo Givaudan riprende la Sua richiesta, senza che debba ripeterla.',
    ],
    'prop.talk': [
      'Parler à un expert',
      'Talk to an expert',
      'Mit einem Experten sprechen',
      'Hablar con un experto',
      'Parla con un esperto',
    ],
    /* request */
    'req.none': [
      'Aucune référence sélectionnée.',
      'No flavour selected.',
      'Kein Aroma ausgewählt.',
      'Ningún aroma seleccionado.',
      'Nessun aroma selezionato.',
    ],
    'req.eyebrow': [
      'Récapitulatif',
      'Summary',
      'Zusammenfassung',
      'Resumen',
      'Riepilogo',
    ],
    'req.h1': [
      'Votre demande d’échantillon',
      'Your sample request',
      'Ihre Musteranfrage',
      'Su solicitud de muestra',
      'La Sua richiesta di campione',
    ],
    'req.lead': [
      'Tout est pré-rempli à partir de votre demande. Vérifiez, modifiez si besoin, puis envoyez.',
      'Everything is pre-filled from your request. Check it, edit if needed, then send.',
      'Alles ist aus Ihrer Anfrage vorausgefüllt. Prüfen, bei Bedarf ändern, dann senden.',
      'Todo está rellenado a partir de su solicitud. Revise, modifique si hace falta y envíe.',
      'È tutto precompilato dalla Sua richiesta. Verifichi, modifichi se serve, poi invii.',
    ],
    'req.need': [
      'Votre besoin',
      'Your need',
      'Ihr Bedarf',
      'Su necesidad',
      'La Sua esigenza',
    ],
    'req.criteria': [
      'Critères retenus',
      'Selected criteria',
      'Berücksichtigte Kriterien',
      'Criterios elegidos',
      'Criteri scelti',
    ],
    'req.project': [
      'Votre projet',
      'Your project',
      'Ihr Projekt',
      'Su proyecto',
      'Il Suo progetto',
    ],
    'req.finish': ['Terminer', 'Done', 'Fertig', 'Listo', 'Fatto'],
    'cell.company': [
      'Entreprise',
      'Company',
      'Unternehmen',
      'Empresa',
      'Azienda',
    ],
    'cell.contact': ['Contact', 'Contact', 'Kontakt', 'Contacto', 'Contatto'],
    'cell.volume': [
      'Volume estimé',
      'Estimated volume',
      'Geschätztes Volumen',
      'Volumen estimado',
      'Volume stimato',
    ],
    'cell.stage': ['Stade', 'Stage', 'Phase', 'Fase', 'Fase'],
    'cell.outside': [
      'Hors registre simulé',
      'Not in the simulated register',
      'Nicht im simulierten Register',
      'Fuera del registro simulado',
      'Fuori dal registro simulato',
    ],
    'cell.volTbd': [
      'Volume à préciser',
      'Volume to be confirmed',
      'Volumen noch offen',
      'Volumen por precisar',
      'Volume da precisare',
    ],
    'cell.volLater': [
      'Vous pourrez l’indiquer plus tard',
      'You can add it later',
      'Sie können es später angeben',
      'Podrá indicarlo más tarde',
      'Potrà indicarlo più tardi',
    ],
    'cell.kgYear': [
      '≈ {kg} d’arôme par an',
      '≈ {kg} of flavour per year',
      '≈ {kg} Aroma pro Jahr',
      '≈ {kg} de aroma al año',
      '≈ {kg} di aroma all’anno',
    ],
    'req.qty': ['Quantité', 'Quantity', 'Menge', 'Cantidad', 'Quantità'],
    'req.qtyStatic': [
      'Échantillon standard de laboratoire, défini par Givaudan.',
      'Standard lab sample, defined by Givaudan.',
      'Standard-Labormuster, von Givaudan festgelegt.',
      'Muestra estándar de laboratorio, definida por Givaudan.',
      'Campione standard di laboratorio, definito da Givaudan.',
    ],
    'req.addr': [
      'Adresse de livraison',
      'Delivery address',
      'Lieferadresse',
      'Dirección de entrega',
      'Indirizzo di consegna',
    ],
    'req.signed': [
      'Envoyé au nom de {name}, {company} · {contact}',
      'Sent on behalf of {name}, {company} · {contact}',
      'Gesendet im Namen von {name}, {company} · {contact}',
      'Enviado en nombre de {name}, {company} · {contact}',
      'Inviato a nome di {name}, {company} · {contact}',
    ],
    'req.send': [
      'Envoyer la demande',
      'Send request',
      'Anfrage senden',
      'Enviar solicitud',
      'Invia la richiesta',
    ],
    /* confirmations */
    'done.toRep': [
      'Commande transmise à {name}',
      'Order sent to {name}',
      'Bestellung an {name} übermittelt',
      'Pedido enviado a {name}',
      'Ordine inviato a {name}',
    ],
    'done.reviewLead': [
      'Rien n’est commandé pour l’instant. {who} reçoit le dossier complet et confirme prix et planning.',
      'Nothing is ordered yet. {who} receives the complete file and confirms price and schedule.',
      'Noch ist nichts bestellt. {who} erhält die vollständigen Unterlagen und bestätigt Preis und Termine.',
      'Aún no se ha pedido nada. {who} recibe el expediente completo y confirma precio y plazos.',
      'Per ora nulla è ordinato. {who} riceve il dossier completo e conferma prezzo e tempi.',
    ],
    'done.reply': [
      'Réponse sous 24 h ouvrées',
      'Reply within one business day',
      'Antwort innerhalb eines Werktags',
      'Respuesta en 24 h laborables',
      'Risposta entro 24 ore lavorative',
    ],
    'done.noRetype': [
      'Rien à ressaisir',
      'Nothing to re-enter',
      'Keine erneute Eingabe',
      'Nada que volver a introducir',
      'Niente da reinserire',
    ],
    'done.confirmed': [
      'Commande confirmée',
      'Order confirmed',
      'Bestellung bestätigt',
      'Pedido confirmado',
      'Ordine confermato',
    ],
    'done.confirmedLead': [
      '{name} · {qty} au tarif catalogue, sans attente de validation.',
      '{name} · {qty} at list price, with no approval wait.',
      '{name} · {qty} zum Listenpreis, ohne Wartezeit auf eine Freigabe.',
      '{name} · {qty} a precio de catálogo, sin esperar validación.',
      '{name} · {qty} al prezzo di listino, senza attesa di convalida.',
    ],
    'done.delivery': [
      'Livraison estimée : {date}',
      'Estimated delivery: {date}',
      'Voraussichtliche Lieferung: {date}',
      'Entrega estimada: {date}',
      'Consegna stimata: {date}',
    ],
    'done.r1': [
      'Votre dossier est déjà complet',
      'Your file is already complete',
      'Ihre Unterlagen sind bereits vollständig',
      'Su expediente ya está completo',
      'Il Suo dossier è già completo',
    ],
    'done.r1s': [
      'Besoin, référence, volume et adresse sont transmis tels quels.',
      'Need, flavour, volume and address are passed on as they are.',
      'Bedarf, Aroma, Volumen und Adresse werden unverändert übermittelt.',
      'Necesidad, aroma, volumen y dirección se transmiten tal cual.',
      'Esigenza, aroma, volume e indirizzo sono trasmessi così come sono.',
    ],
    'done.r2': [
      '{who} confirme prix et planning',
      '{who} confirms price and schedule',
      '{who} bestätigt Preis und Termine',
      '{who} confirma precio y plazos',
      '{who} conferma prezzo e tempi',
    ],
    'done.r2s': [
      'Vous êtes prévenu ici, sous 24 h ouvrées.',
      'You’ll be notified here within one business day.',
      'Sie werden hier innerhalb eines Werktags benachrichtigt.',
      'Se le avisará aquí en 24 h laborables.',
      'Sarà avvisato qui entro 24 ore lavorative.',
    ],
    'done.r3': [
      'La commande part en préparation dès sa validation',
      'The order goes into preparation once approved',
      'Nach der Freigabe geht die Bestellung in Vorbereitung',
      'El pedido pasa a preparación en cuanto se valida',
      'L’ordine passa in preparazione appena convalidato',
    ],
    'done.r3s': [
      'Vous n’avez rien d’autre à faire.',
      'There’s nothing else for you to do.',
      'Sie müssen nichts weiter tun.',
      'No tiene que hacer nada más.',
      'Non deve fare altro.',
    ],
    'done.a1': [
      'Votre commande part en préparation',
      'Your order goes into preparation',
      'Ihre Bestellung geht in Vorbereitung',
      'Su pedido pasa a preparación',
      'Il Suo ordine passa in preparazione',
    ],
    'done.a1s': [
      'Aucune validation humaine n’est nécessaire pour une commande directe.',
      'No human approval is needed for a direct order.',
      'Für eine Direktbestellung ist keine manuelle Freigabe nötig.',
      'Un pedido directo no necesita validación humana.',
      'Per un ordine diretto non serve alcuna convalida umana.',
    ],
    'done.a2': [
      'Vous suivez l’expédition dans Mes demandes',
      'Track the shipment in My requests',
      'Verfolgen Sie den Versand unter „Meine Anfragen“',
      'Siga el envío en Mis solicitudes',
      'Segua la spedizione in Le mie richieste',
    ],
    'done.a2s': [
      'Chaque étape est horodatée.',
      'Every step is time-stamped.',
      'Jeder Schritt wird mit Zeitstempel erfasst.',
      'Cada paso queda registrado con fecha y hora.',
      'Ogni passaggio è registrato con data e ora.',
    ],
    'done.trackOrder': [
      'Suivre ma commande',
      'Track my order',
      'Bestellung verfolgen',
      'Seguir mi pedido',
      'Segui il mio ordine',
    ],
    'done.expertT': [
      'Demande transmise à un expert',
      'Request sent to an expert',
      'Anfrage an einen Experten übermittelt',
      'Solicitud enviada a un experto',
      'Richiesta inviata a un esperto',
    ],
    'done.sentT': [
      'Demande envoyée',
      'Request sent',
      'Anfrage gesendet',
      'Solicitud enviada',
      'Richiesta inviata',
    ],
    'done.expertLead': [
      'Un expert application Givaudan reçoit la synthèse complète de votre besoin. Vous n’aurez rien à répéter.',
      'A Givaudan application expert receives the full summary of your need. You won’t have to repeat anything.',
      'Ein Givaudan-Anwendungsexperte erhält die vollständige Zusammenfassung Ihres Bedarfs. Sie müssen nichts wiederholen.',
      'Un experto en aplicación de Givaudan recibe el resumen completo de su necesidad. No tendrá que repetir nada.',
      'Un esperto applicativo Givaudan riceve la sintesi completa della Sua esigenza. Non dovrà ripetere nulla.',
    ],
    'done.sampleLead': [
      'Votre échantillon {name} ({id}) est demandé. Le laboratoire prend le relais.',
      'Your {name} sample ({id}) has been requested. The lab takes it from here.',
      'Ihr Muster {name} ({id}) ist angefordert. Das Labor übernimmt.',
      'Su muestra {name} ({id}) está solicitada. El laboratorio toma el relevo.',
      'Il Suo campione {name} ({id}) è stato richiesto. Il laboratorio prende il testimone.',
    ],
    'done.e1': [
      'L’expert lit votre synthèse',
      'The expert reads your summary',
      'Der Experte liest Ihre Zusammenfassung',
      'El experto lee su resumen',
      'L’esperto legge la Sua sintesi',
    ],
    'done.e1s': [
      'Vos mots, vos critères et votre projet sont déjà dans le dossier.',
      'Your words, criteria and project are already in the file.',
      'Ihre Worte, Kriterien und Ihr Projekt sind bereits in den Unterlagen.',
      'Sus palabras, criterios y proyecto ya están en el expediente.',
      'Le Sue parole, i criteri e il progetto sono già nel dossier.',
    ],
    'done.e2': [
      'Il revient vers vous avec une piste',
      'They come back to you with a lead',
      'Er meldet sich mit einem Lösungsansatz',
      'Le responde con una propuesta',
      'La ricontatta con una proposta',
    ],
    'done.e2s': [
      'Vous êtes prévenu dans Mes demandes.',
      'You’ll be notified in My requests.',
      'Sie werden unter „Meine Anfragen“ benachrichtigt.',
      'Se le avisará en Mis solicitudes.',
      'Sarà avvisato in Le mie richieste.',
    ],
    'done.s1': [
      'Le laboratoire prépare votre échantillon',
      'The lab prepares your sample',
      'Das Labor bereitet Ihr Muster vor',
      'El laboratorio prepara su muestra',
      'Il laboratorio prepara il Suo campione',
    ],
    'done.s1s': [
      'Échantillon standard, sans frais dans ce prototype.',
      'Standard sample, free of charge in this prototype.',
      'Standardmuster, in diesem Prototyp kostenlos.',
      'Muestra estándar, sin coste en este prototipo.',
      'Campione standard, gratuito in questo prototipo.',
    ],
    'done.s2': [
      'Vous suivez chaque étape dans Mes demandes',
      'Follow every step in My requests',
      'Verfolgen Sie jeden Schritt unter „Meine Anfragen“',
      'Siga cada paso en Mis solicitudes',
      'Segua ogni passaggio in Le mie richieste',
    ],
    'done.s2s': [
      'Préparation, expédition, réception.',
      'Preparation, shipping, receipt.',
      'Vorbereitung, Versand, Empfang.',
      'Preparación, envío, recepción.',
      'Preparazione, spedizione, ricezione.',
    ],
    'done.s3': [
      'À réception, vous donnez votre avis',
      'On receipt, you share your feedback',
      'Nach Erhalt geben Sie Ihr Feedback',
      'Al recibirla, nos da su opinión',
      'Al ricevimento, ci dà il Suo parere',
    ],
    'done.s3s': [
      'Puis vous commandez la référence en un geste.',
      'Then you order the flavour in one step.',
      'Dann bestellen Sie das Aroma mit einem Klick.',
      'Y pide el aroma en un solo paso.',
      'Poi ordina l’aroma in un solo gesto.',
    ],
    'done.trackReq': [
      'Suivre ma demande',
      'Track my request',
      'Anfrage verfolgen',
      'Seguir mi solicitud',
      'Segui la mia richiesta',
    ],
    'fx.review': [
      'Dossier transmis à l’équipe commerciale',
      'File sent to the sales team',
      'Unterlagen an den Vertrieb übermittelt',
      'Expediente enviado al equipo comercial',
      'Dossier trasmesso al team commerciale',
    ],
    'fx.stamp': ['Transmis', 'Sent', 'Übermittelt', 'Enviado', 'Trasmesso'],
    'scent.label': [
      'Échantillon {name}',
      '{name} sample',
      'Muster {name}',
      'Muestra {name}',
      'Campione {name}',
    ],
    /* list + detail */
    'list.emptyOrders': [
      'Aucune commande pour l’instant. Elle apparaîtra ici dès que vous commandez une référence.',
      'No orders yet. They’ll appear here as soon as you order a flavour.',
      'Noch keine Bestellungen. Sie erscheinen hier, sobald Sie ein Aroma bestellen.',
      'Aún no hay pedidos. Aparecerán aquí en cuanto pida un aroma.',
      'Ancora nessun ordine. Apparirà qui appena ordinerà un aroma.',
    ],
    'list.emptyReq': [
      'Aucune demande pour l’instant. Lancez votre première demande.',
      'No requests yet. Start your first one.',
      'Noch keine Anfragen. Starten Sie Ihre erste Anfrage.',
      'Aún no hay solicitudes. Inicie su primera solicitud.',
      'Ancora nessuna richiesta. Avvii la Sua prima richiesta.',
    ],
    'list.eyebrow': [
      'Historique',
      'History',
      'Verlauf',
      'Historial',
      'Cronologia',
    ],
    'list.tabs': [
      'Type de demande',
      'Request type',
      'Art der Anfrage',
      'Tipo de solicitud',
      'Tipo di richiesta',
    ],
    'list.samples': [
      'Échantillons et experts',
      'Samples and experts',
      'Muster und Experten',
      'Muestras y expertos',
      'Campioni ed esperti',
    ],
    'list.orders': ['Commandes', 'Orders', 'Bestellungen', 'Pedidos', 'Ordini'],
    'fb.1': [
      'Le goût me convient',
      'The taste suits me',
      'Der Geschmack passt',
      'El sabor me convence',
      'Il gusto mi convince',
    ],
    'fb.2': [
      'Bonne tenue dans mon produit',
      'Holds up well in my product',
      'Gute Stabilität in meinem Produkt',
      'Buena estabilidad en mi producto',
      'Buona tenuta nel mio prodotto',
    ],
    'fb.3': [
      'Trop sucré',
      'Too sweet',
      'Zu süß',
      'Demasiado dulce',
      'Troppo dolce',
    ],
    'fb.4': [
      'Pas assez intense',
      'Not intense enough',
      'Nicht intensiv genug',
      'Poco intenso',
      'Poco intenso',
    ],
    'fb.5': [
      'Note trop artificielle',
      'Note too artificial',
      'Note zu künstlich',
      'Nota demasiado artificial',
      'Nota troppo artificiale',
    ],
    'fb.6': [
      'Je préfère une autre référence',
      'I’d prefer another flavour',
      'Ich bevorzuge ein anderes Aroma',
      'Prefiero otro aroma',
      'Preferisco un altro aroma',
    ],
    'demo.title': [
      'Aide de démonstration : fait avancer le statut',
      'Demo helper: moves the status forward',
      'Demo-Hilfe: setzt den Status weiter',
      'Ayuda de demostración: hace avanzar el estado',
      'Aiuto dimostrativo: fa avanzare lo stato',
    ],
    'demo.k': ['Démo', 'Demo', 'Demo', 'Demo', 'Demo'],
    'demo.v': [
      'étape suivante',
      'next step',
      'nächster Schritt',
      'paso siguiente',
      'passaggio successivo',
    ],
    'fb.eyebrow': [
      'Votre avis',
      'Your feedback',
      'Ihr Feedback',
      'Su opinión',
      'Il Suo parere',
    ],
    'fb.waiting': [
      'Vous pourrez donner votre avis et commander cette référence dès réception de l’échantillon.',
      'You can share feedback and order this flavour as soon as the sample arrives.',
      'Sobald das Muster da ist, können Sie Feedback geben und dieses Aroma bestellen.',
      'Podrá dar su opinión y pedir este aroma en cuanto reciba la muestra.',
      'Potrà dare il Suo parere e ordinare questo aroma appena ricevuto il campione.',
    ],
    'fb.h': [
      'Qu’avez-vous pensé de l’échantillon ?',
      'What did you think of the sample?',
      'Wie hat Ihnen das Muster gefallen?',
      '¿Qué le ha parecido la muestra?',
      'Cosa ne pensa del campione?',
    ],
    'fb.save': [
      'Enregistrer mon avis',
      'Save my feedback',
      'Feedback speichern',
      'Guardar mi opinión',
      'Salva il mio parere',
    ],
    'fb.saved': [
      'Avis enregistré. Merci, il est joint à votre dossier.',
      'Feedback saved. Thank you, it’s attached to your file.',
      'Feedback gespeichert. Danke, es liegt Ihren Unterlagen bei.',
      'Opinión guardada. Gracias, se ha añadido a su expediente.',
      'Parere salvato. Grazie, è allegato al Suo dossier.',
    ],
    'fb.pick': [
      'Choisissez au moins une appréciation.',
      'Choose at least one comment.',
      'Wählen Sie mindestens eine Bewertung.',
      'Elija al menos una valoración.',
      'Scelga almeno una valutazione.',
    ],
    'fb.order': [
      'Commander cette référence',
      'Order this flavour',
      'Dieses Aroma bestellen',
      'Pedir este aroma',
      'Ordina questo aroma',
    ],
    'det.notFound': [
      'Cette demande est introuvable.',
      'This request can’t be found.',
      'Diese Anfrage wurde nicht gefunden.',
      'No se encuentra esta solicitud.',
      'Questa richiesta non è stata trovata.',
    ],
    'det.orderNotFound': [
      'Cette commande est introuvable.',
      'This order can’t be found.',
      'Diese Bestellung wurde nicht gefunden.',
      'No se encuentra este pedido.',
      'Questo ordine non è stato trovato.',
    ],
    'det.back': [
      'Retour à mes demandes',
      'Back to my requests',
      'Zurück zu meinen Anfragen',
      'Volver a mis solicitudes',
      'Torna alle mie richieste',
    ],
    'det.yourOrder': [
      'Votre commande',
      'Your order',
      'Ihre Bestellung',
      'Su pedido',
      'Il Suo ordine',
    ],
    /* order */
    'order.notFound': [
      'Référence introuvable.',
      'Flavour not found.',
      'Aroma nicht gefunden.',
      'Aroma no encontrado.',
      'Aroma non trovato.',
    ],
    'order.helper': [
      'D’après votre projet : {units} ≈ {kg} par an',
      'From your project: {units} ≈ {kg} per year',
      'Laut Ihrem Projekt: {units} ≈ {kg} pro Jahr',
      'Según su proyecto: {units} ≈ {kg} al año',
      'In base al Suo progetto: {units} ≈ {kg} all’anno',
    ],
    'order.subFrom': [
      'comme votre commande {no} du {date}',
      'like your order {no} of {date}',
      'wie Ihre Bestellung {no} vom {date}',
      'como su pedido {no} del {date}',
      'come il Suo ordine {no} del {date}',
    ],
    'order.subReceived': [
      'échantillon reçu',
      'sample received',
      'Muster erhalten',
      'muestra recibida',
      'campione ricevuto',
    ],
    'order.subPending': [
      'échantillon en cours',
      'sample in progress',
      'Muster unterwegs',
      'muestra en curso',
      'campione in corso',
    ],
    'order.subCatalog': [
      'référence du catalogue',
      'catalogue flavour',
      'Aroma aus dem Katalog',
      'aroma del catálogo',
      'aroma del catalogo',
    ],
    'order.eyebrow': ['Commande', 'Order', 'Bestellung', 'Pedido', 'Ordine'],
    'order.qty': [
      'Quantité (kg)',
      'Quantity (kg)',
      'Menge (kg)',
      'Cantidad (kg)',
      'Quantità (kg)',
    ],
    'order.dec': [
      'Diminuer la quantité',
      'Decrease quantity',
      'Menge verringern',
      'Reducir la cantidad',
      'Diminuisci la quantità',
    ],
    'order.inc': [
      'Augmenter la quantité',
      'Increase quantity',
      'Menge erhöhen',
      'Aumentar la cantidad',
      'Aumenta la quantità',
    ],
    'order.pack': [
      'Conditionnement',
      'Pack size',
      'Gebinde',
      'Envase',
      'Confezione',
    ],
    'order.priceFrom': [
      'Tarif catalogue, fiche {id}',
      'List price, spec sheet {id}',
      'Listenpreis, Datenblatt {id}',
      'Precio de catálogo, ficha técnica {id}',
      'Prezzo di listino, scheda tecnica {id}',
    ],
    'order.delivery': [
      'Livraison estimée :',
      'Estimated delivery:',
      'Voraussichtliche Lieferung:',
      'Entrega estimada:',
      'Consegna stimata:',
    ],
    'order.internal': [
      'Votre référence interne',
      'Your internal reference',
      'Ihre interne Referenz',
      'Su referencia interna',
      'Il Suo riferimento interno',
    ],
    'order.autoT': [
      'Confirmée sans intervention, au tarif catalogue.',
      'Confirmed automatically, at list price.',
      'Ohne Rückfrage bestätigt, zum Listenpreis.',
      'Confirmado sin intervención, a precio de catálogo.',
      'Confermato senza intervento, al prezzo di listino.',
    ],
    'order.autoP': [
      'Aucune validation n’est nécessaire : vous recevez la date de livraison dès l’envoi.',
      'No approval needed: you get the delivery date as soon as you send.',
      'Keine Freigabe nötig: Sie erhalten das Lieferdatum direkt nach dem Absenden.',
      'No hace falta validación: recibe la fecha de entrega en cuanto envía.',
      'Non serve alcuna convalida: riceve la data di consegna appena invia.',
    ],
    'order.reviewT': [
      'Assignée à un commercial, qui confirme prix et planning sous 24 h ouvrées.',
      'Assigned to a sales rep, who confirms price and schedule within one business day.',
      'Einem Kundenberater zugewiesen, der Preis und Termine innerhalb eines Werktags bestätigt.',
      'Asignado a un comercial, que confirma precio y plazos en 24 h laborables.',
      'Assegnato a un commerciale, che conferma prezzo e tempi entro 24 ore lavorative.',
    ],
    'order.reviewP': [
      'Volume important : votre dossier complet lui est transmis. Rien à ressaisir.',
      'Large volume: your complete file is passed on. Nothing to re-enter.',
      'Großes Volumen: Ihre vollständigen Unterlagen werden übermittelt. Keine erneute Eingabe.',
      'Volumen importante: se le transmite su expediente completo. Nada que volver a introducir.',
      'Volume importante: il Suo dossier completo gli viene trasmesso. Niente da reinserire.',
    ],
    'order.rounded': [
      'Arrondi à {qty} ({count} × {pack}), selon les conditionnements de la fiche.',
      'Rounded up to {qty} ({count} × {pack}) to match the spec sheet’s pack sizes.',
      'Aufgerundet auf {qty} ({count} × {pack}), passend zu den Gebinden des Datenblatts.',
      'Redondeado a {qty} ({count} × {pack}) según los envases de la ficha técnica.',
      'Arrotondato a {qty} ({count} × {pack}) secondo le confezioni della scheda tecnica.',
    ],
    'order.qtyErr': [
      'Indiquez une quantité supérieure à 0, en kilos.',
      'Enter a quantity above 0, in kilos.',
      'Geben Sie eine Menge über 0 in Kilo an.',
      'Indique una cantidad superior a 0, en kilos.',
      'Indichi una quantità superiore a 0, in chili.',
    ],
    'order.why': [
      'Pourquoi : {reason}',
      'Why: {reason}',
      'Grund: {reason}',
      'Motivo: {reason}',
      'Motivo: {reason}',
    ],
    'order.suggest': [
      'Passer à {qty} ({count} × {pack})',
      'Switch to {qty} ({count} × {pack})',
      'Auf {qty} ({count} × {pack}) umstellen',
      'Cambiar a {qty} ({count} × {pack})',
      'Passa a {qty} ({count} × {pack})',
    ],
    'order.suggestWhy': [
      'et rester en commande directe',
      'and keep it a direct order',
      'und als Direktbestellung behalten',
      'y mantener el pedido directo',
      'e restare in ordine diretto',
    ],
    'order.reviewP2': [
      'Votre dossier complet lui est transmis. Rien à ressaisir.',
      'Your complete file is passed on. Nothing to re-enter.',
      'Ihre vollständigen Unterlagen werden übermittelt. Keine erneute Eingabe.',
      'Se le transmite su expediente completo. Nada que volver a introducir.',
      'Il Suo dossier completo gli viene trasmesso. Niente da reinserire.',
    ],
    'order.send': [
      'Envoyer la commande',
      'Send order',
      'Bestellung senden',
      'Enviar pedido',
      'Invia l’ordine',
    ],
    'fact.type': ['Type', 'Type', 'Art', 'Tipo', 'Tipo'],
    'fact.amount': ['Montant', 'Amount', 'Betrag', 'Importe', 'Importo'],
    'fact.price': ['Tarif', 'Price', 'Preis', 'Precio', 'Prezzo'],
    'fact.priceV': [
      '{price}/kg, catalogue',
      '{price}/kg, list price',
      '{price}/kg, Listenpreis',
      '{price}/kg, catálogo',
      '{price}/kg, listino',
    ],
    'fact.delivery': [
      'Livraison',
      'Delivery',
      'Lieferung',
      'Entrega',
      'Consegna',
    ],
    'fact.deliveredOn': [
      'Livrée le',
      'Delivered on',
      'Geliefert am',
      'Entregado el',
      'Consegnato il',
    ],
    'fact.deliveryEst': [
      'Livraison estimée',
      'Estimated delivery',
      'Voraussichtliche Lieferung',
      'Entrega estimada',
      'Consegna stimata',
    ],
    'fact.toConfirm': [
      'À confirmer par {who}',
      'To be confirmed by {who}',
      'Wird von {who} bestätigt',
      'Por confirmar por {who}',
      'Da confermare da {who}',
    ],
    'banner.review': [
      '<strong>Commande accompagnée, en revue.</strong> {promise}. Rien à ressaisir : le dossier complet est transmis.',
      '<strong>Assisted order, in review.</strong> {promise}. Nothing to re-enter: the complete file has been passed on.',
      '<strong>Begleitete Bestellung, in Prüfung.</strong> {promise}. Keine erneute Eingabe: Die vollständigen Unterlagen wurden übermittelt.',
      '<strong>Pedido acompañado, en revisión.</strong> {promise}. Nada que volver a introducir: se ha transmitido el expediente completo.',
      '<strong>Ordine assistito, in revisione.</strong> {promise}. Niente da reinserire: il dossier completo è stato trasmesso.',
    ],
    'banner.validated': [
      '<strong>Validée par votre commercial.</strong> {note}',
      '<strong>Approved by your sales rep.</strong> {note}',
      '<strong>Von Ihrem Kundenberater freigegeben.</strong> {note}',
      '<strong>Aprobado por su comercial.</strong> {note}',
      '<strong>Approvato dal Suo commerciale.</strong> {note}',
    ],
    'banner.validatedNote': [
      'Prix et planning confirmés.',
      'Price and schedule confirmed.',
      'Preis und Termine bestätigt.',
      'Precio y plazos confirmados.',
      'Prezzo e tempi confermati.',
    ],
    'banner.direct': [
      '<strong>Commande directe.</strong> Confirmée sans intervention, au tarif catalogue.',
      '<strong>Direct order.</strong> Confirmed automatically, at list price.',
      '<strong>Direktbestellung.</strong> Ohne Rückfrage bestätigt, zum Listenpreis.',
      '<strong>Pedido directo.</strong> Confirmado sin intervención, a precio de catálogo.',
      '<strong>Ordine diretto.</strong> Confermato senza intervento, al prezzo di listino.',
    ],
    /* expert */
    'ex.h1': [
      'Un expert Givaudan reprend votre demande',
      'A Givaudan expert takes over your request',
      'Ein Givaudan-Experte übernimmt Ihre Anfrage',
      'Un experto de Givaudan retoma su solicitud',
      'Un esperto Givaudan riprende la Sua richiesta',
    ],
    'ex.none': [
      '<strong>Je n’ai trouvé aucune référence du catalogue qui corresponde.</strong> Plutôt que de forcer une proposition, je passe le relais à un expert, avec tout ce que vous m’avez déjà dit.',
      '<strong>I found no catalogue flavour that matches.</strong> Rather than force a proposal, I’m handing over to an expert, with everything you’ve already told me.',
      '<strong>Ich habe kein passendes Aroma im Katalog gefunden.</strong> Statt einen Vorschlag zu erzwingen, übergebe ich an einen Experten, mit allem, was Sie mir bereits gesagt haben.',
      '<strong>No he encontrado ningún aroma del catálogo que encaje.</strong> En lugar de forzar una propuesta, paso el relevo a un experto con todo lo que ya me ha contado.',
      '<strong>Non ho trovato alcun aroma del catalogo corrispondente.</strong> Invece di forzare una proposta, passo il testimone a un esperto, con tutto ciò che mi ha già detto.',
    ],
    'ex.lead': [
      'Voici la synthèse qu’il recevra. Vous n’aurez rien à répéter.',
      'Here’s the summary they’ll receive. You won’t have to repeat anything.',
      'Diese Zusammenfassung erhält er. Sie müssen nichts wiederholen.',
      'Este es el resumen que recibirá. No tendrá que repetir nada.',
      'Ecco la sintesi che riceverà. Non dovrà ripetere nulla.',
    ],
    'ex.synth': [
      'Synthèse transmise à l’expert',
      'Summary sent to the expert',
      'Zusammenfassung für den Experten',
      'Resumen enviado al experto',
      'Sintesi trasmessa all’esperto',
    ],
    'ex.synthSub': [
      'Générée à partir de vos mots et de vos réponses',
      'Generated from your words and answers',
      'Aus Ihren Worten und Antworten erstellt',
      'Generado a partir de sus palabras y respuestas',
      'Generata dalle Sue parole e risposte',
    ],
    'ex.words': [
      'Vos mots',
      'Your words',
      'Ihre Worte',
      'Sus palabras',
      'Le Sue parole',
    ],
    'ex.spelled': [
      'Précisé en toutes lettres : {list}',
      'Spelled out: {list}',
      'Ausdrücklich angegeben: {list}',
      'Indicado textualmente: {list}',
      'Precisato per esteso: {list}',
    ],
    'ex.criteria': [
      'Critères compris',
      'Criteria understood',
      'Verstandene Kriterien',
      'Criterios entendidos',
      'Criteri compresi',
    ],
    'ex.noCriteria': [
      'Aucun critère identifié',
      'No criteria identified',
      'Keine Kriterien erkannt',
      'Ningún criterio identificado',
      'Nessun criterio identificato',
    ],
    'ex.toRefine': [
      'Reste à préciser : {list}',
      'Still to clarify: {list}',
      'Noch zu klären: {list}',
      'Queda por precisar: {list}',
      'Resta da precisare: {list}',
    ],
    'ex.deds': [
      'Déductions',
      'Inferences',
      'Ableitungen',
      'Deducciones',
      'Deduzioni',
    ],
    'ex.project': ['Projet', 'Project', 'Projekt', 'Proyecto', 'Progetto'],
    'ex.note': [
      'Un mot pour l’expert',
      'A note for the expert',
      'Eine Nachricht an den Experten',
      'Unas palabras para el experto',
      'Una nota per l’esperto',
    ],
    'ex.notePh': [
      'Ex. : lancement prévu au printemps, budget serré',
      'e.g. launch planned for spring, tight budget',
      'z. B. Markteinführung im Frühjahr geplant, knappes Budget',
      'Ej.: lanzamiento previsto en primavera, presupuesto ajustado',
      'Es.: lancio previsto in primavera, budget limitato',
    ],
    'ex.send': [
      'Envoyer à un expert',
      'Send to an expert',
      'An einen Experten senden',
      'Enviar a un experto',
      'Invia a un esperto',
    ],
  };
  /* Regions offered when NotaI18n is not there (same ids and labels as SPEC_V4 §1). */
  var LOCAL_REGIONS = [
    ['fr-FR', 'FR', 'France', 'fr', 'Français'],
    ['fr-BE', 'BE', 'Belgique', 'fr', 'Français'],
    ['fr-CH', 'CH', 'Suisse', 'fr', 'Français'],
    ['fr-CA', 'CA', 'Canada', 'fr', 'Français'],
    ['en-GB', 'GB', 'United Kingdom', 'en', 'English'],
    ['en-US', 'US', 'United States', 'en', 'English'],
    ['de-DE', 'DE', 'Deutschland', 'de', 'Deutsch'],
    ['de-AT', 'AT', 'Österreich', 'de', 'Deutsch'],
    ['de-CH', 'CH', 'Schweiz', 'de', 'Deutsch'],
    ['es-ES', 'ES', 'España', 'es', 'Español'],
    ['es-MX', 'MX', 'México', 'es', 'Español'],
    ['it-IT', 'IT', 'Italia', 'it', 'Italiano'],
  ].map(function (r) {
    return {
      id: r[0],
      country: r[1],
      countryLabel: r[2],
      lang: r[3],
      langLabel: r[4],
    };
  });
  var I18N =
    window.NotaI18n && typeof window.NotaI18n === 'object'
      ? window.NotaI18n
      : null;
  var local = { region: 'fr-FR', fns: [] };
  function i18nFn(name) {
    return I18N && typeof I18N[name] === 'function' ? I18N[name] : null;
  }
  function regions() {
    var r = I18N && I18N.REGIONS;
    return Array.isArray(r) && r.length ? r : LOCAL_REGIONS;
  }
  function regionId() {
    var r = I18N ? I18N.region : local.region;
    if (r && typeof r === 'object') r = r.id;
    return typeof r === 'string' && r ? r : 'fr-FR';
  }
  function regionObj(id) {
    id = id || regionId();
    return (
      regions().find(function (r) {
        return r.id === id;
      }) ||
      LOCAL_REGIONS.find(function (r) {
        return r.id === id;
      }) ||
      LOCAL_REGIONS[0]
    );
  }
  function regionCountry(r) {
    r = r || regionObj();
    return r.country || String(r.id || '').split('-')[1] || 'FR';
  }
  function lang() {
    var l =
      I18N && typeof I18N.lang === 'string' ? I18N.lang : regionObj().lang;
    return LANGS.indexOf(l) >= 0 ? l : 'fr';
  }
  function setRegion(id) {
    var fn = i18nFn('setRegion');
    if (fn) {
      safe(function () {
        fn.call(I18N, id);
      });
      return;
    }
    if (local.region === id) return;
    local.region = id;
    var l = regionObj(id).lang;
    if (typeof E.setLang === 'function')
      safe(function () {
        E.setLang(l);
      });
    try {
      localStorage.setItem('nota.region', id);
    } catch {
      /* private mode */
    }
    local.fns.slice().forEach(function (f) {
      safe(function () {
        f(regionObj(id));
      });
    });
  }
  function onLocale(fn) {
    var on = i18nFn('onChange');
    if (on)
      return safe(function () {
        return on.call(I18N, fn);
      }, null);
    local.fns.push(fn);
    return function () {
      local.fns = local.fns.filter(function (x) {
        return x !== fn;
      });
    };
  }
  function interp(s, vars) {
    if (!vars) return s;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) {
      return vars[k] != null ? vars[k] : m;
    });
  }
  function li() {
    var i = LANGS.indexOf(lang());
    return i < 0 ? 0 : i;
  }
  function rowOf(key) {
    var row = STR[key];
    if (!row) return null;
    var v = row[li()];
    return v == null ? row[0] : v;
  }
  /* t(): plain text in the active language (French typography only in French). */
  var viaI18n = !!(i18nFn('t') && i18nFn('register'));
  function t(key, vars) {
    if (viaI18n && STR[key]) return I18N.t('app.' + key, vars || undefined);
    var s = rowOf(key);
    if (s == null) return key;
    if (Array.isArray(s)) s = s[1];
    return typo(interp(s, vars));
  }
  var plural = {};
  function tn(key, n, vars) {
    if (viaI18n && STR[key] && i18nFn('tn'))
      return I18N.tn('app.' + key, n, vars || undefined);
    var s = rowOf(key);
    if (s == null) return key;
    if (Array.isArray(s)) {
      var l = lang(),
        pr =
          plural[l] ||
          (plural[l] =
            typeof Intl.PluralRules === 'function'
              ? new Intl.PluralRules(l)
              : null);
      s = (pr ? pr.select(n) === 'one' : n === 1) ? s[0] : s[1];
    }
    return typo(interp(s, Object.assign({ n: num(n) }, vars || {})));
  }
  /* th(): trusted template from STR (may hold <b>/<strong>), escaped variables. */
  function th(key, vars) {
    var ev = {};
    Object.keys(vars || {}).forEach(function (k) {
      ev[k] = esc(vars[k]);
    });
    return t(key, ev);
  }
  function tx(key, vars) {
    return esc(t(key, vars));
  }
  /* Keyboard hints with the right key names per language. */
  function kbdHTML(key) {
    var map = {
      enter: t('key.enter'),
      shift: t('key.shift'),
      esc: t('key.esc'),
      up: '↑',
      down: '↓',
    };
    return esc(rowOf(key) || key)
      .replace(/\{(enter|shift|esc|up|down)\}/g, function (m, k) {
        return '<kbd>' + esc(map[k]) + '</kbd>';
      })
      .replace(/ \+ /g, NB + '+' + NB);
  }
  /* register the table with NotaI18n (the 'app' namespace), so its tooling sees every client string */
  (function registerStrings() {
    var reg = i18nFn('register');
    if (!reg) return;
    var table = {};
    LANGS.forEach(function (l, i) {
      var out = (table[l] = {});
      Object.keys(STR).forEach(function (k) {
        var v = STR[k][i];
        if (v == null) v = STR[k][0];
        out[k] = Array.isArray(v) ? { one: v[0], other: v[1] } : v;
      });
    });
    safe(function () {
      reg.call(I18N, 'app', table);
    });
  })();

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  /* Fix spacing of any string (ours or the engine's) to French rules. */
  function typo(s) {
    s = String(s == null ? '' : s);
    if (I18N && typeof I18N.typo === 'function') {
      s = safe(function () {
        return I18N.typo(s);
      }, s);
      if (lang() !== 'fr') return s;
    }
    s = s.replace(/'/g, '’');
    if (lang() !== 'fr') return s;
    if (loc() === 'fr-CA') return s.replace(/€ HT/g, '€' + NB + 'HT');
    return s
      .replace(/[ \u00a0]([?!;:»])/g, NN + '$1')
      .replace(/«[ \u00a0]/g, '«' + NN)
      .replace(/(\d) (?=\d{3}(?!\d))/g, '$1' + NN)
      .replace(
        /(\d) (?=(?:kg|g|cl|L|€|%|j|h|M|unités|salariés)(?![A-Za-zÀ-ÿ]))/g,
        '$1' + NB,
      )
      .replace(/€ HT/g, '€' + NB + 'HT')
      .replace(/n° /g, 'n°' + NB);
  }
  function T(s) {
    return esc(typo(s));
  }
  function cap(s) {
    s = String(s || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function plain(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  /* Formats follow the region (fr-CH ≠ fr-FR, en-US ≠ en-GB); NotaI18n formatters win when they are there. */
  var nf0, nf1, nf2, pf1, cmpf, cur0, cur2, dfDay, dfLong, dfTime, rtf;
  function loc() {
    return regionId();
  }
  function buildFormats() {
    var L = loc();
    var nf = function (o) {
      try {
        return new Intl.NumberFormat(L, o);
      } catch {
        return new Intl.NumberFormat('fr-FR', o);
      }
    };
    var df = function (o) {
      try {
        return new Intl.DateTimeFormat(L, o);
      } catch {
        return new Intl.DateTimeFormat('fr-FR', o);
      }
    };
    nf0 = nf({ maximumFractionDigits: 0 });
    nf1 = nf({ maximumFractionDigits: 1 });
    nf2 = nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
    pf1 = nf({ style: 'percent', maximumFractionDigits: 1 });
    cmpf = safe(function () {
      return nf({ notation: 'compact', maximumFractionDigits: 1 });
    }, nf1);
    cur0 = nf({
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    cur2 = nf({
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    dfDay = df({ day: 'numeric', month: 'short' });
    dfLong = df({ day: 'numeric', month: 'long' });
    dfTime = df({ hour: '2-digit', minute: '2-digit' });
    rtf =
      typeof Intl.RelativeTimeFormat === 'function'
        ? safe(function () {
            return new Intl.RelativeTimeFormat(L, { numeric: 'auto' });
          }, null)
        : null;
  }
  buildFormats();
  function fmtNum(v, o) {
    var f = i18nFn('num');
    if (f) {
      var s = safe(function () {
        return f.call(I18N, v, o);
      }, null);
      if (typeof s === 'string' && s) return s;
    }
    return (
      o && o.maximumFractionDigits === 1
        ? nf1
        : o && o.minimumFractionDigits === 2
          ? nf2
          : nf0
    ).format(v);
  }
  function num(n) {
    return fmtNum(Math.round(n || 0), { maximumFractionDigits: 0 });
  }
  function dec1(n) {
    return fmtNum(n || 0, { maximumFractionDigits: 1 });
  }
  function kgDecimals(v) {
    return v > 0 && v < 10 && Math.abs(v - Math.round(v)) > 0.04 ? 1 : 0;
  }
  function kg(v) {
    return (kgDecimals(v) ? dec1(v) : num(v || 0)) + NB + 'kg';
  }
  function eur(v) {
    var m = i18nFn('money'),
      d = v > 0 && v < 10 && Math.abs(v - Math.round(v)) > 0.004 ? 2 : 0;
    if (m) {
      var s = safe(function () {
        return m.call(I18N, d ? v : Math.round(v || 0), { decimals: d });
      }, null);
      if (typeof s === 'string' && s) return s;
    }
    return (d ? cur2 : cur0).format(d ? v : Math.round(v || 0));
  }
  function eurHT(v) {
    return t('money.net', { amount: eur(v) });
  }
  function perKg(v) {
    return t('money.perKg', { price: eur(v) });
  }
  function quote(s) {
    var q = i18nFn('quote');
    return q
      ? safe(
          function () {
            return q.call(I18N, s);
          },
          '« ' + s + ' »',
        )
      : typo('« ' + s + ' »');
  }
  function pct(v) {
    var f = i18nFn('pct');
    if (f) {
      var s = safe(function () {
        return f.call(I18N, Math.round((v || 0) * 10) / 10);
      }, null);
      if (typeof s === 'string' && s) return s;
    }
    return pf1.format((v || 0) / 100);
  }
  function asDate(d) {
    var x = d instanceof Date ? d : new Date(d);
    return isNaN(x) ? null : x;
  }
  function i18nDate(x, preset) {
    var f = i18nFn('date');
    if (!f) return null;
    var s = safe(function () {
      return f.call(I18N, x, preset);
    }, null);
    return typeof s === 'string' && s ? s : null;
  }
  function day(d) {
    var x = asDate(d);
    return x ? i18nDate(x) || dfDay.format(x) : '';
  }
  function dayLong(d) {
    var x = asDate(d);
    return x
      ? i18nDate(x, { day: 'numeric', month: 'long' }) || dfLong.format(x)
      : '';
  }
  function dayTime(d) {
    var x = asDate(d);
    return x
      ? i18nDate(x, 'dateTime') || dfDay.format(x) + ', ' + dfTime.format(x)
      : '';
  }
  /* « il y a 3 mois » / « 3 months ago » — relative age of a past date */
  function ago(d) {
    var x = asDate(d);
    if (!x) return '';
    var rel = i18nFn('relative');
    if (rel) {
      var s = safe(function () {
        return rel.call(I18N, x);
      }, null);
      if (typeof s === 'string' && s) return s;
    }
    var days = Math.round((Date.now() - x.getTime()) / 864e5);
    var unit = 'day',
      n = days;
    if (days >= 56) {
      unit = 'month';
      n = Math.round(days / 30.4);
    } else if (days >= 14) {
      unit = 'week';
      n = Math.round(days / 7);
    }
    if (days <= 0) n = 0;
    if (rtf) return rtf.format(-n, unit);
    return dayLong(x);
  }
  /* "2 M", "2M", "2 Mio." — compact label for big unit counts */
  function unitsShort(n) {
    return n >= 1e6 ? cmpf.format(n) : num(n);
  }
  function no(n) {
    return t('no', { n: n });
  }

  /* ───────────────────────── Icons ─────────────────────────
     App glyphs (20 px grid, 1.5 px stroke) + the shared premium set (`NotaIcons`) for flavours, products, targets. */
  var ICON = {
    arrowRight: 'M4 10h12M11.5 5.5 16 10l-4.5 4.5',
    arrowLeft: 'M16 10H4M8.5 5.5 4 10l4.5 4.5',
    arrowUpRight: 'M7 13l6-6M8 7h5v5',
    x: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
    check: 'M4.5 10.5 8 14l7.5-8',
    plus: 'M10 4v12M4 10h12',
    minus: 'M4 10h12',
    mic: 'M10 2.8a2.4 2.4 0 0 0-2.4 2.4v4.3a2.4 2.4 0 0 0 4.8 0V5.2A2.4 2.4 0 0 0 10 2.8zM5 9.6a5 5 0 0 0 10 0M10 14.6v2.6M7.4 17.2h5.2',
    pencil:
      'M3.6 16.4l.8-3.3 8.8-8.8a1.6 1.6 0 0 1 2.3 0l.2.2a1.6 1.6 0 0 1 0 2.3l-8.8 8.8zM11.9 5.6l2.5 2.5',
    shield:
      'M10 2.8l5.5 2v4.6c0 3.4-2.2 6.3-5.5 7.8-3.3-1.5-5.5-4.4-5.5-7.8V4.8zM7.4 9.9l1.9 1.9 3.4-3.6',
    flask:
      'M7.6 3h4.8M8.5 3v4.6l-4 6.9A1.6 1.6 0 0 0 5.9 17h8.2a1.6 1.6 0 0 0 1.4-2.5l-4-6.9V3M6.5 12h7',
    box: 'M10 2.8l6 3.2v8l-6 3.2L4 14V6zM4.2 6.1 10 9.2l5.8-3.1M10 9.2V17',
    refresh:
      'M15.6 8.2A5.8 5.8 0 0 0 5 6.3L4 7.6M4 4.4v3.2h3.2M4.4 11.8A5.8 5.8 0 0 0 15 13.7l1-1.3M16 15.6v-3.2h-3.2',
    doc: 'M5.5 2.8h6l3 3v10.6a.8.8 0 0 1-.8.8H5.5a.8.8 0 0 1-.8-.8V3.6a.8.8 0 0 1 .8-.8zM11.5 2.8v3h3M7.4 10h5.2M7.4 13h5.2',
    info: 'M10 17.2a7.2 7.2 0 1 0 0-14.4 7.2 7.2 0 0 0 0 14.4zM10 9.4v4M10 6.6v.2',
    chevron: 'M7.5 4.5 13 10l-5.5 5.5',
    spark:
      'M9 3.2l1.4 3.9 3.9 1.4-3.9 1.4L9 13.8 7.6 9.9 3.7 8.5l3.9-1.4zM15 12.6l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z',
    person:
      'M10 10.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4.2 16.8c.5-2.7 2.9-4.4 5.8-4.4s5.3 1.7 5.8 4.4',
    building:
      'M4.5 17V4.2a.8.8 0 0 1 .8-.8h6.4a.8.8 0 0 1 .8.8V17M12.5 8.5h2.4a.8.8 0 0 1 .8.8V17M3 17h14M7.2 6.6h2.6M7.2 9.6h2.6M7.2 12.6h2.6',
    bulb: 'M7.8 14.4h4.4M8.6 17h2.8M10 3a4.8 4.8 0 0 0-2.9 8.6c.5.4.7.9.7 1.5v1.3h4.4v-1.3c0-.6.2-1.1.7-1.5A4.8 4.8 0 0 0 10 3z',
    relay: 'M4 14.5c0-4 2.5-6.6 7-6.6h5M12.5 4.4 16 7.9l-3.5 3.5',
    clock:
      'M10 17.2a7.2 7.2 0 1 0 0-14.4 7.2 7.2 0 0 0 0 14.4zM10 6v4.2l2.8 1.7',
    forward: 'M4.5 5.5 10 10l-5.5 4.5zM10.5 5.5 16 10l-5.5 4.5z',
    bolt: 'M11 2.8 4.8 11h4.4L8.6 17.2 15.2 9h-4.6z',
    team: 'M7.4 9.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM2.8 16c.4-2.3 2.2-3.8 4.6-3.8s4.2 1.5 4.6 3.8M13 9.4a2.3 2.3 0 1 0-.8-4.5M14 12.3c1.7.3 2.9 1.6 3.2 3.5',
    search:
      'M9 15.2a6.2 6.2 0 1 0 0-12.4 6.2 6.2 0 0 0 0 12.4zM13.5 13.5 17 17',
    history:
      'M3.6 10a6.4 6.4 0 1 0 1.9-4.5L3.6 7.4M3.6 4v3.4H7M10 6.6v3.6l2.4 1.5',
    sliders: 'M4 6h7M15 6h1M4 14h1M9 14h7M13 4v4M7 12v4',
    phone:
      'M6.2 3.2h-1.6a1.2 1.2 0 0 0-1.2 1.3c.6 6.4 5.7 11.5 12.1 12.1a1.2 1.2 0 0 0 1.3-1.2v-1.6a1 1 0 0 0-.8-1l-2.6-.6a1 1 0 0 0-1 .3l-1 1a9.6 9.6 0 0 1-4.3-4.3l1-1a1 1 0 0 0 .3-1l-.6-2.6a1 1 0 0 0-1-.8z',
    mail: 'M3.4 5.4h13.2v9.2a.8.8 0 0 1-.8.8H4.2a.8.8 0 0 1-.8-.8zM3.6 5.8 10 11l6.4-5.2',
    globe:
      'M10 17.2a7.2 7.2 0 1 0 0-14.4 7.2 7.2 0 0 0 0 14.4zM2.8 10h14.4M10 2.8c1.9 2 2.9 4.4 2.9 7.2s-1 5.2-2.9 7.2c-1.9-2-2.9-4.4-2.9-7.2s1-5.2 2.9-7.2z',
    updown: 'M6.5 8 10 4.5 13.5 8M6.5 12l3.5 3.5 3.5-3.5',
    trend: 'M3.5 13.5l4-4 3 3 6-6M12.5 6.5h4v4',
    pin: 'M10 17.2s5.2-4.7 5.2-8.6a5.2 5.2 0 0 0-10.4 0c0 3.9 5.2 8.6 5.2 8.6zM10 10.4a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  };
  function ico(name, cls) {
    return (
      '<svg class="c-ico' +
      (cls ? ' ' + cls : '') +
      '" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="' +
      ICON[name] +
      '"/></svg>'
    );
  }
  var Icons = window.NotaIcons || null;
  /* A NotaIcons glyph in a sized wrapper; falls back to a neutral drop when the icon set is absent. */
  function nIcon(id, cls) {
    var svg = '';
    var fam = /^family:/.test(id || '') ? String(id).slice(7) : null;
    if (fam && Icons && typeof Icons.family === 'function')
      svg = safe(function () {
        return Icons.family(fam, { size: 24 });
      }, '');
    else if (fam) id = fam;
    if (!svg && Icons && typeof Icons.svg === 'function')
      svg = safe(function () {
        return Icons.svg(id || 'drop', { size: 24 });
      }, '');
    if (!svg)
      svg =
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5c2.9 3.6 5.5 6.9 5.5 10a5.5 5.5 0 0 1-11 0c0-3.1 2.6-6.4 5.5-10z"/></svg>';
    return (
      '<span class="c-ni' +
      (cls ? ' ' + cls : '') +
      '" aria-hidden="true">' +
      svg +
      '</span>'
    );
  }
  function uiIcon(id, fallback, cls) {
    if (
      Icons &&
      typeof Icons.has === 'function' &&
      safe(function () {
        return Icons.has(id);
      }, false)
    )
      return nIcon(id, cls);
    return ico(fallback, cls);
  }

  /* ───────────────────────── Motion kit access (never let an animation break the journey) ───────────────────────── */
  var reducedMq = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };
  function reduced() {
    return !!RM.reduced || reducedMq.matches;
  }
  function has(name) {
    return typeof RM[name] === 'function';
  }
  function safe(fn, fallback) {
    try {
      var r = fn();
      return r === undefined ? fallback : r;
    } catch {
      return fallback;
    }
  }
  var Mo = {
    transition: function (fn) {
      if (has('transition') && !reduced()) {
        var ran = false;
        var once = function () {
          if (!ran) {
            ran = true;
            fn();
          }
        };
        try {
          var p = RM.transition(once);
          if (p && p.catch) p.catch(function () {});
        } catch {
          /* fall through */
        }
        if (!ran) setTimeout(once, 400);
        return;
      }
      return fn();
    },
    reveal: function (root) {
      if (has('reveal'))
        safe(function () {
          RM.reveal(root);
        });
    },
    waveform: function (el, o) {
      var h =
        has('waveform') && el
          ? safe(function () {
              return RM.waveform(el, o);
            }, null)
          : null;
      return (
        h || {
          start: function () {},
          stop: function () {},
          pulse: function () {},
          destroy: function () {},
        }
      );
    },
    typeInto: function (el, text, o) {
      if (has('typeInto')) {
        var p = safe(function () {
          return RM.typeInto(el, text, o);
        }, null);
        if (p && p.then) return p;
      }
      el.value = text;
      if (o && o.onTick) o.onTick(text);
      return Promise.resolve();
    },
    gauge: function (el, o) {
      var h = has('gauge')
        ? safe(function () {
            return RM.gauge(el, o);
          }, null)
        : null;
      return (
        h || {
          set: function (p, l) {
            el.textContent = pct(p) + ' · ' + l;
          },
        }
      );
    },
    countUp: function (el, to, o) {
      if (!el) return;
      o = Object.assign({ locale: loc() }, o || {});
      if (has('countUp')) {
        var ok = safe(function () {
          RM.countUp(el, to, o);
          return true;
        }, false);
        if (ok) return;
      }
      var d = o.decimals || 0;
      el.textContent =
        (o.prefix || '') +
        new Intl.NumberFormat(o.locale, {
          minimumFractionDigits: d,
          maximumFractionDigits: d,
        }).format(to) +
        (o.suffix || '');
    },
    flyChip: function (rect, toEl, label) {
      if (has('flyChip') && rect && toEl && !reduced()) {
        var p = safe(function () {
          return RM.flyChip(rect, toEl, label);
        }, null);
        if (p && p.then) return p.catch(function () {});
      }
      return Promise.resolve();
    },
    lab: function (el, o) {
      var h = has('lab')
        ? safe(function () {
            return RM.lab(el, o);
          }, null)
        : null;
      return (
        h || {
          done: new Promise(function (res) {
            setTimeout(res, 400);
          }),
          skip: function () {},
        }
      );
    },
    tubes: function (el, o) {
      return has('tubes')
        ? safe(function () {
            return RM.tubes(el, o);
          }, null)
        : null;
    },
    celebrate: function (el, o) {
      if (has('celebrate')) {
        var p = safe(function () {
          return RM.celebrate(el, o);
        }, null);
        if (p && p.then) return p.catch(function () {});
      }
      return Promise.resolve();
    },
    timeline: function (el) {
      return has('timeline')
        ? safe(function () {
            return RM.timeline(el);
          }, null)
        : null;
    },
    aromaField: function (el, o) {
      return has('aromaField')
        ? safe(function () {
            return RM.aromaField(el, o);
          }, null)
        : null;
    },
    orbit: function (el, o) {
      return has('orbit')
        ? safe(function () {
            return RM.orbit(el, o);
          }, null)
        : null;
    },
    tilt: function (els, o) {
      if (!has('tilt') || !els || reduced()) return null;
      return safe(function () {
        return RM.tilt(els, o || { max: 6 });
      }, null);
    },
  };

  /* Handles created by the current screen (canvas scenes, timers, typing…) — destroyed on every screen change. */
  var live = [];
  function own(h) {
    if (h) live.push(h);
    return h;
  }
  function later(fn, ms) {
    var t = setTimeout(fn, ms);
    live.push({
      destroy: function () {
        clearTimeout(t);
      },
    });
    return t;
  }
  function teardown() {
    live.splice(0).forEach(function (h) {
      safe(function () {
        if (typeof h === 'function') h();
        else if (h.destroy) h.destroy();
        else if (h.skip) h.skip();
        else if (h.cancel) h.cancel();
        else if (h.stop) h.stop();
      });
    });
  }

  /* ───────────────────────── State ───────────────────────── */
  var state = {
    view: 'home',
    lastStep: 0, // previous stepper position, so progress animates from it
    draft: null, // the request being composed (text, engine state, project, picks)
    listTab: 'samples',
    requestId: null,
    orderId: null,
    orderForm: null,
    done: null, // payload of the confirmation screens
    expertReason: null,
    seed: null, // text handed to the next composer (Ajuster, Inspirations, edit)
  };

  function account() {
    return Store.account || {};
  }
  function contact() {
    return account().contact || {};
  }
  function company() {
    return account().company || {};
  }
  function refById(id) {
    return (
      (E.CATALOG || []).find(function (r) {
        return r.id === id;
      }) || null
    );
  }
  function label(slot, value) {
    var L = (E.LABELS || {})[slot];
    var v = L && L[value];
    if (v && typeof v === 'object') return v.label || v.name || String(value);
    return v || String(value || '');
  }
  function threshold() {
    return (Store.settings && Store.settings.reviewThresholdEur) || 5000;
  }

  function newDraft(text) {
    return {
      text: text || '',
      analysis: null,
      q: null,
      stack: [],
      phase: 'questions',
      anchor: null,
      project: null,
      rec: null,
      pick: 0,
      note: null,
      address: account().address || '',
      sentId: null,
    };
  }
  function draft() {
    if (!state.draft) state.draft = newDraft('');
    return state.draft;
  }

  /* ───────────────────────── Router: one plain hash per client step + #givaudan (QA M1) ─────────────────────────
     Every screen change pushes #accueil, #besoin, #precisions… so browser Back / Forward move between steps; the journey
     (draft, screen, store actions) is snapshotted in sessionStorage and restored on reload. */
  var HASH = {
    home: 'accueil',
    need: 'besoin',
    clarify: 'precisions',
    analyse: 'analyse',
    proposals: 'propositions',
    request: 'demande',
    sent: 'demande-envoyee',
    expert: 'expert',
    expertSent: 'expert-envoye',
    list: 'demandes',
    sample: 'suivi',
    order: 'commande',
    orderDone: 'commande-envoyee',
    orderDetail: 'commande-suivi',
  };
  function safeId(id) {
    return String(id || '').replace(/[^A-Za-z0-9-]/g, '');
  }
  function hashOf(view) {
    var h = HASH[view] || 'accueil';
    if (view === 'sample' && state.requestId)
      h += '-' + safeId(state.requestId);
    if (view === 'orderDetail' && state.orderId)
      h += '-' + safeId(state.orderId);
    return '#' + h;
  }
  function parseHash(h) {
    h = String(h || '').replace(/^#/, '');
    if (!h || h === 'client') return null;
    if (h === 'givaudan') return { sales: true };
    var views = Object.keys(HASH);
    for (var i = 0; i < views.length; i++)
      if (h === HASH[views[i]]) return { view: views[i] };
    if (h.indexOf('commande-suivi-') === 0)
      return { view: 'orderDetail', id: h.slice(15) };
    if (h.indexOf('suivi-') === 0) return { view: 'sample', id: h.slice(6) };
    return null;
  }
  function writeHash(view, replace) {
    var h = hashOf(view);
    if (location.hash === h) return;
    try {
      history[replace ? 'replaceState' : 'pushState'](null, '', h);
    } catch {
      /* file:// sandboxes */
    }
  }
  /* Can this screen be shown with the state we have? Otherwise the closest one that can. */
  function viewFor(p) {
    var v = p.view,
      d = state.draft;
    if (v === 'sample') {
      if (p.id) state.requestId = p.id;
      return reqById(state.requestId) ? v : 'list';
    }
    if (v === 'orderDetail') {
      if (p.id) state.orderId = p.id;
      return orderById(state.orderId) ? v : 'list';
    }
    if (v === 'clarify' || v === 'expert') return d && d.text ? v : 'need';
    if (v === 'analyse') {
      if (d && d.q) {
        d.phase = 'project';
        return 'clarify';
      }
      return 'need';
    }
    if (v === 'proposals' || v === 'request')
      return d && d.q && d.project && d.project.done
        ? v
        : d && d.text
          ? 'clarify'
          : 'need';
    if (v === 'sent' || v === 'expertSent' || v === 'orderDone')
      return state.done ? v : 'home';
    if (v === 'order') return state.orderForm ? v : 'home';
    return v;
  }
  var salesMounted = false;
  function showSales() {
    teardown();
    closeRegion(true);
    $client.hidden = true;
    $sales.hidden = false;
    if (window.NotaSales && typeof window.NotaSales.mount === 'function') {
      if (!salesMounted) {
        salesMounted = true;
        safe(function () {
          window.NotaSales.mount($sales);
        });
      }
    } else {
      $sales.innerHTML =
        '<div class="c-backstage-empty"><div><p class="ui-eyebrow">' +
        tx('backstage.k') +
        ' · ' +
        tx('backstage.v') +
        '</p>' +
        '<h1>' +
        tx('sales.title') +
        '</h1><p>' +
        tx('sales.body') +
        '</p>' +
        '<a class="ui-btn ui-btn--lime" href="#client">' +
        ico('arrowLeft') +
        tx('sales.back') +
        '</a></div></div>';
    }
    window.scrollTo(0, 0);
  }
  function route() {
    var p = parseHash(location.hash);
    if (p && p.sales) return showSales();
    if (salesMounted) {
      salesMounted = false;
      safe(function () {
        window.NotaSales.unmount();
      });
    }
    var was = $client.hidden;
    $sales.hidden = true;
    $client.hidden = false;
    if (p && p.view) {
      var v = viewFor(p);
      if (
        v !== state.view ||
        (p.id && (v === 'sample' || v === 'orderDetail'))
      ) {
        if (v === 'home' || v === 'list') state.lastStep = 0;
        return go(v, null, { fromHistory: true, replace: v !== p.view });
      }
    }
    if (was || !$screen.firstChild || state.stale) paint();
    writeHash(state.view, true);
  }

  function go(view, patch, opts) {
    opts = opts || {};
    if (patch)
      Object.keys(patch).forEach(function (k) {
        state[k] = patch[k];
      });
    var prev = state.view;
    state.view = view;
    if (FLOW[view]) state.flowView = view;
    if (
      view !== 'need' &&
      view !== 'clarify' &&
      view !== 'request' &&
      view !== 'expert'
    )
      clearUndo();
    if (!opts.fromHistory || opts.replace)
      writeHash(
        view,
        opts.replace ||
          prev === 'analyse' ||
          view === 'sent' ||
          view === 'expertSent' ||
          view === 'orderDone' ||
          prev === view,
      );
    saveSession();
    Mo.transition(function () {
      teardown();
      paint();
    });
  }

  function paint(opts) {
    opts = opts || {};
    state.stale = false;
    var v = VIEWS[state.view] || VIEWS.home;
    var landing = state.view === 'home';
    closeRegion(true);
    $screen.classList.toggle('is-landing', landing);
    if ($main) $main.classList.toggle('is-landing', landing);
    try {
      $screen.innerHTML = v.html();
    } catch (err) {
      // never a dead end: a calm fallback with a way out
      if (window.console && console.warn)
        console.warn('[nota] screen', state.view, err);
      v = { nav: 'home' };
      $screen.classList.remove('is-landing');
      if ($main) $main.classList.remove('is-landing');
      $screen.innerHTML =
        '<div class="ui-card ui-card--dashed c-empty"><p>' +
        tx('err.screen') +
        '</p>' +
        '<p style="margin-top:16px"><button type="button" class="ui-btn ui-btn--ghost" data-act="quit">' +
        tx('common.backHome') +
        '</button></p></div>';
    }
    document.querySelectorAll('[data-nav]').forEach(function (b) {
      var on = b.getAttribute('data-nav') === v.nav;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (!opts.keepScroll) window.scrollTo(0, 0);
    syncStepper(v.step || 0);
    if (v.mount)
      safe(function () {
        v.mount($screen);
      });
    if (!opts.quiet) Mo.reveal($screen);
  }

  /* ───────────────────────── Session snapshot (QA M1): reload keeps the journey ───────────────────────── */
  var SESSION_KEY = 'nota.v4.session';
  var actionLog = [],
    replaying = false,
    saveTimer = 0;
  /* Store mutations are logged (client and Vue Givaudan alike) and replayed on reload: same ids, same story. */
  (function wrapStore() {
    [
      'createSample',
      'createExpert',
      'createOrder',
      'setFeedback',
      'advance',
      'salesDecision',
      'setThreshold',
      'assign',
    ].forEach(function (name) {
      var fn = Store[name];
      if (typeof fn !== 'function') return;
      safe(function () {
        Store[name] = function () {
          var args = [].slice.call(arguments);
          var out = fn.apply(Store, args);
          if (!replaying) {
            try {
              actionLog.push({ f: name, a: JSON.parse(JSON.stringify(args)) });
            } catch {
              /* not serialisable */
            }
            saveSession();
          }
          return out;
        };
      });
    });
  })();
  function snapshot() {
    var d = state.draft;
    var draftCopy = null;
    if (d) {
      draftCopy = Object.assign({}, d);
      draftCopy.rec = null;
      draftCopy.sending = false;
    }
    return {
      v: 4,
      view: state.view,
      region: regionId(),
      draft: draftCopy,
      listTab: state.listTab,
      requestId: state.requestId,
      orderId: state.orderId,
      orderForm: state.orderForm,
      done: state.done,
      expertReason: state.expertReason,
      homeText: state.homeText || '',
      log: actionLog,
    };
  }
  function saveSession() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(snapshot()));
      } catch {
        /* storage off or full */
      }
    }, 120);
  }
  function restoreSession() {
    var s = null;
    try {
      s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    } catch {
      s = null;
    }
    if (!s || s.v !== 4) return false;
    if (Array.isArray(s.log) && s.log.length) {
      replaying = true;
      s.log.forEach(function (x) {
        if (x && typeof Store[x.f] === 'function')
          safe(function () {
            Store[x.f].apply(Store, x.a || []);
          });
      });
      replaying = false;
      actionLog = s.log.slice();
    }
    [
      'draft',
      'listTab',
      'requestId',
      'orderId',
      'orderForm',
      'done',
      'expertReason',
      'homeText',
    ].forEach(function (k) {
      if (s[k] != null) state[k] = s[k];
    });
    if (s.view && VIEWS[s.view]) state.view = s.view;
    if (
      s.region &&
      s.region !== regionId() &&
      regions().some(function (r) {
        return r.id === s.region;
      })
    )
      setRegion(s.region);
    return true;
  }
  window.addEventListener('pagehide', function () {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(snapshot()));
    } catch {
      /* ignore */
    }
  });

  /* ───────────────────────── Stepper ───────────────────────── */
  function stepName(n) {
    return t('step.' + n);
  }
  function stepClass(n, at) {
    return n < at ? ' is-done' : n === at ? ' is-current' : '';
  }
  /* Rendered at the previous position, then moved to the new one on the next frame so the rail animates. */
  function flowbar(step) {
    var from = state.lastStep || step;
    var h =
      '<div class="c-flowbar" data-flowbar>' +
      '<button type="button" class="ui-iconbtn" data-act="flow-back" aria-label="' +
      tx('step.prev') +
      '">' +
      ico('arrowLeft') +
      '</button>' +
      '<ol class="c-stepper" aria-label="' +
      tx('step.list') +
      '">';
    [1, 2, 3, 4].forEach(function (n) {
      var name = esc(stepName(n));
      h +=
        '<li class="c-step' +
        stepClass(n, from) +
        '" data-stepn="' +
        n +
        '">' +
        '<button type="button" class="c-step__btn" data-act="step" data-step="' +
        n +
        '">' +
        '<span class="c-step__n"><b>' +
        n +
        '</b><svg viewBox="0 0 20 20" aria-hidden="true"><path d="' +
        ICON.check +
        '"/></svg></span>' +
        '<span class="c-step__l">' +
        name +
        '</span></button></li>';
      if (n < 4)
        h +=
          '<li class="c-step__bar' +
          (n < from ? ' is-full' : '') +
          '" data-barn="' +
          n +
          '" aria-hidden="true"><i></i></li>';
    });
    return (
      h +
      '</ol><button type="button" class="c-quit" data-act="quit" aria-label="' +
      tx('step.quitAria') +
      '">' +
      ico('x', 'c-ico--18') +
      '<span>' +
      tx('step.quit') +
      '</span></button></div>'
    );
  }
  function applyStepper(bar, step) {
    bar.querySelectorAll('[data-stepn]').forEach(function (li) {
      var n = +li.getAttribute('data-stepn');
      var btn = li.querySelector('button');
      li.classList.toggle('is-done', n < step);
      li.classList.toggle('is-current', n === step);
      if (n === step) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
      if (n < step) {
        btn.removeAttribute('tabindex');
        btn.removeAttribute('aria-disabled');
        btn.setAttribute(
          'aria-label',
          t('step.back', { n: n, name: stepName(n) }),
        );
      } else {
        btn.setAttribute('tabindex', '-1');
        btn.setAttribute('aria-disabled', 'true');
        btn.removeAttribute('aria-label');
      }
    });
    bar.querySelectorAll('[data-barn]').forEach(function (li) {
      li.classList.toggle('is-full', +li.getAttribute('data-barn') < step);
    });
  }
  function syncStepper(step) {
    var bar = $screen.querySelector('[data-flowbar]');
    if (bar && step) {
      if (state.lastStep && state.lastStep !== step && !reduced()) {
        applyStepper(bar, state.lastStep);
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            applyStepper(bar, step);
          });
        });
      } else applyStepper(bar, step);
    }
    state.lastStep = step;
  }

  /* ───────────────────────── Requests / orders: read helpers ───────────────────────── */
  function requests() {
    return (
      safe(function () {
        return Store.requests();
      }, []) || []
    );
  }
  function orders() {
    return (
      safe(function () {
        return Store.orders();
      }, []) || []
    );
  }
  function reqById(id) {
    return (
      requests().find(function (r) {
        return r.id === id;
      }) || null
    );
  }
  function orderById(id) {
    if (!id) return null;
    if (typeof Store.order === 'function') {
      var o = safe(function () {
        return Store.order(id);
      }, null);
      if (o) return o;
    }
    return (
      orders().find(function (o) {
        return o.id === id;
      }) || null
    );
  }
  function isExpert(r) {
    return r.kind === 'expert' || r.type === 'expert';
  }
  /* catalogue entries come from the engine (localised); the copy kept on a stored item is only a fallback */
  function itemRef(x) {
    return refById(x.refId) || x.ref || null;
  }
  function itemName(x) {
    var r = itemRef(x);
    if (r) return r.name;
    return isExpert(x)
      ? laneLabels('expert').name
      : (lang() === 'fr' && x.title) || t('item.request');
  }
  function flowOf(x) {
    return isExpert(x)
      ? 'expert'
      : x.type === 'order' || x.qtyKg != null
        ? 'order'
        : 'sample';
  }
  /* Status wording from the client tables (the store keeps French ids + labels); French keeps the store's own words. */
  function stLabel(x, status) {
    var f = flowOf(x),
      key = 'st.' + f + '.' + status;
    if (
      f === 'order' &&
      status === 'validee' &&
      x.assignee &&
      x.assignee.gender === 'f'
    )
      key += '.f';
    return STR[key] ? t(key) : '';
  }
  function stepLabel(x, s) {
    return (
      (lang() === 'fr' && (s.label || s.title)) ||
      stLabel(x, s.status) ||
      s.label ||
      s.title ||
      ''
    );
  }
  function stepDetail(x, s) {
    var txt = s.detail || s.desc || s.description || s.text || '';
    if (lang() === 'fr') return txt;
    var key = 'sd.' + flowOf(x) + '.' + s.status;
    return STR[key] ? t(key) : txt;
  }
  function itemNo(x) {
    return x.number != null ? x.number : x.no != null ? x.no : x.n;
  }
  /* `steps` is the full flow of the store (done / current / todo); `timeline` only holds what was reached. */
  function tl(x) {
    return x.steps && x.steps.length ? x.steps : x.timeline || [];
  }
  function tlAt(s) {
    return s.at || s.date || null;
  }
  function tlIndex(x) {
    var steps = tl(x),
      idx = -1;
    steps.forEach(function (s, i) {
      if (s.state === 'current' || s.current) idx = i;
    });
    if (idx < 0)
      steps.forEach(function (s, i) {
        if (s.state === 'done' || (!s.state && tlAt(s))) idx = i;
      });
    return idx;
  }
  function isFinal(x) {
    if (typeof x.isFinal === 'boolean') return x.isFinal;
    var steps = tl(x);
    return steps.length ? tlIndex(x) >= steps.length - 1 : true;
  }
  function statusLabel(x) {
    if (lang() !== 'fr') {
      var l = stLabel(x, x.status);
      if (l) return l;
    }
    if (x.clientStatusLabel || x.statusLabel)
      return x.clientStatusLabel || x.statusLabel;
    var steps = tl(x),
      i = tlIndex(x);
    return i >= 0 && steps[i] ? stepLabel(x, steps[i]) : String(x.status || '');
  }
  function createdAt(x) {
    var steps = tl(x);
    return x.createdAt || (steps[0] && tlAt(steps[0])) || null;
  }
  function statusPill(x) {
    var st = String(x.status || '');
    var cls = 'ui-pill';
    if (st === 'revue') cls += ' ui-pill--info';
    else if (st === 'validee') cls += ' ui-pill--ok';
    else if (!isFinal(x)) cls += ' ui-pill--lime';
    else cls += ' ui-pill--soft';
    return (
      '<span class="' +
      cls +
      '" data-status="' +
      esc(st) +
      '">' +
      T(statusLabel(x)) +
      '</span>'
    );
  }
  /* The potential score is never shown to the client: only its benefit, when the store flags it. */
  function followed(r) {
    return !!(r && (r.followedByExpert || r.expertFollowLabel));
  }
  function followHTML(r) {
    return followed(r)
      ? '<div class="c-follow">' +
          ico('person') +
          '<span>' +
          tx('follow') +
          '</span></div>'
      : '';
  }
  /* §A naming — internal ids stay auto / review / expert */
  function laneLabels(id) {
    // same words as NotaI18n's shared terminology (term.directOrder…), in the active language
    return { id: id, name: t('lane.' + id), sub: t('lane.' + id + '.sub') };
  }
  function laneOf(o) {
    return laneLabels(o && o.mode === 'review' ? 'review' : 'auto');
  }

  /* ───────────────────────── Flavour colours, icons, needs (from the engine, with calm fallbacks) ───────────────────────── */
  var FAMILY_FALLBACK = {
    'fruits-rouges': '#C8374F',
    agrumes: '#E9B634',
    'fruits-tropicaux': '#EF9A3C',
    'fruits-du-verger': '#9DBE5B',
    vanille: '#E8D6A8',
    chocolat: '#5B3A2E',
    'cafe-caramel': '#A96F3A',
    'menthe-plantes': '#5FA584',
  };
  function lum(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return 0.5;
    var n = parseInt(m[1], 16),
      c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function localInk(hex) {
    var L = lum(hex),
      Li = lum('#0B1215');
    return (L + 0.05) / (Li + 0.05) >= 1.05 / (L + 0.05)
      ? '#0B1215'
      : '#FFFFFF';
  }
  function contrastInk(hex) {
    if (typeof E.contrastInk === 'function') {
      var k = safe(function () {
        return E.contrastInk(hex);
      }, null);
      if (k) return k;
    }
    return localInk(hex);
  }
  function noteList() {
    return Array.isArray(E.NOTES) ? E.NOTES : [];
  }
  function noteById(id) {
    if (!id || typeof id !== 'string') return null;
    if (typeof E.note === 'function') {
      var x = safe(function () {
        return E.note(id);
      }, null);
      if (x) return x;
    }
    return (
      noteList().find(function (n) {
        return n.id === id;
      }) || null
    );
  }
  function metaFrom(table, id) {
    if (!table || !id) return null;
    if (Array.isArray(table))
      return (
        table.find(function (x) {
          return x.id === id || x.value === id;
        }) || null
      );
    return table[id] || null;
  }
  function familyMeta(id) {
    var m = metaFrom(E.FAMILY_META, id);
    var color = (m && m.color) || FAMILY_FALLBACK[id];
    if (!color) return null;
    return {
      color: color,
      ink: (m && m.ink) || contrastInk(color),
      icon: 'family:' + id,
      label: (m && m.label) || label('family', id),
      art: 'family:' + id,
    };
  }
  /* an icon id the set can draw: the note's own glyph, else the §B1 fallback the engine names */
  function iconOf(icon, fallback) {
    if (
      icon &&
      fallback &&
      Icons &&
      typeof Icons.has === 'function' &&
      !safe(function () {
        return Icons.has(icon);
      }, true)
    )
      return fallback;
    return icon || fallback;
  }
  function noteFlavour(n) {
    return n
      ? {
          color: n.color,
          ink: n.ink || contrastInk(n.color),
          icon: iconOf(n.icon || n.id, n.iconFallback),
          label: n.label,
          family: n.family,
          art: n.id,
        }
      : null;
  }
  /* The colour / glyph that stands for a catalogue reference: its main note, else its family, else its liquid. */
  function flavourOfRef(ref) {
    if (!ref) return { color: '#929C00', ink: '#0B1215', icon: 'drop' };
    var ids = ref.noteIds || [];
    for (var i = 0; i < ids.length; i++) {
      var n = noteById(ids[i]);
      if (n && n.color) return noteFlavour(n);
    }
    var fm = familyMeta(ref.family);
    if (fm) return fm;
    var c = ref.color || '#929C00';
    return { color: c, ink: contrastInk(c), icon: 'drop' };
  }
  /* any understood value (note id, family id) → colour, for chips, marks and the landing pulses */
  function colourOfValue(slot, value) {
    var n = noteById(value);
    if (n && n.color) return noteFlavour(n);
    if (slot === 'family' || slot === 'familyGroup' || FAMILY_FALLBACK[value])
      return familyMeta(value);
    return null;
  }
  /* swatch: the note illustration on its soft surface (V4), the V3 colour + glyph tile as fallback */
  function sw(f, cls, artId) {
    f = f || {};
    var id = artId || f.art;
    if (id && window.NotaArt && typeof window.NotaArt.svg === 'function') {
      return (
        '<span class="c-sw c-sw--art' +
        (cls ? ' ' + cls : '') +
        '" style="' +
        noteStyle(f.color || '#929C00') +
        '" aria-hidden="true">' +
        artSVG(id, 48, f.color) +
        '</span>'
      );
    }
    return (
      '<span class="c-sw' +
      (cls ? ' ' + cls : '') +
      '" style="--c:' +
      esc(f.color || '#929C00') +
      ';--k:' +
      esc(f.ink || '#0B1215') +
      '">' +
      nIcon(f.icon || 'drop') +
      '</span>'
    );
  }
  function dot(color) {
    return color
      ? '<i class="c-dot" style="--c:' +
          esc(color) +
          '" aria-hidden="true"></i>'
      : '';
  }
  /* options of a question, enriched with colour / ink / icon / need from the engine tables */
  function optMeta(slot, o) {
    var m = {
      color: o.color,
      ink: o.ink,
      icon: o.icon,
      need: o.need || o.sub,
      why: o.why,
      kindLabel: o.kindLabel,
      family: o.family,
    };
    if (slot === 'note' || slot === 'pairing') {
      var n = noteById(o.value);
      if (n) {
        m.color = m.color || n.color;
        m.ink = m.ink || n.ink;
        m.icon = m.icon || n.icon || n.id;
        m.family = m.family || n.family;
        m.iconFallback = o.iconFallback || n.iconFallback;
      }
      if (!m.color) {
        var fm = familyMeta(m.family || '');
        if (fm) m.color = fm.color;
      }
      m.icon = iconOf(m.icon || o.value, m.iconFallback || o.iconFallback);
    } else if (slot === 'family' || slot === 'familyGroup') {
      var f = familyMeta(o.value);
      if (f) {
        m.color = m.color || f.color;
        m.icon = m.icon || f.icon;
      }
    } else if (slot === 'product') {
      var p = metaFrom(E.PRODUCT_META, o.value);
      if (p) {
        m.icon = m.icon || p.icon;
        m.need = o.need || p.need || m.need;
      }
      m.icon = m.icon || o.value;
    } else if (slot === 'target') {
      var t = metaFrom(E.TARGET_META, o.value);
      if (t) {
        m.icon = m.icon || t.icon;
        m.need = o.need || t.need || m.need;
      }
      m.icon = m.icon || o.value;
    } else if (slot === 'format') {
      var fmeta = metaFrom(E.FORMAT_META, o.value);
      m.icon = m.icon || (fmeta && fmeta.icon) || o.value;
    } else if (slot === 'natural') {
      m.icon = m.icon || (o.value === 'exige' ? 'sparkle' : 'drop');
    }
    if (m.color && !m.ink) m.ink = contrastInk(m.color);
    return m;
  }

  /* ───────────────────────── Assigned reps (§B7) ───────────────────────── */
  function initials(name) {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(function (w) {
        return w.charAt(0).toUpperCase();
      })
      .join('');
  }
  function previewRep(kind, ref) {
    if (typeof E.assignRep !== 'function') return null;
    return safe(function () {
      return E.assignRep({ company: company(), ref: ref, kind: kind });
    }, null);
  }
  function repLead(rep, kind) {
    var role = plain(rep && rep.role),
      f =
        rep &&
        (rep.gender === 'f' ||
          /experte|commerciale|expertin|beraterin/.test(role));
    if (kind === 'expert' || /expert/.test(role))
      return t(f ? 'rep.expertF' : 'rep.expertM');
    return t(f ? 'rep.salesF' : 'rep.salesM');
  }
  function repHTML(rep, kind) {
    if (!rep || !rep.name) return '';
    var c = rep.color || '#0B1215';
    return (
      '<div class="c-rep" data-rep><span class="c-rep__av" style="--c:' +
      esc(c) +
      ';color:' +
      esc(contrastInk(c)) +
      '" aria-hidden="true">' +
      esc(rep.initials || initials(rep.name)) +
      '</span>' +
      '<span class="c-rep__t"><small>' +
      esc(repLead(rep, kind)) +
      '</small><strong>' +
      esc(rep.name) +
      '</strong>' +
      '<span>' +
      T([rep.role, rep.region].filter(Boolean).join(' · ')) +
      '</span></span></div>'
    );
  }

  /* ───────────────────────── Chip trays (incremental, so a new chip can fly in) ─────────────────────────
     NotaMotion.flyChip() reserves an invisible slot at the end of the tray and flies a ghost to it; the real chip is
     appended when the ghost lands. So trays are synced child by child, never wiped while a chip is in flight. */
  function nodeFrom(html) {
    var t = document.createElement('div');
    t.innerHTML = html;
    return t.firstElementChild;
  }
  function cssEsc(s) {
    return String(s).replace(/["\\]/g, '\\$&');
  }
  function syncChips(box, items, o) {
    o = o || {};
    var pending = box._pending || (box._pending = {});
    var want = {};
    items.forEach(function (it) {
      want[it.key] = it;
    });
    box._want = want;
    [].slice.call(box.children).forEach(function (ch) {
      if (ch.classList.contains('m-flychip-slot')) return;
      var k = ch.getAttribute('data-key');
      if (!k || !want[k]) ch.remove();
    });
    items.forEach(function (it) {
      var cur = box.querySelector('[data-key="' + cssEsc(it.key) + '"]');
      if (cur) {
        if (cur.getAttribute('data-sig') !== it.html) {
          var neu = nodeFrom(it.html);
          neu.setAttribute('data-sig', it.html);
          cur.replaceWith(neu);
        }
        return;
      }
      if (pending[it.key]) return;
      var node = nodeFrom(it.html);
      node.setAttribute('data-sig', it.html);
      var rect =
        o.animated && !reduced() && has('flyChip') && o.rectFor
          ? o.rectFor(it)
          : null;
      if (rect) {
        pending[it.key] = 1;
        Mo.flyChip(rect, box, it.label).then(function () {
          delete pending[it.key];
          if (
            !box.isConnected ||
            !box._want[it.key] ||
            box.querySelector('[data-key="' + cssEsc(it.key) + '"]')
          )
            return;
          box.appendChild(node);
        });
      } else {
        box.appendChild(node);
        if (o.animated) node.classList.add('c-pop');
      }
    });
    var empty = box.querySelector('[data-empty]');
    if (!items.length) {
      if (!empty || empty.getAttribute('data-empty') !== o.emptyKey)
        box.innerHTML =
          '<span class="' +
          (o.emptyClass || 'c-block__none') +
          '" data-empty="' +
          esc(o.emptyKey || '') +
          '" data-key="__empty">' +
          (o.emptyHTML || '') +
          '</span>';
    }
  }
  /* Critères apportés par le modèle dans une analyse : slot du résumé → nom du modèle */
  function aiSlotsOf(a) {
    var out = {};
    var filled = (a && a.ai && a.ai.filled) || [];
    var model = (a && a.ai && a.ai.model) || 'IA';
    filled.forEach(function (slot) {
      var taste = slot === 'notes' || slot === 'custom';
      out[taste ? 'taste' : slot] = model;
      if (taste) out.family = model;
    });
    return out;
  }
  /* A chip is "generic" when the engine only knows the group (fruité, boisson) and will ask to narrow it. */
  function chipKind(a, c) {
    if (c.kind)
      return c.kind === 'generic'
        ? 'generic'
        : c.kind === 'signal' || c.kind === 'synonym' || c.kind === 'history'
          ? 'signal'
          : c.kind === 'modifier'
            ? 'mod'
            : 'direct';
    if (/Group$/.test(c.slot)) return 'generic';
    return c.slot === 'stage' ? 'signal' : 'direct';
  }
  function chipClass(kind) {
    return kind === 'generic'
      ? ' c-chip--generic'
      : kind === 'signal'
        ? ' c-chip--signal'
        : kind === 'mod'
          ? ' c-chip--mod'
          : '';
  }

  /* ───────────────────────── Analysis with history (orders) ───────────────────────── */
  var EMPTY_A = {
    spans: [],
    understood: [],
    precision: 0,
    status: '',
    slots: {},
    deductions: [],
    missing: [],
  };
  function analyzeText(text) {
    var ctx = { orders: orders(), today: new Date() };
    var ai = AI ? AI.peek(text) : null;
    if (ai && ai.used)
      ctx.ai = { slots: ai.slots, evidence: ai.evidence, model: ai.model };
    return (
      safe(function () {
        return E.analyze(text, ctx);
      }, null) ||
      safe(function () {
        return E.analyze(text);
      }, null) ||
      EMPTY_A
    );
  }
  function historyOf(a) {
    var h = a && a.history;
    return h && h.mentioned ? h : null;
  }
  /* exactly one past order fits and the sentence is complete ⇒ treat it as the anchor right away */
  function singleMatch(h) {
    if (!h || h.incomplete || h.noMatch) return null;
    var m = h.matches || [];
    if (m.length !== 1) return null;
    return orderById(typeof m[0] === 'object' ? m[0].id : m[0]);
  }
  /* what the anchored brief already knows (taste, product, format…) as composer chips */
  function anchoredChips(order, h, a) {
    var st =
      typeof E.createStateFromOrder === 'function'
        ? safe(function () {
            return E.createStateFromOrder(order, (h && h.modifiers) || [], a);
          }, null)
        : null;
    var sum = st
      ? safe(function () {
          return E.summary(st);
        }, null)
      : null;
    return ((sum && sum.understood) || []).filter(function (u) {
      return u && u.label && u.slot !== 'term' && u.kind !== 'synonym';
    });
  }
  function recentOrders(n) {
    return orders()
      .slice()
      .sort(function (x, y) {
        return (asDate(createdAt(y)) || 0) - (asDate(createdAt(x)) || 0);
      })
      .slice(0, n || 5);
  }
  function modLabel(m) {
    return typo(
      m.label || t(m.dir > 0 ? 'mod.more' : 'mod.less', { attr: m.attr || '' }),
    );
  }
  /* QA M4 — one precision everywhere: the composer shows the gauge the Précisions screen will open with
     (same engine state, same pre-filled contact, same anchor). The engine's own number wins when it has one. */
  function previewPrecision(text, a, anchor) {
    if (!text.trim()) return 0;
    if (typeof E.precisionPreview === 'function') {
      var pp = safe(function () {
        return E.precisionPreview(a, {
          orders: orders(),
          anchor: anchor || null,
          account: account(),
        });
      }, null);
      if (typeof pp === 'number') return pp;
    }
    var tmp = newDraft(text);
    tmp.analysis = a;
    tmp.q =
      anchor && typeof E.createStateFromOrder === 'function'
        ? safe(function () {
            return E.createStateFromOrder(
              anchor,
              (a.history && a.history.modifiers) || [],
              a,
            );
          }, null)
        : null;
    if (!tmp.q)
      tmp.q = safe(function () {
        return E.createState(a);
      }, null);
    if (!tmp.q) return Math.round(a.precision || 0);
    if (anchor)
      tmp.anchor = {
        orderId: anchor.id,
        refId: anchor.refId,
        modifiers: (a.history && a.history.modifiers) || [],
      };
    safe(function () {
      ensureProject(tmp);
    });
    var sum = summaryOf(tmp);
    return typeof sum.precision === 'number'
      ? sum.precision
      : Math.round(a.precision || 0);
  }

  /* ───────────────────────── Composer (Accueil hero + Besoin) ─────────────────────────
     One surface: auto-growing textarea with a mirror that marks what is understood, the history anchor / sheet under
     the text, a compact understanding row, and a slim toolbar (hint · dictation · small mic · Continuer). */
  var cmp = null;
  function composerHTML(o) {
    o = o || {};
    return (
      '<div class="c-cmp' +
      (o.glass ? ' c-cmp--glass' : '') +
      ' is-empty" data-cmp>' +
      '<div class="c-cmp__field">' +
      '<div class="c-mirror" data-mirror aria-hidden="true"></div>' +
      '<textarea class="c-ta" data-in="need" data-need data-enter="submit" rows="' +
      (o.rows || 3) +
      '" spellcheck="false" autocomplete="off" ' +
      'aria-label="' +
      esc(o.label || t('cmp.aria')) +
      '" aria-describedby="c-cmp-hint" placeholder="' +
      esc(o.placeholder || t('cmp.ph')) +
      '"></textarea>' +
      '</div>' +
      '<div class="c-hist" data-hist><div class="c-hist__in"><div class="c-hist__pad" data-hist-body></div></div></div>' +
      '<div class="c-cmp__live" data-live>' +
      '<div class="c-cmp__chips"><span class="c-cmp__tray" data-tray aria-live="polite"></span><span class="c-cmp__notes" data-notes></span></div>' +
      '<div class="c-meter" aria-hidden="true"><span class="c-meter__k">' +
      tx('cmp.meter') +
      '</span><b class="c-meter__n" data-meter-n>' +
      esc(pct(0)) +
      '</b><div class="c-meter__bar" data-meter><i></i></div></div>' +
      '</div>' +
      '<div class="c-cmp__bar">' +
      '<span class="c-cmp__hint" id="c-cmp-hint" data-hint>' +
      kbdHTML('hint.continue') +
      '</span>' +
      '<span class="c-cmp__dict" data-dict role="status"><i class="c-rec" aria-hidden="true"></i><span class="c-cmp__wave" data-wave aria-hidden="true"></span>' +
      '<span data-dict-label>' +
      tx('cmp.listening') +
      '</span><small data-dict-sim hidden>' +
      tx('cmp.simMic') +
      '</small></span>' +
      '<button type="button" class="c-mic" data-act="mic" data-mic aria-pressed="false" aria-label="' +
      tx('cmp.mic') +
      '" title="' +
      tx('cmp.mic') +
      '">' +
      '<span class="c-mic__g">' +
      uiIcon('mic', 'mic') +
      '</span><i class="c-mic__stop" aria-hidden="true"></i></button>' +
      '<button type="button" class="c-go" data-act="cmp-go" data-go data-empty="true"><span>' +
      tx('cmp.go') +
      '</span>' +
      ico('arrowRight') +
      '</button>' +
      '</div>' +
      '</div>'
    );
  }
  function mountComposer(root, o) {
    o = o || {};
    var el = root.querySelector('[data-cmp]');
    if (!el) return null;
    var q = function (s) {
      return el.querySelector(s);
    };
    cmp = {
      el: el,
      ctx: o.ctx || 'need',
      field: o.field || null,
      glass: !!o.glass,
      ta: q('[data-need]'),
      mirror: q('[data-mirror]'),
      tray: q('[data-tray]'),
      notes: q('[data-notes]'),
      hist: q('[data-hist]'),
      histBody: q('[data-hist-body]'),
      hint: q('[data-hint]'),
      dictLabel: q('[data-dict-label]'),
      dictSim: q('[data-dict-sim]'),
      mic: q('[data-mic]'),
      go: q('[data-go]'),
      waveHost: q('[data-wave]'),
      seen: {},
      pulsed: {},
      timer: 0,
      typing: null,
      voice: null,
      wave: null,
      lastPct: 0,
      a: null,
      anchorId: null,
      picked: false,
      dismissed: false,
      forceSheet: false,
      histSig: null,
      histKey: '',
      histMode: 'none',
      hintTimer: 0,
      histReady: false,
      histTimer: 0,
      typingText: null,
    };
    var c = cmp;
    c.ta.addEventListener('scroll', function () {
      c.mirror.scrollTop = c.ta.scrollTop;
    });
    own({
      destroy: function () {
        stopVoice(true);
        if (c.typing && c.typing.cancel)
          safe(function () {
            c.typing.cancel();
          });
        clearTimeout(c.timer);
        clearTimeout(c.hintTimer);
        clearTimeout(c.histTimer);
        safe(function () {
          if (c.wave && c.wave.destroy) c.wave.destroy();
        });
        if (cmp === c) cmp = null;
      },
    });
    return cmp;
  }
  /* QA m1 — the field grows up to its CSS max-height, then scrolls inside: « Continuer » never leaves the screen. */
  function growTextarea() {
    if (!cmp) return;
    var ta = cmp.ta;
    ta.style.height = 'auto';
    var max = parseFloat(getComputedStyle(ta).maxHeight) || Infinity;
    var h = Math.min(Math.max(ta.scrollHeight, 0), max);
    ta.style.height = h + 'px';
    cmp.mirror.style.height = h + 'px';
    cmp.el.classList.toggle('is-scrolling', ta.scrollHeight > max + 1);
    cmp.mirror.scrollTop = ta.scrollTop;
    keepCtaVisible();
  }
  /* « Continuer » never leaves the screen while the composer grows or the chooser opens (QA m1) */
  function keepCtaVisible() {
    if (
      !cmp ||
      (document.activeElement !== cmp.ta &&
        !cmp.el.contains(document.activeElement))
    )
      return;
    var b = cmp.go.getBoundingClientRect().bottom,
      over = b - (window.innerHeight - 16);
    if (over > 0)
      window.scrollBy({ top: over, behavior: reduced() ? 'auto' : 'smooth' });
  }
  /* QA M6 — a warning never outlives its cause */
  function resetHint() {
    if (!cmp) return;
    clearTimeout(cmp.hintTimer);
    if (cmp.hint.classList.contains('is-warn')) {
      cmp.hint.innerHTML = kbdHTML('hint.continue');
      cmp.hint.classList.remove('is-warn');
    }
    cmp.el.classList.remove('is-shake');
  }
  function onComposerInput(fromUser) {
    if (!cmp) return;
    growTextarea();
    var filled = !!cmp.ta.value.trim();
    cmp.go.setAttribute('data-empty', String(!filled));
    cmp.el.classList.toggle('is-empty', !filled);
    if (filled) resetHint();
    if (cmp.ctx === 'need') draft().typed = cmp.ta.value;
    else if (cmp.ctx === 'home') {
      state.homeText = cmp.ta.value;
      saveSession();
    }
    // QA M3 — the history chooser waits for a pause in typing (or Entrée), never opens mid-word
    if (fromUser) {
      cmp.histReady = false;
      clearTimeout(cmp.histTimer);
      var c = cmp;
      cmp.histTimer = setTimeout(function () {
        if (cmp === c) {
          c.histReady = true;
          paintHist(c.a);
        }
      }, 700);
    }
    clearTimeout(cmp.timer);
    cmp.timer = setTimeout(function () {
      paintComposer(true);
    }, 120);
    if (fromUser !== false) scheduleAi(cmp);
  }
  /* ADR 0005 — Qwen lit la demande pendant que le client marque une pause (1 s) ; ses critères
     s'ajoutent à ceux des règles dès qu'ils arrivent. */
  function scheduleAi(c) {
    if (!AI || !c) return;
    clearTimeout(c.aiTimer);
    c.aiTimer = setTimeout(function () {
      askAi(c);
    }, 1000);
  }
  function askAi(c) {
    var text = c.ta.value.trim();
    if (!AI || !text || AI.peek(text))
      return Promise.resolve(AI && AI.peek(text));
    c.el.classList.add('is-ai');
    return AI.understand(text, lang()).then(function (res) {
      if (cmp === c) {
        c.el.classList.remove('is-ai');
        if (c.ta.value.trim() === text) paintComposer(true);
      }
      return res;
    });
  }
  function paintComposer(animated) {
    if (!cmp) return null;
    var text = cmp.ta.value;
    var a = text.trim() ? analyzeText(text) : EMPTY_A;
    cmp.a = a;
    growTextarea();
    var filled = !!text.trim();
    cmp.go.setAttribute('data-empty', String(!filled));
    cmp.el.classList.toggle('is-empty', !filled);

    // 1. mirror: same text, recognised words marked in place (flavours in their own colour)
    var spans = (a.spans || []).slice().sort(function (x, y) {
      return x.start - y.start;
    });
    var pos = 0,
      html = '',
      fresh = {};
    spans.forEach(function (s) {
      if (s.start < pos || s.end > text.length) return;
      var key =
        s.slot +
        ':' +
        s.value +
        ':' +
        String(s.word || text.slice(s.start, s.end)).toLowerCase();
      var isNew = animated && !cmp.seen[key];
      fresh[key] = 1;
      var col =
        s.kind === 'direct' || !s.kind ? colourOfValue(s.slot, s.value) : null;
      html +=
        esc(text.slice(pos, s.start)) +
        '<mark data-kind="' +
        esc(s.kind || 'direct') +
        '" data-slot="' +
        esc(s.slot) +
        '" data-value="' +
        esc(s.value) +
        '"' +
        (s.ai ? ' data-ai' : '') +
        (col ? ' data-mc style="--mc:' + esc(col.color) + '"' : '') +
        (isNew ? ' class="is-new"' : '') +
        '>' +
        esc(text.slice(s.start, s.end)) +
        '</mark>';
      pos = s.end;
    });
    cmp.mirror.innerHTML = html + esc(text.slice(pos)) + '\u200B';
    cmp.seen = fresh;

    // 2. compact understanding chips (new ones fly from their word)
    var hist = historyOf(a);
    var chips = (a.understood || []).filter(function (u) {
      return (
        u.kind !== 'synonym' &&
        u.slot !== 'term' &&
        u.kind !== 'history' &&
        u.slot !== 'history' &&
        !(
          hist &&
          (u.kind === 'modifier' ||
            u.slot === 'modifier' ||
            u.slot === 'modifiers')
        )
      );
    });
    var anchorNow =
      (cmp.histMode === 'pill' && cmp.anchorId
        ? orderById(cmp.anchorId)
        : null) || singleMatch(hist);
    if (anchorNow && !chips.length) chips = anchoredChips(anchorNow, hist, a);
    syncChips(
      cmp.tray,
      chips.map(function (u) {
        var kind = chipKind(a, u),
          key = u.slot + ':' + u.value,
          col = colourOfValue(u.slot, u.value);
        return {
          key: key,
          label: typo(u.label),
          slot: u.slot,
          value: u.value,
          from: u.from,
          html:
            '<span class="ui-chip c-chip' +
            chipClass(kind) +
            '" data-key="' +
            esc(key) +
            '">' +
            (col ? dot(col.color) : '') +
            T(u.label) +
            '</span>',
        };
      }),
      {
        animated: animated,
        rectFor: function (it) {
          var mark =
            cmp.mirror.querySelector(
              'mark[data-slot="' +
                cssEsc(it.slot) +
                '"][data-value="' +
                cssEsc(it.value) +
                '"]',
            ) || findMarkByWord(it.from);
          return mark ? mark.getBoundingClientRect() : null;
        },
        emptyClass: 'c-cmp__idle',
        emptyKey: (filled ? 'nothing' : 'idle') + ':' + lang(),
        emptyHTML: filled ? tx('cmp.nothing') : tx('cmp.idle'),
      },
    );

    // 3. synonym notes ("parfum → arôme alimentaire")
    var notes = [],
      seenNote = {};
    spans.forEach(function (sp) {
      if (sp.kind !== 'synonym') return;
      var w = String(sp.word || text.slice(sp.start, sp.end)).toLowerCase();
      if (!sp.label || seenNote[w]) return;
      seenNote[w] = 1;
      notes.push(
        '<span' +
          (sp.note ? ' title="' + esc(typo(sp.note)) + '"' : '') +
          '>' +
          tx('tip.from', { words: w }).replace(/^[^«“„]*/, '') +
          ' → ' +
          T(String(sp.label).toLowerCase()) +
          '</span>',
      );
    });
    if (cmp.notes.innerHTML !== notes.join(' · '))
      cmp.notes.innerHTML = notes.join(' · ');

    // 4. precision meter — the same number as the gauge on the next screen (QA M4)
    var p = Math.max(
      0,
      Math.min(100, Math.round(previewPrecision(text, a, anchorNow))),
    );
    var bar = cmp.el.querySelector('[data-meter]'),
      n = cmp.el.querySelector('[data-meter-n]');
    if (bar) bar.style.setProperty('--p', p / 100);
    if (n) {
      if (animated && p !== cmp.lastPct && lang() === 'fr')
        Mo.countUp(n, p, {
          from: cmp.lastPct,
          duration: 500,
          suffix: NB + '%',
        });
      else n.textContent = pct(p);
    }
    cmp.lastPct = p;

    // 5. history: anchor pill or disambiguation sheet
    paintHist(a);

    // 6. landing: the nebula pulses in the colour of every newly recognised flavour
    if (cmp.field && animated) {
      var now = {};
      chips.forEach(function (u) {
        var col = colourOfValue(u.slot, u.value);
        if (!col) return;
        now[u.value] = 1;
        if (!cmp.pulsed[u.value])
          safe(function () {
            cmp.field.pulse(col.color, 1);
          });
      });
      var anchor =
        cmp.histMode === 'pill' && cmp.anchorId
          ? orderById(cmp.anchorId)
          : null;
      if (anchor) {
        var af = flavourOfRef(itemRef(anchor));
        if (!cmp.pulsed['@' + anchor.id])
          safe(function () {
            cmp.field.pulse(af.color, 1.2);
          });
        now['@' + anchor.id] = 1;
      }
      cmp.pulsed = now;
    }
    return a;
  }
  function findMarkByWord(words) {
    if (!cmp || !words || !words.length) return null;
    var marks = cmp.mirror.querySelectorAll('mark');
    for (var i = 0; i < marks.length; i++) {
      for (var j = 0; j < words.length; j++) {
        if (
          marks[i].textContent.toLowerCase() === String(words[j]).toLowerCase()
        )
          return marks[i];
      }
    }
    return null;
  }

  /* History block: one match ⇒ anchor pill; several ⇒ sheet « De quelle commande parlez-vous ? » */
  function paintHist(a) {
    if (!cmp) return;
    var h = historyOf(a);
    var matches = h
      ? (h.matches || [])
          .map(function (id) {
            return typeof id === 'object' ? id : orderById(id);
          })
          .filter(Boolean)
      : [];
    var sig = h
      ? matches
          .map(function (o) {
            return o.id;
          })
          .join(',')
      : null;
    if (sig !== cmp.histSig) {
      cmp.histSig = sig;
      if (
        !h ||
        (!cmp.picked &&
          cmp.anchorId &&
          !matches.some(function (o) {
            return o.id === cmp.anchorId;
          }))
      ) {
        cmp.anchorId = null;
        cmp.picked = false;
      }
      if (!h) {
        cmp.dismissed = false;
        cmp.forceSheet = false;
      }
    }
    var mode = 'none',
      list = matches;
    var noMatch =
      h && !matches.length && (h.noMatch || h.nomatch)
        ? h.noMatch || h.nomatch
        : null;
    if (h && !cmp.dismissed) {
      if (cmp.forceSheet) {
        mode = 'sheet';
        if (matches.length < 2) list = recentOrders(5);
      } else if (cmp.anchorId) mode = 'pill';
      else if (!cmp.histReady || h.incomplete) mode = 'none';
      else if (matches.length === 1) {
        cmp.anchorId = matches[0].id;
        mode = 'pill';
      } else if (matches.length >= 2) mode = 'sheet';
      else if (noMatch) mode = 'nomatch';
      else {
        mode = 'sheet';
        list = recentOrders(5);
      }
    }
    var mods = h ? h.modifiers || [] : [];
    var key =
      mode +
      '|' +
      list
        .map(function (o) {
          return o.id;
        })
        .join(',') +
      '|' +
      cmp.anchorId +
      '|' +
      mods.map(modLabel).join(',') +
      '|' +
      lang();
    if (key === cmp.histKey) return;
    var prev = cmp.histMode;
    cmp.histKey = key;
    cmp.histMode = mode;
    if (mode === 'none') {
      cmp.hist.classList.remove('is-open');
      later(function () {
        if (cmp && cmp.histMode === 'none') cmp.histBody.innerHTML = '';
      }, 420);
      return;
    }
    if (mode === 'pill') {
      var o = orderById(cmp.anchorId);
      if (!o) {
        cmp.histBody.innerHTML = '';
        cmp.hist.classList.remove('is-open');
        return;
      }
      cmp.histBody.innerHTML = anchorPillHTML(o, mods);
      if (prev === 'sheet') {
        var pill = cmp.histBody.firstElementChild;
        if (pill) pill.classList.add('c-spring');
      }
    } else if (mode === 'nomatch') {
      cmp.histBody.innerHTML = noMatchHTML(noMatch, h);
    } else {
      cmp.histBody.innerHTML = sheetHTML(
        list,
        matches.length >= 1 && list === matches,
      );
    }
    cmp.hist.classList.add('is-open');
    later(keepCtaVisible, 380);
  }
  /* « comme ma commande de mangue » with no mango order: say so, and offer to start fresh with the same words */
  function noMatchHTML(nm, h) {
    // the engine says it in the active language (« Aucune commande de mangue dans votre historique : je pars d'une nouvelle demande. »)
    if (
      h &&
      h.message &&
      (!cmp || !cmp.a || !cmp.a.lang || cmp.a.lang === lang())
    ) {
      return (
        '<div class="c-nomatch" data-nomatch>' +
        ico('info', 'c-ico--18') +
        '<span class="c-nomatch__t">' +
        T(h.message) +
        '</span>' +
        '<span class="c-nomatch__acts"><button type="button" class="c-linkbtn c-linkbtn--sm c-linkbtn--muted" data-act="hist-change"><span>' +
        tx('hist.seeOrders') +
        '</span></button></span></div>'
      );
    }
    var what =
      typeof nm === 'object'
        ? nm.label || nm.noteLabel || nm.note || ''
        : typeof nm === 'string'
          ? nm
          : (h && h.missingCue) || '';
    var n = what ? noteById(what) : null;
    if (n && n.label) what = n.label;
    return (
      '<div class="c-nomatch" data-nomatch>' +
      ico('info', 'c-ico--18') +
      '<span class="c-nomatch__t">' +
      (what
        ? tx('hist.noMatch', { what: String(what).toLowerCase() })
        : tx('hist.noMatchAny')) +
      '</span>' +
      '<span class="c-nomatch__acts"><button type="button" class="c-linkbtn c-linkbtn--sm" data-act="hist-new"><span>' +
      tx('hist.startNew') +
      '</span></button>' +
      '<button type="button" class="c-linkbtn c-linkbtn--sm c-linkbtn--muted" data-act="hist-change"><span>' +
      tx('hist.seeOrders') +
      '</span></button></span></div>'
    );
  }
  function orderWhen(o) {
    var c = createdAt(o);
    return ago(c) + ' · ' + day(c);
  }
  function anchorPillHTML(o, mods) {
    var ref = itemRef(o);
    return (
      '<div class="c-anchor" data-anchor="' +
      esc(o.id) +
      '">' +
      sw(flavourOfRef(ref), 'c-sw--sm') +
      '<span class="c-anchor__txt"><strong>' +
      tx('hist.anchor', { no: no(itemNo(o)), name: itemName(o) }) +
      '</strong>' +
      '<span class="c-anchor__meta"><span>' +
      esc(orderWhen(o)) +
      ' · ' +
      esc(kg(o.qtyKg)) +
      '</span>' +
      (mods.length
        ? '<span class="c-anchor__mods">' +
          mods
            .map(function (m) {
              return (
                '<span class="ui-chip c-chip--mod">' +
                esc(modLabel(m)) +
                '</span>'
              );
            })
            .join('') +
          '</span>'
        : '') +
      '</span></span>' +
      '<button type="button" class="c-linkbtn c-linkbtn--sm" data-act="hist-change"><span>' +
      tx('common.change') +
      '</span></button>' +
      '</div>'
    );
  }
  function sheetHTML(list, matched) {
    return (
      '<div class="c-sheet" role="group" aria-label="' +
      tx('hist.which') +
      '" data-sheet>' +
      '<div class="c-sheet__h"><strong>' +
      tx('hist.which') +
      '</strong><span>' +
      esc(matched ? tn('hist.matches', list.length) : t('hist.recent')) +
      '</span></div>' +
      '<div class="c-sheet__list">' +
      list
        .map(function (o, i) {
          var ref = itemRef(o);
          return (
            '<button type="button" class="c-sheet__row" data-act="hist-pick" data-id="' +
            esc(o.id) +
            '" data-hist-row tabindex="' +
            (i === 0 ? '0' : '-1') +
            '">' +
            sw(flavourOfRef(ref), 'c-sw--sm') +
            '<span class="c-sheet__main"><strong>' +
            T(itemName(o)) +
            '</strong><span>' +
            esc(
              [ref ? ref.id : '', no(itemNo(o)), orderWhen(o)]
                .filter(Boolean)
                .join(' · '),
            ) +
            '</span></span>' +
            '<span class="c-sheet__qty">' +
            esc(kg(o.qtyKg)) +
            '</span>' +
            statusPill(o) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '<div class="c-sheet__foot"><button type="button" class="c-linkbtn c-linkbtn--muted c-linkbtn--sm" data-act="hist-none" data-hist-row tabindex="-1"><span>' +
      tx('hist.none') +
      '</span></button>' +
      '<small>' +
      kbdHTML('hint.sheet') +
      '</small></div>' +
      '</div>'
    );
  }
  function focusSheet() {
    if (!cmp) return;
    var first = cmp.histBody.querySelector('[data-hist-row]');
    if (first)
      safe(function () {
        first.focus({ preventScroll: false });
      });
  }
  function histPick(id) {
    if (!cmp) return;
    cmp.anchorId = id;
    cmp.picked = true;
    cmp.forceSheet = false;
    cmp.dismissed = false;
    cmp.histKey = '';
    resetHint();
    paintHist(cmp.a);
    clearTimeout(cmp.timer);
    paintComposer(false);
    if (cmp.field) {
      var o = orderById(id);
      if (o)
        safe(function () {
          cmp.field.pulse(flavourOfRef(itemRef(o)).color, 1.2);
        });
      cmp.pulsed['@' + id] = 1;
    }
    caretEnd();
  }
  function caretEnd() {
    if (!cmp) return;
    var ta = cmp.ta,
      n = ta.value.length;
    safe(function () {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(n, n);
    });
  }
  function nudge(msg) {
    if (!cmp) return;
    var el = cmp.el;
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
    cmp.hint.innerHTML = esc(msg);
    cmp.hint.classList.add('is-warn');
    clearTimeout(cmp.hintTimer);
    var c = cmp;
    cmp.hintTimer = setTimeout(function () {
      if (cmp === c) {
        c.hint.innerHTML = kbdHTML('hint.continue');
        c.hint.classList.remove('is-warn');
        c.el.classList.remove('is-shake');
      }
    }, 2600);
    if (!el.classList.contains('is-dictating'))
      safe(function () {
        cmp.ta.focus({ preventScroll: true });
      });
  }
  function composerSubmit() {
    if (!cmp) return;
    // a sentence still being typed (example, trend, dictation) is completed at once (QA m13)
    if (cmp.typing && cmp.typingText != null) {
      var full = cmp.typingText;
      if (typeof cmp.typing.cancel === 'function')
        safe(function () {
          cmp.typing.cancel();
        });
      cmp.typing = null;
      cmp.typingText = null;
      cmp.ta.value = full;
      onComposerInput(false);
    }
    var text = cmp.ta.value.trim();
    if (!text) {
      nudge(t('cmp.empty'));
      return;
    }
    clearTimeout(cmp.timer);
    var wasReady = cmp.histReady;
    cmp.histReady = true;
    clearTimeout(cmp.histTimer);
    var a = paintComposer(false);
    // Entrée is the explicit moment to ask « which order? »
    if (cmp.histMode === 'sheet') {
      if (wasReady) nudge(t('cmp.pickFirst'));
      focusSheet();
      return;
    }
    if (cmp.histMode === 'nomatch' && !wasReady) return; // first Entrée shows « no such order », the next one goes on
    stopVoice(true);
    var c = cmp;
    var proceed = function (fresh) {
      if (cmp !== c) return;
      var anchor =
        c.histMode === 'pill' && c.anchorId ? orderById(c.anchorId) : null;
      startDraftFrom(text, fresh || a, anchor);
      if (c.ctx === 'home') state.lastStep = 1;
      go('clarify');
    };
    var known = AI ? AI.peek(text) : null;
    if (!AI || known) {
      if (AI && !known.used) toast(t('ai.off', { model: AI.model() }));
      proceed(null);
      return;
    }
    clearTimeout(c.aiTimer);
    c.go.disabled = true;
    c.go.setAttribute('aria-busy', 'true');
    c.hint.innerHTML = esc(t('ai.reading', { model: AI.model() }));
    c.hint.classList.remove('is-warn');
    askAi(c).then(function (res) {
      if (cmp !== c) return;
      c.go.disabled = false;
      c.go.removeAttribute('aria-busy');
      c.hint.innerHTML = kbdHTML('hint.continue');
      if (!res || !res.used) toast(t('ai.off', { model: AI.model() }));
      proceed(paintComposer(false));
    });
  }
  function startDraftFrom(text, a, anchorOrder) {
    var old = state.draft;
    var d = old && !old.sentId ? old : newDraft('');
    var sameAnchor =
      (d.anchor && anchorOrder && d.anchor.orderId === anchorOrder.id) ||
      (!d.anchor && !anchorOrder);
    if (d.text !== text || !d.q || !sameAnchor) {
      d.text = text;
      d.typed = text;
      d.analysis = a;
      d.stack = [];
      d.rec = null;
      d.pick = 0;
      d.note = null;
      var mods = (a.history && a.history.modifiers) || [];
      if (anchorOrder) {
        d.anchor = {
          orderId: anchorOrder.id,
          refId: anchorOrder.refId,
          modifiers: mods,
        };
        d.q =
          typeof E.createStateFromOrder === 'function'
            ? safe(function () {
                return E.createStateFromOrder(anchorOrder, mods, a);
              }, null)
            : null;
        if (!d.q) d.q = E.createState(a);
      } else {
        d.anchor = null;
        d.q = E.createState(a);
      }
      if (d.project) d.project.fromText = false;
    }
    ensureProject(d);
    d.phase = E.nextQuestion(d.q) ? 'questions' : 'project';
    state.draft = d;
    return d;
  }
  /* Type a text into the composer (examples, Ajuster, Inspirations, simulated dictation). */
  function setComposerText(text, opts) {
    if (!cmp) return Promise.resolve();
    opts = opts || {};
    if (cmp.typing && cmp.typing.cancel)
      safe(function () {
        cmp.typing.cancel();
      });
    cmp.ta.value = '';
    cmp.seen = {};
    cmp.dismissed = false;
    cmp.forceSheet = false;
    cmp.anchorId = null;
    cmp.picked = false;
    cmp.histReady = false;
    resetHint();
    onComposerInput();
    if (opts.instant || reduced()) {
      cmp.ta.value = text;
      cmp.histReady = true;
      onComposerInput();
      clearTimeout(cmp.timer);
      paintComposer(true);
      if (opts.caret) caretEnd();
      return Promise.resolve();
    }
    var c = cmp;
    var p = Mo.typeInto(cmp.ta, text, {
      cps: opts.fast ? 70 : 20,
      onTick: function () {
        if (cmp === c) onComposerInput();
      },
    });
    cmp.typing = p;
    cmp.typingText = text;
    return Promise.resolve(p).then(
      function () {
        if (cmp !== c) return;
        c.typing = null;
        c.typingText = null;
        c.histReady = true;
        if (c.ta.value !== text && !c.userTyped) c.ta.value = text;
        clearTimeout(c.timer);
        paintComposer(true);
        if (opts.caret) caretEnd();
      },
      function () {},
    );
  }

  /* Voice: real Web Speech when the browser grants it, otherwise a clearly labelled simulated dictation, inline. */
  function startVoice() {
    if (!cmp) return;
    if (cmp.voice) {
      stopVoice(false);
      return;
    }
    var c = cmp;
    var v = (c.voice = {
      rec: null,
      got: false,
      sim: false,
      timer: 0,
      pulse: 0,
      base: c.ta.value.trim(),
    });
    c.el.classList.add('is-dictating');
    c.mic.classList.add('is-live');
    c.mic.setAttribute('aria-pressed', 'true');
    c.mic.setAttribute('aria-label', t('cmp.micStop'));
    c.dictLabel.textContent = t('cmp.listening');
    c.dictSim.hidden = true;
    if (!c.wave) c.wave = Mo.waveform(c.waveHost, { bars: 18 });
    safe(function () {
      c.wave.start();
    });
    v.pulse = setInterval(function () {
      safe(function () {
        c.wave.pulse(
          v.sim || v.got
            ? 0.35 + Math.random() * 0.65
            : 0.12 + Math.random() * 0.2,
        );
      });
    }, 110);

    // Pas de dictée simulée : si le navigateur ne transcrit rien, on le dit et le client écrit.
    var fallback = function () {
      if (cmp !== c || c.voice !== v || v.got) return;
      if (v.rec)
        safe(function () {
          v.rec.onresult = v.rec.onerror = v.rec.onend = null;
          v.rec.abort();
        });
      stopVoice(false);
      nudge(t('cmp.noVoice'));
    };
    try {
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) throw new Error('unavailable');
      var rec = (v.rec = new SR());
      rec.lang = loc();
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = function (ev) {
        var out = '';
        for (var i = 0; i < ev.results.length; i++)
          out += ev.results[i][0].transcript;
        if (!out.trim()) return;
        v.got = true;
        clearTimeout(v.timer);
        c.ta.value = (v.base ? v.base + ' ' : '') + out.trim();
        onComposerInput();
      };
      rec.onerror = function () {
        fallback();
      };
      rec.onend = function () {
        if (v.got) {
          if (cmp === c && c.voice === v) stopVoice(false);
        } else fallback();
      };
      rec.start();
    } catch {
      fallback();
    }
  }
  function stopVoice(silent) {
    if (!cmp || !cmp.voice) return;
    var c = cmp,
      v = c.voice;
    c.voice = null;
    clearTimeout(v.timer);
    clearInterval(v.pulse);
    if (v.rec)
      safe(function () {
        v.rec.onresult = v.rec.onerror = v.rec.onend = null;
        v.rec.abort();
      });
    if (v.sim && c.typing && c.typing.cancel && !silent)
      safe(function () {
        c.typing.cancel();
      });
    safe(function () {
      if (c.wave) c.wave.stop();
    });
    c.el.classList.remove('is-dictating');
    c.mic.classList.remove('is-live');
    c.mic.setAttribute('aria-pressed', 'false');
    c.mic.setAttribute('aria-label', t('cmp.mic'));
    if (!silent) {
      clearTimeout(c.timer);
      paintComposer(true);
      caretEnd();
    }
  }

  /* ───────────────────────── Flavour surfaces (V4): NotaArt illustration on a nuanced note surface ─────────────────────────
     One language for every flavour-bearing card (taste grid, mode cards, Commander à nouveau, trends, swatches): the
     motion kit's .m-flavour / .m-surface markup + NotaArt, with the V3 colour tiles as fallback when a module is late. */
  function Art() {
    var a = window.NotaArt;
    return a && typeof a.svg === 'function' ? a : null;
  }
  function artSVG(id, size, color) {
    var a = Art();
    if (!a) return '';
    var fam = /^family:/.test(id || '') ? String(id).slice(7) : null;
    if (fam && typeof a.family === 'function') {
      var fs = safe(function () {
        return a.family(fam, { size: size || 72 });
      }, '');
      if (fs) return fs;
    }
    return safe(function () {
      return a.svg(fam || id || 'drop', { size: size || 72, color: color });
    }, '');
  }
  function noteStyle(hex) {
    var a = Art();
    if (a && typeof a.vars === 'function') {
      var v = safe(function () {
        return a.vars(hex);
      }, '');
      if (v) return v;
    }
    return '--note:' + hex;
  }
  /* the illustration id that stands for a value: the note itself, else its family */
  function artIdOf(slot, value, fallbackFamily) {
    var a = Art();
    if (a && typeof a.has === 'function') {
      if (
        safe(function () {
          return a.has(value);
        }, false)
      )
        return value;
      var n = noteById(value);
      if (
        n &&
        safe(function () {
          return a.has(n.id);
        }, false)
      )
        return n.id;
    }
    if (slot === 'family' || slot === 'familyGroup') return 'family:' + value;
    if (fallbackFamily) return 'family:' + fallbackFamily;
    return value;
  }
  function artOfRef(ref) {
    if (!ref) return 'drop';
    var ids = ref.noteIds || [];
    for (var i = 0; i < ids.length; i++) if (noteById(ids[i])) return ids[i];
    return ref.family ? 'family:' + ref.family : 'drop';
  }
  var CHECK_SVG =
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' +
    ICON.check +
    '"/></svg>';

  /* ───────────────────────── Accueil — landing of the platform ───────────────────────── */
  var TRY = [
    { key: 'try.1', text: 'ex.demo', icon: 'spark' },
    { key: 'try.2', text: 'ex.hist1', icon: 'history' },
    { key: 'try.3', text: 'ex.hist2', icon: 'history' },
  ];
  function againItems() {
    var seen = {},
      out = [];
    recentOrders(60).forEach(function (o) {
      if (!o.refId || seen[o.refId]) return;
      seen[o.refId] = 1;
      out.push(o);
    });
    return out.slice(0, 3);
  }
  function againHTML() {
    var items = againItems();
    if (!items.length)
      return (
        '<div class="ui-card ui-card--dashed c-empty">' +
        tx('again.empty') +
        '</div>'
      );
    var art = !!Art();
    return (
      '<div class="c-again">' +
      items
        .map(function (o) {
          var ref = itemRef(o) || {},
            f = flavourOfRef(ref);
          return (
            '<article class="c-acard' +
            (art ? ' m-surface c-acard--art' : '') +
            '" style="' +
            (art
              ? noteStyle(f.color)
              : '--c:' + esc(f.color) + ';--k:' + esc(f.ink)) +
            '"' +
            (art ? '' : ' data-tilt') +
            '>' +
            (art
              ? '<span class="m-surface__art c-acard__art" aria-hidden="true" data-sheen-depth>' +
                artSVG(artOfRef(ref), 140, f.color) +
                '</span>'
              : '') +
            '<div class="c-acard__top m-over">' +
            (art
              ? ''
              : '<span class="c-acard__ico">' + nIcon(f.icon) + '</span>') +
            '<span class="c-acard__ref">' +
            esc(ref.id || '') +
            '</span></div>' +
            '<div class="c-acard__body m-over"><h3>' +
            T(itemName(o)) +
            '</h3>' +
            '<p>' +
            tx('again.last', { qty: kg(o.qtyKg), ago: ago(createdAt(o)) }) +
            '<br>' +
            esc(no(itemNo(o))) +
            ' · ' +
            T(statusLabel(o)) +
            '</p></div>' +
            '<div class="c-acard__acts m-over">' +
            '<button type="button" class="c-acard__go" data-act="reorder" data-ref="' +
            esc(o.refId) +
            '" data-order="' +
            esc(o.id) +
            '">' +
            tx('again.order') +
            '</button>' +
            '<button type="button" class="c-acard__adj" data-act="adjust" data-id="' +
            esc(o.id) +
            '">' +
            tx('again.adjust') +
            '</button>' +
            '</div>' +
            '</article>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function trackItems() {
    var items = [];
    orders().forEach(function (o) {
      if (!isFinal(o)) items.push({ kind: 'order', x: o });
    });
    requests().forEach(function (r) {
      if (!isFinal(r))
        items.push({ kind: isExpert(r) ? 'expert' : 'sample', x: r });
    });
    items.sort(function (a, b) {
      return (asDate(createdAt(b.x)) || 0) - (asDate(createdAt(a.x)) || 0);
    });
    return items.slice(0, 3);
  }
  function shortStatus(x, s) {
    var key = 'short.' + s.status;
    if (STR[key]) return t(key);
    return stepLabel(x, s);
  }
  function railHTML(x) {
    var steps = tl(x),
      at = tlIndex(x);
    return (
      '<ol class="c-rail" style="--n:' +
      steps.length +
      '" aria-label="' +
      tx('step.of', { n: at + 1, total: steps.length }) +
      '">' +
      steps
        .map(function (s, i) {
          var when = tlAt(s);
          return (
            '<li class="' +
            (i < at ? 'is-done' : i === at ? 'is-now' : '') +
            '"><span>' +
            T(shortStatus(x, s)) +
            '</span>' +
            (when && i <= at
              ? '<span class="ui-num">' + esc(day(when)) + '</span>'
              : '') +
            '</li>'
          );
        })
        .join('') +
      '</ol>'
    );
  }
  function nextLine(it) {
    var x = it.x,
      steps = tl(x),
      at = tlIndex(x),
      nxt = steps[at + 1];
    if (it.kind === 'order') {
      if (x.status === 'revue') return th('track.review');
      if (x.deliveryDate)
        return th(
          x.deliveryEstimated === false ? 'track.delivered' : 'track.expected',
          { date: dayLong(x.deliveryDate) },
        );
    }
    return nxt
      ? th('track.next', { label: stepLabel(x, nxt) })
      : T(statusLabel(x));
  }
  function trackHTML() {
    var items = trackItems();
    if (!items.length)
      return (
        '<div class="ui-card ui-card--dashed c-empty">' +
        tx('track.empty') +
        '</div>'
      );
    return (
      '<div class="c-track' +
      (items.length > 1 ? ' c-track--multi' : '') +
      '">' +
      items
        .map(function (it) {
          var x = it.x,
            ref = itemRef(x),
            f = ref
              ? flavourOfRef(ref)
              : { color: '#0B1215', ink: '#DAE15A', icon: 'user' };
          var what =
            it.kind === 'order'
              ? laneOf(x).name + ' ' + no(itemNo(x)) + ' · ' + kg(x.qtyKg)
              : (it.kind === 'expert'
                  ? laneLabels('expert').name
                  : t('item.sample')) +
                ' ' +
                no(itemNo(x));
          return (
            '<button type="button" class="ui-card c-tcard" data-act="' +
            (it.kind === 'order' ? 'open-order' : 'open-request') +
            '" data-id="' +
            esc(x.id) +
            '">' +
            '<span class="c-tcard__h">' +
            (ref ? sw(f, 'c-sw--sm', artOfRef(ref)) : sw(f, 'c-sw--sm')) +
            '<span class="c-tcard__t"><strong>' +
            T(itemName(x)) +
            '</strong><span>' +
            esc(what) +
            '</span></span>' +
            statusPill(x) +
            '</span>' +
            railHTML(x) +
            '<span class="c-tcard__next"><span>' +
            nextLine(it) +
            '</span>' +
            ico('arrowRight', 'c-ico--16') +
            '</span>' +
            '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  /* ── Trends (V4 §2): « Tendances · <pays> » and « Tendances · Monde », one editorial system ── */
  function trendsData() {
    var r =
      typeof E.trends === 'function'
        ? safe(function () {
            return E.trends(regionId());
          }, null)
        : null;
    if (r && (r.country || r.world)) return r;
    return localTrends();
  }
  /* minimal fallback while the engine data is not there: the three V3 inspirations, as world trends */
  function localTrends() {
    var L = {
      fr: [
        [
          'Fraise & basilic',
          'L’accord vert et fruité des eaux pétillantes premium',
          'Un accord fraise basilic naturel pour une eau pétillante',
        ],
        [
          'Yuzu & gingembre',
          'Agrume japonais et chaleur douce, pour un soda adulte',
          'Un arôme yuzu gingembre pour un soda premium',
        ],
        [
          'Pêche & thé vert',
          'Le classique du thé glacé, en version naturelle',
          'Une pêche thé vert naturelle pour un thé glacé prêt à boire',
        ],
      ],
      en: [
        [
          'Strawberry & basil',
          'The green, fruity pairing of premium sparkling waters',
          'A natural strawberry and basil pairing for a sparkling water',
        ],
        [
          'Yuzu & ginger',
          'Japanese citrus with gentle warmth, for a grown-up soda',
          'A yuzu and ginger flavour for a premium soda',
        ],
        [
          'Peach & green tea',
          'The iced-tea classic, in a natural version',
          'A natural peach and green tea flavour for a ready-to-drink iced tea',
        ],
      ],
    };
    var rows = L[lang()] || L.en;
    var ids = [
      ['fraise', 'basilic'],
      ['yuzu', 'gingembre'],
      ['peche', 'the-vert'],
    ];
    return {
      world: {
        items: rows.map(function (x, i) {
          return {
            id: 'w' + i,
            noteIds: ids[i],
            title: x[0],
            blurb: x[1],
            prefill: x[2],
            signal: '',
          };
        }),
      },
    };
  }
  function trendCardHTML(it, i, scope) {
    var notes = (it.noteIds || [])
      .map(function (id, k) {
        return (
          noteById(id) ||
          (Art() &&
          safe(function () {
            return Art().has(id);
          }, false)
            ? { id: id, color: (it.colors || [])[k] || it.color }
            : null)
        );
      })
      .filter(Boolean);
    var c1 = (notes[0] && notes[0].color) || it.color || '#C9BEA8',
      c2 = (notes[1] && notes[1].color) || (it.colors || [])[1];
    var art = !!Art();
    var arts;
    if (art) {
      arts =
        '<span class="m-surface__art c-trend__art" aria-hidden="true" data-sheen-depth>' +
        artSVG(notes[0] ? notes[0].id : 'drop', 116, c1) +
        '</span>' +
        (notes[1]
          ? '<span class="c-trend__art2" aria-hidden="true">' +
            artSVG(notes[1].id, 64, c2) +
            '</span>'
          : '');
    } else {
      arts =
        '<span class="c-trend__orbs" aria-hidden="true">' +
        notes
          .slice(0, 2)
          .map(function (n) {
            return '<i style="--c:' + esc(n.color) + '"></i>';
          })
          .join('') +
        '</span>';
    }
    var hint =
      it.productLabel ||
      (it.productHint && label('product', it.productHint) !== it.productHint
        ? label('product', it.productHint)
        : '');
    return (
      '<button type="button" class="c-trend' +
      (art ? ' m-surface' : '') +
      '" data-act="trend" data-scope="' +
      scope +
      '" data-i="' +
      i +
      '" style="' +
      noteStyle(c1) +
      (c2 ? ';--note2:' + esc(c2) : '') +
      '" aria-label="' +
      tx('trends.open', { title: it.title }) +
      '">' +
      arts +
      '<span class="c-trend__body m-over">' +
      (hint ? '<span class="c-trend__hint">' + T(hint) + '</span>' : '') +
      '<strong class="c-trend__title">' +
      T(it.title) +
      '</strong>' +
      (it.blurb
        ? '<span class="c-trend__blurb">' + T(it.blurb) + '</span>'
        : '') +
      '</span>' +
      (it.signal
        ? '<span class="c-trend__signal m-over">' +
          ico('trend', 'c-ico--16') +
          '<span>' +
          T(it.signal) +
          '</span></span>'
        : '') +
      '<span class="c-trend__go m-over" aria-hidden="true">' +
      ico('arrowRight', 'c-ico--16') +
      '</span>' +
      '</button>'
    );
  }
  function trendSectionHTML(sec, scope) {
    if (!sec || !sec.items || !sec.items.length) return '';
    var r = regionObj();
    var title =
      scope === 'world'
        ? sec.label || t('trends.world')
        : sec.label ||
          t('trends.country', { country: countryName(regionCountry(r)) });
    return (
      '<section class="c-trendsec c-trendsec--' +
      scope +
      '" aria-labelledby="h-trends-' +
      scope +
      '" data-trendsec="' +
      scope +
      '">' +
      '<div class="c-trendsec__h">' +
      '<span class="c-trendsec__ico" aria-hidden="true">' +
      ico(scope === 'world' ? 'globe' : 'pin', 'c-ico--18') +
      '</span>' +
      '<h3 id="h-trends-' +
      scope +
      '">' +
      T(title) +
      '</h3>' +
      '<span class="c-demo-tag">' +
      T(sec.note || t('trends.demo')) +
      '</span>' +
      '</div>' +
      '<div class="c-trends c-trends--' +
      scope +
      '" style="--n:' +
      sec.items.length +
      '">' +
      sec.items
        .map(function (it, i) {
          return trendCardHTML(it, i, scope);
        })
        .join('') +
      '</div>' +
      '</section>'
    );
  }
  function trendsInnerHTML() {
    var d = trendsData();
    state.trends = d;
    return (
      trendSectionHTML(d.country, 'country') +
      trendSectionHTML(d.world, 'world')
    );
  }
  function countryName(code) {
    var f = i18nFn('countryName');
    if (f) {
      var s = safe(function () {
        return f.call(I18N, code);
      }, '');
      if (s) return s;
    }
    return STR['country.' + code] ? t('country.' + code) : code;
  }
  function homeHTML() {
    var c = contact(),
      co = company();
    return (
      '<section class="c-hero" data-hero>' +
      '<div class="c-hero__fallback" data-hero-fallback aria-hidden="true"></div>' +
      '<div class="c-hero__in">' +
      '<div class="c-hero__copy">' +
      '<p class="ui-eyebrow c-hero__eyebrow">' +
      tx('home.eyebrow', {
        name: c.short || 'Julien',
        company: co.name || 'PME Boissons',
      }) +
      '</p>' +
      '<h1>' +
      tx('home.h1') +
      '</h1>' +
      '<p class="c-hero__sub">' +
      tx('home.sub') +
      '</p>' +
      composerHTML({
        glass: true,
        rows: 2,
        label: t('home.cmpLabel'),
        placeholder: t('home.ph'),
      }) +
      '<div class="c-hero__try"><span>' +
      tx('try.label') +
      '</span>' +
      TRY.map(function (x, i) {
        return (
          '<button type="button" class="c-try" data-act="try" data-i="' +
          i +
          '">' +
          ico(x.icon) +
          tx(x.key) +
          '</button>'
        );
      }).join('') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="c-hero__trust"><div class="c-hero__trustin">' +
      '<span>' +
      ico('shield') +
      tx('trust.1') +
      '</span>' +
      '<span>' +
      ico('bolt') +
      tx('trust.2') +
      '</span>' +
      '<span>' +
      ico('person') +
      tx('trust.3') +
      '</span>' +
      '</div></div>' +
      '</section>' +
      '<div class="c-land">' +
      '<section class="c-sec" data-reveal aria-labelledby="h-again">' +
      '<div class="c-sech"><div class="c-sech__t"><p class="ui-eyebrow">' +
      tx('again.eyebrow') +
      '</p><h2 id="h-again">' +
      tx('again.title') +
      '</h2></div>' +
      '<p class="c-sech__aside">' +
      tx('again.aside') +
      '</p></div>' +
      '<div data-again>' +
      againHTML() +
      '</div>' +
      '</section>' +
      '<section class="c-sec c-sec--track" data-reveal aria-labelledby="h-encours">' +
      '<div class="c-sech"><div class="c-sech__t"><p class="ui-eyebrow">' +
      tx('track.eyebrow') +
      '</p><h2 id="h-encours">' +
      tx('track.title') +
      '</h2></div>' +
      '<button type="button" class="c-linkbtn" data-act="nav" data-view="list"><span>' +
      tx('track.all') +
      '</span>' +
      ico('arrowRight', 'c-ico--18 c-ico--arrow') +
      '</button></div>' +
      '<div data-inprogress>' +
      trackHTML() +
      '</div>' +
      '</section>' +
      '<section class="c-sec c-trendband" data-reveal aria-labelledby="h-trends">' +
      '<div class="c-sech"><div class="c-sech__t"><p class="ui-eyebrow">' +
      tx('trends.eyebrow') +
      '</p><h2 id="h-trends">' +
      tx('trends.title') +
      '</h2></div>' +
      '<p class="c-sech__aside">' +
      tx('trends.lead') +
      '</p></div>' +
      '<div class="c-trendsets" data-trends>' +
      trendsInnerHTML() +
      '</div>' +
      '</section>' +
      '</div>'
    );
  }
  var HERO_PALETTE = ['#F3EBD3', '#DAE15A', '#929C00', '#E8C98A', '#C8374F'];
  function sheenOn(nodes, o) {
    if (!nodes || !nodes.length) return null;
    if (has('sheen') && !reduced())
      return own(
        safe(function () {
          return RM.sheen(nodes, o || {});
        }, null),
      );
    return null;
  }
  function homeMount(root) {
    var hero = root.querySelector('[data-hero]');
    var ta = root.querySelector('[data-need]');
    var field = Mo.aromaField(hero, {
      interactive: true,
      palette: HERO_PALETTE,
      origin: ta || undefined,
    });
    if (field) {
      own(field);
      if (field.renderer !== 'none') {
        var fb = root.querySelector('[data-hero-fallback]');
        if (fb) fb.remove();
      }
    }
    mountComposer(root, { ctx: 'home', field: field, glass: true });
    paintComposer(false);
    var tilts = root.querySelectorAll('[data-tilt]');
    if (tilts.length) own(Mo.tilt(tilts, { max: 5 }));
    var acards = root.querySelectorAll('.c-acard.m-surface');
    if (acards.length) own(Mo.tilt(acards, { max: 3 }));
    sheenOn(root.querySelectorAll('.c-trend.m-surface'), { strength: 0.8 });
    if (state.seed) {
      var s = state.seed;
      state.seed = null;
      later(
        function () {
          setComposerText(s.text, {
            caret: true,
            instant: !!s.instant,
            fast: true,
          });
        },
        s.instant ? 0 : 380,
      );
    } else if (state.startMode === 'voice') {
      state.startMode = null;
      later(startVoice, 420);
    } else if (state.homeText && cmp) {
      cmp.ta.value = state.homeText;
      cmp.histReady = true;
      onComposerInput(false);
      clearTimeout(cmp.timer);
      paintComposer(false);
    }
  }
  function homeRefresh() {
    var box = $screen.querySelector('[data-inprogress]');
    if (box) box.innerHTML = trackHTML();
  }
  /* region changed (same language): the country section swaps in place, the rest only re-formats */
  function homeRegionSwap() {
    var box = $screen.querySelector('[data-trends]');
    if (!box) return;
    var swap = function () {
      box.innerHTML = trendsInnerHTML();
      sheenOn(box.querySelectorAll('.c-trend.m-surface'), { strength: 0.8 });
      box.classList.remove('is-leaving');
      if (!reduced()) {
        box.classList.remove('is-entering');
        void box.offsetWidth;
        box.classList.add('is-entering');
      }
    };
    var again = $screen.querySelector('[data-again]');
    if (again) {
      again.innerHTML = againHTML();
      var ac = again.querySelectorAll('.c-acard.m-surface');
      if (ac.length) own(Mo.tilt(ac, { max: 3 }));
    }
    homeRefresh();
    if (reduced()) return swap();
    box.classList.add('is-leaving');
    later(swap, 220);
  }
  /* Ajuster: « Comme ma commande n° 503 de Vanille bourbon, mais » with the caret at the end */
  function adjustText(o) {
    return t('adjust.text', { no: no(itemNo(o)), name: itemName(o) });
  }

  /* ───────────────────────── Step 1 — Besoin ───────────────────────── */
  var EXAMPLES = ['ex.demo', 'ex.2', 'ex.3', 'ex.4'];
  var HIST_EX = ['ex.hist1', 'ex.hist2'];
  function needHTML() {
    return (
      flowbar(1) +
      '<div class="c-need">' +
      '<header class="c-head" data-reveal>' +
      '<h1>' +
      tx('need.h1') +
      '</h1>' +
      '<p class="ui-lead">' +
      tx('need.lead') +
      '</p>' +
      '</header>' +
      '<div data-reveal>' +
      composerHTML({ rows: 3 }) +
      '</div>' +
      '<div class="c-under" data-reveal>' +
      '<div class="c-legend"><span><i data-kind="direct"></i>' +
      tx('legend.direct') +
      '</span><span><i data-kind="generic"></i>' +
      tx('legend.generic') +
      '</span><span><i data-kind="history"></i>' +
      tx('legend.history') +
      '</span></div>' +
      '</div>' +
      '<div class="c-examples" data-reveal>' +
      '<div class="c-examples__h"><span class="ui-eyebrow">' +
      tx('need.examples') +
      '</span></div>' +
      '<div class="c-examples__list">' +
      EXAMPLES.map(function (k, i) {
        return (
          '<button type="button" class="c-ex" data-act="example" data-i="' +
          i +
          '">' +
          esc(cap(t(k))) +
          '</button>'
        );
      }).join('') +
      HIST_EX.map(function (k, i) {
        return (
          '<button type="button" class="c-ex c-ex--hist" data-act="example" data-i="h' +
          i +
          '">' +
          ico('history') +
          esc(cap(t(k))) +
          '</button>'
        );
      }).join('') +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }
  function needMount(root) {
    var d = draft();
    mountComposer(root, { ctx: 'need' });
    cmp.ta.value = d.typed != null ? d.typed : d.text || '';
    if (d.anchor && cmp.ta.value) {
      cmp.anchorId = d.anchor.orderId;
      cmp.picked = true;
    }
    // First paint is silent: what was already understood is simply there.
    paintComposer(false);
    if (state.seed) {
      var s = state.seed;
      state.seed = null;
      later(function () {
        setComposerText(s.text, { caret: true, fast: true });
      }, 300);
    } else if (state.startMode === 'voice') {
      state.startMode = null;
      later(startVoice, 420);
    } else if (state.startMode === 'text') {
      state.startMode = null;
      later(caretEnd, 60);
    }
  }

  /* ───────────────────────── Step 2 — Précisions (taste block, questions by impact, then « Votre projet ») ───────────────────────── */
  var MISS_KEY = {
    family: 'taste',
    familyGroup: 'taste',
    taste: 'taste',
    tasteMode: 'tasteMode',
    note: 'note',
    pairing: 'pairing',
    product: 'product',
    productGroup: 'product',
    format: 'format',
    natural: 'natural',
    target: 'target',
    stage: 'stage',
    company: 'company',
    volume: 'volume',
  };
  function missLabel(slot) {
    return MISS_KEY[slot] ? t('miss.' + MISS_KEY[slot]) : slot;
  }
  var PROJECT_SLOTS = {
    company: 1,
    contact: 1,
    stage: 1,
    volume: 1,
    project: 1,
  };
  var clar = null;
  function summaryOf(d) {
    var proj = d.project ? projectPayload(d) : undefined;
    return (
      safe(function () {
        return E.summary(d.q, proj);
      }, null) ||
      safe(function () {
        return E.summary(d.q);
      }, null) || {
        understood: [],
        deductions: [],
        missing: [],
        precision: 0,
        status: t('common.tbd'),
      }
    );
  }
  function understoodChip(u) {
    var from = (u.from || []).filter(Boolean);
    var byAi = aiSlotsOf(state.draft && state.draft.analysis);
    var tip = from.length
      ? byAi[u.slot]
        ? t('tip.ai', { model: byAi[u.slot], words: from.join(', ') })
        : t('tip.from', { words: from.join(', ') })
      : t(
          u.source === 'order' || u.source === 'anchor'
            ? 'tip.order'
            : 'tip.answer',
        );
    var kind = chipKind(null, u),
      col = colourOfValue(u.slot, u.value);
    return (
      '<button type="button" class="ui-chip c-understood' +
      chipClass(kind) +
      '" data-act="chip-src" data-key="' +
      esc(u.slot + ':' + u.value) +
      '" data-tip="' +
      esc(tip) +
      '">' +
      (col ? dot(col.color) : '') +
      T(u.label) +
      '</button>'
    );
  }
  function analysisLine(sum, d) {
    var p = sum.precision || 0;
    if (p >= 100) return [t('an.full.t'), t('an.full.s')];
    if (d.phase === 'project' && p >= 60)
      return [t('an.proj.t'), t('an.proj.s')];
    if (p >= 50) return [t('an.good.t'), t('an.good.s')];
    return [t('an.start.t'), t('an.start.s')];
  }
  function anchorOrder(d) {
    return d && d.anchor ? orderById(d.anchor.orderId) : null;
  }
  function anchorLineHTML(d) {
    var o = anchorOrder(d);
    if (!o) return '';
    return (
      '<div class="c-an__anchor">' +
      sw(flavourOfRef(itemRef(o)), 'c-sw--xs') +
      '<span><strong>' +
      tx('an.anchor', { date: dayLong(createdAt(o)) }) +
      '</strong> <span>· ' +
      T(itemName(o)) +
      ', ' +
      esc(no(itemNo(o))) +
      '</span></span></div>'
    );
  }
  function clarifyHTML() {
    var d = draft();
    return (
      flowbar(2) +
      '<div class="c-split">' +
      '<div class="c-split__left">' +
      '<section class="ui-card c-an" data-reveal aria-label="' +
      tx('an.aria') +
      '" data-an>' +
      '<div class="c-an__quote">' +
      '<div class="c-an__qtop"><span class="ui-eyebrow">' +
      tx('an.yours') +
      '</span>' +
      '<button type="button" class="c-linkbtn c-linkbtn--sm" data-act="edit-need">' +
      ico('pencil', 'c-ico--16') +
      '<span>' +
      tx('common.edit') +
      '</span></button></div>' +
      '<p class="c-an__qtext" title="' +
      esc(d.text) +
      '">' +
      esc(quote(d.text)) +
      '</p>' +
      anchorLineHTML(d) +
      '</div>' +
      '<div class="c-an__top"><div class="c-an__gauge" data-gauge></div><div class="c-an__title"><strong data-an-title></strong><span data-an-sub></span></div></div>' +
      '<div class="c-block"><span class="ui-eyebrow">' +
      tx('an.understood') +
      '</span><div class="c-block__chips" data-understood></div></div>' +
      '<div class="c-block"><span class="ui-eyebrow">' +
      tx('an.deduce') +
      '</span><div data-deductions></div></div>' +
      '<div class="c-block"><span class="ui-eyebrow">' +
      tx('an.missing') +
      '</span><ul class="c-missing" data-missing></ul></div>' +
      '</section>' +
      '</div>' +
      '<div data-right></div>' +
      '</div>'
    );
  }
  function clarifyMount(root) {
    var d = draft();
    if (!d.q) {
      d.analysis = analyzeText(d.text);
      d.q = E.createState(d.analysis);
    }
    ensureProject(d);
    clar = {
      root: root,
      right: root.querySelector('[data-right]'),
      busy: false,
      knownDed: null,
      dedsOpen: false,
      proj: null,
      rh: [],
      other: null,
      filter: null,
    };
    if (state.restoreClar) {
      clar.dedsOpen = !!state.restoreClar.dedsOpen;
      clar.filter = state.restoreClar.filter;
      clar.qslot = (E.nextQuestion(d.q) || {}).slot;
      state.restoreClar = null;
    }
    clar.gauge = Mo.gauge(root.querySelector('[data-gauge]'), { size: 84 });
    var c = clar;
    own({
      destroy: function () {
        rightTeardown(c);
        safe(function () {
          if (c.gauge.destroy) c.gauge.destroy();
        });
        if (clar === c) clar = null;
      },
    });
    paintAnalysis(false, null);
    paintRight(false);
  }
  /* « 13 références du catalogue à départager » — the count line, in any language */
  var COUNT_RX =
    /r[ée]f[ée]ren|referenc|referenz|catalog|katalog|cat[áa]logo|d[ée]partager|aroma|flavou?r|aromen|aromi/i;
  function paintAnalysis(animated, fromRect) {
    if (!clar) return;
    var d = draft(),
      sum = summaryOf(d),
      root = clar.root;
    var p = Math.max(0, Math.min(100, Math.round(sum.precision || 0)));
    safe(function () {
      clar.gauge.set(p, typo(sum.status || ''));
    });
    var line = analysisLine(sum, d);
    root.querySelector('[data-an-title]').textContent = line[0];
    root.querySelector('[data-an-sub]').textContent = line[1];

    // understood chips — new ones land from the option that was just chosen
    var box = root.querySelector('[data-understood]');
    var und = (sum.understood || []).filter(function (u) {
      return u.slot !== 'history';
    });
    syncChips(
      box,
      und.map(function (u) {
        return {
          key: u.slot + ':' + u.value,
          label: typo(u.label),
          html: understoodChip(u),
        };
      }),
      {
        animated: animated,
        rectFor: function () {
          return fromRect;
        },
        emptyKey: 'none:' + lang(),
        emptyHTML: tx('an.none'),
      },
    );

    // deductions: the three most useful as one-liners, the rest behind « +N » (scrolls inside the card when open)
    var deds = sum.deductions || [];
    var known = clar.knownDed || {},
      first = !clar.knownDed,
      seen = {};
    deds.forEach(function (x) {
      seen[x.id || x.label] = 1;
    });
    var isNew = function (x) {
      return !first && !known[x.id || x.label];
    };
    var count = deds
      .filter(function (x) {
        return (
          (x.id === 'count' || x.kind === 'count' || COUNT_RX.test(x.label)) &&
          /\d/.test(x.label)
        );
      })
      .slice(0, 1);
    var rest = deds
      .filter(function (x) {
        return count.indexOf(x) < 0;
      })
      .reverse();
    rest.sort(function (a, b) {
      return (isNew(b) ? 1 : 0) - (isNew(a) ? 1 : 0);
    });
    var ranked = count.concat(rest);
    var dl = root.querySelector('[data-deductions]');
    dl.innerHTML = ranked.length
      ? '<ul class="c-deds' +
        (clar.dedsOpen ? ' is-all' : '') +
        '">' +
        ranked
          .map(function (x, i) {
            return (
              '<li class="' +
              (i >= 3 ? 'is-extra' : '') +
              (animated && isNew(x) && i < 3 ? ' c-enter' : '') +
              '" title="' +
              esc(typo(x.because || '')) +
              '">' +
              ico('bulb') +
              '<span>' +
              T(x.label) +
              '</span></li>'
            );
          })
          .join('') +
        '</ul>' +
        (ranked.length > 3
          ? '<button type="button" class="c-deds__more" data-act="deds-more" aria-expanded="' +
            clar.dedsOpen +
            '">' +
            esc(
              clar.dedsOpen ? t('an.less') : tn('an.more', ranked.length - 3),
            ) +
            '</button>'
          : '')
      : '<p class="c-block__none">' + tx('an.noDed') + '</p>';
    clar.knownDed = seen;

    // open slots, including the project items — each one is a question to come
    var q = d.phase === 'questions' ? E.nextQuestion(d.q) : null;
    var detail = {};
    (sum.missingDetail || []).forEach(function (m) {
      detail[m.slot] = m.label;
    });
    var miss = (sum.missing || []).slice();
    // older engines do not count the project: add its open items so the list stays honest
    var pr = d.project;
    if (
      pr &&
      miss.indexOf('company') < 0 &&
      miss.indexOf('project') < 0 &&
      !(sum.precisionParts || []).some(function (x) {
        return PROJECT_SLOTS[x.slot];
      })
    ) {
      if (!pr.companyName) miss.push('company');
      if (!pr.stage) miss.push('stage');
      if (!(pr.volumeKnown && pr.unitsPerYear)) miss.push('volume');
    }
    var ml = root.querySelector('[data-missing]');
    var items = miss.map(function (slot) {
      var proj = !!PROJECT_SLOTS[slot];
      var now = q
        ? q.slot === slot || (q.slot === 'note' && slot === 'taste')
        : proj && d.phase === 'project';
      return (
        '<li class="' +
        (now ? 'is-now' : '') +
        (proj ? ' is-proj' : '') +
        '">' +
        T(detail[slot] || missLabel(slot)) +
        '</li>'
      );
    });
    ml.innerHTML = items.length
      ? items.join('')
      : '<li class="c-missing__none">' + tx('an.allSet') + '</li>';
  }

  /* ── questions ── */
  function slotOf(d, name) {
    return d.q && d.q.slots ? d.q.slots[name] : undefined;
  }
  function qKind(q) {
    if (q.kind) return q.kind;
    if (q.slot === 'tasteMode') return 'mode';
    if (q.slot === 'note' || q.slot === 'family') return 'grid';
    if (q.slot === 'pairing') return 'pairing';
    return 'cards';
  }
  function allowCustom(q) {
    if (q.allowCustom != null) return !!q.allowCustom;
    return (
      ['note', 'pairing', 'product', 'target', 'family'].indexOf(q.slot) >= 0
    );
  }
  var CHECK =
    '<span class="c-check" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="' +
    ICON.check +
    '"/></svg></span>';
  function modeFallback() {
    return [
      { value: 'unique', label: t('mode.unique'), sub: t('mode.unique.sub') },
      { value: 'accord', label: t('mode.accord'), sub: t('mode.accord.sub') },
    ];
  }
  function tasteOf(d) {
    var tt =
      typeof E.taste === 'function'
        ? safe(function () {
            return E.taste(d.q);
          }, null)
        : null;
    return (
      tt || (d.q && d.q.taste) || (d.q && d.q.slots && d.q.slots.taste) || {}
    );
  }
  /* the two notes that illustrate « Saveur unique » / « Accord de saveurs » for this request */
  function modeNotes(d) {
    var fam = slotOf(d, 'family'),
      notesK = tasteOf(d).notes || [];
    var base =
      noteById(notesK[0]) ||
      noteList().find(function (n) {
        return fam && n.family === fam;
      }) ||
      noteById('fraise');
    var second = null;
    if (base && typeof E.pairings === 'function') {
      var pr = safe(function () {
        return E.pairings(base.id);
      }, null);
      second = pr && pr[0] ? noteById(pr[0].value || pr[0].id) : null;
    }
    if (!second) second = noteById('basilic');
    return [base, second];
  }
  function modeColours(d) {
    var n = modeNotes(d);
    return [
      (n[0] && n[0].color) ||
        (familyMeta(slotOf(d, 'family')) || {}).color ||
        '#D8475C',
      (n[1] && n[1].color) || '#5E9F4E',
    ];
  }
  /* the answer given last time this question was on screen (after « back »), shown selected */
  function preselected(q) {
    var p = draft().preselect;
    return p && p.slot === q.slot ? p.value : null;
  }
  function pressedAttr(q, value) {
    var on = preselected(q) === value;
    return ' aria-pressed="' + on + '"' + (on ? ' data-was="1"' : '');
  }
  function modesHTML(q) {
    var d = draft(),
      cols = modeColours(d),
      ns = modeNotes(d),
      art = !!Art();
    var opts = q.options && q.options.length ? q.options : modeFallback();
    var orb = function (c) {
      return '<i class="c-orb" style="--c:' + esc(c) + '"></i>';
    };
    return (
      '<div class="c-modes" role="group" aria-label="' +
      esc(typo(q.title)) +
      '">' +
      opts
        .map(function (o) {
          var fb =
            modeFallback().find(function (m) {
              return m.value === o.value;
            }) || {};
          var cs =
            o.colors && o.colors.length
              ? o.colors
              : o.value === 'accord'
                ? cols
                : [cols[0]];
          var accord = o.value === 'accord';
          var vis = art
            ? accord
              ? '<span class="c-mode__art c-mode__art--a">' +
                artSVG(ns[0] ? ns[0].id : 'drop', 112, cs[0]) +
                '</span><span class="c-mode__art c-mode__art--b">' +
                artSVG(ns[1] ? ns[1].id : 'drop', 96, cs[1] || cols[1]) +
                '</span>'
              : '<span class="c-mode__art">' +
                artSVG(ns[0] ? ns[0].id : 'drop', 124, cs[0]) +
                '</span>'
            : accord
              ? orb(cs[0]) + orb(cs[1] || cols[1])
              : orb(cs[0]);
          return (
            '<button type="button" class="c-mode c-mode--' +
            esc(o.value) +
            (art ? ' m-surface c-mode--art' : '') +
            '" data-act="answer" data-slot="' +
            esc(q.slot) +
            '" data-value="' +
            esc(o.value) +
            '"' +
            pressedAttr(q, o.value) +
            (art
              ? ' style="' +
                noteStyle(cs[0]) +
                (accord && (cs[1] || cols[1])
                  ? ';--note2:' + esc(cs[1] || cols[1])
                  : '') +
                '"'
              : '') +
            '>' +
            '<span class="c-mode__vis" aria-hidden="true" data-sheen-depth>' +
            vis +
            '</span>' +
            '<span class="c-mode__txt m-over"><strong>' +
            T(o.label || fb.label) +
            '</strong><span>' +
            T(o.sub || o.need || fb.sub || '') +
            '</span></span>' +
            CHECK +
            '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  /* V4 flavour tile: .m-flavour (NotaArt illustration on a nuanced surface), same footprint as the V3 tile */
  function flavCard(q, o) {
    var m = optMeta(q.slot, o);
    var color = m.color || '#929C00',
      ink = m.ink || contrastInk(color);
    var nn =
      q.slot === 'note' || q.slot === 'pairing' ? noteById(o.value) : null;
    var sub =
      o.sub ||
      o.kindLabel ||
      (nn && nn.groupLabel) ||
      (m.family && q.slot === 'note'
        ? (familyMeta(m.family) || {}).label || label('family', m.family)
        : '');
    if (Art()) {
      return (
        '<button type="button" class="m-flavour c-fcard" data-act="answer" data-slot="' +
        esc(q.slot) +
        '" data-value="' +
        esc(o.value) +
        '"' +
        pressedAttr(q, o.value) +
        ' style="' +
        noteStyle(color) +
        '">' +
        '<span class="m-flavour__art" aria-hidden="true">' +
        artSVG(artIdOf(q.slot, o.value, m.family), 84, color) +
        '</span>' +
        '<span class="m-flavour__text"><span class="m-flavour__label">' +
        T(o.label) +
        '</span>' +
        (sub ? '<span class="m-flavour__family">' + T(sub) + '</span>' : '') +
        '</span>' +
        '<span class="m-flavour__check" aria-hidden="true">' +
        CHECK_SVG +
        '</span>' +
        '</button>'
      );
    }
    return (
      '<button type="button" class="c-flav" data-act="answer" data-slot="' +
      esc(q.slot) +
      '" data-value="' +
      esc(o.value) +
      '"' +
      pressedAttr(q, o.value) +
      ' style="--c:' +
      esc(color) +
      ';--k:' +
      esc(ink) +
      '">' +
      '<span class="c-flav__ico">' +
      nIcon(m.icon) +
      '</span>' +
      '<span class="c-flav__l"><strong>' +
      T(o.label) +
      '</strong>' +
      (sub ? '<small>' + T(sub) + '</small>' : '') +
      '</span>' +
      CHECK +
      '</button>'
    );
  }
  /* Long grids (the accord base note: 40+ notes) show one family at a time behind filter chips, never a 2 500 px scroll. */
  var LONG_GRID = 14;
  function gridGroups(q) {
    var byVal = {};
    q.options.forEach(function (o) {
      byVal[o.value] = o;
    });
    var groups = (q.groups || [])
      .filter(function (g) {
        return g.values && g.values.length;
      })
      .map(function (g) {
        return {
          id: g.family || g.id || g.label,
          label: g.label || label('family', g.family),
          opts: g.values
            .map(function (v) {
              return byVal[v];
            })
            .filter(Boolean),
        };
      })
      .filter(function (g) {
        return g.opts.length;
      });
    if (groups.length < 2) {
      var byFam = {},
        order = [];
      q.options.forEach(function (o) {
        var m = optMeta(q.slot, o),
          f = m.family || 'autres';
        if (!byFam[f]) {
          byFam[f] = [];
          order.push(f);
        }
        byFam[f].push(o);
      });
      groups = order.map(function (f) {
        return { id: f, label: label('family', f) || f, opts: byFam[f] };
      });
    }
    var popular = q.options.filter(function (o) {
      return o.popular || o.featured;
    });
    if (popular.length < 4) {
      popular = [];
      for (var r = 0; popular.length < 8 && r < 4; r++)
        groups.forEach(function (g) {
          if (g.opts[r] && popular.length < 8) popular.push(g.opts[r]);
        });
    }
    return [
      {
        id: '__pop',
        label: rowOf('grid.popular') ? t('grid.popular') : '★',
        opts: popular,
      },
    ].concat(groups);
  }
  function flavsHTML(q) {
    if (q.options.length > LONG_GRID) {
      var gs = gridGroups(q);
      var cur =
        clar &&
        clar.filter &&
        gs.some(function (g) {
          return g.id === clar.filter;
        })
          ? clar.filter
          : '__pop';
      var pre = preselected(q);
      if (
        pre &&
        cur === '__pop' &&
        !gs[0].opts.some(function (o) {
          return o.value === pre;
        })
      ) {
        var hit = gs.find(function (g) {
          return g.opts.some(function (o) {
            return o.value === pre;
          });
        });
        if (hit) cur = hit.id;
      }
      var g =
        gs.find(function (x) {
          return x.id === cur;
        }) || gs[0];
      return (
        '<div class="c-flavgroups" role="group" aria-label="' +
        esc(typo(q.title)) +
        '">' +
        otherHTML(q, true) +
        '<div class="c-gridfilter" role="group" aria-label="' +
        tx('grid.filter') +
        '">' +
        gs
          .map(function (x) {
            return (
              '<button type="button" class="ui-chip" data-act="grid-filter" data-filter="' +
              esc(x.id) +
              '" aria-pressed="' +
              (x.id === g.id) +
              '">' +
              T(x.label) +
              '<span class="c-gridfilter__n">' +
              x.opts.length +
              '</span></button>'
            );
          })
          .join('') +
        '</div>' +
        '<div class="c-flavs" data-flavs>' +
        g.opts
          .map(function (o) {
            return flavCard(q, o);
          })
          .join('') +
        '</div></div>'
      );
    }
    return (
      '<div class="c-flavs" role="group" aria-label="' +
      esc(typo(q.title)) +
      '">' +
      q.options
        .map(function (o) {
          return flavCard(q, o);
        })
        .join('') +
      otherHTML(q) +
      '</div>'
    );
  }
  function pcardsHTML(q, bin) {
    return (
      '<div class="' +
      (bin ? 'c-bin' : 'c-pcards') +
      '" role="group" aria-label="' +
      esc(typo(q.title)) +
      '">' +
      q.options
        .map(function (o) {
          var m = optMeta(q.slot, o);
          return (
            '<button type="button" class="c-pcard" data-act="answer" data-slot="' +
            esc(q.slot) +
            '" data-value="' +
            esc(o.value) +
            '"' +
            pressedAttr(q, o.value) +
            '>' +
            '<span class="c-pcard__ico">' +
            nIcon(m.icon) +
            '</span>' +
            '<span class="c-pcard__t"><strong>' +
            T(o.label) +
            '</strong>' +
            (m.need ? '<span>' + T(m.need) + '</span>' : '') +
            '</span>' +
            CHECK +
            '</button>'
          );
        })
        .join('') +
      (bin ? '' : otherHTML(q)) +
      '</div>'
    );
  }
  function pairBase(q) {
    if (q.center && q.center.color)
      return {
        label: q.center.label,
        color: q.center.color,
        ink: q.center.ink || contrastInk(q.center.color),
        icon: iconOf(q.center.icon || q.center.value, q.center.iconFallback),
        noteId: q.center.value,
      };
    var d = draft();
    var id = q.base || (tasteOf(d).notes || [])[0];
    var n = noteById(id);
    if (n) {
      var nf = noteFlavour(n);
      nf.noteId = n.id;
      return nf;
    }
    var lbl =
      q.baseLabel ||
      (id ? cap(String(id).replace(/-/g, ' ')) : t('pair.yours'));
    return {
      label: lbl,
      color: '#D8475C',
      ink: '#FFFFFF',
      icon: id || 'drop',
      noteId: id,
    };
  }
  function pairingHTML(q) {
    var b = pairBase(q);
    return (
      '<div class="ui-stage c-orbit" data-orbit style="--c:' +
      esc(b.color) +
      '"></div>' +
      (allowCustom(q)
        ? '<div class="c-orbit-other">' + otherHTML(q) + '</div>'
        : '')
    );
  }
  function pairFallbackHTML(q) {
    return (
      '<div class="c-pairs" role="group" aria-label="' +
      esc(typo(q.title)) +
      '">' +
      q.options
        .map(function (o) {
          var m = optMeta('pairing', o);
          return (
            '<button type="button" class="c-pair" data-act="answer" data-slot="pairing" data-value="' +
            esc(o.value) +
            '"' +
            pressedAttr(q, o.value) +
            '>' +
            sw({
              color: m.color,
              ink: m.ink,
              icon: m.icon,
              art: noteById(o.value) ? o.value : null,
            }) +
            '<span class="c-pair__t">' +
            (m.kindLabel ? '<em>' + T(m.kindLabel) + '</em>' : '') +
            '<strong>' +
            T(o.label) +
            '</strong>' +
            (m.why ? '<span>' + T(m.why) + '</span>' : '') +
            '</span>' +
            '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  function otherCopy(slot) {
    var s =
      {
        note: 'note',
        family: 'family',
        pairing: 'pairing',
        product: 'product',
        target: 'target',
      }[slot] || 'note';
    return [
      t(s === 'pairing' ? 'other.pairing.t' : 'other.note.t'),
      t('other.' + s + '.s'),
      t('other.' + s + '.p'),
    ];
  }
  /* `search`: long grids put the same control first, already open, as a search field */
  function otherHTML(q, search) {
    if (!allowCustom(q)) return '';
    var c = otherCopy(q.slot);
    if (search)
      return (
        '<div class="c-other c-other--search" data-other="' +
        esc(q.slot) +
        '" data-other-search></div>'
      );
    return (
      '<div class="c-other" data-other="' +
      esc(q.slot) +
      '"><button type="button" class="c-other__btn" data-act="other-open">' +
      '<strong>' +
      ico('plus') +
      esc(c[0]) +
      '</strong><span>' +
      esc(c[1]) +
      '</span></button></div>'
    );
  }
  function questionHTML(q) {
    var n = q.remaining != null ? q.remaining : 1;
    var eyebrow = q.eyebrow
      ? typo(q.eyebrow)
      : q.isLast || n <= 1
        ? t('q.last')
        : tn('q.left', n);
    var kind = qKind(q),
      body;
    if (kind === 'mode') body = modesHTML(q);
    else if (kind === 'grid') body = flavsHTML(q);
    else if (kind === 'pairing') body = pairingHTML(q);
    else if (q.slot === 'format' || q.slot === 'natural')
      body = pcardsHTML(q, true);
    else body = pcardsHTML(q, false);
    var head =
      '<p class="ui-eyebrow">' +
      esc(eyebrow) +
      '</p>' +
      '<h1 tabindex="-1">' +
      T(q.title) +
      '</h1>' +
      (q.help ? '<p class="ui-lead">' + T(q.help) + '</p>' : '');
    // the accord step is a stage: header + compact analysis side by side, the orbit full width below
    if (kind === 'pairing')
      head =
        '<div class="c-qtop"><div class="c-qhead">' +
        head +
        '</div><div class="c-qside" data-an-slot></div></div>';
    return (
      '<section class="c-question' +
      (kind === 'pairing' ? ' c-question--stage' : '') +
      '" data-question="' +
      esc(q.slot) +
      '" data-kind="' +
      esc(kind) +
      '">' +
      head +
      body +
      '<div class="c-question__foot">' +
      '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="skip-q" data-slot="' +
      esc(q.slot) +
      '"><span>' +
      tx('q.skip') +
      '</span></button>' +
      '<button type="button" class="ui-btn ui-btn--ghost" data-act="see-props">' +
      tx('q.props') +
      '</button>' +
      '</div>' +
      '</section>'
    );
  }
  function rightTeardown(c) {
    (c || clar || { rh: [] }).rh.splice(0).forEach(function (h) {
      safe(function () {
        if (h.destroy) h.destroy();
      });
    });
  }
  function paintRight(animated, opts) {
    if (!clar) return;
    opts = opts || {};
    var d = draft();
    var q = d.phase === 'questions' ? E.nextQuestion(d.q) : null;
    if (!q) d.phase = 'project';
    if (
      !opts.keepFilter &&
      clar.qslot !== undefined &&
      clar.qslot !== (q && q.slot)
    )
      clar.filter = null;
    clar.qslot = q && q.slot;
    var html = q ? questionHTML(q) : projectHTML();
    var host = clar.right;
    var stage = !!q && qKind(q) === 'pairing';
    var swap = function () {
      if (!clar) return;
      rightTeardown();
      clar.other = null;
      // the analysis card lives in the left column, except on the accord stage where it sits beside the header
      var card = clar.root.querySelector('[data-an]'),
        left = clar.root.querySelector('.c-split__left');
      if (card && left && card.parentNode !== left) left.appendChild(card);
      if (card) card.classList.remove('is-compact');
      clar.root.querySelector('.c-split').classList.toggle('is-stage', stage);
      host.innerHTML = html;
      var slotEl = host.querySelector('[data-an-slot]');
      if (card && slotEl) {
        slotEl.appendChild(card);
        card.classList.add('is-compact');
      }
      var first = host.firstElementChild;
      if (animated && first) first.classList.add('c-slide-in');
      clar.proj = null;
      if (!q) projectMount(host);
      else mountQuestion(host, q);
      clar.busy = false;
      paintAnalysis(false, null);
      if (animated) {
        var top = host.getBoundingClientRect().top;
        if (top < 60 || top > window.innerHeight * 0.6)
          window.scrollTo({
            top: Math.max(0, window.scrollY + top - 96),
            behavior: reduced() ? 'auto' : 'smooth',
          });
        var h = host.querySelector('h1');
        if (h)
          safe(function () {
            h.focus({ preventScroll: true });
          });
      }
    };
    if (animated && host.firstElementChild && !reduced()) {
      host.firstElementChild.classList.add('c-slide-out');
      later(swap, 170);
    } else swap();
  }
  function mountQuestion(host, q) {
    var kind = qKind(q);
    if (kind === 'grid') {
      var search = host.querySelector('[data-other-search]');
      if (search) otherOpen(search, true);
      var cards = host.querySelectorAll('.c-flav');
      if (cards.length) {
        var tt = Mo.tilt(cards, { max: 6 });
        if (tt) clar.rh.push(tt);
      }
      var tiles = host.querySelectorAll('.m-flavour');
      if (tiles.length && has('sheen') && !reduced()) {
        var sh = safe(function () {
          return RM.sheen(tiles, { strength: 1 });
        }, null);
        if (sh) clar.rh.push(sh);
      }
    } else if (kind === 'mode') {
      var modes = host.querySelectorAll('.c-mode.m-surface');
      if (modes.length && has('sheen') && !reduced()) {
        var ms = safe(function () {
          return RM.sheen(modes, { strength: 0.8 });
        }, null);
        if (ms) clar.rh.push(ms);
      }
    } else if (kind === 'pairing') {
      var el = host.querySelector('[data-orbit]');
      var b = pairBase(q);
      var sats = q.options.map(function (o) {
        var m = optMeta('pairing', o);
        return {
          value: o.value,
          label: o.label,
          color: m.color,
          ink: m.ink,
          icon: m.icon,
          art: artIdOf('pairing', o.value, m.family),
          kindLabel: m.kindLabel || '',
          why: m.why || '',
        };
      });
      var orb = Mo.orbit(el, {
        center: {
          label: b.label,
          color: b.color,
          ink: b.ink,
          icon: b.icon,
          art: b.noteId,
          id: b.noteId,
          value: b.noteId,
        },
        satellites: sats,
        label: typo(q.title),
        value: preselected(q) || undefined,
        onPick: function (v) {
          pickPairing(v);
        },
      });
      if (orb) clar.rh.push(orb);
      else {
        el.classList.remove('ui-stage');
        el.classList.add('c-orbit--flat');
        el.innerHTML = pairFallbackHTML(q);
      }
    }
  }
  function pickPairing(value) {
    if (!clar || clar.busy) return;
    clar.busy = true;
    var c = clar;
    setTimeout(
      function () {
        if (clar !== c || state.view !== 'clarify') return;
        var d = draft();
        var host = c.right.querySelector('[data-orbit]');
        commitAnswer(
          E.answer(d.q, 'pairing', value),
          host ? host.getBoundingClientRect() : null,
          0,
          { slot: 'pairing', value: value },
        );
      },
      reduced() ? 0 : 650,
    );
  }
  function commitAnswer(newQ, rect, delay, ans) {
    var d = draft();
    if (!newQ) {
      if (clar) clar.busy = false;
      return;
    }
    d.stack.push(d.q);
    (d.answers = d.answers || []).push(ans || null);
    d.preselect = null;
    d.q = newQ;
    d.rec = null;
    if (!E.nextQuestion(d.q)) d.phase = 'project';
    saveSession();
    paintAnalysis(true, rect);
    later(function () {
      paintRight(true);
    }, delay || 0);
  }
  function answerQuestion(el, value) {
    if (!clar || clar.busy) return;
    var d = draft(),
      slot = el.getAttribute('data-slot');
    clar.busy = true;
    var rect = null;
    if (value !== null) {
      var grp = el.parentNode;
      if (grp)
        grp.querySelectorAll('[aria-pressed="true"]').forEach(function (b) {
          if (b !== el) {
            b.setAttribute('aria-pressed', 'false');
            b.classList.remove('is-on');
          }
        });
      el.classList.add('is-on');
      el.setAttribute('aria-pressed', 'true');
      rect = el.getBoundingClientRect();
    }
    if (slot === 'pairing' && value !== null) {
      clar.busy = false;
      pickPairing(value);
      return;
    }
    commitAnswer(
      safe(function () {
        return E.answer(d.q, slot, value);
      }, null),
      rect,
      value === null || reduced() ? 0 : 360,
      { slot: slot, value: value },
    );
  }
  function skipToProject() {
    if (!clar || clar.busy) return;
    var d = draft(),
      guard = 0,
      q;
    d.stack.push(d.q);
    (d.answers = d.answers || []).push(null);
    while ((q = E.nextQuestion(d.q)) && guard++ < 12)
      d.q = E.answer(d.q, q.slot, null);
    d.phase = 'project';
    d.rec = null;
    saveSession();
    paintAnalysis(true, null);
    paintRight(true);
  }

  /* ── « Autre… »: free text with live suggestions from the first letter ── */
  function localSuggest(slot, query) {
    var qn = plain(query).trim();
    if (!qn) return [];
    var pool;
    if (slot === 'note' || slot === 'pairing' || slot === 'family') {
      pool = noteList().map(function (n) {
        return {
          value: n.id,
          label: n.label,
          color: n.color,
          ink: n.ink,
          icon: n.icon || n.id,
          family: n.family,
          aliases: n.aliases || [],
        };
      });
      if (!pool.length || slot === 'family')
        pool = pool.concat(
          ((E.VOCAB || {}).family || Object.keys(FAMILY_FALLBACK)).map(
            function (f) {
              var m = familyMeta(f) || {};
              return {
                value: f,
                label: label('family', f),
                color: m.color,
                ink: m.ink,
                icon: f,
                aliases: [],
              };
            },
          ),
        );
    } else {
      pool = ((E.VOCAB || {})[slot] || []).map(function (v) {
        var m = optMeta(slot, { value: v });
        return { value: v, label: label(slot, v), icon: m.icon, aliases: [] };
      });
    }
    var out = [];
    pool.forEach(function (it) {
      var l = plain(it.label),
        rank = -1,
        at;
      if (l.indexOf(qn) === 0) {
        rank = 0;
        at = 0;
      } else {
        var w = l.search(
          new RegExp(
            "(^|[\\s\\-’'])" + qn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          ),
        );
        if (w >= 0) {
          rank = 1;
          at = l.charAt(w) === qn.charAt(0) ? w : w + 1;
        } else if ((at = l.indexOf(qn)) >= 0) rank = 2;
        else if (
          (it.aliases || []).some(function (a) {
            return plain(a).indexOf(qn) === 0;
          })
        )
          rank = 3;
      }
      if (rank >= 0)
        out.push({
          value: it.value,
          label: it.label,
          color: it.color,
          ink: it.ink,
          icon: it.icon,
          family: it.family,
          match: at >= 0 ? [at, at + qn.length] : null,
          _r: rank,
        });
    });
    out.sort(function (a, b) {
      return a._r - b._r || a.label.localeCompare(b.label, lang());
    });
    return out.slice(0, 6);
  }
  function suggestFor(slot, query) {
    var d = draft();
    if (typeof E.suggest === 'function') {
      var r = safe(function () {
        return E.suggest(slot, query, d.q);
      }, null);
      if (Array.isArray(r)) return r.slice(0, 6);
    }
    return localSuggest(slot, query);
  }
  function boldMatch(text, match, query) {
    text = String(text || '');
    var s = -1,
      e = -1;
    if (match && match.length === 2 && match[1] > match[0]) {
      s = match[0];
      e = match[1];
    } else {
      var i = plain(text).indexOf(plain(query).trim());
      if (i >= 0 && query.trim()) {
        s = i;
        e = i + query.trim().length;
      }
    }
    if (s < 0) return esc(text);
    return (
      esc(text.slice(0, s)) +
      '<b>' +
      esc(text.slice(s, e)) +
      '</b>' +
      esc(text.slice(e))
    );
  }
  function otherOpen(box, noFocus) {
    if (!clar || !box) return;
    if (clar.other && clar.other.box !== box) otherClose();
    var slot = box.getAttribute('data-other');
    var c = otherCopy(slot);
    box.classList.add('is-typing');
    box.innerHTML =
      '<div class="c-other__field">' +
      ico('search') +
      '<input class="ui-input" type="text" data-in="other" data-other-input data-slot="' +
      esc(slot) +
      '" role="combobox" aria-expanded="false" aria-controls="c-sug" aria-autocomplete="list" autocomplete="off" spellcheck="false" ' +
      'placeholder="' +
      esc(c[2]) +
      '" aria-label="' +
      esc(c[2]) +
      '">' +
      '<div class="c-other__act"><button type="button" class="c-other__x" data-act="other-close">' +
      tx('common.cancel') +
      '</button><button type="button" class="c-other__ok" data-act="other-ok" disabled>' +
      tx('common.confirm') +
      '</button></div>' +
      '<ul class="c-sug" id="c-sug" role="listbox" aria-label="' +
      tx('other.sug') +
      '" hidden></ul>' +
      '</div>';
    if (!noFocus) box.classList.add('c-enter');
    clar.other = {
      box: box,
      slot: slot,
      input: box.querySelector('input'),
      list: box.querySelector('.c-sug'),
      ok: box.querySelector('[data-act="other-ok"]'),
      results: [],
      active: -1,
    };
    if (box.hasAttribute('data-other-search')) {
      clar.other.input.placeholder = t('other.searchPh');
      clar.other.input.setAttribute('aria-label', t('other.searchAria'));
      box.querySelector('.c-other__x').hidden = true;
    }
    if (!noFocus)
      safe(function () {
        clar.other.input.focus({ preventScroll: true });
      });
  }
  function otherClose() {
    if (!clar || !clar.other) return;
    var o = clar.other,
      slot = o.slot,
      c = otherCopy(slot);
    if (o.box.hasAttribute('data-other-search')) {
      o.input.value = '';
      paintSug();
      return;
    }
    clar.other = null;
    o.box.classList.remove('is-typing', 'c-enter');
    o.box.innerHTML =
      '<button type="button" class="c-other__btn" data-act="other-open"><strong>' +
      ico('plus') +
      esc(c[0]) +
      '</strong><span>' +
      esc(c[1]) +
      '</span></button>';
    var btn = o.box.querySelector('button');
    if (btn)
      safe(function () {
        btn.focus({ preventScroll: true });
      });
  }
  function paintSug() {
    if (!clar || !clar.other) return;
    var o = clar.other,
      q = o.input.value;
    var has = !!q.trim();
    o.results = has ? suggestFor(o.slot, q) : [];
    o.aiTried = false; // nouvelle saisie : Qwen sera de nouveau consulté
    o.active = o.results.length ? 0 : has ? o.results.length : -1;
    var rows = o.results.map(function (r, i) {
      var m = optMeta(o.slot, r),
        fam = r.family ? label('family', r.family) : r.familyLabel || '';
      var col = r.color || m.color;
      var swatch = col
        ? sw({
            color: col,
            ink: r.ink || m.ink || contrastInk(col),
            icon: r.icon || m.icon,
            art:
              o.slot === 'note' || o.slot === 'pairing' || o.slot === 'family'
                ? artIdOf(o.slot, r.value, r.family)
                : null,
          })
        : '<span class="c-sw" style="--c:var(--paper-2);--k:var(--ink)">' +
          nIcon(r.icon || m.icon || 'drop') +
          '</span>';
      return (
        '<li class="c-sug__opt" role="option" id="c-sug-' +
        i +
        '" aria-selected="false" data-act="sug-pick" data-i="' +
        i +
        '">' +
        swatch +
        '<span>' +
        boldMatch(
          r.label,
          r.match && r.match[1] > r.match[0]
            ? r.match
            : r.alias
              ? null
              : r.match,
          r.alias ? '' : q,
        ) +
        (r.alias ? ' <small>· «' + NN + esc(r.alias) + NN + '»</small>' : '') +
        '</span><small>' +
        T(fam) +
        '</small></li>'
      );
    });
    if (has)
      rows.push(
        '<li class="c-sug__opt c-sug__free" role="option" id="c-sug-free" aria-selected="false" data-act="sug-free">' +
          '<span class="c-sw" aria-hidden="true">' +
          ico('pencil', 'c-ico--16') +
          '</span><span>' +
          tx('other.asIs', { q: q.trim() }) +
          '</span></li>',
      );
    o.list.innerHTML = rows.join('');
    o.list.hidden = !has;
    o.input.setAttribute('aria-expanded', String(has));
    o.ok.disabled = !has;
    markSug();
  }
  function markSug() {
    var o = clar && clar.other;
    if (!o) return;
    var lis = o.list.querySelectorAll('.c-sug__opt');
    lis.forEach(function (li, i) {
      var on = i === o.active;
      li.classList.toggle('is-active', on);
      li.setAttribute('aria-selected', String(on));
      if (on)
        safe(function () {
          li.scrollIntoView({ block: 'nearest' });
        });
    });
    var act = lis[o.active];
    if (act) o.input.setAttribute('aria-activedescendant', act.id);
    else o.input.removeAttribute('aria-activedescendant');
  }
  function sugCommit(index) {
    if (!clar || !clar.other || clar.busy) return;
    var o = clar.other,
      text = o.input.value.trim();
    if (!text) return;
    var d = draft(),
      r = index != null && index < o.results.length ? o.results[index] : null;
    clar.busy = true;
    var rect = o.box.getBoundingClientRect();
    var neu = null,
      ans = { slot: o.slot, value: r ? r.value : text };
    if (r) {
      if (o.slot === 'pairing') {
        clar.busy = false;
        pickPairing(r.value);
        return;
      }
      neu = safe(function () {
        return E.answer(d.q, o.slot, r.value);
      }, null);
    } else if (AI && !o.aiTried) {
      // ADR 0005 : Qwen cherche l'option qui veut dire la même chose ; sinon les règles prennent la main
      o.aiTried = true;
      AI.suggest(o.slot, text, lang()).then(function (res) {
        clar.busy = false;
        if (!clar || clar.other !== o) return;
        if (res && res.used && res.confident && res.value) {
          var hit = suggestFor(o.slot, '').filter(function (x) {
            return x.value === res.value;
          })[0];
          o.results = [hit || { value: res.value, label: res.value }].concat(
            o.results || [],
          );
          sugCommit(0);
        } else sugCommit(null);
      });
      return;
    } else if (typeof E.answerCustom === 'function') {
      neu = safe(function () {
        return E.answerCustom(d.q, o.slot, text);
      }, null);
    }
    if (!neu) {
      // engine without custom answers: keep the words for the expert, move on
      d.customs = d.customs || {};
      d.customs[o.slot] = text;
      var best = suggestFor(o.slot, text)[0];
      neu =
        best && plain(best.label) === plain(text)
          ? E.answer(d.q, o.slot, best.value)
          : E.answer(d.q, o.slot, null);
    }
    commitAnswer(neu, rect, reduced() ? 0 : 260, ans);
  }

  /* ── « Votre projet »: entreprise, contact (pré-rempli), stade, volume in the client's own units ── */
  var U_MIN = 1000,
    U_MAX = 5000000,
    U_SPAN = Math.log(U_MAX / U_MIN);
  function pairs(map, fallback) {
    var k = map ? Object.keys(map) : [];
    return k.length
      ? k.map(function (x) {
          return [x, map[x]];
        })
      : fallback;
  }
  /* read at render time: NotaEngine.LABELS is a live getter in the active language */
  function stages() {
    return pairs(
      (E.LABELS || {}).stageChoice,
      ['test', 'lancement', 'production'].map(function (k) {
        return [k, t('stage.' + k)];
      }),
    );
  }
  function horizons() {
    return pairs(
      (E.LABELS || {}).horizon,
      ['moins-3-mois', '3-6-mois', 'plus-6-mois'].map(function (k) {
        return [k, t('hz.' + k)];
      }),
    );
  }
  var QUICK = [5000, 50000, 500000, 2000000];
  function posOf(u) {
    return Math.max(0, Math.min(1, Math.log(u / U_MIN) / U_SPAN));
  }
  function unitsAt(p) {
    var v = U_MIN * Math.exp(U_SPAN * p);
    var mag = Math.pow(10, Math.floor(Math.log10(v)) - 1);
    return Math.max(U_MIN, Math.min(U_MAX, Math.round(v / mag) * mag));
  }
  function clampUnits(u) {
    return Math.max(U_MIN, Math.min(U_MAX, Math.round(u || 0)));
  }
  function unitFormatsFor(d) {
    var f = slotOf(d, 'format');
    var list = safe(function () {
      return E.unitFormats(f);
    }, null);
    if (!list || !list.length)
      list =
        safe(function () {
          return E.unitFormats('pret-a-boire');
        }, []) || [];
    return list;
  }
  /* "Sachet 30 g" → { one: 'sachet', many: 'sachets', size: '30 g' } */
  function unitWords(fmt) {
    var sPlural = /^(fr|en|es)$/.test(lang());
    if (fmt && fmt.noun)
      return {
        one: fmt.noun,
        many: fmt.nounPlural || (sPlural ? fmt.noun + 's' : fmt.noun),
        size: typo(fmt.size || ''),
      };
    var m = /^(\S+)\s+(.*)$/.exec((fmt && fmt.label) || '');
    if (!m && !(fmt && fmt.label))
      return { one: t('unit.one'), many: t('unit.many'), size: '' };
    var one = m ? m[1] : fmt.label;
    if (lang() !== 'de') one = one.toLowerCase();
    return {
      one: one,
      many: !sPlural || /s$/.test(one) ? one : one + 's',
      size: m ? typo(m[2]) : '',
    };
  }
  function unitsWord(w, n) {
    var u = n != null && n <= 1 ? w.one : w.many;
    return w.size ? t('unit.of', { unit: u, size: w.size }) : u;
  }
  function unitsPhrase(n, fmt) {
    var w = unitWords(fmt),
      u = n > 1 ? w.many : w.one;
    return w.size
      ? t('unit.phrase', { n: num(n), unit: u, size: w.size })
      : num(n) + NB + u;
  }
  function ensureProject(d) {
    var formats = unitFormatsFor(d);
    var hints = (d.analysis && d.analysis.hints) || {};
    var p = d.project;
    if (!p) {
      var c = contact();
      p = d.project = {
        companyName: company().name || '',
        company: company().id ? company() : null,
        contact: {
          name: c.name || '',
          role: c.role || '',
          email: c.email || '',
          phone: c.phone || '',
        },
        stage: null,
        stageDeduced: false,
        unitsPerYear: null,
        fromText: false,
        unitFormatId: null,
        horizon: null,
        volumeKnown: false,
        done: false,
      };
    }
    // signals carried by the anchor order's project (NotaEngine.defaultProject) …
    if (
      d.anchor &&
      !p.fromOrderDone &&
      typeof E.defaultProject === 'function'
    ) {
      var dp = safe(function () {
        return E.defaultProject(d.q);
      }, null);
      p.fromOrderDone = true;
      if (dp) {
        if (dp.stage && !p.stageTouched) {
          p.stage = dp.stage;
          p.stageDeduced = true;
        }
        if (dp.unitsPerYear && !dp.volumeUnknown && !p.touchedUnits) {
          p.unitsPerYear = clampUnits(dp.unitsPerYear);
          p.volumeKnown = true;
          p.fromText = true;
          p.fromOrder = dp.fromOrder || true;
        }
        if (dp.unitId) p.unitFormatId = dp.unitId;
      }
    }
    // … and by the sentence
    var stage = slotOf(d, 'stage');
    if (!p.stage && stage && !p.stageTouched) {
      p.stage = stage;
      p.stageDeduced = true;
    }
    if (hints.unitsPerYear && !p.touchedUnits) {
      p.unitsPerYear = clampUnits(hints.unitsPerYear);
      p.fromText = true;
      p.volumeKnown = true;
    }
    if (
      !formats.some(function (f) {
        return f.id === p.unitFormatId;
      })
    ) {
      var guess = hints.unitId
        ? formats.find(function (f) {
            return f.id === hints.unitId;
          })
        : null;
      if (!guess && hints.unitLabel)
        guess = formats.find(function (f) {
          return (
            f.label
              .toLowerCase()
              .indexOf(
                String(hints.unitLabel).toLowerCase().replace(/s$/, ''),
              ) === 0
          );
        });
      p.unitFormatId = (guess || formats[0] || {}).id || null;
    }
    return p;
  }
  function projectFormat(d) {
    var formats = unitFormatsFor(d),
      p = d.project;
    return (
      formats.find(function (f) {
        return p && f.id === p.unitFormatId;
      }) ||
      formats[0] || { id: 'unite', label: t('unit.label'), grams: 0 }
    );
  }
  /* Top catalogue match for the current answers: its dosage makes the conversion exact and traceable. */
  function leadRef(d) {
    if (!d.rec)
      d.rec = safe(function () {
        return E.recommend(d.q);
      }, null);
    var picks = d.rec && d.rec.picks;
    return picks && picks.length && !d.rec.none ? picks[0].ref : null;
  }
  function estimate(d, ref) {
    var p = d.project;
    if (!p || !p.volumeKnown || !p.unitsPerYear) return null;
    var fmt = projectFormat(d);
    return safe(function () {
      return E.estimateVolume({
        unitsPerYear: p.unitsPerYear,
        unitGrams: fmt.grams,
        format: slotOf(d, 'format'),
        ref: ref || leadRef(d) || undefined,
      });
    }, null);
  }
  function registryLine(co) {
    if (!co)
      return (
        '<p class="c-registry c-registry--none" data-registry>' +
        ico('building', 'c-ico--18') +
        '<span>' +
        tx('reg.none') +
        '</span></p>'
      );
    var bits = [
      co.activity,
      co.headcountLabel ||
        (co.headcount != null ? t('reg.staff', { n: co.headcount }) : ''),
      co.city,
    ]
      .filter(Boolean)
      .map(typo)
      .join(' · ');
    return (
      '<p class="c-registry" data-registry>' +
      ico('building', 'c-ico--18') +
      '<span>' +
      tx('reg.found', { bits: bits }) +
      '</span></p>'
    );
  }
  function projDone(p) {
    var c = p.contact || {};
    return {
      company: !!(p.companyName && c.name && (c.email || c.phone)),
      stage: !!p.stage,
      volume: !!(p.volumeKnown && p.unitsPerYear),
    };
  }
  function cfHTML(id, lbl, icon, value, type) {
    return (
      '<div class="c-cf"><label for="c-pc-' +
      id +
      '">' +
      lbl +
      '</label>' +
      icon +
      '<input class="ui-input" id="c-pc-' +
      id +
      '" type="' +
      (type || 'text') +
      '" data-in="pc" data-field="' +
      id +
      '" value="' +
      esc(value || '') +
      '" autocomplete="off" spellcheck="false"></div>'
    );
  }
  function projectHTML() {
    var d = draft(),
      p = ensureProject(d),
      c = p.contact || {},
      formats = unitFormatsFor(d),
      fmt = projectFormat(d);
    var w = unitWords(fmt),
      done = projDone(p),
      known = done.volume;
    var ticks = [
      [1000, num(1000)],
      [10000, num(10000)],
      [100000, num(100000)],
      [1000000, unitsShort(1000000)],
      [5000000, unitsShort(5000000)],
    ];
    var pos = posOf(known ? p.unitsPerYear : 10000);
    return (
      '<section class="c-project" data-project>' +
      '<p class="ui-eyebrow">' +
      tx('proj.eyebrow') +
      '</p>' +
      '<h1 tabindex="-1">' +
      tx('proj.h1') +
      '</h1>' +
      '<p class="ui-lead">' +
      tx('proj.lead') +
      '</p>' +
      '<div class="ui-card c-project__card">' +
      // 1 — entreprise & contact (pre-filled from the logged-in account, editable)
      '<div class="c-psec' +
      (done.company ? ' is-done' : '') +
      '" data-psec="company">' +
      '<div class="c-psec__h"><h3><span class="c-psec__n">1</span>' +
      tx('miss.company') +
      '</h3><span class="c-psec__tag">' +
      tx('proj.prefilled') +
      '</span></div>' +
      '<div class="c-combo" data-combo>' +
      ico('building', 'c-combo__ico') +
      '<input class="ui-input" type="text" data-in="company" data-company value="' +
      esc(p.companyName) +
      '" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="c-co-list" aria-autocomplete="list" aria-label="' +
      tx('proj.coAria') +
      '">' +
      '<ul class="c-combo__list" id="c-co-list" role="listbox" data-colist hidden></ul>' +
      '</div>' +
      registryLine(p.company) +
      '<div class="c-contactf">' +
      cfHTML('name', tx('cf.name'), uiIcon('user', 'person'), c.name) +
      cfHTML('role', tx('cf.role'), ico('team'), c.role) +
      cfHTML(
        'email',
        tx('cf.email'),
        uiIcon('mail', 'mail'),
        c.email,
        'email',
      ) +
      cfHTML(
        'phone',
        tx('cf.phone'),
        uiIcon('phone', 'phone'),
        c.phone,
        'tel',
      ) +
      '</div>' +
      '</div>' +
      // 2 — stade
      '<div class="c-psec' +
      (done.stage ? ' is-done' : '') +
      '" data-psec="stage">' +
      '<div class="c-psec__h"><h3><span class="c-psec__n">2</span>' +
      tx('proj.where') +
      '</h3>' +
      '<span class="c-psec__tag" data-stage-tag' +
      (p.stageDeduced ? '' : ' hidden') +
      '>' +
      tx(p.fromOrder ? 'proj.fromOrder' : 'proj.fromReq') +
      '</span></div>' +
      '<div class="c-chips" role="group" aria-label="' +
      tx('proj.stageAria') +
      '">' +
      stages()
        .map(function (s) {
          return (
            '<button type="button" class="ui-chip" data-act="stage" data-value="' +
            s[0] +
            '" aria-pressed="' +
            (p.stage === s[0]) +
            '">' +
            T(s[1]) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '</div>' +
      // 3 — volume
      '<div class="c-psec' +
      (known ? ' is-done' : '') +
      '" data-psec="volume">' +
      '<div class="c-psec__h"><h3><span class="c-psec__n">3</span>' +
      tx('proj.units') +
      '</h3></div>' +
      '<div class="c-volume__read">' +
      '<input class="c-volume__num ui-num" type="text" inputmode="numeric" data-in="units" data-units value="' +
      (known ? esc(num(p.unitsPerYear)) : '') +
      '" placeholder="' +
      tx('proj.unitsPh') +
      '" aria-label="' +
      tx('proj.unitsAria') +
      '">' +
      '<span class="c-volume__unit" data-unit-words>' +
      esc(unitsWord(w)) +
      '</span>' +
      '<span class="c-volume__src" data-units-src' +
      (p.fromText ? '' : ' hidden') +
      '>' +
      (p.fromOrder
        ? tx('tip.order') +
          (p.fromOrder !== true ? ' ' + esc(no(p.fromOrder)) : '')
        : tx('tip.request')) +
      '</span>' +
      '</div>' +
      '<div class="c-range' +
      (known ? '' : ' is-unset') +
      '" data-rangebox>' +
      '<input type="range" min="0" max="1000" step="1" value="' +
      Math.round(pos * 1000) +
      '" data-in="range" data-range aria-label="' +
      tx('proj.range') +
      '" style="--p:' +
      (known ? (pos * 100).toFixed(1) : 0) +
      '%">' +
      '<div class="c-range__ticks" aria-hidden="true">' +
      ticks
        .map(function (t) {
          return (
            '<span style="left:' +
            (posOf(t[0]) * 100).toFixed(2) +
            '%">' +
            t[1] +
            '</span>'
          );
        })
        .join('') +
      '</div>' +
      '</div>' +
      '<div class="c-chips c-chips--sm" role="group" aria-label="' +
      tx('proj.quick') +
      '">' +
      QUICK.map(function (qv) {
        return (
          '<button type="button" class="ui-chip" data-act="quick-units" data-value="' +
          qv +
          '" aria-pressed="' +
          (known && p.unitsPerYear === qv) +
          '">' +
          unitsShort(qv) +
          '</button>'
        );
      }).join('') +
      '</div>' +
      '<span class="c-sublabel">' +
      tx('proj.unitFmt') +
      '</span>' +
      '<div class="c-chips c-chips--sm" role="group" aria-label="' +
      tx('proj.unitFmt') +
      '">' +
      formats
        .map(function (f) {
          return (
            '<button type="button" class="ui-chip" data-act="unit-format" data-value="' +
            esc(f.id) +
            '" aria-pressed="' +
            (f.id === fmt.id) +
            '">' +
            T(f.label) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '<div class="c-readout' +
      (known ? '' : ' is-unset') +
      '" aria-live="polite" data-readout>' +
      '<div class="c-readout__cell"><span class="c-readout__v"><span data-ro-kg>—</span></span><span class="c-readout__k">' +
      tx('proj.kgYear') +
      '</span></div>' +
      '<div class="c-readout__cell"><span class="c-readout__v"><span data-ro-first>—</span></span><span class="c-readout__k">' +
      tx('proj.first') +
      '</span></div>' +
      '<div class="c-readout__foot" data-ro-basis></div>' +
      '</div>' +
      '</div>' +
      // 4 — horizon (optional)
      '<div class="c-psec">' +
      '<div class="c-psec__h"><h3>' +
      tx('proj.horizon') +
      '</h3><span class="c-psec__opt">' +
      tx('common.optional') +
      '</span></div>' +
      '<div class="c-chips c-chips--sm" role="group" aria-label="' +
      tx('proj.horizon') +
      '">' +
      horizons()
        .map(function (h) {
          return (
            '<button type="button" class="ui-chip" data-act="horizon" data-value="' +
            h[0] +
            '" aria-pressed="' +
            (p.horizon === h[0]) +
            '">' +
            T(h[1]) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="c-project__foot">' +
      '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="project-unknown"><span>' +
      tx('proj.unknown') +
      '</span></button>' +
      '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg" data-act="project-done">' +
      tx('proj.done') +
      ico('arrowRight') +
      '</button>' +
      '</div>' +
      '</section>'
    );
  }
  function projectMount(host) {
    if (!clar) return;
    clar.proj = { host: host, kg: null, first: null, active: -1, results: [] };
    paintVolume(false);
  }
  /* every project change: the sections' check state and the gauge (the project counts in the precision) */
  function projectChanged() {
    if (!clar || !clar.proj) return;
    var p = draft().project,
      done = projDone(p),
      host = clar.proj.host;
    ['company', 'stage', 'volume'].forEach(function (k) {
      var s = host.querySelector('[data-psec="' + k + '"]');
      if (s) s.classList.toggle('is-done', !!done[k]);
    });
    paintAnalysis(true, null);
  }
  function paintVolume(animated) {
    if (!clar || !clar.proj) return;
    var d = draft(),
      p = d.project,
      host = clar.proj.host,
      fmt = projectFormat(d);
    var w = unitWords(fmt);
    var range = host.querySelector('[data-range]');
    if (!range || !p) return;
    var known = !!(p.volumeKnown && p.unitsPerYear);
    var pos = posOf(known ? p.unitsPerYear : 10000);
    range.style.setProperty('--p', known ? (pos * 100).toFixed(1) + '%' : '0%');
    range.setAttribute(
      'aria-valuetext',
      known ? unitsPhrase(p.unitsPerYear, fmt) : t('proj.unset'),
    );
    host.querySelector('[data-rangebox]').classList.toggle('is-unset', !known);
    host.querySelector('[data-readout]').classList.toggle('is-unset', !known);
    host.querySelector('[data-unit-words]').textContent = unitsWord(w);
    host.querySelector('[data-units-src]').hidden = !p.fromText;
    host.querySelectorAll('[data-act="quick-units"]').forEach(function (b) {
      b.setAttribute(
        'aria-pressed',
        String(known && +b.getAttribute('data-value') === p.unitsPerYear),
      );
    });
    host.querySelectorAll('[data-act="unit-format"]').forEach(function (b) {
      b.setAttribute(
        'aria-pressed',
        String(b.getAttribute('data-value') === fmt.id),
      );
    });

    var est = estimate(d);
    var kgEl = host.querySelector('[data-ro-kg]'),
      firstEl = host.querySelector('[data-ro-first]'),
      basis = host.querySelector('[data-ro-basis]');
    if (!est) {
      kgEl.textContent = '—';
      firstEl.textContent = '—';
      basis.textContent = known ? '' : t('proj.basisHint');
      clar.proj.kg = null;
      clar.proj.first = null;
      return;
    }
    var k = est.kgPerYear,
      f = est.suggestedOrderKg;
    var kd = kgDecimals(k),
      fd = kgDecimals(f);
    if (animated && clar.proj.kg != null && lang() === 'fr') {
      Mo.countUp(kgEl, k, {
        from: clar.proj.kg,
        duration: 520,
        decimals: kd,
        prefix: '≈' + NB,
        suffix: NB + 'kg',
      });
      Mo.countUp(firstEl, f, {
        from: clar.proj.first,
        duration: 520,
        decimals: fd,
        suffix: NB + 'kg',
      });
    } else {
      kgEl.textContent = '≈' + NB + kg(k);
      firstEl.textContent = kg(f);
    }
    clar.proj.kg = k;
    clar.proj.first = f;
    var dose = est.dosagePct != null ? pct(est.dosagePct) : '';
    basis.textContent = t('proj.calc', {
      what: dose
        ? t('proj.dose', { units: unitsPhrase(p.unitsPerYear, fmt), pct: dose })
        : unitsPhrase(p.unitsPerYear, fmt),
      basis: typo(est.basis || t('proj.basis')),
    });
  }
  function setUnits(u, opts) {
    var d = draft(),
      p = d.project;
    if (!clar || !clar.proj || !p) return;
    var wasKnown = !!(p.volumeKnown && p.unitsPerYear);
    p.unitsPerYear = clampUnits(u);
    p.fromText = false;
    p.touchedUnits = true;
    p.volumeKnown = true;
    var host = clar.proj.host;
    if (!opts || !opts.keepInput)
      host.querySelector('[data-units]').value = num(p.unitsPerYear);
    if (!opts || !opts.keepRange)
      host.querySelector('[data-range]').value = Math.round(
        posOf(p.unitsPerYear) * 1000,
      );
    paintVolume(wasKnown);
    projectChanged();
  }
  /* company autocomplete on the simulated registry */
  function companySearch(input) {
    if (!clar || !clar.proj) return;
    var d = draft(),
      p = d.project,
      q = input.value.trim();
    p.companyName = q;
    var all = E.COMPANIES || [];
    var exact = all.find(function (c) {
      return c.name.toLowerCase() === q.toLowerCase();
    });
    p.company = exact || null;
    var res = q
      ? (
          safe(function () {
            return E.searchCompanies(q);
          }, []) || []
        ).slice(0, 5)
      : [];
    clar.proj.results = res;
    clar.proj.active = -1;
    paintCombo(res.length > 0 && !(res.length === 1 && exact));
    swapRegistry(p.company);
    projectChanged();
  }
  function paintCombo(open) {
    if (!clar || !clar.proj) return;
    var host = clar.proj.host,
      list = host.querySelector('[data-colist]'),
      input = host.querySelector('[data-company]');
    if (!list || !input) return;
    var res = clar.proj.results;
    list.innerHTML = res
      .map(function (c, i) {
        return (
          '<li class="c-combo__opt' +
          (i === clar.proj.active ? ' is-active' : '') +
          '" role="option" id="c-co-' +
          i +
          '" aria-selected="' +
          (i === clar.proj.active) +
          '" data-act="company-pick" data-i="' +
          i +
          '">' +
          '<strong>' +
          esc(c.name) +
          '</strong><span>' +
          esc([c.activity, c.city].filter(Boolean).join(' · ')) +
          '</span></li>'
        );
      })
      .join('');
    list.hidden = !open;
    input.setAttribute('aria-expanded', String(!!open));
    if (clar.proj.active >= 0)
      input.setAttribute('aria-activedescendant', 'c-co-' + clar.proj.active);
    else input.removeAttribute('aria-activedescendant');
  }
  function pickCompany(c) {
    if (!clar || !clar.proj || !c) return;
    var p = draft().project,
      host = clar.proj.host;
    p.company = c;
    p.companyName = c.name;
    host.querySelector('[data-company]').value = c.name;
    clar.proj.results = [];
    paintCombo(false);
    swapRegistry(c);
    projectChanged();
  }
  function swapRegistry(co) {
    var old = clar.proj.host.querySelector('[data-registry]');
    if (!old) return;
    var neu = nodeFrom(registryLine(co));
    if (old.textContent === neu.textContent) return;
    neu.classList.add('c-enter');
    old.replaceWith(neu);
  }
  /* The project as the engine and the store read it + display helpers. */
  function projectPayload(d) {
    var p = d.project || {};
    var fmt = projectFormat(d),
      est = estimate(d);
    var known = !!(p.volumeKnown && p.unitsPerYear);
    return {
      stage: p.stage || null,
      stageDeduced: !!p.stageDeduced,
      unitsPerYear: known ? p.unitsPerYear : null,
      unitsDeduced: !!p.fromText,
      volumeUnknown: !known,
      volumeKnown: known,
      unitId: fmt.id,
      unitGrams: fmt.grams,
      unitLabel: unitWords(fmt).many,
      unitSize: unitWords(fmt).size,
      horizon: p.horizon || null,
      company: p.company || (p.companyName ? { name: p.companyName } : null),
      companyId: p.company ? p.company.id : null,
      companyName: p.companyName || '',
      contact: p.contact || contact(),
      kgPerYear: est ? est.kgPerYear : null,
      suggestedOrderKg: est ? est.suggestedOrderKg : null,
      packKg: est ? est.packKg : null,
    };
  }
  function projectDone(known) {
    var d = draft(),
      p = d.project;
    if (!p) return;
    if (!known) p.volumeKnown = false;
    p.done = true;
    d.rec = null;
    go('analyse');
  }

  /* ───────────────────────── Analyse — the lab scene (3D catalogue galaxy inside the kit) ───────────────────────── */
  function labTitles() {
    return [t('lab.1'), t('lab.2'), t('lab.3'), t('lab.4')];
  }
  function pickRefs(rec) {
    return (rec.picks || []).map(function (p, i) {
      return {
        id: p.ref.id,
        name: p.ref.name,
        color: p.ref.color,
        tag: p.tag,
        best: i === 0,
        noteId: artOfRef(p.ref),
      };
    });
  }
  function recommendFor(d) {
    return (
      safe(function () {
        return E.recommend(d.q);
      }, null) || {
        picks: [],
        none: true,
        analyzed: (E.CATALOG || []).length,
        compatible: 0,
        relaxed: [],
      }
    );
  }
  function analyseHTML() {
    return (
      '<div class="c-labwrap">' +
      '<section class="ui-stage c-lab" data-lab aria-label="' +
      tx('lab.aria') +
      '"></section>' +
      '<p class="c-labnote">' +
      ico('shield', 'c-ico--18') +
      '<span>' +
      tx('lab.note') +
      '</span></p>' +
      '</div>'
    );
  }
  function analyseMount(root) {
    var d = draft();
    d.rec = recommendFor(d);
    var rec = d.rec,
      gone = false;
    var next = function () {
      if (gone || state.view !== 'analyse') return;
      gone = true;
      if (rec.none || !rec.picks.length) go('expert', { expertReason: 'none' });
      else go('proposals');
    };
    var lab = Mo.lab(root.querySelector('[data-lab]'), {
      total: rec.analyzed || (E.CATALOG || []).length,
      compatible: rec.compatible,
      refs: pickRefs(rec),
      catalog: (E.CATALOG || []).map(function (r) {
        return { id: r.id, color: r.color };
      }),
      text: d.text,
      keywords: ((d.analysis && d.analysis.spans) || [])
        .map(function (s) {
          return s.word;
        })
        .filter(Boolean),
      captions: labTitles(),
      duration: 6000,
      locale: loc(),
      label: t('lab.aria'),
      phases: [t('lab.p1'), t('lab.p2'), t('lab.p3'), t('lab.p4')],
      checks: [t('lab.c1'), t('lab.c2'), t('lab.c3')],
      labels: {
        skip: t('lab.skip'),
        read: [t('lab.read1'), t('lab.read')],
        compatible: [t('lab.compat1'), t('lab.compat')],
        kept: [t('lab.kept1'), t('lab.kept')],
      },
    });
    own({
      destroy: function () {
        gone = true;
        safe(function () {
          if (lab.skip) lab.skip();
        });
        safe(function () {
          if (lab.destroy) lab.destroy();
        });
      },
    });
    Promise.resolve(lab.done).then(function () {
      setTimeout(next, reduced() ? 0 : 250);
    }, next);
    // absolute safety net: the journey never stalls on an animation
    later(next, 12000);
  }

  /* ───────────────────────── Step 3 — Propositions ───────────────────────── */
  /* product criteria only: the vocabulary note and the project stage live elsewhere */
  function criteria(sum) {
    return ((sum && sum.understood) || []).filter(function (u) {
      return (
        u.slot !== 'term' &&
        u.slot !== 'stage' &&
        u.slot !== 'volume' &&
        u.slot !== 'history' &&
        u.kind !== 'synonym' &&
        !PROJECT_SLOTS[u.slot]
      );
    });
  }
  function criteriaChips(d) {
    var sum = summaryOf(d);
    return criteria(sum)
      .map(function (u) {
        var col = colourOfValue(u.slot, u.value);
        return (
          '<span class="ui-chip' +
          chipClass(chipKind(null, u)) +
          '">' +
          (col ? dot(col.color) : '') +
          T(u.label) +
          '</span>'
        );
      })
      .join('');
  }
  function familyLabel(ref) {
    return ref.familyLabel || label('family', ref.family) || ref.family;
  }
  function listText(a) {
    return (a || [])
      .map(function (x) {
        return typo(x);
      })
      .join(', ');
  }
  function fmtLabel(f) {
    var l = label('format', f);
    return l && l !== f ? l : STR['fmt.' + f] ? t('fmt.' + f) : f;
  }
  function formatsText(ref) {
    if (ref.formatLabels) return listText(ref.formatLabels);
    return (ref.formats || []).map(fmtLabel).join(', ');
  }
  function dosageText(ref, d) {
    var dp = ref.dosagePct || {};
    var keys = Object.keys(dp);
    if (!keys.length) return '';
    var f = d && slotOf(d, 'format');
    if (f && dp[f] != null) return t('dose.of', { pct: pct(dp[f]) });
    return keys
      .map(function (k) {
        return pct(dp[k]) + ' (' + fmtLabel(k).toLowerCase() + ')';
      })
      .join(' · ');
  }
  function forProjectHTML(d, ref) {
    var est = estimate(d, ref);
    if (!est) return '';
    var w = unitWords(projectFormat(d));
    var perUnit =
      est.eurPerUnit != null
        ? '<span><b>' +
          esc(
            est.eurPerUnit < 0.01
              ? '< ' + cur2.format(0.01)
              : '≈ ' + cur2.format(est.eurPerUnit),
          ) +
          '</b><small>' +
          tx('fp.per', { unit: w.one }) +
          '</small></span>'
        : '';
    return (
      '<div class="c-forproject"><span class="ui-eyebrow">' +
      tx('fp.eyebrow') +
      '</span><div class="c-forproject__row">' +
      perUnit +
      '<span><b>≈' +
      NB +
      esc(kg(est.kgPerYear)) +
      '</b><small>' +
      tx('fp.year') +
      '</small></span>' +
      '<span><b>' +
      esc(perKg(ref.pricePerKg)) +
      '</b><small>' +
      tx('fp.price') +
      '</small></span>' +
      '<span><b>' +
      esc(tn('days', ref.leadDays)) +
      '</b><small>' +
      tx('fp.lead') +
      '</small></span>' +
      '</div></div>'
    );
  }
  /* Terms that actually appear on this card first. */
  function glossaryFor(ref, d) {
    var all = E.GLOSSARY || [],
      f = (d && slotOf(d, 'format')) || (ref.formats || [])[0];
    var wantIds = [
      ref.natural ? 'arome-naturel' : 'arome',
      f === 'pret-a-boire' ? 'pret-a-boire' : 'poudre',
      'conditionnement',
      'dosage',
      'mention',
    ];
    var want = [
      ref.natural ? 'Arôme naturel' : 'Arôme',
      f === 'pret-a-boire' ? 'Prêt à boire' : 'Poudre à mélanger',
      'Conditionnement',
      'Dosage',
      'Mention d’étiquette',
    ];
    var pl = function (x) {
      return String(x).replace(/[’']/g, "'").toLowerCase();
    };
    var out = want
      .map(function (w, i) {
        return all.find(function (g) {
          return (
            (g.id &&
              (g.id === wantIds[i] || pl(g.id).indexOf(wantIds[i]) === 0)) ||
            pl(g.term) === pl(w)
          );
        });
      })
      .filter(Boolean);
    return out.length >= 3 ? out : all.slice(0, 5);
  }
  function glossaryHTML(i, ref, d) {
    var g = glossaryFor(ref, d);
    if (!g.length) return '';
    return (
      '<div class="c-glossary"><span class="ui-eyebrow">' +
      tx('gl.eyebrow') +
      '</span>' +
      g
        .map(function (gt, j) {
          var id = 'c-gl-' + i + '-' + j;
          return (
            '<div><button type="button" class="c-gloss__btn" data-act="gloss" aria-expanded="false" aria-controls="' +
            id +
            '">' +
            ico('info', 'c-ico--18') +
            '<span>' +
            T(gt.term) +
            '</span></button>' +
            '<div class="c-gloss__def" id="' +
            id +
            '"><p>' +
            T(gt.definition) +
            '</p></div></div>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  /* comparison vs the anchor order: sensory bars before → after (§D3) */
  var ATTR_KEYS = [
    'sucre',
    'fruite',
    'intensite',
    'acidite',
    'fraicheur',
    'gourmand',
  ];
  function attrLabel(k) {
    var s = ((E.LABELS || {}).sensory || {})[k];
    return typeof s === 'string'
      ? s
      : STR['attr.' + k]
        ? t('attr.' + k)
        : cap(k);
  }
  function vsHTML(p, anchorRef) {
    if (!anchorRef) return '';
    var r = p.ref,
      f = flavourOfRef(r);
    if (r.id === anchorRef.id) {
      return (
        '<div class="c-vs" data-vs><div class="c-vs__h"><span class="ui-eyebrow">' +
        tx('vs.yours') +
        '</span></div>' +
        '<p class="c-vs__same">' +
        tx('vs.same') +
        '</p></div>'
      );
    }
    var a0 = anchorRef.sensory || {},
      a1 = r.sensory || {},
      rows = [];
    if (p.delta && p.delta.length)
      rows = p.delta.map(function (x) {
        return { attr: x.attr, from: x.from, to: x.to };
      });
    var seen = {};
    rows.forEach(function (x) {
      seen[x.attr] = 1;
    });
    ATTR_KEYS.forEach(function (k) {
      if (seen[k] || a0[k] == null || a1[k] == null || a0[k] === a1[k]) return;
      rows.push({ attr: k, from: a0[k], to: a1[k], extra: true });
    });
    rows = rows.filter(function (x) {
      return x.from != null && x.to != null;
    });
    rows.sort(function (x, y) {
      return (
        (x.extra ? 1 : 0) - (y.extra ? 1 : 0) ||
        Math.abs(y.to - y.from) - Math.abs(x.to - x.from)
      );
    });
    rows = rows.slice(0, 3);
    if (!rows.length) return '';
    /* before → after: muted hatched « before », note colour « after » (QA polish) */
    return (
      '<div class="c-vs' +
      (f.ink === '#0B1215' ? ' is-light' : '') +
      '" data-vs><div class="c-vs__h"><span class="ui-eyebrow">' +
      tx('vs.compare', { name: anchorRef.name }) +
      '</span><span>' +
      tx('vs.of5') +
      '</span></div><div class="c-vs__rows">' +
      rows
        .map(function (x) {
          return (
            '<div class="c-vs__row' +
            (x.to > x.from ? ' is-up' : '') +
            '"><span>' +
            esc(attrLabel(x.attr)) +
            '</span>' +
            '<span class="m-delta c-vs__delta" role="img" style="--note:' +
            esc(f.color) +
            ';--from:' +
            (x.from / 5) * 100 +
            '%;--to:' +
            (x.to / 5) * 100 +
            '%" aria-label="' +
            tx('vs.aria', { attr: attrLabel(x.attr), from: x.from, to: x.to }) +
            '"><i class="m-delta__from"></i><i class="m-delta__to"></i></span>' +
            '<b>' +
            x.from +
            ' → ' +
            x.to +
            '</b></div>'
          );
        })
        .join('') +
      '</div></div>'
    );
  }
  function propCardHTML(d, p, i, anchorRef) {
    var r = p.ref,
      best = i === 0,
      f = flavourOfRef(r);
    var rows = [
      [t('fiche.notes'), listText(r.notes)],
      [t('fiche.formats'), formatsText(r)],
      [t('fiche.usages'), listText(r.usageLabels || r.usages)],
      [
        t('fiche.packs'),
        (r.packsKg || [])
          .map(function (k) {
            return kg(k);
          })
          .join(', '),
      ],
      [t('fiche.dosage'), dosageText(r, d)],
      [t('fiche.mention'), typo(r.labelMention || '')],
      [t('fiche.price'), t('money.perKgNet', { price: eur(r.pricePerKg) })],
      [t('fiche.lead'), tn('days.business', r.leadDays)],
    ].filter(function (x) {
      return x[1];
    });
    var isAnchor = anchorRef && r.id === anchorRef.id;
    var cta = isAnchor
      ? '<button type="button" class="ui-btn ui-btn--block ' +
        (best ? 'ui-btn--primary' : 'ui-btn--ghost') +
        '" data-act="reorder-same">' +
        ico('refresh') +
        tx('prop.same') +
        '</button>'
      : '<button type="button" class="ui-btn ui-btn--block ' +
        (best ? 'ui-btn--primary' : 'ui-btn--ghost') +
        '" data-act="ask-sample" data-i="' +
        i +
        '">' +
        ico('flask') +
        tx('prop.sample') +
        '</button>';
    return (
      '<article class="ui-card c-prop' +
      (best ? ' ui-card--selected' : '') +
      '" data-prop="' +
      esc(r.id) +
      '">' +
      '<div class="c-prop__head">' +
      (best
        ? '<span class="ui-pill ui-pill--lime">' +
          ico('spark', 'c-ico--16') +
          T(p.tag || t('prop.best')) +
          '</span>'
        : '<span class="ui-pill ui-pill--soft">' +
          T(p.tag || t('prop.option', { n: i + 1 })) +
          '</span>') +
      '<div class="c-prop__name">' +
      sw(f, 'c-sw--sm') +
      '<h3>' +
      T(r.name) +
      '</h3></div>' +
      '<span class="c-prop__ref">' +
      esc(r.id) +
      ' · ' +
      T(familyLabel(r)) +
      '</span>' +
      '</div>' +
      '<p class="c-prop__desc">' +
      T(r.description) +
      '</p>' +
      vsHTML(p, anchorRef) +
      '<div class="c-prop__why"><span class="ui-eyebrow">' +
      tx('prop.why') +
      '</span>' +
      '<ul class="ui-checks">' +
      (p.reasons || [])
        .map(function (x) {
          return '<li>' + T(x) + '</li>';
        })
        .join('') +
      '</ul></div>' +
      forProjectHTML(d, r) +
      '<div class="c-disc">' +
      '<button type="button" class="c-disc__btn" data-act="fiche" aria-expanded="false" aria-controls="c-fiche-' +
      i +
      '">' +
      ico('chevron', 'c-ico--16') +
      '<span>' +
      tx('prop.sheet') +
      '</span></button>' +
      '<div class="c-disc__panel" id="c-fiche-' +
      i +
      '"><div class="c-disc__inner"><div class="c-fiche">' +
      '<dl class="c-kv">' +
      rows
        .map(function (x) {
          return '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>';
        })
        .join('') +
      '</dl>' +
      glossaryHTML(i, r, d) +
      '</div></div></div>' +
      '</div>' +
      '<div class="c-sources">' +
      '<div>' +
      ico('doc', 'c-ico--16') +
      '<span>' +
      tx('prop.source', {
        src: p.source || r.source || t('prop.sourceDef', { id: r.id }),
      }) +
      '</span></div>' +
      '<div class="is-ok">' +
      ico('shield', 'c-ico--16') +
      '<span>' +
      tx('prop.trust') +
      '</span></div>' +
      '</div>' +
      cta +
      '</article>'
    );
  }
  function anchorBarHTML(d, rec) {
    var o = anchorOrder(d);
    if (!o) return '';
    var ref = itemRef(o) || {},
      mods = (d.anchor && d.anchor.modifiers) || [];
    var bestIsAnchor =
      rec.picks && rec.picks[0] && rec.picks[0].ref.id === o.refId;
    return (
      '<section class="ui-card c-anchorbar" data-reveal data-anchorbar>' +
      sw(flavourOfRef(ref)) +
      '<div class="c-anchorbar__t"><strong>' +
      tx('prop.anchor', {
        no: no(itemNo(o)),
        date: dayLong(createdAt(o)),
        name: itemName(o),
      }) +
      '</strong>' +
      '<span>' +
      esc(
        [kg(o.qtyKg), ref.id, ago(createdAt(o))].filter(Boolean).join(' · '),
      ) +
      '</span>' +
      (mods.length
        ? '<div class="c-anchor__mods">' +
          mods
            .map(function (m) {
              return (
                '<span class="ui-chip c-chip--mod">' +
                esc(modLabel(m)) +
                '</span>'
              );
            })
            .join('') +
          '</div>'
        : '') +
      '</div>' +
      (bestIsAnchor
        ? ''
        : '<button type="button" class="ui-btn ui-btn--ghost ui-btn--sm" data-act="reorder-same">' +
          ico('refresh') +
          tx('prop.same') +
          '</button>') +
      '</section>'
    );
  }
  function proposalsHTML() {
    var d = draft();
    if (!d.rec) d.rec = recommendFor(d);
    var rec = d.rec,
      picks = rec.picks || [];
    var ao = anchorOrder(d),
      anchorRef = (rec.anchor && rec.anchor.ref) || (ao ? itemRef(ao) : null);
    var relaxed = (rec.relaxed || []).map(function (s) {
      return STR['relax.' + s]
        ? t('relax.' + s)
        : String(((E.LABELS || {}).slot || {})[s] || s).toLowerCase();
    });
    var count = tn('prop.count', picks.length || 1);
    return (
      flowbar(3) +
      '<div class="c-prophead">' +
      '<header class="c-head" data-reveal>' +
      '<p class="ui-eyebrow">' +
      esc(count) +
      '</p>' +
      '<h1>' +
      tx('prop.h1') +
      '</h1>' +
      '<p class="ui-lead">' +
      tx('prop.lead') +
      '</p>' +
      '</header>' +
      '<aside class="ui-card c-recapcard" data-reveal aria-label="' +
      tx('prop.criteria') +
      '">' +
      '<div class="c-recapcard__chips">' +
      (criteriaChips(d) ||
        '<span class="ui-muted ui-small">' +
          tx('prop.noCriteria') +
          '</span>') +
      '</div>' +
      '<div><button type="button" class="c-linkbtn c-linkbtn--sm" data-act="edit-need">' +
      ico('pencil', 'c-ico--16') +
      '<span>' +
      tx('prop.edit') +
      '</span></button></div>' +
      '</aside>' +
      '</div>' +
      anchorBarHTML(d, rec) +
      (relaxed.length
        ? '<div class="ui-banner c-relaxed" data-reveal>' +
          ico('info') +
          '<div><strong>' +
          tx('prop.relaxT') +
          '</strong> ' +
          esc(tn('prop.relaxB', relaxed.length, { list: relaxed.join(', ') })) +
          '</div></div>'
        : '') +
      '<div class="c-showcase" data-reveal>' +
      '<div class="ui-stage c-showcase__stage" data-tubes aria-hidden="true"></div>' +
      '<div class="c-showcase__cards"' +
      (picks.length < 2
        ? ' style="grid-template-columns:minmax(0,560px);justify-content:center"'
        : '') +
      '>' +
      picks
        .map(function (p, i) {
          return propCardHTML(d, p, i, anchorRef);
        })
        .join('') +
      '</div>' +
      '</div>' +
      '<div class="ui-card ui-card--dashed c-altcard" data-reveal>' +
      ico('relay') +
      '<div class="c-altcard__txt"><strong>' +
      tx('prop.noneFits') +
      '</strong><span>' +
      tx('prop.noneFitsB') +
      '</span></div>' +
      '<button type="button" class="ui-btn ui-btn--ghost" data-act="to-expert">' +
      tx('prop.talk') +
      '</button>' +
      '</div>'
    );
  }
  function proposalsMount(root) {
    var d = draft();
    var el = root.querySelector('[data-tubes]');
    if (el && d.rec)
      own(Mo.tubes(el, { refs: pickRefs(d.rec), label: t('tubes.aria') }));
    var cards = root.querySelectorAll('.c-prop');
    if (cards.length) own(Mo.tilt(cards, { max: 3 }));
  }
  function reorderSame() {
    var d = draft(),
      o = anchorOrder(d);
    if (!o) return;
    openOrderForm(o.refId, null, true, {
      qtyKg: o.qtyKg,
      packKg: o.packKg,
      fromOrder: o.id,
    });
  }

  /* ───────────────────────── Step 4 — Demande d'échantillon ───────────────────────── */
  function stageLabel(v) {
    var s = stages().find(function (x) {
      return x[0] === v;
    });
    return s ? s[1] : '';
  }
  function horizonLabel(v) {
    var s = horizons().find(function (x) {
      return x[0] === v;
    });
    return s ? typo(s[1]) : '';
  }
  function projectCells(d) {
    var p = d.project || ensureProject(d),
      c = p.contact || {},
      est = estimate(d, pickedRef(d)),
      fmt = projectFormat(d);
    var vol =
      p.volumeKnown && p.unitsPerYear
        ? '<strong>' +
          esc(unitsPhrase(p.unitsPerYear, fmt)) +
          '</strong><small>' +
          (est ? tx('cell.kgYear', { kg: kg(est.kgPerYear) }) : tx('fp.year')) +
          '</small>'
        : '<strong>' +
          tx('cell.volTbd') +
          '</strong><small>' +
          tx('cell.volLater') +
          '</small>';
    return (
      '<div class="c-projrow__cell"><span>' +
      tx('cell.company') +
      '</span><strong>' +
      esc(p.companyName || '—') +
      '</strong><small>' +
      esc(
        p.company && p.company.city
          ? [p.company.city, p.company.headcountLabel]
              .filter(Boolean)
              .map(typo)
              .join(' · ')
          : t('cell.outside'),
      ) +
      '</small></div>' +
      '<div class="c-projrow__cell"><span>' +
      tx('cell.contact') +
      '</span><strong>' +
      esc(c.name || '—') +
      '</strong><small>' +
      esc([c.email, c.phone].filter(Boolean).join(' · ')) +
      '</small></div>' +
      '<div class="c-projrow__cell"><span>' +
      tx('cell.volume') +
      '</span>' +
      vol +
      '</div>'
    );
  }
  function pickedRef(d) {
    var p = d.rec && d.rec.picks && d.rec.picks[d.pick || 0];
    return p ? p.ref : null;
  }
  function taHint() {
    return '<span class="c-ta-hint">' + kbdHTML('hint.send') + '</span>';
  }
  function requestHTML() {
    var d = draft();
    if (!d.rec && d.q) d.rec = recommendFor(d);
    var r = pickedRef(d),
      p = d.project || ensureProject(d),
      c = (p && p.contact) || contact(),
      co = company();
    if (!r) return flowbar(4) + '<p class="ui-lead">' + tx('req.none') + '</p>';
    return (
      flowbar(4) +
      '<div class="c-narrow">' +
      '<header class="c-head" data-reveal>' +
      '<p class="ui-eyebrow">' +
      tx('req.eyebrow') +
      '</p>' +
      '<h1>' +
      tx('req.h1') +
      '</h1>' +
      '<p class="ui-lead">' +
      tx('req.lead') +
      '</p>' +
      '</header>' +
      '<section class="ui-card c-form" data-reveal>' +
      '<div class="c-form__ref">' +
      sw(flavourOfRef(r)) +
      '<div class="c-form__ref-txt"><strong>' +
      T(r.name) +
      '</strong><span>' +
      esc(r.id) +
      ' · ' +
      T(familyLabel(r)) +
      '</span></div>' +
      '<button type="button" class="c-linkbtn" data-act="change-ref"><span>' +
      tx('common.change') +
      '</span></button></div>' +
      '<div class="ui-field"><label class="ui-label" for="c-req-need">' +
      tx('req.need') +
      '</label>' +
      '<textarea class="ui-textarea" id="c-req-need" data-in="req-note" data-enter="submit" rows="2">' +
      esc(d.note != null ? d.note : cap(d.text)) +
      '</textarea>' +
      taHint() +
      '</div>' +
      '<div class="ui-field"><span class="ui-label">' +
      tx('req.criteria') +
      '</span><div class="c-recapcard__chips">' +
      (criteriaChips(d) ||
        '<span class="ui-muted">' + tx('prop.noCriteria') + '</span>') +
      '</div></div>' +
      '<div class="c-projrow">' +
      '<div class="c-projrow__h"><span class="ui-label">' +
      tx('req.project') +
      '</span>' +
      '<button type="button" class="c-linkbtn" data-act="proj-edit" aria-expanded="' +
      !!d.projEditOpen +
      '" aria-controls="c-proj-edit"><span data-proj-edit-label>' +
      tx(d.projEditOpen ? 'req.finish' : 'common.edit') +
      '</span></button></div>' +
      '<div class="c-projrow__grid" data-projcells>' +
      projectCells(d) +
      '</div>' +
      '<div class="c-projrow__edit" id="c-proj-edit" data-projedit' +
      (d.projEditOpen ? '' : ' hidden') +
      '>' +
      '<div class="ui-field"><label class="ui-label ui-small" for="c-pe-co">' +
      tx('cell.company') +
      '</label><input class="ui-input" id="c-pe-co" data-in="pe-company" value="' +
      esc(p.companyName || '') +
      '" autocomplete="off"></div>' +
      '<div class="ui-field"><label class="ui-label ui-small" for="c-pe-name">' +
      tx('cell.contact') +
      '</label><input class="ui-input" id="c-pe-name" data-in="pe-contact" value="' +
      esc((p.contact || {}).name || '') +
      '" autocomplete="off"></div>' +
      '<div class="ui-field"><label class="ui-label ui-small" for="c-pe-units">' +
      tx('proj.range') +
      '</label><input class="ui-input ui-num" id="c-pe-units" inputmode="numeric" data-in="pe-units" value="' +
      (p.volumeKnown && p.unitsPerYear ? esc(num(p.unitsPerYear)) : '') +
      '" placeholder="' +
      tx('common.example', { x: num(50000) }) +
      '" autocomplete="off"></div>' +
      '</div>' +
      '</div>' +
      '<div class="ui-field"><span class="ui-label">' +
      tx('req.qty') +
      '</span><p class="c-form__static">' +
      tx('req.qtyStatic') +
      '</p></div>' +
      '<div class="ui-field"><label class="ui-label" for="c-req-addr">' +
      tx('req.addr') +
      '</label>' +
      '<textarea class="ui-textarea" id="c-req-addr" data-in="req-addr" rows="2" autocomplete="off">' +
      esc(d.address || '') +
      '</textarea></div>' +
      '<p class="c-form__signed">' +
      tx('req.signed', {
        name: c.name || '',
        company: (p && p.companyName) || co.name || '',
        contact: [c.email, c.phone].filter(Boolean).join(' · '),
      }) +
      '</p>' +
      '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg ui-btn--block" data-act="send-sample">' +
      tx('req.send') +
      ico('arrowRight') +
      '</button>' +
      '</section></div>'
    );
  }
  function sendSample() {
    if (state.view !== 'request') return;
    var d = draft(),
      r = pickedRef(d);
    if (!r || d.sending) return;
    d.sending = true;
    var req = safe(function () {
      return Store.createSample({
        text: d.note != null && d.note.trim() ? d.note.trim() : d.text,
        state: d.q,
        project: projectPayload(d),
        refId: r.id,
        address: d.address,
        company: (d.project && d.project.company) || undefined,
        contact: (d.project && d.project.contact) || undefined,
      });
    }, null);
    d.sending = false;
    if (!req) return;
    state.draft = null;
    go('sent', { done: { kind: 'sample', id: req.id }, requestId: req.id });
  }

  /* ───────────────────────── Confirmation screens (sample sent, expert sent, order sent) ───────────────────────── */
  function stepsHTML(keys) {
    return keys
      .map(function (k) {
        return (
          '<li><div>' +
          (typeof k === 'string' ? tx(k) : k[0]) +
          '<span>' +
          (typeof k === 'string' ? tx(k + 's') : k[1]) +
          '</span></div></li>'
        );
      })
      .join('');
  }
  function doneHTML() {
    var dn = state.done || {},
      r,
      html;
    if (dn.kind === 'order') {
      var o = orderById(dn.id) || {};
      var review = o.mode === 'review',
        lane = laneOf(o);
      r = itemRef(o) || {};
      var rep = review ? o.assignee || null : null;
      var who = rep ? repLead(rep, 'order') : t('rep.salesM');
      html =
        '<div class="c-done__fx" data-fx aria-hidden="true"></div>' +
        '<p class="ui-eyebrow c-done__kind" data-lane="' +
        lane.id +
        '">' +
        esc(lane.name) +
        ' · ' +
        esc(lane.sub) +
        '</p>' +
        (review
          ? '<h1 tabindex="-1">' +
            tx('done.toRep', { name: rep ? rep.name : t('rep.yoursM') }) +
            '</h1>' +
            '<p class="ui-lead">' +
            tx('done.reviewLead', { who: who }) +
            '</p>' +
            repHTML(rep, 'order') +
            '<div class="c-done__facts"><span class="ui-pill ui-pill--info">' +
            tx('done.reply') +
            '</span><span class="ui-pill ui-pill--soft">' +
            esc(eurHT(o.amountEur)) +
            ' · ' +
            esc(kg(o.qtyKg)) +
            '</span><span class="ui-pill ui-pill--soft">' +
            tx('done.noRetype') +
            '</span></div>'
          : '<h1 tabindex="-1">' +
            tx('done.confirmed') +
            '</h1>' +
            '<p class="ui-lead c-balance">' +
            tx('done.confirmedLead', { name: r.name || '', qty: kg(o.qtyKg) }) +
            '</p>' +
            '<div class="c-done__facts"><span class="ui-pill">' +
            esc(eurHT(o.amountEur)) +
            '</span>' +
            (o.deliveryDate
              ? '<span class="ui-pill ui-pill--soft">' +
                tx('done.delivery', { date: day(o.deliveryDate) }) +
                '</span>'
              : '') +
            '</div>') +
        '<ol class="c-done__next">' +
        (review
          ? stepsHTML([
              'done.r1',
              [tx('done.r2', { who: rep ? rep.name : who }), tx('done.r2s')],
              'done.r3',
            ])
          : stepsHTML(['done.a1', 'done.a2'])) +
        '</ol>' +
        '<div class="c-done__actions"><button type="button" class="ui-btn ui-btn--primary ui-btn--lg" data-act="open-order" data-id="' +
        esc(dn.id) +
        '">' +
        tx('done.trackOrder') +
        ico('arrowRight') +
        '</button>' +
        '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="nav" data-view="home"><span>' +
        tx('common.backHome') +
        '</span></button></div>';
    } else {
      var req = reqById(dn.id) || {};
      var expert = dn.kind === 'expert';
      r = itemRef(req) || {};
      var erep = expert ? req.assignee || previewRep('expert', null) : null;
      var lx = laneLabels('expert');
      html =
        '<div class="c-done__fx' +
        (expert ? '' : ' c-done__fx--scent') +
        '" data-fx aria-hidden="true"></div>' +
        (expert
          ? '<p class="ui-eyebrow c-done__kind">' +
            esc(lx.name) +
            ' · ' +
            esc(lx.sub) +
            '</p>'
          : '') +
        '<h1 tabindex="-1">' +
        tx(expert ? 'done.expertT' : 'done.sentT') +
        '</h1>' +
        '<p class="ui-lead c-balance">' +
        (expert
          ? tx('done.expertLead')
          : tx('done.sampleLead', {
              name: r.name || '',
              id: String(r.id || '').replace(/-/g, '-\u2060'),
            })) +
        '</p>' +
        (expert ? repHTML(erep, 'expert') : followHTML(req)) +
        '<ol class="c-done__next">' +
        (expert
          ? stepsHTML(['done.e1', 'done.e2'])
          : stepsHTML(['done.s1', 'done.s2', 'done.s3'])) +
        '</ol>' +
        '<div class="c-done__actions"><button type="button" class="ui-btn ui-btn--primary ui-btn--lg" data-act="open-request" data-id="' +
        esc(dn.id) +
        '">' +
        tx('done.trackReq') +
        ico('arrowRight') +
        '</button>' +
        '<button type="button" class="c-linkbtn c-linkbtn--muted" data-act="nav" data-view="home"><span>' +
        tx('common.backHome') +
        '</span></button></div>';
    }
    var bar =
      dn.kind === 'sample'
        ? flowbar(5).replace(
            'data-act="flow-back"',
            'data-act="nav" data-view="home"',
          )
        : '';
    return (
      bar +
      '<section class="ui-card c-done' +
      (dn.kind === 'sample' ? ' c-done--scent' : '') +
      '" data-done>' +
      html +
      '</section>'
    );
  }
  function doneMount(root) {
    var dn = state.done || {};
    var variant = 'sent',
      color;
    var fx = root.querySelector('[data-fx]');
    if (dn.kind === 'sample' && fx) {
      // V4 §4: « from the flask to the nose » — the sample confirmation's one 3D moment (celebrate as fallback)
      var req = reqById(dn.id) || {},
        ref = itemRef(req) || {},
        f = flavourOfRef(ref);
      if (has('scent')) {
        var sc = safe(function () {
          return RM.scent(fx, {
            color: f.color,
            label: t('done.sentT'),
            noteId: artOfRef(ref),
          });
        }, null);
        if (sc) {
          own(sc);
          fx.classList.add('has-scent');
        } else
          Mo.celebrate(fx, {
            variant: 'sent',
            label: t('done.sentT'),
            stamp: t('fx.stamp'),
          });
      } else
        Mo.celebrate(fx, {
          variant: 'sent',
          label: t('done.sentT'),
          stamp: t('fx.stamp'),
        });
    } else {
      if (dn.kind === 'order') {
        var o = orderById(dn.id) || {};
        variant = o.mode === 'review' ? 'review' : 'confirmed';
        if (variant === 'confirmed') color = flavourOfRef(itemRef(o)).color;
      }
      var fxo = {
        variant: variant,
        label:
          variant === 'review'
            ? t('fx.review')
            : variant === 'confirmed'
              ? t('done.confirmed')
              : t(dn.kind === 'expert' ? 'done.expertT' : 'done.sentT'),
        stamp: t('fx.stamp'),
      };
      if (color) fxo.color = color;
      if (fx) Mo.celebrate(fx, fxo);
    }
    var h = root.querySelector('h1');
    if (h)
      safe(function () {
        h.focus({ preventScroll: true });
      });
  }

  /* ───────────────────────── Mes demandes ───────────────────────── */
  function rowHTML(kind, x, withProgress) {
    var ref = itemRef(x);
    var lead = ref
      ? sw(flavourOfRef(ref), 'c-sw--sm')
      : '<span class="c-tile c-tile--dark">' +
        ico(kind === 'expert' ? 'person' : 'flask') +
        '</span>';
    var meta =
      kind === 'order'
        ? t('item.order', { no: no(itemNo(x)) }) +
          ' · ' +
          kg(x.qtyKg) +
          (x.amountEur != null ? ' · ' + eurHT(x.amountEur) : '') +
          ' · ' +
          dayTime(createdAt(x))
        : (kind === 'expert' ? laneLabels('expert').name : t('item.sample')) +
          ' ' +
          no(itemNo(x)) +
          ' · ' +
          dayTime(createdAt(x));
    var lane =
      kind === 'order'
        ? laneOf(x)
        : kind === 'expert'
          ? laneLabels('expert')
          : null;
    return (
      '<button type="button" class="ui-card c-row" data-act="' +
      (kind === 'order' ? 'open-order' : 'open-request') +
      '" data-id="' +
      esc(x.id) +
      '">' +
      lead +
      '<span class="c-row__main"><strong>' +
      T(itemName(x)) +
      '</strong><span class="c-row__meta">' +
      esc(meta) +
      '</span></span>' +
      '<span class="c-row__side">' +
      statusPill(x) +
      (lane && kind === 'order'
        ? '<span class="c-lane" data-lane="' +
          lane.id +
          '">' +
          esc(lane.name) +
          '</span>'
        : '') +
      (withProgress ? progressHTML(x) : '') +
      '</span>' +
      '</button>'
    );
  }
  function progressHTML(x) {
    var steps = tl(x),
      at = tlIndex(x);
    return (
      '<span class="c-progress" role="img" aria-label="' +
      tx('step.of', { n: at + 1, total: steps.length }) +
      '">' +
      steps
        .map(function (s, i) {
          return (
            '<i class="' +
            (i < at ? 'is-on' : i === at ? 'is-now' : '') +
            '"></i>'
          );
        })
        .join('') +
      '</span>'
    );
  }
  function listRowsHTML() {
    var tab = state.listTab;
    var rs = requests(),
      os = orders();
    var rows =
      tab === 'orders'
        ? os.map(function (o) {
            return rowHTML('order', o, false);
          })
        : rs.map(function (r) {
            return rowHTML(isExpert(r) ? 'expert' : 'sample', r, false);
          });
    if (!rows.length) {
      return (
        '<div class="ui-card ui-card--dashed c-empty">' +
        tx(tab === 'orders' ? 'list.emptyOrders' : 'list.emptyReq') +
        '</div>'
      );
    }
    return '<div class="c-stack">' + rows.join('') + '</div>';
  }
  function listHTML() {
    var rs = requests(),
      os = orders(),
      tab = state.listTab;
    return (
      '<div class="c-headrow" data-reveal>' +
      '<header class="c-head"><p class="ui-eyebrow">' +
      tx('list.eyebrow') +
      '</p><h1>' +
      tx('nav.list') +
      '</h1></header>' +
      '<button type="button" class="ui-btn ui-btn--primary" data-act="nav" data-view="need" data-fresh="1">' +
      ico('plus') +
      tx('nav.new') +
      '</button>' +
      '</div>' +
      '<div class="c-tabs" role="tablist" aria-label="' +
      tx('list.tabs') +
      '" data-reveal>' +
      '<button type="button" class="c-tab" role="tab" id="c-tab-samples" aria-controls="c-tabpanel" aria-selected="' +
      (tab === 'samples') +
      '" data-act="tab" data-tab="samples">' +
      tx('list.samples') +
      '<span class="c-count" data-count-samples>' +
      rs.length +
      '</span></button>' +
      '<button type="button" class="c-tab" role="tab" id="c-tab-orders" aria-controls="c-tabpanel" aria-selected="' +
      (tab === 'orders') +
      '" data-act="tab" data-tab="orders">' +
      tx('list.orders') +
      '<span class="c-count" data-count-orders>' +
      os.length +
      '</span></button>' +
      '</div>' +
      '<div id="c-tabpanel" role="tabpanel" aria-labelledby="c-tab-' +
      tab +
      '" data-rows data-reveal>' +
      listRowsHTML() +
      '</div>'
    );
  }
  function listRefresh() {
    var rows = $screen.querySelector('[data-rows]');
    if (!rows) return;
    rows.innerHTML = listRowsHTML();
    var a = $screen.querySelector('[data-count-samples]'),
      b = $screen.querySelector('[data-count-orders]');
    if (a) a.textContent = requests().length;
    if (b) b.textContent = orders().length;
  }

  /* ───────────────────────── Détail (échantillon, expert, commande) ───────────────────────── */
  /* Feedback tags are matched by position across languages (the store may hold them in any language). */
  function fbIndex(tag) {
    var tg = plain(tag);
    if (/ajustement/.test(tg)) return 5;
    for (var i = 1; i <= 6; i++) {
      var row = STR['fb.' + i];
      if (
        row.some(function (v) {
          return plain(v) === tg;
        })
      )
        return i - 1;
    }
    var cur = E.FEEDBACK_TAGS || [];
    for (var j = 0; j < cur.length; j++) if (plain(cur[j]) === tg) return j;
    return -1;
  }
  function fbTagFor(i) {
    var cur = E.FEEDBACK_TAGS || [];
    return cur[i] || t('fb.' + (i + 1));
  }
  var detail = null;
  function tlStepClass(i, at, n) {
    return i < at
      ? ' is-done'
      : i === at
        ? i === n - 1
          ? ' is-current is-done'
          : ' is-current'
        : '';
  }
  function tlStepInner(s, i, at, x) {
    var when = tlAt(s);
    return (
      '<span class="m-timeline__dot" aria-hidden="true"></span>' +
      '<div class="m-timeline__body"><strong class="m-timeline__title">' +
      T(stepLabel(x, s)) +
      '</strong>' +
      (stepDetail(x, s)
        ? '<p class="m-timeline__text">' + T(stepDetail(x, s)) + '</p>'
        : '') +
      (when && i <= at
        ? '<time class="m-timeline__date">' + esc(dayTime(when)) + '</time>'
        : '') +
      '</div>'
    );
  }
  function timelineHTML(x) {
    var steps = tl(x),
      at = tlIndex(x);
    return (
      '<ol class="m-timeline c-tl" data-timeline>' +
      steps
        .map(function (s, i) {
          return (
            '<li class="m-timeline__step' +
            tlStepClass(i, at, steps.length) +
            '" data-tl-status="' +
            esc(s.status || i) +
            '">' +
            tlStepInner(s, i, at, x) +
            '</li>'
          );
        })
        .join('') +
      '</ol>'
    );
  }
  function timelineSync(ol, x) {
    var steps = tl(x),
      at = tlIndex(x),
      lis = ol.querySelectorAll('.m-timeline__step');
    if (lis.length !== steps.length) {
      ol.outerHTML = timelineHTML(x);
      return $screen.querySelector('[data-timeline]');
    }
    steps.forEach(function (s, i) {
      var li = lis[i];
      li.classList.toggle(
        'is-done',
        i < at || (i === at && i === steps.length - 1),
      );
      li.classList.toggle('is-current', i === at);
      li.innerHTML = tlStepInner(s, i, at, x);
    });
    return ol;
  }
  function demoChip(x) {
    return isFinal(x)
      ? ''
      : '<button type="button" class="c-demo" data-act="advance" data-id="' +
          esc(x.id) +
          '" title="' +
          tx('demo.title') +
          '">' +
          ico('forward', 'c-ico--16') +
          '<b>' +
          tx('demo.k') +
          '</b>' +
          tx('demo.v') +
          '</button>';
  }
  function reqUnit(p) {
    var all =
      safe(function () {
        return E.unitFormats();
      }, []) || [];
    return (
      all.find(function (f) {
        return f.id === p.unitId;
      }) || {
        label: t('unit.label'),
        noun: t('unit.one'),
        nounPlural: p.unitLabel || t('unit.many'),
        size: p.unitSize || '',
        grams: p.unitGrams,
      }
    );
  }
  function reqProjectFacts(r) {
    var p = r.project || {};
    var bits = [];
    var coName =
      p.companyName ||
      (p.company && p.company.name) ||
      (r.company && r.company.name);
    if (coName) bits.push([tx('cell.company'), esc(coName)]);
    if (p.stage) bits.push([tx('cell.stage'), esc(stageLabel(p.stage))]);
    if (p.unitsPerYear && !p.volumeUnknown) {
      bits.push([
        tx('cell.volume'),
        esc(unitsPhrase(p.unitsPerYear, reqUnit(p))) +
          (p.kgPerYear
            ? ' · ' + esc(t('perYear.short', { v: '≈' + NB + kg(p.kgPerYear) }))
            : ''),
      ]);
    } else if (p.volumeUnknown)
      bits.push([tx('cell.volume'), tx('common.tbd')]);
    if (p.horizon)
      bits.push([tx('proj.horizon'), esc(horizonLabel(p.horizon))]);
    return bits;
  }
  function reqCriteria(r) {
    var sum = r.state
      ? safe(function () {
          return E.summary(r.state);
        }, null)
      : null;
    return criteria(sum);
  }
  function feedbackCardHTML(r) {
    var i = tlIndex(r),
      last = tl(r).length - 1;
    var received = i >= last;
    if (isExpert(r)) return '';
    if (!received) {
      return (
        '<section class="ui-card c-pad c-card-h"><span class="ui-eyebrow">' +
        tx('fb.eyebrow') +
        '</span>' +
        '<p class="c-waiting">' +
        tx('fb.waiting') +
        '</p></section>'
      );
    }
    var saved = (r.feedback || []).map(fbIndex);
    return (
      '<section class="ui-card c-pad c-feedback" data-feedback>' +
      '<div class="c-card-h"><span class="ui-eyebrow">' +
      tx('fb.eyebrow') +
      '</span><h3>' +
      tx('fb.h') +
      '</h3></div>' +
      '<div class="c-feedback__chips" role="group" aria-label="' +
      tx('fb.eyebrow') +
      '">' +
      [0, 1, 2, 3, 4, 5]
        .map(function (i) {
          return (
            '<button type="button" class="ui-chip" data-act="fb" data-fb="' +
            i +
            '" aria-pressed="' +
            (saved.indexOf(i) >= 0) +
            '">' +
            tx('fb.' + (i + 1)) +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn--ghost ui-btn--block" data-act="fb-save" data-id="' +
      esc(r.id) +
      '">' +
      tx('fb.save') +
      '</button>' +
      '<p class="c-saved" data-saved role="status"' +
      (saved.length ? '' : ' hidden') +
      '>' +
      ico('check', 'c-ico--16') +
      '<span>' +
      tx('fb.saved') +
      '</span></p>' +
      '<hr class="ui-divider">' +
      '<button type="button" class="ui-btn ui-btn--primary ui-btn--block" data-act="order-ref" data-id="' +
      esc(r.id) +
      '">' +
      ico('box') +
      tx('fb.order') +
      '</button>' +
      '</section>'
    );
  }
  function sampleHTML() {
    var r = reqById(state.requestId);
    if (!r)
      return (
        '<div class="ui-card ui-card--dashed c-empty">' +
        tx('det.notFound') +
        '</div>'
      );
    var ref = itemRef(r),
      expert = isExpert(r);
    var crit = reqCriteria(r),
      facts = reqProjectFacts(r);
    return (
      '<div class="c-dethead" data-reveal>' +
      '<button type="button" class="ui-iconbtn" data-act="nav" data-view="list" aria-label="' +
      tx('det.back') +
      '">' +
      ico('arrowLeft') +
      '</button>' +
      '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
      esc(expert ? laneLabels('expert').name : t('item.sample')) +
      (ref ? ' · ' + esc(ref.id) : '') +
      ' · ' +
      esc(no(itemNo(r))) +
      '</p><h1>' +
      T(itemName(r)) +
      '</h1></div>' +
      '<div class="c-dethead__side" data-side>' +
      demoChip(r) +
      statusPill(r) +
      '</div>' +
      '</div>' +
      '<div class="c-detgrid">' +
      '<div class="c-detcol" data-reveal>' +
      '<section class="ui-card c-pad--lg" data-tlcard>' +
      timelineHTML(r) +
      '</section>' +
      (expert ? repHTML(r.assignee, 'expert') : followHTML(r)) +
      '</div>' +
      '<div class="c-detcol" data-reveal>' +
      '<div data-fbslot>' +
      feedbackCardHTML(r) +
      '</div>' +
      '<section class="ui-card c-pad c-card-h"><span class="ui-eyebrow">' +
      tx('an.yours') +
      '</span>' +
      '<p class="c-an__qtext" style="font-size:17px;-webkit-line-clamp:unset;display:block">' +
      T(cap(r.text || '')) +
      '</p>' +
      (crit.length
        ? '<div class="c-recapcard__chips">' +
          crit
            .map(function (u) {
              var col = colourOfValue(u.slot, u.value);
              return (
                '<span class="ui-chip">' +
                (col ? dot(col.color) : '') +
                T(u.label) +
                '</span>'
              );
            })
            .join('') +
          '</div>'
        : '') +
      (facts.length
        ? '<dl class="c-kv" style="margin-top:8px">' +
          facts
            .map(function (f) {
              return '<dt>' + f[0] + '</dt><dd>' + f[1] + '</dd>';
            })
            .join('') +
          '</dl>'
        : '') +
      (r.verbatimLang && r.verbatimLang !== lang()
        ? '<p class="c-verbatim-lang">' +
          esc(t('lang.' + r.verbatimLang)) +
          '</p>'
        : '') +
      '</section>' +
      '</div>' +
      '</div>'
    );
  }
  function sampleMount(root) {
    var r = reqById(state.requestId);
    detail = {
      kind: 'request',
      id: state.requestId,
      status: r ? String(r.status) : '',
      idx: r ? tlIndex(r) : -1,
    };
    var t = root.querySelector('[data-timeline]');
    if (t) own(Mo.timeline(t));
    own({
      destroy: function () {
        detail = null;
      },
    });
  }
  /* Live refresh of a detail screen when the store changes (demo advance, sales decision…). */
  function detailRefresh() {
    if (!detail) return;
    var x = detail.kind === 'order' ? orderById(detail.id) : reqById(detail.id);
    if (!x) return;
    var idx = tlIndex(x),
      status = String(x.status);
    if (idx === detail.idx && status === detail.status) return;
    var changed = status !== detail.status;
    detail.idx = idx;
    detail.status = status;
    var side = $screen.querySelector('[data-side]');
    if (side) {
      side.innerHTML = demoChip(x) + statusPill(x);
      var pill = side.querySelector('.ui-pill');
      if (pill && changed) pill.classList.add('c-flash');
    }
    var ol = $screen.querySelector('[data-timeline]');
    if (ol) {
      ol = timelineSync(ol, x);
      if (ol) own(Mo.timeline(ol));
    }
    if (detail.kind === 'request') {
      var slot = $screen.querySelector('[data-fbslot]');
      if (slot && !slot.querySelector('[data-feedback]') === isFinal(x)) {
        slot.innerHTML = feedbackCardHTML(x);
        if (slot.firstElementChild)
          slot.firstElementChild.classList.add('c-enter');
      }
    } else {
      var facts = $screen.querySelector('[data-orderfacts]');
      if (facts) {
        facts.innerHTML = orderFactsHTML(x);
        if (changed) facts.classList.add('c-flash');
      }
    }
  }

  /* ───────────────────────── Commande ───────────────────────── */
  var ord = null;
  function openOrderForm(refId, requestId, reorder, preset) {
    var ref = refById(refId);
    if (!ref) return;
    var req = requestId ? reqById(requestId) : null;
    var p = (req && req.project) || null;
    var packs = (ref.packsKg || [1]).slice().sort(function (a, b) {
      return a - b;
    });
    var est = null;
    if (p && p.unitsPerYear && p.unitGrams && !p.volumeUnknown) {
      est = safe(function () {
        return E.estimateVolume({
          unitsPerYear: p.unitsPerYear,
          unitGrams: p.unitGrams,
          format:
            req.state && req.state.slots ? req.state.slots.format : undefined,
          ref: ref,
        });
      }, null);
    }
    var qty, pack;
    var past = orders().find(function (o) {
      return o.refId === refId;
    });
    if (preset && preset.qtyKg) {
      qty = preset.qtyKg;
      pack = preset.packKg;
    } else if (est && est.suggestedOrderKg && !(reorder && past)) {
      qty = est.suggestedOrderKg;
      pack = est.packKg;
    } else {
      qty = past ? past.qtyKg : ref.moqKg || packs[0];
      pack = past ? past.packKg : null;
    }
    // QA B1 — the pack always fits the quantity: the engine's bestPack() picks the fiche's pack that covers it best
    var bp = bestPackFor(ref, qty);
    if (
      bp &&
      (packs.indexOf(pack) < 0 ||
        Math.abs(qty / pack - Math.round(qty / pack)) > 1e-9)
    ) {
      pack = bp.packKg;
      qty = bp.qtyKg;
    }
    if (packs.indexOf(pack) < 0)
      pack =
        packs
          .filter(function (k) {
            return k <= qty;
          })
          .pop() || packs[0];
    go('order', {
      orderForm: {
        refId: refId,
        requestId: requestId || null,
        qtyKg: qty,
        typedQty: qty,
        packKg: pack,
        packManual: false,
        address: account().address || '',
        internalRef: '',
        est: est,
        project: p,
        fromOrder:
          (preset && preset.fromOrder) || (reorder && past ? past.id : null),
        back: state.view,
      },
    });
  }
  function bestPackFor(ref, qty) {
    if (!ref || !(qty > 0)) return null;
    if (typeof E.bestPack === 'function') {
      var b = safe(function () {
        return E.bestPack(ref, qty);
      }, null);
      if (b && b.packKg) return b;
    }
    var need = Math.max(qty, ref.moqKg || 0),
      best = null;
    (ref.packsKg || [1]).forEach(function (p) {
      var q = Math.round(Math.ceil(need / p - 1e-9) * p * 1000) / 1000;
      if (
        !best ||
        q < best.qtyKg - 1e-9 ||
        (Math.abs(q - best.qtyKg) < 1e-9 && p > best.packKg)
      )
        best = { packKg: p, packCount: Math.round(q / p), qtyKg: q };
    });
    if (best) {
      best.roundedUp = best.qtyKg > qty + 1e-9;
      best.requestedQtyKg = qty;
    }
    return best;
  }
  /* typed quantity → the quantity actually ordered (whole packs of the fiche, minimum order) */
  function applyQty(f, typed) {
    var ref = refById(f.refId);
    f.typedQty = typed;
    f.qtyError = !(typed > 0);
    if (f.qtyError) return null;
    var bp;
    if (f.packManual) {
      var q =
        Math.round(
          Math.ceil(Math.max(typed, ref.moqKg || 0) / f.packKg - 1e-9) *
            f.packKg *
            1000,
        ) / 1000;
      bp = {
        packKg: f.packKg,
        packCount: Math.round(q / f.packKg),
        qtyKg: q,
        roundedUp: q > typed + 1e-9,
      };
    } else bp = bestPackFor(ref, typed);
    if (!bp) {
      f.qtyKg = typed;
      return null;
    }
    f.packKg = bp.packKg;
    f.qtyKg = bp.qtyKg;
    f.rounded = bp.roundedUp ? bp : null;
    return bp;
  }
  function orderRoute(f) {
    var ref = refById(f.refId);
    return (
      safe(function () {
        return E.route({
          ref: ref,
          qtyKg: f.qtyKg,
          packKg: f.packKg,
          thresholdEur: threshold(),
        });
      }, null) || {
        mode: 'auto',
        amountEur: f.qtyKg * ref.pricePerKg,
        leadDays: ref.leadDays,
        deliveryDate: null,
        reasons: [],
      }
    );
  }
  function packLine(bp) {
    return {
      qty: kg(bp.qtyKg),
      count: num(bp.packCount || Math.round(bp.qtyKg / bp.packKg)),
      pack: kg(bp.packKg),
    };
  }
  function orderHTML() {
    var f = state.orderForm;
    var ref = f && refById(f.refId);
    if (!ref)
      return (
        '<div class="ui-card ui-card--dashed c-empty">' +
        tx('order.notFound') +
        '</div>'
      );
    var req = f.requestId ? reqById(f.requestId) : null;
    var packs = (ref.packsKg || [1]).slice().sort(function (a, b) {
      return a - b;
    });
    var p = f.project,
      helper = '';
    if (p && p.unitsPerYear && f.est) {
      helper =
        '<p class="ui-hint" data-order-helper>' +
        tx('order.helper', {
          units: unitsPhrase(p.unitsPerYear, reqUnit(p)),
          kg: kg(f.est.kgPerYear),
        }) +
        '</p>';
    }
    var from = f.fromOrder ? orderById(f.fromOrder) : null;
    var sub = from
      ? t('order.subFrom', {
          no: no(itemNo(from)),
          date: dayLong(createdAt(from)),
        })
      : req
        ? t(isFinal(req) ? 'order.subReceived' : 'order.subPending')
        : t('order.subCatalog');
    var rep = previewRep('order', ref);
    var auto = laneLabels('auto'),
      rev = laneLabels('review');
    return (
      '<div class="c-narrow">' +
      '<div class="c-dethead" data-reveal>' +
      '<button type="button" class="ui-iconbtn" data-act="order-back" aria-label="' +
      tx('common.back') +
      '">' +
      ico('arrowLeft') +
      '</button>' +
      '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
      tx('order.eyebrow') +
      '</p><h1>' +
      T(ref.name) +
      '</h1></div>' +
      '</div>' +
      '<section class="ui-card c-form" data-reveal>' +
      '<div class="c-form__ref">' +
      sw(flavourOfRef(ref)) +
      '<div class="c-form__ref-txt"><strong>' +
      T(ref.name) +
      '</strong><span>' +
      esc(ref.id) +
      ' · ' +
      esc(sub) +
      '</span></div></div>' +
      '<div class="c-form__grid">' +
      '<div class="ui-field"><label class="ui-label" for="c-o-qty">' +
      tx('order.qty') +
      '</label>' +
      '<div class="c-qty"><input class="ui-input" id="c-o-qty" type="text" inputmode="decimal" data-in="o-qty" data-oqty value="' +
      esc(
        f.qtyError
          ? f.rawQty || ''
          : dec1(f.typedQty != null ? f.typedQty : f.qtyKg),
      ) +
      '" autocomplete="off" aria-describedby="c-o-qty-msg" aria-invalid="' +
      !!f.qtyError +
      '">' +
      '<div class="c-qty__steps"><button type="button" data-act="o-step" data-dir="-1" aria-label="' +
      tx('order.dec') +
      '">' +
      ico('minus', 'c-ico--16') +
      '</button><button type="button" data-act="o-step" data-dir="1" aria-label="' +
      tx('order.inc') +
      '">' +
      ico('plus', 'c-ico--16') +
      '</button></div></div>' +
      '<p class="c-qty__msg" id="c-o-qty-msg" data-qty-msg role="status"></p></div>' +
      '<div class="ui-field"><label class="ui-label" for="c-o-pack">' +
      tx('order.pack') +
      '</label>' +
      '<div class="c-select"><select class="ui-select" id="c-o-pack" data-in="o-pack" data-opack>' +
      packs
        .map(function (k) {
          return (
            '<option value="' +
            k +
            '"' +
            (k === f.packKg ? ' selected' : '') +
            '>' +
            kg(k) +
            '</option>'
          );
        })
        .join('') +
      '</select>' +
      ico('chevron', 'c-ico--16') +
      '</div></div>' +
      '</div>' +
      helper +
      '<div class="c-total" aria-live="polite">' +
      '<div class="c-total__line"><span class="c-total__calc" data-o-calc></span><span class="c-total__amount"><span data-o-amount></span></span></div>' +
      '<div class="c-total__meta"><span>' +
      tx('order.priceFrom', { id: ref.id }) +
      '</span><span>' +
      tx('order.delivery') +
      ' <b data-o-delivery></b></span></div>' +
      '</div>' +
      '<div class="ui-field"><label class="ui-label" for="c-o-addr">' +
      tx('req.addr') +
      '</label>' +
      '<textarea class="ui-textarea" id="c-o-addr" data-in="o-addr" rows="2" autocomplete="off">' +
      esc(f.address) +
      '</textarea></div>' +
      '<div class="ui-field"><label class="ui-label" for="c-o-ref">' +
      tx('order.internal') +
      '<span class="c-label-opt">' +
      tx('common.optional') +
      '</span></label>' +
      '<input class="ui-input" id="c-o-ref" data-in="o-ref" value="' +
      esc(f.internalRef) +
      '" placeholder="' +
      tx('common.example', { x: 'BC-2026-114' }) +
      '" autocomplete="off"></div>' +
      '<div class="c-route" data-route data-mode="auto" role="status">' +
      '<span class="c-route__ico"><span data-for="auto">' +
      ico('bolt') +
      '</span><span data-for="review">' +
      ico('team') +
      '</span></span>' +
      '<div class="c-route__msg">' +
      '<div data-for="auto"><small>' +
      esc(auto.name) +
      '</small><strong>' +
      tx('order.autoT') +
      '</strong><p>' +
      tx('order.autoP') +
      '</p></div>' +
      '<div data-for="review"><small>' +
      esc(rev.name) +
      '</small><strong>' +
      tx('order.reviewT') +
      '</strong>' +
      '<p><span data-route-why></span> ' +
      tx('order.reviewP2') +
      '</p>' +
      '<button type="button" class="c-linkbtn c-linkbtn--sm c-route__fix" data-act="o-suggest" data-route-fix hidden><span></span></button>' +
      repHTML(rep, 'order') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg ui-btn--block" data-act="send-order" data-send-order>' +
      tx('order.send') +
      ico('arrowRight') +
      '</button>' +
      '</section></div>'
    );
  }
  function orderMount(root) {
    ord = { root: root, amount: null, mode: null };
    own({
      destroy: function () {
        ord = null;
      },
    });
    paintOrder(false);
  }
  function paintOrder(animated) {
    if (!ord) return;
    var f = state.orderForm,
      ref = refById(f.refId),
      root = ord.root;
    var msg = root.querySelector('[data-qty-msg]'),
      input = root.querySelector('[data-oqty]'),
      send = root.querySelector('[data-send-order]');
    // QA m5 — 0, letters or a negative quantity: an inline error and no sending
    if (f.qtyError) {
      msg.textContent = t('order.qtyErr');
      msg.className = 'c-qty__msg is-error';
      input.setAttribute('aria-invalid', 'true');
      send.disabled = true;
      return;
    }
    input.setAttribute('aria-invalid', 'false');
    send.disabled = false;
    msg.className = 'c-qty__msg';
    msg.textContent = f.rounded ? t('order.rounded', packLine(f.rounded)) : '';
    var sel = root.querySelector('[data-opack]');
    if (sel && +sel.value !== f.packKg) sel.value = String(f.packKg);
    var rt = orderRoute(f);
    root.querySelector('[data-o-calc]').textContent =
      kg(f.qtyKg) + ' × ' + perKg(ref.pricePerKg);
    var amountEl = root.querySelector('[data-o-amount]');
    if (
      animated &&
      ord.amount != null &&
      ord.amount !== rt.amountEur &&
      lang() === 'fr'
    )
      Mo.countUp(amountEl, rt.amountEur, {
        from: ord.amount,
        duration: 480,
        suffix: NB + '€' + NB + 'HT',
      });
    else amountEl.textContent = eurHT(rt.amountEur);
    ord.amount = rt.amountEur;
    var del = root.querySelector('[data-o-delivery]');
    del.textContent = rt.deliveryDate
      ? day(rt.deliveryDate)
      : t('days.within', { n: rt.leadDays || ref.leadDays });
    var banner = root.querySelector('[data-route]');
    if (banner.getAttribute('data-mode') !== rt.mode)
      banner.setAttribute('data-mode', rt.mode);
    // QA B1 — the reason shown is the rule that actually fired (engine route()), never a fixed « Volume important »
    var why = root.querySelector('[data-route-why]'),
      fix = root.querySelector('[data-route-fix]');
    var reason = rt.primaryReason || (rt.reasons && rt.reasons[0]) || '';
    if (why)
      why.textContent =
        rt.mode === 'review' && reason
          ? t('order.why', { reason: typo(reason) })
          : '';
    var sug =
      rt.mode === 'review' &&
      (rt.primaryRule === 'pack' || rt.primaryRule === 'moq')
        ? rt.suggestion || bestPackFor(ref, f.qtyKg)
        : null;
    if (sug && Math.abs(sug.qtyKg * ref.pricePerKg) >= threshold()) sug = null;
    if (fix) {
      fix.hidden = !sug;
      if (sug) {
        ord.suggest = sug;
        fix.querySelector('span').textContent =
          t('order.suggest', packLine(sug)) + ' ' + t('order.suggestWhy');
      }
    }
    ord.mode = rt.mode;
  }
  function parseQty(s) {
    var raw = String(s).replace(/[\s\u00a0\u202f\u2019']/g, '');
    if (!/^\d+([.,]\d+)?$/.test(raw)) return 0;
    var v = parseFloat(raw.replace(',', '.'));
    return isFinite(v) && v > 0 ? Math.min(v, 100000) : 0;
  }
  function sendOrder() {
    var f = state.orderForm;
    if (state.view !== 'order' || !f || !f.qtyKg || f.qtyError || f.sending)
      return;
    f.sending = true;
    var o = safe(function () {
      return Store.createOrder({
        requestId: f.requestId || undefined,
        refId: f.refId,
        qtyKg: f.qtyKg,
        packKg: f.packKg,
        address: f.address,
        internalRef: f.internalRef,
      });
    }, null);
    f.sending = false;
    if (!o) return;
    state.listTab = 'orders';
    if (state.draft && state.draft.anchor) state.draft = null;
    go('orderDone', {
      done: { kind: 'order', id: o.id },
      orderId: o.id,
      orderForm: null,
    });
  }
  function orderFactsHTML(o) {
    var ref = itemRef(o) || {};
    var review = o.status === 'revue';
    var decided = o.decision || null,
      lane = laneOf(o);
    var note = '';
    (o.steps || []).forEach(function (st) {
      if (st.status === 'validee' && st.at) note = st.detail || '';
    });
    var cells = [
      [t('fact.type'), lane.name],
      [t('req.qty'), kg(o.qtyKg)],
      [t('order.pack'), o.packKg ? kg(o.packKg) : '—'],
      [t('fact.amount'), o.amountEur != null ? eurHT(o.amountEur) : '—'],
      [
        t('fact.price'),
        o.pricePerKg || ref.pricePerKg
          ? t('fact.priceV', { price: eur(o.pricePerKg || ref.pricePerKg) })
          : t('fiche.price'),
      ],
      [
        review
          ? t('fact.delivery')
          : t(
              o.deliveryEstimated === false
                ? 'fact.deliveredOn'
                : 'fact.deliveryEst',
            ),
        review
          ? t('fact.toConfirm', {
              who:
                o.assignee && o.assignee.name
                  ? o.assignee.name
                  : t('rep.yoursM'),
            })
          : o.deliveryDate
            ? day(o.deliveryDate)
            : '—',
      ],
    ];
    var h = '';
    var promise =
      lang() === 'fr' && o.promise
        ? String(o.promise).replace(/\.$/, '')
        : t('done.reply');
    if (review)
      h +=
        '<div class="ui-banner ui-banner--info c-statebanner">' +
        ico('team') +
        '<div>' +
        th('banner.review', { promise: promise }) +
        '</div></div>';
    else if (decided) {
      // QA m12 — the banner agrees with the rep's gender, like the status pill
      var fem = o.assignee && o.assignee.gender === 'f';
      var head = fem
        ? '<strong>' + esc(t('st.order.validee.f')) + '.</strong> {note}'
        : null;
      var nt = lang() === 'fr' && note ? note : t('banner.validatedNote');
      h +=
        '<div class="ui-banner c-statebanner">' +
        ico('check') +
        '<div>' +
        (head
          ? head.replace('{note}', esc(typo(nt)))
          : th('banner.validated', { note: typo(nt) })) +
        '</div></div>';
    } else if (o.mode !== 'review')
      h +=
        '<div class="ui-banner c-statebanner">' +
        ico('bolt') +
        '<div>' +
        t('banner.direct') +
        '</div></div>';
    h +=
      '<div class="c-facts">' +
      cells
        .map(function (c, i) {
          return (
            '<div class="c-fact' +
            (i === 5 ? ' c-fact--wide' : '') +
            '"><span>' +
            esc(c[0]) +
            '</span><strong>' +
            esc(c[1]) +
            '</strong></div>'
          );
        })
        .join('') +
      (o.address
        ? '<div class="c-fact c-fact--wide"><span>' +
          tx('req.addr') +
          '</span><strong style="font-weight:400">' +
          esc(o.address) +
          '</strong></div>'
        : '') +
      (o.internalRef
        ? '<div class="c-fact c-fact--wide"><span>' +
          tx('order.internal') +
          '</span><strong style="font-weight:400">' +
          esc(o.internalRef) +
          '</strong></div>'
        : '') +
      '</div>';
    return h;
  }
  function orderDetailHTML() {
    var o = orderById(state.orderId);
    if (!o)
      return (
        '<div class="ui-card ui-card--dashed c-empty">' +
        tx('det.orderNotFound') +
        '</div>'
      );
    var ref = itemRef(o),
      lane = laneOf(o);
    return (
      '<div class="c-dethead" data-reveal>' +
      '<button type="button" class="ui-iconbtn" data-act="nav" data-view="list" aria-label="' +
      tx('det.back') +
      '">' +
      ico('arrowLeft') +
      '</button>' +
      '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
      esc(lane.name) +
      (ref ? ' · ' + esc(ref.id) : '') +
      ' · ' +
      esc(no(itemNo(o))) +
      '</p><h1>' +
      T(itemName(o)) +
      '</h1></div>' +
      '<div class="c-dethead__side" data-side>' +
      demoChip(o) +
      statusPill(o) +
      '</div>' +
      '</div>' +
      '<div class="c-detgrid">' +
      '<div class="c-detcol" data-reveal><section class="ui-card c-pad--lg" data-tlcard>' +
      timelineHTML(o) +
      '</section></div>' +
      '<div class="c-detcol" data-reveal>' +
      (o.mode === 'review'
        ? repHTML(o.assignee || previewRep('order', ref), 'order')
        : '') +
      '<section class="ui-card c-pad c-card-h"><span class="ui-eyebrow">' +
      tx('det.yourOrder') +
      '</span><div data-orderfacts style="border-radius:16px">' +
      orderFactsHTML(o) +
      '</div></section>' +
      '<button type="button" class="ui-btn ui-btn--ghost" data-act="reorder" data-ref="' +
      esc(o.refId) +
      '" data-order="' +
      esc(o.id) +
      '">' +
      ico('refresh') +
      tx('again.title') +
      '</button>' +
      '</div>' +
      '</div>'
    );
  }
  function orderDetailMount(root) {
    var o = orderById(state.orderId);
    detail = {
      kind: 'order',
      id: state.orderId,
      status: o ? String(o.status) : '',
      idx: o ? tlIndex(o) : -1,
    };
    var t = root.querySelector('[data-timeline]');
    if (t) own(Mo.timeline(t));
    own({
      destroy: function () {
        detail = null;
      },
    });
  }

  /* ───────────────────────── Demande d'expert (relay) ───────────────────────── */
  function expertHTML() {
    var d = draft();
    if (!d.q) {
      d.analysis = analyzeText(d.text || '');
      d.q = E.createState(d.analysis);
    }
    var sum = summaryOf(d),
      p = d.project,
      none = state.expertReason === 'none';
    var fmt = p ? projectFormat(d) : null,
      est = p ? estimate(d) : null;
    var proj = [];
    if (p) {
      proj.push([
        tx('cell.company'),
        esc(p.companyName || '—') +
          (p.company && p.company.activity
            ? ' · ' +
              esc(
                [p.company.activity, p.company.city].filter(Boolean).join(', '),
              )
            : ''),
      ]);
      proj.push([
        tx('cell.contact'),
        esc((p.contact || {}).name || '') +
          ((p.contact || {}).email ? ' · ' + esc(p.contact.email) : '') +
          ((p.contact || {}).phone ? ' · ' + esc(p.contact.phone) : ''),
      ]);
      if (p.stage) proj.push([tx('cell.stage'), esc(stageLabel(p.stage))]);
      proj.push([
        tx('cell.volume'),
        p.volumeKnown && p.unitsPerYear
          ? esc(unitsPhrase(p.unitsPerYear, fmt)) +
            (est
              ? ' · ' +
                esc(t('perYear.short', { v: '≈' + NB + kg(est.kgPerYear) }))
              : '')
          : tx('common.tbd'),
      ]);
      if (p.horizon)
        proj.push([tx('proj.horizon'), esc(horizonLabel(p.horizon))]);
    } else {
      proj.push([tx('cell.company'), esc(company().name || '')]);
      proj.push([
        tx('cell.contact'),
        esc(contact().name || '') + ' · ' + esc(contact().email || ''),
      ]);
    }
    var lx = laneLabels('expert');
    var customs = d.customs
      ? Object.keys(d.customs).map(function (k) {
          return d.customs[k];
        })
      : [];
    var rep = previewRep('expert', null);
    return (
      '<div class="c-narrow">' +
      '<div class="c-dethead" data-reveal>' +
      '<button type="button" class="ui-iconbtn" data-act="expert-back" aria-label="' +
      tx('common.back') +
      '">' +
      ico('arrowLeft') +
      '</button>' +
      '<div class="c-dethead__txt"><p class="ui-eyebrow">' +
      esc(lx.name) +
      ' · ' +
      esc(lx.sub) +
      '</p><h1>' +
      tx('ex.h1') +
      '</h1></div>' +
      '</div>' +
      (none
        ? '<div class="ui-banner" data-reveal style="margin-bottom:20px">' +
          ico('info') +
          '<div>' +
          t('ex.none') +
          '</div></div>'
        : '') +
      '<p class="ui-lead" data-reveal style="margin-bottom:24px">' +
      tx('ex.lead') +
      '</p>' +
      '<section class="ui-card c-synth" data-reveal>' +
      '<div class="c-synth__h"><span class="c-tile c-tile--dark">' +
      ico('doc') +
      '</span><div class="c-synth__h-txt"><strong>' +
      tx('ex.synth') +
      '</strong><span>' +
      tx('ex.synthSub') +
      '</span></div></div>' +
      '<div class="c-synth__sec"><span class="ui-eyebrow">' +
      tx('ex.words') +
      '</span><p class="c-synth__quote">' +
      esc(quote(d.text || '')) +
      '</p>' +
      (customs.length
        ? '<p class="ui-small ui-muted">' +
          tx('ex.spelled', { list: customs.map(quote).join(', ') }) +
          '</p>'
        : '') +
      '</div>' +
      '<div class="c-synth__sec"><span class="ui-eyebrow">' +
      tx('ex.criteria') +
      '</span><div class="c-recapcard__chips">' +
      (criteria(sum)
        .map(function (u) {
          return (
            '<span class="ui-chip' +
            chipClass(chipKind(null, u)) +
            '">' +
            T(u.label) +
            '</span>'
          );
        })
        .join('') ||
        '<span class="ui-muted">' + tx('ex.noCriteria') + '</span>') +
      '</div>' +
      ((sum.missing || []).filter(function (s) {
        return !PROJECT_SLOTS[s];
      }).length
        ? '<p class="ui-small ui-muted">' +
          tx('ex.toRefine', {
            list: sum.missing
              .filter(function (s) {
                return !PROJECT_SLOTS[s];
              })
              .map(function (s) {
                return missLabel(s).toLowerCase();
              })
              .join(', '),
          }) +
          '</p>'
        : '') +
      '</div>' +
      ((sum.deductions || []).length
        ? '<div class="c-synth__sec"><span class="ui-eyebrow">' +
          tx('ex.deds') +
          '</span><ul class="c-deductions">' +
          sum.deductions
            .map(function (x) {
              return (
                '<li><div class="c-ded">' +
                ico('bulb') +
                '<span class="c-ded__txt"><strong>' +
                T(x.label) +
                '</strong><span class="c-ded__why">' +
                T(x.because) +
                '</span></span></div></li>'
              );
            })
            .join('') +
          '</ul></div>'
        : '') +
      '<div class="c-synth__sec"><span class="ui-eyebrow">' +
      tx('ex.project') +
      '</span><dl class="c-kv">' +
      proj
        .map(function (x) {
          return '<dt>' + x[0] + '</dt><dd>' + x[1] + '</dd>';
        })
        .join('') +
      '</dl></div>' +
      '<div class="c-synth__sec"><label class="ui-eyebrow" for="c-ex-note">' +
      tx('ex.note') +
      ' <span class="c-label-opt" style="text-transform:none;letter-spacing:0">' +
      tx('common.optional') +
      '</span></label>' +
      '<textarea class="ui-textarea" id="c-ex-note" data-in="ex-note" data-enter="submit" rows="2" placeholder="' +
      tx('ex.notePh') +
      '">' +
      esc(d.expertNote || '') +
      '</textarea>' +
      taHint() +
      '</div>' +
      '<div class="c-synth__foot">' +
      repHTML(rep, 'expert') +
      '<button type="button" class="ui-btn ui-btn--primary ui-btn--lg ui-btn--block" data-act="send-expert">' +
      tx('ex.send') +
      ico('arrowRight') +
      '</button></div>' +
      '</section></div>'
    );
  }
  function sendExpert() {
    if (state.view !== 'expert') return;
    var d = draft();
    if (d.sending) return;
    d.sending = true;
    var text =
      d.text +
      (d.expertNote && d.expertNote.trim() ? ' — ' + d.expertNote.trim() : '');
    var req = safe(function () {
      return Store.createExpert({
        text: text,
        state: d.q,
        project: d.project
          ? projectPayload(d)
          : {
              company: company(),
              companyName: company().name,
              contact: contact(),
              volumeKnown: false,
            },
      });
    }, null);
    d.sending = false;
    if (!req) return;
    state.draft = null;
    go('expertSent', {
      done: { kind: 'expert', id: req.id },
      requestId: req.id,
    });
  }

  /* ───────────────────────── View registry ───────────────────────── */
  var VIEWS = {
    home: {
      nav: 'home',
      html: homeHTML,
      mount: homeMount,
      refresh: homeRefresh,
    },
    need: { nav: 'new', step: 1, html: needHTML, mount: needMount },
    clarify: { nav: 'new', step: 2, html: clarifyHTML, mount: clarifyMount },
    analyse: { nav: 'new', html: analyseHTML, mount: analyseMount },
    proposals: {
      nav: 'new',
      step: 3,
      html: proposalsHTML,
      mount: proposalsMount,
    },
    request: { nav: 'new', step: 4, html: requestHTML },
    sent: { nav: 'new', step: 5, html: doneHTML, mount: doneMount },
    expert: { nav: 'new', html: expertHTML },
    expertSent: { nav: 'new', html: doneHTML, mount: doneMount },
    list: { nav: 'list', html: listHTML, refresh: listRefresh },
    sample: {
      nav: 'list',
      html: sampleHTML,
      mount: sampleMount,
      refresh: detailRefresh,
    },
    order: { nav: 'list', html: orderHTML, mount: orderMount },
    orderDone: { nav: 'list', html: doneHTML, mount: doneMount },
    orderDetail: {
      nav: 'list',
      html: orderDetailHTML,
      mount: orderDetailMount,
      refresh: detailRefresh,
    },
  };

  /* ───────────────────────── Toast (region confirmation, « Quitter » undo) ───────────────────────── */
  var toastEl = null,
    toastTimer = 0,
    undoDraft = null;
  function toast(msg, action) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'c-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    clearTimeout(toastTimer);
    toastEl.innerHTML =
      '<span>' +
      esc(msg) +
      '</span>' +
      (action
        ? '<button type="button" class="c-toast__act" data-act="' +
          action.act +
          '">' +
          esc(action.label) +
          '</button>'
        : '');
    toastEl.classList.remove('is-on');
    void toastEl.offsetWidth;
    toastEl.classList.add('is-on');
    toastTimer = setTimeout(hideToast, action ? 6000 : 2600);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (toastEl) toastEl.classList.remove('is-on');
  }
  function clearUndo() {
    if (undoDraft) {
      undoDraft = null;
      hideToast();
    }
  }

  /* ───────────────────────── Region selector (V4 §1): sidebar footer, popover / sheet ───────────────────────── */
  var rsel = null;
  function paintRegionButtons() {
    var r = regionObj();
    document.querySelectorAll('[data-region-btn]').forEach(function (b) {
      var c = b.querySelector('[data-region-country]'),
        l = b.querySelector('[data-region-lang]'),
        k = b.querySelector('[data-region-code]');
      if (c) c.textContent = r.countryLabel;
      if (l) l.textContent = r.langLabel;
      if (k) k.textContent = regionCountry(r);
      b.setAttribute(
        'aria-label',
        t('region.btn', { country: r.countryLabel, lang: r.langLabel }),
      );
    });
  }
  function regionMatches(query) {
    var q = plain(query).trim();
    if (!q) return regions();
    var s = i18nFn('search');
    if (s) {
      var hit = safe(function () {
        return s.call(I18N, q);
      }, null);
      if (Array.isArray(hit)) return hit;
    }
    return regions().filter(function (r) {
      var names = [r.countryLabel, r.langLabel, r.id].concat(
        LANGS.map(function (l, i) {
          var row = STR['country.' + regionCountry(r)];
          return row ? row[i] : '';
        }),
      );
      return names.some(function (n) {
        return plain(n)
          .split(/[^a-z0-9]+/)
          .some(function (w) {
            return w.indexOf(q) === 0;
          });
      });
    });
  }
  function regionListHTML(query) {
    var list = regionMatches(query),
      cur = regionId();
    if (!list.length)
      return '<p class="c-rpop__none">' + tx('region.none') + '</p>';
    var by = {};
    list.forEach(function (r) {
      (by[r.lang] = by[r.lang] || []).push(r);
    });
    return LANGS.filter(function (l) {
      return by[l];
    })
      .map(function (l) {
        var rs = by[l];
        return (
          '<div class="c-rpop__g" role="group" aria-labelledby="c-rg-' +
          l +
          '"><div class="c-rpop__gh" id="c-rg-' +
          l +
          '" lang="' +
          l +
          '">' +
          esc(rs[0].langLabel) +
          '</div>' +
          rs
            .map(function (r) {
              var local = countryName(regionCountry(r)),
                on = r.id === cur;
              return (
                '<div class="c-rpop__opt' +
                (on ? ' is-current' : '') +
                '" role="option" id="c-ro-' +
                esc(r.id) +
                '" aria-selected="' +
                on +
                '" data-act="region-pick" data-region="' +
                esc(r.id) +
                '">' +
                '<span class="c-rpop__c" lang="' +
                esc(r.locale || r.id) +
                '">' +
                esc(r.countryLabel) +
                '</span>' +
                (plain(local) !== plain(r.countryLabel)
                  ? '<span class="c-rpop__alt">' + esc(local) + '</span>'
                  : '<span class="c-rpop__alt"></span>') +
                '<span class="c-rpop__ck" aria-hidden="true">' +
                (on ? CHECK_SVG : '') +
                '</span></div>'
              );
            })
            .join('') +
          '</div>'
        );
      })
      .join('');
  }
  function openRegion(btn) {
    if (rsel) return closeRegion();
    var sheet = window.innerWidth <= 720;
    var pop = document.createElement('div');
    pop.className = 'c-rpop' + (sheet ? ' c-rpop--sheet' : '');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-modal', sheet ? 'true' : 'false');
    pop.setAttribute('aria-labelledby', 'c-rpop-t');
    pop.setAttribute('lang', lang());
    pop.innerHTML =
      '<div class="c-rpop__h"><strong id="c-rpop-t">' +
      tx('region.title') +
      '</strong>' +
      '<button type="button" class="c-rpop__x" data-act="region-close" aria-label="' +
      tx('common.close') +
      '">' +
      ico('x', 'c-ico--16') +
      '</button></div>' +
      '<div class="c-rpop__search">' +
      ico('search', 'c-ico--16') +
      '<input type="text" class="c-rpop__in" data-rsearch role="combobox" aria-expanded="true" aria-controls="c-rlist" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="' +
      tx('region.search') +
      '" aria-label="' +
      tx('region.search') +
      '"></div>' +
      '<div class="c-rpop__list" id="c-rlist" role="listbox" aria-labelledby="c-rpop-t" data-rlist>' +
      regionListHTML('') +
      '</div>' +
      '<div class="c-rpop__foot"><p>' +
      tx('region.note') +
      '</p><small>' +
      kbdHTML('hint.region') +
      '</small></div>';
    var scrim = document.createElement('div');
    scrim.className = 'c-rscrim' + (sheet ? ' is-sheet' : '');
    scrim.setAttribute('data-act', 'region-close');
    document.body.appendChild(scrim);
    document.body.appendChild(pop);
    rsel = {
      pop: pop,
      scrim: scrim,
      btn: btn,
      input: pop.querySelector('[data-rsearch]'),
      list: pop.querySelector('[data-rlist]'),
      active: -1,
      sheet: sheet,
    };
    btn.setAttribute('aria-expanded', 'true');
    placeRegion();
    var opts = rsel.list.querySelectorAll('[role="option"]');
    rsel.active = Math.max(
      0,
      [].findIndex.call(opts, function (o) {
        return o.getAttribute('data-region') === regionId();
      }),
    );
    markRegion();
    requestAnimationFrame(function () {
      if (rsel) {
        pop.classList.add('is-open');
        scrim.classList.add('is-open');
      }
    });
    safe(function () {
      rsel.input.focus({ preventScroll: true });
    });
  }
  function placeRegion() {
    if (!rsel || rsel.sheet) return;
    var r = rsel.btn.getBoundingClientRect(),
      pop = rsel.pop;
    var w = Math.min(340, window.innerWidth - 24);
    pop.style.width = w + 'px';
    var left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
    pop.style.left = left + 'px';
    var above = r.top - 12,
      below = window.innerHeight - r.bottom - 12;
    if (above >= 360 || above > below) {
      pop.style.bottom = window.innerHeight - r.top + 8 + 'px';
      pop.style.top = 'auto';
      pop.style.maxHeight = Math.min(560, above - 8) + 'px';
      pop.classList.add('is-up');
    } else {
      pop.style.top = r.bottom + 8 + 'px';
      pop.style.bottom = 'auto';
      pop.style.maxHeight = Math.min(560, below - 8) + 'px';
      pop.classList.remove('is-up');
    }
  }
  function closeRegion(silent) {
    if (!rsel) return;
    var r = rsel;
    rsel = null;
    r.btn.setAttribute('aria-expanded', 'false');
    r.pop.classList.remove('is-open');
    r.scrim.classList.remove('is-open');
    setTimeout(
      function () {
        r.pop.remove();
        r.scrim.remove();
      },
      reduced() ? 0 : 200,
    );
    if (!silent)
      safe(function () {
        r.btn.focus({ preventScroll: true });
      });
  }
  function markRegion() {
    if (!rsel) return;
    var opts = rsel.list.querySelectorAll('[role="option"]');
    if (rsel.active >= opts.length) rsel.active = opts.length - 1;
    opts.forEach(function (o, i) {
      o.classList.toggle('is-active', i === rsel.active);
    });
    var a = opts[rsel.active];
    if (a) {
      rsel.input.setAttribute('aria-activedescendant', a.id);
      safe(function () {
        a.scrollIntoView({ block: 'nearest' });
      });
    } else rsel.input.removeAttribute('aria-activedescendant');
  }
  function pickRegion(id) {
    closeRegion();
    if (id && id !== regionId()) setRegion(id);
  }
  window.addEventListener('resize', function () {
    if (rsel) {
      if (window.innerWidth <= 720 !== rsel.sheet) closeRegion(true);
      else placeRegion();
    }
  });

  /* ───────────────────────── Language / region change: re-render in place, keep everything ───────────────────────── */
  var curLang = lang(),
    curRegion = regionId();
  function localiseStatic() {
    $client.querySelectorAll('[data-i18n]').forEach(function (n) {
      n.textContent = t(n.getAttribute('data-i18n'));
    });
    $client.querySelectorAll('[data-i18n-aria]').forEach(function (n) {
      n.setAttribute('aria-label', t(n.getAttribute('data-i18n-aria')));
    });
    var skip = document.querySelector('.c-skip[data-i18n]');
    if (skip) skip.textContent = t('skip');
    document.title = t('doc.title');
    if (document.documentElement.lang !== loc())
      document.documentElement.lang = loc();
  }
  function focusKey(el) {
    if (!el || !$screen.contains(el)) return null;
    if (el.id) return '#' + el.id;
    var din = el.getAttribute('data-in');
    if (din)
      return (
        '[data-in="' +
        din +
        '"]' +
        (el.getAttribute('data-field')
          ? '[data-field="' + el.getAttribute('data-field') + '"]'
          : '')
      );
    var act = el.getAttribute('data-act');
    if (!act) return null;
    var keys = [
      'data-value',
      'data-i',
      'data-id',
      'data-tab',
      'data-fb',
      'data-filter',
    ];
    for (var i = 0; i < keys.length; i++)
      if (el.hasAttribute(keys[i]))
        return (
          '[data-act="' +
          act +
          '"][' +
          keys[i] +
          '="' +
          cssEsc(el.getAttribute(keys[i])) +
          '"]'
        );
    return '[data-act="' + act + '"]';
  }
  function uiSnapshot() {
    var a = document.activeElement,
      s = { y: window.scrollY, focus: focusKey(a) };
    if (a && s.focus && typeof a.selectionStart === 'number')
      s.sel = [a.selectionStart, a.selectionEnd];
    if (cmp)
      s.cmp = {
        text: cmp.ta.value,
        anchorId: cmp.anchorId,
        picked: cmp.picked,
        dismissed: cmp.dismissed,
        forceSheet: cmp.forceSheet,
        histReady: cmp.histReady,
      };
    if (clar)
      state.restoreClar = { dedsOpen: clar.dedsOpen, filter: clar.filter };
    if (clar && clar.other && clar.other.input)
      s.other = { slot: clar.other.slot, text: clar.other.input.value };
    s.fiches = [].map.call(
      $screen.querySelectorAll('[data-act="fiche"][aria-expanded="true"]'),
      function (b) {
        return b.getAttribute('aria-controls');
      },
    );
    s.fb = [].map.call(
      $screen.querySelectorAll('[data-act="fb"][aria-pressed="true"]'),
      function (b) {
        return b.getAttribute('data-fb');
      },
    );
    return s;
  }
  function restoreUi(s) {
    if (s.cmp && cmp) {
      cmp.ta.value = s.cmp.text;
      cmp.anchorId = s.cmp.anchorId;
      cmp.picked = s.cmp.picked;
      cmp.dismissed = s.cmp.dismissed;
      cmp.forceSheet = s.cmp.forceSheet;
      cmp.histReady = s.cmp.histReady;
      cmp.histKey = '';
      onComposerInput(false);
      clearTimeout(cmp.timer);
      paintComposer(false);
    }
    if (s.other && clar) {
      var box = $screen.querySelector(
        '[data-other="' + cssEsc(s.other.slot) + '"]',
      );
      if (box && !box.querySelector('input')) otherOpen(box, true);
      if (clar.other && clar.other.input) {
        clar.other.input.value = s.other.text;
        paintSug();
      }
    }
    s.fiches.forEach(function (id) {
      var b = $screen.querySelector(
        '[data-act="fiche"][aria-controls="' + cssEsc(id) + '"]',
      );
      if (b) ACT.fiche(b);
    });
    if (s.fb.length)
      $screen.querySelectorAll('[data-act="fb"]').forEach(function (b) {
        b.setAttribute(
          'aria-pressed',
          String(s.fb.indexOf(b.getAttribute('data-fb')) >= 0),
        );
      });
    window.scrollTo(0, s.y);
    if (s.focus) {
      var el = $screen.querySelector(s.focus);
      if (el)
        safe(function () {
          el.focus({ preventScroll: true });
          if (s.sel && el.setSelectionRange)
            el.setSelectionRange(s.sel[0], s.sel[1]);
        });
    }
  }
  function relocalise(fade) {
    if (state.view === 'analyse') return; // the lab runs on; the next screen opens in the new language
    var d = state.draft;
    if (
      d &&
      d.rec &&
      d.q &&
      (state.view === 'proposals' || state.view === 'request')
    )
      d.rec = recommendFor(d); // same picks, new wording
    var snap = uiSnapshot();
    var run = function () {
      teardown();
      paint({ keepScroll: true, quiet: true });
      restoreUi(snap);
    };
    if (!fade || reduced()) return run();
    $client.classList.add('is-relocalising');
    setTimeout(function () {
      run();
      requestAnimationFrame(function () {
        $client.classList.remove('is-relocalising');
      });
    }, 150);
  }
  function onLocaleChange() {
    var nl = lang(),
      nr = regionId();
    if (nl === curLang && nr === curRegion) return;
    var langChanged = nl !== curLang;
    var SPELL = { 'en-US': 1, 'fr-CA': 1, 'de-CH': 1, 'de-AT': 1 };
    var spellChanged = !langChanged && (SPELL[nr] || SPELL[curRegion]); // en-GB ↔ en-US, Québec, Swiss/Austrian German
    curLang = nl;
    curRegion = nr;
    buildFormats();
    localiseStatic();
    paintRegionButtons();
    saveSession();
    if ($client.hidden) {
      state.stale = true;
      return;
    }
    if (langChanged) return relocalise(true);
    if (state.view === 'home') {
      homeRegionSwap();
      if (spellChanged)
        later(function () {
          relocalise(false);
        }, 480);
    } else relocalise(false);
    toast(t('region.toast', { country: countryName(regionCountry()) }));
  }

  /* ───────────────────────── Actions (click delegation) ───────────────────────── */
  var FLOW = { need: 1, clarify: 1, proposals: 1, request: 1, expert: 1 };
  /* « Nouvelle demande » resumes a request in progress where it was left (QA m14); « Quitter » starts afresh. */
  function startNew(mode) {
    var d = state.draft;
    if (d && !d.sentId && d.text && d.q && !mode) {
      var v =
        state.flowView && FLOW[state.flowView]
          ? viewFor({ view: state.flowView })
          : 'clarify';
      return go(v);
    }
    if (!d || d.sentId) state.draft = newDraft('');
    state.lastStep = 0;
    go('need', { startMode: mode || null });
  }
  /* the landing composer sits in the hero: bring it into view, then type */
  function seedHome(text, instant) {
    if (state.view !== 'home' || !cmp) {
      state.seed = { text: text, instant: instant };
      return go('home');
    }
    var top = cmp.el.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.7)
      window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    later(
      function () {
        setComposerText(text, { caret: true, instant: !!instant, fast: true });
      },
      top < 0 ? 380 : 0,
    );
  }
  function trendItem(el) {
    var d = state.trends || trendsData(),
      sec = d && d[el.getAttribute('data-scope')];
    return sec && sec.items ? sec.items[+el.getAttribute('data-i')] : null;
  }
  var ACT = {
    skip: function (el, ev) {
      ev.preventDefault();
      $screen.focus();
    },
    nav: function (el) {
      var view = el.getAttribute('data-view');
      if (view === 'need') return startNew(null);
      if (view === 'list') return go('list');
      state.lastStep = 0;
      go(view || 'home');
    },
    quit: function () {
      var d = state.draft;
      var u =
        d && d.text
          ? { draft: d, view: state.view, lastStep: state.lastStep }
          : null;
      state.draft = null;
      state.lastStep = 0;
      state.flowView = null;
      go('home');
      if (u)
        setTimeout(function () {
          undoDraft = u;
          toast(t('quit.toast'), { act: 'undo-quit', label: t('quit.undo') });
        }, 60);
    },
    'undo-quit': function () {
      var u = undoDraft;
      if (!u) return;
      undoDraft = null;
      hideToast();
      state.draft = u.draft;
      state.lastStep = 0;
      go(viewFor({ view: u.view }));
    },
    region: function (el) {
      openRegion(el);
    },
    'region-close': function () {
      closeRegion();
    },
    'region-pick': function (el) {
      pickRegion(el.getAttribute('data-region'));
    },
    'flow-back': function () {
      var d = draft();
      if (state.view === 'need') return go('home');
      if (state.view === 'clarify') {
        if (
          clar &&
          clar.other &&
          !(
            clar.other.box.hasAttribute('data-other-search') &&
            !clar.other.input.value
          )
        )
          return otherClose();
        if (d.stack.length) {
          // undo the last answer (or leave the project panel) instead of leaving the step; the answer shows selected
          d.q = d.stack.pop();
          d.phase = 'questions';
          d.rec = null;
          d.preselect = (d.answers || []).pop() || null;
          saveSession();
          paintAnalysis(false, null);
          paintRight(true);
          return;
        }
        return go('need');
      }
      if (state.view === 'proposals') {
        d.phase = 'project';
        return go('clarify');
      }
      if (state.view === 'request') return go('proposals');
      go('home');
    },
    step: function (el) {
      var n = +el.getAttribute('data-step'),
        d = draft();
      var at = (VIEWS[state.view] || {}).step || 0;
      if (!at || n >= at || at > 4) return;
      if (n === 1) go('need');
      else if (n === 2) {
        d.phase = E.nextQuestion(d.q) ? 'questions' : 'project';
        go('clarify');
      } else if (n === 3) go('proposals');
    },
    example: function (el) {
      var i = el.getAttribute('data-i');
      var k = i.charAt(0) === 'h' ? HIST_EX[+i.slice(1)] : EXAMPLES[+i];
      stopVoice(true);
      if (cmp) cmp.userTyped = false;
      setComposerText(t(k), { fast: true, caret: true });
    },
    try: function (el) {
      stopVoice(true);
      seedHome(t(TRY[+el.getAttribute('data-i')].text), false);
    },
    trend: function (el) {
      var it = trendItem(el);
      if (!it) return;
      stopVoice(true);
      seedHome(it.prefill || it.title, false);
    },
    adjust: function (el) {
      var o = orderById(el.getAttribute('data-id'));
      if (o) {
        stopVoice(true);
        seedHome(adjustText(o), true);
      }
    },
    mic: function () {
      startVoice();
    },
    'cmp-go': function () {
      composerSubmit();
    },
    'hist-pick': function (el) {
      histPick(el.getAttribute('data-id'));
    },
    'hist-none': function () {
      if (!cmp) return;
      cmp.dismissed = true;
      cmp.anchorId = null;
      cmp.picked = false;
      cmp.forceSheet = false;
      cmp.histKey = '';
      resetHint();
      paintHist(cmp.a);
      caretEnd();
    },
    'hist-change': function () {
      if (!cmp) return;
      cmp.forceSheet = true;
      cmp.histReady = true;
      cmp.histKey = '';
      paintHist(cmp.a);
      later(focusSheet, 60);
    },
    /* no such order: keep the sentence (or what the engine kept of it) and go on as a new request */
    'hist-new': function () {
      if (!cmp) return;
      var h = historyOf(cmp.a),
        nm = h && (h.noMatch || h.nomatch),
        rest = nm && typeof nm === 'object' ? nm.rest || nm.text : h && h.rest;
      cmp.dismissed = true;
      cmp.anchorId = null;
      cmp.picked = false;
      cmp.forceSheet = false;
      cmp.histKey = '';
      resetHint();
      if (rest && String(rest).trim()) {
        cmp.ta.value = String(rest).trim();
        onComposerInput(false);
        clearTimeout(cmp.timer);
      }
      paintComposer(true);
      caretEnd();
    },
    'edit-need': function () {
      go('need', { startMode: 'text' });
    },
    'chip-src': function (el) {
      var on = el.classList.contains('is-open');
      $screen.querySelectorAll('.c-understood.is-open').forEach(function (c) {
        c.classList.remove('is-open');
      });
      if (!on) el.classList.add('is-open');
    },
    'deds-more': function () {
      if (!clar) return;
      clar.dedsOpen = !clar.dedsOpen;
      paintAnalysis(false, null);
    },
    'grid-filter': function (el) {
      if (!clar) return;
      clar.filter = el.getAttribute('data-filter');
      var q = draft().phase === 'questions' ? E.nextQuestion(draft().q) : null;
      if (!q) return;
      var g = gridGroups(q).find(function (x) {
        return x.id === clar.filter;
      });
      var box = $screen.querySelector('[data-flavs]');
      if (!g || !box) return;
      el.parentNode
        .querySelectorAll('[data-act="grid-filter"]')
        .forEach(function (b) {
          b.setAttribute('aria-pressed', String(b === el));
        });
      box.innerHTML = g.opts
        .map(function (o) {
          return flavCard(q, o);
        })
        .join('');
      if (!reduced()) {
        box.classList.remove('c-enter');
        void box.offsetWidth;
        box.classList.add('c-enter');
      }
      var tiles = box.querySelectorAll('.m-flavour');
      if (tiles.length && has('sheen') && !reduced()) {
        var sh = safe(function () {
          return RM.sheen(tiles, { strength: 1, sweep: false });
        }, null);
        if (sh) clar.rh.push(sh);
      }
    },
    answer: function (el) {
      answerQuestion(el, el.getAttribute('data-value'));
    },
    'skip-q': function (el) {
      answerQuestion(el, null);
    },
    'see-props': skipToProject,
    'other-open': function (el) {
      otherOpen(el.closest('[data-other]'));
    },
    'other-close': function () {
      otherClose();
    },
    'other-ok': function () {
      if (clar && clar.other)
        sugCommit(
          clar.other.active >= 0 &&
            clar.other.active < clar.other.results.length
            ? clar.other.active
            : null,
        );
    },
    'sug-pick': function (el) {
      sugCommit(+el.getAttribute('data-i'));
    },
    'sug-free': function () {
      sugCommit(null);
    },
    stage: function (el) {
      var p = draft().project;
      if (!p) return;
      var v = el.getAttribute('data-value');
      p.stage = p.stage === v ? null : v;
      p.stageDeduced = false;
      p.stageTouched = true;
      el.parentNode.querySelectorAll('.ui-chip').forEach(function (b) {
        b.setAttribute(
          'aria-pressed',
          String(b.getAttribute('data-value') === p.stage),
        );
      });
      var tag = $screen.querySelector('[data-stage-tag]');
      if (tag) tag.hidden = true;
      projectChanged();
    },
    horizon: function (el) {
      var p = draft().project;
      if (!p) return;
      var v = el.getAttribute('data-value');
      p.horizon = p.horizon === v ? null : v;
      el.parentNode.querySelectorAll('.ui-chip').forEach(function (b) {
        b.setAttribute(
          'aria-pressed',
          String(b.getAttribute('data-value') === p.horizon),
        );
      });
      projectChanged();
    },
    'quick-units': function (el) {
      setUnits(+el.getAttribute('data-value'));
    },
    'unit-format': function (el) {
      var p = draft().project;
      if (!p) return;
      p.unitFormatId = el.getAttribute('data-value');
      paintVolume(true);
      projectChanged();
    },
    'company-pick': function (el) {
      if (clar && clar.proj)
        pickCompany(clar.proj.results[+el.getAttribute('data-i')]);
    },
    'project-done': function () {
      projectDone(true);
    },
    'project-unknown': function () {
      projectDone(false);
    },
    fiche: function (el) {
      var open = el.getAttribute('aria-expanded') !== 'true';
      el.setAttribute('aria-expanded', String(open));
      var panel = document.getElementById(el.getAttribute('aria-controls'));
      if (panel) panel.classList.toggle('is-open', open);
      el.querySelector('span').textContent = t(
        open ? 'prop.sheetHide' : 'prop.sheet',
      );
    },
    gloss: function (el) {
      var open = el.getAttribute('aria-expanded') !== 'true';
      el.setAttribute('aria-expanded', String(open));
      var def = document.getElementById(el.getAttribute('aria-controls'));
      if (def) def.classList.toggle('is-open', open);
    },
    'ask-sample': function (el) {
      var d = draft();
      d.pick = +el.getAttribute('data-i') || 0;
      if (!d.project) ensureProject(d);
      go('request');
    },
    'reorder-same': reorderSame,
    'change-ref': function () {
      go('proposals');
    },
    'to-expert': function () {
      go('expert', { expertReason: 'choice' });
    },
    'expert-back': function () {
      var d = draft();
      if (state.expertReason === 'none' || !d.rec || d.rec.none) {
        d.phase = 'project';
        state.lastStep = 0;
        go('clarify');
      } else go('proposals');
    },
    'send-expert': sendExpert,
    'proj-edit': function (el) {
      var box = $screen.querySelector('[data-projedit]');
      var open = box.hidden;
      box.hidden = !open;
      draft().projEditOpen = open;
      el.setAttribute('aria-expanded', String(open));
      $screen.querySelector('[data-proj-edit-label]').textContent = t(
        open ? 'req.finish' : 'common.edit',
      );
      if (open) {
        box.classList.add('c-enter');
        var i = box.querySelector('input');
        if (i) i.focus();
      }
    },
    'send-sample': sendSample,
    tab: function (el) {
      state.listTab = el.getAttribute('data-tab');
      $screen.querySelectorAll('.c-tab').forEach(function (x) {
        x.setAttribute('aria-selected', String(x === el));
      });
      var panel = $screen.querySelector('[data-rows]');
      panel.setAttribute('aria-labelledby', el.id);
      panel.innerHTML = listRowsHTML();
      if (panel.firstElementChild)
        panel.firstElementChild.classList.add('c-enter');
      saveSession();
    },
    'open-request': function (el) {
      go('sample', { requestId: el.getAttribute('data-id') });
    },
    'open-order': function (el) {
      state.listTab = 'orders';
      go('orderDetail', { orderId: el.getAttribute('data-id') });
    },
    advance: function (el) {
      safe(function () {
        Store.advance(el.getAttribute('data-id'));
      });
      refreshLive();
    },
    fb: function (el) {
      el.setAttribute(
        'aria-pressed',
        String(el.getAttribute('aria-pressed') !== 'true'),
      );
      var saved = $screen.querySelector('[data-saved]');
      if (saved) saved.hidden = true;
    },
    'fb-save': function (el) {
      var tags = [].map.call(
        $screen.querySelectorAll('[data-act="fb"][aria-pressed="true"]'),
        function (b) {
          return fbTagFor(+b.getAttribute('data-fb'));
        },
      );
      var saved = $screen.querySelector('[data-saved]');
      if (!tags.length) {
        saved.hidden = false;
        saved.style.color = 'var(--text-2)';
        saved.querySelector('span').textContent = t('fb.pick');
        return;
      }
      safe(function () {
        Store.setFeedback(el.getAttribute('data-id'), tags);
      });
      saved.style.color = '';
      saved.querySelector('span').textContent = t('fb.saved');
      saved.hidden = false;
      saved.classList.remove('c-enter');
      void saved.offsetWidth;
      saved.classList.add('c-enter');
    },
    'order-ref': function (el) {
      var r = reqById(el.getAttribute('data-id'));
      if (r) openOrderForm(r.refId || (itemRef(r) || {}).id, r.id);
    },
    reorder: function (el) {
      var refId = el.getAttribute('data-ref'),
        o = orderById(el.getAttribute('data-order'));
      if (o)
        return openOrderForm(refId, null, true, {
          qtyKg: o.qtyKg,
          packKg: o.packKg,
          fromOrder: o.id,
        });
      var req = requests().find(function (r) {
        return r.refId === refId && !isExpert(r);
      });
      openOrderForm(refId, req ? req.id : null, true);
    },
    'order-back': function () {
      var f = state.orderForm;
      if (f && f.requestId) return go('sample', { requestId: f.requestId });
      if (f && f.back === 'proposals' && state.draft && state.draft.rec)
        return go('proposals');
      if (f && f.back === 'orderDetail') return go('orderDetail');
      go('home');
    },
    'o-step': function (el) {
      var f = state.orderForm;
      if (!f) return;
      var step = f.packKg || 1,
        dir = +el.getAttribute('data-dir');
      var base = f.qtyError ? 0 : f.qtyKg;
      var q = Math.round((base + dir * step) / step) * step;
      f.packManual = true;
      applyQty(f, Math.max(step, q));
      ord.root.querySelector('[data-oqty]').value = dec1(f.qtyKg);
      paintOrder(true);
      saveSession();
    },
    'o-suggest': function () {
      var f = state.orderForm;
      if (!f || !ord || !ord.suggest) return;
      f.packManual = false;
      f.packKg = ord.suggest.packKg;
      applyQty(f, ord.suggest.qtyKg);
      ord.root.querySelector('[data-oqty]').value = dec1(f.qtyKg);
      paintOrder(true);
      saveSession();
    },
    'send-order': sendOrder,
  };

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    // close floating bits when clicking elsewhere
    if (
      clar &&
      clar.proj &&
      !(ev.target.closest && ev.target.closest('[data-combo]'))
    )
      safe(function () {
        paintCombo(false);
      });
    if (!el || el.disabled) return;
    var inPop = rsel && rsel.pop.contains(el);
    if (
      !$client.contains(el) &&
      !el.classList.contains('c-skip') &&
      !inPop &&
      !(toastEl && toastEl.contains(el)) &&
      !el.classList.contains('c-rscrim')
    )
      return;
    var fn = ACT[el.getAttribute('data-act')];
    if (fn) fn(el, ev);
  });

  /* ───────────────────────── Inputs (input delegation) ───────────────────────── */
  var IN = {
    need: function () {
      if (cmp) cmp.userTyped = true;
      onComposerInput(true);
    },
    other: function () {
      paintSug();
    },
    company: function (el) {
      companySearch(el);
    },
    pc: function (el) {
      var p = draft().project;
      if (!p) return;
      p.contact = Object.assign({}, p.contact);
      p.contact[el.getAttribute('data-field')] = el.value.trim();
      projectChanged();
    },
    range: function (el) {
      setUnits(unitsAt(+el.value / 1000), { keepRange: true });
    },
    units: function (el) {
      var v = parseInt(String(el.value).replace(/\D/g, ''), 10);
      if (v >= U_MIN) setUnits(v, { keepInput: true });
    },
    'req-note': function (el) {
      draft().note = el.value;
      saveSession();
    },
    'req-addr': function (el) {
      draft().address = el.value;
      saveSession();
    },
    'ex-note': function (el) {
      draft().expertNote = el.value;
      saveSession();
    },
    'pe-company': function (el) {
      var p = draft().project;
      p.companyName = el.value.trim();
      p.company =
        (E.COMPANIES || []).find(function (c) {
          return c.name.toLowerCase() === p.companyName.toLowerCase();
        }) || null;
      repaintProjCells();
    },
    'pe-contact': function (el) {
      var p = draft().project;
      p.contact = Object.assign({}, p.contact, { name: el.value.trim() });
      repaintProjCells();
    },
    'pe-units': function (el) {
      var p = draft().project,
        v = parseInt(String(el.value).replace(/\D/g, ''), 10);
      if (v > 0) {
        p.unitsPerYear = clampUnits(v);
        p.volumeKnown = true;
        p.touchedUnits = true;
        p.fromText = false;
      } else p.volumeKnown = false;
      repaintProjCells();
    },
    'o-qty': function (el) {
      var f = state.orderForm;
      if (!f) return;
      var v = parseQty(el.value);
      if (!v) {
        f.qtyError = true;
        f.rawQty = el.value;
      } else {
        f.rawQty = null;
        applyQty(f, v);
      }
      paintOrder(true);
      saveSession();
    },
    'o-pack': function (el) {
      var f = state.orderForm;
      if (!f) return;
      f.packManual = true;
      f.packKg = parseFloat(el.value);
      if (!f.qtyError) applyQty(f, f.typedQty || f.qtyKg);
      paintOrder(true);
      saveSession();
    },
    'o-addr': function (el) {
      if (state.orderForm) {
        state.orderForm.address = el.value;
        saveSession();
      }
    },
    'o-ref': function (el) {
      if (state.orderForm) {
        state.orderForm.internalRef = el.value;
        saveSession();
      }
    },
    rsearch: function () {},
  };
  function repaintProjCells() {
    var box = $screen.querySelector('[data-projcells]');
    if (box) box.innerHTML = projectCells(draft());
    saveSession();
  }
  function onInput(ev) {
    var el = ev.target;
    if (rsel && el === rsel.input) {
      rsel.list.innerHTML = regionListHTML(el.value);
      rsel.active = 0;
      markRegion();
      return;
    }
    var name = el && el.getAttribute && el.getAttribute('data-in');
    if (name && IN[name]) IN[name](el, ev);
  }
  document.addEventListener('input', onInput);
  document.addEventListener('change', function (ev) {
    var el = ev.target,
      name = el && el.getAttribute && el.getAttribute('data-in');
    if (name === 'o-pack') onInput(ev);
    if (name === 'units') {
      var p = draft().project;
      if (p && p.volumeKnown && p.unitsPerYear) el.value = num(p.unitsPerYear);
    }
    if (name === 'o-qty' && state.orderForm && !state.orderForm.qtyError)
      el.value = dec1(state.orderForm.qtyKg);
    if (name === 'pe-units') {
      var pp = draft().project;
      if (pp && pp.volumeKnown) el.value = num(pp.unitsPerYear);
    }
  });

  /* ───────────────────────── Keyboard ───────────────────────── */
  function rovingMove(list, el, dir) {
    var arr = [].slice.call(list),
      i = arr.indexOf(el);
    if (i < 0 || !arr.length) return;
    var next = arr[(i + dir + arr.length) % arr.length];
    arr.forEach(function (x) {
      x.setAttribute('tabindex', x === next ? '0' : '-1');
    });
    next.focus();
  }
  document.addEventListener('keydown', function (ev) {
    var el = ev.target;
    if (!el || !el.hasAttribute) return;
    // region selector: ↑/↓ browse, Entrée choose, Échap close, typing filters (type-ahead)
    if (rsel && rsel.pop.contains(el)) {
      var opts = rsel.list.querySelectorAll('[role="option"]'),
        n0 = opts.length;
      if (ev.key === 'ArrowDown' && n0) {
        ev.preventDefault();
        rsel.active = (rsel.active + 1) % n0;
        markRegion();
      } else if (ev.key === 'ArrowUp' && n0) {
        ev.preventDefault();
        rsel.active = (rsel.active - 1 + n0) % n0;
        markRegion();
      } else if (ev.key === 'Home' && n0 && el !== rsel.input) {
        ev.preventDefault();
        rsel.active = 0;
        markRegion();
      } else if (ev.key === 'End' && n0 && el !== rsel.input) {
        ev.preventDefault();
        rsel.active = n0 - 1;
        markRegion();
      } else if (ev.key === 'Enter') {
        if (ev.isComposing) return;
        ev.preventDefault();
        var a = opts[rsel.active];
        if (a) pickRegion(a.getAttribute('data-region'));
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeRegion();
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        safe(function () {
          (el === rsel.input
            ? rsel.pop.querySelector('.c-rpop__x')
            : rsel.input
          ).focus();
        });
      }
      return;
    }
    if (
      el.hasAttribute('data-region-btn') &&
      (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')
    ) {
      ev.preventDefault();
      openRegion(el);
      return;
    }
    // company combobox
    if (el.hasAttribute('data-company') && clar && clar.proj) {
      var pr = clar.proj,
        n = pr.results.length;
      if (ev.key === 'ArrowDown' && n) {
        ev.preventDefault();
        pr.active = (pr.active + 1) % n;
        paintCombo(true);
      } else if (ev.key === 'ArrowUp' && n) {
        ev.preventDefault();
        pr.active = (pr.active - 1 + n) % n;
        paintCombo(true);
      } else if (ev.key === 'Enter' && pr.active >= 0) {
        ev.preventDefault();
        pickCompany(pr.results[pr.active]);
      } else if (ev.key === 'Escape') paintCombo(false);
      return;
    }
    // « Autre… » combobox: ↑/↓/Entrée/Échap
    if (el.hasAttribute('data-other-input') && clar && clar.other) {
      var o = clar.other,
        total = o.results.length + (o.input.value.trim() ? 1 : 0);
      if (ev.key === 'ArrowDown' && total) {
        ev.preventDefault();
        o.active = (o.active + 1 + total) % total;
        markSug();
      } else if (ev.key === 'ArrowUp' && total) {
        ev.preventDefault();
        o.active = (o.active - 1 + total) % total;
        markSug();
      } else if (ev.key === 'Enter') {
        if (ev.isComposing || ev.keyCode === 229) return;
        ev.preventDefault();
        sugCommit(
          o.active >= 0 && o.active < o.results.length ? o.active : null,
        );
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        otherClose();
      }
      return;
    }
    // history sheet rows: ↑/↓ move, Échap back to the text (Entrée = the button itself)
    if (el.hasAttribute('data-hist-row') && cmp) {
      var rows = cmp.histBody.querySelectorAll('[data-hist-row]');
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        rovingMove(rows, el, 1);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        rovingMove(rows, el, -1);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        caretEnd();
      }
      return;
    }
    // Entrée validates a description field, Maj + Entrée makes a new line (never while an IME is composing)
    if (ev.key === 'Enter' && el.getAttribute('data-enter') === 'submit') {
      if (ev.isComposing || ev.keyCode === 229 || ev.shiftKey) return;
      ev.preventDefault();
      var name = el.getAttribute('data-in');
      if (name === 'need') composerSubmit();
      else if (name === 'req-note') sendSample();
      else if (name === 'ex-note') sendExpert();
      return;
    }
    // from the composer, ↓ at the end of the text reaches the open sheet
    if (
      ev.key === 'ArrowDown' &&
      el.hasAttribute('data-need') &&
      cmp &&
      cmp.histMode === 'sheet' &&
      el.selectionStart === el.value.length
    ) {
      ev.preventDefault();
      focusSheet();
      return;
    }
    if (ev.key === 'Escape') {
      $screen.querySelectorAll('.c-understood.is-open').forEach(function (c) {
        c.classList.remove('is-open');
      });
      if (cmp && cmp.voice) stopVoice(false);
    }
  });

  /* ───────────────────────── Live store updates ───────────────────────── */
  function refreshLive() {
    if ($client.hidden) return;
    var v = VIEWS[state.view];
    if (v && v.refresh)
      safe(function () {
        v.refresh();
      });
  }
  if (typeof Store.subscribe === 'function')
    Store.subscribe(function () {
      refreshLive();
    });

  /* ───────────────────────── Boot ───────────────────────── */
  (function boot() {
    var c = contact(),
      co = company();
    var n = document.querySelector('[data-user-name]'),
      k = document.querySelector('[data-user-company]');
    if (n && (c.name || c.short)) n.textContent = c.name || c.short;
    if (k && co.name) k.textContent = co.name;
    var av = document.querySelector('.c-user__avatar');
    if (av && (c.short || c.name))
      av.textContent = (c.short || c.name).charAt(0);
    if (!I18N) {
      try {
        var saved = localStorage.getItem('nota.region');
        if (saved && regionObj(saved).id === saved) setRegion(saved);
      } catch {
        /* ignore */
      }
    }
    restoreSession();
    curLang = lang();
    curRegion = regionId();
    buildFormats();
    localiseStatic();
    paintRegionButtons();
    onLocale(onLocaleChange);
    window.addEventListener('hashchange', route);
    var p = parseHash(location.hash);
    if (p && p.view) state.view = viewFor(p);
    if (p && p.sales) {
      route();
      return;
    }
    paint();
    route();
  })();
})();
