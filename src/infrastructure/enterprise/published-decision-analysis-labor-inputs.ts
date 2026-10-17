import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionAnalysisLaborInputs } from '@/application/enterprise/ports/decision-analysis-labor-inputs'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { InspectPublicEconomicReference } from '@/application/enterprise/use-cases/inspect-public-economic-reference'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterprisePeriod,
  assertEnterpriseUuid,
} from '@/domain/enterprise/context'
import { assertEnterpriseText } from '@/domain/enterprise/business-service'
import type {
  DecisionAnalysisLaborBasis,
  DecisionAnalysisLaborSource,
} from '@/domain/enterprise/decision-analysis-labor'
import { moelLaborCalculationInput } from './moel-published-labor-reference'

/** 기존 공개 접근 검사를 재사용하며 현재 권리 개정을 고정 계산 입력에 넣지 않습니다. */
export class PublishedDecisionAnalysisLaborInputs implements DecisionAnalysisLaborInputs {
  constructor(private readonly unitOfWork: EnterpriseUnitOfWork) {}
  async read(
    ...[context, input, tx]: Parameters<DecisionAnalysisLaborInputs['read']>
  ): Promise<readonly DecisionAnalysisLaborBasis[]> {
    assertEnterpriseScope(input.scope)
    assertEnterprisePeriod(input.period)
    if (
      !['read', 'process', 'internal_report'].includes(input.purpose) ||
      input.selections.length > 64 ||
      new Set(input.selections.map((s) => `${s.alternativeRevisionId}:${s.roleId}`)).size !==
        input.selections.length
    )
      throw new PlatformError('MALFORMED_REQUEST')
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const reader = tx.publicEconomicInputs
    if (!reader) throw new PlatformError('EVIDENCE_UNAVAILABLE')
    const current = new ReadPublicEconomicAccess(this.unitOfWork)
    const inspector = new InspectPublicEconomicReference({
      reader,
      access: { readCurrent: (metadata) => current.readCurrentInSnapshot(metadata, tx) },
      clock: { now: () => context.now.toISOString() },
    })
    const result: DecisionAnalysisLaborBasis[] = []
    for (const selection of structuredClone(input.selections)) {
      assertEnterpriseUuid(selection.alternativeRevisionId)
      assertEnterpriseText(selection.roleId, 'roleId', 200)
      assertEnterpriseText(selection.reason, 'reason', 1000)
      if (
        selection.timeBasis !== 'worked' ||
        !/^[a-f0-9]{64}$/.test(selection.reference.normalizedHash)
      )
        throw new PlatformError('MALFORMED_REQUEST')
      for (const key of ['occupation', 'industry', 'companySize', 'region'] as const)
        assertEnterpriseText(selection.population[key], key, 200)
      const request = {
        kind: 'labor_statistics' as const,
        revisionId: selection.reference.revisionId,
        itemId: selection.reference.itemId,
        expectedNormalizedHash: selection.reference.normalizedHash,
      }
      const inspected = await inspector.execute(request, {
        purpose: 'labor_estimate',
        period: input.period,
        expectedUnit: 'KRW/worker/month',
        expectedCurrency: 'KRW',
        conditions: {},
        temporalPolicy: 'snapshot_reference',
        use: 'internal_report',
      })
      const metadata = inspected.metadata
      if (!metadata) throw new PlatformError('EVIDENCE_UNAVAILABLE')
      const allowed =
        input.purpose === 'process'
          ? inspected.assessment.canEstimate
          : inspected.assessment.reasons.every((reason) =>
              ['RIGHTS_PROCESS_DENIED', 'RIGHTS_PROCESS_UNCONFIRMED'].includes(reason),
            )
      if (!allowed || !metadata.sourceRevisionId) throw new PlatformError('FORBIDDEN')
      const value = await reader.readInput(request)
      const official = moelLaborCalculationInput(metadata)
      if (
        !value ||
        value.kind !== 'labor_statistics' ||
        value.fixed.revisionId !== request.revisionId ||
        value.fixed.itemId !== request.itemId ||
        value.fixed.normalizedHash !== request.expectedNormalizedHash ||
        canonicalJson(value.reference) !== canonicalJson(official.reference)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const reference = value.reference
      if (
        reference.timeBasis !== selection.timeBasis ||
        canonicalJson(reference.population) !== canonicalJson(selection.population)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const p = official.provenance
      const source: DecisionAnalysisLaborSource = {
        revisionId: metadata.revisionId,
        itemId: metadata.itemId,
        normalizedHash: metadata.normalizedHash,
        sourceRevisionId: metadata.sourceRevisionId,
        publisher: p.publisher,
        sourceLocation: p.sourceLocation,
        evidenceDocumentId: p.evidenceDocumentId,
        documentLocation: p.documentLocation,
        rawBytesHash: p.rawBytesHash,
        attribution: p.license.attribution,
        licenseEvidenceLocation: p.license.evidenceLocation,
        licenseEvidenceCapturedAt: p.license.evidenceCapturedAt,
        licenseEvidenceRawBytesHash: p.license.evidenceRawBytesHash,
        licenseLocation: p.license.licenseLocation,
        licenseName: p.license.name,
        restrictions: p.license.restrictions,
        publishedAt: p.publishedAt,
        retrievedAt: p.retrievedAt,
        observedAt: null,
        sourcePeriod: p.sourcePeriod,
        effectivePeriod: null,
        workerPopulation: p.workerPopulation,
        hoursDefinition: p.hoursDefinition,
        wagePage: p.wagePage,
        hoursPage: p.hoursPage,
        definitionPages: p.definitionPages,
        limitations: p.limitations,
      }
      const body = { selection, reference, sourceRevisionId: metadata.sourceRevisionId, source }
      result.push({
        ...body,
        pinHash: createHash('sha256')
          .update(canonicalJson({ policyVersion: 'decision-analysis-public-labor/1', ...body }))
          .digest('hex'),
      })
    }
    return structuredClone(result)
  }
}
