# Assessment B — detector와 브라우저 근거

이 검토는 Assessment A 및 과거 진단·점수 보고서를 읽지 않은 독립 B입니다. Impeccable critique의 Assessment B와 korean-plain-writing 기준을 적용했습니다. 소스·기존 증거를 변경하지 않았습니다.

## 정적 검사

- 실행: `C:/Users/aquap/.agents/skills/impeccable/scripts/impeccable.cmd detect --json src/presentation/enterprise src/app/enterprise/server/server-investment-panel.tsx`
- 한 번 실행했으며 종료 코드는 0입니다. stdout 원출력은 `[]`, stderr는 빈 파일입니다.
- presentation/enterprise의 TSX는 50개이고 별도 server-investment-panel.tsx를 포함한 지정 마크업 범위는 51개입니다. 500개보다 적습니다.
- detector가 반환한 findings는 0건입니다. rule별 count와 location도 반환 항목이 없습니다. 이를 접근성·사용성·설계 품질의 무결함으로 해석하지 않습니다.
- false positive는 해당 없음입니다. 원출력 파일은 detector-b-final.stdout.json과 detector-b-final.stderr.txt입니다.
- ignore.md는 저장소 루트의 .impeccable/critique/ignore.md에서 발견되지 않았습니다. slug 결과는 src-presentation-enterprise입니다.

## 브라우저 실패와 대체 근거

CUA에서 새 iab 탭 생성을 실제로 시도했으나 `Browser is not available: iab` 오류가 발생했습니다. 이어서 inventory를 확인한 결과 apps와 browsers가 모두 빈 배열입니다. 새 탭·브라우저 화면 관찰은 사용할 수 없습니다.

문서 title 변경과 script 삽입 preflight를 실행할 탭이 없어 mutation 확인을 수행하지 못했습니다. detector live-server를 시작하지 않았고 overlay를 주입하지 않았습니다. 사용자에게 표시되는 overlay와 browser console findings는 없습니다. 숨김 탭을 실제로 생성했다고 주장하지 않습니다. 별도 서버·테스트·build는 실행하지 않았으며 종료할 자체 서버도 없습니다.

기존 localhost:3201의 /__fixture/bootstrap GET은 성공했습니다. syntheticAuth=true와 S의 portfolioPath, X01의 x01Path, D02의 cases[0].workspacePath를 확인했습니다. 실제 고객 데이터 연결이나 POST는 수행하지 않았습니다. 이후 세 페이지의 HTTP 상태를 확인하려는 추가 bootstrap GET에서 연결 거부가 발생해 페이지 상태 확인은 수행하지 못했습니다. 이 실패는 브라우저 실패와 별개입니다. B가 종료 원인을 직접 확인하지는 않았습니다. parent는 기존 Next PID 62304가 별도 audit 도중 6GiB heap OOM으로 종료(exit 134)했다고 알려왔습니다. B는 서버를 재시작하지 않았습니다.

대체 시각 근거로 아래 기존 PNG 여섯 개를 직접 열어 보았습니다. 파일명이 시각 근거이며 테스트 결과·과거 진단 보고서는 읽지 않았습니다.

`output/playwright/8f89f2eb-c230-4faf-ab46-e79c178e8928/uiux/browser/visual-J09-J10-실제-크기·테마·근거-접근·움직임-감소를-확인합니다/`

- s-light-1440.png / s-light-390.png
- d02-light-1440.png / d02-light-390.png
- x01-light-1440.png / x01-light-390.png

현재 소스의 X01 기간 helper는 start/end 원문을 연결하며 PNG의 ISO 시각 표시와 일치합니다(decision-portfolio-screen.tsx:119). parent는 기존 캡처 제품 hash가 유효하다고 알려왔습니다. B는 hash 전체를 독립 대조하지 않았으며 이 소스 대조만으로 여섯 이미지 전체의 live 상태를 보장하지 않습니다.

## 대체 화면에서 확인한 사실

S·D02·X01은 같은 ACP 셸과 녹색 액션·정보 안내 체계를 유지합니다. 390px 캡처에서는 메뉴가 햄버거로 바뀌고 상단 조작과 카드가 세로로 배치됩니다. 눈으로 본 첫 viewport에서 제목과 주요 버튼의 화면 바깥 잘림은 보이지 않습니다. 아래 표·전체 페이지·실제 focus·대비 수치·스크린리더·200% 확대를 이번 B에서 검증하지 않았습니다.

검토 공간 S의 첫 viewport는 서버 저장 안내와 합성 계정 안내를 지나 조합 이름·목적 입력에 도달합니다. D02는 현재 자료로 비교와 공개 근거 후보 찾기를 먼저 보여주고 이어 대안 비교 결과를 보여줍니다. X01은 저장 평가 선택과 비교 평가 선택을 먼저 보여줍니다. 안내 문구는 합성 자료, 고정 검토, 선택, 승인이 서로 다른 상태임을 표시합니다.

## detector가 잡지 못한 수동 후보

- **P2, X01 평가 식별 가독성**: 390px 캡처의 평가 select에서 ISO 기간이 잘리고 아래 설명은 여러 줄에 걸칩니다. 원천 시각 자체는 현재 source helper에서도 유지됩니다. 평가 이름·개정·저장 시점을 우선하는 짧은 요약과 정확한 기간의 인접 상세를 분리하면 선택 구분이 쉬워집니다. 정보 손실 없이 표시 형식만 다듬을 후보입니다.
- **P2, 모바일 첫 행동까지의 길이**: S 390px에서 조합 입력은 약 800px 이후, X01에서는 저장 평가 목록이 약 700px 이후에 시작합니다. 첫 화면의 안내·셸·상태 공간이 큰 것이 이미지에서 관찰됩니다. 실제 사용성 지연은 측정하지 않았습니다. 반복 안내를 압축할 때 합성·고정·승인 구분은 유지해야 합니다.
- **검증 보류**: X01의 미확인 판정은 1440px의 좁은 표 칸에서 두 줄로 나뉩니다. 캡처 자체에서 정보 누락은 보이지 않아 이를 중대 결함으로 판정하지 않습니다. 테이블의 키보드·가로 스크롤·모바일 아래 영역은 live에서 후속 확인이 필요합니다.

이 항목은 자동 rule finding이 아닌 screenshot와 소스의 수동 관찰입니다. build 성공, 전체 접근성, 고객 사용성, 운영 배포 완료의 증거로 쓰면 안 됩니다.

## 실행 범위

정적 detector 1회와 기존 이미지 6개·현재 소스 일부·합성 bootstrap GET만 사용했습니다. parent 담당 테스트/build/server 상태를 대신 판정하지 않습니다. 새 temp 파일은 없으며 owned 최종 보고서와 detector 원출력만 남겼습니다. 결과 공개는 A 종료 후 parent가 요청할 때 수행합니다.

