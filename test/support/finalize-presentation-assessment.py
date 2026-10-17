"""실제 종료 결과와 개별 판정을 받아 원장과 인수 표를 함께 갱신합니다."""
from pathlib import Path
from datetime import datetime, timezone
from collections import Counter
import csv
import json
import sys

root = Path.cwd()
base = root / 'docs/operations/customer-presentation-scenarios/verification-20261016'
inputs = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
draft = json.loads((base / 'acceptance-review-draft.json').read_text(encoding='utf-8'))
checkpoint = 'docs/operations/customer-presentation-scenarios/implementation-20261016/source-checkpoint-26.json'
assert (root / checkpoint).is_file()
coverage = base / 'gates-911327d4-0494-48aa-ad14-be0fec18c7f0/result-1.json'
assert coverage.is_file(), '전체 coverage 종료 전에는 확정하지 않습니다.'
assert len(inputs['criteria']) == 84
assert all(str(n) in inputs['criteria'] for n in range(1, 85))
proofs = inputs.get('proofs', {})
verified = lambda n: inputs['criteria'][str(n)]['status'] == 'verified_local'
load_proof = lambda name: json.loads((root / proofs[name]).read_text(encoding='utf-8'))
if verified(34) or verified(35):
    edge = load_proof('edge')
    assert edge['lateCase']['noWrites'] and edge['lostAck']['oneIntentOneWrite']
if verified(50):
    role = load_proof('role')
    assert role['success'] and role['denied']['status'] == 403 and role['deniedBusinessRowsUnchanged']
    assert role['apiDenied']['status'] == 403 and role['apiDeniedNoWrites'] and role['deniedAuditUnchanged']
    assert role['allowedServiceRead']['status'] == 200
    assert role['restored']['actor'] == role['original']['actor']
    assert role['restored']['secondaryRoles'] == role['original']['secondaryRoles']
    assert role['confirmation']['status'] == 201
if verified(56):
    printed = load_proof('print')
    assert not printed['errors'] and len(printed['rows']) == 4
    assert all(r['eventsAfterButton'] > 0 for r in printed['rows'])
    assert load_proof('printVisual')['reviewed'] and load_proof('printVisual')['passed']
    assert load_proof('printEdit')['success']
if verified(69):
    entries = load_proof('entries')
    assert entries['completed'] and len(entries['rows']) == 60 and not entries['errors']
    assert entries['noWrites']
linked_proofs = {34: ['edge'], 35: ['edge'], 50: ['role'],
                 56: ['print', 'printVisual', 'printEdit'], 69: ['entries'],
                 70: ['layout'], 71: ['layout'], 72: ['layout']}

notes = {
 1: '착수 HEAD·미커밋과 원문 해시를 보존했습니다. 후속 소스 지문과 소유 변경 patch를 별도로 연결합니다.',
 2: '전체 보호 루트의 합집합·예약·디스크 여유를 실측합니다. 기존 자료를 삭제해 상한을 맞추지 않습니다.',
 3: '기존 품질 실패와 이번 검사 결과를 분리했으며 Desktop 제품 소스를 덮어쓰지 않았습니다.',
 4: '60개 각각의 기존 유스케이스·정상 API·화면·입력·저장 대상과 제한을 연결표 및 사례 원장에 기록했습니다.',
 5: '업무 화면·검토·분석·출력의 진입과 종전 단일 사례 참조를 분류하고 사례별 실제 참조로 연결했습니다.',
 6: '미지원 가격·결측·표본 제한·접근 회수는 제한 사유를 표시합니다. 준비하지 못한 범위는 미결 목록에 남깁니다.',
 7: '고객 표시와 원문 기술 기록의 범위를 계획에 고정했습니다. 화면·CSV·인쇄의 실제 적용 결과를 연결합니다.',
 8: 'demo 모드·합성 의존·고정 근거·현재 권리·개정·해시·감사 계약을 유지했습니다.',
 9: '예상·확정·선택·승인·예산 연결·실행 계획·지급을 분리했습니다. 승인 여정에서도 실제 지급은 0입니다.',
 10: '60개 manifest의 이름·부서·업무·기간·입력·기대 결과와 receipt의 실제 ID·권한 조회를 연결했습니다.',
 11: '일반 사례와 customer-support/v2 공급 계약을 분리했으며 보호 profile의 SHA-256이 착수 원문과 같습니다.',
 12: '60개·10유형·12업무의 ID 중복·누락을 검사했습니다. 구현 전 planned 이력은 보존하고 현 상태를 별도로 갱신합니다.',
 13: '12개 실제 서비스의 완료 정의·기간·부서와 서로 다른 비용·공수·품질 조건을 저장했습니다.',
 14: '7~9월 관측과 10~12월 계획을 나눴습니다. 다른 기간·단위는 비교 제한으로 남깁니다.',
 15: '고객 표시 이름의 별도 시연 문구를 제거했으며 저장 모드와 내부 생성 근거는 보존했습니다.',
 16: '공개 고정 자료의 출처·기준일·통화·단위·권리·범위를 보존했습니다. 최신 가격으로 임의 갱신하지 않았습니다.',
 17: '미확인 계약 할인·품질은 확정 수치로 만들지 않습니다. 실제 사용한 공개 고정 입력과 기대값을 분리했습니다.',
 18: '기존 배포 snapshot을 덮어쓰지 않았습니다. 자료판·고정 평가·개정 참조를 함께 저장합니다.',
 19: 'seed는 기존 유스케이스로 입력을 저장하고 실제 엔진 결과를 받습니다. 독립 산술 검사는 별도로 수행했습니다.',
 20: '36개 업무·월 관측 묶음을 1,607개 독립 검사로 대사했습니다. 생성 관측을 실제 모델 trace로 표시하지 않습니다.',
 21: '혼합 통화·중복·부분 표본의 거부 및 제한을 정상 수입·검증 경로에서 확인했습니다.',
 22: '빈 전용 DB에서 생성한 실제 ID·개정·평가·지문의 receipt와 정상 화면 조회를 연결했습니다.',
 23: '동일 세션·자료판의 재실행과 정상 재시작에서 업무·개정·감사 중복 증가가 없음을 확인했습니다.',
 24: '의도한 프로세스 중단 후 journal의 확정 단계부터 복구했습니다. 불완전 세션을 준비 완료로 공개하지 않습니다.',
 25: '실제 Next→HTTP→디스크 DB를 사용했습니다. 응답 유실 시험도 실제 commit 응답만 끊었고 금융 결과를 주입하지 않습니다.',
 26: 'localhost·소유 실행·전용 fixture 경계를 유지했습니다. 전역 고객 연결 보류를 해제하지 않았습니다.',
 27: '실행 안내에 로컬 주소와 대역 인증을 명시했습니다. 외부 고객 접속·배포·운영 인증은 별도입니다.',
 28: '정상 서버 종료·재시작 후 저장한 개정·평가·선택과 최신 매출 행을 실제 화면에서 복원했습니다.',
 29: '소유 run·정상 DB close·저장량과 예약을 기록했습니다. 한도 확인 없이 새 무거운 실행을 시작하지 않습니다.',
 30: 'migration 0088 적용 전후와 버전·오래된 주소의 거부를 기록했습니다. 기존 DB를 지우거나 재seed하지 않았습니다.',
 31: '같은 표시명이어도 사례·조직·세션별 실제 ID를 나눴으며 다른 조직·세션 참조의 차단을 확인했습니다.',
 32: '직접 URL의 대상을 복원하며 만료 주소는 설명과 명시적 목록 재선택을 제공합니다.',
 33: '기존 단일 사례 참조와 새 namespace의 분리·호환 검사를 유지합니다. 다른 사례에 옛 참조를 묵시 적용하지 않습니다.',
 34: '이전 사례의 실제 API 응답을 보류한 뒤 다른 사례로 이동해 현재 URL·표시·DB 불변을 확인합니다.',
 35: '실제 서버가 저장한 응답을 고객에게 전달하지 않은 뒤 같은 입력·멱등 키로 재시도해 추가 쓰기 없이 복원합니다.',
 36: '여러 폼의 미저장 이동 취소·충돌·다시 읽기와 정상 복구를 확인했습니다. 다른 탭 값을 임의 덮어쓰지 않습니다.',
 37: '유형·검색·부서·상태와 20개씩 3페이지에서 60개를 중복·누락 없이 찾았습니다.',
 38: 'D01의 권한 있는 검토 작업 수와 전체 60개 카탈로그를 별도 집계합니다.',
 39: '기존 메뉴는 현재 세션의 대상 또는 목록을 엽니다. 기술 UUID를 사용자가 직접 입력하지 않습니다.',
 40: 'A·B·C의 18개 사례에서 각 입력·기간·공급 원천과 비용 범위를 확인했습니다.',
 41: 'B01~04의 분·채택률·호출·토큰을 독립 계산하고 수정 후 정상 API·저장·화면과 대사했습니다.',
 42: '가격 미지원·누락 비용·품질 미확인은 사유와 보완 입력을 유지하며 0 또는 성공 비용으로 바꾸지 않습니다.',
 43: 'D·E·F의 18개 사례에서 자원·원천·배부·계약·투자의 실제 참조와 금액을 연결했습니다.',
 44: '101원의 2:1:1 배부 51·25·25와 현금·인력 한도·의존·상호 배제의 기대값을 확인했습니다.',
 45: '투자 선택·승인·예약·예산 연결·실행 계획과 지급을 각각 조회합니다. 거부된 명령을 완료로 표시하지 않습니다.',
 46: 'G·H·I의 18개를 조회하며 결측·표본 제한·품질·가치 미확인을 보존했습니다.',
 47: 'I01~04의 매출·지원비·포함량·구간 비용과 범위 이익을 수치·UI·실제 CSV로 대사했습니다.',
 48: '정정 전후 고정 평가를 각각 조회하며 G03·H03·I06의 현재 개정과 과거 평가를 구분했습니다.',
 49: 'J01~06의 초안·선택·예산·실행 계획·재검토·권리 회수와 적법한 복구를 실제 화면에서 확인했습니다.',
 50: '관리자 정상 여정과 backend action 정책은 확인했습니다. 읽기 전용 역할의 실제 브라우저 여정은 미검증입니다.',
 51: '새 평가·선택·후속 결과가 과거 고정 지문과 연결됩니다. 권리 회수 원문을 재사용하거나 상태를 무단 승격하지 않습니다.',
 52: '12개 업무의 관측 공급과 고정 지원 profile을 분리했습니다. 지원하지 않는 모집단을 지원 완료로 확장하지 않습니다.',
 53: '같은 기간 feed의 반복·정정과 다음 기간 입력을 구분해 중복 사건 없이 별도 개정을 보존했습니다.',
 54: '외부 스케줄·고객 API·실모델 없이 저장 관측과 후속 고정 결과를 기존 엔진으로 생성했습니다.',
 55: '사례별 실제 ID·고정 개정·기준 CSV와 현재 편집 결과 링크를 분리하고 같은 업무 대상을 유지했습니다.',
 56: 'CSV와 대표 인쇄의 고정 값 및 현재 read/report 확인 경로를 연결합니다. 인쇄 권한 누락은 회귀 검사 후 수정합니다.',
 57: '직접 진입·만료 복구·뒤로가기 보호·과거 결과와 drawer 닫기 초점 복귀를 확인했습니다.',
 58: '60개 실제 화면·다운로드와 대표 오류·인쇄에서 별도 시연용 표시를 검사했습니다.',
 59: '예상·계획·확정·부분합·미확인·접근 제한과 공개 고정 출처·기준일의 업무 의미를 보존합니다.',
 60: '고객 화면은 필요한 업무 값을 투영하며 원문 JSON·해시·권리는 내부 자료로 보존합니다.',
 61: '60개 각각 산술 또는 제한 기대값이 있으며 총 464개 검사·오류 0입니다. 검사 0개인 사례도 실패로 처리합니다.',
 62: '부서 합계·미배분·원천, 현금·비용, 월별 기간·통화·단위·중복과 D05 수요 110/가용 100을 독립 대사했습니다.',
 63: '제품 계산 엔진을 import하지 않는 Decimal 검사와 원시 행 직접 집계를 사용했습니다. 12개 수정 여정도 독립 82개 검사입니다.',
 64: '10개 유형의 조작·rollback·권리·멱등을 확인했습니다. 동시 검사 중 CSV 전송 오류 1회의 근본 원인은 미확정입니다.',
 65: '일반 60개 GET은 198개 테이블이 불변입니다. CSV GET은 기존 export가 감사 32개를 생성하므로 전체 무쓰기에는 미달합니다.',
 66: '동시 개정 충돌·잘못된 원문·반복 확인·응답 유실에서 기존 정상 자료와 같은 의도의 단일 저장을 확인했습니다.',
 67: '각각의 목록·상세·입력·결론·근거·CSV와 독립 숫자 근거를 60행 원장에 연결했습니다.',
 68: '12개 대표 조작의 실제 입력→API→계산→저장 또는 순수 미리보기→재방문을 여정별로 기록했습니다.',
 69: '제공된 60개 편집 진입을 별도로 점검합니다. 의도한 읽기 전용 사례와 입력 누락·차단을 구분합니다.',
 70: '12개 대표 화면을 다섯 지정 크기에서 검사했습니다. 실제 사용한 뷰포트를 원시 proof에 기록했습니다.',
 71: '밝은/어두운 테마·키보드 초점·검색 초기화와 실제 full Chrome 설정 200%를 확인했습니다.',
 72: '문서 넘침과 표 내부 스크롤을 구분했습니다. 대표 화면·확대·drawer 초점 등 73개 기록에 오류가 없습니다.',
 73: '기본 목록 20개·3페이지와 선택 상세의 대상 참조를 확인했습니다. D05 합산은 같은 사례의 네 자원 참조만 읽습니다.',
 74: 'warm 30회 p95 목록 16.709초·상세 2.200초로 목표 미달입니다. 미리보기 0.673초·저장 0.056초는 목표 이내입니다.',
 75: '동일 build04의 실제 5조직·세션·디스크 DB에서 정상 300응답과 별도 30개 격리 검사를 확인했습니다. 최종 소스의 5세션 성능은 재측정하지 않았습니다.',
 76: '11개 공통 명령을 각각 기록합니다. 실패·건너뜀·운영 인증 환경 미준비를 전체 통과로 집계하지 않습니다.',
 77: '대역 인증·로컬 디스크 DB와 실제 Clerk·운영 PG를 분리했습니다. 필수 변수 미준비는 환경 미검증으로 남깁니다.',
 78: '기존 55/180·DWI48·UXA78·정렬48 원장의 상태는 이번 결과로 자동 완료하지 않았습니다.',
 79: '새 세션의 같은 기준 B01과 이전 세션의 수정 B01을 각각 읽고 별도 조직·ID·자료 보존을 확인했습니다.',
 80: '정상 재시작·migration 적용·빌드 교체·중단 복구와 상호 세션 차단을 실제 경로에서 확인했습니다.',
 81: '만료 탭에서 안내를 표시하고 명시적 목록 복구를 제공합니다. 다른 세션의 같은 이름 사례를 자동으로 열지 않습니다.',
 82: '84개 각각의 상태·현재 소스·실행 환경·근거·제한과 60개 사례 원장을 연결했습니다.',
 83: '로컬 시연 구현·검증과 실제 고객 연결·운영 전체 완료·외부 배포를 구분해 보고합니다.',
 84: '실행·탐색·수정·저장·현재 결과 재방문·정상 종료·새 세션 안내와 남은 문제를 문서로 제공합니다.',
}
assert set(notes) == set(range(1, 85))
rows = []
for row in draft['criteria']:
    n = int(row['acceptance_id'].split('-')[1])
    extra = inputs['criteria'][str(n)]
    assert extra['status'] in ['verified_local', 'in_progress']
    evidence = list(dict.fromkeys([checkpoint] + row['evidence'] + extra.get('evidence', []) +
                                 [proofs[name] for name in linked_proofs.get(n, []) if name in proofs]))
    assert all((root / p).is_file() for p in evidence), row['acceptance_id']
    rows.append({**row, 'status': extra['status'], 'verdict': extra['verdict'],
                 'note': extra.get('note', notes[n]), 'evidence': evidence,
                 'code_version': checkpoint, 'version_scope': inputs['versionScope']})
assert all(rows[n-1]['status'] == 'in_progress' for n in [64, 65, 74, 75, 76])
counts = dict(Counter(r['status'] for r in rows))
result = {**draft, 'format': 'presentation-acceptance-review/1', 'final': True,
          'createdAt': datetime.now(timezone.utc).isoformat(), 'criteria': rows,
          'counts': counts, 'missingEvidence': [], 'versionScope': inputs['versionScope'],
          'note': '검증 결과를 확정한 원장입니다. 미완료 기준이 있어 제품 전체 완료를 뜻하지 않습니다.'}
target = base / 'acceptance-review.json'
target.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
columns = ['acceptance_id', 'task_id', 'phase', 'task_title', 'acceptance_criterion', 'status',
           'verdict', 'note', 'code_version', 'environment', 'version_scope', 'evidence']
with (base / 'acceptance-review.csv').open('w', encoding='utf-8-sig', newline='') as f:
    writer = csv.DictWriter(f, fieldnames=columns, extrasaction='ignore')
    writer.writeheader()
    writer.writerows({**r, 'evidence': ';'.join(r['evidence'])} for r in rows)
index = {r['acceptance_id']: r for r in rows}
plan = root / 'docs/plans/customer-presentation-scenarios'
with (plan / 'acceptance.csv').open('w', encoding='utf-8', newline='') as f:
    columns = ['acceptance_id', 'task_id', 'phase', 'task_title', 'acceptance_criterion', 'status', 'evidence']
    writer = csv.DictWriter(f, fieldnames=columns, extrasaction='ignore')
    writer.writeheader()
    writer.writerows({**r, 'evidence': ';'.join(r['evidence'])} for r in rows)
ledger = json.loads((plan / 'task-ledger.json').read_text(encoding='utf-8'))
for task in ledger['tasks']:
    for a in task['acceptance']:
        a.update(status=index[a['id']]['status'], evidence=index[a['id']]['evidence'])
    task['status'] = 'verified_local' if all(a['status'] == 'verified_local' for a in task['acceptance']) else 'in_progress'
ledger.update(status='in_progress', acceptanceCounts=counts,
              taskCounts=dict(Counter(t['status'] for t in ledger['tasks'])),
              latestVerification='docs/operations/customer-presentation-scenarios/verification-20261016/verification-report.md',
              latestSourceCheckpoint=checkpoint, verificationFinalizedAt=result['createdAt'])
(plan / 'task-ledger.json').write_text(json.dumps(ledger, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
catalog_path = plan / 'case-catalog.csv'
catalog = list(csv.DictReader(catalog_path.open(encoding='utf-8-sig', newline='')))
fields = list(catalog[0])
for r in catalog:
    issue = inputs.get('caseIssues', {}).get(r['case_id'])
    r.update(status='verified_local' if r['case_id'] in inputs.get('fullyVerifiedCases', []) and not issue else 'in_progress',
             verification_status='read_ui_numeric_csv_verified__' + ('editor_issue_in_final_report' if issue else 'individual_commands_not_exhaustive__journey_scope_documented'))
with catalog_path.open('w', encoding='utf-8', newline='') as f:
    writer = csv.DictWriter(f, fieldnames=fields)
    writer.writeheader()
    writer.writerows(catalog)
lines = ['# 84개 기준별 최종 판정', '',
         f"로컬 확인 완료 **{counts.get('verified_local',0)}/84**, 미완료 **{counts.get('in_progress',0)}/84**입니다. 검증 결과 확정과 제품 전체 완료를 구분합니다.", '',
         '현재 소스는 체크포인트 26입니다. 실제 실행의 빌드·기간·환경과 후속 변경 범위는 [검증 보고서](verification-report.md)를 따릅니다. 인증은 대역이며 실제 고객·Clerk·운영 PG·외부 배포는 미검증입니다.', '',
         '[전체 근거·버전·환경 CSV](acceptance-review.csv), [JSON 원장](acceptance-review.json), [60개 사례 원장](case-verification.csv)을 함께 제공합니다.', '',
         '| 기준 | 작업 | 판정 | 수용 기준 | 결과·남은 문제 |', '|---|---|---|---|---|']
for r in rows:
    mark = '확인 완료' if r['status'] == 'verified_local' else '미완료'
    lines.append('| ' + ' | '.join([r['acceptance_id'], r['task_id'], mark,
                 r['acceptance_criterion'].replace('|','/'), r['note'].replace('|','/')]) + ' |')
(base / 'acceptance-review.md').write_text('\n'.join(lines)+'\n', encoding='utf-8')
print(json.dumps(dict(criteria=counts, tasks=ledger['taskCounts'], cases=len(catalog), output=str(target)), ensure_ascii=False))
