# 다크엔진 공통 대기 렌더링 v1

Three.js r169 기반 야외 장면에 하늘, 구름, 원경 산맥을 추가한다. 입력은 장면, 선택한 광원과 설정값이다. 게임 상태, 저장소, DOM, 네트워크와 프레임 루프는 호출자가 관리한다. 엔진 자체는 추가 카메라나 렌더 타깃을 만들지 않는다.

## 다른 맵에 연결하기

`medieval-guild` 루트에 있는 진입점에서 기존 Three.js 인스턴스를 전달한다. 장면을 만든 후에 한 번 연결한다.

```js
import { createDarkEngineAtmosphere } from './src/shared/darkengine_atmosphere_v1.js';

const sky = createDarkEngineAtmosphere({
  THREE, scene, light: sun, tier: 'mobile', preset: 'clear',
  origin: {x: 0, y: 0, z: 0}, radius: 520, seed: 193,
  coverage: 0.51, wind: 0.0026, reducedMotion: false
});

// 기존 물 셰이더가 있는 경우에만 등록한다.
const unbind = sky.bindWater({
  uSunDir: water.material.uniforms.uSunDir,
  uSkyZenith: water.material.uniforms.uSkyZenith
});

// 기존 업데이트 루프에서 광원과 물을 갱신한 후 그리기 직전에 호출한다.
function render(dtSeconds) {
  sky.update(dtSeconds);
  renderer.render(scene, camera);
}

sky.setPreset('sunset', 1.5);
sky.setCoverage(0.4);
sky.setTier('high');

// 물만 먼저 제거하는 경우 또는 맵을 나갈 때 호출한다.
function unload() {
  unbind();
  sky.dispose();
}
```

- 지원 범위는 WebGL 2, Y축 위, 변환 없는 Three.Scene, 원근 카메라와 일반 깊이 버퍼다. 직교·역방향 깊이·로그 깊이 카메라는 대상에서 제외했다.
- `origin`은 원경의 중심이다. 플레이 영역이 반경의 절반 안에 있도록 잡고 카메라의 원거리 클리핑 거리는 중심까지의 거리에 반경의 1.7배 이상을 더해 둔다. 하늘만 필요한 경우 `mountains: false`를 사용한다.
- `light`는 방향광이다. 지정하면 매 프레임 광원과 타깃의 월드 좌표에서 방향을 계산한다. 생략 시 `direction` 또는 `setDirection({x,y,z})`을 사용한다. 색·강도·안개·그림자는 호스트가 제어한다.
- `setPreset`은 `clear`, `sunset`, `moonlit`을 지원한다. 두 번째 인자는 전환 시간(초)이다. `update`는 긴 정지 후에도 한 번에 최대 0.1초만 반영한다. `setReducedMotion(true)`는 바람을 멈추고 색 전환을 즉시 마친다. `coverage`는 0~1, `wind`는 초당 텍스처 반복 횟수(−1~1)다.
- `bindWater`는 `uSunDir`(Vector3), `uSunColor`, `uSkyHorizon`, `uSkyZenith`(Color) 중 한 개 이상을 받는다. 이름이 다른 경우 위 예제처럼 대응하는 `{value}` 슬롯을 매핑한다. 빛 방향과 반사색을 공유한다. 공통 모듈은 반사용 카메라를 추가하지 않는다. 호수 예제에 한해 자체 물 셰이더가 저해상도 반사 화면을 별도 캐시에 보관한다. 이는 아덴성에 적용되지 않으며 위 모듈 비용과 별개다. 연결 중 해당 값은 읽기 전용으로 취급한다.
- `replace: [existingSky, existingRange]`에 명시한 장면 객체만 숨긴다. 한 장면에 인스턴스 한 개만 허용한다. `dispose()`로 원래 가시성과 물 슬롯을 복구한다. `setTier` 시 그룹이 바뀌므로 `sky.group`을 다시 읽는다. 매 프레임 품질 변경은 피한다.

## 자원 예산

| 품질 | 능선 | 구름 텍스처 | 그리기 호출 | 삼각형 | 정점·인덱스와 밉맵 포함 텍스처 |
| --- | ---: | ---: | ---: | ---: | ---: |
| mobile | 2 | 128² | 2 | 3,937 | 197,828 바이트 |
| high | 3 | 256² | 2 | 17,409 | 811,992 바이트 |

호출·삼각형 수는 하늘과 산맥을 그리는 단일 패스 기준이다. 하늘만 사용하면 1회, 삼각형 1개다. 바이트 수는 배열과 RGBA8 텍스처 크기의 합이다. 드라이버 메모리, 셰이더, 기존 장면 비용, 실기기 프레임 시간은 별도로 측정한다.

## 실행과 확인

`medieval-guild`에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행하고 브라우저에서 연다.

- [독립 호수 예제](../preview/darkengine-atmosphere.html)에서 시점을 드래그하고 화질, 구름, 시간대, 정지를 조작한다. 더블클릭으로 시점을 초기화한다.
- 아덴성 외성은 `act2_arden.html?preview=1&atmosphere=mobile` 또는 `act2_arden.html?preview=1&atmosphere=high`로 연결한다. 매개변수가 없거나 지원하지 않는 값이면 원래 배경을 쓴다. 모듈 로드·연결 실패는 `window.__ARDEN__.atmosphereError`에서 확인한다.
- `node --test qa/test_darkengine_atmosphere_v1.mjs`로 기하 구조, 전환, 해제, 입력 검사를 실행한다.
- Playwright 1.56.0과 Chromium 설치 후 `python3 qa/test_darkengine_atmosphere_webgl.py`로 실제 렌더링을 확인한다. `gfx-evidence`에 오프라인 예제 HTML, 전후 화면과 `checks.json`을 생성한다. CI는 소프트웨어 렌더러로 동작하므로 휴대폰 성능이나 Safari 호환성은 별도 검증이 필요하다.
