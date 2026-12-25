// ASTRA shared shader core v1.0.0 — reference implementation, no main integration.
// One registry instance per renderer/application. Effects supply pure shader patches.
// programKey must change whenever generated GLSL changes (uniform values excluded).
export const MODULE_ID = 'astra_shader_patch_registry_v49';
export const MODULE_VERSION = '1.0.0';
export const BLOCK_META = Object.freeze({id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([])});

export function createShaderPatchRegistry(THREE) {
  if (!THREE || !THREE.Material || typeof THREE.Material.prototype.customProgramCacheKey !== 'function')
    throw new TypeError('THREE.Material required');
  const defaultKey = THREE.Material.prototype.customProgramCacheKey;
  const materials = new WeakMap();
  let materialCount = 0, patchCount = 0;
  const own = (m, k) => Object.getOwnPropertyDescriptor(m, k);
  const owned = r => r.material.onBeforeCompile === r.compile && r.material.customProgramCacheKey === r.key;
  function restore(m, k, desc) {
    if (desc) Object.defineProperty(m, k, desc); else delete m[k];
  }
  function order(r) {
    r.ordered = [...r.patches.values()].sort((a,b) => a.priority-b.priority || (a.id<b.id?-1:a.id>b.id?1:0));
  }
  function makeRecord(m) {
    const baseCompile = m.onBeforeCompile, baseKey = m.customProgramCacheKey;
    if (typeof baseCompile !== 'function' || typeof baseKey !== 'function') throw new TypeError('invalid material hooks');
    const compileDesc = own(m,'onBeforeCompile'), keyDesc = own(m,'customProgramCacheKey');
    for (const d of [compileDesc,keyDesc]) if (d && !d.configurable) throw new TypeError('non-configurable hook');
    if (!Object.isExtensible(m) && (!compileDesc || !keyDesc)) throw new TypeError('non-extensible material');
    const r = {material:m,baseCompile,baseKey,compileDesc,keyDesc,patches:new Map(),ordered:[],compiling:false};
    r.compile = function(shader, renderer) {
      if (r.compiling) throw new Error('recursive shader compilation');
      r.compiling = true;
      try {
        r.baseCompile.call(this,shader,renderer);
        for (const p of r.ordered) p.apply.call(this,shader,renderer);
      } finally { r.compiling = false; }
    };
    r.key = function() {
      const base = r.baseKey === defaultKey ? r.baseCompile.toString() : r.baseKey.call(this);
      return JSON.stringify(['astra-shader-v1',String(base),r.ordered.map(p=>[p.id,p.programKey,p.priority])]);
    };
    try {
      Object.defineProperty(m,'onBeforeCompile',{value:r.compile,writable:true,configurable:true,enumerable:compileDesc?.enumerable??false});
      Object.defineProperty(m,'customProgramCacheKey',{value:r.key,writable:true,configurable:true,enumerable:keyDesc?.enumerable??false});
    } catch (e) {
      restore(m,'onBeforeCompile',compileDesc); restore(m,'customProgramCacheKey',keyDesc); throw e;
    }
    materials.set(m,r); materialCount++;
    return r;
  }
  function register(material,spec) {
    if (!material || material.isMaterial !== true) throw new TypeError('THREE material required');
    if (!spec || typeof spec.id !== 'string' || !spec.id.trim() || typeof spec.programKey !== 'string' ||
        !spec.programKey.trim() || typeof spec.apply !== 'function' || !Number.isSafeInteger(spec.priority??0))
      throw new TypeError('invalid patch');
    let r = materials.get(material);
    if (r && (!owned(r) || r.compiling)) throw new Error('material hook ownership conflict');
    if (r?.patches.has(spec.id)) throw new Error('duplicate patch id: '+spec.id);
    if (!r) r = makeRecord(material);
    const p = Object.freeze({id:spec.id,programKey:spec.programKey,priority:spec.priority??0,apply:spec.apply});
    r.patches.set(p.id,p); order(r); patchCount++; material.needsUpdate = true;
    let released = false;
    return Object.freeze({id:p.id,release() {
      if (released) return true;
      // Never overwrite a foreign hook or mutate while compiling. Retry after owner resolves conflict.
      if (!owned(r) || r.compiling) return false;
      if (r.patches.get(p.id)!==p) return false;
      r.patches.delete(p.id); patchCount--; order(r);
      if (!r.patches.size) {
        restore(material,'onBeforeCompile',r.compileDesc);
        restore(material,'customProgramCacheKey',r.keyDesc);
        materials.delete(material); materialCount--;
      }
      material.needsUpdate = true; released = true; return true;
    }});
  }
  function inspect(material) {
    const r = materials.get(material);
    return Object.freeze({owned:!!r&&owned(r),ids:Object.freeze(r?r.ordered.map(p=>p.id):[])});
  }
  return Object.freeze({register,inspect,stats:()=>Object.freeze({materials:materialCount,patches:patchCount})});
}
