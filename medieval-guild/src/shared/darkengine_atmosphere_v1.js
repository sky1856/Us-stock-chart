/**
 * DarkEngine outdoor atmosphere. Three r169 is supplied by the host.
 * Linear lighting, two opaque draws, no auxiliary camera, network or global clock.
 * Directions point from the scene toward the light, in Y-up world coordinates.
 */
export const MODULE_VERSION = '1.0.0';

const TIERS = {
  mobile: { size: 128, rings: [[240, 5], [192, 4]] },
  high: { size: 256, rings: [[512, 8], [384, 7], [320, 6]] }
};
const PALETTES = {
  clear:   [0x235994, 0x76a9dc, 0xffe2bb, 0xffd99b, 0xfbfaff, 0x738bae, 0x162d46, 0x688097],
  sunset:  [0x232c65, 0xbc7790, 0xffa85a, 0xff9944, 0xffc38c, 0x765b76, 0x302d4f, 0x876079],
  moonlit: [0x070e2c, 0x243962, 0x6886a4, 0xbadfff, 0x55759a, 0x192541, 0x0b162d, 0x263954]
};
export const ATMOSPHERE_PRESETS = Object.freeze(Object.keys(PALETTES));
const CHANNELS = ['uZenith', 'uMid', 'uHorizon', 'uLight', 'uBright', 'uShade', 'uValley', 'uStone'];
const owners = new WeakMap();
const bindings = new WeakMap();
const tau = 2 * Math.PI;
const saturate = x => Math.max(0, Math.min(1, x));
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + t * (b - a);

// Periodic grid samples make both longitude seams and the end of a wind
// cycle continuous. All octaves use the same seeded tile, without Math.random.
function field(seed) {
  const cells = new Float32Array(128 * 128);
  let n = seed | 0;
  for (let i = 0; i < cells.length; ++i) {
    n = (Math.imul(n, 1664525) + 1013904223) | 0;
    cells[i] = (n >>> 0) / 4294967296;
  }
  return (x, y, period) => {
    x *= period; y *= period;
    const ix = Math.floor(x), iy = Math.floor(y), mask = period - 1;
    const l = ix & mask, r = (ix + 1) & mask;
    const a = (iy & mask) * 128, b = ((iy + 1) & mask) * 128;
    const t = smooth(x - ix);
    return mix(mix(cells[a+l], cells[a+r], t), mix(cells[b+l], cells[b+r], t), smooth(y - iy));
  };
}

function makeWeather(T, noise, size) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0, k = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const p = u + noise(u + 0.37, v, 4) * 0.116 + noise(u, v, 16) * 0.022;
      const q = v + noise(u, v + 0.55, 4) * 0.106 + noise(u, v, 32) * 0.012;
      const a = noise(p, q, 4), b = noise(p, q, 8), c = noise(p, q, 16);
      const d = noise(p, q, 32), e = noise(u, v, 64), f = noise(u, v, 128);
      data[k++] = 255 * (a*0.38 + b*0.27 + c*0.18 + d*0.10 + e*0.05 + f*0.02);
      data[k++] = 255 * (c*0.46 + d*0.28 + e*0.17 + f*0.09);
      data[k++] = 255 * (0.6 * (1 - Math.abs(b*2-1)) + 0.4 * d);
      data[k++] = 255 * f;
    }
  }
  const map = new T.DataTexture(data, size, size, T.RGBAFormat);
  map.name = 'DarkEngine.Weather';
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Filled terrain strips, indexed together. The last column copies angle zero
// exactly. Parallax and occlusion come from real world-space geometry.
function makeRanges(T, noise, rings, radius) {
  const positions = [], indices = [], climate = [];
  for (let layer = 0; layer < rings.length; layer++) {
    const [segments, rows] = rings[layer];
    const depth = layer / (rings.length - 1);
    const base = positions.length / 3;
    const peakRadius = radius * (0.86 + depth*0.56);
    const offset = 0.17 + 0.258 * layer;
    for (let i = 0; i <= segments; ++i) {
      const u = i === segments ? 0 : i / segments;
      const a = u*tau;
      const wide = noise(u, offset, 8);
      const ridge = 1 - Math.abs(2 * noise(u, offset, 16) - 1);
      const cliffs = noise(u, offset, 32)*0.52 + noise(u, offset, 64)*0.30 + noise(u, offset, 128)*0.18;
      const peak = peakRadius * (0.011 + 0.035*depth +
        (0.050 + 0.046*depth)*wide + (0.025 + 0.032*depth)*ridge + (0.066+0.023*depth)*cliffs);
      const jag = noise(u, offset+0.25, 16) - 0.5;
      for (let j = 0; j <= rows; ++j) {
        const h = j / rows, foot = 1-h;
        const t = u + foot*(0.014*jag + 0.0025*Math.sin(11*a+layer));
        const fold = noise(t, offset+h*0.043, 32) - 0.5;
        const small = noise(t, offset+h*0.035, 128) - 0.5;
        const r = peakRadius * (1 - foot*(0.19 + 0.065*wide) + 0.075*jag +
          (0.055*fold + 0.013*small)*(1+foot));
        const y = mix(-0.080*peakRadius, peak, h) + peakRadius*(0.032+0.034*depth)*small*h*h;
        positions.push(Math.cos(a)*r, y, Math.sin(a)*r);
        climate.push(h, depth, saturate(0.44 + small*0.66 + fold*0.57));
        if (j && i) {
          const v = base + i*(rows+1) + j, prev = v-rows-1;
          indices.push(prev-1, v-1, prev, prev, v-1, v);
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aSlope', new T.Float32BufferAttribute(climate, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const normals = geo.attributes.normal;
  const n = new T.Vector3(), tmp = new T.Vector3();
  let start = 0;
  for (const [segments,rows] of rings) {
    for (let j = 0; j <= rows; j++) {
      const l = start+j, r = l+segments*(rows+1);
      n.fromBufferAttribute(normals,l).add(tmp.fromBufferAttribute(normals,r)).normalize();
      normals.setXYZ(l,n.x,n.y,n.z);
      normals.setXYZ(r,n.x,n.y,n.z);
    }
    start += (segments+1)*(rows+1);
  }
  geo.computeBoundingSphere();
  return geo;
}

const skyVertex = /* glsl */`
varying vec3 deRay;
void main() {
  // Inverse of the off-centre perspective projection, without camera translation.
  vec2 xy = (position.xy + projectionMatrix[2].xy) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  deRay = vec3(xy, -1.0) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;
const common = /* glsl */`
uniform sampler2D uWeather;
uniform vec3 uZenith, uMid, uHorizon, uLight, uBright, uShade, uSunDir, uValley, uStone;
uniform float uNight, uClouds, uRadius;
uniform vec2 uWind;
vec3 deDome(vec3 ray) {
  float h = max(0.0,ray.y);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.215, h));
  col = mix(col, uZenith, smoothstep(0.08, 0.57, h));
  float glow = max(dot(ray,uSunDir),0.0);
  return col + uLight * (0.095 * pow(glow,5.0) + 0.37 * pow(glow,40.0)) * (1.0 - 0.50*uNight);
}
`;
const output = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const skyFragment = common + /* glsl */`
varying vec3 deRay;
void main() {
  vec3 ray = normalize(deRay);
  float height = max(ray.y,0.0);
  float nl = clamp(dot(ray,uSunDir),0.0,1.0);
  vec3 col = deDome(ray);
  float disc = 1.0 - smoothstep(0.014,0.017,length(ray-uSunDir));
  if (uNight > 0.0) {
    // A sparse, stable star field with a soft one-pixel falloff.
    vec3 cell = ray*190.0;
    vec3 p = fract(floor(cell)*vec3(0.1031,0.11369,0.13787));
    p += dot(p,p.yzx+19.19);
    float seed = fract((p.x+p.y)*p.z);
    float point = 1.0 - smoothstep(0.025,0.25,length(fract(cell)-0.5));
    col += vec3(0.81,0.90,1.0) * smoothstep(0.91,0.995,seed) * point *
           smoothstep(0.11,0.39,height) * uNight * 1.8;
  }
  col += uLight * (0.78*pow(nl,440.0) + 0.28*pow(nl,1550.0));

  // Intersect the view ray with a curved layer to avoid stretching at the horizon.
  vec2 p = ray.xz * (0.46 / (height + sqrt(height*height + 0.048)));
  vec2 uv = p + uWind;
  vec4 shape = texture2D(uWeather,uv);
  vec4 fine = texture2D(uWeather,p*2.78 + uWind*2.0 + vec2(0.15,0.46));
  float mass = shape.r * 0.82 + fine.g * 0.18;
  float edge = 0.682 - uClouds*0.36;
  float cloud = smoothstep(edge-0.046,edge+0.10,mass) * smoothstep(0.013,0.155,height) * min(1.0,uClouds*8.0);
  float light = 0.5 + 0.37*(shape.g-0.5) + 0.25*height;
  #ifndef DE_MOBILE
    float toward = texture2D(uWeather,uv + uSunDir.xz*0.043).r;
    light += (shape.r-toward)*2.35;
    float wisps = texture2D(uWeather,p * vec2(0.78,3.2) + uWind*3.0).b;
    col = mix(col,uBright,smoothstep(0.63,0.87,wisps)*uClouds*0.38*smoothstep(0.06,0.36,height));
  #else
    light += (shape.b-0.5)*0.60;
  #endif
  vec3 vapor = mix(uShade,uBright,smoothstep(0.04,0.91,light));
  vapor += uLight * (1.0-cloud)*cloud * (0.42 + pow(nl,5.0)*2.05);
  col = mix(col,vapor,cloud*0.92);
  float veil = 1.0 - smoothstep(0.48,0.74,mass) * min(1.0,2.0*uClouds);
  col += uLight * disc * 4.8 * veil;
  gl_FragColor = vec4(col,1.0);
` + output;

const rangeVertex = /* glsl */`
attribute vec3 aSlope;
varying vec3 deP, deN, deLayer;
void main(){
  vec4 w = modelMatrix * vec4(position,1.0);
  deP = w.xyz;
  deN = mat3(modelMatrix) * normal;
  deLayer = aSlope;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const rangeFragment = common + /* glsl */`
varying vec3 deP, deN, deLayer;
void main(){
  vec3 n = normalize(deN);
  vec3 ray = normalize(deP-cameraPosition);
  vec3 q = deP / uRadius;
  float h = deLayer.x, z = deLayer.y;
  vec3 stone = texture2D(uWeather, q.xz*3.8 + q.y*vec2(0.9,1.8)).rgb;
  float strata = stone.b*0.25 + stone.g*0.55 + deLayer.z*0.20;
  #ifndef DE_MOBILE
    strata = mix(strata, texture2D(uWeather, q.xz*11.0 + vec2(stone.g*0.2,q.y*22.0)).g,0.25);
  #endif
  float light = smoothstep(-0.25,0.94,dot(n,uSunDir));
  float high = smoothstep(0.63,1.06,h + (strata-0.5)*0.55 + z*0.15);
  vec3 rock = mix(uValley,uStone,high*0.83);
  rock *= (0.53+0.80*strata) * (vec3(0.50,0.59,0.73)+uLight*light*0.90);
  float cap = smoothstep(0.85,1.14,h+z*0.09+(strata-0.5)*0.64) * smoothstep(0.18,0.83,n.y) * z;
  rock = mix(rock, mix(uShade,uBright,light),cap*0.89);
  float distanceFog = smoothstep(0.3,1.73,length(deP-cameraPosition)/uRadius);
  float haze = clamp(0.060 + 0.23*z + distanceFog*0.19 + 0.37*(1.0-smoothstep(0.32,1.0,h)),0.05,0.84);
  vec3 air = mix(uMid, deDome(ray),0.42);
  gl_FragColor = vec4(mix(rock,air,haze),1.0);
` + output;

function allocate(T, tier, config, shared) {
  const {size, rings} = TIERS[tier];
  const noise = field(config.seed);
  const weather = makeWeather(T,noise,size);
  const uniforms = { ...shared, uWeather: { value: weather } };
  const defines = tier === 'mobile' ? { DE_MOBILE: 1 } : {};
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
  const sky = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms, defines, vertexShader: skyVertex, fragmentShader: skyFragment,
    depthWrite: false, depthTest: true, depthFunc: T.LessEqualDepth
  }));
  sky.name = 'DarkEngine.Sky';
  sky.frustumCulled = false;
  sky.renderOrder = 10000;
  const group = new T.Group();
  group.name = 'DarkEngine.Atmosphere';
  group.add(sky);
  if (config.mountains) {
    const ridge = new T.Mesh(makeRanges(T,noise,rings,config.radius), new T.ShaderMaterial({
      uniforms, defines, vertexShader: rangeVertex, fragmentShader: rangeFragment, side: T.DoubleSide
    }));
    ridge.name = 'DarkEngine.Ranges';
    ridge.position.copy(config.origin);
    group.add(ridge);
  }
  let triangles = 0, bufferBytes = 0;
  for (const mesh of group.children) {
    mesh.raycast = () => {}; // scenery must never steal gameplay picks
    const g = mesh.geometry;
    triangles += (g.index || g.attributes.position).count / 3;
    bufferBytes += g.index?.array.byteLength ?? 0;
    for (const attribute of Object.values(g.attributes)) bufferBytes += attribute.array.byteLength;
  }
  const stats = Object.freeze({
    tier, layers: config.mountains ? rings.length : 0, drawCalls: group.children.length, triangles,
    bufferBytes, texelBytes: 4 * (4 * size * size - 1) / 3, textureSize: size
  });
  return { group, stats, release() {
    group.removeFromParent();
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    weather.dispose();
  } };
}

function check(ok, message) {
  if (!ok) throw new TypeError('DarkEngine atmosphere: ' + message);
}
const finiteVector = v => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const validDirection = v => finiteVector(v) && Math.hypot(v.x,v.y,v.z) > 1e-6 &&
  Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) < 1e15;
const validTier = key => typeof key === 'string' && Object.hasOwn(TIERS,key);

/**
 * Pass a Three namespace, an untransformed scene and an optional directional
 * light. No renderer, DOM, asset loader, world clock or game-state dependency.
 * Explicit replacements and water bindings remain owned by the caller.
 */
export function createDarkEngineAtmosphere({
  THREE: T, scene, tier = 'high', preset = 'clear', seed = 193,
  radius = 520, origin = { x: 0, y: 0, z: 0 }, mountains = true,
  light = null, direction = { x: -0.65, y: 0.41, z: 0.62 },
  coverage = 0.51, wind = 0.0026, reducedMotion = false, replace = []
} = {}) {
  check(T?.ShaderMaterial && scene?.isScene, 'THREE and scene are required');
  check(!owners.has(scene), 'scene already has an atmosphere');
  check(ATMOSPHERE_PRESETS.includes(preset) && validTier(tier), 'invalid preset or tier');
  check(Number.isSafeInteger(seed) && Number.isFinite(radius) && radius >= 1 && radius <= 1e6 &&
    finiteVector(origin) && validDirection(direction), 'invalid seed, extent or direction');
  check(Number.isFinite(coverage) && coverage >= 0 && coverage <= 1 &&
    Number.isFinite(wind) && Math.abs(wind) <= 1, 'invalid cloud settings');
  check(!light || (light.isDirectionalLight && light.target?.isObject3D), 'expected a directional light');
  check(Array.isArray(replace) && replace.every(o => o?.isObject3D && o !== scene &&
    scene.getObjectById(o.id) === o), 'replacements must belong to the scene');
  const config = { seed, radius, origin: new T.Vector3().copy(origin), mountains };
  const hidden = [...new Set(replace)].map(o => [o, o.visible]);
  const directionValue = new T.Vector3().copy(direction).normalize();
  const a = new T.Vector3(), b = new T.Vector3();
  const uniforms = {
    uSunDir: { value: directionValue }, uWind: { value: new T.Vector2() },
    uClouds: { value: coverage }, uNight: { value: preset === 'moonlit' ? 1 : 0 },
    uRadius: { value: radius }
  };
  const colors = CHANNELS.map((name,i) => {
    const value = new T.Color(PALETTES[preset][i]);
    uniforms[name] = { value };
    return value;
  });
  const from = colors.map(c => c.clone()), to = colors.map(c => c.clone());
  const unbinders = new Set();
  let elapsed = 0, duration = 0, startNight = uniforms.uNight.value;
  let disposed = false, current = allocate(T,tier,config,uniforms);
  const token = {};
  owners.set(scene, token);
  for (const [o] of hidden) o.visible = false;
  scene.add(current.group);

  function blend(t) {
    for (let i = 0; i < colors.length; i++) {
      if (t === 1) colors[i].copy(to[i]);
      else colors[i].lerpColors(from[i],to[i],t);
    }
    uniforms.uNight.value = mix(startNight, preset === 'moonlit' ? 1 : 0, t);
  }
  function setPreset(name, seconds = 0) {
    if (disposed) return false;
    check(ATMOSPHERE_PRESETS.includes(name) && Number.isFinite(seconds) && seconds >= 0, 'invalid transition');
    preset = name;
    duration = reducedMotion ? 0 : seconds;
    elapsed = 0;
    startNight = uniforms.uNight.value;
    for (let i = 0; i < colors.length; i++) {
      from[i].copy(colors[i]);
      to[i].setHex(PALETTES[name][i]);
    }
    if (duration === 0) blend(1);
    return true;
  }
  function setTier(next) {
    if (disposed) return false;
    check(validTier(next), 'invalid tier');
    if (tier === next) return false;
    const previous = current;
    current = allocate(T, next, config, uniforms);
    tier = next;
    scene.add(current.group);
    previous.release();
    return true;
  }
  function setReducedMotion(enabled) {
    if (disposed) return false;
    reducedMotion = !!enabled;
    if (reducedMotion && elapsed < duration) { elapsed = duration; blend(1); }
    return true;
  }
  function setCoverage(value) {
    if (disposed || !Number.isFinite(value)) return false;
    uniforms.uClouds.value = saturate(value);
    return true;
  }
  function setDirection(value) {
    if (disposed || !validDirection(value)) return false;
    directionValue.copy(value).normalize();
    return true;
  }
  function update(dt) {
    if (disposed || !Number.isFinite(dt) || dt < 0) return false;
    if (light) {
      light.getWorldPosition(a);
      light.target.getWorldPosition(b);
      setDirection(a.sub(b));
    }
    const step = Math.min(dt,0.1);
    if (!reducedMotion) {
      const w = uniforms.uWind.value;
      w.x += step * wind;
      w.y += step * wind * 0.32;
      w.x -= Math.floor(w.x);
      w.y -= Math.floor(w.y);
      if (elapsed < duration) {
        elapsed = Math.min(duration,elapsed+step);
        blend(smooth(elapsed/duration));
      }
    }
    return true;
  }

  // Bind any subset. Hosts with different GLSL names pass a small adapter
  // object containing their existing {value} slots. Never dispose host data.
  function bindWater(slots) {
    check(!disposed && slots, 'inactive instance or missing water uniforms');
    const links = [
      ['uSunDir', directionValue], ['uSunColor', uniforms.uLight.value],
      ['uSkyHorizon', uniforms.uHorizon.value], ['uSkyZenith', uniforms.uZenith.value]
    ].filter(([key]) => slots[key] != null).map(([key,value]) => {
      const slot = slots[key], descriptor = Object.getOwnPropertyDescriptor(slot,'value');
      check(descriptor?.writable && (value.isColor ? descriptor.value?.isColor : descriptor.value?.isVector3)
        && !bindings.has(slot), 'invalid or already bound water slot ' + key);
      return { slot, value, original: descriptor.value };
    });
    check(links.length && new Set(links.map(x => x.slot)).size === links.length, 'missing or aliased water slots');
    for (const {slot,value} of links) { bindings.set(slot,token); slot.value = value; }
    function unbind() {
      if (!unbinders.delete(unbind)) return false;
      for (const {slot,value,original} of links) {
        if (bindings.get(slot) !== token) continue;
        bindings.delete(slot);
        if (slot.value === value) slot.value = original;
      }
      return true;
    }
    unbinders.add(unbind);
    return unbind;
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    for (const release of unbinders) release();
    current.release();
    for (const [o, visible] of hidden) if (o.visible === false) o.visible = visible;
    owners.delete(scene);
    return true;
  }
  update(0);
  return Object.freeze({
    update, setPreset, setTier, setReducedMotion, setCoverage, setDirection, bindWater, dispose,
    get group() { return current.group; },
    get stats() { return current.stats; },
    get preset() { return preset; },
    get reducedMotion() { return reducedMotion; },
    get disposed() { return disposed; }
  });
}
