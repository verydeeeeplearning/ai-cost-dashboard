import 'server-only'
import { z } from 'zod'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  decisionCaseSchema,
  decisionCaseRevisionSchema,
  alternativeRevisionSchema,
} from '@/infrastructure/persistence/decision-case-schema'
import {
  createEnterpriseDecisionRoutes,
  type EnterpriseDecisionApiDependencies,
} from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createPresentationSeedCommands } from './presentation-seed-commands'

/** 저장·preview·고정을 기존 HTTP 명령으로 이어 갑니다. 계산 결과를 입력받지 않습니다. */
export async function seedPresentationDecisionDraft(
  deps: EnterpriseDecisionApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly key: string
    readonly fields: DecisionCaseFieldsDto
  },
) {
  if (!deps.idempotency) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const routes = createEnterpriseDecisionRoutes(deps)
  const organizationId = input.organizationId.toLowerCase()
  const base = `/api/organizations/${organizationId}/enterprise/decision-cases`
  const view = z
    .object({
      decisionCase: decisionCaseSchema,
      revision: decisionCaseRevisionSchema,
      alternatives: z.array(alternativeRevisionSchema),
      currentDecisionRecordId: z.uuid().nullable(),
    })
    .parse(
      await commands.send(
        routes.casesCreate,
        base,
        { organizationId },
        {
          dataMode: 'demo',
          ...input.fields,
        },
        'decision-case',
        input.key,
      ),
    )
  if (
    view.revision.organizationId !== organizationId ||
    view.revision.dataMode !== 'demo' ||
    view.decisionCase.organizationId !== organizationId ||
    view.decisionCase.dataMode !== 'demo' ||
    view.revision.entityId !== view.decisionCase.id ||
    view.decisionCase.currentRevisionId !== view.revision.id ||
    view.alternatives.some(
      (row) =>
        row.caseRevisionId !== view.revision.id ||
        row.organizationId !== organizationId ||
        row.dataMode !== 'demo',
    )
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return view
}

export async function seedPresentationDecision(
  deps: EnterpriseDecisionApiDependencies,
  input: Parameters<typeof seedPresentationDecisionDraft>[1],
) {
  const view = await seedPresentationDecisionDraft(deps, input)
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const routes = createEnterpriseDecisionRoutes(deps)
  const organizationId = input.organizationId.toLowerCase()
  const base = `/api/organizations/${organizationId}/enterprise/decision-cases`
  const params = { organizationId, caseId: view.decisionCase.id }
  const caseBase = `${base}/${view.decisionCase.id}`
  const body = { dataMode: 'demo', expectedCaseRevisionId: view.revision.id }
  const preview = z
    .object({ caseRevisionId: z.uuid(), previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/) })
    .parse(
      await commands.send(
        routes.decisionPreview,
        `${caseBase}/evaluations/preview`,
        params,
        body,
        'decision-preview',
        input.key,
      ),
    )
  if (preview.caseRevisionId !== view.revision.id) throw new PlatformError('INTEGRITY_VIOLATION')
  const evaluation = z
    .object({
      id: z.uuid(),
      organizationId: z.uuid(),
      dataMode: z.literal('demo'),
      caseRevisionId: z.uuid(),
      document: z.object({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
    })
    .parse(
      await commands.send(
        routes.decisionFreeze,
        `${caseBase}/evaluations`,
        params,
        {
          ...body,
          previewFingerprint: preview.previewFingerprint,
        },
        'decision-evaluation',
        input.key,
      ),
    )
  if (
    evaluation.organizationId !== organizationId ||
    evaluation.caseRevisionId !== view.revision.id
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return { ...view, evaluation }
}
