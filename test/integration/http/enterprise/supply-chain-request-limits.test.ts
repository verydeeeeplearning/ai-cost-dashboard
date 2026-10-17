import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRegisteredSupplyChainScenario } from '@/application/enterprise/registered-supply-chain-scenario-capture'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import { registerSupplyChainScenarioFixture } from '../../../support/registered-supply-chain-scenario-fixture'
import {
  createSupplyChainPersistenceFixture,
  completeSupplyChainPersistenceJob,
} from '../../../support/supply-chain-persistence-fixture'
import { callRoute } from '../../../support/http'

describe('공급망 HTTP의 실제 요청 상한과 저장 경계', () => {
  let f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>> | undefined
  afterEach(async () => {
    await f?.close()
  })

  it('등록된 16개는 빠짐없이 접수하고 17개·4001 UTF-8 bytes는 쓰기 없이 거부하며 N06/N07의 4000 bytes를 허용합니다', async () => {
    f = await createSupplyChainPersistenceFixture()
    const fixture = f
    const setup = fixture.fixture.qualitySetup
    const actor = fixture.fixture.context.actor
    if (
      actor.kind !== 'user' ||
      (setup.definition.unit !== 'item' && setup.definition.unit !== 'request')
    )
      throw new Error('등록 fixture의 작성자와 모집단 단위가 필요합니다.')
    const probeUnit = setup.definition.unit
    const declaration = parseRegisteredSupplyChainScenario(
      JSON.parse(new TextDecoder().decode(fixture.registered.bytes)),
    )
    const scenarioIds = [fixture.registered.scenarioId]
    await fixture.deps.unitOfWork.writeSnapshot(async (tx) => {
      for (let index = 0; index < 16; index++) {
        const registered = await registerSupplyChainScenarioFixture({
          repository: tx.evidence,
          hasher: fixture.deps.hasher,
          scope: fixture.scope,
          nextId: randomUUID,
          scenarioId: randomUUID(),
          declaration: { ...declaration, applicabilityRevisionId: randomUUID() },
          serviceId: setup.service.service.id,
          serviceRevisionId: setup.service.revision.id,
          actorId: actor.userId,
          at: fixture.fixture.context.now.toISOString(),
          observedProbe: false,
          probeUnit,
        })
        scenarioIds.push(registered.scenarioId)
      }
    })
    const counts = async () =>
      (
        await fixture.fixture.f.database.client.query(
          'select (select count(*) from enterprise_workflow_revisions) as revisions, (select count(*) from enterprise_decision_evaluations) as evaluations, (select count(*) from audit_events) as audits, (select count(*) from idempotency_keys) as commands',
        )
      ).rows
    const request = (suffix: string, body: unknown, size: number) => {
      const seed = fixture.fixture.f.request(
        `${fixture.base}/${suffix}`,
        'POST',
        body,
        randomUUID(),
      )
      const text = JSON.stringify(body)
      const bytes = new TextEncoder().encode(text).byteLength
      if (bytes > size) throw new Error('시험 본문이 선택한 경계보다 큽니다.')
      const headers = new Headers(seed.headers)
      headers.delete('content-length')
      const raw = text + ' '.repeat(size - bytes)
      expect(new TextEncoder().encode(raw).byteLength).toBe(size)
      return new Request(seed.url, { method: 'POST', headers, body: raw })
    }
    const initial = await counts()
    const overScenarios = await callRoute(
      fixture.api.routes.supplyChainAnalyses,
      fixture.fixture.f.request(
        `${fixture.base}/supply-chain-analyses`,
        'POST',
        { ...fixture.body, scenarioIds },
        randomUUID(),
      ),
      fixture.params,
    )
    expect(overScenarios.status).toBe(422)
    expect(overScenarios.body).toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await counts()).toEqual(initial)

    const accepted = await callRoute(
      fixture.api.routes.supplyChainAnalyses,
      request(
        'supply-chain-analyses',
        { ...fixture.body, scenarioIds: scenarioIds.slice(0, 16) },
        4000,
      ),
      fixture.params,
    )
    expect(accepted.status).toBe(202)
    const job = accepted.body as DecisionAnalysisJobView
    expect(job.input.analysisKind).toBe('supply_chain_comparison')
    if (!('format' in job.input) || job.input.format !== 'token-supply-chain-draft')
      throw new Error('신형 초안이 필요합니다.')
    expect([...job.input.scenarioIds].sort()).toEqual(scenarioIds.slice(0, 16).sort())
    expect(accepted.headers.get('retry-after')).toBe('2')
    const afterAccepted = await counts()
    const oversized = await callRoute(
      fixture.api.routes.supplyChainAnalyses,
      request('supply-chain-analyses', fixture.body, 4001),
      fixture.params,
    )
    expect(oversized.status).toBe(413)
    expect(oversized.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' })
    expect(await counts()).toEqual(afterAccepted)

    const multibyte = JSON.stringify({ ...fixture.body, extra: '한'.repeat(1334) })
    expect(multibyte.length).toBeLessThan(4000)
    expect(new TextEncoder().encode(multibyte).byteLength).toBeGreaterThan(4000)
    const multiSeed = fixture.fixture.f.request(
      `${fixture.base}/supply-chain-analyses`,
      'POST',
      {},
      randomUUID(),
    )
    const multiHeaders = new Headers(multiSeed.headers)
    multiHeaders.set('content-length', '3999')
    const multiResponse = await callRoute(
      fixture.api.routes.supplyChainAnalyses,
      new Request(multiSeed.url, { method: 'POST', headers: multiHeaders, body: multibyte }),
      fixture.params,
    )
    expect(multiResponse.status).toBe(413)
    expect(multiResponse.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' })
    expect(await counts()).toEqual(afterAccepted)

    const completed = await completeSupplyChainPersistenceJob(fixture)
    const beforeFreeze = await counts()
    const freezeOver = await callRoute(
      fixture.api.routes.supplyChainFreeze,
      request('evaluations/workflow/supply-chain', completed.freezeBody, 4001),
      fixture.params,
    )
    expect(freezeOver.status).toBe(413)
    expect(freezeOver.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' })
    expect(await counts()).toEqual(beforeFreeze)
    const frozen = await callRoute(
      fixture.api.routes.supplyChainFreeze,
      request('evaluations/workflow/supply-chain', completed.freezeBody, 4000),
      fixture.params,
    )
    expect(frozen.status).toBe(201)
    expect(frozen.headers.get('cache-control')).toBe('private, no-store')
  }, 120_000)
})
