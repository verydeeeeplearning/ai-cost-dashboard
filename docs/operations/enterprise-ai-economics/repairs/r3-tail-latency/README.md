# R3 · G04 동일 행 p99 지연 leaf

R3 독립 도메인 모듈은 같은 원시 행의 p99 TTFT·ITL을 명시 한도와 비교한다. 두 항목이 충족하면 satisfied, 하나라도 알려진 위반이면 violated, 위반 없이 p99가 누락되면 undetermined다. 항목별 사유와 원시 행 ID·해시·필드·측정 원문·단위·한도를 보존한다.

기준선은 3c55713a560abedcb07bf68b6373f31d960680a2이며 전용 branch는 codex/windows-enterprise-tail-latency다.

## 구현과 증거

- 신규 도메인: src/domain/goodput/tail-latency.ts
- 신규 owning 시험: test/unit/domain/goodput/tail-latency.test.ts
- 실제 저장된 공개 고정 자료 시험: test/integration/infrastructure/tail-latency-public-fixed.test.ts
- 합성 fixture: test/support/goodput/tail-latency.ts
- 소비 계약: [consumer-contract.md](consumer-contract.md)
- 실제 자료 필드 조사: [public-fixed-field-audit.json](public-fixed-field-audit.json)
- 기준별 상태: [criterion-evidence.json](criterion-evidence.json)
- 원시 실행 근거: evidence 디렉터리의 Vitest JSON과 품질 로그

초기 RED는 53개 중 51개 실패다. 원시 필드의 단위 접미사에 대한 추가 RED를 별도 보존한다. 최종 owning 시험 60개와 관련 회귀 33개가 통과했다. 타입 검사, 소유 TypeScript ESLint(경고 0), 소유 파일 형식 검사, 아키텍처 검사, 로컬 Graft map을 함께 보존한다. evidence의 원시 JSON·로그는 formatter로 다시 쓰지 않는다.

## 공개 자료와 합성 자료의 구분

기존 공개 원시 fixture는 MiniMax-M3 44행이며 행 ID·실행 URL·실험 조건·지표를 포함한다. 측정 지표에는 mean_ttft와 median_tpot가 있지만 p99 TTFT·ITL은 없다. 44행 모두 실제 보존된 값을 사용해 누락으로 판정했다. 평균 TTFT나 중앙 TPOT를 p99로 이름만 바꾸지 않았다.

배포 번들 inferencex-2026-09-29는 곡선 271개·측정점 2,206개와 공개 API 요청·조회일·내용 해시를 포함한다. 곡선의 평균 응답 속도·처리량을 p99 원시 행으로 취급하지 않았다. 원시 fixture의 별도 수집 시각은 파일에 없으므로 번들의 조회일을 그 fixture의 수집 시각으로 주장하지 않는다. 파일 바이트 해시와 번들의 정규화 내용 해시는 서로 다른 값이다.

충족·위반·동일 행 반례·정밀 경계의 양의 p99는 명시적 합성 fixture다. 실제 공개 p99 양성 사례, 최신 공개 자료 재수집, 실제 고객 검증은 이번 실행 근거에 없다.

## 남은 통합 의존성

G04 전체는 PARTIAL이다. 저장소의 기존 수집기, BenchmarkRow, 공통 계산과 API는 수정하지 않았다. 통합 담당은 원시 p99·단위·동일 행 ID/해시·실험 조건을 보존하는 어댑터를 연결해야 한다. 확인된 공개 원시 p99 자료를 확보한 뒤 공개 충족·위반을 추가 검증해야 한다. 기술 지연 판정을 공동 품질 통과율이나 업무 E2E·실현 ROI로 확대하지 않는다.

기존 V3/V4 보고서와 공식 진행 CSV를 수정하지 않았다. 고객 연결·운영 DB·외부 수집·배포·push를 실행하지 않았다.
