/**
 * power-grid-library/agent: everything an AI agent needs to go from plain text
 * to a finished lecture (Node). For the browser runtime see ./deck-runtime.js.
 *
 *   import { createToolbox } from 'power-grid-library/agent';
 *   const tb = createToolbox({ outDir: 'out' });
 *   tb.run('pgl_build_lecture', { text: '20 MW / 40 MWh, 138 kV, with a STATCOM' });
 */
import '../equipment/index.js';

export { designStation, normalizeSpec, DESIGN_SPEC_SCHEMA } from '../core/design.js';
export { catalog, catalogMarkdown } from './catalog.js';
export { checkLayout, planSVG } from './check.js';
export { parseDescription } from './parse.js';
export { defaultDeck, checkDeck, equipmentDeck, partsOfType, DECK_SCHEMA, DECK_FORMAT } from './deck.js';
export { deckShell, scriptJSON, scriptCode } from './shell.js';
export { deckHTML, exportDeck, exportViewer, viewerDeck, runtimeSource, RUNTIME_PATH, CDN_BASE } from './export.js';
export { selfCheck, selfCheckSummary, formatReport, readLectureHTML, ASK_USER } from './selfcheck.js';
export { createToolbox, toolDefinitions, anthropicTools, openAITools, mcpTools, stationFor } from './tools.js';
export { equipmentIntro, introIndex, introData, checkIntro, INTRO_TYPES } from './intro/page.js';
export { createGate, askBlock, fileStore, memoryStore, gateMode, READ_ONLY_TOOLS, NEXT_STEPS } from './permission.js';
export { setupHooks, SETUP_AGENTS } from './setup.js';
