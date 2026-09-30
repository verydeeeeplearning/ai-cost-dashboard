import type { HardwareOptionInput, ScenarioInput } from '@/application/dtos/scenario-input'
import { syntheticScenario } from './application'
import { comparisonCurves, comparisonSnapshot } from './benchmarks'

/**
 * 하드웨어 비교에서 추가한 B200 대안의 입력이다. 합성 스냅숏(comparisonSnapshot)의 alpha-bench B200 MTP 1k/1k
 * 곡선(25~90토큰/초)을 chat과 analysis 업무에 운영점 30토큰/초로 사용하고, 가격은 공개 온디맨드 $4/GPU·시간이다.
 */
export function hardwareOptionInput(
  overrides: Partial<HardwareOptionInput> = {},
): HardwareOptionInput {
  const snapshot = comparisonSnapshot()
  return {
    optionId: 'hw-b200',
    hardwareId: 'b200',
    hosting: 'neocloud',
    modelKey: 'alpha-bench',
    precision: 'fp8',
    snapshotId: snapshot.snapshotId,
    snapshotHash: snapshot.contentHash,
    gpusPerUnit: '1',
    price: {
      hourlyPerGpu: '4',
      source: 'public_list',
      pricingCondition: 'on_demand',
      entryId: 'lambda-b200',
      sourceRef: 'https://prices.example.com/lambda-b200',
      asOf: '2026-09-29',
    },
    workloads: {
      chat: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' },
      analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' },
    },
    ...overrides,
  }
}

/** 하드웨어 대안을 추가한 형식 4 시나리오다. 선택 조합은 합성 시나리오의 기본값이다. */
export function hardwareScenario(
  options: readonly HardwareOptionInput[] = [hardwareOptionInput()],
  overrides: Partial<ScenarioInput> = {},
): ScenarioInput {
  return syntheticScenario({ schemaVersion: 4, hardwareOptions: options, ...overrides })
}
