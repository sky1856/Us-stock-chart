#!/usr/bin/env python3
"""소스 규율 검사 — 결정론·격리·매직넘버 금지(수치는 CSV).

    python3 qa/lint_modules.py
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
SRC = os.path.join(ROOT, 'src')

# Math.random 허용: 시드 난수 모듈과 3D 배경 연출(게임 상태에 영향 없음)
RANDOM_OK = {'rng.js', 'world3d.js', 'audio.js'}


def main():
    problems = []
    files = sorted(f for f in os.listdir(SRC) if f.endswith('.js'))
    rpg_dir = os.path.join(SRC, 'rpg')
    rpg_files = sorted('rpg/' + f for f in os.listdir(rpg_dir) if f.endswith('.js')) if os.path.isdir(rpg_dir) else []
    for f in files + rpg_files:
        path = os.path.join(SRC, f)
        src = open(path, encoding='utf-8').read()
        base = os.path.basename(f)
        if base not in RANDOM_OK and 'Math.random(' in src:
            problems.append(f + ': Math.random() 사용 — rng.js를 거쳐야 한다')
        for m in re.finditer(r"from\s+'([^']+)'", src):
            imp = m.group(1)
            if imp.startswith('three'):
                continue
            if imp.startswith('..') or imp.startswith('/'):
                problems.append(f + ': 폴더 밖 import — ' + imp)
            elif not imp.startswith('./'):
                problems.append(f + ': 상대경로가 아닌 import — ' + imp)
        if 'document.' in src and base in ('economy.js', 'fsm.js', 'rumors.js', 'events.js', 'rng.js', 'progression.js', 'gear.js', 'quests.js', 'combat.js'):
            problems.append(f + ': 엔진 모듈이 DOM을 건드린다')
    # index.html의 모듈 경로 존재 확인
    idx = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    for m in re.finditer(r'src="\./([^"]+)"', idx):
        # 캐시 버스팅 쿼리(?v=75 등)는 파일 존재 검사에서 제외한다.
        rel = m.group(1).split('?', 1)[0].split('#', 1)[0]
        if not os.path.exists(os.path.join(ROOT, rel)):
            problems.append('index.html: 없는 파일 ' + m.group(1))
    if problems:
        print('❌ lint 실패 %d건' % len(problems))
        for p in problems:
            print('  -', p)
        return 1
    print('✅ lint OK — 모듈 %d개, 격리·결정론 규칙 통과' % (len(files) + len(rpg_files)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
