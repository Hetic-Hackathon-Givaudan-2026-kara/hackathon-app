/* Nota — helpers partagés de l'interface client : globales, textes (STR + i18n t/tx/lang/loc), typographie,
   formats, icônes, façade NotaMotion, état partagé, session, lectures du store, toast. Découpé de l'ancien
   web/src/nota/app.js sans changement de comportement. */

import { VIEWS, guestSince } from './app.js';

var E = window.NotaEngine;
var Store = window.NotaStore;
// ADR 0005 : le modèle Qwen, via l'API (web/src/api.ts). Absent = lecture par règles, signalée.
var AI = window.NotaAI || null;
var RM = window.NotaMotion || {};
var $screen = document.getElementById('c-screen');
var $client = document.getElementById('view-client');
var $sales = document.getElementById('view-givaudan');
var $main = document.querySelector('.c-main');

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
    'Mes commandes',
    'My orders',
    'Meine Bestellungen',
    'Mis pedidos',
    'I miei ordini',
  ],
  'nav.trends': ['Tendances', 'Trends', 'Trends', 'Tendencias', 'Tendenze'],
  'nav.active': ['En cours', 'In progress', 'Laufend', 'En curso', 'In corso'],
  'nav.done': [
    'Terminées',
    'Completed',
    'Abgeschlossen',
    'Terminados',
    'Completati',
  ],
  'nav.world': ['Monde', 'World', 'Welt', 'Mundo', 'Mondo'],
  'list.lead': [
    'Vos commandes et vos échantillons, en cours et terminés.',
    'Your orders and samples, in progress and completed.',
    'Ihre Bestellungen und Muster, laufend und abgeschlossen.',
    'Sus pedidos y muestras, en curso y terminados.',
    'I Suoi ordini e campioni, in corso e completati.',
  ],
  'list.state': [
    'État des commandes',
    'Order status',
    'Bestellstatus',
    'Estado de los pedidos',
    'Stato degli ordini',
  ],
  'list.history': [
    'Historique',
    'History',
    'Verlauf',
    'Historial',
    'Cronologia',
  ],
  'list.emptyDone': [
    'Rien de terminé pour l’instant.',
    'Nothing completed yet.',
    'Noch nichts abgeschlossen.',
    'Nada terminado por ahora.',
    'Ancora nulla di completato.',
  ],
  'tile.explore': ['Explorer', 'Explore', 'Entdecken', 'Explorar', 'Esplora'],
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
    'Givaudan AI Challenge 2026 · données de démonstration',
    'Givaudan AI Challenge 2026 · demo data',
    'Givaudan AI Challenge 2026 · Demodaten',
    'Givaudan AI Challenge 2026 · datos de demostración',
    'Givaudan AI Challenge 2026 · dati dimostrativi',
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
  'country.DE': ['Allemagne', 'Germany', 'Deutschland', 'Alemania', 'Germania'],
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
  'st.sample.expedie': ['Expédié', 'Shipped', 'Versandt', 'Enviada', 'Spedito'],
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
  'short.transmise': ['Transmise', 'Sent', 'Übermittelt', 'Enviada', 'Inviata'],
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
  'trends.eyebrow': ['Tendances', 'Trends', 'Trends', 'Tendencias', 'Tendenze'],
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
  'need.examples': ['Exemples', 'Examples', 'Beispiele', 'Ejemplos', 'Esempi'],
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
  'attr.gourmand': ['Gourmandise', 'Indulgence', 'Genuss', 'Gula', 'Golosità'],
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
  'fiche.dosage': ['Dosage', 'Dosage', 'Dosierung', 'Dosificación', 'Dosaggio'],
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
    'Vous suivez l’expédition dans Mes commandes',
    'Track the shipment in My orders',
    'Verfolgen Sie den Versand unter „Meine Bestellungen“',
    'Siga el envío en Mis pedidos',
    'Segua la spedizione in I miei ordini',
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
    'Vous êtes prévenu dans Mes commandes.',
    'You’ll be notified in My orders.',
    'Sie werden unter „Meine Bestellungen“ benachrichtigt.',
    'Se le avisará en Mis pedidos.',
    'Sarà avvisato in I miei ordini.',
  ],
  'done.s1': [
    'Le laboratoire prépare votre échantillon',
    'The lab prepares your sample',
    'Das Labor bereitet Ihr Muster vor',
    'El laboratorio prepara su muestra',
    'Il laboratorio prepara il Suo campione',
  ],
  'done.s1s': [
    'Échantillon standard, sans frais.',
    'Standard sample, free of charge.',
    'Standardmuster, kostenlos.',
    'Muestra estándar, sin coste.',
    'Campione standard, gratuito.',
  ],
  'done.s2': [
    'Vous suivez chaque étape dans Mes commandes',
    'Follow every step in My orders',
    'Verfolgen Sie jeden Schritt unter „Meine Bestellungen“',
    'Siga cada paso en Mis pedidos',
    'Segua ogni passaggio in I miei ordini',
  ],
  'done.s2s': [
    'Préparation, expédition, réception.',
    'Preparation, shipping, receipt.',
    'Vorbereitung, Versand, Empfang.',
    'Preparación, envío, recepción.',
    'Preparazione, spedizione, ricezione.',
  ],
  'done.s3': [
    'Vous testez et donnez votre verdict',
    'You test it and give your verdict',
    'Sie testen und geben Ihr Urteil ab',
    'La prueba y da su veredicto',
    'Lo prova e dà il suo verdetto',
  ],
  'done.s3s': [
    '« Je valide », ou « À ajuster » : un expert reprend la main.',
    '“Approve”, or “Adjust”: an expert takes over.',
    '„Freigeben“ oder „Anpassen“: ein Experte übernimmt.',
    '«Lo valido» o «Ajustar»: un experto toma el relevo.',
    '«Approvo» o «Da modificare»: subentra un esperto.',
  ],
  'done.s4': [
    'Vous commandez en un clic',
    'You order in one click',
    'Sie bestellen mit einem Klick',
    'Hace su pedido en un clic',
    'Ordina con un clic',
  ],
  'done.s4s': [
    'Commande directe sous 5 000 € HT, accompagnée au-delà.',
    'Direct order under €5,000 excl. VAT, assisted above.',
    'Direktbestellung unter 5.000 € netto, darüber begleitet.',
    'Pedido directo por debajo de 5.000 € sin IVA, acompañado por encima.',
    'Ordine diretto sotto 5.000 € IVA esclusa, accompagnato oltre.',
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
  'sc.eyebrow': [
    'Validation olfactive',
    'Olfactory check',
    'Olfaktorische Prüfung',
    'Validación olfativa',
    'Validazione olfattiva',
  ],
  'sc.s1': [
    'Diffusion des molécules',
    'Molecules released',
    'Moleküle freigesetzt',
    'Difusión de moléculas',
    'Diffusione delle molecole',
  ],
  'sc.s2': [
    'Perception · bulbe olfactif',
    'Perception · olfactory bulb',
    'Wahrnehmung · Riechkolben',
    'Percepción · bulbo olfativo',
    'Percezione · bulbo olfattivo',
  ],
  'sc.s3': [
    'Profil aromatique validé',
    'Aroma profile confirmed',
    'Aromaprofil bestätigt',
    'Perfil aromático validado',
    'Profilo aromatico validato',
  ],
  'pair.added': [
    'Ajouté par vous',
    'Added by you',
    'Von Ihnen hinzugefügt',
    'Añadido por usted',
    'Aggiunto da lei',
  ],
  'pair.custom': [
    'Sur mesure',
    'Bespoke',
    'Maßgeschneidert',
    'A medida',
    'Su misura',
  ],
  'pair.customWhy': [
    'Hors catalogue : un expert confirme la faisabilité',
    'Off-catalogue: an expert confirms feasibility',
    'Außerhalb des Katalogs: ein Experte prüft die Machbarkeit',
    'Fuera de catálogo: un experto confirma la viabilidad',
    'Fuori catalogo: un esperto conferma la fattibilità',
  ],
  'pair.addedWhy': [
    'Votre choix, hors des accords suggérés',
    'Your pick, beyond the suggested pairings',
    'Ihre Wahl, außerhalb der Vorschläge',
    'Su elección, fuera de las sugerencias',
    'La sua scelta, oltre gli abbinamenti suggeriti',
  ],
  'pair.req': [
    'Notes sur mesure à étudier : {list}',
    'Bespoke notes to assess: {list}',
    'Maßgeschneiderte Noten zu prüfen: {list}',
    'Notas a medida por estudiar: {list}',
    'Note su misura da valutare: {list}',
  ],
  'mode.hPre': [
    'Gardez « {name} » tel quel, ou associez-lui d’autres notes.',
    'Keep “{name}” as is, or pair it with other notes.',
    'Behalten Sie „{name}“ so, oder kombinieren Sie weitere Noten.',
    'Mantenga «{name}» tal cual o combínelo con otras notas.',
    'Tenga «{name}» così, o lo abbini ad altre note.',
  ],
  'presel.k': [
    'Déjà compris',
    'Already understood',
    'Bereits verstanden',
    'Ya entendido',
    'Già capito',
  ],
  'presel.rm': [
    'Retirer {name} et choisir une autre saveur',
    'Remove {name} and pick another flavour',
    '{name} entfernen und ein anderes Aroma wählen',
    'Quitar {name} y elegir otro sabor',
    'Togliere {name} e scegliere un altro gusto',
  ],
  'presel.none': [
    'Aucune saveur retenue : vous choisirez à l’étape suivante',
    'No flavour kept: you will choose next',
    'Kein Aroma gewählt: Sie wählen im nächsten Schritt',
    'Ningún sabor retenido: elegirá en el siguiente paso',
    'Nessun gusto scelto: sceglierà al passo successivo',
  ],
  'uni.t': [
    'Pour quel univers produit ?',
    'For which product category?',
    'Für welche Produktkategorie?',
    '¿Para qué categoría de producto?',
    'Per quale categoria di prodotto?',
  ],
  'uni.h': [
    'Votre arôme ira dans quoi ? Les questions, les accords et les références s’adaptent.',
    'What will your flavour go into? Questions, pairings and references adapt.',
    'Wofür ist Ihr Aroma? Fragen, Kombinationen und Referenzen passen sich an.',
    '¿En qué irá su aroma? Las preguntas, combinaciones y referencias se adaptan.',
    'In cosa andrà il suo aroma? Domande, abbinamenti e referenze si adattano.',
  ],
  'uni.boissons': ['Boissons', 'Beverages', 'Getränke', 'Bebidas', 'Bevande'],
  'uni.boissons.s': [
    'Eaux, sodas, thés, boissons fonctionnelles',
    'Waters, sodas, teas, functional drinks',
    'Wasser, Limonaden, Tees, Funktionsgetränke',
    'Aguas, refrescos, tés, bebidas funcionales',
    'Acque, bibite, tè, bevande funzionali',
  ],
  'uni.laitier': [
    'Produits laitiers & desserts',
    'Dairy & desserts',
    'Milchprodukte & Desserts',
    'Lácteos y postres',
    'Latticini e dessert',
  ],
  'uni.laitier.s': [
    'Yaourts, desserts, glaces, végétal',
    'Yoghurts, desserts, ice cream, plant-based',
    'Joghurts, Desserts, Eis, pflanzlich',
    'Yogures, postres, helados, vegetal',
    'Yogurt, dessert, gelati, vegetale',
  ],
  'uni.nutrition': [
    'Nutrition & sport',
    'Nutrition & sport',
    'Ernährung & Sport',
    'Nutrición y deporte',
    'Nutrizione e sport',
  ],
  'uni.nutrition.s': [
    'Protéines, énergie, compléments',
    'Protein, energy, supplements',
    'Protein, Energie, Ergänzungen',
    'Proteínas, energía, complementos',
    'Proteine, energia, integratori',
  ],
  'uni.confiserie': [
    'Confiserie & biscuiterie',
    'Confectionery & bakery',
    'Süßwaren & Backwaren',
    'Confitería y galletería',
    'Dolciumi e prodotti da forno',
  ],
  'uni.confiserie.s': [
    'Bonbons, chocolat, biscuits, gâteaux',
    'Sweets, chocolate, biscuits, cakes',
    'Bonbons, Schokolade, Kekse, Kuchen',
    'Caramelos, chocolate, galletas, pasteles',
    'Caramelle, cioccolato, biscotti, torte',
  ],
  'uni.sale': [
    'Salé & culinaire',
    'Savoury & culinary',
    'Herzhaft & Kulinarik',
    'Salado y culinario',
    'Salato e culinario',
  ],
  'uni.sale.s': [
    'Snacks, sauces, plats cuisinés',
    'Snacks, sauces, ready meals',
    'Snacks, Saucen, Fertiggerichte',
    'Snacks, salsas, platos preparados',
    'Snack, salse, piatti pronti',
  ],
  'uni.in.boissons': [
    'en boisson',
    'in beverages',
    'in Getränken',
    'en bebidas',
    'nelle bevande',
  ],
  'uni.in.laitier': [
    'en produit laitier',
    'in dairy',
    'in Milchprodukten',
    'en lácteos',
    'nei latticini',
  ],
  'uni.in.nutrition': [
    'en nutrition',
    'in nutrition',
    'in der Ernährung',
    'en nutrición',
    'nella nutrizione',
  ],
  'uni.in.confiserie': [
    'en confiserie',
    'in confectionery',
    'in Süßwaren',
    'en confitería',
    'nei dolciumi',
  ],
  'uni.in.sale': [
    'en culinaire',
    'in savoury food',
    'in der Kulinarik',
    'en culinario',
    'nel salato',
  ],
  'fmt.t': [
    'Sous quelle forme voulez-vous l’arôme ?',
    'In which form do you want the flavour?',
    'In welcher Form möchten Sie das Aroma?',
    '¿En qué forma quiere el aroma?',
    'In quale forma desidera l’aroma?',
  ],
  'fmt.h': [
    'Le choix dépend de votre procédé de fabrication.',
    'It depends on your manufacturing process.',
    'Das hängt von Ihrem Herstellungsprozess ab.',
    'Depende de su proceso de fabricación.',
    'Dipende dal suo processo di produzione.',
  ],
  'fmt.poudre': [
    'Arôme en poudre',
    'Powder flavour',
    'Aroma in Pulverform',
    'Aroma en polvo',
    'Aroma in polvere',
  ],
  'fmt.poudre.s': [
    'Mélanges secs, enrobages, pâtes',
    'Dry blends, coatings, doughs',
    'Trockenmischungen, Überzüge, Teige',
    'Mezclas secas, recubrimientos, masas',
    'Miscele secche, coperture, impasti',
  ],
  'fmt.liquide': [
    'Arôme liquide',
    'Liquid flavour',
    'Flüssiges Aroma',
    'Aroma líquido',
    'Aroma liquido',
  ],
  'fmt.liquide.s': [
    'Masses, sirops, sauces, cuissons',
    'Masses, syrups, sauces, cooking',
    'Massen, Sirupe, Saucen, Garen',
    'Masas, jarabes, salsas, cocción',
    'Masse, sciroppi, salse, cotture',
  ],
  'fmt.miss': [
    'Arôme en poudre ou liquide',
    'Powder or liquid flavour',
    'Pulver- oder Flüssigaroma',
    'Aroma en polvo o líquido',
    'Aroma in polvere o liquido',
  ],
  'pair.helpU': [
    'Des accords éprouvés {u}. Choisissez celui qui vous parle.',
    'Proven pairings {u}. Pick the one you like.',
    'Bewährte Kombinationen {u}. Wählen Sie Ihre.',
    'Combinaciones probadas {u}. Elija la que le guste.',
    'Abbinamenti collaudati {u}. Scelga quello che preferisce.',
  ],
  'px.yaourt': [
    'Yaourt & dessert lacté',
    'Yoghurt & dairy dessert',
    'Joghurt & Milchdessert',
    'Yogur y postre lácteo',
    'Yogurt e dessert al latte',
  ],
  'px.glace': [
    'Glace & sorbet',
    'Ice cream & sorbet',
    'Eis & Sorbet',
    'Helado y sorbete',
    'Gelato e sorbetto',
  ],
  'px.barre': [
    'Barre protéinée',
    'Protein bar',
    'Proteinriegel',
    'Barrita proteica',
    'Barretta proteica',
  ],
  'px.gummies': [
    'Gummies & compléments',
    'Gummies & supplements',
    'Gummies & Ergänzungen',
    'Gominolas y complementos',
    'Gummies e integratori',
  ],
  'px.bonbons': [
    'Bonbons & gommes',
    'Sweets & gums',
    'Bonbons & Fruchtgummi',
    'Caramelos y gominolas',
    'Caramelle e gommose',
  ],
  'px.chocolat': [
    'Chocolat & confiserie',
    'Chocolate & confectionery',
    'Schokolade & Konfekt',
    'Chocolate y confitería',
    'Cioccolato e confetteria',
  ],
  'px.biscuits': [
    'Biscuits & gâteaux',
    'Biscuits & cakes',
    'Kekse & Kuchen',
    'Galletas y pasteles',
    'Biscotti e torte',
  ],
  'px.gum': [
    'Chewing-gum',
    'Chewing gum',
    'Kaugummi',
    'Chicle',
    'Gomma da masticare',
  ],
  'px.snacks': [
    'Chips & snacks',
    'Crisps & snacks',
    'Chips & Snacks',
    'Patatas fritas y snacks',
    'Patatine e snack',
  ],
  'px.sauces': [
    'Sauces & assaisonnements',
    'Sauces & seasonings',
    'Saucen & Würzmittel',
    'Salsas y condimentos',
    'Salse e condimenti',
  ],
  'px.plats': [
    'Plats cuisinés',
    'Ready meals',
    'Fertiggerichte',
    'Platos preparados',
    'Piatti pronti',
  ],
  'sc.ok': [
    'Échantillon validé',
    'Sample confirmed',
    'Muster bestätigt',
    'Muestra validada',
    'Campione validato',
  ],
  'sc.okSub': [
    '{name} part au laboratoire',
    '{name} is on its way to the lab',
    '{name} geht ins Labor',
    '{name} va al laboratorio',
    '{name} va in laboratorio',
  ],
  'conf.mt': [
    '{notes} : on garde cet accord ?',
    '{notes}: keep this pairing?',
    '{notes}: diese Kombination behalten?',
    '{notes}: ¿mantenemos esta combinación?',
    '{notes}: teniamo questo abbinamento?',
  ],
  'conf.mh': [
    'J’ai compris ces saveurs dans votre demande. Retirez-en une avec la croix, gardez l’accord ou partez sur une seule saveur.',
    'I understood these flavours in your request. Remove one with the cross, keep the pairing, or go with a single flavour.',
    'Diese Aromen habe ich in Ihrer Anfrage erkannt. Entfernen Sie eines mit dem Kreuz, behalten Sie die Kombination oder wählen Sie ein einzelnes Aroma.',
    'Entendí estos sabores en su solicitud. Quite uno con la cruz, mantenga la combinación o elija un solo sabor.',
    'Ho capito questi gusti nella Sua richiesta. Ne tolga uno con la croce, tenga l’abbinamento o scelga un solo gusto.',
  ],
  'conf.ma': [
    'Accord {notes}',
    'Pairing {notes}',
    'Kombination {notes}',
    'Combinación {notes}',
    'Abbinamento {notes}',
  ],
  'conf.mas': [
    'Je garde ces saveurs ensemble',
    'I keep these flavours together',
    'Ich behalte diese Aromen zusammen',
    'Mantengo estos sabores juntos',
    'Tengo questi gusti insieme',
  ],
  'conf.mus': [
    'Je garde une seule saveur',
    'I keep a single flavour',
    'Ich behalte ein einzelnes Aroma',
    'Me quedo con un solo sabor',
    'Tengo un solo gusto',
  ],
  'presel.rm1': [
    'Retirer {name}',
    'Remove {name}',
    '{name} entfernen',
    'Quitar {name}',
    'Togliere {name}',
  ],
  'conf.t': [
    '{note} seule, ou en accord ?',
    '{note} alone, or in a pairing?',
    '{note} pur oder in Kombination?',
    '¿{note} sola o en combinación?',
    '{note} da sola o in abbinamento?',
  ],
  'conf.h': [
    'J’ai compris {note}. Vous pouvez la garder seule ou lui associer jusqu’à deux arômes complémentaires.',
    'I understood {note}. Keep it alone or pair it with up to two complementary flavours.',
    'Ich habe {note} verstanden. Behalten Sie es allein oder kombinieren Sie es mit bis zu zwei ergänzenden Aromen.',
    'Entendí {note}. Puede dejarla sola o combinarla con hasta dos sabores complementarios.',
    'Ho capito {note}. Può tenerla da sola o abbinarla a un massimo di due gusti complementari.',
  ],
  'conf.u': [
    '{note} seule',
    '{note} alone',
    'Nur {note}',
    'Solo {note}',
    'Solo {note}',
  ],
  'conf.us': [
    'Je confirme cette saveur',
    'I confirm this flavour',
    'Ich bestätige dieses Aroma',
    'Confirmo este sabor',
    'Confermo questo gusto',
  ],
  'conf.a': [
    '{note} + d’autres saveurs',
    '{note} + other flavours',
    '{note} + weitere Aromen',
    '{note} + otros sabores',
    '{note} + altri gusti',
  ],
  'conf.as': [
    'J’ajoute un ou deux arômes complémentaires',
    'I add one or two complementary flavours',
    'Ich füge ein oder zwei ergänzende Aromen hinzu',
    'Añado uno o dos sabores complementarios',
    'Aggiungo uno o due gusti complementari',
  ],
  'acct.out': [
    'Se déconnecter',
    'Sign out',
    'Abmelden',
    'Cerrar sesión',
    'Esci',
  ],
  'acct.in': [
    'Se connecter',
    'Sign in',
    'Anmelden',
    'Iniciar sesión',
    'Accedi',
  ],
  'acct.guest': ['Invité', 'Guest', 'Gast', 'Invitado', 'Ospite'],
  'acct.guestSub': [
    'Non connecté',
    'Not signed in',
    'Nicht angemeldet',
    'Sin sesión',
    'Non connesso',
  ],
  'acct.as': [
    'Continuer en tant que',
    'Continue as',
    'Weiter als',
    'Continuar como',
    'Continua come',
  ],
  'acct.menu': ['Compte', 'Account', 'Konto', 'Cuenta', 'Account'],
  'acct.demo': [
    'Compte de démonstration',
    'Demo account',
    'Demo-Konto',
    'Cuenta de demostración',
    'Account dimostrativo',
  ],
  'acct.bye': [
    'Vous êtes déconnecté',
    'You are signed out',
    'Sie sind abgemeldet',
    'Ha cerrado sesión',
    'È disconnesso',
  ],
  'acct.hello': [
    'Bon retour, {name}',
    'Welcome back, {name}',
    'Willkommen zurück, {name}',
    'Bienvenido de nuevo, {name}',
    'Bentornato, {name}',
  ],
  'acct.signing': [
    'Connexion…',
    'Signing in…',
    'Anmeldung…',
    'Conectando…',
    'Accesso…',
  ],
  'home.eyebrowGuest': [
    'Bienvenue · espace client Nota',
    'Welcome · Nota client space',
    'Willkommen · Nota Kundenbereich',
    'Bienvenido · espacio cliente Nota',
    'Benvenuto · area clienti Nota',
  ],
  'sc.meter': [
    'molécules perçues',
    'molecules perceived',
    'Moleküle wahrgenommen',
    'moléculas percibidas',
    'molecole percepite',
  ],
  'sc.aria': [
    'Une personne respire l’arôme retenu',
    'A person breathes in the chosen flavour',
    'Eine Person riecht am gewählten Aroma',
    'Una persona huele el aroma elegido',
    'Una persona respira l’aroma scelto',
  ],
  'pair.bar': [
    'Votre accord',
    'Your pairing',
    'Ihre Kombination',
    'Su combinación',
    'Il suo abbinamento',
  ],
  'pair.hint': [
    'Combinez autant de notes que vous voulez',
    'Combine as many notes as you like',
    'Kombinieren Sie beliebig viele Noten',
    'Combine tantas notas como quiera',
    'Combini tutte le note che vuole',
  ],
  'pair.go': [
    'Valider l’accord',
    'Confirm the pairing',
    'Kombination bestätigen',
    'Validar la combinación',
    'Conferma l’abbinamento',
  ],
  'pair.none': [
    'Choisissez une ou plusieurs notes',
    'Choose one or more notes',
    'Wählen Sie eine oder mehrere Noten',
    'Elija una o varias notas',
    'Scelga una o più note',
  ],
  'pair.rm': [
    'Retirer {name}',
    'Remove {name}',
    '{name} entfernen',
    'Quitar {name}',
    'Togliere {name}',
  ],
  /* V5.2 — Studio d'accord (dosing an accord of N notes) */
  'studio.open': [
    'Doser l’accord',
    'Fine-tune the blend',
    'Mischung dosieren',
    'Ajustar la mezcla',
    'Dosare la miscela',
  ],
  'studio.openShort': ['Doser', 'Fine-tune', 'Dosieren', 'Ajustar', 'Dosare'],
  'studio.openFocus': [
    'Doser {name} dans l’accord',
    'Fine-tune {name} in the blend',
    '{name} in der Mischung dosieren',
    'Ajustar {name} en la mezcla',
    'Dosare {name} nella miscela',
  ],
  'studio.barSet': [
    'Dosage réglé dans le studio',
    'Blend set in the studio',
    'Dosierung im Studio eingestellt',
    'Dosificación ajustada en el estudio',
    'Dosaggio impostato nello studio',
  ],
  'studio.k': [
    'Studio d’accord',
    'Blend studio',
    'Mischstudio',
    'Estudio de mezcla',
    'Studio della miscela',
  ],
  'studio.indic': [
    'Indicatif',
    'Indicative',
    'Richtwerte',
    'Indicativo',
    'Indicativo',
  ],
  'studio.demo1': [
    'Simulation indicative',
    'Indicative simulation',
    'Richtwert-Simulation',
    'Simulación indicativa',
    'Simulazione indicativa',
  ],
  'studio.demo2': [
    'Données de démonstration',
    'Demo data',
    'Demodaten',
    'Datos de demostración',
    'Dati dimostrativi',
  ],
  'studio.app': [
    'Application',
    'Application',
    'Anwendung',
    'Aplicación',
    'Applicazione',
  ],
  'studio.app.eau': ['Eau', 'Water', 'Wasser', 'Agua', 'Acqua'],
  'studio.app.soda': ['Soda', 'Soda', 'Softdrink', 'Refresco', 'Bibita'],
  'studio.app.lacte': ['Lacté', 'Dairy', 'Milch', 'Lácteo', 'Latte'],
  'studio.app.poudre': ['Poudre', 'Powder', 'Pulver', 'Polvo', 'Polvere'],
  'studio.split': [
    'Répartition',
    'Split',
    'Verteilung',
    'Reparto',
    'Ripartizione',
  ],
  'studio.splitHint': [
    'Faites glisser les curseurs pour doser chaque note',
    'Drag the handles to dose each note',
    'Ziehen Sie die Regler, um jede Note zu dosieren',
    'Arrastre los cursores para dosificar cada nota',
    'Trascini i cursori per dosare ogni nota',
  ],
  'studio.divider': [
    'Partage entre {a} et {b}',
    'Split between {a} and {b}',
    'Verteilung zwischen {a} und {b}',
    'Reparto entre {a} y {b}',
    'Ripartizione tra {a} e {b}',
  ],
  'studio.base': [
    'Note de base',
    'Base note',
    'Basisnote',
    'Nota base',
    'Nota base',
  ],
  'studio.less': [
    'Moins de {name}',
    'Less {name}',
    'Weniger {name}',
    'Menos {name}',
    'Meno {name}',
  ],
  'studio.more': [
    'Plus de {name}',
    'More {name}',
    'Mehr {name}',
    'Más {name}',
    'Più {name}',
  ],
  'studio.focusOn': [
    'Mettre en avant {name}',
    'Highlight {name}',
    '{name} hervorheben',
    'Destacar {name}',
    'Evidenziare {name}',
  ],
  'studio.presets': [
    'Préréglages',
    'Presets',
    'Voreinstellungen',
    'Ajustes rápidos',
    'Preimpostazioni',
  ],
  'studio.p.balanced': [
    'Équilibré',
    'Balanced',
    'Ausgewogen',
    'Equilibrado',
    'Equilibrato',
  ],
  'studio.p.base': [
    'Base dominante',
    'Base-led',
    'Basis betont',
    'Base dominante',
    'Base dominante',
  ],
  'studio.p.bold': ['Audacieux', 'Bold', 'Mutig', 'Atrevido', 'Audace'],
  'studio.custom': [
    'Personnalisé',
    'Custom',
    'Individuell',
    'Personalizado',
    'Personalizzato',
  ],
  'studio.harmony': ['Harmonie', 'Harmony', 'Harmonie', 'Armonía', 'Armonia'],
  'studio.h.great': [
    'Très harmonieux',
    'Very harmonious',
    'Sehr harmonisch',
    'Muy armonioso',
    'Molto armonioso',
  ],
  'studio.h.good': [
    'Harmonieux',
    'Harmonious',
    'Harmonisch',
    'Armonioso',
    'Armonioso',
  ],
  'studio.h.bold': [
    'Contrasté',
    'Contrasting',
    'Kontrastreich',
    'Contrastado',
    'Contrastato',
  ],
  'studio.h.risky': [
    'Audacieux, à tester',
    'Daring, worth testing',
    'Gewagt, zu testen',
    'Atrevido, por probar',
    'Audace, da provare',
  ],
  'studio.ring': [
    'Harmonie {n} sur 100',
    'Harmony {n} out of 100',
    'Harmonie {n} von 100',
    'Armonía {n} sobre 100',
    'Armonia {n} su 100',
  ],
  'studio.dose': [
    'Dosage conseillé',
    'Suggested dosage',
    'Empfohlene Dosierung',
    'Dosis aconsejada',
    'Dosaggio consigliato',
  ],
  'studio.dose.l': [
    '≈ {g} par litre de boisson',
    '≈ {g} per litre of drink',
    '≈ {g} pro Liter Getränk',
    '≈ {g} por litro de bebida',
    '≈ {g} per litro di bevanda',
  ],
  'studio.dose.kg': [
    '≈ {g} par kg de poudre',
    '≈ {g} per kg of powder',
    '≈ {g} pro kg Pulver',
    '≈ {g} por kg de polvo',
    '≈ {g} per kg di polvere',
  ],
  'studio.price': [
    'Prix indicatif du mélange',
    'Indicative blend price',
    'Richtpreis der Mischung',
    'Precio indicativo de la mezcla',
    'Prezzo indicativo della miscela',
  ],
  'studio.price.l': [
    'soit ≈ {eur} par litre',
    'i.e. ≈ {eur} per litre',
    'also ≈ {eur} pro Liter',
    'o sea ≈ {eur} por litro',
    'cioè ≈ {eur} al litro',
  ],
  'studio.price.kg': [
    'soit ≈ {eur} par kg de poudre',
    'i.e. ≈ {eur} per kg of powder',
    'also ≈ {eur} pro kg Pulver',
    'o sea ≈ {eur} por kg de polvo',
    'cioè ≈ {eur} per kg di polvere',
  ],
  'studio.refs': [
    'Références compatibles',
    'Compatible flavours',
    'Passende Aromen',
    'Aromas compatibles',
    'Aromi compatibili',
  ],
  'studio.refs.top': [
    'En tête : {name}',
    'Top match: {name}',
    'Top-Treffer: {name}',
    'En cabeza: {name}',
    'In testa: {name}',
  ],
  'studio.refs.none': [
    'Un expert affinera la formule',
    'An expert will refine the formula',
    'Ein Experte verfeinert die Rezeptur',
    'Un experto afinará la fórmula',
    'Un esperto affinerà la formula',
  ],
  'studio.read1': [
    'Plutôt {a}',
    'Mostly {a}',
    'Eher {a}',
    'Más bien {a}',
    'Piuttosto {a}',
  ],
  'studio.read2': [
    'Plutôt {a} et {b}',
    'Mostly {a} and {b}',
    'Eher {a} und {b}',
    'Más bien {a} y {b}',
    'Piuttosto {a} e {b}',
  ],
  'studio.adj.fruite': ['fruité', 'fruity', 'fruchtig', 'afrutado', 'fruttato'],
  'studio.adj.sucre': ['sucré', 'sweet', 'süß', 'dulce', 'dolce'],
  'studio.adj.gourmand': [
    'gourmand',
    'indulgent',
    'genussvoll',
    'goloso',
    'goloso',
  ],
  'studio.adj.intensite': [
    'intense',
    'intense',
    'intensiv',
    'intenso',
    'intenso',
  ],
  'studio.adj.acidite': ['acidulé', 'tangy', 'säuerlich', 'ácido', 'acidulo'],
  'studio.adj.fraicheur': ['frais', 'fresh', 'frisch', 'fresco', 'fresco'],
  'studio.dragHint': [
    'Faites glisser les curseurs pour doser chaque note',
    'Drag the handles to dose each note',
    'Ziehen Sie die Regler, um jede Note zu dosieren',
    'Arrastre los cursores para dosificar cada nota',
    'Trascini i cursori per dosare ogni nota',
  ],
  'studio.profile': [
    'Profil aromatique',
    'Flavour profile',
    'Aromaprofil',
    'Perfil aromático',
    'Profilo aromatico',
  ],
  'studio.radar': [
    'Profil aromatique du mélange : {list}',
    'Flavour profile of the blend: {list}',
    'Aromaprofil der Mischung: {list}',
    'Perfil aromático de la mezcla: {list}',
    'Profilo aromatico della miscela: {list}',
  ],
  'studio.blend': [
    'Votre mélange',
    'Your blend',
    'Ihre Mischung',
    'Su mezcla',
    'La Sua miscela',
  ],
  'studio.closest': [
    'Plus proche au catalogue',
    'Closest in the catalogue',
    'Am nächsten im Katalog',
    'Lo más cercano del catálogo',
    'Il più vicino a catalogo',
  ],
  'studio.alone': [
    '{name}, note seule',
    '{name} on its own',
    '{name} allein',
    '{name}, nota sola',
    '{name}, nota singola',
  ],
  'studio.compat': [
    'Compatibilité',
    'Compatibility',
    'Verträglichkeit',
    'Compatibilidad',
    'Compatibilità',
  ],
  'studio.src.catalog': [
    'Au catalogue',
    'In the catalogue',
    'Im Katalog',
    'En catálogo',
    'A catalogo',
  ],
  'studio.src.family': [
    'Familles',
    'Families',
    'Familien',
    'Familias',
    'Famiglie',
  ],
  'studio.why.catalog': [
    'Déjà associées dans {ref}',
    'Already paired in {ref}',
    'Bereits kombiniert in {ref}',
    'Ya combinadas en {ref}',
    'Già abbinate in {ref}',
  ],
  'studio.why.same': [
    'Même famille : elles se fondent',
    'Same family: they merge',
    'Gleiche Familie: sie verschmelzen',
    'Misma familia: se funden',
    'Stessa famiglia: si fondono',
  ],
  'studio.why.comp': [
    'Familles complémentaires',
    'Complementary families',
    'Sich ergänzende Familien',
    'Familias complementarias',
    'Famiglie complementari',
  ],
  'studio.why.far': [
    'Contraste marqué, à doser finement',
    'Strong contrast, dose it lightly',
    'Starker Kontrast, fein dosieren',
    'Contraste marcado, dosificar con cuidado',
    'Contrasto marcato, da dosare con cura',
  ],
  'studio.tip.ok': [
    'Répartition conseillée pour cet accord',
    'Suggested split for this blend',
    'Empfohlene Verteilung für diese Mischung',
    'Reparto aconsejado para esta mezcla',
    'Ripartizione consigliata per questa miscela',
  ],
  'studio.tip.gain': [
    'L’équilibre conseillé gagne {n} points d’harmonie',
    'The suggested balance gains {n} harmony points',
    'Die empfohlene Balance bringt {n} Harmoniepunkte',
    'El equilibrio aconsejado gana {n} puntos de armonía',
    'L’equilibrio consigliato guadagna {n} punti di armonia',
  ],
  'studio.tip.trace': [
    '{name} à {pct} : à peine perceptible',
    '{name} at {pct}: barely noticeable',
    '{name} bei {pct}: kaum wahrnehmbar',
    '{name} al {pct}: apenas perceptible',
    '{name} al {pct}: appena percettibile',
  ],
  'studio.tip.base': [
    '{name} ne domine plus : l’accord change de caractère',
    '{name} no longer leads: the blend changes character',
    '{name} dominiert nicht mehr: die Mischung ändert ihren Charakter',
    '{name} ya no domina: la mezcla cambia de carácter',
    '{name} non domina più: la miscela cambia carattere',
  ],
  'studio.apply': ['Appliquer', 'Apply', 'Anwenden', 'Aplicar', 'Applica'],
  'studio.back': [
    'Retour à l’orbite',
    'Back to the orbit',
    'Zurück zum Orbit',
    'Volver a la órbita',
    'Torna all’orbita',
  ],
  'studio.go': [
    'Valider ce dosage',
    'Confirm this blend',
    'Diese Dosierung bestätigen',
    'Validar esta dosificación',
    'Conferma questo dosaggio',
  ],
  'studio.how': [
    'Comment c’est calculé',
    'How it’s calculated',
    'So wird gerechnet',
    'Cómo se calcula',
    'Come viene calcolato',
  ],
  'studio.method': [
    'Harmonie : accords recommandés en boisson (classique, fraîcheur, gourmand, tendance), associations déjà présentes au catalogue et affinités de familles, pondérés par la répartition. Dosage et prix : moyennes des références de démonstration qui contiennent ces notes, pour l’application choisie, +3 % d’assemblage par note au-delà de deux. Un aromaticien Givaudan confirme la formule.',
    'Harmony: recommended beverage pairings (classic, freshness, indulgent, trending), pairings already in the catalogue and family affinities, weighted by the split. Dosage and price: averages of the demo flavours containing these notes, for the chosen application, +3% blending per note beyond two. A Givaudan flavourist confirms the formula.',
    'Harmonie: empfohlene Getränke-Kombinationen (klassisch, Frische, genussvoll, Trend), bereits im Katalog kombinierte Noten und Familienaffinitäten, gewichtet nach der Verteilung. Dosierung und Preis: Mittelwerte der Demo-Aromen mit diesen Noten für die gewählte Anwendung, +3 % Mischaufwand je Note über zwei. Ein Givaudan-Flavorist bestätigt die Rezeptur.',
    'Armonía: combinaciones recomendadas para bebidas (clásica, frescor, golosa, tendencia), combinaciones ya presentes en el catálogo y afinidades de familia, ponderadas por el reparto. Dosis y precio: medias de los aromas de demostración que contienen estas notas, para la aplicación elegida, +3 % de mezcla por nota más allá de dos. Un aromista de Givaudan confirma la fórmula.',
    'Armonia: abbinamenti consigliati per bevande (classico, freschezza, goloso, tendenza), abbinamenti già presenti a catalogo e affinità di famiglia, ponderati per la ripartizione. Dosaggio e prezzo: medie degli aromi dimostrativi che contengono queste note, per l’applicazione scelta, +3% di miscelazione per ogni nota oltre la seconda. Un aromatiere Givaudan conferma la formula.',
  ],
  'studio.live': [
    'Harmonie {h} sur 100 · dosage {d} · {p}',
    'Harmony {h} out of 100 · dosage {d} · {p}',
    'Harmonie {h} von 100 · Dosierung {d} · {p}',
    'Armonía {h} sobre 100 · dosis {d} · {p}',
    'Armonia {h} su 100 · dosaggio {d} · {p}',
  ],
  'split.req': [
    'Répartition souhaitée (indicative) : {list}',
    'Preferred split (indicative): {list}',
    'Gewünschte Verteilung (Richtwert): {list}',
    'Reparto deseado (indicativo): {list}',
    'Ripartizione desiderata (indicativa): {list}',
  ],
  'split.tip': [
    'Répartition réglée dans le studio d’accord, jointe à votre demande (indicative)',
    'Split set in the blend studio, attached to your request (indicative)',
    'Im Mischstudio eingestellte Verteilung, Ihrer Anfrage beigefügt (Richtwert)',
    'Reparto ajustado en el estudio de mezcla, adjunto a su solicitud (indicativo)',
    'Ripartizione impostata nello studio della miscela, allegata alla Sua richiesta (indicativa)',
  ],
  'side.close': [
    'Masquer le menu',
    'Hide the menu',
    'Menü ausblenden',
    'Ocultar el menú',
    'Nascondi il menu',
  ],
  'side.open': [
    'Afficher le menu',
    'Show the menu',
    'Menü einblenden',
    'Mostrar el menú',
    'Mostra il menu',
  ],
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
  var l = I18N && typeof I18N.lang === 'string' ? I18N.lang : regionObj().lang;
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
  clock: 'M10 17.2a7.2 7.2 0 1 0 0-14.4 7.2 7.2 0 0 0 0 14.4zM10 6v4.2l2.8 1.7',
  forward: 'M4.5 5.5 10 10l-5.5 4.5zM10.5 5.5 16 10l-5.5 4.5z',
  bolt: 'M11 2.8 4.8 11h4.4L8.6 17.2 15.2 9h-4.6z',
  team: 'M7.4 9.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM2.8 16c.4-2.3 2.2-3.8 4.6-3.8s4.2 1.5 4.6 3.8M13 9.4a2.3 2.3 0 1 0-.8-4.5M14 12.3c1.7.3 2.9 1.6 3.2 3.5',
  search: 'M9 15.2a6.2 6.2 0 1 0 0-12.4 6.2 6.2 0 0 0 0 12.4zM13.5 13.5 17 17',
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
  listTab: 'active',
  requestId: null,
  orderId: null,
  orderForm: null,
  done: null, // payload of the confirmation screens
  expertReason: null,
  seed: null, // text handed to the next composer (Ajuster, Inspirations, edit)
};

/* V5 — demo account: Julien can sign out (his history disappears from the client view) and sign back in */
var GUEST_KEY = 'nota.v5.guest';
function isGuest() {
  return guestSince > 0;
}
function account() {
  return isGuest() ? {} : Store.account || {};
}
function sinceGuest(list) {
  if (!isGuest()) return list;
  return list.filter(function (x) {
    var c = asDate(createdAt(x));
    return c && c.getTime() >= guestSince;
  });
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
    }) ||
    (id && typeof E.getRef === 'function'
      ? safe(function () {
          return E.getRef(id);
        }, null)
      : null) ||
    null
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
  return sinceGuest(
    safe(function () {
      return Store.requests();
    }, []) || [],
  );
}
function orders() {
  return sinceGuest(
    safe(function () {
      return Store.orders();
    }, []) || [],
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
/* V5 — every catalogue reference carries a signature name, like a flavour house would give it; the composition
   (« fraise · basilic ») stays visible beside it */
var SIGNATURE = {
  'SYN-FR-101': 'Velours Rouge',
  'SYN-FR-102': 'Rouge Vif',
  'SYN-FR-103': 'Fraise Guimauve',
  'SYN-FR-111': 'Framboise Rosée',
  'SYN-FR-112': 'Fraise des bois',
  'SYN-FR-113': 'Griotte Noire',
  'SYN-AG-201': 'Zeste Lumière',
  'SYN-AG-202': 'Orange Soleil',
  'SYN-AG-203': 'Agrumes Éclat',
  'SYN-AG-211': 'Citron de Sicile',
  'SYN-AG-212': 'Yuzu Céleste',
  'SYN-AG-213': 'Orange Pop',
  'SYN-VA-301': 'Bourbon Doré',
  'SYN-VA-302': 'Vanille Nuage',
  'SYN-VA-303': 'Gousse Noire',
  'SYN-VA-311': 'Crème Vanillée',
  'SYN-VA-312': 'Lait de Vanille',
  'SYN-VA-313': 'Vanille Fleurie',
  'SYN-CH-401': 'Cacao Profond',
  'SYN-CH-402': 'Chocolat Caresse',
  'SYN-CH-403': 'Praline Noire',
  'SYN-CH-411': 'Fève Pure',
  'SYN-CH-412': 'Chocolat Velours',
  'SYN-CH-413': 'Cacao Noisetier',
  'SYN-TR-501': 'Soleil Tropical',
  'SYN-TR-502': 'Paradis Coco',
  'SYN-TR-503': 'Passion Ardente',
  'SYN-TR-511': 'Mangue Dorée',
  'SYN-TR-512': 'Litchi Impérial',
  'SYN-TR-513': 'Punch des Îles',
  'SYN-VE-601': 'Pomme Cristal',
  'SYN-VE-602': 'Verger d’Été',
  'SYN-VE-611': 'Pêche de Vigne',
  'SYN-VE-612': 'Verger Sureau',
  'SYN-VE-613': 'Pomme Perlée',
  'SYN-CC-701': 'Arabica Noir',
  'SYN-CC-702': 'Caramel Breton',
  'SYN-CC-703': 'Ambre Caramel',
  'SYN-CC-711': 'Latte Soyeux',
  'SYN-CC-712': 'Toffee Ambré',
  'SYN-CC-713': 'Cold Brew Nocturne',
  'SYN-MP-801': 'Menthe Fraîcheur',
  'SYN-MP-802': 'Menthe Polaire',
  'SYN-MP-803': 'Verveine Sereine',
  'SYN-MP-811': 'Jardin d’Herbes',
  'SYN-MP-812': 'Hibiscus Rubis',
  'SYN-MP-813': 'Givre Mentholé',
  'SYN-FR-121': 'Fraise Botanique',
  'SYN-FR-122': 'Fraise Velours',
  'SYN-FR-123': 'Framboise Pétale',
  'SYN-FR-124': 'Cassis Violine',
  'SYN-FR-125': 'Fraise Printanière',
  'SYN-AG-221': 'Éclat Gingembre',
  'SYN-AG-222': 'Mojito Frais',
  'SYN-AG-223': 'Yuzu Zen',
  'SYN-VE-621': 'Pêche Jardin de Thé',
  'SYN-VE-622': 'Pomme d’Automne',
  'SYN-CC-721': 'Caramel Macchiato',
  'SYN-CC-722': 'Noisette Barista',
  'SYN-TR-522': 'Brise des Îles',
  'SYN-TR-523': 'Mangue Épicée',
  'SYN-VA-304': 'Vanille Plume',
  'SYN-VA-305': 'Vanille de Madagascar',
  'SYN-FR-104': 'Rouge Intense',
  'SYN-FR-105': 'Rouge Aérien',
};
function sig(r) {
  return (
    (r && SIGNATURE[r.id]) ||
    (r && r.accord && r.accordName ? r.accordName + ' · ' + r.name : '') ||
    (r && r.name) ||
    ''
  );
}
function compo(r) {
  var ids = (r && r.noteIds) || [];
  var l = ids
    .filter(function (id) {
      return id !== 'fruits-rouges-melange' || ids.length === 1;
    })
    .map(function (id) {
      var n = noteById(id);
      return n ? n.label : '';
    })
    .filter(Boolean);
  return l.length
    ? l
        .map(function (x, i) {
          return i ? x.toLowerCase() : x;
        })
        .join(' · ')
    : (r && r.name) || '';
}
function itemName(x) {
  var r = itemRef(x);
  if (r) return sig(r);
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
  return (L + 0.05) / (Li + 0.05) >= 1.05 / (L + 0.05) ? '#0B1215' : '#FFFFFF';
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
  if (ref.accord && ref.members) {
    var c0 = ref.members[0].color;
    return {
      color: c0,
      ink: contrastInk(c0),
      icon: ref.noteIds[0] || 'drop',
      members: ref.members,
    };
  }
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
  // V6.4 — a scent accord shows its scents' colours side by side, never one fruit
  if (f.members)
    return (
      '<span class="c-sw c-sw--acc' +
      (cls ? ' ' + cls : '') +
      '" aria-hidden="true">' +
      f.members
        .map(function (m) {
          return (
            '<i style="background:' + esc(m.color) + ';flex:' + m.pct + '"></i>'
          );
        })
        .join('') +
      '</span>'
    );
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
    ? '<i class="c-dot" style="--c:' + esc(color) + '" aria-hidden="true"></i>'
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

/* ───────────────────────── Toast (region confirmation, « Quitter » undo) ───────────────────────── */
var toastEl = null,
  toastTimer = 0;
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

export {
  $client,
  $main,
  $sales,
  $screen,
  AI,
  Art,
  CHECK_SVG,
  E,
  FAMILY_FALLBACK,
  GUEST_KEY,
  I18N,
  ICON,
  LANGS,
  Mo,
  NB,
  NN,
  RM,
  STR,
  Store,
  T,
  account,
  ago,
  aiSlotsOf,
  artIdOf,
  artOfRef,
  artSVG,
  asDate,
  buildFormats,
  cap,
  chipClass,
  chipKind,
  colourOfValue,
  company,
  compo,
  contact,
  contrastInk,
  createdAt,
  cssEsc,
  cur2,
  day,
  dayLong,
  dayTime,
  dec1,
  dot,
  draft,
  esc,
  eur,
  eurHT,
  familyMeta,
  flavourOfRef,
  flowbar,
  followHTML,
  has,
  hideToast,
  i18nFn,
  ico,
  iconOf,
  initials,
  isExpert,
  isFinal,
  isGuest,
  itemName,
  itemNo,
  itemRef,
  kbdHTML,
  kg,
  kgDecimals,
  label,
  laneLabels,
  laneOf,
  lang,
  later,
  li,
  loc,
  nIcon,
  newDraft,
  no,
  nodeFrom,
  noteById,
  noteFlavour,
  noteList,
  noteStyle,
  num,
  onLocale,
  optMeta,
  orderById,
  orders,
  own,
  pct,
  perKg,
  plain,
  previewRep,
  quote,
  reduced,
  refById,
  regionCountry,
  regionId,
  regionObj,
  regions,
  repHTML,
  repLead,
  reqById,
  requests,
  restoreSession,
  rowOf,
  safe,
  saveSession,
  setRegion,
  sig,
  state,
  statusLabel,
  statusPill,
  stepDetail,
  stepLabel,
  sw,
  syncChips,
  syncStepper,
  t,
  teardown,
  th,
  threshold,
  tl,
  tlAt,
  tlIndex,
  tn,
  toast,
  toastEl,
  tx,
  typo,
  uiIcon,
  unitsShort,
};
