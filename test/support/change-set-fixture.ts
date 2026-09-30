import { randomUUID } from 'node:crypto'
import { valueOrThrow } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import type { ChangeInput } from '@/application/platform/dtos/change-sets'
import type {
  CompileReleaseRequest,
  ImpactEstimator,
  ReleaseCompiler,
} from '@/application/platform/ports/release-compiler'
import type { RequestContext } from '@/application/platform/request-context'
import { ImportReferenceFile } from '@/application/platform/use-cases/catalog/import-reference-file'
import type { Actor } from '@/domain/platform/access/authorize'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createTestDatabase, type TestDatabase } from './db'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from './platform-db'

/** 정상 입력 2행과 알 수 없는 과금 항목 1행을 가진 공개 가격 파일이다. */
export const CHANGE_SET_CSV = [
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref',
  'OpenAI,native_api,gpt-5-4,input_token,1000000,2.50,USD,2026-09-01,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,output_token,1000000,15,USD,2026-09-01,https://example.com/p',
  'OpenAI,native_api,gpt-5-4,per_image,1,1,USD,2026-09-01,https://example.com/p',
].join('\n')

/** 조직 구성원 정보와 플랫폼 역할을 바꿔 쓸 수 있는 로그인 사용자다. */
export type UserActor = Extract<Actor, { kind: 'user' }>

export const PUBLISHER: UserActor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: ['price_publisher'],
}
export const EDITOR: UserActor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
  platformRoles: [],
}
export const CHANGE_SET_NOW = new Date('2026-09-30T03:00:00.000Z')
export const changeSetContext = (actor: Actor = PUBLISHER): RequestContext => ({
  actor,
  requestId: 'request-change-set',
  now: CHANGE_SET_NOW,
})

/** 모든 가격을 컴파일에 성공한 것으로 보고, 요청을 기록하는 시험용 컴파일러다. */
export class FakeCompiler implements ReleaseCompiler {
  requests: CompileReleaseRequest[] = []
  known: ReadonlySet<string> = new Set(['gpt-5-4'])
  async knownModelIds() {
    return this.known
  }
  async compile(request: CompileReleaseRequest) {
    this.requests.push(request)
    return {
      ok: true as const,
      release: {
        releaseId: request.releaseId,
        releaseDocument: {},
        modelCatalogDocument: {},
        usedLogicalKeys: [],
      },
    }
  }
}

/** 변경 항목이 계산에 연결되지 않은 것으로 보고하는 시험용 영향 계산이다. */
export const INCOMPLETE_IMPACT: ImpactEstimator = {
  async estimate({ changedLogicalKeys }) {
    return {
      complete: false,
      scenarios: [{ id: 'default', label: '대표', currency: 'USD', before: '10', after: '10' }],
      uncoveredLogicalKeys: changedLogicalKeys,
    }
  },
}

export interface ChangeSetFixture {
  readonly database: TestDatabase
  readonly candidates: readonly { id: string; logical_key: string; evidence_id: string }[]
  readonly deps: () => {
    readonly unitOfWork: DrizzleUnitOfWork
    readonly ids: CryptoIdGenerator
    readonly hasher: Sha256Hasher
  }
  readonly candidateInput: (index: number) => ChangeInput
}

/** 번들 릴리스를 적재하고, 공개 가격 출처에 가격 파일을 입력해 후보 3개를 만든다. */
export async function createChangeSetFixture(): Promise<ChangeSetFixture> {
  const database = await createTestDatabase()
  await seedPlatformIdentity(database)
  const hasher = new Sha256Hasher()
  valueOrThrow(
    await new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher,
    }).execute({ releaseDocument: release, catalogDocument: catalog, isDefault: true }),
  )
  const sourceId = randomUUID()
  await database.client.query(
    `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
     values ($1,'price','public','manual_upload','price-file/1',true,24)`,
    [sourceId],
  )
  const importer = new ImportReferenceFile({
    unitOfWork: new DrizzleUnitOfWork(database.db),
    parser: new ReferencePriceFileParser(),
    ids: new CryptoIdGenerator(),
    hasher,
  })
  const prepared = await importer.prepare({
    sourceId,
    format: 'csv',
    fileName: 'prices.csv',
    bytes: new TextEncoder().encode(CHANGE_SET_CSV),
  })
  await importer.execute(changeSetContext(), prepared)
  const candidates = (
    await database.client.query<{ id: string; logical_key: string; evidence_id: string }>(
      'select id, logical_key, evidence_id from staged_records order by row_location',
    )
  ).rows
  return {
    database,
    candidates,
    deps: () => ({
      unitOfWork: new DrizzleUnitOfWork(database.db),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    }),
    candidateInput: (index) => ({ kind: 'candidate', candidateId: candidates[index]!.id }),
  }
}
