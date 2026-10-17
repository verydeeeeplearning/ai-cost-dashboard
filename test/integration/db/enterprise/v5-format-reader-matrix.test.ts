import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { engineVersionOf } from '@/application/engine-version'
import { normalizeTcaScenario } from '@/application/tca/evaluate-tca'
import {
  parseEnterpriseStoredDocument,
  ENTERPRISE_DOCUMENT_CONTRACTS,
} from '@/infrastructure/persistence/enterprise-document-registry'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import { parseEnterpriseDecisionEvaluationDocument } from '@/infrastructure/persistence/enterprise-evaluation-schema'
import { parsePortfolioEvaluationDocument } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import {
  normalizeScenarioForTcaArtifact,
  reproduceTcaForArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ExportPortfolioReview } from '@/application/enterprise/use-cases/export-portfolio-review'
import { createV5FixedFixture, v5Hash } from '../../../support/v5-fixed-format-fixture'
import { evaluateArchivedPortfolioReview } from '@/infrastructure/enterprise/archives/enterprise-portfolio-v1.mjs'

const kinds = ['tca', 'economic', 'decision', 'portfolio'] as const
const headers = {
  tca: ['ai-cost-dashboard/result', 3, 'tca-1.0.0'],
  economic: ['ai-cost-dashboard/economic-evaluation', 1, 'enterprise-economic-1.0.0'],
  decision: ['ai-cost-dashboard/decision-evaluation', 1, 'enterprise-decision-1.0.0'],
  portfolio: ['ai-cost-dashboard/portfolio-evaluation', 2, 'enterprise-portfolio-2.0.0'],
} as const
const readers = {
  legacy: parseResultDocument,
  tca: parseTcaResultDocument,
  economic: parseEconomicEvaluationResult1,
  decision: parseEnterpriseDecisionEvaluationDocument,
  portfolio: parsePortfolioEvaluationDocument,
}
describe('V5 C01/EE-SYS-02: 실제 고정 문서의 parser/hash/engine/export 분리 행렬', () => {
  let f: Awaited<ReturnType<typeof createV5FixedFixture>>
  beforeAll(async () => {
    f = await createV5FixedFixture()
  }, 180000)
  afterAll(async () => {
    await f?.database.close()
  })
  it('원본 v1 조합도 정확한 header와 공통·전용 reader를 유지한다', async () => {
    const alternatives = await f.writeUnitOfWork.readSnapshot((tx) =>
      tx.cases.listAlternativeRevisions(f.scope, f.decision.revision.id),
    )
    const document = await evaluateArchivedPortfolioReview(
      {
        portfolio: f.portfolio.revision,
        alternatives,
        resources: [],
        usages: [],
        decisionDocuments: [{ evaluationRunId: f.evaluation.id, document: f.evaluation.document }],
      },
      new Sha256Hasher(),
    )
    expect([document.format, document.version, document.engineVersion]).toEqual([
      'ai-cost-dashboard/portfolio-evaluation',
      1,
      'enterprise-portfolio-1.0.0',
    ])
    expect(parseEnterpriseStoredDocument(structuredClone(document))).toEqual(document)
    expect(readers.portfolio(structuredClone(document))).toEqual(document)
    expect(
      ENTERPRISE_DOCUMENT_CONTRACTS.some(
        (row) =>
          row.format === document.format &&
          row.version === document.version &&
          row.engineVersion === document.engineVersion,
      ),
    ).toBe(true)
    for (const wrong of ['legacy', 'tca', 'economic', 'decision'] as const)
      expect(() => readers[wrong](structuredClone(document))).toThrow()
    expect(() => parseEnterpriseStoredDocument({ ...document, version: 99 })).toThrow()
    expect(() =>
      parseEnterpriseStoredDocument({ ...document, engineVersion: 'unregistered-engine-99' }),
    ).toThrow()
    expect(() =>
      parseEnterpriseStoredDocument({ ...document, engineVersion: 'enterprise-portfolio-2.0.0' }),
    ).toThrow()
  })
  for (const kind of kinds) {
    it(`${kind}의 형식·버전·정확 engine과 자기 reader를 보존한다`, () => {
      const document = f.fixed.find((row) => row.kind === kind)!.document
      expect([document.format, document.version, document.engineVersion]).toEqual(headers[kind])
      expect(parseEnterpriseStoredDocument(structuredClone(document))).toEqual(document)
      expect(readers[kind](structuredClone(document))).toEqual(document)
      expect(
        ENTERPRISE_DOCUMENT_CONTRACTS.some(
          (row) =>
            row.format === document.format &&
            row.version === document.version &&
            row.engineVersion === document.engineVersion,
        ),
      ).toBe(true)
    })
    for (const wrong of Object.keys(readers) as (keyof typeof readers)[])
      if (wrong !== kind) {
        it(`${kind}을 ${wrong} reader에 보내면 거부한다`, () => {
          expect(() =>
            readers[wrong](structuredClone(f.fixed.find((row) => row.kind === kind)!.document)),
          ).toThrow()
        })
      }
    it(`${kind}에 다른 engine과 미래 버전을 지정하면 dispatcher가 거부한다`, () => {
      const document = f.fixed.find((row) => row.kind === kind)!.document
      expect(() =>
        parseEnterpriseStoredDocument({ ...document, engineVersion: 'unregistered-engine-99' }),
      ).toThrow()
      expect(() => parseEnterpriseStoredDocument({ ...document, version: 99 })).toThrow()
    })
    it(`${kind} CSV는 같은 고정 참조/engine/fingerprint의 원본을 사용한다`, async () => {
      const ref = f.fixed.find((row) => row.kind === kind)!
      const output = await new ExportPortfolioReview(f.dependencies).csv(f.context, {
        scope: f.scope,
        kind,
        runId: ref.runId,
        expectedFingerprint: ref.fingerprint,
        projection: 'full',
      })
      expect(output.report.fixed.kind).toBe(kind)
      expect(output.report.fixed.runId).toBe(ref.runId)
      expect(output.report.fixed.fingerprint).toBe(ref.fingerprint)
      expect(output.report.document).toEqual(ref.document)
      expect(output.content.startsWith('\uFEFF')).toBe(true)
    })
  }
  it('독립 SHA256가 TC input/result, economic manifest/body, decision/portfolio manifest/result hash와 같다', () => {
    const tca = f.engines.tca.document
    expect(v5Hash(canonicalJson(tca.inputManifest))).toBe(tca.inputHash)
    expect(v5Hash(canonicalJson(tca.result))).toBe(tca.resultHash)
    for (const document of [f.evaluation.document, f.frozen.document]) {
      expect(v5Hash(canonicalJson(document.result.inputManifest))).toBe(document.inputManifestHash)
      expect(v5Hash(canonicalJson(document.result))).toBe(document.resultHash)
    }
    const { resultHash, ...economicBody } = f.engines.economic.document
    expect(v5Hash(canonicalJson(f.engines.economic.document.manifest))).toBe(
      f.engines.economic.document.inputHash,
    )
    expect(v5Hash(canonicalJson(economicBody))).toBe(resultHash)
  })
  it('ScenarioInput7은 TC 전용 parser/normalizer/hash/engine만 사용하고 legacy parser는 거부한다', () => {
    const document = f.engines.tca.document
    const input = parseTcaScenarioInput(document.scenario)
    expect(engineVersionOf(input)).toBe('tca-1.0.0')
    expect(normalizeTcaScenario(input).tca).toEqual(input.tca)
    expect(v5Hash(canonicalJson(normalizeTcaScenario(input)))).toBe(
      document.inputManifest.scenarioHash,
    )
    expect(() => new ScenarioInputParserAdapter().parse(input)).toThrow()
    expect(normalizeScenarioForTcaArtifact(document.engineArtifactHash, input)).toEqual(
      normalizeTcaScenario(input),
    )
    expect(() => normalizeScenarioForTcaArtifact('0'.repeat(64), input)).toThrow()
  })
  it('미등록 artifact/engine은 재현 함수도 거부하며 다른 엔진으로 자동 대체하지 않는다', async () => {
    const document = f.engines.tca.document
    const input = {
      input: document.scenario,
      boundary: f.engines.boundary,
      ledger: f.engines.ledger,
    }
    await expect(
      reproduceTcaForArtifact({ ...document, engineVersion: '2.0.0' }, input, new Sha256Hasher()),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    await expect(
      reproduceTcaForArtifact(
        { ...document, engineArtifactHash: '0'.repeat(64) },
        input,
        new Sha256Hasher(),
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
})
