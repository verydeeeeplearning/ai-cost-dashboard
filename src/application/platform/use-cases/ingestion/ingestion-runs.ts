import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { IngestionRunDto } from '@/application/platform/dtos/ingestion-run'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CatalogSourceRecord,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'
import type {
  IngestionTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { authorize } from '@/domain/platform/access/authorize'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { ingestionRunDto, type ExecuteSourceRun } from './execute-source-run'
import { FIXED_PUBLIC_ECB_CONNECTOR } from '../../fixed-public-fx-policy'

/** 같은 실행에서 다시 시도할 수 있는 수집 오류다. 나머지 실패는 새 실행을 만든다. */
export const RETRYABLE_INGESTION_ERRORS: readonly string[] = [
  'SOURCE_TIMEOUT',
  'SOURCE_RATE_LIMITED',
  'SOURCE_NETWORK_ERROR',
  'SOURCE_HTTP_ERROR',
  'TIME_BUDGET_EXCEEDED',
  'SOURCE_LIST_INCOMPLETE',
]
const MAX_DEDUP_KEY_LENGTH = 200
/** 자동 수집하는 출처 종류다. 모델 발견(DW2), 가격(2C 4), 공개 벤치마크 성능(2C 5), 환율(2C 6)이다. */
const COLLECTABLE_KINDS: readonly CatalogSourceRecord['kind'][] = [
  'model',
  'model_performance',
  'price',
  'throughput',
  'fx',
]

/**
 * 출처를 자동 수집할 수 없는 사유다. 수집할 수 있으면 null이다. 사용 중인 가격·성능 출처이고, 서버 등록부에 커넥터가
 * 있으며, 파서 버전이 등록부와 같아야 한다. 환율 출처도 같은 규칙을 사용한다. 수동 수집(I2), 일일 수집(UC19), 출처 목록(I1)이 같은 규칙을 사용한다.
 */
export function collectProblemOf(
  source: CatalogSourceRecord,
  connectors: SourceConnectorResolver,
): string | null {
  if (!source.enabled || !COLLECTABLE_KINDS.includes(source.kind))
    return '사용 중인 모델·가격·성능·환율 출처만 수집한다.'
  const connector = connectors.connectorFor(source)
  if (connector === null) return '자동 수집을 등록하지 않은 출처다.'
  if (connector.parserVersion !== source.parserVersion)
    return '출처의 파서 버전이 서버 등록부와 다르다.'
  return null
}

export interface IngestionRunDependencies {
  readonly unitOfWork: UnitOfWork<IngestionTransactionalPorts>
  readonly connectors: SourceConnectorResolver
  readonly ids: IdGenerator
  readonly executor: Pick<ExecuteSourceRun, 'execute'>
}

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()

/** 공개 출처는 가격 편집, 조직 출처는 계약 관리 권한이 필요하다. 조직 구성원이 아니면 출처의 존재를 알리지 않는다. */
export function scheduledSource(source: CatalogSourceRecord): boolean {
  if (source.connectorType === FIXED_PUBLIC_ECB_CONNECTOR) return false
  return (
    source.scope.kind === 'public' ||
    (source.kind === 'model_performance' && source.connectorType === 'artificial-analysis-free')
  )
}
function requireCollectPermission(context: RequestContext, source: CatalogSourceRecord): void {
  const scope = source.scope
  if (context.actor.kind === 'system') {
    if (context.actor.source === 'catalog_cron' && scheduledSource(source)) return
    throw new PlatformError('FORBIDDEN')
  }
  const permission = scope.kind === 'public' ? 'catalog.edit' : 'contract.manage'
  const result = authorize(context.actor, permission, scope)
  if (result.allowed) return
  if (result.reason === 'unauthenticated') throw new PlatformError('UNAUTHENTICATED')
  if (result.reason === 'not_member') throw new PlatformError('NOT_FOUND')
  throw new PlatformError('FORBIDDEN')
}

function notCollectable(message: string): PlatformError {
  return new PlatformError('VALIDATION_FAILED', message, {
    fieldErrors: [{ path: 'sourceId', code: 'SOURCE_NOT_COLLECTABLE', message }],
  })
}

export interface CreateIngestionRunRequest {
  readonly sourceId: string
  /** 수동 실행은 요청의 멱등 키, 예약 실행은 UTC 예약 날짜(YYYY-MM-DD)다. */
  readonly slot: string
  readonly trigger: 'manual' | 'schedule'
}

/**
 * 등록한 출처의 수집 실행을 만들고, 같은 요청이면 기존 실행을 반환한다(UC15). 실행 키는 출처, 범위, 파서 버전, 요청
 * 구분(멱등 키 또는 예약 날짜)으로 정한다. 실행 생성은 짧은 트랜잭션으로 확정하고, 실제 수집은 트랜잭션 밖에서
 * ExecuteSourceRun이 진행한다.
 */
export class CreateIngestionRun {
  constructor(private readonly dependencies: IngestionRunDependencies) {}

  async execute(
    context: RequestContext,
    request: CreateIngestionRunRequest,
  ): Promise<IngestionRunDto & { readonly duplicate: boolean }> {
    const { unitOfWork, connectors, ids } = this.dependencies
    return unitOfWork.run(async (tx) => {
      const source = await tx.ingestion.findSource(request.sourceId)
      if (source === null) throw new PlatformError('NOT_FOUND')
      requireCollectPermission(context, source)
      if (
        context.actor.kind === 'system' &&
        source.scope.kind === 'organization' &&
        request.trigger !== 'schedule'
      )
        throw new PlatformError('FORBIDDEN')
      this.requireCollectable(source, connectors)
      const dedupKey = [
        request.trigger,
        scopeKeyOf(source.scope),
        source.id,
        source.parserVersion,
        request.slot,
      ]
        .join(':')
        .slice(0, MAX_DEDUP_KEY_LENGTH)
      const existing = await tx.ingestion.findRunByDedupKey(dedupKey)
      if (existing !== null) return { ...ingestionRunDto(existing), duplicate: true }
      const run: Omit<IngestionRunRecord, 'createdAt' | 'finishedAt'> = {
        id: ids.next(),
        sourceId: source.id,
        scope: source.scope,
        trigger: request.trigger,
        dedupKey,
        parserVersion: source.parserVersion,
        status: 'pending',
        pageCount: 0,
        recordCount: 0,
        lastErrorCode: null,
        requestId: context.requestId,
        createdBy: context.actor.kind === 'user' ? context.actor.userId : null,
      }
      await tx.ingestion.insertRun(run)
      return {
        ...ingestionRunDto({ ...run, createdAt: context.now, finishedAt: null }),
        duplicate: false,
      }
    })
  }

  private requireCollectable(source: CatalogSourceRecord, connectors: SourceConnectorResolver) {
    const problem = collectProblemOf(source, connectors)
    if (problem !== null) throw notCollectable(problem)
  }
}

/**
 * 중단한 수집 실행을 마지막 확정 페이지부터 재개한다(UC18). 완료한 실행은 다시 처리하지 않고, 재시도할 수 없는
 * 오류로 실패했거나 파서 버전이 바뀐 실행은 INGESTION_NOT_RESUMABLE로 거부한다. 유효한 lease가 있으면
 * ExecuteSourceRun이 INGESTION_RUN_IN_PROGRESS로 거부한다.
 */
export class ResumeSourceRun {
  constructor(private readonly dependencies: IngestionRunDependencies) {}

  async execute(context: RequestContext, runId: string): Promise<IngestionRunDto> {
    const { unitOfWork, connectors, executor } = this.dependencies
    const run = await unitOfWork.run(async (tx) => {
      const found = await tx.ingestion.findRun(runId)
      if (found === null) throw new PlatformError('NOT_FOUND')
      const source = await tx.ingestion.findSource(found.sourceId)
      if (source === null) throw new PlatformError('NOT_FOUND')
      requireCollectPermission(context, source)
      if (found.status === 'completed') return found
      const connector = source === null ? null : connectors.connectorFor(source)
      const retryable =
        found.status !== 'failed' ||
        (found.lastErrorCode !== null && RETRYABLE_INGESTION_ERRORS.includes(found.lastErrorCode))
      if (
        source === null ||
        !source.enabled ||
        connector === null ||
        connector.parserVersion !== found.parserVersion ||
        !retryable
      )
        throw new PlatformError('INGESTION_NOT_RESUMABLE', undefined, {
          details: { runId, status: found.status, lastErrorCode: found.lastErrorCode },
        })
      await recordAuditEvent(
        context,
        {
          organizationId: found.scope.kind === 'public' ? null : found.scope.organizationId,
          action: 'ingestion.resumed',
          targetId: found.id,
          details: { sourceId: found.sourceId, pages: found.pageCount },
        },
        tx.audit,
      )
      return found
    })
    if (run.status === 'completed') return ingestionRunDto(run)
    return executor.execute(context, runId)
  }
}
