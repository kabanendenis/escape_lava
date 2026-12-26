import { expect, it } from 'vitest';
import * as THREE from 'three';
import { SectionBatch } from './batch';
import { TERRAIN_VERT, LAVA_VERT } from './material';

// Direct3D 11 (Chrome on Windows) gives a wrong gl_VertexID to draws that do not start at 0.
it('no voxel shader depends on gl_VertexID', () => { for (const s of [TERRAIN_VERT, LAVA_VERT]) expect(s).not.toContain('gl_VertexID'); });

it.each([false, true])('every vertex carries its section, also after the buffer grew (lava %s)', (lava) => {
  const at = [0, 1, 2, 3].map((i) => new THREE.Vector3(i * 32, 0, 0)), b = new SectionBatch(new THREE.MeshBasicMaterial(), lava, at, Int32Array.from([0, 1, 2, 3]), { value: null }, 32);
  const quads = [40, 1, 70, 33]; quads.forEach((q, i) => b.put(i, new Uint32Array(q * 12).fill(5))); b.put(1, new Uint32Array(90 * 12).fill(5));
  const cam = new THREE.OrthographicCamera(-500, 500, 500, -500, -500, 500); cam.updateMatrixWorld(); b.onBeforeRender(null!, null!, cam);
  const a = b.geometry.getAttribute('data').array, seen: number[] = [];
  for (let d = 0; d < b._multiDrawCount; d++) {
    const v0 = b._multiDrawStarts[d] / 24 * 4, n = b._multiDrawCounts[d] / 6 * 4, ids = new Set<number>(); for (let v = v0; v < v0 + n; v++) ids.add(lava ? a[v * 3] >>> 22 : a[v * 3 + 2]);
    expect(ids.size).toBe(1); seen.push([...ids][0]); if (lava) expect(a[v0 * 3] & 0x3fffff).toBe(5);
  }
  expect(seen.sort()).toEqual([0, 1, 2, 3]);
});
