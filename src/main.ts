import Phaser from 'phaser';
import { gameConfig } from './game/gameConfig';
import { initHub } from './ui/hub';
import { incrementLaunchCount, setLaunchCountText } from './telemetry/launchCounter';

// Design-system CSS entry (src/ui/styles/index.css, which imports tokens.css
// and every section sheet) is owned by another wave1 agent. Eager glob keeps
// a missing file from breaking the build; once it lands it bundles automatically.
const uiStyles = import.meta.glob(['./ui/styles/index.css'], { eager: true });
void uiStyles;

// Hub first: #ui-root must exist and screens be registered before Phaser boots
// into MenuScene and calls showHub().
initHub();

const game = new Phaser.Game(gameConfig);
(window as unknown as { game: Phaser.Game }).game = game;

incrementLaunchCount()
  .then((count) => {
    setLaunchCountText(count);
  })
  .catch(() => {
    setLaunchCountText(null);
  });
