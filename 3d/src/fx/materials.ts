import * as THREE from 'three'; export const patchMaterial = <T extends THREE.Material>(m: T): T => m;
export const rockMaterial = (o: Record<string, unknown>): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: !!o.vertexColors });
