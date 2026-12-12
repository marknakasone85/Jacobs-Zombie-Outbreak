# Jacob's Zombie Outbreak

**Part 3 of Jacob's Zombie Survival.** A first-person zombie shooter in the old-school style: fast, chunky pixels,
keycards and doors, lots of zombies, and a boss at the end of every level.

The Super Fortress held (that was Part 2), but the zombies keep coming out of the city. COMMANDER sends you in to
find where the outbreak started and bring back the cure. Fight your way through a hospital, the city streets, the
subway, a shopping mall and the sewers, down into the secret lab under the old army base.

Game by Jacob (age 9) with his Dad. Made with Claude Code.

![The secret lab: a rocket blast in the army base yard](screenshots/secret-lab.jpg)

| | |
|---|---|
| ![St. Mercy Hospital](screenshots/hospital.jpg) | ![Downtown](screenshots/downtown.jpg) |
| ![The Subway](screenshots/subway.jpg) | ![Mega Mall](screenshots/mall.jpg) |
| ![The Sewers](screenshots/sewers.jpg) | ![Boss fight: The Head Nurse](screenshots/boss-fight.jpg) |
| ![The journey map](screenshots/journey-map.jpg) | ![The gun shop](screenshots/gun-shop.jpg) |

## How to play
Double-click `index.html`. No installing, no internet needed: every picture and sound is made by the game itself.

| | Computer | Phone or tablet | Controller |
|---|---|---|---|
| Move | W A S D or the arrow keys | left thumb (a stick appears) | left stick |
| Look | the mouse (click the game first) | drag with the right thumb | right stick |
| Shoot | click, Space or Ctrl | hold FIRE (drag it to aim too) | RT |
| Grenade | G or right-click | NADE | LT or B |
| Change weapon | Q, mouse wheel, 1-7 | GUN | LB / RB |
| Map | M (twice for the big map) | MAP | Y |
| Pause | Esc or P | II | Start |

- Walk into doors to open them. Coloured doors need the keycard of that colour.
- The exit opens once the boss of that place is beaten.
- Zombies drop coins, and more are hidden everywhere (some behind **secret walls**: push walls that look a bit
  different). Spend them in the gun shop between levels.
- Shoot the red barrels when zombies are next to them. Green ones leave a cloud that hurts zombies.
- The pistol never runs out of ammo. Other guns need ammo: pick it up or buy it.
- If the zombies get you, you keep the coins you picked up and try the level again.

## The places
1. **St. Mercy Hospital** - where it all started. Boss: THE HEAD NURSE.
2. **Downtown** - city streets at night. Boss: THE ROAD HULK.
3. **The Subway** - under the river. Boss: THE CONDUCTOR.
4. **Mega Mall** - watch the mannequins. Boss: THE MEGA MASCOT.
5. **The Sewers** - hold your nose. Boss: THE RAT KING.
6. **The Secret Lab** - the cure is down there. Boss: PATIENT ZERO.

## Zombies
Walkers (patients, doctors, cops, shoppers, soldiers, scientists...), runners, crawlers, brutes that charge,
bloaters that pop, spitters, bomb carriers (shoot them in a crowd!), riot zombies with shields (blast or burn round
them), screamers that make the others go wild, zombie dogs, rats, bats, spiders that drop from the ceiling, slimes
that split, gators in the sewer water, and mannequins that only move when you're not looking.

## Weapons
Baseball Bat, Fire Axe, Laser Sword, 9mm Pistol, Pump Shotgun, Auto Shotgun, SMG, 7.62 Battle Rifle, 7.62 Minigun,
Flamethrower, Rocket Launcher and Laser Cannon, plus grenades.

## What the files do
| File | What it does |
|---|---|
| `index.html`, `css/style.css` | the page, the menus and their look (fonts in `css/fonts`, SIL Open Font License) |
| `js/util.js` | shared numbers and helpers; the "Pic" pictures everything is drawn with |
| `js/render.js` | the 3D view: a raycaster that draws walls, floors, ceilings, sky and sprites pixel by pixel |
| `js/world.js` | loading a map, doors, bumping into walls, line of sight, the zombies' path map |
| `js/levels.js` | the six maps (drawn with letters) |
| `js/texart.js` | walls, floors, skies, items, decorations and effects, drawn in code |
| `js/zombieart.js` | every zombie and boss, drawn in code |
| `js/gunart.js` | the weapons in your hands and the shop pictures |
| `js/zombies.js` | what each zombie can do, and the bosses |
| `js/weapons.js` | weapons, rockets, grenades, explosions, barrels, particles |
| `js/items.js` | pickups, coins, keycards, decorations |
| `js/player.js`, `js/input.js` | you, and the keyboard, mouse, touch and controller |
| `js/hud.js` | health, ammo, coins, the kill counter, the minimap |
| `js/story.js` | the journey map, COMMANDER on the radio, the ending |
| `js/audio.js` | every sound, made in code (from Part 1) |
| `js/game.js` | the main loop, saving, the menus and the shop |
| `tools/dev_server.py` | a test server for this computer only |
| `tools/check_levels.py` | checks every map (keys before their doors, the exit reachable...) |
| `tools/make_artifact.py` | makes the Claude Artifact version of the page |
| `tools/take_screenshots.py`, `tools/screenshot_scenes.js` | retake the pictures in `screenshots/` (headless Chrome) |
| `tools/test_helpers.js` | test helpers for the browser console, including a bot that plays a whole level |

## License
MIT (see `LICENSE`). The fonts in `css/fonts` are under the SIL Open Font License.
