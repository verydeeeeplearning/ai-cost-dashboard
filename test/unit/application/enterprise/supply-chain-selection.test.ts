import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { supplyChainExecutionEligibleIds } from '@/application/enterprise/supply-chain-selection'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

it('같은 대안에 공급 시나리오 둘이 붙으면 선택 사건에서 임의로 하나를 고르지 않습니다', async () => {
  const document = await createSupplyChainComparison(
    { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
    {
      contractVersion: 'token-supply-chain/1',
      caseRevision,
      alternatives: [makeAlternative(6), makeAlternative(8)],
      evidence: [],
      publicEvidence: [],
      observationCosts: [],
      registeredResults: [],
      capacity: null,
      contractCash: null,
    },
  )
  const capacity: SupplyChainComparisonDto['rows'][number]['capacity'][number] = {
    scenarioId: uid(301),
    sourceHash: 'a'.repeat(64),
    sourceRef: {
      scope: 'organization',
      organizationId: caseRevision.organizationId,
      dataMode: caseRevision.dataMode,
      dataType: 'synthetic_fixture',
      revisionId: uid(301),
      applicabilityRevisionId: uid(302),
    },
    costs: null,
    evaluation: {
      id: uid(6),
      mode: 'realtime',
      eligibility: 'eligible',
      executionEligible: true,
      sizing: {
        status: 'unknown',
        reasonCode: 'TEST_SCOPE',
        physicalChipsPerReplica: null,
        requiredReplicas: null,
        requiredPhysicalChips: null,
        provisionedPhysicalChips: null,
        billableHours: null,
      },
      allocation: {
        state: 'not_applicable',
        allocatedPhysicalChips: null,
        shortfallPhysicalChips: null,
      },
      deadline: { state: 'not_applicable', reasonCode: 'NOT_REQUIRED' },
      technicalTail: null,
      technicalTailState: 'not_applicable',
      recovery: { independence: 'not_established', commonFailureDomains: [] },
    },
  }
  const row: SupplyChainComparisonDto['rows'][number] = {
    ...document.rows[0]!,
    eligibility: 'eligible',
    executionEligible: true,
    checks: (['quality', 'slo', 'capability', 'policy'] as const).map((condition) => ({
      condition,
      state: 'pass',
      basis: 'synthetic',
      reason: '등록 조건 확인',
    })),
    requiredConstraints: [],
    capacity: [capacity],
  }
  expect(supplyChainExecutionEligibleIds({ ...document, rows: [row] })).toEqual([
    row.alternativeRevisionId,
  ])
  const ambiguous = {
    ...row,
    capacity: [
      capacity,
      {
        ...capacity,
        scenarioId: uid(303),
        evaluation: { ...capacity.evaluation, mode: 'batch' as const },
      },
    ],
  }
  expect(supplyChainExecutionEligibleIds({ ...document, rows: [ambiguous] })).toEqual([])
})
