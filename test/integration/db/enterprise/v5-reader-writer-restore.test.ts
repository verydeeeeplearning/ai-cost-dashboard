import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { DrizzleEnterpriseResourceRepository } from '@/infrastructure/db/repositories/enterprise-resource-repository'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'
import { EnterpriseReviewExports } from '@/application/enterprise/use-cases/enterprise-review-exports'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  createV5FixedFixture,
  createV5Archive,
  restoreV5Retained,
  v5Hash,
} from '../../../support/v5-fixed-format-fixture'
import { seedV5InvestmentFamilies } from '../../../support/v5-investment-family-fixture'

describe('V5 실제 archive 복원·writer 차단·현재 권리', () => {
  let f: Awaited<ReturnType<typeof createV5FixedFixture>>
  let restored: Awaited<ReturnType<typeof restoreV5Retained>>
  let families: Awaited<ReturnType<typeof seedV5InvestmentFamilies>>
  let readOnly: EnterpriseReviewExports
  const saved: Awaited<ReturnType<Awaited<ReturnType<typeof createV5FixedFixture>>['saveCsv']>>[] =
    []
  beforeAll(async () => {
    f = await createV5FixedFixture()
    families = await seedV5InvestmentFamilies(f)
    for (const kind of ['portfolio', 'decision', 'tca', 'economic'] as const)
      saved.push(await f.saveCsv(kind))
    restored = await restoreV5Retained(await createV5Archive(f.database.client))
    readOnly = new EnterpriseReviewExports({
      ...f.exportDependencies,
      unitOfWork: new DrizzleEnterpriseReviewExportUnitOfWork(restored.db),
      exportWriterEnabled: false,
      pdfRenderer: {
        render: async () => {
          throw new Error('복원 과거 읽기는 renderer를 호출하지 않는다.')
        },
      },
    })
  }, 180000)
  afterAll(async () => {
    await restored?.close()
    await f?.database.close()
  })

  it('비어 있지 않은 가족과 모든 catalog 행·내용 해시·제약을 실제 strict restore로 대사한다', async () => {
    expect(restored.snapshot).toEqual(restored.originalSnapshot)
    const required = [
      'business_service_revisions',
      'enterprise_decision_case_revisions',
      'enterprise_decision_alternative_revisions',
      'enterprise_decision_evaluations',
      'enterprise_portfolio_revisions',
      'enterprise_portfolio_evaluations',
      'enterprise_resource_pool_revisions',
      'enterprise_commercial_contract_revisions',
      'tca_boundary_revisions',
      'tca_cost_line_revisions',
      'tca_ledger_revisions',
      'tca_evaluations',
      'outcome_definition_revisions',
      'measurement_imports',
      'measurement_dataset_revisions',
      'observation_revisions',
      'enterprise_review_export_receipts',
      'enterprise_review_export_artifacts',
    ]
    for (const name of required)
      expect(
        restored.snapshot.tables.find((row) => row.name === name)?.count,
        name,
      ).toBeGreaterThan(0)
    const report = {
      data: 'synthetic demo',
      restore: 'actual production restoreBackup, own PGlite only',
      scope: f.scope,
      rows: restored.snapshot.tables,
      constraintsHash: restored.snapshot.constraintsHash,
      populatedFamilies: required,
      limitation:
        '비어 있는 저장 가족은 전체 가족 reader 검증 증거가 아니다. 목록의 count=0을 구분한다.',
      receipts: saved.map(({ receipt }) => ({
        kind: receipt.fixed.kind,
        id: receipt.id,
        fingerprint: receipt.fixed.fingerprint,
        contentHash: receipt.contentHash,
      })),
    }
    const directory = 'docs/operations/enterprise-ai-economics/v5-format-restore'
    await mkdir(directory, { recursive: true })
    await writeFile(
      directory + '/restored-family-inventory.json',
      JSON.stringify(report, null, 2) + '\n',
    )
  })

  for (const kind of ['portfolio', 'decision', 'tca', 'economic'] as const) {
    it(kind + ': writer-off 복원 reader가 원래 receipt·bytes·hash를 보존한다', async () => {
      const original = saved.find((row) => row.receipt.fixed.kind === kind)!
      const stored = await readOnly.read(f.context, f.scope, original.receipt.id)
      expect(stored.receipt).toEqual(original.receipt)
      expect(stored.artifact.bytes).toEqual(original.prepared.artifact!.bytes)
      expect(v5Hash(stored.artifact.bytes)).toBe(original.receipt.contentHash)
    })
  }
  it('writer-off 신규 prepare와 기존 prepared의 commit은 차단되며 저장량은 변하지 않는다', async () => {
    const before = await restored.client.query(
      'select count(*)::int as n from enterprise_review_export_receipts',
    )
    const one = saved[0]!
    await expect(
      readOnly.prepare(f.context, { ...one.input, logicalCommandId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    await expect(readOnly.commit(f.context, one.input, one.prepared)).rejects.toMatchObject({
      code: 'ENGINE_VERSION_UNAVAILABLE',
    })
    expect(
      (
        await restored.client.query(
          'select count(*)::int as n from enterprise_review_export_receipts',
        )
      ).rows,
    ).toEqual(before.rows)
  })
  it('복원 후 다른 조직·data mode reader는 원래 파일이나 고정 값을 반환하지 않는다', async () => {
    const uow = new DrizzleEnterpriseReviewExportUnitOfWork(restored.db)
    for (const one of saved) {
      for (const scope of [
        { ...f.scope, organizationId: SECOND_ORG_ID },
        { ...f.scope, dataMode: 'customer' as const },
      ]) {
        expect(
          await uow.readSnapshot((tx) => tx.reviewExports.getById(scope, one.receipt.id)),
        ).toBeNull()
        await expect(readOnly.read(f.context, scope, one.receipt.id)).rejects.toMatchObject({
          code: 'NOT_FOUND',
        })
      }
    }
  })
  it('추가 자원·계약 가족은 복원 후 실제 strict repository에서도 같은 개정·해시로 읽힌다', async () => {
    expect(
      await new DrizzleEnterpriseResourceRepository(restored.db).getRevision(
        f.scope,
        families.pool.id,
      ),
    ).toEqual(families.pool)
    expect(
      await new DrizzleEnterpriseCommercialContractRepository(restored.db).getRevision(
        f.scope,
        families.contract.revision.id,
      ),
    ).toEqual(families.contract.revision)
  })
  it('복원된 현재 membership 회수는 과거 bytes를 변경하지 않고 조회를 차단한다', async () => {
    const before = await restored.client.query(
      'select payload,payload_hash from enterprise_review_export_receipts order by id',
    )
    await restored.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [f.scope.organizationId, USER_ID],
    )
    try {
      for (const one of saved)
        await expect(readOnly.read(f.context, f.scope, one.receipt.id)).rejects.toMatchObject({
          code: 'NOT_FOUND',
        })
      expect(
        (
          await restored.client.query(
            'select payload,payload_hash from enterprise_review_export_receipts order by id',
          )
        ).rows,
      ).toEqual(before.rows)
    } finally {
      await restored.client.query(
        "update memberships set status='active',removed_at=null where organization_id=$1 and user_id=$2",
        [f.scope.organizationId, USER_ID],
      )
    }
  })
  it('복원 뒤 source internal_report 회수는 고정 manifest·원본 bytes를 보존하고 네 형식의 full 조회를 제한한다', async () => {
    const before = await restored.client.query(
      'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id order by r.id',
    )
    const revision = fixedEvidenceRevision({
      ...f.rights,
      id: randomUUID(),
      parentRevisionId: f.rights.id,
      revisionNo: 2,
      permissions: { ...f.rights.permissions, internal_report: 'denied' as const },
    })
    const { DrizzleEnterpriseUnitOfWork } =
      await import('@/infrastructure/db/enterprise-unit-of-work')
    await new DrizzleEnterpriseUnitOfWork(restored.db).writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(f.evidenceContext, {
        revision,
        expectedRevisionId: f.rights.id,
        expectedGeneration: 1,
      }),
    )
    for (const one of saved)
      await expect(readOnly.read(f.context, f.scope, one.receipt.id)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
    expect(
      (
        await restored.client.query(
          'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id order by r.id',
        )
      ).rows,
    ).toEqual(before.rows)
  })
  it('현재 권리 회수 후 만든 archive도 원본을 복원하며 writer-off의 현재 민감 조회는 계속 거부한다', async () => {
    const rows = await restored.client.query(
      'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id order by r.id',
    )
    const archive = await createV5Archive(restored.client)
    const revoked = await restoreV5Retained(archive)
    try {
      expect(revoked.snapshot).toEqual(revoked.originalSnapshot)
      expect(
        (
          await revoked.client.query(
            'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id order by r.id',
          )
        ).rows,
      ).toEqual(rows.rows)
      const readonlyRevoked = new EnterpriseReviewExports({
        ...f.exportDependencies,
        unitOfWork: new DrizzleEnterpriseReviewExportUnitOfWork(revoked.db),
        exportWriterEnabled: false,
      })
      for (const one of saved)
        await expect(
          readonlyRevoked.read(f.context, f.scope, one.receipt.id),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await writeFile(
        'docs/operations/enterprise-ai-economics/v5-format-restore/revoked-restore-evidence.json',
        JSON.stringify(
          {
            data: 'synthetic demo',
            productionRestore: 'PASS',
            currentFullReads: 'FORBIDDEN for all four stored formats',
            originalReceiptAndBytes: 'unchanged',
            archiveHash: v5Hash(archive),
            constraintsHash: revoked.snapshot.constraintsHash,
          },
          null,
          2,
        ) + '\n',
      )
    } finally {
      await revoked.close()
    }
  }, 60000)
})
