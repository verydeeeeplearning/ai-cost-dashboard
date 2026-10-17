import { beforeAll, afterAll, expect, it } from 'vitest'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { PresentationCaseBinding } from '@/application/enterprise/dtos/presentation-cases'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'
import { ExistingPresentationTargetReader } from '@/infrastructure/enterprise/presentation-case-target-reader'
import {
  preparePresentationSeed,
  type PresentationPreparationStep,
} from '@/infrastructure/enterprise/presentation-seed-coordinator'
import { seedPresentationResourceCases } from '@/infrastructure/enterprise/presentation-resource-seed'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import {
  enterpriseTestArtifactDirectory,
  writeEnterpriseTestEvidence,
} from '../../../support/enterprise-test-storage'

let f: Awaited<ReturnType<typeof createPresentationFixture>>
beforeAll(async () => {
  f = await createPresentationFixture()
})
afterAll(async () => {
  await f?.database.close()
})

it('실제 자원·계약 API를 순서대로 준비하고 실패 뒤 완료 단계를 재실행하지 않습니다', async () => {
  const root = enterpriseTestArtifactDirectory('native-seed-coordinator')
  const catalog = new FilePresentationCaseCatalog(root)
  const unused = async (): Promise<never> => {
    throw new Error('이 시험의 대상이 아닙니다.')
  }
  const reader = new ExistingPresentationTargetReader({
    services: new BusinessServices(f.deps),
    investments: new EnterpriseInvestments(f.deps),
    decisions: { read: unused },
    observations: { read: unused, readMeasurement: unused },
  })
  const context = {
    actor: await f.deps.currentActor.current(),
    requestId: 'native-coordinator',
    now: new Date(f.dataset.referenceAt),
  }
  const deps = {
    catalog,
    now: () => f.dataset.referenceAt,
    verify: async (binding: PresentationCaseBinding) => {
      const actual = await reader.read(
        context,
        {
          organizationId: f.input.organizationId,
          dataMode: f.input.dataMode,
        },
        binding.target,
      )
      expect(actual.organizationId).toBe(f.input.organizationId)
      expect(actual.dataMode).toBe('demo')
      expect(actual.entityId).toBe(binding.target.entityId)
      expect(actual.revisionId).toBe(binding.target.revisionId)
    },
  }
  let resourceCalls = 0,
    contractCalls = 0
  const steps: PresentationPreparationStep[] = [
    {
      id: 'resources',
      inputHash: 'd'.repeat(64),
      caseKeys: f.dataset.cases.filter((c) => c.family === 'D').map((c) => c.key),
      execute: async () => {
        resourceCalls++
        const rows = await seedPresentationResourceCases(f.deps, f.evidenceDeps, f.input)
        if (resourceCalls === 1) throw new Error('자원 저장 뒤 진행 기록 전 중단')
        return rows.map((row) => ({
          catalogKey: row.catalogKey,
          serviceId: row.serviceId,
          period: row.period,
          target: {
            kind: 'resource' as const,
            entityId: row.pool.identity.id,
            revisionId: row.pool.revision.id,
          },
        }))
      },
    },
    {
      id: 'contracts',
      inputHash: 'e'.repeat(64),
      caseKeys: f.dataset.cases.filter((c) => c.family === 'E').map((c) => c.key),
      execute: async () => {
        contractCalls++
        if (contractCalls === 1) throw new Error('계약 단계 시작 전 중단')
        const rows = await seedPresentationContractCases(f.deps, f.evidenceDeps, f.input)
        return rows.map((row) => ({
          catalogKey: row.catalogKey,
          serviceId: row.serviceId,
          period: row.period,
          target: {
            kind: 'contract' as const,
            entityId: row.contracts[0]!.identity.id,
            revisionId: row.contracts[0]!.revision.id,
          },
        }))
      },
    },
  ]
  const counts = () =>
    f.database.client.query(
      'select (select count(*)::int from enterprise_resource_pools) pools,' +
        '(select count(*)::int from enterprise_commercial_contracts) contracts,' +
        '(select count(*)::int from audit_events) audits',
    )
  await expect(preparePresentationSeed(deps, f.input, steps)).rejects.toThrow(
    '자원 저장 뒤 진행 기록 전 중단',
  )
  const interrupted = await catalog.inspect(f.input)
  expect(interrupted?.receipt.state).toBe('failed')
  expect(interrupted?.receipt.bindings).toHaveLength(0)
  const afterResourceWrite = (await counts()).rows
  expect(afterResourceWrite[0]).toMatchObject({ pools: 6, contracts: 0 })
  await expect(preparePresentationSeed(deps, f.input, steps)).rejects.toThrow(
    '계약 단계 시작 전 중단',
  )
  const afterReplay = (await counts()).rows
  expect(afterReplay).toEqual(afterResourceWrite)
  const failed = await catalog.inspect(f.input)
  expect(failed?.receipt.state).toBe('failed')
  expect(failed?.receipt.bindings).toHaveLength(6)
  const reopened = new FilePresentationCaseCatalog(root)
  const resumed = await preparePresentationSeed({ ...deps, catalog: reopened }, f.input, steps)
  expect(resumed.receipt.state).toBe('preparing')
  expect(resumed.receipt.bindings).toHaveLength(12)
  expect(resourceCalls).toBe(2)
  expect(contractCalls).toBe(2)
  const before = (await counts()).rows
  const again = await preparePresentationSeed({ ...deps, catalog: reopened }, f.input, steps)
  expect(again).toEqual(resumed)
  expect((await counts()).rows).toEqual(before)
  expect(resourceCalls).toBe(2)
  expect(contractCalls).toBe(2)
  const evidence = await writeEnterpriseTestEvidence(
    'presentation-seed-coordinator',
    JSON.stringify(
      {
        scope:
          'Original resource/contract API factories + native memory PGlite + actual durable file receipt. Not whole-sixty preparation or process crash/restart.',
        afterResourceWrite,
        afterReplay,
        finalCounts: before,
        interruptedGeneration: interrupted?.generation,
        failedGeneration: failed?.generation,
        resumedGeneration: resumed.generation,
        repeatedGeneration: again.generation,
        resourceCalls,
        contractCalls,
        state: resumed.receipt.state,
        targets: resumed.receipt.bindings,
      },
      null,
      2,
    ),
  )
  console.log('PRESENTATION_COORDINATOR_EVIDENCE ' + evidence)
})
