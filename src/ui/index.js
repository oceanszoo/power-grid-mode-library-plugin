/**
 * power-grid-library/ui: the page component library (the second library, next
 * to the equipment library). Importing it registers the built-in components.
 *
 *   model, title, live   made by every slide from its fields
 *   text, list, buttons, caption, value, steps, diagram   placed with the slide field "blocks"
 *
 * Words, buttons, steps and clicks on the model are bound to actions on the
 * model with ./actions.js (the dispatching engine's vocabulary and checks).
 */
import { modelArea } from './components/model.js';
import { titleUnit } from './components/title.js';
import { liveCard } from './components/live.js';
import { textBox } from './components/text.js';
import { listUnit } from './components/list.js';
import { buttonRow } from './components/buttons.js';
import { captionUnit } from './components/caption.js';
import { valueTile, VALUE_KEYS } from './components/value.js';
import { stepList } from './components/steps.js';
import { diagramUnit } from './components/diagram.js';

export const builtInComponents = [modelArea, titleUnit, textBox, listUnit, buttonRow, captionUnit, valueTile, stepList, diagramUnit, liveCard];
export { VALUE_KEYS };
export * from './registry.js';
export * from './actions.js';
export { componentCatalog, componentsMarkdown } from './catalog.js';
