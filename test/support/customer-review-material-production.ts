import { randomUUID } from 'node:crypto'
import { createTestDatabase } from './db'
import { seedPlatformIdentity, ORG_ID, USER_ID } from './platform-db'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleCustomerReviewUnitOfWork } from '@/infrastructure/db/customer-review-unit-of-work'
import { DrizzleCustomerReviewMaterialUnitOfWork } from '@/infrastructure/db/customer-review-material-unit-of-work'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createCustomerReviewMaterialRoutes } from '@/infrastructure/http/routes/enterprise-customer-review-materials-api'
import { fixture as costFixture } from '../unit/domain/tca/ledger-fixture'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { measurementDefinition, outcomeRow } from './enterprise-measurements'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
export async function createCustomerReviewMaterialProduction() {
  const database = await createTestDatabase()
  try {
    await seedPlatformIdentity(database)
    const scope = { organizationId: ORG_ID, dataMode: 'customer' as const },
      context = {
        actor: {
          kind: 'user' as const,
          userId: USER_ID,
          verifiedEmail: 'owner@example.com',
          memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
          platformRoles: [],
        },
        requestId: 'synthetic-local-customer-material',
        now: new Date('2026-11-01T00:00:00.000Z'),
      },
      period = {
        start: '2026-10-01T00:00:00.000Z',
        end: '2026-11-01T00:00:00.000Z',
        timeZone: 'UTC',
      },
      hasher = new Sha256Hasher(),
      ids = { next: randomUUID },
      capabilities = enterpriseCapabilities({
        services: true,
        tca: true,
        values: true,
        measurements: true,
      }),
      unitOfWork = new DrizzleCustomerReviewMaterialUnitOfWork(database.db, capabilities)
    const service = await new BusinessServices({
      unitOfWork: new DrizzleEnterpriseUnitOfWork(database.db),
      hasher,
      ids,
      capabilities,
    }).create(context, {
      scope,
      fields: {
        name: 'Local synthetic material service',
        purpose: 'No live customer data',
        ownerRole: 'review_owner',
        consumerScope: 'synthetic local only',
        organizationalUnitId: null,
        effectivePeriod: period,
      },
    })
    const initial = await new CreateEnterpriseCustomerReview(ids, {
      unitOfWork: new DrizzleCustomerReviewUnitOfWork(database.db),
      hasher,
    }).execute(context, { scope, fixtureId: 'PF-Q4', logicalCommandId: randomUUID() })
    const deps = {
      unitOfWork,
      hasher,
      ids,
      customerReviewWriterEnabled: true,
      currentActor: { current: async () => context.actor },
      config: {
        database: {
          url: 'postgresql://fixture.invalid/local',
          host: 'fixture.invalid',
          poolMax: 1,
          unpooledUrl: null,
        },
        auth: { publishableKey: 'pk_mock', secretKey: 'sk_mock', webhookSigningSecret: null },
        required: [],
        platformAdminEmails: [],
      },
      requestNow: () => context.now,
      requestId: randomUUID,
      now: () => 0,
      log: () => {},
    }
    const routes = createCustomerReviewMaterialRoutes(deps),
      fields = (generation = 0, revisionId: string | null = null) => ({
        serviceId: service.service.id,
        period,
        expectedRevisionId: revisionId,
        expectedGeneration: generation,
        changes: [
          {
            requirementKey: initial.requirements.find((n) => n.disposition === 'required')!.key,
            references: [],
          },
        ],
      })
    const seedTypedInputs = async (incremental = true, measurementBinding = true) => {
      const common = new DrizzleEnterpriseUnitOfWork(database.db),
        now = context.now.toISOString(),
        meta = {
          ...scope,
          id: randomUUID(),
          entityId: randomUUID(),
          revisionNo: 1,
          parentRevisionId: null,
          schemaVersion: 1,
          createdAt: now,
          createdBy: USER_ID,
        },
        source = costFixture()
      const observationUow = new DrizzleEnterpriseObservationUnitOfWork(database.db),
        evidenceDeps = { uow: observationUow, clock: { now: () => now }, hasher, ids },
        evidenceContext = { ...scope, scope: 'organization' as const }
      const captureSynthetic = async (text: string, unit: string, bind = true) =>
        observationUow.run(async (tx) => {
          const location = `document:material-synthetic:${randomUUID()}`,
            bytes = new TextEncoder().encode(text),
            rawBytesHash = await hasher.sha256Hex(text)
          const { source } = await new ReviseEnterpriseEvidence(evidenceDeps).execute(
            context.actor,
            evidenceContext,
            {
              sourceId: null,
              expected: { revisionId: null, generation: 0 },
              correction: null,
              fields: {
                sourceKind: 'synthetic_fixture',
                publisher: 'Local material acceptance fixture',
                sourceLocation: location,
                accessMethod: 'upload',
                sourceUnit: unit,
                sourceSchemaVersion: 'synthetic-native-json/1',
                catalogSourceId: null,
              },
            },
            tx,
          )
          const rights = await new ReviewEnterpriseSourceRights(evidenceDeps).execute(
            context.actor,
            evidenceContext,
            source.id,
            {
              evidenceLocation: 'document:synthetic-material-policy',
              permissions: {
                read: 'allowed',
                store: 'allowed',
                process: 'allowed',
                internal_report: 'allowed',
                external_report: 'denied',
                redistribute: 'denied',
              },
              validFrom: now,
              validUntil: null,
              attribution: 'Local synthetic fixture; no customer connection',
              restrictions: ['SYNTHETIC_ONLY'],
            },
            { revisionId: null, generation: 0 },
            tx,
          )
          await new ChangeEnterpriseEvidenceState(evidenceDeps).execute(
            context.actor,
            evidenceContext,
            source.id,
            { state: 'available', reasonCode: 'SYNTHETIC_LOCAL_FIXTURE' },
            { revisionId: null, generation: 0 },
            tx,
          )
          const { capture, evidence } = await new RecordEnterpriseEvidence(evidenceDeps).execute(
            context.actor,
            evidenceContext,
            {
              sourceRevisionId: source.id,
              rightsRevisionId: rights.id,
              capture: {
                mode: 'stored',
                sourceLocation: location,
                storageLocation: `native:${rawBytesHash}`,
                bodyStored: true,
                rawBytesHash,
                capturedAt: now,
                mimeType: 'application/json',
                encoding: 'utf-8',
                byteLength: bytes.length,
              },
              storage: { kind: 'native' },
              fields: {
                obtainedBy: 'estimated',
                method: 'Explicit local synthetic fixture',
                population: 'Synthetic material acceptance only',
                measurementBoundary: 'No live customer observation',
                originalUnit: unit,
                completeness: 'complete',
                missingScope: null,
                referenceRevisionId: null,
                syntheticDependency: true,
              },
            },
            bytes,
            tx,
          )
          const app = bind
            ? await new RecordEnterpriseApplicability(evidenceDeps).execute(
                context.actor,
                evidenceContext,
                {
                  evidenceContext,
                  evidenceRevisionId: evidence.id,
                  target: {
                    type: 'business_service',
                    entityId: service.service.id,
                    revisionId: service.revision.id,
                  },
                  status: 'exact',
                  reviewedAs: 'general_reference',
                  differences: ['SYNTHETIC_ONLY'],
                  reason: 'Fixed synthetic source for this local service revision',
                },
                tx,
              )
            : null
          return {
            source,
            rights,
            capture,
            evidence,
            app,
            reference: app
              ? {
                  ...evidenceContext,
                  dataType: 'synthetic_fixture' as const,
                  revisionId: evidence.id,
                  applicabilityRevisionId: app.id,
                }
              : null,
          }
        })
      const costEvidence = await captureSynthetic(
        JSON.stringify({
          amount: '10',
          currency: 'USD',
          basis: incremental ? 'incremental_cash' : 'period_cost',
          period,
          syntheticDependency: true,
        }),
        'USD',
      )
      if (!costEvidence.reference) throw new Error('Cost fixture requires actual fixed binding')
      const b = {
          ...source.boundary,
          ...meta,
          id: randomUUID(),
          entityId: randomUUID(),
          target: {
            type: 'service' as const,
            serviceId: service.service.id,
            serviceRevisionId: service.revision.id,
          },
          period,
          recognitionBasis: incremental ? ('nominal_cash' as const) : ('period_cost' as const),
          reportingCurrency: 'USD',
          categoryScope: source.boundary.categoryScope.map((v) => ({
            ...v,
            status: v.categoryId === 'model_api' ? ('included' as const) : ('unknown' as const),
            reason: null,
          })),
          expectedInputs: [
            { key: 'synthetic-incremental-cash', categoryId: 'model_api' as const, required: true },
          ],
        },
        boundary = { ...b, payloadHash: computeTcaRevisionHash(b) }
      const l = {
          ...source.ledger.lines[0]!,
          ...meta,
          id: randomUUID(),
          entityId: randomUUID(),
          boundaryRevisionId: boundary.id,
          sourceLineKey: 'synthetic-incremental-cash',
          economicEventId: randomUUID(),
          tags: ['incremental_cash'],
          originalAmount: calculatedCost(Money.of(Decimal.parse('10'), 'USD')),
          servicePeriod: period,
          cashDate: period.start,
          evidence: [costEvidence.reference],
          assumptions: ['Explicit local synthetic 10 USD; no live customer observation'],
        },
        line = { ...l, payloadHash: computeTcaRevisionHash(l) },
        v = {
          ...source.ledger,
          ...meta,
          id: randomUUID(),
          entityId: randomUUID(),
          boundaryRevisionId: boundary.id,
          lines: [line],
        },
        ledger = { ...v, payloadHash: computeTcaRevisionHash(v) }
      const d = {
          ...measurementDefinition,
          ...meta,
          id: randomUUID(),
          entityId: randomUUID(),
          serviceId: service.service.id,
          period,
          reworkDeadline: now,
        },
        definition = { ...d, payloadHash: enterpriseMeasurementRevisionHash(d) }
      await common.writeSnapshot(async (tx) => {
        await tx.measurements.insertOutcomeDefinition(definition)
        await tx.costLedgers.insertLedger({
          ...scope,
          id: ledger.entityId,
          currentRevisionId: null,
          generation: 0,
          createdBy: USER_ID,
          createdAt: now,
          updatedAt: now,
        })
        await tx.costLedgers.insertBoundaryRevision(boundary)
        await tx.costLedgers.insertCostLineRevision(line)
        if (
          !(await tx.costLedgers.saveLedgerRevision(scope, {
            revision: ledger,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }))
        )
          throw new Error('seed ledger CAS')
      })
      const row = outcomeRow({
          serviceId: service.service.id,
          definitionRevisionId: definition.id,
          period,
        }),
        sourceText = JSON.stringify([row]),
        measurementEvidence = await captureSynthetic(sourceText, 'item', measurementBinding),
        nativeSource = measurementEvidence.source
      const observations = new Observations({
          unitOfWork: observationUow,
          hasher,
          ids,
          capabilities,
          measurementParser: new EnterpriseMeasurementParser(),
          revenueParser: new EnterpriseRevenueParser(),
          recordObservationAudit: recordEnterpriseObservationAudit,
        }),
        preview = await observations.previewMeasurement(context, {
          scope,
          fields: {
            serviceId: service.service.id,
            definitionRevisionId: definition.id,
            measurementKind: 'outcome',
            sourceRevisionId: nativeSource.id,
            mappingRevisionId: randomUUID(),
            parserVersion: 'enterprise-measurement-json/1',
            period,
            populationId: definition.populationId,
            unit: definition.unit,
            cohort: {
              cohortId: 'material-synthetic-cohort',
              basis: 'cohort_complete',
              closed: true,
              observedUntil: now,
              expectedPopulationCount: '1',
            },
            datumBasis: 'assumed',
            provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
            completeness: { kind: 'complete' },
          },
          sourceText,
          sourceLocation: nativeSource.sourceLocation,
        })
      const valid = await observations.validateMeasurement(context, {
        scope,
        importId: preview.import.id,
        expectedGeneration: 0,
        mappingRevisionId: preview.import.mappingRevisionId,
      })
      const confirmed = await observations.confirmMeasurement(context, {
        scope,
        importId: preview.import.id,
        expectedImportGeneration: 1,
        validationHash: valid.validationHash,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      return {
        ledger,
        dataset: confirmed.revision,
        nativeSource,
        evidenceDeps,
        evidenceContext,
        costEvidence,
        measurementEvidence,
      }
    }
    return {
      database,
      scope,
      context,
      period,
      service,
      initial,
      deps,
      routes,
      fields,
      seedTypedInputs,
    }
  } catch (e) {
    await database.close()
    throw e
  }
}
