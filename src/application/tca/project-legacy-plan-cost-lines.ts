import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { assertCostLineRevision, type CostLineRevision } from '@/domain/tca/cost-line'
import type { LegacyPlanProjectionRecord } from '@/domain/tca/legacy-plan-projection'
import { Decimal } from '@/domain/value-objects/decimal'
import type { FixedTcaFxReference } from './ports/fixed-fx-reference'
/** 총계가 아닌 원래 요소 행을 연결한다. 달력·현금·업무 분류는 고정 proof에서만 읽는다. */
export async function projectLegacyPlanCostLines(
  projection: LegacyPlanProjectionRecord,
  boundary: CostBoundaryRevision,
  periodIds: readonly string[],
  server: {
    readonly uuid: () => string
    readonly createdBy: string
    readonly createdAt: string
    readonly hasher: Hasher
    readonly fixedFx?: FixedTcaFxReference | null
  },
): Promise<readonly CostLineRevision[]> {
  assertSameEnterpriseScope(projection, boundary)
  if (
    boundary.target.type !== 'project' ||
    boundary.target.projectId !== projection.projectId ||
    periodIds.length === 0 ||
    new Set(periodIds).size !== periodIds.length ||
    periodIds.some((id) => !projection.periods.some((p) => p.periodId === id))
  )
    throw new PlatformError('VALIDATION_FAILED')
  const periods = projection.periods
    .filter((p) => periodIds.includes(p.periodId))
    .toSorted((a, b) => Date.parse(a.servicePeriod.start) - Date.parse(b.servicePeriod.start))
  if (
    periods.some(
      (p, i) =>
        i > 0 && Date.parse(periods[i - 1]!.servicePeriod.end) > Date.parse(p.servicePeriod.start),
    )
  )
    throw new PlatformError(
      'VALIDATION_FAILED',
      '겹치는 구형 계획 기간을 한 원장에 중복 합산할 수 없습니다.',
    )
  let fx: CostLineRevision['fx'] = null
  if (projection.calculationCurrency !== boundary.reportingCurrency) {
    const fixed = server.fixedFx
    if (
      !fixed ||
      fixed.revisionId !== boundary.fxPolicyRevisionId ||
      fixed.from !== projection.calculationCurrency ||
      fixed.to !== boundary.reportingCurrency ||
      !Decimal.parse(fixed.rate).isPositive() ||
      Date.parse(fixed.createdAt) > Date.parse(server.createdAt)
    )
      throw new PlatformError(
        'VALIDATION_FAILED',
        'A fixed reporting-currency FX revision is required.',
      )
    if (fixed.scope !== 'public' || fixed.organizationId !== null || fixed.provider !== 'ECB')
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        'Organization FX requires a fixed data-mode classification.',
      )
    fx = {
      revisionId: fixed.revisionId,
      fromCurrency: fixed.from,
      toCurrency: fixed.to,
      rate: fixed.rate,
    }
  }
  const rows = projection.rows.filter((r) => periodIds.includes(r.source.periodId))
  const lines: CostLineRevision[] = []
  for (const row of rows) {
    const value: CostLineRevision = {
      organizationId: projection.organizationId,
      dataMode: projection.dataMode,
      id: server.uuid(),
      entityId: server.uuid(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdBy: server.createdBy,
      createdAt: server.createdAt,
      boundaryRevisionId: boundary.id,
      economicEventId: row.economicEventId,
      sourceLineKey: 'legacy:' + row.rowKey,
      categoryId: row.categoryId,
      legacyComponent: row.legacyComponent,
      tags: ['legacy_plan', row.optionKind, row.source.part],
      origin: 'engine_projection',
      provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
      evidenceLevel: 'assumed',
      chargeType: 'charge',
      originalAmount: row.calculation.cost,
      fx,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: row.servicePeriod,
      cashDate: row.cashDate,
      recognitionPolicy: 'as_reported',
      recurrence: row.recurrence,
      inclusion: 'separate',
      includedInLineId: null,
      scope:
        row.source.part === 'direct'
          ? { kind: 'direct_workload', projectWorkloadId: row.projectWorkloadIds[0]! }
          : { kind: 'unallocated' },
      ownerRole: 'plan_owner',
      taxRecoverable: null,
      evidence: [],
      assumptions: [
        '명시적 업무 등록에 연결한 합성 계획 비용이며 실측 청구가 아닙니다.',
        '금액은 원래 산식의 기간 비용이며 구매 현금 총액으로 환산하지 않았습니다.',
        ...(fx
          ? [
              'Original currency amounts are preserved; reporting conversion uses the separately fixed boundary FX policy.',
            ]
          : []),
        projection.periods.find((p) => p.periodId === row.source.periodId)!.mappingReason,
      ],
      sourceProjection: { projectionId: projection.id, rowKey: row.rowKey },
    }
    const wire = JSON.parse(JSON.stringify(value)) as Record<string, unknown>
    delete wire.payloadHash
    const line = { ...value, payloadHash: await server.hasher.sha256Hex(canonicalJson(wire)) }
    assertCostLineRevision(line)
    lines.push(line)
  }
  return lines
}
