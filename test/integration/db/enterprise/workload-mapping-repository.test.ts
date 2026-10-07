import { randomUUID } from 'node:crypto'
import { afterEach, describe, it, expect } from 'vitest'
import { createWorkloadMappingFixture } from '../../../support/enterprise-workload-mapping'
import { mappingSource } from '../../../support/workload-mapping-fixtures'
import { workloadMappingHash } from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import { computeServiceWorkloadBindingHash } from '@/infrastructure/persistence/business-service-schema'
import { DrizzleWorkloadSplitPolicyRepository } from '@/infrastructure/db/repositories/workload-split-policy-repository'
import type {
  WorkloadRegistration,
  WorkloadSplitPolicyRevision,
} from '@/domain/enterprise/workload-mapping'
let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>> | undefined
afterEach(async () => {
  await f?.database.close()
  f = undefined
})
const fixed = <T extends { payloadHash: string }>(r: T): T => ({
  ...r,
  payloadHash: workloadMappingHash(r),
})
describe('typed mapping store / isolated PGlite', () => {
  it('registers a fixed UUID source, typed 60/30 split and 10 unallocated; binding reuses fixed policy', async () => {
    f = await createWorkloadMappingFixture()
    const t = f,
      workloadId = randomUUID(),
      now = t.context.now.toISOString(),
      meta = {
        id: randomUUID(),
        entityId: workloadId,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: t.context.actor.kind === 'user' ? t.context.actor.userId : '',
      }
    const src = await t.unitOfWork.readSnapshot((tx) =>
      tx.workloadMappings.readScenarioSource(t.scope, {
        projectId: t.project.id,
        scenarioRevisionId: t.saved.revision.id,
      }),
    )
    expect(src).not.toBeNull()
    const source = {
      ...t.scope,
      projectId: t.project.id,
      projectWorkloadId: workloadId,
      scenarioRevisionId: t.saved.revision.id,
      templateWorkloadId: src!.templateWorkloadIds[0]!,
      quantity: mappingSource.quantity,
    }
    const registration: WorkloadRegistration = fixed({
      ...source,
      ...meta,
      scenarioId: src!.scenarioId,
      scenarioHeadRevisionId: src!.scenarioHeadRevisionId!,
      sourceInputHash: src!.inputHash,
      quantityBasis: 'declared_assumption',
      assumptionReason: '합성 고객 문의 가정',
      syntheticDependency: true,
    })
    await t.unitOfWork.writeSnapshot(async (tx) => {
      await tx.services.registerProjectWorkload(source)
      await tx.workloadMappings.saveRegistration(registration)
    })
    const policyId = randomUUID(),
      bindingId = randomUUID(),
      identity = {
        ...t.scope,
        id: policyId,
        projectId: source.projectId,
        projectWorkloadId: workloadId,
        scenarioRevisionId: source.scenarioRevisionId,
        currentRevisionId: null,
        generation: 0,
        createdBy: meta.createdBy,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      }
    const allocations = t.services.map((s, i) => ({
        ...t.scope,
        serviceId: s.service.id,
        serviceRevisionId: s.revision.id,
        quantity: i === 0 ? '60' : '30',
        share: i === 0 ? '0.6' : '0.3',
      })),
      evidence = [
        {
          scope: 'public' as const,
          dataType: 'user_assumption' as const,
          revisionId: 'declared-fixture',
          applicabilityRevisionId: 'declared-fixture',
        },
      ]
    const { quantity: sourceQuantity, ...sourceFields } = source
    const policy: WorkloadSplitPolicyRevision = fixed({
      ...sourceFields,
      ...meta,
      id: randomUUID(),
      entityId: policyId,
      sourceQuantity,
      allocations,
      splitPolicyRevisionId: null,
      unallocatedQuantity: '10',
      unallocatedShare: '0.1',
      evidence,
      kind: 'workload_split_policy',
      reason: '합성 보존식 확인',
    })
    await t.unitOfWork.writeSnapshot(async (tx) => {
      await tx.splitPolicies.insert(identity)
      expect(
        await tx.splitPolicies.saveRevision(t.scope, {
          revision: policy,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await tx.services.insertWorkloadBinding({ ...identity, id: bindingId })
      const { kind, reason, ...base } = policy
      void kind
      void reason
      const r = { ...base, id: randomUUID(), entityId: bindingId, splitPolicyRevisionId: policy.id }
      expect(
        await tx.services.saveWorkloadBinding(t.scope, {
          revision: { ...r, payloadHash: computeServiceWorkloadBindingHash(r) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    expect(
      await t.unitOfWork.readSnapshot((tx) =>
        tx.workloadMappings.getRegistration(t.scope, workloadId, source.scenarioRevisionId),
      ),
    ).toEqual(registration)
    const stored = await t.unitOfWork.readSnapshot((tx) =>
      tx.splitPolicies.getRevision(t.scope, policy.id),
    )
    expect(stored).toEqual(policy)
    expect(
      (
        await t.unitOfWork.readSnapshot((tx) =>
          tx.services.getWorkloadBindings(t.scope, workloadId, source.scenarioRevisionId),
        )
      )[0]?.splitPolicyRevisionId,
    ).toBe(policy.id)
    expect(
      await t.unitOfWork.writeSnapshot((tx) =>
        tx.splitPolicies.saveRevision(t.scope, {
          revision: policy,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(false)
    await expect(
      t.database.client.query(
        'update workload_split_policy_revisions set payload_hash=$1 where id=$2',
        ['a'.repeat(64), policy.id],
      ),
    ).rejects.toThrow(/immutable/i)
    await expect(
      t.database.client.exec('truncate workload_split_policy_revisions cascade'),
    ).rejects.toThrow(/immutable/i)
    await expect(
      new DrizzleWorkloadSplitPolicyRepository(t.database.db).insert(identity),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('read Pick exposes no writes and source original JSON/hash stays unchanged', async () => {
    const queries: string[] = []
    f = await createWorkloadMappingFixture((q) => queries.push(q))
    const t = f
    queries.length = 0
    const before = await t.database.client.query(
      'select input,input_hash from scenario_revisions where id=$1',
      [t.saved.revision.id],
    )
    await t.unitOfWork.readSnapshot(async (tx) => {
      expect(Object.keys(tx.splitPolicies)).toEqual(['getById', 'getRevision', 'listRevisions'])
      expect('saveRegistration' in tx.workloadMappings).toBe(false)
      expect(
        await tx.workloadMappings.readScenarioSource(t.scope, {
          projectId: t.project.id,
          scenarioRevisionId: t.saved.revision.id,
        }),
      ).not.toBeNull()
    })
    const after = await t.database.client.query(
      'select input,input_hash from scenario_revisions where id=$1',
      [t.saved.revision.id],
    )
    expect(after.rows).toEqual(before.rows)
    expect(
      queries.filter((q) => /^(insert|update|delete|truncate|create|alter)\b/i.test(q.trim())),
    ).toEqual([])
  })
})
