#!/usr/bin/env python3
"""balance_v1.csv → balance.json 변환기 (수치 단일 원천).

    python3 qa/csv2json.py            # data/balance.json 새로 씀
    python3 qa/csv2json.py --check    # CSV와 JSON이 어긋나면 종료코드 1

원칙: 밸런스는 CSV 한 장에서만 고친다. 코드는 balance.json만 읽는다.
"""
import csv
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
CSV_PATH = os.path.join(ROOT, 'data', 'balance_v1.csv')
JSON_PATH = os.path.join(ROOT, 'data', 'balance.json')

CAST = {
    'int': int,
    'number': float,
    'string': str,
    'bool': lambda v: str(v).strip().lower() in ('1', 'true', 'yes'),
}


def build():
    out = {}
    seen = {}
    with open(CSV_PATH, encoding='utf-8') as f:
        reader = csv.DictReader(f)
        need = {'group', 'key', 'value', 'type'}
        if not need.issubset(set(reader.fieldnames or [])):
            raise SystemExit('CSV 헤더에 group,key,value,type 이 필요합니다: %s' % reader.fieldnames)
        for i, row in enumerate(reader, start=2):
            group = (row['group'] or '').strip()
            key = (row['key'] or '').strip()
            raw = (row['value'] if row['value'] is not None else '').strip()
            typ = (row['type'] or 'number').strip()
            if not group or not key:
                raise SystemExit('%d행: group/key가 비었습니다' % i)
            path = '%s.%s' % (group, key)
            if path in seen:
                raise SystemExit('%d행: 중복 키 %s (이미 %d행)' % (i, path, seen[path]))
            seen[path] = i
            if typ not in CAST:
                raise SystemExit('%d행: 알 수 없는 type %r' % (i, typ))
            try:
                val = CAST[typ](raw)
            except ValueError:
                raise SystemExit('%d행: %s 값을 %s로 읽을 수 없습니다 (%r)' % (i, path, typ, raw))
            node = out
            for part in group.split('.'):
                node = node.setdefault(part, {})
            node[key] = val
    meta = {
        'source': 'data/balance_v1.csv',
        'rows': len(seen),
        'note': '자동 생성 파일. 직접 고치지 말고 CSV를 고친 뒤 python3 qa/csv2json.py 를 실행한다.',
    }
    return {'meta': meta, '_': out}


def dump():
    data = build()
    with open(JSON_PATH, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write('\n')
    return data


def main():
    check = '--check' in sys.argv
    data = build()
    flat = data['_']
    if check:
        if not os.path.exists(JSON_PATH):
            print('❌ balance.json 이 없습니다 — python3 qa/csv2json.py 실행 필요')
            return 1
        with open(JSON_PATH, encoding='utf-8') as f:
            have = json.load(f)
        if have.get('_') != flat:
            print('❌ CSV와 balance.json 이 다릅니다 — python3 qa/csv2json.py 실행 필요')
            return 1
        print('✅ CSV ↔ balance.json 동기 OK (%d행)' % data['meta']['rows'])
        return 0
    dump()
    print('✅ balance.json 생성 — %d행' % data['meta']['rows'])
    # 최소 정합성 점검
    need = ['start.silver', 'start.debt', 'cargo.capacity', 'rep.cap', 'coef.arden.salt']
    for k in need:
        node = flat
        for p in k.split('.'):
            node = node[p]
    print('✅ 필수 키 확인: ' + ', '.join(need))
    return 0


if __name__ == '__main__':
    sys.exit(main())
