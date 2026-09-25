from pathlib import Path
import json
import re
import sys
from collections import Counter

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).parent
BLOCKS = {i: json.loads((ROOT / 'sources' / f'batch-{i}.json').read_text(encoding='utf-8')) for i in range(1, 8)}

def ledger(batch, start, end=100000):
    result = {}
    headers = []
    for block in BLOCKS[batch]:
        if not start <= block['block'] <= end:
            continue
        for line in block['text'].splitlines():
            if not line.startswith('|'):
                continue
            fields = [p.strip().replace('\\|', '|') for p in re.split(r'(?<!\\)\|', line)[1:-1]]
            if fields and fields[0] == 'Cell':
                headers = fields
            elif headers and fields and re.fullmatch(r'[A-Z]+\d+', fields[0]):
                if len(fields) != len(headers):
                    raise ValueError((batch, block['block'], len(fields), len(headers)))
                row = dict(zip(headers, fields))
                result[fields[0]] = {'raw': row['Raw Value / Formula'], 'cached': row['Cached Value'],
                                      'type': row['Value Type'], 'block': block['block'], 'batch': batch}
    return result

sheets = {
    'Tokenomics Summary': ledger(1, 161, 557),
    'PIVOT Table - AI Tokenomics': ledger(1, 760, 809),
    'AI Models Competitive Research': ledger(2, 335, 569),
    'AI Source Model Cost Data Colle': ledger(2, 1169, 1563),
    'Cost Analysis': ledger(4, 3251),
    'Infra TCO': ledger(5, 615),
    'Calculation - AI Source Model': ledger(6, 34, 275),
    'Calculation - AI Tokenomics Sum': ledger(6, 559, 872),
}
(ROOT / 'source-cells.json').write_text(json.dumps(sheets, ensure_ascii=False, indent=2), encoding='utf-8')

def raw(sheet, cell):
    return sheets[sheet].get(cell, {}).get('raw')

def val(sheet, cell):
    text = sheets[sheet].get(cell, {}).get('cached')
    try:
        return float(text)
    except (TypeError, ValueError):
        return text

duplicate_checks = {}
for name, batch3 in [('AI Models Competitive Research', ledger(3, 320, 554)),
                     ('AI Source Model Cost Data Colle', ledger(3, 1153, 1547))]:
    first = sheets[name]
    differing = [c for c in first.keys() | batch3.keys()
                 if {k: first.get(c, {}).get(k) for k in ['raw', 'cached', 'type']} !=
                    {k: batch3.get(c, {}).get(k) for k in ['raw', 'cached', 'type']}]
    duplicate_checks[name] = {'batch2_cells': len(first), 'batch3_cells': len(batch3), 'differing_cells': differing}

master_models = {raw('AI Source Model Cost Data Colle', f'C{r}').strip() for r in range(10, 44)}
cost_models = {raw('Cost Analysis', f'E{r}').strip() for r in range(21, 234)}
summary = sheets['Tokenomics Summary']
comparisons = []
pivot = {raw('PIVOT Table - AI Tokenomics', f'A{r}').strip(): r for r in range(7, 16)}
for row in range(84, 93):
    name = raw('Tokenomics Summary', f'C{row}').strip()
    prow = pivot[name]
    a = [val('Tokenomics Summary', f'{col}{row}') for col in 'GHI']
    b = [val('PIVOT Table - AI Tokenomics', f'{col}{prow}') for col in 'BCD']
    comparisons.append({'deployment': name, 'summary': a, 'pivot': b,
                        'matches': all(abs(x-y) < 0.00001 for x, y in zip(a, b))})

findings = {
    'coverage': {name: {'cells': len(cells), 'formulas': sum(c['raw'].startswith('=') for c in cells.values())} for name, cells in sheets.items()},
    'batch_2_3_duplicate_checks': duplicate_checks,
    'cost_records': 213,
    'cost_records_by_usecase': dict(Counter(raw('Cost Analysis', f'B{r}') for r in range(21, 234))),
    'master_model_count': len(master_models),
    'cost_detail_unique_models': len(cost_models),
    'detail_model_names_not_exactly_in_master': sorted(cost_models-master_models),
    'tco_summary_pivot_comparison': comparisons,
    'key_cells': {name: {cell: sheets[name].get(cell) for cell in cells} for name, cells in {
        'Tokenomics Summary': ['C6','C7','C8','D6','D7','D8','E6','E7','E8','G58','H51','I51'],
        'Infra TCO': ['Q54','R54','S54','AB51','H43','H51','H60','F14','F20','J44','J46','M63'],
        'Calculation - AI Tokenomics Sum': ['D45','D47','D31','C18','C19','C20','C21','F9'],
        'Calculation - AI Source Model': ['F13'],
    }.items()},
    'missing_potential_delivery_sections': {'dashboard_blueprint_present': any('document_type: dashboard_blueprint' in b['text'] for blocks in BLOCKS.values() for b in blocks),
                                           'final_conversion_validation_present': any('document_type: conversion_validation' in b['text'] for blocks in BLOCKS.values() for b in blocks)}
}
(ROOT / 'source-review.json').write_text(json.dumps(findings, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(findings, ensure_ascii=False, indent=2))
