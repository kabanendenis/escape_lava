import type { App, Shell } from './app';
export function createShell(app: App): Shell & { begin(): Promise<void> } {
 return { loading: () => ({ progress() {}, async done() {} }), pause() { console.log('[shot] pause'); app.resume(); }, result(o) { console.log('[shot] result', JSON.stringify(o)); }, failed(m, e) { console.error('failed', m, e); }, async begin() { await app.start('lab'); } };
}
