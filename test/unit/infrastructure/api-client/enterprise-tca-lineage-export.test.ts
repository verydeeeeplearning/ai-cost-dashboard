import { describe, expect, it, vi } from 'vitest'
import { EnterpriseTcaLineageApiClient } from '@/infrastructure/api-client/enterprise-tca-lineage-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import {
  lineageView,
  lineageLedger,
  lineageRestricted,
} from '../../../support/enterprise-ui-lineage'
const scope = { organizationId: lineageView.organizationId, dataMode: lineageView.dataMode }
const previous = { view: lineageView, ledger: lineageLedger, allocation: null }
const file = {
  fileName: 'fixed.csv',
  mimeType: 'text/csv; charset=utf-8',
  content: 'runId,fingerprint\r\n' + lineageView.runId + ',' + lineageView.fingerprint + '\r\n',
}
function setup() {
  const download = vi.fn().mockResolvedValue(file)
  const client = new EnterpriseTcaLineageApiClient(
    new PlatformApiClient({ getToken: async () => 'synthetic' }),
    download,
  )
  const read = vi.spyOn(client, 'read').mockResolvedValue(previous)
  return { client, download, read }
}
describe('TC 현재 projection과 실제 다운로드 packet 연결', () => {
  it('동일 고정지문 full을 요청하고 file 뒤 현재 projection도 확인한다', async () => {
    const { client, download, read } = setup()
    const v = await client.exportCsv(scope, previous, 'full')
    expect(download).toHaveBeenCalledWith(
      expect.stringContaining(`/tca-evaluations/${lineageView.runId}/export`),
      { dataMode: 'demo', expectedFingerprint: lineageView.fingerprint, projection: 'full' },
      undefined,
    )
    expect(read).toHaveBeenCalledTimes(2)
    expect(v.file).toEqual(file)
    expect(v.snapshot).toEqual(previous)
  })
  it('full 접근이 이미 회수됐으면 POST를 호출하지 않고 마스킹 snapshot만 반환한다', async () => {
    const { client, download, read } = setup()
    read.mockResolvedValue({ view: lineageRestricted, ledger: null, allocation: null })
    const v = await client.exportCsv(scope, previous, 'full')
    expect(download).not.toHaveBeenCalled()
    expect(v.file).toBeNull()
    expect(v.snapshot.view.document).toBeNull()
  })
  it('CSV를 받은 뒤 현재read 회수는 파일 adoption을 제거한다', async () => {
    const { client, read } = setup()
    read
      .mockResolvedValueOnce(previous)
      .mockResolvedValueOnce({ view: lineageRestricted, ledger: null, allocation: null })
    const v = await client.exportCsv(scope, previous, 'full')
    expect(v.file).toBeNull()
    expect(v.snapshot.view.access).toBe('restricted')
  })
  it('명시 restricted는 제한 projection으로만 요청하며 제한 view를 유지한다', async () => {
    const { client, download, read } = setup()
    read.mockResolvedValue({ view: lineageRestricted, ledger: null, allocation: null })
    const v = await client.exportCsv(scope, previous, 'restricted')
    expect(download.mock.calls[0]?.[1]).toMatchObject({ projection: 'restricted' })
    expect(v.snapshot.view.document).toBeNull()
    expect(v.file).toEqual(file)
  })
  it('지문 불일치/보고권리403/취소는 이전 성공파일로 대체하지 않는다', async () => {
    const { client, download, read } = setup()
    read.mockResolvedValueOnce({
      ...previous,
      view: { ...lineageView, fingerprint: '0'.repeat(64) },
    })
    await expect(client.exportCsv(scope, previous, 'full')).rejects.toThrow(/고정/)
    expect(download).not.toHaveBeenCalled()
    read.mockResolvedValue(previous)
    download.mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN' }))
    await expect(client.exportCsv(scope, previous, 'full')).rejects.toMatchObject({ status: 403 })
    const abort = new AbortController()
    download.mockImplementationOnce(async () => {
      abort.abort()
      return file
    })
    await expect(client.exportCsv(scope, previous, 'full', abort.signal)).rejects.toThrow()
  })
})
