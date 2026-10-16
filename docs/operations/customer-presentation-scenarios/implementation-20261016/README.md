# 고객 시연용 다중 사례 구현 진행

2026-10-16 전체 사례 조회 연결: [60개 화면·메뉴·CSV 연결 기록](docs/operations/customer-presentation-scenarios/implementation-20261016/full-connection-implementation.md)과 source-checkpoint-23.json을 먼저 확인합니다. A~J 각6개를 정상 Next/API/전용 DB로 읽고 60개 검색·10개 유형 메뉴·3페이지·CSV25,236행을 확인했습니다. A02의 보류 사유·조건2개는 정상 서버 재시작 뒤 같은 ID로 복원됐고 감사/평가 수는 불변입니다. 영향 범위24시험과 집중 회귀2시험, 새 격리 생산 빌드가 통과했습니다. 전체21/84기준이며 12개 업무 조작 여정·독립 숫자 대사·J06 강제 중단·성능·전체 품질은 미완료입니다. 실행/저장/복원 경계는 새 기록을 따릅니다. 제품 소스는 미커밋이며 고객 연결·실모델·운영·push·태그·배포는 하지 않았습니다.

비용 변형의 여러 원장·평가 참조는 [구현 기록](cost-bindings-implementation.md)과 source-checkpoint-22.json을 따릅니다. 6개 비용 사례에서 원장/경계/scenario의 조직·개정·해시를 대조하고 모든 변형의 ID·지문을 파일 재개 뒤 보존합니다. 관련7파일40시험·타입·대상lint/서식·계층이 통과했습니다. 소유230개이며 이전225개는 불변이고4개 보완/1개 신규입니다. 전체 실행기·화면·다른 유형의 보조 참조·전체 품질은 남으며 전체5/84기준을 유지합니다.

비용 사례의 실제 원장 참조는 [구현 기록](fixed-targets-implementation.md)과 source-checkpoint-21.json을 따릅니다. 기존 TcaLedgerCommands의 현재 권한·개정 검사를 사용하며 다른 업무의 원장 연결을 거부합니다. 관련5파일33시험·타입·대상lint/서식·계층이 통과했습니다. 소유229개 중 이전223개는 불변이고6개를 보완했습니다. 원장 URI만 정의했으며 해당 화면·전체60개 adapter와 보조 참조·메뉴/12여정/CSV·전체 품질은 미완료입니다. 전체5/84기준을 유지합니다.

단계별 준비·재개 기반은 [구현 기록](seed-coordinator-implementation.md)과 source-checkpoint-20.json을 따릅니다. 실제 자원·계약 API에서 DB 저장 뒤 진행 기록 전 중단과 다음 단계 전 중단을 재현했고, 재개해도 자원·계약·감사가 중복되지 않습니다. 소유229개이며 이전226개는 불변입니다. 관련2파일6시험과 타입·대상lint/서식·계층을 확인했습니다. 현재12개 연결은 preparing이고 전체60개 실행/화면 연결·J06 실제 프로세스 중단은 남습니다. 전체5/84기준을 유지합니다.

실제 Next 화면의 저장·재시작 확인은 [구현 기록](presentation-next-implementation.md)과 source-checkpoint-19.json을 따릅니다. A02에서 브라우저가 저장한 보류 기록·안건 개정·평가·지문이 정상 서버 재시작 뒤 유지됐습니다. 관련6파일42시험과 실제 경계6건·DB닫힘/후검사3회를 확인했습니다. 소유226개 중 이전215개는 불변이며 package.json을 확장했습니다. 전체60개 receipt·메뉴/직접 연결·조건별 공개 근거·업무 기준일·CSV/12여정·J06·새 빌드/전체 품질은 남고 전체5/84기준을 유지합니다.

저장·복원 기반은 [구현 기록](presentation-storage-implementation.md)과 source-checkpoint-18.json을 따릅니다. 파일 준비 기록의 CAS·세션 분리·손상 보존과 전용 디스크 DB의 소유/migration 검사·정상 종료/재개를 관련6파일31시험으로 확인했습니다. 실제 서비스 개정과 감사 건수가 재개 뒤 유지됐습니다. 소유216개 중 이전210개는 불변이며 기존 fixture1개를 명시적으로 확장했습니다. 전체60개 준비·실제 Next 화면·사용자 저장/재시작·전체 품질은 남고 전체5/84기준을 유지합니다.

A02의 정상 API·원장·고정 평가 연결은 [구현 기록](gpu-cost-implementation.md)과 source-checkpoint-17.json을 따릅니다. 공개 권리·원문·인스턴스 시간 단위를 검사하고 A01~A06을 안건6개·TCA12개·workflow6개로 함께 준비했습니다. 관련9파일26시험과 마지막 GPU2시험(중복)을 확인했습니다. 소유211개 중 이전200개는 불변이며 공개 registry/HTTP3개를 명시적으로 확장했습니다. 고객 화면·전체60개 runtime·기능 조건·전체 품질은 남고 수용 기준5/84개를 유지합니다.

A02의 월·피크 GPU 용량 기반은 [구현 기록](gpu-capacity-foundation.md)과 source-checkpoint-16.json을 따릅니다. 입력·출력 합산 처리량 단위를 맞추고 4파일108시험을 확인했습니다. 이전15번 기록의 출력 전용 계산은 진단 이력이며 현재 결과로 쓰지 않습니다. 소유203개 중 기존200개는 그대로입니다. 정상 API·가격·원장/TCA·workflow·고객 화면은 아직 연결 전이며 전체5/84기준·진행 중 목표를 유지합니다.

최신 A06 보완은 [품질과 응답시간의 독립 판정](response-time-implementation.md)과 source-checkpoint-14.json을 따릅니다. 기존 평가기에 선택적 응답시간·통계/전체 범위 제약을 추가하고 A06의 비용44/132USD와 품질/응답 기준 미달·충족 가정을 정상 저장했습니다. API 준비는 안건5개·TCA10개·workflow5개입니다. 핵심71시험·표시28시험·추가 재현4시험과 이전6개 아티팩트 보존·재현을 확인했습니다. 전체5/84기준·진행 중 목표를 유지하며 A02·기능 조건·고객 화면/CSV·전체 receipt/runtime·J06·새 빌드/전체 품질은 남습니다.

최신 API 보완은 [업무별 가격·캐시·배치 연결](model-api-implementation.md)과 source-checkpoint-13.json을 따릅니다. A01·03·04·05의 정상 토큰 비용 API·선택 수치 근거 저장·안건4개·원장/TCA 평가8개·workflow 평가4개를 연결했습니다. 관련8파일61시험과 타입·대상lint·계층이 통과했습니다. A02/A06과 문맥·캐시 조건의 추가 확인, 고객 화면/CSV·전체60개 receipt/runtime·J06·전체 품질은 남습니다. 전체5/84기준·진행 중 목표를 유지합니다.

최신 전환 보완은 [전환 지급 계획과 남은 의무](transition-implementation.md)와 source-checkpoint-12.json을 따릅니다. E03의 조건부 지급 계획300만/510만원·증분210만원, 한 달 운영 중복의 중복 합산 방지, 남은 의무 미확인을 정상 원장3개·TCA 평가3개·workflow 고정 평가1개에 연결했습니다. 기존130개 소유 파일은 불변이며 새 소유 범위는132개입니다. 고객 화면/CSV·전체 receipt/runtime·A전체·J06·새 빌드와 전체 품질은 남고 전체5/84기준·진행 중 목표를 유지합니다.

최신 갱신 보완은 [갱신 기한과 보류 연결](renewal-implementation.md)과 source-checkpoint-11.json을 따릅니다. E06의 두 계약 조건을 정상 안건·고정 평가·보류·작업·홈 조회에 연결하고 한국 시간의 기한 저장 오류를 수정했습니다. 기존126개 소유 파일은 그대로이며 새 소유 범위를 포함해130개입니다. 전체5/84기준과 진행 중 목표를 유지합니다. 고객 화면/CSV·전체60개 receipt/runtime·E03·A전체·J06 중단 복구·새 빌드/전체 품질은 남습니다. 아래 기록은 각 시점의 근거입니다.

2026-10-16. 사용자 지시 “계획에 맞게 전부 구현”에 따라 구현을 재개했습니다. 목표는 [원래 계획](../../../plans/PLAN_customer-presentation-scenarios.md)의 60개 사례·28개 작업·84개 기준 전체입니다. 현재는 다중 사례 준비와 일부 계약 화면 경로를 구현했으며 전체 완료가 아닙니다.

이전 G 구현 기록: G01~G06의 월간 후속 비교와 비용 표현 선택을 정상 원천·명령·저장에 연결했습니다. DB7파일38개 고유 시험과 단위3개, 타입·대상 lint·서식·계층·DB 검사가 통과했습니다. 처음 누락한0086 snapshot은 추가한 뒤 복원20시험을 다시 확인했습니다. 소유103개 파일은 source-checkpoint-07.json, 상세는 [실적 비교 구현 기록](actuals-implementation.md)을 따릅니다. 전체5/84기준만 검증 완료이며 A/E의 남은 경로·고객 화면/CSV·receipt60·디스크 runtime·J06 journal·전체 품질은 미완료입니다.

이전 계약 보완: [계약 분석 기록](contract-analysis-implementation.md)과 source-checkpoint-08.json을 먼저 확인합니다. 8개 계약의 정책·소비·전환을 정상 API로 연결했고 관련 43개 고유 시험이 통과했습니다. E유형 전체와 화면·전체 목표는 미완료이며 수용 기준 5/84개를 유지합니다. 위 G 상태와 아래 기록은 해당 시점의 증거입니다.

이전 선납 보완: [선납 구현 기록](prepayment-implementation.md)과 source-checkpoint-09.json을 확인합니다. 정상 계약 미리보기 API·기존 계약 화면·E02의4개 선납 문서를 연결했고 관련15파일86시험이 통과했습니다. 실제 브라우저·새 생산 빌드와 전체 품질은 미완료이며 전체5/84기준을 유지합니다.

최신 환율 보완: [두 고정 환율 평가](contract-fx-implementation.md)와 source-checkpoint-10.json을 확인합니다. 공식 ECB15일 XML을 보존하고9일/15일의 별도 수집·원장 개정·고정 평가2개를 연결했습니다. 관련7파일21시험과 타입·대상lint·계층이 통과했습니다. 고객 화면·전체 receipt/runtime·전체 품질은 미완료이며 전체5/84기준을 유지합니다.

## 현재 구현

- 12개 업무·8개 부서·10개 유형·60개 사례의 고객 표시 이름과 버전 고정 정의를 추가했습니다. 정의에는 계산 정답을 넣지 않습니다.
- 조직·세션·자료판·업무·사례별 저장 참조 key를 구분했습니다.
- 기존 대상 읽기 유스케이스로 현재 접근을 확인하는 목록 조회와 HTTP factory를 추가했습니다. 이름·유형·부서·상태·기간 검색, 페이지 이동, 반환 직전 접근 재확인을 포함합니다. Next 페이지와 운영 구성에는 아직 연결하지 않았습니다.
- 실제 API로 부서 8개와 업무 12개를 준비하고, 완료 정의·품질/시간 요구를 저장한 뒤 활성 업무 개정에 연결합니다. 같은 입력 재실행은 동일 ID를 반환하고 감사·개정을 중복 생성하지 않습니다.
- 중간 중단 후 재개, 같은 자료판 입력 변경의 충돌, 미등록 부서 거부, 등록 부서의 변경/삭제 거부를 실제 로컬 DB에서 확인했습니다.
- 자원 D유형 6개와 공급 조건 E유형 6개를 실제 API로 준비합니다. 자원 6개·배부 개정 6개·수요/예약 원천 4개, 공급 조건 8개가 저장됩니다. 전체 사례의 화면 연결은 남습니다.
- 여러 고정 사용 개정을 같은 자원·기간·단위로 집계하는 조회 유스케이스와 API를 추가했습니다. 각 원천의 현재 권한을 확인하고 기존 summarizeResourceUsage로 계산합니다.
- 자체 계획 입력의 원문을 보존하는 API를 추가했습니다. UTF-8 실제 바이트·SHA-256·권리·업무/자원 적용 참조와 같은 transaction의 감사를 저장합니다. 이 API는 demo 범위의 user_assumption만 허용하며 실제 고객 자료 수입을 활성화하지 않습니다.

## 발견한 구현 간극과 보완

기존 business-service-repository는 organizationalUnitId가 null이 아니면 UNSUPPORTED_SCHEMA_VERSION으로 저장을 거부했습니다. 이 상태에서는 계획의 8개 부서를 실제 업무에 연결할 수 없습니다. null로 대체하거나 저장 검증을 제거하는 방식은 사용하지 않았습니다.

기존 organizationalUnitId 계약을 뒷받침할 조직·mode별 불변 부서 참조 저장소와 등록 유스케이스를 추가했습니다. 등록과 감사는 같은 transaction입니다. 업무 저장·복원은 참조의 현재 조직·mode를 대조합니다. 정식 추가 migration은 0085_enterprise_organizational_unit_references이며 DB trigger도 미등록/다른 범위 참조와 원문 수정을 차단합니다. 운영 DB에는 적용하지 않았습니다.

기존 계획의 “새 테이블은 기본안에서 필요하지 않음”은 위 실제 소스 근거에 따라 이 참조 저장소 1개에 한해 보완합니다. 원래 60개 사례와 수용 기준을 줄이지 않습니다.

자원 입력의 근거를 링크만으로 저장한 첫 시도는 VALIDATION_FAILED로 거부됐습니다(resource-seed-green.log). 기존 저장소는 링크에 확인된 상세 내용을 부여하지 않습니다. 저장 검증을 완화하지 않고 기존 RecordEnterpriseEvidence의 native 원문 저장 경로를 정식 API에 연결했습니다.

계약 저장소는 자체 가정을 견적 근거로 받아들이지 않았습니다(contract-seed-green.log). 견적·체결 조건을 그대로 유지하고, demo의 hypothesis 상태에서만 업무에 적용한 자체 가정 원문을 검증하도록 추가했습니다. 출처·적용·원문 보존·현재 이용권과 같은 조직/mode를 확인합니다. 견적 승격 거부와 이용권 변경 뒤 재실행 충돌도 시험했습니다.

## 검증 기록

운영 B 유형 6개는 실제 API·DB에서 준비하고 재조회했습니다. 수요 증가의 기준 모델을 포함한 운영 모델 7개, 수요 정책 7개, 재투입 계획 1개가 저장되며 운영 개정은 16개입니다. 확보 60시간 중 40시간의 계획 사건을 저장한 뒤 추가 30시간 요청은 422로 거부합니다. 같은 입력 재실행은 기록·개정·감사 수를 늘리지 않습니다. 대응 로그는 operating-seed-green.log이며 브라우저 연결은 아직 검증하지 않았습니다.

2026-10-16 중간 묶음 검사는 14개 파일·108개 시험이 통과했습니다(checkpoint-regression.log). 대상 lint도 통과했습니다(checkpoint-lint.log). 이는 이번 기초 구현과 운영 B 사례의 검사이며 전체 60개 사례·전체 품질의 통과가 아닙니다.

자원·계약의 추가 회귀는 6개 파일·14개 시험이 통과했습니다(resource-contract-regression.log). 60/30/미배분10%, 2:3:5 가중 배부, 101원의 34/34/33 분배, 수요/예약110 대 용량100과 기술 성능 미확인, 같은 원천의 정책 개정, 실제 원문 바이트 재조회, 잘못된 pool/중복 개정·고객 범위·본문 크기 거부를 확인했습니다. 공급 조건 8개는 모두 hypothesis이며 체결 시각·확정 지급 의무를 만들지 않습니다. 반복 준비 시 기록·개정·감사 수가 늘지 않습니다. 자료 준비 명령의 customer 본문 차단은 RED 후 2개 통과로 확인했습니다(seed-scope-red.log, seed-scope-green.log).

D04의 F 공유 조합, E유형의 전환 시점·환산·선납 정책 계산과 화면 연결은 아직 미완료입니다. “18개 사례 완성”으로 합산하지 않습니다. 목록 계약도 전체 receipt가 준비되기 전에는 ready로 표시하지 않습니다.

| 범위 | 결과 | 증거 |
|---|---|---|
| 최초 정의 계약 RED | 모듈 부재로 실패 | catalog-red.log |
| 정의·목록·HTTP 입력 | 25개 통과 | target-kind-green.log |
| 잘못된 대상 종류 RED | 계약 화면에 안건 ID를 연결해도 통과하던 문제 재현 | target-kind-red.log |
| 실제 업무 대상 조회 | 3개 통과 | target-db-green.log |
| 부서 연결 전 API seed | 버전 오류 2개 재현 | service-seed-green.log |
| 부서·업무·재개·불변 | 실제 DB 9개 통과 | seed-recovery-green.log |
| 완료 정의 연결 RED | outcomes와 활성 개정 부재 재현 | service-outcomes-red.log |
| 완료 정의·요구·활성 업무 seed | 실제 DB 6개 통과 | service-outcomes-green.log |
| 관련 기존 업무 API/저장소 | 17개 통과 | first-batch-db-regression.log |
| 관련 단위·감사 계약 | 69개 통과 | first-batch-unit-regression-green.log |
| 타입 | 최신 검사 통과. 앞선 감사 표시 누락과 별도 pipeline 시험 오류의 관측 로그도 보존합니다. | checkpoint-typecheck.log |
| 계층 | 2,557개 모듈 검사 통과 | checkpoint-architecture.log |
| DB migration·schema 대사 | 통과 | org-units-db-check.log |

기존 시험의 테이블명 잘못 사용으로 발생한 실패도 target-db.log에 보존했습니다. 해당 시험 도구를 실제 business_services 테이블로 수정했으며 제품 Agent 행동 실패로 분류하지 않습니다. 표의 결과는 각 로그에 대응한 소스의 범위이며 새로운 UI 전체나 60개 계산 사례가 통과했다는 뜻이 아닙니다.

현재 소유 범위 묶음은 11개 파일·53개 시험이 통과했습니다(presentation-current-regression.log). 최신 타입·소유 lint·서식도 통과했습니다(presentation-current-typecheck.log, resource-contract-final-lint.log, resource-contract-final-format.log). 직전 타입 검사의 시험 query 결과형 누락은 수정했고 실패 로그도 보존했습니다. source-checkpoint-01.json은 이 시점의 소유 소스47개와 증거를 연결합니다.

## 기준선·실행 경계

baseline.json은 코드 4,105개 파일의 hash와 미커밋 목록을 기록합니다. storage-baseline.json은 과거 보호 root와 현재 output/.data/.next를 합친 약31.7GB를 기록합니다. 링크는 따라가지 않았고 해당 경로를 목록으로 남겼습니다. 정리·삭제로 한도를 맞추지 않았습니다. 테스트는 격리 PGlite·실제 route factory/UoW이며 인증은 로컬 fixture입니다.

기존 소스의 수정 전 원문은 before-organizational-units/에 보존합니다. 이 자료는 복원 참고용이며 현재 제품 소스나 실행 입력이 아닙니다. 현재 다른 작업의 변경을 포함한 dirty 파일을 원복하거나 일괄 커밋하지 않습니다. 실제 고객 데이터·외부 API·실모델·결제·발송·운영 배포·push는 실행하지 않았습니다.

추가 회귀의 첫 실행은 다른 시험이 남긴 scripts 링크 때문에 시작 전에 TEST_STORAGE_LINK로 중단됐습니다(resource-access-regression.log). 관련 node 실행이 없음을 확인한 뒤 링크 객체만 output/presentation-link-preservation-20261016/9ec247ab-3b1a-4b60-a17c-8a003974a991/scripts-link로 보존했습니다. preservation.json에 원위치·대상을 기록했으며 대상 디렉터리는 따라가거나 변경하지 않았습니다. 이후 원문 검증 시험이 통과했습니다(resource-access-final-green.log). 계약 저장소의 수정 전 원문은 before-contract-assumptions/에 보존합니다.

## 다음 구현

1. 60개 사례의 원시 입력을 각 기존 엔진·정식 저장 대상에 연결합니다.
2. 공개 참조·관측·공유 자원·계약·투자·상품·검토 상태를 준비하고 전체 seed receipt를 완성합니다.
3. 디스크 저장과 로컬 Next 실행을 조립하고 목록·기존 상세·메뉴·세션 복원을 연결합니다.
4. 고객 표시 문구·일반 출력·복원을 정리합니다.
5. 60개 개별 탐색·12개 조작 여정·반응형·성능·공통 품질과 84개 기준을 실제 증거로 대조합니다.


## 투자 조합 후속 진행

초기 F01~F05는 실제 안건5개·고정 평가5개와 조합5개·고정 평가5개를 준비합니다. 공유 기반 S는 D04의 실제 자원 원천을 참조하며 같은 사건의 cash/period_cost를 구분합니다. 직접 투자비1,100만원·공수150시간, 현금 한도1,000만원 초과, 역할 한도120시간 초과, 필수 S 누락, 배타 대안 동시 선택 거부와 반복 준비의 중복 방지를 확인했습니다(portfolio-cost-scope-green.log). 전체 상태는 품질·운영 TCA 미확인으로 unknown이며 실현 ROI를 주장하지 않습니다. 이 시점에는 F06 할인·다년 현금과 화면 연결이 남았습니다. 아래 F06 후속 기록이 최신입니다.

처음에는 S의 근거를 업무에 적용하고 안건은 자원을 대상으로 잡아 NOT_FOUND가 발생했습니다. 기존 대상 검증을 유지하고 실제 자원 개정에 근거를 적용하도록 수정했습니다(portfolio-seed-diagnostic.log, portfolio-source-green.log). 이어 직접 비용 범위를 명시한 현금 한도에서는 금액이 calculated이고 전체 경제성은 unknown인 것을 확인해 시험의 범위 기대를 바로잡았습니다. typecheck의 common 배열 타입 누락을 수정했고 portfolio-current-typecheck.log가 통과했습니다.

F06 후속: 원래 5개만 생성하던 RED를 확인하고, 장기 구축 안건과 여섯 번째 조합을 추가했습니다. 2년간 임대 유지의 연말600만원×2와 구매1,000만원을 자본 계획2개에 각각 저장합니다. 현재 엔진의 증분 현금은200만원이며, 할인율 누락은NPV unknown, 연10% 계획은NPV413,223.140495867769원입니다. 원문 입력과 두 정책을 보존하고 실제 구매·지급·회계 승인으로 올리지 않습니다. 6개 조합의 반복 준비와 고정 평가·NPV 검증이 통과했습니다(portfolio-long-term-green.log). 화면 연결은 남습니다. 자본 계획의 자체 가정 원문도 읽을 수 있도록 계약과 공통 검증을 추출했으며 기존 견적·체결 조건은 유지합니다.

## 처리 권한 후속 검증

처리 권한을 denied로 바꾼 후에도 자본 계획의 새 NPV 계산이200으로 반환되는 실패를 재현했습니다(portfolio-processing-rights-red.log). 새 계산용 getCapitalRevisionForProcessing을 읽기 포트와 실제 저장소에 연결해 read/process/internal_report를 확인합니다. 계산 후에는 현재 접근과 처리 권리를 다시 조회합니다. 과거 열람은 기존 읽기 경로로 유지합니다. RED 후 해당 실제 API 시험과 자본·계약 관련6파일12시험이 통과했습니다(processing-rights-regression.log). 기존 public 참조를 포함한 전체 권리 소비 검증은 후속 CDP-06/J06 범위입니다.


## 상품·매출 및 공개 요금 후속 진행

I01~I06은 정식 observation/revenue HTTP factory와 DrizzleEnterpriseObservationUnitOfWork를 사용합니다. 별도 결과표를 INSERT하지 않습니다. I01/I03/I04는 같은 상품의 세 개 개정이며 I02·I05·I06은 각각 별도 상품입니다. I05는 U11, 나머지는 U12에 연결합니다. 월별 완료 정의는 U11 10월·U12 9월/10월을 실제 저장하며 모든 업무에 고객지원 profile을 복사하지 않습니다. 등록 시각을 과거로 바꾸지 않았습니다.

기존 계산 엔진의 독립 oracle은 I01 매출280,000원/범위 이익130,000원, I02 구간 매출150,000원, I03 할인·환불 후 매출250,000원, I04 지원비를 포함한 범위 손실50,000원입니다. I05는 계정100개와 완료 건의 환산이 없으면 UNIT_MAPPING_UNKNOWN으로 저장·조회합니다. 정상 개정으로 계정당10완료를 명시한 뒤에만 완료1000건·완료당150원을 계산합니다. 과거 미확인 개정도 보존합니다.

I06은 9월의 같은 상품·정의·기간·단위에 예상280,000원과 매출 기록250,000원을 연결합니다. 추가 환불5,000원을 기존 검증/확정 경로로 정정해 새 기록245,000원을 만들며 원 기록250,000원을 보존합니다. 두 원문 raw_bytes와 hash를 직접 대조했습니다. datumBasis=assumed와 syntheticDependency를 유지하고 result.observedRevenue는 null입니다. mapping ID는 완료 정의 ID를 재사용하지 않고 자체 입력 문서에 고정한 parser/필드 매핑을 가리킵니다.

저장 계층은 이전에 환산이 없는 상품을 거부했습니다(commercial-unmapped-api-red.log). 업무·정의·기간 경계는 그대로 두고 이 미확인 상태의 저장을 허용했습니다. 기존 도메인의 unknown 결과를 사용하며 환산값을 임의 생성하지 않습니다. 고객지원 고정 profile의 기존 네 단위 계약은 원문 hash가 같습니다(commercial-legacy-profile-preservation.json).

새 매출 비교는 처리 권한 철회 후에도200을 반환하는 문제가 있었습니다(commercial-current-rights-red.log). 현재 read/process/internal_report 권리와 사용 가능 상태를 확인하고 응답 직전 새 snapshot에서 다시 대조합니다. 과거 원문 열람은200, 새 계산은403 EVIDENCE_ACCESS_REVOKED입니다. 계산 중 권한이 바뀐 경우도 실제 DB에서 확인했습니다. 이 보완은 전체 제품의 이용권 감사 완료를 뜻하지 않습니다.

공개 가격은 [Anthropic 공식 가격표](https://platform.claude.com/docs/en/about-claude/pricing)의 Haiku4.5/Sonnet4.6 숫자14항목을 별도 고정 자료판으로 추가했습니다. 일반 입력/출력, 캐시 읽기·5분/1시간 쓰기, 배치 입력/출력을 구분합니다. 원문 문서의 포괄 라이선스를 허용한 것으로 기록하지 않으며 수치·조건 참조 범위를 명시합니다. 기존 두 단가 기반 공수 모델은 캐시/배치 입력을 거부하고 전용 billing mix 계산이 필요하다고 반환합니다. A유형의 전체 계산·저장·화면은 아직 연결하지 않았습니다.

처음 공개 API 고정 DB 검사는 billingMode 누락으로 제한 상태가 되어 실패했습니다(api-price-db-regression.log). 필요한 적용 조건을 추가한 뒤 기존 공개 자료 준비·현재 권리 검사·귀속 표시에 실제 DB5개 시험이 통과했습니다(api-price-db-green.log). 상품 회귀는5파일16시험(commercial-regression-01.log), 후속 원문/권한 동시 변경과 공개 가격 DB는2파일8시험(commercial-price-db-green.log)입니다. 상품 모듈 부재·단위 enum 부재·조건부 단가 guard 부재의 RED와 초기 타입 오류도 보존합니다.

최신 대상 lint와 계층 검사2574개 모듈은 통과했습니다. Prettier의 첫 소유 파일 검사는 지원하지 않는 SQL parser 때문에 종료1이었으며 SQL을 수정하거나 검사 성공으로 바꾸지 않았습니다. 지원 형식 검사는 별도 로그로 기록합니다. 전체 coverage/build/browser/platform 품질은 이번 묶음에서 실행하지 않았습니다.


## 전체 비용 C01~C06 후속 진행

C01~C06은 기존 TcaLedgerCommands와 TcaEvaluations의 정상 저장/preview/freeze API를 사용합니다. 입력7을 사용하는 얇은 준비 helper를 추가했으며 새 계산 엔진은 만들지 않았습니다. 기본 릴리스는 기존 입력 계약의 식별자만 유지하고 periods/workloads/selection은 비웁니다. 비용·업무량·공수를 구형 고객지원 기본값에서 가져오지 않습니다. 원시 비용, 범위, 인식 정책, 누락 항목, 현재 권리를 저장한 뒤 기존 엔진의 결과를 고정합니다.

- C01은 API350,000원의 확인된 계획 부분합과 검수·운영 미확인을 저장합니다. 총액은unknown이고 부분합은350,000원입니다.
- C02는 구축12,000,000원의 예정 지급과24개월 사용 기간을 구분합니다. 현금 경계12,000,000원, 명시한 equal_months 정책의10월 기간 원가500,000원, 부분 기간 인식 정책이 없는 개정의unknown을 별도 고정 평가로 보존합니다. 이 경계는 구축비이며 전체 운영 TCA·실제 지급·회계 승인으로 확대하지 않습니다.
- C03은 E03의 실제 저장된 가정 계약2개를 재조회하고 기존/신규 월 금액1,000,000원/700,000원을 참조합니다. 별도 자체 계획 입력으로 이관200,000원과 해지2,000,000원을 더한10월 전환 범위는3,900,000원,11월 정상 운영 범위는700,000원입니다. 각 비용은 as_reported의 명시적 계획 인식 가정입니다. 가정 계약의 현금을 확정 비용·법적 의무로 인정한 결과가 아닙니다.
- C04는 D05의 실제 GPU 원천과 U09 배부를 정상 API로 연결합니다. 공유 자원 ledger를 생성한 뒤 동일 사건의 공급 설명을included_in_other로 개정해1,000,000원을 한 번만 합산합니다. 두 표현을 다시 별도 비용으로 변경하는 요청은422입니다. GPU 원천을 새로 만들거나 현금·기간 원가를 함께 더하지 않습니다.
- C05는 USD1,000의 원통화를 보존합니다. 환율 없는 입력은기존 unit charge의CHARGE_FX_REQUIRED로unknown입니다. 기존 고정 ECB 자료→수집 실행→불변 public reference→업무 적용→TCA의 정상 경로를 사용합니다. 2026-10-09 공개 교차값의고정12자리율1341.486703551669에 따른 KRW비용은1,341,486.703551669원입니다. 이는 거래 환율·수수료·미래 환율이 아닌 공개 참고값입니다.
- C06은 API300,000원·운영200,000원에 교육·보안 미입수를 남깁니다. 부분합500,000원의과거 평가를 유지하고, 보안120,000원·교육80,000원을 추가한 같은 원장의 새 개정에서700,000원을 계산합니다.

이번 준비는 자원6개·공급 조건8개를 재사용하며, TCA원장11개 identity와 고정 평가11개를 만듭니다. 6사례의 의미 차이와11개 하위 평가를 구분합니다. 새로운 seed는 같은 조직·demo의 입력7 TCA 경로만 허용하고 customer/다른 조직/다른 API경로의 중첩 본문을 거부합니다(tca-seed-scope-red.log, cost-seed-first-green.log). 첫 value-object 재파싱 오류는cost-seed-first-green.log에 보존했고 HTTP 문자열 변환을 사용하도록 수정했습니다. 엄격 schema는 완화하지 않았습니다.

6사례의 산술·unknown, 실제 원천 ID·사건·포함 관계, 과거/새 평가, 멱등, 중복422·stale409·읽기 전용403과 공개 원천의 현재 처리 권리를 실제 API/메모리 DB에서 확인했습니다(cost-source-rights-green.log). 처리 권한을 철회해도 과거 고정 평가는200으로 읽고 새 계산은403 EVIDENCE_ACCESS_REVOKED입니다. 화면·일반 CSV·전체60사례 검증은 아직 남습니다.


비용 후속 검증: 9파일28시험이303.47초에 통과했습니다(cost-and-existing-seeds-regression.log). 최신 타입은cost-typecheck-final-02.log가exit0이며 앞선 의도적 잘못된 HTTP 본문 fixture의 반환형 오류를 보존했습니다(cost-typecheck-final.log). 타입 전용 수정으로 본문·oracle·제한 시간은 바꾸지 않았습니다. 대상lint(cost-lint-final.log), 계층2576모듈/14810의존(cost-architecture.log), SQL을 제외한 소유 지원 형식(cost-owned-format.log)이 통과했습니다. 전체75개 소유 파일 중 checkpoint03 이후 변경한 기존 파일은 준비 명령·그 시험·공통 fixture의3개뿐입니다. 그 외69개 이전 소스와 고객지원 고정 profile은 보존했습니다. 새 제품 파일2개·DB 시험1개를 추가했으며 기존 TCA 엔진·schema·권한 정책·저장소를 완화하지 않았습니다.


## 월간 관측 36개와 품질 H01~H06

12개 업무의 2026년 7~9월 자료를 일반 측정 API와 기존 TCA 평가로 준비합니다. 공급 경로는 [데이터 구성과 저장](../../../plans/customer-presentation-scenarios/03-data-and-seeding.md)의10절에 명시했습니다. 기존 고객지원 profile을 다른 업무로 치환하지 않습니다. 모든 자료는 내부 dataMode=demo, datumBasis=assumed, sourceKind=user_assumption을 보존합니다. 실제 모델 호출 trace를 생성하거나 실제 고객 실측으로 승격하지 않았습니다.

월 집계는 업무마다 정의한 요청/건 단위와 모집단을 사용합니다. U02의 월 모집단은200,000건이며 U12의1,000건과 구분합니다. 품질·공수의 계획과 실적은 같은 자료 identity의 고정 개정으로 연결합니다. 최초 구현은 같은 창의 별도 identity를 만들려다 기존 unique 제약으로 거부됐습니다(monthly-seed-first-green.log). DB 제약을 유지하고 정상 개정 경로를 사용했습니다. U06의8월 실적은null이고 계획은 유지합니다. U05의9월 비용1,200,000원과 정정1,100,000원의 원장·평가는 모두 보존합니다.

월간 원시 입력에 호출 수, 호출당 입력/출력 토큰, 역할별 공수, 공급 비용 집계와 mapping UUID를 고정합니다. 원천 설명의 등록 시각은 재실행마다 달라지는 입력으로 넣지 않았습니다. 실제 등록 시각은 capture/개정의 정상 metadata에서 조회합니다. 1시간이 지난 뒤 같은36개 묶음을 다시 준비해도 측정 수입142개·비용 평가72개와 감사 수가 늘지 않았습니다(monthly-revision-green.log).

H01은1,000건 중 품질 통과900건, H02는 품질980건·SLO850건·공동840건입니다. 개별 점수 한도와 집계 합격률을 서로 다른 기존 필드에 저장합니다. 합격률이 있는 요구는 기존 contractVersion=token-supply-chain/1 계약으로 등록합니다. 버전 표시 누락의 거부는quality-seed-first-green.log에 보존했습니다. H03은1,000개 업무 ID와1,250개 시도 row를 저장하고 기존 summarizeOutcomeMeasurements가 최종950건을 반환합니다. H04는 자동 초안·최종990건·사람 재처리2,400분을 분리합니다. H05의 두 모집단은 다른 완료 정의를 사용하며 표본 자료의 전체 성과는SAMPLE_SCOPE_INCOMPLETE입니다. H06은 기준10,000분과대안6,400분을 저장하고, 현금/투자 근거가 없는 기존 경제성 평가의 value/ROI를unknown으로 유지합니다. 확보60시간을 돈으로 환산하지 않았습니다.

경제성 평가 API는 observation view wrapper가 아닌 개정 자체를 반환합니다. 최초 DTO 오류를quality-contract-green.log에 보존했으며 정상 응답 schema로 읽도록 수정했습니다. 현재 검사에서는 실제 raw_bytes/hash 재대조, 중복 원문 row와 다른 모집단의422 거부, 읽기 전용 역할의403, 현재 입력 재준비의 감사 불변을 확인했습니다. 4파일11시험이103.38초에 통과했습니다(monthly-quality-regression.log). 타입·대상lint·계층2580모듈/14858의존과 소유 지원 형식 검사도 통과했습니다.

과거 계획의 asOf는 자체 가정 원문의 기준일입니다. 원문에는platformFrozenBeforePeriodConfirmed=false를 유지하며 실제 등록·평가는 현재 시각에 저장합니다. 이를 월 시작 전 플랫폼 고정의 증거로 쓰지 않습니다. G유형의 정식 실적 비교와 기간 전 고정 시간 계약, H유형의 고객 화면 판정·CSV·탐색은 남습니다. CDA-052는12개 업무의 공급 방식과 기존 profile 보존만 검증 완료로 기록했습니다. 다른 기준을 일괄 완료로 바꾸지 않았습니다. 전체 제품 품질·브라우저·디스크 재시작 검증도 아직 완료하지 않았습니다.
