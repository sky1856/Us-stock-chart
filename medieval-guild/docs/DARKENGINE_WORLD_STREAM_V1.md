# 다크엔진 계층 월드 전환 v1

하나의 아르카 성단 연표에서 성단, 행성, 도시, 지상, 격납고를 오가는 독립 WebGL 2 시연이다. 렌더러를 재사용하고 장면마다 좌표 단위, 카메라, 메시와 텍스처를 따로 관리한다. 새 장면을 준비하는 동안 이전 장면과 저장 가능 상태를 유지한다.

## 사용법

자동 검사 결과의 `DarkEngine_World_Stream.html`을 WebGL 2와 모듈 가져오기 지도를 지원하는 브라우저에서 연다. 네트워크 연결은 필요 없다. 저장소의 HTML은 빌드용 템플릿이다.

- 성단에서 별을 누르면 그 항성계의 대표 행성으로 이동한다. 행성의 지명과 도시의 거리 표식을 누르거나 하단에서 다섯 단계를 선택한다. **이전**은 한 단계 위로, **성단으로**는 전체 지도로 이동한다.
- 드래그로 회전한다. 마우스 휠과 두 손가락, 오른쪽 버튼으로 확대·축소하거나 시점을 초기화한다. 방향키도 사용할 수 있다. **이동 취소**는 진행 중인 이동만 취소한다.
- 연표에서 360일을 선택하면 잔광문의 소속이 새벽 공화국으로 바뀌고 황금의 그림자에 동반자가 없어 보행이 차단된다. 720일에는 다시 조종할 수 있다. 기체는 한 대를 전시하며 다른 항성계에서도 동일한 기체를 시험한다.
- 지상의 **기체 보행**은 대로에서 시작한다. **정지** 또는 시험 구간 끝에서 두 발을 정렬한다. 위치와 단계별 카메라는 같은 행성 안에서 유지한다. 지상 재진입 시 저장 위치에서 정지한 자세로 시작한다. 기체 애니메이션 위상은 저장하지 않는다.
- **위치 저장**은 해당 브라우저의 한 슬롯에 날짜, 대표 행성, 단계, 로컬 위치, 시점과 화질을 저장한다. 브라우저가 로컬 파일의 저장을 제한하면 현재 탭 메모리만 사용한다. **복원**은 저장 버전, 목적지와 좌표를 검증한다. 상단 설정에서 형상과 텍스처 개수를 확인하고 경량·고화질을 전환한다.

## 모듈 연결

`createWorldStream({world,sites,revision,createStreamCoordinator,load,onReleaseError})`로 생성한다. `world`는 #1026의 불변 월드다. `sites`의 각 지점은 고유한 id, 행성 id인 planet, 도 단위 latitude와 longitude, m 단위 radius를 갖는다. 지점·지형·세계 정의가 바뀌면 호스트가 revision도 바꿔 다른 저장값의 적용을 차단한다.

```js
const stream = createWorldStream({
  world, sites, revision: 'atlas.1', createStreamCoordinator,
  load: request => buildScene(request, world)
});
await stream.go({site: 'vesper', layer: 'planet', day: 120, quality: 'mobile'});
stream.setView([0.1, 0.2, 1], [0, 0, 0]);
const saved = JSON.stringify(stream.save());
await stream.go({layer: 'city'});
await stream.restore(JSON.parse(saved));
stream.dispose();
```

`go`와 `restore`는 정상 교체 시 true, 취소 시 false로 완료된다. 입력 오류와 준비 실패는 예외를 반환하며 기존 장면은 유지한다. `current`는 성공한 장면만 노출한다. `state`는 확정 데이터, `target`은 준비 중인 목적지다. 연속 요청은 마지막으로 확정된 상태를 기준으로 한다. 대기 중 시점 변경은 거부한다.

`load`는 생성 직후 `own(() => resource.dispose())`로 장면 전용 자원을 등록한다. 비동기 작업을 나눈 지점에서 signal.aborted를 확인한다. 취소되면 등록의 역순으로 회수하며, 늦게 등록된 자원은 즉시 회수한다. 공용 렌더러와 외부 자산은 이 장면의 소유물로 등록하지 않는다. 등록한 해제 함수는 동기 방식이다. #515 대기열에서 최대 두 개의 준비 작업을 병행한다. 취소가 이미 실행 중인 호스트 작업을 강제로 중지하지는 않는다.

성단은 상대 광년, 궤도는 AU, 행성은 중심 기준 m, 착륙지는 동쪽·위·남쪽 순의 국지 좌표를 쓴다. `surfaceFrame`의 `toBody`, `fromBody`는 지표 접평면과 행성 좌표를 변환한다. `relative`는 GPU 업로드 전 두 위치를 뺀다. 항성 간 거리와 지상 좌표를 단일 부동소수점 행렬에 합하지 않는다. 카메라는 좌우·상하 라디안과 거리 배율을 기록한다.

## 빌드 및 검사

저장소 루트에서 아래 커밋의 해당 경로를 `inputs/<폴더>/medieval-guild` 아래에 원래 디렉터리 구조로 준비한다. [자동 검사 설정](../../.github/workflows/darkengine-world-stream.yml)에 체크아웃 경로가 있다.

| 폴더 | 입력 | 고정 커밋 |
| --- | --- | --- |
| stream | #515 비동기 대기열 | 0a485beb9f3bb511e4a65ffb6d953ed82b2bdda9 |
| atmosphere | #1024 대기와 산맥 | 7d32a1be756cc49c2b4fb126b65a73e26f275ffa |
| stellar | #1026 성단 월드와 시연 JSON | d2663440df64b369260a118b6e13bbcae21e0b6c |
| walker | #1028 보행과 기체 모델 | 81a438c3bcf164ac919cdacb88eb86a498d2e4d8 |

Node 24에서 `node --test medieval-guild/qa/test_darkengine_world_stream_v1.mjs`를 실행한다. Python 3으로 `python3 medieval-guild/qa/test_darkengine_world_stream_webgl.py --build`를 실행하면 단일 HTML이 생성된다. Playwright 1.56과 Chromium을 설치하고 --build 없이 실행하면 브라우저 검사까지 수행되며 `world-evidence`에 결과가 남는다.

## 범위

#1027의 계층별 좌표와 장면 교체를 다룬다. 시연 지명·대표 행성 선택·반지름과 건축물은 시험 설정이다. 도시와 대로는 동일한 배치를 재구성한다. 단계별 이동은 새 장면을 준비해 교체하는 방식이다. 연속 궤도 비행, 실시간 원격 지형 타일 전송, 전 행성 탐험과 본편 세이브 연동은 지원 범위 밖이다. Chromium 소프트웨어 렌더링으로 실제 모바일 GPU의 프레임 속도나 발열은 판정할 수 없다.
