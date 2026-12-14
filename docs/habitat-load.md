# Habitat load checks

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
