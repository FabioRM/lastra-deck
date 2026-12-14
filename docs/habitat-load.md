# Habitat load checks

## Graphics options after 2.10.0

In Settings → Habitats → Movement and detail, **Antialiasing** enables multisampling on the scene target when both the colour and depth formats support it. High detail uses up to four samples. The other presets use the lowest supported count from two to four. It starts off. **Anisotropic filtering** starts on, respects the GPU limit and can be changed independently while images are loading. These choices apply to all six environments and stay in place when recalling saved scenery. Deck pet has its own antialiasing switch, on by default.

Power saver temporarily disables both effects, limits the main frame to 460,800 pixels (1280 × 360 on the panel), downsamples the glow buffers and caps pool reflections at 384 pixels wide with at least 180 ms between routine captures. Motion remains capped at 20 fps. Manual saving also reduces widget redraws and media polling. On Windows with foreground notifications, the backup check runs once per second while saving. The foreground event and audio controls stay live.

A local paludarium run with 68 residents at High on the XENEON EDGE and RTX 5080 held 60 fps normally and 20 fps while saving. Before these changes the saving run measured 2.91 ms GPU p95 and 228 CPU ms/s. Two subsequent saving runs measured 2.51 and 2.75 ms GPU p95, and 315 and 437 CPU ms/s. Shader tests were running during the first repeat. Simulation time was 92, 89 and 92 ms/s respectively. These short runs show fewer pixels and lower sampled GPU times. They do not establish lower CPU use versus the previous saver. This harness drives its own animation loop, so it does not measure changes to the deck's foreground checks, hidden views or widget scheduling.

A follow-up alternated the public 2.10.0 renderer and the working renderer in one Electron session with power saving enabled. The runs used the same stock, seed and camera on the physical panel. All six held 20 fps. The table shows CPU milliseconds per second and the 95th percentile of sampled GPU milliseconds per frame.

| Renderer | Total CPU | Renderer CPU | GPU process CPU | GPU p95 |
| --- | ---: | ---: | ---: | ---: |
| 2.10.0 | 268 | 185 | 80 | 3.95 |
| Working | 327 | 179 | 146 | 3.11 |
| Working | 257 | 174 | 79 | 2.59 |
| 2.10.0 | 264 | 181 | 79 | 2.90 |
| 2.10.0 | 277 | 191 | 82 | 3.02 |
| Working | 251 | 174 | 76 | 2.72 |

Median total CPU fell from 268 to 257 ms/s and the median GPU p95 from 3.02 to 2.72 ms. The GPU process used more CPU during the first working run, bringing the mean total CPU to 278 ms/s versus 270 ms/s before. Report both statistics when comparing short runs. The panel checker now includes per-process-type CPU times and discards comparisons after process replacement or counter reset.

## Earlier measurements

The measurements below describe the scenes and motion code at `d8f37c4`. Later changes to route selection, light responses and furniture can change individual trajectories.

Run the following checks from the repository root with the project's installed dependencies. They use generated scenes, leave saved settings alone and write local reports under `out/`. Each environment gets 68 residents. The generator assigns one animal per species before filling the remaining places in catalog order.

## Physical display

Use `node_modules/.bin/electron.cmd scripts/habitat-panel-check.cjs load` on Windows. The measurement window temporarily covers the XENEON EDGE. Append an environment ID such as `aquarium` to repeat just that pair. The JSON Lines file and the two screenshots per environment are in a fresh `out/panel-load-*` directory. When specifying `LASTRA_PANEL_OUTPUT`, use an empty folder for a new run. The script skips previously completed cases in the same folder.

The comparison uses seed 32356, High quality, daylight, textures, Smart behaviour, dynamic shadows and ambient occlusion. The second mode applies the same Power saver settings as the live view. It caps updates at 20 fps, limits the pixel budget to 600,000, disables ambient occlusion and keeps fixed scenery shadows. The order alternates by habitat. Each measurement follows three seconds of warm-up and lasts twelve seconds. Allow extra time for loading and shader compilation.

- `p95` measures the 95th percentile of intervals between drawn frames. Compare it with the requested interval of 16.67 ms or 50 ms. A frame a fraction over 50 ms is ordinary at 20 fps.
- `cpuMsPerSecond` measures CPU time across the test application's Electron processes between two-second polls after warm-up. It includes the CPU time of the GPU process. One fully occupied logical processor consumes 1,000 ms per second. It excludes the separate running deck, external services and other apps.
- `simulationMsPerSecond` measures elapsed time inside the simulation. It can include waits.
- `gpuP95` measures GPU time per sampled draw via WebGL timer queries every fifteenth frame. Unavailable timings remain null. Sample counts and frame rates differ between modes. The timings do not measure energy use, GPU utilization or whole-system power.

## XENEON EDGE results, 14 December 2026

One pair per scene on an NVIDIA GeForce RTX 5080 with ANGLE D3D11. Each cell gives the regular measurement followed by Power saver. The display ran at 2560 × 720, with a 1461 × 411 drawing buffer in Power saver. The regular run targeted 60 fps. Power saver targeted 20 fps.

| Habitat | Frame interval p95 (ms) | CPU (ms/s) | GPU p95 (ms/draw) |
| --- | ---: | ---: | ---: |
| Terrarium | 16.8 / 50.2 | 505 / 272 | 8.72 / 3.38 |
| Vivarium | 16.8 / 50.2 | 505 / 297 | 9.65 / 5.46 |
| Paludarium | 16.8 / 50.1 | 548 / 308 | 8.08 / 8.45 |
| Alien planet | 16.8 / 50.1 | 529 / 361 | 10.64 / 5.79 |
| Rainforest | 16.8 / 50.2 | 517 / 331 | 9.05 / 2.84 |
| Aquarium | 16.8 / 50.2 | 1,362 / 621 | 9.15 / 12.89 |

Across the five land environments the test app used 32–46% less CPU time per second at the lower rate. In the aquarium with resident turtles the decrease was 54%. The paludarium and aquarium took longer per sampled GPU draw in Power saver. Each regular run had 47 or 48 GPU samples and each Power saver run had 15. Separate headless motion checks were running during the aquarium tests. These short measurements describe this PC and these scenes. Repeat on the target hardware before estimating the benefit for a different configuration.

### Paludarium interaction check

The later shoreline check used 28 residents with Smart disabled, Balanced quality and five placed objects on the XENEON EDGE. The daylight scene with water lilies drew 899 frames in 15 seconds (59.93 fps, 16.8 ms p95). The night scene with lotus and Power saver drew 220 frames in 11 seconds (20 fps, 50.1 ms p95). These separate scenes check the selected frame rates. Their lighting and planting differ, so use the paired runs above for load comparisons.

## One minute on the XENEON EDGE

Run `node_modules/.bin/electron.cmd scripts/habitat-panel-check.cjs follow terrarium sidewinder` for one minute after warm-up. On 14 December the two sidewinders stayed in view for all 3,600 frames. The frame interval p95 was 16.8 ms. The detector flags an apparent pause when the projected centre moves less than four pixels per second. It captures motion toward the camera, deliberate gestures and rest as well as possible stalls. The state and gesture shown are those at the start of each interval. Times are seconds after warm-up.

- Sidewinder 1 (18 intervals) — 2.294–2.328 (rest), 2.844–2.861 (walk), 7.745–7.828 (walk), 7.862–8.911 (walk), 9.395–11.112 (walk), 18.762–18.995 (walk), 20.162–20.462 (walk), 24.712–26.179 (walk), 27.279–27.296 (rest), 27.596–28.913 (rest), 30.846–32.630 (walk), 43.030–43.064 (rest), 43.647–43.664 (walk, periscope), 44.280–47.314 (walk), 47.497–47.614 (walk, rattle), 53.881–54.048 (rest), 54.448–54.464 (rest, periscope), 54.581–59.315 (rest, periscope).
- Sidewinder 2 (14 intervals) — 6.111–6.728 (rest), 6.861–8.428 (rest), 15.212–15.912 (walk), 16.079–16.145 (escape), 22.012–23.062 (rest, periscope), 23.329–24.646 (rest, periscope), 30.663–30.713 (rest), 32.230–32.263 (rest), 32.663–33.796 (rest), 39.663–40.997 (walk), 46.464–48.181 (rest, periscope), 53.698–55.948 (walk), 56.865–57.765 (rest), 57.965–59.431 (rest).

## Offscreen checks

Use `node_modules/.bin/electron.cmd scripts/check-habitat-gallery.cjs` to render day and night, with textures on and off, at Eco and High quality. The 2560 × 720 output preserves the renderer's internal resolution budget. The report in `out/gallery-*` lists the actual drawing buffer sizes. A separate sheet shows each model from the side and above with a uniform material. The closest pairs have the largest intersection divided by the union of their two binary masks. The score ignores colour, world size and movement.

Run `node scripts/habitat-motion-matrix.mjs 30 > out/motion.json` with the same audit scripts on each revision. The argument sets seconds per run. Each environment uses seeds 32356, 40275 and 48194 at 30 Hz, 60 Hz and irregular intervals. The report identifies the longest undeclared stop, the longest pause at an edge, the largest position and rotation steps, and species exceeding 0.1 seconds of undeclared rest. Compare the same environment, seed and timing pattern across revisions.

## Silhouette comparison, 14 December 2026

The offscreen pass produced 48 different views at 2560 × 720, with a 1543 × 434 internal buffer for Eco and 2560 × 720 for High. Across 259 species the audit compared 5,532 pairs at each quality. No pair had identical masks. The two alien hoppers remain very similar at both resolutions.

| Environment | Closest pair | Eco overlap | High overlap |
| --- | --- | ---: | ---: |
| Terrarium | starTortoise / desertTortoise | 87.8% | 89.1% |
| Vivarium | bumblebeeDart / blueDart | 87.2% | 87.7% |
| Paludarium | leopardFrog / marshFrog | 88.1% | 88.7% |
| Alien planet | pollenHopper / pulseHopper | 97.1% | 97.3% |
| Rainforest | cotinga / eclectus | 89.7% | 89.4% |
| Aquarium | tetra / sardine | 87.3% | 87.4% |

## Motion comparison, 14 December 2026

The reference was the scene code from `2d62a71`. Both versions used the same audit scripts and 54 runs of 30 seconds. The stock included all species. The motion audit tracked 205 land species and 51 mobile aquarium species. The stationary clam, mussel and oyster are included in the visual checks. Values below are maxima across the nine runs per habitat. A case counts one species exceeding 0.1 seconds in one run, even if it paused more than once.

| Environment | Reference stop (s) | Current stop (s) | Current species | Cases before / after |
| --- | ---: | ---: | --- | ---: |
| Terrarium | 0.233 | 0.317 | desertTortoise | 12 / 15 |
| Vivarium | 0.894 | 0.350 | redFoot | 5 / 6 |
| Paludarium | 2.300 | 2.300 | fiddlerCrab | 59 / 59 |
| Alien planet | 0.783 | 0.200 | saltSpire | 10 / 10 |
| Rainforest | 1.017 | 1.017 | treeSnail | 16 / 16 |
| Aquarium | 1.400 | 1.400 | hermit | 26 / 26 |

The intermediate runs caught the sidewinder pushing against the front edge for 0.772 s and the sulphur grazer slowing through turns for 0.967 s. After correcting the direction at the boundary and the interaction between braking and foraging, the 18 affected runs were repeated. A desert iguana also paused for 0.400 s near the back of the cove at seed 48194. The nine terrarium runs were repeated after giving it a wider turn. None of these three species exceeded 0.1 s in the final runs.

The overall target remains open. The terrarium maximum is still above the reference, with a desert tortoise at seed 48194. The giant millipede in the vivarium stayed near the edge for up to 15.33 s while still moving. Inspect edge behaviour separately from full stops.

### Shared motion limits and shell transfer

A later run on 14 December used the same six populations, three seeds, 30 seconds per run
and three timing patterns. Reproduce the 54 cases with the matrix command above. Each row
reports the worst undeclared stop and the number of species/runs above 0.1 seconds.

| Environment | Longest stop (s) | Species | Cases |
| --- | ---: | --- | ---: |
| Terrarium | 0.317 | desertTortoise | 15 |
| Vivarium | 0.350 | redFoot | 6 |
| Paludarium | 0.833 | bandedSnail | 48 |
| Alien planet | 0.394 | saltSpire | 14 |
| Rainforest | 1.017 | treeSnail | 16 |
| Aquarium | 0.967 | regal | 22 |

The bank correction used to oppose a walker already turning away. At seed 48194 and 30 Hz
the fiddler crab's longest stop fell from 2.300 to 0.333 seconds. A hermit crab now steps
towards the larger shell when the path is clear. The 1.4-second exchange has its own pose
and no longer counts as running away. The shell test verifies actual displacement and the
speed of both shells. The earlier alien baseline predates later changes. Repeating all nine
alien runs with the locomotion module from `64deec3` gave the same maxima as the new code.
The 0.1-second target remains open in all environments.

### Front glass, dry bank and web approaches

A follow-up on 14 December used the same 54 runs and the same stall criteria.
The cases column counts species and run combinations above 0.1 seconds.

| Environment | Longest stop (s) | Species at the maximum | Cases |
| --- | ---: | --- | ---: |
| Terrarium | 0.239 | desertLocust | 9 |
| Vivarium | 0.133 | carpetChameleon | 3 |
| Paludarium | 0.672 | spottedSalamander | 45 |
| Alien planet | 0.394 | saltSpire | 14 |
| Rainforest | 0.100 | goldenOrb, tamarin, tokay | 0 |
| Aquarium | 0.608 | goby | 21 |

For the comparison against `318315e` at 30 Hz, seed 48194, the terrarium maximum
fell from 0.300 to 0.233 s, the paludarium from 0.833 to 0.567 s and the aquarium
from 0.967 to 0.600 s. Rainforest seed 32356 fell from 0.500 to 0.100 s.
The earlier tree snail and red-footed tortoise measurements predate changes to
habitat behaviour. These improvements cannot all be attributed to this patch.

Fish now abandon passes that point into the front glass with too little forward
progress. Keep the existing time for browsing at a reef and returning to anemones.
The banded snail continues through tight turns and terrarium walkers follow the
front boundary. The golden orb weaver brakes to the end of a spoke within its
remaining stopping distance. At 30 Hz the desert locust's pre-jump crouch still
counts towards the stall metric. Keep the overall target open.

### Short turns, landings and reef stations

On 14 December the same 30-second samples at 30 Hz, 60 Hz and irregular intervals
were repeated with seeds 32356, 40275 and 48194. Compare with the table above.
A case is a species and run pair whose longest undeclared stop exceeded 0.1 s.

| Environment | Longest undeclared stop (s) | Cases before | Cases after |
| --- | ---: | ---: | ---: |
| Terrarium | 0.083 | 9 | 0 |
| Vivarium | 0.100 | 3 | 0 |
| Paludarium | 0.100 | 45 | 0 |
| Alien planet | 0.100 | 14 | 0 |
| Rainforest | 0.100 | 0 | 0 |
| Aquarium | 0.600 | 21 | 16 |

Of the 76 fewer cases, nine are a classification change. The desert locust
crouches for a bounded leg-loading gesture before takeoff. The audit excludes
only the active loading phase and keeps the previous measurement in
`rawStall` (0.239 s in the terrarium). The movement thresholds are unchanged.

Shore walkers keep a short step around a bend without braking twice. The
paddletail still coasts between strokes. Snakes follow the boundary briefly
after a failed outward step. Aquatic residents abandon an obstructed open
station earlier, retaining the approach time inside a nest or vault. The
longest remaining stop is the regal angelfish under cover. Shortening every
approach or reversing all blocked fish disrupted the visits to the arch or
anemones. Both variants were discarded.

### Clearing the last reef stops

In the second pass on 14 December the remaining 16 aquarium cases fell to
zero. Across all six environments, no species exceeded 0.1 s in these 54
samples. The longest aquarium stop lasted 0.083 s (goby, seed 48194, 60 Hz).
The longest in each of the nine densely stocked reef samples was as follows.

| Seed | 30 Hz | 60 Hz | Irregular |
| --- | ---: | ---: | ---: |
| 32356 | 0.033 | 0.050 | 0.050 |
| 40275 | 0.033 | 0.033 | 0.050 |
| 48194 | 0.067 | 0.083 | 0.081 |

When a pivot or a low hover target stalls a swimmer, a short lateral stroke
tests the swept body against the scenery. If both sides are blocked it tries
along the body. An opposing current can still slow a jellyfish during its
pulse. Following currents are unchanged. The arch and anemone visits retain
their approach times. No extra rests were declared in this pass.

Run `npm run check:habitat-motion` locally. It reports every failing species
and exits unsuccessfully if any run exceeds the limit. To repeat only the
reef, use `npm run check:habitat-motion -- aquarium`. The unfiltered JSON
remains available from `node scripts/habitat-motion-matrix.mjs 30 --check`.

### Comparing the markings on the panel

Capture four focused frames with `scripts/capture-habitat.js` in each revision.
Keep the same seed, stock, framing, light, texture switch, camera and sample
times. For example, with folders `out/curl-pre-fixed` and `out/curl-post-fixed`,
run `npx --no-install electron scripts/review-habitat-pair.cjs -- curl-pre-fixed curl-post-fixed`.
The viewer checks the recorded settings and timing, shows both strips for five
seconds on the XENEON EDGE without taking focus and saves its own rendered
window under `out/comparison-*`. New captures include quality and a scenery
digest. For older pairs check those settings separately.

On 14 December both studies used a still camera and irregular intervals,
one animal and textures on, from 1.100 through 1.414 s. The [panther chameleon](habitat-studies/chameleon.png)
(seed 32356, balanced, 3×) has a continuous tapered coil and transverse bars.
The [red-knee tarantula](habitat-studies/red-knee.png) (seed 40275, high, 4×)
shows the bands crossing the knee. The close framing crops the nearest feet.
These studies verify markings. They do not measure foot contact or validate
the entire species catalogue.
