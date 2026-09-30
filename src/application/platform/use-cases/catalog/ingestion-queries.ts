import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CandidateIssue,
  CatalogSourceRecord,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { requireCatalogManager } from '../publication/catalog-queries'
import { requireCatalogEditor } from '../publication/change-set-support'

export interface IngestionSourceDto {
  readonly id: string
  readonly kind: CatalogSourceRecord['kind']
  readonly scope: ReferenceScope
  readonly connectorType: string
  readonly parserVersion: string
  readonly enabled: boolean
  readonly lastRun: {
    readonly id: string
    readonly status: IngestionRunRecord['status']
    readonly recordCount: number
    readonly finishedAt: string | null
  } | null
}

export interface IngestionCandidateDto {
  readonly id: string
  readonly logicalKey: string
  readonly rowLocation: string
  readonly state: 'pending' | 'included' | 'rejected'
  readonly issues: readonly CandidateIssue[]
  readonly payload: Readonly<Record<string, unknown>>
  readonly evidenceId: string
}

export interface IngestionRunDetailDto {
  readonly id: string
  readonly sourceId: string
  readonly scope: ReferenceScope
  readonly trigger: IngestionRunRecord['trigger']
  readonly status: IngestionRunRecord['status']
  readonly recordCount: number
  readonly lastErrorCode: string | null
  readonly createdAt: string
  readonly finishedAt: string | null
  readonly candidates: readonly IngestionCandidateDto[]
}

/** 수집 출처와 실행 조회다(I1, I4). 공개 범위는 가격 편집 권한, 조직 범위는 계약 관리 권한이 필요하다. */
export class IngestionQueries {
  constructor(private readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>) {}

  /** I1: 범위에 등록한 출처와 마지막 실행 상태다. 비밀 값과 요청 주소는 반환하지 않는다. */
  async listSources(
    context: RequestContext,
    scope: ReferenceScope,
  ): Promise<{ readonly items: readonly IngestionSourceDto[] }> {
    requireCatalogManager(context, scope)
    return this.unitOfWork.run(async (tx) => ({
      items: (await tx.ingestion.listSources(scope)).map((source) => ({
        id: source.id,
        kind: source.kind,
        scope: source.scope,
        connectorType: source.connectorType,
        parserVersion: source.parserVersion,
        enabled: source.enabled,
        lastRun:
          source.lastRun === null
            ? null
            : {
                id: source.lastRun.id,
                status: source.lastRun.status,
                recordCount: source.lastRun.recordCount,
                finishedAt: source.lastRun.finishedAt?.toISOString() ?? null,
              },
      })),
    }))
  }

  /** I4: 수집 실행과 후보를 행 순서로 반환한다. 공개 실행은 가격 편집 권한이 없으면 존재를 알리지 않는다. */
  getRun(context: RequestContext, runId: string): Promise<IngestionRunDetailDto> {
    return this.unitOfWork.run(async (tx) => {
      const run = await tx.ingestion.findRun(runId)
      if (run === null) throw new PlatformError('NOT_FOUND')
      requireCatalogEditor(context, run.scope, run.scope.kind === 'public')
      const candidates = await tx.ingestion.listCandidates(run.id)
      return {
        id: run.id,
        sourceId: run.sourceId,
        scope: run.scope,
        trigger: run.trigger,
        status: run.status,
        recordCount: run.recordCount,
        lastErrorCode: run.lastErrorCode,
        createdAt: run.createdAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
        candidates: candidates.map((candidate) => ({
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
}
