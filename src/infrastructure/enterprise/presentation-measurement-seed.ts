import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type {
  MeasurementDatasetRevision,
  MeasurementCompleteness,
  MeasurementKind,
} from '@/domain/enterprise/measurement-dataset'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  createEnterpriseObservationRoutes,
  type EnterpriseObservationApiDependencies,
} from '@/infrastructure/http/routes/enterprise-observations-api'
import {
  measurementImportSchema,
  measurementDatasetRevisionSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import type { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'

export interface PresentationMeasurementSeedContext extends EnterpriseScope {
  readonly sessionId: string
  readonly datasetVersion: string
  readonly origin: string
}
export async function presentationMeasurementMappingId(
  hasher: Hasher,
  input: PresentationMeasurementSeedContext,
  key: string,
) {
  const hash = await createPresentationSeedCommands(hasher, input).stable(
    'measurement-mapping',
    key,
  )
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`
}
export interface PresentationMeasurementView {
  readonly revision: MeasurementDatasetRevision
  readonly generation: number
  readonly syntheticDependency: boolean
}

/** 일반 관측 API가 실제 원문을 해시·검증하고 확정합니다. 결과 건수를 주입하지 않습니다. */
export async function seedPresentationMeasurement(
  deps: EnterpriseObservationApiDependencies,
  input: PresentationMeasurementSeedContext & {
    readonly key: string
    readonly definition: OutcomeDefinitionRevision
    readonly source: Awaited<ReturnType<typeof seedPresentationAssumptionEvidence>>
    readonly mappingRevisionId: string
    readonly kind: MeasurementKind
    readonly unit: MeasurementDatasetRevision['unit']
    readonly records: readonly EnterpriseMeasurement[]
    readonly cohort: MeasurementDatasetRevision['cohort']
    readonly completeness?: MeasurementCompleteness
    readonly previous?: PresentationMeasurementView
  },
): Promise<PresentationMeasurementView> {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  if (
    input.definition.organizationId !== scope.organizationId ||
    input.definition.dataMode !== 'demo' ||
    input.source.source.context.scope !== 'organization' ||
    input.source.source.context.organizationId !== scope.organizationId ||
    input.source.source.context.dataMode !== 'demo'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const routes = createEnterpriseObservationRoutes(deps)
  const base = `/api/organizations/${scope.organizationId}/enterprise/measurement-imports`
  const params = { organizationId: scope.organizationId }
  const sourceText = JSON.stringify(input.records)
  const preview = z.object({ import: measurementImportSchema }).parse(
    await commands.send(
      routes.measurementPreview,
      base,
      params,
      {
        dataMode: 'demo',
        sourceText,
        sourceLocation: input.source.source.sourceLocation,
        fields: {
          serviceId: input.definition.serviceId,
          definitionRevisionId: input.definition.id,
          measurementKind: input.kind,
          sourceRevisionId: input.source.source.id,
          mappingRevisionId: input.mappingRevisionId,
          parserVersion: 'enterprise-measurement-json/1',
          period: input.definition.period,
          populationId: input.definition.populationId,
          unit: input.unit,
          cohort: input.cohort,
          datumBasis: 'assumed',
          provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
          completeness: input.completeness ?? { kind: 'complete' },
        },
      },
      'measurement-preview',
      input.key,
    ),
  ).import
  const importParams = { ...params, importId: preview.id }
  const validated = z
    .strictObject({
      importId: z.uuid(),
      generation: z.number().int().positive(),
      validationHash: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .parse(
      await commands.send(
        routes.measurementValidate,
        `${base}/${preview.id}/validate`,
        importParams,
        {
          dataMode: 'demo',
          expectedGeneration: preview.generation,
          mappingRevisionId: input.mappingRevisionId,
        },
        'measurement-validate',
        input.key,
      ),
    )
  const result = z
    .strictObject({
      revision: measurementDatasetRevisionSchema,
      generation: z.number().int().positive(),
      syntheticDependency: z.boolean(),
    })
    .parse(
      await commands.send(
        routes.measurementConfirm,
        `${base}/${preview.id}/confirm`,
        importParams,
        {
          dataMode: 'demo',
          ...(input.previous ? { datasetId: input.previous.revision.entityId } : {}),
          expectedImportGeneration: validated.generation,
          validationHash: validated.validationHash,
          expectedRevisionId: input.previous?.revision.id ?? null,
          expectedGeneration: input.previous?.generation ?? 0,
        },
        'measurement-confirm',
        input.key,
      ),
    )
  if (
    result.revision.organizationId !== scope.organizationId ||
    result.revision.dataMode !== 'demo' ||
    result.revision.definitionRevisionId !== input.definition.id ||
    result.revision.sourceHash !== (await deps.hasher.sha256Hex(sourceText)) ||
    result.revision.measurementKind !== input.kind ||
    result.revision.datumBasis !== 'assumed' ||
    !result.syntheticDependency
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return result
}
