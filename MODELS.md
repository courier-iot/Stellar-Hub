# Stellar Hub 3D models (v0.16)

The colony is 3D. Every building, pet, visitor, decor piece and the resident can have a Blender model.
**Anything without a model is drawn as a block model made from its pixel art**, so you can add models one at a time
and the colony always works.

## Where model files go

Models are glTF binary files (`.glb`). The hub looks in these folders, first match wins:

1. `<data folder>/models/<world>/<kind>/<id>.glb`: your own, kept safe through updates
2. `<data folder>/models/shared/<kind>/<id>.glb`
3. `desktop/models/<world>/<kind>/<id>.glb`: shipped with the hub (in the GitHub repo)
4. `desktop/models/shared/<kind>/<id>.glb`

`<world>` is `moon`, `forest` or `ocean`. Use `shared` for a model that fits every world, and a world folder for
that world's own reskin (the enchanted forest's treehouse Home goes in `models/forest/buildings/home.glb`).

The dashboard and Hub Connect S pick up new or changed models within a few seconds. No restart needed.

## Making a model in Blender

* **Scale:** 1 Blender unit = 1 metre. Rough sizes: buildings about 4-5 m wide and 5-6 m tall, the resident about
  1.6 m tall, pets 0.5-1.2 m.
* **Facing:** build it facing Blender's *Front* view (numpad 1, looking along +Y, so the model faces −Y).
  The glTF exporter turns that into the right direction.
* **Origin:**
  * Buildings: the origin is on the ground, in the middle of the front door's outside face. Buildings stand on a
    ring around the Home Dome with their doors facing the plaza.
  * The resident, pets, visitors, decor and accessories: the origin is on the ground, under the middle of the model.
  * Rooms: the origin is the middle of the floor at the back wall. The room opens towards the viewer (−Y in Blender).
* **Keep it light, for phones:** under about 5,000 triangles for a building, 2,000 for a pet or the resident,
  15,000 for a room. Small textures (512 or 1024 px) or plain material colours.
* **Export:** File → Export → glTF 2.0, format **glTF Binary (.glb)**, with *+Y Up*, *Apply Modifiers* and, if it
  moves, *Animation* checked.

### Names the colony looks for

These names are optional, but they bring a model to life. Upper and lower case don't matter.

| In the model | What happens |
|---|---|
| a material named `window_glow` | lights up at night and flickers like the old windows |
| a material named `beacon` | blinks like a roof beacon (takes the roof light colour the resident chose) |
| an object named `door` | slides open when the resident goes in or out |
| materials starting with `paint` (and `paint_dark`) | take the paint job the resident picked for that building |
| resident materials named `Primary`, `Secondary`, `Accent` | take the resident's chosen colours from the Salon |
| an empty named `attach_head` on the resident | where accessories (crown, beanie…) sit; if missing they go on top |
| empties named `spot_<name>` in a room | where the resident stands for that spot (`spot_desk`, `spot_bed`…; the names match the room's spots) |
| an empty named `door` in a room | where the resident comes in |

### Animations (resident, pets, visitors)

Name the Actions (Blender's Action editor / NLA) like this. Missing ones fall back to `idle`, then the first one:

`idle`, `walk`, `sleep`, `wave`, `dance`, `read`, `doze`, `stretch`, `yawn`, `look`

## Every model the colony can use

### buildings/  (one per building, also used for every world unless that world has its own)

| File | Moon name |
|---|---|
| `home.glb` | Home Dome |
| `library.glb` | Observatory Library |
| `internet_cafe.glb` | Uplink Café |
| `post_office.glb` | Relay Post |
| `gallery.glb` | Starlight Gallery |
| `park.glb` | Low-G Park |
| `exchange.glb` | Curio Exchange |
| `store.glb` | Department Store |
| `museum.glb` | Stellar Museum |
| `pet_shop.glb` | Pet Shop |
| `bank.glb` | Credit Vault |
| `greenhouse.glb` | Hydro Greenhouse |
| `radio_tower.glb` | Radio Tower |
| `archive.glb` | Archive Vault |
| `salon.glb` | Nova Salon |
| `spaceport.glb` | Spaceport |
| `workshop.glb` | Fabrication Hangar |
| `mech_shop.glb` | Mechanical Workshop |

`studio` and `station` are upgrades that live inside the Radio Tower and Spaceport, so they have no building model of their own.

### rooms/  (inside each building)

| File | |
|---|---|
| `archive.glb` | Archive Vault |
| `bank.glb` | Credit Vault |
| `exchange.glb` | Curio Exchange |
| `gallery.glb` | Starlight Gallery |
| `greenhouse.glb` | Hydro Greenhouse |
| `home.glb` | Home Dome |
| `internet_cafe.glb` | Uplink Café |
| `library.glb` | Observatory Library |
| `mech_shop.glb` | Mechanical Workshop |
| `museum.glb` | Stellar Museum |
| `park.glb` | Low-G Park |
| `pet_shop.glb` | Pet Shop |
| `post_office.glb` | Relay Post |
| `radio_tower.glb` | Radio Tower |
| `salon.glb` | Nova Salon |
| `spaceport.glb` | Spaceport |
| `station.glb` | Orbital Station |
| `store.glb` | Department Store |
| `studio.glb` | Radio Studio |
| `workshop.glb` | Fabrication Hangar |

### pets/

| File | |
|---|---|
| `orbit_moth.glb` | Orbit Moth |
| `drone_cat.glb` | Drone Cat |
| `rover_pup.glb` | Rover Pup |
| `comet_finch.glb` | Comet Finch |
| `crystal_snail.glb` | Crystal Snail |
| `nebula_axolotl.glb` | Nebula Axolotl |
| `signal_jelly.glb` | Signal Jelly |
| `gear_beetle.glb` | Gear Beetle |
| `star_owl.glb` | Star Owl |
| `moss_tortoise.glb` | Moss Tortoise |

### resident/

| File | |
|---|---|
| `resident.glb` | fallback for every form |
| `star_spirit.glb` | the star spirit form |
| `robot.glb` | the robot form |
| `person.glb` | the person form |

### accessories/

| File | |
|---|---|
| `antenna_cap.glb` | Antenna Cap |
| `beanie.glb` | Beanie |
| `crown.glb` | Crown |
| `bubble_helmet.glb` | Bubble Helmet |
| `scarf.glb` | Scarf |
| `comet_trail.glb` | Comet Trail |

### decor/  (outdoor decor around the plaza)

| File |  |
|---|---|
| `bench.glb` |  |
| `lantern.glb` |  |
| `flag.glb` |  |
| `telescope.glb` |  |
| `fountain.glb` |  |
| `robot_pet.glb` |  |
| `neon_sign.glb` |  |
| `satellite_dish.glb` |  |

### visitors/

| File | |
|---|---|
| `quill.glb` | Quill |
| `bix.glb` | Bix |
| `orla.glb` | Captain Orla |
| `mira.glb` | Mira |
| `tamsin.glb` | Old Tamsin |
| `zeph.glb` | Zeph |

### props/

| File | |
|---|---|
| `trader_ship.glb` | the trader ship that visits |
| `station.glb` | the Orbital Station in the sky |
| `shuttle.glb` | the cargo shuttle crossing the sky |

World folders: `moon`, `forest`, `ocean`


## Free models to start from (CC0, free for any use)

These packs are public domain (CC0): you can use, change and ship them without asking or crediting (credit is
appreciated). Import the `.glb`/`.gltf` into Blender, recolour or combine pieces, set the origin as above, and export.

* **Kenney Space Kit**: 150+ low-poly space buildings, domes, rocks and ships (great for the Moon world). https://kenney.nl/assets/space-kit
* **Kenney Space Station Kit**: modular rooms and corridors (good for interiors). https://kenney.nl/assets/space-station-kit
* **Kenney Modular Space Kit**: modular sci-fi tiles, some animated. https://opengameart.org/content/modular-space-kit
* **Quaternius Ultimate Space Kit**: 90+ models with animated characters, mechs, plants and planets. https://quaternius.com/packs/ultimatespacekit.html
* **Quaternius Sci-Fi Essentials Kit**: animated robots, screens, crates. https://quaternius.com/packs/scifiessentialskit.html
* **Quaternius Stylized Nature MegaKit**: 110+ trees, mushrooms, flowers and rocks (Enchanted Forest). https://opengameart.org/content/stylized-nature-megakit
* **Quaternius animated animals** (cats, dogs, birds and more, with idle/walk/run animations): https://quaternius.itch.io/lowpoly-animated-animals and https://opengameart.org/content/animated-animales-low-poly
* **KayKit character packs**: rigged, animated low-poly characters (a base for a `person` or `robot` resident). https://kaylousberg.itch.io/kaykit-adventurers
* **KayKit Character Animations**: 130+ humanoid animations to rename into the actions above. https://kaylousberg.itch.io/kaykit-character-animations

Anything from Poly Haven (https://polyhaven.com) is CC0 too, though often heavier than a phone likes.
