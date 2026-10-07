import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { BrowserDemoWorkspaceRepository } from '@/infrastructure/persistence/browser-demo-workspace-repository'
import {
  DEFAULT_DEMAND,
  DEFAULT_TRANSITION,
  previewDemoDemand,
  previewDemoTransition,
} from '@/application/enterprise/demo-planning'
import { DEFAULT_TC_FIELDS, previewDemoTcCost } from '@/application/enterprise/demo-tc-detail'
const hasher = { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') }
function setup() {
  const data = new Map<string, string>()
  return {
    data,
    repo: new BrowserDemoWorkspaceRepository({
      storage: () => ({
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => {
          data.set(k, v)
        },
        removeItem: (k: string) => {
          data.delete(k)
        },
      }),
      hasher,
      lock: { run: async <T>(_n: string, f: () => Promise<T>) => f() },
    }),
  }
}
const plan = {
  kind: 'redeployment-event' as const,
  data: {
    id: 'first',
    sourceService: '문의 처리',
    targetService: '후속 지원',
    roleId: 'operator',
    ownerRole: '운영 담당',
    completionRule: '완료',
    minutes: '4800',
    stage: 'planned' as const,
    previousEventId: null,
    evidenceRevisionId: null,
    syntheticObservation: false,
  },
}
describe('UI 독립 합성 계획의 저장 계약', () => {
  it('수요 고정은 요청·처리·초과량을 저장하고 반복·stale 명령을 원자적으로 처리한다', async () => {
    const { repo } = setup(),
      command = { kind: 'demand-policy' as const, data: previewDemoDemand(DEFAULT_DEMAND) }
    const one = await repo.append('OPS-MONTH', command, 'demand', 0)
    expect((await repo.append('OPS-MONTH', command, 'demand', 0)).generation).toBe(1)
    expect(one.documents[0]!.command).toEqual(command)
    await expect(
      repo.append(
        'OPS-MONTH',
        { ...command, data: previewDemoDemand({ ...DEFAULT_DEMAND, limit: '0' }) },
        'next',
        0,
      ),
    ).rejects.toMatchObject({ code: 'STALE_GENERATION' })
    await expect(repo.append('B-CASH', command, 'wrong', 0)).rejects.toMatchObject({
      code: 'UNSUPPORTED_SCOPE',
    })
    expect((await repo.read('B-CASH')).documents).toEqual([])
  })
  it('100시간 원천을 넘는 두번째80시간 계획은 저장하지 않는다', async () => {
    const { repo } = setup()
    await repo.append('OPS-MONTH', plan, 'one', 0)
    await expect(
      repo.append('OPS-MONTH', { ...plan, data: { ...plan.data, id: 'second' } }, 'two', 1),
    ).rejects.toThrow('중복 배정')
    expect((await repo.read('OPS-MONTH')).generation).toBe(1)
  })
  it('실행 없는 합성 관측과 이전 단계의 중복 successor를 거부한다', async () => {
    const { repo } = setup()
    await repo.append('OPS-MONTH', plan, 'one', 0)
    const assignment = {
      ...plan,
      data: {
        ...plan.data,
        id: 'assigned',
        stage: 'assignment_confirmed' as const,
        previousEventId: 'first',
        evidenceRevisionId: '77777777-7777-4777-8777-000000000099',
      },
    }
    await expect(
      repo.append(
        'OPS-MONTH',
        {
          ...assignment,
          data: { ...assignment.data, stage: 'observed', syntheticObservation: true },
        },
        'skip',
        1,
      ),
    ).rejects.toThrow()
    await repo.append('OPS-MONTH', assignment, 'assigned', 1)
    await expect(
      repo.append(
        'OPS-MONTH',
        { ...assignment, data: { ...assignment.data, id: 'duplicate' } },
        'dup',
        2,
      ),
    ).rejects.toThrow()
  })
  it('미확인 계약과 조작된 전환 결과는 고정하지 않으며 저장 범위를 섞지 않는다', async () => {
    const { repo } = setup(),
      command = {
        kind: 'contract-transition' as const,
        data: previewDemoTransition(DEFAULT_TRANSITION),
      }
    await repo.append('CONTRACT-TRANSITION', command, 'one', 0)
    await expect(
      repo.append(
        'CONTRACT-TRANSITION',
        { ...command, data: { ...command.data, switchCash: '0' } },
        'bad',
        1,
      ),
    ).rejects.toThrow()
    await expect(
      repo.append(
        'CONTRACT-TRANSITION',
        { ...command, data: previewDemoTransition({ ...DEFAULT_TRANSITION, renewal: 'unknown' }) },
        'missing',
        1,
      ),
    ).rejects.toThrow()
    expect((await repo.read('OPS-MONTH')).generation).toBe(0)
  })
  it('TC 검토는 정확한 원장 결과와 별도 공급 후보·공개 snapshot 참조만 저장한다', async () => {
    const { repo } = setup(),
      command = {
        kind: 'tc-review' as const,
        data: {
          preview: previewDemoTcCost(DEFAULT_TC_FIELDS),
          providerId: 'DEMO-B' as const,
          snapshotId: 'inferencex-2026-09-29' as const,
        },
      }
    await repo.append('TC-DETAIL', command, 'one', 0)
    expect((await repo.read('TC-DETAIL')).documents[0]!.command).toEqual(command)
    await expect(
      repo.append(
        'TC-DETAIL',
        {
          ...command,
          data: { ...command.data, preview: { ...command.data.preview, uniqueResults: '999' } },
        },
        'bad',
        1,
      ),
    ).rejects.toThrow()
  })
})
