import type { MixCellDto } from '@/application/dtos/mix-view'
import type { OptionOverviewDto } from '@/application/dtos/scenario-overview'
import { COPY } from '@/presentation/copy'

export interface ModelSummary {
  /** 칸에 표시하는 한 줄 문구다. */
  readonly text: string
  /** 쉼표로 구분한 전체 모델 목록이다. */
  readonly full: string
}

/** 쉼표로 구분한 모델 목록을 첫 모델과 나머지 개수로 줄인다. */
export function modelSummary(model: string): ModelSummary {
  const models = model
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
  const [first = model.trim(), ...rest] = models
  return {
    text: rest.length === 0 ? first : COPY.matrix.modelSummary(first, rest.length),
    full: models.join(', '),
  }
}

export interface MatrixColumns {
  /** 표시하는 대안이다. 기준정보의 대안 순서를 따른다. */
  readonly visible: readonly OptionOverviewDto[]
  /** 조건을 충족하는 모든 칸이 우위를 잃어 숨긴 대안이다. */
  readonly hiddenDominated: readonly OptionOverviewDto[]
  /** 조건을 충족하는 업무가 없어 숨긴 대안이다. */
  readonly hiddenBlocked: readonly OptionOverviewDto[]
}

/**
 * 조합 표에 표시할 대안 열이다. 우위 대안만 표시할 때는 조건을 충족하는 칸 중 표시하는 칸이 없는 대안을 숨긴다.
 * 숨긴 대안은 우위를 잃은 대안과 조건을 충족하는 업무가 없는 대안으로 나눠 반환한다.
 */
export function matrixColumns(
  options: readonly OptionOverviewDto[],
  cells: readonly MixCellDto[],
  dominantOnly: boolean,
): MatrixColumns {
  if (!dominantOnly) {
    return { visible: options, hiddenDominated: [], hiddenBlocked: [] }
  }
  const eligibleCells = (option: OptionOverviewDto) =>
    cells.filter((cell) => cell.optionId === option.optionId && cell.eligible)
  return {
    visible: options.filter((option) =>
      eligibleCells(option).some((cell) => cell.shownWhenDominantOnly),
    ),
    hiddenDominated: options.filter((option) => {
      const eligible = eligibleCells(option)
      return eligible.length > 0 && eligible.every((cell) => !cell.shownWhenDominantOnly)
    }),
    hiddenBlocked: options.filter((option) => eligibleCells(option).length === 0),
  }
}
