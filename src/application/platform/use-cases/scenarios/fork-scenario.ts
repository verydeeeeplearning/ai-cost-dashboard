import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { IdGenerator } from '@/application/ports/id-generator'
import { checkOrganizationAccess } from '@/application/platform/access-guard'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { StoredScenario } from '@/application/platform/ports/project-repositories'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertQuota, type RevisionWriter } from '@/application/platform/revision-writer'
import type { RevisionAssumptions } from '@/domain/platform/projects/revision'
import { assertProjectWritable } from '@/domain/platform/projects/project'
import {
  assertForkPurpose,
  normalizeScenarioName,
  type ForkPurpose,
} from '@/domain/platform/projects/scenario'
import { requireProject, withProjectTransaction } from '../projects/project-context'
import { saveResult } from '../projects/project-mappers'
import { requireScenario, requireUniqueName } from './scenario-context'

export interface ForkScenarioRequest {
  readonly sourceRevisionId: string
  readonly purpose: ForkPurpose
  readonly name: string
  readonly targetProjectId?: string
  readonly referenceReleaseId?: string
  /** 가격 갱신 복제의 새 계약 가격 버전이다. 형식 5 시나리오만 지정할 수 있다. */
  readonly contractReleaseId?: string | null
  /** 새 모델 비교의 편집 입력이다. 가격 갱신 복제에서 원본과 독립 검증한다. */
  readonly comparisonInput?: unknown
}

/**
 * 가격 갱신 복제의 입력이다. 형식 5 시나리오는 공개·계약 가격 ID만 바꾸고, 계약 정책·평가일·환율 개정·성능 선택은
 * 유지한다. 참조 선택이 없는 시나리오는 계약 가격을 지정할 수 없다.
 */
function priceRefreshInput(
  input: ScenarioInput,
  publicReleaseId: string,
  contractReleaseId: string | null,
): ScenarioInput {
  if (input.references === undefined) {
    if (contractReleaseId !== null)
      throw new PlatformError('VALIDATION_FAILED', '계약 가격은 형식 5 시나리오만 지정할 수 있다.')
    return { ...input, releaseId: publicReleaseId }
  }
  return {
    ...input,
    releaseId: contractReleaseId ?? publicReleaseId,
    references: { ...input.references, publicReleaseId, contractReleaseId },
  }
}

/** U35: 보관한 원본도 같은 조직의 활성 프로젝트에 새 시나리오로 복제한다. */
export class ForkScenario {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
      readonly writer: RevisionWriter
    },
  ) {}
  execute(
    context: RequestContext,
    request: ForkScenarioRequest,
    transaction?: ProjectTransactionalPorts | null,
  ) {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        if (!['copy', 'experiment', 'price_refresh'].includes(request.purpose))
          throw new PlatformError('VALIDATION_FAILED')
        const access = await checkOrganizationAccess(
          context.actor,
          'revision.read',
          request.sourceRevisionId,
          (id, ids) => tx.revisions.findInOrganizations(id, ids),
        )
        if (!access.ok) throw access.error
        const source = access.resource
        const sourceScope = await requireScenario(tx, context, source.scenarioId, 'revision.read')
        const targetId = request.targetProjectId ?? sourceScope.project.id
        if (!(await tx.projects.findInOrganizations(targetId, [source.organizationId])))
          throw new PlatformError('NOT_FOUND')
        const project = await requireProject(tx, context, targetId, 'scenario.clone', true)
        assertProjectWritable(project)
        const name = normalizeScenarioName(request.name)
        await requireUniqueName(tx, source.organizationId, targetId, name)
        assertQuota(
          'scenariosPerProject',
          await tx.scenarios.countByProject(source.organizationId, targetId),
        )
        const sourceInput = source.input as ScenarioInput
        const input =
          request.purpose === 'price_refresh'
            ? priceRefreshInput(
                sourceInput,
                request.referenceReleaseId ?? source.referenceReleaseId,
                request.contractReleaseId ?? null,
              )
            : { ...sourceInput, releaseId: request.referenceReleaseId ?? source.referenceReleaseId }
        if (request.comparisonInput !== undefined && request.purpose !== 'price_refresh')
          throw new PlatformError('VALIDATION_FAILED')
        const prepared = await this.dependencies.writer.prepare(
          {
            input: request.comparisonInput === undefined ? input : request.comparisonInput,
            note: source.note,
            assumptions: source.assumptions as RevisionAssumptions,
          },
          tx,
          {
            organizationId: source.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : null,
            // 가격 갱신 복제는 새 가격 선택이므로 철회 상태를 확인하고, 일반 복제는 원본 버전을 유지한다.
            keptReleaseId: request.purpose === 'price_refresh' ? null : source.referenceReleaseId,
          },
        )
        assertForkPurpose(request.purpose, source.referenceReleaseId, prepared.input.releaseId)
        if (
          request.comparisonInput !== undefined &&
          (request.referenceReleaseId !== prepared.input.releaseId ||
            (request.contractReleaseId !== undefined &&
              request.contractReleaseId !== (prepared.input.references?.contractReleaseId ?? null)))
        )
          throw new PlatformError('VALIDATION_FAILED')
        const scenario: StoredScenario = {
          id: this.dependencies.ids.next(),
          organizationId: source.organizationId,
          projectId: targetId,
          name,
          status: 'active',
          latestRevisionId: null,
          latestRevisionNumber: 0,
          forkedFromRevisionId: source.id,
          forkPurpose: request.purpose,
          createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
          createdAt: context.now,
          updatedAt: context.now,
          archivedAt: null,
          archivedBy: null,
        }
        await tx.scenarios.insert(scenario)
        const saved = await this.dependencies.writer.write(
          context,
          scenario,
          prepared,
          tx,
          request.purpose === 'experiment' ? 'experiment' : 'fork',
        )
        await tx.projects.update({ ...project, updatedAt: context.now })
        await recordAuditEvent(
          context,
          {
            organizationId: source.organizationId,
            action: 'scenario.forked',
            targetId: scenario.id,
            beforeRevisionId: source.id,
            afterRevisionId: saved.revision.id,
            details: { sourceScenarioId: source.scenarioId, purpose: request.purpose },
          },
          tx.audit,
        )
        return saveResult(tx, saved)
      },
    )
  }
}
