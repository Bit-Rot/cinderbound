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

The game engine is deterministic. Map, intent, roll, and reward draws use separate seed inputs. The renderer never decides a result. The browser stores one local run, including the current roll and action queue. `npm run simulate -- march-7 cinder` exercises both route styles with a heuristic player.

## Rules

The party rolls one die per standing hero. Lock useful faces, reroll unlocked dice twice, then choose the order and targets. The health preview includes surviving enemy intents. Undo reverses the last assignment before the enemy turn. Mark adds damage to the next hit. Block is spent first, poison bypasses block, and a held face with Auto resolves when rolled.

HP carries between rooms. Combat healing restores only wounds received during the current fight. Camps and merchant treatment remove older wounds. The first two bosses fully heal the party. Equipment that adds maximum HP changes capacity without erasing wounds.

Imprints write one to three fixed slots on a chosen die. The preview marks the slots and shows any camp upgrade that the imprint would erase. Equipment works on top of that die. Each hero has three ordered slots, with gear changes available between battles. Position-changing effects read the faces as they exist immediately before the effect resolves. Borrowing takes the first eligible effect from the neighboring hero and excludes other borrowing effects and spells.

## Catalogue

The shipped catalogue contains 128 imprints and 428 equipment definitions, including 25 spell grants and two tactic adaptations that also use Charge. The audit records the 598 reviewed fixed reference rows by file and line. Forty-two items were excluded for being curses, potions, jokes, or no-ops. Some adaptations share an effect pattern. Tuning uses bounded effect families and seeded runs as a first pass.

The runtime consumes only original game data and art. `scripts/catalogue.py` regenerates the JSON and audit from the local mechanical analysis notes. Those notes are optional for building or playing the game.

## GitHub Pages

GitHub Actions checks and builds the main branch, then uploads the static `dist` artefact. Relative asset paths support the project URL prefix.
