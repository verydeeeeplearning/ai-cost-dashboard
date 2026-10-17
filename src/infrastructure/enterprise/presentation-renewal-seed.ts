import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  DecisionCaseFieldsDto,
  DecisionCandidateInputDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionWorkItemDto } from '@/application/enterprise/dtos/decision-work-items'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { cashTotalInPeriod } from '@/domain/enterprise/contract-cash-schedule'
import { Decimal } from '@/domain/value-objects/decimal'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import {
  createEnterpriseDecisionRoutes,
  type EnterpriseDecisionApiDependencies,
} from '@/infrastructure/http/routes/enterprise-decisions-api'
import {
  createEnterpriseObservationRoutes,
  type EnterpriseObservationApiDependencies,
} from '@/infrastructure/http/routes/enterprise-observations-api'
import { createDecisionWorkItemRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-items-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import type { RouteHandler } from '@/infrastructure/http/route'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import { commercialContractRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { decisionRecordSchema } from '@/infrastructure/persistence/decision-case-schema'
import { parseDecisionWorkflowEvaluation } from '@/infrastructure/persistence/decision-workflow-evaluation-schema'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationDecisionDraft } from './presentation-decision-seed'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import type { seedPresentationContractAnalysisCases } from './presentation-contract-analysis-seed'

const contractView = z.strictObject({
  identity: businessServiceSchema,
  revision: commercialContractRevisionSchema,
})
const workView = z.object({
  item: z
    .object({
      workItemId: z.uuid(),
      revisionId: z.uuid(),
      generation: z.number().int().positive(),
      state: z.enum(['open', 'in_progress', 'waiting', 'resolved', 'dismissed']),
    })
    .passthrough(),
})
const observationView = z.object({
  revision: z.object({ id: z.uuid(), entityId: z.uuid() }).passthrough(),
})
const fixedView = z.object({ id: z.uuid(), caseRevisionId: z.uuid(), document: z.unknown() })
const hash = z.string().regex(/^[a-f0-9]{64}$/)

/** 기한 비교는 계획 조건이며 새 안건·보류·작업을 정상 명령으로 저장합니다. 갱신·해지를 실행하지 않습니다. */
export async function seedPresentationRenewalCase(
  deps: EnterpriseDecisionApiDependencies,
  observationDeps: EnterpriseObservationApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: Omit<Parameters<typeof seedPresentationContractAnalysisCases>[2], 'contracts'> & {
    readonly contracts: Awaited<ReturnType<typeof seedPresentationContractAnalysisCases>>
  },
) {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const service = input.services.find((row) => row.key === 'U11')
  const prepared = input.contracts.find((row) => row.catalogKey === 'CS-E06')
  if (
    !service ||
    !prepared ||
    prepared.serviceId !== service.entityId ||
    prepared.contracts.length !== 1
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const actor = await deps.currentActor.current()
  const raw = prepared.contracts[0]!
  const original = await new EnterpriseInvestments(deps).read(
    {
      actor,
      requestId: await commands.stable('renewal-read', 'CS-E06'),
      now: deps.requestNow?.() ?? new Date(),
    },
    { scope, entityId: raw.identity.id, revisionId: raw.revision.id },
    'contract',
  )
  if (
    !('paymentEvents' in original.revision) ||
    original.revision.status !== 'hypothesis' ||
    original.revision.termination !== 'unknown' ||
    original.revision.renewalNoticeAt !== '2026-10-15T17:00:00+09:00'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const serviceRevision = await deps.unitOfWork.readSnapshot((tx) =>
    tx.services.getRevision(scope, service.revisionId),
  )
  if (!serviceRevision || serviceRevision.entityId !== service.entityId)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const period = dataset.planningPeriod,
    base = `/api/organizations/${scope.organizationId}/enterprise`
  const target = {
    type: 'service' as const,
    serviceId: service.entityId,
    serviceRevisionId: service.revisionId,
  }
  const futureNoticeAt = '2026-10-30T17:00:00+09:00'
  const futureSource = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-E06:future-notice-terms',
    title: '다음 조건의 갱신 검토 기한',
    unit: 'KRW',
    population: `U11:${dataset.version}`,
    boundary: JSON.stringify({
      parentContractRevisionId: original.revision.id,
      renewalNoticeAt: futureNoticeAt,
      renewalNoticeTimeZone: 'Asia/Seoul',
      termination: 'unknown',
      status: 'hypothesis',
      executedAt: null,
      meaning: '다음 조건을 검토하는 별도 계획 개정이며 실제 계약 갱신이 아닙니다.',
    }),
    target: {
      type: 'business_service',
      entityId: service.entityId,
      revisionId: service.revisionId,
    },
  })
  const previous = original.revision
  const future = contractView.parse(
    await commands.send(
      createEnterpriseInvestmentRoutes(deps).contractRevise,
      `${base}/commercial-contracts/${original.identity.id}/revisions`,
      { organizationId: scope.organizationId, contractId: original.identity.id },
      investmentToJson({
        dataMode: 'demo',
        expectedRevisionId: previous.id,
        expectedGeneration: previous.revisionNo,
        fields: {
          name: `${previous.name} · 다음 조건 검토`,
          counterparty: previous.counterparty,
          status: 'hypothesis',
          currency: previous.currency,
          effectivePeriod: previous.effectivePeriod,
          publicPriceReleaseId: null,
          executedAt: null,
          renewalNoticeAt: futureNoticeAt,
          renewalNoticeTimeZone: 'Asia/Seoul',
          termination: 'unknown',
          recognitionPolicyRevisionId: null,
          paymentEvents: previous.paymentEvents.map((event) => ({
            id: event.id,
            at: event.at,
            amount: event.amount,
            kind: event.kind,
            paymentStatus: event.paymentStatus,
            confidence: event.confidence,
            evidence: [futureSource.ref, ...event.evidence],
          })),
          evidence: [futureSource.ref, ...previous.evidence],
        },
      }),
      'renewal-future-contract',
      'CS-E06',
    ),
  )
  const caseRoutes = createEnterpriseDecisionRoutes(deps),
    observations = createEnterpriseObservationRoutes(observationDeps),
    works = createDecisionWorkItemRoutes(observationDeps)
  const get = async (handler: RouteHandler, path: string, params: Record<string, string>) => {
    const response = await handler(
      new Request(new URL(path, input.origin), {
        headers: { Authorization: 'Bearer presentation-local-seed' },
      }),
      { params: Promise.resolve(params) },
    )
    const body: unknown = await response.json()
    if (!response.ok) throw new PlatformError('VALIDATION_BLOCKED')
    return body
  }
  const findWork = async (sourceRevisionId: string) => {
    let cursor: string | null = null
    const seen = new Set<string>()
    for (let page = 0; page < 50; page++) {
      const query = new URLSearchParams({
        dataMode: 'demo',
        filter: 'all',
        limit: '50',
        ...(cursor ? { cursor } : {}),
      })
      const list = z
        .object({
          items: z.array(
            z.object({
              workItemId: z.uuid(),
              sources: z.array(z.object({ revisionId: z.uuid() })),
            }),
          ),
          nextCursor: z.string().nullable(),
        })
        .parse(
          await get(works.list, `${base}/work-items?${query}`, {
            organizationId: scope.organizationId,
          }),
        )
      const matches = list.items.filter((row) =>
        row.sources.some((source) => source.revisionId === sourceRevisionId),
      )
      if (matches.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
      if (matches.length === 1)
        return workView.parse(
          await get(works.read, `${base}/work-items/${matches[0]!.workItemId}?dataMode=demo`, {
            organizationId: scope.organizationId,
            workItemId: matches[0]!.workItemId,
          }),
        ).item
      if (!list.nextCursor) break
      if (seen.has(list.nextCursor)) throw new PlatformError('INTEGRITY_VIOLATION')
      seen.add(list.nextCursor)
      cursor = list.nextCursor
    }
    throw new PlatformError('NOT_FOUND')
  }
  const initialRevision = async (workItemId: string, revisionId: string) =>
    observationDeps.unitOfWork.readSnapshot(async (tx) => {
      let id = revisionId
      for (let depth = 0; depth < 64; depth++) {
        const revision = await tx.workflow?.getRevision(scope, id)
        if (!revision || revision.kind !== 'work_item' || revision.entityId !== workItemId)
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (revision.revisionNo === 1 && revision.parentRevisionId === null) return revision.id
        if (!revision.parentRevisionId) throw new PlatformError('INTEGRITY_VIOLATION')
        id = revision.parentRevisionId
      }
      throw new PlatformError('REVISION_CONFLICT')
    })
  const variants = []
  const reason = '해지 조건과 갱신 견적을 확인할 때까지 실행을 보류합니다.'
  for (const [key, contract] of [
    ['upcoming', future],
    ['overdue', contractView.parse(investmentToJson(original))],
  ] as const) {
    const deadline = new Date(contract.revision.renewalNoticeAt!).toISOString()
    const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: `CS-E06:${key}:review`,
      title: key === 'upcoming' ? '다음 갱신 조건의 기한 전 검토' : '기한이 지난 갱신 조건 보완',
      unit: 'KRW',
      population: `U11:${dataset.version}`,
      boundary: JSON.stringify({
        contractRevision: {
          entityId: contract.identity.id,
          revisionId: contract.revision.id,
          payloadHash: contract.revision.payloadHash,
        },
        reviewStartsAt: period.start,
        renewalNoticeAt: deadline,
        termination: 'unknown',
        status: 'hypothesis',
        action: '검토·보류만 기록합니다. 실제 갱신·해지·지급은 실행하지 않습니다.',
      }),
      target: {
        type: 'business_service',
        entityId: service.entityId,
        revisionId: service.revisionId,
      },
    })
    const candidate = (candidateKey: string): DecisionCandidateInputDto => ({
      key: candidateKey,
      name: candidateKey === 'baseline' ? '현재 조건 검토' : '갱신·해지 조건 보완',
      changeType: candidateKey === 'baseline' ? 'status_quo' : 'defer',
      period,
      costCoverage: candidateKey === 'baseline' ? 'direct_only' : 'unknown',
      missingCostFields:
        candidateKey === 'baseline' ? [] : ['termination', 'renewal_quote', 'full_tca'],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
      components: [
        {
          target,
          execution: null,
          period,
          humanMinutes: null,
          costLines: [
            {
              economicEventKey: `CS-E06:${key}:${candidateKey}`,
              sourceLineKey: `CS-E06:${key}:${candidateKey}`,
              recognitionBasis: 'cash',
              period,
              inclusion: 'included',
              exclusionReason: null,
              includedInEconomicEventKey: null,
              cost:
                candidateKey === 'baseline'
                  ? {
                      status: 'calculated',
                      value: investmentToJson(
                        cashTotalInPeriod(
                          scope,
                          period,
                          'KRW',
                          contract.revision.paymentEvents,
                        ).times(Decimal.fromInteger(-1)),
                      ) as { amount: string; currency: string },
                    }
                  : {
                      status: 'unknown',
                      reasonCode: 'TERMINATION_TERMS_UNCONFIRMED',
                      missingFields: ['termination', 'renewal_quote'],
                    },
            },
          ],
        },
      ],
      assumptions: [
        {
          field: 'contractTerms',
          statement:
            '직접 지급 계획과 조건 미확인을 구분합니다. 전체 TCA·품질·실제 갱신·해지·지급은 확인하지 않습니다.',
        },
      ],
      evidence: [source.ref, ...contract.revision.evidence],
    })
    const fields: DecisionCaseFieldsDto = {
      name:
        key === 'upcoming'
          ? '보안 정책 점검 · 갱신 기한 전 검토'
          : '보안 정책 점검 · 갱신 기한 경과 보완',
      purpose: reason,
      decisionType: 'contract',
      ownerRole: '계약 검토 담당',
      targets: [target],
      period,
      currency: 'KRW',
      costBasis: 'cash',
      outcomeDefinitionRevisionId: serviceRevision.outcomeDefinitionRevisionIds[0] ?? null,
      requirementRevisionId: serviceRevision.requirementRevisionId,
      costBoundaryRevisionId: null,
      deadline,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates: [candidate('baseline'), candidate('terms')],
    }
    const draft = await seedPresentationDecisionDraft(deps, {
      ...input,
      key: `CS-E06:${key}`,
      fields,
    })
    const params = { organizationId: scope.organizationId, caseId: draft.decisionCase.id },
      path = `${base}/decision-cases/${draft.decisionCase.id}`
    const workflowBody = {
      dataMode: 'demo',
      expectedCaseRevisionId: draft.revision.id,
      tcaEvaluations: [],
    }
    const preview = z
      .object({ previewFingerprint: hash })
      .parse(
        await commands.send(
          caseRoutes.decisionWorkflowPreview,
          `${path}/evaluations/workflow-preview`,
          params,
          workflowBody,
          'renewal-workflow-preview',
          key,
        ),
      )
    const fixed = fixedView.parse(
      await commands.send(
        caseRoutes.decisionWorkflowFreeze,
        `${path}/evaluations/workflow`,
        params,
        { ...workflowBody, previewFingerprint: preview.previewFingerprint },
        'renewal-workflow-freeze',
        key,
      ),
    )
    const evaluation = { ...fixed, document: parseDecisionWorkflowEvaluation(fixed.document) }
    const selection = decisionRecordSchema.parse(
      await commands.send(
        caseRoutes.decisionRecord,
        `${path}/decisions`,
        params,
        {
          dataMode: 'demo',
          expectedCaseRevisionId: draft.revision.id,
          evaluationRunId: evaluation.id,
          expectedCurrentDecisionRecordId: null,
          selectionType: 'defer',
          selectedAlternativeRevisionId: null,
          reason,
          conditions: ['해지 조건과 갱신 견적을 확인한 새 평가로 다시 검토합니다.'],
        },
        'renewal-decision-defer',
        key,
      ),
    )
    // 검토 시작 조건은 이미 도래했습니다. 실제 작업의 마감은 별도 정상 관리 명령으로 지정합니다.
    const condition = observationView.parse(
      await commands.send(
        observations.observationRevise,
        `${base}/observations`,
        { organizationId: scope.organizationId },
        {
          dataMode: 'demo',
          expectedRevisionId: null,
          expectedGeneration: 0,
          fields: {
            recordKind: 'review_condition',
            serviceId: service.entityId,
            targetRevisionId: service.revisionId,
            condition: { kind: 'deadline', dueAt: period.start },
          },
        },
        'renewal-review-start',
        key,
      ),
    )
    const signal = observationView.parse(
      await commands.send(
        observations.observationRevise,
        `${base}/observations`,
        { organizationId: scope.organizationId },
        {
          dataMode: 'demo',
          expectedRevisionId: null,
          expectedGeneration: 0,
          fields: {
            recordKind: 'review_signal',
            serviceId: service.entityId,
            targetRevisionId: service.revisionId,
            conditionRevisionId: condition.revision.id,
            causeKey: `CS-E06:${key}:review-start`,
            state: 'open',
            newEvaluationRunId: evaluation.id,
            syntheticDependency: true,
          },
        },
        'renewal-review-signal',
        key,
      ),
    )
    const current = await findWork(signal.revision.id)
    const initialWorkItemRevisionId = await initialRevision(current.workItemId, current.revisionId)
    const workParams = { organizationId: scope.organizationId, workItemId: current.workItemId },
      workPath = `${base}/work-items/${current.workItemId}`
    const due = workView.parse(
      await commands.send(
        works.manage,
        `${workPath}/manage`,
        workParams,
        {
          dataMode: 'demo',
          expectedRevisionId: initialWorkItemRevisionId,
          expectedGeneration: 1,
          command: { kind: 'due', dueAt: contract.revision.renewalNoticeAt! },
          reason: '고정한 계약 검토 조건의 통보 기한을 작업 마감에 연결합니다.',
        },
        'renewal-work-due',
        key,
      ),
    ).item
    let expected = due
    if (key === 'overdue')
      expected = workView.parse(
        await commands.send(
          works.manage,
          `${workPath}/manage`,
          workParams,
          {
            dataMode: 'demo',
            expectedRevisionId: due.revisionId,
            expectedGeneration: due.generation,
            command: { kind: 'defer', deferUntil: '2026-11-02T09:00:00+09:00' },
            reason,
          },
          'renewal-work-defer',
          key,
        ),
      ).item
    const workItem = workView.parse(
      await get(works.read, `${workPath}?dataMode=demo`, workParams),
    ).item
    if (workItem.revisionId !== expected.revisionId) throw new PlatformError('REVISION_CONFLICT')
    variants.push({
      key,
      contract: {
        identity: {
          id: contract.identity.id,
          organizationId: contract.identity.organizationId,
          dataMode: contract.identity.dataMode,
        },
        revision: contract.revision,
      },
      source,
      caseId: draft.decisionCase.id,
      revisionId: draft.revision.id,
      evaluation,
      selection,
      condition,
      signal,
      initialWorkItemRevisionId,
      workItem: workItem as unknown as DecisionWorkItemDto,
    })
  }
  return { catalogKey: 'CS-E06', serviceId: service.entityId, variants }
}
