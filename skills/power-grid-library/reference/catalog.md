# power-grid-library equipment catalogue

Generated from the registry. Port ids marked "(optional)" may stay free. Port counts that depend on parameters (switchgear feeders f1…fN, MV power station dc1…dcN, combiner in1…inN, transformer lv or lv1+lv2) are shown for the default parameters. Sub-device counts also follow the parameters (racks, panels, inputs).

### transformer: Step-up transformer

Role: `transformer`. Changes the AC voltage: the PCS output (for example 690 V) goes up to the collection voltage (for example 35 kV). Losses: no-load (iron) losses all the time, load (copper) losses that grow with the square of the load.

- Ports (with default parameters): `lv1` AC 690 V, `lv2` AC 690 V, `hv` AC 35 kV
- Parameters: `ratedMVA`=5.5 MVA (0.05–1000), `hvVoltage`=35000 V (1000–765000), `lvVoltage`=690 V (200–400000), `lvWindings`=2 (1/2), `uk`=0.07 (0.03–0.2), `vectorGroup`="Dyn11", `cooling`="ONAN" (ONAN/ONAF/OFAF), `noLoadKW`=0 kW (0–500), `loadLossKW`=0 kW (0–5000)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `core` Magnetic core, `lv-winding` ×3 LV windings (double split) (power path 1), `hv-winding` ×3 HV winding (power path 2), `tap-changer` Off-circuit tap changer, `hv-bushing` ×3 HV bushings (power path 3), `lv-bushing` ×6 LV bushings, `radiators` ×2 Radiators, `conservator` Conservator and Buchholz relay

### switchgear: MV switchgear

Role: `bus`. Collects the storage feeders on the MV busbar and connects the station to the grid line. Each panel has a vacuum circuit breaker, current transformers and protection relays.

- Ports (with default parameters): `f1` AC 35 kV, `f2` AC 35 kV, `aux` AC 35 kV (optional), `line` AC 35 kV
- Parameters: `feeders`=2 (1–30), `aux`=true (true/false), `pt`=true (true/false), `gnd`=false (true/false), `incomers`=1 (1/2), `voltage`=35000 V (3000–52000), `busbarCurrent`=1250 A (400–4000), `feederCurrent`=630 A (100–2500)
- Breakers: `f1`, `f2`, `aux`, `line`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `busbar` Main busbar (power path 2), `vcb` ×4 Vacuum circuit breaker (power path 1), `ct` ×4 Current transformers, `relay` ×5 Protection relay, `vt` Voltage transformers

### aux-transformer: Auxiliary transformer

Role: `load`. Supplies the station itself: BMS, PCS control, EMS, battery cooling and lighting. This is why a storage station uses some power even when it is idle.

- Ports (with default parameters): `hv` AC 35 kV
- Parameters: `ratedKVA`=250 kVA (10–5000), `hvVoltage`=35000 V (1000–52000), `lvVoltage`=400 V (200–1000), `loadKW`=120 kW (0–5000), `pf`=0.95 (0.5–1)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `core-windings` Core and windings (power path 1), `hv-bushing` ×3 HV bushings, `lv-box` LV cable box (power path 2)

### ems: EMS / SCADA

Role: `controller`. The energy management system receives targets from the grid operator, reads every BMS (SOC, limits) and sends P and Q set-points to every PCS. SCADA shows all values and alarms to the operators.

- Ports (with default parameters): `net` data
- Parameters: `cabinets`=2 (1–6), `mast`=true (true/false)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `ems-controller` EMS controller, `ups` UPS, `scada` SCADA server and HMI, `network` Station network switch, `gps` GPS time clock

### grid: Grid connection (POI)

Role: `grid`. The point of interconnection with the utility grid. The revenue meter and the grid operator measure the station power here.

- Ports (with default parameters): `line` AC 35 kV
- Parameters: `voltage`=35000 V (400–765000), `frequency`=50 Hz (50/60), `scMVA`=500 MVA (10–100000), `style`="auto" (auto/pole/gantry), `span`=19 m (0–80)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `cable-termination` ×3 Cable terminations (power path 1), `surge-arrester` ×3 Surge arresters, `insulators` ×3 Line insulators (power path 2), `meter` Revenue meter (power path 3)

### svg: SVG / STATCOM (reactive power)

Role: `converter`. A static var generator: a converter without a battery that gives or absorbs reactive power to support the grid voltage and keep the power factor at the grid connection.

- Ports (with default parameters): `ac` AC 35 kV, `data` data
- Parameters: `ratedMvar`=5 Mvar (0.5–200), `voltage`=35000 V (400–66000), `eta`=0.99 (0.95–0.999)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `controller` SVG controller, `power-modules` ×3 Power module chain (power path 1), `cooling` Cooling fans, `reactor` ×3 Connection reactors (power path 2)

### hv-bay: HV switchyard bay

Role: `bus`. The outdoor high-voltage bay between the main transformer and the grid line: an SF6 circuit breaker that can switch and clear faults, disconnectors with earthing switches for a visible gap, current and voltage transformers for protection and metering, and surge arresters.

- Ports (with default parameters): `tx` AC 110 kV, `line` AC 110 kV
- Parameters: `voltage`=110000 V (35000–550000), `ratedCurrent`=2000 A (1250/2000/3150/4000), `breakingKA`=40 kA (31.5/40/50/63), `ctPrimary`=600 A (50–5000)
- Breakers: `tx`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `arrester` ×3 Surge arresters, `tx-disconnector` ×3 Transformer disconnector and earthing switch (power path 3), `breaker` ×3 SF6 circuit breaker (power path 2), `mechanism` Breaker operating mechanism, `ct` ×3 Current transformers (power path 1), `line-disconnector` ×3 Line disconnector and earthing switch (power path 4), `cvt` ×3 Capacitor voltage transformers (power path 5), `conductors` Bay conductors, `control-cabinet` Local control cabinet

### grounding-transformer: Grounding transformer and neutral resistor

Role: `load`. A zig-zag transformer that makes a neutral point for the MV system (the main transformer MV winding is delta and has none), and a resistor between that neutral and earth. In an earth fault the resistor limits the current to a known value, so the feeder relay trips only the faulty cable and the overvoltage stays low.

- Ports (with default parameters): `hv` AC 35 kV
- Parameters: `voltage`=35000 V (6000–52000), `faultCurrentA`=400 A (50–2000), `ratingSeconds`=10 s (5/10/30), `ratedKVA`=500 kVA (50–5000)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `core-windings` Zig-zag core and windings (power path 1), `hv-bushing` ×3 MV bushings, `neutral-bushing` Neutral bushing (power path 2), `neutral-ct` Neutral current transformer (power path 3), `resistor` Neutral resistor (NGR) (power path 4)

### protection-panels: Protection and metering panels

Role: `passive`. The secondary equipment: protection relays for the grid line, the main transformer and the MV busbar, a fault recorder, the revenue meters at the grid connection and the dispatch link (AGC / AVC, PMU). They read current and voltage transformers and decide in milliseconds which breaker must open.

- Ports (with default parameters): 
- Parameters: `transformer`=true (true/false), `lineVoltage`=110000 V (400–765000)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `line-protection` Line protection (power path 1), `transformer-protection` Main transformer protection (power path 2), `busbar-protection` MV busbar and feeder protection (power path 3), `fault-recorder` Fault recorder, `metering` Revenue metering (power path 4), `dispatch` Dispatch: AGC / AVC and PMU (power path 5)

### dc-system: Station DC power system

Role: `passive`. Chargers, a station battery and DC feeder panels. Relays, breaker coils and control systems run on this DC supply, so the station can still trip a breaker and report alarms when the AC auxiliary supply is lost.

- Ports (with default parameters): 
- Parameters: `voltage`=220 V (110/220), `batteryAh`=200 Ah (50–1000), `loadA`=15 A (1–200), `chargerModules`=4 (2–12)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `chargers` Chargers (rectifier modules) (power path 1), `battery` ×2 Station battery (power path 2), `dc-feeders` DC feeder panel (power path 3), `insulation-monitor` Insulation monitor

### battery-container: Battery container

Role: `storage`. Stores energy as DC. Battery racks work in parallel on one DC bus; the BMS watches every cell and gives the allowed charge and discharge power to the PCS and the EMS.

- Ports (with default parameters): `dc` DC 1165–1498 V, `data` data
- Parameters: `energyMWh`=5.016 MWh (0.1–12), `racks`=12 (1–24), `cellsSeries`=416 (50–600), `chemistry`="LFP" (LFP/NMC/NaIon), `cRate`=0.5 C (0.1–4), `length`=6.06 m (2.5–13), `soc`=0.6 (0–1), `socMin`=0.05 (0–0.5), `socMax`=0.95 (0.5–1)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `rack` ×12 Battery rack (power path 1), `dc-panel` DC combiner panel (power path 2), `bms` Battery management system (BMS)

### pcs: PCS (bidirectional inverter)

Role: `converter`. Converts battery DC to three-phase AC when discharging, and AC to DC when charging. It follows the P and Q set-points from the EMS and respects the power limits from the BMS.

- Ports (with default parameters): `dc` DC 1000–1500 V, `ac` AC 690 V, `data` data
- Parameters: `pMaxMW`=2.5 MW (0.05–8), `ratedMVA`=2.75 MVA (0.05–9), `acVoltage`=690 V (200–1500), `dcMin`=1000 V (200–1500), `dcMax`=1500 V (300–2000), `eta`=0.985 (0.9–0.995)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `dc-switch` DC switch and fuses (power path 1), `dc-link` DC-link capacitors (power path 2), `igbt` IGBT power modules (power path 3), `lcl-filter` LCL filter (power path 4), `ac-breaker` AC circuit breaker (power path 5), `controller` PCS controller, `cooling` Cooling fans

### mv-skid: MV power station (PCS + transformer + RMU)

Role: `converter`. PCS, step-up transformer and ring main unit on one skid. Battery DC goes in, medium-voltage AC comes out. Skids can be chained on one MV feeder through the RMU (mvIn → mvOut).

- Ports (with default parameters): `dc1` DC 1000–1500 V, `dc2` DC 1000–1500 V, `mvIn` AC 35 kV (optional), `mvOut` AC 35 kV, `data` data
- Parameters: `pcsCount`=2 (1–4), `pcsMW`=2.5 MW (0.5–5), `mvVoltage`=35000 V (6000–40500), `dcMin`=1000 V (300–1500), `dcMax`=1500 V (500–2000), `eta`=0.978 (0.9–0.995), `rmuCurrent`=630 A (200–1250)
- Breakers: `mvOut`, `mvIn`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `pcs` ×2 PCS unit (power path 1), `transformer` Transformer core and windings (power path 2), `rmu` Ring main unit (RMU) (power path 3)

### dc-combiner: DC combiner cabinet

Role: `bus`. Joins several battery DC outputs on one DC busbar, with a fuse and a switch-disconnector for each input, so that one PCS can use several battery containers.

- Ports (with default parameters): `in1` DC 1000–1500 V (optional), `in2` DC 1000–1500 V (optional), `in3` DC 1000–1500 V (optional), `in4` DC 1000–1500 V (optional), `out` DC 1000–1500 V
- Parameters: `inputs`=4 (2–12), `voltage`=1331 V (200–2000), `vMin`=1000 V (100–2000), `vMax`=1500 V (200–2000), `ratedCurrent`=4000 A (100–10000)
- Breakers: `in1`, `in2`, `in3`, `in4`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `fuses` ×4 Input fuses (power path 1), `busbar` DC busbar (power path 2), `dc-switch` Main DC switch (power path 3), `monitor` Current monitor and surge protection
