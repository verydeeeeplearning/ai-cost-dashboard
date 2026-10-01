import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type {
  ChangeSetSummaryDto,
  IngestionRunDetailDto,
  IngestionSourceDto,
} from '@/application/platform/dtos/catalog-management'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import type { ModelSourceHealthDto } from '@/application/platform/use-cases/catalog/model-source-health'
import {
  CatalogManagement,
  type CatalogManagementProps,
} from '@/presentation/components/platform/catalog-management'

const SOURCE_ID = '00000000-0000-4000-8000-000000000501'
const source: IngestionSourceDto = {
  id: SOURCE_ID,
  kind: 'price',
  scope: { kind: 'public' },
  connectorType: 'manual_upload',
  parserVersion: 'price-file/1',
  enabled: true,
  autoPublish: false,
  collectable: false,
  lastRun: {
    id: '00000000-0000-4000-8000-000000000801',
    status: 'failed',
    pageCount: 0,
    recordCount: 0,
    heldCount: 0,
    lastErrorCode: 'SOURCE_ROW_MALFORMED',
    resumable: false,
    finishedAt: '2026-09-30T01:00:00.000Z',
  },
}
const summary = (overrides: Partial<ChangeSetSummaryDto>): ChangeSetSummaryDto => ({
  id: '00000000-0000-4000-8000-000000000601',
  scope: { kind: 'public' },
  status: 'draft',
  baseReleaseId: '2026-06-workbook',
  note: null,
  revisionNumber: 1,
  changeCount: 2,
  validated: false,
  blockingCount: null,
  warningCount: null,
  updatedAt: '2026-09-30T00:00:00.000Z',
  ...overrides,
})
const run: IngestionRunDetailDto = {
  id: '00000000-0000-4000-8000-000000000802',
  sourceId: SOURCE_ID,
  scope: { kind: 'public' },
  trigger: 'manual_import',
  status: 'partial',
  pageCount: 1,
  recordCount: 3,
  lastErrorCode: null,
  createdAt: '2026-09-30T00:00:00.000Z',
  finishedAt: '2026-09-30T00:00:01.000Z',
  candidates: [
    {
      id: 'candidate-ok',
      logicalKey: 'api:gpt-4o:input_token',
      rowLocation: '행 2',
      state: 'pending',
      issues: [],
      payload: {
        rate: '2.75',
        currency: 'USD',
        unitQuantity: '1000000',
        dimension: 'input_token',
        effectiveFrom: '2026-09-01',
      },
      evidenceId: 'evidence-1',
    },
    {
      id: 'candidate-zero',
      logicalKey: 'api:free-model:input_token',
      rowLocation: '행 3',
      state: 'pending',
      issues: [{ code: 'ZERO_PRICE_UNVERIFIED', severity: 'warning', field: 'rate' }],
      payload: { rate: '0', currency: 'USD', unitQuantity: '1000000', dimension: 'input_token' },
      evidenceId: 'evidence-1',
    },
    {
      id: 'candidate-bad',
      logicalKey: 'invalid-row:4',
      rowLocation: '행 4',
      state: 'pending',
      issues: [{ code: 'INVALID_DECIMAL', severity: 'blocking', field: 'rate' }],
      payload: {},
      evidenceId: 'evidence-1',
    },
  ],
}
function props(overrides: Partial<CatalogManagementProps> = {}): CatalogManagementProps {
  return {
    scopes: [{ id: 'public', label: '공개 가격' }],
    scopeId: 'public',
    onScopeChange: vi.fn(),
    canPublish: true,
    current: {
      releaseId: '2026-06-workbook',
      title: '2026년 6월 기준',
      publishedAt: '2026-09-29T00:00:00.000Z',
    },
    releases: [
      {
        releaseId: '2026-06-workbook',
        title: '2026년 6월 기준',
        publishedAt: '2026-09-29T00:00:00.000Z',
      },
      {
        releaseId: 'pub-20260930-abc',
        title: '2026년 9월 갱신',
        publishedAt: '2026-09-30T00:00:00.000Z',
      },
    ],
    changeSets: [],
    sources: [source],
    benchmarks: null,
    evidenceHref: (id: string) => `/api/catalog/evidence/${id}/file`,
    changeSetHref: (id: string) => `/settings/data/change-sets/${id}`,
    onImport: vi.fn().mockResolvedValue(run),
    onLoadRun: vi.fn().mockResolvedValue(run),
    onStartRun: vi.fn(),
    onResumeRun: vi.fn(),
    onCreateChangeSet: vi.fn().mockResolvedValue(undefined),
    onWithdraw: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

describe('가격 관리 목록', () => {
  it('모델 자료 조회 실패를 표시하고 재시도 성공 뒤 성능 검토를 다시 연다', async () => {
    const health = {
      sourceId: SOURCE_ID,
      modelReleaseId: 'release',
      performanceHead: null,
      lastObservedAt: null,
      lastCompleteAt: null,
      freshness: 'unconfirmed',
      registrationsSincePreviousComplete: null,
      registrationPending: 0,
      coverage: { registeredModels: 0, priceModels: 0, metrics: [] },
      models: [],
      paths: [],
      publishedAt: null,
    } as unknown as ModelSourceHealthDto
    const load = vi
      .fn()
      .mockRejectedValueOnce(new PlatformApiError(503, { code: 'STORAGE_UNAVAILABLE' }))
      .mockResolvedValue(health)
    render(
      <CatalogManagement
        {...props({
          sources: [{ ...source, kind: 'model_performance' }],
          onLoadSourceHealth: load,
          performance: { validate: vi.fn(), publish: vi.fn(), mapping: vi.fn(), withdraw: vi.fn() },
        })}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: '출처·수집' }))
    fireEvent.click(screen.getByRole('button', { name: '후보 보기' }))
    fireEvent.click(await screen.findByRole('button', { name: '모델 자료 조회 재시도' }))
    expect(await screen.findByRole('region', { name: '모델 성능 검토' })).toBeVisible()
    expect(load).toHaveBeenCalledTimes(2)
  })
  it('모델과 성능 후보를 가격 변경 세트의 기본 선택에서 제외하고 모델 등록 검토를 제공한다', async () => {
    const p = props({
      onLoadRun: vi.fn().mockResolvedValue({
        ...run,
        candidates: [
          {
            ...run.candidates[0]!,
            kind: 'model',
            payload: {
              name: '신규 시험 모델',
              company: 'Lab',
              providerModelId: 'external',
              channel: 'native',
              region: null,
            },
          },
          { ...run.candidates[1]!, kind: 'model_performance' },
        ],
      }),
    })
    render(<CatalogManagement {...p} />)
    fireEvent.click(screen.getByRole('tab', { name: '출처·수집' }))
    fireEvent.click(screen.getByRole('button', { name: '후보 보기' }))
    await screen.findByText('모델 성능 · 지표 0개')
    const checkboxes = screen.getAllByRole('checkbox')
    expect(
      checkboxes.every(
        (input) => (input as HTMLInputElement).disabled && !(input as HTMLInputElement).checked,
      ),
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '모델 등록 검토' }))
    expect(screen.getByLabelText('등록 모델 ID')).toBeVisible()
    expect(p.onCreateChangeSet).not.toHaveBeenCalled()
  })
  it('변경 세트가 없으면 파일 입력으로 시작하는 방법을 안내하고, 현황에 수집 실패 수를 표시한다', () => {
    // Act
    render(<CatalogManagement {...props()} />)

    // Assert
    const status = screen.getByLabelText('가격 관리 현황')
    expect(within(status).getByText('2026년 6월 기준')).toBeVisible()
    expect(within(status).getByText('수집 실패').nextSibling).toHaveTextContent('1개')
    expect(
      screen.getByText(
        '변경 세트가 없다. 변경 후보 탭에서 가격 파일을 입력하고, 후보를 선택해 변경 세트를 만든다.',
      ),
    ).toBeVisible()
  })

  it('검토 대기를 먼저, 차단 문제가 있는 작성 중 변경 세트를 보류로 표시한다', () => {
    // Arrange
    const changeSets = [
      summary({ id: 'draft-held', blockingCount: 2, warningCount: 0, validated: true }),
      summary({ id: 'review', status: 'in_review', blockingCount: 0, warningCount: 1 }),
    ]

    // Act
    render(<CatalogManagement {...props({ changeSets })} />)

    // Assert
    const rows = within(screen.getByRole('table', { name: '변경 세트' })).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('검토 대기')
    expect(rows[2]).toHaveTextContent('보류')
    expect(rows[2]).toHaveTextContent('차단 2개, 경고 0개')
    expect(within(rows[1]!).getByRole('link', { name: '검토 대기' })).toHaveAttribute(
      'href',
      '/settings/data/change-sets/review',
    )
    const status = screen.getByLabelText('가격 관리 현황')
    expect(within(status).getByText('보류').nextSibling).toHaveTextContent('1개')
  })

  it('가격 파일을 입력하면 후보를 표시하고, 보류 후보는 선택할 수 없으며 0원 미확인을 구분한다', async () => {
    // Arrange
    const p = props()
    render(<CatalogManagement {...p} />)
    fireEvent.click(screen.getByRole('tab', { name: '변경 후보' }))
    const file = new File(['provider,rate\n'], 'prices.csv', { type: 'text/csv' })

    // Act
    fireEvent.change(screen.getByLabelText('가격 파일(CSV 또는 JSON, 2MiB·5,000행 이하)'), {
      target: { files: [file] },
    })
    fireEvent.click(screen.getByRole('button', { name: '파일 입력' }))

    // Assert
    const table = await screen.findByRole('table', { name: '가격 후보' })
    expect(p.onImport).toHaveBeenCalledWith({
      sourceId: SOURCE_ID,
      format: 'csv',
      fileName: 'prices.csv',
      content: 'provider,rate\n',
    })
    expect(within(table).getByText('USD 0(무료 여부 미확인) / 1,000,000 입력 토큰')).toBeVisible()
    expect(within(table).getByText('보류: 숫자 형식이 올바르지 않다')).toBeVisible()
    expect(within(table).getByRole('checkbox', { name: 'invalid-row:4 선택' })).toBeDisabled()
    expect(
      within(table).getByRole('checkbox', { name: 'api:gpt-4o:input_token 선택' }),
    ).toBeChecked()
  })

  it('선택한 후보와 메모로 변경 세트를 만들고, 실패하면 오류를 표시한다', async () => {
    // Arrange
    const p = props({
      onCreateChangeSet: vi
        .fn()
        .mockRejectedValueOnce(
          new PlatformApiError(422, { code: 'VALIDATION_FAILED', message: '후보를 확인한다.' }),
        )
        .mockResolvedValue(undefined),
    })
    render(<CatalogManagement {...p} />)
    fireEvent.click(screen.getByRole('tab', { name: '출처·수집' }))
    fireEvent.click(screen.getByRole('button', { name: '후보 보기' }))
    const table = await screen.findByRole('table', { name: '가격 후보' })
    fireEvent.click(
      within(table).getByRole('checkbox', { name: 'api:free-model:input_token 선택' }),
    )
    fireEvent.change(screen.getByRole('textbox', { name: '변경 세트 메모(선택)' }), {
      target: { value: ' 9월 갱신 ' },
    })

    // Act
    fireEvent.click(screen.getByRole('button', { name: '선택한 후보 1개로 변경 세트 만들기' }))

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('후보를 확인한다.')
    expect(p.onLoadRun).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000801')
    expect(p.onCreateChangeSet).toHaveBeenCalledWith({
      candidateIds: ['candidate-ok'],
      note: '9월 갱신',
    })
  })

  it('버전 탭에서 철회는 대체 버전과 사유를 확인한 뒤 요청한다', async () => {
    // Arrange
    const p = props()
    render(<CatalogManagement {...p} />)
    fireEvent.click(screen.getByRole('tab', { name: '버전' }))
    const table = screen.getByRole('table', { name: '발행한 가격 버전' })
    expect(within(table).getByText('현재 버전')).toBeVisible()
    fireEvent.click(within(table).getAllByRole('button', { name: '철회' })[1]!)
    const dialog = await screen.findByRole('dialog', { name: '가격 버전 철회' })

    // Act
    fireEvent.change(within(dialog).getByRole('textbox', { name: '철회 사유' }), {
      target: { value: '잘못된 단가' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: '철회하기' }))

    // Assert
    await waitFor(() =>
      expect(p.onWithdraw).toHaveBeenCalledWith({
        releaseId: 'pub-20260930-abc',
        replacementReleaseId: '2026-06-workbook',
        reason: '잘못된 단가',
      }),
    )
    expect(await screen.findByText('2026년 9월 갱신 버전을 철회했다.')).toBeVisible()
  })

  it('가격 게시 역할이 없으면 철회 버튼을 표시하지 않고, 조직 계약은 버전 목록 대신 안내를 표시한다', () => {
    // Arrange
    const view = render(<CatalogManagement {...props({ canPublish: false })} />)
    fireEvent.click(screen.getByRole('tab', { name: '버전' }))
    expect(screen.queryByRole('button', { name: '철회' })).not.toBeInTheDocument()

    // Act
    view.rerender(<CatalogManagement {...props({ releases: null })} />)

    // Assert
    expect(
      screen.getByText('조직 계약 단가의 버전 목록은 변경 세트의 발행 결과에서 확인한다.'),
    ).toBeVisible()
  })

  it('탭은 화살표 키로 이동하고, 관리 대상을 바꾸면 범위 변경을 알린다', () => {
    // Arrange
    const p = props({
      scopes: [
        { id: 'public', label: '공개 가격' },
        { id: 'org-1', label: '가 조직 계약 단가' },
      ],
    })
    render(<CatalogManagement {...p} />)
    const first = screen.getByRole('tab', { name: '변경 세트' })
    first.focus()

    // Act
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    fireEvent.change(screen.getByRole('combobox', { name: '관리 대상' }), {
      target: { value: 'org-1' },
    })

    // Assert
    expect(screen.getByRole('tab', { name: '변경 후보' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: '변경 후보' })).toHaveFocus()
    expect(p.onScopeChange).toHaveBeenCalledWith('org-1')
  })
})
