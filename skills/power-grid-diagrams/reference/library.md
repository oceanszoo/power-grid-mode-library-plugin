# Diagram library: ready-made diagrams

Like the equipment library holds ready-made equipment, the diagram library holds ready-made diagrams. Pick one by name and the library fills in the numbers: from a unit of the lecture's station (`"of": "MT"`, default the first unit of that type), from `"params"` on a page, or from the type's defaults. Generated from `src/diagrams/library.js`.

```json
{ "type": "diagram", "id": "loss", "diagram": { "use": "transformer/losses", "of": "MT" } }
{ "type": "diagram", "diagram": { "use": "station/pq" } }
```

| Field | Meaning |
|---|---|
| `use` | The name of a ready-made diagram (pgl_diagram_library lists them), e.g. "transformer/losses", "pcs:igbt", "station/pq". |
| `of` | Lectures: the unit of the station whose numbers it shows, e.g. "MT" (default: the first unit of that type). |
| `params` | Parameters of the equipment when there is no station (a page), e.g. { "ratedMVA": 50 }; in a lecture they change the unit's own. |
| `id` | Name for "set:" and "mark:" (default: the last part of "use", e.g. "losses"). |
| `title` | Another title. |
| `note` | Another note under the diagram (default: the rule of thumb). |
| `h` | Height in px. |
| `value` | Where the slider starts. |
| `follow` | Lectures: the slider follows a live value of the station (P, soc, load …). |
| `drive` | Lectures: the slider sets the station's power or state of charge (slider 0…100). |

Each one resolves to a diagram of one of the kinds (`reference/diagrams.md`), so `set:<id>=<value>`, `mark:<id>:<part>`, the checks F1–F3 and the browser check R3 work the same. To change more than the fields above, take the resolved diagram from `pgl_diagram_library({ "id": … })` and edit it.

## The station and the grid

| Name | Kind | Where | What it shows |
|---|---|---|---|
| `station/single-line` | single-line | lectures only (live station) | The single-line diagram of the lecture's own station: grid at the top, batteries at the bottom, wires colored by voltage level. Its breakers open and close the breakers of the 3D model; a click on a unit flies the model to it. |
| `station/pq` | pq | lectures and pages | The P-Q capability circle of all the station's inverters together, with the reactive power left at the slider's active power and, in a lecture, the live operating point. |
| `station/power` | trend | lectures only (live station) | A live trend of the power the station gives to the grid (+) or takes from it (−), with the EMS target. Changes as soon as the mode or the power changes. |
| `station/duration` | curve | lectures only (live station) | How long a full battery lasts at each power, with a slider that sets the station's power and the live power and state of charge under it: drag it and the station follows. |
| `station/losses` | curve | lectures and pages | The station's losses against power (no-load losses of the transformers and auxiliaries, plus losses that grow with the square of the current); the slider sets the station's power in a lecture. |
| `grid/frequency-dip` | nadir | lectures and pages | The grid frequency after the loss of a power plant (swing equation with a governor), with and without storage that answers after the slider's delay: the nadir, the load-shedding limit, what fast storage gains. |
| `grid/power-factor` | phasor | lectures and pages | Voltage and current phasors at a power factor angle, with the waves they make: what reactive power is. |
| `grid/time-shift` | chart | lectures and pages | One day of charging when power is cheap and discharging in the evening peak, with the price; the slider moves through the hours. |
| `grid/harmonics` | wave | lectures and pages | A 60 Hz current with the 5th and 7th harmonics an inverter adds, sampled at the slider's rate: how many samples a recorder needs. |
| `ems/control-loop` | block | lectures and pages | The control loop from the grid operator through the EMS and the PCS to the battery, with the meter closing the loop. In a lecture each box flies the 3D model to its unit. |
| `protection/clearing-budget` | bars | lectures and pages | The fault clearing time as a budget: relay, breaker and arc add up and must stay under the critical clearing time. |
| `protection/power-path` | block | lectures and pages | The power path of a storage station as a chain of boxes (battery, DC switch, PCS, transformer, switchgear, main transformer, grid). In a lecture each box flies the 3D model to its unit; click steps can mark one box after the other. |

## Battery container (`battery-container`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `battery-container/energy` | curve | Energy and C-rate | Energy sets how long the station can keep up a power; the C-rate sets how much power the cells allow. A grid service is sold as power for a time (for example 2 MW for 2 hours), so both numbers go into every contract with |
| `battery-container/soc-window` | bars | State of charge (SOC) window | The battery can only give energy it has and take energy it has room for. A station that sells frequency response must be ready to go both ways, so the EMS keeps the SOC near the middle. Near the limits the BMS lowers the |
| `battery-container:rack` | curve | Rack voltage against SOC | The racks set the DC voltage of the PCS. LFP voltage is flat in the middle and drops fast when the battery is nearly empty. Lower DC voltage means more current for the same power, more losses, and below about 1,000 V the |
| `battery-container:dc-panel` | bars | Current sharing between racks | All racks hang on one DC bus. A rack with a lower resistance or a higher SOC carries more current, heats up more and ages faster. If one rack reaches its current limit, the whole container must reduce power, and the grid |
| `battery-container:bms` | curve | Cell voltage accuracy | The BMS tells the EMS the state of charge, and the EMS tells the grid operator how much reserve is there. LFP voltage hardly changes in the middle (about 0.6 mV per % SOC), so a small voltage error becomes a large SOC er |

## PCS (bidirectional inverter) (`pcs`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `pcs/pq` | pq | Apparent power S | The PCS current limit sets a circle: active power P and reactive power Q together cannot pass S. At full active power there is little room left for reactive power, so a PCS sized a bit above its MW rating can still suppo |
| `pcs/efficiency` | curve | Efficiency | The PCS loses about 37.5 kW at full power, and it pays this twice per cycle: once when charging and once when discharging. At low power the fixed losses (fans, control, magnetising the filter) weigh more, so the EMS shou |
| `pcs/dc-window` | curve | DC voltage window | To make a sine wave of a given AC voltage the inverter needs a high enough DC voltage. When the battery is low or the grid voltage is high, the PCS runs out of voltage: it must reduce power or stop. This is why the batte |
| `pcs:dc-switch` | curve | DC fuses | A short circuit on the DC side is fed by the whole battery and has no current zero to stop it. The aR fuses must melt within a few milliseconds, before the IGBTs and the cables are damaged, but they must never blow at th |
| `pcs:dc-link` | curve | DC-link capacitance | The capacitors hold the DC voltage steady while the IGBTs switch thousands of times per second. Too little capacitance gives a wavy DC voltage, which shows up as distorted AC current in the grid; the capacitors also stor |
| `pcs:igbt` | curve | Switching frequency | Faster switching makes the AC current smoother (fewer harmonics into the grid, smaller filter), but every switching costs energy, so losses and heat grow. Slower switching saves losses but puts more distortion into the g |
| `pcs:lcl-filter` | curve | Filter resonance | The LCL filter stops the switching frequency from reaching the grid. Above its resonance it blocks harmonics strongly; at the resonance itself it would amplify them, so it is damped and placed well below the switching fr |
| `pcs:ac-breaker` | curve | Trip settings | The AC breaker separates the PCS from the transformer. Its long-time setting lets the PCS run at full current; the short-time and instantaneous settings clear an internal fault fast so the transformer and the other PCS u |
| `pcs:controller` | curve | Reactive current during a voltage dip | When a fault makes the grid voltage dip, the controller must stay connected and inject reactive current to hold the voltage up. The factor K sets how much reactive current per volt of dip; a higher K helps the grid more  |
| `pcs:cooling` | curve | Cooling and ambient temperature | All PCS losses become heat that the fans must carry away. On a hot day the air is warmer, so the PCS must reduce its current to protect the IGBTs: the station can then give less power to the grid exactly when demand for  |

## MV power station (PCS + transformer + MV switchgear) (`mv-skid`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `mv-skid/rating` | pq | Rating of the skid | Like one big PCS, the skid can give active and reactive power inside a circle. The transformer is sized a bit above the MW rating so the station can still support the grid voltage at full power. |
| `mv-skid/efficiency` | curve | Efficiency PCS + transformer | Every MWh that goes into the battery and comes back passes the PCS and the transformer twice. The transformer iron losses are there 24 hours a day, even when the station idles. |
| `mv-skid:pcs` | curve | DC voltage window | Each PCS must make 690 V AC from the battery voltage. When the battery is nearly empty its voltage is low, so the PCS needs more current for the same power and may have to limit power. |
| `mv-skid:transformer` | curve | Short-circuit impedance uk | The skid transformer limits the fault current that the 34.5 kV network can push into a PCS fault (and the PCS into a cable fault). A higher uk lowers the fault current but costs voltage drop and reactive power at full lo |
| `mv-skid:rmu` | bars | MV switch rated current and the cable chain | Skids are chained: the MV switchgear of the first skid carries the current of every skid behind it. With 92.0 A per skid, up to 6 skids could share one cable by the MV switch rating, but the cable usually sets a lower li |

## DC combiner cabinet (`dc-combiner`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `dc-combiner/busbar-current` | bars | Busbar rated current | The power the PCS can take from the batteries is current × voltage. At a low battery voltage the same power needs more current, so the busbar rating limits the power exactly when the batteries are nearly empty. |
| `dc-combiner/voltage-match` | curve | Voltage match before connecting | Containers at different SOC have different voltages. Closing an input switch connects them through very small resistances, so a large current flows from the fuller to the emptier container until the voltages meet. Too la |
| `dc-combiner:fuses` | curve | Fuse rating | If one container has an internal short circuit, all the others feed into it. The fuse of that input must open fast enough to save the healthy containers and the busbar, while it lets the normal current pass all day. |
| `dc-combiner:busbar` | curve | Temperature rise of the busbar | Busbar losses grow with the square of the current. A busbar that runs hot ages its supports and joints; a loose joint gets hotter still, which is the most common cause of fires in DC cabinets. |
| `dc-combiner:dc-switch` | curve | Short-time withstand | Before the fuses open, the fault current also flows through the main switch. It must survive the forces and the heat of that current without welding shut, so the container can be isolated afterwards. |
| `dc-combiner:monitor` | bars | Imbalance alarm | The monitor compares the currents of the inputs. A container that carries much less current than the others is getting weak or has a blown fuse; one that carries much more ages faster. The EMS lowers the power or plans m |

## Step-up transformer (`transformer`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `transformer/load` | curve | Rated power and load | The rating is set by temperature: losses heat the windings, and paper insulation ages twice as fast for every 6 K above 98 °C at the hottest spot. The station can overload the transformer for a short time (a peak), but a |
| `transformer/uk` | curve | Short-circuit impedance uk | uk is the voltage, in % of rated, that drives rated current through the transformer when its other side is shorted. It limits the fault current that the breakers must interrupt, but it also causes voltage drop and reacti |
| `transformer/losses` | curve | Losses | Iron losses are there all day, even when the battery idles; copper losses grow with the square of the load. For a storage station that idles many hours, low no-load losses save more energy than low load losses. |
| `transformer:core` | curve | Flux density | The core carries the magnetic flux, which follows the voltage. If the grid voltage rises (or the frequency falls), the core nears saturation: the magnetising current rises steeply, is full of harmonics, and the core heat |
| `transformer:lv-winding` | curve | Split factor Kf | The LV winding is split into two halves, one above the other, each with its own PCS. Both halves face the same HV winding, so each one sees the grid through a normal impedance, but they are only loosely coupled to each o |
| `transformer:hv-winding` | curve | Load losses | The HV winding links the station to the 34.5 kV network. Its turns ratio to the LV winding fixes the voltage ratio, its insulation (BIL 150 kV) must survive lightning surges from the network, and its resistance gives abo |
| `transformer:tap-changer` | bars | Tap range | The grid voltage is not always the same. The tap changer adds or removes HV turns so the PCS side stays near 690 V. This off-circuit tap changer may only be moved with the transformer switched off, so its position is cho |
| `transformer:hv-bushing` | bars | Insulation level | The bushing takes the HV conductor through the grounded tank lid. Lightning surges on the line can reach many times the normal voltage; the surge arresters cut them down, and the bushing insulation (BIL) must withstand w |
| `transformer:lv-bushing` | curve | Rated current | The LV bushings carry the full PCS current. Every bolted joint has a small contact resistance; at thousands of amperes even a few micro-ohms make real heat, and a loose joint can overheat and fail. |
| `transformer:radiators` | curve | Cooling | Radiators carry the heat of the losses to the air. With fans (ONAF) the same transformer can carry about 25–30 % more power, because the heat leaves faster. A hot day or blocked radiators means less power for the grid. |
| `transformer:conservator` | curve | Oil volume | Oil expands when it warms up. The conservator gives it room, so the tank stays full at all temperatures. Its Buchholz relay catches gas from an internal fault and trips the transformer within about 0.1 s, before an arc c |
| `transformer:neutral-device` | curve | Neutral grounding | Grounding the HV star point keeps the healthy phases close to normal voltage during a ground fault (an "effectively grounded" network, the rule on US transmission systems), so the insulation and arresters can be smaller  |
| `transformer:mv-neutral` | curve | Neutral grounding reactor | The 34.5 kV collection system is grounded at the main transformer's star point (X0) through a reactor: the usual North American design for storage and renewable plants, because the PCS cannot ground the system. A larger  |

## MV switchgear (`switchgear`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `switchgear/busbar-current` | bars | Busbar rated current | All feeder currents add up on the busbar. Its rating limits the station power that can reach the grid through this switchgear; each feeder panel (630 A) limits one storage block. |
| `switchgear/short-circuit` | curve | Short-circuit rating | The breakers must interrupt, and the busbar must survive, the largest fault current: the grid contribution plus what the PCS units add. A stronger grid (or a new power plant nearby) raises the fault current; if it passes |
| `switchgear:busbar` | curve | Short-time withstand | Until a breaker opens, the fault current heats the busbar and pushes the bars apart with large forces. The withstand rating says how long it survives; the protection must clear the fault well within that time. |
| `switchgear:vcb` | curve | Fault clearing time | Until the breaker opens, everyone near the fault sees a deep voltage dip. Storage units and wind or solar plants must ride through it; if the fault lasts longer than the grid code curve allows, they trip and the grid los |
| `switchgear:ct` | curve | Accuracy limit | Relays see the grid only through current transformers. A protection CT must stay accurate up to its accuracy limit (here 20 × rated); above that the core saturates, the secondary current is too small, and a relay may tri |
| `switchgear:relay` | curve | Time grading | Only the breaker nearest the fault should open. The feeder relay is set faster than the incomer relay, so a cable fault takes out one storage block and the rest of the station keeps working. The time gap between the curv |
| `switchgear:vt` | curve | Ground-fault detection (broken delta) | In a resistance-grounded network a ground fault shifts the neutral voltage. The broken-delta winding of the VTs (three 69.3 V windings in series) measures it (3V0): about 208 V for a solid fault, less when the fault has  |

## Auxiliary transformer (`aux-transformer`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `aux-transformer/rating` | bars | Rating against auxiliary load | Storage stations use a few % of their power for cooling and control, all day. The auxiliary transformer must carry the peak (hot day, full charging), and every kWh it delivers is energy the station does not sell. |
| `aux-transformer/impedance` | curve | Impedance | The impedance limits the fault current on the 480 V side. Low impedance gives a stiff voltage when big fans start, but a high fault current for the LV breakers. |
| `aux-transformer:core-windings` | curve | Losses | Small transformers lose a larger share of their power. The no-load losses run 8,760 hours a year whether the station works or not. |
| `aux-transformer:hv-bushing` | curve | HV fuse | A fault inside this small transformer must be cleared without tripping the whole 34.5 kV busbar. The HV fuse melts within milliseconds at fault current, but it must survive the inrush when the transformer is switched on  |
| `aux-transformer:lv-box` | curve | LV cable voltage drop | The 480 V cables to the cooling units and the PCS fans drop some voltage. Too much drop and big motors fail to start on a hot day, exactly when cooling is needed most. |

## EMS / SCADA (`ems`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `ems/response-time` | nadir | Response time | When a big power plant trips, the grid frequency falls. A storage station that answers within a fraction of a second catches the fall early and keeps the lowest frequency higher, before slow power plants can react. The l |
| `ems/droop` | curve | Frequency droop | Droop says how much power the station gives for a frequency change. A smaller droop gives more power for the same deviation: the station supports the grid harder but uses its energy faster. |
| `ems:ems-controller` | curve | Control cycle | The EMS sends new set-points once per cycle. Between updates the station keeps the old value, so while the target ramps the output lags behind as a staircase. A slow cycle makes tracking of the grid operator's signal poo |
| `ems:ups` | curve | Backup time | If the auxiliary supply is lost (for example in a blackout), the UPS keeps the EMS, the network and the protection running, so the station stays controllable and can help restart the grid (black start). |
| `ems:scada` | curve | Scan time | SCADA shows the operators what happens and stores the history. If it scans too slowly, short events (a frequency dip, a power swing) are missed or look smaller than they were, and the grid operator gets a wrong picture. |
| `ems:rtu` | bars | Telecontrol latency | The RTU sends measurements to the grid operator and receives orders (AGC set-points, voltage schedule). Every step adds delay; with a long delay the operator controls the station on old values. |
| `ems:network` | bars | Network delay | Protection relays send trip and blocking signals to each other over the station network (GOOSE). The network delay adds to the fault clearing time; with a slow or overloaded network the breakers open later and the voltag |
| `ems:gps` | curve | Time accuracy | Events, fault records and phasor measurements carry a time stamp. A time error of 1 ms equals 21.6° of a 60 Hz wave, so phasor measurements (PMU) and fault analysis between stations need microsecond accuracy. |

## Grid connection (POI) (`grid`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `grid/strength` | curve | Grid strength (short-circuit power) | A strong grid barely notices the station; a weak grid sees its voltage move when the station changes power. Reactive power moves the voltage about five times more than active power, which is why storage and STATCOMs cont |
| `grid/voltage` | curve | Connection voltage | For the same power, a higher voltage means a smaller current, so cables are thinner and losses smaller (losses grow with current²). This is why large stations connect at 138 or 230 kV and small ones at 13.8 or 34.5 kV. |
| `grid:cable-termination` | curve | Cable current rating | The cable from the station to the grid heats up with current. XLPE insulation may run at 90 °C; above that it ages fast. The cable rating, not only the transformer, can limit the power the station exports. |
| `grid:surge-arrester` | bars | Protection level | Lightning on the overhead line sends a steep voltage wave into the station. The arrester conducts it to ground and limits the voltage to its residual voltage, so cables, transformers and switchgear survive. |
| `grid:insulators` | bars | Creepage distance | Dust, salt and rain make a conducting film on insulators. If the leakage path is too short, small discharges grow into a flashover and the line trips. The creepage needed depends on the pollution at the site. |
| `grid:disconnector` | curve | Short-time withstand | The disconnector gives a visible open point for safe work. It never breaks load current, but it must survive the full fault current until the breaker clears it. |
| `grid:meter` | curve | Accuracy class | The meter counts every MWh the station exports and imports, and that is what the station is paid for. A small error over a year is a lot of energy. |

## STATCOM (reactive power) (`svg`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `svg/rating` | curve | Reactive power rating | Reactive power moves the voltage: giving Q raises it, absorbing Q lowers it. The rating sets how far the STATCOM can push the voltage, and the grid strength sets how much one Mvar moves it. |
| `svg/slope` | curve | Voltage control slope | In voltage control the STATCOM gives more Q the lower the voltage is. The slope says how much: a small slope holds the voltage tightly but the STATCOM reaches its limit early; a larger slope shares the work with other pl |
| `svg:controller` | curve | Response time | The controller measures the voltage and changes the reactive current within one cycle. After a fault, a fast STATCOM pulls the voltage back up before motors stall and before other converters trip. |
| `svg:power-modules` | bars | Cells per phase | Each phase is a chain of H-bridge cells in series: together they reach the grid voltage. If a cell fails it is bypassed; the spare keeps enough voltage for full output, so the STATCOM stays in service. |
| `svg:cooling` | curve | Air flow | The cells lose about 1 % of the reactive power as heat. The fans must carry it away; on a hot day or with a failed fan the STATCOM must reduce its output. |
| `svg:reactor` | curve | Reactor impedance | The STATCOM makes reactive power by pushing its own voltage above or below the grid voltage across the reactor. The reactor turns that voltage difference into reactive current and smooths the switching ripple. |

## HV switchyard bay (`hv-bay`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `hv-bay/breaking-current` | curve | Breaking current | The breaker must interrupt the largest fault current the grid can push at this point. As the grid grows (new lines, new plants), the fault level rises; a breaker that is too small cannot clear a fault, and a wider area m |
| `hv-bay/ct-ratio` | bars | Rated current and CT ratio | The bay can carry 478 MVA, far more than most storage stations. In practice the current transformers (600 A) set the useful range: metering is accurate up to about 120 % of the CT rating. |
| `hv-bay:arrester` | bars | Protection level | Arresters next to the transformer limit lightning and switching surges. The closer they are, the better they protect, because the wave reflects and grows along the conductor. |
| `hv-bay:tx-disconnector` | curve | Short-time withstand | The disconnector gives a visible gap for safe work on the transformer. It does not break current, but it must carry the fault current until the breaker opens, without the contacts welding or the blade jumping open. |
| `hv-bay:breaker` | curve | DC component at contact parting | A fault current starts with a DC offset that dies away with the network time constant (about 45 ms). The earlier the contacts part, the larger the offset the breaker must interrupt, and the harder its job. This is why br |
| `hv-bay:mechanism` | bars | Auto-reclose dead time | Most faults on overhead lines are brief (lightning, a bird). The breaker opens, waits, and closes again; if the fault is gone, the line is back in a fraction of a second. The air in the arc path needs time to recover, so |
| `hv-bay:ct` | curve | Accuracy limit | High-voltage faults carry large currents with a long DC offset, which pushes CT cores into saturation. Protection cores are chosen with a high C rating (here C800, the highest) so that distance and differential relays se |
| `hv-bay:line-disconnector` | bars | Creepage distance | Outdoor insulators of the disconnector are wet and dirty for much of the year. Enough creepage stops surface discharges from growing into a flashover that trips the line. |
| `hv-bay:cvt` | curve | Transient response | A capacitor voltage transformer measures the line voltage with a capacitor divider. After a close-in fault its output does not drop at once but rings for a few cycles; a bigger capacitance rings less. Fast distance relay |
| `hv-bay:conductors` | curve | Conductor temperature | The bay conductors heat up with current. Hot aluminum sags and loses strength; above about 80 °C clearances to the ground shrink and the conductor ages. |
| `hv-bay:control-cabinet` | bars | Switching sequence | To take the bay out for work the operator follows a fixed order: breaker, then disconnectors, then grounding switches. Interlocks block any wrong step (a disconnector cannot open under load). Motor drive times decide how |

## Grounding transformer and neutral resistor (`grounding-transformer`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `grounding-transformer/fault-current` | curve | Ground-fault current | A small resistor gives a large fault current: easy to detect, but more damage at the fault. A large resistor limits damage but must still give more current than the cable capacitance (here about 30 A) or arcing faults ca |
| `grounding-transformer/rating-time` | bars | Rating time | The resistor only has to carry the fault current until the protection clears the fault. The feeder relay should act first; the neutral relay is the backup. The rating time leaves room for both, with margin. |
| `grounding-transformer:core-windings` | bars | Zig-zag winding | The zig-zag winding has a high impedance for normal (balanced) currents, so it takes almost no current in service. For a ground fault (zero-sequence current) its impedance is low, and the fault current splits equally int |
| `grounding-transformer:hv-bushing` | bars | Creepage distance | During a ground fault the healthy phases rise to line voltage, so the bushings are stressed more than in normal service. Clean, long creepage paths keep them from flashing over. |
| `grounding-transformer:neutral-bushing` | curve | Neutral voltage during a fault | In normal service the neutral is near ground potential. During a ground fault the neutral point rises toward the phase voltage; how far depends on the fault resistance. The neutral bushing and cable are insulated for the |
| `grounding-transformer:neutral-ct` | curve | Relay sensitivity | Faults through high resistance (a tree, dry soil) give a small current. The neutral CT and relay must still see it; the setting decides the highest fault resistance that is still detected. |
| `grounding-transformer:resistor` | curve | Energy rating | All the fault energy goes into the resistor grids as heat. The longer the fault lasts, the hotter they get; stainless steel may reach 760 °C rise, after which the resistor needs time to cool before the next fault. |

## Protection and metering panels (`protection-panels`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `protection-panels/clearing-time` | curve | Fault clearing time | The faster a fault is cleared, the shorter the voltage dip that every customer and every power plant nearby sees, and the less damage at the fault. Fast clearing keeps generators in step and inverter plants connected. |
| `protection-panels/breaker-failure` | bars | Breaker failure backup | If a breaker fails to open, the breaker-failure function trips all the neighboring breakers. The delay must be long enough to be sure the breaker has failed, but short enough to clear the fault before the system loses st |
| `protection-panels:line-protection` | curve | Distance zones | The distance relay measures the impedance to the fault and so knows roughly where the fault is. Faults close to this end are cleared at once (zone 1); faults near the far end, or beyond it, wait a little so the relay at  |
| `protection-panels:transformer-protection` | curve | Differential stability | The differential relay compares the current into and out of the transformer. Inside faults give a difference and trip at once; for outside faults the two currents should match, but tap position and CT errors make a small |
| `protection-panels:busbar-protection` | bars | Breaker failure delay | The busbar protection trips every breaker on a faulty bus section at once, and backs up any breaker that fails. A good setting clears the bus fault before the voltage dip spreads. |
| `protection-panels:fault-recorder` | wave | Sampling rate | After a fault, engineers read the recorder to see what happened. A higher sampling rate shows harmonics and fast transients; a recorder that samples too slowly smooths them away and hides the cause. |
| `protection-panels:metering` | curve | Accuracy class | Revenue meters must be very accurate over the whole load range, because storage stations often run at part load. The check meter catches a faulty main meter. |
| `protection-panels:dispatch` | curve | AGC update period | Automatic generation control from the grid operator sends a new power target every few seconds. The station follows each new target at once, so the update period sets how smooth and fast the response looks to the grid. |

## Station DC power system (`dc-system`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `dc-system/capacity` | curve | Battery capacity | In a blackout the DC battery is all that keeps the protection and the breakers working. If it runs flat, the station can no longer trip a faulty circuit, and faults must be cleared by the grid upstream, switching off muc |
| `dc-system/end-voltage` | curve | End-of-discharge voltage | As the battery discharges, the DC voltage falls. Trip and close coils need a minimum voltage to operate (about 70 % and 85 % of rated); below that a breaker may fail to open or close when asked. |
| `dc-system:chargers` | bars | N+1 redundancy | The chargers feed the DC loads and recharge the battery after an outage. One spare module means a module can fail (or be replaced) without the DC system running on its battery. |
| `dc-system:battery` | curve | Battery room temperature | Lead-acid batteries age faster when warm. A battery that is older than expected may not last through a blackout, and nobody notices until the day it is needed. Battery rooms are kept cool and the battery is tested regula |
| `dc-system:dc-feeders` | curve | Selectivity | A short circuit in one DC circuit must open only that circuit's breaker, not the battery fuse, or every relay and trip coil in the station loses its supply at once. At very high currents the fuse can be faster than the b |
| `dc-system:insulation-monitor` | curve | Alarm setting | The DC system is not grounded, so a single ground fault does no harm. But a second one can connect a trip coil to the supply through ground and open a breaker by itself. The insulation monitor finds the first fault while |

## Gas-insulated switchgear (GIS) (`gis`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `gis/footprint` | bars | Space against an outdoor bay | In SF6 the insulation distances shrink from meters to centimeters, so a whole bay fits in a row of tubes a little more than one meter wide. This is why GIS is chosen in cities, on small sites, near the coast or in pollut |
| `gis/breaking-current` | curve | Breaking current | Every breaker of the GIS must interrupt the largest fault current the grid can push into this node. The fault level rises when new lines and plants are added; a GIS is hard to upgrade later, so it is bought with a margin |
| `gis/gas-density` | curve | SF6 gas density | The gas is the insulation and, in the breaker, the arc-quenching medium. If it leaks, the insulation gets weaker; the density monitors give an alarm first and then block the breaker before it could fail to break a fault. |
| `gis:busbar` | curve | Conductor temperature | Current heats the aluminum conductor and its plug-in contacts. Inside a closed tube the heat can only leave through the gas and the enclosure, so the temperature limits of the contacts (105 °C for silver-plated contacts  |
| `gis:bus-disconnector` | curve | Very fast transients (VFTO) | A disconnector moves slowly, so while it opens or closes small charges spark across the gap many times. In the short, low-loss tubes of a GIS each spark starts a voltage wave that rises in a few nanoseconds. These very f |
| `gis:breaker` | bars | Fault clearing time | A fault must be cleared before nearby generators lose step and before the arc burns through an enclosure. The time is the sum of the relay, the opening of the breaker and the arcing until the current passes zero. The SF6 |
| `gis:mechanism` | bars | Rated operating sequence | The spring mechanism stores the energy for one closing and one more opening, so after a trip the breaker can reclose and open again without waiting for the motor. Then the motor recharges the closing spring in about 15 s |
| `gis:ct` | curve | Accuracy limit | The ring cores sit around the conductor outside the gas. Protection cores must stay accurate during a fault with a DC offset, when the current is many times the rating; above the accuracy limit the core saturates and the |
| `gis:feeder-disconnector` | curve | Induced current in the grounding switch | When a line is grounded for work while its neighbor on the same towers stays in service, the live circuit induces a current in the grounded one. The grounding switch must make and break this current. The fast grounding s |
| `gis:vt` | curve | Accuracy class | The inductive voltage transformer gives the meter and the relays a copy of the busbar or line voltage (120 V, or 69.3 V line to neutral). Its error depends on the burden (the devices connected): too many meters and relay |
| `gis:arrester` | bars | Protection level | Lightning surges come in from the overhead line. An arrester at the entry of the GIS (gas-insulated or outdoor) limits them; inside the GIS the surge impedance is low and the distances short, so one arrester protects a l |
| `gis:outlet` | bars | Creepage distance | The SF6/air bushing is where the gas insulation ends and the outdoor air begins. Its silicone sheds get wet and dirty; enough creepage stops surface discharges from growing into a flashover. |
| `gis:gas-monitoring` | curve | Temperature compensation | The pressure of a closed gas volume falls in the cold and rises in the sun, even though no gas is lost. A density monitor corrects the reading to 20 °C, so it gives an alarm only when gas has really leaked. A plain press |
| `gis:lcc` | bars | Interlocking | The local control cubicle shows the bay on a mimic diagram and lets the operator switch it on site. Its interlocks allow only the safe order: a disconnector never opens under load, and a grounding switch never closes ont |

## Equipment building (see-through) (`building`)

| Name | Kind | Parameter | What it does to the grid |
|---|---|---|---|
| `building/temperature` | curve | Room temperature and current rating | The ratings of the MV switchgear assume at most 40 °C air around it. In a hotter room the same current makes the contacts and conductors hotter than allowed, so the equipment must carry less, or it ages faster. Heat from |
| `building/earthing-conductor` | curve | Grounding conductor size | The grounding ring must carry the ground-fault current until the protection clears it, without melting or loosening its joints. The heat has no time to leave, so the copper cross-section is set by the current and the tim |
| `building:structure` | curve | Pressure from an internal arc | If an arc burns inside a switchgear panel or a GIS enclosure, it heats the gas and the hot gas is let out into the room through relief flaps or discs. The pressure in the room rises with the arc energy and falls with the |
| `building:earthing` | curve | Touch voltage | During a ground fault part of the current flows into the soil and raises the whole ground grid against remote ground. The ring and the bonds keep every metal part in the room at almost the same voltage as the floor, so a |
| `building:cable-trench` | curve | Cables side by side | Cables lying next to each other on a tray or in a trench heat each other. Each one must carry less current than it could alone, or its insulation gets too hot and ages fast. |
| `building:crane` | bars | Crane capacity | The heaviest piece to lift is a breaker or a busbar module filled with gas. The crane must lift it with a margin, and the hall must be high enough for the hook to lift a module over its neighbors. |
