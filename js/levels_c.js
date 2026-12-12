'use strict';
// Jacob's Zombie Outbreak, v0.7: The Highway, a driving level (between The Airport and Army Bunker, js/level_order.js).
// You drive a pickup truck the whole level (js/vehicle.js): `vehicle: 'truck'`. Same level format and legend as
// js/levels.js (CLAUDE.md, "js/levels.js - the maps"). In short:
//   walls: '#' and capitals (not R B Y) -> `walls`   floors: . floor/ceil   , outdoors (outFloor, sky)   : floor2/ceil2
//   doors: + door  1 red  2 blue  3 yellow  = exit (opens when the boss is dead)  % secret wall
//   @ start  & boss  R B Y keycards   zombies: w walker r runner c crawler u brute f bloater s spitter x bomb carrier
//   q riot e screamer d dog   items: h health j medkit a armor b bullets l shells p rockets y fuel z cells n grenades
//   * coins $ coin pile  0 barrel   decorations: 4-8 and symbols -> `decor`
// Everything is outdoors except the short tunnel behind the bunker gate (':'), lit by `ambient`. `radio` = what
// COMMANDER says on the journey map before the level.
// The truck is a circle of radius 0.42 that turns like a car: every road is 6 cells wide, wrecks and barriers always
// leave at least 3 cells free, and the only doors are the ones the truck must drive through (the toll gates, the base
// gate and the exit). Check the map after every change:  python3 tools/check_levels.py  (--png DIR draws it)

const LEVELS_C = [
  // The Highway
  {
    id: 'highway', name: 'The Highway', sub: 'Speed bumps ahead',
    // The route: out of the airport hangar (start) east along the AIRPORT ROAD (road works with a brute), past the GAS
    // STATION (pumps round a floodlight) and north up the EAST ROAD; west down MAIN STREET through a small town (police
    // roadblock, an S-bend) past the REST STOP (red keycard by the picnic tables); round the WEST BEND onto the
    // TOLL ROAD: the TOLL PLAZA (four lanes, red keycard gates between lit booths), a burning crash, the WEIGH STATION
    // (blue keycard; its lot cuts the corner onto the NORTH ROAD); west along the base fence through the ARMY
    // CHECKPOINT (sandbag chicane) to the BASE GATE (three lanes, blue keycard) and the OUTER GATE YARD: THE BIG RIG.
    // The bunker gate (exit) is in the yard's north wall.
    vehicle: 'truck',
    walls: { '#': 'concrete_dark', A: 'army_wall', C: 'concrete', D: 'brick_red', E: 'facade_brick', F: 'fence', G: 'terminal_glass',
      H: 'hangar_wall', I: 'exit_sign', J: 'control_panel', K: 'store_food', L: 'wall_light', M: 'metal', N: 'window_dark', O: 'blast_door',
      P: 'shop_front', Q: 'shop_front2', S: 'sandbag_wall', T: 'facade_stone', U: 'poster_wall', V: 'graffiti', W: 'wood', X: 'crate_wall',
      Z: 'bunker_stripe' },
    // outdoors these walls are taller (building fronts, the base, the airport); [height, upper-floor texture]
    tall: { A: 2, C: 1.5, D: [2, 'window_dark'], E: [2.5, 'window_dark'], G: 2, H: 3, I: [2, 'blast_door'], L: [1.5, 'concrete'], N: 2, O: 2,
      P: [2.5, 'facade_brick'], Q: [2.5, 'facade_stone'], T: 2.5, U: [2, 'brick'], V: [2, 'brick'], Z: 2 },
    floor: 'concrete_floor', ceil: 'ceil_concrete', floor2: 'bunker_floor', ceil2: 'ceil_bunker', outFloor: 'asphalt',
    sky: 'night', fog: '#0a0c14', fogDist: 18, ambient: 0.3,
    skins: ['civilian', 'worker', 'cop', 'soldier'],
    decor: { '4': 'car', '5': 'car_blue', '6': 'police', '7': 'streetlamp', '8': 'fire_barrel', '!': 'floodlight', ';': 'barrier',
      '-': 'cone', '(': 'crate', _: 'ammo_crate', '`': 'trashcan', '[': 'vending', ']': 'bench', '{': 'cafe_table',
      '<': 'tree', '>': 'sandbags', '/': 'jeep', '|': 'tank', '}': 'dumpster', ')': 'forklift' },
    weapons: [],
    boss: 'trucker', bossName: 'THE BIG RIG',
    face: 0,
    radio: [
      'Past the airport, the OLD MILITARY ROAD runs all the way to the army base. Too far to walk, and it\'s crawling with them.',
      'There\'s a pickup truck by the hangar. Grab it, floor it and RUN THEM OVER! Watch out for THE BIG RIG at the base gate. Over.',
    ],
    map: [
      '##########OOOOO#################################################',
      '##########O:::O##########AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA#',
      '#AAAAAAZOOOI=IOOOZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA#',
      '#A!,,,8,,,,,,,,,,,8p,,,!AFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF#####AA#',
      '#A,,,,,,,>,,,,,>,,,,,h,,Z,,,,8,,,,,,,,qSS!,/w,,,,w,,,,7FFF###AA#',
      '#A,z,,,,,,w,,,,,,,,,,,q,2,,,,,,,,$u,,,,SS,,,,,,,,,,w,,,,,FF##AA#',
      '#A,w,,,,,,,,,,,,,,,,,,,,Z,,,,,,,,,x,,,,SS,,l,,,w,***,,,,,,FF#AA#',
      '#A_w,,,0,,,,,,,,,,,,,,,,2,w,q,p,wSS,,,,,w,,,,,,x,,w,,,,r,w,FFAA#',
      '#A_,,,,,,,,,,,,,,,,,,,,,Z,jq,,,,,SS,e,b,,,w,,,,,hw,,w,,db,w,FAA#',
      '#Z,,,,,,,,,,,,,,,,,,,,,,2,,,,8,>!SS,,,,,,,,,,7,,,,,,w,,l,,w,FFA#',
      '#A,a,,,,,,,,&,,,,,,b,,,,ZAAZAAAZAAAFFFFFFFFFFFFFFFFFF,,,,,w,,FA#',
      '#A,,,,,,,,,,,,,,,,u,,,,,A#########A!_,,,)(,,,,,!,w,,,$,,,,,,,FA#',
      '#A,w|,,,,,,,,,,,,,,,,,,,A#########A,,,,,,,,,,,,,,,,,h,,,,,,,7FA#',
      '#A,,,,,,,,,,,,,,,0,,/,,,A#########A,,,,aw,,wB,,,,p,,,,z,,*,,,FA#',
      '#Ah,,,,,,,,,,,,,,,,,,,,,A#########A,,,,uw,,,,,,,,,w,,,q,,*,,,FA#',
      '#A,,,,0,,,,,,,,,,,w,,,j,A#########A,n,,,,w,,,,r,,,w__,,,,*,,,FA#',
      '#A!,,,,,,,l,$,b,,,,,,,,!A#########A,,,,XXXMLXXXMLXXXXMM,,,,,,FA#',
      '#AAAZAAAAAAAAAAAAAAAZAAAA#########A,,,,M############MM,,,,u,,FA#',
      '#######AAAAAAAAAAAAAAAAAAAAZAAAZAAA,,,,MNNLNNMXXMNNLM,,,,,,,,FA#',
      '#####CCC,,,,q,4,,0,,,,L,,,,,,,,7,,,,,,,,,,w,w,,,w,7,,,,,,h,7CC##',
      '####CC,,,,,,,,,,,,w,w,1,,,,,,,,,,,,,,,,,,,,w,,,w,,,,,,,,,,,,C###',
      '###CC7,,,,,,,,w,,,,,,,L,,lr**,,,,,,,,,,,***,xw,,s,,,u,,,,,,CC###',
      '##CC,,,,,,,,l,,wrw,,,,1,,,,,,,wn,,,,,,h,,,,,,,b,,,**,,,,,,CC####',
      '##C,,,,,,,,,,,,,,,,,,,L,,,,h,,,,,,6,,,,,,,,,,,,,,,,,,,,,,CC#####',
      '#CC,,,h,,,,,,w,,,,wx,,1,,,,w,,,,,,048,,,,r7w,,,,,,,,,,,TTC######',
      '#C,$,,,,,,DD,,,,,,,,,,L,,bw,,,,$,DDQQVVVEEEEEPPPTTTTVVQQ########',
      '#L,,,,,,,NNNT_,,,,r,,,1,,,,w,,(,EP##############################',
      '#C,,,,,8DD##QQV!0,,,,,L,,,,s,!VQQ###############################',
      '#C,,,,drE#####PPTTTTVVQQQDDDDDU#################################',
      '#C8dw,w,V#######################################################',
      '#C,,,,w,U#######################################################',
      '#C,b,,,,TT################EEEPPPTTTTVVQQQD######################',
      '#L,,,,w,,QQ############TTTV,,,7w,,,,,,w,7ENNN###################',
      '#C,,**,,,,PPPTTTTVVQQQDD,,,,,,,,,,,,,,,,,,,,DDDQQVVVEEEE########',
      '#CC,,,,,,,,,d,,,,,,7,w,,,,,,,,,s,,,,,,,,,,w,86-w,,,,0,wCCC######',
      '##C7,,,,wb,,,,,,,,,q,,,q,,,,sw,r,w,,,,w,w,e,,6,,,,,,,,,w,CC#####',
      '##CC,,h,,,d,,,,,,,w,u,,,,,,,****,b,,w,,,w,,,,6,,,r,,,,,,,,CC####',
      '###CC,,,,,w,,,n,,,,,,w,,,,,,,,w,,,,,,,w,,,r,,,,qq,,x,,,,,,,CL###',
      '####WW,,,,,,w,,,,,,,,,,,,,,,WWWWW,,,,WWW,h,,,,,w,,,,,w,,,,,wC###',
      '#####WWW<,,7,<,,,,,,,,l,,WWWW###W,,,,W#WWWW,,,,,,,,,7,,,,,b,CC##',
      '#######WWWWWWW,,,,WWWWWWWWWWWWWWW,,,,W##EEUUUEEUUUEEE,,,,*,w,C##',
      '#############W,,,,,,n0,,,,,,,0,l,,,,,W##EEMKKKQQKKKMEE,,,*,,,C##',
      '#############W7,,*,,,,,,,,,,,,,,,,,,,W##E[[,,,,b,,,,`(,,s*,w7C##',
      '#############W,,,,,,,,,,,R,e{,,,,,,w7W##E,,,0,,,,,,,y,w,,,,w,L##',
      '#############W,,h,,,,,{f,w,,w,,w,,j,,W##E,,,,,,,a,,,,l,,,,,b,C##',
      '#############W,,,,,,,,,,,,,w,,w,*,,,,W##L,h,,,J,!,J,,,,,,,,h,C##',
      '#############W4w,,[[,,,`w7$,,,]]w,w,5W##E,,,w,,*w*,,0,,,,,,,,C##',
      '#############WEEEPPPPEEKKKKKEEIPPPPEEW##E}w,,,f,,,,,,,,w,,,,7C##',
      'HCWWWWWWWWWWWWEEEEEEUUUEEEEEEEUUUEEEEWWWE,x,,rw,,,,,,$,,,,r,,C##',
      'H,,<,<,,,7,,,,,,,,4EEE############EEE8,,,,,,,,,,,,,,,,,,,*,,CL##',
      'H,,,,,b,,,,,wr,,,,,58EEEUUUEEUUUEEE;-,,,,,,,***,,,,,,,,,,*,,C###',
      'H,,@,,,,****,,,w,,,,,,,,,,,,70,,,,r;-,,,,,,,,,,,,,,,,,,,,,,CC###',
      'H,,,,,,,,,,,w,,w,,,,,,,,,,,,,www,,,;au,;,,,,,,,,,,,,,,,,,,CC####',
      'H,,,,,l,,,,,,,w,,,,,,,,,,,d,,,,,,,x,,w,;,,,,,,,,,,,,,,,,,CC#####',
      'H,,,,,,,,,,,,,7,,h,,,,,,,,,,w,,,wfw,,w,;,,,,,,7,,,,,,,,FFC######',
      'HFFFFFFFFFFFFFFFFF,,,d,,,,,,,,w,ww,,,,FFFFFFFFFFFFFFFFFHH#######',
      '#HHHHHHHHGGGGGGGGGFF,,,d,d,w,,,,0,,,FFGGGGGGGHHHHHHHHHHHH#######',
      '#HHHHHHHHGGGGGGGGGHHFFFFb,,,,,,7FFFFGGGGGGGGGHHHHHHHHHHHH#######',
      '#HHHHHHHHGGGGGGGGGHHHHHHFFFFFFFFHHHHGGGGGGGGGHHHHHHHHHHHH#######',
      '#HHHHHHHHGGGGGGGGGHHHHHHHHHHHHHHHHHHGGGGGGGGGHHHHHHHHHHHH#######',
      '#HHHHHHHHGGGGGGGGGHHHHHHHHHHHHHHHHHHGGGGGGGGGHHHHHHHHHHHH#######',
      '#HHHHHHHHGGGGGGGGGHHHHHHHHHHHHHHHHHHGGGGGGGGGHHHHHHHHHHHH#######',
      '#HHHHHHHHGGGGGGGGGHHHHHHHHHHHHHHHHHHGGGGGGGGGHHHHHHHHHHHH#######',
      '################################################################',
    ],
  },
];
