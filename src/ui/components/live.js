/** The live-value card of a slide. */
import { defineComponent } from '../registry.js';

export const liveCard = defineComponent({
  type: 'live',
  name: 'Live-value card',
  category: 'live',
  placement: 'fixed',
  description: 'A card at the end of the text panel with the live values of the station, of the focused equipment, or of the focused sub-device (live values and rating plate). When an action focuses or highlights something, the card follows it; when the viewer clicks something in the model area, the card shows that.',
  slideFields: ['live'],
  example: { live: 'part' },
});
