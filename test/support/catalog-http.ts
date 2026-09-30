import { randomUUID } from 'node:crypto'
import { DbEvidenceStore } from '@/infrastructure/db/repositories/db-evidence-store'
import { DbScheduledCheckStore } from '@/infrastructure/db/repositories/scheduled-check-store'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  createCatalogManagementRoutes,
  type CatalogManagementRouteId,
} from '@/infrastructure/http/routes/catalog-management-api'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import { callRoute } from './http'
import type { createProjectHttpFixture } from './project-http'

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>

/** 가격 관리 API를 실제 컴파일러·영향 계산·근거 저장소로 조립한다. */
function catalogRoutes(f: Fixture) {
  const source = new DbReleaseDocumentSource(f.database.db)
  return createCatalogManagementRoutes({
    ...f.deps,
    compiler: new DocumentReleaseCompiler(source),
    estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    evidence: new DbEvidenceStore(f.database.db),
    fileParser: new ReferencePriceFileParser(),
    scheduledChecks: new DbScheduledCheckStore(f.database.db),
    requireSeparateApprover: false,
  })
}

/** 가격 관리 API를 호출하고 JSON 응답을 읽는다. */
export function catalogApi(f: Fixture) {
  const routes = catalogRoutes(f)
  return (
    id: CatalogManagementRouteId,
    path: string,
    params: Record<string, string> = {},
    method = 'GET',
    body?: unknown,
    key: string = randomUUID(),
  ) => callRoute(routes[id], f.request(path, method, body, key), params)
}

/** 원문 파일처럼 JSON이 아닌 응답을 그대로 받는다. */
export function rawCatalogRoute(f: Fixture) {
  const routes = catalogRoutes(f)
  return (id: CatalogManagementRouteId, path: string, params: Record<string, string>) =>
    routes[id](f.request(path), { params: Promise.resolve(params) })
}
