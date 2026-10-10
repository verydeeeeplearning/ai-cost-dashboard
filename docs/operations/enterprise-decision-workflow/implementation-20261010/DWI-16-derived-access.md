# DWI-16 전체 입력 snapshot의 파생 접근 검사

2026-10-11 로컬 구현과 검증 기록입니다. 실제 고객 연결과 운영 반영을 완료했다는 뜻이 아닙니다.

새 native TCA 비용 행의 `sourceDecisionFact`는 채택한 원천만 가리킵니다. 그러나 입력 지문과 합성 의존은 비용에서 제외한 계약·공수 등을 포함한 전체 입력 manifest에서 계산합니다. 기존 파생 접근 검사는 채택한 행만 확인해 제외된 원천의 현재 자료 권한이 누락될 수 있었습니다.

`DecisionServiceInputSnapshotReader.getByBoundary(scope, boundaryRevisionId)`를 추가했습니다. DB 구현은 조직·자료 모드·경계로 조회하고 중복 경계를 거부합니다. `getByLedger`를 다시 사용해 문서·행 메타데이터, 원장·경계, 전체 manifest와 hash를 기존과 같은 방법으로 검증합니다. 전체 manifest의 자료 종류는 `requiredReferences`에서 얻습니다. 통합 lint:arch에서 snapshot 포트가 use case 반환 타입과 비용 조립 모듈을 참조하는 타입 순환 2건을 확인했습니다. 공통 Entry·FactRef·InputManifest·CostSelection 타입을 `dtos/decision-service-inputs.ts`로 분리하고, snapshot 포트는 DTO에만 의존하도록 고쳤습니다. 비용 선택 타입의 기존 export는 그대로 제공하며 계산 동작은 바꾸지 않았습니다. 사실 검증 저장소에는 snapshot 조회를 넣지 않아 snapshot 검증이 원장·사실 검증으로 돌아가는 순환을 만들지 않습니다.

공통 `tcaDecisionInputReferences`는 채택한 사실의 검증 결과에 전체 snapshot의 자료 참조를 더합니다. snapshot의 조직·모드·경계와 비용 행의 입력 지문이 다르면 `INTEGRITY_VIOLATION`으로 거부합니다. native 행이 있는데 snapshot reader가 없으면 `ENGINE_VERSION_UNAVAILABLE`로 거부합니다. 실제 저장소가 null을 반환하는 snapshot 도입 이전의 원장은 기존 사실 참조 검사로 호환합니다. 일반 TCA 접근과 Enterprise Review의 직접·재귀 지원료 원천 검사가 이 함수를 사용합니다. TCA 조회·평가·고정·지원료·workflow 소비자는 기존 공통 접근 경로에서 전체 자료의 현재 권한을 확인합니다.

현재 materialize는 비용 행이 없으면 `VALIDATION_REQUIRED`로 거부합니다. snapshot 저장소도 빈 원장과 native 참조가 없는 행을 거부하므로 모든 원천이 제외된 빈 native snapshot은 현재 저장할 수 없습니다. 이 경계를 유지하며 일반 수동 원장에 추가 snapshot 조회를 넣지 않았습니다. 향후 빈 native snapshot 저장을 허용한다면 이 접근 검사도 함께 바꿔야 합니다.

현재 TCA·decision-workflow engine manifest와 TCA archive manifest를 확인했습니다. 이번에 수정한 접근 검사·snapshot reader·Review 파일은 엔진 pin에 포함되지 않아 계산 엔진 ID나 archive 파일을 바꾸지 않았습니다. 기존 source-manifest 시험 기록은 보존했습니다.

검증은 지정한 8GiB 제한 실행기로 수행했습니다. `snapshot-rights-unit-red`는 제외 계약·reader 부재·조직/모드/경계/지문 불일치 보안 시험에서 9 FAIL, 기존 8 PASS였습니다. `snapshot-rights-unit-green`은 17 PASS입니다. `snapshot-rights-review-contract-green`은 unit 17개와 신규 실제 DB 2개, 합계 19 PASS입니다. 직접·재귀 지원료 Review의 전체 조회와 보고서 권한 투영도 계약 권한 철회 뒤 false를 반환합니다. 실제 DB 시험은 채택한 billing 행만 있는 원장에 전체 contract manifest가 저장되고, 경계 조회의 조직·모드 격리와 현재 계약 권한 철회가 TCA 조회·처리를 차단하는지 확인했습니다. 별도 실행 `snapshot-rights-integration-green`에서 기존 `decision-input-snapshots.test.ts` 11개는 PASS였습니다. 신규 fixture의 두 실패는 usage 근거 누락과 contract가 costExclusions에 포함된다는 잘못된 기대를 고쳐 해결했습니다. 기존 시험 파일은 수정하지 않았습니다.

증거는 [검증 결과](derived-access/result.json)와 `native/snapshot-rights-*.log`, `native/snapshot-rights-*-result.json`에 있습니다. 전체 typecheck·lint·format은 통합 담당이 실행합니다. 실제 고객·환경 변수·운영 DB·사용자 시연 서버·stage·commit·push는 작업 범위에서 제외했습니다.
