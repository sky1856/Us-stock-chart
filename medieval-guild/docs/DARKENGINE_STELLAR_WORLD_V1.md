# 다크엔진 성단 월드 v1

별과 행성의 위치, 세력, 기사·동반자·기체, 항로를 **같은 날짜**로 조회한다. 입력은 순수 JSON이고 렌더러, DOM, 저장 슬롯, 네트워크에 의존하지 않는다. 호스트는 기존 장면을 유지한 채 새 정의를 검증하고 성공했을 때만 새 인스턴스로 바꾼다.

## 시연과 설정의 경계

[아르카 시연 데이터](../preview/arca-stellar-world.json)는 [기존 세계관 메모](https://github.com/sky1856/Us-stock-chart/pull/1#issuecomment-8280457605)의 초제국 붕괴 이후 시대, 황혼 왕국 아르카디아, 새벽 공화국, 카이로스·세레나·황금의 그림자와 백은의 새벽 명칭을 사용한다. 다른 지명·세력, 좌표, 행성, 전쟁과 휴전 등 사건 및 수치는 엔진 동작을 검증하기 위한 예시다. 백은의 새벽은 탑승자가 정해지지 않아 빈 자리로 표시한다.

`medieval-guild`에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행하고 [성단 지도](../preview/darkengine-stellar-atlas.html)를 연다. 별을 선택해 목적지를 바꾸고, 연표를 움직이거나 사건을 선택한다. 행성 궤도 탭은 선택한 항성계에 속한 행성들을 표시한다. 드래그로 시점을 회전한다. 설정을 내보내 JSON을 수정한 뒤 다시 불러오면 된다. 파일은 로컬에서만 처리하며 시연판의 입력 제한은 4 MiB다. 내보내기는 전체 세계 정의를 저장한다. 화면 시점과 날짜는 포함하지 않는다.

## 지도에서 세계 편집

1. **세계 편집**을 열고 항성계 이름과 소속, 연결할 기존 항성계, 비행 일수와 좌표를 입력한다. 첫 행성 입력은 선택 사항이다. 시연판에서 추가한 행성은 반경 1 AU, 주기 365일로 시작한다. 이후 JSON에서 상세값을 바꿀 수 있다.
2. 영유권, 항로 봉쇄·해제, 세력 관계, 기체 내구도, 탑승자 배정은 빈 날짜에 새 사건으로 추가한다. 시작일의 경과 일수는 0이다. 기존 사건의 내용을 바꾸거나 같은 날 여러 변경을 묶을 때는 JSON의 해당 `changes`에 통합한다.
3. **직전 변경 취소**로 최근 6회의 편집·불러오기를 되돌릴 수 있다. 새로고침 시 편집 내용과 취소 이력은 사라지므로 **내보내기**로 저장한다.

파일을 읽는 동안에도 지도를 볼 수 있다. 다른 파일을 선택하면 마지막으로 선택한 파일만 적용한다. 이 파일에 오류가 있어도 앞선 파일을 대신 열지 않는다. **세계 편집**을 열면 읽던 파일의 적용을 취소하므로 작성 중인 입력과 직전 변경 취소가 보호된다. 파일을 적용한 뒤 **직전 변경 취소**를 누르면 적용 직전의 세계, 날짜, 시점, 선택한 항목과 탭으로 돌아간다.

## 공통 모듈 연결

```js
import { createStellarWorld } from './src/shared/darkengine_stellar_world_v1.js';
const def = await (await fetch('./preview/arca-stellar-world.json')).json();
const world = createStellarWorld(def);
const day = 120;
const view = world.at(day, 'arcadia');
const trip = world.plan('vesper', 'dawn', day, 'arcadia');
const next = world.transit('gate', day, 'arcadia');
const politicalState = world.relation('arcadia', 'republic', day);
const xyzAU = world.relativeAU('planet0', 'vesper', day);
// Three.js 장면에 연결할 때 선택한 기준점 근처의 상대 좌표를 월드 단위로 변환한다.
planetMesh.position.fromArray(xyzAU).multiplyScalar(unitsPerAU);
```

- `world.definition`은 검증한 독립 사본이다. 조회 결과도 읽기 전용이다. 원본 JSON의 변경은 기존 인스턴스에 반영되지 않는다.
- `world.withSystem(system, {planets, lanes})`은 새 항성계와 그에 연결된 행성·항로를 한 번에 추가한다. `world.withEvent({day, title, changes})`는 연표 속 빈 날짜에 사건을 삽입한다. 둘 다 이후의 모든 사건을 검증하고 새로운 월드를 반환한다. 오류 시 기존 인스턴스에는 변화가 없다. 이 편집 함수들은 프레임 루프 밖에서 호출한다.
- `at(day, faction)`은 해당 일자의 주권, 항로별 상태와 다음 출발 가능일, 행성의 상대 위치, 기체 가동 상태와 그날까지의 사건을 반환한다. 국가 관계는 `relation(a,b,day)`으로 조회한다. 전체 정의와 항로 예측에는 미래 사건이 들어 있으므로 비공개 서사가 있으면 서버에서 필요한 결과만 전달한다.
- `plan(from,to,day,faction)`은 대기를 포함해 가장 일찍 도착하는 양방향 경로와 구간별 `leave`, `arrive`, `wait`를 반환한다. `transit(lane,day,faction)`은 해당 항로의 가장 빠른 출발일이다. 불가능하면 두 함수 모두 `null`을 반환한다. 같은 장소로 이동하면 0일이다. 세력 생략은 중립 교통을 뜻한다. 시연판은 출발일의 출발지 소속을 사용한다.
- 운항 중과 도착일을 포함해 어느 한쪽이 적대 세력의 영토이거나 봉쇄 중이면 해당 출발편을 제외한다. 출발 창은 이륙일에만 적용한다. 이미 정박한 기체는 대기 중 항구 소유권이 적대 세력으로 넘어가도 항구 안에서 기다릴 수 있다. 적대 상태가 해제되고 출발부터 도착까지 통행할 수 있는 첫 운항편을 사용한다. 항로 상태는 `open`, `window`(개방 대기), `blocked`(봉쇄), `war`(적대), `unsafe`(도착 전후 제한 또는 시간 범위 초과)다. 연표는 작성된 미래를 알고 계산하며 실제 전쟁이나 경제를 자동 생성하지 않는다.

## 데이터 작성 규칙

입력은 `schema: 1`과 `name`, `daysPerYear` 및 아래 배열로 구성한다. ID는 소문자로 시작하는 영문 소문자·숫자·하이픈·밑줄 1~48자로, 종류에 관계없이 고유해야 한다. 항로를 제외한 각 객체에는 `name`이 필요하다. 날짜는 0~1,000,000,000일의 정수다. 0일은 1년 1일이다.

| 배열 | 주요 필드 | 한도 |
| --- | --- | --- |
| factions | id, name, color(6자리 HEX) | 1~32 |
| systems | id, name, owner(세력), pos(광년 단위 3차원 좌표) | 1~128 |
| planets | id, name, system, au(반경), period(일), phase·tilt(도) | 0~1,024 |
| lanes | id, a·b(항성계), days(비행일), period·window·offset(주기·개방 일수·시작일), blocked | 0~512 |
| people | id, name, role(`pilot` 또는 `partner`) | 0~1,024 |
| rigs | id, name, owner, pilot, partner, sync, hull, base(기본 출력), cost(내구도 1%당 수리비) | 0~256 |
| events | day, title, changes(변경 목록) | 0~1,024 |

사건을 날짜 오름차순으로 정렬한다. 같은 날 변경은 하나의 사건에 최대 64개까지 묶는다. `type`별 필드는 아래와 같다.

- `control`은 `system, owner`로 영유권을 바꾼다. `passage`는 `lane, blocked`로 봉쇄를 설정한다.
- `treaty`는 `a, b, relation`으로 세력 간 `neutral`, `allied`, `war`를 양방향 설정한다.
- `crew`는 `rig, pilot, partner, sync`를 함께 변경한다. 공석은 `null`이며 공석이 있으면 동조율은 0이다. 두 기체 간 교체는 같은 날의 모든 배정이 끝난 뒤 중복 여부를 확인한다.
- `hull`은 `rig, hull`로 내구도를 바꾸고 `transfer`는 `rig, owner`로 소유권을 바꾼다. 출력은 두 자리가 찼을 때 `floor(base × sync × hull / 10000)`이다. 수리비 견적은 `(100 − hull) × cost`다. 수리비가 자동으로 차감되지는 않는다.

좌표는 Y축이 위쪽이며 궤도는 단순 원 궤도다. 항성계 중심을 먼저 뺀 다음 천문단위로 변환하고 행성 오프셋을 적용한다. 지도는 직교 투영이고 행성 크기·발광 효과는 식별을 위한 도식이다. `at`과 경로 탐색은 날짜나 선택이 바뀔 때 호출하고, 매 프레임 전체 지도를 재계산하지 않는다.

## 검증

- `node --test qa/test_darkengine_stellar_world_v1.mjs`
- Playwright 1.56.0과 Chromium 설치 후 `python3 qa/test_darkengine_stellar_atlas.py`

두 번째 명령은 실행 폴더의 `gfx-evidence`에 단일 파일 예제와 브라우저 캡처, 검사 결과를 만든다. 브라우저의 모바일 크기 검사는 실기기 성능 측정을 대신할 수 없다.
