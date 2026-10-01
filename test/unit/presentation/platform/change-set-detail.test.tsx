import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ChangeSetDetailDto } from '@/application/platform/dtos/catalog-management'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import {
  ChangeSetDetail,
  type ChangeSetDetailProps,
} from '@/presentation/components/platform/change-set-detail'

const KEY = 'api:gpt-4o:input_token'
const price = {
  modelId: 'gpt-4o',
  optionId: 'api-gpt-4o',
  provider: 'OpenAI',
  channel: 'api',
  region: null,
  dimension: 'input_token' as const,
  unitQuantity: '1000000',
  rate: '2.75',
  currency: 'USD',
  conditions: {},
  effectiveFrom: '2026-09-01',
  effectiveUntil: null,
  effectiveDateStatus: 'confirmed' as const,
  evidenceIds: ['00000000-0000-4000-8000-000000000701'],
  conversionFxRevisionId: null,
}
const validation = {
  validationHash: 'b'.repeat(64),
  blockingCount: 0,
  warningCount: 1,
  issues: [{ code: 'NEW_PRICE_ITEM', severity: 'warning' as const, logicalKey: KEY }],
  items: [
    {
      logicalKey: KEY,
      action: 'changed' as const,
      before: { rate: '2.5', unitQuantity: '1000000', currency: 'USD', dimension: 'input_token' },
      after: { rate: '2.75', unitQuantity: '1000000', currency: 'USD', dimension: 'input_token' },
      changeRate: '0.1',
    },
  ],
  impact: {
    complete: true,
    scenarios: [
      { id: 'default', label: '기본 시나리오', currency: 'KRW', before: '1000', after: '1100' },
    ],
    uncoveredLogicalKeys: [],
  },
  classification: null,
  throughputItems: [],
}
function changeSet(overrides: Partial<ChangeSetDetailDto> = {}): ChangeSetDetailDto {
  return {
    id: '00000000-0000-4000-8000-000000000601',
    scope: { kind: 'public' },
    status: 'draft',
    baseReleaseId: '2026-06-workbook',
    basePublicReleaseId: null,
    inheritedContractReleaseId: null,
    contractPolicy: null,
    note: '9월 가격 갱신',
    revision: {
      id: '00000000-0000-4000-8000-000000000611',
      revisionNumber: 1,
      contentHash: 'a'.repeat(64),
      changeCount: 1,
      candidateCount: 1,
      validation: null,
    },
    approval: null,
    unchanged: false,
    changes: [{ action: 'upsert', logicalKey: KEY, candidateId: 'c-1', reason: null, price }],
    currentReleaseId: '2026-06-workbook',
    createdBy: '00000000-0000-4000-8000-000000000101',
    createdAt: '2026-09-30T00:00:00.000Z',
    updatedAt: '2026-09-30T00:00:00.000Z',
    ...overrides,
  }
}
function props(overrides: Partial<ChangeSetDetailProps> = {}): ChangeSetDetailProps {
  return {
    changeSet: changeSet(),
    canEdit: true,
    canPublish: true,
    evidenceHref: (id: string) => `/api/catalog/evidence/${id}/file`,
    onValidate: vi.fn().mockResolvedValue(undefined),
    onSubmit: vi.fn().mockResolvedValue(undefined),
    onApprove: vi.fn().mockResolvedValue(undefined),
    onReject: vi.fn().mockResolvedValue(undefined),
    onPublish: vi.fn().mockResolvedValue({ releaseId: 'pub-20260930-abc' }),
    onReload: vi.fn(),
    backHref: '/settings/data',
    ...overrides,
  }
}
const conflict = (code: string) => new PlatformApiError(409, { code, message: '충돌' })

describe('가격 변경 세트 상세', () => {
  it('신규 모델을 가격 행으로 해석하지 않고 미확인 등급과 원문 근거를 표시한다', () => {
    render(
      <ChangeSetDetail
        {...props({
          changeSet: changeSet({
            changes: [
              {
                action: 'upsert_model',
                logicalKey: 'model:new-model',
                candidateId: 'model-candidate',
                reason: null,
                evidenceIds: ['model-evidence'],
                providerMappings: [
                  {
                    sourceId: 'source-1',
                    providerModelId: 'raw-model-preview',
                    channel: 'native_api',
                    region: 'asia-northeast-1',
                    evidenceIds: ['mapping-evidence'],
                  },
                ],
                model: {
                  id: 'new-model',
                  name: 'New Model',
                  company: 'Lab',
                  qualityTier: null,
                  weights: null,
                  sourceRef: 'https://example.com/models',
                },
              },
            ],
          }),
        })}
      />,
    )
    expect(screen.getByRole('heading', { name: '모델·공급 경로 변경' })).toBeInTheDocument()
    expect(screen.getByText(/New Model · Lab · 등급 미분류/)).toBeInTheDocument()
    expect(
      screen.getByText(/raw-model-preview · native_api · asia-northeast-1/),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: '원문 1' })[0]).toHaveAttribute(
      'href',
      '/api/catalog/evidence/model-evidence/file',
    )
  })

  it('성능 곡선 변경은 가격 표와 분리해 측정점 수, 최대 응답 속도, 원문 근거를 표시한다', () => {
    // Arrange
    const curveKey =
      'benchmark:["minimaxm3","b200","vllm","fp8","none",false,"fixed",1024,1024,"2026-09-01"]'
    const removedKey = 'benchmark:["dsv4","h200"]'
    const curve = {
      payloadVersion: 1 as const,
      curveId: curveKey.slice('benchmark:'.length),
      model: 'minimaxm3',
      hardwareId: 'b200',
      framework: 'vllm',
      precision: 'fp8',
      specDecoding: 'none',
      disaggregated: false,
      benchmarkType: 'fixed' as const,
      isl: 1024,
      osl: 1024,
      date: '2026-09-01',
      metrics: {
        interactivity: 'mean_intvty' as const,
        throughput: 'tput_per_gpu' as const,
        unit: 'tokens_per_second_per_gpu' as const,
      },
      selectionRule: 'pareto-frontier/max-64',
      points: [
        { interactivity: '40', throughput: '1500', concurrency: 64 },
        { interactivity: '100', throughput: '600', concurrency: 8 },
      ],
      sourceRowCount: 3,
      dominatedCount: 1,
      reducedCount: 0,
      evidenceIds: ['00000000-0000-4000-8000-000000000702'],
    }
    const p = props({
      changeSet: changeSet({
        changes: [
          {
            action: 'upsert_throughput',
            logicalKey: curveKey,
            candidateId: 'c-2',
            reason: null,
            curve,
          },
          { action: 'remove', logicalKey: removedKey, reason: '측정 철회' },
        ],
      }),
    })

    // Act
    render(<ChangeSetDetail {...p} />)

    // Assert
    const table = screen.getByRole('table', { name: '성능 곡선 변경' })
    const added = within(table).getByRole('row', { name: /minimaxm3/ })
    expect(added).toHaveTextContent('검증 전')
    expect(added).toHaveTextContent('측정점 2개, 최대 응답 속도 100')
    expect(within(added).getByRole('link', { name: '원문 1' })).toHaveAttribute(
      'href',
      '/api/catalog/evidence/00000000-0000-4000-8000-000000000702/file',
    )
    const removed = within(table).getByRole('row', { name: /dsv4/ })
    expect(removed).toHaveTextContent('제외')
    expect(removed).toHaveTextContent('제외 사유: 측정 철회')
    expect(screen.queryByRole('table', { name: '변경 전후 가격' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('table', { name: '변경 전후 가격' })).queryByText(/minimaxm3/),
    ).toBeNull()
  })

  it('검증 전에는 변경 후 가격과 근거를 표시하고, 검토 요청 버튼 옆에 검증이 필요한 이유를 표시한다', () => {
    // Arrange
    const p = props()

    // Act
    render(<ChangeSetDetail {...p} />)

    // Assert
    expect(screen.getByRole('link', { name: '가격 관리로 돌아가기' })).toHaveAttribute(
      'href',
      '/settings/data',
    )
    const table = screen.getByRole('table', { name: '변경 전후 가격' })
    expect(within(table).getByText('USD 2.75 / 1,000,000 입력 토큰')).toBeVisible()
    expect(within(table).getByText('api, 리전 구분 없음, 2026-09-01부터')).toBeVisible()
    expect(within(table).getByRole('link', { name: '원문 1' })).toHaveAttribute(
      'href',
      '/api/catalog/evidence/00000000-0000-4000-8000-000000000701/file',
    )
    expect(screen.getByRole('button', { name: '검토 요청' })).toBeDisabled()
    expect(screen.getByText('검증을 먼저 실행해야 검토를 요청할 수 있다.')).toBeVisible()
    expect(
      screen.getByText('아직 검증하지 않았다. 검증을 실행하면 차단 문제와 경고를 표시한다.'),
    ).toBeVisible()
  })

  it('검증에 차단 문제가 있으면 보류로 표시하고 검토 요청을 막는다', () => {
    // Arrange
    const blocked = changeSet({
      revision: {
        ...changeSet().revision,
        validation: {
          ...validation,
          blockingCount: 1,
          issues: [{ code: 'MODEL_UNKNOWN', severity: 'blocking', logicalKey: KEY }],
        },
      },
    })

    // Act
    render(<ChangeSetDetail {...props({ changeSet: blocked })} />)

    // Assert
    expect(screen.getByText('보류')).toBeVisible()
    expect(screen.getByText(`등록되지 않은 모델이다 (${KEY})`)).toBeVisible()
    expect(screen.getByRole('button', { name: '검토 요청' })).toBeDisabled()
    expect(screen.getByText('차단 문제 1개를 해결한 뒤 검토를 요청할 수 있다.')).toBeVisible()
  })

  it('검증 결과의 전후 가격·변경률·대표 시나리오 영향을 표시하고, 검증을 실행한다', async () => {
    // Arrange
    const p = props({
      changeSet: changeSet({ revision: { ...changeSet().revision, validation } }),
    })
    render(<ChangeSetDetail {...p} />)

    // Act
    fireEvent.click(screen.getByRole('button', { name: '검증 실행' }))

    // Assert
    const table = screen.getByRole('table', { name: '변경 전후 가격' })
    expect(within(table).getByText('USD 2.5 / 1,000,000 입력 토큰')).toBeVisible()
    expect(within(table).getByText('+10%')).toBeVisible()
    const impact = screen.getByRole('table', { name: '대표 시나리오 영향' })
    expect(within(impact).getByText('KRW 1,100')).toBeVisible()
    expect(await screen.findByText('검증을 완료했다.')).toBeVisible()
    expect(p.onValidate).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: '검토 요청' })).toBeEnabled()
  })

  it('작성 내용이 바뀌어 검증이 없는 개정이면, 이전 검증·승인을 사용할 수 없다고 안내한다', () => {
    // Arrange
    const revised = changeSet({ revision: { ...changeSet().revision, revisionNumber: 2 } })

    // Act
    render(<ChangeSetDetail {...props({ changeSet: revised })} />)

    // Assert
    expect(
      screen.getByText('작성 내용이 바뀌어 이전 검증·승인을 사용할 수 없다. 검증을 다시 실행한다.'),
    ).toBeVisible()
  })

  it('승인은 모든 경고를 확인해야 가능하고, 확인한 경고 식별자와 의견을 전달한다', async () => {
    // Arrange
    const p = props({
      changeSet: changeSet({
        status: 'in_review',
        revision: { ...changeSet().revision, validation },
      }),
    })
    render(<ChangeSetDetail {...p} />)
    fireEvent.click(screen.getByRole('button', { name: '승인' }))
    const dialog = await screen.findByRole('dialog', { name: '변경 세트 승인' })
    const submit = within(dialog).getByRole('button', { name: '승인하기' })
    expect(submit).toBeDisabled()

    // Act
    fireEvent.click(within(dialog).getByRole('checkbox', { name: `새 가격 항목이다 (${KEY})` }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: '승인 의견(선택)' }), {
      target: { value: ' 확인함 ' },
    })
    fireEvent.click(submit)

    // Assert
    await waitFor(() =>
      expect(p.onApprove).toHaveBeenCalledWith({
        acknowledgedWarnings: [`NEW_PRICE_ITEM:${KEY}`],
        comment: '확인함',
      }),
    )
    expect(await screen.findByText('변경 세트를 승인했다.')).toBeVisible()
  })

  it('승인 중 다른 개정이 먼저 저장되면 승인 창을 닫고 최신 내용 불러오기를 제공한다', async () => {
    // Arrange
    const p = props({
      changeSet: changeSet({
        status: 'in_review',
        revision: {
          ...changeSet().revision,
          validation: { ...validation, issues: [], warningCount: 0 },
        },
      }),
      onApprove: vi.fn().mockRejectedValue(conflict('REVISION_CONFLICT')),
    })
    render(<ChangeSetDetail {...p} />)
    fireEvent.click(screen.getByRole('button', { name: '승인' }))
    const dialog = await screen.findByRole('dialog', { name: '변경 세트 승인' })

    // Act
    fireEvent.click(within(dialog).getByRole('button', { name: '승인하기' }))

    // Assert
    expect(
      await screen.findByText(
        '다른 사용자가 변경 세트를 먼저 수정했다. 최신 내용을 불러와 변경 내용과 검증 결과를 다시 확인한다.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('dialog', { name: '변경 세트 승인' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '최신 내용 불러오기' }))
    expect(p.onReload).toHaveBeenCalledOnce()
  })

  it('반려는 사유를 요구하고 입력한 사유를 전달한다', async () => {
    // Arrange
    const p = props({
      changeSet: changeSet({
        status: 'in_review',
        revision: { ...changeSet().revision, validation },
      }),
    })
    render(<ChangeSetDetail {...p} />)
    fireEvent.click(screen.getByRole('button', { name: '반려' }))
    const dialog = await screen.findByRole('dialog', { name: '변경 세트 반려' })
    expect(within(dialog).getByRole('button', { name: '반려하기' })).toBeDisabled()

    // Act
    fireEvent.change(within(dialog).getByRole('textbox', { name: '반려 사유' }), {
      target: { value: '근거 부족' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: '반려하기' }))

    // Assert
    await waitFor(() => expect(p.onReject).toHaveBeenCalledWith('근거 부족'))
  })

  it('발행 창은 기반 버전과 현재 버전의 차이를 알리고, 발행 충돌이면 새 변경 세트가 필요하다고 안내한다', async () => {
    // Arrange
    const p = props({
      changeSet: changeSet({
        status: 'approved',
        currentReleaseId: 'pub-20260929-other',
        revision: { ...changeSet().revision, validation },
      }),
      onPublish: vi.fn().mockRejectedValue(conflict('BASE_RELEASE_CHANGED')),
    })
    render(<ChangeSetDetail {...p} />)
    expect(
      screen.getByText(
        '기반 버전 이후 다른 버전이 발행되었다. 발행하면 현재 버전 충돌로 거부될 수 있다.',
      ),
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '발행' }))
    const dialog = await screen.findByRole('alertdialog', { name: '가격 버전 발행' })
    expect(dialog).toHaveTextContent('현재 버전은 pub-20260929-other이다')

    // Act
    fireEvent.click(within(dialog).getByRole('button', { name: '발행' }))

    // Assert
    expect(
      await screen.findByText(
        '다른 가격 버전이 먼저 발행되었다. 현재 버전을 기반으로 변경 세트를 다시 만들어야 발행할 수 있다.',
      ),
    ).toBeVisible()
  })

  it('발행에 성공하면 새 버전 ID를 알리고, 가격 게시 역할이 없으면 승인·발행 버튼을 표시하지 않는다', async () => {
    // Arrange
    const approved = changeSet({
      status: 'approved',
      revision: { ...changeSet().revision, validation },
    })
    const p = props({ changeSet: approved })
    const view = render(<ChangeSetDetail {...p} />)

    // Act
    fireEvent.click(screen.getByRole('button', { name: '발행' }))
    fireEvent.click(
      within(await screen.findByRole('alertdialog', { name: '가격 버전 발행' })).getByRole(
        'button',
        { name: '발행' },
      ),
    )

    // Assert
    expect(await screen.findByText('새 가격 버전 pub-20260930-abc을 발행했다.')).toBeVisible()
    view.rerender(<ChangeSetDetail {...props({ changeSet: approved, canPublish: false })} />)
    expect(screen.queryByRole('button', { name: '발행' })).not.toBeInTheDocument()
    expect(screen.getByText('발행은 가격 게시 역할이 있는 사용자가 수행한다.')).toBeVisible()
  })

  it('승인 창은 Escape 키로 닫고, 경고 확인란은 키보드로 선택할 수 있다', async () => {
    // Arrange
    render(
      <ChangeSetDetail
        {...props({
          changeSet: changeSet({
            status: 'in_review',
            revision: { ...changeSet().revision, validation },
          }),
        })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '승인' }))
    const dialog = await screen.findByRole('dialog', { name: '변경 세트 승인' })
    const checkbox = within(dialog).getByRole('checkbox')
    checkbox.focus()

    // Act
    fireEvent.click(checkbox)
    fireEvent.keyDown(document, { key: 'Escape' })

    // Assert
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '변경 세트 승인' })).not.toBeInTheDocument(),
    )
  })
})
