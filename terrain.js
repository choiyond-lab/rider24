'use strict';
/* 라이더 24시 (새 월드맵) — 지형 높낮이
   도시는 평평한 좌표로 만들고, 그릴 때 정점 셰이더가 땅 높이 H(x, z)만큼 위아래로 옮긴다.
   높이 함수는 mapgen.js(MapGen.height / MapGen.GLSL)와 같은 식: 북동쪽 달빛 언덕, 남서쪽 솔뫼 언덕, 은하천 저지대
   - 카메라 등 CPU에서 높이를 직접 쓰는 곳은 Terrain.h(x, z)를 더한다
   - 카메라에 붙은 물체(주행 화면의 계기판·손)는 NO_TERRAIN으로 옮기지 않는다 */

const Terrain = (function () {
  const T = {};
  T.HIGH = 38; T.LOW = 12;
  T.h = MapGen.height;
  // 바닥면(외접 사각형)에서 가장 높은 곳·낮은 곳 (건물을 가장 높은 곳에 맞추고 낮은 쪽은 토대로 메운다)
  T.span = function (x0, z0, x1, z1) {
    let hi = -1e9, lo = 1e9;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const h = T.h(x0 + (x1 - x0) * i / 4, z0 + (z1 - z0) * j / 4); if (h > hi) hi = h; if (h < lo) lo = h; }
    return { base: hi, drop: hi - lo };
  };
  T.slope = (x, z, hx, hz) => (T.h(x + hx * 1.5, z + hz * 1.5) - T.h(x - hx * 1.5, z - hz * 1.5)) / 3;

  const SC = THREE.ShaderChunk;
  SC.common += '\n' + MapGen.GLSL;   // 원래 끝이 주석(// validated)이라 줄을 바꿔서 붙인다
  SC.clipping_planes_pars_vertex += `
attribute vec2 tLev;
#define TR_LEV 1
#ifdef TR_CUT
varying vec3 vTrP;
#endif
`;
  // TR_CUT 재질(땅·차선): 지하차도 터진 구간(trCut)의 땅 높이 면은 그리지 않는다 → 아래로 파인 길이 보인다
  SC.clipping_planes_pars_fragment += `
#ifdef TR_CUT
varying vec3 vTrP;
#endif
`;
  SC.clipping_planes_fragment = `
#ifdef TR_CUT
	if ( vTrP.z > 0.5 && trCut( vTrP.xy ) ) discard;
#endif
` + SC.clipping_planes_fragment;
  // trCut(p) 는 world.js 가 지하차도 모양으로 만들어 SC.common 에 붙인다
  T.setCut = function (src) { SC.common += '\n' + src + '\n'; };
  SC.project_vertex = `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
vec4 trW = modelMatrix * mvPosition;
vec4 trFlat = viewMatrix * trW;
#ifdef TR_CUT
	vTrP = vec3( trW.xz, ( tLev.x < 0.5 && abs( trW.y ) < 0.4 ) ? 1.0 : 0.0 );
#endif
#ifndef NO_TERRAIN
#ifdef TR_LEV
	trW.y += tLev.x > 0.5 ? tLev.y : terrH( trW.xz );
#else
	trW.y += terrH( trW.xz );
#endif
#endif
mvPosition = viewMatrix * trW;
gl_Position = projectionMatrix * mvPosition;
`;
  SC.clipping_planes_vertex = `
#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - trFlat.xyz;
#endif
`;
  const sph = new THREE.Sphere();
  THREE.Frustum.prototype.intersectsObject = function (o) {
    if (o.boundingSphere !== undefined) {
      if (o.boundingSphere === null) o.computeBoundingSphere();
      sph.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
    } else {
      const g = o.geometry;
      if (g.boundingSphere === null) g.computeBoundingSphere();
      sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    }
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && m.defines && 'NO_TERRAIN' in m.defines) return this.intersectsSphere(sph);
    if (sph.radius < 200) sph.center.y += T.h(sph.center.x, sph.center.z);
    else sph.radius += T.HIGH + T.LOW;
    return this.intersectsSphere(sph);
  };
  T.exempt = function (root, scene) {
    const shared = new Set();
    scene.traverse(o => { if (!o.material) return; let p = o; while (p && p !== root) p = p.parent; if (p !== root) [].concat(o.material).forEach(m => shared.add(m)); });
    root.traverse(o => {
      if (!o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m, i) => {
        if (m.defines && 'NO_TERRAIN' in m.defines) return;
        const c = shared.has(m) ? m.clone() : m;
        c.defines = Object.assign({}, c.defines, { NO_TERRAIN: '' }); c.needsUpdate = true;
        if (c !== m) { if (Array.isArray(o.material)) o.material[i] = c; else o.material = c; }
      });
    });
  };
  return T;
})();
