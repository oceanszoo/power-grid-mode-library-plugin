/**
 * Lecture decks: a slide outline that drives the 3D station (camera, mode,
 * breakers, live values). defaultDeck(layout) writes a complete lecture on the
 * electrical side of the station from its real numbers; an AI agent can then
 * rewrite the text, translate it, reorder or add slides.
 */
import { StationModel } from '../core/model.js';
import { dcCells } from '../equipment/grid/dc-system.js';
import { getEquipmentType, resolveParams, resolveParts } from '../core/registry.js';
import { interactionSlideSchema, ACTION_SCHEMA, checkInteractions, checkComponents } from '../ui/index.js';

export const DECK_FORMAT = 'power-grid-library/deck@1';

const SLIDE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Slide title.' },
    kind: { type: 'string', enum: ['title', 'split', 'full', 'text', 'explore', 'diagram'], description: 'title: big title over the 3D view. split: 3D left, text and live values right (default). full: 3D fills the slide, text in a small card. text: text only. explore: 3D with station panel and controls. diagram: a board of diagrams (diagram blocks) on the left, the live 3D model as a window at the top right, text below it.' },
    subtitle: { type: 'string' },
    bullets: { type: 'array', items: { type: 'string' }, description: '2 to 6 short points.' },
    body: { type: 'string', description: 'A short paragraph (optional).' },
    notes: { type: 'string', description: 'Speaker notes (press N to show).' },
    focus: { type: 'string', description: '"overview", an equipment id (e.g. "T1", "BLK3/SK"), a type id (e.g. "pcs", "switchgear": the first one of that type), or a sub-device "equipment:part" (e.g. "P1:igbt", "pcs:igbt", "SWG:vcb#2" = copy 2). See pgl_catalog for the parts of each type.' },
    parts: { type: 'string', enum: ['whole', 'inside', 'exploded'], description: 'How the focused equipment is drawn. whole: the normal outside model (default for an equipment focus). inside: see-through shell, sub-devices solid in place (default for a sub-device focus). exploded: the sub-devices move apart.' },
    onlyParts: { type: 'array', items: { type: 'string' }, description: 'With parts inside/exploded: draw only these part ids of the focused equipment, e.g. ["dc-link", "igbt", "lcl-filter"].' },
    view: { type: 'object', description: 'Exact camera: { "position": [x,y,z], "target": [x,y,z] } in meters. Overrides focus.' },
    mode: { type: 'string', enum: ['charge', 'idle', 'discharge'], description: 'Operating mode while the slide is shown.' },
    strategy: { type: 'string', enum: ['manual', 'time-shift', 'frequency'], description: 'EMS strategy while the slide is shown (default manual).' },
    powerPct: { type: 'number', minimum: 0, maximum: 100, description: 'Power as % of the rated power (default 80).' },
    speed: { type: 'number', description: 'Simulated seconds per real second (default 60; 600 or more shows a day pass).' },
    openBreakers: { type: 'array', items: { type: 'string' }, description: 'Breakers open on this slide, as "ID.port", e.g. "SWG.f1".' },
    event: { type: 'string', enum: ['frequency-drop', 'earth-fault'], description: 'Something that happens 1.5 s after the slide opens. frequency-drop: the grid frequency dips (use with strategy "frequency"). earth-fault (a ground fault): one phase of the first MV feeder cable touches ground; the fault current returns through the grounded MV neutral (the main transformer\'s neutral grounding reactor, or a grounding transformer and its resistor) and the feeder relay trips the feeder 3 s later (needs a grounded MV neutral).' },
    live: { description: '"auto" (default), "station", "equipment", "part" (live values of the focused sub-device), "none", or a list of station values: P, Q, pf, soc, energy, losses, frequency, clock, target.' },
    labels: { type: 'boolean' },
    flow: { type: 'boolean', description: 'Animated power flow on cables.' },
    data: { type: 'boolean', description: 'Show EMS data links.' },
    autoRotate: { type: 'boolean' },
    lod: { type: 'string', enum: ['auto', 'high', 'medium', 'low'] },
    ...interactionSlideSchema(),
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
    lang: { type: 'string', description: 'BCP 47 language tag of the slide text, e.g. "en", "es-US".' },
    theme: { type: 'string', enum: ['dark', 'light', 'auto'], description: 'Default dark (best on projectors).' },
    slides: { type: 'array', items: SLIDE_SCHEMA, minItems: 1 },
    actions: { type: 'object', additionalProperties: ACTION_SCHEMA, description: 'Named actions every slide can use in links, buttons, steps and triggers.' },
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
  const hvb = first('hv-bay');
  const gisU = first('gis');
  const gt = first('grounding-transformer');
  const prot = first('protection-panels');
  const dcs = first('dc-system');
  const storages = m.byRole('storage');
  const convs = m.byRole('converter').filter((c) => c.type !== 'svg');
  const P = convs.reduce((a, c) => a + (c.electrical.pMaxMW || 0), 0);
  const E = storages.reduce((a, s) => a + (s.electrical.energyMWh || 0), 0);
  const nPcs = ofType('pcs').length + ofType('mv-skid').reduce((a, s) => a + s.params.pcsCount, 0);
  const gridV = grid ? grid.params.voltage : 34500;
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

  const path = [comb ? 'Battery (DC) → DC combiner' : 'Battery (DC)', skid ? 'PCS in the MV power station: DC → AC' : 'PCS: DC → AC', stepUp ? `Step-up transformer ${kv(stepUp.params.lvVoltage)}/${kv(stepUp.params.hvVoltage)}` : skid ? `Skid transformer to ${kv(skid.params.mvVoltage)}` : null, swg ? `MV switchgear ${kv(mvV)}` : null, mainTx ? `Main transformer ${kv(mainTx.params.lvVoltage)}/${kv(mainTx.params.hvVoltage)}` : null, hvb ? `Switchyard bay breaker → grid ${kv(gridV)}` : gisU ? `GIS breaker → grid ${kv(gridV)}` : `Grid ${kv(gridV)}`].filter(Boolean);
  slides.push({
    kind: 'full',
    title: 'The power path: from cell to grid',
    focus: 'overview',
    mode: 'discharge',
    flow: true,
    bullets: path,
    notes: 'Follow the moving dots: their color is the voltage level. Orange is DC, cyan is low-voltage AC, violet is medium voltage, pink is high voltage. Their speed shows how loaded each cable is.',
  });

  if (bat) {
    const el = bat.electrical;
    slides.push({
      title: 'Battery container and BMS',
      focus: bat.id,
      parts: 'inside',
      mode: 'discharge',
      live: 'equipment',
      bullets: [
        `${bat.params.racks} racks in parallel, ${bat.params.cellsSeries} cells in series per rack (${bat.params.chemistry})`,
        `DC voltage window about ${f(el.vMin ?? bat.ports.get('dc').range?.[0] ?? 0, 0)}–${f(el.vMax ?? bat.ports.get('dc').range?.[1] ?? 0, 0)} V, depending on the state of charge`,
        `${f(bat.params.energyMWh, 2)} MWh, up to ${f(bat.params.energyMWh * bat.params.cRate, 2)} MW (${bat.params.cRate} C)`,
        `The BMS keeps the SOC between ${f(bat.params.socMin * 100, 0)} % and ${f(bat.params.socMax * 100, 0)} % and limits the power near empty and full`,
      ],
      notes: 'The walls are see-through: inside are the battery racks, the DC combiner panel and the BMS. The container also holds cooling and fire protection. Electrically it is one DC source whose voltage changes with the state of charge.',
    });
    slides.push({
      title: 'One battery rack',
      focus: `${bat.id}:rack#1`,
      mode: 'discharge',
      live: 'part',
      bullets: [
        `${bat.params.cellsSeries} cells in series, in battery modules stacked in the rack`,
        'The rack BMS unit on top measures every cell voltage and temperature',
        'The switch box at the bottom: fuse and contactor, so the BMS can disconnect the rack',
        `${bat.params.racks} racks in parallel share the current of the container`,
      ],
      notes: 'Rack voltage is the sum of the cell voltages: it rises while charging and falls while discharging. The live values on the right are for this one rack.',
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
      title: isSkid ? 'MV power station: PCS, transformer and MV switchgear' : 'Power conversion system (PCS)',
      focus: conv.id,
      mode: 'discharge',
      live: 'equipment',
      bullets: isSkid ? [
        `${conv.params.pcsCount} PCS of ${f(conv.params.pcsMW, 2)} MW, a step-up transformer and loop-feed MV switchgear on one skid`,
        `DC in from the containers, ${kv(conv.params.mvVoltage)} AC out`,
        'Skids are chained on one MV feeder through their MV switchgear (in → out)',
        `Efficiency PCS + transformer about ${f(conv.params.eta * 100, 1)} %`,
      ] : [
        'Bidirectional: inverter when discharging, rectifier when charging',
        `${f(conv.params.pMaxMW, 2)} MW, ${f(conv.params.ratedMVA, 2)} MVA, ${kv(conv.params.acVoltage)} AC, DC ${f(conv.params.dcMin, 0)}–${f(conv.params.dcMax, 0)} V`,
        'Follows the P and Q set-points from the EMS, inside the limits from the BMS',
        `Efficiency about ${f(conv.params.eta * 100, 1)} % at rated power`,
      ],
      notes: 'Watch the live values: DC power in, AC power out. The difference is the conversion loss.',
    });
    if (isSkid) {
      slides.push({
        title: 'Inside the MV power station',
        focus: conv.id,
        parts: 'exploded',
        mode: 'discharge',
        live: 'equipment',
        bullets: [
          `${conv.params.pcsCount} PCS cabinets: DC from the batteries to low-voltage AC`,
          'Transformer core and windings: low voltage up to ' + kv(conv.params.mvVoltage),
          'Loop-feed MV switchgear: MV switch and protection, in and out on the feeder ring',
        ],
        notes: 'The exploded view pulls the skid apart so each sub-device can be seen. Click one to see its own live values.',
      });
    } else {
      slides.push({
        title: 'Inside the PCS: the power path',
        focus: conv.id,
        parts: 'exploded',
        mode: 'discharge',
        live: 'equipment',
        bullets: [
          'DC switch and fuses: isolate and protect the battery input',
          'DC-link capacitors: keep the DC voltage steady',
          'IGBT bridge: switches thousands of times per second to make AC',
          'LCL filter: smooths the switched voltage into a sine wave',
          'AC breaker: connects to the step-up transformer',
        ],
        notes: 'The exploded view shows the sub-devices in the order the power flows through them during discharge. Click any of them for its live values.',
      });
      slides.push({
        title: 'IGBT power modules',
        focus: `${conv.id}:igbt`,
        mode: 'discharge',
        live: 'part',
        bullets: [
          'Three phase legs, two IGBT switches per leg, on a heat sink',
          'Pulse-width modulation: the switching pattern sets the AC voltage, its phase and its frequency',
          'Discharge: DC → AC (inverter). Charge: AC → DC (rectifier), the same hardware',
          'Most of the PCS losses turn into heat here: the fans and the heat sink remove it',
        ],
        notes: 'This is the heart of the PCS. Switch to Charge with the button below and watch the mode in the live values change.',
      });
    }
  }
  if (stepUp) {
    slides.push({
      title: 'Step-up transformer',
      focus: stepUp.id,
      parts: 'inside',
      live: 'equipment',
      bullets: [
        `${f(stepUp.params.ratedMVA, 2)} MVA, ${kv(stepUp.params.hvVoltage)} / ${kv(stepUp.params.lvVoltage)}${stepUp.params.lvWindings === 2 ? ', two LV windings for two PCS' : ''}`,
        'Inside the tank: a three-limb core, the LV winding inside and the HV winding outside on each limb',
        `Vector group ${stepUp.params.vectorGroup}, impedance ${f(stepUp.params.uk * 100, 1)} %, cooling ${stepUp.params.cooling} through the radiators`,
        'No-load (iron) losses all the time, load (copper) losses grow with the square of the load',
      ],
      notes: 'Higher voltage means lower current for the same power, and so smaller cables and lower losses.',
    });
    if (stepUp.params.lvWindings === 2) slides.push(splitSlide(stepUp, 'PCS', f));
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
      notes: 'Next we look inside one panel, then we open one feeder breaker and watch what happens.',
    });
    slides.push({
      title: 'Inside one panel: breaker, CTs and relay',
      focus: `${swg.id}:vcb#1`,
      mode: 'discharge',
      live: 'part',
      bullets: [
        'Vacuum circuit breaker on a withdrawable truck: switches the load and clears faults',
        'Current transformers in the cable compartment measure the current',
        'The protection relay in the top compartment decides when to trip',
        'The busbar at the back joins all panels',
      ],
      notes: 'The switchgear is see-through now. The highlighted breaker is the first feeder; the live values are its own current and state.',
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
          `Breaker ${swg.id}.${fid} is open: everything behind it has no voltage (gray lamps)`,
          'The EMS moves the set-point to the PCS that are still connected',
          'The power at the grid drops only if the others reach their limit',
        ],
        notes: 'Look at the status lamps and the power at the grid connection. Then go back one slide: the breaker closes again.',
      });
    }
  }
  if (gt) {
    const gp = gt.params;
    const ohm = gp.voltage / Math.sqrt(3) / gp.faultCurrentA;
    slides.push({
      title: 'Grounding transformer and neutral resistor',
      focus: gt.id,
      parts: 'inside',
      flow: false,
      live: 'equipment',
      bullets: [
        mainTx && /^yn/i.test(mainTx.params.vectorGroup) && !mainTx.electrical.mvNeutral ? `The main transformer is ${mainTx.params.vectorGroup}: its ${kv(mvV)} winding is delta and has no neutral point` : `The ${kv(mvV)} system needs a neutral point to be grounded`,
        'The zig-zag winding makes an artificial neutral; it carries almost no current in normal operation',
        `The neutral resistor (${f(ohm, 1)} Ω) limits a ground fault to ${f(gp.faultCurrentA, 0)} A`,
        'Then the feeder relays can find the faulty cable, and the overvoltage on the healthy phases stays low',
      ],
      notes: 'Many cables mean a large capacitive ground-fault current. A low-resistance grounding makes the fault current large and known, so the protection is simple and selective.',
    });
    slides.push({
      title: 'A ground fault on a feeder cable',
      focus: gt.id,
      parts: 'inside',
      onlyParts: ['core-windings', 'neutral-bushing', 'neutral-ct', 'resistor'],
      event: 'earth-fault',
      mode: 'discharge',
      flow: false,
      live: 'equipment',
      bullets: [
        'After 1.5 s one phase of the first feeder cable touches ground',
        `The fault current returns through the ground, the resistor and the zig-zag winding: ${f(gp.faultCurrentA, 0)} A`,
        'The feeder relay sees the zero-sequence current (51N) and trips only that feeder',
        'Slowed down to 3 s so we can watch: the real relay acts in 0.3 to 1 s',
      ],
      notes: 'Watch the neutral current and the state in the live values. After the trip the current is zero again and one feeder is off; the EMS moves its power to the other PCS. The next slide closes the breaker again.',
    });
  }
  const mvN = !gt && mainTx ? mainTx.electrical.mvNeutral : null;
  if (mvN) {
    const If = mvN.If >= 1000 ? `${f(mvN.If / 1000, 1)} kA` : `${f(mvN.If, 0)} A`;
    slides.push({
      title: `Grounding the ${kv(mvV)} system at the main transformer`,
      focus: `${mainTx.id}:mv-neutral`,
      live: 'part',
      bullets: [
        `The main transformer is ${mainTx.params.vectorGroup}: a grounded wye on both sides${mvN.tertiary ? ', with a buried delta tertiary inside the tank' : ''}`,
        `Its ${kv(mvV)} star point (X0) goes to ground through a neutral grounding ${mvN.kind} of ${f(mvN.ohms, mvN.ohms < 10 ? 2 : 1)} Ω`,
        mvN.effective
          ? `A ground fault draws about ${If}, and the healthy phases rise only to ${f(mvN.factor, 2)} × normal: effectively grounded (X0/X1 ${f(mvN.x0x1, 1)} ≤ 3)`
          : `A ground fault draws only ${If}, but the healthy phases rise to ${f(mvN.factor, 2)} × normal: not effectively grounded`,
        'The PCS cannot ground the system; without this neutral, a ground fault could not be found and the voltage would rise to the full line-to-line value',
      ],
      notes: 'This is the usual North American design for storage and renewable plants. The reactor is sized so that the system stays effectively grounded (healthy phases below about 1.39 times normal), while the fault current stays low enough for the cable shields. A zig-zag grounding transformer on the switchgear does the same job when the main transformer MV winding is delta.',
    });
    slides.push({
      title: 'A ground fault on a feeder cable',
      focus: `${mainTx.id}:mv-neutral`,
      event: 'earth-fault',
      mode: 'discharge',
      flow: false,
      live: 'part',
      bullets: [
        'After 1.5 s one phase of the first feeder cable touches ground',
        `The fault current returns through the ground grid, the neutral ${mvN.kind} and the MV winding: about ${If}`,
        'The feeder relay sees the residual current (51N) and trips only that feeder',
        'Slowed down to 3 s so we can watch: the real relay acts in a few cycles to about 1 s',
      ],
      notes: 'Watch the neutral current and the state in the live values. After the trip the current is zero again and one feeder is off; the EMS moves its power to the other PCS. The next slide closes the breaker again.',
    });
  }
  if (mainTx) {
    slides.push({
      title: 'Main transformer',
      focus: mainTx.id,
      parts: 'exploded',
      live: 'equipment',
      bullets: [
        `${f(mainTx.params.ratedMVA, 1)} MVA, ${kv(mainTx.params.hvVoltage)} / ${kv(mainTx.params.lvVoltage)}${mainTx.params.lvWindings === 2 ? ` / ${kv(mainTx.params.lvVoltage)}: a split MV winding for two busbar sections` : ''}`,
        `Impedance ${f(mainTx.params.uk * 100, 1)} %, cooling ${mainTx.params.cooling}`,
        mainTx.params.hvVoltage > 52000 || mainTx.params.ratedMVA >= 20 ? 'On-load tap changer: adjusts the ratio under load to hold the MV voltage' : 'Off-circuit tap changer: the ratio is set once for the local grid',
        /^yn/i.test(mainTx.params.vectorGroup) ? `${mainTx.params.vectorGroup}: the HV neutral (H0) is solidly grounded through a neutral CT beside the tank` : 'Connects the collection system to the grid voltage',
      ],
      notes: 'The exploded view lifts the HV windings off the core and the bushings off the tank. The largest single piece of equipment and often the critical path in a project.',
    });
    if (mainTx.params.lvWindings === 2) slides.push(splitSlide(mainTx, 'busbar section', f));
  }
  if (hvb) {
    slides.push({
      title: `${kv(hvb.params.voltage)} switchyard bay`,
      focus: hvb.id,
      live: 'equipment',
      bullets: [
        'From the transformer to the line: surge arresters, disconnector, SF6 circuit breaker, current transformers, line disconnector, voltage transformers',
        `The breaker switches the whole station: ${hvb.params.ratedCurrent} A, breaks up to ${f(hvb.params.breakingKA, 1)} kA`,
        'Disconnectors give a visible gap and grounding switches make the equipment safe for work; interlocks keep the order right',
        'CTs and CVTs give current and voltage to the protection and the revenue meters',
      ],
      notes: 'Air-insulated: every device stands in the open on its steel support. In cities the same functions are often packed into gas-insulated switchgear (GIS).',
    });
    slides.push({
      title: 'SF6 circuit breaker',
      focus: `${hvb.id}:breaker#2`,
      live: 'part',
      bullets: [
        'The only device here that can interrupt load and short-circuit current',
        'Each pole: an interrupter filled with SF6 gas, which blows out the arc at a current zero',
        'One spring mechanism drives all three poles; a motor recharges the spring',
        'Opened by the line, transformer or busbar protection in about 50 ms',
      ],
      notes: 'The middle pole is highlighted. The live values show the bay current and the gas pressure, which the breaker monitors all the time.',
    });
  }
  if (gisU) {
    const hall = ofType('building').find((b) => b.params.use === 'gis-hall');
    slides.push({
      title: `${kv(gisU.params.voltage)} gas-insulated switchgear (GIS)`,
      focus: gisU.id,
      parts: 'inside',
      live: 'equipment',
      bullets: [
        'The whole switchyard in grounded metal tubes filled with SF6: busbar, breakers, three-position switches, CTs, VTs and arresters',
        `${gisU.params.bays.length} bays: ${gisU.params.bays.map((b) => b.name).join(', ')}; ${gisU.params.single ? 'one tube per phase' : 'three phases in one tube'}`,
        `The breakers switch the whole station: ${gisU.params.ratedCurrent} A, break up to ${f(gisU.params.breakingKA, 1)} kA`,
        gisU.params.outlet === 'cable' ? 'Cables enter from below through plug-in cable sealing ends' : 'Gas-insulated ducts lead through the wall to SF6/air bushings outside',
      ],
      notes: `The tubes are drawn see-through: inside are the conductors on cast-resin spacers. Barrier insulators (green bands) split the GIS into gas compartments. ${hall ? 'It stands indoors in the GIS hall (the glass house); the crane lifts modules out for repair. ' : ''}A GIS needs about a tenth of the space of an outdoor switchyard and is not affected by rain, salt or dust.`,
    });
    slides.push({
      title: 'Inside a GIS circuit breaker',
      focus: `${gisU.id}:breaker#1`,
      live: 'part',
      bullets: [
        'The interrupter stands in a vertical tank of SF6 at 0.6 MPa',
        'When the contacts part, the arc heats the gas and the pressure blows it through the PTFE nozzle',
        'The arc dies at the next current zero: about 30 ms from the trip to the open contacts',
        'The spring mechanism below the tank stores the energy for open – close – open',
      ],
      notes: 'The highlighted breaker is the transformer bay. The live values show the bay current and the gas density, which the GIS monitors all the time: a low density blocks the breaker.',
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
      title: 'STATCOM (reactive power)',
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
  if (prot) {
    slides.push({
      title: 'Protection and metering panels',
      focus: prot.id,
      live: 'equipment',
      bullets: [
        'Line protection (distance, line differential) and main transformer differential protection',
        `${kv(mvV)} busbar protection and the feeder ground-fault relays`,
        'A fault recorder keeps the waveforms of every fault',
        'Revenue meters (ANSI C12.20 class 0.2) count the energy exported and imported',
        'AGC, the voltage schedule and the PMU link the station to the grid operator (ISO / RTO)',
      ],
      notes: 'These panels read the CTs and VTs we saw in the switchgear and the switchyard. They decide which breaker opens, and they measure what the station is paid for.',
    });
  }
  if (dcs) {
    slides.push({
      title: `Station DC system (${dcs.params.voltage} V)`,
      focus: dcs.id,
      live: 'equipment',
      bullets: [
        'Chargers turn the AC auxiliary supply into DC and keep the battery on float charge',
        `A ${dcs.params.batteryAh} Ah battery of ${dcCells(dcs.params.voltage)} cells takes over without a gap when the AC supply is lost`,
        'It feeds the relays, the breaker trip and close coils and the control systems',
        'Without DC, no breaker could trip: the most important supply in the station',
      ],
      notes: 'The DC system is ungrounded; the insulation monitor gives an alarm on the first ground fault.',
    });
    if (swg && swg.breakers.has('aux') && (swg.links.get('aux') || []).length) {
      slides.push({
        title: 'When the AC auxiliary supply is lost',
        focus: dcs.id,
        openBreakers: [`${swg.id}.aux`],
        live: 'equipment',
        bullets: [
          `The auxiliary breaker ${swg.id}.aux is open: no AC for the station's own consumers`,
          'The chargers stop; the battery carries the DC loads at once',
          `Backup time about ${f((dcs.params.batteryAh * 0.8) / dcs.params.loadA, 1)} hours: enough to trip breakers and send alarms`,
        ],
        notes: 'Look at the source and the bus voltage in the live values: the voltage falls from float level to the discharge level. The next slide closes the breaker again.',
      });
    }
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
      'Battery and BMS store the energy, the PCS converts it, transformers raise the voltage, breakers and relays protect, the EMS controls',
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

/**
 * Light checks of a deck against a station; returns readable problems.
 * With { interactions: false } the page components and their bindings are left out
 * (the self-check reports them as U1 and U2).
 */
export function checkDeck(deck, layout, o = {}) {
  const out = [];
  if (!deck || !Array.isArray(deck.slides) || !deck.slides.length) return ['The deck needs a "slides" array with at least one slide.'];
  const m = new StationModel(layout);
  const types = new Set([...m.equipment.values()].map((e) => e.type));
  const equipOf = (f) => m.get(f) || [...m.equipment.values()].find((e) => e.type === f) || null;
  deck.slides.forEach((s, i) => {
    const n = `Slide ${i + 1}`;
    if (!s.title) out.push(`${n}: missing "title".`);
    let fe = null;
    let fpart = null;
    if (s.focus && s.focus !== 'overview') {
      if (m.get(s.focus) || types.has(s.focus)) fe = equipOf(s.focus);
      else if (String(s.focus).includes(':')) {
        const r = m.resolvePart(s.focus);
        if (r) { fe = r.equipment; fpart = r.part; }
        else {
          const [eid, rest] = String(s.focus).split(/:(?=[^:]*$)/);
          const e = equipOf(eid);
          out.push(e ? `${n}: "${e.type}" has no sub-device "${(rest || '').replace(/#.*/, '')}". Its parts: ${e.parts.map((x) => x.id).join(', ') || 'none'}.` : `${n}: focus "${s.focus}": "${eid}" is not an equipment id or a type in this station.`);
        }
      } else out.push(`${n}: focus "${s.focus}" is not an equipment id, a type or a sub-device ("P1:igbt") in this station.`);
    }
    if (s.parts != null) {
      if (!['whole', 'inside', 'exploded'].includes(s.parts)) out.push(`${n}: "parts" must be whole, inside or exploded.`);
      else if (s.parts !== 'whole' && !fe) out.push(`${n}: "parts": "${s.parts}" needs a focus on one piece of equipment.`);
      else if (s.parts !== 'whole' && fe && !fe.parts.length) out.push(`${n}: ${fe.id} (${fe.type}) has no sub-devices, so "parts": "${s.parts}" shows nothing more.`);
      else if (s.parts === 'whole' && fpart) out.push(`${n}: a sub-device focus cannot use "parts": "whole"; use inside or exploded.`);
    }
    if (s.onlyParts != null) {
      if (!Array.isArray(s.onlyParts)) out.push(`${n}: "onlyParts" must be a list of part ids.`);
      else if (fe) for (const p of s.onlyParts) if (!fe.part(p)) out.push(`${n}: ${fe.type} has no sub-device "${p}". Its parts: ${fe.parts.map((x) => x.id).join(', ')}.`);
      if (fpart && Array.isArray(s.onlyParts) && !s.onlyParts.includes(fpart.id)) out.push(`${n}: "onlyParts" leaves out the focused sub-device "${fpart.id}".`);
    }
    if (s.live === 'part' && !fpart) out.push(`${n}: live "part" needs a sub-device focus like "P1:igbt".`);
    for (const b of s.openBreakers || []) {
      const [id, port] = String(b).split('.');
      const e = m.get(id);
      if (!e || !e.breakers.has(port)) out.push(`${n}: "${b}" is not a breaker of this station.`);
    }
    if (s.kind && !['title', 'split', 'full', 'text', 'explore', 'diagram'].includes(s.kind)) out.push(`${n}: unknown kind "${s.kind}".`);
    if (s.kind === 'diagram' && !(Array.isArray(s.blocks) && s.blocks.some((b) => b && b.type === 'diagram'))) out.push(`${n}: a "diagram" slide needs at least one diagram block ({ "type": "diagram", "diagram": { "kind": … } }).`);
    if (s.event != null && !['frequency-drop', 'earth-fault'].includes(s.event)) out.push(`${n}: unknown event "${s.event}". Use frequency-drop or earth-fault.`);
    if (s.event === 'earth-fault' && !m.mvNeutrals().length) out.push(`${n}: event "earth-fault" needs a grounded MV neutral in the station (design spec grounding: "neutral" or "resistor").`);
  });
  if (o.interactions !== false) out.push(...checkComponents(deck), ...checkInteractions(deck, m));
  return out;
}

/** "PCS (bidirectional inverter)" → "PCS", "Step-up transformer" → "step-up transformer". */
const lowerName = (n) => {
  const t = n.replace(/\s*\(.*\)$/, '');
  return /^[A-Z0-9]{2,}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
};

// bullets from a description: one per sentence, long sentences split at ; : or a comma (bullets stay under 150 characters)
const MAX_BULLET = 150;
function splitLong(x) {
  if (x.length <= MAX_BULLET) return [x];
  for (const sep of ['; ', ': ', ', and ', ', ']) {
    let best = -1;
    for (let i = x.indexOf(sep); i >= 0; i = x.indexOf(sep, i + 1)) {
      if (i < 15 || x.length - i < 30) continue;
      if (best < 0 || Math.abs(i - x.length / 2) < Math.abs(best - x.length / 2)) best = i;
    }
    if (best < 0) continue;
    const a = x.slice(0, best).trim();
    let b = x.slice(best + sep.length).trim();
    b = b[0].toUpperCase() + b.slice(1);
    return [...splitLong(a), ...splitLong(b)];
  }
  return [x];
}
const sentences = (t, n = 4) => String(t || '').split(/(?<=\.)\s+(?=[A-Z0-9])/).map((x) => x.trim().replace(/\.$/, '')).filter(Boolean).flatMap(splitLong).slice(0, n);

/**
 * A lecture about ONE piece of equipment and its sub-devices: the unit in its
 * station, then inside, exploded, and one slide per sub-device with its own
 * live values.
 * @param {object} layout station layout that contains the equipment
 * @param {string} focus equipment id or type id (first of that type)
 * @param {object} [o] { title, subtitle, author, date, lang, theme, maxParts (default 8) }
 */
function specNotes(part, params) {
  let rows = [];
  try { rows = part.specs ? part.specs(params, 0) || [] : []; } catch { rows = []; }
  return rows.length ? ' Rating plate: ' + rows.slice(0, 5).map(([k, v]) => `${k} ${v}`).join('; ') + '.' : '';
}

export function equipmentDeck(layout, focus, o = {}) {
  const m = new StationModel(layout);
  const e = m.get(focus) || [...m.equipment.values()].find((x) => x.type === focus);
  if (!e) throw new Error(`"${focus}" is not an equipment id or type in this station.`);
  const def = e.def;
  const parts = e.parts;
  const rated = def.rated ? def.rated(e.params) : [];
  const slides = [];
  slides.push({
    kind: 'title',
    title: o.title || def.name,
    subtitle: o.subtitle || 'What is inside, and how it works',
    focus: e.id,
    autoRotate: true,
    mode: 'discharge',
    labels: false,
    notes: `Today we look at one piece of equipment: the ${def.name.toLowerCase()}. First the whole unit, then we open it and follow its sub-devices one by one.`,
  });
  slides.push({
    title: 'What it does',
    focus: e.id,
    mode: 'discharge',
    live: 'equipment',
    bullets: [...sentences(def.description, 3), ...rated.slice(0, 2).map(([k, v]) => `${k}: ${v}`)].slice(0, 5),
    notes: 'The live values on the right come from the running power-flow model of the whole station.',
  });
  if (parts.length && def.open) {
    slides.push({
      title: 'Its sub-devices',
      focus: e.id,
      mode: 'discharge',
      live: 'equipment',
      bullets: [...parts.filter((p) => p.path).sort((a, b) => a.path - b.path), ...parts.filter((p) => !p.path)].slice(0, 6).map((p) => (p.copies.length > 1 ? `${p.name} (${p.copies.length})` : p.name)),
      notes: 'This equipment stands in the open: every sub-device is visible. Click any of them for its own values.',
    });
  } else if (parts.length) {
    slides.push({
      title: 'Inside the ' + lowerName(def.name),
      focus: e.id,
      parts: 'inside',
      mode: 'discharge',
      live: 'equipment',
      bullets: parts.slice(0, 6).map((p) => (p.copies.length > 1 ? `${p.name} (${p.copies.length})` : p.name)),
      notes: 'The outer shell is see-through now: every sub-device is drawn in its real place. Click any of them for its own values.',
    });
    slides.push({
      kind: 'full',
      title: 'Exploded view',
      focus: e.id,
      parts: 'exploded',
      mode: 'discharge',
      live: 'none',
      bullets: ['The sub-devices move apart so each one can be seen on its own', ...(parts.some((p) => p.path) ? ['Power path: ' + parts.filter((p) => p.path).sort((a, b) => a.path - b.path).map((p) => p.name).join(' → ')] : [])],
      notes: 'Use the mouse to turn the exploded view. Then we look at each sub-device in turn.',
    });
  }
  if (parts.length) {
    const order = [...parts.filter((p) => p.path).sort((a, b) => a.path - b.path), ...parts.filter((p) => !p.path)].slice(0, o.maxParts ?? 8);
    for (const p of order) {
      slides.push({
        title: p.name,
        focus: `${e.id}:${p.id}${p.copies.length > 1 ? '#1' : ''}`,
        mode: 'discharge',
        live: 'part',
        bullets: sentences(p.description, 4),
        notes: (p.copies.length > 1 ? `There are ${p.copies.length} of these; the first one is highlighted. ` : '') + `Group: ${p.group}.${p.path ? ` Step ${p.path} on the power path.` : ''}` + specNotes(p, e.params) + ' The small yellow labels name the pieces inside; the card shows live values and the rating plate.',
      });
    }
  }
  // power flow reverses only on the power path; auxiliary, control and grounding equipment works the same in both modes
  if (['grid', 'converter', 'bus', 'transformer', 'storage'].includes(def.role)) slides.push({
    title: 'Charging: the same hardware backwards',
    focus: e.id,
    parts: parts.length && !def.open ? 'inside' : undefined,
    mode: 'charge',
    live: 'equipment',
    bullets: ['Watch the live values change sign or direction', 'Sub-devices on the power path carry the current the other way', 'Losses appear again: every cycle pays them twice'],
    notes: 'Compare these values with the discharge slides.',
  });
  slides.push({
    kind: 'explore',
    title: 'Explore',
    focus: e.id,
    parts: parts.length && !def.open ? 'inside' : undefined,
    live: 'equipment',
    notes: 'Free exploration: click sub-devices, switch Whole / Inside / Exploded on the card, charge and discharge.',
  });
  for (const sl of slides) if (sl.parts === undefined) delete sl.parts;
  return {
    format: DECK_FORMAT,
    title: o.title || def.name,
    subtitle: o.subtitle || 'What is inside, and how it works',
    ...(o.author ? { author: o.author } : {}),
    ...(o.date ? { date: o.date } : {}),
    lang: o.lang || 'en',
    theme: o.theme || 'dark',
    slides,
  };
}

/** Sub-devices of a type (for agents and docs): [{ id, name, group, description, count, path, breaker }]. */
/** A slide on the double-split LV winding of a transformer (step-up: one PCS per half; main: one busbar section per half). */
function splitSlide(t, what, f) {
  const p = resolveParams(getEquipmentType('transformer'), t.params || {});
  // the same relations as splitImpedances() of the transformer type (equivalent star on the full rating)
  const z = { kf: p.splitFactor, through: p.uk, half: p.uk * (1 + p.splitFactor / 4), healthy: p.splitFactor / 2 / (1 + p.splitFactor / 4) };
  const main = what !== 'PCS';
  return {
    title: main ? 'Split MV winding: two busbar sections' : 'Double-split LV winding: two PCS, one transformer',
    focus: `${t.id}:lv-winding`,
    live: 'part',
    bullets: [
      `The ${main ? 'MV' : 'LV'} winding is split into two halves, one above the other: each half has its own ${main ? 'MV switchgear (section A and B)' : 'PCS'}`,
      `Both halves face the same HV winding, but they are only loosely coupled: split factor Kf ${f(z.kf, 1)}`,
      `A short circuit on one half draws only about ${f(100 / (1 + z.kf / 4), 0)} % of the current of a common winding (impedance ${f(z.half * 100, 1)} % instead of ${f(z.through * 100, 1)} %)`,
      `The other half keeps about ${f(z.healthy * 100, 0)} % of its voltage, so its ${main ? 'feeders keep' : 'PCS keeps'} running`,
    ],
    notes: `Each half is rated for half the transformer. The live values show the current of each half: if one ${what} carries more than its half, that half overloads even though the transformer as a whole is not full.`,
  };
}

export function partsOfType(type, params = {}) {
  const def = getEquipmentType(type);
  if (!def) return [];
  const p = resolveParams(def, params);
  return resolveParts(def, p).map((x) => ({ id: x.id, name: x.name, group: x.group, description: x.description, count: x.copies.length, ...(x.path ? { path: x.path } : {}), ...(x.breaker ? { breaker: x.breaker } : {}) }));
}
