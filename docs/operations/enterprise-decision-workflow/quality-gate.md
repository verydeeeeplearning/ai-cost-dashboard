# Enterprise 최종 공통 품질 검증

현재 상태는 **검증 진행 중**입니다. 개별 명령의 통과와 전체 candidate의 완료를 구분합니다. 실행 위치는 통합 worktree이며 실제 고객 연결·운영 DB·push·배포를 실행하지 않습니다.

각 명령의 시작·종료 JSON과 원본 로그는 `implementation-20261010/native/`에 보존합니다. 기존 전체 시험 성공은 이후 변경한 candidate의 성공으로 자동 이월하지 않습니다. source가 바뀌면 영향을 받은 검사와 최종 통합 검사를 다시 실행합니다.

| 명령 | 보존한 최신 근거 | 현재 최종 판정 |
| --- | --- | --- |
| `pnpm typecheck` | `enterprise-candidate-type-20261012-01` 통과 | 현재 candidate 통과 |
| `pnpm lint` | `enterprise-candidate-lint-20261012-01` 오류0·경고42 | 현재 candidate 통과 |
| `pnpm format:check` | `enterprise-candidate-format-20261012-01` 통과 | 현재 candidate 통과 |
| `pnpm lint:arch` | `enterprise-candidate-arch-20261012-01` 통과 | 현재 candidate 통과 |
| `pnpm db:check` | `enterprise-candidate-db-20261012-01` 0078 포함 통과 | 현재 candidate 통과 |
| `pnpm test:coverage` | 이전 DOM1196·Node6253 성공, coverage guard 중지 기록 보존 | 전체 coverage 미완료 |
| `pnpm test:e2e` | 실제 Next의 개별 D02/D03·공개 자료 여정 증거 | 원래 전체 E2E와 Enterprise 전체 화면 미완료 |
| `pnpm test:e2e:platform` | 기존 Clerk 시험 토큰 준비 1건 성공 | 실제 외부 Clerk의 전체 플랫폼 E2E 미완료 |
| `pnpm check:static` | `enterprise-candidate-static-20261012-01` 새 multi-axis·기존 archive 통과 | 현재 candidate 통과 |
| `pnpm build --webpack` | `enterprise-candidate-build-20261012-01` 전체 빌드190.64초 | 현재 candidate 통과 |
| `pnpm audit --prod` | `enterprise-candidate-audit-20261012-01` 취약점 없음 | 현재 candidate 통과 |

Coverage는 도메인·애플리케이션90%, 인프라80%, 프레젠테이션70%의 기존 기준을 유지합니다. 제품 소스나 시험을 제외하거나 기준을 낮춰 통과시키지 않습니다. Next 프레임워크 계층의 기존 coverage 제외와 E2E 책임도 유지합니다.

서식·lint에서는 고정 공개 원문·계산 archive·실행별 원본 JSON과 임시 검증 도구를 명시적으로 제외합니다. 이 자료는 strict parser·출처/hash·artifact 검사로 검증하며 formatter로 원본 bytes를 바꾸지 않습니다. 제품 소스·실제 시험·실행 설정은 검사 대상입니다.

## 현재 통합 검증의 별도 조건

- 정상 mock 기업 연동, 계산·선택·승인·예산·실행·실적·CSV 흐름을 같은 고정 근거로 대사합니다. 고객 모드의 합성 권한 시험을 실제 고객 도입 완료로 표시하지 않습니다.
- 원래180개와 후속40개, 총220개 기준은 각 assertion·독립 수치 근거·실제 실행·원천 권리·미확인 범위로 대사합니다. ID나 시험 이름의 일치만으로 PASS를 부여하지 않습니다.
- 실제 PostgreSQL의 경쟁·한도 예약·lease·rollback과 백업 이행·복원을 따로 확인합니다. 새 receipt 복원5건 성공은 나머지 기준 전체 성공이 아닙니다.
- 50개 업무·365일 자료·동시20의 조회 p95 조건을 검증합니다. 최근 rich95의 3개 fixture·warm3·동시1은 진단이며, D03 약3.7~3.9초로 1초 목표에 못 미칩니다. 작은 시험의 성공이나 준비 시간 감소를 전체 성능 성공으로 표시하지 않습니다.
- 전체11개 화면·8개 사용자 여정·키보드·모바일·200% 확대의 근거를 각각 확인합니다. 390px·1280px viewport 성공은 native200% 확대나 모든 화면 성공을 대신하지 않습니다.

시험 자료 상한은 2026-10-12 사용자 승인으로24GiB입니다. 일반352MiB·전체 빌드1GiB 예약, 최소 디스크 여유16GiB와 기존 자료 삭제 금지를 유지합니다. 세부 승인과 경계는 [현재 작업 지시](full-delivery-20261011/ACTIVE.md)를 따릅니다.
