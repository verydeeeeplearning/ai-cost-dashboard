# 청구 비교 서버 계약

기준 `b47dd22e86563113f5f71f88867a38c5469dc838`. 부모의 후속 지시로 billing production leaf와 공통 연결을 통합 담당이 소유한다. J08 자료 교체 application leaf와 UI 소유 파일은 수정하지 않는다. 이 문서는 구현 계약이며 완료 증거가 아니다.

모든 경로의 접두사는 `/api/organizations/:organizationId/enterprise`. GET은 `private, no-store`, 중복 query를 거부한다. mutation은 UUID `Idempotency-Key`를 요구한다. 고객 실제 수입은 활성화하지 않는다. 별도 `ENTERPRISE_BILLING_SCOPE_WRITES_ENABLED`는 기본 false이다.

| Method/path | 입력/출력 |
| --- | --- |
| GET `/billing-demo-fixtures` | query `dataMode=demo`. 서버 고정 합성 CSV ID, 원문 SHA256, 파서/필드 변환 개정, provider/account/UTC 기간·costKind를 반환한다. 금액을 실제 고객 자료로 표시하지 않는다. |
| POST `/billing-demo-imports` | body `{fixtureId}`. 서버 번들 원문만 사용해 기존 billing preview와 불변 admission을 같은 transaction에 저장한다. `{import,records,admission}`을 반환한다. 임의 CSV/filename/dataMode/amount 입력은 거부한다. |
| POST `/billing-scope-mappings` | body `{dataMode:'demo',serviceId,serviceRevisionId,planLedgerRevisionId,boundaryRevisionId,definitionRevisionId,selectedCostLineRevisionIds,admissionIds,components,rowRules,outcomeDatasetRevisionId:null,valueRevisionIds:[],economicEvaluationRevisionId:null}`. rowRules는 `{sourceRecordId,economicEventId}`. 서버가 admission의 provider/account/costKind/기간과 저장 원장의 currency/recognition을 대사하고 ID/hash를 고정한다. |
| POST `/billing-scope-mappings/:mappingId/revisions` | 위 fields와 `{expected:{revisionId,generation}}`. 기존 고정 개정을 보존하고 CAS로 새 개정을 저장한다. |
| GET `/billing-scope-mappings/:mappingId` | query `dataMode`, 선택 `revisionId`. `{mappingId,revision,generation,sourceMode}`. 고정 admission/source/parser/field mapping/업무 매핑 ID+hash가 포함된다. |
| GET `/billing-scope-comparisons` | query `dataMode,mappingRevisionId,join=cost_only|cost_outcome_value`, 선택 `expectedFingerprint`. selection의 service/provider/account/기간은 서버 고정 mapping에서 얻는다. 기존 `BillingScopeComparisonDto`에 lineage와 mapping refs를 추가한다. |

확정·정정은 기존 `/billing/imports/:importId/confirm` 계약을 재사용한다. admission 없는 legacy/customer import를 demo로 추론하지 않는다. 확정된 현재 head의 모든 row가 고정 admission/파서/hash/명시 mapping에 맞아야 비교한다. 불완전 기간, 중복 사건, 누락 row mapping, 세금·credit 중복 위험은 unknown이며 금액 0으로 대체하지 않는다. selected API 비용 비교는 `wholeTca:false`, saving은 null이다. 편익·실현 ROI는 동일 scope의 strict Economic1과 현재 value 권한/최신 rejected 상태가 대사되어야 하며, 미연결은 unknown이다. 반사실 자료가 없으면 `COUNTERFACTUAL_MISSING`을 유지한다.

청구 교체 영향 reader는 해당 조직/provider/account의 admission 및 typed mapping으로 영향받는 service/dataMode와 현재 corrected review condition을 찾는다. 같은 confirm transaction에서 corrected/open signal과 감사가 기록되거나 청구 head·signal·감사가 모두 rollback한다. 자연키는 condition/target/old import/new import이며 newEvaluationRunId는 null이다. GET은 신호를 저장하지 않는다.

이 계약의 fixture/admission/mapping/lineage는 로컬 합성 검증 범위다. 현재 권한·철회, strict 복원/변조 반례, 실제 DB transaction 및 Next HTTP 증거는 구현 후 별도로 연결한다.
