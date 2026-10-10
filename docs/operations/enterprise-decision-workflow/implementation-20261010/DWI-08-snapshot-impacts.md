# DWI-08 전체 입력 snapshot의 영향 관계

2026-10-11에 [전체 입력 snapshot](DWI-16-input-snapshots.md)의 명시 참조를 기존 영향 조회에서 소비하도록 연결했습니다. 비용 행에 들어가지 않은 원천과 미도착 근거·부모도 저장 기록에서 원장·TCA·고정 안건 평가로 연결합니다. 새 migration·정정 신호·재검토 업무·재평가를 생성하지 않습니다.

`GET .../enterprise/facts/impacts`의 query는 기존과 같습니다. 실제 원천 개정과 같은 source 사슬을 먼저 읽고, 같은 조직·mode의 저장 비용 행 및 snapshot에서 정확한 원천 키·개정을 찾습니다. 고정 참조는 payloadHash까지 일치해야 합니다. 미도착 참조는 저장 당시 hash가 없었으므로 명시한 sourceId·키·개정으로만 연결합니다. 서비스 이름·비슷한 키·도착 순서로 관련 원장을 추측하지 않습니다.

## 관계 구분

| `relation` | 저장 근거와 의미 |
| --- | --- |
| `pinned_input` | 비용 행의 고정 참조 또는 snapshot의 `inputManifest.lineages.revisions`·`dependencies`에 이미 고정한 자료입니다. 비용 계산에서 제외한 원천도 입력 확인에 사용했다면 포함합니다. 숫자에 채택됐다는 뜻은 아닙니다. |
| `awaited_input` | snapshot의 `missingDependencies` 또는 사슬의 `missingParents`가 명시적으로 기다린 sourceId·키·개정입니다. 자료가 실제 도착한 뒤 그 원천 사슬에서 연결하며 과거 부재를 새 입력으로 바꾸지 않습니다. |

같은 사슬에 이미 고정한 자식과 기다린 부모가 있으면 같은 원장에 두 관계가 나올 수 있습니다. 같은 안건이 여러 원장에 연결된 관계도 보존합니다. SQL은 대상·원장·관계가 같은 중복을 제거하고 256개 관계를 넘으면 일부 결과를 반환하지 않고 거부합니다. 안건의 현재 개정 여부와 보관 상태는 기존 필드로 유지합니다.

## 권한과 과거 값

영향 원장의 snapshot을 기존 엄격한 reader로 읽고 전체 고정 사실·매핑·누락 참조의 현재 권한을 확인합니다. 비용 행에서 제외한 계약·공수도 현재 자료 권한에서 빠지지 않습니다. 원장·TCA의 고정 근거 권한과 안건의 기존 workflow reader 검사를 함께 유지하며, 반환 전에 새 snapshot에서 다시 검사합니다.

당시 미도착 자료가 나중에 도착해도 snapshot, 원장, TCA, 안건 평가의 hash와 금액은 바뀌지 않습니다. 영향 조회만 반복해도 감사나 신호를 쓰지 않습니다. 원천이 아직 없는 키를 조회하면 기존 원천 조회 경계에 따라 NOT_FOUND를 반환합니다. 이 조회는 도착하지 않은 자료를 추정해 만든 사건이 아닙니다.

## 조회 범위와 검증

응답의 `coverage.kind`는 `stored_input_manifest_and_cost_line_pins`이며 `complete:false`를 유지합니다. snapshot이 없는 과거 원장은 기존 비용 행의 고정 참조만 조회합니다. 저장되지 않은 입력, snapshot이 없는 과거 manifest, 공개 참조 개정까지 완전한 영향이라고 표시하지 않습니다. 기존 저장 기록을 GET으로 추가 고정하지 않습니다.

실제 SQL·HTTP 시험은 비용 행에서 제외한 계약→원장→TCA→현재 안건, 늦게 도착한 부모의 두 관계, 누락 직접 근거의 도착 대기 관계, 유사한 이름의 미연결, snapshot 전체 권한 거부, 과거 고정 snapshot·TCA·workflow 불변과 GET 감사 불변을 확인합니다. 기존 영향 조회·사슬·snapshot 저장 회귀도 함께 실행합니다. [RED/GREEN·실행 명령·파일 hash](DWI-08-snapshot-impacts/result.json)를 따릅니다.

다른 TCA·Review·지원료 소비 경로의 snapshot 파생 권한 경계는 부모 에이전트와 조율합니다. 이번 변경만으로 그 경로의 권한 보강까지 완료했다고 기록하지 않습니다. 브라우저·실제 PostgreSQL 경합·대규모 성능·전체 빌드·운영 반영은 검증하지 않았습니다. 운영 DB·실고객·환경 변수·시연 서버·배포·push는 변경하지 않았습니다.

2026-10-11 재개 검증에서 `dwi08-finish-snapshot-01`은 전용 SQL·HTTP 4개 시험을 통과했습니다. 과거 원장 전체의 불변 검사를 추가한 뒤 `dwi08-finish-regression-01`에서 snapshot 영향·기존 영향 API·단위 권한 경계·입력 snapshot의 4개 파일, 22개 시험이 통과했습니다. 두 실행의 4개·22개를 합쳐 독립 시험 26개로 계산하지 않습니다. 기존 RED 4개 실패 기록과 중단한 GREEN 로그를 보존했으며, 중단 실행에 생존 프로세스가 없는 것을 확인한 뒤 새 실행명을 사용했습니다. 저장 상한 8GiB는 기존 실행 wrapper로 검사했습니다. DWI-08 전체 상태는 `in_progress`입니다.
