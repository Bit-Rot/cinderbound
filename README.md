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

Imprints write one to three fixed slots on a chosen die. The preview marks the slots and shows any camp upgrade that the imprint would erase. Equipment works on top of that die. Each hero has three ordered slots, with gear changes available between battles. Position-changing effects read the faces as they exist immediately before the effect resolves. Borrowing takes the first eligible effect from the neighboring hero and excludes other borrowing effects and spells.

## Catalogue

The shipped catalogue contains 166 distinct imprints and 373 equipment definitions. The imprint coverage file accounts for all six slots on each of the 128 designed reference heroes. It records source pips and keywords, playable recipes, shared recipes, and exclusions. Each live slot records where its original keywords landed in Cinderbound. Imprints leave source blanks alone and pip-based effects start at one pip or more. The catalogue folder also preserves the source healing faces and the healing content retired from the first release. Enemy face definitions carry mechanical provenance and their original pips. Starter face values follow Left 4, Middle 3, Top and Bottom 2, Right 1, and Rightmost 0. Imprints start at twice those values and get one extra point of total budget per additional overwritten face. A single rightmost imprint has a one-point minimum. The [tuning model](catalogue/face-balance.json) values pips, keywords, and capped utility separately. [Recipe budgets](catalogue/imprint-budgets.json) list target and estimated values and flag exceptions needed to preserve the original kit. [Pain and self-damage recipes](catalogue/retired-pain-imprints.json) are archived with their source faces. Recipes with [source Death or Guilt](catalogue/retired-self-kill-imprints.json) are also tracked separately, including those that were already excluded as Pain.

The runtime consumes only original game data and art. `scripts/catalogue.py` regenerates the JSON and audit from the local mechanical analysis notes. To validate the enemy sourcing, run `node scripts/check-enemy-sources.ts <SnD Analysis.md> <SnD side blob directory>`. Those references are optional for building or playing the game.

## GitHub Pages

GitHub Actions checks and builds the main branch, then uploads the static `dist` artefact. Relative asset paths support the project URL prefix.
