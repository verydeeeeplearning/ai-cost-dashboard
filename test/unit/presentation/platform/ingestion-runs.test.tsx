import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type {
  IngestionRunDetailDto,
  IngestionSourceDto,
} from '@/application/platform/dtos/catalog-management'
import type { IngestionRunDto } from '@/application/platform/dtos/ingestion-run'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import {
  CatalogManagement,
  type CatalogManagementProps,
} from '@/presentation/components/platform/catalog-management'

const OPENROUTER = '00000000-0000-4000-8000-000000000511'
const AZURE = '00000000-0000-4000-8000-000000000512'
const ANTHROPIC = '00000000-0000-4000-8000-000000000513'
const UPLOAD = '00000000-0000-4000-8000-000000000514'
const PARTIAL_RUN = '00000000-0000-4000-8000-000000000812'

const base = {
  kind: 'price',
  scope: { kind: 'public' },
  enabled: true,
  autoPublish: false,
} as const
const completed: IngestionSourceDto = {
  ...base,
  id: OPENROUTER,
  connectorType: 'openrouter-models',
  parserVersion: 'openrouter-models/1',
  collectable: true,
  lastRun: {
    id: '00000000-0000-4000-8000-000000000811',
    status: 'completed',
    pageCount: 1,
    recordCount: 120,
    heldCount: 3,
    lastErrorCode: null,
    resumable: false,
    finishedAt: '2026-09-30T00:10:00.000Z',
  },
}
const partial: IngestionSourceDto = {
  ...base,
  id: AZURE,
  connectorType: 'azure-retail-prices',
  parserVersion: 'azure-retail-prices/1',
  collectable: true,
  lastRun: {
    id: PARTIAL_RUN,
    status: 'partial',
    pageCount: 4,
    recordCount: 400,
    heldCount: 0,
    lastErrorCode: 'TIME_BUDGET_EXCEEDED',
    resumable: true,
    finishedAt: '2026-09-30T00:14:00.000Z',
  },
}
const changed: IngestionSourceDto = {
  ...base,
  id: ANTHROPIC,
  connectorType: 'anthropic-pricing-page',
  parserVersion: 'anthropic-pricing-md/1',
  collectable: true,
  lastRun: {
    id: '00000000-0000-4000-8000-000000000813',
    status: 'failed',
    pageCount: 0,
    recordCount: 0,
    heldCount: 0,
    lastErrorCode: 'SOURCE_STRUCTURE_CHANGED',
    resumable: false,
    finishedAt: '2026-09-30T00:15:00.000Z',
  },
}
const upload: IngestionSourceDto = {
  ...base,
  id: UPLOAD,
  connectorType: 'manual_upload',
  parserVersion: 'price-file/1',
  collectable: false,
  lastRun: null,
}

const resumed: IngestionRunDto = {
  runId: PARTIAL_RUN,
  sourceId: AZURE,
  status: 'completed',
  pageCount: 6,
  recordCount: 610,
  lastErrorCode: null,
}
const detail: IngestionRunDetailDto = {
  id: '00000000-0000-4000-8000-000000000811',
  sourceId: OPENROUTER,
  scope: { kind: 'public' },
  trigger: 'schedule',
  status: 'completed',
  pageCount: 1,
  recordCount: 2,
  lastErrorCode: null,
  createdAt: '2026-09-30T00:00:00.000Z',
  finishedAt: '2026-09-30T00:10:00.000Z',
  candidates: [
    {
      id: 'candidate-ok',
      logicalKey: 'api:gpt-4o:input_token',
      rowLocation: 'data[0].pricing.prompt',
      state: 'pending',
      issues: [],
      payload: { rate: '2.5', currency: 'USD', unitQuantity: '1', dimension: 'input_token' },
      evidenceId: 'evidence-1',
    },
    {
      id: 'candidate-unit',
      logicalKey: 'api:gpt-4o:output_token',
      rowLocation: 'data[0].pricing.completion',
      state: 'pending',
      issues: [{ code: 'SOURCE_UNIT_CHANGED', severity: 'blocking', field: 'unitQuantity' }],
      payload: { rate: '', currency: 'USD', unitQuantity: '1', dimension: 'output_token' },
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
    current: null,
    releases: [],
    changeSets: [],
    sources: [completed, partial, changed, upload],
    benchmarks: null,
    evidenceHref: (id: string) => `/api/catalog/evidence/${id}/file`,
    changeSetHref: (id: string) => `/settings/data/change-sets/${id}`,
    onImport: vi.fn(),
    onLoadRun: vi.fn().mockResolvedValue(detail),
    onStartRun: vi.fn(),
    onResumeRun: vi.fn().mockResolvedValue(resumed),
    onCreateChangeSet: vi.fn(),
    onWithdraw: vi.fn(),
    ...overrides,
  }
}

function sourceRow(name: string): HTMLElement {
  fireEvent.click(screen.getByRole('tab', { name: '출처·수집' }))
  const table = screen.getByRole('table', { name: '출처와 수집 실행' })
  return within(table).getByRole('row', { name: new RegExp(name) })
}

describe('수집 실행 상태 화면', () => {
  it('성능 곡선 후보는 측정점 수, 최대 응답 속도, 측정일을 표시한다', async () => {
    // Arrange
    const curveRun: IngestionRunDetailDto = {
      ...detail,
      candidates: [
        {
          id: 'candidate-curve',
          logicalKey: 'benchmark:["minimaxm3","b200"]',
          rowLocation: 'minimaxm3[0] 외 2행',
          state: 'pending',
          issues: [],
          payload: {
            date: '2026-09-01',
            points: [
              { interactivity: '40', throughput: '1500', concurrency: 64 },
              { interactivity: '100', throughput: '600', concurrency: 8 },
            ],
          },
          evidenceId: 'evidence-2',
        },
      ],
    }
    render(<CatalogManagement {...props({ onLoadRun: vi.fn().mockResolvedValue(curveRun) })} />)

    // Act
    fireEvent.click(
      within(sourceRow('OpenRouter 모델 가격')).getByRole('button', { name: '후보 보기' }),
    )

    // Assert
    const table = await screen.findByRole('table', { name: '가격 후보' })
    const row = within(table).getByRole('row', { name: /minimaxm3/ })
    expect(row).toHaveTextContent('측정점 2개, 최대 응답 속도 100')
    expect(row).toHaveTextContent('2026-09-01')
    expect(within(row).getByRole('checkbox')).toBeEnabled()
  })

  it('완료한 실행은 수집 성공과 보류 후보 수를 구분해 표시하고, 재개 단추를 표시하지 않는다', () => {
    // Arrange
    render(<CatalogManagement {...props()} />)

    // Act
    const row = sourceRow('OpenRouter 모델 가격')

    // Assert
    expect(row).toHaveTextContent('완료')
    expect(row).toHaveTextContent('수집 완료, 보류 후보 3개')
    expect(row).toHaveTextContent('120행')
    expect(within(row).queryByRole('button', { name: '재개' })).toBeNull()
  })

  it('일부 완료한 실행은 저장한 페이지 수와 중단 사유를 표시하고, 마지막 저장 페이지부터 재개한다', async () => {
    // Arrange
    const p = props()
    render(<CatalogManagement {...p} />)
    const row = sourceRow('Azure 소매 가격')
    expect(row).toHaveTextContent('일부 완료')
    expect(row).toHaveTextContent('4페이지까지 저장, 실행 시간 한도에 도달했다')

    // Act
    fireEvent.click(within(row).getByRole('button', { name: '재개' }))

    // Assert
    expect(within(row).getByRole('button', { name: '재개' })).toBeDisabled()
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Azure 소매 가격 재개 결과: 완료, 6페이지, 610행',
    )
    expect(p.onResumeRun).toHaveBeenCalledWith(PARTIAL_RUN)
  })

  it('구조가 바뀌어 실패한 실행은 재개 대신 해석기 확인을 안내한다', () => {
    // Arrange
    render(<CatalogManagement {...props()} />)

    // Act
    const row = sourceRow('Anthropic 가격 문서')

    // Assert
    expect(row).toHaveTextContent('실패')
    expect(row).toHaveTextContent('출처 구조가 바뀌었다. 해석기를 확인해야 한다')
    expect(within(row).queryByRole('button', { name: '재개' })).toBeNull()
  })

  it('수집 실행은 자동 수집 출처에만 표시하고, 이미 진행 중이면 오류를 표시한다', async () => {
    // Arrange
    const p = props({
      onStartRun: vi.fn().mockRejectedValue(
        new PlatformApiError(409, {
          code: 'INGESTION_RUN_IN_PROGRESS',
          message: '같은 수집 실행이 이미 진행 중이다.',
        }),
      ),
    })
    render(<CatalogManagement {...p} />)
    expect(within(sourceRow('파일 입력')).queryByRole('button', { name: '수집 실행' })).toBeNull()

    // Act
    fireEvent.click(
      within(sourceRow('OpenRouter 모델 가격')).getByRole('button', { name: '수집 실행' }),
    )

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('같은 수집 실행이 이미 진행 중이다.')
    expect(p.onStartRun).toHaveBeenCalledWith(OPENROUTER)
  })

  it('실행 상세는 처리한 페이지 수와 단위 변경으로 보류한 후보를 표시한다', async () => {
    // Arrange
    const p = props()
    render(<CatalogManagement {...p} />)

    // Act
    fireEvent.click(
      within(sourceRow('OpenRouter 모델 가격')).getByRole('button', { name: '후보 보기' }),
    )

    // Assert
    const heading = await screen.findByRole('heading', { name: /가격 후보 2개/ })
    expect(heading).toHaveTextContent('가격 후보 2개 (완료, 1페이지, 보류 1개)')
    const table = screen.getByRole('table', { name: '가격 후보' })
    const held = within(table).getByRole('row', { name: /output_token/ })
    expect(held).toHaveTextContent('원문의 가격 단위가 바뀌었다')
    await waitFor(() => expect(within(held).getByRole('checkbox')).toBeDisabled())
  })
})
