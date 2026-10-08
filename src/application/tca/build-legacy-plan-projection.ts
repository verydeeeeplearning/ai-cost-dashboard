import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { projectLegacyPlanSourceRows } from '@/domain/tca/legacy-plan-source-rows'
import {
  assertLegacyPlanProjection,
  type LegacyPlanProjectionRecord,
  type LegacyPlanPeriodMapping,
  type LegacyPlanProjectionRow,
} from '@/domain/tca/legacy-plan-projection'
import type { ClassifiedLegacyPlanSource } from './ports/legacy-plan-source-reader'
import type { replayFixedLegacyPlan } from './legacy-plan-replay'

export function stableProjectionEventUuid(hash: string): string {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new PlatformError('INTEGRITY_VIOLATION')
  return (
    hash.slice(0, 8) +
    '-' +
    hash.slice(8, 12) +
    '-8' +
    hash.slice(13, 16) +
    '-8' +
    hash.slice(17, 20) +
    '-' +
    hash.slice(20, 32)
  )
}
/** 기존 합계는 검증에만 사용한다. 새 달력·현금일은 명시적 입력이며 추정하지 않는다. */
export async function buildLegacyPlanProjection(
  source: ClassifiedLegacyPlanSource,
  replay: Awaited<ReturnType<typeof replayFixedLegacyPlan>>,
  input: {
    readonly id: string
    readonly createdBy: string
    readonly createdAt: string
    readonly periods: readonly LegacyPlanPeriodMapping[]
  },
  hasher: Hasher,
): Promise<LegacyPlanProjectionRecord> {
  for (const registration of source.classifications)
    assertSameEnterpriseScope(source.scope, registration)
  if (source.scope.organizationId.toLowerCase() !== source.revision.organizationId.toLowerCase())
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    source.run.id !== replay.sourceRunId ||
    source.revision.id !== replay.scenarioRevisionId ||
    source.projectId !== replay.projectId
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const mappings = new Map(input.periods.map((p) => [p.periodId, p]))
  if (
    mappings.size !== input.periods.length ||
    mappings.size !== replay.nativePeriods.length ||
    replay.nativePeriods.some((p) => mappings.get(p.periodId)?.nativeMonths !== p.months)
  )
    throw new PlatformError(
      'VALIDATION_FAILED',
      '원래 기간 수·개월과 달력 연결을 명시적으로 대사해야 합니다.',
    )
  const registration = new Map(source.classifications.map((c) => [c.templateWorkloadId, c]))
  const periods = projectLegacyPlanSourceRows(
    replay.nativeMix,
    replay.nativeOptions,
    replay.selection,
  )
  const rows: LegacyPlanProjectionRow[] = []
  for (const p of periods)
    for (const row of p.rows) {
      const originalKeys = [...new Set(row.sourceWorkloadKeys.map((k) => replay.origins[k] ?? k))]
      const refs = originalKeys.map((k) => registration.get(k))
      if (refs.length === 0 || refs.some((r) => !r))
        throw new PlatformError('INTEGRITY_VIOLATION', '계산 업무의 원래 등록이 없습니다.')
      const rowKey = await hasher.sha256Hex(canonicalJson(row.source))
      const { selection: _selection, ...eventSource } = row.source
      void _selection
      const eventHash = await hasher.sha256Hex(
        canonicalJson({
          scope: { organizationId: source.scope.organizationId, dataMode: source.scope.dataMode },
          sourceRunId: source.run.id,
          source: eventSource,
        }),
      )
      const mapping = mappings.get(p.periodId)!
      rows.push({
        ...row,
        rowKey,
        economicEventId: stableProjectionEventUuid(eventHash),
        classificationRevisionIds: refs.map((r) => r!.id),
        projectWorkloadIds: refs.map((r) => r!.projectWorkloadId),
        servicePeriod: mapping.servicePeriod,
        cashDate: mapping.cashDate,
      })
    }
  const {
    nativeMix: _mix,
    nativeOptions: _options,
    nativePeriods: _periods,
    origins: _origins,
    ...proof
  } = replay
  void _mix
  void _options
  void _periods
  void _origins
  const body = {
    organizationId: source.scope.organizationId,
    dataMode: source.scope.dataMode,
    ...proof,
    id: input.id,
    createdAt: input.createdAt,
    createdBy: input.createdBy,
    format: 'ai-cost-dashboard/legacy-plan-projection' as const,
    version: 1 as const,
    sourceEngineVersion: proof.sourceEngineVersion as '1.3.0' | '2.0.0',
    classificationRevisions: source.classifications.map((c) => ({
      id: c.id,
      hash: c.payloadHash,
      projectWorkloadId: c.projectWorkloadId,
      templateWorkloadId: c.templateWorkloadId,
    })),
    periods: replay.nativePeriods.map((p) => mappings.get(p.periodId)!),
    rows,
    declaredScopes: periods.flatMap((p) =>
      p.declaredScopes.map((s) => ({ ...s, periodId: p.periodId })),
    ),
    quantityBasis: 'declared_assumption' as const,
    syntheticDependency: true as const,
  }
  const result = {
    ...body,
    payloadHash: await hasher.sha256Hex(canonicalJson(JSON.parse(JSON.stringify(body)))),
  }
  assertLegacyPlanProjection(result)
  return result
}
