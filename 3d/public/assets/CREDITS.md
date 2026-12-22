# Models and animations

Every model, texture and animation in this folder is by **Kay Lousberg (KayKit)**, https://kaylousberg.com, https://kaylousberg.itch.io
Licence: **CC0 1.0**, https://creativecommons.org/publicdomain/zero/1.0/. No credit is required; Kay gets it anyway, with thanks. The licence file of every download was read.

| File | KayKit packs |
|------|--------------|
| `heroes.glb` | Adventurers 2.0 |
| `skeletons.glb` | Skeletons 1.1 |
| `weapons.glb` | Adventurers 2.0, Skeletons 1.1, Fantasy Weapons Bits 1.0 |
| `platformer.glb` | Platformer Pack 1.0 |
| `nature.glb` | Forest Nature Pack 1.0 |
| `dungeon.glb` | Dungeon Remastered 1.0, Halloween Bits 1.0, Medieval Hexagon Pack 1.0 |
| `holiday.glb` | Holiday Bits 1.0 |
| `blocks.glb` | Block Bits 1.0 |
| `resources.glb` | Resource Bits 1.0 |
| `anims-medium.glb`, `anims-large.glb` | Character Animations 1.1 |

The files are built from the original downloads by `tools/build-assets.mjs`: parts joined, palettes merged and turned into WebP, meshes compressed with meshopt.
Rebuild with `KAYKIT_SRC=<folder> node tools/build-assets.mjs`. The folder holds the KayKit repositories (assets-kaykit-3d-characters, -environments and -props, KayKit-Dungeon-Remastered-1.0, KayKit-Halloween-Bits-1.0, KayKit-Medieval-Hexagon-Pack-1.0).

Sounds and music have their own list in `public/audio/CREDITS.md`.
