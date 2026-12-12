/** One live number of the station in big type. */
import { defineComponent, html } from '../registry.js';
import { fmt } from '../../core/units.js';

const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h - Math.floor(h)) * 60)).padStart(2, '0')}`;

/** Station values a value tile can show: [label, (summary) => text]. */
export const VALUE_KEYS = Object.freeze({
  P: ['Power at the grid', (s) => `${s.P < 0 ? '−' : ''}${fmt(Math.abs(s.P), 2)} MW`],
  Q: ['Reactive power', (s) => `${fmt(s.Q, 2)} Mvar`],
  pf: ['Power factor', (s) => (s.pf ? fmt(s.pf, 3) : '—')],
  soc: ['State of charge', (s) => `${fmt(s.soc * 100, 1)} %`],
  energy: ['Stored energy', (s) => `${fmt(s.energyMWh, 1)} MWh`],
  frequency: ['Grid frequency', (s) => `${fmt(s.f, 3)} Hz`],
  target: ['Target from the EMS', (s) => `${fmt(s.target, 2)} MW`],
  losses: ['All losses', (s) => `${fmt((s.losses?.total || 0) * 1000, 0)} kW`],
  clock: ['Simulated clock', (s) => clock(s.hour || 0)],
});

export const valueTile = defineComponent({
  type: 'value',
  name: 'Live value',
  category: 'live',
  description: 'One live number of the running station in big type, updated many times a second: power at the grid, state of charge, frequency … Put two or three next to buttons that change them (mode, power, state of charge, events), so the audience sees cause and effect.',
  fields: {
    key: { type: 'string', enum: Object.keys(VALUE_KEYS), description: 'Which value.' },
    label: { type: 'string', description: 'Label (default: the name of the value).' },
  },
  required: ['key'],
  example: { type: 'value', key: 'soc', at: 'stage' },
  render(b) {
    const k = VALUE_KEYS[b.key];
    return `<div class="pgl-uval"><span>${html.esc(b.label || k?.[0] || b.key)}</span><b data-val>—</b></div>`;
  },
  value(b, ctx) {
    const k = VALUE_KEYS[b.key];
    return k && ctx.summary ? k[1](ctx.summary) : '—';
  },
  css: `.pgl-u-value{display:inline-block;vertical-align:top;margin-right:6px}
.pgl-uval{display:inline-flex;flex-direction:column;gap:2px;background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:8px 14px;min-width:130px}
.pgl-uval span{font-size:12px;color:var(--mute);font-weight:600}
.pgl-uval b{font:600 clamp(22px,2vw,30px)/1.05 "Barlow Condensed",Barlow,sans-serif;font-variant-numeric:tabular-nums}`,
});
