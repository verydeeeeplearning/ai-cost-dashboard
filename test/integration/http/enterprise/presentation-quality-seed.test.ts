import { afterEach, describe, expect, it } from 'vitest'
import { seedPresentationQualityCases } from '@/infrastructure/enterprise/presentation-quality-seed'
import { seedPresentationMonthlyObservations } from '@/infrastructure/enterprise/presentation-monthly-seed'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'

describe('품질·공동 완료·사람 재처리의 사례별 실제 자료', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('여섯 사례의 모집단·최종 고유 건수·공수·가치 미확인을 보존한다', async () => {
    f = await createPresentationFixture()
    const now = () => new Date('2026-10-16T00:00:00.000Z')
    const serviceDeps = { ...f.deps, requestNow: now }
    const observationDeps = { ...f.observationDeps, requestNow: now }
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow: now,
      clock: { now: () => now().toISOString() },
    }
    const tcaDeps = { ...f.tcaDeps, requestNow: now }
    const monthly = await seedPresentationMonthlyObservations(
      serviceDeps,
      observationDeps,
      evidenceDeps,
      tcaDeps,
      { ...f.input, selections: [{ serviceKey: 'U12', month: '2026-09' }] },
    )
    const rows = await seedPresentationQualityCases(serviceDeps, observationDeps, evidenceDeps, {
      ...f.input,
      monthly,
    })
    expect(rows).toHaveLength(6)
    const get = (key: string) => rows.find((row) => row.catalogKey === key)!
    const routes = createEnterpriseObservationRoutes(observationDeps)
    const read = (key: string, index = 0) => {
      const revisionId = get(key).datasets[index]!.revision.id
      return callRoute(
        routes.datasetRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/measurement-datasets/${revisionId}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, revisionId },
      )
    }
    expect(get('CS-H01').datasets[0]!.revision.records).toMatchObject([
      { populationCount: '1000', qualityPassedCount: '900' },
    ])
    expect(get('CS-H01').outcomes[0]!.requirement.supplyChain?.minimumQualityPassRate).toBe('0.95')
    expect(await read('CS-H01')).toMatchObject({ status: 200, body: { outcome: { value: '900' } } })
    expect(get('CS-H02').datasets[0]!.revision.records).toMatchObject([
      { qualityPassedCount: '980', sloPassedCount: '850', jointPassedCount: '840' },
    ])
    expect(await read('CS-H02')).toMatchObject({ status: 200, body: { outcome: { value: '840' } } })
    expect(get('CS-H03').datasets[0]!.revision.records).toHaveLength(1250)
    expect(
      new Set(
        get('CS-H03')
          .datasets[0]!.revision.records.filter((row) => row.kind === 'outcome')
          .map((row) => row.outcomeId),
      ).size,
    ).toBe(1000)
    expect(await read('CS-H03')).toMatchObject({ status: 200, body: { outcome: { value: '950' } } })
    expect(
      get('CS-H04').datasets[1]!.revision.records.filter(
        (row) => row.kind === 'labor' && row.roleId === 'rework',
      ),
    ).toMatchObject([{ value: { quantity: '2400', unit: 'person_minute' } }])
    expect(get('CS-H05').outcomes[0]!.populationId).not.toBe(
      get('CS-H05').outcomes[1]!.populationId,
    )
    expect(get('CS-H05').datasets[0]!.revision.definitionRevisionId).not.toBe(
      get('CS-H05').datasets[1]!.revision.definitionRevisionId,
    )
    expect(await read('CS-H05')).toMatchObject({
      status: 200,
      body: { outcome: { status: 'unknown', reasonCode: 'SAMPLE_SCOPE_INCOMPLETE' } },
    })
    expect(get('CS-H06').economic!.revision.document).toMatchObject({
      value: { status: 'unknown', reasonCode: 'VALUE_MISSING' },
      roi: { status: 'unknown' },
    })
    const before = (await f.database.client.query('select count(*)::int count from audit_events'))
      .rows[0]
    expect(
      await seedPresentationQualityCases(serviceDeps, observationDeps, evidenceDeps, {
        ...f.input,
        monthly,
      }),
    ).toEqual(rows)
    expect(
      (await f.database.client.query('select count(*)::int count from audit_events')).rows[0],
    ).toEqual(before)
    const retry = get('CS-H03').datasets[0]!.revision
    const stored = await f.observationDeps.unitOfWork.readSnapshot((tx) =>
      tx.measurements.getImport(f.input, retry.sourceImportId),
    )
    const raw = (
      await f.database.client.query<{ raw: string }>(
        "select convert_from(raw_bytes,'UTF8') raw from measurement_imports where id=$1",
        [retry.sourceImportId],
      )
    ).rows[0]!.raw
    expect(await f.deps.hasher.sha256Hex(raw)).toBe(retry.sourceHash)
    expect(JSON.parse(raw)).toEqual(retry.records)
    const {
      organizationId: _org,
      dataMode: _mode,
      id: _id,
      sourceHash: _hash,
      capture: _capture,
      rights: _rights,
      state: _state,
      generation: _generation,
      validationHash: _validation,
      createdAt: _at,
      createdBy: _by,
      records: _records,
      errors: _errors,
      ...fields
    } = stored!
    void [
      _org,
      _mode,
      _id,
      _hash,
      _capture,
      _rights,
      _state,
      _generation,
      _validation,
      _at,
      _by,
      _records,
      _errors,
    ]
    const preview = (records: unknown) =>
      callRoute(
        routes.measurementPreview,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/measurement-imports`,
          'POST',
          {
            dataMode: 'demo',
            fields,
            sourceText: JSON.stringify(records),
            sourceLocation: 'document:quality-review',
          },
        ),
        { organizationId: f.input.organizationId },
      )
    expect(await preview([...retry.records, retry.records[0]])).toMatchObject({ status: 422 })
    expect(
      await preview(
        retry.records.map((record, index) =>
          index === 0
            ? { ...record, populationId: get('CS-H01').outcomes[0]!.populationId }
            : record,
        ),
      ),
    ).toMatchObject({ status: 422 })
    const quantities = get('CS-H06')
      .datasets.slice(1)
      .map((data) =>
        data.revision.records.reduce(
          (sum, record) =>
            sum +
            (record.kind === 'labor' && record.value.status === 'known'
              ? BigInt(record.value.quantity)
              : 0n),
          0n,
        ),
      )
    expect((quantities[1]! - quantities[0]!) / 60n).toBe(60n)
    expect(get('CS-H06').economic!.revision.document.value.netBenefit).toBeNull()
    await f.role('viewer')
    expect(await preview(retry.records)).toMatchObject({ status: 403 })
  }, 180000)
})
