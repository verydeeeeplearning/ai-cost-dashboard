import { analysisJobHash } from '@/infrastructure/persistence/decision-analysis-job-schema'
import type { EnterpriseReviewPacket } from '@/application/enterprise/ports/enterprise-review-reader'
import type { EnterpriseReviewReport } from '@/application/enterprise/dtos/enterprise-reviews'
import { defaultEnterpriseReviewFilter } from '@/application/enterprise/use-cases/list-enterprise-reviews'
import { supplyChainFollowupFixture } from './supply-chain-followup-fixture'

/** 메모리 출력 시험의 고정 문서입니다. 실제 저장·복원 실행 증거는 아닙니다. */
export async function supplyChainReviewFixture() {
  const fixture = await supplyChainFollowupFixture()
  const original = fixture.stored.document
  const inputManifest = {
    ...original.inputManifest,
    receipt: {
      ...original.inputManifest.receipt,
      inputHash: analysisJobHash(original.inputManifest.input),
      resultHash: analysisJobHash({
        analysisKind: 'supply_chain_comparison',
        document: original.result,
      }),
    },
  }
  const inputManifestHash = analysisJobHash(inputManifest)
  const resultHash = analysisJobHash(original.result)
  const fingerprint = analysisJobHash({
    engineVersion: original.engineVersion,
    inputManifestHash,
    resultHash,
  })
  const stored = {
    ...fixture.stored,
    document: { ...original, inputManifest, inputManifestHash, resultHash, fingerprint },
  }
  const scope = { organizationId: stored.organizationId, dataMode: stored.dataMode }
  const packet: EnterpriseReviewPacket = {
    scope,
    candidate: {
      key: `decision:${stored.id}`,
      createdAt: stored.createdAt,
      targetKind: 'decision_case',
      targetId: inputManifest.input.caseId,
      revisionId: stored.caseRevisionId,
      name: '합성 공급망 고정 검토',
      period: original.result.context.period,
      currency: original.result.context.currency,
      report: { kind: 'decision', runId: stored.id },
    },
    status: 'frozen',
    fixed: {
      kind: 'decision',
      runId: stored.id,
      revisionId: stored.caseRevisionId,
      format: stored.document.format,
      version: 1,
      engineVersion: stored.document.engineVersion,
      inputHash: inputManifestHash,
      resultHash,
      fingerprint,
      fingerprintBasis: 'document_fingerprint',
    },
    engineRefs: [],
    document: stored.document,
    syntheticDependency: true,
    references: [],
    sources: [],
  }
  const engineRefs = [packet.fixed!]
  const value = { ...packet, engineRefs }
  const report: EnterpriseReviewReport = {
    format: 'ai-cost-dashboard/enterprise-review-report',
    version: 1,
    scope,
    fixed: packet.fixed!,
    engineRefs,
    name: packet.candidate.name,
    period: packet.candidate.period,
    currency: packet.candidate.currency,
    syntheticDependency: true,
    outputPolicy: { version: 'enterprise-review-output/1', projection: 'full', maskedFields: [] },
    projectionHash: '1'.repeat(64),
    document: stored.document,
    restrictions: [],
    returnPosition: {
      scope,
      path: `/enterprise/${scope.organizationId}/reviews`,
      filter: defaultEnterpriseReviewFilter,
      period: packet.candidate.period,
      selection: { kind: 'decision', runId: stored.id },
    },
  }
  return { ...fixture, stored, scope, packet: value, report }
}
