from pathlib import Path
import json
import zipfile
import xml.etree.ElementTree as ET

BASE = Path(r'C:\Users\aquap\Documents')
OUT = Path(__file__).parent / 'sources'
OUT.mkdir(parents=True, exist_ok=True)
NS = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
W = '{' + NS['w'] + '}'

def paragraph_text(element):
    parts = []
    for node in element.iter():
        if node.tag == W + 't':
            parts.append(node.text or '')
        elif node.tag in (W + 'br', W + 'cr'):
            parts.append('\n')
        elif node.tag == W + 'tab':
            parts.append('\t')
    return ''.join(parts)

manifest = []
for batch in range(1, 8):
    path = BASE / ('Batch1.docx' if batch == 1 else f'Batch {batch}.docx')
    with zipfile.ZipFile(path) as archive:
        root = ET.fromstring(archive.read('word/document.xml'))
        blocks = []
        for index, element in enumerate(root.find('w:body', NS), 1):
            if element.tag == W + 'p':
                text = paragraph_text(element)
                if text.strip():
                    blocks.append({'block': index, 'kind': 'paragraph', 'text': text})
            elif element.tag == W + 'tbl':
                rows = []
                for row in element.findall('w:tr', NS):
                    rows.append([paragraph_text(cell) for cell in row.findall('w:tc', NS)])
                blocks.append({'block': index, 'kind': 'table', 'rows': rows,
                               'text': '\n'.join(' | '.join(row) for row in rows)})
        joined = '\n\n'.join(f'[block {b["block"]}]\n{b["text"]}' for b in blocks)
        (OUT / f'batch-{batch}.txt').write_text(joined, encoding='utf-8')
        (OUT / f'batch-{batch}.json').write_text(json.dumps(blocks, ensure_ascii=False, indent=2), encoding='utf-8')
        manifest.append({'batch': batch, 'source': str(path), 'characters': len(joined),
                         'blocks': len(blocks), 'tables': len(root.findall('.//w:tbl', NS)),
                         'images': len([n for n in archive.namelist() if n.startswith('word/media/')]),
                         'embeddings': [n for n in archive.namelist() if n.startswith('word/embeddings/')]})
(OUT / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(manifest, ensure_ascii=True, indent=2))
