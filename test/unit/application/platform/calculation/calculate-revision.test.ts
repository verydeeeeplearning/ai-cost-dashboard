import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { comparisonBasisOf } from '@/application/platform/calculation/comparison-basis'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../../support/application'
import { PARITY_SCENARIOS } from '../../../../support/scenarios'

const RUN_ID = '00000000-0000-4000-8000-000000000701'
const REVISION_ID = '00000000-0000-4000-8000-000000000601'
const USER_ID = '00000000-0000-4000-8000-000000000101'
const ORG_ID = '00000000-0000-4000-8000-000000000201'
const CONTENT_HASH = 'a'.repeat(64)

const request = (input = syntheticScenario()) => ({
  id: RUN_ID,
  organizationId: ORG_ID,
  revisionId: REVISION_ID,
  input,
  requestedBy: USER_ID,
  requestId: 'request-calc',
  createdAt: new Date('2026-09-28T00:00:00.000Z'),
})

function dependencies() {
  let tick = 0
  return {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new Sha256Hasher(),
    catalogMetadata: {
      get: async (releaseId: string) => ({
        releaseId,
        scope: 'public' as const,
        status: 'published' as const,
        contentHash: CONTENT_HASH,
        loadedAt: '2026-09-01T00:00:00.000Z',
      }),
    },
    timer: { nowMs: () => (tick += 5) },
    commitSha: 'abcdef123456',
  }
}

describe('CalculateRevision', () => {
  it('결과 문서, 해시, 요약, 비교 기준과 manifest를 만든다', async () => {
    const run = await new CalculateRevision(dependencies()).execute(request())
    expect(run.status).toBe('completed')
    expect(run.resultDocument).toMatchObject({ format: 'ai-cost-dashboard/result' })
    expect(run.resultHash).toMatch(/^[0-9a-f]{64}$/)
    expect(run.resultSummary).toMatchObject({ calculationCurrency: 'USD' })
    expect(run.comparisonBasis).toMatchObject({ workloadSetId: 'synthetic-set' })
    expect(run.manifest).toMatchObject({
      scenarioRevisionId: REVISION_ID,
      catalogReleaseId: 'synthetic-release',
      engineArtifactHash: 'abcdef123456',
      resolvedReferenceRevisionIds: [`release:synthetic-release@${CONTENT_HASH}`],
      inputHash: run.inputHash,
    })
    expect(run.durationMs).toBe(5)
  })

  it('결과 해시는 결과 문서의 scenario 속성을 제외한 부분으로 계산한다', async () => {
    const run = await new CalculateRevision(dependencies()).execute(request())
    const document = run.resultDocument as ResultDocumentDto
    const withoutScenario = Object.fromEntries(
      Object.entries(document).filter(([key]) => key !== 'scenario'),
    )
    expect(run.resultHash).toBe(
      createHash('sha256').update(canonicalJson(withoutScenario)).digest('hex'),
    )
  })

  it('미산정 기간 합계가 있으면 incomplete다', async () => {
    const input = PARITY_SCENARIOS.find(([name]) => name === '미산정 단가')?.[1]
    if (input === undefined) throw new Error('미산정 시험 시나리오가 없다.')
    const deps = dependencies()
    const run = await new CalculateRevision({
      ...deps,
      referenceData: new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId),
    }).execute(request(input))
    expect(run.status).toBe('completed')
    expect(run.completeness).toBe('incomplete')
  })

  it('계산 중 예외는 결과 문서가 없는 CALCULATION_ERROR 실행이다', async () => {
    const run = await new CalculateRevision({
      ...dependencies(),
      reportBuilder: () => {
        throw new Error('계산 실패')
      },
    }).execute(request())
    expect(run).toMatchObject({
      status: 'failed',
      failureCode: 'CALCULATION_ERROR',
      resultDocument: null,
      completeness: null,
    })
    expect(run.calculationKey).toMatch(/^run-/)
  })

  it('입력 준비 중 예외는 계산 키와 입력 해시가 없는 PREPARE_ERROR 실행이다', async () => {
    const run = await new CalculateRevision(dependencies()).execute(
      request(syntheticScenario({ workloadSetId: '없는 묶음' })),
    )
    expect(run).toMatchObject({
      status: 'failed',
      failureCode: 'PREPARE_ERROR',
      calculationKey: null,
      inputHash: null,
      resultDocument: null,
      completeness: null,
    })
  })

  it('기준정보 조회가 실패하면, 준비 실패 실행의 참조 목록을 비워 둔다', async () => {
    const run = await new CalculateRevision({
      ...dependencies(),
      catalogMetadata: {
        get: async () => {
          throw new Error('기준정보 조회 실패')
        },
      },
    }).execute(request())
    expect(run).toMatchObject({ status: 'failed', failureCode: 'PREPARE_ERROR' })
    expect(run.manifest.resolvedReferenceRevisionIds).toEqual([])
  })

  it('manifest의 환율 참조는 기준정보 환율과 사용자 입력을 구분한다', async () => {
    const reference = await new CalculateRevision(dependencies()).execute(
      request(syntheticScenario({ displayCurrency: 'KRW' })),
    )
    const userInput = await new CalculateRevision(dependencies()).execute(
      request(syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1500' })),
    )
    expect(reference.status).toBe('completed')
    expect(reference.manifest.exchangeRateRevisionId).toBe('release:synthetic-release#KRW')
    expect(userInput.status).toBe('completed')
    expect(userInput.manifest.exchangeRateRevisionId).toBe('user-input')
  })

  it('가정 해시는 엔진 버전만 바뀌어도 같고, 산출물 SHA가 없으면 development다', async () => {
    const input = syntheticScenario()
    const deps = dependencies()
    const prepared = await prepareScenario(input, deps)
    const report = reportOf(prepared)
    const changedVersion = {
      ...prepared,
      record: { ...prepared.record, engineVersion: '9.9.9' },
    }
    const first = await comparisonBasisOf(prepared, report, deps.hasher)
    const second = await comparisonBasisOf(changedVersion, reportOf(changedVersion), deps.hasher)
    expect(first.assumptionHash).toBe(second.assumptionHash)
    const changedRelease = {
      ...prepared,
      model: { ...prepared.model, input: { ...prepared.model.input, releaseId: 'other-release' } },
    }
    const third = await comparisonBasisOf(changedRelease, report, deps.hasher)
    expect(first.assumptionHash).toBe(third.assumptionHash)
    const run = await new CalculateRevision({ ...deps, commitSha: undefined }).execute(request())
    expect(run.manifest.engineArtifactHash).toBe('development')
  })
})
