import { PlatformError } from '@/application/platform/platform-errors'
import type { Clock } from '@/application/ports/clock'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseScope,
  type EnterpriseEvidenceRef,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  resolveEnterpriseLineage,
  type EnterpriseLineageNode,
  type EnterpriseResolvedLineage,
} from '@/domain/enterprise/lineage'
import type { EnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { EnterpriseEvidenceLineageReader } from './ports/evidence-lineage-reader'
import type { EnterpriseCurrentReadAccessReader } from './ports/current-access-reader'
import type { EnterpriseCurrentRightsReader } from './ports/evidence-repository'
import { enterpriseEvidenceDataReference, evidenceOrganizationContext } from './evidence-access'
export interface EnterpriseFieldManifestInput {
  readonly field: string
  readonly root: EnterpriseEvidenceRef
  readonly payloadHash: string
  readonly applicabilityHash: string
}
export interface EnterpriseInputManifest {
  readonly fields: readonly {
    readonly field: string
    readonly lineage: EnterpriseResolvedLineage
  }[]
  readonly syntheticDependency: boolean
}
/** 필드마다 실제 고정 개정·hash·조직·mode·현재 이용권을 검사하고 합성 의존을 반환합니다. */
export class ResolveEnterpriseInputManifest {
  constructor(
    private readonly deps: {
      readonly lineage: EnterpriseEvidenceLineageReader
      readonly currentAccess: EnterpriseCurrentReadAccessReader
      readonly currentRights: EnterpriseCurrentRightsReader
      readonly clock: Clock
    },
  ) {}
  async execute(
    actor: Actor,
    scope: EnterpriseScope,
    inputs: readonly EnterpriseFieldManifestInput[],
    uses: readonly EnterpriseSourceUse[] = ['process'],
  ): Promise<EnterpriseInputManifest> {
    assertEnterpriseScope(scope)
    if (
      inputs.length === 0 ||
      inputs.length > 100 ||
      new Set(inputs.map((input) => input.field)).size !== inputs.length ||
      uses.length === 0
    )
      throw new PlatformError('VALIDATION_FAILED')
    const nodes = new Map<string, EnterpriseLineageNode>(),
      visiting = new Set<string>()
    const refs = new Map<string, ReturnType<typeof enterpriseEvidenceDataReference>>()
    const key = (ref: EnterpriseEvidenceRef) =>
      JSON.stringify([
        ref.scope,
        ref.scope === 'organization' ? ref.organizationId.toLowerCase() : null,
        ref.scope === 'organization' ? ref.dataMode : null,
        ref.dataType,
        ref.scope === 'organization' ? ref.revisionId.toLowerCase() : ref.revisionId,
        ref.scope === 'organization'
          ? ref.applicabilityRevisionId.toLowerCase()
          : ref.applicabilityRevisionId,
      ])
    const load = async (ref: EnterpriseEvidenceRef): Promise<void> => {
      assertEnterpriseEvidenceRef(ref, scope)
      const identity = key(ref)
      if (visiting.has(identity)) throw new PlatformError('DEPENDENCY_CYCLE')
      if (nodes.has(identity)) return
      if (nodes.size >= 256) throw new PlatformError('VALIDATION_FAILED')
      const context =
        ref.scope === 'public' ? { scope: 'public' as const } : evidenceOrganizationContext(ref)
      const reference = enterpriseEvidenceDataReference(context, ref.dataType)
      await this.deps.currentAccess.requireReadAccess({
        actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references: [reference],
      })
      const node = await this.deps.lineage.getNode(ref)
      if (node === null) throw new PlatformError('NOT_FOUND')
      if (key(node.ref) !== identity) throw new PlatformError('INTEGRITY_VIOLATION')
      nodes.set(identity, node)
      refs.set(identity, reference)
      visiting.add(identity)
      for (const dependency of node.dependencies) {
        if (dependency.relationship === 'input') await load(dependency.ref)
        // derived_from은 감사 식별자입니다. 원문 조회와 계산 의존 탐색을 수행하지 않습니다.
      }
      visiting.delete(identity)
    }
    for (const input of inputs) {
      if (!/^[A-Za-z][A-Za-z0-9_.-]{0,199}$/.test(input.field))
        throw new PlatformError('VALIDATION_FAILED')
      await load(input.root)
      const root = nodes.get(key(input.root))!
      if (
        root.payloadHash !== input.payloadHash ||
        root.applicabilityHash !== input.applicabilityHash
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
    }
    const at = this.deps.clock.now()
    const fields = inputs.map((input) => ({
      field: input.field,
      lineage: resolveEnterpriseLineage(scope, input.root, [...nodes.values()], at),
    }))
    const seenRights = new Set<string>()
    for (const node of nodes.values())
      for (const rights of node.rights) {
        const context =
          node.ref.scope === 'public'
            ? { scope: 'public' as const }
            : evidenceOrganizationContext(node.ref)
        const identity = JSON.stringify([context, rights.sourceRevisionId])
        if (!seenRights.has(identity)) {
          await this.deps.currentRights.requireCurrentRights(
            context,
            rights.sourceRevisionId,
            uses,
            at,
          )
          seenRights.add(identity)
        }
      }
    await this.deps.currentAccess.requireReadAccess({
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: [...refs.values()],
    })
    return {
      fields,
      syntheticDependency: fields.some((field) => field.lineage.syntheticDependency),
    }
  }
}
