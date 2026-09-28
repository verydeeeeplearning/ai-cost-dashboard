import { ApplicationError, type FieldIssue } from '@/application/errors'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  AssumptionAdjustment,
  DeploymentOptionTemplate,
  ReadinessTemplate,
  ReadinessTemplateValue,
  RecurringCostTemplate,
  ReferenceRelease,
  ReleaseSummary,
  SourcedValue,
  WorkloadSet,
  WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import { READINESS_FIELDS, validateRentalTerms } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { validatePriceSelectionOwner } from '@/domain/platform/catalog/resolve-price'
import { Decimal } from '@/domain/value-objects/decimal'
import { meetsQualityTier } from '@/domain/value-objects/quality-tier'
import { releaseDocumentSchema, type ReleaseDocument } from './schema'

type Document = ReleaseDocument
type SetDocument = Document['workloadSets'][number]
type WorkloadDocument = SetDocument['workloads'][number]
type OptionDocument = Document['deploymentOptions'][number]
type SeatOptionDocument = Extract<OptionDocument, { readonly kind: 'seat' }>
type RentalPriceDocument = Extract<
  Extract<OptionDocument, { readonly kind: 'gpu' }>['acquisition'],
  { readonly kind: 'rental' }
>['prices'][number]
type PriceDocument = {
  readonly pricePerGpu?: string | undefined
  readonly pricePerUnit?: string | undefined
  readonly sourceRef?: string | undefined
}

/**
 * 기준정보 릴리스 JSON을 검증하고 계산에 사용하는 형식으로 변환한다.
 * 형식이나 규칙을 위반하면 모든 위반 항목의 경로를 담은 REFERENCE_DATA_INVALID 오류를 던진다.
 */
export function parseReferenceRelease(raw: unknown): ReferenceRelease {
  const parsed = releaseDocumentSchema.safeParse(raw)
  if (!parsed.success) {
    throw invalidData(
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const issues = ruleIssues(parsed.data)
  if (issues.length > 0) {
    throw invalidData(issues)
  }
  return toReferenceRelease(parsed.data)
}

/** 저장소에 포함한 JSON 릴리스를 제공한다. 생성할 때 모든 릴리스를 검증한다. */
export class JsonReferenceDataRepository implements ReferenceDataRepository {
  private readonly releases: ReadonlyMap<string, ReferenceRelease>
  private readonly defaultReleaseId: string

  constructor(documents: readonly unknown[], defaultReleaseId: string) {
    const releases = new Map<string, ReferenceRelease>()
    for (const document of documents) {
      const release = parseReferenceRelease(document)
      if (releases.has(release.releaseId)) {
        throw invalidData([
          issue('releaseId', 'DUPLICATE', `같은 릴리스 ID가 두 번 있다: ${release.releaseId}`),
        ])
      }
      releases.set(release.releaseId, release)
    }
    if (!releases.has(defaultReleaseId)) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `기본 릴리스가 없다: ${defaultReleaseId}`)
    }
    this.releases = releases
    this.defaultReleaseId = defaultReleaseId
  }

  async getRelease(releaseId: string): Promise<ReferenceRelease> {
    const release = this.releases.get(releaseId)
    if (release === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `기준정보 릴리스가 없다: ${releaseId}`)
    }
    return release
  }

  async listReleases(): Promise<readonly ReleaseSummary[]> {
    return Object.freeze(
      [...this.releases.values()].map(({ releaseId, title, priceAsOf }) =>
        Object.freeze({ releaseId, title, priceAsOf }),
      ),
    )
  }

  async getDefaultReleaseId(): Promise<string> {
    return this.defaultReleaseId
  }
}

function invalidData(issues: readonly FieldIssue[]): ApplicationError {
  return new ApplicationError(
    'REFERENCE_DATA_INVALID',
    '기준정보 릴리스 형식이 잘못되었다.',
    issues,
  )
}

function issue(path: string, code: string, message: string): FieldIssue {
  return { path, code, message }
}

// 교차 항목 규칙

function ruleIssues(document: Document): FieldIssue[] {
  return [
    ...duplicateIssues(
      document.workloadSets.map(({ id }) => id),
      (index) => `workloadSets.${index}.id`,
    ),
    ...document.workloadSets.flatMap((set, index) =>
      workloadSetIssues(document, set, `workloadSets.${index}`),
    ),
    ...gpuSizingIssues(document),
    ...duplicateIssues(
      document.deploymentOptions.map(({ id }) => id),
      (index) => `deploymentOptions.${index}.id`,
    ),
    ...document.deploymentOptions.flatMap((option, index) => optionIssues(option, index)),
    ...crossoverIssues(document),
    ...assumptionIssues(document),
    ...exchangeRateIssues(document),
    ...publicationIssues(document),
  ]
}

function publicationIssues(document: Document): FieldIssue[] {
  if (document.schemaVersion !== 3) return []
  const { scope, basePublicReleaseId, contractPolicy, referenceRevisionIds } = document.publication
  const issues = duplicateIssues(
    referenceRevisionIds,
    (index) => `publication.referenceRevisionIds.${index}`,
  )
  const publicScope = scope.kind === 'public'
  if (
    publicScope
      ? basePublicReleaseId !== null || contractPolicy !== null
      : basePublicReleaseId === null || contractPolicy === null
  ) {
    issues.push(
      issue(
        'publication',
        'SCOPE_MISMATCH',
        '조직 발행만 공개 기준 버전과 계약 정책을 지정해야 한다.',
      ),
    )
  }
  for (const [index, option] of document.deploymentOptions.entries()) {
    const path = `deploymentOptions.${index}.priceSelection`
    const selection = option.priceSelection
    if (selection === undefined) {
      if (!publicScope)
        issues.push(
          issue(path, 'REQUIRED', '조직 발행의 계산은 계약 정책을 적용하는 가격 선택이 필요하다.'),
        )
      continue
    }
    const query = selection.query
    if (
      query.scope.kind !== scope.kind ||
      (query.scope.kind === 'organization' &&
        scope.kind === 'organization' &&
        query.scope.organizationId !== scope.organizationId) ||
      (publicScope ? query.contractPolicy !== undefined : query.contractPolicy !== contractPolicy)
    ) {
      issues.push(
        issue(
          `${path}.query`,
          'SCOPE_MISMATCH',
          '가격 조회는 발행 범위와 계약 정책이 같아야 한다.',
        ),
      )
    }
    for (const [revisionIndex, revision] of selection.revisions.entries()) {
      if (!referenceRevisionIds.includes(revision.id)) {
        issues.push(
          issue(
            `${path}.revisions.${revisionIndex}.id`,
            'REFERENCE_NOT_FOUND',
            '가격 개정이 발행 항목에 없다.',
          ),
        )
      }
      if (
        revision.scope.kind === 'organization' &&
        (publicScope ||
          scope.kind !== 'organization' ||
          revision.scope.organizationId !== scope.organizationId)
      ) {
        issues.push(
          issue(
            `${path}.revisions.${revisionIndex}.scope`,
            'SCOPE_MISMATCH',
            '다른 조직의 가격 개정을 읽을 수 없다.',
          ),
        )
      }
      if (
        revision.conversionFxRevisionId !== null &&
        !referenceRevisionIds.includes(revision.conversionFxRevisionId)
      ) {
        issues.push(
          issue(
            `${path}.revisions.${revisionIndex}.conversionFxRevisionId`,
            'REFERENCE_NOT_FOUND',
            '환율 개정이 발행 항목에 없다.',
          ),
        )
      }
    }
    for (const rate of query.conversionRates ?? []) {
      if (!referenceRevisionIds.includes(rate.revisionId)) {
        issues.push(
          issue(
            `${path}.query.conversionRates`,
            'REFERENCE_NOT_FOUND',
            '환율 개정이 발행 항목에 없다.',
          ),
        )
      }
    }
  }
  return issues
}

/** 환율은 0보다 커야 하고, 릴리스 통화가 아닌 통화마다 하나만 기록한다. */
function exchangeRateIssues(document: Document): FieldIssue[] {
  return [
    ...document.exchangeRates.flatMap(({ currency, rate }, index) => [
      ...(currency === document.currency
        ? [
            issue(
              `exchangeRates.${index}.currency`,
              'SAME_CURRENCY',
              '릴리스 통화의 환율은 기록하지 않는다',
            ),
          ]
        : []),
      ...(Decimal.parse(rate).isPositive()
        ? []
        : [issue(`exchangeRates.${index}.rate`, 'OUT_OF_RANGE', '환율은 0보다 커야 한다')]),
    ]),
    ...duplicateIssues(
      document.exchangeRates.map(({ currency }) => currency),
      (index) => `exchangeRates.${index}.currency`,
    ),
  ]
}

/** 업무 묶음 하나의 기간, 업무, 기본 선택 조합, 기준안 규칙이다. */
function workloadSetIssues(document: Document, set: SetDocument, base: string): FieldIssue[] {
  return [
    ...duplicateIssues(
      set.periods.map(({ periodId }) => periodId),
      (index) => `${base}.periods.${index}.periodId`,
    ),
    ...set.periods.flatMap(({ months }, index) =>
      isZero(months.value)
        ? [
            issue(
              `${base}.periods.${index}.months.value`,
              'OUT_OF_RANGE',
              '개월 수는 0보다 커야 한다',
            ),
          ]
        : [],
    ),
    ...duplicateIssues(
      set.workloads.map(({ id }) => id),
      (index) => `${base}.workloads.${index}.id`,
    ),
    ...set.workloads.flatMap((workload, index) =>
      workloadIssues(set, workload, `${base}.workloads.${index}`),
    ),
    ...selectionIssues(document, set, base, 'selection'),
    ...selectionIssues(document, set, base, 'baselineSelection'),
  ]
}

function workloadIssues(set: SetDocument, workload: WorkloadDocument, base: string): FieldIssue[] {
  const { multiplier, workingDaysPerMonth } = workload.demandProfile
  return [
    ...audienceIssues(set, workload, base),
    ...(isZero(multiplier.value)
      ? [issue(`${base}.demandProfile.multiplier.value`, 'OUT_OF_RANGE', '배수는 0보다 커야 한다')]
      : []),
    ...(Decimal.parse(workingDaysPerMonth.value).compare(Decimal.fromInteger(31)) > 0
      ? [
          issue(
            `${base}.demandProfile.workingDaysPerMonth.value`,
            'OUT_OF_RANGE',
            '월 근무일은 31일 이하여야 한다',
          ),
        ]
      : []),
  ]
}

/**
 * 사용자 수 기준 규칙이다. 업무는 기간별 참여율(1 이하)과 기간별 사용자 수(기간 직원 수 이하) 중 하나만
 * 지정하고, 업무 묶음의 모든 기간을 입력해야 한다.
 */
function audienceIssues(set: SetDocument, workload: WorkloadDocument, base: string): FieldIssue[] {
  const { participationRates, users } = workload
  if ((participationRates === undefined) === (users === undefined)) {
    return [
      issue(
        base,
        'USER_BASIS',
        '참여율과 업무별 사용자 수 중 하나를 지정해야 하고, 둘을 함께 지정할 수 없다',
      ),
    ]
  }
  const [field, values] =
    users === undefined
      ? (['participationRates', participationRates ?? {}] as const)
      : (['users', users] as const)
  const periodIds = set.periods.map(({ periodId }) => periodId)
  return [
    ...set.periods.flatMap(({ periodId, employees }) => {
      const value = values[periodId]
      if (value === undefined) {
        return [issue(`${base}.${field}.${periodId}`, 'MISSING', '기간의 값이 없다')]
      }
      const limit =
        field === 'participationRates'
          ? { value: Decimal.ONE, code: 'OUT_OF_RANGE', message: '참여율은 1 이하여야 한다' }
          : {
              value: Decimal.parse(employees.value),
              code: 'EXCEEDS_EMPLOYEES',
              message: '업무 사용자 수는 기간 직원 수를 넘을 수 없다',
            }
      return Decimal.parse(value.value).compare(limit.value) > 0
        ? [issue(`${base}.${field}.${periodId}.value`, limit.code, limit.message)]
        : []
    }),
    ...Object.keys(values)
      .filter((periodId) => !periodIds.includes(periodId))
      .map((periodId) =>
        issue(`${base}.${field}.${periodId}`, 'UNKNOWN_PERIOD', '정의되지 않은 기간이다'),
      ),
  ]
}

function gpuSizingIssues(document: Document): FieldIssue[] {
  const { headroomFactor, throughput, utilization } = document.gpuSizing
  return [
    ...(Decimal.parse(headroomFactor.value).compare(Decimal.ONE) < 0
      ? [issue('gpuSizing.headroomFactor.value', 'OUT_OF_RANGE', '여유율은 1 이상이어야 한다')]
      : []),
    ...(isZero(throughput.value)
      ? [issue('gpuSizing.throughput.value', 'OUT_OF_RANGE', '처리량은 0보다 커야 한다')]
      : []),
    ...(isZero(utilization.value) || Decimal.parse(utilization.value).compare(Decimal.ONE) > 0
      ? [
          issue(
            'gpuSizing.utilization.value',
            'OUT_OF_RANGE',
            '가동률은 0보다 크고 1 이하여야 한다',
          ),
        ]
      : []),
  ]
}

function optionIssues(option: OptionDocument, index: number): FieldIssue[] {
  const base = `deploymentOptions.${index}`
  return [
    ...recurringCostIssues(option, base),
    ...priceRuleIssues(option, base),
    ...readinessIssues(option, base),
    ...responseSpeedIssues(option, base),
  ]
}

/** API 응답 속도는 0보다 커야 한다. 응답 속도가 0이면 응답을 완료할 수 없기 때문이다. */
function responseSpeedIssues(option: OptionDocument, base: string): FieldIssue[] {
  const value = option.kind === 'api' ? option.responseSpeed?.value : undefined
  return value !== undefined && !Decimal.parse(value).isPositive()
    ? [issue(`${base}.responseSpeed.value`, 'OUT_OF_RANGE', '응답 속도는 0보다 커야 한다')]
    : []
}

/**
 * 임대 대안의 약정 기간은 시나리오의 단가 조건으로, 좌석형 대안의 약정 기간은 단가 조건으로 정한 결제 방식으로
 * 정하므로 기준정보에 지정할 수 없다.
 */
function readinessIssues(option: OptionDocument, base: string): FieldIssue[] {
  if (option.readiness?.commitmentMonths === undefined) {
    return []
  }
  const path = `${base}.readiness.commitmentMonths`
  if (option.kind === 'gpu' && option.acquisition.kind === 'rental') {
    return [
      issue(path, 'DERIVED_FIELD', '임대 대안의 약정 기간은 단가 조건으로 정하므로 지정할 수 없다'),
    ]
  }
  return option.kind === 'seat'
    ? [
        issue(
          path,
          'DERIVED_FIELD',
          '좌석형 대안의 약정 기간은 결제 방식으로 정하므로 지정할 수 없다',
        ),
      ]
    : []
}

/**
 * 반복 비용 규칙이다. 같은 비용 요소를 두 번 지정할 수 없고, GPU 대안이 아니면 GPU 수 기준 금액을 사용할 수
 * 없으며, 반복 비용으로 산정하는 요소를 가격 포함 요소로 함께 지정할 수 없다.
 */
function recurringCostIssues(option: OptionDocument, base: string): FieldIssue[] {
  const components = option.recurringCosts.map(({ component }) => component)
  return [
    ...duplicateIssues(components, (index) => `${base}.recurringCosts.${index}.component`),
    ...option.recurringCosts.flatMap(({ basis }, index) =>
      option.kind !== 'gpu' && basis === 'per_gpu_month'
        ? [
            issue(
              `${base}.recurringCosts.${index}.basis`,
              'UNSUPPORTED_BASIS',
              'GPU 대안이 아니면 GPU 수 기준 반복 비용을 사용할 수 없다',
            ),
          ]
        : [],
    ),
    ...option.bundledComponents.flatMap((component, index) =>
      components.includes(component)
        ? [
            issue(
              `${base}.bundledComponents.${index}`,
              'CONFLICTING_COMPONENT',
              '반복 비용으로 산정하는 요소를 가격 포함 요소로 지정할 수 없다',
            ),
          ]
        : [],
    ),
  ]
}

function priceRuleIssues(option: OptionDocument, base: string): FieldIssue[] {
  if (option.kind === 'seat') {
    return [...seatPriceIssues(option, base), ...priceSelectionIssues(option, base)]
  }
  if (option.kind === 'api') {
    const { inputPerMillion, outputPerMillion, sourceRef, cache, batch } = option.pricing
    const discountRate =
      batch === undefined || batch.kind === 'prices' ? undefined : Decimal.parse(batch.discountRate)
    return [
      ...priceSelectionIssues(option, base),
      ...([inputPerMillion, outputPerMillion].some(
        (price) => price !== undefined && isZero(price),
      ) && sourceRef === undefined
        ? [zeroPriceIssue(`${base}.pricing`)]
        : []),
      ...(cache !== undefined &&
      [cache.readPerMillion, cache.writePerMillion].some(isZero) &&
      cache.sourceRef === undefined
        ? [zeroPriceIssue(`${base}.pricing.cache`)]
        : []),
      ...(batch?.kind === 'prices' &&
      [batch.inputPerMillion, batch.outputPerMillion].some(
        (price) => price !== undefined && isZero(price),
      ) &&
      batch.sourceRef === undefined
        ? [zeroPriceIssue(`${base}.pricing.batch`)]
        : []),
      ...(batch?.kind === 'prices' &&
      batch.cache !== undefined &&
      [batch.cache.readPerMillion, batch.cache.writePerMillion].some(isZero) &&
      batch.cache.sourceRef === undefined &&
      batch.sourceRef === undefined
        ? [zeroPriceIssue(`${base}.pricing.batch.cache`)]
        : []),
      ...(discountRate !== undefined &&
      (discountRate.isZero() || discountRate.compare(Decimal.ONE) >= 0)
        ? [
            issue(
              `${base}.pricing.batch.discountRate`,
              'OUT_OF_RANGE',
              '배치 할인율은 0보다 크고 1보다 작아야 한다',
            ),
          ]
        : []),
    ]
  }
  const gpusPerUnit = Decimal.parse(option.gpusPerUnit.value)
  const unitIssues =
    gpusPerUnit.isZero() || !gpusPerUnit.isInteger()
      ? [issue(`${base}.gpusPerUnit.value`, 'OUT_OF_RANGE', '단위 GPU 수는 양의 정수여야 한다')]
      : []
  unitIssues.push(...priceSelectionIssues(option, base))
  const { acquisition } = option
  if (acquisition.kind === 'purchase') {
    return [
      ...unitIssues,
      ...priceIssues(acquisition, `${base}.acquisition`, option.priceSelection !== undefined),
    ]
  }
  return [
    ...unitIssues,
    ...acquisition.prices.flatMap((price, priceIndex) => {
      const path = `${base}.acquisition.prices.${priceIndex}`
      const duplicate = acquisition.prices
        .slice(0, priceIndex)
        .some((earlier) => earlier.pricingCondition === price.pricingCondition)
      return duplicate
        ? [issue(path, 'DUPLICATE_PRICING_CONDITION', '같은 단가 조건의 단가가 이미 있다')]
        : [
            ...priceIssues(price, path, option.priceSelection !== undefined),
            ...rentalTermIssues(price, path),
          ]
    }),
  ]
}

function priceSelectionIssues(option: OptionDocument, path: string): FieldIssue[] {
  if (option.priceSelection === undefined) return []
  try {
    validatePriceSelectionOwner(option.priceSelection, option.id)
    return []
  } catch (error) {
    if (!(error instanceof PlatformDomainError)) throw error
    return [issue(path + '.priceSelection', 'INVALID_PRICE_SELECTION', error.message)]
  }
}

function rentalTermIssues(price: RentalPriceDocument, path: string): FieldIssue[] {
  try {
    validateRentalTerms({
      ...optionalDecimal('commitmentMonths', price.commitmentMonths),
      ...optionalDecimal('upfrontPerUnit', price.upfrontPerUnit),
      ...optionalDecimal('billedHoursPerMonth', price.billedHoursPerMonth),
    })
  } catch (error) {
    if (error instanceof InvalidInputError)
      return [issue(`${path}.${error.field}`, 'INVALID_RENTAL_TERMS', error.message)]
    throw error
  }
  return price.upfrontPerUnit !== undefined &&
    isZero(price.upfrontPerUnit) &&
    price.sourceRef === undefined
    ? [zeroPriceIssue(`${path}.upfrontPerUnit`)]
    : []
}

/**
 * 좌석형 대안의 단가 규칙이다. 결제 방식마다 단가를 한 번만 지정하고, 0원 단가에는 근거가 있어야 하며, 최소 좌석
 * 수는 양의 정수여야 한다.
 */
function seatPriceIssues(option: SeatOptionDocument, base: string): FieldIssue[] {
  const minimumSeats =
    option.minimumSeats === undefined ? undefined : Decimal.parse(option.minimumSeats.value)
  return [
    ...(minimumSeats !== undefined && (minimumSeats.isZero() || !minimumSeats.isInteger())
      ? [issue(`${base}.minimumSeats.value`, 'OUT_OF_RANGE', '최소 좌석 수는 양의 정수여야 한다')]
      : []),
    ...option.prices.flatMap((price, index) => {
      const path = `${base}.prices.${index}`
      if (option.prices.slice(0, index).some((earlier) => earlier.billing === price.billing)) {
        return [issue(path, 'DUPLICATE_BILLING', '같은 결제 방식의 단가가 이미 있다')]
      }
      return isZero(price.pricePerSeatPerMonth) && price.sourceRef === undefined
        ? [zeroPriceIssue(path)]
        : []
    }),
  ]
}

/** 단가는 GPU 단가와 단위 단가 중 하나만 지정하고, 0원 단가에는 근거가 있어야 한다. */
function priceIssues(price: PriceDocument, path: string, allowMissing = false): FieldIssue[] {
  const values = [price.pricePerGpu, price.pricePerUnit].filter(
    (value): value is string => value !== undefined,
  )
  if (allowMissing && values.length === 0) return []
  if (values.length !== 1) {
    return [
      issue(
        path,
        'PRICE_BASIS',
        'GPU 단가와 단위 단가 중 하나를 지정해야 하고, 둘을 함께 지정할 수 없다',
      ),
    ]
  }
  return values.some(isZero) && price.sourceRef === undefined ? [zeroPriceIssue(path)] : []
}

function zeroPriceIssue(path: string): FieldIssue {
  return issue(path, 'ZERO_PRICE_WITHOUT_SOURCE', '0원 단가에는 근거(sourceRef)가 있어야 한다')
}

function selectionIssues(
  document: Document,
  set: SetDocument,
  base: string,
  key: 'selection' | 'baselineSelection',
) {
  const selection = set[key]
  const workloadIds = set.workloads.map(({ id }) => id)
  return [
    ...set.workloads.flatMap((workload) => {
      const path = `${base}.${key}.${workload.id}`
      const optionId = selection[workload.id]
      if (optionId === undefined) {
        return [issue(path, 'MISSING', '업무의 기본 선택이 없다')]
      }
      const option = document.deploymentOptions.find(({ id }) => id === optionId)
      if (option === undefined) {
        return [issue(path, 'UNKNOWN_OPTION', '정의되지 않은 대안이다')]
      }
      return meetsWorkloadConditions(workload, option)
        ? []
        : [issue(path, 'INELIGIBLE_OPTION', '업무 조건을 충족하지 않는 대안이다')]
    }),
    ...Object.keys(selection)
      .filter((workloadId) => !workloadIds.includes(workloadId))
      .map((workloadId) =>
        issue(`${base}.${key}.${workloadId}`, 'UNKNOWN_WORKLOAD', '업무 묶음에 없는 업무다'),
      ),
  ]
}

/**
 * 대안이 업무의 요구 품질 등급, 데이터 처리 조건, 사용 방식을 충족하는지 확인한다. 좌석형 대안은 사람이 직접
 * 사용하는 업무에만 적용한다.
 */
function meetsWorkloadConditions(workload: WorkloadDocument, option: OptionDocument): boolean {
  const tierMet = meetsQualityTier(option.qualityTier, workload.requiredTier.value)
  const dataMet =
    workload.dataRequirement.value !== 'self_managed_only' ||
    option.dataEnvironment === 'self_managed'
  const usageMet = option.kind !== 'seat' || workload.usageMode.value === 'interactive'
  return tierMet && dataMet && usageMet
}

function crossoverIssues(document: Document): FieldIssue[] {
  const crossover = document.defaults.crossover
  const selfHost = document.deploymentOptions.find(({ id }) => id === crossover.selfHostOptionId)
  const isRental = selfHost?.kind === 'gpu' && selfHost.acquisition.kind === 'rental'
  const hasApiPeer = document.deploymentOptions.some(
    (option) => option.kind === 'api' && option.qualityTier === selfHost?.qualityTier,
  )
  const min = Decimal.parse(crossover.minMonthlyTokens)
  const step = Decimal.parse(crossover.thresholdStep)
  return [
    ...(isRental
      ? []
      : [
          issue(
            'defaults.crossover.selfHostOptionId',
            'NOT_RENTAL_OPTION',
            '전환 지점 분석에는 GPU 임대 대안이 필요하다',
          ),
        ]),
    ...(!isRental || hasApiPeer
      ? []
      : [
          issue(
            'defaults.crossover.selfHostOptionId',
            'NO_API_OPTION',
            '전환 지점 대안과 품질 등급이 같은 API 대안이 필요하다',
          ),
        ]),
    ...crossover.operatingCosts.flatMap(({ basis }, index) =>
      basis === 'per_gpu_month'
        ? [
            issue(
              `defaults.crossover.operatingCosts.${index}.basis`,
              'UNSUPPORTED_BASIS',
              '운영 고정비는 월 또는 연 금액이어야 한다',
            ),
          ]
        : [],
    ),
    ...(min.isZero()
      ? [
          issue(
            'defaults.crossover.minMonthlyTokens',
            'OUT_OF_RANGE',
            '사용량 범위의 최솟값은 0보다 커야 한다',
          ),
        ]
      : []),
    ...(Decimal.parse(crossover.maxMonthlyTokens).compare(min) <= 0
      ? [
          issue(
            'defaults.crossover.maxMonthlyTokens',
            'OUT_OF_RANGE',
            '사용량 범위의 최댓값은 최솟값보다 커야 한다',
          ),
        ]
      : []),
    ...(step.isZero()
      ? [issue('defaults.crossover.thresholdStep', 'OUT_OF_RANGE', '탐색 단위는 0보다 커야 한다')]
      : []),
    ...(Decimal.parse(crossover.maxThroughput).compare(step) < 0
      ? [
          issue(
            'defaults.crossover.maxThroughput',
            'OUT_OF_RANGE',
            '최대 처리량은 탐색 단위 이상이어야 한다',
          ),
        ]
      : []),
    ...duplicateIssues(
      crossover.operatingCosts.map(({ component }) => component),
      (index) => `defaults.crossover.operatingCosts.${index}.component`,
    ),
  ]
}

/**
 * 민감도 범위 규칙이다. 범위를 적용하는 업무 묶음은 릴리스에 있어야 하고, 요청당 토큰 범위의 업무는 적용하는
 * 모든 업무 묶음에 있어야 한다. 또한 직원 수 배수는 참여율을 사용하는 업무 묶음에만 적용한다.
 */
function assumptionIssues(document: Document): FieldIssue[] {
  const setIds = document.workloadSets.map(({ id }) => id)
  return [
    ...duplicateIssues(
      document.assumptionRanges.map(({ assumptionId }) => assumptionId),
      (index) => `assumptionRanges.${index}.assumptionId`,
    ),
    ...document.assumptionRanges.flatMap((range, index) => [
      ...range.workloadSetIds.flatMap((setId, setIndex) =>
        setIds.includes(setId)
          ? []
          : [
              issue(
                `assumptionRanges.${index}.workloadSetIds.${setIndex}`,
                'UNKNOWN_WORKLOAD_SET',
                '정의되지 않은 업무 묶음이다',
              ),
            ],
      ),
      ...(['low', 'high'] as const).flatMap((side) => {
        const adjustment = range[side]
        const path = `assumptionRanges.${index}.${side}`
        if (adjustment.kind === 'workload_tokens') {
          const sets = document.workloadSets.filter(({ id }) => range.workloadSetIds.includes(id))
          return sets.every(({ workloads }) =>
            workloads.some(({ id }) => id === adjustment.workloadId),
          )
            ? []
            : [
                issue(
                  `${path}.workloadId`,
                  'UNKNOWN_WORKLOAD',
                  '범위를 적용하는 업무 묶음에 없는 업무다',
                ),
              ]
        }
        return isZero(adjustment.factor)
          ? [issue(`${path}.factor`, 'OUT_OF_RANGE', '배수는 0보다 커야 한다')]
          : []
      }),
      ...multiplierOrderIssues(range, index),
      ...ineffectiveRangeIssues(document, range, index),
      ...employeesMultiplierIssues(document, range, index),
    ]),
  ]
}

/**
 * 사용자 수 배수와 참여율 배수는 상한(기간 직원 수, 참여율 1)을 넘지 않는다. 따라서 높음 값의 배수를 적용해도
 * 적용 묶음의 모든 업무가 이미 상한이면 높음 값이 기준 가정과 같아지므로, 이런 범위는 기준정보 오류로 거부한다.
 */
function ineffectiveRangeIssues(
  document: Document,
  range: Document['assumptionRanges'][number],
  index: number,
): FieldIssue[] {
  const { high } = range
  if (high.kind !== 'users_multiplier' && high.kind !== 'participation_multiplier') {
    return []
  }
  if (Decimal.parse(high.factor).compare(Decimal.ONE) <= 0) {
    return []
  }
  const sets = document.workloadSets.filter(({ id }) => range.workloadSetIds.includes(id))
  const belowCap = sets.some((set) =>
    set.workloads.some((workload) =>
      set.periods.some(({ periodId, employees }) => {
        if (high.kind === 'users_multiplier') {
          const users = workload.users?.[periodId]
          return (
            users !== undefined &&
            Decimal.parse(users.value).compare(Decimal.parse(employees.value)) < 0
          )
        }
        const rate = workload.participationRates?.[periodId]
        return rate !== undefined && Decimal.parse(rate.value).compare(Decimal.ONE) < 0
      }),
    ),
  )
  return belowCap
    ? []
    : [
        issue(
          `assumptionRanges.${index}.high.factor`,
          'INEFFECTIVE_RANGE',
          '높음 값의 배수를 적용해도 모든 업무가 상한에 걸려 값이 달라지지 않는다',
        ),
      ]
}

/**
 * 업무별 사용자 수를 사용하는 업무의 토큰 수요는 직원 수와 관계가 없고, 직원 수는 좌석 수의 상한에만 사용한다.
 * 따라서 이런 업무 묶음에 직원 수 배수를 적용하면 좌석형 대안과 토큰 기반 대안이 서로 다른 인원으로 계산되므로,
 * 이런 범위는 기준정보 오류로 거부한다.
 */
function employeesMultiplierIssues(
  document: Document,
  range: Document['assumptionRanges'][number],
  index: number,
): FieldIssue[] {
  if (range.low.kind !== 'employees_multiplier' && range.high.kind !== 'employees_multiplier') {
    return []
  }
  return range.workloadSetIds.flatMap((setId, setIndex) => {
    const set = document.workloadSets.find(({ id }) => id === setId)
    return set?.workloads.some(({ users }) => users !== undefined) === true
      ? [
          issue(
            `assumptionRanges.${index}.workloadSetIds.${setIndex}`,
            'USER_BASIS_MISMATCH',
            '직원 수 배수는 업무별 사용자 수를 사용하는 업무 묶음에 적용할 수 없다',
          ),
        ]
      : []
  })
}

/** 같은 종류의 배수이면 높음 값의 배수가 낮음 값의 배수 이상이어야 한다. */
function multiplierOrderIssues(
  range: Document['assumptionRanges'][number],
  index: number,
): FieldIssue[] {
  const { low, high } = range
  if (low.kind === 'workload_tokens' || high.kind !== low.kind) {
    return []
  }
  return Decimal.parse(high.factor).compare(Decimal.parse(low.factor)) < 0
    ? [
        issue(
          `assumptionRanges.${index}.high.factor`,
          'OUT_OF_RANGE',
          '높음 값의 배수는 낮음 값의 배수 이상이어야 한다',
        ),
      ]
    : []
}

function duplicateIssues(ids: readonly string[], pathOf: (index: number) => string): FieldIssue[] {
  return ids.flatMap((id, index) =>
    ids.indexOf(id) === index
      ? []
      : [issue(pathOf(index), 'DUPLICATE', `같은 ID가 이미 있다: ${id}`)],
  )
}

function isZero(value: string): boolean {
  return Decimal.parse(value).isZero()
}

// 계산 형식으로 변환

function toReferenceRelease(document: Document): ReferenceRelease {
  const release: ReferenceRelease = {
    releaseId: document.releaseId,
    title: document.title,
    currency: document.currency,
    priceAsOf: document.priceAsOf,
    verification: document.verification,
    sourceNote: document.sourceNote,
    ...(document.schemaVersion === 3
      ? {
          publication: Object.freeze({
            ...document.publication,
            scope: Object.freeze({ ...document.publication.scope }),
            referenceRevisionIds: Object.freeze([...document.publication.referenceRevisionIds]),
          }),
        }
      : {}),
    workloadSets: freezeAll(document.workloadSets.map(toWorkloadSet)),
    gpuSizing: Object.freeze({
      headroomFactor: sourcedDecimal(document.gpuSizing.headroomFactor),
      throughput: Object.freeze({
        ...sourcedDecimal(document.gpuSizing.throughput),
        source: document.gpuSizing.throughput.source,
      }),
      utilization: sourcedDecimal(document.gpuSizing.utilization),
    }),
    options: freezeAll(document.deploymentOptions.map(toOptionTemplate)),
    defaults: Object.freeze({
      pricingCondition: document.defaults.pricingCondition,
      crossover: Object.freeze({
        selfHostOptionId: document.defaults.crossover.selfHostOptionId,
        minMonthlyTokens: Decimal.parse(document.defaults.crossover.minMonthlyTokens),
        maxMonthlyTokens: Decimal.parse(document.defaults.crossover.maxMonthlyTokens),
        chartPoints: document.defaults.crossover.chartPoints,
        thresholdStep: Decimal.parse(document.defaults.crossover.thresholdStep),
        maxThroughput: Decimal.parse(document.defaults.crossover.maxThroughput),
        operatingCosts: freezeAll(document.defaults.crossover.operatingCosts.map(toRecurringCost)),
      }),
    }),
    assumptionRanges: freezeAll(
      document.assumptionRanges.map((range) => ({
        assumptionId: range.assumptionId,
        label: range.label,
        note: range.note,
        ...optional('sourceRef', range.sourceRef),
        low: toAdjustment(range.low),
        high: toAdjustment(range.high),
        workloadSetIds: Object.freeze([...range.workloadSetIds]),
      })),
    ),
    exchangeRates: freezeAll(
      document.exchangeRates.map(({ currency, rate, asOf, sourceRef, note }) => ({
        currency,
        rate: Decimal.parse(rate),
        asOf,
        sourceRef,
        ...optional('note', note),
      })),
    ),
    knownIssues: freezeAll(
      document.knownIssues.map((knownIssue) => ({
        ...knownIssue,
        refs: Object.freeze([...knownIssue.refs]),
      })),
    ),
  }
  return Object.freeze(release)
}

function toWorkloadSet(set: SetDocument): WorkloadSet {
  return {
    id: set.id,
    name: set.name,
    description: set.description,
    periods: freezeAll(
      set.periods.map((period) => ({
        periodId: period.periodId,
        label: period.label,
        months: sourcedDecimal(period.months),
        employees: sourcedDecimal(period.employees),
      })),
    ),
    workloads: freezeAll(set.workloads.map(toWorkloadTemplate)),
    selection: Object.freeze({ ...set.selection }),
    baselineSelection: Object.freeze({ ...set.baselineSelection }),
  }
}

/** 업무별 사용자 수가 있으면 사용자 수 업무로, 없으면 참여율 업무로 변환한다. 규칙 검사로 둘 중 하나만 있다. */
function toWorkloadTemplate(workload: WorkloadDocument): WorkloadTemplate {
  const base = {
    id: workload.id,
    name: workload.name,
    description: workload.description,
    requiredTier: sourcedValue(workload.requiredTier),
    dataRequirement: sourcedValue(workload.dataRequirement),
    usageMode: sourcedValue(workload.usageMode),
    demandProfile: Object.freeze({
      requestsPerUserPerDay: sourcedDecimal(workload.demandProfile.requestsPerUserPerDay),
      inputTokensPerRequest: sourcedDecimal(workload.demandProfile.inputTokensPerRequest),
      outputTokensPerRequest: sourcedDecimal(workload.demandProfile.outputTokensPerRequest),
      multiplier: sourcedDecimal(workload.demandProfile.multiplier),
      workingDaysPerMonth: sourcedDecimal(workload.demandProfile.workingDaysPerMonth),
    }),
  }
  return workload.users === undefined
    ? { ...base, participationRates: periodValues(workload.participationRates ?? {}) }
    : { ...base, users: periodValues(workload.users) }
}

function periodValues(
  values: Readonly<Record<string, Parameters<typeof sourcedDecimal>[0]>>,
): Readonly<Record<string, SourcedValue<Decimal>>> {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(values).map(([periodId, value]) => [periodId, sourcedDecimal(value)]),
    ),
  )
}

type ApiPricingDocument = Extract<OptionDocument, { kind: 'api' }>['pricing']

function toCachePricing(cache: ApiPricingDocument['cache']) {
  return cache === undefined
    ? {}
    : {
        cache: Object.freeze({
          readPerMillion: Decimal.parse(cache.readPerMillion),
          writePerMillion: Decimal.parse(cache.writePerMillion),
          ...optional('sourceRef', cache.sourceRef),
          ...optional('note', cache.note),
        }),
      }
}

function toBatchPricing(batch: ApiPricingDocument['batch']) {
  if (batch?.kind === 'prices')
    return {
      batch: Object.freeze({
        kind: 'prices' as const,
        ...optionalDecimal('inputPerMillion', batch.inputPerMillion),
        ...optionalDecimal('outputPerMillion', batch.outputPerMillion),
        ...toCachePricing(batch.cache),
        ...optional('sourceRef', batch.sourceRef),
        ...optional('note', batch.note),
      }),
    }
  return batch === undefined
    ? {}
    : {
        batch: Object.freeze({
          ...optional('kind', batch.kind),
          discountRate: Decimal.parse(batch.discountRate),
          ...optional('sourceRef', batch.sourceRef),
          ...optional('note', batch.note),
        }),
      }
}

function toOptionTemplate(option: OptionDocument): DeploymentOptionTemplate {
  const base = {
    id: option.id,
    name: option.name,
    model: option.model,
    qualityTier: option.qualityTier,
    dataEnvironment: option.dataEnvironment,
    recurringCosts: freezeAll(option.recurringCosts.map(toRecurringCost)),
    bundledComponents: Object.freeze([...option.bundledComponents]),
    readiness: toReadiness(option.readiness),
  }
  if (option.kind === 'api') {
    return {
      ...base,
      kind: 'api',
      channel: option.channel,
      ...optional('priceSelection', option.priceSelection),
      ...(option.priceReferences === undefined
        ? {}
        : { priceReferences: Object.freeze({ ...option.priceReferences }) }),
      pricing: Object.freeze({
        ...optionalDecimal('inputPerMillion', option.pricing.inputPerMillion),
        ...optionalDecimal('outputPerMillion', option.pricing.outputPerMillion),
        ...optional('sourceRef', option.pricing.sourceRef),
        ...optional('note', option.pricing.note),
        ...toCachePricing(option.pricing.cache),
        ...toBatchPricing(option.pricing.batch),
      }),
      ...(option.responseSpeed === undefined
        ? {}
        : { responseSpeed: toUncertainValue(option.responseSpeed) }),
    }
  }
  if (option.kind === 'seat') {
    return {
      ...base,
      kind: 'seat',
      ...optional('priceSelection', option.priceSelection),
      ...(option.minimumSeats === undefined
        ? {}
        : { minimumSeats: sourcedDecimal(option.minimumSeats) }),
      prices: freezeAll(
        option.prices.map((price) => ({
          billing: price.billing,
          pricePerSeatPerMonth: Decimal.parse(price.pricePerSeatPerMonth),
          ...optional('sourceRef', price.sourceRef),
          ...optional('note', price.note),
        })),
      ),
    }
  }
  const { acquisition } = option
  return {
    ...base,
    kind: 'gpu',
    ...optional('priceSelection', option.priceSelection),
    hosting: option.hosting,
    hardware: option.hardware,
    gpusPerUnit: sourcedDecimal(option.gpusPerUnit),
    acquisition:
      acquisition.kind === 'rental'
        ? Object.freeze({
            kind: 'rental',
            billingUnit: acquisition.billingUnit,
            prices: freezeAll(
              acquisition.prices.map((price) => ({
                pricingCondition: price.pricingCondition,
                ...toPrice(price),
                ...optionalDecimal('commitmentMonths', price.commitmentMonths),
                ...optionalDecimal('upfrontPerUnit', price.upfrontPerUnit),
                ...optionalDecimal('billedHoursPerMonth', price.billedHoursPerMonth),
              })),
            ),
          })
        : Object.freeze({ kind: 'purchase', ...toPrice(acquisition) }),
  }
}

/** 지정한 운영 준비 조건 항목만 보관한다. 지정하지 않은 항목은 미확인이다. */
function toReadiness(readiness: OptionDocument['readiness']): ReadinessTemplate {
  return Object.freeze(
    Object.fromEntries(
      READINESS_FIELDS.flatMap((field) => {
        const item = readiness?.[field]
        return item === undefined ? [] : [[field, toUncertainValue(item)]]
      }),
    ),
  )
}

/** 값이 없을 수 있는 기준정보 값이다. 값이 없으면 미확인이며, note에 사유를 기록한다. */
function toUncertainValue(item: {
  readonly value?: string | undefined
  readonly sourceRef?: string | undefined
  readonly note?: string | undefined
}): ReadinessTemplateValue {
  return Object.freeze({
    ...optionalDecimal('value', item.value),
    ...optional('sourceRef', item.sourceRef),
    ...optional('note', item.note),
  })
}

function toPrice(price: PriceDocument & { readonly note?: string | undefined }) {
  return {
    ...optionalDecimal('pricePerGpu', price.pricePerGpu),
    ...optionalDecimal('pricePerUnit', price.pricePerUnit),
    ...optional('sourceRef', price.sourceRef),
    ...optional('note', price.note),
  }
}

function toRecurringCost(cost: Document['defaults']['crossover']['operatingCosts'][number]) {
  const recurring: RecurringCostTemplate = {
    component: cost.component,
    basis: cost.basis,
    amount: Decimal.parse(cost.amount),
    ...optional('sourceRef', cost.sourceRef),
    ...optional('note', cost.note),
  }
  return recurring
}

function toAdjustment(
  adjustment: Document['assumptionRanges'][number]['low'],
): AssumptionAdjustment {
  if (adjustment.kind === 'workload_tokens') {
    return Object.freeze({
      kind: adjustment.kind,
      workloadId: adjustment.workloadId,
      inputTokensPerRequest: Decimal.parse(adjustment.inputTokensPerRequest),
      outputTokensPerRequest: Decimal.parse(adjustment.outputTokensPerRequest),
    })
  }
  return Object.freeze({ kind: adjustment.kind, factor: Decimal.parse(adjustment.factor) })
}

function sourcedDecimal(value: {
  readonly value: string
  readonly sourceRef?: string | undefined
  readonly note?: string | undefined
}): SourcedValue<Decimal> {
  return sourcedValue({ ...value, value: Decimal.parse(value.value) })
}

function sourcedValue<T>(value: {
  readonly value: T
  readonly sourceRef?: string | undefined
  readonly note?: string | undefined
}): SourcedValue<T> {
  return Object.freeze({
    value: value.value,
    ...optional('sourceRef', value.sourceRef),
    ...optional('note', value.note),
  })
}

function optional<K extends string, V>(key: K, value: V | undefined): Partial<Record<K, V>> {
  return value === undefined ? {} : ({ [key]: value } as Record<K, V>)
}

function optionalDecimal<K extends string>(
  key: K,
  value: string | undefined,
): Partial<Record<K, Decimal>> {
  return optional(key, value === undefined ? undefined : Decimal.parse(value))
}

function freezeAll<T extends object>(items: readonly T[]): readonly T[] {
  return Object.freeze(items.map((item) => Object.freeze(item)))
}
