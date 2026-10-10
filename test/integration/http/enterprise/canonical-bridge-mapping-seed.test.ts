import { randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import { WorkloadMappings } from '@/application/enterprise/use-cases/workload-mappings'
import { createWorkloadMappingRoutes } from '@/infrastructure/http/routes/enterprise-workload-mapping-api'
import type { WorkloadBindingView } from '@/application/enterprise/dtos/workload-mapping'
import { createWorkloadMappingFixture } from '../../../support/enterprise-workload-mapping'
import { seedCanonicalBridgeMapping } from '../../../support/enterprise-canonical-bridge-seed'
import { mappingSource } from '../../../support/workload-mapping-fixtures'
import { callRoute } from '../../../support/http'

let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>> | undefined
afterEach(async () => f?.database.close())

it('canonical UTC·단위·모집단 불일치를 거부하고 별도 동일 범위 seed의 고정 연결만 저장한다', async () => {
  f = await createWorkloadMappingFixture()
  const fixture = f,
    commands = new WorkloadMappings(fixture.deps),
    routes = createWorkloadMappingRoutes(fixture.deps),
    source = await fixture.unitOfWork.readSnapshot((tx) =>
      tx.workloadMappings.readScenarioSource(fixture.scope, {
        projectId: fixture.project.id,
        scenarioRevisionId: fixture.saved.revision.id,
      }),
    ),
    registration = await commands.register(fixture.context, {
      scope: fixture.scope,
      fields: {
        projectId: fixture.project.id,
        scenarioRevisionId: fixture.saved.revision.id,
        expectedScenarioHeadRevisionId: source!.scenarioHeadRevisionId!,
        expectedInputHash: source!.inputHash,
        templateWorkloadId: source!.templateWorkloadIds[0]!,
        quantity: mappingSource.quantity,
        assumptionReason: 'canonical 합성 계획량 100건 등록',
      },
    }),
    base = `/api/organizations/${fixture.scope.organizationId}/enterprise`
  async function seed(quantity = registration.quantity) {
    return seedCanonicalBridgeMapping({
      unitOfWork: fixture.unitOfWork,
      context: fixture.context,
      scope: fixture.scope,
      quantity,
    })
  }
  function fields(target: Awaited<ReturnType<typeof seed>>) {
    return {
      projectId: registration.projectId,
      projectWorkloadId: registration.projectWorkloadId,
      scenarioRevisionId: registration.scenarioRevisionId,
      allocations: [
        {
          serviceId: target.serviceId,
          serviceRevisionId: target.serviceRevisionId,
          quantity: registration.quantity.value,
          share: '1',
        },
      ],
      unallocatedQuantity: '0',
      unallocatedShare: '0',
      splitPolicyRevisionId: null,
      evidence: target.evidence,
    }
  }
  function post(target: Awaited<ReturnType<typeof seed>>, key = randomUUID()) {
    return callRoute(
      routes.createBinding,
      fixture.request(
        `${base}/workload-bindings`,
        'POST',
        { dataMode: 'demo', fields: fields(target) },
        key,
      ),
      { organizationId: fixture.scope.organizationId },
    )
  }
  for (const quantity of [
    { ...registration.quantity, period: { ...registration.quantity.period, timeZone: 'UTC' } },
    { ...registration.quantity, unit: 'item' as const },
    { ...registration.quantity, populationId: 'different-synthetic-cohort' },
  ]) {
    const response = await post(await seed(quantity))
    expect(response.status, JSON.stringify(response.body)).toBe(422)
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' })
  }
  const target = await seed(),
    key = randomUUID(),
    created = await post(target, key)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const binding = created.body as WorkloadBindingView
  expect(binding.revision.sourceQuantity).toEqual(registration.quantity)
  expect(binding.revision.allocations).toEqual(
    fields(target).allocations.map((allocation) => ({ ...fixture.scope, ...allocation })),
  )
  expect(binding.quantityBasis).toBe('declared_assumption')
  expect(binding.syntheticDependency).toBe(true)
  expect(target.evidenceRevision.obtainedBy).toBe('estimated')
  expect(target.service.effectivePeriod).toEqual(registration.quantity.period)
  const replay = await post(target, key)
  expect(replay.status).toBe(201)
  expect(replay.body).toEqual(created.body)
  const listed = await commands.listBindings(
    fixture.context,
    fixture.scope,
    registration.projectWorkloadId,
    registration.scenarioRevisionId,
  )
  expect(listed).toHaveLength(1)
  expect(listed[0]).toEqual(binding)
})
