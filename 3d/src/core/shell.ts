import type { App, Shell } from './app';
export function createShell(app: App): Shell & { begin(): Promise<void> } {
 return { loading: () => ({ progress() {}, async done() {} }), pause() { console.log('[shot] pause'); app.resume(); }, result(o) { console.log('[shot] result', JSON.stringify(o)); }, failed(m, e) { console.error('failed', m, e); }, async menu(k, m) { console.log('[shot] menu', k, m); await new Promise((r) => setTimeout(r, 1200)); }, async begin() { await app.start('hub'); } };
}
