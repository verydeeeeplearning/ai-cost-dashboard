import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionCaseFieldsDto,
  DecisionCandidateInputDto,
} from '@/application/enterprise/dtos/decisions'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  createEnterpriseDecisionRoutes,
  type EnterpriseDecisionApiDependencies,
} from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createDecisionReviewRoutes } from '@/infrastructure/http/routes/enterprise-decision-review-api'
import { createDecisionExecutionRoutes } from '@/infrastructure/http/routes/enterprise-decision-execution-api'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
import type { EnterpriseObservationApiDependencies } from '@/infrastructure/http/routes/enterprise-observations-api'
import { decisionRecordSchema } from '@/infrastructure/persistence/decision-case-schema'
import type { RouteHandler } from '@/infrastructure/http/route'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import {
  seedPresentationDecision,
  seedPresentationDecisionDraft,
} from './presentation-decision-seed'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { seedPresentationMonthlyOutcomes } from './presentation-monthly-outcomes'
import type { seedPresentationMonthlyObservations } from './presentation-monthly-seed'
import type { PresentationTcaSeedDependencies } from './presentation-tca-seed'
import { seedPresentationReviewInvestment } from './presentation-review-investment-seed'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { Decimal } from '@/domain/value-objects/decimal'
import type { ProjectApiDependencies } from '@/infrastructure/http/routes/project-api'

const reviewItemSchema = z
  .object({
    requestId: z.uuid(),
    revisionId: z.uuid(),
    generation: z.number().int().positive(),
    caseId: z.uuid(),
    state: z.enum([
      'draft',
      'submitted',
      'changes_requested',
      'reviewed',
      'rejected',
      'withdrawn',
      'superseded',
    ]),
    supersedesRequestId: z.uuid().nullable(),
    reviewedMeans: z.literal('review_only'),
  })
  .passthrough()
const reviewSchema = z.object({ item: reviewItemSchema }).transform((view) => view.item)
const executionSchema = z
  .object({
    planId: z.uuid(),
    revisionId: z.uuid(),
    generation: z.number().int().positive(),
    caseId: z.uuid(),
    fields: z.object({ state: z.literal('planned') }).passthrough(),
    observations: z.array(z.unknown()),
  })
  .passthrough()
interface RestrictedReference {
  readonly caseId: string
  readonly revisionId: string
  readonly evaluationRunId: string
  readonly sourceRevisionId: string
  readonly evidenceRevisionId: string
}
export interface PresentationReviewCase {
  readonly catalogKey: string
  readonly caseId: string
  readonly revisionId: string
  readonly evaluationRunId: string | null
  readonly reviews: readonly z.infer<typeof reviewSchema>[]
  readonly selection: z.infer<typeof decisionRecordSchema> | null
  readonly execution?: z.infer<typeof executionSchema>
  readonly investment?: Awaited<ReturnType<typeof seedPresentationReviewInvestment>>
  readonly restricted?: RestrictedReference
  readonly followupSource?: { readonly runId: string; readonly fingerprint: string }
}

/** 검토·선택·한도·실행 계획을 별도 정상 명령으로 준비합니다. 권리 변경 후에는 저장한 참조로 재개합니다. */
export async function seedPresentationReviewCases(
  deps: EnterpriseDecisionApiDependencies,
  observationDeps: EnterpriseObservationApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  tcaDeps: PresentationTcaSeedDependencies,
  projectDeps: ProjectApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly monthly: Awaited<ReturnType<typeof seedPresentationMonthlyObservations>>
    readonly previous?: readonly PresentationReviewCase[]
  },
): Promise<readonly PresentationReviewCase[]> {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const actor = await deps.currentActor.current()
  await deps.unitOfWork.readSnapshot((tx) =>
    tx.currentAccess.requireReadAccess({
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    }),
  )
  const services = new Map(input.services.map((row) => [row.key, row]))
  if (services.size !== 12 || input.services.length !== 12)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const refs = await deps.unitOfWork.readSnapshot(async (tx) => {
    const result = new Map<
      string,
      {
        definition: NonNullable<Awaited<ReturnType<typeof tx.measurements.getOutcomeDefinition>>>
        requirement: NonNullable<Awaited<ReturnType<typeof tx.measurements.getRequirement>>>
      }
    >()
    for (const row of dataset.services) {
      const pin = services.get(row.key)!
      const service = await tx.services.getRevision(scope, pin.revisionId)
      const definition = service?.outcomeDefinitionRevisionIds[0]
        ? await tx.measurements.getOutcomeDefinition(scope, service.outcomeDefinitionRevisionIds[0])
        : null
      const requirement = service?.requirementRevisionId
        ? await tx.measurements.getRequirement(scope, service.requirementRevisionId)
        : null
      if (
        !service ||
        service.entityId !== pin.entityId ||
        service.name !== row.name ||
        !definition ||
        !requirement
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      result.set(row.key, { definition, requirement })
    }
    return result
  })
  const august = (
    await seedPresentationMonthlyOutcomes(deps, {
      ...input,
      selections: [{ serviceKey: 'U07', month: '2026-08' }],
    })
  )[0]!
  const routes = createEnterpriseDecisionRoutes(deps)
  const reviews = createDecisionReviewRoutes(observationDeps)
  const execution = createDecisionExecutionRoutes(observationDeps)
  const base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases`
  const get = async (handler: RouteHandler, path: string, params: Record<string, string>) => {
    const response = await handler(
      new Request(new URL(path, input.origin), {
        headers: { Authorization: 'Bearer presentation-local-seed' },
      }),
      { params: Promise.resolve(params) },
    )
    const value: unknown = await response.json()
    if (!response.ok) throw new PlatformError(response.status === 403 ? 'FORBIDDEN' : 'NOT_FOUND')
    return value
  }
  const result: PresentationReviewCase[] = []
  for (const row of dataset.cases.filter((row) => row.family === 'J')) {
    const service = services.get(row.serviceKey)!
    if (row.key === 'CS-J03') {
      const investment = await seedPresentationReviewInvestment(
        tcaDeps,
        evidenceDeps,
        projectDeps,
        {
          ...input,
          service,
          ...refs.get(row.serviceKey)!,
        },
      )
      result.push({
        catalogKey: row.key,
        caseId: investment.decision.decisionCase.id,
        revisionId: investment.decision.revision.id,
        evaluationRunId: investment.decision.evaluation.id,
        reviews: [],
        selection: null,
        investment,
      })
      continue
    }
    const ref = row.key === 'CS-J05' ? august : refs.get(row.serviceKey)!
    const period = ref.definition.period
    const target = {
      type: 'service' as const,
      serviceId: service.entityId,
      serviceRevisionId: service.revisionId,
    }
    let restricted = input.previous?.find((item) => item.catalogKey === 'CS-J06')?.restricted
    if (row.key === 'CS-J06' && restricted) {
      await deps.unitOfWork.readSnapshot(async (tx) => {
        const previous = await tx.cases.getRevision(scope, restricted!.revisionId)
        const context = { scope: 'organization' as const, ...scope }
        const source = await tx.evidence.getSourceRevision(context, restricted!.sourceRevisionId)
        const control = await tx.evidence.getSourceControl(context, restricted!.sourceRevisionId)
        const rights = control?.currentRightsRevisionId
          ? await tx.evidence.getRightsRevision(context, control.currentRightsRevisionId)
          : null
        const location = `document:presentation:${(await commands.stable('evidence-document', 'CS-J06:original:input')).slice(0, 32)}`
        if (
          !previous ||
          previous.entityId !== restricted!.caseId ||
          !previous.targets.some((t) => t.type === 'service' && t.serviceId === service.entityId) ||
          source?.sourceLocation !== location ||
          rights?.permissions.read !== 'denied'
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      })
    }
    const make = async (
      key: string,
      title: string,
      amount = '700000',
      draft = false,
      replaces?: RestrictedReference,
    ) => {
      const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
        ...input,
        key: `${key}:input`,
        title,
        unit: 'KRW/person_minute',
        population: ref.definition.populationId,
        boundary: JSON.stringify({
          period,
          baselineCost: '1000000',
          alternativeCost: draft ? null : amount,
          costCoverage: draft ? 'unknown' : 'direct_only',
          baselineMinutes: '8000',
          alternativeMinutes: draft ? null : '6000',
          outcomeConfidence: 'assumed',
          replaces: replaces ?? null,
          scope: '직접 공급 비용과 업무 공수의 계획. 투자 승인·지급·실현 ROI는 별도 확인합니다.',
        }),
        target: {
          type: 'business_service',
          entityId: service.entityId,
          revisionId: service.revisionId,
        },
      })
      const candidate = (
        candidateKey: string,
        name: string,
        cost: string | null,
      ): DecisionCandidateInputDto => ({
        key: candidateKey,
        name,
        changeType: candidateKey === 'baseline' ? 'defer' : 'api',
        period,
        costCoverage: draft ? 'unknown' : 'direct_only',
        missingCostFields: draft ? ['alternative-cost', 'human-minutes', 'quality'] : [],
        qualityRatio: draft ? null : '0.95',
        outcome: {
          status: 'unknown',
          reasonCode: draft ? 'DRAFT_INPUT_MISSING' : 'OUTCOME_NOT_MEASURED',
        },
        components: [
          {
            target,
            execution: null,
            period,
            humanMinutes: draft ? null : candidateKey === 'baseline' ? '8000' : '6000',
            costLines:
              cost === null
                ? []
                : [
                    {
                      economicEventKey: `${key}:${candidateKey}`,
                      sourceLineKey: `${key}:${candidateKey}`,
                      recognitionBasis: 'period_cost',
                      period,
                      inclusion: 'included',
                      exclusionReason: null,
                      includedInEconomicEventKey: null,
                      cost: { status: 'calculated', value: { amount: cost, currency: 'KRW' } },
                    },
                  ],
          },
        ],
        assumptions: [
          {
            field: 'costCoverage',
            statement: '직접 공급 비용과 공수의 가정이며 전체 TCA나 실현 ROI가 아닙니다.',
          },
        ],
        evidence: [source.ref],
      })
      const fields: DecisionCaseFieldsDto = {
        name: title,
        purpose: row.conditionSummary,
        decisionType: 'operating_model',
        ownerRole: '업무 검토 담당',
        targets: [target],
        period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: draft ? null : ref.definition.id,
        requirementRevisionId: draft ? null : ref.requirement.id,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'baseline',
        candidates: draft
          ? [candidate('baseline', '현재 검토 입력', null)]
          : [
              candidate('baseline', '현재 운영 유지', '1000000'),
              candidate('alternative', '업무 지원 적용', amount),
            ],
      }
      return draft
        ? {
            source,
            fields,
            draft: await seedPresentationDecisionDraft(deps, { ...input, key, fields }),
            decision: undefined,
          }
        : {
            source,
            fields,
            draft: undefined,
            decision: await seedPresentationDecision(deps, { ...input, key, fields }),
          }
    }
    if (row.key === 'CS-J01') {
      const draft = (await make(row.key, row.title, '700000', true)).draft!
      result.push({
        catalogKey: row.key,
        caseId: draft.decisionCase.id,
        revisionId: draft.revision.id,
        evaluationRunId: null,
        reviews: [],
        selection: null,
      })
      continue
    }
    if (row.key === 'CS-J06') {
      if (!restricted) {
        const original = await make('CS-J06:original', row.title)
        const decision = original.decision!
        restricted = {
          caseId: decision.decisionCase.id,
          revisionId: decision.revision.id,
          evaluationRunId: decision.evaluation.id,
          sourceRevisionId: original.source.source.id,
          evidenceRevisionId: original.source.evidence.id,
        }
        const restored = await make(
          'CS-J06:restored',
          '근거를 재확인한 운영 검토',
          '750000',
          false,
          restricted,
        )
        const change = createEnterpriseEvidenceRoutes(evidenceDeps)
        await commands.send(
          change.evidenceReviewRights,
          `/api/enterprise/evidence/sources/${original.source.source.id}/rights`,
          { sourceRevisionId: original.source.source.id },
          {
            context: original.source.source.context,
            expected: { revisionId: original.source.rights.id, generation: 1 },
            review: {
              evidenceLocation: original.source.rights.evidenceLocation,
              permissions: {
                ...original.source.rights.permissions,
                read: 'denied',
                process: 'denied',
                internal_report: 'denied',
                external_report: 'denied',
                redistribute: 'denied',
              },
              validFrom: null,
              validUntil: null,
              attribution: null,
              restrictions: [
                '이 원문의 이용 권한을 철회했습니다. 다른 적법한 원문은 별도 판단합니다.',
              ],
            },
          },
          'review-access-revoke',
          row.key,
        )
        result.push({
          catalogKey: row.key,
          caseId: restored.decision!.decisionCase.id,
          revisionId: restored.decision!.revision.id,
          evaluationRunId: restored.decision!.evaluation.id,
          reviews: [],
          selection: null,
          restricted,
        })
      } else {
        const restored = await make(
          'CS-J06:restored',
          '근거를 재확인한 운영 검토',
          '750000',
          false,
          restricted,
        )
        result.push({
          catalogKey: row.key,
          caseId: restored.decision!.decisionCase.id,
          revisionId: restored.decision!.revision.id,
          evaluationRunId: restored.decision!.evaluation.id,
          reviews: [],
          selection: null,
          restricted,
        })
      }
      continue
    }
    const prepared = await make(row.key, row.title)
    const decision = prepared.decision!
    const params = { organizationId: scope.organizationId, caseId: decision.decisionCase.id }
    const path = `${base}/${params.caseId}`
    const submitted = reviewSchema.parse(
      await commands.send(
        reviews.create,
        `${path}/review-requests`,
        params,
        {
          dataMode: 'demo',
          evaluationRunId: decision.evaluation.id,
          evaluationFingerprint: decision.evaluation.document.fingerprint,
          ownerRole: 'admin',
          assigneeUserId: null,
          reason: '고정한 입력과 비교 범위를 검토합니다. 승인과 지급은 별도입니다.',
          initialState: 'submitted',
          supersedes: null,
        },
        'review-request',
        row.key,
      ),
    )
    const reviewed = reviewSchema.parse(
      await commands.send(
        reviews.transition,
        `${path}/review-requests/${submitted.requestId}/transitions`,
        { ...params, requestId: submitted.requestId },
        {
          dataMode: 'demo',
          expectedRevisionId: submitted.revisionId,
          expectedGeneration: submitted.generation,
          state: 'reviewed',
          reason: '직접 비용 범위와 남은 확인 조건을 검토했습니다.',
        },
        'review-reviewed',
        row.key,
      ),
    )
    const selected = decisionRecordSchema.parse(
      await commands.send(
        routes.decisionRecord,
        `${path}/decisions`,
        params,
        {
          dataMode: 'demo',
          expectedCaseRevisionId: decision.revision.id,
          evaluationRunId: decision.evaluation.id,
          expectedCurrentDecisionRecordId: null,
          selectionType: 'select',
          selectedAlternativeRevisionId: decision.alternatives.find(
            (candidate) => candidate.name === '업무 지원 적용',
          )!.id,
          reason: '검토한 범위에서 대안을 선택합니다. 투자 승인과 지급은 실행하지 않았습니다.',
          conditions: ['전체 TCA와 실제 성과는 별도 확인합니다.'],
        },
        'review-selection',
        row.key,
      ),
    )
    let plan: z.infer<typeof executionSchema> | undefined
    let currentReviews = [reviewed]
    let followupSource: PresentationReviewCase['followupSource']
    if (row.key === 'CS-J04')
      plan = executionSchema.parse(
        await commands.send(
          execution.create,
          `${path}/execution-plans`,
          params,
          {
            dataMode: 'demo',
            decisionRecordId: selected.id,
            evaluationFingerprint: decision.evaluation.document.fingerprint,
            fields: {
              ownerRole: 'admin',
              assigneeUserId: null,
              plannedStart: '2026-11-01T00:00:00+09:00',
              plannedEnd: '2026-12-01T00:00:00+09:00',
              targetDescription: '개발 지원 업무의 적용 범위를 확인해 실행할 계획입니다.',
              successCriteria: ['적용 후 완료·품질·공수 자료를 별도로 확인합니다.'],
              rollbackCriteria: [
                '요구 품질 또는 응답 목표를 충족하지 못하면 이전 운영으로 복귀합니다.',
              ],
            },
          },
          'review-execution-plan',
          row.key,
        ),
      )
    if (row.key === 'CS-J05') {
      const later = input.monthly.find(
        (item) => item.serviceKey === 'U07' && item.month === '2026-09',
      )
      if (!later?.costs.actual) throw new PlatformError('NOT_FOUND')
      const fixed = await tcaDeps.unitOfWork.readSnapshot((tx) =>
        new TcaEvaluations(tcaDeps).readForDecision(
          { actor, requestId: deps.requestId(), now: deps.requestNow?.() ?? new Date() },
          scope,
          {
            runId: later.costs.actual!.evaluation.id,
            fingerprint: later.costs.actual!.evaluation.document.fingerprint,
          },
          tx,
          'process',
        ),
      )
      if (
        fixed.boundary.target.type !== 'service' ||
        fixed.boundary.target.serviceId !== service.entityId ||
        fixed.boundary.period.start !== later.outcome.period.start ||
        fixed.record.document.result.total.status !== 'calculated' ||
        Decimal.parse(fixed.record.document.result.total.value.amount).compare(
          Decimal.parse('800000'),
        ) <= 0
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      followupSource = { runId: fixed.record.id, fingerprint: fixed.record.document.fingerprint }
      const next = reviewSchema.parse(
        await commands.send(
          reviews.create,
          `${path}/review-requests`,
          params,
          {
            dataMode: 'demo',
            evaluationRunId: decision.evaluation.id,
            evaluationFingerprint: decision.evaluation.document.fingerprint,
            ownerRole: 'admin',
            assigneeUserId: null,
            reason:
              '다음 기간의 비용 자료에서 재검토 조건을 확인했습니다. 원문 이용권과 고정 평가는 별도로 확인합니다.',
            initialState: 'submitted',
            supersedes: null,
          },
          'review-followup',
          row.key,
        ),
      )
      currentReviews = [
        reviewSchema.parse(
          await get(reviews.read, `${path}/review-requests/${reviewed.requestId}?dataMode=demo`, {
            ...params,
            requestId: reviewed.requestId,
          }),
        ),
        next,
      ]
    }
    result.push({
      catalogKey: row.key,
      caseId: params.caseId,
      revisionId: decision.revision.id,
      evaluationRunId: decision.evaluation.id,
      reviews: currentReviews,
      selection: selected,
      ...(plan ? { execution: plan } : {}),
      ...(followupSource ? { followupSource } : {}),
    })
  }
  return result
}
