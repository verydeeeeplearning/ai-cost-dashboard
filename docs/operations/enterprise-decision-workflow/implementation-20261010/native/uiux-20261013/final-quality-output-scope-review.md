# 후속 전체 품질 출력·복원 범위 검토

2026-10-14 읽기 전용 준비 조사입니다. source149 기준의 부모 E2E를 유지했습니다. src/test/output을 수정하지 않았으며 시험·서버·빌드·DA를 실행하지 않았습니다. 비밀 파일은 열지 않았고 설정 이름·test prefix 검사 코드만 확인했습니다.

## Coverage

현행 `output/token-supply-chain-final-quality-20261013/run.py:12`의 FIXED_COVERAGE는 다음 기존 고정 산출물 3개입니다.

1. `output/playwright/phase7-backup.aicdb`
2. `output/playwright/phase7-backup-check.json`
3. `.omc/reviews/phase2c-1-performance.json`

writer를 각각 `test/integration/db/backup-restore.test.ts:71~73`, `test/integration/db/catalog-read-performance.test.ts:64`에서 확인했습니다. adapter는 실행 전 원문 bytes를 고유 run/preserved에 보존하고, 실행 뒤 생성 bytes도 별도로 보존한 뒤 원래 bytes를 복원합니다. 원래 없던 정확한 파일만 생성본을 먼저 보존하고 제거합니다. workspace 밖 경로·symlink를 거부하고, 기존 보존본 덮어쓰기는 xb로 차단합니다. 마지막 restored bytes를 원문과 대조합니다. `try/finally`는 g.execute의 정상 종료·오류 뒤 복원을 수행합니다.

Vitest JSON·coverage report는 `ADAPTER/native/{runId}`에 기록하며 run 디렉터리 생성은 exist_ok=False입니다. V5_EVIDENCE_DIRECTORY도 그 run의 `v5-restore`로 지정합니다. `test/support/v5-fixed-format-fixture.ts`와 두 v5 restore 시험이 해당 변수를 사용하므로 기존 `docs/operations/enterprise-ai-economics/v5-format-restore`를 덮지 않습니다. 이 조사에서 관련 선행 설명은 `docs/operations/enterprise-ai-economics/v5-restore-reader-fix/README.md:27`을 재사용했습니다.

**주의:** 위 3개는 시험 도중 잠시 원래 경로에서 쓰인 뒤 복원되는 구조입니다. 다른 coverage/backup writer와 병렬 실행하면 타인의 변경을 원문으로 덮을 수 있으므로 부모의 직렬 실행 경계를 유지해야 합니다. runner 자체를 강제 종료하면 finally 실행을 보장할 수 없으며, 그 경우 preserved before/after와 restoration receipt를 확인하기 전 소스·고정 산출물 복원 완료를 선언하면 안 됩니다. 현재 adapter 계약의 누락으로 확정한 새 writer는 없습니다. 광범위한 출력 경로 추가를 권하지 않습니다.

## Platform: 실제 사용할 adapter와 기존 runner의 차이

실제 후속 명령은 최종 품질 adapter의 `platform-runner.mjs`와 `platform-isolated.config.ts`입니다. 기존 `output/enterprise-decision-implementation-20261010/platform-*` 파일을 바로 실행하는 경로로 혼동하지 않습니다. adapter self-check는 기존 runner와 config 경로 한 곳만 다른지 확인합니다. 최종 config는 기존 config보다 run/dist/Chromium/서버 수·명령/worker 수를 추가로 검증하고 두 서버 모두 reuseExistingServer=false를 명시합니다.

출력은 다음과 같이 고유 실행에 묶입니다.

| 범위 | 실제 경로 |
| --- | --- |
| Next build | `.data/enterprise-test-runs/{runId}/platform-build` |
| Playwright 결과·JSON | `docs/operations/enterprise-decision-workflow/implementation-20261010/native/platform-{runId}/{results,playwright-results.json}` |
| 명시적 화면 캡처 | `.data/enterprise-test-runs/{runId}/platform-captures/<기존 phase 이름>` |
| 설정 보존·복원 기록 | 최종 adapter의 `native/{runId}/preserved` |

platform capture 시험들은 PLATFORM_TEST_CAPTURE_ROOT를 사용하며 runner가 고유 root를 설정합니다. 기본 `captures`와 base config의 `test-results-platform` 대신 위 고유 경로를 사용합니다. 기존 build/report 디렉터리가 있으면 실행 전 거부하며 UUID별 output으로 분리합니다. 고유 capture root는 UUID 계약과 고유 run 생성에 의존합니다. 원래 phase 이름과 캡처 파일명은 run 내부에서 유지됩니다.

## 포트·설정·복원

플랫폼 포트는 Next **3200**, memory DB **5434**입니다. DB는 기존 명령 `pnpm db:local --memory --port 5434 --max-connections 3`, Playwright workers2, 서버 DB pool1을 유지합니다. 최종 config는 reuseExistingServer=false이므로 다른 소유 listener를 재사용하지 않습니다. 보호 포트3192/3193을 연결하거나 종료하는 명령은 조사 범위에서 없습니다. 포트3200/5434 점유를 소스만으로 확인하지 않았으며, 사용 중이면 실패로 남기고 기존 서버를 종료해서 비우면 안 됩니다. 별도 포트 변경은 baseURL·DB·시험 fixture 계약을 함께 검토할 일이므로 이번 준비 조사에서 제안 확정하지 않습니다.

부모 adapter는 platform 실행의 `tsconfig.json`, `next-env.d.ts`를 before/after 보존·finally 복원합니다. 고유 dist를 NEXT_DIST_DIR와 TSC_FINAL_PLATFORM_DIST_DIR 양쪽에 전달하고 config가 일치를 assert합니다. base의 `.next-platform` 대신 고유 platform-build를 사용합니다. 복원 범위는 이 두 소스 설정이며, 생성한 build/capture/report와 memory DB 자료를 과거 설정처럼 덮거나 삭제하지 않습니다. 정상 서버 종료 증거는 실제 실행 후 따로 확인해야 합니다.

runner는 필수 설정 이름 7개와 존재 여부, Clerk `sk_test_`/`pk_test_` prefix를 검사합니다. 로그와 결과 JSON은 설정값·Clerk key·token을 scrub합니다. base config도 필수 이름을 검사하고 로컬 플랫폼 env 파일이 있을 때 읽는 코드가 있습니다. 본 검토는 어떤 env 파일의 내용도 읽지 않았고 설정값·계정·연결 비밀을 기록하지 않았습니다. 실제 인증 readiness나 계정 준비 완료는 소스 검사로 대신하지 않습니다.

## 판단과 최소 조치

현재 지정한 coverage 고정 산출물·V5 출력과 최종 platform 결과·build·capture·설정 복원 범위에서 **새로 확정한 기존 경로 덮어쓰기 누락 또는 보호 포트 조작 결함은 없습니다.** 따라서 이번 검토만으로 제품·runner patch를 추가할 근거가 없습니다. 부모는 직렬 실행, 포트 점유 시 중단, 실행 후 원문 복원 receipt·서버/DB 종료 확인을 유지해야 합니다. guard로 종료된 결과·미실행 인증을 PASS로 바꾸지 않습니다.

검토 시점 SHA256: 최종 run.py `5ab41aa63b0326f5157cba062424796ca8b95877eaf5d95774a921e7886d3901`, platform-isolated.config.ts `72d377de223ebe300a23a1e831217ca9b907da623ab4e1a535346fca578170d4`, platform-runner.mjs `fe04aabcc7be8e4b22a5e8fb6c573a12ab577a49625e996e895aea7c75ad56c0`입니다. 이 hash는 현재 읽은 adapter 식별값이며 전체 source149의 독립 동일성 검증은 아닙니다.
