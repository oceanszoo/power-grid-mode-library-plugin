/**
 * Builds a single equipment model as a plain three.js Group, without a station.
 * Useful for catalogues, thumbnails or your own scenes.
 *
 *   const group = buildEquipmentModel('transformer', { ratedMVA: 10 }, 'high');
 *   scene.add(group);
 */
import { getEquipmentType, resolveParams, LEVELS } from '../core/registry.js';
import { Builder } from './Builder.js';
import { MaterialLibrary } from './materials.js';
import { bakeObject, bakedToGroup } from './bake.js';

let shared = null;

export function buildEquipmentModel(type, params = {}, level = 'high', o = {}) {
  const def = getEquipmentType(type);
  if (!def) throw new Error(`Unknown equipment type "${type}"`);
  const p = resolveParams(def, params);
  const lv = def.build[level] ? level : LEVELS.find((l) => def.build[l]);
  const materials = o.materials || (shared ||= new MaterialLibrary());
  const b = new Builder(materials, lv);
  def.build[lv](b, p);
  const g = o.bake === false ? b.root : bakedToGroup(bakeObject(b.root));
  g.name = type;
  g.userData.params = p;
  return g;
}
