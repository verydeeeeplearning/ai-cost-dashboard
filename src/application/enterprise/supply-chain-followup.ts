import {
  evaluateSupplyChainFollowup,
  projectUnobservedSupplyChainFollowup,
  type SupplyChainFollowupInput,
} from '@/domain/enterprise/supply-chain-followup'
import { assertEnterpriseUuid, assertSameEnterpriseScope } from '@/domain/enterprise/context'
import { assertWorkloadHash } from '@/domain/enterprise/workload-result-binding'
import { InvalidInputError } from '@/domain/errors/domain-error'
import type { StoredSupplyChainEvaluation } from './dtos/supply-chain-evaluation'
import type { SupplyChainFollowupDto } from './dtos/supply-chain-followup'

export interface SupplyChainFollowupMappingInput {
  readonly expectedEvaluation: StoredSupplyChainEvaluation
  readonly alternativeRevisionId: string
  readonly observation: Omit<SupplyChainFollowupInput, 'expected'> | null
}
/** 현재 권리와 정정 개정의 저장은 기존 read/source-reader 유스케이스가 담당합니다. */
export function createSupplyChainFollowup(
  input: SupplyChainFollowupMappingInput,
): SupplyChainFollowupDto {
  const stored = input.expectedEvaluation
  const original = input.observation?.followup.originalPlan
  const document = stored.document
  const draft = document.inputManifest.input
  for (const id of [stored.id, stored.caseRevisionId, input.alternativeRevisionId])
    assertEnterpriseUuid(id)
  assertWorkloadHash(document.fingerprint, 'fingerprint')
  for (const source of [
    document.result.context,
    draft,
    draft.canonicalInput.caseRevision,
    ...(input.observation ? [input.observation.followup.basis] : []),
  ])
    assertSameEnterpriseScope(stored, source)
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  if (
    document.format !== 'ai-cost-dashboard/token-supply-chain-evaluation' ||
    document.version !== 1 ||
    (original &&
      (!same(original.evaluationRunId, stored.id) ||
        original.fingerprint !== document.fingerprint ||
        !same(original.caseRevisionId, stored.caseRevisionId) ||
        !same(original.alternativeRevisionId, input.alternativeRevisionId))) ||
    !same(draft.caseRevisionId, stored.caseRevisionId) ||
    !same(document.result.context.caseRevisionId, stored.caseRevisionId)
  )
    throw new InvalidInputError(
      'expectedEvaluation',
      '같은 고정 평가·안건·대안의 예상값을 참조해야 합니다.',
    )
  const rows = document.result.rows.filter((row) =>
    same(row.alternativeRevisionId, input.alternativeRevisionId),
  )
  const alternatives = draft.canonicalInput.alternatives.filter((row) =>
    same(row.id, input.alternativeRevisionId),
  )
  const registered = draft.canonicalInput.registeredResults.filter((row) =>
    same(row.alternativeRevisionId, input.alternativeRevisionId),
  )
  const costs = draft.canonicalInput.observationCosts.filter((row) =>
    same(row.alternativeRevisionId, input.alternativeRevisionId),
  )
  if (rows.length !== 1 || alternatives.length !== 1 || registered.length > 1 || costs.length > 1)
    throw new InvalidInputError(
      'alternativeRevisionId',
      '중복 없는 고정 대안과 등록 결과·원가 packet이 필요합니다.',
    )
  const expected = { result: registered[0]?.packet ?? null, providedCosts: costs[0]?.value ?? null }
  const result = input.observation
    ? evaluateSupplyChainFollowup({ ...input.observation, expected })
    : projectUnobservedSupplyChainFollowup(
        expected,
        document.result.syntheticDependency || stored.dataMode === 'demo',
      )
  return structuredClone({
    format: 'ai-cost-dashboard/token-supply-chain-followup-view',
    version: 1,
    expectedEvaluation: stored,
    alternativeRevisionId: input.alternativeRevisionId,
    result,
    requiresCurrentAccessCheck: true,
  } satisfies SupplyChainFollowupDto)
}
