import 'server-only'
import { z } from 'zod'
import type { ScenarioInput7 } from '@/application/tca/documents'
import type { TcaLedgerView } from '@/application/tca/ledger-commands'
import type { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { PlatformError } from '@/application/platform/platform-errors'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import {
  createEnterpriseTcaRoutes,
  type EnterpriseTcaApiDependencies,
} from '@/infrastructure/http/routes/enterprise-tca-api'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import {
  costBoundaryRevisionSchema,
  costLedgerRevisionSchema,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import type { EnterpriseScope } from '@/domain/enterprise/context'

export interface PresentationTcaSeedDependencies extends EnterpriseTcaApiDependencies {
  readonly createDefaultScenario: Pick<CreateDefaultScenario, 'execute'>
}
export const presentationTcaLedgerViewSchema = z.strictObject({
  organizationId: z.uuid(),
  dataMode: z.literal('demo'),
  ledgerId: z.uuid(),
  generation: z.number().int().positive(),
  boundary: costBoundaryRevisionSchema,
  revision: costLedgerRevisionSchema,
})

/** 기존 입력7/TCA 엔진으로 preview와 불변 평가를 저장합니다. 구형 업무의 수치를 가져오지 않습니다. */
export async function seedPresentationTcaEvaluation(
  deps: PresentationTcaSeedDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly key: string
    readonly ledger: TcaLedgerView
  },
) {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const fixed = presentationTcaLedgerViewSchema.parse(investmentToJson(input.ledger))
  if (
    fixed.organizationId !== input.organizationId.toLowerCase() ||
    fixed.revision.entityId !== fixed.ledgerId ||
    fixed.revision.boundaryRevisionId !== fixed.boundary.id ||
    fixed.boundary.organizationId !== fixed.organizationId ||
    fixed.revision.organizationId !== fixed.organizationId ||
    fixed.boundary.dataMode !== 'demo' ||
    fixed.revision.dataMode !== 'demo'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const base = await deps.createDefaultScenario.execute()
  if (!base.ok) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const scenario: ScenarioInput7 = {
    ...base.value,
    schemaVersion: 7,
    periods: [],
    workloads: [],
    selection: {},
    baselineSelection: {},
    tca: {
      organizationId: fixed.organizationId,
      dataMode: 'demo',
      boundaryRevisionId: fixed.boundary.id,
      boundaryHash: fixed.boundary.payloadHash,
      ledgerRevisionId: fixed.revision.id,
      ledgerHash: fixed.revision.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
    },
  }
  const routes = createEnterpriseTcaRoutes(deps)
  const path = `/api/organizations/${fixed.organizationId}/enterprise/tca-evaluations`
  const params = { organizationId: fixed.organizationId }
  const preview = parseTcaResultDocument(
    await commands.send(
      routes.tcaPreview,
      `${path}/preview`,
      params,
      investmentToJson({ scenario }),
      'tca-preview',
      input.key,
    ),
  )
  const saved = z
    .strictObject({
      organizationId: z.uuid(),
      dataMode: z.literal('demo'),
      id: z.uuid(),
      createdBy: z.uuid(),
      createdAt: z.string(),
      document: z.unknown(),
    })
    .parse(
      await commands.send(
        routes.tcaFreeze,
        path,
        params,
        investmentToJson({ scenario, previewFingerprint: preview.fingerprint }),
        'tca-freeze',
        input.key,
      ),
    )
  const document = parseTcaResultDocument(saved.document)
  if (
    saved.organizationId !== fixed.organizationId ||
    document.fingerprint !== preview.fingerprint ||
    document.inputManifest.ledgerRevisionId !== fixed.revision.id ||
    document.inputManifest.boundaryRevisionId !== fixed.boundary.id
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return { ...saved, document }
}
