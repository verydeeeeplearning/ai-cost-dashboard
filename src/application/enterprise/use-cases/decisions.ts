import { assessDecisionReadiness } from '@/domain/enterprise/decision-readiness'
import type { Hasher } from '@/application/ports/hasher'
import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertAlternativeRevision,
  type AlternativeRevision,
} from '@/domain/enterprise/alternative'
import {
  assertDecisionCaseRevision,
  type DecisionCaseRevision,
  type DecisionTarget,
  type DecisionRecord,
} from '@/domain/enterprise/decision-case'
import type { EnterpriseDataReference } from '../access'
import { evidenceTargets, requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { requireWorkloadResultBindingAccess } from '../workload-result-binding-access'
import {
  decisionEvidenceDataKind as sourceKind,
  resolveDecisionTargetReferences,
} from '../decision-target-access'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type {
  StoredDecisionEvaluation,
  StoredDecisionWorkflowEvaluation,
} from '../ports/enterprise-evaluation-repository'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '../dtos/decisions'
import { alternativeToDto, enterpriseCostFromDto } from '../mappers/alternative'
import { enterpriseRevisionHash } from '../revision-hash'
import { evaluateDecision } from './evaluate-decision'
import {
  evaluateFixedDecisionWorkflow,
  type FixedDecisionTcaInput,
} from './evaluate-decision-workflow'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
import type { SupplyChainComparisonHydrator } from '../ports/supply-chain-comparison-hydrator'
import { ResolveSupplyChainAnalysisJob } from './resolve-supply-chain-analysis-job'
import { supplyChainExecutionEligibleIds } from '../supply-chain-selection'
import { assertDecisionRecord } from '@/domain/enterprise/decision-case'

interface CaseCommand {
  readonly scope: EnterpriseScope
  readonly fields: DecisionCaseFieldsDto
  readonly logicalCommandId: string
}
interface CaseRevisionCommand extends CaseCommand {
  readonly caseId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
}
interface EvaluationCommand {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly expectedCaseRevisionId: string
}
interface FreezeCommand extends EvaluationCommand {
  readonly previewFingerprint: string
  readonly logicalCommandId: string
}
interface WorkflowEvaluationCommand extends EvaluationCommand {
  readonly tcaEvaluations: readonly {
    readonly alternativeRevisionId: string
    readonly runId: string
    readonly fingerprint: string
  }[]
}
interface WorkflowFreezeCommand extends WorkflowEvaluationCommand {
  readonly commandOrigin?: 'automatic'
  readonly previewFingerprint: string
  readonly logicalCommandId: string
}
interface RecordCommand extends EvaluationCommand {
  readonly logicalCommandId: string
  readonly evaluationRunId: string
  readonly evaluationContractVersion?: 'token-supply-chain/1'
  readonly expectedCurrentDecisionRecordId: string | null
  readonly selectionType: DecisionRecord['selectionType']
  readonly selectedAlternativeRevisionId: string | null
  readonly reason: string
  readonly conditions: readonly string[]
}

const sameId = (left: string | null, right: string | null) =>
  left === null || right === null ? left === right : left.toLowerCase() === right.toLowerCase()

export class EnterpriseDecisions {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly capabilities: EnterpriseCapabilities
      readonly publicObservations?: EnterprisePublicObservationReader
      readonly supplyChainHydrator?: SupplyChainComparisonHydrator
    },
  ) {}
  private write<T>(
    transaction: EnterpriseTransactionalPorts | null | undefined,
    work: (tx: EnterpriseTransactionalPorts) => Promise<T>,
  ): Promise<T> {
    return transaction ? work(transaction) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
  private async uuid(value: unknown): Promise<string> {
    // 객체 키 순서만 정규화합니다. 후보·구성요소·조건 배열의 순서는 명령의 의미에 포함합니다.
    const hash = await this.dependencies.hasher.sha256Hex(canonicalJson(value))
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`
  }
  private async sources(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    scope: EnterpriseScope,
    alternatives: readonly AlternativeRevision[],
    targets: readonly DecisionTarget[] = [],
    purpose: 'read' | 'process' = 'process',
  ): Promise<readonly EnterpriseDataReference[]> {
    const refs: EnterpriseDataReference[] = [
      ...(await resolveDecisionTargetReferences(
        tx,
        scope,
        [
          ...targets,
          ...alternatives.flatMap((value) =>
            value.components.flatMap((component) => (component.target ? [component.target] : [])),
          ),
        ],
        { context, purpose },
      )),
    ]
    for (const alternative of alternatives) {
      if (alternative.publicEvidenceTransfer !== undefined) {
        const transfer = alternative.publicEvidenceTransfer
        if (!tx.registeredPublicSelections) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        if (
          (await this.dependencies.hasher.sha256Hex(canonicalJson(transfer.selection))) !==
          transfer.selectionHash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const resolved = await tx.registeredPublicSelections.read(transfer.selection, purpose)
        if (resolved.referenceManifestHash !== transfer.referenceManifestHash)
          throw new PlatformError('REVISION_CONFLICT')
        refs.push({ kind: 'public' })
      }
      refs.push(
        ...(await requireWorkloadResultBindingAccess(
          tx,
          context,
          scope,
          alternative.workloadResultBindings ?? [],
          purpose,
          this.dependencies.hasher,
        )),
      )
      await requireEvidenceReferenceAccess(
        tx,
        context,
        scope,
        alternative.evidence,
        evidenceTargets([
          ...targets,
          ...alternative.components.flatMap((component) =>
            component.target ? [component.target] : [],
          ),
        ]),
        purpose,
      )
      for (const evidence of alternative.evidence)
        refs.push(
          evidence.scope === 'public'
            ? { kind: 'public' }
            : {
                kind: 'organization',
                organizationId: evidence.organizationId,
                dataKind: sourceKind(evidence.dataType),
              },
        )
      for (const component of alternative.components)
        if (component.execution !== null) {
          if (component.execution.kind !== 'calculation_run')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          const packet = await tx.fixedReferences.readCalculationRun(scope, component.execution)
          refs.push(...packet.dataReferences)
          if (packet.classification.status !== 'classified')
            throw new PlatformError(
              'UNSUPPORTED_SCHEMA_VERSION',
              '기존 계산의 자료 모드·합성 의존 구분이 필요합니다.',
            )
        }
    }
    return refs
  }
  private async load(
    tx: EnterpriseReadPorts,
    scope: EnterpriseScope,
    caseId: string,
    revisionId?: string,
  ) {
    const identity = await tx.cases.getById(scope, caseId)
    if (!identity) throw new PlatformError('NOT_FOUND')
    const id = revisionId ?? identity.currentRevisionId
    if (id === null) throw new PlatformError('NOT_FOUND')
    const revision = await tx.cases.getRevision(scope, id)
    if (!revision || !sameId(revision.entityId, caseId)) throw new PlatformError('NOT_FOUND')
    const alternatives = await tx.cases.listAlternativeRevisions(scope, id)
    if (alternatives.length !== revision.alternativeRevisionIds.length)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { identity, revision, alternatives }
  }
  /** 같은 snapshot의 고정 개정과 원래 자료 접근 검사를 초안 분석에서도 재사용합니다. */
  async loadDraftInSnapshot(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly caseRevisionId: string
    },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const loaded = await this.load(tx, input.scope, input.caseId, input.caseRevisionId)
    const references = await this.sources(
      tx,
      context,
      input.scope,
      loaded.alternatives,
      loaded.revision.targets,
      purpose,
    )
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
      references,
    })
    return loaded
  }
  private async view(
    tx: EnterpriseReadPorts,
    loaded: Awaited<ReturnType<EnterpriseDecisions['load']>>,
    scope: EnterpriseScope,
  ): Promise<DecisionCaseViewDto> {
    return {
      decisionCase: loaded.identity,
      revision: loaded.revision,
      alternatives: loaded.alternatives.map(alternativeToDto),
      currentDecisionRecordId:
        (await tx.evaluations.getCurrentDecisionRecord(scope, loaded.identity.id))?.id ?? null,
      readiness: assessDecisionReadiness(loaded.revision),
    }
  }
  async read(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly revisionId?: string
    },
  ): Promise<DecisionCaseViewDto> {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId)
    let references: readonly EnterpriseDataReference[] = []
    let fixedInputs: Awaited<ReturnType<EnterpriseDecisions['load']>> | undefined
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const loaded = await this.load(tx, input.scope, input.caseId, input.revisionId)
      fixedInputs = loaded
      references = await this.sources(
        tx,
        context,
        input.scope,
        loaded.alternatives,
        loaded.revision.targets,
        'read',
      )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
      return this.view(tx, loaded, input.scope)
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      if (fixedInputs)
        await this.sources(
          tx,
          context,
          input.scope,
          fixedInputs.alternatives,
          fixedInputs.revision.targets,
          'read',
        )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
    })
    return result
  }
  async list(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly limit: number
      readonly after?: { readonly updatedAt: string; readonly id: string }
    },
  ): Promise<readonly DecisionCaseViewDto[]> {
    const references: EnterpriseDataReference[] = []
    const fixedInputs: Awaited<ReturnType<EnterpriseDecisions['load']>>[] = []
    const views = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const requests = await tx.cases.list(input.scope, {
        limit: input.limit,
        ...(input.after === undefined ? {} : { after: input.after }),
      })
      const values: DecisionCaseViewDto[] = []
      for (const item of requests)
        if (item.currentRevisionId !== null) {
          const loaded = await this.load(tx, input.scope, item.id, item.currentRevisionId)
          fixedInputs.push(loaded)
          references.push(
            ...(await this.sources(
              tx,
              context,
              input.scope,
              loaded.alternatives,
              loaded.revision.targets,
              'read',
            )),
          )
          values.push(await this.view(tx, loaded, input.scope))
        }
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
      return values
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      for (const loaded of fixedInputs)
        await this.sources(
          tx,
          context,
          input.scope,
          loaded.alternatives,
          loaded.revision.targets,
          'read',
        )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
    })
    return views
  }
  /** 성공 응답 재전송도 현재 권한과 원본 개정의 실제 자료 권한을 다시 확인합니다. */
  async authorizeReplay(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly command: 'create' | 'revise' | 'preview' | 'freeze' | 'record'
      readonly logicalCommandId: string
      readonly caseId?: string
      readonly revisionId?: string
      readonly previousRecordId?: string | null
      readonly evaluationRunId?: string
      readonly evaluationContractVersion?: 'token-supply-chain/1'
    },
    tx: EnterpriseTransactionalPorts,
  ): Promise<void> {
    if (input.command !== 'preview')
      assertEnterpriseWriterEnabled(
        this.dependencies.capabilities,
        input.command === 'freeze' ? 'decision_evaluations' : 'decisions',
      )
    const action =
      input.command === 'preview'
        ? 'enterprise.read'
        : input.command === 'record'
          ? 'decision.record'
          : 'enterprise.write'
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action,
    })
    const caseId =
      input.caseId ??
      (await this.uuid({
        action: 'case.create',
        actor: actor.userId,
        organizationId: input.scope.organizationId,
        key: input.logicalCommandId,
      }))
    if (input.command === 'record') {
      if (!input.evaluationRunId) throw new PlatformError('MALFORMED_REQUEST')
      await this.recordEvaluationAccess(
        context,
        {
          scope: input.scope,
          caseId,
          evaluationRunId: input.evaluationRunId,
          ...(input.evaluationContractVersion === undefined
            ? {}
            : { evaluationContractVersion: input.evaluationContractVersion }),
        },
        tx,
        'process',
      )
    }
    const references: EnterpriseDataReference[] = []
    if (await tx.cases.getById(input.scope, caseId)) {
      const revisionId =
        input.command === 'create'
          ? await this.uuid({
              caseId,
              action: 'case.create',
              actor: actor.userId,
              key: input.logicalCommandId,
              field: 'revision',
            })
          : input.revisionId
      const loaded = await this.load(tx, input.scope, caseId, revisionId)
      references.push(
        ...(await this.sources(
          tx,
          context,
          input.scope,
          loaded.alternatives,
          loaded.revision.targets,
        )),
      )
      if (input.previousRecordId) {
        const previous = await tx.evaluations.getDecisionRecord(input.scope, input.previousRecordId)
        if (!previous) throw new PlatformError('NOT_FOUND')
        await this.recordEvaluationAccess(
          context,
          {
            scope: input.scope,
            caseId,
            evaluationRunId: previous.evaluationRunId,
            ...(previous.evaluationContractVersion === undefined
              ? {}
              : { evaluationContractVersion: previous.evaluationContractVersion }),
          },
          tx,
          'process',
        )
        const previousCase = await this.load(tx, input.scope, caseId, previous.caseRevisionId)
        references.push(
          ...(await this.sources(
            tx,
            context,
            input.scope,
            previousCase.alternatives,
            previousCase.revision.targets,
          )),
        )
      }
    } else if (input.command !== 'create') throw new PlatformError('NOT_FOUND')
    await tx.currentAccess.requireWriteAccess({
      actor,
      organizationId: input.scope.organizationId,
      action,
      references,
    })
  }
  async create(
    context: RequestContext,
    input: CaseCommand,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<DecisionCaseViewDto> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'decisions')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const caseId = await this.uuid({
        action: 'case.create',
        actor: actor.userId,
        organizationId: input.scope.organizationId,
        key: input.logicalCommandId,
      })
      const existing = await tx.cases.getById(input.scope, caseId)
      const original =
        existing === null
          ? null
          : await this.load(
              tx,
              input.scope,
              caseId,
              await this.uuid({
                caseId,
                action: 'case.create',
                actor: actor.userId,
                key: input.logicalCommandId,
                field: 'revision',
              }),
            )
      const prepared = await this.prepare(
        tx,
        input,
        caseId,
        actor.userId,
        original === null ? context.now.toISOString() : original.revision.createdAt,
        null,
        original?.alternatives,
      )
      await tx.currentAccess.requireWriteAccess({
        actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references: await this.sources(
          tx,
          context,
          input.scope,
          prepared.alternatives,
          prepared.revision.targets,
        ),
      })
      if (original !== null) {
        if (
          prepared.revision.payloadHash !== original.revision.payloadHash ||
          prepared.alternatives.some(
            (alternative, index) =>
              alternative.payloadHash !== original.alternatives[index]?.payloadHash,
          )
        )
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return this.view(tx, original, input.scope)
      }
      const otherMode = await tx.cases.getById(
        { ...input.scope, dataMode: input.scope.dataMode === 'demo' ? 'customer' : 'demo' },
        caseId,
      )
      if (otherMode) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
      const identity = {
        ...input.scope,
        id: caseId,
        currentRevisionId: null,
        generation: 0,
        createdAt: context.now.toISOString(),
        updatedAt: context.now.toISOString(),
        createdBy: actor.userId,
        archivedAt: null,
      }
      await tx.cases.insert(identity)
      await this.save(tx, input.scope, caseId, prepared, null, 0)
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.decision_case.created',
          targetId: caseId,
          afterRevisionId: prepared.revision.id,
          details: {
            revisionId: prepared.revision.id,
            generation: 1,
            dataMode: input.scope.dataMode,
          },
        },
        tx.audit,
      )
      return this.view(
        tx,
        {
          identity: { ...identity, currentRevisionId: prepared.revision.id, generation: 1 },
          ...prepared,
        },
        input.scope,
      )
    })
  }
  async revise(
    context: RequestContext,
    input: CaseRevisionCommand,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<DecisionCaseViewDto> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'decisions')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const previous = await this.load(tx, input.scope, input.caseId, input.expectedRevisionId)
      await this.sources(tx, context, input.scope, previous.alternatives, previous.revision.targets)
      const replayRevisionId = await this.uuid({
        caseId: input.caseId,
        action: 'case.revise',
        actor: actor.userId,
        key: input.logicalCommandId,
        field: 'revision',
      })
      const existing = await tx.cases.getRevision(input.scope, replayRevisionId)
      if (existing !== null) {
        if (
          !sameId(existing.parentRevisionId, input.expectedRevisionId) ||
          existing.revisionNo !== input.expectedGeneration + 1
        )
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        const original = await this.load(tx, input.scope, input.caseId, existing.id)
        const prepared = await this.prepare(
          tx,
          input,
          input.caseId,
          actor.userId,
          existing.createdAt,
          previous,
          original.alternatives,
        )
        await tx.currentAccess.requireWriteAccess({
          actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
          references: [
            ...(await this.sources(
              tx,
              context,
              input.scope,
              previous.alternatives,
              previous.revision.targets,
            )),
            ...(await this.sources(
              tx,
              context,
              input.scope,
              original.alternatives,
              original.revision.targets,
            )),
          ],
        })
        if (
          prepared.revision.payloadHash !== existing.payloadHash ||
          prepared.alternatives.some(
            (alternative, index) =>
              alternative.payloadHash !== original.alternatives[index]?.payloadHash,
          )
        )
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return this.view(tx, original, input.scope)
      }
      if (
        previous.identity.archivedAt !== null ||
        !sameId(previous.identity.currentRevisionId, input.expectedRevisionId) ||
        previous.identity.generation !== input.expectedGeneration
      )
        throw new PlatformError('STALE_REVISION')
      const prepared = await this.prepare(
        tx,
        input,
        input.caseId,
        actor.userId,
        context.now.toISOString(),
        previous,
      )
      const references = [
        ...(await this.sources(
          tx,
          context,
          input.scope,
          previous.alternatives,
          previous.revision.targets,
        )),
        ...(await this.sources(
          tx,
          context,
          input.scope,
          prepared.alternatives,
          prepared.revision.targets,
        )),
      ]
      await tx.currentAccess.requireWriteAccess({
        actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references,
      })
      await this.save(
        tx,
        input.scope,
        input.caseId,
        prepared,
        input.expectedRevisionId,
        input.expectedGeneration,
      )
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.decision_case.revised',
          targetId: input.caseId,
          beforeRevisionId: previous.revision.id,
          afterRevisionId: prepared.revision.id,
          details: {
            revisionId: prepared.revision.id,
            generation: prepared.revision.revisionNo,
            dataMode: input.scope.dataMode,
          },
        },
        tx.audit,
      )
      return this.view(
        tx,
        {
          identity: {
            ...previous.identity,
            currentRevisionId: prepared.revision.id,
            generation: prepared.revision.revisionNo,
            updatedAt: context.now.toISOString(),
          },
          ...prepared,
        },
        input.scope,
      )
    })
  }
  private async save(
    tx: EnterpriseTransactionalPorts,
    scope: EnterpriseScope,
    caseId: string,
    prepared: { revision: DecisionCaseRevision; alternatives: readonly AlternativeRevision[] },
    expectedRevisionId: string | null,
    expectedGeneration: number,
  ) {
    if (
      !(await tx.cases.saveRevision(scope, {
        caseId,
        revision: prepared.revision,
        expectedRevisionId,
        expectedGeneration,
      }))
    )
      throw new PlatformError('STALE_REVISION')
    for (const alternative of prepared.alternatives)
      await tx.cases.saveAlternative(scope, alternative)
  }
  private async prepare(
    tx: EnterpriseReadPorts,
    input: CaseCommand,
    caseId: string,
    createdBy: string,
    createdAt: string,
    previous: Awaited<ReturnType<EnterpriseDecisions['load']>> | null,
    replay?: readonly AlternativeRevision[],
  ) {
    assertEnterpriseScope(input.scope)
    const keys = input.fields.candidates.map((candidate) => candidate.key)
    if (
      new Set(keys).size !== keys.length ||
      (keys.length === 0 && input.fields.baselineKey !== null)
    )
      throw new PlatformError('VALIDATION_FAILED')
    const baselineIndex =
      input.fields.baselineKey === null ? -1 : keys.indexOf(input.fields.baselineKey)
    // 구형 클라이언트의 미해결 별칭도 누락 초안으로 보존한다. 명시적인 외부 고정 UUID는 거부한다.
    if (
      baselineIndex < 0 &&
      input.fields.baselineKey !== null &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        input.fields.baselineKey,
      )
    )
      throw new PlatformError('VALIDATION_FAILED')
    const action = previous === null ? 'case.create' : 'case.revise'
    const command = { caseId, action, actor: createdBy, key: input.logicalCommandId }
    const revisionId = await this.uuid({ ...command, field: 'revision' })
    // 파싱한 전체 입력의 키·금액 문자열까지 대안 개정 ID에 묶어 TTL 이후에도 다른 본문을 거부합니다.
    const candidateCommand = {
      ...command,
      bodyHash: await this.dependencies.hasher.sha256Hex(canonicalJson(input.fields)),
    }
    const previousByEntity = new Map(
      previous?.alternatives.map((alternative) => [
        alternative.entityId.toLowerCase(),
        alternative,
      ]) ?? [],
    )
    const alternatives: AlternativeRevision[] = []
    const previousEntityIds = new Set<string>()
    for (const [index, candidate] of input.fields.candidates.entries()) {
      const parent =
        candidate.alternativeId === undefined
          ? null
          : (previousByEntity.get(candidate.alternativeId.toLowerCase()) ?? null)
      if (
        (candidate.alternativeId !== undefined && parent === null) ||
        (parent !== null && previousEntityIds.has(parent.entityId))
      )
        throw new PlatformError('NOT_FOUND')
      if (parent !== null) previousEntityIds.add(parent.entityId)
      const entityId =
        parent?.entityId ?? (await this.uuid({ ...candidateCommand, index, field: 'alternative' }))
      const id = await this.uuid({ ...candidateCommand, index, field: 'alternative_revision' })
      let syntheticDependency =
        input.scope.dataMode === 'demo' ||
        candidate.evidence.some((evidence) => evidence.dataType === 'synthetic_fixture') ||
        candidate.serverResolvedOrigin?.syntheticDependency === true
      const components = []
      for (const [componentIndex, component] of candidate.components.entries()) {
        let execution = component.execution
        if (execution !== null) {
          if (execution.kind !== 'calculation_run')
            throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
          const previousExecution = replay?.[index]?.components[componentIndex]?.execution
          if (
            previousExecution?.kind === 'calculation_run' &&
            sameId(previousExecution.calculationRunId, execution.calculationRunId) &&
            previousExecution.resultHash === execution.resultHash
          )
            execution = previousExecution
          const packet = await tx.fixedReferences.readCalculationRun(input.scope, execution)
          await tx.currentAccess.requireReadAccess({
            actor: {
              kind: 'user',
              userId: createdBy,
              verifiedEmail: null,
              memberships: [],
              platformRoles: [],
            },
            organizationId: input.scope.organizationId,
            action: 'enterprise.read',
            references: packet.dataReferences,
          })
          if (packet.classification.status !== 'classified')
            throw new PlatformError(
              'UNSUPPORTED_SCHEMA_VERSION',
              '기존 계산의 자료 분류 확인이 필요합니다.',
            )
          if (packet.classification.dataMode !== input.scope.dataMode)
            throw new PlatformError('DATA_MODE_MISMATCH')
          syntheticDependency ||= packet.classification.syntheticDependency
          execution = packet.ref
        }
        components.push({
          id: await this.uuid({ ...candidateCommand, index, componentIndex, field: 'component' }),
          target: component.target === null ? null : { ...input.scope, ...component.target },
          execution,
          period: component.period,
          humanMinutes: component.humanMinutes,
          appliedEffectRefs:
            candidate.serverResolvedOrigin?.appliedEffectRefs[componentIndex] ?? [],
          costLines: await Promise.all(
            component.costLines.map(async (line, lineIndex) => {
              const provenance =
                candidate.serverResolvedOrigin === undefined
                  ? {
                      sourceKind:
                        input.scope.dataMode === 'demo'
                          ? ('synthetic_fixture' as const)
                          : ('user_assumption' as const),
                      syntheticDependency,
                    }
                  : candidate.serverResolvedOrigin.costLineProvenances?.[componentIndex]?.[
                      lineIndex
                    ]
              if (provenance === undefined || provenance === null)
                throw new PlatformError('INTEGRITY_VIOLATION')
              return {
                id: await this.uuid({
                  ...candidateCommand,
                  index,
                  componentIndex,
                  lineIndex,
                  field: 'cost_line',
                }),
                economicEventId:
                  candidate.serverResolvedOrigin === undefined
                    ? await this.uuid({ caseId, event: line.economicEventKey })
                    : (candidate.serverResolvedOrigin.economicEventIds[componentIndex]?.[
                        lineIndex
                      ] ?? ''),
                sourceLineKey: line.sourceLineKey,
                recognitionBasis: line.recognitionBasis,
                period: line.period,
                inclusion: line.inclusion,
                exclusionReason: line.exclusionReason,
                includedInEconomicEventId:
                  line.includedInEconomicEventKey === null
                    ? null
                    : candidate.serverResolvedOrigin === undefined
                      ? await this.uuid({ caseId, event: line.includedInEconomicEventKey })
                      : line.includedInEconomicEventKey,
                cost: enterpriseCostFromDto(line.cost),
                provenance,
              }
            }),
          ),
        })
      }
      const value: AlternativeRevision = {
        ...input.scope,
        id,
        entityId,
        revisionNo: (parent?.revisionNo ?? 0) + 1,
        parentRevisionId: parent?.id ?? null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt,
        createdBy,
        caseRevisionId: revisionId,
        name: candidate.name,
        changeType: candidate.changeType,
        period: candidate.period,
        currency: input.fields.currency,
        outcomeDefinitionRevisionId: input.fields.outcomeDefinitionRevisionId,
        requirementRevisionId: input.fields.requirementRevisionId,
        costCoverage: candidate.costCoverage,
        missingCostFields: candidate.missingCostFields,
        qualityRatio: candidate.qualityRatio,
        ...(candidate.responseTime === undefined ? {} : { responseTime: candidate.responseTime }),
        outcome:
          candidate.outcome.status === 'calculated'
            ? {
                ...candidate.outcome,
                confidence: candidate.serverResolvedOrigin?.outcomeConfidence ?? 'assumed',
              }
            : candidate.outcome,
        components,
        assumptions: [
          ...(candidate.serverResolvedOrigin === undefined
            ? [{ field: 'manual_inputs', statement: '사용자가 입력한 비용·공수 가정입니다.' }]
            : []),
          ...candidate.assumptions,
        ],
        evidence: candidate.evidence,
        ...(candidate.workloadResultBindings === undefined
          ? {}
          : { workloadResultBindings: candidate.workloadResultBindings }),
        ...(candidate.publicEvidenceTransfer === undefined
          ? {}
          : { publicEvidenceTransfer: candidate.publicEvidenceTransfer }),
        syntheticDependency,
      }
      assertAlternativeRevision(value)
      alternatives.push({
        ...value,
        payloadHash: await enterpriseRevisionHash(
          alternativeToDto(value),
          this.dependencies.hasher,
        ),
      })
    }
    const { baselineKey: _baselineKey, candidates: _candidates, ...fields } = input.fields
    void _baselineKey
    void _candidates
    const revision: DecisionCaseRevision = {
      ...input.scope,
      ...fields,
      targets: fields.targets.map((target) => ({ ...input.scope, ...target })),
      id: revisionId,
      entityId: caseId,
      revisionNo: (previous?.revision.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.revision.id ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt,
      createdBy,
      state: baselineIndex < 0 || alternatives.length < 2 ? 'draft' : 'reviewing',
      baselineAlternativeRevisionId: baselineIndex < 0 ? null : alternatives[baselineIndex]!.id,
      alternativeRevisionIds: alternatives.map((alternative) => alternative.id),
    }
    assertDecisionCaseRevision(revision)
    return {
      revision: {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.dependencies.hasher),
      },
      alternatives,
    }
  }
  private async evaluation(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    input: EvaluationCommand,
    action: 'enterprise.read' | 'enterprise.write',
  ) {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action,
    })
    const loaded = await this.load(tx, input.scope, input.caseId, input.expectedCaseRevisionId)
    if (!sameId(loaded.identity.currentRevisionId, input.expectedCaseRevisionId))
      throw new PlatformError('STALE_REVISION')
    const references = await this.sources(
      tx,
      context,
      input.scope,
      loaded.alternatives,
      loaded.revision.targets,
    )
    await tx.currentAccess.requireReadAccess({
      actor,
      organizationId: input.scope.organizationId,
      action,
      references,
    })
    const readiness = assessDecisionReadiness(loaded.revision)
    if (readiness.status === 'undetermined')
      throw new PlatformError(
        'VALIDATION_REQUIRED',
        '기준안을 명시적으로 선택해야 고정 평가할 수 있습니다.',
        {
          details: { caseRevisionId: loaded.revision.id, readiness },
        },
      )
    if (loaded.alternatives.length < 2)
      throw new PlatformError(
        'VALIDATION_REQUIRED',
        '비교할 대안을 추가해야 고정 평가할 수 있습니다.',
        {
          details: {
            caseRevisionId: loaded.revision.id,
            readiness,
            reasonCode: 'ALTERNATIVES_INCOMPLETE',
            nextInput: { field: 'candidates', action: 'add_comparison_alternative' },
          },
        },
      )
    return {
      actor,
      references,
      loaded,
      document: await evaluateDecision(
        { caseRevision: loaded.revision, alternatives: loaded.alternatives },
        this.dependencies.hasher,
      ),
    }
  }
  async preview(
    context: RequestContext,
    input: EvaluationCommand,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<DecisionPreviewDto> {
    const work = async (tx: EnterpriseReadPorts) => {
      const result = await this.evaluation(tx, context, input, 'enterprise.read')
      return {
        value: {
          caseRevisionId: input.expectedCaseRevisionId,
          previewFingerprint: result.document.fingerprint,
          document: result.document,
        },
        references: result.references,
        loaded: result.loaded,
      }
    }
    const result = transaction
      ? await work(transaction)
      : await this.dependencies.unitOfWork.readSnapshot(work)
    if (!transaction)
      await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
        const references = await this.sources(
          tx,
          context,
          input.scope,
          result.loaded.alternatives,
          result.loaded.revision.targets,
        )
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.read',
          references,
        })
      })
    return result.value
  }
  private async workflowInputs(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    input: WorkflowEvaluationCommand,
    clock: Clock,
    currentHead: boolean,
    purpose: 'read' | 'process',
  ) {
    assertEnterpriseScope(input.scope)
    assertEnterpriseUuid(input.caseId)
    assertEnterpriseUuid(input.expectedCaseRevisionId)
    if (input.tcaEvaluations.length > 100) throw new PlatformError('MALFORMED_REQUEST')
    for (const ref of input.tcaEvaluations) {
      assertEnterpriseUuid(ref.alternativeRevisionId)
      assertEnterpriseUuid(ref.runId)
      if (!/^[a-f0-9]{64}$/.test(ref.fingerprint)) throw new PlatformError('MALFORMED_REQUEST')
    }
    const access = {
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read' as const,
    }
    await tx.currentAccess.requireReadAccess({ ...access, references: [] })
    const loaded = await this.load(tx, input.scope, input.caseId, input.expectedCaseRevisionId)
    if (currentHead && !sameId(loaded.identity.currentRevisionId, input.expectedCaseRevisionId))
      throw new PlatformError('STALE_REVISION')
    if (
      assessDecisionReadiness(loaded.revision).status !== 'ready' ||
      loaded.alternatives.length < 2
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const references = await this.sources(
      tx,
      { ...context, now: new Date(clock.now()) },
      input.scope,
      loaded.alternatives,
      loaded.revision.targets,
      purpose,
    )
    await tx.currentAccess.requireReadAccess({ ...access, references })
    const tca = new TcaEvaluations({ ...this.dependencies, currentAccess: tx.currentAccess })
    const tcaInputs: FixedDecisionTcaInput[] = []
    for (const ref of input.tcaEvaluations) {
      if (!loaded.alternatives.some((a) => sameId(a.id, ref.alternativeRevisionId)))
        throw new PlatformError('NOT_FOUND')
      tcaInputs.push({
        alternativeRevisionId: ref.alternativeRevisionId,
        ...(await tca.readForDecision(
          { ...context, now: new Date(clock.now()) },
          input.scope,
          ref,
          tx,
          purpose,
        )),
      })
    }
    return { caseRevision: loaded.revision, alternatives: loaded.alternatives, tcaInputs }
  }
  async previewWorkflow(
    context: RequestContext,
    input: WorkflowEvaluationCommand,
    clock: Clock,
    transaction?: EnterpriseReadPorts,
  ) {
    const work = async (tx: EnterpriseReadPorts) =>
      evaluateFixedDecisionWorkflow(
        await this.workflowInputs(tx, context, input, clock, true, 'process'),
        this.dependencies.hasher,
      )
    const document = transaction
      ? await work(transaction)
      : await this.dependencies.unitOfWork.readSnapshot(work)
    const checked = transaction
      ? await work(transaction)
      : await this.dependencies.unitOfWork.readSnapshot(work)
    if (checked.fingerprint !== document.fingerprint) throw new PlatformError('FINGERPRINT_CHANGED')
    return {
      caseRevisionId: input.expectedCaseRevisionId,
      previewFingerprint: document.fingerprint,
      document,
    }
  }
  async authorizeWorkflowReplay(
    context: RequestContext,
    input: WorkflowEvaluationCommand,
    clock: Clock,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'decision_evaluations')
    await tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    await this.workflowInputs(tx, context, input, clock, false, 'process')
  }
  async freezeWorkflow(
    context: RequestContext,
    input: WorkflowFreezeCommand,
    clock: Clock,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<StoredDecisionWorkflowEvaluation> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'decision_evaluations')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const id = await this.uuid({
        action:
          input.commandOrigin === 'automatic'
            ? 'decision.workflow.automatic'
            : 'decision.workflow.freeze',
        actor: actor.userId,
        scope: input.scope,
        caseId: input.caseId,
        key: input.logicalCommandId,
      })
      const existing = await tx.evaluations.getWorkflowById(input.scope, id)
      const fixed = await this.workflowInputs(
        tx,
        context,
        input,
        clock,
        existing === null,
        'process',
      )
      if (existing) {
        const refs = (values: WorkflowEvaluationCommand['tcaEvaluations']) =>
          values.map((v) => `${v.alternativeRevisionId}:${v.runId}:${v.fingerprint}`).sort()
        if (
          !sameId(existing.caseRevisionId, input.expectedCaseRevisionId) ||
          existing.document.fingerprint !== input.previewFingerprint ||
          canonicalJson(refs(existing.document.result.inputManifest.tcaInputs)) !==
            canonicalJson(refs(input.tcaEvaluations))
        )
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return existing
      }
      const document = await evaluateFixedDecisionWorkflow(fixed, this.dependencies.hasher)
      if (document.fingerprint !== input.previewFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const record = {
        ...input.scope,
        id,
        caseRevisionId: input.expectedCaseRevisionId,
        document,
        createdBy: actor.userId,
        createdAt: context.now.toISOString(),
      }
      await tx.evaluations.insertWorkflow(record)
      await this.workflowInputs(tx, context, input, clock, false, 'process')
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.decision_evaluated',
          targetId: id,
          details: {
            runId: id,
            inputHash: document.inputManifestHash,
            resultHash: document.resultHash,
            schemaVersion: 1,
            restrictionCodes: [
              ...new Set(
                document.result.alternativeResults.flatMap((r) => r.comparability.differences),
              ),
            ].slice(0, 100),
          },
        },
        tx.audit,
      )
      return record
    })
  }
  async readWorkflowEvaluation(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly evaluationRunId: string
    },
    clock: Clock,
  ): Promise<StoredDecisionWorkflowEvaluation> {
    const work = (tx: EnterpriseReadPorts) =>
      this.readWorkflowEvaluationInSnapshot(context, input, clock, tx)
    const record = await this.dependencies.unitOfWork.readSnapshot(work)
    const checked = await this.dependencies.unitOfWork.readSnapshot(work)
    if (record.document.fingerprint !== checked.document.fingerprint)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return record
  }
  /** 작업 완료 트랜잭션에서도 같은 원천·권한 검사를 재사용합니다. */
  async readWorkflowEvaluationInSnapshot(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly evaluationRunId: string
    },
    clock: Clock,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ): Promise<StoredDecisionWorkflowEvaluation> {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    const record = await tx.evaluations.getWorkflowById(input.scope, input.evaluationRunId)
    if (!record) throw new PlatformError('NOT_FOUND')
    await this.workflowInputs(
      tx,
      context,
      {
        ...input,
        expectedCaseRevisionId: record.caseRevisionId,
        tcaEvaluations: record.document.result.inputManifest.tcaInputs,
      },
      clock,
      false,
      purpose,
    )
    return record
  }
  async freeze(
    context: RequestContext,
    input: FreezeCommand,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<StoredDecisionEvaluation> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'decision_evaluations')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const id = await this.uuid({
        action: 'decision.freeze',
        actor: actor.userId,
        organizationId: input.scope.organizationId,
        caseId: input.caseId,
        key: input.logicalCommandId,
      })
      const existing = await tx.evaluations.getById(input.scope, id)
      if (existing !== null) {
        if (
          !sameId(existing.caseRevisionId, input.expectedCaseRevisionId) ||
          existing.document.fingerprint !== input.previewFingerprint
        )
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        const loaded = await this.load(tx, input.scope, input.caseId, existing.caseRevisionId)
        await tx.currentAccess.requireWriteAccess({
          actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
          references: await this.sources(
            tx,
            context,
            input.scope,
            loaded.alternatives,
            loaded.revision.targets,
          ),
        })
        return existing
      }
      const preview = await this.evaluation(tx, context, input, 'enterprise.write')
      await tx.currentAccess.requireWriteAccess({
        actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
        references: preview.references,
      })
      if (preview.document.fingerprint !== input.previewFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const value = {
        ...input.scope,
        id,
        caseRevisionId: input.expectedCaseRevisionId,
        document: preview.document,
        createdAt: context.now.toISOString(),
        createdBy: actor.userId,
      }
      await tx.evaluations.insert(value)
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.decision_evaluated',
          targetId: id,
          details: {
            runId: id,
            inputHash: value.document.inputManifestHash,
            resultHash: value.document.resultHash,
            schemaVersion: 1,
            restrictionCodes: [
              ...new Set(
                value.document.result.alternativeResults.flatMap(
                  (result) => result.comparability.differences,
                ),
              ),
            ].slice(0, 100),
          },
        },
        tx.audit,
      )
      return value
    })
  }
  async readEvaluation(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly evaluationRunId: string
    },
  ): Promise<StoredDecisionEvaluation> {
    let references: readonly EnterpriseDataReference[] = []
    let fixedInputs: Awaited<ReturnType<EnterpriseDecisions['load']>> | undefined
    const result = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const value = await tx.evaluations.getById(input.scope, input.evaluationRunId)
      if (!value) throw new PlatformError('NOT_FOUND')
      const loaded = await this.load(tx, input.scope, input.caseId, value.caseRevisionId)
      fixedInputs = loaded
      references = await this.sources(
        tx,
        context,
        input.scope,
        loaded.alternatives,
        loaded.revision.targets,
        'read',
      )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
      return value
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      if (fixedInputs)
        await this.sources(
          tx,
          context,
          input.scope,
          fixedInputs.alternatives,
          fixedInputs.revision.targets,
          'read',
        )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
        references,
      })
    })
    return result
  }
  readDecisionEvaluationInSnapshot(
    context: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; evaluationRunId: string },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ) {
    return this.legacyRecordEvaluationAccess(context, input, tx, purpose)
  }
  async readSupplyChainEvaluationInSnapshot(
    context: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; evaluationRunId: string },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ) {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: input.scope.organizationId,
      action: purpose === 'read' ? 'enterprise.read' : 'decision.record',
    })
    if (!tx.evaluations.getSupplyChainById) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const fixed = await tx.evaluations.getSupplyChainById(input.scope, input.evaluationRunId)
    if (!fixed) throw new PlatformError('NOT_FOUND')
    if (!sameId(fixed.document.inputManifest.input.caseId, input.caseId))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const resolver = new ResolveSupplyChainAnalysisJob({
      ...this.dependencies,
      decisions: this,
      // strict repository가 receipt와 등록 archive로 대사한 고정 문서의 핀입니다.
      engineArtifactHash: fixed.document.engineArtifactHash,
      ...(this.dependencies.supplyChainHydrator
        ? { hydrator: this.dependencies.supplyChainHydrator }
        : {}),
    })
    await resolver.requireStoredEvaluationAccess(
      context,
      fixed.document.inputManifest.input,
      tx,
      purpose,
    )
    return fixed
  }
  readRecordEvaluationInSnapshot(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      caseId: string
      evaluationRunId: string
      evaluationContractVersion?: 'token-supply-chain/1'
    },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ) {
    return this.recordEvaluationAccess(context, input, tx, purpose)
  }
  private async recordEvaluationAccess(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      caseId: string
      evaluationRunId: string
      evaluationContractVersion?: 'token-supply-chain/1'
    },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    if (input.evaluationContractVersion === 'token-supply-chain/1')
      return this.readSupplyChainEvaluationInSnapshot(context, input, tx, purpose)
    if (input.evaluationContractVersion !== undefined) throw new PlatformError('MALFORMED_REQUEST')
    return this.legacyRecordEvaluationAccess(context, input, tx, purpose)
  }
  private async legacyRecordEvaluationAccess(
    context: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; evaluationRunId: string },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    const legacy = await tx.evaluations.getById(input.scope, input.evaluationRunId)
    if (legacy) {
      const loaded = await this.load(tx, input.scope, input.caseId, legacy.caseRevisionId)
      const references = await this.sources(
        tx,
        context,
        input.scope,
        loaded.alternatives,
        loaded.revision.targets,
        purpose,
      )
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: purpose === 'read' ? 'enterprise.read' : 'decision.record',
        references,
      })
      return legacy
    }
    return this.readWorkflowEvaluationInSnapshot(
      context,
      input,
      { now: () => context.now.toISOString() },
      tx,
      purpose,
    )
  }
  async record(
    context: RequestContext,
    input: RecordCommand,
    transaction?: EnterpriseTransactionalPorts | null,
  ): Promise<DecisionRecord> {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'decisions')
    return this.write(transaction, async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'decision.record',
      })
      const loaded = await this.load(tx, input.scope, input.caseId, input.expectedCaseRevisionId)
      await this.sources(tx, context, input.scope, loaded.alternatives, loaded.revision.targets)
      const id = await this.uuid({
        action: 'decision.record',
        actor: actor.userId,
        organizationId: input.scope.organizationId,
        caseId: input.caseId,
        key: input.logicalCommandId,
      })
      const existing = await tx.evaluations.getDecisionRecord(input.scope, id)
      if (existing !== null) {
        await this.recordEvaluationAccess(
          context,
          {
            ...input,
            evaluationRunId: existing.evaluationRunId,
            evaluationContractVersion: existing.evaluationContractVersion,
          },
          tx,
          'process',
        )
        const references = [
          ...(await this.sources(
            tx,
            context,
            input.scope,
            loaded.alternatives,
            loaded.revision.targets,
          )),
        ]
        if (existing.supersedesRecordId !== null) {
          const previous = await tx.evaluations.getDecisionRecord(
            input.scope,
            existing.supersedesRecordId,
          )
          if (!previous) throw new PlatformError('INTEGRITY_VIOLATION')
          await this.recordEvaluationAccess(
            context,
            {
              ...input,
              evaluationRunId: previous.evaluationRunId,
              evaluationContractVersion: previous.evaluationContractVersion,
            },
            tx,
            'process',
          )
          const previousCase = await this.load(
            tx,
            input.scope,
            input.caseId,
            previous.caseRevisionId,
          )
          references.push(
            ...(await this.sources(
              tx,
              context,
              input.scope,
              previousCase.alternatives,
              previousCase.revision.targets,
            )),
          )
        }
        await tx.currentAccess.requireWriteAccess({
          actor,
          organizationId: input.scope.organizationId,
          action: 'decision.record',
          references,
        })
        if (
          !sameId(existing.caseRevisionId, input.expectedCaseRevisionId) ||
          !sameId(existing.evaluationRunId, input.evaluationRunId) ||
          existing.evaluationContractVersion !== input.evaluationContractVersion ||
          !sameId(existing.supersedesRecordId, input.expectedCurrentDecisionRecordId) ||
          !sameId(existing.selectedAlternativeRevisionId, input.selectedAlternativeRevisionId) ||
          existing.selectionType !== input.selectionType ||
          existing.reason !== input.reason ||
          canonicalJson(existing.conditions) !== canonicalJson(input.conditions)
        )
          throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return existing
      }
      if (!sameId(loaded.identity.currentRevisionId, input.expectedCaseRevisionId))
        throw new PlatformError('STALE_REVISION')
      if (
        input.evaluationContractVersion === 'token-supply-chain/1' &&
        loaded.identity.archivedAt !== null
      )
        throw new PlatformError('STALE_REVISION')
      const evaluation = await this.recordEvaluationAccess(context, input, tx, 'process')
      if (!sameId(evaluation.caseRevisionId, loaded.revision.id))
        throw new PlatformError('NOT_FOUND')
      const current = await tx.evaluations.getCurrentDecisionRecord(input.scope, input.caseId)
      if (!sameId(current?.id ?? null, input.expectedCurrentDecisionRecordId))
        throw new PlatformError('STALE_REVISION')
      const references = [
        ...(await this.sources(
          tx,
          context,
          input.scope,
          loaded.alternatives,
          loaded.revision.targets,
        )),
      ]
      if (current !== null) {
        await this.recordEvaluationAccess(
          context,
          {
            ...input,
            evaluationRunId: current.evaluationRunId,
            evaluationContractVersion: current.evaluationContractVersion,
          },
          tx,
          'process',
        )
        const currentCase = await this.load(tx, input.scope, input.caseId, current.caseRevisionId)
        references.push(
          ...(await this.sources(
            tx,
            context,
            input.scope,
            currentCase.alternatives,
            currentCase.revision.targets,
          )),
        )
      }
      await tx.currentAccess.requireWriteAccess({
        actor,
        organizationId: input.scope.organizationId,
        action: 'decision.record',
        references,
      })
      const value: DecisionRecord = {
        ...input.scope,
        id,
        caseRevisionId: evaluation.caseRevisionId,
        evaluationRunId: evaluation.id,
        ...(input.evaluationContractVersion === undefined
          ? {}
          : { evaluationContractVersion: input.evaluationContractVersion }),
        selectionType: input.selectionType,
        selectedAlternativeRevisionId: input.selectedAlternativeRevisionId,
        reason: input.reason,
        conditions: input.conditions,
        recordedAt: context.now.toISOString(),
        recordedBy: actor.userId,
        supersedesRecordId: input.expectedCurrentDecisionRecordId,
      }
      if (input.evaluationContractVersion === 'token-supply-chain/1') {
        if (evaluation.document.format !== 'ai-cost-dashboard/token-supply-chain-evaluation')
          throw new PlatformError('INTEGRITY_VIOLATION')
        try {
          assertDecisionRecord(value, {
            ...input.scope,
            evaluationRunId: evaluation.id,
            caseRevisionId: evaluation.caseRevisionId,
            evaluationContractVersion: input.evaluationContractVersion,
            alternativeRevisionIds: evaluation.document.result.rows.map(
              (row) => row.alternativeRevisionId,
            ),
            executionEligibleAlternativeRevisionIds: supplyChainExecutionEligibleIds(
              evaluation.document.result,
            ),
          })
        } catch {
          throw new PlatformError('VALIDATION_REQUIRED')
        }
      }
      await tx.evaluations.appendDecisionRecord(value, input.expectedCurrentDecisionRecordId)
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.decision_recorded',
          targetId: value.id,
          details: {
            evaluationRunId: evaluation.id,
            alternativeId: value.selectedAlternativeRevisionId,
            recordId: value.id,
          },
        },
        tx.audit,
      )
      return value
    })
  }
  async readRecord(
    context: RequestContext,
    input: { readonly scope: EnterpriseScope; readonly caseId: string; readonly recordId: string },
  ): Promise<DecisionRecord> {
    const value = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const record = await tx.evaluations.getDecisionRecord(input.scope, input.recordId)
      if (!record) throw new PlatformError('NOT_FOUND')
      return record
    })
    const check = (tx: EnterpriseReadPorts) =>
      this.recordEvaluationAccess(
        context,
        {
          scope: input.scope,
          caseId: input.caseId,
          evaluationRunId: value.evaluationRunId,
          ...(value.evaluationContractVersion === undefined
            ? {}
            : { evaluationContractVersion: value.evaluationContractVersion }),
        },
        tx,
        'read',
      )
    await this.dependencies.unitOfWork.readSnapshot(check)
    await this.dependencies.unitOfWork.readSnapshot(check)
    return value
  }
}
