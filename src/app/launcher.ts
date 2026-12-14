import { ModeId, SetupValues } from '../modes/types';

// Launcher contract. Owner: "app-shell" agent implements. Screens call ONLY these functions to start/leave modes.

/** Start a mode with Setup screen values. Hides the hub, records last played, starts the right engine. */
export function launchMode(modeId: ModeId, setup: SetupValues = {}): void {
  void modeId;
  void setup;
}

/** Return from any mode to the hub (Home, or a given screen). Called by Phaser scenes / 2.5D overlay. */
export function returnToHub(screen: 'home' | 'play' | 'records' | 'arsenal' = 'home'): void {
  void screen;
}

/** Re-run the last played mode with the same setup ("Continue" on Home). */
export function continueLast(): boolean {
  return false;
}
