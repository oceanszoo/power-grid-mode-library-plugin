/**
 * Simple battery chemistry helpers: open-circuit voltage (OCV) curves per cell.
 * Values are typical teaching values.
 */

const CURVES = {
  // lithium iron phosphate: very flat in the middle
  LFP: { soc: [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.95, 1], v: [2.8, 3.15, 3.21, 3.25, 3.28, 3.3, 3.32, 3.34, 3.37, 3.5], vNom: 3.2, vMin: 2.5, vMax: 3.6 },
  // nickel manganese cobalt
  NMC: { soc: [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.95, 1], v: [3.0, 3.35, 3.45, 3.55, 3.6, 3.7, 3.85, 4.05, 4.12, 4.2], vNom: 3.65, vMin: 2.8, vMax: 4.2 },
  // sodium ion
  NaIon: { soc: [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1], v: [2.0, 2.6, 2.9, 3.05, 3.2, 3.5, 3.9], vNom: 3.1, vMin: 1.5, vMax: 4.0 },
};

export const CHEMISTRIES = Object.keys(CURVES);

/** Cell data of a chemistry: { vNom, vMin, vMax }. */
export function cellData(chem = 'LFP') {
  const c = CURVES[chem] || CURVES.LFP;
  return { vNom: c.vNom, vMin: c.vMin, vMax: c.vMax };
}

/** Open-circuit voltage of one cell (V) at a state of charge 0..1. */
export function cellOCV(soc, chem = 'LFP') {
  const c = CURVES[chem] || CURVES.LFP;
  const s = Math.max(0, Math.min(1, soc));
  let i = 1;
  while (i < c.soc.length - 1 && s > c.soc[i]) i++;
  return c.v[i - 1] + ((c.v[i] - c.v[i - 1]) * (s - c.soc[i - 1])) / (c.soc[i] - c.soc[i - 1]);
}
