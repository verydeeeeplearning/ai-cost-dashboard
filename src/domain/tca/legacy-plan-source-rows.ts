import { costBoundaryOf, type DeploymentOption } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { COST_COMPONENTS, type CostComponent } from '@/domain/value-objects/cost-boundary'
import { sumCosts, type CostValue } from '@/domain/value-objects/cost-value'
import type { CostCalculation } from '@/domain/value-objects/evidence'
import type { MixResult } from '@/domain/services/mix'
import type { TcaCategory } from '@/domain/tca/cost-boundary-revision'

/** 고정 source reader에서 재현·hash 대사를 마친 구형 결과의 요소별 비용을 보존한다. */
export interface LegacyProjectionSourceRow {
  readonly source: {
    readonly selection: 'selected' | 'baseline'
    readonly periodId: string
    readonly optionId: string
    readonly part: 'direct' | 'shared'
    readonly workloadKey: string | null
    readonly component: CostComponent
  }
  readonly optionKind: DeploymentOption['kind']
  readonly categoryId: TcaCategory
  readonly recurrence: 'one_time' | 'recurring' | 'metered'
  readonly legacyComponent: CostComponent
  readonly sourceWorkloadKeys: readonly string[]
  readonly calculation: CostCalculation
  /** 구형 좌석 구독의 compute를 software로 소급 재분류하지 않는다. */
  readonly legacySeatCompute: boolean
}
export interface LegacyProjectionSourcePeriod {
  readonly periodId: string
  readonly originalTotal: CostValue
  readonly rows: readonly LegacyProjectionSourceRow[]
  readonly declaredScopes: readonly {
    readonly optionId: string
    readonly component: CostComponent
    readonly status: 'calculated' | 'bundled' | 'excluded'
    readonly hasNativeCalculation: boolean
  }[]
}

function category(component: CostComponent, option: DeploymentOption): TcaCategory {
  switch (component) {
    case 'compute':
      return option.kind === 'api' ? 'model_api' : option.kind === 'seat' ? 'ai_seats' : 'compute'
    case 'personnel':
      return 'personnel'
    case 'software':
      return 'platform'
    case 'facility':
      return 'facility_energy'
    case 'maintenance':
      return 'maintenance_support'
  }
}

function sameAmount(left: CostValue, right: CostValue): boolean {
  if (left.status !== right.status) return false
  if (left.status === 'calculated' && right.status === 'calculated')
    return left.value.equals(right.value)
  if (left.status === 'unknown' && right.status === 'unknown') {
    const partialEqual =
      left.knownPartial === undefined
        ? right.knownPartial === undefined
        : right.knownPartial !== undefined && left.knownPartial.equals(right.knownPartial)
    const missing = (value: readonly string[]) => [...new Set(value)].toSorted().join('\u0000')
    return partialEqual && missing(left.missingFields) === missing(right.missingFields)
  }
  return left.status === 'not_applicable' && right.status === 'not_applicable'
}

/**
 * originalTotal은 검증에만 사용하고 비용 행에 별도로 추가하지 않는다.
 * 선언된 scope는 계산 행과 별도다. bundled/excluded/미입수 필드를0원 행으로 만들지 않는다.
 */
export function projectLegacyPlanSourceRows(
  mix: MixResult,
  options: readonly DeploymentOption[],
  selection: 'selected' | 'baseline',
): readonly LegacyProjectionSourcePeriod[] {
  if (!['selected', 'baseline'].includes(selection))
    throw new InvalidInputError('selection', '고정 선택·기준안을 지정해야 한다.')
  const knownOptions = new Map(options.map((option) => [option.id, option]))
  if (knownOptions.size !== options.length)
    throw new InvalidInputError('options', '고정 배포 대안의 ID는 중복될 수 없다.')
  const periods = new Set<string>()
  return Object.freeze(
    mix.periods.map((period) => {
      if (periods.has(period.periodId))
        throw new InvalidInputError('periodId', '같은 구형 기간을 두 번 투영할 수 없다.')
      periods.add(period.periodId)
      const rows: LegacyProjectionSourceRow[] = []
      const declaredScopes: LegacyProjectionSourcePeriod['declaredScopes'][number][] = []
      const seenOptions = new Set<string>()
      for (const result of period.options) {
        const option = knownOptions.get(result.optionId)
        if (!option || seenOptions.has(option.id))
          throw new InvalidInputError('optionId', '동일 고정 대안의 결과를1회만 연결해야 한다.')
        seenOptions.add(option.id)
        const workloadKeys = new Set(result.workloadIds)
        if (workloadKeys.size !== result.workloadIds.length)
          throw new InvalidInputError('workloadIds', '원천 업무 key는 중복될 수 없다.')
        const before = rows.length
        const directKeys = new Set<string>()
        for (const direct of result.directCosts) {
          if (
            option.kind !== 'api' ||
            !workloadKeys.has(direct.workloadId) ||
            directKeys.has(direct.workloadId)
          )
            throw new InvalidInputError('directCosts', '고정 API 업무의 직접 비용을1회만 연결한다.')
          directKeys.add(direct.workloadId)
          rows.push({
            source: {
              selection,
              periodId: period.periodId,
              optionId: option.id,
              part: 'direct',
              workloadKey: direct.workloadId,
              component: 'compute',
            },
            optionKind: option.kind,
            categoryId: 'model_api',
            recurrence: 'metered',
            legacyComponent: 'compute',
            sourceWorkloadKeys: [direct.workloadId],
            calculation: direct.calculation,
            legacySeatCompute: false,
          })
        }
        const scope = costBoundaryOf(option)
        for (const component of COST_COMPONENTS) {
          const calculation = result.sharedComponents[component]
          declaredScopes.push({
            optionId: option.id,
            component,
            status: scope[component],
            hasNativeCalculation:
              calculation !== undefined || (component === 'compute' && directKeys.size > 0),
          })
          if (calculation === undefined) continue
          if (scope[component] !== 'calculated')
            throw new InvalidInputError(
              'sharedComponents',
              '가격 포함·제외 항목을 새 금액으로 더하지 않는다.',
            )
          rows.push({
            source: {
              selection,
              periodId: period.periodId,
              optionId: option.id,
              part: 'shared',
              workloadKey: null,
              component,
            },
            optionKind: option.kind,
            categoryId: category(component, option),
            recurrence:
              component === 'compute' &&
              option.kind === 'gpu' &&
              option.acquisition.kind === 'purchase'
                ? 'one_time'
                : 'recurring',
            legacyComponent: component,
            sourceWorkloadKeys: [...result.workloadIds],
            calculation,
            legacySeatCompute: option.kind === 'seat' && component === 'compute',
          })
        }
        if (
          !sameAmount(sumCosts(rows.slice(before).map((row) => row.calculation.cost)), result.cost)
        )
          throw new InvalidInputError('sourceAmount', '구형 대안 합계와 원천 요소별 합계가 다르다.')
      }
      if (
        period.options.length > 0 &&
        !sameAmount(sumCosts(rows.map((row) => row.calculation.cost)), period.total)
      )
        throw new InvalidInputError(
          'sourceAmount',
          '원천 요소 합계와 구형 선택 조합 합계가 다르다.',
        )
      return Object.freeze({
        periodId: period.periodId,
        originalTotal: period.total,
        rows: Object.freeze(
          rows.map((row) =>
            Object.freeze({
              ...row,
              source: Object.freeze(row.source),
              sourceWorkloadKeys: Object.freeze([...row.sourceWorkloadKeys]),
            }),
          ),
        ),
        declaredScopes: Object.freeze(declaredScopes.map((scope) => Object.freeze(scope))),
      })
    }),
  )
}
