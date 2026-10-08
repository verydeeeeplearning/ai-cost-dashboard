import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  parseEnterpriseDecimal,
} from '@/domain/enterprise/context'
import { InvalidInputError } from '@/domain/errors/domain-error'
import type { CostCalculation } from '@/domain/value-objects/evidence'
import type { LegacyProjectionSourceRow } from './legacy-plan-source-rows'

export interface LegacyPlanPeriodMapping {
  readonly periodId: string
  readonly nativeMonths: string
  readonly servicePeriod: EnterprisePeriod
  readonly cashDate: string | null
  readonly mappingPolicy: 'calendar_months' | 'explicit_assumption'
  readonly mappingReason: string
}
export interface LegacyPlanProjectionRow extends LegacyProjectionSourceRow {
  readonly rowKey: string
  readonly economicEventId: string
  readonly classificationRevisionIds: readonly string[]
  readonly projectWorkloadIds: readonly string[]
  readonly servicePeriod: EnterprisePeriod
  readonly cashDate: string | null
  readonly calculation: CostCalculation
}
/** 고정 증명은 불변이다. 현재 접근·신규 처리 허용은 호출자의 별도 경계에서 확인한다. */
export interface LegacyPlanProjectionRecord extends EnterpriseScope {
  readonly id: string
  readonly createdAt: string
  readonly createdBy: string
  readonly payloadHash: string
  readonly format: 'ai-cost-dashboard/legacy-plan-projection'
  readonly version: 1
  readonly projectId: string
  readonly scenarioId: string
  readonly scenarioRevisionId: string
  readonly sourceRunId: string
  readonly revisionInputHash: string
  readonly nativeInputHash: string
  readonly sourceResultHash: string
  readonly sourceDocumentHash: string
  readonly sourceManifestHash: string
  readonly sourceEngineVersion: '1.3.0' | '2.0.0'
  readonly sourceEngineArtifactTag: string
  readonly projectionArtifactHash: string
  readonly referenceSnapshot: { readonly releaseId: string; readonly contentHash: string }
  readonly calculationCurrency: string
  readonly selection: 'selected' | 'baseline'
  readonly classificationRevisions: readonly {
    readonly id: string
    readonly hash: string
    readonly projectWorkloadId: string
    readonly templateWorkloadId: string
  }[]
  readonly periods: readonly LegacyPlanPeriodMapping[]
  readonly rows: readonly LegacyPlanProjectionRow[]
  readonly declaredScopes: readonly {
    readonly periodId: string
    readonly optionId: string
    readonly component: LegacyProjectionSourceRow['legacyComponent']
    readonly status: 'calculated' | 'bundled' | 'excluded'
    readonly hasNativeCalculation: boolean
  }[]
  readonly quantityBasis: 'declared_assumption'
  readonly syntheticDependency: true
}
const hash = /^[a-f0-9]{64}$/
export function assertLegacyPlanProjection(p: LegacyPlanProjectionRecord): void {
  assertEnterpriseScope(p)
  for (const key of [
    'id',
    'createdBy',
    'projectId',
    'scenarioId',
    'scenarioRevisionId',
    'sourceRunId',
  ] as const)
    assertEnterpriseUuid(p[key], key)
  assertEnterpriseTimestamp(p.createdAt, 'createdAt')
  if (
    p.format !== 'ai-cost-dashboard/legacy-plan-projection' ||
    p.version !== 1 ||
    !['1.3.0', '2.0.0'].includes(p.sourceEngineVersion) ||
    !['selected', 'baseline'].includes(p.selection) ||
    p.quantityBasis !== 'declared_assumption' ||
    p.syntheticDependency !== true
  )
    throw new InvalidInputError('projection', '고정 구형 실행과 합성 가정 분류가 필요하다.')
  for (const key of [
    'payloadHash',
    'revisionInputHash',
    'nativeInputHash',
    'sourceResultHash',
    'sourceDocumentHash',
    'sourceManifestHash',
    'projectionArtifactHash',
  ] as const)
    if (!hash.test(p[key])) throw new InvalidInputError(key, '고정 SHA256이 필요하다.')
  if (
    !hash.test(p.referenceSnapshot.contentHash) ||
    p.referenceSnapshot.releaseId.length === 0 ||
    p.sourceEngineArtifactTag.length === 0
  )
    throw new InvalidInputError('source', '원래 고정 릴리스와 opaque 엔진 태그가 필요하다.')
  const classifications = new Map(p.classificationRevisions.map((c) => [c.id, c]))
  if (classifications.size === 0 || classifications.size !== p.classificationRevisions.length)
    throw new InvalidInputError('classifications', '명시적 업무 등록이 필요하다.')
  for (const c of classifications.values()) {
    assertEnterpriseUuid(c.id)
    assertEnterpriseUuid(c.projectWorkloadId)
    if (!hash.test(c.hash) || c.templateWorkloadId.length === 0)
      throw new InvalidInputError('classification', '고정 등록 해시가 필요하다.')
  }
  const periods = new Map(p.periods.map((x) => [x.periodId, x]))
  if (periods.size === 0 || periods.size !== p.periods.length)
    throw new InvalidInputError('periods', '기간별 명시적 달력 연결이 필요하다.')
  for (const period of periods.values()) {
    assertEnterprisePeriod(period.servicePeriod)
    if (period.cashDate !== null) assertEnterpriseTimestamp(period.cashDate, 'cashDate')
    if (
      period.periodId.length === 0 ||
      period.mappingReason.trim().length === 0 ||
      !parseEnterpriseDecimal(period.nativeMonths).isPositive() ||
      !['calendar_months', 'explicit_assumption'].includes(period.mappingPolicy)
    )
      throw new InvalidInputError('period', '기간 연결 이유가 필요하다.')
  }
  for (const p of periods.values())
    if (p.mappingPolicy === 'calendar_months') {
      const parts = (at: string) => {
        const values = new Intl.DateTimeFormat('en-GB', {
          timeZone: p.servicePeriod.timeZone,
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: 'numeric',
          minute: 'numeric',
          second: 'numeric',
          hourCycle: 'h23',
        }).formatToParts(new Date(at))
        const get = (key: string) => Number(values.find((x) => x.type === key)?.value)
        if (
          get('day') !== 1 ||
          get('hour') !== 0 ||
          get('minute') !== 0 ||
          get('second') !== 0 ||
          new Date(at).getUTCMilliseconds() !== 0
        )
          throw new InvalidInputError(
            'mappingPolicy',
            '같은 달력 개월은 명시한 시간대의 월 시작에서만 연결한다.',
          )
        return { year: get('year'), month: get('month') }
      }
      const a = parts(p.servicePeriod.start),
        b = parts(p.servicePeriod.end)
      if (
        !parseEnterpriseDecimal(p.nativeMonths).equals(
          parseEnterpriseDecimal(String((b.year - a.year) * 12 + b.month - a.month)),
        )
      )
        throw new InvalidInputError('nativeMonths', '달력 개월과 원래 계산 기간이 같아야 한다.')
    }
  const rows = new Set<string>()
  for (const row of p.rows) {
    if (
      !hash.test(row.rowKey) ||
      rows.has(row.rowKey) ||
      row.source.selection !== p.selection ||
      !periods.has(row.source.periodId)
    )
      throw new InvalidInputError('row', '동일 고정 원천 행을 한 번만 저장한다.')
    rows.add(row.rowKey)
    assertEnterpriseUuid(row.economicEventId)
    assertEnterprisePeriod(row.servicePeriod)
    if (row.cashDate !== null) assertEnterpriseTimestamp(row.cashDate, 'cashDate')
    if (
      row.classificationRevisionIds.length === 0 ||
      new Set(row.classificationRevisionIds).size !== row.classificationRevisionIds.length ||
      row.classificationRevisionIds.some((id) => !classifications.has(id)) ||
      row.projectWorkloadIds.length !== row.classificationRevisionIds.length ||
      row.classificationRevisionIds.some(
        (id, i) => classifications.get(id)!.projectWorkloadId !== row.projectWorkloadIds[i],
      )
    )
      throw new InvalidInputError(
        'row.classifications',
        '같은 고정 등록과 업무 참조를 대사해야 한다.',
      )
  }
}
