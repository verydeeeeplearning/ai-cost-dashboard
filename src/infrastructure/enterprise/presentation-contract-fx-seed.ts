import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import type {
  TcaAssumptionLineFields,
  TcaBoundaryFields,
  TcaLedgerView,
} from '@/application/tca/ledger-commands'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { TCA_LEGACY_COMPONENTS } from '@/domain/tca/cost-line'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createPublicFixedFxRoutes } from '@/infrastructure/http/routes/enterprise-public-fixed-fx-api'
import { enterpriseApplicabilityRevisionSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import type { seedPresentationContractCases } from './presentation-contract-seed'
import {
  presentationTcaLedgerViewSchema,
  seedPresentationTcaEvaluation,
  type PresentationTcaSeedDependencies,
} from './presentation-tca-seed'

const fxSchema = z.object({
  revisionId: z.uuid(),
  contentHash: z.string(),
  rate: z.string(),
  asOf: z.string(),
  ingestionRunId: z.uuid(),
  scope: z.literal('public'),
  referenceEvidence: z.object({
    id: z.uuid(),
    payloadHash: z.string(),
    normalizedHash: z.string(),
  }),
  actualTransactionRateConfirmed: z.literal(false),
})
type FxEvaluation = {
  readonly key: string
  readonly fx: z.infer<typeof fxSchema>
  readonly ledger: TcaLedgerView
  readonly evaluation: Awaited<ReturnType<typeof seedPresentationTcaEvaluation>>
}

/** 같은 고정 지급 계획을 두 고정 공개 환율로 평가합니다. 조직의 기본 환율은 바꾸지 않습니다. */
export async function seedPresentationContractFxCase(
  deps: PresentationTcaSeedDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  fxDeps: Parameters<typeof createPublicFixedFxRoutes>[0],
  input: Parameters<typeof seedPresentationContractCases>[2] & {
    readonly contracts: Awaited<ReturnType<typeof seedPresentationContractCases>>
  },
) {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const raw = input.contracts.find((row) => row.catalogKey === 'CS-E05')
  const service = input.services.find((row) => row.key === 'U10')
  if (!raw || raw.contracts.length !== 1 || !service || raw.serviceId !== service.entityId)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const view = await new EnterpriseInvestments(deps).read(
    {
      actor: await deps.currentActor.current(),
      requestId: await commands.stable('contract-fx-read', 'CS-E05'),
      now: deps.requestNow?.() ?? new Date(),
    },
    { scope, entityId: raw.contracts[0]!.identity.id, revisionId: raw.contracts[0]!.revision.id },
    'contract',
  )
  if (!('paymentEvents' in view.revision)) throw new PlatformError('INTEGRITY_VIOLATION')
  const contract = view.revision
  if (
    contract.payloadHash !== raw.contracts[0]!.revision.payloadHash ||
    contract.currency !== 'USD' ||
    contract.status !== 'hypothesis' ||
    contract.executedAt !== null ||
    contract.paymentEvents.length !== 3 ||
    contract.paymentEvents.some(
      (event) =>
        event.kind !== 'payment' ||
        event.paymentStatus !== 'due' ||
        event.confidence !== 'hypothesis',
    )
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const own = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-E05:contract-reporting-currency',
    title: '계약 지급 계획과 보고 통화',
    unit: 'USD',
    population: `U10:${dataset.version}`,
    boundary: JSON.stringify({
      contractRevision: {
        entityId: contract.entityId,
        revisionId: contract.id,
        payloadHash: contract.payloadHash,
      },
      period: dataset.planningPeriod,
      reportingCurrency: 'KRW',
      recognitionBasis: 'nominal_cash',
      scope:
        '계약의 직접 지급 계획. 전체 TCA·실제 지급·실제 결제 환율·은행 수수료는 포함하지 않습니다.',
    }),
    target: {
      type: 'business_service',
      entityId: service.entityId,
      revisionId: service.revisionId,
    },
  })
  const base = `/api/organizations/${scope.organizationId}/enterprise`,
    params = { organizationId: scope.organizationId }
  const ledgers = createEnterpriseTcaLedgerRoutes(deps)
  const evaluations: FxEvaluation[] = []
  let previous: TcaLedgerView | undefined
  for (const referenceRevisionId of ['ecb-fx-2026-10-09', 'ecb-fx-2026-10-15'] as const) {
    const fx = fxSchema.parse(
      await commands.send(
        createPublicFixedFxRoutes(fxDeps).prepare,
        `${base}/public-fx-reference/from-fixed-capture`,
        params,
        { dataMode: 'demo', referenceRevisionId },
        'contract-fixed-fx',
        `CS-E05:${referenceRevisionId}`,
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
              '고정한 ECB EUR 인용의 교차 참고값입니다. 실제 거래·은행 수수료·미래 환율은 확인하지 않습니다.',
            ],
            reason: '같은 계약 지급 계획의 원통화와 KRW 보고 통화를 명시적으로 비교합니다.',
          },
        },
        'contract-fx-applicability',
        `CS-E05:${referenceRevisionId}`,
      ),
    )
    const publicRef: EnterpriseEvidenceRef = {
      scope: 'public',
      dataType: 'public_statistics',
      revisionId: fx.referenceEvidence.id,
      applicabilityRevisionId: applicability.id,
    }
    const boundary: TcaBoundaryFields = {
      target: {
        type: 'service',
        serviceId: service.entityId,
        serviceRevisionId: service.revisionId,
      },
      period: dataset.planningPeriod,
      reportingCurrency: 'KRW',
      recognitionBasis: 'nominal_cash',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'exclude',
      fxPolicyRevisionId: fx.revisionId,
      allocationPolicyRevisionId: null,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status: categoryId === 'model_api' ? 'included' : 'excluded',
        reason:
          categoryId === 'model_api'
            ? null
            : '고정 계약의 직접 지급 계획 범위 밖입니다. 전체 운영비가 없다는 뜻이 아닙니다.',
        ownerRole: '구매·예산',
      })),
      expectedInputs: [],
    }
    const lines: TcaAssumptionLineFields[] = contract.paymentEvents.map((event) => ({
      sourceLineKey: `CS-E05:${contract.entityId}:${event.id}`,
      categoryId: 'model_api',
      legacyComponent: TCA_LEGACY_COMPONENTS.model_api[0],
      tags: [`contract-revision/${contract.id}`, `contract-payment/${event.id}`],
      chargeType: 'charge',
      originalAmount: calculatedCost(event.amount.times(Decimal.fromInteger(-1))),
      fx: { revisionId: fx.revisionId, fromCurrency: 'USD', toCurrency: 'KRW', rate: fx.rate },
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: dataset.planningPeriod,
      cashDate: event.at,
      recognitionPolicy: 'as_reported',
      recurrence: 'recurring',
      inclusion: 'separate',
      includedInLineKey: null,
      scope: { kind: 'unallocated' },
      ownerRole: '구매·예산',
      taxRecoverable: null,
      evidence: [own.ref, ...contract.evidence, publicRef],
      assumptions: [
        '고정 계약의 지급 계획과 고정 공개 참고 환율입니다. 실제 지급·체결·실제 결제 환율이나 전체 원가를 확인하지 않습니다.',
      ],
    }))
    const ledger = presentationTcaLedgerViewSchema.parse(
      await commands.send(
        previous ? ledgers.tcaLedgerRevise : ledgers.tcaLedgerCreate,
        previous ? `${base}/tca-ledgers/${previous.ledgerId}/revisions` : `${base}/tca-ledgers`,
        previous ? { ...params, ledgerId: previous.ledgerId } : params,
        investmentToJson({
          dataMode: 'demo',
          boundary,
          lines,
          ...(previous
            ? { expectedRevisionId: previous.revision.id, expectedGeneration: previous.generation }
            : {}),
        }),
        'contract-fx-ledger',
        `CS-E05:${referenceRevisionId}`,
      ),
    )
    const evaluation = await seedPresentationTcaEvaluation(deps, {
      ...input,
      key: `CS-E05:${referenceRevisionId}`,
      ledger,
    })
    evaluations.push({ key: referenceRevisionId, fx, ledger, evaluation })
    previous = ledger
  }
  return {
    catalogKey: 'CS-E05',
    serviceId: service.entityId,
    contractRevision: {
      entityId: contract.entityId,
      revisionId: contract.id,
      payloadHash: contract.payloadHash,
    },
    costScope: 'direct_only' as const,
    evaluations,
  }
}
