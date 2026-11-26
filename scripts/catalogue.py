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
SLOT_WORDS = {'left':0,'mid':1,'middle':1,'top':2,'bot':3,'bottom':3,'right':4,'rightmost':5}
JOKES = set("void|bent spoon|bent fork|paper|card|grass|orbit|tin foil hat|name tag|toy sword".split('|'))

def stable(value):
    return int(hashlib.sha256(value.encode()).hexdigest()[:8], 16)

def name_for(index, kind):
    if kind == 'imprint':
        return ADJECTIVES[index % len(ADJECTIVES)] + ' ' + ['Stamp', 'Etching', 'Brand'][index // len(ADJECTIVES)]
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

def keywords(text):
    return list(dict.fromkeys(KEYWORDS[word] for word in re.findall('[a-z]+', text) if word in KEYWORDS))

def source_slots(text):
    return list(dict.fromkeys(SLOT_WORDS[word] for word in re.findall(r'\b(?:left|mid|middle|top|bot|bottom|rightmost|right)\b', text)))

def imprint_face(text):
    text = text.lower().replace('shield', 'block')
    if not text or text in ('-', 'blank') or 'blank (' in text:
        return None
    kind = find_kind(text.split('{')[0], 'boost')
    keys = keywords(' '.join(re.findall(r'\{([^}]+)\}', text)))
    if ' to all ' in text or 'group' in text:
        keys.append('group')
    if 'slash' in text and 'block' in text or 'heal' in text and 'block' in text:
        keys.append('guardHeal' if kind == 'heal' else 'selfBlock')
    amounts = re.findall(r'\b(\d+)\b', text.split('{')[0])
    base = int(amounts[0]) if amounts else 2
    pips = min(4, max(2, (base + 4) // 2))
    if {'cantrip', 'group', 'cleave', 'echo', 'selfBlock'} & set(keys):
        pips = min(pips, 2)
    if kind in ('charge', 'reroll', 'refresh', 'dodge', 'redirect', 'cleanse'):
        pips = min(pips, 2) if kind in ('charge', 'cleanse') else 1
    if kind in ('mark', 'poison', 'weak', 'boost'):
        pips = min(pips, 2)
    if not keys and '{' in text:
        keys = ['fresh']  # Keep a conditional payoff for unsupported source keywords.
    return face(kind, pips, keys[:2])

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
    return [{'op':'spell','spell':spell}], 'charge spell'

def gear_effect(name, text, tier):
    low = text.lower()
    slots = source_slots(low)
    seed = stable(name)
    slot = slots[0] if slots else seed % 6
    kind = find_kind(low)
    keys = keywords(low)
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
    imprints, equipment, audit = [], [], []
    for line_number, line in enumerate((reference / 'Characters.md').read_text(encoding='utf-8-sig').splitlines(),1):
        if line.startswith('## Extras'):
            break
        if not line.startswith('| **'):
            continue
        row = cols(line)
        if len(row) < 9 or row[0] == '**Total**' or not re.fullmatch(r'\d+',row[1]):
            continue
        label = row[0].strip('*')
        index = len(imprints)
        seed = stable(label)
        parsed = [(slot, parsed) for slot,text in enumerate(row[2:8]) if (parsed := imprint_face(text))]
        wanted = 1 + seed % 3
        scored = sorted(parsed, key=lambda pair: (-len(pair[1].get('tags', [])), (seed + pair[0]*37) % 13))
        if not scored:
            scored = [(0, face('block',3,'guardHigh')), (4,face('dodge',1))]
        chosen = scored[:wanted]
        shift = 1 + seed % 5
        if len(chosen) == 1 and seed % 5 == 0:
            chosen.append(((chosen[0][0]+2)%6,face('block',2,'fresh')))
        edits = [dict(slot=(slot+shift)%6,face=entry) for slot,entry in chosen]
        rarity = 'rare' if seed % 12 < 2 else 'uncommon' if seed % 12 < 6 else 'common'
        item_id = f'imprint-{index+1:03d}'
        imprints.append(dict(id=item_id,name=name_for(index,'imprint'),rarity=rarity,edits=edits))
        audit.append(['Characters.md',line_number,item_id,'adapted', 'partial set: '+', '.join(edit['face']['kind'] for edit in edits)])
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
        index = len(equipment)
        item_id = f'gear-{index+1:03d}'
        equipment.append(dict(id=item_id,name=name_for(index,'gear'),effects=effects))
        audit.append(['Items.md',line_number,item_id,'adapted',rule])
    assert len(imprints) == 128, len(imprints)
    assert sum(row[0]=='Items.md' for row in audit) == 470, Counter(row[0] for row in audit)
    return imprints,equipment,audit

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('reference', type=Path, help='Local directory containing Items.md and Characters.md')
    args = parser.parse_args()
    imprints,equipment,audit = build(args.reference)
    for name,records in [('imprints',imprints),('equipment',equipment)]:
        data = '\n'.join('  '+json.dumps(record, ensure_ascii=True) for record in records)
        (ROOT/'src'/f'{name}.json').write_text('[\n'+',\n'.join(data.splitlines())+'\n]\n',encoding='utf-8')
    with (ROOT/'catalogue-audit.csv').open('w',encoding='utf-8',newline='') as output:
        writer = csv.writer(output)
        writer.writerow(['reference','line','prototype_id','decision','adaptation'])
        writer.writerows(audit)
    print(f'{len(imprints)} imprints, {len(equipment)} equipment definitions, {sum(r[3]=="excluded" for r in audit)} exclusions')
