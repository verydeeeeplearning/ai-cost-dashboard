import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  SourceHealthPanel,
  PerformanceReviewPanel,
  ModelRegistrationForm,
} from '@/presentation/components/platform/model-data-review'
import type { ModelSourceHealthDto } from '@/application/platform/use-cases/catalog/model-source-health'
import type { IngestionRunDetailDto } from '@/application/platform/dtos/catalog-management'

const health = {
  sourceId: 'source',
  modelReleaseId: 'release',
  scope: { kind: 'public' },
  lastObservedAt: null,
  lastCompleteAt: null,
  freshness: 'unconfirmed',
  registrationsSincePreviousComplete: null,
  registrationPending: 2,
  coverage: {
    registeredModels: 4,
    priceModels: 1,
    metrics: [{ metricId: 'gpqa_diamond', models: 2 }],
  },
  models: [{ modelId: 'alpha', name: 'Alpha', modelRevisionId: 'revision' }],
  paths: [],
  publishedAt: null,
  performanceHead: null,
} as unknown as ModelSourceHealthDto
const candidate = {
  id: 'candidate',
  kind: 'model' as const,
  logicalKey: 'identity',
  rowLocation: '1',
  state: 'pending' as const,
  issues: [],
  payload: {
    name: 'New Model',
    company: 'Lab',
    providerModelId: 'external',
    channel: 'epoch',
    region: null,
    sourceRef: 'https://example.test/model',
    releasedAt: null,
  },
  evidenceId: 'evidence',
}
const run = {
  id: 'run',
  sourceId: 'source',
  scope: { kind: 'public' },
  status: 'completed',
  lastErrorCode: null,
  candidates: [
    {
      ...candidate,
      kind: 'model_performance',
      payload: { modelId: 'alpha', scores: [{ metric: 'gpqa_diamond', value: '0.8' }] },
    },
  ],
} as unknown as IngestionRunDetailDto
describe('모델·성능 후보의 관리', () => {
  it('모델 연결률의 분모와 미확인 수집을 표시하며 누락을 0점으로 표시하지 않는다', () => {
    render(<SourceHealthPanel health={health} />)
    expect(screen.getByText(/등록 모델 4개/)).toBeVisible()
    expect(screen.getByText(/가격 연결 1개/)).toBeVisible()
    expect(screen.getByText(/gpqa_diamond.*2개/)).toBeVisible()
    expect(screen.getByText(/등록 대기 2개/)).toBeVisible()
    expect(screen.getByText(/전체 목록 확인 미완료/)).toBeVisible()
  })
  it('모델 등록은 검토한 ID·사유·정확한 원문 경로를 변경 세트로 보내고 등급을 추정하지 않는다', async () => {
    const create = vi.fn().mockResolvedValue(undefined)
    render(<ModelRegistrationForm candidate={candidate} onCreate={create} />)
    fireEvent.change(screen.getByLabelText('등록 모델 ID'), { target: { value: 'new-model' } })
    fireEvent.change(screen.getByLabelText('검토 사유'), {
      target: { value: '공식 이름과 제공 경로를 확인했다' },
    })
    fireEvent.click(screen.getByRole('button', { name: '모델 등록 변경 세트 만들기' }))
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        kind: 'upsert_model',
        candidateId: 'candidate',
        model: expect.objectContaining({
          id: 'new-model',
          name: 'New Model',
          company: 'Lab',
          qualityTier: null,
          weights: null,
          releasedAt: null,
        }),
        providerMappings: [
          { candidateId: 'candidate', providerModelId: 'external', channel: 'epoch', region: null },
        ],
        reason: '공식 이름과 제공 경로를 확인했다',
      }),
    )
  })
  it('성능 검증 이후 경고 확인과 명시적 검토를 마쳐야 발행하며, 가격 변경 세트에 넣지 않는다', async () => {
    const service = {
      validate: vi.fn().mockResolvedValue({
        validationHash: 'a'.repeat(64),
        snapshotId: 'snapshot',
        warnings: ['candidate:WARN:'],
        candidateCount: 1,
      }),
      publish: vi.fn().mockResolvedValue({ id: 'publication', snapshotId: 'snapshot' }),
      mapping: vi.fn(),
      withdraw: vi.fn(),
    }
    render(<PerformanceReviewPanel run={run} health={health} service={service} canPublish />)
    fireEvent.click(screen.getByRole('button', { name: '성능 후보 검증' }))
    await screen.findByText('snapshot')
    expect(screen.getByRole('button', { name: '검토한 성능 발행' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText('경고 확인: candidate:WARN:'))
    fireEvent.click(screen.getByLabelText('고정 모델·지표·평가 조건과 제외 사유를 검토했다'))
    fireEvent.click(screen.getByRole('button', { name: '검토한 성능 발행' }))
    await waitFor(() =>
      expect(service.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceId: 'source',
          runId: 'run',
          expectedHead: null,
          excluded: [],
          validationHash: 'a'.repeat(64),
          acknowledgedWarnings: ['candidate:WARN:'],
          reviewed: true,
        }),
      ),
    )
    expect(await screen.findByText(/성능을 발행했다/)).toBeVisible()
  })
  it('모델 대응은 선택한 발행 개정과 정확한 출처 경로의 기대 대응을 보내고 새 실행을 안내한다', async () => {
    const mapping = vi.fn().mockResolvedValue({})
    const service = { validate: vi.fn(), publish: vi.fn(), withdraw: vi.fn(), mapping }
    render(
      <PerformanceReviewPanel
        run={{ ...run, candidates: [candidate] }}
        health={health}
        service={service}
        canPublish
      />,
    )
    fireEvent.click(screen.getByText(/모델 대응 검토/))
    fireEvent.change(screen.getByLabelText('대응할 등록 모델'), { target: { value: 'revision' } })
    fireEvent.change(screen.getByLabelText('대응 검토 사유'), {
      target: { value: '공식 모델 정체성을 확인했다' },
    })
    fireEvent.click(screen.getByRole('button', { name: '정확한 모델 대응 승인' }))
    await waitFor(() =>
      expect(mapping).toHaveBeenCalledWith({
        sourceId: 'source',
        candidateId: 'candidate',
        modelReleaseId: 'release',
        modelRevisionId: 'revision',
        expectedAliasId: null,
        reason: '공식 모델 정체성을 확인했다',
      }),
    )
    expect(await screen.findByText(/새 수집 실행에서 승인한 대응을 고정/)).toBeVisible()
  })
  it('부분 수집은 검증할 수 없고 현재 성능 철회는 기대 포인터와 사유를 함께 전달한다', async () => {
    const withdraw = vi.fn().mockResolvedValue({})
    const service = { validate: vi.fn(), publish: vi.fn(), mapping: vi.fn(), withdraw }
    render(
      <PerformanceReviewPanel
        run={{ ...run, status: 'partial' }}
        health={{
          ...health,
          performanceHead: {
            sourceId: 'source',
            connectorType: 'epoch',
            publicationId: 'publication',
            snapshotId: 'snapshot',
            generation: 2,
          },
        }}
        service={service}
        canPublish
      />,
    )
    expect(screen.getByRole('button', { name: '성능 후보 검증' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('성능 철회 사유'), {
      target: { value: '평가 조건을 다시 확인한다' },
    })
    fireEvent.click(screen.getByRole('button', { name: '현재 성능 철회' }))
    await waitFor(() =>
      expect(withdraw).toHaveBeenCalledWith({
        sourceId: 'source',
        publicationId: 'publication',
        expectedHead: { publicationId: 'publication', generation: 2 },
        replacementPublicationId: null,
        reason: '평가 조건을 다시 확인한다',
      }),
    )
  })
})
