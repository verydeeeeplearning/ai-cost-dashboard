import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { requireEvidenceReferenceAccess } from '@/application/enterprise/evidence-reference-access'
import {
  createReviewMutationFixture,
  mutationRows,
} from '../../../support/enterprise-evidence-mutation-full-oracle'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'

const capabilities = enterpriseCapabilities({
  decisions: true,
  decision_evaluations: true,
  portfolios: true,
})
const deps = (
  f: Awaited<ReturnType<typeof createReviewMutationFixture>>,
  unitOfWork: EnterpriseUnitOfWork = f.writeUnitOfWork,
) => ({ unitOfWork, hasher: f.deps.hasher, ids: f.deps.ids, capabilities })
async function revokeProcessing(f: Awaited<ReturnType<typeof createReviewMutationFixture>>) {
  await f.writeUnitOfWork.writeSnapshot((tx) =>
    tx.evidence.saveRightsRevision(f.evidenceContext, {
      revision: fixedEvidenceRevision({
        ...f.rights,
        id: randomUUID(),
        parentRevisionId: f.rights.id,
        revisionNo: 2,
        permissions: {
          ...f.rights.permissions,
          process: 'denied' as const,
          internal_report: 'denied' as const,
        },
      }),
      expectedRevisionId: f.rights.id,
      expectedGeneration: 1,
    }),
  )
}

describe('결정의 고정 근거와 현재 처리·과거 열람 권리', () => {
  it('처리 회수 후 과거 문서는 불변이며 열람 가능하지만 새 preview는 차단한다', async () => {
    const f = await createReviewMutationFixture()
    try {
      const decisions = new EnterpriseDecisions(deps(f))
      const before = await mutationRows(f.database, [
        'enterprise_decision_evaluations',
        'enterprise_decision_case_revisions',
        'audit_events',
      ])
      await revokeProcessing(f)
      const fixed = await decisions.readEvaluation(f.context, {
        scope: f.scope,
        caseId: f.decision.decisionCase.id,
        evaluationRunId: f.evaluation.id,
      })
      expect(fixed.document).toEqual(f.evaluation.document)
      await expect(
        decisions.preview(f.context, {
          scope: f.scope,
          caseId: f.decision.decisionCase.id,
          expectedCaseRevisionId: f.decision.revision.id,
        }),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      expect(
        (
          await mutationRows(f.database, [
            'enterprise_decision_evaluations',
            'enterprise_decision_case_revisions',
            'audit_events',
          ])
        ).hash,
      ).toBe(before.hash)
    } finally {
      await f.database.close()
    }
  }, 60_000)

  for (const kind of ['decision', 'portfolio'] as const) {
    it(
      kind + ' preview 계산과 반환 사이의 권리 회수를 새 snapshot으로 확인한다',
      async () => {
        const f = await createReviewMutationFixture()
        try {
          let reads = 0
          const original = f.writeUnitOfWork
          const guarded: EnterpriseUnitOfWork = {
            run: (work) => original.run(work),
            writeSnapshot: (work) => original.writeSnapshot(work),
            readSnapshot: async (work) => {
              if (++reads === 2) await f.revokeRights()
              return original.readSnapshot(work)
            },
          }
          const before = await mutationRows(f.database, [
            'enterprise_decision_evaluations',
            'enterprise_portfolio_evaluations',
            'audit_events',
          ])
          const promise =
            kind === 'decision'
              ? new EnterpriseDecisions(deps(f, guarded)).preview(f.context, {
                  scope: f.scope,
                  caseId: f.decision.decisionCase.id,
                  expectedCaseRevisionId: f.decision.revision.id,
                })
              : new EnterpriseInvestments(deps(f, guarded)).preview(f.context, {
                  scope: f.scope,
                  portfolioId: f.portfolio.identity.id,
                  revisionId: f.portfolio.revision.id,
                })
          await expect(promise).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
          expect(reads).toBe(2)
          expect(
            (
              await mutationRows(f.database, [
                'enterprise_decision_evaluations',
                'enterprise_portfolio_evaluations',
                'audit_events',
              ])
            ).hash,
          ).toBe(before.hash)
        } finally {
          await f.database.close()
        }
      },
      60_000,
    )
  }

  it('철회한 source는 과거 열람 권리를 유지해도 새 처리에 사용하지 못한다', async () => {
    const f = await createReviewMutationFixture()
    try {
      await f.writeUnitOfWork.writeSnapshot((tx) =>
        tx.evidence.saveSourceState(f.evidenceContext, {
          revision: fixedEvidenceRevision({
            ...f.state,
            id: randomUUID(),
            parentRevisionId: f.state.id,
            revisionNo: 2,
            state: 'withdrawn' as const,
            reasonCode: 'SYNTHETIC_WITHDRAWAL',
          }),
          expectedRevisionId: f.state.id,
          expectedGeneration: 1,
        }),
      )
      const decisions = new EnterpriseDecisions(deps(f))
      expect(
        (
          await decisions.readEvaluation(f.context, {
            scope: f.scope,
            caseId: f.decision.decisionCase.id,
            evaluationRunId: f.evaluation.id,
          })
        ).document,
      ).toEqual(f.evaluation.document)
      await expect(
        decisions.preview(f.context, {
          scope: f.scope,
          caseId: f.decision.decisionCase.id,
          expectedCaseRevisionId: f.decision.revision.id,
        }),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    } finally {
      await f.database.close()
    }
  }, 60_000)

  it('같은 조직의 다른 고정 대상에 붙인 applicability와 자료 유형 위조를 거부한다', async () => {
    const f = await createReviewMutationFixture()
    try {
      const ref = {
        ...f.scope,
        scope: 'organization' as const,
        dataType: f.source.sourceKind,
        revisionId: f.evidence.id,
        applicabilityRevisionId: f.applicability.id,
      }
      await expect(
        f.writeUnitOfWork.readSnapshot((tx) =>
          requireEvidenceReferenceAccess(
            tx,
            f.context,
            f.scope,
            [ref],
            [
              {
                type: 'business_service',
                entityId: randomUUID(),
                revisionId: f.service.revision.id,
              },
            ],
            'process',
          ),
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        f.writeUnitOfWork.readSnapshot((tx) =>
          requireEvidenceReferenceAccess(
            tx,
            f.context,
            f.scope,
            [{ ...ref, dataType: 'telemetry' }],
            [f.applicability.target],
            'process',
          ),
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    } finally {
      await f.database.close()
    }
  }, 60_000)
})
