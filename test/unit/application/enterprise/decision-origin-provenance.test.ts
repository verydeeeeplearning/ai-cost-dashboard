import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  DecisionCandidateInputDto,
  DecisionCaseFieldsDto,
} from '@/application/enterprise/dtos/decisions'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { caseRevision, decisionScope, uid } from '../../domain/enterprise/decision-fixtures'

async function createWithOrigin(
  provenances: NonNullable<
    DecisionCandidateInputDto['serverResolvedOrigin']
  >['costLineProvenances'],
) {
  const actor = {
    kind: 'user' as const,
    userId: uid(101),
    verifiedEmail: null,
    memberships: [],
    platformRoles: [],
  }
  const saved: AlternativeRevision[] = []
  const insert = vi.fn(),
    append = vi.fn()
  const tx = {
    currentAccess: { requireReadAccess: async () => actor, requireWriteAccess: async () => actor },
    cases: {
      getById: async () => null,
      insert,
      saveRevision: async () => true,
      saveAlternative: async (_scope: unknown, value: AlternativeRevision) => {
        saved.push(value)
      },
    },
    evaluations: { getCurrentDecisionRecord: async () => null },
    audit: { append },
  } as unknown as EnterpriseTransactionalPorts
  const fields: DecisionCaseFieldsDto = {
    name: '원천 보존 초안',
    purpose: '원천의 자료 성격을 바꾸지 않습니다.',
    decisionType: 'operating_model',
    ownerRole: '운영 책임자',
    targets: [],
    period: caseRevision.period,
    currency: 'KRW',
    costBasis: 'period_cost',
    outcomeDefinitionRevisionId: null,
    requirementRevisionId: null,
    costBoundaryRevisionId: null,
    deadline: null,
    reviewPolicyRevisionId: null,
    constraints: [],
    baselineKey: null,
    candidates: [
      {
        key: 'draft',
        name: '등록 원천 대안',
        changeType: 'api',
        period: caseRevision.period,
        costCoverage: 'direct_only',
        missingCostFields: [],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'RESULT_UNCONFIRMED' },
        assumptions: [],
        evidence: [],
        components: [
          {
            target: null,
            execution: null,
            period: caseRevision.period,
            humanMinutes: null,
            costLines: [
              {
                economicEventKey: uid(701),
                sourceLineKey: 'registered-invoice-line',
                recognitionBasis: 'period_cost',
                period: caseRevision.period,
                inclusion: 'included',
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
              },
            ],
          },
        ],
        serverResolvedOrigin: {
          syntheticDependency: false,
          outcomeConfidence: null,
          costLineProvenances: provenances,
          economicEventIds: [[uid(701)]],
          appliedEffectRefs: [[]],
        },
      },
    ],
  }
  const unitOfWork = {
    writeSnapshot: async <T>(work: (ports: EnterpriseTransactionalPorts) => Promise<T>) => work(tx),
  } as EnterpriseUnitOfWork
  const decisions = new EnterpriseDecisions({
    unitOfWork,
    capabilities: enterpriseCapabilities({ decisions: true }),
    hasher: { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
    ids: { next: () => uid(702) },
  })
  const work = decisions.create(
    { actor, requestId: 'origin-unit', now: new Date('2026-10-13T00:00:00Z') },
    { scope: decisionScope, fields, logicalCommandId: uid(703) },
    tx,
  )
  return { work, saved, insert, append }
}
it.each([{ entries: [] }, { entries: [[]] }])(
  '등록 origin에서 비용 행 provenance가 없으면 저장·감사 전에 INTEGRITY로 거부합니다 ($entries)',
  async ({ entries }) => {
    const f = await createWithOrigin(entries)
    await expect(f.work).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.saved).toHaveLength(0)
    expect(f.insert).not.toHaveBeenCalled()
    expect(f.append).not.toHaveBeenCalled()
  },
)
it('확인된 provenance·경제 사건·숫자0은 같은 원천 그대로 보존합니다', async () => {
  const provenance = { sourceKind: 'organization_invoice' as const, syntheticDependency: false }
  const f = await createWithOrigin([[provenance]])
  await f.work
  expect(f.saved[0]!.components[0]!.costLines[0]!).toMatchObject({
    economicEventId: uid(701),
    provenance,
  })
  const cost = f.saved[0]!.components[0]!.costLines[0]!.cost
  if (cost.status !== 'calculated') throw new Error('확인된 원가 원값이 필요합니다.')
  expect(cost.value.amount.toString()).toBe('0')
  expect(f.append).toHaveBeenCalledOnce()
})
