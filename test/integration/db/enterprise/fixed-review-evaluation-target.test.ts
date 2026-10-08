import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import {
  createReviewMutationFixture,
  mutationRows,
} from '../../../support/enterprise-evidence-mutation-full-oracle'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'

describe('재검토 고정 평가 대상의 실제 DB 범위·현재 권리', () => {
  it('같은 서비스의 고정 decision evaluation을 두 target 종류로 읽고 신호를 자동 생성하지 않는다', async () => {
    const f = await createReviewMutationFixture()
    try {
      const uow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
      const before = await mutationRows(f.database, [
        'enterprise_decision_evaluations',
        'observation_entities',
        'observation_revisions',
        'audit_events',
      ])
      await uow.readSnapshot(async (tx) => {
        for (const kind of ['target_revision', 'evaluation_run'] as const)
          await tx.observationReferences.require(
            f.scope,
            f.service.service.id,
            kind,
            f.evaluation.id,
            f.context,
            'read',
          )
        expect(
          await tx.observationReferences.reviewData!(
            f.context,
            f.scope,
            f.service.service.id,
            f.evaluation.id,
            { kind: 'manual' },
          ),
        ).toEqual({})
      })
      expect(
        (
          await mutationRows(f.database, [
            'enterprise_decision_evaluations',
            'observation_entities',
            'observation_revisions',
            'audit_events',
          ])
        ).hash,
      ).toBe(before.hash)
    } finally {
      await f.database.close()
    }
  }, 60_000)

  it('타 조직·자료 모드·같은 조직의 다른 서비스에는 고정 평가 존재를 공개하지 않는다', async () => {
    const f = await createReviewMutationFixture()
    try {
      const otherId = randomUUID()
      await f.writeUnitOfWork.writeSnapshot((tx) =>
        tx.services.insert({
          ...f.service.service,
          id: otherId,
          currentRevisionId: null,
          generation: 0,
        }),
      )
      const uow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
      for (const request of [
        { scope: { ...f.scope, organizationId: randomUUID() }, serviceId: f.service.service.id },
        { scope: { ...f.scope, dataMode: 'customer' as const }, serviceId: f.service.service.id },
        { scope: f.scope, serviceId: otherId },
      ])
        await expect(
          uow.readSnapshot((tx) =>
            tx.observationReferences.require(
              request.scope,
              request.serviceId,
              'target_revision',
              f.evaluation.id,
              f.context,
              'read',
            ),
          ),
        ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    } finally {
      await f.database.close()
    }
  }, 60_000)

  it('처리만 회수하면 과거 대상 조회는 유지하되 새 조건의 source 처리는 거부한다', async () => {
    const f = await createReviewMutationFixture()
    try {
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
      const uow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
      for (const targetId of [
        f.evaluation.id,
        f.decision.revision.id,
        f.decision.alternatives[0]!.id,
      ]) {
        await uow.readSnapshot((tx) =>
          tx.observationReferences.require(
            f.scope,
            f.service.service.id,
            'target_revision',
            targetId,
            f.context,
            'read',
          ),
        )
        await expect(
          uow.writeSnapshot((tx) =>
            tx.observationReferences.require(
              f.scope,
              f.service.service.id,
              'target_revision',
              targetId,
              f.context,
              'process',
            ),
          ),
        ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      }
      await expect(
        uow.writeSnapshot((tx) =>
          tx.observationReferences.require(
            f.scope,
            f.service.service.id,
            'target_revision',
            f.evaluation.id,
            f.context,
            'process',
          ),
        ),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    } finally {
      await f.database.close()
    }
  }, 60_000)

  it('현재 read 권리를 회수하면 과거 target 조회도 거부하며 고정 문서 bytes는 유지한다', async () => {
    const f = await createReviewMutationFixture()
    try {
      const before = await mutationRows(f.database, [
        'enterprise_decision_evaluations',
        'observation_entities',
        'observation_revisions',
        'audit_events',
      ])
      await f.revokeRights()
      const uow = new DrizzleEnterpriseObservationUnitOfWork(f.database.db)
      await expect(
        uow.readSnapshot((tx) =>
          tx.observationReferences.require(
            f.scope,
            f.service.service.id,
            'target_revision',
            f.evaluation.id,
            f.context,
            'read',
          ),
        ),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      expect(
        (
          await mutationRows(f.database, [
            'enterprise_decision_evaluations',
            'observation_entities',
            'observation_revisions',
            'audit_events',
          ])
        ).hash,
      ).toBe(before.hash)
    } finally {
      await f.database.close()
    }
  }, 60_000)
})
