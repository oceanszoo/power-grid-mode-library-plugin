/**
 * Quasi-static power-flow simulation of a storage station.
 *
 * Every step:
 *  1. the EMS strategy gives a target power at the grid connection,
 *  2. the EMS splits it between the PCS (by state of charge and limits),
 *  3. each PCS ramps to its set-point and takes DC power from its batteries,
 *  4. batteries update state of charge, voltage, current and temperature,
 *  5. a sweep from the batteries up to the grid adds up power on every cable,
 *     transformer and busbar, with losses.
 * It is a teaching model (radial network, balanced three-phase, nominal AC
 * voltages), not a load-flow program.
 */
import { SQRT3, clamp, HZ } from '../core/units.js';
import { cellOCV } from './battery.js';
import { getStrategy } from './strategies.js';

const EPS = 1e-6;
const nowMs = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());

export class Simulator {
  /**
   * @param {import('../core/model.js').StationModel} model
   * @param {object} [control] initial control settings (see setControl)
   */
  constructor(model, control = {}) {
    this.model = model;
    this.speed = control.speed ?? 60; // simulated seconds per real second
    this.hour = control.startHour ?? 12;
    this.control = { strategy: 'manual', mode: 'idle', ...model.control, ...control };
    this.openPorts = new Set(control.openBreakers || model.control.openBreakers || []);
    this.f0 = HZ;
    this.f = HZ;
    this._fNoise = 0;
    this._fEvent = -1;
    this._corr = 0;
    this.Ptarget = 0;
    this.Pcmd = 0;
    this.time = 0;
    this.energy = { importedMWh: 0, exportedMWh: 0 };
    this.summary = null;
    this.alarms = [];
    this.earthFault = null;
    this.faultRecords = 0;
    this._initStates();
    this.rebuild();
    this.step(0);
  }

  _initStates() {
    for (const e of this.model.equipment.values()) {
      const el = e.electrical;
      switch (e.role) {
        case 'storage':
          e.state = { soc: clamp(el.soc0 ?? this.control.soc ?? 0.6, 0, 1), Pdc: 0, Vdc: 0, Idc: 0, limD: 0, limC: 0, tempC: 25, status: 'ok' };
          break;
        case 'converter':
          e.state = { P: 0, Q: 0, Pcmd: 0, Qcmd: 0, Pdc: 0, loss: 0, I: 0, limD: 0, limC: 0, limited: false, running: false, storages: [], status: 'ok' };
          break;
        case 'transformer':
          e.state = { P: 0, Q: 0, S: 0, loss: 0, loading: 0, I: 0, status: 'ok' };
          break;
        case 'grid':
          this.f0 = el.frequency || HZ;
          this.f = this.f0;
          e.state = { P: 0, Q: 0, I: 0, status: 'ok' };
          break;
        default:
          e.state = { P: 0, Q: 0, status: 'ok' };
      }
      e.state.energized = false;
      e.state.ports = {};
    }
    for (const c of this.model.connections) c.flow = { P: 0, Q: 0, I: 0, V: c.voltage || 0, loss: 0, loading: 0, Ppar: 0, Qpar: 0 };
  }

  /** Recomputes the network after a breaker change. */
  rebuild() {
    this.topo = this.model.topology(this.openPorts);
    const { children, parent, energized } = this.topo;
    for (const e of this.model.equipment.values()) e.state.energized = energized.has(e) || (e.role === 'controller' || e.role === 'passive');
    for (const c of this.model.connections) {
      if (!c.valid) continue;
      const tree = parent.get(c.from.inst) === c || parent.get(c.to.inst) === c;
      c.flow.inTree = tree;
      c.flow.childIsFrom = parent.get(c.from.inst) === c;
      c.flow.energized = c.kind === 'data' ? true : tree && energized.has(c.from.inst);
      if (!c.flow.energized) Object.assign(c.flow, { P: 0, Q: 0, I: 0, loss: 0, loading: 0, Ppar: 0, Qpar: 0 });
    }
    // storages behind each converter (through DC busbars / combiners)
    for (const conv of this.model.byRole('converter')) {
      const found = [];
      const stack = [...(children.get(conv) || [])].filter((c) => c.kind === 'dc');
      while (stack.length) {
        const c = stack.pop();
        const child = parent.get(c.from.inst) === c ? c.from.inst : c.to.inst;
        if (child.role === 'storage') found.push(child);
        else if (child.role === 'bus') stack.push(...children.get(child).filter((x) => x.kind === 'dc'));
      }
      conv.state.storages = found;
    }
    for (const s of this.model.byRole('storage')) s.state.owner = null;
    for (const conv of this.model.byRole('converter')) for (const s of conv.state.storages) s.state.owner = conv;
    const ems = this.model.byRole('controller')[0] || null;
    this.ems = ems;
    const linked = ems ? this.model.controlledBy(ems) : null;
    this.converters = this.model.byRole('converter');
    for (const c of this.converters) c.state.controlled = !ems || linked.has(c) || this.model.control.autoLink !== false;
    this.rated = this.converters.reduce((a, c) => a + (c.electrical.pMaxMW ?? c.electrical.ratedMVA ?? 0), 0);
  }

  /** Changes control settings, e.g. { strategy:'manual', mode:'discharge', powerMW: 8 }. */
  setControl(c) {
    Object.assign(this.control, c);
    if ('speed' in c) this.speed = c.speed;
    if ('hour' in c) this.hour = c.hour;
  }

  /** Opens or closes the breaker at a port ("SWG", "f1"). */
  setBreaker(id, port, closed) {
    const k = `${id}.${port}`;
    if (closed) this.openPorts.delete(k);
    else this.openPorts.add(k);
    this.rebuild();
  }

  isBreakerClosed(id, port) {
    return !this.openPorts.has(`${id}.${port}`);
  }

  /** Sets the state of charge of all batteries (0..1) or of one battery. */
  setSOC(soc, id) {
    for (const s of this.model.byRole('storage')) if (!id || s.id === id) s.state.soc = clamp(soc, 0, 1);
  }

  /**
   * The equipment that grounds the MV system and the switchgear it feeds: a grounding
   * transformer on its switchgear panel, or a main transformer whose MV star point (X0)
   * is grounded through a neutral reactor or resistor (transformer param lvNeutral).
   * @returns {null|{gt: object, swg: object, current: number, where: string}}
   */
  neutralSource() {
    const eq = [...this.model.equipment.values()];
    const other = (inst, c) => (c.from.inst === inst ? c.to.inst : c.from.inst);
    for (const g of eq) {
      if (g.type !== 'grounding-transformer' || !g.state.energized) continue;
      const c = this.model.connections.find((x) => x.valid && x.kind !== 'data' && (x.from.inst === g || x.to.inst === g));
      if (c) return { gt: g, swg: other(g, c), current: g.electrical.faultCurrentA || 400, where: 'the neutral resistor' };
    }
    for (const t of eq) {
      const n = t.type === 'transformer' && t.state.energized ? t.electrical.mvNeutral : null;
      if (!n) continue;
      const c = (t.links.get('lv') || []).find((x) => x.valid);
      const swg = c ? other(t, c) : null;
      if (swg && swg.type === 'switchgear') return { gt: t, swg, current: n.If, where: `the neutral ${n.kind} of ${t.id}` };
    }
    return null;
  }

  /**
   * Starts a single-phase ground fault on a MV feeder cable. Needs a grounded MV
   * neutral (see neutralSource): the fault current flows back through the neutral
   * resistor or reactor, the feeder relay (51N) sees it and trips the feeder
   * breaker after o.tripAfter real seconds (default 3, slowed down to watch).
   * Returns false when the MV system has no energised neutral to ground.
   */
  triggerEarthFault(o = {}) {
    const src = this.neutralSource();
    if (!src) return false;
    const { gt, swg } = src;
    const feeders = [...swg.ports.keys()].filter((k) => /^f\d+$/.test(k) && (swg.links.get(k) || []).length && this.isBreakerClosed(swg.id, k));
    const port = o.port && swg.ports.has(o.port) ? o.port : feeders[0];
    if (!port) return false;
    this.clearEarthFault();
    this.faultRecords = (this.faultRecords || 0) + 1;
    // timed on the wall clock: the trip must come after the same real delay whatever the frame rate
    this.earthFault = { id: swg.id, port, gt: gt.id, phase: o.phase || 'A', t: 0, start: nowMs(), tripAfter: o.tripAfter ?? 3, tripped: false, current: src.current, where: src.where };
    if (gt.type === 'grounding-transformer') gt.state.status = 'fault';
    return true;
  }

  /** Ends a ground fault and closes the feeder breaker it tripped. */
  clearEarthFault() {
    const ef = this.earthFault;
    if (ef && ef.tripped) this.setBreaker(ef.id, ef.port, true);
    if (ef) { const gt = this.model.get(ef.gt); if (gt && gt.type === 'grounding-transformer') gt.state.status = 'ok'; }
    this.earthFault = null;
  }

  _earthFaultStep(dt) {
    const ef = this.earthFault;
    if (!ef || ef.tripped) return;
    ef.t = dt > 0 ? (nowMs() - ef.start) / 1000 : ef.t;
    if (ef.t >= ef.tripAfter) {
      ef.tripped = true;
      ef.trippedAt = this.time;
      const gt = this.model.get(ef.gt);
      if (gt && gt.type === 'grounding-transformer') gt.state.status = 'ok';
      this.setBreaker(ef.id, ef.port, false);
    }
  }

  /** Starts a grid frequency dip (for the frequency strategy). */
  triggerFrequencyEvent(depthHz = 0.25) {
    this._fEvent = 0;
    this._fDepth = depthHz;
  }

  _frequency(dt) {
    this._fNoise += ((Math.random() - 0.5) * 0.05 - this._fNoise) * Math.min(1, dt * 0.6);
    let fe = 0;
    if (this._fEvent >= 0) {
      const t = (this._fEvent += dt);
      const d = this._fDepth || 0.25;
      fe = t < 1.5 ? (-d * t) / 1.5 : t < 10 ? -d + (d - 0.05) * ((t - 1.5) / 8.5) : t < 20 ? -0.05 * (1 - (t - 10) / 10) : 0;
      if (t >= 20) this._fEvent = -1;
    }
    this.f = this.f0 + this._fNoise + fe;
  }

  /**
   * Advances the simulation.
   * @param {number} dt real seconds since the last step
   */
  step(dt) {
    const dts = dt * this.speed;
    const hours = dts / 3600;
    this.time += dts;
    this.hour = (this.hour + hours) % 24;
    this._frequency(dt);
    this._earthFaultStep(dt);
    const storages = this.model.byRole('storage');
    const socAvg = this._avgSOC(storages);

    // 1. target at the grid connection
    const strat = getStrategy(this.control.strategy);
    const ctx = { hour: this.hour, f: this.f, f0: this.f0, ratedMW: this.rated, soc: socAvg };
    const target = strat.target(ctx, this.control) || 0;
    const rate = (this.control.strategy === 'frequency' ? 3 : 0.8) * Math.max(this.rated, 0.1);
    this.Ptarget += clamp(target - this.Ptarget, -rate * dt, rate * dt);
    const Qtarget = this.control.qMvar || 0;

    // 2. converter limits and dispatch
    const convs = this.converters.filter((c) => c.state.energized && c.state.controlled);
    for (const c of this.converters) this._convLimits(c);
    const cap = convs.reduce((a, c) => ({ d: a.d + c.state.limD, c: a.c + c.state.limC }), { d: 0, c: 0 });
    let Pcmd = 0;
    if (Math.abs(this.Ptarget) > EPS && this.summary) {
      const lastP = this.summary.P;
      const sat = (this.Ptarget > 0 && this.Pcmd >= cap.d - EPS) || (this.Ptarget < 0 && this.Pcmd <= -cap.c + EPS);
      if (!sat) this._corr += (this.Ptarget - lastP) * Math.min(1, dt * 1.5);
      const lim = 0.15 * Math.max(this.rated, 0.1) + 0.5;
      this._corr = clamp(this._corr, -lim, lim);
      Pcmd = clamp(this.Ptarget + this._corr, -cap.c, cap.d);
    } else {
      this._corr = 0;
    }
    this.Pcmd = Pcmd;
    // reactive power: hold the Q target at the grid connection (0 = unity power factor)
    const qCapable = convs.filter((c) => Math.abs(c.state.P) > 1e-3 || Math.abs(Pcmd) > EPS || c.electrical.needsStorage === false);
    let Qcmd = 0;
    if (qCapable.length && this.summary && this.control.holdQ !== false) {
      this._corrQ = clamp((this._corrQ || 0) + (Qtarget - this.summary.Q) * Math.min(1, dt * 1.5), -(0.4 * this.rated + 1), 0.4 * this.rated + 1);
      Qcmd = Qtarget + this._corrQ;
    } else {
      this._corrQ = 0;
      Qcmd = qCapable.length ? Qtarget : 0;
    }
    this.Qcmd = Qcmd;
    this._dispatch(convs, Pcmd, Qcmd, qCapable);
    for (const c of this.converters) if (!c.state.energized || !c.state.controlled) { c.state.Pcmd = 0; c.state.Qcmd = 0; }

    // 3. converters ramp and draw DC power
    for (const c of this.converters) this._convStep(c, dt);
    // 4. batteries
    for (const s of storages) this._storageStep(s, dts);
    // 5. sweep
    this._sweep();
    this._summarise(storages, hours);
    return this.summary;
  }

  _avgSOC(storages) {
    let a = 0;
    let w = 0;
    for (const s of storages) {
      a += s.state.soc * (s.electrical.energyMWh || 1);
      w += s.electrical.energyMWh || 1;
    }
    return w ? a / w : 0;
  }

  _convLimits(c) {
    const el = c.electrical;
    const st = c.state;
    const pMax = el.pMaxMW ?? el.ratedMVA ?? 0;
    const eta = el.eta ?? 0.985;
    if (!st.energized) { st.limD = st.limC = 0; return; }
    if (el.needsStorage === false || !st.storages.length) {
      st.limD = el.needsStorage === false ? pMax : 0;
      st.limC = el.needsStorage === false ? pMax : 0;
      return;
    }
    let d = 0;
    let ch = 0;
    for (const s of st.storages) { d += s.state.limD; ch += s.state.limC; }
    st.limD = Math.min(pMax, d * eta);
    st.limC = Math.min(pMax, ch / eta);
  }

  _dispatch(convs, P, Q, qPool = convs) {
    for (const c of convs) { c.state.Pcmd = 0; c.state.Qcmd = 0; }
    if (Math.abs(P) > EPS) {
      const dis = P > 0;
      let left = Math.abs(P);
      let pool = convs.filter((c) => (dis ? c.state.limD : c.state.limC) > EPS && c.state.storages.length);
      for (let pass = 0; pass < 4 && left > EPS && pool.length; pass++) {
        const w = pool.map((c) => {
          const soc = this._avgSOC(c.state.storages);
          return (dis ? c.state.limD : c.state.limC) * ((dis ? soc : 1 - soc) + 0.05);
        });
        const sw = w.reduce((a, b) => a + b, 0) || 1;
        const next = [];
        let used = 0;
        pool.forEach((c, i) => {
          const lim = dis ? c.state.limD : c.state.limC;
          const have = Math.abs(c.state.Pcmd);
          const want = have + (left * w[i]) / sw;
          const got = Math.min(lim, want);
          used += got - have;
          c.state.Pcmd = dis ? got : -got;
          if (got < lim - EPS) next.push(c);
        });
        left -= used;
        pool = next;
      }
    }
    if (Math.abs(Q) > EPS && qPool.length) {
      const qcap = qPool.map((c) => c.electrical.qMaxMvar ?? c.electrical.ratedMVA ?? 0);
      const sq = qcap.reduce((a, b) => a + b, 0) || 1;
      qPool.forEach((c, i) => { c.state.Qcmd = clamp((Q * qcap[i]) / sq, -qcap[i], qcap[i]); });
    }
  }

  _convStep(c, dt) {
    const el = c.electrical;
    const st = c.state;
    const Sn = el.ratedMVA || el.pMaxMW || 1;
    const rate = Sn * 2.5 * Math.max(dt, 0);
    let Pt = st.energized ? st.Pcmd : 0;
    let Qt = st.energized ? st.Qcmd : 0;
    st.P += clamp(Pt - st.P, -rate, rate);
    st.Q += clamp(Qt - st.Q, -rate, rate);
    if (el.needsStorage !== false) st.P = clamp(st.P, -st.limC, st.limD); // BMS limits act at once
    if (!st.energized) { st.P = 0; st.Q = 0; }
    // apparent power limit, active power first
    const qMax = Math.sqrt(Math.max(0, Sn * Sn - st.P * st.P));
    st.Q = clamp(st.Q, -qMax, qMax);
    const S = Math.hypot(st.P, st.Q);
    st.running = st.energized && S > 1e-4;
    st.loss = st.running ? 1000 * Sn * (1 - (el.eta ?? 0.985)) * (0.1 + 0.9 * (S / Sn) ** 2) : 0; // kW
    st.limited = st.running && ((st.Pcmd > 0 && st.Pcmd >= st.limD - 1e-3 && st.limD < (el.pMaxMW ?? Sn) - 1e-3) || (st.Pcmd < 0 && -st.Pcmd >= st.limC - 1e-3 && st.limC < (el.pMaxMW ?? Sn) - 1e-3));
    if (el.needsStorage === false || !st.storages.length) {
      st.Pdc = 0;
      st.Pac = st.P - st.loss / 1000; // losses come from the grid
    } else {
      st.Pdc = st.P + st.loss / 1000;
      st.Pac = st.P;
      // split DC power between the batteries
      const dis = st.Pdc > 0;
      const list = st.storages;
      const w = list.map((s) => (dis ? s.state.limD : s.state.limC) + 1e-9);
      const sw = w.reduce((a, b) => a + b, 0);
      list.forEach((s, i) => { s.state.Pdc = (st.Pdc * w[i]) / sw; });
    }
    st.status = !st.energized ? 'off' : st.limited ? 'limit' : 'ok';
  }

  _storageStep(s, dts) {
    const el = s.electrical;
    const st = s.state;
    if (!st.owner || !st.energized) st.Pdc = 0;
    const n = el.cellsSeries || 416;
    const Voc = n * (el.ocv ? el.ocv(st.soc) : cellOCV(st.soc, el.chemistry));
    const R = el.rOhm ?? 0.01;
    const Pw = st.Pdc * 1e6;
    let disc = Voc * Voc - 4 * R * Pw;
    if (disc < 0) disc = 0;
    let I = R > 0 ? (Voc - Math.sqrt(disc)) / (2 * R) : Pw / Voc;
    const Ah0 = ((el.energyMWh || 1) * 1e6) / (el.vNom || Voc || 1);
    // the BMS never lets the SOC run past its window, even with large time steps
    if (dts > 0) {
      const iMax = ((st.soc - (el.socMin ?? 0.05) + 0.001) * Ah0 * 3600) / dts;
      const iMin = -(((el.socMax ?? 0.95) + 0.001 - st.soc) * Ah0 * 3600) / dts;
      if (I > iMax || I < iMin) {
        I = clamp(I, Math.min(0, iMin), Math.max(0, iMax));
        st.Pdc = ((Voc - I * R) * I) / 1e6;
      }
    }
    st.Idc = I;
    st.Vdc = Voc - I * R;
    st.Voc = Voc;
    const Ah = ((el.energyMWh || 1) * 1e6) / (el.vNom || Voc || 1);
    st.soc = clamp(st.soc - (I * dts) / 3600 / Ah, 0, 1);
    const pMax = el.pMaxMW || 1;
    const socMin = el.socMin ?? 0.05;
    const socMax = el.socMax ?? 0.95;
    st.limD = pMax * clamp((st.soc - socMin) / 0.02, 0, 1);
    st.limC = pMax * clamp((socMax - st.soc) / 0.02, 0, 1);
    const Irated = (pMax * 1e6) / (el.vNom || Voc);
    const Tss = 25 + 10 * (I / Irated) ** 2;
    st.tempC += (Tss - st.tempC) * (1 - Math.exp(-dts / 900));
    st.cRate = Math.abs(st.Pdc) / (el.energyMWh || 1);
    st.energyMWh = st.soc * (el.energyMWh || 0);
    st.status = !st.energized ? 'off' : st.soc <= socMin + 0.002 || st.soc >= socMax - 0.002 ? 'limit' : 'ok';
  }

  _sweep() {
    const { order, parent, children } = this.topo;
    const up = new Map();
    for (let k = order.length - 1; k >= 0; k--) {
      const n = order[k];
      const st = n.state;
      st.ports = {};
      if (!st.energized) { up.set(n, { P: 0, Q: 0, V: 0 }); continue; }
      let P = 0;
      let Q = 0;
      let Pdc = 0;
      let vdc = 0;
      let wdc = 0;
      for (const c of children.get(n)) {
        const f = c.flow;
        const childIsFrom = parent.get(c.from.inst) === c;
        const portHere = childIsFrom ? c.to.port : c.from.port;
        const pin = f.Ppar; // power arriving here from the child (MW)
        if (c.kind === 'dc') { Pdc += pin; vdc += f.V * Math.abs(f.I) + 1e-9 * f.V; wdc += Math.abs(f.I) + 1e-9; }
        else { P += pin; Q += f.Qpar; }
        st.ports[portHere] = { P: -pin, Q: c.kind === 'dc' ? 0 : -f.Qpar, I: f.I, V: f.V };
      }
      let Pu = 0;
      let Qu = 0;
      let V = 0;
      const el = n.electrical;
      switch (n.role) {
        case 'storage':
          Pu = st.Pdc; Qu = 0; V = st.Vdc;
          break;
        case 'converter':
          Pu = (st.Pac ?? st.P) + P; Qu = st.Q + Q;
          break;
        case 'transformer': {
          const Sn = el.ratedMVA || 1;
          const S = Math.hypot(P, Q);
          // copper losses and reactive power in the leakage reactance, in pu of the rating
          let cu = (S / Sn) ** 2;
          let qx = ((el.uk ?? 0.07) * S * S) / Sn;
          let halves = null;
          if (el.split) {
            // double split: the HV winding carries the sum, each LV half (rated Sn / 2) its own side;
            // half the load losses in the HV winding, a quarter in each half; star equivalent x1, x2
            halves = ['lv1', 'lv2'].map((k) => {
              const f = st.ports[k];
              const s = f ? Math.hypot(f.P, f.Q) : 0;
              return { S: s, loading: s / (Sn / 2) };
            });
            cu = 0.5 * (S / Sn) ** 2 + 0.25 * (halves[0].loading ** 2 + halves[1].loading ** 2);
            qx = (el.split.x1 * S * S + el.split.x2 * (halves[0].S ** 2 + halves[1].S ** 2)) / Sn;
          }
          const loss = ((el.noLoadKW ?? 0.00076 * Sn * 1000) + (el.loadLossKW ?? 0.0075 * Sn * 1000) * cu) / 1000;
          Pu = P - loss;
          Qu = Q - ((el.i0 ?? 0.005) * Sn + qx);
          const loading = Math.max(S / Sn, ...(halves ? halves.map((h) => h.loading) : []));
          Object.assign(st, { P: Pu, Q: Qu, S: Math.hypot(Pu, Qu), loss: loss * 1000, loading, halves });
          st.status = st.loading > 1.0 ? 'fault' : st.loading > 0.9 ? 'limit' : 'ok';
          break;
        }
        case 'load':
          Pu = P + Pdc - (el.pKW || 0) / 1000; Qu = Q - (el.qKvar || 0) / 1000;
          st.P = (el.pKW || 0) / 1000; st.Q = (el.qKvar || 0) / 1000;
          break;
        case 'grid':
          st.P = P + Pdc; st.Q = Q;
          break;
        default: // bus
          Pu = P + Pdc; Qu = Q;
          if (wdc > 0) V = vdc / wdc;
          st.P = Pu; st.Q = Qu;
      }
      up.set(n, { P: Pu, Q: Qu, V });
      // the cable to the parent
      const pc = parent.get(n);
      if (pc) {
        const f = pc.flow;
        const childIsFrom = pc.from.inst === n;
        const portHere = childIsFrom ? pc.from.port : pc.to.port;
        const v = pc.kind === 'dc' ? (V || pc.voltage) : n.ports.get(portHere).voltage;
        const I = pc.kind === 'dc' ? (Pu * 1e6) / Math.max(v, 1) : (Math.hypot(Pu, Qu) * 1e6) / (SQRT3 * v);
        const loss = ((pc.kind === 'dc' ? 2 : 3) * I * I * pc.resistance) / 1e6;
        f.V = v;
        f.I = I;
        f.loss = loss * 1000; // kW
        f.loading = pc.conductor.ampacity ? Math.abs(I) / pc.conductor.ampacity : 0;
        f.Ppar = Pu - loss; // power arriving at the parent end
        f.Qpar = Qu;
        const Pmid = Pu - loss / 2;
        f.P = childIsFrom ? Pmid : -Pmid; // + means from → to
        f.Q = childIsFrom ? Qu : -Qu;
        st.ports[portHere] = { P: Pu, Q: pc.kind === 'dc' ? 0 : Qu, I, V: v };
        st.flowUp = { P: Pu, Q: Qu, I, V: v };
      }
    }
  }

  _summarise(storages, hours) {
    const grids = this.model.byRole('grid').filter((g) => g.state.energized);
    const P = grids.reduce((a, g) => a + g.state.P, 0);
    const Q = grids.reduce((a, g) => a + g.state.Q, 0);
    const gv = grids[0]?.electrical.voltage || 34500;
    const I = (Math.hypot(P, Q) * 1e6) / (SQRT3 * gv);
    for (const g of grids) g.state.I = I;
    if (P > 0) this.energy.exportedMWh += P * hours;
    else this.energy.importedMWh -= P * hours;
    const losses = { pcs: 0, transformer: 0, cable: 0, aux: 0 };
    for (const e of this.model.equipment.values()) {
      if (e.role === 'converter') losses.pcs += e.state.loss / 1000;
      if (e.role === 'transformer' && e.state.energized) losses.transformer += e.state.loss / 1000;
      if (e.role === 'load' && e.state.energized) losses.aux += (e.electrical.pKW || 0) / 1000;
    }
    for (const c of this.model.connections) if (c.flow && c.flow.energized && c.kind !== 'data') losses.cable += (c.flow.loss || 0) / 1000;
    losses.total = losses.pcs + losses.transformer + losses.cable + losses.aux;
    const rated = storages.reduce((a, s) => a + (s.electrical.energyMWh || 0), 0);
    const stored = storages.reduce((a, s) => a + s.state.soc * (s.electrical.energyMWh || 0), 0);
    const alarms = [];
    for (const c of this.model.connections) if (c.flow?.loading > 1) alarms.push({ level: 'alarm', ids: [c.from.id, c.to.id], message: `Cable ${c.id} overloaded: ${Math.round(c.flow.loading * 100)} %` });
    for (const e of this.model.equipment.values()) {
      if (e.role === 'transformer' && e.state.loading > 1) {
        const h = e.state.halves ? e.state.halves.findIndex((x) => x.loading >= e.state.loading - 1e-9) : -1;
        alarms.push({ level: 'alarm', ids: [e.id], message: `${e.id} overloaded: ${Math.round(e.state.loading * 100)} %${h >= 0 ? ` (LV half ${h + 1})` : ''}` });
      }
      if (e.role === 'storage' && e.state.energized) {
        if (e.state.soc <= (e.electrical.socMin ?? 0.05) + 0.002) alarms.push({ level: 'note', ids: [e.id], message: `${e.id} is empty (SOC at the lower limit)` });
        if (e.state.soc >= (e.electrical.socMax ?? 0.95) - 0.002) alarms.push({ level: 'note', ids: [e.id], message: `${e.id} is full (SOC at the upper limit)` });
      }
    }
    const ef = this.earthFault;
    if (ef) alarms.push({ level: 'alarm', ids: [ef.id, ef.gt], message: ef.tripped ? `Ground fault on ${ef.id}.${ef.port} cleared: the feeder breaker tripped` : `Ground fault on ${ef.id}.${ef.port}: ${Math.round(ef.current)} A in ${ef.where || 'the neutral resistor'}` });
    for (const k of this.openPorts) alarms.push({ level: 'note', ids: [k.split('.')[0]], message: `Breaker ${k} is open` });
    const off = this.model.byRole('converter').filter((c) => !c.state.energized).length;
    if (off) alarms.push({ level: 'note', ids: [], message: `${off} PCS without grid voltage` });
    this.alarms = alarms;
    this.summary = {
      P,
      Q,
      S: Math.hypot(P, Q),
      pf: Math.hypot(P, Q) > 0.01 ? Math.abs(P) / Math.hypot(P, Q) : null,
      I,
      f: this.f,
      hour: this.hour,
      target: this.Ptarget,
      soc: this._avgSOC(storages),
      energyMWh: stored,
      energyRatedMWh: rated,
      ratedMW: this.rated,
      losses,
      imported: this.energy.importedMWh,
      exported: this.energy.exportedMWh,
      roundTrip: this.energy.importedMWh > 0.05 && this.energy.exportedMWh > 0.05 ? this.energy.exportedMWh / this.energy.importedMWh : null,
      mode: P > 0.005 ? 'discharge' : P < -0.005 ? 'charge' : 'idle',
      alarms,
    };
  }
}
