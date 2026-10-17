import { randomUUID } from 'node:crypto'
import type { Actor } from '@/domain/platform/access/authorize'
import { valueOrThrow } from '@/application/errors'
import type { ProjectDto, SaveResultDto } from '@/application/platform/dtos/projects'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import {
  createProjectApiRoutes,
  type ProjectApiRouteId,
} from '@/infrastructure/http/routes/project-api'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase } from './db'
import type { TestDatabase } from './db'
import { callRoute } from './http'
import { seedPlatformIdentity, ORG_ID, USER_ID, SECOND_USER_ID } from './platform-db'
import { PARITY_SCENARIOS } from './scenarios'

export const HTTP_INPUT = PARITY_SCENARIOS[0]![1]
export const HTTP_NOW = new Date('2026-09-28T00:00:00.000Z')

export async function createProjectHttpFixture(
  onQuery?: (query: string) => void,
  options: {
    readonly database?: TestDatabase
    readonly initializeIdentity?: boolean
    readonly requestNow?: () => Date
    readonly organizationId?: string
  } = {},
) {
  const database = options.database ?? (await createTestDatabase(onQuery))
  const organizationId = (options.organizationId ?? ORG_ID).toLowerCase()
  if (options.initializeIdentity !== false) await seedPlatformIdentity(database, organizationId)
  const hasher = new Sha256Hasher()
  valueOrThrow(
    await new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher,
    }).execute({ releaseDocument: release, catalogDocument: catalog, isDefault: true }),
  )
  const parsed = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!parsed.ok) throw new Error('시험 설정 오류')
  let actor: Actor = {
    kind: 'user',
    userId: USER_ID,
    verifiedEmail: 'owner@example.com',
    memberships: [{ organizationId, roles: ['admin'] }],
    platformRoles: [],
  }
  let seq = 0
  const unitOfWork = new DrizzleUnitOfWork(database.db)
  const deps = {
    config: parsed.config,
    requestId: () => `project-http-${++seq}`,
    now: () => 1000,
    requestNow: options.requestNow ?? (() => HTTP_NOW),
    log: () => undefined,
    currentActor: { current: async () => actor },
    idempotency: { store: new DrizzleIdempotencyStore(database.db), unitOfWork, hasher },
    unitOfWork,
    hasher,
    ids: { next: randomUUID },
    parser: new ScenarioInputParserAdapter(),
    timer: { nowMs: () => ++seq },
    csv: new CsvResultExporter(),
    json: new JsonResultExporter(),
  }
  const handlers = createProjectApiRoutes(deps)
  function request(path: string, method = 'GET', body?: unknown, key: string = randomUUID()) {
    return new Request(`https://example.test${path}`, {
      method,
      headers:
        method === 'GET'
          ? {}
          : {
              Origin: 'https://example.test',
              Authorization: 'Bearer session-token',
              'Content-Type': 'application/json',
              'Idempotency-Key': key,
            },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }
  function call(
    id: ProjectApiRouteId,
    path: string,
    params: Record<string, string> = {},
    method = 'GET',
    body?: unknown,
    key?: string,
  ) {
    return callRoute(handlers[id], request(path, method, body, key), params)
  }
  async function project() {
    const r = await call('D2', '/api/projects', {}, 'POST', {
      organizationId,
      name: '도입 검토',
      defaultCurrency: 'USD',
    })
    if (r.status !== 201) throw new Error(`프로젝트 생성 실패 ${JSON.stringify(r.body)}`)
    return r.body as ProjectDto
  }
  async function scenario(projectId: string, name = '기본안') {
    const r = await call('D8', `/api/projects/${projectId}/scenarios`, { projectId }, 'POST', {
      name,
      input: HTTP_INPUT,
    })
    if (r.status !== 201) throw new Error(`시나리오 생성 실패 ${JSON.stringify(r.body)}`)
    return r.body as SaveResultDto
  }
  async function role(roles: 'viewer' | 'editor' | 'approver' | 'admin') {
    const organizationRole = roles === 'approver' ? 'budget_approver' : roles
    await database.client.query(
      'update memberships set roles = $1 where organization_id = $2 and user_id = $3',
      [[organizationRole], organizationId, SECOND_USER_ID],
    )
    actor = {
      kind: 'user',
      userId: SECOND_USER_ID,
      verifiedEmail: 'member@example.com',
      memberships: [{ organizationId, roles: [organizationRole] }],
      platformRoles: [],
    }
  }
  return {
    database,
    handlers,
    deps,
    request,
    call,
    project,
    scenario,
    role,
    setActor: (value: Actor) => {
      actor = value
    },
  }
}
