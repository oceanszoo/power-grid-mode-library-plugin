/**
 * Machine-readable catalogue of the registered equipment types, for AI agents
 * and documentation. Works in Node and in browsers (no three.js needed).
 */
import { listEquipmentTypes, getEquipmentType, resolveParams, resolveParts } from '../core/registry.js';
import { resolvePorts } from '../core/ports.js';
import { fmtVoltage } from '../core/units.js';

function portInfo(p) {
  const out = { id: p.id, kind: p.kind, label: p.label };
  if (p.kind !== 'data') {
    out.voltage = p.voltage;
    out.voltageText = p.range ? `DC ${Math.round(p.range[0])}–${Math.round(p.range[1])} V` : `${p.kind.toUpperCase()} ${fmtVoltage(p.voltage)}`;
    if (p.range) out.range = p.range.map((x) => Math.round(x));
  }
  if (p.optional) out.optional = true;
  return out;
}

function paramInfo(s) {
  const o = { default: s.default };
  for (const k of ['min', 'max', 'unit', 'options', 'integer']) if (s[k] !== undefined) o[k] = s[k];
  o.label = s.label;
  return o;
}

/**
 * @param {string} [type] one type id for full detail; all types when missing
 * @returns {object[]|object}
 */
export function catalog(type) {
  const one = (def) => {
    const p = resolveParams(def, {});
    let ports = [];
    try { ports = resolvePorts(def, p).map(portInfo); } catch (e) { ports = [{ error: e.message }]; }
    return {
      type: def.type,
      name: def.name,
      role: def.role,
      category: def.category,
      description: def.description,
      params: Object.fromEntries(Object.entries(def.params).map(([k, s]) => [k, paramInfo(s)])),
      ports,
      breakers: typeof def.breakers === 'function' ? def.breakers(p) : [],
      parts: resolveParts(def, p).map((x) => ({ id: x.id, name: x.name, group: x.group, count: x.copies.length, ...(x.path ? { path: x.path } : {}), ...(x.breaker ? { breaker: x.breaker } : {}), description: x.description, ...(x.specs ? { specs: x.specs(p, 0) } : {}) })),
    };
  };
  if (type) {
    const def = getEquipmentType(type);
    if (!def) throw new Error(`Unknown equipment type "${type}". Known types: ${listEquipmentTypes().map((d) => d.type).join(', ')}`);
    return one(def);
  }
  return listEquipmentTypes().map(one);
}

/** The catalogue as a Markdown reference (used to generate the skill files). */
export function catalogMarkdown() {
  const rows = catalog().map((t) => {
    const params = Object.entries(t.params).map(([k, s]) => `\`${k}\`=${JSON.stringify(s.default)}${s.unit ? ' ' + s.unit : ''}${s.options ? ' (' + s.options.join('/') + ')' : s.min !== undefined ? ` (${s.min}–${s.max})` : ''}`).join(', ');
    const ports = t.ports.map((p) => `\`${p.id}\` ${p.kind === 'data' ? 'data' : p.voltageText}${p.optional ? ' (optional)' : ''}`).join(', ');
    const parts = t.parts.map((x) => `\`${x.id}\`${x.count > 1 ? ' ×' + x.count : ''} ${x.name}${x.path ? ' (power path ' + x.path + ')' : ''}`).join(', ');
    const plates = t.parts.filter((x) => x.specs && x.specs.length).map((x) => `  - \`${x.id}\`: ${x.specs.map(([k, v]) => k + ': ' + v).join('; ')}`).join('\n');
    return `### ${t.type}: ${t.name}\n\nRole: \`${t.role}\`. ${t.description}\n\n- Ports (with default parameters): ${ports}\n- Parameters: ${params}${t.breakers.length ? `\n- Breakers: ${t.breakers.map((b) => '`' + b + '`').join(', ')}` : ''}${parts ? `\n- Sub-devices (focus \`ID:part\`, \`ID:part#2\` for one copy): ${parts}` : ''}${plates ? `\n- Rating plates (default parameters):\n${plates}` : ''}\n`;
  });
  return `# power-grid-library equipment catalogue\n\nGenerated from the registry. Port ids marked "(optional)" may stay free. Port counts that depend on parameters (switchgear feeders f1…fN, MV power station dc1…dcN, combiner in1…inN, transformer lv or lv1+lv2) are shown for the default parameters. Sub-device counts also follow the parameters (racks, panels, inputs).\n\n${rows.join('\n')}`;
}
