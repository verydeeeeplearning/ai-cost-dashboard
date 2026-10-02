import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { syntheticScenario } from './application'

/** 형식 6의 저장 경계를 검증할 입력이다. 가격·성능의 실제 조회는 별도 유스케이스가 검사한다. */
export function decisionInput(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  const base = syntheticScenario()
  return {
    ...base,
    schemaVersion: 6,
    apiOptions: [{ id: 'api-alpha', modelId: 'alpha', sourceOptionId: 'api-balanced' }],
    adoptedImprovements: {
      contextReduction: { enabled: true, workloadIds: ['chat', 'analysis'], reduction: '0.2' },
    },
    references: {
      publicReleaseId: base.releaseId,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-02',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      modelPerformanceSelections: [
        {
          modelId: 'alpha',
          modelRevisionId: 'model-revision-alpha',
          snapshotId: 'epoch-fixed',
          snapshotHash: 'a'.repeat(64),
          metricIds: ['eci', 'gpqa_diamond'],
        },
      ],
    },
    ...overrides,
  }
}
