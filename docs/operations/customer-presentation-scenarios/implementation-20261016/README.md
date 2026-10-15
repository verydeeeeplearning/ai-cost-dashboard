# 고객 시연용 다중 사례 구현 진행

2026-10-16. 사용자 지시 “계획에 맞게 전부 구현”에 따라 구현을 재개했습니다. 목표는 [원래 계획](../../../plans/PLAN_customer-presentation-scenarios.md)의 60개 사례·28개 작업·84개 기준 전체입니다. 현재는 기초 계약과 업무 준비 경로를 구현한 상태이며 전체 완료가 아닙니다.

최신 상태: 운영 B·자원 D·공급 조건 E·투자 조합 F의 원시 자료 경로를 준비했습니다. 조합 F01~F06은 실제 API의 저장·고정 평가·반복 준비를 확인했습니다. 처리 권한 철회 후 새 NPV 계산은422로 거부하고 과거 원문 열람은200으로 유지합니다. 최신 관련6파일12시험·타입·대상lint·계층 검사가 통과했습니다. source-checkpoint-02.json이 소유56개 파일과 검증을 연결합니다. 고객 화면·전체60사례·84기준 완료가 아닙니다.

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
