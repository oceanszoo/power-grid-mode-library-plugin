/**
 * Page component registry: the second library of power-grid-library.
 *
 * The equipment library has the 3D models; this library has the HTML units a
 * lecture page is made of: the model area, the title, text boxes, lists,
 * buttons, captions, live values, step lists. Each unit is a "component type"
 * registered with defineComponent(), the same way equipment types are
 * registered with defineEquipment(). A type says:
 *  - its fields (JSON Schema) and an example,
 *  - where it may stand: in the text panel or over the model area ("stage"),
 *  - which links and buttons it holds (so the self-check can test them),
 *  - how it renders: a pure function from the block JSON to HTML text (no DOM
 *    here, so Node can check and document it), plus its CSS.
 *
 * An AI agent never writes HTML: it picks components, fills in the text and
 * binds words and buttons to actions on the model (see ./actions.js). The deck
 * runtime draws them; the self-check (rules U1, U2, R2) tests them.
 */

const types = new Map();

/** Where a component may stand. */
export const REGIONS = Object.freeze(['panel', 'stage']);

/** Slide layouts (the deck field "kind"): where the model area and the text panel are. */
export const LAYOUTS = Object.freeze({
  split: { name: 'Split', description: 'Model area on the left, text panel on the right (default).', panel: 'right column', stage: 'left' },
  full: { name: 'Full model', description: 'The model area fills the slide; the text panel is a card at the top left.', panel: 'card, top left', stage: 'whole slide' },
  title: { name: 'Title', description: 'Big title over the model area (first slide).', panel: 'bottom band', stage: 'whole slide' },
  text: { name: 'Text only', description: 'Text in the middle, the model area dimmed behind it.', panel: 'centre', stage: 'dimmed' },
  explore: { name: 'Explore', description: 'The model area with a control card (power, EMS strategy, labels, events) at the top right.', panel: 'card, top right', stage: 'whole slide' },
  diagram: { name: 'Diagram', description: 'A board of diagrams fills the left (the diagram blocks and the blocks with at: "stage"); the live 3D model is a window at the top right, the text panel below it.', panel: 'right column, below the model', stage: 'window, top right', board: 'left' },
});

/** Fields every placeable component has. */
export const COMMON_FIELDS = Object.freeze({
  id: { type: 'string', description: 'Name of this unit, so actions can write into it (say + box), show or hide it.' },
  at: { type: 'string', enum: REGIONS, description: 'panel (default): in the text panel, after the slide text. stage: a card over the model area.' },
  hidden: { type: 'boolean', description: 'Hidden until an action shows it ({ "show": "<id>" }).' },
});

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Registers a component type. Returns the frozen definition. Registering the
 * same type again replaces it.
 * @param {object} def { type, name, description, category, placement: 'block'|'fixed',
 *   fields, required, example, slideFields, triggers(block), render(block, ctx), value?(block, ctx), css }
 */
export function defineComponent(def) {
  if (!def || typeof def.type !== 'string' || !/^[a-z][a-z0-9-]*$/.test(def.type)) throw new Error('defineComponent: "type" must be a lower-case id like "buttons"');
  if (!def.name) throw new Error(`defineComponent(${def.type}): "name" is required`);
  if (!def.description) throw new Error(`defineComponent(${def.type}): "description" is required`);
  const placement = def.placement || 'block';
  if (!['block', 'fixed'].includes(placement)) throw new Error(`defineComponent(${def.type}): placement must be "block" or "fixed"`);
  if (placement === 'block' && typeof def.render !== 'function') throw new Error(`defineComponent(${def.type}): a block component needs render(block, ctx)`);
  const fields = placement === 'block' ? { ...COMMON_FIELDS, ...(def.fields || {}) } : { ...(def.fields || {}) };
  const out = Object.freeze({
    category: 'text',
    required: [],
    slideFields: [],
    css: '',
    triggers: () => [],
    ...def,
    placement,
    fields: Object.freeze(fields),
  });
  types.set(def.type, out);
  return out;
}

export function getComponent(type) {
  return types.get(type) || null;
}

/** All registered component types (fixed ones first). */
export function listComponents() {
  return [...types.values()].sort((a, b) => (a.placement === b.placement ? 0 : a.placement === 'fixed' ? -1 : 1));
}

/** JSON Schema of one block (placeable component) of a slide's "blocks" list. */
export function blockSchema() {
  return {
    description: 'A page component from the component library (pgl_components). "type" picks it; the other fields are its text and bindings.',
    anyOf: listComponents().filter((c) => c.placement === 'block').map((c) => ({
      type: 'object',
      description: `${c.name}: ${c.description}`,
      properties: { type: { const: c.type }, ...c.fields },
      required: ['type', ...c.required],
      additionalProperties: false,
    })),
  };
}

/** CSS of every registered component (the deck runtime adds it to the page once). */
export function componentCSS() {
  return listComponents().map((c) => c.css || '').join('\n');
}

/** Shared helpers for render functions. */
export const html = { esc };

/**
 * Checks the blocks of a deck against the library (rule U1): known types,
 * known fields, required fields, regions, unique ids per slide.
 * @returns {string[]} problems
 */
export function checkComponents(deck) {
  const out = [];
  (deck?.slides || []).forEach((s, i) => {
    const N = `Slide ${i + 1}`;
    if (s.blocks == null) return;
    if (!Array.isArray(s.blocks)) { out.push(`${N}: "blocks" must be a list of components.`); return; }
    const ids = new Set();
    s.blocks.forEach((b, k) => {
      const W = `${N}, block ${k + 1}`;
      if (!b || typeof b !== 'object' || Array.isArray(b)) { out.push(`${W}: must be an object { "type": … }.`); return; }
      const c = getComponent(b.type);
      if (!c) { out.push(`${W}: "${b.type}" is not a component of the library (components: ${listComponents().filter((x) => x.placement === 'block').map((x) => x.type).join(', ')}).`); return; }
      if (c.placement !== 'block') { out.push(`${W}: "${b.type}" is made by the slide itself (${c.slideFields.join(', ') || 'always there'}), not a block.`); return; }
      for (const f of Object.keys(b)) if (f !== 'type' && !c.fields[f]) out.push(`${W} (${b.type}): unknown field "${f}" (fields: ${Object.keys(c.fields).join(', ')}).`);
      for (const f of c.required) if (b[f] == null || b[f] === '' || (Array.isArray(b[f]) && !b[f].length)) out.push(`${W} (${b.type}): "${f}" is required.`);
      for (const [f, spec] of Object.entries(c.fields)) {
        const v = b[f];
        if (v == null) continue;
        if (spec.enum && !spec.enum.includes(v)) out.push(`${W} (${b.type}): "${f}" must be ${spec.enum.join(', ')} (got ${JSON.stringify(v)}).`);
        else if (spec.type === 'string' && typeof v !== 'string') out.push(`${W} (${b.type}): "${f}" must be text.`);
        else if (spec.type === 'boolean' && typeof v !== 'boolean') out.push(`${W} (${b.type}): "${f}" must be true or false.`);
        else if (spec.type === 'array' && !Array.isArray(v)) out.push(`${W} (${b.type}): "${f}" must be a list.`);
      }
      if (b.at === 'stage' && c.regions && !c.regions.includes('stage')) out.push(`${W} (${b.type}): cannot stand over the model area (at: "stage").`);
      if (b.id != null) {
        if (ids.has(b.id)) out.push(`${W}: two blocks have the id "${b.id}".`);
        ids.add(b.id);
      }
      if (typeof c.check === 'function') for (const p of c.check(b, s, i) || []) out.push(`${W} (${b.type}): ${p}`);
    });
  });
  return out;
}
