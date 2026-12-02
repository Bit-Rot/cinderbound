"""Build the original game catalogue from local mechanical reference notes.

The reference files are inputs only. The public audit records numbered rows and
conversion decisions. Neither the source text nor the source artwork is packaged.
"""
import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from balance_imprints import MODEL, tune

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
# The legacy parser still assigns historical recipe IDs. Source fidelity is
# resolved independently so unlike keywords never collapse into one recipe.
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
    'sticky':'lock', 'first':'first', 'terminal':'terminal',
}
BASE_KEYWORDS = {'shield':'block', 'damage':'hit'}

SLOT_WORDS = {'left':0,'mid':1,'middle':1,'top':2,'bot':3,'bottom':3,'right':4,'rightmost':5}
JOKES = set("void|bent spoon|bent fork|paper|card|grass|orbit|tin foil hat|name tag|toy sword".split('|'))

def stable(value):
    return int(hashlib.sha256(value.encode()).hexdigest()[:8], 16)

def name_for(index, kind):
    if kind == 'imprint':
        return ADJECTIVES[index % len(ADJECTIVES)] + ' ' + ['Stamp', 'Etching', 'Brand', 'Sigil', 'Engraving', 'Inscription'][index // len(ADJECTIVES)]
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
SLOT_NAMES = ['left','middle','top','bottom','right','rightmost']


def healing_text(text):
    return bool(HEALING_WORDS.search(text.lower()) or re.search(r'\b(?:gain|restore|recover) \d+ health\b',text.lower()))


def healing_face(face):
    return face.get('kind') in HEALING_KINDS or bool(HEALING_TAGS.intersection(face.get('tags',[])))


def healing_effect(effect):
    if healing_face(effect) or effect.get('tag') in HEALING_TAGS or effect.get('remove') in HEALING_TAGS or effect.get('when') == 'heal':
        return True
    spell = effect.get('spell',{})
    return any(healing_face(entry) for entry in (effect.get('face',{}),spell.get('face',{}),spell.get('alt',{})))


def imprint_face(text):
    text = text.lower()
    if not text or text in ('-', 'blank') or text.startswith('blank ('):
        return 'blank', None, None, []
    base_text = text.split('{')[0].replace('shield','block')
    raw_keys = sorted(set(re.findall(r'[a-z]+', ' '.join(re.findall(r'\{([^}]+)\}',text)))))
    amounts = re.findall(r'(?<!\w)(-?\d+)\b', base_text)
    base = int(amounts[0]) if amounts else None
    kind = find_kind(base_text,'boost')
    keys = keywords(' '.join(raw_keys))
    if ' to all ' in text or 'group' in text:
        keys.append('group')
    if ('damage' in base_text or 'slash' in base_text) and 'block' in base_text:
        keys.append('selfBlock')
    if kind in HEALING_KINDS or healing_text(text) or HEALING_TAGS.intersection(keys):
        return 'healing', None, base, raw_keys
    keys = sorted(set(keys))
    if raw_keys and not keys:
        keys = ['fresh']
    return 'adapted', face(kind,base if base is not None else 1,keys),base,raw_keys


def normalize_faces(slots):
    """Scale each mechanical family monotonically so distinct source pips survive."""
    families = {}
    for slot in slots:
        adapted = slot.get('face')
        if adapted is not None:
            key = (adapted['kind'],tuple(adapted.get('tags',[])))
            families.setdefault(key,[]).append(adapted)
    for (kind, tags), group in families.items():
        values = sorted({entry['pips'] for entry in group})
        grows = {'charged','armored','growth','spite'}
        starts_at = 0 if values[0] == 0 and (set(tags) & grows or len(values)>1) else 1
        modest = kind in ('charge','mark','poison','weak','boost') or bool({'cantrip','group','cleave','echo'}.intersection(tags))
        cap = max(2 if modest else 4, starts_at+len(values)-1)
        last = starts_at-1
        normalized = {}
        for i, value in enumerate(values):
            scaled = (value + 1)//2 if modest and value>1 else value if value<=3 else (value+3)//2
            remaining = len(values)-i-1
            last = min(cap-remaining,max(last+1,scaled))
            normalized[value]=last
        for entry in group:
            entry['pips']=normalized[entry['pips']]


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
    keys = keywords(low,original=True)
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

def build(reference):
    imprints, equipment, audit, coverage, retired = [], [], [], [], []
    recipes = {}
    for line_number, line in enumerate((reference / 'Characters.md').read_text(encoding='utf-8-sig').splitlines(),1):
        if line.startswith('## Extras'):
            break
        if not line.startswith('| **'):
            continue
        row = cols(line)
        if len(row) < 9 or row[0] == '**Total**' or not re.fullmatch(r'\d+',row[1]):
            continue
        label = row[0].strip('*')
        slot_records = []
        for slot, text in enumerate(row[2:8]):
            decision, adapted, raw_pips, raw_keywords = imprint_face(text)
            record = dict(slot=slot,position=SLOT_NAMES[slot],sourcePips=raw_pips,sourceKeywords=raw_keywords,sourceFace=text,decision=decision)
            if adapted:
                record['face']=adapted
                record['sourceKind']=adapted['kind']
            if decision == 'healing':
                retired.append(dict(source='Characters.md',line=line_number,hero=label,slot=SLOT_NAMES[slot],
                    pips=raw_pips,keywords=raw_keywords,kind=find_kind(text.lower()),reason='combat healing'))
            slot_records.append(record)
        normalize_faces(slot_records)
        candidates = [record for record in slot_records if record['decision']=='adapted']
        for start in range(0,len(candidates),3):
            subset = candidates[start:start+3]
            edits = [dict(slot=record['slot'],face=record['face']) for record in subset]
            key = json.dumps(edits,sort_keys=True)
            recipe = recipes.get(key)
            if recipe is None:
                index = len(imprints)
                chance = stable(key)%12
                rarity = 'rare' if chance<2 else 'uncommon' if chance<6 else 'common'
                recipe = dict(id=f'imprint-{index+1:03d}',name=name_for(index,'imprint'),rarity=rarity,edits=edits)
                recipes[key] = recipe
                imprints.append(recipe)
                decision = 'adapted'
            else:
                decision = 'shared'
            for record in subset:
                record['decision']=decision
                record['imprint']=recipe['id']
            audit.append(['Characters.md',line_number,recipe['id'],decision,
                'slots: '+', '.join(record['position'] for record in subset)])
        if not candidates:
            audit.append(['Characters.md',line_number,'','excluded','blank, unset, or combat healing faces'])
        coverage.append(dict(hero=label,line=line_number,slots=slot_records))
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
    assert len(coverage) == 128, len(coverage)
    assert sum(row[0]=='Items.md' for row in audit) == 470, Counter(row[0] for row in audit)
    return imprints,equipment,audit,coverage,retired

def source_face(record):
    original = record['sourceFace'].lower()
    keys = record['sourceKeywords']
    if 'doubles stored mana' in original:
        # The reference describes this keyword inline, outside the usual braces.
        keys = sorted(set(keys) | {'charged'})
        record['sourceKeywords'] = keys
    unknown = set(keys) - SOURCE_KEYWORDS.keys() - BASE_KEYWORDS.keys()
    assert not unknown, (record, unknown)
    tags = [SOURCE_KEYWORDS[key] for key in keys if key in SOURCE_KEYWORDS]
    if ' to all ' in original:
        tags.append('group')
    if 'to all heroes and monsters' in original:
        tags.append('everyone')
    kind = record['sourceKind']
    if original.startswith('blank'):
        kind = 'blank'
    elif original.startswith('kill a monster'):
        kind = 'kill'
    elif original.startswith('stun an enemy'):
        kind = 'stun'
    elif original.startswith('give a hero undying'):
        kind = 'undying'
    elif original.startswith('give a hero keyword'):
        kind = 'grant'
    elif original.startswith('redirect all damage'):
        kind = 'taunt'
    elif original.startswith('target enemy: pure keyword'):
        kind = 'poison' if 'poison' in keys else kind
    elif original.startswith('target ally: pure keyword'):
        kind = 'cleanse' if 'cleanse' in keys else kind
    for key in ('poison','cleanse'):
        if kind == key:
            tags = [tag for tag in tags if tag != key]
    for key, base in BASE_KEYWORDS.items():
        if key in keys:
            kind = base
    pips = record['sourcePips']
    if pips is None:
        # Some reference faces put the pip count inside or after the keyword braces.
        values = re.findall(r'(?<!\w)\d+\b', original)
        pips = int(values[0]) if values else 1
        if values:
            record['sourcePips'] = pips
    if kind in ('blank', 'grant'):
        pips = 0
    return face(kind,pips,sorted(tags))


def tune_imprints(imprints,audit,coverage):
    balanced, archived, seen, balance_by_id = [], {}, {}, {}
    by_id = {item['id']:item for item in imprints}
    groups = {}
    for hero in coverage:
        for record in hero['slots']:
            if item_id := record.get('imprint'):
                groups.setdefault((hero['line'],item_id),[]).append(record)
    self_kill_ids = {
        record['imprint'] for hero in coverage for record in hero['slots']
        if 'imprint' in record and {'death','guilt'}.intersection(record['sourceKeywords'])
    }
    recoil_ids = {
        entry['id'] for entry in imprints
        if any('reckless' in edit['face'].get('tags',[]) for edit in entry['edits'])
    }
    recoil_ids.update(
        record['imprint'] for hero in coverage for record in hero['slots']
        if 'imprint' in record and 'self-damage' in record['sourceFace'].lower()
    )
    by_line = {hero['line']:hero['hero'] for hero in coverage}
    variants = Counter()
    for row in audit:
        item_id = row[2]
        if row[0] != 'Characters.md' or not item_id:
            continue
        entry = by_id[item_id]
        records = groups[row[1],item_id]
        if item_id in self_kill_ids or item_id in recoil_ids:
            reason = 'Self-kill (source Death or Guilt)' if item_id in self_kill_ids else 'Pain or self-damage'
            removed = archived.setdefault(item_id,dict(imprint=entry,reason=reason,sourceFaces=[]))
            for record in records:
                record['retiredImprint'] = record.pop('imprint')
                record['decision'] = 'self-kill' if item_id in self_kill_ids else 'pain'
                removed['sourceFaces'].append(dict(hero=by_line[row[1]],line=row[1],slot=record['position'],
                    pips=record['sourcePips'],keywords=record['sourceKeywords'],
                    **({'effect':'selfDamage'} if 'self-damage' in record['sourceFace'].lower() else {})))
            row[2:]=['','excluded','retired: '+reason+' ('+item_id+')']
            continue

        source = []
        playable = []
        for record in records:
            original = source_face(record)
            if original['kind'] == 'blank':
                # Keep the source slot in the audit without overwriting a usable face with a blank.
                record.update(decision='blank',sourceKind='blank',face=original)
                del record['imprint']
            else:
                playable.append(record)
                source.append(dict(slot=record['slot'],face=original))
        if not playable:
            row[2:]=['','excluded','blank source faces']
            continue
        edits, balance = tune(source)
        key = json.dumps(edits,sort_keys=True)
        recipe = seen.get(key)
        disposition = 'shared'
        if recipe is None:
            variants[item_id] += 1
            variant = variants[item_id]
            new_id = item_id if variant == 1 else f'{item_id}-{variant}'
            name = entry['name'] if variant == 1 else f"{entry['name']} {('II','III','IV','V')[variant-2]}"
            recipe = {**entry,'id':new_id,'name':name,'edits':edits}
            seen[key] = recipe
            balanced.append(recipe)
            balance_by_id[new_id] = balance
            disposition = 'adapted'
        row[2:] = [recipe['id'],disposition,'slots: '+', '.join(record['position'] for record in playable)]
        for record, edit, original in zip(playable,recipe['edits'],source):
            record.update(decision=disposition,imprint=recipe['id'],face=edit['face'],sourceKind=original['face']['kind'],keywordAudit={
                key:edit['face']['kind'] if key in BASE_KEYWORDS or key == edit['face']['kind'] else SOURCE_KEYWORDS[key]
                for key in record['sourceKeywords']
            })
            assert edit['slot'] == record['slot'] and edit['face']['kind'] == original['face']['kind']

    removed_recoil=[entry for item_id,entry in archived.items() if item_id in recoil_ids]
    removed_self_kill=[entry for item_id,entry in archived.items() if item_id in self_kill_ids]
    return balanced, removed_recoil, removed_self_kill, balance_by_id


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=Path, help='Local directory containing Items.md and Characters.md')
    args = parser.parse_args()
    imprints,equipment,audit,coverage,retired = build(args.reference)
    imprints, removed_pain, removed_self_kill, budget_audit = tune_imprints(imprints,audit,coverage)
    for name,records in [('imprints',imprints),('equipment',equipment)]:
        data = '\n'.join('  '+json.dumps(record, ensure_ascii=True) for record in records)
        (ROOT/'src'/f'{name}.json').write_text('[\n'+',\n'.join(data.splitlines())+'\n]\n',encoding='utf-8')
    with (ROOT/'catalogue-audit.csv').open('w',encoding='utf-8',newline='') as output:
        writer = csv.writer(output)
        writer.writerow(['reference','line','prototype_id','decision','adaptation'])
        writer.writerows(audit)
    for hero in coverage:
        for record in hero['slots']:
            del record['sourceFace']
    for filename,records in [('imprint-coverage.json',coverage),('source-healing.json',retired),('retired-pain-imprints.json',removed_pain),('retired-self-kill-imprints.json',removed_self_kill),('imprint-budgets.json',budget_audit)]:
        (ROOT/'catalogue'/filename).write_text(json.dumps(records,ensure_ascii=True,indent=2)+'\n',encoding='utf-8')
    outside=[item_id for item_id,score in budget_audit.items()
        if abs(score['value']-score['target']) > MODEL['maximumBudgetDeviation']]
    print(f'{len(removed_pain)} Pain or self-damage recipes archived; {len(removed_self_kill)} Death or Guilt recipes archived')
    print(f'{len(outside)} recipes outside the slot budget tolerance')
    print(f'{len(imprints)} imprints, {len(equipment)} equipment definitions, {sum(r[3]=="excluded" for r in audit)} exclusions')
