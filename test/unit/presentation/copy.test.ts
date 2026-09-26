import { describe, expect, it } from 'vitest'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { ASSUMPTION_CODES, FORMULA_IDS } from '@/domain/services/formula-ids'
import {
  DECISION_GATE_REASON_CODES,
  ELIGIBILITY_VIOLATION_CODES,
} from '@/domain/shared/reason-codes'
import type { EvidenceDto } from '@/application/dtos/common'
import {
  SOLE_WORKLOAD_ALLOCATION,
  SOLE_WORKLOAD_ALLOCATION_FORMULA,
} from '@/application/dtos/experiments-view'
import * as copy from '@/presentation/copy'
import { violationText } from '@/presentation/view-models/format'
import { releaseWithSeatOption, syntheticScenario } from '../../support/application'
import {
  crossoverFixture,
  experimentsFixture,
  mixFixture,
  OVERLAPPING_EXPERIMENTS,
} from '../../support/presentation'

/** 문구 객체의 모든 문자열을 모은다. 문구 함수는 자리표시자 인자로 호출해 만든 문장을 검사한다. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value]
  }
  if (typeof value === 'function') {
    return [String((value as (...args: string[]) => unknown)('X', 'Y', 'Z', 'W'))]
  }
  if (value !== null && typeof value === 'object') {
    return Object.values(value).flatMap(texts)
  }
  return []
}

describe('화면 문구', () => {
  const all = texts(copy)

  it('문구를 모두 검사한다', () => {
    expect(all.length).toBeGreaterThan(100)
  })

  it.each(FORBIDDEN_EXPRESSIONS)('금지 표현 "%s"를 쓰지 않는다', (expression) => {
    expect(all.filter((text) => text.includes(expression))).toEqual([])
  })

  it('계산 엔진의 모든 산식 ID와 가정 코드에 화면 이름이 있다', () => {
    for (const formulaId of Object.values(FORMULA_IDS)) {
      expect(copy.FORMULA_LABELS[formulaId]?.title).toBeTruthy()
    }
    for (const code of Object.values(ASSUMPTION_CODES)) {
      expect(copy.ASSUMPTION_LABELS[code]).toBeTruthy()
    }
  })

  it('비용 절감 실험이 근거에 기록하는 배분 기준 값과 산식에 화면 이름이 있다', () => {
    expect(copy.ASSUMPTION_VALUE_LABELS[SOLE_WORKLOAD_ALLOCATION]).toBeTruthy()
    expect(copy.FORMULA_LABELS[SOLE_WORKLOAD_ALLOCATION_FORMULA]?.title).toBe('공유 비용 배분')
    expect(copy.FORMULA_LABELS[SOLE_WORKLOAD_ALLOCATION_FORMULA]?.formula).toContain(
      '대안 비용 전체',
    )
  })

  it('필요 GPU 수 산식은 근거 창의 처리량 행 이름으로 가동률 환산 관계를 설명한다', () => {
    expect(copy.FORMULA_LABELS['capacity.gpu_count']?.formula).toContain(
      'GPU당 월 처리량 = 환산 전 GPU당 월 처리량 × 목표 가동률 ÷ 기준 가동률',
    )
    // 곡선 경로는 업무마다 환산 전 처리량 행과 환산한 처리량 행을 표시한다.
    expect(copy.FORMULA_LABELS['capacity.gpu_count_by_response_speed']?.formula).toContain(
      '업무마다 GPU당 월 처리량 = 환산 전 GPU당 월 처리량 × 목표 가동률 ÷ 기준 가동률',
    )
  })

  it('결론 사유 코드와 조건 위반 코드에 모두 화면 문구가 있다', () => {
    for (const code of Object.values(DECISION_GATE_REASON_CODES)) {
      expect(copy.COPY.statement.reasons[code]).toBeTruthy()
    }
    for (const code of Object.values(ELIGIBILITY_VIOLATION_CODES)) {
      expect(violationText({ code, required: 'X', offered: 'Y' })).not.toBe(code)
    }
    expect(copy.COPY.statement.reasons.SEAT_USAGE_LIMIT('팀 좌석 구독')).toContain('팀 좌석 구독')
  })

  it('계산 엔진이 근거에 기록하는 입력값 이름에 모두 화면 이름이 있다', async () => {
    // Arrange: 조합 화면, 전환 지점 화면, 비용 절감 실험 화면이 표시하는 모든 근거를 모은다. 좌석형 대안을 선택한
    // 조합과 GPU 처리량을 가동률로 환산한 실험도 포함한다.
    const { view: plain } = await mixFixture()
    const { view: seat } = await mixFixture(
      syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'seat-team', agent: 'api-flagship' },
      }),
      releaseWithSeatOption(),
    )
    const { view: crossover } = await crossoverFixture()
    const { view: krw } = await mixFixture(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    )
    const { view: experiments } = await experimentsFixture({
      ...OVERLAPPING_EXPERIMENTS,
      gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '1.5' },
    })
    const mixes = [plain, seat]
    const evidences: EvidenceDto[] = [
      ...mixes.flatMap((mix) =>
        mix.cells.flatMap((cell) => (cell.periods ?? []).flatMap((period) => period.evidence)),
      ),
      ...mixes
        .flatMap((mix) => [mix.selected, mix.baseline])
        .flatMap((totals) =>
          totals.periods.flatMap((period) => [
            period.cumulativeEvidence,
            ...period.options.flatMap((option) => [
              option.allocationEvidence,
              ...(option.sizingEvidence === undefined ? [] : [option.sizingEvidence]),
              ...option.directCosts.map(({ evidence }) => evidence),
              ...option.components.map(({ evidence }) => evidence),
            ]),
          ]),
        ),
      ...crossover.costsAtUsage.flatMap(({ evidence }) => evidence),
      ...experiments.workloads
        .flatMap((workload) => [
          ...workload.basePeriods,
          ...workload.experiments.flatMap(({ periods }) => periods),
          ...(workload.combined?.periods ?? []),
        ])
        .flatMap(({ evidence }) => evidence),
      ...(krw.record.conversion === undefined ? [] : [krw.record.conversion]),
    ]

    // Assert
    expect(krw.record.conversion).toBeDefined()
    const names = new Set(
      evidences.flatMap(({ inputs }) => inputs.map(({ name }) => name.split(':')[0] ?? name)),
    )
    expect([...names].filter((name) => copy.EVIDENCE_INPUT_LABELS[name] === undefined)).toEqual([])
  })
})
