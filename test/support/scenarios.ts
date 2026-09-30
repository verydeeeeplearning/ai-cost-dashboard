import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { valueOrThrow } from '@/application/errors'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { scopedReleaseOf } from '@/application/scenario/workload-set'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
  createBundledGpuPriceRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import {
  JsonReferenceDataRepository,
  parseReferenceRelease,
} from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

const release = parseReferenceRelease(workbookRelease)
const enterprise = createDefaultScenario(scopedReleaseOf(release, 'enterprise'))
const tasks = createDefaultScenario(scopedReleaseOf(release, 'tasks'))

/** 실제 번들 기준정보를 사용하는 기본 시나리오 2개와 계산 경계를 확인하는 변형 시나리오 5개다. */
export const PARITY_SCENARIOS: readonly (readonly [string, ScenarioInput])[] = [
  ['전사 기본', enterprise],
  ['업무 단위 기본', tasks],
  [
    '원화 표시와 기간별 예산',
    {
      ...enterprise,
      displayCurrency: 'KRW',
      budget: {
        mode: 'periods',
        currency: 'USD',
        periods: { Y1: '100000', Y2: '250000', Y3: '500000' },
      },
    },
  ],
  [
    '미산정 단가',
    {
      ...enterprise,
      selection: { ...enterprise.selection, research: 'hyperscaler-a100' },
    },
  ],
  [
    '좌석형 선택',
    {
      ...tasks,
      selection: { ...tasks.selection, 'codebase-qa': 'claude-team-standard' },
    },
  ],
  [
    'GPU 공유 비용 배분',
    {
      ...enterprise,
      selection: { ...enterprise.selection, 'data-analysis': 'neocloud-a100' },
    },
  ],
  [
    '실험 설정',
    {
      ...enterprise,
      experiments: {
        contextReduction: {
          enabled: true,
          workloadIds: ['productivity'],
          reduction: '0.25',
        },
      },
    },
  ],
]

/**
 * 형식 4 동일성 시험의 시나리오다. 전사 기본 시나리오의 리서치·의사결정 업무에 하드웨어 비교 화면의 B200(번들
 * 스냅숏 inferencex-2026-09-29의 측정 곡선, 공개 온디맨드 가격의 중앙값)을 적용한다.
 */
export async function hardwareParityScenario(): Promise<ScenarioInput> {
  const applied = await new ApplyHardwareOption({
    referenceData: new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId),
    hasher: new Sha256Hasher(),
    benchmarks: createBundledBenchmarkRepository(),
    candidates: createBundledCandidateRepository(),
    prices: createBundledGpuPriceRepository(),
  }).execute(enterprise, { hardwareId: 'b200', settings: { workloadId: 'research' } })
  return valueOrThrow(applied).scenario
}
