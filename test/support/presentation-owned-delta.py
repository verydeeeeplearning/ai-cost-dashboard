"""선행 dirty를 함께 커밋하지 않고 소유 preimage와 새 파일의 검토용 delta를 보존합니다."""
from pathlib import Path
from datetime import datetime,timezone
import json,hashlib,difflib,uuid
root=Path.cwd();base=root/'docs/operations/customer-presentation-scenarios/verification-20261016'
baseline=json.loads((root/'docs/operations/customer-presentation-scenarios/implementation-20261016/baseline.json').read_text(encoding='utf-8'))['sourceSha256']
def repo_path(value):
 p=Path(value)
 return str(p.relative_to(root) if p.is_absolute() else p).replace('\\','/')
preimages=[{**r,'path':repo_path(r['path'])} for r in json.loads((base/'before-ui/manifest.json').read_text(encoding='utf-8'))['files']]
known={r['path'] for r in preimages}
for manifest in sorted(base.glob('bf-source-*/manifest.json')):
 for row in json.loads(manifest.read_text(encoding='utf-8'))['files']:
  rel=repo_path(row['path'])
  if rel not in known:
   preimages.append({**row,'path':rel});known.add(rel)
checkpoint_path=root/'docs/operations/customer-presentation-scenarios/implementation-20261016/source-checkpoint-26.json'
if not checkpoint_path.is_file():checkpoint_path=checkpoint_path.with_name('source-checkpoint-25.json')
checkpoint=json.loads(checkpoint_path.read_text(encoding='utf-8'))
output=base/('owned-delta-'+str(uuid.uuid4()));output.mkdir()
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
eligible=lambda p:p.startswith(('src/','test/','scripts/','drizzle/')) or p in ['.prettierignore','.gitattributes']
paths={r['path'].replace('\\','/') for r in checkpoint['sourceFiles'] if eligible(r['path'].replace('\\','/'))}
paths.update(str(p.relative_to(root)).replace('\\','/') for stem in ['presentation-*.mjs','presentation-*.py','verify-presentation-*.py'] for p in (root/'test/support').glob(stem))
paths.update(['drizzle/0088_current_decision_model_source_artifact.sql','drizzle/meta/0088_snapshot.json'])
preimage_paths=set();rows=[];existing=[];new=[];missing=[]
def lines(path):return path.read_text(encoding='utf-8-sig').splitlines(keepends=True)
for r in preimages:
 rel=r['path'].replace('\\','/');p=root/rel;q=root/r['backup'];preimage_paths.add(rel)
 if not q.exists():q=base/'before-ui'/r['backup']
 if not p.exists() or not q.exists():missing.append(rel);continue
 assert digest(q)==r['sha256']
 if digest(p)==digest(q):continue
 try:existing.extend(difflib.unified_diff(lines(q),lines(p),fromfile='a/'+rel,tofile='b/'+rel))
 except UnicodeDecodeError:missing.append('binary:'+rel)
 rows.append(dict(path=rel,preimage=r['backup'],preimageSha256=digest(q),sha256=digest(p),initialBaselineMatches=baseline.get(rel)==digest(q)))
for rel in sorted(paths):
 p=root/rel
 if not p.exists():missing.append(rel);continue
 if rel not in baseline:
  try:new.extend(difflib.unified_diff([],lines(p),fromfile='/dev/null',tofile='b/'+rel))
  except UnicodeDecodeError:missing.append('binary:'+rel)
  rows.append(dict(path=rel,initiallyAbsent=True,sha256=digest(p)))
unseparated=[dict(path=rel,initialSha256=baseline[rel],sha256=digest(root/rel)) for rel in sorted(paths) if rel in baseline and rel not in preimage_paths and (root/rel).is_file() and digest(root/rel)!=baseline[rel]]
(output/'preimage.patch').write_text(''.join(existing),encoding='utf-8',newline='')
(output/'new-files.patch').write_text(''.join(new),encoding='utf-8',newline='')
(output/'manifest.json').write_text(json.dumps(dict(createdAt=datetime.now(timezone.utc).isoformat(),rows=rows,existingWithoutPreimage=unseparated,missing=missing,note='preimage.patch는 각 파일을 수정하기 전 보존본을 기준으로 합니다. 초기 기준선과 다른 선행 변경을 포함할 수 있는 파일은 initialBaselineMatches와 existingWithoutPreimage로 표시합니다. 작업 트리 전체를 이 patch로 덮어쓰거나 전체 stage하지 않습니다.'),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(output=str(output),preimageOrNewFiles=len(rows),existingWithoutPreimage=len(unseparated),missing=missing),ensure_ascii=False))
