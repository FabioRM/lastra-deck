'use strict';

{
  const GROUPS = {
    reptiles: 'Reptiles', amphibians: 'Amphibians', birds: 'Birds', mammals: 'Mammals', insects: 'Insects',
    arachnids: 'Arachnids', fish: 'Fish', molluscs: 'Molluscs', crustaceans: 'Crustaceans',
    invertebrates: 'Other invertebrates', alienWalkers: 'Alien walkers', alienFliers: 'Alien fliers',
    alienCrawlers: 'Alien crawlers',
  };
  const ITALIAN_GROUPS = { Reptiles: 'Rettili', Amphibians: 'Anfibi', Birds: 'Uccelli', Mammals: 'Mammiferi',
    Insects: 'Insetti', Arachnids: 'Aracnidi', Fish: 'Pesci', Molluscs: 'Molluschi', Crustaceans: 'Crostacei',
    'Other invertebrates': 'Altri invertebrati', 'Alien walkers': 'Camminatori alieni',
    'Alien fliers': 'Volatori alieni', 'Alien crawlers': 'Strisciatori alieni' };

  // The accent is used for plumage, wing eyespots, elytra and other markings on the actual model.
  const palettes = {
    sand: ['#c39561','#f7de9d'], amber: ['#ce7935','#ffc776'], ochre: ['#aa833b','#f4bd55'],
    russet: ['#975142','#e39a64'], ash: ['#758183','#cfceae'], onyx: ['#353e49','#b5b3aa'],
    umber: ['#79614a','#c4a27d'], dune: ['#af8f72','#e8c29a'], ivory: ['#ddd3b1','#544043'],
    olive: ['#738445','#c4bd6d'], leaf: ['#599448','#b9ce65'], emerald: ['#297d60','#66de97'],
    lime: ['#83b448','#d4e979'], jade: ['#398b83','#9ae3a7'], teal: ['#277e8e','#6dddda'],
    cobalt: ['#2e62a6','#6ed5ff'], azure: ['#427fba','#b9e8ff'], violet: ['#7466ab','#d6acf5'],
    plum: ['#795881','#e498cc'], rose: ['#b95d7e','#ffd3a0'], ruby: ['#b84143','#f2a94f'],
    gold: ['#e1aa3f','#fff1a7'], marigold: ['#dc8240','#ffe085'], lemon: ['#ded046','#352d38'],
    scarlet: ['#d84a36','#396aba'], fire: ['#333942','#ff923d'], poison: ['#2a3943','#e6ce48'],
    tiger: ['#ce8850','#3a3238'], snow: ['#e0e1d3','#616b76'], mint: ['#90d4ac','#f5e3a8'],
    coral: ['#d57f69','#ffe196'], lapis: ['#3b5978','#da9858'], orchid: ['#be75b6','#76e4d7'],
    comet: ['#45549b','#98ffd9'], frost: ['#789ada','#ffe5f7'], ember: ['#8d4e70','#ffc079'],
  };
  // Default silhouette, locomotion, adult scene scale and maximum number per species.
  const forms = {
    lizard: ['reptiles','walk',1.14,6], gecko: ['reptiles','walk',1.03,7], agama: ['reptiles','walk',1.26,5],
    chameleon: ['reptiles','amble',1.22,5], iguana: ['reptiles','amble',1.46,4],
    snake: ['reptiles','slither',1.29,5], viper: ['reptiles','slither',1.15,5], tortoise: ['reptiles','amble',1.13,5],
    frog: ['amphibians','hop',.79,8], toad: ['amphibians','hop',.94,6], salamander: ['amphibians','walk',.98,7],
    rodent: ['mammals','scurry',.80,6], hare: ['mammals','hop',1.18,5], fox: ['mammals','walk',1.48,3],
    monkey: ['mammals','scurry',1.32,4], tapir: ['mammals','amble',1.96,3],
    bird: ['birds','soar',1.01,8], parrot: ['birds','soar',1.23,6], toucan: ['birds','soar',1.36,5],
    hummingbird: ['birds','hover',.85,8], wader: ['birds','wade',1.36,4], kingfisher: ['birds','soar',.99,6],
    beetle: ['insects','scurry',.57,9], mantis: ['insects','walk',.72,7], ant: ['insects','scurry',.32,16],
    cricket: ['insects','hop',.53,8], butterfly: ['insects','flutter',.79,10], moth: ['insects','flutter',.76,9],
    dragonfly: ['insects','hover',.73,9], firefly: ['insects','hover',.43,12], stick: ['insects','amble',.78,8],
    spider: ['arachnids','scurry',.68,7], scorpion: ['arachnids','walk',.76,7],
    millipede: ['invertebrates','amble',.70,8], snail: ['molluscs','creep',.63,8],
    turtle: ['reptiles','swim',1.10,5], fish: ['fish','swim',.99,12], catfish: ['fish','swim',1.10,8],
    newt: ['amphibians','swim',.98,7], crab: ['crustaceans','wade',.95,7], shrimp: ['crustaceans','swim',.76,10],
    strider: ['alienWalkers','walk',1.48,5], grazer: ['alienWalkers','amble',1.48,5],
    spire: ['alienWalkers','walk',1.32,6], hopper: ['alienWalkers','hop',1.12,8],
    sail: ['alienFliers','soar',1.39,7], orb: ['alienFliers','hover',1.12,8], petal: ['alienFliers','flutter',1.15,9],
    ribbon: ['alienCrawlers','slither',1.35,7], trilobe: ['alienCrawlers','amble',1.05,8],
    stalker: ['alienCrawlers','scurry',1.19,7],
  };

  // Species whose way of moving differs from the rest of their form: sprinting lizards, slow
  // tarantulas and heavy beetles, a hovering hawk moth, tree frogs and harlequins that walk, and the
  // ground birds (finch, wheatear, wagtail, pitta) that hop about the ground with short flights.
  const GAITS = {
    zebraTail: 'scurry', collaredLizard: 'scurry', blondTarantula: 'amble', redKnee: 'amble', blueBeetle: 'amble',
    finch: 'hop', wheatear: 'hop', yellowWagtail: 'hop', pitta: 'hop',
    sphinxMoth: 'hover', milkFrog: 'amble', redEye: 'amble', tomatoFrog: 'amble', hornedFrog: 'amble',
    fireSalamander: 'amble', tigerSalamander: 'amble', spottedSalamander: 'amble', pinkToe: 'amble', orchidMantis: 'amble', flowerMantis: 'amble',
    sunBeetle: 'amble', flowerChafer: 'amble', rainbowStag: 'amble', regalJumping: 'hop', basilisk: 'scurry',
    harlequinFrog: 'walk', splendidLeaf: 'amble', goldenOrb: 'amble', hercules: 'amble', goliath: 'amble', scarab: 'amble',
  };
  const SPECIES = {};
  const STOCK = {};
  // One row per species: stable id, English and Italian names, palette, markings, optional relative scale.
  function register(habitat, families, initialStock) {
    const species = {};
    for (const [form, rows] of Object.entries(families)) {
      const [group, movement, scale, max] = forms[form];
      for (const [id,label,it,palette,pattern = 'plain',relativeSize = 1] of rows) {
        const [color,accent] = palettes[palette];
        species[id] = { id,label,it,group,max,form,movement: GAITS[id] ?? movement,color,accent,pattern,size: scale * relativeSize };
      }
    }
    SPECIES[habitat] = species;
    STOCK[habitat] = initialStock;
  }

  register('terrarium', {
    gecko: [
      ['leopardGecko','Leopard gecko','Geco leopardino','gold','rosettes'],
      ['bandedGecko','Western banded gecko','Geco fasciato occidentale','sand','bands',.82],
      ['knobtail','Knob-tailed gecko','Geco dalla coda a pomello','russet','spots'],
      ['helmetGecko','Helmeted gecko','Geco dall’elmo','ochre','flecks'],
    ],
    agama: [
      ['beardedDragon','Bearded dragon','Drago barbuto','amber','chevrons'],
      ['spinyAgama','Spiny agama','Agama spinosa','tiger','bands'],
      ['redAgama','Red-headed agama','Agama dalla testa rossa','lapis','mask'],
      ['collaredLizard','Collared lizard','Iguana dal collare','jade','bands'],
    ],
    lizard: [
      ['sandSkink','Sandfish skink','Scinco delle sabbie','sand','bands',.87],
      ['whiptail','Tiger whiptail','Lucertola dalla coda a frusta','olive','stripes'],
      ['zebraTail','Zebra-tailed lizard','Lucertola dalla coda zebrata','ash','bands'],
      ['blueTongue','Blue-tongued skink','Scinco dalla lingua blu','umber','chevrons',1.17],
    ],
    iguana: [
      ['desertIguana','Desert iguana','Iguana del deserto','ivory','flecks'],
      ['chuckwalla','Common chuckwalla','Chuckwalla comune','onyx','mask'],
    ],
    snake: [
      ['sandBoa','Kenyan sand boa','Boa delle sabbie del Kenya','amber','rosettes'],
      ['rosyBoa','Rosy boa','Boa rosato','rose','stripes'],
      ['kingSnake','California kingsnake','Serpente reale della California','onyx','bands'],
    ],
    viper: [
      ['hornedViper','Saharan horned viper','Vipera cornuta del Sahara','dune','chevrons'],
      ['sidewinder','Sidewinder','Crotalo ceraste','sand','spots'],
    ],
    tortoise: [
      ['desertTortoise','Desert tortoise','Testuggine del deserto','umber','rosettes'],
      ['starTortoise','Indian star tortoise','Testuggine stellata indiana','poison','stripes'],
      ['pancakeTortoise','Pancake tortoise','Testuggine frittella','ochre','spots',.84],
    ],
    rodent: [
      ['jerboa','Lesser Egyptian jerboa','Gerboa del deserto','sand','plain'],
      ['gerbil','Mongolian gerbil','Gerbillo della Mongolia','dune','plain'],
      ['kangarooRat','Merriam’s kangaroo rat','Ratto canguro di Merriam','ivory','mask'],
    ],
    hare: [['jackrabbit','Black-tailed jackrabbit','Lepre dalla coda nera','ash','mask']],
    fox: [['fennec','Fennec fox','Fennec','sand','mask',.72]],
    bird: [
      ['finch','Zebra finch','Diamante mandarino','ash','chevrons'],
      ['wheatear','Desert wheatear','Monachella del deserto','dune','mask'],
    ],
    beetle: [
      ['blueBeetle','Blue death-feigning beetle','Coleottero blu del deserto','azure','flecks'],
      ['duneBeetle','Dune darkling beetle','Tenebrionide delle dune','onyx','stripes'],
      ['jewelBeetle','Desert jewel beetle','Buprestide del deserto','emerald','spots'],
    ],
    ant: [['harvesterAnt','Red harvester ant','Formica mietitrice rossa','russet','plain']],
    cricket: [['desertLocust','Desert locust','Locusta del deserto','lemon','bands']],
    moth: [['sphinxMoth','White-lined sphinx moth','Sfinge dalle linee bianche','umber','stripes']],
    scorpion: [
      ['desertHairy','Giant desert hairy scorpion','Scorpione peloso del deserto','ochre','mask'],
      ['barkScorpion','Arizona bark scorpion','Scorpione della corteccia','amber','plain',.8],
      ['rockScorpion','Flat rock scorpion','Scorpione delle rocce','onyx','bands'],
    ],
    spider: [
      ['blondTarantula','Arizona blond tarantula','Tarantola bionda dell’Arizona','sand','mask'],
      ['redKnee','Mexican red-knee tarantula','Tarantola dalle ginocchia rosse','fire','bands'],
    ],
    millipede: [['desertMillipede','Giant desert millipede','Millepiedi gigante del deserto','russet','bands']],
  }, { leopardGecko:3,beardedDragon:2,collaredLizard:2,sandBoa:2,starTortoise:2,jerboa:3,
    fennec:1,finch:4,blueBeetle:5,desertLocust:3,sphinxMoth:4,desertHairy:2 });

  register('vivarium', {
    frog: [
      ['blueDart','Blue poison dart frog','Dendrobate azzurro','cobalt','spots'],
      ['goldDart','Golden poison frog','Rana dorata','gold','plain'],
      ['bumblebeeDart','Bumblebee poison frog','Dendrobate giallonero','poison','bands'],
      ['strawberryDart','Strawberry poison frog','Rana fragola','scarlet','spots',.72],
      ['milkFrog','Amazon milk frog','Raganella del latte','mint','bands'],
      ['redEye','Red-eyed tree frog','Raganella dagli occhi rossi','leaf','stripes'],
    ],
    toad: [
      ['tomatoFrog','Tomato frog','Rana pomodoro','ruby','plain'],
      ['hornedFrog','Ornate horned frog','Ceratofride ornata','olive','rosettes'],
    ],
    salamander: [
      ['fireSalamander','Fire salamander','Salamandra pezzata','poison','spots'],
      ['tigerSalamander','Tiger salamander','Salamandra tigre','ochre','bands'],
    ],
    gecko: [
      ['dayGecko','Giant day gecko','Geco diurno gigante','leaf','spots'],
      ['electricGecko','Electric blue day gecko','Geco blu elettrico','cobalt','mask',.62],
      ['crestedGecko','Crested gecko','Geco crestato','amber','chevrons'],
      ['leafGecko','Leaf-tailed gecko','Geco dalla coda a foglia','umber','flecks'],
    ],
    lizard: [
      ['greenAnole','Green anole','Anolide verde','lime','stripes'],
      ['fireSkink','Fire skink','Scinco di fuoco','ruby','bands'],
      ['emeraldSwift','Emerald swift','Lucertola smeraldo','emerald','chevrons'],
    ],
    chameleon: [
      ['pantherChameleon','Panther chameleon','Camaleonte pantera','teal','bands'],
      ['carpetChameleon','Carpet chameleon','Camaleonte tappeto','lime','rosettes',.8],
    ],
    snake: [
      ['greenPython','Green tree python','Pitone verde arboricolo','leaf','spots'],
      ['cornSnake','Corn snake','Serpente del grano','russet','rosettes'],
    ],
    tortoise: [['redFoot','Red-footed tortoise','Testuggine dalle zampe rosse','fire','rosettes']],
    mantis: [
      ['orchidMantis','Orchid mantis','Mantide orchidea','rose','plain'],
      ['flowerMantis','Spiny flower mantis','Mantide fiore spinosa','mint','spots'],
    ],
    stick: [
      ['leafInsect','Walking leaf','Insetto foglia','leaf','stripes'],
      ['jungleNymph','Malaysian jungle nymph','Insetto stecco gigante malese','olive','chevrons'],
    ],
    beetle: [
      ['sunBeetle','Sun beetle','Cetonia del sole','ochre','rosettes'],
      ['rainbowStag','Rainbow stag beetle','Cervo volante arcobaleno','jade','stripes'],
      ['flowerChafer','Spotted flower chafer','Cetonia punteggiata','onyx','spots'],
    ],
    butterfly: [
      ['glasswing','Glasswing butterfly','Farfalla di vetro','ivory','mask'],
      ['paperKite','Paper kite butterfly','Farfalla carta di riso','snow','spots'],
    ],
    moth: [['atlasMoth','Atlas moth','Falena atlante','russet','rosettes']],
    cricket: [['greenKatydid','Great green bush-cricket','Cavalletta verde','lime','stripes']],
    spider: [
      ['regalJumping','Regal jumping spider','Ragno saltatore regale','onyx','spots'],
      ['pinkToe','Pinktoe tarantula','Tarantola dalle dita rosa','plum','bands'],
    ],
    scorpion: [['emperor','Emperor scorpion','Scorpione imperatore','onyx','plain']],
    millipede: [
      ['giantMillipede','African giant millipede','Millepiedi gigante africano','umber','bands'],
      ['bumbleMillipede','Bumblebee millipede','Millepiedi giallonero','poison','bands'],
    ],
    snail: [
      ['forestSnail','Giant African land snail','Chiocciola gigante africana','umber','bands'],
      ['cubanSnail','Painted Cuban snail','Chiocciola dipinta cubana','rose','stripes'],
    ],
    ant: [['weaverAnt','Asian weaver ant','Formica tessitrice asiatica','amber','plain']],
    firefly: [['lanternFirefly','Large Japanese firefly','Lucciola giapponese','fire','mask']],
  }, { blueDart:4,bumblebeeDart:3,redEye:2,dayGecko:3,crestedGecko:2,pantherChameleon:2,
    orchidMantis:3,rainbowStag:4,paperKite:4,atlasMoth:2,cubanSnail:3,lanternFirefly:4 });

  register('paludarium', {
    frog: [
      ['reedFrog','Painted reed frog','Raganella delle canne dipinta','jade','stripes'],
      ['marshFrog','Marsh frog','Rana di palude','olive','spots'],
      ['glassFrog','Emerald glass frog','Rana di vetro smeraldo','mint','spots'],
      ['leopardFrog','Northern leopard frog','Rana leopardo','leaf','rosettes'],
    ],
    toad: [['belliedToad','Oriental fire-bellied toad','Ululone orientale','leaf','spots']],
    salamander: [['spottedSalamander','Spotted salamander','Salamandra maculata','poison','spots']],
    newt: [
      ['alpineNewt','Alpine newt','Tritone alpestre','lapis','spots'],
      ['paddletail','Paddle-tail newt','Tritone dalla coda a pagaia','russet','bands'],
      ['ribbedNewt','Iberian ribbed newt','Tritone delle coste iberico','umber','flecks'],
    ],
    turtle: [
      ['paintedTurtle','Painted turtle','Testuggine palustre dipinta','fire','stripes'],
      ['spottedTurtle','Spotted turtle','Testuggine palustre punteggiata','poison','spots',.8],
      ['muskTurtle','Common musk turtle','Tartaruga del muschio','olive','mask'],
    ],
    lizard: [
      ['waterSkink','Eastern water skink','Scinco d’acqua orientale','ochre','stripes'],
      ['crocSkink','Red-eyed crocodile skink','Scinco coccodrillo','fire','mask'],
    ],
    agama: [['waterDragon','Chinese water dragon','Drago d’acqua cinese','leaf','bands']],
    snake: [
      ['grassSnake','Barred grass snake','Natrice dal collare','ash','bands'],
      ['ribbonSnake','Eastern ribbon snake','Serpente nastro orientale','olive','stripes'],
    ],
    fish: [
      ['pearlDanio','Celestial pearl danio','Danio perla celeste','lapis','spots'],
      ['ricefish','Japanese rice fish','Medaka giapponese','gold','plain',.82],
      ['mosquitoRasbora','Chili rasbora','Rasbora peperoncino','ruby','stripes',.62],
      ['rainbowfish','Forktail rainbowfish','Pesce arcobaleno coda forcuta','lemon','mask'],
      ['killifish','Blue lyretail killifish','Killifish coda a lira','teal','spots'],
    ],
    catfish: [
      ['stoneLoach','Stone loach','Cobite barbatello','umber','rosettes'],
      ['pandaCory','Panda corydoras','Coridora panda','ivory','mask'],
    ],
    crab: [
      ['vampireCrab','Vampire crab','Granchio vampiro','violet','mask'],
      ['redClawCrab','Red-clawed crab','Granchio dalle chele rosse','ruby','mask'],
      ['fiddlerCrab','Fiddler crab','Granchio violinista','amber','mask'],
    ],
    shrimp: [
      ['amano','Amano shrimp','Gamberetto Amano','ash','spots'],
      ['beeShrimp','Crystal red shrimp','Gamberetto cristallo rosso','ivory','bands'],
    ],
    dragonfly: [
      ['emperorDragonfly','Emperor dragonfly','Imperatore azzurro','azure','bands'],
      ['demoiselle','Banded demoiselle','Damigella splendida','teal','mask'],
      ['scarletDarter','Scarlet darter','Libellula scarlatta','ruby','mask'],
    ],
    butterfly: [['peacock','European peacock','Vanessa io','russet','rosettes']],
    firefly: [['wetlandFirefly','Wetland firefly','Lucciola di palude','poison','mask']],
    beetle: [['reedBeetle','Reed beetle','Coleottero delle canne','emerald','stripes']],
    bird: [['yellowWagtail','Western yellow wagtail','Cutrettola','lemon','mask']],
    kingfisher: [['riverKingfisher','Common kingfisher','Martin pescatore','lapis','mask']],
    wader: [
      ['egret','Little egret','Garzetta','snow','plain'],
      ['greenHeron','Green heron','Airone verde','emerald','stripes'],
    ],
    snail: [
      ['amberSnail','Amber snail','Chiocciola d’ambra','amber','plain'],
      ['bandedSnail','White-lipped snail','Chiocciola dal labbro bianco','ivory','bands'],
    ],
  }, { reedFrog:3,leopardFrog:2,alpineNewt:3,paintedTurtle:2,pearlDanio:7,rainbowfish:4,
    pandaCory:3,amano:4,beeShrimp:3,vampireCrab:3,emperorDragonfly:3,scarletDarter:2,riverKingfisher:2,egret:1 });

  register('alien', {
    strider: [
      ['prismStrider','Prism strider','Trampoliere prismatico','orchid','stripes'],
      ['duskStrider','Dusk strider','Trampoliere del crepuscolo','ember','spots'],
      ['iceStilt','Ice stilt','Trampoliere dei ghiacci','frost','mask'],
      ['amberStilt','Amber stilt','Trampoliere d’ambra','amber','bands'],
    ],
    grazer: [
      ['shieldGrazer','Shield grazer','Pascolatore scudato','jade','rosettes'],
      ['crownback','Crownback','Dorso coronato','comet','chevrons'],
      ['sulphurGrazer','Sulphur grazer','Pascolatore di zolfo','lemon','spots'],
      ['cinderback','Cinderback','Dorso di cenere','fire','bands'],
    ],
    spire: [
      ['turretWalker','Turret walker','Camminatore a torretta','cobalt','spots'],
      ['dawnSpire','Dawn spire','Guglia dell’alba','rose','bands'],
      ['needleWalker','Needle walker','Camminatore ad ago','emerald','stripes'],
      ['saltSpire','Salt spire','Guglia di sale','ivory','chevrons'],
    ],
    hopper: [
      ['pulseHopper','Pulse hopper','Saltatore pulsante','violet','bands'],
      ['pollenHopper','Pollen hopper','Saltatore del polline','gold','mask'],
      ['mossHopper','Moss hopper','Saltatore del muschio','lime','spots'],
      ['plasmaHopper','Plasma hopper','Saltatore al plasma','orchid','rosettes'],
    ],
    sail: [
      ['nebulaSail','Nebula sail','Vela di nebulosa','comet','rosettes'],
      ['sunSail','Solar sailwing','Ala a vela solare','marigold','chevrons'],
      ['iceKite','Ice kite','Aquilone di ghiaccio','frost','bands'],
      ['violetKite','Violet kite','Aquilone violetto','plum','stripes'],
    ],
    orb: [
      ['lanternOrb','Lantern orb','Sfera lanterna','mint','bands'],
      ['carbonOrb','Carbon orb','Sfera di carbonio','fire','stripes'],
      ['amethystOrb','Amethyst orb','Sfera di ametista','violet','spots'],
      ['pearlOrb','Pearl orb','Sfera di perla','snow','rosettes'],
    ],
    petal: [
      ['orchidRay','Orchid ray','Raggio orchidea','orchid','mask'],
      ['copperBloom','Copper bloomwing','Ala floreale di rame','ember','rosettes'],
      ['glacierBloom','Glacier bloomwing','Ala floreale glaciale','azure','chevrons'],
      ['auroraPetal','Aurora petal','Petalo di aurora','jade','stripes'],
    ],
    ribbon: [
      ['ribbonWorm','Aurora ribbonworm','Verme nastro dell’aurora','teal','bands'],
      ['coralRibbon','Coral ribbonworm','Verme nastro corallino','coral','spots'],
      ['shaleRibbon','Shale ribbonworm','Verme nastro di scisto','ash','chevrons'],
      ['cinderRibbon','Cinder ribbonworm','Verme nastro di brace','fire','stripes'],
    ],
    trilobe: [
      ['mirrorTrilobe','Mirror trilobe','Trilobato a specchio','frost','chevrons'],
      ['magmaTrilobe','Magma trilobe','Trilobato magmatico','ember','bands'],
      ['jadeTrilobe','Jade trilobe','Trilobato di giada','jade','stripes'],
      ['duneTrilobe','Dune trilobe','Trilobato delle dune','sand','spots'],
    ],
    stalker: [
      ['crystalStalker','Crystal stalker','Predatore di cristallo','comet','spots'],
      ['roseStalker','Rose stalker','Predatore rosato','rose','mask'],
      ['nightStalker','Obsidian stalker','Predatore di ossidiana','onyx','bands'],
      ['acidStalker','Acid stalker','Predatore acido','lemon','stripes'],
    ],
  }, { prismStrider:3,shieldGrazer:3,dawnSpire:2,pulseHopper:3,nebulaSail:3,iceKite:2,
    lanternOrb:4,orchidRay:3,ribbonWorm:3,mirrorTrilobe:4,crystalStalker:3 });

  register('rainforest', {
    parrot: [
      ['scarletMacaw','Scarlet macaw','Ara scarlatta','scarlet','bands'],
      ['blueMacaw','Blue-and-yellow macaw','Ara gialloblu','lapis','mask'],
      ['eclectus','Eclectus parrot','Pappagallo eclettico','emerald','mask'],
      ['sunConure','Sun parakeet','Conuro del sole','marigold','chevrons',.84],
    ],
    toucan: [
      ['toco','Toco toucan','Tucano toco','fire','mask'],
      ['keelToucan','Keel-billed toucan','Tucano carenato','lemon','bands'],
      ['aracari','Collared aracari','Aracari dal collare','olive','bands',.82],
    ],
    hummingbird: [
      ['woodnymph','Crowned woodnymph','Ninfa dei boschi coronata','violet','mask'],
      ['hermitHummer','Long-billed hermit','Eremita beccolungo','olive','stripes'],
      ['thorntail','Green thorntail','Colibrì codaspina verde','emerald','mask'],
    ],
    bird: [['cotinga','Spangled cotinga','Cotinga stellata','azure','spots'],['pitta','Blue-winged pitta','Pitta dalle ali blu','lapis','mask']],
    monkey: [
      ['marmoset','Common marmoset','Uistitì dai pennacchi bianchi','ash','bands',.66],
      ['tamarin','Golden lion tamarin','Leontocebo rosalia','marigold','plain'],
      ['squirrelMonkey','Squirrel monkey','Scimmia scoiattolo','olive','mask'],
    ],
    tapir: [['lowlandTapir','Lowland tapir','Tapiro sudamericano','umber','mask']],
    rodent: [['agouti','Red-rumped agouti','Aguti dalla groppa rossa','russet','plain']],
    iguana: [
      ['greenIguana','Green iguana','Iguana verde','leaf','bands'],
      ['basilisk','Plumed basilisk','Basilisco piumato','lime','spots'],
    ],
    gecko: [['tokay','Tokay gecko','Geco tokay','lapis','spots']],
    snake: [
      ['treeBoa','Emerald tree boa','Boa smeraldino','leaf','chevrons'],
      ['rainbowBoa','Rainbow boa','Boa arcobaleno','amber','rosettes'],
    ],
    viper: [['eyelashViper','Eyelash viper','Vipera dalle ciglia','gold','flecks']],
    frog: [
      ['amazonDart','Amazonian poison frog','Rana velenosa amazzonica','amber','stripes'],
      ['splendidLeaf','Splendid leaf frog','Raganella foglia splendida','jade','mask'],
      ['harlequinFrog','Variable harlequin frog','Rana arlecchino variabile','poison','chevrons'],
    ],
    butterfly: [
      ['blueMorpho','Blue morpho','Morfo blu','cobalt','mask'],
      ['owlButterfly','Owl butterfly','Farfalla civetta','umber','rosettes'],
      ['postman','Postman butterfly','Farfalla postino','fire','bands'],
      ['birdwing','Rajah Brooke’s birdwing','Farfalla di Rajah Brooke','emerald','chevrons'],
    ],
    moth: [['cometMoth','Madagascan comet moth','Falena cometa del Madagascar','lemon','rosettes']],
    mantis: [['jungleMantis','Giant Asian mantis','Mantide gigante asiatica','leaf','stripes']],
    beetle: [
      ['hercules','Hercules beetle','Scarabeo Ercole','ochre','spots'],
      ['goliath','Goliath beetle','Scarabeo Golia','ivory','stripes'],
      ['scarab','Emerald scarab','Scarabeo smeraldo','emerald','plain'],
    ],
    ant: [['leafcutter','Leafcutter ant','Formica tagliafoglie','russet','plain']],
    stick: [['twigInsect','Giant walking stick','Insetto stecco gigante','umber','flecks']],
    spider: [['goldenOrb','Golden silk orb-weaver','Nefila dalla seta dorata','gold','bands']],
    firefly: [['canopyFirefly','Canopy firefly','Lucciola della volta forestale','poison','mask']],
    snail: [['treeSnail','Emerald green tree snail','Chiocciola arboricola smeraldo','emerald','stripes']],
    millipede: [['oliveMillipede','Giant olive millipede','Millepiedi oliva gigante','olive','bands']],
  }, { scarletMacaw:2,toco:2,woodnymph:4,cotinga:2,tamarin:2,lowlandTapir:1,greenIguana:2,
    amazonDart:4,blueMorpho:5,owlButterfly:3,hercules:3,leafcutter:6,canopyFirefly:4 });

  const catalog = { SPECIES,STOCK,GROUPS,ITALIAN_GROUPS };
  if (typeof module === 'object') module.exports = catalog;
  else window.LastraHabitatFauna = catalog;
}
