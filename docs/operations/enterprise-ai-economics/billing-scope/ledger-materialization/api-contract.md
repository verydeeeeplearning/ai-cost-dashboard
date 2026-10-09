# 확정 청구 → 고정 native 원장 계약

서버의 합성 청구 admission과 확인된 dataset head를 고정 period_cost 원장으로 생성한다. 금액을 브라우저 가정으로 복사하지 않으며, demo/synthetic 표시는 유지한다. 운영·고객 수입은 보류다.

## 명령과 조회

`POST /api/organizations/:organizationId/enterprise/billing-scope-mappings/:mappingId/ledger-materializations`

`Content-Type: application/json`, 현재 인증, 동일 출처 및 `Idempotency-Key`가 필요하다. Body의 strict 타입은 `src/application/enterprise/use-cases/materialize-billing-ledger.ts`의 `BillingLedgerMaterializeInput`이다.

```ts
{
  dataMode: 'demo'
  mappingRevisionId: string // UUID
  mappingHash: string // SHA256
  admissions: { id: string; payloadHash: string }[]
  join: 'cost_only' | 'cost_outcome_value'
  expectedFingerprint: string // 기존 comparison.dataFingerprint
  ledgerId: string | null
  expectedRevisionId: string | null
  expectedGeneration: number
}
```

admissions는 mapping의 고정 pin을 같은 순서로 전송한다. 최초 생성은 null/null/0이며, 정정은 같은 mapping entity에서 생성한 billing 원장의 현재 ID/revision/generation을 전송한다. 금액·수량·권리·결과 hash는 입력으로 받지 않는다.

201은 `BillingLedgerMaterializationView{organizationId,dataMode,ledgerId,generation,boundary,revision,materialization}`을 반환한다. `revision.id`와 `boundary.id`는 기존 TC 입력의 고정 원장/경계 ref로 사용한다. Money JSON 금액은 문자열이다. 같은 key·같은 명령은 같은 고정 결과를 반환하고, 다른 본문은409다. 청구 head 교체 또는 stale generation/fingerprint는409다.

`GET /api/organizations/:organizationId/enterprise/billing-ledger-materializations/:ledgerRevisionId?dataMode=demo`는 같은 view를 복원한다. 현재 billing read 및 원천 read 권리를 다시 확인한다. 원천 권리 회수는422 `VALIDATION_BLOCKED`, 다른 조직의 ref는404, customer query는400이다. 조회는 업무·감사를 쓰지 않는다. 응답은 private/no-store다.

## 원천·금액·권리

서버가 같은 DB transaction에서 original CSV row/parser artifact/field mapping/hash, native E02 capture/rights/evidence, 업무 mapping, confirmed head, 서비스/정의/기간/통화를 대사한다. 신규 저장과 replay는 현재 process 권리를 요구한다. 과거 고정 조회에 process 권리를 소급 요구하지 않는다. POST commit 뒤에도 새 read snapshot에서 응답 접근을 확인한다.

비용행은 `origin:organization_record`, `sourceKind:synthetic_fixture`, `syntheticDependency:true`, `evidenceLevel:assumed`다. 원문의 통화·UTC 기간·charge type·경제 사건을 유지한다. 예시는30USD이며 통화가 다른 원천을 임의로 FX 변환하지 않는다. 지급 증거가 없어 cashDate는null이다. period_cost만 생성하며 nominal_cash 요청은422 `BILLING_PAYMENT_PROOF_REQUIRED`로 거부한다.

현재 mapping의 선택 계획행은 동일 category/legacyComponent/ownerRole이어야 한다. 다르면422 `BILLING_CATEGORY_MAPPING_REQUIRED`다. 기존 경계의 category/tax/FX/allocation 정책을 유지하고 actual row를 expected input으로 고정하므로, 미제공 비용 범위는 partial/unknown으로 남는다. 기존 계획 원장은 변경하지 않는다. 전체 비용·절감·ROI나 현금 지급을 추정하지 않는다.

## 저장과 구성

- Factory: `createBillingProductionRoutes`의 `billingLedgerMaterialize`, `billingLedgerRead`; 기존 중앙 `enterpriseBillingProductionRoute`와 thin Next POST/GET wrapper에 연결했다.
- 별도 `DrizzleBillingProductionUnitOfWork`의 같은 DB tx에서 명령·CAS·불변 proof·등록 `enterprise.cost_ledger_revised` 감사·멱등을 기록한다. 감사 실패는500으로 변환해 전체 rollback한다.
- 정식0047은 immutable `billing_ledger_materializations`와 org/mode/ledger/boundary 복합 FK·payload/target trigger를 추가한다. 기존 migration과 pinned TC/parser artifact를 바꾸지 않는다. schema는162tables다.
- `BillingLedgerMaterialization.binding`에 전체 admission/mapping, 현재 처리 rights pin, head IDs/fingerprint, 원문 row/event 매핑을 저장한다. `bindingHash`를 비용행 tag에 고정해 cost line payloadHash→기존 TC/Economic manifest hash와 연결한다. 기존 `TcaInputManifest`에 새 필드가 직접 추가된 것은 아니다.
- `DrizzleCostLedgerRepository`와 암호화 backup strict reader는 native 원문·binding·line·ledger metadata를 다시 대사한다. proof/hash를 함께 위조해도 원문 불일치 또는 허용되지 않은 cashDate는 거부한다. 고정 자료 조회용 tx cache는 현재 접근 권리 검사를 대체하지 않는다.

UI가 새 원장을 선택하고 저장 TC/CSV를 표시하는 브라우저 여정, service outcome/value·반사실·보고까지의 전체 J07 인수는 후속이다. 실제 고객·Clerk·운영 DB·독립 PostgreSQL 두 session 검증은 완료 주장에 포함하지 않는다.
