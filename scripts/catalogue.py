"""Build the original game catalogue from local mechanical reference notes.

The reference files are inputs only. The public audit records numbered rows and
conversion decisions. Neither the source text nor the source artwork is packaged.
"""
import argparse
import csv
import io
import json
import re
from collections import Counter
from pathlib import Path

from imprint_source import catalogue, exclusion, mapping_markdown, verified_inventory

ROOT = Path(__file__).resolve().parents[1]
ADJECTIVES = "Ashen Brazen Cauterized Chiming Clouded Copper Deep Dusky Ember Gilded Glimmering Hollow Iron Knotted Lantern Lunar Misted Molten Moss Opal Oxblood Pearl Quiet Rain Rough Sable Salt Scorched Shard Shining Silver Slate Smoked Smoky Snow Softsplit Stillstone Storm Tarnished Thorn Tidal Umber Veiled Verdant Waking Woven".split()
NOUNS = "Bell Clasp Cog Crown Flake Flint Hook Lens Mantle Needle Plume Rod Screw Seal Talisman Thread Torque Veil Whistle".split()
KINDS = [
    (r'\b(?:dmg|damage|slash|sword|attack|hurt)\b', 'hit'),
    (r'\b(?:shield|block|guard|ward)\b', 'block'),
    (r'\b(?:heal|healing|regeneration|regen|restore)\b', 'heal'),
    (r'\b(?:mana|charge|managain)\b', 'charge'),
    (r'\b(?:resurrect|revive)\b', 'revive'),
    (r'\b(?:recharge|reuse|refresh|doubleuse)\b', 'refresh'),
    (r'\b(?:dodge|evade|undying)\b', 'dodge'),
    (r'\b(?:redirect|redirects)\b', 'redirect'),
    (r'\b(?:reroll|rolls)\b', 'reroll'),
    (r'\b(?:poison|poisoned)\b', 'poison'),
    (r'\b(?:weak|weaken)\b', 'weak'),
    (r'\b(?:vulnerable|mark)\b', 'mark'),
    (r'\b(?:boost|buff|smith|enchant|give[a-z]+)\b', 'boost'),
    (r'\b(?:cleanse|dispel)\b', 'cleanse'),
]
KEYWORDS = {
    'cantrip':'cantrip', 'selfshield':'selfBlock', 'selfheal':'selfHeal',
    'cleave':'cleave', 'group':'group', 'growth':'growth', 'decay':'decay',
    'engage':'opening', 'cruel':'finish', 'pristine':'full', 'deathwish':'wounded',
    'chain':'follow', 'inspired':'follow', 'focus':'follow', 'duo':'pair',
    'pair':'pair', 'trio':'pair', 'charged':'charged', 'steel':'armored', 'pain':'reckless',
    'death':'reckless', 'exert':'exert', 'singleuse':'once', 'singlecast':'once',
    'doubleuse':'echo', 'quaduse':'echo', 'hyperuse':'echo', 'echo':'echo',
    'rampage':'execute', 'terminal':'execute', 'rescue':'onRescue', 'poison':'poison',
    'weaken':'weak', 'vulnerable':'mark', 'managain':'charge', 'manacost':'reckless',
    'cleanse':'cleanse', 'ranged':'pierce', 'repel':'retaliate', 'healshield':'guardHeal',
    'heavy':'heavy', 'eliminate':'light', 'stun':'stagger', 'bloodlust':'spite',
    'selfcleanse':'cleanse', 'selfdamage':'reckless', 'lich':'spite', 'petrify':'lock',
    'sticky':'lock', 'channel':'channel', 'duel':'finish', 'grow':'growth',
    'fresh':'fresh', 'dupli':'echo', 'duplicate':'echo', 'copycat':'follow',
    'regen':'selfHeal', 'reborn':'onRescue', 'enduring':'guardHigh', 'stasis':'guardHigh',
    'permanent':'growth', 'vitality':'guardHeal',
}
# Canonical source keywords mapped to Cinderbound's saved tag IDs.
SOURCE_KEYWORDS = {
    'cantrip':'cantrip', 'selfshield':'selfBlock', 'cleave':'cleave', 'growth':'growth',
    'decay':'decay', 'ranged':'ranged', 'poison':'poison', 'managain':'charge',
    'heavy':'heavy', 'engage':'opening', 'exert':'exert', 'steel':'armored',
    'copycat':'copycat', 'cleanse':'cleanse', 'cruel':'finish', 'repel':'retaliate',
    'charged':'charged', 'weaken':'weak', 'focus':'focus', 'rampage':'rampage',
    'doubleuse':'doubleUse', 'deathwish':'wounded', 'duplicate':'duplicate',
    'chain':'chain', 'era':'era', 'smith':'smith', 'vulnerable':'mark', 'pair':'pair',
    'bloodlust':'spite', 'pristine':'full', 'inflictpain':'inflictPain', 'quaduse':'quadUse',
    'shifter':'shifter', 'rescue':'onRescue', 'mandatory':'mandatory', 'echo':'copyPips',
    'descend':'descend', 'defy':'defy', 'plague':'plague', 'inspired':'inspired',
    'trio':'trio', 'permaboost':'permaBoost', 'fierce':'fierce', 'inflictexert':'inflictExert',
    'selfcleanse':'selfCleanse', 'stasis':'stasis', 'inflictsingleuse':'inflictSingleUse',
    'singleuse':'once', 'hyperuse':'hyperUse', 'armoured':'armoured', 'enduring':'enduring',
    'sticky':'lock', 'first':'first', 'terminal':'terminal', 'boned':'boned',
    'shield':'shieldEffect', 'damage':'damageEffect',
}

SLOT_WORDS = {'left':0,'mid':1,'middle':1,'top':2,'bot':3,'bottom':3,'right':4,'rightmost':5}
JOKES = set("void|bent spoon|bent fork|paper|card|grass|orbit|tin foil hat|name tag|toy sword".split('|'))

def stable(value):
    # Existing equipment generation uses the same stable key as earlier releases.
    from hashlib import sha256
    return int(sha256(value.encode()).hexdigest()[:8], 16)

def name_for(index, kind):
    if kind == 'imprint':
        return ADJECTIVES[index % len(ADJECTIVES)] + ' ' + ['Stamp', 'Etching', 'Brand', 'Sigil', 'Engraving', 'Inscription', 'Seal', 'Inset', 'Die', 'Mark', 'Cut', 'Tracing'][index // len(ADJECTIVES)]
    return ADJECTIVES[index % len(ADJECTIVES)] + ' ' + NOUNS[index // len(ADJECTIVES)]

def face(kind, pips=0, tags=()):
    if isinstance(tags, str):
        tags = [tags]
    return dict(kind=kind, pips=pips, **({'tags': list(dict.fromkeys(tags))} if tags else {}))

def cols(line):
    return [cell.strip() for cell in line.strip().strip('|').split('|')]

def find_kind(text, fallback='hit'):
    hits = [(m.start(), kind) for pattern, kind in KINDS if (m := re.search(pattern, text))]
    return min(hits)[1] if hits else fallback

def keywords(text, original=False):
    table = {**KEYWORDS, **SOURCE_KEYWORDS} if original else KEYWORDS
    return list(dict.fromkeys(table[word] for word in re.findall('[a-z]+', text) if word in table))

def source_slots(text):
    return list(dict.fromkeys(SLOT_WORDS[word] for word in re.findall(r'\b(?:left|mid|middle|top|bot|bottom|rightmost|right)\b', text)))

HEALING_KINDS = {'heal', 'revive'}
HEALING_TAGS = {'selfHeal', 'guardHeal', 'leech'}
HEALING_WORDS = re.compile(r'\b(?:heal\w*|selfheal\w*|regen\w*|leech\w*|reborn|reviv\w*|resurrect\w*|resuscitat\w*|lifesteal)\b')


def healing_text(text):
    return bool(HEALING_WORDS.search(text.lower()) or re.search(r'\b(?:gain|restore|recover) \d+ health\b',text.lower()))


def healing_face(face):
    return face.get('kind') in HEALING_KINDS or bool(HEALING_TAGS.intersection(face.get('tags',[])))


def healing_effect(effect):
    if healing_face(effect) or effect.get('tag') in HEALING_TAGS or effect.get('remove') in HEALING_TAGS or effect.get('when') == 'heal':
        return True
    spell = effect.get('spell',{})
    return any(healing_face(entry) for entry in (effect.get('face',{}),spell.get('face',{}),spell.get('alt',{})))


SPELLS = {
    'oof': (2,'hit',4), 'betray': (2,'hit',4,'reckless'), 'waste': (1,'boost',2,'once'),
    'aid': (2,'heal',1,'group'), 'mana': (1,'charge',2,'once'), 'hinder': (1,'weak',2),
    'burstic': (2,'hit',2), 'niche': (2,'hit',3,'execute'), 'invoke': (2,'hit',4,'group','once'),
    'tsrub': (2,'block',3,'retaliate'), 'bank': (1,'charge',2,'channel','once'),
    'poultice': (1,'heal',2,'once'), 'wings': (2,'heal',2,'cleave'),
    'remedy': (1,'heal',1,'cleanse','once'), 'flare': (2,'hit',4),
    'sprout': (2,'heal',3,'guardHeal'), 'heat': (3,'heal',2,'group','cleanse'),
    'mark': (2,'hit',2,'mark'), 'hack': (2,'boost',3,'once'), 'hex': (2,'hit',3,'pierce','execute','once'),
    'invest': (2,'charge',3,'channel'), 'beam': (3,'hit',7,'pierce','once'),
    'luck': (2,'reroll',1), 'charge': (2,'block',3,'guardHigh','once'),
    'spark': (2,'boost',2,'charge'), 'abyss': (3,'hit',5,'finish'),
    'infinity': (3,'hit',9,'execute','once'),
}
assert len(SPELLS) == 27

def adapt_spell(key):
    cost, kind, pips, *tags = SPELLS[key]
    spell = dict(cost=cost, face=face(kind, pips, [tag for tag in tags if tag != 'once']))
    if 'once' in tags:
        spell['once'] = True
    if key == 'burstic':
        spell['alt'] = face('block', 3)
    return [{'op':'spell','spell':spell}], 'mana spell'

def gear_effect(name, text, tier):
    low = text.lower()
    slots = source_slots(low)
    seed = stable(name)
    slot = slots[0] if slots else seed % 6
    kind = find_kind(low)
    keys = [tag for tag in keywords(low,original=True) if tag not in ('shieldEffect','damageEffect','boned')]
    if name.lower().startswith('learn '):
        return adapt_spell(name.lower()[6:])
    if re.search(r'(?:gain|cop).*(?:effects?|items?)', low) and re.search(r'tier|inventory|other hero|equipped|item effects', low):
        return [{'op':'borrow', 'neighbor':1 if seed % 2 else -1}], 'bounded gear borrowing'
    if 'item slot' in low:
        effects = [{'op':'face', 'filled':True, 'slots':slots or [slot, (slot+2)%6], 'pip':1}]
        if 'shift' in low:
            effects.append({'op':'swap','slots':[2,1,3]})
        return effects, 'three-piece loadout synergy'
    if re.search(r'\b(copy|copies|copied|replaced by)\b', low) and ('side' in low or 'above' in low or 'below' in low):
        neighbor = -1 if 'above' in low else 1 if 'below' in low else 0
        source = slot
        dest = slots[-1] if len(slots)>1 else (slot + 1) % 6
        if 'replaced by' in low:
            source, dest = slots[-1] if slots else slot, slot
        if source == dest and neighbor == 0:
            dest = (dest + 1) % 6
        extra = {'neighbor':neighbor} if neighbor else {}
        if 'type' in low:
            extra['typesOnly'] = True
        return [dict(op='copy', **{'from':source,'to':dest}, **extra)], 'live face copy'
    if re.search(r'\b(swap|swaps|shift|shifts|rotate|rotates|flip|flips|mirror|rearrange)\b', low):
        swap = slots if len(slots)>1 else [2,1,3] if 'column' in low else [0,1,4,5]
        if 'down' in low or 'reverse' in low:
            swap = swap[::-1]
        extras = [dict(op='face',slots=[swap[0]],tag=keys[0])] if keys else []
        return [dict(op='swap',slots=swap), *extras], 'face movement'
    if 'reverts to' in low or 'innate' in low:
        return [{'op':'face','slots':[slot],'remove':'all','pip':1}], 'simplifies an existing face'
    health = re.search(r'\+(\d+)\s*(?:empty |max |maximum )?hp\b', low)
    if health:
        value = min(3, max(1, (int(health[1]) + 1) // 2))
        extra = [dict(op='face',slots=[slot],tag=keys[0])] if keys and value < 3 else []
        return [dict(op='hp',value=value), *extra], 'bounded maximum HP'
    conditions = [
        (r'on death|when.*\bdies\b.*wearer|when wearer dies', 'down'),
        (r'after.*(?:ability|spell)|when.*(?:ability|spell).*used', 'cast'),
        (r'enemy dies|on kill|killing', 'kill'),
        (r'start of (?:each )?fight|start(?:s|ing)? (?:each )?fight|start of combat|first \d+ turns|turn 1 only', 'start'),
        (r'on hit|incoming damage|when.*(?:hurt|takes damage|damaged)', 'damage'),
        (r'incoming (?:shield|block)|blocks? a hit', 'block'),
        (r'receives? heal|incoming heal|when healed', 'heal'),
        (r'end of (?:each )?turn', 'end'),
        (r'start of (?:each )?turn|first turn|turn \d', 'turn'),
        (r'when rolled|on roll', 'roll'),
    ]
    trigger = next((moment for pattern,moment in conditions if re.search(pattern,low)), None)
    if trigger:
        impact = kind if kind not in ('heal','hit') or re.search(r'damage|heal',low) else 'boost'
        status = [key for key in keys if key in ('poison','weak','mark','selfBlock','cleanse','pierce')][:1]
        value = 2 if trigger in ('start','down','kill') else 1
        return [dict(op='trigger',when=trigger,face=face(impact,value,status),limit='fight' if trigger in ('start','down','kill') else 'turn')], 'bounded combat trigger'
    if re.search(r'become|replac|turn.*into|set.*to', low) and not re.search(r'(?:pips|pip value|value).{0,9}(?:set|become|to)', low):
        if 'blank sides' in low or 'blank' in low and 'become blank' not in low:
            return [dict(op='trigger',when='blank',face=face(kind if kind != 'hit' or 'damage' in low else 'block',2,keys[:1]),limit='turn')], 'blank-roll trigger'
        if 'type' in low and ('above' in low or 'below' in low):
            return [dict(op='copy', **{'from':slot,'to':slot}, neighbor=-1 if 'above' in low else 1, typesOnly=True)], 'live neighboring face type'
        return [dict(op='face',kind=kind,slots=slots or None,pip=1,**({'tag':keys[0]} if keys else {}))], 'boosts matching existing faces'
    if 'lose' in low or 'remove' in low:
        useful = next((key for key in keys if key in ('exert','reckless','lock','decay','once')), None)
        return [dict(op='face',slots=slots or [slot],remove=useful or 'all',pip=1)], 'cleans up an existing face'
    if (' and +2' in low or '+1' in low or 'pip' in low) and re.search(r'-(?:1|2) pip|\+1.{0,40}-1|decrease', low):
        return [dict(op='pipShift',**{'from':(slot+2)%6,'to':slot})], 'reallocates an existing pip'
    if keys:
        selector = dict(slots=slots[:3] or ([slot, (slot+2)%6] if 'all sides' in low else [slot]))
        keyword = keys[0]
        if keyword in ('reckless','exert','once','decay','lock'):
            return [dict(op='face',**selector,tag=keyword,pip=1)], 'conditional face upgrade'
        return [dict(op='face',**selector,tag=keyword)], 'keyword on existing faces'
    if 'max hp' in low:
        return [dict(op='hp',value=2),dict(op='face',slots=[slot],pip=1)], 'capacity and position'
    if 'blank' in low:
        return [dict(op='trigger',when='blank',face=face('block',2),limit='turn')], 'reads a blank roll'
    if 'spell' in low or 'mana' in low or 'tactic' in low:
        return [dict(op='trigger',when='cast',face=face('block',2),limit='turn')], 'rewards spellcasting'
    if 'inventory' in low or 'equip' in low:
        return [dict(op='face',slots=[slot],pip=1,filled=True),dict(op='hp',value=1)], 'loadout payoff'
    action_selector = {'kind':kind} if re.search(r'basic|shield|damage|heal|mana',low) else {}
    return [dict(op='face',slots=slots[:2] or [slot,(slot+3)%6],pip=1,**action_selector)], 'position and effect tuning'

def build_equipment(reference):
    equipment, audit, retired = [], [], []
    gear_count = 0
    for line_number,line in enumerate((reference / 'Items.md').read_text(encoding='utf-8-sig').splitlines(),1):
        if not line.startswith('| '):
            continue
        row = cols(line)
        if len(row)<4 or not re.fullmatch(r'-?\d+',row[1]):
            continue
        name,tier,effect,notes = row[:4]
        tier = int(tier)
        low = (effect+' '+notes).lower()
        why = 'curse' if tier < 0 or 'force-equip' in low else 'potion' if 'potion' in name.lower() or notes.lower() == 'potion' else 'joke or no effect' if name.lower() in JOKES or 'joke item' in low else ''
        if why:
            audit.append(['Items.md',line_number,'','excluded',why])
            continue
        effects, rule = gear_effect(name,effect,tier)
        for entry in effects:
            if entry.get('slots',[]) is None:
                del entry['slots']
        index = gear_count
        gear_count += 1
        item_id = f'gear-{index+1:03d}'
        item = dict(id=item_id,name=name_for(index,'gear'),effects=effects)
        if healing_text(effect) or any(healing_effect(entry) for entry in effects):
            retired.append(dict(source='Items.md',line=line_number,item=name,reason='combat healing or healing-dependent',
                legacy=item))
            audit.append(['Items.md',line_number,'','excluded','combat healing or healing-dependent'])
            continue
        equipment.append(item)
        audit.append(['Items.md',line_number,item_id,'adapted',rule])
    monsters = (reference / 'Analysis.md').read_text(encoding='utf-8-sig').splitlines()
    start = next(i for i,line in enumerate(monsters) if line.startswith('### A.2 Monsters'))
    finish = next(i for i,line in enumerate(monsters) if line.startswith('### A.3 Side'))
    for index in range(start,finish):
        fields = cols(monsters[index])
        if not monsters[index].startswith('| ') or len(fields)<7:
            continue
        for slot,raw in enumerate(fields[5].split(', ')):
            template, _, pips = raw.partition(':')
            if 'heal' in template.lower() or template=='brew_group':
                retired.append(dict(source='Analysis.md',line=index+1,monster=fields[0],slot=slot+1,
                    template=template,pips=int(pips) if pips.isdigit() else None,reason='combat healing'))

    assert sum(row[0]=='Items.md' for row in audit) == 470, Counter(row[0] for row in audit)
    return equipment,audit,retired


def lines_json(records):
    return '[\n'+',\n'.join('  '+json.dumps(record,ensure_ascii=True) for record in records)+'\n]\n'


def audit_csv(records):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['reference','line','prototype_id','decision','adaptation'])
    writer.writerows(records)
    return output.getvalue()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=Path, help='Local SnD Analysis directory')
    parser.add_argument('source', type=Path, help='Local SnD Reference directory')
    parser.add_argument('--check', action='store_true', help='Verify tracked output without changing files')
    args = parser.parse_args()
    coverage = verified_inventory(args.reference,args.source)
    previous = {entry['id']:entry for entry in json.loads((ROOT/'src/imprints.json').read_text(encoding='utf8'))}
    old_coverage = json.loads((ROOT/'catalogue/imprint-coverage.json').read_text(encoding='utf8'))
    imprints,mapping,archived,audit = catalogue(coverage,SOURCE_KEYWORDS,old_coverage,previous,name_for)
    equipment,gear_audit,retired = build_equipment(args.reference)
    source_healing = [
        dict(source='Characters.md',line=hero['line'],hero=hero['hero'],slot=slot['position'],pips=slot['sourcePips'],
             keywords=slot['sourceKeywords']+slot['grants'],kind=slot['action'],reason='combat healing')
        for hero in coverage for slot in hero['slots']
        if set(exclusion(slot)) & {'Heal','Heal and Shield','Revive','Self Heal','Regen','Leech','Reborn'}
    ]
    outputs = {
        'src/imprints.json': lines_json(imprints),
        'src/equipment.json': lines_json(equipment),
        'catalogue-audit.csv': audit_csv(sorted(audit,key=lambda row:row[1])+gear_audit),
        'catalogue/imprint-mapping.md': mapping_markdown(mapping,archived),
    }
    for name,records in [('imprint-coverage',coverage),('retired-imprint-chunks',archived),
                         ('source-healing',source_healing+retired)]:
        outputs[f'catalogue/{name}.json'] = json.dumps(records,ensure_ascii=True,indent=2)+'\n'
    for name,content in outputs.items():
        path = ROOT/name
        if args.check:
            assert path.read_text(encoding='utf8') == content.replace('\r\n','\n'), name
        else:
            path.write_text(content,encoding='utf8',newline='')
    print(f'{len(coverage)*6} source slots checked, {len(imprints)} imprints, {len(archived)} archived pairs')
    print('Verified the catalogue against Characters.md and DiceFaces.md')
