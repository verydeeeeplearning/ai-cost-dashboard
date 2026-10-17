# 사용자 승인 보관 원본 복구의 독립 확인

판정: **승인된 canonical 복구를 확인했습니다.** 현재 destination 51개와 사용자가 선택한 보관 원본 51개의 SHA-256이 모두 같습니다. 사고 후 보존본 51개도 복구 전 관찰 해시와 일치합니다. 불일치 또는 재덮임은 확인하지 못했습니다. 이 판정은 사용자 선택에 따른 보관 시점 복구이며, 사고 직전 통합 output과 완전히 같은 원문으로 복구했다는 판정은 아닙니다.

읽기 대사 시각은 2026-10-14T00:12:25.441502+00:00입니다. 2026-10-14T00:12:53.439576+00:00에 destination·source·사고 후 보존본을 다시 해시 대사했고 각각 51개 모두 일치했습니다. 부모가 병렬로 진행하는 후속 E2E의 미래 쓰기나 최종 결과까지 보증하지 않습니다. 검토자는 테스트·서버·빌드·복구 스크립트를 실행하지 않았으며, 이 보고서 외의 파일을 수정하지 않았습니다.

## 승인과 복구 기록의 연결

부모가 전달한 사용자의 명시적 답변은 “검증된 보관 원본으로 되놓고 계속”입니다. canonical-recovery-user-approval.json에도 같은 답변과 영향 파일 51개, exactPreCommandEquality=unconfirmed, 사고 후 bytes 보존을 기록했습니다. 승인 기록 시각은 2026-10-14T00:07:10.569684+00:00이며, journal은 2026-10-14T00:07:10.770467+00:00부터 2026-10-14T00:07:11.185381+00:00까지 작성됐습니다. 51개 복구 기록은 모두 승인 뒤입니다. 이 검토는 부모가 전달한 인간의 승인과 승인 기록을 대사한 것이며, 저장 JSON 자체를 별도의 인간 승인으로 취급하지 않습니다.

제안·사고 후 보존 manifest·journal·resolution의 대상 집합은 정확히 같은 51개이며 중복 destination은 없습니다. journal의 51행과 resolution.files의 51행은 필드와 값이 모두 같습니다. 각 beforeHash는 제안의 observedWrittenDestinationHash 및 사고 후 보존본 SHA와 같고, 각 afterHash와 canonicalHash는 제안의 sourceHash 및 현재 source·destination SHA와 같습니다. resolution의 status는 restored_user_approved_canonical이며 allCanonicalHashesMatch=true입니다. 이 상태를 현재 bytes로 독립 확인했습니다.

기존 제안 JSON의 restoreExecuted=false와 “사용자 결정 전 미복원”은 제안을 작성한 당시의 이력입니다. 이후 승인·journal·resolution이 실제 복구를 기록합니다. 제안 원문을 소급해서 고치지 않았으며, 이 두 시점을 모순된 현재 상태로 취급하지 않습니다.

## 51개 원본과 보존본의 대사

| 확인 대상 | 결과 |
| --- | --- |
| 현재 destination | 51개 모두 sourceHash와 일치합니다. 복구된 논리 크기의 합계는 8,073,639 bytes입니다. |
| canonical source | 51개 모두 제안 SHA 및 기존 source manifest의 SHA·bytes와 일치합니다. |
| 사고 후 보존본 | 51개 모두 observedWrittenDestinationHash 및 보존 manifest의 SHA·bytes와 일치합니다. 논리 크기의 합계는 8,498,454 bytes입니다. |
| 보존본의 물리 파일 수 | 50개입니다. normal-commercial.png와 normal-customer.png가 같은 bytes를 공유하므로 51개 대상과 수량이 다른 것은 누락이 아닙니다. |
| 사고 직전 통합 원문 | 51개 모두 exactPreCommandHash와 preCommandDestinationHash가 null이며 동일성은 미확정입니다. |

20개 source는 docs/operations/enterprise-ai-economics/ui-worker-v6v7/evidence/browser/ 아래에 있고, 대응 destination은 output/enterprise-ui-v6v7/final/evidence/ 아래입니다. source manifest의 evidence/browser 상대 경로를 manifest가 있는 문서 폴더에서 해석해 정확한 실제 source에 연결했습니다.

나머지 31개 source는 docs/operations/enterprise-ai-economics/full-regression/font-evidence/ 아래에 있고, destination은 output/playwright/enterprise-ui/ 아래입니다. font-evidence-manifest.json의 font-evidence 상대 경로도 해당 문서 폴더에서 해석했습니다. basename 유사성으로 원본을 정한 것이 아닙니다.

source 51개의 수정 시각 범위는 2026-10-07T16:33:39.305825Z부터 2026-10-08T05:52:19.817122Z까지이며 복구보다 앞섭니다. destination 51개의 현재 수정 시각은 2026-10-14T00:07:10.768962Z부터 00:07:11.179375Z까지로 journal과 같은 복구 구간에 있습니다. 각 source의 SHA·bytes가 기존 보관 manifest와 일치하고, restore-canonical-evidence.py는 source를 읽고 지정된 destination에만 write_bytes를 수행합니다. 따라서 **이번 복구 대상 canonical 51개 원문에서 내용 변경은 관찰하지 못했습니다.** 보관 폴더 전체의 모든 비대상 파일·ACL·전체 메타데이터가 변하지 않았다고 확대해서 주장하지 않습니다. 기존 사고 후 보존 manifest의 SHA도 앞선 영향 보고서에 기록한 값과 같습니다.

## 복구 스크립트의 확인 범위

restore-canonical-evidence.py는 승인 문구·51개 수량·미확정 조건을 확인하고 두 source root와 두 destination root로 경로를 제한합니다. 모든 대상의 sourceHash, 현재 observedWrittenDestinationHash, 사고 후 보존copy SHA를 쓰기 전에 대사합니다. 실제 쓰기 직전에도 source·destination 해시를 다시 확인하고, 쓰기 뒤 해시를 확인한 후 journal을 기록합니다. journal과 resolution은 새 파일 생성으로 작성하며 기존 파일을 덮어쓰지 않습니다. 검토자는 코드와 실제 journal·bytes의 연결을 확인했으며 스크립트를 재실행하지 않았습니다.

## 기록 파일의 SHA-256

| 기록 파일 | 현재 SHA-256 |
| --- | --- |
| canonical-recovery-user-approval.json | `f0868555a0432d1812bfd79c924f3b4fc26150f9308b25a36af45cacddeb446f` |
| main-e2e-canonical-recovery-proposal.json | `5fd902abaaaf4764a1108b2c39207463be1e3153c14482db2ee1ca086b8d9c7f` |
| main-e2e-written-artifacts/manifest.json | `66d3eff19b0656e7f5ef996511a360e2a5d5e3ad7d4ee32b8748d437a40cbc58` |
| canonical-recovery-journal.jsonl | `1bd0eefe1d5f168e0338a96839ced2ecf8fb0c01969867ff62a6e81ca3affaae` |
| main-e2e-preservation-resolution.json | `043a98c879e12d931962e6150486b5654e2825540f69a78c8ba4c8b6561afaac` |
| restore-canonical-evidence.py | `0b4bc7bf679ef3dd5c62162c97b302b0cff8c57dfb8045619b923dec128b243f` |
| docs/operations/enterprise-ai-economics/ui-worker-v6v7/evidence-manifest.json | `dc7d3adf088dea42f3d1fac193a199e246f86134c020b685d85ebc8453fe9c23` |
| docs/operations/enterprise-ai-economics/full-regression/font-evidence-manifest.json | `6d2ae62e3c05878653ffcfd43f4f35aad2d53c18a88005b3764a31d0c7829fbc` |

## 개별 destination 해시

source 경로의 전체 연결은 보존된 main-e2e-canonical-recovery-proposal.json의 51행에 있습니다. 아래의 canonical SHA는 실제 source 및 현재 destination 둘 다에서 계산한 값이며, 사고 후 SHA는 실제 보존copy에서 계산한 값입니다. 각 행의 journal·resolution도 두 해시와 일치합니다.

| 번호 | destination | canonical 및 현재 destination SHA-256 | bytes | 사고 후 보존copy SHA-256 | bytes | 대사 |
| --- | --- | --- | ---: | --- | ---: | --- |
| 1 | output/enterprise-ui-v6v7/final/evidence/C10-demo-plan.json | `71a13d669731ecdbbc48803d5eae3048be764b00900ecb06a2018de415287129` | 2646 | `8b075014c7bd302c7eb153f18b6def2ecaf7b7c14f2b9a5e16e043a3832ba184` | 2983 | 일치 |
| 2 | output/enterprise-ui-v6v7/final/evidence/C10-demo-plan.png | `f4d9be1d46c17926fbf008d838720bc0418bc4df8d891e640e6fe3d25abc9a30` | 147778 | `8046faf17a40c3c3823039abaa0c610024f5cc47cdb0f64da6885cbfc925719f` | 169216 | 일치 |
| 3 | output/enterprise-ui-v6v7/final/evidence/legacy-crossover.json | `4b1f73f684d66a5bd6580f9e083a9740c70b19e5cb6d17814a6c0dc0f9c94cb3` | 856 | `c096d75137ce20cd8b9a7e749b48dfd7d9c3787391695df7e8c1bf74b9a5ac92` | 1006 | 일치 |
| 4 | output/enterprise-ui-v6v7/final/evidence/legacy-crossover.png | `9f15a8809672a5e8ee7e3bfded2fed5f472c677b0809bb9a8e7a249d9923de8d` | 55883 | `9857ce2047741f577f5a2fb1f817b709b249585304c421e3ee2642da3c7e23a6` | 59924 | 일치 |
| 5 | output/enterprise-ui-v6v7/final/evidence/legacy-experiments.json | `9b7851d876f583197ff9c9573e9ec57c8682eac5dafddc29596c7bbaa5c5ba9a` | 852 | `e9cf564953d7d500b486719f11d357ccb06862f89bd3acb8fcbc1538065cc62f` | 1002 | 일치 |
| 6 | output/enterprise-ui-v6v7/final/evidence/legacy-experiments.png | `f7ad614b5a7e48c40217b99f3df708d5489645193f2e78c7f75c48207a82a108` | 54765 | `1138bd5865d1a855834f2ba965e8363a8522487527105989396ea330ee1a6051` | 58747 | 일치 |
| 7 | output/enterprise-ui-v6v7/final/evidence/legacy-hardware.json | `4d2e6971968f06266938fe1e96a8d15b72f5f802036af703123e0fac140dbee7` | 1145 | `29919b05fc3a820fa2a7fc5a68b30e8ea8794f269f1838b253a87ed16ce7ccb0` | 1295 | 일치 |
| 8 | output/enterprise-ui-v6v7/final/evidence/legacy-hardware.png | `0f2f31f04826df858aadc0a71f366c79baa5c84df52882d5e3d491e972328243` | 62308 | `87c3e9c0095ecfbdd9d12b2aaf33b638aaeade230f87ff76b1e179dfc3de4538` | 65891 | 일치 |
| 9 | output/enterprise-ui-v6v7/final/evidence/legacy-mix.json | `0866c4ae7b35b7d0e45be281996935ce6a6c933629469280042da5d5ab81af4f` | 854 | `9ff7ba6410766580518ef4c0656a6d04ce49a43132120bbca012274a46545e80` | 1004 | 일치 |
| 10 | output/enterprise-ui-v6v7/final/evidence/legacy-mix.png | `de468d3903d1ec0ff081d53a06391a28591ae4d947c6175cc26e91a3f92a5948` | 55423 | `280c967588a40031eb3bdb76d5b842315c3cbd839cac77d0fa38de0aa2c0bc98` | 59385 | 일치 |
| 11 | output/enterprise-ui-v6v7/final/evidence/legacy-models.json | `8b4552f5532852618821f86c0e70416360cea4d5fe1b6c874ef1fe1a4e6780e9` | 11461 | `147ef2e96067079b794671db4deea5501a623f9b9838dd78420a2c9adf1c62fe` | 11728 | 일치 |
| 12 | output/enterprise-ui-v6v7/final/evidence/legacy-models.png | `a06c6e5c7d004910f241806859709447caff5e0187852cdc41adfa273fd637f7` | 539781 | `956dd4e166a8894393c400f11634590f98a13b3280426f464116f66c28bf1669` | 521566 | 일치 |
| 13 | output/enterprise-ui-v6v7/final/evidence/legacy-report.json | `56ba87b23e9bb1b283787c5010c1be618a13ee445209ca9618066a9f93321dae` | 787 | `44ed03cac96d5ca161760beff89fd14bb458978eb7a6d3a3c1d45cec0fd19c03` | 937 | 일치 |
| 14 | output/enterprise-ui-v6v7/final/evidence/legacy-report.png | `a3aaea936af2490ab95b5a8254f899c47b0c6c9c7d77b989dd74e855ef98230a` | 50408 | `d1c822add5d9d8c04b441a50501b8f0228d9e22ce2f9ef91343d2e67de5879e4` | 53777 | 일치 |
| 15 | output/enterprise-ui-v6v7/final/evidence/legacy-workloads.json | `7d7bedb7ec95a8ed84906bdd3bbc189ad90bfdea25e4d2ef1136a7c4178200e4` | 1305 | `c6878e1945cc28440a29ddbbd332ad42f79bb1b6b0e946d0e835290dc295c9fa` | 1455 | 일치 |
| 16 | output/enterprise-ui-v6v7/final/evidence/legacy-workloads.png | `d5a9a4b750f2eb3b78923c69a450a16cd8a9349655ff7a85857f1f107b035225` | 75269 | `6ab7e676b0f7334a97c67844cfaaae184082e8fed73daf4769abbd23b3819f72` | 78464 | 일치 |
| 17 | output/enterprise-ui-v6v7/final/evidence/normal-commercial.json | `60291efcd2620d16792b24acdd7000ec4ac1061a2e9395b768eb1229a1eea9a3` | 1302 | `f549f03cc7d8c0435bd82f06472bb656624b5a1ca2eda2d804db65d8acd56f22` | 1660 | 일치 |
| 18 | output/enterprise-ui-v6v7/final/evidence/normal-commercial.png | `47f9416d454db3852cae086fa6030fc6a29464300d9be0d6171bd38f14b3d4ff` | 55503 | `7ed145cd6046c82357701fe6b8fe670a99eeefb362577d275aa7c4e0fb6008e6` | 67230 | 일치 |
| 19 | output/enterprise-ui-v6v7/final/evidence/normal-customer.json | `d7142a2f630a0c16372d6c518167f8c2302a0c93ce882292c19ec0f01936884b` | 1245 | `f44dd0696a71c352fc60844ffab36eeaa1549cb48cfbcb90a4b8b241cc2de0a0` | 1603 | 일치 |
| 20 | output/enterprise-ui-v6v7/final/evidence/normal-customer.png | `47f9416d454db3852cae086fa6030fc6a29464300d9be0d6171bd38f14b3d4ff` | 55503 | `7ed145cd6046c82357701fe6b8fe670a99eeefb362577d275aa7c4e0fb6008e6` | 67230 | 일치 |
| 21 | output/playwright/enterprise-ui/followup-contract-mobile.png | `72077a2b44e16ba299c88d139e7ec42b26e222a766b73cb97b39631f8350a707` | 373230 | `55251fe6969edf606fd817686d7facdca11463f2045aa99b0aa972ebfce98bd5` | 370922 | 일치 |
| 22 | output/playwright/enterprise-ui/followup-demand-mobile.png | `00674a440549f213968237d3963673193907692a3ffb84906b48bfaaf088c481` | 224816 | `e2ed8b62458ab110afcf20190e72f5a73efae66879cda55f6f7635b4a7bf4dae` | 223987 | 일치 |
| 23 | output/playwright/enterprise-ui/followup-goodput-mobile.png | `717a0d504324aa89e11dd42ea09092796d15faadb06363889a6d6345ea32dfce` | 299387 | `c1e5be021929980206fcd1f56f7d74f7364b3c7b5dab42af2d9c2370795cdd1a` | 304255 | 일치 |
| 24 | output/playwright/enterprise-ui/followup-redeployment-mobile.png | `75ffa06aff6ff1376fe02648321eeaf5eff4b6fee1cf1a7f2759c8b694164524` | 303145 | `a43ce1f1ffa5063806ed1befc12290737e5fd1344dc24c5113234cabc3858bc4` | 305622 | 일치 |
| 25 | output/playwright/enterprise-ui/followup-technical-desktop.png | `413045ed43472e18044897354d9a457ed32b3acb9e56c7aeb8bab49eaabfaa34` | 332738 | `cbf6cbb3fa6483e9a3201460939b0d5a96b7f78f3d552d0e9b982147404a230c` | 353186 | 일치 |
| 26 | output/playwright/enterprise-ui/followup-technical-mobile.png | `5658c1383494a9d030b4dc68c4f2478069b5967f2dd4d9cc1c52816cf100416a` | 419054 | `ed6b3f22f924fa31f40765281b4dd3d3272cf9795fe85cd9331a9f6942b51816` | 423896 | 일치 |
| 27 | output/playwright/enterprise-ui/P01-frozen-review.pdf | `440f25098c113fb9a7a40d4b7e275ce22c9a31671d138f4c96ef7eabbee01b71` | 219573 | `1cb4fb1adceffbaee0e359526c035321a7d480a8df2913e4dd8adf6b3fe00598` | 242089 | 일치 |
| 28 | output/playwright/enterprise-ui/P01-print.png | `ac28905b1b4a8acbc113f58038ef84444ae28b7ca26e081f79de573b44ba5a6e` | 62374 | `0e2a28d448932f39cda20721a904babe9250ccdcfbbbe94cba63f2211ff6d287` | 68300 | 일치 |
| 29 | output/playwright/enterprise-ui/S01-1440.png | `59b9e3a92981e4911cdc45f49c54a7ab42f865d4ca8e9dd36402a4f8a4ea112b` | 140880 | `fae6bbfdf8c36a073da9b22144b802682b70c401a95743aeb3bae6f4713aea39` | 157285 | 일치 |
| 30 | output/playwright/enterprise-ui/S01-390.png | `c11f765577f9241d8dbe1f0bcd3dec874ef99cca7c3b330d1342cee8d8d29903` | 159020 | `a7ec735824f57ff5ef47024b97d56699255fb2f214da0a6c9b6ae5f27a9e8eb4` | 163272 | 일치 |
| 31 | output/playwright/enterprise-ui/S02-1440.png | `23731fae0ea43cfac85f1d44a372c5e0b5397853fd30b286aa5eb5b553eb2187` | 163102 | `790d61fd55953d7c7587aec6ef5d9df3109c43ae0a8582a4f9d368d4a957db72` | 186672 | 일치 |
| 32 | output/playwright/enterprise-ui/S02-390.png | `0c7f61ac9507fffceb43679b3380b75dc8c71de6384e625491d1c1d8323b4411` | 152014 | `f180e03e0df43616b9685296b5f547ab75a0f1ac28315aa87aa621954fa846a6` | 161499 | 일치 |
| 33 | output/playwright/enterprise-ui/S03-1440.png | `a3f344ac56520cb1ba598b5a0240aef1e72d136126df872468b8f940a3783e4f` | 139809 | `716bbd522b5d246afa2f05f8398785e3fcc80397dd65f765b69881ec8e1659a3` | 161347 | 일치 |
| 34 | output/playwright/enterprise-ui/S03-390.png | `cc6c8ae4a799543d8ecd3c197076c6b0f36724a3805a6cf831084cbac003ab8e` | 142564 | `fb4dee7ea1d0fcc8f6e8dc71f079d00a7df0f15179deaa5eb348df529c9dea5b` | 149306 | 일치 |
| 35 | output/playwright/enterprise-ui/S04-1440.png | `758e01623ef4aaeda7dda5f6199f763e0c62d8527d3ad33d33a7f214084517df` | 310825 | `e78cb7aa4376116f3828e7c7f8bcc898f0127582caa46143af4e80e605763a19` | 327762 | 일치 |
| 36 | output/playwright/enterprise-ui/S04-390.png | `91e117d47d4c4ea4813adc4de53bb12d6622fac1afc699cdb9994988a4a9b435` | 398202 | `bea309cdbd9bf15864abde2d6a7c81b685be679521fdfa58b4e2f87c03dba2ea` | 397943 | 일치 |
| 37 | output/playwright/enterprise-ui/S05-1440.png | `9f6b093f24afa534e16c42628e0bc1e4a75f7e60833b7ab4c6c32157f663cf84` | 157659 | `665f8c8ff56189cc31e521b2a2fd6ec4338a3dff63b1bdf64837563c239523c0` | 177458 | 일치 |
| 38 | output/playwright/enterprise-ui/S05-390.png | `01a2b4d52365ed2096fa6f816684b895276e872d4f6d98c870e46d510c769c47` | 161829 | `eab36b1c319df790bd037a9af1519cf0a91d6d297c01b45bb8d301457cae5be4` | 168872 | 일치 |
| 39 | output/playwright/enterprise-ui/S06-1440.png | `8043e839f92326d44fbac4d3cb76335b31327f12fc81bff17647bf1b9e57e389` | 201826 | `d5cee6d9a78513b9ed455631e10b5de00e504d4e8ad540406e44754fe52d9593` | 221388 | 일치 |
| 40 | output/playwright/enterprise-ui/S06-390.png | `7ca11c57f23f199f54007d4ba71f53077d014f142e3128ee887c782042958758` | 226696 | `53346a309f183f196fdfd74ab71a600c1a0d6c444a813f821cbd2c0972ba7bf2` | 226985 | 일치 |
| 41 | output/playwright/enterprise-ui/S07-1440.png | `a2006c46598aba6fde2a5dc9f9c1c716ecd54f64ee95489b06b122efe05a0d09` | 262633 | `8fef3cc56a27b7b76d0853df3aac231546be6943caca5e2aa4c78f08c54163c2` | 281000 | 일치 |
| 42 | output/playwright/enterprise-ui/S07-390.png | `78e86419ef6f13213776c9d47ca2f20c0bf06ec103bafd5319a78e99069d4f3d` | 298114 | `d96d2945665f88b1b34765c09a7319d4343824243e37dc741cce4660b6bbfa83` | 299184 | 일치 |
| 43 | output/playwright/enterprise-ui/S08-1440.png | `5a10d151282aaf1f914e0f72bb103ad5413d536e75d5caf34e50545115f423f5` | 248894 | `f1ff417fe549e0a55f0fb3bec24c80517162e09bea546b8f7962996e778d39c5` | 266466 | 일치 |
| 44 | output/playwright/enterprise-ui/S08-390.png | `adc7306cbc0dc9823358a28784521a0650e2685dc85a8a65ef3bc62aef2b8b7a` | 232125 | `33672dd2d8b86611fb466d97e67e86a8f7df98c3c8619d6b0d462349cca37b7f` | 244815 | 일치 |
| 45 | output/playwright/enterprise-ui/S09-1440.png | `b4839a9a88149cee510d332391db9e83e785de71639329e7b3cc15bcebdda7b6` | 198765 | `1ddf63ddcaeae26756a1ae203c61eb45d11d709a5020b90c7975cddcf59e3e4f` | 236618 | 일치 |
| 46 | output/playwright/enterprise-ui/S09-390.png | `32fb2f58b062989101e28f3a3be9abb1669036817c89a477acb9b99988a85aef` | 205747 | `d28b7719968555b5d2193b4280c1add3144fa6b0fc4117316963e6bef32346c8` | 231929 | 일치 |
| 47 | output/playwright/enterprise-ui/S10-1440.png | `84618757cd30cda7dbaae41e8faad9318a3738f3f50a5a33edd4b72b8ee4dff1` | 145271 | `25906c3613b0f27d0e857b6799569c36050d61ff139aeedaa18861bfc9edf893` | 166636 | 일치 |
| 48 | output/playwright/enterprise-ui/S10-390.png | `1dd016645564eb68b95d2f0cc803b286e19ae816035f46f8ec1f50bf3c6ea9a1` | 137021 | `da1b9453712daca925cf513ed266f66751737cba0f7e5383c9feaddf3723ce6c` | 148457 | 일치 |
| 49 | output/playwright/enterprise-ui/S10-correction-390.png | `9fb0a0ed4651ee44c52541c080d6dd4319b30ff9d1f05d20226a90f007a8e4c3` | 180760 | `4897907e3f715fa55d416e67adf879ad6d369c919a5ca7d2204e46319c2267bc` | 190952 | 일치 |
| 50 | output/playwright/enterprise-ui/S11-1440.png | `ca5c584c98e695dcc9a90232aff93968603f89fd3aa6bb9165d609c59db25c5a` | 198328 | `e9f14a85efe1167bb525ddac54e161388d7134a1d22af47ad7eab796aa451c58` | 213228 | 일치 |
| 51 | output/playwright/enterprise-ui/S11-390.png | `370c80a3780d8dff4e8e24380080c490c8c9a789d162ad9c26e0abc90ed2e38f` | 202164 | `e45cca6d7cf35571e7065c6af6958f6b82aaa550201add456e414c2091e62bb5` | 201020 | 일치 |

## 남는 제한

사용자가 선택한 과거 보관 시점으로 되놓는 작업은 완료됐습니다. 사고 직전 통합 output의 bytes는 확보하지 못했으므로 **정확한 사고 직전 원복은 확인할 수 없습니다.** 새 복구는 기존 51개 경로의 쓰기 영향이나 보호 포트 접속 시도를 없었던 일로 만들지 않습니다. 사고 후 bytes와 사고 기록은 별도로 남아 있습니다.

부모가 진행하는 안전한 fixture-suite-run.py 계열의 기존 380건 검증과 보호 51개 before/after 확인은 별도 실행입니다. 아직 진행 중인 시험을 PASS로 기록하지 않으며, 이 해시 대사를 전체 품질·UI 인수·전체 목표 완료의 증거로 확대하지 않습니다.

