// MUSE — mobile-overlap-v86.css 정적 검증 (node medieval-guild/test/mobile_overlap_v86.test.js)
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles', 'mobile-overlap-v86.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? 'PASS' : 'FAIL') + ' ' + name); };

ok('landscape media only', /@media \(orientation: landscape\)/.test(css));
ok('talk badge in-flow (position:static)', /\.dg-vlabel\.near\.talk::before\s*\{[^}]*position:\s*static/.test(css));
ok('talk badge no absolute offset', !/\.dg-vlabel\.near\.talk::before\s*\{[^}]*bottom:/.test(css));
ok('near distance em visible', /\.dg-vlabel\.near em\s*\{[^}]*display:\s*block/.test(css));
ok('collapsed quest below labels (z<6)', /\.dg-quest:not\(\.is-open\)\s*\{[^}]*z-index:\s*5/.test(css));
ok('open quest above labels', /\.dg-quest\.is-open\s*\{[^}]*z-index:\s*13/.test(css));
ok('quest width capped', /max-width:\s*min\(300px, 38vw\)/.test(css));
const open = (css.match(/\{/g) || []).length, close = (css.match(/\}/g) || []).length;
ok('brace balance ' + open + '/' + close, open === close);
ok('no index/dungeon3d edits implied', !/@import/.test(css));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
