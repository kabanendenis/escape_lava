// One shadow material for each kind of mesh.
import * as THREE from 'three';

let skin: THREE.Material | null = null, many: THREE.Material | null = null;
/**
 * three draws all shadows with one material and changes its program whenever a skinned, an instanced and a plain mesh follow each
 * other: hundreds of kilobytes of garbage per second. With a material of its own for each kind nothing changes any more.
 */
export function splitShadows(root: THREE.Object3D): void {
  skin ??= new THREE.MeshDepthMaterial(); many ??= new THREE.MeshDepthMaterial();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow || m.customDepthMaterial || Array.isArray(m.material) || m.material.alphaTest > 0) return;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) m.customDepthMaterial = skin!; else if ((o as THREE.InstancedMesh).isInstancedMesh) m.customDepthMaterial = many!;
  });
}
