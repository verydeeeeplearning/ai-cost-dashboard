import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  evaluateDecisionFeedMapping,
  type DecisionFeedMappingRevision,
} from '@/domain/enterprise/decision-feed-mapping'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import type { EnterpriseDecisions } from './decisions'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionServiceInputEntry } from '../dtos/decision-service-inputs'
import type {
  DecisionServiceQualityBinding,
  FixedDecisionServiceQualityView,
} from '../dtos/decision-service-quality'
import { readDecisionServiceQualityBindingInSnapshot } from './decision-service-quality-bindings'
import { decisionFactDataReferences } from '../decision-fact-access'
import { deriveDecisionServiceQuality } from '../derive-decision-service-quality'

export interface DecisionServiceQualitySelection {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
  readonly alternativeRevisionId?: string
}
interface Dependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly workflowReader: Pick<EnterpriseDecisions, 'readWorkflowEvaluationInSnapshot'>
  readonly requestNow?: () => Date
}
const factKey = (ref: { sourceId: string; sourceRecordKey: string; sourceRevision: string }) =>
  canonicalJson([ref.sourceId, ref.sourceRecordKey, ref.sourceRevision])
const integrity = (): never => {
  throw new PlatformError('INTEGRITY_VIOLATION')
}
/** 전체 고정 입력의 현재 권리를 확인한 뒤 지정 대안의 품질 원천을 조회합니다. */
export class HydrateDecisionServiceQuality {
  constructor(private readonly deps: Dependencies) {}
  private async source(
    context: RequestContext,
    selection: DecisionServiceQualitySelection,
    evaluationRunId: string,
    all: boolean,
  ) {
    return this.deps.unitOfWork.readSnapshot(async (tx) => {
      const workflow = await this.deps.workflowReader.readWorkflowEvaluationInSnapshot(
        context,
        { ...selection, evaluationRunId },
        { now: () => context.now.toISOString() },
        tx,
      )
      const access = {
        actor: context.actor,
        organizationId: selection.scope.organizationId,
        action: 'enterprise.read' as const,
      }
      await tx.currentAccess.requireReadAccess(access)
      assertSameEnterpriseScope(selection.scope, workflow)
      if (workflow.id !== evaluationRunId) integrity()
      const manifest = workflow.document.result.inputManifest
      const revision = await tx.cases.getRevision(selection.scope, workflow.caseRevisionId)
      if (
        !revision ||
        revision.entityId !== selection.caseId ||
        revision.id !== manifest.caseInput.caseRevisionId ||
        revision.payloadHash !== manifest.caseInput.casePayloadHash
      )
        throw new PlatformError('NOT_FOUND')
      const alternatives = all
        ? manifest.caseInput.alternativeRevisions.map((value) => value.id)
        : [selection.alternativeRevisionId ?? manifest.caseInput.baselineAlternativeRevisionId]
      if (
        alternatives.some(
          (id) => !manifest.caseInput.alternativeRevisions.some((value) => value.id === id),
        )
      )
        throw new PlatformError('NOT_FOUND')
      if (all && (revision.targets.length !== 1 || revision.targets[0]?.type !== 'service'))
        return []
      const readAlternative = async (alternativeRevisionId: string) => {
        const candidates = []
        for (const ref of manifest.tcaInputs.filter(
          (v) => v.alternativeRevisionId === alternativeRevisionId,
        )) {
          const tca = await tx.tcaEvaluations.getById(selection.scope, ref.runId)
          if (
            !tca ||
            tca.document.fingerprint !== ref.fingerprint ||
            tca.document.inputHash !== ref.inputHash ||
            tca.document.resultHash !== ref.resultHash ||
            tca.document.engineVersion !== ref.engineVersion ||
            (tca.document.engineArtifactHash ?? null) !== ref.engineArtifactHash ||
            tca.document.policyVersion !== ref.policyVersion
          )
            integrity()
          const boundary = await tx.costLedgers.getBoundaryRevision(
            selection.scope,
            tca!.document.inputManifest.boundaryRevisionId,
          )
          if (
            !boundary ||
            boundary.id !== ref.boundaryRevisionId ||
            boundary.payloadHash !== ref.boundaryHash ||
            boundary.payloadHash !== tca!.document.inputManifest.boundaryHash
          )
            integrity()
          if (
            (boundary!.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost') ===
            revision.costBasis
          )
            candidates.push({ tca: tca!, boundary: boundary! })
        }
        if (candidates.length !== 1) {
          if (all) return null
          throw new PlatformError('VALIDATION_REQUIRED', 'ALTERNATIVE_TCA_UNAVAILABLE')
        }
        const { tca, boundary } = candidates[0]!
        assertSameEnterpriseScope(selection.scope, tca)
        assertSameEnterpriseScope(selection.scope, boundary)
        if (
          boundary.target.type !== 'service' ||
          !sameEnterprisePeriod(boundary.period, revision.period) ||
          boundary.reportingCurrency !== revision.currency ||
          !revision.targets.some(
            (v) =>
              v.type === 'service' &&
              boundary.target.type === 'service' &&
              v.serviceId === boundary.target.serviceId,
          )
        )
          integrity()
        const ledger = await tx.costLedgers.getLedgerRevision(
          selection.scope,
          tca.document.inputManifest.ledgerRevisionId,
        )
        if (
          !ledger ||
          ledger.payloadHash !== tca.document.inputManifest.ledgerHash ||
          ledger.boundaryRevisionId !== boundary.id
        )
          integrity()
        await requireTcaLedgerReadAccess(tx, context, boundary, ledger!, this.deps.hasher)
        const snapshot = tx.inputSnapshots
          ? await tx.inputSnapshots.getByLedger(selection.scope, ledger!.id)
          : null
        if (snapshot)
          await tx.currentAccess.requireReadAccess({
            ...access,
            references: await tx.inputSnapshots!.requiredReferences(snapshot),
          })
        const facts = new Map<string, { id: string; fact: DecisionFact }>(),
          mappings = new Map<string, DecisionFeedMappingRevision>()
        if (snapshot) {
          assertSameEnterpriseScope(selection.scope, snapshot)
          if (
            snapshot.ledgerRevisionId !== ledger!.id ||
            snapshot.boundaryRevisionId !== boundary.id ||
            boundary.target.type !== 'service' ||
            snapshot.inputManifest.service.id !== boundary.target.serviceId ||
            snapshot.inputManifest.service.revisionId !== boundary.target.serviceRevisionId ||
            !sameEnterprisePeriod(snapshot.inputManifest.period, revision.period)
          )
            integrity()
          if (!tx.facts || !tx.feedMappings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          for (const ref of [
            ...snapshot.inputManifest.dependencies,
            ...snapshot.inputManifest.lineages.flatMap((v) => v.revisions),
          ]) {
            const row = await tx.facts.getFact(selection.scope, ref.sourceId, ref)
            if (
              !row ||
              row.fact.payloadHash !== ref.payloadHash ||
              ('id' in ref && row.id !== ref.id)
            )
              integrity()
            facts.set(factKey(ref), { id: row!.id, fact: row!.fact })
          }
          for (const ref of snapshot.inputManifest.mappings) {
            const mapping = await tx.feedMappings.getRevision(selection.scope, ref.id)
            if (!mapping || mapping.payloadHash !== ref.payloadHash) integrity()
            mappings.set(ref.id, mapping!)
          }
          await tx.currentAccess.requireReadAccess({
            ...access,
            references: decisionFactDataReferences(
              selection.scope,
              [...facts.values()].map((v) => v.fact.kind),
            ),
          })
        }
        const entries: DecisionServiceInputEntry[] = snapshot
          ? snapshot.inputManifest.lineages.map((lineage) => {
              const row = [...facts.values()].find((v) => v.id === lineage.capturedId) ?? null
              const mapping = lineage.mapping ? mappings.get(lineage.mapping.id) : null
              return {
                ...lineage,
                sourceId: lineage.revisions[0]!.sourceId,
                lineage: {
                  revisions: lineage.revisions,
                  missingParents: lineage.missingParents,
                  issues: snapshot.lineageIssues[snapshot.inputManifest.lineages.indexOf(lineage)]!,
                },
                fact: row?.fact ?? null,
                allocation: row && mapping ? evaluateDecisionFeedMapping(row.fact, mapping) : null,
              }
            })
          : []
        const definitionId = manifest.caseInput.outcomeDefinitionRevisionId
        const requirementId = manifest.caseInput.requirementRevisionId
        const definition = definitionId
          ? await tx.measurements.getOutcomeDefinition(selection.scope, definitionId)
          : null
        const requirement = requirementId
          ? await tx.measurements.getRequirement(selection.scope, requirementId)
          : null
        if (definition || requirement)
          await tx.currentAccess.requireReadAccess({
            ...access,
            references: [
              {
                kind: 'organization',
                organizationId: selection.scope.organizationId,
                dataKind: 'measurement',
              },
            ],
          })
        if (boundary.target.type !== 'service') throw new PlatformError('INTEGRITY_VIOLATION')
        const definitionKeys = [
          ...new Set(
            entries.flatMap((entry) =>
              entry.fact?.kind === 'outcome' ? [entry.fact.data.definitionKey] : [],
            ),
          ),
        ]
        const registered =
          snapshot && definitionId && requirementId && definitionKeys.length === 1
            ? await readDecisionServiceQualityBindingInSnapshot(
                context,
                selection.scope,
                {
                  serviceRevisionId: snapshot.inputManifest.service.revisionId,
                  definitionRevisionId: definitionId,
                  requirementRevisionId: requirementId,
                  definitionKey: definitionKeys[0]!,
                },
                tx,
              )
            : null
        const binding: DecisionServiceQualityBinding | null = registered
          ? {
              definitionKey: registered.binding.definitionKey,
              definitionRevisionId: registered.binding.definitionRevisionId,
              requirementRevisionId: registered.binding.requirementRevisionId,
              policyVersion: registered.binding.policyVersion,
            }
          : null
        const scopeMatches =
          registered &&
          snapshot &&
          definition &&
          requirement &&
          registered.binding.serviceId === snapshot.inputManifest.service.id &&
          registered.binding.definitionHash === definition.payloadHash &&
          registered.binding.requirementHash === requirement.payloadHash &&
          registered.binding.unit === definition.unit &&
          registered.binding.unit === requirement.unit &&
          registered.binding.populationId === definition.populationId &&
          sameEnterprisePeriod(registered.binding.period, revision.period) &&
          sameEnterprisePeriod(registered.binding.period, definition.period)
        const bindingUnavailableReason =
          definitionKeys.length === 0
            ? ('OUTCOME_NOT_FIXED' as const)
            : definitionKeys.length > 1
              ? ('OUTCOME_SOURCE_AMBIGUOUS' as const)
              : registered?.state.state === 'withdrawn'
                ? ('QUALITY_POLICY_WITHDRAWN' as const)
                : registered && !scopeMatches
                  ? ('QUALITY_POLICY_SCOPE_MISMATCH' as const)
                  : undefined
        const result = deriveDecisionServiceQuality({
          scope: selection.scope,
          baselineAlternativeRevisionId: alternativeRevisionId,
          fixedDefinitionRevisionId: definitionId,
          fixedRequirementRevisionId: requirementId,
          binding,
          ...(bindingUnavailableReason ? { bindingUnavailableReason } : {}),
          definition,
          requirement,
          period: revision.period,
          service: snapshot?.inputManifest.service ?? {
            id: boundary.target.serviceId,
            revisionId: '',
          },
          entries,
          inputSnapshotHash: snapshot?.payloadHash ?? null,
        })
        const fixedSources = {
          workflowEvaluationId: workflow.id,
          workflowFingerprint: workflow.document.fingerprint,
          tcaEvaluationId: tca.id,
          tcaFingerprint: tca.document.fingerprint,
          ledgerRevisionId: ledger!.id,
          ledgerHash: ledger!.payloadHash,
          definitionHash: definition?.payloadHash ?? null,
          requirementHash: requirement?.payloadHash ?? null,
        }
        const basis = registered
          ? {
              bindingRevisionId: registered.binding.id,
              bindingHash: registered.binding.payloadHash,
              stateRevisionId: registered.state.id,
              stateHash: registered.state.payloadHash,
              state: registered.state.state,
            }
          : null
        const sourceBasis = basis
          ? {
              ...basis,
              fingerprint: await this.deps.hasher.sha256Hex(
                canonicalJson({
                  basis,
                  fixedSources,
                  inputSnapshotHash: snapshot?.payloadHash ?? null,
                  measurement: result,
                }),
              ),
            }
          : null
        return {
          result,
          sourceBasis,
          fixedSources,
          persisted: false as const,
        }
      }
      const values: FixedDecisionServiceQualityView[] = []
      for (const id of alternatives) {
        const value = await readAlternative(id)
        if (value) values.push(value)
      }
      return values
    })
  }
  private async checked(
    context: RequestContext,
    raw: DecisionServiceQualitySelection,
    all: boolean,
  ): Promise<readonly FixedDecisionServiceQualityView[]> {
    const selection = structuredClone(raw)
    const request = {
      ...context,
      actor: structuredClone(context.actor),
      now: new Date(context.now),
    }
    assertEnterpriseScope(selection.scope)
    assertEnterpriseUuid(selection.caseId)
    assertEnterpriseUuid(selection.evaluationRunId)
    if (selection.alternativeRevisionId) assertEnterpriseUuid(selection.alternativeRevisionId)
    const initial = await this.source(request, selection, selection.evaluationRunId, all)
    const checked = await this.source(
      { ...request, now: this.deps.requestNow?.() ?? new Date() },
      selection,
      selection.evaluationRunId,
      all,
    )
    const fixed = (values: readonly FixedDecisionServiceQualityView[]) =>
      values.map((value) => ({
        alternativeRevisionId: value.result.alternativeRevisionId,
        fixedSources: value.fixedSources,
        inputSnapshotHash: value.result.manifest.inputSnapshotHash,
        facts: value.result.manifest.facts,
      }))
    if (canonicalJson(fixed(initial)) !== canonicalJson(fixed(checked))) integrity()
    return checked
  }
  async execute(
    context: RequestContext,
    input: DecisionServiceQualitySelection,
  ): Promise<FixedDecisionServiceQualityView> {
    return (await this.checked(context, input, false))[0]!
  }
  executeAll(
    context: RequestContext,
    input: Omit<DecisionServiceQualitySelection, 'alternativeRevisionId'>,
  ) {
    return this.checked(context, input, true)
  }
}
export type DecisionServiceQualityHydration = Awaited<
  ReturnType<HydrateDecisionServiceQuality['execute']>
>
