# Enemy source mapping

The campaign uses original enemy presentation and encounter formations.
Reference HP, die order, and effects are audited against the local Java definitions and Analysis.md. Each entry also has a [campaign lineup witness](enemy-placements.json).
Sides are listed in die order with their printed pips and source keywords.

| Cinderbound enemy | Source enemy | HP | Printed sides | Traits | Source pools |
| --- | --- | --- | --- | --- | --- |
| Grave Rattle | Bones (MonsterTypeBlobBasic.java:80) | 4 | bone 4, bone 4, bone 4, bone 4, bone 3, bone 3 | burst | Catacombs, Catacombs boss |
| Driftwood | Log (MonsterTypeBlobBasic.java:97) | 3 | blank, blank, blank, blank, blank, blank | fleeKind | Forest, Lair |
| Ash Bow | Archer (MonsterTypeBlobBasic.java:108) | 2 | arrow 3, arrow 3, arrow 2, arrow 2, arrow 2, arrow 2 | back | Forest, Forest boss, Lair boss, Pit boss |
| Holloweye | Sniper (MonsterTypeBlobBasic.java:125) | 3 | arrow 5, arrow 5, arrow 5, arrow 5, arrowEliminate 4 (eliminate), arrowEliminate 4 (eliminate) | back | Catacombs, Lair, Pit |
| Dusk Wraith | Shade (MonsterTypeBlobBasic.java:143) | 5 | arrowEliminate 5 (eliminate), arrowEliminate 5 (eliminate), arrowEliminate 4 (eliminate), arrowEliminate 4 (eliminate), arrowEliminate 3 (eliminate), arrowEliminate 3 (eliminate) | ghost | Dungeon, Catacombs, Pit |
| Coal Nibbler | Rat (MonsterTypeBlobBasic.java:161) | 3 | nip 3, nip 3, nip 2, nip 2, nip 2, nip 2 | — | Forest, Dungeon boss, Forest boss |
| Lantern Spark | Wisp (MonsterTypeBlobBasic.java:176) | 5 | selfHealVitality 3 (vitality), curse 2 (inflictPain), curse 2 (inflictPain), curse 2 (inflictPain), summonBones 1, summonBones 1 | hpMana | Pit, Pit boss |
| Pitch Droplet | Slimelet (MonsterTypeBlobBasic.java:198) | 2 | slime 3, slime 3, slime 3, slime 3, blank, blank | — | Dungeon boss |
| Flint Stinger | Imp (MonsterTypeBlobBasic.java:213) | 4 | sting 8 (death), nip 4, nip 4, nip 4, nipPoison 1 (poison), nipPoison 1 (poison) | spikes | Catacombs, Pit boss |
| Thread Crawler | Spider (MonsterTypeBlobBasic.java:229) | 4 | nip 3, nip 3, nip 3, nip 3, nipPoison 1 (poison), nipPoison 1 (poison) | — | Lair boss |
| Wax Dart | Bee (MonsterTypeBlobBasic.java:244) | 2 | sting 4 (death), sting 4 (death), nip 1, nip 1, nip 1, nip 1 | — | Forest |
| Ossuary | Grave (MonsterTypeBlobBasic.java:259) | 3 | summonBones 1, summonBones 1, summonBones 1, summonBones 1, summonBones 1, summonBones 1 | stone | Catacombs |
| False Glimmer | Illusion (MonsterTypeBlobBasic.java:276) | 1 | weaken 2 (weaken), weaken 1 (weaken), petrify 1 (petrify), petrify 1 (petrify), weaken 1 (weaken), weaken 1 (weaken) | — | Dungeon, Catacombs |
| Lockbox | Chest (MonsterTypeBlobBasic.java:295) | 5 | nip 2, nip 2, petrify 1 (petrify), petrify 1 (petrify), summonSlimelet 1, summonSlimelet 1 | stone, loot | Forest, Dungeon, Catacombs, Lair |
| Briar Hook | Thorn (MonsterTypeBlobBasic.java:314) | 2 | arrowEliminate 4 (eliminate), arrowEliminate 4 (eliminate), petrify 2 (petrify), petrify 2 (petrify), petrify 1 (petrify), petrify 1 (petrify) | spellImmune, spikes | Forest, Lair, Catacombs boss |
| Soot Grifter | Goblin (MonsterTypeBlobBasic.java:333) | 5 | dmg 4, dmg 4, dmgEliminate 3 (eliminate), dmgEliminate 3 (eliminate), dmgCleave 1 (cleave), dmgCleave 1 (cleave) | fleeAlone | Forest, Dungeon |
| Iron Hyena | Gnoll (MonsterTypeBlobBasic.java:343) | 3 | dmgHeavy 5 (heavy), dmgHeavy 5 (heavy), dmgExert 6 (exert), dmgExert 6 (exert), dmgHeavy 4 (heavy), dmgHeavy 4 (heavy) | armour | Lair, Dungeon boss |
| Mire Husk | Zombie (MonsterTypeBlobBasic.java:353) | 10 | dmgPoison 2 (poison), dmgPoison 2 (poison), dmgCleave 2 (cleave), dmgCleave 2 (cleave), dmgCleave 2 (cleave), dmgCleave 2 (cleave) | brittleHit | Catacombs, Pit |
| False Husk | Z0mbie (MonsterTypeBlobBasic.java:363) | 10 | dmgPoison 2 (poison), dmgPoison 2 (poison), dmgCleave 2 (cleave), dmgCleave 2 (cleave), dmgCleave 2 (cleave), dmgCleave 2 (cleave) | counterKill | Catacombs, Pit |
| Glass Hound | Wolf (MonsterTypeBlobBasic.java:373) | 6 | bite 4, bite 4, bite 3, bite 3, slash 1 (cleave), slash 1 (cleave) | — | Forest, Forest boss |
| Veiled Hound | Grandma (MonsterTypeBlobBasic.java:381) | 6 | bite 4, bite 4, bite 3, bite 3, slash 1 (cleave), slash 1 (cleave) | — | Forest |
| Copper Coil | Snake (MonsterTypeBlobBasic.java:390) | 5 | snakePoison 2 (poison), snakePoison 2 (poison), snakePoison 1 (poison), snakePoison 1 (poison), snakePoison 1 (poison), snakePoison 1 (poison) | — | Dungeon, Lair |
| Prism Sentinel | Quartz (MonsterTypeBlobBasic.java:401) | 7 | dmgInflictSingle 5 (inflictSingleUse), dmgInflictSingle 5 (inflictSingleUse), dmgWeaken 2 (weaken), dmgWeaken 2 (weaken), dmgWeaken 2 (weaken), dmgWeaken 2 (weaken) | deathPip | Dungeon, Catacombs, Lair boss |
| Sixfold | Sudul (MonsterTypeBlobBasic.java:412) | 7 | dmg 2, dmg 1, dmg 4, dmg 3, dmg 5, dmg 6 | — | Dungeon, Catacombs |
| Ash Zealot | Fanatic (MonsterTypeBlobBasic.java:421) | 13 | dmgPain 8 (pain), dmgPain 8 (pain), dmgPain 6 (pain), dmgPain 6 (pain), dmgPain 4 (pain), dmgPain 4 (pain) | — | Catacombs, Pit, Dungeon boss |
| Cinder Saber | Saber (MonsterTypeBlobBasic.java:430) | 10 | dmgDeath 12 (death), dmg 5, dmgExert 8 (exert), dmgExert 8 (exert), dmg 5, dmg 5 | — | Pit boss |
| Gate Lookout | Militia (MonsterTypeBlobBasic.java:438) | 7 | dmg 4, dmg 4, dmg 4, dmg 4, dmg 4, dmg 4 | shieldFlee | Dungeon, Catacombs |
| Blight Courier | Carrier (MonsterTypeBlobBasic.java:448) | 10 | dmg 5, dmg 5, dmgPoison 2 (poison), dmgPoison 2 (poison), dmg 5, poisonAll 1 (poison) | startPoison | Catacombs, Lair |
| Road Marauder | Bandit (MonsterTypeBlobBasic.java:458) | 8 | dmg 6, dmg 6, dmg 5, dmg 5, dmgPoison 2 (poison), dmgPoison 1 (poison) | overkillFlee | Dungeon, Lair |
| Powder Cask | Barrel (MonsterTypeBlobBasic.java:467) | 6 | blank, blank, blank, blank, blank, blank | burst | Dungeon, Pit |
| Clinker Guard | Golem (MonsterTypeBlobBasic.java:478) | 2 | dmgSteel 0 (steel), dmgSteel 0 (steel), dmg 5, dmg 5, dmgSelfShield 2 (selfShield), dmgSelfShield 2 (selfShield) | startGuard | Dungeon, Catacombs, Pit |
| Mana Well | Fountain (MonsterTypeBlobBasic.java:489) | 6 | blank, blank, blank, blank, blank, blank | hpMana | Dungeon, Catacombs |
| Ash Marshal | Warchief (MonsterTypeBlobBasic.java:505) | 6 | dmg 2, dmg 2, dmg 2, dmg 2, dmgCleave 0 (cleave), dmgCleave 0 (cleave) | enemyPips | Dungeon, Lair |
| Dusk Cantor | Blind (MonsterTypeBlobBasic.java:515) | 5 | dmgAll 2, dmgAll 2, dmgAll 1, dmgAll 1, dmgAll 1, dmgAll 1 | truce | Dungeon, Lair |
| Ember Chirurgeon | Wizz (MonsterTypeBlobBasic.java:525) | 5 | weaken 4 (weaken), brew_group 3, batSwarm 2, batSwarm 2, summonSkeleton 2, summonSkeleton 2 | back, hpStun | Catacombs, Pit |
| Pitch Mound | Slimer (MonsterTypeBlobBasic.java:550) | 7 | slimeTriple 2 (cleave), slimeTriple 2 (cleave), slimeUpDown 3, slimeUpDown 3, slimeTriple 2 (cleave), slimeTriple 2 (cleave) | hpSummon | Dungeon, Catacombs |
| Moon Jackal | Alpha (MonsterTypeBlobBasic.java:567) | 13 | rabidFrenzy 2 (cleave), rabidFrenzy 2 (cleave), bite 6, bite 6, howl 1, howl 1 | — | Lair, Forest boss |
| Kiln Ogre | Ogre (MonsterTypeBlobBasic.java:582) | 10 | stomp 1, stomp 1, swordCleave 2 (cleave), swordCleave 2 (cleave), stomp 1, stomp 1 | hpPips | Dungeon, Lair |
| Furnace Jinx | Demon (MonsterTypeBlobBasic.java:607) | 12 | curse 6 (inflictPain), curse 6 (inflictPain), batSwarm 2, batSwarm 2, summonImp 1, summonImp 1 | dicePip | Lair, Pit, Pit boss |
| Forked Maw | Chomp (MonsterTypeBlobBasic.java:623) | 10 | bite 7, bite 7, peck 5, peck 5, boarBite 4, boarBite 4 | hpAttack, hpAttack | Lair, Pit |
| Vault Echo | Ghost (MonsterTypeBlobBasic.java:662) | 6 | haunt 6 (eliminate), haunt 6 (eliminate), decay 4 (descend), decay 4 (descend), poison 2 (poison), poison 2 (poison) | ghost | Catacombs, Lair, Catacombs boss |
| Iron Tusk | Boar (MonsterTypeBlobBasic.java:678) | 7 | boarBite 4, boarBite 4, boarBite 4, boarBite 4, gore 2, gore 2 | stone | Forest |
| Splinter Husk | Spiker (MonsterTypeBlobBasic.java:694) | 13 | punch 7, punch 7, punch 7, punch 7, spikeSpray 2, spikeSpray 2 | spikes | Catacombs, Lair, Pit |
| Shard Bastion | Slate (MonsterTypeBlobBasic.java:711) | 5 | rockFist 7, rockFist 7, rockFist 7, rockFist 7, rockSpray 2, rockSpray 2 | stone | Dungeon, Lair, Lair boss |
| Mossback | Troll (MonsterTypeBlobBasic.java:727) | 15 | club 3 (cleave), club 3 (cleave), stomp 2, stomp 2, club 2 (cleave), poisonAura 1 (cleave, poison) | regen | Lair, Pit, Forest boss |
| Glasswing | Caw (MonsterTypeBlobBasic.java:743) | 7 | peck 7, peck 7, peck 7, peck 7, claw 3 (cleave), claw 3 (cleave) | retreat | Lair, Pit, Pit boss |
| Verdigris Hex | Magrat (MonsterTypeBlobBasic.java:760) | 7 | decay 3 (descend), decay 3 (descend), decay 3 (descend), decay 3 (descend), poisonApple 2 (poison), poisonApple 2 (poison) | hpAttack | Dungeon boss |
| Copper Hex | Gytha (MonsterTypeBlobBasic.java:788) | 7 | broomstick 7 (heavy), broomstick 7 (heavy), broomstick 7 (heavy), broomstick 7 (heavy), chillingGaze 1 (cleave, weaken), chillingGaze 1 (cleave, weaken) | hpAttack | Dungeon boss |
| Soot Hex | Agnes (MonsterTypeBlobBasic.java:816) | 7 | batSwarm 1, batSwarm 1, batSwarm 1, batSwarm 1, howl 1, howl 1 | hpAttack | Dungeon boss |
| Gaze Adder | Basilisk (MonsterTypeBlobBasic.java:844) | 12 | claw 2 (cleave), claw 2 (cleave), poison 2 (poison), poison 2 (poison), claw 2 (cleave), chillingGaze 1 (cleave, weaken) | petrifyAttacker | Lair, Pit |
| Fivefold Maw | Hydra (MonsterTypeBlobBasic.java:861) | 20 | claw 5 (cleave), claw 5 (cleave), bite 10, bite 10, claw 5 (cleave), chillingGaze 2 (cleave, weaken) | deathHits | Lair, Pit |
| Kiln Eye | Cyclops (MonsterTypeBlobBasic.java:878) | 15 | stomp 3, stomp 3, club 4 (cleave), club 4 (cleave), stomp 2, stomp 2 | hpStun | Dungeon, Lair |
| Briar Regent | Bramble (MonsterTypeBlobBasic.java:902) | 11 | bite 5, bite 5, club 2 (cleave), club 2 (cleave), poison 2 (poison), poison 2 (poison) | heroKeyword | Forest boss |
| Hollow Wail | Banshee (MonsterTypeBlobBasic.java:925) | 10 | decay 5 (descend), decay 5 (descend), weaken 4 (weaken), weaken 4 (weaken), poison 3 (poison), poison 3 (poison) | afterSpell | Catacombs, Pit |
| Pitch Matriarch | Slime Queen (MonsterTypeBlobBasic.java:953) | 13 | chomp 9 (heavy), slimeTriple 4 (cleave), slimeUpDown 5, slimeUpDown 5, slimeTriple 3 (cleave), slimeTriple 3 (cleave) | hpSummon | Dungeon boss |
| Ossuary Regent | Lich (MonsterTypeBlobBasic.java:970) | 20 | petrifyStaff 2 (petrify), petrifyStaff 2 (petrify), summonBones 2, summonBones 2, chill 1 (weaken), chill 1 (weaken) | hpSummon, back | Catacombs boss |
| Mossback Elder | Troll King (MonsterTypeBlobBasic.java:987) | 20 | club 5 (cleave), club 5 (cleave), stomp 3, stomp 3, club 5 (cleave), poisonBreath 2 (cleave, poison) | regen | Lair boss |
| Obsidian Bastion | Basalt (MonsterTypeBlobBasic.java:1004) | 35 | chainFlank 4 (weaken), chainFlank 4 (weaken), deathBeam 9 (inflictDeath), deathBeam 9 (inflictDeath), summonSlate 1, summonSlate 1 | chip | Lair boss |
| Silk Regent | Tarantus (MonsterTypeBlobBasic.java:1021) | 25 | devour 12, devour 12, infect 3 (poison, weaken), infect 3 (poison, weaken), summonSpider 3, summonSpider 2 | hpKill | Lair boss |
| Blight Crown | Rotten (MonsterTypeBlobBasic.java:1044) | 23 | chomp 6 (heavy), chomp 6 (heavy), summonImps 1, summonImps 1, poisonBreath 1 (cleave, poison), poisonBreath 1 (cleave, poison) | plague | Catacombs boss |
| Mirror Fiend | Hexia (MonsterTypeBlobBasic.java:1061) | 30 | tentacle 7 (descend, inflictPain), tentacle 7 (descend, inflictPain), petrifyStaff 4 (petrify), petrifyStaff 4 (petrify), summonDemon 1, summonDemon 1 | mirror, spellCost | Pit boss |
| Crown Drake | Dragon (MonsterTypeBlobBasic.java:1079) | 40 | flame 5, flame 5, chomp 15 (heavy), chomp 15 (heavy), poisonBreath 3 (cleave, poison), poisonBreath 3 (cleave, poison) | — | Pit boss |
| Mana Leech | Baron (MonsterTypeBlobBasic.java:1094) | 25 | inflictExert 2 (cleave, inflictExert), inflictExert 2 (cleave, inflictExert), summonBones 2, summonBones 2, inflictExert 2 (cleave, inflictExert), poisonBreath 1 (cleave, poison) | hpMana | Catacombs boss |
| Gilded Vault | Sarcophagus (MonsterTypeBlobBasic.java:1113) | 15 | chomp 7 (heavy), chomp 7 (heavy), slimeTriple 3 (cleave), slimeTriple 3 (cleave), summonSpider 2, summonBones 2 | stone, loot, fleeGuard | Dungeon boss |
| Iron Carillon | Bell (MonsterTypeBlobBasic.java:1131) | 21 | deafen 3 (exert), deafen 3 (exert), deafen 2 (exert), deafen 2 (exert), summonImps 1, summonImps 1 | gong | Dungeon boss |
| Red Masque | Madness (MonsterTypeBlobBasic.java:1148) | 14 | chomp 7 (heavy), chomp 7 (heavy), chomp 7 (heavy), chomp 7 (heavy), wendigoSkull 5 (bloodlust, eliminate), wendigoSkull 5 (bloodlust, eliminate) | possess | Catacombs boss |
| Dusk Clock | Inevitable (MonsterTypeBlobBasic.java:1172) | 30 | chompSelfHeal 6 (heavy, selfHeal), chompSelfHeal 6 (heavy, selfHeal), inflictExert 3 (cleave, inflictExert), inflictExert 3 (cleave, inflictExert), chainFlank 3 (weaken), chainFlank 3 (weaken) | ghost, era | Pit boss |
| Ash Sovereign | The Hand (MonsterTypeBlobBasic.java:1191) | 45 | handKill, club 10 (cleave), summonSaber 3, summonSaber 3, flame 7, poisonBreath 4 (cleave, poison) | heroPips | Pit boss |
| Glasswing Shell | Caw Egg (MonsterTypeBlobBasic.java:1213) | 4 | hatchCaw 1 (death), hatchCaw 1 (death), blank, blank, hatchCaw 1 (death), blank | — | Lair |
| Briar Kernel | Seed (MonsterTypeBlobBasic.java:1229) | 1 | growThorn 1 (death), growThorn 1 (death), blank, blank, growThorn 1 (death), blank | — | Forest |
| Drake Shell | Dragon Egg (MonsterTypeBlobBasic.java:1240) | 6 | hatchDragon 1 (death), hatchDragon 1 (death), blank, blank, blank, blank | — | Dungeon, Lair, Pit |
| Forfeit Seal | DeathSigil (MonsterTypeBlobNightmare.java:27) | 8 | wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse) | heroKeyword | Late Act III elite |
| Thorn Seal | PainSigil (MonsterTypeBlobNightmare.java:27) | 20 | wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse) | heroKeyword | Late Act III elite |
| Ashfall Seal | DecaySigil (MonsterTypeBlobNightmare.java:27) | 12 | wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse), wandPoison 2 (poison, singleUse) | heroKeyword | Late Act III elite |
