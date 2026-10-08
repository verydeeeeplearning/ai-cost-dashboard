# J01·J06·J08의 현재 서버 계약

기준은 통합 `4f5aed4c`입니다. 기존 UI 담당자는 UI/client/helper/browser 파일 소유권을 유지합니다. 공통 계약·composition·numbered SQL·공식 판정은 통합 담당자가 수정합니다. J07의 청구 mapping/admission 계약은 별도 작업 중이며 이 문서로 완료 처리하지 않습니다.

## J01: 같은 안건의 후보·가격·재시도·공수 개정

`base=/api/organizations/:organizationId/enterprise`입니다. `POST base/decision-cases`의 실제 strict body는 `enterprise-decisions-api.ts`의 `createBody`이고, `POST base/decision-cases/:caseId/revisions`는 동일 필드에 `expectedRevisionId`, 양의 `expectedGeneration`을 추가합니다. 필드는 `dataMode,name,purpose,decisionType,ownerRole,targets,period,currency,costBasis,outcomeDefinitionRevisionId,requirementRevisionId,costBoundaryRevisionId,deadline,reviewPolicyRevisionId,constraints,baselineKey,candidates`입니다. 후보는 `key,name,changeType,period,costCoverage,missingCostFields,qualityRatio,outcome,components,assumptions,evidence`이며 `alternativeId`는 선택입니다. component의 `humanMinutes` 및 고정 비용행은 이 API에서 보존하지만 공개 가격을 자동 채택하거나 통합 비용을 UI에서 계산하지 않습니다.

조회는 `GET base/decision-cases/:caseId?dataMode=demo[&revisionId=fixedUUID]`, preview는 `POST .../:caseId/evaluations/preview` body `{dataMode,expectedCaseRevisionId}`, 고정은 `POST .../:caseId/evaluations` body에 `previewFingerprint` 추가입니다. 선택 기록은 `POST .../:caseId/decisions`에 `dataMode,expectedCaseRevisionId,evaluationRunId,expectedCurrentDecisionRecordId,selectionType,selectedAlternativeRevisionId,reason,conditions`를 보냅니다. `selectionType=select|defer|reject`입니다. DTO의 unknown/미확인과 missingCostFields를 유지하고, 20,000 문의초안의 모집단·기간·단위가 일치하는 두 후보를 사용해야 대표 J01 증거가 됩니다. 다른 합성 사례가 통과한 것을 이 대표 과업 PASS로 바꾸지 않습니다.

현재 공개 참고 GET은 `/api/enterprise/evidence/public-references`이며 다음 세 query만 제공합니다.

| kind | query | 고정 revision |
| --- | --- | --- |
| gpu_price | `kind,revisionId,entryId,purpose=cost_reference` | `gpu-prices-2026-10` |
| benchmark | `kind,revisionId,curveId,purpose=throughput_reference` | `inferencex-2026-09-29` |
| exchange_rate | `kind,revisionId,currency,purpose=exchange_reference` | `2026-06-workbook` |

응답은 `{reference,adoption:'manual_reference_only',publicationAllowed:false,reason}`입니다. reference의 URL·고정 hash·시각·조건·`syntheticDependency:false`, `rights:'unconfirmed'`, `rawBytesHash:null`, `coverage:'partial'`를 그대로 표시합니다. API 모델 가격 후보 목록을 이 GPU 카탈로그에서 만들어 반환하는 계약은 없습니다. 합성 API 두 후보는 명시적 가정 입력으로 저장하며 실제 공개 GPU 가격과 구분합니다. 불투명 공개 catalog ID를 DB의 evidence binding UUID처럼 보내면 404입니다. 고객 품질·공급 가용성을 공개 benchmark로 확정하지 않습니다.

실제 공개 관측 GET은 `/api/enterprise/evidence/public-observations?revisionId=inferencex-observed-2026-10-05&model=dsv4&inputTokens=8192&outputTokens=1024`입니다. 선택적 p99 조건은 `ttftLimitValue,ttftLimitUnit,itlLimitValue,itlLimitUnit` 네 필드를 모두 보내며 단위는 `s|ms|us|ns`입니다. 실제 154행의 선택64/제외90 및 고정 hash를 유지합니다. 실제 행의 p99 단위가 미기록이면 undetermined이며 jointSuccessRate는 null입니다. 저장 TCA/report 소비까지 완료된 계약으로 확대하지 않습니다.

## J06: 서로 독립된 두 승인과 고정 원본 mapping

구형 BudgetBaseline은 `POST /api/projects/:projectId/budget-baselines` body `{runId,reason,expectedCurrentBaselineId:UUID|null}`로 승인하고 `GET /api/projects/:projectId/budget-baselines`로 다시 읽습니다. 이는 투자 한도 승인과 별개입니다. baseline의 저장 snapshot에서 실제 canonical source hash·기간 ID를 읽고 사용해야 하며 임의 hash를 넣는 positive fixture는 허용되지 않습니다.

mapping 생성은 `POST base/baseline-mappings` body `{dataMode,fields:{baselineId,projectId,sourceSnapshotHash,selectedPeriodIds,period,budgetBasis,interpretation,evidence}}`입니다. evidence는 하나 이상의 실제 고정 binding이며 현재 권리·scope를 검사합니다. `budgetBasis=cash|period_cost|commitment`입니다. 수정은 `POST base/baseline-mappings/:mappingId/revisions`에 `expectedRevisionId,expectedGeneration` 추가입니다. 반환 `{revision,baselineApprovalChanged:false,portfolioAuthorizationCreated:false}`로 두 승인을 변경하지 않습니다. 고정 조회는 `GET base/baseline-mapping-revisions/:revisionId?dataMode=demo`입니다. 쓰기에 현재 `portfolio.approve`와 `budget.approve` 권한 모두 필요합니다.

투자 평가·선택 뒤 `POST base/portfolios/:portfolioId/authorizations` body는 `{dataMode,evaluationRunId,fingerprint,decisionRecordId,expectedCurrentAuthorizationId,limit:{amount,currency},reason,conditions,budgetBasis}`입니다. 현재 portfolio 개정·고정 선택/평가를 대사하며 오래된 승인 대상은 과거 대상으로 표시합니다.

`POST .../budget-links`의 body는 다음과 같습니다.

| command | 공통 `dataMode,expectedAuthorizationId,allocationId` 외 필드 |
| --- | --- |
| reserve | `expectedCurrentLinkId:null,amount:{amount,currency}` |
| link | `expectedCurrentLinkId,baselineId,projectId,periodMappingRevisionId` |
| release | `expectedCurrentLinkId` |

현재 재조회는 `GET .../authorizations?dataMode=demo`와 `GET .../budget-links?dataMode=demo`입니다. 승인 없음은 null이며 budget state는 fixed mapping ref·승인 한도·사용/예약·현금·잔여액을 각각 반환합니다. mutation 후 현재 GET으로 대사하고 POST 응답/브라우저 저장액으로 조회 실패를 대체하지 않습니다. 실제 지급·집행을 생성하지 않습니다. 정식 등록 및 실제 Next GET export 시험 3개와 새 UI client 시험 3개가 현재 통합에서 PASS입니다.

## J08: 합성 구조 복제 후 빈 고객 검토와 일부 자료 교체

`CreateEnterpriseCustomerReview.prepare(fixtureId,publicReferences)`는 새 ID/개정 ID, `dataMode:'customer'`, `status:'connection_deferred'`, 감사 전용 `derivedFrom`, 빈 `internalValues`, 빈 `observations`, missing 요구자료를 반환하는 기존 application 준비 계약입니다. `execute()`는 `ENGINE_VERSION_UNAVAILABLE`이며 composition/Next 저장 API가 없습니다. 따라서 이 준비 객체를 서버에 저장한 고객 공간으로 표시하거나 J08의 저장·재방문 완료로 판정할 수 없습니다.

일반 `POST base/services`는 `dataMode,name,purpose,ownerRole,consumerScope,organizationalUnitId,effectivePeriod`로 새 서버 ID를 생성합니다. 일반 안건 create도 새 ID를 만들지만 demo 내부 개정의 customer 참조는 거부합니다. 이 두 create를 호출하는 것만으로 감사 전용 derivedFrom·복제 허용 필드·교체 목록이 보존되는 J08 명령이 되지는 않습니다. 현행 API에는 clone/derivedFrom 입력이 없습니다.

남은 제품 계약은 합성 모드에서 검증 가능한 별도 구조 복제 명령/저장 결과입니다. 새 customer-mode fixture IDs와 감사 전용 관계, 허용 public 고정 참조, 빈 실적·내부 청구/공수/가치, 필드별 교체/미입수 목록, 일부 교체 뒤 합성 의존 결과 라벨을 함께 보존해야 합니다. 실제 고객 연결 CUSTOMER-01~05는 계속 보류합니다. UI 담당자는 기존 prepare 결과의 입력서/미입수 표시를 연결할 수 있으나 저장 API·고객 공간 생성은 현재 공백으로 기록합니다.

## 공통 요청과 검증 경계

모든 내부 GET은 현재 actor·조직·mode·고정 참조의 접근을 대사하고 `private,no-store`입니다. strict query는 중복/미등록 필드를 400으로 거부합니다. mutation은 기존 Same-Origin/Bearer·Idempotency-Key·현재 DB 권한과 CAS를 사용하고 같은 transaction에서 감사합니다. 공개 참고 GET만 public cache입니다. UI가 내부 개정/금액/hash를 임의 보정하여 positive 경로를 만들지 않습니다. 브라우저 helper는 합성 actor와 격리 DB이며 실제 Clerk/customer 연결 증거가 아닙니다.
