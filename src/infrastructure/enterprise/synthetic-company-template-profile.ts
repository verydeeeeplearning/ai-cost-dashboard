import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  SyntheticCompanySelection,
  SyntheticCompanyProfile,
} from '@/application/enterprise/dtos/synthetic-company-settings'
import type { SyntheticCompanyProfileReader } from '@/application/enterprise/ports/synthetic-company-profiles'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import {
  Observations,
  type ObservationDependencies,
} from '@/application/enterprise/use-cases/observations'
import { ServiceOutcomes } from '@/application/enterprise/use-cases/service-outcomes'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'

import {
  SYNTHETIC_COMPANY_PROFILE_KEY,
  LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
} from '@/application/enterprise/dtos/synthetic-company-settings'
import { syntheticCompanyObservationSourceId } from './synthetic-company-observation-feed'
import { prepareSyntheticCompanyObservationFeed } from './prepare-synthetic-company-observation-feed'
import { syntheticCompanyDeclaredRolePolicy } from './synthetic-company-declared-role-policy'
import { PrepareSyntheticRolePhaseBinding } from '@/application/enterprise/use-cases/prepare-synthetic-role-phase-binding'
import { syntheticRolePhaseBindingCodec } from '@/infrastructure/persistence/synthetic-role-phase-binding-schema'
import { decisionAnalysisModelManifest } from '@/application/enterprise/use-cases/hydrate-decision-sensitivity'
export {
  SYNTHETIC_COMPANY_PROFILE_KEY,
  LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
} from '@/application/enterprise/dtos/synthetic-company-settings'
/** 고정 선택과 정상 외부 key 매핑을 사용합니다. 기간·기준·cohort는 서버 회사 정책이며 실적 수치를 만들지 않습니다. */
export function createSyntheticCompanyTemplateProfile(
  d: ObservationDependencies,
): SyntheticCompanyProfileReader {
  const id = async (selection: SyntheticCompanySelection, name: string) => {
    const h = await d.hasher.sha256Hex(
      canonicalJson({ purpose: selection.profileKey, selection, name }),
    )
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  const inputs = async (selection: SyntheticCompanySelection, tx: ObservationReadPorts) => {
    if (
      selection.dataMode !== 'demo' ||
      ![SYNTHETIC_COMPANY_PROFILE_KEY, LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY].includes(
        selection.profileKey,
      )
    )
      throw new PlatformError('NOT_FOUND')
    const record = await tx.evaluations.getDecisionRecord(selection, selection.decisionRecordId),
      revision = record ? await tx.cases.getRevision(selection, record.caseRevisionId) : null
    if (
      !record ||
      !revision ||
      revision.entityId !== selection.caseId ||
      record.evaluationRunId !== selection.evaluationRunId ||
      record.selectedAlternativeRevisionId !== selection.alternativeRevisionId ||
      revision.targets.length !== 1 ||
      revision.targets[0]?.type !== 'service'
    )
      throw new PlatformError('NOT_FOUND')
    const target = revision.targets[0],
      sourceId = syntheticCompanyObservationSourceId(selection, {
        serviceId: target.serviceId,
        period: revision.period,
      }),
      alternative = await tx.cases.getAlternativeRevision(
        selection,
        selection.alternativeRevisionId,
      )
    if (!alternative || alternative.changeType !== 'api')
      throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_COMPANY_API_SELECTION_REQUIRED')
    const mappings = await tx.feedMappings?.listCurrentForService(selection, target.serviceId, 65)
    if (!mappings || mappings.length === 65)
      throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_COMPANY_MAPPING_REQUIRED')
    // 기존 합성 상담 시연의 support와 기업 feed의 customer-support는 명시 서버 원천 key입니다.
    const matches = mappings.filter(
      (m) =>
        ['customer-support', 'support'].includes(m.serviceKey) &&
        (selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY
          ? m.sourceId === sourceId
          : m.sourceId !== sourceId) &&
        m.syntheticDependency &&
        m.segments.some(
          (s) =>
            Date.parse(s.period.start) <= Date.parse(revision.period.start) &&
            Date.parse(s.period.end) >= Date.parse(revision.period.end) &&
            s.recipients.some(
              (r) =>
                r.serviceId === target.serviceId &&
                r.serviceRevisionId === target.serviceRevisionId,
            ),
        ),
    )
    if (matches.length !== 1)
      throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_COMPANY_MAPPING_AMBIGUOUS')
    const mapping = matches[0]!
    const checkpoint = await tx.facts?.getCheckpoint(selection, mapping.sourceId)
    if (
      !checkpoint ||
      (selection.profileKey === LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY &&
        checkpoint.acceptedTotal === '0')
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_COMPANY_SOURCE_UNPREPARED')
    const sourceFacts = await tx.facts?.listServiceCandidates(selection, mapping.sourceId, {
      serviceKey: mapping.serviceKey,
      period: revision.period,
      kinds: ['usage', 'billing'],
      limit: 2,
    })
    if (
      !sourceFacts ||
      (selection.profileKey === LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY && !sourceFacts.length) ||
      sourceFacts.some(
        (fact) => fact.sourceKind !== 'synthetic_fixture' || !fact.syntheticDependency,
      )
    )
      throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_COMPANY_SOURCE_REQUIRED')
    const fixedDefinition =
      selection.profileKey === LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY &&
      revision.outcomeDefinitionRevisionId
        ? await tx.measurements.getOutcomeDefinition(
            selection,
            revision.outcomeDefinitionRevisionId,
          )
        : null
    if (
      selection.profileKey === LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY &&
      revision.outcomeDefinitionRevisionId &&
      (!fixedDefinition ||
        fixedDefinition.serviceId !== target.serviceId ||
        fixedDefinition.status !== 'complete' ||
        canonicalJson(fixedDefinition.period) !== canonicalJson(revision.period))
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return {
      revision,
      target,
      mapping,
      definitionId: fixedDefinition?.id ?? (await id(selection, 'definition')),
      definitionEntityId: await id(selection, 'definition-entity'),
      populationId:
        selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY
          ? 'customer-support-company-1000/v3'
          : (fixedDefinition?.populationId ?? `company-support:${selection.decisionRecordId}`),
      cohortId:
        selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY
          ? `company-support-monthly/v3:${revision.period.start}:${revision.period.end}`
          : `configuration-100:${selection.evaluationRunId}`,
    }
  }
  const build = async (
    selection: SyntheticCompanySelection,
    tx: ObservationReadPorts,
    context?: RequestContext,
  ): Promise<SyntheticCompanyProfile> => {
    const p = await inputs(selection, tx),
      definition = await tx.measurements.getOutcomeDefinition(selection, p.definitionId)
    if (
      !definition ||
      definition.serviceId !== p.target.serviceId ||
      definition.populationId !== p.populationId ||
      canonicalJson(definition.period) !== canonicalJson(p.revision.period)
    )
      throw new PlatformError('NOT_FOUND')
    const monitors: DecisionMonitorSpecification[] = []
    for (const metric of ['cost_delta', 'quality_ratio'] as const) {
      const conditionId = await id(selection, `${metric}-condition`),
        condition = await tx.observations.getRevision(selection, 'review_condition', conditionId)
      if (
        !condition ||
        condition.recordKind !== 'review_condition' ||
        condition.condition.kind !== 'metric' ||
        condition.targetRevisionId !== selection.evaluationRunId ||
        condition.serviceId !== p.target.serviceId ||
        condition.condition.metric !== metric ||
        canonicalJson(condition.condition.period) !== canonicalJson(p.revision.period) ||
        condition.condition.unit !== (metric === 'cost_delta' ? p.revision.currency : 'ratio') ||
        condition.condition.operator !== (metric === 'cost_delta' ? 'gt' : 'lt') ||
        condition.condition.threshold !== (metric === 'cost_delta' ? '0' : '0.8')
      )
        throw new PlatformError('NOT_FOUND')
      const cohort = {
          populationId: p.populationId,
          cohortId: p.cohortId,
          definitionRevisionIds: [p.definitionId],
          basis: 'cohort_complete' as const,
        },
        policy = {
          revisionId: condition.id,
          version: 'decision-work-signal/3' as const,
          clearAfterMs: 86400000,
          reopenAfterMs: 86400000,
          maxNormalGapMs: 21600000,
        }
      monitors.push({
        organizationId: selection.organizationId,
        dataMode: 'demo',
        id: await id(selection, `${metric}-monitor`),
        serviceId: p.target.serviceId,
        targetRevisionId: selection.evaluationRunId,
        conditionRevisionId: condition.id,
        conditionPayloadHash: condition.payloadHash,
        causeType: metric === 'cost_delta' ? 'cost_change' : 'quality_change',
        condition: condition.condition,
        majorCondition: null,
        cohort,
        policy: {
          ...policy,
          payloadHash: await d.hasher.sha256Hex(
            canonicalJson({
              ...policy,
              conditionPayloadHash: condition.payloadHash,
              cohort,
              majorCondition: null,
            }),
          ),
        },
      })
    }
    const roleBindings: { sourceRoleKey: 'support-reviewer'; roleId: string }[] = []
    const operatingPins: { id: string; payloadHash: string }[] = []
    if (
      selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY &&
      tx.analysisModels &&
      tx.operations
    ) {
      const fixed = await tx.evaluations.getWorkflowById(selection, selection.evaluationRunId)
      const origins = new Set<string>()
      for (const ref of fixed?.document.result.inputManifest.tcaInputs ?? []) {
        if (ref.alternativeRevisionId !== selection.alternativeRevisionId) continue
        const run = await tx.tcaEvaluations.getById(selection, ref.runId)
        if (!run || run.document.fingerprint !== ref.fingerprint)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const ledger = await tx.costLedgers.getLedgerRevision(
          selection,
          run.document.inputManifest.ledgerRevisionId,
        )
        for (const line of ledger?.lines ?? [])
          if (line.sourceDecisionModel)
            origins.add(line.sourceDecisionModel.model.sourceManifestHash)
      }
      const direct = await tx.analysisModels.getByEvaluation(selection, selection.evaluationRunId)
      if (direct || origins.size === 1) {
        const model =
          direct ?? (await tx.analysisModels.getByManifestHash(selection, [...origins][0]!))
        if (
          !model ||
          model.selection.caseId !== selection.caseId ||
          model.selection.caseRevisionId !== p.revision.id
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (
          model.evaluationFingerprint !== fixed?.document.fingerprint ||
          (await d.hasher.sha256Hex(canonicalJson(decisionAnalysisModelManifest(model)))) !==
            model.sourceManifestHash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const chosen = model?.selection.alternatives.find(
          (a) => a.alternativeRevisionId === selection.alternativeRevisionId,
        )
        const operating = chosen?.operatingRevisionId
          ? await tx.operations.getRevision(selection, chosen.operatingRevisionId)
          : null
        if (
          operating?.kind === 'operating_model' &&
          operating.serviceId === p.target.serviceId &&
          model.sourcePins.some(
            (pin) =>
              pin.kind === 'operating' &&
              pin.id === operating.id &&
              pin.hash === operating.payloadHash,
          ) &&
          canonicalJson(operating.model.period) === canonicalJson(p.revision.period)
        ) {
          if (!context) throw new PlatformError('INTEGRITY_VIOLATION')
          const declared = await new PrepareSyntheticRolePhaseBinding({
            hasher: d.hasher,
            codec: syntheticRolePhaseBindingCodec,
            policy: syntheticCompanyDeclaredRolePolicy,
          }).readDeclaredInSnapshot(
            context,
            {
              organizationId: selection.organizationId,
              dataMode: selection.dataMode,
              serviceId: p.target.serviceId,
              period: p.revision.period,
              operatingRevisionId: operating.id,
              operatingHash: operating.payloadHash,
            },
            tx,
            'process',
          )
          const review = declared?.phases.find((binding) => binding.phase === 'review')
          if (review) {
            roleBindings.push({ sourceRoleKey: 'support-reviewer', roleId: review.roleId })
            operatingPins.push({ id: operating.id, payloadHash: operating.payloadHash })
          }
        }
      }
    }
    return {
      key: selection.profileKey,
      version: selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY ? '2' : '1',
      serviceId: p.target.serviceId,
      ...(selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY
        ? {
            measurementBinding: {
              generatorVersion: 'commerce-decision-facts/3' as const,
              definitionKey: 'customer-support-company-cohort/v3' as const,
              populationId: 'customer-support-company-1000/v3' as const,
              expectedPopulationCount: '1000' as const,
              plannedJointPassedCount: '950' as const,
              plannedLaborMinutes: '12000' as const,
              laborScope: 'review_only' as const,
              roleBindings,
              operatingPins,
            },
          }
        : {}),
      ...(['USD', 'KRW'].includes(p.revision.currency)
        ? {
            usagePlan: {
              policyVersion: 'synthetic-company-usage-plan/1' as const,
              declaredAt: '2026-03-01T00:00:00.000Z',
              currency: p.revision.currency as 'USD' | 'KRW',
              monthlyAmount: p.revision.currency === 'USD' ? '1200' : '1500000',
              partialScope: 'model_api_usage_only' as const,
            },
          }
        : {}),
      feedBinding: {
        sourceId: p.mapping.sourceId,
        serviceKey: p.mapping.serviceKey as 'customer-support' | 'support',
        mappingRevisionId: p.mapping.id,
        mappingHash: p.mapping.payloadHash,
        serviceRevisionId: p.target.serviceRevisionId,
        decisionExternalKey: 'synthetic-cs-configuration-review',
        executionKey: 'synthetic-cs-rollout',
        configurationKey: 'synthetic-api-small',
      },
      monitors,
      coverage: {
        populationId: p.populationId,
        cohortId: p.cohortId,
        definitionRevisionIds: [p.definitionId],
        targetCount: '100',
        unit: 'configuration',
      },
      commercial: {
        definitionRevisionId: p.definitionId,
        period: p.revision.period,
        unit: 'effective_completion',
      },
    }
  }
  return {
    get: (c, selection, tx) => build(selection, tx, c),
    async prepare(
      c: RequestContext,
      selection: SyntheticCompanySelection,
      tx: ObservationTransactionalPorts,
    ) {
      if (selection.profileKey === SYNTHETIC_COMPANY_PROFILE_KEY)
        await prepareSyntheticCompanyObservationFeed(d, c, selection, tx)
      const p = await inputs(selection, tx),
        scope = { organizationId: selection.organizationId, dataMode: selection.dataMode }
      if (!(await tx.measurements.getOutcomeDefinition(scope, p.definitionId))) {
        let index = 0
        const definitionIds = [p.definitionId, p.definitionEntityId]
        await new ServiceOutcomes({
          ...d,
          ids: { next: () => definitionIds[index++] ?? d.ids.next() },
        }).save(
          c,
          {
            scope,
            serviceId: p.target.serviceId,
            parentRevisionId: null,
            kind: 'outcome_definition',
            fields: {
              status: 'complete',
              outcomeKind: 'joint_quality_slo',
              outcomeUnit: '유효 상담 결과',
              unit: 'item',
              period: p.revision.period,
              populationId: p.populationId,
              deduplicationRule: 'outcome_id',
              completionRule: '고정 상담 ID의 완료 기록',
              qualityRule: '명시 합성 품질 검수 통과',
              sloRule: '명시 합성 SLO 통과',
              maxAttempts: 3,
              reworkDeadline: p.revision.period.end,
              humanReviewPolicy: '서버 합성 기업 정책의 검수',
              failurePolicy: '실패·미확인은 유효 결과에서 제외',
            },
          },
          tx,
        )
      }
      for (const metric of ['cost_delta', 'quality_ratio'] as const) {
        const conditionId = await id(selection, `${metric}-condition`)
        if (await tx.observations.getRevision(scope, 'review_condition', conditionId)) continue
        const entityId = await id(selection, `${metric}-condition-entity`)
        await new Observations({ ...d, ids: { next: () => conditionId } }).revise(
          c,
          {
            scope,
            entityId,
            expectedRevisionId: null,
            expectedGeneration: 0,
            fields: {
              recordKind: 'review_condition',
              serviceId: p.target.serviceId,
              targetRevisionId: selection.evaluationRunId,
              condition: {
                kind: 'metric',
                metric,
                period: p.revision.period,
                unit: metric === 'cost_delta' ? p.revision.currency : 'ratio',
                operator: metric === 'cost_delta' ? 'gt' : 'lt',
                threshold: metric === 'cost_delta' ? '0' : '0.8',
              },
            },
          },
          tx,
        )
      }
      return build(selection, tx, c)
    },
  }
}
