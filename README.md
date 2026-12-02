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

Starter dice use the six verified level-one faces and source kit names for Fighter, Lost, Defender, Student, and Mage. The starter generator rejects kits with excluded effects, Weaken, Vulnerable, or a face above three printed pips. [Starter mappings](catalogue/starter-lineup.json)

HP carries between rooms. HP recovery happens between fights through camps, merchant treatment, and events. The first two bosses fully heal the party. Equipment that adds maximum HP changes capacity without erasing wounds.

Imprints write up to two fixed slots on a chosen die. Common imprints use Right and Rightmost, uncommon imprints use Top and Bottom, and rare imprints use Left and Middle. The preview marks the slots and shows any camp upgrade that the imprint would erase. Equipment works on top of that die. Each hero has three ordered slots, with gear changes available between battles. Position-changing effects read the faces as they exist immediately before the effect resolves. Borrowing takes the first eligible effect from the neighboring hero and excludes other borrowing effects and spells.

## Catalogue

The game has 175 imprint templates, each with four levels. Battles, elites, shops, and the Etcher offer level 2 in Act I, level 3 in Act II, and level 4 in Act III. Level 1 is available in the data. Each imprint shows its source kit and level in its name. When several kits share a template, the name uses its first verified source. Each version keeps its template's actions, targeting, keywords, and written slots. Fixed effects such as Stun can be identical at several levels.

The [source mapping](catalogue/imprint-mapping.md) traces 208 exact source imprints to the original character kits. [Character coverage](catalogue/imprint-coverage.json) accounts for all 768 source slots, and [archived pairs](catalogue/retired-imprint-chunks.json) record excluded, blank-only, and padding cases.

Edit the [scoring settings](catalogue/face-balance.json) and run `npm run balance:imprints` to regenerate the starter dice, live catalogue, and [balance report](catalogue/imprint-balance-report.json). Use `npm run balance:imprints -- --check` to verify the tracked outputs. The command uses the checked-in source records. For each action, the scoring settings give its value per pip and its pip cap. A cap of zero marks a fixed action. The report gives the measured source tier values, applied slot budgets, and each version's score, gaps, and starter-die comparisons. Full dice containing any banned effects are left out of the source averages. Their eligible pairs can still become imprints.

## Enemies and encounters

The campaign has 74 enemy counterparts, including three sigils on optional late Act III elite paths. [Enemy mapping](catalogue/enemy-mapping.md) records source HP, dice, traits, and zone memberships. [Campaign placements](catalogue/enemy-placements.json) gives a seeded starting lineup for every enemy. The map assigns a deterministic encounter to each combat room, including the boss shown at the top.

Enemy intents show the rolled action and its targets, including healing and summons. The board holds four active enemies and fills openings from the reinforcement queue. Summons get a rolled action on the next turn. Boned summons Bones. A distinct counterpart’s die inspection shows its Slice & Dice source name.

Use `py scripts/catalogue.py <SnD Analysis directory> <SnD Reference directory> --check` for imprint sources, `node scripts/check-enemy-sources.ts <SnD Analysis directory> <SnD Reference directory>` for the enemy catalogue, and `node scripts/audit-enemy-encounters.ts` for campaign coverage. The local reference files are optional for building and playing.

## GitHub Pages

GitHub Actions checks and builds the main branch, then uploads the static `dist` artefact. Relative asset paths support the project URL prefix.
