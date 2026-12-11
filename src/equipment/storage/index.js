/**
 * Storage module (BESS): battery containers, PCS, DC combiners and MV power
 * stations. It needs the grid module, which it registers too.
 *   import 'power-grid-library/equipment/storage';
 */
import '../grid/index.js';
import batteryContainer from './battery-container.js';
import pcs from './pcs.js';
import mvSkid from './mv-skid.js';
import dcCombiner from './dc-combiner.js';

export const storageEquipment = [batteryContainer, pcs, dcCombiner, mvSkid];
export { batteryContainer, pcs, mvSkid, dcCombiner };
