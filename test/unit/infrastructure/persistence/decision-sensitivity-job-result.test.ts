import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import {
  evaluateDecisionSensitivity,
  DecisionDemandScenarioEvaluator,
} from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import {
  parseDecisionAnalysisJobResult,
  analysisJobHash,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import {
  sensitivityModel,
  sensitivityPolicy,
  sensitivityHasher,
} from '../../../support/decision-sensitivity'
it('실제 민감도 문서를 strict job 결과로 읽고 중첩 입력 변조를 거부한다', async () => {
  const document = await evaluateDecisionSensitivity(
    sensitivityPolicy(),
    new DecisionDemandScenarioEvaluator(sensitivityModel(), sensitivityHasher),
    { points: ['1000', '100000'], searchResolution: '1' },
    sensitivityHasher,
  )
  const output = { analysisKind: 'sensitivity' as const, document }
  const model = sensitivityModel()
  const body = {
    organizationId: model.organizationId,
    dataMode: model.dataMode,
    format: 'ai-cost-dashboard/decision-analysis-job-result',
    version: 1,
    id: randomUUID(),
    jobId: randomUUID(),
    inputHash: 'a'.repeat(64),
    engineArtifactHash: document.engineArtifactHash,
    analysisKind: 'sensitivity',
    output,
    resultHash: analysisJobHash(output),
    createdBy: randomUUID(),
    createdAt: '2026-10-11T00:00:00.000Z',
  }
  const raw = operatingToJson({ ...body, payloadHash: analysisJobHash(body) })
  expect(parseDecisionAnalysisJobResult(raw).output.analysisKind).toBe('sensitivity')
  const extra = structuredClone(raw) as Record<string, unknown>
  extra.unapproved = 'raw input'
  expect(() => parseDecisionAnalysisJobResult(extra)).toThrow()
})
