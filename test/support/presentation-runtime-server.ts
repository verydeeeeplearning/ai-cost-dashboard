import { prepareFullPresentation } from './presentation-full-seed'
import { recoverPresentationLock } from './presentation-recover'
import { recoverPresentationReview } from './presentation-review-recovery'
import { installFullPresentationHub } from './presentation-hub-handler'
import { readPresentationFollowupReadPlans } from './presentation-followup-reads'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { z } from 'zod'
import {
  createPresentationRuntimeDatabase,
  reopenPresentationRuntimeDatabase,
} from '@/infrastructure/db/presentation-runtime-database'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { PlatformError } from '@/application/platform/platform-errors'
import type { LocalPresentationBootstrap } from '@/application/enterprise/dtos/local-presentation'
import { installLocalPresentationRuntime } from '@/infrastructure/enterprise/local-presentation-runtime'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'
import { seedPresentationGpuCase } from '@/infrastructure/enterprise/presentation-gpu-seed'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { readPresentationDataset } from '@/infrastructure/enterprise/presentation-case-catalog'
import { createPresentationFixture } from './enterprise-presentation'
import {
  EnterpriseDiskFixtureBudget,
  enterpriseTestRunId,
  enterpriseTestStorageBytes,
} from './enterprise-test-storage'
import { installUiNextHttpRuntime, readUiNextHttpRuntime } from './enterprise-ui-next-http-runtime'
import { USER_ID, ORG_ID, SECOND_USER_ID } from './platform-db'
import { callRoute } from './http'

interface RuntimeDescriptor {
  readonly fullDataset?: boolean
  readonly format: 'local-presentation-runtime/1'
  readonly runId: string
  readonly directory: string
  readonly sessionId: string
  readonly datasetVersion: string
  readonly origin: string
  readonly bootstrap: LocalPresentationBootstrap
}
const descriptorSchema = z.strictObject({
  fullDataset: z.boolean().optional(),
  format: z.literal('local-presentation-runtime/1'),
  runId: z.uuid(),
  directory: z.string().min(1),
  sessionId: z.uuid(),
  datasetVersion: z.string().min(1),
  origin: z.url(),
  bootstrap: z.strictObject({
    organizationId: z.uuid(),
    dataMode: z.literal('demo'),
    sessionId: z.uuid(),
    datasetVersion: z.string().min(1),
    catalogKey: z.literal('CS-A02'),
    serviceId: z.uuid(),
    organizationName: z.string().min(1).max(200),
    caseId: z.uuid(),
    evaluationRunId: z.uuid(),
    expectedFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  }),
})
export async function runPresentationRuntime(options: {
  port: number
  skippedEnvLoads: () => number
  production?: boolean
  nextDirectory?: string
  nextConfig?: import('next').NextConfig
  organizationId?: string
}) {
  const runId = enterpriseTestRunId(),
    root = resolve('.data/enterprise-test-runs', runId),
    descriptorFile = resolve(root, 'presentation-runtime.json')
  const origin = `http://localhost:${options.port}`,
    budget = new EnterpriseDiskFixtureBudget(runId),
    dataset = readPresentationDataset()
  const progress = (phase: string) =>
    console.log(`PRESENTATION_PROGRESS ${JSON.stringify({ runId, phase })}`)
  progress('storage-preflight')
  await budget.preflight(1024 ** 3)
  const storageOptions = {
    runId,
    budget,
    storageBytes: enterpriseTestStorageBytes,
    datasetVersion: dataset.version,
    createClient: (directory: string) => new PGlite(directory),
  }
  let previous: RuntimeDescriptor | null = null
  let preparation: {
    runId: string
    directory: string
    sessionId: string
    datasetVersion: string
  } | null = null
  if (['--resume', '--recover'].includes(process.env.ENTERPRISE_PRESENTATION_ACTION ?? '')) {
    try {
      previous = descriptorSchema.parse(JSON.parse(await readFile(descriptorFile, 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      preparation = z
        .strictObject({
          runId: z.uuid(),
          directory: z.string().min(1),
          sessionId: z.uuid(),
          datasetVersion: z.string().min(1),
        })
        .parse(JSON.parse(await readFile(resolve(root, 'presentation-preparation.json'), 'utf8')))
      if (preparation.runId !== runId || preparation.datasetVersion !== dataset.version)
        throw new Error('준비 중인 실행의 소유·자료판이 다릅니다.')
    }
    if (
      previous &&
      (previous.format !== 'local-presentation-runtime/1' ||
        previous.runId !== runId ||
        previous.datasetVersion !== dataset.version ||
        previous.sessionId !== previous.bootstrap.sessionId ||
        previous.bootstrap.datasetVersion !== dataset.version)
    )
      throw new Error('로컬 실행의 소유·자료판이 다릅니다. 원문을 보존합니다.')
  }
  if (process.env.ENTERPRISE_PRESENTATION_ACTION === '--recover') {
    const recovered = await recoverPresentationLock(
      runId,
      (previous ?? preparation)!.directory,
      dataset.version,
    )
    await budget.record('presentation-abandoned-lock-preserved', recovered)
  }
  progress(previous || preparation ? 'database-reopen' : 'database-create')
  const database =
    previous || preparation
      ? await reopenPresentationRuntimeDatabase({
          ...storageOptions,
          directory: (previous ?? preparation)!.directory,
        })
      : await createPresentationRuntimeDatabase(storageOptions)
  const requestNow = () => new Date(),
    clock = { now: () => requestNow().toISOString() }
  let application: Awaited<ReturnType<(typeof import('next'))['default']>> | undefined
  try {
    progress('case-restore-or-prepare')
    const restored =
      previous || preparation
        ? await new FilePresentationCaseCatalog(resolve(root, 'presentation-receipts')).get({
            organizationId: previous?.bootstrap.organizationId ?? options.organizationId ?? ORG_ID,
            dataMode: 'demo',
            sessionId: (previous ?? preparation)!.sessionId,
            datasetVersion: dataset.version,
          })
        : null
    if ((previous || preparation) && !restored)
      throw new Error('저장한 업무 참조가 없습니다. 기존 DB를 다시 준비하지 않습니다.')
    const f = await createPresentationFixture({
      organizationId: previous?.bootstrap.organizationId ?? options.organizationId ?? ORG_ID,
      database,
      initializeIdentity: previous === null && preparation === null,
      requestNow,
      sessionId: previous?.sessionId ?? preparation?.sessionId ?? randomUUID(),
      origin,
      ...(restored ? { services: restored.services } : {}),
    })
    if (!previous && !preparation)
      await writeFile(
        resolve(root, 'presentation-preparation.json'),
        JSON.stringify(
          {
            runId,
            directory: database.directory,
            sessionId: f.input.sessionId,
            datasetVersion: dataset.version,
          },
          null,
          2,
        ) + '\n',
        { flag: 'wx' },
      )
    const reviewRecovery = await recoverPresentationReview(f)
    if (reviewRecovery) f.input.previous = reviewRecovery
    let bootstrap: LocalPresentationBootstrap
    let full: Awaited<ReturnType<typeof prepareFullPresentation>> | undefined
    if (!previous || previous.fullDataset) {
      full = await prepareFullPresentation(f, root, progress, {
        readCompleted: previous !== null || preparation !== null,
      })
      const b = full.receipt.bindings.find((r) => r.catalogKey === 'CS-A02')!
      bootstrap = {
        organizationId: f.input.organizationId,
        dataMode: 'demo',
        sessionId: f.input.sessionId,
        datasetVersion: dataset.version,
        catalogKey: 'CS-A02',
        serviceId: b.serviceId,
        organizationName: dataset.organizationName,
        caseId: b.workspace!.caseId,
        evaluationRunId: b.workspace!.evaluationRunId!,
        expectedFingerprint: b.workspace!.fingerprint,
      }
      const followup = full.receipt.bindings.find((row) => row.catalogKey === 'CS-J05')!
      installFullPresentationHub(
        full,
        origin,
        await readPresentationFollowupReadPlans(root, {
          organizationId: full.receipt.organizationId,
          dataMode: full.receipt.dataMode,
          sessionId: full.receipt.sessionId,
          datasetVersion: full.receipt.datasetVersion,
          caseId: followup.target.entityId,
          caseRevisionId: followup.target.revisionId,
        }),
      )
    } else if (previous) {
      const response = await callRoute(
        createEnterpriseDecisionRoutes(f.deps).caseRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/decision-cases/${previous.bootstrap.caseId}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, caseId: previous.bootstrap.caseId },
      )
      if (response.status !== 200)
        throw new Error('저장한 검토 대상을 읽지 못했습니다. 다른 자료로 대체하지 않습니다.')
      bootstrap = previous.bootstrap
    } else {
      await database.client.query(
        "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
        [USER_ID],
      )
      const observations = { ...f.observationDeps, requestNow }
      const captureDeps = {
        ...observations,
        evidence: {
          uow: { run: observations.unitOfWork.run.bind(observations.unitOfWork) },
          clock,
          ids: f.deps.ids,
          hasher: f.deps.hasher,
        },
      }
      const params = { organizationId: f.input.organizationId }
      const prepared = await callRoute(
        createPublicEconomicBootstrapRoutes(captureDeps).prepare,
        f.request(
          `/api/organizations/${params.organizationId}/enterprise/public-economic-references/prepare`,
          'POST',
          { dataMode: 'demo' },
        ),
        params,
      )
      if (prepared.status !== 201)
        throw new Error(`공개 자료를 준비하지 못했습니다: ${prepared.status}`)
      const publicDeps = {
        ...f.deps,
        requestNow,
        clock,
        reader: new PublishedPublicEconomicRegistry(
          new DrizzlePublishedPublicEconomicBindingReader(database.db),
        ),
        access: new ReadPublicEconomicAccess(f.deps.unitOfWork),
      }
      const result = await seedPresentationGpuCase(
        { ...f.tcaDeps, requestNow },
        publicDeps,
        { ...f.evidenceDeps, requestNow, clock },
        captureDeps,
        f.input,
      )
      const service = f.input.services.find((s) => s.key === 'U02')!
      bootstrap = {
        organizationId: f.input.organizationId,
        dataMode: 'demo',
        sessionId: f.input.sessionId,
        datasetVersion: dataset.version,
        catalogKey: 'CS-A02',
        serviceId: service.entityId,
        organizationName: dataset.organizationName,
        caseId: result.draft.decisionCase.id,
        evaluationRunId: result.evaluation.id,
        expectedFingerprint: result.evaluation.document.fingerprint,
      }
      const catalog = new FilePresentationCaseCatalog(resolve(root, 'presentation-receipts'))
      await catalog.save(
        {
          format: 'enterprise-presentation-seed/1',
          organizationId: f.input.organizationId,
          dataMode: 'demo',
          sessionId: f.input.sessionId,
          datasetVersion: dataset.version,
          createdAt: clock.now(),
          state: 'preparing',
          completedSteps: ['services', 'CS-A02'],
          services: f.input.services,
          bindings: [
            {
              catalogKey: 'CS-A02',
              serviceId: service.entityId,
              period: dataset.planningPeriod,
              target: {
                kind: 'decision',
                entityId: result.draft.decisionCase.id,
                revisionId: result.draft.revision.id,
              },
            },
          ],
        },
        0,
      )
    }
    installLocalPresentationRuntime({ origin, bootstrap })
    const actor = await f.deps.currentActor.current()
    if (!actor) throw new Error('로컬 실행 주체가 없습니다.')
    const container = createServerContainer(
      {
        DATABASE_URL: `postgresql://postgres@localhost:${options.port}/presentation?sslmode=disable`,
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: database.db as unknown as PlatformDatabase, log: () => {} },
    )
    installUiNextHttpRuntime({
      database: database.db as unknown as PlatformDatabase,
      capabilities: full?.deps.capabilities ?? f.deps.capabilities,
      containerReads: 0,
      databaseReads: 0,
      actor,
      container: {
        ...container,
        identity: () => ({
          currentActor: {
            current: async () => {
              const current = readUiNextHttpRuntime().actor
              if (!current) throw new PlatformError('UNAUTHENTICATED')
              return current
            },
          },
          identityProvider: {
            verifiedProfile: async () => {
              throw new Error('실제 고객 인증 연결은 보류했습니다.')
            },
          },
        }),
      },
    })
    const { default: next } = await import('next')
    progress('next-prepare')
    application = next({
      dev: !options.production,
      dir: options.nextDirectory ?? resolve('.'),
      conf: options.nextConfig,
      hostname: 'localhost',
      port: options.port,
      webpack: true,
    })
    await application.prepare()
    await database.assertStorage()
    const descriptor: RuntimeDescriptor = {
      fullDataset: !!full,
      format: 'local-presentation-runtime/1',
      runId,
      directory: database.directory,
      sessionId: bootstrap.sessionId,
      datasetVersion: dataset.version,
      origin,
      bootstrap,
    }
    await mkdir(root, { recursive: true })
    await writeFile(descriptorFile, JSON.stringify(descriptor, null, 2) + '\n', {
      flag: previous ? 'w' : 'wx',
    })
    const handler = application.getRequestHandler(),
      journal: { method: string; path: string; status: number }[] = []
    let closing = false
    let previousSecondaryRoles: string[] | null = null
    const secondaryRoles = async () =>
      (
        await database.client.query<{ roles: string[] }>(
          'select roles from memberships where organization_id=$1 and user_id=$2',
          [f.input.organizationId, SECOND_USER_ID],
        )
      ).rows[0]?.roles ?? null
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', origin)
      if (
        req.headers.host !== new URL(origin).host ||
        (req.headers.origin !== undefined && req.headers.origin !== origin)
      ) {
        res.writeHead(403).end()
        return
      }
      res.setHeader('Cache-Control', 'private, no-store')
      if (url.pathname === '/__presentation/status') {
        let deepCounts: Record<string, string> | undefined
        if (url.searchParams.get('deep') === '1') {
          const tables = (
            await database.client.query<{ table_name: string }>(
              "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name",
            )
          ).rows
          if (tables.some((t) => !/^[a-z_][a-z0-9_]*$/.test(t.table_name)))
            throw new Error('검사할 테이블 이름이 다릅니다.')
          const rows = await database.client.query<{ name: string; count: string }>(
            tables
              .map(
                (t) =>
                  `select '${t.table_name}' name,(select count(*)::text from "${t.table_name}") count`,
              )
              .join(' union all '),
          )
          deepCounts = Object.fromEntries(rows.rows.map((r) => [r.name, r.count]))
        }
        res.setHeader('Content-Type', 'application/json')
        res.end(
          JSON.stringify({
            runId,
            executionMode: options.production
              ? 'production-local-fixture'
              : 'development-local-fixture',
            origin,
            directory: database.directory,
            descriptorFile,
            containerReads: readUiNextHttpRuntime().containerReads,
            databaseReads: readUiNextHttpRuntime().databaseReads,
            envFileLoadsSkipped: options.skippedEnvLoads(),
            phase: full ? 'all-60-cases' : 'single-case-path-verification',
            deepCounts,
            counts: (
              await database.client.query(
                'select (select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_decision_evaluations) decisions,(select count(*)::int from tca_evaluations) tca',
              )
            ).rows[0],
            memory: process.memoryUsage(),
            journal,
          }),
        )
        return
      }
      if (url.pathname === '/__presentation/role') {
        const role = req.headers['x-presentation-role']
        if (
          req.method !== 'POST' ||
          req.headers['x-presentation-run'] !== runId ||
          closing ||
          (role !== 'viewer' && role !== 'restore')
        ) {
          res.writeHead(403).end()
          return
        }
        try {
          if (role === 'viewer') {
            const original = await secondaryRoles()
            if (!original) throw new Error('역할 시험의 활성 구성원이 없습니다.')
            previousSecondaryRoles ??= [...original]
            await f.role('viewer')
          } else {
            if (previousSecondaryRoles) {
              await database.client.query(
                'update memberships set roles=$1 where organization_id=$2 and user_id=$3',
                [previousSecondaryRoles, f.input.organizationId, SECOND_USER_ID],
              )
              previousSecondaryRoles = null
            }
            f.setActor(actor)
          }
          const current = await f.deps.currentActor.current()
          readUiNextHttpRuntime().actor = current
          res
            .writeHead(200, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ actor: current, secondaryRoles: await secondaryRoles() }))
        } catch {
          res
            .writeHead(503, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ error: 'QA_ROLE_UNAVAILABLE' }))
        }
        return
      }
      if (url.pathname === '/__presentation/shutdown') {
        if (req.method !== 'POST' || req.headers['x-presentation-run'] !== runId || closing) {
          res.writeHead(403).end()
          return
        }
        res.writeHead(202).end()
        setTimeout(() => void close(), 50)
        return
      }
      res.once('finish', () =>
        journal.push({ method: req.method ?? 'GET', path: url.pathname, status: res.statusCode }),
      )
      try {
        await handler(req, res)
      } catch {
        if (!res.headersSent) res.writeHead(500).end()
        else res.end()
      }
    })
    const close = async () => {
      if (closing) return
      closing = true
      progress('http-and-next-close')
      await Promise.all([
        new Promise<void>((ready, reject) => server.close((e) => (e ? reject(e) : ready()))),
        application!.close(),
      ])
      progress('database-close-and-storage-postflight')
      await database.close()
      await writeFile(
        resolve(root, `presentation-closed-${randomUUID()}.json`),
        JSON.stringify(
          { runId, closedAt: clock.now(), journal, envFileLoadsSkipped: options.skippedEnvLoads() },
          null,
          2,
        ) + '\n',
        { flag: 'wx' },
      )
      console.log(`PRESENTATION_CLOSED ${runId}`)
      process.exit(0)
    }
    await new Promise<void>((ready, reject) => {
      server.once('error', reject)
      server.listen(options.port, 'localhost', ready)
    })
    const query = new URLSearchParams({
      organizationId: bootstrap.organizationId,
      dataMode: 'demo',
      presentationSession: bootstrap.sessionId,
      ...(full ? {} : { presentationCase: bootstrap.catalogKey }),
      dataset: bootstrap.datasetVersion,
    })
    console.log(
      `PRESENTATION_READY ${JSON.stringify({ runId, url: `${origin}/enterprise/presentation?${query}`, descriptorFile, phase: full ? 'all-60-cases' : 'single-case-path-verification' })}`,
    )
  } catch (error) {
    try {
      if (application) await application.close()
    } finally {
      await database.close()
    }
    throw error
  }
}
