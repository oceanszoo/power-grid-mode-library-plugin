/**
 * Registers all built-in equipment modules. Importing this module once is
 * enough; `import 'power-grid-library'` does it for you.
 *
 * Modules (one folder each, more will follow: solar, wind, substation …):
 *   grid/     transformers, switchgear, grid connection, auxiliary supply, EMS, STATCOM
 *   storage/  battery containers, PCS, DC combiners, MV power stations
 */
import { gridEquipment } from './grid/index.js';
import { storageEquipment } from './storage/index.js';

export const MODULES = Object.freeze({ grid: gridEquipment, storage: storageEquipment });
export const builtInEquipment = [...storageEquipment, ...gridEquipment];

export * from './grid/index.js';
export * from './storage/index.js';
export { transformerBody, lattice, cabinetDoors } from './parts.js';
