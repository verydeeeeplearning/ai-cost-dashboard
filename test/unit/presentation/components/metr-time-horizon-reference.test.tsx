import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { MetrTimeHorizonReference } from '@/presentation/components/metr-time-horizon-reference'
import source11 from '../../../fixtures/model-performance/metr-20261013/benchmark_results_1_1.scalars.json'
import type { ModelPerformanceV3ViewDto } from '@/application/dtos/model-performance-view'
import { modelPerformanceSubjectV3Key } from '@/application/reference-data/model-performance-v3'
import { readPinnedMetrTimeHorizons } from '@/infrastructure/reference-data/pinned-metr-time-horizon-reader'
import { modelPerformanceV3ViewOf } from '@/application/mappers/model-performance-v3'

// 공식 고정 원값을 표시하는 UI 시험 자료이며 고객 관측이나 이용 권리 허가가 아닙니다.
const row = source11.results.claude_3_5_sonnet_20240620_inspect
const reference: ModelPerformanceV3ViewDto = {
  schemaVersion: 3,
  source: {
    key: 'metr',
    name: 'METR',
    title: 'Time Horizon 1.1',
    url: 'https://metr.org/time-horizons/',
    license: 'unconfirmed',
    referenceRights: 'unconfirmed',
    retrievedAt: '2026-10-13',
    rawHash: 'aae31902b0519a4da73e16643915e5e8aca13cd3315c3aac893ce3d6dfe92ad9',
    kind: 'public_reference',
    scope: { kind: 'public' },
    sourceId: '683742ae-2e92-4839-8958-408fc4119002',
    licenseUrl: 'https://metr.org/time-horizons/',
    citation: 'METR, arXiv:2503.14499v4; dataset rights unconfirmed.',
    snapshotId: `mperf-metr-${'a'.repeat(64)}`,
    snapshotHash: 'a'.repeat(64),
    lastActiveUpdate: '2026-09-08',
    reliabilityLimit: {
      value: '960',
      unit: 'min',
      reason: 'Measurements above 16 hrs are unreliable with the current task suite.',
    },
  },
  metrics: [
    {
      id: 'p50_horizon_length',
      name: '50% 시간 지평',
      kind: 'duration',
      unit: 'min',
      family: 'external_time_horizon',
      basis: 'human_task_length',
    },
    {
      id: 'p80_horizon_length',
      name: '80% 시간 지평',
      kind: 'duration',
      unit: 'min',
      family: 'external_time_horizon',
      basis: 'human_task_length',
    },
  ],
  models: [
    {
      subject: { kind: 'source_model', sourceModelKey: 'claude_3_5_sonnet_20240620_inspect' },
      key: modelPerformanceSubjectV3Key('683742ae-2e92-4839-8958-408fc4119002', {
        kind: 'source_model',
        sourceModelKey: 'claude_3_5_sonnet_20240620_inspect',
      }),
      sourceModel: 'claude_3_5_sonnet_20240620_inspect',
      organization: null,
      accessibility: null,
      releaseDate: row.release_date,
      measurements: [
        {
          metric: 'p50_horizon_length',
          value: row.metrics.p50_horizon_length.estimate,
          low: row.metrics.p50_horizon_length.ci_low,
          high: row.metrics.p50_horizon_length.ci_high,
          confidence: { level: null, method: null, sourceRef: null },
          derivation: 'unknown',
          evaluatedAt: null,
          conditions: {
            successThreshold: '0.5',
            suiteVersion: 'TH1.1',
            scaffolds: row.scaffolds,
            inferenceConditions: {
              pageUpdateStatus: 'ended',
              methodology: 'https://arxiv.org/abs/2503.14499v4',
            },
          },
        },
        {
          metric: 'p80_horizon_length',
          value: row.metrics.p80_horizon_length.estimate,
          low: row.metrics.p80_horizon_length.ci_low,
          high: row.metrics.p80_horizon_length.ci_high,
          confidence: { level: null, method: null, sourceRef: null },
          derivation: 'unknown',
          evaluatedAt: null,
          conditions: {
            successThreshold: '0.8',
            suiteVersion: 'TH1.1',
            scaffolds: row.scaffolds,
            inferenceConditions: {
              pageUpdateStatus: 'ended',
              methodology: 'https://arxiv.org/abs/2503.14499v4',
            },
          },
        },
      ],
    },
  ],
  excluded: [],
}

it('전문가 과제 길이·성공 수준·scaffold·CI·방법론·갱신 종료와 권리 미확인을 각각 표시합니다', () => {
  render(<MetrTimeHorizonReference reference={reference} />)
  expect(screen.getByRole('heading', { name: 'METR 외부 과제 참고' })).toBeVisible()
  expect(screen.getByText(/전문가.*과제 길이/)).toBeVisible()
  expect(screen.getByText(/11\.395377/)).toBeVisible()
  expect(screen.getByText(/5\.489734.*22\.384214/)).toBeVisible()
  expect(screen.getByText(/CI 수준 미확인/)).toBeVisible()
  expect(screen.getByText(/평가일 미확인/)).toBeVisible()
  expect(screen.getByText(/이용 권리 미확인/)).toBeVisible()
  expect(screen.getByText(/2026-09-08.*갱신.*종료/)).toBeVisible()
  expect(screen.getByRole('link', { name: /방법론/ })).toHaveAttribute(
    'href',
    'https://arxiv.org/abs/2503.14499v4',
  )
  expect(screen.getByRole('combobox', { name: '실행 scaffold' })).toBeVisible()
  expect(screen.queryByRole('button', { name: /적용|기업|후보에 추가/ })).not.toBeInTheDocument()
})

it('80% 선택은 실제 p80 원값을 표시하고 latency 분위수·기업 성공률로 바꾸지 않습니다', async () => {
  render(<MetrTimeHorizonReference reference={reference} />)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '성공 수준' }), '0.8')
  expect(screen.getByText(/1\.671757/)).toBeVisible()
  expect(screen.getByText(/API 지연.*agent 실행 시간.*고객 성공률/)).toBeVisible()
  expect(screen.queryByText(/p80 지연/)).not.toBeInTheDocument()
})

it('16시간 초과는 원값을 보존하고 측정 신뢰성 제한을 표시하며 외삽 여부를 임의 확정하지 않습니다', () => {
  const beyond = {
    ...reference,
    models: [
      {
        ...reference.models[0]!,
        measurements: [
          { ...reference.models[0]!.measurements[0]!, value: '1000', low: '900', high: '1100' },
        ],
      },
    ],
  }
  render(<MetrTimeHorizonReference reference={beyond} />)
  expect(screen.getByText(/1000/)).toBeVisible()
  expect(screen.getByText(/16시간.*신뢰/)).toBeVisible()
  expect(screen.getByText(/측정·외삽 구분 미확인/)).toBeVisible()
})

it('실제 공식 집계의 scaffold를 바꾸면 TH1.0 관측행과 TH1.1 문서 조건을 따로 표시합니다', async () => {
  const actual = modelPerformanceV3ViewOf(await readPinnedMetrTimeHorizons('TH1.1'))
  render(<MetrTimeHorizonReference reference={actual} />)
  await userEvent.selectOptions(screen.getByRole('combobox', { name: '실행 scaffold' }), '[null]')
  expect(screen.getByRole('combobox', { name: '결과 문서' })).toHaveValue('TH1.1')
  expect(screen.getByText(/행 평가 suite: TH1.0/)).toBeVisible()
  expect(screen.getByText(/문서 TH1.1에 평가 TH1.0 관측행/)).toBeVisible()
  expect(screen.getByRole('combobox', { name: 'METR 모델' })).toHaveTextContent('gpt2')
  expect(screen.queryByText(/자가 구축/)).not.toBeInTheDocument()
})
