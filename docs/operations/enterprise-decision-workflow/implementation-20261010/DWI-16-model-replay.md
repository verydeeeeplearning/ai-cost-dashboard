# DWI-16 고정 모델 후속 평가 재전송

완료된 E1은 후보 원장 행의 `analysisEngineArtifactHash`로 비용을 다시 검증합니다. 신규 명령은 현재 엔진을 사용합니다. HTTP 입력에는 과거 엔진 선택 필드를 추가하지 않았습니다.

`MaterializeDecisionModelCosts`에 기존 `DecisionModelCostProjector` 포트를 선택 의존성으로 주입하고, 내부 `preview`와 `authorizeReplay`에 선택 엔진 인자를 추가했습니다. `MaterializeDecisionModelWorkflow`는 명령 ID의 기존 E1을 먼저 조회합니다. 같은 snapshot에서 현재 처리 권한과 전체 고정 평가를 검증한 뒤 모든 후보 원장 행의 엔진이 같은지 검사하고, 해당 엔진으로 원천·projection·기존 결과를 확인합니다. HTTP writer는 기존 archive dispatcher를 주입합니다.

## 검증 근거

- `dwi16-model-replay-red-01`: 실제 PGlite에서 2bfe 엔진으로 E1을 저장한 뒤 현재 엔진으로 재전송하면 `FINGERPRINT_CHANGED`가 발생했습니다.
- `dwi16-model-replay-green-01`: 같은 E1 반환과 추가 원장·TCA·workflow·감사 0건을 확인했습니다.
- 전용 시험은 실제 archive 산식을 호출하고 저장 행의 2bfe 엔진을 확인합니다. 변경된 본문과 새 명령에 과거 projection을 전달하면 거부하며, 공개 원천 처리 권한 회수 뒤 execute와 응답 재전송도 거부합니다.
- `dwi16-model-replay-green-02`와 `dwi16-model-replay-green-final`: 전용 archive 시험과 HTTP 시험은 통과했습니다. 기존 workflow 시험은 `beforeAll`의 기본 10초 제한을 넘겨 7개가 실행되지 않았습니다. 실패 로그는 보존합니다.
- 두 번째 실행에는 CLI `--hookTimeout=60000`을 전달했지만 node 프로젝트의 해당 hook에는 여전히 10초가 적용되었습니다. root 동의로 기존 시험의 `beforeAll` 마지막 인자에 `60_000`을 명시했습니다. 본문 판정은 완화하지 않았습니다.
- 소유 lint는 경고 0건, format 검사는 통과했습니다. 최종 3파일 회귀 결과는 아래 후속 기록에 남깁니다.

## 범위

순수 엔진·고정 아티팩트·SQL·저장 보고서 형식은 변경하지 않았습니다. 기존 E0 기준 TCA 보존, 본문 불일치, 현재 권한, 감사 원자성은 기존 회귀로 함께 검사합니다. 실제 고객 연결과 브라우저 검증을 수행한 기록은 아닙니다.

## 최종 확인

`dwi16-model-replay-green-hook-fixed`에서 전용 archive 재전송·기존 workflow·실제 HTTP 3파일 9개 시험이 모두 통과했습니다. 기존 시험의 변경은 `beforeAll`에 `60_000`을 지정한 한 곳입니다. root 통합 type·arch 검사는 별도로 수행합니다.
