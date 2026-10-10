import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
} from '@/domain/enterprise/context'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import { projectDecisionModelCandidateCosts } from '../project-decision-model-candidate-costs'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '../decision-analysis-engine-artifact'
import type { DecisionModelCostProjector } from '../ports/decision-model-cost-projector'
import { decisionCostDraftId } from '../decision-service-costs'
import { enterpriseRevisionHash } from '../revision-hash'
import { operatingToJson } from '../dtos/operating-records'
import type {
  MaterializeDecisionModelCostsInput,
  MaterializeDecisionModelCostsSelection,
  MaterializedDecisionModelCosts,
} from '../dtos/materialized-decision-model-costs'
export type {
  MaterializeDecisionModelCostsInput,
  MaterializeDecisionModelCostsSelection,
  MaterializedDecisionModelCosts,
} from '../dtos/materialized-decision-model-costs'

const metadataKeys = new Set([
  'organizationId',
  'dataMode',
  'id',
  'entityId',
  'revisionNo',
  'parentRevisionId',
  'createdAt',
  'createdBy',
  'payloadHash',
  'boundaryRevisionId',
  'economicEventId',
  'ownerRole',
])
const draftBody = (line: CostLineRevision) =>
  Object.fromEntries(Object.entries(line).filter(([key]) => !metadataKeys.has(key)))
const same = (a: unknown, b: unknown) =>
  canonicalJson(operatingToJson(a)) === canonicalJson(operatingToJson(b))

/** 검토한 고정 모델의 후보 원장만 저장합니다. 기준 실제 TCA와 E0 평가를 바꾸지 않습니다. */
export class MaterializeDecisionModelCosts {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly capabilities: EnterpriseCapabilities
      readonly hydrator: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
      readonly projector?: DecisionModelCostProjector
    },
  ) {}
  private async load(
    context: RequestContext,
    input: MaterializeDecisionModelCostsSelection,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
    artifactHash?: string,
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId)
    assertEnterpriseUuid(input.evaluationRunId)
    if (!/^[a-f0-9]{64}$/.test(input.modelSourceManifestHash))
      throw new PlatformError('MALFORMED_REQUEST')
    if (!tx.analysisModels) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const fixed = await tx.analysisModels.getByManifestHash(
      input.scope,
      input.modelSourceManifestHash,
    )
    if (
      !fixed ||
      fixed.selection.caseId !== input.caseId ||
      fixed.selection.evaluationRunId !== input.evaluationRunId
    )
      throw new PlatformError('NOT_FOUND')
    assertSameEnterpriseScope(input.scope, fixed)
    await this.deps.hydrator.requireFixedAccess(context, fixed, tx, purpose)
    const revision = await tx.cases.getRevision(input.scope, fixed.selection.caseRevisionId)
    if (
      !revision ||
      revision.entityId !== input.caseId ||
      !sameEnterprisePeriod(revision.period, fixed.policy.period) ||
      revision.currency !== fixed.policy.currency
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const targets = revision.targets.filter((target) => target.type === 'service')
    if (targets.length !== 1 || revision.targets.length !== 1)
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const selectedTarget = targets[0]!
    const target = {
      type: 'service' as const,
      serviceId: selectedTarget.serviceId,
      serviceRevisionId: selectedTarget.serviceRevisionId,
    }
    const service = await tx.services.getRevision(input.scope, target.serviceRevisionId)
    if (
      !service ||
      service.entityId !== target.serviceId ||
      revision.period.timeZone !== service.effectivePeriod.timeZone ||
      Date.parse(revision.period.start) < Date.parse(service.effectivePeriod.start) ||
      Date.parse(revision.period.end) > Date.parse(service.effectivePeriod.end)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (
      artifactHash &&
      !this.deps.projector &&
      artifactHash !== DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const projection = this.deps.projector
      ? await this.deps.projector.project(fixed, input.projectionSelection, artifactHash)
      : await projectDecisionModelCandidateCosts(fixed, input.projectionSelection, this.deps.hasher)
    return { fixed, projection, target }
  }
  async preview(
    context: RequestContext,
    input: MaterializeDecisionModelCostsSelection,
    transaction?: EnterpriseReadPorts,
    artifactHash?: string,
  ) {
    const work = async (tx: EnterpriseReadPorts) =>
      (await this.load(context, input, tx, 'read', artifactHash)).projection
    return transaction ? work(transaction) : this.deps.unitOfWork.readSnapshot(work)
  }
  private async authorize(
    context: RequestContext,
    input: MaterializeDecisionModelCostsInput,
    tx: EnterpriseTransactionalPorts,
    artifactHash?: string,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (!/^[a-f0-9]{64}$/.test(input.expectedProjectionHash))
      throw new PlatformError('MALFORMED_REQUEST')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const loaded = await this.load(context, input, tx, 'process', artifactHash)
    if (loaded.projection.projectionHash !== input.expectedProjectionHash)
      throw new PlatformError('FINGERPRINT_CHANGED')
    return { ...loaded, actor }
  }
  async authorizeReplay(
    context: RequestContext,
    input: MaterializeDecisionModelCostsInput,
    tx: EnterpriseTransactionalPorts,
    artifactHash?: string,
  ): Promise<void> {
    await this.authorize(context, input, tx, artifactHash)
  }
  async execute(
    context: RequestContext,
    input: MaterializeDecisionModelCostsInput,
    transaction?: EnterpriseTransactionalPorts,
  ): Promise<MaterializedDecisionModelCosts> {
    const work = async (
      tx: EnterpriseTransactionalPorts,
    ): Promise<MaterializedDecisionModelCosts> => {
      const { fixed, projection, target, actor } = await this.authorize(context, input, tx)
      const alternatives: MaterializedDecisionModelCosts['alternatives'][number][] = []
      let writing = false
      try {
        for (const alternative of projection.alternatives) {
          const baseline = alternative.alternativeRevisionId === fixed.policy.baselineAlternativeId
          if (
            baseline ||
            !alternative.eligibleForMaterialization ||
            alternative.rows.length === 0
          ) {
            alternatives.push({
              alternativeRevisionId: alternative.alternativeRevisionId,
              status: 'unavailable',
              boundaryRevisionId: null,
              boundaryHash: null,
              ledgerId: null,
              ledgerRevisionId: null,
              ledgerHash: null,
              missingFields: [
                ...alternative.missingFields,
                ...(baseline ? ['MODEL_BASELINE_IS_REFERENCE_ONLY'] : []),
              ],
            })
            continue
          }
          const id = (key: string) =>
            decisionCostDraftId(
              alternative.projectionHash,
              `decision-model:${key}`,
              this.deps.hasher,
            )
          const ledgerId = await id('ledger:entity'),
            ledgerRevisionId = await id('ledger'),
            boundaryRevisionId = await id('boundary')
          const existing = await tx.costLedgers.getLedger(input.scope, ledgerId)
          const result = (boundary: CostBoundaryRevision, ledger: CostLedgerRevision) => ({
            alternativeRevisionId: alternative.alternativeRevisionId,
            status: 'materialized' as const,
            boundaryRevisionId: boundary.id,
            boundaryHash: boundary.payloadHash,
            ledgerId: ledger.entityId,
            ledgerRevisionId: ledger.id,
            ledgerHash: ledger.payloadHash,
            missingFields: alternative.missingFields,
          })
          if (existing) {
            const ledger = await tx.costLedgers.getLedgerRevision(input.scope, ledgerRevisionId)
            const boundary = await tx.costLedgers.getBoundaryRevision(
              input.scope,
              boundaryRevisionId,
            )
            if (
              !ledger ||
              !boundary ||
              existing.currentRevisionId !== ledger.id ||
              existing.generation !== 1 ||
              ledger.entityId !== ledgerId ||
              ledger.boundaryRevisionId !== boundary.id ||
              !same(boundary.target, target) ||
              !sameEnterprisePeriod(boundary.period, projection.period) ||
              boundary.reportingCurrency !== projection.currency ||
              boundary.recognitionBasis !== 'period_cost' ||
              ledger.lines.length !== alternative.rows.length ||
              ledger.lines.some((line, index) => !same(draftBody(line), alternative.rows[index]))
            )
              throw new PlatformError('INTEGRITY_VIOLATION')
            await requireTcaLedgerReadAccess(
              tx,
              { ...context, actor },
              boundary,
              ledger,
              this.deps.hasher,
            )
            await tx.decisionModelCostAccess?.requireAccess(
              { ...context, actor },
              boundary,
              ledger.lines,
              'process',
            )
            alternatives.push(result(boundary, ledger))
            continue
          }
          const metadata = async (key: string) => ({
            ...input.scope,
            id: await id(key),
            entityId: await id(`${key}:entity`),
            revisionNo: 1,
            parentRevisionId: null,
            schemaVersion: 1,
            payloadHash: '0'.repeat(64),
            createdAt: context.now.toISOString(),
            createdBy: actor.userId,
          })
          const boundaryBody: CostBoundaryRevision = {
            ...(await metadata('boundary')),
            target,
            period: projection.period,
            reportingCurrency: projection.currency,
            recognitionBasis: 'period_cost',
            taxonomyVersion: 'tca-taxonomy/1',
            taxPolicy: 'reported',
            fxPolicyRevisionId: null,
            allocationPolicyRevisionId: null,
            categoryScope: TCA_CATEGORIES.map((categoryId) => ({
              categoryId,
              status: 'included',
              reason: null,
              ownerRole: '원가 담당자',
            })),
            expectedInputs: [],
          }
          const boundary = {
            ...boundaryBody,
            payloadHash: await enterpriseRevisionHash(boundaryBody, this.deps.hasher),
          }
          const lines: CostLineRevision[] = []
          for (const draft of alternative.rows) {
            if (!draft.sourceDecisionModel) throw new PlatformError('INTEGRITY_VIOLATION')
            const economicEventId = await decisionCostDraftId(
              fixed.sourceManifestHash,
              `decision-model:event:${alternative.alternativeRevisionId}:${draft.sourceDecisionModel.rowKind}`,
              this.deps.hasher,
            )
            const body: CostLineRevision = {
              ...(await metadata(`line:${draft.sourceLineKey}`)),
              ...draft,
              boundaryRevisionId: boundary.id,
              economicEventId,
              ownerRole: '원가 담당자',
            }
            lines.push({
              ...body,
              payloadHash: await enterpriseRevisionHash(body, this.deps.hasher),
            })
          }
          const ledgerBody: CostLedgerRevision = {
            ...(await metadata('ledger')),
            boundaryRevisionId: boundary.id,
            lines,
          }
          const ledger = {
            ...ledgerBody,
            payloadHash: await enterpriseRevisionHash(ledgerBody, this.deps.hasher),
          }
          evaluateCostLedger(boundary, ledger)
          if (!tx.decisionModelCostAccess) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          await tx.decisionModelCostAccess.requireAccess(
            { ...context, actor },
            boundary,
            lines,
            'process',
          )
          try {
            writing = true
            await tx.costLedgers.insertLedger({
              ...input.scope,
              id: ledgerId,
              currentRevisionId: null,
              generation: 0,
              createdAt: context.now.toISOString(),
              updatedAt: context.now.toISOString(),
              createdBy: actor.userId,
            })
            await tx.costLedgers.insertBoundaryRevision(boundary)
            for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
            if (
              !(await tx.costLedgers.saveLedgerRevision(input.scope, {
                revision: ledger,
                expectedRevisionId: null,
                expectedGeneration: 0,
              }))
            )
              throw new PlatformError('STALE_REVISION')
            await recordAuditEvent(
              { ...context, actor },
              {
                organizationId: input.scope.organizationId,
                action: 'enterprise.cost_ledger_revised',
                targetId: ledger.entityId,
                beforeRevisionId: null,
                afterRevisionId: ledger.id,
                details: {
                  revisionId: ledger.id,
                  generation: 1,
                  dataMode: input.scope.dataMode,
                  boundaryRevisionId: boundary.id,
                  lineCount: lines.length,
                },
              },
              tx.audit,
            )
          } catch (error) {
            throw Object.assign(new PlatformError('INTEGRITY_VIOLATION'), { cause: error })
          }
          alternatives.push(result(boundary, ledger))
        }
        await this.deps.hydrator.requireFixedAccess({ ...context, actor }, fixed, tx, 'process')
        return { projection, alternatives }
      } catch (error) {
        // 변경 route가 4xx를 보관하더라도 이미 시작한 원장·감사는 전체 rollback해야 합니다.
        if (writing) throw Object.assign(new PlatformError('INTEGRITY_VIOLATION'), { cause: error })
        throw error
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
