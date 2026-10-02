import { describe, expect, it } from 'vitest'
import { ENGINE_VERSION } from '@/application/engine-version'
import { RunCalculation } from '@/application/platform/use-cases/calculations/run-calculation'
import { SaveRevision } from '@/application/platform/use-cases/scenarios/save-revision'
import { GetCalculationRun } from '@/application/platform/use-cases/calculations/get-calculation-run'
import { GetStoredReport } from '@/application/platform/use-cases/calculations/get-stored-report'
import { ExportStoredRun } from '@/application/platform/use-cases/calculations/export-stored-run'
import { ListCalculationFailures } from '@/application/platform/use-cases/calculations/list-calculation-failures'
import { CsvResultExporter } from '@/infrastructure/export/csv-result-exporter'
import { JsonResultExporter } from '@/infrastructure/export/json-result-exporter'
import { hardwareScenario } from '../../../../../support/hardware-options'
import {
  createProjectFakes,
  PROJECT_ORG,
  PROJECT_OTHER_ORG,
} from '../../../../../support/platform-project-fakes'

async function setup() {
  const f = createProjectFakes()
  const scenario = f.seedScenario()
  const saved = await f.unitOfWork.run(async (tx) =>
    f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
  )
  const calculate = new RunCalculation({
    unitOfWork: f.unitOfWork,
    hasher: f.hasher,
    ids: f.ids,
    timer: { nowMs: () => 0 },
  })
  const report = new GetStoredReport(f.unitOfWork)
  const exporter = new ExportStoredRun({
    unitOfWork: f.unitOfWork,
    csv: new CsvResultExporter(),
    json: new JsonResultExporter(),
  })
  return { ...f, saved, calculate, report, exporter }
}

describe('저장 계산 유스케이스 U38~U42', () => {
  it('새 개정과 실행이 추가돼도 이전 실행의 보고와 파일은 같은 저장 문서다', async () => {
    const f = await setup()
    const before = await f.report.execute(f.context, f.saved.run.id)
    const json = await f.exporter.execute(f.context, f.saved.run.id, 'json')
    const next = await new SaveRevision(f).execute(f.context, f.saved.scenario.id, {
      expectedRevisionId: f.saved.revision.id,
      input: {
        ...f.input(),
        periods: f.input().periods.map((row) => ({ ...row, employees: '7000' })),
      },
    })
    expect(next.run.id).not.toBe(f.saved.run.id)
    expect(next.revision.number).toBe(2)
    f.state.runs.push({ ...f.state.runs[0]!, id: f.ids.next() })
    expect((await f.report.execute(f.context, f.saved.run.id)).resultDocument).toEqual(
      before.resultDocument,
    )
    expect(await f.exporter.execute(f.context, f.saved.run.id, 'json')).toEqual(json)
  })
  it('완료 기록의 읽기와 내보내기는 기준정보 저장소를 호출하지 않는다', async () => {
    const f = await setup()
    const run = f.unitOfWork.run.bind(f.unitOfWork)
    f.unitOfWork.run = (work) =>
      run((tx) =>
        work({
          ...tx,
          referenceData: new Proxy(tx.referenceData, {
            get: () => {
              throw new Error('기준정보 조회 금지')
            },
          }),
        }),
      )
    expect(await f.report.execute(f.context, f.saved.run.id)).toMatchObject({
      run: { id: f.saved.run.id },
    })
    expect((await f.exporter.execute(f.context, f.saved.run.id, 'csv')).content).toContain(
      '선택 조합 합계',
    )
  })

  it('형식 4 개정본을 다시 계산하면, 같은 스냅숏의 계산 키로 저장 때의 완료 실행을 재사용한다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    const saved = await f.unitOfWork.run(async (tx) =>
      f.writer.write(
        f.context,
        scenario,
        await f.writer.prepare({ input: hardwareScenario() }, tx),
        tx,
      ),
    )
    const calculate = new RunCalculation({
      unitOfWork: f.unitOfWork,
      hasher: f.hasher,
      ids: f.ids,
      timer: { nowMs: () => 0 },
      benchmarks: f.benchmarks,
      candidates: f.candidates,
    })
    const result = await calculate.execute(f.context, { scenarioRevisionId: saved.revision.id })
    expect(saved.run.status).toBe('completed')
    expect(result).toMatchObject({ reused: true, run: { id: saved.run.id } })
  })

  it('재계산 실패도 새 실행으로 기록하고, 입력 저장량과 개정 수는 유지한다', async () => {
    const f = await setup()
    f.state.runs = []
    const usage = structuredClone(f.identity.usage)
    const calculate = new RunCalculation({
      unitOfWork: f.unitOfWork,
      hasher: f.hasher,
      ids: f.ids,
      timer: { nowMs: () => 0 },
      reportBuilder: () => {
        throw new Error('계산 중 실패')
      },
    })
    const result = await calculate.execute(f.context, { scenarioRevisionId: f.saved.revision.id })
    expect(result).toMatchObject({
      reused: false,
      run: { status: 'failed', failureCode: 'CALCULATION_ERROR' },
    })
    expect(f.state.runs).toHaveLength(1)
    expect(f.identity.usage).toEqual(usage)
  })

  it('실패 목록의 커서는 같은 시각의 실행을 중복 없이 조회한다', async () => {
    const f = await setup()
    const failed = {
      ...f.saved.run,
      status: 'failed' as const,
      resultDocument: null,
      failureCode: 'CALCULATION_ERROR',
    }
    f.state.runs = [failed, { ...failed, id: f.ids.next() }]
    const list = new ListCalculationFailures(f.unitOfWork)
    const first = await list.execute(f.context, PROJECT_ORG, { limit: 1 })
    const second = await list.execute(f.context, PROJECT_ORG, {
      limit: 1,
      cursor: first.nextCursor,
    })
    expect(first.items[0]?.run.id).not.toBe(second.items[0]?.run.id)
    expect(second.nextCursor).toBeNull()
    await expect(list.execute(f.context, PROJECT_ORG, { limit: 0 })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })
  it('같은 계산 키의 완료 실행을 반환하고, 사용량과 실행 수를 늘리지 않는다', async () => {
    const f = await setup()
    const usage = structuredClone(f.identity.usage)
    const result = await f.calculate.execute(f.context, { scenarioRevisionId: f.saved.revision.id })
    expect(result).toMatchObject({ run: { id: f.saved.run.id }, reused: true })
    expect(f.state.runs).toHaveLength(1)
    expect(f.identity.usage).toEqual(usage)
  })

  it('같은 키의 실패 실행만 있으면, 완료 실행을 추가한다', async () => {
    const f = await setup()
    f.state.runs[0] = {
      ...f.saved.run,
      status: 'failed',
      resultDocument: null,
      resultSizeBytes: null,
      failureCode: 'CALCULATION_ERROR',
    }
    const result = await f.calculate.execute(f.context, {
      scenarioRevisionId: f.saved.revision.id,
      engineVersion: ENGINE_VERSION,
    })
    expect(result).toMatchObject({ reused: false, run: { status: 'completed' } })
    expect(f.state.runs).toHaveLength(2)
    expect(f.state.runs[0]?.status).toBe('failed')
    expect(f.identity.usage[0]?.revisionCount).toBe(1)
  })

  it('현재 엔진과 다른 버전이나 개정본과 다른 릴리스를 거부한다', async () => {
    const f = await setup()
    await expect(
      f.calculate.execute(f.context, {
        scenarioRevisionId: f.saved.revision.id,
        engineVersion: 'old',
      }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    await expect(
      f.calculate.execute(f.context, {
        scenarioRevisionId: f.saved.revision.id,
        releaseId: 'new-release',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { purpose: 'price_refresh' } })
    expect(f.state.runs).toHaveLength(1)
  })

  it('새 실행이 조직 저장 용량을 넘으면, 실행과 사용량을 되돌린다', async () => {
    const f = await setup()
    f.state.runs = []
    f.identity.usage[0] = { ...f.identity.usage[0]!, storedBytes: 50 * 1024 * 1024 }
    await expect(
      f.calculate.execute(f.context, { scenarioRevisionId: f.saved.revision.id }),
    ).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { quota: 'storageBytesPerOrganization' },
    })
    expect(f.state.runs).toHaveLength(0)
    expect(f.identity.usage[0]?.storedBytes).toBe(50 * 1024 * 1024)
  })

  it('보고서와 JSON·CSV 파일은 저장한 결과 문서를 사용한다', async () => {
    const f = await setup()
    const result = await f.report.execute(f.context, f.saved.run.id)
    expect(result).toMatchObject({
      project: { name: '도입 계획' },
      scenario: { name: '기본 계획' },
      revision: { number: 1 },
      resultDocument: f.saved.run.resultDocument,
    })
    const json = await f.exporter.execute(f.context, f.saved.run.id, 'json')
    expect(json.fileName).toBe(`ai-cost-${f.saved.run.calculationKey}.json`)
    expect(JSON.parse(json.content)).toEqual(f.saved.run.resultDocument)
    expect(json.content).toContain('\n  "format"')
    const csv = await f.exporter.execute(f.context, f.saved.run.id, 'csv')
    expect(csv.content).toContain('선택 조합 누적 합계')
    expect(csv.fileName).toBe(`ai-cost-${f.saved.run.calculationKey}.csv`)
    await expect(
      f.exporter.execute(f.context, f.saved.run.id, 'xml' as 'csv'),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('실패 실행은 조회할 수 있지만, 보고서와 파일은 RUN_FAILED다', async () => {
    const f = await setup()
    f.state.runs[0] = {
      ...f.saved.run,
      status: 'failed',
      resultDocument: null,
      failureCode: 'PREPARE_ERROR',
    }
    expect(
      await new GetCalculationRun(f.unitOfWork).execute(f.context, f.saved.run.id),
    ).toMatchObject({ status: 'failed', resultDocument: null })
    await expect(f.report.execute(f.context, f.saved.run.id)).rejects.toMatchObject({
      code: 'RUN_FAILED',
    })
    await expect(f.exporter.execute(f.context, f.saved.run.id, 'csv')).rejects.toMatchObject({
      code: 'RUN_FAILED',
    })
  })

  it('다른 조직 실행은 404이고, 같은 조직 조회자의 다시 계산은 403이다', async () => {
    const f = await setup()
    f.state.runs.push({ ...f.saved.run, id: f.ids.next(), organizationId: PROJECT_OTHER_ORG })
    await expect(
      new GetCalculationRun(f.unitOfWork).execute(f.context, f.state.runs.at(-1)!.id),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    f.identity.memberships[0] = { ...f.identity.memberships[0]!, roles: ['viewer'] }
    const viewer = {
      ...f.context,
      actor: {
        ...f.context.actor,
        kind: 'user' as const,
        userId: f.saved.revision.createdBy,
        verifiedEmail: 'owner@example.com',
        platformRoles: [],
        memberships: [{ organizationId: PROJECT_ORG, roles: ['viewer'] as const }],
      },
    }
    expect(await f.report.execute(viewer, f.saved.run.id)).toMatchObject({
      run: { id: f.saved.run.id },
    })
    await expect(
      f.calculate.execute(viewer, { scenarioRevisionId: f.saved.revision.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      new ListCalculationFailures(f.unitOfWork).execute(viewer, PROJECT_ORG, { limit: 50 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('조직 관리자는 실패 목록의 이름과 개정 번호를 최신 순으로 조회한다', async () => {
    const f = await setup()
    f.state.runs[0] = {
      ...f.saved.run,
      status: 'failed',
      resultDocument: null,
      failureCode: 'CALCULATION_ERROR',
    }
    const rows = await new ListCalculationFailures(f.unitOfWork).execute(f.context, PROJECT_ORG, {
      limit: 50,
    })
    expect(rows.items).toMatchObject([
      {
        run: { id: f.saved.run.id, failureCode: 'CALCULATION_ERROR' },
        project: { name: '도입 계획' },
        scenario: { name: '기본 계획' },
        revision: { number: 1 },
      },
    ])
  })
})
