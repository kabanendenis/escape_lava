import Phaser from 'phaser';
import { ArmorTier, WeaponTier } from '../types';
import { soundEngine } from '../managers';
import { getWeaponTextureKey } from '../config';

const ARMOR_HP: Record<ArmorTier, number> = {
  none: 0,
  paper: 1,
  copper: 1,
  iron: 2,
  mithril: 3,
  obsidian: 4,
};

export class Zombie extends Phaser.Physics.Arcade.Sprite {
  private patrolMinX: number;
  private patrolMaxX: number;
  private speed: number;
  private direction = 1;
  private armorTier: ArmorTier;
  private weaponTier: WeaponTier;
  private maxHp: number;
  private hp: number;
  private helmet: Phaser.GameObjects.Image | null = null;
  private sword: Phaser.GameObjects.Image | null = null;
  private hpBar: Phaser.GameObjects.Graphics;
  private hurtFlashTimer = 0;
  private attackTimer = 0;
  private attackDirection = 1;
  private lastDrawnHp = -1;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    opts: {
      patrolMinX: number;
      patrolMaxX: number;
      speed: number;
      armorTier: ArmorTier;
      weaponTier: WeaponTier;
    }
  ) {
    super(scene, x, y, 'zombie_walk_0');
    this.patrolMinX = opts.patrolMinX;
    this.patrolMaxX = opts.patrolMaxX;
    this.armorTier = opts.armorTier;
    this.weaponTier = opts.weaponTier;
    this.maxHp = 1 + ARMOR_HP[opts.armorTier];
    this.hp = this.maxHp;
    this.speed = opts.speed * (opts.weaponTier !== 'none' ? 1.15 : 1);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(98).play('zombie_walk');
    this.setSize(26, 42);
    this.setOffset(5, 6);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setImmovable(true);
    if (opts.armorTier !== 'none')
      this.helmet = scene.add.image(x, y - 16, `armor_helmet_${opts.armorTier}`).setDepth(99);
    if (opts.weaponTier !== 'none')
      this.sword = scene.add
        .image(x + 16, y + 2, getWeaponTextureKey(opts.weaponTier))
        .setDepth(99)
        .setScale(0.72);
    this.hpBar = scene.add.graphics().setDepth(101);
    this.redrawHpBar();
  }

  update(delta: number): void {
    if (!this.active) return;
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - delta);
      this.direction = this.attackDirection;
      body.setVelocityX(this.direction * this.speed * 1.75);
      if (this.attackTimer === 0) this.play('zombie_walk');
    } else {
      body.setVelocityX(this.direction * this.speed);
    }
    if (this.x <= this.patrolMinX) {
      this.x = this.patrolMinX;
      this.direction = 1;
    }
    if (this.x >= this.patrolMaxX) {
      this.x = this.patrolMaxX;
      this.direction = -1;
    }
    this.setFlipX(this.direction < 0);
    if (this.helmet) this.helmet.setPosition(this.x, this.y - 16).setFlipX(this.flipX);
    if (this.sword)
      this.sword
        .setPosition(this.x + this.direction * 16, this.y + 2)
        .setFlipX(this.direction < 0)
        .setRotation(this.direction * 0.18);
    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - delta);
      this.setTint(0xff6666);
      if (this.hurtFlashTimer === 0) this.clearTint();
    }
    this.hpBar
      .setPosition(this.x - 15, this.y - 30)
      .setVisible(this.maxHp > 1 || this.hp < this.maxHp);
  }

  takeHit(damage: number, knockDir: number): { killed: boolean; armorBroken: boolean } {
    if (!this.active) return { killed: true, armorBroken: false };
    const wasArmored = this.armorTier !== 'none' && this.hp > 1;
    this.hp = Math.max(0, this.hp - damage);
    this.hurtFlashTimer = 150;
    this.x = Phaser.Math.Clamp(this.x + knockDir * 12, this.patrolMinX, this.patrolMaxX);
    this.redrawHpBar();
    let armorBroken = false;
    if (wasArmored && this.hp <= 1 && this.helmet) {
      this.helmet.destroy();
      this.helmet = null;
      armorBroken = true;
    }
    if (this.hp > 0 && this.armorTier !== 'none') soundEngine.playArmorHit(this.armorTier);
    return { killed: this.hp <= 0, armorBroken };
  }

  triggerAttackAnimation(targetX: number): void {
    if (!this.active) return;
    this.attackDirection = targetX < this.x ? -1 : 1;
    this.attackTimer = 280;
    this.setTint(0xff3333);
    this.hurtFlashTimer = Math.max(this.hurtFlashTimer, 80);
    this.play('zombie_attack');
  }

  private redrawHpBar(): void {
    if (this.hp === this.lastDrawnHp) return;
    this.lastDrawnHp = this.hp;
    this.hpBar.clear();
    if (this.maxHp <= 1) return;
    this.hpBar.fillStyle(0x020617, 0.78).fillRoundedRect(0, 0, 30, 5, 2);
    this.hpBar
      .fillStyle(this.hp === this.maxHp ? 0x4ade80 : 0xf97316, 0.95)
      .fillRoundedRect(1, 1, 28 * (this.hp / this.maxHp), 3, 1.5);
  }

  getContactDamage(): number {
    return 1 + (this.weaponTier !== 'none' ? (this.weaponTier === 'obsidian' ? 1 : 0.5) : 0);
  }
  getCoinReward(): number {
    return 2 + (this.armorTier !== 'none' ? 2 : 0) + (this.weaponTier !== 'none' ? 2 : 0);
  }
  getArmorTier(): ArmorTier {
    return this.armorTier;
  }
  getWeaponTier(): WeaponTier {
    return this.weaponTier;
  }

  destroy(fromScene?: boolean): void {
    this.helmet?.destroy();
    this.sword?.destroy();
    this.hpBar?.destroy();
    super.destroy(fromScene);
  }
}
