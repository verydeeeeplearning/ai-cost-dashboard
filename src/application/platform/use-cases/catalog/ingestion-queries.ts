import { PlatformError } from '@/application/platform/platform-errors'
import type {
  IngestionRunDetailDto,
  IngestionSourceDto,
} from '@/application/platform/dtos/catalog-management'
import type {
  CatalogSourceRecord,
  CatalogSourceSummary,
} from '@/application/platform/ports/ingestion'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { requireCatalogManager } from '../publication/catalog-queries'
import { requireCatalogEditor } from '../publication/change-set-support'
import { collectProblemOf, RETRYABLE_INGESTION_ERRORS } from '../ingestion/ingestion-runs'
import { requireOrganization } from '../organizations/require-organization'

/** 수집 실행(I2)과 같은 규칙으로 수집 가능 여부를 판단한다. 커넥터 목록이 없으면 수집할 수 없다. */
function collectable(
  source: CatalogSourceRecord,
  connectors: SourceConnectorResolver | undefined,
): boolean {
  return connectors !== undefined && collectProblemOf(source, connectors) === null
}

/** 재개(I5)가 받아들이는 실행이다. 진행 중인 실행은 lease가 끝난 뒤 일일 수집이 이어서 처리한다. */
function resumable(run: NonNullable<CatalogSourceSummary['lastRun']>): boolean {
  if (run.status === 'partial' || run.status === 'pending') return true
  return (
    run.status === 'failed' &&
    run.lastErrorCode !== null &&
    RETRYABLE_INGESTION_ERRORS.includes(run.lastErrorCode)
  )
}

/** 수집 출처와 실행 조회다(I1, I4). 공개 범위는 가격 편집 권한, 조직 범위는 계약 관리 권한이 필요하다. */
export class IngestionQueries {
  constructor(
    private readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>,
    private readonly connectors?: SourceConnectorResolver,
  ) {}

  /** I1: 범위에 등록한 출처와 마지막 실행 상태다. 비밀 값과 요청 주소는 반환하지 않는다. */
  async listSources(
    context: RequestContext,
    scope: ReferenceScope,
  ): Promise<{ readonly items: readonly IngestionSourceDto[] }> {
    requireCatalogManager(context, scope)
    return this.unitOfWork.run(async (tx) => {
      requireCatalogManager(await this.currentContext(tx, context, scope), scope)
      return {
        items: (await tx.ingestion.listSources(scope)).map((source) => {
          const canCollect = collectable(source, this.connectors)
          return {
            id: source.id,
            kind: source.kind,
            scope: source.scope,
            connectorType: source.connectorType,
            parserVersion: source.parserVersion,
            enabled: source.enabled,
            autoPublish: source.autoPublish,
            collectable: canCollect,
            lastRun:
              source.lastRun === null
                ? null
                : {
                    id: source.lastRun.id,
                    status: source.lastRun.status,
                    pageCount: source.lastRun.pageCount,
                    recordCount: source.lastRun.recordCount,
                    heldCount: source.lastRun.heldCount,
                    lastErrorCode: source.lastRun.lastErrorCode,
                    resumable: canCollect && resumable(source.lastRun),
                    finishedAt: source.lastRun.finishedAt?.toISOString() ?? null,
                  },
          }
        }),
      }
    })
  }

  /** I4: 수집 실행과 후보를 행 순서로 반환한다. 공개 실행은 가격 편집 권한이 없으면 존재를 알리지 않는다. */
  getRun(context: RequestContext, runId: string): Promise<IngestionRunDetailDto> {
    return this.unitOfWork.run(async (tx) => {
      const run = await tx.ingestion.findRun(runId)
      if (run === null) throw new PlatformError('NOT_FOUND')
      requireCatalogEditor(
        await this.currentContext(tx, context, run.scope),
        run.scope,
        run.scope.kind === 'public',
      )
      const candidates = await tx.ingestion.listCandidates(run.id)
      const pipelineExecution = await tx.pipeline?.find(run.id)
      return {
        ...(pipelineExecution ? { pipelineExecution } : {}),
        id: run.id,
        sourceId: run.sourceId,
        scope: run.scope,
        trigger: run.trigger,
        status: run.status,
        pageCount: run.pageCount,
        recordCount: run.recordCount,
        lastErrorCode: run.lastErrorCode,
        createdAt: run.createdAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
        candidates: candidates.map((candidate) => ({
          kind: candidate.kind,
          id: candidate.id,
          logicalKey: candidate.logicalKey,
          rowLocation: candidate.rowLocation,
          state: candidate.state,
          issues: candidate.issues,
          payload: candidate.payload,
          evidenceId: candidate.evidenceId,
        })),
      }
    })
  }
  private async currentContext(
    tx: CatalogTransactionalPorts,
    context: RequestContext,
    scope: ReferenceScope,
  ): Promise<RequestContext> {
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    if (scope.kind === 'organization') {
      await requireOrganization(tx, context, scope.organizationId, 'contract.manage')
      return context
    }
    return {
      ...context,
      actor: {
        ...context.actor,
        platformRoles: (await tx.platformRoles.listByUser(context.actor.userId)).map(
          (row) => row.role,
        ),
      },
    }
  }
}
