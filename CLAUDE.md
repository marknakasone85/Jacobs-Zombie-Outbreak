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
Part 2 ended with the horde broken at THE SUPER FORTRESS. In Part 3, COMMANDER (on the radio, from Part 2) sends you
into the infected city to find where the outbreak started and bring back the cure:
hospital -> downtown streets -> subway -> shopping mall -> sewers -> the secret lab under the army base -> rescue.

## How it is drawn
- The 3D view is a software raycaster (js/render.js) drawn into a 480x270 pixel buffer (`RW`, `RH`), scaled up
  with no smoothing (chunky retro pixels). The HUD and menus are drawn on top at 960x540 (`W`, `H`).
- The world is a grid of square cells. 1 cell = 1 world unit. Walls are 1 unit tall. The player's eye is at
  height `EYE` (0.6). x grows to the east (right on the map), y grows to the south (down on the map).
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
  army_wall, sandbag_wall, lab_panel, lab_hazard, lab_computer, lab_tank, lab_window.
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
- Weapon ids: bat, axe, saber, pistol, shotgun, smg, rifle, autoshotgun, flamer, rocket, minigun, laser.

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

## Rules the owner cares about (carried over from Parts 1 and 2)
- Version 0.1 was started on 2026-12-12 when the owner asked for "a Part 3 that's more like a Doom style one, mainly
  indoors or kind of a mix... first person shooter... traveling around trying to survive the zombies... all the
  different types". There is a local git repo, but no GitHub repo or public page yet: creating them is the owner's
  call (Parts 1 and 2 are public repos with GitHub Pages, so ask before making this one public).
- Part 3's private Claude Artifact: see "The Claude Artifact" below.
- Kid-friendly: green zombie goo, never red blood; health packs have a GREEN cross. No real brand names, logos,
  insignia or real aircraft markings (real calibres like "7.62" are fine).
- Keep it small and easy to deploy: no build tools, no npm, no outside scripts, fonts, trackers or analytics.
  Fonts are in `css/fonts` (OFL). `index.html` has a Content-Security-Policy line that enforces this.
- License: MIT (`LICENSE`, copyright Mark A. Nakasone), like Parts 1 and 2.
- Never write the family's home Wi-Fi address, network name or location in any file.
- The owner adds requirements as they go; new requests extend the game. Never remove levels.
- Each game stays in its own folder with its own servers and settings (Part 3's test server is port 8801).

## How the game works
- States (js/game.js): 'title' (menus over a slowly turning view of level 1, `G.attract`), 'map' (journey map +
  COMMANDER on the radio, js/story.js), 'shop', 'play', 'pause', 'over', 'win', 'ending'. `goTo(i)` = map -> shop
  (not before the first level when you have no coins) -> `startLevel(i)`. Level clear -> `levelDone()` (saves) ->
  win screen -> `goTo(i + 1)`, or `startEnding()` after the last level.
- Saving: `save` in localStorage `jacob-zombie-outbreak.v1`, always cleaned by `cleanSave()` (numbers clamped, only
  known weapon ids). `save.player` = what you carry between levels (owned, ammo, grenades, coins, armor, maxHp).
  `G.levelSnap` = save.player at the level start; dying or quitting puts it back but keeps the coins picked up
  (`keepCoins`). Health is full at every level start.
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

## Balance notes (v0.1)
- Bosses bite every 1.5 s (not 1.0) and a boss or brute bite knocks you back out of reach. The Head Nurse has 1800
  health. A dumb bot with only the pistol still died at the first boss even on EASY, so watch for "too hard" reports
  from the family; the bot with a minigun in god mode clears each level in 1-3 minutes.

## Testing
- `tools/test_helpers.js` (load it in the page's console, see its first lines): `view(lv, {out, seed, gun, zombies})`
  jumps into a level, `botStep(secs)`, and `autoPlay(lv)`: a bot that plays a whole level (keycards in order, doors,
  the boss, the exit) in god mode. Run `autoPlay` on every level after any map or door change: all six end in 'win'.
- `python3 tools/take_screenshots.py [scene ...]` retakes the README pictures (scenes in tools/screenshot_scenes.js).
- `python3 tools/dev_server.py 8801` (or `outbreak` in .claude/launch.json when the session starts in this folder),
  then http://127.0.0.1:8801/. It shows the whole folder, so it only listens on this computer. Stop it afterwards.
- A hidden pane doesn't animate: drive the game from the page with `step(1/60)` and `render()`.
  `startLevel(i)` jumps straight into a level. `G.godMode = true` stops damage.
- `python3 tools/check_levels.py` checks every map after any map change.
- Tests change the save (localStorage `jacob-zombie-outbreak.v1`): back it up first and put it back afterwards.

## The Claude Artifact
- Published (private to the owner until they share it): https://claude.ai/artifact/Wph8N1eEhR2NUCMQhLEhmY
  ("Jacob's Zombie Outbreak", slug f181b51a-4903-49f4-9d4c-d34295d46baf). Saves there are per browser.
- `python3 tools/make_artifact.py` writes `artifact.html` (CSS and fonts inside, no CSP line) and prints the files to
  publish: artifact.html as index.html plus every js/ file (publish_files, with the slug and the live version to
  republish). artifact.html is in .gitignore. A session started in another folder can't attach files from here:
  copy artifact.html and js/ into its scratchpad first (that's how v0.1 was published).
- Pointer lock (mouse look) is asked for only from clicks; if the frame refuses, moving the mouse over the game still turns.
