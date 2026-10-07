# TC 원장 편집 서버 연결

후속 자동 원천은 선택 `publicRates`를 받는다. [고정 공개 가격 DTO와 검증 범위](source-price/README.md)를 따른다. 기존 `lines`의 수동 저장 계약은 그대로다.

S04가 새 가정 비용을 저장하고, 고정 원장을 재방문해 정정할 수 있도록 기존0026/0032/0036 저장소에 편집 명령을 연결한다. 저장한 TC 실행은 별도이며 원장 편집으로 변경되지 않는다. 운영 DB 변경과 실제 고객 수입은 활성화하지 않는다.

| HTTP | 경로 | body / query |
| --- | --- | --- |
| POST | `/api/organizations/:organizationId/enterprise/tca-ledgers` | `{dataMode,boundary,lines}` |
| POST | `/api/organizations/:organizationId/enterprise/tca-ledgers/:ledgerId/revisions` | 생성 body + `{expectedRevisionId,expectedGeneration}` |
| GET | `/api/organizations/:organizationId/enterprise/tca-ledgers/:ledgerId` | `dataMode` 필수, 고정 `revisionId` 선택 |

정확 DTO는 `src/application/tca/ledger-commands.ts`의 `TcaBoundaryFields`, `TcaAssumptionLineFields`, `TcaLedgerView`다. HTTP strict schema는 `src/infrastructure/http/routes/enterprise-tca-ledgers-api.ts`다. 생성·정정은201, 조회200 및 `private, no-store`다. 쓰기는 현재 `tca` capability와 기존 멱등 키가 필요하다. 고객 모드 새 쓰기는422 `ENGINE_VERSION_UNAVAILABLE`로 보류하고 기존 고정 조회 포트는 유지한다.

`boundary`는 `CostBoundaryRevision`에서 조직·모드·ID·개정·hash·생성 메타데이터를 뺀 필드다. `lines`는 `CostLineRevision`의 업무 값에서 메타데이터와 `boundaryRevisionId/economicEventId/origin/provenance/evidenceLevel/includedInLineId`를 뺀 필드에 `includedInLineKey:string|null`을 추가한다. 같은 요청의 `sourceLineKey`로 부모를 지정하며 클라이언트가 원천 사건·부모 UUID·개정 hash를 만들지 않는다. 원천 키 중복·포함 순환·깊이64 이상을 거부하며 요청은 최대1000행이다.

서버는 모든 새 비용행에 `origin:manual_assumption`, `evidenceLevel:assumed`, `provenance:{sourceKind:user_assumption,syntheticDependency:true}`를 고정한다. 명시한 가정 설명이 필요하다. 공개 자료나 조직 근거를 첨부해도 수동 금액을 실제 청구·실측으로 승격하지 않는다. 원천 기반 자동 엔진 투영·청구 facade·공유 풀 배부와 조직 FX 분류는 별도 미완성 범위이며 기존 fail-closed guard를 유지한다.

서버 ID·시각·hash로 경계와 행을 만든 뒤 포함 관계·원금/수량/단가·범위·unknown/0·필수 누락을 기존 순수 원장으로 검사한다. 포함 설명·분해 자식은 부모 사건과 행 identity에 연결한다. 경계·행·원장 head·`enterprise.cost_ledger_revised` 감사·멱등 완료는 같은 production UoW transaction에 들어간다. 첫 생성 before 참조는 null이고 after는 필수다. 감사 details는 `revisionId/generation/dataMode/boundaryRevisionId/lineCount`만 기록하며 금액·본문은 제외한다.

정정은 요청한 원장 head의 generation과 revision을 대사한다. 현재 포함된 동일 원천 키는 기존 line identity·경제적 사건을 유지하고 새 line revision을 만든다. 새 원천 키는 서버가 새 사건과 identity를 만든다. 삭제 후 새로 추가된 키를 과거 제거 사건과 자동 대응하지 않는다. CAS409·저장소404/422·감사500은 업무 쓰기를 되돌리고, 감사500 후 같은 키 재시도는 성공할 수 있다.

현재 권리·자료별 역할 교집합은 저장·성공 replay에서 process를 검사하고 과거 조회에서는 read를 검사한다. 조회는 첫 snapshot과 새 응답 직전 snapshot에서 고정 자료 접근을 확인하며 쓰기를 만들지 않는다. 권한 부족403과 타 조직/모드/원장 개정404, 중복/미등록 query400을 구분한다.

응답 `{organizationId,dataMode,ledgerId,generation,boundary,revision}`의 고정 `boundary.id/payloadHash`와 `revision.id/payloadHash`를 기존 Input7 `tca.boundaryRevisionId/boundaryHash/ledgerRevisionId/ledgerHash`로 전달하면 기존 TC preview→freeze→read→CSV에 연결한다. 과거 `revisionId` 조회의 `generation`은 현재 head generation이다. 과거 원장을 그대로 정정하려면 현재 head를 다시 읽어야 하며, 저장한 과거 TC 문서는 그대로 유지한다.

검증은 actual common HTTP·멱등·등록 감사·production UoW와 전용 disk PGlite다. 금액과 계정 설정은 합성 demo/mock identity이고 실제 Clerk·고객·전11화면 브라우저 연결 증거는 별도다. 원장 편집 API가 없던 기준에서는 module missing RED를 확인했으며, 이후 Next params와 HTTP400 oracle를 정확히 대사했다. 신규 시험은 `test/integration/http/enterprise-tca-ledgers.test.ts`에 있다. 전체 E03-3/E03-4·180 수용 기준 완료로 환산하지 않는다.

최종 편집HTTP9+감사37=3파일46시험 PASS(2026-10-07T18:11:31UTC,44.35초)다. 편집HTTP9와 기존 TC HTTP6·원장9도 PASS이며 첫 회귀에서 새 감사 action의 사전 oracle2개 누락을 확인해 정확히 등록했다. 전체 typecheck·변경8파일 ESLint warning0·arch1475modules7360dependencies·static current95fe49/archiveda5749와 독립 bundleSHA·생산 build(27 static pages,신규3동적 API)가 PASS했다. build의 자기 출력 include2개만 검증해 tsconfig를 원래대로 복원했다. 전체 coverage는 앞선0f52 분기 RED를 유지하며 이번 scoped 통과를 전체 품질 GREEN으로 확대하지 않는다.
