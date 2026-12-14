// What each piece of furniture and each tall plant offers the animals, declared in one place: water to
// drink, a den to sleep or shelter in, warm stone to bask on, a nest for ants, light that draws the alien
// fliers at night, cover for frightened fish, an anchor for a spider's web, a current that carries the
// swimmers, a support that sags under a load, leaves, fibres or water that answer a passing animal.
// Species that use a piece in their own way (a chuckwalla in the talus, a turtle on the log) are listed in
// the locomotion's DEN_TYPES, BASK_TYPES and HAUNTS.
export const OFFERS = Object.freeze({
  water: ['clayBowl', 'springBowl', 'tapirPool', 'spring', 'clayLick'],
  den: ['burrow', 'cork', 'limestoneCave', 'cocoHide', 'mudHollow', 'clayPot', 'eelTrap', 'termite', 'tangle', 'cocoaPods', 'overhang'],
  bask: ['sunShelf', 'mesa', 'roadstone'],
  nest: ['sandNest', 'termite', 'burrow'],
  light: ['lantern', 'starfruit', 'ionGeode', 'crystalField', 'prism', 'orb'],
  fishCover: ['mangrove', 'eelTrap', 'clayPot', 'wetShelf', 'wetLog', 'rootBridge'],
  webAnchor: ['buttress', 'liana', 'figRoots', 'monkeyLadder', 'treeFern', 'banana', 'fanPalm', 'epiphyte'],
  current: ['spring', 'dam'],
  // Supports that sag under an animal's weight and swing back.
  sway: ['lianaBridge', 'liana', 'monkeyLadder'],
  // Ground pieces that answer an animal passing through or drinking: leaves that lift, nest fibres that
  // shiver, water that rings out.
  stir: ['leafLitter', 'riverCache', 'reedNest', 'tapirPool', 'clayBowl', 'springBowl'],
});

// The pieces offering one thing, as a set of furniture names.
export function offering(kind) {
  return new Set(OFFERS[kind] ?? []);
}

// Everything one piece of furniture offers.
export function offersOf(name) {
  return Object.keys(OFFERS).filter((kind) => OFFERS[kind].includes(name));
}
