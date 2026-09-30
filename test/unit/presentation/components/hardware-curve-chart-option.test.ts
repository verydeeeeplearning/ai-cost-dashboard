import { describe, expect, it } from 'vitest'
import {
  echartsOptionOf,
  MARKS_SERIES_ID,
  type ThemeColors,
  tooltipHtml,
} from '@/presentation/components/hardware-curve-chart-option'
import { hardwareChartSpec } from '@/presentation/view-models/hardware-curve-chart'
import { hardwareView } from '../../../support/hardware-view'

const colors: ThemeColors = {
  resolve: () => '#112233',
  ink: '#000000',
  ink2: '#222222',
  muted: '#555555',
  line: '#dddddd',
  surface: '#ffffff',
  accent: '#5847d6',
}

interface AreaPoint {
  readonly name?: string
  readonly xAxis: number
  readonly y: number
  readonly label?: {
    readonly show?: boolean
    readonly position?: string
    readonly formatter?: string
  }
}

interface TestOption {
  readonly grid: { readonly top: number }
  readonly yAxis: { readonly nameGap: number }
  readonly tooltip: { readonly formatter: (params: object) => string }
  readonly series: readonly {
    readonly id: string
    readonly silent?: boolean
    readonly markArea?: {
      readonly silent: boolean
      readonly data: readonly (readonly AreaPoint[])[]
    }
  }[]
}

/** 구간별 최저 비용이 B200, MI355X 순서로 바뀌는 화면이다. 20~25는 측정이 없는 구간이다. */
function optionWithBands(): TestOption {
  const view = hardwareView({
    envelope: [
      { hardwareId: null, from: '20', to: '25' },
      { hardwareId: 'b200', from: '25', to: '47.3' },
      { hardwareId: 'mi355x', from: '47.3', to: '90' },
    ],
  })
  const spec = hardwareChartSpec(view, { metric: 'throughput', hidden: new Set() })
  return echartsOptionOf(spec, colors) as unknown as TestOption
}

function marksOf(option: TestOption) {
  const marks = option.series.find(({ id }) => id === MARKS_SERIES_ID)
  if (marks?.markArea === undefined) {
    throw new Error('보조 계열의 구간 표시가 없다.')
  }
  return { series: marks, area: marks.markArea }
}

describe('echartsOptionOf 구간별 최저 비용 띠', () => {
  it('색 띠를 그림 영역 위쪽의 별도 줄에 그리고, 측정이 없는 구간은 그리지 않는다', () => {
    // Act
    const option = optionWithBands()

    // Assert: 색 띠의 아래쪽 끝이 그림 영역의 위쪽 끝보다 위에 있으므로, 운영점 표시와 곡선을 가리지 않는다.
    const { area } = marksOf(option)
    expect(area.data.map(([from, to]) => [from?.xAxis, to?.xAxis])).toEqual([
      [25, 47.3],
      [47.3, 90],
    ])
    for (const [from, to] of area.data) {
      expect(from?.y).toBeLessThan(to?.y ?? 0)
      expect(to?.y).toBeLessThan(option.grid.top - 20)
    }
  })

  it('색 띠, 세로축 이름, 운영점 표시를 서로 다른 줄에 두어, 운영점이 왼쪽 끝에 있어도, 문구가 겹치지 않는다', () => {
    // Arrange: 문구 한 줄의 높이는 약 14픽셀이고, 운영점 표시는 그림 영역 위쪽 끝에서 5픽셀 위에 붙는다.
    const textHeight = 14
    const operatingLabelTop = (top: number) => top - 5 - textHeight

    // Act
    const option = optionWithBands()

    // Assert
    const { area } = marksOf(option)
    const nameBottom = option.grid.top - option.yAxis.nameGap
    expect(nameBottom).toBeLessThanOrEqual(operatingLabelTop(option.grid.top))
    for (const [, to] of area.data) {
      expect(to?.y).toBeLessThanOrEqual(nameBottom - textHeight)
    }
  })

  it('첫 구간의 왼쪽에만 최저 비용 이름표를 표시한다', () => {
    // Act
    const { area } = marksOf(optionWithBands())

    // Assert
    expect(area.data[0]?.[0]?.label).toMatchObject({
      show: true,
      position: 'left',
      formatter: '최저 비용',
    })
    expect(area.data[1]?.[0]?.label?.show).not.toBe(true)
  })

  it('색 띠에 마우스를 올리면, 구간과 최저 비용 하드웨어, 월 총비용 기준을 설명한다', () => {
    // Arrange
    const option = optionWithBands()
    const { series, area } = marksOf(option)

    // Act
    const html = option.tooltip.formatter({
      componentType: 'markArea',
      name: area.data[1]?.[0]?.name,
    })

    // Assert: 마우스 설명을 받으려면, 보조 계열과 색 띠가 마우스 동작을 무시하지 않아야 한다.
    expect(series.silent).not.toBe(true)
    expect(area.silent).toBe(false)
    expect(area.data[1]?.[0]?.name).toBe('47.3~90토큰/초 최저 비용: MI355X')
    expect(html).toBe(
      '<strong>47.3~90토큰/초 최저 비용: MI355X</strong><br><small>색 띠는 월 총비용 기준이며, 세로축 지표와 관계없다.</small>',
    )
  })
})

describe('echartsOptionOf 계열', () => {
  it('숨긴 하드웨어는 계열에서 제외하고, 범례와 접근성 설명은 그래프 밖의 HTML로 제공하므로, 그래프 안에 두지 않는다', () => {
    // Arrange
    const spec = hardwareChartSpec(hardwareView(), {
      metric: 'throughput',
      hidden: new Set(['mi355x']),
    })

    // Act
    const option = echartsOptionOf(spec, colors) as unknown as TestOption & {
      readonly legend?: unknown
      readonly aria?: unknown
    }

    // Assert
    expect(option.series.map(({ id }) => id)).toEqual(['b200', MARKS_SERIES_ID])
    expect(option.legend).toBeUndefined()
    expect(option.aria).toBeUndefined()
  })
})

describe('tooltipHtml', () => {
  const tooltip = {
    hardware: 'B200 <NVL>',
    config: 'SGLang · MTP',
    precision: 'FP8',
    interactivity: '25토큰/초',
    value: 'GPU당 1,500토큰/초',
    concurrency: '동시 사용자 64',
    measuredAt: '측정일 2026-09-18',
    price: '가격 출처: 공개 임대 가격 · Lambda · 2026-09-29 조회',
    source: '측정 출처: SemiAnalysis InferenceX™ · 2026-09-29 조회',
  }

  it('측정점 정보를 줄마다 표시하고, 가격 출처와 측정 출처를 마지막 줄 2개에 두며, 문자를 HTML 문자 참조로 바꾼다', () => {
    // Act
    const html = tooltipHtml(tooltip)

    // Assert
    expect(html.split('<br>')).toEqual([
      '<strong>B200 &#60;NVL&#62;</strong>',
      'SGLang · MTP · FP8',
      '25토큰/초 · GPU당 1,500토큰/초',
      '동시 사용자 64 · 측정일 2026-09-18',
      '<small>가격 출처: 공개 임대 가격 · Lambda · 2026-09-29 조회</small>',
      '<small>측정 출처: SemiAnalysis InferenceX™ · 2026-09-29 조회</small>',
    ])
  })

  it('실행 링크는 https 주소일 때만 링크로 표시한다', () => {
    // Act
    const linked = tooltipHtml({ ...tooltip, runUrl: 'https://github.com/o/r/actions/runs/7' })
    const blocked = tooltipHtml({ ...tooltip, runUrl: 'javascript:alert(1)' })

    // Assert
    expect(linked).toContain(
      '<a href="https://github.com/o/r/actions/runs/7" target="_blank" rel="noreferrer noopener">측정 실행 기록</a>',
    )
    expect(blocked).not.toContain('<a ')
    expect(blocked).not.toContain('javascript')
  })
})
