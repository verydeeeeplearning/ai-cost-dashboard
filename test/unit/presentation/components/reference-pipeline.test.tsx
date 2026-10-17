import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReferencePipelineStatus } from '@/presentation/components/platform/reference-pipeline-status'

describe('자료 파이프라인 상태', () => {
  it('후처리가 아직 기록되지 않은 수집 실행도 관리 화면에서 재시도한다', async () => {
    const retry = vi.fn().mockResolvedValue(undefined)
    render(
      <ReferencePipelineStatus
        snapshotId={null}
        generation={0}
        onRetry={retry}
        rows={[
          {
            sourceId: 'source',
            sourceKey: 'source',
            name: '공개 가격',
            policy: null,
            configured: true,
            lastCollectedAt: null,
            execution: null,
            collection: { runId: 'raw-run', status: 'completed', lastErrorCode: null },
            freshness: { status: 'never_checked', nextCheckAt: null },
          },
        ]}
      />,
    )
    expect(screen.getByText(/수집 완료 · 후처리 대기/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('공개 가격 재시도 사유'), '후처리를 이어갑니다')
    await userEvent.click(screen.getByRole('button', { name: '재시도' }))
    expect(retry).toHaveBeenCalledWith('raw-run', '후처리를 이어갑니다')
  })
  it('초기 환율은 원문·관측값을 확인한 검토 사유와 같은 digest로 반영한다', async () => {
    const approve = vi.fn().mockResolvedValue(undefined),
      retry = vi.fn()
    const read = vi.fn().mockResolvedValue({
      digest: 'a'.repeat(64),
      observations: [{ asOf: '2026-10-09', from: 'USD', to: 'KRW', rate: '1400', provider: 'ECB' }],
      evidence: [
        {
          sourceUrl: 'https://fixture.example/ecb',
          rawHash: 'b'.repeat(64),
          parserVersion: 'fixture/1',
        },
      ],
      rightsEvidence: 'fixture:license',
    })
    render(
      <ReferencePipelineStatus
        snapshotId={null}
        generation={0}
        onRetry={retry}
        fxReview={{ read, approve }}
        rows={[
          {
            sourceId: 'fx',
            sourceKey: 'fx',
            name: '공개 환율',
            policy: null,
            configured: true,
            lastCollectedAt: '2026-10-15T00:00:00Z',
            freshness: { status: 'current', nextCheckAt: null },
            execution: {
              runId: 'fx-run',
              sourceId: 'fx',
              stage: 'collection',
              status: 'held',
              reason: 'INITIAL_FX_REVIEW_REQUIRED',
              consecutiveFailures: 0,
              changeSetId: null,
              changeSetRevisionId: null,
              releaseId: null,
              snapshotId: null,
              verifiedAt: null,
              publishedAt: null,
              updatedAt: '2026-10-15T00:00:00Z',
            },
          },
        ]}
      />,
    )
    await userEvent.click(screen.getByText('초기 환율 검토', { exact: true }))
    await userEvent.click(screen.getByRole('button', { name: '검토 자료 보기' }))
    expect(await screen.findByText(/2026-10-09 · 1 USD = 1400 KRW · ECB/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '원문 위치' })).toHaveAttribute(
      'href',
      'https://fixture.example/ecb',
    )
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.type(
      screen.getByLabelText('초기 환율 검토 사유'),
      '같은 방향과 원자료 기준일을 확인했습니다',
    )
    await userEvent.click(screen.getByRole('button', { name: '초기 환율 검토 반영' }))
    expect(approve).toHaveBeenCalledWith(
      'fx-run',
      'a'.repeat(64),
      '같은 방향과 원자료 기준일을 확인했습니다',
    )
    expect(retry).not.toHaveBeenCalled()
  })
  it('수집 완료와 반영 보류를 구분하고 재시도 사유를 전달한다', async () => {
    const retry = vi.fn().mockResolvedValue(undefined)
    render(
      <ReferencePipelineStatus
        snapshotId={null}
        generation={0}
        rows={[
          {
            sourceId: 'source',
            sourceKey: 'source',
            name: '공개 가격',
            policy: null,
            configured: false,
            lastCollectedAt: '2026-10-15T00:00:00Z',
            execution: {
              runId: 'run',
              sourceId: 'source',
              stage: 'publication',
              status: 'held',
              consecutiveFailures: 3,
              reason: 'RIGHTS_UNCONFIRMED',
              changeSetId: null,
              changeSetRevisionId: null,
              releaseId: null,
              snapshotId: null,
              verifiedAt: null,
              publishedAt: null,
              updatedAt: '2026-10-15T00:00:00Z',
            },
            freshness: { status: 'current', nextCheckAt: '2026-10-16T00:00:00Z' },
          },
        ]}
        onRetry={retry}
      />,
    )
    expect(screen.getByText('아직 적용한 공개 자료 묶음이 없습니다.')).toBeInTheDocument()
    expect(screen.getByText('RIGHTS_UNCONFIRMED')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('공개 가격 재시도 사유'), '이용 조건을 확인했습니다')
    await userEvent.click(screen.getByRole('button', { name: '재시도' }))
    expect(retry).toHaveBeenCalledWith('run', '이용 조건을 확인했습니다')
  })
})
