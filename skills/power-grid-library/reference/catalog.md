# power-grid-library equipment catalog

Generated from the registry. Port ids marked "(optional)" may stay free. Port counts that depend on parameters (switchgear feeders f1…fN, MV power station dc1…dcN, combiner in1…inN, transformer lv or lv1+lv2) are shown for the default parameters. Sub-device counts also follow the parameters (racks, panels, inputs).

### transformer: Step-up transformer

Role: `transformer`. Changes the AC voltage: the PCS output (for example 690 V) goes up to the collection voltage (for example 34.5 kV). Losses: no-load (iron) losses all the time, load (copper) losses that grow with the square of the load.

- Ports (with default parameters): `lv1` AC 690 V, `lv2` AC 690 V, `hv` AC 34.5 kV
- Parameters: `ratedMVA`=5.5 MVA (0.05–1000), `hvVoltage`=34500 V (1000–765000), `lvVoltage`=690 V (200–400000), `lvWindings`=2 (1/2), `uk`=0.07 (0.03–0.2), `splitFactor`=3.5 (1–4), `vectorGroup`="Dyn1", `lvNeutral`="none" (none/reactor/resistor), `ngrOhms`=0 Ω (0–500), `cooling`="ONAN" (ONAN/ONAF/OFAF), `noLoadKW`=0 kW (0–500), `loadLossKW`=0 kW (0–5000)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `core` Magnetic core, `lv-winding` ×3 LV windings (double split) (power path 1), `hv-winding` ×3 HV winding (power path 2), `tap-changer` Off-circuit tap changer, `hv-bushing` ×3 HV bushings (power path 3), `lv-bushing` ×6 LV bushings, `radiators` ×2 Radiators, `conservator` Conservator and Buchholz relay
- Rating plates (default parameters):
  - `core`: Construction: three-limb core, step-lap mitred joints; Steel: grain-oriented silicon steel, 0.27 mm sheets; Flux density at rated voltage: 1.7 T; No-load losses: 4.4 kW; Core mass (model): 3.4 t
  - `lv-winding`: Voltage: 690 V (star, 398 V per phase); Rated current: 2,301 A per half; Split factor: Kf 3.5 (impedance between the halves ÷ uk); Impedance HV to one half: 13.1 % (on the full rating); Turns per phase (model): 12 at 33 V per turn; Conductor: copper foil, paper insulated; Insulation level: max. 1.0 kV
  - `hv-winding`: Voltage: 34.5 kV (delta); Rated current: 92.0 A; Turns per phase (model): 1034; Taps: ±2 × 2.5 % (5 positions); Insulation level: max. 38.0 kV, BIL 150 kV; Load losses (all three phases): 41.3 kW at rated current
  - `tap-changer`: Type: off-circuit tap changer (de-energised); Positions: 5 (±2 × 2.5 %); Rated through current: 92.0 A; Step voltage: 863 V; Drive: hand wheel with padlock
  - `hv-bushing`: Type: solid porcelain bushing; Rated voltage: max. 38.0 kV; Rated current: 125 A; Lightning impulse (BIL): 150 kV; Creepage distance: 950 mm (25 mm per kV)
  - `lv-bushing`: Type: porcelain bushing with copper stem; Rated voltage: max. 1.0 kV; Rated current: 3150 A; Connection: cable lugs or flexible busbar from the PCS
  - `radiators`: Cooling: ONAN (oil natural, air natural); Panels: 2 banks × 24 fins; Heat at rated load: 45.7 kW; Top-oil rise limit: 60 K above the air
  - `conservator`: Oil in the transformer (model): 3.5 t mineral oil (1,060 gal); Conservator volume (model): 106 gal (about 10 %); Buchholz relay: two floats: alarm (slow gas), trip (oil surge); Breather: silica gel, orange when dry, green when wet

### switchgear: MV switchgear

Role: `bus`. Collects the storage feeders on the MV busbar and connects the station to the grid line. Each panel has a vacuum circuit breaker, current transformers and protection relays.

- Ports (with default parameters): `f1` AC 34.5 kV, `f2` AC 34.5 kV, `aux` AC 34.5 kV (optional), `line` AC 34.5 kV
- Parameters: `feeders`=2 (1–30), `aux`=true (true/false), `pt`=true (true/false), `gnd`=false (true/false), `incomers`=1 (1/2), `voltage`=34500 V (3000–52000), `busbarCurrent`=1250 A (400–4000), `feederCurrent`=630 A (100–2500)
- Breakers: `f1`, `f2`, `aux`, `line`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `busbar` Main busbar (power path 2), `vcb` ×4 Vacuum circuit breaker (power path 1), `ct` ×4 Current transformers, `relay` ×5 Protection relay, `vt` Voltage transformers
- Rating plates (default parameters):
  - `busbar`: Rated voltage: max. 38.0 kV, BIL 150 kV; Rated current: 1250 A; Copper per phase: 1 × 10 × 100 mm; Short-time withstand: 31.5 kA for 4 s, peak 80 kA; Phase marking: A, B, C tags: brown, orange, yellow
  - `vcb`: Rated voltage: max. 38.0 kV; Rated current: 630 A; Breaking current: 31.5 kA (short circuit); Operating sequence: O – 0.3 s – CO – 180 s – CO; Opening time: ≈ 40 ms; arc out at the next current zero; Mechanical life: 30 000 operations
  - `ct`: Ratio: 700 / 5 A; Protection core: C400 (IEEE C57.13: within 10 % up to 20 × rated current); Metering core: 0.3B-0.5 (IEEE C57.13 metering class); Thermal rating: 31.5 kA for 4 s; Type: cast-resin ring type
  - `relay`: Functions: 50/51, 50N/51N, 46 (unbalance); Overcurrent curve (51): U3 very inverse (IEEE C37.112), TD 2; Inputs: 4 × CT (5 A), 4 × VT (120 V), 16 binary inputs; Trip output: trip coil of the breaker, < 10 ms relay time; Communication: IEC 61850 (GOOSE between panels); Auxiliary supply: 125 V DC from the station battery
  - `vt`: Ratio: 34.5 kV : 120 V (288:1), broken-delta winding 3 × 69.3 V; Accuracy: 0.3 (metering), 1.2 (protection), IEEE C57.13; Burden: 30 VA per winding; HV fuses: 0.5 A, current-limiting; Open-delta winding: detects ground faults (3U0)

### aux-transformer: Auxiliary transformer

Role: `load`. Supplies the station itself: BMS, PCS control, EMS, battery cooling and lighting. This is why a storage station uses some power even when it is idle.

- Ports (with default parameters): `hv` AC 34.5 kV
- Parameters: `ratedKVA`=250 kVA (10–5000), `hvVoltage`=34500 V (1000–52000), `lvVoltage`=480 V (200–1000), `loadKW`=120 kW (0–5000), `pf`=0.95 (0.5–1)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `core-windings` Core and windings (power path 1), `hv-bushing` ×3 HV bushings, `lv-box` LV cable box (power path 2)
- Rating plates (default parameters):
  - `core-windings`: Rating: 250 kVA; Voltage ratio: 34.5 kV / 480 V; Vector group: Dyn1 (480Y/277 V: neutral for single-phase lighting loads); Impedance: 4 %; Losses (model): no-load 0.40 kW, load 2.8 kW
  - `hv-bushing`: Rated voltage: max. 38.0 kV, BIL 150 kV; Rated current: 10 A; HV fuse in the switchgear: 10 A
  - `lv-box`: Rated current: 315 A; System: solidly grounded wye: A, B, C, N, ground; Cables (model): 4 × 240 mm² copper per phase group; Feeds: battery cooling, PCS fans, BMS / EMS, lighting

### ems: EMS / SCADA

Role: `controller`. The energy management system receives targets from the grid operator, reads every BMS (SOC, limits) and sends P and Q set-points to every PCS. SCADA shows all values and alarms to the operators.

- Ports (with default parameters): `net` data
- Parameters: `cabinets`=2 (1–6), `mast`=true (true/false)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `ems-controller` EMS controller, `ups` UPS, `scada` SCADA server and HMI, `network` Station network switch, `gps` GPS time clock
- Rating plates (default parameters):
  - `ems-controller`: Hardware: industrial controller, 1 + 1 redundant; Control cycle: 200 ms (fast frequency response: 20 ms); Strategies: peak shaving, time shift, frequency support, schedule, AGC; Interfaces: Modbus TCP to PCS and BMS, DNP3 to the grid operator
  - `ups`: Rating: 10 kVA / 9 kW; Topology: online double conversion (no break on a supply failure); Battery: 32 × 12 V, 24 Ah VRLA blocks (9.2 kWh); Backup time: about 2 h at 3 kW
  - `scada`: Servers: 2, hot standby; History: 1 s values kept for 2 years; Operator stations: 2 HMI screens in the control room; Time stamps: from the GPS clock, 1 ms resolution
  - `network`: Ports: 24 × copper (RJ45), 4 × fiber (SFP); Topology: redundant ring (RSTP / PRP); Standard: IEC 61850-3 substation grade; Firewall: separates the station from the dispatch network
  - `gps`: Receiver: GPS + BeiDou, dual system; Outputs: IRIG-B, PTP (IEEE 1588), NTP; Holdover: keeps time within 10 µs for 1 h without satellites

### grid: Grid connection (POI)

Role: `grid`. The point of interconnection with the utility grid. The revenue meter and the grid operator measure the station power here.

- Ports (with default parameters): `line` AC 34.5 kV
- Parameters: `voltage`=34500 V (400–765000), `frequency`=60 Hz (60/50), `scMVA`=500 MVA (10–100000), `style`="auto" (auto/pole/gantry), `span`=19 m (0–80)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `cable-termination` ×3 Cable terminations (power path 1), `surge-arrester` ×3 Surge arresters, `insulators` ×3 Line insulators (power path 2), `meter` Revenue meter (power path 3)
- Rating plates (default parameters):
  - `cable-termination`: Rated voltage: max. 38.0 kV, BIL 150 kV; Cable (model): 1 × 300 mm² XLPE, aluminum, per phase; Type: outdoor, cold-shrink, silicone sheds; Creepage distance: 950 mm (25 mm per kV: heavy pollution, IEC 60815 class d)
  - `surge-arrester`: Rated voltage Ur (model): 34.4 kV; Continuous voltage Uc (model): 23.0 kV; Nominal discharge current: 10 kA (8/20 µs); Housing: silicone polymer, with surge counter
  - `insulators`: Type: porcelain post insulator, 6 sheds; Rated voltage: max. 38.0 kV; Creepage distance: 950 mm (25 mm per kV: heavy pollution, IEC 60815 class d); Bending strength: 12.5 kN
  - `meter`: Accuracy: ANSI C12.20 class 0.2 (active and reactive); Inputs: 3 × CT …/5 A, 3 × VT …/120 V; Registers: import and export, kWh and kvarh, 15-minute profile; Communication: to the grid operator and the ISO (DNP3)

### svg: STATCOM (reactive power)

Role: `converter`. A STATCOM (static synchronous compensator): a converter without a battery that gives or absorbs reactive power to support the grid voltage and keep the power factor at the grid connection.

- Ports (with default parameters): `ac` AC 34.5 kV, `data` data
- Parameters: `ratedMvar`=5 Mvar (0.5–200), `voltage`=34500 V (400–66000), `eta`=0.99 (0.95–0.999)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `controller` STATCOM controller, `power-modules` ×3 Power module chain (power path 1), `cooling` Cooling fans, `reactor` ×3 Connection reactors (power path 2)
- Rating plates (default parameters):
  - `controller`: Response time: < 10 ms from 0 to full output; Control modes: constant Q, voltage control, power factor control; Processor: DSP + FPGA, fiber links to every cell; Interfaces: IEC 61850 / Modbus TCP to the EMS
  - `power-modules`: Topology: cascaded H-bridge, star connected; Cells per phase: 12 (+1 spare, bypassed when a cell fails); Cell rating (model): 4500 V IGBTs, 2582 V DC; Phase rating: 1.67 Mvar, 84 A
  - `cooling`: Fans: 5 × axial, speed controlled; Heat at rated output: 50 kW; Air flow at full speed (model): 9,950 m³/h
  - `reactor`: Inductance (model): 94.7 mH (0.15 pu); Rated current: 84 A; Type: dry air-core, aluminum winding, outdoor; Safety distance: magnetic field: keep steel and people 1.5 × diameter away

### hv-bay: HV switchyard bay

Role: `bus`. The outdoor high-voltage bay between the main transformer and the grid line: an SF6 circuit breaker that can switch and clear faults, disconnectors with grounding switches for a visible gap, current and voltage transformers for protection and metering, and surge arresters.

- Ports (with default parameters): `tx` AC 138 kV, `line` AC 138 kV
- Parameters: `voltage`=138000 V (34500–550000), `ratedCurrent`=2000 A (1250/2000/3150/4000), `breakingKA`=40 kA (31.5/40/50/63), `ctPrimary`=600 A (50–5000)
- Breakers: `tx`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `arrester` ×3 Surge arresters, `tx-disconnector` ×3 Transformer disconnector and grounding switch (power path 3), `breaker` ×3 SF6 circuit breaker (power path 2), `mechanism` Breaker operating mechanism, `ct` ×3 Current transformers (power path 1), `line-disconnector` ×3 Line disconnector and grounding switch (power path 4), `cvt` ×3 Capacitor voltage transformers (power path 5), `conductors` Bay conductors, `control-cabinet` Local control cabinet
- Rating plates (default parameters):
  - `arrester`: Rated voltage Ur: 128 kV; Continuous voltage Uc: 101 kV; Nominal discharge current: 10 kA (8/20 µs); Residual voltage at 10 kA (model): 331 kV, below the BIL 650 kV; Housing: silicone polymer, metal-oxide varistor column inside
  - `tx-disconnector`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Short-time current: 40 kA for 3 s; Type: double-side break (center break), horizontal; Drive: motor, 125 V DC, with manual crank and interlocks
  - `breaker`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Breaking current: 40 kA (short circuit); Interrupter: self-blast SF6, one break per pole; Operating sequence: O – 0.3 s – CO – 3 min – CO; Break time: ≤ 3 cycles (50 ms at 60 Hz)
  - `mechanism`: Type: spring mechanism, motor charged; Spring charging time: < 15 s; Supply: 125 V DC motor and coils; Coils: 1 closing, 2 trip coils (separate circuits); Mechanical life: 10 000 operations
  - `ct`: Ratio: 600/5 A (several secondary cores); Protection cores: 3 × C800 (IEEE C57.13); Metering core: 0.3 B-0.5 (revenue meter); Insulation: oil and paper, Um 145.0 kV, BIL 650 kV; Short-time current: 40 kA for 3 s
  - `line-disconnector`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Short-time current: 40 kA for 3 s; Type: double-side break (center break), horizontal; Drive: motor, 125 V DC, with manual crank and interlocks
  - `cvt`: Ratio: 138 kV : 120 V (1150:1); Capacitance (model): 10,000 pF; Accuracy: 0.3 (metering), 1.2 (protection), IEEE C57.13; Carrier coupling: yes: line signals 40–500 kHz
  - `conductors`: Conductor: 3 × 400 mm² aluminum, steel reinforced (bundle, about 850 A each); Rated current: 2000 A; Phase spacing: 2.6 m; Height above ground: 4.2 m and more (safety clearance)
  - `control-cabinet`: Functions: local / remote control, interlocks, position indication; Supply: 125 V DC control, 120 V AC heaters and lights; Enclosure: stainless steel, IP55; Wiring: CT and VT terminals with test links

### grounding-transformer: Grounding transformer and neutral resistor

Role: `load`. A zig-zag transformer that makes a neutral point for the MV system (the main transformer MV winding is delta and has none), and a resistor between that neutral and ground. In a ground fault the resistor limits the current to a known value, so the feeder relay trips only the faulty cable and the overvoltage stays low.

- Ports (with default parameters): `hv` AC 34.5 kV
- Parameters: `voltage`=34500 V (6000–52000), `faultCurrentA`=400 A (50–2000), `ratingSeconds`=10 s (5/10/30), `ratedKVA`=500 kVA (50–5000)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `core-windings` Zig-zag core and windings (power path 1), `hv-bushing` ×3 MV bushings, `neutral-bushing` Neutral bushing (power path 2), `neutral-ct` Neutral current transformer (power path 3), `resistor` Neutral resistor (NGR) (power path 4)
- Rating plates (default parameters):
  - `core-windings`: Connection: zig-zag (ZN), star point brought out; Continuous rating: 500 kVA, 8.4 A; Neutral current rating: 400 A for 10 s; Zero-sequence impedance (model): 2.5 Ω per phase; Insulation: max. 38.0 kV, BIL 150 kV
  - `hv-bushing`: Rated voltage: max. 38.0 kV; Rated current: 250 A; Type: porcelain, solid stem
  - `neutral-bushing`: Rated voltage: max. 38.0 kV (the neutral can rise to the phase voltage); Rated current: 400 A for 10 s; Connection: cable to the neutral resistor through the CT
  - `neutral-ct`: Ratio: 600/5 A; Core: C200 (IEEE C57.13); Relay: neutral overcurrent 51N, 2.0 s (backup for the feeder relays); Type: ring core, low-voltage insulated (the cable carries the insulation)
  - `resistor`: Resistance: 49.8 Ω at 25 °C; Rated current and time: 400 A for 10 s; Energy rating: 80 MJ; Material: stainless-steel grids (AISI 304); Temperature rise limit: 760 °C (IEEE 32)

### protection-panels: Protection and metering panels

Role: `passive`. The secondary equipment: protection relays for the grid line, the main transformer and the MV busbar, a fault recorder, the revenue meters at the grid connection and the link to the grid operator (AGC, voltage schedule, PMU). They read current and voltage transformers and decide in milliseconds which breaker must open.

- Ports (with default parameters): 
- Parameters: `transformer`=true (true/false), `lineVoltage`=138000 V (400–765000)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `line-protection` Line protection (power path 1), `transformer-protection` Main transformer protection (power path 2), `busbar-protection` MV busbar and feeder protection (power path 3), `fault-recorder` Fault recorder, `metering` Revenue metering (power path 4), `dispatch` Dispatch: AGC, voltage schedule and PMU (power path 5)
- Rating plates (default parameters):
  - `line-protection`: Main 1: distance protection 21, 4 zones; Main 2: line differential 87L over fiber; Auto-reclose: single and three pole, 1 shot; Trip time: < 30 ms in zone 1; Line: 138 kV to the grid substation
  - `transformer-protection`: Main: differential 87T, harmonic restraint for inrush; Backup: overcurrent 50/51 on both sides (U3 very inverse, above the MV incomer), neutral 51N; Non-electrical: Buchholz, oil and winding temperature, pressure relief; Trip time: ≈ 30 ms (both breakers)
  - `busbar-protection`: Main: busbar differential 87B (low impedance); Ground faults: selects the faulty feeder (51N per feeder); Breaker failure: 50BF: trips the neighbors after 150 ms; Inputs: CTs of every MV panel
  - `fault-recorder`: Channels: 96 analog, 256 binary; Sampling: 10 kHz; Record: 0.5 s before to 5 s after the trigger; Time sync: GPS (IRIG-B), 1 µs
  - `metering`: Meters: main + check, ANSI C12.20 class 0.2; Inputs: metering cores of the CTs and VTs at the grid connection; Data: 15-minute load profile to the grid operator; Seals: sealed by the grid operator
  - `dispatch`: AGC: power target from the ISO / RTO, every 2–4 s; Voltage schedule: POI voltage (or Q) from the transmission operator; PMU: 30 or 60 phasors/s (IEEE C37.118), GPS time; Channels: dispatch data network, main + backup

### dc-system: Station DC power system

Role: `passive`. Chargers, a station battery and DC feeder panels. Relays, breaker coils and control systems run on this DC supply, so the station can still trip a breaker and report alarms when the AC auxiliary supply is lost.

- Ports (with default parameters): 
- Parameters: `voltage`=125 V (125/250/110/220), `batteryAh`=200 Ah (50–1000), `loadA`=15 A (1–200), `chargerModules`=4 (2–12)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `chargers` Chargers (rectifier modules) (power path 1), `battery` ×2 Station battery (power path 2), `dc-feeders` DC feeder panel (power path 3), `insulation-monitor` Insulation monitor
- Rating plates (default parameters):
  - `chargers`: Input: 3-phase 480 V AC, 60 Hz, power factor > 0.99; Output: 125 V DC, 4 × 12 A (N+1); Module power: 1.7 kW each, hot-swap; Float / boost voltage: 135 V / 141 V; Ripple: < 0.5 % (battery disconnected); Efficiency: > 94 %
  - `battery`: Type: VRLA (valve-regulated lead-acid), AGM; Capacity: 200 Ah (C10), 25.0 kWh; Cells: 60 × 2 V in series, 30 per cabinet; Float / end voltage: 2.25 V / 1.80 V per cell (135 V / 108 V); Short-circuit current: about 4.0 kA; Design life: 12 years at 25 °C
  - `dc-feeders`: Busbar: 125 V DC, 50 A; Outgoing circuits: 24 MCBs, 2 … 32 A, DC rated, curve C; Battery fuse: 50 A NH gG, with a fuse monitor; Breaking capacity: 10 kA DC at 125 V; Trip circuits: two independent feeders per breaker
  - `insulation-monitor`: Method: low-frequency test signal between the poles and ground; Range: 1 kΩ … 10 MΩ; Settings: pre-warning 100 kΩ, alarm 25 kΩ; Fault location: clip-on sensors on each feeder find the faulty circuit; System voltage: 125 V DC, IT (ungrounded)

### gis: Gas-insulated switchgear (GIS)

Role: `bus`. The high-voltage switchyard packed into grounded metal tubes filled with SF6 gas: busbar, circuit breakers, three-position disconnector and grounding switches, current and voltage transformers and surge arresters sit in sealed gas compartments, in about a tenth of the space of an outdoor bay. It stands indoors in a GIS hall; SF6-to-air bushings or cables connect it to the main transformer and the grid line.

- Ports (with default parameters): `tx` AC 138 kV, `line` AC 138 kV
- Parameters: `voltage`=138000 V (60000–550000), `busbars`="single" (single/double), `transformerBays`=1 (1/2), `lineBays`=1 (1/2), `ratedCurrent`=2000 A (1250/2000/3150/4000), `breakingKA`=40 kA (31.5/40/50/63), `ctPrimary`=600 A (50–5000), `outlet`="bushing" (bushing/cable)
- Breakers: `tx`, `line`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `busbar` Busbar (power path 6), `bus-disconnector` ×3 Busbar disconnector and grounding switch (power path 5), `breaker` ×2 SF6 circuit breaker (power path 4), `mechanism` ×2 Breaker operating mechanism, `ct` ×2 Current transformers, `feeder-disconnector` ×2 Feeder disconnector and grounding switches (power path 2), `vt` ×2 Voltage transformers, `arrester` ×2 Surge arresters, `outlet` ×2 SF6/air bushings and gas ducts (power path 1), `gas-monitoring` Gas compartments and density monitors, `lcc` ×3 Local control cubicles
- Rating plates (default parameters):
  - `busbar`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Short-time current: 40 kA for 3 s; Enclosure: three phases in one tube, aluminum, grounded; Insulation: SF6 at 0.45 MPa abs., cast-resin spacers
  - `bus-disconnector`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Short-time current: 40 kA for 3 s; Type: three-position switch: closed / open / grounded; Drive: motor 125 V DC, interlocked with the breaker
  - `breaker`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Breaking current: 40 kA (short circuit); Interrupter: self-blast SF6, one break per pole, three poles in one tank; Operating sequence: O – 0.3 s – CO – 3 min – CO; Break time: ≤ 3 cycles (50 ms at 60 Hz)
  - `mechanism`: Type: spring mechanism, motor charged; Spring charging time: < 15 s; Supply: 125 V DC motor and coils; Coils: 1 closing, 2 trip coils (separate circuits); Mechanical life: 10 000 operations (class M2)
  - `ct`: Ratio: 600/5 A, ring cores outside the gas; Protection cores: 3 × C800 (IEEE C57.13); Metering core: 0.3 B-0.5 (revenue meter); Short-time current: 40 kA for 3 s
  - `feeder-disconnector`: Rated voltage: max. 145.0 kV, BIL 650 kV; Rated current: 2000 A; Short-time current: 40 kA for 3 s; Type: three-position switch: closed / open / grounded; Fast grounding switch: make-proof, closes onto 40 kA peak-rated; Drive: motor 125 V DC, interlocked with the breaker
  - `vt`: Ratio: 138 kV : 120 V (1150:1); Accuracy: 0.3 (metering), 1.2 (protection), IEEE C57.13; Rated burden: 30 VA per winding; Insulation: SF6, own gas compartment
  - `arrester`: Rated voltage Ur: 128 kV; Continuous voltage Uc: 101 kV; Nominal discharge current: 10 kA (8/20 µs); Residual voltage at 10 kA (model): 317 kV, below the BIL 650 kV; Housing: metal-enclosed, SF6-insulated
  - `outlet`: Bushing: composite (silicone sheds), SF6 inside; Creepage distance: 3,625 mm (25 mm/kV, pollution class III); Rated current: 2000 A; Rated voltage: max. 145.0 kV, BIL 650 kV
  - `gas-monitoring`: Gas: SF6, 280 kg in the whole GIS (model); Leakage rate: < 0.1 % per year per compartment (IEC 62271-203); Monitors: temperature-compensated density, 2 alarm stages; Pressure relief: rupture disc in every compartment
  - `lcc`: Functions: local control, interlocking, position indication, gas alarms; Supply: 125 V DC control, 120 V AC heaters and lights; Wiring: CT and VT terminals with test links, fiber to the protection; Enclosure: steel, IP42, indoor

### building: Equipment building (see-through)

Role: `passive`. A transparent house around indoor equipment: the GIS hall, the MV switch room or the control room with the protection panels, the DC system and the EMS. Indoors the equipment is safe from rain, dust, salt and sun; the building has a grounding ring for every metal part, cable trenches and trays, and in a GIS hall a crane to lift the gas compartments. The glass walls are a drawing aid: the equipment inside stays visible.

- Ports (with default parameters): 
- Parameters: `use`="switch-room" (gis-hall/switch-room/control-room), `length`=12 m (3–150), `width`=8 m (3–80), `height`=5 m (2.8–25), `crane`="auto" (auto/true/false), `faultKA`=31.5 kA (5–80)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `structure` Steel frame, glass walls and roof, `earthing` Grounding ring and bonding, `cable-trench` Cable trench and cable trays
- Rating plates (default parameters):
  - `structure`: Size: 12.0 × 8.0 m, 5.0 m high; Frame: steel, 2 bays of 6.0 m; Volume: 480 m³; Room temperature: 5 … 40 °C (equipment rating)
  - `earthing`: Conductor: copper flat bar 50 × 5 mm = 250 mm²; Fault current: 31.5 kA for 1 s; Needed (adiabatic, copper): 220 mm²; Bonding: every enclosure, frame, cable screen and door
  - `cable-trench`: Trench: 0.8 m wide, chequer-plate covers; Trays: hot-dip galvanized ladder, 400 mm; Separation: power and control cables on separate trays; Fire stops: every wall and floor passage

### battery-container: Battery container

Role: `storage`. Stores energy as DC. Battery racks work in parallel on one DC bus; the BMS watches every cell and gives the allowed charge and discharge power to the PCS and the EMS.

- Ports (with default parameters): `dc` DC 1165–1498 V, `data` data
- Parameters: `energyMWh`=5.016 MWh (0.1–12), `racks`=12 (1–24), `cellsSeries`=416 (50–600), `chemistry`="LFP" (LFP/NMC/NaIon), `cRate`=0.5 C (0.1–4), `length`=6.06 m (2.5–13), `soc`=0.6 (0–1), `socMin`=0.05 (0–0.5), `socMax`=0.95 (0.5–1)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `rack` ×12 Battery rack (power path 1), `dc-panel` DC combiner panel (power path 2), `bms` Battery management system (BMS)
- Rating plates (default parameters):
  - `rack`: Modules: 8 in series, 52 cells each; Cells: 416 × 314 Ah LFP, 3.20 V; Nominal voltage: 1,331 V (1,165–1,498 V); Energy: 418 kWh; Rack fuse: 315 A, two contactors (+ and −); Highest current: 179 A at 0.50 C
  - `dc-panel`: Rated voltage: DC 1500 V; Rated current: 2500 A; Rack inputs: 12, each with a 315 A fuse; Main switch: load-break switch-disconnector, 2 poles; Protection: surge protection type 2, insulation monitor
  - `bms`: Architecture: 3 levels: module unit → rack BMS → master BMS; Cells monitored: 4992 voltages, 384 temperatures; Voltage accuracy: ± 2 mV; Balancing: passive, 100 mA per cell; Interfaces: CAN to the racks; Modbus TCP to the PCS and the EMS

### pcs: PCS (bidirectional inverter)

Role: `converter`. Converts battery DC to three-phase AC when discharging, and AC to DC when charging. It follows the P and Q set-points from the EMS and respects the power limits from the BMS.

- Ports (with default parameters): `dc` DC 1000–1500 V, `ac` AC 690 V, `data` data
- Parameters: `pMaxMW`=2.5 MW (0.05–8), `ratedMVA`=2.75 MVA (0.05–9), `acVoltage`=690 V (200–1500), `dcMin`=1000 V (200–1500), `dcMax`=1500 V (300–2000), `eta`=0.985 (0.9–0.995)
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `dc-switch` DC switch and fuses (power path 1), `dc-link` DC-link capacitors (power path 2), `igbt` IGBT power modules (power path 3), `lcl-filter` LCL filter (power path 4), `ac-breaker` AC circuit breaker (power path 5), `controller` PCS controller, `cooling` Cooling fans
- Rating plates (default parameters):
  - `dc-switch`: Rated voltage: DC 1500 V; Rated current: 3150 A; Fuses: 2 × 3150 A (DC+ and DC−), class aR; Short-circuit rating: 50 kA with the fuses; Highest battery current: 2,500 A at 1000 V
  - `dc-link`: Capacitance (model): 12.5 mF (about 5 mF per MW); Rated voltage: DC 1650 V; Capacitors: 6 metallised-film cans in parallel; Energy at the highest DC voltage: 14.1 kJ; Life (model): 100 000 h at 70 °C
  - `igbt`: Topology: 2-level, 3 phase legs (6 switches); IGBT modules: 12 × 2300 V / 2000 A; Rated AC current: 2,301 A rms; Switching frequency: 3 kHz (PWM); Cooling: forced air through aluminum heat sinks
  - `lcl-filter`: Inverter-side reactor (model): 37 µH (0.08 pu); Filter capacitors (model): 766 µF per phase (0.05 pu); Resonance (model): 1,643 Hz, damped; Rated current: 2,301 A; Insulation class: H (180 °C)
  - `ac-breaker`: Rated voltage: 690 V AC; Rated current: 3150 A (withdrawable air breaker); Breaking capacity: 65 kA; Trip unit: electronic L-S-I (long, short, instantaneous); Settings (model): Ir = 2,416 A, Isd = 9,204 A
  - `controller`: Processor: DSP + FPGA; Current loop: 100 µs cycle; Grid functions: P / Q control, frequency droop, ride-through (LVRT / HVRT); Interfaces: Modbus TCP / IEC 61850 to the EMS, CAN to the BMS
  - `cooling`: Fans: 4 × axial, EC motors; Air flow at full speed (model): 7,463 m³/h; Heat at rated power: 37.5 kW; Control: speed follows the heat-sink temperature

### mv-skid: MV power station (PCS + transformer + MV switchgear)

Role: `converter`. PCS, step-up transformer and loop-feed MV switchgear on one skid. Battery DC goes in, medium-voltage AC comes out. Skids can be chained on one MV feeder through the MV switchgear (mvIn → mvOut).

- Ports (with default parameters): `dc1` DC 1000–1500 V, `dc2` DC 1000–1500 V, `mvIn` AC 34.5 kV (optional), `mvOut` AC 34.5 kV, `data` data
- Parameters: `pcsCount`=2 (1–4), `pcsMW`=2.5 MW (0.5–5), `mvVoltage`=34500 V (4160–40500), `dcMin`=1000 V (300–1500), `dcMax`=1500 V (500–2000), `eta`=0.978 (0.9–0.995), `rmuCurrent`=630 A (200–1250)
- Breakers: `mvOut`, `mvIn`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `pcs` ×2 PCS unit (power path 1), `transformer` Transformer core and windings (power path 2), `rmu` Loop-feed MV switchgear (power path 3)
- Rating plates (default parameters):
  - `pcs`: Rated power: 2.50 MW / 2.75 MVA; DC window: 1000–1500 V, max 2,500 A; AC side: 690 V, 2,301 A, 60 Hz; IGBT modules: 2300 V / 2000 A, 2 in parallel; DC-link capacitance: 12.5 mF (film); Filter: LCL, resonance 1,643 Hz
  - `transformer`: Rating: 5.50 MVA, ONAN; Voltages: 34.5 kV ±2 × 2.5 % / 690 V – 690 V; Vector group: Dy1y1 (split LV); Short-circuit impedance: uk 8 %; Rated currents: 92.0 A MV / 2,301 A per LV winding; Oil: about 3.5 t mineral or ester oil
  - `rmu`: Configuration: CCV: 2 cable switches + 1 vacuum breaker; Voltage: 34.5 kV (max. 38.0 kV, BIL 150 kV); Rated current: 630 A busbar and cable switches; Short-time current: 25 kA for 3 s; Insulation: SF6 gas at 1.4 bar abs, sealed for life; Transformer protection: self-powered relay, CT ratio 125/5 A

### dc-combiner: DC combiner cabinet

Role: `bus`. Joins several battery DC outputs on one DC busbar, with a fuse and a switch-disconnector for each input, so that one PCS can use several battery containers.

- Ports (with default parameters): `in1` DC 1000–1500 V (optional), `in2` DC 1000–1500 V (optional), `in3` DC 1000–1500 V (optional), `in4` DC 1000–1500 V (optional), `out` DC 1000–1500 V
- Parameters: `inputs`=4 (2–12), `voltage`=1331 V (200–2000), `vMin`=1000 V (100–2000), `vMax`=1500 V (200–2000), `ratedCurrent`=4000 A (100–10000)
- Breakers: `in1`, `in2`, `in3`, `in4`
- Sub-devices (focus `ID:part`, `ID:part#2` for one copy): `fuses` ×4 Input fuses (power path 1), `busbar` DC busbar (power path 2), `dc-switch` Main DC switch (power path 3), `monitor` Current monitor and surge protection
- Rating plates (default parameters):
  - `fuses`: Fuse type: gBat (battery protection) to IEC 60269-7; Rating: 1250 A, 1500 V DC; Breaking capacity: 50 kA DC, time constant up to 15 ms; Per input: one fuse in + and one in −; Indicator: striker with micro-switch, alarm to the EMS
  - `busbar`: Rated current: 4000 A continuous; Voltage: 1000–1500 V DC, insulation 2000 V; Copper: 2 × 2500 mm² (+ and −); Short-time current: 50 kA for 1 s; Temperature rise: ≤ 30 K at rated current
  - `dc-switch`: Rating: 4000 A, 1500 V DC; Utilization category: DC-21B (switches load current); Making capacity: 2 × rated current; Operation: rotary handle, padlockable in OFF, with auxiliary contacts; Mechanical life: 10 000 operations
  - `monitor`: Measured: 4 input currents (Hall sensors) and busbar voltage; Accuracy: ±0.5 % of reading; Communication: Modbus RTU / TCP to the EMS; Surge protection: type 2 SPD, Ucpv 1500 V, 40 kA (8/20 µs)
