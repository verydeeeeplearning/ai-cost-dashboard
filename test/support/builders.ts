import type {
  ApiOptionProps,
  GpuOptionProps,
  SeatOptionProps,
} from '@/domain/entities/deployment-option'
import type { Workload } from '@/domain/entities/workload'
import type { CapacityPeriod } from '@/domain/services/self-host-cost'
import { createThroughputCurve } from '@/domain/value-objects/throughput-curve'
import { d } from './values'

export function workloadProps(overrides: Partial<Workload> = {}): Workload {
  return {
    id: 'productivity',
    name: 'Productivity & Operations',
    requiredTier: 'basic',
    dataRequirement: 'any',
    usageMode: 'interactive',
    demandProfile: {
      requestsPerUserPerDay: d('10'),
      inputTokensPerRequest: d('800'),
      outputTokensPerRequest: d('1200'),
      multiplier: d('1.1'),
      workingDaysPerMonth: d('22'),
    },
    ...overrides,
  }
}

export function apiOptionProps(overrides: Partial<ApiOptionProps> = {}): ApiOptionProps {
  return {
    id: 'open-api-balanced',
    name: 'Open API Balanced',
    qualityTier: 'balanced',
    dataEnvironment: 'provider_managed',
    currency: 'USD',
    channel: 'open',
    pricing: { inputPerMillion: d('0.3'), outputPerMillion: d('0.75') },
    recurringCosts: [],
    bundledComponents: [],
    ...overrides,
  }
}

/** 기본값: GPU당 월 10억 토큰, 여유율 1, 구매 단위 1개, GPU당 월 $10 임대. */
export function gpuOptionProps(overrides: Partial<GpuOptionProps> = {}): GpuOptionProps {
  return {
    id: 'neocloud-a100',
    name: 'NeoCloud A100 80GB',
    qualityTier: 'balanced',
    dataEnvironment: 'self_managed',
    currency: 'USD',
    hosting: 'neocloud',
    capacity: {
      headroomFactor: d('1'),
      gpusPerUnit: d('1'),
      throughput: { tokensPerGpuPerMonth: d('1000000000'), source: 'estimated' },
    },
    acquisition: {
      kind: 'rental',
      pricingCondition: 'reserved_1_year',
      pricePerGpu: d('10'),
      billingUnit: 'gpu_month',
    },
    recurringCosts: [],
    bundledComponents: [],
    ...overrides,
  }
}

/**
 * 하드웨어 비교에서 추가한 B200 임대 대안이다. 업무 workloadIds에 응답 속도 20에서 GPU 1개의 초당 1,200토큰, 60에서
 * 400토큰인 근사 곡선을 운영점 40으로 적용하고, 가동률은 1이다. 가격은 공개 온디맨드 GPU당 시간 $4다.
 */
export function hardwareOptionProps(
  workloadIds: readonly string[] = ['chat', 'batch'],
  overrides: Partial<GpuOptionProps> = {},
): GpuOptionProps {
  const curve = createThroughputCurve([
    { interactivity: d('20'), throughput: d('1200') },
    { interactivity: d('60'), throughput: d('400') },
  ])
  return gpuOptionProps({
    id: 'neocloud-b200',
    name: 'NeoCloud GPU · B200',
    hardwareId: 'b200',
    capacity: {
      headroomFactor: d('1'),
      gpusPerUnit: d('1'),
      measured: {
        workloads: Object.fromEntries(
          workloadIds.map((id) => [
            id,
            { curve, operatingPoint: d('40'), approximated: true, sourceRef: 'InferenceX · b200' },
          ]),
        ),
        utilization: d('1'),
      },
    },
    acquisition: {
      kind: 'rental',
      pricingCondition: 'on_demand',
      billingUnit: 'gpu_hour',
      pricePerGpu: d('4'),
      sourceRef: 'https://prices.example.com/lambda-b200',
      priceSource: 'public_list',
    },
    ...overrides,
  })
}

/** 기본값: 좌석당 월 $25(월 결제), 최소 5석, Flagship 등급. */
export function seatOptionProps(overrides: Partial<SeatOptionProps> = {}): SeatOptionProps {
  return {
    id: 'claude-team-standard',
    name: 'Claude Team Standard',
    qualityTier: 'flagship',
    dataEnvironment: 'provider_managed',
    currency: 'USD',
    subscription: { billing: 'monthly', pricePerSeatPerMonth: d('25'), minimumSeats: d('5') },
    recurringCosts: [],
    bundledComponents: [],
    ...overrides,
  }
}

export function capacityPeriod(
  periodId: string,
  months: string,
  monthlyTokens: string,
): CapacityPeriod {
  return { periodId, months: d(months), loads: [{ key: 'usage', monthlyTokens: d(monthlyTokens) }] }
}
