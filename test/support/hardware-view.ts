import type {
  HardwareComparisonViewDto,
  HardwareRowDto,
} from '@/application/dtos/hardware-comparison-view'

const RUN = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/7'
const usd = (amount: string) => ({ amount, currency: 'USD' })
const evidence = { formulaId: 'hardware.operating_throughput', inputs: [], assumptions: [] }

/** 곡선이 있는 하드웨어 행이다. points는 [응답 속도, GPU당 초당 토큰, 1M 토큰당 비용, $1당 토큰, 동시 사용자]다. */
function curveRow(
  hardwareId: string,
  name: string,
  vendor: 'nvidia' | 'amd',
  points: readonly (readonly [string, string, string | undefined, string | undefined, number])[],
  rest: Partial<HardwareRowDto>,
): HardwareRowDto {
  const range = { min: points[0]?.[0] ?? '', max: points.at(-1)?.[0] ?? '' }
  return {
    hardwareId,
    name,
    vendor,
    memoryGb: '192',
    rentalUnits: ['1', '8'],
    gpusPerUnit: '1',
    measurement: 'curve',
    curve: {
      id: `${hardwareId}-curve`,
      framework: 'sglang',
      specDecoding: 'mtp',
      disaggregated: false,
      date: '2026-09-18',
      range,
      runUrl: RUN,
      points: points.map(
        ([interactivity, throughputPerGpu, costPerMillion, tokensPerDollar, c]) => ({
          interactivity,
          throughputPerGpu,
          ...(costPerMillion === undefined ? {} : { costPerMillion }),
          ...(tokensPerDollar === undefined ? {} : { tokensPerDollar }),
          concurrency: c,
          runUrl: RUN,
        }),
      ),
      dominatedCount: 0,
      reducedCount: 0,
      evidence: { formulaId: 'hardware.curve_metrics', inputs: [], assumptions: [] },
    },
    curveOptions: [
      {
        id: `${hardwareId}-curve`,
        framework: 'sglang',
        specDecoding: 'mtp',
        disaggregated: false,
        date: '2026-09-18',
        range,
      },
    ],
    curveSelection: 'best_at_operating_point',
    approximated: false,
    priceEntries: [],
    referenceAvailable: false,
    operating: { status: 'out_of_range', range },
    ...rest,
  }
}

/**
 * 하드웨어 비교 화면 DTO다. B200(NVIDIA, 공개 가격 $4, 월 $3,920)과 MI355X(AMD, 가격 입력 필요)는 곡선이 있고, A100은
 * 추정 처리량(월 $2,460)이다. 운영점은 30토큰/초다.
 */
export function hardwareView(
  overrides: Partial<HardwareComparisonViewDto> = {},
): HardwareComparisonViewDto {
  return {
    record: {
      runId: 'run-hardware',
      releaseId: 'synthetic-release',
      releaseTitle: '합성 기준정보',
      priceAsOf: '2026-06',
      verification: 'unverified',
      engineVersion: 'engine-test',
      inputHash: 'b'.repeat(64),
    },
    source: {
      name: 'SemiAnalysis InferenceX™',
      snapshotId: 'inferencex-2026-09-29',
      contentHash: 'a'.repeat(64),
      apiVersion: 'v1',
      retrievedAt: '2026-09-29',
    },
    priceCatalog: { catalogId: 'gpu-prices-2026-09', sourceNote: '합성 가격 목록이다.' },
    priceRegion: 'default',
    currency: 'USD',
    models: [
      { key: 'alpha-bench', name: 'Alpha-Bench', qualityTier: 'balanced' },
      { key: 'omega-bench', name: 'Omega-Bench', qualityTier: 'flagship' },
    ],
    model: { key: 'alpha-bench', name: 'Alpha-Bench', qualityTier: 'balanced' },
    workloads: [
      { id: 'chat', name: '업무 chat', monthlyTokens: '400000000' },
      { id: 'agent', name: '업무 agent', monthlyTokens: '60000000', responseTarget: '50' },
    ],
    workloadId: 'chat',
    scenarios: ['1k/1k', '8k/1k'],
    scenario: {
      id: '1k/1k',
      isl: 1024,
      osl: 1024,
      approximated: true,
      distance: 0.03,
      workload: { inputTokens: '1000', outputTokens: '1000' },
      selection: 'length_match',
    },
    precisions: ['fp4', 'fp8'],
    precision: 'fp8',
    operatingPoint: '30',
    operatingPointSource: 'input',
    monthlyTokens: '400000000',
    utilization: '0.75',
    headroomFactor: '1',
    operatingCostPerMonth: usd('1000'),
    hardware: [
      curveRow(
        'b200',
        'B200',
        'nvidia',
        [
          ['25', '1500', '0.740740740741', '1350000', 64],
          ['50', '800', '1.388888888889', '720000', 16],
          ['90', '300', '3.703703703704', '270000', 4],
        ],
        {
          price: {
            rule: 'public_median',
            source: 'public_list',
            hourlyPerGpu: '4',
            entry: {
              id: 'lambda-b200',
              provider: 'Lambda',
              product: 'Lambda b200',
              pricingCondition: 'on_demand',
              hourlyPerGpu: '4',
              gpusPerUnit: '1',
              source: 'public_list',
              sourceRef: 'https://prices.example.com/lambda-b200',
              asOf: '2026-09-29',
            },
          },
          priceEntries: [
            {
              id: 'lambda-b200',
              provider: 'Lambda',
              product: 'Lambda b200',
              pricingCondition: 'on_demand',
              hourlyPerGpu: '4',
              gpusPerUnit: '1',
              source: 'public_list',
              sourceRef: 'https://prices.example.com/lambda-b200',
              asOf: '2026-09-29',
            },
          ],
          operating: {
            status: 'calculated',
            throughputPerGpu: '1360',
            interpolated: true,
            monthlyThroughputPerGpu: '2680560000',
            requiredGpus: '1',
            provisionedGpus: '1',
            monthlyGpuCost: usd('2920'),
            monthlyTotal: usd('3920'),
            evidence: [evidence],
          },
        },
      ),
      curveRow(
        'mi355x',
        'MI355X',
        'amd',
        [
          ['20', '1200', undefined, undefined, 64],
          ['40', '600', undefined, undefined, 8],
        ],
        {
          approximated: true,
          referenceAvailable: true,
          operating: {
            status: 'price_required',
            throughputPerGpu: '900',
            interpolated: true,
            monthlyThroughputPerGpu: '1773900000',
            requiredGpus: '1',
            provisionedGpus: '1',
            evidence: [evidence],
          },
        },
      ),
      {
        hardwareId: 'a100',
        name: 'A100',
        vendor: 'nvidia',
        memoryGb: '80',
        rentalUnits: ['1', '8'],
        gpusPerUnit: '1',
        measurement: 'estimate',
        estimate: { tokensPerGpuPerMonth: '1000000000', source: 'estimated' },
        curveOptions: [],
        approximated: false,
        price: { rule: 'public_median', source: 'public_list', hourlyPerGpu: '2' },
        priceEntries: [],
        referenceAvailable: false,
        operating: {
          status: 'calculated',
          interpolated: false,
          monthlyThroughputPerGpu: '1000000000',
          requiredGpus: '1',
          provisionedGpus: '1',
          monthlyGpuCost: usd('1460'),
          monthlyTotal: usd('2460'),
          evidence: [evidence],
        },
      },
    ],
    envelope: [
      { hardwareId: null, from: '20', to: '25' },
      { hardwareId: 'b200', from: '25', to: '90' },
    ],
    crossings: [],
    apiBaseline: {
      optionId: 'api-balanced',
      name: 'API api-balanced',
      qualityTier: 'balanced',
      cost: { status: 'calculated', value: usd('300') },
      evidence: [],
    },
    ...overrides,
  }
}
