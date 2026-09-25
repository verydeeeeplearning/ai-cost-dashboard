import { describe, expect, it } from 'vitest'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { ASSUMPTION_CODES, FORMULA_IDS } from '@/domain/services/formula-ids'
import type { EvidenceDto } from '@/application/dtos/common'
import * as copy from '@/presentation/copy'
import { crossoverFixture, mixFixture } from '../../support/presentation'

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

  it('계산 엔진이 근거에 기록하는 입력값 이름에 모두 화면 이름이 있다', async () => {
    // Arrange: 조합 화면과 전환 지점 화면이 표시하는 모든 근거를 모은다.
    const { view: mix } = await mixFixture()
    const { view: crossover } = await crossoverFixture()
    const evidences: EvidenceDto[] = [
      ...mix.cells.flatMap((cell) => (cell.periods ?? []).flatMap((period) => period.evidence)),
      ...[mix.selected, mix.baseline].flatMap((totals) =>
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
    ]

    // Assert
    const names = new Set(
      evidences.flatMap(({ inputs }) => inputs.map(({ name }) => name.split(':')[0] ?? name)),
    )
    expect([...names].filter((name) => copy.EVIDENCE_INPUT_LABELS[name] === undefined)).toEqual([])
  })
})
