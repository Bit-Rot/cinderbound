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
    value += sum(MODEL['perPipAdjustments'].get(tag, 0) * pips for tag in tags)
    if kind == 'grant':
        return sum(MODEL['grantValues'][tag] for tag in tags)
    return max(0,value) * math.prod(MODEL['multipliers'].get(tag,1) for tag in tags)


def tune(edits):
    bonus = MODEL['extraValuePerAdditionalSlot'] * (len(edits) - 1)
    targets = [MODEL['starterSlots'][edit['slot']] * MODEL['imprintMultiplier'] + bonus / len(edits) for edit in edits]
    # A one-face replacement on the blank side still needs to do something.
    budget = max(MODEL['minimumImprintValue'],sum(targets))
    tolerance = MODEL['maximumBudgetDeviation']
    slot_tolerance = MODEL['maximumSlotDeviation']

    def candidates(edit):
        face = edit['face']
        kind = face['kind']
        if kind == 'blank':
            yield face, 0
            return
        weight, cap = MODEL['kinds'][kind]
        fixed = kind in ('grant','stun','undying','dodge','refresh') or kind == 'charge' and 'charged' in face.get('tags',[]) and face['pips'] == 0
        for pips in [face['pips']] if fixed else range(0 if face['pips']==0 else 1,cap+1):
            fitted = {**face,'pips':pips}
            yield fitted, face_value(fitted)

    def preference(picks):
        values = [value for _,value in picks]
        total_error = abs(sum(values)-budget)
        deviations = [abs(value-target) for value,target in zip(values,targets)]
        shape = sum(deviation**2 for deviation in deviations)
        source_distance = sum(abs(face['pips']-edit['face']['pips']) for (face,_),edit in zip(picks,edits))
        return (round(sum(max(0,d-slot_tolerance) for d in deviations),5),
            round(max(0,total_error-tolerance),5),
            round(shape + total_error**2,5), source_distance)

    chosen = min(itertools.product(*(candidates(edit) for edit in edits)),key=preference)
    face_edits = [dict(slot=edit['slot'],face=face) for edit,(face,_) in zip(edits,chosen)]
    total = sum(value for _,value in chosen)
    audit = dict(target=round(budget,2), value=round(total,2), faces=[round(value,2) for _,value in chosen])
    if abs(total-budget)>tolerance or any(abs(value-target)>slot_tolerance for (_,value),target in zip(chosen,targets)):
        audit['exception'] = 'Preserves source actions and keywords within their supported pip ranges'
    return face_edits, audit
