import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import {
  EnterpriseInvestments,
  type PortfolioFields,
} from '@/application/enterprise/use-cases/investments'
import { EnterpriseReviewExports } from '@/application/enterprise/use-cases/enterprise-review-exports'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseReviewExportUnitOfWork } from '@/application/enterprise/ports/enterprise-review-export'
import { createV5FixedFixture, v5Hash } from '../../../support/v5-fixed-format-fixture'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'

describe('V5 고정 manifest·실제 저장 원자성과 renderer 경계', () => {
  let f: Awaited<ReturnType<typeof createV5FixedFixture>>
  beforeAll(async () => {
    f = await createV5FixedFixture()
  }, 180000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await f?.database.close()
  })
  const frozen = () => ({
    scope: f.scope,
    portfolioId: f.portfolio.revision.entityId,
    revisionId: f.portfolio.revision.id,
    expectedGeneration: 1,
    previewFingerprint: f.frozen.document.fingerprint,
  })
  function investments(unitOfWork: EnterpriseUnitOfWork = f.writeUnitOfWork) {
    return new EnterpriseInvestments({
      ...f.deps,
      unitOfWork,
      capabilities: enterpriseCapabilities({ portfolios: true }),
    })
  }
  const command = () => ({
    scope: f.scope,
    kind: 'portfolio' as const,
    runId: f.frozen.id,
    expectedFingerprint: f.frozen.document.fingerprint,
    projection: 'full' as const,
    logicalCommandId: randomUUID(),
    artifactFormat: 'csv' as const,
  })
  const counts = async () =>
    (
      await f.database.client.query<Record<string, unknown>>(
        "select (select count(*)::int from enterprise_review_export_receipts) receipts,(select count(*)::int from enterprise_review_export_artifacts) artifacts,(select count(*)::int from audit_events where action='enterprise.evaluation_exported') audits",
      )
    ).rows
  const fixedRows = async () =>
    (
      await f.database.client.query<Record<string, unknown>>(
        "select 'portfolio' as kind,id,payload from enterprise_portfolio_evaluations union all select 'decision',id,payload from enterprise_decision_evaluations union all select 'tca',id,document from tca_evaluations union all select 'economic',id,payload from observation_revisions where record_kind='economic_evaluation' order by kind,id",
      )
    ).rows

  it('평가 insert 뒤 실제 tx.audit 실패는 새 평가·감사를 함께 rollback하고 원래 manifest를 보존한다', async () => {
    const original = f.writeUnitOfWork,
      before = await fixedRows()
    const auditBefore = await f.database.client.query<Record<string, unknown>>(
      "select count(*)::int as n from audit_events where action='enterprise.portfolio_evaluated'",
    )
    const auditSpy = vi.fn(async () => {
      throw new Error('V5 평가 감사 실패')
    })
    const broken: EnterpriseUnitOfWork = {
      readSnapshot: original.readSnapshot.bind(original),
      writeSnapshot: (work) =>
        original.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: auditSpy,
            },
          }),
        ),
      run: (work) =>
        original.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: auditSpy,
            },
          }),
        ),
    }
    await expect(investments(broken).freeze(f.context, frozen())).rejects.toThrow()
    expect(auditSpy).toHaveBeenCalledTimes(1)
    expect(await fixedRows()).toEqual(before)
    expect(
      (
        await f.database.client.query<Record<string, unknown>>(
          "select count(*)::int as n from audit_events where action='enterprise.portfolio_evaluated'",
        )
      ).rows,
    ).toEqual(auditBefore.rows)
    const saved = await investments().freeze(f.context, frozen())
    expect(saved.document).toEqual(f.frozen.document)
    expect(saved.document.result.inputManifest).toEqual(f.frozen.document.result.inputManifest)
  })
  it('두 동시 logical commit은 하나의 receipt·원본 artifact·감사를 저장한다', async () => {
    const input = command(),
      prepared = await f.exports.prepare(f.context, input),
      before = await counts()
    const result = await Promise.all([
      f.exports.commit(f.context, input, prepared),
      f.exports.commit(f.context, input, prepared),
    ])
    expect(result[0]).toEqual(result[1])
    const after = (await counts())[0]!,
      first = before[0]!
    expect(after).toEqual({
      receipts: Number(first.receipts) + 1,
      artifacts: Number(first.artifacts) + 1,
      audits: Number(first.audits) + 1,
    })
    expect(v5Hash((await f.exports.read(f.context, f.scope, result[0]!.id)).artifact.bytes)).toBe(
      result[0]!.contentHash,
    )
  })
  it('PDF 준비 renderer는 실제 write tx 밖에서만 호출되고 commit 안에서는 fetch·renderer가 호출되지 않는다', async () => {
    const original = f.exportUnitOfWork
    let depth = 0,
      rendered = 0,
      writes = 0
    const observed: EnterpriseReviewExportUnitOfWork = {
      readSnapshot: original.readSnapshot.bind(original),
      writeSnapshot: (work) =>
        original.writeSnapshot(async (tx) => {
          depth++
          writes++
          try {
            return await work(tx)
          } finally {
            depth--
          }
        }),
      run: (work) => observed.writeSnapshot(work),
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('V5 저장에서 외부 API 호출 금지')
    })
    try {
      const usecase = new EnterpriseReviewExports({
        ...f.exportDependencies,
        unitOfWork: observed,
        pdfRenderer: {
          render: async () => {
            expect(depth).toBe(0)
            rendered++
            // 실제 PDF 품질은 기존 Chromium 원본 artifact 증거에서 소비한다. 이 바이트는 경계 관찰용 mock이다.
            return {
              mimeType: 'application/pdf' as const,
              bytes: new TextEncoder().encode('%PDF-V5-boundary-mock'),
            }
          },
        },
      })
      const input = { ...command(), artifactFormat: 'pdf' as const },
        before = await counts()
      const prepared = await usecase.prepare(f.context, input)
      expect(writes).toBe(0)
      expect(await counts()).toEqual(before)
      await usecase.commit(f.context, input, prepared)
      expect(writes).toBe(1)
      expect(rendered).toBe(1)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })
  it('artifact insert 후 감사 실패·renderer 중단은 부분 receipt·bytes·감사와 기존 고정 평가 변경을 남기지 않는다', async () => {
    const original = f.exportUnitOfWork,
      before = await counts(),
      fixedBefore = await fixedRows()
    const broken: EnterpriseReviewExportUnitOfWork = {
      readSnapshot: original.readSnapshot.bind(original),
      writeSnapshot: (work) =>
        original.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('V5 출력 감사 실패')
              },
            },
          }),
        ),
      run: (work) => broken.writeSnapshot(work),
    }
    const usecase = new EnterpriseReviewExports({ ...f.exportDependencies, unitOfWork: broken })
    const input = command(),
      prepared = await usecase.prepare(f.context, input)
    await expect(usecase.commit(f.context, input, prepared)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    const abort = new EnterpriseReviewExports({
      ...f.exportDependencies,
      pdfRenderer: {
        render: async () => {
          throw new Error('V5 렌더링 중단')
        },
      },
    })
    await expect(abort.prepare(f.context, { ...command(), artifactFormat: 'pdf' })).rejects.toThrow(
      'V5 렌더링 중단',
    )
    expect(await counts()).toEqual(before)
    expect(await fixedRows()).toEqual(fixedBefore)
  })
  it('현재 head 정정은 옛 고정 평가·값·manifest를 보존하고 옛 generation 저장은 거부한다', async () => {
    const before = await fixedRows()
    const revision = f.portfolio.revision
    const metadata = [
      'organizationId',
      'dataMode',
      'id',
      'entityId',
      'revisionNo',
      'parentRevisionId',
      'schemaVersion',
      'payloadHash',
      'createdAt',
      'createdBy',
    ]
    const fields = Object.fromEntries(
      Object.entries(revision).filter(([key]) => !metadata.includes(key)),
    ) as unknown as PortfolioFields
    const changed = await f.investments.revisePortfolio(f.context, {
      scope: f.scope,
      entityId: revision.entityId,
      expectedRevisionId: revision.id,
      expectedGeneration: 1,
      fields: { ...fields, name: 'V5 현재 head 정정' },
    })
    expect(changed.identity.generation).toBe(2)
    await expect(investments().freeze(f.context, frozen())).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    expect(await fixedRows()).toEqual(before)
    const current = await f.writeUnitOfWork.readSnapshot((tx) =>
      tx.portfolios.getRevision(f.scope, changed.revision.id),
    )
    expect(current?.name).toBe('V5 현재 head 정정')
    const old = await f.writeUnitOfWork.readSnapshot((tx) =>
      tx.portfolios.getEvaluation(f.scope, f.frozen.id),
    )
    expect(old?.document).toEqual(f.frozen.document)
  })
  it('prepare 뒤 현재 권리 회수는 commit을 차단하며 기존 평가·출력 원본은 불변이다', async () => {
    const input = command(),
      prepared = await f.exports.prepare(f.context, input),
      before = await counts(),
      fixedBefore = await fixedRows()
    const revision = fixedEvidenceRevision({
      ...f.rights,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: f.rights.id,
      permissions: { ...f.rights.permissions, internal_report: 'denied' as const },
    })
    await f.writeUnitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(f.evidenceContext, {
        revision,
        expectedRevisionId: f.rights.id,
        expectedGeneration: 1,
      }),
    )
    await expect(f.exports.commit(f.context, input, prepared)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(await counts()).toEqual(before)
    expect(await fixedRows()).toEqual(fixedBefore)
  })
})
