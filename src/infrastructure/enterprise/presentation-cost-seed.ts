import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  TcaAssumptionLineFields,
  TcaBoundaryFields,
  TcaLedgerView,
} from '@/application/tca/ledger-commands'
import type { TcaUnitChargeFields } from '@/application/tca/unit-charge-source'
import type {
  EnterpriseScope,
  EnterprisePeriod,
  EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import { TCA_CATEGORIES, type TcaCategory } from '@/domain/tca/cost-boundary-revision'
import { TCA_LEGACY_COMPONENTS } from '@/domain/tca/cost-line'
import { calculatedCost, unknownCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createSharedResourceLedgerRoutes } from '@/infrastructure/http/routes/tca-shared-resource-ledgers-api'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createPublicFixedFxRoutes } from '@/infrastructure/http/routes/enterprise-public-fixed-fx-api'
import { resourceAllocationRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { enterpriseApplicabilityRevisionSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import type { seedPresentationResourceCases } from './presentation-resource-seed'
import type { seedPresentationContractCases } from './presentation-contract-seed'
import {
  seedPresentationTcaEvaluation,
  presentationTcaLedgerViewSchema,
  type PresentationTcaSeedDependencies,
} from './presentation-tca-seed'

type PreparedEvaluation = {
  readonly key: string
  readonly ledger: TcaLedgerView
  readonly evaluation: Awaited<ReturnType<typeof seedPresentationTcaEvaluation>>
}
type PreparedCase = {
  readonly catalogKey: string
  readonly serviceId: string
  readonly evaluations: readonly PreparedEvaluation[]
}

/** 원시 비용·범위·정책만 입력하며 합계·환산·배부는 기존 엔진이 계산합니다. */
export async function seedPresentationCostCases(
  deps: PresentationTcaSeedDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  fxDeps: Parameters<typeof createPublicFixedFxRoutes>[0],
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly resources: Awaited<ReturnType<typeof seedPresentationResourceCases>>
    readonly contracts: Awaited<ReturnType<typeof seedPresentationContractCases>>
  },
): Promise<readonly PreparedCase[]> {
  const dataset = readPresentationDataset()
  if (input.datasetVersion !== dataset.version) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const services = new Map(input.services.map((row) => [row.key, row]))
  if (
    services.size !== 12 ||
    input.services.length !== 12 ||
    new Set(input.services.map((row) => row.entityId)).size !== 12
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const context = {
    actor: await deps.currentActor.current(),
    requestId: deps.requestId(),
    now: deps.requestNow?.() ?? new Date(),
  }
  const pool = input.resources.find((row) => row.catalogKey === 'CS-D05')?.pool
  const contracts = input.contracts.find((row) => row.catalogKey === 'CS-E03')
  if (!pool || !contracts || contracts.contracts.length !== 2) throw new PlatformError('NOT_FOUND')
  await deps.unitOfWork.readSnapshot(async (tx) => {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    for (const row of dataset.services) {
      const pin = services.get(row.key)!
      const identity = await tx.services.getById(scope, pin.entityId)
      const fixed = await tx.services.getRevision(scope, pin.revisionId)
      if (
        !identity ||
        identity.archivedAt !== null ||
        !fixed ||
        fixed.entityId !== pin.entityId ||
        fixed.name !== row.name
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const resource = await tx.resources.getRevision(scope, pool.revision.id)
    if (!resource || resource.payloadHash !== pool.revision.payloadHash || resource.kind !== 'gpu')
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const value of contracts.contracts) {
      const fixed = await tx.commercialContracts.getRevision(scope, value.revision.id)
      if (
        !fixed ||
        fixed.payloadHash !== value.revision.payloadHash ||
        fixed.status !== 'hypothesis'
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  })
  const routes = createEnterpriseTcaLedgerRoutes(deps)
  const params = { organizationId: scope.organizationId }
  const base = `/api/organizations/${scope.organizationId}/enterprise`
  const month = (start: string, end: string): EnterprisePeriod => ({
    start: `${start}-01T00:00:00+09:00`,
    end: `${end}-01T00:00:00+09:00`,
    timeZone: 'Asia/Seoul',
  })
  const october = month('2026-10', '2026-11')
  const prepared: PreparedCase[] = []
  for (const definition of dataset.cases.filter((row) => row.family === 'C')) {
    const service = services.get(definition.serviceKey)!
    const key = definition.key
    const evidence = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: `${key}:cost-scope`,
      title: definition.title,
      unit: key === 'CS-C05' ? 'USD/KRW' : 'KRW',
      population: `${input.sessionId}:${definition.serviceKey}`,
      boundary: JSON.stringify({
        condition: definition.conditionSummary,
        costBasis: 'planning_assumption',
        apiOnly: key === 'CS-C01' ? { api: '350000', review: null, operations: null } : null,
        sharedGpu:
          key === 'CS-C04'
            ? investmentToJson({
                entityId: pool.identity.id,
                revisionId: pool.revision.id,
                sourceCostLine: pool.revision.costLines[0],
              })
            : null,
        foreignCost:
          key === 'CS-C05'
            ? {
                originalAmount: '1000',
                originalCurrency: 'USD',
                reportingCurrency: 'KRW',
                fixedReference: 'ecb-fx-2026-10-09',
              }
            : null,
        construction:
          key === 'CS-C02'
            ? {
                amount: '12000000',
                months: 24,
                cashAt: october.start,
                legalAccountingConfirmed: false,
              }
            : null,
        transition:
          key === 'CS-C03'
            ? {
                contracts: contracts.contracts.map((row) => ({
                  revisionId: row.revision.id,
                  hash: row.revision.payloadHash,
                })),
                overlapMonths: 1,
                migrationCost: '200000',
                terminationCost: '2000000',
              }
            : null,
        missingCosts:
          key === 'CS-C06'
            ? {
                api: '300000',
                operations: '200000',
                security: null,
                training: null,
                followupSecurity: '120000',
                followupTraining: '80000',
              }
            : null,
      }),
      target: {
        type: 'business_service',
        entityId: service.entityId,
        revisionId: service.revisionId,
      },
    })
    const line = (
      name: string,
      categoryId: TcaCategory,
      amount: string | null,
      period = october,
      extra: Partial<TcaAssumptionLineFields> = {},
    ): TcaAssumptionLineFields => ({
      sourceLineKey: `${key}:${name}`,
      categoryId,
      legacyComponent: TCA_LEGACY_COMPONENTS[categoryId][0],
      tags: [`presentation-cost/${key}`],
      chargeType: 'charge',
      originalAmount:
        amount === null
          ? unknownCost('COST_INPUT_UNCONFIRMED', [name])
          : calculatedCost(Money.of(Decimal.parse(amount), 'KRW')),
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: period,
      cashDate: null,
      recognitionPolicy: 'as_reported',
      recurrence: 'recurring',
      inclusion: 'separate',
      includedInLineKey: null,
      scope: { kind: 'unallocated' },
      ownerRole: '업무운영',
      taxRecoverable: null,
      evidence: [evidence.ref],
      assumptions: [
        '업무·기간·항목에 한정한 계획 입력입니다. 지급·실현 절감·회계 승인을 뜻하지 않습니다.',
      ],
      ...extra,
    })
    const boundary = (
      period: EnterprisePeriod,
      categories: readonly TcaCategory[],
      extra: Partial<TcaBoundaryFields> = {},
    ): TcaBoundaryFields => ({
      target: {
        type: 'service',
        serviceId: service.entityId,
        serviceRevisionId: service.revisionId,
      },
      period,
      reportingCurrency: 'KRW',
      recognitionBasis: 'period_cost',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'exclude',
      fxPolicyRevisionId: null,
      allocationPolicyRevisionId: null,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status: categories.includes(categoryId) ? 'included' : 'excluded',
        reason: categories.includes(categoryId)
          ? null
          : `${definition.title}에서 지정한 비용 항목의 비교 범위 밖입니다. 전체 운영비가 없다는 뜻이 아닙니다.`,
        ownerRole: '업무운영',
      })),
      expectedInputs: [],
      ...extra,
    })
    const evaluations: PreparedEvaluation[] = []
    const evaluate = async (label: string, ledger: TcaLedgerView) => {
      const evaluation = await seedPresentationTcaEvaluation(deps, {
        ...input,
        key: `${key}:${label}`,
        ledger,
      })
      evaluations.push({ key: label, ledger, evaluation })
      return ledger
    }
    const save = async (
      label: string,
      value: TcaBoundaryFields,
      lines: readonly TcaAssumptionLineFields[],
      previous?: TcaLedgerView,
      unitCharges: readonly TcaUnitChargeFields[] = [],
    ) => {
      const ledger = presentationTcaLedgerViewSchema.parse(
        await commands.send(
          previous ? routes.tcaLedgerRevise : routes.tcaLedgerCreate,
          previous ? `${base}/tca-ledgers/${previous.ledgerId}/revisions` : `${base}/tca-ledgers`,
          previous ? { ...params, ledgerId: previous.ledgerId } : params,
          investmentToJson({
            dataMode: 'demo',
            boundary: value,
            lines,
            unitCharges,
            ...(previous
              ? {
                  expectedRevisionId: previous.revision.id,
                  expectedGeneration: previous.generation,
                }
              : {}),
          }),
          'cost-ledger',
          `${key}:${label}`,
        ),
      )
      return evaluate(label, ledger)
    }
    if (key === 'CS-C01') {
      const fields = boundary(october, ['model_api', 'personnel', 'maintenance_support'])
      await save(
        'partial',
        {
          ...fields,
          expectedInputs: [
            { key: `${key}:review`, categoryId: 'personnel', required: true },
            { key: `${key}:operations`, categoryId: 'maintenance_support', required: true },
          ],
        },
        [
          line('api', 'model_api', '350000'),
          line('review', 'personnel', null),
          line('operations', 'maintenance_support', null),
        ],
      )
    }
    if (key === 'CS-C02') {
      const usagePeriod = month('2026-10', '2028-10')
      const fields = line('construction', 'model_development', '12000000', usagePeriod, {
        cashDate: october.start,
        recurrence: 'one_time',
      })
      await save(
        'cash',
        boundary(october, ['model_development'], { recognitionBasis: 'nominal_cash' }),
        [fields],
      )
      await save('period', boundary(october, ['model_development']), [
        { ...fields, recognitionPolicy: 'equal_months' },
      ])
      await save('no-policy', boundary(october, ['model_development']), [fields])
    }
    if (key === 'CS-C03') {
      const amounts = contracts.contracts.map((row) => {
        const value = row.revision.paymentEvents[0]?.amount
        if (!value || value.currency !== 'KRW' || !value.isNegative())
          throw new PlatformError('INTEGRITY_VIOLATION')
        return Decimal.ZERO.minus(value.amount).toString()
      })
      await save('transition', boundary(october, ['model_api', 'change_management']), [
        line('prior-operation', 'model_api', amounts[0]!, october, {
          evidence: [...contracts.contracts[0]!.revision.evidence, evidence.ref],
        }),
        line('new-operation', 'model_api', amounts[1]!, october, {
          evidence: [...contracts.contracts[1]!.revision.evidence, evidence.ref],
        }),
        line('migration', 'change_management', '200000', october, { recurrence: 'one_time' }),
        line('termination', 'change_management', '2000000', october, { recurrence: 'one_time' }),
      ])
      const november = month('2026-11', '2026-12')
      await save('steady', boundary(november, ['model_api']), [
        line('new-operation', 'model_api', amounts[1]!, november, {
          evidence: [...contracts.contracts[1]!.revision.evidence, evidence.ref],
        }),
      ])
    }
    if (key === 'CS-C04') {
      const investments = createEnterpriseInvestmentRoutes(deps)
      const allocation = z.object({ revision: resourceAllocationRevisionSchema }).parse(
        await commands.send(
          investments.resourceAllocationCreate,
          `${base}/resource-allocations`,
          params,
          {
            dataMode: 'demo',
            fields: {
              poolRevisionId: pool.revision.id,
              sourceCostLineId: pool.revision.costLines[0]!.id,
              policy: { kind: 'fixed_ratio', minorUnit: '1' },
              recipients: [{ serviceRevisionId: service.revisionId, weight: '1' }],
            },
          },
          'cost-resource-allocation',
          key,
        ),
      ).revision
      const value = boundary(pool.revision.period, ['compute'], {
        allocationPolicyRevisionId: allocation.id,
      })
      const empty = presentationTcaLedgerViewSchema.parse(
        await commands.send(
          routes.tcaLedgerCreate,
          `${base}/tca-ledgers`,
          params,
          investmentToJson({ dataMode: 'demo', boundary: value, lines: [] }),
          'cost-shared-boundary',
          key,
        ),
      )
      const sharedRoutes = createSharedResourceLedgerRoutes(deps)
      const selection = {
        dataMode: 'demo',
        allocationRevisionId: allocation.id,
        boundaryRevisionId: empty.boundary.id,
      }
      const preview = z
        .object({ previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/) })
        .parse(
          await commands.send(
            sharedRoutes.sharedResourcePreview,
            `${base}/shared-resource-ledgers/preview`,
            params,
            selection,
            'cost-shared-preview',
            key,
          ),
        )
      const shared = presentationTcaLedgerViewSchema
        .strip()
        .parse(
          await commands.send(
            sharedRoutes.sharedResourceCreate,
            `${base}/shared-resource-ledgers`,
            params,
            { ...selection, previewFingerprint: preview.previewFingerprint },
            'cost-shared-ledger',
            key,
          ),
        )
      const source = shared.revision.lines[0]!
      const {
        id: _id,
        entityId: _entity,
        organizationId: _org,
        dataMode: _mode,
        revisionNo: _rev,
        parentRevisionId: _parent,
        schemaVersion: _schema,
        payloadHash: _hash,
        createdAt: _at,
        createdBy: _by,
        boundaryRevisionId: _boundary,
        economicEventId: _event,
        origin: _origin,
        provenance: _provenance,
        evidenceLevel: _level,
        includedInLineId: _included,
        ...fixedFields
      } = source
      void [
        _id,
        _entity,
        _org,
        _mode,
        _rev,
        _parent,
        _schema,
        _hash,
        _at,
        _by,
        _boundary,
        _event,
        _origin,
        _provenance,
        _level,
        _included,
      ]
      const sourceFields: TcaAssumptionLineFields = { ...fixedFields, includedInLineKey: null }
      await save(
        'reconciled',
        value,
        [
          sourceFields,
          line('supply-description', 'compute', null, pool.revision.period, {
            originalAmount: notApplicableCost('INCLUDED_IN_OTHER'),
            inclusion: 'included_in_other',
            includedInLineKey: source.sourceLineKey,
            assumptions: [
              `공급 설명은 자원 ${pool.revision.entityId}의 사건 ${source.economicEventId}와 같습니다. 원천 금액은 공유 배부 행에 한 번만 포함합니다.`,
            ],
          }),
        ],
        shared,
      )
    }
    if (key === 'CS-C05') {
      const original = line('usd-service', 'model_api', '1000')
      const {
        originalAmount: _amount,
        quantity: _quantity,
        rate: _rate,
        rateUnitQuantity: _per,
        fx: _fx,
        ...chargeFields
      } = original
      void [_amount, _quantity, _rate, _per, _fx]
      const unit = { id: 'service-month', dimension: 'service-period' }
      await save('no-fx', boundary(october, ['model_api']), [], undefined, [
        {
          ...chargeFields,
          charge: {
            quantity: { value: '1', unit },
            rate: { price: Money.of(Decimal.parse('1000'), 'USD'), per: { quantity: '1', unit } },
            currency: 'KRW',
            unitConversion: null,
            fxConversion: null,
          },
        },
      ])
      const fx = z
        .object({
          revisionId: z.uuid(),
          contentHash: z.string(),
          rate: z.string(),
          asOf: z.string(),
          referenceEvidence: z.object({
            id: z.uuid(),
            payloadHash: z.string(),
            normalizedHash: z.string(),
          }),
          actualTransactionRateConfirmed: z.literal(false),
        })
        .parse(
          await commands.send(
            createPublicFixedFxRoutes(fxDeps).prepare,
            `${base}/public-fx-reference/from-fixed-capture`,
            params,
            { dataMode: 'demo' },
            'cost-fixed-fx',
            key,
          ),
        )
      const applicability = enterpriseApplicabilityRevisionSchema.parse(
        await commands.send(
          createEnterpriseEvidenceRoutes(evidenceDeps).evidenceRecordApplicability,
          '/api/enterprise/evidence/applicability',
          {},
          {
            context: { scope: 'organization', ...scope },
            review: {
              evidenceContext: { scope: 'public' },
              evidenceRevisionId: fx.referenceEvidence.id,
              target: {
                type: 'business_service',
                entityId: service.entityId,
                revisionId: service.revisionId,
              },
              status: 'compatible',
              reviewedAs: 'general_reference',
              differences: [
                'ECB 교차 참고값이며 실제 거래·은행 수수료·미래 환율을 확인하지 않습니다.',
              ],
              reason: '고정한 공개 환율로 비용 원통화와 보고 통화를 구분합니다.',
            },
          },
          'cost-fx-applicability',
          key,
        ),
      )
      const ref: EnterpriseEvidenceRef = {
        scope: 'public',
        dataType: 'public_statistics',
        revisionId: fx.referenceEvidence.id,
        applicabilityRevisionId: applicability.id,
      }
      await save(
        'fixed-fx',
        boundary(october, ['model_api'], { fxPolicyRevisionId: fx.revisionId }),
        [
          {
            ...original,
            originalAmount: calculatedCost(Money.of(Decimal.parse('1000'), 'USD')),
            fx: {
              revisionId: fx.revisionId,
              fromCurrency: 'USD',
              toCurrency: 'KRW',
              rate: fx.rate,
            },
            evidence: [evidence.ref, ref],
          },
        ],
      )
    }
    if (key === 'CS-C06') {
      const value = boundary(october, [
        'model_api',
        'personnel',
        'security_controls',
        'change_management',
      ])
      const lines = [
        line('api', 'model_api', '300000'),
        line('operations', 'personnel', '200000'),
        line('security', 'security_controls', null),
        line('training', 'change_management', null),
      ]
      const missing = await save('missing', value, lines)
      await save(
        'completed',
        value,
        [
          ...lines.slice(0, 2),
          line('security', 'security_controls', '120000'),
          line('training', 'change_management', '80000'),
        ],
        missing,
      )
    }
    if (evaluations.length === 0) throw new PlatformError('INTEGRITY_VIOLATION')
    prepared.push({ catalogKey: key, serviceId: service.entityId, evaluations })
  }
  return prepared
}
