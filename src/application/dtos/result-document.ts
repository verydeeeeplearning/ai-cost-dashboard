import type { CostValueDto, EvidenceDto, KnownIssueDto } from '@/application/dtos/common'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { ExperimentSettingsInput } from '@/application/dtos/scenario-input'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import type {
  ModelPerformanceMetric,
  ModelPerformanceSource,
} from '@/application/reference-data/model-performance-snapshot'
import type {
  DecisionConditionDto,
  DecisionQuestionTypeDto,
  DecisionReasonDto,
  DecisionStatusDto,
} from '@/application/dtos/decision-summary'
import type { AppliedExchangeRateDto } from '@/application/dtos/result-currency'
import type { BudgetMode, ScenarioInput, ThroughputSource } from '@/application/dtos/scenario-input'

/** JSON 결과 문서의 형식 이름이다. 문서를 읽는 프로그램은 형식 이름과 버전으로 문서 구조를 확인한다. */
export const RESULT_DOCUMENT_FORMAT = 'ai-cost-dashboard/result'

/** JSON 결과 문서의 형식 버전이다. 기존 속성의 의미를 바꾸거나 속성을 삭제하면 버전을 올린다. */
export const RESULT_DOCUMENT_VERSION = 1
export const DECISION_RESULT_DOCUMENT_VERSION = 2

/** 실제 선택·기준 조합의 가격 개정과 비용 산출 근거다. 원래 가격 소유자 ID를 보존한다. */
export interface ResultPriceApplicationDto {
  readonly selection: 'selected' | 'baseline'
  readonly periodId: string
  readonly workloadId: string
  readonly optionId: string
  readonly sourceOptionId: string
  readonly resolvedPrices: readonly PriceRevision[]
  readonly staticPriceReferences: {
    readonly modelId: string
    readonly inputPriceRevisionId: string
    readonly outputPriceRevisionId: string
  } | null
  readonly evidence: EvidenceDto
  readonly costStatus: CostValueDto['status']
}

/** 채택할 때 확인한 고정 성능 근거다. 현재 포인터를 다시 읽지 않는다. */
export interface ResultModelPerformanceDto {
  readonly modelId: string
  readonly modelRevisionId: string
  readonly snapshotId: string
  readonly snapshotHash: string
  readonly scope: ReferenceScope
  readonly source: Omit<ModelPerformanceSource, 'current' | 'withdrawal'>
  readonly sourceModel: string
  readonly scores: readonly {
    readonly metric: string
    readonly value: string
    readonly low: string | null
    readonly high: string | null
    readonly conditions: Readonly<Record<string, string>> | null
  }[]
  readonly metrics: readonly ModelPerformanceMetric[]
}

export interface ResultDecisionEvidenceDto {
  readonly apiOptions: readonly {
    readonly optionId: string
    readonly modelId: string
    readonly sourceOptionId: string
    readonly modelRevisionId: string | null
  }[]
  readonly priceApplications: readonly ResultPriceApplicationDto[]
  readonly processingBranches: readonly {
    readonly selection: 'selected' | 'baseline'
    readonly periodId: string
    readonly workloadId: string
    /** 라우팅된 업무의 원래 업무 ID다. 구형 결과에는 없다. */
    readonly originalWorkloadId?: string
    readonly optionId: string
    readonly modelId: string | null
    readonly monthlyInputTokens: string
    readonly monthlyOutputTokens: string
    /** 이후 추가한 처리 분기 근거다. 이전 결과 문서는 값을 보충하지 않는다. */
    readonly monthlyRequests?: string | null
    readonly requestShare?: string | null
    readonly cost?: ResultCostDto
  }[]
  readonly adoptedImprovements: ExperimentSettingsInput | null
  readonly modelPerformance: readonly ResultModelPerformanceDto[]
}

/** 금액과 통화다. 금액은 자릿수를 잃지 않도록 10진 문자열로 기록한다. */
export interface ResultAmountDto {
  readonly amount: string
  readonly currency: string
}

/** 금액이다. 표시 통화로 환산했으면 환산 전 금액을 original에 기록하고, 환산하지 않았으면 original은 null이다. */
export interface ResultMoneyDto extends ResultAmountDto {
  readonly original: ResultAmountDto | null
}

/**
 * 비용 값이다. 산정하지 못했거나(unknown) 적용할 수 없는(not_applicable) 금액은 0으로 채우지 않고 amount, currency,
 * original을 null로 두며 사유 코드를 기록한다. 미산정 합계 중 확인된 구성 요소의 합계는 합계 전체가 아니므로, amount가
 * 아니라 knownPartial에 따로 기록한다.
 */
export interface ResultCostDto {
  readonly status: 'calculated' | 'unknown' | 'not_applicable'
  readonly amount: string | null
  readonly currency: string | null
  readonly original: ResultAmountDto | null
  readonly reasonCode: string | null
  /** 미산정 금액을 계산하는 데 필요하지만 기준정보나 입력에 없는 항목이다. */
  readonly missingFields: readonly string[]
  readonly knownPartial: ResultMoneyDto | null
}

/** 비율이다. 산정하지 못했거나 적용할 수 없으면 value가 null이고 사유 코드를 기록한다. */
export interface ResultRatioDto {
  readonly status: 'calculated' | 'unknown' | 'not_applicable'
  readonly value: string | null
  readonly reasonCode: string | null
}

/** 계산 실행 기록이다. 같은 입력, 기준정보 릴리스, 엔진 버전은 같은 inputHash와 runId를 만든다. */
export interface ResultRecordDto {
  readonly runId: string
  readonly inputHash: string
  readonly engineVersion: string
  readonly releaseId: string
  readonly releaseTitle: string
  /** 기준정보 단가의 기준 시점이다. */
  readonly priceAsOf: string
  /** 기준정보 값의 검증 상태다. */
  readonly verification: 'unverified' | 'verified'
}

/** 결과 금액의 계산 통화, 표시 통화, 적용 환율이다. */
export interface ResultCurrencyRecordDto {
  readonly calculation: string
  readonly display: string
  /** 적용 환율이다. 표시 통화가 계산 통화와 같으면 null이다. */
  readonly exchangeRate: AppliedExchangeRateDto | null
}

export interface ResultPeriodDto {
  readonly periodId: string
  readonly label: string
  readonly months: string
  readonly employees: string
}

/** 업무 하나의 선택 대안과 기준안 대안, 선택 대안에서 이 업무에 배분한 기간별 금액과 누적 금액이다. */
export interface ResultWorkloadDto {
  readonly workloadId: string
  readonly name: string
  readonly optionId: string
  readonly optionName: string
  readonly baselineOptionId: string
  readonly baselineOptionName: string
  readonly periods: readonly { readonly periodId: string; readonly cost: ResultCostDto }[]
  readonly cumulative: ResultCostDto
}

/** 조합 하나의 기간 합계, 대안별 누적 금액, 누적 합계다. */
export interface ResultMixTotalsDto {
  readonly periods: readonly {
    readonly periodId: string
    readonly total: ResultCostDto
    readonly cumulative: ResultCostDto
  }[]
  /** 조합이 사용하는 대안별 누적 금액이다. 기준정보의 대안 순서를 따른다. */
  readonly options: readonly {
    readonly optionId: string
    readonly name: string
    readonly workloadIds: readonly string[]
    readonly cumulative: ResultCostDto
  }[]
  readonly cumulative: ResultCostDto
}

/**
 * 선택 조합과 기준안을 같은 조건으로 비교할 수 없는 이유다. 비용 포함 범위 문제는 optionId와 missingComponents를,
 * 조건 값 문제는 대안별 값(entries)을 기록한다.
 */
export interface ResultComparabilityIssueDto {
  readonly code: string
  readonly optionId: string | null
  readonly missingComponents: readonly string[]
  readonly entries: readonly { readonly optionId: string; readonly value: string }[]
}

/** 선택 조합과 기준안의 비교다. 차이는 선택 조합의 누적 금액 − 기준안의 누적 금액이다. */
export interface ResultComparisonDto {
  readonly difference: ResultCostDto
  readonly changeRate: ResultRatioDto
  readonly comparable: boolean
  readonly issues: readonly ResultComparabilityIssueDto[]
}

/** 결정 질문 하나의 결론이다. 문장이 아니라 상태, 권장 조합, 조건, 사유 코드로 기록한다. */
export interface ResultDecisionDto {
  readonly questionType: DecisionQuestionTypeDto
  readonly status: DecisionStatusDto
  /** 권장 조합이다. 결론 표시 조건을 충족하지 않아 권장 조합을 구성하지 않았으면 null이다. */
  readonly recommendation: {
    readonly selection: readonly { readonly workloadId: string; readonly optionId: string }[]
    readonly total: ResultMoneyDto
    /** 기준안 대비 차이다. 필요 예산 질문처럼 기준안과 비교하지 않으면 null이다. */
    readonly baseline: {
      readonly difference: ResultMoneyDto
      /** 증감률이다. 기준안의 누적 금액이 0이면 null이다. */
      readonly changeRate: string | null
    } | null
  } | null
  readonly conditions: readonly DecisionConditionDto[]
  readonly reasons: readonly DecisionReasonDto[]
}

/** 선택 조합의 단위 비용이다. */
export interface ResultUnitCostsDto {
  /** 전체 기간의 누적 비용 ÷ 사용자·월 합계다. */
  readonly costPerUserPerMonth: ResultCostDto
  /** 전체 기간의 누적 비용 ÷ 요청 수 합계다. */
  readonly costPerRequest: ResultCostDto
  readonly periods: readonly {
    readonly periodId: string
    readonly costPerUserPerMonth: ResultCostDto
    readonly costPerRequest: ResultCostDto
  }[]
}

/** 예산 대비 차이다. 차이는 전망 − 예산이며, 양수이면 전망이 예산을 넘는다. */
export interface ResultBudgetVarianceDto {
  readonly budget: ResultMoneyDto
  readonly forecast: ResultCostDto
  readonly variance: ResultCostDto
  readonly varianceRate: ResultRatioDto
}

/** 누적 예산 대비 차이와 기간별 예산 대비 차이다. */
export interface ResultBudgetDto extends ResultBudgetVarianceDto {
  readonly mode: BudgetMode
  /** 기간별 예산을 입력했을 때만 기간별 차이를 기록하고, 총액 예산이면 비어 있다. */
  readonly periods: readonly (ResultBudgetVarianceDto & { readonly periodId: string })[]
}

export interface ResultAssumptionOutcomeDto {
  readonly total: ResultCostDto
  readonly preferred: 'selection' | 'baseline' | 'undetermined'
}

/** 확인이 필요한 가정의 낮은 값, 기준값, 높은 값별 선택 조합 누적 금액과 변화 폭이다. */
export interface ResultAssumptionDto {
  readonly assumptionId: string
  readonly label: string
  readonly note: string
  readonly sourceRef: string | null
  readonly low: ResultAssumptionOutcomeDto
  readonly base: ResultAssumptionOutcomeDto
  readonly high: ResultAssumptionOutcomeDto
  readonly swing: ResultCostDto
  readonly changesDecision: boolean
}

/** 자체 운영 전환의 기준이 되는 GPU 처리량이다. */
export interface ResultTippingPointDto {
  readonly selfHostOptionId: string
  readonly apiOptionId: string
  readonly periodId: string
  readonly monthlyTokens: string
  /** 계산에 사용한 GPU당 월 처리량 가정이다. */
  readonly throughput: {
    readonly tokensPerGpuPerMonth: string
    readonly source: ThroughputSource
    readonly sourceRef: string | null
    readonly measuredAt: string | null
  }
  readonly operatingCostPerMonth: ResultCostDto
  readonly result: {
    readonly status: 'found' | 'not_found' | 'unknown'
    /** 전환 기준 처리량이다. 찾지 못했으면 null이다. */
    readonly tokensPerGpuPerMonth: string | null
    readonly selfHostCost: ResultMoneyDto | null
    readonly apiCost: ResultMoneyDto | null
    readonly reasonCode: string | null
    readonly missingFields: readonly string[]
  }
}

/** 하드웨어 대안을 업무 1개에 적용한 측정 곡선이다. */
export interface ResultHardwareCurveDto {
  readonly workloadId: string
  readonly curveId: string
  /** 계산에 사용한 운영점(사용자당 초당 토큰)이다. */
  readonly operatingPoint: string
  /** workload_target은 업무의 응답 속도 목표이고, input은 대안에 저장한 운영점이다. */
  readonly operatingPointSource: 'workload_target' | 'input'
  readonly range: { readonly min: string; readonly max: string }
  /** 곡선의 측정 길이(요청당 입력·출력 토큰)다. */
  readonly measuredLength: { readonly isl: number; readonly osl: number }
  /** 업무 길이와 측정 길이가 달라 가장 가까운 측정 시나리오를 사용했으면, true다. */
  readonly approximated: boolean
  readonly measuredAt: string
  readonly runUrl: string | null
  /** 곡선의 출처 문구다. 스냅숏의 출처와 ID, 하드웨어 구성, 측정 길이, 측정일이다. */
  readonly sourceRef: string
}

/** 하드웨어 대안 1개의 전환 조건이다. 저장 문서만으로 문장을 만들 수 있도록 API 대안의 이름을 함께 기록한다. */
export interface ResultHardwareTippingPointDto {
  readonly apiOptionId: string
  readonly apiOptionName: string
  readonly periodId: string
  readonly monthlyTokens: string
  /** 측정 곡선의 GPU당 월 처리량이다. 측정 범위 밖 운영점이 있어 산정하지 못했으면, null이다. */
  readonly measured: {
    readonly tokensPerGpuPerMonth: string
    readonly approximated: boolean
  } | null
  readonly selfHostCost: ResultCostDto
  readonly apiCost: ResultCostDto
  readonly operatingCostPerMonth: ResultCostDto
  readonly status: 'met' | 'not_met' | 'unknown'
  readonly result: ResultTippingPointDto['result']
}

/**
 * GPU 하드웨어 비교에서 추가한 대안의 하드웨어, 가격과 가격 출처, 측정 스냅숏, 업무별 측정 곡선, 전환 조건이다.
 * 가격은 대안을 추가할 때 입력한 기준정보 통화의 GPU 1개 시간당 가격이다.
 */
export interface ResultHardwareOptionDto {
  readonly optionId: string
  readonly name: string
  readonly hardwareId: string
  readonly hardwareName: string
  readonly vendor: 'nvidia' | 'amd'
  readonly hosting: 'hyperscaler' | 'neocloud'
  readonly modelKey: string
  readonly modelName: string
  readonly precision: string
  readonly gpusPerUnit: string
  readonly price: {
    readonly hourlyPerGpu: ResultMoneyDto
    readonly source: 'org_quote' | 'public_list' | 'reference_estimate'
    readonly pricingCondition: string
    readonly entryId: string | null
    readonly sourceRef: string | null
    readonly asOf: string | null
  }
  readonly snapshot: {
    readonly name: string
    readonly snapshotId: string
    readonly contentHash: string
    readonly retrievedAt: string
  }
  readonly workloads: readonly ResultHardwareCurveDto[]
  /** 같은 등급의 API 대안이 없거나 측정 곡선을 적용한 업무의 사용량이 없으면, null이다. */
  readonly tippingPoint: ResultHardwareTippingPointDto | null
}

/**
 * JSON 내보내기 문서(형식 버전 1)다. 보고서 읽기 모델의 결과를 옮기며, 선택하지 않은 속성도 생략하지 않고 null이나
 * 빈 배열로 기록한다. 계산 근거는 문서 크기를 줄이기 위해 포함하지 않는다. 대신 시나리오 입력, 기준정보 릴리스, 엔진
 * 버전을 기록하므로, 같은 입력을 같은 릴리스와 엔진 버전으로 다시 계산하면 같은 계산 실행 ID와 근거를 얻는다.
 */
interface ResultDocumentBase {
  readonly format: typeof RESULT_DOCUMENT_FORMAT
  readonly record: ResultRecordDto
  readonly currency: ResultCurrencyRecordDto
  /**
   * 계산에 사용한 시나리오 입력이다. 입력 형식(`ScenarioInput`)을 그대로 따르므로, 결과 부분과 달리 입력하지 않은 선택
   * 속성은 null로 채우지 않고 생략한다. 같은 입력을 같은 기준정보 릴리스와 엔진 버전으로 계산하면 같은 결과를 얻는다.
   */
  readonly scenario: ScenarioInput
  readonly workloadSet: { readonly id: string; readonly name: string }
  readonly periods: readonly ResultPeriodDto[]
  readonly workloads: readonly ResultWorkloadDto[]
  readonly selected: ResultMixTotalsDto
  readonly baseline: ResultMixTotalsDto
  readonly comparison: ResultComparisonDto
  readonly decisions: readonly ResultDecisionDto[]
  readonly unitCosts: ResultUnitCostsDto
  /** 예산 대비 차이다. 예산을 입력하지 않았으면 null이다. */
  readonly budget: ResultBudgetDto | null
  readonly assumptions: readonly ResultAssumptionDto[]
  /** 자체 운영 전환 기준이다. 전환 기준을 계산할 GPU 대안과 같은 등급의 API 대안이 없으면 null이다. */
  readonly tippingPoint: ResultTippingPointDto | null
  /**
   * 하드웨어 대안(시나리오 형식 4)의 측정 자료와 출처다. 다른 속성과 달리 하드웨어 대안이 없으면, null로 기록하지 않고
   * 생략한다. 형식 1·2·3 시나리오의 문서와 결과 해시를 바꾸지 않기 위해서다.
   */
  readonly hardware?: readonly ResultHardwareOptionDto[]
  readonly knownIssues: readonly KnownIssueDto[]
}

export type ResultDocumentDto =
  | (ResultDocumentBase & { readonly version: typeof RESULT_DOCUMENT_VERSION })
  | (ResultDocumentBase & {
      readonly version: typeof DECISION_RESULT_DOCUMENT_VERSION
      readonly decisionEvidence: ResultDecisionEvidenceDto
    })
