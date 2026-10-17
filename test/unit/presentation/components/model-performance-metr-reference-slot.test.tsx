import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ApplicationError, failure, success, type Result } from '@/application/errors'
import type { ModelPerformanceV3ViewDto } from '@/application/dtos/model-performance-view'
import { modelPerformanceV3ViewOf } from '@/application/mappers/model-performance-v3'
import { readPinnedMetrTimeHorizons } from '@/infrastructure/reference-data/pinned-metr-time-horizon-reader'
import { ModelPerformanceMetrReferenceSlot } from '@/presentation/components/model-performance-metr-reference-slot'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((complete) => {
    resolve = complete
  })
  return { promise, resolve }
}
async function toggle(details: HTMLDetailsElement, open: boolean) {
  await act(async () => {
    details.open = open
    fireEvent(details, new Event('toggle'))
    await Promise.resolve()
  })
}
async function actualReference() {
  return modelPerformanceV3ViewOf(await readPinnedMetrTimeHorizons('TH1.1'))
}

it('접힌 참고는 외부 조회를 시작하지 않습니다', async () => {
  const reference = await actualReference()
  const snapshotId = vi.fn(async () => 'unused')
  const compare = vi.fn(async () => success(reference))
  render(
    <ModelPerformanceMetrReferenceSlot input="first" snapshotId={snapshotId} compare={compare} />,
  )
  expect(snapshotId).not.toHaveBeenCalled()
  expect(compare).not.toHaveBeenCalled()
})

it('snapshot ID 대기 중 unmount하면 뒤늦게 ID가 와도 비교 조회를 시작하지 않습니다', async () => {
  const reference = await actualReference()
  const pending = deferred<string>()
  const snapshotId = vi.fn(() => pending.promise)
  const compare = vi.fn(async () => success(reference))
  const view = render(
    <ModelPerformanceMetrReferenceSlot input="first" snapshotId={snapshotId} compare={compare} />,
  )
  await toggle(view.container.querySelector('details')!, true)
  expect(snapshotId).toHaveBeenCalledTimes(1)
  view.unmount()
  await act(async () => {
    pending.resolve(reference.source.snapshotId)
    await pending.promise
  })
  expect(compare).not.toHaveBeenCalled()
})

it('snapshot ID 대기 중 닫으면 뒤늦게 ID가 와도 비교 조회를 시작하지 않습니다', async () => {
  const reference = await actualReference()
  const pending = deferred<string>()
  const snapshotId = vi.fn(() => pending.promise)
  const compare = vi.fn(async () => success(reference))
  const view = render(
    <ModelPerformanceMetrReferenceSlot input="first" snapshotId={snapshotId} compare={compare} />,
  )
  const details = view.container.querySelector('details')!
  await toggle(details, true)
  await toggle(details, false)
  await act(async () => {
    pending.resolve(reference.source.snapshotId)
    await pending.promise
  })
  expect(compare).not.toHaveBeenCalled()
})

it('입력 변경 뒤 현재 읽기가 거부되면 이전 성공 응답이 나중에 와도 제한 표시를 덮지 않습니다', async () => {
  const reference = await actualReference()
  const first = deferred<Result<ModelPerformanceV3ViewDto>>()
  const second = deferred<Result<ModelPerformanceV3ViewDto>>()
  const snapshotId = vi.fn(async () => reference.source.snapshotId)
  const compare = vi.fn((input: string) => (input === 'first' ? first.promise : second.promise))
  const view = render(
    <ModelPerformanceMetrReferenceSlot input="first" snapshotId={snapshotId} compare={compare} />,
  )
  await toggle(view.container.querySelector('details')!, true)
  await waitFor(() => expect(compare).toHaveBeenCalledTimes(1))
  view.rerender(
    <ModelPerformanceMetrReferenceSlot input="second" snapshotId={snapshotId} compare={compare} />,
  )
  await waitFor(() => expect(compare).toHaveBeenCalledTimes(2))
  await act(async () => {
    second.resolve(
      failure(new ApplicationError('REFERENCE_DATA_UNAVAILABLE', '현재 참고 읽기가 제한됐습니다.')),
    )
    await second.promise
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('현재 참고 읽기가 제한됐습니다.')
  await act(async () => {
    first.resolve(success(reference))
    await first.promise
  })
  expect(screen.getByRole('alert')).toHaveTextContent('현재 참고 읽기가 제한됐습니다.')
  expect(screen.queryByRole('heading', { name: 'METR 외부 과제 참고' })).not.toBeInTheDocument()
})
