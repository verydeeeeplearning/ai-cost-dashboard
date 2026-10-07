import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  type EnterpriseEvidenceRef,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseProvenance, type EnterpriseProvenance } from './revision'
import {
  ENTERPRISE_SOURCE_USES,
  assertEnterpriseSourceRightsRevision,
  decideEnterpriseSourceUse,
  type EnterpriseSourcePermissions,
  type EnterpriseSourceRightsRevision,
} from './source-rights'

export const ENTERPRISE_LINEAGE_STAGES = [
  'source',
  'capture',
  'evidence',
  'normalization',
  'applicability',
  'evaluation',
  'report',
] as const
export type EnterpriseLineageStage = (typeof ENTERPRISE_LINEAGE_STAGES)[number]

export interface EnterpriseLineageDependency {
  readonly ref: EnterpriseEvidenceRef
  readonly payloadHash: string
  readonly applicabilityHash: string
  readonly relationship: 'input' | 'derived_from'
}

export interface EnterpriseLineageNode {
  readonly ref: EnterpriseEvidenceRef
  readonly stage: EnterpriseLineageStage
  readonly payloadHash: string
  readonly applicabilityHash: string
  readonly provenance: EnterpriseProvenance
  readonly rights: readonly EnterpriseSourceRightsRevision[]
  readonly dependencies: readonly EnterpriseLineageDependency[]
}

export interface EnterpriseResolvedLineage {
  readonly scope: EnterpriseEvidenceRef
  readonly inputs: readonly EnterpriseLineageDependency[]
  readonly syntheticDependency: boolean
  readonly rightsRevisions: readonly EnterpriseSourceRightsRevision[]
  readonly permissions: EnterpriseSourcePermissions
  readonly auditRelations: readonly {
    readonly from: EnterpriseEvidenceRef
    readonly derivedFrom: EnterpriseLineageDependency
  }[]
}

function key(ref: EnterpriseEvidenceRef): string {
  return JSON.stringify([
    ref.scope,
    ref.scope === 'organization' ? ref.organizationId.toLowerCase() : null,
    ref.scope === 'organization' ? ref.dataMode : null,
    ref.dataType,
    ref.scope === 'organization' ? ref.revisionId.toLowerCase() : ref.revisionId,
    ref.scope === 'organization'
      ? ref.applicabilityRevisionId.toLowerCase()
      : ref.applicabilityRevisionId,
  ])
}

function assertHash(value: string, field: string): void {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
    throw new InvalidInputError(field, '정확한 소문자 SHA-256 해시가 필요합니다.')
  }
}

function rightsSignature(rights: EnterpriseSourceRightsRevision): string {
  return JSON.stringify([
    rights.entityId.toLowerCase(),
    rights.revisionNo,
    rights.parentRevisionId?.toLowerCase() ?? null,
    rights.schemaVersion,
    rights.payloadHash,
    rights.createdAt,
    rights.createdBy.toLowerCase(),
    rights.sourceKind,
    rights.sourceRevisionId,
    rights.checkedAt,
    rights.evidenceLocation,
    ENTERPRISE_SOURCE_USES.map((use) => rights.permissions[use]),
    rights.validFrom,
    rights.validUntil,
    rights.attribution,
    rights.restrictions,
  ])
}

/** 고정 계산 참조만 탐색하고, 다른 자료 공간의 derived_from은 감사 관계로만 보존합니다. */
export function resolveEnterpriseLineage(
  scope: EnterpriseScope,
  root: EnterpriseEvidenceRef,
  nodes: readonly EnterpriseLineageNode[],
  at: string,
): EnterpriseResolvedLineage {
  assertEnterpriseScope(scope)
  assertEnterpriseTimestamp(at, 'at')
  assertEnterpriseEvidenceRef(root, scope)
  const byRef = new Map<string, EnterpriseLineageNode>()
  for (const node of nodes) {
    assertEnterpriseEvidenceRef(node.ref, node.ref.scope === 'organization' ? node.ref : scope)
    assertHash(node.payloadHash, 'payloadHash')
    assertHash(node.applicabilityHash, 'applicabilityHash')
    if (byRef.has(key(node.ref))) {
      throw new InvalidInputError('nodes', '같은 고정 참조의 노드를 중복 등록할 수 없습니다.')
    }
    byRef.set(key(node.ref), node)
  }
  const visited = new Map<string, boolean>()
  const visiting = new Set<string>()
  const inputs: EnterpriseLineageDependency[] = []
  const rightsRevisions = new Map<string, EnterpriseSourceRightsRevision>()
  const auditRelations: {
    from: EnterpriseEvidenceRef
    derivedFrom: EnterpriseLineageDependency
  }[] = []

  function getNode(
    ref: EnterpriseEvidenceRef,
    hashes?: EnterpriseLineageDependency,
  ): EnterpriseLineageNode {
    const node = byRef.get(key(ref))
    if (node === undefined)
      throw new InvalidInputError('ref', '고정한 근거 개정을 찾을 수 없습니다.')
    if (
      hashes !== undefined &&
      (node.payloadHash !== hashes.payloadHash ||
        node.applicabilityHash !== hashes.applicabilityHash)
    ) {
      throw new InvalidInputError('hash', '고정 참조와 실제 개정의 원문·적용 해시가 다릅니다.')
    }
    return node
  }

  function visit(ref: EnterpriseEvidenceRef): boolean {
    assertEnterpriseEvidenceRef(ref, scope)
    if (
      ref.scope === 'public' &&
      ['organization_invoice', 'telemetry', 'labor_record', 'commercial_contract'].includes(
        ref.dataType,
      )
    ) {
      throw new InvalidInputError('scope', '조직 원천 자료를 공개 참조로 재분류할 수 없습니다.')
    }
    if (root.scope === 'public' && ref.scope === 'organization') {
      throw new InvalidInputError('scope', '공개 계산은 조직 내부 자료를 참조할 수 없습니다.')
    }
    const identity = key(ref)
    if (visiting.has(identity))
      throw new InvalidInputError('dependencies', '계산 계보에 순환 참조가 있습니다.')
    const cached = visited.get(identity)
    if (cached !== undefined) return cached
    const node = getNode(ref)
    if (!ENTERPRISE_LINEAGE_STAGES.includes(node.stage))
      throw new InvalidInputError('stage', '계보 단계가 유효하지 않습니다.')
    assertEnterpriseProvenance(node.provenance)
    if (node.provenance.sourceKind !== node.ref.dataType) {
      throw new InvalidInputError('sourceKind', '근거 참조와 원천 유형이 같아야 합니다.')
    }
    visiting.add(identity)
    let syntheticDependency = node.provenance.syntheticDependency
    let inputCount = 0
    for (const dependency of node.dependencies) {
      assertHash(dependency.payloadHash, 'payloadHash')
      assertHash(dependency.applicabilityHash, 'applicabilityHash')

      if (dependency.relationship === 'derived_from') {
        if (
          dependency.ref.scope === 'organization' &&
          dependency.ref.organizationId.toLowerCase() !== scope.organizationId.toLowerCase()
        ) {
          throw new InvalidInputError(
            'organizationId',
            '다른 조직의 내부 감사 관계를 참조할 수 없습니다.',
          )
        }
        assertEnterpriseEvidenceRef(
          dependency.ref,
          dependency.ref.scope === 'organization' ? dependency.ref : scope,
        )
        auditRelations.push(
          Object.freeze({
            from: Object.freeze({ ...ref }),
            derivedFrom: Object.freeze({
              ...dependency,
              ref: Object.freeze({ ...dependency.ref }),
            }),
          }),
        )
        continue
      }
      if (dependency.relationship !== 'input')
        throw new InvalidInputError('relationship', '계보 관계가 유효하지 않습니다.')
      getNode(dependency.ref, dependency)
      inputCount += 1
      syntheticDependency = visit(dependency.ref) || syntheticDependency
    }
    if (syntheticDependency && !node.provenance.syntheticDependency) {
      throw new InvalidInputError(
        'syntheticDependency',
        '계산 의존의 합성 표시는 최종 보고까지 유지해야 합니다.',
      )
    }
    if (inputCount === 0 && node.rights.length === 0) {
      throw new InvalidInputError('rights', '계보 원천에는 고정한 이용 조건 개정이 필요합니다.')
    }
    for (const rights of node.rights) {
      assertEnterpriseSourceRightsRevision(rights)
      const previous = rightsRevisions.get(rights.id.toLowerCase())
      if (previous !== undefined && rightsSignature(previous) !== rightsSignature(rights)) {
        throw new InvalidInputError(
          'rights',
          '같은 권리 개정의 해시·내용을 다르게 사용할 수 없습니다.',
        )
      }
      rightsRevisions.set(
        rights.id.toLowerCase(),
        Object.freeze({
          ...rights,
          permissions: Object.freeze({ ...rights.permissions }),
          restrictions: Object.freeze([...rights.restrictions]),
        }),
      )
    }
    if (
      inputCount === 0 &&
      !node.rights.some(
        (rights) =>
          rights.sourceKind === node.ref.dataType &&
          (node.ref.scope === 'organization'
            ? rights.sourceRevisionId.toLowerCase() === node.ref.revisionId.toLowerCase()
            : rights.sourceRevisionId === node.ref.revisionId),
      )
    ) {
      throw new InvalidInputError(
        'rights',
        '계보 원천과 권리 개정의 출처 유형·고정 개정이 같아야 합니다.',
      )
    }
    visiting.delete(identity)
    visited.set(identity, syntheticDependency)
    inputs.push(
      Object.freeze({
        ref: Object.freeze({ ...ref }),
        payloadHash: node.payloadHash,
        applicabilityHash: node.applicabilityHash,
        relationship: 'input',
      }),
    )
    return syntheticDependency
  }

  const syntheticDependency = visit(root)
  const rights = [...rightsRevisions.values()]
  const permissions = Object.fromEntries(
    ENTERPRISE_SOURCE_USES.map((use) => {
      const decisions = rights.map((revision) => decideEnterpriseSourceUse(revision, use, at))
      const state = decisions.some(
        (decision) => !decision.allowed && decision.reason !== 'unconfirmed',
      )
        ? 'denied'
        : decisions.some((decision) => !decision.allowed)
          ? 'unconfirmed'
          : 'allowed'
      return [use, state]
    }),
  ) as EnterpriseSourcePermissions
  return Object.freeze({
    scope: Object.freeze({ ...root }),
    inputs: Object.freeze(inputs),
    syntheticDependency,
    rightsRevisions: Object.freeze(rights),
    permissions: Object.freeze(permissions),
    auditRelations: Object.freeze(auditRelations),
  })
}
