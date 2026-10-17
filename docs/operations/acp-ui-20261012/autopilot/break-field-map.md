# ACP break-ui 필드와 검증 경계

2026-10-12 개발 검증입니다. `break-ui`와 `korean-plain-writing` 기준을 적용했습니다. 실제 presentation 컴포넌트에 합성 표현 fixture를 주입합니다. 고객 API·저장·승인·지급 호출은 없습니다. Next 라우팅·서버 데이터 조회·평가 계산을 검증한 결과가 아닙니다.

| 화면·필드 | 원본 | 타입·허용 범위 | 선택 여부·시험 값 |
| --- | --- | --- | --- |
| Shell 제목 | dto.title | string, DTO 자체 제한 없음. 안건 이름은 domain/decision-case.ts:197 및 persistence/decision-case-schema.ts:157에서 100자 | 필수. 긴 한국어·라틴 복합 이름 |
| 조직 표시 | organizationLabel | string, presentation prop 제한 없음 | 선택. 긴 아시아·태평양 공동 운영 조직명 |
| 기간 표시 | dto.periodLabel | string, 제한 없음 | 필수. 비교 period와 같은 날짜·시간대 |
| 자료 모드 배지 | dto.dataMode | demo/customer enum | 필수. demo만 사용하며 합성 표시 유지 |
| 검토 문맥 요약 | context.service.name | string. 업무 이름 제한은 service 계약 확인 필요 | 선택. 긴 이름/기본 이름 |
| 조직·업무 식별자 | context.scope.organizationId, service.entityId | UUID 계약 | 선택. 유효 UUID만 사용 |
| 문맥 기간·시간대 | context.period | ISO start/end, IANA zone | 선택. 원본 fixture의 UTC 기간 |
| 기준 대안 | context.baseline.baselineAlternativeRevisionId | UUID 또는 null | 선택. 대안 UUID/미선택 표현은 원본 구현 유지 |
| 금액 기준·통화 | context.boundary | recognitionBasis enum/reportingCurrency string | 선택. period_cost/KRW, disabled 원본 흐름 |
| 기준 전환 설명 | published.basis 유무 | 고정 UI 문구 | 기존 provider 유지. 서버 경계 개정 없음 |
| 편집 상태 | statusLabel | string, 제한 없음 | 선택. 인건비·공유 자원 배분 근거 미확인 |
| 고정 버튼 | action.label, action.disabled | string/boolean, 제한 없음 | 선택. 긴 명령 설명, disabled |
| 연결 사유 | dto.actions.freeze.reason | string, DTO 제한 없음 | 필수. 긴 비용 미확인 설명 |
| 탭·내비게이션·브랜드 | tabs[].label/href, activeArea 및 고정 문구 | tab string 배열, area enum | 탭 두 개. 앵커 facade 사용. 링크 서버 이동 없음 |
| 알림 제목·이유 | notifications.items[].title/reason | string, AcpNotification에 최대 길이 없음 | 필수. 긴 복합 이름·연속 식별자·Jo·CJK 혼합 |
| 알림 시각·기한 | occurredAt/dueAt | optional string, UI에서 원문 표기 | ISO UTC 오프셋/미제공 행 혼합 |
| 알림 관련 링크·버튼 | href/actionLabel | optional string. internalHref는 `/` 경로만 허용 | 긴 label. 개발 fixture의 앵커는 원본 검증에서 숨김 |
| 알림 범위·상태·메시지 | scopeKey/status/message/items | ready/loading/error/restricted/unavailable | ready·empty·one·1000·loading·error·restricted. unavailable는 제품 기본 흐름으로 별도 확인 필요 |
| 시작·가이드 내용 | screen/mode enum으로 선택한 고정 title/steps/copy | D02/enterprise | 내용은 fixture로 바꾸지 않음 |
| D02 목적 | view.decisionCase.revision.purpose | string, domain/decision-case.ts:198 최대 2000자 | 긴 현실적 비용 범위 설명 |
| 대안명·식별자 | decisionCase.alternatives[].name/id, table[].alternativeRevisionId | 이름 최대100자, UUID | 0/1/4/1000행. 개별 UUID |
| 비용 | table[].cost | calculated Decimal string+currency/unknown/not_applicable tagged union | 123456789012.90 KRW/0/-42.50/미확인 일부 금액 |
| 비용 그래프·축·근거 버튼 | decisionCostChartBars(cost), pointId, comparability | Decimal 파생 좌표/UUID/차이 enum 배열 | 양수·0·음수 공동 축. 근거 콜백만 기록 |
| 품질·측정 범위 | quality.value/measurement/counts/sampleMethod/syntheticDependency | nullable 수치·Decimal count·sample enum | 원본 fixture의 미확인 유지. 임의0으로 대체하지 않음 |
| 제약 조건 | quality.constraintResults + revision.constraints | required boolean/status enum/kind enum | 원본 시험 fixture 보존 |
| 비용 순위·평가 명령 | summary.fullTcaRanking, actions[], busy | 배열/actionId enum/boolean | 순위 미확인·평가 disabled/loading. 실제 평가 호출 없음 |
| 최신성·원천 수 | freshness.headChanged/dataThrough/sourceStatus/sourceCount/hasMore/evaluationCreatedAt | bool/nullable ISO/enum/nullable number | 과거 평가 경고+원천 미확인. 기간·시각 원본 유지 |
| 추가 분석·설정 | analysis/modelCosts ReactNode | optional slot | 미제공 상태만 시험. 상세 분석 별도 영역은 대상에서 제외 |

## 환경과 의존성

- `output/acp-break-ui-20261012/entry.tsx`는 EnterpriseShell, AcpHeaderTools, DecisionWorkspaceScreen 및 원본 CSS/token을 그대로 가져옵니다.
- Node에서 `test/support/decision-workspace-screen.ts`를 실행해 demo.json을 만들었습니다. SQL·HTTP fixture를 실행하지 않았습니다. shell의 조직·업무 문맥은 표현용 합성 값이며 서버 저장 관계 검증을 대신하지 않습니다.
- 기존 `output/main-ui-reuse-20261010/link-preview.tsx`만 Next Link facade로 재사용합니다. 기존 ShellContext provider를 사용합니다. 훅 facade 추가는 없습니다.
- root-font를 확대하는 경우 **텍스트 확대**로 기록합니다. 브라우저 200% zoom과 동일하게 취급하지 않습니다.
- 1000행은 decision-case-schema.ts:173의 alternativeRevisionIds 최대1000 근거입니다. 전체 후보 로딩 성능과 실제 서버 응답 크기는 검증하지 않습니다.
- 번들과 개발 harness의 별도 TypeScript 검사를 통과했습니다. 브라우저 관측 전에는 CSS 추론을 실제 깨짐으로 기록하지 않습니다.

## 실행

저장 guard runner와 browser 사용 순서를 root와 조율한 뒤 127.0.0.1의 별도 포트로 시작합니다. 자료 보존과 24GiB 상한을 적용하며 소유 PID만 종료합니다. 2026-10-12 서버를 `http://127.0.0.1:3202/`에 시작했습니다. Vite listen PID는 88168이며 `Stop-Process -Id 88168`로 자기 서버만 종료합니다. 시작 시 측정은 break-server-start.json, PID 기록은 break-server-pid.json에 있습니다.

상태: Demo data / Worst case / Empty / One / 1,000 rows / Loading / Error / Restricted. 선택은 `?data=`에 유지합니다. 개발 토글의 CSS는 토글 자체에만 적용하며 제품 결함을 가리는 스타일은 없습니다.

