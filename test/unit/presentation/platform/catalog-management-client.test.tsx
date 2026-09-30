import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeSetDetailDto } from '@/application/platform/dtos/catalog-management'
import type { MeDto } from '@/application/platform/dtos/me'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { CatalogManagementClient } from '@/app/settings/data/catalog-management-client'
import { ChangeSetDetailClient } from '@/app/settings/data/change-sets/[changeSetId]/change-set-detail-client'

const mocks = vi.hoisted(() => ({ request: vi.fn(), useAuth: vi.fn(), push: vi.fn() }))
vi.mock('@clerk/nextjs', () => ({ useAuth: mocks.useAuth }))
vi.mock('@/app/platform-services', () => ({ usePlatformApiClient: () => api }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
const api = { request: mocks.request }

const ORG_ID = '00000000-0000-4000-8000-000000000201'
const RUN_ID = '00000000-0000-4000-8000-000000000801'
const me: MeDto = {
  provisioned: true,
  user: {
    id: '00000000-0000-4000-8000-000000000101',
    email: 'owner@example.com',
    displayName: null,
  },
  organizations: [
    {
      id: ORG_ID,
      name: '가 조직',
      kind: 'team',
      roles: ['admin'],
      permissions: ['project.read', 'contract.manage'],
      memberCount: 1,
      joinedAt: '2026-09-01T00:00:00.000Z',
      createdAt: '2026-09-01T00:00:00.000Z',
    },
  ],
  platformRoles: ['price_publisher'],
  pendingInvitationCount: 0,
}
const source = {
  id: '00000000-0000-4000-8000-000000000501',
  kind: 'price',
  scope: { kind: 'public' },
  connectorType: 'manual_upload',
  parserVersion: 'price-file/1',
  enabled: true,
  lastRun: { id: RUN_ID, status: 'completed', recordCount: 1, finishedAt: null },
}
const run = {
  id: RUN_ID,
  sourceId: source.id,
  scope: { kind: 'public' },
  trigger: 'manual_import',
  status: 'completed',
  recordCount: 1,
  lastErrorCode: null,
  createdAt: '2026-09-30T00:00:00.000Z',
  finishedAt: '2026-09-30T00:00:01.000Z',
  candidates: [
    {
      id: '00000000-0000-4000-8000-000000000901',
      logicalKey: 'native_api:gpt-5-4:input_token',
      rowLocation: '행 2',
      state: 'pending',
      issues: [],
      payload: { rate: '2.5', currency: 'USD', unitQuantity: '1000000', dimension: 'input_token' },
      evidenceId: '00000000-0000-4000-8000-000000000701',
    },
  ],
}
const detail: ChangeSetDetailDto = {
  id: '00000000-0000-4000-8000-000000000601',
  scope: { kind: 'public' },
  status: 'draft',
  baseReleaseId: '2026-06-workbook',
  basePublicReleaseId: null,
  inheritedContractReleaseId: null,
  contractPolicy: null,
  note: null,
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
  changes: [],
  currentReleaseId: '2026-06-workbook',
  createdBy: '00000000-0000-4000-8000-000000000101',
  createdAt: '2026-09-30T00:00:00.000Z',
  updatedAt: '2026-09-30T00:00:00.000Z',
}

function listResponses(path: string, options?: { method?: string }) {
  if (path === '/api/me') return me
  if (path.startsWith('/api/catalog/change-sets?'))
    return {
      items: [],
      nextCursor: null,
      currentReleaseId: path.includes('organization') ? null : '2026-06-workbook',
    }
  if (path.startsWith('/api/ingestion/sources?')) return { items: [source] }
  if (path.startsWith('/api/catalog/releases?'))
    return {
      items: [
        {
          releaseId: '2026-06-workbook',
          title: '6월 기준',
          publishedAt: '2026-09-29T00:00:00.000Z',
        },
      ],
      nextCursor: null,
      currentReleaseId: '2026-06-workbook',
    }
  if (path.startsWith('/api/ingestion/runs/')) return run
  if (path.startsWith('/api/benchmarks?'))
    return { releaseId: '2026-06-workbook', items: [], nextCursor: null }
  if (path === '/api/catalog/change-sets' && options?.method === 'POST') return { id: detail.id }
  throw new Error(`예상하지 않은 요청: ${path}`)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true, userId: 'clerk-one' })
})

describe('가격 관리 API 연결', () => {
  it('공개 가격 범위로 목록을 읽고, 선택한 후보로 공개 변경 세트를 만든 뒤 상세로 이동한다', async () => {
    // Arrange
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) =>
      listResponses(path, options),
    )
    render(<CatalogManagementClient />)
    fireEvent.click(await screen.findByRole('tab', { name: '출처·수집' }))
    fireEvent.click(screen.getByRole('button', { name: '후보 보기' }))
    await screen.findByRole('table', { name: '가격 후보' })

    // Act
    fireEvent.click(screen.getByRole('button', { name: '선택한 후보 1개로 변경 세트 만들기' }))

    // Assert
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith(`/settings/data/change-sets/${detail.id}`),
    )
    expect(mocks.request).toHaveBeenCalledWith('/api/catalog/change-sets?scope=public')
    expect(mocks.request).toHaveBeenCalledWith('/api/ingestion/sources?scope=public')
    expect(mocks.request).toHaveBeenCalledWith('/api/benchmarks?limit=200')
    expect(screen.getByRole('tab', { name: '성능' })).toBeVisible()
    expect(mocks.request).toHaveBeenCalledWith(`/api/ingestion/runs/${RUN_ID}`)
    expect(mocks.request).toHaveBeenCalledWith('/api/catalog/change-sets', {
      method: 'POST',
      body: {
        scope: 'public',
        baseReleaseId: '2026-06-workbook',
        changes: [{ kind: 'candidate', candidateId: run.candidates[0]!.id }],
      },
    })
  })

  it('가격 파일을 입력하면 입력 결과의 실행 ID로 후보가 포함된 실행 상세를 다시 읽는다', async () => {
    // Arrange
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) =>
      path === '/api/ingestion/imports'
        ? { runId: RUN_ID, evidenceId: 'e', duplicate: false, status: 'completed' }
        : listResponses(path, options),
    )
    render(<CatalogManagementClient />)
    fireEvent.click(await screen.findByRole('tab', { name: '변경 후보' }))

    // Act
    fireEvent.change(screen.getByLabelText('가격 파일(CSV 또는 JSON, 2MiB·5,000행 이하)'), {
      target: { files: [new File(['a,b'], 'prices.csv', { type: 'text/csv' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: '파일 입력' }))

    // Assert
    expect(await screen.findByRole('table', { name: '가격 후보' })).toBeVisible()
    expect(mocks.request).toHaveBeenCalledWith('/api/ingestion/imports', {
      method: 'POST',
      body: { sourceId: source.id, format: 'csv', fileName: 'prices.csv', content: 'a,b' },
    })
    expect(mocks.request).toHaveBeenCalledWith(`/api/ingestion/runs/${RUN_ID}`)
  })

  it('수집 실행과 재개는 I2·I5를 요청하고, 결과를 받으면 출처 목록을 다시 읽는다', async () => {
    // Arrange
    const PARTIAL_RUN = '00000000-0000-4000-8000-000000000802'
    const collected = {
      ...source,
      id: '00000000-0000-4000-8000-000000000502',
      connectorType: 'azure-retail-prices',
      collectable: true,
      lastRun: {
        id: PARTIAL_RUN,
        status: 'partial',
        pageCount: 2,
        recordCount: 200,
        heldCount: 0,
        lastErrorCode: 'TIME_BUDGET_EXCEEDED',
        resumable: true,
        finishedAt: null,
      },
    }
    const result = {
      runId: PARTIAL_RUN,
      sourceId: collected.id,
      status: 'completed',
      pageCount: 3,
      recordCount: 300,
      lastErrorCode: null,
    }
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path.startsWith('/api/ingestion/sources?')) return { items: [collected] }
      if (path === '/api/ingestion/runs' || path.endsWith('/resume')) return result
      return listResponses(path, options)
    })
    render(<CatalogManagementClient />)
    fireEvent.click(await screen.findByRole('tab', { name: '출처·수집' }))
    const sourceCalls = () =>
      mocks.request.mock.calls.filter(([path]) => String(path).startsWith('/api/ingestion/sources'))
        .length

    // Act
    fireEvent.click(screen.getByRole('button', { name: '재개' }))
    await screen.findByRole('status')
    fireEvent.click(screen.getByRole('button', { name: '수집 실행' }))

    // Assert
    await waitFor(() => expect(sourceCalls()).toBe(3))
    expect(mocks.request).toHaveBeenCalledWith(`/api/ingestion/runs/${PARTIAL_RUN}/resume`, {
      method: 'POST',
      body: {},
    })
    expect(mocks.request).toHaveBeenCalledWith('/api/ingestion/runs', {
      method: 'POST',
      body: { sourceId: collected.id },
    })
  })

  it('조직 계약 단가를 선택하면 조직 범위로 읽고, 계약이 없으면 공개 현재 버전을 기반으로 만든다', async () => {
    // Arrange
    mocks.request.mockImplementation(async (path: string, options?: { method?: string }) =>
      listResponses(path, options),
    )
    render(<CatalogManagementClient />)

    // Act
    fireEvent.change(await screen.findByRole('combobox', { name: '관리 대상' }), {
      target: { value: ORG_ID },
    })

    // Assert
    await waitFor(() =>
      expect(mocks.request).toHaveBeenCalledWith(
        `/api/catalog/change-sets?scope=organization&organizationId=${ORG_ID}`,
      ),
    )
    expect(
      within(await screen.findByLabelText('가격 관리 현황')).getByText(
        '계약 버전 없음, 공개 가격 적용',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('tab', { name: '성능' })).toBeNull()
  })

  it('가격 게시 역할과 계약 관리 권한이 없으면 목록을 요청하지 않고 필요한 권한을 안내한다', async () => {
    // Arrange
    mocks.request.mockResolvedValue({ ...me, platformRoles: [], organizations: [] })

    // Act
    render(<CatalogManagementClient />)

    // Assert
    expect(
      await screen.findByText(
        '가격 관리는 가격 게시 역할 또는 현재 조직의 계약 관리 권한이 있는 사용자만 사용할 수 있다.',
      ),
    ).toBeVisible()
    expect(mocks.request).toHaveBeenCalledTimes(1)
  })

  it('검증 요청의 응답을 받지 못해 다시 시도하면, 같은 멱등 키를 사용한다', async () => {
    // Arrange
    let attempts = 0
    mocks.request.mockImplementation(async (path: string) => {
      if (path === '/api/me') return me
      if (path.endsWith('/validate')) {
        attempts += 1
        if (attempts === 1)
          throw new PlatformApiError(503, {
            code: 'STORAGE_UNAVAILABLE',
            message: '잠시 뒤 다시 시도한다.',
          })
        return detail
      }
      return detail
    })
    render(<ChangeSetDetailClient changeSetId={detail.id} />)
    const validate = await screen.findByRole('button', { name: '검증 실행' })

    // Act
    fireEvent.click(validate)
    expect(await screen.findByRole('alert')).toHaveTextContent('잠시 뒤 다시 시도한다.')
    fireEvent.click(screen.getByRole('button', { name: '검증 실행' }))

    // Assert
    await screen.findByText('검증을 완료했다.')
    const keys = mocks.request.mock.calls
      .filter(([path]) => String(path).endsWith('/validate'))
      .map(([, options]) => (options as { idempotencyKey: string }).idempotencyKey)
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
    expect(mocks.request).toHaveBeenCalledWith(`/api/catalog/change-sets/${detail.id}/validate`, {
      method: 'POST',
      body: { expectedRevisionId: detail.revision.id },
      idempotencyKey: keys[0],
    })
  })
})
