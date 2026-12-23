// three_node_loader_v89.mjs — Node/V8 ESM 테스트 전용 'three' import 어댑터 (브라우저 importmap 대체)
//  · qa/test_fitting_fix_v89.js 가 여신 4방위 Raycaster 실동작을 검증하기 위해 town_npcs_v4.js 를
//    Node 에서도 불러올 수 있게 해 준다(헤드리스 Chromium 불필요).
//  · 'three' → tools/darkchoco-v4/vendor/three.min.js (r147 UMD) 를 named export 로 펼쳐 재노출.
//  · 'three/addons/...' → Node 테스트에서는 GLTFLoader 스텁(기본 아틀라스 경로는 GLTFLoader 를 쓰지 않는다).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const THREE_ABS = require.resolve('../tools/darkchoco-v4/vendor/three.min.js');
const THREE = require(THREE_ABS);
const NAMES = Object.keys(THREE).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k) && k !== 'default' && k !== 'arguments' && k !== 'eval');

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') return { url: 'three-v89-adapter:three', shortCircuit: true };
  if (specifier.startsWith('three/')) return { url: 'three-v89-adapter:addons/' + specifier.slice(6), shortCircuit: true };
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('three-v89-adapter:addons/')) {
    const src = "export class GLTFLoader { load() { throw new Error('GLTFLoader is not used in the Node atlas test'); } }\n"
      + 'export default { GLTFLoader };\n';
    return { format: 'module', source: src, shortCircuit: true };
  }
  if (url.startsWith('three-v89-adapter:')) {
    const src = 'import { createRequire } from "node:module";\n'
      + `const require = createRequire(${JSON.stringify(THREE_ABS)});\n`
      + `const T = require(${JSON.stringify(THREE_ABS)});\n`
      + 'export default T;\n'
      + NAMES.map((n) => `export const ${n} = T[${JSON.stringify(n)}];`).join('\n') + '\n';
    return { format: 'module', source: src, shortCircuit: true };
  }
  return nextLoad(url, context);
}
