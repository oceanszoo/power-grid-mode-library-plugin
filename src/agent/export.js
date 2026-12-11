/**
 * Node exporter: writes a lecture deck (or a plain 3D viewer) as ONE html file.
 * By default the runtime (three.js + this library, about 0.9 MB) is inlined,
 * so the file works offline, from a USB stick or any static host.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deckShell } from './shell.js';
import { defaultDeck, checkDeck, DECK_FORMAT } from './deck.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Where `npm run build` writes the browser runtime. */
export const RUNTIME_PATH = resolve(ROOT, 'dist/power-grid-deck.min.js');

/** Default base URL for mode "cdn" (the dist folder of the GitHub repository, via jsDelivr). */
export const CDN_BASE = 'https://cdn.jsdelivr.net/gh/oceanszoo/power-grid-mode-library-plugin@main/dist/';

let cache = null;
/** Source of the bundled browser runtime. */
export function runtimeSource() {
  if (cache) return cache;
  if (!existsSync(RUNTIME_PATH)) throw new Error(`The deck runtime is missing (${RUNTIME_PATH}). Run "npm run build" in the power-grid-library folder.`);
  cache = readFileSync(RUNTIME_PATH, 'utf8');
  return cache;
}

/** A deck with one "explore" slide: the 3D station with live values and controls. */
export function viewerDeck(layout, o = {}) {
  return {
    format: DECK_FORMAT,
    title: o.title || layout.name || 'Station',
    lang: o.lang || 'en',
    theme: o.theme || 'dark',
    slides: [
      {
        kind: 'explore',
        title: o.title || layout.name || 'Station',
        body: o.body || layout.description || 'Click any equipment for its live values. Use the controls to change the power and the EMS strategy.',
        focus: 'overview',
        live: 'station',
      },
    ],
  };
}

/**
 * Builds the html text of a deck.
 * @param {object} layout station layout
 * @param {object} [deck] lecture deck (defaultDeck(layout) when missing)
 * @param {object} [o] { mode: 'inline'|'cdn', cdnBase, title, description }
 */
export function deckHTML(layout, deck, o = {}) {
  const d = deck || defaultDeck(layout, o);
  const mode = o.mode || 'inline';
  const data = { layout, deck: { format: DECK_FORMAT, ...d } };
  if (mode === 'cdn') return deckShell({ data, runtimeSrc: (o.cdnBase || CDN_BASE).replace(/\/?$/, '/') + 'power-grid-deck.min.js', title: o.title, description: o.description });
  return deckShell({ data, runtime: runtimeSource(), title: o.title, description: o.description });
}

/**
 * Writes a deck to a file.
 * @returns {{ file: string, bytes: number, slides: number, issues: string[] }}
 */
export function exportDeck(layout, deck, o = {}) {
  const d = deck || defaultDeck(layout, o);
  const html = deckHTML(layout, d, o);
  const file = resolve(o.file || 'lecture.html');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return { file, bytes: Buffer.byteLength(html), slides: d.slides.length, issues: checkDeck(d, layout), mode: o.mode || 'inline' };
}

/** Writes a one-slide 3D viewer of a station. */
export function exportViewer(layout, o = {}) {
  return exportDeck(layout, viewerDeck(layout, o), o);
}
