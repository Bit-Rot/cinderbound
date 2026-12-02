"""Compile exact hero-side mechanics from a local Slice & Dice reference.

Java definitions determine the slots and mechanics. The independent character
and face tables are cross-checked before any catalogue output is written.
"""
import json
import re
from collections import defaultdict

SLOTS = ('left', 'middle', 'top', 'bottom', 'right', 'rightmost')
BANDS = (('rare', (0, 1)), ('uncommon', (2, 3)), ('common', (4, 5)))
BLOCKED = {
    'heal': 'Heal', 'healAndShield': 'Heal and Shield', 'revive': 'Revive',
    'selfDamage': 'Direct self-damage', 'selfHeal': 'Self Heal', 'regen': 'Regen',
    'leech': 'Leech', 'reborn': 'Reborn', 'pain': 'Pain', 'death': 'Death', 'guilt': 'Guilt',
}
TARGETS = {
    'damage': 'enemy', 'shield': 'ally', 'blank': 'none', 'mana': 'untargeted',
    'reroll': 'untargeted', 'recharge': 'other ally', 'dodge': 'self',
    'stun': 'enemy with HP at most user HP', 'kill': 'enemy at or below pip HP',
    'undying': 'ally', 'redirect': 'enemy', 'grant': 'ally', 'heal': 'ally',
    'healAndShield': 'ally', 'revive': 'untargeted', 'selfDamage': 'self',
}
ACTION_IDS = {
    'damage': 'hit', 'shield': 'block', 'mana': 'charge', 'recharge': 'refresh',
    'redirect': 'taunt', 'blank': 'blank', 'reroll': 'reroll', 'grant': 'grant',
    'kill': 'kill', 'dodge': 'dodge', 'undying': 'undying', 'stun': 'stun', 'keyword': 'keyword',
}
NAMED_TEMPLATES = {'dodgeCantrip':'dodge', 'dodge':'dodge', 'undying':'undying',
                   'stun':'stun', 'headshot':'kill', 'redirect':'redirect'}


def cells(line):
    return [cell.strip() for cell in line.strip().strip('|').split('|')]


def arguments(text, start):
    """Split one balanced Java argument list, ignoring commas inside calls."""
    depth = 0
    begin = start
    parts = []
    for index in range(start, len(text)):
        char = text[index]
        if char == '(':
            depth += 1
        elif char == ')':
            if depth == 0:
                return [*parts, text[begin:index].strip()]
            depth -= 1
        elif char == ',' and depth == 0:
            parts.append(text[begin:index].strip())
            begin = index + 1
    raise ValueError('Unclosed Java argument list')


def read_hero_slots(root):
    content = root / 'src/com/tann/dice/gameplay/content/ent/type'
    twin = (content / 'lib/HeroTypeUtils.java').read_text(encoding='utf8')
    twin_sides = re.search(r'makeTwinSides\(\)\s*\{\s*return new EntSide\[\]\{([^}]+)}', twin)[1]
    heroes = {}
    for file in sorted((content / 'blob/heroblobs').glob('HeroTypeBlob*.java')):
        text = file.read_text(encoding='utf8')
        names = list(re.finditer(r'\.name\("([^"]+)"\)', text))
        for index, match in enumerate(names):
            name = match[1]
            if name == 'Tw1n':
                continue
            end = names[index+1].start() if index+1 < len(names) else len(text)
            sides = re.search(r'\.sides\(', text[match.end():end])
            assert sides, (file, name)
            start = match.end() + sides.end()
            authored = arguments(text, start)
            if authored == ['HeroTypeUtils.makeTwinSides()']:
                authored = arguments(twin_sides+')', 0)
            # ETBill puts an authored third argument in Right when only three are supplied.
            positions = (0,1,4) if len(authored) == 3 else range(len(authored))
            padded = [None] * len(SLOTS)
            for slot, expr in zip(positions, authored):
                padded[slot] = expr
            assert name not in heroes
            heroes[name] = (file.name, text.count('\n',0,match.start())+1, padded)
    return heroes


def read_templates(root):
    file = root / 'src/com/tann/dice/gameplay/content/ent/die/side/blob/ESB.java'
    text = file.read_text(encoding='utf8')
    return {match[1]: (match[2], text.count('\n',0,match.start())+1)
            for match in re.finditer(r'public static final (?:EnSiBi|EntSide) (\w+)\s*=\s*([^;]+);',text)}


def source_slot(expr, templates):
    if expr is None:
        return dict(template=None, authored=False, action='blank', targeting='none',
                    sourcePips=None, sourceKeywords=[], grants=[])
    match = re.fullmatch(r'ESB\.(\w+)(?:\.val\((-?\d+)\))?(?:\.withKeyword\(Keyword\.(\w+)\))?',expr)
    assert match, expr
    template, override, extra = match.groups()
    body, template_line = templates[template]
    keywords = re.findall(r'\bKeyword\.(\w+)',body)
    if extra:
        assert template in ('justTargetEnemyPips','justTargetAllyPips')
        keywords.append(extra)
    grants = []
    pips = int(override) if override is not None else None
    if template in ('blank','blankStasis','blankUnset'):
        action = 'blank'
    elif template.startswith('justTarget'):
        action = 'keyword'
    elif body.startswith('makeAddKeywordSide('):
        action = 'grant'
        grants, keywords = keywords, []
    elif template == 'manaDouble':
        action = 'mana'
        keywords.append('charged')  # EffBill.doubleMana()
    elif template in NAMED_TEMPLATES:
        action = NAMED_TEMPLATES[template]
        if action == 'stun':
            assert 'LessOrEqualHpThanMe' in body
        if action == 'kill':
            assert 'OrLessHp' in body
    elif '.type(EffType.Damage,' in body:
        action = 'damage'
    else:
        methods = {'damage':'damage', 'shield':'shield', 'mana':'mana', 'heal':'heal',
                   'healAndShield':'healAndShield', 'resurrect':'revive', 'recharge':'recharge', 'reroll':'reroll'}
        actions = {methods[m] for m in re.findall(r'\.(\w+)\(',body) if m in methods}
        assert len(actions) == 1, (template, body, actions)
        action = actions.pop()
        if action == 'damage' and '.self()' in body:
            action = 'selfDamage'
    if pips is None and action not in ('blank','grant','dodge','stun','undying','recharge'):
        # All currently used pip-bearing sides explicitly set their pips in the hero definitions.
        raise ValueError(f'Missing authored pips on {expr}')
    targeting = ('enemy' if 'Enemy' in template else 'ally') if action == 'keyword' else TARGETS[action]
    if 'TargetingType.ALL' in body:
        targeting = 'everyone'
    elif '.group()' in body:
        targeting = 'all enemies' if targeting == 'enemy' else 'all allies'
    return dict(template=template,templateLine=template_line,authored=True,action=action,targeting=targeting,
                sourcePips=pips,sourceKeywords=sorted(keywords),grants=sorted(grants))


def notes_slot(text):
    """Read the human-authored report without consulting the Java template parser."""
    text = text.lower()
    keywords = sorted(word for bracket in re.findall(r'\{([^}]+)\}',text)
                      for word in re.findall(r'[a-z]+',bracket))
    base = re.sub(r'\{[^}]*\}','',text).strip()
    amounts = re.findall(r'\b\d+\b',text)
    pips = int(amounts[0]) if amounts else None
    targeting = None
    if base.startswith('blank'):
        action = 'blank'
    elif 'self-damage' in base:
        action = 'selfDamage'
    elif 'damage' in base and 'redirect' not in base and not base.startswith('dodge'):
        action = 'damage'
    elif base.startswith('shield'):
        action = 'shield'
    elif base.startswith('heal and shield'):
        action = 'healAndShield'
    elif base.startswith('heal'):
        action = 'heal'
    elif base.startswith('revive'):
        action = 'revive'
        pips = 1 if pips is None else pips
    elif base.startswith('doubles stored mana'):
        action = 'mana'
        keywords = ['charged']
    elif base.startswith('+') and 'mana' in base:
        action = 'mana'
    elif base.startswith('gain') and 'reroll' in base:
        action = 'reroll'
    elif base.startswith('recharge'):
        action = 'recharge'
    elif base.startswith('dodge'):
        action = 'dodge'
    elif base.startswith('stun'):
        action = 'stun'
    elif base.startswith('kill'):
        action = 'kill'
    elif base.startswith('redirect'):
        action = 'redirect'
    elif base.startswith('give a hero undying'):
        action = 'undying'
    elif base.startswith('give a hero keyword'):
        action = 'grant'
    elif base.startswith('target enemy:'):
        action, targeting = 'keyword','enemy'
    elif base.startswith('target ally:'):
        action, targeting = 'keyword','ally'
    else:
        raise ValueError(f'Unrecognized analysis side: {text}')
    if 'to all heroes and monsters' in base:
        targeting = 'everyone'
    elif 'to all enemies' in base:
        targeting = 'all enemies'
    elif 'to all heroes' in base:
        targeting = 'all allies'
    grants = keywords if action == 'grant' else []
    return (action,targeting or TARGETS.get(action),pips,[] if grants else keywords,grants)


def analysis_rows(path):
    rows = {}
    tier = None
    for line, text in enumerate(path.read_text(encoding='utf-8-sig').splitlines(), 1):
        if text.startswith('## Extras'):
            break
        heading = re.fullmatch(r'### \w+ tier (\d+)', text)
        if heading:
            tier = int(heading[1])
        if not text.startswith('| **'):
            continue
        row = cells(text)
        if len(row) >= 9 and row[1].isdigit():
            assert tier in (1, 2, 3), (line, tier)
            rows[row[0].strip('*')] = (line,tier,row[2:8])
    return rows


def face_table(path):
    result = {}
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        if not line.startswith('| \x60'):
            continue
        row = cells(line)
        if len(row) != 8:
            continue
        name = row[0].strip('\x60')
        keywords = sorted(re.findall(r'[A-Za-z]+',row[2])) if row[2] != '-' and not row[2].startswith('(') else []
        pips = [int(pip) for pip in re.findall(r'\d+',row[4])]
        result[name] = (keywords,pips)
    return result


def verified_inventory(reference, source):
    heroes = read_hero_slots(source)
    templates = read_templates(source)
    notes = analysis_rows(reference/'Characters.md')
    checks = face_table(reference/'DiceFaces.md')
    assert len(heroes) == 128 and set(heroes) == set(notes), (set(heroes)-set(notes),set(notes)-set(heroes))
    inventory = []
    discrepancies = []
    for hero,(note_line,tier,note_slots) in notes.items():
        file, line, authored = heroes[hero]
        slots = []
        for index,(expr,note) in enumerate(zip(authored,note_slots)):
            slot = source_slot(expr, templates)
            record = dict(slot=index,position=SLOTS[index],**slot)
            actual = (slot['action'], slot['targeting'], slot['sourcePips'],
                      sorted(k.lower() for k in slot['sourceKeywords']),sorted(k.lower() for k in slot['grants']))
            expected = notes_slot(note)
            if actual != expected:
                discrepancies.append((hero,SLOTS[index],'Characters.md',actual,expected))
            name = slot['template']
            if name:
                name += f".withKeyword({slot['sourceKeywords'][0]})" if slot['action'] == 'keyword' else ''
                keywords, pips = checks[name]
                if sorted(slot['sourceKeywords']+slot['grants']) != keywords or (
                        slot['sourcePips'] is not None and slot['sourcePips'] not in pips):
                    discrepancies.append((hero,SLOTS[index],'DiceFaces.md',name,keywords,pips))
            slots.append(record)
        blockers = [dict(slot=slot['slot'], effects=effects) for slot in slots if (effects := exclusion(slot))]
        inventory.append(dict(hero=hero,tier=tier,line=note_line,sourceFile=file,sourceLine=line,
                              balanceExclusions=blockers,slots=slots))
    if discrepancies:
        raise ValueError('Resolve source discrepancies before generating imprints:\n'
                         + '\n'.join(map(str,discrepancies)))
    return inventory


def exclusion(record):
    terms = [record['action'],*record['sourceKeywords'],*record['grants']]
    return [BLOCKED[key] for key in terms if key in BLOCKED]


def runtime_face(record, keywords):
    kind = ACTION_IDS[record['action']]
    tags = []
    property_name = 'effects' if kind == 'keyword' else 'grants'
    payload = record['sourceKeywords'] if kind == 'keyword' else record['grants']
    if kind != 'keyword':
        tags = [keywords[key.lower()] for key in record['sourceKeywords']]
    if record['targeting'] in ('all allies','all enemies','everyone'):
        tags.append('group')
    if record['targeting'] == 'everyone':
        tags.append('everyone')
    face = dict(kind=kind,pips=record['sourcePips'] if record['sourcePips'] is not None else 0)
    if tags:
        face['tags'] = sorted(tags)
    if payload:
        face[property_name] = sorted(keywords[key.lower()] for key in payload)
    if kind == 'keyword':
        face['target'] = record['targeting']
    return face


def catalogue(inventory, keywords, old_coverage, previous, name_for):
    previous_by_chunk = {}
    for hero in old_coverage:
        groups = defaultdict(list)
        for slot in hero['slots']:
            if 'imprint' in slot:
                groups[slot['imprint']].append(slot['slot'])
        for imprint, positions in groups.items():
            previous_by_chunk[hero['hero'], tuple(positions)] = imprint
    reserved = {entry['name'] for entry in previous.values()}
    previous = dict(previous)
    archived = []
    buckets = {}
    for hero in inventory:
        for rarity,positions in BANDS:
            records = [hero['slots'][slot] for slot in positions]
            blockers = {r['position']:exclusion(r) for r in records if exclusion(r)}
            mapped = [r for r in records if r['authored'] and r['template'] != 'blankUnset']
            active = any(r['action'] != 'blank' or r['sourceKeywords'] for r in mapped)
            if blockers or not active:
                reason = 'excluded' if blockers else 'blank-only' if mapped else 'unset or padding'
                archived.append(dict(hero=hero['hero'],rarity=rarity,reason=reason,blockers=blockers,slots=records))
                for r in records:
                    r.update(rarity=rarity,decision=reason)
                continue
            edits = [dict(slot=r['slot'],face=runtime_face(r,keywords)) for r in mapped]
            fingerprint = json.dumps([rarity,edits],sort_keys=True)
            buckets.setdefault(fingerprint,[]).append((hero,rarity,records,mapped,edits))
    imprints, mapping, audit = [], [], []
    for bucket in buckets.values():
        hero,rarity,_,mapped,edits = bucket[0]
        matches = [previous_by_chunk.get((h['hero'],tuple(r['slot'] for r in live))) for h,_,_,live,_ in bucket]
        old = next((previous.pop(i) for i in matches if i in previous),None)
        key = re.sub(r'[^a-z0-9]+','-',hero['hero'].lower()).strip('-')
        if old:
            imprint_id,name = old['id'],old['name']
        else:
            imprint_id = f'imprint-{key}-{rarity}'
            # The ID follows the source pair. Display names remain original to Cinderbound.
            name = next(name_for(i,'imprint') for i in range(540) if name_for(i,'imprint') not in reserved)
            reserved.add(name)
        imprints.append(dict(id=imprint_id,name=name,rarity=rarity,edits=edits))
        entry = dict(id=imprint_id,name=name,rarity=rarity,sources=[])
        for index,(h,_,records,live,_) in enumerate(bucket):
            entry['sources'].append(dict(hero=h['hero'],file=h['sourceFile'],line=h['sourceLine'],slots=live))
            decision = 'adapted' if index == 0 else 'shared'
            audit.append(['Characters.md',h['line'],imprint_id,decision,', '.join(r['position'] for r in live)])
            for r in records:
                r.update(rarity=rarity, decision=decision if r in live else 'unset or padding')
                if r in live:
                    r['imprint'] = imprint_id
        mapping.append(entry)
    lookup = {h['hero']:h['line'] for h in inventory}
    for entry in archived:
        audit.append(['Characters.md',lookup[entry['hero']],'','excluded',
                      f"{entry['rarity']} pair: {entry['reason']}"])
    return imprints,mapping,archived,audit


def describe(slot):
    parts = [slot['action'].replace('keyword','keyword-only'),slot['targeting']]
    if slot['sourcePips'] is not None:
        parts.append(f"{slot['sourcePips']} pip" + ('s' if slot['sourcePips'] != 1 else ''))
    if slot['sourceKeywords']:
        parts.append(', '.join(slot['sourceKeywords']))
    if slot['grants']:
        parts.append('grants '+', '.join(slot['grants']))
    template = slot['template'] or 'padding'
    return f"{slot['position'].title()} · \x60{template}\x60 · " + ' · '.join(parts)


def mapping_markdown(mapping, archived):
    lines = [
        '# Imprint to character kit mapping','',
        'Printed values come from the Slice & Dice hero and side definitions. Each row was checked against the local analysis tables.',
        'The character coverage file records the source file and line for all 768 slots, including every excluded pair.','',
        '| Imprint | Rarity | Source kit | Verified faces |','| --- | --- | --- | --- |',
    ]
    for entry in mapping:
        for source in entry['sources']:
            faces = '<br>'.join(describe(slot) for slot in source['slots'])
            lines.append(f"| {entry['name']} (\x60{entry['id']}\x60) | {entry['rarity'].title()} | {source['hero']} | {faces} |")
    lines.extend(['','## Excluded and unmapped pairs','','| Character | Pair | Reason | Source faces |','| --- | --- | --- | --- |'])
    for row in archived:
        reason = '; '.join(f"{slot.title()}: {', '.join(effects)}" for slot,effects in row['blockers'].items()) or row['reason']
        faces = '<br>'.join(describe(slot) for slot in row['slots'])
        lines.append(f"| {row['hero']} | {row['rarity'].title()} | {reason} | {faces} |")
    return '\n'.join(lines)+'\n'
