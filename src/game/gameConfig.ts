import Phaser from 'phaser';
import {
  BootScene,
  MenuScene,
  GameScene,
  ResultScene,
  ShopScene,
  EditorScene,
  SlopeScene,
  LobbyScene,
  ArenaScene,
} from './scenes';
import { GAME_WIDTH, GAME_HEIGHT, COLORS } from './config/GameConstants';

export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: COLORS.BACKGROUND,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    min: {
      width: GAME_WIDTH / 2,
      height: GAME_HEIGHT / 2,
    },
    expandParent: true,
    fullscreenTarget: 'game-container',
  },
  input: {
    gamepad: true,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  render: {
    pixelArt: false,
    antialias: true,
    roundPixels: true,
  },
  scene: [
    BootScene,
    MenuScene,
    GameScene,
    ResultScene,
    ShopScene,
    EditorScene,
    SlopeScene,
    LobbyScene,
    ArenaScene,
  ],
};
