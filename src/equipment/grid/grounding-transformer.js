import { defineEquipment } from '../../core/registry.js';
import { fmt, fmtVoltage, SQRT3, umOf, bilOf } from '../../core/units.js';
import { transformerBody } from '../parts.js';
import { core3, winding, resistorCage, transformerBushing } from '../subparts.js';

/**
 * Grounding transformer with a neutral resistor, for a MV system
 * fed from a delta winding (main transformer YNd1). The zig-zag winding makes
 * an artificial neutral point; the resistor limits the ground-fault current to
 * a few hundred amperes so that the feeder relays can find and trip the fault.
 * Connected to its own panel of the MV switchgear (port "gnd").
 */
export default defineEquipment({
  type: 'grounding-transformer',
  name: 'Grounding transformer and neutral resistor',
  category: 'protection',
  role: 'load',
  description: 'A zig-zag transformer that makes a neutral point for the MV system (the main transformer MV winding is delta and has none), and a resistor between that neutral and ground. In a ground fault the resistor limits the current to a known value, so the feeder relay trips only the faulty cable and the overvoltage stays low.',
  params: {
    voltage: { default: 34500, min: 6000, max: 52000, unit: 'V', label: 'System voltage' },
    faultCurrentA: { default: 400, min: 50, max: 2000, unit: 'A', label: 'Ground-fault current (resistor)' },
    ratingSeconds: { default: 10, options: [5, 10, 30], unit: 's', label: 'Resistor time rating' },
    ratedKVA: { default: 500, min: 50, max: 5000, unit: 'kVA', label: 'Continuous rating' },
  },
  derive: (p) => {
    const s = Math.max(0.55, Math.min(0.9, Math.cbrt(p.ratedKVA / 1000) * 0.85));
    const W = 1.4 * s;
    return { s, W, D: 2.6 * s * 0.75, H: 1.7 * s, hvH: 0.35 + (p.voltage / 1000) * 0.015, ohm: p.voltage / SQRT3 / p.faultCurrentA, rx: -(W / 2 + 1.35) };
  },
  size: (p) => [p.W + 1.35 + 0.6 + 0.5, 0.16 + p.H + p.hvH + 0.1, Math.max(p.D, 1.3) + 0.4],
  center: (p) => [(p.W / 2 + 0.25 + p.rx - 0.75) / 2, (0.26 + p.H + p.hvH) / 2, 0],
  ports: (p) => [{ id: 'hv', kind: 'ac', label: 'MV supply (GND panel)', voltage: p.voltage, ratedPowerMW: p.ratedKVA / 1000, position: [0.35 * p.s, 0.16 + p.H + p.hvH, 0], normal: [0, 1, 0], exit: [1, 0, 0], stub: 0.7 }],
  electrical: (p) => ({ pKW: Math.max(0.5, p.ratedKVA * 0.002), qKvar: p.ratedKVA * 0.005, faultCurrentA: p.faultCurrentA }),
  view: [1, 0.55, 0.75],
  statusLamp: (p) => [p.W / 2 + 0.02, 0.16 + p.H * 0.8, -p.D * 0.3],
  summary: (s, p, inst, station) => `${fmt(neutralA(inst, station), 0)} A`,
  live: (s, p, inst, station) => [
    ['Neutral current', fmt(neutralA(inst, station), 1) + ' A'],
    ['State', stateText(inst, station)],
    ['Neutral resistor', fmt(p.ohm, 1) + ' Ω, ' + p.faultCurrentA + ' A for ' + p.ratingSeconds + ' s'],
    ['System grounding', 'low-resistance'],
    ['Supply', s.energized === false ? 'No voltage' : 'On (' + fmtVoltage(p.voltage) + ')'],
  ],
  rated: (p) => [['Voltage', fmtVoltage(p.voltage)], ['Ground-fault current', p.faultCurrentA + ' A for ' + p.ratingSeconds + ' s'], ['Resistor', fmt(p.ohm, 1) + ' Ω'], ['Winding', 'ZN (zig-zag)']],
  parts: (p) => partsOf(p),
  build: {
    high(ctx, p) { draw(ctx, p); },
    medium(ctx, p) { draw(ctx, p); },
    low(ctx, p) { draw(ctx, p); },
  },
});

/** Ground fault seen by this grounding transformer (or null). */
function faultOf(inst, station) {
  const ef = station?.sim.earthFault;
  return ef && inst && ef.gt === inst.id ? ef : null;
}
function neutralA(inst, station) {
  const ef = faultOf(inst, station);
  if (ef && !ef.tripped) return ef.current;
  return inst?.state?.energized === false ? 0 : 0.3; // small unbalance current
}
function stateText(inst, station) {
  const ef = faultOf(inst, station);
  if (!ef) return 'normal: no ground fault';
  return ef.tripped ? `fault cleared: ${ef.id}.${ef.port} tripped` : `GROUND FAULT on ${ef.id}.${ef.port} (phase ${ef.phase})`;
}

function draw(ctx, p) {
  const s = p.s;
  ctx.pad(p.W + 0.5, Math.max(p.D, 1.2) + 0.3, 0.16, { x: 0 });
  ctx.pad(1.3, 1.5, 0.12, { x: p.rx });
  const b = transformerBody(ctx, { s, hvKV: p.voltage / 1000, lvGroups: [], padY: 0.16, small: true, depthK: 0.75 });
  if (!ctx.low) for (const sx of [-1, 1]) ctx.row(5, 0.22 * s, b.H * 0.7, 0.02, 'tank', 0, 0.16 + b.H * 0.5, -b.D * 0.32, [0, 0, b.D * 0.16], { parent: ctx.group(sx * (b.W / 2 + 0.12 * s), 0, 0) });
  // neutral bushing, cable down to the neutral CT and the resistor
  const nb = neutralBushing(p);
  ctx.bushing(nb.h, 0.04, 0.08, 3, 'porcelainBrown', nb.x, nb.y, nb.z);
  const yTop = nb.y + nb.h;
  const xc = ctAt(p)[0];
  ctx.pipe([[nb.x, yTop, nb.z], [xc, yTop, nb.z], [xc, 0.6, nb.z], [p.rx + 0.45, 0.6, 0], [p.rx + 0.45, 1.2, 0]], 0.025, 'wire');
  ctx.within(ctx.group(...ctAt(p)), () => neutralCT(ctx));
  ctx.within(ctx.group(p.rx, 0.12, 0), () => resistorCage(ctx, 0.9, 1.25, 1.1));
  if (!ctx.low) {
    ctx.plate([`GROUNDING TRANSFORMER  ${fmtVoltage(p.voltage)}`, `ZN  ${p.faultCurrentA} A / ${p.ratingSeconds} s  ${fmt(p.ohm, 1)} Ω`], 0.5, 0.15, b.W / 2 + 0.02, 0.16 + b.H * 0.5, 0.1, Math.PI / 2);
    ctx.sign(p.rx + 0.46, 1.4, 0, Math.PI / 2, 0.18);
  }
}

const neutralBushing = (p) => ({ x: -0.3 * p.s, y: 0.16 + p.H, z: 0, h: 0.35 });
const ctAt = (p) => [-(p.W / 2) - 0.45, 0.85, 0];

function neutralCT(ctx) {
  ctx.box(0.05, 0.5, 0.05, 'steel', -0.12, 0.25, 0);
  ctx.cyl(0.11, 0.11, 0.09, 'dark', 0, 0.3, 0, { seg: 20 });
  if (!ctx.low) {
    ctx.box(0.06, 0.08, 0.04, 'black', 0.12, 0.3, 0);
    // neutral cable through the ring, secondary wiring to the relay
    ctx.cyl(0.025, 0.025, 0.55, 'cableMV', 0, 0.3, 0, { seg: 12 });
    ctx.box(0.008, 0.25, 0.008, 'black', 0.12, 0.13, 0.01);
    ctx.box(0.06, 0.02, 0.06, 'steel', -0.12, 0.01, 0);
  }
  if (ctx.high) ctx.plate(['CT'], 0.06, 0.03, 0, 0.3, 0.112, 0, { bg: '#e9ebe8', fg: '#1d2329', center: true, border: false });
  ctx.mark('Ring-core CT (around the neutral cable)', 0, 0.3, 0.11);
  ctx.mark('Neutral cable', 0, 0.55, 0.026);
  ctx.mark('Secondary terminals (to the 51N relay)', 0.12, 0.3, 0.02);
  ctx.mark('Mounting bracket', -0.12, 0.15, 0.03);
}

/* ---------- sub-devices ---------- */

const PH = ['Phase A', 'Phase B', 'Phase C'];

function partsOf(p) {
  const s = p.s;
  const y0 = 0.16;
  const pitch = 0.45 * s;
  const limbW = 0.17 * s;
  const coreH = 1.42 * s;
  const yoke = limbW * 1.1;
  const wH = coreH - 2 * yoke - 0.06 * s;
  const rk = Math.max(0.6, Math.min(1, s));
  const nb = neutralBushing(p);
  const Ue = p.voltage / SQRT3;
  const nice = [50, 75, 100, 150, 200, 300, 400, 600, 800, 1000, 1500, 2000, 3000];
  const ctP = nice.find((x) => x >= p.faultCurrentA * 1.25) || 3000;
  const fault = (inst, station) => faultOf(inst, station);
  const flowing = (inst, station) => { const ef = fault(inst, station); return !!ef && !ef.tripped; };
  const um = umOf(p.voltage);
  const umk = fmt(um / 1000, 1);
  const In = (p.ratedKVA * 1000) / (SQRT3 * p.voltage);
  const energyMJ = (p.faultCurrentA * p.faultCurrentA * p.ohm * p.ratingSeconds) / 1e6;
  return [
    {
      id: 'core-windings', view: [1, 0.6, 0.35], name: 'Zig-zag core and windings', group: 'magnetic', path: 1,
      description: 'Each limb carries two half-windings of two different phases, wound in opposite directions. Normal three-phase currents cancel in each limb, so only a tiny magnetising current flows. A ground fault current is the same in all three phases (zero sequence): it does not cancel, flows easily and returns to the faulty phase.',
      at: [0, y0 + 0.08 * s, 0], size: [0.44 * s, coreH, 0.9 * s + 0.36 * s],
      explode: [0, 0, 0],
      build: (ctx) => {
        core3(ctx, limbW, coreH, pitch);
        for (const z of [-pitch, 0, pitch]) {
          ctx.within(ctx.group(0, yoke + 0.03 * s, z), () => winding(ctx, 0.11 * s, 0.16 * s, wH * 0.48, 'winding', { name: 'Lower half-winding (one phase)', leads: z === -pitch }));
          ctx.within(ctx.group(0, yoke + 0.03 * s + wH * 0.52, z), () => winding(ctx, 0.11 * s, 0.16 * s, wH * 0.48, 'epoxy', { name: 'Upper half-winding (next phase, wound the other way)', leads: false }));
        }
      },
      live: (st, q, inst, station) => {
        const I = flowing(inst, station) ? fault(inst, station).current : 0;
        return [['Current in each limb', fmt(I / 3, 1) + ' A' + (I ? ' (one third of the fault current)' : '')], ['Magnetising current (model)', st.energized === false ? '0 A' : '0.4 A'], ['Zero-sequence impedance', 'low: about ' + fmt(p.ohm * 0.05, 1) + ' Ω per phase'], ['Winding temperature (model)', fmt(I ? 45 + 30 * Math.min(1, (fault(inst, station).t || 0) / p.ratingSeconds) : 35, 0) + ' °C']];
      },
      specs: () => [
        ['Connection', 'zig-zag (ZN), star point brought out'],
        ['Continuous rating', fmt(p.ratedKVA, 0) + ' kVA, ' + fmt(In, 1) + ' A'],
        ['Neutral current rating', p.faultCurrentA + ' A for ' + p.ratingSeconds + ' s'],
        ['Zero-sequence impedance (model)', fmt(p.ohm * 0.05, 1) + ' Ω per phase'],
        ['Insulation', 'max. ' + umk + ' kV, BIL ' + bilOf(um) + ' kV'],
      ],
    },
    {
      id: 'hv-bushing', name: 'MV bushings', group: 'conductor',
      description: 'Bring the three phases from the GND panel of the switchgear into the tank.',
      at: [-0.6 * s, 0, 0.6 * s].map((z) => [0.35 * s, y0 + p.H, z]), labels: PH, size: [0.24 * rk, p.hvH, 0.24 * rk],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, p.hvH, 0.06 * rk, 0.12 * rk, Math.max(4, Math.round(p.hvH * 9)), 'porcelainBrown'),
      live: (st, q, inst, station, i) => [['Voltage to ground', st.energized === false ? '0 kV' : fmtVoltage(Ue)], ['Current', fmt(flowing(inst, station) ? fault(inst, station).current / 3 : 0, 1) + ' A']],
      specs: () => [
        ['Rated voltage', 'max. ' + umk + ' kV'],
        ['Rated current', '250 A'],
        ['Type', 'porcelain, solid stem'],
      ],
    },
    {
      id: 'neutral-bushing', name: 'Neutral bushing', group: 'conductor', path: 2,
      description: 'The star point of the zig-zag winding comes out here. Normally it sits at ground potential; in a ground fault it rises to the phase voltage minus the drop in the winding.',
      at: [nb.x, nb.y, nb.z], size: [0.16, nb.h, 0.16],
      explode: [0, 0.6 * s, 0],
      build: (ctx) => transformerBushing(ctx, nb.h, 0.04, 0.08, 3, 'porcelainBrown'),
      live: (st, q, inst, station) => [['Neutral voltage', flowing(inst, station) ? fmt((fault(inst, station).current * p.ohm) / 1000, 1) + ' kV' : '≈ 0 kV'], ['Neutral current', fmt(neutralA(inst, station), 1) + ' A'], ['State', flowing(inst, station) ? 'carrying the ground-fault current' : 'at ground potential']],
      specs: () => [
        ['Rated voltage', 'max. ' + umk + ' kV (the neutral can rise to the phase voltage)'],
        ['Rated current', p.faultCurrentA + ' A for ' + p.ratingSeconds + ' s'],
        ['Connection', 'cable to the neutral resistor through the CT'],
      ],
    },
    {
      id: 'neutral-ct', name: 'Neutral current transformer', group: 'measurement', path: 3,
      description: 'Measures the current from the neutral to ground. Its relay is the backup: if a feeder relay fails to clear a ground fault, it trips the grounding panel and then the main transformer MV breaker.',
      at: ctAt(p), size: [0.3, 0.5, 0.25],
      explode: [-0.4, 0.5, 0.6],
      build: (ctx) => neutralCT(ctx),
      live: (st, q, inst, station) => [['Ratio', ctP + '/5 A'], ['Primary current', fmt(neutralA(inst, station), 1) + ' A'], ['Secondary current', fmt((5 * neutralA(inst, station)) / ctP, 3) + ' A'], ['Backup relay (51N)', neutralA(inst, station) >= 40 ? 'picked up, trips after 2.0 s' : 'no pick-up (pick-up 40 A)'], ['Backup trip', 'after 2.0 s']],
      specs: () => [
        ['Ratio', ctP + '/5 A'],
        ['Core', 'C200 (IEEE C57.13)'],
        ['Relay', 'neutral overcurrent 51N, 2.0 s (backup for the feeder relays)'],
        ['Type', 'ring core, low-voltage insulated (the cable carries the insulation)'],
      ],
    },
    {
      id: 'resistor', name: 'Neutral resistor (NGR)', group: 'protection', path: 4,
      description: `Stainless-steel resistor grids in a ventilated cage, ${fmt(p.ohm, 1)} Ω between the neutral and ground. They limit the ground-fault current to ${p.faultCurrentA} A: enough for the relays to detect, small enough to keep damage and overvoltage low. The fault energy heats the grids for a few seconds.`,
      at: [p.rx, 0.12, 0], size: [0.9, 1.85, 1.1],
      explode: [-1.0, 0, 0],
      build: (ctx) => resistorCage(ctx, 0.9, 1.25, 1.1),
      live: (st, q, inst, station) => {
        const ef = fault(inst, station);
        const I = flowing(inst, station) ? ef.current : 0;
        const dT = ef ? Math.min(ef.t, ef.tripAfter) * (I || ef.tripped ? 1 : 0) * 18 : 0;
        return [['Resistance', fmt(p.ohm, 1) + ' Ω'], ['Current', fmt(I, 1) + ' A'], ['Power', fmt((I * I * p.ohm) / 1e6, 2) + ' MW'], ['Energy so far', fmt(ef ? (I * I * p.ohm * Math.min(ef.t, ef.tripAfter)) / 1e6 : 0, 1) + ' MJ'], ['Grid temperature (model)', fmt(25 + dT, 0) + ' °C (limit 760 °C)'], ['Rating', p.faultCurrentA + ' A for ' + p.ratingSeconds + ' s']];
      },
      specs: () => [
        ['Resistance', fmt(p.ohm, 1) + ' Ω at 25 °C'],
        ['Rated current and time', p.faultCurrentA + ' A for ' + p.ratingSeconds + ' s'],
        ['Energy rating', fmt(energyMJ, 0) + ' MJ'],
        ['Material', 'stainless-steel grids (AISI 304)'],
        ['Temperature rise limit', '760 °C (IEEE 32)'],
      ],
    },
  ];
}

