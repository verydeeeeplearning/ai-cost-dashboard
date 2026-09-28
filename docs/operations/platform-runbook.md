# 플랫폼 운영 문서

**상태**: 초안(2B 단계 3의 로컬 작업 진행 중). 각 단계를 진행하면서, 운영 문서에 절차를 추가하고, 단계 7에서 운영 문서를 완성한다.
**관련 계획**: [2B 계획](../plans/PLAN_phase2b-platform.md)의 '환경과 설정, 운영' 절

## 마이그레이션 규칙

마이그레이션은 되돌리는 마이그레이션 없이 순방향으로만 적용하고, 테이블, 열, 인덱스, 트리거를 추가하는 변경만 포함한다. 따라서 코드를 이전 배포로 되돌려도, 추가한 테이블은 사용되지 않은 채 남고, 이전 코드는 계속 동작한다. 또한 이미 적용한 마이그레이션 파일은 수정하면 안 된다. drizzle-orm의 적용 함수는 적용 기록(`drizzle.__drizzle_migrations`)의 시각만 비교하므로, 적용한 파일을 수정해도 운영 DB에는 다시 적용되지 않기 때문이다. 따라서 배포 절차는 적용 뒤 적용 기록의 해시를 파일과 대조하고, 수정한 파일을 발견하면, 배포를 중단한다.

| 변경 | 작성 방법 |
|------|-----------|
| 테이블, 열, 일반 인덱스 | Drizzle 스키마(`src/infrastructure/db/schema/`)에 선언하고, `pnpm db:generate`로 SQL을 만든다 |
| 부분 인덱스, CHECK 제약 | Drizzle 스키마에 선언한다(`drizzle-kit generate`가 SQL을 만든다) |
| 트리거, 트리거 함수, 지연 확인 외래키(`DEFERRABLE INITIALLY DEFERRED`) | Drizzle 스키마로 표현할 수 없으므로, 생성한 SQL 파일에 직접 작성한다. 스키마 변경 없이 직접 작성하는 SQL만 필요하면, `pnpm exec drizzle-kit generate --custom --name=<이름>`으로 빈 파일을 만든다 |

`0002_identity_and_audit.sql`은 신원과 조직 관련 테이블 8개를 추가하고, `audit_events`의 수정, 삭제, 전체 삭제를 거부하는 트리거 2개를 연결한다. 웹훅 이벤트 테이블은 계획에 따라 단계 4의 마이그레이션 0003에 추가한다. 현재 0002는 로컬 PGlite에서만 적용해 검증했으며, 운영 DB에는 적용하지 않았다.

직접 작성한 부분은 파일마다 `-- [직접 작성]` 주석으로 시작하고, 생성한 부분과 구분한다. 또한 직접 작성한 SQL 문 사이에는 `--> statement-breakpoint`를 추가해야 한다. PGlite의 적용 함수는 구분 표시 단위로 SQL 문을 1개씩 실행하기 때문이다. 따라서 구분하지 않은 여러 SQL 문은 테스트 DB에서 실패한다. 예를 들어 `drizzle/0000_foundation.sql`은 트리거 함수 2개를 `--> statement-breakpoint`로 구분한다.

### 확인 명령

| 명령 | 확인 내용 |
|------|-----------|
| `pnpm db:check` | 먼저 `drizzle-kit check`가 마이그레이션 기록의 충돌을 확인한다. 다음으로 `scripts/db-drift-check.ts`가 마이그레이션 폴더를 복사한 작업 폴더에 `drizzle-kit generate`를 실행하고, 새 SQL 파일이 생기면, 실패한다(스키마 변경 누락) |
| `pnpm test` | 파일 이름 형식(`NNNN_snake_case.sql`), 번호, journal 시각의 순서를 확인한다(`migration-order.test.ts`). 또한 모든 마이그레이션을 빈 PGlite DB에 적용하고, 적용 기록의 해시와 시각이 파일과 같은지 확인한다(`migrations.test.ts`) |

### 적용 기록

운영과 미리보기 DB의 적용 기록은 `drizzle` 스키마의 `__drizzle_migrations` 테이블에 있다. drizzle-orm의 적용 함수는 기록의 마지막 시각보다 늦은 journal 항목만 적용하므로, journal 시각이 마지막 적용 시각보다 이른 파일은 오류를 발생시키지 않고, 적용 대상에서 제외된다. 따라서 배포 절차는 적용 뒤 적용 기록을 journal의 모든 항목과 대조해, 적용 기록이 없는 파일, 적용 뒤 수정한 파일, 파일이 없는 적용 기록을 보고하고, 배포를 중단한다. 또한 여러 작업 브랜치에서 만든 마이그레이션을 병합한 뒤 번호나 시각의 순서가 맞지 않으면, 나중에 만든 마이그레이션을 삭제하고, `pnpm db:generate`로 다시 만든 뒤 순서 테스트를 실행한다.

## 기준정보 릴리스 변경

번들 기준정보의 릴리스 ID와 내용은 적재 뒤 변경하지 않는다. 같은 릴리스 ID의 JSON 원문이나 모델 목록을 수정하면, `REFERENCE_DATA_CONFLICT`로 배포를 중단하고, 기존 DB 행을 유지한다. 따라서 기준정보를 수정해야 하면, 릴리스 JSON과 모델 목록 JSON에 새 릴리스 ID를 부여하고, 두 파일의 내용 해시 고정 테스트를 새 릴리스의 값으로 갱신한다. 또한 기본 릴리스를 옮길 때는 새 릴리스를 검증하고 적재한 뒤, 한 트랜잭션에서 기존 기본 표시를 해제하고 새 릴리스를 지정한다.

## 로컬 개발

로컬 개발은 Neon에 연결하지 않고, PGlite 소켓 서버를 사용한다. Neon 통합의 Development 변수가 운영 데이터 브랜치를 가리킬 수 있기 때문이다. 또한 Next.js는 `.env.local`을 모든 빌드에 사용하므로, 플랫폼 변수는 `.env.platform.local`에만 기록한다.

1. 먼저 `pnpm db:local`로 로컬 DB 서버를 시작한다. 로컬 DB 서버의 기본값은 포트 5433과 파일 저장(`.pglite/dev`)이다. 또한 로컬 DB 서버는 시작할 때 마이그레이션을 적용하고, 번들 기준정보를 적재한다. 예를 들어 `pnpm db:local --memory --port 5434 --max-connections 2`는 메모리 DB를 시작한다.
2. 다음으로 `.env.platform.local`에 `DATABASE_URL=postgresql://postgres@127.0.0.1:5433/postgres?sslmode=disable`과 `DATABASE_POOL_MAX=1`을 기록한다. PGlite 소켓 서버는 기본으로 연결 1개만 허용하므로, 앱의 연결 풀도 연결 1개를 사용해야 한다.
3. 마지막으로 `pnpm dev:platform`으로 개발 서버를 시작한다. `pnpm dev:platform`만 `.env.platform.local`을 읽어 들이므로, `pnpm dev`는 플랫폼 미설정 모드로 실행된다.

로컬 DB에 마이그레이션과 기준정보 적재를 다시 실행하려면, `DATABASE_URL`을 지정하고, `pnpm db:deploy --local`을 실행한다. 배포 절차는 원격 DB에 마이그레이션을 실수로 적용하지 않도록, `VERCEL_ENV`가 없는 환경에서 `--local` 인자가 없는 실행을 거부한다. 또한 로컬 DB 서버는 종료 신호를 받으면, 소켓 서버의 종료가 실패해도 DB를 닫으므로, 파일 저장 DB를 정상 종료한다.

## 배포 절차

2026-09-28 사용자 결정 D12에 따라 GitHub CI를 사용하지 않는다. 에이전트는 로컬에서 `AGENTS.md`의 공통 품질 명령과 단계별 검증을 실행하고, 결과를 계획 문서에 기록한 뒤 직접 배포 절차로 진행한다. 단계 4부터는 `pnpm test:e2e:platform`과 `pnpm check:static`도 포함한다. main·작업 브랜치·태그 push와 Vercel 환경 변수 변경의 사용자 확인 규칙은 유지한다.

`vercel.json`의 빌드 명령은 `pnpm db:deploy && pnpm build`이고, 함수 지역은 `sin1`이다. 따라서 배포 절차가 실패하면, `next build`는 실행되지 않고, 이전 배포가 계속 서비스된다. 배포 절차는 4단계로 실행한다.

1. 먼저 플랫폼 설정을 해석하고, `PLATFORM_REQUIRED`에 지정한 구성 요소의 변수를 확인한다. DB 설정이 없고, database가 필수 구성 요소가 아니면, 마이그레이션을 건너뛴다.
2. 다음으로 실행 환경(`VERCEL_ENV`)과 대상 호스트 이름을 출력하고, 직접 연결 주소(`DATABASE_URL_UNPOOLED`)로 접속해 Postgres 주 버전을 출력한다. 출력은 사용자 이름과 비밀번호를 포함하지 않는다. 또한 Vercel 빌드 로그는 환경 변수 값과 같은 문자열을 `[REDACTED]`로 표시하므로, 호스트 이름은 로그에서 확인할 수 없다.
3. 다음으로 잠금 대기 제한 시간(5초)을 지정한 뒤 마이그레이션을 적용하고, 새로 적용한 마이그레이션 파일을 출력한다. 이어서 적용 기록을 마이그레이션 파일과 대조하고, 차이가 있으면, 배포를 중단한다.
4. 마지막으로 번들 릴리스와 모델 목록을 2A 스키마로 검증하고, 내용 해시를 대조한 뒤 1개 트랜잭션에서 적재한다. 같은 릴리스 ID의 내용이 바뀌었으면, `REFERENCE_DATA_CONFLICT`로 배포를 중단한다. 새 릴리스를 추가했을 때만 배포 로그에 `reference_release.loaded` 동작을 기록한다.

배포 절차가 실패하면, 오류 클래스 이름, 오류 코드, 제약 이름, 테이블 이름만 출력한다. 예를 들어 연결 실패는 `code=ECONNREFUSED`, 중복 객체는 `code=42P07`, 잠금 대기 시간 초과는 `code=55P03`, 기준정보 충돌은 `code=REFERENCE_DATA_CONFLICT`로 출력한다. 오류 메시지는 연결 주소, 사용자 이름, SQL을 포함할 수 있으므로, 출력하지 않는다.

## 배포 확인

배포 뒤에는 `/api/health`의 `database`, `region`, `commit`을 확인한다. 예를 들어 단계의 작업 브랜치를 main에 병합한 뒤, `commit`은 병합 커밋의 앞 7자와 같아야 하고, `database`는 `ok`여야 한다. 또한 연결 풀의 유휴 연결이 끊기면, 서버 로그에는 `{"event":"db_pool_error","dbCode":"57P01"}`처럼 DB 오류 코드만 기록되고, 다음 요청은 새 연결을 사용한다.

배포 확인 명령은 4개이고, 모두 읽기 전용이다. 먼저 `vercel ls`로 새 배포의 주소를 확인하고, `vercel inspect`로 배포 완료를 기다린 뒤 빌드 로그를 확인한다. 다음으로 운영 주소의 `/api/health`를 호출한다.

```bash
vercel ls ai-cost-dashboard
vercel inspect <배포 주소> --wait --timeout 5m
vercel inspect <배포 주소> --logs
curl -s -D - https://ai-cost-dashboard-six.vercel.app/api/health
```

`x-vercel-id` 머리글은 `icn1::sin1::...`처럼 요청을 받은 지역과 함수 지역을 순서대로 표시한다. 또한 조회 화면 6개는 `X-Nextjs-Prerender: 1`과 `X-Vercel-Cache: PRERENDER`를 반환해야 한다. 운영 주소는 https://ai-cost-dashboard-six.vercel.app 과 https://ai-cost-dashboard-verydeeeeplearnings-projects.vercel.app 이고, https://ai-cost-dashboard.vercel.app 은 다른 회사의 제품이다.

## Neon 연동

운영 DB는 Vercel Marketplace의 Neon 리소스 `neon-erin-house`(지역 `sin1`, Free 요금제, Neon Auth 끔, Postgres 18)이고, Production과 Preview 환경에 연결되어 있다. 리소스를 다시 만들어야 하면, 대시보드 대신 CLI 명령을 사용한다. 대시보드 설치 화면의 기본값은 지역 Washington, D.C.(`iad1`)와 Neon Auth 켬이고, Neon은 생성 뒤 지역을 변경할 수 없기 때문이다.

```bash
vercel integration add neon -m region=sin1 -m auth=false --plan free_v3 -e production -e preview --no-env-pull
```

명령의 인자는 지역, 인증 기능, 요금제, 연결 환경을 지정하고, `--no-env-pull`은 로컬에 연결 정보 파일을 만들지 않는다. 반면 미리보기 브랜치(Deployments Configuration의 Preview)와 'Resource must be active before deployment'는 CLI 옵션이 없으므로, Vercel Storage에서 리소스의 Projects 화면으로 설정한다. 또한 명령은 공급업체의 AI 에이전트용 스킬을 `.agents/skills/`, `skills-lock.json`, `.claude/skills/`에 설치하므로, 설치 뒤 `git status`로 확인하고, 사용자 결정에 따라 처리한다. 마지막으로 계정 생성과 약관 동의가 필요한 첫 설치와 리소스 삭제는 사용자가 직접 수행한다.

## 운영 환경 변수 확인

환경 변수는 `vercel env ls`로 이름, 형식, 환경만 확인하고, 값 열의 문자열은 인용하지 않는다. 연결 주소의 형식은 `vercel env run`으로 확인 명령을 실행하고, 값 대신 사실만 출력한다. 예를 들어 연결 풀 호스트 여부와 지역 이름은 명령 1개로 확인할 수 있다.

```bash
vercel env run -e production -- node -e "for (const name of ['DATABASE_URL', 'DATABASE_URL_UNPOOLED']) { const h = new URL(process.env[name]).hostname; const region = (h.match(/([a-z]{2}-[a-z]+-[0-9])[.]aws[.]/) || [0, 'unknown'])[1]; console.log(name, 'pooler=' + h.includes('-pooler'), 'region=' + region) }"
```

`DATABASE_URL`은 `pooler=true`, `DATABASE_URL_UNPOOLED`는 `pooler=false`이고, 두 주소의 지역은 `ap-southeast-1`이어야 한다. 반면 운영 변수로 배포 절차를 로컬에서 실행하면(예를 들어 `vercel env run -e production -- pnpm db:deploy`), 운영 DB에 마이그레이션이 적용될 수 있다. 따라서 운영 마이그레이션은 main 배포의 빌드 명령으로만 실행해야 한다.

## 익명 조회 요청 수 제한

2026-09-28의 [Vercel WAF 공식 안내](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)는 Hobby 프로젝트에 요청 수 제한 규칙 1개와 고정 시간 창을 제공한다. 따라서 2B는 Vercel WAF를 사용한다. 함수 인스턴스마다 별도 집계하는 메모리 제한과 추가 DB 테이블은 구현하지 않는다. 현재 외부 규칙은 게시하지 않았으므로, 아래 설정과 운영 확인을 마쳐야 요청 제한이 적용된다.

| 설정 | 적용 값 |
|------|---------|
| 규칙 이름 | `anonymous-read-rate-limit` |
| 요청 메서드 | `GET` |
| 경로 | `/api/health`, `/api/catalog/current`, `/api/catalog/models`, `/api/catalog/releases/`로 시작하는 경로, `/api/shared-revision`, `/api/shared-revision/export`의 OR 조건 |
| 집계 키 | IP |
| 집계 방식 | Fixed Window, 60초, 60회 |
| 처음 확인할 동작 | Log |
| 확인 뒤 적용할 동작 | 기본 응답 429 |

경로는 OR 조건으로 설정해야 한다. 서로 다른 경로를 AND로 연결하면, 규칙이 어떤 요청에도 적용되지 않는다. 또한 공개 API는 인증 머리글 유무와 관계없이 공개 데이터를 반환하므로, 임의의 Authorization 머리글로 제한을 회피할 수 있게 예외를 추가하지 않는다.

1. 사용자 승인을 받은 뒤 `ai-cost-dashboard`의 Firewall → Configure → New Rule에서 위 규칙을 작성한다. 처음 나타나는 요금 안내의 동의와 규칙 Publish는 사용자가 직접 수행한다.
2. Log 상태의 트래픽에서 정상 조회와 공유 보고서의 다운로드가 한도 안에 있는지 확인한다. 집계는 지역별이고, 같은 IP의 사용자가 한도를 공유하므로, 사무실 네트워크의 요청 수를 함께 확인한다.
3. 미리보기에서 60초 창 안의 요청 61개를 보내 61번째 429와 정상 사용의 복구를 확인한다. `/api/shared-revision`의 없는 토큰으로 시험하고, 토큰 값을 명령이나 로그에 출력하지 않는다. WAF가 거부한 요청에는 앱의 JSON 오류 형식이 보장되지 않는다.
4. 사용자가 확인한 뒤 동작을 429로 변경하고, Publish한다. 운영 주소의 같은 확인을 수행하고, 날짜·규칙 ID·확인 결과를 점검 기록에 남긴다.

## 앱 전용 DB 역할의 판단

[Neon 역할 안내](https://neon.com/docs/manage/roles)는 SQL로 만든 역할도 부모 브랜치에서 자식 브랜치로 복사한다고 설명한다. SQL로 만든 역할은 `neon_superuser` 권한을 자동으로 받지 않으므로, 앱 전용 역할을 만들 때 사용할 수 있다. 반면 Vercel 연동은 배포별 연결 주소를 주입하고, 현재 사용자는 Production과 Preview 모두의 브랜치 생성을 유지하기로 결정했다. 따라서 브랜치마다 앱 역할의 연결 주소 주입을 먼저 확인해야 한다.

2B에서는 앱 전용 역할을 적용하지 않는다. 현재 연결 역할은 마이그레이션과 앱이 공유하므로, 운영·미리보기의 비밀 값과 배포 절차를 변경해야 하고, SQL 역할의 비밀번호를 포함한 자동 주입은 아직 검증하지 않았다. 현재 감사·개정본·실행 기록의 수정·삭제·전체 삭제는 DB 트리거로 차단한다. 다만 DB 소유자 권한으로 트리거를 해제하는 DDL까지 차단하는 구성은 아니다.

역할을 분리할 때는 마이그레이션의 직접 연결은 소유자 역할로 유지하고, 앱의 연결 풀 주소는 SQL로 만든 제한 역할로 변경한다. 감사 테이블은 SELECT·INSERT와 해당 ID 시퀀스의 USAGE만 부여하고, 다른 테이블은 실제 저장소가 사용하는 작업만 허용한다. 변경을 승인한 뒤 미리보기에서 배포별 역할·자격 증명 주입, 전체 API, 감사 UPDATE·DELETE·TRUNCATE 거부를 확인하고, 운영에 적용한다.

## 상태 확인 API의 사용량과 점검 기준

`/api/health`는 인증 없이 요청마다 DB에 `SELECT 1`을 실행한다. 따라서 외부 요청이 5분보다 짧은 간격으로 계속되면, Neon compute가 자동으로 중지되지 않고, Free 요금제의 월 compute 사용 시간(100 CU-hour)을 모두 사용할 수 있다. 예를 들어 0.25 CU의 compute가 한 달 동안 계속 실행되면, 약 180 CU-hour를 사용한다. 따라서 주 1회 점검에서 compute 사용 시간과 `/api/health` 요청 수를 확인하고, 사용 시간이 한도의 70%를 넘으면, 상태 확인의 DB 질의를 제한하는 방식(계획의 위협 S8)을 적용한다.

## Clerk 웹훅 재전송

Clerk는 실패한 웹훅을 Svix로 다시 보낸다. [Clerk 웹훅 안내](https://clerk.com/docs/guides/development/webhooks/overview)는 재시도 일정의 원본을 Svix에 연결한다. [Svix 재시도 일정](https://docs.svix.com/retries)은 즉시, 5초, 5분, 30분, 2시간, 5시간, 10시간, 추가 10시간 뒤에 전송을 시도한다고 설명한다(2026-09-28 확인). 2xx만 성공으로 처리하므로, 서명 오류 또는 DB 오류의 응답은 실패 기록에 남는다.

Clerk 대시보드의 Webhooks에서 엔드포인트를 선택하고, Message Attempts의 실패 이벤트를 확인한다. 장애를 해결한 뒤 Replay 메뉴에서 해당 메시지 또는 실패·누락 메시지를 재전송한다. 앱은 서명 확인 뒤 `svix-id`를 업무 변경과 같은 DB 트랜잭션에 기록하므로, 같은 메시지의 재전송은 200을 반환하고, 사용자 정보를 다시 변경하지 않는다. 로그에는 이벤트 종류와 `svix-id`만 기록하며, 본문, 이메일, 이름, 서명 값은 기록하지 않는다.
