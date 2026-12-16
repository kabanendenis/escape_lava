import { BG, BG_CSS, BORDER, BORDER_STRONG, INFO, TEXT_CSS } from '../ui/theme';

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 600;

export const TILE_SIZE = 32;
export const FLOOR_HEIGHT = 120;

export const GRID_COLUMNS = Math.floor(GAME_WIDTH / TILE_SIZE);

export const PLAYER = {
  MOVE_SPEED: 235,
  JUMP_VELOCITY: -475,
  AIR_JUMP_VELOCITY: -410,
  AIR_JUMP_HORIZONTAL_BOOST: 290,
  BOUNCE_VELOCITY: -740,
  WALL_SLIDE_SPEED: 115,
  WALL_JUMP_VELOCITY_X: 295,
  WALL_JUMP_VELOCITY_Y: -455,
  GRAVITY: 960,
  COYOTE_TIME_MS: 130,
  JUMP_BUFFER_MS: 130,
  MAX_FALL_SPEED: 640,
  INVINCIBILITY_MS: 1100,
  CLIMB_SPEED: 185,
  CRIT_CHANCE: 0.2,
  CRIT_MULTIPLIER: 2,
  WIDTH: 32,
  HEIGHT: 48,
  MAX_JUMP_HEIGHT: 96,
};

export const POWERUP = {
  MAGNET_DURATION_MS: 8000,
  FREEZE_DURATION_MS: 4000,
  MAGNET_RADIUS: 185,
};

export const WALL_THICKNESS = 16;

export const LAVA = {
  HEIGHT: 64,
  DAMAGE_INTERVAL_MS: 400,
  KNOCKBACK_VELOCITY: -200,
};

export const CAMERA = {
  LERP_X: 0.1,
  LERP_Y: 0.1,
  DEADZONE_WIDTH: 200,
  DEADZONE_HEIGHT: 100,
  LOOK_AHEAD_Y: -100,
};

// Values mirror src/game/ui/theme.ts (source of truth: src/ui/tokens.css).
// COIN keeps its gold: no token equivalent exists.
export const COLORS = {
  BACKGROUND: BG,
  PLATFORM: BORDER_STRONG,
  LADDER: BORDER,
  PORTAL: INFO,
  COIN: 0xffcc33,
  UI_TEXT: TEXT_CSS,
  UI_SHADOW: BG_CSS,
};

export const SCENES = {
  BOOT: 'BootScene',
  MENU: 'MenuScene',
  GAME: 'GameScene',
  RESULT: 'ResultScene',
  SHOP: 'ShopScene',
  EDITOR: 'EditorScene',
  SLOPE: 'SlopeScene',
  LOBBY: 'LobbyScene',
  ARENA: 'ArenaScene',
};
