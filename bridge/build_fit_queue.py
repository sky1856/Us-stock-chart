#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
🌉 초코 ↔ ChatGPT 브리지 v2 — 비서 착용샷 작업팩(fit queue) 생성기

`hq/js/hq_staff_shop.js`(SEC) 와 `hq/js/hq_gameroom_motors.js`(SEC_MALL) 를 **읽기만** 해서
  ① 모든 비서(등급순 US → SS → S → A → B, 성별, 이름, 원본 전신 이미지)
  ② 비서몰 의상·액세서리(이름, ID, 성별 제한, 원본 상품 이미지)
를 뽑고, `hq/assets/sec-fit/` 에 이미 있는 조합을 빼고 남은 **미제작 조합**만
`bridge/fit_queue.json` 으로 저장한다.

  · hq/ 폴더는 절대 수정하지 않는다 (다른 작업과 충돌 방지) — 읽기 전용.
  · 이미 제작된 조합 판정은 두 가지 파일 이름 규칙을 모두 인정한다.
      1) 새 등록 규칙 : {sec_id}__{item_id}.webp            (초코가 채팅에서 등록할 때)
      2) 기존 제작분   : sec-fit-{sec_id}-{item_id}-{512|full|full-transparent}.webp
  · URL 은 GitHub Pages 전체 공개 주소로 만든다.

사용:
    python3 bridge/build_fit_queue.py            # 저장
    python3 bridge/build_fit_queue.py --check    # 저장 없이 요약만
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)                     # work/gh-us-stock-chart
HQ = os.path.join(REPO, 'hq')
SEC_JS = os.path.join(HQ, 'js', 'hq_staff_shop.js')
MALL_JS = os.path.join(HQ, 'js', 'hq_gameroom_motors.js')
SEC_FIT_DIR = os.path.join(HQ, 'assets', 'sec-fit')
OUT = os.path.join(HERE, 'fit_queue.json')

PAGES = 'https://sky1856.github.io/Us-stock-chart/hq/'
GRADE_ORDER = ['US', 'SS', 'S', 'A', 'B']
KST = timezone(timedelta(hours=9))


# ────────────────────────────────────────────────────────────── 유틸
def read(path):
    with open(path, 'r', encoding='utf-8') as f:
        return f.read()


def strip_comments(src):
    """/* … */ 와 // … 주석 제거 (문자열 안의 // 는 보존)."""
    out = []
    i, n = 0, len(src)
    quote = None
    while i < n:
        c = src[i]
        if quote:
            out.append(c)
            if c == '\\' and i + 1 < n:
                out.append(src[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in ('"', "'", '`'):
            quote = c
            out.append(c)
            i += 1
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '*':
            j = src.find('*/', i + 2)
            i = n if j < 0 else j + 2
            continue
        if c == '/' and i + 1 < n and src[i + 1] == '/':
            j = src.find('\n', i + 2)
            i = n if j < 0 else j
            continue
        out.append(c)
        i += 1
    return ''.join(out)


def array_body(src, name):
    """`name = [ … ]` 안쪽 본문을 괄호 균형으로 잘라 낸다."""
    m = re.search(r'\b' + re.escape(name) + r'\s*=\s*\[', src)
    if not m:
        raise SystemExit('✗ %s 배열을 찾지 못했습니다' % name)
    start = m.end() - 1
    depth = 0
    quote = None
    for i in range(start, len(src)):
        c = src[i]
        if quote:
            if c == '\\':
                continue
            if c == quote:
                quote = None
            continue
        if c in ('"', "'", '`'):
            quote = c
        elif c == '[':
            depth += 1
        elif c == ']':
            depth -= 1
            if depth == 0:
                return src[start + 1:i]
    raise SystemExit('✗ %s 배열이 닫히지 않았습니다' % name)


def object_blocks(body):
    """배열 본문을 최상위 `{ … }` 객체 문자열 목록으로 나눈다 (문자열·중첩 객체 고려)."""
    blocks, buf, depth, quote = [], [], 0, None
    i = 0
    while i < len(body):
        c = body[i]
        if quote:
            if depth:
                buf.append(c)
            if c == '\\' and i + 1 < len(body):
                if depth:
                    buf.append(body[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in ('"', "'", '`'):
            quote = c
            if depth:
                buf.append(c)
            i += 1
            continue
        if c == '{':
            depth += 1
            if depth == 1:
                buf = []
                i += 1
                continue
        elif c == '}':
            depth -= 1
            if depth == 0:
                blocks.append(''.join(buf))
                buf = []
                i += 1
                continue
        if depth:
            buf.append(c)
        i += 1
    return blocks


def field(block, key, default=''):
    m = re.search(r'(?:^|[,{\s])' + re.escape(key) + r'\s*:\s*([\'"])(.*?)\1', block, re.S)
    return m.group(2) if m else default


def number(block, key):
    m = re.search(r'(?:^|[,{\s])' + re.escape(key) + r'\s*:\s*(-?\d+(?:\.\d+)?)', block)
    return m.group(1) if m else ''


# ────────────────────────────────────────────────────────────── 비서 이미지 경로 (hq secImgBase 와 동일 규칙)
def sec_img_base(sec_id, img):
    if img:
        return './assets/' + img + '-'
    if re.match(r'^us-sec-', sec_id):
        return './assets/us-sec/%s-' % sec_id
    m = re.match(r'^st(\d+)$', sec_id)
    if m:
        return './assets/sec-style/sec-style-s%s-' % m.group(1)
    if re.match(r'^sp', sec_id):
        return './assets/sp-sec/sp-sec-%s-' % sec_id[2:]
    return './assets/sec/sec-%s-' % sec_id


def url(rel):
    rel = rel[2:] if rel.startswith('./') else rel
    return PAGES + rel


def exists_asset(rel):
    rel = rel[2:] if rel.startswith('./') else rel
    return os.path.isfile(os.path.join(HQ, rel))


# ────────────────────────────────────────────────────────────── 수집
def collect_secretaries():
    src = strip_comments(read(SEC_JS))
    out = []
    for b in object_blocks(array_body(src, 'SEC')):
        sid = field(b, 'id')
        if not sid:
            continue
        sex = (field(b, 'sex') or 'u').lower()
        gender = 'F' if sex.startswith('f') else ('M' if sex.startswith('m') else 'U')
        base = sec_img_base(sid, field(b, 'img'))
        full = base + 'full.webp'
        face = base + ('256' if (re.match(r'^st\d+$', sid) or re.match(r'^s2[a-z0-9]+$', sid)) else '512') + '.webp'
        if not exists_asset(full):
            full = base + 'full-transparent.webp'
        out.append({
            'sec_id': sid,
            'sec_name': field(b, 'nm'),
            'role': field(b, 'role'),
            'grade': field(b, 'grade') or 'B',
            'gender': gender,
            'img_base': base,
            'sec_img_url': url(full),
            'sec_face_url': url(face),
        })
    return out


def collect_items():
    src = strip_comments(read(MALL_JS))
    out = []
    for b in object_blocks(array_body(src, 'SEC_MALL')):
        kid = field(b, 'k')
        if not kid:
            continue
        sex = (field(b, 'sex') or 'u').lower()
        gender = 'F' if sex.startswith('f') else ('M' if sex.startswith('m') else 'U')
        slot = field(b, 'slot') or 'acc'
        out.append({
            'item_id': kid,
            'item_name': field(b, 'nm'),
            'item_kind': field(b, 'kind'),
            'item_slot': slot,
            'item_gender': gender,
            'item_price': number(b, 'price'),
            'item_img_url': url('./assets/items/%s-512.webp' % kid),
            'item_thumb_url': url('./assets/items/%s-256.webp' % kid),
        })
    return out


def produced_keys():
    """이미 제작된 (sec, item) 조합 — 두 가지 파일 이름 규칙 모두."""
    done = set()
    if not os.path.isdir(SEC_FIT_DIR):
        return done
    for fn in os.listdir(SEC_FIT_DIR):
        low = fn.lower()
        if not low.endswith('.webp'):
            continue
        m = re.match(r'^(sec\d+|st\d+|sp[a-z]\d+|s2[a-z0-9]+|us-sec-\d+)__(m_[a-z]\d+)\.webp$', low)
        if m:
            done.add((m.group(1), m.group(2)))
            continue
        m = re.match(r'^sec-fit-(.+?)-(m_[a-z]\d+)-(?:512|full|full-transparent)\.webp$', low)
        if m:
            done.add((m.group(1), m.group(2)))
    return done


def gender_ok(sec_gender, item_gender):
    if item_gender == 'U':
        return sec_gender in ('F', 'M')
    return sec_gender == item_gender


# ────────────────────────────────────────────────────────────── 메인
def build():
    secs = collect_secretaries()
    items = collect_items()
    done = produced_keys()

    missing_sec = [s['sec_id'] for s in secs if not s['sec_img_url']]
    missing_item = [i['item_id'] for i in items if not exists_asset('./assets/items/%s-512.webp' % i['item_id'])]

    def greank(s):
        g = s['grade']
        return GRADE_ORDER.index(g) if g in GRADE_ORDER else 99

    secs.sort(key=greank)          # 등급순 US → SS → S → A → B (같은 등급은 원본 순서 유지)

    queue = []
    for s in secs:
        for it in sorted(items, key=lambda x: (x['item_slot'] != 'fit', x['item_id'])):
            if not gender_ok(s['gender'], it['item_gender']):
                continue
            if (s['sec_id'], it['item_id']) in done:
                continue
            queue.append({
                'sec_id': s['sec_id'],
                'sec_name': s['sec_name'],
                'grade': s['grade'],
                'gender': s['gender'],
                'sec_img_url': s['sec_img_url'],
                'sec_face_url': s['sec_face_url'],
                'item_id': it['item_id'],
                'item_name': it['item_name'],
                'item_gender': it['item_gender'],
                'item_slot': it['item_slot'],
                'item_kind': it['item_kind'],
                'item_img_url': it['item_img_url'],
                'item_thumb_url': it['item_thumb_url'],
                'key': '%s__%s' % (s['sec_id'], it['item_id']),
            })

    by_grade = {}
    for g in GRADE_ORDER:
        by_grade[g] = len([q for q in queue if q['grade'] == g])

    total_pairs = sum(1 for s in secs for it in items if gender_ok(s['gender'], it['item_gender']))
    data = {
        '_readme': '초코 ↔ ChatGPT 브리지 v2 · 비서 착용샷 작업팩(fit queue). build_fit_queue.py 가 hq/ 를 읽어 생성 — hq/ 는 수정하지 않는다.',
        'generated': datetime.now(KST).strftime('%Y-%m-%d %H:%M:%S'),
        'brand': 'ChoKo QUANT',
        'base_url': PAGES,
        'grade_order': GRADE_ORDER,
        'naming': {
            'registered_file': '{sec_id}__{item_id}.webp',
            'existing_file': 'sec-fit-{sec_id}-{item_id}-{512|full|full-transparent}.webp',
        },
        'prompt': {
            'instruction': '첫 번째 사진의 인물 얼굴·헤어·체형·포즈를 그대로 유지하고, 두 번째 사진의 의상/액세서리를 자연스럽게 착용한 전신 실사 스튜디오 사진. 순백색(#FFFFFF) 단색 배경, 전신 머리끝부터 발끝까지 여백 포함, 정면 시선, 고해상도',
            'size': '1024x1536 (세로 전신)',
            'background': '#FFFFFF',
        },
        'stats': {
            'secretaries': len(secs),
            'items': len(items),
            'pairs_total': total_pairs,
            'produced': total_pairs - len(queue),
            'remaining': len(queue),
            'by_grade': by_grade,
        },
        'warnings': {
            'missing_sec_image': missing_sec,
            'missing_item_image': missing_item,
        },
        'secretaries': [{k: s[k] for k in ('sec_id', 'sec_name', 'role', 'grade', 'gender', 'sec_img_url', 'sec_face_url')} for s in secs],
        'items': items,
        'queue': queue,
    }
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='저장하지 않고 요약만 출력')
    a = ap.parse_args()
    data = build()
    st = data['stats']
    print('비서 %d명 · 아이템 %d개 · 전체 조합 %d · 제작 %d · 남은 미제작 %d'
          % (st['secretaries'], st['items'], st['pairs_total'], st['produced'], st['remaining']))
    print('등급별 남은 건수:', json.dumps(st['by_grade'], ensure_ascii=False))
    if data['warnings']['missing_sec_image']:
        print('⚠️ 전신 이미지 없음:', ', '.join(data['warnings']['missing_sec_image']))
    if data['warnings']['missing_item_image']:
        print('⚠️ 상품 이미지 없음:', ', '.join(data['warnings']['missing_item_image']))
    print('샘플 3건:')
    for q in data['queue'][:3]:
        print('  %-24s %-3s %-22s %s' % (q['sec_name'], q['grade'], q['item_name'], q['key']))
    if a.check:
        print('(--check: 파일 저장 안 함)')
        return 0
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print('✓ 저장:', os.path.relpath(OUT, REPO), '(%.1f KB)' % (os.path.getsize(OUT) / 1024))
    return 0


if __name__ == '__main__':
    sys.exit(main())
