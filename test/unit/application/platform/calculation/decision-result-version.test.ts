import { describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { toResultDocument } from '@/application/mappers/result-document'
import { BuildReport } from '@/application/use-cases/build-report'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../../support/application'
import { input, price, releaseWithPrices } from '../../../../support/concrete-api'

const hasher = new Sha256Hasher()
const dependencies = (release = releaseWithPrices()) => ({
  referenceData: new FakeReferenceDataRepository(release),
  hasher,
  catalogMetadata: {
    get: async () => ({
      releaseId: release.releaseId,
      scope: 'public' as const,
      status: 'published' as const,
      contentHash: 'a'.repeat(64),
      loadedAt: '2026-10-02T00:00:00Z',
    }),
  },
  timer: { nowMs: () => 0 },
})
const request = (scenario = input()) => ({
  id: 'run-new',
  organizationId: 'organization-one',
  revisionId: 'revision-one',
  input: scenario,
  requestedBy: 'user-one',
  requestId: 'request-one',
  createdAt: new Date('2026-10-02T00:00:00Z'),
})

describe('신규 의미의 엔진 2와 결과 형식 2', () => {
  it('구체 가격 입력은 별도 엔진·결과 2로 계산하고 서버와 브라우저 JSON이 같다', async () => {
    const scenario = input(),
      ports = dependencies()
    const browser = toResultDocument(
      valueOrThrow(await new BuildReport(ports).execute(scenario)),
      scenario,
    )
    const server = await new CalculateRevision(ports).execute(request(scenario))
    expect(server.status).toBe('completed')
    expect(server.engineVersion).toBe('2.0.0')
    expect(browser.version).toBe(2)
    expect(browser.record.engineVersion).toBe('2.0.0')
    expect(canonicalJson(server.resultDocument)).toBe(canonicalJson(browser))
    expect(server.resultSchemaVersion).toBe(2)
    expect(browser).toMatchObject({
      decisionEvidence: {
        apiOptions: [
          {
            optionId: 'api-alpha-groq',
            modelId: 'alpha',
            sourceOptionId: 'api-balanced',
            modelRevisionId: null,
          },
        ],
        adoptedImprovements: null,
        modelPerformance: [],
      },
    })
    if (browser.version !== 2) throw new Error('신규 결과가 아니다.')
    const application = browser.decisionEvidence.priceApplications.find(
      (row) => row.selection === 'selected' && row.workloadId === 'chat',
    )
    expect(
      application?.resolvedPrices.map((row) => [
        row.id,
        row.optionId,
        row.modelId,
        row.provider,
        row.dimension,
      ]),
    ).toEqual([
      ['groq-input', 'api-balanced', 'alpha', 'Groq', 'input_token'],
      ['groq-output', 'api-balanced', 'alpha', 'Groq', 'output_token'],
    ])
    expect(browser.decisionEvidence.processingBranches).toContainEqual(
      expect.objectContaining({
        selection: 'selected',
        workloadId: 'chat',
        optionId: 'api-alpha-groq',
        modelId: 'alpha',
        monthlyInputTokens: '100000000',
        monthlyOutputTokens: '100000000',
      }),
    )
  })

  it('대안의 입력 순서만 바뀌어도 신규 계산 키·결과 해시는 같다', async () => {
    const original = input({
      apiOptions: [
        ...input().apiOptions!,
        { id: 'another-api-alpha', modelId: 'alpha', sourceOptionId: 'api-balanced' },
      ],
    })
    const first = await new CalculateRevision(dependencies()).execute(request(original))
    const second = await new CalculateRevision(dependencies()).execute(
      request({ ...original, apiOptions: original.apiOptions!.toReversed() }),
    )
    expect(first.status).toBe('completed')
    expect(second.status).toBe('completed')
    expect(second.calculationKey).toBe(first.calculationKey)
    expect(second.resultHash).toBe(first.resultHash)
  })

  it('단가 미산정과 준비 실패도 신규 엔진으로 기록하고 구형 경로로 돌아가지 않는다', async () => {
    const missing = dependencies(
      releaseWithPrices([price('groq-input', 'Groq', 'input_token', '0.05')]),
    )
    const partial = await new CalculateRevision(missing).execute(request())
    expect(partial).toMatchObject({
      status: 'completed',
      completeness: 'incomplete',
      engineVersion: '2.0.0',
      resultSchemaVersion: 2,
    })
    const invalid = input({
      apiOptions: [
        { id: 'api-alpha-groq', modelId: 'wrong-model', sourceOptionId: 'api-balanced' },
      ],
    })
    const failed = await new CalculateRevision(dependencies()).execute(request(invalid))
    expect(failed).toMatchObject({
      status: 'failed',
      engineVersion: '2.0.0',
      resultDocument: null,
      resultSchemaVersion: null,
      failureCode: 'PREPARE_ERROR',
    })
    expect(failed.manifest.engineVersion).toBe('2.0.0')
  })

  it('새 항목이 없으면 구형 엔진·결과·해시를 유지한다', async () => {
    const ports = dependencies(),
      legacy = syntheticScenario()
    const before = await new CalculateRevision(ports).execute(request(legacy))
    const empty = await new CalculateRevision(ports).execute(
      request({ ...legacy, schemaVersion: 6, apiOptions: [], adoptedImprovements: {} }),
    )
    expect(before).toMatchObject({
      status: 'completed',
      engineVersion: '1.3.0',
      resultSchemaVersion: 1,
    })
    expect(empty.engineVersion).toBe(before.engineVersion)
    expect(empty.calculationKey).toBe(before.calculationKey)
    expect(empty.resultHash).toBe(before.resultHash)
  })
})
