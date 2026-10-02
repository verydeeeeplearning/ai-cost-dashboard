import {
  BASE_SCENARIO_SCHEMA_VERSION,
  DECISION_SCENARIO_SCHEMA_VERSION,
  REFERENCE_SCENARIO_SCHEMA_VERSION,
  BUDGET_MODES,
  MAX_THROUGHPUT_CURVE_POINTS,
  SCENARIO_SCHEMA_VERSION,
  type ResponseTargetInput,
  type ScenarioInput,
  type ScenarioDemandInput,
  type ScenarioWorkloadInput,
  type ThroughputCurvePointInput,
  type WorkloadDemandInput,
} from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import {
  userBasisOf,
  type ScopedRelease,
  type UserBasis,
  type WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import { RENTAL_PRICING_CONDITIONS, THROUGHPUT_SOURCES } from '@/domain/entities/deployment-option'
import {
  DATA_REQUIREMENTS,
  DEMAND_PROFILE_FIELDS,
  type DemandProfileField,
} from '@/domain/entities/workload'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { Decimal } from '@/domain/value-objects/decimal'
import { QUALITY_TIERS } from '@/domain/value-objects/quality-tier'
import {
  MAX_COMPLETION_SECONDS,
  MAX_RESPONSE_OUTPUT_TOKENS,
} from '@/domain/value-objects/response-target'
import { MAX_DAYS_PER_MONTH } from '@/domain/value-objects/units'
import { decimalIssues, issue, oneOf, parseDecimal } from './field-issues'
import { hardwareOptionIds, hardwareOptionIssues } from './hardware-option-issues'
import { referenceSelectionIssues } from './reference-selection-issues'
import { apiOptionIssues, vendorPriceSelectionIssues } from './vendor-price-selection'
import type { ScenarioModel } from './scenario-model'

export { decimalIssues, issue, parseDecimal } from './field-issues'

type SelectionKey = 'selection' | 'baselineSelection'
export type { ScenarioDemandInput } from '@/application/dtos/scenario-input'

/** 선택 조합 없이 업무와 수요 조건만 검사한다. 기존 입력 검증의 규칙을 공유한다. */
export function validateScenarioDemand(
  input: ScenarioDemandInput,
  release: ScopedRelease,
): FieldIssue[] {
  return [
    ...(input.releaseId === release.releaseId
      ? []
      : [issue('releaseId', 'RELEASE_MISMATCH', '업무 수요의 기준자료와 조회한 버전이 다르다')]),
    ...(input.workloadSetId === release.workloadSet.id
      ? []
      : [issue('workloadSetId', 'WORKLOAD_SET_MISMATCH', '기준정보에 적용한 업무 묶음과 다르다')]),
    ...periodIssues(input, release),
    ...workloadIssues(input, release),
  ]
}

/** 새 후보는 참고 숫자를 자동 적용하지 않고 필요한 수요 가정을 모두 확인한다. */
export function validateCandidateDemand(
  input: ScenarioDemandInput,
  release: ScopedRelease,
): FieldIssue[] {
  return [
    ...validateScenarioDemand(input, release),
    ...input.workloads.flatMap((row) =>
      DEMAND_PROFILE_FIELDS.flatMap((field) =>
        row.demand?.[field] === undefined || row.demand[field] === ''
          ? [
              issue(
                `workloads.${row.workloadId}.demand.${field}`,
                'MISSING',
                '수요 가정을 입력하거나 참고값을 명시적으로 적용한다',
              ),
            ]
          : [],
      ),
    ),
  ]
}

/**
 * GPU당 월 처리량의 최솟값이다. 민감도 분석은 처리량에 배수를 곱하므로, 1토큰보다 작은 처리량은
 * 소수점 이하 12자리에서 0이 되어 계산할 수 없다.
 */
export const MIN_THROUGHPUT = Decimal.ONE

/**
 * 시나리오 입력의 형식과 범위를 검사한다. 오류 경로는 배열 순서가 아니라 ID로 표시한다.
 * 예를 들어 'workloads.chat.participationRates.Y1'이다.
 */
export function validateScenarioFields(input: ScenarioInput, release: ScopedRelease): FieldIssue[] {
  return [
    ...(input.schemaVersion === BASE_SCENARIO_SCHEMA_VERSION ||
    input.schemaVersion === SCENARIO_SCHEMA_VERSION ||
    input.schemaVersion === REFERENCE_SCENARIO_SCHEMA_VERSION ||
    input.schemaVersion === DECISION_SCENARIO_SCHEMA_VERSION
      ? []
      : [issue('schemaVersion', 'UNSUPPORTED_VERSION', '지원하지 않는 시나리오 버전이다')]),
    ...(input.workloadSetId === release.workloadSet.id
      ? []
      : [
          issue(
            'workloadSetId',
            'WORKLOAD_SET_MISMATCH',
            '기준정보에 적용한 업무 묶음과 다른 업무 묶음이다',
          ),
        ]),
    ...(oneOf(input.pricingCondition, RENTAL_PRICING_CONDITIONS)
      ? []
      : [issue('pricingCondition', 'INVALID_VALUE', '정의되지 않은 단가 조건이다')]),
    ...periodIssues(input, release),
    ...workloadIssues(input, release),
    ...throughputIssues(input),
    ...budgetIssues(input, release),
    ...displayCurrencyIssues(input, release),
    ...hardwareOptionIssues(input, release),
    ...apiOptionIssues(input, release),
    ...referenceSelectionIssues(input),
    ...vendorPriceSelectionIssues(input, release),
    ...selectionShapeIssues(input, release, 'selection'),
    ...selectionShapeIssues(input, release, 'baselineSelection'),
  ]
}

/** 선택한 배포 방식이 업무 조건을 충족하는지 검사한다. 형식 검사를 통과한 모델에만 사용한다. */
export function validateSelections(model: ScenarioModel): FieldIssue[] {
  return (['selection', 'baselineSelection'] as const).flatMap((key) =>
    model.workloads.flatMap((workload) => {
      const option = model.options.find(({ id }) => id === model.input[key][workload.id])
      if (option === undefined || evaluateEligibility(workload, option).eligible) {
        return []
      }
      return [
        issue(
          `${key}.${workload.id}`,
          'INELIGIBLE_OPTION',
          '업무 조건을 충족하지 않는 배포 방식이다',
        ),
      ]
    }),
  )
}

/** 기간 직원 수의 허용 범위다. */
const EMPLOYEES_RANGE = { min: Decimal.ZERO }

function periodIssues(input: Pick<ScenarioInput, 'periods'>, release: ScopedRelease): FieldIssue[] {
  const releaseIds = release.periods.map(({ periodId }) => periodId)
  return [
    ...release.periods.flatMap(({ periodId }) => {
      const entries = input.periods.filter((period) => period.periodId === periodId)
      if (entries.length > 1) {
        return [issue(`periods.${periodId}`, 'DUPLICATE', '같은 기간을 두 번 입력했다')]
      }
      return decimalIssues(entries[0]?.employees, `periods.${periodId}.employees`, EMPLOYEES_RANGE)
    }),
    ...input.periods
      .filter(({ periodId }) => !releaseIds.includes(periodId))
      .map(({ periodId }) =>
        issue(`periods.${periodId}`, 'UNKNOWN_PERIOD', '기준정보에 없는 기간이다'),
      ),
  ]
}

function workloadIssues(
  input: Pick<ScenarioInput, 'periods' | 'workloads'>,
  release: ScopedRelease,
): FieldIssue[] {
  const releaseIds = release.workloads.map(({ id }) => id)
  const periodIds = release.periods.map(({ periodId }) => periodId)
  const employees = validEmployees(input)
  return [
    ...release.workloads.flatMap((template) => {
      const { id } = template
      const entries = input.workloads.filter(({ workloadId }) => workloadId === id)
      const [entry] = entries
      if (entry === undefined || entries.length > 1) {
        return [
          entry === undefined
            ? issue(`workloads.${id}`, 'MISSING', '업무 입력이 없다')
            : issue(`workloads.${id}`, 'DUPLICATE', '같은 업무를 두 번 입력했다'),
        ]
      }
      const base = `workloads.${id}`
      return [
        ...(entry.requiredTier === null || oneOf(entry.requiredTier, QUALITY_TIERS)
          ? []
          : [issue(`${base}.requiredTier`, 'INVALID_VALUE', '정의되지 않은 품질 등급이다')]),
        ...(oneOf(entry.dataRequirement, DATA_REQUIREMENTS)
          ? []
          : [
              issue(
                `${base}.dataRequirement`,
                'INVALID_VALUE',
                '정의되지 않은 데이터 처리 조건이다',
              ),
            ]),
        ...audienceIssues(entry, template, periodIds, base),
        ...(userBasisOf(template) === 'users'
          ? employeeLimitIssues(entry, periodIds, employees, base)
          : []),
        ...demandIssues(entry.demand, base),
        ...responseTargetIssues(entry.responseTarget, base),
      ]
    }),
    ...input.workloads
      .filter(({ workloadId }) => !releaseIds.includes(workloadId))
      .map(({ workloadId }) =>
        issue(`workloads.${workloadId}`, 'UNKNOWN_WORKLOAD', '기준정보에 없는 업무다'),
      ),
  ]
}

/**
 * 사용자 수 기준별 입력 항목이다. 참여율은 0 이상 1 이하, 업무별 사용자 수는 0 이상이며, 다른 기준의 입력 항목은
 * 받지 않는다. 업무별 사용자 수의 상한(기간 직원 수)은 employeeLimitIssues가 검사한다.
 */
const AUDIENCE_FIELDS = {
  participation: {
    field: 'participationRates',
    range: { min: Decimal.ZERO, max: Decimal.ONE },
    other: 'users',
    message: '참여율을 사용하는 업무에는 업무별 사용자 수를 입력하지 않는다',
  },
  users: {
    field: 'users',
    range: { min: Decimal.ZERO },
    other: 'participationRates',
    message: '업무별 사용자 수를 사용하는 업무에는 참여율을 입력하지 않는다',
  },
} as const satisfies Record<
  UserBasis,
  {
    readonly field: AudienceField
    readonly range: Parameters<typeof decimalIssues>[2]
    readonly other: AudienceField
    readonly message: string
  }
>

type AudienceField = 'participationRates' | 'users'

/** 사용자 수 입력을 검사한다. 업무의 사용자 수 기준에 맞는 항목에 기간마다 값을 입력해야 한다. */
function audienceIssues(
  entry: ScenarioWorkloadInput,
  template: WorkloadTemplate,
  periodIds: readonly string[],
  base: string,
): FieldIssue[] {
  const { field, range, other, message } = AUDIENCE_FIELDS[userBasisOf(template)]
  const entered = entry[field] ?? {}
  return [
    ...periodIds.flatMap((periodId) =>
      decimalIssues(
        Object.hasOwn(entered, periodId) ? entered[periodId] : undefined,
        `${base}.${field}.${periodId}`,
        range,
      ),
    ),
    ...Object.keys(entered)
      .filter((periodId) => !periodIds.includes(periodId))
      .map((periodId) =>
        issue(`${base}.${field}.${periodId}`, 'UNKNOWN_PERIOD', '기준정보에 없는 기간이다'),
      ),
    ...(entry[other] === undefined ? [] : [issue(`${base}.${other}`, 'UNEXPECTED_FIELD', message)]),
  ]
}

/**
 * 업무별 사용자 수는 기간 직원 수를 넘을 수 없다. 좌석 수는 사용자 수 합계를 직원 수로 제한하므로, 이 조건이 없으면
 * 좌석형 대안과 토큰 기반 대안이 서로 다른 인원으로 계산된다. 형식이나 범위가 잘못된 값은 다른 검사가 오류를
 * 반환하므로 비교하지 않는다.
 */
function employeeLimitIssues(
  entry: ScenarioWorkloadInput,
  periodIds: readonly string[],
  employees: ReadonlyMap<string, Decimal>,
  base: string,
): FieldIssue[] {
  const entered = entry.users ?? {}
  return periodIds.flatMap((periodId) => {
    const users = validDecimal(
      Object.hasOwn(entered, periodId) ? entered[periodId] : undefined,
      AUDIENCE_FIELDS.users.range,
    )
    const limit = employees.get(periodId)
    return users === undefined || limit === undefined || users.compare(limit) <= 0
      ? []
      : [
          issue(
            `${base}.users.${periodId}`,
            'EXCEEDS_EMPLOYEES',
            '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
          ),
        ]
  })
}

/** 형식과 범위 검사를 통과한 기간별 직원 수다. 오류가 있는 기간은 기간 입력 검사가 오류를 반환하므로 제외한다. */
function validEmployees(input: Pick<ScenarioInput, 'periods'>): ReadonlyMap<string, Decimal> {
  return new Map(
    input.periods.flatMap(({ periodId, employees }): [string, Decimal][] => {
      const value = validDecimal(employees, EMPLOYEES_RANGE)
      return value === undefined ? [] : [[periodId, value]]
    }),
  )
}

/** 형식과 범위 검사를 통과한 10진 값이다. 오류가 있으면 값이 없다. */
function validDecimal(
  text: string | undefined,
  range: Parameters<typeof decimalIssues>[2],
): Decimal | undefined {
  return text === undefined || decimalIssues(text, '', range).length > 0
    ? undefined
    : parseDecimal(text)
}

/** 수요 가정 항목별 허용 범위다. 배수는 0보다 커야 하고, 월 근무일은 31일을 넘을 수 없다. */
const DEMAND_RANGES: Readonly<Record<DemandProfileField, Parameters<typeof decimalIssues>[2]>> = {
  requestsPerUserPerDay: { min: Decimal.ZERO },
  inputTokensPerRequest: { min: Decimal.ZERO },
  outputTokensPerRequest: { min: Decimal.ZERO },
  multiplier: { positive: true },
  workingDaysPerMonth: { min: Decimal.ZERO, max: MAX_DAYS_PER_MONTH },
}

function demandIssues(demand: WorkloadDemandInput | undefined, base: string): FieldIssue[] {
  if (demand === undefined) {
    return []
  }
  return Object.entries(demand).flatMap(([field, text]) => {
    const path = `${base}.demand.${field}`
    if (!oneOf(field, DEMAND_PROFILE_FIELDS)) {
      return [issue(path, 'UNKNOWN_FIELD', '정의되지 않은 수요 가정 항목이다')]
    }
    return text === undefined ? [] : decimalIssues(text, path, DEMAND_RANGES[field])
  })
}

/** 응답 속도 목표의 출력 토큰 수와 완료 시간은 0보다 크고 상한 이하여야 한다. 빈 문자열은 입력하지 않은 값이다. */
function responseTargetIssues(target: ResponseTargetInput | undefined, base: string): FieldIssue[] {
  if (target === undefined) {
    return []
  }
  const entered = (text: string) => (text === '' ? undefined : text)
  return [
    ...decimalIssues(entered(target.outputTokens), `${base}.responseTarget.outputTokens`, {
      positive: true,
      max: MAX_RESPONSE_OUTPUT_TOKENS,
    }),
    ...decimalIssues(
      entered(target.completionSeconds),
      `${base}.responseTarget.completionSeconds`,
      { positive: true, max: MAX_COMPLETION_SECONDS },
    ),
  ]
}

export function throughputIssues(input: Pick<ScenarioInput, 'throughput'>): FieldIssue[] {
  const { throughput } = input
  if (throughput === undefined) {
    return []
  }
  return [
    ...decimalIssues(throughput.tokensPerGpuPerMonth, 'throughput.tokensPerGpuPerMonth', {
      min: MIN_THROUGHPUT,
    }),
    ...(oneOf(throughput.source, THROUGHPUT_SOURCES)
      ? []
      : [issue('throughput.source', 'INVALID_VALUE', '정의되지 않은 처리량 출처다')]),
    ...(throughput.curve === undefined ? [] : curveIssues(throughput.curve)),
  ]
}

const CURVE_PATH = 'throughput.curve'

/**
 * 처리량 곡선을 검사한다. 측정점은 1개 이상 64개 이하이고, 응답 속도는 0보다 크며 처리량은 1토큰 이상이어야 한다.
 * 또한 응답 속도가 겹치지 않아야 하고, 응답 속도가 높을수록 처리량이 같거나 낮아야 한다. 측정점에는 ID가 없으므로
 * 오류 경로는 곡선 전체이며, 같은 오류 코드는 한 번만 반환한다.
 */
function curveIssues(curve: readonly ThroughputCurvePointInput[]): FieldIssue[] {
  if (curve.length === 0) {
    return [issue(CURVE_PATH, 'EMPTY', '처리량 곡선에는 측정점이 1개 이상 필요하다')]
  }
  if (curve.length > MAX_THROUGHPUT_CURVE_POINTS) {
    return [
      issue(
        CURVE_PATH,
        'TOO_MANY_POINTS',
        `처리량 곡선의 측정점은 ${MAX_THROUGHPUT_CURVE_POINTS}개까지 사용한다`,
      ),
    ]
  }
  const valueIssues = curve.flatMap((point) => [
    ...decimalIssues(point.interactivity, CURVE_PATH, { positive: true }),
    ...decimalIssues(point.tokensPerGpuPerMonth, CURVE_PATH, { min: MIN_THROUGHPUT }),
  ])
  if (valueIssues.length > 0) {
    return valueIssues.filter(
      (item, index) => valueIssues.findIndex(({ code }) => code === item.code) === index,
    )
  }
  const points = curve
    .map((point) => ({
      interactivity: Decimal.parse(point.interactivity),
      throughput: Decimal.parse(point.tokensPerGpuPerMonth),
    }))
    .toSorted((left, right) => left.interactivity.compare(right.interactivity))
  const neighbors = points.slice(1).map((point, index) => ({ point, previous: points[index] }))
  return [
    ...(neighbors.some(({ point, previous }) => previous?.interactivity.equals(point.interactivity))
      ? [issue(CURVE_PATH, 'DUPLICATE_INTERACTIVITY', '응답 속도가 같은 측정점이 두 번 있다')]
      : []),
    ...(neighbors.some(
      ({ point, previous }) =>
        previous !== undefined && point.throughput.compare(previous.throughput) > 0,
    )
      ? [issue(CURVE_PATH, 'NOT_DECREASING', '응답 속도가 높을수록 처리량이 같거나 낮아야 한다')]
      : []),
  ]
}

/** 예산의 통화, 입력 방식, 금액을 검사한다. 기간별 예산은 기준정보의 모든 기간을 입력해야 한다. */
function budgetIssues(input: ScenarioInput, release: ScopedRelease): FieldIssue[] {
  const { budget } = input
  if (budget === undefined) {
    return []
  }
  const currency =
    budget.currency === release.currency
      ? []
      : [issue('budget.currency', 'CURRENCY_MISMATCH', '기준정보 통화와 다른 예산 통화다')]
  switch (budget.mode) {
    case 'total':
      return [...currency, ...decimalIssues(budget.total, 'budget.total', { min: Decimal.ZERO })]
    case 'periods': {
      const periodIds = release.periods.map(({ periodId }) => periodId)
      return [
        ...currency,
        ...periodIds.flatMap((periodId) =>
          decimalIssues(
            Object.hasOwn(budget.periods, periodId) ? budget.periods[periodId] : undefined,
            `budget.periods.${periodId}`,
            { min: Decimal.ZERO },
          ),
        ),
        ...Object.keys(budget.periods)
          .filter((periodId) => !periodIds.includes(periodId))
          .map((periodId) =>
            issue(`budget.periods.${periodId}`, 'UNKNOWN_PERIOD', '기준정보에 없는 기간이다'),
          ),
      ]
    }
    default:
      return oneOf((budget as { readonly mode: string }).mode, BUDGET_MODES)
        ? currency
        : [issue('budget.mode', 'INVALID_VALUE', '정의되지 않은 예산 입력 방식이다')]
  }
}

/**
 * 표시 통화는 기준정보 통화이거나 기준정보에 환율을 기록한 통화여야 한다. 사용자 입력 환율은 환산하는 표시 통화에만
 * 입력하며, 0보다 커야 한다.
 */
export function displayCurrencyIssues(
  input: Pick<ScenarioInput, 'displayCurrency' | 'exchangeRate'>,
  release: ScopedRelease,
): FieldIssue[] {
  const { displayCurrency, exchangeRate } = input
  const known = [release.currency, ...release.exchangeRates.map(({ currency }) => currency)]
  const currencyIssues =
    displayCurrency === undefined || known.includes(displayCurrency)
      ? []
      : [issue('displayCurrency', 'UNKNOWN_CURRENCY', '기준정보에 환율이 없는 표시 통화다')]
  if (exchangeRate === undefined) {
    return currencyIssues
  }
  const converts = displayCurrency !== undefined && displayCurrency !== release.currency
  return [
    ...currencyIssues,
    ...(converts
      ? decimalIssues(exchangeRate, 'exchangeRate', { positive: true })
      : [
          issue(
            'exchangeRate',
            'NOT_APPLICABLE',
            '환산하지 않는 표시 통화에는 환율을 입력하지 않는다',
          ),
        ]),
  ]
}

function selectionShapeIssues(
  input: ScenarioInput,
  release: ScopedRelease,
  key: SelectionKey,
): FieldIssue[] {
  const selection = input[key]
  const workloadIds = release.workloads.map(({ id }) => id)
  const optionIds = [
    ...release.options.map(({ id }) => id),
    ...hardwareOptionIds(input),
    ...(input.apiOptions ?? []).map(({ id }) => id),
  ]
  return [
    ...workloadIds.flatMap((workloadId) => {
      const optionId = Object.hasOwn(selection, workloadId) ? selection[workloadId] : undefined
      if (optionId === undefined) {
        return [issue(`${key}.${workloadId}`, 'MISSING', '업무의 배포 방식을 선택하지 않았다')]
      }
      return optionIds.includes(optionId)
        ? []
        : [issue(`${key}.${workloadId}`, 'UNKNOWN_OPTION', '기준정보에 없는 배포 방식이다')]
    }),
    ...Object.keys(selection)
      .filter((workloadId) => !workloadIds.includes(workloadId))
      .map((workloadId) =>
        issue(`${key}.${workloadId}`, 'UNKNOWN_WORKLOAD', '기준정보에 없는 업무다'),
      ),
  ]
}
