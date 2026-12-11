/**
 * Lecture decks: a slide outline that drives the 3D station (camera, mode,
 * breakers, live values). defaultDeck(layout) writes a complete lecture on the
 * electrical side of the station from its real numbers; an AI agent can then
 * rewrite the text, translate it, reorder or add slides.
 */
import { StationModel } from '../core/model.js';

export const DECK_FORMAT = 'power-grid-library/deck@1';

const SLIDE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Slide title.' },
    kind: { type: 'string', enum: ['title', 'split', 'full', 'text', 'explore'], description: 'title: big title over the 3D view. split: 3D left, text and live values right (default). full: 3D fills the slide, text in a small card. text: text only. explore: 3D with station panel and controls.' },
    subtitle: { type: 'string' },
    bullets: { type: 'array', items: { type: 'string' }, description: '2 to 6 short points.' },
    body: { type: 'string', description: 'A short paragraph (optional).' },
    notes: { type: 'string', description: 'Speaker notes (press N to show).' },
    focus: { type: 'string', description: '"overview", an equipment id (e.g. "T1", "BLK3/SK") or a type id (e.g. "pcs", "switchgear": the first one of that type).' },
    view: { type: 'object', description: 'Exact camera: { "position": [x,y,z], "target": [x,y,z] } in metres. Overrides focus.' },
    mode: { type: 'string', enum: ['charge', 'idle', 'discharge'], description: 'Operating mode while the slide is shown.' },
    strategy: { type: 'string', enum: ['manual', 'time-shift', 'frequency'], description: 'EMS strategy while the slide is shown (default manual).' },
    powerPct: { type: 'number', minimum: 0, maximum: 100, description: 'Power as % of the rated power (default 80).' },
    speed: { type: 'number', description: 'Simulated seconds per real second (default 60; 600 or more shows a day pass).' },
    openBreakers: { type: 'array', items: { type: 'string' }, description: 'Breakers open on this slide, as "ID.port", e.g. "SWG.f1".' },
    event: { type: 'string', enum: ['frequency-drop'], description: 'Something that happens 1.5 s after the slide opens.' },
    live: { description: '"auto" (default), "station", "equipment", "none", or a list of station values: P, Q, pf, soc, energy, losses, frequency, clock, target.' },
    labels: { type: 'boolean' },
    flow: { type: 'boolean', description: 'Animated power flow on cables.' },
    data: { type: 'boolean', description: 'Show EMS data links.' },
    autoRotate: { type: 'boolean' },
    lod: { type: 'string', enum: ['auto', 'high', 'medium', 'low'] },
  },
  required: ['title'],
  additionalProperties: false,
};

export const DECK_SCHEMA = Object.freeze({
  type: 'object',
  description: 'A lecture deck: slides that show and animate one station.',
  properties: {
    format: { const: DECK_FORMAT },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    author: { type: 'string' },
    date: { type: 'string' },
    lang: { type: 'string', description: 'BCP 47 language tag of the slide text, e.g. "en", "zh-CN".' },
    theme: { type: 'string', enum: ['dark', 'light', 'auto'], description: 'Default dark (best on projectors).' },
    slides: { type: 'array', items: SLIDE_SCHEMA, minItems: 1 },
  },
  required: ['slides'],
  additionalProperties: false,
});

const f = (x, d = 1) => {
  const v = Math.round(x * 10 ** d) / 10 ** d;
  return v.toLocaleString('en-US', { maximumFractionDigits: d });
};
const kv = (v) => (v >= 1000 ? f(v / 1000, v % 1000 ? 1 : 0) + ' kV' : f(v, 0) + ' V');

/**
 * Builds a full lecture outline for a station.
 * @param {object} layout station layout JSON
 * @param {object} [o] { title, subtitle, author, date }
 */
export function defaultDeck(layout, o = {}) {
  const m = new StationModel(layout);
  const all = [...m.equipment.values()];
  const ofType = (t) => all.filter((e) => e.type === t);
  const first = (t) => ofType(t)[0];
  const bat = first('battery-container');
  const pcs = first('pcs');
  const skid = first('mv-skid');
  const conv = pcs || skid;
  const comb = first('dc-combiner');
  const trs = ofType('transformer');
  const stepUp = trs.find((t) => t.params.lvVoltage < 1000);
  const mainTx = trs.find((t) => t.params.lvVoltage >= 1000);
  const swg = first('switchgear');
  const grid = first('grid');
  const aux = first('aux-transformer');
  const svg = first('svg');
  const ems = first('ems');
  const storages = m.byRole('storage');
  const convs = m.byRole('converter').filter((c) => c.type !== 'svg');
  const P = convs.reduce((a, c) => a + (c.electrical.pMaxMW || 0), 0);
  const E = storages.reduce((a, s) => a + (s.electrical.energyMWh || 0), 0);
  const nPcs = ofType('pcs').length + ofType('mv-skid').reduce((a, s) => a + s.params.pcsCount, 0);
  const gridV = grid ? grid.params.voltage : 35000;
  const mvV = swg ? swg.params.voltage : gridV;
  const slides = [];

  slides.push({
    kind: 'title',
    title: o.title || m.name,
    subtitle: o.subtitle || 'The electrical side of a battery energy storage station',
    focus: 'overview',
    autoRotate: true,
    mode: 'discharge',
    labels: false,
    notes: 'Welcome. Today we follow the energy through a real storage station, from the battery cells to the grid. Every number on the following slides comes from the live model.',
  });

  slides.push({
    title: 'The station at a glance',
    focus: 'overview',
    mode: 'discharge',
    live: 'station',
    bullets: [
      `${f(P)} MW rated power, ${f(E)} MWh energy: ${f(E / Math.max(P, 0.01), 1)} hours at full power`,
      `${storages.length} battery container${storages.length > 1 ? 's' : ''}${bat ? `, ${f(bat.params.energyMWh, 2)} MWh each (${bat.params.chemistry})` : ''}`,
      `${nPcs} power conversion system${nPcs > 1 ? 's' : ''} (PCS)${skid ? ` in ${ofType('mv-skid').length} MV power stations` : ''}`,
      `Collection at ${kv(mvV)}, grid connection at ${kv(gridV)}`,
      `${all.length} pieces of equipment, ${m.connections.filter((c) => c.valid).length} connections, all checked automatically`,
    ],
    notes: 'This is the whole site. Drag to rotate, scroll to zoom. The numbers on the right are live: the model is running a power-flow simulation right now.',
  });

  const path = ['Battery (DC)', comb ? 'DC combiner' : null, skid ? 'PCS in the MV power station: DC → AC' : 'PCS: DC → AC', stepUp ? `Step-up transformer ${kv(stepUp.params.lvVoltage)}/${kv(stepUp.params.hvVoltage)}` : skid ? `Skid transformer to ${kv(skid.params.mvVoltage)}` : null, swg ? `MV switchgear ${kv(mvV)}` : null, mainTx ? `Main transformer ${kv(mainTx.params.lvVoltage)}/${kv(mainTx.params.hvVoltage)}` : null, `Grid ${kv(gridV)}`].filter(Boolean);
  slides.push({
    kind: 'full',
    title: 'The power path: from cell to grid',
    focus: 'overview',
    mode: 'discharge',
    flow: true,
    bullets: path,
    notes: 'Follow the moving dots: their colour is the voltage level. Orange is DC, cyan is low-voltage AC, violet is medium voltage, pink is high voltage. Their speed shows how loaded each cable is.',
  });

  if (bat) {
    const el = bat.electrical;
    slides.push({
      title: 'Battery container and BMS',
      focus: bat.id,
      mode: 'discharge',
      live: 'equipment',
      bullets: [
        `${bat.params.racks} racks in parallel, ${bat.params.cellsSeries} cells in series per rack (${bat.params.chemistry})`,
        `DC voltage window about ${f(el.vMin ?? bat.ports.get('dc').range?.[0] ?? 0, 0)}–${f(el.vMax ?? bat.ports.get('dc').range?.[1] ?? 0, 0)} V, depending on the state of charge`,
        `${f(bat.params.energyMWh, 2)} MWh, up to ${f(bat.params.energyMWh * bat.params.cRate, 2)} MW (${bat.params.cRate} C)`,
        `The BMS keeps the SOC between ${f(bat.params.socMin * 100, 0)} % and ${f(bat.params.socMax * 100, 0)} % and limits the power near empty and full`,
      ],
      notes: 'The container holds the racks, the battery management system, cooling and fire protection. Electrically it is one DC source whose voltage changes with the state of charge.',
    });
  }
  if (comb) {
    slides.push({
      title: 'DC combiner',
      focus: comb.id,
      live: 'equipment',
      bullets: [
        `${comb.params.inputs} battery containers joined on one DC busbar`,
        'A fuse and a switch-disconnector for each input',
        'One PCS can then use several containers: longer duration with the same power',
      ],
      notes: 'DC coupling: more energy per PCS. All inputs must have the same voltage window.',
    });
  }
  if (conv) {
    const isSkid = conv.type === 'mv-skid';
    slides.push({
      title: isSkid ? 'MV power station: PCS, transformer and RMU' : 'Power conversion system (PCS)',
      focus: conv.id,
      mode: 'discharge',
      live: 'equipment',
      bullets: isSkid ? [
        `${conv.params.pcsCount} PCS of ${f(conv.params.pcsMW, 2)} MW, a step-up transformer and a ring main unit on one skid`,
        `DC in from the containers, ${kv(conv.params.mvVoltage)} AC out`,
        'Skids are chained on one MV feeder through their RMU (in → out)',
        `Efficiency PCS + transformer about ${f(conv.params.eta * 100, 1)} %`,
      ] : [
        'Bidirectional: inverter when discharging, rectifier when charging',
        `${f(conv.params.pMaxMW, 2)} MW, ${f(conv.params.ratedMVA, 2)} MVA, ${kv(conv.params.acVoltage)} AC, DC ${f(conv.params.dcMin, 0)}–${f(conv.params.dcMax, 0)} V`,
        'Follows the P and Q set-points from the EMS, inside the limits from the BMS',
        `Efficiency about ${f(conv.params.eta * 100, 1)} % at rated power`,
      ],
      notes: 'Watch the live values: DC power in, AC power out. The difference is the conversion loss.',
    });
  }
  if (stepUp) {
    slides.push({
      title: 'Step-up transformer',
      focus: stepUp.id,
      live: 'equipment',
      bullets: [
        `${f(stepUp.params.ratedMVA, 2)} MVA, ${kv(stepUp.params.hvVoltage)} / ${kv(stepUp.params.lvVoltage)}${stepUp.params.lvWindings === 2 ? ', two LV windings for two PCS' : ''}`,
        `Vector group ${stepUp.params.vectorGroup}, impedance ${f(stepUp.params.uk * 100, 1)} %, cooling ${stepUp.params.cooling}`,
        'No-load (iron) losses all the time, load (copper) losses grow with the square of the load',
      ],
      notes: 'Higher voltage means lower current for the same power, and so smaller cables and lower losses.',
    });
  }
  if (swg) {
    slides.push({
      title: `${kv(mvV)} switchgear`,
      focus: swg.id,
      live: 'equipment',
      bullets: [
        `${swg.params.feeders} feeder panels collect the storage feeders on the busbar (${swg.params.busbarCurrent} A)`,
        'Each panel: vacuum circuit breaker, current transformers and protection relays',
        `${swg.params.aux ? 'An auxiliary panel feeds the station service transformer. ' : ''}The line panel goes to the ${mainTx ? 'main transformer' : 'grid'}`,
      ],
      notes: 'On the next slide we open one feeder breaker and watch what happens.',
    });
    const fid = [...swg.ports.keys()].find((k) => /^f\d+$/.test(k) && (swg.links.get(k) || []).length);
    if (fid) {
      slides.push({
        kind: 'full',
        title: 'What happens when a feeder breaker opens',
        focus: 'overview',
        mode: 'discharge',
        openBreakers: [`${swg.id}.${fid}`],
        live: 'station',
        bullets: [
          `Breaker ${swg.id}.${fid} is open: everything behind it has no voltage (grey lamps)`,
          'The EMS moves the set-point to the PCS that are still connected',
          'The power at the grid drops only if the others reach their limit',
        ],
        notes: 'Look at the status lamps and the power at the grid connection. Then go back one slide: the breaker closes again.',
      });
    }
  }
  if (mainTx) {
    slides.push({
      title: 'Main transformer',
      focus: mainTx.id,
      live: 'equipment',
      bullets: [
        `${f(mainTx.params.ratedMVA, 1)} MVA, ${kv(mainTx.params.hvVoltage)} / ${kv(mainTx.params.lvVoltage)}`,
        `Impedance ${f(mainTx.params.uk * 100, 1)} %, cooling ${mainTx.params.cooling}`,
        'Connects the collection system to the grid voltage',
      ],
      notes: 'The largest single piece of equipment and often the critical path in a project.',
    });
  }
  if (grid) {
    slides.push({
      title: 'Grid connection (point of connection)',
      focus: grid.id,
      live: 'station',
      bullets: [
        `${kv(gridV)}, ${grid.params.frequency} Hz, short-circuit power ${f(grid.params.scMVA, 0)} MVA`,
        'Here the station must meet the grid code: power, reactive power, frequency response',
        'The EMS holds the set-point at this point, so all losses inside the station are made up',
      ],
      notes: 'Everything we measured before ends here. The grid operator only sees this point.',
    });
  }
  if (svg) {
    slides.push({
      title: 'SVG / STATCOM',
      focus: svg.id,
      live: 'equipment',
      bullets: [`${f(svg.params.ratedMvar, 1)} Mvar of fast reactive power`, 'Holds the voltage and the power factor at the grid connection', 'No energy storage needed: it only exchanges reactive power'],
      notes: 'Reactive power support is often a grid-code requirement for large stations.',
    });
  }
  if (aux) {
    slides.push({
      title: 'Auxiliary supply',
      focus: aux.id,
      live: 'equipment',
      bullets: [`${f(aux.params.ratedKVA, 0)} kVA, ${kv(aux.params.hvVoltage)} / ${kv(aux.params.lvVoltage)}`, `About ${f(aux.params.loadKW, 0)} kW for cooling, fire protection, lighting and control`, 'This load counts against the round-trip efficiency'],
      notes: 'In hot climates the cooling load can be the largest loss of the station.',
    });
  }
  if (ems) {
    slides.push({
      title: 'EMS: the brain of the station',
      focus: ems.id,
      strategy: 'time-shift',
      speed: 900,
      live: 'station',
      data: true,
      bullets: ['Sends P and Q set-points to every PCS (green data links)', 'Shares the power by state of charge and respects the BMS limits', 'Here: time shift. It charges at night (low price) and discharges at the evening peak', 'Watch the clock: one simulated day passes in about 1.5 minutes'],
      notes: 'The EMS strategy decides how the station earns money. Other strategies: frequency regulation, peak shaving, schedules from the grid operator.',
    });
    slides.push({
      kind: 'full',
      title: 'Frequency response',
      focus: 'overview',
      strategy: 'frequency',
      event: 'frequency-drop',
      live: ['frequency', 'P', 'target', 'soc'],
      bullets: ['A large power plant trips: the grid frequency drops', 'The station follows a droop curve and discharges within a second', 'When the frequency recovers, the power goes back to zero'],
      notes: 'The drop starts 1.5 seconds after the slide opens. Batteries are the fastest resource on the grid for this service.',
    });
  }
  slides.push({
    kind: 'full',
    title: 'Charging from the grid',
    focus: 'overview',
    mode: 'charge',
    live: 'station',
    bullets: ['The same path backwards: grid → transformers → PCS (now a rectifier) → batteries', 'The power at the grid is negative: the station is a load', 'Losses are paid twice in one cycle: when charging and when discharging'],
    notes: 'Compare the losses with the discharge case.',
  });
  slides.push({
    title: 'Losses and efficiency',
    focus: 'overview',
    mode: 'discharge',
    live: ['P', 'losses', 'soc', 'energy'],
    bullets: ['PCS conversion losses', 'Transformer no-load and load losses', 'Cable losses (I²R)', 'Auxiliary supply for cooling and control', 'Round-trip efficiency of a whole station: typically 82 to 88 %'],
    notes: 'The live table shows each loss for the current operating point.',
  });
  slides.push({
    kind: 'text',
    title: 'Summary',
    bullets: [
      `${f(P)} MW / ${f(E)} MWh, ${storages.length} containers, ${nPcs} PCS`,
      `Voltage levels: DC → ${conv && conv.type === 'pcs' ? kv(conv.params.acVoltage) + ' → ' : ''}${kv(mvV)}${mainTx ? ' → ' + kv(gridV) : ''}`,
      'Battery and BMS store the energy, the PCS converts it, transformers raise the voltage, the switchgear protects, the EMS controls',
      'Every value in this lecture came from the live model',
    ],
    notes: 'Questions?',
  });
  slides.push({
    kind: 'explore',
    title: 'Explore the station',
    focus: 'overview',
    live: 'station',
    notes: 'Free exploration: click any equipment for its live values, use the controls to charge and discharge.',
  });

  return {
    format: DECK_FORMAT,
    title: o.title || m.name,
    subtitle: o.subtitle || 'The electrical side of a battery energy storage station',
    ...(o.author ? { author: o.author } : {}),
    ...(o.date ? { date: o.date } : {}),
    lang: o.lang || 'en',
    theme: o.theme || 'dark',
    slides,
  };
}

/** Light checks of a deck against a station; returns readable problems. */
export function checkDeck(deck, layout) {
  const out = [];
  if (!deck || !Array.isArray(deck.slides) || !deck.slides.length) return ['The deck needs a "slides" array with at least one slide.'];
  const m = new StationModel(layout);
  const types = new Set([...m.equipment.values()].map((e) => e.type));
  deck.slides.forEach((s, i) => {
    const n = `Slide ${i + 1}`;
    if (!s.title) out.push(`${n}: missing "title".`);
    if (s.focus && s.focus !== 'overview' && !m.get(s.focus) && !types.has(s.focus)) out.push(`${n}: focus "${s.focus}" is not an equipment id or a type in this station.`);
    for (const b of s.openBreakers || []) {
      const [id, port] = String(b).split('.');
      const e = m.get(id);
      if (!e || !e.breakers.has(port)) out.push(`${n}: "${b}" is not a breaker of this station.`);
    }
    if (s.kind && !['title', 'split', 'full', 'text', 'explore'].includes(s.kind)) out.push(`${n}: unknown kind "${s.kind}".`);
  });
  return out;
}
