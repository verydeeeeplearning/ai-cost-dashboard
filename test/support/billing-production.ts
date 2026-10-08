import { randomUUID } from 'node:crypto'
import { createTestDatabase } from './db'
import { seedPlatformIdentity, ORG_ID, USER_ID } from './platform-db'
import { fixture as costFixture } from '../unit/domain/tca/ledger-fixture'
import { measurementDefinition } from './enterprise-measurements'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleBillingProductionUnitOfWork } from '@/infrastructure/db/billing-production-unit-of-work'
import { createBillingProductionRoutes } from '@/infrastructure/http/routes/enterprise-billing-scope-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { BillingProduction } from '@/application/enterprise/use-cases/billing-production'
import {
  billingDemoFixture,
  BILLING_DEMO_FIXTURE_IDS,
} from '@/infrastructure/enterprise/billing-demo-fixtures'
import { ArchivedBillingCsvParser1 } from '@/infrastructure/import/archives/billing-csv-1/billing-csv-parser'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createBillingConfirmationSignals } from '@/infrastructure/db/billing-confirmation-signals'
import type { BillingMappingFields } from '@/domain/enterprise/billing-scope-mapping'
export async function createBillingProductionFixture() {
  const database = await createTestDatabase()
  try {
    await seedPlatformIdentity(database)
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
      context = {
        actor: {
          kind: 'user' as const,
          userId: USER_ID,
          verifiedEmail: 'owner@example.com',
          memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
          platformRoles: [],
        },
        requestId: 'billing-production-synthetic',
        now: new Date('2026-11-01T00:00:00.000Z'),
      },
      now = () => context.now.toISOString(),
      ids = { next: randomUUID },
      hasher = new Sha256Hasher(),
      common = new DrizzleEnterpriseUnitOfWork(database.db),
      unitOfWork = new DrizzleBillingProductionUnitOfWork(database.db, now)
    const period = billingDemoFixture('B-CASH-BASE').period
    const service = await new BusinessServices({
      unitOfWork: common,
      ids,
      hasher,
      capabilities: enterpriseCapabilities({ services: true }),
    }).create(context, {
      scope,
      fields: {
        name: '합성 청구 비교',
        purpose: '격리 저장 검증',
        ownerRole: '시연 담당',
        consumerScope: '합성 업무',
        organizationalUnitId: null,
        effectivePeriod: period,
      },
    })
    const definitionInput = {
        ...measurementDefinition,
        ...scope,
        id: randomUUID(),
        entityId: randomUUID(),
        serviceId: service.service.id,
        period,
        reworkDeadline: '2026-11-30T00:00:00.000Z',
        createdBy: USER_ID,
        createdAt: now(),
      },
      definition = {
        ...definitionInput,
        payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
      }
    const source = costFixture(),
      meta = { ...scope, createdAt: now(), createdBy: USER_ID },
      boundaryInput = {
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
        reportingCurrency: 'USD',
        expectedInputs: [
          {
            key: source.ledger.lines[0]!.sourceLineKey,
            categoryId: 'model_api' as const,
            required: true,
          },
        ],
      },
      boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
    const inputLine = {
        ...source.ledger.lines[0]!,
        ...meta,
        id: randomUUID(),
        entityId: randomUUID(),
        economicEventId: randomUUID(),
        boundaryRevisionId: boundary.id,
        servicePeriod: period,
        cashDate: period.start,
        scope: { kind: 'unallocated' as const },
        originalAmount: calculatedCost(Money.of(Decimal.parse('25'), 'USD')),
      },
      line = { ...inputLine, payloadHash: computeTcaRevisionHash(inputLine) }
    const ledgerInput = {
        ...source.ledger,
        ...meta,
        id: randomUUID(),
        entityId: randomUUID(),
        boundaryRevisionId: boundary.id,
        lines: [line],
      },
      ledger = { ...ledgerInput, payloadHash: computeTcaRevisionHash(ledgerInput) }
    await common.writeSnapshot(async (tx) => {
      await tx.measurements.insertOutcomeDefinition(definition)
      await tx.costLedgers.insertLedger({
        ...scope,
        id: ledger.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: now(),
        updatedAt: now(),
        createdBy: USER_ID,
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
        throw new Error('ledger fixture CAS')
    })
    const deps = {
      unitOfWork,
      ids,
      hasher,
      clock: { now },
      capabilities: enterpriseCapabilities({ billing_scope: true }),
      parser: new ArchivedBillingCsvParser1(),
      fixtureReader: {
        get: billingDemoFixture,
        list: () =>
          BILLING_DEMO_FIXTURE_IDS.map((id) => {
            const { bytes, ...m } = billingDemoFixture(id)
            if (bytes.length === 0) throw new Error('Empty bundled billing fixture')
            return m
          }),
      },
    }
    const commands = new BillingProduction(deps),
      routes = createBillingProductionRoutes({
        ...deps,
        currentActor: { current: async () => context.actor },
        config: {
          database: {
            url: 'postgresql://fixture.invalid/local',
            unpooledUrl: null,
            host: 'fixture.invalid',
            poolMax: 1,
          },
          auth: {
            publishableKey: 'pk_test_fixture',
            secretKey: 'sk_test_fixture',
            webhookSigningSecret: null,
          },
          required: [],
          platformAdminEmails: [],
        },
        requestNow: () => context.now,
        requestId: randomUUID,
        now: () => 0,
        log: () => {},
        idempotency: { unitOfWork, store: new DrizzleIdempotencyStore(database.db), hasher },
      })
    const fields = (admissionIds: readonly string[]): BillingMappingFields => ({
      dataMode: 'demo',
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
      planLedgerRevisionId: ledger.id,
      boundaryRevisionId: boundary.id,
      definitionRevisionId: definition.id,
      selectedCostLineRevisionIds: [line.id],
      admissionIds,
      components: ['charge'],
      rowRules: [
        { sourceRecordId: 'synthetic-invoice-1', economicEventId: 'synthetic-billing-event-1' },
      ],
      outcomeDatasetRevisionId: null,
      valueRevisionIds: [],
      economicEvaluationRevisionId: null,
    })
    const confirmation = new ConfirmBillingImport(
      new DrizzleUnitOfWork(database.db, createBillingConfirmationSignals),
    )
    return {
      database,
      scope,
      context,
      deps,
      commands,
      routes,
      fields,
      service,
      definition,
      ledger,
      boundary,
      line,
      confirmation,
      unknownCost,
    }
  } catch (e) {
    await database.close()
    throw e
  }
}
