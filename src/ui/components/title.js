/** Title and subtitle of a slide. */
import { defineComponent } from '../registry.js';

export const titleUnit = defineComponent({
  type: 'title',
  name: 'Title',
  category: 'text',
  placement: 'fixed',
  description: 'The slide title (required, under 80 characters) and an optional subtitle. Above them the deck title (or the author and date on a title slide).',
  slideFields: ['title', 'subtitle'],
  example: { title: 'Inside the PCS', subtitle: 'From DC to AC in five steps' },
});
