import { expect, it } from 'vitest';
import * as THREE from 'three';
import { Animator } from './anim';

it('a loop that starts on a frame without time still plays', () => {
  const root = new THREE.Object3D(), spine = new THREE.Object3D(); spine.name = 'spine'; root.add(spine);
  const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1);
  const clip = new THREE.AnimationClip('Idle_A', 1, [new THREE.QuaternionKeyframeTrack('spine.quaternion', [0, 1], [0, 0, 0, 1, ...turned.toArray()])]);
  const a = new Animator(root, new Map([['Idle_A', clip]])); a.loop('Idle_A', 0);
  a.update(0); a.update(0.25); a.update(0.25);
  expect(spine.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.3);
});
