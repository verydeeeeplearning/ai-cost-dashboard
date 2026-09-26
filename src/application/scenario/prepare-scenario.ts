import type { CalculationRecordDto } from '@/application/dtos/common'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ENGINE_VERSION } from '@/application/engine-version'
import {
  ApplicationError,
  failure,
  success,
  type FieldIssue,
  type Result,
} from '@/application/errors'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import { moneyDisplayOf, type MoneyDisplay } from '@/application/mappers/money-display'
import type { Hasher } from '@/application/ports/hasher'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  ReferenceRelease,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { DomainError, InvalidInputError, InvalidSelectionError } from '@/domain/errors/domain-error'
import type { CurrencyConversion } from '@/domain/services/currency-conversion'
import { Decimal } from '@/domain/value-objects/decimal'
import { currencyConversionFor } from './display-currency'
import { buildScenarioModel, type ScenarioModel } from './scenario-model'
import { validateScenarioFields, validateSelections } from './scenario-validation'

export interface ScenarioDependencies {
  readonly referenceData: ReferenceDataRepository
  readonly hasher: Hasher
}

export interface PreparedScenario {
  readonly release: ScopedRelease
  readonly model: ScenarioModel
  readonly record: CalculationRecordDto
  /** 결과 금액을 시나리오의 표시 통화로 바꾸는 매퍼다. 결과 DTO의 금액은 모두 이 매퍼로 만든다. */
  readonly display: MoneyDisplay
  /** 표시 통화 환산이다. 표시 통화가 기준정보 통화와 같으면 없다. */
  readonly conversion?: CurrencyConversion
}

export interface PrepareOptions {
  /** 유스케이스별 추가 입력의 검사다. 시나리오 입력과 같은 기준정보 릴리스로 검사한다. */
  readonly validate?: (release: ScopedRelease) => readonly FieldIssue[]
  /**
   * 유스케이스별 추가 입력의 정규 형태다. 검사를 통과한 뒤 호출하며, 결과를 입력 해시에 포함한다.
   * 추가 입력이 계산을 바꾸지 않으면 null을 반환해 다른 화면과 같은 계산 실행 ID를 사용하게 한다.
   */
  readonly extraInput?: (release: ScopedRelease) => unknown
}

/**
 * 기준정보 릴리스를 한 번 조회해 고정하고, 시나리오의 업무 묶음을 적용한다. 다음으로 시나리오 입력을 검사한 뒤
 * 계산 모델과 계산 기록을 만든다. 계산 중에는 기준정보를 다시 조회하지 않는다. 입력 오류는 필드 경로와 함께
 * INVALID_SCENARIO로 거부한다.
 */
export async function prepareScenario(
  input: ScenarioInput,
  dependencies: ScenarioDependencies,
  options: PrepareOptions = {},
): Promise<PreparedScenario> {
  const release = scopeOf(
    await dependencies.referenceData.getRelease(input.releaseId),
    input.workloadSetId,
  )
  rejectIssues([...validateScenarioFields(input, release), ...(options.validate?.(release) ?? [])])
  const model = buildScenarioModel(input, release)
  rejectIssues(validateSelections(model))
  const conversion = currencyConversionFor(input, release)
  const inputHash = await dependencies.hasher.sha256Hex(
    canonicalJson({
      engineVersion: ENGINE_VERSION,
      releaseId: release.releaseId,
      scenario: normalizeScenario(input, conversion),
      extraInput: options.extraInput?.(release) ?? null,
    }),
  )
  const record: CalculationRecordDto = {
    runId: `run-${inputHash.slice(0, 16)}`,
    releaseId: release.releaseId,
    releaseTitle: release.title,
    priceAsOf: release.priceAsOf,
    verification: release.verification,
    engineVersion: ENGINE_VERSION,
    inputHash,
    ...(conversion === undefined ? {} : { conversion: toEvidenceDto(conversion.evidence) }),
  }
  return Object.freeze({
    release,
    model,
    record: Object.freeze(record),
    display: moneyDisplayOf(conversion?.rate),
    ...(conversion === undefined ? {} : { conversion }),
  })
}

/** 시나리오의 업무 묶음을 적용한다. 릴리스에 없는 업무 묶음은 INVALID_SCENARIO로 거부한다. */
function scopeOf(release: ReferenceRelease, workloadSetId: string): ScopedRelease {
  const scoped = scopeRelease(release, workloadSetId)
  if (scoped === undefined) {
    throw new ApplicationError('INVALID_SCENARIO', '시나리오 입력이 규칙을 벗어났다.', [
      {
        path: 'workloadSetId',
        code: 'UNKNOWN_WORKLOAD_SET',
        message: '기준정보에 없는 업무 묶음이다',
      },
    ])
  }
  return scoped
}

/**
 * 유스케이스를 실행하고 결과를 Result로 반환한다. Application 오류는 그대로 반환하고,
 * Domain 규칙 위반은 INVALID_SCENARIO로 반환한다. 그 밖의 예외는 결함이므로 다시 던진다.
 */
export async function runUseCase<T>(action: () => Promise<T>): Promise<Result<T>> {
  try {
    return success(await action())
  } catch (error) {
    if (error instanceof ApplicationError) {
      return failure(error)
    }
    if (error instanceof DomainError) {
      return failure(
        new ApplicationError('INVALID_SCENARIO', error.message, [
          { path: domainErrorPath(error), code: error.code, message: error.message },
        ]),
      )
    }
    throw error
  }
}

function domainErrorPath(error: DomainError): string {
  if (error instanceof InvalidSelectionError) {
    return `selection.${error.workloadId}`
  }
  return error instanceof InvalidInputError ? error.field : ''
}

export function rejectIssues(issues: readonly FieldIssue[]): void {
  if (issues.length > 0) {
    throw new ApplicationError('INVALID_SCENARIO', '시나리오 입력이 규칙을 벗어났다.', issues)
  }
}

/** 같은 의미의 입력이 같은 문자열이 되도록 배열은 ID 순으로 정렬하고 수치는 정규 문자열로 바꾼다. */
function normalizeScenario(input: ScenarioInput, conversion: CurrencyConversion | undefined) {
  return {
    schemaVersion: input.schemaVersion,
    releaseId: input.releaseId,
    workloadSetId: input.workloadSetId,
    pricingCondition: input.pricingCondition,
    periods: input.periods
      .map((period) => ({
        periodId: period.periodId,
        employees: normalizeDecimal(period.employees),
      }))
      .toSorted((left, right) => compareText(left.periodId, right.periodId)),
    workloads: input.workloads
      .map((workload) => ({
        workloadId: workload.workloadId,
        requiredTier: workload.requiredTier,
        dataRequirement: workload.dataRequirement,
        ...normalizePeriodValues('participationRates', workload.participationRates),
        ...normalizePeriodValues('users', workload.users),
        ...normalizeDemand(workload.demand),
        ...normalizeResponseTarget(workload.responseTarget),
      }))
      .toSorted((left, right) => compareText(left.workloadId, right.workloadId)),
    selection: input.selection,
    baselineSelection: input.baselineSelection,
    throughput:
      input.throughput === undefined
        ? null
        : {
            ...input.throughput,
            tokensPerGpuPerMonth: normalizeDecimal(input.throughput.tokensPerGpuPerMonth),
            ...normalizeCurve(input.throughput.curve),
          },
    budget: normalizeBudget(input.budget),
    ...normalizeDisplay(input, conversion),
  }
}

/**
 * 환산하는 표시 통화와 적용 환율이다. 환산하지 않으면 속성을 만들지 않는다. 표시 통화를 지정하지 않은 시나리오와
 * 기준정보 통화로 표시하는 시나리오는 결과가 같으므로 같은 실행 ID를 사용한다.
 */
function normalizeDisplay(input: ScenarioInput, conversion: CurrencyConversion | undefined) {
  return conversion === undefined
    ? {}
    : {
        display: {
          currency: conversion.rate.to,
          exchangeRate: conversion.rate.value.toString(),
          userInput: input.exchangeRate !== undefined,
        },
      }
}

/** 기간별 값을 정규 문자열로 바꾼다. 입력하지 않은 기준의 값은 속성을 만들지 않는다. */
function normalizePeriodValues(
  key: 'participationRates' | 'users',
  values: Readonly<Record<string, string>> | undefined,
) {
  return values === undefined
    ? {}
    : {
        [key]: Object.fromEntries(
          Object.entries(values).map(([periodId, value]) => [periodId, normalizeDecimal(value)]),
        ),
      }
}

/** 수요 가정을 바꾼 항목이 없으면 속성을 만들지 않는다. 기존 시나리오의 실행 ID를 유지하기 위해서다. */
function normalizeDemand(demand: ScenarioInput['workloads'][number]['demand']) {
  const entries = Object.entries(demand ?? {}).flatMap(([field, text]) =>
    text === undefined ? [] : [[field, normalizeDecimal(text)] as const],
  )
  return entries.length === 0 ? {} : { demand: Object.fromEntries(entries) }
}

/** 응답 속도 목표가 없으면 속성을 만들지 않는다. 기존 시나리오의 실행 ID를 유지하기 위해서다. */
function normalizeResponseTarget(target: ScenarioInput['workloads'][number]['responseTarget']) {
  return target === undefined
    ? {}
    : {
        responseTarget: {
          outputTokens: normalizeDecimal(target.outputTokens),
          completionSeconds: normalizeDecimal(target.completionSeconds),
        },
      }
}

/** 처리량 곡선은 응답 속도가 낮은 순서로 정렬한다. 측정점의 순서는 계산에 영향을 주지 않기 때문이다. */
function normalizeCurve(curve: NonNullable<ScenarioInput['throughput']>['curve']) {
  if (curve === undefined) {
    return {}
  }
  return {
    curve: curve
      .map((point) => ({
        interactivity: Decimal.parse(point.interactivity),
        tokensPerGpuPerMonth: normalizeDecimal(point.tokensPerGpuPerMonth),
      }))
      .toSorted((left, right) => left.interactivity.compare(right.interactivity))
      .map((point) => ({ ...point, interactivity: point.interactivity.toString() })),
  }
}

function normalizeBudget(budget: ScenarioInput['budget']) {
  if (budget === undefined) {
    return null
  }
  return budget.mode === 'total'
    ? { ...budget, total: normalizeDecimal(budget.total) }
    : {
        ...budget,
        periods: Object.fromEntries(
          Object.entries(budget.periods).map(([periodId, amount]) => [
            periodId,
            normalizeDecimal(amount),
          ]),
        ),
      }
}

/** 10진 문자열을 정규 문자열로 바꾼다. 예를 들어 '0.50'은 '0.5'가 된다. */
export function normalizeDecimal(text: string): string {
  return Decimal.parse(text).toString()
}

/** 객체의 속성을 이름 순으로 정렬해 직렬화한다. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).toSorted(([left], [right]) => compareText(left, right)),
        )
      : item,
  )
}

/** 코드 단위 순서로 비교한다. 실행 환경의 언어 설정과 관계없이 같은 순서를 만든다. 비교 대상은 서로 다르다. */
function compareText(left: string, right: string): number {
  return left < right ? -1 : 1
}
