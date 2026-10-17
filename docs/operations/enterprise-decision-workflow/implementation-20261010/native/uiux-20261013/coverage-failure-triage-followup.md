# 커버리지 실패의 후속 원인 대사

부모의 집중 RED `run-84c4c5df-694a-48b4-aa83-1b1782254856/final-quality-fixture-red.log`와 result를 읽었습니다. 결과는 **5파일·9실패·39통과·exit1**, 종료 시각은2026-10-13T23:32:14Z입니다. 이전 전체coverage의 정상 완료를 뜻하지 않습니다. 원 전체 실행의 소유 프로세스 중지·sourceUnchanged·보존 완료는 부모의 종료 기록과 별도로 유지합니다.

이 검토는 읽기 전용입니다. 제품·시험·fixture·engine·pin·document·hash를 수정하거나 시험·서버·build를 실행하지 않았습니다. 이전 조사 보고서는 보존하고 이 파일만 추가했습니다.

## 1. 앞선 두 후보의 실제 오류 확인

| 시험 | 집중 RED의 직접 오류 | 현재 판단 |
| --- | --- | --- |
| decision-review-view4개 | manage-decision-review mock에 readDecisionReviewEvaluation export가 없다는 Vitest 오류입니다. 권리 오류 assertion도 이 다른 오류를 받아 실패합니다. | 앞선 부분 mock 제안의 원인을 확인했습니다. importOriginal/importActual로 실제 helper를 유지하고 ManageDecisionReview.list만 대역으로 두는 최소 시험 수정안이 맞습니다. 원 금액·권리·clock assertion을 유지합니다. |
| supply-chain-fixed-proof-snapshot2개 | decision-case-repository.ts:592의 자식 row owner 없음으로 INTEGRITY_VIOLATION입니다. validateSupplyChain:176의 listAlternativeRevisions 경로입니다. | 모든SQL에 평가 row를 반환하는 대역과 실제 대안 목록 계약이 맞지 않습니다. 정확한 scope·안건 개정에 canonical 대안 목록을 반환하는 spy로 맞춥니다. 실제 proof/cache/parser를 성공 대역으로 바꾸지 않습니다. |

이제 오류 종류와 stack은 확인됐지만 아직 제안 수리를 적용하거나 GREEN을 실행하지 않았습니다. 수정 뒤 새로운 오류가 드러날 가능성을 이번 조사로 배제하지 않습니다.

## 2. 저장 크기 시험: 승인 상한과 오래된 기대값

대상은 `test/unit/support/enterprise-test-storage-byte-count.test.ts:128~145`입니다. 실패는 maxTotalBytes의 **40GiB 기대와48GiB 실제 값** 차이이며, 다른512MiB·8개·16GiB 값은 같습니다.

UI baseline의 `0a637158…bin`과 현재 enterprise-test-storage-budget.mjs를 비교했습니다. 실제 차이는 maxTotalBytes40→48GiB 한 곳입니다. 사용자 승인48GiB와 storage-cap-48gib-approval 기록에 따른 변경입니다. 자료 삭제·상한 자동 확대나 guard 우회는 아닙니다.

**최소 시험 수정안:** 이름·기대 maxTotalBytes·가상 파일의 정확한 경계 크기·허용 logicalBytes를48GiB로 맞춥니다. 정확한48GiB는 허용하고 예약1byte를 더하면 TEST_STORAGE_TOTAL로 거절하는 원래 경계 assertion을 유지합니다. 512MiB·8개·최소여유16GiB와 링크·ENOENT외 오류·정확한합계·동시32개 조건은 그대로 둡니다. 필요하면 함수의 명시적 maxBytes40GiB 인자도 기존 작은 경계를 거절하는지 보존할 수 있습니다. 이는 기본 승인 상한을40으로 되돌리는 뜻이 아닙니다.

**분류:** 이번 UI 작업과 직접 연결된 승인 설정 변경의 시험 기대값 정리입니다. 현재 설정의 제품 결함이나 이전부터 실패하던 시험으로 분류하지 않습니다.

## 3. 검토 작업 목록: 평가 형식 필드 없는 fixture

대상은 `test/unit/application/enterprise/review-work-items.test.ts`의 첫 양성 시험입니다. 실제 오류는 `ManageDecisionWorkItems.reviewTarget:129`의 `evaluation.document.format`을 읽을 때 document가 없다는 TypeError입니다.

fixture의 evaluation은 id·caseRevisionId만 가진 객체입니다. getWorkflowById의 현재 저장 평가 계약에는 document가 있습니다. 실제 코드는 supply-chain 형식일 때 추가 고정 문맥을 검증하고, 기존 workflow 형식이면 기존 고정 평가의 작업 연결을 사용합니다. 나머지3개 시험은 더 이른 거절 경로를 검사해 통과했습니다.

**최소 시험 수정안:** workflow 평가 대역에 실제 해당 분기를 식별하는 document.format=`ai-cost-dashboard/decision-workflow-evaluation`을 제공합니다. 이 시험이 필요한 것은 고정 안건·평가 연결과 일반 관리 금지이므로 형식 판별에 필요한 헤더를 명시하고, 완전한 문서 parser/hash를 시험한 것으로 주장하지 않습니다. 현재 타입을 엄격하게 맞추려면 기존 workflow 양성 fixture의 원문을 사용합니다. 임의의 supply-chain 문맥을 만들어 분기를 바꾸지 않습니다.

첫 양성의 review_request·canManage=false·serviceId·targetRevisionId·sourcesVisibility=complete와 나머지 개정 불일치·원천 권리 거절·일반 변경/재전송 거절·무쓰기는 유지합니다. 제품 코드에 document가 없으면 무조건 legacy로 처리하는 fallback을 추가할 근거는 없습니다.

**분류:** 공개 저장 평가 호출 계약과 최소 대역의 불일치입니다. 이 use-case와 시험은 UIX owned 범위 밖이며 정확한 시작 전 copy도 찾지 못했습니다. 이번 UI 신규 회귀나 과거부터 있던 실패라는 시간적 분류는 확정할 수 없습니다.

## 4. V5 portfolio 행렬: fixture 기대값과 중앙 dispatcher를 분리

실패는 `v5-format-reader-matrix.test.ts:49`의 헤더 비교입니다. 시험은 portfolio version1/enterprise-portfolio-1.0.0을 기대하지만 `createV5FixedFixture`는 현재 `f.frozen.document`를 받아 실제 version2/enterprise-portfolio-2.0.0을 반환합니다.

현재 계약은 다음처럼 분리돼 있습니다.

- 2026-10-11 work-home README와 계획·인수인계는 **portfolio v1 원문과 실행 묶음 보존, 신규 계산 v2의 별도 식별**을 기록합니다.
- DTO는 LegacyPortfolioEvaluationDocument1과 CurrentPortfolioEvaluationDocument2를 구분합니다. 현재 evaluatePortfolioReview는 version2를 생성합니다.
- 전용 parsePortfolioEvaluationDocument는 strict v1/v2 union입니다. v2의 고정 engineArtifactHash·manifest/result/fingerprint 검증은 그대로 있습니다.
- portfolio-v1-archive.test.ts는 실제 보관 엔진으로 v1을 재현하고 정확한 version/engine, v1 전용 reader 양성, 원문·fingerprint 재현을 확인합니다. 같은 비용의 신규v2와 다른 fingerprint도 검사합니다.
- 그러나 **enterprise-document-registry.ts:17의 유한 계약 목록은 portfolio1만 등록하며, dispatcher:67~78도 portfolio는 header.version1일 때만 전용 reader로 보냅니다.** CurrentPortfolioEvaluationDocument를 받으면 UNSUPPORTED_SCHEMA_VERSION으로 떨어집니다.

집중 RED의 첫 헤더 assertion이 먼저 실패해 그 뒤 dispatcher assertion은 아직 실행되지 않았습니다. 그럼에도 중앙 dispatcher가 valid v2를 받는 분기가 없다는 소스 계약 불일치는 직접 확인됩니다. expect의 숫자만2로 바꾸면 이 다음 경계를 해결하지 못하며 v1의 원요구도 흐려집니다.

### 최소 수리 선택과 의미 있는 검증

**시험만 수리하는 경우:** 이 V5 행렬을 원래 v1 계약 전용으로 유지하려면 fixture가 실제 보관 v1 문서를 생성·저장·읽고 그 참조로 export하게 해야 합니다. 현재 v2 freeze 문서의 version·engine·hash를1로 바꾸는 방식은 금지입니다. 공유 fixture의 다른 소비자를 검토하지 않고 전체 freeze 결과를 v1로 교체해서도 안 됩니다. 이 선택은 중앙 dispatcher의 현재 v2 미지원 사실을 따로 미완 항목으로 남깁니다.

**현재 생성 v2도 중앙 dispatcher의 정상 대상인 경우:** 기존 전용 strict parser를 재사용하는 portfolio1/2의 명시 분기와 유한 contract2 등록이 최소 생산 수정 위치입니다. 새 엔진·pin·문서 생성·hash·parser 무결성 조건을 바꾸지 않습니다. version범위를 무조건1이상으로 넓히지 않습니다.

이 경우 행렬의 현재 freeze 기대는 명시적인 v2 쌍으로 검사하되, **별도의 v1 양성 항목을 유지/추가**해야 합니다. 보관 엔진으로 만든 실제 v1 원문을 dispatcher와 자기 reader가 동일하게 반환하고, version1/engine1·원hash·fingerprint를 보존하는지 확인합니다. 기존 portfolio-v1-archive의 양성 assertion을 삭제하지 않습니다.

v1/v2 각각의 다른 reader 거절·미등록engine·미래version 거절을 유지합니다. v2는 artifact/hash 변조 거절도 그대로 확인합니다. CSV는 실제 고정 참조의 문서와 fingerprint를 읽는 원 assertion을 유지하며, v1을 최신 엔진으로 자동 계산해 같다고 판단하지 않습니다.

**분류:** v1 전용 기대값과 현재 fixture의2가 맞지 않는 시험 계약 문제에 더해, 현재2를 대상으로 요구할 경우 중앙 registry/dispatcher의 생산 계약 등록 누락이 있습니다. 이것을 전부 ‘fixture만 고치면 됨’으로 분류할 수 없습니다. registry와 해당시험은 UIX owned 범위 밖이고 UI baseline copy가 없으므로, 이 누락을 이번 UI가 새로 만들었다는 증거는 없습니다. 현재 소스의 문제와 발생 시점은 구분합니다.

## 5. 다음 단계의 범위

부모가 수정 범위를 결정하기 전 제품·시험 source 동결을 유지합니다. 승인된48GiB 기대 정리, 실제 helper를 보존하는 부분 mock, 정확한 대안 목록 spy, workflow 평가 헤더 fixture는 원 assertion을 유지하는 최소 시험 수정안입니다.

V5는 v1 전용 행렬 복구와 현재v2 dispatcher 연결 중 원래 보존 범위를 명시해 결정해야 합니다. 소스 수리 허용 여부와 필요한 v1/v2 양성·거절 검증을 별도로 기록해야 하며, 단순 expect 변경으로 legacy1 요구를 없애면 안 됩니다. 엔진/pin/document/hash 변경과 성능 최적화는 이번 조사나 제안에 포함하지 않습니다.

이 집중 RED는 현재9실패의 직접 증거입니다. 수리 제안은 GREEN이나 전체 품질 PASS가 아닙니다. 이전 전체 coverage의 중지·preservation·sourceUnchanged 기록도 이 결과로 통과로 바꾸지 않습니다.

## 핵심 읽기 해시

- storage helper: `b5ed9f2d64fcd46fab81ad43716d3f2decf8554d2b8b50367951670ba5614539`
- storage 시험: `49fcf5202a9c2ad5d2506f573d3a628c98911390b91d1cc9ace9764cacd6029c`
- review-work-items 시험: `78d5409a7ebebb09b9e8028743c3a98b52c36ca2866e76c314cc753418b2c33a`
- manage-decision-work-items: `c69c6035113908aecc407efc946e72e63921914dc4f4df9ae0b278f43a7f7cfe`
- V5 행렬 시험: `55c866c35ea8c62deacec92f33f3f55958a068c4ed41be138249cbe4d7940838`
- enterprise-document-registry: `379ccdf70e664c579b58cb713b4c1da243e06caa33d68f0528e0224dd291a10c`

