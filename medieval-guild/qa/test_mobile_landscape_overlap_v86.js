/* 정적 QA — 실행: node medieval-guild/qa/test_mobile_landscape_overlap_v86.js
   실기기/브라우저 렌더 검증이 아님. 시트 계약(미디어쿼리·선택자·44px)만 검사. */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'styles/mobile-landscape-overlap-v86.css'), 'utf8');
const preview = fs.readFileSync(path.join(__dirname, 'preview-mobile-landscape-overlap-v86.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + ' ' + name); cond ? pass++ : fail++; };

ok('가로+낮은 높이 한정', /@media \(orientation: landscape\) and \(max-height: 560px\)/.test(css));
ok('세로/데스크톱 규칙 없음(모든 규칙이 미디어쿼리 안)', css.indexOf('@media') < css.indexOf('#dungeon'));
ok('① 대화 배지 옆 배치', /dg-vlabel\.near\.talk::before\s*\{[^}]*left: calc\(100% \+ 6px\)/.test(css));
ok('① 배지 위 중앙 배치 제거(bottom:auto)', /dg-vlabel\.near\.talk::before\s*\{[^}]*bottom: auto/.test(css));
ok('① 라벨 터치 44px', /dg-vlabel\.near\.talk\s*\{[^}]*min-width: 44px;[^}]*min-height: 44px/.test(css));
ok('② 퀘스트 우측→중앙 칩', /#dungeon \.dg-quest\s*\{[^}]*left: 50%;[^}]*right: auto;[^}]*translateX\(-50%\)/.test(css));
ok('② 퀘스트 너비 제한', /#dungeon \.dg-quest\s*\{[^}]*max-width: min\(42vw, 340px\)/.test(css));
ok('② 토글 터치 44px', /dg-q-toggle\s*\{[^}]*width: 44px;[^}]*height: 44px/.test(css));
ok('펼침 상태 높이 제한+스크롤', /dg-quest\.is-open\s*\{[^}]*max-height:[^}]*overflow-y: auto/.test(css));
ok('safe-area 반영', css.includes('env(safe-area-inset-top'));
ok('괄호 균형', (css.match(/\{/g) || []).length === (css.match(/\}/g) || []).length);
ok('미리보기가 실제 시트 링크', preview.includes('../styles/mobile-landscape-overlap-v86.css'));
ok('미리보기 전/후 토글 존재', preview.includes('link.disabled'));
ok('외부 URL 없음', !/https?:\/\//.test(css + preview));
console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
