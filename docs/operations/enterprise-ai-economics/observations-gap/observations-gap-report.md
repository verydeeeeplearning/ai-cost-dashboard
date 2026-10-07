# observations-gap 분기 보강 결과

요청한 d367d566d0f443f9a2e8aa7719015431cd2169f2에서 만든 별도 worktree와 codex/windows-enterprise-observations-gap 브랜치에서 새 시험 5파일·전용 fixture 1파일, 110개를 추가했습니다. 최종 owning 실행은 110 PASS / 0 FAIL / 0 SKIP입니다. 제품·공통 fixture·기존 시험·설정·lock 파일과 공유 진행 보고서는 변경하지 않았습니다.

기존 전체 native coverage의 미실행 슬롯 중 **application 97개, infrastructure 6개**가 새 실행에서 실제 hit를 기록했습니다. domain·presentation의 추가 슬롯은 0개입니다. 전체 임계값을 적용한 owning coverage의 종료 코드는 **1 / FAIL**이며, 최신 전체 회귀는 **UNRUN**입니다.

## 기준선과 대조 방법

통합의 최신 전체 원문은 35f28ba273defc577cb948b596393f8a83a9c3c6 고정 실행입니다. 664파일·6738시험 PASS / 2 SKIP / 시험 실패 0이고, application branches는 8015/9105 = 88.0285557386%, 부족 180개, infrastructure는 8154/10207 = 79.8863525032%, 부족 12개입니다. 전체 coverage 종료 코드는 1입니다.

[원문 branch 증거](observations-gap-branch-proof.json)는 source Git blob이 같고, native branchMap의 type·loc·locations 전체가 같으며, 같은 branchId/arm이 beforeHits=0 → afterHits>0인 경우만 추가 분기로 인정합니다. 임계값·include·exclude를 변경하지 않았습니다. 예전 coverage 폴더나 HTML 표시를 native hit의 대체 근거로 사용하지 않았습니다.

native 전체 기준선 SHA-256은 d2ab6d307e3da18fe6f669d9594b5d3d9c0f932a43b73b9acea47b41a02cca81입니다. [기준선 발췌](observations-gap-baseline-native.json), [owning 발췌](observations-gap-owning-native.json)에 13개 해당 파일의 branchMap+b를 보존했습니다. V8 provider는 5.0.2, Node는 22.20.0, pnpm은 10.29.2입니다.

전체 기준선과 worker 기준선 사이에는 다른 통합 변경과 lock 변경이 있습니다. 추가 실행을 인정한 13개 제품 파일의 Git blob은 모두 동일합니다. 전체 분모가 같고 이 추가만 합쳤다고 가정하면 application 부족 83개, infrastructure 부족 6개가 남습니다. 이는 native union의 하한에서 계산한 추론이며 **현재 전체 회귀 결과가 아닙니다.** 다른 작업자의 결과와 겹칠 수 있으므로 통합에서 실제 전체 실행으로 판정해야 합니다.

## 새 분기와 시험

| 제품 파일 | 추가 native 슬롯 | 새 시험의 검증 내용 |
| --- | ---: | --- |
| demo-observations.ts | 37 | 품질·매출의 가정 라벨, 원문/행/품질 상한, 엄격 필드, 상품 포함량·한도·문자열, 측정 날짜·담당 역할, 후속 이유, 검증된 실적 미리보기와 확정 이유 |
| demo-planning.ts | 9 | 취소 가능한 합성 계약의 해지 수수료, 재투입 사건 상한·책임·완료 기준·출발 업무·계획 근거·이전 사건 연결 |
| demo-economics.ts | 1 | 완료 0의 매출 0과 단위원가 unknown, 순 공수 동일·증가 표시 |
| enterprise-operations.ts | 12 | 직접 UoW 쓰기, 없는/다른 종류의 원천·identity, 일반 수정으로 재투입 사건 덮어쓰기 금지, 재배치 단계별 근거·claim, stale generation, 민감도 검증 보류, 감사 callback 누락 |
| observations.ts | 6 | 없는 측정 수입, 거절 CAS 실패/성공, 재거절, 없는 매출 수입 확정 거절 |
| service-outcomes.ts | 9 | 요구 조건 저장·정정·과거 개정 읽기·등록 감사, 없는 업무/정의/부모, 다른 업무의 개정 읽기 거절 |
| budget-actuals.ts | 13 | 구성요소·범위·예산 종류·환산 가정 검증, 없는/철회 예산, 비인증/없는 사용자, 기간 대응 충돌·조회, 100개 저장/101번째 quota |
| evaluate-economic-value.ts | 7 | 비용·측정·가치 각각의 typed synthetic 전파, 고객 계약 payload의 assumed basis, 전액 미입수의 knownPartial=null·ROI 보류 |
| import-throughput-measurements.ts | 3 | 실제 CSV parser의 윤년과 최신 관측일, 공개 고정 기준정보 번들 유지 |
| enterprise-observation-unit-of-work.ts | 1 | 고객 enum의 근거 sourceKind를 현재 권한 projection으로 검증 |
| actuals-repository.ts | 1 | 없는 기간 대응 반환 |
| enterprise-measurement-repository.ts | 3 | 측정 수입 거절의 generation·상태 CAS |
| user-repository.ts | 1 | 현재 DB에 없는 사용자 읽기 |

[관측·운영 DB 시험](../../../../test/integration/db/enterprise/observations-gap-application.test.ts)은 35개, [실적 기간 대응 DB 시험](../../../../test/integration/db/observations-gap-actual-periods.test.ts)은 17개, [합성 명령 시험](../../../../test/unit/application/enterprise/observations-gap-demo-commands.test.ts)은 46개입니다.

저장 실패 전후에는 운영 identity·불변 개정, 결과 정의·요구 조건, 측정 수입·dataset·고정 개정, 감사의 실제 SQL row를 비교합니다. 거절한 요청은 기존 자료와 감사를 보존합니다. 측정 거절 성공은 rejected/generation=1과 등록된 enterprise.measurement.rejected 감사 1개를 확인합니다. 요구 조건 정정 뒤 과거 개정이 그대로 읽히고 enterprise.requirement_revised 감사가 기록됩니다. 실적 기간 대응은 실제 production 저장·감사를 100번 수행한 뒤 101번째 quota 오류에서 저장 자료를 보존합니다.

독립 기대값도 사용합니다. 11월 전환·중첩 0·취소 가능 조건은 10월 기존 1,000,000 + 신규 700,000×2 + 전환 1,000,000 + 해지 250,000 = 3,650,000원이며 증분 650,000원, 전환 후 기존 계약의 잔여 지급 의무 0입니다. 대체 경로 수요는 20,000 = 처리 15,000 + 대체 5,000이고 품질 차이를 유지합니다.

## 검증 범위와 상태

| 검증 | 상태 | 근거 |
| --- | --- | --- |
| 새 owning 시험 5파일·110개 | PASS | [시험 JSON 발췌](observations-gap-test-results.json), [정확한 명령·시간·exit](observations-gap-command.json) |
| 전체 typecheck | PASS | [로그](observations-gap-typecheck.log) |
| lint:arch | PASS | [로그](observations-gap-arch.log), 1516모듈·7625의존성 위반 0 |
| 새 TS 6파일 scoped eslint | PASS | [로그](observations-gap-eslint.log) |
| 새 시험·보고서 format | PASS | [로그](observations-gap-format.log) |
| owning coverage의 원래 전체 임계값 | FAIL | [로그](observations-gap-native-coverage.log), 전체 source를 포함한 부분 실행 |
| 최신 전체 회귀·전체 coverage gate | UNRUN | 통합 실행 필요 |
| Native PostgreSQL·실제 브라우저·build/E2E | UNRUN | 이번 시험 보강에서 실행하지 않음 |
| 실고객 연동·운영 DB·실제 모델 호출·외부 발송 | UNRUN | 현행 보류 범위 |

자료는 **mock(합성)**입니다. 권한·저장·불변 개정·감사 구현은 **actual production 코드**를 격리한 메모리 PGlite clone과 실제 numbered migration에서 실행했습니다. current-access나 감사 포트·repository를 가짜로 성공 처리하지 않았습니다. 공개 고정 가격·성능·환율은 대체하지 않았으며, rate 시험은 명시한 사용자 환산 가정의 입력 검증입니다. 합성 모델·공수·매출을 고객 실현 효과로 승격하지 않습니다.

E06-1/2/4/6 및 운영 노동·수요·재배치의 기존 구현에 새 반례를 보강한 결과입니다. 180개 수용 기준이나 E06 전체 인수 완료를 다시 판정한 결과는 아닙니다.

## 남은 검증과 통합 의존성

[분기 증거](observations-gap-branch-proof.json)의 remainingOriginalZeroSlots는 이번 native 실행에서 닫히지 않은 슬롯을 UNRUN_NATIVE_SLOT로 기록합니다. Economic1의 typed synthetic 전파·전체 금액 미입수를 새 시험에서 보강했습니다. 남은 Economic1 슬롯은 branchId/arm 2/0(65행), 4/0(81행), 12/0(104행), 18/1(154행), 39/0(255행)이며 고정 source integrity·계산된 행 filter의 fallback·저장 CAS입니다. 기존 경제성 시험의 성공을 새 branch hit로 계산하지 않았습니다.

상품 범위 guard·지원되지 않는 최종 명령 arm처럼 선행 allowed-scope/kind 검증으로 차단되는 경로, 문자열 split의 첫 칸 fallback, 고정 계약의 알려진 비용을 unknown으로 바꾸는 경로를 위해 JS 전역이나 repository 결과를 조작하지 않았습니다. 동일 transaction에서 보호되는 고정 참조·CAS 경로도 강제 성공/실패 mock으로 채우지 않았습니다. 해당 슬롯을 통과로 바꾸려면 실제 도달 가능성이나 정확한 application port 계약에 따른 별도 의미 있는 시험이 필요합니다.

통합 담당은 이 로컬 커밋을 취합한 뒤 최신 전체 회귀를 실행해야 합니다. 추가 product/schema/composition 연결 변경은 없습니다. 원본 Desktop, 다른 worktree, 서비스/프로세스/DB, 전역 설정은 변경하지 않았습니다.

시험 JSON의 coverageMap은 별도 native 증거와 중복되어 발췌 파일에서만 생략했습니다. 원문은 .data/observations-gap/test-results.json에 보존하고 원문 SHA-256과 경로를 발췌·명령 JSON에 기록했습니다. 시험별 이름·상태·기대 결과·시간과 실제 native branchMap+b를 보존합니다.

텍스트 로그는 UTF-8 LF·줄끝 공백·마지막 줄바꿈을 정규화했습니다. observations-gap-log-sources.json에 정규화 전 원문과 제출본의 SHA-256을 각각 보존했습니다.

## 추가 요청 이후 고정한 결과

경제성 시험 5개와 실제 처리량 CSV 날짜 시험 7개를 더해 110개가 모두 통과했습니다. Economic1은 원가 54,500,000원·가치 초안 60,000,000원 → 순편익 가정 5,500,000원·투자 가정 10,000,000원 대비 0.55를 고정 저장·재조회·엄격 parser로 재현합니다. 비용만/측정만/가치만 합성인 세 경우의 전파와 각 flag=false인 고객 계약 payload의 논리 분기를 구분합니다. 모든 물리적 자료는 mock이고 가치 상태는 draft·basis=assumed로 유지합니다. 사용자 입력 가정과 합성 자료를 재무 확정이나 실제 고객 효과로 승격한 결과가 아닙니다.

원가 금액 전액 미입수에서는 amount=null·knownPartial=null·COST_INCOMPLETE·ROI 보류를 고정합니다. 포함 비용 행은 같은 경제적 사건을 보존합니다. 실제 CSV parser는 2024/2000년 2월 29일을 허용하고 2100년 2월 29일과 없는 달을 행 오류로 반환합니다. frontier의 나중 관측일도 갱신합니다. 공개 고정 기준정보는 2026-06-workbook 번들 원문을 그대로 사용했습니다.

[정확한 잔여 application 파일·슬롯](observations-gap-remaining-application.json)은 담당 영역의 원래 미실행 branchId/arm/전체 loc·armLocation·owning hit를 보존합니다. 총 40개입니다: demo-economics 2, demo-observations 3, demo-planning 1, enterprise-operations 6, evaluate-economic-value 5, observations 15, service-outcomes 3, actuals-export 2, budget-actuals 2, import-throughput-measurements 1. 이는 담당 파일 잔여이며 전역 부족 180개와 같은 집합이나 분모가 아닙니다. 일부 empty-location else arm은 정상 동작 시험이 통과해도 native hit가 0이어서 PASS로 계산하지 않았습니다.

추가된 시험: [경제성 provenance](../../../../test/integration/db/enterprise/observations-gap-economic-provenance.test.ts), [실제 CSV 날짜](../../../../test/unit/application/enterprise/observations-gap-throughput-dates.test.ts), [전용 경제성 fixture](../../../../test/support/observations-gap-economic-fixture.ts).
