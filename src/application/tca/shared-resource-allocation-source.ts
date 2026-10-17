import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { Hasher } from '@/application/ports/hasher'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { SharedResourceAllocationReadPorts } from './ports/shared-resource-allocation'
import {
  assertSameEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  reconcileSharedResourceAllocation,
  type FixedSharedResourceAllocation,
} from '@/domain/tca/shared-resource-allocation'
import {
  assertCostBoundaryRevision,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import {
  assertCostLineRevision,
  knownLineAmount,
  type CostLineRevision,
} from '@/domain/tca/cost-line'

export async function readFixedSharedResourceAllocation(
  ports: SharedResourceAllocationReadPorts,
  scope: EnterpriseScope,
  allocationRevisionId: string,
): Promise<FixedSharedResourceAllocation | null> {
  assertEnterpriseUuid(allocationRevisionId, 'allocationRevisionId')
  const allocation = await ports.allocations.getAllocationRevision(scope, allocationRevisionId)
  if (!allocation) return null
  const pool = await ports.resources.getRevision(scope, allocation.poolRevisionId)
  if (!pool) throw new PlatformError('INTEGRITY_VIOLATION')
  const services = []
  for (const recipient of allocation.recipients) {
    const service = await ports.services.getRevision(scope, recipient.serviceRevisionId)
    if (!service) throw new PlatformError('INTEGRITY_VIOLATION')
    services.push(service)
  }
  const fixed = { pool, allocation, services }
  assertSameEnterpriseScope(scope, allocation)
  reconcileSharedResourceAllocation(fixed)
  return fixed
}
const categories = {
  gpu: ['compute', 'compute'],
  api_commitment: ['model_api', 'compute'],
  software: ['platform', 'software'],
  support: ['maintenance_support', 'maintenance'],
} as const
const prefix = 'shared-resource-allocation/v1:'

export function sharedResourceReferences(
  fixed: FixedSharedResourceAllocation,
): readonly EnterpriseDataReference[] {
  const refs: EnterpriseDataReference[] = [
    {
      kind: 'organization',
      organizationId: fixed.pool.organizationId,
      dataKind: 'organization_reference',
    },
  ]
  for (const source of fixed.pool.costLines) {
    const kind = source.provenance.sourceKind
    const dataKind =
      kind === 'organization_invoice'
        ? 'billing'
        : kind === 'labor_record' || kind === 'telemetry'
          ? 'measurement'
          : kind === 'commercial_contract'
            ? 'commercial_contract'
            : null
    if (
      dataKind !== null &&
      !refs.some((ref) => ref.kind === 'organization' && ref.dataKind === dataKind)
    )
      refs.push({ kind: 'organization', organizationId: fixed.pool.organizationId, dataKind })
  }
  return refs
}

/** boundary와 모든 고정 원천의 accounting 관점을 먼저 대사한다. */
export function validateSharedResourceBoundary(
  fixed: FixedSharedResourceAllocation,
  boundary: CostBoundaryRevision,
) {
  assertCostBoundaryRevision(boundary)
  assertSameEnterpriseScope(boundary, fixed.pool)
  const reconciled = reconcileSharedResourceAllocation(fixed)
  if (
    boundary.target.type !== 'service' ||
    boundary.allocationPolicyRevisionId?.toLowerCase() !== fixed.allocation.id.toLowerCase() ||
    !sameEnterprisePeriod(boundary.period, fixed.pool.period) ||
    boundary.reportingCurrency !== fixed.pool.currency ||
    (boundary.recognitionBasis === 'period_cost'
      ? reconciled.recognitionBasis !== 'period_cost'
      : reconciled.recognitionBasis !== 'cash')
  )
    throw new PlatformError('VALIDATION_FAILED')
  const serviceTarget = boundary.target
  const selected = reconciled.allocations.find(
    (row) =>
      row.serviceRevisionId === serviceTarget.serviceRevisionId.toLowerCase() &&
      row.serviceId.toLowerCase() === serviceTarget.serviceId.toLowerCase(),
  )
  if (
    !selected ||
    [fixed.pool, fixed.allocation, ...fixed.services].some(
      (ref) => Date.parse(ref.createdAt) > Date.parse(boundary.createdAt),
    )
  )
    throw new PlatformError('VALIDATION_FAILED')
  const source = fixed.pool.costLines.find(
    (row) => row.id.toLowerCase() === reconciled.sourceCostLineId.toLowerCase(),
  )!
  const [categoryId, legacyComponent] = categories[fixed.pool.kind]
  const category = boundary.categoryScope.find((row) => row.categoryId === categoryId)
  if (category?.status !== 'included') throw new PlatformError('VALIDATION_FAILED')
  return { reconciled, selected, source, categoryId, legacyComponent, category }
}

/** 금액·가중치·원문 event·포함 관계는 요청으로 받지 않고 고정 원천에서 재생성한다. */
export async function materializeSharedResourceCostLine(
  fixed: FixedSharedResourceAllocation,
  boundary: CostBoundaryRevision,
  metadata: EnterpriseRevision,
  hasher: Hasher,
): Promise<CostLineRevision> {
  const { selected, source, categoryId, legacyComponent, category } =
    validateSharedResourceBoundary(fixed, boundary)
  if (Date.parse(boundary.createdAt) > Date.parse(metadata.createdAt))
    throw new PlatformError('VALIDATION_FAILED')
  // 자원 비용에는 E02 원문 연결이 없다. 조직 보고·공개 가격을 가정으로 다시 분류하지 않는다.
  if (
    !['synthetic_fixture', 'user_assumption'].includes(source.provenance.sourceKind) ||
    (boundary.dataMode === 'demo' && !source.provenance.syntheticDependency)
  )
    throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  const tag =
    prefix +
    [fixed.allocation.id, fixed.pool.id, source.id, selected.serviceRevisionId]
      .map((id) => id.toLowerCase())
      .join(':')
  const chainHash = await hasher.sha256Hex(
    canonicalJson(
      fixed.services.map((service) => ({ id: service.id, payloadHash: service.payloadHash })),
    ),
  )
  const value: CostLineRevision = {
    organizationId: boundary.organizationId,
    dataMode: boundary.dataMode,
    id: metadata.id,
    entityId: metadata.entityId,
    revisionNo: metadata.revisionNo,
    parentRevisionId: metadata.parentRevisionId,
    payloadHash: metadata.payloadHash,
    createdAt: metadata.createdAt,
    createdBy: metadata.createdBy,
    schemaVersion: 1,
    boundaryRevisionId: boundary.id,
    economicEventId: source.economicEventId,
    sourceLineKey: `shared:${fixed.allocation.id.toLowerCase()}:${selected.serviceRevisionId}`,
    categoryId,
    legacyComponent,
    tags: [
      tag,
      `shared-resource-chain/v1:${fixed.allocation.payloadHash}:${fixed.pool.payloadHash}:${chainHash}`,
    ],
    origin: 'manual_assumption',
    provenance: source.provenance,
    evidenceLevel: 'assumed',
    chargeType: knownLineAmount(source.cost)?.isNegative() ? 'credit' : 'charge',
    originalAmount: selected.cost,
    fx: null,
    quantity: null,
    rate: null,
    rateUnitQuantity: null,
    servicePeriod: source.period,
    cashDate: null,
    recognitionPolicy: 'as_reported',
    recurrence: 'recurring',
    inclusion: 'separate',
    includedInLineId: null,
    scope: {
      kind: 'shared_pool',
      resourceId: fixed.pool.entityId,
      resourceRevisionId: fixed.pool.id,
    },
    ownerRole: category.ownerRole,
    taxRecoverable: null,
    evidence: [],
    assumptions: [
      '고정 공유 원천의 업무별 배부액이다. 원금과 미배분은 별도 대사로 보존하며 절감·실현 성과를 주장하지 않는다.',
    ],
  }
  assertCostLineRevision(value)
  return { ...value, payloadHash: await enterpriseRevisionHash(value, hasher) }
}

export async function verifySharedResourceCostLine(
  ports: SharedResourceAllocationReadPorts,
  boundary: CostBoundaryRevision,
  line: CostLineRevision,
  hasher: Hasher,
) {
  const tags = line.tags.filter((tag) => tag.startsWith('shared-resource-allocation/'))
  if (line.scope.kind !== 'shared_pool' || tags.length !== 1 || !tags[0]!.startsWith(prefix))
    throw new PlatformError('INTEGRITY_VIOLATION')
  const ids = tags[0]!.slice(prefix.length).split(':')
  if (ids.length !== 4) throw new PlatformError('INTEGRITY_VIOLATION')
  try {
    ids.forEach((id) => assertEnterpriseUuid(id))
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  const fixed = await readFixedSharedResourceAllocation(ports, boundary, ids[0]!)
  if (!fixed) throw new PlatformError('INTEGRITY_VIOLATION')
  try {
    const expected = await materializeSharedResourceCostLine(fixed, boundary, line, hasher)
    if (canonicalJson(investmentToJson(expected)) !== canonicalJson(investmentToJson(line)))
      throw new PlatformError('INTEGRITY_VIOLATION')
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
  return fixed
}

/** generic TC read/evaluate/export는 tagged 행도 같은 고정 원천과 현재 읽기 교집합을 검증한다. */
export async function readAccessibleSharedResourceBindings(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  boundary: CostBoundaryRevision,
  lines: readonly CostLineRevision[],
  hasher: Hasher,
  purpose: 'read' | 'internal_report' = 'read',
) {
  const results = []
  for (const line of lines) {
    if (
      line.scope.kind !== 'shared_pool' &&
      !line.tags.some((tag) => tag.startsWith('shared-resource-allocation/'))
    )
      continue
    const fixed = await verifySharedResourceCostLine(tx, boundary, line, hasher)
    const references = sharedResourceReferences(fixed)
    // 배부 원천은 권리 사슬을 주장하지 않는 고정 내부 pool 자료이며 자료 권한을 재검사합니다.
    void purpose
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: boundary.organizationId,
      action: 'enterprise.read',
      references,
    })
    results.push({ fixed, references, allocation: reconcileSharedResourceAllocation(fixed) })
  }
  return results
}
