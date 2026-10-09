# P02·P03·P06 공급상품 leaf 통합 계약

기준은 전용 worktree HEAD e0ff115e52c336674f493d320630ca99289d4f30과 부모의 파일 경계 HEAD44364cbb입니다. 공통 SQL·UoW·capability·audit·backup·composition·thin Next는 통합 담당이 연결합니다.

공급상품 개정은 공급자/지역/SKU/GPU/지원 범위를 고정합니다. 독립 가격 개정과 public_assessment/technical_measurement의 독립 적용 개정을 연결합니다. 미등록 평가의 score/grade/rank는 null이고 unknown입니다. 다른 채널 변경으로 상태를 승격하지 않습니다.

GET/POST base: /api/organizations/:organizationId/enterprise/provider-offerings.
- POST base: fields+dataMode.
- POST /:offeringId/revisions: expectedRevisionId/generation+fields.
- POST /:offeringId/prices: offeringRevisionId+previousPriceRevisionId+unitPrice/period+evidence.
- POST /:offeringId/applications: offeringRevisionId+channel+expectedRevisionId/generation+status/evidence/assessment/measurement.
- POST /:offeringId/frozen-inputs: offeringRevisionId+priceRevisionId+publicAssessmentRevisionId|null+technicalMeasurementRevisionId|null+quantity+purpose.
- GET 목록/특정 공급상품 개정/frozen input: 현재 접근·읽기 권리를 응답 전에 다시 확인합니다.

freeze purpose는 calculation_input 또는 approval_input입니다. 후자는 기존 승인 흐름이 참조할 불변 입력이며 실제 승인·체결 사건을 만들지 않습니다. subtotal을 전체 TCA 금액으로 표시하지 않습니다. manifest는 offering/price/두 적용 개정 ID/hash와 E02 source/capture/captureRights/processingRights/evidence/applicability ID/hash를 포함합니다.

필수 선행 patch: EnterpriseApplicabilityTarget에 provider_offering{entityId,revisionId}를 추가해야 합니다. 기존 enum에 이 유형이 없습니다. common E02 domain/parser/repository SQL의 대상 확인은 통합 담당 소유입니다. 신규 leaf는 business_service/catalog_reference로 공급상품을 우회하지 않습니다.

공통 read ports.providerOfferings에는 신규 repository의 readonly Pick, write ports에는 full port를 등록합니다. 구조 계약은 application/providers/ports/provider-offering-repository.ts입니다. 기존 readonly evidence/currentAccess와 same tx idempotency/audit를 재사용합니다. writerEnabled는 common provider_offerings capability에 연결합니다.

필수 recordProviderAudit(tx,context,event) callback은 같은 transaction입니다. action은 provider.offering.created/revised, provider.price.recorded, provider.applicability.recorded, provider.input.frozen입니다. beforeRevisionId|null/afterRevisionId/offeringId와 정확한 details{dataMode,channel,syntheticDependency,reasonCode}를 전달합니다. channel=none/public_assessment/technical_measurement, reasonCode=대문자입니다. 공통 감사 등록·mapping은 통합 담당 소유입니다.

기존 결정·원장·승인 대상은 frozen input의 ProviderOfferingApprovalTarget을 채택하도록 통합 담당이 연결합니다. 기존 decision/evidence API는 수정하지 않습니다. 이 연결과 실제 SQL/현재권리/브라우저 여정 전 P02/P03/P06 전체 PASS로 올리지 않습니다. 20후보 수량을 새로 요구하지 않습니다.

node 단위·memory port·static 검사를 먼저 수행합니다. disk DB·전체 시험·build는 UI browser 우선 조건에 따라 미실행으로 남깁니다.
