# 78개 수용 기준 최종 증거 초안

이 문서는 부모의 최종 원장 수정을 위한 제안입니다. 제품·시험·서버·DB를 실행하거나 수정하지 않았습니다. 원 acceptance.json과 task-ledger, 이전 검토 보고서는 보존했습니다.

현재 제안은 verified_local 49개, pending 29개입니다. 실패한 시도의 수리 후 재검증이 남은 경우 pending으로 두고 최신 FAIL을 JSON에 보존했습니다. 제품 결함의 현재 FAIL로 추정하거나 수리만으로 PASS로 승격하지 않았습니다.

functional04는 11개 중 8개 PASS입니다. integration 6개·mixed 1개·403 1개의 해당 시험만 사용합니다. recovery05의 4개 PASS는 앞선 recovery 3개 FAIL을 대체합니다. layout02는 실제 Chrome 200%와 S/D02/X01의 5개 폭×2개 테마, 공통 D03/D04/Public/Main을 확인합니다. names 4개 PASS와 hostile 2개 FAIL은 같은 실행에서 구분합니다. hostile은 DB가 없는 표시 stub이므로 권리·저장 증거가 아닙니다. postwrite 8개 파일·49개 PASS와 독립 pass3의 CLEAR/APPROVE를 전체 품질 인증으로 확대하지 않습니다.

## 소스 시점 주의

원실행 source-manifest와 현재 hash의 차이는 JSON sourceManifestAudits에 기록했습니다. 비교한 최근 실행의 제품소스 차이는 없지만 테스트/fixture는 일부 변경됐습니다. 특히 layout02의 native-zoom 시험과 functional04의 integration/mixed/recovery 시험이 이후 수정됐습니다. 원로그의 PASS는 그 시점의 범위이며 새 assertion을 통과한 것처럼 기록하지 않습니다. API 45개·D02 11개·UI 17개·DOM 1396개의 이전 실행은 source-manifest가 없으므로 현재 전체 동결 소스의 재실행 증거로 쓰지 않습니다. 기준별 시험명과 현재 소스 검토를 제한된 범위에서 연결합니다.

## 기준별 제안

정확한 given/when/then 원문, 증거 경로·시험명·검증 범위와 남은 차이는 JSON에 있습니다. 아래 표는 같은 내용을 요약합니다.

| 기준 | 제안 | 검증 범위·남은 차이 |
| --- | --- | --- |
| UXA-001 기준선 보존 | verified_local | 미커밋 포함 기준선 기록·보호 대상 확인입니다. |
| UXA-002 화면 구분 | verified_local | S 11개 경로와 현대 D02/X01 경계를 확인했습니다. |
| UXA-003 기존 실패 보존 | verified_local | 기존336/41/3을 UI 완료율로 바꾸지 않는 문서 경계입니다. |
| UXA-004 상한 준수 | pending | 정상 preflight 기록은 있으나 실패한 guard 뒤 무실행의 실제 관찰은 별도입니다. |
| UXA-005 소유 실행 | pending | 사전 소유 경계가 있으나 모든 process/DB 비간섭의 최종 종료 대사가 남습니다. |
| UXA-006 고정 검사 범위 | pending | 새 계획 범위는 있으나 최종 DA 실행·판정이 아직 없습니다. |
| UXA-007 세 형식 계약 | verified_local | 전용 reader 세 형식·원래 지문/개정을 SQL HTTP에서 확인했습니다. 고객 연결 증거는 아닙니다. |
| UXA-008 scope cursor | verified_local | cursor 조직/mode/안건/개정/정렬/버전과 중복 query 거절을 확인했습니다. |
| UXA-009 읽기만 확장 | verified_local | document/엔진/migration 변경이 없는 소스 검토입니다. |
| UXA-010 페이지 완전성 | verified_local | SQL20/5와 실제J02의 정확순서/25개 누락중복 검사를 합칩니다. |
| UXA-011 과거 이름 | verified_local | 현재 head 변경과 과거 고정 이름/지문 보존을 확인했습니다. |
| UXA-012 파생 권리 | verified_local | 비선택 대안의 두번째snapshot 회수·전체 요청 거절이며 부분 필터가 아닙니다. |
| UXA-013 HTTP 입력과 자료 모드 | verified_local | demo와 합성customer 정상·mode불일치·query거절입니다. 실제 고객검증은 아닙니다. |
| UXA-014 GET 무쓰기 | verified_local | GET 전후 테이블·J02 witness와 원 지문 보존입니다. |
| UXA-015 client 취소와 Next 연결 | verified_local | client 취소 신호 전달과J02 실제Next no-store header를 연결합니다. abort를 빈목록으로 바꾸지 않는 hook 소스도 대사했습니다. |
| UXA-016 종속 선택 | verified_local | draft 평가 변경의 대안/자원 확인 초기화·selector 종속 선택입니다. |
| UXA-017 늦은 응답 | verified_local | 조직/session 늦은 목록과 안건 변경 직전 실패를 버립니다. |
| UXA-018 목록 상태 | verified_local | 빈후보·자동선택금지·목록밖 참조 및J02 일부20/5 구분입니다. |
| UXA-019 복사 없는 구성 | verified_local | selector의 네 참조 변환과J01 실제POST3참조검사/저장복원을 조합합니다. J01은서로다른legacy네안건입니다. |
| UXA-020 불완전 후보 | verified_local | 가짜UUID/hash 거절·품질/선행참조 제거차단·자원 확인 조건을 확인했습니다. |
| UXA-021 현재와 과거 분리 | pending | 이름수정/평가교체의부분증거와edited소스가 있습니다. 안건/대안/공수세변경각각의preview/dialog/늦은응답/과거출력 전체조합은명시assertion이부족합니다. |
| UXA-022 고정 이름 표시 | verified_local | 고정이름/기간/개정/시각/충돌구분과J04복원을확인했습니다. |
| UXA-023 선택 보존 | verified_local | ID+fingerprint쌍·자동최신선택금지·목록밖선택보존입니다. |
| UXA-024 문서 불변 | verified_local | 세형식조회·X01원문/지문보존·현재권리검사입니다. |
| UXA-025 두 번 이동 | verified_local | 접힌summary+목적지의두번선택과11링크실제이동입니다. |
| UXA-026 키보드 확정 | verified_local | 방향키무이동·Enter확정·Escape닫기/summary초점복귀입니다. |
| UXA-027 문맥 유지 | verified_local | J05조직/mode보존+enterpriseContextHref허용query의소스경계입니다. |
| UXA-028 이동 취소 | pending | J06이름·URL·초점·무POST를확인했습니다. 후보/업무설정값모두의취소보존을읽는actualassertion은없습니다. |
| UXA-029 명시적 폐기 | verified_local | 명시폐기→목적지이동·무POST이므로고정사건을추가하지않습니다. |
| UXA-030 보존 범위 명시 | verified_local | 저장참조복원과메뉴가드범위만명시합니다. 전체이동초안복원완료를주장하지않습니다. |
| UXA-031 분모 설명 | pending | 직접공동분모/서비스값/누락단위의부분검증입니다. 같은모집단설명의전범위D02/D04독해최종확인은남았습니다. |
| UXA-032 원값 보존 | verified_local | 부분합/null/0/원통화/단위·현금과기간원가의원값회귀입니다. DOM은그시점기록입니다. |
| UXA-033 내부 용어 위치 | pending | 고정제약의한국어·D04공동충족명표시는확인됐습니다. 설명없는G번호/joint의모든일반문구와상세원문대사는최종문체검토가남습니다. |
| UXA-034 기술 원문 보존 | verified_local | selector연결근거와오류원문상세·J04고정지문읽기입니다. 수정필드와구분된details소스입니다. |
| UXA-035 정확한 대상 | pending | D03대안별제목·현금/기간분리회귀는있으나X01/D02/D03모든고정기간·참조대상불혼합의행렬최종확인은남습니다. |
| UXA-036 권리 변경 | verified_local | X01drawer접근재조회실패가림과S두후보403가림입니다. 합성403이며실고객권리검증이아닙니다. |
| UXA-037 판정 무변경 | verified_local | rank/null·selectionRecommendedfalse·금액분류를변경하지않는표시요약시험입니다. |
| UXA-038 필수 차이 | verified_local | fail/unknown·필수미충족/미확인·missingEvidence-only를보존합니다. |
| UXA-039 빈 상태와 0 구분 | verified_local | 빈목록/0/미확인과직접분모0을가짜후보/금액으로바꾸지않습니다. |
| UXA-040 요약 우선 | verified_local | D02상단범위/조건/다음확인영역이실Next에서보이며근거dialog가열립니다. |
| UXA-041 근거 연결 | verified_local | projection변경상세닫기와선택대안근거/원값연결입니다. |
| UXA-042 이전 결과 | pending | 편집후고정비활성·새projection상세닫기는있습니다. 새조건이전결과표지/고정차단/access실패제거전체조합의최신브라우저assertion은남습니다. |
| UXA-043 사실 보존 | verified_local | D03합성/선택/승인/지급별도·D04실고객실측아님경계입니다. |
| UXA-044 경고 발견 | pending | 원인/복구문구소스와영역표시는있습니다. 공통설명보다새경고가명확하다는최종시각/독해평가는남습니다. |
| UXA-045 정보 대안 | pending | 차단조건과상세근거는열립니다. 정보대안전체를숨기지않는조건별완전대사는남습니다. |
| UXA-046 날짜 사유 | verified_local | 실제계약화면의날짜선택사유DOM시험입니다. |
| UXA-047 사유 분류 | pending | 대표원인분류와중복키시험은통과했습니다. 모든호출부원인/처리중중복명령행렬은최종범위대사필요합니다. |
| UXA-048 접근 가능한 이유 | verified_local | aria연결된설명은hover없이DOM에서읽힙니다. 전체대비/a11y인증은아닙니다. |
| UXA-049 원인과 복구 | verified_local | 원인별메시지·기술상세·실제422/409/유실복구를연결합니다. |
| UXA-050 충돌 | verified_local | 최신내용조회뒤명시기준적용·초안유지·원래대상/CAS입니다. 비교GET실패도unit10회귀로보완됐습니다. |
| UXA-051 권리 회수 | verified_local | S모든후보이름/cursor/참조제거와현재권리재확인전가림입니다. |
| UXA-052 사건 분리 | verified_local | J01고정후decisionswitness불변·선택/승인별도표시·기존전이소스경계입니다. |
| UXA-053 미확정 재전송 | verified_local | 실제저장후응답유실의동일키/본문과한개정·unit동일freeze검증입니다. |
| UXA-054 오래된 표시 차단 | verified_local | session늦은응답/동일ID다른지문가림·dirty현재명령차단입니다. |
| UXA-055 누름 영역 | pending | 최신hostile2FAIL은정확caseGET404로표현stub이초기화된원인입니다. 수리후재실행전이며44px또는동등touch경로완료를올리지않습니다. |
| UXA-056 겹침 정확성 | pending | 겹침/동일좌표/touch정확대안assertion은fixture실패로끝나지못했습니다. 제품의겹침결함확정은아닙니다. |
| UXA-057 키보드·표 유지 | pending | D02다음확인Enter/Escape는PASS이나hostile그래프keyboard/table같은근거전체는재시험필요합니다. |
| UXA-058 이름 구분 | verified_local | S와X01선택/비교100자이름320/390의4PASS입니다. 표시이름stub이며실제고정DB이름수입/저장증거가아닙니다. |
| UXA-059 수치 보존 | pending | 원값DOM회귀는있으나큰수치/부호/단위의작은폭hostileassertion은미완료입니다. |
| UXA-060 확대 읽기 | pending | 진짜Chrome200%와가로넘침/표존재는PASS입니다. 모든행동/내용잘림과긴수치hostile조건까지증명하지않습니다. nativezoom시험도실행뒤수정됐습니다. |
| UXA-061 움직임 감소 | verified_local | reduce환경의버튼pressedtransformnone·기존활성/표시동작입니다. 대표버튼을검증했습니다. |
| UXA-062 키보드 초점 | pending | 메뉴·dialog실제초점복귀는있습니다. light/dark확대모든active/disabled의초점가시성·대비최종a11y검토가남습니다. |
| UXA-063 공통 회귀 | pending | 공통D03/D04/Public/Main행렬은PASS입니다. 전체공통반응일관성/불필요모션최종검토·품질은남습니다. |
| UXA-064 세 형식 회귀 | verified_local | 세형식원문/지문/reader회귀입니다. mixed실Nextlegacy+supply저장도별도PASS이나workflow혼합저장으로확대하지않습니다. |
| UXA-065 조직 격리 | verified_local | SQLscopecursor와hook다른조직응답거절·session가림입니다. 실제고객격리인증은아닙니다. |
| UXA-066 시험 증거 | verified_local | 원실행명령/결과/소스manifest를대사했고FAIL을숨기지않습니다. |
| UXA-067 핵심 여정 | pending | functional8PASS+recovery4PASS+layout3PASS+names4PASS가있으나hostile2미완료·완전히같은동결시험소스전체여정재실행은아닙니다. |
| UXA-068 화면 행렬 | pending | S/D02/X01의5폭×2theme와요청/실측폭·진짜200%가있습니다. 대비/모든초점·잘림/hostile까지행렬완료는아닙니다. |
| UXA-069 안전 종료 | pending | 조사시부모서버/DB가활성입니다. 종료PID/DBcount·설정복원과guard최종보고가남습니다. |
| UXA-070 디자인 기준 | pending | 최종DA/독립28점이상·P0/P1없음근거가없습니다. |
| UXA-071 과업 관찰 | pending | 자동journey는실사용자관찰이아닙니다. 독립평가담당의세질문설명/한계기록은최종DA에서남습니다. |
| UXA-072 기계와 판단 분리 | pending | 기계PASS와a11y/만족을분리하고있으나DA최종판정파일이없습니다. |
| UXA-073 품질 명령 | pending | type10은missingreasonCodesfixture오류로실패했고수리뒤재검증전입니다. 전체11명령최신결과/미실행사유가아직완결되지않았습니다. |
| UXA-074 기존 실패 | verified_local | 기존41실패보존·새fixture문제별수리와성능/RAG중단을분리합니다. |
| UXA-075 보류 준수 | pending | 상한48GiB승인·정상guard는있으나coverage/build/platform전검사실패조건에해당하는현재실행중단증거는아직없습니다. |
| UXA-076 추적 완결 | pending | 본초안은78개를연결하지만부모acceptance/task-ledger/추적표최종수정은남습니다. |
| UXA-077 보존과 복원 | verified_local | 정확소유diff·hash와기존dirty보존절차를확인했습니다. 전역restore를수행하지않는보고경계입니다. |
| UXA-078 반영 경계 | pending | push/운영보류는문서상유지합니다. 최종사용자보고·실제반영미실행대사는아직완결전입니다. |

## 최종 인수인계에 남길 실제 작업

- hostile exact-case-read 수리 후 touch/겹침/키보드/큰원값 재시험
- 실제 대비·초점·잘림 a11y와 독립 DA 28/40·P0/P1·최종판정
- 현재 소스의 전체11품질 명령 및 type10 수리 재검증
- 복합then 누락 조건의 보완 증거·최종78개/26개 원장·traceability
- 소유 서버/DB 종료·설정 복원·보존·최종 인수인계

기존 336/41/3·성능 미달·RAG 한계와 고객 연결/push/운영 보류는 별도로 유지합니다. 위 pending은 현행 제품 결함을 뜻하지 않으며 복합 then의 증거 부족·미실행·최종 절차 잔여를 구분합니다. 표현이 짧다는 이유로 조건을 삭제하지 않았고 읽기 검토와 의미 보존 검토를 구분했습니다.

