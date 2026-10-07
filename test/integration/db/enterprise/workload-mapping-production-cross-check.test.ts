import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  expectedMigrations,
  APPLIED_MIGRATIONS_QUERY,
  type AppliedMigrationRow,
} from '@/infrastructure/db/migrate'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import { createWorkloadMappingRoutes } from '@/infrastructure/http/routes/enterprise-workload-mapping-api'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleWorkloadMappingRepository } from '@/infrastructure/db/repositories/workload-mapping-repository'
import { DrizzleWorkloadSplitPolicyRepository } from '@/infrastructure/db/repositories/workload-split-policy-repository'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { workloadMappingHash } from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import type { WorkloadRegistration } from '@/domain/enterprise/workload-mapping'
import type {
  WorkloadBindingView,
  WorkloadSplitView,
} from '@/application/enterprise/dtos/workload-mapping'
import { createWorkloadMappingFixture } from '../../../support/enterprise-workload-mapping'
import { seedWorkloadMappingEvidence } from '../../../support/workload-mapping-evidence'
import { mappingSource } from '../../../support/workload-mapping-fixtures'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>
afterEach(async () => {
  vi.restoreAllMocks()
  await f?.database.close()
})
const passphrase = 'synthetic-local-mapping-cross-check-2026'

async function ready() {
  f = await createWorkloadMappingFixture()
  const evidence = await seedWorkloadMappingEvidence(f)
  const routes = createWorkloadMappingRoutes(f.deps)
  const source = await f.unitOfWork.readSnapshot((tx) =>
    tx.workloadMappings.readScenarioSource(f.scope, {
      projectId: f.project.id,
      scenarioRevisionId: f.saved.revision.id,
    }),
  )
  const mutate = (
    handler: 'register' | 'createSplitPolicy' | 'createBinding',
    path: string,
    fields: object,
  ) =>
    callRoute(
      routes[handler],
      f.request(`/api/organizations/${ORG_ID}/enterprise${path}`, 'POST', {
        dataMode: 'demo',
        fields,
      }),
      { organizationId: ORG_ID },
    )
  const registered = await mutate('register', '/project-workloads', {
    projectId: f.project.id,
    scenarioRevisionId: f.saved.revision.id,
    expectedScenarioHeadRevisionId: source!.scenarioHeadRevisionId!,
    expectedInputHash: source!.inputHash,
    templateWorkloadId: source!.templateWorkloadIds[0]!,
    quantity: mappingSource.quantity,
    assumptionReason: '합성 자료의 운영 저장 경로 교차검증',
  })
  expect(registered.status, JSON.stringify(registered.body)).toBe(201)
  const registration = registered.body as WorkloadRegistration
  const common = {
    projectId: registration.projectId,
    projectWorkloadId: registration.projectWorkloadId,
    scenarioRevisionId: registration.scenarioRevisionId,
    allocations: f.services.map((s, i) => ({
      serviceId: s.service.id,
      serviceRevisionId: s.revision.id,
      quantity: i === 0 ? '60' : '30',
      share: i === 0 ? '0.6' : '0.3',
    })),
    unallocatedQuantity: '10',
    unallocatedShare: '0.1',
    evidence: evidence.refs,
  }
  const split = await mutate('createSplitPolicy', '/workload-split-policies', {
    ...common,
    reason: '합성 분할 60/30/10',
  })
  expect(split.status, JSON.stringify(split.body)).toBe(201)
  const policy = split.body as WorkloadSplitView
  const bound = await mutate('createBinding', '/workload-bindings', {
    ...common,
    splitPolicyRevisionId: policy.revision.id,
  })
  expect(bound.status, JSON.stringify(bound.body)).toBe(201)
  return { registration, policy, binding: bound.body as WorkloadBindingView }
}

describe('실제 0034·운영 UoW·엄격 복원 교차검증', () => {
  it('135개 public table과 실제 0034 적용 해시·복합 FK·읽기 포트를 확인한다', async () => {
    f = await createWorkloadMappingFixture()
    expect(f.unitOfWork).toBeInstanceOf(DrizzleWorkloadMappingUnitOfWork)
    const applied = await f.database.client.query<AppliedMigrationRow>(APPLIED_MIGRATIONS_QUERY)
    const expected = expectedMigrations()
    expect(applied.rows.map((r) => ({ hash: r.hash, createdAt: Number(r.created_at) }))).toEqual(
      expected.map((r) => ({ hash: r.hash, createdAt: r.when })),
    )
    expect(expected.some((r) => r.tag === '0034_enterprise_workload_mapping')).toBe(true)
    const snapshot = JSON.parse(
      await readFile(`drizzle/meta/${expected.at(-1)!.tag.slice(0, 4)}_snapshot.json`, 'utf8'),
    ) as { tables: Record<string, { name: string; schema: string }> }
    const expectedTables = Object.values(snapshot.tables)
      .filter((t) => !t.schema || t.schema === 'public')
      .map((t) => t.name)
      .sort()
    const actualTables = (
      await f.database.client.query<{ table_name: string }>(
        "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name",
      )
    ).rows.map((r) => r.table_name)
    expect(expectedTables.length).toBeGreaterThanOrEqual(135)
    expect(actualTables).toEqual(expectedTables)
    const constraints = await f.database.client.query<{ definition: string }>(
      "select pg_get_constraintdef(oid) as definition from pg_constraint where conrelid='project_workload_registration_revisions'::regclass and confrelid='scenario_revisions'::regclass",
    )
    expect(constraints.rows.map((r) => r.definition)).toContain(
      'FOREIGN KEY (scenario_id, scenario_head_revision_id) REFERENCES scenario_revisions(scenario_id, id)',
    )
    await f.unitOfWork.readSnapshot(async (tx) => {
      expect(Object.keys(tx.workloadMappings)).toEqual([
        'readScenarioSource',
        'getRegistration',
        'getBinding',
        'validateEvidence',
      ])
      expect(Object.keys(tx.splitPolicies)).toEqual(['getById', 'getRevision', 'listRevisions'])
      expect('audit' in tx).toBe(false)
      expect('saveRevision' in tx.splitPolicies).toBe(false)
    })
  })
  it('HTTP 저장 등록·정책·binding·감사를 135table 암호화 백업의 실제 strict reader로 복원한다', async () => {
    const { registration, policy, binding } = await ready()
    const registrationRead = vi.spyOn(DrizzleWorkloadMappingRepository.prototype, 'getRegistration')
    const policyRead = vi.spyOn(DrizzleWorkloadSplitPolicyRepository.prototype, 'getRevision')
    const bindingRead = vi.spyOn(
      DrizzleBusinessServiceRepository.prototype,
      'getWorkloadBindingRevision',
    )
    const archive = await createPgliteBackup(f.database.client, passphrase)
    const payload = decryptBackup(archive, passphrase)
    const snapshot = await restoreBackup(archive, passphrase)
    expect(snapshot).toEqual(payload.snapshot)
    expect(snapshot.tables.filter((t) => t.schema === 'public').length).toBeGreaterThanOrEqual(135)
    const counts = Object.fromEntries(snapshot.tables.map((t) => [t.name, t.count]))
    expect(counts).toMatchObject({
      project_workload_registration_revisions: 1,
      workload_split_policies: 1,
      workload_split_policy_revisions: 1,
      workload_split_allocations: 2,
      service_workload_bindings: 1,
      service_workload_binding_revisions: 1,
      service_workload_allocations: 2,
    })
    expect(registrationRead).toHaveBeenCalledWith(
      f.scope,
      registration.projectWorkloadId,
      registration.scenarioRevisionId,
    )
    expect(policyRead).toHaveBeenCalledWith(f.scope, policy.revision.id)
    expect(bindingRead).toHaveBeenCalledWith(f.scope, binding.revision.id)
    const audits = await f.database.client.query<{ action: string }>(
      "select action from audit_events where action in ('enterprise.project_workload_registered','enterprise.workload_split_policy_revised','enterprise.workload_binding_revised') order by action",
    )
    expect(audits.rows).toHaveLength(3)
  })
  it.each(['registration', 'policy'] as const)(
    '전체 행 해시가 맞아도 %s payload의 미등록 필드를 엄격 복원이 거부한다',
    async (kind) => {
      const { registration, policy } = await ready()
      const table =
        kind === 'registration'
          ? 'project_workload_registration_revisions'
          : 'workload_split_policy_revisions'
      const original = kind === 'registration' ? registration : policy.revision
      const changed = { ...original, unregisteredField: 'synthetic-corruption-fixture' }
      const corrupt = { ...changed, payloadHash: workloadMappingHash(changed) }
      // 격리된 시험 DB에서만 정상 쓰기 보호를 잠시 내려 자기일치 손상 백업을 만든다.
      // 복원은 재암호화된 실제 dump와 정상 행/제약 snapshot을 모두 통과한 뒤 strict reader에서 실패해야 한다.
      await f.database.client.exec(`alter table ${table} disable trigger ${table}_immutable`)
      try {
        await f.database.client.query(
          `update ${table} set payload=$1::jsonb,payload_hash=$2 where id=$3`,
          [JSON.stringify(corrupt), corrupt.payloadHash, original.id],
        )
      } finally {
        await f.database.client.exec(`alter table ${table} enable trigger ${table}_immutable`)
      }
      const archive = await createPgliteBackup(f.database.client, passphrase)
      const reader =
        kind === 'registration'
          ? vi.spyOn(DrizzleWorkloadMappingRepository.prototype, 'getRegistration')
          : vi.spyOn(DrizzleWorkloadSplitPolicyRepository.prototype, 'getRevision')
      await expect(restoreBackup(archive, passphrase)).rejects.toMatchObject({
        code: 'INTEGRITY_VIOLATION',
      })
      expect(reader).toHaveBeenCalled()
    },
  )
})
