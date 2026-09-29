import { describe, expect, it } from 'vitest'
import {
  hardwareChartSpec,
  hardwareColorToken,
} from '@/presentation/view-models/hardware-curve-chart'
import { hardwareView } from '../../../support/hardware-view'

const noneHidden = new Set<string>()

describe('hardwareChartSpec 계열', () => {
  it('곡선이 있는 하드웨어마다 계열을 만들고, 추정 처리량의 하드웨어는 그래프에 넣지 않는다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), { metric: 'throughput', hidden: noneHidden })

    // Assert
    expect(spec.series.map(({ hardwareId }) => hardwareId)).toEqual(['b200', 'mi355x'])
    expect(spec.estimateOnly).toEqual(['A100'])
  })

  it('하드웨어마다 고정 색을 주고, NVIDIA는 실선, AMD는 점선으로 구분한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), { metric: 'throughput', hidden: noneHidden })

    // Assert
    const [b200, mi355x] = spec.series
    expect(b200).toMatchObject({ color: hardwareColorToken('b200'), lineStyle: 'solid' })
    expect(mi355x).toMatchObject({ color: hardwareColorToken('mi355x'), lineStyle: 'dashed' })
    expect(hardwareColorToken('b200')).not.toBe(hardwareColorToken('mi355x'))
    expect(hardwareColorToken('b200')).toMatch(/^--series-\d+$/)
  })

  it('범례에서 숨긴 하드웨어를 계열에 표시하고, 근사값과 측정 범위를 전달한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), {
      metric: 'throughput',
      hidden: new Set(['mi355x']),
    })

    // Assert
    expect(spec.series.map(({ hidden }) => hidden)).toEqual([false, true])
    expect(spec.series[1]).toMatchObject({ approximated: true, range: { min: 20, max: 40 } })
  })
})

describe('hardwareChartSpec 지표와 축', () => {
  it('GPU당 처리량은 선형 축이고, 측정점의 GPU당 초당 토큰을 사용한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), { metric: 'throughput', hidden: noneHidden })

    // Assert
    expect(spec.xAxis.label).toBe('사용자당 응답 속도(토큰/초)')
    expect(spec.yAxis).toEqual({ label: 'GPU당 처리량(토큰/초)', scale: 'linear' })
    expect(spec.series[0]?.points.map(({ x, y }) => [x, y])).toEqual([
      [25, 1500],
      [50, 800],
      [90, 300],
    ])
  })

  it('1M 토큰당 비용은 로그 축이고, 가격이 없는 하드웨어는 계열에서 제외하고, 가격 입력 필요 목록에 둔다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), {
      metric: 'costPerMillion',
      hidden: noneHidden,
    })

    // Assert
    expect(spec.yAxis).toEqual({
      label: '1M 토큰당 GPU 비용(USD, 가동률 100%)',
      scale: 'log',
    })
    expect(spec.series.map(({ hardwareId }) => hardwareId)).toEqual(['b200'])
    expect(spec.series[0]?.points[0]?.y).toBeCloseTo(0.740740740741, 9)
    expect(spec.unpriced).toEqual(['MI355X'])
  })

  it('$1당 토큰은 선형 축이다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), {
      metric: 'tokensPerDollar',
      hidden: noneHidden,
    })

    // Assert
    expect(spec.yAxis).toEqual({ label: '$1당 토큰(가동률 100%)', scale: 'linear' })
    expect(spec.series[0]?.points.map(({ y }) => y)).toEqual([1350000, 720000, 270000])
  })
})

describe('hardwareChartSpec 운영점, 구간, 정보 상자', () => {
  it('운영점 세로선과 운영점이 측정 범위 밖인 계열을 표시한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView({ operatingPoint: '45' }), {
      metric: 'throughput',
      hidden: noneHidden,
    })

    // Assert: MI355X의 측정 범위는 20~40이다.
    expect(spec.operatingPoint).toEqual({ x: 45, label: '운영점 45' })
    expect(spec.series.map(({ outOfRange }) => outOfRange)).toEqual([false, true])
  })

  it('구간별 최저 비용 하드웨어와 측정 없음 구간, 곡선 교차점을 문구와 함께 반환한다', () => {
    // Act
    const spec = hardwareChartSpec(
      hardwareView({ crossings: [{ interactivity: '47.3', from: 'b200', to: 'mi355x' }] }),
      { metric: 'throughput', hidden: noneHidden },
    )

    // Assert
    expect(spec.envelope).toEqual([
      {
        hardwareId: null,
        from: 20,
        to: 25,
        label: '20~25 측정 없음',
        description: '20~25토큰/초 최저 비용: 측정 없음',
      },
      {
        hardwareId: 'b200',
        color: hardwareColorToken('b200'),
        from: 25,
        to: 90,
        label: '25~90 B200',
        description: '25~90토큰/초 최저 비용: B200',
      },
    ])
    expect(spec.crossings).toEqual([{ x: 47.3, label: '47.3토큰/초에서 B200 → MI355X' }])
  })

  it('측정점 정보 상자에 하드웨어, 구성, 정밀도, 동시 사용자, 측정일, 실행 링크, 가격 출처, 측정 출처를 포함한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), { metric: 'throughput', hidden: noneHidden })

    // Assert
    expect(spec.series[0]?.points[0]?.tooltip).toEqual({
      hardware: 'B200',
      config: 'SGLang · MTP',
      precision: 'FP8',
      interactivity: '25토큰/초',
      value: 'GPU당 1,500토큰/초',
      concurrency: '동시 사용자 64명',
      measuredAt: '측정일 2026-09-18',
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/7',
      price: '가격 출처: 공개 임대 가격 · Lambda · 2026-09-29 조회',
      source: '측정 출처: SemiAnalysis InferenceX™ · 2026-09-29 조회',
    })
  })

  it('가격이 없는 하드웨어의 측정점 정보 상자는 가격 입력이 필요하다는 사실을 가격 출처 자리에 표시한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), { metric: 'throughput', hidden: noneHidden })

    // Assert
    const mi355x = spec.series.find(({ hardwareId }) => hardwareId === 'mi355x')
    expect(mi355x?.points.map(({ tooltip }) => tooltip.price)).toEqual([
      '가격 출처: 없음(가격 입력 필요)',
      '가격 출처: 없음(가격 입력 필요)',
    ])
  })

  it('조직 견적을 적용한 하드웨어의 측정점 정보 상자는 조직 견적을 가격 출처로 표시한다', () => {
    // Arrange
    const base = hardwareView()
    const view = {
      ...base,
      hardware: base.hardware.map((row) =>
        row.hardwareId === 'b200'
          ? {
              ...row,
              price: {
                rule: 'org_quote' as const,
                source: 'org_quote' as const,
                hourlyPerGpu: '3.7',
              },
            }
          : row,
      ),
    }

    // Act
    const spec = hardwareChartSpec(view, { metric: 'costPerMillion', hidden: noneHidden })

    // Assert
    expect(spec.series[0]?.points[0]?.tooltip.price).toBe('가격 출처: 조직 견적')
  })

  it('화면 낭독기용 요약에 하드웨어별 측정 범위와 구간별 최저 비용을 포함한다', () => {
    // Act
    const spec = hardwareChartSpec(hardwareView(), { metric: 'throughput', hidden: noneHidden })

    // Assert
    expect(spec.summary).toBe(
      'GPU당 처리량 곡선 2개다. 측정 범위는 B200 25~90, MI355X 20~40토큰/초다. 구간별 최저 비용은 20~25 측정 없음, 25~90 B200이다. 운영점은 30토큰/초다.',
    )
  })
})
