import { beforeAll, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { parseEnterpriseStoredDocument } from '@/infrastructure/persistence/enterprise-document-registry'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import { parseEnterpriseDecisionEvaluationDocument } from '@/infrastructure/persistence/enterprise-evaluation-schema'
import { parsePortfolioEvaluationDocument } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import { createProjectFakes } from '../../support/platform-project-fakes'
import {
  expectedLegacyRuns,
  legacyBaselineInputs,
  releaseWithPrices,
} from '../../support/enterprise/legacy-baselines'
import { v5Hash } from '../../support/v5-fixed-format-fixture'

/** 저장 포트는 기존 fake이고 legacy parser·writer·engine·독립 고정 hash oracle는 실제 코드다. */
describe('V5 구형 Result1/2 고정 원문과 신규 wrong-reader 분리', () => {
  const documents = new Map<number, ReturnType<typeof parseResultDocument>>()
  beforeAll(async () => {
    for (const version of [3, 6] as const) {
      const f = createProjectFakes(['admin'], releaseWithPrices()),
        scenario = f.seedScenario()
      const input = legacyBaselineInputs().find((row) => row.version === version)!.source
      await f.unitOfWork.run(async (tx) =>
        f.writer.write(f.context, scenario, await f.writer.prepare({ input }, tx), tx),
      )
      documents.set(
        version,
        parseResultDocument(JSON.parse(JSON.stringify(f.state.runs[0]!.resultDocument))),
      )
    }
  })
  for (const version of [3, 6] as const) {
    it('입력 ' + version + ' 구형 결과는 고정 전체 문서 hash·형식·engine을 유지한다', () => {
      const doc = documents.get(version)!,
        oracle = expectedLegacyRuns[version]
      expect(doc.version).toBe(oracle.resultVersion)
      expect(doc.record.engineVersion).toBe(oracle.engineVersion)
      expect(v5Hash(canonicalJson(doc))).toBe(oracle.documentHash)
      expect(parseEnterpriseStoredDocument(structuredClone(doc))).toEqual(doc)
    })
    for (const [name, read] of Object.entries({
      tca: parseTcaResultDocument,
      economic: parseEconomicEvaluationResult1,
      decision: parseEnterpriseDecisionEvaluationDocument,
      portfolio: parsePortfolioEvaluationDocument,
    })) {
      it('입력 ' + version + ' 구형 결과를 ' + name + ' reader로 보내면 거부한다', () => {
        expect(() => read(structuredClone(documents.get(version)!))).toThrow()
      })
    }
    it('입력 ' + version + ' 구형 결과의 미래 version은 자동 이관하지 않는다', () => {
      expect(() =>
        parseEnterpriseStoredDocument({ ...documents.get(version)!, version: 99 }),
      ).toThrow()
    })
  }
})
