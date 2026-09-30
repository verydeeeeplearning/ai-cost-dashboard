import type { ByteHasher, Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import type {
  ReferenceFileImportRequest,
  ReferenceFileImportResultDto,
} from '@/application/platform/dtos/reference-import'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CandidateIssue,
  CandidateRecord,
  CatalogSourceRecord,
  IngestionRunRecord,
} from '@/application/platform/ports/ingestion'
import type { ReferenceFileParser } from '@/application/platform/ports/reference-file-parser'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { authorize } from '@/domain/platform/access/authorize'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'

export interface ImportReferenceFileDependencies {
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly parser: ReferenceFileParser
  readonly ids: IdGenerator
  readonly hasher: Hasher & ByteHasher
}

/** 트랜잭션 밖에서 해석한 파일이다. 후보의 내용 해시까지 계산해 둔다. */
export interface PreparedReferenceFile {
  readonly request: ReferenceFileImportRequest
  readonly rawHash: string
  readonly safeName: string
  readonly candidates: readonly PreparedCandidate[]
}
interface PreparedCandidate {
  readonly logicalKey: string
  readonly contentHash: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly issues: readonly CandidateIssue[]
  readonly rowNumber: number
}

const PARSER_VERSION = 'price-file/1'
const CONTENT_TYPES = { csv: 'text/csv', json: 'application/json' } as const

const scopeKeyOf = (scope: ReferenceScope) =>
  scope.kind === 'public' ? 'public' : 'org:' + scope.organizationId.toLowerCase()

/** 경로 구분자 앞부분, 제어 문자, 슬래시를 지운다. 남는 글자가 없으면 형식별 기본 이름을 사용한다. */
function safeFileName(name: string, format: 'csv' | 'json'): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return (cleaned === '' ? `prices.${format}` : cleaned).slice(0, 200)
}

function countOf(candidates: readonly { readonly issues: readonly CandidateIssue[] }[]) {
  const has = (issues: readonly CandidateIssue[], severity: CandidateIssue['severity']) =>
    issues.some((issue) => issue.severity === severity)
  return {
    candidateCount: candidates.length,
    blockingCount: candidates.filter((item) => has(item.issues, 'blocking')).length,
    warningCount: candidates.filter(
      (item) => !has(item.issues, 'blocking') && has(item.issues, 'warning'),
    ).length,
  }
}

/**
 * 가격 관리자가 올린 참조 파일을 수집 실행으로 등록한다(UC16, UC46). 파일 해석과 정규화는 트랜잭션 밖에서 수행하고,
 * 원문 바이트·근거·후보·완료 실행·감사 기록은 한 트랜잭션에서 등록한다. 같은 출처에 같은 원문을 다시 올리면
 * 기존 실행을 반환하므로, 후보가 중복해서 생기지 않는다.
 */
export class ImportReferenceFile {
  constructor(private readonly dependencies: ImportReferenceFileDependencies) {}

  async prepare(request: ReferenceFileImportRequest): Promise<PreparedReferenceFile> {
    const parsed = this.dependencies.parser.parse({ format: request.format, bytes: request.bytes })
    const rows: PreparedCandidate[] = []
    for (const row of parsed.rows) {
      const candidate = normalizePriceRow(row)
      const payload = candidate.payload as unknown as Readonly<Record<string, unknown>>
      rows.push({
        logicalKey: candidate.logicalKey,
        payload,
        issues: candidate.issues,
        rowNumber: candidate.rowNumber,
        contentHash: await contentHash(
          { payload, issues: candidate.issues },
          this.dependencies.hasher,
        ),
      })
    }
    for (const error of parsed.rowErrors) {
      const issues: CandidateIssue[] = [{ code: error.code, severity: 'blocking' }]
      rows.push({
        logicalKey: `invalid-row:${error.rowNumber}`,
        payload: {},
        issues,
        rowNumber: error.rowNumber,
        contentHash: await contentHash({ payload: {}, issues }, this.dependencies.hasher),
      })
    }
    if (rows.length === 0)
      throw new PlatformError('INVALID_IMPORT', '가격 파일에 가격 행이 없다.', {
        fieldErrors: [
          { path: 'file', code: 'EMPTY_FILE', message: '가격 행을 1개 이상 입력한다.' },
        ],
      })
    rows.sort((left, right) => left.rowNumber - right.rowNumber)
    return {
      request,
      rawHash: await this.dependencies.hasher.sha256HexOfBytes(request.bytes),
      safeName: safeFileName(request.fileName, request.format),
      candidates: rows,
    }
  }

  execute(
    context: RequestContext,
    prepared: PreparedReferenceFile,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ReferenceFileImportResultDto> {
    if (transaction) return this.register(context, prepared, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.register(context, prepared, tx))
  }

  private async register(
    context: RequestContext,
    prepared: PreparedReferenceFile,
    tx: CatalogTransactionalPorts,
  ): Promise<ReferenceFileImportResultDto> {
    const { request } = prepared
    const source = await tx.ingestion.findSource(request.sourceId)
    if (source === null) throw new PlatformError('NOT_FOUND')
    requireImportPermission(context, source)
    if (source.kind !== 'price' || !source.enabled)
      throw new PlatformError('VALIDATION_FAILED', '사용 중인 가격 출처에만 파일을 입력한다.', {
        fieldErrors: [
          {
            path: 'sourceId',
            code: 'SOURCE_NOT_IMPORTABLE',
            message: '사용 중인 가격 출처를 선택한다.',
          },
        ],
      })

    const dedupKey = `upload:${scopeKeyOf(source.scope)}:${source.id}:${prepared.rawHash}`
    const existing = await tx.ingestion.findRunByDedupKey(dedupKey)
    if (existing !== null) return this.existingResult(existing, tx)

    const runId = this.dependencies.ids.next()
    await tx.ingestion.insertRun({
      id: runId,
      sourceId: source.id,
      scope: source.scope,
      trigger: 'manual_import',
      dedupKey,
      parserVersion: PARSER_VERSION,
      status: 'running',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: context.requestId,
      createdBy: context.actor.kind === 'user' ? context.actor.userId : null,
    })
    const evidence = await tx.ingestion.addEvidence({
      id: this.dependencies.ids.next(),
      sourceId: source.id,
      runId,
      scope: source.scope,
      sourceUrl: `upload:${prepared.safeName}`,
      pageIndex: 0,
      rawHash: prepared.rawHash,
      byteLength: request.bytes.byteLength,
      contentType: CONTENT_TYPES[request.format],
      observedAt: context.now,
      parserVersion: PARSER_VERSION,
      bytes: request.bytes,
      safeResponseMetadata: { contentType: CONTENT_TYPES[request.format] },
    })
    const stored = await tx.ingestion.addCandidates(
      prepared.candidates.map((candidate): Omit<CandidateRecord, 'state'> => ({
        id: this.dependencies.ids.next(),
        sourceId: source.id,
        runId,
        evidenceId: evidence.id,
        scope: source.scope,
        kind: 'price',
        logicalKey: candidate.logicalKey,
        contentHash: candidate.contentHash,
        payload: candidate.payload,
        issues: candidate.issues,
        rowLocation: `행 ${candidate.rowNumber}`,
      })),
    )
    await tx.ingestion.finishRun(runId, {
      status: 'completed',
      pageCount: 1,
      recordCount: stored.length,
      lastErrorCode: null,
      finishedAt: context.now,
    })
    const counts = countOf(stored)
    await recordAuditEvent(
      context,
      {
        organizationId: source.scope.kind === 'public' ? null : source.scope.organizationId,
        action: 'reference_file.imported',
        targetId: runId,
        details: {
          sourceId: source.id,
          candidates: counts.candidateCount,
          blocking: counts.blockingCount,
          warnings: counts.warningCount,
        },
      },
      tx.audit,
    )
    return { runId, evidenceId: evidence.id, duplicate: false, status: 'completed', ...counts }
  }

  private async existingResult(
    run: IngestionRunRecord,
    tx: CatalogTransactionalPorts,
  ): Promise<ReferenceFileImportResultDto> {
    const candidates = await tx.ingestion.listCandidates(run.id)
    const evidenceId = candidates[0]?.evidenceId
    // 실행·근거·후보는 한 트랜잭션에서 등록하므로, 완료되지 않았거나 후보가 없는 실행은 저장 상태의 손상이다.
    if (evidenceId === undefined || run.status === 'pending' || run.status === 'running')
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      runId: run.id,
      evidenceId,
      duplicate: true,
      status: run.status,
      ...countOf(candidates),
    }
  }
}

/**
 * 공개 출처는 가격 편집(catalog.edit), 조직 출처는 계약 관리(contract.manage) 권한이 필요하다. 조직 구성원이 아니면
 * 출처의 존재를 알리지 않으므로 404다.
 */
function requireImportPermission(context: RequestContext, source: CatalogSourceRecord): void {
  const permission = source.scope.kind === 'public' ? 'catalog.edit' : 'contract.manage'
  const result = authorize(context.actor, permission, source.scope)
  if (result.allowed) return
  if (result.reason === 'unauthenticated') throw new PlatformError('UNAUTHENTICATED')
  if (result.reason === 'not_member') throw new PlatformError('NOT_FOUND')
  throw new PlatformError('FORBIDDEN')
}
