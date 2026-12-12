/**
 * power-grid-library/diagrams: the diagram library (the third library, next to
 * the equipment library and the page component library). Importing it
 * registers the built-in kinds:
 *
 *   curve, bars, pq, nadir, wave, phasor, chart, trend, single-line, block
 *
 * ./kit.js draws them (browser and Node), ./check.js tests them (F1–F3),
 * ./station.js makes the single-line diagram of a station, ./page.js builds a
 * diagram page without 3D.
 */
import './kinds/index.js';

export { diagramKit, DIAGRAM_KIT_JS } from './kit.js';
export { K, defineDiagram, getDiagram, listDiagrams, checkDiagramFields, elementsOf, diagramTriggers, impliedAction, diagramSchema, COMMON_FIELDS } from './registry.js';
export { checkDiagram, checkDiagramList, checkDeckDiagrams, deckDiagrams, pageDiagrams, diagramOfBlock } from './check.js';
export { stationSingleLine, stationRatings, resolveStationDiagram, stationBreakers } from './station.js';
export { diagramCatalog, diagramsMarkdown, DIAGRAM_ACTIONS } from './catalog.js';
export { DIAGRAM_CSS } from './style.js';
export { diagramPage, readDiagramPage, checkDiagramPage, checkPageLinks, DIAGRAM_PAGE_FORMAT, DIAGRAM_PAGE_SCHEMA, DIAGRAM_PAGE_JS, EXAMPLE_PAGE } from './page.js';
export * from './kinds/index.js';
