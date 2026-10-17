# Assessment B 이전 발견의 최종 확인

2026-10-12 20:12 +09:00에 B가 이전에 발견한 네 항목만 확인했습니다. Assessment A의 점수·발견은 전달받지 않았습니다. 소스 수정·새 결함 탐색·두 번째 detector 실행은 하지 않았습니다.

실제 대상은 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. Desktop의 이전 저장소를 읽지 않았습니다. [최종 소스 해시](assessment-b-final-source.json)는 20:12:10 +09:00의 여섯 파일 SHA-256입니다.

## 확인 방법과 결과

CUA에서 3204의 새 전용 탭을 열려고 했으나 `Browser is not available: iab`로 실패했습니다. 이 실패를 실시간 재검사 성공으로 표시하지 않습니다. 부모가 현재 3204에서 촬영한 것으로 제공한 최종 캡처와 실제 소스를 대조하는 허용된 대체 방법을 사용했습니다. 브라우저 탭·viewport·서버를 변경하지 않았습니다.

캡처 위치는 실제 worktree의 `src/presentation/.impeccable/review/acp-analysis-final/`입니다. desktop.png는 20:06:38, mobile-page.png와 table-scroll-mobile.png는 20:06:40, mobile.png는 20:07:51입니다. GPU 캡처는 19:56:03이며 관련 hardware TSX의 해시가 이전 최종 기록과 동일함을 확인했습니다. 이전 실패 캡처는 사용하지 않았습니다.

| 이전 발견 | 최종 확인 | 판정과 한계 |
| --- | --- | --- |
| 모바일 그래프·표 전환 label 28px | `model-performance-screen.module.css:76`에 min-height/min-width 44px가 적용됐습니다. mobile.png에서도 label 공간이 확보됐습니다. | 수정 확인입니다. 새 live DOM 치수 측정은 못 했습니다. radio 원형 자체가 24px인 것은 label의 44px 누르기 영역과 구분합니다. |
| 모델 등급 단어 여러 줄 끊김 | `model-performance-screen.tsx:663`에 styles.tier를 적용하고 CSS:239에 white-space nowrap을 둡니다. table-scroll-mobile.png에서 Flagship·Basic이 한 줄로 표시됩니다. | 수정 확인입니다. 표의 가로 스크롤은 유지됩니다. |
| 모바일 파레토 모델 이름 겹침 | `model-scatter-chart-echarts.ts:4,16`에서 LabelLayout을 import·등록합니다. option:79의 hideOverlap과 연결됩니다. desktop.png·mobile-page.png에서 이전 GPT-5.5/Claude Opus 4.8 및 Gemini 쌍의 겹침이 줄고 일부 이름이 숨겨졌습니다. | 수정 확인입니다. 모든 크기·모델 조합의 충돌이 0이라는 뜻은 아닙니다. 숨긴 모델은 tooltip·표로 확인하도록 소스에 설명합니다. |
| 공개 GPU의 적용 행동 없는 적용 안내 | `hardware-comparison-screen.tsx:291`의 canApply와 :321의 조건으로 실제 적용 가능할 때만 적용 안내를 표시합니다. public client의 GPU 화면에는 변경 콜백이 없습니다. gpu-desktop.png에도 ‘GPU 비교 조작은 참고 분석에만 사용한다.’만 표시됩니다. | 수정 확인입니다. 이전 안내 불일치는 최종 코드의 남은 결함으로 집계하지 않습니다. |

네 항목은 확인 가능한 증거 범위에서 수정됐습니다. 이 판단은 새 사용성 점수나 제품 전체 품질 판정이 아닙니다.

## 탐지 결과의 적용 범위

[기존 detector JSON](assessment-b-detection.json)은 19:45에 TSX 네 파일을 한 번 검사한 `[]`, exit 0입니다. public client와 모델 TSX는 그 뒤 바뀌었고, hardware TSX도 첫 탐지 이후 바뀌었습니다. CSS·ECharts 등록 파일은 그 기계 탐지의 대상이 아니었습니다. 따라서 이 JSON을 최종 수정 파일의 재탐지 통과 증거로 표시하지 않습니다. [처음 검사 해시](assessment-b-source-before.json)와 최종 해시를 구분합니다. detector를 다시 실행하지 않았습니다.

새 탭이 만들어지지 않아 닫을 탭이나 되돌릴 viewport가 없습니다. 이전 B 탭과 viewport는 앞 평가에서 정리했습니다. 서버 3204는 부모 소유이며 종료·재시작하지 않았습니다. overlay는 이번에도 제공하지 않았습니다.

새 live DOM 측정과 전체 키보드·다크 모드·권한 E2E는 확인하지 않았습니다. 부모 캡처와 소스 대조라는 한계를 최종 완료 안내에도 유지해야 합니다.
