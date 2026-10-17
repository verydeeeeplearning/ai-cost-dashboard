import { describe, expect, it } from 'vitest'
import {
  ENTERPRISE_DOCUMENT_CONTRACTS,
  parseEnterpriseStoredDocument,
} from '@/infrastructure/persistence/enterprise-document-registry'
import { evaluateArchivedPortfolioReview } from '@/infrastructure/enterprise/archives/enterprise-portfolio-v1.mjs'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { parsePortfolioEvaluationDocument } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import { parseEnterpriseDecisionEvaluationDocument } from '@/infrastructure/persistence/enterprise-evaluation-schema'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { caseRevision, makeAlternative } from '../domain/enterprise/decision-fixtures'
import {
  portfolioFixture,
  portfolioAlternatives,
  uid,
} from '../domain/enterprise/portfolio-fixtures'
import { BuildReport } from '@/application/use-cases/build-report'
import { toResultDocument } from '@/application/mappers/result-document'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../support/application'
import { fixture } from '../domain/tca/ledger-fixture'
describe('유한 저장 문서 dispatcher', () => {
  it('원본 v1과 현재 v2 조합의 정확한 header와 자기 reader를 모두 보존한다', async () => {
    const hasher = new Sha256Hasher()
    const portfolio = portfolioFixture([0])
    const choice = portfolio.choices[0]!
    const alternative = portfolioAlternatives[0]!
    const baseline = { ...makeAlternative(8800), caseRevisionId: choice.caseRevisionId }
    const decision = await evaluateDecision(
      {
        caseRevision: {
          ...caseRevision,
          id: choice.caseRevisionId,
          entityId: uid(8810),
          baselineAlternativeRevisionId: baseline.id,
          alternativeRevisionIds: [baseline.id, alternative.id],
        },
        alternatives: [baseline, alternative],
      },
      hasher,
    )
    const input = {
      portfolio: {
        ...portfolio,
        choices: portfolio.choices.map((row) => ({
          ...row,
          evaluationFingerprint: decision.fingerprint,
        })),
      },
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
      decisionDocuments: [{ evaluationRunId: choice.evaluationRunId, document: decision }],
    }
    const documents = [
      await evaluateArchivedPortfolioReview(input, hasher),
      await evaluatePortfolioReview(input, hasher),
    ]
    for (const [index, document] of documents.entries()) {
      expect([document.format, document.version, document.engineVersion]).toEqual([
        'ai-cost-dashboard/portfolio-evaluation',
        index + 1,
        `enterprise-portfolio-${index + 1}.0.0`,
      ])
      expect(parsePortfolioEvaluationDocument(structuredClone(document))).toEqual(document)
      expect(parseEnterpriseStoredDocument(structuredClone(document))).toEqual(document)
      expect(
        ENTERPRISE_DOCUMENT_CONTRACTS.some(
          (row) =>
            row.format === document.format &&
            row.version === document.version &&
            row.engineVersion === document.engineVersion,
        ),
      ).toBe(true)
      for (const changed of [
        { ...document, version: 99 },
        { ...document, engineVersion: 'unregistered-engine-99' },
        { ...document, engineVersion: `enterprise-portfolio-${index === 0 ? 2 : 1}.0.0` },
      ])
        expect(() => parseEnterpriseStoredDocument(changed)).toThrow()
      expect(() => parseEnterpriseDecisionEvaluationDocument(document)).toThrow()
      expect(() => parseResultDocument(document)).toThrow()
    }
  })
  it('구형 결과1의 과거 engine 문자열을 보존하고 새 조합을 소급 강제하지 않는다', async () => {
    const report = await new BuildReport({
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    }).execute(syntheticScenario())
    if (!report.ok) throw new Error('synthetic report')
    const document = toResultDocument(report.value, syntheticScenario())
    const old = { ...document, record: { ...document.record, engineVersion: 'historical-2022.4' } }
    expect(parseEnterpriseStoredDocument(old)).toEqual(old)
    expect(() =>
      parseEnterpriseStoredDocument({ ...old, record: { ...old.record, engineVersion: '2.0.0' } }),
    ).toThrow()
  })
  it('TC3는 입력7·정확한 엔진·정책·hash를 검사하는 reader만 사용한다', async () => {
    const data = fixture()
    const boundary = { ...data.boundary, payloadHash: computeTcaRevisionHash(data.boundary) }
    const lines = data.ledger.lines.map((line) => ({
      ...line,
      payloadHash: computeTcaRevisionHash(line),
    }))
    const ledgerValue = { ...data.ledger, lines },
      ledger = { ...ledgerValue, payloadHash: computeTcaRevisionHash(ledgerValue) }
    const input = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        organizationId: boundary.organizationId,
        dataMode: boundary.dataMode,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: ledger.id,
        ledgerHash: ledger.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      },
    })
    const document = await evaluateTca({ input, boundary, ledger }, new Sha256Hasher())
    expect(parseEnterpriseStoredDocument(document)).toEqual(document)
    for (const changed of [
      { ...document, engineVersion: '1.3.0' },
      { ...document, currentAccess: 'allowed' },
      { ...document, inputHash: '1'.repeat(64) },
      { ...document, scenario: { ...document.scenario, schemaVersion: 3 } },
    ])
      expect(() => parseEnterpriseStoredDocument(changed)).toThrow()
  })
  it('지원하지 않는 형식·버전은 legacy reader로 fallback하지 않는다', () => {
    for (const header of [
      { format: 'ai-cost-dashboard/result', version: 4 },
      { format: 'ai-cost-dashboard/decision-evaluation', version: 2 },
      { format: 'ai-cost-dashboard/portfolio-evaluation', version: 3 },
      { format: 'ai-cost-dashboard/economic-evaluation', version: 2 },
      { format: 'plugin/arbitrary', version: 1 },
    ])
      expect(() => parseEnterpriseStoredDocument(header)).toThrow(
        expect.objectContaining({ code: 'UNSUPPORTED_SCHEMA_VERSION' }),
      )
  })
})
