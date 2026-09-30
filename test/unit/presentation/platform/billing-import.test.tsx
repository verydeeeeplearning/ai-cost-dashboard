import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BillingMappingListDto } from '@/application/platform/dtos/actuals'
import type {
  BillingConnectionDto,
  BillingImportDetailDto,
  BillingImportSummaryDto,
} from '@/application/platform/dtos/billing'
import {
  OrganizationBilling,
  type OrganizationBillingProps,
} from '@/presentation/components/platform/organization-billing'

const PROJECT_ID = '00000000-0000-4000-8000-000000000401'
const IMPORT_ID = '00000000-0000-4000-8000-00000000b001'
const CURRENT_ID = '00000000-0000-4000-8000-00000000b002'

function importSummary(overrides: Partial<BillingImportSummaryDto> = {}): BillingImportSummaryDto {
  return {
    id: IMPORT_ID,
    provider: 'openai',
    externalAccountId: 'org-acme',
    sourceKind: 'csv',
    recordKind: 'cost',
    costKind: 'reported_cost',
    grain: 'day',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-03',
    fileName: '9월.csv',
    fileHash: 'f'.repeat(64),
    status: 'previewed',
    completeness: 'complete',
    rowCount: 3,
    errorCount: 1,
    validRowCount: 2,
    totals: { costs: [{ component: 'charge', currency: 'USD', amount: '42.5' }], usage: [] },
    createdAt: '2026-10-01T00:00:00.000Z',
    confirmedAt: null,
    rejectedAt: null,
    rejectReason: null,
    ...overrides,
  }
}
const CONNECTION: BillingConnectionDto = {
  id: '00000000-0000-4000-8000-00000000c001',
  alias: 'acme-openai',
  provider: 'openai',
  externalAccountId: 'org-acme',
  allowedDimensions: ['project_id'],
  enabled: true,
  version: 3,
  credentialConfigured: true,
  lastCheckedAt: '2026-09-30T00:00:00.000Z',
  lastSuccessAt: '2026-09-30T00:00:00.000Z',
  lastErrorCode: null,
  createdAt: '2026-09-01T00:00:00.000Z',
}
const MAPPINGS: BillingMappingListDto = {
  version: 1,
  items: [
    {
      id: '00000000-0000-4000-8000-00000000d001',
      provider: 'openai',
      externalAccountId: 'org-acme',
      dimensionType: 'project',
      dimensionId: 'proj_a',
      projectId: PROJECT_ID,
      validFrom: '2026-09-01',
      validUntil: null,
      version: 1,
      createdBy: '00000000-0000-4000-8000-000000000101',
      createdAt: '2026-10-01T00:00:00.000Z',
    },
  ],
  unmapped: [
    {
      provider: 'openai',
      externalAccountId: 'org-acme',
      dimensionType: 'project',
      dimensionId: 'proj_b',
      costs: [{ costKind: 'reported_cost', currency: 'USD', amount: '4' }],
    },
  ],
}
const DETAIL: BillingImportDetailDto = {
  import: importSummary(),
  duplicate: false,
  records: [
    {
      rowNumber: 2,
      sourceRecordId: 'r1',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-02',
      component: 'charge',
      amount: '42.5',
      currency: 'USD',
      quantity: null,
      unit: null,
      externalProjectId: 'proj_a',
      workspaceId: null,
      modelId: null,
      dimension: null,
      issues: [],
      included: true,
    },
    {
      rowNumber: 3,
      sourceRecordId: 'r2',
      periodStart: '2026-09-02',
      periodEnd: '2026-09-03',
      component: 'charge',
      amount: null,
      currency: 'USD',
      quantity: null,
      unit: null,
      externalProjectId: 'proj_a',
      workspaceId: null,
      modelId: null,
      dimension: null,
      issues: [{ field: 'amount', code: 'AMOUNT_INVALID' }],
      included: false,
    },
  ],
  nextCursor: null,
  overlap: { currentImportIds: [], includesComplete: false },
  confirmable: { complete: false, partial: true },
}

function renderTab(overrides: Partial<OrganizationBillingProps> = {}) {
  const handlers = {
    onUpload: vi.fn(async () => undefined),
    onOpenImport: vi.fn(async () => undefined),
    onCloseImport: vi.fn(),
    onConfirm: vi.fn(async () => undefined),
    onReject: vi.fn(async () => undefined),
    onSync: vi.fn(async () => undefined),
    onMap: vi.fn(async () => undefined),
  }
  render(
    <OrganizationBilling
      connections={{ items: [CONNECTION], liveSyncAllowed: true }}
      imports={[importSummary()]}
      mappings={MAPPINGS}
      projects={[{ id: PROJECT_ID, name: '도입 검토' }]}
      detail={null}
      today="2026-10-01"
      {...handlers}
      {...overrides}
    />,
  )
  return handlers
}

describe('조직 설정의 실적 자료 탭(2C 7-9, Test 7.25)', () => {
  it('청구 연결은 공급업체·계정·수집 범위·마지막 성공을 표시하고, 키 입력란 없이 기간을 정해 수집한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onSync } = renderTab()

    // Act
    const table = screen.getByRole('table', { name: '청구 연결' })
    await user.type(screen.getByLabelText('수집 시작일'), '2026-09-01')
    await user.type(screen.getByLabelText('수집 종료일(제외)'), '2026-10-01')
    await user.click(screen.getByRole('button', { name: '비용 수집' }))

    // Assert
    expect(
      within(table).getByRole('row', { name: /OpenAI.*org-acme.*project_id/ }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/키/)).not.toBeInTheDocument()
    expect(onSync).toHaveBeenCalledWith({
      connectionId: CONNECTION.id,
      expectedVersion: 3,
      start: '2026-09-01',
      end: '2026-10-01',
      recordKind: 'cost',
    })
  })

  it('연결이 없으면 운영자 설정 안내를 표시하고, 미리보기 배포에서는 수집 버튼을 사용할 수 없는 이유를 표시한다', () => {
    // Act
    renderTab({ connections: { items: [], liveSyncAllowed: false } })

    // Assert
    expect(
      screen.getByText(/운영자가 서버에 관리자 키를 등록해야 연결할 수 있다/),
    ).toBeInTheDocument()
    expect(screen.getByText(/이 배포에서는 공급업체 API 수집을 하지 않는다/)).toBeInTheDocument()
  })

  it('CSV 파일을 공급업체와 함께 올려 미리보기 배치를 만들고, 배치 목록은 상태·기간·합계를 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onUpload, onOpenImport } = renderTab({
      imports: [
        importSummary(),
        importSummary({
          id: CURRENT_ID,
          status: 'confirmed',
          errorCount: 0,
          fileName: '8월.csv',
          confirmedAt: '2026-09-02T00:00:00.000Z',
        }),
      ],
    })
    const file = new File(['external_account_id,period_start\n'], '청구.csv', { type: 'text/csv' })

    // Act
    await user.clear(screen.getByLabelText('공급업체'))
    await user.type(screen.getByLabelText('공급업체'), 'anthropic')
    await user.upload(screen.getByLabelText('실적 CSV 파일'), file)
    await user.click(screen.getByRole('button', { name: '미리보기 만들기' }))
    const table = screen.getByRole('table', { name: '실적 배치' })
    await user.click(within(table).getAllByRole('button', { name: '상세' })[0]!)

    // Assert
    expect(onUpload).toHaveBeenCalledWith({
      provider: 'anthropic',
      fileName: '청구.csv',
      content: 'external_account_id,period_start\n',
    })
    expect(
      within(table).getByRole('row', { name: /9월\.csv.*미리보기.*오류 1행/ }),
    ).toBeInTheDocument()
    expect(within(table).getByRole('row', { name: /8월\.csv.*확정/ })).toBeInTheDocument()
    expect(within(table).getAllByText(/사용 요금 USD 42\.5/).length).toBe(2)
    expect(onOpenImport).toHaveBeenCalledWith(IMPORT_ID)
  })

  it('배치 상세는 행 문제를 표시하고, 오류가 있으면 전체 확정 대신 정상 행만 확정하며, 반려에는 사유가 필요하다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onConfirm, onReject } = renderTab({ detail: DETAIL })

    // Act
    const drawer = screen.getByRole('dialog', { name: /실적 배치 상세/ })
    const rows = within(drawer).getByRole('table', { name: '배치 행' })
    expect(within(drawer).getByRole('button', { name: '전체 확정' })).toBeDisabled()
    await user.click(within(drawer).getByRole('button', { name: '정상 행만 확정' }))
    await user.click(within(drawer).getByRole('button', { name: '반려' }))
    expect(within(drawer).getByRole('alert')).toHaveTextContent('반려 사유를 입력한다')
    await user.type(within(drawer).getByLabelText('반려 사유'), '다른 계정의 파일')
    await user.click(within(drawer).getByRole('button', { name: '반려' }))

    // Assert
    expect(within(rows).getByRole('row', { name: /3.*금액 형식 오류/ })).toBeInTheDocument()
    expect(
      within(drawer).getByText(/오류가 있는 행이 있어 전체 확정을 할 수 없다/),
    ).toBeInTheDocument()
    expect(onConfirm).toHaveBeenCalledWith({ importId: IMPORT_ID, mode: 'partial', replace: false })
    expect(onReject).toHaveBeenCalledWith(IMPORT_ID, '다른 계정의 파일')
  })

  it('현재 실적과 기간이 겹치면 대체할 배치 ID를 표시하고, 대체를 선택해야 확정한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onConfirm } = renderTab({
      detail: {
        ...DETAIL,
        import: importSummary({ errorCount: 0 }),
        overlap: { currentImportIds: [CURRENT_ID], includesComplete: true },
        confirmable: { complete: true, partial: false },
      },
    })

    // Act
    const drawer = screen.getByRole('dialog', { name: /실적 배치 상세/ })
    const confirm = within(drawer).getByRole('button', { name: '전체 확정' })
    expect(confirm).toBeDisabled()
    await user.click(
      within(drawer).getByRole('checkbox', { name: /현재 실적을 이 배치로 대체한다/ }),
    )
    await user.click(confirm)

    // Assert
    expect(within(drawer).getByText(CURRENT_ID)).toBeInTheDocument()
    expect(onConfirm).toHaveBeenCalledWith({ importId: IMPORT_ID, mode: 'complete', replace: true })
  })

  it('미배분 외부 차원을 정확한 프로젝트와 적용 시작일로 매핑하고, 기존 매핑은 프로젝트 이름과 적용 기간을 표시한다', async () => {
    // Arrange
    const user = userEvent.setup()
    const { onMap } = renderTab()

    // Act
    const unmapped = screen.getByRole('table', { name: '미배분 외부 차원' })
    const row = within(unmapped).getByRole('row', { name: /proj_b/ })
    await user.selectOptions(within(row).getByLabelText('proj_b 프로젝트'), PROJECT_ID)
    await user.type(within(row).getByLabelText('proj_b 적용 시작일'), '2026-09-01')
    await user.click(within(row).getByRole('button', { name: '매핑' }))

    // Assert
    expect(within(row).getByText('공급업체 보고 비용 USD 4')).toBeInTheDocument()
    expect(onMap).toHaveBeenCalledWith({
      expectedMappingVersion: 1,
      provider: 'openai',
      externalAccountId: 'org-acme',
      dimensionType: 'project',
      dimensionId: 'proj_b',
      projectId: PROJECT_ID,
      validFrom: '2026-09-01',
    })
    const mapped = screen.getByRole('table', { name: '프로젝트 매핑' })
    expect(
      within(mapped).getByRole('row', { name: /proj_a.*도입 검토.*2026-09-01부터/ }),
    ).toBeInTheDocument()
  })
})
