#!/usr/bin/env python3
"""scripts/ 의 조각 파일들을 하나의 배포용 index.html 로 합칩니다.

    python scripts/build.py             # lightweight Pages HTML (default)
    python scripts/build.py --standalone  # single-file offline HTML

template.html 의 __CSS__ / __DATA__ / __ENGINE__ / __UI__ / __UPDATED__ 토큰을
ui.css / data.js / engine.js / ui.js / data.js 의 updatedAt(KST) 으로 치환해
저장소 루트의 index.html 로 씁니다.
"""
import argparse
import hashlib
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', 'index.html'))


def read(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f:
        return f.read()


def updated_stamp(data_js):
    """data.js 의 updatedAt(KST) — 화면 상단 '장마감 · 갱신' 배지와 메타 태그에 들어간다."""
    m = re.search(r'"updatedAt":"([^"]+)"', data_js)
    return m.group(1) if m else ''


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--external', dest='external', action='store_true', help='Use same-origin versioned assets (default)')
    mode.add_argument('--standalone', dest='external', action='store_false', help='Embed assets for an offline single-file copy')
    parser.set_defaults(external=True)
    parser.add_argument('--room-sheet', action='store_true', help='Build the game’s same-origin, active-character order sheet')
    args = parser.parse_args()
    tpl = read('template.html')
    output = OUT
    if args.room_sheet:
        args.external = True
        output = os.path.join(os.path.dirname(OUT), 'hq', 'room-paper.html')
        tpl = tpl.replace('<head>', '<head>\n<base href="../">', 1)
        # 게임 전용 창은 검색기 셸을 재사용하지만 검색 UI 는 쓰지 않는다.
        # (2026-12-06 `3d7d9c2` 에서 hq/room-paper.html 에 직접 넣었던 스타일을 빌드로 옮겨,
        #  --room-sheet 재생성 때 사라지지 않게 한다.)
        no_search = (
            '<style id="ckqGamePaperNoSearch">\n'
            '  /* The separate game window reuses the scanner shell, but never its search UI. */\n'
            '  .search:has(#globalSearch), .fp-search:has(#favSearch), #favAdd, #listSearch,\n'
            '  #msearchSlot, label:has(> #hqOrderSym), label:has(> #mhSym) { display:none!important; }\n'
            '</style>\n'
        )
        if '<meta name="viewport"' not in tpl:
            print('ERROR: viewport meta missing for room-sheet no-search style')
            return 1
        tpl = tpl.replace('<meta name="viewport"', no_search + '<meta name="viewport"', 1)
    ui_tag = None                     # external 모드에서 ui.js <script> 태그 — 검색 확장 로딩 위치
    for token, fname in (('__CSS__', 'ui.css'), ('__DATA__', 'data.js'), ('__WFDATA__', 'wfdata.js'),
                         ('__ENGINE__', 'engine.js'), ('__ACCT__', 'acct.js'),
                         ('__EDUFIG__', 'edufig.js'), ('__UI__', 'ui.js')):
        body = read(fname)
        if '</script>' in body:
            print('ERROR: %s contains </script>' % fname)
            return 1
        if token not in tpl:
            print('ERROR: token %s missing in template' % token)
            return 1
        if args.external:
            revision = hashlib.sha256(body.encode('utf-8')).hexdigest()[:12]
            if fname.endswith('.css'):
                old = '<style>%s</style>' % token
                new = '<link rel="stylesheet" href="./scripts/%s?v=%s">' % (fname, revision)
            else:
                old = '<script>%s</script>' % token
                new = '<script src="./scripts/%s?v=%s"></script>' % (fname, revision)
                if fname == 'ui.js':
                    ui_tag = new
            if tpl.count(old) != 1:
                print('ERROR: unexpected wrapper for %s' % token)
                return 1
            tpl = tpl.replace(old, new)
        else:
            tpl = tpl.replace(token, body)
    # 검색 개선(search-enhance.js) — ui.js 클로저 밖 DOM 레벨 확장은 별도 토큰 없이
    # build.py 가 ui.js 스크립트 바로 뒤에 붙인다. template.html·ui.js 를 건드리지
    # 않기 위한 최소 훅이다. 정식 토큰(__SEARCH__)으로 옮기려면 template.html 에
    # <script>__SEARCH__</script> 를 추가하고 이 블록을 걷어내면 된다.
    search_body = read('search-enhance.js')
    if '</script>' in search_body:
        print('ERROR: search-enhance.js contains </script>')
        return 1
    if args.external:
        if not ui_tag or tpl.count(ui_tag) != 1:
            print('ERROR: ui.js script tag not found for search-enhance hook')
            return 1
        srev = hashlib.sha256(search_body.encode('utf-8')).hexdigest()[:12]
        tpl = tpl.replace(ui_tag, ui_tag + '\n<script src="./scripts/search-enhance.js?v=%s"></script>' % srev, 1)
    else:
        if tpl.count('</body>') != 1:
            print('ERROR: </body> not unique for search-enhance hook')
            return 1
        tpl = tpl.replace('</body>', '<script>' + search_body + '</script>\n</body>', 1)
    if '__UPDATED__' in tpl:
        stamp = updated_stamp(read('data.js'))
        tpl = tpl.replace('__UPDATED__', stamp or '')
        print('updatedAt(KST): %s' % (stamp or '—'))
    with open(output, 'w', encoding='utf-8') as f:
        f.write(tpl)
    print('wrote %s (%.2f MB)' % (output, len(tpl.encode()) / 1e6))
    # 문서·화면·상수 드리프트 자동 대조 (실패하면 빌드 실패로 본다)
    import subprocess
    chk = os.path.join(HERE, 'check_invariants.py')
    if os.path.exists(chk):
        r = subprocess.run([sys.executable, chk, '--quiet'])
        if r.returncode != 0:
            print('ERROR: check_invariants 실패 — 배포하지 말 것')
            return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
