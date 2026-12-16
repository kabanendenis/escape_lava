import * as THREE from 'three';
import { getArmorById, getSkinById, getWeaponById, isAxeWeapon } from '../game/config';
import { ArmorTier, SkinId, WeaponTier } from '../game/types';
import {
  LANE_WIDTH,
  ObstacleKind,
  RAMP_LENGTH,
  RunnerBiomeTheme,
  RunnerPowerUpKind,
  TRAIN_DEFAULT_LENGTH,
  TRAIN_HEIGHT,
} from './types';

export interface HeroRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponPivot: THREE.Group;
  slashArc: THREE.Mesh;
  shieldBubble: THREE.Mesh;
  jetpackGroup: THREE.Group;
  jetpackFlames: THREE.Mesh[];
  skateboardGroup: THREE.Group;
  skateboardFlames: THREE.Mesh[];
  bootsGlow: THREE.Mesh[];
  wings?: THREE.Group;
}

export interface DragonRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  tailSegments: THREE.Mesh[];
  mouthGlow: THREE.Mesh;
}

const SHARED_COIN_GEO = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16);
const SHARED_COIN_INNER_GEO = new THREE.CylinderGeometry(0.28, 0.28, 0.16, 12);
const SHARED_COIN_MAT = new THREE.MeshStandardMaterial({
  color: 0xffd166,
  emissive: 0xd97706,
  emissiveIntensity: 0.45,
  metalness: 0.72,
  roughness: 0.22,
});
const SHARED_COIN_INNER_MAT = new THREE.MeshStandardMaterial({
  color: 0xfff3b0,
  emissive: 0xf59e0b,
  emissiveIntensity: 0.65,
  metalness: 0.8,
  roughness: 0.18,
});

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

/** One-time shadow flags for a built rig (spawn/build time, never per-frame). */
export function applyObjectShadows(root: THREE.Object3D, cast = true): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material as THREE.Material | THREE.Material[];
    const transparent = Array.isArray(mat) ? mat.some((m) => m.transparent) : mat.transparent;
    if (transparent || obj.name === 'heroShadow') return;
    obj.castShadow = cast;
    obj.receiveShadow = true;
  });
}

function makeMat(
  color: number,
  options: {
    emissive?: number;
    emissiveIntensity?: number;
    roughness?: number;
    metalness?: number;
    transparent?: boolean;
    opacity?: number;
  } = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    roughness: options.roughness ?? 0.52,
    metalness: options.metalness ?? 0.18,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
  });
}

export function buildHeroMesh(
  skinId: SkinId,
  armorTier: ArmorTier,
  weaponTier: WeaponTier
): HeroRig {
  const skin = getSkinById(skinId);
  const armor = getArmorById(armorTier);
  const weapon = getWeaponById(weaponTier);

  const primary = hexToNum(skin.primaryColor);
  const secondary = hexToNum(skin.secondaryColor);
  const accent = hexToNum(skin.accentColor);

  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Drop shadow disc on the ground/roof
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.68, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  shadow.name = 'heroShadow';
  root.add(shadow);

  const primaryMat = makeMat(primary, {
    emissive: primary,
    emissiveIntensity: 0.18,
    roughness: 0.35,
  });
  const secondaryMat = makeMat(secondary, { roughness: 0.55 });
  const accentMat = makeMat(accent, {
    emissive: accent,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });

  // Legs
  const buildLeg = (xPos: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xPos, 0.72, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.3), secondaryMat);
    leg.position.y = -0.31;
    pivot.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.42), primaryMat);
    boot.position.set(0, -0.62, -0.05);
    pivot.add(boot);

    const glow = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.24, 0.48),
      makeMat(0x38bdf8, {
        emissive: 0x38bdf8,
        emissiveIntensity: 1.1,
        transparent: true,
        opacity: 0.72,
      })
    );
    glow.position.set(0, -0.62, -0.05);
    glow.visible = false;
    pivot.add(glow);

    return { pivot, glow };
  };

  const leftLegData = buildLeg(-0.2);
  const rightLegData = buildLeg(0.2);
  bodyTilt.add(leftLegData.pivot, rightLegData.pivot);

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 1.18, 0);
  bodyTilt.add(torso);

  const chestMat =
    armorTier !== 'none'
      ? makeMat(armor.colorNum, {
          emissive: armor.colorNum,
          emissiveIntensity: 0.18,
          metalness: 0.65,
          roughness: 0.28,
        })
      : primaryMat;

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.44), chestMat);
  torso.add(chest);

  // Emblem / stripe on back (since camera is behind hero!)
  const backStripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.08), accentMat);
  backStripe.position.set(0, 0.04, 0.23);
  torso.add(backStripe);

  // Armor shoulder pads if equipped
  if (armorTier !== 'none') {
    const trimMat = makeMat(hexToNum(armor.trimColor), {
      emissive: hexToNum(armor.trimColor),
      emissiveIntensity: 0.25,
      metalness: 0.7,
    });
    const padL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.48), trimMat);
    padL.position.set(-0.46, 0.34, 0);
    const padR = padL.clone();
    padR.position.x = 0.46;
    torso.add(padL, padR);
  }

  // Skin-specific torso accessories
  let wings: THREE.Group | undefined;
  if (skinId === 'phoenix') {
    wings = new THREE.Group();
    wings.position.set(0, 0.15, 0.26);
    const wingMat = makeMat(0xffbe0b, {
      emissive: 0xff5a12,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.08), wingMat);
    leftWing.position.set(-0.46, 0.08, 0.08);
    leftWing.rotation.set(0.15, 0.35, 0.22);
    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.08), wingMat);
    rightWing.position.set(0.46, 0.08, 0.08);
    rightWing.rotation.set(0.15, -0.35, -0.22);
    wings.add(leftWing, rightWing);
    torso.add(wings);
  } else if (skinId === 'cyber' || skinId === 'ninja') {
    // Flowing neon scarf / headband tail on back
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.08), accentMat);
    scarf.position.set(0.08, 0.22, 0.3);
    scarf.rotation.x = 0.42;
    torso.add(scarf);
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.78, 0);
  torso.add(head);

  const headMat = skinId === 'skeleton' ? makeMat(0xf1f5f9, { roughness: 0.35 }) : secondaryMat;
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.62, 0.64), headMat);
  head.add(skull);

  // Visor / eyes (visible from slight angle + wrap-around band)
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.2, 0.46), accentMat);
  visor.position.set(0, 0.05, -0.12);
  head.add(visor);

  // Helmet / crown details per skin
  if (skinId === 'astro_cat') {
    const earGeo = new THREE.ConeGeometry(0.14, 0.28, 4);
    const earL = new THREE.Mesh(earGeo, primaryMat);
    earL.position.set(-0.22, 0.42, 0);
    const earR = earL.clone();
    earR.position.x = 0.22;
    head.add(earL, earR);
  } else if (skinId === 'magma') {
    const hornGeo = new THREE.ConeGeometry(0.1, 0.32, 5);
    const hornL = new THREE.Mesh(hornGeo, accentMat);
    hornL.position.set(-0.28, 0.38, 0);
    hornL.rotation.z = 0.4;
    const hornR = hornL.clone();
    hornR.position.x = 0.28;
    hornR.rotation.z = -0.4;
    head.add(hornL, hornR);
  } else if (skinId === 'skeleton') {
    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.56), accentMat);
    crown.position.y = 0.34;
    head.add(crown);
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.5, 0.28, 0);
  const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.66, 0.24), primaryMat);
  leftArmMesh.position.y = -0.26;
  leftArm.add(leftArmMesh);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.5, 0.28, 0);
  const rightArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.66, 0.24), primaryMat);
  rightArmMesh.position.y = -0.26;
  rightArm.add(rightArmMesh);
  torso.add(rightArm);

  // Weapon in right hand (uses shop weapon, or neon plasma blade by default)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, -0.54, -0.14);
  rightArm.add(weaponPivot);

  const bladeColor = weaponTier === 'none' ? 0x38bdf8 : weapon.colorNum;
  const bladeMat = makeMat(bladeColor, {
    emissive: bladeColor,
    emissiveIntensity: 0.72,
    metalness: 0.75,
    roughness: 0.18,
  });
  const handleMat = makeMat(0x334155, { roughness: 0.6 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), handleMat);
  handle.rotation.x = Math.PI / 2;
  weaponPivot.add(handle);

  if (isAxeWeapon(weaponTier)) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 8), handleMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = -0.45;
    const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.42), bladeMat);
    axeHead.position.set(0, 0.08, -0.82);
    weaponPivot.add(shaft, axeHead);
  } else {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.08), makeMat(0xffd166));
    guard.position.z = -0.18;
    const bladeLen = weaponTier === 'none' ? 0.85 : 1.15;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, bladeLen), bladeMat);
    blade.position.z = -0.18 - bladeLen / 2;
    weaponPivot.add(guard, blade);
  }

  // Slash visual arc
  const slashArc = new THREE.Mesh(
    new THREE.TorusGeometry(1.45, 0.16, 8, 20, Math.PI * 0.85),
    new THREE.MeshBasicMaterial({
      color: bladeColor,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    })
  );
  slashArc.rotation.x = Math.PI / 2;
  slashArc.rotation.z = Math.PI * 0.6;
  slashArc.position.set(0, 1.15, -0.9);
  slashArc.visible = false;
  bodyTilt.add(slashArc);

  // Jetpack on back (shown while jetpack powerup is active)
  const jetpackGroup = new THREE.Group();
  jetpackGroup.position.set(0, 0.06, 0.34);
  jetpackGroup.visible = false;
  const tankMat = makeMat(0xf97316, { metalness: 0.55, roughness: 0.28 });
  const tankGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.68, 12);
  const tankL = new THREE.Mesh(tankGeo, tankMat);
  tankL.position.x = -0.2;
  const tankR = new THREE.Mesh(tankGeo, tankMat);
  tankR.position.x = 0.2;
  const flameGeo = new THREE.ConeGeometry(0.16, 0.88, 10);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.9,
  });
  const flameL = new THREE.Mesh(flameGeo, flameMat);
  flameL.rotation.x = Math.PI;
  flameL.position.set(-0.2, -0.72, 0);
  const flameR = flameL.clone();
  flameR.position.x = 0.2;
  jetpackGroup.add(tankL, tankR, flameL, flameR);
  torso.add(jetpackGroup);

  // Shield bubble around hero
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 22, 16),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      wireframe: false,
      depthWrite: false,
    })
  );
  shieldBubble.position.set(0, 1.2, 0);
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.05, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.72 })
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldBubble.add(shieldRing);
  shieldBubble.visible = false;
  bodyTilt.add(shieldBubble);

  // Hover-Skateboard under hero's feet (activated via B / Q / double Space!)
  const skateboardGroup = new THREE.Group();
  skateboardGroup.position.set(0, 0.14, 0);
  skateboardGroup.visible = false;

  const deckMat = makeMat(0xff5e1a, {
    emissive: 0xd94600,
    emissiveIntensity: 0.45,
    metalness: 0.5,
    roughness: 0.25,
  });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 1.95), deckMat);
  const deckGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.06, 1.78),
    makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 1.25 })
  );
  deckGlow.position.y = -0.04;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.34), deckMat);
  nose.position.set(0, 0.06, -1.04);
  nose.rotation.x = 0.35;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.34), deckMat);
  tail.position.set(0, 0.06, 1.04);
  tail.rotation.x = -0.35;

  const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.14, 10);
  const wheelMat = makeMat(0xffd166, { emissive: 0xf59e0b, emissiveIntensity: 0.85 });
  const wheelPositions: Array<[number, number]> = [
    [-0.36, -0.62],
    [0.36, -0.62],
    [-0.36, 0.62],
    [0.36, 0.62],
  ];
  wheelPositions.forEach(([wx, wz]) => {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, -0.1, wz);
    skateboardGroup.add(wheel);
  });

  const skateFlameGeo = new THREE.ConeGeometry(0.12, 0.72, 8);
  const skateFlameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
  });
  const skateFlameL = new THREE.Mesh(skateFlameGeo, skateFlameMat);
  skateFlameL.rotation.x = Math.PI / 2;
  skateFlameL.position.set(-0.22, -0.02, 1.48);
  const skateFlameR = skateFlameL.clone();
  skateFlameR.position.x = 0.22;

  skateboardGroup.add(deck, deckGlow, nose, tail, skateFlameL, skateFlameR);
  bodyTilt.add(skateboardGroup);

  applyObjectShadows(root);

  return {
    root,
    bodyTilt,
    torso,
    head,
    leftLeg: leftLegData.pivot,
    rightLeg: rightLegData.pivot,
    leftArm,
    rightArm,
    weaponPivot,
    slashArc,
    shieldBubble,
    jetpackGroup,
    jetpackFlames: [flameL, flameR],
    skateboardGroup,
    skateboardFlames: [skateFlameL, skateFlameR],
    bootsGlow: [leftLegData.glow, rightLegData.glow],
    wings,
  };
}

export function buildObstacleMesh(
  kind: ObstacleKind,
  length = TRAIN_DEFAULT_LENGTH
): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'barrier') {
    // Low jumpable hazard barrier (orange & yellow stripes + glowing lamps)
    const postMat = makeMat(0x334155, { metalness: 0.5 });
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.28), postMat);
    postL.position.set(-1.15, 0.575, 0);
    const postR = postL.clone();
    postR.position.x = 1.15;

    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.58, 0.34),
      makeMat(0xf97316, { emissive: 0xc2410c, emissiveIntensity: 0.45, roughness: 0.35 })
    );
    beam.position.set(0, 0.85, 0);

    const stripeMat = makeMat(0xffd166, { emissive: 0xffb703, emissiveIntensity: 0.65 });
    for (let i = -2; i <= 2; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, 0.37), stripeMat);
      stripe.position.set(i * 0.48, 0.85, 0);
      stripe.rotation.z = 0.25;
      group.add(stripe);
    }

    const lampMat = makeMat(0xffef9f, { emissive: 0xffb703, emissiveIntensity: 1.2 });
    const lampL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), lampMat);
    lampL.position.set(-1.15, 1.24, 0);
    const lampR = lampL.clone();
    lampR.position.x = 1.15;

    group.add(postL, postR, beam, lampL, lampR);
    applyObjectShadows(group);
    return group;
  }

  if (kind === 'arch') {
    // High overhead beam — clearly signals SLIDE / ROLL underneath!
    const pillarMat = makeMat(0x1e293b, { metalness: 0.45, roughness: 0.5 });
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.45), pillarMat);
    pillarL.position.set(-1.32, 1.6, 0);
    const pillarR = pillarL.clone();
    pillarR.position.x = 1.32;

    const topBeam = new THREE.Mesh(
      new THREE.BoxGeometry(2.96, 1.48, 0.7),
      makeMat(0x991b1b, { emissive: 0xdc2626, emissiveIntensity: 0.42, roughness: 0.35 })
    );
    topBeam.position.set(0, 2.28, 0);

    const glowEdge = new THREE.Mesh(
      new THREE.BoxGeometry(2.68, 0.16, 0.76),
      makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 1.1 })
    );
    glowEdge.position.set(0, 1.54, 0);

    // Downward chevron arrow on the beam so an 8-year-old instantly reads "SLIDE!"
    const arrowMat = makeMat(0x67e8f9, { emissive: 0x38bdf8, emissiveIntensity: 1.2 });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.54, 3), arrowMat);
    arrow.rotation.z = Math.PI;
    arrow.position.set(0, 2.25, 0.42);

    group.add(pillarL, pillarR, topBeam, glowEdge, arrow);
    applyObjectShadows(group);
    return group;
  }

  if (kind === 'ramp') {
    // Glowing volcanic ramp leading onto train roofs!
    const rampShape = new THREE.Shape();
    rampShape.moveTo(0, 0);
    rampShape.lineTo(RAMP_LENGTH, 0);
    rampShape.lineTo(RAMP_LENGTH, TRAIN_HEIGHT);
    rampShape.closePath();

    const extrude = new THREE.ExtrudeGeometry(rampShape, {
      depth: 2.5,
      bevelEnabled: false,
    });
    // Orient so x is width, z runs from 0 (near, y=0) to -RAMP_LENGTH (far, y=TRAIN_HEIGHT)
    extrude.rotateY(Math.PI / 2);
    extrude.translate(-1.25, 0, 0);

    const rampMesh = new THREE.Mesh(
      extrude,
      makeMat(0x1e293b, { emissive: 0x0f172a, roughness: 0.45, metalness: 0.4 })
    );
    group.add(rampMesh);

    // Bright yellow-cyan glowing deck stripes on slope
    const slopeAngle = Math.atan2(TRAIN_HEIGHT, RAMP_LENGTH);
    const slopeLen = Math.hypot(RAMP_LENGTH, TRAIN_HEIGHT);
    const railMat = makeMat(0xffd166, { emissive: 0xf59e0b, emissiveIntensity: 0.9 });
    [-1.15, 1.15].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, slopeLen), railMat);
      rail.position.set(rx, TRAIN_HEIGHT / 2 + 0.08, -RAMP_LENGTH / 2);
      rail.rotation.x = slopeAngle;
      group.add(rail);
    });

    const chevronMat = makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 1.1 });
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.35), chevronMat);
      bar.position.set(0, TRAIN_HEIGHT * t + 0.06, -RAMP_LENGTH * t);
      bar.rotation.x = slopeAngle;
      group.add(bar);
    }
    applyObjectShadows(group);
    return group;
  }

  if (kind === 'train' || kind === 'moving_train') {
    const isMoving = kind === 'moving_train';
    const stripeColor = isMoving ? 0xff4d2a : 0xf97316;
    // Deterministic build-time shade/roughness variation (no per-frame cost).
    const shade = Math.abs(Math.round(length * 7 + (isMoving ? 3 : 0))) % 3;
    const bodyColor = isMoving
      ? ([0x7f1d1d, 0x8a2a22, 0x6d1a24] as const)[shade]
      : ([0x1e293b, 0x273449, 0x1a2436] as const)[shade];

    // Main car hull spanning z = 0 (front facing player) to z = -length (back)
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.58, TRAIN_HEIGHT - 0.35, length),
      makeMat(bodyColor, { roughness: 0.34 + shade * 0.06, metalness: 0.48 })
    );
    hull.position.set(0, (TRAIN_HEIGHT - 0.35) / 2 + 0.35, -length / 2);
    group.add(hull);

    // Roof runway deck (bright metallic so players recognize it's runnable!)
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(2.44, 0.14, length - 0.2),
      makeMat(isMoving ? 0x475569 : 0x334155, {
        emissive: isMoving ? 0x991b1b : 0x0f172a,
        emissiveIntensity: 0.35,
        metalness: 0.6,
        roughness: 0.28 + shade * 0.05,
      })
    );
    roof.position.set(0, TRAIN_HEIGHT, -length / 2);
    group.add(roof);

    // Glowing roof center guideline
    const roofStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.04, length - 0.5),
      makeMat(isMoving ? 0xfbbf24 : 0x38bdf8, {
        emissive: isMoving ? 0xf59e0b : 0x38bdf8,
        emissiveIntensity: 0.85,
      })
    );
    roofStrip.position.set(0, TRAIN_HEIGHT + 0.08, -length / 2);
    group.add(roofStrip);

    // Side neon accent stripes
    const stripeMat = makeMat(stripeColor, {
      emissive: stripeColor,
      emissiveIntensity: 0.72,
    });
    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, length - 0.1), stripeMat);
    stripeL.position.set(-1.31, 1.35, -length / 2);
    const stripeR = stripeL.clone();
    stripeR.position.x = 1.31;
    group.add(stripeL, stripeR);

    // Front windshield & headlights (at z = 0, facing the player!)
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.85, 0.12),
      makeMat(isMoving ? 0xfecaca : 0x67e8f9, {
        emissive: isMoving ? 0xef4444 : 0x0284c7,
        emissiveIntensity: isMoving ? 0.95 : 0.55,
      })
    );
    windshield.position.set(0, 1.88, 0.02);
    group.add(windshield);

    const headlightMat = makeMat(0xfffbeb, {
      emissive: isMoving ? 0xffef9f : 0xfb923c,
      emissiveIntensity: isMoving ? 1.8 : 0.9,
    });
    [-0.86, 0.86].forEach((hx) => {
      const light = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10), headlightMat);
      light.rotation.x = Math.PI / 2;
      light.position.set(hx, 0.95, 0.04);
      group.add(light);
    });

    // Front cowcatcher / bumper
    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(2.62, 0.34, 0.35),
      makeMat(0x0f172a, { metalness: 0.7 })
    );
    bumper.position.set(0, 0.35, 0.12);
    group.add(bumper);

    applyObjectShadows(group);
    return group;
  }

  if (kind === 'zombie') {
    const skinMat = makeMat(0x4ade80, { emissive: 0x15803d, emissiveIntensity: 0.25 });
    const coatMat = makeMat(0x3f2e4d, { roughness: 0.7 });
    const eyeMat = makeMat(0xfef08a, { emissive: 0xfacc15, emissiveIntensity: 1.4 });

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.34), makeMat(0x1e293b));
    legs.position.y = 0.36;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.92, 0.44), coatMat);
    body.position.y = 1.16;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.66, 0.68), skinMat);
    head.position.y = 1.94;
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), eyeMat);
    eyeL.position.set(-0.16, 1.98, 0.34);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.16;

    // Outstretched zombie arms facing player (+Z)
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.85), skinMat);
    armL.position.set(-0.54, 1.38, 0.38);
    const armR = armL.clone();
    armR.position.x = 0.54;

    // Glowing danger ring beneath zombie (signals slashable target!)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.85, 18),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;

    group.add(legs, body, head, eyeL, eyeR, armL, armR, ring);
    applyObjectShadows(group);
    return group;
  }

  // 'crate' — smashable treasure crate!
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 1.38, 1.45),
    makeMat(0x92400e, { emissive: 0x451a03, emissiveIntensity: 0.25, roughness: 0.65 })
  );
  box.position.y = 0.69;
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.24, 1.52),
    makeMat(0xffd166, { emissive: 0xd97706, emissiveIntensity: 0.55, metalness: 0.7 })
  );
  trim.position.y = 0.7;
  const topCoin = new THREE.Mesh(SHARED_COIN_GEO, SHARED_COIN_MAT);
  topCoin.rotation.x = Math.PI / 2;
  topCoin.position.set(0, 1.65, 0);
  group.add(box, trim, topCoin);
  applyObjectShadows(group);
  return group;
}

export function buildCoinMesh(): THREE.Group {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(SHARED_COIN_GEO, SHARED_COIN_MAT);
  outer.rotation.x = Math.PI / 2;
  const inner = new THREE.Mesh(SHARED_COIN_INNER_GEO, SHARED_COIN_INNER_MAT);
  inner.rotation.x = Math.PI / 2;
  group.add(outer, inner);
  return group;
}

export function buildPowerUpMesh(kind: RunnerPowerUpKind): THREE.Group {
  const group = new THREE.Group();
  const colors: Record<RunnerPowerUpKind, number> = {
    magnet: 0xf43f5e,
    shield: 0x38bdf8,
    jetpack: 0xff8a00,
    boots: 0x4ade80,
    freeze: 0x67e8f9,
    skateboard: 0xfacc15,
  };
  const color = colors[kind];

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.07, 8, 22),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.82 })
  );
  group.add(halo);

  const coreMat = makeMat(color, {
    emissive: color,
    emissiveIntensity: 0.85,
    metalness: 0.5,
    roughness: 0.2,
  });

  if (kind === 'magnet') {
    const uShape = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.14, 10, 18, Math.PI),
      coreMat
    );
    uShape.rotation.z = Math.PI;
    uShape.position.y = 0.12;
    const tipMat = makeMat(0xf8fafc, { emissive: 0x94a3b8, emissiveIntensity: 0.5 });
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.26), tipMat);
    tipL.position.set(-0.42, 0.22, 0);
    const tipR = tipL.clone();
    tipR.position.x = 0.42;
    group.add(uShape, tipL, tipR);
  } else if (kind === 'shield') {
    const shield = new THREE.Mesh(new THREE.OctahedronGeometry(0.54, 0), coreMat);
    shield.scale.set(1, 1.2, 0.45);
    group.add(shield);
  } else if (kind === 'jetpack') {
    const tL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.78, 10), coreMat);
    tL.position.x = -0.22;
    const tR = tL.clone();
    tR.position.x = 0.22;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.5, 8),
      makeMat(0xffd166, { emissive: 0xffd166, emissiveIntensity: 1.2 })
    );
    flame.rotation.x = Math.PI;
    flame.position.y = -0.55;
    group.add(tL, tR, flame);
  } else if (kind === 'boots') {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.74), coreMat);
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.16, 0.26),
      makeMat(0xffd166, { emissive: 0xf59e0b, emissiveIntensity: 0.9 })
    );
    wing.position.set(0, 0.18, 0.18);
    group.add(boot, wing);
  } else if (kind === 'skateboard') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 1.1), coreMat);
    deck.rotation.set(0.35, 0.5, 0.25);
    const wheels = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.14, 0.72),
      makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 0.9 })
    );
    wheels.position.y = -0.1;
    wheels.rotation.set(0.35, 0.5, 0.25);
    group.add(deck, wheels);
  } else {
    // Freeze crystal
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), coreMat);
    crystal.scale.set(0.8, 1.35, 0.8);
    group.add(crystal);
  }

  return group;
}

export interface TrackChunkVisuals {
  group: THREE.Group;
  roadMesh: THREE.Mesh;
  railStrips: THREE.Mesh[];
  lavaSideMeshes: THREE.Mesh[];
  decoMeshes: THREE.Mesh[];
  /** 0..n chunk index; engine re-applies a small lightness offset per biome. */
  variant: number;
}

export function buildTrackChunk(
  length: number,
  theme: RunnerBiomeTheme,
  variant = 0
): TrackChunkVisuals {
  const group = new THREE.Group();
  const roadWidth = LANE_WIDTH * 3 + 1.4;
  const shade = ((variant % 3) + 3) % 3;

  // Main elevated volcanic bridge deck (per-chunk roughness/tint variation)
  const roadMat = makeMat(theme.roadColor, {
    roughness: 0.72 + shade * 0.08,
    metalness: 0.18,
  });
  roadMat.color.offsetHSL(0, 0, (shade - 1) * 0.03);
  const roadMesh = new THREE.Mesh(new THREE.BoxGeometry(roadWidth, 0.7, length), roadMat);
  roadMesh.position.set(0, -0.35, -length / 2);
  group.add(roadMesh);

  // 3 Subway-style double steel rails + sleepers per lane
  const railMat = makeMat(0x94a3b8, { metalness: 0.82, roughness: 0.22 + shade * 0.05 });
  const sleeperMats = ([0x2b3648, 0x334155, 0x3d4b63] as const).map((c) =>
    makeMat(c, { roughness: 0.85 })
  );
  const railStrips: THREE.Mesh[] = [];

  for (const lane of [-1, 0, 1]) {
    const cx = lane * LANE_WIDTH;
    [-0.78, 0.78].forEach((offset) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, length), railMat);
      rail.position.set(cx + offset, 0.04, -length / 2);
      group.add(rail);
    });
    const sleeperCount = Math.floor(length / 2.5);
    for (let s = 0; s < sleeperCount; s++) {
      const sleeper = new THREE.Mesh(
        new THREE.BoxGeometry(1.92, 0.04, 0.34),
        sleeperMats[(s + shade) % sleeperMats.length]
      );
      sleeper.position.set(cx, 0.015, -s * 2.5 - 1.25);
      group.add(sleeper);
    }
  }

  // Lane divider neon lines + bridge side glowing curbs
  const glowMat = makeMat(theme.railGlow, {
    emissive: theme.railGlow,
    emissiveIntensity: 0.9,
  });
  [-LANE_WIDTH / 2, LANE_WIDTH / 2].forEach((dx) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, length), glowMat);
    strip.position.set(dx, 0.02, -length / 2);
    group.add(strip);
    railStrips.push(strip);
  });

  [-roadWidth / 2 - 0.15, roadWidth / 2 + 0.15].forEach((bx) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.52, length), makeMat(0x0f172a));
    curb.position.set(bx, 0.12, -length / 2);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, length), glowMat);
    trim.position.set(bx, 0.42, -length / 2);
    group.add(curb, trim);
    railStrips.push(trim);
  });

  // Glowing lava rivers on BOTH sides of the bridge!
  const lavaMat = makeMat(theme.lavaColor, {
    emissive: theme.lavaColor,
    emissiveIntensity: 1.15,
    roughness: 0.4,
  });
  const lavaSideMeshes: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const river = new THREE.Mesh(new THREE.PlaneGeometry(18, length), lavaMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(side * (roadWidth / 2 + 9.2), -2.1, -length / 2);
    group.add(river);
    lavaSideMeshes.push(river);
  });

  // Canyon volcanic cliffs / glowing crystals & torch pillars rushing past
  const decoMeshes: THREE.Mesh[] = [];
  const cliffMats = [-0.03, 0, 0.035].map((dl) => {
    const m = makeMat(theme.cliffColor, { roughness: 0.88 });
    m.color.offsetHSL(0, 0, dl);
    return m;
  });
  const accentMat = makeMat(theme.accentColor, {
    emissive: theme.accentColor,
    emissiveIntensity: 1.0,
  });

  let rockIndex = shade;
  for (let z = 4; z < length; z += 12) {
    for (const side of [-1, 1]) {
      const h = 5 + ((z * 17 + (side > 0 ? 5 : 1)) % 7);
      const rock = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, h, 5),
        cliffMats[rockIndex++ % cliffMats.length]
      );
      rock.position.set(side * (roadWidth / 2 + 5.2), h / 2 - 2.3, -z);
      rock.rotation.y = z * 0.4;
      group.add(rock);

      // Glowing torch / crystal beacon near bridge edge
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.6, 0.55), makeMat(0x1e293b));
      pillar.position.set(side * (roadWidth / 2 + 1.15), 1.5, -z);
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), accentMat);
      flame.position.set(side * (roadWidth / 2 + 1.15), 3.65, -z);
      group.add(pillar, flame);
      decoMeshes.push(flame);
    }
  }

  // Track receives shadows (deck/sleepers/rails); deco stays out of the caster pass.
  applyObjectShadows(group, false);
  return { group, roadMesh, railStrips, lavaSideMeshes, decoMeshes, variant };
}

export function buildLavaWave(): { group: THREE.Group; waveMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(24, 9, 24, 8);
  geo.rotateX(-Math.PI * 0.34);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a,
    emissive: 0xff4500,
    emissiveIntensity: 1.35,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  const waveMesh = new THREE.Mesh(geo, mat);
  waveMesh.position.set(0, 0.9, 0);
  group.add(waveMesh);

  // Bright yellow incandescent leading crest
  const crest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.42, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd166 })
  );
  crest.rotation.z = Math.PI / 2;
  crest.position.set(0, 0.45, -2.5);
  group.add(crest);

  return { group, waveMesh };
}

export function buildDragonBossMesh(): DragonRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const scaleMat = makeMat(0x7f1d1d, {
    emissive: 0x450a0a,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.35,
  });
  const bellyMat = makeMat(0xf97316, {
    emissive: 0xea580c,
    emissiveIntensity: 0.72,
    roughness: 0.3,
  });
  const hornMat = makeMat(0xffd166, {
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    metalness: 0.5,
  });
  const wingMembraneMat = makeMat(0xdc2626, {
    emissive: 0x991b1b,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });
  const eyeMat = makeMat(0xfef08a, { emissive: 0xfacc15, emissiveIntensity: 1.8 });

  // Torso (dragon faces +Z toward the player!)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.1, 4.4), scaleMat);
  body.add(chest);
  const belly = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.7, 3.8), bellyMat);
  belly.position.set(0, -0.95, 0.1);
  body.add(belly);

  // Glowing dorsal spikes
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 4), hornMat);
    spike.position.set(0, 1.45, -1.4 + i * 0.95);
    body.add(spike);
  }

  // Head + Jaw
  const head = new THREE.Group();
  head.position.set(0, 0.75, 2.75);
  body.add(head);

  const cranium = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.45, 2.3), scaleMat);
  head.add(cranium);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.78, 1.4), scaleMat);
  snout.position.set(0, 0.15, 1.55);
  head.add(snout);

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.22), eyeMat);
  eyeL.position.set(-0.74, 0.34, 1.05);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.74;
  head.add(eyeL, eyeR);

  // Curved horns
  const hornGeo = new THREE.ConeGeometry(0.24, 1.55, 5);
  const hornL = new THREE.Mesh(hornGeo, hornMat);
  hornL.position.set(-0.78, 1.08, -0.35);
  hornL.rotation.set(-0.55, 0, 0.32);
  const hornR = new THREE.Mesh(hornGeo, hornMat);
  hornR.position.set(0.78, 1.08, -0.35);
  hornR.rotation.set(-0.55, 0, -0.32);
  head.add(hornL, hornR);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.42, 0.75);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.42, 1.75), bellyMat);
  lowerJaw.position.set(0, -0.1, 0.65);
  jaw.add(lowerJaw);
  head.add(jaw);

  // Glowing fireball charging core inside the mouth!
  const mouthGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.92 })
  );
  mouthGlow.position.set(0, -0.18, 1.9);
  mouthGlow.visible = false;
  head.add(mouthGlow);

  // Massive flapping wings!
  const buildWing = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.4, 0.65, 0.2);

    const spar = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.32, 0.42), scaleMat);
    spar.position.set(side * 2.4, 0.2, 0);
    const membrane = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 2.7), wingMembraneMat);
    membrane.position.set(side * 2.35, -0.05, -0.85);
    const wingTip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 4), hornMat);
    wingTip.rotation.z = -side * (Math.PI / 2);
    wingTip.position.set(side * 5.2, 0.2, 0);

    pivot.add(spar, membrane, wingTip);
    body.add(pivot);
    return pivot;
  };

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);

  // Segmented dragon tail behind
  const tailSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const size = 1.2 - i * 0.22;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.85, 1.35), scaleMat);
    seg.position.set(0, -0.1, -2.5 - i * 1.15);
    body.add(seg);
    tailSegments.push(seg);
  }

  return {
    root,
    body,
    head,
    jaw,
    leftWing,
    rightWing,
    tailSegments,
    mouthGlow,
  };
}

export function buildFireballMesh(): THREE.Group {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 14, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0 })
  );
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.95, 1),
    makeMat(0xff5a12, {
      emissive: 0xff2a00,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.78,
    })
  );
  shell.name = 'fireballShell';
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.09, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.85 })
  );
  ring.name = 'fireballRing';
  group.add(core, shell, ring);
  return group;
}

export function buildPlasmaOrbMesh(): THREE.Group {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.58, 0),
    makeMat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 1.4, metalness: 0.4 })
  );
  const ringA = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.07, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
  );
  const ringB = ringA.clone();
  ringB.rotation.x = Math.PI / 2;
  group.add(core, ringA, ringB);
  return group;
}

export function buildFinishArchMesh(): THREE.Group {
  const group = new THREE.Group();
  const span = LANE_WIDTH * 3 + 2.2;

  const pillarMat = makeMat(0xffd166, {
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    metalness: 0.7,
    roughness: 0.25,
  });
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 8.2, 0.9), pillarMat);
  pillarL.position.set(-span / 2, 4.1, 0);
  const pillarR = pillarL.clone();
  pillarR.position.x = span / 2;
  group.add(pillarL, pillarR);

  // Checkered finish banner across all 3 lanes!
  const checks = 12;
  const tileW = span / checks;
  const whiteMat = makeMat(0xffffff, { emissive: 0xe2e8f0, emissiveIntensity: 0.4 });
  const blackMat = makeMat(0x0f172a, { roughness: 0.5 });
  for (let col = 0; col < checks; col++) {
    for (let row = 0; row < 2; row++) {
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(tileW, 0.95, 0.55),
        (col + row) % 2 === 0 ? whiteMat : blackMat
      );
      tile.position.set(-span / 2 + tileW * (col + 0.5), 6.5 + row * 0.95, 0);
      group.add(tile);
    }
  }

  // Glowing ground finish line across all 3 lanes
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(span - 0.8, 1.3),
    new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide })
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.08, 0);
  group.add(line);

  return group;
}

export function buildBotNameSprite(name: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(7, 15, 29, 0.82)';
    ctx.beginPath();
    ctx.roundRect(12, 10, 232, 44, 16);
    ctx.fill();
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#fff7ed';
    ctx.font = 'bold 26px Rubik, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, 33);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}
