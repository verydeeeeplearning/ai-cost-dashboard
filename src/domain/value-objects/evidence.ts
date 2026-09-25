import { InvalidArgumentError } from '@/domain/errors/domain-error'
import type { CostValue } from './cost-value'
import { Decimal } from './decimal'

export interface EvidenceInput {
  readonly name: string
  /** 입력값의 정규 문자열이다. 값이 누락되었으면 null이다. */
  readonly value: string | null
  readonly unit?: string
  /** 원본 위치다. 예를 들어 워크북 셀 주소나 기준정보 ID를 기록한다. */
  readonly sourceRef?: string
}

export interface EvidenceAssumption {
  readonly code: string
  readonly value: string
}

/** 계산 결과의 근거다. 화면은 formulaId로 산식 설명을 연결한다. */
export interface Evidence {
  readonly formulaId: string
  readonly inputs: readonly EvidenceInput[]
  readonly assumptions: readonly EvidenceAssumption[]
}

/** 비용 값과 그 값을 계산한 근거다. */
export interface CostCalculation {
  readonly cost: CostValue
  readonly evidence: Evidence
}

const FORMULA_ID_PATTERN = /^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/
const ASSUMPTION_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/

export function evidenceInput(
  name: string,
  value: Decimal | string | null,
  unit?: string,
  sourceRef?: string,
): EvidenceInput {
  const input: EvidenceInput = {
    name,
    value: value instanceof Decimal ? value.toString() : value,
    ...(unit === undefined ? {} : { unit }),
    ...(sourceRef === undefined ? {} : { sourceRef }),
  }
  return Object.freeze(input)
}

/** 비용 값을 근거 입력으로 기록한다. 산정 값이 아니면 금액 대신 null을 기록한다. */
export function costEvidenceInput(name: string, cost: CostValue): EvidenceInput {
  return cost.status === 'calculated'
    ? evidenceInput(name, cost.value.amount, cost.value.currency)
    : evidenceInput(name, null)
}

export function createEvidence(
  formulaId: string,
  inputs: readonly EvidenceInput[],
  assumptions: readonly EvidenceAssumption[] = [],
): Evidence {
  if (!FORMULA_ID_PATTERN.test(formulaId)) {
    throw new InvalidArgumentError(`산식 ID 형식이 아니다: '${formulaId}'`)
  }
  if (inputs.length === 0) {
    throw new InvalidArgumentError('계산 근거에는 입력값이 1개 이상 필요하다.')
  }
  const invalidAssumption = assumptions.find(({ code }) => !ASSUMPTION_CODE_PATTERN.test(code))
  if (invalidAssumption !== undefined) {
    throw new InvalidArgumentError(
      `가정 코드는 대문자 스네이크 표기여야 한다: '${invalidAssumption.code}'`,
    )
  }
  const evidence: Evidence = {
    formulaId,
    inputs: Object.freeze(inputs.map((input) => Object.freeze({ ...input }))),
    assumptions: Object.freeze(assumptions.map((assumption) => Object.freeze({ ...assumption }))),
  }
  return Object.freeze(evidence)
}
