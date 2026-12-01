// @ts-check
import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // db/data : les fichiers de PostgreSQL, illisibles hors de son conteneur
  // .venv : les paquets Python de l'équipe Data/IA
  // .scratch : brouillons de session, ignorés par Git
  globalIgnores(['**/dist/', 'db/data/', '**/.venv/', '.scratch/']),
  eslint.configs.recommended,
  tseslint.configs.recommended,
  // Modules Nota en JavaScript (règles partagées front/API, animations, écrans) : ils s'exécutent
  // dans le navigateur et, pour i18n/engine/store, aussi dans Node. Leurs globales sont déclarées ici.
  {
    files: [
      'api/src/nota/**/*.js',
      'web/src/nota/**/*.js',
      'web/src/*.js',
      'web/src/views/**/*.js',
    ],
    languageOptions: {
      sourceType: 'module',
      globals: Object.fromEntries(
        [
          'window',
          'document',
          'navigator',
          'location',
          'history',
          'localStorage',
          'sessionStorage',
          'performance',
          'console',
          'fetch',
          'getComputedStyle',
          'matchMedia',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
          'queueMicrotask',
          'IntersectionObserver',
          'ResizeObserver',
          'MutationObserver',
          'Element',
          'HTMLElement',
          'Event',
          'CustomEvent',
          'globalThis',
        ].map((name) => [name, 'readonly']),
      ),
    },
  },
  // Désactive les règles de forme : c'est le travail de Prettier
  prettier,
);
