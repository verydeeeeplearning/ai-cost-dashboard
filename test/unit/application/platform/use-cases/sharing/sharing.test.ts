import { describe, expect, it } from 'vitest'
import {
  IssuePublicLink,
  ListRevisionPublicLinks,
  RevokePublicLink,
  ListOrganizationPublicLinks,
  ViewSharedRevision,
  ExportSharedRevision,
} from '@/application/platform/use-cases/sharing/public-links'
import { createProjectFakes } from '../../../../../support/platform-project-fakes'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import type { ScenarioInput } from '@/application/dtos/scenario-input'

async function setup(roles: readonly ('admin' | 'editor')[] = ['admin']) {
  const f = createProjectFakes(roles),
    scenario = f.seedScenario()
  const saved = await f.unitOfWork.run(async (tx) =>
    f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
  )
  const deps = {
    ...f,
    tokens: { randomToken: async () => 'A'.repeat(43) },
    csv: new CsvResultExporter(),
    json: new JsonResultExporter(),
  }
  return { ...deps, saved, issue: new IssuePublicLink(deps), view: new ViewSharedRevision(deps) }
}
describe('공개 링크 유스케이스 U48~U53', () => {
  it.each(['계약', '조직 환율', '미확인 성능'] as const)(
    '이전에 발급한 링크도 현재 저장 참조가 내부 자료이면 조회와 파일을 거부한다: %s',
    async (kind) => {
      const f = await setup()
      const issued = await f.issue.execute(
        f.context,
        f.saved.revision.id,
        true,
        'https://example.test',
      )
      const revision = f.state.revisions[0]!
      f.state.revisions[0] = {
        ...revision,
        input: {
          ...(revision.input as ScenarioInput),
          schemaVersion: 6,
          references: {
            publicReleaseId: revision.referenceReleaseId,
            contractReleaseId: kind === '계약' ? 'internal-contract' : null,
            contractPolicy: kind === '계약' ? 'contract_required' : 'public_only',
            valuationDate: '2026-10-02',
            exchangeRateRevisionId: null,
            throughputSelections: [],
            ...(kind === '조직 환율'
              ? {
                  exchangeRate: {
                    rate: '1400',
                    asOf: '2026-10-02',
                    provider: 'organization' as const,
                  },
                }
              : {}),
            ...(kind === '미확인 성능'
              ? {
                  modelPerformanceSelections: [
                    {
                      modelId: 'private-model',
                      modelRevisionId: 'private-revision',
                      snapshotId: 'private-snapshot',
                      snapshotHash: 'a'.repeat(64),
                      metricIds: ['aa_intelligence_index'] as const,
                    },
                  ],
                }
              : {}),
          },
        },
      }
      await expect(f.view.execute(issued.token!)).rejects.toMatchObject({
        code: 'PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN',
      })
      const exporter = new ExportSharedRevision({ ...f, view: f.view })
      for (const format of ['json', 'csv'] as const)
        await expect(exporter.execute(issued.token!, format)).rejects.toMatchObject({
          code: 'PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN',
        })
      expect(f.state.publicLinks).toHaveLength(1)
    },
  )
  it('발급 응답에만 원문과 주소가 있고, 저장소에는 해시만 있다', async () => {
    const f = await setup()
    const result = await f.issue.execute(
      f.context,
      f.saved.revision.id,
      true,
      'https://example.test',
    )
    expect(result.url).toBe('https://example.test/shared#link=' + result.token)
    expect(f.state.publicLinks[0]!.tokenHash).toBe(await f.hasher.sha256Hex(result.token!))
    expect(JSON.stringify(f.state.publicLinks)).not.toContain(result.token!)
    expect(
      await new ListRevisionPublicLinks(f.unitOfWork).execute(f.context, f.saved.revision.id),
    ).toMatchObject({ items: [{ id: result.link.id }] })
    expect(
      (
        await new ListOrganizationPublicLinks(f.unitOfWork).execute(
          f.context,
          f.state.projects[0]!.organizationId,
          { status: 'active', limit: 50 },
        )
      ).items,
    ).toHaveLength(1)
  })
  it('조직 계약 가격을 포함한 개정본은 공개 링크를 발급하지 않는다(D9)', async () => {
    // Arrange: 형식 5의 계약 선택을 기록한 개정본이다
    const f = await setup()
    const revision = f.state.revisions[0]!
    f.state.revisions[0] = {
      ...revision,
      input: {
        ...(revision.input as object),
        schemaVersion: 5,
        references: {
          publicReleaseId: revision.referenceReleaseId,
          contractReleaseId: 'pub-20260930-c1',
          contractPolicy: 'contract_then_public',
          valuationDate: '2026-09-30',
          exchangeRateRevisionId: null,
          throughputSelections: [],
        },
      },
    }

    // Act and Assert
    await expect(
      f.issue.execute(f.context, revision.id, true, 'https://example.test'),
    ).rejects.toMatchObject({ code: 'PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN' })
    expect(f.state.publicLinks).toHaveLength(0)
  })
  it('조직 수동 환율 기준을 선택한 개정본은 공개 링크를 발급하지 않는다', async () => {
    // Arrange: 형식 5의 환율 선택이 조직 수동 기준인 개정본이다
    const f = await setup()
    const revision = f.state.revisions[0]!
    f.state.revisions[0] = {
      ...revision,
      input: {
        ...(revision.input as object),
        schemaVersion: 5,
        displayCurrency: 'KRW',
        references: {
          publicReleaseId: revision.referenceReleaseId,
          contractReleaseId: null,
          contractPolicy: 'public_only',
          valuationDate: '2026-09-30',
          exchangeRateRevisionId: '00000000-0000-4000-8000-0000000000f1',
          exchangeRate: { rate: '1400', asOf: '2026-09-27', provider: 'organization' },
          throughputSelections: [],
        },
      },
    }

    // Act and Assert
    await expect(
      f.issue.execute(f.context, revision.id, true, 'https://example.test'),
    ).rejects.toMatchObject({ code: 'PRIVATE_REFERENCE_PUBLICATION_FORBIDDEN' })
    expect(f.state.publicLinks).toHaveLength(0)
  })

  it('안내 확인이 없으면, 발급하지 않는다', async () => {
    const f = await setup()
    await expect(
      f.issue.execute(f.context, f.saved.revision.id, false, 'https://example.test'),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.state.publicLinks).toHaveLength(0)
  })
  it('활성 링크 한도 20개를 넘으면, 발급하지 않는다', async () => {
    const f = await setup(),
      issued = await f.issue.execute(f.context, f.saved.revision.id, true, 'https://example.test')
    const first = f.state.publicLinks[0]!
    for (let i = 1; i < 20; i++)
      f.state.publicLinks.push({
        ...first,
        id: f.ids.next(),
        tokenHash: String(i).padStart(64, '0'),
      })
    await expect(
      f.issue.execute(f.context, f.saved.revision.id, true, 'https://example.test'),
    ).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { quota: 'activeLinksPerRevision', limit: 20 },
    })
    expect(await f.view.execute(issued.token!)).toHaveProperty('scenarioName')
  })
  it('더 최근의 실패 실행이 있어도, 최신 완료 실행을 공개한다', async () => {
    const f = await setup(),
      issued = await f.issue.execute(f.context, f.saved.revision.id, true, 'https://example.test')
    f.state.runs.push({
      ...f.state.runs[0]!,
      id: f.ids.next(),
      status: 'failed',
      resultDocument: null,
      resultSummary: null,
      resultHash: null,
      completeness: null,
      createdAt: new Date(f.context.now.getTime() + 1000),
    })
    expect((await f.view.execute(issued.token!)).run).toMatchObject({
      status: 'completed',
      resultHash: f.saved.run.resultHash,
    })
  })
  it.each([
    ['admin', true],
    ['editor', false],
  ] as const)(
    '%s의 폐기 감사는 관리자 여부 %s를 기록하고, 재폐기는 감사 기록을 추가하지 않는다',
    async (role, byAdmin) => {
      const f = await setup([role]),
        issued = await f.issue.execute(f.context, f.saved.revision.id, true, 'https://example.test')
      const revoke = new RevokePublicLink(f.unitOfWork)
      const first = await revoke.execute(f.context, issued.link.id),
        count = f.identity.auditEvents.length
      expect(await revoke.execute(f.context, issued.link.id)).toEqual(first)
      expect(f.identity.auditEvents).toHaveLength(count)
      expect(f.identity.auditEvents.at(-1)).toMatchObject({ details: { byAdmin } })
      await expect(f.view.execute(issued.token!)).rejects.toMatchObject({
        code: 'PUBLIC_LINK_NOT_FOUND',
      })
    },
  )
  it('공개 조회의 키 목록은 공개 계약과 같고, 조직·작성자·개정 ID가 없다', async () => {
    const f = await setup(),
      issued = await f.issue.execute(f.context, f.saved.revision.id, true, 'https://example.test')
    const shared = await f.view.execute(issued.token!)
    expect(Object.keys(shared).sort()).toEqual([
      'input',
      'release',
      'revisionNumber',
      'run',
      'savedAt',
      'scenarioName',
    ])
    expect(shared.run?.manifest).not.toHaveProperty('scenarioRevisionId')
    for (const key of [
      'organizationId',
      'projectId',
      'createdBy',
      'revisionId',
      'note',
      'assumptions',
    ])
      expect(shared).not.toHaveProperty(key)
    const file = await new ExportSharedRevision({ ...f, view: f.view }).execute(
      issued.token!,
      'json',
    )
    expect(JSON.parse(file.content)).toEqual(shared.run?.resultDocument)
  })
  it('형식 오류와 없는 토큰은 같은 공개 오류다', async () => {
    const f = await setup()
    for (const token of ['bad', 'Z'.repeat(43)])
      await expect(f.view.execute(token)).rejects.toMatchObject({ code: 'PUBLIC_LINK_NOT_FOUND' })
  })
  it('실패 실행이나 실행 기록이 없으면, 입력은 읽을 수 있지만 파일을 내보내지 않는다', async () => {
    const f = await setup()
    const issued = await f.issue.execute(
      f.context,
      f.saved.revision.id,
      true,
      'https://example.test',
    )
    f.state.runs[0] = {
      ...f.state.runs[0]!,
      status: 'failed',
      resultDocument: null,
      resultSummary: null,
      resultHash: null,
      completeness: null,
      calculationKey: null,
    }
    expect((await f.view.execute(issued.token!)).run).toMatchObject({
      status: 'failed',
      resultDocument: null,
      calculationKey: null,
    })
    const exporter = new ExportSharedRevision({ ...f, view: f.view })
    await expect(exporter.execute(issued.token!, 'json')).rejects.toMatchObject({
      code: 'RUN_FAILED',
      status: 409,
    })
    f.state.runs.length = 0
    expect((await f.view.execute(issued.token!)).run).toBeNull()
    await expect(exporter.execute(issued.token!, 'csv')).rejects.toMatchObject({
      code: 'RUN_FAILED',
      status: 409,
    })
  })
  it('조직 전용 기준정보는 공개 링크로 발급하지 않는다', async () => {
    const f = await setup()
    await f.unitOfWork.run(async (tx) => {
      await expect(
        f.issue.execute(f.context, f.saved.revision.id, true, 'https://example.test', {
          ...tx,
          catalogMetadata: {
            get: async (releaseId) => ({
              releaseId,
              scope: 'organization',
              status: 'published',
              contentHash: 'a'.repeat(64),
              loadedAt: f.context.now.toISOString(),
            }),
          },
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    })
    expect(f.state.publicLinks).toHaveLength(0)
  })
})
