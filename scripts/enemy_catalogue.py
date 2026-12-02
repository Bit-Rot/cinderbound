"""Build Cinderbound's original enemy designs from verified mechanical references."""
import argparse
import json
import re
from pathlib import Path

from imprint_source import arguments, cells

ROOT = Path(__file__).resolve().parents[1]
DISPLAY = """Grave Rattle|Driftwood|Ash Bow|Holloweye|Dusk Wraith|Coal Nibbler|Lantern Spark|Pitch Droplet|Flint Stinger|Thread Crawler|Wax Dart| Ossuary|False Glimmer|Lockbox|Briar Hook|Soot Grifter|Iron Hyena|Mire Husk|False Husk|Glass Hound|Veiled Hound|Copper Coil|Prism Sentinel|Sixfold|Ash Zealot|Cinder Saber|Gate Lookout|Blight Courier|Road Marauder|Powder Cask|Clinker Guard|Mana Well|Ash Marshal|Dusk Cantor|Ember Chirurgeon|Pitch Mound|Moon Jackal|Kiln Ogre|Furnace Jinx|Forked Maw|Vault Echo|Iron Tusk|Splinter Husk|Shard Bastion|Mossback|Glasswing|Verdigris Hex|Copper Hex|Soot Hex|Gaze Adder|Fivefold Maw|Kiln Eye|Briar Regent|Hollow Wail|Pitch Matriarch|Ossuary Regent|Mossback Elder|Obsidian Bastion|Silk Regent|Blight Crown|Mirror Fiend|Crown Drake|Mana Leech|Gilded Vault|Iron Carillon|Red Masque|Dusk Clock|Ash Sovereign|Glasswing Shell|Briar Kernel|Drake Shell""".split('|')
# These are gameplay traits. The source has additional presentation and power-estimate traits.
TRAITS = {
    'Bones': [('burst',1)], 'Log':[('fleeKind',1)], 'Archer':[('back',1)], 'Sniper':[('back',1)],
    'Shade':[('ghost','all')], 'Wisp':[('hpMana',[2])], 'Imp':[('spikes',1)], 'Grave':[('stone','all')],
    'Chest':[('stone',[4]),('loot',1)], 'Thorn':[('spellImmune',1),('spikes',5)], 'Goblin':[('fleeAlone',1)],
    'Gnoll':[('armour',1)], 'Zombie':[('brittleHit',4)], 'Z0mbie':[('counterKill',4)],
    'Quartz':[('deathPip',[2])], 'Militia':[('shieldFlee',5)], 'Carrier':[('startPoison',2)],
    'Bandit':[('overkillFlee',2)], 'Barrel':[('burst',5)], 'Golem':[('startGuard',8)],
    'Fountain':[('hpMana','all')], 'Warchief':[('enemyPips',1)], 'Blind':[('truce',1)],
    'Wizz':[('back',1),('hpStun',[3])], 'Slimer':[('hpSummon',[4,9,14,'Slimelet'])],
    'Ogre':[('hpPips',[2,7,12])], 'Demon':[('dicePip',[0,10])],
    'Chomp':[('hpAttack',['top',1,0,1,2,3,4]),('hpAttack',['bottom',1,5,6,7,8,9])],
    'Ghost':[('ghost',[4])], 'Boar':[('stone',[0])], 'Spiker':[('spikes',2)], 'Slate':[('stone','all')],
    'Troll':[('regen',1)], 'Caw':[('retreat',1)], 'Magrat':[('hpAttack',['bottom',2,3])],
    'Gytha':[('hpAttack',['middle',2,3])], 'Agnes':[('hpAttack',['top',2,3])],
    'Basilisk':[('petrifyAttacker',1)], 'Hydra':[('deathHits',5)], 'Cyclops':[('hpStun',[7])],
    'Bramble':[('heroKeyword','once')], 'Banshee':[('afterSpell',1)],
    'Slime Queen':[('hpSummon',[4,9,14,'Slimer'])], 'Lich':[('hpSummon',[4,9,14,19,'Bones']),('back',1)],
    'Troll King':[('regen',2)], 'Basalt':[('chip',1)], 'Tarantus':[('hpKill',[9])],
    'Rotten':[('plague',1)], 'Hexia':[('mirror',1),('spellCost',1)],
    'Baron':[('hpMana',[1,3,5,7,9,11,13,15,17,19,21,23])],
    'Sarcophagus':[('stone',[12,13,14]),('loot',3),('fleeGuard',1)], 'Bell':[('gong',1)],
    'Madness':[('possess',1)], 'Inevitable':[('ghost',[2,7,12,17,22,27]),('era',1)],
    'The Hand':[('heroPips',1)],
}
# Checked against the Java trait constructors. New trait constructors must be reviewed.
SOURCE_TRAITS = {
    'AbilityImmune','AfterUseAbility','Armour','BackRow','Chest','Chip','Cowardly','DamageAdjacentsOnDeath',
    'DeathAfterNumHits','DeathSpecialHp','FleeIfOnlyRemain','GhostHP','Gong','Mettley','Mirror','OnDamage',
    'OnSpendAbilityCost','OverkillFlee','PetrifyOnAttack','Plague','ResistSpecialHp','Rotten','RottenTrick',
    'Regen','SimpleKeywordTrait','Spiky','StartPoisoned','StoneSpecialHp','TargetShieldGain','TriggerHP',
    'TriggerHPSummon','TriggerPersonalToGlobal','Truce',
}
TAG_IDS = {'bloodlust':'spite','cleave':'cleave','death':'death','descend':'descend','eliminate':'light',
           'exert':'exert','heavy':'heavy','inflictDeath':'inflictDeath','inflictExert':'inflictExert',
           'inflictPain':'inflictPain','inflictSingleUse':'inflictSingleUse','pain':'reckless','petrify':'petrify',
           'poison':'poison','selfHeal':'selfHeal','selfShield':'selfBlock','singleUse':'once','steel':'armored',
           'vitality':'vitality','weaken':'weak'}
ACTS = {'Forest':0,'Dungeon':0,'Catacombs':1,'Lair':2,'Pit':2}
ZONE_FILE = 'battleTest/Zone.java'
BOSS_FILE = 'battleTest/template/BossTemplateLibrary.java'


def read_tables(reference):
    document = (reference/'Analysis.md').read_text(encoding='utf-8-sig')
    section = document.split('### A.2 Monsters')[1].split('### A.3 Side')[0]
    return {r[0]:r for line in section.splitlines() if line.startswith('| ')
            and (r := cells(line))[2].isdigit()}


def template_tables(content):
    tables = {}
    for name in ('ESB','EntSidesBlobSmall','EntSidesBlobBig','EntSidesBlobHuge'):
        file = content/f'die/side/blob/{name}.java'
        text = file.read_text(encoding='utf8')
        tables[name] = {m[1]:(m[2],text.count('\n',0,m.start())+1)
                        for m in re.finditer(r'(?:public|private) static final (?:EnSiBi|EntSide) (\w+)\s*=\s*([^;]+);',text)}
    return tables


def face(expression, source, tables):
    parsed = re.fullmatch(r'(\w+)\.(\w+)(?:\.val\((\d+)\))?(?:\.withKeyword\(Keyword\.(\w+)\))?',expression)
    if not parsed:
        raise ValueError(expression)
    library, template, pips, extra = parsed.groups()
    body, line = tables[library][template]
    attached = set(re.findall(r'\bKeyword\.(\w+)',body))
    if extra:
        attached.add(extra)
    tags = sorted(TAG_IDS[key] for key in attached)
    if '.group()' in body:
        tags.append('group')
    target = 'party'
    if '.self()' in body:
        target = 'self'
    for kind,mode in [('ALL','everyone'),('TopAndBot','outer'),('Top','top'),('Bot','bottom'),('Mid','middle')]:
        if f'TargetingType.{kind})' in body:
            target = mode
    summon = re.search(r'\.summon\("([^"]+)",',body)
    if summon:
        kind, target = 'summon','none'
    elif '.heal(' in body:
        kind = 'heal'
        target = 'self' if target == 'self' else 'foes'
    elif '.kill()' in body:
        kind = 'kill'
    elif '.damage(' in body or 'EffType.Damage' in body:
        kind = 'hit'
    elif '.nothing()' in body:
        kind,target = 'blank','none'
    else:
        raise ValueError((template,body))
    numeric = int(pips) if pips else 0
    assert numeric or pips == '0' or kind in ('blank','kill'), (source,expression)
    origin = dict(monster=source, template=template,pips=numeric,file=library+'.java',line=line,keywords=sorted(attached))
    result = dict(kind=kind,pips=numeric,targeting=target,source=origin)
    if tags:
        result['tags'] = tags
    if summon:
        result['summon'] = summon[1].lower()
    return result


def hp_filters(source, block):
    traits = TRAITS.get(source,[])
    # Every emitting/receptive raw trait must be represented by an explicit reviewed row.
    constructors=set(re.findall(r'new (\w+)\(',block))
    helpers={'AddKeyword','AffectSides','Buff','CalcOnly','CalcStats','CopyOtherPowerEstimateCopyForDragonEgg',
             'EffBill','FlatBonus','GlobalFleeAvoid','GlobalHeroes','GlobalMonsters','GlobalTopNonMagic',
             'LinkEvent','ManaGainEvent','PipLoc','Stunned','Trait'}
    assert constructors <= SOURCE_TRAITS | helpers, (source,constructors-SOURCE_TRAITS-helpers)
    raw=sorted(constructors & SOURCE_TRAITS)
    assert not raw or traits, (source,raw)
    return traits, raw


def build(source, reference):
    root = source/'src/com/tann/dice/gameplay'
    content = root/'content/ent'
    file = content/'type/blob/monster/MonsterTypeBlobBasic.java'
    text = file.read_text(encoding='utf8')
    raw = list(re.finditer(r'new MTBill\(EntSize\.(\w+)\)\s*\.name\("([^"]+)"\)',text))
    assert len(raw) == len(DISPLAY) == 71
    tables = template_tables(content)
    notes = read_tables(reference)
    roster = []
    expressions = {}
    for i,(entry,name) in enumerate(zip(raw,DISPLAY)):
        size, source_name = entry.groups()
        block = text[entry.end():text.index('.bEntType()',entry.end())]
        hp = int(re.search(r'\.hp\((\d+)\)',block)[1])
        assert hp == int(notes[source_name][2]), source_name
        sides_at = block.index('.sides(')
        authored = arguments(block,sides_at+7)
        if authored == ['zombie.getNiceSides()']:
            authored = expressions['Zombie']
        expressions[source_name] = authored
        positions = (0,1,4) if len(authored) == 3 else range(len(authored))
        prefix = {'small':'EntSidesBlobSmall','reg':'ESB','big':'EntSidesBlobBig','huge':'EntSidesBlobHuge'}[size]
        slots = [prefix+'.blank'] * 6
        for position,expr in zip(positions,authored):
            slots[position] = expr
        dice = [face(expr,source_name,tables) for expr in slots]
        written = [f['source']['template']+(':'+str(f['pips']) if f['pips'] or ':0' in notes[source_name][5] and f['kind']!='blank' else '')
                   for f in (face(expr,source_name,tables) for expr in authored)]
        source_notes = notes[source_name][5]
        assert not source_notes or source_notes.split(', ') == written, (source_name,source_notes,written)
        traits, raw_traits = hp_filters(source_name,block)
        cap = re.search(r'\.max\((\d+)\)',block)
        minimum = re.search(r'\.min\((\d+)\)',block)
        roster.append(dict(id=f'foe-{i+1:02d}',name=name.strip(),hp=hp,size=size,
                           maxPerFight=int(cap[1]) if cap else 1 if '.makeUnique()' in block else 5000,
                           minPerFight=int(minimum[1]) if minimum else 0,
                           icon='☠' if source_name=='Bones' else {'small':'❖','reg':'◭','big':'▣','huge':'♛'}[size],
                           dice=dice,traits=[dict(kind=k,value=v) for k,v in traits],
                           source=dict(monster=source_name,file=file.name,line=text.count('\n',0,entry.start())+1,traits=raw_traits)))
    night_file = content/'type/blob/monster/MonsterTypeBlobNightmare.java'
    night = night_file.read_text(encoding='utf8')
    sigils = re.findall(r'makeTo\((\d+), Keyword\.(\w+),',night)
    assert sigils == [('8','death'),('20','pain'),('12','decay')]
    for i,((hp,keyword),name) in enumerate(zip(sigils,('Forfeit Seal','Thorn Seal','Ashfall Seal')),72):
        origin = keyword.capitalize()+'Sigil'
        dice = [face('ESB.wandPoison.val(2)',origin,tables) for _ in range(6)]
        roster.append(dict(id=f'foe-{i:02d}',name=name,hp=int(hp),size='reg',maxPerFight=2,minPerFight=1,icon='✧',
                           dice=dice,traits=[dict(kind='heroKeyword',value=keyword if keyword!='pain' else 'reckless')],
                           source=dict(monster=origin,file=night_file.name,line=27,traits=['TriggerPersonalToGlobal'])))
    by_name={r['source']['monster'].lower():r['id'] for r in roster}
    for monster in roster:
        for side in monster['dice']:
            if 'summon' in side:
                side['summon']=by_name[side['summon']]
        for trait in monster['traits']:
            if trait['kind']=='hpSummon':
                trait['value'][-1]=by_name[trait['value'][-1].lower()]
    zone = (root/ZONE_FILE).read_text(encoding='utf8')
    zones = {}
    for key in ACTS:
        start = re.search(r'\b'+key+r'\(',zone).end()
        zones[key] = [by_name[name.lower()] for name in re.findall(r'"([^"]+)"',','.join(arguments(zone,start)))]
    bosses = []
    battle = (root/BOSS_FILE).read_text(encoding='utf8')
    for region,leaders,escorts in re.findall(r'BossTemplate\(Zone\.(\w+), new LevelTemplate\(MonsterTypeLib.listName\(([^)]+)\), MonsterTypeLib.listName\(([^)]+)\)\)',battle):
        convert=lambda s:[by_name[x.lower()] for x in re.findall(r'"([^"]+)"',s)]
        bosses.append(dict(region=region,act=ACTS[region],leaders=convert(leaders),escorts=convert(escorts)))
    assert len(bosses)==18
    return dict(enemies=roster,zones=zones,bosses=bosses)


def documentation(data):
    rows = ['# Enemy source mapping','','The campaign uses original enemy presentation and encounter formations.',
            'Reference HP, die order, and effects are audited against the local Java definitions and Analysis.md. Each entry also has a [campaign lineup witness](enemy-placements.json).',
            'Sides are listed in die order with their printed pips and source keywords.', '', '| Cinderbound enemy | Source enemy | HP | Printed sides | Traits | Source pools |', '| --- | --- | --- | --- | --- | --- |']
    for r in data['enemies']:
        origin=r['source']
        sides = []
        for side in r['dice']:
            source = side['source']
            label = source['template']
            if side['kind'] not in ('blank', 'kill'):
                label += f" {side['pips']}"
            if source['keywords']:
                label += ' (' + ', '.join(source['keywords']) + ')'
            sides.append(label)
        pools=[k for k,v in data['zones'].items() if r['id'] in v]
        pools+=sorted({b['region']+' boss' for b in data['bosses'] if r['id'] in b['leaders']+b['escorts']})
        if not pools:
            pools.append('Late Act III elite' if r['id']>='foe-72' else 'Source summon roster')
        traits=', '.join(t['kind'] for t in r['traits']) or '—'
        rows.append(f"| {r['name']} | {origin['monster']} ({origin['file']}:{origin['line']}) | {r['hp']} | {', '.join(sides)} | {traits} | {', '.join(pools)} |")
    return '\n'.join(rows)+'\n'


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('reference',type=Path)
    parser.add_argument('source',type=Path)
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    data=build(args.source,args.reference)
    outputs={'src/enemy-catalogue.json':json.dumps(data,ensure_ascii=False,indent=2)+'\n',
             'catalogue/enemy-mapping.md':documentation(data)}
    for file,content in outputs.items():
        path=ROOT/file
        if args.check:
            assert path.read_text(encoding='utf8')==content,file
        else:
            path.write_text(content,encoding='utf8')
    print(f"Verified {len(data['enemies'])} enemies, {len(data['enemies'])*6} die slots, and {len(data['bosses'])} boss templates")
