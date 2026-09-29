import { describe, expect, it } from 'vitest'
import type { ResultCostDto, ResultHardwareOptionDto } from '@/application/dtos/result-document'
import { hardwareReportEntries } from '@/presentation/view-models/hardware-report'

const HASH = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
const SOURCE =
  'SemiAnalysis InferenceX™ · inferencex-2026-09-29 · b200 sglang mtp fp8 · 1024/1024 · 2026-09-18'

const cost = (amount: string): ResultCostDto => ({
  status: 'calculated',
  amount,
  currency: 'USD',
  original: null,
  reasonCode: null,
  missingFields: [],
  knownPartial: null,
})

/** analysis 업무에 1k/1k 곡선(근사값)을 적용한 B200 대안의 결과 문서 기록이다. */
const entry = (overrides: Partial<ResultHardwareOptionDto> = {}): ResultHardwareOptionDto => ({
  optionId: 'hw-b200',
  name: 'NeoCloud GPU · B200',
  hardwareId: 'b200',
  hardwareName: 'B200',
  vendor: 'nvidia',
  hosting: 'neocloud',
  modelKey: 'alpha-bench',
  modelName: 'Alpha-Bench',
  precision: 'fp8',
  gpusPerUnit: '1',
  price: {
    hourlyPerGpu: { amount: '4', currency: 'USD', original: null },
    source: 'public_list',
    pricingCondition: 'on_demand',
    entryId: 'lambda-b200',
    sourceRef: 'https://prices.example.com/lambda-b200',
    asOf: '2026-09-29',
  },
  snapshot: {
    name: 'SemiAnalysis InferenceX™',
    snapshotId: 'inferencex-2026-09-29',
    contentHash: HASH,
    retrievedAt: '2026-09-29',
  },
  workloads: [
    {
      workloadId: 'analysis',
      curveId: 'curve-mtp',
      operatingPoint: '30',
      operatingPointSource: 'input',
      range: { min: '25', max: '90' },
      measuredLength: { isl: 1024, osl: 1024 },
      approximated: true,
      measuredAt: '2026-09-18',
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
      sourceRef: SOURCE,
    },
  ],
  tippingPoint: {
    apiOptionId: 'api-balanced',
    apiOptionName: 'API api-balanced',
    periodId: 'Y2',
    monthlyTokens: '50000000000',
    measured: { tokensPerGpuPerMonth: '2680560000', approximated: true },
    selfHostCost: cost('56480'),
    apiCost: cost('36000'),
    operatingCostPerMonth: cost('1000'),
    status: 'not_met',
    result: {
      status: 'found',
      tokensPerGpuPerMonth: '4600000000',
      selfHostCost: { amount: '33120', currency: 'USD', original: null },
      apiCost: { amount: '36000', currency: 'USD', original: null },
      reasonCode: null,
      missingFields: [],
    },
  },
  ...overrides,
})

const labels = {
  workloadName: (workloadId: string) => `업무 ${workloadId}`,
  periodLabel: (periodId: string) => `기간 ${periodId}`,
}

describe('hardwareReportEntries', () => {
  it('하드웨어와 호스팅, 모델, GPU 가격과 가격 출처, 측정 출처와 스냅숏 해시, 업무별 측정 곡선을 항목으로 만든다', () => {
    // Act
    const [view] = hardwareReportEntries([entry()], labels)

    // Assert
    expect(view?.title).toBe('하드웨어 대안: NeoCloud GPU · B200')
    expect(view?.items).toEqual([
      { label: '하드웨어와 호스팅', value: 'B200 · NeoCloud · GPU 1개 단위 임대' },
      { label: '모델', value: 'Alpha-Bench · FP8' },
      { label: 'GPU 가격', value: '$4/GPU·시간 · 온디맨드' },
      {
        label: '가격 출처',
        value: '공개 임대 가격 · 2026-09-29 조회 · https://prices.example.com/lambda-b200',
        wide: true,
      },
      {
        label: '측정 출처',
        value: `SemiAnalysis InferenceX™ · 스냅숏 inferencex-2026-09-29 · 2026-09-29 조회 · 해시 ${HASH.slice(0, 12)}`,
        wide: true,
      },
      {
        label: '업무 analysis 측정 곡선',
        value: `운영점 30토큰/초(비교 화면의 운영점) · 측정 범위 25~90토큰/초 · 근사값: 측정 길이 1,024·1,024토큰과 업무 길이가 다르다 · ${SOURCE}`,
        wide: true,
      },
    ])
  })

  it('전환 조건은 요약 카드와 같은 문장 규칙으로 만들고, API 대안 이름은 문서에 기록한 이름을 사용한다', () => {
    // Act
    const [view] = hardwareReportEntries([entry()], labels)

    // Assert
    expect(view?.tipping).toEqual({
      name: 'NeoCloud GPU · B200',
      status: '미충족',
      details: [
        '기간 Y2 사용량(월 50B 토큰)에서 측정 곡선 기준 월 비용($56.5K)이 API api-balanced의 월 비용($36K)보다 높다.',
        '측정 곡선의 처리량은 GPU당 월 2.68B 토큰(근사값)이다. 전환 기준은 GPU당 월 4.6B 토큰 이상이다.',
      ],
    })
  })

  it('조직 견적은 가격 출처에 출처 주소와 조회일 없이 가격 종류만 표시하고, 근사값이 아닌 곡선은 근사 문구가 없다', () => {
    // Arrange
    const base = entry()
    const orgQuote = entry({
      price: {
        ...base.price,
        source: 'org_quote',
        entryId: null,
        sourceRef: null,
        asOf: null,
      },
      workloads: base.workloads.map((curve) => ({ ...curve, approximated: false, runUrl: null })),
      tippingPoint: null,
    })

    // Act
    const [view] = hardwareReportEntries([orgQuote], labels)

    // Assert
    expect(view?.items.find(({ label }) => label === '가격 출처')?.value).toBe('조직 견적')
    expect(view?.items.at(-1)?.value).toBe(
      `운영점 30토큰/초(비교 화면의 운영점) · 측정 범위 25~90토큰/초 · ${SOURCE}`,
    )
    expect(view?.tipping).toBeUndefined()
  })

  it('전환 기준이 미산정이면, 사유와 누락 항목을 요약 카드와 같은 문장으로 표시한다', () => {
    // Arrange
    const base = entry()
    const tipping = base.tippingPoint
    if (tipping === null) throw new Error('tippingPoint')

    // Act
    const [view] = hardwareReportEntries(
      [
        entry({
          tippingPoint: {
            ...tipping,
            result: {
              status: 'unknown',
              tokensPerGpuPerMonth: null,
              selfHostCost: null,
              apiCost: null,
              reasonCode: 'MISSING_PRICE',
              missingFields: ['pricePerGpu'],
            },
          },
        }),
      ],
      labels,
    )

    // Assert
    expect(view?.tipping?.details[1]).toBe(
      '측정 곡선의 처리량은 GPU당 월 2.68B 토큰(근사값)이다. 처리량 임계값을 계산할 수 없다(단가 없음: GPU 단가).',
    )
  })
})
