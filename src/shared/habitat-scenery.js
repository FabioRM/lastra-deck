'use strict';

{
  // Labels, growth forms and colours travel together so every editor choice has a model.
  function scenery(plants, objects, defaults) {
    const labels = (rows) => Object.fromEntries(rows.map(([id, label]) => [id, label]));
    const models = (rows) => Object.fromEntries(rows.map(([id, , , form, color, accent, size]) =>
      [id, { id, form, color, accent, size }]));
    return {
      plants: labels(plants), decorations: labels(objects), plantModels: models(plants), objectModels: models(objects),
      italian: Object.fromEntries([...plants, ...objects].map(([, label, name]) => [label, name])),
      defaultDecorations: defaults.map(([type, x, depth, size, rotation]) => ({ type, x, depth, size, rotation })),
    };
  }

  const SCENERY = {
    terrarium: scenery([
      ['saguaro','Saguaro cactus','Cactus saguaro','saguaro','#5b8465','#ffe4aa',2.4],
      ['pricklyPear','Prickly pear','Fico d’India','paddle','#73925a','#ca4755',1.25],
      ['barrel','Golden barrel cactus','Cuscino della suocera','barrel','#71914d','#eed77e',.85],
      ['agave','Blue agave','Agave blu','agave','#7c9f9e','#496762',1.25],
      ['aloe','Coral aloe','Aloe corallina','succulent','#83a681','#e48052',.8],
      ['yucca','Soaptree yucca','Yucca saponaria','yucca','#848963','#ede1b5',1.5],
      ['ocotillo','Ocotillo','Ocotillo','cane','#807956','#ed6544',2.0],
      ['brittlebush','Yellow brittlebush','Encelia farinosa','wildflower','#a5ac8d','#faca4d',1.0],
      ['grama','Blue grama grass','Grama blu','grass','#b6a36a','#d2b37b',.7],
      ['stoneplant','Living stones','Pietre viventi','stoneplant','#a69979','#ffde7a',.46],
    ], [
      ['mesa','Sandstone butte','Torrione di arenaria','mesa','#bb7350','#df9c6a',1.5],
      ['sandArch','Wind-carved arch','Arco eolico','arch','#bc8059','#d89e72',1.3],
      ['talus','Desert talus','Ghiaione desertico','talus','#957258','#cda185',1.0],
      ['sunShelf','Basking slab','Lastra al sole','shelf','#b58061','#d5a77d',1.0],
      ['cork','Hollow cork tube','Tubo di sughero','log','#795a43','#c79e70',.94],
      ['brushwood','Dry mesquite','Ramo di mesquite','snag','#846951','#bd9672',1.1],
      ['burrow','Burrow entrance','Ingresso di tana','burrow','#ae7857','#d59d68',.9],
      ['agate','Agate seam','Vena di agata','crystals','#c58971','#e8b3a5',.84],
      ['roadstone','Desert cairn','Ometto del deserto','cairn','#a67961','#c59b74',1.05],
      ['clayBowl','Terracotta water dish','Abbeveratoio di terracotta','bowl','#ac694b','#7ba39c',.85],
      ['ribCage','Weathered rib bones','Costole sbiancate','ribs','#deb996','#f0dab9',.96],
      ['cholla','Cholla skeleton','Scheletro di cholla','lattice','#b39b74','#e0c29a',1.05],
      ['geode','Split geode','Geode aperto','geode','#82665d','#abb5dd',.91],
      ['sandNest','Pebble nest','Nido di ciottoli','nest','#97805c','#e7c89b',.77],
    ], [['mesa',-67,72,145,15],['brushwood',35,52,134,-22],['sunShelf',72,33,90,8]]),

    vivarium: scenery([
      ['birdsNest','Bird’s nest fern','Felce nido d’uccello','rosette','#578536','#a2bd54',1.2],
      ['buttonFern','Button fern','Felce a bottoni','fern','#609753','#a6b75f',.82],
      ['fittonia','Nerve plant','Fittonia','veined','#58855d','#edaba8',.63],
      ['begonia','Polka dot begonia','Begonia maculata','veined','#3a775d','#e4d1aa',1.15],
      ['selaginella','Peacock spikemoss','Selaginella pavonina','moss','#36846d','#65bab0',.57],
      ['pothos','Marble queen pothos','Pothos variegato','aroid','#53884e','#c3cb83',1.15],
      ['jewel','Jewel orchid','Orchidea gioiello','orchid','#63504e','#efdec2',.72],
      ['miniPalm','Parlour palm','Palma da salotto','palm','#42723c','#76aa58',1.7],
      ['pitcher','Tropical pitcher plant','Nepente','pitcher','#77934c','#ad5161',1.05],
      ['bromeliad','Blushing bromeliad','Neoregelia','bromeliad','#71934b','#da5968',1.0],
    ], [
      ['limestoneCave','Limestone grotto','Grotta calcarea','burrow','#858875','#9fba77',1.38],
      ['corkTower','Cork bark tower','Torre di sughero','stump','#795b42','#ac9665',1.2],
      ['mossLog','Moss-covered log','Tronco muschioso','log','#675844','#88a762',1.1],
      ['twistRoot','Twisted grapevine','Vite contorta','roots','#74624c','#a78e63',1.24],
      ['leafLitter','Beech leaf litter','Lettiera di faggio','litter','#965a3b','#c4a26a',1.05],
      ['seedCapsules','Lotus seed pods','Capsule di loto','pods','#886f48','#a7935e',.76],
      ['shelfFungi','Turkey tail fungi','Trameti a mensola','fungi','#8b674b','#f2ca92',.92],
      ['lianaBridge','Vine bridge','Ponte di liane','bridge','#675643','#8a9c5c',1.18],
      ['fernRock','Fern boulders','Massi con felci','talus','#6c7560','#94a36b',1.2],
      ['springBowl','Spring basin','Vasca sorgiva','bowl','#88836b','#86bcaa',.97],
      ['cocoHide','Coconut hide','Rifugio di cocco','shell','#806348','#b99769',.87],
      ['bamboo','Bamboo ladder','Scala di bambù','ladder','#c7aa6c','#839659',1.0],
      ['mossSteps','Mossy steps','Gradini muschiosi','steps','#746e66','#8fa165',1.08],
      ['amber','Amber nodule','Nodulo di ambra','geode','#745f48','#e2a04b',.75],
    ], [['limestoneCave',-53,60,130,15],['corkTower',64,73,125,-20],['shelfFungi',40,32,93,0]]),

    paludarium: scenery([
      ['cattail','Broadleaf cattail','Tifa maggiore','cattail','#6b914c','#805a39',1.75],
      ['papyrus','Dwarf papyrus','Papiro nano','papyrus','#77a34c','#a5bd65',1.75],
      ['iris','Yellow flag iris','Giaggiolo acquatico','iris','#74945b','#ffd848',1.25],
      ['waterlily','White water lily','Ninfea bianca','lily','#78a06a','#f7ece0',.75],
      ['lotus','Sacred lotus','Loto sacro','lotus','#7b9f83','#ed9fad',1.25],
      ['horsetail','Water horsetail','Equiseto acquatico','cane','#547d48','#b0aa64',1.33],
      ['sedge','Tufted sedge','Carice cespitosa','grass','#88a253','#bcba67',1.05],
      ['arrowhead','Broadleaf arrowhead','Sagittaria','aroid','#638655','#d7d99d',1.12],
      ['fanwort','Fine-leaved fanwort','Cabomba a foglia fine','whorl','#73983f','#9da962',1.25],
      ['ludwigia','Red creeping primrose-willow','Ludwigia rossa','pairedStem','#947153','#c47c56',1.2],
      ['vallisneria','Spiral tape grass','Vallisneria a spirale','ribbon','#739a49','#99af63',1.6],
      ['waterMint','Water mint','Menta acquatica','wildflower','#668d5a','#c296bc',.85],
      ['pickerel','Pickerelweed','Pontederia','iris','#588e69','#9b8bea',1.0],
    ], [
      ['mangrove','Mangrove stilt roots','Radici di mangrovia','stilt','#795b49','#a38962',1.42],
      ['wetLog','Flooded hollow log','Tronco sommerso','log','#655447','#97966d',1.18],
      ['riverStones','Riverstone bank','Sponda di ciottoli','talus','#79887b','#b0a994',1.12],
      ['mudHollow','Mudskipper burrow','Tana di perioftalmo','burrow','#796950','#9d8a64',.93],
      ['wetShelf','Overhanging ledge','Cornicione sulla riva','shelf','#7a7667','#a8a88a',1.18],
      ['stepping','Crossing stones','Pietre da guado','steps','#84867a','#9a9c87',1.1],
      ['eelTrap','Woven fish trap','Nassa intrecciata','lattice','#92795a','#c1a175',1.0],
      ['stumpIsland','Cypress knee island','Pneumatofori di cipresso','knees','#846650','#a68d66',1.1],
      ['reedNest','Reed nest','Nido di canne','nest','#9b8359','#dcd2ae',.95],
      ['clayPot','Flooded clay jar','Giara allagata','jar','#ac7556','#8c9c7d',.94],
      ['rootBridge','Stream crossing log','Passerella di tronchi','bridge','#695541','#9b8059',1.28],
      ['spring','Pebble spring','Sorgente tra i sassi','bowl','#7b827a','#85bbbd',1.03],
      ['dam','Branch dam','Diga di rami','dam','#89674c','#b99b6f',1.12],
      ['shellBank','Mussel shell bank','Banco di conchiglie','pods','#736b59','#b0aa87',.75],
    ], [['mangrove',-70,74,128,18],['rootBridge',41,53,125,65],['stumpIsland',71,31,96,0]]),

    alien: scenery([
      ['helix','Helix tendrils','Viticci a elica','helix','#624c9c','#4ce9d3',1.58],
      ['prism','Prism rosette','Rosetta prismatica','agave','#669ca9','#a3eaf5',1.05],
      ['lantern','Lantern pods','Baccelli lanterna','pitcher','#555d93','#ffad72',1.35],
      ['fan','Signal fans','Ventagli di segnale','fan','#9772ab','#f5a1dd',1.4],
      ['sails','Glass sails','Vele di vetro','aroid','#4e97a0','#99e6e2',1.6],
      ['antenna','Antenna grass','Erba antenna','cattail','#a795ba','#f3be73',1.05],
      ['orb','Orb tree','Albero delle sfere','orb','#6a5386','#de96ec',2.2],
      ['tubes','Chimney polyps','Polipi a camino','chimney','#705c8f','#70d6f0',1.03],
      ['ribbons','Ribbon reeds','Canne a nastro','rosette','#a06d9a','#d6a5bf',1.3],
      ['starfruit','Starlight bulbs','Bulbi stellari','stoneplant','#746b9e','#e7d37e',.84],
    ], [
      ['basaltSpire','Basalt needle','Guglia di basalto','pillar','#5a516a','#948caa',1.55],
      ['prismGate','Prism gate','Portale prismatico','arch','#79719f','#b7a3d8',1.4],
      ['signalRelic','Signal relic','Reliquia di segnale','relic','#738196','#8bece0',1.22],
      ['ionGeode','Ion geode','Geode ionico','geode','#685678','#72d9e7',1.12],
      ['crystalField','Crystal outcrop','Affioramento cristallino','crystals','#8480ab','#c0a3ed',1.23],
      ['impact','Impact crater','Cratere da impatto','crater','#82646e','#b89183',1.16],
      ['ventStack','Sulfur chimneys','Camini di zolfo','knees','#8a756a','#d5c571',1.3],
      ['ringWreck','Broken orbital ring','Anello orbitale spezzato','ring','#696e83','#79e0e0',1.27],
      ['eggCluster','Translucent egg clutch','Nidiata traslucida','pods','#80659e','#ed9bca',.98],
      ['meteor','Iron meteorite','Meteorite ferroso','talus','#564e59','#ad877b',1.12],
      ['ribSpine','Fossil spine','Spina fossile','ribs','#ae8f93','#cfc0aa',1.16],
      ['lichenShelf','Lichen terraces','Terrazze di licheni','fungi','#796b89','#aad7c1',1.13],
      ['relay','Abandoned relay','Ripetitore abbandonato','tripod','#69697b','#e3b46e',1.36],
      ['fault','Obsidian fault','Faglia di ossidiana','shelf','#5e526a','#9d80ad',1.14],
    ], [['ringWreck',-57,67,140,-15],['basaltSpire',75,81,138,20],['ionGeode',37,31,107,6]]),

    rainforest: scenery([
      ['heliconia','Lobster-claw heliconia','Eliconia a chela','heliconia','#49804c','#ed663d',1.73],
      ['banana','Wild banana','Banano selvatico','banana','#57924e','#bac962',2.05],
      ['treeFern','Tree fern','Felce arborea','palm','#497344','#96b76b',2.05],
      ['elephantEar','Elephant ear','Orecchia d’elefante','aroid','#447650','#8cae62',1.85],
      ['ginger','Torch ginger','Zenzero torcia','iris','#4d8355','#e97c92',1.33],
      ['violetOrchid','Violet orchid','Orchidea viola','orchid','#507d50','#c283c9',1.07],
      ['calathea','Zebra calathea','Calatea zebrata','veined','#518449','#a6b76b',1.13],
      ['staghorn','Staghorn fern','Felce corna d’alce','fan','#6b9271','#aed09a',1.25],
      ['vriesea','Flaming sword bromeliad','Vriesea spada di fuoco','bromeliad','#74954b','#f87548',1.13],
      ['fanPalm','Ruffled fan palm','Palma a ventaglio','fan','#528257','#9abb6d',1.85],
    ], [
      ['buttress','Kapok buttress roots','Contrafforti di kapok','stilt','#765b48','#87976a',1.7],
      ['figRoots','Strangler fig roots','Radici di fico strangolatore','roots','#82694d','#aa9b6c',1.45],
      ['liana','Liana archway','Arco di liane','bridge','#776345','#87a366',1.35],
      ['forestLog','Nurse log','Tronco nutrice','log','#655745','#84a568',1.2],
      ['tapirPool','Forest wallow','Pozza nella foresta','bowl','#7a705b','#83aaa0',1.17],
      ['termite','Termite cathedral','Termitaio a cattedrale','knees','#9c664b','#c18c63',1.4],
      ['cocoaPods','Fallen cacao pods','Cabosse cadute','pods','#985a40','#d09b59',.9],
      ['brackets','Scarlet bracket fungi','Funghi a mensola scarlatti','fungi','#b75d42','#f5b477',1.0],
      ['monkeyLadder','Monkey ladder vine','Liana scala delle scimmie','ladder','#866746','#a38d60',1.3],
      ['tangle','Root ball','Zolla di radici','snag','#725c46','#a28563',1.25],
      ['epiphyte','Epiphyte stump','Ceppo con epifite','stump','#74604d','#87a867',1.18],
      ['riverCache','Leaf bed','Giaciglio di foglie','litter','#926a49','#bc925a',1.0],
      ['overhang','Granite overhang','Sporgenza di granito','arch','#757872','#9aab87',1.24],
      ['clayLick','Mineral lick','Deposito di sali minerali','mesa','#aa7757','#c4936d',1.03],
    ], [['buttress',-77,64,140,17],['liana',52,69,125,15],['brackets',43,29,100,-13]]),
  };
  // Keep the dry-climate specimens selectable in existing custom layouts.
  for (const id of ['buttonFern','selaginella','fittonia','birdsNest','begonia']) {
    const { vivarium, terrarium }=SCENERY;
    const label=vivarium.plants[id];
    terrarium.plants[id]=label;
    terrarium.plantModels[id]=vivarium.plantModels[id];
    terrarium.italian[label]=vivarium.italian[label];
  }
  globalThis.LastraHabitatScenery = SCENERY;
  if (typeof module === 'object') module.exports = SCENERY;
}
