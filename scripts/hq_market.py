#!/usr/bin/env python3
"""hq/ckq_market.js 생성기 러너 — 회의실(🏢 hq/) 시세 스냅샷을 검색기 데이터에서 다시 만든다.

    python3 scripts/hq_market.py            # hq/ckq_market.js 갱신(변경 없으면 그대로)
    python3 scripts/hq_market.py --check    # 쓰지 않고 검사만 (0=최신, 3=갱신 필요)

실제 계산은 scripts/hq_market.js(Node)가 검색기와 같은 엔진(scripts/engine.js)으로 한다.
이 러너는 Node 실행 파일을 찾아 넘겨 주기만 한다 — 이 작업 환경에는 PATH 에 node 가 없고
Playwright 가 함께 설치한 Node 가 있어서, 그 경로까지 차례로 찾는다.

종료코드: 0 = 반영(또는 변경 없음), 2 = Node/데이터 없음으로 건너뜀, 그 밖 = 오류
"""
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(HERE, 'hq_market.js')


def candidate_nodes():
    env = os.environ.get('CKQ_NODE')
    if env:
        yield env
    for name in ('node', 'nodejs'):
        p = shutil.which(name)
        if p:
            yield p
    # Playwright 가 함께 설치한 Node (이 작업 환경의 기본 경로)
    try:
        import playwright
        base = os.path.dirname(playwright.__file__)
        for rel in (('driver', 'node'), ('driver', 'node.exe')):
            p = os.path.join(base, *rel)
            if os.path.isfile(p):
                yield p
    except Exception:
        pass


def find_node():
    for p in candidate_nodes():
        if p and os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    return None


def main(argv):
    if not os.path.isfile(GEN):
        print('[hq_market] 생성기 없음: %s' % GEN, file=sys.stderr)
        return 2
    node = find_node()
    if not node:
        print('[hq_market] SKIP — node 실행 파일을 찾지 못했습니다(data.js 는 그대로, hq/ckq_market.js 유지)',
              file=sys.stderr)
        return 2
    try:
        r = subprocess.run([node, GEN] + argv, cwd=os.path.dirname(HERE))
    except OSError as e:
        print('[hq_market] 실행 실패: %s' % e, file=sys.stderr)
        return 2
    return r.returncode


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
