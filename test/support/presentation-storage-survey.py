"""승인한 기준선의 저장 루트 합집합을 측정하며 파일을 삭제하거나 링크를 따라가지 않습니다."""
from pathlib import Path
from datetime import datetime, timezone
import os
import stat
import json
import shutil
import sys
import uuid

root = Path.cwd()
baseline = root/'docs/operations/customer-presentation-scenarios/implementation-20261016/storage-baseline.json'
configured = [Path(x['root']) for x in json.loads(baseline.read_text(encoding='utf-8'))['roots']]
configured.append(Path('C:/Users/aquap/Desktop/AI Cost Dashboard/output'))
roots = []
for p in sorted(configured, key=lambda p: len(p.parts)):
    if not any(p == other or other in p.parents for other in roots):
        roots.append(p)
seen, links, results = set(), [], []
for p in roots:
    total, stack = 0, [p]
    while stack:
        item = stack.pop()
        system_item = Path('\\\\?\\' + str(item.absolute())) if os.name == 'nt' and not str(item).startswith('\\\\?\\') else item
        try:
            info = system_item.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode):
            links.append(str(item))
            continue
        if stat.S_ISDIR(info.st_mode):
            with os.scandir(system_item) as entries:
                stack.extend(Path(e.path) for e in entries)
        else:
            key = (info.st_dev, info.st_ino)
            if key not in seen:
                total += info.st_size
                seen.add(key)
    results.append(dict(root=str(p), bytes=total))
total = sum(x['bytes'] for x in results)
reservation, additional = 1024**3, int(sys.argv[1]) if len(sys.argv)>1 else 0
free = shutil.disk_usage(root).free
value = dict(format='presentation-union-storage/1', measuredAt=datetime.now(timezone.utc).isoformat(), roots=results, totalBytes=total, reservationBytes=reservation, additionalBytes=additional, maximumBytes=120_000_000_000, freeBytes=free, minimumFreeBytes=16*1024**3, linksNotFollowed=links, canStart=total+reservation+additional<=120_000_000_000 and free-additional>=16*1024**3)
output=root/'docs/operations/customer-presentation-scenarios/verification-20261016'/('storage-union-'+str(uuid.uuid4())+'.json')
output.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(output=str(output),totalBytes=total,reservationBytes=reservation,additionalBytes=additional,freeBytes=free,canStart=value['canStart']),ensure_ascii=True))
sys.exit(0 if value['canStart'] else 1)
