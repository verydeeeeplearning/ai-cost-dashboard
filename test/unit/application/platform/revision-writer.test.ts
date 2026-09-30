import { describe, expect, it } from 'vitest'
import { RevisionWriter } from '@/application/platform/revision-writer'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { QUOTA_LIMITS } from '@/domain/platform/quotas'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { FakeReferenceDataRepository } from '../../../support/application'
import { hardwareScenario } from '../../../support/hardware-options'
import { PARITY_SCENARIOS } from '../../../support/scenarios'
import {
  createProjectFakes,
  PROJECT_USER,
  PROJECT_NOW,
} from '../../../support/platform-project-fakes'

describe('개정본 공통 저장', () => {
  it.each(PARITY_SCENARIOS)(
    '%s 입력의 저장 정규화는 구조와 전체 입력 해시를 보존한다',
    async (_name, input) => {
      const f = createProjectFakes()
      const normalized = normalizeStoredScenarioInput(input)
      expect(scenarioInputSchema.safeParse(normalized).success).toBe(true)
      expect(await revisionInputHash(normalized, f.hasher)).toBe(
        await revisionInputHash(input, f.hasher),
      )
    },
  )

  it('형식 4의 하드웨어 대안 시나리오는 같은 스냅숏으로 계산해 브라우저와 같은 계산 키로 저장한다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    const input = hardwareScenario(undefined, {
      selection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
    })
    const saved = await f.unitOfWork.run(async (tx) =>
      f.writer.write(f.context, scenario, await f.writer.prepare({ input }, tx), tx),
    )
    const browser = await new CalculateScenario({
      referenceData: new FakeReferenceDataRepository(),
      hasher: f.hasher,
      benchmarks: f.benchmarks,
      candidates: f.candidates,
    }).execute(input)
    expect(saved.revision.inputSchemaVersion).toBe(4)
    expect(saved.run).toMatchObject({ status: 'completed', failureCode: null })
    expect(browser.ok && saved.run.calculationKey).toBe(browser.ok && browser.value.record.runId)
  })

  it.each([
    { note: '가'.repeat(501) },
    { assumptions: { owner: '가'.repeat(101) } },
    { assumptions: { openItems: [''] } },
    { assumptions: { openItems: ['가'.repeat(201)] } },
    { assumptions: { openItems: Array.from({ length: 21 }, () => '확인') } },
  ])('메모와 미확정 항목의 한도를 저장 전에 확인한다: %j', async (metadata) => {
    const f = createProjectFakes()
    await expect(
      f.unitOfWork.run((tx) => f.writer.prepare({ input: f.input(), ...metadata }, tx)),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.state.revisions).toHaveLength(0)
  })

  it('메모와 가정은 공백을 정리하고, 클라이언트 계산 불일치도 반환한다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    const saved = await f.unitOfWork.run(async (tx) =>
      f.writer.write(
        f.context,
        scenario,
        await f.writer.prepare(
          {
            input: f.input(),
            assumptions: { owner: ' 담당자 ', memo: ' 검토 ', openItems: [' 확인 '] },
            client: { engineVersion: 'older-engine', calculationKey: 'run-0000000000000000' },
          },
          tx,
        ),
        tx,
      ),
    )
    expect(saved).toMatchObject({
      revision: { assumptions: { owner: '담당자', memo: '검토', openItems: ['확인'] } },
      matchesClient: false,
    })
  })

  it('익명 사용자와 삭제된 사용자, 없는 사용량 행은 저장하지 않는다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    await expect(
      f.unitOfWork.run(async (tx) =>
        f.writer.write(
          { ...f.context, actor: { kind: 'anonymous' } },
          scenario,
          await f.writer.prepare({ input: f.input() }, tx),
          tx,
        ),
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    f.identity.users[0] = { ...f.identity.users[0]!, deletedAt: PROJECT_NOW }
    await expect(
      f.unitOfWork.run(async (tx) =>
        f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    f.identity.users[0] = { ...f.identity.users[0]!, deletedAt: null }
    f.identity.usage.length = 0
    await expect(
      f.unitOfWork.run(async (tx) =>
        f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it('최신 개정 갱신 실패는 충돌이며, 새 개정본도 되돌린다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    f.switches.failLatestUpdate = true
    await expect(
      f.unitOfWork.run(async (tx) =>
        f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(f.state.revisions).toHaveLength(0)
    expect(f.identity.usage[0]!.revisionCount).toBe(0)
  })

  it('기준정보가 없는 입력은 RELEASE_NOT_FOUND이고, 저장하지 않는다', async () => {
    const f = createProjectFakes()
    await expect(
      f.unitOfWork.run((tx) =>
        f.writer.prepare({ input: { ...f.input(), releaseId: 'missing-release' } }, tx),
      ),
    ).rejects.toMatchObject({ code: 'RELEASE_NOT_FOUND' })
    expect(f.state.revisions).toHaveLength(0)
  })

  it('입력 구조 오류는 INVALID_SCENARIO와 입력 항목 오류다', async () => {
    const f = createProjectFakes()
    await expect(
      f.unitOfWork.run((tx) => f.writer.prepare({ input: { schemaVersion: 3 } }, tx)),
    ).rejects.toMatchObject({
      code: 'INVALID_SCENARIO',
      fieldErrors: expect.arrayContaining([expect.objectContaining({ path: 'releaseId' })]),
    })
    expect(f.state.revisions).toHaveLength(0)
  })

  it('정규화한 입력이 256KB를 넘으면, 저장하지 않는다', async () => {
    const f = createProjectFakes()
    const input = {
      ...f.input(),
      selection: Object.fromEntries(
        Array.from({ length: 6000 }, (_, i) => [
          `workload-${String(i).padStart(40, '0')}`,
          'option-'.padEnd(60, 'a'),
        ]),
      ),
    }
    await expect(f.unitOfWork.run((tx) => f.writer.prepare({ input }, tx))).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })

  it.each([
    'revisionsPerOrganization',
    'storageBytesPerOrganization',
    'revisionsPerUser24Hours',
    'revisionsPerScenario',
  ] as const)('$quota 한도를 넘으면, 개정본과 사용량을 변경하지 않는다', async (quota) => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    if (quota === 'revisionsPerOrganization')
      f.identity.usage[0] = { ...f.identity.usage[0]!, revisionCount: QUOTA_LIMITS[quota] }
    if (quota === 'storageBytesPerOrganization')
      f.identity.usage[0] = { ...f.identity.usage[0]!, storedBytes: QUOTA_LIMITS[quota] }
    if (quota === 'revisionsPerUser24Hours' || quota === 'revisionsPerScenario') {
      for (let index = 0; index < QUOTA_LIMITS[quota]; index++)
        f.state.revisions.push({
          id: f.ids.next(),
          organizationId: scenario.organizationId,
          scenarioId: scenario.id,
          number: index + 1,
          parentRevisionId: null,
          input: f.input(),
          inputSchemaVersion: 3,
          inputHash: 'a'.repeat(64),
          inputSizeBytes: 100,
          referenceReleaseId: 'synthetic-release',
          note: '',
          assumptions: { owner: '', memo: '', openItems: [] },
          source: 'editor',
          createdBy: PROJECT_USER,
          createdAt: PROJECT_NOW,
          requestId: 'old-request',
        })
    }
    const before = structuredClone({ state: f.state, usage: f.identity.usage })
    await expect(
      f.unitOfWork.run(async (tx) =>
        f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
      ),
    ).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      details: { quota, limit: QUOTA_LIMITS[quota] },
    })
    expect({ state: f.state, usage: f.identity.usage }).toEqual(before)
  })

  it('개정본, 최신 개정, 사용량과 실행을 함께 저장하고, 저장 입력은 구조 검사를 통과한다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    const result = await f.unitOfWork.run(async (tx) =>
      f.writer.write(
        f.context,
        scenario,
        await f.writer.prepare({ input: f.input(), note: ' 입력 확인 ' }, tx),
        tx,
      ),
    )
    expect(result.revision.number).toBe(1)
    expect(result.revision.note).toBe('입력 확인')
    expect(scenarioInputSchema.safeParse(result.revision.input).success).toBe(true)
    expect(f.state.scenarios[0]!.latestRevisionId).toBe(result.revision.id)
    expect(f.state.runs[0]!.revisionId).toBe(result.revision.id)
    expect(f.identity.usage[0]!.revisionCount).toBe(1)
    expect(f.identity.usage[0]!.storedBytes).toBe(
      result.revision.inputSizeBytes + (result.run.resultSizeBytes ?? 0),
    )
  })

  it('실행 저장이 실패하면, 개정본과 최신 개정, 사용량을 함께 되돌린다', async () => {
    const f = createProjectFakes()
    const scenario = f.seedScenario()
    f.switches.failRunInsert = true
    await expect(
      f.unitOfWork.run(async (tx) =>
        f.writer.write(f.context, scenario, await f.writer.prepare({ input: f.input() }, tx), tx),
      ),
    ).rejects.toThrow('실행 저장 실패')
    expect(f.state.revisions).toHaveLength(0)
    expect(f.state.scenarios[0]!.latestRevisionId).toBeNull()
    expect(f.identity.usage[0]!.revisionCount).toBe(0)
  })

  it('계산이 실패해도 개정본과 실패 실행을 저장한다', async () => {
    const f = createProjectFakes()
    const writer = new RevisionWriter({
      parser: new ScenarioInputParserAdapter(),
      hasher: f.hasher,
      ids: f.ids,
      timer: { nowMs: () => 0 },
      reportBuilder: () => {
        throw new Error('계산 실패')
      },
    })
    const scenario = f.seedScenario()
    const result = await f.unitOfWork.run(async (tx) =>
      writer.write(f.context, scenario, await writer.prepare({ input: f.input() }, tx), tx),
    )
    expect(result.run).toMatchObject({
      status: 'failed',
      failureCode: 'CALCULATION_ERROR',
      resultDocument: null,
    })
    expect(f.state.revisions).toHaveLength(1)
    expect(f.state.runs).toHaveLength(1)
  })

  it('필드 수치 오류는 입력 항목을 포함하며, 가정 메모의 길이도 검사한다', async () => {
    const f = createProjectFakes()
    const input = f.input()
    await expect(
      f.unitOfWork.run((tx) =>
        f.writer.prepare(
          {
            input: {
              ...input,
              periods: input.periods.map((period, index) =>
                index === 0 ? { ...period, employees: '잘못된 값' } : period,
              ),
            },
          },
          tx,
        ),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_SCENARIO',
      fieldErrors: expect.arrayContaining([
        expect.objectContaining({ path: `periods.${input.periods[0]!.periodId}.employees` }),
      ]),
    })
    await expect(
      f.unitOfWork.run((tx) =>
        f.writer.prepare({ input, assumptions: { memo: '가'.repeat(2001) } }, tx),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
})
