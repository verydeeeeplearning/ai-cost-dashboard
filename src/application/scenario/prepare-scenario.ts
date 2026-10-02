import type { CalculationRecordDto } from '@/application/dtos/common'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { engineVersionOf, DECISION_ENGINE_VERSION } from '@/application/engine-version'
import {
  ApplicationError,
  failure,
  success,
  type FieldIssue,
  type Result,
} from '@/application/errors'
import { toEvidenceDto } from '@/application/mappers/domain-dto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { moneyDisplayOf, type MoneyDisplay } from '@/application/mappers/money-display'
import type { Hasher } from '@/application/ports/hasher'
import type {
  ModelPerformanceRepository,
  ModelPerformanceReadContext,
} from '@/application/ports/model-performance-repository'
import type { ResultModelPerformanceDto } from '@/application/dtos/result-document'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  ReferenceRelease,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { DomainError, InvalidInputError, InvalidSelectionError } from '@/domain/errors/domain-error'
import type { CurrencyConversion } from '@/domain/services/currency-conversion'
import { currencyConversionFor } from './display-currency'
import { loadHardwareReferences, type HardwareSources } from './hardware-references'
import { buildScenarioModel, type ScenarioModel } from './scenario-model'
import { normalizeScenarioBase } from './normalize-scenario-input'
import { validateScenarioFields, validateSelections } from './scenario-validation'
import { loadModelPerformanceReferences } from './model-performance-references'
import { assessAdoptedImprovements } from './adopted-improvements'

export { canonicalJson } from '@/application/mappers/canonical-json'
export { normalizeDecimal } from './normalize-scenario-input'

/** 하드웨어 대안의 벤치마크 저장소(benchmarks, candidates)는 하드웨어 대안이 있는 시나리오를 계산할 때 필요하다. */
export interface ScenarioDependencies extends HardwareSources {
  readonly referenceData: ReferenceDataRepository
  readonly hasher: Hasher
  readonly modelPerformance?: ModelPerformanceRepository
  readonly performanceContext?:
    ModelPerformanceReadContext | (() => ModelPerformanceReadContext | undefined)
}

export interface PreparedScenario {
  readonly release: ScopedRelease
  readonly model: ScenarioModel
  readonly record: CalculationRecordDto
  /** 결과 금액을 시나리오의 표시 통화로 바꾸는 매퍼다. 결과 DTO의 금액은 모두 이 매퍼로 만든다. */
  readonly display: MoneyDisplay
  readonly modelPerformance?: readonly ResultModelPerformanceDto[]
  /** 표시 통화 환산이다. 표시 통화가 기준정보 통화와 같으면 없다. */
  readonly conversion?: CurrencyConversion
}

export interface PrepareOptions {
  /** 채택용 미리보기는 원래 입력 형식과 관계없이 신규 정책 엔진으로 평가한다. 저장 입력은 바꾸지 않는다. */
  readonly engineVersion?: typeof DECISION_ENGINE_VERSION
  /** 유스케이스별 추가 입력의 검사다. 시나리오 입력과 같은 기준정보 릴리스로 검사한다. */
  readonly validate?: (release: ScopedRelease) => readonly FieldIssue[]
  /**
   * 계산 모델이 필요한 추가 입력의 검사다. 선택 조합 검사와 함께 실행한다. 예를 들어 하드웨어 대안의 품질 등급은
   * 벤치마크 자료로 정하므로, 하드웨어 대안을 지정하는 추가 입력은 계산 모델로 검사한다.
   */
  readonly validateModel?: (model: ScenarioModel) => readonly FieldIssue[]
  /**
   * 유스케이스별 추가 입력의 정규 형태다. 검사를 통과한 뒤 호출하며, 결과를 입력 해시에 포함한다.
   * 추가 입력이 계산을 바꾸지 않으면 null을 반환해 다른 화면과 같은 계산 실행 ID를 사용하게 한다.
   */
  readonly extraInput?: (release: ScopedRelease, model: ScenarioModel) => unknown
}

/**
 * 기준정보 릴리스를 1회 조회해 고정하고, 시나리오의 업무 묶음을 적용한다. 다음으로 시나리오 입력을 검사하고,
 * 하드웨어 대안이 있으면, 참조하는 벤치마크 스냅숏과 후보 모델을 조회해 검사한 뒤 계산 모델과 계산 기록을 만든다.
 * 계산 중에는 기준정보와 벤치마크 자료를 다시 조회하지 않는다. 입력 오류는 필드 경로와 함께 INVALID_SCENARIO로
 * 거부한다.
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
  const modelPerformance = await loadModelPerformanceReferences(input, dependencies, release)
  const hardware = await loadHardwareReferences(input, dependencies)
  rejectIssues(hardware?.issues ?? [])
  const model = buildScenarioModel(input, release, {}, hardware?.references)
  rejectIssues([...validateSelections(model), ...(options.validateModel?.(model) ?? [])])
  assessAdoptedImprovements(input, release, model.options)
  const conversion = currencyConversionFor(input, release)
  const assumptions = calculationHashAssumptions(
    input,
    conversion,
    options.extraInput?.(release, model) ?? null,
  )
  const engineVersion = options.engineVersion ?? engineVersionOf(input)
  const inputHash = await dependencies.hasher.sha256Hex(
    canonicalJson({
      engineVersion,
      releaseId: release.releaseId,
      ...assumptions,
    }),
  )
  const record: CalculationRecordDto = {
    runId: `run-${inputHash.slice(0, 16)}`,
    releaseId: release.releaseId,
    releaseTitle: release.title,
    priceAsOf: release.priceAsOf,
    verification: release.verification,
    engineVersion,
    inputHash,
    ...(conversion === undefined ? {} : { conversion: toEvidenceDto(conversion.evidence) }),
  }
  return Object.freeze({
    release,
    model,
    record: Object.freeze(record),
    display: moneyDisplayOf(conversion?.rate),
    ...(modelPerformance.length === 0 ? {} : { modelPerformance }),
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

/** 2A 계산 키는 실험 설정을 제외한 공유 정규 입력과 적용 환율을 사용한다. */
function normalizeScenario(input: ScenarioInput, conversion: CurrencyConversion | undefined) {
  return { ...normalizeScenarioBase(input), ...normalizeDisplay(input, conversion) }
}

/** 계산 키에서 엔진 버전과 릴리스 ID를 제외한 가정 해시의 입력이다. */
export function calculationHashAssumptions(
  input: ScenarioInput,
  conversion: CurrencyConversion | undefined,
  extraInput: unknown = null,
) {
  return { scenario: normalizeScenario(input, conversion), extraInput }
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
