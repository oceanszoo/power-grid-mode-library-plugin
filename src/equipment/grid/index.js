/**
 * Grid module: equipment shared by every kind of plant (transformers,
 * switchgear, grid connection, auxiliary supply, EMS / SCADA, SVG, HV switchyard
 * bay, grounding transformer, protection and metering panels, DC system).
 *   import 'power-grid-library/equipment/grid';
 */
import transformer from './transformer.js';
import switchgear from './switchgear.js';
import auxTransformer from './aux-transformer.js';
import ems from './ems.js';
import grid from './grid.js';
import svg from './svg.js';
import hvBay from './hv-bay.js';
import groundingTransformer from './grounding-transformer.js';
import protectionPanels from './protection-panels.js';
import dcSystem from './dc-system.js';

export const gridEquipment = [transformer, svg, switchgear, auxTransformer, ems, grid, hvBay, groundingTransformer, protectionPanels, dcSystem];
export { transformer, switchgear, auxTransformer, ems, grid, svg, hvBay, groundingTransformer, protectionPanels, dcSystem };
