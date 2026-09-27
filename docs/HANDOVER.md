# AI Cost Dashboard 작업 인수인계

**기준 시점**: 2026-09-28(한국 시간). main은 단계 1 커밋(c59c7c5)과 인수인계 문서 커밋을 포함한다. 작업 브랜치에서는 단계 2와 3의 로컬 작업을 진행한다.
**작성 배경**: 사용자가 2B 계획의 남은 작업을 다른 에이전트가 이어받는다고 알렸다. 따라서 현재 상태, 남은 작업, 작업 규칙, 환경 정보, 주의 사항을 문서 1개에 정리한다.
**원본 계획**: [PLAN_phase2b-platform.md](plans/PLAN_phase2b-platform.md). 계획 문서와 인수인계 문서의 내용이 다르면, 계획 문서의 Notes & Learnings를 먼저 확인하고, 두 문서를 함께 수정한다.

## 1. 먼저 읽을 문서

| 순서 | 문서 | 확인할 내용 |
|:---:|------|-------------|
| 1 | `docs/HANDOVER.md` | 현재 상태, 남은 작업, 사용자 확인이 필요한 작업 |
| 2 | `AGENTS.md` | 작업 규칙 요약(TDD, 품질 명령, 문체, 금지 작업) |
| 3 | `docs/plans/PLAN_phase2b-platform.md` | 'Implementation Phases'의 단계 1 잔여 작업과 단계 2 이후 작업, 'Notes & Learnings'의 단계 1 기록 |
| 4 | `docs/operations/platform-runbook.md` | 마이그레이션 규칙, 로컬 DB, 배포 절차, Neon 연동, 운영 확인 방법 |
| 5 | `docs/plans/PLAN_phase2-roadmap.md` | 2A, 2B, 2C의 범위와 의존 관계 |
| 6 | `docs/plans/PLAN_phase2a-wide-dashboard.md` | 완료한 2A의 기록과 2B로 넘긴 항목 |
| 참고 | `AI-Cost-Web-Plan.ko.md`, `AI-Cost-Module-Design.ko.md`, `DESIGN.md` | 서비스 구성안, 모듈 설계서(M01~M08), 화면 디자인 기준 |

## 2. 현재 상태

2차 개발은 2A, 2B, 2C의 3개 계획으로 구성된다. 먼저 2A(넓은 화면 개편과 계산 기능 확장)는 7단계를 모두 마쳤고, 태그는 `phase2a-1`~`phase2a-7`이다. 다음으로 2B(플랫폼)는 7단계 중 단계 1을 main에 반영했고(커밋 c59c7c5, 태그 `phase2b-1`), GitHub CI 첫 실행과 단계 1 Quality Gate가 남아 있다. 사용자의 전체 구현 요청에 따라 단계 2와 3의 로컬 작업을 선행한다. 마지막으로 2C(데이터 연동)는 2B를 마친 뒤 상세 계획서를 작성하고, 사용자 승인을 받아야 한다.

| 2B 단계 | 내용 | 완료 항목 | 예상 시간 |
|:---:|------|:---:|:---:|
| 1 | DB 기반과 배포 구성 | 43/46 | 10~14시간 |
| 2 | 기준정보 DB 저장소와 조회 API | 22/25 | 6~9시간 |
| 3 | 권한 모델, 조직과 초대, 감사 기록, API 공통 처리 | 38/40 | 14~18시간 |
| 4 | Clerk 로그인, 계정과 조직 관리 화면 | 20/50 | 16~22시간 |
| 5 | 프로젝트, 시나리오, 개정본, 계산 실행 | 0/51 | 24~32시간 |
| 6 | 승인 예산, 전망 비교, 실험 시나리오 | 0/24 | 14~18시간 |
| 7 | 공개 링크, 가져오기, 보안과 운영 | 0/38 | 16~22시간 |

완료 항목은 계획 문서의 체크박스 수이고, 예상 시간은 계획 작성 시점의 추정치다. 단계 1은 플랫폼 설정 해석, DB 연결과 오류 분류, 마이그레이션 도구와 배포 절차, PGlite 통합 테스트 도구, 상태 확인 API(`/api/health`), 계층 규칙, `vercel.json`, CI 워크플로를 추가했다. 또한 main 반영 전에 증거, 코드, 문체의 3개 관점으로 재검토했고, 결함은 실패하는 테스트를 먼저 추가한 뒤 수정했다. 반영 직전의 품질 명령은 모두 통과했다(테스트 파일 147개, 테스트 2,146개, 문장 커버리지 98.68%, 분기 커버리지 91.95%, 공개 E2E 184개). 운영 배포에서는 빌드가 운영 DB에 `0000_foundation`을 적용했고(Postgres 18), `/api/health`가 `database: ok`, `region: sin1`, `commit: c59c7c5`를 반환했다.

## 3. 남은 작업과 처리 순서

### 3.1 단계 1의 남은 작업

| 순서 | 작업 | 현재 상태 | 처리 방법 | 필요한 사람 |
|:---:|------|-----------|-----------|-------------|
| 1 | 미리보기 DB 설정 확인(Task 1.35의 N8, 코드 검토 확인 9) | 설정 화면 확인 완료 | Production과 Preview 연결, Preview 브랜치 생성, 배포 전 리소스 확인을 확인했다. Production 브랜치 생성도 선택되어 있고, 사용자는 현재 설정 유지를 결정했다. 실제 미리보기 DB 호스트 분리는 작업 브랜치 push 승인 뒤 확인한다 | 사용자, 에이전트 |
| 2 | 미리보기 배포 보호(Task 1.35의 S12) | 사용자 결정 완료 | 사용자는 운영에 이어 미리보기 공개 유지를 선택했다. Neon의 자동 미리보기 브랜치는 운영 스키마와 데이터를 함께 복사하므로, 실제 사용자 데이터 저장 전에 공개 경로를 다시 검토한다 | 사용자 |
| 3 | Neon 연결 프록시의 오류 코드(코드 검토 확인 7) | 공식 자료 확인 완료 | Neon과 PostgreSQL 18 문서에서 확인한 연결 예외(08), 자원 부족(53), 종료와 재시작(57P01~57P03)은 현재 `errors.ts`에 포함된다. 확인한 자료에서 추가할 Neon 오류 코드는 찾지 못했다 | 에이전트 |
| 4 | CI 첫 실행(Task 1.39)과 Linux 스크롤 막대 E2E(Task 1.40) | Linux 로컬 확인 완료, GitHub CI 차단 | Ubuntu 24.04에서 글꼴 폭 문제를 수정했고, 공개 E2E 184개가 통과했다. GitHub 실행 2건은 결제 문제로 작업이 시작되지 않았으므로, 사용자가 Billing & plans를 확인한 뒤 CI를 다시 실행한다 | 사용자, 에이전트 |
| 5 | 단계 1 Quality Gate | CI 대기 | CI 통과 뒤 Quality Gate 항목과 Progress Tracking을 갱신하고, 단계 1의 Status를 Complete로 변경한다 | 에이전트 |

### 3.2 단계 2 이후의 진행

계획의 단계 2 선행 조건은 단계 1 완료다. 반면 3.1의 4는 사용자 조치를 기다리는 작업이다. 사용자가 2026-09-28에 2B 계획 전체의 구현 완료를 요청해, 단계 2의 로컬 작업을 시작했다. 단계 2를 main에 반영하기 전에는 3.1의 작업을 모두 마쳐야 한다. 각 하위 단계는 계획의 RED, GREEN, REFACTOR 순서로 수행한다. 하위 단계 2-1은 기준정보 스키마와 마이그레이션 0001을, 2-2는 내용 해시와 적재 절차를, 2-3은 DB 조회 저장소와 계산 동일성 테스트를, 2-4는 기준정보 조회 API A2~A4를, 2-5는 로컬 배포 적재를 추가했다. 단계 2의 남은 체크박스 3개는 사용자 확인을 받은 main 반영, 운영 DB 적용, 공통 Quality Gate다.

단계 3의 로컬 작업도 전체 구현 요청에 따라 시작했다. 하위 단계 3-1은 조직 역할 4개, 플랫폼 역할 2개, 권한 6개와 동작별 요구 조건을 도메인에 추가했다. 하위 단계 3-2는 조직 역할 정규화, 마지막 관리자 보호, 초대 상태, 조직 이름, 감사 동작 표를 도메인에 추가했다. 하위 단계 3-3은 플랫폼 오류 코드, 조직 대상 접근 확인, 멱등 명령, 감사 기록과 공통 포트를 추가했다. 하위 단계 3-4는 마이그레이션 0002와 신원·조직·감사·멱등 키 저장소, 트랜잭션 작업 단위를 로컬에서 검증했다. 하위 단계 3-5는 계정 등록, 조직·구성원·초대 유스케이스와 감사 조회를 로컬에서 검증했고, 만료 초대의 재발급 차단 결함을 보완했다. 하위 단계 3-6은 변경 요청의 공통 HTTP 검증과 멱등 재전송 처리를 추가했다. 하위 단계 3-7은 조직 API 14개를 PGlite와 가짜 행위자로 검증했다. 단계 3의 변이 7개도 관련 테스트가 모두 검출했다. 운영 DB 마이그레이이션 0002 적용과 main 반영은 남아 있다.

단계 4-0은 Clerk 설치로 시작하고, 계정 생성과 약관 동의는 사용자가 직접 수행해야 한다. 또한 결정 D10에 따라 도메인을 구매하지 않고, Clerk 개발 인스턴스의 키로 운영 배포를 실행한다(사용자 100명 한도 등 제약을 사용자가 수용했다). 계획의 '사용자가 직접 수행하는 작업' 표가 단계별 사용자 작업과 확인 방법을 정리한다.

사용자의 전체 구현 요청에 따라 4-0을 기다리는 동안 4-1~4-4의 로컬 코드를 선행했다. Clerk 세션을 DB의 사용자, 활성 구성원 자격, 플랫폼 역할에 연결하는 어댑터와 신원 공급자 어댑터를 추가했고, 서버 구성 루트가 설정에 따라 어댑터를 선택한다. 또한 보호 API의 Proxy, 조건부 ClerkProvider, 계정 영역, 정적 경로와 클라이언트 번들 검사, 로그인 화면, API 클라이언트와 첫 로그인 등록 호출을 추가했다. 웹훅은 마이그레이션 0003과 서명·중복 검증, 계정 삭제·변경 처리를 PGlite에서 확인했다. Clerk Marketplace 설치, 환경 변수와 실제 세션, 단계 4의 플랫폼 E2E와 Quality Gate는 아직 확인하지 않았다.

## 4. 작업 규칙

### 4.1 계획 문서와 진행 기록

- 원본 계획은 `docs/plans/PLAN_phase2b-platform.md`이고, 파일을 직접 수정한다. 단계 1까지는 세션 임시 폴더의 조각 파일을 조립해 계획 문서를 만들었지만, 조각 파일은 저장소에 없으므로, 조각 파일 방식은 사용하지 않는다.
- 하위 단계마다 RED에서 실패한 테스트 이름과 수를 기록한 뒤 구현한다. 또한 GREEN과 REFACTOR 뒤 품질 명령을 실행하고, 체크박스를 표시하며, Notes & Learnings의 단계 기록에 결과와 계획과 다르게 구현한 사항을 기록한다.
- 하위 단계를 마칠 때마다 작업 브랜치에 커밋한다. 커밋 메시지 형식은 `<유형>: <한국어 설명>(2B-<단계>단계 <하위 단계>)`이고, 예를 들어 `feat: 기준정보 스키마와 마이그레이션 0001 추가(2B-2단계 2-1)`다.
- 단계를 마치면, 공통 품질 기준과 단계별 Quality Gate를 확인한다. 단계 1은 main 반영 전에 증거(완료 표시와 기록의 근거), 코드(동작 오류와 보안), 문체의 3개 관점으로 재검토했고, 이후 단계도 같은 방식을 권장한다. 마지막으로 사용자 확인을 받아 main에 fast-forward로 반영하고, 운영 배포를 확인한 뒤 `phase2b-<단계>` 태그를 추가한다.

### 4.2 품질 명령

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm lint:arch
pnpm db:check
pnpm test:coverage
pnpm test:e2e
pnpm build
pnpm audit --prod
```

`pnpm test:e2e`는 `pnpm build`와 `pnpm start --port 3100`으로 서버를 시작한다. 또한 단계 4부터는 계획의 `test:e2e:platform`과 `check:static`도 실행해야 한다. 커버리지 기준은 도메인과 애플리케이션 90% 이상, DB 어댑터 80% 이상, HTTP 경로 70% 이상이다.

### 4.3 사용자 확인이 필요한 작업

에이전트는 표의 작업을 실행하기 전에 사용자의 명시적인 동의를 받아야 한다.

| 작업 | 이유 |
|------|------|
| main push와 태그 push | main push는 운영 배포를 실행하고, 빌드가 운영 DB에 마이그레이션을 적용한다 |
| 작업 브랜치 push | 미리보기 배포가 실행되고, 빌드가 미리보기 환경 변수로 `db:deploy`를 실행한다 |
| Vercel 환경 변수의 추가, 변경, 삭제 | 다음 배포의 동작이 달라진다 |
| Marketplace 연동과 프로젝트 설정의 변경 | 외부 서비스의 설정이 달라진다 |
| 저장소 공개 범위 변경 | 저장소는 비공개로 유지한다 |

반면 에이전트가 수행할 수 없고, 사용자가 직접 수행해야 하는 작업도 있다. 예를 들어 공급업체 계정 생성과 약관 동의(단계 4-0의 Clerk 설치), 결제와 요금제 변경(GitHub 결제 문제 포함), DB 삭제 같은 영구 삭제, 로그인 승인(`vercel login`의 기기 코드 승인), Clerk E2E 고정 사용자 5명 생성이 사용자 작업이다. 따라서 에이전트는 절차를 안내하고, 사용자가 작업을 마치면, 결과를 확인한다.

### 4.4 비밀 값 처리

- `.env.local`, `.env.platform.local`, DB 연결 주소, Clerk 키, `VERCEL_OIDC_TOKEN`은 출력하거나 커밋하지 않는다.
- `vercel env ls`로는 변수 이름, 형식, 환경만 확인하고, 값 열의 문자열도 인용하지 않는다.
- 연결 주소의 형식은 운영 문서의 '운영 환경 변수 확인' 절의 방법으로 확인한다. 확인 명령은 값 대신 사실(연결 풀 여부, 지역)만 출력한다.
- 로컬에서 운영 환경 변수로 `pnpm db:deploy`를 실행하면, 운영 DB에 마이그레이션이 적용된다. 따라서 운영 마이그레이션은 main 배포의 빌드 명령으로만 실행한다.

### 4.5 한국어 문체

문서, 주석, 커밋 메시지, 테스트 이름, 대화는 사용자의 한국어 문체 규칙을 따른다. 전체 규칙은 `C:\Users\aquap\.claude\CLAUDE.md`의 '한국어 문체 규칙'이고, 관리자가 직접 고친 기준 예시는 `C:\Users\aquap\Documents\Codex\2026-09-02\ek\outputs\ACP_지미설계_설명_v0.2_쉬운문장.html`이다. 핵심 규칙은 8가지다.

1. 문서는 평서체 '~다', 대화 답변은 '~습니다'를 사용한다.
2. 동작은 뜻이 드러나는 한자어 동사로 표기한다. 예를 들어 '걸다' 대신 '설정한다', '가르다' 대신 '구분한다'를 사용한다.
3. 업계 표준 용어를 사용하고, 프로젝트 안에서만 통하는 조어를 사용하지 않는다.
4. 숫자는 아라비아 숫자와 단위로 표기한다(예를 들어 28개, 4주).
5. 주어와 목적어를 생략하지 않고, 지시어('그 자리', '여기서') 대신 구체적인 명사를 사용한다.
6. 인과와 대조는 '따라서', '반면', '또한', '예를 들어', '먼저·다음으로·마지막으로'로 드러낸다.
7. 연결어미 뒤에는 쉼표를 표기하고, 열거는 'A, B, C'로 표기하며, 인용 부호는 ' '를 사용한다.
8. 줄표, 비유, 경구, 2인칭 '당신'을 사용하지 않고, 문단은 3~5문장으로 구성한다.

### 4.6 설계와 외부 자료 규칙

- Clean Architecture의 의존 방향을 지킨다. 도메인은 외부 패키지를 가져오지 않고, 유스케이스는 포트에만 의존하며, DB 패키지는 `src/infrastructure/db/`에서만 가져온다. `pnpm lint:arch`가 계층 규칙을 검사한다.
- 화면을 바꾸는 단계는 1920×1080을 기준으로 먼저 설계하고, 5개 해상도의 캡처를 검토한다(`pnpm screens`, 해상도는 계획의 CRITICAL INSTRUCTIONS 참고).
- 2C의 InferenceX 연동은 공개 API와 출처 표시만 사용하고, InferenceX 앱 코드(GPL-3.0)를 복사하지 않는다.

## 5. 환경 정보

| 항목 | 값 |
|------|----|
| GitHub 저장소 | `verydeeeeplearning/ai-cost-dashboard`(비공개), 기본 브랜치 `main` |
| 작업 브랜치 | `feat/phase2b-platform`(로컬 전용, 원격에 push하지 않는다) |
| Vercel | 팀 `verydeeeeplearnings-projects`, 프로젝트 `ai-cost-dashboard`, Hobby 요금제. main push는 운영 배포, 다른 브랜치 push는 미리보기 배포를 실행한다 |
| 운영 주소 | https://ai-cost-dashboard-six.vercel.app, https://ai-cost-dashboard-verydeeeeplearnings-projects.vercel.app |
| 빌드와 함수 | 빌드 명령 `pnpm db:deploy && pnpm build`, 함수 지역 `sin1`(`vercel.json`), Vercel의 Node.js 24.x(로컬과 CI는 22) |
| 배포 보호 | Vercel 배포 보호 꺼짐(`ssoProtection: null`), Git fork 보호 켬 |
| Neon | 리소스 `neon-erin-house`, 지역 `sin1`(`ap-southeast-1`), Free 요금제, Neon Auth 끔, Postgres 18, Production과 Preview에 연결 |
| 환경 변수 | Neon 변수 16개(Config 형식)와 `PLATFORM_REQUIRED=database`, Production과 Preview에만 등록 |
| Clerk | 설치 전(단계 4-0), 결정 D10에 따라 개발 인스턴스 키로 운영 |
| CI | `.github/workflows/ci.yml`(main push와 수동 실행), 첫 실행은 GitHub 결제 문제로 차단 |
| 로컬 환경 | Windows 11, PowerShell과 Git Bash, Node.js 22.20.0, pnpm 10.29.2, Vercel CLI 60.1.3(로그인 완료), GitHub CLI(`gh`) 인증 완료 |

## 6. 자주 사용하는 명령

로컬 DB와 플랫폼 개발 서버의 실행 명령은 3개이고, 자세한 절차는 운영 문서의 '로컬 개발' 절에 있다.

```bash
pnpm db:local
pnpm dev:platform
pnpm db:deploy --local
```

운영 배포와 설정의 확인 명령은 6개이고, 모두 읽기 전용이다.

```bash
vercel env ls
vercel ls ai-cost-dashboard
vercel inspect <배포 주소> --wait --timeout 5m
vercel inspect <배포 주소> --logs
curl -s https://ai-cost-dashboard-six.vercel.app/api/health
gh run list --limit 3
```

## 7. 주의 사항

- **작업 브랜치 push**: 다른 브랜치의 push는 미리보기 배포를 만들고, 빌드가 `db:deploy`를 실행한다. 따라서 Neon의 Preview 설정(3.1의 1)을 확인하기 전에는, 미리보기 배포가 운영 DB에 마이그레이션을 적용할 수 있다.
- **Neon 대시보드 설치의 기본값**: 대시보드 설치 화면의 기본값은 지역 Washington, D.C.(`iad1`)와 Neon Auth 켬이다. 첫 설치(`neon-erin-pillow`)가 기본값으로 생성되었고, Neon은 생성 뒤 지역을 변경할 수 없으므로, 사용자가 DB를 삭제한 뒤 CLI 명령으로 다시 만들었다(운영 문서의 'Neon 연동' 절).
- **`vercel integration add`의 스킬 설치**: 명령이 공급업체의 AI 에이전트용 스킬을 `.agents/skills/`, `skills-lock.json`, `.claude/skills/`(연결 폴더)에 설치한다. 사용자는 2026-09-27에 Neon 스킬 삭제를 선택했다. 연결 폴더(junction)는 `cmd //c rmdir <경로>`로 먼저 해제한 뒤, 연결 대상 폴더를 삭제해야 한다.
- **빌드 로그의 비밀 값 표시**: Vercel 빌드 로그는 환경 변수 값과 같은 문자열을 `[REDACTED]`로 표시한다. 따라서 `db:deploy`가 출력한 대상 호스트 이름은 로그에서 확인할 수 없다.
- **Node.js 주 버전**: Vercel 빌드는 Node.js 24.x를 사용하고, 로컬과 CI는 22를 사용한다. 또한 `package.json`의 `engines`(`>=22.12.0`)는 빌드 로그에 주 버전 자동 상향 경고를 출력한다.
- **Windows 파일 편집**: Python의 `write_text`는 줄바꿈을 CRLF로 저장하므로, `write_bytes`로 LF를 유지한다. 또한 Git Bash의 heredoc은 백슬래시를 변환하므로, 스크립트는 파일로 작성하고, `vercel api` 호출에는 `MSYS_NO_PATHCONV=1`을 지정한다.
- **E2E 서버 재사용**: Playwright는 CI가 아니면 포트 3100에서 실행 중인 서버를 재사용한다. 따라서 이전 빌드의 서버가 실행 중이면, 새 코드 대신 이전 서버를 테스트하므로, 실행 전에 포트 3100을 확인한다.
- **Vitest 테스트 이름**: `$변수` 바로 뒤에 한글이 이어지면, 보간이 한글까지 변수 이름으로 해석한다. 따라서 변수 뒤는 ')'나 공백으로 끝낸다.
- **조건 표의 여유 폭**: CSS를 수정한 뒤 17px 세로 스크롤 막대가 있는 1440×900 화면의 조건 표 여유 폭은 Windows 38.2px, Ubuntu 24.04 27.6px이다. Ubuntu 공개 E2E 184개가 통과했지만, GitHub Actions 실행 환경의 값은 CI 차단으로 확인하지 못했다(Task 1.39, 1.40).
- **PGlite 테스트**: Vitest `db` 프로젝트는 동시 실행 파일 2개, 테스트 제한 시간 30초를 사용한다. PGlite 인스턴스 생성에 1.8~4.9초가 필요하므로, 부하가 높으면, 제한 시간 초과가 발생할 수 있다.
- **Neon 사용량**: `/api/health`는 인증 없이 요청마다 DB 질의를 실행한다. 따라서 주 1회 compute 사용 시간을 점검하고, 월 한도(100 CU-hour)의 70%를 초과하면, 계획의 위협 S8 대응을 적용한다.
- **다른 제품 주소**: https://ai-cost-dashboard.vercel.app 은 AI Cost Dashboard와 관련 없는 다른 회사의 제품이다. 운영 확인에는 5절의 운영 주소만 사용한다.

## 8. Claude Code로 이어받는 경우

Claude Code는 전역 규칙 `C:\Users\aquap\.claude\CLAUDE.md`와 저장소의 `CLAUDE.md`(`AGENTS.md`를 가져온다)를 자동으로 읽는다. 또한 프로젝트 메모리는 `C:\Users\aquap\.claude\projects\C--Users-aquap-Desktop-AI-Cost-Dashboard\memory\`에 있고, `MEMORY.md`가 색인이다. 서브에이전트를 사용하면, 결과를 파일로 받고, 에이전트 1개에 질문 1개를 배정하며, 결과가 누락되면, `C:\Users\aquap\.claude\tools\read_subagent_report.py`로 트랜스크립트에서 회수한다. 단계 1 재검토 보고서 3건은 이전 세션의 임시 폴더에만 있으므로, 계획 문서 Notes의 요약을 참고한다.
