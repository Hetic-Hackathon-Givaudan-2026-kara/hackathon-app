import {
  createOrder,
  createSample,
  listOrders,
  listSamples,
  submitBriefAndMatch,
  type BriefMatchResponse,
  type LiveBrief,
  type Recommendation,
} from '../services/api';
import type { Order, SampleRequest } from '../types';
import { SpeechInput } from '../services/speech';

const emptyBrief = (): LiveBrief => ({
  application: null,
  profil_olfactif: null,
  volume: null,
  prix_cible: null,
  allergenes: null,
  contraintes: null,
});

// Compte de démonstration (fictif) : l'adresse reste modifiable sur la page Commande
const client = {
  name: 'Julien — PME Boissons',
  address: 'PME Boissons, 12 rue des Vergers, 69007 Lyon',
};
const orderSteps = ['Envoyée', 'Confirmée', 'Expédiée', 'Livrée'];
const sampleSteps = ['Demandé', 'Préparé', 'Expédié', 'Reçu'];

const briefLabels: Record<keyof LiveBrief, string> = {
  application: 'Application',
  profil_olfactif: 'Profil olfactif',
  volume: 'Volume',
  prix_cible: 'Prix cible',
  allergenes: 'Allergènes',
  contraintes: 'Contraintes',
};

export class PrototypeInterface {
  private readonly conversation: HTMLElement;
  private readonly form: HTMLFormElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly microphoneButton: HTMLButtonElement;
  private readonly voiceStatus: HTMLElement;
  private readonly briefFields: HTMLElement;
  private readonly recommendations: HTMLElement;
  private readonly resultsPanel: HTMLElement;
  private readonly speech: SpeechInput;
  private brief = emptyBrief();
  private scenarioId: string | null = null;
  private requestedField: keyof LiveBrief | null = null;
  private voicePrefix = '';
  private busy = false;
  private currentRecommendations: Recommendation[] = [];
  /** Référence choisie pour la commande (échantillon demandé ou commande à renouveler). */
  private selected: Recommendation | null = null;
  private orderQuantity = 0;
  private trackedOrders: Order[] = [];
  private trackedSamples: SampleRequest[] = [];

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="prototype-shell">
        <aside class="prototype-sidebar" aria-label="Navigation principale">
          <a class="prototype-brand" href="/" aria-label="Givaudan, accueil">
            <span>Givaudan</span>
            <small>Assistant de commande · Arômes</small>
          </a>
          <button class="new-request" type="button" data-action="new">＋&nbsp; Nouvelle demande</button>
          <nav class="prototype-nav">
            <a class="is-active" href="#assistant" data-view="assistant"><span aria-hidden="true">◯</span> Assistant</a>
            <a href="#demandes" data-view="order"><span aria-hidden="true">☷</span> Mes demandes</a>
            <a href="#suivi" data-view="tracking"><span aria-hidden="true">▣</span> Suivi</a>
            <a href="#catalogue"><span aria-hidden="true">□</span> Catalogue</a>
          </nav>
          <div class="recent-requests">
            <span class="sidebar-label">Récemment</span>
            <button type="button" data-prompt="Je lance une boisson protéinée en poudre, je veux un goût gourmand qui masque le goût des protéines">Gourmand · boisson protéinée</button>
            <button type="button" data-prompt="Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT">Pêche · thé glacé UHT</button>
            <button type="button" data-prompt="Une fragrance fraîche aux agrumes pour un gel douche">Agrumes · gel douche</button>
          </div>
          <div class="prototype-user">
            <span class="user-avatar">J</span>
            <span><strong>Julien</strong><small>PME Boissons · Acheteur</small></span>
          </div>
        </aside>

        <main class="prototype-main" id="assistant">
          <header class="prototype-topbar">
            <span class="assistant-pill"><span aria-hidden="true">◉</span> Assistant de commande</span>
            <span class="confirmation-pill"><span aria-hidden="true">✓</span> Prix et délais toujours confirmés par Givaudan</span>
          </header>

          <div class="prototype-content assistant-view" data-page="assistant">
            <section class="welcome" id="welcome">
              <span class="welcome-orb" aria-hidden="true"></span>
              <span class="welcome-eyebrow">Bonjour Julien</span>
              <h1>De quel arôme avez-vous besoin&nbsp;?</h1>
              <p>Décrivez votre produit avec vos mots. Je trouve les références du catalogue qui correspondent.</p>
            </section>

            <div class="active-workspace">
              <section class="chat-column" aria-label="Conversation avec l’assistant">
                <div class="prototype-conversation" id="prototype-conversation" aria-live="polite">
                  <article class="conversation-message assistant-message">
                    <p>Bonjour Julien ! Décrivez votre produit et je vous proposerai les références adaptées.</p>
                  </article>
                </div>
                <form class="prototype-composer" id="prototype-form">
                  <label class="sr-only" for="prototype-input">Décrivez votre besoin</label>
                  <textarea id="prototype-input" rows="1" placeholder="Ex. : un arôme fruits rouges, naturel, pour une boisson protéinée en poudre…" required></textarea>
                  <div class="composer-options">
                    <div class="format-chips" aria-label="Précisions rapides">
                      <button type="button" data-append=" pour une poudre à diluer">Poudre</button>
                      <button type="button" data-append=" pour une boisson prête à boire">Prête à boire</button>
                      <button type="button" data-append=" avec des ingrédients naturels">Naturel</button>
                    </div>
                    <div class="composer-submit">
                      <button class="voice-button" id="prototype-microphone" type="button" aria-label="Démarrer la dictée vocale" title="Dicter votre demande">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"></rect><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 18v3"></path></svg>
                        <span>Maintenir pour parler</span>
                      </button>
                      <button class="prototype-send" id="prototype-send" type="submit" aria-label="Envoyer la demande">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"></path></svg>
                      </button>
                    </div>
                  </div>
                  <span class="prototype-voice-status" id="prototype-voice-status" role="status"></span>
                </form>
                <p class="prototype-note">L’assistant propose des références du catalogue et cite sa source. Il n’invente ni prix, ni délai, ni compatibilité.</p>
                <div class="scenario-prompts" aria-label="Exemples de demandes">
                  <button type="button" data-prompt="Trouver un arôme pour un nouveau produit">Trouver un arôme pour un nouveau produit</button>
                  <button type="button" data-prompt="Recommander un parfum proche d’un ancien lancement">Recommander ma dernière commande</button>
                  <button type="button" data-prompt="Suivre mes échantillons">Suivre mes échantillons</button>
                </div>
              </section>

              <aside class="results-column" id="results-panel" aria-label="Brief et recommandations" hidden>
                <section class="brief-card">
                  <div class="result-card-heading">
                    <div><span class="panel-eyebrow">Votre besoin</span><h2>Brief en direct</h2></div>
                    <span class="live-indicator">EN DIRECT</span>
                  </div>
                  <dl class="brief-fields" id="brief-fields"></dl>
                </section>
                <section class="recommendations-card">
                  <div class="result-card-heading">
                    <div><span class="panel-eyebrow">Sélection du catalogue</span><h2>Nos recommandations</h2></div>
                    <span class="recommendation-count">3 références</span>
                  </div>
                  <div class="recommendation-list" id="recommendations"></div>
                </section>
              </aside>
            </div>

            <section class="sample-tracking" aria-label="Échantillon en cours">
              <div class="tracking-copy">
                <span class="tracking-eyebrow">Échantillon en cours</span>
                <strong>Arôme fruits rouges · Réf. [CODE]</strong>
                <div class="tracking-progress" aria-label="Demandé, préparé, expédié, reçu">
                  <span class="is-complete"></span><span class="is-complete"></span><span class="is-complete"></span><span></span>
                </div>
                <div class="tracking-labels"><span>Demandé</span><span>Préparé</span><span>Expédié</span><span>Reçu</span></div>
              </div>
              <button type="button" class="tracking-button">Voir le suivi</button>
            </section>
            <footer class="prototype-footer">Prototype · données fictives</footer>
          </div>

          <section class="order-view" data-page="order" hidden>
            <div class="page-breadcrumb">
              <button type="button" data-view="tracking" aria-label="Retour aux demandes">←</button>
              <span>Mes demandes / Arôme fruits rouges</span>
            </div>
            <header class="order-heading">
              <div><span class="page-eyebrow">Commande</span><h1>Commander <span>[Nom de la référence 1]</span></h1></div>
              <span class="order-status">Échantillon validé</span>
            </header>
            <div class="order-layout">
              <section class="order-details-card" aria-labelledby="order-details-title">
                <h2 id="order-details-title">Détails</h2>
                <div class="order-detail-row">
                  <span class="order-field-label">Référence</span>
                  <strong>[Nom de la référence 1] · Réf. [CODE]</strong>
                </div>
                <div class="order-detail-row quantity-row">
                  <div><span class="order-field-label">Quantité</span><strong><span id="order-quantity">[X]</span> kg</strong></div>
                  <div class="quantity-control">
                    <button type="button" data-quantity="-1" aria-label="Réduire la quantité">−</button>
                    <span id="quantity-display">[X]</span>
                    <button type="button" data-quantity="1" aria-label="Augmenter la quantité">+</button>
                  </div>
                </div>
                <div class="order-detail-row editable-row">
                  <div><span class="order-field-label">Conditionnement</span><strong data-value="format">[Format proposé par la fiche]</strong></div>
                  <button type="button" data-edit="format">Modifier</button>
                </div>
                <div class="order-detail-row editable-row">
                  <div><span class="order-field-label">Livraison</span><strong data-value="address">[Adresse de l’entreprise]</strong></div>
                  <button type="button" data-edit="address">Modifier</button>
                </div>
                <div class="order-detail-row editable-row">
                  <div><span class="order-field-label">Référence interne (facultatif)</span><strong data-value="internal">Ex. : lancement printemps</strong></div>
                  <button type="button" data-edit="internal">Modifier</button>
                </div>
              </section>
              <aside class="order-summary">
                <div>
                  <span class="page-eyebrow">Récapitulatif</span>
                  <h2>[Nom de la référence 1]</h2>
                  <p class="summary-quantity"><span data-summary-quantity>[X]</span> kg · <span data-summary-format>[format]</span></p>
                  <div class="price-confirmation">
                    <strong>Prix et date de livraison</strong>
                    <p>Confirmés par Givaudan avant validation définitive. Vous êtes notifié dès réception.</p>
                  </div>
                </div>
                <div class="summary-actions">
                  <button class="place-order-button" type="button" data-action="place-order">➜&nbsp; Envoyer la commande</button>
                  <button class="expert-link" type="button" data-action="expert">♙&nbsp; Une question ? Contacter un expert</button>
                  <p class="order-feedback" id="order-feedback" role="status"></p>
                </div>
              </aside>
            </div>
          </section>

          <section class="tracking-view" data-page="tracking" hidden>
            <header class="tracking-page-heading">
              <span class="page-eyebrow">Suivi</span>
              <h1>Où en sont vos demandes&nbsp;?</h1>
              <div class="tracking-filters" role="group" aria-label="Filtrer les demandes">
                <button class="is-selected" type="button" data-filter="all">Tout</button>
                <button type="button" data-filter="samples">Échantillons</button>
                <button type="button" data-filter="orders">Commandes</button>
              </div>
            </header>
            <div class="tracking-list">
              <article class="request-card" data-request-type="orders">
                <div class="request-card-heading">
                  <div><span class="request-eyebrow">Commande · [N°]</span><h2>[Nom de la référence 1] · [X] kg</h2></div>
                  <span class="order-status">Confirmée</span>
                </div>
                <ol class="request-timeline order-timeline">
                  <li class="is-complete"><span class="timeline-dot">✓</span><strong>Envoyée</strong><small>[date] · reçue par Givaudan</small></li>
                  <li class="is-complete"><span class="timeline-dot">✓</span><strong>Confirmée</strong><small>Prix et date confirmés</small></li>
                  <li><span class="timeline-dot"></span><strong>Expédiée</strong><small>Numéro de suivi à venir</small></li>
                  <li><span class="timeline-dot"></span><strong>Livrée</strong><small>Prévue le [date confirmée]</small></li>
                </ol>
                <div class="request-actions">
                  <button class="contact-link" type="button" data-action="expert">♙&nbsp; Contacter mon interlocuteur</button>
                  <button class="gesture-button" type="button" data-action="gesture">＋&nbsp; Recommander en un geste</button>
                  <span class="tracking-action-status" id="tracking-action-status" role="status"></span>
                </div>
              </article>
              <article class="request-card sample-request-card" data-request-type="samples">
                <div class="request-card-heading">
                  <div><span class="request-eyebrow">Échantillon</span><h2>[Nom de la référence 1]</h2></div>
                  <span class="order-status">Reçu</span>
                </div>
                <ol class="request-timeline sample-timeline">
                  <li class="is-complete"><span class="timeline-dot">✓</span><strong>Demandé</strong></li>
                  <li class="is-complete"><span class="timeline-dot">✓</span><strong>Préparé</strong></li>
                  <li class="is-complete"><span class="timeline-dot">✓</span><strong>Expédié</strong></li>
                  <li class="is-complete"><span class="timeline-dot">✓</span><strong>Reçu</strong></li>
                </ol>
                <div class="request-actions">
                  <button class="feedback-button" type="button" data-action="feedback">Donner mon avis</button>
                  <span class="feedback-confirmation" id="feedback-confirmation" role="status"></span>
                </div>
              </article>
            </div>
          </section>
        </main>
      </div>
    `;

    this.conversation = requiredElement(root, '#prototype-conversation');
    this.form = requiredElement(root, '#prototype-form');
    this.input = requiredElement(root, '#prototype-input');
    this.sendButton = requiredElement(root, '#prototype-send');
    this.microphoneButton = requiredElement(root, '#prototype-microphone');
    this.voiceStatus = requiredElement(root, '#prototype-voice-status');
    this.resultsPanel = requiredElement(root, '#results-panel');
    this.briefFields = requiredElement(root, '#brief-fields');
    this.recommendations = requiredElement(root, '#recommendations');
    this.speech = new SpeechInput({
      onTranscript: (transcript) => {
        this.input.value = [this.voicePrefix, transcript]
          .filter(Boolean)
          .join(' ');
        this.input.dispatchEvent(new Event('input', { bubbles: true }));
      },
      onListeningChange: (listening) => this.setListening(listening),
      onError: (message) => {
        this.voiceStatus.textContent = message;
        this.voiceStatus.classList.add('is-error');
      },
    });
    this.renderBrief(this.brief);
    this.bindEvents();
    void this.renderSampleBanner();
  }

  private bindEvents(): void {
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.sendMessage(this.input.value);
    });

    this.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        this.form.requestSubmit();
      }
    });

    this.input.addEventListener('input', () => {
      this.input.style.height = 'auto';
      this.input.style.height = `${Math.min(this.input.scrollHeight, 100)}px`;
    });

    this.microphoneButton.addEventListener('click', () => {
      if (this.speech.isListening) {
        this.speech.stop();
      } else {
        this.voicePrefix = this.input.value.trim();
        this.voiceStatus.classList.remove('is-error');
        this.speech.start();
      }
    });

    this.root.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const newRequest = target.closest<HTMLButtonElement>(
        '[data-action="new"]',
      );
      if (newRequest) {
        this.reset();
        return;
      }

      const viewLink = target.closest<HTMLAnchorElement>('[data-view]');
      if (viewLink?.dataset.view) {
        event.preventDefault();
        this.showPage(viewLink.dataset.view);
        return;
      }

      const viewButton = target.closest<HTMLButtonElement>('[data-view]');
      if (viewButton?.dataset.view) {
        this.showPage(viewButton.dataset.view);
        return;
      }

      const quantityButton =
        target.closest<HTMLButtonElement>('[data-quantity]');
      if (quantityButton?.dataset.quantity) {
        this.updateQuantity(Number(quantityButton.dataset.quantity));
        return;
      }

      const editButton = target.closest<HTMLButtonElement>('[data-edit]');
      if (editButton?.dataset.edit) {
        this.editOrderField(editButton.dataset.edit);
        return;
      }

      const filterButton = target.closest<HTMLButtonElement>('[data-filter]');
      if (filterButton?.dataset.filter) {
        this.filterRequests(filterButton.dataset.filter);
        return;
      }

      const actionButton = target.closest<HTMLButtonElement>('[data-action]');
      if (actionButton?.dataset.action) {
        this.handlePageAction(actionButton.dataset.action, actionButton);
        return;
      }

      const promptButton = target.closest<HTMLButtonElement>('[data-prompt]');
      if (promptButton?.dataset.prompt === 'Suivre mes échantillons') {
        this.showPage('tracking');
        return;
      }
      if (
        promptButton?.dataset.prompt ===
        'Recommander un parfum proche d’un ancien lancement'
      ) {
        void this.reorderLast();
        return;
      }
      if (promptButton?.dataset.prompt) {
        // Un exemple de la barre latérale démarre une nouvelle demande
        if (promptButton.closest('.recent-requests')) this.reset();
        void this.sendMessage(promptButton.dataset.prompt);
        return;
      }

      const appendButton = target.closest<HTMLButtonElement>('[data-append]');
      if (appendButton?.dataset.append) {
        this.input.value =
          `${this.input.value.trim()}${appendButton.dataset.append}`.trim();
        this.input.focus();
        return;
      }

      const sampleButton = target.closest<HTMLButtonElement>('[data-sample]');
      if (sampleButton?.dataset.sample) {
        void this.requestSample(sampleButton);
        return;
      }

      if (target.closest('.tracking-button')) {
        this.showPage('tracking');
        return;
      }

      const detailsButton = target.closest<HTMLButtonElement>('[data-details]');
      if (detailsButton?.dataset.details) {
        const item = this.currentRecommendations.find(
          (recommendation) =>
            recommendation.id === detailsButton.dataset.details,
        );
        this.appendMessage(
          'assistant',
          item?.details || item?.justification || 'Fiche indisponible.',
        );
      }
    });
  }

  private async sendMessage(text: string): Promise<void> {
    const message = text.trim();
    if (!message || this.busy) return;
    this.input.value = '';
    this.input.style.height = 'auto';
    this.appendMessage('user', message);
    this.setBusy(true);

    try {
      const response = await submitBriefAndMatch(
        message,
        this.brief,
        this.scenarioId,
        this.requestedField,
      );
      this.updateFromResponse(response);
      this.appendMessage('assistant', response.assistantMessage);
    } catch (error) {
      this.appendMessage(
        'assistant',
        `Je n’ai pas pu traiter votre demande. ${errorMessage(error)}`,
      );
    } finally {
      this.setBusy(false);
    }
  }

  private updateFromResponse(response: BriefMatchResponse): void {
    this.brief = response.brief;
    this.scenarioId = response.scenarioId;
    this.requestedField = response.requestedField;
    this.renderBrief(response.brief);
    this.renderRecommendations(response.recommendations);
    this.resultsPanel.hidden = false;
    this.root.querySelector('.active-workspace')?.classList.add('has-results');
    this.root.querySelector('.welcome')?.classList.add('has-results');
  }

  private renderBrief(brief: LiveBrief): void {
    this.briefFields.replaceChildren();
    (Object.keys(briefLabels) as Array<keyof LiveBrief>).forEach((field) => {
      const row = document.createElement('div');
      row.className = 'brief-row';
      const label = document.createElement('dt');
      label.textContent = briefLabels[field];
      const value = document.createElement('dd');
      value.textContent = brief[field] ?? '—';
      if (!brief[field]) value.className = 'is-empty';
      row.append(label, value);
      this.briefFields.append(row);
    });
  }

  private renderRecommendations(items: Recommendation[]): void {
    this.currentRecommendations = items;
    const count = this.root.querySelector('.recommendation-count');
    if (count) {
      count.textContent = `${items.length} référence${items.length > 1 ? 's' : ''}`;
    }
    this.recommendations.replaceChildren();
    items.forEach((item, index) => {
      const card = document.createElement('article');
      card.className = 'recommendation';
      card.dataset.reference = item.id;
      const top = document.createElement('div');
      top.className = 'recommendation-top';
      const rank = document.createElement('span');
      rank.textContent = `0${index + 1}`;
      const reference = document.createElement('span');
      reference.textContent = `Réf. ${item.id}`;
      top.append(rank, reference);

      const title = document.createElement('h3');
      title.textContent = item.name;
      const justification = document.createElement('p');
      justification.textContent = item.justification;

      const details = document.createElement('div');
      details.className = 'recommendation-details';
      details.append(
        detail('Prix indicatif', withUnit(item.price, '€/kg')),
        detail('Volume minimum', withUnit(item.minimumVolume, 'kg')),
      );

      const actions = document.createElement('div');
      actions.className = 'recommendation-actions';
      const detailButton = document.createElement('button');
      detailButton.type = 'button';
      detailButton.dataset.details = item.id;
      detailButton.textContent = 'Voir la fiche';
      const sampleButton = document.createElement('button');
      sampleButton.type = 'button';
      sampleButton.dataset.sample = item.id;
      sampleButton.textContent = 'Demander un échantillon';
      actions.append(detailButton, sampleButton);
      card.append(top, title, justification, details, actions);
      this.recommendations.append(card);
    });
  }

  private appendMessage(role: 'assistant' | 'user', text: string): void {
    const message = document.createElement('article');
    message.className = `conversation-message ${role}-message`;
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    message.append(paragraph);
    this.conversation.append(message);
    message.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.sendButton.disabled = busy;
    this.sendButton.setAttribute('aria-busy', String(busy));
    this.sendButton.innerHTML = busy
      ? '<span class="prototype-spinner" aria-label="Traitement en cours"></span>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"></path></svg>';
    this.input.disabled = busy;
  }

  private setListening(listening: boolean): void {
    this.microphoneButton.classList.toggle('is-listening', listening);
    this.microphoneButton.setAttribute('aria-pressed', String(listening));
    this.microphoneButton.setAttribute(
      'aria-label',
      listening ? 'Arrêter la dictée vocale' : 'Démarrer la dictée vocale',
    );
    if (!listening && this.voiceStatus.classList.contains('is-error')) return;
    this.voiceStatus.classList.remove('is-error');
    this.voiceStatus.textContent = listening ? 'Je vous écoute…' : '';
  }

  private reset(): void {
    if (this.busy) return;
    this.brief = emptyBrief();
    this.scenarioId = null;
    this.requestedField = null;
    this.conversation.replaceChildren();
    this.conversation.innerHTML =
      '<article class="conversation-message assistant-message"><p>Bonjour Julien ! Décrivez votre produit et je vous proposerai les références adaptées.</p></article>';
    this.renderBrief(this.brief);
    this.recommendations.replaceChildren();
    this.resultsPanel.hidden = true;
    this.root
      .querySelector('.active-workspace')
      ?.classList.remove('has-results');
    this.root.querySelector('.welcome')?.classList.remove('has-results');
    this.input.value = '';
    this.showPage('assistant');
  }

  private showPage(page: string): void {
    if (page !== 'assistant' && page !== 'order' && page !== 'tracking') return;
    this.root
      .querySelectorAll<HTMLElement>('[data-page]')
      .forEach((section) => {
        section.hidden = section.dataset.page !== page;
      });
    this.root
      .querySelector('.prototype-main')
      ?.classList.toggle('is-secondary-page', page !== 'assistant');
    this.root
      .querySelectorAll<HTMLAnchorElement>('.prototype-nav [data-view]')
      .forEach((link) => {
        const isActive =
          page === 'order'
            ? link.getAttribute('href') === '#demandes'
            : link.dataset.view === page;
        link.classList.toggle('is-active', isActive);
      });
    if (page === 'order') this.renderOrderPage();
    if (page === 'tracking') void this.renderTracking();
  }

  /** + / − : par contenant entier (sac, bidon), sans descendre sous le minimum de commande. */
  private updateQuantity(delta: number): void {
    if (!this.selected) return;
    const container = containerSize(this.selected.packaging);
    const minimum = Number(this.selected.minimumVolume) || container;
    this.orderQuantity = Math.max(
      minimum,
      this.orderQuantity + delta * container,
    );
    const packaging = packagingFor(this.selected.packaging, this.orderQuantity);
    const quantity = String(this.orderQuantity);
    this.setText('#order-quantity', quantity);
    this.setText('#quantity-display', quantity);
    this.setText('[data-summary-quantity]', quantity);
    this.setText('[data-value="format"]', packaging);
    this.setText('[data-summary-format]', packaging);
  }

  private renderOrderPage(): void {
    const item = this.selected;
    const placeOrder = this.root.querySelector<HTMLButtonElement>(
      '[data-action="place-order"]',
    );
    this.setText('#order-feedback', '');
    if (!item) {
      this.setText('.order-heading h1 span', 'une référence');
      this.setText(
        '#order-feedback',
        'Choisissez d’abord une référence : demandez un échantillon depuis l’assistant, ou renouvelez une commande depuis le suivi.',
      );
      if (placeOrder) placeOrder.disabled = true;
      return;
    }
    if (placeOrder) placeOrder.disabled = false;
    this.setText('.page-breadcrumb span', `Mes demandes / ${item.name}`);
    this.setText('.order-heading h1 span', item.name);
    this.setText(
      '.order-heading .order-status',
      item.overBudget ? 'Au-dessus du prix cible' : 'Échantillon demandé',
    );
    this.setText(
      '.order-detail-row:first-of-type strong',
      `${item.name} · Réf. ${item.id}`,
    );
    this.setText('.order-summary h2', item.name);
    this.setText('[data-value="address"]', client.address);
    this.setText('[data-value="internal"]', 'Ex. : lancement printemps');
    const container = containerSize(item.packaging);
    const wanted = item.quantityKg ?? (Number(item.minimumVolume) || container);
    this.orderQuantity = Math.ceil(wanted / container) * container;
    this.updateQuantity(0);
  }

  private async placeOrder(): Promise<void> {
    const item = this.selected;
    if (!item?.catalogId) return;
    const value = (field: string) =>
      this.root.querySelector(`[data-value="${field}"]`)?.textContent?.trim() ??
      '';
    const internal = value('internal');
    try {
      const order = await createOrder({
        reference_id: item.catalogId,
        client_name: client.name,
        quantity_kg: this.orderQuantity,
        packaging: value('format'),
        shipping_address: value('address'),
        internal_reference:
          internal && !internal.startsWith('Ex. :') ? internal : null,
      });
      this.setText(
        '#order-feedback',
        `Commande n° ${order.id} envoyée : ${order.quantity_kg} kg de ${order.reference_name} (${order.packaging}). Givaudan confirme le prix et la date de livraison.`,
      );
      window.setTimeout(() => this.showPage('tracking'), 1800);
    } catch (error) {
      this.setText(
        '#order-feedback',
        `La commande n’a pas pu être envoyée. ${errorMessage(error)}`,
      );
    }
  }

  private async requestSample(button: HTMLButtonElement): Promise<void> {
    const item = this.currentRecommendations.find(
      (recommendation) => recommendation.id === button.dataset.sample,
    );
    if (!item?.catalogId) {
      this.appendMessage(
        'assistant',
        'Cette référence n’est pas encore disponible à l’échantillonnage.',
      );
      return;
    }
    button.disabled = true;
    try {
      const sample = await createSample({
        reference_id: item.catalogId,
        client_name: client.name,
        shipping_address: client.address,
        quantity: 1,
      });
      this.selected = item;
      button.textContent = 'Échantillon demandé ✓';
      this.appendMessage(
        'assistant',
        `Échantillon n° ${sample.id} demandé : ${item.name} (réf. ${item.id}), livré à ${client.address}. Statut : ${sample.status ?? 'Demandé'}. Vous le suivez dans « Suivi », et vous pouvez déjà préparer la commande dans « Mes demandes ».`,
      );
      void this.renderSampleBanner();
    } catch (error) {
      button.disabled = false;
      this.appendMessage(
        'assistant',
        `La demande d’échantillon n’a pas abouti. ${errorMessage(error)}`,
      );
    }
  }

  private async reorderLast(): Promise<void> {
    const [last] = await listOrders().catch(() => [] as Order[]);
    if (!last) {
      this.appendMessage(
        'assistant',
        'Vous n’avez pas encore passé de commande. Décrivez votre besoin et je vous propose des références.',
      );
      return;
    }
    this.selected = fromOrder(last);
    this.showPage('order');
  }

  private async renderTracking(): Promise<void> {
    const list = this.root.querySelector<HTMLElement>('.tracking-list');
    if (!list) return;
    let orders: Order[];
    let samples: SampleRequest[];
    try {
      [orders, samples] = await Promise.all([listOrders(), listSamples()]);
    } catch (error) {
      list.innerHTML = `<article class="request-card"><h2>Suivi indisponible</h2><p>${escapeHtml(errorMessage(error))}</p></article>`;
      return;
    }
    this.trackedOrders = orders;
    this.trackedSamples = samples;
    const cards = [
      ...orders.map((order) => orderCard(order)),
      ...samples.map((sample) => sampleCard(sample)),
    ];
    list.innerHTML = cards.length
      ? cards.join('')
      : '<article class="request-card"><div class="request-card-heading"><div><span class="request-eyebrow">Suivi</span><h2>Aucune demande pour le moment</h2></div></div></article>';
    const selectedFilter =
      this.root.querySelector<HTMLButtonElement>('[data-filter].is-selected')
        ?.dataset.filter ?? 'all';
    this.filterRequests(selectedFilter);
  }

  /** Bandeau « Échantillon en cours » de l'assistant : la dernière demande réelle. */
  private async renderSampleBanner(): Promise<void> {
    const banner = this.root.querySelector<HTMLElement>('.sample-tracking');
    if (!banner) return;
    const [last] = await listSamples().catch(() => [] as SampleRequest[]);
    banner.hidden = !last;
    if (!last) return;
    this.setText(
      '.sample-tracking strong',
      `${last.reference_name ?? 'Échantillon'} · Réf. ${last.reference_code ?? last.reference_id}`,
    );
    const reached = sampleSteps.indexOf(last.status ?? 'Demandé');
    banner
      .querySelectorAll('.tracking-progress span')
      .forEach((step, index) =>
        step.classList.toggle('is-complete', index <= reached),
      );
  }

  private setText(selector: string, text: string): void {
    const element = this.root.querySelector<HTMLElement>(selector);
    if (element) element.textContent = text;
  }

  private editOrderField(field: string): void {
    const value = this.root.querySelector<HTMLElement>(
      `[data-value="${field}"]`,
    );
    if (!value) return;
    const labels: Record<string, string> = {
      format: 'Format de conditionnement',
      address: 'Adresse de livraison',
      internal: 'Référence interne',
    };
    const answer = window.prompt(
      `Modifier : ${labels[field] ?? field}`,
      value.textContent === '[Format proposé par la fiche]' ||
        value.textContent === '[Adresse de l’entreprise]' ||
        value.textContent === 'Ex. : lancement printemps'
        ? ''
        : (value.textContent ?? ''),
    );
    if (answer === null || !answer.trim()) return;
    value.textContent = answer.trim();
    if (field === 'format') {
      const summaryFormat = this.root.querySelector<HTMLElement>(
        '[data-summary-format]',
      );
      if (summaryFormat) summaryFormat.textContent = answer.trim();
    }
  }

  private filterRequests(filter: string): void {
    this.root
      .querySelectorAll<HTMLButtonElement>('[data-filter]')
      .forEach((button) => {
        button.classList.toggle(
          'is-selected',
          button.dataset.filter === filter,
        );
      });
    this.root
      .querySelectorAll<HTMLElement>('[data-request-type]')
      .forEach((card) => {
        card.hidden = filter !== 'all' && card.dataset.requestType !== filter;
      });
  }

  private handlePageAction(action: string, button: HTMLElement): void {
    const cardStatus = button
      .closest('.request-card')
      ?.querySelector<HTMLElement>('[role="status"]');
    if (action === 'place-order') {
      void this.placeOrder();
    } else if (action === 'expert') {
      const target =
        cardStatus ?? this.root.querySelector<HTMLElement>('#order-feedback');
      if (target) {
        target.textContent = `Votre interlocuteur Givaudan vous rappelle sous 24 h ouvrées (${client.name}).`;
      }
    } else if (action === 'gesture') {
      // « Recommander en un geste » : même référence, même quantité, même conditionnement
      const order = this.trackedOrders.find(
        (item) => String(item.id) === button.dataset.orderId,
      );
      if (order) this.selected = fromOrder(order);
      this.showPage('order');
    } else if (action === 'order-sample') {
      const sample = this.trackedSamples.find(
        (item) => String(item.id) === button.dataset.sampleId,
      );
      if (sample) {
        this.selected =
          this.currentRecommendations.find(
            (item) => item.catalogId === sample.reference_id,
          ) ?? fromSample(sample);
      }
      this.showPage('order');
    } else if (action === 'feedback' && cardStatus) {
      cardStatus.textContent = 'Merci pour votre retour !';
    }
  }
}

function detail(label: string, value: string): HTMLElement {
  const item = document.createElement('span');
  const key = document.createElement('small');
  key.textContent = label;
  const content = document.createElement('strong');
  content.textContent = value;
  item.append(key, content);
  return item;
}

function requiredElement<T extends HTMLElement>(
  root: ParentNode,
  selector: string,
): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Élément requis introuvable : ${selector}`);
  return element;
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Une erreur inconnue est survenue.';
}

// « Sur devis » s'affiche tel quel ; une valeur chiffrée reçoit son unité
function withUnit(value: string, unit: string): string {
  return /^\d/.test(value) ? `${value} ${unit}` : value;
}

function containerSize(packaging: string | undefined): number {
  const match = packaging?.match(/(\d+) kg/g);
  return match ? Number(match[match.length - 1].replace(' kg', '')) : 1;
}

/** « 32 sacs de 25 kg » recalculé pour une nouvelle quantité. */
function packagingFor(packaging: string | undefined, quantity: number): string {
  const size = containerSize(packaging);
  const container = /bidon/i.test(packaging ?? '')
    ? 'bidons'
    : /flacon/i.test(packaging ?? '')
      ? 'flacons'
      : 'sacs';
  return `${Math.ceil(quantity / size)} ${container} de ${size} kg`;
}

function fromOrder(order: Order): Recommendation {
  return {
    id: order.reference_code,
    name: order.reference_name,
    justification: '',
    price: 'Sur devis',
    minimumVolume: '',
    catalogId: order.reference_id,
    packaging: order.packaging,
    quantityKg: order.quantity_kg,
  };
}

function fromSample(sample: SampleRequest): Recommendation {
  return {
    id: sample.reference_code ?? String(sample.reference_id),
    name: sample.reference_name ?? 'Référence',
    justification: '',
    price: 'Sur devis',
    minimumVolume: '',
    catalogId: sample.reference_id,
    packaging: 'Sacs de 25 kg',
    quantityKg: null,
  };
}

function formatDate(value: string | null): string {
  return value
    ? new Date(value).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
      })
    : '';
}

function timeline(steps: string[], reached: number, notes: string[]): string {
  return steps
    .map(
      (step, index) =>
        `<li class="${index <= reached ? 'is-complete' : ''}"><span class="timeline-dot">${index <= reached ? '✓' : ''}</span><strong>${step}</strong>${notes[index] ? `<small>${escapeHtml(notes[index])}</small>` : ''}</li>`,
    )
    .join('');
}

function orderCard(order: Order): string {
  const reached = orderSteps.indexOf(order.status);
  const notes = [
    `${formatDate(order.created_at)} · reçue par Givaudan`,
    reached >= 1
      ? 'Prix et date confirmés'
      : 'Prix et date en cours de confirmation',
    reached >= 2 ? 'Colis remis au transporteur' : 'Numéro de suivi à venir',
    reached >= 3 ? 'Livrée' : 'Date confirmée par Givaudan',
  ];
  return `<article class="request-card" data-request-type="orders">
    <div class="request-card-heading">
      <div><span class="request-eyebrow">Commande · n° ${order.id}</span><h2>${escapeHtml(order.reference_name)} · ${order.quantity_kg} kg</h2></div>
      <span class="order-status">${escapeHtml(order.status)}</span>
    </div>
    <ol class="request-timeline order-timeline">${timeline(orderSteps, reached, notes)}</ol>
    <div class="request-actions">
      <button class="contact-link" type="button" data-action="expert">♙&nbsp; Contacter mon interlocuteur</button>
      <button class="gesture-button" type="button" data-action="gesture" data-order-id="${order.id}">＋&nbsp; Recommander en un geste</button>
      <span class="tracking-action-status" role="status"></span>
    </div>
  </article>`;
}

function sampleCard(sample: SampleRequest): string {
  const status = sample.status ?? 'Demandé';
  const reached = sampleSteps.indexOf(status);
  return `<article class="request-card sample-request-card" data-request-type="samples">
    <div class="request-card-heading">
      <div><span class="request-eyebrow">Échantillon · n° ${sample.id} · ${formatDate(sample.created_at)}</span><h2>${escapeHtml(sample.reference_name ?? 'Référence')}</h2></div>
      <span class="order-status">${escapeHtml(status)}</span>
    </div>
    <ol class="request-timeline sample-timeline">${timeline(sampleSteps, reached, [])}</ol>
    <div class="request-actions">
      <button class="feedback-button" type="button" data-action="feedback">Donner mon avis</button>
      <button class="gesture-button" type="button" data-action="order-sample" data-sample-id="${sample.id}">＋&nbsp; Commander cette référence</button>
      <span class="feedback-confirmation" role="status"></span>
    </div>
  </article>`;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ] ?? char,
  );
}
