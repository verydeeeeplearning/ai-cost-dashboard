import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  CurrentPortfolioEvaluationDocument,
  EvaluatePortfolioInput,
} from '@/application/enterprise/dtos/portfolio-evaluation'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PORTFOLIO_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/portfolio-engine-artifact'
import { evaluateArchivedPortfolioReview as evaluateE5787 } from '@/infrastructure/enterprise/archives/enterprise-portfolio-e5787.mjs'
import { evaluateArchivedPortfolioReview as evaluateBc4e16 } from '@/infrastructure/enterprise/archives/enterprise-portfolio-bc4e16.mjs'
import { createAcceptanceAuthorizationFixture } from '../../../support/enterprise-acceptance/authorization-fixture'

describe('지원 portfolio v2 artifact의 실제 SQL 저장 경계', () => {
  let f: Awaited<ReturnType<typeof createAcceptanceAuthorizationFixture>>
  let current: CurrentPortfolioEvaluationDocument
  let input: EvaluatePortfolioInput
  beforeEach(async () => {
    f = await createAcceptanceAuthorizationFixture()
    const loaded = await f.f.dependencies.unitOfWork.readSnapshot(async (tx) => {
      const portfolio = await tx.portfolios.getRevision(f.f.scope, f.view.revision.id)
      const evaluation = await tx.portfolios.getEvaluation(f.f.scope, f.evaluation.id)
      if (!portfolio || !evaluation || evaluation.document.version !== 2)
        throw new Error('실제 저장한 portfolio v2가 필요합니다.')
      const choice = portfolio.choices[0]!
      const decision = await tx.evaluations.getById(f.f.scope, choice.evaluationRunId)
      if (!decision) throw new Error('같은 고정 안건 평가가 필요합니다.')
      return {
        current: evaluation.document,
        input: {
          portfolio,
          alternatives: await tx.cases.listAlternativeRevisions(f.f.scope, choice.caseRevisionId),
          resources: [],
          usages: [],
          decisionDocuments: [{ evaluationRunId: decision.id, document: decision.document }],
        },
      }
    })
    current = loaded.current
    input = loaded.input
  })
  afterEach(async () => f?.f.database.close())

  const insert = async (document: CurrentPortfolioEvaluationDocument) => {
    const id = randomUUID()
    await f.f.database.client.query(
      'insert into enterprise_portfolio_evaluations (id,organization_id,data_mode,portfolio_revision_id,fingerprint,input_manifest_hash,result_hash,format,version,engine_version,created_at,created_by,payload) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)',
      [
        id,
        f.f.scope.organizationId,
        f.f.scope.dataMode,
        f.view.revision.id,
        document.fingerprint,
        document.inputManifestHash,
        document.resultHash,
        document.format,
        document.version,
        document.engineVersion,
        f.f.time,
        f.caseView.revision.createdBy,
        JSON.stringify(document),
      ],
    )
    return id
  }
  const resign = async (
    document: CurrentPortfolioEvaluationDocument,
  ): Promise<CurrentPortfolioEvaluationDocument> => {
    const inputManifestHash = await f.f.dependencies.hasher.sha256Hex(
      canonicalJson(document.result.inputManifest),
    )
    const resultHash = await f.f.dependencies.hasher.sha256Hex(canonicalJson(document.result))
    const fingerprint = await f.f.dependencies.hasher.sha256Hex(
      canonicalJson({
        engineVersion: document.engineVersion,
        engineArtifactHash: document.engineArtifactHash,
        inputManifestHash,
        resultHash,
      }),
    )
    return { ...document, inputManifestHash, resultHash, fingerprint }
  }
  const count = async () =>
    (
      await f.f.database.client.query<{ count: string }>(
        'select count(*)::text count from enterprise_portfolio_evaluations',
      )
    ).rows[0]!.count

  it('현재 HTTP freeze와 실제 두 보존 엔진의 정상 v2 문서를 원 hash로 저장합니다', async () => {
    expect(current.engineArtifactHash).toBe(PORTFOLIO_ENGINE_ARTIFACT_HASH)
    const before = canonicalJson(current)
    const archived = [
      await evaluateE5787(input, f.f.dependencies.hasher),
      await evaluateBc4e16(input, f.f.dependencies.hasher),
    ]
    expect(archived.map((document) => document.engineArtifactHash)).toEqual([
      'e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293',
      'bc4e160fdf0b298367897cedd00c1d2a91beec2c84671051dcdf55dacfe16fbe',
    ])
    for (const document of [current, ...archived]) {
      expect(document.result.costs).toEqual(current.result.costs)
      expect(document.result.costScope).toBe(current.result.costScope)
      expect(document.result.claimEligibility).toEqual(current.result.claimEligibility)
      const id = await insert(document)
      const row = (
        await f.f.database.client.query<{ payload: unknown }>(
          'select payload from enterprise_portfolio_evaluations where id=$1',
          [id],
        )
      ).rows[0]!
      expect(canonicalJson(row.payload)).toBe(canonicalJson(document))
    }
    expect(canonicalJson(current)).toBe(before)
  }, 90_000)

  it('지원 외 artifact와 재서명한 금액·scope·claims·선택 위조 및 잘못된 fingerprint를 SQL에서 거부합니다', async () => {
    const before = await count()
    const artifact = '0'.repeat(64)
    const claim = structuredClone(current)
    Reflect.set(claim.result.claimEligibility, 'realizedRoi', true)
    const forged: CurrentPortfolioEvaluationDocument[] = [
      await resign({
        ...current,
        engineArtifactHash: artifact,
        result: {
          ...current.result,
          inputManifest: { ...current.result.inputManifest, engineArtifactHash: artifact },
        },
      }),
      { ...current, fingerprint: '0'.repeat(64) },
      await resign({ ...current, result: { ...current.result, organizationId: randomUUID() } }),
      await resign({ ...current, result: { ...current.result, dataMode: 'customer' } }),
      await resign(claim),
      await resign({
        ...current,
        result: {
          ...current.result,
          costs: {
            ...current.result.costs,
            period_cost: { status: 'calculated', value: { amount: '999', currency: 'USD' } },
          },
        },
      }),
      await resign({
        ...current,
        result: {
          ...current.result,
          inputManifest: {
            ...current.result.inputManifest,
            choices: [],
          },
        },
      }),
    ]
    for (const document of forged) {
      await expect(insert(document)).rejects.toMatchObject({ code: '23514' })
      expect(await count()).toBe(before)
    }
  }, 90_000)
})
