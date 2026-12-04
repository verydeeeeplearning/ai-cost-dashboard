'use client'

import { useState } from 'react'
import snapshot from '@/infrastructure/reference-data/model-benchmarks/2026-12-04-public-eci.json'
import styles from '@/presentation/enterprise/public-analysis.module.css'

const pageSize = 25

export function PublicEciComparison() {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const terms = search
    .toLowerCase()
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean)
  const results = snapshot.models.filter((model) => {
    const text = [model.name, model.organization].join(' ').toLowerCase()
    return terms.length === 0 || terms.some((term) => text.includes(term))
  })

  return (
    <section aria-label="공개 성능 지수">
      <p>
        Epoch AI의 종합 성능 지수(ECI)를 높은 점수부터 표시합니다. 신뢰구간은 점수 추정의 불확실성을
        나타냅니다.
      </p>
      <label className={styles.filter}>
        모델·개발사 검색 (쉼표로 여러 이름 비교)
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setLimit(pageSize)
          }}
        />
      </label>
      <p>
        {snapshot.asOf} 기준 · {snapshot.models.length}개 모델 ·{' '}
        <a href={snapshot.sourceUrl}>Epoch AI, Capabilities &amp; benchmarking</a> ·{' '}
        <a href={snapshot.licenseUrl}>CC BY 4.0</a>
      </p>
      <p role="status">
        {results.length
          ? `검색 결과 ${results.length}개 중 ${Math.min(limit, results.length)}개 표시`
          : '일치하는 모델이 없습니다.'}
      </p>
      {results.length > 0 && (
        <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="모델 성능표">
          <table className={styles.eciTable} aria-label="Epoch AI 공개 모델 성능 비교">
            <thead>
              <tr>
                <th scope="col">모델</th>
                <th scope="col">개발사</th>
                <th scope="col" aria-sort="descending">
                  ECI 점수
                </th>
                <th scope="col">신뢰구간</th>
              </tr>
            </thead>
            <tbody>
              {results.slice(0, limit).map((model) => (
                <tr key={model.name}>
                  <th scope="row">{model.name}</th>
                  <td>{model.organization ?? '미확인'}</td>
                  <td>{model.score.toFixed(2)}</td>
                  <td>
                    {model.low !== null && model.high !== null
                      ? `${model.low.toFixed(2)} – ${model.high.toFixed(2)}`
                      : '미제공'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {results.length > limit && (
        <button type="button" onClick={() => setLimit(limit + pageSize)}>
          다음 {Math.min(pageSize, results.length - limit)}개 보기
        </button>
      )}
    </section>
  )
}
