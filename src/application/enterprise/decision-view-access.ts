import type { RequestContext } from '@/application/platform/request-context'
import type { Clock } from '@/application/ports/clock'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  type EnterpriseEvidenceRef,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseApplicabilityTarget } from '@/domain/enterprise/evidence-source'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import type { EnterpriseDataReference } from './access'
import { decisionEvidenceDataKind } from './decision-target-access'
import { requireEvidenceReferenceAccess } from './evidence-reference-access'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from './ports/enterprise-unit-of-work'

/** 서버가 조회한 값과 전체 의존 관계입니다. 클라이언트가 권한 근거를 지정할 수 없습니다. */
export interface DecisionViewField {
  readonly scope: EnterpriseScope
  readonly value: unknown
  readonly references: readonly EnterpriseDataReference[]
  readonly evidenceRefs: readonly EnterpriseEvidenceRef[]
  readonly targets: readonly EnterpriseApplicabilityTarget[]
  readonly dependsOn: readonly string[]
  readonly action?: PlatformAction
}

export type DecisionViewFieldResult =
  | { readonly state: 'available'; readonly value: unknown }
  | {
      readonly state: 'restricted'
      readonly value: null
      readonly reasonCode: 'CURRENT_ACCESS_RESTRICTED'
    }

function requireScope(expected: EnterpriseScope, actual: EnterpriseScope): void {
  if (
    actual.organizationId.toLowerCase() !== expected.organizationId.toLowerCase() ||
    actual.dataMode !== expected.dataMode
  )
    throw new PlatformError('NOT_FOUND')
}

function referencesOf(
  scope: EnterpriseScope,
  field: DecisionViewField,
): readonly EnterpriseDataReference[] {
  requireScope(scope, field.scope)
  for (const reference of field.references)
    if (
      reference.kind === 'organization' &&
      reference.organizationId.toLowerCase() !== scope.organizationId.toLowerCase()
    )
      throw new PlatformError('NOT_FOUND')
  return [
    ...field.references,
    ...field.evidenceRefs.map((ref): EnterpriseDataReference => {
      if (ref.scope === 'public') return { kind: 'public' }
      requireScope(scope, ref)
      return {
        kind: 'organization',
        organizationId: ref.organizationId,
        dataKind: decisionEvidenceDataKind(ref.dataType),
      }
    }),
  ]
}

function fieldOrder(fields: Readonly<Record<string, DecisionViewField>>): readonly string[] {
  const ids = Object.keys(fields).sort()
  if (ids.length > 128 || ids.some((id) => !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)))
    throw new PlatformError('INTEGRITY_VIOLATION')
  const active = new Set<string>()
  const completed = new Set<string>()
  const order: string[] = []
  const visit = (id: string): void => {
    if (!Object.hasOwn(fields, id) || active.has(id)) throw new PlatformError('INTEGRITY_VIOLATION')
    if (completed.has(id)) return
    active.add(id)
    for (const dependency of fields[id]!.dependsOn) visit(dependency)
    active.delete(id)
    completed.add(id)
    order.push(id)
  }
  ids.forEach(visit)
  return order
}

/** 값의 저장·hash와 별도로 현재 반환 허용을 검사합니다. 명령 권한은 실행 시 다시 검사합니다. */
export class ReadDecisionViewAccess {
  constructor(
    private readonly unitOfWork: Pick<EnterpriseUnitOfWork, 'readSnapshot'>,
    private readonly clock: Clock,
  ) {}

  async execute(
    context: RequestContext,
    scope: EnterpriseScope,
    storedScope: EnterpriseScope,
    fields: Readonly<Record<string, DecisionViewField>>,
  ): Promise<Readonly<Record<string, DecisionViewFieldResult>>> {
    assertEnterpriseScope(scope)
    const check = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      requireScope(scope, storedScope)
      const order = fieldOrder(fields)
      const references = new Map(order.map((id) => [id, referencesOf(scope, fields[id]!)]))
      const restricted = new Set<string>()
      for (const id of order) {
        const field = fields[id]!
        if (field.dependsOn.some((dependency) => restricted.has(dependency))) {
          restricted.add(id)
          continue
        }
        try {
          const actor = await tx.currentAccess.requireReadAccess({
            actor: context.actor,
            organizationId: scope.organizationId,
            action: field.action ?? 'enterprise.read',
            references: references.get(id)!,
          })
          await requireEvidenceReferenceAccess(
            tx,
            { ...context, actor, now: new Date(this.clock.now()) },
            scope,
            field.evidenceRefs,
            field.targets,
            'read',
          )
        } catch (error) {
          if (
            !(error instanceof PlatformError) ||
            !['FORBIDDEN', 'EVIDENCE_ACCESS_REVOKED', 'VALIDATION_REQUIRED'].includes(error.code)
          )
            throw error
          restricted.add(id)
        }
      }
      return restricted
    }
    await this.unitOfWork.readSnapshot(check)
    // 계산/조회 중 회수된 역할·원천 이용권은 새 읽기 범위에서 다시 확인합니다.
    const restricted = await this.unitOfWork.readSnapshot(check)
    return Object.fromEntries(
      Object.keys(fields)
        .sort()
        .map((id): [string, DecisionViewFieldResult] => [
          id,
          restricted.has(id)
            ? { state: 'restricted', value: null, reasonCode: 'CURRENT_ACCESS_RESTRICTED' }
            : { state: 'available', value: fields[id]!.value },
        ]),
    )
  }
}
