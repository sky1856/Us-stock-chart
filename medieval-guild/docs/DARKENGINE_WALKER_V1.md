# 다크엔진 거대 이족 기체 v1

한 대의 기체를 직선 시험로에서 움직이는 운동학 모듈이다. 기체 구동, 3D 외장과 시연 화면은 따로 사용할 수 있다. [아르카 성단 설정](https://github.com/sky1856/Us-stock-chart/pull/1#issuecomment-8280457605)에서 명칭과 편성을 가져왔다. 외관, 치수, 지형, 동조율과 손상 수치는 시연용이다.

## 실행

`medieval-guild`에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행하고 [시연판](../preview/darkengine-walker.html)을 연다. 브라우저는 WebGL 2와 ES 모듈을 지원해야 한다. 자동 검사 결과의 `DarkEngine_Walker.html`은 서버 없이 실행되는 단일 파일이다.

- **정지**는 현재 동작을 마친 뒤 양발을 나란히 둔다. **일시 정지**는 재생 시간을 즉시 멈춘다. **한 걸음**은 다음 착지까지 진행한 후 양발 지지 자세를 유지한다.
- **관절 점검**은 외장만 숨기고 고관절·무릎·발목의 연결선을 그린다. 마우스 또는 터치로 회전하고 휠로 확대한다.
- **시험 지형**을 바꾸면 출발점에서 새 보행을 계산한다. **성단 연표 상태**는 #1026의 0·120·360·720일 편성을 재현하는 고정 시연값이다. 기존 성단 파일과 실시간으로 통신하거나 게임 저장값을 쓰지 않는다.

## 호스트 연결

```js
import { createWalker, trackHeight } from './src/shared/darkengine_walker_v1.js';
import { createWalkerRig } from './src/shared/darkengine_walker_rig_v1.js';

const heightAt = trackHeight('flat');
const drive = createWalker({heightAt, speed:1});
const model = createWalkerRig({THREE, scene});
drive.command('walk');

function render(dt) {
  const pose = drive.update(Math.min(dt,0.1));
  model.apply(pose,0);
  renderer.render(scene,camera);
}

function onWorldDay(world, day, id) {
  const unit = world.at(day).rigs.find(r => r.id === id);
  drive.setRig(unit ?? null);
}

function unload() {
  drive.dispose();
  model.dispose();
}
```

- 좌표는 Y축 위, +Z 전진, 단위는 m·초·라디안이다. `heightAt(x,z)`는 고정된 종단면의 높이를 반환한다. 평지, 13.5% 경사, 단높이 0.32 m와 디딤폭 2.2 m의 계단을 제공한다. 가로 기울기, 자유 선회와 불규칙한 암반은 지원하지 않는다.
- `pose.legs`에는 월드 좌표의 양쪽 고관절·무릎·발목·발바닥, 지지 여부와 장갑 이동량이 있다. `model.apply(pose,groundY)`는 전진 거리와 기준 높이를 뺀다. 월드에 직접 놓으려면 `model.root.position.set(0,groundY,pose.z)`로 복원한다. 지형도 같은 원점 기준을 써야 한다.
- 고정 간격은 1/120초다. `update`는 0~0.5초를 받는다. 다음 발 디딤을 33개 자세에서 먼저 확인하고 매 틱 다시 검사한다. 정해진 가동 범위를 넘거나 지형 샘플이 유효하지 않으면 마지막 유효 자세를 유지하고 `status.fault`에 사유를 남긴다. 원인을 제거한 후 다시 생성한다.
- 기체의 기본 관절은 측면 기울기와 한 방향 무릎 힌지로 움직인다. 외부에서 `createWalker({solveTwoBoneIK})`로 #364의 계산 함수를 전달해도 된다. 무릎 좌표로부터 계산한 발목이 목표에서 1 µm 이상 벗어나면 거부한다.
- `drive.setSpeed`는 0.2~2배다. 출력은 `power/base`와 `hull × sync / 10000` 중 낮은 값이다. `rig`를 지정하지 않고 생성하면 독립 시험 모드다. 실제 게임에서는 첫 프레임 전에 해당 기체나 `null`을 명시한다. 동반자 결원이나 출력 상실 시 진행 중인 발을 내리고 두 발을 정렬한다. 복구 뒤 재출발은 명시적인 보행 명령이 필요하다.

## 검증 범위

무릎 앞 덮개는 각도 이등분선을 따른다. 허벅지와 정강이 주 장갑은 최대 후방 돌출 길이와 굽힘각으로 계산한 거리만큼 물러난다. 각도 이등분면에 투영한 두 주 장갑의 간격 목표는 최소 0.16 m다. 실제 메시 정점으로 이 간격을 별도 측정한다. 전신 모든 부품의 충돌, 힘·토크, 전도와 구조 강도는 계산하지 않는다. 치수는 게임 시연용이다.

`node --test qa/test_darkengine_walker_v1.mjs`로 호환성 검사를 제외한 테스트를 실행한다. CI는 고정 커밋의 #364와 #1026을 `compat/ik`, `compat/stellar`로 각각 받아 `WALKER_COMPAT=compat`로 호환성 검사까지 실행한다. 두 PR은 실행 파일의 의존성이 아니다. Playwright 1.56.0과 Chromium을 설치한 후 `python3 qa/test_darkengine_walker_webgl.py`를 실행하면 `gfx-evidence`에 시연판·캡처·검사 로그가 생성된다. 소프트웨어 렌더링 결과는 실기기 프레임 속도나 발열 측정값으로 사용할 수 없다.
