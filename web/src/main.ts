// Interface Nota (ADR 0005) : démarrage du front.
// 1. Le catalogue et l'état viennent de l'API (PostgreSQL) ; 2. le moteur de règles et le store, partagés avec
// l'API (api/src/nota), sont chargés sur ce catalogue ; 3. chaque action du store est rejouée par l'API, qui
// fait foi ; 4. les écrans du prototype (web/src/nota) s'affichent. Qwen est joint via window.NotaAI (api.ts).
import './styles.css';
import {
  ACTIONS,
  getBootstrap,
  getState,
  notaAI,
  runAction,
  type StoreSnapshot,
} from './api';

type Store = {
  exportState(): StoreSnapshot;
  importState(snapshot: StoreSnapshot): boolean;
  [action: string]: unknown;
};

declare global {
  interface Window {
    NotaCatalogSource?: unknown;
    NotaAI?: typeof notaAI;
    NotaStore?: Store;
  }
}

const POLL_MS = 10_000;
const RETRY_MS = 5_000;
const RETRY_WINDOW_MS = 60_000;
const screen = document.querySelector<HTMLElement>('#c-screen');
let booted = false;
let booting = false;
let retryTimer: number | undefined;

function showError(text: string): void {
  let banner = document.querySelector<HTMLElement>('.c-boot-banner');
  if (!banner) {
    banner = document.createElement('p');
    banner.className = 'c-boot is-error c-boot-banner';
    banner.setAttribute('role', 'alert');
    document.body.prepend(banner);
  }
  banner.textContent = text;
}

/* L'interface applique l'action tout de suite (même code que l'API), puis l'API l'enregistre et renvoie
   l'état qui fait foi. En cas de refus, l'état du serveur remplace la modification locale. */
function syncStore(store: Store): void {
  let lastState = JSON.stringify(store.exportState());
  let inFlight = 0;
  const adopt = (state: StoreSnapshot) => {
    const json = JSON.stringify(state);
    if (json === lastState) return;
    lastState = json;
    store.importState(state);
  };
  for (const action of ACTIONS) {
    const local = store[action];
    if (typeof local !== 'function') continue;
    store[action] = (...args: unknown[]) => {
      const result: unknown = local(...args);
      inFlight++;
      runAction(action, args)
        .then(({ id, state }) => {
          const localId =
            result && typeof result === 'object' && 'id' in result
              ? String(result.id)
              : null;
          if (localId && id && localId !== id) {
            console.warn(`Identifiant ${localId} renuméroté ${id} par l'API.`);
          }
          adopt(state);
        })
        .catch((error: unknown) => {
          showError(
            `Enregistrement impossible : ${error instanceof Error ? error.message : String(error)}`,
          );
          return getState().then(({ state }) => adopt(state));
        })
        .catch(() => undefined)
        .finally(() => inFlight--);
      return result;
    };
  }
  // Les autres onglets (vue Givaudan, autre client) : l'état est relu régulièrement
  window.setInterval(() => {
    if (document.hidden || inFlight) return;
    getState()
      .then(({ state }) => {
        if (!inFlight) adopt(state);
      })
      .catch(() => undefined);
  }, POLL_MS);
}

async function boot(): Promise<void> {
  const data = await getBootstrap();
  window.NotaCatalogSource = data.catalog;
  window.NotaAI = notaAI;
  // Ordre imposé : chaque module lit le précédent sur window
  await import('../../api/src/nota/i18n.js');
  await import('../../api/src/nota/engine.js');
  await import('../../api/src/nota/accords.js');
  await import('../../api/src/nota/store.js');
  const store = window.NotaStore;
  if (!store || !store.importState(data.state)) {
    throw new Error('état des demandes illisible');
  }
  syncStore(store);
  await import('./nota/icons.js');
  await import('./nota/art.js');
  await import('./nota/motion.js');
  // v2 : vocabulaire « Autre… », scènes 3D (senteurs, chimiste, paysage des commandes), studio d'accord
  await import('./nota/lexicon.js');
  await import('./nota/scent3d.js');
  await import('./nota/chemist3d.js');
  await import('./nota/skyline3d.js');
  await import('./nota/sales.js');
  await import('./nota/studio.js');
  await import('./app.js');
  booted = true;
}

function renderBootMessage(text: string, allowRetry: boolean): void {
  if (!screen) {
    showError(text);
    return;
  }
  screen.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'c-boot is-error';
  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.textContent = text;
  box.append(p);
  if (allowRetry) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'ui-btn ui-btn--ghost';
    retry.style.marginTop = '0.75rem';
    retry.textContent = 'Réessayer';
    retry.addEventListener('click', () => start(Date.now()));
    box.append(retry);
  }
  screen.append(box);
}

function start(startedAt = Date.now()): void {
  if (booted || booting) return;
  window.clearTimeout(retryTimer);
  booting = true;
  boot()
    .catch((error: unknown) => {
      if (Date.now() - startedAt < RETRY_WINDOW_MS) {
        renderBootMessage('Connexion au serveur…', false);
        retryTimer = window.setTimeout(() => start(startedAt), RETRY_MS);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      renderBootMessage(`L’interface ne peut pas démarrer : ${message}.`, true);
    })
    .finally(() => {
      booting = false;
    });
}

// v2 : animation du logo à l'ouverture (décorative, ne bloque rien), pendant que le catalogue se charge
void import('./nota/intro.js');
start();
