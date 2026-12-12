/** The model area: the live 3D station. Every slide has one; the slide fields set what it shows. */
import { defineComponent } from '../registry.js';

export const modelArea = defineComponent({
  type: 'model',
  name: 'Model area',
  category: 'model',
  placement: 'fixed',
  description: 'The live three.js model of the station (equipment from the equipment library). The slide fields choose what it shows; actions change it while the slide is open: camera, sub-devices whole / inside / exploded, highlight, mode, power, breakers, events.',
  slideFields: ['focus', 'parts', 'onlyParts', 'view', 'angle', 'mode', 'strategy', 'powerPct', 'speed', 'openBreakers', 'event', 'labels', 'flow', 'data', 'autoRotate', 'lod'],
  example: { focus: 'P1', parts: 'exploded', mode: 'discharge', angle: 'front' },
});
