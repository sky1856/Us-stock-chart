# MUSE #638 strict parser fixture (vendored snapshot)

- 원본: PR #638 (`muse/device-qa-consolidated-v1`) — `medieval-guild/src/dungeon/device_qa_autoplay_v1.mjs`, `device_qa_report_v1.mjs`
- 용도: PR #644 `exportCombinedReportJson()` / `hook.exportReportJson()`가 #638 `parseInputText`·`normalizeAutoplay`·`previewAutoplayText` strict 계약을 통과하는지 대조하는 회귀 fixture(정상/진행 중/실패/취소/export-reimport).
- 수정: `device_qa_report_v1.mjs`의 `astra_device_qa_policy_v1.mjs` import 경로만 이 저장소 상대 경로(`../../../src/dungeon/astra_device_qa_policy_v1.mjs`)로 바꿨다. 로직은 #638 원문 그대로다.
