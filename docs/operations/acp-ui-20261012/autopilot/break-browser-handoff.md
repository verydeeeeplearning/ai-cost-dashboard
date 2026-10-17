# break-ui 브라우저 검증 인수인계

수정 전: `http://127.0.0.1:3202/?data=Worst%20case`

수정 후: `http://127.0.0.1:3202/index.after.html?data=Worst%20case`

`entry.js`와 `entry.css`의 baseline SHA를 수정 후 번들 전후에 대조했으며 그대로입니다. 수정 후 파일은 `entry.after.js`, `entry.after.css`, `index.after.html`입니다. 기존 자료를 덮어쓰지 않았습니다. `break-after-build.json`에는 각 파일 SHA가 있습니다.

## 자료 선택

`data` 값은 다음 문자열과 정확히 일치해야 합니다. 개발 전용 토글을 눌러도 URL에 유지됩니다.

| data | 행 수 | 의미 |
| --- | --- | --- |
| Demo data | 2 | 기존 test/support 표현 fixture |
| Worst case | 4 | 긴 조직·대안명·연속 문자열·Jo·CJK, 123456789012.90/0/-42.50 KRW/미확인 일부 금액 |
| Empty | 0 | 대안·비용·알림 목록 없음 |
| One | 1 | 대안·비용·알림 1개 |
| 1,000 rows | 1000 | 허용 후보 수 상한의 표현·알림 목록 |
| Loading | 4 | 알림 loading, 평가 버튼 busy |
| Error | 4 | 알림 error, 재조회 콜백만 확인 |
| Restricted | 4 | 알림 접근 제한 문구 |

품질은 원본 fixture의 미확인 상태를 보존했습니다. unknown은 0으로 바꾸지 않았습니다. Loading/Error/Restricted는 알림 상태이며 D02 서버의 전체 오류·권한 흐름을 검증하지 않습니다. 고정 평가의 산술·지문을 다시 생성하지 않고 화면 props를 시험하므로 전체 도메인 저장 검증이 아닙니다.

## 환경

- `&text=200`: html root-font 200% **텍스트 확대**입니다. px 고정 글꼴은 커지지 않으며 실제 브라우저 zoom 200%와 다릅니다.
- `&rtl=true`: html `dir=rtl`입니다. 제품의 공식 RTL 지원을 뜻하지 않습니다.
- 어두운 화면은 실제 HeaderTools의 테마 버튼으로 전환합니다. 이 검증 원점의 테마 저장만 바뀝니다.
- 320·390·1440 폭에서 Demo/Worst를 비교하고 알림·메뉴·문맥 상세와 표를 확인합니다. 1000행은 viewport만 캡처합니다.
- 근거·평가·재조회 콜백은 개발 화면 상태 문구만 변경하며 네트워크/저장 호출은 없습니다. 알림 관련 링크는 `/#main-content`로 이동해 기본 baseline 페이지가 될 수 있습니다.

subagent CUA inventory는 apps/browsers가 비었고 IAB·Chrome 새 탭을 열 수 없었습니다. 따라서 이 agent가 브라우저 깨짐을 관측했다고 기록하지 않습니다. root가 자신의 CUA로 실제 관측을 수행합니다. Playwright로 바꾸거나 browser evaluate로 우회하지 않았습니다.

## 서버와 guard

3202 listen PID는 88168입니다. root의 요청에 따라 유지합니다. 종료가 필요한 시점에는 `Stop-Process -Id 88168`로 이 서버만 종료합니다. 3198과 사용자 서버는 건드리지 않습니다.

`run-after-build.py`는 기존 24GiB guard를 재사용하고 개발 output·ACP 운영자료·보호 디자인 폴더를 측정에 포함합니다. 자기 이름의 `break-after-build-start.json`, 로그, 결과에 pre/postflight를 기록했습니다. self-check와 번들은 한 번 실행해 통과했습니다. TypeScript는 초기 harness 작성 시 별도 범위로 통과했습니다.
