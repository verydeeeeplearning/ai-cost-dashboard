// 공개 상태 API의 접근과 필드를 확인합니다. 원문 사건 본문과 운영 자료는 저장하지 않습니다.
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const targets = [
  'https://www.githubstatus.com/api/v2/summary.json',
  'https://www.githubstatus.com/api/v2/incidents.json',
]
const limit = 2 * 1024 * 1024
const results = []
for (const url of targets) {
  const result = { url, checkedAtUtc: new Date().toISOString(), authenticated: false }
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json' },
    })
    result.status = response.status
    result.contentType = response.headers.get('content-type')
    const reader = response.body.getReader()
    const chunks = []
    let bytes = 0
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.length
      if (bytes > limit) {
        await reader.cancel()
        throw new Error('Response exceeds the 2 MiB research limit')
      }
      chunks.push(chunk.value)
    }
    const body = Buffer.concat(chunks)
    result.bytes = body.length
    result.sha256 = createHash('sha256').update(body).digest('hex')
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = JSON.parse(body.toString('utf8'))
    result.rootFields = Object.keys(data)
    result.pageUpdatedAt = data.page?.updated_at ?? null
    result.componentCount = data.components?.length ?? null
    result.incidentCount = data.incidents?.length ?? null
    result.incidentFields = data.incidents?.[0] ? Object.keys(data.incidents[0]) : []
    result.limitations = [
      'Current response only; not full incident history or tenant availability.',
    ]
  } catch (error) {
    result.error = error.message
  }
  results.push(result)
}

const report = {
  researchDateKst: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()),
  purpose: 'Public source access and schema observation; not production ingestion.',
  rawBodySaved: false,
  results,
}
// 재실행은 기존 관찰 파일을 덮어쓰지 않고 별도 파일로 남깁니다.
const stamp = new Date().toISOString().replaceAll(':', '-')
await writeFile(
  new URL(`./status-probes-${stamp}.json`, import.meta.url),
  JSON.stringify(report, null, 2) + '\n',
  { flag: 'wx' },
)
console.log(
  JSON.stringify(
    results.map(({ url, status, componentCount, incidentCount, error }) => ({
      url,
      status,
      componentCount,
      incidentCount,
      error,
    })),
  ),
)
