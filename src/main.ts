import Phaser from 'phaser';
import { gameConfig } from './game/gameConfig';
import { incrementLaunchCount, setLaunchCountText } from './telemetry/launchCounter';

const game = new Phaser.Game(gameConfig);
(window as unknown as { game: Phaser.Game }).game = game;

incrementLaunchCount()
  .then((count) => {
    setLaunchCountText(count);
  })
  .catch(() => {
    setLaunchCountText(null);
  });
