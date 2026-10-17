import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope, EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseApplicabilityTarget } from '@/domain/enterprise/evidence-source'
import { assertSameEvidenceContext } from '@/domain/enterprise/evidence-source'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
import {
  enterpriseEvidenceSourceSchema,
  enterpriseEvidenceRightsSchema,
  enterpriseEvidenceCaptureRevisionSchema,
  enterpriseEvidenceRevisionSchema,
  enterpriseApplicabilityRevisionSchema,
  enterpriseSourceStateSchema,
} from '@/infrastructure/persistence/enterprise-evidence-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { createEnterpriseAssumptionDocumentRoute } from '@/infrastructure/http/routes/enterprise-assumption-documents-api'

/** 자체 작성한 계획 입력의 출처입니다. 관측이나 체결 계약으로 승격하지 않습니다. */
export async function seedPresentationAssumptionEvidence(
  deps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly key: string
    readonly title: string
    readonly unit: string
    readonly population: string
    readonly boundary: string
    readonly target: EnterpriseApplicabilityTarget
  },
) {
  if (!deps.idempotency) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const context = {
    scope: 'organization' as const,
    organizationId: input.organizationId.toLowerCase(),
    dataMode: 'demo' as const,
  }
  const routes = createEnterpriseEvidenceRoutes(deps)
  const base = '/api/enterprise/evidence'
  const sourceLocation = `document:presentation:${(await commands.stable('evidence-document', input.key)).slice(0, 32)}`
  const source = z
    .strictObject({ source: enterpriseEvidenceSourceSchema, superseded: z.null() })
    .parse(
      await commands.send(
        routes.evidenceRevise,
        `${base}/sources`,
        {},
        {
          context,
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: {
            sourceKind: 'user_assumption',
            publisher: input.title,
            sourceLocation,
            accessMethod: 'link',
            sourceUnit: input.unit,
            sourceSchemaVersion: input.datasetVersion,
            catalogSourceId: null,
          },
        },
        'assumption-source',
        input.key,
      ),
    ).source
  assertSameEvidenceContext(context, source.context)
  const rights = enterpriseEvidenceRightsSchema.parse(
    await commands.send(
      routes.evidenceReviewRights,
      `${base}/sources/${source.id}/rights`,
      { sourceRevisionId: source.id },
      {
        context,
        expected: { revisionId: null, generation: 0 },
        review: {
          evidenceLocation: sourceLocation,
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'allowed',
            internal_report: 'allowed',
            external_report: 'allowed',
            redistribute: 'allowed',
          },
          validFrom: null,
          validUntil: null,
          attribution: '한빛서비스 계획 입력',
          restrictions: [
            '자체 작성한 계획 입력에만 적용합니다. 외부 자료나 실제 고객 원문 이용권을 포함하지 않습니다.',
          ],
        },
      },
      'assumption-rights',
      input.key,
    ),
  )
  const state = enterpriseSourceStateSchema.parse(
    await commands.send(
      routes.evidenceChangeState,
      `${base}/sources/${source.id}/state`,
      { sourceRevisionId: source.id },
      {
        context,
        expected: { revisionId: null, generation: 0 },
        state: 'available',
        reasonCode: 'OWNED_PLANNING_INPUT',
      },
      'assumption-state',
      input.key,
    ),
  )
  const { evidence, capture } = z
    .strictObject({
      evidence: enterpriseEvidenceRevisionSchema,
      capture: enterpriseEvidenceCaptureRevisionSchema,
    })
    .parse(
      await commands.send(
        createEnterpriseAssumptionDocumentRoute(deps),
        `${base}/assumption-documents`,
        {},
        {
          context,
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          document: JSON.stringify(
            {
              datasetVersion: input.datasetVersion,
              title: input.title,
              unit: input.unit,
              population: input.population,
              boundary: input.boundary,
              target: input.target,
              provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
            },
            null,
            2,
          ),
          fields: {
            obtainedBy: 'estimated',
            method: `계획 입력: ${input.title}`,
            population: input.population,
            measurementBoundary: input.boundary,
            originalUnit: input.unit,
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        'assumption-evidence',
        input.key,
      ),
    )
  const applicability = enterpriseApplicabilityRevisionSchema.parse(
    await commands.send(
      routes.evidenceRecordApplicability,
      `${base}/applicability`,
      {},
      {
        context,
        review: {
          evidenceContext: context,
          evidenceRevisionId: evidence.id,
          target: input.target,
          status: 'exact',
          reviewedAs: 'general_reference',
          differences: [],
          reason: `${input.title}의 동일 기간·단위·대상에만 사용하는 계획 가정입니다.`,
        },
      },
      'assumption-applicability',
      input.key,
    ),
  )
  for (const row of [state, evidence, capture, applicability])
    assertSameEvidenceContext(context, row.context)
  if (
    rights.sourceRevisionId !== source.id ||
    evidence.sourceRevisionId !== source.id ||
    evidence.rightsRevisionId !== rights.id ||
    applicability.evidenceRevisionId !== evidence.id
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const ref: EnterpriseEvidenceRef = {
    ...context,
    dataType: 'user_assumption',
    revisionId: evidence.id,
    applicabilityRevisionId: applicability.id,
  }
  return { source, rights, state, capture, evidence, applicability, ref }
}
