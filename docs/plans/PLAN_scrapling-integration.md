# HTML 가격표 수집의 Scrapling 전환 계획

**Status**: 2026-10-03 사용자 승인으로 main push·Production READY·공개 응답과 Python 인증 차단을 확인했다. 실제 인증 수집·발행 확인은 남아 있다.
**Started**: 2026-10-03
**Last Updated**: 2026-10-03

## 요청과 범위

2026-10-03 사용자가 웹 스크래핑에 [Scrapling](https://github.com/D4Vinci/Scrapling)을 사용하도록 요청했고, 기존 HTML 가격표 수집도 전환하도록 선택했다. 이 계획은 2D 단계 7의 후속 하위 작업 7-6~7-8이다. API, JSON, ZIP/CSV, Markdown 파일 수집과 기존 발행 자료는 유지한다.

전환 대상은 CoreWeave, Nebius, Crusoe, DigitalOcean, Hyperstack, Hot Aisle, RunPod, Google Cloud의 HTML 가격표 수집기 8개다. 원문 수집은 Python Scrapling의 정적 Fetcher가 수행하고, 공급업체별 가격 해석과 단위 검증은 기존 TypeScript 커넥터를 재사용한다. 구조 변경 시 유사 요소를 자동 선택하는 기능은 가격 오인 위험이 있으므로 사용하지 않는다.

## 구현 결정

1. Vercel이 지원하는 루트 `api/internal/scraping.py`의 Python 함수를 사용한다. Next.js 함수 안에서 Python 하위 프로세스를 실행하지 않는다. 별도 유료 서비스나 브라우저 설치는 필요하지 않다.
2. HTML 출처의 URL과 최대 원문 크기는 JSON 등록부 1개에서 관리한다. Python과 TypeScript가 같은 등록부를 사용하며, Python 요청은 URL 대신 출처 키만 받는다.
3. Python 함수는 기존 `CRON_SECRET`으로 서버 호출을 인증한다. 인증 정보는 외부 공급업체로 전달하지 않는다. 운영은 Production 도메인의 내부 경로를 사용하고, 로컬은 `SCRAPLING_SERVICE_URL`로 실행 중인 함수를 지정한다.
4. 공급업체 호출은 공인 주소 확인, 리다이렉트 차단, 15초 제한, 재시도 없음, 출처별 5MiB/8MiB 제한을 적용한다. Next.js의 기존 20초 요청 제한과 원문 검증도 유지한다.
5. Python 응답은 원문 바이트와 허용한 공급업체 헤더만 반환한다. 따라서 기존 원문 근거와 가격 파서의 입력 형식은 같고, 과거 발행·스냅숏은 변경하지 않는다.
6. Python 함수나 인증 설정이 없으면 수집을 오류로 기록한다. 기존 HTML fetch로 자동 대체하지 않는다. API 출처는 기존 HTTP/SDK 경로를 사용한다.
7. main·작업 브랜치 push, 운영 수집·발행, 환경 변수·연동 설정 변경은 AGENTS의 별도 승인 규칙을 따른다.

## 하위 작업과 검증

### 7-6 Python Scrapling 함수와 공통 등록부

- [x] RED: 인증 누락·실패, 알 수 없는 출처, 사설 주소, 리다이렉트, 원문 크기 초과, 원문 보존의 실패 시험을 작성하고 실패를 확인한다.
- [x] GREEN: 버전을 고정한 의존성, 공통 출처 등록부, 인증한 Python 함수와 로컬 실행 경로를 추가한다.
- [x] REFACTOR: 비밀 값·내부 오류를 응답과 로그에서 제외하고 Python 형식을 정리한다. 실제 고정 HTTP와 TypeScript 파서 연결은 7-7에서 함께 검증한다.
- [x] 시험 결과와 Notes를 기록하고 지정 작업 브랜치에 커밋한다.

### 7-7 기존 HTML 수집기 8개 연결

- [x] RED: 등록부의 기본 HTML 경로가 Scrapling을 호출하고, JSON/API 경로가 기존 요청을 사용하는 실패 시험을 작성하고 실패를 확인한다.
- [x] GREEN: 서버 전용 Scrapling HTTP 어댑터를 등록부에 연결하고, 고정 원문을 기존 공급업체 파서로 전달한다.
- [x] REFACTOR: 출처 URL과 크기 설정을 공통 등록부로 통합하고, 취소·설정 오류·헤더·원문 계약을 확인한다.
- [x] HTML 8개 출처의 기존 가격 추출 시험과 HTTP 클라이언트 회귀를 통과하고 지정 작업 브랜치에 커밋한다.

### 7-8 품질 검사와 운영 검토

- [x] Python 시험과 공통 품질 명령 11개를 실행하고 결과를 기록한다.
- [x] 로컬 HTTP 요청부터 Scrapling과 기존 가격 파서까지 실제 연결을 검증한다.
- [x] Python 빌드 구성·의존성 크기와 실행 절차를 검토하고, 운영 반영의 미확인 항목을 기록한다.
- [x] AGENTS, 2D 계획, HANDOVER의 선택 기술과 다음 시작점을 갱신하고 지정 작업 브랜치에 커밋한다.
- [ ] 사용자 승인 후 운영 배포·수집을 확인한다. 승인 전에는 단계 전체 완료로 표시하지 않는다.

## Notes & Learnings

- 2026-10-03: 공식 Scrapling 저장소·PyPI와 Vercel의 Python/JavaScript 공존 문서를 확인했다. Scrapling 0.4.15와 Python 3.10 이상을 사용한다. 정적 Fetcher만 필요하므로 `scrapling install`로 브라우저를 설치하지 않는다. 운영 예약과 활성 출처 설정은 이번 로컬 구현에서 변경하지 않는다.
- 2026-10-03, 7-6: Python 함수가 없는 상태에서 시험의 실패를 확인했다. 구현 후 인증·고정 출처·공인 주소·원문·리다이렉트·크기·오류 비공개의 시험 8개를 통과했다. 설치 환경은 저장소에 포함하지 않는 `.data/scrapling-venv`이고, Python 함수의 30초 제한과 원문 등록부를 Vercel 빌드 구성에 추가했다. 운영 배포와 실제 공급업체 호출은 실행하지 않았다.
- 2026-10-03, 7-7: 어댑터가 없는 상태의 실패를 확인했고, 구현 후 수집 회귀 18개 파일·216개 시험과 Python 9개 시험을 통과했다. 로컬 HTTP 함수에서 실제 Scrapling Fetcher가 HTML 원문 8개를 조회했고, 기존 TypeScript 파서의 행·제외 항목·원문 바이트가 모두 같았다. 내부 인증은 공급업체로 전달되지 않았다. Python 응답은 gzip으로 전송하고 Next.js fetch가 해제한 원문을 검증한다. Linux 의존성은 344,956,442바이트로 확인했고, 브라우저 바이너리는 설치하지 않았다.
- 2026-10-03, 7-7: Python 설치 파일이 로컬 `.data`에 생성되어 초기 전체 lint가 외부 패키지 JavaScript까지 검사했다. 따라서 기존 Git 무시 범위와 같은 `.data`를 lint·format 제외 목록에 추가했다. 최소 의존성만 설치하는 별도 조사에서는 Scrapling 정적 Fetcher도 Playwright Python 모듈을 가져오는 것을 확인했으므로, 공식 `fetchers` 의존성을 유지한다. 이는 제품 실패 시험과 구분한다.
- 2026-10-03, 7-8: 실제 HTTP의 인증 없는 빈 POST가 400을 반환하는 실패 시험을 확인했다. 본문 검증 전에 공통 인증 검사를 적용해 401로 보완했고, Python 시험 10개와 실제 Scrapling의 고정 HTTP 8개 출처 대조를 통과했다. `pnpm test:scraping`은 Python UTF-8 출력을 지정하며 Ruff 형식·정적 검사도 통과했다.
- 2026-10-03, 7-8: 공통 품질 명령 11개가 모두 통과했다. 커버리지 시험은 500개 파일·5,205개이며 문장 92.70%·분기 86.44%·함수 92.46%·줄 94.02%다. 일반 E2E 251개와 플랫폼 E2E 46개가 통과했고, 일반 E2E의 기존 고정 HTTP 2개는 기존 실행 조건대로 제외했다. Next.js 빌드·정적 화면 10개·클라이언트 비밀 검사·DB 드리프트·계층 검사를 통과했다. `pnpm audit --prod`와 Linux Python 의존성 22개의 pip-audit에서 알려진 취약점이 없었다. 명령별 증거는 `.data/scrapling-{typecheck,lint,format,arch,db-check,coverage,e2e,platform-e2e,static,build,audit,python,python-audit}.log`에 보존한다.
- 2026-10-03, 7-8: [운영 절차](../operations/scrapling-ingestion.md)에 로컬 실행·Vercel Python 구성·인증·크기·복구·운영 확인 5개를 기록했다. main·작업 브랜치 push, Vercel 설정 변경, 운영 공급업체 조회·수집·발행은 실행하지 않았다. 구현 커밋은 지정 브랜치의 7-6 `36b2a2e`, 7-7 `51d8add`이며, 운영 반영과 실제 수집을 확인하기 전에는 단계 전체 완료로 표시하지 않는다.
- 2026-10-03 main 반영 승인: 사용자가 'main에 push해줘'로 운영 반영을 승인했다. 원격 main의 가격 표시·로그인·아이콘 보완 `de8e26a`를 충돌 없이 통합하고, 공통 품질 명령 11개와 Python 시험 10개를 다시 통과했다. 일반 E2E 252개와 플랫폼 E2E 46개이며 일반 E2E의 기존 고정 HTTP 3개는 실행 조건대로 제외했다. 커버리지는 문장 92.68%·분기 86.36%·함수 92.47%·줄 94.02%다. 원격에서 추가한 시험의 기존 미사용 변수 lint 경고 7개는 오류 0개와 구분한다. 통합 증거는 `.data/scrapling-merge-*.log`에 보존한다. 기존 사용 가이드의 커밋도 보존하며, 작업 브랜치·태그 push와 환경/예약/자료 발행 변경은 이번 main push에 포함하지 않는다.
- 2026-10-03 운영 반영: 통합 코드 `e404658`을 main에 push했고, 배포 `dpl_CAGgq2juia4u7ZWYFxfNKTWYF6XD`의 Production READY(58.676초)를 확인했다. 통합 커버리지 시험은 501개 파일·5,215개다. 공개 HTTP 9개가 200이고, 건강 상태는 database=ok·auth=configured·sin1·e404658이다. 모델 712개와 기존 현재 가격·GPU·환율·Epoch 포인터를 유지했다. Python 함수의 인증 없는 POST는 401·private, no-store이며 배포의 error 로그는 0개다. 저장소는 비공개이고 작업 트리는 깨끗했다.
- 2026-10-03 실제 수집의 미확인: Vercel Production sensitive 변수는 내려받을 때 `[SENSITIVE]` 대체 값을 사용한다. 최초 직접 조회 도구가 이 대체 값을 사용해 401을 받았으며 제품 수집 실패·RED로 처리하지 않는다. 프로젝트의 `.env.local`과 `.env.platform.local`에는 실제 CRON_SECRET이 없으므로, 실제 인증 수집은 통과로 표시하지 않는다. 운영 키·예약·출처·현재 자료·DB를 변경하지 않았다. `.data/scrapling-production-probe.json`과 배포 JSON·오류 로그에 확인 범위를 보존한다. main push 승인은 실행했으며 운영 수집·발행·태그 확인이 남았으므로 단계 전체 완료는 유지하지 않는다.
