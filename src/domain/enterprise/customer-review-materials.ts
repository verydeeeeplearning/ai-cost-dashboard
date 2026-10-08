import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  customerReviewObject,
  assertCustomerReviewScope,
  copyCustomerReviewPublicReferences,
  type CustomerReviewMissingRequirement,
  type CustomerReviewPublicReference,
} from './customer-review'
import {
  assertEnterpriseEvidenceRef,
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'

export const CUSTOMER_REVIEW_MATERIAL_KINDS = [
  'tca_ledger',
  'measurement_dataset',
  'commercial_contract',
  'revenue_dataset',
] as const
export type CustomerReviewMaterialKind = (typeof CUSTOMER_REVIEW_MATERIAL_KINDS)[number]
export interface CustomerReviewMaterialReference {
  readonly kind: CustomerReviewMaterialKind
  readonly revisionId: string
  readonly payloadHash: string
}
/** 요구 이름과 typed 원천 필드의 의미를 함께 고정한다. 실제 값은 이 manifest에 복제하지 않는다. */
export const CUSTOMER_REVIEW_FIELD_PROOFS = {
  incrementalCash: {
    kind: 'tca_ledger',
    semantic: 'same_period_incremental_cash',
    path: 'lines',
  },
  qualityPopulation: {
    kind: 'measurement_dataset',
    semantic: 'same_population_quality',
    path: 'populationId',
  },
  acceptedOutcomes: {
    kind: 'measurement_dataset',
    semantic: 'accepted_outcome_count',
    path: 'records.outcome.status',
  },
  reviewMinutes: {
    kind: 'measurement_dataset',
    semantic: 'review_labor_minutes',
    path: 'records.labor.value',
  },
  paymentEvents: {
    kind: 'commercial_contract',
    semantic: 'contract_payment_events',
    path: 'paymentEvents',
  },
  servicePeriod: {
    kind: 'commercial_contract',
    semantic: 'contract_service_period',
    path: 'effectivePeriod',
  },
  terminationTerms: {
    kind: 'commercial_contract',
    semantic: 'contract_termination_terms',
    path: 'termination',
  },
  recognizedRevenue: {
    kind: 'revenue_dataset',
    semantic: 'same_period_recognized_revenue',
    path: 'records.recognized',
  },
  refunds: { kind: 'revenue_dataset', semantic: 'same_period_refunds', path: 'records.refund' },
} as const
export type CustomerReviewProvidedField = keyof typeof CUSTOMER_REVIEW_FIELD_PROOFS
export interface CustomerReviewMaterialFieldProof {
  readonly field: CustomerReviewProvidedField
  readonly semantic: string
  readonly path: string
  readonly valueHash: string
  readonly lineageRevisionIds: readonly string[]
}
export interface ResolvedCustomerReviewMaterial extends EnterpriseScope {
  readonly reference: CustomerReviewMaterialReference
  readonly schemaVersion: 1
  readonly nativeSchemaVersion: 1
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly providedFields: readonly CustomerReviewMaterialFieldProof[]
  readonly unavailableReason: 'SEMANTIC_NOT_PROVIDED' | 'PARTIAL_SOURCE' | null
  readonly syntheticDependency: boolean
  readonly lineage: readonly (EnterpriseScope & {
    readonly revisionId: string
    readonly payloadHash: string
    readonly syntheticDependency: boolean
  })[]
  readonly fixedSources: readonly {
    readonly reference: EnterpriseEvidenceRef
    readonly rightsRevisionId: string
  }[]
}
export interface CustomerReviewMaterialRequirement {
  readonly key: string
  readonly disposition: 'required' | 'not_applicable'
  readonly requiredFields: readonly string[]
  readonly materials: readonly ResolvedCustomerReviewMaterial[]
  readonly providedFields: readonly string[]
  readonly missingFields: readonly string[]
  readonly status: 'missing' | 'partial' | 'provided' | 'not_applicable'
}
export interface CustomerReviewMaterialRevision extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/customer-review-materials'
  readonly schemaVersion: 1
  readonly id: string
  readonly reviewId: string
  readonly reviewRevisionId: string
  readonly parentRevisionId: string | null
  readonly generation: number
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly derivedFrom: { readonly fixtureRevisionId: string; readonly relationship: 'audit_only' }
  readonly publicReferences: readonly CustomerReviewPublicReference[]
  readonly requirements: readonly CustomerReviewMaterialRequirement[]
  readonly submittedRequirementKeys: readonly string[]
  readonly unsubmittedRequirementKeys: readonly string[]
  readonly missingFields: readonly string[]
  readonly remainingSyntheticDependencies: readonly string[]
  readonly syntheticDependency: boolean
  readonly completeness: 'unknown' | 'partial' | 'complete'
  readonly approvalState: 'not_approved'
  readonly customerConnection: 'CUSTOMER-01~05'
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
}
export interface CustomerReviewMaterialHead {
  readonly revisionId: string | null
  readonly generation: number
}
export type CustomerReviewEvaluationKind = 'tca' | 'economic'
export interface CustomerReviewEvaluationRun extends EnterpriseScope {
  readonly runId: string
  readonly evaluationKind: CustomerReviewEvaluationKind
  readonly format: 'ai-cost-dashboard/result' | 'ai-cost-dashboard/economic-evaluation'
  readonly version: 3 | 1
  readonly engineVersion: 'tca-1.0.0' | 'enterprise-economic-1.0.0'
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly inputHash: string
  readonly resultHash: string
  readonly materialRevisionId: string
  readonly materialManifestHash: string
  readonly missingFields: readonly string[]
  readonly remainingSyntheticDependencies: readonly string[]
  readonly syntheticDependency: boolean
  readonly resultState: 'unknown' | 'partial' | 'complete'
  readonly nextInput: readonly string[]
}
export interface CustomerReviewEvaluationLink extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/customer-review-evaluation-link'
  readonly schemaVersion: 1
  readonly id: string
  readonly reviewId: string
  readonly reviewRevisionId: string
  readonly materialRevisionId: string
  readonly materialManifestHash: string
  readonly run: CustomerReviewEvaluationRun
  readonly resultLabel: 'synthetic_dependent' | 'customer_input'
  readonly approvalState: 'not_approved'
  readonly customerConnection: 'CUSTOMER-01~05'
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
}
const fail = (field: string): never => {
  throw new InvalidInputError(field, '고정 고객 자료의 범위·필드·계보 계약을 확인해야 한다.')
}
export function assertCustomerReviewHash(value: string, field = 'payloadHash'): void {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail(field)
}
export function assertCustomerReviewMaterialPeriod(value: EnterprisePeriod): void {
  customerReviewObject(value, ['start', 'end', 'timeZone'], 'period')
  assertEnterprisePeriod(value)
}
export function sameCustomerReviewPeriod(a: EnterprisePeriod, b: EnterprisePeriod): boolean {
  return (
    Date.parse(a.start) === Date.parse(b.start) &&
    Date.parse(a.end) === Date.parse(b.end) &&
    a.timeZone === b.timeZone
  )
}
export function assertCustomerReviewMaterialReference(
  value: CustomerReviewMaterialReference,
): void {
  customerReviewObject(value, ['kind', 'revisionId', 'payloadHash'], 'material')
  if (!CUSTOMER_REVIEW_MATERIAL_KINDS.includes(value.kind)) fail('material.kind')
  assertEnterpriseUuid(value.revisionId, 'material.revisionId')
  assertCustomerReviewHash(value.payloadHash)
}
function strings(value: readonly string[], field: string): void {
  if (
    !Array.isArray(value) ||
    value.length > 4096 ||
    value.some((v: unknown) => typeof v !== 'string' || !v.trim() || v.length > 250) ||
    new Set(value).size !== value.length
  )
    fail(field)
}
function equalStrings(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}
export function assertResolvedCustomerReviewMaterial(value: ResolvedCustomerReviewMaterial): void {
  customerReviewObject(
    value,
    [
      'reference',
      'schemaVersion',
      'nativeSchemaVersion',
      'organizationId',
      'dataMode',
      'serviceId',
      'period',
      'providedFields',
      'unavailableReason',
      'syntheticDependency',
      'lineage',
      'fixedSources',
    ],
    'resolvedMaterial',
  )
  assertCustomerReviewScope({ organizationId: value.organizationId, dataMode: value.dataMode })
  assertCustomerReviewMaterialReference(value.reference)
  assertEnterpriseUuid(value.serviceId, 'serviceId')
  assertCustomerReviewMaterialPeriod(value.period)
  if (
    value.schemaVersion !== 1 ||
    !Number.isSafeInteger(value.nativeSchemaVersion) ||
    value.nativeSchemaVersion !== 1 ||
    typeof value.syntheticDependency !== 'boolean' ||
    ![null, 'SEMANTIC_NOT_PROVIDED', 'PARTIAL_SOURCE'].includes(value.unavailableReason)
  )
    fail('resolvedMaterial')
  if (!Array.isArray(value.lineage) || value.lineage.length === 0 || value.lineage.length > 128)
    fail('lineage')
  const lineageIds = new Set<string>()
  for (const row of value.lineage) {
    customerReviewObject(
      row,
      ['organizationId', 'dataMode', 'revisionId', 'payloadHash', 'syntheticDependency'],
      'lineage',
    )
    assertCustomerReviewScope({ organizationId: row.organizationId, dataMode: row.dataMode })
    assertEnterpriseUuid(row.revisionId, 'lineage.revisionId')
    assertCustomerReviewHash(row.payloadHash)
    if (
      typeof row.syntheticDependency !== 'boolean' ||
      (row.syntheticDependency && !value.syntheticDependency)
    )
      fail('lineage.syntheticDependency')
    if (
      row.organizationId.toLowerCase() !== value.organizationId.toLowerCase() ||
      row.dataMode !== value.dataMode ||
      lineageIds.has(row.revisionId.toLowerCase())
    )
      fail('lineage')
    lineageIds.add(row.revisionId.toLowerCase())
  }
  if (
    !value.lineage.some(
      (row) =>
        row.revisionId.toLowerCase() === value.reference.revisionId.toLowerCase() &&
        row.payloadHash === value.reference.payloadHash,
    )
  )
    fail('lineage')
  if (
    !Array.isArray(value.fixedSources) ||
    value.fixedSources.length === 0 ||
    value.fixedSources.length > 128
  )
    fail('fixedSources')
  const sourceKeys = new Set<string>()
  for (const source of value.fixedSources) {
    customerReviewObject(source, ['reference', 'rightsRevisionId'], 'fixedSources')
    customerReviewObject(
      source.reference,
      source.reference.scope === 'public'
        ? ['scope', 'dataType', 'revisionId', 'applicabilityRevisionId']
        : [
            'scope',
            'dataType',
            'revisionId',
            'applicabilityRevisionId',
            'organizationId',
            'dataMode',
          ],
      'source.reference',
    )
    assertEnterpriseEvidenceRef(source.reference, value)
    assertEnterpriseUuid(source.rightsRevisionId, 'rightsRevisionId')
    if (source.reference.dataType === 'synthetic_fixture' && !value.syntheticDependency)
      fail('syntheticDependency')
    const key = JSON.stringify(source)
    if (sourceKeys.has(key)) fail('fixedSources')
    sourceKeys.add(key)
  }
  if (!Array.isArray(value.providedFields) || value.providedFields.length > 64)
    fail('providedFields')
  const fields = new Set<string>()
  for (const proof of value.providedFields) {
    customerReviewObject(
      proof,
      ['field', 'semantic', 'path', 'valueHash', 'lineageRevisionIds'],
      'providedFields',
    )
    const expected = CUSTOMER_REVIEW_FIELD_PROOFS[proof.field]
    if (
      !expected ||
      expected.kind !== value.reference.kind ||
      expected.semantic !== proof.semantic ||
      expected.path !== proof.path ||
      fields.has(proof.field)
    )
      fail('providedFields')
    fields.add(proof.field)
    assertCustomerReviewHash(proof.valueHash, 'valueHash')
    strings(proof.lineageRevisionIds, 'lineageRevisionIds')
    if (
      !proof.lineageRevisionIds.length ||
      proof.lineageRevisionIds.some((id) => !lineageIds.has(id.toLowerCase()))
    )
      fail('lineageRevisionIds')
  }
  if (value.providedFields.length === 0 && value.unavailableReason === null)
    fail('unavailableReason')
}
export function customerReviewMaterialSummary(
  requirements: readonly CustomerReviewMaterialRequirement[],
) {
  const submittedRequirementKeys: string[] = [],
    unsubmittedRequirementKeys: string[] = [],
    missingFields: string[] = [],
    remainingSyntheticDependencies: string[] = []
  let provided = 0
  for (const need of requirements) {
    if (need.disposition === 'not_applicable') continue
    if (need.materials.length) submittedRequirementKeys.push(need.key)
    else unsubmittedRequirementKeys.push(need.key)
    for (const field of need.missingFields) {
      const key = need.key + '.' + field
      missingFields.push(key)
      remainingSyntheticDependencies.push(key)
    }
    for (const field of need.providedFields) {
      provided++
      if (
        need.materials.some(
          (material) =>
            material.syntheticDependency &&
            material.providedFields.some((proof) => proof.field === field),
        )
      )
        remainingSyntheticDependencies.push(need.key + '.' + field)
    }
  }
  return {
    submittedRequirementKeys,
    unsubmittedRequirementKeys,
    missingFields,
    remainingSyntheticDependencies,
    syntheticDependency: remainingSyntheticDependencies.length > 0,
    completeness:
      provided === 0 && missingFields.length
        ? ('unknown' as const)
        : missingFields.length
          ? ('partial' as const)
          : ('complete' as const),
  }
}
/** 초기 요구의 순서와 의미를 유지하고, 미제출을 0이나 충족으로 전환하지 않는다. */
export function buildCustomerReviewMaterialRequirements(
  template: readonly Pick<
    CustomerReviewMissingRequirement,
    'key' | 'disposition' | 'requiredFields'
  >[],
  bindings: ReadonlyMap<string, readonly ResolvedCustomerReviewMaterial[]>,
): CustomerReviewMaterialRequirement[] {
  return template.map((need) => {
    const materials = [...(bindings.get(need.key) ?? [])]
    const fields = new Set(
      materials.flatMap((material) => material.providedFields.map((proof) => proof.field)),
    )
    const providedFields =
      need.disposition === 'not_applicable'
        ? []
        : need.requiredFields.filter((field) => fields.has(field as CustomerReviewProvidedField))
    const missingFields =
      need.disposition === 'not_applicable'
        ? []
        : need.requiredFields.filter((field) => !providedFields.includes(field))
    return {
      key: need.key,
      disposition: need.disposition,
      requiredFields: [...need.requiredFields],
      materials,
      providedFields,
      missingFields,
      status:
        need.disposition === 'not_applicable'
          ? ('not_applicable' as const)
          : !providedFields.length
            ? ('missing' as const)
            : missingFields.length
              ? ('partial' as const)
              : ('provided' as const),
    }
  })
}
export function assertCustomerReviewMaterialHead(value: CustomerReviewMaterialHead): void {
  customerReviewObject(value, ['revisionId', 'generation'], 'head')
  if (
    !Number.isSafeInteger(value.generation) ||
    value.generation < 0 ||
    (value.generation === 0) !== (value.revisionId === null)
  )
    fail('head')
  if (value.revisionId !== null) assertEnterpriseUuid(value.revisionId, 'head.revisionId')
}
export function assertCustomerReviewMaterialRevision(value: CustomerReviewMaterialRevision): void {
  customerReviewObject(
    value,
    [
      'format',
      'schemaVersion',
      'organizationId',
      'dataMode',
      'id',
      'reviewId',
      'reviewRevisionId',
      'parentRevisionId',
      'generation',
      'serviceId',
      'period',
      'derivedFrom',
      'publicReferences',
      'requirements',
      'submittedRequirementKeys',
      'unsubmittedRequirementKeys',
      'missingFields',
      'remainingSyntheticDependencies',
      'syntheticDependency',
      'completeness',
      'approvalState',
      'customerConnection',
      'createdAt',
      'createdBy',
      'payloadHash',
    ],
    'materialRevision',
  )
  assertCustomerReviewScope({ organizationId: value.organizationId, dataMode: value.dataMode })
  for (const field of ['id', 'reviewId', 'reviewRevisionId', 'serviceId', 'createdBy'] as const)
    assertEnterpriseUuid(value[field], field)
  if (
    new Set([value.id, value.reviewId, value.reviewRevisionId].map((id) => id.toLowerCase()))
      .size !== 3
  )
    fail('id')
  assertCustomerReviewMaterialHead({ revisionId: value.id, generation: value.generation })
  if ((value.generation === 1) !== (value.parentRevisionId === null)) fail('parentRevisionId')
  if (value.parentRevisionId !== null) {
    assertEnterpriseUuid(value.parentRevisionId, 'parentRevisionId')
    if (
      [value.id, value.reviewId, value.reviewRevisionId].some(
        (id) => id.toLowerCase() === value.parentRevisionId?.toLowerCase(),
      )
    )
      fail('parentRevisionId')
  }
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  assertCustomerReviewHash(value.payloadHash)
  assertCustomerReviewMaterialPeriod(value.period)
  customerReviewObject(value.derivedFrom, ['fixtureRevisionId', 'relationship'], 'derivedFrom')
  if (
    value.format !== 'ai-cost-dashboard/customer-review-materials' ||
    value.schemaVersion !== 1 ||
    value.approvalState !== 'not_approved' ||
    value.customerConnection !== 'CUSTOMER-01~05' ||
    value.derivedFrom.relationship !== 'audit_only' ||
    !/^DEMO-(PF-Q4|B-CASH|OPS-MONTH|P-PRODUCT)-r1$/.test(value.derivedFrom.fixtureRevisionId)
  )
    fail('materialRevision')
  copyCustomerReviewPublicReferences(value.publicReferences)
  if (
    !Array.isArray(value.requirements) ||
    value.requirements.length === 0 ||
    value.requirements.length > 64
  )
    fail('requirements')
  const keys = new Set<string>()
  for (const need of value.requirements) {
    customerReviewObject(
      need,
      [
        'key',
        'disposition',
        'requiredFields',
        'materials',
        'providedFields',
        'missingFields',
        'status',
      ],
      'requirements',
    )
    if (
      typeof need.key !== 'string' ||
      !need.key.trim() ||
      need.key.length > 200 ||
      keys.has(need.key) ||
      !['required', 'not_applicable'].includes(need.disposition)
    )
      fail('requirements')
    keys.add(need.key)
    strings(need.requiredFields, 'requiredFields')
    strings(need.providedFields, 'providedFields')
    strings(need.missingFields, 'missingFields')
    if (
      !need.requiredFields.length ||
      need.requiredFields.length > 64 ||
      !Array.isArray(need.materials) ||
      need.materials.length > 16 ||
      (need.disposition === 'not_applicable' && need.materials.length)
    )
      fail('requirements')
    const ids = new Set<string>()
    const semanticValues = new Map<string, string>()
    for (const material of need.materials) {
      assertResolvedCustomerReviewMaterial(material)
      const key = material.reference.kind + ':' + material.reference.revisionId.toLowerCase()
      if (
        ids.has(key) ||
        material.organizationId.toLowerCase() !== value.organizationId.toLowerCase() ||
        material.serviceId.toLowerCase() !== value.serviceId.toLowerCase() ||
        !sameCustomerReviewPeriod(material.period, value.period) ||
        material.providedFields.some((proof) => !need.requiredFields.includes(proof.field))
      )
        fail('material.scope')
      ids.add(key)
      for (const proof of material.providedFields) {
        const previous = semanticValues.get(proof.field)
        if (previous !== undefined && previous !== proof.valueHash) fail('material.fieldConflict')
        semanticValues.set(proof.field, proof.valueHash)
      }
    }
    const expected = buildCustomerReviewMaterialRequirements(
      [need],
      new Map([[need.key, need.materials]]),
    )[0]!
    if (
      !equalStrings(expected.providedFields, need.providedFields) ||
      !equalStrings(expected.missingFields, need.missingFields) ||
      expected.status !== need.status
    )
      fail('requirements')
  }
  const summary = customerReviewMaterialSummary(value.requirements)
  for (const field of [
    'submittedRequirementKeys',
    'unsubmittedRequirementKeys',
    'missingFields',
    'remainingSyntheticDependencies',
  ] as const) {
    strings(value[field], field)
    if (!equalStrings(value[field], summary[field])) fail(field)
  }
  if (
    summary.syntheticDependency !== value.syntheticDependency ||
    summary.completeness !== value.completeness
  )
    fail('summary')
}
export function assertCustomerReviewEvaluationRun(
  run: CustomerReviewEvaluationRun,
  material: CustomerReviewMaterialRevision,
): void {
  customerReviewObject(
    run,
    [
      'organizationId',
      'dataMode',
      'runId',
      'evaluationKind',
      'format',
      'version',
      'engineVersion',
      'serviceId',
      'period',
      'inputHash',
      'resultHash',
      'materialRevisionId',
      'materialManifestHash',
      'missingFields',
      'remainingSyntheticDependencies',
      'syntheticDependency',
      'resultState',
      'nextInput',
    ],
    'run',
  )
  assertCustomerReviewScope({ organizationId: run.organizationId, dataMode: run.dataMode })
  assertEnterpriseUuid(run.runId, 'runId')
  assertEnterpriseUuid(run.materialRevisionId, 'materialRevisionId')
  assertEnterpriseUuid(run.serviceId, 'serviceId')
  assertCustomerReviewMaterialPeriod(run.period)
  for (const field of ['inputHash', 'resultHash', 'materialManifestHash'] as const)
    assertCustomerReviewHash(run[field], field)
  const engine =
    run.evaluationKind === 'tca'
      ? ['ai-cost-dashboard/result', 3, 'tca-1.0.0']
      : run.evaluationKind === 'economic'
        ? ['ai-cost-dashboard/economic-evaluation', 1, 'enterprise-economic-1.0.0']
        : null
  if (
    !engine ||
    run.format !== engine[0] ||
    run.version !== engine[1] ||
    run.engineVersion !== engine[2] ||
    run.organizationId.toLowerCase() !== material.organizationId.toLowerCase() ||
    run.serviceId.toLowerCase() !== material.serviceId.toLowerCase() ||
    !sameCustomerReviewPeriod(run.period, material.period) ||
    run.materialRevisionId.toLowerCase() !== material.id.toLowerCase() ||
    run.materialManifestHash !== material.payloadHash
  )
    fail('run.scope')
  for (const field of ['missingFields', 'remainingSyntheticDependencies', 'nextInput'] as const)
    strings(run[field], field)
  if (
    !equalStrings(run.missingFields, material.missingFields) ||
    !equalStrings(run.remainingSyntheticDependencies, material.remainingSyntheticDependencies) ||
    !equalStrings(run.nextInput, material.missingFields) ||
    run.syntheticDependency !== material.syntheticDependency ||
    !['unknown', 'partial', 'complete'].includes(run.resultState) ||
    (material.missingFields.length > 0 && run.resultState === 'complete')
  )
    fail('run.reconciliation')
}
export function assertCustomerReviewEvaluationLink(
  value: CustomerReviewEvaluationLink,
  material: CustomerReviewMaterialRevision,
): void {
  customerReviewObject(
    value,
    [
      'organizationId',
      'dataMode',
      'format',
      'schemaVersion',
      'id',
      'reviewId',
      'reviewRevisionId',
      'materialRevisionId',
      'materialManifestHash',
      'run',
      'resultLabel',
      'approvalState',
      'customerConnection',
      'createdAt',
      'createdBy',
      'payloadHash',
    ],
    'evaluationLink',
  )
  assertCustomerReviewScope({ organizationId: value.organizationId, dataMode: value.dataMode })
  for (const field of [
    'id',
    'reviewId',
    'reviewRevisionId',
    'materialRevisionId',
    'createdBy',
  ] as const)
    assertEnterpriseUuid(value[field], field)
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  assertCustomerReviewHash(value.payloadHash)
  assertCustomerReviewEvaluationRun(value.run, material)
  if (
    value.format !== 'ai-cost-dashboard/customer-review-evaluation-link' ||
    value.schemaVersion !== 1 ||
    value.organizationId.toLowerCase() !== material.organizationId.toLowerCase() ||
    value.reviewId.toLowerCase() !== material.reviewId.toLowerCase() ||
    value.reviewRevisionId.toLowerCase() !== material.reviewRevisionId.toLowerCase() ||
    value.materialRevisionId.toLowerCase() !== material.id.toLowerCase() ||
    value.materialManifestHash !== material.payloadHash ||
    value.approvalState !== 'not_approved' ||
    value.customerConnection !== 'CUSTOMER-01~05' ||
    value.resultLabel !==
      (material.syntheticDependency ? 'synthetic_dependent' : 'customer_input') ||
    new Set(
      [value.id, value.run.runId, material.id, material.reviewId, material.reviewRevisionId].map(
        (id) => id.toLowerCase(),
      ),
    ).size !== 5
  )
    fail('evaluationLink')
}
