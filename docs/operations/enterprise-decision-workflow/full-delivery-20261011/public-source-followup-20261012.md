# 공개 GPU·국내 전력 자료 후속 확인

2026-10-12 확인 기록입니다. 이 기록 자체로 DB 권리를 바꾸거나 새 계산 모델을 활성화하지 않습니다. 기존 공개 snapshot과 당시 검토 결과는 보존합니다.

## 국내 전력

[공공데이터포털의 한국전력공사 전기요금표](https://www.data.go.kr/data/15104442/fileData.do)는 **2024-07-01 기준** HWPX 원본이며, 포털에서 이용허락범위를 ‘제한 없음’으로 표시합니다. [표준 메타데이터](https://www.data.go.kr/catalog/15104442/fileData.json)에서도 같은 라이선스를 확인했습니다. 공개 다운로드 버튼으로 원본을 받았으며 로그인·약관 동의·보안문자 풀이·외부 자료 제출은 하지 않았습니다.

원본과 라이선스 화면은 `../implementation-20261010/native/public-power-20261012/`에 있습니다. HWPX SHA-256은 `2c612e31e9a910f3cf26c890fcd3a4f7e68b38b398a41f2945a749c86c2877cb`입니다. 원본의 표는 이미지이므로 XML 텍스트 추출로 값을 채우지 않고 `image1.bmp`를 직접 확인했습니다.

원본 1쪽의 일반용(갑)Ⅰ 고압A 선택Ⅰ은 기본요금 7,170원/kW, 전력량요금 여름 142.6원/kWh·봄가을 98.6원/kWh·겨울 130.3원/kWh입니다. 계절은 여름 6~8월, 봄가을 3~5월·9~10월, 겨울 11~2월입니다. 이는 해당 자료의 과거 값이며 **2026년 현재 고객 적용 단가로 확정할 수 없습니다.** 고객 계약종별·전압·요금 선택·요금적용전력·시간대·전력 포함 여부도 이 자료만으로 확정하지 않습니다.

후속 구현에서는 이 원본을 새 고정 참고 출처로 추가할 수 있습니다. 기존 2026년 KEPCO 안내문에 설정한 이용 제한을 이 자료의 허용 범위로 덮어쓰지 않습니다. 과거 snapshot을 추정에 쓰는 경우 그 가정과 기준일을 저장하고 현재 청구·실측으로 표시하지 않습니다. 기후환경요금·연료비조정·세금 등 현재 미확인 항목은 0으로 채우지 않습니다.

## 공개 GPU

[AWS Price List 공식 API 안내](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/Welcome.html)는 비용 통제, 시나리오 계획, 예산 전망, 내부 업무와 AWS의 비용 편익 비교를 사용 사례로 설명합니다. [공식 가격 파일 안내](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/using-the-aws-price-list-bulk-api-fetching-price-list-files-manually.html)는 공개 서비스·리전별 파일을 내려받는 경로를 제공합니다.

기존 Tokyo GPU snapshot은 AWS 웹 가격표의 JSON에서 수집했습니다. 위 API 안내를 다른 경로의 모든 재배포 권한으로 일반화하지 않습니다. 후속 수집은 공식 Price List 파일의 GPU 구성·지역·인스턴스당 GPU 수·과금 단위를 고정하고, [가격 참고 범위](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/price-changes.html)의 제약을 표시합니다. 계약 할인·가용 용량·처리량·고객 품질을 공개 단가에서 만들어내지 않습니다. 기존 Main의 GPU 계산과 원장 연결을 먼저 재사용합니다.
