import * as THREE from 'three';
import { getArmorById, getSkinById, getWeaponById, isAxeWeapon } from '../game/config';
import { soundEngine } from '../game/managers';
import { ArmorTier, SkinId, WeaponTier } from '../game/types';
import {
  addCoins,
  getArmorPlateBonus,
  getCoinBank,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
} from '../game/utils';
import { recordRunnerScore, getRunnerPlayerName } from './leaderboard';
import {
  buildBotNameSprite,
  buildCoinMesh,
  buildDragonBossMesh,
  buildFinishArchMesh,
  buildFireballMesh,
  buildHeroMesh,
  buildLavaWave,
  buildObstacleMesh,
  buildPlasmaOrbMesh,
  buildPowerUpMesh,
  buildTrackChunk,
  DragonRig,
  HeroRig,
  TrackChunkVisuals,
} from './models';
import { pickNextPattern } from './patterns';
import {
  DRAGON_INTERVAL_DISTANCE,
  getBiomeForDistance,
  LANE_WIDTH,
  LaneIndex,
  ObstacleKind,
  RACE_FINISH_DISTANCE,
  RAMP_LENGTH,
  RUNNER_BIOMES,
  RunnerBiomeTheme,
  RunnerHudSnapshot,
  RunnerMode,
  RunnerPowerUpKind,
  RunnerState,
  TRAIN_DEFAULT_LENGTH,
  TRAIN_HEIGHT,
} from './types';

interface ActiveObstacle {
  mesh: THREE.Group;
  kind: ObstacleKind;
  lane: LaneIndex;
  z: number;
  length: number;
  resolved: boolean;
}

interface ActiveCoin {
  mesh: THREE.Group;
  lane: LaneIndex;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

interface ActivePowerUp {
  mesh: THREE.Group;
  kind: RunnerPowerUpKind;
  lane: LaneIndex;
  y: number;
  z: number;
  collected: boolean;
}

interface ActiveFireball {
  mesh: THREE.Group;
  lane: LaneIndex;
  x: number;
  y: number;
  z: number;
  reflected: boolean;
  speed: number;
  resolved: boolean;
}

interface ActivePlasmaOrb {
  mesh: THREE.Group;
  lane: LaneIndex;
  y: number;
  z: number;
  collected: boolean;
}

interface RaceBot {
  name: string;
  color: string;
  rig: HeroRig;
  label: THREE.Sprite;
  lane: LaneIndex;
  x: number;
  y: number;
  vy: number;
  distance: number;
  baseSpeed: number;
  decisionTimer: number;
  finished: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const BEST_STORAGE_KEY = 'escape_lava_runner_best';
const CHUNK_LENGTH = 42;
const CHUNK_COUNT = 5;
const MAX_LAVA_GAP = 28;
const BASE_SPEED = 24;
const MAX_SPEED = 45;
const STARTING_SKATEBOARDS = 2;

const POWERUP_DURATIONS: Record<RunnerPowerUpKind, number> = {
  magnet: 9000,
  shield: 12000,
  jetpack: 6200,
  boots: 9000,
  freeze: 6000,
  skateboard: 12000,
};

export interface RunnerCallbacks {
  onHudUpdate: (snapshot: RunnerHudSnapshot) => void;
  onToast: (text: string, color?: string) => void;
  onScoreRecorded?: () => void;
}

export class SubwayRunnerEngine {
  private container: HTMLElement;
  private callbacks: RunnerCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private dirLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private lavaLight!: THREE.PointLight;
  private heroLight!: THREE.PointLight;

  private hero!: HeroRig;
  private chunks: Array<{ z: number; visuals: TrackChunkVisuals }> = [];
  private lavaWave!: { group: THREE.Group; waveMesh: THREE.Mesh };
  private lavaBasePositions!: Float32Array;
  private volcanoBackdrop!: THREE.Group;

  private obstacles: ActiveObstacle[] = [];
  private coins: ActiveCoin[] = [];
  private powerUps: ActivePowerUp[] = [];
  private fireballs: ActiveFireball[] = [];
  private plasmaOrbs: ActivePlasmaOrb[] = [];
  private particles: Particle[] = [];
  private sharedParticleGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);

  // Dragon Boss state
  private dragonRig: DragonRig | null = null;
  private dragonActive = false;
  private dragonHp = 0;
  private dragonMaxHp = 5;
  private dragonLevel = 0;
  private dragonLane: LaneIndex = 0;
  private dragonX = 0;
  private dragonZ = -48;
  private dragonAttackCooldown = 2.0;
  private dragonTelegraphTimer = 0;
  private dragonTelegraphLane: LaneIndex | null = null;
  private dragonOrbTimer = 3.2;
  private dragonHurtFlash = 0;
  private nextDragonDistance = DRAGON_INTERVAL_DISTANCE;
  private dragonsDefeated = 0;

  // Race Mode state
  private mode: RunnerMode = 'endless';
  private raceBots: RaceBot[] = [];
  private finishArch: THREE.Group | null = null;
  private raceElapsedMs = 0;
  private raceFinished = false;
  private raceWon = false;
  private racePlacement = 1;

  private state: RunnerState = 'ready';
  private rafId = 0;
  private lastFrameMs = 0;
  private animTime = 0;
  private hudEmitAccum = 0;

  // Player state
  private skinId: SkinId = 'cyber';
  private armorTier: ArmorTier = 'none';
  private weaponTier: WeaponTier = 'none';
  private lane: LaneIndex = 0;
  private prevLane: LaneIndex = 0;
  private playerX = 0;
  private playerY = 0;
  private vy = 0;
  private isGrounded = true;
  private rollTimer = 0;
  private fastDropQueued = false;
  private jumpBufferTimer = 0;
  private laneSwitchTimer = 0;
  private attackTimer = 0;
  private attackCooldown = 0;
  private invulnTimer = 0;
  private shakeIntensity = 0;
  private fovKick = 0;
  private trailEmitAccum = 0;
  private trailMat: THREE.MeshBasicMaterial | null = null;
  private lastSpacePressMs = 0;
  private kickflipTimer = 0;

  // Run stats
  private distance = 0;
  private bestDistance = 0;
  private runCoins = 0;
  private coinsBanked = false;
  private combo = 1;
  private comboTimer = 0;
  private zombiesSlashed = 0;
  private speed = BASE_SPEED;
  private lavaGap = MAX_LAVA_GAP;
  private armorCharges = 0;
  private maxArmorCharges = 0;
  private skateboardsLeft = STARTING_SKATEBOARDS;
  private isNewRecord = false;
  private nextSpawnZ = -48;
  private lastPatternName = '';
  private currentBiome: RunnerBiomeTheme = RUNNER_BIOMES[0];

  private powerUpTimers: Record<RunnerPowerUpKind, number> = {
    magnet: 0,
    shield: 0,
    jetpack: 0,
    boots: 0,
    freeze: 0,
    skateboard: 0,
  };

  // Input listeners
  private pointerStart: { x: number; y: number; time: number } | null = null;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundResize: () => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;

  constructor(container: HTMLElement, callbacks: RunnerCallbacks, initialMode?: RunnerMode) {
    this.container = container;
    this.callbacks = callbacks;
    if (initialMode) this.mode = initialMode;

    this.bestDistance = this.loadBest();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.currentBiome.skyTop);
    this.scene.fog = new THREE.FogExp2(this.currentBiome.fogColor, 0.0088);

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 240);
    this.camera.position.set(0, 5.4, 9.6);
    this.camera.lookAt(0, 2.0, -18);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    // Tight 1024 shadow pass (see setupLighting frustum); PCF keeps school laptops smooth.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.setupBackdrop();
    this.setupTrack();
    this.setupLavaWave();
    this.refreshPlayerEquipment();
    this.resetWorldObjects();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundResize = this.handleResize.bind(this);
    this.boundBlur = () => {
      if (this.state === 'running') this.pause();
    };
    this.boundVisibility = () => {
      if (document.hidden && this.state === 'running') this.pause();
    };
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointerup', this.boundPointerUp);

    this.emitHud();
    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xffe6cc, 0x3b1219, 1.05);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
    this.dirLight.position.set(12, 26, 14);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    const shadowCam = this.dirLight.shadow.camera;
    shadowCam.left = -18;
    shadowCam.right = 18;
    shadowCam.top = 20;
    shadowCam.bottom = -16;
    shadowCam.near = 1;
    shadowCam.far = 75;
    shadowCam.updateProjectionMatrix();
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.03;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.lavaLight = new THREE.PointLight(0xff5e1a, 4.2, 42);
    this.lavaLight.position.set(0, 3.2, 7.5);
    this.scene.add(this.lavaLight);

    this.heroLight = new THREE.PointLight(0x38bdf8, 1.8, 16);
    this.heroLight.position.set(0, 2.8, 1.5);
    this.scene.add(this.heroLight);
  }

  private setupBackdrop(): void {
    this.volcanoBackdrop = new THREE.Group();

    const mountainMat = new THREE.MeshBasicMaterial({ color: 0x1d0914, fog: false });
    const mainPeak = new THREE.Mesh(new THREE.ConeGeometry(46, 56, 7), mountainMat);
    mainPeak.position.set(0, 14, -185);
    const leftPeak = new THREE.Mesh(new THREE.ConeGeometry(34, 42, 6), mountainMat);
    leftPeak.position.set(-54, 10, -175);
    const rightPeak = new THREE.Mesh(new THREE.ConeGeometry(38, 44, 6), mountainMat);
    rightPeak.position.set(56, 11, -178);

    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(24, 24),
      new THREE.MeshBasicMaterial({
        color: 0xff6b1a,
        transparent: true,
        opacity: 0.42,
        fog: false,
      })
    );
    glow.position.set(0, 38, -190);

    const starGeo = new THREE.BufferGeometry();
    const starPositions: number[] = [];
    for (let i = 0; i < 120; i++) {
      starPositions.push(
        (Math.random() - 0.5) * 260,
        18 + Math.random() * 80,
        -165 - Math.random() * 35
      );
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xfde68a, size: 0.85, fog: false })
    );

    this.volcanoBackdrop.add(mainPeak, leftPeak, rightPeak, glow, stars);
    this.scene.add(this.volcanoBackdrop);
  }

  private setupTrack(): void {
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const visuals = buildTrackChunk(CHUNK_LENGTH, this.currentBiome, i);
      const z = 22 - i * CHUNK_LENGTH;
      visuals.group.position.z = z;
      this.scene.add(visuals.group);
      this.chunks.push({ z, visuals });
    }
  }

  private setupLavaWave(): void {
    this.lavaWave = buildLavaWave();
    this.lavaWave.group.position.set(0, -0.1, 8.2);
    this.scene.add(this.lavaWave.group);
    const posAttr = this.lavaWave.waveMesh.geometry.attributes.position as THREE.BufferAttribute;
    this.lavaBasePositions = new Float32Array(posAttr.array.length);
    this.lavaBasePositions.set(posAttr.array as Float32Array);
  }

  public refreshPlayerEquipment(): void {
    if (this.hero) {
      this.scene.remove(this.hero.root);
    }
    this.skinId = getSelectedSkin();
    this.armorTier = getSelectedArmor();
    this.weaponTier = getSelectedWeapon();
    this.hero = buildHeroMesh(this.skinId, this.armorTier, this.weaponTier);
    this.hero.root.position.set(this.playerX, this.playerY, 0);
    this.scene.add(this.hero.root);

    // Equipped-skin tint: hero light + ground trail reuse existing skin colours.
    const skinDef = getSkinById(this.skinId);
    this.heroLight.color.setHex(skinDef.glowColor);
    if (this.trailMat) {
      this.trailMat.color.setHex(skinDef.trailColor);
    } else {
      this.trailMat = new THREE.MeshBasicMaterial({ color: skinDef.trailColor });
    }

    const armorDef = getArmorById(this.armorTier);
    const totalDefense = armorDef.defense + (this.armorTier === 'none' ? 0 : getArmorPlateBonus());
    this.maxArmorCharges =
      totalDefense > 0 ? Math.min(5, Math.max(1, Math.ceil(totalDefense / 2))) : 0;
    if (this.state === 'ready') {
      this.armorCharges = this.maxArmorCharges;
    }
  }

  public setMode(mode: RunnerMode): void {
    if (this.mode === mode && this.state === 'ready') return;
    this.mode = mode;
    if (this.state !== 'running') {
      this.resetWorldObjects();
      this.state = 'ready';
      this.emitHud();
    }
  }

  public getMode(): RunnerMode {
    return this.mode;
  }

  private loadBest(): number {
    try {
      return Math.max(0, Math.floor(Number(localStorage.getItem(BEST_STORAGE_KEY)) || 0));
    } catch {
      return 0;
    }
  }

  private saveBest(value: number): void {
    try {
      localStorage.setItem(BEST_STORAGE_KEY, String(Math.floor(value)));
    } catch {
      /* ignore storage errors */
    }
  }

  private clearActiveEntities(): void {
    this.obstacles.forEach((o) => this.scene.remove(o.mesh));
    this.coins.forEach((c) => this.scene.remove(c.mesh));
    this.powerUps.forEach((p) => this.scene.remove(p.mesh));
    this.fireballs.forEach((f) => this.scene.remove(f.mesh));
    this.plasmaOrbs.forEach((o) => this.scene.remove(o.mesh));
    this.particles.forEach((pt) => this.scene.remove(pt.mesh));
    this.raceBots.forEach((b) => {
      this.scene.remove(b.rig.root);
      this.scene.remove(b.label);
    });
    if (this.dragonRig) {
      this.scene.remove(this.dragonRig.root);
      this.dragonRig = null;
    }
    if (this.finishArch) {
      this.scene.remove(this.finishArch);
      this.finishArch = null;
    }

    this.obstacles = [];
    this.coins = [];
    this.powerUps = [];
    this.fireballs = [];
    this.plasmaOrbs = [];
    this.particles = [];
    this.raceBots = [];
  }

  private setupRaceEntities(): void {
    const botDefs: Array<{
      name: string;
      skin: SkinId;
      armor: ArmorTier;
      weapon: WeaponTier;
      color: string;
      lane: LaneIndex;
      startDist: number;
      speedOffset: number;
    }> = [
      {
        name: 'LavaKing',
        skin: 'magma',
        armor: 'iron',
        weapon: 'axe_copper',
        color: '#fb923c',
        lane: -1,
        startDist: 1.5,
        speedOffset: 0.5,
      },
      {
        name: 'CyberFox',
        skin: 'astro_cat',
        armor: 'copper',
        weapon: 'iron',
        color: '#ffd166',
        lane: 1,
        startDist: 2.2,
        speedOffset: -0.4,
      },
      {
        name: 'NeonNinja',
        skin: 'ninja',
        armor: 'mithril',
        weapon: 'mithril',
        color: '#c77dff',
        lane: 0,
        startDist: 5.5,
        speedOffset: 0.9,
      },
    ];

    this.raceBots = botDefs.map((def) => {
      const rig = buildHeroMesh(def.skin, def.armor, def.weapon);
      const x = def.lane * LANE_WIDTH;
      rig.root.position.set(x, 0, -def.startDist);
      this.scene.add(rig.root);

      const label = buildBotNameSprite(def.name, def.color);
      label.position.set(x, 2.75, -def.startDist);
      this.scene.add(label);

      return {
        name: def.name,
        color: def.color,
        rig,
        label,
        lane: def.lane,
        x,
        y: 0,
        vy: 0,
        distance: def.startDist,
        baseSpeed: BASE_SPEED + def.speedOffset,
        decisionTimer: 0.25 + Math.random() * 0.4,
        finished: false,
      };
    });

    this.finishArch = buildFinishArchMesh();
    this.finishArch.position.set(0, 0, -RACE_FINISH_DISTANCE);
    this.scene.add(this.finishArch);
  }

  private resetWorldObjects(): void {
    this.clearActiveEntities();
    this.lane = 0;
    this.prevLane = 0;
    this.playerX = 0;
    this.playerY = 0;
    this.vy = 0;
    this.isGrounded = true;
    this.rollTimer = 0;
    this.fastDropQueued = false;
    this.jumpBufferTimer = 0;
    this.laneSwitchTimer = 0;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.invulnTimer = 0;
    this.shakeIntensity = 0;
    this.fovKick = 0;
    this.trailEmitAccum = 0;
    this.kickflipTimer = 0;

    this.distance = 0;
    this.runCoins = 0;
    this.coinsBanked = false;
    this.combo = 1;
    this.comboTimer = 0;
    this.zombiesSlashed = 0;
    this.dragonsDefeated = 0;
    this.speed = BASE_SPEED;
    this.lavaGap = MAX_LAVA_GAP;
    this.skateboardsLeft = STARTING_SKATEBOARDS;
    this.isNewRecord = false;
    this.nextSpawnZ = -44;
    this.lastPatternName = '';

    // Reset Dragon Boss
    this.dragonActive = false;
    this.dragonHp = 0;
    this.dragonMaxHp = 5;
    this.dragonLevel = 0;
    this.dragonLane = 0;
    this.dragonX = 0;
    this.dragonZ = -48;
    this.dragonAttackCooldown = 2.0;
    this.dragonTelegraphTimer = 0;
    this.dragonTelegraphLane = null;
    this.dragonOrbTimer = 3.2;
    this.dragonHurtFlash = 0;
    this.nextDragonDistance = DRAGON_INTERVAL_DISTANCE;

    // Reset Race
    this.raceElapsedMs = 0;
    this.raceFinished = false;
    this.raceWon = false;
    this.racePlacement = 1;

    this.powerUpTimers = {
      magnet: 0,
      shield: 0,
      jetpack: 0,
      boots: 0,
      freeze: 0,
      skateboard: 0,
    };

    this.refreshPlayerEquipment();
    this.armorCharges = this.maxArmorCharges;
    this.applyBiomeTheme(RUNNER_BIOMES[0], false);

    if (this.mode === 'race') {
      this.setupRaceEntities();
    }

    this.ensureAheadPatterns();
  }

  public startRun(mode?: RunnerMode): void {
    if (mode) this.mode = mode;
    soundEngine.unlock();
    this.resetWorldObjects();
    this.state = 'running';
    soundEngine.setPaused(false);
    soundEngine.startMusic();
    soundEngine.playCountdown(true);
    this.callbacks.onToast(
      this.mode === 'race' ? '🏁 ГОНКА НАЧАЛАСЬ! ОБГОНИ БОТОВ!' : '🔥 ВПЕРЁД! ДРАКОН ЖДЁТ НА 500м!',
      '#ffd166'
    );
    this.emitHud();
  }

  public pause(): void {
    if (this.state !== 'running') return;
    this.state = 'paused';
    soundEngine.setPaused(true);
    this.emitHud();
  }

  public resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'running';
    soundEngine.setPaused(false);
    this.lastFrameMs = performance.now();
    this.emitHud();
  }

  public togglePause(): void {
    if (this.state === 'running') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  public toggleSound(): void {
    soundEngine.unlock();
    soundEngine.setSoundMuted(!soundEngine.isSoundMuted());
    this.emitHud();
  }

  public toggleMusic(): void {
    soundEngine.unlock();
    soundEngine.setMusicMuted(!soundEngine.isMusicMuted());
    if (!soundEngine.isMusicMuted() && this.state === 'running') {
      soundEngine.startMusic();
    }
    this.emitHud();
  }

  public activateSkateboard(): void {
    if (this.state !== 'running') return;
    if (this.powerUpTimers.skateboard > 0) return;
    if (this.skateboardsLeft <= 0) {
      this.callbacks.onToast('🛹 СКЕЙТЫ ЗАКОНЧИЛИСЬ!', '#f87171');
      return;
    }
    this.skateboardsLeft -= 1;
    this.powerUpTimers.skateboard = POWERUP_DURATIONS.skateboard;
    soundEngine.playPowerUp('shield');
    this.spawnBurst(this.playerX, this.playerY + 0.3, 0, 0x38bdf8, 16);
    this.callbacks.onToast('🛹 ХОВЕР-СКЕЙТ АКТИВИРОВАН!', '#facc15');
    this.emitHud();
  }

  public moveLane(delta: -1 | 1): void {
    if (this.state !== 'running') return;
    const next = Math.max(-1, Math.min(1, this.lane + delta)) as LaneIndex;
    if (next === this.lane) return;
    this.prevLane = this.lane;
    this.lane = next;
    this.laneSwitchTimer = 0.24;
    soundEngine.playUiHover();
  }

  public triggerJump(): void {
    if (this.state !== 'running') return;
    if (this.powerUpTimers.jetpack > 0) return;
    this.jumpBufferTimer = 0.14;
    this.rollTimer = 0;
  }

  public triggerRoll(): void {
    if (this.state !== 'running') return;
    if (this.powerUpTimers.jetpack > 0) return;
    if (!this.isGrounded) {
      this.vy = -30;
      this.fastDropQueued = true;
      soundEngine.playWallJump();
    } else {
      this.rollTimer = 0.68;
      soundEngine.playWallJump();
      this.spawnBurst(this.playerX, this.playerY + 0.3, 0, 0x38bdf8, 8);
    }
  }

  public triggerSlash(): void {
    if (this.state !== 'running' || this.attackCooldown > 0) return;
    const weapon = getWeaponById(this.weaponTier);
    const axe = isAxeWeapon(this.weaponTier);
    this.attackTimer = 0.24;
    this.attackCooldown = axe ? 0.34 : 0.26;
    if (axe) soundEngine.playAxeSwing();
    else soundEngine.playSwordSwing();

    const reachLane = axe ? 1.45 : 0.92;
    let hitSomething = false;

    // 1. Deflect Dragon Boss Fireballs right back into the Dragon!
    for (const fb of this.fireballs) {
      if (fb.resolved || fb.reflected) continue;
      const laneDiff = Math.abs(fb.x - this.playerX) / LANE_WIDTH;
      if (laneDiff <= reachLane + 0.25 && fb.z >= -12.5 && fb.z <= 2.4) {
        fb.reflected = true;
        fb.speed = 54;
        hitSomething = true;
        // Turn fireball electric cyan-gold!
        const shell = fb.mesh.getObjectByName('fireballShell') as THREE.Mesh | undefined;
        if (shell) {
          const mat = shell.material as THREE.MeshStandardMaterial;
          mat.color.setHex(0x38bdf8);
          mat.emissive.setHex(0x0284c7);
        }
        const ring = fb.mesh.getObjectByName('fireballRing') as THREE.Mesh | undefined;
        if (ring) {
          (ring.material as THREE.MeshBasicMaterial).color.setHex(0x67e8f9);
        }
        soundEngine.playCrit();
        this.spawnBurst(fb.x, fb.y, fb.z, 0x38bdf8, 16);
        this.callbacks.onToast('⚔ ОТБИЛ ОГОНЬ В ДРАКОНА!', '#67e8f9');
      }
    }

    // 2. Slash zombies and crates on the tracks
    for (const obs of this.obstacles) {
      if (obs.resolved) continue;
      if (obs.kind !== 'zombie' && obs.kind !== 'crate') continue;
      const laneDiff = Math.abs(obs.lane * LANE_WIDTH - this.playerX) / LANE_WIDTH;
      if (laneDiff <= reachLane && obs.z >= -8.5 && obs.z <= 1.8) {
        obs.resolved = true;
        this.scene.remove(obs.mesh);
        hitSomething = true;

        if (obs.kind === 'zombie') {
          this.zombiesSlashed += 1;
          const reward = (weapon.damage > 0 ? 4 : 3) + Math.min(3, this.combo);
          this.runCoins += reward;
          this.bumpCombo();
          soundEngine.playZombieDefeat();
          this.spawnBurst(obs.lane * LANE_WIDTH, 1.2, obs.z, 0x4ade80, 16);
          this.callbacks.onToast(`⚔ ЗОМБИ! +${reward} 🪙`, '#4ade80');
        } else {
          const reward = 4;
          this.runCoins += reward;
          this.bumpCombo();
          soundEngine.playCrumble();
          this.spawnBurst(obs.lane * LANE_WIDTH, 0.9, obs.z, 0xffd166, 14);
          this.callbacks.onToast(`💥 ЯЩИК! +${reward} 🪙`, '#ffd166');
        }
      }
    }

    if (hitSomething) {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const { code } = event;

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
      event.preventDefault();
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (!event.repeat) this.togglePause();
      return;
    }

    if (this.state !== 'running') {
      if (!event.repeat && (code === 'Space' || code === 'Enter')) {
        if (this.state === 'paused') this.resume();
        else this.startRun();
      }
      return;
    }

    if (event.repeat) return;

    if (code === 'KeyA' || code === 'ArrowLeft') this.moveLane(-1);
    else if (code === 'KeyD' || code === 'ArrowRight') this.moveLane(1);
    else if (code === 'KeyB' || code === 'KeyQ') this.activateSkateboard();
    else if (code === 'Space') {
      const now = performance.now();
      if (now - this.lastSpacePressMs < 290 && this.powerUpTimers.skateboard <= 0) {
        this.activateSkateboard();
        this.lastSpacePressMs = 0;
      } else {
        this.lastSpacePressMs = now;
        this.triggerJump();
      }
    } else if (code === 'KeyW' || code === 'ArrowUp') this.triggerJump();
    else if (code === 'KeyS' || code === 'ArrowDown') this.triggerRoll();
    else if (
      code === 'KeyF' ||
      code === 'KeyE' ||
      code === 'KeyX' ||
      code === 'ShiftLeft' ||
      code === 'ShiftRight'
    ) {
      this.triggerSlash();
    } else if (code === 'KeyR') {
      this.startRun();
    }
  }

  private handlePointerDown(event: PointerEvent): void {
    if (this.state !== 'running') return;
    this.pointerStart = { x: event.clientX, y: event.clientY, time: performance.now() };
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.pointerStart || this.state !== 'running') return;
    const dx = event.clientX - this.pointerStart.x;
    const dy = event.clientY - this.pointerStart.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    this.pointerStart = null;

    if (absX < 24 && absY < 24) {
      this.triggerSlash();
      return;
    }
    if (absX > absY) {
      this.moveLane(dx > 0 ? 1 : -1);
    } else if (dy < 0) {
      this.triggerJump();
    } else {
      this.triggerRoll();
    }
  }

  private handleResize(): void {
    const width = Math.max(320, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private ensureAheadPatterns(): void {
    while (this.nextSpawnZ > -165) {
      // Stop spawning dense obstacles right on top of the race finish arch
      const worldAhead = this.distance - this.nextSpawnZ;
      if (this.mode === 'race' && worldAhead > RACE_FINISH_DISTANCE - 26) {
        this.nextSpawnZ -= 60;
        break;
      }

      const section = pickNextPattern(this.distance, this.lastPatternName);
      this.lastPatternName = section.name;
      const baseZ = this.nextSpawnZ;

      for (const obs of section.obstacles) {
        const length =
          obs.length ??
          (obs.kind === 'ramp'
            ? RAMP_LENGTH
            : obs.kind === 'train' || obs.kind === 'moving_train'
              ? TRAIN_DEFAULT_LENGTH
              : 1.5);
        const mesh = buildObstacleMesh(obs.kind, length);
        const z = baseZ - obs.zOffset;
        mesh.position.set(obs.lane * LANE_WIDTH, 0, z);
        this.scene.add(mesh);
        this.obstacles.push({
          mesh,
          kind: obs.kind,
          lane: obs.lane,
          z,
          length,
          resolved: false,
        });
      }

      for (const coin of section.coins) {
        const mesh = buildCoinMesh();
        const x = coin.lane * LANE_WIDTH;
        const z = baseZ - coin.zOffset;
        mesh.position.set(x, coin.y, z);
        this.scene.add(mesh);
        this.coins.push({
          mesh,
          lane: coin.lane,
          x,
          y: coin.y,
          z,
          collected: false,
        });
      }

      for (const pu of section.powerUps) {
        const mesh = buildPowerUpMesh(pu.kind);
        const z = baseZ - pu.zOffset;
        mesh.position.set(pu.lane * LANE_WIDTH, pu.y, z);
        this.scene.add(mesh);
        this.powerUps.push({
          mesh,
          kind: pu.kind,
          lane: pu.lane,
          y: pu.y,
          z,
          collected: false,
        });
      }

      this.nextSpawnZ -= section.length + 7;
    }
  }

  private spawnJetpackCoinRibbon(): void {
    let lane: LaneIndex = this.lane;
    for (let i = 0; i < 34; i++) {
      if (i > 0 && i % 9 === 0) {
        const choices: LaneIndex[] = [-1, 0, 1];
        lane = choices[Math.floor(Math.random() * choices.length)];
      }
      const mesh = buildCoinMesh();
      const x = lane * LANE_WIDTH;
      const z = -14 - i * 4.2;
      mesh.position.set(x, 6.4, z);
      this.scene.add(mesh);
      this.coins.push({ mesh, lane, x, y: 6.4, z, collected: false });
    }
  }

  // ---------------- DRAGON BOSS FIGHT (500m, 1000m, 1500m...) ----------------

  private spawnDragonBoss(): void {
    this.dragonLevel += 1;
    this.dragonMaxHp = 4 + this.dragonLevel;
    this.dragonHp = this.dragonMaxHp;
    this.dragonActive = true;
    this.dragonLane = 0;
    this.dragonX = 0;
    this.dragonZ = -65;
    this.dragonAttackCooldown = 1.8;
    this.dragonTelegraphTimer = 0;
    this.dragonTelegraphLane = null;
    this.dragonOrbTimer = 3.0;
    this.dragonHurtFlash = 0;

    if (this.dragonRig) {
      this.scene.remove(this.dragonRig.root);
    }
    this.dragonRig = buildDragonBossMesh();
    this.dragonRig.root.position.set(0, 6.4, this.dragonZ);
    this.scene.add(this.dragonRig.root);

    this.shakeIntensity = 0.6;
    soundEngine.playBurn();
    this.callbacks.onToast(
      `🐉 БОСС ДРАКОН LV.${this.dragonLevel}! ОТБИВАЙ ОГОНЬ (F/КЛИК)!`,
      '#ff6b1a'
    );
    this.emitHud();
  }

  private damageDragon(amount: number, reason: string): void {
    if (!this.dragonActive || !this.dragonRig) return;
    this.dragonHp = Math.max(0, this.dragonHp - amount);
    this.dragonHurtFlash = 0.45;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
    this.spawnBurst(this.dragonX, 5.8, this.dragonZ + 2, 0xffd166, 22);
    soundEngine.playCrit();

    if (this.dragonHp <= 0) {
      this.defeatDragonBoss();
    } else {
      this.callbacks.onToast(`${reason} (-${amount} HP)`, '#ffd166');
    }
    this.emitHud();
  }

  private defeatDragonBoss(): void {
    if (!this.dragonActive) return;
    this.dragonActive = false;
    this.dragonTelegraphLane = null;
    this.dragonsDefeated += 1;
    this.nextDragonDistance = this.distance + DRAGON_INTERVAL_DISTANCE;

    const reward = 50 + (this.dragonLevel - 1) * 25;
    this.runCoins += reward;
    this.lavaGap = MAX_LAVA_GAP;

    if (this.dragonRig) {
      this.spawnBurst(this.dragonX, 6.0, this.dragonZ, 0xffd166, 36);
      this.spawnBurst(this.dragonX, 6.0, this.dragonZ, 0xff5a12, 28);
      this.scene.remove(this.dragonRig.root);
      this.dragonRig = null;
    }

    // Clear active fireballs & plasma orbs
    this.fireballs.forEach((f) => this.scene.remove(f.mesh));
    this.fireballs = [];
    this.plasmaOrbs.forEach((o) => this.scene.remove(o.mesh));
    this.plasmaOrbs = [];

    // Drop a victory coin shower down the center lane!
    for (let i = 0; i < 12; i++) {
      const mesh = buildCoinMesh();
      const x = this.lane * LANE_WIDTH;
      const z = -14 - i * 2.8;
      mesh.position.set(x, 1.15, z);
      this.scene.add(mesh);
      this.coins.push({ mesh, lane: this.lane, x, y: 1.15, z, collected: false });
    }

    soundEngine.playWin();
    this.shakeIntensity = 0.7;
    this.callbacks.onToast(`🏆 ДРАКОН ПОБЕЖДЁН! +${reward} 🪙`, '#4ade80');
  }

  private updateDragonBoss(dt: number, stepDist: number): void {
    if (this.mode === 'endless' && !this.dragonActive && this.distance >= this.nextDragonDistance) {
      this.spawnDragonBoss();
    }

    if (this.dragonActive && this.dragonRig) {
      // Smoothly swoop into hovering distance z = -23
      this.dragonZ += (-23 - this.dragonZ) * Math.min(1, dt * 3.0);
      const targetX = this.dragonLane * LANE_WIDTH;
      this.dragonX += (targetX - this.dragonX) * Math.min(1, dt * 4.5);

      const hoverY = 5.6 + Math.sin(this.animTime * 3.4) * 0.65;
      this.dragonRig.root.position.set(this.dragonX, hoverY, this.dragonZ);

      // Flap giant wings + wave tail
      const flap = Math.sin(this.animTime * 8.5) * 0.55;
      this.dragonRig.leftWing.rotation.z = flap;
      this.dragonRig.rightWing.rotation.z = -flap;
      this.dragonRig.tailSegments.forEach((seg, idx) => {
        seg.position.x = Math.sin(this.animTime * 5 - idx * 0.6) * (0.25 + idx * 0.14);
      });

      if (this.dragonHurtFlash > 0) {
        this.dragonHurtFlash = Math.max(0, this.dragonHurtFlash - dt);
        this.dragonRig.body.visible = Math.floor(this.animTime * 24) % 2 === 0;
      } else {
        this.dragonRig.body.visible = true;
      }

      // Telegraph & shoot fireballs
      if (this.dragonTelegraphTimer > 0) {
        this.dragonTelegraphTimer -= dt;
        this.dragonRig.jaw.rotation.x = 0.45;
        this.dragonRig.mouthGlow.visible = true;
        this.dragonRig.mouthGlow.scale.setScalar(0.8 + Math.sin(this.animTime * 30) * 0.25);

        if (this.dragonTelegraphTimer <= 0 && this.dragonTelegraphLane !== null) {
          this.fireDragonFireball(this.dragonTelegraphLane);
          this.dragonTelegraphLane = null;
          this.dragonRig.jaw.rotation.x = 0;
          this.dragonRig.mouthGlow.visible = false;
          this.dragonAttackCooldown = Math.max(1.35, 2.35 - this.dragonLevel * 0.15);
        }
      } else {
        this.dragonAttackCooldown -= dt;
        if (this.dragonAttackCooldown <= 0) {
          // Aim at player's lane most of the time!
          const choices: LaneIndex[] = [-1, 0, 1];
          const aimLane = Math.random() < 0.72 ? this.lane : choices[Math.floor(Math.random() * 3)];
          this.dragonLane = aimLane;
          this.dragonTelegraphLane = aimLane;
          this.dragonTelegraphTimer = 0.75;
          soundEngine.playBurn();
        }
      }

      // Spawn glowing blue plasma orbs on tracks so player can also blast the Dragon by collecting them!
      this.dragonOrbTimer -= dt;
      if (this.dragonOrbTimer <= 0) {
        this.dragonOrbTimer = 3.6;
        const choices: LaneIndex[] = [-1, 0, 1];
        const orbLane = choices[Math.floor(Math.random() * 3)];
        const orbMesh = buildPlasmaOrbMesh();
        orbMesh.position.set(orbLane * LANE_WIDTH, 1.35, -72);
        this.scene.add(orbMesh);
        this.plasmaOrbs.push({
          mesh: orbMesh,
          lane: orbLane,
          y: 1.35,
          z: -72,
          collected: false,
        });
      }
    }

    // Update Fireballs (incoming & deflected!)
    for (const fb of this.fireballs) {
      if (fb.resolved) continue;
      fb.mesh.rotation.x += dt * 7;
      fb.mesh.rotation.y += dt * 5;

      if (fb.reflected) {
        fb.z -= fb.speed * dt;
        fb.x += (this.dragonX - fb.x) * Math.min(1, dt * 8);
        fb.y += (5.8 - fb.y) * Math.min(1, dt * 6);
        fb.mesh.position.set(fb.x, fb.y, fb.z);

        if (this.dragonActive && fb.z <= this.dragonZ + 3.0) {
          fb.resolved = true;
          this.scene.remove(fb.mesh);
          this.damageDragon(1, '💥 ПОПАЛ В ДРАКОНА!');
        } else if (fb.z < -85) {
          fb.resolved = true;
          this.scene.remove(fb.mesh);
        }
      } else {
        fb.z += fb.speed * dt;
        fb.y += (1.15 - fb.y) * Math.min(1, dt * 3.8);
        fb.mesh.position.set(fb.x, fb.y, fb.z);

        // Hit check against player (can jump over, dodge lane, or slash to deflect!)
        if (Math.abs(fb.z) < 1.1 && Math.abs(fb.x - this.playerX) < 1.15 && this.playerY < 1.55) {
          fb.resolved = true;
          this.scene.remove(fb.mesh);
          this.handleHazardImpact(null, false, '🔥 ОГНЕННЫЙ ШАР!');
        }
      }
    }
    this.fireballs = this.fireballs.filter((fb) => {
      if (fb.resolved || fb.z > 14) {
        this.scene.remove(fb.mesh);
        return false;
      }
      return true;
    });

    // Update Plasma Orbs
    for (const orb of this.plasmaOrbs) {
      if (orb.collected) continue;
      orb.z += stepDist;
      orb.mesh.rotation.y += dt * 4;
      orb.mesh.position.set(
        orb.lane * LANE_WIDTH,
        orb.y + Math.sin(this.animTime * 6 + orb.z) * 0.2,
        orb.z
      );

      if (
        Math.abs(orb.z) < 1.4 &&
        Math.abs(orb.lane * LANE_WIDTH - this.playerX) < 1.35 &&
        Math.abs(orb.y - (this.playerY + 1.0)) < 1.65
      ) {
        orb.collected = true;
        this.scene.remove(orb.mesh);
        // Launch a reflected plasma blast straight at the Dragon!
        const blast = buildFireballMesh();
        const shell = blast.getObjectByName('fireballShell') as THREE.Mesh | undefined;
        if (shell) {
          const mat = shell.material as THREE.MeshStandardMaterial;
          mat.color.setHex(0x38bdf8);
          mat.emissive.setHex(0x0ea5e9);
        }
        blast.position.set(this.playerX, this.playerY + 1.4, -1);
        this.scene.add(blast);
        this.fireballs.push({
          mesh: blast,
          lane: this.lane,
          x: this.playerX,
          y: this.playerY + 1.4,
          z: -1,
          reflected: true,
          speed: 62,
          resolved: false,
        });
        soundEngine.playPowerUp('shield');
        this.callbacks.onToast('⚡ ПЛАЗМЕННЫЙ ЗАЛП В ДРАКОНА!', '#38bdf8');
      }
    }
    this.plasmaOrbs = this.plasmaOrbs.filter((o) => {
      if (o.collected || o.z > 14) {
        this.scene.remove(o.mesh);
        return false;
      }
      return true;
    });
  }

  private fireDragonFireball(lane: LaneIndex): void {
    const mesh = buildFireballMesh();
    const x = lane * LANE_WIDTH;
    const z = this.dragonZ + 4.0;
    mesh.position.set(x, 4.6, z);
    this.scene.add(mesh);
    this.fireballs.push({
      mesh,
      lane,
      x,
      y: 4.6,
      z,
      reflected: false,
      speed: this.speed * 1.15 + 11,
      resolved: false,
    });
  }

  // ---------------- RACE MODE WITH 3D BOTS ----------------

  private updateRace(dt: number): void {
    if (this.mode !== 'race' || this.raceFinished) return;
    this.raceElapsedMs += dt * 1000;

    if (this.finishArch) {
      this.finishArch.position.z = -(RACE_FINISH_DISTANCE - this.distance);
    }

    const lanes: LaneIndex[] = [-1, 0, 1];
    for (let i = 0; i < this.raceBots.length; i++) {
      const bot = this.raceBots[i];
      // Smart rubber-banding so bots stay excitingly close and competitive!
      const gapToPlayer = this.distance - bot.distance;
      const rubber = Math.max(-3.8, Math.min(4.8, gapToPlayer * 0.12));
      const botSpeed = Math.min(MAX_SPEED * 0.96, bot.baseSpeed + bot.distance * 0.014 + rubber);
      bot.distance += botSpeed * dt;

      const relZ = -(bot.distance - this.distance);

      // Bot obstacle dodging & jumping
      bot.decisionTimer -= dt;
      if (bot.decisionTimer <= 0) {
        bot.decisionTimer = 0.22;
        const threatAhead = this.obstacles.find(
          (obs) =>
            !obs.resolved &&
            obs.lane === bot.lane &&
            obs.z <= relZ + 2 &&
            obs.z >= relZ - 14
        );
        if (threatAhead) {
          if (threatAhead.kind === 'barrier' && bot.y <= 0.05) {
            bot.vy = 13.5;
          } else {
            const safeLanes = lanes.filter(
              (l) =>
                l !== bot.lane &&
                !this.obstacles.some(
                  (o) => !o.resolved && o.lane === l && o.z <= relZ + 3 && o.z >= relZ - 14
                )
            );
            if (safeLanes.length > 0) {
              bot.lane = safeLanes[Math.floor(Math.random() * safeLanes.length)];
            } else if (bot.y <= 0.05) {
              bot.vy = 13.5;
            }
          }
        }
      }

      bot.x += (bot.lane * LANE_WIDTH - bot.x) * Math.min(1, dt * 10);
      bot.vy -= 38 * dt;
      bot.y = Math.max(0, bot.y + bot.vy * dt);
      if (bot.y === 0) bot.vy = 0;

      // Animate bot 3D rig
      bot.rig.root.position.set(bot.x, bot.y, relZ);
      const stride = this.animTime * 13 + i * 2.1;
      bot.rig.leftLeg.rotation.x = Math.sin(stride) * 0.9;
      bot.rig.rightLeg.rotation.x = -Math.sin(stride) * 0.9;
      bot.rig.leftArm.rotation.x = -Math.sin(stride) * 0.75;
      bot.rig.rightArm.rotation.x = Math.sin(stride) * 0.75;
      bot.rig.torso.position.y = 1.18 + Math.abs(Math.sin(stride)) * 0.08;
      bot.label.position.set(bot.x, bot.y + 2.85, relZ);

      // Hide bots that fall far behind camera
      const visible = relZ < 10 && relZ > -145;
      bot.rig.root.visible = visible;
      bot.label.visible = visible;

      if (bot.distance >= RACE_FINISH_DISTANCE && !bot.finished) {
        bot.finished = true;
      }
    }

    // Compute live placement (1..4)
    const aheadCount = this.raceBots.filter((b) => b.distance > this.distance).length;
    this.racePlacement = aheadCount + 1;

    // Did player cross the finish line?
    if (this.distance >= RACE_FINISH_DISTANCE) {
      this.finishRace();
    }
  }

  private finishRace(): void {
    if (this.raceFinished) return;
    this.raceFinished = true;
    this.raceWon = this.racePlacement === 1;
    this.state = 'gameover';
    soundEngine.stopMusic();

    const placementRewards = [60, 30, 15, 5];
    const bonus = placementRewards[Math.min(3, this.racePlacement - 1)] ?? 5;
    this.runCoins += bonus;

    if (!this.coinsBanked && this.runCoins > 0) {
      this.coinsBanked = true;
      addCoins(this.runCoins);
    }

    if (this.raceWon) {
      soundEngine.playWin();
      this.spawnBurst(this.playerX, this.playerY + 2.5, -2, 0xffd166, 30);
      this.spawnBurst(this.playerX, this.playerY + 2.5, -2, 0x38bdf8, 25);
    } else {
      soundEngine.playLootChest();
    }

    const { rank } = recordRunnerScore({
      mode: 'race',
      distance: RACE_FINISH_DISTANCE,
      timeMs: this.raceElapsedMs,
      coins: this.runCoins,
      dragons: this.dragonsDefeated,
      placement: this.racePlacement,
      name: getRunnerPlayerName(),
    });
    this.isNewRecord = rank === 1 && this.raceWon;
    this.callbacks.onScoreRecorded?.();
    this.emitHud();
  }

  // ---------------- IMPACT & POWERUPS ----------------

  private applyBiomeTheme(theme: RunnerBiomeTheme, announce: boolean): void {
    this.currentBiome = theme;
    this.scene.background = new THREE.Color(theme.skyTop);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(theme.fogColor);
    }
    this.hemiLight.color.setHex(theme.ambientColor);

    for (const chunk of this.chunks) {
      const roadMat = chunk.visuals.roadMesh.material as THREE.MeshStandardMaterial;
      roadMat.color.setHex(theme.roadColor);
      roadMat.color.offsetHSL(0, 0, ((chunk.visuals.variant % 3) - 1) * 0.03);
      chunk.visuals.railStrips.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.setHex(theme.railGlow);
        mat.emissive.setHex(theme.railGlow);
      });
      chunk.visuals.lavaSideMeshes.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.setHex(theme.lavaColor);
        mat.emissive.setHex(theme.lavaColor);
      });
      chunk.visuals.decoMeshes.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.setHex(theme.accentColor);
        mat.emissive.setHex(theme.accentColor);
      });
    }

    if (announce) {
      this.callbacks.onToast(`🌋 ${theme.nameRu}!`, '#67e8f9');
    }
  }

  private bumpCombo(): void {
    this.combo = Math.min(5, this.combo + 1);
    this.comboTimer = 3.2;
  }

  private spawnBurst(x: number, y: number, z: number, color: number, count: number): void {
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sharedParticleGeo, mat);
      mesh.position.set(x, y, z);
      const scale = 0.65 + Math.random() * 0.9;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 9,
        vy: 2 + Math.random() * 7.5,
        vz: (Math.random() - 0.5) * 9,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.75,
      });
    }
  }

  /** Skin-coloured ground trail; reuses shared geometry + one cached material. */
  private spawnTrailParticle(x: number, y: number, z: number): void {
    if (!this.trailMat) return;
    const mesh = new THREE.Mesh(this.sharedParticleGeo, this.trailMat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.5);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 1.2,
      vy: 0.6 + Math.random() * 0.8,
      vz: 2.2,
      life: 0.4,
      maxLife: 0.4,
    });
  }

  private explodeSkateboard(): void {
    this.powerUpTimers.skateboard = 0;
    this.invulnTimer = 1.45;
    this.shakeIntensity = 0.75;
    soundEngine.playShieldBreak();
    this.spawnBurst(this.playerX, this.playerY + 0.8, -1, 0xfacc15, 26);
    this.spawnBurst(this.playerX, this.playerY + 0.8, -1, 0x38bdf8, 22);

    // Clear ALL nearby obstacles on all 3 lanes like Subway Surfers hoverboard crash!
    for (const obs of this.obstacles) {
      if (obs.resolved) continue;
      if (obs.z >= -24 && obs.z - obs.length <= 6) {
        obs.resolved = true;
        this.scene.remove(obs.mesh);
        this.spawnBurst(obs.lane * LANE_WIDTH, 1.5, obs.z, 0xff8a00, 10);
      }
    }
    this.callbacks.onToast('🛹 ВЗРЫВ СКЕЙТА! ПУТЬ СВОБОДЕН!', '#facc15');
  }

  private handleHazardImpact(
    obs: ActiveObstacle | null,
    isSideBump: boolean,
    customLabel?: string
  ): void {
    if (this.invulnTimer > 0 || this.powerUpTimers.jetpack > 0) return;

    // 1. Hover-Skateboard saves you with a shockwave explosion!
    if (this.powerUpTimers.skateboard > 0) {
      if (obs) {
        obs.resolved = true;
        this.scene.remove(obs.mesh);
      }
      this.explodeSkateboard();
      return;
    }

    if (isSideBump) {
      this.lane = this.prevLane;
      this.invulnTimer = 0.55;
      this.shakeIntensity = 0.45;
      this.fovKick = Math.max(this.fovKick, 3);
      this.lavaGap -= 11;
      this.combo = 1;
      soundEngine.playHurt();
      this.spawnBurst(this.playerX, this.playerY + 1, 0, 0xfb923c, 12);
      this.callbacks.onToast('⚠ ОЙ! ЛАВА БЛИЖЕ!', '#fb923c');
      if (this.lavaGap <= 0) this.triggerGameOver();
      return;
    }

    // 2. Energy Shield absorbs hit
    if (this.powerUpTimers.shield > 0) {
      this.powerUpTimers.shield = 0;
      if (obs) {
        obs.resolved = true;
        this.scene.remove(obs.mesh);
      }
      this.invulnTimer = 1.1;
      this.shakeIntensity = 0.55;
      this.fovKick = Math.max(this.fovKick, 4);
      soundEngine.playShieldBreak();
      this.spawnBurst(this.playerX, this.playerY + 1.2, -1, 0x38bdf8, 22);
      this.callbacks.onToast('🛡 ЩИТ СПАС!', '#38bdf8');
      return;
    }

    // 3. Shop Armor absorbs hit
    if (this.armorCharges > 0) {
      this.armorCharges -= 1;
      if (obs) {
        obs.resolved = true;
        this.scene.remove(obs.mesh);
      }
      this.invulnTimer = 1.1;
      this.shakeIntensity = 0.52;
      this.fovKick = Math.max(this.fovKick, 4);
      this.lavaGap = Math.max(5, this.lavaGap - 6);
      soundEngine.playArmorHit(this.armorTier);
      this.spawnBurst(this.playerX, this.playerY + 1.2, -1, 0xc084fc, 20);
      this.callbacks.onToast(`🛡 БРОНЯ ЗАЩИТИЛА! (${this.armorCharges})`, '#c084fc');
      return;
    }

    // 4. Unprotected hit: lava surges behind you; second hit = caught!
    if (obs) {
      obs.resolved = true;
      this.scene.remove(obs.mesh);
    }
    this.combo = 1;
    this.shakeIntensity = 0.72;
    this.fovKick = Math.max(this.fovKick, 6);
    soundEngine.playHurt();
    this.spawnBurst(this.playerX, this.playerY + 1, 0, 0xff5a12, 24);

    if (this.lavaGap > 14) {
      this.lavaGap = 5.5;
      this.invulnTimer = 1.25;
      this.speed = Math.max(BASE_SPEED, this.speed * 0.78);
      this.callbacks.onToast(customLabel ?? '🔥 ЛАВА ЗА СПИНОЙ! БЕГИ!', '#ef4444');
    } else {
      this.lavaGap = 0;
      this.triggerGameOver();
    }
  }

  private triggerGameOver(): void {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    soundEngine.stopMusic();
    soundEngine.playBurn();
    soundEngine.playLose();

    const distFloor = Math.floor(this.distance);
    if (this.mode === 'endless' && distFloor > this.bestDistance) {
      this.bestDistance = distFloor;
      this.isNewRecord = true;
      this.saveBest(this.bestDistance);
    }

    if (!this.coinsBanked && this.runCoins > 0) {
      this.coinsBanked = true;
      addCoins(this.runCoins);
    }

    if (this.mode === 'endless') {
      recordRunnerScore({
        mode: 'endless',
        distance: distFloor,
        timeMs: 0,
        coins: this.runCoins,
        dragons: this.dragonsDefeated,
        name: getRunnerPlayerName(),
      });
      this.callbacks.onScoreRecorded?.();
    }

    this.emitHud();
  }

  private activatePowerUp(kind: RunnerPowerUpKind): void {
    if (kind === 'skateboard') {
      if (this.powerUpTimers.skateboard > 0) {
        this.skateboardsLeft = Math.min(9, this.skateboardsLeft + 1);
        this.callbacks.onToast('🛹 +1 СКЕЙТ В ЗАПАС!', '#facc15');
      } else {
        this.powerUpTimers.skateboard = POWERUP_DURATIONS.skateboard;
        this.callbacks.onToast('🛹 ХОВЕР-СКЕЙТ ПОДОБРАН!', '#facc15');
      }
      soundEngine.playPowerUp('shield');
      return;
    }

    const duration = POWERUP_DURATIONS[kind];
    this.powerUpTimers[kind] = duration;

    if (kind === 'magnet') {
      soundEngine.playPowerUp('magnet');
      this.callbacks.onToast('🧲 МАГНИТ МОНЕТ!', '#f43f5e');
    } else if (kind === 'shield') {
      soundEngine.playPowerUp('shield');
      this.callbacks.onToast('🛡 ЭНЕРГОЩИТ!', '#38bdf8');
    } else if (kind === 'jetpack') {
      soundEngine.playPortal();
      this.isGrounded = false;
      this.rollTimer = 0;
      this.lavaGap = Math.min(MAX_LAVA_GAP, this.lavaGap + 12);
      this.spawnJetpackCoinRibbon();
      this.callbacks.onToast('🚀 ОГНЕННЫЙ ДЖЕТПАК!', '#ff8a00');
    } else if (kind === 'boots') {
      soundEngine.playBounce();
      this.callbacks.onToast('👟 СУПЕР-ПРЫЖОК!', '#4ade80');
    } else {
      soundEngine.playPowerUp('freeze');
      this.lavaGap = MAX_LAVA_GAP;
      this.callbacks.onToast('❄️ ЛАВА ЗАМОРОЖЕНА!', '#67e8f9');
    }
  }

  private updateRunning(dt: number): void {
    const dtMs = dt * 1000;

    // Powerup timers
    const prevJetpack = this.powerUpTimers.jetpack;
    (Object.keys(this.powerUpTimers) as RunnerPowerUpKind[]).forEach((key) => {
      if (this.powerUpTimers[key] > 0) {
        this.powerUpTimers[key] = Math.max(0, this.powerUpTimers[key] - dtMs);
      }
    });
    if (prevJetpack > 0 && this.powerUpTimers.jetpack === 0) {
      this.invulnTimer = Math.max(this.invulnTimer, 1.3);
    }

    const jetpackActive = this.powerUpTimers.jetpack > 0;
    const skateActive = this.powerUpTimers.skateboard > 0;
    const speedMult = (jetpackActive ? 1.38 : 1) * (skateActive ? 1.12 : 1);
    const targetSpeed = Math.min(MAX_SPEED, BASE_SPEED + this.distance * 0.017) * speedMult;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 3.5);

    const stepDist = this.speed * dt;
    this.distance += stepDist;
    this.nextSpawnZ += stepDist;

    // Biome transitions
    const expectedBiome = getBiomeForDistance(this.distance);
    if (expectedBiome.id !== this.currentBiome.id) {
      this.applyBiomeTheme(expectedBiome, true);
    }

    // Track chunks scroll
    for (const chunk of this.chunks) {
      chunk.z += stepDist;
      if (chunk.z > CHUNK_LENGTH + 18) {
        chunk.z -= CHUNK_LENGTH * CHUNK_COUNT;
      }
      chunk.visuals.group.position.z = chunk.z;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
    if (this.laneSwitchTimer > 0) this.laneSwitchTimer = Math.max(0, this.laneSwitchTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.rollTimer > 0) this.rollTimer = Math.max(0, this.rollTimer - dt);
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.shakeIntensity > 0) this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.8);
    if (this.kickflipTimer > 0) this.kickflipTimer = Math.max(0, this.kickflipTimer - dt);

    // Smooth lane switching
    const targetX = this.lane * LANE_WIDTH;
    this.playerX += (targetX - this.playerX) * Math.min(1, dt * 16);

    // Move obstacles & compute runnable surface height
    let surfaceY = 0;
    for (const obs of this.obstacles) {
      const obsSpeed = obs.kind === 'moving_train' ? this.speed * 1.48 : this.speed;
      obs.z += obsSpeed * dt;
      obs.mesh.position.z = obs.z;

      if (obs.kind === 'zombie') {
        obs.mesh.rotation.z = Math.sin(this.animTime * 9 + obs.z) * 0.1;
      }

      if (obs.resolved) continue;

      const obsX = obs.lane * LANE_WIDTH;
      const sameLaneX = Math.abs(this.playerX - obsX) < 1.2;

      if (sameLaneX && obs.kind === 'ramp') {
        if (obs.z >= -0.4 && obs.z - obs.length <= 0.4) {
          const progress = Math.max(0, Math.min(1, obs.z / obs.length));
          const rampY = progress * TRAIN_HEIGHT;
          if (this.playerY <= rampY + 0.85) {
            surfaceY = Math.max(surfaceY, rampY);
          }
        }
      }

      if (sameLaneX && (obs.kind === 'train' || obs.kind === 'moving_train')) {
        if (obs.z >= -0.35 && obs.z - obs.length <= 0.35) {
          if (this.playerY >= TRAIN_HEIGHT - 0.55) {
            surfaceY = Math.max(surfaceY, TRAIN_HEIGHT);
          }
        }
      }
    }

    // Vertical physics
    if (jetpackActive) {
      this.playerY += (6.2 - this.playerY) * Math.min(1, dt * 6);
      this.vy = 0;
      this.isGrounded = false;
      if (Math.random() < 0.7) {
        this.spawnBurst(this.playerX, this.playerY + 0.5, 0.4, 0xffb703, 1);
      }
    } else {
      if (this.jumpBufferTimer > 0 && this.isGrounded) {
        const superBoots = this.powerUpTimers.boots > 0;
        this.vy = superBoots ? 19.2 : 14.8;
        this.isGrounded = false;
        this.jumpBufferTimer = 0;
        this.rollTimer = 0;
        if (skateActive) this.kickflipTimer = 0.48;
        if (superBoots) soundEngine.playBounce();
        else soundEngine.playJump();
        this.spawnBurst(this.playerX, this.playerY + 0.1, 0, superBoots ? 0x4ade80 : 0xffd166, 6);
      }

      this.vy -= 40 * dt;
      this.playerY += this.vy * dt;

      if (this.playerY <= surfaceY) {
        const wasAirborne = !this.isGrounded && this.vy < -5;
        const fallSpeed = -this.vy;
        this.playerY = surfaceY;
        this.vy = 0;
        this.isGrounded = true;
        if (this.fastDropQueued) {
          this.fastDropQueued = false;
          this.rollTimer = 0.62;
          this.spawnBurst(this.playerX, this.playerY + 0.2, 0, 0x38bdf8, 8);
        }
        if (wasAirborne) {
          soundEngine.playLand();
          const hard = fallSpeed > 16;
          this.spawnBurst(this.playerX, this.playerY + 0.15, 0, 0xd6c2a8, hard ? 14 : 8);
          this.shakeIntensity = Math.max(this.shakeIntensity, hard ? 0.3 : 0.16);
          this.fovKick = Math.max(this.fovKick, hard ? 3.5 : 2);
        }
      } else {
        this.isGrounded = false;
      }

      if (skateActive && this.isGrounded && Math.random() < 0.45) {
        this.spawnBurst(this.playerX, this.playerY + 0.12, 0.9, 0x38bdf8, 1);
      }
    }

    // Obstacle collisions
    if (!jetpackActive) {
      const playerHeight = this.rollTimer > 0 ? 0.85 : 1.9;
      for (const obs of this.obstacles) {
        if (obs.resolved || obs.kind === 'ramp') continue;
        const obsX = obs.lane * LANE_WIDTH;
        const distX = Math.abs(this.playerX - obsX);
        if (distX > 1.15) continue;

        if (obs.kind === 'train' || obs.kind === 'moving_train') {
          if (obs.z >= -0.45 && obs.z - obs.length <= 0.45) {
            if (this.playerY < TRAIN_HEIGHT - 0.55) {
              const sideBump = this.laneSwitchTimer > 0 && distX > 0.52;
              this.handleHazardImpact(obs, sideBump);
            }
          }
        } else if (obs.kind === 'barrier') {
          if (obs.z >= -0.65 && obs.z <= 0.65 && this.playerY < 0.98) {
            this.handleHazardImpact(obs, false);
          }
        } else if (obs.kind === 'arch') {
          if (obs.z >= -0.65 && obs.z <= 0.65) {
            const headY = this.playerY + playerHeight;
            if (headY > 1.38 && this.playerY < 2.95) {
              this.handleHazardImpact(obs, false);
            }
          }
        } else if (obs.kind === 'zombie' || obs.kind === 'crate') {
          if (obs.z >= -0.75 && obs.z <= 0.75) {
            if (this.playerY >= 1.35 && this.vy <= 0 && obs.kind === 'zombie') {
              obs.resolved = true;
              this.scene.remove(obs.mesh);
              this.vy = 11.5;
              this.zombiesSlashed += 1;
              this.runCoins += 3;
              this.bumpCombo();
              soundEngine.playZombieStomp();
              this.spawnBurst(obsX, 1.0, obs.z, 0x4ade80, 14);
              this.callbacks.onToast('👟 БОНК! +3 🪙', '#4ade80');
            } else if (this.playerY < 1.55) {
              this.handleHazardImpact(obs, false);
            }
          }
        }
      }
    }

    // Dragon Boss & Race Mode updates
    this.updateDragonBoss(dt, stepDist);
    this.updateRace(dt);

    // Coins collection
    const magnetActive = this.powerUpTimers.magnet > 0;
    for (const coin of this.coins) {
      if (coin.collected) continue;
      coin.z += stepDist;
      coin.mesh.rotation.y += dt * 4.2;

      if (magnetActive && coin.z > -20 && coin.z < 4) {
        coin.x += (this.playerX - coin.x) * Math.min(1, dt * 13);
        coin.y += (this.playerY + 1.15 - coin.y) * Math.min(1, dt * 13);
        coin.z += (0 - coin.z) * Math.min(1, dt * 10);
      }

      coin.mesh.position.set(
        coin.x,
        coin.y + Math.sin(this.animTime * 5 + coin.z * 0.4) * 0.14,
        coin.z
      );

      const dX = Math.abs(coin.x - this.playerX);
      const dY = Math.abs(coin.y - (this.playerY + 1.0));
      const dZ = Math.abs(coin.z);
      if (dX < 1.15 && dY < 1.45 && dZ < 1.25) {
        coin.collected = true;
        this.scene.remove(coin.mesh);
        this.runCoins += 1;
        soundEngine.playCoin(this.combo);
        this.spawnBurst(coin.x, coin.y, coin.z, 0xffd166, 5);
      }
    }

    // Powerups collection
    for (const pu of this.powerUps) {
      if (pu.collected) continue;
      pu.z += stepDist;
      pu.mesh.rotation.y += dt * 2.6;
      pu.mesh.position.set(
        pu.lane * LANE_WIDTH,
        pu.y + Math.sin(this.animTime * 4 + pu.z) * 0.22,
        pu.z
      );

      const dX = Math.abs(pu.lane * LANE_WIDTH - this.playerX);
      const dY = Math.abs(pu.y - (this.playerY + 1.0));
      if (dX < 1.25 && dY < 1.6 && Math.abs(pu.z) < 1.35) {
        pu.collected = true;
        this.scene.remove(pu.mesh);
        this.activatePowerUp(pu.kind);
        this.spawnBurst(pu.lane * LANE_WIDTH, pu.y, 0, 0x67e8f9, 16);
      }
    }

    // Cleanup & spawn ahead
    this.obstacles = this.obstacles.filter((o) => {
      if (o.z - o.length > 18) {
        this.scene.remove(o.mesh);
        return false;
      }
      return !o.resolved;
    });
    this.coins = this.coins.filter((c) => {
      if (c.collected || c.z > 14) {
        this.scene.remove(c.mesh);
        return false;
      }
      return true;
    });
    this.powerUps = this.powerUps.filter((p) => {
      if (p.collected || p.z > 14) {
        this.scene.remove(p.mesh);
        return false;
      }
      return true;
    });

    this.ensureAheadPatterns();

    // Lava distance recovery
    const freezeActive = this.powerUpTimers.freeze > 0;
    this.lavaGap = Math.min(MAX_LAVA_GAP, this.lavaGap + dt * (freezeActive ? 3.5 : 1.35));
    soundEngine.setDangerLevel(Math.max(0, 1 - this.lavaGap / MAX_LAVA_GAP));
  }

  private updateParticles(dt: number): void {
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        return false;
      }
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      p.mesh.scale.setScalar(Math.max(0.05, p.life / p.maxLife));
      return true;
    });
  }

  private updateHeroAndCamera(dt: number): void {
    const running = this.state === 'running';
    const jetpack = this.powerUpTimers.jetpack > 0;
    const skate = this.powerUpTimers.skateboard > 0;
    const rolling = this.rollTimer > 0;

    this.hero.root.position.set(this.playerX, this.playerY, 0);
    this.hero.bodyTilt.visible =
      this.invulnTimer <= 0 || Math.floor(this.animTime * 18) % 2 === 0;

    const shadow = this.hero.root.getObjectByName('heroShadow');
    if (shadow) {
      shadow.position.y = Math.max(0.04 - this.playerY, -this.playerY + 0.04);
      const s = Math.max(0.3, 1 - this.playerY * 0.1);
      shadow.scale.set(s, s, 1);
    }

    const stride = this.animTime * (running ? 14 : 3.2);
    const targetLaneX = this.lane * LANE_WIDTH;
    const leanZ = Math.max(-0.34, Math.min(0.34, (this.playerX - targetLaneX) * 0.14));

    if (rolling) {
      this.hero.bodyTilt.scale.set(1.08, 0.48, 1.08);
      this.hero.bodyTilt.rotation.set(-this.animTime * 12, 0, leanZ);
      this.hero.bodyTilt.position.y = 0.55;
    } else {
      this.hero.bodyTilt.scale.set(1, 1, 1);
      this.hero.bodyTilt.position.y = skate ? 0.22 : 0;
      const skateYaw = skate ? 0.45 : 0;
      this.hero.bodyTilt.rotation.set(jetpack ? -0.35 : running ? -0.1 : 0, skateYaw, leanZ);
    }

    // Skateboard visibility & kickflip!
    this.hero.skateboardGroup.visible = skate && !rolling && !jetpack;
    if (this.hero.skateboardGroup.visible) {
      this.hero.skateboardGroup.rotation.y = -0.45;
      this.hero.skateboardGroup.rotation.z =
        this.kickflipTimer > 0 ? (1 - this.kickflipTimer / 0.48) * Math.PI * 2 : 0;
      this.hero.skateboardFlames.forEach((f, idx) => {
        f.scale.y = 0.8 + Math.sin(this.animTime * 36 + idx) * 0.32;
      });
    }

    if (skate && !rolling) {
      // Surfer / skater riding stance
      this.hero.leftLeg.rotation.x = -0.25;
      this.hero.rightLeg.rotation.x = 0.25;
      this.hero.leftArm.rotation.x = 0.2;
      this.hero.leftArm.rotation.z = 0.45;
      this.hero.rightArm.rotation.x = -0.2;
      this.hero.torso.position.y = 1.16 + Math.sin(this.animTime * 10) * 0.04;
    } else if (running && this.isGrounded && !rolling) {
      this.hero.leftArm.rotation.z = 0;
      this.hero.leftLeg.rotation.x = Math.sin(stride) * 0.95;
      this.hero.rightLeg.rotation.x = -Math.sin(stride) * 0.95;
      this.hero.leftArm.rotation.x = -Math.sin(stride) * 0.8;
      this.hero.rightArm.rotation.x = Math.sin(stride) * 0.7;
      this.hero.torso.position.y = 1.18 + Math.abs(Math.sin(stride)) * 0.09;
    } else if (!this.isGrounded && !rolling) {
      this.hero.leftArm.rotation.z = 0;
      this.hero.leftLeg.rotation.x = 0.55;
      this.hero.rightLeg.rotation.x = -0.4;
      this.hero.leftArm.rotation.x = -0.7;
      this.hero.rightArm.rotation.x = -0.5;
    } else {
      this.hero.leftArm.rotation.z = 0;
      this.hero.leftLeg.rotation.x = 0;
      this.hero.rightLeg.rotation.x = 0;
      this.hero.leftArm.rotation.x = Math.sin(stride) * 0.12;
      this.hero.rightArm.rotation.x = -Math.sin(stride) * 0.12;
      this.hero.torso.position.y = 1.18 + Math.sin(stride) * 0.05;
    }

    // Sword slash animation
    if (this.attackTimer > 0) {
      const p = 1 - this.attackTimer / 0.24;
      this.hero.rightArm.rotation.x = -1.6 + p * 2.5;
      this.hero.rightArm.rotation.z = -0.45;
      this.hero.slashArc.visible = true;
      this.hero.slashArc.rotation.z = Math.PI * (0.2 + p * 0.9);
      (this.hero.slashArc.material as THREE.MeshBasicMaterial).opacity = 1 - p;
    } else {
      this.hero.rightArm.rotation.z = 0;
      this.hero.slashArc.visible = false;
    }

    this.hero.shieldBubble.visible = this.powerUpTimers.shield > 0;
    if (this.hero.shieldBubble.visible) {
      this.hero.shieldBubble.rotation.y += dt * 2.5;
    }
    this.hero.jetpackGroup.visible = jetpack;
    if (jetpack) {
      this.hero.jetpackFlames.forEach((f, idx) => {
        f.scale.y = 0.75 + Math.sin(this.animTime * 35 + idx) * 0.35;
      });
    }
    const bootsOn = this.powerUpTimers.boots > 0;
    this.hero.bootsGlow.forEach((g) => {
      g.visible = bootsOn;
    });
    if (this.hero.wings) {
      this.hero.wings.rotation.x = Math.sin(this.animTime * 8) * 0.15;
    }

    // Skin trail puffs behind the feet (throttled; shared geo/material, no hot-loop allocs).
    if (running && this.isGrounded && !rolling && !jetpack) {
      this.trailEmitAccum += dt;
      if (this.trailEmitAccum >= 0.07) {
        this.trailEmitAccum = 0;
        this.spawnTrailParticle(this.playerX, this.playerY + 0.12, 0.85);
      }
    } else {
      this.trailEmitAccum = 0;
    }

    // Animate chasing 3D lava wave
    const urgency = 1 - Math.max(0, Math.min(1, this.lavaGap / MAX_LAVA_GAP));
    const lavaZ = 8.4 - urgency * 5.6;
    this.lavaWave.group.position.z +=
      (lavaZ - this.lavaWave.group.position.z) * Math.min(1, dt * 6);

    const posAttr = this.lavaWave.waveMesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const bx = this.lavaBasePositions[i * 3];
      const by = this.lavaBasePositions[i * 3 + 1];
      const bz = this.lavaBasePositions[i * 3 + 2];
      const wave = Math.sin(bx * 0.65 + this.animTime * 5.5) * (0.25 + urgency * 0.25);
      posAttr.setXYZ(i, bx, by + wave, bz);
    }
    posAttr.needsUpdate = true;

    const freezeActive = this.powerUpTimers.freeze > 0;
    const lavaMat = this.lavaWave.waveMesh.material as THREE.MeshStandardMaterial;
    lavaMat.color.setHex(freezeActive ? 0x38bdf8 : 0xff6b1a);
    lavaMat.emissive.setHex(freezeActive ? 0x0284c7 : 0xff4500);
    this.lavaLight.color.setHex(freezeActive ? 0x38bdf8 : 0xff5e1a);
    this.lavaLight.position.z = this.lavaWave.group.position.z - 1;
    // Flickering lava glow (scalar writes only; urgency makes danger pulse harder).
    const flicker = Math.sin(this.animTime * 23) * 0.5 + Math.sin(this.animTime * 7.3 + 1.7) * 0.35;
    this.lavaLight.intensity = freezeActive ? 2.4 : 4.2 + flicker * (0.7 + urgency * 0.5);
    lavaMat.emissiveIntensity = freezeActive
      ? 0.9
      : 1.25 + Math.sin(this.animTime * 9.1) * 0.18 + urgency * 0.4;

    // Dynamic Subway Surfers camera
    const shakeX = this.shakeIntensity > 0 ? (Math.random() - 0.5) * this.shakeIntensity : 0;
    const shakeY = this.shakeIntensity > 0 ? (Math.random() - 0.5) * this.shakeIntensity : 0;

    const targetCamX = this.playerX * 0.62 + shakeX;
    const targetCamY = (this.dragonActive ? 5.8 : 5.2) + this.playerY * 0.72 + shakeY;
    const targetCamZ = (jetpack ? 11.4 : this.dragonActive ? 10.4 : 9.4) + (this.speed - BASE_SPEED) * 0.04;

    this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 7);
    this.camera.position.y += (targetCamY - this.camera.position.y) * Math.min(1, dt * 7);
    this.camera.position.z += (targetCamZ - this.camera.position.z) * Math.min(1, dt * 5);

    const targetFov =
      61 + (this.speed - BASE_SPEED) * 0.35 + (jetpack ? 6 : 0) + (skate ? 3 : 0) + this.fovKick;
    if (this.fovKick > 0) this.fovKick = Math.max(0, this.fovKick - dt * 16);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.playerX * 0.38, (this.dragonActive ? 2.6 : 1.85) + this.playerY * 0.68, -18);
    this.heroLight.position.set(this.playerX, this.playerY + 2.8, 1.2);
    // Keep the tight shadow frustum centred on the player lane.
    this.dirLight.position.set(this.playerX + 10, 22, 10);
    this.dirLight.target.position.set(this.playerX, 0, -12);
    this.dirLight.target.updateMatrixWorld();
  }

  private emitHud(): void {
    const activePowerUps: RunnerHudSnapshot['activePowerUps'] = [];
    (Object.keys(this.powerUpTimers) as RunnerPowerUpKind[]).forEach((kind) => {
      if (this.powerUpTimers[kind] > 0) {
        activePowerUps.push({
          kind,
          remainingMs: this.powerUpTimers[kind],
          durationMs: POWERUP_DURATIONS[kind],
        });
      }
    });

    const racers =
      this.mode === 'race'
        ? [
            {
              name: getRunnerPlayerName(),
              progress: Math.min(1, this.distance / RACE_FINISH_DISTANCE),
              isPlayer: true,
              color: '#38bdf8',
            },
            ...this.raceBots.map((b) => ({
              name: b.name,
              progress: Math.min(1, b.distance / RACE_FINISH_DISTANCE),
              isPlayer: false,
              color: b.color,
            })),
          ]
        : [];

    this.callbacks.onHudUpdate({
      mode: this.mode,
      state: this.state,
      distance: Math.floor(this.distance),
      bestDistance: Math.max(this.bestDistance, Math.floor(this.distance)),
      coins: this.runCoins,
      bankCoins: getCoinBank() + (this.coinsBanked ? 0 : this.runCoins),
      combo: this.combo,
      zombiesSlashed: this.zombiesSlashed,
      dragonsDefeated: this.dragonsDefeated,
      speedKmh: Math.round(this.speed * 2.4),
      armorCharges: this.armorCharges,
      maxArmorCharges: this.maxArmorCharges,
      shieldActive: this.powerUpTimers.shield > 0,
      skateboardsLeft: this.skateboardsLeft,
      skateboardActive: this.powerUpTimers.skateboard > 0,
      lavaGap: Math.max(0, Math.floor(this.lavaGap)),
      maxLavaGap: MAX_LAVA_GAP,
      biome: this.currentBiome,
      activePowerUps,
      dragon: {
        active: this.dragonActive,
        hp: this.dragonHp,
        maxHp: this.dragonMaxHp,
        level: this.dragonLevel,
        attackWarningLane: this.dragonTelegraphLane,
      },
      race: {
        active: this.mode === 'race',
        placement: this.racePlacement,
        totalRacers: 1 + this.raceBots.length,
        finishDistance: RACE_FINISH_DISTANCE,
        elapsedMs: this.raceElapsedMs,
        finished: this.raceFinished,
        won: this.raceWon,
        racers,
      },
      isNewRecord: this.isNewRecord,
      skinId: this.skinId,
      armorTier: this.armorTier,
      weaponTier: this.weaponTier,
      soundMuted: soundEngine.isSoundMuted(),
      musicMuted: soundEngine.isMusicMuted(),
    });
  }

  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;

    if (this.state !== 'paused') {
      this.animTime += dt;
    }

    if (this.state === 'running') {
      this.updateRunning(dt);
    }

    this.updateParticles(dt);
    this.updateHeroAndCamera(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.state === 'running' && this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    soundEngine.stopMusic();
    soundEngine.setPaused(false);
    soundEngine.setDangerLevel(0);

    if (!this.coinsBanked && this.runCoins > 0) {
      this.coinsBanked = true;
      addCoins(this.runCoins);
    }

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointerup', this.boundPointerUp);

    this.clearActiveEntities();
    this.trailMat?.dispose();
    this.trailMat = null;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
