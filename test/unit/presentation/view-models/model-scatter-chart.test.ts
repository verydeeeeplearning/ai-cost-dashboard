import { describe, expect, it } from 'vitest'

import type {
  ModelPerformancePointDto,
  ModelPerformanceViewDto,
} from '@/application/dtos/model-performance-view'
import {
  modelScatterSpec,
  scoreText,
  TIER_COLORS,
} from '@/presentation/view-models/model-scatter-chart'

const usd = (amount: string) => ({ amount, currency: 'USD' })

function point(
  modelId: string,
  overrides: Partial<ModelPerformancePointDto> = {},
): ModelPerformancePointDto {
  return {
    modelId,
    name: modelId.toUpperCase(),
    company: 'Lab',
    weights: 'open',
    qualityTier: 'balanced',
    sourceModel: `${modelId} Epoch`,
    score: { value: '140', low: '138', high: '142' },
    price: {
      inputPerMillion: usd('0.1'),
      outputPerMillion: usd('0.3'),
      sourceRef: 'Models!H1:I1',
    },
    blendedPricePerMillion: usd('0.14'),
    requestCost: usd('0.00035'),
    qualityPerCost: '1000',
    onFrontier: false,
    meetsRequiredTier: true,
    onEligibleFrontier: false,
    selected: false,
    applicableOptions: [],
    ...overrides,
  }
}

function view(points: readonly ModelPerformancePointDto[]): ModelPerformanceViewDto {
  return {
    source: {
      snapshotId: 'epoch-2026-09-30',
      name: 'Epoch AI',
      title: 'Capabilities & benchmarking',
      url: 'https://epoch.ai/benchmarks',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      citation: 'Epoch AI',
      retrievedAt: '2026-09-30',
    },
    price: { releaseId: 'r', title: '합성 기준정보', priceAsOf: '2026-06', currency: 'USD' },
    workloads: [
      {
        id: 'analysis',
        name: '분석',
        requiredTier: 'balanced',
        inputTokens: '2000',
        outputTokens: '500',
        multiplier: '1',
      },
    ],
    workloadId: 'analysis',
    metrics: [
      { id: 'eci', name: 'ECI', kind: 'index' },
      { id: 'gpqa_diamond', name: 'GPQA diamond', kind: 'accuracy' },
    ],
    metric: 'eci',
    points,
    missing: [],
    tierInversions: [],
  }
}

describe('modelScatterSpec', () => {
  it('0·음수·비유한 비용과 점수는 로그 그래프에서 제외하고 표의 값은 바꾸지 않는다', () => {
    const input = view([
      point('valid'),
      point('zero', { blendedPricePerMillion: usd('0'), onFrontier: true }),
      point('negative', { blendedPricePerMillion: usd('-1') }),
      point('overflow', { blendedPricePerMillion: usd('1e400') }),
      point('missing-score', { score: { value: 'NaN' } }),
    ])
    const before = JSON.stringify(input)
    expect(modelScatterSpec(input).points.map((row) => row.modelId)).toEqual(['valid'])
    expect(modelScatterSpec(input).frontier).toEqual([])
    expect(JSON.stringify(input)).toBe(before)
  })
  it('미분류 모델은 중립 색과 미확인 문구로 표시한다', () => {
    const spec = modelScatterSpec(view([point('new', { qualityTier: null, weights: null })]))
    expect(spec.points[0]).toMatchObject({ tier: null, color: '--muted' })
    expect(spec.points[0]!.tooltip.tier).toBe('등급 미분류 · 가중치 공개 여부 미확인')
    expect(spec.tiers).toContainEqual({ tier: null, label: '등급 미분류', color: '--muted' })
  })

  it('혼합 단가를 로그 척도 x축, 선택한 지수를 y축으로 두고, 모델마다 등급 색과 신뢰 구간을 가진 점을 만든다', () => {
    // Act
    const spec = modelScatterSpec(
      view([
        point('beta', { qualityTier: 'flagship', score: { value: '150' }, onFrontier: true }),
        point('alpha', { selected: true }),
      ]),
    )

    // Assert
    expect(spec.xAxis).toEqual({
      label: '업무 기준 혼합 단가(USD/100만 토큰, 로그 척도)',
      scale: 'log',
    })
    expect(spec.yAxis.label).toBe('ECI(종합 지수)')
    expect(spec.points.map(({ modelId, x, y, color }) => ({ modelId, x, y, color }))).toEqual([
      { modelId: 'beta', x: 0.14, y: 150, color: TIER_COLORS.flagship },
      { modelId: 'alpha', x: 0.14, y: 140, color: TIER_COLORS.balanced },
    ])
    expect(spec.points[1]).toMatchObject({ low: 138, high: 142, selected: true })
    expect(spec.tiers.map(({ label }) => label)).toEqual(['Basic', 'Balanced', 'Flagship'])
  })

  it('파레토 선은 파레토 선의 점을 혼합 단가 순서로 연결한다', () => {
    const spec = modelScatterSpec(
      view([
        point('beta', {
          score: { value: '150' },
          blendedPricePerMillion: usd('4.5'),
          onFrontier: true,
        }),
        point('gamma', {
          score: { value: '145' },
          blendedPricePerMillion: usd('0.06'),
          onFrontier: true,
        }),
        point('alpha'),
      ]),
    )

    expect(spec.frontier).toEqual([
      { x: 0.06, y: 145 },
      { x: 4.5, y: 150 },
    ])
  })

  it('정보 상자에 지표, 혼합 단가와 입력·출력 단가, 가격 출처, 성능 출처와 조회일을 표시한다', () => {
    const [tooltip] = modelScatterSpec(view([point('alpha')])).points.map((item) => item.tooltip)

    expect(tooltip).toEqual({
      model: 'ALPHA · Lab',
      tier: 'Balanced · 공개 가중치',
      score: 'ECI 140(신뢰 구간 138~142)',
      price: '혼합 단가 $0.14 · 입력 $0.10 · 출력 $0.30(100만 토큰당)',
      priceSource: '가격: 합성 기준정보(단가 기준 2026-06) · Models!H1:I1',
      performanceSource: '성능: Epoch AI(CC BY 4.0) · 조회일 2026-09-30',
    })
  })

  it('혼합 단가가 없는 모델은 그래프에 넣지 않고, 화면 낭독기용 요약에 비교 모델 수와 파레토 선 모델을 적는다', () => {
    // Act
    const spec = modelScatterSpec(
      view([
        point('beta', { onFrontier: true }),
        point('zero', { blendedPricePerMillion: undefined }),
      ]),
    )

    // Assert
    expect(spec.points.map(({ modelId }) => modelId)).toEqual(['beta'])
    expect(spec.summary).toBe('분석 업무 기준으로 모델 1개를 비교했다. 파레토 선의 모델은 BETA다.')
  })
})

describe('scoreText', () => {
  it('정답률 지표는 백분율로, 지수는 소수 둘째 자리까지 표시한다', () => {
    expect(
      scoreText(
        { id: 'gpqa_diamond', name: 'GPQA diamond', kind: 'accuracy' },
        { value: '0.834666666667' },
      ),
    ).toBe('GPQA diamond 83.5%')
    expect(scoreText({ id: 'eci', name: 'ECI', kind: 'index' }, { value: '148.05' })).toBe(
      'ECI 148.05',
    )
  })
})
