import type { ByteHasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  ActualPeriodMappingDto,
  ActualPeriodMappingListDto,
  ActualsSummaryDto,
} from '@/application/platform/dtos/actuals'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ActualConversionPolicy,
  PeriodMappingRecord,
} from '@/application/platform/ports/actuals'
import type { StoredBudgetBaseline } from '@/application/platform/ports/budget-baselines'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireProject } from '@/application/platform/use-cases/projects/project-context'
import {
  ACTUAL_COMPONENTS,
  ACTUAL_COST_KINDS,
  type ActualComponent,
  type ActualCostKind,
} from '@/domain/platform/billing/actual-record'
import { dayIndexOf } from '@/domain/platform/billing/billing-values'
import {
  actualPeriodIssues,
  compareBudgetActuals,
  type ActualCostScope,
  type ActualPeriod,
} from '@/domain/platform/billing/budget-actuals'
import { isCurrencyCode } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { canonicalJson } from '@/application/mappers/canonical-json'

/** 프로젝트당 기간 대응 수의 초기 한도다. */
export const MAX_PROJECT_PERIOD_MAPPINGS = 100
const RATE = /^\d{1,12}(?:\.\d{1,12})?$/

interface FieldError {
  readonly path: string
  readonly code: string
}
const invalid = (errors: readonly FieldError[]) =>
  new PlatformError('VALIDATION_FAILED', '기간 대응 입력을 확인한다.', {
    fieldErrors: errors.map(({ path, code }) => ({ path, code, message: '입력을 확인한다' })),
  })

/** 기간 대응이 비교에 사용할 승인 예산의 통화와 기간별 금액이다. */
function budgetOf(
  baseline: StoredBudgetBaseline,
  amounts: ActualConversionPolicy['budgetAmounts'],
) {
  const { snapshot } = baseline
  const source = amounts === 'display' ? snapshot.display.periods : snapshot.periods
  return {
    currency: amounts === 'display' ? snapshot.display.currency : snapshot.calculationCurrency,
    periods: snapshot.periods.map((period) => ({
      periodId: period.periodId,
      label: period.label,
      budget: source.find(({ periodId }) => periodId === period.periodId)?.amount ?? period.amount,
    })),
  }
}

async function requireBaselineOf(
  tx: BillingTransactionalPorts,
  organizationId: string,
  projectId: string,
  baselineId: string,
): Promise<StoredBudgetBaseline> {
  const baseline = await tx.baselines.findInOrganizations(baselineId, [organizationId])
  if (baseline === null || baseline.projectId !== projectId) throw new PlatformError('NOT_FOUND')
  return baseline
}

function periodMappingDto(
  record: PeriodMappingRecord,
  budgetCurrency: string,
): ActualPeriodMappingDto {
  return {
    id: record.id,
    projectId: record.projectId,
    baselineId: record.baselineId,
    periods: record.periods,
    costScope: record.costScope,
    conversionPolicy: record.conversionPolicy,
    budgetCurrency,
    contentHash: record.contentHash,
    createdBy: record.createdBy,
    createdAt: record.createdAt.toISOString(),
  }
}

export interface CreateActualPeriodMappingInput {
  readonly baselineId: string
  /** 요청할 때 확인한 같은 예산의 마지막 기간 대응 ID다. 없었으면 null이고, 생략하면 확인하지 않는다. */
  readonly expectedMappingId?: string | null
  readonly periods: readonly ActualPeriod[]
  readonly costScope: { readonly components: readonly string[]; readonly coverage: string }
  readonly conversionPolicy: {
    readonly budgetAmounts: string
    readonly rate: {
      readonly from: string
      readonly to: string
      readonly rate: string
      readonly asOf: string
    } | null
  }
}

/** 비용 범위와 환산 정책을 확인하고, 문제가 없으면 저장할 형식으로 바꾼다. */
function policyOf(
  input: CreateActualPeriodMappingInput,
  baseline: StoredBudgetBaseline,
): { scope: ActualCostScope; policy: ActualConversionPolicy; currency: string } {
  const errors: FieldError[] = []
  const { components, coverage } = input.costScope
  if (
    components.length === 0 ||
    new Set(components).size !== components.length ||
    components.some((component) => !(ACTUAL_COMPONENTS as readonly string[]).includes(component))
  )
    errors.push({ path: 'costScope.components', code: 'COMPONENT_INVALID' })
  if (coverage !== 'full' && coverage !== 'partial')
    errors.push({ path: 'costScope.coverage', code: 'COVERAGE_INVALID' })
  const amounts = input.conversionPolicy.budgetAmounts
  if (amounts !== 'calculation' && amounts !== 'display')
    throw invalid([
      ...errors,
      { path: 'conversionPolicy.budgetAmounts', code: 'BUDGET_AMOUNTS_INVALID' },
    ])
  const currency = budgetOf(baseline, amounts).currency
  const rate = input.conversionPolicy.rate
  if (rate !== null) {
    if (
      !isCurrencyCode(rate.from) ||
      !isCurrencyCode(rate.to) ||
      rate.from === rate.to ||
      !RATE.test(rate.rate) ||
      Decimal.parse(rate.rate).isZero() ||
      dayIndexOf(rate.asOf) === null
    )
      errors.push({ path: 'conversionPolicy.rate', code: 'RATE_INVALID' })
    else if (rate.to !== currency)
      errors.push({ path: 'conversionPolicy.rate.to', code: 'RATE_CURRENCY_MISMATCH' })
  }
  if (errors.length > 0) throw invalid(errors)
  return {
    scope: {
      components: [...components].sort() as ActualComponent[],
      coverage: coverage as ActualCostScope['coverage'],
    },
    policy: {
      budgetAmounts: amounts,
      rate:
        rate === null
          ? null
          : {
              from: rate.from,
              to: rate.to,
              rate: Decimal.parse(rate.rate).toString(),
              asOf: rate.asOf,
            },
    },
    currency,
  }
}

/**
 * 승인 예산의 기간과 실제 달력 날짜의 대응을 저장한다(UC40, M11). 예산 승인과 실적 읽기 권한이 모두 필요하다. 먼저 철회하지
 * 않은 같은 프로젝트의 예산인지 확인하고, 모든 예산 기간에 겹치지 않는 날짜를 지정했는지 검사한다. 다음으로 비용 범위와
 * 고정 환율을 확인하고, 예상한 마지막 대응과 다르면 409로 거부한다. 저장한 대응은 바꾸지 않고, 새 대응은 새 행이다.
 */
export class CreateActualPeriodMapping {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly ids: IdGenerator
      readonly hasher: ByteHasher
    },
  ) {}

  execute(
    context: RequestContext,
    projectId: string,
    input: CreateActualPeriodMappingInput,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<ActualPeriodMappingDto> {
    const work = async (tx: BillingTransactionalPorts): Promise<ActualPeriodMappingDto> => {
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      // 프로젝트 변경과 같은 순서로 사용자 행을 먼저 잠근다.
      const user = await tx.users.findById(context.actor.userId, true)
      if (user === null || user.deletedAt !== null) throw new PlatformError('UNAUTHENTICATED')
      const project = await requireProject(tx, context, projectId, 'actuals.periods_create', true)
      const baseline = await requireBaselineOf(
        tx,
        project.organizationId,
        project.id,
        input.baselineId,
      )
      if (baseline.status === 'withdrawn')
        throw invalid([{ path: 'baselineId', code: 'BASELINE_WITHDRAWN' }])
      const { scope, policy, currency } = policyOf(input, baseline)
      const issues = actualPeriodIssues(
        baseline.snapshot.periods.map(({ periodId }) => periodId),
        input.periods,
      )
      if (issues.length > 0)
        throw invalid(issues.map(({ periodId, code }) => ({ path: `periods.${periodId}`, code })))
      const existing = await tx.actuals.listPeriodMappings(
        project.organizationId,
        project.id,
        baseline.id,
      )
      if (
        input.expectedMappingId !== undefined &&
        (existing[0]?.id ?? null) !== input.expectedMappingId
      )
        throw new PlatformError('BILLING_MAPPING_CONFLICT', undefined, {
          details: { currentMappingId: existing[0]?.id ?? null },
        })
      if (existing.length >= MAX_PROJECT_PERIOD_MAPPINGS)
        throw new PlatformError(
          'QUOTA_EXCEEDED',
          `예산 1개의 기간 대응은 ${MAX_PROJECT_PERIOD_MAPPINGS}개까지 저장한다.`,
        )
      const periods = [...input.periods]
        .map(({ periodId, start, end }) => ({ periodId, start, end }))
        .sort((left, right) => left.start.localeCompare(right.start))
      const contentHash = await this.dependencies.hasher.sha256HexOfBytes(
        new TextEncoder().encode(
          JSON.stringify({
            baselineId: baseline.id,
            periods,
            costScope: scope,
            conversionPolicy: policy,
          }),
        ),
      )
      const record: PeriodMappingRecord = {
        id: this.dependencies.ids.next(),
        organizationId: project.organizationId,
        projectId: project.id,
        baselineId: baseline.id,
        periods,
        costScope: scope,
        conversionPolicy: policy,
        contentHash,
        createdBy: context.actor.userId,
        createdAt: context.now,
        requestId: context.requestId,
      }
      await tx.actuals.insertPeriodMapping(record)
      await recordAuditEvent(
        context,
        {
          organizationId: project.organizationId,
          action: 'actuals.periods_created',
          targetId: record.id,
          details: {
            projectId: project.id,
            baselineId: baseline.id,
            periods: periods.length,
            contentHash,
          },
        },
        tx.audit,
      )
      return periodMappingDto(record, currency)
    }
    return transaction ? work(transaction) : this.dependencies.unitOfWork.run(work)
  }
}

/** 프로젝트의 기간 대응 목록이다(M11L). 실적 읽기 권한이 필요하다. */
export class ListActualPeriodMappings {
  constructor(private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>) {}

  execute(
    context: RequestContext,
    projectId: string,
    baselineId: string | null,
  ): Promise<ActualPeriodMappingListDto> {
    return this.unitOfWork.run(async (tx) => {
      const project = await requireProject(tx, context, projectId, 'actuals.read')
      const records = await tx.actuals.listPeriodMappings(
        project.organizationId,
        project.id,
        baselineId,
      )
      const baselines = new Map<string, StoredBudgetBaseline>()
      const items: ActualPeriodMappingDto[] = []
      for (const record of records) {
        const baseline =
          baselines.get(record.baselineId) ??
          (await requireBaselineOf(tx, project.organizationId, project.id, record.baselineId))
        baselines.set(baseline.id, baseline)
        items.push(
          periodMappingDto(
            record,
            budgetOf(baseline, record.conversionPolicy.budgetAmounts).currency,
          ),
        )
      }
      return { items }
    })
  }
}

export interface GetBudgetActualsInput {
  readonly baselineId: string
  readonly periodMappingId: string
  readonly costKind: string
}

/**
 * 프로젝트의 예산 대비 실적을 조회한다(UC41, M12). 요청한 기간 대응·승인 예산·비용 종류를 고정하고, 한 트랜잭션에서 매핑,
 * 현재 포인터, 포함한 비용 행을 읽는다. 비교 규칙은 도메인 함수가 적용하며, 보고 비용·청구 비용·사용량 추정은 선택한 1개만
 * 사용하고 합산하지 않는다.
 */
export class GetBudgetActuals {
  constructor(
    private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>,
    private readonly hasher: ByteHasher,
  ) {}

  async execute(
    context: RequestContext,
    projectId: string,
    input: GetBudgetActualsInput,
  ): Promise<ActualsSummaryDto> {
    if (!(ACTUAL_COST_KINDS as readonly string[]).includes(input.costKind))
      throw invalid([{ path: 'costKind', code: 'COST_KIND_INVALID' }])
    const costKind = input.costKind as ActualCostKind
    return this.unitOfWork.run(async (tx) => {
      // 확정이 포인터를 바꾸는 중에도 매핑·포인터·행을 같은 시점에서 읽는다.
      await tx.actuals.useReadSnapshot()
      const project = await requireProject(tx, context, projectId, 'actuals.read')
      const organizationId = project.organizationId
      const mapping = await tx.actuals.findPeriodMapping(
        organizationId,
        project.id,
        input.periodMappingId,
      )
      if (mapping === null || mapping.baselineId !== input.baselineId)
        throw new PlatformError('NOT_FOUND')
      const baseline = await requireBaselineOf(tx, organizationId, project.id, mapping.baselineId)
      const budget = budgetOf(baseline, mapping.conversionPolicy.budgetAmounts)
      const start = mapping.periods.map((period) => period.start).sort()[0]!
      const end = mapping.periods
        .map((period) => period.end)
        .sort()
        .at(-1)!
      const [rules, coverage, lines] = await Promise.all([
        tx.actuals.listMappings(organizationId),
        tx.actuals.listCostCoverage(organizationId, costKind, start, end),
        tx.actuals.listCostLines(organizationId, costKind, start, end),
      ])
      const today = context.now.toISOString().slice(0, 10)
      const result = compareBudgetActuals({
        today,
        projectId: project.id,
        budgetCurrency: budget.currency,
        periods: mapping.periods.map((period) => {
          const planned = budget.periods.find(({ periodId }) => periodId === period.periodId)
          if (planned === undefined) throw new PlatformError('INTEGRITY_VIOLATION')
          return { ...period, label: planned.label, budget: planned.budget }
        }),
        scope: mapping.costScope,
        conversion: mapping.conversionPolicy.rate,
        rules,
        coverage,
        lines,
        estimated: costKind === 'usage_estimate',
      })
      const summary = {
        ...result,
        projectId: project.id,
        baselineId: baseline.id,
        periodMappingId: mapping.id,
        costKind,
        budgetCurrency: budget.currency,
        costScope: mapping.costScope,
        conversionPolicy: mapping.conversionPolicy,
        asOf: today,
      }
      const rowsOf = (rows: readonly unknown[]) => rows.map(canonicalJson).toSorted()
      const dataFingerprint = await this.hasher.sha256HexOfBytes(
        new TextEncoder().encode(
          canonicalJson({
            version: 1,
            organizationId,
            baseline: {
              id: baseline.id,
              runId: baseline.runId,
              status: baseline.status,
              snapshot: baseline.snapshot,
            },
            periodMapping: {
              id: mapping.id,
              contentHash: mapping.contentHash,
              periods: mapping.periods,
              costScope: mapping.costScope,
              conversionPolicy: mapping.conversionPolicy,
            },
            // 조회한 매핑의 실제 버전·적용 날짜를 사용하고 조회 시각·작성자 정보는 제외한다.
            mappings: rowsOf(
              rules.map((rule) => ({
                id: rule.id,
                version: rule.version,
                provider: rule.provider,
                externalAccountId: rule.externalAccountId,
                dimensionType: rule.dimensionType,
                dimensionId: rule.dimensionId,
                projectId: rule.projectId,
                validFrom: rule.validFrom,
                validUntil: rule.validUntil,
              })),
            ),
            coverage: rowsOf(coverage),
            lines: rowsOf(lines),
            summary,
          }),
        ),
      )
      return { ...summary, dataFingerprint }
    })
  }
}
