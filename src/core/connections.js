/**
 * Connection types (cables, busbars, overhead lines, data links) and simple
 * conductor sizing. Values are typical teaching values, not a design standard:
 * check real projects with IEC 60364-5-52 / IEC 60502 tables or the cable
 * maker's data.
 */

export const CONNECTION_TYPES = Object.freeze({
  cable: { id: 'cable', name: 'Power cable', kinds: ['dc', 'ac'] },
  busbar: { id: 'busbar', name: 'Busbar / busduct', kinds: ['dc', 'ac'] },
  overhead: { id: 'overhead', name: 'Overhead line', kinds: ['ac'] },
  data: { id: 'data', name: 'Data link (fibre or Ethernet)', kinds: ['data'] },
});

/** Copper, XLPE insulated, single run, laid in ground: [mm², A]. */
export const CU_AMPACITY = Object.freeze([
  [16, 100], [25, 130], [35, 160], [50, 190], [70, 235], [95, 280], [120, 320], [150, 360],
  [185, 405], [240, 470], [300, 530], [400, 600], [500, 670], [630, 750],
]);

const MAX_SECTION = { dc: 300, lv: 300, mv: 400, hv: 630 };
const MIN_SECTION = { dc: 16, lv: 16, mv: 50, hv: 95 }; // MV/HV: short-circuit withstand
const RHO = { Cu: 22.5, Al: 36 }; // Ω·mm²/km at about 70 °C

function ampacityOf(section, conductor) {
  let a = CU_AMPACITY[CU_AMPACITY.length - 1][1];
  for (const [s, i] of CU_AMPACITY) if (s >= section) { a = i; break; }
  return conductor === 'Al' ? a * 0.78 : a;
}

/** The connection type used when a layout does not name one. */
export function defaultConnectionType(port) {
  return port.kind === 'data' ? 'data' : 'cable';
}

/**
 * Fills in a conductor specification. Missing values are chosen so that the
 * link can carry ratedCurrent (A).
 * @returns {{conductor:string, crossSection:number, parallel:number, ampacity:number, rPerKm:number, auto:boolean, text:string}}
 */
export function sizeConnection(type, vclass, ratedCurrent, spec = {}) {
  if (type === 'data') return { conductor: 'fibre', crossSection: 0, parallel: 1, ampacity: Infinity, rPerKm: 0, auto: false, text: spec.medium || 'Fibre / Ethernet' };
  const need = (ratedCurrent || 0) * (spec.margin ?? 1.0);
  if (type === 'busbar') {
    const perBar = spec.ampacityPerBar || (vclass === 'mv' || vclass === 'hv' ? 1250 : 1800);
    const bars = spec.parallel || Math.max(1, Math.ceil(need / perBar));
    const ampacity = spec.ampacity || bars * perBar;
    return { conductor: 'Cu', crossSection: spec.crossSection || 1000 * bars, parallel: bars, ampacity, rPerKm: RHO.Cu / (1000 * bars), auto: !spec.parallel, text: `${bars} × Cu bar 100 × 10 mm` };
  }
  if (type === 'overhead') {
    const per = spec.ampacityPerConductor || 645; // ACSR 240/40
    const n = spec.parallel || Math.max(1, Math.ceil(need / per));
    return { conductor: 'ACSR', crossSection: 240, parallel: n, ampacity: spec.ampacity || n * per, rPerKm: 0.12 / n, auto: !spec.parallel, text: `${n > 1 ? n + ' × ' : ''}ACSR 240/40` };
  }
  const conductor = spec.conductor || 'Cu';
  let section = spec.crossSection;
  let parallel = spec.parallel;
  let auto = false;
  if (!section || !parallel) {
    auto = true;
    const max = MAX_SECTION[vclass] || 300;
    const min = MIN_SECTION[vclass] || 16;
    const sizes = CU_AMPACITY.map((r) => r[0]).filter((s) => s <= max && s >= min);
    if (section && !parallel) {
      parallel = Math.max(1, Math.ceil(need / ampacityOf(section, conductor)));
    } else if (!section) {
      outer: for (let n = parallel || 1; n <= (parallel || 24); n++) {
        for (const s of sizes) {
          if (ampacityOf(s, conductor) * n >= need) { section = s; parallel = n; break outer; }
        }
      }
      if (!section) { section = max; parallel = parallel || Math.max(1, Math.ceil(need / ampacityOf(max, conductor))); }
    }
  }
  const ampacity = spec.ampacity || ampacityOf(section, conductor) * parallel;
  const cores = vclass === 'dc' ? '2 × ' : '3 × ';
  return {
    conductor,
    crossSection: section,
    parallel,
    ampacity,
    rPerKm: RHO[conductor] / section / parallel,
    auto,
    text: `${parallel > 1 ? parallel + ' runs of ' : ''}${cores}${section} mm² ${conductor}`,
  };
}
