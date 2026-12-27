#!/usr/bin/env python3
"""#64 — mage 직업 실경로 속성 확인(경량): 기본기 번개 · 화염 폭발(불꽃) · 서리 파동(서리).

  FAKE_EAST=1 경량 전투 존에서 실제 mage 직업 스킬 경로(projectile/aoe)로 속성 이펙트·사운드 계약을 검증한다.
  결과: /workspace/work/act1_hitfeel_vfx_64_mage_probe.json
"""
import functools, http.server, importlib.util, json, os, socketserver, threading

os.environ.setdefault('FAKE_EAST', '1')
QA_PATH = '/workspace/work/wt-act1-64-hitfeel/medieval-guild/qa/capture_act1_hitfeel_vfx_64.py'
spec = importlib.util.spec_from_file_location('qa64', QA_PATH)
qa = importlib.util.module_from_spec(spec); spec.loader.exec_module(qa)


def main():
    from playwright.sync_api import sync_playwright
    os.environ['FAKE_EAST'] = '1'
    qa.PROBE_PATH = '/workspace/work/act1_hitfeel_vfx_64_mage_probe.json'
    srv, port = qa.start_server(qa.ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=qa.CHROME, args=qa.ARGS)
        qa.run_mage(base, br, probe)
        br.close()
    with open('/workspace/work/act1_hitfeel_vfx_64_mage_probe.json', 'w', encoding='utf-8') as f:
        json.dump({'results': qa.RESULTS, 'mage': probe}, f, ensure_ascii=False, indent=1)
    passed = sum(1 for r in qa.RESULTS if r['ok']); total = len(qa.RESULTS)
    print('\n==== #64 MAGE RESULT %d/%d PASS ====' % (passed, total), flush=True)
    return 0 if passed == total else 1


if __name__ == '__main__':
    raise SystemExit(main())
