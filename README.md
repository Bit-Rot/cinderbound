# Cinderbound

A Three.js prototype about rolling and rewriting five hero dice across three acts.

[Play Cinderbound](https://bit-rot.github.io/cinderbound/)

## Development

Use Node 24 or later.

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
```

For desktop and mobile browser checks, run `npx playwright install chromium webkit` and `npm run test:browser`. On Linux, Playwright can install the system packages with `--with-deps`.

The game engine is deterministic. Map, intent, roll, and reward draws use separate seed inputs. The renderer never decides a result. The current rules use the cinderbound/v2 save slot, including rolled enemy slots and the queued player actions. The previous save slot is retained as an archive. `npm run simulate -- dice-8 cinder` exercises both route styles with a heuristic player.

## Rules

Each living enemy first rolls one of six equally likely faces. Its rolled face and intent appear beside its HP. Intent arrows connect the enemy to the dice its attack targets. Inspect the die to see all six faces. The party then rolls one die per standing hero. Lock useful faces, then reroll unlocked dice up to twice. The last reroll opens assignment automatically. The health preview includes surviving enemy intents. Undo reverses the last assignment while the fight is active. Defeating the last enemy resolves the battle immediately. A Single Use side becomes blank for the rest of the battle after use. Up to 3 unspent mana carries over between turns. Vulnerable adds damage to each hit that turn. Poison stacks and bypasses Block. Cantrip activates each time the face is rolled and the die remains usable for manual assignment. Ranged reaches enemies in the back row.

HP carries between rooms. HP recovery happens between fights through camps, merchant treatment, and events. The first two bosses fully heal the party. Equipment that adds maximum HP changes capacity without erasing wounds.

Imprints write up to two fixed slots on a chosen die. Common imprints use Right and Rightmost, uncommon imprints use Top and Bottom, and rare imprints use Left and Middle. The preview marks the slots and shows any camp upgrade that the imprint would erase. Equipment works on top of that die. Each hero has three ordered slots, with gear changes available between battles. Position-changing effects read the faces as they exist immediately before the effect resolves. Borrowing takes the first eligible effect from the neighboring hero and excludes other borrowing effects and spells.

## Catalogue

The catalogue contains 208 imprints drawn from 128 designed Slice & Dice heroes. The [source mapping](catalogue/imprint-mapping.md) lists the original slots, templates, printed pips, actions, and keywords for each imprint. [Character coverage](catalogue/imprint-coverage.json) accounts for all 768 source slots. [Archived pairs](catalogue/retired-imprint-chunks.json) identify excluded effects and record blank-only, padding, or dynamic cases. Authored blanks can overwrite a slot in a live pair. Some faces have zero printed pips because effects such as Charged and Echo supply the value in play.

Boned summons an enemy Bones with 4 HP and a six-sided attack die. A summoned Bones can be targeted immediately and gets its first intent on the next enemy roll. Bones deals 1 damage to adjacent enemies when it dies. The enemy board holds four living opponents and fills open spaces from waiting reinforcements.

Run `py scripts/catalogue.py <SnD Analysis directory> <SnD Reference directory> --check` to cross-check the tracked catalogue against the local sources or omit `--check` to regenerate it. To validate enemy sourcing, run `node scripts/check-enemy-sources.ts <SnD Analysis.md> <SnD side template directory>`. The reference files are optional for building and playing.

## GitHub Pages

GitHub Actions checks and builds the main branch, then uploads the static `dist` artefact. Relative asset paths support the project URL prefix.
