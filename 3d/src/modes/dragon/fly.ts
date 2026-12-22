import type { Variant } from './variant';
export class Fly implements Variant { async init(): Promise<void> {} start(): void {} fixedUpdate(): void {} update(): void {} debugState(): Record<string, unknown> { return {}; } dispose(): void {} }
