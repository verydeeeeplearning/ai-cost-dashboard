# Evidence gap 추가 검증 결과

기존 전체 측정에서 실행되지 않은 branch arm **48개(application 30, infrastructure 18)**를 새 시험으로 실행했다. 신규 55시험과 기존 회귀를 합친 **16파일 180시험 PASS**이며, 동일 8소스에 대한 영역별 coverage 기준도 PASS다. 최신 전체 저장소 coverage는 **UNRUN**이다. 여기의 180시험은 제품의 180수용 기준과 다른 수치다.

## 변경 범위와 기준선

- 전용 branch: `codex/windows-enterprise-evidence-gap`
- 전용 checkout: `d367d566d0f443f9a2e8aa7719015431cd2169f2`
- 원래 전체 측정: `35f28ba273defc577cb948b596393f8a83a9c3c6`
- 원래 전체 native coverage SHA256: `d2ab6d307e3da18fe6f669d9594b5d3d9c0f932a43b73b9acea47b41a02cca81`
- 제품 소스, 기존 시험, 공통 fixture, 설정, migration 및 공식 진행 기록은 변경하지 않았다. 새 시험 4개, 전용 support 1개와 이 보고서 자료만 추가했다.

원래 전체 실행은 664파일 PASS/1 SKIP, 6738시험 PASS/2 SKIP/0 FAIL이었다. coverage 부족분은 application branch 180개, infrastructure branch 12개였다. 이 실행과 현재 checkout의 선정 8소스는 byte 단위로 같고 native V8 branch map도 같다. `evidence-gap-branch-delta.mjs`가 두 git revision의 소스, 현재 파일, 세 coverage의 branch map을 검증한 후 원래 전체 실행에서 hit=0인 arm만 센다.

원래 전체 coverage의 해당 8개 record를 `evidence-gap-native-baseline.json.raw`에 추출했다. 이 subset은 전체 native 파일 자체가 아니며, 전체 원문 hash는 `evidence-gap-baseline.json`에 보존했다. before/after native JSON은 확장자에 `.raw`만 붙여 원문 bytes를 보존했다. 로그는 terminal 끝 공백과 줄바꿈만 정규화했다.

## 새 시험 55개

| 파일 | 시험 | 확인한 경계 |
| --- | ---: | --- |
| `evidence-gap-manifest.test.ts` | 11 | 잘못된 필드·용도/중복/101입력 거부, 고정 원천 누락, 입력 순환, 257노드 한도, 중복 권리 확인 축약, applicability 고정 ID/hash 및 응답 직전 접근 회수 |
| `evidence-gap-current-access.test.ts` | 16 | unavailable/withdrawn/superseded/restricted 표시, denied/unconfirmed 구분, 예상 밖 오류 전파, supportedZero 경계, 최신 alias 거부, 공개 참고 목적·고정 개정, 추출 권리/수동 검토, 조직 권한과 verified_email 경계 |
| `evidence-gap-audit-display.test.ts` | 9 | 사라진 작성자/7종 대상의 현재 표시, 구형 audit와 계산 이력 구분, project/scenario 포트 없는 identity UoW |
| `evidence-gap-storage-integrity.test.ts` | 19 | 정상 고정 사슬, 17종 payload/SQL 행/상태/권리/원문 저장 무결성 반례, 잘못된 최초 identity/source insert 사전 거부 |

신규 시험은 실제 domain/use-case/Drizzle repository/strict parser를 실행하고 외부 포트에는 타입이 있는 합성 fixture를 쓴다. 저장소 손상 반례는 SQL.execute 포트가 가짜 행을 반환한다. SQL SELECT만 실행하고 실제 DB 행이나 trigger를 훼손하지 않는다. 기존 PGlite evidence 회귀 17시험도 함께 PASS했다.

고객 모드 자료는 합성이고 실제 고객 연동은 UNRUN이다. 공개 환율 참고 단위 시험의 reader 응답은 명시적 합성 포트이며, 기존 실제 공개 고정 자료/fixture는 그대로 사용하고 수정하지 않았다. 운영 DB, 외부 발송, 실제 모델 호출 및 배포를 실행하지 않았다.

## 실제 branch 증가분

| 제품 소스 | 원래 전체 미실행 | 새로 실행 | 선정 소스에 남은 미실행 |
| --- | ---: | ---: | ---: |
| `application/enterprise/access.ts` | 2 | 2 | 0 |
| `application/enterprise/evidence-access.ts` | 1 | 1 | 0 |
| `application/enterprise/resolve-input-manifest.ts` | 7 | 7 | 0 |
| `application/enterprise/use-cases/list-required-evidence.ts` | 6 | 6 | 0 |
| `application/enterprise/use-cases/review-document-extraction.ts` | 1 | 1 | 0 |
| `application/enterprise/use-cases/review-public-reference.ts` | 3 | 3 | 0 |
| `application/platform/use-cases/organizations/list-audit-events.ts` | 11 | 10 | 1 |
| `infrastructure/db/repositories/enterprise-evidence-repository.ts` | 72 | 18 | 54 |
| 합계 | 103 | **48** | 55 |

각 arm의 branch ID, arm 번호, 위치, 소스 행, 원래 전체/before/after hit는 `evidence-gap-branch-delta.json`에 있다.

같은 checkout에서 기존 12시험 파일만 실행한 before와 새 4파일을 포함한 after 사이의 증가는 52개(application 33, infrastructure 19)다. 이 중 4개는 원래 전체 실행의 다른 시험에서 이미 실행했으므로 전체 부족분 감소에 더하지 않았다. 소유 회귀에서 이전에 실행한 arm의 손실은 0개다.

| 동일 8소스 범위 | before | after | 결과 |
| --- | ---: | ---: | --- |
| application branch | 135/173 (78.03%) | 168/173 (97.10%) | 기존 90% 기준 PASS |
| infrastructure branch | 321/424 (75.70%) | 340/424 (80.18%) | 기존 80% 기준 PASS |
| 합계 branch | 456/597 (76.38%) | 508/597 (85.09%) | +52 arm |
| statement | 387/474 (81.64%) | 418/474 (88.18%) | 영역별 기준 PASS |
| line | 372/428 (86.91%) | 395/428 (92.28%) | 영역별 기준 PASS |
| function | 69/69 (100%) | 69/69 (100%) | 영역별 기준 PASS |

before는 12파일 125시험 PASS였지만 coverage 부족으로 exit 1이었다. after는 16파일 180시험 PASS, exit 0이다. `coverage.include`는 증가분 대사를 위해 동일 8파일로 한정했고 기존 threshold 설정은 변경하지 않았다. before 21.18초, after 19.46초의 출력과 정확한 명령은 `before.log`, `after.log`, `evidence-gap-commands.json`에 보존했다.

## 검사와 남은 일

| 검사 | 상태 |
| --- | --- |
| 신규 55시험 및 owning 180시험 | PASS |
| 같은 8소스의 영역별 coverage | PASS |
| 전체 TypeScript `pnpm typecheck` | PASS |
| 신규 fixture/시험 5파일 scoped ESLint | PASS |
| `pnpm lint:arch` | PASS: 1516 modules, 7625 dependencies |
| `pnpm graft:map` | PASS |
| 새 코드/보고서 format 및 branch 대사 script | PASS |
| 최신 통합 revision 전체 coverage | **UNRUN** |
| 180제품 수용 기준 전체 완료 판정 | **UNRUN** |

원래 전체 측정의 고정 분모에 이번 48개를 합한 계산은 application 8045/9105(88.3580%, 추가 150개 필요), infrastructure 8172/10207(80.0627%, 추가 0개 필요)다. 이는 과거 측정에 대한 합산 계산이다. 전체 소스가 변경된 최신 통합 revision의 gate PASS를 뜻하지 않는다. 통합 담당이 다른 소유자의 시험과 함께 전체 회귀/coverage를 재실행해야 한다.

선정 application에 남은 1 arm은 membership 표시에서 `string.split(':').at(-1)`의 undefined 결과다. 유효한 string을 split하면 배열은 비지 않으므로 해당 결과를 만들기 위해 내장 함수를 바꾸거나 잘못된 runtime 타입을 주입하지 않았다. infrastructure에 남은 54 arm의 위치도 delta JSON에 남겼다. 다른 application 영역은 다른 소유자의 작업 범위다.

재현:

```powershell
# native JSON 보존 파일과 현재 소스를 대사하여 delta JSON을 생성한다.
node docs/operations/enterprise-ai-economics/evidence-gap/evidence-gap-branch-delta.mjs
# 시험/coverage 정확한 명령은 evidence-gap-commands.json의 before/after 필드를 사용한다.
```

의존성은 원본 store를 읽어서 전용 store로 복사한 뒤 offline frozen install로 준비했다(download 0). 원본 store와 전역 설정을 변경하지 않았다.
