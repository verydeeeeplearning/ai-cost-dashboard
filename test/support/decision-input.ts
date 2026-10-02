import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { DecisionDraft } from '@/application/scenario/decision-draft'
import { syntheticRelease, syntheticScenario } from './application'

/** 사용자가 모든 수요를 확인했지만 최초 기준은 아직 설정하지 않은 시험 초안이다. */
export function decisionDraft(overrides: Partial<DecisionDraft> = {}): DecisionDraft {
  const { schemaVersion, baselineSelection, ...input } = syntheticScenario()
  void schemaVersion
  void baselineSelection
  const release = syntheticRelease()
  return {
    ...input,
    baselineSelection: null,
    selection: {},
    workloads: input.workloads.map((row) => ({
      ...row,
      demand: Object.fromEntries(
        Object.entries(
          release.workloads.find((item) => item.id === row.workloadId)!.demandProfile,
        ).map(([key, value]) => [key, value.value.toString()]),
      ),
    })),
    ...overrides,
  }
}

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
