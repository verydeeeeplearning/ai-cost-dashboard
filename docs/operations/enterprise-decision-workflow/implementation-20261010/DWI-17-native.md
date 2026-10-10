# DWI-17 명시 coverage 대사의 native 비용·TCA·안건 평가 연결

2026-10-11 로컬 구현·검증 기록입니다. 기존 v1 비용·원장·snapshot·평가를 보존하면서 명시 수량 범위를 새 정책으로 소비했습니다. DWI-17 전체는 G01·G03·G07과 D02·D04의 최종 소비·검증이 남아 `in_progress`입니다.

## 정책과 고정 문서

명시 coverage가 있는 입력은 `decision-fact-costs/2`와 snapshot version2를 생성합니다. 현재 대사 GET과 native 비용 투영은 같은 `reconcileDecisionServiceInputs`를 사용해 고정 usage hash·업무·기간·단위·수량 상한과 서비스 배부를 확인합니다. 비용 행에서 제외한 입력도 전체 snapshot manifest와 현재 권한 검사에 포함합니다.

동일 경제 사건은 여러 추정·확정·credit을 단순 합산하지 않고 대사한 한 CostLine에 고정합니다. schemaVersion3은 유지하며 `sourceDecisionFact.policyVersion`을1과2로 구분합니다. v2의 `reconciliation.inputs`는 각 참여 청구의 fact ID/key/revision/hash, 매핑 개정/hash, 정정 이력과 제한을 보존합니다. `resultHash`는 고정된 대사 그룹의 지문입니다. 행의 `chargeType=adjustment`는 credit을 포함한 순조정 금액이 음수여도 명시적으로 표현합니다. 비용 view version2의 `reconciliation.groups`에 잔여·대체 추정, 확정, 독립 조정, 좌표 범위와 미확인 사유를 제공합니다.

겹친 범위나 확인할 수 없는 usage 근거는 `knownAmount=null`로 남깁니다. native 행과 TCA·자동 workflow도 확인된 금액 없이 unknown을 유지하며 전체 순위를 만들지 않습니다. 원천100건·추정100원과 확정60건·72원, 서비스 배부60%의 결과는 잔여24원과 확정43원, 합계67원입니다. 수량 좌표는 원천0~100·0~60을 유지하고 이를 해당 서비스만의 처리량으로 확정하지 않습니다.

coverage 없는 기존 입력은 보존한 v1 계산 정책을 사용합니다. `decision-service-costs-v1.ts`는 기존 계산 의미를 유지하며, 과거 snapshot 검증 때 저장된 `costEngineArtifactHash`를 명시적으로 받습니다. 현재 엔진 상수가 바뀌어 과거 snapshot 지문을 다시 쓰지 않습니다. snapshot version1은 v1 계산기로 읽고 version2는 같은 저장 hash로 boundary·ledger 전체를 재현합니다. metadata·조직·모드·경계·원장·입력 지문·정정 사슬 검증은 계속 수행합니다.

v2 원장은 실제 snapshot 부재를 구 원장으로 허용하지 않습니다. materialize는 v2 snapshot을 원장과 같은 transaction에 먼저 capture한 뒤 공통 자료 접근 검사를 수행합니다. v1의 snapshot 도입 이전 원장 호환은 유지합니다. 현재 권한은 native 원천·전체 manifest를 다시 확인하고, 역할 철회 후 원래 자동 평가 key를 재전송해도 파생 금액을 반환하지 않습니다.

## SQL과 엔진 보존

새0064 마이그레이션은 기존 청구 원천 검증 함수를 `_v1`로 보존합니다. v2는 참여 원천마다 기존 full allocation·분류·정정·고정 참조 검증을 수행하고, 고정 usage 범위와 서비스 금액을 최대잔여 방식으로 다시 배분해 정확한 대사 금액을 확인합니다. 겹침과 coverage가 없는 독립 credit 그룹은 미확인을 요구합니다. 서비스 배부금액이 coverage 최소 금액 단위의 정수배가 아니면 거부해 TypeScript 배부 정책과 일치시킵니다. 기존0062·0063 마이그레이션과 저장 payload는 수정하지 않았습니다.

고정 source 파일 `src/domain/tca/decision-fact-cost-source.ts`를 바꾸기 전에 통합 담당이 TCA `e2b887…`와 legacy projection `aed0b3…`의 원본·manifest·실행 bundle을 보관하고 검증했습니다. 이후 통합 담당이 새 TCA `e6cf5a…`와 legacy `3d276b…`를 생성한 뒤 v2 freeze 시험을 수행했습니다. 최종 format 이후 아티팩트 hash와 전체 품질 확인은 통합 기록을 따릅니다.

## 검증 결과

지정한8GiB 제한 실행기로 실제 SQL·HTTP·workflow를 시험했습니다. `dwi17-native-red`의 두 시험은 기존 v1의 추정/확정 충돌로 원장 행이 없어409를 반환해 실패했습니다. `dwi17-native-final-regression`은5개 파일·50 PASS·0 FAIL입니다. 신규 native 시험3개, 현재 접근 unit18개와 기존 자동 workflow7개·snapshot11개·coverage 대사11개를 포함합니다.

실제 저장 자료에서100→60→40과67원, overlap unknown과 전체 순위 부재, 정정·credit의 새69원 평가, 과거 snapshot·원장·평가 hash 불변을 확인했습니다. native 금액을68원으로 변조한 직접 SQL 검증은23514로 거부됐습니다. 현재 역할을 viewer로 바꾼 뒤 원래 key의 재전송은403이며 응답에 `knownPartial`이 없습니다. 보관된 e2b887 엔진으로 생성한 v1 native 원장·snapshot·TCA 문서를 SQL에 고정하고 registry를 통한 현재 조회·권한 검사로 재현했으며 새 v2 평가를 저장한 뒤에도 같은 문서와 hash를 유지했습니다.

추가 경계 회귀 `dwi17-native-edge-green`은 두 사례만 선택해2 PASS이며 기존 세 사례는 선택하지 않았습니다. 별도의 covered 사건 때문에 v2를 사용하는 workflow에 독립 credit-only 사건을 실제 저장하고, 이 행의 금액이 unknown이며 `knownPartial`이 없는지 확인했습니다. 해당 SQL 검증은 unknown을 허용하고0원을 확정한 변조는 거부했습니다. 또한 원천100원·coverage 최소단위10원·서비스 배부1%로 실제 고정 fact와 매핑을 저장했습니다. 서비스 금액1원은 수량 분해 최소단위10원에 맞지 않아 TypeScript 투영과 직접 SQL의0원 변조가 모두 거부됐습니다. 이 검증에서는 제품 source를 바꾸지 않았습니다.

초기 GREEN 중 SQL 컬럼과 PL/pgSQL 변수 이름의 충돌, unknown 금액의 undefined 판별 오류를 고쳤습니다. 임시 진단 spy는 제거했습니다. 별도 회귀의 시험 파일 삽입 줄바꿈 오류도 수정했습니다. 실패 로그를 포함한 기존 증거는 삭제하지 않았습니다.

실행 증거는 [결과](DWI-17-native/result.json)와 `native/dwi17-native-*.log`, `native/dwi17-native-*-result.json`에 있습니다. 전체 typecheck·lint·format·계층·DB 품질 명령과 G01·G03·G07·화면 소비 확인은 통합 담당이 이어갑니다. 실제 고객 연결·환경 변경·운영 DB·배포·stage·commit·push·시연 서버는 변경하지 않았습니다.
