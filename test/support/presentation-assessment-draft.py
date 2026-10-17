"""최종 검증 대기 중의 84개 판정 초안입니다. 원본 원장은 바꾸지 않습니다."""
from pathlib import Path
from datetime import datetime, timezone
import json, csv, hashlib

root=Path.cwd();base=root/'docs/operations/customer-presentation-scenarios/verification-20261016'
plan=root/'docs/plans/customer-presentation-scenarios/acceptance.csv'
rows=list(csv.DictReader(plan.open(encoding='utf-8-sig',newline='')))
assert len(rows)==84 and len({r['acceptance_id'] for r in rows})==84
checkpoint='docs/operations/customer-presentation-scenarios/implementation-20261016/source-checkpoint-25.json'
rel=lambda name:'docs/operations/customer-presentation-scenarios/verification-20261016/'+name
old=lambda name:'docs/operations/customer-presentation-scenarios/implementation-20261016/'+name
common=[checkpoint,rel('case-verification.json')]
groups={
 1:[old('baseline.json'),rel('storage-union-4202d62c-6ccf-4711-aee5-3e7827b96529.json')],
 2:[old('case-connection-matrix.json'),rel('case-verification.csv')],
 3:['docs/plans/PLAN_customer-presentation-scenarios.md',rel('csv-verification-e2573a94-6bb5-424e-821f-735b921eba0c.json')],
 4:['docs/plans/customer-presentation-scenarios/case-catalog.csv','docs/plans/customer-presentation-scenarios/plan-validation.json'],
 5:[old('service-outcomes-green.log'),rel('months-d9b5b74e-757e-4761-b8a1-50b8aa75ea3e.json')],
 6:['src/infrastructure/reference-data/public-economic/claude-api-2026-10-16.json','src/infrastructure/reference-data/public-economic/aws-ec2-tokyo-gpu-2026-10-11.json'],
 7:[old('full-seed-native-attempt5.json'),rel('CJ07-G06-mixed-rejected.json'),rel('CJ08-H05-sample-limited.json')],
 8:[old('full-seed-native-attempt5.json'),rel('review-crash-result-46ea3913-5258-413b-a873-273b574153c0.json')],
 9:[rel('readbacks-8c6c2c1c-9fca-4d32-b6a8-82402d22c385/manifest.json'),rel('runtime-production-11.log')],
10:[old('normal-restart-validation.json'),rel('runtime-upgrade-0088.json'),rel('runtime-production-11.log')],
11:[rel('redemo-6afe159d-a926-4142-bc44-aaf76c9c95c7.json'),rel('stale-url-explicit-recovery.json')],
12:[rel('dirty-navigation-browser.json'),rel('CJ05-late-native-response.json'),rel('CJ08-CAS-recovered.json'),rel('CJ01-A03-saved-replay.json')],
13:[old('browser-navigation-60.json'),rel('case-verification.csv')],
14:[rel('numbers-full-735bd8b7-19b4-4228-87d5-768c7f7fb732.json'),rel('CJ03-C06-completed.json')],
15:[rel('CJ04-allocation-stage.json'),rel('CJ06-F04-recovered.json'),rel('CJ06-F05-exclusive-rejected.json')],
16:[rel('csv-verification-e2573a94-6bb5-424e-821f-735b921eba0c.json'),rel('browser-final10-H-aaa288c0-32f1-4bfc-82ee-25c8d6294229.json'),rel('CJ09-I06-confirmed.json')],
17:[rel('browser-final09-overlay.json'),rel('CJ12-J05-restored.json'),rel('CJ12-J06-restored.json')],
18:[rel('months-d9b5b74e-757e-4761-b8a1-50b8aa75ea3e.json'),old('commercial-legacy-profile-preservation.json')],
19:[rel('case-verification.csv'),rel('csv-verification-e2573a94-6bb5-424e-821f-735b921eba0c.json'),rel('stale-url-explicit-recovery.json')],
20:[rel('case-verification.json'),rel('csv-verification-e2573a94-6bb5-424e-821f-735b921eba0c.json')],
21:[rel('numbers-full-735bd8b7-19b4-4228-87d5-768c7f7fb732.json'),rel('months-d9b5b74e-757e-4761-b8a1-50b8aa75ea3e.json'),rel('journey-numbers-e59f2324-3855-4c79-a800-85a91440c6bf.json')],
22:[rel('current-focused-02.log'),rel('CJ08-CAS-recovered.json'),rel('csv409-journal-9dfcd3ea-5493-4ffb-882f-9f96e8693e37.json')],
23:[rel('case-verification.csv'),rel('journey-numbers-e59f2324-3855-4c79-a800-85a91440c6bf.json'),rel('browser-final09-overlay.json')],
24:[rel('layout-041aa97e-3a29-475a-9423-438fc0831c63/final.json'),rel('responsive-actual-themes.json'),rel('responsive-list-keyboard-zoom.json')],
25:[rel('response-times-d612a69f-fce3-4e94-84d7-72a830c13a36.json'),rel('five-sessions-finished-6e0bb12e-0aab-4d89-8993-8a559562030b.json')],
26:[rel('final-coverage-01.log'),rel('final-light-02.log'),rel('final-static-03.log'),rel('public-e2e-diagnosis-78d86793-83ca-492b-8cf9-b2ceb5893ec7.json'),rel('platform-current-01.log')],
27:[rel('redemo-6afe159d-a926-4142-bc44-aaf76c9c95c7.json'),rel('runtime-production-11.log'),rel('stale-url-explicit-recovery.json')],
28:[rel('case-verification.csv'),rel('execution-guide.md')],
}
open_items={
 34:('pending_additional_browser','같은 화면의 늦은 실제 응답은 통과했습니다. 서로 다른 사례 전환의 추가 브라우저 확인을 남깁니다.'),
 35:('pending_lost_ack_ui','서버 멱등 재전송과 seed 강제 종료 복구를 확인했습니다. 고객 화면에서 commit 뒤 응답만 유실한 재시도를 별도로 확인합니다.'),
 50:('partial_role_scope','로컬 관리자 정상 여정과 기존 backend 역할 정책을 확인했습니다. 읽기 전용 역할의 브라우저 여정과 실제 Clerk 환경은 별도입니다.'),
 56:('pending_print','60개 CSV의 값·현재 권리·브라우저 파일 일치를 확인했습니다. 대표 인쇄 결과 대사를 남깁니다.'),
 64:('partial_transport','10개 유형의 저장·정정·복구 근거가 있습니다. 동시 UI 검사 중 CSV 네트워크 오류 1회의 원인은 미확정입니다.'),
 65:('partial_read_only','일반 60개 GET 전후198개 테이블이 불변입니다. CSV GET은 native POST export의 감사 기록32개를 추가하므로 전체 GET 무쓰기에는 미달합니다.'),
 69:('pending_editor_entries','60개 조회와12개 대표 조작을 확인했습니다. 제공된 개별 편집 진입의 추가 smoke 결과를 반영합니다.'),
 74:('target_missed','warm30회 p95 목록16.709초·상세2.200초로2초 목표 미달입니다. 미리보기0.673초·저장0.056초는 통과했습니다. 측정 버전과 후속 코드의 범위를 구분합니다.'),
 75:('partial_version_scope','build04의 실제5조직·세션·디스크DB에서 정상300응답과 별도30개 격리 검사를 확인했습니다. 지연 목표 미달이며 후속 전체 소스10의5세션 재측정은 하지 않았습니다.'),
 76:('quality_running','최종 coverage가 진행 중입니다. 공통 E2E75실패/17건너뜀, 보호tsconfig서식1실패, 플랫폼 환경 미준비를 전체 통과로 바꾸지 않습니다.'),
 82:('draft_in_progress','60개 사례 근거와 소스25를 연결했습니다. 최종84개 판정·종료 코드·추가 경계 검사 후 최종 원장으로 확정합니다.'),
 84:('draft_in_progress','실행 안내를 작성했습니다. 최종 서버 재개 상태와 남은 문제 목록은 전체 검사 종료 뒤 확정합니다.'),
}
assessed=[];missing=[]
for row in rows:
 n=int(row['acceptance_id'].split('-')[1]);task=int(row['task_id'].split('-')[1]);outcome,note=open_items.get(n,('verified_local','기준에 해당하는 로컬 소스·실행·값·화면 근거를 연결했습니다.'))
 evidence=list(dict.fromkeys(common+groups[task]+[p for p in row['evidence'].split(';') if p]))
 for p in evidence:
  if not (root/p).is_file():missing.append({'criterion':row['acceptance_id'],'path':p})
 assessed.append({**row,'status':'verified_local' if outcome=='verified_local' else 'in_progress','verdict':outcome,'note':note,'code_version':checkpoint,'environment':'실제 Next·HTTP·디스크DB / 대역 인증·합성 입력; 실제 고객·Clerk·운영PG 미검증','evidence':evidence})
result={'format':'presentation-acceptance-draft/1','createdAt':datetime.now(timezone.utc).isoformat(),'final':False,'coverageRun':'911327d4-0494-48aa-ad14-be0fec18c7f0','criteria':assessed,'missingEvidence':missing,'counts':{state:sum(r['status']==state for r in assessed) for state in ['verified_local','in_progress']},'note':'추가 경계 검사와 coverage 종료 전의 초안입니다. 원본 acceptance.csv/task-ledger.json은 아직 수정하지 않습니다.'}
target=base/'acceptance-review-draft.json';target.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'output':str(target),'counts':result['counts'],'missingEvidence':missing},ensure_ascii=True))
