import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { scopedReleaseOf } from '@/application/scenario/workload-set'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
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
