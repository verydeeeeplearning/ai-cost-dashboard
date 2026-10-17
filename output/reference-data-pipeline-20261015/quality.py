from pathlib import Path
import contextlib, io, json, os, runpy, sys, uuid, hashlib

root = Path(__file__).resolve().parents[2]
saved = sys.argv[:]
try:
    sys.argv = ['run.py', 'measure']
    with contextlib.redirect_stdout(io.StringIO()):
        inherited = runpy.run_path(str(root/'output/enterprise-decision-implementation-20261010/run.py'))
finally:
    sys.argv = saved
g = inherited['g']
g.run_id = os.environ.get('REFERENCE_PIPELINE_QA_ID') or str(uuid.uuid4())
g.report = root/'output/reference-data-pipeline-20261015/quality'/g.run_id
g.roots.append(root/'output/reference-data-pipeline-20261015')
g.roots.append(root/'docs/operations/reference-data-pipeline-20261015')
g.report.mkdir(parents=True, exist_ok=True)
name, *args = sys.argv[1:]
env = {'DATABASE_URL':'','DATABASE_URL_UNPOOLED':'','CLERK_SECRET_KEY':'','NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY':'','VERCEL_OIDC_TOKEN':''}
if name == 'coverage':
    args = ['test:coverage','--maxWorkers=2','--reporter=default','--reporter=json', '--outputFile='+str(g.report/'vitest.json'),'--coverage.reportsDirectory='+str(g.report/'coverage')]
if name == 'build':
    args=['build','--webpack']
    env.update(NEXT_DIST_DIR='.data/enterprise-test-runs/'+g.run_id+'/build', NODE_ENV='production', NEXT_PUBLIC_CATALOG_MODE='bundled')
if name == 'focus':
    owned=json.loads((root/'docs/operations/reference-data-pipeline-20261015/owned-files.json').read_text(encoding='utf-8'))
    files=[path for path in owned if path.startswith('test/') and '.test.' in path]
    files += ['test/integration/http/ingestion-cron.test.ts','test/integration/http/ingestion-cron-groups.test.ts','test/unit/application/platform/ingestion/run-daily-collection.test.ts','test/unit/application/platform/ingestion/fx-ingestion.test.ts','test/integration/http/enterprise/public-economic-references-api.test.ts','test/integration/infrastructure/http-reference-data-repository.test.ts','test/unit/application/use-cases/resolve-current-data-bundle.test.ts','test/unit/support/enterprise-test-storage-byte-count.test.ts']
    args=['exec','vitest','run',*files,'--maxWorkers=2','--reporter=default','--reporter=json','--outputFile='+str(g.report/'vitest.json')]
if name == 'db':
    drift = root/'node_modules/.cache/drizzle-drift'
    if drift.exists() or not drift.resolve().is_relative_to(root.resolve()):
        raise RuntimeError('기존 drift 폴더와 workspace 밖의 경로는 변경하지 않습니다.')
    g.roots.append(drift)
if name == 'static':
    env['NEXT_DIST_DIR'] = os.environ['REFERENCE_PIPELINE_BUILD_DIR']
if name == 'platform':
    args = ['test:e2e:platform','--output='+str(g.report/'platform')]
settings = [(root/path,(root/path).read_bytes()) for path in ['tsconfig.json','next-env.d.ts']] if name=='build' else []
for path,data in settings: (g.report/(path.name+'.before')).write_bytes(data)
print(json.dumps({'qualityRunId':g.run_id,'name':name,'output':str(g.report)},ensure_ascii=False), flush=True)
freeze=root/'output/reference-data-pipeline-20261015/source-freeze.json'
expected={}
owned=set(json.loads((root/'docs/operations/reference-data-pipeline-20261015/owned-files.json').read_text(encoding='utf-8')))
if freeze.exists():
    expected=json.loads(freeze.read_text(encoding='utf-8'))['files']
    changed=[p for p,h in expected.items() if not (root/p).is_file() or hashlib.sha256((root/p).read_bytes()).hexdigest()!=h]
    (g.report/'source-before.json').write_text(json.dumps({'changed':changed,'pipelineChanged':[p for p in changed if p in owned],'otherChanged':[p for p in changed if p not in owned]},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    if any(p in owned for p in changed): raise RuntimeError('검사 전 파이프라인 소스 변경: '+str(changed))
try:
    code=g.execute(name,args,1024**3,env)
finally:
    for path,data in settings:
        (g.report/(path.name+'.generated')).write_bytes(path.read_bytes())
        path.write_bytes(data)
    if expected:
        changed=[p for p,h in expected.items() if not (root/p).is_file() or hashlib.sha256((root/p).read_bytes()).hexdigest()!=h]
        (g.report/'source-check.json').write_text(json.dumps({'changed':changed,'unchanged':not changed,'pipelineUnchanged':not any(p in owned for p in changed),'otherChanged':[p for p in changed if p not in owned]},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
raise SystemExit(code)
