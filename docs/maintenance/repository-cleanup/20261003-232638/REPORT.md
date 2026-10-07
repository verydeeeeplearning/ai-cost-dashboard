# 저장소 정리 기록

실행 ID는 `20261003-232638`이고, 작업 시작일은 2026-10-03(한국 시간)이다. 범위는 현재 저장소 내부이며, 시작 브랜치는 `main`, HEAD는 `69c46c8b9cdbd62a10e93b5af4e39b4cf2110532`다. 시작 시 수정, staged, untracked 파일은 0개이고, ignored 경로는 `evidence/baseline-inventory.json`에 기록했다. 사용자 지시에 따라 삭제, 자동 stage·commit·push, 브랜치 전환, 외부 업로드를 수행하지 않는다.

## 현황과 근거

저장소는 Next.js App Router 애플리케이션과 Python 수집 함수, 참고자료, 운영 문서가 함께 있는 단일 애플리케이션 저장소다. `package.json`과 설치된 패키지에서 Next.js 16.3.6, React 19.3.0, TypeScript 6.0.3, Vitest 5.0.2, pnpm 10.29.2를 확인했다. Node는 22.20.0이고, Python은 3.12.10이다. `requirements.txt`는 Scrapling 0.4.15를 지정한다.

사람의 루트 시작 문서인 README가 없고, 현재 계획과 과거 기록의 역할을 안내하는 문서 목록도 없다. 초기 설계 문서는 현재 계획에서 계속 참조하며, 일부 링크는 작성자의 PC 절대경로를 사용한다. `reviewed-sources.json`은 참고자료 설명이고, 소스·시험·CLI·Agent 설정의 참조를 검색한 범위에서는 활성 경로 계약을 확인하지 못했다. 반면 초기 Python 스크립트는 자신의 위치로 입력·출력 경로를 계산하므로, 파일명만 보고 이동할 수 없다.

실행 진입점은 `src/app`, 서버 구성 루트는 `src/infrastructure/config/server-container.ts`, Python HTTP 함수는 `api/internal/scraping.py`다. `package.json`의 실행·검증 명령, ESLint·TypeScript·Vitest·Playwright 설정, Vercel 배포 설정, 정적 검사 스크립트를 조사했다. GitHub CI는 기존 승인에 따라 사용하지 않으며, `vercel.json`의 배포 빌드는 DB 적용과 Next.js 빌드를 연결한다. 패키지는 private이고, 공개 패키지 exports·files·bin·workspace 설정은 없다.

## 정리 기준

기존 소스 계층, 테스트 배치, 설정 경로, 마이그레이션, 스냅숏, 출처 자료를 유지한다. 현재 상태는 HANDOVER와 주제별 계획·운영 기록으로 확인하며, 과거 승인 대기 문구를 임의로 최신 사실로 바꾸지 않는다. 문서 안내는 설명을 복제하지 않고 대표 문서로 연결한다. 삭제 후보의 안전성이 충분하지 않으면 원위치 HOLD로 기록하며, 오래되거나 같은 해시라는 이유만으로 이동하지 않는다.

공식 파일 규칙과 내부 관례를 구분한다. [Next.js 공식 구조 안내](https://nextjs.org/docs/app/getting-started/project-structure)의 `src/app`·특수 파일 규칙을 유지한다. `docs/README.md`의 문서 역할 안내와 유지할 루트 참고자료 목록은 이번 내부 정리 기준이다. [Vercel 공식 제외 안내](https://vercel.com/docs/deployments/vercel-ignore)에 근거해 업로드 제외와 함수 패키징 제외를 별도로 확인하며, 실제 배포 완료로 표현하지 않는다.

## 변경 전 핵심 구조

```text
루트: AGENTS.md, CLAUDE.md, DESIGN.md, 초기 설계 문서 2개, Python 분석 스크립트 2개,
      source-cells.json, source-review.json, reviewed-sources.json, 도구 설정
src/: app, domain, application, infrastructure, presentation
api/internal/: scraping.py
test/: unit, integration, e2e, python, support, setup
docs/: HANDOVER.md, HANDOFF_decision-workflow.md, plans/, design/, operations/, user-guide/
scripts/: 운영·검증 CLI와 operations/, lib/
drizzle/: SQL과 생성 기록
sources/: batch-1~7 원문과 manifest.json
ignored: 환경 파일, DB·백업·캡처·빌드·시험 산출물, 로컬 도구 상태
```

## 실행 전 변경 계획

| 원래 경로 | 목적지·작업 | 분류 | 근거·참조 | 검증·복원 | 위험도 |
| --- | --- | --- | --- | --- | --- |
| reviewed-sources.json | sources/reviewed-sources.json | MOVE | 참고자료 설명이며 활성 소비 경로가 검색되지 않았다. | 내용·크기·Git 모드·시각 비교, 새 안내 링크 검사, 역방향 이동 | 낮음 |
| README.md, docs/README.md | 현재 시작 방법과 문서 역할 안내를 새로 작성한다. | KEEP(신규) | 시작 문서와 문서 목록이 없다. | 로컬 링크·명령 검사, 복원 시 별도 보관 | 낮음 |
| AGENTS.md | 읽는 순서·핵심 경로·검토 폴더 금지 안내만 추가한다. | KEEP(위치 유지·최소 편집) | 기존 규칙과 승인 기록은 보존한다. | originals 대조, 변경 diff, 복원 시 현재본을 보관한 뒤 원본을 이동 | 낮음 |
| 초기 설계 문서 2개 | 저장소 내부의 PC 절대경로 링크 5개만 상대경로로 수정한다. | KEEP(위치·본문 유지) | 현재 계획이 원래 문서를 계속 참조한다. 외부 원문 링크는 보류한다. | originals 해시, 링크 검사, diff | 낮음 |
| .prettierignore, eslint.config.mjs | _DELETE_REVIEW만 검사에서 제외한다. | KEEP(최소 설정 편집) | originals의 설정 파일이 자동 검사에 들어갈 수 있다. | 기존 활성 검사 범위 대조, 실제 ignore 검사, diff | 낮음 |
| vercel.json | Python 함수 excludeFiles에 _DELETE_REVIEW만 추가한다. | KEEP(최소 설정 편집) | 로컬 함수 패키징의 비활성 자료 혼입을 방지한다. | JSON과 기존 설정 대조, glob 검사. 실제 배포는 실행하지 않는다. | 낮음 |
| .vercelignore | 기존 Git 제외 정책과 검토 폴더 제외를 명시한다. | KEEP(신규) | Git 상태를 숨기지 않고 업로드를 제외해야 한다. | 로컬 패턴 검사. 자동 배포로 검증하지 않는다. | 낮음 |
| _DELETE_REVIEW/20261003-232638/README.md | 비활성·실행 금지·삭제 승인 아님·영구 기록 위치를 안내한다. | KEEP(신규) | 중앙 검토 위치가 필요하다. | 링크 검사와 원본 보존 확인 | 낮음 |
| 원위치 보류 항목 | 원래 위치를 유지한다. | HOLD | 비밀정보, 실행 중 사용 여부, DB·백업, 재현 경로, 역사적 참조의 위험 | 경로와 사유만 기록한다. | 중간~높음 |

수정 전 원본은 민감 값 검사를 거친 tracked 파일만 `originals/<원래 상대경로>`에 보관하고, 복사 전후 SHA-256을 비교한다. 순수 이동은 대상 경로 충돌과 저장소 경계, 재분석 지점 여부를 확인한 뒤 수행한다. 원본의 Git 모드와 파일 메타데이터는 manifest와 baseline 증거에 보존한다. 기존 ignored 자료는 복제하거나 일반 검토 폴더로 이동하지 않는다.

## 검증 계획과 제한

변경 전에 캐시 갱신을 끈 `pnpm typecheck --incremental false`, `pnpm lint`, `pnpm format:check`, `pnpm lint:arch`, `pnpm check:static`, 읽기 전용 사용자 가이드 검증을 실행한다. Vitest는 임시 설정 파일을 만드는 bundle 로더 대신 runner 로더와 비활성 캐시로 발견 파일을 비교한다. 실행 시험은 파일 부작용을 조사한 범위로 제한한다. 이후 같은 검사를 다시 실행하고, 기존 실패와 새 실패를 구분한다.

`pnpm db:check`는 `scripts/db-drift-check.ts`의 rmSync 호출 때문에 실행하지 않는다. build·coverage·E2E는 기존 산출물 삭제·덮어쓰기 가능성 때문에 실행하지 않으며, 플랫폼 E2E는 인증 서비스와 실제 계정에 접근하므로 실행하지 않는다. audit는 의존성 정보의 외부 전송을 피하기 위해 실행하지 않는다. 이 제한은 개발 단계 품질 게이트를 통과한 의미가 아니며, 이번 저장소 정리의 안전 규칙을 우선 적용한다.

## 실행 결과

계획한 저위험 정리를 적용했다. `reviewed-sources.json`을 `sources/reviewed-sources.json`으로 이동했고, SHA-256 `ac26597c2415d5bd1c22d049f29ca582a048c40045ee5c78bc8b851dd4675980`, 4,793바이트, 수정 시각, ACL이 이동 전후에 일치했다. 삭제 검토 후보로 이동한 파일은 0개이고, 원위치 HOLD는 21개 항목이다. 디렉터리 항목은 하위 파일 수가 아니라 디렉터리 1개로 집계한다.

README와 docs/README를 추가해 실행·검증·문서 역할을 연결했다. AGENTS에는 빠른 작업 지도만 추가했으며, 기존 지침과 승인 기록을 그대로 보존했다. 초기 설계 2개에서 저장소 내부 PC 절대경로 링크 5개를 상대경로로 수정했다. 문서 본문을 통합하거나 요구사항·결정·미결정 사항을 요약본으로 대체하지 않았다.

기존 파일 6개를 편집하기 전에 originals에 보존했고, 보관본의 SHA-256이 시작 원본과 모두 일치했다. 보관 시 ACL과 생성·수정 시각을 유지했으며, Git 파일 모드는 시작 index 증거에 남겼다. ESLint·Prettier의 제외를 검토 폴더에만 추가했고, Python 함수 패키징 제외도 검토 폴더만 추가했다. 새 .vercelignore는 기존 Git 제외 정책을 포함하고, 검토 폴더와 기존 ignored Ruff 캐시를 제외한다.

Git에서는 루트 reviewed-sources.json이 삭제된 경로로 표시되지만, 대응 파일은 sources/reviewed-sources.json에 그대로 존재한다. 이는 영구 삭제가 아니라 staging하지 않은 파일 이동이다. 원본 보관본도 Git에서 숨기지 않았으며, 실제 키·ignored 자료는 검토 폴더에 복제하지 않았다. 작업으로 디스크 용량이 확보된 의미는 아니다.

### 변경 후 핵심 구조

```text
루트: README.md(신규), AGENTS.md(지도 추가), CLAUDE.md(유지), DESIGN.md(유지),
      초기 설계 2개(링크만 수정), Python 분석 스크립트 2개·셀 JSON 2개(유지),
      기존 도구 설정과 .vercelignore(신규)
docs/: README.md(신규), 기존 plans/design/operations/user-guide(유지),
       maintenance/repository-cleanup/20261003-232638/
         REPORT.md, MANIFEST.csv, RESTORE.md, evidence/
sources/: 기존 batch 자료·manifest(유지), reviewed-sources.json(루트에서 이동)
_DELETE_REVIEW/20261003-232638/: README.md, originals/의 기존 파일 6개
src/, api/, test/, scripts/, drizzle/: 경로·내용 유지
```

originals의 6개는 AGENTS.md, 초기 설계 2개, .prettierignore, eslint.config.mjs, vercel.json이다. originals는 복원 자료이고, 후보가 없으므로 candidates 디렉터리는 생성하지 않았다. 단일 원장은 MANIFEST.csv이며, 모든 항목의 사람 검토 상태는 PENDING_HUMAN_REVIEW다. 자동 승인이나 Git commit·push는 수행하지 않았다.

### 실제 검증 결과

| 명령·검사 | 변경 전 | 변경 후 | 범위·제한·증거 |
| --- | --- | --- | --- |
| pnpm typecheck --incremental false | PASS | PASS | 프로젝트 전체 타입 검사다. 기존 컴파일 캐시를 갱신하지 않았다. baseline/after-typecheck.log |
| pnpm lint | PASS | PASS | 오류 0개이며 기존 미사용 변수 경고 7개가 같다. baseline/after-lint.log |
| pnpm format:check | PASS(재검사) | PASS | 최초 조사 증거 JSON 1개의 자체 서식 실패를 수정한 뒤 기준 검사를 다시 통과했다. baseline-format.log, baseline-format-recheck.log, after-format.log |
| pnpm lint:arch | PASS | PASS | 1,045개 모듈·5,099개 의존 관계를 검사했다. baseline/after-arch.log |
| pnpm check:static | PASS | PASS | 기존 빌드의 정적 경로 10개·초기 JS·클라이언트 비밀정보 검사를 수행했다. 새 빌드는 실행하지 않았다. baseline/after-static.log |
| node docs/user-guide/validate-guide.mjs | PASS | PASS | 8개 장·24개 PNG·6개 SVG·좌표·가이드 내부 링크를 확인했다. baseline/after-guide.log |
| pnpm test test/unit/domain --configLoader runner --no-cache | PASS | PASS | 실제 도메인 시험 84개 파일·1,250개다. 전체 통합·DOM·E2E 시험을 통과한 의미는 아니다. baseline/after-domain.log |
| pnpm exec vitest list --filesOnly --configLoader runner --no-cache | PASS | PASS | 501개 시험 파일의 발견 집합이 같다. 목록만으로 미사용을 증명하지 않는다. baseline/after-discovery.log |
| 원본·이동·Git 보존 검사 | PASS | PASS | 원본 6개·순수 이동 해시 일치, 다른 tracked 내용 변경 0개, index·HEAD·브랜치 유지다. preservation-verification.json, move-verification.json |
| 문서 경로 검사 | PASS | PASS | 새 로컬 링크 누락 0개다. PC 절대경로는 23개에서 18개로 감소했으며 외부 경로는 실제로 읽지 않았다. preservation-verification.json |
| 실제 ESLint·Prettier API, TypeScript 입력, ignore·함수 glob 검사 | N/A: 실행 전 해당 보관 폴더 없음 | PASS | 보관본 6개 제외, 타입 입력 1,543개에 검토 파일 0개, 기존 활성 lint·format·tracked 업로드 정책 차이 0개다. isolation-verification.json |
| git diff --check 및 manifest 대조 | N/A: 시작 수정 없음 | PASS | 최종 변경 경로와 단일 원장을 대조하며, 사용자 staging을 생성하지 않는다. change.diff, MANIFEST.csv |

위 증거 파일은 모두 evidence 아래에 있다. 기존 실패(BASELINE_FAIL)는 실제 실행한 위 검사에서 확인하지 않았으며, lint 경고 7개는 실패와 구분한다. 조사 초기에 생성한 JSON 서식 문제와 로컬 검증 스크립트의 Windows ESM URL·minimatch 내보내기·PowerShell 날짜 문자열 비교 오류는 이번 조사 도구의 실패이며, 수정한 뒤 재검증했다. 원본 6개의 수정 시각을 UTC tick으로 대조했을 때 차이는 모두 0이며 ACL도 일치한다. 기존 제품의 실패나 사용자 파일의 변경으로 처리하지 않는다.

### 실행하지 않은 검증

| 명령·검사 | 상태 | 사유 |
| --- | --- | --- |
| pnpm db:check | NOT_RUN | 기존 rmSync로 임시 폴더를 삭제한다. 삭제 API를 우회하거나 스크립트를 수정하지 않았다. |
| pnpm test:coverage 및 전체 pnpm test | NOT_RUN | 커버리지의 기존 출력 갱신과 통합 시험의 파일 산출물·DB 작업을 피했다. 실제 실행한 도메인 범위만 PASS다. |
| pnpm test:e2e | NOT_RUN | webServer가 build를 실행하고, 기존 빌드·시험 결과를 정리·갱신할 수 있다. |
| pnpm test:e2e:platform | NOT_RUN | 위 부작용 외에도 인증 서비스·실제 시험 계정에 접근한다. |
| pnpm build 및 실행 smoke test | NOT_RUN | 기존 .next 산출물 정리·갱신과 현재 프로세스 영향 때문에 실행하지 않았다. 기존 빌드의 정적 검사는 수행했다. |
| pnpm audit --prod | NOT_RUN | 의존성 목록의 외부 전송을 피했다. 설치·lockfile 갱신도 수행하지 않았다. |
| pnpm test:scraping | NOT_RUN | uv가 의존성을 확보하는 경로이므로 이번 설치 없는 문서·경로 정리에 포함하지 않았다. Python 코드와 fixture는 그대로다. |
| 실제 Vercel 번들·배포 업로드 | NOT_RUN | 로컬 glob·ignore 정책만 확인했다. 배포 실행·환경·연동 설정 변경은 승인 범위에 없다. |
| Docker·문서 검색·임베딩 인덱서 | NOT_RUN | 저장소 안에 해당 설정이 없다. 외부 인덱서는 조사할 수 없고 Agent 검색 금지만 추가했다. |

이번 결과는 실행한 정리 범위의 검증이며, 개발 단계의 전체 품질 게이트 통과나 운영 반영 완료가 아니다. 실제 업로드·패키징 제외의 운영 검증은 배포를 수행할 사람이 확인해야 한다. 삭제 후보는 이동하지 않았으므로, 미검증 환경에 후보를 격리했다고 주장하지 않는다.

## 조사 범위와 남은 위험

대형 ignored 캐시, 설치 패키지 전체, DB, 백업, 실제 환경 변수 내용, 이미지·바이너리 내부는 읽지 않는다. 초기 전체 ignored 목록 조회는 경로 출력량이 과도하여 중단하고, 이후 루트 목록으로 범위를 제한했다. 하위 Agent 지침, Git submodule·tracked symlink 항목은 검색 결과 없었으며, Git LFS 설정은 기존 .gitattributes에 없다. 저장소 밖 DOCX와 다른 저장소, 외부 CLI 소비자는 조사하지 않는다.

현재 로컬 설정에서 문서 생성·검색·임베딩 인덱서와 Docker 정의는 확인하지 못했다. 따라서 Agent 지침에 검토 폴더를 검색·지식 출처에서 제외하도록 명시하고, 외부 인덱서가 있다면 사람이 별도 설정해야 한다. 실제 운영 배포·Python 번들·전체 build·전체 시험은 이번에 확인하지 않는다. 저장소의 기존 운영·수동 확인·태그 미완료는 이번 정리로 완료 처리하지 않는다.

## 사용자 승인 후 캐시 삭제

앞선 기록은 영구 삭제 금지 조건에서 수행한 정리 결과다. 이후 사용자가 '삭제 할꺼 삭제하자'로 삭제 실행을 요청했으므로, 재생성 가능한 캐시만 삭제하는 후속 작업을 진행한다. DB·환경·백업·원문·운영 증거·검토 원본은 이 승인의 삭제 대상으로 확대하지 않는다. 이 절의 결과가 앞선 캐시 HOLD 상태에 대한 후속 상태다.

### 삭제 전 계획

대상은 `.ruff_cache`, `tsconfig.tsbuildinfo`, `api/internal/__pycache__`, `test/python/__pycache__`의 4개 경로다. 파일 9개의 크기 합은 920,958바이트이며, Ruff의 생성 표식과 캐시 파일, TypeScript 증분 캐시, 원본 Python 소스가 존재하는 바이트코드다. 활성 문서·스크립트·코드의 직접 참조가 없고, 재분석 지점이 없으며, 각 파일의 독점 읽기에 성공했다. 프로젝트 경로·Ruff·TypeScript·수집 실행에 해당하는 프로세스는 조회 결과 없었지만, 프로세스 명령행만으로 모든 작업 디렉터리를 확정하지는 않는다.

정확히 조사한 개별 파일만 삭제하고, 경로·해시·수정 시각이 달라졌거나 새 파일이 생기면 해당 항목을 보류한다. 디렉터리는 비어 있을 때만 삭제하며, 저장소 경계 확인과 LiteralPath를 사용하는 PowerShell에서 수행한다. `.next` 등 실행·검증 산출물의 삭제 범위는 추가하지 않는다. 삭제 파일의 원문은 복제하지 않으며, 복구는 각 도구의 재생성 방법을 사용한다.

삭제 전에 REPORT·MANIFEST·RESTORE의 현재본을 기존 originals 아래 원래 상대경로로 보존했다. 삭제 전 파일별 해시와 크기는 `evidence/cache-deletion.json`에 기록한다. 자동 승인 검토가 Remove-Item 명령을 실행 전에 차단했으며, 반환 이유는 'blocked by policy'이고 추가 근거는 제공하지 않았다. 실제 삭제는 0개이며, 다른 삭제 API나 명령으로 우회하지 않는다.

안전한 후속 작업으로 위 캐시를 candidates 아래 원래 상대경로에 이동한다. 해시·시각·파일 목록이 달라지거나 경로 충돌이 있으면 이동을 보류한다. 이는 실제 삭제가 아니므로 디스크 용량 확보로 기록하지 않는다. 사용자는 candidates의 캐시만 직접 삭제할 수 있으며, originals와 정리 기록은 유지한다.

### 후속 실행 결과

캐시 4개 경로·9개 파일을 `_DELETE_REVIEW/20261003-232638/candidates/`에 이동했다. 원래 상대경로를 유지했고, 파일별 SHA-256·수정 시각이 모두 일치하며, 기존 ignored 정책도 유지했다. 실제 삭제 파일은 0개이고, 남은 원위치 HOLD는 19개 항목이다. originals에는 이전 원본 6개와 이번 기록 변경 전 REPORT·MANIFEST·RESTORE 3개를 합해 9개 파일을 보존한다.

Python 원본 3개의 구문 검사를 바이트코드 생성 없이 통과했고, `pnpm typecheck --incremental false`도 PASS다. 기존 소스·시험·스크립트·마이그레이션·lockfile의 해시도 유지했다. 원장·후보 파일의 해시와 Git 상태를 다시 대조한다. 별도 commit·push·배포·DB·환경 변경은 수행하지 않는다.
