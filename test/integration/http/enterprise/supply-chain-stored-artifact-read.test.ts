import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createSupplyChainPersistenceFixture } from '../../../support/supply-chain-persistence-fixture'
import { callRoute } from '../../../support/http'
import { ResolveSupplyChainAnalysisJob } from '@/application/enterprise/use-cases/resolve-supply-chain-analysis-job'
import { DecisionAnalysisJobs } from '@/application/enterprise/use-cases/run-decision-analysis-job'
import { FreezeSupplyChainEvaluation } from '@/application/enterprise/use-cases/freeze-supply-chain-evaluation'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { createEnterpriseDecisionViewRoutes } from '@/infrastructure/http/routes/enterprise-decision-views-api'
import {
  decisionAnalysisFixedInputSchema,
  parseDecisionAnalysisJobResult,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import { reproduceSupplyChainAtArtifact } from '@/infrastructure/enterprise/supply-chain-engine-registry'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionAnalysisInputResolver } from '@/application/enterprise/ports/decision-analysis-executor'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/supply-chain-engine-artifact'

const oldHash = '6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382'
describe('실제 보관 공급망 고정 문서의 현재 권리 읽기', () => {
  let f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>>
  let frozen: StoredSupplyChainEvaluation
  let before: string
  beforeAll(async () => {
    f = await createSupplyChainPersistenceFixture()
    const resolver = new ResolveSupplyChainAnalysisJob({
      ...f.deps,
      decisions: f.api.services.decisions,
      engineArtifactHash: oldHash,
      ...(f.deps.supplyChainHydrator ? { hydrator: f.deps.supplyChainHydrator } : {}),
    })
    const historicalAccess: DecisionAnalysisInputResolver = {
      prepare: (context, input) => {
        if (input.analysisKind !== 'supply_chain_comparison')
          throw new PlatformError('MALFORMED_REQUEST')
        return resolver.prepare(context, input)
      },
      requireAccess: (context, input, tx, purpose) => {
        if (input.analysisKind !== 'supply_chain_comparison')
          throw new PlatformError('MALFORMED_REQUEST')
        return resolver.requireAccess(context, input, tx, purpose)
      },
    }
    const jobs = new DecisionAnalysisJobs({
      ...f.deps,
      resolver: historicalAccess,
      clock: { now: () => f.fixture.context.now.toISOString() },
      codec: {
        parseInput: (value) => decisionAnalysisFixedInputSchema.parse(value),
        parseResult: parseDecisionAnalysisJobResult,
      },
      executor: {
        execute: async (context, input) => {
          if (input.analysisKind !== 'supply_chain_comparison')
            throw new PlatformError('MALFORMED_REQUEST')
          const candidate = await resolver.execute(context, input)
          // 후보는 검증 입력입니다. 당시 원문으로 재계산한 archive의 반환값만 저장합니다.
          const document = await reproduceSupplyChainAtArtifact(
            input,
            candidate.document,
            f.deps.hasher,
          )
          return { analysisKind: 'supply_chain_comparison', document }
        },
      },
    })
    const expectedCostBasis = f.body.expectedCostBasis
    if (expectedCostBasis !== 'cash' && expectedCostBasis !== 'period_cost')
      throw new Error('명시 현금/기간 원가가 필요합니다.')
    const { job } = await jobs.enqueue(f.fixture.context, {
      scope: f.scope,
      caseId: f.caseId,
      commandId: randomUUID(),
      analysisKind: 'supply_chain_comparison',
      ...f.body,
      expectedCostBasis,
    })
    const completed = await jobs.run(f.fixture.context, f.scope, job.jobId, randomUUID())
    expect(completed.state).toBe('completed')
    if (completed.result?.version !== 2)
      throw new Error('실제로 저장한 보관 엔진의 결과2가 필요합니다.')
    const result = completed.result
    frozen = await f.deps.unitOfWork.writeSnapshot((tx) =>
      new FreezeSupplyChainEvaluation({
        ...f.deps,
        jobs,
        resolver: historicalAccess,
      }).execute(
        f.fixture.context,
        {
          scope: f.scope,
          caseId: f.caseId,
          contractVersion: 'token-supply-chain/1',
          expectedCaseRevisionId: f.body.expectedCaseRevisionId,
          completedJobId: job.jobId,
          expectedInputHash: job.inputHash,
          expectedResultHash: result.resultHash,
          expectedProjectionHash: result.output.document.projectionHash,
          expectedSourceManifestHash: result.output.document.sourceManifestHash,
          logicalCommandId: randomUUID(),
        },
        tx,
      ),
    )
    expect(frozen.document.engineArtifactHash).toBe(oldHash)
    expect(frozen.document.engineArtifactHash).not.toBe(SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH)
    before = JSON.stringify(frozen)
  }, 120_000)
  afterAll(async () => {
    await f?.close()
  })

  const read = () => {
    const route = createEnterpriseDecisionViewRoutes(f.deps).decisionWorkspaceRead
    const query = new URLSearchParams({
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      evaluationRunId: frozen.id,
    })
    return callRoute(
      route,
      f.fixture.f.request(
        `/api/organizations/${f.scope.organizationId}/enterprise/views/decision-cases/${f.caseId}?${query}`,
        'GET',
      ),
      f.params,
    )
  }
  it('직접 fixed GET은 old6e 원문을 현재 권리로 다시 조회합니다', async () => {
    const response = await read()
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    expect(JSON.stringify(response.body)).toBe(before)
  })
  it('D03/D04 stored reader는 old6e를 읽으며 신규 process에는 사용하지 않습니다', async () => {
    const fixed = await f.deps.unitOfWork.readSnapshot((tx) =>
      f.api.services.decisions.readSupplyChainEvaluationInSnapshot(
        f.fixture.context,
        { scope: f.scope, caseId: f.caseId, evaluationRunId: frozen.id },
        tx,
      ),
    )
    expect(JSON.stringify(fixed)).toBe(before)
    await expect(
      f.deps.unitOfWork.readSnapshot((tx) =>
        f.api.services.resolver.requireAccess(
          f.fixture.context,
          frozen.document.inputManifest.input,
          tx,
          'process',
        ),
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
  it('위조한 artifact는 strict repository에서 거부하고 old 원문을 변경하지 않습니다', async () => {
    const forged = {
      ...frozen,
      id: randomUUID(),
      document: { ...frozen.document, engineArtifactHash: '0'.repeat(64) },
    }
    await expect(
      f.deps.unitOfWork.writeSnapshot((tx) => tx.evaluations.insertSupplyChain!(forged)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      await f.deps.unitOfWork.readSnapshot((tx) =>
        tx.evaluations.getSupplyChainById!(f.scope, forged.id),
      ),
    ).toBeNull()
    expect(
      JSON.stringify(
        await f.deps.unitOfWork.readSnapshot((tx) =>
          tx.evaluations.getSupplyChainById!(f.scope, frozen.id),
        ),
      ),
    ).toBe(before)
  })
  it('현재 read 권리 회수는 기존 자료 검증 계약으로 거부하고 과거 원문을 덮어쓰지 않습니다', async () => {
    const rights = f.registered.rights
    await new ReviewEnterpriseSourceRights({
      uow: { run: f.deps.unitOfWork.writeSnapshot.bind(f.deps.unitOfWork) },
      clock: { now: () => f.fixture.context.now.toISOString() },
      ids: { next: randomUUID },
      hasher: f.deps.hasher,
    }).execute(
      f.fixture.context.actor,
      { scope: 'organization', ...f.scope },
      f.registered.source.id,
      {
        evidenceLocation: 'document:old-artifact-read-revoked',
        permissions: {
          ...rights.permissions,
          read: 'denied',
          process: 'denied',
          internal_report: 'denied',
        },
        validFrom: null,
        validUntil: null,
        attribution: null,
        restrictions: [],
      },
      { revisionId: rights.id, generation: 1 },
    )
    const response = await read()
    const errorCode =
      typeof response.body === 'object' && response.body !== null && 'code' in response.body
        ? response.body.code
        : undefined
    // 등록 scenario의 현재 이용 권리 거부는 기존 evidence repository의 검증 차단입니다.
    expect(response.status, `현재 권리 거부 코드: ${String(errorCode)}`).toBe(422)
    expect(errorCode).toBe('VALIDATION_BLOCKED')
    expect(response.body).not.toHaveProperty('document')
    expect(
      JSON.stringify(
        await f.deps.unitOfWork.readSnapshot((tx) =>
          tx.evaluations.getSupplyChainById!(f.scope, frozen.id),
        ),
      ),
    ).toBe(before)
  })
})
