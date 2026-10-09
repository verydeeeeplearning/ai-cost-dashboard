import type { EnterpriseEvidenceWriteContext } from '@/application/enterprise/ports/evidence-unit-of-work'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { randomUUID } from 'node:crypto'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { j08QuoteFields, j08RevenueRows } from './enterprise-ui-j08-commercial-fields'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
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
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { RequestContext } from '@/application/platform/request-context'
import type { CustomerReviewMaterialReference } from '@/domain/enterprise/customer-review-materials'
/** Parent production fixture 구조를 전용 DB에 시연 자료로 고정한다. 초기 review와 평가를 미리 만들지 않는다. */
export async function seedJ08Materials(
  database: { db: PlatformDatabase },
  inputContext: RequestContext,
  organizationId: string,
  options: { readonly includeCommercial?: boolean } = {},
) {
  if (inputContext.actor.kind !== 'user') throw new Error('합성 user actor 필요')
  const userId = inputContext.actor.userId,
    context = { ...inputContext, now: new Date() },
    scope = { organizationId, dataMode: 'customer' as const },
    period = {
      start: '2026-10-01T00:00:00.000Z',
      end: context.now.toISOString(),
      timeZone: 'UTC',
    },
    hasher = new Sha256Hasher(),
    ids = { next: randomUUID },
    capabilities = enterpriseCapabilities({
      services: true,
      tca: true,
      values: true,
      measurements: true,
      commercial_contracts: true,
      revenue: true,
    })
  const service = await new BusinessServices({
    unitOfWork: new DrizzleEnterpriseUnitOfWork(database.db),
    hasher,
    ids,
    capabilities,
  }).create(context, {
    scope,
    fields: {
      name: '고객 모드 합성 자료 교체 시험 업무',
      purpose: '실제 고객 연결 없음',
      ownerRole: 'review_owner',
      consumerScope: '격리 시연',
      organizationalUnitId: null,
      effectivePeriod: period,
    },
  })
  const seedTypedInputs = async (amount: string, incremental = true, measurementBinding = true) => {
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
        createdBy: userId,
      },
      source = costFixture()
    const observationUow = new DrizzleEnterpriseObservationUnitOfWork(database.db),
      evidenceDeps = { uow: observationUow, clock: { now: () => now }, hasher, ids },
      evidenceContext = { ...scope, scope: 'organization' as const }
    const captureSynthetic = async (
      text: string,
      unit: string,
      bind = true,
      contractTarget?: { entityId: string; revisionId: string },
      transaction?: EnterpriseEvidenceWriteContext,
    ) => {
      const work = async (tx: EnterpriseEvidenceWriteContext) => {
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
              sourceKind: contractTarget ? 'commercial_contract' : 'synthetic_fixture',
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
            validFrom: '1970-01-01T00:00:00.000Z',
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
                  type: contractTarget ? 'commercial_contract' : 'business_service',
                  entityId: contractTarget?.entityId ?? service.service.id,
                  revisionId: contractTarget?.revisionId ?? service.revision.id,
                },
                status: 'exact',
                reviewedAs: 'general_reference',
                differences: ['SYNTHETIC_ONLY'],
                reason: 'Fixed synthetic source for this local service revision',
              },
              tx,
            )
          : null
        if (contractTarget)
          await new RecordEnterpriseApplicability(evidenceDeps).execute(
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
              reason: 'Same synthetic quote explicitly bound to this customer review service',
            },
            tx,
          )
        return {
          source,
          rights,
          capture,
          evidence,
          app,
          reference: app
            ? {
                ...evidenceContext,
                dataType: source.sourceKind,
                revisionId: evidence.id,
                applicabilityRevisionId: app.id,
              }
            : null,
        }
      }
      return transaction ? work(transaction) : observationUow.run(work)
    }
    const costEvidence = await captureSynthetic(
      JSON.stringify({
        amount,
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
        originalAmount: calculatedCost(Money.of(Decimal.parse(amount), 'USD')),
        servicePeriod: period,
        cashDate: period.start,
        evidence: [costEvidence.reference],
        assumptions: ['Explicit local synthetic amount; no live customer observation'],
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
        createdBy: userId,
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
        occurredAt: new Date(Date.parse(now) - 1000).toISOString(),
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
      captureSynthetic,
      definition,
      ledger,
      dataset: confirmed.revision,
      nativeSource,
      evidenceDeps,
      evidenceContext,
      costEvidence,
      measurementEvidence,
    }
  }
  const first = await seedTypedInputs('10'),
    second = await seedTypedInputs('20')
  const commercial = options.includeCommercial
    ? await (async () => {
        const contractId = randomUUID(),
          contractRevisionId = randomUUID(),
          contractIds = [contractId, contractRevisionId]
        const { commercialEvidence, contract } = await new DrizzleEnterpriseUnitOfWork(
          database.db,
        ).writeSnapshot(async (tx) => {
          const commercialEvidence = await first.captureSynthetic(
            JSON.stringify({
              status: 'quote',
              executedAt: null,
              paymentEvents: [],
              period,
              syntheticDependency: true,
            }),
            'USD',
            true,
            { entityId: contractId, revisionId: contractRevisionId },
            tx,
          )
          if (!commercialEvidence.reference)
            throw new Error('합성 견적의 고정 업무 근거가 필요합니다.')
          const contract = await new EnterpriseInvestments({
            unitOfWork: new DrizzleEnterpriseUnitOfWork(database.db),
            hasher,
            ids: { next: () => contractIds.shift() ?? randomUUID() },
            capabilities,
          }).reviseContract(
            context,
            {
              scope,
              expectedRevisionId: null,
              expectedGeneration: 0,
              fields: j08QuoteFields(period, commercialEvidence.reference),
            },
            tx,
          )
          return { commercialEvidence, contract }
        })
        const observations = new Observations({
          unitOfWork: new DrizzleEnterpriseObservationUnitOfWork(database.db),
          hasher,
          ids,
          capabilities,
          measurementParser: new EnterpriseMeasurementParser(),
          revenueParser: new EnterpriseRevenueParser(),
          recordObservationAudit: recordEnterpriseObservationAudit,
        })
        const segment = await observations.revise(context, {
          scope,
          expectedRevisionId: null,
          expectedGeneration: 0,
          fields: {
            recordKind: 'customer_segment',
            serviceId: service.service.id,
            name: '합성 검토 고객군',
            description: '개인정보 없는 격리 가정 자료',
            syntheticDependency: true,
          },
        })
        if (segment.revision.recordKind !== 'customer_segment')
          throw new Error('고정 합성 고객군이 필요합니다.')
        const revenueText = JSON.stringify(j08RevenueRows(period)),
          revenueEvidence = await first.captureSynthetic(revenueText, 'USD')
        const revenuePreview = await observations.previewRevenue(context, {
          scope,
          sourceText: revenueText,
          fields: {
            serviceId: service.service.id,
            definitionRevisionId: first.definition.id,
            segmentRevisionId: segment.revision.id,
            sourceRevisionId: revenueEvidence.source.id,
            mappingRevisionId: randomUUID(),
            parserVersion: 'enterprise-revenue-json/1',
            period,
            completeness: 'complete',
            missingScope: null,
            datumBasis: 'assumed',
            syntheticDependency: true,
          },
        })
        if (!revenuePreview) throw new Error('합성 매출 미리보기 저장이 필요합니다.')
        const revenueValid = await observations.validateRevenue(
          context,
          scope,
          revenuePreview.id,
          0,
        )
        if (!revenueValid?.validationHash) throw new Error('합성 매출 검증 hash가 필요합니다.')
        const revenue = await observations.confirmRevenue(context, {
          scope,
          importId: revenuePreview.id,
          expectedImportGeneration: 1,
          validationHash: revenueValid.validationHash,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
        if (revenue.revision.recordKind !== 'revenue_dataset')
          throw new Error('고정 합성 매출 자료가 필요합니다.')
        return {
          contract: contract.revision,
          revenue: revenue.revision,
          sourceIds: [commercialEvidence.source.id, revenueEvidence.source.id],
        }
      })()
    : null
  const economicInputs = options.includeCommercial
    ? { first: await seedTypedInputs('10', false), second: await seedTypedInputs('20', false) }
    : null
  const ref = (
    kind: CustomerReviewMaterialReference['kind'],
    revision: { id: string; payloadHash: string },
  ): CustomerReviewMaterialReference => ({
    kind,
    revisionId: revision.id,
    payloadHash: revision.payloadHash,
  })
  const publicReference = {
      kind: 'gpu_price' as const,
      revisionId: 'gpu-prices-2026-10',
      entryId: 'aws-h100-on-demand',
    },
    publicFixed = await new BundledEnterprisePublicEvidenceReader().readFixed(publicReference)
  if (!publicFixed || publicFixed.syntheticDependency)
    throw new Error('고정 공개 가격 참고자료가 필요합니다.')
  return {
    publicReferences: [{ reference: publicReference, fixed: publicFixed }],
    serviceId: service.service.id,
    period,
    candidates: [
      { label: '합성 증분 현금 10 USD', reference: ref('tca_ledger', first.ledger) },
      { label: '합성 증분 현금 20 USD 정정', reference: ref('tca_ledger', second.ledger) },
      {
        label: '합성 측정 자료 · 서버 필드 확인',
        reference: ref('measurement_dataset', first.dataset),
      },
      ...(economicInputs
        ? [
            {
              label: '합성 기간 비용 10 USD',
              reference: ref('tca_ledger', economicInputs.first.ledger),
            },
            {
              label: '합성 기간 비용 20 USD 정정',
              reference: ref('tca_ledger', economicInputs.second.ledger),
            },
          ]
        : []),
      ...(commercial
        ? [
            {
              label: '합성 견적 · 체결·지급 미확인',
              reference: ref('commercial_contract', commercial.contract),
            },
            {
              label: '합성 가정 매출 · 인식 7 USD·환불 2 USD',
              reference: ref('revenue_dataset', commercial.revenue),
            },
          ]
        : []),
    ],
    sourceIds: [
      first.costEvidence.source.id,
      second.costEvidence.source.id,
      first.nativeSource.id,
      ...(commercial?.sourceIds ?? []),
    ],
  }
}
