# Jacob's Zombie Outbreak - project guide

**Part 3 of Jacob's Zombie Survival**: a first-person zombie shooter in the old-school "boomer shooter" style
(fast movement, keycards and doors, lots of zombies, a boss at the end of each level), mostly indoors with some
outdoor areas, travelling across a zombie city. Original game in that genre: never copy another game's names,
characters, art, levels, HUD or sounds.

Plain HTML5 canvas + JavaScript, **no build step, no dependencies**: every picture and sound is made in code.
Double-clicking `index.html` works. Part 1 (`../Jacob-ZombieSurvival`) and Part 2 (`../Jacob-ZombieFortress`)
live in their own folders: never change them from here. Their CLAUDE.md files have the history of the ideas
this game borrows (zombie types, bosses, sounds, phone fixes, Wi-Fi).

## Story
Part 1 (Jacob's Zombie Survival) ended with a helicopter escape out of Zombie City; Part 2 ended with the horde broken
at THE SUPER FORTRESS. In Part 3, COMMANDER (on the radio, from Part 2) sends you
into the infected city to find where the outbreak started and bring back the cure:
hospital -> downtown streets -> subway -> shopping mall -> sewers -> the secret lab under the army base -> rescue.

## How it is drawn
- The 3D view is a software raycaster (js/render.js) drawn into a 480x270 pixel buffer (`RW`, `RH`), scaled up
  with no smoothing (chunky retro pixels). The HUD and menus are drawn on top at 960x540 (`W`, `H`).
- The world is a grid of square cells. 1 cell = 1 world unit. Walls are 1 unit tall. The player's eye is at
  height `EYE` (0.5 since v0.3; it was 0.6: see "Aiming"). x grows to the east (right on the map), y grows to the south (down on the map).
  Angle 0 = east, PI/2 = south.
- Every texture and sprite is a **Pic**: `{ w, h, px: Uint32Array }` (see js/util.js: `makePic`, `picFromCanvas`).
  Pixels are 0xAABBGGRR; 0 = see-through. Draw art with normal canvas 2D calls inside `makePic(w, h, (c, w, h) => {...})`.

## The art and level contract (files made by helpers)
Each of these files wraps its helpers in an IIFE (or prefixes them) and defines ONLY the top-level names listed,
because two top-level functions with the same name in different files silently replace each other.

### js/texart.js - walls, floors, ceilings, skies, items, decorations, effects
- `TEX` (object: name -> 64x64 opaque Pic), `SKY` (name -> Pic 1024x160, a seamless 360-degree panorama whose bottom
  row is the horizon), `SPR` (name -> Pic, see-through background), `SPR_INFO` (name -> `{ h, r, hang, flat }`:
  h = height in world units, r = collision radius (0 = walk through), hang = hangs from the ceiling, flat = lies on the
  floor), and `makeTextures()` which fills them all (fast: well under half a second).
- Wall textures: door, door_red, door_blue, door_yellow, door_track, exit, exit_locked, brick, brick_red, concrete,
  concrete_dark, metal, wood, tile_white, crate_wall,
  hosp_wall, hosp_ward, hosp_window, hosp_sign, hosp_curtain, hosp_cabinet,
  facade_brick, facade_stone, facade_glass, shop_front, shop_front2, fence, graffiti, store_shelves,
  subway_tile, subway_sign, subway_ad, train, train_door, tunnel, tunnel_light,
  mall_wall, store_clothes, store_toys, store_food, mall_glass, mall_pillar,
  sewer_brick, sewer_slime, sewer_pipe, sewer_grate,
  army_wall, sandbag_wall, lab_panel, lab_hazard, lab_computer, lab_tank, lab_window,
  fire_escape, escalator, catwalk (1.0, for stairs, catwalks and walkways up high).
- Floors: hosp_floor, floor_tile, concrete_floor, asphalt, sidewalk, grass, dirt, carpet, carpet_red, mall_floor,
  platform, rails, sewer_floor, metal_floor, lab_floor, wood_floor, water0..water3 (4 animation frames).
- Ceilings: ceil_tiles, ceil_concrete, ceil_pipes, ceil_mall, ceil_lab, sewer_ceil.
- Skies: SKY.night (city skyline, moon), SKY.dusk (orange sunset over an army base).
- Item sprites: health, medkit, armor, bullets, shells, rockets, fuel, cells, grenades, coin0..coin3 (spin frames),
  coinpile, key_red, key_blue, key_yellow.
- Decorations: barrel (explosive, red), barrel_toxic (green), crate, trashcan, plant, lamp_hang, chair, desk,
  vending, bench, bed, wheelchair, ivstand, car, car_blue, police, hydrant, streetlamp, cone, tree, dumpster,
  turnstile, column, cart, fountain, palm, kiosk, cafe_table, slime_puddle, tank (an army tank), specimen (a glass lab tube), pumptank (sewers), computer, sandbags, jeep.
- Effects: ex0..ex3 (explosion frames), puff, spark, goo (green splat, flat on the floor), acid (spit ball), rocket
  (seen from behind/front: a glowing ball with a fin ring), fireball, flame0, flame1, syringe, beam (small bright
  red glow), grenade.

### js/zombieart.js - zombies and bosses (front view billboards)
- `ZART` (type -> `{ hw, frames: { walk0, walk1, attack, hurt, dead, ... } }`), `makeZombieArt()`.
  hw = world height of walk0. Every frame is drawn at the same pixels-per-unit as walk0 (hw / walk0.h),
  feet on the bottom row, centred. `dead` = lying on the floor (short, wide).
- Types: walker (+ skins, see below), runner, crawler, brute, bloater, spitter, bombie, riot (frames with the
  shield, plus walk0_ns/walk1_ns/attack_ns/hurt_ns without it), screamer, dog, rat, bat (flies: walk0/walk1 = wing
  flaps), spider (+ `hang` frame: upside down on a thread that runs off the top of the picture), slime, blob (small
  slime), gator, mannequin.
- Walker skins: `ZART['walker_' + skin]` for civilian, patient, doctor, nurse, cop, worker, shopper, soldier,
  scientist, hazmat, sewerman.
- Bosses (also a `special` frame): nurse (THE HEAD NURSE), roadhulk (THE ROAD HULK), conductor (THE CONDUCTOR),
  mascot (THE MEGA MASCOT), ratking (THE RAT KING), patientzero (PATIENT ZERO).

### js/gunart.js - the player's weapon in first person
- `drawGunView(c, id, s)`: c = 2D context of the 480x270 view canvas, already translated by the engine for bob and
  weapon switching, so draw with the bottom centre of the screen at (240, 270). s = `{ t, kick, flash, swing, spin }`.
- `drawThrowHand(c, t)`: an arm throwing a grenade, t 0..1.
- `drawGunIcon(c, id, x, y, w, h)`: a side view of the weapon fitted into that box (shop cards and the HUD).
- Weapon ids: knuckles, machete, bat, axe, saber, pistol, flaregun, magnum, shotgun, smg, rifle, autoshotgun, flamer, rocket,
  minigun, laser. (magnum: a stainless revolver with a big muzzle flip; flaregun: orange plastic; v0.6. iconModel passes
  `icon: true` to gun builders; only flaregun uses it, to turn so its bore shows.)
  (knuckles and machete were added in v0.2: `knuckles()` is worn on the fist and `PUNCH` is a jab, palm down.)

### js/levels.js - the maps
- `LEVELS` = array of level objects, in play order. Each map is an array of strings (rows), at most 64x64, closed by
  walls all round. The legend:
  - Walls: `#` and capital letters except R, B, Y -> texture names in the level's `walls` table.
  - Floors: `.` = `floor`/`ceil`; `,` = outdoors: `outFloor` with the sky above; `:` = `floor2`/`ceil2`;
    `~` = water (`water` floor, slows you down).
  - Doors: `+` door, `1` red keycard door, `2` blue, `3` yellow, `=` exit (opens after the boss is dead),
    `%` secret wall (slides open when you push it).
  - `@` player start (`face` = starting direction in degrees, 0 = east, 90 = south).
  - Keycards: `R` red, `B` blue, `Y` yellow.
  - Zombies: `w` walker (looks from the level's `skins`), `r` runner, `c` crawler, `u` brute, `f` bloater,
    `s` spitter, `x` bomb carrier, `q` riot (shield), `e` screamer, `d` dog, `t` rat, `v` bat, `i` spider,
    `o` slime, `g` gator, `m` mannequin, `&` the level's `boss`.
  - Items: `h` health, `j` big medkit, `a` armor, `b` bullets, `l` shells, `p` rockets, `y` fuel, `z` cells,
    `n` grenades, `*` coins, `$` coin pile, `^` the next weapon in the level's `weapons` list, `0` explosive barrel,
    `9` toxic barrel.
  - Decorations: digits 4-8 and other symbols, named in the level's `decor` table (names from SPR above).
  - A thing's cell uses the floor that most of its 4 neighbours have.

## The v0.4 update: six new levels, better maps, lighting (the contract for the helpers)
The owner (2026-12-12): "we definitely need more levels, different maps, better quality of map. I like the Doom-like
style, but... try to get the graphics slightly better." Chunky pixels stay; the picture gets light and shadow, more
detail, and twice as many places. Helpers each own their files; nobody edits another helper's files.

### Play order (js/level_order.js `LEVEL_ORDER`; old saves are moved by `migrateLevels` in game.js)
hospital, downtown, **police**, subway, **school**, mall, **stadium**, sewers, **power**, **airport**, **bunker**, lab.
New levels (id: name, boss id: BOSS NAME, skins, weapons list, allowed creature letters (tools/check_levels.py ALLOWED)):
- `police`: Police Station, `captain`: THE RIOT CAPTAIN. skins cop, civilian, worker. weapons ['rifle']. wcrfsdxqeu
- `school`: Maple Street School, `lunchlady`: THE LUNCH LADY. skins janitor, worker, civilian (NO child zombies, ever).
  weapons ['axe']. wcrfsxeiv
- `stadium`: The Stadium, `linebacker`: THE LINEBACKER. skins athlete, shopper, civilian, cop. weapons ['autoshotgun'].
  wcrfsdxqeu
- `power`: Power Plant, `livewire`: THE LIVE WIRE. skins worker, hazmat, firefighter. weapons ['laser']. wcrfsxqtveiou
- `airport`: The Airport, `baggage`: THE BAGGAGE BRUTE. skins pilot, civilian, shopper, cop. weapons ['rocket'].
  wcrfsdxqeum
- `bunker`: Army Bunker, `general`: THE GENERAL. skins soldier, scientist, hazmat. weapons ['minigun']. wcrfsxqeudtvimo
Files: police, school, stadium in js/levels_a.js (`const LEVELS_A = [...]`); power, airport, bunker in js/levels_b.js
(`const LEVELS_B = [...]`). Same level format and legend as js/levels.js (see "js/levels.js - the maps" above).

### New art names (js/texart.js makes them; maps may use them; the checker knows them)
- Wall textures, any level: wall_light (caged lamp on concrete: gives light), vent_wall, poster_wall (torn generic
  posters, no real brands or readable words), crack_wall, pipe_wall, window_dark (a window at night, seen from inside),
  fusebox, exit_sign (a green running-man sign, no words: gives light).
- police: police_wall, police_stripe (blue stripe and a plain star badge), cell_bars, lockers, notice_board,
  police_glass, records (filing cabinets).
- school: school_wall, school_brick, chalkboard, bulletin (kids' drawings), trophy_case, gym_mat, cafeteria_wall.
- stadium: stadium_seats, stadium_wall, scoreboard (lit: gives light), concession.
- power: plant_wall, turbine, plant_pipes, control_panel (lit buttons: gives light), high_voltage, generator_wall.
- airport: terminal_wall, terminal_glass (big window, night runway outside), departures (a board of lit rows: gives
  light), baggage_belt, hangar_wall, plane_side.
- bunker: bunker_wall, blast_door, bunker_panel (gives light), ammo_rack, bunker_stripe, map_board.
- Floors: police_floor, school_floor, gym_floor, turf (green with white yard lines), track (red running track),
  plant_floor (metal grating), airport_carpet, tarmac, runway (tarmac with a white stripe), bunker_floor.
- Ceilings: ceil_office, ceil_plant, ceil_bunker, ceil_terminal.
- Decorations (SPR + SPR_INFO): ceil_lamp (hangs, walk through: gives light), emergency_light (red, hangs, walk
  through: gives flickering light), fire_barrel (burning barrel, solid: gives flickering light), floodlight (a tall
  pole with lamps for outdoors, solid: gives a lot of light), locker (searchable), school_desk (breakable),
  water_cooler (breakable), luggage (breakable), luggage_cart (searchable), plane_stairs, generator, transformer,
  ammo_crate (breakable, often ammo), bunk_bed (searchable), filing_cabinet (searchable), barrier (concrete road
  barrier), forklift (searchable), goalpost (tall). Everything else blocks except ceil_lamp and emergency_light.
- New walker skins (ZART['walker_' + skin]): athlete, janitor (js/bosses_a.js), pilot, firefighter (js/bosses_b.js).

### Lighting (js/light.js, the engine side)
Each cell gets a light colour from the level's `ambient` (indoors, 0.15-0.6; default 0.35), its sky outdoors, and the
light sources it can see. Light sources: the decorations lamp_hang, ceil_lamp, emergency_light (flickers red),
fire_barrel (flickers orange), floodlight (big), streetlamp, computer, vending, specimen, barrel_toxic, slime_puddle,
and the wall textures wall_light, tunnel_light, exit_sign, scoreboard, control_panel, departures, bunker_panel,
lab_computer, lab_tank, hosp_sign, subway_sign, shop_front, store_food, and windows a little. So: put lights where
light would be (ceiling lamps in rooms, lit signs, fire barrels outside), leave some corridors dark for scares, and
light the boss arena and keycard spots well. A level may set `ambient: 0.25` (dark) .. `0.55` (bright).

### How the light and the sharper picture work (Claude, v0.4)
- js/light.js: `buildLights(L)` (called by buildWorld and the title view) makes `G.lightMap`: 4x4 samples per cell, r/g/b
  as Uint16 (256 = full light): the base (`ambient` indoors, `SKY_LIGHT` outdoors), every light source that can see the
  sample (`canSee`: walls cast shadows; reach `r`, strength `k`, smooth fall-off), door cells take the light of their
  two sides, and a soft shadow along the foot of every wall. Flickering lights (`fire`, `spin`, `buzz`; 15% of ceil_lamps
  buzz) keep their own part and are redone each frame by `updateLights(G.time)` (only their boxes).
- js/render.js `lit(c, l, li, fa)`: texel x light sample (li) + a gunshot's flash (fa, `FL` by distance), then fog by
  distance (the fog is now 1.5 x `fogDist`, light does the darkness). Walls use the sample just in front of the hit
  point, floors/ceilings the sample under each pixel, sprites and particles the sample where they stand. Pixels with a
  channel above 249 glow: no light, no fog.
- The weapon is drawn on its own 480x270 layer (`gunLayer`, js/gunart.js draws at that size) and darkened/tinted by the
  light you stand in (`shadeHands`), so it stays crisp whatever the view size.
- The view is 640x360 on computers and 480x270 on touch devices (`HI_RES`, `RW`, `RH` in js/util.js; `VS` = RH/270 for
  sizes in pixels). Both scale by whole pixels onto the 1920x1080 canvas. Render time at 640x360 ~2.8 ms on the Mac.

### New bosses (js/bosses_a.js: captain, lunchlady, linebacker + skins athlete, janitor; js/bosses_b.js: livewire,
baggage, general + skins pilot, firefighter)
- Art: `ZART_EXTRA.push(kit => { ZART.captain = { hw: kit.BOSS_HW, frames: { walk0, walk1, attack, hurt, dead, special } } })`
  using the painter in `kit` (the same tools js/zombieart.js uses: kit.pic, kit.at, kit.B, kit.E, kit.L, kit.P,
  kit.RP, kit.face, kit.bigMan, kit.bigFrames, kit.brute, kit.humanFrames, kit.SKINS ...). Skins: ZART['walker_athlete']
  = { hw: 0.72, frames: kit.humanFrames({...same options as js/zombieart.js SKINS...}) }.
- Stats: Object.assign(ZTYPES, { captain: { hp, speed, dmg, r, coins, voice: 'boss' | 'brute' | 'roadhulk', boss: true,
  name: 'THE RIOT CAPTAIN', hint: 'HOW TO BEAT IT, IN CAPITALS', ... } }) and Object.assign(HEADS, { captain: [top, neck] })
  measured on the art (see "Aiming up and down, headshots").
- Trick: BOSS_AI.captain = (z, p, d, dt, mad) => { ... return true if it moved the boss itself }. Tools: enemyShot(z,
  p, kind, dmg, speed, spread, lead) returns the shot (set s.grav to lob it, s.r, s.life), ENEMY_SHOTS[kind] = { size,
  bright, spin, hit(s, p), wall(s) } for a new projectile (draw its picture into SPR[kind] in the art function),
  chargeAI(z, p, d, dt, [min, max, speed, time, cooldown]), summon(z, type, n), explode(x, y, dmg, radius, o),
  hurtPlayer, makeNoise, toast, shake, Sound.play(name, at) with names that exist in js/audio.js.
- Fair (the owner found The Head Nurse unfair once): every attack has a clear wind-up (a pose: z.spec, a sound), slow
  enough to see and dodge; projectiles fly straight at where you are (lead 0-0.3); boss bites already lunge slowly.
- Health (normal, since v0.5): nurse 1000, roadhulk 1700, captain 1200 + shield 450, conductor 1700, lunchlady 1600,
  mascot 2000, linebacker 2000, ratking 1900, livewire 2100, baggage 2200, general 2700, patientzero 3600 (easy x0.6).

### What came out of it (v0.4, 2026-12-12)
- Six helpers made the art, bosses and maps in parallel; Claude wrote the engine side and tested everything: the
  checker passes all 12 levels (1801 zombies); guidePlay and autoPlay win all 12; every new boss was fought in its own
  arena without god mode (a circling bot wins, little damage taken; the helpers also beat each one with the pistol).
- Wall pictures used to be drawn mirrored (words like PIZZA read backwards): the u flip in render.js was the wrong way
  round for y-down maps. Now `(side === 0 && rdx < 0) || (side === 1 && rdy > 0)` (three wall lines and the door).
- Bosses run only bossAI (with BOSS_AI), never specialAI as well: calling both ran the Road Hulk's, the Conductor's and
  Patient Zero's charge timers twice as fast. Don't give a BOSS_AI boss `charge`/`spit` stats; it does its own tricks.
- js/texart.js: v0.4 textures use texPic's `lit` option (only pixels drawn above 249 glow, the grain can't make
  others glow) and non-light sprites `dim` (kept at 249 or below). runway, turf and track lines run north-south.
- Bosses A (bosses_a.js) swap `z.art` to a copy whose `special` frame is the pose they need (stance, radio, throw), and
  keep their state in z.ba* fields; their head zones are measured standing (in a crouch the real head is ~0.08 lower).
  The General's soldiers always get the soldier skin. Shot kinds: slop, football, zaporb, suitcase(2,3), mground.
- The airport and the bunker use all 21 decoration symbols the legend allows: swap one out to add another kind.
- Start-up: textures ~90 ms, zombie art ~200 ms (the six bosses add ~100 ms): boot ~300 ms on the Mac.

### Maps: what "better quality" means (new levels and the six old ones)
- 48-64 cells across; areas with a purpose you can recognise (the front desk, the cells, the armory...), landmarks,
  loops (more than one way round), 2-3 secrets, ambushes (a keycard room fills up), outdoors where it fits.
- Vary the walls inside a level (2-4 textures per area plus detail textures like vent_wall, poster_wall, wall_light),
  furnish rooms (desks, lockers, crates to break, things to search), light them (see Lighting).
- Keycards 2-3, in order; the boss in a big lit arena (the checker's 11x11 rule) with the exit opening from it.
- Ammo for the economy (see "Ammo matters"): per level about 10-16 bullet boxes, 6-10 shell boxes, ammo for the
  level's own weapon, 12-18 health, 3-5 armor, 3-4 grenades, coins and coin piles; 110-200 zombies, more later on.
- `python3 tools/check_levels.py` must pass. A helper can't play the level; Claude tests every level with the bots.

## High ground: ledges, stairs, the mounted gun and the horde (1.0)
The owner (2026-12-13): "have a stair somewhere or like a ledge and get this elevated position to shoot down on them...
controlling the high ground on one level, maybe like even a mounted weapon where there's like a whole horde of them."
Also "more diverse levels... the map go around different places". Keep the keycard hunt and exploring: that's what makes
Part 3 different from Parts 1 and 2 ("you can't just sit in one spot of the screen and shoot").

### Raised floors (the engine: js/world.js `loadRaised`, js/render.js, Claude)
- A level may have `raised`: rows like `map`, the same size. `'1'`..`'8'` = the floor there is raised by that many
  quarters of a wall (`'4'` = as high as a wall, 1.0; `'8'` = 2.0, the most). Space or `.` = the ground.
  Stairs = cells going up a quarter at a time (`1234`): a body walks up `STEP` (0.3) at most and drops down any height
  (no fall damage). Zombies climb stairs too and find their way round to them (`buildFlow`), so a ledge with stairs is
  a place to defend, not a safe spot.
- Textures: `ledge: { top: floor texture, side: wall texture }` (default concrete_floor / concrete), and
  `ledges: { char: [height, top, side] }` for other kinds in the same level (a roof, a catwalk, the stands).
- Indoors (under a ceiling, floor `.` `:` `~`) a floor may only be raised 0.25 (the ceiling stays at 1). High ground
  goes outdoors (`,` cells, sky above). A tall indoor hall = `,` cells with tall walls round them (`tall`), and the sky
  shows above; a level with no `sky` set gets the default night sky.
- Things on raised cells stand on top (zombies, items, keycards, decorations, barrels). Doors stand on the ground:
  never raise a door cell. Up high you see over 1-tall walls (their tops are drawn) and down onto 1-tall buildings'
  roofs (`G.roofTex`, concrete_dark).
- Shots: `shotEnd(x, y, dx, dy, slope, z0)` stops at a ledge's side or top; from up high a shot flies over low walls.
  Everyone's eyes are `eyeOf(p)` = `p.gz + EYE`. You can look further down up high (`pitchMax(p)`). A zombie can't bite
  you across a ledge (more than 0.55 between your floors); spitters and throwers aim up at you (`enemyShot` gives
  `vz`), so standing back from the edge is cover. Explosions don't reach more than 1.1 up or down.
- Bodies: `o.gz` = the floor a body stands on (`settleZ` after every `moveBody`, `fallStep` every frame), `groundAt`,
  `floorAt`, `solidAt(x, y, z)`, `climbOk`. `canSee` looks eye to eye and a ledge in between can hide you.
  `zBody(z)` includes `z.gz`. A body put somewhere by a jump in position gets its floor in `moveBody`.
- Wi-Fi: nothing new is sent. Every device works out `gz` from where things are (the map is the same everywhere).
- Zombies walk straight at you only along a way that stays on their floor (`straightOk`: a stair at a time, not off the
  side of a stair); charges (`chargeAI`, the bosses' `startCharge`) never start at someone on another floor and don't
  hit across a ledge; thrown things (`enemyShot`, the Linebacker's football) aim at the floor you stand on.
- Doorways in tall building fronts: `lintel()` in render.js finds the tall wall up to 4 cells to the side, so a wide
  opening gets the wall drawn above its middle (no sky, no roof slab at 1.0 seen from up high).
- Level design (from the first three levels): stairs a quarter at a time and at least 2 wide; no barrels or solid
  decorations at the foot of stairs (the path map ignores them and zombies get wedged); keep hanging lamps off raised
  cells; a boss must be able to get up the stairs to the high ground (stand rows rising a step at a time worked).
- `tools/check_levels.py` checks `raised`, `ledges`, the 0.25 limit indoors, doors not raised, and reaches keys,
  the boss and the exit only up stairs (a ledge higher than 0.3 above you is a wall).

### The mounted gun and the horde (js/turret.js, Claude)
- A decoration named `turret` (in the level's `decor` table, like `'!': 'turret'`) is a mounted machine gun on a
  tripod. `turretFace` (degrees, 0 = east, 90 = south) is the way the level's turrets point. It turns 75 degrees
  each way. Put it where it looks out over open ground, ideally up on a ledge or behind sandbags, with room behind it
  (1 cell) for the player to stand.
- E / X / USE next to it gets on it; E again, or walking backwards, gets off. It never runs out of ammo but gets hot:
  hold fire too long and it has to cool down.
- `horde: { spawn: [[x, y], ...], count: 40, types: { walker: 5, runner: 3, brute: 1 }, after: 'mount' }`: a big
  rush of zombies from the spawn cells (open cells far from the turret, out of sight) over about 40 s, the first time
  anyone gets on a turret (`after: 'mount'`) or picks up that keycard (`after: 'red'`). They're counted in the kill
  counter from the start of the level. COMMANDER says it on the radio.

## Wi-Fi co-op (v0.8)
Up to 4 friends on the same home Wi-Fi, each on their own computer, tablet or phone. Ported from Part 1 (Jacob's
Zombie Survival) with its security fixes: `tools/share_server.py` (port 8030), `js/net.js`, `share-on-network.command`.
Only the share server's address shows the WI-FI button: not the public web page (`Net.onPublicWebsite()`), not the
Artifact (a frame), not a double-clicked copy (it explains how to share).
- **How it works** (js/netgame.js): the host's browser runs the real game (zombies, damage, pickups, doors, bosses).
  Each friend's own device moves and turns their player (`walk` with `G.ghost`: no doors, no pickups) and animates
  their own gun (`updateWeapon` with `G.ghost`: kick, flash, sound, no hits, no ammo used), so it feels like playing
  alone, and sends `in` 30 times a second: x, y, angle, pitch, fire (latched, so a quick tap still fires), run, the
  way they push (`ma`, so walking into a door opens it), AUTO aim, touch/pad aim help, and button presses (`acts`,
  only `NET_ACTS`). The host follows them with `followFriend` (walls, doors and solid things stop it, never faster than
  sprinting x 1.35; more than 3 cells away = ignored, and the friend's device jumps back when it's 1.6 off).
- **Snapshots** (host -> everyone, every 40 ms in a level, 200 ms in the menus; `NetGame.snapshot`): `g` (kills, goal,
  play time, boss), `ky` keycards (the team's), `pl` players (a row each: see the code for the order), `zs` zombies
  that changed (all of them every 25th snapshot, `zf`), `sh` things in the air, `co` coins, `fl` flares, `dr` doors,
  `ba` barrels, then every 25th or when they change: `it` items, `dc` broken and searched props (`numberDecor`: the
  props in map order) and found secret walls. New things since the last snapshot (each sent once, marked `net`): `np`
  particles, `nf` effects, `nt` tracers (without their impact: the impact's sparks and hole come as their own new
  things), `nh` bullet holes, `nd` goo, `nl` lights (addTempLight). Plus `au` sounds, `zv` zombie voices and `ev`
  messages. **A new effect, list or field needs its own line in `snapshot()` and in `world()`.**
- **Who hears and sees what:** `G.curP` = the player whose buttons are being handled. A toast, banner, tip, shake or
  sound with no place made then goes only to that player (the host's own only to the host); one made with no `G.curP`
  (a boss waking up, the radio) goes to everyone. `hurtPlayer` sets `G.curP` to the one bitten. `G.muteFor` = a friend's
  own gun sounds, which their device already played. `G.noRoute` = only the host (the driver's how-to-drive note).
  Damage numbers go to whoever hit (`hitShown` -> `ev` 'dmg'). Keycards are announced to everyone.
- **Profiles:** each player's coins, guns, ammo and armor live on their own device. `hello` is taken once per seat
  (`s.helloed`): a resent hello (a reconnect, or sent on purpose) never refills anything. `prof` (shopping on their
  own device between levels, with READY) is taken only in 'shop', 'lobby', 'map' and 'win', never during a level. Both
  go through `cleanProfile` = `cleanSave`'s checks. A friend saves what they earned when the level is won (or their
  coins when everyone is down) and the levels they won with friends open on their device too (`won`), saved on the
  host's difficulty (`wd` [level, difficulty] per friend and `df` the host's difficulty, 1.0.2).
- **Checking on a friend's device** (`NetGame.apply`/`world`): every number through `nNum`/`nInt` with limits, every
  name through `pickOf` or `own()` (zombie types, skins via `zombieArt`, effect pictures must be in `SPR`, sound names
  via Sound's own check, tips via `TIPS`, light kinds and colours by pattern), every list through `nList(v, max)`.
  Nothing from a snapshot goes into innerHTML except numbers (`Number(...) | 0` in the lobby). A huge `n` can't block
  later snapshots (a jump back of 5000+ = a new host game). Tested 2026-12-12 with booby-trapped snapshots (100,000
  zombies/particles/doors, coordinates of 1e17, NaN, '__proto__' and 'constructor' names, HTML in toasts, banners and
  lobby coins, n = 1e15): no error, no HTML in the page, no prototype pollution, 55 ms in all.
  And on the host with booby-trapped `in`/`hello`/`prof` messages from a friend: nothing refilled, no teleport.
- **The share server** is Part 1's (only index.html, css/ and js/; IP addresses and home names only; X-Zombie header;
  4-digit code, lockout after 8 wrong codes, joining closes after 100 wrong codes from everyone; 8 KB and 60 messages a
  second from other devices; idle connections close; 24 connections per device; stops after 3 hours). Python 3.14
  reads JSON nested thousands deep without a RecursionError (Part 1's 400 for that doesn't happen here); the 8 KB
  limit keeps a friend's messages to about 1,400 levels, which is fine. `python3 tools/test_share_server.py <port>`
  checks it all (43 checks, all pass): run it after any change to the server.
- **Players:** friends spawn next to the host (`placeNear`). Knocked out in a Wi-Fi game (the death scene plays, see
  "The death scene"): back next to a teammate
  after `NET_RESPAWN` (6 s) with 60% health; everyone down: 'over' for all (`netAllDown`), the host presses TRY AGAIN.
  Wi-Fi games never pause: Esc opens `netmenu` and the game goes on. Only one window may host (a second HOST stops the
  first, `TAKEN_OVER`). The host's game keeps running while its window is hidden (`startHostTicker`, a Worker timer:
  the CSP allows `worker-src blob:`).
- **The driving level:** the host drives, friends ride in the back (`p.ride`, `rideTruck`: seats `BED`) and aim all
  round (their own view, not turned by the truck). A rider's device glides to the truck's place and moves it on by
  the truck's real speed between snapshots (`hvx`/`hvy`), so the ride is smooth.
- **Teammates** are drawn by `playerSprite` (js/playerart.js, Part 1's four looks: P1 red-orange, P2 green with a
  blue cap, P3 orange, P4 purple; 5 views, walking, shooting, knocked out), with a P2/P3/P4 tag over their heads
  (`drawFriendTags`) and a dot in their colour on the minimap and the big map. Riders aren't drawn (they're behind
  the driver).
- **Testing Wi-Fi:** `python3 tools/share_server.py --local --port 8831 --hours 2` (this computer only; never test on
  8030, the family may be playing), then three tabs in the app's browser pane: http://localhost:8831,
  http://127.0.0.1:8831 and http://zombie.localhost:8831 (three origins = three separate saves; set `writeSave = () =>
  {}` in each first). A background tab doesn't animate: drive a friend's tab with `step(0.033)` plus a real wait
  (`await new Promise(r => setTimeout(r, 33))`) so messages flow; the host keeps going by its ticker. Host with
  `await NetGame.host()`, join with `await NetGame.join(code)`, start with `startLevel(i)`. Running the attack test
  locks joining from this computer for a minute (8 wrong codes): wait it out.

## The v0.7 update: The Highway, a driving level (the contract for the helpers)
The owner (2026-12-12): "having a level where you're driving around on stuff is also cool... that was really good in
the first game... driving a car while shooting stuff and running over stuff". Keep the game about an hour: one level.
- Level `highway`: "The Highway", between The Airport and Army Bunker (LEVEL_ORDER). Story: past the airport the old
  military road runs to the army base; you take a pickup truck. js/levels_c.js (`const LEVELS_C = [highway]`), same
  format as js/levels.js plus `vehicle: 'truck'`. Boss `trucker`: THE BIG RIG (js/bosses_c.js). Skins: civilian,
  worker, cop, soldier. Weapons: [] (no pickup). Allowed creatures: wcrfsdxqeu.
- Driving (js/vehicle.js, Claude): you are in the truck the whole level. W/S (left stick up/down) speed up, brake and
  reverse; A/D (left stick sideways) steer; the mouse (right stick, touch drag) aims anywhere and you shoot out of the
  window (any gun; melee switches to the pistol). Top speed about 9 cells/s, the truck is a circle of radius 0.42
  (it needs roads at least 3 cells wide, better 4-7). Running into zombies hurts or kills them (faster = harder; brutes
  and bosses stop the truck and bounce it back), walls bounce it. Driving over items picks them up. Doors open when
  the truck drives into them.
- The map (js/levels_c.js): outdoors at night (`,` floors, sky 'night', outFloor 'asphalt'), a long winding highway
  through the whole 64x64 square: roads 4-7 cells wide, curves and junctions, wrecked cars, barriers and cones to weave
  round (solid decor must leave a 3-wide gap), crowds on the road to plough through, a few side stops (a gas station, a
  rest stop, a toll plaza) with health, armor, ammo and coins, explosive barrels next to crowds, streetlamps and fire
  barrels for light, tall walls (`tall`) for buildings along the road. 0-2 keycards (e.g. the toll gate needs one).
  The boss arena: the army base's outer gate yard (big, lit with floodlights), the exit '=' leads to the bunker.
  About 150-180 zombies; `ambient`, `radio` (two lines) like the other new levels. `python3 tools/check_levels.py`.
- THE BIG RIG (`trucker`, js/bosses_c.js, like js/bosses_a.js): a huge zombie trucker (cap, plaid shirt, belly, chains;
  no brand names), hp about 2300 (normal). Fair attacks for a player in a truck: winds up and hurls tyres that roll
  along the ground straight at you (new ENEMY_SHOTS kind 'tyre', dodge by steering), and charges (clearly wound up);
  when the truck rams him he staggers. `hint` line. Art via ZART_EXTRA, stats via Object.assign(ZTYPES/HEADS), BOSS_AI.
- The dashboard (js/carart.js, `drawCarView(c, s)`): drawn on the 480x270 weapon layer under the gun, s = { t, speed
  (cells/s, negative = reverse), steer (-1..1), hp (0..1), flash, look (radians the view is turned from the truck's
  heading) }: the truck's hood at the bottom, the dashboard with a speedometer and a needle, a steering wheel that turns
  with steer, the left hand on the wheel (the right hand holds the gun, drawn by js/gunart.js on top), the windscreen
  pillars at the sides; when `look` turns far to a side the dashboard slides away that way so you see out of the side
  window. Pixel art in the game's style; no brand names or words.

### What came out of it (v0.7, 2026-12-12)
- **The Highway** (js/levels_c.js, level 11, by a helper): one winding road (6-7 cells wide, two S-bends) from the
  airport hangar to the army base: a gas station (drive across its forecourt), Main Street through a small town, a rest
  stop (red keycard), the toll plaza (four red gates), a weigh station (blue keycard), a sandbag checkpoint, the base
  gate (three blue gates) and the outer gate yard (the boss). 167 zombies + the boss. Every door is one cell wide, so
  the truck has to line up with a lane; `driveTruck` opens doors up to 4 cells ahead at speed (the exit only when you
  drive into it). The helper's generator and truck-reach test are in its scratchpad (not in the repo).
- **THE BIG RIG** (`trucker`, js/bosses_c.js, by a helper): 2300 hp; lifts a tyre over his head (0.9 s) and rolls it
  at the truck (ENEMY_SHOTS `tyre`..`tyre3`; every third throw a second one): steer out of its line; pulls his air horn
  (1.2 s, his own engine revving) and charges: drive aside. Ramming him cancels his wind-up and staggers him (he reads
  `z.ramT`; keep that name). A circling bot with the pistol beats him in ~36 s with no damage.
- **The dashboard** (js/carart.js `drawCarView`, by a helper): hood, speedometer and rev counter, warning lights,
  the steering wheel and the left hand (`hand: false` for two-handed guns, `TWO_HANDED` in game.js), pillars, mirror;
  it slides away when you look out of a side window; cracks below 40% health.
- **Health bars and damage numbers** (js/hud.js `drawZombieBars`, `drawDmgNums`; `View.project` gives the screen place
  of a world point and hides it behind walls): a bar over a zombie for 3 s after it's hit, longer for tougher kinds
  (`sqrt(T.hp)`), with the part just lost in white; a number pops off every hit (white body, gold head, red kill,
  BLOCKED on a riot shield), hits close together add up. HEALTH BARS: ON/OFF in the pause menu (`save.bars`).

### How driving works (js/vehicle.js)
- `startLevel` calls `enterTruck(p)` when the level has `vehicle: 'truck'`: `p.car = { a (heading), v (cells/s), steer,
  look (view turned from the heading), idleLook, bump }`, `p.r = TRUCK.r` (0.42), and a melee weapon in hand becomes the
  best gun. `updatePlayer` calls `driveTruck` instead of `walk`; the view is always `p.a = car.a + car.look`.
- Controls: `INP.fwd` drives/brakes/reverses, `INP.side + INP.keyTurn` steers (A/D, the arrows, the left stick's X, the
  touch stick), `INP.look` (mouse, touch drag) and `INP.padTurn` (right stick X) turn the view. `readInput` keeps the
  keyboard's turn and the right stick's turn apart for this. The view drifts back ahead after 1.6 s without aiming at
  speed, never while firing.
- `ramZombies`: from 1.6 cells/s, zombies in front take speed x 30 (a splat `gib` above 6.5), little ones are thrown
  and stunned; `heavy` zombies and bosses take speed x 22 / x 16, stagger (`z.stun` 0.9 / 0.7) and bounce the truck
  back. `ramThings` breaks props and sets off barrels from 2.5 cells/s (blasts never hurt players). Walls bounce it.
  Bites do half damage in the truck (`hurtPlayer`). Driving into a door opens it, and into the exit finishes the level.
- In the truck `cycleWeapon`/`slotWeapon` skip melee (`canPick`); out of all ammo `bestWeapon` still falls back to
  melee. The engine is `Sound.hold('engine' + id, 'engine', ..., rate)`; it fades by itself when nobody asks for it
  (death, pause, shop). The dashboard is `drawCarView` (js/carart.js), drawn under the gun on the weapon layer.
- Bots: `carControl(p, wantA, aimA)` in tools/test_helpers.js steers with the keys towards an angle and aims the view;
  `guidePlay` and `autoPlay` drive when `p.car` is set.

## Upgrades, coins, aiming, the weapon bar and the key guide (v0.10)
- **Upgrades** (`UPGRADES` in js/game.js, the shop's third tab ARMOR AND UPGRADES, which glows when you can afford
  one): Max Health (125/150/175/200: 120, 250, 400, 600 coins), Armor Plating (start every level with 25/50/75/100
  armor: 100, 200, 350, 500), Damage (+10/20/30% for every weapon, `p.dmgMul`: 150, 300, 500), Ammo Bag (+25/50% of
  every ammo kind and +3/6 grenades, `ammoMax(P, k)` / `nadeMax(P)` replace `AMMO[k].max` / `GRENADE.max`
  everywhere: 120, 300). `save.player.up = { hp, plate, dmg, bag }`; `makePlayer` applies them (and you now really
  start a level with your full health: before, Health Boost only raised the most you could heal to). The top level
  sells back for what it cost. Old saves: Health Boost (150) = Max Health 2, Mega Health (200) = 4. Wi-Fi friends'
  upgrades travel in their profile (`cleanProfile` = `cleanSave`, `profileOf` copies `up`). The armor vest (refill
  now, 50) moved to that tab; the AMMO tab has ammo and grenades. The pause screen lists your upgrades.
- **Coins fly to you** (js/items.js): a zombie's coins go to whoever killed it (`o.killer`, set in `hurtZombie`; a
  flare's or flame's owner counts), a broken box's to whoever broke it, from anywhere and through walls; otherwise to
  the nearest player. Coins lying on the map come to you within `COIN_MAGNET` (4 cells) when you can see them
  (`attractCoins`). The arrow bot now collects ~5,600 coins in the whole game (300-700 a level; it was ~2,500), and
  the upgrades cost ~3,900 and the guns more, so there's always something to save for.
- **Aiming** (js/weapons.js `ZOOM`, `SCOPED`, `zoomOf`): hold Z (`INP.aim`; the right stick's click and the phone's
  AIM button toggle `G.aimLock`): `p.aimK` rises to 1 in ~0.15 s; the view zooms by the gun's ZOOM (`cam.zoom`:
  the renderer's `focal`/`plane` are per frame, `View.focal()`), shots spread 65% less, you walk 40% slower, and the
  mouse/touch/stick turn slower by the zoom (`G.zoomNow`). The rifle (2.6x) and the laser (2.2x) show a scope
  (`drawScope`) instead of the gun. Tested: SMG at a rat 16 cells away 36% -> 98% hits. Wi-Fi: friends send `z`.
- **The weapon bar** (js/hud.js `drawWeaponBar`, above the weapon panel) and the number keys (the owner: "each gun its
  own key"): `weaponSlots(p)` in js/weapons.js = box 1 your melee weapons (press 1 again for the next), then every
  gun you carry in its own box, in WEAPON_ORDER. The number on a box is its key (1-9, 0 = the tenth, `slot1`..
  `slot10`); more boxes only by Q / the wheel. Buying a gun can move the numbers after it (the bar always shows
  them). In the truck the melee box stays, greyed, so numbers don't move. Boxes shrink to fit (phones: x 410-680,
  clear of the NADE button); the one in your hand is gold, EMPTY when out of ammo; a phone taps a box
  (`weaponBarHit`). `WEAPONS[id].slot` is no longer used for keys.
- **The key guide** (`drawKeyGuide`, down the left side): every key and what it does (driving keys in the truck, the
  controller's when one is used, none on phones: their buttons are labelled). H or KEYS ON SCREEN: OFF in the pause
  menu hides it (`save.keysOff`).

## The death scene (v0.9, js/death.js)
- `p.deadT` drives it: 0-0.9 s you fall (the view's eye height drops to 0.1 and it tips over: `deathCam` returns
  { x, y, a, hz, eye, roll }; `View.draw` takes `cam.eye`, and `render` rotates the picture by `roll`); 0.25-3 s blood
  runs down the screen (`drawBlood`: splats, a sheet with an uneven edge, drips that thin out and end in a drop, all on
  4 px steps); 2-3.6 s the camera pulls back and up over your body (to where there's room, best behind where you were
  looking; never through a wall) and slowly circles it; 3.2 s THE ZOMBIES GOT YOU!; 7.2 s the game-over panel. A key,
  click or tap after 1.5 s skips it (held fire only counts once it's let go: `G.deathFireUp`).
- Your body is drawn with `playerSprite` ('down') once the camera is 0.25 away (`G.deathDist`), in a pool of blood
  (`bloodPic`, flattened with `squash`) that spreads for 4 s. Every knocked-out teammate gets one too.
- The zombies feed (`updateDeaths`, `chooseFeeders`, `feedStep`, called from `updateZombies` after the stun check):
  alone, up to 3 within 12 cells, and 2 walkers come out of the dark if nobody was near; in a Wi-Fi game only the ones
  within 4 cells (up to 2), let go when that player is back. Bosses and flying zombies don't feed. Feeders crouch
  (`squash` 0.74 in `zombieSprite`), bite (`atkT` pulses), and red bits, `splat`/`chop` and zombie voices come off the
  body; a `thud` when you hit the floor. You can still shoot them while they feed. Wi-Fi: the zombie row carries the
  feeding flag (index 19), and a friend's own `deadT` runs smoothly on their device.

## Rules the owner cares about (carried over from Parts 1 and 2)
- Version 0.1 was started on 2026-12-12 when the owner asked for "a Part 3 that's more like a Doom style one, mainly
  indoors or kind of a mix... first person shooter... traveling around trying to survive the zombies... all the
  different types". The owner wanted it to feel different from Parts 1 and 2, with a slightly different story.
- **Keep all three places up to date**, like Parts 1 and 2 (the owner said yes to GitHub on 2026-12-12, "Parts 1 and 2
  are the precedent"): this folder, the Claude Artifact and GitHub (which also updates the public web page). After
  each finished and tested change: rebuild and publish the Artifact, then commit and `git push`, without asking first,
  and tell the owner it's done. Check that the three match (`git status` clean and HEAD = origin/main; the Artifact's
  js files byte-for-byte the same as `js/`). End commit messages with the Co-Authored-By line from the system reminder.
  - Public repo: https://github.com/marknakasone85/Jacobs-Zombie-Outbreak. Everything in it can be read by anyone:
    scan the changes for private details (Wi-Fi addresses, emails, names, paths like /Users/...) before every push.
  - Commits use GitHub's private noreply address (this repo's git config). Never the owner's Gmail.
  - `git push` signs in through the GitHub CLI (`gh`, account marknakasone85), set in this repo's `.git/config`. If
    GitHub says it isn't signed in: `gh auth login --hostname github.com --git-protocol https --web </dev/null` in a
    Terminal tab, and the owner enters the one-time code at github.com/login/device.
- Version 1.0 (2026-12-13), the final Part 3, after the owner played 0.11 ("balanced overall... almost ready to call
  this the final part 3"): the high ground and the mounted gun with a horde (see "High ground: ledges, stairs, the
  mounted gun and the horde (1.0)"), rooftops/balconies/stands/catwalks in six levels, the sound pass ("Sounds (1.0)"),
  and the Wi-Fi host app ("The Wi-Fi host app (1.0)"). The owner asked to keep this work local and push it all at once
  at the end (they played from GitHub meanwhile); after 1.0 the usual sync-after-each-change rule applies again.
- Version 1.0.4 (2026-12-14): the owner, after playing 1.0.3 ("the game's good overall... it's worth it to search and
  shoot objects"): music that changes "when you're getting around harder parts", "more different zombie sounds for
  different zombies", and "an upgraded sensor... when you get to level 3, and it shouldn't cost that much... you can
  really detect everything around you", because "the zombies are red and there's the red key, sometimes the dots are
  confusing... make sure that would be accurate"; then "some indicator of what color keys you have, maybe in the top
  left", and a quick punch button ("so you know you have brass knuckles on... when there's a mouse at your foot and you
  can't really shoot it, that attack also gets it"). See "The map and the Zombie Sensor (1.0.4)" and "Sounds (1.0)".
  Tested together: all 13 levels win `guidePlay` with the sensor on, check_levels passes, and Wi-Fi host + friend on
  8831 (the friend's sensor drew 201 marks from what the host sends, their punch showed at once and the host killed
  the rat, their E punched, walker voices arrived with their outfits, the host kept the friend's sensor).
  Released as v1.0.4 (the owner: "I want to download the app from GitHub and then play the latest one locally"), so the
  host apps have it; 1.0.2 and 1.0.3 had no release of their own (the notes of v1.0.4 list them).
- Version 1.0.3 (2026-12-13): the owner: "if you're accumulating weapons and ammo, you should definitely hold on to
  those... find more smaller weapons as levels go up... every weapon available should be findable somehow. Could be
  a hidden area". See "Hidden guns and keeping your gear (1.0.3)".
- Version 1.0.2 (2026-12-13): a record of which difficulty each level was beaten on, and the difficulty picked on
  the levels screen (the owner: "I can't really get good record keeping on what level was beat on what difficulty...
  so you can select the level but also the difficulty"). See "The difficulty record (1.0.2)".
- Version 1.0.1 (2026-12-13, the owner after the first Wi-Fi game on two computers): "with the chain gun shooting them...
  they shouldn't stand there and flicker... they should just kind of get frozen and shot up... after the life leaves
  them... fill up with a bunch of holes and fall on the ground... the minigun's turning them into some like ghost".
  See "Bullet holes and falling down". Released as v1.0.1 (the owner: "Yes, release 1.0.1"), so the host apps have it.
- Version 0.11 (2026-12-12): every gun its own number key and box on the weapon bar (the owner found the SMG and the
  7.62 rifle sharing slot 4 and chose "each gun its own key" over fixed keys 1-9).
- Version 0.10 (2026-12-12), after the owner played 0.9: upgrades in the shop's ARMOR AND UPGRADES tab ("it wasn't
  really clear if there was armor and health upgrades... some way to increase levels as time goes on"), coins fly to
  you ("you shouldn't have to walk around to go grab 1 coin"), aiming with zoom on Z ("not right click" on a Mac),
  the keys on screen and a weapon bar ("all the keys and what they do should be displayed... how you switch between
  [guns]"). See "Upgrades, coins, aiming, the weapon bar and the key guide (v0.10)".
- Version 0.9 (2026-12-12): the death scene (the owner: "when you die by the zombies... you get on the ground... the
  blood pours down, it zooms out, and then you show them eating the player for a few seconds"). See "The death scene".
- Version 0.8 (2026-12-12): Wi-Fi co-op like Parts 1 and 2 (the owner: "Home Wi-Fi, like 1 and 2"; they had been
  asked: home Wi-Fi or over the internet). See "Wi-Fi co-op (v0.8)". Over the internet would need an outside service
  (a relay or STUN server), which the no-outside-connections rule forbids: ask the owner before ever adding one.
- Version 0.7 (2026-12-12): The Highway, a driving level (the owner: "a level where you're driving around... driving a
  car while shooting stuff and running over stuff... a friend do like drive-by shootings"), health bars and damage
  numbers over zombies (the owner: "health bars over the zombies and flags for hits... they all seem to be about the
  same strength"). See "The v0.7 update".
- Version 0.6 (2026-12-12): every weapon has a special (the owner: "if each of them had a special thing they did to bad
  guys... the minigun can make that chain gun dance... the shotguns knock them back... the 7.62 penetrates"), and two
  new handguns, the .44 Magnum and the Flare Gun ("there could be more handguns"). See "Weapon specials".
- Version 0.5 (2026-12-12): the story runs through the levels (LEVEL_STORY in js/story.js: COMMANDER on the radio a
  few seconds in and after the boss, the exit objective names where it leads, the win screen says the next stop),
  bosses have about a third less health and blasts do 1.3x to bosses and stagger them (the owner: the Road Hulk "needs a
  lot to go down" with grenades and the 7.62), ammo maximums doubled (400 bullets, 100 shells, 40 rockets, 400 fuel,
  200 cells; the owner: enough in one gun for a level, building up between levels), armor drops (riot 50%, cops and
  soldiers 12%, big zombies 15%, bosses always), armor vest 50 coins, Health Boost 350, Mega Health 750.
  The owner wants the whole game to take about an hour: the arrow bot plays all 13 levels in ~19 minutes (v0.7; no
  deaths, perfect aim, no searching or shopping); a person takes roughly 3-4 times as long. Don't add more levels
  without asking.
- Version 0.4 (2026-12-12): twelve levels (six new, six reworked), six new bosses, four new walker skins, light and
  shadow, a sharper 640x360 view on computers (see "The v0.4 update").
- Version 0.3 (2026-12-12): aiming up and down and headshots (the owner noticed aiming was left-right only).
- Version 0.2 (2026-12-12, the owner's first play of the Artifact): ammo matters, the machete and brass knuckles,
  bullet tracers and holes, things to break and search, the objective arrow and tips, and a fair Head Nurse. The owner
  liked the minimap (top right), the kill counter in the middle and seeing coins, armor and health.
- Part 3's private Claude Artifact: see "The Claude Artifact" below. After each finished, tested change: rebuild and
  republish it (the owner plays it there), and commit here.
- Part 3 is for "kind of mature kids": the owner said on 2026-12-12 that the violence and blood level doesn't matter,
  but it must be clear and playable for them (instructions on screen, what the objective is, where to go). The goo is
  still green like Parts 1 and 2 (no need to change it unless the owner asks); the player's own blood in the death
  scene is red (the owner asked for it, v0.9). Health packs have a GREEN cross. No
  real brand names, logos, insignia or real aircraft markings (real calibres like "7.62" are fine).
- Keep it small and easy to deploy: no build tools, no npm, no outside scripts, fonts, trackers or analytics.
  Fonts are in `css/fonts` (OFL). `index.html` has a Content-Security-Policy line that enforces this.
- License: MIT (`LICENSE`, copyright Mark A. Nakasone), like Parts 1 and 2.
- Never write the family's home Wi-Fi address, network name or location in any file.
- The owner adds requirements as they go; new requests extend the game. Never remove levels.
- Each game stays in its own folder with its own servers and settings (Part 3's test server is port 8801, its Wi-Fi
  share 8030; Part 1 shares on 8010 and Part 2 on 8020, so a family can run all three).

## How the game works
- States (js/game.js): 'title' (menus over a slowly turning view of level 1, `G.attract`), 'map' (journey map +
  COMMANDER on the radio, js/story.js), 'shop', 'play', 'pause', 'over', 'win', 'ending'. `goTo(i)` = map -> shop
  (not before the first level when you have no coins) -> `startLevel(i)`. Level clear -> `levelDone()` (saves) ->
  win screen -> `goTo(i + 1)`, or `startEnding()` after the last level.
- Saving: `save` in localStorage `jacob-zombie-outbreak.v1`, always cleaned by `cleanSave()` (numbers clamped, only
  known weapon ids). `save.player` = what you carry between levels (owned, ammo, grenades, coins, armor, maxHp).
  `G.levelSnap` = save.player at the level start; dying, restarting or quitting goes back to it but keeps the coins
  picked up and, since 1.0.3, every gun found and the ammo/grenades/armor you have, never less than at the start
  (`keepCoins` -> `keepGear`). Health is full at every level start.
- The world (js/world.js): `loadMap(L)` turns the letters into typed arrays (`G.map.kind/tex/floor/ceil/water/out/seen`,
  `G.map.door`). Doors are panels in the middle of their cell that slide sideways (`d.open` 0..1); they open when
  bumped (`tryDoor`) and close after `DOOR_WAIT` seconds when nobody is in the doorway. Zombies open plain doors,
  never keycard doors, secret walls or the exit. The exit opens only when `G.bossAlive` is false.
- Collisions: `moveBody` (circles sliding along walls), solid decorations and barrels in `G.solid[cell]`.
- Zombies (js/zombies.js): `ZTYPES` (stats; speeds in cells/s, damage out of 100). Idle until they see you
  (`WAKE_SEE`) or hear a shot (`makeNoise`), then they chase: straight at you when they can see you, otherwise
  along the path map (`buildFlow`, a breadth-first "flow field" from every living player, rebuilt 4x a second).
  Tricks: `charge` [min, max, speed, time, cool-down], `spit`, `scream`, `bomb`, `pop`, `split`, `shield` (blocks
  shots from the front: blasts, fire and the laser sword go round it), `statue` (mannequins move only when no player
  is looking: `anyoneLooks`), `drops` (spiders hang from the ceiling until you're close), `fly` (bats).
  Bosses: `bossAI` per type; `summon()` adds helpers (and adds them to `G.killGoal`). `brood(type)` counts a zombie
  plus what splits out of it, for the kill counter.
- Ammo matters (the owner asked on 2026-12-12): every gun uses ammo, the pistol too (bullets). Everyone has `STARTER`
  (brass knuckles, machete, pistol; they can't be lost, old saves get them and keep their bat). The pistol starts every
  level with at least `PISTOL_MIN` (60) bullets so nobody is ever stuck. `AMMO` has max/pick/give/drop; out of ammo
  switches to the best gun with ammo, else the best melee (`bestWeapon`, `bestMelee`). Zombies drop clips (`dropLoot`
  in items.js: cops, soldiers and hazmat walkers often, big zombies sometimes, others 20%, twice as likely when you're
  low; bosses drop a pile and a medkit). The HUD blinks LOW!/EMPTY.
- The shop buys AND sells (the owner asked 2026-12-12: "exchange gear without costing a lot of coins"). Guns and the
  health upgrades sell back for their full price (Mega Health first, then the Health Boost; Mega needs the Boost);
  ammo and grenade packs for half (they're also found for free); armor can't be sold; STARTER weapons can't be sold.
  A gun's starting ammo comes only the first time you get it (`save.player.had`, which also counts guns found in a
  level), so buying and selling again never makes ammo. `gearBlock`/`gearSell`, `buyWeapon`/`sellWeapon`,
  `buyGear`/`sellGear` in game.js; `shopMsg` says what just happened.
- Things to break or search (js/props.js, the owner asked how you interact with objects): `PROPS` by decoration name.
  Breakables (`hp`: crate, trash can, computer, chair, plant, cone, table, drip stand) take bullets (`propsOnRay` in
  `hitscan`), melee (x1.5) and blasts (`blastProps` in `explode`) and may drop loot (`propLoot`). Searchables (desk,
  vending machine, dumpster, cars, jeep, kiosk, bed, cart, sandbags): E / X / USE (`useThing`, `startSearch`, 0.7 s
  ring), once each, about two in three find something (`searchFind`). `lookAt` says what's under the crosshair (doors
  and keycards too) and `drawLookLabel` draws it. A new decoration that should do something needs a PROPS line.
- Help on screen (js/guide.js): `findGoal` = a boss fight going on, else the nearest keycard you can reach, else the
  boss, else the exit. `guideField` (BFS through doors you can open, round desks/cars/lamp posts) gives the route;
  the arrow aims at the farthest route point you can walk straight to (`clearWalk`). Drawn by `drawGoal` (under the kill
  counter), `drawGoalOnMinimap`, `drawGoalOnBigMap`. Tips: `TIPS` (text per controls), `tip(id)` shows each once per
  browser (`save.tips`), triggered in `updateTips` and at events (locked door, keycard, empty gun...). Bosses have a
  `hint` in ZTYPES shown every time they wake (`bossTip`). Pause menu: mission list (`missionHTML`, keycards in the order
  you need them: `keyOrder`), HELP ARROW (`save.guide`) and TIPS (`save.tipsOff`; turning tips back on shows them all
  again). New levels work with all of this by themselves.
- Tracers (2026-12-12, the owner asked to see bullet trajectories): `hitscan` adds a tracer from the muzzle to where the
  bullet stopped; the 3D view draws it as a `line` sprite (render.js, hidden behind walls, perspective-correct); when
  it reaches a wall: sparks, dust and a bullet hole (`G.holes`, the last 90; none on doors, which move).
- Weapons (js/weapons.js): `WEAPONS` (hitscan bullets with `pellets`/`spread`/`pierce`, `melee` arcs, `flame`
  particles that set zombies on fire, `rocket`s, the `beam` laser), `AMMO` types, `GRENADE`. `aimAssist` nudges shots
  towards a zombie that's nearly under the crosshair (more on touch and controllers: `p.coarseAim`).
  `explode()` hurts zombies, players (your own blasts 35%) and sets off barrels; add it to anything new that blows up.
- Pickups (js/items.js): `ITEMS` by map letter. Full health/armor/ammo leaves the pickup where it is. Coins fly to
  you when you're close ("like a black hole", as in Part 1).
- Drawing: `buildDrawList()` collects every sprite each frame; `View.draw(cam)` renders; `drawHands` puts the weapon
  on the low-res view; `drawHUD` draws the rest at 960x540. Pixels with a channel above 249 glow in the dark (eyes,
  signs, fire): keep that in mind when drawing art.
- Controls (js/input.js): everything ends up in `INP` and `actionQ`. Pointer lock needs a click (a refusal is caught:
  moving the mouse over the game still turns). Touch buttons are `TBTN` (HUD pixels).
- Sounds: js/audio.js is Part 1's sound engine; positions are `{x, y}` in the world (`where()` pans by angle and
  fades with distance). New sounds go in `FX` (door, locked, pickup, keycard, secret, armor, step were added here).

## The map and the Zombie Sensor (1.0.4)
- **Keys are keys:** on the minimap and the big map a keycard is a little key in its colour with a black edge
  (`mapKey`, js/hud.js), never a dot, and the route to the goal is a thin line, not dots (`drawGoalOnMinimap` /
  `drawGoalOnBigMap`, js/guide.js). Red dots are zombies after you (bigger for big ones, a pulsing ring on a boss:
  `mapZombie`). Things drawn upright on the turned minimap go through `at(x, y)` in `drawMinimap`.
- **The Zombie Sensor** = upgrade `sensor` in `UPGRADES` (js/game.js): one level, 80 coins, `from: 2` = for sale once
  `save.unlocked > 2` (level 3, the Police Station, is open; `upOpen(u)`; the card says "LEVEL 3" until then). Sells
  back like the others. `hasSensor()` reads `save.player` (this device's own profile), so it works the same for the
  host and for a Wi-Fi friend, from the zombies, items, doors and props the host sends anyway; nothing new on the
  network. `makePlayer` copies every upgrade (`up` from `UPGRADES`), or a Wi-Fi save (`profileOf` -> `cleanProfile`)
  would drop it.
- With it the minimap zooms out a little (7 -> 5.5 px a cell), turns green with a sweep and a SENSOR label, and shows
  everything in range, where it really is, through walls and in rooms you haven't seen: every zombie (asleep/hanging
  ones as rings), keycards, health (green +), armor (blue), ammo (yellow), grenades (olive), coins (gold), guns (white
  star, the level's hidden gun too), props you can still search (brown box: `d.prop.search && !d.searched`), secret
  walls not found yet (gold ?) and the walls near you you haven't seen (faint). The big map does the same within
  `SENSOR_BIG` (15) cells (a green ring) and lists what the marks mean (`sensorLegend`). The first time, tip `sensor`.
  A new kind of item needs a line in `sensorMarks`.
- **Your keycards** (the owner: "some indicator of what color keys you have, maybe in the top left"): `drawKeycards`
  (js/hud.js) next to the place's name: a card in its colour for each one you have, a dashed outline for each one
  still in this level (`G.levelKeys`, which a Wi-Fi friend has too). The tiny bars in the health box went.
- **The quick punch** (the owner: "a button... so you know you have brass knuckles on... if you're shooting and you
  want to punch... or to break the crate", and "when there's a mouse at your foot and you can't really shoot it, that
  attack also gets it"): action `punch` = F, B on a controller (LT alone throws grenades now), PUNCH on a touch screen
  (in USE's place when there's nothing to use). `quickPunch(p)` (js/weapons.js) runs `p.jabT` 0..1 over `JAB.time`
  and hits at `JAB.hitAt` with `JAB_WP` (the brass knuckles, reach 1.05, arc 0.75); the gun can't fire meanwhile and
  dips while the fist goes out (`drawHands` draws `drawGunView(vc, 'knuckles', {swing: jabT})` on top). With the
  knuckles in hand it's their ordinary punch. Not in the truck, on a mounted gun or while searching.
  E/X/USE = `useOrPunch(p)` (js/game.js): punches when `usePunches(p)` (a zombie within reach in front, or nothing to
  get on, search or open), else the old use (mounted gun, search, door). Every melee hit reaches wider for small things
  at your feet (`SMALL_ARC`, `T.small`: rats, spiders, blobs, crawlers, dogs). `useThing` now uses `lookAt(p)` for a
  Wi-Fi friend (it used the host's own `G.look`). Wi-Fi: `punch` is in `NET_ACTS`; the friend's device starts its own
  jab (`G.ghost`, no hit) for `punch` or a `use` that would punch, the host does the hit.
  Tested: a rat 0.55 away at 50 degrees off to the side dies to one punch (a plain punch's arc was 34 degrees), the
  gun doesn't fire during it, E breaks a crate, searches a desk, opens a door, gets on and off the mounted gun, F with
  the knuckles in hand is their own swing, no punch on the mounted gun, B = punch and LT = grenade on a pretend
  controller, the touch PUNCH button, pictures of the jab with the shotgun and the minigun.
- Music: 1.0.4 switches music on once for every save (`save.musicV` 2; MUSIC: OFF in the pause menu still sticks).
- Tested 2026-12-14: the marks in a level (pictures), the shop card (not for sale / BUY 80 / YOU HAVE IT), buying
  refused before level 3, buy/sell +-80, the save keeps it (bad values -> 0/1), `makePlayer` and the Wi-Fi profile
  keep it, the music switch (old save -> on, musicV 2 + off -> off, Reset keeps it), the bot won Police Station,
  Subway and School with the sensor on and the HUD drawn every 5 steps (2,641 frames, 265 with the big map, no
  errors), and the sensor costs well under 0.1 ms a frame in the Lab (137 items, 143 props, 199 zombies).

## Hidden guns and keeping your gear (1.0.3)
- `L.secretGun` (one per level, not the highway: it has no secret walls): `placeSecretGun(L, start)` (js/items.js,
  from `placeThings(L, things, start)` in startLevel and a friend's `buildLevel`) puts it in the biggest pocket you can
  only get into through a secret wall ('%'), in the free cell furthest from that wall (no item, decor, barrel or
  zombie there, on the floor); a pocket already full of things is skipped (the Power Plant's biggest is). The map
  itself doesn't change, so `'^'` weapons in the open are as before (`weapons`), and check_levels still says a `'^'`
  behind a secret wall is a problem. The guns: hospital flaregun, downtown shotgun, police magnum, subway smg, school
  bat, mall axe, stadium magnum, sewers autoshotgun, power rifle, airport saber (in the luggage room), bunker flamer,
  lab laser. With the open ones every gun but the starters can be found; check_levels says so if one can't
  (`WEAPONS` there now has magnum and flaregun).
- A gun you already have gives its ammo; a melee weapon you already have gives a quarter of its price in coins.
- `keepGear(start, p)` (game.js) = what a lost level keeps: guns = start + found, ammo/grenades/armor = what you have
  now (up to the bag's size), never less than at the start, the gun in your hand. Used by `keepCoins` (death,
  restart, quit), the Wi-Fi host's `levelLost` for friends and a friend's own `saveMine(false)`; profiles still go
  through `cleanProfile`.
- Tested 2026-12-13: all 12 hidden guns behind a secret wall, reachable, on a free cell; the airport's Laser Sword in
  its room (picture); found the hospital's Flare Gun, died: kept it, the shotgun and 180 bullets; 12 of 150 bullets
  at death = 150 back; a second bat = 10 coins; booby-trapped gear (fake names, 1e12 bullets) capped; all 13 levels
  win guidePlay; check_levels passes; Wi-Fi on 8831: a friend found the Flare Gun, everyone went down, the friend kept
  it and 300 bullets (host and the friend's own save), and the friend saw the school's hidden bat where the host had it.

## The difficulty record (1.0.2)
- `save.wins[i]` = a number 1-15 per level: bit k set = beaten on `DIFF_IDS[k]` (easy, normal, hard, insane). `cleanSave`
  takes only 1-15 per real level (a win there also counts as beaten and opens the next level); `migrateLevels` moves
  it with `best`. `save.beaten` stays (it opens levels). Levels beaten before 1.0.2 have no difficulty: the levels
  screen says "beaten before difficulties were saved" (nothing is guessed).
- `recordWin(i, d)` (game.js) is the one place a win is written (levelDone, and netMarkBeaten for Wi-Fi friends); it
  returns true the first time on that difficulty (`G.firstOn`: "First win on HARD!" on the win screen, otherwise
  "Beaten on HARD.", plus a difficulty box). The difficulty can only change outside a level, so `save.diff` at
  levelDone is the one played.
- Screens: `diffRow(box, after)` makes the EASY/NORMAL/HARD/INSANE buttons (levels screen `lvDiffRow`, Wi-Fi lobby
  `lDiffRow` for the host; the title screen keeps its own `diffRow` buttons, all three change `save.diff`).
  `winBadges(i)` = the four badges on a level card (✓ and lit in `DIFF_COLS` where beaten, the one you'll play on
  outlined); `lvTally` counts each difficulty. A friend's lobby says the host's difficulty (`lDiffNote`).
- Wi-Fi: the host keeps `wonD` per friend and sends `wd` (lists of [level, difficulty index]) and `df`; a friend checks
  them with `nList`/`pickOf` and records only new ones. `won` (levels only) is still sent for copies from before
  1.0.2. `playDiff()` = the host's difficulty on a friend's device, `save.diff` otherwise.
- Tested 2026-12-13: an old save (three levels beaten) shows the note; wins on EASY, again on EASY, on INSANE and on
  NORMAL saved and survived a reload; the levels screen on a computer and a sideways phone (812x375); Wi-Fi on 8831:
  the host on HARD won level 1, the friend (set to EASY) got it saved on HARD with "First win on HARD!"; booby-trapped
  `wd`/`df` and save values (negative, 1e20, text, `__proto__`) ignored.

## Bullet holes and falling down (1.0.1)
- Why: the minigun set `z.flash` (a white whitening) on every one of its 22 hits a second and flipped the sprite left
  and right, so zombies under fire looked like white flickering ghosts, and a kill was a 0.2 s squash into the body.
- Holes: every hitscan hit (`hitscan`: guns, pellets, the mounted gun; not melee, flames, the laser or blasts) calls
  `zombieHole(z, side, h)` (js/zombies.js): kept in `z.holes` (at most `ZHOLES` 28) in walk0 pixels, x from the middle as
  the shooter saw it (`HOLE_SIDE` in weapons.js, checked: the holes land where the crosshair was), y up from the feet.
  `holedZombiePic` (js/items.js) stamps them (a dark 2x2 hole, a goo edge, sometimes a drip) onto a copy of the picture
  shown, made again only when the picture, the hole count or the flip changes. On the lying picture they go along the
  body (every people-shaped dead frame has its head on the left), in the top part of each column (the puddle is below).
- Under the minigun and the mounted gun (`dance`, now also in `TURRET_WP`): the hurt frame, no flash, no flipping, a
  small twitch (`rot`, about 0.1 rad) and 0.012 of jitter. The minigun's knock-back is 0.3 (it used to shove them back
  about 5 cells a second while "frozen").
- Dying (`ZFALL` in js/items.js): people-shaped zombies (`topples`: not bosses, flyers, small ones or `T.body` kinds
  like slimes and gators, which keep the old squash) hold the hurt pose for `hold` 0.08 s, topple sideways over `time`
  0.42 s (the angle grows with time squared up to 1.42 rad, the feet slide the other way so it lands where the body
  will lie), then show the dead frame (flipped to match the side) with a little bump, and `updateZombies` plays `thud`
  and drops goo when it lands. Which side: away from the shot that killed it (`z.fallA`, set in `hurtZombie`) as seen
  from your own position (`zFallSide`, fixed the first time it's drawn), or the zombie's own side (id) when the shot
  came straight from you. No white flash on dead zombies.
- The renderer draws turned pictures with `turned()` in js/render.js (`s.rot`, round the middle of the bottom edge,
  nothing below the feet); everything else still takes the fast path.
- Wi-Fi: the zombie row has 20 = the number of holes (a guest places them itself the same way every time with
  `seedHoles`) and 21 = `fallA` (9 = none). Both checked with `nInt`/`nNum`. Old and new copies still play together.
- Tested 2026-12-13: holes on the aimed side, the twitch, the topple and the lying body with holes (picture strips
  from the view), 11 humanoid kinds checked head-left, render +0.7 ms with 10 zombies twitching, the mounted gun (8
  walkers, no errors), all 13 levels win `guidePlay`, check_levels passes, Wi-Fi host + guest on 8831 (the guest got
  the holes, the fall angle and toppled the same way; bad values capped).

## Drawing details
- Tall walls outdoors: a level's `tall: { wall char: height }` or `{ wall char: [height, upper-floor texture] }`
  (game.js builds `G.tallH`/`G.tallUp` by texture id). From an outdoor cell a ray keeps going past low walls to draw
  taller ones behind; walking into a building, the building front above the doorway (the "lintel") is drawn; looking
  out of a doorway, everything is clipped to the doorway's top. Indoors every wall is 1 tall.
- The art files were made by helpers working to the contract above:
  - js/texart.js: 79 textures, 2 skies, 67 sprites. Its helpers are `tex()`, `spr(name, w, h, info, draw)`,
    `R(c, x, y, w, h, col)`, `P(c, x, y, col)`. The `tank` decoration is an army tank; `specimen` (glass lab tube) and
    `pumptank` (sewers) were added for the indoor tanks.
  - js/zombieart.js: 34 types, 181 frames, ~50 ms. Bosses are 130-196 px wide, hw 0.95. Floating frames: bat,
    spider `hang` (drawn just under the ceiling with the thread going up), mascot `special` (mid-jump, so its actual
    hop is only 0.3 high).
  - js/gunart.js: every weapon is a small 3D model drawn once into cached sprites; each frame only adds the flash,
    flame jet, beam or swing streak. Placement, recoil and flash size per gun are one line each in `GUNS`; swing poses
    in `MELEE`/`SWING`; the throw in `THROW`.
- Things right in front of the camera are skipped (`near`, and particles closer than 0.45), or flames fill the screen.
- Flamethrower flames start small and grow as they fly (items.js `buildDrawList`).

## Weapon specials (v0.6)
- Each WEAPONS entry has `special` (the line in the shop, in the note box when you find it, in the README) and its
  effect fields: stun (s, not bosses; heavy zombies less), slow [speed x, s] (bosses at least 0.8), headMul (the pistol's
  3x headshots), finisher (the machete kills a zombie below 35%), ap (the rifle goes through riot shields: hurtZombie
  `o.ap`), pierce, blastBack (shotguns: SHOT_HITS counts pellets per zombie per shot; 4+ = thrown back and stunned),
  dance (the minigun and the mounted gun refresh a short stun and z.danceT: the zombie holds its hurt pose and twitches,
  no white flash; see "Bullet holes and falling down (1.0.1)"), shock (rocket
  explosions: a ring, survivors thrown back and stunned, kills `o.gib` = blasted apart, no body), dust (laser kills
  turn to glowing particles, no body; `z.gone` hides a zombie's sprite), flare (the Flare Gun, shells).
- `onHitSpecial(p, z, wp)` applies them after a hit (hitscan and melee). Burning zombies set touching ones alight
  (zombies.js, the burn block). Knock-back slides now happen while stunned (the stun check comes after the slide).
- Flares: `fireFlare` (a lobbed shot, kind 'flare'), `landFlare` (G.flares, at most 6, FLARE_TIME 10 s: sets zombies
  near it on fire) and `addTempLight` in js/light.js (a flickering light with a life, kept in G.flickers and removed
  after it fades). `flarePic` draws it. Magnum sound 'magnum', Flare Gun 'glaunch' (both in js/audio.js).
- Their first-person models and icons are `magnum` and `flaregun` in js/gunart.js GUNS.

## Aiming up and down, headshots (v0.3)
- The owner (2026-12-12): aiming was "one-dimensional": no headshots, and a crawler got hit while the crosshair was
  over it. Now you look up and down (`p.pitch`, at most `PITCH_MAX` = 0.36 rad; the view shears: `cam.hz` moves by
  tan(pitch) x FOCAL) with the mouse, a touch drag, the right stick or Page Up / Page Down (End = straight ahead), and
  every shot has an up/down slope: `hitscan(p, a, wp, slope)`, `shotEnd` (a wall, the floor, an indoor ceiling, or the
  sky over a wall), rockets, flames, grenades and the laser follow it.
- `zBody(z)` = how high a zombie is now (lo, hi, where the head starts) from its art (`hw`) and `HEADS` (measured on
  each picture: empty rows above the head, the neck). Dogs, rats, bats, spiders, slimes and gators have no head zone.
  A head hit does `HEADSHOT` (2) times the damage (`BOSS_HEADSHOT` 1.5), goes over riot shields (`o.head`), shows a
  gold hit marker, a ring on the crosshair when it's on a head, and HEADSHOT! when it kills (counted on the win screen).
- `EYE` went from 0.6 to 0.5 because walkers are 0.72 tall with the head from about 0.53 up: at 0.6 every level shot
  was a headshot. Now the crosshair rests on the chest and you raise it a little for the head.
- `aimUpDown(p, a)`: if you're on a zombie, the shot goes where you aim. Otherwise help onto the nearest one lined up:
  touch/controller within 0.2 (to the chest), mouse within 0.018 (to the nearest edge, the shoulders rather than the
  head), AIM UP/DOWN: AUTO always (`save.aimAuto`, keeps you looking straight ahead, like the old games). Help never
  makes a headshot. Something at your feet or overhead beyond `PITCH_MAX` is hit when you look all the way down/up
  (touch/controller: halfway). With a mouse, a level shot over a crawler, rat or dog misses.
- Looking up past the top of a sky panorama shows the sky's top colour (`topColour` in render.js), not a repeated row.
- The test bots aim with `aimAt(p, z)` (the chest) in tools/test_helpers.js, and stop when they get no kills for 90 s.

## Bosses must be fair
- 2026-12-12 the owner found The Head Nurse "unfair": she threw 3-5 fast syringes aimed ahead of you (impossible to
  dodge, 14 each) and had 1800 health. Now: a 0.75 s wind-up (arm raised, `windup` sound, she stands still), then 3
  (4 below half health) slow syringes (speed 5, 8 damage) thrown straight at where you are (`enemyShot` lead 0), every
  3.8 s (2.8). Health 1200, bite 14. Syringes glow. Every boss bite now has a 0.4 s lunge you can step back from, and
  the boss stops for a moment after a bite. A bot that circles her wins every time with only the starting pistol
  (60 bullets) and keeps 68-100 health; standing still still gets you hurt.
- With ammo that runs out, the other bosses had too much health: Road Hulk 2700, Conductor 2600, Mega Mascot 3000,
  Rat King 2800, Patient Zero 5600. Patient Zero's acid and spitters aim less far ahead (lead 0.2 and 0.35).
- Keep new boss attacks dodgeable: a clear wind-up, projectiles you can see and sidestep, and a `hint`.

## Balance notes (v0.1)
- Bosses bite every 1.5 s (not 1.0) and a boss or brute bite knocks you back out of reach. The Head Nurse has 1800
  health. A dumb bot with only the pistol still died at the first boss even on EASY, so watch for "too hard" reports
  from the family; the bot with a minigun in god mode clears each level in 1-3 minutes.

## Testing
- `tools/test_helpers.js` (load it in the page's console, see its first lines): `view(lv, {out, seed, gun, zombies})`
  jumps into a level, `botStep(secs)`, and `autoPlay(lv)`: a bot that plays a whole level (keycards in order, doors,
  the boss, the exit) in god mode. Run `autoPlay` on every level after any map or door change: all six end in 'win'.
- `guidePlay(lv)`: a bot that finds its way ONLY by the objective arrow (all six levels win: the arrow really leads
  through each level). `ammoPlay(lv, opts)`: follows the arrow with real ammo (starter weapons plus earlier levels'
  guns, or opts.owned/opts.ammo) and reports the share of time spent with melee. v0.2 numbers (normal, no shopping,
  never breaks crates or searches): Hospital ~20%, Downtown ~16%, Subway 20-35%, Mall 20-55%, Sewers and Lab ~0%.
  Rerun both after any change to levels, weapons, ammo or the guide.
- `python3 tools/take_screenshots.py [scene ...]` retakes the README pictures (scenes in tools/screenshot_scenes.js;
  `help` shows the objective arrow, the minimap route, the crosshair label and a tip).
  - The action pictures at the top of the README (2026-12-14, the owner: "badass and hardcore screenshots"): `hero`
    (the minigun into a horde, the big top picture), `chaingun`, `inferno`, `kaboom`, `laststand`, `finalboss`,
    `saber`, `gotyou` (the death scene), plus the old `turret`. Under them, "Every place" has one picture per level.
  - `scene@N` starts the game's dice (Math.random) from N, so the same N gives the same moment; `SEEDS` in
    take_screenshots.py keeps the N picked for each action picture. Try others with
    `take_screenshots.py hero@4 hero@5 --out <scratch folder>` and look at them before replacing one.
  - Traps found making them (a still picture keeps what a moving game shows for a tenth of a second):
    the white hit flash and the light of a shot or blast bleach zombies into white "ghosts" (`freeze()` clears
    `z.flash` and turns `G.light` down, every frame, because a barrel or bomb hit by a blast goes off a moment later
    on a timer); places under floodlights (the lab yard, the airport hangar, light 400-700 where 256 is normal) look
    white too (`glare()`, and `bestSpot(outdoors, maxLight)` for the action scenes); runners reach the camera in a
    second, so placed crowds shuffle at 15% speed (`rows()`), except in `gotyou`, where they have to come and feed.
- `python3 tools/dev_server.py 8801` (or `outbreak` in .claude/launch.json when the session starts in this folder),
  then http://127.0.0.1:8801/. It shows the whole folder, so it only listens on this computer. Stop it afterwards.
- A hidden pane doesn't animate: drive the game from the page with `step(1/60)` and `render()`.
  `startLevel(i)` jumps straight into a level. `G.godMode = true` stops damage.
- `python3 tools/check_levels.py` checks every map after any map change.
- Tests change the save (localStorage `jacob-zombie-outbreak.v1`): back it up first and put it back afterwards.

## The public web page (GitHub Pages)
- https://marknakasone85.github.io/Jacobs-Zombie-Outbreak/ is served by GitHub Pages straight from `main` (the whole
  repo, with `.nojekyll`). Every `git push` updates it within a minute or two. Parts 1 and 2 are on the same website
  (marknakasone85.github.io), so every save key and cache name must be Part 3's own (`jacob-zombie-outbreak.v1`,
  `zombie-outbreak`).
- Fonts come from `css/fonts`, nothing from other websites; `index.html`'s Content-Security-Policy line enforces it.
- Home screen and offline (like Parts 1 and 2): `manifest.webmanifest`, `icons/` (drawn by `python3 tools/make_icons.py`
  with `tools/icon_art.js`: the patient zombie in a red crosshair; `maskable-512` keeps it inside Android's circle) and
  `sw.js` (keeps a copy of every file for offline: it reads the css/ and js/ files from index.html and the fonts from
  css/style.css, so new js files are kept by themselves; a new kind of file elsewhere must be added to `gameFiles()`).
  `setupApp()` in js/game.js turns them on only on https + `onPublicWebsite()` + not inside a frame, so never in the
  Artifact, a double-clicked copy or the test server.
- Testing offline: the app's browser pane refuses service workers, so hidden Chrome driven through its DevTools port
  was used (2026-12-12): register sw.js on the test server, then network off and reload: the game started from the
  copy (30 files) and level 1 ran.

## The Claude Artifact
- Published (private to the owner until they share it): https://claude.ai/artifact/Wph8N1eEhR2NUCMQhLEhmY
  ("Jacob's Zombie Outbreak", slug f181b51a-4903-49f4-9d4c-d34295d46baf). Saves there are per browser.
- `python3 tools/make_artifact.py` writes `artifact.html` (CSS and fonts inside, no CSP line) and prints the files to
  publish: artifact.html as index.html plus every js/ file (publish_files, with the slug and the live version to
  republish). artifact.html is in .gitignore. A session started in another folder can't attach files from here:
  copy artifact.html and js/ into its scratchpad first (that's how v0.1 was published).
- Pointer lock (mouse look) is asked for only from clicks; if the frame refuses, moving the mouse over the game still turns.

## The Wi-Fi host app (1.0)
Ported from Part 1 (its "The Wi-Fi host app (2026-11-29)" notes have the longer story): a Mac, Windows and Linux "installer"
so families can host Wi-Fi games without a terminal. Phones don't host: they join in the browser. Each release has
`Zombie-Outbreak-<version>-Mac.zip` (`.app`, Apple chip and Intel), `-Windows.zip` (a folder with `Zombie Outbreak.exe`) and
`-Linux.tar.gz`, each with a `READ ME FIRST.txt`, next to the plain game ZIP from `tools/make_release.py`.
- `tools/share_server.py` was already Part 1's current one (nothing had to be ported): `start()` is shared with `main()`,
  `ROOT` can be set, `FILE_TYPES`, exclusive port on Windows, optional `resource`, no ":" in addresses. Its `Server` header is
  `ZombieOutbreak`, which is how the app tells "this game is already shared" from another program on the port.
- `tools/host_app.py`: a tkinter window. Sets `share_server.ROOT` to the game packed inside the app (only index.html, css/ and
  js/), calls `share_server.start()`, opens `http://localhost:<port>`, shows the friends' address, the latest server line and
  when it stops; closing it (or Cmd+Q) stops sharing. Ports 8030-8039: if 8030 already runs this game it says "already being
  shared". `--test N --report f.json [--local] [--port P]` is for tests. Without tkinter it prints to the console.
- `tools/build_host_app.py`: PyInstaller 6.11.1 (onedir, `--windowed`) + Pillow 11.0.0 (icon from `icons/icon-512.png`); Mac zips
  with `ditto` (a plain ZIP breaks the app); `--universal` = universal2 (needs python.org's Python). The version comes from
  `VERSION` in js/util.js. Output in `dist/host/`; `build/` and `dist/` are gitignored.
- `tools/test_host_app.py <download>`: unpacks it like a family would, starts the app on port 8837 for 25 s (not 8030, the family may
  host; not 8797, Part 1's test) and runs 22 checks (right file types, refuses LICENSE, `..`, `%252e`, `::$DATA`, `C:`, .git,
  tools/, folders, a website's name; hosting works; closes cleanly; window opened).
- `.github/workflows/host-app.yml`: builds and tests all three on GitHub's machines (Mac on `macos-latest`: old Mac runners are
  retired) when a release is published, and attaches them only if all three pass. By hand: Actions > Wi-Fi host app > Run
  workflow, with a tag. Pushing a workflow needs the gh `workflow` permission.
- Releases: raise `VERSION`, `python3 tools/make_release.py` (game, Wi-Fi share, README, LICENSE only; look inside for private
  details), push, then `gh release create v<version> dist/....zip`; publishing starts the workflow.
- Not signed (Apple notarizing and Windows signing cost money a year), so the first start needs Mac: Privacy & Security > Open
  Anyway; Windows: More info > Run anyway, and Allow on private networks. The README and READ ME FIRST say so.
- To build the Mac app here: a Python 3.13 with tk (`conda create -p <scratchpad>/py313 -c conda-forge python=3.13 tk`, then pip
  install the two pinned tools), `python tools/build_host_app.py`, then `python tools/test_host_app.py dist/host/<zip>`. After
  any change to `share_server.py` also run `tools/test_share_server.py` on port 8831 with `--local`: start the server, press HOST first
  (`curl -X POST -H 'X-Zombie: 1' -H 'Content-Type: application/json' -d '{}' http://localhost:8831/net/host`), or its
  "wrong codes" check gets 409 (no game hosted) instead of 429. 43 of 43 pass that way.

## Sounds (1.0)
The owner (2026-12-13, nearly final): "slightly different sounds"; background music "don't really need it", so it is
there but OFF by default (1.0.4: the owner asked for music that changes with the danger, so it changes now and is
switched on once for every save). Everything is still made in code in js/audio.js (no sound files, nothing from the network).
- **Zombies: every kind sounds like itself** (`ZSND` in audio.js, by type). `Sound.zombie(z, kind)` with kind = groan,
  screech (spots you / winds up a charge), attack, hit, die, roar (a boss wakes). It uses only `z.type`, `z.voice`, `z.x`,
  `z.y`, so a Wi-Fi friend plays the same from the host's `zv` list (netgame.js checks the type and the six kinds; no other
  list to keep). A `ZSND` entry = `v` (a `ZV` name or voice settings), `body` (an animal voice in `AV`, played by
  `animal()`), `pitch`, any kind as a function `(x, f, v)` that replaces the shared one in `ZK`, and `add(x, f, v, kind)` for
  noises on top. A type with no entry uses its ZTYPES `voice`/`body` and the shared sounds, so **a new zombie or boss works
  at once; give it a ZSND line to make it its own.** Walkers sound like their outfit (1.0.4, see "Walkers sound like
  their outfit" below; each zombie also a little higher or lower, `z.voice`). Runners pant, crawlers drag along the floor, brutes snort and stamp, bloaters gurgle and swell before
  they burst, spitters gargle and hock, bomb carriers whimper with the bomb ticking, riot zombies are muffled by the helmet
  and bang the shield, screamers sob, mannequins are hollow plastic (creaks and knocks, no goo). Each boss has a signature:
  the Head Nurse cackles and hushes, the Conductor's train horn and steam chuff, the Mega Mascot's squeaky toy, the Rat
  King's swarm, Patient Zero's two voices, the Riot Captain's megaphone and siren, the Lunch Lady's ladle and pans, the
  Linebacker's "HUT!" and a referee's whistle when he falls, the Live Wire's buzzing voice and power-down, the Baggage
  Brute's suitcases, the General's barked orders and brass call, the Big Rig's air horn and diesel chug.
- `voice()` options: `buzz` (a square rattle: at a slow `raspHz` it chops a voice into pants, sobs, cackles, barked
  words), `lp`/`hp` (muffled by a helmet or a costume / squashed through a megaphone), `spare` (only if a voice is free: hurt
  grunts never take a groan's place), `must` (the players' own oof and death, never skipped).
- **Guns** keep their names in WEAPONS (`sound`, `hit`); each has its own character (the 9mm's slide, the .44's ringing
  steel and cylinder, the flare's fizz, the pump, the auto shotgun's bolt, the SMG's papery brrt, the 7.62's crack, the
  minigun's motor that winds down, the laser's charge and crackle, every melee swing and hit). `swap` plays the raise
  sound of the gun now in your hand (`RAISE`), `dryfire` the empty click of that gun, `saberhit` the sword's sizzle,
  `autoshotgun` the auto shotgun (until weapons.js names it, `shotgun` played by a player holding it plays it too). The
  Laser Sword hums while it's in your hand (endFrame holds the 'hum' loop). The mounted gun (js/turret.js): `turret`
  (11 a second: short and deep), `turretmount` (getting on/off), `overheat` (steam and a warning ping).
- **Where a sound is:** `where()` pans, makes far sounds quieter and duller, and muffles anything behind a wall or a shut
  door (`canSee`, a lowpass in `bus()`). Outdoors the gun echo is longer (`echoK`, checked 10 times a second).
- **Footsteps** depend on the floor: `Sound.play('step', p)` looks up the floor texture under p (`FLOOR_KIND`: tile,
  concrete, metal, wood, carpet, soft (grass/dirt/turf/track), gravel (rails), wet (sewer), water; raised floors use their
  top; an unknown floor is guessed from its name) and `'splash'` is the wading step. **A new floor texture: add it to
  FLOOR_KIND.** `Sound.play('step', p, 'metal')` forces a kind; `Sound.floor({x, y})` says what's there (testing).
- **Ambience** (`AMB` by level id; a level may borrow another's with `amb: 'sewers'`; unknown ids get `default`): a soft
  rumble bed, a draft/wind layer (louder outdoors when `wind: true`), a hum, and events now and then somewhere around you
  (`AEV`: heart monitors, PA chimes, sirens, drips, trains, pipes, far moans, thunder, the school bell, flickering tubes,
  sparks, steam, jets, klaxons, radios, a ghostly crowd, car alarms, creaks, the mall's tinny tune, bubbling tanks,
  debris). **A new level needs an AMB line** (or it gets the default). It runs only in 'play' (fades out for the pause
  menu, the game-over panel, win, the map, the shop and the title; quieter while you're down), started and stopped by
  `tick()` from `Sound.endFrame()`, so game.js needs no calls. Phones: one layer, events less often. Only on this device.
- **Music** (`save.music`, MUSIC: ON/OFF in the pause menu and the Wi-Fi menu, cleaned by cleanSave, kept by Reset
  progress; on by default since 1.0.4, `save.musicV` 2): original and made up as it plays (a drone, a bass pulse, a
  heartbeat, cold bell notes, a pad; D with a flat second); a new variation every 8 bars; its own bus, quieter in the
  pause menu, fades out when you go down, off outside levels. Only on this device. It doesn't run while sound is muted.
- **Music changes with the danger** (1.0.4, the owner: "background music that changes, like when you're getting around
  harder parts"; built by a helper agent, checked here). `musMood()` gives 0 EXPLORE (drone, soft pad, cold bells, no
  beat, 84 bpm), 1 DANGER (1-5 chasing within 12 cells, an enemy shot within 12, or under 30% health: bass pulse, a
  heartbeat racing at 3+, a clock tick, 90 bpm), 2 FIGHT (6+ chasing, or under 30% health with something on you: kick,
  snare, hats, busy bass, a rising riff, swells, 100 bpm), 3 BOSS (any boss in G.zombies not idle or dead, so it works on
  a friend's device: driving drums, tom fills, a distorted power-chord riff `chug`/`RIFFS`, a tolling bell, 112 bpm; a
  stinger the first time each boss wakes: a hit, a hush with a swell, the theme at the next bar line). It rises at the
  next beat and falls only `MOOD_HOLD` (7) s after the danger is gone, at a bar line, with a sweep. After a fight, once
  safe, an "all clear" D major chord. Low health alone is DANGER, not FIGHT (or a hurt player in an empty corridor gets
  the fight beat until healed). Phones: no pad, lead riff or toms, off-beat hats, a one-note riff, lower drums
  (`DRUMS`). `Sound.stats().mood` shows the mood. Measured in real time (2026-12-14, sound sent into a silent gain in
  the pane): EXPLORE -> DANGER 0.8 s after 2 zombies chase, -> FIGHT 0.3 s after 8, -> BOSS 0.3 s after the boss wakes,
  back to EXPLORE 7 s after it's gone; no errors. (Headless Chrome's `--virtual-time-budget` runs the timers faster than
  the audio clock, so the moods lag there: test music in real time.)
- **Walkers sound like their outfit** (1.0.4, the owner: "more different zombie sounds for like different zombies"):
  `SKV` in audio.js, by `z.skin`, the same shape as ZSND (`v` voice settings, kinds as functions). Each skin has its own
  pitch range and throat, plus, only some of the time (`often(p)`, less on phones), a noise that goes with the clothes.
  patient: high wavering moan, shuffling feet. doctor: low mutter, wheezy cough. nurse: sobbing, sniffles. cop: gruff
  bark, belt radio (`walkie`). worker: grunts, a tool clank. shopper: whiny moan, a crinkly bag. soldier: gruff growl,
  barked HUP, gear, helmet clank. scientist: wheezy mutter or mad giggle, test tubes. hazmat: muffled (lp 750),
  breathing through the mask (`respire`), air hissing out at death. sewerman: gurgling, splashy steps (`slosh`).
  firefighter: muffled (lp 950), the air tank's hiss, the motion alarm when they fall (`passAlarm`). pilot: thin drawl
  (hp 300), the cabin chime. janitor: jangling keys. athlete: fast panting, squeaky sneakers. civilian: the shared moan.
  **A new skin needs an SKV line** (or it keeps the shared moan). Wi-Fi: `zv` carries the skin as its 6th item; a
  friend's device takes only a name in `Sound.skins` (own()). Tested: all 15 skins x 5 kinds play with no errors, junk
  names (`__proto__`, a 5,000-letter string, numbers, null, HTML) are ignored, and over Wi-Fi a friend heard worker,
  civilian and cop walkers with their own voices.
- **Levels (measured 2026-12-13 with `Sound.level()`):** gunshots peak 0.5-0.73 (the .44 loudest), ambience ~0.04-0.06,
  music ~0.06 (peaks ~0.17), far events up to ~0.15. The compressor starts at 0.16: keep beds and music under it.
  1.0.4 music alone (pause, then /0.45): means ~0.06 in every mood; desktop peaks EXPLORE 0.10, DANGER 0.14-0.18, FIGHT
  0.14-0.16, BOSS 0.13-0.17; phone peaks 0.16-0.24 (the old phone music 0.20-0.25). `Sound.level()` reads after the
  compressor, whose makeup gain makes quiet sounds read ~1.8x louder; before it the music peaks at 0.05-0.10.
- **Testing:** a real click is needed before sound starts; then `Sound.stats()` = { live mixers, voices, amb, music, notes
  (music notes sounding), loops, floor (last step), errs/lastErr (hiccups caught inside sounds) }. A minute of bot play
  (all guns, music on): live stays 1-10 at rest (peaks ~110 in a minigun fight on a computer, ~70 with the phone mix), no
  errors; `Sound.event(name)` plays one ambience event. A hidden pane doesn't animate: call `step(1/60)` and
  `Sound.endFrame()` yourself, with real waits so the sound clock moves.
