import { deflectFromCascade } from './paludarium-ecology.mjs';
import { coveRise, coveShape } from './habitat-cove.mjs';
import * as THREE from '../../node_modules/three/build/three.module.js';
import { createFoodSimulation } from './aquarium-feeding.mjs';
import { aquariumObstacles } from './aquarium-obstacles.mjs';
import { divingLedge, findHabitatSupport, furnitureSupports, holdsAnimal, sampleHabitatSupport, usesSupports } from './habitat-supports.mjs';
import { GESTURE_LENGTHS, SPECIES_GESTURES } from './habitat-gestures.mjs';
import { findWebSite, spokeAngle, WEB_RADIALS, WEB_SPINNERS } from './habitat-webs.mjs';
import { forestInvertebrates } from './habitat-invertebrates.mjs';
import { vivariumInsects } from './habitat-vivarium.mjs';
import { wallowRoute, wallowStep } from './habitat-wallow.mjs';
import { furnitureContact, offering } from './habitat-offers.mjs';
import { makeStepper, spreadCorrection, limitedTurn, easedSpeed, chooseAhead, declaredRest } from './motion-contract.mjs';
import { liveryFor } from './habitat-liveries.mjs';
import { alienEcology } from './habitat-alien-ecology.mjs';
import { desertLife } from './habitat-terrarium.mjs';
import { alienAttitude, alienBob, alienBrace, alienBrake, alienClimbShare, alienLanding, alienLaunch, alienPace, alienPlacing, alienRegains, alienRush, alienStep, alienTravel, alienTurnRate, alienTurnShare } from './habitat-alien-motion.mjs';

const { clamp, lerp } = THREE.MathUtils;
const TAU=Math.PI*2, GOLDEN_ANGLE=2.39996323;
const CELL=3.5, TICK=1/30;
const key=(x,z)=>x*65536+z;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const approach=(value,target,amount)=>value+clamp(target-value,-amount,amount);
const flights=new Set(['flutter','hover','soar']);
const nightAnimals=new Set(['gecko','snake','viper','rodent','salamander','newt','moth','firefly','scorpion','spider','orb']);
// Geckos that live by day, unlike the rest of their form: the giant day gecko and the electric blue day
// gecko bask and hunt in the sun and sleep in cover at night.
const DAY_GECKOS=new Set(['dayGecko','electricGecko']);
// Running off, a jackrabbit weaves from side to side in soft curves.
const ZIGZAG=new Set(['jackrabbit']);
// Sit-and-wait hunters that shoot out a tongue or raptorial legs at an insect passing in front of them.
const CATCHERS=new Set(['frog','toad','chameleon','mantis','gecko','salamander','wader']);
// Paludarium swimmers that stay on the bottom, and those that rise to the surface for air now and then.
const BOTTOM=new Set(['ribbedNewt','muskTurtle','stoneLoach','pandaCory','amano','beeShrimp']);
// Fish of the surface film: the medaka swims with its flat back just under the surface, at `level` of the
// water column (from its phase). Blocked there by a root or a log it dives only as deep as it must, the
// `dodge` depths in turn, instead of to the bottom; and its wake rings the surface only every `wake`
// seconds or so, not at every stroke, or a few of them would take all the ripples the pool can show. The
// lyretail killifish keeps the layer just below, its back a few hand's breadths under the surface.
const SURFACE_FISH={ ricefish:{ level:[.975,.993], dodge:[.62,.3,.08], wake:3.5 }, killifish:{ level:[.9,.95], dodge:[.62,.3,.08], wake:3.5 } };
// Bottom fish that search the gravel between short runs: every `bout` seconds on the bottom the panda cory
// stops for `root` seconds, tips nose down by `tilt` onto its chin, tail up, and works its snout and barbels
// in the gravel (the root gesture). Both spans are drawn from the clock and its phase.
const ROOTERS={ pandaCory:{ bout:[2.5,6], root:[1.6,3.2], tilt:.55 } };
// Bottom fish that lie on the gravel and move from stone to stone (BED_RESTERS): the stone loach goes on to a
// stone of the bed `reach` metres off, ahead of it rather than behind, at up to `dash` times its pace, pulls
// up beside it and lies there `rest` seconds (from the clock and its phase), its belly settled `settle` metres
// down onto the gravel and its body along the slope under it.
const BED_RESTERS={
  stoneLoach:{ reach:[1.6,4.8], dash:1.5, rest:[2.5,6], settle:.038 },
  ribbedNewt:{ reach:[1.2,5.2], dash:.78, rest:[2.5,5], settle:.006 },
};
// Newts that swim by pushes of a broad, flat tail and glide between them: `push` seconds of strokes at
// `drive` times the pace it would keep, then a glide of `glide` seconds (from the clock and its phase)
// coasting down towards `coast` times that pace, the tail held straight (the paddle-tail newt).
// Through a glide it slows (drag) times as hard as a walker easing off. Braking at a stop, its legs swing
// forward at brakeIn a second and back at brakeOut, and while it brakes it slows up to 1+stop times as hard.
const TAIL_GLIDERS={ paddletail:{ push:.6, glide:[.9,1.6], drive:1.4, coast:.2, drag:.35, brakeIn:5, brakeOut:1, stop:.8 } };
// Small fish that swim in short darts and hang in the water between them: a burst of quick strokes for `push`
// seconds, picking up speed `kick` times as fast as a steady swimmer, towards `drive` times its pace, then a
// glide of `glide` seconds (from the clock and its phase), body and tail held straight, slowing (drag) towards
// `coast` times its pace (the celestial pearl danio). Gone `apart` metres from the nearest of its kind (and
// no further than `sight`), it makes for a spot beside it, and on that way it darts again sooner, after
// glides `rejoin` times as long. The forktail rainbowfish swims the same way with longer, gentler pushes of
// its tail and glides on which it hangs, correcting its place with its pectoral fins (PECTORAL_STEERERS in
// the pose); it keeps no group. The lyretail killifish hangs still in the upper water and shoots off in a
// sudden dash, then stops short and hangs again.
const DARTERS={ pearlDanio:{ push:.3, glide:[.7,1.5], drive:1.7, coast:.2, drag:.5, kick:3.2, apart:3, sight:15, rejoin:.45 },
  rainbowfish:{ push:.55, glide:[.8,1.6], drive:1.45, coast:.3, drag:.45, kick:2.2 },
  killifish:{ push:.22, glide:[1.6,3.2], drive:2.3, coast:.13, drag:.7, kick:4 } };
// Fish that school (SCHOOLS): the chili rasbora keeps station in a tight little group behind the first of its
// kind, the leader, each at the slot of its rank: `slots` metres back along the leader's way, across it, and
// up or down a share of the water column. It steers for a point `ahead` metres beyond its slot along the
// leader's way and keeps the leader's speed, quicker (`catchUp` a second per metre) while its slot is ahead of
// it and slower while it is behind. When the leader turns among the stems the slots swing round with it, and
// the whole group turns, the fish on the outside of the turn swimming faster than those inside; turned right
// round, the group slows and lets the leader through to its head again. The leader keeps `level` of the water
// column, mid-water among the stems: low among the plants of the bottom the group was mostly out of sight.
const SCHOOLS={ mosquitoRasbora:{ level:[.4,.6], ahead:3.2, catchUp:.9, slots:[[1,.6,.04],[1,-.6,-.03],[1.8,0,.06],[2.5,.8,-.02],[2.5,-.8,.03],
  [3.2,.25,-.05],[3.3,-.45,.05],[4,.6,0],[4,-.5,-.04],[4.7,0,.03]] } };
const BREATHERS=new Set(['alpineNewt','paddletail','ribbedNewt','pandaCory','muskTurtle']);
// Breathers with an air break of their own: every `every` seconds or so instead of 26, holding the snout out at
// the surface for `gulp` seconds, nose up by `tilt`, as the newts do for 0.7 s. The musk turtle, a poor swimmer
// that keeps to the bottom, paddles up for air only now and then and breathes a little longer, hanging steeply
// under the surface: its high shell reaches the surface first, so only that tilt brings its snout out.
const AIR_BREAKS={ muskTurtle:{ every:70, gulp:1.4, tilt:.7 }, pandaCory:{ every:26, gulp:.22, tilt:.58 } };
// How far a surface swimmer floats under the water: the marsh frog with only its eyes out.
const FLOAT={ marshFrog:.86 };
// Warm spots of a species besides the basking slab, the butte and the cairn.
const BASK_TYPES={ waterDragon:['wetShelf'], waterSkink:['stepping'], paintedTurtle:['wetLog'], emeraldSwift:['lianaBridge'],
  redAgama:['mesa'], desertIguana:['sandArch'] };
// Animals that play dead at a touch beside them.
const PLAY_DEAD=new Set(['blueBeetle','grassSnake']);
// The places a species keeps going back to, beside which it lingers a moment: the alien grazers and
// trilobites at the sulphur vents and the lichen shelves, the orbs over the vents and around the ion
// geode, the blooms on the metal relics, the tapir at its wallow, the macaws at the clay lick, the
// toucans and the agouti at the cocoa pods.
const HAUNTS={ sulphurGrazer:['ventStack'], magmaTrilobe:['ventStack'], carbonOrb:['ventStack'], cinderback:['impact'],
  amethystOrb:['ionGeode','crystalField'], copperBloom:['signalRelic','ringWreck'], crystalStalker:['crystalField'],
  jadeTrilobe:['lichenShelf'], amberStilt:['lichenShelf'], shieldGrazer:['lichenShelf'], mossHopper:['lichenShelf'],
  saltSpire:['fault'], turretWalker:['relay'], shaleRibbon:['ringWreck','fault'], iceStilt:['basaltSpire'],
  ribbonWorm:['ventStack','impact','fault'], coralRibbon:['impact','fault'], cinderRibbon:['impact','ventStack'],
  pulseHopper:['meteor','impact'], plasmaHopper:['crystalField','meteor'], crownback:['eggCluster','lichenShelf'],
  nightStalker:['meteor','ribSpine'], acidStalker:['ventStack'], mirrorTrilobe:['ionGeode'],
  // Terrarium: the spiny agama in the talus and by the cairn, the red-headed agama on the butte, the
  // desert iguana at the arch, the whiptail along the mesquite, the king snake among the scree and under
  // the arch, gerbil and kangaroo rat at the pebble nest and the burrow, the finch at the nest and the
  // water bowl, the wheatear on the high stones.
  spinyAgama:['talus','roadstone'], redAgama:['mesa'], desertIguana:['sandArch'], whiptail:['brushwood'],
  kingSnake:['talus','sandArch'], gerbil:['sandNest','burrow'], kangarooRat:['burrow','sandNest'], finch:['sandNest','clayBowl'],
  wheatear:['roadstone','mesa'],
  // Vivarium: the blue poison frog at the spring bowl, the corn snake at the coconut hide and the cave,
  // the giant millipede in the leaf litter.
  blueDart:['springBowl'], cornSnake:['cocoHide','limestoneCave'], giantMillipede:['leafLitter'],
  // Paludarium swimmers: the paddle-tailed newt holds by the spring, the amano shrimp grazes the stones and
  // the sunken log, the bee shrimp and the panda cory root by the shell bank, the loach keeps to the stones.
  paddletail:['spring'], amano:['riverStones','wetLog'], beeShrimp:['shellBank'], pandaCory:['shellBank'], stoneLoach:['riverStones'],
  lowlandTapir:['tapirPool'], scarletMacaw:['clayLick'], blueMacaw:['clayLick'], eclectus:['clayLick'], sunConure:['clayLick'],
  toco:['cocoaPods'], keelToucan:['cocoaPods'], aracari:['cocoaPods'], agouti:['cocoaPods','riverCache'],
  greenIguana:['overhang','tapirPool'], blueMorpho:['cocoaPods','clayLick'], owlButterfly:['cocoaPods'] };
// The alien stalkers dash at hoppers and trilobites, and the violet kite dives at the hoppers; the prey
// always gets away and nobody touches.
const PREY_FORMS=new Set(['hopper','trilobe']);
// The horned frog lunges from its ambush at small crawlers, and the regal jumping spider leaps at them;
// the fennec, after listening, leaps on a locust or a beetle in the sand.
const POUNCE_PREY={ hornedFrog:new Set(['cricket','beetle','ant','millipede']), regalJumping:new Set(['cricket','beetle','ant']),
  fennec:new Set(['cricket','beetle']),
  // The acid stalker goes for hoppers, quick enough to jink aside from it so that it rushes after them again.
  acidStalker:new Set(['hopper']) };
// How walkers get on and off branches, per habitat. `rise`: how high above the floor the end of a branch
// may be for an animal on the ground to step up onto it; the vivarium's landscape tree holds branches 2.6
// to 4.2 m up with no trunk to climb, and a snail or a frog would rise to them through the air. `hold`: how
// far it walks on at the height of a branch before stepping down, in half body lengths: its fore half over
// the end, the body tips down through the twigs and leaves, instead of walking on in the air until its whole
// body is clear of them. `paced`: it steps down at a speed in proportion to its own pace, so a snail creeps
// down instead of dropping.
// `solid`: it crosses from one branch to another only where the way between them is clear of the wood.
const CLIMBING={ vivarium:{ rise:.9, hold:1, paced:true, solid:true } };
// Supports whose end runs into something solid in the other habitats: the kapok's buttress roots rise into
// its trunk. A climber stops short of it as in the vivarium (endRoom); walking up to the very top end of a
// root, the green iguana put its head into the bark, and the Hercules beetle its horn and then its whole body.
const END_ROOM_PIECES={ rainforest:new Set(['buttress']) };
const MOUNT_RISE=Object.fromEntries(Object.entries(CLIMBING).map(([habitat,rule])=>[habitat,rule.rise]));
// In the paludarium an animal gets onto a stone, and off it, only where its top stands no higher than this
// above the ground or the water, a frog no higher than it leaps: not up the waterfall's tall stone.
const BANK_RISE=1.6, BANK_LEAP=2.5;
// The ways off a stone on the bank an animal looks for: straight on, aslant, to either side, or back aslant.
const BANK_TURNS=[0,.78,-.78,1.57,-1.57,2.36,-2.36];
// How far aslant of its body an animal of the bank may step before its body turns that way (radians).
const BANK_ASLANT=.4;
// Habitats where a walker goes up and down the flank of a rock between the ground beside it and the end of
// the support, over the whole way, instead of stepping up at the edge of the way and walking on at the
// height of the top: the terrarium's rocks and the slab are domed and low at their edges, and a gecko
// hung in the air above them for a metre and more.
const RAMPS={ terrarium:true };
// Climbers too long to step up onto the wood at once, in any habitat: they go up it head first over the way
// from where the head meets the wood to the end of the support, and come down it the same way (woodRamp), as
// on the terrarium's wood. The giant millipede stepped up a body length out from the end of the vivarium's
// moss log and walked to it through the air at the height of the log.
const WOOD_RAMPS=new Set(['giantMillipede','redClawCrab','greenHeron']);
// Small walkers that go up and down the terrarium's rocks on the stone itself, as the animals of the
// paludarium's bank do its stones (onRock): on the ramp spread over the way from the ground beside a rock,
// the blue death-feigning beetle pushed its fore half into the steep foot of the flank, its legs in the air.
const ROCK_HUGGERS=new Set(['blueBeetle']);
// Hoppers whose step cycle runs on past the touchdown (animation style 11, the poison frogs): the flight
// takes four fifths of the cycle and the landing the last fifth, LANDING seconds in which the forelegs take
// the weight, the body dips and the legs gather under it.
const LANDER=11, LANDING_SHARE=.8, LANDING=.18;
// Hoppers that crouch over their long hind legs to load them before each jump (animation style 25, the
// crickets): a jump goes only once they are loaded, LOADING seconds after it means to go on, and the body
// sinks into each landing and comes up again over LOADER_LANDING seconds.
const LOADER=25, LOADING=.2, LOADER_LANDING=.24;
// Snakes that move like a concertina (animation style 15, the green python and the emerald tree boa): the
// bends of the rear half grip while the head reaches forward, then the rear is drawn in. Slower than a
// gliding snake, by the share given; its wave advances with the ground it covers on a branch as on the floor.
const CONCERTINA=15, CONCERTINA_PACE={ greenPython:.55, treeBoa:.55 };
// Seconds a climber lies at the end of its branch before it turns back, where it is not the usual 1.2: the
// green python and the emerald tree boa lie a while in the bends that hold them, and the chuckwalla basks a
// while on its rock, and the jungle nymph feels for another twig.
const BRANCH_REST={ greenPython:4.5, treeBoa:4.5, chuckwalla:8, jungleNymph:3.4 };
// Climbers that, at the end of their branch, feel for another twig with their forelegs before they turn
// back or step across (the reach gesture): the jungle nymph.
const REACHERS=new Set(['jungleNymph']);
// Climbers that wait in ambush at the end of their branch coiled up, as long as the coil gesture lasts, before
// they crawl on and coil again: the eyelash viper.
const COILERS=new Set(['eyelashViper']);
// The emerald tree boa lies there facing out, its head reaching for another branch while its bends hold on,
// and turns round only when it gives up, with the seconds given of its rest left to draw its head back in.
// The jungle nymph faces out the same way while its forelegs feel for a twig.
const BRANCH_SEARCH={ treeBoa:.9, jungleNymph:.9 };
// Hoppers with a rhythm of their own: the bumblebee poison frog goes in short broken runs, a few small hops
// and then a longer stop. `length` scales each hop, `run` is how many hops come between two stops, `stop`
// how long a stop lasts, in seconds.
const HOP_RHYTHM={ bumblebeeDart:{ length:.6, run:[2,4], stop:[.55,1.3] },
  yellowWagtail:{ length:.62, run:[4,9], stop:[.7,1.8] } };
// A wagtail walks and runs rather than hopping: each of its hops is one step (`step` seconds, for a scale of
// 1), low (its body rises `lift`), taken straight after the one before through a run of HOP_RHYTHM, the feet
// set down in turn by the pose (style 20). It takes a short flight after `flights` times as many hops as
// another ground bird.
const STEPPERS={ yellowWagtail:{ step:.17, lift:.006, flights:5 } };
// Hoppers that now and then leap up from the floor onto the low end of a root or a branch close by, hop along
// it and sit there, then leap down again: the vivarium's blue poison frog. `every` is about how many seconds
// pass between two tries, `rise` the most it leaps up (m), `stay` about how long it stays up there (s).
// The terrarium's zebra finch, a ground bird, flies up the same way onto the top of a stone (`kind`): its
// wings open for the short flight, and it brakes onto the stone with its feet swung forward to grasp it
// (`flies`), where it hopped about the ground and never perched.
const ROOT_HOPPERS={ blueDart:{ every:14, rise:.95, stay:9 }, finch:{ every:18, rise:1.6, stay:8, kind:'rock', flies:true } };
// The shapes a bird among them tries for its flight up, most direct first: how late it crosses (the
// easing of its horizontal share, flightPoint) and how much higher than its usual arc it flies (m).
const FLIGHT_SHAPES=[[1,0],[1.6,0],[2.4,0],[1.6,.15],[2.4,.15],[2.4,.3],[3.2,.3],[3.2,.5]];
// How far from the stone at most it takes off (m).
const FLIGHT_REACH=2.2;
// Where a root hopper looks for a spot on the floor to leap down to: how far, and how far round from the way
// it faces, either side.
const LEAP_OFF_SPOTS=[[.7,0],[.75,.6],[.85,1.2],[.8,1.9],[.8,Math.PI],[1.2,0],[1.2,.8],[1.3,1.6],[1.3,Math.PI],[1.6,.4],[1.6,1.2]];
// A bird flies down, and may have to from further out: it flew up onto a broad stone from as far off.
const FLIER_OFF_SPOTS=[...LEAP_OFF_SPOTS,[2,0],[2,.8],[2,1.6],[2,2.4],[2,Math.PI],[2.4,.4],[2.4,1.2],[2.4,2]];
// Walkers with a rhythm of their own between their pauses on the way: `bout` is how long they walk, `pause`
// how long they stop, in seconds. The heavy tomato frog shuffles a short way and sits again.
// The agouti trots a few metres and stops to listen, longer than most. The western banded gecko goes in a
// few deliberate steps at a time across open ground, pausing between them. The fennec walks a little way
// and stops to listen for prey in the sand, its ears turning one after the other (`listens`: the share of
// these pauses given to the listen gesture; at the others it does what it does at any rest).
const WALK_RHYTHM={ tomatoFrog:{ bout:[.9,2.2], pause:[.9,2.4] }, agouti:{ bout:[2.5,6], pause:[1.6,3] },
  bandedGecko:{ bout:[.6,1.5], pause:[.4,1] }, fennec:{ bout:[3,7], pause:[3,4.2], listens:.7 } };
// Animals that, having stood listening, often bolt at the end of the pause into the undergrowth a few
// metres off, as an agouti does, and lie there a moment.
const BOLTERS=new Set(['agouti']);
// Animals larger than the furniture they visit, which stop beside it rather than at a spot inside it, and
// how far their head reaches in over its edge when it is water they drink from (m): the tapir's head is
// carried well above the rim of its wallow.
const FIT_BESIDE={ lowlandTapir:.3, redFoot:.18 };
// Walkers that shift their weight slowly from one grip to the next: the body all but stops each time a pair
// of feet takes hold, twice a step cycle, and goes on between. The value is the share of its pace left at
// the slowest moment; the carpet chameleon hesitates more than the panther. The walking leaf goes the same
// way, in surges that all but stop with each pair of steps, like a leaf rocked by the wind, and so does the
// rainforest's giant walking stick, rocking along its twig.
const HESITANT={ pantherChameleon:.42, carpetChameleon:.3, leafInsect:.35, twigInsect:.35 };
// Walkers whose hips settle and whose short tail swings to rest when they halt after a walk (the settle
// gesture): the knob-tailed gecko.
const SETTLERS=new Set(['knobtail']);
// Walkers that raise their chest on their forelegs just before they set off after a rest (the lift
// gesture): the bearded dragon.
const LIFTERS=new Set(['beardedDragon']);
// Walkers that brace against the slope when they brake to a halt facing down it (the brace gesture): the
// spiny agama, on the scree and the slopes of its rocks.
const BRACERS=new Set(['spinyAgama']);
// Waders that stop at the water's edge and lift the leading foot before they step in (the probe gesture):
// the egret.
const WATER_PROBERS=new Set(['egret']);
// Lizards that curl their tail up over the back at a sprint: the zebra-tailed lizard.
const TAIL_CURLERS=new Set(['zebraTail']);
// The pace of a hesitant walker at this moment of its step cycle. The slow moment is kept short: as its
// steps follow the ground it covers, the slower it goes the longer it would linger there.
// Walkers that nose along slowly and end each bout of walking with a short dash before they stop: the
// gerbil. `slow` and `dash` scale its pace, and the dash takes the last seconds of the bout, `length`
// from its phase, so the habitat's dice are left as they were.
const SCAMPERS={ gerbil:{ slow:.5, dash:2, length:[.5,.9] } };
const scamper=(a)=>{
  const s=SCAMPERS[a.info.id];
  if(!s || a.onSupport || a.rest>0 || ['escape','retreat','bolt'].includes(a.intent)) return 1;
  return a.bout<lerp(s.length[0],s.length[1],a.phase/TAU) ? s.dash : s.slow;
};
const hesitation=(a)=>HESITANT[a.info.id]===undefined ? 1 : lerp(HESITANT[a.info.id],1,THREE.MathUtils.smoothstep(Math.abs(Math.sin(a.beat)),0,.45));
// Hunters that leap on their prey in one arc instead of dashing: height of the arc, and its growth with
// the distance.
// The horned frog lunges from its ambush in one low, short arc, at a prey that has come close.
const LEAPERS={ regalJumping:[.18,.08], fennec:[.3,.1], hornedFrog:[.07,.05] };
// How far off a prey may be for the hunter to go for it, where it is nearer than the usual three metres.
const POUNCE_REACH={ hornedFrog:1.7 };
// Leapers that first turn to face their prey and hold still, taking aim, for so many seconds: the regal
// jumping spider.
const LEAP_AIM={ regalJumping:.5 };
// Species that live in groups and seek each other's company: monkeys, conures, aracari, finches, gerbils.
const GREGARIOUS=new Set(['marmoset','tamarin','squirrelMonkey','sunConure','aracari','finch','gerbil','harvesterAnt','weaverAnt','leafcutter']);
// Beetles that now and then fly a short way, wing cases up, instead of walking on.
const BEETLE_FLIGHTS=new Set(['sunBeetle','flowerChafer','rainbowStag','jewelBeetle','reedBeetle','scarab']);
// Butterflies that fly in bursts of beats with short glides between, wings held out: `rate` is how fast the
// bursts come round (radians a second of their pulse), and `sink` how far it settles through a glide (m),
// regained by the next burst. The glasswing drifts on its clear wings; the blue morpho, as in the
// understory, beats in bursts of a few strokes and sails on outspread wings between them, sinking a little
// and bobbing back up, which is its bouncing flight.
const FLAP_GLIDE={ paperKite:{rate:1.55,sink:.05},glasswing:{ rate:3.1 }, blueMorpho:{ rate:2.6, sink:.07 },
  peacock:{ rate:2.85, sink:.05 }, demoiselle:{ rate:4.2 } };
// Butterflies with broad, heavy wings, whose beats carry the body with them: `cadence` is the share of the
// form's beat they keep (slow, deep strokes), `heave` how far each stroke lifts and drops the body (m):
// thrust up through the downstroke, it is lowest halfway down and highest halfway up; and `rock` how far
// it pitches with the beat (rad, a.rock, shown by the fauna), nose up through the downstroke and down
// through the upstroke, as the wings' inertia swings it about them.
const BROAD_WINGS={ birdwing:{ cadence:.72, heave:.05, rock:.22 } };
// Climbers that leap across to the next branch instead of stepping over: first they turn to it and crouch
// for `prep` seconds, `crouch` lower, then they leap at `speed` times their pace in an arc `arc` high (a
// little higher the longer the gap). The crested gecko jumps from branch to branch, and so does the squirrel
// monkey, which crossed from one stretch of liana to the next at a stroll: it holds its tail out behind for
// balance through the leap (`tail`, a gesture).
const BRANCH_LEAPERS={ crestedGecko:{ prep:.7, crouch:.05, speed:2.4, arc:.22 },
  squirrelMonkey:{ prep:.4, crouch:.06, speed:2.6, arc:.2, tail:'balance' },
  greenKatydid:{ prep:.34, crouch:.032, speed:2.25, arc:.32 },
  splendidLeaf:{ prep:.52, crouch:.046, speed:2.15, arc:.23 } };
// Tree frogs, the glass frog and the reed frog cling upright to tall stems: reeds, papyrus, bromeliad
// and banana leaves. Geckos with adhesive toe pads, the green anole, the pinktoe tarantula and the
// tree-living snails go up and down them too, as they do on bamboo, banana and tree trunks in the wild; no
// animal climbs the front glass.
const STEM_CLIMBERS=new Set(['milkFrog','redEye','glassFrog','reedFrog','amberSnail','reedBeetle',
  'dayGecko','electricGecko','crestedGecko','leafGecko','greenAnole','pinkToe','forestSnail','cubanSnail','tokay','treeSnail','jungleMantis',
  'splendidLeaf']);
// Stem climbers that live up on stems and trunks and are seldom long on the floor, unlike the usual search
// every 35 s within 6 m and the 30 s on the floor after coming down: the vivarium's geckos, the anole and the
// pinktoe look again for a stem `search` seconds after a search that found none, `down` seconds after coming down,
// within `reach` metres (each a little later, by its phase).
const STEM_HABITS={ dayGecko:{ search:5, down:8, reach:10 }, electricGecko:{ search:5, down:8, reach:10 },
  crestedGecko:{ search:6, down:10, reach:10 }, leafGecko:{ search:6, down:10, reach:10 }, greenAnole:{ search:6, down:10, reach:10 },
  pinkToe:{ search:8, down:14, reach:8 },
  jungleMantis:{search:5,down:9,reach:12,host:'ginger'},
  splendidLeaf:{search:5,down:9,reach:12,host:'banana',leaf:true},
  treeSnail:{search:6,down:14,reach:10,host:'banana',leaf:true},
  // The emerald glass frog lives on broad leaves over streams: it would rather climb to a leaf it can sit on
  // (a plant's pad) than up a reed, and goes onto it (see stemStep).
  glassFrog:{ search:6, down:12, reach:16, leaf:true },
  // The reed frog lives on the reeds of the bank's openings, between the boulders.
  reedFrog:{ search:8, down:16, reach:12 },
  amberSnail:{ search:6, down:15, reach:5, cane:true }, reedBeetle:{ search:5, down:12, reach:9, cane:true } };
// Turtles that haul out onto the paludarium's basking log in the day (see logStep), every `every` seconds or so,
// and bask there twice `bask` seconds, shifting a little along the log in between.
const LOG_BASKERS={ paintedTurtle:{ every:70, bask:9 } };
// The share of its swimming pace at which an animal of the water walks once out on the bank, by form (others
// keep 0.46). A pond turtle comes out slowly, a deliberate step at a time under its heavy shell, nearer a
// step a second than the hurried patter of its swimming pace.
const ASHORE_PACE={ turtle:.3 };
// The share of its swimming pace at which a turtle walks on the bottom, its feet bearing what little it weighs
// in the water; others walk the bottom at their swimming pace. At its full pace a musk turtle pattered along
// the bottom of the channel at two steps a second.
const BOTTOM_PACE={ turtle:.45 };
// How fast an animal of the water goes, as a share of its swimming pace, from how deep it is in the water and how
// far its legs paddle rather than bear it.
function amphibiousPace(a) {
  const under=BOTTOM_PACE[a.info.form], walk=lerp(ASHORE_PACE[a.info.form] ?? .46,under ?? 1,a.immersion);
  if(a.info.id==='ribbedNewt' && !a.breathing && !a.afraid) return .72*walk;
  return under===undefined ? walk : lerp(walk,1,a.paddle ?? a.immersion);
}
// The vivarium's snails, which come off a stem creeping on the way they face (see stemStep) and glide on
// over the roots that wedge them (see step), and the rainforest's tree snail.
const CREEP_OFF=new Set(['cubanSnail','forestSnail','treeSnail','amberSnail']);
// A snail's foot lies flat on the wood it glides on, however steep: the tree snail on the kapok's buttress
// roots, which rise at up to 65 degrees, tilted at most 46 degrees like the other climbers, and the tail of
// its foot stood off the root in the air while its head sank into the bark.
const FLUSH_SOLES=new Set(['treeSnail']);
// The painted reed frog, after its look round from the top of a reed, more often leaps off than climbs
// down: it turns aside on the stem and grips it, crouched, hind legs folded, then springs clear.
const STEM_LEAPERS=new Set(['reedFrog']);
// Where it may leap to from the top of its reed, the nearest and most to the front first: turned aside from
// facing the viewer, and how far. A reed among plants and stones needs the farther and wider ones.
const LEAP_SPOTS=[[.9,1.9],[-.9,1.9],[1.3,1.5],[-1.3,1.5],[.9,1.2],[-.9,1.2],
  [.6,2.4],[-.6,2.4],[.3,2.2],[-.3,2.2],[1.2,2.4],[-1.2,2.4],[.6,2.9],[-.6,2.9],[1.6,1.9],[-1.6,1.9]];
// A frog leaping down off a rock or a reed takes off about 40° up (the rise over the run) and never moves
// faster than LEAP_SPEED m/s, so across at most LEAP_RUN. LEAP_STRETCH is the point of its step cycle where
// the hind legs are straightest: the hop pose in habitat-fauna.mjs stretches them by sin(π·1.7·cycle),
// fullest at 1/3.4 of the cycle.
const LEAP_SLOPE=.84, LEAP_SPEED=5.2, LEAP_RUN=LEAP_SPEED/Math.hypot(1,LEAP_SLOPE), LEAP_STRETCH=1/3.4;
// Where an animal on a rock may go into the water, nearest first: how far off, and how far turned aside from
// heading straight for the channel (to the side its phase picks). A frog leaps off aslant where it can: its
// push and its arc then show across the view, where a leap straight at the viewer only grows and drops.
const DIVE_SPOTS=[[1.4,0],[1.9,0],[2.4,0],[2.9,0],[3.4,0],[1.9,.45],[1.9,-.45],[2.9,.45],[2.9,-.45],[3.4,.6],[3.4,-.6]];
const LEAP_DIVE_SPOTS=[[1.4,.8],[1.9,.8],[2.4,.75],[1.4,-.8],[1.9,-.8],[2.4,-.75],...DIVE_SPOTS];
// The emperor dragonfly patrols the water in one continuous flight.
const PATROL=new Set(['emperorDragonfly']);
// Desert animals that wait in ambush half buried in the sand.
// In the vivarium the tomato frog, the horned frog and the tiger salamander settle half into the leaf litter.
const BURIERS=new Set(['sandSkink','sandBoa','hornedViper','sidewinder','knobtail','tomatoFrog','hornedFrog','tigerSalamander','duneTrilobe']);
// The Kenyan sand boa moves just under the surface, its back and head showing: the share of its ambush
// depth it keeps while it travels, instead of coming all the way up.
const SAND_COVER={ sandBoa:.6 };
// The sand skink dives into the sand head first and comes up head first: its body tilts nose down as it
// sinks and nose up as it comes out, instead of sinking and rising level.
const SAND_DIVERS=new Set(['sandSkink']);
// Snakes that turn along a wider arc than the usual third of their length, by the factor given: the rosy
// boa crawls slowly round in broad curves, its whole length lying on the ground along them.
const SNAKE_ARC={ rosyBoa:1.7 };
// How fast a high-domed tortoise turns, in radians a second, instead of the 1.5 other tortoises may: its
// heavy shell swings round slowly and level about its middle as the feet push it round a step at a time,
// rather than whipping round in a second.
const TORTOISE_TURN={ starTortoise:.6 };
// Crawling serpent bodies that lie along the way they came, as a snake's body follows the path its head
// traced, per habitat: the alien ribbon worms, the rainforest's rainbow boa, the terrarium's kingsnake,
// which goes round a stone with its hind part too, and the vivarium's corn snake, whose wave wraps round
// the roots on the floor, and the paludarium's ribbon snake and grass snake, which turn along the reeds at
// the water's edge with their whole length instead of swinging round their middle. The pose bends their tail
// along the curvature they travelled (habitat-fauna.mjs), and their crawling wave holds where it presses.
export const TRAIL_BODIES={ alien:(info)=>info.form==='ribbon', rainforest:(info)=>info.id==='rainbowBoa',
  terrarium:(info)=>info.id==='kingSnake', vivarium:(info)=>info.id==='cornSnake', paludarium:(info)=>info.form==='snake' };
// Grazers besides the tortoises: the desert iguana and the chuckwalla crop flowers and leaves, the locust grass.
const CROPPERS=new Set(['desertIguana','chuckwalla','desertLocust','shieldGrazer','crownback','sulphurGrazer','cinderback']);
// Where a species takes cover besides the usual dens: crevices in the slab, the talus and the butte.
const DEN_TYPES={ chuckwalla:['talus','mesa'], rockScorpion:['sunShelf','talus','mesa'], desertHairy:['sunShelf'],
  pancakeTortoise:['sunShelf','talus'], jackrabbit:['mesa','brushwood'], helmetGecko:['sunShelf','ribCage'],
  fireSalamander:['mossLog'], fireSkink:['leafLitter','seedCapsules'], emperor:['mossLog','limestoneCave'],
  tomatoFrog:['leafLitter'], giantMillipede:['leafLitter'], cornSnake:['cocoHide','limestoneCave'],
  tigerSalamander:['leafLitter'], hornedFrog:['leafLitter'],
  spottedSalamander:['wetLog'], crocSkink:['mudHollow','mangrove'], vampireCrab:['mudHollow'] };
// Rock-sitters that wedge themselves into a crevice for the night, when tired out or afraid, instead of
// climbing or grazing on: the pancake tortoise, which by day clambers over the stones, comes down at the
// next end of its rock and makes for the slab or the talus as soon as it wants its den. The flat rock
// scorpion, which hunts by night, creeps pressed flat under the slab, into the talus or the butte by day.
const CREVICE_SLEEPERS=new Set(['pancakeTortoise','rockScorpion']);
// Hovering insects besides the butterflies and moths that come down onto the plant they visit and grip a
// leaf there for a while: the vivarium's Japanese firefly, which flashes from the leaves as in the wild.
const LEAF_SETTLERS=new Set(['lanternFirefly','wetlandFirefly']);
// Forms that hold still and answer a touch beside them with their own gesture: a tortoise draws its
// head in, a snake raises its head, a scorpion lifts its tail, a spider taps its palps.
const TOUCH_GESTURES=new Set(['tortoise','snake','viper','scorpion','spider','mantis','chameleon','millipede','toad','stick','spire','ribbon']);
// Lizards that run reared up on their hind legs at a sprint.
const BIPEDS=new Set(['basilisk','zebraTail','collaredLizard']);
// Rainforest birds that settle on branches, buttresses and lianas. Each time it comes in to perch, a bird
// picks a free one it can glide onto from open air, flies to the start of that glide and comes in on it;
// it leaves the way it came. In a crown of branches it could otherwise circle a perch for minutes.
const CANOPY_PERCHERS=new Set(['scarletMacaw','blueMacaw','eclectus','sunConure','toco','keelToucan','aracari','cotinga']);
const MACAWS=new Set(['scarletMacaw','blueMacaw']);
const FRUIT_TREES=new Set(['banana','heliconia']);
const NECTAR=new Set(['ginger','heliconia','violetOrchid','vriesea']);
// The green iguana climbs only what it can step onto from the ground and come down from on foot, the
// buttress roots and low boughs (SPECIES_MOUNT_RISE, the most an end of the support may stand above the
// floor): the rainforest has no way down a trunk, and from a crown it would sink to the ground through the
// air. It takes only a support the panel sees it on, not one inside a crown of leaves (CLIMB_IN_SIGHT). The
// buttress roots end well above the ground: it climbs down off the end head first, over the run of
// STEP_DOWN (m), as it went up, instead of walking out over the edge at their height and sinking. The
// tokay keeps to the same: it went up to the branches of the crowns and came down from them through the air;
// it climbs the stems for height, and comes down off a root's end more steeply, on its toe pads. The
// emerald tree boa, which never climbed (no branch was one and a half of its lengths), now lies in bends on
// a branch as the green python does, and keeps to the roots and the lianas for the same reasons. So do the
// marmoset, the tamarin and the squirrel monkey, on the lianas that hang within their reach: they started in
// the crowns and sank from them, and off a liana they ran on in the air at its height for a metre before
// sinking; they now drop off the end onto their hands over a short run. The marmoset sprang up onto the
// buttress roots' ends, two metres up, in a third of a second. The emerald tree snail started on a branch of
// a crown seven metres up and came down from it through the air for twenty seconds; it keeps to the roots,
// the lianas and the stems too, and glides down off a root's end on its foot. So does the giant walking stick,
// on the roots and the lianas, and the Hercules beetle.
const SPECIES_MOUNT_RISE={ greenIguana:1.9, tokay:1.9, treeBoa:1.9, marmoset:1.4, tamarin:1.4, squirrelMonkey:1.4, treeSnail:1.9,
    twigInsect:1.9, hercules:1.9 },
  CLIMB_IN_SIGHT=new Set(['greenIguana','tokay','treeBoa','marmoset','tamarin','squirrelMonkey','treeSnail','twigInsect','hercules']),
  STEP_DOWN={ greenIguana:.4, tokay:.25, treeBoa:.4, marmoset:.3, tamarin:.35, squirrelMonkey:.35, treeSnail:.35, twigInsect:.35,
    hercules:.3 };
// How each of them uses its perches: seconds on the wing before it comes in again and seconds on the branch
// (a least and a spread over the individuals), how far off it looks for the next one, and how much it
// prefers a high one. The sun conure and the aracari flit from branch to branch close by, the cotinga sits
// high in the crowns, macaws and toucans fly further about between longer stays. Short of the twelve
// seconds after which a still animal would look stuck.
const PERCH_HABITS={
  sunConure:{ roam:[1.5,2], stay:[3.5,3], reach:6, high:0 },
  aracari:{ roam:[2,2.5], stay:[4,3], reach:6.5, high:0 },
  cotinga:{ roam:[4,4], stay:[6,2.5], reach:11, high:1.4 },
};
const PERCH_HABIT={ roam:[5,7.5], stay:[5,3], reach:11, high:0 };
// Where the panel looks from in the land habitats (habitat-scene), for whether a perch can be seen.
const PANEL_EYE=new THREE.Vector3(0,4.8,17.5);
// Settled on its branch, the keel-billed toucan and the aracari hop along it, and the eclectus sidles
// along it a few steps, changing its grip.
const PERCH_MOVES={ keelToucan:'hop', aracari:'hop', eclectus:'sidle' };
// Hummingbirds feed hovering with the bill at the flower. The long-billed hermit, whose bill reaches deep
// into a heliconia, feeds a little longer and backs out of the flower before it turns away: `feed` adds to
// its stay (seconds), and it backs off `back` metres in `time` seconds, its body more upright and its tail
// spread, as hummingbirds do flying backwards.
// The white-lined sphinx moth feeds the same way at night: it hovers before the bloom with its body held
// up for a few seconds, its long tongue in the flower, and backs away from it before it flies on.
const FLOWER_VISITS={ hermitHummer:{ feed:.8, back:.42, time:.9 }, sphinxMoth:{ feed:2.4, back:.3, time:.8 } };
// How far a hovering hummingbird holds its body up, nose high, with its wings beating in a level plane
// (radians). Gathering speed it tips forward until it flies with its body level and its stroke tilted
// forward, which drives it on; the shader tilts the stroke plane against the body by the same angle.
export const HOVER_TILT=.4;
// Forward speed, cadence at cruising speed, flying height, vertical motion.
const gaits={
  walk:[.49,4.6,0,.020],amble:[.24,2.7,0,.012],scurry:[.81,8,0,.020],
  hop:[.51,3.8,0,.35],slither:[.49,4.4,0,.009],creep:[.11,1.9,0,.004],
  flutter:[.84,8.4,2.3,.39],hover:[.69,13.4,2.9,.20],soar:[1.34,4.9,3.55,.37],
  wade:[.30,3.2,0,.014],swim:[.64,4.4,0,.078],
};
const turns=[.38,.74,1.10,1.48,1.88,2.32,2.72];
// Distance between successive contacts of the same foot, in unscaled model units.
const strides = { gecko:.40, agama:.53, lizard:.43, iguana:.53, tortoise:.27,
  rodent:.37, fox:.73, ant:.24, beetle:.28, mantis:.38, stick:.46,
  scorpion:.29, spider:.43, millipede:.19, chameleon:.37, salamander:.39,
  wader:.52, crab:.32, turtle:.32, newt:.37, monkey:.57, tapir:.64, strider:.96, spire:.63, grazer:.42,
  stalker:.49, trilobe:.21 };
// Species that step unlike the rest of their form: the vivarium's tree frogs and toads walk instead of
// hopping, in short steps (toads the shortest), and their feet keep pace with the ground they cover.
// The harlequin walks between roots. Its outside feet also step around
// tight bends when it turns towards cover after a disturbance.
const speciesStrides = { milkFrog:.34, redEye:.34, harlequinFrog:.34, tomatoFrog:.30, hornedFrog:.30 };
// Angular cadence at scene scale. The smallest wings use a reduced visible
// frequency so the stroke remains legible at the panel's 30 Hz Eco cadence.
const wingCadence = { bird:18, parrot:11, toucan:13, hummingbird:48, kingfisher:22,
  dragonfly:39, firefly:30, butterfly:16, moth:26, sail:5.3, orb:2.6, petal:7.8 };
const watchful=new Set(['viper','chameleon','mantis','spider','wader','toad','scorpion','stalker']);
// Small, nervous animals bolt from a touch that lands right beside them; the rest come to look.
const skittish=new Set(['lizard','gecko','agama','salamander','rodent','hare','frog','cricket','bird','kingfisher',
  'hummingbird','butterfly','moth','dragonfly','newt','shrimp','fish','hopper','petal']);
// The rests that meet a need: drinking, sleeping or sheltering in a den, basking.
const NEED_RESTS=new Set(['drink','den','shelter','bask']);
const MEALS=new Set(['graze','fruit','fallen fruit','crop']);

function sceneryIndex(fixed,nodes) {
  const terrain=aquariumObstacles(),matrices=nodes.map(()=>new THREE.Matrix4());
  for(const mesh of fixed) terrain.add(mesh);
  // Each piece of furniture on its own, built when first asked for and again after it moves.
  let furniture, pieces=new Map();
  const piece=node=>{
    let own=pieces.get(node);
    if(!own) {
      own=aquariumObstacles();
      node.traverse(part=>{if(part.isMesh && part.userData.solidHabitatPart!==false) own.add(part);});
      pieces.set(node,own);
    }
    return own;
  };
  return {
    refresh() {
      let changed=!furniture;
      for(let i=0;i<nodes.length;i++) {
        const node=nodes[i];
        node.updateWorldMatrix(true,false);
        if(!matrices[i].equals(node.matrixWorld)) changed=true;
        matrices[i].copy(node.matrixWorld);
      }
      if(!changed) return false;
      furniture=aquariumObstacles(); pieces=new Map();
      for(const node of nodes) node.traverse(part=>{if(part.isMesh && part.userData.solidHabitatPart!==false) furniture.add(part);});
      return true;
    },
    furnitureClear(from,to,rx,ry,rz) {return furniture.clear(from,to,rx,ry,rz);},
    // Clear of all the furniture but one piece.
    furnitureClearBut(node,from,to,rx,ry,rz) {
      if(furniture.clear(from,to,rx,ry,rz)) return true;
      for(const other of nodes) if(other!==node && !piece(other).clear(from,to,rx,ry,rz)) return false;
      return true;
    },
    clearance(from,to,rx,ry,rz) {
      return Math.min(terrain.clearance(from,to,rx,ry,rz),furniture.clearance(from,to,rx,ry,rz));
    },
    clear(from,to,rx,ry,rz) {
      return terrain.clear(from,to,rx,ry,rz) && furniture.clear(from,to,rx,ry,rz);
    },
    // The top of the scenery at a point, read from the meshes; `floor` where nothing stands higher.
    surface(x,z,floor) {
      return Math.max(terrain.surface(x,z,floor),furniture.surface(x,z,floor));
    },
  };
}

function populationIndex() {
  const cells=new Map();
  return {
    place(actor) {
      const cell=key(Math.floor(actor.x/CELL),Math.floor(actor.z/CELL));
      if(cell===actor.cell) return;
      cells.get(actor.cell)?.delete(actor);
      let bucket=cells.get(cell);
      if(!bucket) { bucket=new Set(); cells.set(cell,bucket); }
      bucket.add(actor); actor.cell=cell;
    },
    near(x,z,range,actor,into) {
      into.length=0;
      for(let col=Math.floor((x-range)/CELL);col<=Math.floor((x+range)/CELL);col++) {
        for(let row=Math.floor((z-range)/CELL);row<=Math.floor((z+range)/CELL);row++) {
          const bucket=cells.get(key(col,row));
          if(bucket) for(const other of bucket) if(other!==actor) into.push(other);
        }
      }
    },
  };
}

// Measure the actual specimen once. Slender tails and spread wings reserve less space
// on their short axis than an enclosing sphere would in a narrow channel.
export function bodyFootprint(geometry) {
  const {min,max}=geometry.boundingBox, p=geometry.attributes.position;
  const span=(max.x-min.x)/3,parts=[];
  let reach=0;
  for(let k=0;k<3;k++) {
    const lo=min.x+k*span,hi=lo+span;
    let minZ=Infinity,maxZ=-Infinity,minY=Infinity,maxY=-Infinity;
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),z=p.getZ(i),y=p.getY(i);
      if(k===0) reach=Math.max(reach,x*x+z*z);
      if(x<lo-span*.13 || x>hi+span*.13) continue;
      minZ=Math.min(minZ,z); maxZ=Math.max(maxZ,z); minY=Math.min(minY,y); maxY=Math.max(maxY,y);
    }
    if(minZ<=maxZ) parts.push({x:(lo+hi)*.5,hx:span*.5+.02,hz:Math.max(-minZ,maxZ)+.025,minY,maxY});
  }
  return {x:Math.max(-min.x,max.x),front:max.x,z:Math.max(-min.z,max.z),minY:min.y,maxY:max.y,reach:Math.sqrt(reach),parts};
}

// Forms that walk up steep ground: they go further up the curve of the back wall.
const STEEP_WALKERS=new Set(['gecko','spider','snail','monkey','chameleon','scorpion','beetle','ant','millipede','mantis','stick']);
// The back limit of the animals' floor. Where the ground bends up into the back wall (habitat-cove), it is
// the depth at a given x where the curve has steepened to about 40 degrees, at 0.65 of its radius, or to
// about 53 degrees, at 0.8, for animals that walk up steep ground and for fliers. Without an x, or where
// there is no cove, the old flat limits: deeper in the terrarium and on the alien planet.
export function habitatBack(habitat,x,steep=false) {
  const shape=x===undefined ? null : coveShape(habitat,x);
  if(!shape) return habitat==='terrarium' || habitat==='alien' ? -16 : -10;
  return shape.bend-(steep ? .8 : .65)*shape.radius;
}

export function habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles,onContact,foodRandom,ecology,supports=[],smart=()=>false}) {
  const wet=habitat==='paludarium' && typeof channelZ==='function', trailBody=TRAIL_BODIES[habitat];
  const reedVisibility=new WeakMap();
  const aquaticShelves=()=>supports.filter(p=>p.piece==='wetLog' || p.piece==='riverStones' || p.piece==='stumpIsland');
  let shelves=wet ? aquaticShelves() : [];
  // How far back an animal may go at a given x: up the curve of the back wall, further for climbers and fliers.
  const backAt=(a,x)=>habitatBack(habitat,x,a.flies || STEEP_WALKERS.has(a.info.form));
  const scenery=sceneryIndex(staticObstacles,decorations),population=populationIndex();
  const from=new THREE.Vector3(),to=new THREE.Vector3(),where=new THREE.Vector2(),sight=new THREE.Vector3(),eyeward=new THREE.Vector3();
  const neighbors=[],spawnNeighbors=[],sensed=[];
  let daylight=1;
  const socialForms=new Set(['bird','parrot','fish','ant','grazer','orb','petal']);
  const supportPoint=new THREE.Vector3(),tangent=new THREE.Vector3(),aim=new THREE.Vector3();
  let largest=0,clock=0,calling=0,rain=0,refreshAt=0;
  const forest=habitat==='rainforest' ? forestInvertebrates({actors,supports,decorations,visibleWidth,ecology}) : null;
  const vivarium=habitat==='vivarium' ? vivariumInsects({actors,ecology,visibleWidth,floorAt,decorations}) : null;
  const planet=habitat==='alien' ? alienEcology({actors,ecology,decorations,supports,visibleWidth,inBounds,feedingEdge,floorAt,plantPerch}) : null;
  const desert=habitat==='terrarium' ? desertLife({actors,ecology,decorations,visibleWidth,inBounds,feedingEdge,floorAt,frighten}) : null;
  // Fixed steps of a thirtieth of a second; a frame never runs more than half a second of them.
  const stepper=makeStepper(TICK,{ limit:.5 });
  scenery.refresh();
  const food=wet && foodRandom ? createFoodSimulation({random:foodRandom,floor:floorAt,flow:.20,obstacles:scenery,surface:waterLevel}) : null;
  const mouth=new THREE.Vector3();

  // The first point going up the bank from z where the floor stands at least `level` high, found to the
  // centimetre so that the edge of a lane runs smoothly along the shore instead of in steps.
  function shoreline(x,z,level,step=.32,steps=12) {
    if(floorAt(x,z)>=level) return z;
    let wet=z, dry=null;
    for(let i=1;i<=steps;i++) { const at=z-step*i; if(floorAt(x,at)>=level) { dry=at; break; } wet=at; }
    if(dry===null) return z-step*steps;
    for(let i=0;i<6;i++) { const mid=(wet+dry)*.5; if(floorAt(x,mid)>=level) dry=mid; else wet=mid; }
    return dry;
  }
  function lane(actor,x,z) {
    if(!wet || actor.flies) return clamp(z,backAt(actor,x),6.8);
    const channel=channelZ(x),distance=z-channel;
    if(actor.amphibious) return channel+clamp(distance,-4.75,4.75);
    // Frogs, water snakes and water lizards have the whole bank as well as the water.
    if(actor.surfaceSwimmer) return channel+clamp(distance,-7.40,4.75);
    if(actor.swims) return channel+clamp(distance,-2.36,2.36);
    // Waders and crabs keep to the shore, a strip wide enough for two to pass each other, and never
    // further out than water they can stand in: a crab stays on the wet margin, a heron wades knee-deep.
    // They may also go up onto the bank, as land crabs and herons do.
    if(actor.info.movement==='wade') return shoreline(x,channel+clamp(distance,-7.4,-3.2),waterLevel-(actor.wadeDepth ?? .08),.25,12);
    // Relief can leave a low pocket even on the inland side of the channel. A salamander walks the damp
    // margin down to the water's edge: held to ground 6.5 cm above the water, it was pulled back up the bank
    // at walking pace wherever it set foot on the wet strip below that, its planted feet sliding.
    return shoreline(x,channel+clamp(distance,-7.40,-4.45),waterLevel+(actor.info.form==='salamander' ? .01 : .065),.32,8);
  }
  // The paludarium's bank is a line of boulders with a few openings (ecology.fords). On the ground the
  // animals of the bank keep to the openings, from the shallows up to the rear wall, and get from one to
  // the next over the stones: between them the boulders stand end to end, and an animal that came down
  // there could only walk on through the rock. Frogs, water lizards and snakes have the water as well.
  const fords=wet ? ecology?.fords ?? [] : [];
  // Counts a hopper's hops through a run of its HOP_RHYTHM: at the end of the run, how long it stops, and
  // otherwise 0. Derived from the clock and the phase, so the habitat's dice are left as they were. A
  // wagtail pumps its tail up and down as it stops.
  function runStop(a) {
    const rhythm=HOP_RHYTHM[a.info.id], [few,many]=rhythm.run, run=few+Math.floor((clock*.71+a.phase*1.3)%1*(many-few+1));
    a.hopRun=(a.hopRun ?? 0)+1;
    if(a.hopRun<run) return 0;
    a.hopRun=0;
    if(STEPPERS[a.info.id]) a.gesturePending={ name:'flick', free:true };
    return lerp(rhythm.stop[0],rhythm.stop[1],(clock*.53+a.phase*.7)%1);
  }
  function bankWalker(a) {
    return fords.length>0 && !a.flies && !a.swims && !a.surfaceSwimmer && !a.amphibious;
  }
  // Whether an animal comes down off a stone or a branch along the rock under its feet (onRock): those of the
  // bank, and the lizards and snakes of the paludarium that come down onto the bank.
  function rampsDown(a) {
    return bankWalker(a) || wet && a.surfaceSwimmer && !a.hops || ROCK_HUGGERS.has(a.info.id);
  }
  // The terrarium's wood, a cork tube or a branch lying on the floor (RAMPS, a support of wood), stands up off
  // the floor at its ends and flanks instead of rising out of it as a domed rock does: a walker goes up and
  // down it only where the wood is. So does a long climber anywhere (WOOD_RAMPS).
  function woodRamp(a,path) {
    return Boolean(RAMPS[habitat] || WOOD_RAMPS.has(a.info.id)) && path?.kind==='wood' && !a.hops;
  }
  // How far the wood reaches out from a point on a support along a way, up to `most`: where the top of the
  // scenery under the way comes down to the floor, read from its meshes.
  function woodEdge(x,z,dx,dz,most) {
    for(let d=0;d<most;d+=.04) {
      const px=x+dx*d, pz=z+dz*d, floor=floorAt(px,pz);
      if(scenery.surface(px,pz,floor)<floor+.05) return d;
    }
    return most;
  }
  // The nearest x within an opening where the animal's body keeps clear of the stones on either side.
  function intoFord(x,a) {
    let best=x, gap=Infinity;
    for(const ford of fords) {
      const room=ford.half-clamp(a.halfX*.8,.5,ford.half-.6);
      const inside=clamp(x,ford.x-room,ford.x+room), off=Math.abs(inside-x);
      if(off<gap) { gap=off; best=inside; }
    }
    return best;
  }
  // How high above the ground an animal of the paludarium's bank stands while it goes up or down a stone on
  // foot: on the rock under it, at most `top`, coming from `was` no faster than a steep climb up or down
  // for the way it has moved, and standing still it settles onto the rock below it.
  function onRock(a,was,top,moved,dt) {
    // A lizard or a snake afloat has the water under its feet, its body held at its height in the water: the
    // rock is measured from there, not from the bottom of the channel below it.
    const ground=floorAt(a.x,a.z), foot=wet && a.surfaceSwimmer ? Math.max(ground,a.base+a.sole) : ground;
    const rock=Math.min(top,Math.max(0,scenery.surface(a.x,a.z,ground)-foot));
    return clamp(rock,was-Math.max(moved*2.5,dt*.3),was+moved*2.5);
  }
  // There its body lies along the rock under its feet rather than along the ground beside the stone. The
  // rock's slope changes at once at an edge; the attitude it asks for stays within half a radian of the
  // body's own, so the body tips over the edge over a few frames rather than in one.
  function rockPitch(a) {
    const fx=a.cos*.37, fz=-a.sin*.37;
    const behind=scenery.surface(a.x-fx,a.z-fz,floorAt(a.x-fx,a.z-fz)), ahead=scenery.surface(a.x+fx,a.z+fz,floorAt(a.x+fx,a.z+fz));
    return clamp(clamp(Math.atan2(ahead-behind,.74),-.75,.75),a.pitch-.5,a.pitch+.5);
  }
  function inBounds(actor,x,z) {
    // Bank depth and the edges of the camera frustum depend on one another.
    // Resolve both during placement so the first simulation frame never snaps sideways.
    // Destinations keep a little way off the front and back of the habitat, so animals do not end up
    // turning against those limits.
    if(!wet || actor.flies) z=clamp(z,backAt(actor,x)+.6,6.2);
    if(bankWalker(actor)) x=intoFord(x,actor);
    for(let i=0;i<3;i++) {
      z=lane(actor,x,z);
      const limit=visibleWidth(z)*.94;
      x=clamp(x,-limit,limit);
    }
    return where.set(x,lane(actor,x,z));
  }
  // The dorsal fin is higher than a cory's snout. Let it clear the film
  // progressively on the last stretch, including in the collision sweep.
  function swimHeight(a,low,level) {
    const high=waterLevel-a.maxY-.045;
    const gulp=(a.info.id==='pandaCory' || a.info.id==='alpineNewt') && a.breathing ? THREE.MathUtils.smoothstep(level,.80,1) : 0;
    const surface=gulp ? lerp(high,waterLevel-.36*a.scale,gulp) : high;
    return lerp(low,Math.max(low,surface),level);
  }
  function baseHeight(a,floor,level=a.level) {
    if(a.flies) return Math.max(floor+.38,level);
    if(a.swims) return swimHeight(a,floor-a.sole+(a.amphibious?.009:.043),level);
    // In deep water a frog, a water snake or a water dragon swims at the surface, half under water.
    if(a.surfaceSwimmer && floor<waterLevel-.12) return Math.max(floor-a.sole+.008,waterLevel-a.minY-(a.maxY-a.minY)*(FLOAT[a.info.id] ?? .6));
    return floor-a.sole+.008;
  }
  // A lyretail breaks the surface on a straight burst. Reserve headroom over the
  // whole short run, including the space swept by the nose and tail as it pitches.
  function breach(a) {
    if(clock<(a.jumpAt ?? 24+7*a.phase) || a.gliding || a.velocity<.65 || a.level<.89
      || a.maneuver || a.rest || Math.abs(a.turnRate)>.65 || a.meal || clock<a.fleeUntil) return;
    a.jumpAt=clock+2;
    const duration=.8, reach=duration*Math.max(a.velocity,a.gait[0]*a.pace*2.3);
    const x=a.x+reach*a.cos,z=a.z-reach*a.sin;
    const lift=waterLevel-a.base-a.minY+.12;
    if(lift>1.05 || floorAt(x,z)>waterLevel-.75 || Math.abs(z-channelZ(x))>2.3) return;
    const height=a.base+.5*lift;
    if(!scenery.clear(from.set(a.x,height,a.z),to.set(x,height,z),a.turnClearance,
      lift*.5+a.maxY+a.halfX*.55,a.turnClearance)) return;
    a.breach={start:clock,duration,lift};
    a.jumpAt=clock+55+6*a.phase;
    a.wakeAt=clock+2;
    onContact?.(a.x,waterLevel,a.z,a.scale);
  }
  function verticalMotion(a) {
    if(a.hops && a.leapArc && a.jumpPhase<1) return leapHeight(a.leapArc,a.jumpPhase)-a.base;
    // A wagtail's step lifts its body only a little.
    if(a.hops) return 4*(a.flightScale<=1 && STEPPERS[a.info.id] ? STEPPERS[a.info.id].lift*a.scale : a.jumpHeight*(a.flightScale>1 ? 2.8 : 1-.92*(a.immersion ?? 0)))*a.jumpPhase*(1-a.jumpPhase);
    if(a.flies) {
      if(a.info.form==='orb') return alienBob(a);
      if(a.info.movement==='hover') return .018*Math.sin(clock*1.41+a.phase);
      const broad=BROAD_WINGS[a.info.id];
      if(broad) return .047*Math.sin(clock*.83+a.phase)+broad.heave*a.wingPower*Math.cos(a.beat);
      return .047*Math.sin(clock*.83+a.phase)+.028*a.wingPower*Math.sin(a.beat-.7)-(FLAP_GLIDE[a.info.id]?.sink ?? 0)*(1-a.wingPower);
    }
    if(a.swims) return .015*Math.sin(a.beat)*a.amplitude*(a.immersion ?? 1);
    const wave=(1-Math.cos(a.beat*2))*.5;
    return a.gait[3]*(a.info.movement==='hop'?(1-Math.cos(a.beat))*.5:wave*.36)*a.amplitude;
  }
  function obstacleFree(a,x,z,y,nx,nz,ny,heading=a.heading,precise=true) {
    const mid=(a.maxY+a.minY)*.5;
    from.set(x,y+mid,z); to.set(nx,ny+mid,nz);
    // Reserve room to pivot at a rock corner, including the tail. Using a different
    // axis-aligned box for every intermediate yaw can trap an animal midway through a turn.
    if(scenery.clear(from,to,a.turnClearance,(a.maxY-a.minY)*.5+a.bob,a.turnClearance)) return true;
    if(!precise) return false;
    from.set(x,y+.22*a.scale,z); to.set(nx,ny+.22*a.scale,nz);
    if(!scenery.clear(from,to,a.legs ?? a.scale*.21,a.scale*.13+a.bob,a.legs ?? a.scale*.21)) return false;
    const bodyYaw=heading+a.facingOffset, c=Math.cos(bodyYaw),s=Math.sin(bodyYaw);
    for(const part of a.parts) {
      const midY=(part.minY+part.maxY)*.5,rx=Math.abs(c)*part.hx+Math.abs(s)*part.hz,rz=Math.abs(s)*part.hx+Math.abs(c)*part.hz;
      from.set(x+c*part.x,y+midY,z-s*part.x); to.set(nx+c*part.x,ny+midY,nz-s*part.x);
      if(!scenery.clear(from,to,rx,(part.maxY-part.minY)*.5+a.bob,rz)) return false;
    }
    return true;
  }
  function sharesHeight(a,y,b) {
    return y+a.maxY+a.bob>b.base+b.minY-b.bob && y+a.minY-a.bob<b.base+b.maxY+b.bob;
  }
  // Four separating axes for the birds' wings and the long bodies of crawling or swimming
  // residents. The circle check cheaply excludes most neighboring cells before the SAT.
  function intersects(a,x,z,y,h,b,margin,lead=0) {
    if(!b.visible) return false;
    const advance=b.velocity*lead*(b.reversing?-1:1);
    const dx=b.x+b.cos*advance-x,dz=b.z-b.sin*advance-z,reach=a.radius+b.radius+margin;
    if(dx*dx+dz*dz>=reach*reach || !sharesHeight(a,y,b)) return false;
    const c=Math.cos(h+a.facingOffset),s=Math.sin(h+a.facingOffset);
    const bc=Math.cos(b.heading+b.facingOffset),bs=Math.sin(b.heading+b.facingOffset);
    const parallel=Math.abs(c*bc+s*bs),crossed=Math.abs(c*bs-s*bc);
    const overlaps=Math.abs(dx*c-dz*s)<a.halfX+b.halfX*parallel+b.halfZ*crossed+margin &&
      Math.abs(dx*s+dz*c)<a.halfZ+b.halfX*crossed+b.halfZ*parallel+margin &&
      Math.abs(dx*bc-dz*bs)<b.halfX+a.halfX*parallel+a.halfZ*crossed+margin &&
      Math.abs(dx*bs+dz*bc)<b.halfZ+a.halfX*crossed+a.halfZ*parallel+margin;
    if(!overlaps || a.flies || b.flies) return overlaps;
    // The thin tail end of a newt or a lizard is not as wide or tall as its head, and the pectoral fins
    // of a fish are wider than its caudal peduncle. Allow real gaps between these parts.
    const guard=.31*(a.scale+b.scale)+margin;
    if(dx*dx+dz*dz<guard*guard && Math.abs(y+.22*a.scale-b.base-.22*b.scale)<.19*(a.scale+b.scale)) return true;
    for(const pa of a.parts) for(const pb of b.parts) {
      if(y+pa.minY-a.bob>b.base+pb.maxY+b.bob || y+pa.maxY+a.bob<b.base+pb.minY-b.bob) continue;
      const px=dx+bc*pb.x-c*pa.x,pz=dz-bs*pb.x+s*pa.x;
      if(Math.abs(px*c-pz*s)<pa.hx+pb.hx*parallel+pb.hz*crossed+margin &&
        Math.abs(px*s+pz*c)<pa.hz+pb.hx*crossed+pb.hz*parallel+margin &&
        Math.abs(px*bc-pz*bs)<pb.hx+pa.hx*parallel+pa.hz*crossed+margin &&
        Math.abs(px*bs+pz*bc)<pb.hz+pa.hx*crossed+pa.hz*parallel+margin) return true;
    }
    return false;
  }
  // Looking for room to appear tries up to 1400 places; a retry tries a slice of them and the next
  // retry carries on from there, so an animal waiting for room never costs a whole search per attempt.
  function clearSpawn(a,budget=1401) {
    const originalX=a.x,originalZ=a.z,originalHeading=a.heading;
    const first=budget>=1401 ? 0 : (a.spawnCursor ?? 0);
    a.spawnCursor=(first+budget)%1401;
    for(let n=0;n<budget;n++) {
      const i=(first+n)%1401;
      const angle=a.phase+i*GOLDEN_ANGLE, r=Math.sqrt(i)*1.12;
      let candidateX=originalX+Math.cos(angle)*r,candidateZ=originalZ+Math.sin(angle)*r;
      if(i>48) {
        // Uniform samples *inside* the available habitat. Merely clamping a large
        // outward spiral packs swimmers on the two banks of the same narrow channel.
        const u=(i*.618034+a.phase/TAU)%1,v=(i*.754878+a.depth)%1;
        candidateZ=lerp(backAt(a,0),6.8,v);
        candidateX=(u*2-1)*visibleWidth(candidateZ)*.94;
        if(wet && !a.flies) {
          const center=channelZ(candidateX);
          if(a.swims) {
            candidateZ=center+(v*2-1)*2.34;
            a.level=[.08,.90,a.homeLevel][i%3];
          } else if(a.info.movement==='wade') candidateZ=center-(3.55+.4*v);
          else candidateZ=center-(4.46+2.9*v);
          // Along the channel, or for a long-legged wader also aslant, which may fit between the stones.
          a.heading=Math.atan2(channelZ(candidateX-.1)-channelZ(candidateX+.1),.2)+(i%2)*Math.PI
            +(a.info.movement==='wade' ? [0,0,.7,-.7][(i>>1)%4] : 0);
        } else a.heading=originalHeading+i*GOLDEN_ANGLE;
      }
      const p=inBounds(a,candidateX,candidateZ);
      const x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
      if(!obstacleFree(a,x,z,base,x,z,base,a.heading,i>48)) continue;
      population.near(x,z,a.radius+largest+.2,a,spawnNeighbors);
      if(spawnNeighbors.some(b=>intersects(a,x,z,base,a.heading,b,i>180?.035:.12))) continue;
      a.x=x; a.z=z; a.base=base; a.visible=true; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      population.place(a); return true;
    }
    // A completely obstructed enclosure can be reopened in the placement editor.
    a.heading=originalHeading; a.visible=false;
    a.retryIn=2.7+a.phase*.56; return false;
  }
  // Decide at individual intervals. Reuse the collision index for perception; a
  // crowded foreground must not make every animal scan the whole population per frame.
  function chooseInterest(a) {
    population.near(a.x,a.z,7,a,sensed);
    let refuge=null, nearest=36;
    const inspect=p=>{
      const distance=(a.x-p.x)**2+(a.z-p.z)**2;
      if(distance<nearest) {refuge=p;nearest=distance;}
    };
    for(const node of decorations) inspect(node.position);
    for(const path of supports) inspect(path.center);
    let active=a.nightActive ? 1-daylight : daylight;
    // In a shower most animals look for cover near the furniture, while amphibians come out.
    if(rain>.2) active=a.info.group==='amphibians' || a.info.form==='snail' ? Math.max(active,.6+.4*rain) : Math.min(active,.9-.75*rain);
    let best=-Infinity;
    // A small fan usually suffices. Keep widening it if rocks block the early
    // choices. Smart compares the whole fan even when a route is already clear.
    // Narrow banks and dense canopy routes need the full angular coverage.
    const compareAll=smart() || wet || habitat==='rainforest';
    for(let i=0;i<14;i++) {
      if(!compareAll && i>=7 && best>-Infinity) break;
      const angle=a.heading+i*GOLDEN_ANGLE+a.phase*.23;
      const radius=(a.flies?5.8:3.3)*(.32+.68*((i*5%14)/13));
      const p=inBounds(a,a.x+Math.cos(angle)*radius,a.z-Math.sin(angle)*radius);
      const x=p.x,z=p.y,travel=Math.hypot(x-a.x,z-a.z);
      if(travel<(a.info.group==='fish'?1.65:.55)) continue;
      const base=baseHeight(a,floorAt(x,z)), heading=Math.atan2(a.z-z,x-a.x);
      let interest='explore',score=travel*.16+.32*Math.cos(heading-a.heading);
      if(a.info.group==='fish') score+=1.2*Math.cos(heading-a.heading);
      score-=.14*Math.hypot(x-a.homeX,z-a.homeZ);
      if(a.lastX!==undefined) score-=1.4/(.35+Math.hypot(x-a.lastX,z-a.lastZ));
      if(refuge && active<.58) {
        score-=.48*Math.abs(Math.hypot(x-refuge.x,z-refuge.z)-1.4-a.radius);
        interest='shelter';
      } else if(a.info.group==='reptiles' && daylight>.65) {
        score+=.75*clamp(floorAt(x,z)-a.floor,-1,1);
        interest='bask';
      }
      // A heron or an egret stalks the shallows, the deeper the better up to its knees.
      if(wet && a.info.form==='wader') score+=2.2*clamp((waterLevel-floorAt(x,z))/a.wadeDepth,0,1);
      for(const b of sensed) {
        if(!b.visible || Math.abs(b.base-base)>2.7) continue;
        const gap=Math.hypot(x-b.x,z-b.z)-a.radius-b.radius;
        if(gap<.15) {score=-Infinity;break;}
        score-=.9/(gap+.25);
        // The leader of a school (SCHOOLS) leads on: drawn back to the group that follows it, it turned round to it
        // every second or two.
        if(socialForms.has(a.info.form) && b.info.id===a.info.id && SCHOOLS[a.info.id]) continue;
        if(socialForms.has(a.info.form) && b.info.id===a.info.id && gap<4) {
          score+=.9*Math.exp(-((gap-1.6)**2)); interest='group';
        } else if(b.scale>a.scale*1.65 && gap<3) {
          score-=1.5*(3-gap); interest='give-space';
        }
      }
      // Sweeping the body through scenery is the expensive part. A candidate
      // that cannot beat a clear route never needs that test.
      if(score>best && obstacleFree(a,a.x,a.z,a.base,x,z,base,heading)) {
        best=score; a.goalX=x; a.goalZ=z; a.intent=interest;
      }
    }
    a.thinkAt=clock+4.8+a.phase*.47;
    if(best===-Infinity) return false;
    a.lastX=a.x;a.lastZ=a.z;
    return true;
  }
  // A vampire crab drops into the shallows on the side away from a large
  // neighbour. Keep it within wading depth even if a bank slopes sharply.
  function seekShallows(a) {
    if(a.intent==='shallows' && clock>=a.thinkAt) { a.intent='explore'; a.visit=null; }
    if(a.restFor==='den' && a.rest>0 || a.climbTarget || a.maneuver || a.visit || clock<(a.shoreAt ?? 0)) return;
    a.shoreAt=clock+.5;
    population.near(a.x,a.z,5,a,sensed);
    let threat,nearest=4.5;
    for(const b of sensed) {
      if(!b.visible || b.flies || b.swims || b.scale<1.24*a.scale || Math.abs(b.base-a.base)>1.65) continue;
      const gap=Math.hypot(a.x-b.x,a.z-b.z);
      if(gap>=nearest) continue;
      from.set(a.x,a.base+a.maxY*.8,a.z);
      to.set(b.x,b.base+b.maxY*.5,b.z);
      if(!scenery.clear(from,to,.025,.025,.025)) continue;
      threat=b; nearest=gap;
    }
    if(!threat) return;
    for(const step of [1.4,.65,2.3,0,-.8]) {
      const x=a.x+(a.x<threat.x?-step:step),z=shoreline(x,channelZ(x)-3.2,waterLevel-a.wadeDepth*.9,.25);
      const y=floorAt(x,z);
      if(y>waterLevel-.045 || !allowedPlace(a,x,z) || Math.hypot(a.x-x,a.z-z)<.55
        || !obstacleFree(a,x,z,y-a.sole,x,z,y-a.sole)) continue;
      a.goalX=x; a.goalZ=z; a.intent='shallows'; a.rest=0; a.planIn=0;
      a.thinkAt=clock+9; a.shoreAt=clock+15+a.phase;
      a.visit={intent:a.intent,x,z,until:a.thinkAt};
      return;
    }
  }
  // Reactions have a short commitment so a passing animal cannot flip the
  // chosen heading every tick. Cover can break visual contact.
  const hunters=new Set(['fox','stalker','mantis','viper','snake','spider']);
  function reactToResident(a) {
    a.noticeAt=clock+.48+a.depth*.41;
    population.near(a.x,a.z,5.8,a,sensed);
    // On its way to drink, to its den or to warm up, or resting there, it is not drawn off after prey or a
    // companion: only a threat turns it aside.
    const occupied=Boolean(a.visit) || clock<a.commitUntil || a.rest>0 && NEED_RESTS.has(a.restFor);
    let partner, response, best=Infinity;
    for(const b of sensed) {
      if(!b.visible || Math.abs(a.base-b.base)>1.4) continue;
      const gap=Math.hypot(a.x-b.x,a.z-b.z)-a.radius-b.radius;
      let intent, priority;
      if(hunters.has(b.info.form) && b.scale>a.scale*1.12 && gap<3.6) {
        intent='retreat'; priority=0;
      } else if(hunters.has(a.info.form) && a.scale>b.scale*1.12 && gap>1.3 && gap<4.4) {
        intent='track'; priority=10;
      } else if(socialForms.has(a.info.form) && a.info.id===b.info.id && b.velocity>.12 && gap>1 && gap<3.8) {
        intent='follow'; priority=20;
      } else continue;
      if(occupied && priority>0) continue;
      const score=priority+gap;
      if(score>=best) continue;
      from.set(a.x,a.base+(a.minY+a.maxY)*.5,a.z);
      to.set(b.x,b.base+(b.minY+b.maxY)*.5,b.z);
      if(!scenery.clear(from,to,.025,.025,.025)) continue;
      partner=b; response=intent; best=score;
    }
    if(!partner) return false;
    const dx=a.x-partner.x,dz=a.z-partner.z;
    const retreat=response==='retreat';
    const spacing=retreat ? 3.4+a.radius : a.radius+partner.radius+(response==='track'?1.1:.7);
    const cx=retreat?a.x:partner.x, cz=retreat?a.z:partner.z;
    const lead=response==='follow' ? Math.min(.95,partner.velocity*.7) : 0;
    const direction=Math.atan2(dz,dx);
    for(const turn of [0,.62,-.62,1.12,-1.12]) {
      const p=inBounds(a,cx+Math.cos(direction+turn)*spacing+partner.cos*lead,
        cz+Math.sin(direction+turn)*spacing-partner.sin*lead);
      const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
      if(Math.hypot(p.x-a.x,p.y-a.z)<.4 || !obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) continue;
      a.goalX=p.x; a.goalZ=p.y; a.intent=response;
      a.noticeAt=clock+(retreat?1.7:1.15); a.thinkAt=a.noticeAt+.3;
      a.commitUntil=a.noticeAt;
      a.planIn=0; a.rest=0;
      return true;
    }
    return false;
  }
  // The hermit follows a trapline. Keep references to actual flower heads
  // and advance only after feeding, even if an obstacle forces a detour.
  function flowerCircuit(a) {
    if(!a.circuit) {
      const candidates=[];
      ecology.plants.nearby(a.x,a.z,28,(p,d2)=>{
        if(NECTAR.has(p.species) && Math.abs(p.x)<visibleWidth(p.z)*.86 && p.z>backAt(a,p.x)+.6 && p.z<6)
          candidates.push({p,d2});
      });
      a.circuit=candidates.sort((a,b)=>a.d2-b.d2).slice(0,3).map(c=>c.p);
      a.flowerIndex=0;
    }
    return a.circuit.length>=2 ? a.circuit[a.flowerIndex] : null;
  }
  function visitPlant(a) {
    if(!ecology || clock<a.nextVisit || a.onSupport) return false;
    if(a.support?.feeding || a.support?.host || a.intent==='light' && clock<a.thinkAt || a.info.id==='canopyFirefly' || a.info.id==='thorntail' || CANOPY_PERCHERS.has(a.info.id)) return false;
    a.nextVisit=clock+4.5+random()*3.5;
    const grazer=a.info.form==='shrimp' || a.info.form==='catfish';
    // Tortoises crop grass, prickly pear and living stones.
    const cropper=a.info.form==='tortoise' || CROPPERS.has(a.info.id);
    // Insects and hummingbirds hover at the flowers; a hummingbird never lands.
    const hover=a.flies && (a.info.group==='insects' || a.info.form==='hummingbird');
    // The sphinx moth (FLOWER_VISITS) comes to the flower as a hummingbird does, its head at the bloom.
    const hummer=a.info.form==='hummingbird' || Boolean(FLOWER_VISITS[a.info.id]);
    // Where the tip of a hummingbird's bill is as it hovers with its body held up: ahead of its base by
    // about half its length, and above it by about half its height, turned up by the hovering tilt.
    const billX=(a.halfX-.025)*Math.cos(HOVER_TILT)-.5*a.maxY*Math.sin(HOVER_TILT);
    const billY=(a.halfX-.025)*Math.sin(HOVER_TILT)+.5*a.maxY*Math.cos(HOVER_TILT);
    let site,score=Infinity,gx,gz;
    const target=a.info.id==='hermitHummer' && flowerCircuit(a);
    const guard=a.info.id==='woodnymph', morpho=a.info.id==='blueMorpho';
    const consider=(p,d2)=>{
      if(a.info.id==='sphinxMoth') {
        if(!['yucca','aloe','brittlebush'].includes(p.species)) return;
        p=p.bloom ?? p;
      }
      if(guard && p.species!=='heliconia' && p.species!=='ginger') return;
      if(guard && a.territory && Math.hypot(p.x-a.territory.x,p.z-a.territory.z)>7) return;
      if(!target && (p===a.lastPlant || d2<.46) || d2>score+1.6) return;
      if(a.swims && !a.amphibious && p.y>waterLevel-.22 || !a.swims && !a.flies && p.top<waterLevel) return;
      if(hover && p.top<waterLevel+.2) return;
      if(a.info.id==='wetlandFirefly' && (p.top>waterLevel+2.3 || floorAt(p.x,p.z)<waterLevel-.5)) return;
      const yaw=Math.atan2(a.z-p.z,p.x-a.x);
      // Approach the edge of the clump, leaving room for the body to turn; a hummingbird comes as close
      // as its bill reaches, less the distance short of its goal where it stops.
      const offset=grazer?.23:cropper?.34+a.halfX*.5:hummer?billX-.25:.58+a.halfZ*.35;
      const dest=inBounds(a,p.x-offset*Math.cos(yaw),p.z+offset*Math.sin(yaw));
      const x=dest.x,z=dest.y;
      if(Math.hypot(x-p.x,z-p.z)>offset+.45) return;
      const base=baseHeight(a,floorAt(x,z));
      if(!a.flies && (base>p.top+.85 || p.y>base+a.maxY+.70)) return;
      // A hummingbird rather comes in across the view than towards or away from it, so that the panel
      // sees it in profile at the flower.
      let cost=d2-.84*Math.cos(yaw-a.heading)+(hummer ? 5*Math.abs(Math.sin(yaw)) : 0);
      if(morpho) {
        // Prefer a clear channel between two stands of foliage.
        const mx=(a.x+x)/2, mz=(a.z+z)/2;
        ecology.plants.nearby(mx,mz,1.3,(other,gap)=>{
          if(p!==other && other.top>a.base-.3) cost+=Math.max(0,1.7-gap)*2;
        });
      }
      if(cost>=score) return;
      const height=hummer ? Math.max(floorAt(x,z)+.42,p.top-billY) : base;
      if(target ? !obstacleFree(a,x,z,height,x,z,height,yaw) : !obstacleFree(a,a.x,a.z,a.base,x,z,base,yaw)) return;
      // A hummingbird feeds where the panel sees it, not deep among the leaves of the understory.
      if(hummer && leafScreened(a,x,height+(a.maxY+a.minY)*.5,z,Math.cos(yaw),-Math.sin(yaw))) return;
      site=p; score=cost; gx=x; gz=z;
    };
    if(target) consider(target,(target.x-a.x)**2+(target.z-a.z)**2);
    else ecology.plants.nearby(a.x,a.z,guard?16:5.7,consider);
    if(!site && target) {
      // Prune an occluded bloom, keeping the order of the remaining stops.
      a.circuit.splice(a.flowerIndex,1); a.flowerIndex%=a.circuit.length; a.nextVisit=clock+.8;
    }
    if(!site && guard && a.territory) {
      a.goalX=a.territory.x; a.goalZ=a.territory.z; a.intent='patrol'; a.thinkAt=clock+5;
      return true;
    }
    if(!site) return false;
    if(guard) a.territory??=site;
    a.lastPlant=site;
    // A butterfly or a moth often settles on the plant and fans its wings there.
    // So does a leaf settler (LEAF_SETTLERS), as often, the choice derived from the clock and its phase so
    // that the habitat's dice are left as they were.
    if(hover && !hummer && (a.info.form==='butterfly' || a.info.form==='moth') && random()<.6
      || hover && LEAF_SETTLERS.has(a.info.id) && (clock*.31+a.phase)%1<.6) {
      if(!a.plantPerch) { a.homeSupport=a.support; a.homeSupportT=a.supportT; }
      a.support=plantPerch(site); a.supportT=.5; a.plantPerch=true; a.returnIn=0;
    }
    a.goalX=gx; a.goalZ=gz; a.thinkAt=clock+3.1;
    a.intent=grazer || cropper?'graze':hover?'inspect foliage':'seek cover';
    if(grazer || cropper || hummer) a.commitUntil=clock+1.6;
    if(grazer || hover) {
      a.goalLevel=grazer?.035:Math.max(floorAt(gx,gz)+.5,site.top+.31);
      a.levelTime=3.1;
    }
    if(hummer) {
      // A hummingbird hovers beside the flower with its bill at the top of the plant, and takes the time
      // it needs to come down or up to it.
      a.goalLevel=a.sipLevel=Math.max(floorAt(gx,gz)+.42,site.top-billY);
      a.levelTime=1.5+Math.hypot(gx-a.x,gz-a.z)/.5+Math.abs(a.level-a.goalLevel)/.62;
      a.thinkAt=a.sipBy=clock+a.levelTime;
    }
    return true;
  }
  // A perch on top of a plant, shaped like a support so that the landing and the take-off are the usual ones.
  function plantPerch(site) {
    const top=new THREE.Vector3(site.x,site.top,site.z);
    return { center:top, points:Array.from({length:9},()=>top), length:.01, plant:true, taken:false };
  }
  // Only actual seed heads are landing sites. A darter keeps its tip during a sortie, even
  // when another flier comes close to it. An emperor spends most of its time on patrol.
  function seekReed(a) {
    const emperor=a.info.id==='emperorDragonfly';
    if(!ecology?.reeds?.length || a.support || clock<(a.reedAt ?? (emperor ? 36 : 2)+a.phase)) return;
    a.reedAt=clock+3;
    let best,nearest=Infinity;
    for(const reed of ecology.reeds) {
      if(reed.top<waterLevel+.4 || Math.abs(reed.x)>visibleWidth(reed.z)*.90 || reed.z<backAt(a,reed.x)) continue;
      const d=Math.hypot(reed.x-a.x,reed.z-a.z);
      if(d>=nearest || d>13 || actors.some(b=>b.visible && b.support?.reed===reed)) continue;
      // The bank is static. Sample the seed head once from the lower, cross-section
      // camera, so a broad leaf in the foreground cannot hide a whole landing.
      if(!reedVisibility.has(reed)) {
        sight.set(reed.x,reed.top+.16,reed.z);
        eyeward.set(0,.91,17.5);
        reedVisibility.set(reed,!ecology.screened?.(sight,eyeward));
      }
      if(!reedVisibility.get(reed)) continue;
      const base=reed.top-a.sole;
      if(!obstacleFree(a,reed.x,reed.z,base,reed.x,reed.z,base)) continue;
      best=reed; nearest=d;
    }
    if(!best) return;
    a.support=plantPerch(best); a.support.reed=best;
    a.supportT=.5; a.plantPerch=true; a.returnIn=0;
    a.rest=0; a.planIn=0; a.reedUntil=clock+10+nearest*1.6;
  }
  // Intercept the flight path once, then let the insect escape. No pursuit across the tank.
  function interceptInsect(a) {
    a.huntAt=clock+1;
    population.near(a.x,a.z,7,a,sensed);
    let prey,nearest=7;
    for(const b of sensed) {
      if(!b.visible || !b.flies || b.onSupport || b.info.group!=='insects' || b.info.form==='dragonfly') continue;
      const d=Math.hypot(b.x-a.x,b.base-a.base,b.z-a.z);
      if(d<1 || d>=nearest) continue;
      nearest=d; prey=b;
    }
    if(!prey) return;
    const lead=Math.min(1,prey.velocity*.45);
    const aim=inBounds(a,prey.x+lead*prey.cos,prey.z-lead*prey.sin);
    const x=aim.x,z=aim.y,level=Math.max(floorAt(x,z)+.7,prey.base+.35);
    if(!obstacleFree(a,a.x,a.z,a.base,x,z,level,Math.atan2(a.z-z,x-a.x))) return;
    a.goalX=x; a.goalZ=z; a.goalLevel=level; a.levelTime=2;
    a.rest=0; a.planIn=0; a.intent='intercept'; a.thinkAt=clock+2;
    a.huntAt=clock+6+a.phase;
    const escape=inBounds(prey,prey.x+(prey.x-a.x)*.5,prey.z+(prey.z-a.z)*.5);
    prey.goalX=escape.x; prey.goalZ=escape.y; prey.rest=0; prey.planIn=0;
    prey.intent='escape'; prey.thinkAt=clock+1.4;
  }
  // Whether leaves hide a perched bird from the panel: inside a crown, deep behind the understory or the broad
  // leaves that frame the view. Its middle (at x, y, z, its body along dx, dz) must be in sight, and of its
  // head, its tail, its back and its belly no more than one may be screened by leaves, which lie right against
  // it in a crown, so a perch just at the edge of the leaves is not taken by a hair. Never without the leaves.
  function leafScreened(a,x,y,z,dx,dz) {
    if(!ecology?.screened) return false;
    const half=(a.maxY-a.minY)*.5;
    let hidden=0;
    for(const [end,up] of [[0,0],[-1,0],[1,0],[0,1],[0,-1]]) {
      sight.set(x+dx*end*.3*a.scale,y+up*half*.6,z+dz*end*.3*a.scale);
      eyeward.copy(PANEL_EYE);
      sight.lerp(eyeward,.06*a.scale/Math.max(.01,sight.distanceTo(eyeward)));
      if(ecology.screened(sight,eyeward) && (!end && !up || ++hidden>1)) return true;
    }
    return false;
  }
  // The way in to a perch for a bird of this size: a straight glide from open air, a little more than a
  // wingspan out and above the branch, down to just short of it, clear of every other branch, trunk and
  // rock for the body with the wings raised. It comes in across the branch rather than along it, and from
  // the side or the front, where the panel sees it land; from further out along the same line it lines
  // up for the glide. null when there is no way in. Kept per perch, species and size, as the scenery holds
  // still: how the bird sits on it, and whether leaves hide it there, depend on its build as well as its size.
  function perchApproach(a,path) {
    const size=a.info.id+Math.round(a.scale*8);
    path.approaches??=new Map();
    if(path.approaches.has(size)) return path.approaches.get(size);
    const c=path.center, first=path.points[0], last=path.points[8];
    if(Math.abs(c.x)>=17.5 || c.z<=-16) { path.approaches.set(size,null); return null; }
    const along=Math.atan2(last.z-first.z,last.x-first.x);
    const reach=1.5+1.1*a.scale, rise=.55*a.scale, radius=.22*a.scale;
    const half=(a.maxY-a.minY)*.5, mid=(a.maxY+a.minY)*.5, base=c.y-a.sole;
    const inView=(x,y,z)=>Math.abs(x)<=visibleWidth(z)*.9 && z<=6.2 && z>=backAt(a,x)+.3 && y>=floorAt(x,z)+.9;
    // A perch behind a trunk or a buttress, where the panel would not see the bird sit, is no perch:
    // the line from the bird on it towards the panel's eye must be open as far as the front of the habitat.
    // It starts a third of a body length out from the bird, past the branch and the fork it sits in, which
    // a line from its middle would always meet.
    const toFront=(6.5-c.z)/(PANEL_EYE.z-c.z);
    to.set(lerp(c.x,PANEL_EYE.x,toFront),lerp(base+mid,PANEL_EYE.y,toFront),6.5);
    from.set(c.x,base+mid,c.z);
    from.lerp(to,Math.min(.5,.32*a.scale/Math.max(.01,from.distanceTo(to))));
    if(!scenery.clear(from,to,.06,.06,.06)) { path.approaches.set(size,null); return null; }
    // Nor one inside a crown of leaves or deep behind the understory: the bird sits across the branch,
    // facing along its glide in.
    const screened=(dx,dz)=>leafScreened(a,c.x,base+mid,c.z,dx,dz);
    let best=null, score=-Infinity;
    for(let k=0;k<12;k++) {
      const angle=k*TAU/12, dx=Math.cos(angle), dz=Math.sin(angle);
      const sx=c.x+dx*reach, sz=c.z+dz*reach, sy=base+rise;
      // The start of the glide is open air for the spread wings, where the bird flies about as usual.
      const yaw=Math.atan2(dz,-dx);
      if(!inView(sx,sy,sz) || !obstacleFree(a,sx,sz,sy,sx,sz,sy,yaw)) continue;
      from.set(sx,sy+mid,sz); to.set(c.x+dx*.45,base+.12+mid,c.z+dz*.45);
      if(!scenery.clear(from,to,radius,half,radius)) continue;
      const ox=c.x+dx*reach*1.7, oz=c.z+dz*reach*1.7, oy=sy+.3*a.scale;
      from.set(ox,oy+mid,oz); to.set(sx,sy+mid,sz);
      const outer=inView(ox,oy,oz) && scenery.clear(from,to,radius*1.5,half,radius*1.5) && obstacleFree(a,ox,oz,oy,ox,oz,oy,yaw);
      const value=Math.abs(Math.sin(angle-along))+.8*Math.abs(dx)+.3*Math.max(0,dz)+(outer ? .3 : 0);
      if(value<=score || ecology?.screened && screened(dx,dz)) continue;
      score=value;
      // yaw: the heading of the glide in, from the start towards the branch.
      best={ x:sx, y:sy, z:sz, ox:outer ? ox : sx, oy:outer ? oy : sy, oz:outer ? oz : sz, yaw };
    }
    path.approaches.set(size,best);
    return best;
  }
  const fruitPerches=[];
  if(habitat==='rainforest') ecology?.plants.nearby(0,0,40,p=>{
    if(FRUIT_TREES.has(p.species) && Math.abs(p.x)<visibleWidth(p.z)*.87 && p.z<6 && p.z>-12)
      fruitPerches.push({...plantPerch(p),fruit:p});
  });
  function settleBird(a) {
    const habit=PERCH_HABITS[a.info.id] ?? PERCH_HABIT;
    a.supportWait=habit.stay[0]+a.phase/TAU*habit.stay[1];
    a.landedAt=clock; a.perchMoveAt=clock+.85+a.phase/TAU; a.perchMove=null;
    a.served=false;
    if(a.info.id==='scarletMacaw' && a.support.kind==='wood') {
      const first=a.support.points[0], last=a.support.points[8];
      const along=Math.atan2(first.z-last.z,last.x-first.x);
      a.gripYaw=along+(Math.cos(along-a.approach.yaw)<0 ? Math.PI : 0);
    } else a.gripYaw=undefined;
    if(a.info.id==='sunConure' || MACAWS.has(a.info.id)) {
      const mate=actors.find(b=>b.info===a.info && b.index<a.index && b.onSupport && !b.departing
        && b.supportWait>1.8 && (!MACAWS.has(a.info.id) || a.index%2 && b.index===a.index-1));
      if(mate) a.supportWait=mate.supportWait+.28;
    }
  }
  // Favour exposed high perches, neighbouring seats and feeding sites
  // only after checking that the flight line and the view are clear.
  function perchPreference(a,path) {
    const id=a.info.id;
    if(id==='cotinga') return -18*path.center.y;
    if(MACAWS.has(id) && path.piece==='clayLick') return a.lastPerch?.piece==='clayLick' ? 100 : -160;
    if(id==='eclectus' && path.fruit) return -135;
    if(id==='aracari' || id==='sunConure' || MACAWS.has(id)) {
      const mate=actors.find(b=>b.visible && b.info.id===id && b.index<a.index && b.support
        && (!MACAWS.has(id) || b.index===a.index-1 && a.index%2));
      if(mate && path.center.distanceTo(mate.support.center)<5.2) return -130;
    }
    return 0;
  }
  function choosePerch(a) {
    const habit=PERCH_HABITS[a.info.id] ?? PERCH_HABIT;
    let best=null, score=Infinity;
    for(const path of a.info.id==='eclectus' ? supports.concat(fruitPerches) : supports) {
      if(path.taken || !path.fruit && (path.kind!=='wood' && !(MACAWS.has(a.info.id) && path.piece==='clayLick') || !holdsAnimal(a,path,true))) continue;
      const c=path.center, d=Math.hypot(c.x-a.x,c.z-a.z);
      // One further off than it looks is taken only when there is none nearer: a macaw whose part of the
      // forest has no branch long enough for it flies across to the other side rather than never sit.
      const cost=d*(.5+.8*(((a.phase*3.7+c.x*.61+c.z*.37)%1+1)%1))+(path===a.lastPerch ? 6 : 0)-habit.high*(c.y-floorAt(c.x,c.z))
        +(d>habit.reach ? 100 : 0)+perchPreference(a,path);
      if(cost>=score || !perchApproach(a,path)) continue;
      // Not right beside a branch another bird sits on or is coming in to: the two would overlap.
      if(actors.some(b=>b!==a && b.flies && b.support && b.support!==path
        && Math.hypot(b.support.center.x-c.x,b.support.center.y-c.y,b.support.center.z-c.z)<.55*(a.scale+b.scale))) continue;
      best=path; score=cost;
    }
    if(!best) return false;
    best.taken=true; a.support=best; a.approach=perchApproach(a,best); a.supportT=.5;
    a.approachStage=1; a.approachUntil=clock+10+Math.hypot(best.center.x-a.x,best.center.z-a.z)/Math.max(.3,a.gait[0]*a.pace);
    return true;
  }
  function releasePerch(a) {
    if(a.support) a.support.taken=false;
    a.lastPerch=a.support; a.support=null; a.approach=null; a.glide=null; a.perchCircle=0;
  }
  // The glide onto the perch, or off it. Coming in, the bird swoops a little low and rises onto the branch
  // as it brakes, nose up, wings beating wide, tail spread and feet forward; leaving, it drops off the
  // branch and climbs away along the same line, which was found clear when it chose the perch.
  function startGlide(a,leaving) {
    const c=a.support.center, A=a.approach, cruise=a.gait[0]*a.pace;
    const x1=leaving ? A.x : c.x, z1=leaving ? A.z : c.z, b1=leaving ? A.y : c.y-a.sole+.02;
    a.glide={ leaving, x0:a.x, z0:a.z, b0:a.base, x1, z1, b1, done:0,
      length:Math.max(.2,Math.hypot(x1-a.x,z1-a.z,b1-a.base)),
      v0:leaving ? .65*Math.sqrt(a.scale) : Math.max(.85*cruise,a.velocity), v1:leaving ? cruise : .42*Math.sqrt(a.scale),
      dip:(leaving ? .16 : .22)*a.scale, yaw:Math.atan2(a.z-z1,x1-a.x) };
    a.onSupport=false; a.departing=false; a.perchCircle=0;
  }
  function glideStep(a,dt) {
    const g=a.glide;
    g.done=Math.min(g.length,g.done+lerp(g.v0,g.v1,smoothUnit(g.done/g.length))*dt);
    const s=g.done/g.length;
    a.x=lerp(g.x0,g.x1,s); a.z=lerp(g.z0,g.z1,s);
    a.base=lerp(g.b0,g.b1,s)-g.dip*Math.sin(Math.PI*s);
    if(g.bend) {
      g.bend.getPointAt(s,from); g.bend.getTangentAt(s,to);
      a.x=from.x; a.z=from.z; a.base=from.y;
      g.yaw=Math.atan2(-to.z,to.x);
    }
    const turn=wrap(g.yaw-a.heading);
    a.heading+=clamp(turn,-dt*2.4,dt*2.4); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.turnRate=limitedTurn(a.turnRate,turn,{response:2,maxRate:1.5,maxAccel:5.5},dt);
    a.velocity=lerp(g.v0,g.v1,smoothUnit(s));
    a.flare=g.leaving ? 0 : THREE.MathUtils.smoothstep(s,.5,.9);
    a.fold=approach(a.fold,0,dt*3);
    a.wingPower=lerp(a.wingPower,1,1-Math.exp(-dt*6));
    a.amplitude=lerp(a.amplitude,1,1-Math.exp(-dt*5.8));
    a.beat+=dt*a.wingRate*(1+.3*a.flare)*(1-a.fold);
    // Nose along the glide, then up as it brakes onto the branch.
    const slope=clamp(Math.atan2(a.base-a.oldBase,Math.max(.03,a.velocity*dt)),-.5,.5);
    a.pitch=lerp(a.pitch,g.leaving ? slope : slope*(1-a.flare)+.42*a.flare,1-Math.exp(-dt*6.2));
    // Banked into the turn, the inner wing low, as in open flight.
    a.roll=lerp(a.roll,-clamp(a.turnRate*.2,-.3,.3),1-Math.exp(-dt*4.8));
    a.y=a.base+.028*a.wingPower*Math.sin(a.beat-.7)*(g.leaving ? s : 1-s);
    population.place(a);
    if(s<1) return;
    a.glide=null;
    // It sits a while and flies about a while before it comes in to perch again, as its species does.
    const habit=PERCH_HABITS[a.info.id] ?? PERCH_HABIT, share=a.phase/TAU;
    if(g.leaving) {
      releasePerch(a); a.returnIn=habit.roam[0]+share*habit.roam[1];
      if(a.info.id==='sunConure' && calling<=0 && shortFlight(a)) return;
      a.level=a.goalLevel=a.base; a.levelTime=0; a.planIn=0; a.course=a.heading; destination(a);
    } else {
      a.onSupport=true; a.departing=false; a.velocity=0;
      settleBird(a);
    }
  }
  // From the end of the outward glide, bank straight back onto a
  // neighbouring limb. Keep the ordinary roaming flight if the arc is busy.
  function shortFlight(a) {
    for(const path of supports) {
      if(path.taken || path.furniture || path.kind!=='wood' || path===a.lastPerch || !holdsAnimal(a,path,true)
        || path.center.distanceTo(a.lastPerch.center)>6.5) continue;
      const c=path.center, dx=c.x-a.x, dz=c.z-a.z, d=Math.hypot(dx,dz);
      if(d<1.6 || d>8 || !perchApproach(a,path)) continue;
      const reach=Math.min(d*.55,2.4), end=c.y-a.sole+.02;
      // Tangent to the outward glide at release, then bend back to
      // approach the second perch from the clear side of the bough.
      const bend=new THREE.CubicBezierCurve3(
        new THREE.Vector3(a.x,a.base,a.z),
        new THREE.Vector3(a.x+a.cos*reach,a.base+.6,a.z-a.sin*reach),
        new THREE.Vector3(c.x+a.cos*reach,end+.95,c.z-a.sin*reach),new THREE.Vector3(c.x,end,c.z));
      bend.arcLengthDivisions=24;
      let clear=true;
      from.set(a.x,a.base+.32*a.scale,a.z);
      for(let i=1;i<=8;i++) {
        bend.getPoint(i/8,to); to.y+=.32*a.scale;
        if(!scenery.clear(from,to,.22*a.scale,.19*a.scale,.22*a.scale)) { clear=false; break; }
        from.copy(to);
      }
      if(!clear) continue;
      a.support=path; path.taken=true; a.supportT=.5; a.approach=perchApproach(a,path);
      a.returnIn=0;
      startGlide(a,false); a.glide.bend=bend; a.glide.length=bend.getLength();
      return true;
    }
    return false;
  }
  // Along the branch it sits on: a toucan turns to face along it and hops a short way, now and again, as
  // far as the end and back; a parrot sidles along it with its body across it, rocking from foot to foot.
  // Never in the last moments of its stay, when it turns to fly off.
  function perchMove(a,route,dt) {
    const style=PERCH_MOVES[a.info.id];
    let m=a.perchMove;
    if(!m) {
      if(route.fruit || a.supportWait<1.6 || clock<(a.perchMoveAt ?? Infinity)) return false;
      a.perchDirection??=a.phase<Math.PI ? 1 : -1;
      const span=(style==='hop' ? .32 : .45)*a.scale/route.length;
      if((a.perchDirection>0 ? .8-a.supportT : a.supportT-.2)<span*.5) a.perchDirection*=-1;
      const to=clamp(a.supportT+a.perchDirection*span,.2,.8);
      if(Math.abs(to-a.supportT)*route.length<.08) return false;
      // Never along into leaves that would hide it from the panel: it turns back the other way later.
      const p=sampleHabitatSupport(route,to,aim), d=Math.max(.01,Math.hypot(p.x-a.x,p.z-a.z));
      const [dx,dz]=style==='hop' ? [(p.x-a.x)/d,(p.z-a.z)/d] : [a.cos,-a.sin];
      if(leafScreened(a,p.x,p.y-a.sole+(a.maxY+a.minY)*.5,p.z,dx,dz)) {
        a.perchDirection*=-1; a.perchMoveAt=clock+1+(a.phase%1)*.8; return false;
      }
      m=a.perchMove={ from:a.supportT, to, u:0, turned:style!=='hop' };
      a.perchMoveAt=clock+(style==='hop' ? .9 : 2.4)+(a.phase%1)*.8;
    }
    if(!m.turned) {
      // A toucan faces along the branch before it hops.
      const p=sampleHabitatSupport(route,m.to,aim), q=sampleHabitatSupport(route,m.from,tangent);
      const turn=wrap(Math.atan2(q.z-p.z,p.x-q.x)-a.heading);
      a.heading+=clamp(turn,-dt*3,dt*3); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      if(Math.abs(turn)>.08) return true;
      m.turned=true;
    }
    const length=Math.abs(m.to-m.from)*route.length;
    m.u=Math.min(1,m.u+dt/(style==='hop' ? .36 : Math.max(.5,length/.3)));
    const t=lerp(m.from,m.to,style==='hop' ? m.u : smoothUnit(m.u)), at=sampleHabitatSupport(route,t,aim);
    a.velocity=Math.hypot(at.x-a.x,at.z-a.z)/dt;
    a.supportT=t; a.x=at.x; a.z=at.z;
    a.base=at.y-a.sole+(style==='hop' ? .45*a.scale*m.u*(1-m.u) : 0);
    a.y=a.base; a.pitch=lerp(a.pitch,0,1-Math.exp(-dt*6));
    a.roll=style==='sidle' ? .07*Math.sin(m.u*TAU*Math.max(1,Math.round(length/.12))) : lerp(a.roll,0,1-Math.exp(-dt*6));
    population.place(a);
    if(m.u>=1) { a.perchMove=null; a.velocity=0; }
    return true;
  }
  // Two of a kind close together greet or court each other with their display: push-ups, a call,
  // a crest, fanned wings, a preen. The other answers when it is at rest.
  function court(a) {
    // Derived from the phase, so the habitat's dice are left as they were.
    a.courtAt=clock+22+(a.phase*13.7+clock)%14;
    population.near(a.x,a.z,2.8,a,sensed);
    const mate=sensed.find(b=>b.visible && b.info.id===a.info.id && Math.abs(b.base-a.base)<.8);
    if(!mate) return;
    a.socialPending=true; mate.socialPending=true;
    mate.courtAt=Math.max(mate.courtAt ?? 0,clock+12);
  }
  // A rattlesnake rattles, a banded gecko raises its tail and a gerbil drums when a larger animal comes
  // close, without stopping.
  function warn(a) {
    a.warnAt=clock+.5;
    population.near(a.x,a.z,1.4+a.radius*2,a,sensed);
    const threat=sensed.find(b=>b.visible && b.radius>a.radius*1.35 && Math.abs(b.base-a.base)<1);
    if(!threat) return;
    a.gesturePending={ name:SPECIES_GESTURES[a.info.id].threat, free:true };
    a.warnAt=clock+7+a.phase*3;
  }
  // The paludarium's water moves: it wells up out of the pebble spring and flows away from it, and it
  // runs along the channel past the branch dam. A swimmer near them drifts with it while it swims.
  const flow={x:0,z:0}, CURRENTS=offering('current');
  function current(x,z) {
    flow.x=flow.z=0;
    if(!wet) return flow;
    for(const node of decorations) {
      if(!CURRENTS.has(node.name)) continue;
      const dx=x-node.position.x, dz=z-node.position.z, d=Math.hypot(dx,dz), reach=2.6*(node.scale?.x ?? 1);
      if(d>reach) continue;
      const push=(1-d/reach)**2;
      if(node.name==='spring') { if(d>.05) { flow.x+=.16*push*dx/d; flow.z+=.16*push*dz/d; } }
      else flow.x+=.13*push*(Math.sign(dx) || 1);
    }
    return flow;
  }
  // Company: a gregarious animal on its own goes to join the nearest of its kind and greets it.
  function seekCompany(a) {
    if(!GREGARIOUS.has(a.info.id) || (a.loneliness ?? 0)<.7 || a.afraid || a.onSupport || a.swims) return false;
    let mate=null, nearest=12;
    for(const b of actors) {
      if(b===a || !b.visible || b.info.id!==a.info.id) continue;
      const d=Math.hypot(b.x-a.x,b.z-a.z);
      if(d<nearest) { nearest=d; mate=b; }
    }
    if(!mate) { a.loneliness=.4; return false; }
    const side=a.phase<Math.PI ? 1 : -1, p=inBounds(a,mate.x+side*(.7+a.radius),mate.z+.3*side);
    const base=baseHeight(a,floorAt(p.x,p.y));
    if(!allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,a.heading)) return false;
    a.goalX=p.x; a.goalZ=p.y; a.intent='company'; a.companion=mate; a.thinkAt=clock+3+nearest/Math.max(.1,a.gait[0]*a.pace);
    if(a.flies && !a.onSupport) { a.goalLevel=mate.flies ? mate.level : a.homeLevel; a.levelTime=2; }
    return true;
  }
  // A darting fish (DARTERS) strayed from its group swims back to the nearest of its kind, to a spot beside it
  // and a little ahead, where that one is going, with or without Smart behaviour. On its way it aims again
  // every moment at where the other now is (see the update), or it would trail it to where it used to be.
  function rejoinShoal(a) {
    const darter=DARTERS[a.info.id];
    if(!darter?.apart || !a.swims || a.afraid) return false;
    let mate=null, nearest=darter.sight;
    for(const b of actors) {
      if(b===a || !b.visible || b.info.id!==a.info.id) continue;
      const d=Math.hypot(b.x-a.x,b.z-a.z,b.base-a.base);
      if(d<nearest) { nearest=d; mate=b; }
    }
    if(!mate || nearest<darter.apart) return false;
    // Its depth drifts towards the other's, so a group comes to share one layer of the water.
    a.homeLevel=lerp(a.homeLevel,mate.homeLevel,.2);
    const lead=Math.min(1.2,mate.velocity*1.4), side=Math.atan2(a.z-mate.z,a.x-mate.x), spacing=a.radius+mate.radius*.5;
    // A spot it can swim straight to is best; one behind a stone or a root will do, steering round it.
    let spot=null;
    for(const turn of [0,.7,-.7,1.4,-1.4]) {
      const p=inBounds(a,mate.x+Math.cos(side+turn)*spacing+mate.cos*lead,mate.z+Math.sin(side+turn)*spacing-mate.sin*lead);
      const yaw=Math.atan2(a.z-p.y,p.x-a.x), base=baseHeight(a,floorAt(p.x,p.y));
      if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      const straight=obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw);
      if(!spot || straight) spot={ x:p.x, z:p.y };
      if(straight) break;
    }
    if(!spot) return false;
    a.goalX=spot.x; a.goalZ=spot.z; a.intent='shoal'; a.thinkAt=clock+2.5; a.shoalAt=clock+.8;
    return true;
  }
  // Mature males in the same stretch of open water meet briefly. Use the existing
  // steering and obstacle checks throughout, even on opposite sides of a circle.
  function readyForDisplay(b) {
    return b.visible && !b.meal && !b.afraid && !b.maneuver && !b.rest && !(clock<b.fleeUntil)
      && !(calling>0 && b.touchX!==null);
  }
  function displayFish(a,summoned) {
    const circle=a.info.id==='pearlDanio';
    if(!(circle || a.info.id==='rainbowfish') || a.index%3===2) return false;
    if(!a.rival && !summoned && daylight>.5 && clock>=(a.searchAt ?? 7+a.phase*2)
      && clock>=(a.displayAt ?? 0) && readyForDisplay(a)) {
      a.searchAt=clock+1.5;
      population.near(a.x,a.z,3.8,a,sensed);
      let mate,closest=3.8;
      for(const b of sensed) {
        if(b.info.id!==a.info.id || b.index%3===2 || b.rival || !readyForDisplay(b) || clock<(b.displayAt ?? 0)) continue;
        const d=Math.hypot(a.x-b.x,a.z-b.z);
        if(d<1.6 || d>=closest || Math.abs(a.base-b.base)>1.1) continue;
        const x=(a.x+b.x)*.5,z=(a.z+b.z)*.5;
        if(circle && (Math.abs(z-channelZ(x))>1.1 || Math.abs(x)>visibleWidth(z)*.86)) continue;
        if(!obstacleFree(a,a.x,a.z,a.base,b.x,b.z,b.base)) continue;
        mate=b; closest=d;
      }
      if(mate) {
        const pair={x:(a.x+mate.x)*.5,z:(a.z+mate.z)*.5,level:(a.level+mate.level)*.5,
          start:clock,until:clock+(circle?10:3.6),angle:Math.atan2(a.z-mate.z,a.x-mate.x)};
        a.rival=mate; mate.rival=a;
        a.display=mate.display=pair;
        a.displaySide=1; mate.displaySide=-1;
      }
    }
    const b=a.rival;
    if(!b) return false;
    const pair=a.display;
    const gap=Math.hypot(a.x-b.x,a.z-b.z);
    if(clock>=pair.until || summoned || !readyForDisplay(a) || !readyForDisplay(b) || gap>4.8 || gap<(circle?1.05:1.35)) {
      for(const fish of [a,b]) {
        fish.rival=fish.display=null; fish.displayAt=clock+18+fish.phase*2;
        const side=fish.x<pair.x ? -1 : fish.x>pair.x ? 1 : fish.displaySide;
        const p=inBounds(fish,fish.x+side*3.4,fish.z+(fish.z-pair.z));
        fish.goalX=p.x; fish.goalZ=p.y; fish.planIn=0; fish.thinkAt=clock+2;
        fish.intent='explore'; fish.levelTime=0;
      }
      return false;
    }
    a.goalLevel=pair.level; a.levelTime=.5;
    a.thinkAt=pair.until; a.intent=circle?'circle':'display';
    if(circle) {
      const t=pair.angle+(clock-pair.start)*.81;
      a.goalX=pair.x+1.12*a.displaySide*Math.cos(t);
      a.goalZ=pair.z+1.12*a.displaySide*Math.sin(t);
    } else {
      a.goalX=b.x; a.goalZ=b.z;
    }
    return true;
  }
  // A leader rounds the nearest gap in the submerged horsetail. The rest of
  // the school still steer by rank and the normal obstacle checks.
  function roundStems(a) {
    if(!ecology?.horsetail?.length || clock<(a.stemsAt ?? 3)) return false;
    a.stemsAt=clock+4;
    let site,nearest=10;
    for(const gap of ecology.horsetail) {
      const d=Math.hypot(gap.x-a.x,gap.z-a.z);
      if(d<1.6 || d>=nearest || gap===a.lastGap) continue;
      site=gap; nearest=d;
    }
    if(!site) return false;
    a.lastGap=site;
    a.goalX=site.x; a.goalZ=site.z;
    a.intent='stems'; a.thinkAt=clock+3+nearest/Math.max(.3,a.gait[0]*a.pace);
    a.stemsAt=a.thinkAt+4;
    return true;
  }
  // A schooling fish (SCHOOLS) takes the slot of its rank behind the leader, the first of its kind in the
  // habitat; the leader itself goes its own way.
  function keepSchool(a) {
    const school=SCHOOLS[a.info.id];
    if(!school || !a.swims || a.afraid) return false;
    let leader=null, rank=0;
    for(const b of actors) {
      if(b===a) break;
      if(!b.visible || b.info.id!==a.info.id) continue;
      leader??=b; rank++;
    }
    a.schoolRank=rank;
    if(!leader) { a.schoolLead=null; return a.intent!=='stems' && roundStems(a); }
    const [back,across,up]=school.slots[Math.min(rank,school.slots.length)-1];
    // Past the last slot, a fish trails a little further behind on alternate sides.
    const extra=Math.max(0,rank-school.slots.length)*.7;
    a.schoolLead=leader; a.slotBack=back+extra; a.slotAcross=extra ? across+(rank%2 ? .4 : -.4) : across;
    const sx=leader.x-a.slotBack*leader.cos+a.slotAcross*leader.sin, sz=leader.z+a.slotBack*leader.sin+a.slotAcross*leader.cos;
    const p=inBounds(a,sx+leader.cos*school.ahead,sz-leader.sin*school.ahead);
    a.goalX=p.x; a.goalZ=p.y; a.intent='school'; a.schoolAt=clock+.25;
    a.goalLevel=clamp(leader.level+up,0,1); a.levelTime=.5;
    return true;
  }
  // The stones on the bed of the paludarium's channel, for a loach to go from one to the next: the pieces of
  // the scenery's solid stone under the water, each a centre and the half-width of its footprint, found when
  // first asked for.
  let bedStones=null;
  function stonesOnBed() {
    const stones=[], matrix=new THREE.Matrix4(), at=new THREE.Vector3(), turn=new THREE.Quaternion(), size=new THREE.Vector3();
    for(const mesh of staticObstacles) {
      if(!mesh.isInstancedMesh || !/stone/.test(mesh.name)) continue;
      mesh.updateWorldMatrix(true,false);
      if(!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const box=mesh.geometry.boundingBox, reach=Math.max(box.max.x-box.min.x,box.max.z-box.min.z)*.5;
      for(let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix); matrix.premultiply(mesh.matrixWorld); matrix.decompose(at,turn,size);
        // Only stones of the bed, small and well under water: not the great stones of the bank at its foot.
        const r=reach*Math.max(size.x,size.z);
        if(r<1.2 && floorAt(at.x,at.z)<waterLevel-.5) stones.push({ x:at.x, z:at.z, r });
      }
    }
    return stones;
  }
  // A loach (BED_RESTERS) goes on along the bottom to a stone of the bed a few metres off, ahead of it rather
  // than behind, and makes for the side of it it comes from, to lie down there with its snout to the stone.
  function bedStone(a) {
    const bed=BED_RESTERS[a.info.id];
    if(!bed || !wet || !a.swims || a.afraid) return false;
    bedStones??=stonesOnBed();
    let best=null, most=-Infinity;
    for(let i=0;i<bedStones.length;i++) {
      const s=bedStones[i], d=Math.hypot(s.x-a.x,s.z-a.z);
      if(d<bed.reach[0] || d>bed.reach[1]) continue;
      // Ahead first, then one stone or another as the clock and its phase have it.
      const score=Math.cos(wrap(Math.atan2(a.z-s.z,s.x-a.x)-a.heading))+((i*.618+a.phase+clock*.13)%1)*.8;
      if(score<=most) continue;
      const side=Math.atan2(a.z-s.z,a.x-s.x), off=s.r+a.front+.05;
      const p=inBounds(a,s.x+Math.cos(side)*off,s.z+Math.sin(side)*off);
      const base=baseHeight(a,floorAt(p.x,p.y),0), yaw=Math.atan2(a.z-p.y,p.x-a.x);
      // The spot itself a run away, not where it lies already by a stone just behind it.
      if(Math.hypot(p.x-s.x,p.y-s.z)>off+.3 || Math.hypot(p.x-a.x,p.y-a.z)<bed.reach[0]*.8
        || !allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      best={ x:p.x, z:p.y }; most=score;
    }
    if(!best) return false;
    a.goalX=best.x; a.goalZ=best.z; a.intent='stone';
    return true;
  }
  // Curiosity: it goes to look at whatever is new, the spot touched last, furniture moved, an animal of
  // another species close by, and lingers there a moment.
  let lastTouch=null, lastMoved=null;
  const placedAt=new Map(decorations.map(node=>[node,{ x:node.position.x, z:node.position.z }]));
  function inspect(a) {
    if((a.curiosity ?? 0)<.75 || a.afraid || a.onSupport || a.swims || watchful.has(a.info.form)) return false;
    let target=null;
    if(lastTouch && clock-lastTouch.at<40) target=lastTouch;
    else if(lastMoved && clock-lastMoved.at<60) target=lastMoved;
    // Only an animal quick enough to reach it goes to look at another one, which moves meanwhile.
    else if(a.gait[0]*a.pace>.15) {
      population.near(a.x,a.z,5,a,sensed);
      const other=sensed.find(b=>b.visible && b.info.id!==a.info.id && !b.flies && b.radius<a.radius*2);
      if(other) target={ x:other.x, z:other.z };
    }
    if(!target) return false;
    const angle=Math.atan2(a.z-target.z,a.x-target.x), reach=.9+a.radius;
    const p=inBounds(a,target.x+Math.cos(angle)*reach,target.z+Math.sin(angle)*reach);
    const base=baseHeight(a,floorAt(p.x,p.y));
    if(Math.hypot(p.x-a.x,p.y-a.z)<.5 || !allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,a.heading)) {
      a.curiosity=.5; return false;
    }
    // It gives up after a while if it cannot get there, and is less curious for a time.
    a.goalX=p.x; a.goalZ=p.y; a.intent='inspect'; a.thinkAt=clock+Math.min(12,3+Math.hypot(p.x-a.x,p.y-a.z)/Math.max(.1,a.gait[0]*a.pace));
    a.curiosity=.6;
    return true;
  }
  // A tree frog, a gecko or a snail goes to a tall stem close by and climbs it, from the viewer's side.
  function seekStem(a) {
    if(!STEM_CLIMBERS.has(a.info.id) || !ecology || a.flies || a.onSupport || clock<(a.stemAt ?? 20+a.phase*6)) return false;
    const habit=STEM_HABITS[a.info.id];
    a.stemAt=habit ? clock+habit.search*(1+a.phase/TAU) : clock+35+a.phase*8;
    let best=null, nearest=Infinity, far=0;
    // A gecko's long tail hangs down the stem below it: upright on the stem its middle is a tail's length
    // up, and its head only as far again as its fore half reaches, not a whole tail's length.
    const head=a.halfX+(habit ? a.front : a.halfX);
    const consider=(p,d2)=>{
      // Its head stays below the top of the plant.
      if(habit?.host && p.species!==habit.host) return;
      if(a.info.id==='jungleMantis' && p.bloom) p=p.bloom;
      const floor=floorAt(p.x,p.z), reach=p.top-floor-head-.1;
      // A leaf to sit on counts as much nearer than a reed for a frog that lives on leaves.
      const pad=habit?.leaf && p.pad && p.pad.y-Math.max(floor,waterLevel)>2*a.halfX+.5 ? p.pad : null;

      const score=pad && a.info.id==='glassFrog' ? d2*.02 : d2;
      if(reach<.3 || wet && !a.surfaceSwimmer && floor<waterLevel-.1 || score>=nearest) return;
      // In the paludarium only a plant rooted in the bed is a stem to climb, a reed or a papyrus standing
      // out of the water: the moss and the sprays up on the roots and stones have nothing under them.
      if(wet && (p.y>floor+.3 || p.top<waterLevel+2*a.halfX+.4)) return;
      // A reed holds one frog at a time: two on one stem would sit inside each other.
      if(wet && actors.some(b=>b!==a && (b.stemClimb?.stemX===p.x && Math.abs(b.stemClimb.plane-p.z-.15)<1e-6
        || b.intent==='stem' && b.stem?.x===p.x && Math.abs(b.stem.plane-p.z-.15)<1e-6))) return;
      // It sets out from a little in front of the stem, as close as there is room; the last steps to the
      // stem may brush through the leaves.
      for(const off of [.2,.5,.9]) {
        const plane=p.z+(p.slope ? .035 : .15);
        const x=p.x, z=plane+a.halfX+off;
        if(!allowedPlace(a,x,z) || z>6.6) continue;
        const base=baseHeight(a,floorAt(x,z));
        if(!obstacleFree(a,x,z,base,x,z,base,Math.PI/2)) continue;
        nearest=score; far=d2; best={ x, z, plane, reach, pad, slope:p.slope,host:p.species };
        return;
      }
    };
    if(habit?.cane) {
      for(const p of ecology.stalks ?? []) {
        const d2=(p.x-a.x)**2+(p.z-a.z)**2;
        if(d2<=habit.reach**2 && !actors.some(b=>b!==a && (b.stemClimb?.stemX===p.x || b.intent==='stem' && b.stem?.x===p.x))) consider(p,d2);
      }
    } else ecology.plants.nearby(a.x,a.z,habit?.reach ?? 6,consider);
    if(!best) return false;
    a.goalX=best.x; a.goalZ=best.z; a.intent='stem'; a.stem=best;
    a.thinkAt=clock+4+Math.sqrt(far)/Math.max(.05,a.gait[0]*a.pace*.6);
    return true;
  }
  // Swim towards the open water in front of an exposed shelf. A second
  // painted turtle can follow, provided its shell will clear the first one.
  function seekShelf(a) {
    const painted=a.info.id==='paintedTurtle';
    if((painted && daylight<.5) || clock<(a.shelfAt ?? 0) || a.afraid) return false;
    for(const path of shelves) {
      if((!painted && path.piece!=='wetLog') || (painted ? path.center.y<waterLevel-.08 || path.center.y>waterLevel+.65
        : path.center.y>waterLevel-a.maxY-.18) || (path.taken && !(painted && path.basking)) || path.basking>=2) continue;
      const {x,z}=path.center;
      if(Math.hypot(x-a.x,z-a.z)>17) continue;
      let slot=0;
      if(painted && path.length>1.8) {
        const first=path.points[0];
        slot=Math.hypot(first.x-a.x,first.z-a.z)<Math.hypot(x-a.x,z-a.z)?.075:.925;
      }
      let occupied=false;
      for(const b of actors) {
        if(b.shelf?.path!==path && b.visit?.shelf!==path) continue;
        const other=b.shelf?.t ?? b.visit.slot;
        if(occupied || !slot || !other || path.length*.85<(a.halfX+b.halfX)*.96) { slot=-1; break; }
        occupied=true;
        slot=other<.5?.925:.075;
      }
      if(slot<0) continue;
      const foot=slot?sampleHabitatSupport(path,slot,supportPoint):path.center;
      const p=inBounds(a,foot.x,foot.z+(painted?2.6:a.z>z?2:-2));
      if(!allowedPlace(a,p.x,p.y)) continue;
      a.goalX=p.x; a.goalZ=p.y; a.goalLevel=painted?.88:0; a.levelTime=4; a.intent='approachLog';
      a.thinkAt=clock+5+2*Math.hypot(p.x-a.x,p.y-a.z);
      a.visit={intent:a.intent,x:p.x,z:p.y,until:a.thinkAt,piece:path.node,shelf:path,slot};
      return true;
    }
    return false;
  }
  // A submerged rock or log is sampled from the triangles of the placed
  // furniture. Preserve the approach in open water for a safe way back.
  function boardShelf(a) {
    const painted=a.info.id==='paintedTurtle', shrimp=a.info.id==='amano';
    if(!painted && !shrimp && a.info.id!=='muskTurtle') return;
    if(clock<(a.shelfAt ?? 3+a.phase) || clock<(a.shelfScan ?? 0) || a.breathing || a.maneuver || a.rest || a.backOff || a.intent==='log'
      || (a.visit && !a.visit.shelf) || a.afraid || a.floor>waterLevel-.5 || (painted && daylight<.5)) return;
    a.shelfScan=clock+1.4;
    let best=null, nearest=painted?4.6:3.5;
    for(const path of shelves) {
      if(!painted && (shrimp ? path.piece==='stumpIsland' : path.piece!=='wetLog')) continue;
      const p=path.center;
      if(painted ? p.y<waterLevel-.08 || p.y>waterLevel+.65 : p.y>waterLevel-a.maxY-.18) continue;
      if(path.taken && !(painted && path.basking)) continue;
      if(Math.hypot(p.x-a.x,p.z-a.z)>nearest+path.length) continue;
      const uphill=path.points[0].y<path.points[8].y;
      for(const t of painted?[.075,.925]:shrimp?[.36,.64]:[uphill?.24:.76]) {
        if(a.visit?.slot && (a.visit.shelf!==path || t!==a.visit.slot)) continue;
        const point=sampleHabitatSupport(path,t,supportPoint);
        if(painted && path.piece!=='wetLog' && (point.y<waterLevel || point.y>waterLevel+.65)) continue;
        const d=Math.hypot(point.x-a.x,point.z-a.z);
        if(d>nearest || d<.65 || point.y-a.base>2.2 || point.y-a.base<-.75) continue;
        if(painted && actors.some(b=>b.shelf?.path===path && Math.abs(t-b.shelf.t)*path.length<(a.halfX+b.halfX)*.96)) continue;
        const top=point.y-a.sole+.008;
        if(!painted && top+a.maxY+.12>waterLevel) continue;
        // Approach from above the lip, clear of branches and overhanging stones.
        const lift=Math.max(a.base,top)+.12;
        if(!scenery.clear(from.set(a.x,lift+a.maxY*.55,a.z),to.set(point.x,lift+a.maxY*.55,point.z),.09,.09,.09)) continue;
        nearest=d;
        best={path,t,uphill,x:a.x,y:a.base,z:a.z,pitch:a.pitch,yaw:Math.atan2(a.z-point.z,point.x-a.x),
          span:Math.max(1.25,(d+Math.abs(a.base-top)*.7)/(shrimp?1.7:1.04)),lift,u:0,stage:'rise'};
      }
    }
    if(!best) return;
    best.path.taken=true;
    if(painted) best.path.basking=(best.path.basking ?? 0)+1;
    a.shelf=best; a.intent='board'; a.planIn=0; a.visit=null;
  }
  function shelfStep(a,dt,summoned) {
    const g=a.shelf, path=g.path, shrimp=a.info.id==='amano', painted=a.info.id==='paintedTurtle';
    if((summoned || g.quick) && g.stage!=='leave') { g.stage='leave'; g.quick=true; }
    if(painted && g.stage==='leave' && g.u===1) g.dive=true;
    const walking=g.stage==='walk', still=g.stage==='hold', returning=g.stage==='leave';
    if(walking) {
      const end=g.uphill?.76:.24;
      g.t=approach(g.t,end,dt*.33/path.length);
      if(g.t===end) { g.stage='hold'; g.wait=2; }
    }
    const p=sampleHabitatSupport(path,g.t,supportPoint);
    const top=p.y-a.sole+.008, start=path.points[0], end=path.points[8];
    const axis=Math.atan2(start.z-end.z,end.x-start.x)+(g.uphill?0:Math.PI);
    const slope=Math.atan2(Math.abs(end.y-start.y),path.length);
    const yaw=still || walking ? (shrimp?g.yaw:axis) : returning && !shrimp ? Math.atan2(a.z-g.z,g.x-a.x) : g.yaw;
    a.heading+=clamp(wrap(yaw-a.heading),-dt*2.7,dt*2.7);
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    if(still) {
      g.wait-=dt; a.rest=Math.max(.15,g.wait); a.restFor=painted?'bask':shrimp?'graze':'log';
      if(g.wait<=0) g.stage='leave';
    } else a.rest=0;
    if(returning) g.u=Math.max(0,g.u-dt/(g.quick ? Math.max(.65,g.span*.42) : g.span));
    else if(!walking && !still) {
      g.u=Math.min(1,g.u+dt/g.span);
      if(g.u===1) {
        g.stage=shrimp || painted?'hold':'walk';
        g.wait=painted?18:4;
        if(painted) onContact?.(a.x,waterLevel,a.z,a.scale);
      }
    }
    const s=smoothUnit(g.u), along=smoothUnit(clamp((g.u-.24)/.76,0,1));
    a.x=lerp(g.x,p.x,along); a.z=lerp(g.z,p.z,along);
    // Drop the nose into the water as soon as the shell clears the rim.
    // On the way in, rise first to clear the side of the trunk.
    const height=lerp(lerp(g.y,g.lift,smoothUnit(Math.min(1,g.u*2.5))),top,s);
    a.base=a.y=g.dive ? lerp(g.y,top,smoothUnit(clamp((along-.12)/.77,0,1))) : height;
    a.floor=floorAt(a.x,a.z);
    const rise=Math.sin(Math.PI*g.u);
    const pitch=lerp(g.pitch,slope*Math.cos(axis-a.heading),s)+rise*(returning && !shrimp?-.5:.44);
    a.pitch=approach(a.pitch,pitch,dt*2.7);
    const travel=Math.hypot(a.x-a.oldX,a.z-a.oldZ,a.y-a.oldY);
    a.velocity=travel/dt; a.amplitude=approach(a.amplitude,Math.min(1,a.velocity*2),dt*5);
    a.beat+=TAU*travel/(a.stride*a.scale);
    if(shrimp) a.fold=approach(a.fold,still?-1:returning && g.quick?rise:0,dt*6);
    else {
      a.paddle=1-s; a.immersion=clamp((waterLevel-a.base)/(.8*a.maxY),0,1);
    }
    population.place(a);
    if(returning && g.u===0) {
      if(painted) path.basking--;
      if(!path.basking) path.taken=false;
      a.shelf=null; a.shelfAt=clock+14+a.phase; a.intent='explore'; a.planIn=0; a.thinkAt=clock;
      a.rest=0; a.restFor=null; a.velocity=0;
      if(painted) onContact?.(a.x,waterLevel,a.z,a.scale);
    }
  }
  function reedMargin(a) {
    if(!ecology?.reeds?.length || clock<(a.marginAt ?? 0)) return false;
    a.marginAt=clock+8+a.phase;
    let nearest=Infinity, best=null;
    for(const reed of ecology.reeds) {
      const p=inBounds(a,reed.x,channelZ(reed.x)-3.1);
      const d=Math.hypot(p.x-a.x,p.y-a.z);
      if(d<1.6 || d>=nearest || !allowedPlace(a,p.x,p.y)) continue;
      nearest=d; best={x:p.x,z:p.y};
    }
    if(!best) return false;
    a.goalX=best.x; a.goalZ=best.z; a.intent='margin'; a.thinkAt=clock+3+nearest;
    a.visit={...best,intent:a.intent,until:a.thinkAt};
    return true;
  }
  // The basking log, read once: its foot in the water, its direction up along it, how steep it is, how far
  // along its top runs under the water, and the heading up it.
  function logLine(log) {
    if(log.length) return log;
    const dx=log.x1-log.x0, dy=log.y1-log.y0, dz=log.z1-log.z0, length=Math.hypot(dx,dy,dz);
    const slope=Math.asin(dy/length), top=log.r/Math.cos(slope);
    return Object.assign(log,{ length, ux:dx/length, uy:dy/length, uz:dz/length, slope, top, up:Math.atan2(-dz,dx),
      wet:clamp((waterLevel-log.y0-top)/(dy/length),0,length) });
  }
  // A point on the top of the log, `s` metres up from its foot.
  const onLog=(log,s)=>({ x:log.x0+log.ux*s, y:log.y0+log.uy*s+log.top, z:log.z0+log.uz*s });
  // A turtle swims to the foot of the basking log now and then in the day, when no other is on it, and hauls
  // out onto it (logStep). It sets off only from the water: out on the bank it would walk there the whole way
  // round the shore at its slow pace on land, and often gave up on the way.
  function seekLog(a) {
    const habit=LOG_BASKERS[a.info.id];
    if(!habit || !a.amphibious || !ecology?.logs?.length || daylight<.5 || a.afraid || (a.immersion ?? 1)<.5
      || clock<(a.logAt ?? 30+a.phase*8)) return false;
    a.logAt=clock+habit.every*(.8+a.phase/TAU*.5);
    const log=logLine(ecology.logs[0]);
    if(actors.some(b=>b!==a && (b.logClimb || b.intent==='log'))) return false;
    // It comes up to the log from beyond its foot, in line with it, clear of the wood under the water, and
    // reaches onto it where its front comes to the waterline of the log.
    const start=Math.max(.2,log.wet-a.halfX*1.15), foot=onLog(log,0), level=Math.hypot(log.ux,log.uz), back=a.halfX+.45;
    const at={ x:foot.x-log.ux/level*back, z:foot.z-log.uz/level*back };
    if(Math.hypot(at.x-a.x,at.z-a.z)>22 || !allowedPlace(a,at.x,at.z)) return false;
    // It swims there near the surface.
    a.goalX=at.x; a.goalZ=at.z; a.intent='log'; a.logStart=start; a.goalLevel=.87; a.levelTime=3;
    a.thinkAt=clock+6+3.5*Math.hypot(at.x-a.x,at.z-a.z)/Math.max(.1,a.gait[0]*a.pace);
    // Like a visit for a need, the aim holds through detours and second thoughts until that time runs out.
    a.visit={ intent:'log', x:at.x, z:at.z, until:a.thinkAt, drinkFrom:null, den:null };
    return true;
  }
  // On the log: it reaches up onto the wood with its forelegs while the hind legs still paddle, hauls itself
  // out along it, walks up to where the log is dry, basks, then turns to the water and slides off the side.
  // The body follows the top of the log, pitched to its slope; the turtle's fold channel says how far the
  // forelegs hold the wood rather than paddle.
  function logStep(a,dt) {
    const g=a.logClimb, log=logLine(ecology.logs[0]), walk=a.gait[0]*a.pace*.35;
    const lift=.008-a.sole, water=(depth)=>clamp(depth/Math.max(.05,a.maxY*.8),0,1);
    const fromX=a.x, fromZ=a.z, fromYaw=a.heading;
    let speed=a.velocity;
    const place=(s)=>{ const p=onLog(log,s); a.x=p.x; a.z=p.z; a.base=p.y+lift; };
    // On the slope, facing `heading`: pitched up the log as far as it faces up it, rolled as far as it faces across.
    const attitude=(heading)=>{
      const d=heading-log.up, p=Math.asin(Math.sin(log.slope)*Math.cos(d));
      return { pitch:p, roll:Math.asin(clamp(-Math.sin(log.slope)*Math.sin(d)/Math.cos(p),-1,1)) };
    };
    if(g.stage==='rise') {
      // From the depth it swam at, it first comes up under the surface below the foot of the log, turning to
      // face up it and paddling, the front raised.
      const top=waterLevel-a.maxY*.6, rise=top-a.base;
      a.base+=clamp(rise,-dt*.5,dt*.5);
      a.heading+=clamp(wrap(log.up-a.heading),-dt*1.2,dt*1.2);
      // Only turning to line up, it pauses to turn (declared, as on a reed).
      if(Math.abs(rise)<.05) a.rest=.2;
      a.pitch=approach(a.pitch,Math.abs(rise)>.05 ? .35*Math.sign(rise) : 0,dt*.8); a.roll=approach(a.roll,0,dt*2);
      speed=approach(speed,walk*.4,dt); a.paddle=1; a.immersion=1;
      if(Math.abs(rise)<.02 && Math.abs(wrap(log.up-a.heading))<.05)
        Object.assign(g,{ stage:'reach', u:0, x0:a.x, z0:a.z, y0:a.base, h0:a.heading, p0:a.pitch,
          span:Math.max(1.4,Math.hypot(onLog(log,g.s).x-a.x,onLog(log,g.s).z-a.z)/.5) });
    } else if(g.stage==='reach' || g.stage==='haul') {
      // Reaching, the front comes up onto the wood where it leaves the water, the body raised at the front
      // beyond the slope; hauling, it goes up along the log until its hind end is out, the forelegs walking on
      // the wood and the hind legs paddling until they leave the water.
      const reach=g.stage==='reach';
      g.u=Math.min(1,g.u+dt/(reach ? g.span : 2.6)); a.rest=0;
      const u=smoothUnit(g.u);
      if(reach) {
        const p=onLog(log,g.s);
        a.x=lerp(g.x0,p.x,u); a.z=lerp(g.z0,p.z,u); a.base=lerp(g.y0,p.y+lift,u);
        a.heading=g.h0+wrap(log.up-g.h0)*u; a.pitch=lerp(g.p0,log.slope+.28,u); g.grip=u;
        speed=walk*.6;
      } else {
        place(lerp(g.s,g.to,u)); a.heading=log.up; a.pitch=log.slope+.28*(1-u); g.grip=1-u;
        speed=walk;
      }
      a.roll=approach(a.roll,0,dt*2);
      const tail=a.base-Math.sin(a.pitch)*a.halfX*.8;
      a.paddle=water(waterLevel-tail); a.immersion=Math.max(a.paddle,water(waterLevel-a.base));
      if(g.u>=1 && reach) Object.assign(g,{ stage:'haul', u:0, to:Math.min(log.length-a.halfX*1.05,log.wet+a.halfX*.95) });
      else if(g.u>=1) Object.assign(g,{ stage:'up', s:g.to, to:Math.max(g.to,log.length-a.halfX*1.1-a.phase*.05) });
    } else if(g.stage==='up') {
      speed=approach(speed,walk,dt); a.rest=0;
      g.s=Math.min(g.to,g.s+speed*dt); place(g.s); a.heading=log.up; a.pitch=log.slope; a.roll=0;
      a.paddle=0; a.immersion=water(waterLevel-a.base);
      if(g.s>=g.to) Object.assign(g,{ stage:'bask', wait:LOG_BASKERS[a.info.id].bask*(1+a.phase/TAU*.2) });
    } else if(g.stage==='bask') {
      // Basking: a declared rest, which warms it. Halfway it shifts a few steps along the log, back down it,
      // settling again, as a basking turtle does now and then.
      speed=approach(speed,0,dt*2); g.wait-=dt; a.rest=Math.max(.4,g.wait); a.restFor='bask';
      if(g.wait<=0) Object.assign(g,g.shifted ? { stage:'turn' } : { stage:'shift', to:g.s-.35, shifted:true });
    } else if(g.stage==='shift') {
      speed=approach(speed,walk*.7,dt*2); a.rest=0;
      g.s=Math.max(g.to,g.s-speed*dt); place(g.s); a.restFor='bask';
      if(g.s<=g.to) Object.assign(g,{ stage:'bask', wait:LOG_BASKERS[a.info.id].bask*(1+a.phase/TAU*.2) });
    } else if(g.stage==='turn') {
      // It turns to face the water, a walking turn on the spot, declared like the bask before it.
      // Turning, it steps over towards the edge of the log on the water side.
      const aim=-Math.PI/2, left=wrap(aim-a.heading), step=dt*(g.quick ? 2.4 : .9);
      a.heading+=clamp(left,-step,step); a.rest=.2; speed=approach(speed,walk*.5,dt*2);
      Object.assign(a,attitude(a.heading));
      g.edge=Math.min(.22,(g.edge ?? 0)+dt*(g.quick ? .3 : .1)); place(g.s); a.z+=g.edge;
      if(Math.abs(wrap(aim-a.heading))<.02) {
        // It comes down just under the surface, where it swims on.
        const p=inBounds(a,a.x,a.z+a.halfZ+log.r+.6);
        Object.assign(g,{ stage:'drop', u:0, x0:a.x, z0:a.z, y0:a.base, x1:p.x, z1:p.y, y1:baseHeight(a,floorAt(p.x,p.y),.87), p0:a.pitch, r0:a.roll });
      }
    } else if(g.stage==='drop') {
      // Off the side, nose first, into the water.
      g.u=Math.min(1,g.u+dt/1.1); a.rest=0;
      const u=smoothUnit(g.u);
      a.x=lerp(g.x0,g.x1,u); a.z=lerp(g.z0,g.z1,u); a.base=lerp(g.y0,g.y1,u)+.15*Math.sin(Math.PI*u)*(1-u);
      a.pitch=lerp(g.p0,0,u)-.45*Math.sin(Math.PI*u); a.roll=lerp(g.r0,0,u);
      speed=walk; a.paddle=water(waterLevel-a.base); a.immersion=a.paddle;
      if(g.u>=1) {
        onContact?.(a.x,waterLevel,a.z,a.scale);
        a.logClimb=null; a.pitch=a.oldPitch=0; a.roll=a.oldRoll=0; a.level=a.goalLevel=.87; a.levelTime=1;
        a.floor=floorAt(a.x,a.z); a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock;
        a.logAt=Math.max(a.logAt ?? 0,clock+LOG_BASKERS[a.info.id].every*(.6+a.phase/TAU*.4));
        a.velocity=speed; destination(a); population.place(a);
        return;
      }
    }
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.velocity=speed; a.amplitude=lerp(a.amplitude,Math.min(1,speed/Math.max(.01,walk)),.18);
    // Feet on the wood step as far as the body goes along its heading, backwards as it shifts back down the
    // log, and round the outside of its turn to the water, so that a planted foot stays where it was put
    // down; legs in the water paddle at the pace. Stepping at the pace, the feet slid most of a stride as
    // it shifted back and turned.
    const along=((a.x-fromX)*Math.cos(a.heading)-(a.z-fromZ)*Math.sin(a.heading))/a.scale;
    const pivot=Math.abs(wrap(a.heading-fromYaw))*a.halfZ/a.scale;
    a.beat+=lerp(TAU*(along+Math.sign(along || 1)*pivot)/a.stride,TAU*speed*dt/(a.stride*a.scale),a.paddle ?? 0);
    a.y=a.base; a.floor=floorAt(a.x,a.z);
    population.place(a);
  }
  // From the top of a reed, a spot to leap to: out in front of the stem and to one side, on the water or
  // the bank, clear of the scenery along the way. null if there is none.
  function stemLeap(a) {
    const side=a.phase>Math.PI ? 1 : -1;
    for(const [turn,reach] of LEAP_SPOTS) {
      const yaw=-Math.PI/2+side*turn, x=a.x+Math.cos(yaw)*reach, z=a.z-Math.sin(yaw)*reach;
      const p=inBounds(a,x,z);
      if(Math.hypot(p.x-x,p.y-z)>.05 || !allowedPlace(a,p.x,p.y)) continue;
      const base=baseHeight(a,floorAt(p.x,p.y));
      if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      // The way down is clear once the frog is out of the clump it holds on to, from a third of the leap
      // on, or from half of it for a reed in a wide clump of leaves.
      const mid=a.maxY*.5, lift=Math.max(base,a.base-.4);
      to.set(p.x,lift+mid,p.y);
      const clearOf=(k)=>scenery.clear(from.set(lerp(a.x,p.x,k),lerp(a.base,lift,k)+mid,lerp(a.z,p.y,k)),to,a.halfZ*.75,a.maxY*.42,a.halfZ*.75);
      if(!clearOf(.35) && !clearOf(.5)) continue;
      return { x:p.x, z:p.y, yaw };
    }
    return null;
  }
  // A frog's leap down off a rock or a reed, into the water or onto the bank below: launched LEAP_SLOPE steep
  // at a steady pace across, it rises and falls under the pull its ordinary hops fall under, and from high up
  // it falls no faster than the air lets it, so that it never moves faster than LEAP_SPEED. Earlier the leap
  // took a set time, its height came down at a steady 1.6 m/s, and from a high rock it was still sliding
  // straight down after it had arrived.
  function leapDown(a,high,x,z,yaw) {
    const low=baseHeight(a,floorAt(x,z)), span=Math.hypot(x-a.x,z-a.z);
    let gravity=8*a.jumpHeight/a.flightTime**2, rise=0, fall=0;
    let time=Math.sqrt(2*Math.max(LEAP_SLOPE*span*.5,LEAP_SLOPE*span+high-low)/gravity);
    // The time sets the pace across, the pace the push up and the fall the air allows, and those the time
    // again: a few rounds settle it.
    for(let round=0;round<8;round++) {
      const run=Math.min(LEAP_RUN,span/time);
      rise=Math.max(LEAP_SLOPE*run,1.15*Math.sqrt(2*gravity*Math.max(0,low-high))); fall=Math.sqrt(LEAP_SPEED**2-run*run);
      time=lerp(time,leapTime(high,low,rise,gravity,fall),.6);
    }
    time=leapTime(high,low,rise,gravity,fall);
    const fastest=Math.hypot(span/time,Math.max(rise,Math.min(fall,gravity*time-rise)));
    // Too far for the pace it may go (a long leap with little drop): a lighter pull keeps it up long enough,
    // in one plain arc, fastest as it comes down.
    if(fastest>LEAP_SPEED) {
      const run=LEAP_SPEED/Math.hypot(1,LEAP_SLOPE+2*Math.max(0,high-low)/span);
      time=span/run; rise=LEAP_SLOPE*run; fall=Infinity;
      gravity=Math.max(.5,2*(rise*time+high-low)/time**2);
    }
    // How the one step cycle of the leap is laid out over it: the push takes the first tenth of a second,
    // the fold of the hind legs and the reach of the forelegs the last quarter. The push also turns the body
    // from its attitude at the start to that of its path, so where that is a large turn (nose down on a
    // steep bank into a leap thrown up) it takes as long as turning at 5 radians a second: in a tenth of a
    // second a frog leaping off the bank turned a quarter of a radian in one frame.
    const launch=clamp(.8*Math.atan2(rise,Math.max(.05,span/time)),-.95,.6), push=Math.max(.1,Math.abs(launch-a.pitch)/5);
    a.leapArc={ from:high, to:low, rise, gravity, fall, time, beat:a.beat, pitch:a.pitch,
      push:Math.min(.3,push/time), fold:Math.min(.45,.26/time) };
    a.climbOffset=0; a.climbHold=0;
    a.launchYaw=yaw; a.flightScale=time/a.flightTime; a.launchSpeed=span/time; a.jumpPhase=0; a.jumpWait=0;
    return time;
  }
  // How long a leap thrown up at `rise` m/s takes to come down from `from` to `to`, falling at most `fall` m/s.
  function leapTime(from,to,rise,gravity,fall) {
    const top=(rise+fall)/gravity, low=from+rise*top-gravity*top*top/2;
    if(low<to) return (rise+Math.sqrt(Math.max(0,rise*rise+2*gravity*(from-to))))/gravity;
    return top+(low-to)/fall;
  }
  // Its height above the ground at a point of the leap, and how fast that height changes. It reaches the
  // fastest fall the air allows at `top` seconds, and goes on at that speed.
  function leapAt(arc,u,speed) {
    const t=u*arc.time, top=(arc.rise+arc.fall)/arc.gravity;
    if(t<=top) return speed ? arc.rise-arc.gravity*t : arc.from+arc.rise*t-arc.gravity*t*t/2;
    return speed ? -arc.fall : arc.from+arc.rise*top-arc.gravity*top*top/2-arc.fall*(t-top);
  }
  const leapHeight=(arc,u)=>u>=1 ? arc.to : leapAt(arc,u,false);
  const leapRise=(arc,u)=>leapAt(arc,u,true);
  // How far through its one step cycle a leaping frog is. The hind legs straighten in the push (the cycle's
  // fullest stretch comes at LEAP_STRETCH), stay stretched out behind through the flight, and fold under it
  // in the last part, as the forelegs reach out for the water or the ground. Before, the leap ran seven of
  // its hop cycles, the wing beats of a ground bird's short flight, and the legs kicked all the way down.
  const leapCycle=(arc,u)=>u<1-arc.fold ? LEAP_STRETCH*smoothUnit(u/arc.push)
    : lerp(LEAP_STRETCH,1,smoothUnit((u-1+arc.fold)/arc.fold));
  // The leap itself: off the stem in one arc, landing on the water or the bank below.
  function leapFromStem(a) {
    const g=a.stemClimb, {x,z,yaw}=g.leap, high=a.base;
    a.stemClimb=null; a.hops=g.hops; a.heading=a.oldYaw=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
    const time=leapDown(a,high+(a.climbOffset ?? 0),x,z,yaw);
    a.goalX=x; a.goalZ=z; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+4; a.course=yaw; a.hasCourse=true;
    a.ghostUntil=clock+time+.3; a.ghostReason='dive';
    population.place(a);
  }
  const smoothUnit=(u)=>{ const t=clamp(u,0,1); return t*t*(3-2*t); };
  // A beetle walking along lifts off for a short flight to a spot a few metres on, ahead or to one side.
  // A sprint into a clump of plants a few metres off, ahead of it rather than behind, with a clear way
  // there; false if there is none.
  function bolt(a) {
    if(!ecology) return false;
    let score=Infinity, gx=0, gz=0;
    ecology.plants.nearby(a.x,a.z,4.5,(p,d2)=>{
      if(d2<1.6*1.6 || p.top-floorAt(p.x,p.z)<.45) return;
      const yaw=Math.atan2(a.z-p.z,p.x-a.x), cost=.25*d2-1.5*Math.cos(yaw-a.heading);
      if(cost>=score) return;
      // To the near edge of the clump, where the leaves close over it.
      const q=inBounds(a,p.x-.35*Math.cos(yaw),p.z+.35*Math.sin(yaw)), x=q.x, z=q.y, base=baseHeight(a,floorAt(x,z));
      if(!allowedPlace(a,x,z) || !obstacleFree(a,a.x,a.z,a.base,x,z,base,yaw)) return;
      score=cost; gx=x; gz=z;
    });
    if(score===Infinity) return false;
    a.goalX=gx; a.goalZ=gz; a.intent='bolt'; a.planIn=0;
    a.dashUntil=clock+Math.hypot(gx-a.x,gz-a.z)/Math.max(.1,a.gait[0]*a.pace*2)+.5; a.thinkAt=a.dashUntil+1;
    return true;
  }
  function takeOff(a) {
    a.buzzAt=clock+18+a.phase*4;
    if(a.info.id==='scarab') {
      if(daylight>.3) return false;
      const spark=forest.light(a);
      if(!spark) { a.buzzAt=clock+2; return false; }
      const yaw=Math.atan2(a.z-spark.z,spark.x-a.x);
      const span=Math.min(3.4,Math.hypot(spark.x-a.x,spark.z-a.z));
      const p=inBounds(a,a.x+span*Math.cos(yaw),a.z-span*Math.sin(yaw)), end=baseHeight(a,floorAt(p.x,p.y));
      if(!allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,end,p.x,p.y,end,yaw)) return false;
      a.buzz={spark,x0:a.x,z0:a.z,b0:a.y,x1:p.x,z1:p.y,b1:end,u:0,time:1.55+span*.28,
        height:Math.min(2.6,Math.max(.7,spark.base-a.base)),yaw,pitch0:a.pitch};
      a.gesturePending={name:'elytra',free:true};
      return true;
    }
    if(vivarium && (a.info.id==='sunBeetle' || a.info.id==='flowerChafer')) {
      const route=vivarium.nearest(a,6.5);
      if(route) {
        const {x,y,z}=route.center, span=Math.hypot(x-a.x,z-a.z);
        a.lastPlant=route.host;
        a.buzz={pad:route,x0:a.x,z0:a.z,b0:a.y,x1:x,z1:z,b1:y-a.sole,u:0,time:1.15+span*.38,
          height:.55+span*.12,yaw:Math.atan2(a.z-z,x-a.x),pitch0:a.pitch};
        if(a.info.id!=='sunBeetle') a.gesturePending={name:'elytra',free:true};
        return true;
      }
    }
    if(a.info.id==='reedBeetle' && ecology?.pads?.length) {
      let pad,span=4.2;
      for(const p of ecology.pads) {
        const d=Math.hypot(p.x-a.x,p.z-a.z);
        if(d<1 || d>=span || Math.abs(p.x)>visibleWidth(p.z)*.91 || actors.some(b=>b.buzz?.pad===p)) continue;
        const base=p.top-a.sole;
        if(!obstacleFree(a,p.x,p.z,base,p.x,p.z,base)) continue;
        pad=p; span=d;
      }
      if(pad) {
        a.buzz={pad,x0:a.x,z0:a.z,b0:a.y,x1:pad.x,z1:pad.z,b1:pad.top-a.sole,u:0,time:1.2+span*.34,
          height:.48+span*.15,yaw:Math.atan2(a.z-pad.z,pad.x-a.x),pitch0:a.pitch};
        a.gesturePending={name:'elytra',free:true};
        return true;
      }
    }
    for(const turn of [0,.5,-.5,.9,-.9]) {
      for(const reach of [2.6,1.9]) {
        const yaw=a.heading+turn, p=inBounds(a,a.x+Math.cos(yaw)*reach,a.z-Math.sin(yaw)*reach);
        const floor=floorAt(p.x,p.y), base=baseHeight(a,floor);
        if(Math.hypot(p.x-a.x,p.y-a.z)<1.2 || !allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
        const span=Math.hypot(p.x-a.x,p.y-a.z);
        // It takes off from where its body is, still part of the way up a root it is coming down from.
        a.buzz={ x0:a.x, z0:a.z, b0:a.base+(a.climbOffset ?? 0), x1:p.x, z1:p.y, b1:base, u:0, time:1.1+span*.28, height:.45+span*.14,
          yaw:Math.atan2(a.z-p.y,p.x-a.x), pitch0:a.pitch };
        a.climbOffset=0; a.climbRamp=0; a.climbHold=0;
        if(a.info.id!=='sunBeetle') a.gesturePending={ name:'elytra', free:true };
        a.ghostUntil=Math.max(a.ghostUntil,clock+a.buzz.time+.3); a.ghostReason='flight';
        return true;
      }
    }
    return false;
  }
  // A frog springs from open water onto a nearby floating leaf. Share the
  // actual leaf with the beetles and take the same clear arc back to water.
  function padLeap(a) {
    a.padAt=clock+1.6;
    let pad, nearest=2.35*a.scale+.65;
    for(const p of ecology.pads) {
      const d=Math.hypot(p.x-a.x,p.z-a.z);
      if(d<.42 || d>=nearest || Math.abs(p.x)>visibleWidth(p.z)*.9 || p.z>6.8 ||
        floorAt(p.x,p.z)>waterLevel-.08 || actors.some(b=>b.buzz?.pad===p)) continue;
      const high=p.top-a.sole+.38;
      if(!scenery.clear(from.set(a.x,high,a.z),to.set(p.x,high,p.z),a.halfZ,.13,a.halfZ)) continue;
      pad=p; nearest=d;
    }
    if(!pad) return false;
    const yaw=Math.atan2(a.z-pad.z,pad.x-a.x), aim=.15+Math.abs(wrap(yaw-a.heading))/5;
    a.buzz={pad,frog:true,x0:a.x,z0:a.z,b0:a.base,x1:pad.x,z1:pad.z,b1:pad.top-a.sole,u:0,
      time:.4+.17*nearest,height:.23+.11*nearest,yaw,pitch0:a.pitch,aim,aimFor:aim};
    a.padAt=clock+24+a.phase;
    return true;
  }
  // A bank runner can flutter up to a dry branch, even where it cannot
  // walk up the end of it. Keep the point on the bank for the return trip.
  function wagtailFlight(a) {
    a.buzzAt=clock+4+a.phase;
    let path, nearest=7;
    for(const route of supports) {
      if((!route.furniture && route.piece!=='rootArch') || route.kind!=='wood' || route.taken || route.steep || route.center.y<waterLevel+.08) continue;
      const {x,y,z}=route.center, d=Math.hypot(x-a.x,z-a.z);
      if(d<.6 || d>=nearest || (route.piece!=='rootArch' && !holdsAnimal(a,route,true)) || !supportRoomAt(a,x,z,y-a.sole,route.node)) continue;
      const high=Math.max(a.base,y-a.sole)+.55;
      if(!scenery.clear(from.set(a.x,high,a.z),to.set(x,high,z),a.halfZ,.13,a.halfZ)) continue;
      path=route; nearest=d;
    }
    if(!path) return false;
    const {x,y,z}=path.center;
    path.taken=true;
    a.buzz={pad:{path,center:path.center,piece:path.piece},x0:a.x,z0:a.z,b0:a.base,x1:x,z1:z,b1:y-a.sole,
      u:0,time:.85+nearest*.35,height:.48+nearest*.11+.4*Math.abs(y-a.sole-a.base),yaw:Math.atan2(a.z-z,x-a.x),pitch0:a.pitch};
    a.buzzAt=clock+29+a.phase;
    return true;
  }
  // A harlequin walks on the litter, but can spring onto the low, outer end of a kapok root.
  // Reserve the entire root for the visit and return to the same patch of ground.
  function rootVisit(a) {
    a.rootAt=clock+4+a.phase;
    let pad, nearest=2.2;
    for(const path of supports) {
      if(path.piece!=='buttress' || path.steep || path.taken) continue;
      const t=path.points[0].y<path.points[8].y ? .16 : .84;
      const p=sampleHabitatSupport(path,t,supportPoint), d=Math.hypot(p.x-a.x,p.z-a.z);
      const rise=p.y-a.sole-a.base;
      if(d<.28 || d>nearest || rise<.06 || rise>1.15) continue;
      // Take off on the exposed side of the root rather than through the trunk.
      const far=path.points[t<.5 ? 8 : 0];
      if((far.x-p.x)*(a.x-p.x)+(far.z-p.z)*(a.z-p.z)>0) continue;
      if(!supportRoomAt(a,p.x,p.z,p.y-a.sole,path.node)) continue;
      pad={piece:path.piece,path,center:p.clone()}; nearest=d;
    }
    if(!pad) return false;
    const {x,y,z}=pad.center, yaw=Math.atan2(a.z-z,x-a.x);
    pad.path.taken=true;
    const aim=.22+Math.abs(wrap(yaw-a.heading))/5;
    a.buzz={pad,x0:a.x,z0:a.z,b0:a.base,x1:x,z1:z,b1:y-a.sole,u:0,time:.42+nearest*.23,
      height:.24+.3*(y-a.sole-a.base),yaw,pitch0:.08,aim,aimFor:aim};
    a.rootAt=clock+20+a.phase;
    return true;
  }
  function buzzStep(a,dt) {
    const f=a.buzz;
    if(f.pad && f.u===1) {
      a.rest=Math.max(0,a.rest-dt);
      if(f.pad.dish && clock>=(f.splashAt ?? 0) && a.rest>.2 && a.rest<2.8) {
        f.splashAt=clock+.38;
        onContact?.(a.x,f.pad.top,a.z,a.scale);
      }
      if(a.rest>0) return;
      // Take the same route back to the departure point. The leaf remains occupied until take-off.
      a.buzz={x0:a.x,z0:a.z,b0:a.base,x1:f.x0,z1:f.z0,b1:f.b0,u:0,time:f.time,height:f.height,
        yaw:wrap(f.yaw+Math.PI),pitch0:0};
      if(a.info.group==='birds') {
        if(f.pad.path) f.pad.path.taken=false;
        desert?.swoop(a,f);
        if(desert && !f.pad.dish && daylight>.5 && clock>=(a.dustAt ?? 0)) a.buzz.dust=true;
        Object.assign(a.buzz,{x1:f.x0,z1:f.z0,b1:f.b0,time:f.time,yaw:wrap(f.yaw+Math.PI)});
      } else if(f.frog) {
        a.buzz.frog=true;
        a.buzz.aim=a.buzz.aimFor=.69;
      } else if(f.pad.piece==='buttress') {
        f.pad.path.taken=false;
        a.buzz.aim=a.buzz.aimFor=.85;
      } else if(a.info.id!=='sunBeetle') a.gesturePending={name:'elytra',free:true};
      return;
    }
    if(f.aim>0) {
      // Before it leaps, a jumping spider turns on the spot to face its prey squarely and holds still a
      // moment, crouched a little, taking aim: a declared pause.
      f.aim=Math.max(0,f.aim-dt); a.rest=Math.max(a.rest,f.aim);
      const turn=clamp(wrap(f.yaw-a.heading),-dt*5,dt*5);
      a.heading+=turn; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      a.velocity=0; a.amplitude=lerp(a.amplitude,0,.2);
      a.y=a.base-.012*a.scale*Math.min(1,(f.aimFor-f.aim)/.15); a.pitch=approach(a.pitch,.08,dt);
      population.place(a);
      return;
    }
    const before=f.u;
    f.u=Math.min(1,f.u+dt/f.time);
    if(a.info.group==='birds') {
      a.fold=approach(a.fold,f.u>.88?1:0,dt*6);
      a.beat+=dt*a.wingRate; a.wingPower=1;
    }
    const s=smoothUnit(f.u);
    a.x=lerp(f.x0,f.x1,s); a.z=lerp(f.z0,f.z1,s);
    a.base=lerp(f.b0,f.b1,s)+4*f.height*f.u*(1-f.u); a.y=a.base;
    // Leaping out of its ambush in the leaf litter, a half-buried frog bursts up out of it.
    if(a.buried) { a.buried=approach(a.buried,0,dt*4); a.y-=a.buried*(a.maxY-a.minY)*.55; }
    const turn=clamp(wrap(f.yaw-a.heading),-dt*4,dt*4);
    a.heading+=turn; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    // Nose up in the air, level again for the landing.
    a.pitch=lerp(f.pitch0,0,Math.min(1,f.u*4))+.5*Math.sin(Math.PI*f.u);
    // Swinging round onto its line it banks into the turn like any flier, inner side low, and flies on level.
    a.roll=lerp(a.roll,-clamp(turn/dt*.1,-.3,.3),1-Math.exp(-dt*8));
    a.velocity=approach(a.velocity,0,dt*3); a.amplitude=lerp(a.amplitude,0,.2);
    if(f.frog) {
      a.beat+=TAU*(f.u-before); a.jumpPhase=f.u; a.amplitude=Math.sin(Math.PI*f.u);
      a.immersion=clamp((waterLevel-a.base-a.sole)/(.6*a.maxY),0,1);
      a.paddle=approach(a.paddle ?? 0,0,dt*7);
    }
    if(f.u>=1) {
      if(f.pad) {
        if(a.info.id==='wheatear' && !f.pad.dish) a.gesturePending={name:'flick',free:true};
        a.pitch=a.roll=a.velocity=0; a.rest=3+a.phase*.35; a.floor=floorAt(a.x,a.z);
        if(a.info.id!=='yellowWagtail') onContact?.(a.x,f.pad.center?.y ?? waterLevel,a.z,a.scale);
      } else {
        a.buzz=null; a.floor=floorAt(a.x,a.z); a.base=a.y=f.b1; a.pitch=0; a.rest=.4+a.phase*.1; a.planIn=0;
        if(f.frog) onContact?.(a.x,waterLevel,a.z,a.scale);
        if(f.dust && daylight>.5 && Math.abs(a.base+a.sole-a.floor)<.08 && !a.cargo) {
          a.rest=3.35; a.restFor='dust'; a.dustAt=clock+55;
          a.gesturePending={name:'roll',free:true};
        }
        destination(a);
      }
    }
    population.place(a);
  }
  // Up a stem the body stands upright in front of it with its belly to the stem: heading away from the
  // viewer, so it shows its back, pitched a quarter turn up, and the roll gives the direction along the
  // stem (0 up, -pi down). Getting on and off, the body goes like a ladder: the head slides up or down
  // the stem while the tail slides along the ground.
  function stemStep(a,dt) {
    // A snail turns as slowly as it creeps.
    const g=a.stemClimb, climb=a.gait[0]*a.pace*.55, turnRate=Math.min(2.4,.5+a.gait[0]*a.pace*5);
    const plane=g.plane-a.sole, length=a.halfX, face=Math.PI/2;
    let speed=a.velocity;
    if(g.stage==='turn') {
      // First it turns to face the stem. A frog walks on its legs while it climbs.
      if(g.hops===undefined) { g.hops=a.hops; a.hops=false; }
      const turn=wrap(face-a.heading);
      a.heading+=clamp(turn,-dt*turnRate,dt*turnRate); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      a.pitch=approach(a.pitch,0,dt*1.5); a.roll=approach(a.roll,0,dt*1.5);
      // A climber that comes to the front of its stem from behind, facing well away from it, walks round
      // in a tight arc, its feet carrying the turn, instead of spinning on the spot for seconds; never
      // past the point where it would meet the stem.
      g.arc??=Math.abs(turn)>.6;
      speed=approach(speed,g.arc ? climb*.8 : 0,dt*1.5);
      if(speed>1e-3) {
        // Already a little past that point, it is not set back: it only goes no further.
        const z=a.z-a.sin*speed*dt;
        a.x+=a.cos*speed*dt; a.z=Math.max(z,Math.min(a.z,plane+length));
        a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
      }
      if(Math.abs(turn)<.04) { a.heading=face; a.cos=0; a.sin=1; g.stage='near'; }
    } else if(g.stage==='near') {
      // Then it walks up to the stem until its snout touches it.
      speed=approach(speed,climb,dt*.8);
      a.z=approach(a.z,plane+length,speed*dt);
      // Stepping across to the stem the arc of its turn took it off.
      a.x=approach(a.x,g.stemX,speed*dt*.5);
      a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
      a.pitch=approach(a.pitch,0,dt*1.5); a.roll=approach(a.roll,0,dt*1.5);
      if(Math.abs(a.z-(plane+length))<1e-4) {
        Object.assign(g,{ stage:'on', u:0, pitch0:a.pitch, ground:a.base, top:g.host==='ginger'?g.reach:Math.min(g.reach,.7+a.phase/TAU*.9),
          span:Math.max(.9,2.8*length/Math.max(.04,a.gait[0]*a.pace)) });
        // Up to a leaf it goes as high as the head reaches the blade; a blade too low for it to stand up under
        // is no leaf to climb to.
        if(g.pad) {
          g.top=g.pad.y-g.ground-2*length;
          if(g.top<.1) { g.pad=null; g.top=Math.min(g.reach,.7+a.phase/TAU*.9); }
        }
        stemLoad(a,true);
      }
    } else if(g.stage==='on' || g.stage==='off') {
      g.u+=dt/g.span;
      const s=smoothUnit(g.u);
      if(g.stage==='on') {
        const angle=s*Math.PI/2;
        a.pitch=angle+(1-s)*g.pitch0; a.z=plane+length*Math.cos(angle); a.base=g.ground+length*Math.sin(angle);
      } else {
        // Head first off the stem: the head comes away along the ground and the tail slides down it.
        const angle=Math.PI/2+s*Math.PI/2;
        a.roll=approach(a.roll,-Math.PI,dt*2);
        a.pitch=angle; a.z=plane-length*Math.cos(angle); a.base=g.ground+length*Math.sin(angle);
      }
      speed=climb*.5;
      if(g.u>=1 && g.stage==='on') g.stage='climb';
      else if(g.u>=1) {
        // Flat on the ground again, facing the viewer: the same attitude, written the usual way, also for
        // the interpolation of this tick, so the body does not flick round.
        a.heading=a.oldYaw=-face; a.pitch=a.oldPitch=0; a.roll=a.oldRoll=0; a.cos=0; a.sin=-1;
        // Down from a stem, it goes about the floor for a while instead of climbing the same stem again.
        const habit=STEM_HABITS[a.info.id];
        stemLoad(a,true); a.stemAt=Math.max(a.stemAt ?? 0,habit ? clock+habit.down*(1+a.phase/TAU) : clock+30+a.phase*6);
        if(g.hops!==undefined) { a.hops=g.hops; a.jumpPhase=1; a.jumpWait=.2; }
        a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor); a.y=a.base; a.stemClimb=null;
        // Whoever walked into the spot below meanwhile, it steps off the stem through them.
        a.ghostUntil=clock+1.5; a.ghostReason='stem';
        a.intent='explore'; a.planIn=0; a.rest=0; destination(a);
        // A vivarium snail creeps on the way it came off, towards the viewer, before it goes where it chose:
        // turning round at once at its creeping pace it would only spin on the spot.
        if(CREEP_OFF.has(a.info.id)) {
          const ahead=inBounds(a,a.x,a.z+.9);
          a.goalX=ahead.x; a.goalZ=ahead.y; a.thinkAt=Math.max(a.thinkAt,clock+3);
        }
        population.place(a); a.velocity=speed;
        return;
      }
    } else if(g.stage==='under' || g.stage==='back' || g.stage==='hang') {
      // Round the attachment of the blade, toes towards its underside. The
      // glass frog backs down the same petiole before turning head first.
      if(g.stage==='hang') {
        speed=0; g.wait-=dt; a.rest=Math.max(.35,g.wait);
        if(g.wait<=0) g.stage='back';
      } else {
        speed=climb*.45; a.rest=0;
        g.u=clamp(g.u+(g.stage==='under'?1:-1)*dt/g.span,0,1);
        const s=smoothUnit(g.u), reach=length*s, yaw=lerp(face,g.pad.yaw,s);
        a.heading=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
        a.pitch=face*(1-s); a.roll=lerp(g.roll,-Math.PI,s);
        a.x=g.stemX+a.cos*reach;
        a.z=plane-a.sin*reach;
        a.base=lerp(g.corner-length,g.pad.y-.085+a.sole,s);
        g.hold=1-s;
        if(g.u===1) { g.stage='hang'; g.wait=6+a.phase; stemLoad(a,true); }
        else if(g.u===0) { g.stage='round'; delete g.hold; }
      }
    } else if(g.stage==='over' || g.stage==='tip') {
      // Onto the leaf at the top of the stalk, or off it again head first: the body tips over the edge where
      // blade meets stalk, its belly on that edge, which slides from the head to the tail end of the body as
      // the body goes from upright against the stalk to level on the blade (or back). Climbing up it faces
      // into the blade, away from the viewer; going down it has turned round on the blade to face the viewer.
      g.u+=dt/g.span;
      const s=smoothUnit(g.u), over=g.stage==='over', pitch=over ? Math.PI/2*(1-s) : -Math.PI/2*s;
      const k=length*(1-2*s), lift=.008-a.sole;
      // The head's direction and the back's, along z (towards the viewer) and up.
      const along=over ? -Math.cos(pitch) : Math.cos(pitch), up=Math.sin(pitch);
      const backZ=over ? Math.sin(pitch) : -Math.sin(pitch), backY=Math.cos(pitch);
      a.z=g.plane+lift*backZ-k*along; a.base=g.corner+lift*backY-k*up; a.pitch=pitch;
      a.roll=approach(a.roll,0,dt*2); a.x=approach(a.x,g.stemX,dt*.2);
      // The grip on the stalk eases as the hands and feet go flat on the blade, and comes back as they leave it.
      g.hold=over ? 1-s : s;
      if(a.info.id==='splendidLeaf' && g.pad.mid) {
        const toLeaf=over ? s : 1-s;
        a.x=lerp(g.stemX,g.pad.mid.x,toLeaf);
        a.z+=(g.pad.mid.z-g.plane+length)*toLeaf;
        a.base+=(g.pad.mid.y-g.corner)*toLeaf;
      }
      if(over && a.info.id==='splendidLeaf') {
        // Spring clear of the stalk and reach for the blade. The arc vanishes exactly at contact.
        const u=Math.min(1,g.u);
        a.base+=.38*a.scale*4*u*(1-u);
        g.spread=Math.sin(Math.PI*u);
        g.hold=Math.max(0,1-6*u);
      }
      speed=climb*.5;
      if(g.u>=1 && over) {
        // Level on the blade it bends the leaf under its weight and sits a while, hands and feet spread flat.
        Object.assign(g,{ stage:'leaf', wait:7+a.phase*1.2, hold:0 }); stemLoad(a,true);
        if(g.tipSpan) { g.span=g.tipSpan; g.spread=0; }
      } else if(g.u>=1) {
        // Head down against the stalk: the same attitude, written as the stem's way down (facing the stalk,
        // rolled head down), also for the interpolation of this tick, so the body does not flick round.
        a.heading=a.oldYaw=face; a.pitch=a.oldPitch=Math.PI/2; a.roll=a.oldRoll=-Math.PI; a.cos=0; a.sin=1;
        a.z=plane; g.stage='down'; delete g.hold; a.rest=0;
      }
    } else if(g.stage==='leaf') {
      // Sitting on the leaf, looking about with its gestures: a declared rest. Then, as from the top of a reed,
      // it most often leaps clear (derived from the clock and the phase, so the habitat's dice are left as
      // they were); otherwise it turns round on the blade and goes back down the stalk.
      // First it shuffles round to sit along the blade, which runs out to one side of the stalk.
      const along=wrap(g.pad.yaw-a.heading), turn=clamp(along,-dt*turnRate*.5,dt*turnRate*.5);
      a.heading+=turn; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      speed=approach(speed,Math.abs(along)>.02 ? climb*.3 : 0,dt*1.2); g.wait-=dt; a.rest=Math.max(.4,g.wait);
      a.roll=approach(a.roll,0,dt*2); a.pitch=approach(a.pitch,0,dt*2);
      if(g.wait<=0) {
        const leap=g.hops && (clock*.37+a.phase)%1<.65 ? stemLeap(a) : null;
        if(leap) Object.assign(g,{ stage:'grip', leap, u:0, yaw0:a.heading, pitch0:a.pitch });
        else Object.assign(g,{ stage:'spin', turn:Math.sign(wrap(-face-a.heading)) || (a.phase>Math.PI ? 1 : -1) });
        a.rest=.2;
      }
    } else if(g.stage==='spin') {
      // A walking half-turn on the spot, on the blade: a pause to turn round, declared like the one on a reed.
      const turn=wrap(-face-a.heading), step=dt*turnRate*.6;
      a.heading+=Math.abs(turn)<step ? turn : g.turn*step; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      speed=approach(speed,climb*.45,dt*.8); a.rest=.2;
      if(Math.abs(wrap(-face-a.heading))<.02) {
        a.heading=-face; a.cos=0; a.sin=-1;
        Object.assign(g,{ stage:'tip', u:0 }); a.rest=0;
      }
    } else {
      if(g.stage==='climb' || g.stage==='down') {
        // Up or down the stem, swaying a little from side to side.
        const sway=.28*Math.sin(clock*.6+a.phase*2);
        a.roll=approach(a.roll,(g.stage==='climb' ? 0 : -Math.PI)+sway,dt*.8);
        speed=approach(speed,climb,dt*.8);
        if(g.stage==='climb' && a.base>=g.ground+length+g.top) {
          if(g.pad) {
            Object.assign(g,{ stage:a.info.id==='glassFrog'?'under':'over', u:0, corner:a.base+length, hold:1, roll:a.roll });
            if(a.info.id==='splendidLeaf') {
              g.tipSpan=g.span;
              g.span=g.pad.mid ? Math.max(.74,Math.hypot(g.pad.mid.x-a.x,g.pad.mid.z-a.z)/1.7) : .74;
            }
          }
          else {
            g.stage='look'; g.wait=3+a.phase*.6;
            if(a.info.id==='jungleMantis') { g.wait+=4; a.gesturePending={name:'look',free:true}; }
            if(a.info.id==='reedFrog') a.gesturePending={name:'call',free:true};
          }
        }
        if(g.stage==='down' && a.base<=g.ground+length+.005) {
          a.base=g.ground+length;
          g.stage='off'; g.u=0; g.ground=baseHeight(a,floorAt(a.x,plane+length));
          g.span=Math.max(.9,2.8*length/Math.max(.04,a.gait[0]*a.pace));
        }
      } else if(g.stage==='look') {
        // A pause to look about, with its gestures, before it turns round.
        speed=approach(speed,0,dt*1.2); g.wait-=dt; a.rest=Math.max(.4,g.wait);
        if(g.wait<=0) {
          // Derived from the clock and the phase, so the habitat's dice are left as they were.
          const leap=STEM_LEAPERS.has(a.info.id) && g.stemX!==undefined && g.hops && (clock*.37+a.phase)%1<.65 ? stemLeap(a) : null;
          if(leap) Object.assign(g,{ stage:'grip', leap, u:0, yaw0:a.heading, pitch0:a.pitch });
          else g.stage='round';
          a.rest=.2;
        }
      } else if(g.stage==='grip') {
        // It turns aside and head down a little on the stem, and grips it crouched, hind legs folded under
        // it, the moment before it springs clear: a declared crouch, like the look before it.
        speed=0; g.u=Math.min(1,g.u+dt/.8);
        a.rest=Math.max(.1,(1-g.u)*.8);
        const s=smoothUnit(g.u);
        a.heading=g.yaw0+wrap(g.leap.yaw-g.yaw0)*s; a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
        a.pitch=lerp(g.pitch0,.5,s); a.roll=approach(a.roll,0,dt*2);
        if(!a.hops && g.u>=.3) {
          // The crouch of a frog about to leap, its legs gathered at the start of the hop's cycle.
          a.hops=true; a.jumpPhase=1; a.jumpWait=0; a.beat=a.oldBeat=Math.ceil(a.beat/TAU)*TAU;
        }
        if(g.u>=1) { leapFromStem(a); return; }
      } else if(g.stage==='round') {
        // It turns round on the stem, walking a slow half-circle. Held to the stem, the half-circle turns
        // the body about it instead of carrying it along: a pause to turn round, declared like the look
        // before it (too short to start a gesture), not a stall; a snail takes seconds over it.
        a.roll=approach(a.roll,-Math.PI,dt*turnRate*.6);
        speed=approach(speed,climb*.45,dt*.8);
        a.rest=.2;
        if(a.roll<=-Math.PI+.02) { g.stage='down'; a.rest=0; }
      }
      if(speed>.02) stemLoad(a);
      // Along the stem in the direction its head points, never with the tail into the ground.
      a.x=approach(a.x,g.stemX,dt*.2);
      a.base=Math.max(g.ground+length,a.base+Math.cos(a.roll)*speed*dt);
    }
    if(g.slope && g.ground!==undefined && a.stemClimb) {
      const on=g.stage==='on', off=g.stage==='off', hold=on?smoothUnit(g.u):off?1-smoothUnit(g.u):1;
      if(!on && (!off || g.u===0)) { a.z=plane; a.pitch=Math.PI/2; }
      a.z+=g.slope*(a.base-g.ground);
      a.pitch+=hold*Math.atan(g.slope);
    }
    a.velocity=speed; a.amplitude=lerp(a.amplitude,Math.min(1,speed/Math.max(.01,climb)),.18);
    a.beat+=TAU*speed*dt/(a.stride*a.scale); a.y=a.base;
    population.place(a);
  }
  // Furniture answers the animals on it or in it: a liana or the monkey ladder sags under one, litter
  // leaves lift and nest fibres shiver as one passes, pool and bowl water rings out as one wades or
  // drinks. A contact goes to the scene at most every 1.2 s per animal, as its slots need.
  const SWAY=offering('sway'), STIR=offering('stir'), footprints=new Map();
  function footprint(node) {
    let box=footprints.get(node);
    if(!box) { box=new THREE.Box3().setFromObject(node); footprints.set(node,box); }
    return box;
  }
  // Whether an animal stands within a margin of a piece's footprint on the floor.
  function besidePiece(a,node,margin) {
    const box=footprint(node);
    return a.x>=box.min.x-margin && a.x<=box.max.x+margin && a.z>=box.min.z-margin && a.z<=box.max.z+margin;
  }
  function stirFurniture(a) {
    if(!onContact || !a.visible || clock<(a.nextStir ?? a.phase*.3)) return;
    let touched=false;
    if(a.onSupport) touched=SWAY.has(a.support?.piece) && (a.velocity>.03 || (a.supportWait ?? 0)>0 || a.rest>0);
    else if(!a.flies && (a.velocity>.06 || a.rest>0 && a.restFor==='drink')) {
      const margin=a.rest>0 && a.restFor==='drink' ? a.radius+.35 : .1;
      for(const node of decorations) {
        if(!STIR.has(node.name)) continue;
        const box=footprint(node);
        if(a.x>=box.min.x-margin && a.x<=box.max.x+margin && a.z>=box.min.z-margin && a.z<=box.max.z+margin) { touched=true; break; }
      }
    }
    if(!touched) return;
    a.nextStir=clock+1.2+a.phase*.08;
    onContact(a.x,a.onSupport ? a.base : Math.max(a.base,a.floor ?? a.base),a.z,a.scale);
  }
  // The nearest plant within reach whose leaves are at the height of the animal's body, or null.
  function plantBeside(a,reach) {
    let nearest=null,best=Infinity;
    ecology.plants.nearby(a.x,a.z,reach,(site,d2)=>{
      if(d2<best && a.base<=site.top+.21 && a.base+a.maxY>=site.y-.12) { nearest=site; best=d2; }
    });
    return nearest;
  }
  // A frog landing among the leaves bends them under its weight at the moment its feet come down, and they
  // spring back; at most once a second per animal, so a run of hops does not take every slot of the scene.
  function landOnLeaves(a) {
    if(!ecology || !onContact || clock<(a.leafAt ?? 0)) return;
    const site=plantBeside(a,.6);
    if(!site) return;
    a.leafAt=clock+.9;
    onContact(a.x,Math.min(a.base+.05,site.top),a.z,a.scale);
  }
  // A tree frog up a stem: the plant takes its weight as the frog grips it, sways under it now and then as it
  // climbs, and springs back when the frog lets go.
  function stemLoad(a,force=false) {
    if(!onContact || !force && clock<(a.nextStir ?? 0)) return;
    a.nextStir=clock+1.2+a.phase*.08;
    onContact(a.x,a.base+a.halfX*.5,a.z,a.scale);
  }
  // Ants run to and fro along one line between their nest and the field, so a trail forms.
  const NESTS=offering('nest');
  function antTrail(a) {
    let nest=null, nearest=Infinity;
    for(const node of decorations) {
      if(!NESTS.has(node.name)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest) { nearest=d; nest=node; }
    }
    if(!nest || nearest>14) return false;
    // The column follows a real plant, staying loaded on the way home
    // even if it has to replan around a root.
    if(a.info.id==='leafcutter' || a.info.id==='harvesterAnt') {
      const field=desert ? desert.field(nest) : forest.field(nest);
      if(field) {
        const x=nest.position.x,z=nest.position.z, angle=Math.atan2(field.z-z,field.x-x);
        const d=Math.hypot(a.x-x,a.z-z), atLeaf=Math.hypot(a.x-field.x,a.z-field.z)<.64;
        if(atLeaf) a.antLoad=true;
        else if(d<2.1*nest.scale.x) a.antLoad=false;
        const across=(a.index%3-1)*.12, reach=a.antLoad ? 1.7*nest.scale.x : Math.hypot(field.x-x,field.z-z)-.22;
        const trail=inBounds(a,x+Math.cos(angle)*reach-Math.sin(angle)*across,z+Math.sin(angle)*reach+Math.cos(angle)*across);
        const p=a.antLoad ? roomBeside(a,nest,angle,reach,trail) : trail;
        a.goalX=p.x; a.goalZ=p.y; a.intent='trail'; a.thinkAt=clock+12;
        a.antField=field; a.antOut=!a.antLoad;
        return true;
      }
    }
    a.antOut=!a.antOut;
    const {x,z}=nest.position;
    const angle=Math.atan2(z,x)+Math.PI+.4;
    const far=a.antOut ? 2.8+random()*1.4 : .35, dx=(random()-.5)*.3, dz=(random()-.5)*.3;
    // Back home it makes for the foot of the nest, as close as there is a clear way to: a termite mound
    // stands in the way of its middle, and the ants that went out never came back along the trail.
    let p=null;
    for(const reach of a.antOut ? [far] : [far,.9,1.5,2.1]) {
      const q=inBounds(a,x+Math.cos(angle)*reach+dx,z+Math.sin(angle)*reach+dz);
      const base=baseHeight(a,floorAt(q.x,q.y)), yaw=Math.atan2(a.z-q.y,q.x-a.x);
      if(Math.hypot(q.x-a.x,q.y-a.z)<.5 || !obstacleFree(a,a.x,a.z,a.base,q.x,q.y,base,yaw)) continue;
      p=q; break;
    }
    if(!p) return false;
    a.goalX=p.x; a.goalZ=p.y; a.intent='trail'; a.thinkAt=clock+6;
    // Out to the field it goes unladen, and back to the nest with its load (a leafcutter's piece of leaf).
    a.antLoad=!a.antOut;
    return true;
  }
  // At night the alien fliers are drawn to whatever glows: lantern pods, starlight bulbs, geodes, crystals.
  const ALIEN_LIGHTS=offering('light');
  function seekLight(a) {
    if(a.info.id==='cometMoth' && daylight<.3 && clock>=(a.nextLight ?? 0)) {
      const spark=forest.light(a);
      a.nextLight=clock+(spark?5:1);
      if(spark) {
        const p=inBounds(a,spark.x+.6*Math.cos(a.phase),spark.z+.6*Math.sin(a.phase));
        a.goalX=p.x; a.goalZ=p.y; a.goalLevel=spark.base; a.levelTime=5;
        a.intent='light'; a.thinkAt=clock+5;
        return true;
      }
    }
    if(habitat!=='alien' || !a.flies || daylight>.3 || clock<(a.nextLight ?? a.phase*6)) return false;
    a.nextLight=clock+10+random()*10;
    let best=null, nearest=Infinity;
    for(const node of decorations) {
      if(!ALIEN_LIGHTS.has(node.name)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest && d<16) { nearest=d; best=node; }
    }
    if(!best) return false;
    const angle=random()*TAU, reach=.6+(best.scale?.x ?? 1)*.5;
    const p=inBounds(a,best.position.x+Math.cos(angle)*reach,best.position.z+Math.sin(angle)*reach);
    a.goalX=p.x; a.goalZ=p.y; a.intent='light';
    a.goalLevel=floorAt(p.x,p.y)+1.1+(best.scale?.y ?? 1)*.8; a.levelTime=3;
    return true;
  }
  // A stalker at rest sees a hopper or a trilobite in front of it and dashes at it, stopping short; the
  // prey runs off.
  function pounce(a) {
    a.pounceAt=clock+.6;
    const preys=POUNCE_PREY[a.info.id] ?? PREY_FORMS;
    population.near(a.x,a.z,3.2,a,sensed);
    for(const b of sensed) {
      if(!b.visible || !preys.has(b.info.form) || b.flies || b.onSupport || b.stemClimb || b.scale>a.scale*1.25) continue;
      const dx=b.x-a.x, dz=b.z-a.z, distance=Math.hypot(dx,dz);
      if(distance>(POUNCE_REACH[a.info.id] ?? 3) || distance<.9 || (dx*a.cos-dz*a.sin)/distance<.35 || Math.abs(b.base-a.base)>.8) continue;
      // A copy: inBounds hands back one shared point, which the prey's own spot below would overwrite.
      const stop=Math.max(.3,distance-.75-a.radius*.5), p=inBounds(a,a.x+dx/distance*stop,a.z+dz/distance*stop).clone();
      const base=baseHeight(a,floorAt(p.x,p.y));
      if(!obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,Math.atan2(-dz,dx))) continue;
      a.strikePending=true;
      const leap=LEAPERS[a.info.id];
      if(leap) {
        // A jumping spider leaps there in one short, low arc; a fennec in a higher one.
        const aim=LEAP_AIM[a.info.id] ?? 0;
        a.buzz={ x0:a.x, z0:a.z, b0:a.base, x1:p.x, z1:p.y, b1:base, u:0, time:.45+stop*.12, height:leap[0]+stop*leap[1],
          yaw:Math.atan2(-dz,dx), pitch0:a.pitch, aim, aimFor:aim };
        a.ghostUntil=Math.max(a.ghostUntil,clock+aim+a.buzz.time+.3); a.ghostReason='leap'; a.rest=0;
      } else {
        // Kept as a copy too: a braced stalker hands it to the prey only as it springs.
        const q=fleeFrom(a,b,dx/distance,dz/distance);
        // An alien stalker first settles into a braced stance, still, and the prey takes fright only as it
        // springs (strike).
        const brace=habitat==='alien' ? alienBrace(a) : 0;
        if(brace>0) {
          a.brace={ until:clock+brace, x:p.x, z:p.y, prey:b, flee:q }; a.rest=Math.max(a.rest,brace+.1); a.strikePending=false;
        }
        else strike(a,p.x,p.y,b,q);
        a.pounceAt=clock+9+(a.phase*7.1+clock)%5;
        return true;
      }
      const q=inBounds(b,b.x+dx/distance*2.8,b.z+dz/distance*2.8);
      b.goalX=q.x; b.goalZ=q.y; b.rest=0; b.planIn=0; b.thinkAt=clock+2; b.intent='escape'; frighten(b,.45);
      // Derived from the phase, so the habitat's dice are left as they were.
      a.pounceAt=clock+9+(a.phase*7.1+clock)%5;
      return true;
    }
    return false;
  }
  // Where the prey of a stalker runs as it springs, (ux, uz) being the way from the stalker to it: straight
  // away, or for a stalker that rushes again, jinking aside to the side with room, chosen from the clock
  // and the prey's phase so the habitat's dice are left as they were.
  function fleeFrom(a,b,ux,uz) {
    const dodge=habitat==='alien' ? alienRush(a) : 0;
    if(!dodge) return inBounds(b,b.x+ux*2.8,b.z+uz*2.8).clone();
    const side=(clock*.73+b.phase)%1<.5 ? 1 : -1;
    let q=null;
    for(const s of [side,-side]) {
      const c=Math.cos(dodge*s), n=Math.sin(dodge*s);
      q=inBounds(b,b.x+(ux*c-uz*n)*2.4,b.z+(ux*n+uz*c)*2.4).clone();
      if(Math.hypot(q.x-b.x,q.y-b.z)>1.6) break;
    }
    return q;
  }
  // The acid stalker, pulled up where its prey was, whirls round after the prey that jinked aside and rushes
  // at it again: at where the prey will be in a moment, to cut it off, and nearer it than the first time;
  // the prey runs straight away this time.
  function rushAgain(a,watch) {
    const b=watch.prey;
    if(!b.visible || b.flies || b.onSupport || b.stemClimb) return false;
    const lead=b.velocity*.7, dx=b.x+b.cos*lead-a.x, dz=b.z-b.sin*lead-a.z, distance=Math.hypot(dx,dz), stop=distance-.45-a.radius*.3;
    // Only after a prey that got aside from the way of its first dash, not one still straight ahead nor one
    // gone round behind it; once there is room for a rush, and it has turned to face the prey.
    const aside=Math.cos(Math.atan2(-dz,dx)-watch.yaw), facing=(dx*a.cos-dz*a.sin)/distance;
    if(stop<.5 || distance>3.2 || Math.abs(b.base-a.base)>.8 || aside>.9 || aside<-.2 || facing<.7) return false;
    const p=inBounds(a,a.x+dx/distance*stop,a.z+dz/distance*stop).clone(), base=baseHeight(a,floorAt(p.x,p.y));
    if(!obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,Math.atan2(-dz,dx))) return false;
    a.strikePending=true;
    strike(a,p.x,p.y,b,inBounds(b,b.x+dx/distance*2.8,b.z+dz/distance*2.8).clone(),true);
    return true;
  }
  // The dash at the spot short of the prey, which runs off to its own spot as the hunter springs.
  function strike(a,x,z,b,q,again=false) {
    // A stalker that rushes again remembers its prey until its first dash is over.
    a.rush=!again && habitat==='alien' && alienRush(a) ? b : null;
    // Long enough to turn to the spot, run there and pull up, the longest dashes too. It springs from a way
    // out of a corner as well: the way to the spot is clear.
    a.goalX=x; a.goalZ=z; a.rest=0; a.planIn=0; a.intent='pounce'; a.thinkAt=clock+2.5; a.dashUntil=clock+1.2+.3*Math.hypot(x-a.x,z-a.z);
    a.maneuver=0; a.reversing=false;
    if(!b.visible) return;
    b.goalX=q.x; b.goalZ=q.y; b.rest=0; b.planIn=0; b.thinkAt=clock+2; b.intent='escape'; frighten(b,.45);
  }
  // The violet kite stoops at a hopper below it and pulls up well above it.
  function stoop(a) {
    a.stoopAt=clock+1;
    population.near(a.x,a.z,7,a,sensed);
    const prey=sensed.find(b=>b.visible && b.info.form==='hopper' && !b.onSupport && a.base-b.base>1);
    if(!prey) return;
    frighten(prey,.35);
    a.stoop={ until:clock+2.6, level:prey.base+(prey.maxY-prey.minY)+.9 };
    a.goalX=prey.x; a.goalZ=prey.z; a.planIn=0; a.thinkAt=clock+2.6;
    a.stoopAt=clock+14+(a.phase*5.3+clock)%6;
  }
  // A strike at an insect passing in front of a resting hunter. The insect always gets away.
  function huntInsect(a) {
    a.huntAt=clock+.45;
    population.near(a.x,a.z,1.6,a,sensed);
    for(const b of sensed) {
      const walking=a.info.id==='goldDart' && ['ant','beetle'].includes(b.info.form) ||
        a.info.id==='pantherChameleon' && b.info.form==='cricket';
      if(!b.visible || !b.flies && !walking || b.info.group!=='insects' || b.scale>a.scale*1.3) continue;
      const dx=b.x-a.x, dz=b.z-a.z, distance=Math.hypot(dx,dz);
      if(distance>1.4 || distance<.05 || (dx*a.cos-dz*a.sin)/distance<.5 || Math.abs(b.base-a.base)>1.2) continue;
      a.strikePending=true;
      a.huntAt=clock+6+random()*5;
      a.lastCatch=b.info.id;
      const p=inBounds(b,b.x+dx/distance*2.4,b.z+dz/distance*2.4);
      b.goalX=p.x; b.goalZ=p.y; b.rest=0; b.planIn=0; b.thinkAt=clock+2; b.intent='escape';
      if(b.onSupport && b.flies) b.departing=true;
      if(b.onSupport && b.info.id==='greenKatydid') b.bridgeAt=clock;
      return true;
    }
    return false;
  }
  // Furniture with a use: water to drink from, dens to hide in by day (or from the rain).
  const WATER=offering('water');
  const RAIN_COVER=offering('rainCover'), FOOD=offering('food');
  // Walk to the foot of a nearby leaf with enough clearance for the animal.
  // Refresh only at a change of destination, never on every animation frame.
  function forestVisit(a) {
    if(!forest || a.flies || a.swims || a.onSupport || a.afraid ||
       a.info.group==='amphibians' || clock<(a.canopyAt ?? 0)) return false;
    const shower=rain>=.3;
    const hiding=a.info.id==='agouti' && (a.hideAfterDig || shower);
    if(!shower && !hiding && (a.info.id!=='lowlandTapir' || a.bath)) return false;
    a.canopyAt=clock+5;
    let host, best=144, point;
    function consider(site,x,z) {
      const d=(a.x-x)**2+(a.z-z)**2;
      if(d>=best || !allowedPlace(a,x,z) || Math.abs(x)>visibleWidth(z)*.88 || z>6 || z< -12) return;
      const base=baseHeight(a,floorAt(x,z));
      if(!site.isObject3D && !obstacleFree(a,x,z,base,x,z,base,Math.atan2(a.z-z,x-a.x))) return;
      best=d; host=site; point={x,z};
    }
    for(const node of decorations) {
      if(!(hiding && node.name==='tangle' || shower && RAIN_COVER.has(node.name))) continue;
      const p=furnitureContact(node,'den',a.x,a.z) ?? node.position;
      consider(node,p.x,p.z);
    }
    if(!host || host.name!=='tangle') ecology?.plants.nearby(a.x,a.z,12,p=>{
      if(!(shower ? RAIN_COVER : FOOD).has(p.species) || p.top-p.y<.55) return;
      const blade=p.blade?.mid ?? p.pad?.mid ?? p;
      consider(p,blade.x,blade.z);
    });
    if(!host) return false;
    const den=host.isObject3D ? host : null;
    a.intent=den ? 'den' : shower ? 'shelter' : 'fallen fruit';
    a.den=den; a.hideAfterDig=false; a.canopyAt=clock+19+a.phase;
    a.goalX=point.x; a.goalZ=point.z;
    a.thinkAt=clock+7+2.5*Math.sqrt(best)/Math.max(.15,a.gait[0]*a.pace);
    a.visit={...point,intent:a.intent,until:a.thinkAt,host,den};
    return true;
  }
  const DENS=offering('den');
  // Warm stone to bask beside in the sun: the basking slab, the butte and the cairn.
  const BASKING=offering('bask');
  // Thirst, tiredness and, for reptiles, the need for warmth build up over time and drive the visits to
  // water, dens and warm stone. A need is met only once well satisfied (hysteresis), so an animal does
  // not hesitate between two choices; sleep time and showers still send it to cover.
  // Fear rises at a touch beside it, when it is chased and when a much larger animal passes close, and
  // fades with time, faster in cover; past .65 the animal is afraid until fear falls below .2.
  // Curiosity builds in all but the ambush hunters and is met by going to look at something new; the
  // gregarious species miss company and go to join one of their kind.
  function frighten(a,amount) {
    a.fear=Math.min(1,(a.fear ?? 0)+amount);
    if(a.fear>.65) a.afraid=true;
  }
  function updateNeeds(a,dt) {
    const reptile=a.info.group==='reptiles';
    // A need is met only by the rest at the furniture itself. Arriving there replaces the intent at once with
    // the next aim, so the reason for that rest is kept apart (restFor) until the rest ends; a pause taken on
    // the way, with the visit as its intent, is not a rest at the water, the den or the warm stone.
    if(!(a.rest>0)) a.restFor=null;
    const why=a.restFor;
    // Only actual bites count. A drink animates the mouth too, but doesn't
    // satiate the animal. Two thresholds keep a partial meal from resetting
    // the food search as soon as the first mouthful has gone down.
    const eating=MEALS.has(why) || a.mouthfulUntil>clock || a.onSupport && a.support?.feeding;
    a.hunger=clamp((a.hunger ?? .15+.24*a.phase/TAU)+dt*(eating ? -1.1 : 1/165),0,1);
    if(a.hunger>=.76) a.hungry=true;
    else if(a.hunger<=.2) a.hungry=false;
    const covered=why==='den' || why==='shelter' || why==='seek cover';
    a.fear=Math.max(0,(a.fear ?? 0)-dt/(covered ? 4 : 12));
    if(a.afraid && a.fear<.2) a.afraid=false;
    if(clock>=(a.senseAt2 ?? a.phase*.1)) {
      a.senseAt2=clock+.5;
      population.near(a.x,a.z,1.3+a.radius,a,sensed);
      if(sensed.some(b=>b.visible && b.radius>a.radius*2.2 && b.velocity>.1 && Math.abs(b.base-a.base)<1)) frighten(a,.12);
    }
    if(!watchful.has(a.info.form) && !a.afraid) a.curiosity=Math.min(1,(a.curiosity ?? (a.phase/TAU)*.5)+dt/95);
    if(GREGARIOUS.has(a.info.id)) {
      population.near(a.x,a.z,1.8,a,sensed);
      const company=sensed.some(b=>b.visible && b.info.id===a.info.id);
      a.loneliness=clamp((a.loneliness ?? .3)+dt*(company ? -1/10 : 1/70),0,1);
    }
    a.thirst=Math.min(1,(a.thirst ?? (a.phase/TAU)*.6)+dt/170);
    a.tiredness=Math.min(1,(a.tiredness ?? .2)+dt*(.3+a.velocity/Math.max(.1,a.gait[0]*a.pace))/420);
    if(reptile) a.warmth=clamp((a.warmth ?? .6)+dt*(daylight>.6 ? .2 : -.6)/150,0,1);
    if(why==='drink') a.thirst=Math.max(0,a.thirst-dt/1.6);
    if(why==='den' || why==='shelter') a.tiredness=Math.max(0,a.tiredness-dt/5);
    if(reptile && why==='bask') a.warmth=Math.min(1,a.warmth+dt/4);
  }
  // Whether an animal wants its den: in its sleeping hours, in the rain (but for the amphibians), tired out or afraid.
  function denTime(a) {
    if(a.info.id==='spottedSalamander' && rain>.25 && !a.afraid) return false;
    if(a.info.id==='crocSkink' && daylight>.65) return true;
    const sleepy=a.nightActive ? daylight>.6 : daylight<.3;
    return !a.flies && (sleepy || (rain>.3 && a.info.group!=='amphibians') || a.tiredness>.8 || a.afraid);
  }
  // The damp refuge has an open end. Start a resident just inside, with
  // its nose towards the opening, when the piece actually reaches the bank.
  function shelteredStart(a) {
    const sheltered=vivarium && DEN_TYPES[a.info.id] || desert?.rooms[a.info.id];
    if(a.index!==0 || !a.visible || a.onSupport) return;
    if(!sheltered && !(wet && ['spottedSalamander','crocSkink','vampireCrab'].includes(a.info.id))) return;
    for(const node of decorations) {
      if(!(sheltered || DEN_TYPES[a.info.id]).includes(node.name)) continue;
      const log=node.name==='wetLog', route=log && shelves.find(p=>p.node===node);
      if(log && !route) continue;
      const mouth=desert && node.name==='burrow' && a.info.form==='spider';
      const spot=log ? sampleHabitatSupport(route,.78,supportPoint) : mouth ?
        (furnitureContact(node,'den',a.x,a.z) ?? node.localToWorld(supportPoint.set(0,0,.24))) : node.position;
      const yaw=log ? Math.atan2(route.points[0].z-route.points[8].z,route.points[8].x-route.points[0].x)
        : node.name==='cork' ? node.rotation.y-.18 : node.rotation.y-Math.PI/2;
      const x=spot.x,z=spot.z,floor=floorAt(x,z);
      if(!allowedPlace(a,x,z) || wet && (floor<waterLevel || Math.abs(lane(a,x,z)-z)>.28)) continue;
      population.near(x,z,a.radius+largest+.4,a,spawnNeighbors);
      if(spawnNeighbors.some(b=>intersects(a,x,z,floor-a.sole,yaw,b,.16))) continue;
      a.x=x; a.z=z; a.floor=floor; a.base=a.y=baseHeight(a,floor);
      a.heading=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
      a.homeX=x; a.homeZ=z; a.checkX=x; a.checkZ=z; a.checkBase=a.base;
      a.rest=8+a.phase*.5; a.restFor='den'; a.refuge=node; a.visit=null;
      if(desert) {
        a.lastDesert=node.name; a.desertAt=clock+4;
        if(a.info.id==='blondTarantula') a.silkDen=node;
        if(a.info.id==='desertHairy') a.gesturePending={name:'dig',free:true};
        if(CREVICE_SLEEPERS.has(a.info.id)) a.gesturePending={name:'wedge',free:true};
      }
      if(node.name==='leafLitter' && (a.info.id==='tigerSalamander' || a.info.id==='tomatoFrog'))
        a.gesturePending={name:'dig',free:true};
      a.intent='explore'; a.nextFurniture=clock+16;
      population.place(a);
      return;
    }
  }
  function leaveRefuge(a) {
    const node=a.refuge;
    a.refuge=null; a.visit=null; a.rest=0; a.restFor=null; a.maneuver=0;
    const p=inBounds(a,a.x+2.6*a.cos,a.z-2.6*a.sin);
    a.intent='emerge'; a.goalX=p.x; a.goalZ=p.y;
    a.thinkAt=clock+9; a.planIn=0;
    a.ghostReason='den'; a.ghostUntil=clock+Math.min(7,1.8*(node.scale?.x ?? 1)/a.gait[0]);
  }
  function visitFurniture(a) {
    // Swimmers only go back to their haunts in the water.
    if(clock<(a.nextFurniture ?? a.phase*9) || a.swims && !HAUNTS[a.info.id] || a.onSupport) return false;
    a.nextFurniture=clock+7+a.phase;
    const wantsDen=denTime(a);
    const basker=a.info.group==='reptiles' && !a.nightActive && daylight>.6 && (a.warmth ?? 1)<.45;
    // With no need pressing, now and then it goes back to one of its haunts.
    const haunts=HAUNTS[a.info.id], haunt=haunts && (clock*.23+a.phase)%1<.5 ? new Set(haunts) : null;
    const kind=a.swims ? haunt : wantsDen ? DENS : basker ? BASKING : (a.thirst ?? 0)>.7 ? WATER : haunt;
    if(!kind) return false;
    // Once it has been, it goes about for a while before the next visit instead of going straight back.
    a.nextFurniture=clock+(kind===DENS ? 24 : 15)+a.phase*2;
    let best=null, nearest=Infinity;
    for(const node of decorations) {
      if(!kind.has(node.name) && !(kind===DENS && DEN_TYPES[a.info.id]?.includes(node.name))
        && !(kind===BASKING && BASK_TYPES[a.info.id]?.includes(node.name))) continue;
      if(kind===DENS && daylight<.3 && !a.nightActive && !wet && actors.some(b=>b!==a && b.visible && b.refuge===node && b.rest>0)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest && d<14) { nearest=d; best=node; }
    }
    if(!best) return false;
    // A tarantula waits at the mouth of its burrow rather than inside it.
    const mouth=kind===DENS && a.info.form==='spider';
    const contact=kind===DENS ? furnitureContact(best,'den',a.x,a.z)
      : WATER.has(best.name) ? furnitureContact(best,'water',a.x,a.z) : null;
    const reach=(best.scale?.x ?? 1)*(kind===DENS && !mouth ? .1 : kind===BASKING ? .9 : .75)+a.radius*.6;
    const angle=contact && mouth ? Math.atan2(contact.z-best.position.z,contact.x-best.position.x) : Math.atan2(a.z-best.position.z,a.x-best.position.x);
    let p=inBounds(a,best.position.x+Math.cos(angle)*reach,best.position.z+Math.sin(angle)*reach);
    // The tapir, longer than its wallow is wide, stops where its whole body stands clear of the basin, with
    // its snout over the water, instead of making for a spot inside the rim that it could only walk round.
    const beside=FIT_BESIDE[a.info.id], drinks=beside!==undefined && WATER.has(best.name);
    const stone=kind===haunt && a.info.id==='stoneLoach';
    const atEdge=stone || kind===haunt && (a.info.form==='shrimp' || a.info.id==='paddletail');
    if(contact && kind===DENS && !mouth && (!wet || best.name==='mudHollow') && !a.cargo) {
      // Keep the destination under the roof, just inside the entrance.
      const x=best.position.x+(contact.x-best.position.x)*.58;
      const z=best.position.z+(contact.z-best.position.z)*.58;
      if(allowedPlace(a,x,z)) p=inBounds(a,x,z);
    } else if(atEdge) {
      p=feedingEdge(a,best,angle);
      if(!p) return false;
    } else if(beside!==undefined && kind!==DENS && kind!==BASKING) p=standBeside(a,best,angle,reach,p);
    // Any other walker stands where its whole body, facing the piece, is clear of it and of the rest of the
    // scenery, on the side nearest its own and as close in as there is room: a spot inside the rim of a basin,
    // or inside a rock the bowl is set against, is one it could only walk round. Into a den it goes all the way.
    else if(!a.flies && !(kind===DENS && !mouth)) p=roomBeside(a,best,angle,reach,p);
    // At water it will drink when it gets there, stepping in the last bit with its head over the rim.
    const water=drinks && contact ? furnitureContact(best,'water',p.x,p.y) : best.position;
    a.drinkFrom=drinks ? { x:water.x, y:water.y, z:water.z, over:beside, stage:1 } : null;
    a.goalX=p.x; a.goalZ=p.y; a.intent=kind===DENS ? (mouth ? 'shelter' : 'den') : kind===BASKING ? 'bask' : kind===haunt ? 'haunt' : 'drink'; a.den=kind===DENS && !mouth ? best : null;
    // It thinks again only once it has had time to get there, pauses on the way included, as it does going to
    // a companion: thinking again at once, as a smart animal did when this was chosen on its way, dropped the
    // visit at the next step and left it thirsty or out in the open. The time allows for a way round the rocks
    // and for the stops of a walker with a rhythm of its own (WALK_RHYTHM), which halve its pace.
    a.thinkAt=clock+3+3*Math.hypot(p.x-a.x,p.y-a.z)/Math.max(.1,a.gait[0]*a.pace);
    // A visit for a need holds through detours and second thoughts until that time runs out (destination).
    if(stone) a.intent='stone';
    a.visit=kind===haunt && !atEdge ? null : { intent:a.intent, x:p.x, z:p.y, until:a.thinkAt, drinkFrom:a.drinkFrom, den:a.den };
    if(atEdge) a.visit.piece=best;
    // A flier hangs just above its haunt.
    if(kind===haunt && a.flies) { a.goalLevel=floorAt(p.x,p.y)+.9+(best.scale?.y ?? 1)*.9; a.levelTime=3; }
    return true;
  }
  // Shrimp feed and loaches settle on a submerged rim they can reach. Work outwards on the approach
  // side first, checking the animal at bed level even if it is currently swimming over a rock.
  function feedingEdge(a,node,angle) {
    const box=footprint(node);
    if(wet && box.min.y>=waterLevel || box.isEmpty()) return null;
    const reach=Math.hypot(box.max.x-box.min.x,box.max.z-box.min.z)*.5+a.halfX+.35;
    for(const turn of [0,.45,-.45,.9,-.9,1.35,-1.35,1.8,-1.8,Math.PI]) {
      const dx=Math.cos(angle+turn), dz=Math.sin(angle+turn);
      for(let d=Math.max(.2,a.halfX);d<=reach;d+=.08) {
        const x=node.position.x+dx*d,z=node.position.z+dz*d;
        if(Math.abs(lane(a,x,z)-z)>.01 || !allowedPlace(a,x,z)) continue;
        const base=baseHeight(a,floorAt(x,z),0);
        if(wet && base+a.maxY>=waterLevel || !obstacleFree(a,x,z,base,x,z,base,Math.atan2(dz,-dx))) continue;
        if(Math.hypot(x-clamp(x,box.min.x,box.max.x),z-clamp(z,box.min.z,box.max.z))>a.halfX+.25) break;
        return where.set(x,z);
      }
    }
    return null;
  }
  // The place at a piece of furniture where the walker's whole body, facing the piece, is clear of it and of
  // the rest of the scenery: the side nearest the one it comes from, and the nearest in, first; the place
  // already chosen if there is none within a metre.
  function roomBeside(a,node,angle,reach,p) {
    for(let out=0;out<=1;out+=.2) {
      for(const turn of [0,.45,-.45,.9,-.9,1.35,-1.35,1.8,-1.8,2.4,-2.4,Math.PI]) {
        const q=inBounds(a,node.position.x+Math.cos(angle+turn)*(reach+out),node.position.z+Math.sin(angle+turn)*(reach+out));
        const x=q.x, z=q.y, base=baseHeight(a,floorAt(x,z)), facing=Math.atan2(z-node.position.z,node.position.x-x);
        if(allowedPlace(a,x,z) && obstacleFree(a,x,z,base,x,z,base,facing)) return q;
      }
    }
    return p;
  }
  // The first place out from the furniture, along the line the animal comes in on, where its body facing
  // the furniture is clear of it and of the rest of the scenery; the place already chosen if there is none.
  function standBeside(a,node,angle,reach,p) {
    const x0=p.x, z0=p.y;
    for(let i=0;i<=60;i++) {
      const out=reach+i*.05, q=inBounds(a,node.position.x+Math.cos(angle)*out,node.position.z+Math.sin(angle)*out);
      const x=q.x, z=q.y, base=baseHeight(a,floorAt(x,z)), facing=Math.atan2(z-node.position.z,node.position.x-x);
      if(allowedPlace(a,x,z) && obstacleFree(a,x,z,base,x,z,base,facing)) return q;
    }
    return inBounds(a,x0,z0);
  }
  // Climbers and rock-sitters come down from their branch or rock now and then, wander about, and later
  // climb a free one nearby, instead of pacing the same support for ever.
  // How far a support's end lies from the edge of the rock or wood it runs along: the first point,
  // going outwards from the end, where the animal's whole body is clear of the scenery. null if none.
  function edgeDistance(a,x,z,dx,dz,path) {
    const yaw=Math.atan2(-dz,dx);
    // Where a walker comes down the flank over the whole way (RAMPS), a long one (a desert iguana is over
    // four metres with its tail) looks for its way off as far as its own length: nearer, its body still
    // lies across the rock, and it paced the top of a mesa for ever.
    let clearAt;
    // Nor does it set off down a stone from an end that juts out over the water.
    const root=a.info.id==='redClawCrab' && path?.piece==='mangrove';
    if(bankWalker(a) && floorAt(x,z)<=waterLevel-(root?a.wadeDepth:0)) return null;
    for(let d=.1;d<=(bankWalker(a) ? 5 : wet ? 3.6 : RAMPS[habitat] ? Math.max(2.6,a.halfX+1) : 2.6);d+=.1) {
      const px=x+dx*d, pz=z+dz*d;
      if(Math.abs(px)>visibleWidth(pz)*.94) return null;
      // Over water the animal is still on the rock; the place it steps down to must be one it may stand.
      // An animal of the paludarium's bank comes down where the stone ends, not after a long walk at the
      // stone's height over the water or the ground beyond it (a stride at most past the rock): there it
      // must be on the bank, in an opening or near one, and it walks on into the opening.
      if(bankWalker(a)) {
        if(clearAt!==undefined && d>clearAt+1.2) return null;
        const base=baseHeight(a,floorAt(px,pz));
        if(clearAt===undefined && !obstacleFree(a,px,pz,base,px,pz,base,yaw,true)) continue;
        clearAt??=d;
        if(Math.abs(lane(a,px,pz)-pz)<=.8 && allowedPlace(a,px,pz) && (root || Math.abs(intoFord(px,a)-px)<=2)
          && obstacleFree(a,px,pz,base,px,pz,base,yaw,true)) return d;
        continue;
      }
      const p=inBounds(a,px,pz);
      if(Math.hypot(p.x-px,p.y-pz)>.05 || !allowedPlace(a,px,pz)) continue;
      const base=baseHeight(a,floorAt(px,pz));
      if(a.elongated) {
        // A snake comes down head first: it needs room for its head and fore part, the rest follows.
        from.set(px,base+(a.maxY+a.minY)*.5,pz);
        if(scenery.clear(from,from,a.halfZ*1.2,(a.maxY-a.minY)*.5,a.halfZ*1.2)) return d;
      } else if(obstacleFree(a,px,pz,base,px,pz,base,yaw,true)) return d;
    }
    return null;
  }
  // The end of a support and the nearest way off it to the ground: straight on, aslant or to the side.
  function supportEnd(a,path,atFirst,strict=true) {
    const end=sampleHabitatSupport(path,atFirst ? .08 : .92,new THREE.Vector3());
    const inner=sampleHabitatSupport(path,atFirst ? .2 : .8,supportPoint);
    const out=Math.atan2(end.z-inner.z,end.x-inner.x);
    let best=null;
    for(const turn of bankWalker(a) ? BANK_TURNS : [0,.78,-.78,1.57,-1.57]) {
      const dx=Math.cos(out+turn), dz=Math.sin(out+turn), edge=edgeDistance(a,end.x,end.z,dx,dz,path);
      if(edge!==null && (!best || edge<best.edge-.05)) best={end,dx,dz,edge};
    }
    // Where the rule of the habitat holds (CLIMBING), a branch is got on and off only where there is room on
    // the floor right beside its end, not after a walk through the wood or the furniture it grows from.
    const hold=CLIMBING[habitat]?.hold;
    if(strict && best && hold!==undefined && path.kind==='wood' && !path.steep && best.edge>a.halfX*hold+.35) return {end,edge:null};
    return best ?? {end,edge:null};
  }
  // The end of a support from which an animal of the paludarium's bank can come down into an opening:
  // true for the first, false for the last, null if neither. The nearer end is tried first.
  // The way down is judged as the animal will find it standing at the end: a heron wades no deeper than
  // the water under that end, not than the water where it happens to be when it picks the stone.
  function descent(a,path) {
    const first=path.points[0], last=path.points[8], x=a.x, z=a.z;
    const nearFirst=Math.hypot(first.x-a.x,first.z-a.z)<=Math.hypot(last.x-a.x,last.z-a.z);
    let found=null;
    for(const atFirst of [nearFirst,!nearFirst]) {
      const end=atFirst ? first : last;
      a.x=end.x; a.z=end.z;
      if(withinReach(end,a) && supportEnd(a,path,atFirst).edge!==null) { found=atFirst; break; }
    }
    a.x=x; a.z=z;
    return found;
  }
  // Climbers and rock-sitters come down from their branch or rock now and then, wander about, and later
  // climb a free one nearby, instead of pacing the same support for ever. Coming down, an animal walks on
  // at the height of the support to its edge and steps down there; climbing, it walks up to that edge
  // on the ground and steps up, so it never walks through the rock or wood.
  function leaveSupport(a) {
    // Kept on its branch long past its time for want of room beside the end, it steps down there anyway.
    const {dx,dz,edge}=supportEnd(a,a.support,a.supportDirection<0,clock<(a.mountedAt ?? 0)+45);
    if(edge===null) { a.leaveSupportAt=clock+6; return false; }
    const exit=inBounds(a,a.x+dx*(edge+.15),a.z+dz*(edge+.15)).clone();
    const ground=baseHeight(a,floorAt(a.x,a.z));
    a.climbOffset=(a.climbOffset ?? 0)+a.base-ground;
    a.climbHold=a.support.kind==='wood' ? Math.min(edge,a.halfX*(CLIMBING[habitat]?.hold ?? Infinity)) : edge;
    // Where the habitat asks for it (RAMPS), it comes down the flank over the way out instead of walking on
    // at the support's height and stepping down at the end of it.
    a.climbRamp=0;
    if((RAMPS[habitat] || rampsDown(a)) && !a.hops) { a.climbRamp=edge+.15; a.climbHold=0; }
    // Off the terrarium's wood it comes down over the wood only, nose first as far as its fore half reaches
    // past it: down a straight way from the top of a cork tube to where its whole body was clear of it, it
    // walked down a slope of air more than a metre out from the end.
    if(woodRamp(a,a.support)) { a.climbRamp=Math.min(edge+.15,woodEdge(a.x,a.z,dx,dz,edge+.15)+a.front); a.climbHold=0; }
    // Off the end of a branch over the water a lizard or a snake slides straight down into it: it walked on
    // at the branch's height over the water for as much as a body length first, a water dragon 2.7 m.
    if(wet && a.surfaceSwimmer && !a.hops && floorAt(exit.x,exit.y)<waterLevel-.12) { a.climbRamp=0; a.climbHold=0; }
    // One that climbs down off the end (STEP_DOWN) goes head first down over a short run, as it stepped up.
    else if(STEP_DOWN[a.info.id]) { a.climbRamp=Math.min(edge+.15,STEP_DOWN[a.info.id]); a.climbHold=0; }
    a.base=ground; a.floor=floorAt(a.x,a.z);
    a.support.taken=false; a.support=null; a.onSupport=false; a.flipPending=false; a.supportWait=0;
    const beyond=inBounds(a,exit.x+dx*.9,exit.y+dz*.9);
    a.goalX=beyond.x; a.goalZ=beyond.y; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+3;
    a.course=Math.atan2(-dz,dx); a.hasCourse=true;
    a.ghostUntil=clock+(edge+.4)/Math.max(.12,a.gait[0]*a.pace*.55); a.ghostReason='descend';
    a.climbAt=clock+18+a.phase*4;
    return true;
  }
  // Whether an animal of the paludarium's bank may climb this stone: not one it failed to get onto a
  // moment ago, and only at an end it can come down from again that lies inside its strip of the bank,
  // for it walks up to that end on the ground beside the stone, and its strip holds it there.
  function bankClimb(a,route) {
    if((a.unreached?.get(route) ?? 0)>clock) return false;
    const atFirst=descent(a,route);
    if(atFirst===null) return false;
    const end=sampleHabitatSupport(route,atFirst ? .08 : .92,supportPoint);
    return Math.abs(lane(a,end.x,end.z)-end.z)<.1;
  }
  // Whether the end of a support is low enough to step up onto from the floor (MOUNT_RISE).
  function withinReach(point,a) {
    // In the paludarium the height is taken from the water where a stone stands in it.
    const bank=wet && !a.flies && !a.swims;
    const ground=bank ? Math.max(floorAt(point.x,point.z),waterLevel) : floorAt(point.x,point.z);
    return point.y-ground<=(SPECIES_MOUNT_RISE[a.info.id] ?? MOUNT_RISE[habitat] ?? (bank ? (a.hops ? BANK_LEAP : BANK_RISE) : Infinity));
  }
  function reachable(path,a) {
    return path.steep || withinReach(path.points[0],a) || withinReach(path.points[8],a);
  }
  // Whether a walker on this support could ever step down from it: an end low enough, with room on the
  // floor beside it (supportEnd, as leaving finds it once it has stayed long). A pancake tortoise started on
  // a rock at the back hemmed in by others on both ends paced its top all night and never went to its den.
  // Bearded dragons and geckos can start on such rocks too, and pace them; sending them down instead crowds
  // the floor of the doubled terrarium of the contact test past its share of merged bodies, so for now only
  // the crevice sleepers ask it at the start.
  function wayDown(a,path) {
    for(const atFirst of [true,false]) {
      if(path.steep && !atFirst) continue;
      if(withinReach(path.points[atFirst ? 0 : 8],a) && supportEnd(a,path,atFirst,false).edge!==null) return true;
    }
    return false;
  }
  // Whether a climber lying along this support at its middle would be in the panel's sight (CLIMB_IN_SIGHT).
  function climbInSight(a,path) {
    if(!CLIMB_IN_SIGHT.has(a.info.id)) return true;
    const c=path.center, first=path.points[0], last=path.points[8], length=Math.hypot(last.x-first.x,last.z-first.z) || 1;
    return !leafScreened(a,c.x,c.y-a.sole+(a.maxY+a.minY)*.5,c.z,(last.x-first.x)/length,(last.z-first.z)/length);
  }
  function seekSupport(a) {
    if(!a.climber || a.onSupport || a.climbTarget || clock<(a.climbAt ?? Infinity)) return false;
    if(CREVICE_SLEEPERS.has(a.info.id) && denTime(a)) return false;
    // A heron or an egret hunts in the shallows: it looks for a stone to stand on only now and then, and
    // never while it wades.
    const wader=wet && a.info.form==='wader';
    a.climbAt=clock+(wader ? 30+a.phase*6 : 9+a.phase*2);
    if(wader && floorAt(a.x,a.z)<waterLevel) return false;
    const path=findHabitatSupport(a,supports,habitat,(p,route)=>Math.hypot(p.x-a.x,p.z-a.z)<(clock<a.wetUntil?10:7) && reachable(route,a) && climbInSight(a,route)
      && (a.info.id!=='bandedSnail' || route.points.every(pt=>pt.y>waterLevel))
      && (!bankWalker(a) || bankClimb(a,route)),waterLevel);
    if(!path) return false;
    // Climb on at the nearer end that is within reach, stepping up from the ground at the edge beyond it.
    const first=path.points[0], last=path.points[8];
    // A ladder is climbed from its foot. On the paludarium's bank, at the end beside an opening.
    const atFirst=bankWalker(a) ? descent(a,path) : path.steep || !withinReach(last,a)
      || withinReach(first,a) && Math.hypot(first.x-a.x,first.z-a.z)<=Math.hypot(last.x-a.x,last.z-a.z);
    const {end,dx,dz,edge}=supportEnd(a,path,atFirst);
    if(edge===null) { path.taken=false; return false; }
    // On the paludarium's bank it steps up right beside the stone, not from the middle of the opening.
    const ox=end.x+dx*(edge+.15), oz=end.z+dz*(edge+.15), outer=bankWalker(a) ? where.set(ox,lane(a,ox,oz)) : inBounds(a,ox,oz);
    a.climbTarget={path,t:atFirst ? .08 : .92,direction:atFirst ? 1 : -1,until:clock+16,
      x:end.x,y:end.y,z:end.z,outerX:outer.x,outerZ:outer.y,edge:edge+.15,stage:1};
    a.goalX=outer.x; a.goalZ=outer.y; a.intent='climb'; a.thinkAt=clock+16;
    return true;
  }
  // From the end of a rock or branch to the end of another free one close by: it walks or steps across,
  // so climbers on a rock field or a tangle of branches move from one to the next.
  function bridgeTo(a) {
    const here=sampleHabitatSupport(a.support,a.supportT,supportPoint).clone();
    const following=a.followBranch;
    const leaves=a.info.id==='greenKatydid' && a.support.kind==='leaf';
    const vine=a.info.id==='crestedGecko' && a.support.piece==='twistRoot';
    let best=null, nearest=a.info.id==='splendidLeaf' || following || leaves || vine ? 3.2 : 1.5;
    for(const path of leaves ? vivarium.routes(a.info.id) : supports) {
      // A monkey crosses from one stretch of the liana arch to the next, as it climbs onto them.
      if(following && path!==following) continue;
      if(vine && path.piece!=='twistRoot') continue;
      if(path===a.support || path.taken || path.kind!==a.support.kind || !holdsAnimal(a,path,false,habitat)) continue;
      if(a.info.id==='redClawCrab' && path.kind==='wood' && (path.piece!=='mangrove' || path.points.some(p=>p.y<waterLevel-a.wadeDepth))) continue;
      for(const t of [.08,.92]) {
        const end=sampleHabitatSupport(path,t,tangent), d=Math.hypot(end.x-here.x,end.z-here.z);
        if(!(d<nearest && d>.12 && Math.abs(end.y-here.y)<.7)) continue;
        // Nor onto the end of a root inside the trunk it rises into (END_ROOM_PIECES).
        if(END_ROOM_PIECES[habitat]?.has(path.piece) && wallRoom(path)[t<.5 ? 0 : 1]<a.front) continue;
        if(CLIMBING[habitat]?.solid) {
          // Never across through the wood: two roots of the cork tower meet at its trunk, and a snail
          // crossing from one to the other inside it would be gone for seconds.
          const lift=(a.maxY-a.minY)*.5+.04;
          from.set(lerp(here.x,end.x,.2),lerp(here.y,end.y,.2)+lift,lerp(here.z,end.z,.2));
          to.set(lerp(here.x,end.x,.8),lerp(here.y,end.y,.8)+lift,lerp(here.z,end.z,.8));
          if(!scenery.clear(from,to,.06,.06,.06)) continue;
        }
        nearest=d; best={path,t,x:end.x,y:end.y,z:end.z};
      }
    }
    if(!best) return false;
    a.support.taken=false; best.path.taken=true;
    if(a.info.id==='squirrelMonkey' && !following) {
      // The next monkey can use the landing the leader just vacated.
      for(const b of actors) if(b!==a && b.info.id===a.info.id && b.onSupport && !b.bridge
        && b.support.center.distanceTo(a.support.center)<3.2) {
        b.followBranch=a.support; b.bridgeAt=clock+.55; b.supportWait=Math.min(b.supportWait,.55);
        break;
      }
    }
    a.bridge={x:here.x,y:here.y,z:here.z,to:best,distance:nearest,done:0,following:Boolean(following)};
    a.flipPending=false; a.supportWait=0;
    return true;
  }
  function crossBridge(a,dt) {
    const bridge=a.bridge, to=bridge.to, leap=BRANCH_LEAPERS[a.info.id];
    const yaw=Math.atan2(bridge.z-to.z,to.x-bridge.x), turn=wrap(yaw-a.heading);
    if(leap && (bridge.prep ?? 0)<leap.prep) {
      // A leaper first turns to face the other branch and crouches on its own, gathering itself, nose up
      // towards where it will land: a declared pause on the branch.
      if(leap.tail && !bridge.prep) a.gesturePending={ name:leap.tail, free:true };
      bridge.prep=(bridge.prep ?? 0)+dt;
      a.heading+=clamp(turn,-dt*3,dt*3); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      const crouch=Math.sin(Math.PI*.5*Math.min(1,bridge.prep/leap.prep));
      a.y=a.base-leap.crouch*a.scale*crouch;
      const aim=Math.atan2(to.y-bridge.y+leap.arc*a.scale,Math.max(.2,bridge.distance));
      a.pitch=approach(a.pitch,clamp(aim,-.5,.6)*crouch,dt*1.5);
      a.velocity=0; a.amplitude=lerp(a.amplitude,0,.18);
      population.place(a);
      return;
    }
    const pace=a.gait[0]*a.pace*(leap ? leap.speed : .6);
    bridge.done=Math.min(bridge.distance,bridge.done+pace*dt);
    const f=bridge.done/bridge.distance;
    a.heading+=clamp(turn,-dt*3,dt*3); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.x=lerp(bridge.x,to.x,f); a.z=lerp(bridge.z,to.z,f);
    // A little step up and over between the two; a leaper's arc is higher, the more so the longer the gap.
    a.base=lerp(bridge.y,to.y,f)-a.sole+(leap ? (leap.arc+.15*bridge.distance)*a.scale : .12*a.scale)*Math.sin(Math.PI*f);
    // Where the habitat's rule asks for it (CLIMBING), the body tilts with the way up or down to the other
    // branch, nose up the trunk to a higher one; so it does stepping from partway up one of the kapok's roots,
    // where the trunk stopped it (END_ROOM_PIECES), across to the foot of another.
    if(CLIMBING[habitat] || END_ROOM_PIECES[habitat]?.has(to.path.piece)) {
      // The body lies along the way from one hold to the other over no less than its own length, not
      // along the little step: a chameleon stepping across a short gap to the next stretch of the same
      // liana stays nearly level instead of rearing up and pitching nose down over it.
      const slope=Math.atan2(to.y-bridge.y,Math.max(.05,bridge.distance,2*a.halfX));
      // Eased, and never quicker than its body can tip: coming nose down off the end of one branch onto
      // a short way up to the next, the target swings from one side to the other at once.
      a.pitch=approach(a.pitch,lerp(a.pitch,clamp(slope,-.9,.9),1-Math.exp(-dt*6)),dt*2.4);
    }
    a.y=a.base; a.velocity=pace; a.amplitude=lerp(a.amplitude,leap ? 0 : 1,.18);
    // In the air a leaper's legs reach out instead of stepping.
    if(!leap) a.beat+=a.style===CONCERTINA ? 4.35*pace*dt/a.scale : TAU*pace*dt/(a.stride*a.scale);
    population.place(a);
    if(f>=1) {
      a.support=to.path; a.supportT=to.t; a.supportDirection=to.t<.5 ? 1 : -1; a.bridge=null;
      a.supportWait=.3+a.phase*.1;
      gripLoad(a);
    }
  }
  // A liana that takes a climber's weight dips at the frame the animal grips it, stepping on from the
  // ground or across from another hold, rather than at the next of its periodic contacts.
  function gripLoad(a) {
    if(!onContact || !SWAY.has(a.support?.piece)) return;
    a.nextStir=clock+1.2+a.phase*.08;
    onContact(a.x,a.base,a.z,a.scale);
  }
  function dropClimb(a) {
    // On the paludarium's bank a stone it could not get onto is left alone for a minute: the egret paced
    // the bank below one whose end lay past the back of its strip of shore, trying again and again.
    if(a.climbTarget && bankWalker(a)) (a.unreached??=new Map()).set(a.climbTarget.path,clock+60);
    if(a.climbTarget) a.climbTarget.path.taken=false;
    a.climbTarget=null;
    // Given up halfway up, it comes down again instead of dropping in one frame; on the paludarium's bank
    // down the stone under it, over the next body length or so.
    a.climbOffset=(a.climbOffset ?? 0)+(a.climbLift ?? 0); a.climbLift=0; a.climbHold=0;
    a.climbRamp=bankWalker(a) && !a.hops && a.climbOffset>.02 ? a.halfX+.8 : 0;
  }
  function mountSupport(a) {
    const {path,t,direction}=a.climbTarget;
    a.climbTarget=null;
    const at=sampleHabitatSupport(path,t,supportPoint);
    // It climbs up from the ground: the body rises to the support as it starts along it.
    a.climbOffset=(a.climbOffset ?? 0)+a.base+(a.climbLift ?? 0)-(at.y-a.sole);
    a.climbLift=0; a.climbRamp=0;
    a.support=path; a.onSupport=true; a.supportT=t; a.supportDirection=direction;
    a.supportWait=.5+a.phase*.15; a.flipPending=false; a.velocity=0;
    a.x=at.x; a.z=at.z; a.base=at.y-a.sole;
    a.leaveSupportAt=clock+16+a.phase*6; a.mountedAt=clock;
    population.place(a);
    gripLoad(a);
  }
  // When there is no accessible den, head for a quiet patch towards the back.
  // Reserve only a real, dry landing and let the normal walker reach it.
  function nightShelter(a) {
    if(!a.sleepAfter || clock<a.sleepAfter || daylight>=.3 || a.nightActive || a.swims || a.flies ||
        a.cargo || a.afraid || a.visit || a.onSupport || a.stemClimb || a.buzz || a.web || a.asleepInCover) return false;
    a.sleepAfter=clock+5;
    // Keep an approach to a species' own den free before settling nearby.
    if(decorations.some(node=>(DENS.has(node.name) || DEN_TYPES[a.info.id]?.includes(node.name)) &&
      Math.hypot(node.position.x-a.x,node.position.z-a.z)<14)) return false;
    let selected, score=-Infinity;
    for(let i=0;i<16;i++) {
      const x=a.x+Math.sin(i*GOLDEN_ANGLE)*(.6+i*.13);
      const p=inBounds(a,x,lane(a,x,a.z-.75-i*.17));
      const height=floorAt(p.x,p.y),d=Math.hypot(p.x-a.x,p.y-a.z);
      if(d<.45 || wet && height<waterLevel+.05 || !allowedPlace(a,p.x,p.y)) continue;
      const base=baseHeight(a,height), heading=Math.atan2(a.z-p.y,p.x-a.x);
      if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,heading)) continue;
      population.near(p.x,p.y,a.radius+largest+.2,a,spawnNeighbors);
      if(spawnNeighbors.some(b=>intersects(a,p.x,p.y,base,heading,b,.07))) continue;
      const value=-p.y-.45*d+(decorations.some(n=>Math.hypot(n.position.x-p.x,n.position.z-p.y)<a.radius+1.6)?2:0);
      if(value>score) { selected=p; score=value; }
    }
    if(!selected) return false;
    a.intent='shelter'; a.goalX=selected.x; a.goalZ=selected.y;
    a.thinkAt=clock+5+4*Math.hypot(a.x-a.goalX,a.z-a.goalZ)/Math.max(.1,a.gait[0]*a.pace);
    a.visit={intent:a.intent,x:a.goalX,z:a.goalZ,until:a.thinkAt,night:true};
    return true;
  }
  function destination(a) {
    // A new aim is no longer the water it was going to drink at, unless it chooses that again.
    a.drinkFrom=null;
    // On its way to climb a support, it keeps that aim for a while even when it has to replan.
    if(a.climbTarget) {
      const target=a.climbTarget;
      if(clock<=target.until) {
        a.goalX=target.stage===1 ? target.outerX : target.x; a.goalZ=target.stage===1 ? target.outerZ : target.z;
        a.intent='climb'; return;
      }
      dropClimb(a);
    }
    // An afraid animal makes for cover before anything else, and a crevice sleeper for its den.
    if((a.afraid || CREVICE_SLEEPERS.has(a.info.id) && denTime(a) ||
      !wet && !a.nightActive && daylight<.3 && !a.flies && !a.swims && !a.visit && !a.cargo) && visitFurniture(a)) return;
    // On its way to drink, to its den or to warm up, it keeps to that aim when a way round a rock or a second
    // thought breaks in, until the time it allowed for getting there runs out.
    const visit=a.visit;
    a.visit=null;
    if(visit && clock<visit.until && !a.onSupport) {
      a.visit=visit; a.goalX=visit.x; a.goalZ=visit.z; a.intent=visit.intent; a.drinkFrom=visit.drinkFrom; a.den=visit.den;
      a.thinkAt=Math.max(a.thinkAt,visit.until);
      return;
    }
    if(nightShelter(a)) return;
    if(a.crossing && clock<a.crossing.until) {
      a.goalX=a.crossing.x; a.goalZ=a.crossing.z; a.thinkAt=a.crossing.until;
      a.crossing=null; a.intent='cross'; return;
    }
    if(forestVisit(a)) return;
    if(vivarium && a.info.form==='snail' && !a.onSupport && clock>=(a.fungusAt ?? 0)) {
      a.fungusAt=clock+12;
      const shelf=decorations.find(n=>n.name==='shelfFungi' && FOOD.has(n.name));
      const p=shelf && feedingEdge(a,shelf,Math.atan2(a.z-shelf.position.z,a.x-shelf.position.x));
      if(p) {
        a.goalX=p.x; a.goalZ=p.y; a.intent='fungus';
        a.thinkAt=clock+5+2*Math.hypot(a.x-p.x,a.z-p.y)/Math.max(.05,a.gait[0]*a.pace);
        a.visit={x:p.x,z:p.y,intent:a.intent,until:a.thinkAt,piece:shelf};
        a.fungusAt=a.thinkAt+10;
        return;
      }
    }
    if(a.hungry && !a.afraid && !denTime(a) && !(a.thirst>.7) &&
      (a.info.form==='tortoise' || CROPPERS.has(a.info.id) || a.info.form==='shrimp' ||
       a.info.form==='catfish' || a.info.form==='hummingbird' || FLOWER_VISITS[a.info.id]) && visitPlant(a)) return;
    if(planet?.destination(a,clock,daylight)) return;
    if(desert?.destination(a,clock,daylight)) return;
    if(vivarium && !a.onSupport && (a.info.id==='goldDart' || a.info.id==='pantherChameleon')
      && clock>=(a.stalkAt ?? 0)) {
      a.stalkAt=clock+4;
      let prey, best=12;
      for(const b of actors) {
        if(!b.visible || (a.info.id==='goldDart' ? b.info.form!=='ant' : b.info.form!=='cricket')) continue;
        const distance=Math.hypot(a.x-b.x,a.z-b.z);
        if(distance<best && b.base-floorAt(b.x,b.z)<1.12) { best=distance; prey=b; }
      }
      if(prey) {
        const yaw=Math.atan2(a.z-prey.z,prey.x-a.x);
        const p=inBounds(a,prey.x-.81*Math.cos(yaw),prey.z+.81*Math.sin(yaw));
        a.goalX=p.x; a.goalZ=p.y; a.intent='stalk'; a.thinkAt=clock+4+best/a.gait[0];
        a.visit={x:p.x,z:p.y,intent:a.intent,until:a.thinkAt};
        return;
      }
    }
    if(vivarium && !a.onSupport && clock>=(a.hostAt ?? 0) &&
      ['blueDart','strawberryDart','redFoot','carpetChameleon'].includes(a.info.id)) {
      const id=a.info.id;
      a.hostAt=clock+9+a.phase;
      if((id==='blueDart' || id==='redFoot') && (a.drinkNext ?? a.index%2===1)) {
        a.drinkNext=false;
        if(decorations.some(n=>n.name==='springBowl')) {
          a.thirst=1; a.nextFurniture=clock;
          if(visitFurniture(a)) return;
        }
      }
      const spot=vivarium.browse(a);
      if(spot) {
        const p=inBounds(a,spot.x,spot.z);
        a.drinkNext=true;
        a.intent=id==='carpetChameleon' ? 'low foliage' : id==='redFoot' ? 'fallen fruit' : 'nursery';
        a.goalX=p.x; a.goalZ=p.y;
        a.thinkAt=clock+5+3*Math.hypot(p.x-a.x,p.y-a.z)/a.gait[0];
        a.visit={x:p.x,z:p.y,intent:a.intent,until:a.thinkAt,host:spot.host};
        if(id==='strawberryDart' && a.index===0 && clock>=(a.carryAt ?? 0)) {
          a.carryAt=clock+150; a.carryUntil=a.thinkAt;
        }
        return;
      }
    }
    if(forest && !a.onSupport && clock>=(a.hostAt ?? 0)) {
      if(a.info.id==='amazonDart' || a.info.id==='tamarin') {
        a.hostAt=clock+12+a.phase;
        let site,score=Infinity;
        ecology?.plants.nearby(a.x,a.z,14,(p,d2)=>{
          if(p.species!=='vriesea' || d2>=score || Math.abs(p.x)>visibleWidth(p.z)*.89 || p.z>6) return;
          site=p; score=d2;
        });
        if(site) {
          const reach=a.info.id==='tamarin'?a.front*.65:.1;
          const yaw=Math.atan2(a.z-site.z,site.x-a.x);
          const p=inBounds(a,site.x-reach*Math.cos(yaw),site.z+reach*Math.sin(yaw));
          a.goalX=p.x; a.goalZ=p.y; a.intent='bromeliad';
          a.thinkAt=clock+6+2*Math.sqrt(score)/a.gait[0];
          a.visit={x:p.x,z:p.y,intent:a.intent,until:a.thinkAt,host:site};
          return;
        }
      } else if(a.info.id==='rainbowBoa') {
        a.hostAt=clock+11+a.phase;
        const node=decorations.find(n=>n.name==='buttress' || n.name==='figRoots');
        if(node) {
          const p=feedingEdge(a,node,Math.atan2(a.z-node.position.z,a.x-node.position.x));
          if(p) {
            a.goalX=p.x; a.goalZ=p.y; a.intent='roots';
            a.thinkAt=clock+10+2*Math.hypot(a.x-p.x,a.z-p.y)/a.gait[0];
            a.visit={x:p.x,z:p.y,intent:a.intent,until:a.thinkAt};
            return;
          }
        }
      }
    }
    const fruit=a.info.id==='goliath' || a.info.id==='agouti';
    if((fruit || a.info.id==='pitta' || a.info.id==='oliveMillipede') && clock>=(a.litterAt ?? 0)) {
      const bed=decorations.find(n=>n.name===(fruit?'cocoaPods':'riverCache'));
      const p=bed && (fruit ? feedingEdge(a,bed,Math.atan2(a.z-bed.position.z,a.x-bed.position.x)) : inBounds(a,bed.position.x,bed.position.z));
      if(bed && !p) a.litterAt=clock+5;
      if(p) {
        a.goalX=p.x; a.goalZ=p.y; a.intent=fruit?'fruit':'litter';
        a.thinkAt=clock+Math.max(22,Math.hypot(a.x-p.x,a.z-p.y)/Math.max(.05,a.gait[0]*a.pace)*1.6);
        a.litterAt=a.thinkAt+5+a.phase;
        a.visit={x:p.x,z:p.y,intent:a.intent,until:a.thinkAt};
        return;
      }
    }
    if(seekCompany(a)) return;
    if(inspect(a)) return;
    if(seekStem(a)) return;
    if(a.info.id==='spottedTurtle' && reedMargin(a)) return;
    if(shelves.length && (a.info.id==='paintedTurtle' || a.info.id==='muskTurtle') && seekShelf(a)) return;
    if(seekLog(a)) return;
    if(seekSupport(a)) return;
    if(a.info.form==='ant' && antTrail(a)) return;
    if(seekLight(a)) return;
    if(visitPlant(a)) return;
    // Whatever it went for last, the next goal is a new one: a stale den or drink must not make it
    // rest again wherever it next arrives.
    a.intent='explore';
    if(visitFurniture(a)) return;
    if(rejoinShoal(a) || keepSchool(a) || bedStone(a)) return;
    // Cover, basking and company are chosen with or without Smart behaviour; Smart adds reactions and replanning.
    if(chooseInterest(a)) return;
    if (a.info.group === 'fish') {
      // Carry momentum into the next waypoint. Widen the search only at a bank or obstacle.
      const bend = (random() - .5) * .85;
      const reach = 2.8 + random() * 2.8;
      for (const offset of [0, .48, -.48, .95, -.95, 1.65, -1.65, 2.45, -2.45]) {
        const yaw = a.heading + bend + offset;
        const p = inBounds(a, a.x + Math.cos(yaw) * reach, a.z - Math.sin(yaw) * reach);
        const x = p.x, z = p.y;
        if (Math.hypot(x - a.x, z - a.z) < 1.7 ||
            !obstacleFree(a, a.x, a.z, a.base, x, z, baseHeight(a, floorAt(x,z)), yaw)) continue;
        a.goalX = x; a.goalZ = z; a.thinkAt = clock + 2.4 + random() * 1.6;
        return;
      }
    }
    const span=a.flies?5.8:3.6,roam=a.flies?width*.55:Math.min(width*.44,7.7);
    const visitBank=a.amphibious && random()<.42;
    let spare=null;
    for(let i=0;i<12;i++) {
      const aimX=a.homeX+(random()*2-1)*roam;
      const aimZ=a.info.id==='wetlandFirefly' ? channelZ(aimX)-.6+(random()-.5)*4
        : a.amphibious ? channelZ(aimX)+(visitBank ? -3.9-random()*.72 : (random()*2-1)*1.9)
        : a.homeZ+(random()-.5)*span;
      const p=inBounds(a,aimX,aimZ);
      const x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
      const heading=Math.atan2(a.z-z,x-a.x);
      // Walkers first look for somewhere ahead, so they curve on rather than stop to turn round.
      if(i<8 && !a.flies && Math.abs(wrap(heading-a.heading))>2.0) continue;
      if(!obstacleFree(a,x,z,base,x,z,base,heading) || Math.hypot(x-a.x,z-a.z)<.65) continue;
      if(obstacleFree(a,a.x,a.z,a.base,x,z,base,heading)) { a.goalX=x; a.goalZ=z; return; }
      if(!spare) spare={x,z};
    }
    // A home-range sample may repeatedly land inside a large rock. First try
    // short reachable steps around the current position, including along a bank.
    for(let i=0;i<12;i++) {
      const yaw=a.heading+i*GOLDEN_ANGLE;
      const p=inBounds(a,a.x+Math.cos(yaw)*1.5,a.z-Math.sin(yaw)*1.5);
      const base=baseHeight(a,floorAt(p.x,p.y));
      if(Math.hypot(p.x-a.x,p.y-a.z)>.4 && obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) {
        a.goalX=p.x; a.goalZ=p.y; return;
      }
    }
    if(spare) { a.goalX=spare.x; a.goalZ=spare.z; return; }
    // Boxed in on every side: head somewhere anyway and pass through what is in the way, rather than
    // take the current spot as a goal and rest there again and again.
    for(const turn of [0,Math.PI,1.3,-1.3]) {
      const yaw=a.heading+turn+(random()-.5)*.6;
      const p=inBounds(a,a.x+Math.cos(yaw)*2.2,a.z-Math.sin(yaw)*2.2);
      if(Math.hypot(p.x-a.x,p.y-a.z)<.8) continue;
      a.goalX=p.x; a.goalZ=p.y; a.ghostUntil=Math.max(a.ghostUntil,clock+1.4); a.ghostReason='boxed';
      return;
    }
    a.goalX=a.x; a.goalZ=a.z;
  }
  function locate(a,angle,distance) {
    const x=a.x+Math.cos(angle)*distance,free=a.z-Math.sin(angle)*distance,z=lane(a,x,free);
    // Outside its strip of shore (come down off the far end of a stone, say) an animal of the paludarium's
    // bank walks back into it along its heading, going anywhere no further out than it stands: pulled
    // straight into the strip, it slid sideways for metres while it faced down the stone's flank.
    if(bankWalker(a) && z!==free) {
      const out=a.z-lane(a,a.x,a.z);
      if(out && Math.sign(free-z)===Math.sign(out)) return where.set(x,z+Math.sign(out)*Math.min(Math.abs(free-z),Math.abs(out)));
    }
    return where.set(x,z);
  }
  // Larger animals take precedence: an animal steers round residents of its own size or larger,
  // and a smaller one never makes a larger one change course. Animals of a size share the dodge.
  function defers(a,b) {
    // In a school (SCHOOLS) a fish gives way only to those ahead of it, the leader to none of them: they keep
    // their slots clear behind it, and the leader held back by the fish at its heels jammed the whole group.
    if(a.info.id===b.info.id && SCHOOLS[a.info.id]) return (b.schoolRank ?? 0)<(a.schoolRank ?? 0);
    return b.radius>=a.radius*.85;
  }
  // An animal that has brushed into one of its own size or larger moves off it: the direction
  // away from the bodies it overlaps, or null when it overlaps none.
  const apart=new THREE.Vector2();
  function overlapped(a) {
    apart.set(0,0);
    for(const b of neighbors) {
      if(!b.visible || b.flies!==a.flies || !defers(a,b) || !intersects(a,a.x,a.z,a.base,a.heading,b,0)) continue;
      const dx=a.x-b.x,dz=a.z-b.z,d=Math.hypot(dx,dz);
      if(d<1e-4) { apart.x+=Math.cos(a.phase); apart.y+=Math.sin(a.phase); }
      else { apart.x+=dx/d; apart.y+=dz/d; }
    }
    return apart.lengthSq()>1e-6 ? apart.normalize() : null;
  }
  // Seen coming: a resident of its size or larger whose course will cross this one's within a second and
  // a half. The smaller one, or both between equals, steps aside early, before they touch; the larger
  // holds its course. Returns the way to step and how pressing it is, or null.
  const evasion=new THREE.Vector3();
  function oncoming(a,moving) {
    const vx=moving ? a.cos*a.velocity : 0, vz=moving ? -a.sin*a.velocity : 0;
    let urgency=0;
    for(const b of neighbors) {
      if(!b.visible || b.flies!==a.flies || b.onSupport || !defers(a,b) || !sharesHeight(a,a.base,b)) continue;
      const bvx=b.cos*b.velocity, bvz=-b.sin*b.velocity;
      const dx=a.x-b.x, dz=a.z-b.z, wx=vx-bvx, wz=vz-bvz, w2=wx*wx+wz*wz;
      if(w2<.0025) continue;
      const t=clamp(-(dx*wx+dz*wz)/w2,0,1.6);
      const cx=dx+wx*t, cz=dz+wz*t, d=Math.hypot(cx,cz);
      const reach=.5*(a.halfX+a.halfZ+b.halfX+b.halfZ)+.1;
      if(d>=reach) continue;
      const u=(1-t/1.6)*(.35+.65*(1-d/reach));
      if(u<=urgency) continue;
      urgency=u;
      // Away from where the two would meet; head-on, each keeps to its own right.
      if(d>.02*reach) evasion.set(cx/d,cz/d,u);
      else { const w=Math.sqrt(w2); evasion.set(wz/w,-wx/w,u); }
    }
    return urgency>0 ? evasion : null;
  }
  // The same check as permits() for the other residents only, used while passing through scenery.
  function animalsClear(a,angle,distance) {
    const p=locate(a,angle,distance),x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
    for(const b of neighbors) if(defers(a,b) && (intersects(a,x,z,base,angle,b,.06) || intersects(a,x,z,base,angle,b,.06,.34))) return false;
    return true;
  }
  // How far ahead an animal checks its way: from its own walking pace, not from its speed of the moment,
  // or it would slow down, find the way clear, speed up, find it blocked and slow down again.
  function lookAhead(a,distance) {
    return Math.min(distance,.68+a.radius*.65+a.gait[0]*a.pace*.46);
  }
  // A dodge lasts a moment: the animal keeps to the side it chose instead of swinging back and forth.
  function dodge(a,side,angle) {
    a.side=side; a.sideUntil=clock+.8;
    return angle;
  }
  function animalCourse(a,direct,distance) {
    const look=lookAhead(a,distance);
    for(const turn of [0,.38,-.38,.74,-.74,1.1,-1.1]) if(animalsClear(a,direct+turn,look)) return direct+turn;
    return direct;
  }
  function permits(a,angle,distance,margin,level=a.level,lead=.34,precise=a.elongated,facing=angle) {
    const p=locate(a,angle,distance),x=p.x,z=p.y;
    if(Math.abs(x)>visibleWidth(z)*.95) return false;
    // Water an animal may not enter is no way out either.
    if(!allowedPlace(a,x,z)) return false;
    const travelled=Math.hypot(x-a.x,z-a.z);
    if(distance>.28 && travelled<distance*.47) return false;
    const base=baseHeight(a,floorAt(x,z),level);
    if(!obstacleFree(a,a.x,a.z,baseHeight(a,a.floor,level),x,z,base,facing,precise)) return false;
    for(const b of neighbors) {
      if(!defers(a,b)) continue;
      if(intersects(a,x,z,base,facing,b,margin) || intersects(a,x,z,base,facing,b,margin,lead)) return false;
    }
    return true;
  }
  // Other animals never hold a step up: when two still meet they brush past each other. Scenery
  // is solid, except that an animal held up by it swims, flies or walks on through for a moment
  // rather than stand still. Water and the edges of the habitat always hold.
  function allowedPlace(a,x,z) {
    // Coming down off a stone that leans out over the water, an animal walks on at the stone's height, or down
    // its flank, to the edge where it reaches the ground (climbHold, climbRamp): it is on the rock, not in the
    // water below it.
    if(wet && (a.climbHold>0 || a.climbRamp>0) && !a.onSupport) return Math.abs(x)/visibleWidth(z)<=Math.max(.951,Math.abs(a.x)/visibleWidth(a.z)-1e-6);
    if(wet && !a.flies && !a.swims && !a.surfaceSwimmer && !(a.hops && a.info.group==='amphibians') && a.info.movement!=='wade' && floorAt(x,z)<=waterLevel) return false;
    // A wader goes no deeper than it can stand, unless the step takes it towards the shore.
    if(wet && a.wadeDepth!==undefined && !a.flies) {
      const depth=waterLevel-floorAt(x,z);
      if(depth>a.wadeDepth && depth>waterLevel-floorAt(a.x,a.z)+1e-6) return false;
    }
    if(!a.flies && !a.swims) for(const pool of waterPools()) {
      if(pool.wallow && a.info.form==='tapir') continue;
      const d=Math.hypot(x-pool.x,z-pool.z);
      if(d<pool.r && d<Math.hypot(a.x-pool.x,a.z-pool.z)-1e-6) return false;
    }
    // The side of the view holds, but an animal right at it may always move along or back in from it:
    // a step is refused only if it would take it further out than it already is.
    return Math.abs(x)/visibleWidth(z)<=Math.max(.951,Math.abs(a.x)/visibleWidth(a.z)-1e-6);
  }
  // The water in the bowls, basins, springs and wallows among the furniture, refreshed when it moves.
  let pools=null;
  const poolBox=new THREE.Box3(), poolSize=new THREE.Vector3(), poolCentre=new THREE.Vector3();
  function waterPools() {
    if(pools) return pools;
    pools=[];
    for(const node of decorations) {
      if(!WATER.has(node.name)) continue;
      poolBox.setFromObject(node); poolBox.getSize(poolSize); poolBox.getCenter(poolCentre);
      pools.push({x:poolCentre.x,z:poolCentre.z,r:Math.min(poolSize.x,poolSize.z)*.36,wallow:node.name==='tapirPool'});
    }
    return pools;
  }
  function canAdvance(a,x,z,base,yaw) {
    if(!allowedPlace(a,x,z)) return false;
    return clock<a.ghostUntil || obstacleFree(a,a.x,a.z,a.base,x,z,base,yaw);
  }
  function chooseLevel(a,direct,look) {
    if(!a.flies && !a.swims) return false;
    // Choose an unobstructed depth under a bank or a flight path over a log. The
    // vertical move itself is swept every step, alongside the horizontal movement.
    // A bottom dweller rises only as far as it must, a stone's or a log's height over the bottom first: from
    // the bottom the low depth was too close to try, and it went straight up to just under the surface.
    const column=Math.max(.3,baseHeight(a,a.floor,1)-baseHeight(a,a.floor,0));
    const film=SURFACE_FISH[a.info.id];
    // A loach (BED_RESTERS) keeps to the gravel: it slips over a stone a hand's breadth up, or past it, but never
    // goes up into the water: nosing up to its stone it went up to the surface to get past it, and lay by it
    // three metres up.
    const levels=a.swims ? (BOTTOM.has(a.info.id) ? (BED_RESTERS[a.info.id] ? [.3/column] : [.3/column,.7/column,.87]).filter(l=>l<=.87) : film ? [a.homeLevel,...film.dodge] : [.08,.87])
      : [a.homeLevel+.78,a.homeLevel+1.6,Math.max(1.05,a.homeLevel-.68)];
    for(const level of levels) {
      if(Math.abs(level-a.level)<.09) continue;
      const base=baseHeight(a,a.floor,level);
      if(!obstacleFree(a,a.x,a.z,a.base,a.x,a.z,base) || !permits(a,direct,look,.16,level)) continue;
      a.goalLevel=level; a.levelTime=BOTTOM.has(a.info.id) && !a.amphibious ? 1.5 : 3.0; return true;
    }
    return false;
  }
  // The same route check as permits() without other residents: true when only an animal is in the way.
  function sceneryClear(a,angle,distance,level=a.level) {
    const p=locate(a,angle,distance),x=p.x,z=p.y;
    if(Math.abs(x)>visibleWidth(z)*.95) return false;
    return obstacleFree(a,a.x,a.z,baseHeight(a,a.floor,level),x,z,baseHeight(a,floorAt(x,z),level),angle);
  }
  // A larger animal keeps its precedence over smaller ones, but goes round one ahead of it when a slight
  // turn will do, rather than walk through it. It never slows down or waits for a smaller one.
  function courteous(a,angle,distance) {
    const p=locate(a,angle,distance),x=p.x,z=p.y,base=baseHeight(a,floorAt(x,z));
    for(const b of neighbors) {
      if(!b.visible || b.flies!==a.flies || defers(a,b)) continue;
      if(intersects(a,x,z,base,angle,b,.04) || intersects(a,x,z,base,angle,b,.04,.34)) return false;
    }
    return true;
  }
  function selectCourse(a,direct,distance) {
    const look=lookAhead(a,distance);
    // Back to the direct line only once it is clear with room to spare, so the course does not alternate
    // between straight and aside at every replanning.
    const dodging=a.side && clock<(a.sideUntil ?? 0);
    if(permits(a,direct,look,.16) && (!dodging || permits(a,direct,look*1.3,.26))) {
      if(!courteous(a,direct,look)) {
        const preferred=a.side || (wrap(a.heading-direct)<0 ? -1 : 1);
        for(const turn of [.38,-.38,.74,-.74]) {
          const angle=direct+turn*preferred;
          if(permits(a,angle,look,.16) && courteous(a,angle,look)) return dodge(a,Math.sign(turn*preferred),angle);
        }
      }
      a.side=0; return direct;
    }
    // Both residents keep the same passing side in a head-on encounter. Tiny
    // alternate signs caused by wrapping +π to -π must not reverse that decision.
    const bearing=wrap(a.heading-direct);
    const preferred=a.side || (Math.abs(bearing)<.42 ? 1 : Math.sign(bearing));
    // A flier or swimmer meeting another animal veers gently to one side; it climbs over a log
    // or rock (or dives under a bank), and changes height to pass an animal only when there is no room aside.
    if((a.flies || a.swims) && sceneryClear(a,direct,look)) {
      for(const side of [preferred,-preferred]) {
        for(const turn of turns.slice(0,3)) {
          const angle=direct+turn*side;
          if(permits(a,angle,look,.1)) return dodge(a,side,angle);
        }
      }
    }
    if(chooseLevel(a,direct,look)) { a.side=0; return direct; }
    for(let pass=0;pass<2;pass++) {
      const side=pass ? -preferred : preferred;
      for(const turn of turns) {
        const angle=direct+turn*side;
        if(permits(a,angle,look,.075)) return dodge(a,side,angle);
      }
    }
    for(let i=0;i<=turns.length*2;i++) {
      const angle=i===0?direct:direct+(i%2?preferred:-preferred)*turns[(i-1)>>1];
      if(permits(a,angle,look*.78,.035,a.level,.24,true)) return angle;
    }
    return null;
  }
  // Measure displacement from a stable point. Braking, pivoting, or shuffling
  // back and forth can report speed for many ticks without leaving a corner.
  function recoverCourse(a) {
    const stride=clamp(a.radius*.85,.45,1.35);
    const side=Math.sin(a.phase)>=0 ? 1 : -1;
    // A canopy bird held up on its way to the start of its glide, which lies in open air, flies on through
    // whatever holds it up; it gives the perch up only when its time for getting there runs out.
    if(a.flies && a.approach && a.returnIn<=0) { a.ghostUntil=Math.max(a.ghostUntil,clock+1.5); a.ghostReason='perch'; return; }
    if(a.flies && a.support && a.returnIn<=0) {
      a.returnIn=8+a.phase; a.goalLevel=a.homeLevel; a.levelTime=3;
    }
    let best=0, bestAngle, bestX, bestZ, bestSpan;
    for(const offset of [0,.48,-.48,.97,-.97,1.57,-1.57,2.66,-2.66,Math.PI]) {
      const angle=a.heading+side*offset;
      // Follow the actual terrain profile. An endpoint across a dip can be
      // clear even when the first step of that same route hits a rock.
      for(let i=1;i<=8;i++) {
        const span=stride*i/6;
        if(!permits(a,angle,span,.021,a.level,0,true,a.heading)) break;
        const p=locate(a,angle,span), distance=Math.hypot(p.x-a.x,p.y-a.z);
        if(distance<span*.65) break;
        // Ways out ahead are preferred: the animal walks out forwards rather than backing away.
        const score=distance*(.55+.45*Math.max(0,Math.cos(offset)));
        if(score>best) {
          best=score; bestAngle=angle; bestX=p.x; bestZ=p.y; bestSpan=span;
        }
      }
    }
    if(best>.06) {
      a.goalX=bestX; a.goalZ=bestZ; a.touchX=null;
      a.escapeYaw=bestAngle; a.reversing=false;
      a.maneuver=1; a.escapeTime=clamp(bestSpan/Math.max(.09,a.gait[0]*.63),1.1,4.0);
      a.planIn=0; a.rest=0; a.side=0;
      return;
    }
    a.planIn=0; a.touchX=null;
    destination(a);
  }
  function prev(a,snap=false) {
    a.olderX=snap?a.x:a.oldX; a.olderY=snap?a.y:a.oldY; a.olderZ=snap?a.z:a.oldZ;
    a.oldX=a.x; a.oldZ=a.z; a.oldY=a.y; a.oldYaw=a.heading; a.oldPitch=a.pitch;
    a.oldRoll=a.roll; a.oldBeat=a.beat; a.oldAmplitude=a.amplitude; a.oldFloor=a.floor; a.oldBase=a.base;
    a.oldWingPower=a.wingPower;
    a.oldFold=a.fold; a.oldFlare=a.flare;
  }
  function start(a,shape) {
    a.gait=gaits[a.info.movement]; a.flies=flights.has(a.info.movement); a.swims=a.info.movement==='swim';
    a.amphibious=wet && ['newt','turtle'].includes(a.info.form);
    // Frogs, water snakes, the water dragon and the water skinks go into the paludarium's water and swim
    // at the surface: frogs with kicks of their hind legs, snakes with their usual wave, lizards paddling.
    a.surfaceSwimmer=wet && !a.flies && !a.swims && (['frog','toad'].includes(a.info.form)
      || ['grassSnake','ribbonSnake','waterDragon','waterSkink','crocSkink'].includes(a.info.id));
    a.sidewinding=a.info.id==='sidewinder' || a.info.id==='hornedViper';
    // A sidewinder lies nearly broadside to its way, head a little ahead: its sections on the sand then
    // lie aslant to the way, as its tracks do, and can stay still while the body moves on.
    a.facingOffset=a.sidewinding ? 1.45 : a.info.form==='crab' ? Math.PI/2 : 0;
    a.immersion=a.swims ? 1 : 0;
    // The stride follows the species' own legs: longer legs take longer, slower steps. The shader plants
    // each foot with the same stride, so the feet stay put on the ground during the stance.
    const stride=speciesStrides[a.info.id] ?? strides[a.info.form];
    a.stride = (stride ?? .48)*clamp(liveryFor(a.info)?.shape?.legs ?? 1,.6,1.6);
    // Whether its steps follow the ground it covers (walkers) or a cadence of their own (the rest).
    a.strides=Boolean(stride);
    a.hops=a.info.movement==='hop' || ['jerboa','kangarooRat'].includes(a.info.id);
    if(a.info.id==='reedFrog' || a.info.id==='glassFrog' || STEM_HABITS[a.info.id]?.host) a.stemAt=0;

    if(a.hops) {
      const short=a.info.form==='toad', long=a.info.form==='hare' || a.info.id==='jerboa';
      a.flightTime=(short ? .31 : long ? .49 : .38)*Math.sqrt(a.scale);
      a.jumpHeight=(short ? .105 : long ? .30 : .21)*a.scale;
      a.jumpPhase=1; a.jumpWait=0; a.launchSpeed=0;
      // A wagtail's hop is one quick step; its short flights keep the length of an ordinary hop's.
      if(STEPPERS[a.info.id]) { a.hopTime=a.flightTime; a.flightTime=STEPPERS[a.info.id].step*Math.sqrt(a.scale); }
    }
    a.nightActive=a.info.id==='scarab' || a.info.id==='splendidLeaf' || nightAnimals.has(a.info.form) && !DAY_GECKOS.has(a.info.id);
    a.halfX=Math.max(shape.x,.31)*a.scale+.025; a.halfZ=Math.max(shape.z,.31)*a.scale+.025;
    // How far the body reaches ahead of its middle, short of the tail behind it.
    a.front=Math.min(shape.front ?? shape.x,shape.x)*a.scale+.025;
    a.turnClearance=shape.reach*a.scale+.04;
    a.minY=Math.min(shape.minY,.09)*a.scale; a.maxY=Math.max(shape.maxY,.40)*a.scale;
    a.sole=shape.minY*a.scale;
    // How deep a wader may stand: a crab only on the wet margin, a heron or egret up to its knees.
    if(a.info.movement==='wade') a.wadeDepth=a.info.form==='crab' ? (a.maxY-a.minY)*.3 : a.maxY*.3;
    a.nextContact=0;
    a.parts=shape.parts.map(p=>({x:p.x*a.scale,hx:p.hx*a.scale,hz:p.hz*a.scale,minY:p.minY*a.scale,maxY:p.maxY*a.scale}));
    // A heron or an egret stands high on thin legs: only its legs come down among the stones and reeds, the
    // body is above them. The part that reaches the ground is split into the legs, a narrow column up to
    // where the other parts begin, and the body over them.
    if(a.info.form==='wader') {
      const body=Math.min(...a.parts.filter(p=>p.minY>a.maxY*.2).map(p=>p.minY));
      a.legs=.09*a.scale;
      if(Number.isFinite(body)) a.parts=a.parts.flatMap(p=>p.minY>=body ? [p]
        : [{...p,hx:Math.min(p.hx,a.legs),hz:Math.min(p.hz,a.legs),maxY:body},{...p,minY:body}]);
      // It steps over what lies across its way below its knees, as an egret steps over a log on a stone.
      if(Number.isFinite(body)) a.knee=body*.5;
    }
    a.radius=Math.hypot(a.halfX,a.halfZ);
    // A snake, an iguana or a long-tailed lizard plans its way with its real outline: the circle round
    // its whole length would close gaps its body passes through easily.
    a.elongated=!a.flies && a.halfX>1.8*a.halfZ;
    a.bob=a.flies?a.gait[3]+.075:a.swims?.055:a.hops?a.jumpHeight:a.sidewinding?.27*a.scale:.04;
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    largest=Math.max(largest,a.radius);
    a.beat=random()*TAU; a.phase=random()*TAU; a.altitude=.67+.75*random();
    if(['scarab','flowerChafer','sunBeetle'].includes(a.info.id)) a.buzzAt=3+a.phase;
    if(a.hops) a.beat=TAU;
    a.pace=.84+.34*random(); a.depth=a.info.form==='shrimp'?.025+random()*.018:a.info.form==='catfish'?.12:.16+random()*.31;
    if(['ricefish','killifish'].includes(a.info.id)) a.depth=.72+.23*a.depth;
    if(BOTTOM.has(a.info.id)) a.depth=.03;
    // The emperor patrols the water fast.
    if(PATROL.has(a.info.id)) a.pace*=2.1;
    a.pace*=CONCERTINA_PACE[a.info.id] ?? 1;
    a.homeLevel=a.flies?a.gait[2]*a.altitude:a.depth;
    if(a.info.id==='thorntail') a.homeLevel=4.8+.9*a.phase/TAU;
    // The bottom-dwelling turtle and newt walk on the bottom itself, feet down, rather than hovering over it,
    // and the loach and the corydoras swim close over the gravel: the share of the water column they kept
    // above it put them a hand's breadth up in the deep channel.
    if(BOTTOM.has(a.info.id)) a.homeLevel=0;
    if(SURFACE_FISH[a.info.id]) a.homeLevel=lerp(...SURFACE_FISH[a.info.id].level,a.phase/TAU);
    if(SCHOOLS[a.info.id]) a.homeLevel=lerp(...SCHOOLS[a.info.id].level,a.phase/TAU);
    // Fireflies fly low among the leaves, where their flashes light the plants, the ground and the water.
    if(a.info.form==='firefly') a.homeLevel=.42+.62*(a.altitude-.67);
    if(a.info.id==='canopyFirefly') a.homeLevel=3.55+1.6*a.phase/TAU;
    if(a.info.id==='postman') a.pace*=.76;
    if(a.info.id==='wetlandFirefly') a.homeLevel=waterLevel+.33+.38*(a.altitude-.67);
    a.level=a.goalLevel=a.homeLevel; a.levelTime=0;
    a.velocity=0; a.turnRate=0; a.pitch=0; a.roll=0; a.fleeUntil=0; a.amplitude=a.flies?.57:0; a.appear=1;
    a.wingPower=1; a.wingRate=(wingCadence[a.info.form] ?? a.gait[1])*a.pace/Math.sqrt(a.scale)*(BROAD_WINGS[a.info.id]?.cadence ?? 1);
    if(a.info.id==='demoiselle') a.wingRate*=.48;
    if(BROAD_WINGS[a.info.id]) a.rock=BROAD_WINGS[a.info.id].rock;
    // A walker with a rhythm of its own (the tomato frog's short bouts) keeps it from its first bout.
    const rhythm=WALK_RHYTHM[a.info.id];
    a.bout=rhythm ? lerp(rhythm.bout[0],rhythm.bout[1],a.phase/TAU) : 3+a.phase*1.3;
    a.supportBlocked=0;
    a.nextVisit=0; a.senseAt=0;
    a.thinkAt=0; a.noticeAt=.45+a.phase*.13; a.intent='explore'; a.visit=null; a.restFor=null;
    a.rest=0; a.side=0; a.stuck=0; a.escapeTime=0; a.maneuver=0; a.reversing=false; a.ghostUntil=-Infinity;
    a.planIn=0; a.course=a.heading; a.hasCourse=true;
    // A ground bird keeps its wings folded between its short flights.
    a.fold=a.hops && a.info.group==='birds' ? 1 : 0;
    const canopy=a.flies && CANOPY_PERCHERS.has(a.info.id);
    a.support=findHabitatSupport(a,supports,habitat,(p,path)=>{
      if(desert && a.index===0 && (decorations.some(n=>desert.rooms[a.info.id]?.includes(n.name))
        || ['knobtail','spinyAgama','chuckwalla','helmetGecko','desertIguana'].includes(a.info.id))) return false;
      if(a.info.id==='mossHopper' && actors.some(b=>b.support?.node===path.node)) return false;
      if(a.flies && (p.z<backAt(a,p.x) || p.z>6.8 || Math.abs(p.x)>visibleWidth(p.z)*.94)) return false;
      // A walker starts only on a branch it could have climbed onto, and come down from on foot.
      if(!a.flies && !path.only && (!reachable(path,a) || !climbInSight(a,path))) return false;
      if(bankWalker(a) && descent(a,path)===null) return false;
      // A crevice sleeper must be able to go to its den, so it starts only on a support it can come down from;
      // so does a lizard or a snake of the paludarium, which goes down to the water: a water dragon started
      // on the boulder at the back paced its top for ten minutes and never came down.
      if((CREVICE_SLEEPERS.has(a.info.id) || wet && a.surfaceSwimmer && !a.hops) && !divingLedge(a,path) && !wayDown(a,path)) return false;
      if(canopy && !perchApproach(a,path)) return false;
      population.near(p.x,p.z,a.radius+largest+.4,a,spawnNeighbors);
      return !spawnNeighbors.some(b=>intersects(a,p.x,p.z,p.y-a.sole,a.heading,b,.16));
    },waterLevel,path=>{
      if(canopy) return perchPreference(a,path);
      if(planet) return planet.preference(a,path);
      if(desert && (a.info.id==='redAgama' && path.piece==='mesa' || a.info.id==='beardedDragon' && path.piece==='sunShelf'
        || a.info.id==='desertIguana' && path.piece==='sandArch' || a.info.id==='spinyAgama' && ['talus','roadstone'].includes(path.piece)))
        return -90-path.center.y*5;
      if(path.only===a.info.id) return -100;
      if(path.accepts?.includes(a.info.id)) return -95;
      if(vivarium && ((a.info.id==='greenPython' || a.info.id==='crestedGecko') && path.piece==='twistRoot' ||
        (a.info.id==='greenPython' || a.info.id==='emeraldSwift') && path.piece==='lianaBridge')) return -85-path.center.y;
      if(vivarium && (a.info.id==='rainbowStag' && path.piece==='mossLog' || a.info.id==='pinkToe' && path.piece==='corkTower'
        || a.info.id==='bumbleMillipede' && path.piece==='twistRoot' || a.info.id==='forestSnail' && path.piece==='limestoneCave')) return -80;
      if(a.info.id==='milkFrog' && (path.piece==='mossLog' || path.piece==='corkTower')) return -80;
      if(a.info.id==='eyelashViper') {
        let distance=Infinity;
        ecology?.plants.nearby(path.center.x,path.center.z,5,(p,d2)=>{
          if(p.species==='heliconia') distance=Math.min(distance,d2);
        });
        if(Number.isFinite(distance)) return distance-70;
      }
      if((a.info.id==='greenIguana' || a.info.id==='treeBoa' || a.info.id==='splendidLeaf') && path.piece==='liana')
        return -80-3*path.center.y;
      return 0;
    });
    if(a.info.id==='eclectus' && fruitPerches.length) {
      const site=fruitPerches.find(p=>!p.taken && p.center.z>backAt(a,p.center.x) && perchApproach(a,p)
        && !actors.some(b=>b.visible && b.support && b.support.center.distanceTo(p.center)<.6*(a.scale+b.scale)));
      if(site) {
        if(a.support) a.support.taken=false;
        a.support=site; site.taken=true;
      }
    }
    a.climber=!a.flies && (!a.hops || a.surfaceSwimmer) && usesSupports(a,habitat);
    a.climbAt=10+a.phase*5;
    const contest=a.info.id==='hercules' ? 'forestLog' : a.info.id==='rainbowStag' ? 'mossLog' : null;
    if(contest) {
      const rival=actors.find(b=>b.info.id===a.info.id && b.onSupport && !b.duel &&
        b.support.piece===contest && b.support.length>1.8*(a.halfX+b.halfX));
      if(rival) {
        if(a.support) a.support.taken=false;
        a.support=rival.support;
        const half=(a.halfX+rival.halfX)*.47/a.support.length;
        rival.duel={side:-1,half,start:clock}; a.duel={side:1,half,start:clock};
        contestStep(rival,0); prev(rival,true);
      }
    }
    const leaf=vivarium?.start(a);
    if(vivarium && a.support && (a.info.id==='carpetChameleon' ||
      (a.info.id==='giantMillipede' || a.info.id==='pantherChameleon') && a.index===0)) {
      a.support.taken=false; a.support=null;
    }
    if(leaf) {
      if(a.support) a.support.taken=false;
      a.support=leaf; leaf.taken=true;
      if(a.flies) { a.plantPerch=true; a.lastPlant=leaf.host; }
    }
    // At first light butterflies can still be resting on the night roost.
    if(forest && !a.support && a.info.form==='butterfly') forest.perch(a,clock,0);
    if(a.support) {
      const {center,points}=a.support;
      a.leaveSupportAt=18+a.phase*6;
      a.supportT=.5; a.supportDirection=1; a.supportWait=1.2+a.phase*.48;
      if(desert && a.info.id==='redAgama' && a.support.piece==='mesa') {
        a.supportWait=5; a.gesturePending={name:'bob',free:true};
      }
      if(a.info.id==='treeBoa') a.supportWait=9;
      if(a.support.only==='geckos') {
        a.supportDirection=a.info.id==='electricGecko' ? 1 : -1;
        a.leaveSupportAt=Infinity;
      }
      if(a.info.id==='greenPython' && ['twistRoot','lianaBridge'].includes(a.support.piece)) {
        a.supportWait=8; a.gesturePending={name:'coil',free:true};
      }
      if(a.info.id==='emeraldSwift' && a.support.piece==='lianaBridge') {
        a.supportWait=8; a.baskUntil=clock+8;
      }
      if(leaf && !a.flies) {
        a.leaveSupportAt=Infinity;
        if(a.info.id==='greenKatydid') a.bridgeAt=clock+4;
        if(a.info.id==='leafInsect' || a.info.id==='orchidMantis') {
          a.supportWait=5; a.gesturePending={name:'sway',free:true};
        }
      }
      if(a.info.id==='eyelashViper') {
        a.supportWait=GESTURE_LENGTHS.coil+2;
        a.gesturePending={name:'coil',free:true};
      }
      if(a.info.id==='twigInsect' && a.support.piece==='epiphyte') {
        a.supportWait=6; a.gesturePending={name:'sway',free:true};
      }
      if(a.support.feeding) settleButterfly(a);
      a.x=center.x; a.z=center.z;
      a.heading=Math.atan2(points[0].z-points[8].z,points[8].x-points[0].x);
      // A canopy bird sits across its branch, as it would have come in on it.
      if(canopy) { a.approach=perchApproach(a,a.support); a.heading=a.approach.yaw; settleBird(a); }
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      a.onSupport=true; a.visible=true; a.fold=a.flies?1:0; population.place(a);
    } else clearSpawn(a);
    if(canopy && !a.support) a.returnIn=3+a.phase*.5;
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor); a.y=a.base+verticalMotion(a);
    if(a.onSupport) a.y=a.base=a.support.center.y-a.sole;
    if(a.support?.ceiling) { a.roll=Math.PI; a.y=a.base=a.support.center.y+a.sole; }
    if(a.support?.only==='geckos') {
      a.heading=-Math.PI/2+a.support.node.rotation.y;
      a.pitch=1.38*a.supportDirection; a.roll=a.supportDirection>0 ? Math.PI : 0;
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading); a.y=a.base=a.support.center.y;
    }
    if(a.support?.only==='milkFrog' && a.support.steep) {
      a.supportT=.14;
      const p=sampleHabitatSupport(a.support,a.supportT,supportPoint);
      const angle=a.support.node.rotation.y;
      a.x=p.x-a.sole*Math.sin(angle); a.z=p.z-a.sole*Math.cos(angle); a.y=a.base=p.y;
      a.heading=Math.PI/2+a.support.node.rotation.y; a.pitch=1.38;
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading); population.place(a);
    }
    if(a.support?.only==='marmoset') {
      a.heading=Math.PI/2+a.support.node.rotation.y; a.pitch=1.5;
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    }
    if(a.duel) contestStep(a,0);
    if(a.info.id==='pinkToe' && a.support?.piece==='corkTower') vivarium?.silk(a);
    if(a.colony) { vivarium.march(a,0); population.place(a); }
    a.checkX=a.x; a.checkZ=a.z; a.checkBase=a.base;
    a.homeX=a.x; a.homeZ=a.z; a.touchX=null; destination(a);
    shelteredStart(a);
    if(a.info.id==='redFoot' && a.visible && !a.onSupport && a.index===1) {
      const bowl=decorations.find(n=>n.name==='springBowl');
      const p=bowl && feedingEdge(a,bowl,Math.atan2(a.z-bowl.position.z,a.x-bowl.position.x));
      if(p) {
        a.x=a.homeX=a.checkX=p.x; a.z=a.homeZ=a.checkZ=p.y;
        a.floor=floorAt(a.x,a.z); a.base=a.y=a.checkBase=baseHeight(a,a.floor);
        a.heading=Math.atan2(a.z-bowl.position.z,bowl.position.x-a.x);
        a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
        a.drinking={yaw:a.heading,started:true}; a.rest=4.2; a.restFor='drink';
        a.gesturePending={name:'drink',free:true}; a.visit=null; a.thinkAt=clock+4;
        population.place(a);
      }
    }
    if(forest && a.visible && a.index===0 && ['greenIguana','lowlandTapir','basilisk','harlequinFrog'].includes(a.info.id))
      startBath(a);
    if(WEB_SPINNERS.has(a.info.id) && habitat==='rainforest') hangWeb(a);
    prev(a,true);
    actors.push(a);
  }
  function startBath(a) {
    for(const node of decorations) {
      if(node.name!=='tapirPool' || actors.some(b=>b.bath?.node===node)) continue;
      const path=wallowRoute(node,a,floorAt,visibleWidth);
      if(!path) continue;
      const {start,end,yaw}=path;
      if(path.mode!=='dive' && !obstacleFree(a,start.x,start.z,path.base,start.x,start.z,path.base,yaw)) continue;
      const exit=baseHeight(a,floorAt(end.x,end.z));
      if(!obstacleFree(a,end.x,end.z,exit,end.x,end.z,exit,yaw)) continue;
      if(path.mode!=='dive') {
        a.x=start.x; a.z=start.z; a.base=a.y=path.base; a.floor=floorAt(a.x,a.z);
        a.heading=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
      }
      a.visit=null; a.intent=path.mode; a.bath=path; a.homeX=a.x; a.homeZ=a.z;
      a.checkX=a.x; a.checkZ=a.z; a.checkBase=a.base;
      population.place(a);
      return;
    }
  }
  // A golden silk spider lives on its web: it hangs head down at the hub, now and then walks out along
  // the threads to a spot and back, and pumps the web at a touch close by.
  let webVersion=0;
  // Tall plants a web can hang from: banana, tree fern, palms.
  function tallPlants() {
    const tall=[];
    ecology?.plants.nearby(0,-2,40,(p)=>{
      const height=p.top-floorAt(p.x,p.z);
      if(height>=1.6 && p.top>waterLevel) tall.push({ x:p.x, z:p.z, height });
    });
    return tall;
  }
  function webSite(a) {
    return findWebSite(decorations,{visibleWidth,floorAt,taken:actors.filter(b=>b!==a && b.web).map(b=>b.web.site),near:a,plants:tallPlants()});
  }
  function hangWeb(a) {
    const site=webSite(a);
    webVersion++;
    if(!site) { a.web=null; return false; }
    if(a.onSupport) { a.support.taken=false; a.support=null; a.onSupport=false; }
    a.web={ site, stage:'hub', wait:4+a.phase*2, out:null, shakeUntil:0, shake:0 };
    a.x=site.x; a.z=site.z+a.sole; a.base=a.y=site.y;
    a.heading=-Math.PI/2; a.pitch=Math.PI/2; a.roll=-Math.PI; a.cos=0; a.sin=-1; a.velocity=0;
    population.place(a);
    return true;
  }
  function webStep(a,dt) {
    const startRoll=a.roll, w=a.web, s=w.site, pace=a.gait[0]*a.pace*.5;
    let speed=a.velocity;
    if(w.stage==='hub' || w.stage==='wrap') {
      // At the hub it turns head down again; out on the web it busies itself a moment.
      speed=approach(speed,0,dt*1.5);
      if(w.stage==='hub') a.roll+=clamp(wrap(-Math.PI-a.roll),-dt*1.2,dt*1.2);
      w.wait-=dt; a.rest=Math.max(.4,w.wait);
      if(w.wait<=0 && w.stage==='hub') {
        const angle=spokeAngle(Math.floor((clock*.08+a.phase)*WEB_RADIALS)%WEB_RADIALS);
        const r=s.radius*(.45+.35*((clock*.13+a.phase)%1));
        w.out={ x:s.x+Math.cos(angle)*r, y:s.y+Math.sin(angle)*r*1.08 }; w.stage='out'; a.rest=0;
      } else if(w.wait<=0) { w.stage='back'; a.rest=0; }
    } else {
      // Along the threads to its spot, or back to the hub, turning first where it must.
      const target=w.stage==='out' ? w.out : s, dx=target.x-a.x, dy=target.y-a.base, d=Math.hypot(dx,dy);
      const turn=wrap(Math.atan2(dy,dx)-Math.PI/2-a.roll);
      a.roll+=clamp(turn,-dt*1.6,dt*1.6);
      // Turn over the same thread, then brake over the remaining distance with the
      // same acceleration (1 unit/s²) used by approach. Exponential easing
      // left the animal crawling the final few millimetres for half a second.
      speed=approach(speed,Math.abs(turn)<.14 ? Math.min(pace,Math.sqrt(2*d)) : 0,dt);
      const step=Math.min(d,speed*dt)/Math.max(d,1e-6);
      a.x+=dx*step; a.base+=dy*step;
      if(Math.abs(turn)>=.14) a.rest=.2;
      if(step>=1 || d<.002) {
        if(w.stage==='out') { w.stage='wrap'; w.wait=2+a.phase*.4; }
        else { w.stage='hub'; w.wait=14+a.phase*4; }
      }
    }
    w.shake=clamp((w.shakeUntil-clock)/1.4,0,1);
    a.z=s.z+a.sole;
    // Pivoting about the silk takes steps as well, even with no forward travel.
    const strideSpeed=speed+Math.abs(a.roll-startRoll)*a.halfZ/dt;
    a.beat+=TAU*(strideSpeed-speed)*dt/(a.stride*a.scale);
    a.velocity=speed; a.amplitude=lerp(a.amplitude,Math.min(1,strideSpeed/Math.max(.01,pace)),.18);
    a.beat+=TAU*speed*dt/(a.stride*a.scale);
    a.y=a.base+w.shake*.02*Math.sin(clock*23+a.phase);
    population.place(a);
  }

  function supportRoom(a,x,z,base) {
    return supportRoomAt(a,x,z,base,a.support?.node);
  }
  function supportRoomAt(a,x,z,base,piece) {
    // The branch under the feet is a support and furniture still occupies space. Other residents
    // on the same branch never hold an animal up: they brush past each other.
    // A heron or an egret steps over what lies below its knees (a log across its stone): only the rest of
    // it must find room.
    const low=a.knee ?? a.minY, mid=(a.maxY+low)*.5, half=(a.maxY-low)*.5;
    from.set(a.x,a.base+mid,a.z); to.set(x,base+mid,z);
    // On a branch of the furniture, the piece it belongs to is what the animal holds on to, not
    // something in its way: a monkey on the liana arch or a tree boa on the buttress walks along them.

    return piece ? scenery.furnitureClearBut(piece,from,to,a.halfZ,half,a.halfZ)
      : scenery.furnitureClear(from,to,a.halfZ,half,a.halfZ);
  }
  // Where the habitat's climbing rule lets the head reach past the ends of a branch (CLIMBING), how far the
  // way on past each end is free a little above the wood, against the piece or the scenery the branch belongs
  // to: a root that runs into its stump has the bark right past its end, and a gecko put its head through it.
  // Measured once per branch.
  const endRay=new THREE.Raycaster(), endHits=[], endOrigin=new THREE.Vector3(), endDirection=new THREE.Vector3();
  function endRoom(route) {
    if(route.endRoom) return route.endRoom;
    const meshes=[];
    if(route.node) route.node.traverse(part=>{ if(part.isMesh) meshes.push(part); });
    else for(const mesh of staticObstacles ?? []) meshes.push(mesh);
    endRay.far=3;
    route.endRoom=[0,8].map(i=>{
      const end=route.points[i], inner=route.points[i ? 7 : 1];
      const dx=end.x-inner.x, dz=end.z-inner.z, length=Math.hypot(dx,dz) || 1;
      endRay.set(endOrigin.set(end.x,end.y+.15,end.z),endDirection.set(dx/length,0,dz/length));
      endHits.length=0;
      endRay.intersectObjects(meshes,true,endHits);
      return endHits.length ? endHits[0].distance : Infinity;
    });
    return route.endRoom;
  }
  // How far past each end of a root the wood closes the way, along the root (negative where it closes it
  // before the end): the kapok's buttress roots run on into its trunk, and their ends lie inside it, so the
  // ray goes from just above the middle of the root towards each end, as the climber's head would.
  function wallRoom(route) {
    if(route.wallRoom) return route.wallRoom;
    const meshes=[];
    route.node?.traverse(part=>{ if(part.isMesh) meshes.push(part); });
    const middle=route.points[4];
    route.wallRoom=[0,8].map(i=>{
      const end=route.points[i];
      endDirection.set(end.x-middle.x,end.y-middle.y,end.z-middle.z);
      const span=endDirection.length() || 1;
      endRay.far=span+3;
      endRay.set(endOrigin.set(middle.x,middle.y+.15,middle.z),endDirection.multiplyScalar(1/span));
      endHits.length=0;
      endRay.intersectObjects(meshes,true,endHits);
      return endHits.length ? endHits[0].distance-span : Infinity;
    });
    return route.wallRoom;
  }
  // From its rock a frog now and then leaps into the water in front of it, with a splash.
  // A ribbon snake follows the shallows rather than diving after a fish.
  // A leopard frog aims only at a dragonfly that has actually landed.
  function bankHunt(a) {
    const frog=a.info.id==='leopardFrog';
    if(a.huntTarget) {
      const b=a.huntTarget;
      if(!b.visible || clock>a.huntUntil || (frog && (!b.onSupport || b.departing))) {
        a.huntTarget=null; a.thinkAt=clock; a.intent='explore';
        return;
      }
    } else {
      if(clock<(a.huntAt ?? 2+a.phase) || a.rest || a.visit || a.maneuver) return;
      a.huntAt=clock+1.1;
      population.near(a.x,a.z,7,a,sensed);
      let nearest=7;
      for(const b of sensed) {
        if(!b.visible) continue;
        if(frog ? b.info.form!=='dragonfly' || !b.onSupport || b.departing
          : !(b.info.form==='frog' || b.info.group==='fish') || b.y<waterLevel-.9 || b.y>waterLevel+1.4) continue;
        const d=Math.hypot(a.x-b.x,a.z-b.z);
        if(d>nearest || d<.65) continue;
        nearest=d; a.huntTarget=b;
      }
      if(!a.huntTarget) return;
      a.huntUntil=clock+5; a.huntAt=clock+10+a.phase;
    }
    const b=a.huntTarget;
    const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
    const stop=a.front+.28*b.halfX;
    if(d<stop+.45) {
      a.huntTarget=null; a.rest=.55; a.thinkAt=clock+.55; a.intent='explore';
      if(frog) b.departing=true;
      else if(!b.stemClimb && !b.onSupport && !b.leapArc) {
        const p=inBounds(b,b.x+dx*2,b.z+dz*2);
        b.goalX=p.x; b.goalZ=p.y; b.intent='escape'; b.thinkAt=clock+1.6; b.rest=0; b.planIn=0;
      }
      return;
    }
    const p=inBounds(a,b.x-dx*stop/d,b.z-dz*stop/d);
    a.goalX=p.x; a.goalZ=p.y; a.intent='chase'; a.thinkAt=a.huntUntil;
  }
  // From solid ground into open water, test the arc against the scenery
  // before the frog commits. The same ballistic step handles a rock dive.
  function bankLeap(a,dt) {
    if(!a.hops || a.jumpPhase!==1 || a.leapArc || a.climbTarget || a.climbOffset>.02 || a.maneuver) return false;
    if(!a.bankAim) {
      if(a.rest || a.huntTarget || clock<(a.bankAt ?? 3+a.phase) || a.floor<waterLevel-.05) return false;
      a.bankAt=clock+1;
      const span=a.info.id==='leopardFrog'?3.45:2.55;
      const yaw=-Math.PI*.5+.32*Math.sin(a.phase+clock);
      const x=a.x+span*Math.cos(yaw), z=a.z-span*Math.sin(yaw);
      if(floorAt(x,z)>waterLevel-.35 || !allowedPlace(a,x,z) || Math.abs(lane(a,x,z)-z)>.01) return false;
      const y=baseHeight(a,floorAt(x,z));
      if(!obstacleFree(a,x,z,y,x,z,y,yaw)) return false;
      const high=Math.max(a.base,y)+.65;
      const mid=aim.set((a.x+x)*.5,high,(a.z+z)*.5);
      if(!scenery.clear(from.set(a.x,a.base+.22,a.z),mid,.13,.13,.13)
        || !scenery.clear(mid,to.set(x,y+.22,z),.13,.13,.13)) return false;
      a.bankAim={x,z,yaw};
    }
    const {x,z,yaw}=a.bankAim, turn=wrap(yaw-a.heading);
    a.heading+=clamp(turn,-dt*3.2,dt*3.2); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    if(Math.abs(turn)>.11) { a.rest=.16; a.velocity=0; return true; }
    a.bankAim=null; a.bankAt=clock+14+a.phase;
    a.ghostUntil=clock+leapDown(a,a.base,x,z,yaw)+.2; a.ghostReason='dive';
    a.goalX=x; a.goalZ=z; a.rest=0; a.planIn=0; a.intent='explore'; a.thinkAt=clock+3;
    a.leapArc.bank=true;
    return false;
  }
  function diveIn(a) {
    if(!a.surfaceSwimmer) { a.diveAt=clock+22+a.phase*5; return false; }
    if(!a.diveSpot) {
      const towards=Math.atan2(-(channelZ(a.x)+1.2-a.z),0)+(a.phase-Math.PI)*.15, side=a.hops && a.phase<Math.PI ? -1 : 1;
      for(const [reach,aside] of a.hops ? LEAP_DIVE_SPOTS : DIVE_SPOTS) {
        const turn=aside*side, x=a.x+Math.cos(towards+turn)*reach, z=lane(a,x,a.z-Math.sin(towards+turn)*reach);
        if(floorAt(x,z)>=waterLevel-.2) continue;
        const base=baseHeight(a,floorAt(x,z));
        // A long body only needs room for its head and fore part where it enters the water: the rest
        // follows it in.
        if(a.elongated) {
          from.set(x,base+(a.maxY+a.minY)*.5,z);
          if(!scenery.clear(from,from,a.halfZ*1.2,(a.maxY-a.minY)*.5,a.halfZ*1.2)) continue;
        } else if(!obstacleFree(a,x,z,base,x,z,base,towards+turn)) continue;
        a.diveSpot={x,z}; break;
      }
      if(!a.diveSpot) { a.diveAt=clock+22+a.phase*5; return false; }
    }
    const {x,z}=a.diveSpot, yaw=Math.atan2(a.z-z,x-a.x), turn=wrap(yaw-a.heading);
    // A frog first turns to face the water, then leaps.
    const ledge=divingLedge(a,a.support);
    if((a.hops || ledge) && Math.abs(turn)>.2) {
      a.heading+=clamp(turn,-rockTurnLeft(a),rockTurnLeft(a)); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      if(ledge) a.rest=.18;
      return true;
    }
    a.diveSpot=null; a.diveAt=clock+22+a.phase*5;
    const rock=a.base;
    a.support.taken=false; a.support=null; a.onSupport=false; a.rockHop=a.rockAim=null;
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
    a.climbOffset=(a.climbOffset ?? 0)+rock-a.base; a.climbHold=0;
    if(ledge) {
      const end=baseHeight(a,floorAt(x,z));
      a.drop={x0:a.x,y0:a.y,z0:a.z,x,y:end,z,yaw,u:0,pitch:a.pitch,
        span:Math.max(.7,Math.hypot(x-a.x,end-a.y,z-a.z)/2.4)};
      a.base=a.y; a.climbOffset=0; a.restFor=null;
    } else if(a.hops) {
      // A frog leaps off in one arc that comes down where the water is.
      a.ghostUntil=clock+leapDown(a,a.base+a.climbOffset,x,z,yaw)+.2;
    } else {
      // A snake or a lizard slides down off the stone into the water and swims away.
      a.course=yaw; a.hasCourse=true;
      a.ghostUntil=clock+.6+Math.hypot(x-a.x,z-a.z)/Math.max(.12,a.gait[0]*a.pace*.6);
    }
    a.goalX=x; a.goalZ=z; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+4;
    a.ghostReason='dive';
    a.climbAt=clock+14+a.phase*3;
    return true;
  }
  // A hopping bird of the paludarium's bank (the wagtail), its time on a stone up, comes down off the end it
  // has hopped to, onto the bank beyond it where a walker there would step down: it turns to face that
  // way, then flutters down in one arc, as a frog leaps off a stem (a long one opens its wings for it).
  function hopDown(a) {
    const route=a.support, atFirst=a.supportDirection<0;
    if(!a.hopDownSpot) {
      const {end,dx,dz,edge}=supportEnd(a,route,atFirst);
      // No way down at this end: it tries the other end when it gets there. Held off for a while, it hopped
      // to the other end and back within the wait and only ever tried the end it could not leave by.
      if(edge===null) return false;
      const exit=inBounds(a,end.x+dx*(edge+.15),end.z+dz*(edge+.15));
      a.hopDownSpot={ x:exit.x, z:exit.y };
    }
    const {x,z}=a.hopDownSpot, yaw=Math.atan2(a.z-z,x-a.x), turn=wrap(yaw-a.heading);
    if(Math.abs(turn)>.2) {
      a.heading+=clamp(turn,-rockTurnLeft(a),rockTurnLeft(a)); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      return true;
    }
    a.hopDownSpot=null;
    const high=a.base;
    route.taken=false; a.support=null; a.onSupport=false; a.rockHop=a.rockAim=null; a.flipPending=false; a.supportWait=0;
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
    const time=leapDown(a,high+(a.climbOffset ?? 0),x,z,yaw);
    a.goalX=x; a.goalZ=z; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+4; a.course=yaw; a.hasCourse=true;
    a.ghostUntil=clock+time+.3; a.ghostReason='descend';
    population.place(a);
    return true;
  }
  // How much further a hopper on a rock may still turn this tick at its 4.8 rad/s. Its eyes may already have
  // turned it towards a prey this tick, before someone bigger hurried it on; the two turns used to add up
  // to a jerk.
  const rockTurnLeft=(a)=>Math.max(0,TICK*4.8-Math.abs(wrap(a.heading-a.oldYaw)));
  // Where a bird flying up onto a stone (a ROOT_HOPPERS flier) is a share u of the way through its flight: it
  // rises first and crosses later (the horizontal share eases in, the more the larger `ease`, and out again as
  // it brakes), over an arc `lift` above the climb, and drops onto the stone at the end.
  function flightPoint(f,u,ease,lift,out) {
    const w=u**ease, s=w*w*(3-2*w);
    out.x=lerp(f.fromX,f.x,s); out.z=lerp(f.fromZ,f.z,s);
    out.base=f.fromY+(f.y-f.fromY)*u*(2-u); out.y=out.base+4*lift*u*(1-u);
    return out;
  }
  const flightSpot={x:0,z:0,base:0,y:0};
  // The first flight shape that keeps the bird's body clear above the scenery from where it stands until it
  // is about to land, read from the stones themselves: the straight arc ran its body into the near side of
  // the stone, and a bird standing against the stone had its head in it. None, and it does not take off.
  // A point of the body is in the scenery where it lies in the boxes that stand for it and below its top
  // there: under an arch or a branch it is not.
  function flightPlan(a,f) {
    const dx=f.x-f.fromX, dz=f.z-f.fromZ, run=Math.max(.01,Math.hypot(dx,dz)), low=a.minY+.35*(a.maxY-a.minY)-.03*a.scale;
    shapes: for(const [ease,more] of FLIGHT_SHAPES) {
      const lift=.1+.3*(f.y-f.fromY)+more;
      for(let k=0;k<18;k++) {
        const p=flightPoint(f,k/20,ease,lift,flightSpot);
        for(const along of [-.8,-.4,0,.4,.8]) {
          from.set(p.x+dx/run*along*a.halfX,p.y+low,p.z+dz/run*along*a.halfX);
          if(!scenery.clear(from,from,.01,.01,.01) && scenery.surface(from.x,from.z,-Infinity)>from.y) continue shapes;
        }
      }
      return {ease,lift};
    }
    return null;
  }
  // A root hopper (ROOT_HOPPERS) picks the low end of a free root or branch of the scenery a few metres away
  // that lies within a leap of the floor, gently enough sloped to hop along, with room to land and nothing in
  // the way, and hops to the floor in front of it.
  function rootLeap(a) {
    const habit=ROOT_HOPPERS[a.info.id];
    // The next try, derived from the clock and the phase, so the habitat's dice are left as they were.
    a.rootAt=clock+habit.every*(.7+.6*((clock*.13+a.phase*.37)%1));
    let best=null, nearest=6;
    for(const route of supports) {
      if(route.kind!==(habit.kind ?? 'wood') || route.taken || route.furniture) continue;
      const first=route.points[0], last=route.points[8];
      if(Math.abs(last.y-first.y)>.6*route.length) continue;
      const t=first.y<=last.y ? .1 : .9, p=sampleHabitatSupport(route,t,supportPoint);
      const distance=Math.hypot(p.x-a.x,p.z-a.z), y=p.y-a.sole, rise=y-baseHeight(a,floorAt(p.x,p.z));
      if(distance>nearest || rise<.05 || rise>habit.rise) continue;
      // The spot on the floor it leaps from: in front of the end, on its own side.
      const d=Math.max(.01,distance);
      let spot=inBounds(a,p.x+(a.x-p.x)/d*.75,p.z+(a.z-p.z)/d*.75);
      // Room to land on the wood. The tree the wood grows from fills the scenery's obstacles round it, so the
      // leap passes through them as a climber steps up onto a root (climbTarget).
      if(Math.hypot(spot.x-p.x,spot.y-p.z)>1.3 || !supportRoom(a,p.x,p.z,y)) continue;
      // A bird takes off from the first spot further out on its side from which it can fly up onto the
      // stone without running into it (flightPlan): a broad stone covers the nearer ones.
      if(habit.flies) {
        let found=false;
        for(let out=.75;out<FLIGHT_REACH;out+=.2) {
          spot=inBounds(a,p.x+(a.x-p.x)/d*out,p.z+(a.z-p.z)/d*out);
          if(Math.hypot(spot.x-p.x,spot.y-p.z)<out-.05) break;
          if(flightPlan(a,{fromX:spot.x,fromZ:spot.y,fromY:baseHeight(a,floorAt(spot.x,spot.y)),x:p.x,y,z:p.z})) { found=true; break; }
        }
        if(!found) continue;
      }
      best={target:route,t,x:p.x,y,z:p.z,rise,spotX:spot.x,spotZ:spot.y}; nearest=distance;
    }
    if(!best) return false;
    best.target.taken=true;
    a.rootLeap={...best,stage:'go',until:clock+25};
    a.goalX=best.spotX; a.goalZ=best.spotZ; a.intent='climb'; a.thinkAt=clock+25; a.rest=0; a.planIn=0;
    return true;
  }
  // It hops over to the end of the wood, turns to face it, then leaps up onto it in one arc that comes down
  // onto the wood, nose up as it rises. Called away or held up before it leaps, it gives the root up.
  function rootStep(a,summoned) {
    const leap=a.rootLeap, dt=TICK;
    if(leap.stage==='down') return flyDown(a);
    // A bird on its way to its spot keeps to it while it steps out of another's way, as it hops on meanwhile;
    // only turning to take off it gives way.
    const yielding=a.maneuver!==0 && !(ROOT_HOPPERS[a.info.id].flies && leap.stage==='go');
    if(leap.stage!=='air' && (summoned || yielding || clock>leap.until)) {
      leap.target.taken=false; a.rootLeap=null; return false;
    }
    if(leap.stage==='go') {
      // On its way it hops on the floor as ever, until it lands within a leap of the end.
      const reach=ROOT_HOPPERS[a.info.id].flies ? Math.hypot(leap.spotX-leap.x,leap.spotZ-leap.z)+.3 : 1.6;
      if(Math.hypot(leap.x-a.x,leap.z-a.z)>reach || a.jumpPhase<1 || a.leapArc) return false;
      // A bird takes off only from where it can fly up clear of the stone (flightPlan), looked at again
      // each time it has moved; with none even at its spot it gives the stone up.
      if(ROOT_HOPPERS[a.info.id].flies) {
        if(Math.hypot(a.x-(leap.triedX ?? Infinity),a.z-(leap.triedZ ?? Infinity))>.03) {
          leap.triedX=a.x; leap.triedZ=a.z;
          leap.plan=flightPlan(a,{fromX:a.x,fromZ:a.z,fromY:a.base,x:leap.x,y:leap.y,z:leap.z});
        }
        if(!leap.plan) {
          if(Math.hypot(a.x-leap.spotX,a.z-leap.spotZ)<.35) { leap.target.taken=false; a.rootLeap=null; }
          return false;
        }
      }
      leap.stage='aim';
    }
    if(leap.stage==='aim') {
      a.velocity=0;
      const turn=wrap(Math.atan2(a.z-leap.z,leap.x-a.x)-a.heading);
      a.heading+=clamp(turn,-rockTurnLeft(a),rockTurnLeft(a)); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      // Facing the wood before it pushes off, so the turn and the push never come in one frame.
      if(Math.abs(turn)>.02) return true;
      Object.assign(leap,{stage:'air',u:0,fromX:a.x,fromZ:a.z,fromY:a.base,time:.5+.3*leap.rise});
      a.ghostUntil=Math.max(a.ghostUntil,clock+leap.time+.2); a.ghostReason='leap';
      // A landing cut short by the leap is finished at once, so the leap starts its cycle afresh.
      if(a.style===LANDER) a.beat=Math.ceil(a.beat/TAU-1e-6)*TAU;
      a.landing=0;
    }
    const old=leap.u, flier=ROOT_HOPPERS[a.info.id].flies;
    leap.u=Math.min(1,old+dt/leap.time);
    const u=leap.u, lift=flier ? leap.plan.lift : .1+.3*leap.rise;
    let x=lerp(leap.fromX,leap.x,u), z=lerp(leap.fromZ,leap.z,u), base=lerp(leap.fromY,leap.y,u);
    let run=Math.max(.05,Math.hypot(leap.x-leap.fromX,leap.z-leap.fromZ)), climb=leap.y-leap.fromY+4*lift*(1-2*u);
    if(flier) {
      // A bird flies up first and crosses to the stone after (flightPlan); its pitch follows that line.
      ({x,z,base}=flightPoint(leap,u,leap.plan.ease,lift,flightSpot));
      const w=u**leap.plan.ease;
      run=Math.max(.05,run*6*w*(1-w)*leap.plan.ease*u**(leap.plan.ease-1)); climb=(leap.y-leap.fromY)*(2-2*u)+4*lift*(1-2*u);
    }
    a.velocity=Math.hypot(x-a.x,z-a.z)/dt;
    a.x=x; a.z=z; a.base=base; a.y=a.base+4*lift*u*(1-u);
    // A bird's wings beat seven times over a flight, as on its short flights about the ground.
    a.jumpPhase=u; a.beat+=TAU*(u-old)*(flier ? 7 : 1); a.amplitude=Math.sin(Math.PI*u);
    // A bird flies it with its wings open, closing them as it comes down onto the stone, and over the last
    // of the way brakes with its feet swung forward to grasp it (the flare the pose reads), its body raised
    // against the air instead of pitching down the drop.
    const flare=flier ? THREE.MathUtils.smoothstep(u,.5,.85) : 0;
    a.pitch=lerp(a.pitch,lerp(clamp(.5*Math.atan2(climb,run),-.4,.5),.3,flare),1-Math.exp(-dt*6));
    if(flier) { a.fold=approach(a.fold ?? 1,u<.82 ? 0 : 1,dt*8); a.flare=flare; }
    population.place(a);
    if(u===1) {
      const habit=ROOT_HOPPERS[a.info.id];
      if(flier) { a.flare=0; a.fold=1; a.cameFrom={x:leap.fromX,z:leap.fromZ}; }
      a.rootLeap=null; a.support=leap.target; a.supportT=leap.t; a.onSupport=true; a.supportDirection=leap.t<.5 ? 1 : -1;
      a.supportWait=.5+.6*((clock*.61+a.phase*.29)%1);
      a.leaveSupportAt=clock+habit.stay*(.8+.4*((clock*.31+a.phase*.53)%1));
      a.climbOffset=0; a.climbHold=0; a.jumpPhase=1; a.velocity=0; a.rockHop=a.rockAim=null;
      onContact?.(a.x,a.base,a.z,a.scale);
    }
    return true;
  }
  // Its stay on the wood over, a root hopper turns to a free spot on the floor beside it and leaps down to it
  // in one arc, as a frog leaps off a stone into the water (diveIn).
  function leapOff(a) {
    if(ROOT_HOPPERS[a.info.id].flies) return flyOff(a);
    if(!a.offSpot) {
      for(const [reach,aside] of LEAP_OFF_SPOTS) {
        for(const side of [1,-1]) {
          const yaw=a.heading+aside*side, x=a.x+Math.cos(yaw)*reach, z=a.z-Math.sin(yaw)*reach;
          const base=baseHeight(a,floorAt(x,z));
          if(a.base-base<.05 || !allowedPlace(a,x,z) || !obstacleFree(a,x,z,base,x,z,base,yaw)) continue;
          a.offSpot={x,z}; break;
        }
        if(a.offSpot) break;
      }
      if(!a.offSpot) { a.leaveSupportAt=clock+2+a.phase*.3; return false; }
    }
    const {x,z}=a.offSpot, yaw=Math.atan2(a.z-z,x-a.x), turn=wrap(yaw-a.heading);
    if(Math.abs(turn)>.02) {
      a.heading+=clamp(turn,-rockTurnLeft(a),rockTurnLeft(a)); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      return true;
    }
    a.offSpot=null; a.leaveSupportAt=Infinity;
    const high=a.base;
    a.support.taken=false; a.support=null; a.onSupport=false; a.rockHop=a.rockAim=null;
    a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
    a.climbOffset=(a.climbOffset ?? 0)+high-a.base; a.climbHold=0;
    a.ghostUntil=clock+leapDown(a,a.base+a.climbOffset,x,z,yaw)+.2; a.ghostReason='leap';
    a.goalX=x; a.goalZ=z; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+4;
    a.rootAt=clock+ROOT_HOPPERS[a.info.id].every;
    return true;
  }
  // A bird flies down off its stone instead (ROOT_HOPPERS fliers): to the first spot on the floor around it,
  // or else back to where it took off, that it can reach along a flight up played backwards (flightPlan),
  // clear of the stone: up off it, out over its side and down. A frog's leap down was too strict a test for
  // the crowded terrarium, where it found no spot at all and the bird stayed on its stone for good.
  function flyOff(a) {
    if(!a.offSpot) {
      const spots=FLIER_OFF_SPOTS.flatMap(([reach,aside])=>[1,-1].map(side=>{
        const yaw=a.heading+aside*side;
        return [a.x+Math.cos(yaw)*reach,a.z-Math.sin(yaw)*reach];
      }));
      if(a.cameFrom) spots.push([a.cameFrom.x,a.cameFrom.z]);
      for(const [x,z] of spots) {
        const base=baseHeight(a,floorAt(x,z));
        if(a.base-base<.05 || !allowedPlace(a,x,z)) continue;
        const plan=flightPlan(a,{fromX:x,fromZ:z,fromY:base,x:a.x,y:a.base,z:a.z});
        if(plan) { a.offSpot={x,z,base,plan}; break; }
      }
      if(!a.offSpot) { a.leaveSupportAt=clock+2+a.phase*.3; return false; }
    }
    const {x,z,base,plan}=a.offSpot, yaw=Math.atan2(a.z-z,x-a.x), turn=wrap(yaw-a.heading);
    if(Math.abs(turn)>.02) {
      a.heading+=clamp(turn,-rockTurnLeft(a),rockTurnLeft(a)); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      return true;
    }
    a.offSpot=null; a.leaveSupportAt=Infinity; a.cameFrom=null;
    a.support.taken=false; a.support=null; a.onSupport=false; a.rockHop=a.rockAim=null; a.supportWait=0;
    a.rootLeap={stage:'down',u:0,fromX:x,fromZ:z,fromY:base,x:a.x,y:a.base,z:a.z,plan,time:.5+.3*(a.base-base)};
    a.ghostUntil=Math.max(a.ghostUntil,clock+a.rootLeap.time+.2); a.ghostReason='leap'; a.landing=0;
    return flyDown(a);
  }
  // The flight down: the flight up played backwards, its wings open; over the last of the way it brakes
  // with its feet swung forward and lands on the floor folding them.
  function flyDown(a) {
    const leap=a.rootLeap, dt=TICK, old=leap.u, {ease,lift}=leap.plan;
    leap.u=Math.min(1,old+dt/leap.time);
    const u=leap.u, v=1-u, {x,z,base,y}=flightPoint(leap,v,ease,lift,flightSpot), w=v**ease;
    const run=Math.max(.05,Math.hypot(leap.x-leap.fromX,leap.z-leap.fromZ)*6*w*(1-w)*ease*v**(ease-1));
    const fall=(leap.y-leap.fromY)*(2-2*v)+4*lift*(1-2*v), flare=THREE.MathUtils.smoothstep(u,.55,.9);
    a.velocity=Math.hypot(x-a.x,z-a.z)/dt;
    a.x=x; a.z=z; a.base=base; a.y=y;
    a.jumpPhase=u; a.beat+=TAU*(u-old)*7; a.amplitude=Math.sin(Math.PI*u);
    a.pitch=lerp(a.pitch,lerp(clamp(-.5*Math.atan2(fall,run),-.4,.5),.3,flare),1-Math.exp(-dt*6));
    a.fold=approach(a.fold ?? 1,u<.85 ? 0 : 1,dt*8); a.flare=flare;
    population.place(a);
    if(u===1) {
      a.flare=0; a.fold=1; a.rootLeap=null;
      a.floor=floorAt(a.x,a.z); a.base=a.y=baseHeight(a,a.floor);
      a.climbOffset=0; a.climbHold=0; a.jumpPhase=1; a.velocity=0;
      a.goalX=a.x; a.goalZ=a.z; a.intent='explore'; a.rest=0; a.planIn=0; a.thinkAt=clock+4;
      a.rootAt=clock+ROOT_HOPPERS[a.info.id].every;
      onContact?.(a.x,a.base,a.z,a.scale);
    }
    return true;
  }
  function rockHop(a) {
    const route=a.support, dt=TICK;
    if(!a.rockHop) {
      a.velocity=0; a.amplitude=approach(a.amplitude,0,dt*4);
      if(a.supportWait>0) return;
      if(ROOT_HOPPERS[a.info.id] && clock>=(a.leaveSupportAt ?? Infinity) && leapOff(a)) return;
      if(clock>=(a.diveAt ?? 20+a.phase*4) && diveIn(a)) return;
      // A wagtail walks along its stone in steps, each as much shorter than a hop as it is quicker.
      const reach=.74*a.scale*(STEPPERS[a.info.id] ? a.flightTime/a.hopTime : 1);
      let target=route, t=clamp(a.supportT+a.supportDirection*reach/route.length,.12,.88);
      // Turning to come down off a stone, it carries on until it has.
      if(a.hopDownSpot) return void hopDown(a);
      if(a.rockAim && !a.rockAim.target.taken) {
        ({target,t}=a.rockAim);
      } else if(Math.abs(t-a.supportT)*route.length<Math.min(.23,reach*.5)) {
        // A hopping bird of the bank (the wagtail), at an end once its time there is up, comes down off it.
        // It is no climber, and one that started on a stone hopped to and fro on it for good.
        if(bankWalker(a) && clock>=(a.leaveSupportAt ?? Infinity) && hopDown(a)) return;
        a.supportDirection*=-1;
        t=clamp(a.supportT+a.supportDirection*reach/route.length,.12,.88);
        // From the edge, try a short leap to another free, emergent ledge.
        let nearest=1.65*a.scale;
        for(const candidate of supports) {
          if(candidate===route || candidate.kind!=='rock' || candidate.taken ||
            (habitat==='alien' && !holdsAnimal(a,candidate,false,habitat)) ||
            (wet && candidate.points.some(p=>p.y<waterLevel+.06))) continue;
          const p=candidate.center, distance=Math.hypot(p.x-a.x,p.z-a.z), rise=p.y-a.base-a.sole;
          if(distance<.35 || distance>nearest || rise>.45*a.scale || rise<-.68*a.scale) continue;
          const peak=Math.max(a.base,p.y-a.sole)+a.jumpHeight*1.6;
          from.set(a.x,peak+a.maxY*.5,a.z); to.set(p.x,peak+a.maxY*.5,p.z);
          const terrace=route.piece==='lichenShelf' && candidate.node===route.node;
          if(!terrace && !scenery.clear(from,to,a.halfZ*.75,a.maxY*.42,a.halfZ*.75) ||
            !supportRoom(a,p.x,p.z,p.y-a.sole,a.heading)) continue;
          target=candidate; nearest=distance; t=.5;
        }
      }
      const p=sampleHabitatSupport(target,t,supportPoint);
      const turn=wrap(Math.atan2(a.z-p.z,p.x-a.x)-a.heading);
      a.heading+=clamp(turn,-rockTurnLeft(a),rockTurnLeft(a)); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
      a.rockAim=target!==route ? {target,t} : null;
      if(Math.abs(turn)>.24) return;
      a.rockAim=null;
      // Blocked both ways by someone on the rock, the hopper jumps on anyway after a couple of tries
      // and passes over them, rather than turning back and forth for ever.
      if(!supportRoom(a,p.x,p.z,p.y-a.sole,a.heading) && (a.hopBlocked=(a.hopBlocked ?? 0)+1)<3) {
        a.supportDirection*=-1; a.supportWait=.38; return;
      }
      a.hopBlocked=0;
      target.taken=true;
      a.rockHop={target,t,fromT:a.supportT,x:a.x,y:a.base,z:a.z};
      a.jumpPhase=0;
    }
    const hop=a.rockHop, old=a.jumpPhase, same=hop.target===route;
    // A wagtail leaps to another stone as long and as high as an ordinary hop, with its feet tucked.
    const stepper=STEPPERS[a.info.id], leaps=stepper && !same;
    a.jumpPhase=Math.min(1,old+dt/(leaps ? a.hopTime : a.flightTime));
    const u=a.jumpPhase;
    if(stepper && old===0) a.stepLength=same ? Math.abs(hop.t-hop.fromT)*route.length/a.scale : 0;
    const p=sampleHabitatSupport(hop.target,same?lerp(hop.fromT,hop.t,u):hop.t,supportPoint);
    const x=same?p.x:lerp(hop.x,p.x,u), z=same?p.z:lerp(hop.z,p.z,u);
    a.velocity=Math.hypot(x-a.x,z-a.z)/dt;
    a.x=x; a.z=z; a.base=same?p.y-a.sole:lerp(hop.y,p.y-a.sole,u);
    a.y=a.base+(leaps ? 4*a.jumpHeight*u*(1-u) : verticalMotion(a))*(same?1:1.6);
    a.beat+=TAU*(u-old); a.amplitude=Math.sin(Math.PI*u);
    // From whatever slope it stood on, the body eases into the attitude of the leap.
    a.pitch=lerp(a.pitch,.19*Math.sin(TAU*u),1-Math.exp(-TICK*9)); population.place(a);
    if(u===1) {
      if(!same) route.taken=false;
      a.support=hop.target; a.supportT=hop.t; a.rockHop=null;
      // A root hopper's waits come from the clock and its phase, so the habitat's dice are left as they were.
      // A wagtail walks on without a wait until its run is over (runStop).
      a.supportWait=stepper ? runStop(a) : .36+.74*(ROOT_HOPPERS[a.info.id] ? (clock*.61+a.phase*.29)%1 : random()); onContact?.(a.x,a.base,a.z,a.scale);
    }
  }
  function watchPrey(a,route,dt) {
    if(clock>=a.senseAt) {
      a.senseAt=clock+.64+.25*a.depth;
      const prey=a.hops?'insects':'fish';
      const radius=a.hops ? 4.2 : 7;
      population.near(a.x,a.z,radius,a,sensed);
      let nearest=radius**2;
      a.watching=null;
      for(const other of sensed) {
        if(!other.visible || other.info.group!==prey) continue;
        const d2=(other.x-a.x)**2+(other.z-a.z)**2+(other.y-a.y)**2*.56;
        if(d2>=nearest) continue;
        from.set(a.x,a.base+a.maxY*.76,a.z);
        to.set(other.x,other.base+other.maxY*.53,other.z);
        if(!scenery.clear(from,to,.025,.025,.025)) continue;
        nearest=d2; a.watching=other;
      }
      if(a.hops && a.watching) {
        const start=route.points[0],end=route.points[8];
        const along=(a.watching.x-a.x)*(end.x-start.x)+(a.watching.z-a.z)*(end.z-start.z);
        if(Math.abs(along)>.18) a.supportDirection=Math.sign(along);
      }
    }
    if(a.watching?.visible && a.supportWait>0) {
      const heading=Math.atan2(a.z-a.watching.z,a.watching.x-a.x);
      a.heading+=clamp(wrap(heading-a.heading),-dt*1.9,dt*1.9);
      a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    }
  }
  // Follow the watched fish down to its last position, then retrace the same
  // clear flight path back to the reserved perch. A small silver fish on the
  // bill is part of the animation, independent of the user's stock.
  function plunge(a,dt) {
    const f=a.plunge;
    f.u=Math.min(1,f.u+dt/f.time);
    const u=f.u, s=smoothUnit(u), lift=Math.sin(Math.PI*u);
    const heading=f.yaw+(f.back?Math.PI:0);
    a.heading+=clamp(wrap(heading-a.heading),-dt*4.6,dt*4.6);
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.x=lerp(f.x0,f.x1,s); a.z=lerp(f.z0,f.z1,s);
    a.base=a.y=lerp(f.y0,f.y1,s)+lift*.16;
    a.pitch=f.back ? lerp(-.83,0,s)+.73*lift : -.83*s;
    a.roll=0; a.fold=0; a.wingPower=f.back ? 1 : 1-.85*s;
    a.beat+=dt*a.wingRate*a.wingPower;
    population.place(a);
    if(u<1) return;
    if(!f.back) {
      onContact?.(a.x,waterLevel,a.z,a.scale);
      a.carryFish=true;
      const perch=sampleHabitatSupport(a.support,a.supportT,supportPoint);
      const height=perch.y-a.sole+.22;
      const span=Math.hypot(perch.x-a.x,height-a.y,perch.z-a.z);
      a.plunge={x0:f.x1,z0:f.z1,y0:f.y1,x1:perch.x,z1:perch.z,y1:height,
        yaw:f.yaw,u:0,time:Math.max(f.time*1.35,span/2.7),back:true};
    } else {
      a.plunge=null; a.onSupport=true; a.supportWait=4; a.landedAt=clock;
      a.intent='explore'; a.velocity=0; a.watching=null;
    }
  }
  function settleButterfly(a) {
    a.landedAt=clock; a.supportWait=a.info.id==='postman'?11:6;
    if(a.info.id==='birdwing' || a.info.id==='blueMorpho' || a.support?.piece==='springBowl') a.gesturePending={name:'drink',free:true};
  }
  // Two beetles approach on the same sampled log. Both follow the
  // contact point of their horns as the balance shifts between them.
  function contestStep(a,dt) {
    const {side,half,start}=a.duel, age=clock-start;
    const press=smoothUnit(age/2)*smoothUnit((9-age)/1.8);
    const reach=lerp(.36,half,press);
    const t=.5+side*reach+.055*Math.sin(age*2.7)*press;
    const p=sampleHabitatSupport(a.support,t,supportPoint);
    const q=sampleHabitatSupport(a.support,t-side*.04,tangent);
    const travel=dt ? Math.hypot(a.x-p.x,a.z-p.z) : 0;
    a.supportT=t; a.heading=Math.atan2(p.z-q.z,q.x-p.x);
    a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
    a.x=p.x; a.z=p.z; a.base=a.y=p.y-a.sole;
    a.pitch=Math.atan2(q.y-p.y,Math.hypot(q.x-p.x,q.z-p.z))+side*.105*Math.cos(age*2.7)*press;
    a.velocity=dt ? travel/dt : 0; a.amplitude=.5*press; a.beat+=TAU*travel/(a.stride*a.scale);
    a.supportWait=.4;
    population.place(a);
    if(age>=9) {
      a.supportDirection=side; a.leaveSupportAt=clock; a.duel=null;
    }
  }
  function supportedStep(a,summoned) {
    if(a.duel) { contestStep(a,TICK); return; }
    if(a.colony) { vivarium.march(a,TICK); population.place(a); return; }
    if(a.support.feeding && daylight>.65 && (a.info.id==='postman' || a.info.id==='owlButterfly'))
      a.supportWait=Math.min(a.supportWait,.5+.18*a.phase);
    stirFurniture(a);
    const route=a.support, dt=TICK;
    const at=sampleHabitatSupport(route,a.supportT,supportPoint);
    a.supportWait=Math.max(0,a.supportWait-dt);
    if(a.info.id==='redAgama' && route.piece==='mesa' && !summoned && a.supportWait>0) {
      a.restFor='display';
      a.pitch=.16*Math.sin(a.supportWait*7);
      a.y=a.base+.05*a.scale*(1+Math.sin(a.supportWait*7));
      if(a.supportWait<2.1 && !a.headShake) { a.gesturePending={name:'shake',free:true}; a.headShake=true; }
      return;
    }
    if(a.info.id==='emeraldSwift' && route.piece==='lianaBridge' && a.baskUntil) {
      if(summoned || clock>=a.baskUntil || daylight<.45) {
        a.baskUntil=0; a.rest=0; a.supportWait=0; a.restFor=null;
      } else {
        a.rest=a.supportWait; a.restFor='bask';
      }
    }
    if(!summoned && a.info.id==='redEye' && route.ceiling) {
      const asleep=daylight>.5 && clock-(a.touchedAt ?? -10)>3;
      a.tuck=approach(a.tuck ?? 0,asleep ? 1 : 0,dt*3);
      if(asleep) a.supportWait=Math.max(a.supportWait,.7);
      if(daylight<.3 && !a.supportWait) {
        a.onSupport=false; route.taken=false; a.support=null;
        a.climbOffset=a.base-(floorAt(a.x,a.z)-a.sole);
        a.base-=a.climbOffset; a.climbHold=0; a.stemAt=clock+4;
        destination(a); return;
      }
    }
    if(!summoned && a.info.id==='leafGecko' && route.only==='geckos' && daylight>.5)
      a.supportWait=Math.max(a.supportWait,.8);
    if(!summoned && a.info.id==='crestedGecko' && route.piece==='twistRoot' && clock>=(a.lickNext ?? 0)) {
      a.lickAt=clock; a.lickNext=clock+14+a.phase; a.supportWait=Math.max(a.supportWait,1);
    }
    if(!summoned && a.info.id==='crestedGecko' && route.piece==='twistRoot' && !a.bridge && clock>=(a.leapAt ?? 4)) {
      a.leapAt=clock+8+a.phase; if(bridgeTo(a)) return;
    }
    if(!summoned && a.info.id==='greenPython' && ['twistRoot','lianaBridge'].includes(route.piece)) {
      if(daylight>.6) a.supportWait=Math.max(a.supportWait,.6);
      if(daylight<.3) { a.supportWait=Math.min(a.supportWait,.4); a.leaveSupportAt=clock; }
    }
    if(!summoned && route.kind==='leaf') {
      // In full daylight the atlas stays spread on a leaf. In softer light it
      // can make a short flight between roosts before the nocturnal search.
      if(a.info.id==='atlasMoth' && daylight>.75) a.supportWait=Math.max(.6,a.supportWait);
      if(a.info.id==='orchidMantis') a.supportWait=Math.max(.6,a.supportWait);
      if((a.info.id==='leafInsect' || a.info.id==='orchidMantis') && clock>=(a.swayAt ?? 7)) {
        a.swayAt=clock+6+a.phase; a.supportWait=3.4; a.gesturePending={name:'sway',free:true};
      }
      if(a.info.id==='greenKatydid' && !a.bridge) {
        if(daylight<.3 && clock>=(a.chirpAt ?? 0)) {
          a.chirpAt=clock+7+a.phase; a.supportWait=2.6; a.gesturePending={name:'chirp',free:true};
        }
        if(clock>=a.bridgeAt) { a.bridgeAt=clock+6+a.phase; if(bridgeTo(a)) return; }
      }
    }
    if(a.info.id==='milkFrog' && daylight<.3 && !summoned && clock>=(a.callAt ?? 0)) {
      a.callAt=clock+14+a.phase;
      a.supportWait=Math.max(a.supportWait,GESTURE_LENGTHS.call);
      a.gesturePending={name:'call',free:true};
    }
    if(a.info.id==='marmoset' && route.steep && !summoned && clock>=(a.gumAt ?? 0)) {
      a.gumAt=clock+8+a.phase; a.supportWait=2.8;
      a.gesturePending={name:'tap',free:true};
    }
    if(a.info.id==='treeBoa' && route.piece==='liana' && !summoned) {
      if(daylight>.7) a.supportWait=Math.max(.35,a.supportWait);
      else if(daylight<.3) a.leaveSupportAt=clock;
    }
    if(a.info.id==='tokay' && route.ceiling && daylight<.3 && clock>=(a.callAt ?? 0)) {
      a.callAt=clock+12+a.phase; a.supportWait=3.1;
      a.gesturePending={name:'call',free:true};
    }
    if(divingLedge(a,route)) {
      if(a.baskRoute!==route) {
        a.baskRoute=route; a.diveAt=clock; a.diveSpot=null;
        a.supportWait=4+a.phase*.65;
      }
      if(a.supportWait>0 && !summoned) {
        a.rest=a.supportWait; a.restFor='bask';
      } else if((a.diveSpot || clock>=a.diveAt) && diveIn(a)) return;
    }
    if(ecology && !summoned && !a.departing && !a.rockHop && !a.carryFish && (a.hops || a.info.form==='kingfisher')) watchPrey(a,route,dt);
    if(a.info.id==='greenHeron' && route.kind==='wood' && !summoned && clock>=(a.fishAt ?? 3+a.phase)) {
      a.fishAt=clock+10+a.phase;
      a.supportWait=3.2;
      a.strikeAt=clock+2;
    }
    if(a.info.id==='greenHeron' && a.strikeAt && clock>=a.strikeAt) {
      a.strikeAt=null;
      if(!summoned && a.supportWait>.6) a.gesturePending={name:'strike',free:true};
    }
    if(smart() && clock>=a.thinkAt) {
      population.near(a.x,a.z,3.8,a,sensed);
      const intruder=sensed.find(b=>b.visible && b.scale>a.scale*1.35 && Math.abs(a.base-b.base)<2 &&
        Math.hypot(a.x-b.x,a.z-b.z)<a.radius+b.radius+1.3);
      if(intruder) {
        if(a.flies) a.departing=true;
        else {
          const end=route.points[8],start=route.points[0];
          const along=(intruder.x-a.x)*(end.x-start.x)+(intruder.z-a.z)*(end.z-start.z);
          // Already at the end that lies away from the intruder: there is nowhere further to go, so it
          // carries on as it was instead of turning back and forth at the end of the branch.
          const away=along>0?-1:1;
          if(!(away<0 && a.supportT<.16) && !(away>0 && a.supportT>.84)) a.supportDirection=away;
        }
        a.supportWait=0;
      }
      a.thinkAt=clock+1.1+a.depth;
    }
    if(a.hops && route.kind!=='leaf') { rockHop(a); return; }
    if(a.flies) {
      // Land vertically over a real perch and open the wings before lifting off.
      // The kingfisher, having watched a fish for a while, dives for it.
      if(!summoned && !a.departing && a.info.form==='kingfisher' && a.watching?.visible && a.supportWait<.5
        && daylight>.3 && clock>=(a.diveAt ?? 0)) {
        a.diveAt=clock+14+(a.phase*9.1+clock)%10;
        a.dive={ x:a.watching.x, z:a.watching.z };
        a.departing=true;
      }
      // A day bird settled at night stays asleep on its perch until morning.
      if(!summoned && !a.departing && !a.nightActive && !a.plantPerch && daylight<.3 && a.supportWait===0) a.supportWait=4+a.phase;
      if(summoned || (a.supportWait===0 && a.fold>.995)) a.departing=true;
      a.flare=approach(a.flare ?? 0,0,dt*2.5);
      if(a.approach) {
        // A hop or a few steps along the branch are finished first.
        if(a.perchMove && perchMove(a,route,dt)) return;
        // A canopy bird turns on the branch to face the way it came in, then glides off along it.
        if(a.departing) {
          const turn=wrap(a.approach.yaw+Math.PI-a.heading);
          a.heading+=clamp(turn,-dt*2.6,dt*2.6); a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
          if(Math.abs(turn)<.3) { startGlide(a,true); glideStep(a,dt); return; }
        }
        a.fold=approach(a.fold,1,dt*1.8);
        if(!a.departing && a.fold>.98 && PERCH_MOVES[a.info.id] && perchMove(a,route,dt)) return;
        a.x=approach(a.x,at.x,dt*.35); a.z=approach(a.z,at.z,dt*.35); a.base=approach(a.base,at.y-a.sole,dt*.78);
        population.place(a);
        a.y=a.base+(1-a.fold)*verticalMotion(a); a.beat+=dt*a.wingRate*(1-a.fold); a.wingPower=1-a.fold;
        // A toucan comes to rest with a nod of its heavy bill and rocks back level.
        const since=clock-(a.landedAt ?? -9), nod=a.info.form==='toucan' && since<1.4 ? -.22*Math.sin(since*7)*Math.exp(-since/.35) : 0;
        const feeding=route.fruit || route.piece==='clayLick';
        if(!a.served && !a.departing && since>.8 && a.supportWait>1.5 && (a.info.id==='toco' || feeding)) {
          a.served=true;
          a.gesturePending={name:feeding?'tap':'toss',free:true};
        }
        // Feet hold the branch while the macaw reaches down with its hooked bill.
        if(a.gripYaw!==undefined && !a.departing) {
          a.heading+=clamp(wrap(a.gripYaw-a.heading),-dt*2.35,dt*2.35);
          a.cos=Math.cos(a.heading); a.sin=Math.sin(a.heading);
        }
        const hook=a.gripYaw!==undefined && !a.departing ?
          smoothUnit((since-.85)/.9)*smoothUnit((3.9-since)/.95) : 0;
        const peck=feeding && !a.departing ? smoothUnit(since/.85)*smoothUnit(a.supportWait/.7)*(.34+.07*Math.sin(since*6)) : 0;
        // The lean pivots around the feet in the renderer, independent
        // of the flight pitch used for take-off and touchdown.
        a.perchLean=lerp(a.perchLean ?? 0,.43*hook+peck,1-Math.exp(-dt*5));
        a.pitch=lerp(a.pitch,nod,1-Math.exp(-dt*(nod ? 14 : 4))); a.roll=lerp(a.roll,0,1-Math.exp(-dt*4)); a.velocity=0;
        return;
      }
      const ground=at.y-a.sole, top=ground+a.scale*1.4;
      const fold=a.departing ? 0 : 1-THREE.MathUtils.smoothstep(a.base-ground,.02,a.scale*.48);
      a.fold=approach(a.fold,fold,dt*1.8);
      // Leaving, it pushes off forwards and climbs away instead of rising straight up.
      let x, z;
      if(a.departing) {
        const push=a.gait[0]*a.pace*.6*(1-a.fold);
        x=a.x+a.cos*push*dt; z=a.z-a.sin*push*dt; a.velocity=push;
      } else { x=approach(a.x,at.x,dt*.35); z=approach(a.z,at.z,dt*.35); }
      const height=a.departing && a.fold<.70 ? top : ground;
      const base=approach(a.base,height,dt*(a.departing?1.18:.78));
      // Leaving, a flier lifts off through whoever has come to sit beside it instead of hovering for ever.
      if(a.departing || supportRoom(a,x,z,base,a.heading)) {
        a.x=x; a.z=z; a.base=base; population.place(a);
      } else a.departing=true;
      // The flight's bob fades as the wings fold, so it does not jump at the touchdown.
      a.y=a.base+(1-a.fold)*verticalMotion(a); a.beat+=dt*a.wingRate*(1-a.fold); a.wingPower=1-a.fold;
      // Settled on the perch, the body levels out instead of keeping the attitude of its descent.
      a.pitch=lerp(a.pitch,0,1-Math.exp(-dt*4)); a.roll=lerp(a.roll,0,1-Math.exp(-dt*4));
      if(a.carryFish) {
        const since=clock-a.landedAt;
        if(a.departing || since>2.65) a.carryFish=false;
        else if(since>.9 && since<2.1) a.pitch=-.62*Math.sin((since-.9)*Math.PI/.6)**4;
      }
      if(a.departing && a.base>=top-.005) {
        a.onSupport=a.departing=false; a.returnIn=8+a.phase*1.7;
        if(route.host && vivarium) { route.taken=false; a.leafAt=clock+a.returnIn; }
        // A darter keeps its reed tip as its perch and comes back to it after each short sally.
        if(route.reed && a.info.id==='scarletDarter') {
          a.returnIn=2.2+a.phase*.4; a.reedUntil=clock+18; a.huntAt=clock;
        } else if(route.reed) {
          a.plantPerch=false; a.support=null;
          a.reedAt=clock+(a.info.id==='emperorDragonfly' ? 45 : 6)+a.phase;
        }
        else if(a.plantPerch) { a.support=a.homeSupport ?? null; a.supportT=a.homeSupportT ?? .5; a.plantPerch=false; }
        if(a.dive) {
          const {x,z}=a.dive, y=waterLevel+.19*a.scale;
          const distance=Math.hypot(x-a.x,y-a.base,z-a.z);
          a.dive=null;
          if(!summoned && route.taken && floorAt(x,z)<waterLevel-.24 && a.base>y+.35
            && scenery.clear(from.set(a.x,a.base,a.z),to.set(x,y,z),.12,.12,.12)) {
            a.plunge={x0:a.x,y0:a.base,z0:a.z,x1:x,y1:y,z1:z,yaw:Math.atan2(a.z-z,x-a.x),time:Math.max(.78,distance/3.2),u:0};
            a.intent='dive'; a.velocity=0; return;
          }
        }
        a.level=a.goalLevel=a.base; a.planIn=0; destination(a);
      }
      return;
    }
    if(a.bridge) { crossBridge(a,dt); return; }
    if(a.followBranch && clock>=a.bridgeAt) {
      const jumped=!summoned && bridgeTo(a);
      a.followBranch=null;
      if(jumped) return;
    }
    // Having stayed a while, it comes down at the end of the branch or rock instead of turning back, or
    // crosses to another one close by; now and then it crosses over anyway.
    // Held short of the end by the stump a root runs into (CLIMBING), it is at its end as it halts there.
    const atEnd=(a.supportDirection>0 && a.supportT>=.9) || (a.supportDirection<0 && a.supportT<=.1) || a.flipPending;
    // A crevice sleeper that wants its den comes down at the next end, whenever it climbed on.
    if(CREVICE_SLEEPERS.has(a.info.id) && denTime(a)) a.leaveSupportAt=Math.min(a.leaveSupportAt ?? Infinity,clock);
    // Up a ladder it turns back at the top and steps off only at the foot.
    if(a.climber && !route.ceiling && atEnd && !summoned && (!route.steep || a.supportDirection<0)) {
      if(clock>=(a.leaveSupportAt ?? Infinity)) {
        // It steps down only at an end low enough to step down from; at the other it turns back.
        if((withinReach(route.points[a.supportDirection>0 ? 8 : 0],a) || !reachable(route,a)) && leaveSupport(a)) return;
        if(a.surfaceSwimmer && diveIn(a)) return;
        if(bridgeTo(a)) { a.leaveSupportAt=clock+12+a.phase*4; return; }
      } else if(clock>=(a.bridgeAt ?? 8+a.phase*5)) {
        a.bridgeAt=clock+9+a.phase*4;
        if(bridgeTo(a)) return;
      }
    }
    // At the end of a branch the animal comes to rest before it turns back, instead of sliding backwards.
    a.searching=a.flipPending && a.supportWait>(BRANCH_SEARCH[a.info.id] ?? Infinity);
    if(a.flipPending && a.velocity<.02 && !a.searching) { a.supportDirection*=-1; a.flipPending=false; }
    const next=sampleHabitatSupport(route,a.supportT+a.supportDirection*.025,tangent);
    const onCork=route.only==='milkFrog' && route.steep;
    const rise=onCork ? 1-THREE.MathUtils.smoothstep(a.supportT,.38,.62) : 0;
    const heading=onCork ? route.node.rotation.y+lerp(a.supportDirection>0 ? 0 : Math.PI,Math.PI/2,rise) :
      route.only==='geckos' ? route.node.rotation.y-Math.PI/2 :
      route.only==='marmoset' ? Math.PI/2+route.node.rotation.y : Math.atan2(at.z-next.z,next.x-at.x),turn=wrap(heading-a.heading);
    const yaw=a.heading+clamp(turn,-dt*1.8,dt*1.8);
    const leafWalk=route.kind==='leaf' && (a.info.id==='milkFrog' || a.info.id==='redEye');
    const cruise=a.gait[0]*a.pace*(summoned ? 1.15 : leafWalk ? .48 : .76);
    let speed=approach(a.velocity,a.supportWait || a.flipPending ? 0 : Math.abs(turn)>.85 ? cruise*.25 : cruise,dt*.95);
    speed=Math.max(Math.min(speed,.05),speed*hesitation(a));
    // Where the head reaches past the ends (CLIMBING, END_ROOM_PIECES), it stops short of whatever closes the
    // way on past an end, the stump a root runs into or the trunk it rises into, by as much as its snout
    // reaches before it; never short of the middle.
    let first=.08, last=.92;
    // Where a root runs into a trunk well before its end (END_ROOM_PIECES), it may stop short of the middle,
    // as far as a little short of the other end.
    const walled=!(CLIMBING[habitat] && !route.steep) && END_ROOM_PIECES[habitat]?.has(route.piece);
    const room=walled ? wallRoom(route) : CLIMBING[habitat] && !route.steep && route.kind!=='leaf' ? endRoom(route) : null;
    if(room) {
      const [before,after]=room, most=walled ? .8 : .5;
      first=Math.max(first,Math.min(most,(a.front-before+.05)/route.length));
      last=Math.min(last,Math.max(1-most,1-(a.front-after+.05)/route.length));
    }
    const progress=clamp(a.supportT+a.supportDirection*speed*dt/route.length,Math.min(first,a.supportT),Math.max(last,a.supportT));
    const p=sampleHabitatSupport(route,progress,supportPoint);
    // On a ladder the rungs are what it holds on to, not furniture in its way.
    if(!route.steep && clock>=(a.supportGhostUntil ?? 0) && !supportRoom(a,p.x,p.z,p.y-a.sole,yaw)) {
      // Furniture across the branch: turn back along it at once rather than wait in front of it.
      speed=0;
      if(!a.supportWait) {
        a.supportBlocked=(a.supportBlocked ?? 0)+1;
        // Held on both sides: come down, or failing that go on the way it was, past the furniture.
        if(a.supportBlocked>=3) {
          a.supportBlocked=0;
          if(a.climber && leaveSupport(a)) return;
          a.supportGhostUntil=clock+1.6;
        } else a.supportDirection*=-1;
      }
    } else {
      a.supportBlocked=0;
      a.supportT=progress; a.x=p.x; a.z=p.z; a.base=p.y+(route.ceiling?a.sole:-a.sole);
      if(route.ceiling) a.roll=approach(a.roll,Math.PI,dt*2);
      a.heading=yaw; a.cos=Math.cos(yaw); a.sin=Math.sin(yaw);
      const slope=Math.atan2(next.y-p.y,Math.max(.001,Math.hypot(next.x-p.x,next.z-p.z)));
      const steepest=route.steep || FLUSH_SOLES.has(a.info.id) ? 1.2 : .8;
      if(route.only==='geckos') {
        a.base=p.y;
        a.pitch=approach(a.pitch,1.38*a.supportDirection,dt*2.7);
        a.roll=approach(a.roll,a.supportDirection>0 ? Math.PI : 0,dt*3.1);
      } else if(onCork) {
        a.pitch=approach(a.pitch,lerp(.15,1.38,rise)*a.supportDirection,dt*2.7);
        a.base+=a.sole*rise;
        a.z-=a.sole*rise*Math.cos(route.node.rotation.y);
        a.x-=a.sole*rise*Math.sin(route.node.rotation.y);
      } else if(route.only==='marmoset') {
        a.pitch=approach(a.pitch,1.5,dt*2);
        a.roll=approach(a.roll,a.supportDirection>0 ? 0 : -Math.PI,dt*2.5);
      } else {
        const pitch=lerp(a.pitch,clamp(slope,-steepest,steepest)*Math.cos(turn),.18);
        // Keep the change bounded even when the path doubles back on a steep branch.
        a.pitch=approach(a.pitch,pitch,dt*5.7);
      }
      population.place(a);
    }
    if((a.supportDirection>0 && a.supportT>=last) || (a.supportDirection<0 && a.supportT<=first)) {
      if(!a.flipPending) {
        a.supportWait=COILERS.has(a.info.id) ? GESTURE_LENGTHS.coil+.2 : (BRANCH_REST[a.info.id] ?? 1.2)+a.phase*.30; a.flipPending=true;
        if(REACHERS.has(a.info.id)) a.gesturePending??={ name:'reach' };
        if(COILERS.has(a.info.id)) a.gesturePending??={ name:'coil' };
      }
    }
    a.velocity=speed; a.amplitude=lerp(a.amplitude,Math.min(1,speed/cruise),.18);
    a.beat+=a.style===CONCERTINA ? 4.35*speed*dt/a.scale : TAU*speed*dt/(a.stride*a.scale); a.y=a.base;
    if(a.climbOffset) { a.climbOffset=spreadCorrection(a.climbOffset,.8,dt); a.y+=a.climbOffset; }
  }
  function forage(a) {
    if(!food?.particles.length || !a.swims || a.amphibious) return null;
    const surfaceFeeder=a.info.id==='ricefish';
    const reach=(surfaceFeeder ? .46*Math.cos(a.pitch)-.29*Math.sin(a.pitch) : .38)*a.scale;
    const rise=(surfaceFeeder ? .29*Math.cos(a.pitch)+.46*Math.sin(a.pitch) : .15)*a.scale;
    mouth.set(a.x+a.cos*reach,a.y+rise,a.z-a.sin*reach);
    if(!a.meal || a.meal.eaten || a.meal.age>21 || surfaceFeeder && a.meal.y<waterLevel-.28) {
      a.meal=null;
      if(clock<(a.seekMealAt ?? 0)) return null;
      a.seekMealAt=clock+.28;
      a.meal=food.find(mouth,'any',5.2,a.index,p=>Math.abs(p.z-channelZ(p.x))<2.6
        && (!surfaceFeeder || p.type!=='wafers' && p.y>=waterLevel-.28 && p.y<=waterLevel+.01));
    }
    const meal=a.meal;
    if(!meal) return null;
    if(food.consume(meal,mouth,(surfaceFeeder ? .22 : .43)*a.scale)) {
      a.mouthfulUntil=clock+.85; a.meal=null; return null;
    }
    const low=a.floor-a.sole+.043, high=waterLevel-a.maxY-.045;
    a.goalLevel=clamp((meal.y-rise-low)/Math.max(.05,high-low),0,1);
    a.levelTime=.5; a.rest=0;
    return meal;
  }
  function step(a,day) {
    if(!a.visible) {
      a.retryIn-=TICK;
      if(a.retryIn>0 || !clearSpawn(a,260)) return;
      // Room at last: it grows into view instead of popping up.
      a.appear=0;
      a.homeX=a.x; a.homeZ=a.z; a.floor=floorAt(a.x,a.z); a.y=a.base+verticalMotion(a); destination(a); prev(a,true);
    }
    prev(a);
    if(a.appear<1) a.appear=Math.min(1,a.appear+TICK/.6);
    if(a.withdrawUntil) {
      const inside=clock<a.withdrawUntil;
      a.withdrawal=approach(a.withdrawal ?? 0,inside ? 1 : 0,TICK*(inside ? 5 : 1.8));
      if(a.withdrawal>0) {
        a.velocity=0; a.amplitude=0; a.windowRest=true; a.thinkAt+=TICK;
        if(a.visit) a.visit.until+=TICK;
        return;
      }
      a.withdrawUntil=0;
    }
    if(a.coilLeft>0) a.coilLeft=Math.max(0,a.coilLeft-TICK);
    if(a.intent==='intercept' && clock>=a.thinkAt) a.intent='explore';
    const meal=forage(a);
    const dt=TICK, summoned=Boolean(meal) || (calling>0 && a.touchX!==null);
    if(a.bath) {
      if(a.onSupport && a.bath.age+dt>=a.bath.wait) {
        a.support.taken=false; a.onSupport=false; a.support=null;
      }
      if(wallowStep(a,dt,floorAt,onContact)) {
        a.bath=null; a.intent='explore'; a.planIn=0; a.rest=0;
        a.ghostUntil=clock+.65; a.ghostReason='bank'; destination(a);
      }
      population.place(a);
      return;
    }
    // Sitting still on the ground, a leaf or a branch, a hunter watches for insects.
    if(!summoned && (a.rest>.6 || (a.onSupport && a.supportWait>.6)) && clock>=(a.courtAt ?? 8+a.phase*12)) court(a);
    updateNeeds(a,dt);
    if(daylight>=.3 || summoned) {
      a.sleepAfter=0;
      if(a.visit?.night) { a.visit=null; a.intent='explore'; a.planIn=0; a.thinkAt=0; }
    } else if(!a.nightActive && !a.flies && !a.swims && !a.sleepAfter) a.sleepAfter=clock+12+a.phase;
    // A sheltered day animal stays in place through the night. A touch,
    // a furniture edit or dawn can still wake it before the next step.
    if(!a.nightActive && !a.flies && !a.swims && !a.onSupport && !a.stemClimb && !a.buzz && (!wet || floorAt(a.x,a.z)>waterLevel) && !a.maneuver && daylight<.3 && !summoned && a.rest>0 &&
      (a.restFor==='den' || a.restFor==='shelter' || a.restFor==='seek cover')) {
      a.rest=Math.max(a.rest-dt,1.5);
      a.asleepInCover=true;
      a.velocity=approach(a.velocity,0,dt*4);
      a.windowRest=true;
      return;
    }
    if(a.asleepInCover) {
      a.asleepInCover=false;
      a.rest=Math.min(a.rest,.45);
    }
    if(a.refuge && (summoned || a.rest<=dt || (a.info.id==='spottedSalamander' || a.info.id==='giantMillipede' ||
      a.info.id==='fireSalamander') && rain>.25)) leaveRefuge(a);
    if(a.info.id==='strawberryDart') {
      a.rider=approach(a.rider ?? 0,a.intent==='nursery' && a.carryUntil>clock ? 1 : 0,dt*2);
      if(daylight>.55 && clock>=(a.callAt ?? 0) && a.jumpPhase===1) {
        a.callAt=clock+12+a.phase; a.rest=2.7; a.gesturePending={name:'call',free:true};
      }
    }
    if(a.info.id==='blueDart' && a.territory && !summoned && clock>=(a.guardAt ?? 0)) {
      a.guardAt=clock+1.5;
      const {x,z}=a.territory;
      if(Math.hypot(a.x-x,a.z-z)<2.1) {
        const rival=actors.find(b=>b!==a && b.visible && !b.onSupport && b.info.id===a.info.id && Math.hypot(b.x-x,b.z-z)<2);
        if(rival) {
          a.guardAt=clock+9; a.gesturePending={name:'call',free:true};
          const angle=Math.atan2(rival.z-z,rival.x-x);
          const p=inBounds(rival,x+3*Math.cos(angle),z+3*Math.sin(angle));
          rival.visit=null; rival.goalX=p.x; rival.goalZ=p.y; rival.intent='give-way'; rival.thinkAt=clock+4;
          rival.rest=0; rival.planIn=0;
        }
      }
    }
    if(a.info.id==='giantMillipede' && a.refuge && a.refuge.name==='leafLitter' && !a.dug) {
      a.gesturePending={name:'dig',free:true}; a.dug=true;
    }
    if(a.info.id==='regalJumping') {
      if(clock>=(a.watchAt ?? 0)) {
        a.watchAt=clock+.24; a.watchYaw=0;
        population.near(a.x,a.z,3.8,a,sensed);
        let nearest=3.8;
        for(const b of sensed) {
          if(!b.visible || b.velocity<.05 || b.info.group!=='insects') continue;
          const d=Math.hypot(b.x-a.x,b.z-a.z);
          if(d>=nearest) continue;
          nearest=d; a.watchYaw=clamp(wrap(Math.atan2(a.z-b.z,b.x-a.x)-a.heading),-.67,.67);
        }
      }
      a.gaze=approach(a.gaze ?? 0,a.buzz ? 0 : a.watchYaw,dt*2.7);
    }
    if(SPECIES_GESTURES[a.info.id]?.threat && clock>=(a.warnAt ?? a.phase) && a.visible) warn(a);
    // Braced to spring, the stalker dashes when the stance has been held (or gives it up if called away).
    // Its pause cut short, getting up off another animal or out of a larger one's way, it gives it up too.
    if(a.brace && (summoned || a.onSupport || a.rest<=0)) a.brace=null;
    else if(a.brace && clock>=a.brace.until) {
      const {x,z,prey,flee}=a.brace, dx=x-a.x, dz=z-a.z, d=Math.hypot(dx,dz);
      // Pushed aside or turned while braced, it lets the moment go: a spot now beside or behind it was
      // run at in a circle.
      a.brace=null;
      if(d>.25 && (dx*a.cos-dz*a.sin)/d>=.35) { a.strikePending=true; strike(a,x,z,prey,flee); }
    }
    // Pulled up where its prey was, the acid stalker rushes after it as soon as it has jinked aside, or lets
    // it go after a moment.
    if(a.rushWatch && (summoned || a.onSupport || clock>a.rushWatch.until || rushAgain(a,a.rushWatch))) a.rushWatch=null;
    if((a.info.form==='stalker' || POUNCE_PREY[a.info.id]) && !summoned && !a.onSupport && !a.buzz && !a.brace && clock>=(a.pounceAt ?? 6+a.phase*3)
      && (a.rest>.3 || a.velocity<a.gait[0]*a.pace*.5)) pounce(a);
    if(a.info.id==='violetKite' && a.flies && !a.onSupport && !summoned && clock>=(a.stoopAt ?? 10+a.phase*4)) stoop(a);
    if(a.stoop) {
      // Down towards it while the stoop lasts, whatever else it meanwhile heads for; then back up.
      if(clock>a.stoop.until) { a.stoop=null; a.goalLevel=a.homeLevel; a.levelTime=2; }
      else { a.goalLevel=a.stoop.level; a.levelTime=Math.max(a.levelTime,.3); }
    }
    if(CATCHERS.has(a.info.form) && clock>=(a.huntAt ?? 0) && !summoned
      && (a.rest>.3 || a.intent==='stalk' && (!a.hops || a.jumpPhase===1) ||
        (a.onSupport && (a.supportWait>.3 || a.jumpWait>.3)))) huntInsect(a);
    // Now and then a root hopper leaps up from the floor onto a root or a branch close by (ROOT_HOPPERS),
    // between two hops on the ground.
    if(a.drop) {
      // Push off the warm stone or root, then let gravity pull the nose
      // down. Start the swimming stroke as the forelegs meet the film.
      const g=a.drop;
      g.u=Math.min(1,g.u+dt/g.span);
      const u=g.u, s=smoothUnit(u), lift=.22*4*u*(1-u);
      a.x=lerp(g.x0,g.x,s); a.z=lerp(g.z0,g.z,s);
      a.base=a.y=lerp(g.y0,g.y,u*u)+lift;
      a.pitch=lerp(g.pitch,0,s)-.55*Math.sin(Math.PI*u);
      a.roll=approach(a.roll,0,dt*2);
      a.velocity=Math.hypot(a.x-a.oldX,a.z-a.oldZ)/dt;
      a.immersion=a.paddle=smoothUnit((waterLevel+.18-a.y)/.26);
      a.floor=floorAt(a.x,a.z); a.beat+=dt*6; a.amplitude=.75;
      population.place(a);
      if(u===1) {
        a.drop=null; a.baskRoute=null; a.splashAt=clock; a.velocity=0;
        onContact?.(a.x,waterLevel,a.z,a.scale);
        const p=inBounds(a,a.x+2*a.cos,a.z-2*a.sin);
        a.goalX=p.x; a.goalZ=p.y; a.planIn=0;
      }
      return;
    }
    if(a.rootLeap && rootStep(a,summoned)) return;
    if(ROOT_HOPPERS[a.info.id] && a.hops && !a.rootLeap && !a.onSupport && !summoned && a.maneuver===0 && a.jumpPhase===1
      && !a.leapArc && clock>=(a.rootAt ?? 10+a.phase*3) && rootLeap(a) && rootStep(a,summoned)) return;
    if(a.plunge && a.support && !summoned) { plunge(a,dt); return; }
    if(a.plunge) {
      a.plunge=null; a.carryFish=false; a.returnIn=1; a.intent='explore';
      a.level=a.goalLevel=a.base; a.planIn=0;
    }
    if(a.onSupport) {
      if(a.info.id==='blueBeetle' && a.deadUntil) {
        a.roll=approach(a.roll,clock<a.deadUntil?Math.PI:0,dt*7);
        a.y=a.base+(a.maxY-a.minY)*.85*a.roll/Math.PI;
        if(a.roll>0) return;
        a.deadUntil=0; a.supportWait=a.rest=0;
      }
      supportedStep(a,summoned); return;
    }
    if(a.glide) { glideStep(a,dt); return; }
    if(a.stemClimb) { stemStep(a,dt); return; }
    if(a.logClimb) { logStep(a,dt); return; }
    if(shelves.length && !a.shelf && !summoned && a.swims) boardShelf(a);
    if(a.shelf) { shelfStep(a,dt,summoned); return; }
    if(a.web) { webStep(a,dt); return; }
    if(a.buzz) {
      if(summoned && a.buzz.frog && a.buzz.u===1) a.rest=0;
      buzzStep(a,dt); return;
    }
    if(wet && ecology?.pads?.length && a.info.form==='frog' && a.surfaceSwimmer && a.jumpPhase===1 &&
      a.floor<waterLevel-.18 && !a.leapArc && !a.maneuver && !summoned && !a.visit && !a.huntTarget &&
      !a.climbTarget && !a.bankAim && a.rest<=0 && clock>=(a.padAt ?? 4+a.phase) && padLeap(a)) { buzzStep(a,dt); return; }
    if(a.info.id==='yellowWagtail' && daylight>.5 && !summoned && !a.maneuver && !a.visit && !a.onSupport &&
      a.rest<=0 && a.jumpPhase>=1 && clock>=(a.buzzAt ?? 3+a.phase) && wagtailFlight(a)) { buzzStep(a,dt); return; }
    if(a.info.id==='harlequinFrog' && !summoned && !a.maneuver && !a.visit && a.rest<=0 &&
      clock>=(a.rootAt ?? 3) && rootVisit(a)) { buzzStep(a,dt); return; }
    if(desert && !summoned && desert.flight(a,clock,daylight)) { buzzStep(a,dt); return; }
    if(BEETLE_FLIGHTS.has(a.info.id) && !summoned && a.rest<=0 && a.velocity>.02 && !a.climbTarget && a.intent!=='stem'
      && clock>=(a.buzzAt ?? 12+a.phase*4) && takeOff(a)) { buzzStep(a,dt); return; }
    // At night a day bird heads back to its perch soon and sleeps there.
    const canopy=a.flies && CANOPY_PERCHERS.has(a.info.id);
    if(a.info.form==='dragonfly' && !summoned && !a.laying && !a.maneuver) {
      if(a.support?.reed && clock>a.reedUntil) {
        a.support=null; a.plantPerch=false; a.reedAt=clock+5;
      }
      if(a.intent!=='intercept' || clock>=a.thinkAt) seekReed(a);
      if(day>.3 && (PATROL.has(a.info.id) && !a.support || a.info.id==='scarletDarter' && a.support?.reed && a.returnIn>1)
        && clock>=(a.huntAt ?? 3+a.phase)) interceptInsect(a);
    }
    if(vivarium && !summoned && a.flies) {
      if(a.info.id==='atlasMoth' && daylight<.3) vivarium.aimAtLight(a,clock);
      else vivarium.land(a,clock,daylight);
    }
    if(forest && !summoned && a.info.form==='butterfly') {
      if(a.support?.feeding && clock>a.foragingUntil) {
        a.support=null; a.plantPerch=false; a.forageAt=clock+5;
      }
      forest.perch(a,clock,daylight);
    }
    if(a.flies && (a.support || canopy)) a.returnIn-=dt*(!a.nightActive && daylight<.3 ? 4 : 1);
    if(canopy && !a.support && !summoned && a.returnIn<=0 && !choosePerch(a)) a.returnIn=2.5+a.phase*.4;
    let perch=a.flies && !summoned && a.support && !a.visit?.site && !(clock<a.circuitSite?.until) && a.returnIn<=0 ? a.support.center : null, orbiting=false;
    if(perch && a.approach) {
      // A canopy bird flies to the start of its glide onto the perch, lined up from further out along it.
      const A=a.approach;
      // Already out along the line of the glide, it makes straight for its start.
      const ux=-Math.cos(A.yaw), uz=Math.sin(A.yaw), rx=a.x-A.x, rz=a.z-A.z, along=rx*ux+rz*uz;
      if(along>.4 && Math.abs(rx*uz-rz*ux)<along*.9) a.approachStage=2;
      const outer=a.approachStage===1;
      perch=aim.set(outer ? A.ox : A.x,0,outer ? A.oz : A.z);
      a.goalLevel=outer ? A.oy : A.y; a.levelTime=.5;
      let off=Math.hypot(a.x-perch.x,a.z-perch.z);
      // Close to the start of its glide but too far below or above it, a bird cannot hover there and rise
      // straight up: it circles out over the open air beyond the start and back through it at its cruising
      // pace, climbing or sinking as it goes, then comes in. The circle runs from the start out along the
      // line of the glide, which was found clear when it chose the perch, and keeps the way it was turning.
      const high=Math.abs(a.base-A.y), r=clamp(.5*Math.hypot(A.ox-A.x,A.oz-A.z),.9,1.6), cx=A.x+ux*r, cz=A.z+uz*r;
      if(outer || high<.3) a.perchCircle=0;
      else if(!a.perchCircle && off<2.2 && high>.5) a.perchCircle=Math.sign((a.x-cx)*-a.sin-(a.z-cz)*a.cos) || 1;
      if(a.perchCircle) {
        const around=Math.atan2(a.z-cz,a.x-cx)+a.perchCircle*.9;
        perch=aim.set(cx+Math.cos(around)*r,0,cz+Math.sin(around)*r);
        off=Math.hypot(a.x-A.x,a.z-A.z); orbiting=true;
      }
      // The last few metres it flies straight in, past whatever twig or stem lies across them: the start
      // of the glide is open air, and circling round a crown of branches looks lost.
      if(off<5) { a.ghostUntil=Math.max(a.ghostUntil,clock+.2); a.ghostReason='perch'; }
      if(outer && off<.8) a.approachStage=2;
      else if(!outer && off<.55 && Math.abs(a.base-A.y)<.45) { startGlide(a,false); glideStep(a,dt); return; }
      // Held up on the way, it gives this perch up and later picks another.
      if(clock>a.approachUntil) { releasePerch(a); a.returnIn=1.5+a.phase*.3; perch=null; }
    } else if(perch) {
      // It glides down towards the perch as it comes in, rather than hovering over it and sinking
      // straight down like a helicopter: only the last few centimetres are a settling drop.
      const off=Math.hypot(a.x-perch.x,a.z-perch.z);
      const basin=a.support.piece==='springBowl';
      a.goalLevel=perch.y-a.sole+a.scale*clamp(.22+off*.5,.22,1.40); a.levelTime=.5;
      if(basin && off<1.6) {
        // The bowl's solid rim surrounds the water. Descend over it,
        // keeping the reserved landing while the wings brake.
        a.ghostUntil=Math.max(a.ghostUntil,clock+.18); a.ghostReason='perch';
        if(a.base>a.goalLevel+.15) { a.stuck=0; a.checkBase=a.base; }
      }
      if(off<.24 && Math.abs(a.base-a.goalLevel)<.2) {
        a.onSupport=true; a.supportWait=(a.info.id==='atlasMoth' ? 14 : 3)+a.phase*.69; a.velocity=0; a.departing=false;
        a.landedAt=clock;
        if(a.support.feeding) settleButterfly(a);
        if(a.info.id==='emperorDragonfly') a.supportWait=2.2;
        return;
      }
    }
    // On its way back to its group a darting fish keeps aiming at where the nearest of its kind now is; once
    // close it swims on to the spot it last chose.
    if(a.intent==='shoal' && !summoned && !perch && !a.maneuver && clock>=(a.shoalAt ?? 0)) {
      a.shoalAt=clock+.8;
      if(rejoinShoal(a)) a.planIn=0;
    }
    if(wet && a.info.id==='vampireCrab' && !summoned) seekShallows(a);
    if(summoned && (a.bankAim || a.huntTarget)) { a.bankAim=null; a.huntTarget=null; }
    if(!summoned && !a.leapArc && !a.bankAim && (a.info.id==='leopardFrog' || a.info.id==='ribbonSnake')) bankHunt(a);
    if(!summoned && (a.info.id==='leopardFrog' || a.info.id==='marshFrog') && bankLeap(a,dt)) return;
    if(a.info.id==='yellowWagtail' && !summoned && !a.maneuver && !a.climbTarget && !a.rest
      && !a.leapArc && clock>=(a.chaseAt ?? 4+a.phase)) {
      a.chaseAt=clock+1;
      population.near(a.x,a.z,4,a,sensed);
      for(const b of sensed) {
        if(!b.visible || !b.flies || b.info.group!=='insects' || b.base>a.base+2.6) continue;
        const d=Math.hypot(a.x-b.x,a.z-b.z);
        if(d>4 || d<.9) continue;
        const p=inBounds(a,b.x,b.z);
        if(Math.hypot(p.x-b.x,p.y-b.z)>1.2) continue;
        a.goalX=p.x; a.goalZ=p.y; a.intent='chase'; a.chaseAt=clock+6;
        a.thinkAt=clock+2; a.planIn=0;
        break;
      }
    }
    if(habitat==='rainforest' && a.flies && !summoned && !perch && !a.maneuver && !a.rest && clock>=(a.flockAt ?? 0)) {
      if(a.info.id==='woodnymph' && a.territory) {
        a.flockAt=clock+.55;
        population.near(a.territory.x,a.territory.z,5,a,sensed);
        const rival=sensed.find(b=>b!==a && b.visible && b.info.form==='hummingbird'
          && Math.hypot(b.x-a.territory.x,b.z-a.territory.z)<4.8 && Math.hypot(b.x-a.x,b.z-a.z)<6);
        if(rival) {
          a.goalX=rival.x; a.goalZ=rival.z; a.goalLevel=rival.base; a.levelTime=1.4; a.planIn=0;
          a.intent='chase'; a.thinkAt=clock+1.4; a.flockAt=clock+6;
        }
      } else if(a.info.id==='sunConure' || MACAWS.has(a.info.id)) {
        a.flockAt=clock+.45;
        const leader=actors.find(b=>b.visible && b.info===a.info && !b.onSupport && !b.glide
          && b.index===(a.info.id==='sunConure' ? 0 : a.index-1) && b!==a && (a.info.id==='sunConure' || a.index%2));
        if(leader) {
          const side=(a.index%2 ? 1 : -1)*1.45*a.scale;
          const p=inBounds(a,leader.x+side*leader.sin,leader.z+side*leader.cos);
          a.goalX=p.x; a.goalZ=p.y; a.goalLevel=leader.base+.25; a.levelTime=.65;
          a.intent='flock'; a.thinkAt=clock+.8; a.planIn=0;
        }
      }
    }
    if(a.info.id==='woodnymph' && a.intent==='chase' && clock>=a.thinkAt) {
      a.goalX=a.territory.x; a.goalZ=a.territory.z; a.intent='patrol'; a.planIn=0;
    }
    const displaying=displayFish(a,summoned);
    if(smart() && !displaying && a.intent!=='shallows' && !summoned && !perch && !a.maneuver) {
      if(clock>=a.noticeAt) reactToResident(a);
      if(clock>=a.thinkAt && !a.rest) { destination(a); a.planIn=0; }
    }
    // A schooling fish follows its slot as the leader moves and turns, whatever else caught its eye.
    if(SCHOOLS[a.info.id] && !summoned && !perch && !a.maneuver && clock>=(a.schoolAt ?? 0) && keepSchool(a)) a.planIn=0;
    // A hummingbird (or the sphinx moth, FLOWER_VISITS) on its way to a flower, which it reaches only at the
    // flower's height.
    const sipping=!summoned && !perch && a.intent==='inspect foliage' && (a.info.form==='hummingbird' || Boolean(FLOWER_VISITS[a.info.id]));
    const soaring=a.info.movement==='soar';
    // Once there, a bird called by a touch circles the spot: it cannot hover in place.
    const circling=summoned && !meal && soaring && clock>=a.fleeUntil && a.touchX!==null && Math.hypot(a.x-a.touchX,a.z-a.touchZ)<1.8;
    const orbit=clock*.9+a.phase;
    const destX=meal?.x ?? (circling?a.touchX+Math.cos(orbit)*1.15:summoned?a.touchX:perch?perch.x:a.goalX);
    const destZ=meal?.z ?? (circling?a.touchZ+Math.sin(orbit)*1.15:summoned?a.touchZ:perch?perch.z:a.goalZ);
    let dx=destX-a.x,dz=destZ-a.z,distance=Math.hypot(dx,dz);
    // A loach on its way to lie down by a stone (BED_RESTERS) pulls up there as a walker does, rather than swim on.
    const bedRest=a.intent==='stone' ? BED_RESTERS[a.info.id] : null;
    const cruising = (a.info.group === 'fish' && !bedRest || soaring && !perch || PATROL.has(a.info.id) && !perch) && !summoned || circling || orbiting;
    // At the bottom of its dive the kingfisher breaks the water, then climbs back towards its perch.
    if(a.intent==='dive' && distance<.6 && a.base<waterLevel+.3) {
      onContact?.(a.x,waterLevel,a.z,a.scale);
      a.intent='explore'; a.levelTime=0; a.returnIn=Math.min(a.returnIn,.4);
    }
    // Near its flower a hummingbird makes for the flower's height, whatever height it took on the way to
    // pass over something.
    if(sipping && clock<a.sipBy && distance<1.6) { a.goalLevel=a.sipLevel; a.levelTime=Math.max(a.levelTime,.3); }
    // Within reach of the plant it starts picking, even in the middle of a manoeuvre.
    if(!summoned && !perch && a.intent==='graze' && distance<.38) {
      a.maneuver=0; a.reversing=false;
      // A short picking bout animates the mouthparts on the plant; then the animal moves on.
      a.grazingUntil=clock+.65+.56*a.depth;
      a.mouthfulUntil=a.grazingUntil;
      a.rest=a.grazingUntil-clock;
      destination(a); a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    } else if(a.climbTarget && (a.intent!=='climb' || clock>a.climbTarget.until)) {
      dropClimb(a);
    } else if(a.climbTarget?.stage===1 && !a.maneuver && !summoned && distance<Math.max(.2,a.halfX)) {
      // Within half a body length of the edge is close enough: a long, slow body would only circle it.
      // At the edge: from here it steps up and walks along the top to the end of the support.
      a.climbTarget.stage=2; a.goalX=a.climbTarget.x; a.goalZ=a.climbTarget.z; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
      // However slow it walks, it has time to get to the end of the support.
      a.climbTarget.span=distance; a.climbTarget.until=clock+4+distance/Math.max(.08,a.gait[0]*a.pace*.5);
      a.thinkAt=a.climbTarget.until;
      // Up the terrarium's wood (woodRamp) it rises only where the wood is: how far it reaches out from the
      // end of the support towards the animal.
      if(woodRamp(a,a.climbTarget.path) && distance>0) a.climbTarget.wood=woodEdge(a.goalX,a.goalZ,-dx/distance,-dz/distance,distance);
    } else if(a.climbTarget?.stage===2 && !a.maneuver && !summoned && distance<.12) {
      // It steps on only where it stands at the end of the support; a goal moved elsewhere meanwhile
      // sends it back there instead of putting it on the support from afar.
      if(Math.hypot(a.climbTarget.x-a.x,a.climbTarget.z-a.z)<.3) { mountSupport(a); return; }
      a.goalX=a.climbTarget.x; a.goalZ=a.climbTarget.z; a.planIn=0;
    } else if(a.drinkFrom?.stage===1 && !a.maneuver && !summoned && distance<.5) {
      // Nearly at the edge of the wallow, where it stands clear of it, the tapir walks on without a pause
      // towards the water until its head is in over the rim, past the box that stands for the basin in the
      // sweeps: the head is carried well above the rim.
      const d=Math.max(.01,Math.hypot(a.drinkFrom.x-a.goalX,a.drinkFrom.z-a.goalZ)), step=a.drinkFrom.over+.16;
      a.goalX+=(a.drinkFrom.x-a.goalX)/d*step; a.goalZ+=(a.drinkFrom.z-a.goalZ)/d*step; a.drinkFrom.stage=2; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    } else if(a.intent==='log' && !a.maneuver && !summoned && distance<.8) {
      // At the foot of the basking log it reaches up onto it.
      a.logClimb={ stage:'rise', s:a.logStart, grip:0 }; a.visit=null;
      a.rest=0; a.planIn=0; a.ghostUntil=Math.max(a.ghostUntil,clock+.5); a.ghostReason='log';
      return;
    } else if(a.intent==='stem' && a.stem && !a.maneuver && !summoned && distance<(a.hops ? .5 : .3) && (!a.hops || a.jumpPhase>=1)) {
      // It gets on only where it stands in front of the stem; a goal moved elsewhere meanwhile, walking
      // clear of a neighbour, sends it back there instead of sliding it along the ground to the stem once up.
      if(Math.hypot(a.stem.x-a.x,a.stem.z-a.z)<(a.hops ? .6 : .4)) {
        a.stemClimb={ stage:'turn', plane:a.stem.plane, reach:a.stem.reach, stemX:a.stem.x, pad:a.stem.pad, slope:a.stem.slope,host:a.stem.host }; a.stem=null; a.rest=0; a.planIn=0;
        return;
      }
      a.goalX=a.stem.x; a.goalZ=a.stem.z; a.planIn=0;
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    } else if(!summoned && !perch && !displaying && !a.climbTarget && a.rest<=0
      && (!a.maneuver && (cruising ? chooseAhead(distance,a.velocity,{near:1.25,lead:.18}) : distance<(a.visit?.site ? .63 : a.visit?.place ? .49 : a.intent==='shallows' ? .14 :
          a.visit?.den?.name==='mudHollow' && a.info.id==='vampireCrab' && besidePiece(a,a.visit.den,0) ? Math.min(.72,.74*a.visit.den.scale.x) :
          a.drinkFrom || a.visit?.piece ? .16 : .28))
        // A stalker pulls up where its dash ends, and as soon as it draws level with its spot: coming round
        // to a spot left beside or behind it, it circled it. Cornered on the way, it pulls up there too.
        || a.intent==='pounce' && (a.maneuver || clock>=(a.dashUntil ?? 0) || distance<.7 && dx*a.cos-dz*a.sin<distance*.3))
      && !(sipping && clock<a.sipBy && Math.abs(a.base-a.goalLevel)>.1)) {
      const rush=a.intent==='pounce' ? a.rush : null;
      if(a.intent==='pounce') { a.maneuver=0; a.reversing=false; a.rush=null; }
      // A short pause on arrival: the long ones are kept for rests with a reason (den, basking, drinking).
      a.rest=bedRest ? lerp(bedRest.rest[0],bedRest.rest[1],(clock*.47+a.phase*.8)%1)
        : cruising || soaring || a.info.movement==='flutter' ? 0 : a.flies?.24+random()*.54:.35+random()*1.3;
      if(sipping) {
        a.mouthfulUntil=clock+.8;
        a.lastSip=a.lastPlant;
        if(a.circuit?.length>=2 && a.circuit[a.flowerIndex]===a.lastPlant)
          a.flowerIndex=(a.flowerIndex+1)%a.circuit.length;
        // At the flower: it holds the flower's height while it feeds, and the hermit then backs out of it.
        const visit=FLOWER_VISITS[a.info.id];
        if(visit) { a.rest+=visit.feed; a.backOff={ ...visit }; }
        a.levelTime=Math.max(a.levelTime,a.rest+(visit ? visit.time : 0)+.3);
      }
      // Arriving somewhere it chose for a reason, the animal stays longer: asleep in cover or a den, basking, drinking.
      // A long rest never starts again right where one has just ended: it walks on first.
      const again=Math.hypot(a.x-(a.restX ?? Infinity),a.z-(a.restZ ?? Infinity))<.6 && clock<(a.restEnd ?? -Infinity)+4;
      // Nor at the end of a step aside on its way to drink, to its den or to warm up: that visit goes on.
      const detour=Boolean(a.visit) && Math.hypot(a.x-a.visit.x,a.z-a.visit.z)>(a.visit.piece ? .3 : .75);
      if(!cruising && !soaring && !again && !detour) {
        // Long, but short of the twelve seconds after which a still animal would look stuck.
        if(planet && a.intent==='habitat' && a.visit?.site) planet.arrive(a,clock);
        else if(desert && a.intent==='desert' && a.visit?.place) desert.arrive(a,clock);
        else if(a.intent==='fungus') {
          a.rest=4; a.hunger=0; a.hungry=false; a.grazingUntil=clock+a.rest;
          a.gesturePending={name:'tap',free:true};
          onContact?.(a.x,a.floor,a.z,a.scale);
        }
        else if(a.intent==='dew') { a.rest=3; a.gesturePending={name:'headstand',free:true}; }
        else if(a.intent==='nursery' || a.intent==='fallen fruit' || a.intent==='low foliage') {
          a.rest=3.6;
          if(a.intent==='nursery') {
            a.carryUntil=clock; a.gesturePending={name:'call',free:true};
          } else if(a.intent==='fallen fruit') {
            a.grazingUntil=clock+a.rest; a.gesturePending={name:'tap',free:true};
          } else a.gesturePending={name:'sway',free:true};
        } else if(a.intent==='bromeliad') {
          a.rest=3.35; a.gesturePending={name:a.info.id==='amazonDart'?'call':'dig',free:true};
          const host=a.visit?.host;
          if(host) onContact?.(host.x,host.y,host.z,a.scale);
        } else if(a.intent==='roots') a.rest=4;
        else if(a.intent==='fruit') {
          if(a.info.id==='agouti') { a.hideAfterDig=true; a.canopyAt=clock; }
          a.rest=3.1; a.grazingUntil=clock+a.rest; a.gesturePending={name:a.info.id==='agouti'?'dig':'tap',free:true};
        } else if(a.intent==='litter') {
          a.rest=2.4; a.gesturePending={name:'dig',free:true};
          onContact?.(a.x+.35*a.cos,a.floor,a.z-.35*a.sin,a.scale);
        } else if(a.intent==='den') a.rest=5.5+random()*5;
        else if(a.intent==='shelter') a.rest=3+random()*4;
        else if(a.intent==='shallows') a.rest=1.6+.15*a.phase;
        else if(a.intent==='bask') a.rest=2.5+random()*2.5;
        else if(a.intent==='drink') { a.rest=2+random()*1.5; a.grazingUntil=clock+a.rest; }
        // Derived from the clock and the phase, so the habitat's dice are left as they were.
        else if(BURIERS.has(a.info.id) && (clock*.37+a.phase)%1<.5) a.rest=6+(a.phase*7.3+clock)%4;
        else if(a.intent==='haunt') {
          a.rest=1.5+(a.phase*3.1+clock)%2.5;
          if(a.visit?.piece) {
            const {x,z}=a.visit.piece.position;
            a.pickYaw=Math.atan2(a.z-z,x-a.x);
            a.pickIn=3+(clock+a.phase*2)%3;
            if(a.info.id==='paddletail') {
              // Face upstream, holding station by stroking against the spring.
              a.rest=5+a.phase*.45;
              a.station=a.visit.piece;
            }
          }
        }
        else if(a.intent==='bolt') a.rest=1.2+(a.phase*1.9+clock)%1.8;
        // Having had a good look, or found company, it lingers and greets the other.
        else if(a.intent==='inspect') { a.rest=1.2+(a.phase*2.3+clock)%1.5; a.curiosity=0; }
        else if(a.intent==='company') { a.rest=1+(a.phase*1.7+clock)%1.5; a.loneliness=0; a.socialPending=true; }
        // The tapir at its wallow turns square to the water, lowers its head to it and drinks, and stays until
        // it has.
        if(a.drinkFrom && (a.intent==='haunt' || a.intent==='drink')) {
          const yaw=Math.atan2(a.z-a.drinkFrom.z,a.drinkFrom.x-a.x);
          // No other gesture comes in between: the turn leads straight into the drink.
          a.drinking={ yaw, started:false }; a.nextGesture=Infinity;
          a.rest=Math.max(a.rest,Math.abs(wrap(yaw-a.heading))/.45+GESTURE_LENGTHS.drink+.6);
        }
        if(a.rest>2) { a.restX=a.x; a.restZ=a.z; a.restEnd=clock+a.rest; }
      }
      // The next aim is chosen at once, but this rest is still the one it came for: what it meets is kept.
      a.restFor=a.rest>0 && !detour ? a.intent : null;
      if(a.restFor==='desert') a.restFor=a.desertAction;
      if(a.restFor==='den' && (a.info.id==='spottedSalamander' || a.info.id==='crocSkink' || !wet && !a.nightActive && daylight<.3)) a.refuge=a.den;
      if(!detour) a.visit=null;
      destination(a); a.side=0; a.planIn=0;
      // The acid stalker watches its prey from there, to rush after it again as it jinks aside.
      if(rush) { a.rushWatch={ prey:rush, until:clock+1.6, yaw:a.heading }; a.rest=Math.max(a.rest,1.6); }
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
    }
    // Having stood listening to the end of its pause, an agouti often bolts into the undergrowth. Derived
    // from the clock and the phase, so the habitat's dice are left as they were.
    if(BOLTERS.has(a.info.id)) {
      if(a.gesture?.name==='listen') a.heardAt=clock;
      if(a.rest>0 && a.rest<=dt && !summoned && !a.maneuver && clock-(a.heardAt ?? -Infinity)<.6 && (clock*.53+a.phase)%1<.7) bolt(a);
    }
    a.rest=Math.max(0,a.rest-dt); a.planIn-=dt;
    // Alternate short searches and picking bouts even when the tank has no furniture.
    if(a.info.form==='shrimp' && !a.visit?.piece && !summoned && !a.maneuver && !a.rest && a.level<.015 && a.goalLevel<.025) {
      a.pickIn=(a.pickIn ?? 1+a.phase*.45)-dt;
      if(a.pickIn<=0) {
        a.pickIn=3+(clock+a.phase*2)%3;
        a.rest=1.5+(clock*.7+a.phase)%1.3;
        a.restFor='graze';
      }
    }
    // A cory on the bottom stops every few seconds to root in the gravel; never on its way up for air, nor
    // while it is risen over something.
    const rooter=ROOTERS[a.info.id];
    if(rooter && !a.maneuver && !summoned && !a.breathing && a.rest===0 && a.goalLevel<=a.homeLevel+.05 && a.level<=a.homeLevel+.05) {
      a.rootBout=(a.rootBout ?? lerp(rooter.bout[0],rooter.bout[1],a.phase/TAU))-dt;
      if(a.rootBout<=0) {
        a.rest=lerp(rooter.root[0],rooter.root[1],(clock*.61+a.phase*.9)%1);
        a.rootBout=lerp(rooter.bout[0],rooter.bout[1],(clock*.37+a.phase*1.3)%1);
        // Played as a free gesture, for a swimmer never counts as at rest; it is let go when the stop ends.
        a.gesturePending={ name:'root', free:true };
      }
    }
    // A stalker's dash is never broken off by one of its walking pauses: it stood where it sprang from.
    if(!a.maneuver && !summoned && !a.flies && !a.swims && !a.hops && a.rest===0 && a.intent!=='pounce') {
      a.bout-=dt;
      if(a.bout<=0) {
        const rhythm=WALK_RHYTHM[a.info.id], pauseDie=random(), boutDie=random();
        const pause=rhythm ? declaredRest(lerp(rhythm.pause[0],rhythm.pause[1],pauseDie),rhythm.pause[0],rhythm.pause[1])
          : (watchful.has(a.info.form)?1.5:.3)+pauseDie*(watchful.has(a.info.form)?2.4:1.1);
        // Just after a long rest it walks on instead of pausing again on the spot, and it never pauses on its
        // way down the flank of a rock (RAMPS), nor partway up the terrarium's wood (woodRamp), where a bark
        // scorpion stood for seconds reared against the end of a cork tube: the dice are drawn all the same.
        const climbing=a.climbLift>0 && a.climbTarget?.stage===2 && woodRamp(a,a.climbTarget.path);
        a.rest=clock<(a.restEnd ?? -Infinity)+1 || a.climbRamp>0 || climbing ? 0 : pause;
        a.bout=rhythm ? lerp(rhythm.bout[0],rhythm.bout[1],boutDie) : 4.0+boutDie*9;
        // Derived from the clock and the phase, so the habitat's dice are left as they were.
        if(rhythm?.listens && a.rest>0 && (clock*.37+a.phase)%1<rhythm.listens) a.gesturePending={ name:'listen' };
      }
    }
    // A dragonfly over open water dips to touch it with the tip of its abdomen, laying an egg, and rises
    // again; the touch leaves a ring on the water.
    if(wet && a.info.form==='dragonfly' && a.flies && !a.onSupport && !perch && !a.laying && a.intent!=='intercept'
      && clock>=(a.layAt ?? 10+a.phase*4)) {
      if(floorAt(a.x,a.z)<waterLevel-.15) {
        // Long enough to come down from its height at its climbing rate.
        a.layAt=clock+13+a.phase*3; a.layUntil=clock+clamp((a.base-waterLevel)/.45+2,3,12); a.laying=true;
      } else a.layAt=clock+1.5;
    }
    if(a.laying) {
      if(a.base+a.minY<waterLevel+.06) {
        onContact?.(a.x,waterLevel,a.z,a.scale);
        a.laying=false; a.goalLevel=a.homeLevel; a.levelTime=1.5;
      } else if(clock>a.layUntil || a.onSupport || floorAt(a.x,a.z)>=waterLevel-.1) a.laying=false;
      // Whatever it heads for meanwhile, it keeps coming down.
      else { a.goalLevel=waterLevel-a.minY+.015; a.levelTime=Math.max(a.levelTime,.3); }
    }
    // In the rain the fish of the open water rise towards the rings on the surface now and then.
    if(a.swims && !a.amphibious && !BOTTOM.has(a.info.id) && rain>.3 && clock>=(a.rainRiseAt ?? 6+a.phase*9)) {
      a.rainRiseAt=clock+11+a.phase*5; a.goalLevel=Math.max(a.homeLevel,.9+.07*a.phase/TAU); a.levelTime=2.2;
    }
    // A newt or a corydoras rises to the surface for air and goes down again in one smooth curve. It keeps
    // rising until its snout is at the surface, unless food or a fright sends it elsewhere or the way up stays
    // shut for long: a slow swimmer took longer to rise through the deep channel than it gave itself, or
    // stopped to graze on the way, and turned back more than a metre short of the air.
    // Having breathed it dives back down as briskly as it came up.
    // A turtle or a newt with its back out of the water breathes where it is, and its time for air starts again.
    if(a.swims && BREATHERS.has(a.info.id) && clock>=(a.breatheAt ?? 15+a.phase*6)) {
      a.breatheAt=clock+(AIR_BREAKS[a.info.id]?.every ?? 26)+a.phase*4;
      if(!a.amphibious || (a.immersion ?? 1)>.9) {
        a.goalLevel=1; a.levelTime=2.4; a.breathing='up'; a.breathBy=clock+12;
        if(a.info.id==='pandaCory' || a.info.id==='alpineNewt') a.rest=0;
      }
    }
    if(a.meal || clock<a.fleeUntil || clock>(a.breathBy ?? 0) || a.amphibious && (a.immersion ?? 1)<.5) a.breathing=false;
    // A newt holds its snout in the air a moment for its gulp, then turns down again: it turned at the
    // surface in the frame it touched it.
    const air=AIR_BREAKS[a.info.id];
    if(a.breathing==='up' && a.level>=.98 && (a.info.form==='newt' || air)) { a.breathing='gulp'; a.gulpUntil=clock+(air?.gulp ?? .7)+a.phase*.05; }
    if(a.breathing==='gulp') {
      if(clock>=a.gulpUntil) { a.breathing='down'; a.goalLevel=a.homeLevel; a.levelTime=0; }
      else { a.goalLevel=1; a.levelTime=Math.max(a.levelTime,.3); }
    } else if(a.breathing==='up') {
      if(a.level>=.98) { a.breathing='down'; a.goalLevel=a.homeLevel; a.levelTime=0; }
      else { a.goalLevel=1; a.levelTime=Math.max(a.levelTime,.3); }
    } else if(a.breathing==='down' && (a.level<=a.homeLevel+.05 || a.goalLevel>a.homeLevel+.05)) a.breathing=false;
    // Lying by its stone a loach (BED_RESTERS) stays down on the gravel.
    if(BED_RESTERS[a.info.id] && !a.breathing && a.rest>0 && a.restFor==='stone') { a.goalLevel=a.homeLevel; a.levelTime=0; }
    if(a.levelTime>0) a.levelTime-=dt;
    // A bottom dweller goes back down among the stones and stems as soon as there is room just ahead of it:
    // asking for open bottom a metre ahead, it stayed up in the open water after rising over a log.
    else if(Math.abs(a.goalLevel-a.homeLevel)<.05 || sceneryClear(a,a.heading,.9+a.radius,a.homeLevel)
      || BOTTOM.has(a.info.id) && sceneryClear(a,a.heading,.25+a.radius*.5,a.homeLevel)) a.goalLevel=a.homeLevel;
    // A bottom fish risen high over something comes down to a stone's height over the bottom as soon as
    // that is clear just ahead, before the bottom itself is: it held the higher level over a stony bed,
    // its belly 70 cm up, for up to a quarter of a minute.
    else {
      if(BOTTOM.has(a.info.id) && !a.amphibious) {
        const column=Math.max(.3,baseHeight(a,a.floor,1)-baseHeight(a,a.floor,0)), low=.3/column;
        if(a.goalLevel>low+.03 && sceneryClear(a,a.heading,.25+a.radius*.5,low)) a.goalLevel=low;
      }
      a.levelTime=.5;
    }
    if(a.maneuver && (a.escapeTime<=0 || distance<.10)) {
      a.maneuver=0; a.reversing=false; a.planIn=0;
      destination(a);
    }
    let moving=a.rest<=0 && distance>(a.climbTarget ? .02 : .13);
    // Into the den: the last stretch passes inside the furniture, which hides the animal while it rests.
    // A crevice sleeper slips in under a wide slab at whichever edge it comes to: from across the stone it
    // never came within 1.4 m of the middle, and walked round and round it.
    const crevice=CREVICE_SLEEPERS.has(a.info.id);
    if(a.intent==='den' && a.den && (distance<1.4 || (crevice || a.den.name==='mudHollow' || !wet && daylight<.3 && !a.nightActive) && besidePiece(a,a.den,a.radius+.3))) {
      a.ghostUntil=Math.max(a.ghostUntil,clock+.4); a.ghostReason='den';
      // It goes in pressed flat, head low and stretched out, legs sprawled, and stays so while it sleeps.
      if(crevice) a.gesturePending={ name:'wedge', free:true };
    } else if(crevice && a.rest>0 && a.restFor==='den') a.gesturePending={ name:'wedge', free:true };
    if(a.intent==='climb' && a.climbTarget?.stage===2) { a.ghostUntil=Math.max(a.ghostUntil,clock+.4); a.ghostReason='climb'; }
    const escaping=a.maneuver!==0;
    if(escaping) a.escapeTime=Math.max(0,a.escapeTime-dt);
    // A stalker's dash at the spot short of its prey.
    const dashing=a.intent==='pounce' && clock<(a.dashUntil ?? 0);
    population.near(a.x,a.z,a.radius+largest+2.6,a,neighbors);
    // A wagtail walks, so like a walker it steers clear of a body it overlaps and gets up off one.
    const away=!a.onSupport && (!a.hops || STEPPERS[a.info.id]) ? overlapped(a) : null;
    let threat=null;
    if(!a.onSupport && !summoned && clock>=(a.yieldAt ?? 0)) {
      a.yieldAt=clock+.18+.06*a.depth;
      threat=oncoming(a,moving && a.rest<=0);
      if(threat) { a.evadeX=threat.x; a.evadeZ=threat.y; a.evadeU=threat.z; a.evadeUntil=clock+.45; }
    } else if(clock<(a.evadeUntil ?? 0)) threat=evasion.set(a.evadeX,a.evadeZ,a.evadeU);
    if(threat && !away && (a.rest>0 || !moving) && !summoned && !a.maneuver && a.climbTarget?.stage!==2) {
      // Sitting in the path of a larger animal: get up and step out of its way.
      const out=Math.atan2(threat.y,threat.x), reach=.75+a.radius*.8;
      for(const turn of [0,.5,-.5,1,-1]) {
        const p=inBounds(a,a.x+Math.cos(out+turn)*reach,a.z+Math.sin(out+turn)*reach);
        const base=baseHeight(a,floorAt(p.x,p.y)), yaw=Math.atan2(a.z-p.y,p.x-a.x);
        if(Math.hypot(p.x-a.x,p.y-a.z)<.45 || !obstacleFree(a,a.x,a.z,a.base,p.x,p.y,base,yaw)) continue;
        a.goalX=p.x; a.goalZ=p.y; a.rest=0; a.intent='give-way'; a.thinkAt=Math.max(a.thinkAt,clock+1.4); a.planIn=0;
        dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz); moving=distance>.13;
        break;
      }
    }
    // Watching the prey it has pulled up on, the acid stalker stays put over it, the prey jinking away.
    if(away && (a.rest>0 || !moving) && !summoned && !a.rushWatch) {
      // Resting on top of another animal: get up and walk clear of it, far enough to count as moving.
      // Walk off along the way out; where the edge of the habitat cuts that short, turn aside or go elsewhere.
      const length=Math.max(.05,Math.hypot(away.x,away.y)), out=Math.atan2(away.y,away.x);
      let gx=a.x, gz=a.z;
      for(const turn of [0,.8,-.8,1.6,-1.6,2.6,-2.6]) {
        const reach=Math.max(.9,(a.radius+.6)/length*length);
        const clear=inBounds(a,a.x+Math.cos(out+turn)*reach,a.z+Math.sin(out+turn)*reach);
        gx=clear.x; gz=clear.y;
        if(Math.hypot(gx-a.x,gz-a.z)>.6) break;
      }
      a.rest=0;
      // Walking clear, it gives up the climb it was on its way to.
      if(Math.hypot(gx-a.x,gz-a.z)>.6) { if(a.climbTarget) dropClimb(a); a.goalX=gx; a.goalZ=gz; }
      else destination(a);
      dx=a.goalX-a.x; dz=a.goalZ-a.z; distance=Math.hypot(dx,dz);
      moving=distance>.13;
    }
    if((moving || away) && !escaping && (a.planIn<=0 || away)) {
      // Bend the course off any animal it has brushed into, and out of the way of one coming; a dashing
      // stalker runs on through, its prey under its nose too, instead of veering off its spot.
      let gx=dx/Math.max(distance,1e-4), gz=dz/Math.max(distance,1e-4);
      if(away && !dashing) { gx+=away.x*2; gz+=away.y*2; }
      if(threat && !dashing) { gx=gx*(1-threat.z)+threat.x*1.7*threat.z; gz=gz*(1-threat.z)+threat.y*1.7*threat.z; }
      const running=(summoned && clock<a.fleeUntil) || (a.intent==='escape' && clock<a.thinkAt);
      const weave=ZIGZAG.has(a.info.id) && running || a.info.id==='agouti' && (running || a.intent==='bolt') ?
        .55*Math.sin(clock*4.4+a.phase*2) : 0;
      const bearing=Math.atan2(-gz,gx)+weave;
      const direct=ecology && a.swims && !summoned ? deflectFromCascade(a,bearing,ecology.cascade,.32+.68*a.level) : bearing;
      // Passing through scenery, an animal heads for its destination and still steers round other residents.
      // A stalker's dash runs straight at the spot it sprang for, whose way was clear of scenery when it
      // sprang: swerving round the residents there, it ran past the spot and circled it. Should rock come
      // across its way after all, the dash ends there and it pulls up.
      const straight=dashing && sceneryClear(a,direct,lookAhead(a,distance));
      if(dashing && !straight) a.dashUntil=clock;
      const next=straight ? direct : dashing ? a.course
        : clock<a.ghostUntil ? animalCourse(a,direct,distance) : selectCourse(a,direct,distance);
      a.hasCourse=true;
      if(next!==null) a.course=next;
      // Only other residents in the way: they never hold a step up, so go on without passing through rock.
      else if(sceneryClear(a,direct,lookAhead(a,distance))) a.course=direct;
      else if(clock>=a.ghostUntil) {
        // Rock across the way: pick a way round or out of it, and pass through only when there is none.
        if(!a.flies && !a.swims && clock>=(a.recoverAt ?? 0)) { a.recoverAt=clock+1.5; recoverCourse(a); }
        if(!a.maneuver) { a.course=direct; a.ghostUntil=clock+1; a.ghostReason='nocourse'; }
      }
      a.planIn=.14+.038*Math.cos(a.phase);
    }
    const rainPace=a.info.id==='fireSalamander' || a.info.id==='bumblebeeDart' ? 1+.68*rain : 1;
    const activity=lerp(.63,1,a.nightActive?1-day:day)*rainPace, fleeing=summoned && clock<a.fleeUntil;
    const cruise=a.gait[0]*a.pace*activity*(summoned?(fleeing?2.5:1.32):smart() && a.intent==='retreat' && clock<a.noticeAt?1.40:1)*(a.amphibious ? amphibiousPace(a) : 1)
      // A stalker's dash, and the prey's run from it.
      *(a.intent==='pounce' && clock<(a.dashUntil ?? 0) ? 2.6 : a.intent==='escape' && clock<a.thinkAt ? 1.7
        : a.intent==='bolt' && clock<(a.dashUntil ?? 0) ? 2 : (a.intent==='intercept' || a.intent==='shallows' || a.intent==='chase') && clock<a.thinkAt ? 1.65 : 1)
      // A gerbil noses along slowly between its stops and dashes the last stretch (SCAMPERS).
      *(summoned || escaping ? 1 : scamper(a));
    // Towards the end of a pause on the ground it turns to where it will go next, so it sets off facing
    // its way instead of stopping, turning and starting again.
    // A braced stalker holds still, its feet where they are, aimed at its prey and not at its old way.
    const restTurn=!moving && a.rest>0 && a.rest<.9 && !a.flies && !a.swims && !a.hops && distance>.5 && !a.brace;
    // Pulled up, the acid stalker whirls round after its prey as it jinks aside, rather than towards its way.
    const watched=!moving && !escaping ? a.rushWatch?.prey ?? a.guardTarget : null;
    // At the water the tapir first turns square to it, slowly, and only then lowers its head to drink.
    if(a.drinking && (a.rest<=0 || summoned || escaping)) {
      // Done, its head still in over the rim, it turns away from the water clear of the basin.
      if(a.drinking.started) { a.ghostUntil=Math.max(a.ghostUntil,clock+1.5); a.ghostReason='reach'; }
      else a.nextGesture=clock+2;
      a.drinking=null;
    }
    // It lowers its head once nearly square to the water, and squares up the rest of the way as it does.
    const drinkTurn=Boolean(a.drinking) && !moving;
    // Its head in over the rim, it steps in and turns without the basin's box in the sweeps holding it up.
    if(drinkTurn || a.drinkFrom?.stage===2) { a.ghostUntil=Math.max(a.ghostUntil,clock+.2); a.ghostReason='reach'; }
    if(drinkTurn && !a.drinking.started && Math.abs(wrap(a.drinking.yaw-a.heading))<.2) { a.drinking.started=true; a.gesturePending={ name:'drink' }; }
    // Having fed, a hermit backs out of the flower still facing it, and only then turns to go.
    // A startled Amano uses the same backwards stroke, even while answering the touch.
    const back=a.backOff, backing=Boolean(back) && (!summoned || back.tailFlip) && !escaping && a.rest<=0 && clock<(back.start ??= clock)+back.time;
    if(back && !backing && a.rest<=0) a.backOff=null;
    a.reversing=backing;
    // How far through backing out it is, 0 to 1.
    const backed=backing ? (clock-back.start)/back.time : 0;
    if(a.pickYaw!==undefined && (!a.rest || summoned || escaping || a.restFor!=='haunt')) a.pickYaw=undefined;
    const facingRival=displaying && a.intent==='display' && distance<2.45 && !escaping && !backing && !away;
    const angle=escaping ? wrap(a.escapeYaw-a.heading) : backing ? 0 : facingRival ? wrap(Math.atan2(-dz,dx)-a.heading) : moving && a.hasCourse ? wrap(a.course-a.heading)
      : a.pickYaw!==undefined ? .55*wrap(a.pickYaw-a.heading)
      : watched ? wrap(Math.atan2(a.z-watched.z,watched.x-a.x)-a.heading)
      : restTurn ? .5*clamp(wrap(Math.atan2(-dz,dx)-a.heading),-1,1) : drinkTurn ? .4*clamp(wrap(a.drinking.yaw-a.heading),-1,1) : 0;
    // A snake cannot pivot on the spot: it turns along an arc no tighter than about a third of its length,
    // so its body can follow the curve; it keeps going while it turns instead of slowing right down.
    const slithers=a.info.movement==='slither';
    // A vivarium snail glides on round its turns too, as slowly as it creeps, instead of pivoting on the spot.
    const arcs=slithers || CREEP_OFF.has(a.info.id);
    // With a rock or another animal close ahead it coils round sharply.
    // It counts as held up after 0.3 s of little progress, but not while it crawls on at more than half
    // its pace: a long, slow serpent takes longer than that to cover the stretch of progress the check
    // asks for, and coiled round every second or so on its way.
    const pressed=clock<(a.brakeUntil ?? 0) || clock<a.ghostUntil
      || a.stuck>.3 && !(slithers && a.velocity>.5*cruise);
    const turnLimit=(arcs ? Math.max(pressed ? 1.1 : .12,a.velocity/(.7*a.halfX*(SNAKE_ARC[a.info.id] ?? 1))) : a.info.form==='tortoise' ? TORTOISE_TURN[a.info.id] ?? 1.5 : 2.35)*(fleeing?1.9:1);
    const turnResponse=a.info.form==='orb' || a.info.form==='grazer' ? 1.65 : 3.2;
    const idealTurn=clamp(turnResponse*angle,-turnLimit,turnLimit);
    a.turnRate=limitedTurn(a.turnRate,angle,{response:turnResponse,maxRate:turnLimit,
      maxAccel:(a.flies?5.5:6.4)*(fleeing?2.2:1)},dt);
    // A sail on the alien planet turns by banking first.
    if(habitat==='alien') a.turnRate=alienTurnRate(a,idealTurn,dt);
    // Hoppers keep turning gently in the air, so a turn is spread over the hops.
    // On the alien planet some walkers turn only while a tripod is planted, in steps.
    const yaw=a.hops && a.jumpPhase<1 ? a.heading+a.turnRate*dt*.6 : a.heading+a.turnRate*dt*(habitat==='alien' ? alienTurnShare(a) : 1);
    // Walkers slow right down to turn; fliers bank through the turn and keep some airspeed.
    // The slow desert iguana carries its long tail around a bend on short steps,
    // including the turn away from a basking site at the back of the cove.
    // The banded snail keeps crawling through a turn like the other snails,
    // but still needs to steer tightly along its narrow strip of dry bank.
    const turnBrake=a.flies && a.info.movement!=='hover' ? clamp(.42+.58*Math.cos(angle),.38,1)
      : arcs || a.info.id==='bandedSnail' ? clamp(.62+.38*Math.cos(angle),.62,1) : clamp((Math.cos(angle)+.07)/.89,a.info.id==='desertIguana'?.36:.2,1);
    let target=moving && a.hasCourse ? (cruising ? cruise*(.38+.62*turnBrake) : Math.min(cruise,Math.max(0,distance-(a.climbTarget ? .03 : .12))*1.7)*turnBrake) : 0;
    // A dash keeps its pace until the stalker must brake to pull up on its spot, then brakes hard, as a cat
    // ends its rush, instead of slowing all through the last metre; it stops there rather than run past.
    if(dashing && target>0) target=Math.min(cruise,Math.sqrt(1.6*(1.04+cruise*1.40)*(habitat==='alien' ? alienBrake(a) : 1)*Math.max(0,distance-.2)))*turnBrake;
    if(a.info.form==='orb') target*=.70+.64*Math.max(0,Math.cos(a.beat-.48));
    // The light follows a shallow dip, then a short, steeper rise. Brake only on the
    // upward hook, keeping the normal collision and vertical speed limits in force.
    if(a.info.id==='wetlandFirefly') {
      const cycle=(clock+a.phase)%(3.6+.12*a.phase);
      const flash=THREE.MathUtils.smoothstep(cycle,.15,.46)*(1-THREE.MathUtils.smoothstep(cycle,1.05,1.42));
      a.lantern=flash;
      if(!perch && !summoned && !escaping && a.intent!=='escape') {
        const hook=THREE.MathUtils.smoothstep(cycle,.55,1.36);
        const down=THREE.MathUtils.smoothstep(cycle,0,.52);
        a.goalLevel=a.homeLevel+.36-.42*down+.65*hook-.23*THREE.MathUtils.smoothstep(cycle,1.55,3.55);
        target*=1-.69*hook*(1-THREE.MathUtils.smoothstep(cycle,1.4,1.9));
      }
    }
    // A loach darts from stone to stone, quicker than it swims, and pulls up short beside the next.
    if(bedRest && target>0) target=Math.min(cruise*bedRest.dash,Math.max(0,distance-.12)*1.7)*turnBrake;
    // A schooling fish keeps its leader's speed, quicker while its slot is ahead of it, slower while behind.
    const lead=a.intent==='school' && !summoned ? a.schoolLead : null;
    if(target>0 && lead?.visible) {
      const sx=lead.x-a.slotBack*lead.cos+a.slotAcross*lead.sin, sz=lead.z+a.slotBack*lead.sin+a.slotAcross*lead.cos;
      // How far its slot is ahead of it along the leader's way, and how far to one side: facing away from it,
      // it still knows itself behind.
      const along=(sx-a.x)*lead.cos-(sz-a.z)*lead.sin, across=Math.abs((sx-a.x)*lead.sin+(sz-a.z)*lead.cos);
      target=clamp(lead.velocity+SCHOOLS[a.info.id].catchUp*(along+.5*across),.15*cruise,1.8*cruise)*(.55+.45*turnBrake);
    }
    // Coming to a flower, a hummingbird slows so as to reach the flower's height as it gets there, instead
    // of arriving above it and sinking straight down.
    if(perch && a.support?.piece==='springBowl' && distance<3)
      target=Math.min(target,distance*.68/Math.max(.4,Math.abs(a.level-a.goalLevel)));
    if(sipping && clock<a.sipBy) target=Math.min(target,distance*.62/Math.max(.05,Math.abs(a.level-a.goalLevel)));
    // An alien walker's own pace: slower while it searches the ground or stalks, halting while it places a foot.
    if(habitat==='alien') target*=alienPace(a,clock,turnBrake);
    if(!summoned && a.info.id==='duskStrider') target*=.68+3.3*day*(1-day);
    if(!summoned && a.info.id==='sunSail') target*=.62+.38*day;
    // While escaping, the body turns towards the way out and only then walks it at full pace.
    let travelYaw=escaping && Math.abs(angle)>.9 ? a.escapeYaw : backing ? a.heading+Math.PI : yaw;
    // An alien orb's momentum carries it along its old way while it turns.
    if(habitat==='alien') travelYaw=alienTravel(a,travelYaw,dt);
    // An alien walker that sets its feet precisely slows as each foot comes down on its way out too.
    if(escaping) target=Math.min(.55,cruise*.85,Math.max(.05,distance)*1.7)*(.3+.7*Math.max(0,Math.cos(angle)))*(habitat==='alien' ? alienPlacing(a) : 1);
    const brakeReach=.16+a.velocity*.37+a.velocity*a.velocity/(2.4+cruise);
    // A dashing stalker brakes only to pull up on its spot, short of its prey: easing off for the prey
    // ahead of it, or what lay beyond the spot, it crept the last half metre.
    if(!escaping && !dashing && target>0 && a.velocity>.09 && clock>=a.ghostUntil && !permits(a,travelYaw,brakeReach,.095,a.level,.34,true,yaw)) {
      // Ease off for what lies ahead and turn, but never come to a standstill: the nearer it is, the
      // slower. The braking holds for a moment, so the pace does not pulse as the obstacle drops in and
      // out of the check.
      const least=a.flies && a.hasCourse && permits(a,a.course,.16+a.velocity*.3,.075) ? .5 : .28;
      let room=0;
      for(const share of [.66,.33]) if(permits(a,travelYaw,brakeReach*share,.095,a.level,.34,true,yaw)) { room=share; break; }
      a.brakeTo=least+(1-least)*room*.8;
      a.brakeUntil=clock+.45;
    }
    if(!escaping && !dashing && target>0 && clock<(a.brakeUntil ?? 0)) target=Math.min(target,cruise*a.brakeTo);
    // Clear of the bottom a paddle-tail newt swims by pushes of its broad tail and coasts between them: a
    // push quickens it, and through the glide it slows on with its tail held straight behind it.
    const glider=TAIL_GLIDERS[a.info.id];
    // A darting fish (DARTERS) swims the same way all the time it swims, in quick bursts and glides.
    if(displaying && moving && a.hasCourse && !escaping && !backing && !away) {
      // The rainbowfish brakes before the nose of its rival, fanning its pectorals.
      target=(facingRival ? clamp(distance-1.95,.09,cruise) : Math.min(1.05,distance*1.6))*turnBrake;
    }
    const darter=a.swims && !summoned && !displaying ? DARTERS[a.info.id] : null, strokes=glider ?? darter;
    // Easing past something in its way, it swims on with small strokes rather than coasting to a standstill.
    if(strokes && (darter || (a.paddle ?? 0)>.5) && target>0 && !fleeing && !a.breathing && clock>=(a.brakeUntil ?? 0)) {
      // A sharp turn takes a push of the tail: it does not coast round it, almost at a standstill.
      if(a.gliding && Math.abs(angle)>1) a.strokeLeft=0;
      a.strokeLeft=(a.strokeLeft ?? 0)-dt;
      if(a.strokeLeft<=0) {
        a.gliding=!a.gliding;
        a.strokeLeft=a.gliding ? lerp(strokes.glide[0],strokes.glide[1],(clock*.43+a.phase*.7)%1)*(darter && a.intent==='shoal' ? darter.rejoin : 1) : strokes.push;
      }
      target*=a.gliding ? strokes.coast : strokes.drive;
    } else {
      a.gliding=false;
      // A darting fish held up (easing past something) ends the glide it was in, and picks up again with a
      // fresh one: the glide's time left over ran on as strokes, a dash of seconds at its full drive.
      if(darter) a.strokeLeft=0;
    }
    // Coming to a stop clear of the bottom it brakes: it swings its legs out and forward against the water
    // (the pose reads a.brake) and stops sooner than by coasting, then lays them back again as it hangs. It
    // brakes when it is told to stop in the middle of a push, and when the glide it is in would carry it
    // past where it is going.
    let slowing=1;
    if(glider) {
      const drag=(1.04+cruise*1.40)*glider.drag;
      const overshoots=a.gliding && moving && distance-.13<a.velocity*a.velocity/(2*drag);
      const braking=(a.paddle ?? 0)>.5 && !fleeing && !a.breathing && a.velocity>.06 && (overshoots || !a.gliding && target<a.velocity*.4);
      a.brake=approach(a.brake ?? 0,braking ? 1 : 0,dt*(braking ? glider.brakeIn : glider.brakeOut));
      // Through a glide only the water slows it, more gently than it brakes.
      slowing=braking ? 1+glider.stop*a.brake : a.gliding ? glider.drag : 1;
    } else if(darter && a.gliding) slowing=darter.drag;
    // A darting fish springs into each burst of strokes.
    const kick=darter && !a.gliding ? darter.kick : 1;
    // Some alien walkers brake more gently than the rest.
    const urgency=fleeing ? 3 : 1;
    // Keep a short walking stride when braking into a tight turn. Respect the
    // approach to the goal, the hop cycle and the pace of slower species.
    // Preserve the paddletail's unpowered glide between strokes.
    const shortStride=(wet && !glider) || habitat==='alien' || habitat==='vivarium';
    if(shortStride && !a.hops && target>0 && distance>.27) target=Math.max(target,Math.min(.075,cruise*.6));
    let speed=easedSpeed(a.velocity,target,{accel:(.66+cruise*.83)*kick*urgency,
      brake:(1.04+cruise*1.40)*(habitat==='alien' ? alienBrake(a) : 1)*slowing*urgency},dt);
    // It hesitates only walking on its way: a turn, an arrival or a way out of a corner goes as it would.
    if(!a.hops && !escaping && Math.abs(angle)<.5 && target>cruise*.6) speed=Math.max(Math.min(speed,.05),speed*hesitation(a));
    // Backing out of a flower: smoothly from a hover to a hover, over the distance it backs off.
    if(backing) speed=back.back/back.time*Math.PI/2*Math.sin(Math.PI*backed);
    if(a.hops) {
      a.jumpWait=Math.max(0,a.jumpWait-dt);
      // A cricket on the ground loads its hind legs while it means to go on and lets them go if it stays;
      // its crouch is the deeper of that and the sinking into its last landing. Going on, it stays down from
      // the landing into the next jump; staying, it comes up again no faster than it went down.
      const loads=a.style===LOADER;
      if(loads && a.jumpPhase===1) {
        const going=target>.02, since=(a.sinceLanding=(a.sinceLanding ?? LOADER_LANDING)+dt)/LOADER_LANDING;
        a.oldCrouch=a.crouch ?? 0;
        a.loadingJump=going && (a.load ?? 0)<1;
        a.load=going ? Math.min(1,(a.load ?? 0)+dt/LOADING) : Math.max(0,(a.load ?? 0)-dt*3);
        const sink=Math.sin(Math.PI*clamp(going ? Math.min(since,.5) : since,0,1));
        a.crouch=Math.max(a.load,sink,going ? 0 : a.oldCrouch-dt*4);
      }
      if(a.jumpPhase===1 && !a.jumpWait && target>.02 && (!loads || a.load>=1)) {
        if(loads) a.load=0;
        // Facing well away from its way, a hopper turns in a short hop to that side instead of on the spot.
        const misaligned=Math.abs(angle)>=.78;
        const aim=misaligned ? a.heading+Math.sign(angle)*.75 : travelYaw;
        const launch=Math.min(target*1.75, distance/a.flightTime)*(misaligned ? .5 : 1)*(HOP_RHYTHM[a.info.id]?.length ?? 1);
        // A wagtail looks as far ahead before each step as before a hop, so it keeps clear of another bird
        // instead of stepping up close to it a few centimetres at a time.
        const look=a.hopTime ?? a.flightTime;
        // A hopper held up jumps on regardless, passing over or through what stood in its way.
        let launchYaw=null;
        for(const offset of [0,.42,-.42,.8,-.8]) {
          const candidate=aim+offset;
          if(clock<a.ghostUntil || permits(a,candidate,launch*look,escaping?.021:.04,a.level,escaping?0:.20,true,yaw+offset)) {
            launchYaw=candidate; break;
          }
        }
        // Nothing clear at full length: a shorter hop to either side, and failing that a hop on through.
        let length=launch;
        for(const offset of [0,.6,-.6,1.2,-1.2,1.7,-1.7]) {
          if(launchYaw!==null) break;
          const candidate=aim+offset;
          if(permits(a,candidate,launch*.5*look,.03,a.level,.12,true,yaw+offset)) { launchYaw=candidate; length=launch*.5; }
        }
        // Hopping on through: along the course to the goal, which always lies inside the habitat, never into its edge.
        if(launchYaw===null) {
          launchYaw=a.hasCourse ? a.course : aim;
          const reach=locate(a,launchYaw,length*a.flightTime);
          if(Math.hypot(reach.x-a.x,reach.y-a.z)<length*a.flightTime*.5) { destination(a); a.planIn=0; launchYaw=Math.atan2(a.z-a.goalZ,a.goalX-a.x); }
          a.ghostUntil=Math.max(a.ghostUntil,clock+a.flightTime+.25); a.ghostReason='hop';
        }
        a.launchYaw=launchYaw;
        a.launchSpeed=length; a.jumpPhase=0;
        // A landing cut short by the next hop is finished at once, so each flight starts its cycle afresh; a
        // cricket's flight starts its cycle afresh too, whatever moved its beat on the ground.
        if(a.style===LANDER || loads) a.beat=Math.ceil(a.beat/TAU-1e-6)*TAU;
        // An alien hopper sets the height and length of this leap.
        if(habitat==='alien') alienLaunch(a);
        // A ground bird hops about and every few hops takes a short, low flight with its wings open. A
        // wagtail's flight lasts as long as another's (2.6 of an ordinary hop), and comes after as many runs.
        a.flightScale=1; a.leapArc=null;
        const stepper=STEPPERS[a.info.id], flight=2.6*(a.hopTime ?? a.flightTime)/a.flightTime;
        if(a.info.group==='birds' && (a.hopsOnFoot=(a.hopsOnFoot ?? 0)+1)>=(4+Math.floor(a.phase)%3)*(stepper?.flights ?? 1)) {
          const far=locate(a,launchYaw,length*a.flightTime*flight);
          if(allowedPlace(a,far.x,far.y)) { a.flightScale=flight; a.hopsOnFoot=0; a.ghostUntil=Math.max(a.ghostUntil,clock+a.flightTime*flight); a.ghostReason='flight'; }
        }
        // How far this step carries it, in its own units, for the feet the pose sets down in turn.
        if(stepper && a.flightScale===1) a.stepLength=length*a.flightTime/a.scale;
      }
      const oldPhase=a.jumpPhase;
      if(oldPhase<1) travelYaw=a.launchYaw;
      const airborne=a.flightTime*(a.flightScale ?? 1);
      a.jumpPhase=Math.min(1,oldPhase+dt/airborne);
      // In the water a kick of the hind legs drives the frog on at once, and it glides to a stop as they
      // draw up again: most of the way goes in the first part of the kick, not at an even pace.
      const kick=a.leapArc ? 0 : a.surfaceSwimmer ? a.paddle ?? 0 : 0, along=(u)=>lerp(u,1-(1-u)**1.6,kick);
      speed=a.launchSpeed*(along(a.jumpPhase)-along(oldPhase))*airborne/dt;
      if(a.leapArc) a.beat=a.leapArc.beat+TAU*leapCycle(a.leapArc,a.jumpPhase);
      else a.beat+=TAU*(a.jumpPhase-oldPhase)*((a.flightScale ?? 1)>1 ? 7 : a.style===LANDER ? LANDING_SHARE : 1);
      if(a.style===LANDER) {
        // On the ground the rest of the cycle is the landing; how far into it, for the dip of the body.
        const end=Math.ceil(a.beat/TAU-1e-6)*TAU;
        if(a.jumpPhase===1) a.beat=Math.min(end,a.beat+TAU*(1-LANDING_SHARE)*dt/LANDING);
        a.landing=a.jumpPhase===1 ? 1-(end-a.beat)/(TAU*(1-LANDING_SHARE)) : 0;
      }
      // The wings open for the short flight and fold again on landing.
      if(a.info.group==='birds') a.fold=approach(a.fold,(a.flightScale ?? 1)>1 && a.jumpPhase<.92 ? 0 : 1,dt*6);
      if(oldPhase<1 && a.jumpPhase===1) {
        // A wagtail's steps follow one another with no wait between them.
        a.jumpWait=STEPPERS[a.info.id] ? 0 : (a.info.form==='toad'?.52:.16)+.28*a.depth;
        // A wagtail passing through a tight spot (or another bird) walks on out of it without stopping.
        const stop=HOP_RHYTHM[a.info.id] && !(STEPPERS[a.info.id] && clock<a.ghostUntil) ? runStop(a) : 0;
        // A stop it chose is no sign of being stuck.
        if(stop) { a.jumpWait=stop; a.hopStopUntil=clock+stop; }
        // An alien hopper takes the time its landing and its next crouch need.
        if(habitat==='alien') alienLanding(a);
        // How long this wait between hops is, for the pose that sinks and rises over it.
        a.jumpWaitFrom=a.jumpWait;
        if(a.surfaceSwimmer && floorAt(a.x,a.z)<waterLevel-.05 && (a.flightScale ?? 1)>1) {
          onContact?.(a.x,waterLevel,a.z,a.scale);
          if(a.leapArc?.bank) {
            a.splashAt=clock;
            if(a.info.id==='marshFrog') { a.rest=3; a.gesturePending={name:'call',free:true}; }
          }
        }
        a.flightScale=1;
        a.landed=true;
        if(loads) { a.sinceLanding=0; a.crouch=a.oldCrouch=0; }
        // Down from a leap, whatever its arc ends short of the water or the ground under it is let go gently.
        if(a.leapArc) { a.climbOffset=a.leapArc.to-a.base; a.leapArc=null; }
      }
    }
    // Caught just outside the side of the view (the view narrows towards the front): drift back in at once.
    if(!a.swims && Math.abs(a.x)>visibleWidth(a.z)*.951) {
      a.x-=Math.sign(a.x)*Math.min(Math.abs(a.x)-visibleWidth(a.z)*.945,Math.max(.03,a.gait[0]*.6)*dt);
      population.place(a);
    }
    // Pressed against the front or back of the habitat, it eases off that limit, where steering cannot work.
    const backHere=backAt(a,a.x);
    // A walker pushing into the front boundary can cancel the inward correction
    // every step, particularly when sidewinding. Follow the edge until it turns in.
    // Preserve a hop's landing spot and the narrower lanes of the wet habitat.
    // A long swimmer can cross the same boundary every other step while its
    // head is still pointing out. Follow the bank on the way back into view.
    if(wet && slithers && clock<(a.edgeReplan ?? 0) && Math.abs(a.x)>.9*visibleWidth(a.z) && a.x*Math.cos(travelYaw)>0)
      travelYaw=Math.sign(Math.sin(travelYaw) || 1)*(Math.PI/2+.24*Math.sign(a.x));
    const alongFront=a.sidewinding || (habitat==='terrarium' && !a.flies && !a.hops && speed>0);
    if(alongFront && a.z>6.55 && Math.sin(travelYaw)<0) {
      travelYaw=Math.cos(travelYaw)<0 ? Math.PI-.15 : .15;
    }
    if((!wet || a.flies) && !a.onSupport && (a.z>6.55 || a.z<backHere+.25)) {
      const target=a.z>6.55 ? 6.45 : backHere+.35;
      a.z+=clamp(target-a.z,-Math.max(.03,a.gait[0]*.5)*dt,Math.max(.03,a.gait[0]*.5)*dt);
      population.place(a);
    }
    let p=locate(a,travelYaw,speed*dt);
    // Facing out of its lane or the habitat's edge, an animal follows the edge towards its goal while it
    // turns, instead of treading on the spot against the boundary.
    if(speed>.015 && a.hasCourse && !a.hops && Math.hypot(p.x-a.x,p.y-a.z)<speed*dt*.5) {
      travelYaw=a.course;
      p=locate(a,travelYaw,speed*dt);
      // Its course points out of the lane too, say into deep water at the shore: walk along the lane.
      if(wet && !a.flies && Math.hypot(p.x-a.x,p.y-a.z)<speed*dt*.5) {
        const along=Math.sign(Math.cos(travelYaw)) || Math.sign(a.goalX-a.x) || 1, sx=a.x+along*speed*dt;
        p=where.set(sx,lane(a,sx,a.z));
        // It turns to walk along the edge instead of sliding sideways while facing out.
        travelYaw=Math.atan2(a.z-p.y,p.x-a.x); a.course=travelYaw;
      }
    }
    const nx=p.x,nz=p.y;
    // Following a diagonal riverbank must not amplify a step or shift a resident to a far edge.
    const length=Math.hypot(nx-a.x,nz-a.z),fraction=length>speed*dt && length>0 ? speed*dt/length : 1;
    let x=lerp(a.x,nx,fraction),z=lerp(a.z,nz,fraction);
    let floor=floorAt(x,z);
    // Birds and swimmers gain or lose height on an incline while moving forward; only hovering
    // insects, hummingbirds and the alien orbs can rise or sink almost straight in place.
    const hovering=a.info.movement==='hover';
    // Rising for air, a swimmer goes up briskly whatever its pace along.
    const climb=a.flies ? (hovering ? .62 : Math.max(.16,speed*.62)) : Math.max(a.breathing ? .3 : .1,speed*.5);
    // A stoop or an egg-laying dip wins over any other height the flier was given on the way.
    if(planet && a.flies && !summoned && !perch && !a.maneuver) planet.fly(a,clock,day);
    if(a.stoop && clock<=a.stoop.until) a.goalLevel=a.stoop.level;
    if(a.laying) a.goalLevel=waterLevel-a.minY+.015;
    // An alien orb climbs in pulses of its bell.
    const nextLevel=approach(a.level,a.goalLevel,dt*Math.min(a.flies?.75:.43,climb)*(habitat==='alien' ? alienClimbShare(a) : 1));
    let level=nextLevel;
    let base=baseHeight(a,floor,level), acceptedYaw=yaw;
    let allowed=canAdvance(a,x,z,base,yaw);
    // Tried before turning on the spot: at the side of the view an animal moves back in rather than spin in place.
    if(!allowed && a.hasCourse && !allowedPlace(a,nx,nz)) {
      // At the side of the view: step along its course back into the habitat while the body turns.
      // The step keeps at least a share of cruising pace, so a slow turn never leaves it treading on the spot.
      const back=locate(a,a.course,Math.max(speed,a.gait[0]*.45)*dt);
      const bx=back.x, bz=back.y, bFloor=floorAt(bx,bz), bBase=baseHeight(a,bFloor,a.level);
      if(canAdvance(a,bx,bz,bBase,yaw)) {
        x=bx; z=bz; floor=bFloor; level=a.level; base=bBase; acceptedYaw=yaw; allowed=true;
      } else {
        // Still against the side: step straight back into view, which is always open. At the water's
        // edge, step up the bank instead, where the water is shallower.
        const pace=Math.max(speed,a.gait[0]*.3)*dt, atSide=Math.abs(a.x)>visibleWidth(a.z)*.9;
        const ix=atSide || !wet ? a.x-Math.sign(a.x)*pace : a.x, iz=atSide || !wet ? a.z : a.z-pace;
        const iFloor=floorAt(ix,iz), iBase=baseHeight(a,iFloor,a.level);
        if(allowedPlace(a,ix,iz)) { x=ix; z=iz; floor=iFloor; level=a.level; base=iBase; acceptedYaw=yaw; allowed=true; a.ghostUntil=Math.max(a.ghostUntil,clock+.3); a.ghostReason='edge'; }
      }
      if(allowed && (clock>=a.edgeReplan || a.edgeReplan===undefined)) {
        a.edgeReplan=clock+1;
        // Head for somewhere well inside the view.
        const p2=inBounds(a,a.x*.55,a.z+(random()-.5)*3);
        a.goalX=p2.x; a.goalZ=p2.y; a.planIn=0; a.intent='explore'; a.noticeAt=clock+2; a.thinkAt=clock+2;
      }
    }
    // A passing resident can block a climb or a pivot while the horizontal corridor
    // remains open. Accept the safe components separately before declaring a stall.
    if(!allowed && level!==a.level) {
      level=a.level; base=baseHeight(a,floor,level);
      allowed=canAdvance(a,x,z,base,yaw);
    }
    if(!allowed && yaw!==a.heading) {
      acceptedYaw=a.heading;
      allowed=canAdvance(a,x,z,base,acceptedYaw);
      if(allowed) a.turnRate*=.5;
    }
    if(!allowed && a.flies && nextLevel!==a.level && canAdvance(a,a.x,a.z,baseHeight(a,a.floor,nextLevel),a.heading)) {
      x=a.x; z=a.z; floor=a.floor; level=nextLevel; base=baseHeight(a,floor,level);
      acceptedYaw=a.heading; allowed=true;
    }
    // Turning on the spot counts only as a real turn: a rotation of next to nothing would leave the
    // animal standing still while it believes it is turning.
    // Preserve the stride through a blocked turn. Try the slide, recovery
    // and brief pass below instead of cancelling forward motion each tick.
    const seekSlide=shortStride && !a.hops && speed>=.01;
    if(!allowed && !seekSlide && Math.abs(wrap(yaw-a.heading))>.004) {
      x=a.x; z=a.z; floor=a.floor; level=a.level; base=a.base; acceptedYaw=yaw;
      allowed=canAdvance(a,x,z,base,yaw);
    }
    if(!allowed && clock>=a.ghostUntil && speed>.01 && !a.hops && !a.flies && !a.swims) {
      // Against a rock: slide along its face, towards the side of the course, before passing through it.
      const side=Math.sign(wrap(a.course-travelYaw)) || 1;
      for(const offset of [.45,-.45,.9,-.9,1.3,-1.3]) {
        const slide=locate(a,travelYaw+offset*side,speed*dt*Math.max(shortStride ? .72 : .45,Math.cos(offset)));
        const sx=slide.x, sz=slide.y, sFloor=floorAt(sx,sz), sBase=baseHeight(a,sFloor,a.level);
        if(!allowedPlace(a,sx,sz) || !obstacleFree(a,a.x,a.z,a.base,sx,sz,sBase,a.heading)) continue;
        x=sx; z=sz; floor=sFloor; level=a.level; base=sBase; acceptedYaw=a.heading; allowed=true;
        a.turnRate=limitedTurn(a.turnRate,offset*side,{response:2,maxRate:2,maxAccel:4},dt);
        break;
      }
    }
    if(!allowed && clock>=a.ghostUntil && !escaping && !a.hops && !a.flies && !a.swims && clock>=(a.recoverAt ?? 0)) {
      // Cornered by rock: walk out the way that is open rather than through the rock.
      a.recoverAt=clock+1.5;
      recoverCourse(a);
      if(a.maneuver) {
        const out=locate(a,a.escapeYaw,Math.max(speed,a.gait[0]*.3)*dt), ox=out.x, oz=out.y, oFloor=floorAt(ox,oz), oBase=baseHeight(a,oFloor,a.level);
        if(allowedPlace(a,ox,oz) && obstacleFree(a,a.x,a.z,a.base,ox,oz,oBase,a.heading)) {
          x=ox; z=oz; floor=oFloor; level=a.level; base=oBase; acceptedYaw=yaw; allowed=true;
        }
      }
    }
    if(!allowed && clock>=a.ghostUntil && Math.hypot(p.x-a.x,p.y-a.z)>1e-5) {
      // Held up by the scenery: take the step anyway and keep going for a moment until clear.
      x=lerp(a.x,nx,fraction); z=lerp(a.z,nz,fraction); floor=floorAt(x,z);
      level=nextLevel; base=baseHeight(a,floor,level); acceptedYaw=yaw;
      if(allowedPlace(a,x,z)) { allowed=true; a.ghostUntil=clock+.8; a.ghostReason='blocked'; }
      else { destination(a); a.planIn=0; }
    }
    // Touching a resident of its size or larger, it drifts gently sideways off it as it goes, so two
    // walking side by side or one behind the other part instead of staying merged.
    let drift=0;
    if(away && !a.hops && !a.flies && clock>=a.ghostUntil) {
      // Sideways or onwards only: drifting back against its own step would cancel it and hold it still.
      const tx=Math.cos(travelYaw), tz=-Math.sin(travelYaw), back=Math.min(0,away.x*tx+away.y*tz);
      away.x-=back*tx; away.y-=back*tz;
      const reach=dt*clamp(cruise*.45,.06,.3), ox=x+away.x*reach, oz=z+away.y*reach, oFloor=floorAt(ox,oz), oBase=baseHeight(a,oFloor,level);
      if(allowedPlace(a,ox,oz) && obstacleFree(a,a.x,a.z,a.base,ox,oz,oBase,acceptedYaw)) {
        drift=reach; x=ox; z=oz; floor=oFloor; base=oBase; allowed=true;
      }
    }
    // Fliers and swimmers follow the ground below them with a lag, so a bump, a ledge or a stone under a
    // low bird or a fish near the bottom does not jerk it up and down, whichever way the step was found.
    if(allowed && (a.flies || a.swims)) {
      a.groundSeen=a.groundSeen===undefined ? floor : a.groundSeen+(floor-a.groundSeen)*(1-Math.exp(-dt*2.5));
      if(a.flies) base=Math.max(Math.max(a.groundSeen+.38,floor+.14),level);
      else {
        const low=Math.max(a.groundSeen-a.sole+(a.amphibious?.009:.043),floor-a.sole-.04);
        base=swimHeight(a,low,level);
      }
      // However the ground falls away, the body sinks no faster than it can swim or glide down.
      base=Math.max(base,a.base-dt*1.6);
    }
    if(allowed && (bankWalker(a) || a.amphibious && (a.paddle ?? 1)<.5) && !a.hops && !backing) {
      // An animal of the paludarium's bank walks the way its body points. Held to its strip of shore, or
      // let past a rock along its face, its step goes along the edge or the face while it still faces into
      // them; it slid on aslant of its body like that for seconds, up to a metre at the back of the strip.
      // Its body turns towards the way it is going instead (a crab's heading is its way, its body drawn
      // across it), and the step is shortened by as much as it is still aslant. The drift off a neighbour
      // is left as it is. A turtle or a newt on its feet, out on the bank or on the bottom, is held the same
      // way: at the back of its strip of shore a turtle walked along the edge for seconds, facing 45° into it.
      // Turning round on the spot there, though, its first short steps go along the edge while it turns its
      // back on it: that turn is its own, and holding it back would hold the turtle there for good.
      const sx=x-a.x-(drift?away.x*drift:0), sz=z-a.z-(drift?away.y*drift:0), step=Math.hypot(sx,sz);
      const off=step>1e-5 ? wrap(Math.atan2(-sz,sx)-acceptedYaw) : 0;
      // A crab on the wet margin needs the same freedom to pivot as a turtle.
      // Otherwise the bank correction cancels the turn every tick.
      const pivot=off*a.turnRate<0 && Math.abs(a.turnRate)>.3;
      if(Math.abs(off)>BANK_ASLANT && !pivot) {
        // Do not compound the turn brake on an already short step.
        const turn=clamp(off-Math.sign(off)*BANK_ASLANT,-2.35*dt,2.35*dt);
        const keep=Math.max(.35,glider ? 0 : Math.min(1,.065*dt/step),Math.cos(Math.abs(off-turn)));
        acceptedYaw+=turn; x-=sx*(1-keep); z-=sz*(1-keep); floor=floorAt(x,z); base=baseHeight(a,floor,level);
      }
    }
    if(allowed) {
      // The sideways drift is not pace: it must not feed back into the walking speed.
      a.velocity=Math.hypot(x-a.x-(drift?away.x*drift:0),z-a.z-(drift?away.y*drift:0))/dt;
      a.x=x; a.z=z; a.base=base; a.floor=floor; a.heading=acceptedYaw; a.level=level;
      // In the water the current then carries a swimmer along a little, where there is room for it; a
      // turtle or a newt walking on the bottom holds its footing.
      const planted=a.info.form==='shrimp' && a.rest>0 && a.level<.025 || a.station && a.pickYaw!==undefined;
      if(wet && !planted && (a.swims || a.surfaceSwimmer) && (a.paddle ?? a.immersion ?? 0)>.5) {
        const {x:fx,z:fz}=current(a.x,a.z);
        if(fx || fz) {
          const cx=a.x+fx*dt, cz=lane(a,cx,a.z+fz*dt), cf=floorAt(cx,cz), cb=baseHeight(a,cf,a.level);
          if(allowedPlace(a,cx,cz) && canAdvance(a,cx,cz,cb,a.heading)) { a.x=cx; a.z=cz; a.floor=cf; a.base=cb; }
        }
      }
      a.cos=Math.cos(acceptedYaw); a.sin=Math.sin(acceptedYaw);
      population.place(a);
    } else {
      // Only water or the edge of the habitat can hold an animal: it turns for somewhere else at once.
      a.velocity*=.4; a.turnRate*=.5; a.planIn=0;
      if(!allowedPlace(a,nx,nz) && !summoned && !perch) destination(a);
    }
    // Wedged between rocks so that its body cannot pivot towards its course: rather than creep on the
    // spot, it walks out along a way that is open for the body as it lies, and turns once clear.
    // A body that slips round a hair's breadth now and then between refused turns is wedged all the same:
    // the count goes on until the body has really turned since it was first held.
    const wedged=!a.flies && !a.swims && !a.hops && !escaping && moving && Math.abs(angle)>.35;
    if(wedged && a.heading===acceptedYaw && yaw!==acceptedYaw) {
      a.pivotBlocked=(a.pivotBlocked ?? 0)+dt; a.pivotFrom??=a.heading;
    } else if(!wedged || a.pivotFrom===undefined || Math.abs(wrap(a.heading-a.pivotFrom))>.25) { a.pivotBlocked=0; a.pivotFrom=undefined; }
    if(a.pivotBlocked>.6 && clock>=(a.recoverAt ?? 0)) {
      a.recoverAt=clock+1.5; a.pivotBlocked=0;
      // A vivarium snail glides on over the roots that hold it: backing out at its creeping pace it would
      // hardly move at all.
      if(CREEP_OFF.has(a.info.id)) { a.ghostUntil=Math.max(a.ghostUntil,clock+1.5); a.ghostReason='glide'; }
      else recoverCourse(a);
    }
    if(a.amphibious || a.surfaceSwimmer) a.immersion=THREE.MathUtils.smoothstep(waterLevel-a.floor,.04,a.maxY-a.minY+.12);
    // Under water a turtle or a newt walks wherever its feet reach the bottom: the legs bear its weight
    // and step as on land, and they paddle only once the body is clear of the bottom. Coming ashore the
    // feet take the load in deep water, long before the shell breaks the surface.
    if(a.amphibious) a.paddle=a.immersion*THREE.MathUtils.smoothstep(a.base+a.sole-a.floor,.04,.04+.14*a.scale);
    // A lizard walking into the water likewise walks on the bottom of the shallows and swims once afloat.
    else if(a.surfaceSwimmer && !a.hops && a.info.movement!=='slither') a.paddle=a.immersion*THREE.MathUtils.smoothstep(a.base+a.sole-a.floor,.04,.04+.14*a.scale);
    // A frog swims, kicking, only once in the water, not in the air of a leap over it; its legs settle into
    // the swimming stroke over a moment after it lands.
    else if(a.surfaceSwimmer && a.hops) a.paddle=approach(a.paddle ?? a.immersion,a.leapArc ? 0 : a.immersion,dt*5);
    if(ecology && onContact && clock>=a.senseAt) {
      a.senseAt=clock+.40+.17*a.depth;
      if(a.velocity>.11 && a.swims && Math.abs(waterLevel-a.base-a.maxY)<.25 && clock>=(a.wakeAt ?? 0)) {
        onContact(a.x,waterLevel,a.z,a.scale);
        const film=SURFACE_FISH[a.info.id];
        if(film) a.wakeAt=clock+film.wake*(.6+.8*((clock*.37+a.phase)%1));
      }
      // A hopper touches the leaves when it lands (below), not at some moment of its flight.
      const nearest=a.hops && a.jumpPhase<1 ? null : plantBeside(a,.86);
      if(nearest && (a.velocity>.09 || a.grazingUntil>clock))
        onContact(a.x,Math.min(a.base+.08,nearest.top),a.z,a.scale);
    }
    // Where the hop that ended this tick has set it down.
    if(a.landed) { a.landed=false; landOnLeaves(a); }
    stirFurniture(a);
    if(onContact && !ecology && !a.flies && (!a.swims || a.amphibious) && clock>=a.nextContact) {
      const landed=a.hops && a.jumpPhase===1 && a.jumpWait>0 && a.velocity>0;
      if(landed || (!a.hops && a.velocity>.12)) {
        onContact(a.x,a.base,a.z,a.scale);
        a.nextContact=clock+(a.hops?.28:1.55+a.phase*.31);
      }
    }
    const progress=Math.hypot(a.x-a.checkX,a.z-a.checkZ,a.base-a.checkBase);
    if(progress>clamp(cruise*.44,.035,.38)) {
      a.checkX=a.x; a.checkZ=a.z; a.checkBase=a.base; a.stuck=0;
    // A darting fish hanging in the water through its glide (DARTERS) is not held up: it means to be slow.
    } else if(perch || moving && !facingRival && !escaping && !backing && !(darter && a.gliding) && clock>=(a.hopStopUntil ?? 0) && (target>cruise*.3 || Math.abs(angle)<.6)) a.stuck+=dt;
    // A flier held up in the air shows it at once: it slips through sooner than a walker.
    if(!escaping && a.stuck>(a.flies ? .6 : 1.2)) {
      a.stuck=0;
      if(a.flies || a.swims) {
        if(clock>=a.ghostUntil) { a.ghostUntil=clock+1.2; a.ghostReason='stuck'; }
        else recoverCourse(a);
      } else {
        recoverCourse(a);
        if(!a.maneuver && clock>=a.ghostUntil) { a.ghostUntil=clock+1.2; a.ghostReason='stuck'; }
      }
    }
    // Turning on the spot for long is no way to go anywhere: after a second and a half it walks off the
    // way it now faces, through whatever is there.
    if(!a.flies && !a.swims && !a.hops && a.rest<=0 && !escaping && Math.abs(a.turnRate)>.9 && a.velocity<cruise*.35) a.spin=(a.spin ?? 0)+dt;
    else a.spin=0;
    if(a.spin>1.5) {
      a.spin=0;
      const p=inBounds(a,a.x+a.cos*2.2,a.z-a.sin*2.2);
      if(a.climbTarget) dropClimb(a);
      a.goalX=p.x; a.goalZ=p.y; a.planIn=0; a.thinkAt=clock+3; a.intent='explore';
      a.ghostUntil=Math.max(a.ghostUntil,clock+1.2); a.ghostReason='spin';
    }
    // However it seems to be moving, a walker that has covered less than a third of its own pace in a
    // second and a half outside a declared rest (braking against a rock, circling its goal) is given a
    // new way to go, ahead of it and through whatever is there. A swimmer counts only what it gains
    // across the water, not up and down.
    // A darting fish's glide, on which it hangs in the water, is such a rest too: held up, it eases off and
    // strokes instead (see DARTERS), so a fish held up still shows it here.
    if(a.rest>0 || a.grazingUntil>clock || summoned || darter && a.gliding) a.windowRest=true;
    if(clock>=(a.windowAt ?? 0)) {
      const net=Math.hypot(a.x-(a.windowX ?? Infinity),a.z-(a.windowZ ?? Infinity));
      if(!a.windowRest && !a.flies && !a.hops && net<Math.max(.02,Math.min(.3,cruise*.5)) && a.windowX!==undefined) {
        const p=inBounds(a,a.x+a.cos*1.6,a.z-a.sin*1.6);
        if(wet && a.info.form==='wader') {
          // A clamped goal can leave a bird facing straight into the bank.
          // Release the previous escape bearing and follow the shallows instead.
          a.maneuver=0; a.reversing=false;
          if(Math.hypot(p.x-a.x,p.y-a.z)<.55) {
            const dx=a.cos>=0 ? 1.6 : -1.6;
            inBounds(a,a.x+dx,a.z);
            if(Math.abs(p.x-a.x)<.55 || !allowedPlace(a,p.x,p.y)) inBounds(a,a.x-dx,a.z);
          }
        }
        if(a.climbTarget) dropClimb(a);
        a.goalX=p.x; a.goalZ=p.y; a.planIn=0; a.thinkAt=clock+3; a.intent='explore';
        a.ghostUntil=Math.max(a.ghostUntil,clock+1.5); a.ghostReason='stalled';
      }
      a.windowX=a.x; a.windowZ=a.z; a.windowAt=clock+1.5; a.windowRest=false;
    }
    // Halting for a rest after a walk, the knob-tailed gecko's hips settle and its short tail swings and
    // comes to rest (the settle gesture, played as soon as it stands still).
    if(SETTLERS.has(a.info.id)) {
      if(a.velocity>a.gait[0]*a.pace*.35) a.settleArmed=true;
      else if(a.settleArmed && a.rest>.3) { a.settleArmed=false; a.gesturePending??={ name:'settle' }; }
    }
    // After a rest of a second or more on the ground, the bearded dragon raises its chest just before it
    // sets off (the lift gesture, played through the first steps).
    if(LIFTERS.has(a.info.id)) {
      if(a.rest>1) a.liftArmed=true;
      else if(a.liftArmed && a.rest>0 && a.rest<.7) { a.liftArmed=false; a.gesturePending??={ name:'lift', free:true }; }
      else if(!a.rest) a.liftArmed=false;
    }
    // Braking for a rest with its nose down a slope, the spiny agama straightens its forelegs against it,
    // its chest rising and its hips sinking as it halts (the brace gesture, played as it comes to a stop).
    // A short halt it walks on from at once is no braking for a rest.
    if(BRACERS.has(a.info.id)) {
      if(a.velocity>a.gait[0]*a.pace*.6) {
        a.braceArmed=true;
        // A brace it did not come to a halt for is let go.
        if(a.gesturePending?.name==='brace') a.gesturePending=null;
      } else if(a.braceArmed && a.rest>.8 && a.velocity<a.gait[0]*a.pace*.5) {
        a.braceArmed=false;
        if(a.pitch<-.1) a.gesturePending??={ name:'brace' };
      }
    }
    // Walking from the bank into the water, the egret halts where the water begins half a stride ahead,
    // lifts its leading foot and holds it poised over the water before it sets it in and wades on (the
    // probe gesture, through a short declared halt): once per entry, not again within ten seconds.
    if(wet && WATER_PROBERS.has(a.info.id) && !a.onSupport && !a.climbTarget && !a.maneuver && !summoned && clock>=(a.probeAt ?? 0)
      && a.rest<=0 && a.velocity>a.gait[0]*a.pace*.5 && floorAt(a.x,a.z)>=waterLevel && floorAt(a.goalX,a.goalZ)<waterLevel) {
      const ahead=.45*a.scale;
      if(floorAt(a.x+a.cos*ahead,a.z-a.sin*ahead)<waterLevel-.02) {
        a.probeAt=clock+10; a.rest=1.4; a.gesturePending={ name:'probe', free:true };
      }
    }
    // Stir the bottom with one foot, leave a ripple, then jab at what rises.
    if(a.info.id==='egret' && !summoned && !a.climbTarget && !a.maneuver && a.floor<waterLevel-.02) {
      if(clock>=(a.fishAt ?? 5+a.phase) && !a.rest) {
        a.rest=2.5; a.gesturePending={name:'probe',free:true}; a.fishAt=clock+14+a.phase;
        a.strikeAt=clock+1.4;
      } else if(a.strikeAt && clock>=a.strikeAt) {
        a.strikeAt=null;
        if(a.rest>.5) {
          a.gesturePending={name:'strike',free:true};
          onContact?.(a.x+.4*a.scale*a.cos,waterLevel,a.z-.4*a.scale*a.sin,a.scale);
        }
      }
    }
    // Translate accepted travel into footfalls, tail waves and hops. Wings continue
    // to beat while hovering; planted feet stop when a passage is occupied.
    const effort=clamp(a.velocity/(a.gait[0]*a.pace),0,1.5);
    const picking=!summoned && a.grazingUntil>clock;
    // Gliding, the paddle-tail newt's tail lies still and straight; pushing, it beats at full sweep.
    const amplitude=picking?.36:a.flies?.56+.43*Math.min(1,effort):a.gliding ? 0 : glider && (a.paddle ?? 0)>.5 && effort>.05 ? 1 : Math.min(1,effort);
    // A body that lies along its way (TRAIL_BODIES) keeps the bends of its crawling wave where they press
    // on the ground: they change only as it travels on, over about half its length, so slowing to a stop
    // it lies still in its curves instead of straightening on the spot, and sets off along them.
    const wave=a.info.movement==='slither' && trailBody?.(a.info) ? Math.abs(a.velocity)*dt/Math.max(.05,a.halfX) : dt*5.8;
    a.amplitude=lerp(a.amplitude,amplitude,1-Math.exp(-wave));
    const travel=a.velocity*dt/a.scale*(a.reversing?-1:1);
    if(a.flies) {
      // An alien sail low after its glides or a turn beats its wings until it is back at its height.
      // A flap-and-glide butterfly (FLAP_GLIDE) holds its wings out for short glides between bursts of beats.
      const flapGlide=FLAP_GLIDE[a.info.id];
      const glide=a.info.movement==='soar' && a.info.form!=='parrot' && effort>.62 && Math.abs(a.turnRate)<.66 && !(habitat==='alien' && alienRegains(a))
        || Boolean(flapGlide) && effort>.4 && Math.abs(a.turnRate)<1;
      const pulse=.5+.5*Math.sin(clock*(flapGlide?.rate ?? (a.info.id==='nebulaSail'?.36:a.info.form==='sail'?.76:1.48))+a.phase);
      const power=glide ? THREE.MathUtils.smoothstep(pulse,.24,.68) : 1;
      a.wingPower=lerp(a.wingPower,power,1-Math.exp(-dt*5.2));
      a.beat+=dt*a.wingRate*(.65+.35*a.wingPower);
      if(a.flare) a.flare=Math.max(0,a.flare-dt*2.5);
    } else if (a.strides && !a.hops) {
      // Take small steps around the outside of a pivot even with the body nearly stationary.
      const pivot=Math.abs(a.heading-a.oldYaw)*a.halfZ/a.scale;
      const stepPhase=TAU*(travel+Math.sign(travel || 1)*pivot)/a.stride;
      a.beat+=a.amphibious ? lerp(stepPhase,dt*a.gait[1]*(.036+effort),a.paddle ?? a.immersion) : stepPhase;
    // A sidewinder's wave advances more slowly per unit of travel than a crawling snake's: its sections on
    // the sand are lifted and set down again further on, so the wave turns once per step across the sand.
    } else if (a.info.movement==='slither') a.beat+=travel*(a.sidewinding ? 4.35/1.3 : 4.35);
    else if(!a.hops) a.beat+=dt*a.gait[1]*(.036+effort);
    if(picking) a.beat+=dt*4.2;
    let pitch=0,roll=0;
    if(a.flies) {
      // A flier banks into its turn: turning left (the heading growing) it lowers its left wing, the -z
      // side of the body, which is a negative roll.
      // A hummingbird flying on banks into its turns like any bird; hovering it turns on the spot.
      const hummer=a.info.form==='hummingbird';
      roll=-clamp(a.turnRate*effort*(hummer ? .2 : a.info.movement==='hover'?.065:.22),-.44,.44);
      // The body follows the flight path: nose up through a climb, down through a descent.
      const steepest=a.info.movement==='hover' ? .24 : .52;
      pitch=clamp(Math.atan2(a.base-a.oldBase,Math.max(.03,a.velocity*dt)),-steepest,steepest);
      if(hummer || a.info.id==='sphinxMoth') {
        // So does the sphinx moth, which hovers at the flowers as a hummingbird does.
        // A hummingbird rising or sinking in place keeps its hovering attitude: only on its way does the
        // body follow the path. Hovering it holds its body up; setting off it tips forward as it gathers
        // speed, until it flies level.
        pitch*=clamp(a.velocity/.3,0,1);
        pitch+=HOVER_TILT*(1-(backing ? 0 : THREE.MathUtils.smoothstep(effort,.1,.85)));
      }
      if(backing) {
        // Flying backwards a hummingbird holds its body more upright still and spreads its tail.
        const bell=Math.sin(Math.PI*backed);
        pitch+=.25*bell; a.flare=Math.max(a.flare ?? 0,.5*bell);
      }
    } else if(a.swims) {
      // A swimmer banks into its turn as a flier does: turning left (the heading growing) its left side,
      // the body's -z, goes down, a negative roll.
      roll=-clamp(a.turnRate*effort*.05,-.13,.13);
      pitch=clamp(Math.atan2(a.base-a.oldBase,Math.max(.018,a.velocity*dt)),-.42,.42);
      // Rising for air a newt lifts its head as it goes, eases off as its snout nears the surface, holds it up
      // in the air for its gulp, and noses down again as it leaves (eased in more slowly below): it went
      // from nose up to nose down at the surface within a quarter of a second.
      // A musk turtle holds its snout out the same way, nose up by its own tilt (AIR_BREAKS).
      if(a.breathing==='gulp') pitch=AIR_BREAKS[a.info.id]?.tilt ?? .34;
      else if(meal && a.info.id==='ricefish') pitch=clamp((meal.y-a.base-.29*a.scale)/(.42*a.scale),-.18,.49);
      else if(a.info.form==='newt' && a.breathing==='up') pitch=Math.min(pitch,lerp(.42,.3,clamp((a.level-.8)/.18,0,1)));
    } else {
      // Up and down the curve of the back wall the body follows the ground, a climber on steeper ground.
      // A lizard or a snake of the paludarium follows what bears it: the ground, or the water where it is
      // afloat. Afloat over the slope of the channel it lay along the bottom far below, a skink nose down by
      // 27°, head under and tail in the air; and a snake going in dived its head under the water while its
      // body still lay on the bank, instead of lying along the bank and then along the water.
      const bearing=a.surfaceSwimmer && !a.hops ? waterLevel-a.minY-(a.maxY-a.minY)*(FLOAT[a.info.id] ?? .6)+a.sole-.008 : -Infinity;
      const bears=(x,z)=>{ const f=floorAt(x,z); return f<waterLevel-.12 ? Math.max(f,bearing) : f; };
      const ahead=bears(a.x+.37*a.cos,a.z-.37*a.sin), here=bearing>-Infinity ? bears(a.x,a.z) : a.floor;
      const steepest=coveRise(habitat,a.x,a.z)>.02 ? (STEEP_WALKERS.has(a.info.form) ? .95 : .75) : .48;
      pitch=clamp(Math.atan2(ahead-here,.37),-steepest,steepest);
      if(a.info.form==='trilobe') {
        // A trilobite's plates are hinged one to the next, so its long body lies along the ground under it
        // from head to tail instead of a stiff line pitched to the ground a step ahead, whose ends stood
        // off a hollow or sank into a rise: the body takes the slope from its head to its tail, and bows
        // (a.bow, m at either end) to the ground under its middle.
        const reach=a.halfX-.025, head=floorAt(a.x+reach*a.cos,a.z-reach*a.sin), tail=floorAt(a.x-reach*a.cos,a.z+reach*a.sin);
        pitch=clamp(Math.atan2(head-tail,2*reach),-steepest,steepest);
        a.bow=lerp(a.bow ?? 0,clamp((head+tail)*.5-a.floor,-.25*reach,.25*reach),1-Math.exp(-dt*6));
      }
      const across=bears(a.x+.33*a.sin,a.z+.33*a.cos);
      roll=clamp(-Math.atan2(across-here,.33),-.35,.35);
      // Leaping down off a rock or a reed, the body follows its path: nose up as the push lifts it, nose down
      // into the water. The push turns it from its attitude at the start over its tenth of a second, not at once.
      if(a.hops && a.leapArc) pitch=lerp(a.leapArc.pitch,clamp(.8*Math.atan2(leapRise(a.leapArc,a.jumpPhase),Math.max(.05,a.launchSpeed)),-.95,.6),
        smoothUnit(a.jumpPhase/a.leapArc.push));
      else if(a.hops) pitch+=.19*Math.sin(TAU*a.jumpPhase);
      // A frog lands on its forelegs: the nose dips as they take the weight and comes up as the legs gather.
      if(a.style===LANDER && a.landing<1) pitch-=.16*Math.sin(Math.PI*a.landing);
      // The basilisk, the zebra-tailed and the collared lizard rear up onto their hind legs at a sprint.
      if(BIPEDS.has(a.info.id)) {
        const lift=clamp((effort-.6)/.4,0,1);
        a.rearing=approach(a.rearing ?? 0,lift,dt*4);
        pitch+=.34*(desert?a.rearing:lift);
      }
      // At a sprint the zebra-tailed lizard carries its tail curled up over its back (the tailUp gesture,
      // renewed while the sprint lasts); it lets it down as it slows to a walk.
      if(TAIL_CURLERS.has(a.info.id) && effort>1.2 && clock>=(a.curlUntil ?? 0)) {
        a.curlUntil=clock+.5; a.gesturePending={ name:'tailUp', free:true };
      }
    }
    if(picking) pitch-=.14+.035*Math.sin(a.beat);
    // Rooting, a cory tips forward onto its chin, eased in and out over a third of a second: the body turns
    // about its middle, so it is raised by as much as its chin (four fifths of the way to the snout, at the
    // belly's height) then lies below the belly, and the chin rests on the gravel with the tail lifted.
    if(rooter) {
      if(a.gesture?.name==='root' && !(a.rest>0)) a.gesture.free=false;
      a.rooting=approach(a.rooting ?? 0,!a.breathing && a.rest>0 && a.gesture?.name==='root' ? 1 : 0,dt*3);
    }
    if(a.rooting) pitch=lerp(pitch,-rooter.tilt,smoothUnit(a.rooting));
    a.y=a.base+verticalMotion(a);
    if(a.info.id==='killifish') {
      if(!a.breach && !summoned) breach(a);
      if(a.breach) {
        const {start,duration,lift}=a.breach;
        const u=(clock-start)/duration;
        if(u>=1) {
          a.breach=null;
          onContact?.(a.x,waterLevel,a.z,a.scale);
        } else {
          a.y+=4*lift*u*(1-u);
          pitch=.78*(1-2*u);
        }
      }
    }
    if(a.info.form==='shrimp') {
      // Positive fold curls the fan under the abdomen. A negative value plants the feet and works
      // the front pairs on the gravel. Leave the bed before kicking to give the fan clearance.
      const flip=backing && back.tailFlip;
      const grazing=!summoned && a.rest>0 && a.level<.025 && a.velocity<.12
        && (a.pickYaw===undefined || Math.abs(wrap(a.pickYaw-a.heading))<.45);
      a.fold=flip ? Math.sin(Math.PI*backed) : approach(a.fold,grazing ? -1 : 0,dt*6);
      if(a.fold>0) a.y+=Math.min(.31*a.scale,Math.max(0,waterLevel-a.maxY-a.y))*a.fold;
      else a.y+=.038*a.fold;
    }
    // Lying by its stone, a loach (BED_RESTERS) settles its belly onto the gravel and its body along the slope
    // under it, and lifts off again as it goes.
    const bed=BED_RESTERS[a.info.id];
    if(bed) {
      a.settled=approach(a.settled ?? 0,a.rest>0 && a.restFor==='stone' && a.level<.05 ? 1 : 0,dt*(a.rest>0 ? 2.5 : 4));
      if(a.settled) {
        const s=smoothUnit(a.settled), reach=a.halfX*.8;
        a.y-=bed.settle*s;
        pitch=lerp(pitch,clamp(Math.atan2(floorAt(a.x+reach*a.cos,a.z-reach*a.sin)-floorAt(a.x-reach*a.cos,a.z+reach*a.sin),2*reach),-.42,.42),s);
      }
    }
    if(a.rooting) {
      // Measured from its own belly, which swims just clear of whatever is under it: the floor may lie well
      // below a fish over a log, and lowering it to the floor drew it a metre down through the wood. Where
      // the gravel rises under the chin, the chin rests on it instead of going into it.
      const s=smoothUnit(a.rooting), tilt=rooter.tilt*s, chin=a.minY*Math.cos(tilt)-.8*a.front*Math.sin(tilt);
      // Gravel that rises far above its belly there is a stone's face or the bank, not gravel to rest its chin on:
      // lifted up to it, a cory nosing against a stone rose a metre into the water, by jumps as it turned.
      const reach=.8*a.front*Math.cos(tilt), gravel=floorAt(a.x+a.cos*reach,a.z-a.sin*reach);
      a.y+=s*(Math.max(a.minY-.03,Math.min(gravel+.01-a.y,a.minY+.07))-chin);
    }
    if(a.style===LANDER && a.landing<1) a.y-=.03*a.scale*Math.sin(Math.PI*a.landing);
    // Coming down, it keeps the support's height until it reaches the edge, then steps down.
    if(a.climbHold>0) a.climbHold=Math.max(0,a.climbHold-Math.hypot(a.x-a.oldX,a.z-a.oldZ));
    else if(a.climbRamp>0 && rampsDown(a)) {
      // On the paludarium's bank it comes down the stone itself: its feet keep to the rock under it, which
      // falls away within a stride or two, and it walks on over the ground beyond. On a straight ramp from
      // the top down to where its whole body was clear of the stone it walked for up to half a minute in the
      // air beside the flank. What is left when the way out ends is let down as any other offset.
      const moved=Math.hypot(a.x-a.oldX,a.z-a.oldZ);
      a.climbOffset=onRock(a,a.climbOffset,Infinity,moved,dt);
      a.climbRamp=Math.max(0,a.climbRamp-moved);
      pitch=rockPitch(a);
    }
    else if(a.climbRamp>0) {
      // Down the flank of the rock (RAMPS): as far down as it has come out, nose down along the slope.
      const moved=Math.hypot(a.x-a.oldX,a.z-a.oldZ), slope=a.climbOffset/a.climbRamp;
      a.climbOffset-=slope*Math.min(moved,a.climbRamp); a.climbRamp=Math.max(0,a.climbRamp-moved);
      if(!a.climbRamp) a.climbOffset=0;
      pitch-=Math.min(.7,Math.atan(Math.max(0,slope)));
    }
    else if(wet && a.surfaceSwimmer && !a.hops && a.climbOffset>0 && a.floor<waterLevel-.12) {
      // Sliding off a branch or a stone into the water a lizard or a snake goes in nose first, its body along
      // its way down, with a splash as it goes in.
      const above=a.climbOffset, moved=Math.hypot(a.x-a.oldX,a.z-a.oldZ);
      a.climbOffset=spreadCorrection(a.climbOffset,1.6,dt);
      pitch-=Math.min(.7,Math.atan2(above-a.climbOffset,Math.max(.005,moved)));
      if(above>.05 && a.climbOffset<=.05) onContact?.(a.x,waterLevel,a.z,a.scale);
    }
    else if(a.climbOffset) a.climbOffset=spreadCorrection(a.climbOffset,CLIMBING[habitat]?.paced ? clamp(a.gait[0]*a.pace*2.5,.25,1.6) : 1.6,dt);
    if(a.climbOffset) a.y+=a.climbOffset;
    // Climbing, it steps up at the edge and walks along the top to the end of the support.
    a.climbLift=0;
    if(a.climbTarget?.stage===2 && a.intent==='climb') {
      const target=a.climbTarget, left=Math.hypot(target.x-a.x,target.z-a.z);
      // A hopper rises onto it over its leap, a walker steps up at the edge.
      // Where the habitat asks for it (RAMPS), a walker goes up the flank of the rock over the whole way from
      // the ground beside it to the end of the support, instead of stepping up at once and walking on in
      // the air above the flank.
      const ramp=(RAMPS[habitat] || bankWalker(a) || woodRamp(a,target.path)) && !a.hops;
      const rise=Math.max(0,target.y-a.sole-a.base), reach=a.hops ? .7 : ramp ? Math.max(.25,target.span ?? target.edge) : .25;
      // Up the terrarium's wood (woodRamp) it rises over the last of the way only, from where its nose comes
      // to the wood: from well out beside a cork tube it reared up a body length short of the bark, as if
      // walking up a ramp of air.
      const run=target.wood!==undefined ? clamp(target.wood+a.front,.05,reach) : reach;
      const up=clamp(((target.span ?? target.edge)-left-(reach-run))/run,0,1);
      // On the paludarium's bank it goes up the stone itself, as it comes down: spread over the whole way
      // from where it set off, its rise lifted it into the air beside the flank long before it reached rock.
      const bank=ramp && (bankWalker(a) || ROCK_HUGGERS.has(a.info.id));
      a.climbLift=bank ? a.rockLift=onRock(a,a.rockLift ?? 0,rise,Math.hypot(a.x-a.oldX,a.z-a.oldZ),dt) : rise*(ramp ? smoothUnit(up) : up);
      a.y+=a.climbLift;
      // Stepping up, the forefeet reach the top first: the body tilts nose up as it rises and levels out
      // on top, instead of lifting flat like a lift. Where the habitat has its own climbing rule
      // (CLIMBING), the body follows its rise further on instead. Up a flank the body follows its slope.
      if(bank) pitch=rockPitch(a);
      else if(ramp) pitch+=Math.min(.7,Math.atan(rise*6*up*(1-up)/run));
      else if(!a.hops && !CLIMBING[habitat]) pitch+=Math.min(.7,Math.atan2(rise,reach))*Math.sin(Math.PI*up);
    } else a.rockLift=0;
    // Where the habitat's rule asks for it (CLIMBING), the body follows its own rise and fall as it steps up
    // onto a branch or down from one, nose up the wood and nose down coming off, instead of rising level.
    // A jump of the offset itself (stepping off a branch hands its height over to it) is no rise.
    if(CLIMBING[habitat] && !a.hops) {
      const lifted=a.climbLift+(a.climbOffset ?? 0), rise=lifted-(a.lifted ?? lifted);
      a.lifted=lifted;
      // Eased in, so stepping off a sloping branch never tips the body over in one frame.
      if(Math.abs(rise)>1e-4 && Math.abs(rise)<.08)
        pitch=clamp(clamp(Math.atan2(rise,Math.max(Math.hypot(a.x-a.oldX,a.z-a.oldZ),.004)),-.9,.9),a.pitch-.45,a.pitch+.45);
    }
    // Lying on its back, the beetle's body turns over about its length and rests on its shell.
    if(clock<(a.deadUntil ?? 0)) roll=Math.PI*.96;
    if(a.unkenUntil>clock && !a.leapArc) {
      // Roll the ventral warning patch towards the front glass, keeping
      // the feet tucked up. Settle before the next swimming kick.
      const left=a.unkenUntil-clock;
      const show=smoothUnit(left/.65)*smoothUnit((GESTURE_LENGTHS.unken-left)/.36);
      roll=a.unkenSide*1.62*show;
      a.y+=.21*a.scale*show;
    }
    if(a.station) {
      if(a.pickYaw===undefined || a.breathing) { a.station=null; a.pickYaw=undefined; }
      else {
        const flow=current(a.x,a.z), strength=Math.hypot(flow.x,flow.z);
        if(strength>.001) {
          a.pickYaw=Math.atan2(flow.z,-flow.x);
          a.beat+=dt*(1.9+strength*22);
          a.amplitude=Math.max(a.amplitude,.24+strength);
        }
      }
    }
    // Diving into the sand (SAND_DIVERS) the head goes first: tilted by as much as the depth over half the
    // body, most when it is half in.
    if(SAND_DIVERS.has(a.info.id) && a.buried>0 && a.buried<1)
      pitch+=(a.burying ? -1 : 1)*Math.atan2((a.maxY-a.minY)*.55,a.halfX)*Math.sin(Math.PI*a.buried);
    // A leaping frog keeps close to the attitude of its path; anything else eases into its new attitude, a
    // newt or a musk turtle rising for air more slowly, as it tips from nose up to nose down at the surface.
    a.pitch=lerp(a.pitch,pitch,1-Math.exp(-dt*(a.leapArc || a.breach ? 16 : (a.info.form==='newt' || AIR_BREAKS[a.info.id]) && a.breathing ? 2.4 : 6.2)));
    a.roll=lerp(a.roll,roll,1-Math.exp(-dt*4.8));
    // An alien flier leans into its turn: a sail by its bank, an orb across its skid.
    if(habitat==='alien') alienAttitude(a,dt);
    if(a.deadUntil) a.y+=(a.maxY-a.minY)*.85*clamp(Math.abs(a.roll)/Math.PI,0,1);
    // In ambush the skink, the sand boa and the desert vipers sink into the sand until only the head
    // and the back show, and come up again as they set off.
    if(BURIERS.has(a.info.id)) {
      const cover=a.rest>(a.info.id==='duneTrilobe'?.15:1.5) && a.velocity<.03 ? 1 : SAND_COVER[a.info.id] ?? 0;
      a.burying=cover>(a.buried ?? 0);
      // A diver comes out more slowly than the others, so its head is seen to lead.
      a.buried=approach(a.buried ?? 0,cover,dt*(a.info.id==='duneTrilobe' ? 1.5 : a.rest>1.5 ? .5 : SAND_DIVERS.has(a.info.id) ? 1.1 : 2));
      const buriedDepth=a.info.id==='duneTrilobe'?.78:a.info.id==='knobtail'||a.info.id==='sandBoa'?.70:.55;
      a.y-=a.buried*(a.maxY-a.minY)*buriedDepth;
    }
  }
  // Under water beside the nearest cover within a few metres, away from the touch.
  const COVER=offering('fishCover');
  function coverSpot(a,x,z) {
    let best=null, nearest=6;
    for(const node of decorations) {
      if(!COVER.has(node.name)) continue;
      const d=Math.hypot(node.position.x-a.x,node.position.z-a.z);
      if(d<nearest && Math.hypot(node.position.x-x,node.position.z-z)>1.2) { nearest=d; best=node; }
    }
    if(!best) return null;
    const reach=.5+(best.scale?.x ?? 1)*.7;
    for(let j=0;j<8;j++) {
      const angle=a.phase+j*TAU/8, p=inBounds(a,best.position.x+Math.cos(angle)*reach,lane(a,best.position.x,best.position.z+Math.sin(angle)*reach));
      const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
      if(floorAt(p.x,p.y)>waterLevel-.3 || !allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      return p;
    }
    return null;
  }
  // Open water in front of an animal on the bank, for a turtle or a newt slipping back in.
  function waterSpot(a) {
    const channel=channelZ(a.x);
    for(const [dx,off] of [[0,0],[.6,0],[-.6,0],[0,.8],[0,-.8],[1.2,0],[-1.2,0],[1.2,.8],[-1.2,-.8]]) {
      const p=inBounds(a,a.x+dx,lane(a,a.x+dx,channel+off));
      const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
      if(floorAt(p.x,p.y)>waterLevel-.35 || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      return p;
    }
    return null;
  }
  function fleeSpot(a,x,z) {
    const away=Math.atan2(a.x-x,a.z-z), reach=(a.flies?4.4:a.hops?3.4:2.7)+a.radius;
    for(let j=0;j<12;j++) {
      const theta=away+(j%2?1:-1)*Math.ceil(j/2)*.41;
      const p=inBounds(a,a.x+Math.sin(theta)*reach,a.z+Math.cos(theta)*reach);
      const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
      if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
      population.near(p.x,p.y,a.radius+largest+.2,a,spawnNeighbors);
      if(spawnNeighbors.some(b=>intersects(a,p.x,p.y,base,yaw,b,.07))) continue;
      return p;
    }
    return null;
  }
  // The nearest spot within a few metres where the animal fits, or null.
  function freeSpotNear(a) {
    for(let ring=1;ring<=6;ring++) {
      const reach=ring*.45;
      for(let k=0;k<8+ring*2;k++) {
        const angle=a.phase+k*TAU/(8+ring*2), p=inBounds(a,a.x+Math.cos(angle)*reach,a.z-Math.sin(angle)*reach);
        const base=baseHeight(a,floorAt(p.x,p.y));
        if(!allowedPlace(a,p.x,p.y) || !obstacleFree(a,p.x,p.y,base,p.x,p.y,base,a.heading)) continue;
        return p.clone();
      }
    }
    return null;
  }
  function attract(x,z) {
    if(!actors.length || !Number.isFinite(x)||!Number.isFinite(z)) return false;
    lastTouch={ x, z, at:clock };
    // A touch right beside an animal frightens it, the more so the more nervous it is.
    for(const a of actors) {
      const d=Math.hypot(a.x-x,a.z-z);
      if(d<2.5 && (a.info.id==='needleWalker' || a.info.id==='coralRibbon')) a.alertUntil=clock+1.6;
      if(a.visible && d<3) frighten(a,(skittish.has(a.info.form) ? .5 : .25)*(1-d/3));
    }
    // Only a touch out of the blue startles; animals already answering a call stay calm.
    const surprise=calling<=0;
    calling=6.5;
    for(const a of actors) {
      if(clock<a.fleeUntil && a.touchX!==null) continue;
      a.touchX=null;
      if(vivarium && a.visible && a.info.form==='snail' && Math.hypot(a.x-x,a.z-z)<1.5+a.radius) {
        a.touchedAt=clock; a.withdrawUntil=clock+1.6; a.touchX=null;
        continue;
      }
      // Up a stem it carries on; on its web, a spider pumps the web at a touch close by.
      if(a.stemClimb) continue;
      // A turtle out on its log turns to the water at once and slides off.
      if(a.shelf) {
        if(surprise && Math.hypot(a.x-x,a.z-z)<2.6+a.radius) a.shelf.quick=true;
        continue;
      }
      if(a.logClimb) {
        const g=a.logClimb;
        if(surprise && ['up','bask','shift'].includes(g.stage) && Math.hypot(a.x-x,a.z-z)<2.6+a.radius) Object.assign(g,{ stage:'turn', quick:true });
        continue;
      }
      if(a.web) { if(surprise && Math.hypot(a.web.site.x-x,a.web.site.z-z)<2.5) a.web.shakeUntil=clock+1.4; continue; }
      // Right beside it: a touch further off still draws the curious ones to come and look.
      const reply=SPECIES_GESTURES[a.info.id]?.touch;
      if(surprise && a.visible && (TOUCH_GESTURES.has(a.info.form) || reply) && !PLAY_DEAD.has(a.info.id) && (!a.flies || a.onSupport && reply)
        && Math.hypot(a.x-x,a.z-z)<1.2+a.radius*.6) {
        a.touchedAt=clock;
        // A species with an answer of its own plays it through: it puffs up, opens its mouth, rolls up.
        if(reply) a.gesturePending={ name:reply, free:false };
        else a.socialPending=true;
        if(reply==='unken') {
          a.unkenUntil=clock+GESTURE_LENGTHS.unken;
          a.unkenSide=-Math.sign(a.cos || 1);
        }
        if(a.info.id==='gerbil') { a.gesturePending={name:'drum',free:true}; continue; }
        const hold=reply ? GESTURE_LENGTHS[reply]+.2 : 1.6;
        // A perched flier, or a walker on a rock or a branch, waits there for the length of the gesture.
        if(a.onSupport) a.supportWait=Math.max(a.supportWait ?? 0,hold);
        if(a.flies) continue;
        a.rest=Math.max(a.rest,hold); a.planIn=0;
        // The rosy boa rolls up into a ball, head in the middle, then unrolls and moves on.
        if(a.info.id==='rosyBoa') { a.coilLeft=3.2; a.rest=Math.max(a.rest,3.4); }
        continue;
      }
      // The blue death-feigning beetle drops onto its back and lies still for a moment.
      if(surprise && a.visible && PLAY_DEAD.has(a.info.id) && Math.hypot(a.x-x,a.z-z)<2.2+a.radius*.5) {
        const hold=a.info.id==='blueBeetle'?1.1:3.5;
        a.deadUntil=clock+hold; a.rest=hold+.16; a.planIn=0; a.velocity=0; a.touchedAt=clock;
        continue;
      }
      // A turtle or a newt on the bank slips back into the water.
      if(surprise && a.visible && a.amphibious && (a.immersion ?? 1)<.6 && Math.hypot(a.x-x,a.z-z)<2.6+a.radius) {
        const p=waterSpot(a);
        if(p) { a.touchX=p.x; a.touchZ=p.y; a.fleeUntil=clock+2.2; a.rest=0; a.planIn=0; a.intent='dive'; }
        continue;
      }
      if(!surprise || !a.visible || !skittish.has(a.info.form) || Math.hypot(a.x-x,a.z-z)>1.6+a.radius*1.8) continue;
      // A fish or a shrimp darts into the mangrove roots, the trap, the jar or under the ledge.
      const p=(a.swims && !a.amphibious && coverSpot(a,x,z)) || fleeSpot(a,x,z);
      if(!p) continue;
      a.touchX=p.x; a.touchZ=p.y; a.fleeUntil=clock+1.6; a.rest=0; a.planIn=0;
      if(a.visit?.piece || a.visit?.place || a.visit?.site) a.visit=null;
      if(a.info.id==='amano' && (x-a.x)*a.cos-(z-a.z)*a.sin>=0) {
        // Check the whole stroke behind it while the animal still faces the disturbance.
        const reach=.92*a.scale;
        const bx=a.x-a.cos*reach, bz=a.z+a.sin*reach;
        const base=baseHeight(a,floorAt(bx,bz));
        if(allowedPlace(a,bx,bz) && Math.abs(lane(a,bx,bz)-bz)<.01 && Math.abs(base-a.base)<.24
          && obstacleFree(a,a.x,a.z,a.base,bx,bz,base,a.heading)) {
          a.backOff={ tailFlip:true, time:.4, back:reach };
          a.turnRate=0;
        }
      }
      if(a.flies) { a.goalLevel=a.homeLevel+1.1; a.levelTime=2.4; }
    }
    // Ambush hunters hold their ground and only the curious approach.
    const visitors=actors.filter(a=>a.visible && a.touchX===null && !watchful.has(a.info.form) && a.touchedAt!==clock && !a.afraid
      && Math.hypot(a.x-x,a.z-z)<Math.min(12,width*.87+2));
    visitors.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    const spacing=visitors.reduce((sum,a)=>sum+Math.max(a.halfZ,a.radius*.53),0)/Math.max(1,visitors.length)*1.45;
    visitors.forEach((a,i)=>{
      const angle=visitors.length===1 ? a.phase : i*GOLDEN_ANGLE+.31;
      const radius=visitors.length===1?.82:Math.sqrt(i+.24)*spacing;
      const slotX=x+Math.sin(angle)*radius,slotZ=z+Math.cos(angle)*radius;
      for(let j=0;j<20;j++) {
        const d=Math.sqrt(j)*.51,theta=angle+j*GOLDEN_ANGLE,p=inBounds(a,slotX+Math.cos(theta)*d,slotZ+Math.sin(theta)*d);
        const base=baseHeight(a,floorAt(p.x,p.y)),yaw=Math.atan2(a.z-p.y,p.x-a.x);
        if(!obstacleFree(a,p.x,p.y,base,p.x,p.y,base,yaw)) continue;
        population.near(p.x,p.y,a.radius+largest+.2,a,spawnNeighbors);
        if(spawnNeighbors.some(b=>intersects(a,p.x,p.y,base,yaw,b,.07))) continue;
        a.touchX=p.x; a.touchZ=p.y; break;
      }
      a.rest=0; a.planIn=0;
    });
    return true;
  }
  // Dawn and dusk are events for everyone: the animals of the coming hours wake in their dens and set
  // out (the reptiles to warm up), those of the hours ending make for cover.
  function turnOfDay(dawn) {
    for(const a of actors) {
      const waking=dawn!==a.nightActive;
      if(waking && a.rest>0 && (a.restFor==='den' || a.restFor==='shelter' || a.restFor==='seek cover')) a.rest=Math.min(a.rest,.4+a.phase*.2);
      a.nextFurniture=Math.min(a.nextFurniture ?? 0,clock+(waking ? 2+a.phase*.4 : 0));
      // Those going to sleep choose their way to cover at once, wherever they were heading.
      if(!waking && a.visible && !a.cargo && !a.flies && !a.swims && !a.onSupport && !a.climbTarget && !a.stemClimb && !a.web && !a.buzz && a.rest<=0) {
        a.visit=null; destination(a); a.planIn=0;
      }
    }
  }
  function update(delta,day) {
    const changed=daylight>=.35 !== day>=.35;
    daylight=day;
    if(changed && clock>1) turnOfDay(day>=.35);
    // While furniture is dragged in the editor its index is rebuilt a few times a second, not every frame.
    const moved=clock>=refreshAt && scenery.refresh();
    if(moved) {
      forest?.refresh();
      for(const a of actors) if(a.support?.feeding && !a.onSupport) { a.support=null; a.plantPerch=false; }
      pools=null; refreshAt=clock+.25; footprints.clear();
      // Something has changed: the curious will come and look where the furniture now stands.
      for(const node of decorations) {
        const was=placedAt.get(node);
        if(!was || Math.hypot(was.x-node.position.x,was.z-node.position.z)>.05) lastMoved={ x:node.position.x, z:node.position.z, at:clock };
        placedAt.set(node,{ x:node.position.x, z:node.position.z });
      }
      // The furniture's perches and branches move with it: whoever sat on one steps or flies off,
      // and the supports are found again where the furniture now stands.
      // The ways in to the perches are looked for again: the furniture may now stand across one.
      for(const path of supports) path.approaches=null;
      for(const path of fruitPerches) path.approaches=null;
      for(const a of actors) {
        if(a.asleepInCover) { a.rest=0; a.asleepInCover=false; a.sleepAfter=clock+5; }
        if(a.refuge) leaveRefuge(a);
        if(a.duel) a.duel=null;
        if(a.followBranch) a.followBranch=null;
        if(a.bath) {
          a.bath=null; a.rest=0; a.intent='explore'; a.planIn=0;
          if(!a.onSupport) {
            a.floor=floorAt(a.x,a.z);
            const ground=baseHeight(a,a.floor);
            a.climbOffset=a.base-ground; a.base=ground; a.climbHold=0;
          }
        }
        if(a.antField) { a.antField=null; a.antLoad=false; a.thinkAt=0; }
        if(a.visit?.place) { a.visit=null; a.desertAt=0; a.thinkAt=0; a.intent='explore'; }
        if(planet) {
          a.circuitSite=a.crossing=null; a.nextSite=0;
          if(a.visit?.site) { a.visit=null; a.thinkAt=0; a.intent='explore'; }
        }
        if(a.visit?.intent==='litter' || a.visit?.intent==='fruit') { a.visit=null; a.litterAt=0; a.thinkAt=0; }
        if(a.visit?.piece) { a.visit=null; a.thinkAt=0; a.intent='explore'; }
        if(a.pickYaw!==undefined) { a.pickYaw=undefined; a.rest=0; }
        if(a.shelf) a.shelf.quick=true;
        if(a.buzz?.pad?.path?.furniture || a.buzz?.pad?.dish) {
          // A moved perch cannot support the visitor. Fly back from the
          // current position, including when still on the way there.
          const f=a.buzz;
          if(f.pad.path) f.pad.path.taken=false;
          a.buzz={x0:a.x,z0:a.z,b0:a.base,x1:f.x0,z1:f.z0,b1:f.b0,time:Math.max(.35,f.time*f.u),
            height:f.height*f.u,u:0,yaw:wrap(f.yaw+Math.PI),pitch0:a.pitch};
          a.rest=0;
        }
        if(a.climbTarget?.path.furniture) dropClimb(a);
        if(a.bridge?.to.path.furniture) a.bridge=null;
        // A canopy bird on its way to a perch on the furniture picks another one.
        if((a.approach || a.plunge) && !a.onSupport && !a.glide?.leaving && a.support?.furniture) { releasePerch(a); a.returnIn=1; }
        if(!a.onSupport || !a.support?.furniture) continue;
        a.support.taken=false;
        if(a.flies) { a.departing=true; continue; }
        if(a.hops) { if(a.rockHop) a.rockHop.target.taken=false; a.rockHop=a.rockAim=null; a.jumpPhase=1; }
        const ground=baseHeight(a,floorAt(a.x,a.z));
        a.climbOffset=(a.climbOffset ?? 0)+a.base-ground; a.climbHold=0; a.base=ground;
        a.onSupport=false; a.support=null; a.planIn=0;
      }
      for(let i=supports.length-1;i>=0;i--) if(supports[i].furniture) supports.splice(i,1);
      for(const path of furnitureSupports(decorations,visibleWidth,floorAt)) supports.push(path);
      if(wet) shelves=aquaticShelves();
      // A web whose anchors moved is hung again where they now stand; the spider grows in on it, or
      // without anchors drops to the ground.
      for(const a of actors) {
        if(!WEB_SPINNERS.has(a.info.id) || habitat!=='rainforest') continue;
        const site=a.web?.site, next=webSite(a);
        if(site && next && Math.hypot(site.x-next.x,site.y-next.y,site.z-next.z)<.02) continue;
        if(!site && !next) continue;
        if(hangWeb(a)) { a.appear=0; prev(a,true); }
        else {
          a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor); a.y=a.base;
          a.heading=Math.PI/2; a.pitch=a.roll=0; a.appear=0; a.planIn=0; prev(a,true);
        }
      }
    }
    if(moved) for(const a of actors) {
      if(a.onSupport && !supportRoom(a,a.x,a.z,a.base,a.heading)) {
        a.onSupport=false; a.returnIn=8;
        if(a.hops) {
          if(a.rockHop) a.rockHop.target.taken=false;
          a.rockHop=a.rockAim=null; a.support.taken=false; a.support=null; a.jumpPhase=1;
        }
        // Pushed off its support, it steps down to the ground instead of dropping in one frame.
        if(!a.flies) {
          if(a.support) { a.support.taken=false; a.support=null; }
          const ground=baseHeight(a,floorAt(a.x,a.z));
          a.climbOffset=(a.climbOffset ?? 0)+a.base-ground; a.climbHold=0; a.base=ground;
        }
      }
      if(!a.onSupport && (!a.visible || !obstacleFree(a,a.x,a.z,a.base,a.x,a.z,a.base,a.heading))) {
        // Furniture set down on top of an animal: it walks out of it to the nearest free spot, and is
        // only moved elsewhere when there is none nearby.
        const out=a.visible ? freeSpotNear(a) : null;
        if(out) {
          a.goalX=out.x; a.goalZ=out.y; a.rest=0; a.planIn=0; a.intent='explore'; a.thinkAt=clock+2; a.touchX=null;
          a.ghostUntil=clock+.6+Math.hypot(out.x-a.x,out.y-a.z)/Math.max(.12,a.gait[0]*a.pace*.6); a.ghostReason='moved';
          continue;
        }
        const wasVisible=a.visible;
        clearSpawn(a); a.floor=floorAt(a.x,a.z); a.base=baseHeight(a,a.floor);
        a.y=a.base+verticalMotion(a); a.velocity=0; a.turnRate=0; a.planIn=0; prev(a,true);
        if(a.visible && !wasVisible) a.appear=0;
      }
    }
    return stepper.advance(delta,()=>{
      clock+=TICK;
      food?.step(TICK);
      for(const a of actors) {
        step(a,day);
        if(desert) desert.step(a,clock,day,TICK);
        if(planet) {
          alienStep(a,TICK,clock,floorAt);
          planet.step(a,TICK,clock,day);
        }
      }
      calling=Math.max(0,calling-TICK);
    });
  }
  function setWeather(level) {
    const previous=rain;
    rain=clamp(level,0,1);
    if(forest && previous<.3 && rain>=.3) {
      for(const a of actors) if(!a.flies && !a.onSupport && !a.bath && !a.refuge) {
        if(a.visit?.host && a.intent==='fallen fruit') a.visit=null;
        if(!a.visit) { a.canopyAt=clock; a.thinkAt=clock+a.phase*.3; }
      }
    }
    if(vivarium && previous<.3 && rain>=.3) {
      for(const a of actors) if(!a.onSupport && !a.refuge && ['blueDart','redFoot'].includes(a.info.id)) {
        a.drinkNext=true; a.hostAt=clock; a.thinkAt=clock+a.phase*.3;
      }
    }
    if(vivarium && previous>=.15 && rain<.15) {
      for(const a of actors) if(a.info.id==='dayGecko' && a.onSupport && a.support.host) {
        a.lickAt=clock; a.supportWait=1.1;
      }
      for(const a of actors) if(a.info.id==='glasswing') {
        a.wetUntil=clock+42; a.leafAt=clock; a.nextVisit=clock+35;
        if(a.onSupport) a.supportWait=.2;
      }
    }
    if(!wet) return;
    if(previous<.3 && rain>=.3) {
      for(const a of actors) if(a.info.id==='amberSnail') a.stemAt=clock+a.phase;
      for(const a of actors) if(a.info.id==='spottedSalamander' && !a.refuge && !a.afraid) {
        if(a.intent==='den') { a.visit=null; a.thinkAt=clock; a.intent='explore'; }
        a.rest=Math.min(a.rest,.25);
        a.nextFurniture=clock+12;
      }
    } else if(previous>=.15 && rain<.15) {
      // When the shower subsides, emerge from cover and seek a wet stone.
      for(const a of actors) if(a.info.id==='bandedSnail') {
        a.wetUntil=clock+35;
        if(a.onSupport) a.supportWait=Math.min(a.supportWait,.3);
        else { a.rest=0; a.climbAt=clock; a.thinkAt=clock; }
      }
    }
  }
  // A meteor flashing over the alien ridges: the ground animals stop a moment and answer it with their
  // display, crests flaring, ribbons and stalkers raising their heads, hoppers sitting up.
  let lastFlash=0;
  function meteor(level) {
    const rising=level>.5 && lastFlash<=.3;
    lastFlash=level;
    if(!rising || habitat!=='alien') return;
    for(const a of actors) {
      if(!a.visible || a.flies || a.swims || a.onSupport || a.stemClimb || a.buzz || clock<(a.fleeUntil ?? 0)) continue;
      a.rest=Math.max(a.rest,.8+a.phase*.12); a.socialPending=true; frighten(a,.15);
    }
  }
  // For the motion audit and the diagnostics: whether an animal stands inside the scenery or another resident.
  function probe(a,margin=-.02) {
    if(!a.visible) return {scenery:false,animal:null};
    const inside=!a.onSupport && !obstacleFree(a,a.x,a.z,a.base,a.x,a.z,a.base,a.heading,true);
    population.near(a.x,a.z,a.radius+largest+.2,a,spawnNeighbors);
    const animal=spawnNeighbors.find(b=>b.visible && intersects(a,a.x,a.z,a.base,a.heading,b,margin)) ?? null;
    return {scenery:inside,animal,ghost:clock<a.ghostUntil ? a.ghostReason : null};
  }
  // What an animal is doing, for the diagnostics layer and the motion audit: a declared rest is not a stall.
  function stateOf(a) {
    if(!a.visible) return 'hidden';
    if(a.bridge || a.climbTarget?.stage===2) return 'climb';
    if(a.onSupport) return 'support';
    if(a.hops && a.jumpPhase===1 && a.loadingJump && a.load>0 && a.load<1) return 'crouch';
    if(clock<a.ghostUntil) return 'pass';
    if(a.maneuver) return 'escape';
    if(clock<a.fleeUntil) return 'flee';
    if(a.rest>0 || a.velocity<.03) return 'rest';
    return 'walk';
  }
  // The webs hung, for drawing: their sites and how much each is shaking, and a number that changes
  // whenever one is hung again.
  const webs=()=>actors.filter(a=>a.web).map(a=>a.web);
  return {start,update,attract,food,setWeather,meteor,probe,stateOf,webs,webVersion:()=>webVersion,now:()=>clock,
    isAttracted:()=>calling>0 || Boolean(food?.active())};
}

// The species tables, for the tests that check every piece they name exists.
export { HAUNTS, DEN_TYPES, BASK_TYPES };
