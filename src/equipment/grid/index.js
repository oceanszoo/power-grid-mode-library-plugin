/**
 * Grid module: equipment shared by every kind of plant (transformers,
 * switchgear, grid connection, auxiliary supply, EMS / SCADA, SVG).
 *   import 'power-grid-library/equipment/grid';
 */
import transformer from './transformer.js';
import switchgear from './switchgear.js';
import auxTransformer from './aux-transformer.js';
import ems from './ems.js';
import grid from './grid.js';
import svg from './svg.js';

export const gridEquipment = [transformer, svg, switchgear, auxTransformer, ems, grid];
export { transformer, switchgear, auxTransformer, ems, grid, svg };
