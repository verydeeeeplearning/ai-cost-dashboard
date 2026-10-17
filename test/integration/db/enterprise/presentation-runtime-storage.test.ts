import { readFile, writeFile, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import {
  createPresentationRuntimeDatabase,
  reopenPresentationRuntimeDatabase,
} from '@/infrastructure/db/presentation-runtime-database'
import {
  EnterpriseDiskFixtureBudget,
  enterpriseTestRunId,
  enterpriseTestStorageBytes,
} from '../../../support/enterprise-test-storage'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { callRoute } from '../../../support/http'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'

it('소유 디스크 DB를 정상 종료·재개하고 실제 API의 같은 개정과 준비 기록을 복원합니다', async () => {
  const runId = enterpriseTestRunId(),
    budget = new EnterpriseDiskFixtureBudget(runId)
  const options = {
    runId,
    budget,
    storageBytes: enterpriseTestStorageBytes,
    createClient: (directory: string) => new PGlite(directory),
    datasetVersion: 'enterprise-presentation/2026-10-v1',
  }
  const database = await createPresentationRuntimeDatabase(options)
  const clock = () => new Date()
  let f: Awaited<ReturnType<typeof createPresentationFixture>> | undefined
  try {
    f = await createPresentationFixture({ database, requestNow: clock })
    const service = f.input.services.find((s) => s.key === 'U02')!,
      params = { organizationId: f.input.organizationId, serviceId: service.entityId }
    const path = `/api/organizations/${params.organizationId}/enterprise/services/${service.entityId}?dataMode=demo`
    const before = await callRoute(
      createEnterpriseServiceRoutes(f.deps).serviceRead,
      f.request(path),
      params,
    )
    expect(before.status).toBe(200)
    const auditBefore = (
      await database.client.query<{ count: number }>('select count(*)::int count from audit_events')
    ).rows[0]!.count
    const catalog = new FilePresentationCaseCatalog(
      join(dirname(database.directory), 'presentation-receipts'),
    )
    const receipt = {
      format: 'enterprise-presentation-seed/1' as const,
      ...f.input,
      createdAt: clock().toISOString(),
      state: 'preparing' as const,
      completedSteps: ['services'],
      bindings: [],
    }
    const { origin: _origin, ...savedReceipt } = receipt
    void _origin
    await catalog.save(savedReceipt, 0)
    await expect(
      reopenPresentationRuntimeDatabase({ ...options, directory: database.directory }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await database.close()
    const reopened = await reopenPresentationRuntimeDatabase({
      ...options,
      directory: database.directory,
    })
    try {
      const restored = await createPresentationFixture({
        database: reopened,
        initializeIdentity: false,
        requestNow: clock,
      })
      expect(restored.input.services).toEqual(f.input.services)
      expect(
        await callRoute(
          createEnterpriseServiceRoutes(restored.deps).serviceRead,
          restored.request(path),
          params,
        ),
      ).toEqual(before)
      expect(
        (
          await reopened.client.query<{ count: number }>(
            'select count(*)::int count from audit_events',
          )
        ).rows[0]!.count,
      ).toBe(auditBefore)
      expect(
        await new FilePresentationCaseCatalog(
          join(dirname(database.directory), 'presentation-receipts'),
        ).get(f.input),
      ).toEqual(savedReceipt)
    } finally {
      await reopened.close()
    }
    const owner = await readFile(database.ownerFile, 'utf8')
    await writeFile(database.ownerFile + '.before', owner, 'utf8')
    const broken = JSON.parse(owner)
    broken.migrations[0].hash = '0'.repeat(64)
    await writeFile(database.ownerFile, JSON.stringify(broken), 'utf8')
    await expect(
      reopenPresentationRuntimeDatabase({ ...options, directory: database.directory }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    expect(await readFile(database.ownerFile, 'utf8')).toBe(JSON.stringify(broken))
    expect((await stat(database.directory)).isDirectory()).toBe(true)
  } finally {
    await database.close()
  }
}, 240000)
