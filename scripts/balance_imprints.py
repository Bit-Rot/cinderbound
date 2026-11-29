"""Tune an imprint against its slot budget while keeping action types and keywords."""
import itertools
import json
import math
from pathlib import Path

MODEL = json.loads((Path(__file__).resolve().parents[1] / 'catalogue/face-balance.json').read_text(encoding='utf-8'))


def face_value(face):
    kind, pips, tags = face['kind'], face['pips'], face.get('tags', [])
    if kind == 'blank':
        return 0
    weight, cap = MODEL['kinds'][kind]
    value = weight * min(pips, cap)
    value += sum(MODEL['fixedAdjustments'].get(tag, 0) for tag in tags)
    value += sum(MODEL['perPipAdjustments'].get(tag, 0) * min(pips, 2) for tag in tags
        if tag not in ('poison','weak','mark') or kind in ('hit','poison','weak','mark'))
    if 'echo' in tags:
        value += weight * max(1,pips // 2)
    return max(0,value) * math.prod(MODEL['multipliers'].get(tag,1) for tag in tags)


def tune(edits):
    bonus = MODEL['extraValuePerAdditionalSlot'] * (len(edits) - 1)
    targets = [MODEL['starterSlots'][edit['slot']] * MODEL['imprintMultiplier'] + bonus / len(edits) for edit in edits]
    # A one-face replacement on the blank side still needs to do something.
    budget = max(MODEL['minimumImprintValue'],sum(targets))
    tolerance = MODEL['maximumBudgetDeviation']
    slot_tolerance = MODEL['maximumSlotDeviation']

    def candidates(edit, extra=False):
        face = edit['face']
        cap = MODEL['kinds'][face['kind']][1]
        tags = face.get('tags', [])
        rolls = [tags]
        if extra:
            # Use existing, readable riders when a utility face hits its numerical cap.
            riders = ['cantrip'] if face['kind'] == 'charge' else ['charge']
            if face['kind'] not in ('dodge','block'):
                riders.append('selfBlock')
            if edit['slot']>=4:
                riders.append('once')
            rolls += [sorted([*tags,tag]) for tag in riders if tag not in tags]
        conditional = set(MODEL['fixedAdjustments']).intersection(tags) - {'decay','pierce','retaliate','guardHigh','charge','cleanse'}
        minimum = 0 if face['pips'] == 0 or (extra and conditional) else 1
        for chosen_tags in rolls:
            for pips in range(minimum,cap+1):
                entry = dict(kind=face['kind'],pips=pips)
                if chosen_tags:
                    entry['tags'] = chosen_tags
                yield entry, face_value(entry), int(chosen_tags != tags)

    def preference(picks):
        values = [value for _,value,_ in picks]
        total_error = abs(sum(values)-budget)
        deviations = [abs(value-target) for value,target in zip(values,targets)]
        shape = sum(deviation**2 for deviation in deviations)
        riders = sum(extra for _,_,extra in picks)
        source_distance = sum(abs(face['pips']-edit['face']['pips']) for (face,_,_),edit in zip(picks,edits))
        return (round(max(0,total_error-tolerance),5),
            round(sum(max(0,d-slot_tolerance) for d in deviations),5),
            round(shape + total_error**2 + riders*2,5), riders, source_distance)

    chosen = min(itertools.product(*(candidates(edit) for edit in edits)),key=preference)
    if preference(chosen)[:2]>(0,0):
        chosen = min(itertools.product(*(candidates(edit,True) for edit in edits)),key=preference)
    face_edits = [dict(slot=edit['slot'],face=face) for edit,(face,_,_) in zip(edits,chosen)]
    return face_edits, dict(target=round(budget,2), value=round(sum(value for _,value,_ in chosen),2),
        faces=[round(value,2) for _,value,_ in chosen])
