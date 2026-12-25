# archive/v93-legacy — v93 구버전 본편 보관소

- **보관 날짜**: 2026-12-25 (KST)
- **보관 이유**: 사용자 승인 `"본편 재정비해" / "기존꺼 지우고"` → 선택지 1 `🗂️ 추천 · 구버전은 archive/ 보관 후 본편 새 판으로 교체 (안전·복구 가능)`.
  v2 새 판(클린 슬레이트, `src/v2/*` + 새 `index.html`)을 `medieval-guild/` 루트에 올리면서, v93 구버전 본편을 삭제하지 않고 이 폴더로 `git mv` 하여 전체 히스토리와 함께 복구 가능하게 보관했다.

## 들어 있는 것
- `index.html` — v93 구버전 본편 진입점 (새 v2 `index.html` 은 `medieval-guild/index.html`)
- `src/` — v93 본편 모듈 전체 (구 `medieval-guild/src/` 를 그대로 이동, 상대 경로 `./src/...` 유지)

## 들어 있지 않은 것 (원 위치 유지 — 의도적)
- `medieval-guild/viewer-apose.html`, `viewer-vfx.html`, `viewer-goddess.html`, `viewer-trex-proc.html` — 독립 뷰어(다른 작업이 편집 중일 수 있어 손대지 않음)
- `medieval-guild/assets/`, `vendor/`, `styles/`, `qa/`, `data/`, `docs/`, `sandbox/`, `test/`, `tools/`
  - 그래서 보관된 `index.html` 은 `./src/...` 는 찾을 수 있지만 `./styles/...` 링크만 원 위치(`../../styles/`)를 가리키지 않아 스타일이 빠진 상태로 열린다. 복구가 필요하면 `index.html`·`src/` 를 `medieval-guild/` 루트로 되돌리면 100% 원상복구된다.

## 복구 방법
```bash
git mv medieval-guild/archive/v93-legacy/index.html medieval-guild/index.html
git mv medieval-guild/archive/v93-legacy/src medieval-guild/src
```
(또는 `git checkout <v2 이전 커밋> -- medieval-guild/index.html medieval-guild/src`)
