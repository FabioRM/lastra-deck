# Lastra changelog

Completed items from the former TODO, grouped by the section that tracked them. Each entry keeps its original wording, priority, utility rating, and catalog ID. Open work and the priority and ID scheme are described in the [roadmap](ROADMAP.md).

Entries grouped under **0.2.1** record the completed work through the first reviewed source release.

## 2.10.0

- Painted turtles bask on cypress roots and river stones. Frogs share floating leaves with beetles. Wagtails return to the bank after visiting branches, and kingfishers choose exposed perches along the root arch.
- Wildlife responds to passing lights, guards eggs, feeds on plants and shelters even with Smart behaviour off. Geckos and snails now climb stems and scenery instead of the front glass.
- Fixed dynamic shadows on animated animals. Skip unnecessary path collision checks and reduce background work when power saving is enabled. [Habitat measurements](docs/habitat-load.md)

- [x] **T27 · P3 · Utility 3/5 — Energy use and cost.** Integrate measured power into kWh per hour and per day from retained history. Label whether the figure covers the whole PC from a reporting power supply or only CPU and GPU. Apply an optional price per kWh and mark periods with missing samples. [Xenon energy history](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#sensor-history--pc-screen-time) · [Xenon energy tile](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#energy) [Energy history](docs/telemetry.md#energy-history)

- [x] **T03 · P2 · Utility 4/5 — FPS and frame time.** Identify stutter and dips in the monitored app with minimums and percentiles. [App performance](docs/telemetry.md#diagnostic-sessions)
- [x] **T08 · P3 · Utility 3/5 — Diagnostic session recording.** Collect minimums, maximums, and CSV-exportable data to compare tests. [Diagnostic sessions](docs/telemetry.md#diagnostic-sessions)

- [x] **S14 · P2 · Utility 4/5 — Reduce Lastra's activity while a game runs.** When a fullscreen or listed game is in the foreground, lower widget refresh rates and pause hidden providers, web embeds, and animations. Keep audio, push-to-talk, and the keys in use responsive. Show that the mode is active, offer a per-game exception, and restore normal rates when the game closes. Use the budget in **T18** and the measurements in **R10**. [Xenon Performance Mode](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#performance-mode) [Automatic game saver](docs/idle-screen.md#automatic-game-saver)

- [x] **T21 · P2 · Utility 4/5 — Derived metrics and comparisons.** Compare matching time windows and show summaries such as peak temperature, memory headroom, or rolling averages. Let selected widgets bind to reusable calculations. Preserve units and mark results unavailable when an input is missing or stale. Measure sampling and redraw rates separately under **R10**. [Grafana transformations](https://grafana.com/docs/grafana/latest/panels-visualizations/query-transform-data/transform-data/) · [SimHub formula engines](https://github.com/SHWotever/SimHub/wiki) [Widget calculations](docs/telemetry.md#widget-calculations)
- [x] **T32 · P3 · Utility 3/5 — Sustained and baseline-relative alerts.** Extend the thresholds in **T06** with a condition that holds for a set time, such as a GPU above its limit for 15 minutes, and with a drift from the sensor's own recent baseline. Limit each sensor to one alert per interval and base alerts only on observed samples. [Xenon proactive moments](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#proactive-moments) [Hardware thresholds](docs/telemetry.md#hardware-thresholds)

- Add a climb from cork to a lateral branch, slow walks along pothos leaves, a jump to a banana blade and visits to kapok roots. Animate marmoset grips, stagger tamarin hand and foot placement and let orb weavers step through turns. Check all 54 aquarium models for duplicate geometry at each quality.

- Connect the remaining 40 Terrarium species to named plants, desert shelters, flights and feeding routes. Add grama and seed loads, hinged tongues and wings, burrow silk and sampled climbing surfaces.

- Connect all 40 Alien Planet residents to their surroundings, with responsive crests, twilight lighting, plant and relic perches, crystal orbits and a bounded shared batch of fading tracks.

- Completed the vivarium amphibian and reptile interactions. Dart frogs guard bromeliads or ferry a tadpole, tree frogs tuck under leaves, geckos descend bamboo and cork, and predators track nearby prey. Added mist and daylight responses, flower and fruit visits, shelter exits and checks for inverted foot contact.

- Vivarium invertebrates use sampled leaves, flower heads, fallen fruit and bark. Added weaver ant columns, katydid jumps, synchronized fireflies, silk shelters, stag beetle contests, spider tracking and responses to mist.

- Added vertical grips, inverted calls, troop jumps and host plant visits in the rainforest. Tapirs, iguanas, basilisks and harlequin frogs now use the actual pool rim and water surface. Milk frogs call from moss logs and cork towers in the vivarium.

- Rainforest invertebrates now use real flowers, fallen fruit, communal roosts and leaf trails. Beetles push on a log, nocturnal fliers seek synchronized fireflies, and the golden orb-weaver follows the rendered spokes of its web.

- Rainforest birds use exposed branches and feeding sites. Conures bank onto neighbouring perches, macaws fly in pairs and visit mineral deposits, toucans toss a berry or hop, and hummingbirds follow flower routes or defend their territory. Added leaf-bed foraging for the pitta.

- Paludarium amphibians and reptiles now use emergent leaves, basking ledges, shallow hunting grounds, shelters and spring currents. Added distinct calls, warning displays, diving and swimming silhouettes, and a recovery path for waders caught at the bank.

- Paludarium turtles share exposed logs and dive when touched, seek reed margins or walk up submerged trunks. Amano shrimp pick directly on the sampled surfaces of submerged logs and river stones and kick back into the water when startled.

- Paludarium birds hunt from their own vantage points. Kingfishers dive and bring a silver minnow back to the same perch without changing the saved stock. Green herons strike from logs, egrets stir the shallows before striking and wagtails chase low insects.

- Reed beetles and amber snails follow sloping canes on the Paludarium bank. Beetles visit lily pads and fly back to shore. White-lipped snails emerge after showers and creep over exposed stones.

- Bank crabs have flatter shells and a single pair of stalked eyes. Vampire crabs retreat into the shallows, red-clawed crabs walk on mangrove roots and fiddlers carry their large claw above the mud.

- Celestial pearl danios circle in pairs, forktail rainbowfish raise their dorsal fans in a face-off and chili rasboras lead the school through submerged water horsetail.

- In the Paludarium, flakes float before sinking and medaka feed at the waterline. Lyretails occasionally jump, loaches rest against placed river stones and panda corys surface for air between feeding bouts.

- Paludarium dragonflies perch on individual reed tips and hunt in flight. Peacock butterflies bask and flash their eyespots on touch. Wetland fireflies light up as they climb above the channel and rest on the bank.

- **Reduce CPU and GPU usage** in Display settings limits habitats and the Deck pet to 20 fps, simplifies lighting and pauses background updates in covered views. Panel measurements now report the frame target, late frames, render pixel count and draw time separately for power saver.
- Amano and red crystal shrimp hold their position on the paludarium bed and alternate their front legs when feeding. Red crystals face the shell bank and Amanos seek the edge of river stones and flooded logs. An Amano can flip backwards from a touch in front of it when the path is clear.

## 2.9.0

- Forty land species have gestures of their own: the bearded dragon's beard and wave, the anole's dewlap, the sidewinder's rattle, the chuckwalla and tomato frog puffing up, millipedes rolling into a ring, the rosy boa curling into a ball, the red-eyed frog's startle display, the kangaroo rat's sand bath and more. A touch beside an animal plays its answer through: a tortoise draws its head in, a snake raises its head, the grass snake plays dead.
- Animals act on needs that build up over time. Thirst, tiredness and, for reptiles, the need for warmth send them to drink, to rest in a den or to bask. Fear sends them to cover, curiosity draws them to a spot you touched or to furniture you just moved, and social species go to join their own kind. Dawn and dusk wake the animals of the coming hours and send the others to cover. Each species has its own cover, food and favourite haunts in every habitat.
- New ways to move: geckos and snails climb the front glass, tree frogs climb tall stems, beetles take short flights, the tomato frog digs, the horned frog lunges from ambush, the jumping spider leaps, alien stalkers pounce and the violet kite stoops. Nothing is ever caught. In the rainforest the golden silk spider hangs its web between tall plants or furniture.
- The paludarium's water lives. Frogs dive in from the stones and water snakes and lizards swim at the surface. The current runs along the channel, round stones, roots and the gaps in a branch dam: you can see it in faint streaks on the surface and fine motes drifting through the water, and it carries the swimmers with it. Turtles slip into the water at a touch, fish dart to cover and dragonflies dip to lay their eggs. Clumps of reeds fringe the bank.
- In the aquarium the current carries fish, turtles and resting shrimps, urchins, snails and the emerald crab graze by the rocks, glowing fish light the sand and coral they swim over, and groups of the preset's algae stand among the far rocks.
- Fireflies fly low among the leaves, so each flash lights the plants, the ground and the water around them. On the alien planet an impact crater rises behind the plain, basalt has a broad, soft sheen and obsidian a narrow, bright one, and the flora is alive: signals of light climb its stems, pod rims breathe with a slow glow and blades open and close.
- Every plant and piece of furniture stands on the ground. Rosettes no longer hover above the soil, and rib bones, nests and the branch dam rest on it, checked by a new test. Each part of a plant has its own stiffness, so a yucca's trunk stays still while its flower stalk sways. Plants in the lee of rocks and trunks bend less in a gust, ferns on rocks and stumps and the water in bowls move on their own, and a leaf's sheen follows it as it bends. With textures off, soil, rock, bark, moss and cactus keep their own grain and relief.
- The Deck pet and its scenery move the same at 30 and at 60 frames a second, and a climber is no longer set onto a branch from two metres away.

## 2.8.1

- **Settings → Habitats → Saved habitats** keeps a habitat under a name, with its environment, scenery, decorations, animals, light colour, brightness and rain. Load one to edit it, replace it with the habitat on screen, rename it or delete it. On the deck, **Tools → Habitats → Saved habitat** recalls one at once, and the menu of the Lastra icon in the taskbar has a **Habitats** submenu that recalls one and shows it on the deck. Graphics, schedule and behaviour stay as they are, and configurations saved before 2.5.0 are back in the list.
- At night the land habitats glow like the aquarium: neon veins and rims on the leaves, crusts along the seams of the rock, fungal strands on wood, mycelium in the soil and spores in the moss light up in each world's colours. Animals take on a neon outline and glowing markings, fireflies shine brighter, and the night darkens and takes on the colour of the glow so that it stands out.
- **Settings → Habitats → Light and detail → Light style** chooses between **Vivid glow**, the default, and **Realistic light**, in every environment. With realistic light only living lights glow: fireflies, lantern plants, crystals, the alien photophores and the reef's luminous colonies. Each lights more of what is around it, the glare stays tight around the sources, and away from them the night turns to darker, blue and colourless moonlight, as the eye sees it.
- Terrarium animals no longer walk through rocks or through one another. Every rock is solid, chips and low stones included; an animal cornered by rock looks for a way out or slides along the rock face, and residents give way early, a smaller animal stepping aside from a larger one that keeps its course.
- The terrarium and the alien planet have a deeper floor: their animals now roam back to where the garden, the rocks and the alien plain run on, about half as much ground again, so they spread out and meet less often. A climber at the end of its rock or branch no longer turns back and forth when a larger animal sits nearby.
- Snakes bend along the curve they travel, in every habitat, with head and tail both towards the inside of a turn instead of swinging round their middle like a stick, and they turn along a wide arc at their own pace instead of pivoting on the spot. Snakes and long-tailed lizards find their way by their real outline, so they no longer stop and turn before gaps they fit through.
- Land animals keep out of the water in every habitat. Crabs stay on the wet margin of the paludarium, herons wade no deeper than their knees, and every animal but the tapir drinks at the rim of a water dish, spring or wallow. The paludarium's land animals climb the stones along the bank and cross between stones and branches instead of walking through them.
- Animals no longer jump, freeze or vanish. Furniture set down on an animal or a fish in the editor lets it walk or swim out, an animal pushed off its perch steps down, and one that appears grows into view. Climbers come down from their rock or branch after a while and later climb another, the rock and wood of the furniture you add become perches and branches too, birds glide onto a perch and push off forwards, and every animal keeps a steadier pace with shorter pauses.
- New habits: the zebra finch, wheatear, wagtail and pitta hop about the ground with short, low flights; tarantulas walk slowly and wait at the mouth of their burrow; the basilisk and the zebra-tailed and collared lizards sprint on their hind legs; parrots flap all the way; the atlas moth settles on a plant; the sand skink, sand boa and desert vipers lie half buried in ambush; the blue death-feigning beetle drops onto its back at a touch; and the alien sails, orbs and petals settle on spires, rings and trees.
- The plumed basilisk has sails of skin over spines on its back and tail and a lobed crest on its head, instead of two flat panels that lit up at night.
- The Deck pet reaches the whole island, behind the middle and under arches and bridges, without walking through the scenery.

## 2.7.1

- The alien planet's animals are drawn again: in 2.7.0 their surface failed to compile and they were invisible. The Deck pet's Moon Garden opens again instead of leaving the scene empty.
- Sea turtles come up every minute or so to breathe, rippling the surface, and raise their head when you tap nearby. Now and then the cuttlefish or the octopus closes on a small fish and lunges; the fish darts off and is never caught. The ray settles on the sand and half buries itself. Crabs, shrimps and lobsters leave paired prints on the sand and snails, cowries, nudibranchs and sea cucumbers a soft furrow, which fade after a few seconds.
- Plants in every land habitat bend where an animal really brushes them, up to twelve at once, and butterflies, moths and hummingbirds visit the plants of the vivarium, terrarium, alien planet and rainforest as they did in the paludarium. Two of a kind close together greet or court each other with their display, ants run to and fro between their nest and the field along one trail, the kingfisher dives for the fish it was watching and flies back to its perch, and at night the alien fliers are drawn to lantern pods, starlight bulbs, geodes and crystals. Swimmers and waders ripple the paludarium water where they break the surface.
- A kingfisher and a frog sharing a paludarium rock no longer hold each other there for good: the bird lifts off through whoever sits beside it and the frog jumps on after a couple of blocked tries.

## 2.7.0

- Every resident of the five land habitats has its own livery and shape: 205 species, each with its colours, markings, eyes, beak and legs, its own finish (glossy, waxy, velvety, metallic, glassy or pearly) and small changes of build, from the leopard gecko's carrot tail to the helmet gecko's plates, so look-alikes are told apart at a glance. Individuals of a species differ a little in tint and in where their markings fall.
- Look-alike aquarium species are set apart by shape and markings: the anthias's lyretail, the cardinal's and mandarin's tall first dorsal, the tangs' scalpel spines, the moorish idol's tube snout, the corydoras's barbels and plates, the fantail goldfish's double tail, the black ocellaris's taller dorsal, the cherry and blue shrimps, the lobster and the crayfish, the clam and the scallop, the green and hawksbill turtles.
- Every Deck pet has its own markings and features: the cat is tabby with ear tufts, the axolotl has gold speckles and a crest, the robots panel seams and rivets, the fox a longer muzzle, dark-backed ears and a fuller brush, the red panda tear marks and a dark front, the rabbit long hind feet and the penguin a real beak. Each habitat has its own wildlife, 34 species from robins and ghost crabs to delivery robots and brass dragonflies, which steer smoothly, shelter from the weather, sleep at night and meet each other.
- The Deck pet uses its world: it sniffs or scans the trees, posts and furniture beside it, the cat sharpens its claws on wood, the red panda climbs a trunk, the penguin slides on its belly across the snow of Aurora Peak, the axolotl swims in the pool or spring, furry pets shake themselves dry after a dip, the rabbit drums its feet when startled, and the red panda, fox and cat sleep with their tail wrapped round them. Robots charge on a lit pad and take energy cells in the natural habitats, and the drone flies over low scenery. The pet dashes after a butterfly or a bird, which always rises out of reach; a howl clears the ground from further away, crumbs from the bowl draw a bird or a mouse, small animals leave prints in sand and snow, and the rain, snow and sand of Neon Alley, Aurora Peak and the oasis count lightly as weather.
- The Deck pet moves and poses continuously: walks set off, slow down and stop gradually, gestures blend into one another, tail, breathing and drone hover never jump, and changing size, species or habitat keeps the pet where it was.
- Aquarium animals use the tank. The clownfish lives in its anemone and sleeps there at night; tangs, angelfish, butterflyfish, goldfish and koi graze on the rocks; fish stop in front of the cleaner shrimp; koi, betta, corydoras, goldfish and guppies rise to ripple the surface. By night shy fish shelter by the amphora, wreck, arch or ruins and the others settle low near home, and territorial fish may take a decoration as their home. The octopus goes to ground in an amphora or the ruins and the lobster under the wreck. The scorpionfish darts at small fish, which scatter and are never caught; the lights going out make the fish dart and the morning light lifts them; bottom dwellers stir up the sand.
- Tapping near the bed of the aquarium closes the shells, sends crabs, shrimps and the cephalopods back, makes the octopus squirt ink and the cuttlefish blanch. A fish that had nowhere to go swims in from a side instead of popping up in sight, and turns and wraps out of view never happen in sight near the top or bottom corners. Invertebrate and turtle poses blend instead of snapping, and the grain on shells and turtles no longer slides as they move.
- Land animals use their surroundings and move the way their species does: they drink at water dishes and pools, slip into burrows, cork tubes, grottoes and hides, bask by the basking slab, the butte and the cairn, and tortoises crop the plants. Frogs, chameleons, mantises, geckos and salamanders sitting still shoot out a tongue or raptorial legs at a passing insect, which always gets away. Butterflies and moths settle on plants and fan their wings, hummingbirds hover at the flowers, day birds sleep on their perch at night, snails leave a trail of slime, and in the paludarium prints appear only on the emerged bank. Land animals no longer freeze in pairs, slide backwards or stop at the edges.
- On Intel PCs with Intel Dynamic Tuning, Stats reads the CPU temperature from the Intel Innovation Platform Framework when LibreHardwareMonitor has none, without asking for administrator rights. The side panel shows an icon with each reading, colours gauges green, amber or red with their level, greys out stale readings, and **Settings → Display → Telemetry** adds a **Main reading** for CPU and GPU so the gauge can show the temperature.

## 2.6.0

- **Settings → Deck pet** adds **Ambient occlusion**, **Cast shadows** and **Environment reflections**, on by default. The ground darkens beside trunks, rocks, shelves and stations, the pet's chin shades its chest and its paws stand in a soft contact shadow. The sun and the moon cast soft shadows of the pet, trees, buildings, stations, the ball and the critters, and eyes, glossy skin, metal, crystals and wet ground reflect a sky in the habitat's colours. Profiles saved earlier open with all three on.
- The deck pet's light follows the day: the sun stands high to the side by day, low and warm with long shadows at dawn and dusk, and a cool moon lights the night. Rain darkens the ground and leaves level surfaces glossy until they dry. Leaves, shrubs, reeds and palm fronds sway with the real wind and part as the pet brushes past. The robots' metal lost its repeating bands.
- Ten new pet gestures: scratching, rolling over, chasing its tail, sneezing, keeping a lookout, sunbathing, shivering, catching a falling petal, snowflake, bubble or firefly, howling and panting. The pet runs laps of the island, stalks and pounces on little animals, shelters from the rain, jumps at thunder, shivers in the cold, sunbathes on clear days and howls or stargazes at night. Butterflies, moths, birds and drones settle on its head while it keeps still.
- The robot dog steps instead of gliding, the rover's treads run, the penguin waddles, the axolotl swings its body and tail and the drone leans into its flight. Paws leave prints in sand and snow and flatten grass and moss for a moment, and running and landing kick up sand, snow, dust or sawdust.
- **Settings → Habitats** adds **Rain and misting** for the vivarium, paludarium and rainforest, with occasional showers by default. The vivarium is misted and the other two get rain; leaves, wood, stone and soil turn darker and glossy, drops ripple the paludarium water, the light dims and the plants sway harder. Most animals head for cover while amphibians come out and frogs call more often.
- Resting land animals gesture without ever holding up their movement: head-bobbing agamas and lizards, calling frogs, rodents and hares sitting up, snakes raising their heads, swaying mantises and chameleons, birds turning their heads, butterflies fanning their wings, tortoises drawing their heads in, chirping crickets, scorpions raising their tails, quivering beetles and spiders and alien walkers flaring their crests.
- Land animals leave tracks: prints in sand, alien soil, mud and leaf litter, grooves behind snakes, diagonal marks behind sidewinders, paired prints and a puff of dust where hoppers land.
- Aquarium fish no longer get stuck at the sides of the view. A fish that has swum into the scenery makes for open water instead of carrying on into the glass, and fish measure the sides from the middle of the real view: none is cut in half at the left edge or stops short of the right one, and none comes back in from the other side while still in sight. Going round the scenery, fish keep off the sides of the view instead of following them into a far corner, and territorial fish whose home lies by a side patrol its inner side, in full sight.

## 2.5.1

- Every habitat now follows the aquarium's rules, for animals that walk, crawl, slither, hop, swim, wade or fly. Larger animals take precedence: an animal steers round residents of its own size or larger and never makes a larger one change course. Animals brush past each other instead of holding each other up, and one that has bumped into another moves off it, getting up from a rest if it must.
- An animal held up by the scenery heads straight for where it was going and passes on through for a moment instead of freezing or backing off, and braking for what lies ahead never brings it to a standstill. Water and the habitat's edges still hold: a frog never walks into the water. Branch climbers pass each other on the branch and turn back at once at furniture.

## 2.5.0

- Nothing in the aquarium stops or hesitates any more. Larger animals take precedence: when two meet, the smaller one gives way while the larger holds its course, and animals of a size share the dodge. When two still meet they brush past each other instead of holding each other up, and an animal that cannot find a clean way past the scenery swims on through rather than stand still.
- Aquarium fish swim like a boids school, after vibe-aquarium-sim. Each fish predicts where its neighbours are heading and takes a clear course to one side, above or below, turning at a natural rate; it keeps personal space, meanders on a slowly drifting heading between waypoints, and slides past what is in its way. A school's followers match their leader's speed and line up with their mates. Thin fish passing one in front of the other need only their own thickness apart.
- Fish bodies move like real ones: the head swings into a turn before the body follows, the body banks and flexes, and the tail beats faster the faster the fish swims. The pectoral fins row with the stroke and fan to hover, the fin on the inside of a turn flares to brake, and the dorsal, anal and tail fins ripple.
- Clownfish, blue and yellow tangs and angelfish were reshaped after reference models: blunt rounded heads, deeper bodies, rounded or crescent tails, the clownfish's two-lobed dorsal fin and black-edged fins, the tangs' long low dorsal and anal fins, and the angelfish's tall swept sails with bold black bars.
- Aquarium fish turn back towards the middle more often the nearer they swim to a side, so they no longer collect along the edges. Some carry on out of view and come back, turning round out of sight or entering from the opposite side with the same heading; clownfish stay with their anemone.
- Sea turtles give way to nothing: a turtle follows its tour at an even pace, turning, climbing and diving smoothly, rises over a rock it sees ahead and swims straight through anything else, while fish in its way dart aside. It never pauses, turns back or jumps. Fish, birds, paludarium swimmers and sea turtles climb and dive on an incline with the body pitched along the path; birds veer around one another and bank through turns.
- Every habitat animal casts a soft contact shadow on the ground beneath it, sized to its body and fading as it climbs, flies or swims away. It follows the daylight and the **Cast shadows** setting.
- **Settings → Habitats → Generate new scenery** draws the layout, plants, rocks, decorations and animals at random while keeping the environment, lighting and graphics; aquariums start from one of seven biotopes and never mix freshwater with marine species. Every species, plant and decoration can still be changed by hand afterwards. Saved configurations were removed, and existing ones are kept in `aquarium-configurations-backup.json` next to the settings.
- The deck pet's surface textures were redesigned: plush fur and plumage with a velvet sheen, glossy skin and eyes, and a texture for each surface of the habitat, from grass, snow and sand to bark, rock, crystal, metal plates and planks. **Glow at night** now darkens the scene and lights cheeks, inner ears, crystals, mushrooms, blossoms, corals, lanterns and lamps in their own colours.
- The deck pet walks around trees, lanterns, crystals, furniture and its care stations instead of through them, and touching the pet or a habitat no longer darkens the whole scene with the browser's tap highlight.

## 2.4.0

- The desktop window opens on a new **Control center**. It shows whether the XENEON EDGE is connected, switches the deck to Deck Keys, Dashboard, Stats, Feeds, a habitat or the pet without touching the panel, changes the activity profile and links to the most used settings. The header shows the panel state next to a compact reload button, and the sidebar groups its pages under Deck, Views, Data and integrations, and Lastra.
- **Settings → Deck pet** picks animals and habitats from thumbnails and can show the pet on the deck. **Settings → Habitats** keeps behaviour and touch under Inhabitants, rendering under Light and detail, and bubbles under Water effects. Save buttons stay in view on long pages.
- Aquarium fish dart away from a splash before returning to the food, curve their bodies into turns, settle into a slower hover at night with Smart animal behaviour, and catch dappled sunlight. Plants part around passing fish and food landing on the water spreads rings across the surface.
- In the land habitats, a surprise touch next to a small, nervous animal sends it running while curious animals come to look and ambush hunters stay still. Resting animals breathe visibly and every animal takes on a faint glow at night when Night bioluminescence is on.
- The deck pet turns before it sets off, walks around stations on a curved path, steps with articulated paws and settles back without snapping. It blinks at irregular intervals, glances around and at passing critters, and its ears and tail follow its movements. Touch its head for a nuzzle or its tail to make it spin round.
- Surface textures now cover the pet as well as its habitat, with fur, plumage, skin and brushed metal on the companions and bark, foliage, crystal and stone in the scenery. The new **Glow at night** option, on by default, darkens the scene after dusk and gives the pet, crystals and leaves a soft glow.

## 2.3.0

- The paludarium waterfall splits over two ledges. Droplets and spreading ripples break up reflections of the actual bank, while clear water keeps fish, shrimp and submerged roots visible.
- Tap the paludarium to feed its residents. Frogs move between rocks, shrimp forage near cover and fish steer through the planted channel.
- All six habitats support a plants-only layout with separate plant, rock and decoration densities. The terrarium is a moss and plant tank.
- Settings → Deck pet now offers optional surface textures for all nine companions and their eleven environments. Switch them on or off while the pet stays in place.

## 2.2.0

- Jellyfish bells contract and relax smoothly as the animals change speed, even after the aquarium has been running for hours. The bell, rim and glow share the same pulse.
- Aquarium fish swim at different depths and check the path of a turn before passing a reef or another fish.
- In Settings → Habitats → Saved configurations, select a setup and choose Delete selected configuration. The current habitat and preview stay in place when you delete a saved copy.

## 2.1.0

- Animals cast shadows that follow their pose and the light source. Scenery can shade passing animals, and nearby glowing animals and plants can cast coloured light and shadows.
- Changes in Settings → Habitats appear live on the XENEON EDGE. Open Saved configurations to name and save a setup or load it again. Discard changes restores the saved setup.
- Regenerate all six environments together while keeping their animal populations, placed decorations and texture choices.

## 2.0.0

- Animals that keep turning or taking small steps in the same spot now look for a clear way out. They check the terrain along each route and can back away from a rock before turning. This works with Smart animal behaviour on or off.
- Birds can abandon an obstructed approach to a perch. Hopping animals keep their direction through a jump, including when they are making room for another animal.
- Resident and visiting sea turtles can swim around the side of a tall obstacle when there is no room above it, then gradually rejoin their route.

## 1.9.0

- Animals in the five land habitats now move around branches and rocks and use perches. Enable Smart animal behaviour to let smaller animals retreat from a visible predator and social species follow a neighbour. Solid scenery can break their line of sight.
- Moving or rotating a decoration updates its collision shape immediately. The placement editor checks solid objects for overlap. In the aquarium, food settles on rocks and falls again when its support moves.
- Switch textures independently in all six environments, including the aquarium. The land habitats retain their 3D terrain with textures off. At night, luminous animals on the alien planet cast coloured light onto nearby surfaces.
- Choose static or moving shadows, switch ambient occlusion on or off, and adjust gamma to make shadow detail easier to see on your display.
- Follow the sun uses your configured weather location and the date to follow seasonal daylight. A local sunrise and sunset schedule is also available.

## 1.8.0

- Tools has four touch sections with icons. Timer, sound and running macro lists use page buttons in landscape and portrait.
- Start focus from Tools or Dashboard for an exclusive full-screen Pomodoro with pause, resume, stop, speaker and microphone mute, and exit.
- Choose among six 3D environments in Tools, including the new paludarium, terrarium, vivarium, alien planet and rainforest. Pick the deck pet’s character and habitat and open it in either display mode.

## 1.7.0

- All 53 aquarium species now have their own luminous markings across the seven habitats. At night, fin rays, jellyfish canals, shells and turtle scutes glow as the animals move.
- Kelp veins, coral rims, sponges and decorations light up. Living colonies cast coloured light onto nearby sand and rock. Water catches the glow, and tapping to feed sends a wave through the plankton.
- Switch **Night bioluminescence** on or off under **Settings → Aquarium → Circadian lighting**. It starts enabled, previews live and remembers the glow intensity when switched off. Night brightness stays independently adjustable. Save to keep the setting across restarts and habitat changes.
- Rebuilding the aquarium preview after a layout change now restores the graphics state correctly.

## 1.6.0

- Search the active app’s shortcuts from the deck and pin a command to its first page. On Windows, the deck follows foreground window changes immediately and cancels touches started on the previous window.
- Capture a window layout under **App → Workspaces** and assign a restore key to the current activity. Optionally switch to Streaming when OBS goes live.
- Keep the deck responsive while saving profiles. Export and restore portable settings, workspaces, watchlists, snippets and audio presets while preserving local Feeds credentials.
- Pause background market and exchange-rate requests in Gaming while Feeds is hidden. Weather continues to update.
- Smooth aquarium turns and recovery after pauses, and reduce redraw callbacks in Eco mode. The Deck pet settings now include illustrated animals and habitats.

## 1.5.1

- Improve fish steering, give passing fish room at nearby depths, and make turns less abrupt near schools and decorations.
- Make nighttime scenes easier to see. Adjust night brightness and animal glow independently, and preview Day or Night on the desktop and XENEON EDGE. Leaving Settings restores the saved light cycle.
- Keep the 3D preview visible while changing settings. Place decorations in the scene or on the synchronized map, with camera rotation and zoom.
- Improve desktop settings navigation and add an Information section with project resources, diagnostics, backups, and usage and warranty notices.
- Refresh the website with the new Aquarium images and publish Windows x64 and Linux x86-64 packages.

## 1.5.0

- Add a full-screen 3D Aquarium to the deck view switcher, with a clock, date, and the four corner controls. The scene follows local daylight or a custom dawn and dusk schedule.
- Add seven habitats and 53 animal species, including green and hawksbill sea turtles, mussels, oysters, fish, crustaceans, and other invertebrates. Tap the water to feed the inhabitants and see how they respond.
- Add a tank layout map and settings for depth, water, lighting, current, plants, and stocking. Choose rock formations, set algae, coral, and sponge density independently, and adjust bubble patterns and turtle visits.
- Use perspective, foreground and background scenery, animated caustics, and swaying vegetation across the full panel. Pause aquarium rendering while another view or the idle cover is visible.
- Publish new XENEON EDGE screenshots and aquarium videos, plus Windows x64 and Linux x86-64 installers.

## 1.4.0

- Give Deck pet a full-screen view with a red exit button, a larger clock, the date, and a shaded weather panel. Keep the active app’s name and icon visible in the compact view.
- Follow the configured Weather location in both habitat views, with effects for clear skies, clouds, fog, rain, thunderstorms, snow, hail, squalls, and tornadoes.
- Add Health and Medicine. All six care indicators are at their best at 100%, activities affect the related needs, and naps end once energy is full.
- Add more facial expressions, wildlife, and reactions to the habitat. Play alternates eight animations, including different ball games and a song with animated notes.
- Stop Deck pet’s rendering and care timers when the habitat is hidden, update the idle scene at a lower frame rate, and keep care labels on one line in English and Italian.
- Update the project website with new screenshots and video from the XENEON EDGE, and publish Windows x64 and Linux x86-64 packages.

## 1.3.0

- Add an interactive 3D Deck pet with eight animals and eight habitats, including two robots and two cyberpunk environments. The paw button opens it in the Deck Keys area.
- Add five pet needs, care actions, touch interactions, and local progress. Choose the animal, habitat, name, and motion preference in **Settings → Deck pet**.
- Widen the habitats in landscape. Pets roam and choose activities based on their needs. Direct touches and care actions alternate animations. Each habitat has three interactive objects and a sun, moon, or planet the pet can look at.
- Add **Settings → About Lastra** with the creator, version, MIT license, and project links.
- Update the project website with the new Deck pet demo and direct downloads for Windows and Linux.

## 1.2.0

- Add a deck look under **Settings → Display** with four key styles, four backdrops, three key shapes, three icon weights, and an icons-only option. Five quick looks set them together, and a new installation starts with **Soft glow**. [Deck look](docs/deck-look.md)
- Add accent presets beside the accent color.
- Add a color for each key. The editor's **Style** tab shows the key as the deck draws it, offers color swatches, and keeps the icon name and image path in a collapsed group. A color can be applied to several selected keys.
- Draw the editor's key grid with the deck look and larger icons.
- Add `--preview-look` to render a preview with chosen appearance settings.
- Add **Minimal dark**, **Minimal light**, **Contrast dark**, and **Contrast light** themes. They keep outline keys on a plain background whatever the deck look says.
- Rework the editor's page area into a deck stage: the grid sits on the deck's backdrop with square keys, the XENEON actions share one bar above it, and wide windows show an outline of the side panel. Page settings, profile settings, and the live preview open one at a time.
- Keep the key name and the Actions, Style, and Placement tabs in view while the key settings scroll.
- Keep the Deck Keys navigation buttons in place when Emoji, OBS, or Apps opens. The button of the open view shows as selected and closes it: Emoji and OBS use their own button, and Apps uses the Tools button it opens from. The views no longer have a **Deck keys** button. Escape also closes Emoji.
- Remove the previous and next page arrows from Deck Keys. Pages change by swipe, trackpad scroll, mouse wheel, or a global shortcut.
- Show the screen count beside the page name as **1 / 2**, on the same baseline as the name and without the word Keys.
- Enlarge the page name in Deck Keys, with its app icon and screen count in proportion.
- Refresh the preview images and animations for the new look. `scripts/refresh-previews.js` also renders Home, Dashboard, a gallery of every quick look and theme, and a themes animation.
- Add a **Themes and looks** section and a picture of the editor to the website.

## 1.1.3

- Keep weather effects running while Feeds is visible. Stop animations for hidden weather layers and when another view covers Feeds.
- Keep audio meters animated while visible and stop polling when they are hidden.

## 1.1.2

- Shorten Feeds labels and align headings, figures and totals in the same columns. Keep row labels visible while scrolling in portrait view.
- Remove the cash-in-circulation row and its data requests.

## 1.1.1

- Show reported market capitalisation per ticker and totals by currency. Show annual cash in circulation for both sides of a currency pair when BIS publishes the data.
- Hide ticker and currency rows when their group is empty.

## 1.1.0

- Open the current Deck Keys layout in the editor as a draft. Copy the visible screen of an automatic shortcut page into an editable page.
- Preview the draft directly on the XENEON EDGE while editing. Close the preview on the panel or from the editor. Saving applies the draft normally.
- Add Graphite, Ocean, Plum, and Sand themes. Search Settings in English or Italian, set Windows startup from General, remember the deck monitor, and record global shortcuts from the keyboard.

## 1.0.2

- Let Windows users download or defer an available update from the deck and from Settings. The Updates page shows download progress and offers a retry after a failed download.
- Add a page filter and save status to the profile editor. Press F2 to open the selected slot’s settings.
- Expand Windows Terminal shortcuts with vertical pane resizing, page scrolling, mark mode, and buffer selection.

## 1.0.1

- Keep the market grid to eight columns. Currency pairs include the day's high, low, and previous close when Yahoo reports them.
- Let the Dashboard media title wrap instead of clipping the last letters.
- Fill the Cursor Agents page with the published chat shortcuts.

## 1.0.0

- Arrange Settings in the same order as the deck views: Deck keys, Dashboard, Stats, Feeds, Tools, then OBS. Display and System sit under Setup.
- Keep history, watchlist, agent access, diagnostics, updates and profile files on the page. Settings no longer opens a system menu.

## 0.2.10

- Run a key's release action when a press ends or is cancelled, including after the finger leaves the key.
- Add a Feeds view for weather, stock quotes and currency rates. The sky follows the location's sunrise and sunset, and the moon shows the current phase. Today's low and high appear with the place.
- Choose the activity profile, navigation, and deck organization in Display settings instead of a system menu.
- Keep one clock in the top-left corner while switching among Dashboard, Stats, and Feeds.
- Export the saved deck settings and activity profiles as one configuration file. Tokens and service accounts stay on this PC.
- Deepen the daily Windows packs for Chrome, Edge, Firefox, Brave, Visual Studio Code, Windows Terminal, Spotify, GIMP, VLC, Visual Studio and Paint.NET with documented shortcuts.
- Add MusicBee, using the default hotkeys recorded from a clean install on the MusicBee forum. [Shortcut packs](docs/shortcut-packs.md)
- Put Cursor's published Agent, chat, and Tab shortcuts on the deck, with the inherited editor chords and Design Mode in the Agents Window. [Cursor shortcuts](docs/cursor-shortcuts.md)

## 0.2.9

- Ship 70 Linux profiles with 985 shortcut entries, including FreeCAD, KiCad's standalone editors, Godot, OBS Studio, kitty, Anki, Zotero and OpenShot. Expand Shotcut, DBeaver, Telegram, Signal, KeePassXC, FileZilla, Wireshark and QGIS. [Linux setup](docs/linux-deck.md)
- Expand Windows and installed web coverage to 451 apps, plus nine edition and editor variants. Add yEd, Natron, Hydrogen, WezTerm and Alacritty, and deepen existing packs including Autodesk Fusion, FreeCAD, Shotcut and DBeaver. [Shortcut packs](docs/shortcut-packs.md)

## 0.2.8

- Ship the Linux x86-64 `.deb`, AppImage and GNOME Shell extension. The Deck follows the foreground app and sends shortcuts on X11, GNOME, KDE Plasma and Hyprland. [Linux setup](docs/linux-deck.md)
- Ship 37 Linux profiles with 523 shortcut entries, including Konsole, Dolphin, LibreOffice, Blender, QGIS, Audacity, Kate, Zed and six JetBrains IDEs.
- Expand the Windows and installed-web catalog to 446 apps, alongside nine edition and editor packs. [Specialist shortcuts](docs/specialist-shortcuts.md)

## 0.2.7

- Expand automatic shortcut coverage to 420 Windows and installed web apps, plus nine edition and editor packs. Add Altium Designer and Simulink, and extend SOLIDWORKS, KiCad, and MATLAB. [Engineering shortcuts](docs/engineering-shortcuts.md)
- Keep one default pair of Chrome tab controls. Reuse Back and Forward on the persistent bar when those controls already apply to Chrome.
- Remove the redundant system volume buttons from Home and compact its shortcuts. Cut, Copy, Paste, Undo, and Redo keep the final five cells on every screen.
- Show Deck notifications above the Home clock without moving the clock, shortcuts, or mixer.

## 0.2.6

- Fill each automatic shortcut screen before adding another. The standard deck holds 19 app shortcuts and five fixed editing keys per screen. New custom layouts start from one compact shortcut list.
- Expand the built-in library to 342 Windows and installed web apps, with five additional packs for app editions and window variants. [Shortcut packs](docs/shortcut-packs.md)
- Check the active editor, canvas, or panel for shortcuts that require a specific app surface. Keep the command visible while its required surface is unavailable.
- Refine the deck tools and Pomodoro controls, and make more hardware readings available in Stats.

## 0.2.4

- Give Tools wider cards, larger touch controls and a red close button. The layout adapts to landscape and portrait. [Tools preview](README.md#tools-and-pomodoro)
- Show Pomodoro breaks full-screen on the XENEON EDGE. Close the view with the red × while the break continues, or let it close when the timer ends. [Pomodoro](docs/pomodoro.md)
- Refresh the screenshots and animated demos with the new Tools and Pomodoro views.

## 0.2.3

- Align the Deck Keys navigation bar and its icon buttons to the key grid in both orientations.
- Show the toolbar detail and updated deck screenshot at the top of the README. The preview generator also refreshes the local PNG copies.

## 0.2.2

- Configure named shortcut pages per app and activity. Add, reorder, hide or remove commands, or turn off an app's automatic pages. [Shortcut configuration](docs/shortcut-packs.md#configure-app-shortcut-pages)
- New shortcut packs cover Windows Notepad, Microsoft Paint, and SumatraPDF. [Desktop packs](docs/shortcut-packs.md#additional-desktop-packs)
- Larger Deck Keys navigation with icons for Tools, Emoji, and the page lock. The lock icon shows the current state.
- Choose a deck theme and customize the size, order and chart style of Stats cards. Combine up to four readings with separate scales and see CPU package power, clocks, temperatures, voltage and current where hardware reports them. [Telemetry](docs/telemetry.md)

### MCP — Agent access

- [x] **MCP10 · P1 · Utility 5/5 — Preview layouts visually and as structured data.** Landscape and portrait previews cover Deck Keys, Dashboard, Stats, custom app-view drafts and the persistent bar. Reports include a screenshot, layout coordinates, accessibility and fit checks, and optional Deck Keys placement comparisons. The deck can hand an exact profile draft revision and page to the desktop editor for review before saving. [Visual draft previews](docs/agent-visual-preview.md)
- [x] **MCP18 · P1 · Utility 4/5 — Open and arrange Windows workspaces.** Scoped inventory lists configured launch targets, matching windows, and monitor placements. Reviewed actions arrange existing windows, start a saved app, or focus an exact window with Windows readback. A separate activity grant enables reviewed handoff to a saved PowerToys workspace. PowerToys placement is reported as unconfirmed. [Windows workspace access](docs/mcp-workspaces.md)
- [x] **MCP27 · P1 · Utility 5/5 — Route decisions and approvals to the user.** Attributed local reviews cover exact profile diffs and registered actions. Profile reviews can also open the affected draft page in the editor. A separate activity grant allows short questions with two to five options and returns the chosen ID to its requester. Requests cancel when access changes and expire on timeout. [Agent access](docs/agent-access.md)

### L — Layout and navigation

- [x] **L15 · P2 · Utility 4/5 — Global keyboard shortcuts for deck navigation.** Let users bind system-wide shortcuts for next and previous page, a chosen page or view, back to the last page, and reveal or restore. Show on each row when another app already owns the combination and keep the other rows working. Respect the page lock and view-only mode. [Xenon page shortcuts](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#multi-page--layout-editor) [Deck settings](README.md#profile-editor)

### W — Widget runtime and library

- [x] **W24 · P3 · Utility 2/5 — Quick decision tools.** Add a coin flip, a dice roll, and a pick from a short list as one small widget. [iCUE Decision Coin widget](https://www.corsair.com/explorer/diy-builder/accessories/xeneon-edge-widgets-explained/) [Deck widgets](docs/widgets.md#included-widgets)

### S — Gaming, simulation, and eyes-free operation

- [x] **S05 · P2 · Utility 4/5 — Larger keys with more spacing.** Make touch more reliable at a distance or in a cockpit. **Large Deck Keys** increases spacing and splits each page into fewer controls per screen in both orientations. [Deck settings](README.md#profile-editor)

### M — Macro engine and automation

- [x] **M13 · P2 · Utility 3/5 — Random action.** Run one action chosen from a configured pool on each press, with an option to avoid repeating the last pick. Record which action ran in Action history, apply each action's own target checks and confirmation, and accept a fixed seed in offline simulation. [Elgato Random Action](https://www.elgato.com/eu/en/explorer/products/stream-deck/randomize-actions-on-stream-deck/) [Random action](docs/macros.md#run-a-random-action)

### A — Audio, media, and meetings

- [x] **A11 · P2 · Utility 4/5 — Soundboard.** Play a local audio clip from a key on a chosen Windows output, such as the default speakers or a virtual cable feeding the stream. Set the clip volume and what a second press does: restart, overlap, or stop. Show playing state and remaining time on the key and add a stop-all action. Carry the clips in exported profiles through **E21**. [Xenon Deck actions](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#deck) · [Stream Deck 7.1 profile audio files](https://help.elgato.com/hc/en-us/articles/41533810232721-Elgato-Stream-Deck-7-1-Release-Notes) Clip bundling in exported profiles is tracked in **E21**. [Soundboard](docs/soundboard.md)

### P — Productivity, editing, and development

- [x] **P11 · P2 · Utility 4/5 — Countdown timers and stopwatch.** Run several named countdowns and a stopwatch from a widget or the Dashboard, alongside Pomodoro. Start a preset duration from a key and show the remaining time on it. Persist timers across restarts, raise an alert and a badge when one ends, and show running timers on the idle screen. [iCUE Stopwatch and Chronograph widgets](https://www.corsair.com/explorer/diy-builder/accessories/xeneon-edge-widgets-explained/) · [Xenon timers](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md#timers) Timer keys, the Timers widget, alerts, and idle screen lines ship. [Timers](docs/timers.md)

## 0.2.1

### Validate on the XENEON EDGE first

- [x] **P0 · Utility 5/5.** Map the touchscreen to the XENEON EDGE and verify in Windows that the mapped area matches the 2560×720 display.
- [x] **P0 · Utility 5/5.** Add **Configure Windows touch** to the system tray and diagnostics that show which monitor receives touch events. Catalog **R02**. [Digitizer display mapping in Windows](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/digitizer-display-mapping)

### Upcoming features

- [x] **P1 · Utility 5/5.** **Per-app mixer.** Separate faders and mute controls for Discord, the browser, and a game. Sync changes made in the Windows mixer. Sessions appear when they produce audio. Catalog **A01–A02**. [Core Audio session controls](https://learn.microsoft.com/en-us/windows/win32/coreaudio/session-volume-controls)
- [x] **P1 · Utility 5/5.** **OBS with live status.** Select scenes, mute sources, and start and stop recording or streaming. **REC** and **LIVE** follow OBS events even when commands originate elsewhere. The deck refreshes its state after reconnecting. Catalog **F01–F03, V01–V03, and R03**. [OBS WebSocket protocol](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md)

### Surface and workflows

- [x] **P1 · Utility 5/5.** **Stats without vertical scrolling.** Fit every Stats screen on the display. Simplify readings and charts, and use two tabs or a switch within Stats when a screen needs more room. Catalog **T23**.
- [x] **P2 · Utility 4/5.** **Multiple themes.** Default to the Windows system theme and let users choose a theme in settings. Catalog **L07**.

### G — Gestures and controls

- [x] **G01 · P1 · Utility 5/5 — Swipe between pages.** Change pages with a gesture and cancel the key where the swipe starts.
- [x] **G02 · P2 · Utility 3/5 — Configurable gesture thresholds.** Adjust the long press, double tap, confirmation, and cancellation distance to suit your hand and display.
- [x] **G04 · P2 · Utility 4/5 — Accelerating repeat.** Hold a volume key to repeat with increasing speed. Use the desktop profile editor to enable this behavior for supported navigation and zoom keys. Releasing or cancelling the contact stops the repeat. [Hold repeat](docs/macros.md#repeat-a-key-while-held)
- [x] **G07 · P2 · Utility 3/5 — Virtual dial.** The inner ring gives fine adjustment, the outer ring uses the configured fast step, and a tap resets the active control. Keyboard equivalents and verified Quick selector modes are supported. [Widget controls](docs/widgets.md)
- [x] **G08 · P1 · Utility 4/5 — Horizontal and vertical faders.** Make continuous adjustments with readable values, tick marks, and a reset to the default value.
- [x] **G11 · P1 · Utility 5/5 — Bidirectional faders and encoders.** Add reusable bindings for absolute faders and relative encoder steps with units, bounds, and fine adjustment. Rate-limit writes during a drag, define which updates take precedence while a finger is down, and show the confirmed source value after release or cancellation. Test two-way sync with an audio fader before adding creative controls. [TouchOSC](https://hexler.net/touchosc/manual/complete) · [ScreenDeck encoders](https://github.com/josephdadams/screendeck) · [Audio widgets](docs/widgets.md)

### L — Layout and navigation

- [x] **L01 · P1 · Utility 5/5 — Persistent bar across pages.** Keep Home, microphone, volume, and global actions in the same place.
- [x] **L02 · P1 · Utility 5/5 — Wide keys and widgets.** Give graphs and controls more room with variable-width cells and per-page layouts.
- [x] **L03 · P2 · Utility 4/5 — Nested folders.** Group saved macro pages by topic through the editor's Folder path. Deck Keys shows the current path and provides folder breadcrumbs and a Home shortcut. [Page navigation](README.md#pages-and-keys)
- [x] **L04 · P2 · Utility 3/5 — Favorites and recent pages.** Open a saved page or pin it from the Deck Keys page picker. Each activity remembers its favorites and six manually opened pages. [Pages and keys](README.md#pages-and-keys)
- [x] **L05 · P2 · Utility 3/5 — Pop-up overlay menu.** Quick tools opens over Deck Keys for the last action result, Windows audio output, and temporary desktop reveal. Escape, an outside tap, or navigation closes it. View-only mode permits inspection and passive navigation.
- [x] **L07 · P2 · Utility 4/5 — Themes and readability.** System follows Windows, with saved Light and Dark overrides, high contrast, and three text sizes across Deck Keys, Dashboard, Stats, and the editor. Verified contrast and both panel orientations at 125%.
- [x] **L08 · P2 · Utility 3/5 — Idle screen.** The optional idle screen shows the clock, active timers, and essential status. The first tap wakes the deck without running an action. [Idle screen](docs/idle-screen.md)
- [x] **L09 · P2 · Utility 3/5 — View-only mode.** Keep indicators and timers visible while preventing accidental touch activation. Enable or disable it from the Lastra tray. The mode persists across restarts.
- [x] **L10 · P2 · Utility 4/5 — Tabbed widget stacks.** Let multiple widgets share one slot with a visible tab switcher. Keep each instance's settings, show which tab is selected, and apply the off-screen refresh policy in **W15** to hidden tabs. [Xenon widgets](https://xenon-app.com/widgets.html)
- [x] **L11 · P2 · Utility 4/5 — Temporary desktop reveal.** Collapse the deck into a small restore control using an optional edge gesture or tray command. Restore the previous view, page, and lock state. Check that a reveal gesture cancels the key beneath it and recovery still works after the display reconnects. [Xenon features](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md)
- [x] **L13 · P1 · Utility 4/5 — Configure shortcut grid rows and columns.** Let users set the number of rows and columns independently in the Deck Keys editor. Use the profile grid as the default and allow individual pages to override it. Preview the resize and flag keys or widgets that would no longer fit before applying it.
- [x] **L14 · P1 · Utility 4/5 — Dedicated scrollable Emoji view.** Add Emoji to the main navigation alongside Main, OBS, Apps, and Lock. Use a compact grid that scrolls vertically with touch or mouse and puts frequently used emoji at the top. Insert the full Unicode emoji into the active text field with one tap while preserving the target window's focus. Verify small-button accuracy in landscape and portrait, scrolling without accidental insertion, and emoji made of multiple code points. [Deck navigation](src/renderer/index.html) · [Windows text input](src/main/actions/input-win32.js)

### F — Feedback and key state

- [x] **F01 · P1 · Utility 5/5 — Keys that reflect real state.** Windows audio keys track endpoint and group mute, including mixed inputs. Spotify playback keys follow externally initiated player changes on deck pages and the persistent bar.
- [x] **F02 · P1 · Utility 5/5 — Pending, success, error, and unavailable states.** Touch a separate key indicator to inspect pending and queued presses, the last outcome, unavailable reasons, and available step results. Page and foreground changes discard stale feedback. Simulated touch checks cover both display orientations.
- [x] **F03 · P1 · Utility 5/5 — Service confirmation.** OBS state changes and the Spotify deck playback key wait for provider confirmation. A bounded timeout reports an unconfirmed result without resending the command. Windows mute and output changes use endpoint readback. [OBS controls](docs/obs.md#deck-controls) · [Spotify pack](docs/shortcut-packs.md)
- [x] **F04 · P1 · Utility 4/5 — Dynamic labels, icons, and colors.** Audio and Spotify keys change their standard labels, glyphs, and semantic colors with the live state. Custom artwork and labels are preserved, and text distinguishes states without relying on color.
- [x] **F06 · P1 · Utility 4/5 — Values and units on keys.** Select a Key value readout for audio levels, CPU/GPU/RAM usage, sensor temperatures, or Spotify time remaining. Audio and Spotify keys have automatic defaults, and the editor offers Off. Missing data has no numerical value.
- [x] **F07 · P2 · Utility 4/5 — Progress for long operations.** Deck macros show their current step and repeat iteration. Stop macro cancels pending steps and retains the outcome of an already dispatched provider command. [Macro progress](docs/macros.md#follow-or-stop-a-running-macro)
- [x] **F08 · P1 · Utility 5/5 — Stale data and last update.** Key readouts, media, metric widgets, and Stats distinguish cached readings and retain the time of the last confirmed sample. Cached playback does not advance as though live. [Telemetry guide](docs/telemetry.md)
- [x] **F09 · P2 · Utility 4/5 — Event history.** Show the action, time, outcome, and origin of a key press.
- [x] **F10 · P2 · Utility 4/5 — Live variables inspector.** Search integration variables, see their current values and providers, and preview how they resolve in a key or widget. [Lastra editor](docs/macros.md#conditions-and-step-policies) · [Bitfocus Companion variables](https://companion.free/user-guide/v5.1/config/variables/)
- [x] **F11 · P1 · Utility 4/5 — Linked controls with shared live state.** Reuse one action and state binding across a page, the persistent bar, and future companion surfaces. Give each placement its own presentation. Verify that changes made in the provider, pending commands, and disconnects are reflected consistently. [Companion feedback](https://companion.free/user-guide/v5.1/config/buttons/creating/feedbacks/) [Linked controls](docs/linked-controls.md)

### M — Macro engine and automation

- [x] **M01 · P2 · Utility 4/5 — If/else conditions.** Choose a step based on current state, such as an OBS scene or audio output.
- [x] **M02 · P1 · Utility 5/5 — Wait for a state or event.** Synchronize steps with the app state using an explicit timeout.
- [x] **M04 · P2 · Utility 4/5 — Variables and expressions.** Reuse calculated values in actions, titles, icons, and conditions. Define scope for page, profile, and individual run values. Report missing values and expression errors in the inspector. [Companion expressions](https://companion.free/user-guide/v5.1/expressions/) · [Macro Deck](https://macro-deck.app/)
- [x] **M06 · P2 · Utility 4/5 — Reusable parameterized macros.** Maintain one definition shared by multiple keys and pages. [Shared macros](docs/macros.md)
- [x] **M07 · P1 · Utility 4/5 — Failure handling by step.** Stop, continue, or retry when the action supports it.
- [x] **M12 · P2 · Utility 4/5 — Bounded repeat in a macro.** Repeat a block a fixed number of times or while an existing Windows or OBS condition matches, within a count and timeout. The key badge shows the current iteration, and Stop macro clears the queued press. Changes to page, view, Windows session or target window stop the run. The simulator and history show iteration steps. [Bounded repeats](docs/macros.md#repeat-a-block-of-steps) · [Macro Deck flows](https://macro-deck.app/)

### E — Editor, profiles, and sharing

- [x] **E01 · P1 · Utility 5/5 — Searchable action palette.** Find actions by category and display examples and fields for each integration.
- [x] **E02 · P1 · Utility 5/5 — Copy, paste, and duplicate.** Copy keys and pages or select groups across pages and the persistent bar. Groups preserve dimensions and relative positions, use new IDs when inserted, and undo as a single edit.
- [x] **E03 · P1 · Utility 4/5 — Undo and redo.** Recover previous changes while experimenting in the editor.
- [x] **E04 · P2 · Utility 3/5 — Multiple selection.** Move several keys or change their style and category together.
- [x] **E05 · P2 · Utility 4/5 — Live preview.** Show how the deck will look at the display's actual aspect ratio with actions disabled.
- [x] **E06 · P1 · Utility 4/5 — Key testing.** Simulate draft gestures in the editor with sample conditions and review the outcomes of individual steps, retries, and skipped branches. Live runs expose step results in Action history. [Key testing guide](docs/macros.md)
- [x] **E07 · P2 · Utility 4/5 — Icon and image library.** Find, crop, and preview icons, including icons from installed apps. [Editor image library](README.md#profile-editor)
- [x] **E08 · P2 · Utility 4/5 — Import and export pages and profiles.** Make sharing and migration easier with a summary of actions and dependencies and separate credential handling.
- [x] **E09 · P2 · Utility 4/5 — Ready-to-use templates.** Reduce setup time for work, VS Code, meetings, streaming, editing, and sim racing. [Profile templates](README.md#profile-editor)
- [x] **E13 · P2 · Utility 4/5 — Import Stream Deck shortcut pages.** Preview local `.streamDeckProfile` exports and map supported built-in Windows hotkeys and labels to editable Lastra copies. Review unsupported actions, plugin dependencies, unmapped keys and grid overflow. Choose a foreground match and save through the editor. The importer checks archive paths and sizes and uses the supported shortcut data from selected manifests. [Import guide](docs/stream-deck-import.md) · [DroidDeck importer](https://github.com/ggfto/DroidDeck/blob/main/DroidDeck/Services/StreamDeckImport.cs) · [Elgato profiles](https://docs.elgato.com/streamdeck/sdk/guides/profiles/)
- [x] **E14 · P1 · Utility 4/5 — Live layout clone in the desktop editor.** Extend **E05** with an optional read-only view of active data and the current layout. Prototype dragging and resizing a draft directly in that clone. Reuse undo and save, disable action dispatch from the preview, and check that background updates preserve an in-progress edit. [EdgeHub Manager](https://github.com/aacero/skyphoenix-edgehub-linux#edgehub-manager) · [InfoPanel Studio](https://github.com/F3NN3X/InfoPanel.Studio)
- [x] **E15 · P0 · Utility 5/5 — Correct and track offline shortcut variants.** The reproducible bundle distinguishes Windows bindings from web bindings on Windows, including Google Docs. Each reviewed variant carries stable IDs, provenance, verification status, explicit unknown fields, and any reason it is unavailable. The generator rejects invalid metadata, contexts, and duplicates. [Offline catalog](docs/shortcut-packs.md#offline-catalog)
- [x] **E16 · P1 · Utility 4/5 — Search and customise shortcuts by app.** Extend the editor with offline search by action, alias or chord and filters for app, platform, and context. Show the source, exact variant, and why a key is disabled before copying it into a page. Let users capture or enter a local override for a specific action and reset it to the reviewed default. Verify that a catalog update preserves overrides and existing profiles. [Shortcut pack editor](docs/shortcut-packs.md)
- [x] **E17 · P2 · Utility 3/5 — Evaluate PowerToys manifest import and export.** Prototype importing reviewed YAML from a pinned release and exporting a manifest for use in Shortcut Guide. Preview sections, alternative chords and ordered steps. List app identities, contexts, and behaviours that the destination format cannot represent. Test a classic app, a packaged app, a localised manifest, and a background process on the same declared release. The CLI previews reviewed import data and export losses for v0.102.3001. The installed reader and index generator accepted the four fixture types and a Lastra export in an isolated directory. [PowerToys manifest evaluation](docs/powertoys-shortcut-exchange.md) · [PowerToys Shortcut Guide](https://learn.microsoft.com/en-us/windows/powertoys/shortcut-guide) · [Manifest specification](https://github.com/microsoft/PowerToys/blob/main/doc/specs/WinGet%20Manifest%20Keyboard%20Shortcuts%20schema.md)
- [x] **E18 · P2 · Utility 3/5 — Evaluate a generated SQLite index for catalog reports.** Prototype reports on coverage, provenance, versions, and overlapping bindings, with optional CSV/JSON output. Generate the index from reviewed data and enforce typed rows, context ownership and uniqueness. Compare normalised bindings only where scopes can overlap. Use `sqlite-utils` for analysis and evaluate YAMLite if maintainers need two-way YAML editing. The optional CLI generated all four reports from 19,161 English entries in 175-306 ms each. sqlite-utils independently verified the exported Blender coverage counts. [Audit CLI](docs/shortcut-catalog-audit.md). [SQLite audit](docs/memorandum-scorciatoie-windows.md#risultato-della-prova-sqlite) · [sqlite-utils](https://sqlite-utils.datasette.io/en/stable/cli.html) · [YAMLite](https://yamlite.com/docs/)

### C — Context and Windows management

- [x] **C01 · P2 · Utility 4/5 — Rules by window title, project, or document.** Distinguish workflows running under the same executable.
- [x] **C02 · P2 · Utility 4/5 — Rule priority and match explanation.** Show why Lastra selected a page when several rules matched.
- [x] **C03 · P1 · Utility 5/5 — Manual profiles by activity.** Switch between Work, Meeting, Gaming, and Streaming on Deck Keys or from the tray. Each activity has contextual pages and remembers its selected page and lock. Profiles have separate files and backups. The editor keeps its draft associated with the original file after an activity switch.
- [x] **C04 · P2 · Utility 4/5 — Return from a temporary page.** Choose Home or the last manually selected page in the tray. Lastra applies the preference when leaving a followed app page and preserves the saved manual page if Home was locked. [Page navigation](README.md#pages-and-keys)
- [x] **C05 · P1 · Utility 5/5 — Verify a shortcut's destination.** Run sensitive commands only when the expected app is still in the foreground.
- [x] **C06 · P2 · Utility 4/5 — Open-window picker.** Choose among windows from the same app by title and icon.
- [x] **C07 · P1 · Utility 5/5 — Launch a workspace.** Open a group of apps, reuse existing windows, and arrange new windows across monitors. [Workspaces guide](docs/workspaces.md)
- [x] **C09 · P1 · Utility 4/5 — Launch or bring to foreground.** Avoid duplicate instances and quickly return to apps that are already running.
- [x] **C10 · P1 · Utility 5/5 — Switch Deck keys to the focused app's shortcut pack.** Extend `Pages.current()` and the existing Win32 foreground reader. In follow mode resolve a user-linked page, a built-in pack, then the existing fallback. A manual selection holds until the next app change, and a lock holds until released. Match case-insensitive executable aliases for native apps and verified app identities for Store apps and PWAs. Keep Explorer windows distinct from the shell and distinguish classic and new Outlook. Use the browser pack for ordinary tabs. Web-app pages require an explicit rule and reliable context from **C01** or **I22**. Keep Dashboard and Stats navigation independent of app focus. Measure switch delay and redundant redraws with the existing polling before trying a Win32 event hook. [LoupixDeck foreground monitor](https://github.com/RadiatorTwo/LoupixDeck/blob/master/LoupixDeck/Services/ActiveWindow/WindowsActiveWindowMonitor.cs) · [Win32 foreground events](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwineventhook)
- [x] **C11 · P0 · Utility 5/5 — Bind each tap to the window shown by the deck.** Update the page revision, action bindings, labels, and icons together. Cancel pending tap, hold, confirmation, and queued work when the page or target window changes, including a switch between two windows of the same app. Recheck fresh app identity and window handle immediately before input, including after a delay in a sequence. A lock keeps the page visible and shows when its target is inactive. Retain confirmation for Close tab and add it where a control can leave a meeting, send a message, or go live. Show a clear unavailable result if focus or Windows integrity rules prevent delivery. [SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput)
- [x] **C12 · P1 · Utility 5/5 — Curated Windows shortcut packs.** Ship the reviewed starter list with stable app and command IDs, labels, Lucide names, verified chords, source revision, and optional app version, locale, and context. Preview and copy packs in the existing profile editor, with overrides for remapped shortcuts. Use the standard hotkey action and existing integrations for commands that need confirmed app state. Upgrade untouched stock pages or put them on the pack path so the existing Browser and VS Code pages can receive the new defaults. Preserve edited profiles. Searchable workflow references cover Zoom Meeting, Slack Desktop, Visual Studio 2022 and 2026, and Notepad++ search contexts. [Windows workflow shortcuts](docs/windows-workflow-shortcuts.md) [Shortcut pack guide](docs/shortcut-packs.md) · [PowerToys Shortcut Guide](https://learn.microsoft.com/en-us/windows/powertoys/shortcut-guide)
- [x] **C13 · P1 · Utility 5/5 — Give each button the icon for its action.** Use a stable Lucide icon and short label for each command. For example, New tab uses `square-plus`, Restore closed uses `rotate-ccw`, and a mic toggle uses `mic` until actual mute state is available. Use an installed app icon only in the page header. Show the active shortcut in the editor, accessible name or tooltip. Validate icon names, use the existing label fallback, and preview long labels and contrast on the 2560×720 panel and in portrait. [Lastra icons](src/main/icons.js) · [Lucide license](https://github.com/lucide-icons/lucide/blob/main/LICENSE)
- [x] **C16 · P1 · Utility 5/5 — Preload the full KeyShortcuts app catalog.** Bundled starter packs cover 31 desktop apps and 12 installed web apps in the 45-entry inventory. The editor records Safari and Xcode as outside Windows coverage. The web packs use the active Chromium app ID, preserve browser-tab controls and respect exact custom page matches. Windows live keymap checks remain in C14. [Offline catalog and sources](docs/shortcut-packs.md#offline-catalog) · [App sitemap](https://keyshortcuts.net/sitemap-apps.xml)
- [x] **C17 · P1 · Utility 5/5 — Study and integrate the local shortcut catalog.** The 45-app inventory and verified Windows variants ship in a tracked offline bundle. The editor merges reviewed commands into existing packs and preserves source, context, and alternate chords. The initial Deck Keys layout keeps its starter commands. Web bindings that require site context stay visible for review until the match is available under **C16**. [Catalog generator and attribution](docs/shortcut-packs.md#offline-catalog)
- [x] **C18 · P1 · Utility 5/5 — Map catalog shortcuts to icons that describe their actions.** Reviewed catalog commands use action-specific Lucide icons. The editor shows the icon, label and shortcut together. Tests verify the available resources and distinguish nearby Photoshop actions such as Fit on Screen and View at 100%. [Shortcut pack guide](docs/shortcut-packs.md) · [Icon loader](src/main/icons.js)
- [x] **C20 · P0 · Utility 5/5 — Preserve shortcut requirements when users copy and run keys.** The editor preserves each reviewed binding’s app, platform, build, locale, layout, mode, and confirmation requirements. The deck shows unavailable reasons and rechecks the foreground window before execution, after confirmation, and after delays. Tests cover unlinked copies, changed windows and layouts, missing modes, and protected commands. [Shortcut pack guide](docs/shortcut-packs.md)
- [x] **C21 · P1 · Utility 5/5 — Resolve shortcuts against the active keyboard layout.** Keep source notation and distinguish virtual keys, physical scan codes, and characters. The target window supplies the layout; an unmapped or AltGr character and a changed layout block delivery with a reason. US and Italian were checked with Windows readback, and Italian (142) uses Microsoft layout data in the fixture. [Keyboard notation](docs/shortcut-packs.md#keyboard-notation)
- [x] **C24 · P2 · Utility 4/5 — Assign reviewed multi-step keyboard shortcuts.** Distinguish alternatives, ordered steps and modifiers held across steps in the editor. Reuse the existing sequence runner where its input semantics match the source. Verify target checks between steps and release modifiers on interruption. Show unsupported sequences as reference entries. [PowerToys manifest schema](https://github.com/microsoft/PowerToys/blob/main/doc/specs/WinGet%20Manifest%20Keyboard%20Shortcuts%20schema.md) · [keycut-data notation](https://github.com/pawamoy/keycut-data)
- [x] **C25 · P1 · Utility 5/5 — Fixed Cut, Copy, Paste, Undo, and Redo keys.** Reserve the five rightmost slots in the bottom row of the existing Deck Keys grid, in that order. The 3×8 grid has 19 other slots and five fixed editing controls. Show each equivalent action once. Keep the arrangement on built-in, contextual, custom, fallback, compact, and portrait pages. Resolve verified shortcuts for the active app and keep a slot visible when there is no verified binding.
- [x] **C36 · P1 · Utility 5/5 — Make stock VS Code and Browser pages automatic.** Remove the fixed VS Code and Browser pages from the shipped profile and migrate untouched copies in existing profiles. Preserve user-customised pages and their priority. With Follow apps enabled, show the VS Code pack or the actual browser's pack when that app takes focus, and apply the normal fallback when it loses focus. Verify fresh and upgraded profiles, saved selections that refer to a retired stock page, page arrows, app switching, and page lock. [Stock profile](profiles/default.json) · [Page selection](src/main/pages.js)

### A — Audio, media, and meetings

- [x] **A01 · P1 · Utility 5/5 — Per-app mixer.** Control volume and mute separately for the browser, Discord, a game, Spotify, and other sessions.
- [x] **A02 · P1 · Utility 4/5 — Pinned faders by app.** Find an app's active audio session again after the app closes and restarts.
- [x] **A03 · P1 · Utility 5/5 — Switch headphones and speakers.** Show the active output and indicate when a device is disconnected.
- [x] **A04 · P1 · Utility 4/5 — Input and output peak meters.** Show the microphone signal, output signal, and any peaks at a glance.
- [x] **A05 · P1 · Utility 5/5 — Microphone privacy.** Keep microphone mute and state visible on every page and offer push-to-talk.
- [x] **A07 · P1 · Utility 4/5 — Now Playing.** Show cover art, title, artist, progress, and playback controls.
- [x] **A08 · P2 · Utility 4/5 — Player selection.** Choose which session to control when a browser and music apps are active at the same time.
- [x] **A09 · P2 · Utility 4/5 — Audio presets.** Save Windows speaker and default microphone levels by activity. Preview current and saved values before applying and confirm levels against the same devices. [Audio presets](README.md#audio-and-system-indicators)

### V — Streaming, video, and production

- [x] **V01 · P1 · Utility 5/5 — Live OBS tally.** Show streaming, recording, pause, and connection based on actual OBS state.
- [x] **V02 · P1 · Utility 5/5 — Separate preview and program scenes.** Prepare a scene, then take it live with a separate transition command.
- [x] **V03 · P1 · Utility 4/5 — OBS source controls.** Control source visibility, mute, volume, and filters from the deck.
- [x] **V04 · P2 · Utility 4/5 — Replay buffer.** Show the OBS buffer state, save a clip while the buffer is active, and verify the new file in the OBS recording folder. [OBS deck controls](docs/obs.md#deck-controls)
- [x] **V05 · P2 · Utility 4/5 — Multiview or preview.** Show the current program or Studio Mode preview frame beside the scene and source lists on the OBS view. Refresh the image while the preview is visible. [OBS deck controls](docs/obs.md#deck-controls)
- [x] **V07 · P2 · Utility 4/5 — Production timers.** The OBS Timers view shows a countdown, configured rundown and overruns, and confirmed recording and streaming durations. Presets persist and active timers start idle. [OBS production timers](docs/obs.md#production-timers)
- [x] **V08 · P2 · Utility 4/5 — One-key operating modes.** Configure Setup, Live, and Break with the OBS scene and output state. Review a mode before applying it and see which steps OBS confirmed, which failed verification, and which were skipped. [OBS production modes](docs/obs-production-modes.md)

### T — Telemetry and PC diagnostics

- [x] **T01 · P1 · Utility 4/5 — Historical sparklines.** Show load and temperature trends over one, five, or fifteen minutes.
- [x] **T02 · P2 · Utility 4/5 — Selectable sensors.** Choose CPU, individual GPUs, VRAM, fan speeds, power, RAM, and SSDs based on available readings. Stats saves up to seven readings by metric and device, preserves unavailable choices, and supports separate GPU readings. System metric widgets can bind to individual LibreHardwareMonitor sensors through the existing feed. [Stats setup](docs/telemetry.md#stats)
- [x] **T05 · P2 · Utility 3/5 — Disks and SSDs.** Keep space, activity, and temperature visible for selected drives. Stats groups capacity, free space, activity, rates and verified temperature by selected volume. Ambiguous or unsupported associations show N/A while physical sensor readings remain available. [Stats storage](docs/telemetry.md#stats)
- [x] **T06 · P2 · Utility 4/5 — Thresholds and alerts.** Flag sustained problems after a confirmation period that filters out brief spikes.
- [x] **T07 · P2 · Utility 4/5 — Per-process view.** Identify the apps using the most CPU, RAM, or GPU resources. Stats ranks up to twelve local processes by CPU, private working set or fresh GPU engine activity and samples only while Processes is open. [Stats](docs/telemetry.md#stats)
- [x] **T09 · P1 · Utility 4/5 — Source diagnostics.** Show the provider, last update, and sensors missing from the PC.
- [x] **T10 · P1 · Utility 5/5 — Monitoring workspace and watchlist.** Pin hardware, app, and service readings to one overview. Open a detailed view from a tile and reuse the existing history charts and source indicators. [AIDA64 SensorPanel Manager](https://www.aida64.com/user-manual/sensorpanel/sensorpanel-manager) · [Netdata dashboards](https://learn.netdata.cloud/docs/dashboards-and-charts/)
- [x] **T11 · P2 · Utility 4/5 — Retained history.** Optionally retain CPU, RAM, GPU and temperature averages across restarts. The Stats overview shows one-hour and one-day charts with bounded storage and sampling. [Retained Stats history](docs/telemetry.md#retained-stats-history) Keep diagnostic session export under **T08**. [Netdata dashboards](https://learn.netdata.cloud/docs/dashboards-and-charts/)
- [x] **T12 · P1 · Utility 5/5 — Service uptime and health checks.** Check user-configured HTTP URLs and TCP, DNS, or ping targets. Show availability over time and require consecutive failures before marking a service down. [Uptime Kuma](https://github.com/louislam/uptime-kuma)
- [x] **T13 · P2 · Utility 4/5 — Heartbeats and certificate expiry.** Alert when a configured job misses its heartbeat or an HTTPS certificate nears expiry. Display the last successful check and the expiry or heartbeat deadline. Configured HTTPS certificates and local heartbeat files feed Service health, Navigation badges, and the Alert inbox. [Certificate expiry and job heartbeat](docs/service-health.md#certificate-expiry-and-job-heartbeat) · [Uptime Kuma](https://github.com/louislam/uptime-kuma)
- [x] **T15 · P1 · Utility 5/5 — Alert inbox and recovery.** Consolidate local and provider alerts, group repeats, and show acknowledged and recovered states with a link to the affected check. [Grafana alert links](https://grafana.com/docs/grafana/latest/alerting/alerting-rules/link-alert-rules-to-panels/) · [Netdata dashboards](https://learn.netdata.cloud/docs/dashboards-and-charts/)
- [x] **T16 · P2 · Utility 4/5 — Incident timeline and chart links.** Annotate charts with launches, deployments, or service failures. Carry the selected time range to related metrics or external dashboards. Stats includes manual launch and deployment markers, automatic service failure and recovery markers, and the exact time range of each chart in its Grafana link. [Incident timeline](docs/incident-timeline.md) [Grafana dashboard and data links](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/manage-dashboard-links/) · [Grafana annotations](https://grafana.com/docs/grafana/latest/dashboards/annotations/)
- [x] **T17 · P2 · Utility 3/5 — Battery and power view.** Display charging state, remaining charge or runtime where available, and AC or battery transitions. Allow an optional UPS source. [Windows system power status](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-getsystempowerstatus) · [Home Assistant energy dashboard](https://www.home-assistant.io/dashboards/dashboards/)
- [x] **T18 · P1 · Utility 5/5 — Monitoring resource budget.** Measure Lastra and its sensor helpers' CPU and memory use. Suspend expensive sources when their views are hidden and set separate intervals for checks the user keeps active. [Rainmeter update guide](https://docs.rainmeter.net/tips/update-guide/) · [Xenon features](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md)
- [x] **T22 · P0 · Utility 5/5 — Dedicated Stats view.** Cycle through **Deck Keys → Dashboard → Stats** using the view switch. Build a dense, touch-friendly view with live values and history charts for CPU and GPU load, clocks, temperatures and power, RAM and VRAM use, memory timings, display refresh rate in Hz, application FPS and frame times, HDD and SSD capacity, free space and activity, and fan speeds in RPM where available. Group readings by device and identify units, sources, and stale or unavailable data. Reuse the history, sensor, and sampling work in **T01–T05, T09, and T18**. [Stats setup](docs/telemetry.md#stats)
- [x] **T23 · P1 · Utility 5/5 — Fit every Stats screen on the display.** Show the overview, each device group, and every detail screen without vertical scrolling. If a screen needs more room, divide it into two tabs or use a visible switch within Stats. Prioritise key readings and trends, remove duplicate values and charts, and use consistent time windows and scales for comparable metrics. Keep units, chart labels, and controls readable. Verified at both native sizes with multiple simulated devices. Physical touch and rotation checks remain under **R01 and R02**. [Stats preview verification](docs/telemetry.md#stats)
- [x] **T25 · P1 · Utility 4/5 — Move the Stats clock into the header.** The clock and short date share the header with the Stats tabs. Live readings show value, unit and source. Cached readings expose the last sample time through their status. Verified at both native orientations and 125% text size. [Stats guide](docs/telemetry.md#stats)

### P — Productivity, editing, and development

- [x] **P01 · P2 · Utility 4/5 — Snippet library.** Find reusable replies, prompts, and text in Apps. Filter by type, fill the fields, and copy the reviewed draft. [Snippet library](docs/snippets.md)
- [x] **P02 · P2 · Utility 4/5 — Pinned clipboard items.** Recall selected text in a stable order across sessions. The opt-in deck view captures and reviews exact text, persists encrypted pins on Windows when available, and requires a fresh preview before recall. [Pinned clipboard](docs/clipboard-pins.md)
- [x] **P03 · P2 · Utility 4/5 — Project palette.** Open the repository, issues, terminal, and documentation for the current folder. Projects opens configured destinations and matches the active trusted VS Code folder through bridge 0.1.1. Manual selection remains available for configured projects. [Projects](docs/projects.md)
- [x] **P04 · P2 · Utility 4/5 — Local development commands.** Run builds, tests, and servers, show their duration and outcome, and open the log. Registered commands can opt into bounded local stdout and stderr capture, retain their latest result and log, and stop a tracked server process. [Terminal commands](docs/app-views.md#windows-terminal)
- [x] **P05 · P2 · Utility 4/5 — CI and pull request status.** Show checks and open the corresponding page with a tap. GitHub checks shows workflow run results and open pull requests for configured public repositories, with exact run and PR links. [GitHub checks setup](docs/github-checks.md)
- [x] **P07 · P2 · Utility 4/5 — Calendar and timers.** Keep the next event, meeting join control, and Pomodoro timer visible. Dashboard includes a persistent, tap-operated 25-minute focus and five-minute break timer. The optional local .ics agenda shows the ongoing or next event and opens a supported meeting link on tap. [Dashboard agenda](docs/dashboard-agenda.md) [Pomodoro](docs/pomodoro.md)

### I — Dedicated application views

- [x] **I01 · P1 · Utility 5/5 — App view framework.** Provide a searchable catalog, pinned and manually selected views, and optional foreground activation integrated with contextual pages. A view declares its commands, live sources, prerequisites, and fallback links. [Xenon features](https://github.com/marcimastro98/Xenon/blob/main/FEATURES.md) · [Elgato plugin profiles](https://docs.elgato.com/streamdeck/sdk/guides/profiles/)
- [x] **I02 · P1 · Utility 5/5 — Add a view for any app.** Build a view from an executable, Windows app identity, or saved web app match, with an icon, filtered app windows, shortcuts, and chosen widgets. Use explicit browser or PWA rules when several web apps share an executable. [Elgato app events and manifests](https://docs.elgato.com/streamdeck/sdk/references/manifest/)
- [x] **I03 · P1 · Utility 5/5 — Claude and Claude Code.** Open Claude Desktop or saved chat links. With opt-in Claude Code hooks and status-line data, show the project, session, running or waiting state, context use and cost when provided, and a link to the terminal. Show waiting approvals and leave the decision in Claude Code. [Claude Code hooks](https://code.claude.com/docs/en/hooks) · [Claude Code status line](https://code.claude.com/docs/en/statusline) · [Lastra setup](docs/claude-code.md)
- [x] **I04 · P1 · Utility 5/5 — Visual Studio Code.** The local opt-in extension reports workspace, active file, Git branch, problems, debugger state, configured task results, and optional Jest results. The deck can invoke approved tasks from a trusted workspace. Context works for local, WSL, and remote workspaces. [Local VS Code extension](extensions/lastra-vscode/README.md)
- [x] **I05 · P1 · Utility 5/5 — ChatGPT.** Open the Windows companion from a verified window, launch saved chats and Projects, and preview and copy prompt templates with touch-editable fields. The reusable snippet library supports this view. [ChatGPT app view](docs/chatgpt.md)
- [x] **I06 · P1 · Utility 5/5 — Spotify.** Provide a listening view with system media controls and saved playlist links. With an authorised Spotify connection, show currently playing, available playback devices, and supported queue or library controls. Reuse **W08** and show which functions are available. [Windows media sessions](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssession) · [Spotify playback state](https://developer.spotify.com/documentation/web-api/reference/get-information-about-the-users-current-playback) · [Spotify developer access](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security)
- [x] **I07 · P1 · Utility 5/5 — Docker and Compose.** Show engine context, Compose projects, container state and health, restarts, CPU, memory, network, and block I/O. Open a bounded log view or a published local port. Make start, stop, and restart opt-in controls with the context and target visible. [Docker Engine API](https://docs.docker.com/reference/api/engine/) · [Docker stats](https://docs.docker.com/reference/cli/docker/container/stats/) · [Portainer container statistics](https://docs.portainer.io/user/docker/containers/stats)
- [x] **I08 · P1 · Utility 5/5 — Windows Subsystem for Linux.** Show each installed distribution, running state, default distribution, and WSL version. Open a terminal or VS Code for a selected distribution. Offer optional metrics for running instances and confirm before stopping one. Passive monitoring leaves stopped distributions stopped. [Microsoft WSL commands](https://learn.microsoft.com/en-us/windows/wsl/basic-commands) · [WSL development environment](https://learn.microsoft.com/en-us/windows/wsl/setup/environment)
- [x] **I11 · P2 · Utility 4/5 — Windows Terminal and shells.** Open named PowerShell, Command Prompt, or WSL profiles in a chosen project directory. Pin user-configured commands and show the last exit status and duration when they run through Lastra. [Windows Terminal launch arguments](https://learn.microsoft.com/en-us/windows/terminal/command-line-arguments)
- [x] **I18 · P3 · Utility 3/5 — Kubernetes.** Show context, namespace, unhealthy or restarting pods, and rollout state. Allow read-only inspection of bounded logs from the selected workload. [kubectl commands](https://kubernetes.io/docs/reference/generated/kubectl/kubectl-commands/) · [Rollout status](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_rollout/kubectl_rollout_status/) Apps includes configured context and namespace selection, unhealthy pods and rollout states, and opt-in bounded container logs. [Kubernetes setup](docs/kubernetes.md)
- [x] **I19 · P3 · Utility 3/5 — Syncthing.** Show selected folders, connected devices, sync completion and remaining items. Open the local Syncthing UI from the relevant tile. The opt-in Apps view reads selected folders and device connection states from the local REST API and opens the configured web interface. [Syncthing setup](docs/syncthing.md) [Syncthing REST API](https://docs.syncthing.net/dev/rest.html) · [Connection status](https://docs.syncthing.net/rest/system-connections-get.html)

### W — Widget runtime and library

- [x] **W01 · P1 · Utility 5/5 — First-class widget instances.** Place widgets on pages, in app views, or in the persistent bar. Support multiple instances of a type with independent settings and persist sizes and positions through **L01–L02**. [Home Assistant dashboard cards](https://www.home-assistant.io/dashboards/cards) · [iCUE widgets](https://docs.elgato.com/icue/widgets/)
- [x] **W02 · P1 · Utility 5/5 — Shared provider subscriptions.** Let widgets subscribe to typed state from media, telemetry, apps, or services. Share a connection or sample stream between instances and show disconnected, stale, or unsupported states. [Xenon widget SDK](https://github.com/marcimastro98/Xenon/blob/main/docs/WIDGET_SDK.md)
- [x] **W03 · P1 · Utility 5/5 — Widget catalog and settings editor.** Search by type and provider, preview with sample data, and configure each instance's account, entity, metric, refresh preset, size, or appearance. Show the prerequisites before placement. [iCUE widgets](https://docs.elgato.com/icue/widgets/) · [Homepage widgets](https://gethomepage.dev/widgets/)
- [x] **W04 · P1 · Utility 4/5 — Reusable widget components.** Supply stat, badge, gauge, graph, progress, list, and action components with compact and expanded layouts. Keep the same binding and source label when switching shapes. [AIDA64 SensorPanel Manager](https://www.aida64.com/user-manual/sensorpanel/sensorpanel-manager) · [Home Assistant dashboard cards](https://www.home-assistant.io/dashboards/cards)
- [x] **W06 · P1 · Utility 5/5 — Supported web embeds.** Host approved webpages and provider embeds in an isolated, sandboxed surface with its own session and no privileged app APIs. Respect framing and playback rules, with an external link when an embed is unavailable. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security/) · [Home Assistant webpage card](https://contributors.home-assistant.io/design/dashboards/iframe-card/)
- [x] **W08 · P1 · Utility 5/5 — Spotify widget.** Add native Now Playing with artwork and transport from a supported Windows media session or authorised Spotify connection. Offer an official Embed for supported playlists or episodes. Identify the active playback route and show unavailable features when account or API limits apply. [Windows media sessions](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssession) · [Spotify Embeds](https://developer.spotify.com/documentation/embeds) · [Spotify developer access](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security)
- [x] **W09 · P1 · Utility 5/5 — Netflix companion widget.** Pin Netflix and user-supplied title links. Open them in the Windows app or a supported browser and expose documented player shortcuts when the correct window is active. Show live playback only when Windows supplies a compatible media session. Playback stays in a Netflix-supported player. [Netflix on Windows](https://help.netflix.com/en/node/23931) · [Netflix keyboard shortcuts](https://help.netflix.com/en/node/24855)
- [x] **W11 · P2 · Utility 4/5 — Streaming shortcuts and local watchlist.** Save user-curated title links across streaming providers and open them in the preferred app or browser. Offer generic media-session controls when the player exposes them. [Windows media sessions](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssession)
- [x] **W15 · P1 · Utility 4/5 — Widget lifecycle and refresh controls.** Activate providers on first use, reduce refresh off-screen, and stop idle embeds. Limit widget storage and requests, and keep runtime usage visible through **T18**. [Rainmeter update guide](https://docs.rainmeter.net/tips/update-guide/) · [Xenon widget SDK](https://github.com/marcimastro98/Xenon/blob/main/docs/WIDGET_SDK.md)
- [x] **W18 · P2 · Utility 3/5 — Local notes and checklists.** Add editable notes and short task lists with a compact read-only view. Preserve entries locally and expose a clear edit action on the touch surface. [Xenon daily dashboard](https://github.com/marcimastro98/Xenon/blob/main/README.md) [Notes and checklists](docs/widgets.md)
- [x] **W19 · P2 · Utility 4/5 — Build and save widget compositions.** Combine existing text, icons, gauges, and graphs into a tile without writing code. Save the composition and its layout as a reusable preset. Preview it on the target display, and surface missing provider dependencies when placing a new instance. [InfoPanel Studio](https://github.com/F3NN3X/InfoPanel.Studio) · [DeskThing System Monitor](https://github.com/mohdbushnaq/deskthing-system-monitor) [Composition presets](docs/widgets.md)

### D — Home automation, desk, and local services

- [x] **D09 · P3 · Utility 3/5 — Monitor control.** Quick Tools offers explicit DDC/CI backlight adjustment on an identified XENEON EDGE, with a fresh reading and verified write. The live display responded to the brightness query on the current connection. [Hardware backlight](docs/idle-screen.md#hardware-backlight)

### MCP server for agents

#### Server, discovery, and shared state

- [x] **MCP01 · P1 · Utility 5/5 — Connect agents to the running Lastra instance.** Package an opt-in `stdio` entry point with client setup examples and a connection test. Use a same-user connection to the existing Windows instance so multiple clients share its profile and live state. Report when Lastra or the user session is unavailable. Offer an offline preview and validation mode for supplied profiles. [Agent access](docs/agent-access.md)
- [x] **MCP02 · P1 · Utility 5/5 — Discover typed and versioned capabilities.** Publish tools, resources, and prompts with stable IDs, typed inputs and outputs, examples, and pagination. Describe effects, permissions, prerequisites, and supported app or Windows variants. Report whether each provider is connected, simulated, unavailable, or stale, and show why. Negotiate optional features with clients and keep compatibility tests for supported protocol revisions. [Agent capability discovery](docs/agent-access.md)
- [x] **MCP03 · P0 · Utility 5/5 — Grant and revoke agent access.** Start each client with read access to the scopes the user selects. Offer separate grants for drafts, applying changes, running configured actions, and accessing integrations. Allow scope by profile, surface, project or provider and one-time permission where useful. Reuse Lastra confirmations for consequential actions, display the exact target and effect, and expire a pending grant when its target changes. Add a tray pause and a connected-client list with immediate revocation. The local read grants, activity scope, tray pause, connected clients and immediate revocation ship. Activity-scoped temporary draft grants also ship. Reviewed profile changes and registered saved keys have separate scopes. Telemetry, Windows audio and media, Spotify, and OBS have separate read grants. Separate provider-control and configured-project grants use local review where effects are available. The tray can issue 15-minute read grants that expire across restarts and close in-flight connections. A project-specific grant filters inventory and commands to one configured project and disconnects if its configuration changes. Paired-host transport stays under MCP32. [Agent access](docs/agent-access.md)
- [x] **MCP04 · P1 · Utility 5/5 — Read snapshots and reference resources.** Expose versioned resources for active profile, pages, persistent bar, keys, gestures, widget instances, context rules, view and tab selection, surface dimensions, and integration status. Provide links to relevant action schemas, setup guides, shortcut sources, and examples. Return source, timestamp, units, and freshness for live data. Offer filtered summaries and paginated details. [Profile and provider snapshots](docs/agent-access.md#read-a-profile-or-provider-snapshot)
- [x] **MCP05 · P1 · Utility 4/5 — Subscribe to meaningful state changes.** Let clients follow selected events for page or foreground changes, key or macro completion, provider connections, audio and playback, alerts, and profile revisions. Filter and coalesce noisy readings, include revisions for resynchronising after reconnect, and release subscriptions on disconnect. Provide a snapshot or bounded polling fallback.
- [x] **MCP06 · P2 · Utility 4/5 — Provide MCP prompts for regular workflows.** Offer guided prompts to design a work, meeting, gaming, production, or monitoring layout, audit shortcuts, diagnose audio or OBS, review a profile migration, or explain a failed macro. Accept project and goal parameters, link the current resources, and return a draft or diagnosis the user can inspect.

#### Build, test, and publish deck configurations

- [x] **MCP07 · P1 · Utility 5/5 — Search the action, widget, and shortcut catalogs.** Search by user intent, name, app, alias, chord, integration, tag, or icon. Return required settings, an example, and compatibility with the current system. Include the app edition, keymap language, layout, context, and source of a shortcut. Explain when a catalog entry is available for reference only. [Catalog search](docs/agent-access.md#search-the-offline-catalogs)
- [x] **MCP08 · P1 · Utility 5/5 — Create and edit deck drafts.** Create or fork a profile, page, folder, or app view. Add, move, resize, duplicate, reorder, or remove keys and widgets across pages and the persistent bar. Set app rules, priorities, navigation, defaults, icons, labels, and gesture timing. Give multi-item edits a single draft revision and surface layout collisions and limits before applying. Temporary profile, page, key, widget and bar edits ship with per-client ownership, revision checks and validation. Nested folder paths can be proposed on new or existing draft pages and reviewed before applying. Custom app-view drafts support atomic edits, owner-scoped forks, exact revision checks, and a 4-by-4 preview and diff before review. [Draft editing](docs/agent-access.md#edit-a-temporary-draft)
- [x] **MCP09 · P1 · Utility 5/5 — Compose and validate actions and macros.** Set taps, holds and double taps, add parameters and confirmations, compose conditions, waits, sequences, retries and shared macros, and resolve variables and dependencies. Report cycles, missing integrations, unsupported bindings and conflicting shortcuts. Reuse the existing profile, action, and widget validators. Offline composition validates key gestures, guards, action flows and linked controls. Shared macro parameters and scoped variable expressions are resolved and checked. [Macro validation](docs/agent-access.md#compose-and-validate-a-macro)
- [x] **MCP12 · P1 · Utility 5/5 — Apply, compare, and restore revisions.** Show the change summary, target profile, and affected surfaces. Apply against the revision the agent inspected and report conflicts with editor or device changes. Support undo, checkpoints, profile switching, rollback from a validated backup, and a recovery report after a failed update. Reuse **E03** and **R06**. Draft comparison, reviewed apply, revision conflicts, and verified backup restore ship. A separate grant requests a reviewed activity switch with source and destination conflict detection and verified saved selection. [Profile review](docs/agent-access.md#review-a-saved-profile-change)

- [x] **MCP11 · P1 · Utility 5/5 — Simulate gestures and trace macro steps.** Simulate draft and persistent-bar gestures with sample foreground and provider states, confirmation, cancellation, and timeouts. Save per-client regression fixtures or replay one redacted contact from an approved Panel measurement export against a chosen draft revision. [Gesture regression fixtures and replay](docs/gesture-fixtures.md)

#### Operate the deck and connected integrations

- [x] **MCP16 · P1 · Utility 5/5 — Navigate surfaces, pages, and views.** Select a surface, switch between Deck Keys, Dashboard, Stats and Apps, open a pinned page, go Home, change the Stats tab, or toggle page lock and follow mode. Read the reason a context rule matched and show whether the displayed target is still active. Include supported appearance, brightness, orientation, and wake controls as the hardware exposes them. [Deck navigation](docs/agent-access.md#navigate-the-touchscreen)
- [x] **MCP21 · P1 · Utility 5/5 — Inspect telemetry, alerts, and power state.** Query current and historical Stats, temperatures, utilisation, storage, FPS and frame times, fans, battery or UPS, and Lastra resource usage. Read approved service checks, alert state, thresholds, and watchlists. Support bounded history queries and comparisons, export a diagnostic snapshot, acknowledge an alert, and draft thresholds or watchlist changes. Scoped monitoring reads, diagnostic snapshots, bounded Stats history and comparisons, and alert acknowledgement after deck review ship. Both threshold and watchlist drafts support scoped edits, preview and comparison without saving configuration. [Telemetry and monitoring](docs/mcp-telemetry.md)

#### Agent workflows, safety, and delivery

- [x] **MCP30 · P0 · Utility 5/5 — Keep agent access inspectable and scoped.** Dispatch checks the client grant. Reviewed actions recheck the grant and target before execution and verify provider results where available. Action history records a redacted final result for each reviewed operation, including declined, expired, or cancelled reviews. Pause or revoke a connected client from Agent access. [Agent access and Action history](docs/agent-access.md)

### R — Reliability and maintenance

- [x] **R01 · P0 · Utility 5/5 — Start with Windows and restore the correct display.** Return the deck to its place after reconnecting, rotating, or waking the display. Automatic startup is optional.
- [x] **R02 · P0 · Utility 5/5 — Guided touch diagnostics.** Show display mapping, coordinates, and DPI and open Windows touch setup.
- [x] **R03 · P1 · Utility 5/5 — Service reconnection.** OBS shows connection state, refreshes its controls after reconnect, detects silent disconnects, and reloads corrected settings. The deck offers an explicit retry after a revoked session and discards old results when the connection changes. [Reconnection behavior](docs/obs.md#deck-controls)
- [x] **R04 · P1 · Utility 5/5 — Duplicate-press protection.** Apply a per-key policy when a command is already running.
- [x] **R05 · P1 · Utility 5/5 — Configurable confirmations.** Reduce accidental activation of important commands and allow cancellation before execution.
- [x] **R06 · P1 · Utility 4/5 — Rotating backups and restore from the editor.** Recover earlier configurations and validate profiles before applying them.
- [x] **R08 · P2 · Utility 4/5 — Exportable diagnostics.** Collect display, audio, and integration details with credentials omitted from the report.
- [x] **R09 · P1 · Utility 5/5 — Edge-case testing.** Recovery scenarios use a simulated display and app windows to test disconnection, page changes during a queued macro, and restart with a saved profile and navigation. [Recovery tests](test/deck-recovery.test.js)
