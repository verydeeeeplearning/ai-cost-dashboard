import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseCostFromDto } from '@/application/enterprise/mappers/alternative'
import type { TcaAssumptionLineFields, TcaBoundaryFields } from '@/application/tca/ledger-commands'
import type { ContractTransitionPreviewResult } from '@/application/enterprise/dtos/contract-transition-preview'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type {
  DecisionCandidateInputDto,
  DecisionCostLineInputDto,
} from '@/application/enterprise/dtos/decisions'
import {
  compareContractCashSchedules,
  type CashEvent,
} from '@/domain/enterprise/contract-cash-schedule'
import { Decimal } from '@/domain/value-objects/decimal'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { TCA_LEGACY_COMPONENTS } from '@/domain/tca/cost-line'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { parseDecisionWorkflowEvaluation } from '@/infrastructure/persistence/decision-workflow-evaluation-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { seedPresentationDecisionDraft } from './presentation-decision-seed'
import type { seedPresentationContractAnalysisCases } from './presentation-contract-analysis-seed'
import {
  presentationTcaLedgerViewSchema,
  seedPresentationTcaEvaluation,
  type PresentationTcaSeedDependencies,
} from './presentation-tca-seed'

const amount = z.object({ amount: z.string(), currency: z.literal('KRW') })
const hash = z.string().regex(/^[a-f0-9]{64}$/)

/** 운영 중복의 조건부 지급 계획과 계약 의무 미확인을 같은 의미로 합치지 않습니다. */
export async function seedPresentationTransitionCase(
  deps: EnterpriseDecisionApiDependencies &
    PresentationTcaSeedDependencies & {
      readonly currentAccess: EnterpriseCurrentReadAccessReader
    },
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: Omit<Parameters<typeof seedPresentationContractAnalysisCases>[2], 'contracts'> & {
    readonly contracts: Awaited<ReturnType<typeof seedPresentationContractAnalysisCases>>
  },
) {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const service = input.services.find((row) => row.key === 'U03')
  const prepared = input.contracts.find((row) => row.catalogKey === 'CS-E03')
  if (
    !service ||
    !prepared ||
    prepared.serviceId !== service.entityId ||
    prepared.contracts.length !== 2
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const context = {
    actor: await deps.currentActor.current(),
    requestId: await commands.stable('transition-read', 'CS-E03'),
    now: deps.requestNow?.() ?? new Date(),
  }
  const contracts = []
  for (const pin of prepared.contracts) {
    const row = await new EnterpriseInvestments(deps).read(
      context,
      { scope, entityId: pin.identity.id, revisionId: pin.revision.id },
      'contract',
    )
    if (
      !('paymentEvents' in row.revision) ||
      row.revision.payloadHash !== pin.revision.payloadHash ||
      row.revision.status !== 'hypothesis' ||
      row.revision.executedAt !== null ||
      row.revision.currency !== 'KRW' ||
      row.revision.paymentEvents.some(
        (event) =>
          event.kind !== 'payment' ||
          event.paymentStatus !== 'due' ||
          event.confidence !== 'hypothesis',
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    contracts.push(row.revision)
  }
  const [current, replacement] = contracts
  if (!current || !replacement) throw new PlatformError('INTEGRITY_VIOLATION')
  const monthly = current.paymentEvents.toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const alias = replacement.paymentEvents.find((event) =>
    event.id.endsWith(':overlap-current-provider'),
  )
  const termination = replacement.paymentEvents.find((event) =>
    event.id.endsWith(':termination-charge'),
  )
  const recurring = replacement.paymentEvents.filter((event) => event.id.includes(':monthly-'))
  if (
    monthly.length !== 3 ||
    recurring.length !== 3 ||
    replacement.paymentEvents.length !== 5 ||
    !alias ||
    !termination ||
    !monthly[0] ||
    !monthly[1] ||
    !alias.amount.equals(monthly[0].amount) ||
    Date.parse(alias.at) !== Date.parse(monthly[0].at)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const operatingOverlapPeriod = {
    start: monthly[0].at,
    end: monthly[1].at,
    timeZone: 'Asia/Seoul',
  }
  // 변경 조건의 중복 비용은 기존 계약의 10월 지급과 같으므로 한 번만 포함합니다.
  const planned = [monthly[0], ...recurring, termination]
  const conditionalCash = z
    .object({
      keepCash: amount,
      switchCash: amount,
      keepOutflow: amount,
      switchOutflow: amount,
      incrementalOutflow: amount,
    })
    .parse(
      investmentToJson(
        compareContractCashSchedules(
          scope,
          dataset.planningPeriod,
          'KRW',
          current.paymentEvents,
          planned,
        ),
      ),
    )
  const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-E03:operating-transition-boundary',
    title: '운영 전환 계획과 미지급 의무 확인',
    unit: 'KRW',
    population: `U03:${dataset.version}`,
    boundary: JSON.stringify({
      fixedContracts: contracts.map((row) => ({
        entityId: row.entityId,
        revisionId: row.id,
        payloadHash: row.payloadHash,
      })),
      operatingOverlapPeriod,
      alias: {
        sourceEventId: alias.id,
        includedInEventId: monthly[0].id,
        meaning: '같은 기존 공급자 10월 지급 계획을 한 번만 포함합니다.',
      },
      conditionalScope:
        '신규 지급 3개월·해지비·기존 운영 1개월만 포함하고 추가 의무가 없다고 가정한 직접 현금 계획입니다.',
      remainingOriginalPayments: monthly.slice(1).map((row) => row.id),
      releaseConfirmed: false,
      limitations:
        '기존 의무 해제·실제 서비스 종료·갱신·해지·지급·품질·전체 TCA는 확인하지 않습니다. 계약 서비스 기간의 겹침과 운영 계획의 중복 기간은 다릅니다.',
    }),
    target: {
      type: 'business_service',
      entityId: service.entityId,
      revisionId: service.revisionId,
    },
  })
  const target = {
    type: 'service' as const,
    serviceId: service.entityId,
    serviceRevisionId: service.revisionId,
  }
  const lines = (events: readonly CashEvent[]): DecisionCostLineInputDto[] =>
    events.map((event) => ({
      economicEventKey: `CS-E03:${event.originRevision.entityId}:${event.id}`,
      sourceLineKey: `CS-E03:${event.originRevision.entityId}:${event.id}`,
      recognitionBasis: 'cash',
      period: dataset.planningPeriod,
      inclusion: 'included',
      exclusionReason: null,
      includedInEconomicEventKey: null,
      cost: {
        status: 'calculated',
        value: amount.parse(investmentToJson(event.amount.times(Decimal.fromInteger(-1)))),
      },
    }))
  const candidates: DecisionCandidateInputDto[] = (
    [
      ['baseline', '현재 지급 계획', current.paymentEvents, 'direct_only'],
      ['conditional', '추가 의무가 없을 때의 전환 계획', planned, 'direct_only'],
      ['unconfirmed', '잔여 의무 확인 전 전환 검토', planned, 'unknown'],
    ] as const
  ).map(([key, name, events, coverage]) => {
    const uncertain = key === 'unconfirmed'
    const costLines = lines(events)
    if (uncertain)
      costLines.push({
        economicEventKey: 'CS-E03:original-obligation-release',
        sourceLineKey: 'CS-E03:original-obligation-release',
        recognitionBasis: 'cash',
        period: dataset.planningPeriod,
        inclusion: 'included',
        exclusionReason: null,
        includedInEconomicEventKey: null,
        cost: {
          status: 'unknown',
          reasonCode: 'REMAINING_OBLIGATION_RELEASE_UNCONFIRMED',
          missingFields: ['originalObligationRelease'],
        },
      })
    return {
      key,
      name,
      changeType: key === 'baseline' ? 'status_quo' : uncertain ? 'defer' : 'hybrid',
      period: dataset.planningPeriod,
      costCoverage: coverage,
      missingCostFields: uncertain ? ['originalObligationRelease'] : [],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      components: [
        { target, execution: null, period: dataset.planningPeriod, humanMinutes: null, costLines },
      ],
      assumptions: [
        {
          field: 'transitionScope',
          statement:
            key === 'baseline'
              ? '기존 분기 지급 계획 범위입니다.'
              : uncertain
                ? '기존 11·12월 지급 의무의 해제가 확인되지 않아 전체 전환 현금은 미확인입니다.'
                : '추가 의무가 없다는 조건의 직접 현금 가정입니다. 실제 의무 해제 사실이 아닙니다.',
        },
        {
          field: 'operatingOverlap',
          statement:
            '10월 1일~11월 1일의 한 달 운영 계획입니다. 고정 계약의 분기 서비스 기간이나 실제 실행 중복을 뜻하지 않습니다.',
        },
      ],
      evidence: [source.ref, ...current.evidence, ...replacement.evidence],
    }
  })
  const draft = await seedPresentationDecisionDraft(deps, {
    ...input,
    key: 'CS-E03:conditional-transition',
    fields: {
      name: '영업 제안서 · 해지비와 운영 중복을 포함한 전환',
      purpose: '신규 단가 인하와 조건부 전환 지출의 방향을 비교하고 잔여 의무 미확인을 구분합니다.',
      decisionType: 'contract',
      ownerRole: '구매·계약 검토',
      targets: [target],
      period: dataset.planningPeriod,
      currency: 'KRW',
      costBasis: 'cash',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates,
    },
  })
  const routes = createEnterpriseDecisionRoutes(deps),
    base = `/api/organizations/${scope.organizationId}/enterprise`,
    path = `${base}/decision-cases/${draft.decisionCase.id}`,
    params = { organizationId: scope.organizationId, caseId: draft.decisionCase.id }
  const tcaEvaluations = []
  const tca = []
  const eventByKey = new Map(
    [...current.paymentEvents, ...replacement.paymentEvents].map((event) => [
      `CS-E03:${event.originRevision.entityId}:${event.id}`,
      event,
    ]),
  )
  for (const candidate of candidates) {
    const boundary: TcaBoundaryFields = {
      target,
      period: dataset.planningPeriod,
      reportingCurrency: 'KRW',
      recognitionBasis: 'nominal_cash',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'exclude',
      fxPolicyRevisionId: null,
      allocationPolicyRevisionId: null,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status:
          categoryId === 'model_api' || categoryId === 'change_management'
            ? 'included'
            : 'excluded',
        reason:
          categoryId === 'model_api' || categoryId === 'change_management'
            ? null
            : '직접 지급 계획 범위 밖입니다. 전체 원가가 없다는 뜻이 아닙니다.',
        ownerRole: '구매·계약 검토',
      })),
      expectedInputs: [],
    }
    const ledgerLines: TcaAssumptionLineFields[] = candidate.components[0]!.costLines.map(
      (line) => {
        const event = eventByKey.get(line.sourceLineKey)
        const categoryId = line.sourceLineKey.includes(':termination-charge')
          ? 'change_management'
          : 'model_api'
        return {
          sourceLineKey: line.sourceLineKey,
          categoryId,
          legacyComponent: TCA_LEGACY_COMPONENTS[categoryId][0],
          tags: [],
          chargeType: 'charge',
          originalAmount: enterpriseCostFromDto(line.cost),
          fx: null,
          quantity: null,
          rate: null,
          rateUnitQuantity: null,
          servicePeriod: dataset.planningPeriod,
          cashDate: event?.at ?? null,
          recognitionPolicy: 'as_reported',
          recurrence: categoryId === 'change_management' ? 'one_time' : 'recurring',
          inclusion: 'separate',
          includedInLineKey: null,
          scope: { kind: 'unallocated' },
          ownerRole: '구매·계약 검토',
          taxRecoverable: null,
          evidence: candidate.evidence,
          assumptions: candidate.assumptions.map((row) => row.statement),
        }
      },
    )
    if (candidate.key === 'baseline')
      ledgerLines.push({
        ...ledgerLines[0]!,
        sourceLineKey: 'CS-E03:baseline-no-transition',
        categoryId: 'change_management',
        legacyComponent: TCA_LEGACY_COMPONENTS.change_management[0],
        originalAmount: {
          status: 'not_applicable',
          reasonCode: 'STATUS_QUO_HAS_NO_TRANSITION_EVENT',
        },
        recurrence: 'one_time',
      })
    const ledger = presentationTcaLedgerViewSchema.parse(
      await commands.send(
        createEnterpriseTcaLedgerRoutes(deps).tcaLedgerCreate,
        `${base}/tca-ledgers`,
        { organizationId: scope.organizationId },
        investmentToJson({ dataMode: 'demo', boundary, lines: ledgerLines }),
        'transition-tca-ledger',
        `CS-E03:${candidate.key}`,
      ),
    )
    const evaluation = await seedPresentationTcaEvaluation(deps, {
      ...input,
      key: `CS-E03:${candidate.key}`,
      ledger,
    })
    tca.push({ key: candidate.key, ledger, evaluation })
    const alternative = draft.alternatives.find((row) => row.name === candidate.name)
    if (!alternative) throw new PlatformError('INTEGRITY_VIOLATION')
    tcaEvaluations.push({
      alternativeRevisionId: alternative.id,
      runId: evaluation.id,
      fingerprint: evaluation.document.fingerprint,
    })
  }
  const body = { dataMode: 'demo', expectedCaseRevisionId: draft.revision.id, tcaEvaluations }
  const preview = z
    .object({ previewFingerprint: hash })
    .parse(
      await commands.send(
        routes.decisionWorkflowPreview,
        `${path}/evaluations/workflow-preview`,
        params,
        body,
        'transition-workflow-preview',
        'CS-E03',
      ),
    )
  const fixed = z
    .object({ id: z.uuid(), caseRevisionId: z.uuid(), document: z.unknown() })
    .parse(
      await commands.send(
        routes.decisionWorkflowFreeze,
        `${path}/evaluations/workflow`,
        params,
        { ...body, previewFingerprint: preview.previewFingerprint },
        'transition-workflow-freeze',
        'CS-E03',
      ),
    )
  const evaluation = { ...fixed, document: parseDecisionWorkflowEvaluation(fixed.document) }
  const nativeRequest = {
    dataMode: 'demo',
    currency: 'KRW',
    period: dataset.planningPeriod,
    asOf: dataset.planningPeriod.start,
    keep: [{ entityId: current.entityId, revisionId: current.id }],
    change: [{ entityId: replacement.entityId, revisionId: replacement.id }],
  }
  const packet = z
    .object({
      format: z.literal('ai-cost-dashboard/contract-transition-preview'),
      fingerprint: hash,
      persisted: z.literal(false),
      authorizationCreated: z.literal(false),
      result: z.unknown(),
    })
    .parse(
      await commands.send(
        createEnterpriseInvestmentComparisonRoutes({
          ...deps,
          contractTransitionRecognitionReader: new ContractRecognitionPolicies(deps),
        }).contractTransitionPreview,
        `${base}/contract-transition-previews`,
        { organizationId: scope.organizationId },
        nativeRequest,
        'transition-obligation-preview',
        'CS-E03',
      ),
    )
  return {
    catalogKey: 'CS-E03',
    serviceId: service.entityId,
    operatingOverlapPeriod,
    conditionalCash,
    source,
    draft,
    evaluation,
    tca,
    obligations: {
      request: nativeRequest,
      document: { ...packet, result: packet.result as ContractTransitionPreviewResult },
    },
  }
}
