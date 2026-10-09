import type { EnterpriseScope } from './context'
import type { EconomicEventIdentity } from '@/domain/tca/source-event-identity'
import type { EnterpriseRevision } from './revision'
import type { BillingDemoAdmission, BillingMappingRevision } from './billing-scope-mapping'
import type { BillingOriginalRecord } from './billing-scope-comparison'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { TcaCategory } from '@/domain/tca/cost-boundary-revision'
import type { CostComponent } from '@/domain/value-objects/cost-boundary'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

export interface BillingLedgerBinding {
  readonly mapping: BillingMappingRevision
  readonly admissions: readonly BillingDemoAdmission[]
  readonly processingRights: readonly {
    readonly admissionId: string
    readonly id: string
    readonly payloadHash: string
  }[]
  readonly dataFingerprint: string
  readonly join: 'cost_only' | 'cost_outcome_value'
  readonly headImportIds: readonly string[]
  readonly categoryId: TcaCategory
  readonly legacyComponent: CostComponent
  readonly ownerRole: string
  readonly rows: readonly {
    readonly recordId: string
    readonly importId: string
    readonly sourceHash: string
    readonly parserVersion: string
    readonly original: BillingOriginalRecord
    readonly mappedEconomicEventId: string
    readonly economicEventId: string
    /** v2 pins the server-resolved event; v1 retains its original immutable row. */
    readonly economicEventIdentity?: EconomicEventIdentity
  }[]
}
export interface BillingLedgerMaterialization extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/billing-ledger-materialization'
  readonly version: 1 | 2
  readonly id: string
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
  readonly ledgerId: string
  readonly ledgerRevisionId: string
  readonly boundaryRevisionId: string
  readonly generation: number
  readonly bindingHash: string
  readonly binding: BillingLedgerBinding
  readonly lines: readonly {
    readonly recordId: string
    readonly costLineRevisionId: string
    readonly payloadHash: string
  }[]
}
export const billingSourceLineKey = (recordId: string) => `billing:${recordId}`
export const billingBindingTag = (id: string) => `billing_materialization:${id}`
export const billingBindingHashTag = (hash: string) => `billing_binding:${hash}`

/** 서버가 strict admission에서 해석한 행만 투영한다. 청구 기간을 지급 시각으로 바꾸지 않는다. */
export function projectBillingLedgerLine(
  binding: BillingLedgerBinding,
  index: number,
  materializationId: string,
  bindingHash: string,
  metadata: EnterpriseRevision & EnterpriseScope,
  boundaryRevisionId: string,
): CostLineRevision {
  const row = binding.rows[index]!
  const admissionIndex = binding.admissions.findIndex((a) => a.importId === row.importId)
  const admission = binding.admissions[admissionIndex]!
  const applicability =
    binding.mapping.applicability[
      binding.mapping.admissions.findIndex((a) => a.id === admission.id)
    ]!
  return {
    ...metadata,
    boundaryRevisionId,
    economicEventId: row.economicEventId,
    sourceLineKey: billingSourceLineKey(row.recordId),
    categoryId: binding.categoryId,
    legacyComponent: binding.legacyComponent,
    tags: [billingBindingTag(materializationId), billingBindingHashTag(bindingHash)],
    origin: 'organization_record',
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
    evidenceLevel: 'assumed',
    chargeType: row.original.component as CostLineRevision['chargeType'],
    originalAmount: calculatedCost(
      Money.of(Decimal.parse(row.original.amount), row.original.currency),
    ),
    fx: null,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    servicePeriod: {
      start: `${row.original.periodStart}T00:00:00.000Z`,
      end: `${row.original.periodEnd}T00:00:00.000Z`,
      timeZone: 'UTC',
    },
    cashDate: null,
    recognitionPolicy: 'as_reported',
    recurrence: 'metered',
    inclusion: 'separate',
    includedInLineId: null,
    scope: { kind: 'unallocated' },
    ownerRole: binding.ownerRole,
    taxRecoverable: null,
    evidence: [
      {
        scope: 'organization',
        organizationId: metadata.organizationId,
        dataMode: 'demo',
        dataType: 'synthetic_fixture',
        revisionId: admission.evidence.id,
        applicabilityRevisionId: applicability.id,
      },
    ],
    assumptions: ['서버 고정 합성 청구 원천이다. 청구 금액은 지급 현금·편익을 증명하지 않는다.'],
  }
}
