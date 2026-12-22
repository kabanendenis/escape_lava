import type { Variant } from './variant';
export class Finale implements Variant { async init(): Promise<void> {} start(): void {} fixedUpdate(): void {} update(): void {} debugState(): Record<string, unknown> { return {}; } dispose(): void {} }
