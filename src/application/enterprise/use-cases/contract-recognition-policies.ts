import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import {
  evaluateContractTransitionTimeline,
  type ContractTransitionRecognitionRevision,
} from '@/domain/enterprise/contract-transition-timeline'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from '../ports/current-access-reader'
import type { ContractTransitionRecognitionReader } from '../ports/contract-transition-recognition-reader'
import { enterpriseRevisionHash } from '../revision-hash'

export interface ContractRecognitionEdit {
  readonly scope: EnterpriseScope
  readonly contractId: string
  readonly expectedRevisionId: string
  readonly expectedGeneration: number
  readonly fields: Pick<ContractTransitionRecognitionRevision, 'method' | 'lines'>
}
export interface ContractRecognitionDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly ids: IdGenerator
  readonly hasher: Hasher
  readonly capabilities: EnterpriseCapabilities
}
async function currentSources(
  tx: EnterpriseReadPorts,
  c: RequestContext,
  contract: CommercialContractRevision,
  purpose: 'read' | 'process' = 'process',
) {
  for (const ref of contract.evidence) {
    // Declared synthetic fixtures do not become real public evidence or customer observations.
    if (ref.scope === 'public' && ref.dataType === 'synthetic_fixture') continue
    const context =
      ref.scope === 'public'
        ? { scope: 'public' as const }
        : { ...contract, scope: 'organization' as const }
    // 저장 reader가 업무 적용과 native 원문을 대사한 계획 가정은 계약 개정에 재귀 적용하지 않습니다.
    // 계약 생성 전 업무에 고정한 가정을 새 정책 개정에서도 사용하되 현재 처리 권리는 다시 확인합니다.
    if (
      contract.status === 'hypothesis' &&
      contract.dataMode === 'demo' &&
      ref.scope === 'organization' &&
      ref.dataType === 'user_assumption'
    ) {
      const evidence = await tx.evidence.getEvidence(context, ref.revisionId)
      if (
        !evidence ||
        evidence.provenance.sourceKind !== 'user_assumption' ||
        !evidence.provenance.syntheticDependency ||
        evidence.obtainedBy !== 'estimated'
      )
        throw new PlatformError('VALIDATION_BLOCKED', 'CONTRACT_SOURCE_UNCONFIRMED')
      await tx.evidence.requireCurrentRights(
        context,
        evidence.sourceRevisionId,
        purpose === 'read' ? ['read'] : ['read', 'process', 'internal_report'],
        c.now.toISOString(),
      )
      continue
    }
    const binding = await tx.evidence.readFixedEvidenceBinding(
      context,
      ref.revisionId,
      ref.applicabilityRevisionId,
      contract.id,
    )
    if (!binding) throw new PlatformError('VALIDATION_BLOCKED', 'CONTRACT_SOURCE_UNCONFIRMED')
    await tx.evidence.requireCurrentRights(
      context,
      binding.source.id,
      purpose === 'read' ? ['read'] : ['read', 'process', 'internal_report'],
      c.now.toISOString(),
    )
  }
}
/** Policy writes are management revisions; existing cash event facts are preserved. */
export class ContractRecognitionPolicies implements ContractTransitionRecognitionReader {
  constructor(private readonly d: ContractRecognitionDependencies) {}
  async authorizeReplay(
    c: RequestContext,
    input: ContractRecognitionEdit,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'commercial_contracts')
    if (input.scope.dataMode !== 'demo' || !tx.contractRecognitionPolicies)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'commercial_contract.manage',
      references: [],
    })
    const identity = await tx.commercialContracts.getById(input.scope, input.contractId)
    const contract = await tx.commercialContracts.getRevision(input.scope, input.expectedRevisionId)
    if (
      !identity ||
      identity.archivedAt !== null ||
      !contract ||
      contract.entityId !== identity.id ||
      contract.revisionNo !== input.expectedGeneration
    )
      throw new PlatformError('NOT_FOUND')
    await currentSources(tx, c, contract)
  }
  async authorize(
    c: RequestContext,
    input: ContractRecognitionEdit,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'commercial_contracts')
    if (input.scope.dataMode !== 'demo' || !tx.contractRecognitionPolicies)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'commercial_contract.manage',
      references: [],
    })
    const identity = await tx.commercialContracts.getById(input.scope, input.contractId)
    const contract = identity?.currentRevisionId
      ? await tx.commercialContracts.getRevision(input.scope, identity.currentRevisionId)
      : null
    if (!identity || !contract || identity.archivedAt !== null) throw new PlatformError('NOT_FOUND')
    if (
      identity.currentRevisionId !== input.expectedRevisionId ||
      identity.generation !== input.expectedGeneration
    )
      throw new PlatformError('REVISION_CONFLICT')
    await currentSources(tx, c, contract)
    return { actor, identity, contract }
  }
  async execute(
    c: RequestContext,
    input: ContractRecognitionEdit,
    transaction?: EnterpriseTransactionalPorts | null,
  ) {
    const work = async (tx: EnterpriseTransactionalPorts) => {
      const { actor, identity, contract } = await this.authorize(c, input, tx)
      const previousPolicy = contract.recognitionPolicyRevisionId
        ? await tx.contractRecognitionPolicies!.getRevision(
            input.scope,
            contract.recognitionPolicyRevisionId,
          )
        : null
      const id = this.d.ids.next(),
        policyId = this.d.ids.next(),
        createdAt = c.now.toISOString()
      const draft: CommercialContractRevision = {
        ...contract,
        id,
        revisionNo: contract.revisionNo + 1,
        parentRevisionId: contract.id,
        createdAt,
        createdBy: actor.userId,
        recognitionPolicyRevisionId: policyId,
        paymentEvents: contract.paymentEvents.map((e) => ({
          ...e,
          originRevision: { entityId: contract.entityId, revisionId: id },
        })),
      }
      const revision = { ...draft, payloadHash: await enterpriseRevisionHash(draft, this.d.hasher) }
      const raw: ContractTransitionRecognitionRevision = {
        ...input.scope,
        id: policyId,
        entityId: previousPolicy?.entityId ?? this.d.ids.next(),
        revisionNo: (previousPolicy?.revisionNo ?? 0) + 1,
        parentRevisionId: previousPolicy?.id ?? null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt,
        createdBy: actor.userId,
        contractRevision: { entityId: contract.entityId, revisionId: revision.id },
        provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
        ...input.fields,
      }
      const policy = { ...raw, payloadHash: await enterpriseRevisionHash(raw, this.d.hasher) }
      evaluateContractTransitionTimeline({
        ...revision,
        period: revision.effectivePeriod,
        asOf: revision.effectivePeriod.start,
        keep: [{ contract: revision, recognition: policy }],
        change: [{ contract: revision, recognition: policy }],
      })
      await tx.contractRecognitionPolicies!.insert(policy, revision)
      if (
        !(await tx.commercialContracts.saveRevision(input.scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId,
          expectedGeneration: input.expectedGeneration,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      try {
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId: input.scope.organizationId,
            action: 'enterprise.commercial_contract_revised',
            targetId: identity.id,
            beforeRevisionId: contract.id,
            afterRevisionId: revision.id,
            details: {
              revisionId: revision.id,
              generation: revision.revisionNo,
              dataMode: input.scope.dataMode,
            },
          },
          tx.audit,
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return {
        identity: {
          ...identity,
          currentRevisionId: revision.id,
          generation: revision.revisionNo,
          updatedAt: createdAt,
        },
        revision,
        policy,
      }
    }
    return transaction ? work(transaction) : this.d.unitOfWork.writeSnapshot(work)
  }
  readFixed(
    c: RequestContext,
    scope: EnterpriseScope,
    contractRevisionId: string,
    policyRevisionId: string,
  ) {
    return this.read(c, scope, contractRevisionId, policyRevisionId, 'process')
  }
  readStored(
    c: RequestContext,
    scope: EnterpriseScope,
    contractRevisionId: string,
    policyRevisionId: string,
  ) {
    return this.read(c, scope, contractRevisionId, policyRevisionId, 'read')
  }
  private async read(
    c: RequestContext,
    scope: EnterpriseScope,
    contractRevisionId: string,
    policyRevisionId: string,
    purpose: 'read' | 'process',
  ) {
    const work = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'commercial_contract.read',
        references: [],
      })
      const contract = await tx.commercialContracts.getRevision(scope, contractRevisionId)
      if (!contract) throw new PlatformError('NOT_FOUND')
      if (contract.recognitionPolicyRevisionId !== policyRevisionId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const policy = await tx.contractRecognitionPolicies?.getRevision(scope, policyRevisionId)
      if (!policy) return null
      await currentSources(tx, c, contract, purpose)
      return policy
    }
    const policy = await this.d.unitOfWork.readSnapshot(work)
    await this.d.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'commercial_contract.read',
      references: [],
    })
    // Recheck in a fresh snapshot immediately before publishing the calculation input.
    return policy ? this.d.unitOfWork.readSnapshot(work) : null
  }
}
