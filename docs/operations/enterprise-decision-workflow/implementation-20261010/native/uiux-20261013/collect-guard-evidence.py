"""실제 UI 실행·최종 품질 수신증의 저장 전후 조건을 모읍니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
paths = list(HERE.glob('run-*/*-result.json'))
wrappers = []
for wrapper in HERE.glob('quality-*/result.json'):
    value = json.loads(wrapper.read_text(encoding='utf-8'))
    wrappers.append({'path':wrapper.relative_to(ROOT).as_posix(), **value})
    for directory in value.get('adapterOutput', []):
        if value['stage'] == 'required-e2e':
            paths.extend(Path(directory).glob('fixture-*-result.json'))
            continue
        path = Path(directory) / (value['stage'] + '-result.json')
        if path.is_file(): paths.append(path)
rows=[]
issues=[]
for path in sorted(set(paths)):
    result=json.loads(path.read_text(encoding='utf-8'))
    pre=result['preflight']
    post=result.get('postflight')
    passed_start=(pre['totalBytes']+pre['reservationBytes']<=pre['maxTotalBytes']
                  and pre['freeBytes']>=pre['minFreeBytes'] and not pre['cleanup'])
    end_within=bool(post and post['totalBytes']<=post['maxTotalBytes']
                    and post['freeBytes']>=post['minFreeBytes'] and not post['cleanup'])
    record={'path':path.relative_to(ROOT).as_posix(),'name':result['name'],
            'exitCode':result['exitCode'],'guardStopped':result['guardStopped'],
            'startWithinReservation':passed_start,'postflightWithinLimits':end_within,
            'capBytes':pre['maxTotalBytes'],'minFreeBytes':pre['minFreeBytes'],
            'rootCount':len(pre['roots']),'preBytes':pre['totalBytes'],
            'reservationBytes':pre['reservationBytes'],
            'postBytes':None if not post else post['totalBytes'],
            'postflightError':result.get('postflightError')}
    rows.append(record)
    if not passed_start or not end_within: issues.append(record)
start_without_result=[path.relative_to(ROOT).as_posix() for path in HERE.glob('run-*/*-start.json') if not path.with_name(path.name.replace('-start.json','-result.json')).exists()]
value={'generatedAt':datetime.now(timezone.utc).isoformat(),'completedReceipts':rows,
       'limitIssues':issues,'startWithoutResult':start_without_result,
       'qualityWrapperRecords':wrappers,
       'scope':'recorded UI and final quality commands only; interrupted commands are not normal shutdown or test passes',
       'storageApproval':str((HERE/'storage-cap-80gb-approval.json').relative_to(ROOT)),
       'previousStorageApproval':str((HERE/'storage-cap-48gib-approval.json').relative_to(ROOT)),
       'knownHistoricalScopeGap':{'runId':'70e5be68-9887-4399-bc38-5751a69fced8','outsidePaths':505,'outsideBytesObserved':30990263,'record':'INCIDENT-20261014.md','note':'기록된 합계 통과를 당시 모든 실제 출력 root 포함으로 확대하지 않습니다.'},
       'customerIntegrationActivated':False,'dataDeletedToMeetCap':False}
target=HERE/'guard-evidence-final.json'
if target.exists():
    data=target.read_bytes(); before=HERE/(hashlib.sha256(data).hexdigest()+'.guard-evidence-before')
    if not before.exists(): before.write_bytes(data)
target.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'completedReceipts':len(rows),'limitIssues':len(issues),'startWithoutResult':start_without_result}))
