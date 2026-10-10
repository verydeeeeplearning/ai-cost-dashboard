# DWI-16 전체 원천 입력 snapshot 고정

2026-10-11에 서비스 원천 입력 manifest를 native 비용 원장과 같은 transaction에 고정했습니다. 원장의 사용 비용 행만 추적하던 범위를 보완하며, 자동 기준안 평가도 이 저장 경로를 사용합니다. 기존 원장·TCA·안건 평가와 순수 엔진은 변경하지 않습니다. DWI-16 전체 구현 완료를 뜻하지 않습니다.

## 저장 내용과 의미

`enterprise_decision_input_snapshots`는 고정 원장 개정당 한 행을 추가합니다. 기존 `ReadDecisionServiceInputs.inputManifest` 전체, 원천 manifest/result/fingerprint hash, 비용 선택의 통화·인식 기준·정책·엔진 식별자, 비용 제외 사유를 저장합니다. 원천 숫자와 별도 비용 원장을 복제하지 않습니다.

원래 input manifest에서 제외 사유와 정정 사슬 상세 사유가 같은 필드명으로 합쳐져 있었습니다. 새 snapshot은 `lineageIssues`로 정정 사슬의 상세 사유를 함께 보존합니다. `missingDependencies`에는 당시 미도착했던 직접 근거의 원천 키·개정을 고정합니다. 원래 manifest의 미도착 부모·고정 정정 개정·매핑·고정 근거·수집 backlog도 그대로 저장합니다.

서비스 입력의 범위는 계속 `mapped_sources_only`입니다. 이 snapshot은 서버가 그 비용 선택에서 읽은 입력의 고정 기록이며, 모든 고객 자료·공개 자료·전체 TCA가 확보됐다는 표시가 아닙니다. 원천 resultHash를 독립 서명으로 바꾸거나 미확인 값을 0으로 채우지 않습니다.

## 저장과 과거 호환

새 materialize 명령은 원천을 다시 조회하고 예상 inputHash를 검증합니다. 원장·snapshot·기존 원장 감사는 같은 transaction에 저장하며 실패 시 함께 롤백합니다. 같은 원장을 재사용하면 기존 snapshot을 유지합니다. 재전송은 현재 회원·원장 원천·snapshot 전체 참조 권한을 다시 검사합니다. 저장 포트가 없으면 새 저장과 재전송을 거부합니다. 포트의 타입은 선택적으로 추가해 기존 mock의 구조를 보존합니다.

과거 snapshot이 없는 원장은 조회만으로 생성하거나 당시 전체 입력을 고정했다고 표시하지 않습니다. 같은 입력을 다시 확인한 새 명시 materialize 명령은 기존 원장을 보존하면서 snapshot을 추가할 수 있습니다. `capturedAt`에는 새 명령의 서버 시각을 기록하고 `enterprise.cost_input_snapshot_captured` 감사로 별도 행위를 표시합니다. 추가 고정의 감사 실패도 snapshot만 남기지 않고 롤백합니다.

## 조회와 현재 접근

`GET .../services/:serviceId/decision-input-snapshots/:ledgerRevisionId?dataMode=demo`는 `status:stored`와 고정 snapshot을 반환합니다. 과거 미저장은 `status:not_stored`, `snapshot:null`, `coverage:unknown`으로 구분합니다. GET의 `persisted:false`는 새 쓰기를 수행하지 않았다는 뜻입니다. 현재 서비스 head로 과거 입력의 서비스 개정을 바꾸지 않으며, 조직·mode·서비스·원장 범위를 확인합니다. 중복 또는 알 수 없는 query는 거부하고 `private, no-store`를 사용합니다.

엄격한 parser와 DB reader는 문서 hash, source manifest hash·fingerprint, 비용 inputHash와 native 원장/경계 ID를 연결합니다. 저장한 사실·개정·payloadHash·record ID와 매핑 개정/hash를 실제 같은 scope에서 읽습니다. 고정 자료의 시점, 정정 사슬 상태·종류·누락 부모·상세 사유, 고정 비용 행의 원천 fingerprint·참조를 확인합니다. 고정 사실과 매핑으로 기존 비용 선택의 제외 사유도 재검증합니다. 정책 버전을 바꿀 때 과거 snapshot에 새 제외 규칙을 소급 적용하지 않도록 별도 reader를 유지해야 합니다.

원장에 포함되지 않은 사실과 직접 근거의 실제 fact 종류도 현재 자료 권한에 포함합니다. 미도착 근거나 부모가 나중에 도착하면 당시 부재를 유지하고, 도착한 자료 종류의 현재 읽기 권한도 검사합니다. 반환 전에 새 snapshot으로 권한을 재확인합니다. 저장되지 않은 원천의 값이나 새 개정을 과거 문서에 소급하지 않습니다.

## DB와 검증

`0063_decision_input_snapshots.sql`은 새 표·같은 scope의 원장 FK·메타데이터와 canonical hash·고정 사실/매핑 참조 검사를 추가합니다. UPDATE·DELETE·TRUNCATE는 거부합니다. 과거 migration·snapshot은 보존하며 새 0063 snapshot/journal 항목만 추가합니다. 적용과 시험은 격리 PGlite에서 수행하고 운영 DB에는 적용하지 않습니다.

실제 SQL·HTTP 시험은 전체 원천 manifest 저장, 비용 제외·미도착 근거·부모·backlog, 정정·늦은 도착 뒤 과거 불변, 미저장 조회·명시 추가 고정·실제 시각/감사, 조직·mode·현재 및 반환 직전 권한, 비용 행에서 제외된 계약 권한, 저장 포트 미설정, 거짓 hash·재해시한 사유, 변경·삭제·truncate 거부와 두 저장 경로의 감사 롤백을 확인합니다. 기존 서비스 비용과 자동 기준안 평가 회귀도 실행합니다. [실행 결과·명령·파일 hash](DWI-16-input-snapshots/result.json)를 따릅니다.

전체 manifest에서 영향 안건을 찾는 역조회는 별도로 연결합니다. 브라우저·실제 PostgreSQL 경합·대규모 성능·전체 빌드·운영 반영은 이번 검증이 아닙니다. 실고객·환경 변수·운영 DB·시연 서버·배포·push는 변경하지 않았으며 8GiB 상한과 기존 자료를 보존했습니다.
