/**
 * parseDescription(text): a small rule-based reader that pulls the numbers of
 * a storage station out of plain text ("20 MW / 40 MWh, 110 kV grid, with SVG").
 * AI agents should read the text themselves and fill the spec; this helper is
 * a fallback for the command line and for weak models. It understands English
 * and a few Chinese terms.
 */
const num = '(\\d+(?:[.,]\\d+)?)';
const toN = (s) => Number(String(s).replace(',', '.'));

/** @returns {{spec: object, found: string[], notes: string[]}} */
export function parseDescription(text = '') {
  const t = String(text);
  const low = t.toLowerCase();
  const spec = {};
  const found = [];
  const notes = [];
  let m;

  if ((m = low.match(new RegExp(num + '\\s*(gwh|mwh|kwh)')))) {
    const v = toN(m[1]);
    spec.energyMWh = m[2] === 'gwh' ? v * 1000 : m[2] === 'kwh' ? v / 1000 : v;
    found.push(`energy ${spec.energyMWh} MWh`);
  }
  if ((m = low.match(new RegExp(num + '\\s*(gw|mw|kw)(?!h)\\b')))) {
    const v = toN(m[1]);
    spec.powerMW = m[2] === 'gw' ? v * 1000 : m[2] === 'kw' ? v / 1000 : v;
    found.push(`power ${spec.powerMW} MW`);
  }
  if ((m = low.match(new RegExp(num + '\\s*-?\\s*(?:h|hr|hrs|hour|hours|小时)(?![a-z])')))) {
    spec.durationH = toN(m[1]);
    found.push(`duration ${spec.durationH} h`);
  }
  // voltages: "35/110 kV", "110 kV grid", "35 kV collection"
  if ((m = low.match(new RegExp(num + '\\s*/\\s*' + num + '\\s*kv')))) {
    const a = toN(m[1]);
    const b = toN(m[2]);
    spec.mvKV = Math.min(a, b);
    spec.gridKV = Math.max(a, b);
    found.push(`voltages ${spec.mvKV}/${spec.gridKV} kV`);
  } else {
    const kv = [...low.matchAll(new RegExp(num + '\\s*kv', 'g'))].map((x) => toN(x[1]));
    if (kv.length) {
      spec.gridKV = Math.max(...kv);
      const lower = kv.filter((v) => v < spec.gridKV && v >= 6 && v <= 40.5);
      if (lower.length) spec.mvKV = Math.max(...lower);
      found.push(`grid ${spec.gridKV} kV${spec.mvKV ? `, collection ${spec.mvKV} kV` : ''}`);
    }
  }
  if ((m = low.match(new RegExp('(\\d+)\\s*(?:x\\s*)?(?:battery\\s+)?(?:containers?|集装箱|个?电池舱)')))) {
    spec.containers = Number(m[1]);
    found.push(`${spec.containers} containers`);
  }
  if ((m = low.match(new RegExp(num + '\\s*mvar')))) {
    spec.svgMvar = toN(m[1]);
    found.push(`SVG ${spec.svgMvar} Mvar`);
  } else if (/\b(svg|statcom|svc)\b|无功补偿|静止无功/.test(low)) {
    spec.svgMvar = 'auto';
    found.push('SVG (size from power)');
  }
  if (/\bnmc\b|三元/.test(low)) spec.chemistry = 'NMC';
  else if (/sodium|na-?ion|钠/.test(low)) spec.chemistry = 'NaIon';
  else if (/\blfp\b|lifepo4|磷酸铁锂/.test(low)) spec.chemistry = 'LFP';
  if (spec.chemistry) found.push(`chemistry ${spec.chemistry}`);
  if (/dc[- ]?coupled|直流耦合|central inverter|集中式/.test(low)) spec.architecture = 'dc-coupled';
  else if (/skid|power station|mv station|power block|一体机|升压一体|预制舱/.test(low)) spec.architecture = 'mv-skid';
  else if (/string|separate pcs|distributed pcs|组串|分散/.test(low)) spec.architecture = 'pcs-string';
  if (spec.architecture) found.push(`architecture ${spec.architecture}`);
  if (/\bgis\b|gas[- ]insulated|sf6 switchgear|气体绝缘|组合电器/.test(low)) {
    spec.hvSwitchgear = 'gis';
    found.push('GIS (gas-insulated HV switchgear in a hall)');
  }
  if (/split[- ]?winding|double[- ]?split|分裂/.test(low)) {
    spec.mainSplit = true;
    found.push('split-winding main transformer (two MV busbar sections)');
  }
  if (/no buildings?|without buildings?|no (?:switch|control) rooms?|全户外|无建筑/.test(low)) {
    spec.buildings = false;
    found.push('no buildings');
  }
  if (/60\s*hz/.test(low)) spec.frequencyHz = 60;
  if (/no fence|without fence|无围栏/.test(low)) spec.fence = false;
  else if (/fence|围栏/.test(low)) spec.fence = true;
  if (/no ems|without ems/.test(low)) spec.ems = false;
  if ((m = t.match(/(?:named|called|name)\s*[:=]?\s*["“']([^"”']+)["”']/i))) spec.name = m[1].trim();

  if (!spec.powerMW && spec.energyMWh && spec.durationH) spec.powerMW = Math.round((spec.energyMWh / spec.durationH) * 100) / 100;
  if (!spec.powerMW) notes.push('No power found (for example "20 MW"). Please give the rated power.');
  if (spec.svgMvar === 'auto') spec.svgMvar = spec.powerMW ? Math.max(1, Math.round(spec.powerMW * 0.25)) : 5;
  if (spec.powerMW && !spec.energyMWh && !spec.durationH && !spec.containers) notes.push('No energy or duration found: the designer will assume 2 hours.');
  return { spec, found, notes };
}
