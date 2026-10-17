import { createHash, webcrypto } from 'node:crypto'
import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Hasher } from '@/application/ports/hasher'
import type { DemoReviewRepository } from '@/application/enterprise/ports/demo-review-repository'
import type { EnterpriseDemoScopeKey } from '@/application/enterprise/dtos/screen-context'
import { DemoStoreError } from '@/application/enterprise/ports/demo-review-repository'
import { EnterpriseDemoStateProvider, usePortfolioDemoState } from '@/app/enterprise/demo-state'
import { DemoStorageFeedback } from '@/app/enterprise/demo-storage-feedback'
import { DemoSavedReviewClient } from '@/app/enterprise/demo-saved-review-client'
import { PortfolioClient } from '@/app/enterprise/[organizationId]/portfolios/[portfolioId]/portfolio-client'
import {
  BrowserDemoReviewRepository,
  demoReviewBrowserKey,
  type DemoBrowserLock,
} from '@/infrastructure/persistence/browser-demo-review-repository'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }))
const scope = { dataMode: 'demo' as const, dataset: 'PF-Q4' as const }
const hasher: Hasher = {
  sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
}
const uid = (value: number) => `55555555-5555-4555-8555-${String(value).padStart(12, '0')}`
function setup(overrides: Partial<DemoReviewRepository> = {}) {
  const values = new Map<string, string>()
  let tail = Promise.resolve(),
    nextId = 1
  const lock: DemoBrowserLock = {
    run: async (_key, work) => {
      const previous = tail
      let release!: () => void
      tail = new Promise<void>((resolve) => {
        release = resolve
      })
      await previous
      try {
        return await work()
      } finally {
        release()
      }
    },
  }
  const repo = new BrowserDemoReviewRepository({
    hasher,
    lock,
    createId: () => uid(nextId++),
    storage: () => ({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value)
      },
      removeItem: (key) => {
        values.delete(key)
      },
    }),
  })
  const repository: DemoReviewRepository = {
    read: repo.read.bind(repo),
    saveDraft: repo.saveDraft.bind(repo),
    saveReview: repo.saveReview.bind(repo),
    saveSelection: repo.saveSelection.bind(repo),
    recover: repo.recover.bind(repo),
    ...overrides,
  }
  const dependencies = {
    repository,
    hasher,
    createId: () => uid(nextId++),
    now: () => '2026-10-07T08:00:00Z',
    writable: true,
  }
  return { repo, repository, dependencies, values }
}
function Probe() {
  const store = usePortfolioDemoState()
  return (
    <>
      <DemoStorageFeedback />
      <output aria-label="편집 선택">{store.selected.join('+')}</output>
      <output aria-label="저장 건수">{store.state?.reviews.length ?? 0}</output>
      <button onClick={() => store.setSelected(['A', 'C', 'S'])}>비교 선택</button>
      <button onClick={() => void store.reload()}>기록 조회</button>
      <button
        disabled={store.loading || store.saving || !store.storageConnected}
        onClick={() => void store.saveReview()}
      >
        저장 요청
      </button>
    </>
  )
}
function Flow() {
  const [review, setReview] = useState(false)
  return (
    <>
      <button onClick={() => setReview(!review)}>시연 화면 왕복</button>
      {review ? <DemoSavedReviewClient /> : <PortfolioClient />}
    </>
  )
}
describe('시연 검토안의 브라우저 저장 화면 흐름', () => {
  it('최초 서버·브라우저 마크업은 저장 기능 탐지와 관계없이 같은 로딩 상태이다', () => {
    const { dependencies } = setup()
    const view = (
      <EnterpriseDemoStateProvider dependencies={{ ...dependencies, writable: undefined }}>
        <PortfolioClient />
      </EnterpriseDemoStateProvider>
    )
    try {
      vi.stubGlobal('navigator', undefined)
      const server = renderToString(view)
      vi.stubGlobal('navigator', { locks: {} })
      vi.stubGlobal('crypto', webcrypto)
      expect(renderToString(view)).toBe(server)
      expect(server).toContain('시연 기록을 불러오는 중')
      expect(server).not.toContain('브라우저 저장 기능 미연결')
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('S08 고정본을 S09에서 조회하고 입력 변경·새로고침 이후에도 금액과 선택 기록을 보존한다', async () => {
    const user = userEvent.setup(),
      { dependencies, repo } = setup()
    const mounted = render(
      <EnterpriseDemoStateProvider dependencies={dependencies}>
        <Flow />
      </EnterpriseDemoStateProvider>,
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '시연 검토안 저장' })).toBeEnabled(),
    )
    await user.click(screen.getByRole('button', { name: '시연 검토안 저장' }))
    await screen.findByRole('link', { name: '저장된 시연 검토안 열기' })
    const original = (await repo.read(scope)).reviews[0]!
    await user.click(screen.getByTestId('enterprise-load-reference'))
    expect(
      screen.getByText('현재 입력은 저장된 시연 검토안과 다릅니다. 옛 고정본은 바뀌지 않았습니다.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '시연 화면 왕복' }))
    const overview = screen.getByRole('region', { name: '조합 개요' })
    expect(overview).toHaveTextContent('11,000,000원')
    expect(overview).toHaveTextContent('150시간')
    await user.type(
      screen.getByRole('textbox', { name: 'B+C+S의 선택 이유 초안' }),
      '합성 품질 자료를 보완한 뒤 검토합니다.',
    )
    await user.type(
      screen.getByRole('textbox', { name: '재검토 조건 (한 줄에 하나)' }),
      '예산 기준 변경\n품질 자료 확인',
    )
    await user.click(screen.getByRole('button', { name: '시연 선택 기록 저장' }))
    await screen.findByRole('region', { name: '저장된 시연 선택 기록' })
    expect(screen.getByRole('button', { name: '투자 한도 승인 · 조건 확인 필요' })).toBeDisabled()
    mounted.unmount()
    render(
      <EnterpriseDemoStateProvider dependencies={dependencies}>
        <DemoSavedReviewClient reviewId={original.id} />
      </EnterpriseDemoStateProvider>,
    )
    await screen.findByRole('region', { name: '저장된 시연 선택 기록' })
    expect(screen.getByRole('region', { name: '조합 개요' })).toHaveTextContent('11,000,000원')
    expect(screen.getByRole('region', { name: '저장된 시연 선택 기록' })).toHaveTextContent(
      '예산 기준 변경',
    )
    const loaded = await repo.read(scope)
    expect(loaded.reviews[0]).toEqual(original)
    expect(loaded.draft?.selectedCodes).toEqual(['A', 'C', 'S'])
    expect(loaded.selections).toHaveLength(1)
  })
  it('저장은 완료됐지만 응답을 잃은 재시도와 연속 클릭은 같은 명령으로 한 번만 기록한다', async () => {
    const user = userEvent.setup(),
      setupValue = setup()
    let failed = false
    const save = vi.fn(async (...args: Parameters<DemoReviewRepository['saveReview']>) => {
      const result = await setupValue.repo.saveReview(...args)
      if (!failed) {
        failed = true
        throw new DemoStoreError('STORAGE_UNAVAILABLE', '응답을 받지 못했습니다.')
      }
      return result
    })
    const dependencies = {
      ...setupValue.dependencies,
      repository: { ...setupValue.repository, saveReview: save },
    }
    render(
      <EnterpriseDemoStateProvider dependencies={dependencies}>
        <Probe />
      </EnterpriseDemoStateProvider>,
    )
    const button = screen.getByRole('button', { name: '저장 요청' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    await screen.findByRole('alert')
    expect(screen.queryByText(/시연 검토안을 저장했습니다/)).not.toBeInTheDocument()
    await user.dblClick(button)
    await waitFor(() => expect(screen.getByLabelText('저장 건수')).toHaveTextContent('1'))
    const commands = save.mock.calls.map(([document]) => document)
    expect(new Set(commands.map((item) => item.operationId)).size).toBe(1)
    expect(commands.every((item) => item.documentHash === commands[0]!.documentHash)).toBe(true)
    expect((await setupValue.repo.read(scope)).reviews).toHaveLength(1)
  })
  it('저장 후 손상 자료를 보관·복구하면 기존 세대를 초기화하고 현재 편집을 유지해 새 저장을 허용한다', async () => {
    const user = userEvent.setup(),
      { dependencies, values, repo } = setup()
    render(
      <EnterpriseDemoStateProvider dependencies={dependencies}>
        <Probe />
      </EnterpriseDemoStateProvider>,
    )
    await waitFor(() => expect(screen.getByRole('button', { name: '저장 요청' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '저장 요청' }))
    await waitFor(() => expect(screen.getByLabelText('저장 건수')).toHaveTextContent('1'))
    await user.click(screen.getByRole('button', { name: '비교 선택' }))
    await waitFor(async () =>
      expect((await repo.read(scope)).draft?.selectedCodes).toEqual(['A', 'C', 'S']),
    )
    values.set(demoReviewBrowserKey(scope), '{invalid')
    await user.click(screen.getByRole('button', { name: '기록 조회' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: '오류 자료 보관 후 새 시연 기록 시작' }))
    await waitFor(() => expect(screen.getByLabelText('저장 건수')).toHaveTextContent('0'))
    expect(screen.getByLabelText('편집 선택')).toHaveTextContent('A+C+S')
    expect(
      [...values.entries()].some(
        ([key, value]) => key.includes(':backup:') && value === '{invalid',
      ),
    ).toBe(true)
    await user.click(screen.getByRole('button', { name: '저장 요청' }))
    await waitFor(() => expect(screen.getByLabelText('저장 건수')).toHaveTextContent('1'))
    expect((await repo.read(scope)).reviews[0]!.screen.current.cash.amount).toBe('10000000')
  })
  it('지원하지 않는 브라우저는 저장을 활성화하거나 성공으로 표시하지 않는다', async () => {
    const { dependencies, values } = setup()
    render(
      <EnterpriseDemoStateProvider dependencies={{ ...dependencies, writable: false }}>
        <Probe />
      </EnterpriseDemoStateProvider>,
    )
    await waitFor(() => expect(screen.queryByText(/불러오는 중/)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: '저장 요청' })).toBeDisabled()
    expect(screen.getByText('브라우저 저장 기능 미연결')).toBeInTheDocument()
    expect(values.size).toBe(0)
  })
  it('자료 범위를 바꾸면 이전 범위의 검토안과 금액을 새 화면에 표시하지 않는다', async () => {
    const { dependencies, repo } = setup(),
      user = userEvent.setup()
    const renderScope = (dataset: EnterpriseDemoScopeKey) => (
      <EnterpriseDemoStateProvider dataset={dataset} dependencies={dependencies}>
        <Probe />
        <DemoSavedReviewClient />
      </EnterpriseDemoStateProvider>
    )
    const view = render(renderScope('PF-Q4'))
    await waitFor(() => expect(screen.getByRole('button', { name: '저장 요청' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '저장 요청' }))
    await waitFor(() => expect(screen.getByLabelText('저장 건수')).toHaveTextContent('1'))
    view.rerender(renderScope('OPS-MONTH'))
    await waitFor(() => expect(screen.queryByText(/불러오는 중/)).not.toBeInTheDocument())
    expect(screen.getByLabelText('저장 건수')).toHaveTextContent('0')
    expect(screen.queryByText('11,000,000원')).not.toBeInTheDocument()
    expect((await repo.read(scope)).reviews).toHaveLength(1)
    expect((await repo.read({ dataMode: 'demo', dataset: 'OPS-MONTH' })).reviews).toHaveLength(0)
  })
  it('늦은 최초 조회는 사용자가 이미 변경한 현재 입력을 덮어쓰지 않는다', async () => {
    const { dependencies, repository, repo } = setup(),
      user = userEvent.setup()
    await repo.saveDraft(scope, { selectedCodes: ['B', 'S'], query: '과거 초안' })
    const initial = await repo.read(scope)
    let resolve!: (value: typeof initial) => void
    const delayed = new Promise<typeof initial>((done) => {
      resolve = done
    })
    render(
      <EnterpriseDemoStateProvider
        dependencies={{ ...dependencies, repository: { ...repository, read: () => delayed } }}
      >
        <Probe />
      </EnterpriseDemoStateProvider>,
    )
    await user.click(screen.getByRole('button', { name: '비교 선택' }))
    await act(async () => {
      resolve(initial)
      await delayed
    })
    expect(screen.getByLabelText('편집 선택')).toHaveTextContent('A+C+S')
    await waitFor(async () =>
      expect((await repo.read(scope)).draft?.selectedCodes).toEqual(['A', 'C', 'S']),
    )
  })
  it('저장 실패 때 현재 편집은 유지하고 성공 메시지를 만들지 않는다', async () => {
    const { dependencies, repository, repo } = setup(),
      user = userEvent.setup()
    const failedSave = vi.fn(async () => {
      throw new DemoStoreError('STORAGE_UNAVAILABLE', '저장 공간이 부족합니다.')
    })
    render(
      <EnterpriseDemoStateProvider
        dependencies={{ ...dependencies, repository: { ...repository, saveReview: failedSave } }}
      >
        <Probe />
      </EnterpriseDemoStateProvider>,
    )
    await waitFor(() => expect(screen.getByRole('button', { name: '저장 요청' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: '비교 선택' }))
    await user.click(screen.getByRole('button', { name: '저장 요청' }))
    await screen.findByRole('alert')
    expect(screen.getByLabelText('편집 선택')).toHaveTextContent('A+C+S')
    expect(screen.queryByText(/시연 검토안을 저장했습니다/)).not.toBeInTheDocument()
    expect((await repo.read(scope)).reviews).toHaveLength(0)
  })
})
