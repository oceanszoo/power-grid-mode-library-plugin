/**
 * Grid module: equipment shared by every kind of plant (transformers,
 * switchgear, grid connection, auxiliary supply, EMS / SCADA, STATCOM, HV switchyard
 * bay, gas-insulated switchgear (GIS), grounding transformer, protection and
 * metering panels, DC system, and see-through buildings for indoor equipment).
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
import gis from './gis.js';
import building from './building.js';

export const gridEquipment = [transformer, svg, switchgear, auxTransformer, ems, grid, hvBay, gis, groundingTransformer, protectionPanels, dcSystem, building];
export { transformer, switchgear, auxTransformer, ems, grid, svg, hvBay, gis, groundingTransformer, protectionPanels, dcSystem, building };
