# 플랫폼 운영 문서

**상태**: 초안(2B 단계 1). 각 단계를 진행하면서, 운영 문서에 절차를 추가하고, 단계 7에서 운영 문서를 완성한다.
**관련 계획**: [2B 계획](../plans/PLAN_phase2b-platform.md)의 '환경과 설정, 운영' 절

## 마이그레이션 규칙

마이그레이션은 되돌리는 마이그레이션 없이 순방향으로만 적용하고, 테이블, 열, 인덱스, 트리거를 추가하는 변경만 포함한다. 따라서 코드를 이전 배포로 되돌려도, 추가한 테이블은 사용되지 않은 채 남고, 이전 코드는 계속 동작한다. 또한 이미 적용한 마이그레이션 파일은 수정하면 안 된다. drizzle-orm의 적용 함수는 적용 기록(`drizzle.__drizzle_migrations`)의 시각만 비교하므로, 적용한 파일을 수정해도 운영 DB에는 다시 적용되지 않기 때문이다. 따라서 배포 절차는 적용 뒤 적용 기록의 해시를 파일과 대조하고, 수정한 파일을 발견하면, 배포를 중단한다.

| 변경 | 작성 방법 |
|------|-----------|
| 테이블, 열, 일반 인덱스 | Drizzle 스키마(`src/infrastructure/db/schema/`)에 선언하고, `pnpm db:generate`로 SQL을 만든다 |
| 부분 인덱스, CHECK 제약 | Drizzle 스키마에 선언한다(`drizzle-kit generate`가 SQL을 만든다) |
| 트리거, 트리거 함수, 지연 확인 외래키(`DEFERRABLE INITIALLY DEFERRED`) | Drizzle 스키마로 표현할 수 없으므로, 생성한 SQL 파일에 직접 작성한다. 스키마 변경 없이 직접 작성하는 SQL만 필요하면, `pnpm exec drizzle-kit generate --custom --name=<이름>`으로 빈 파일을 만든다 |

직접 작성한 부분은 파일마다 `-- [직접 작성]` 주석으로 시작하고, 생성한 부분과 구분한다. 또한 직접 작성한 SQL 문 사이에는 `--> statement-breakpoint`를 추가해야 한다. PGlite의 적용 함수는 구분 표시 단위로 SQL 문을 1개씩 실행하기 때문이다. 따라서 구분하지 않은 여러 SQL 문은 테스트 DB에서 실패한다. 예를 들어 `drizzle/0000_foundation.sql`은 트리거 함수 2개를 `--> statement-breakpoint`로 구분한다.

### 확인 명령

| 명령 | 확인 내용 |
|------|-----------|
| `pnpm db:check` | 먼저 `drizzle-kit check`가 마이그레이션 기록의 충돌을 확인한다. 다음으로 `scripts/db-drift-check.ts`가 마이그레이션 폴더를 복사한 작업 폴더에 `drizzle-kit generate`를 실행하고, 새 SQL 파일이 생기면, 실패한다(스키마 변경 누락) |
| `pnpm test` | 파일 이름 형식(`NNNN_snake_case.sql`), 번호, journal 시각의 순서를 확인한다(`migration-order.test.ts`). 또한 모든 마이그레이션을 빈 PGlite DB에 적용하고, 적용 기록의 해시와 시각이 파일과 같은지 확인한다(`migrations.test.ts`) |

### 적용 기록

운영과 미리보기 DB의 적용 기록은 `drizzle` 스키마의 `__drizzle_migrations` 테이블에 있다. drizzle-orm의 적용 함수는 기록의 마지막 시각보다 늦은 journal 항목만 적용하므로, journal 시각이 마지막 적용 시각보다 이른 파일은 오류를 발생시키지 않고, 적용 대상에서 제외된다. 따라서 배포 절차는 적용 뒤 적용 기록을 journal의 모든 항목과 대조해, 적용 기록이 없는 파일, 적용 뒤 수정한 파일, 파일이 없는 적용 기록을 보고하고, 배포를 중단한다. 또한 여러 작업 브랜치에서 만든 마이그레이션을 병합한 뒤 번호나 시각의 순서가 맞지 않으면, 나중에 만든 마이그레이션을 삭제하고, `pnpm db:generate`로 다시 만든 뒤 순서 테스트를 실행한다.

## 로컬 개발

로컬 개발은 Neon에 연결하지 않고, PGlite 소켓 서버를 사용한다. Neon 통합의 Development 변수가 운영 데이터 브랜치를 가리킬 수 있기 때문이다. 또한 Next.js는 `.env.local`을 모든 빌드에 사용하므로, 플랫폼 변수는 `.env.platform.local`에만 기록한다.

1. 먼저 `pnpm db:local`로 로컬 DB 서버를 시작한다. 로컬 DB 서버의 기본값은 포트 5433과 파일 저장(`.pglite/dev`)이다. 또한 로컬 DB 서버는 시작할 때 마이그레이션을 적용한다. 예를 들어 `pnpm db:local --memory --port 5434 --max-connections 2`는 메모리 DB를 시작한다.
2. 다음으로 `.env.platform.local`에 `DATABASE_URL=postgresql://postgres@127.0.0.1:5433/postgres?sslmode=disable`과 `DATABASE_POOL_MAX=1`을 기록한다. PGlite 소켓 서버는 기본으로 연결 1개만 허용하므로, 앱의 연결 풀도 연결 1개를 사용해야 한다.
3. 마지막으로 `pnpm dev:platform`으로 개발 서버를 시작한다. `pnpm dev:platform`만 `.env.platform.local`을 읽어 들이므로, `pnpm dev`는 플랫폼 미설정 모드로 실행된다.

로컬 DB에 마이그레이션을 다시 적용하려면, `DATABASE_URL`을 지정하고, `pnpm db:deploy --local`을 실행한다. 배포 절차는 원격 DB에 마이그레이션을 실수로 적용하지 않도록, `VERCEL_ENV`가 없는 환경에서 `--local` 인자가 없는 실행을 거부한다. 또한 로컬 DB 서버는 종료 신호를 받으면, 소켓 서버의 종료가 실패해도 DB를 닫으므로, 파일 저장 DB를 정상 종료한다.

## 배포 절차

`vercel.json`의 빌드 명령은 `pnpm db:deploy && pnpm build`이고, 함수 지역은 `sin1`이다. 따라서 배포 절차가 실패하면, `next build`는 실행되지 않고, 이전 배포가 계속 서비스된다. 배포 절차는 3단계로 실행한다.

1. 먼저 플랫폼 설정을 해석하고, `PLATFORM_REQUIRED`에 지정한 구성 요소의 변수를 확인한다. DB 설정이 없고, database가 필수 구성 요소가 아니면, 마이그레이션을 건너뛴다.
2. 다음으로 실행 환경(`VERCEL_ENV`)과 대상 호스트 이름을 출력하고, 직접 연결 주소(`DATABASE_URL_UNPOOLED`)로 접속해 Postgres 주 버전을 출력한다. 출력은 사용자 이름과 비밀번호를 포함하지 않는다.
3. 마지막으로 잠금 대기 제한 시간(5초)을 지정한 뒤 마이그레이션을 적용하고, 새로 적용한 마이그레이션 파일을 출력한다. 이어서 적용 기록을 마이그레이션 파일과 대조하고, 차이가 있으면, 배포를 중단한다. 번들 기준정보 적재는 2B 단계 2에서 추가한다.

배포 절차가 실패하면, 오류 클래스 이름, 오류 코드, 제약 이름, 테이블 이름만 출력한다. 예를 들어 연결 실패는 `code=ECONNREFUSED`, 중복 객체는 `code=42P07`, 잠금 대기 시간 초과는 `code=55P03`으로 출력한다. 오류 메시지는 연결 주소, 사용자 이름, SQL을 포함할 수 있으므로, 출력하지 않는다.

## 배포 확인

배포 뒤에는 `/api/health`의 `database`, `region`, `commit`을 확인한다. 예를 들어 단계의 작업 브랜치를 main에 병합한 뒤, `commit`은 병합 커밋의 앞 7자와 같아야 하고, `database`는 `ok`여야 한다. 또한 연결 풀의 유휴 연결이 끊기면, 서버 로그에는 `{"event":"db_pool_error","dbCode":"57P01"}`처럼 DB 오류 코드만 기록되고, 다음 요청은 새 연결을 사용한다.

## 상태 확인 API의 사용량

`/api/health`는 인증 없이 요청마다 DB에 `SELECT 1`을 실행한다. 따라서 외부 요청이 5분보다 짧은 간격으로 계속되면, Neon compute가 자동으로 중지되지 않고, Free 요금제의 월 compute 사용 시간(100 CU-hour)을 모두 사용할 수 있다. 예를 들어 0.25 CU의 compute가 한 달 동안 계속 실행되면, 약 180 CU-hour를 사용한다. 따라서 주 1회 점검에서 compute 사용 시간과 `/api/health` 요청 수를 확인하고, 사용 시간이 한도의 70%를 넘으면, 상태 확인의 DB 질의를 제한하는 방식(계획의 위협 S8)을 적용한다.
