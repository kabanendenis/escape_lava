// Which screen comes when: title, name, loading, pause, results, and the screens the island opens.
import type * as THREE from 'three';
import type { App, Outcome, Shell } from './app';
import { clock, defineStrings, getLang, num } from './i18n';
import type { ModeId, ModeSetup, SkillLevel } from './types';
import { openControls, openPause, openRecords, openResult, type RecordGroup } from '../ui/screens/menus';
import { arenaSetup, cupFor, openSetup, slopeSetup, towerSetup, today, type LevelInfo, type SetupProps } from '../ui/screens/setup';
import { openShop, type ShopRect } from '../ui/screens/shop';
import { openGift, openLoading, openName, openTitle } from '../ui/screens/start';
import type { UiSound } from '../ui/ui';
import type { SfxName } from './audio';

const s = defineStrings({
  ru: {
    hub: 'Остров', tower: 'Башня', slope: 'Склон', arena: 'Арена', flood: 'Потоп', dragon: 'Дракон', lab: 'Мастерская',
    failTitle: 'Что-то пошло не так', failText: 'Этот мир не загрузился. Вернёмся на остров.', giftHint: 'Под ёлкой для тебя что-то лежит', giftCoins: '+100 монет! Хватит на первый скин', imported: 'Монеты и скины из старой игры уже здесь!', level: 'Уровень {n}',
    floodS: 'Копай, строй и не дай лаве победить', f1: 'Испытания', f2: 'Выживание', f2h: 'Лава прибывает волнами. Сколько продержишься?', f3: 'Свободная стройка', f3h: 'Строй что хочешь. Лаву включишь, когда будешь готов.',
    dragonS: 'Победи, приручи и лети', d1: 'Битва с драконом', d1h: 'Искра сторожит гору. Победи её честно, и она станет другом.', d2: 'Полёт', d2h: 'Верхом на Искре через кольца над вулканом.', d3: 'Битва с Магнусом', d3h: 'Лавовый великан проснулся. Садись на дракона!',
    t1: 'Пепельный спуск', t2: 'Ледяной хребет', t3: 'Золотая шахта', daily: 'Забег дня', endless: 'Без конца', track: 'Трасса {n}', cup: 'Чемпионат', m: 'м', best: 'Лучший результат',
  },
  en: {
    hub: 'Island', tower: 'Tower', slope: 'Slope', arena: 'Arena', flood: 'Flood', dragon: 'Dragon', lab: 'Workshop',
    failTitle: 'Something went wrong', failText: 'This world did not load. Back to the island.', giftHint: 'There is something for you under the tree', giftCoins: '+100 coins! Enough for your first skin', imported: 'Your coins and skins from the old game are here!', level: 'Level {n}',
    floodS: 'Dig, build and hold back the lava', f1: 'Challenges', f2: 'Survival', f2h: 'Lava comes in waves. How long can you last?', f3: 'Free building', f3h: 'Build whatever you like. Switch the lava on when you are ready.',
    dragonS: 'Beat it, tame it, fly', d1: 'Fight the dragon', d1h: 'Spark guards the mountain. Win fairly and she becomes a friend.', d2: 'Flight', d2h: 'Ride Spark through the rings above the volcano.', d3: 'Battle with Magnus', d3h: 'The lava giant is awake. Get on the dragon!',
    t1: 'Ash Descent', t2: 'Ice Ridge', t3: 'Gold Mine', daily: 'Run of the day', endless: 'Endless', track: 'Track {n}', cup: 'Championship', m: 'm', best: 'Best result',
  },
});
/** The shop's stage. Written separately; the shop works without it. */
interface Stage { scene: THREE.Scene; camera: THREE.PerspectiveCamera; show(w: { skin: string; decorations: string[]; weapon: string; board: string; armour: number }): void; focus(k: 'skin' | 'decoration' | 'weapon' | 'board' | 'armour'): void; spin(dx: number): void; update(dt: number): void; dispose(): void }
const stages = import.meta.glob<{ Showroom: new (app: Pick<App, 'assets' | 'engine' | 'audio'>) => Stage }>('../game/showroom.ts');

const SOUND: Partial<Record<UiSound, SfxName>> = { move: 'ui_move', ok: 'ui_click', back: 'ui_back', tab: 'ui_move', deny: 'ui_denied', buy: 'ui_buy', equip: 'item_pickup', coin: 'coin', crystal: 'crystal', record: 'win', open: 'ui_click', tick: 'countdown', go: 'go', roll: 'ui_move', toast: 'ui_move', say: 'npc_voice', gift: 'chest' };

/** Record boards are named `<mode>.<what>`: tower.l3, tower.endless, tower.daily, slope.t2, slope.endless, arena.cup, flood.l1, flood.endless, dragon.hunt … */
const format = (board: string, v: number): string => /endless/.test(board) && !/flood/.test(board) ? `${num(v)} ${s('m')}` : /daily|\.l\d|\.t\d|hunt|magnus|fly|flood\.endless/.test(board) ? clock(v) : num(v);

export function createShell(app: App): Shell & { begin(): Promise<void> } {
  const { ui, save } = app, data = save.data;
  ui.onSound = (n) => { const name = SOUND[n]; if (name) app.audio.sfx(name); };
  // A screen that is open keeps key presses to itself, so the sound is woken up here and not through the game's input.
  for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, () => app.audio.unlock(), { capture: true, passive: true });
  ui.onPause = () => app.pause();
  app.input.touch = ui.touch.state;

  const best = (board: string): string | undefined => { const r = data.records[board]?.top[0]; return r ? format(board, r.value) : undefined; };
  /** The next two levels after the last finished one are open too: nobody stays stuck behind one hard jump. */
  const levels = (mode: ModeId, n: number, key: string, name?: (i: number) => string, open = 3): LevelInfo[] => {
    let done = 0; for (let i = 1; i <= n; i++) if (save.stars(mode, i) > 0) done = i;
    return Array.from({ length: n }, (_, k) => { const level = k + 1; return { level, name: name?.(level), stars: save.stars(mode, level), locked: level > done + open, best: best(`${mode}.${key}${level}`) }; });
  };
  function setupFor(mode: ModeId): SetupProps {
    const initial = data.setups[mode];
    if (mode === 'tower') return towerSetup({ levels: levels('tower', 12, 'l'), bestEndless: best('tower.endless'), bestDaily: best(`tower.daily.${today()}`), initial });
    if (mode === 'slope') return slopeSetup({ tracks: levels('slope', 3, 't', (i) => s(`t${i}` as 't1')), bestEndless: best('slope.endless'), initial });
    if (mode === 'arena') return arenaSetup({ initial });
    if (mode === 'flood') return { mode, title: s('flood'), tagline: s('floodS'), initial, variants: [
      { id: 'levels', name: s('f1'), icon: 'flag', levels: levels('flood', 8, 'l'), layout: 'map', options: ['players'] },
      { id: 'endless', name: s('f2'), icon: 'shield', hint: s('f2h'), best: best('flood.endless') ?? '', options: ['difficulty', 'players'] },
      { id: 'free', name: s('f3'), icon: 'block', hint: s('f3h'), options: ['players'] }] };
    return { mode: 'dragon', title: s('dragon'), tagline: s('dragonS'), initial, variants: [
      { id: 'hunt', name: s('d1'), icon: 'arena', hint: s('d1h'), best: best('dragon.hunt') ?? '', options: ['difficulty', 'players'] },
      ...(data.flags.dragon ? [{ id: 'fly', name: s('d2'), icon: 'dragon' as const, hint: s('d2h'), best: best('dragon.fly') ?? '' }, { id: 'magnus', name: s('d3'), icon: 'fire' as const, hint: s('d3h'), best: best('dragon.magnus') ?? '', options: ['difficulty' as const] }] : [])] };
  }
  /** What the screen returns → what the mode reads. */
  function forMode(mode: ModeId, r: ModeSetup): ModeSetup {
    if (mode === 'slope') return { ...r, track: r.level };
    if (mode !== 'arena') return r;
    const players = r.players ?? 1, d = r.difficulty ?? 2;
    return { ...r, versus: r.variant === 'duel', allies: Math.max(0, Number(r.allies ?? 1) - (r.variant === 'duel' ? 1 : players)), cup: cupFor(d as SkillLevel), difficulty: d as SkillLevel };
  }

  async function shop(): Promise<void> {
    const make = stages['../game/showroom.ts'];
    let stage: Stage | null = null;
    if (make) try { stage = new (await make()).Showroom(app); } catch (e) { console.error(e); }
    const kinds = { heroes: 'skin', decor: 'decoration', weapons: 'weapon', boards: 'board', armour: 'armour' } as const;
    const view = (r: ShopRect | null): void => { if (!stage) return; if (!r) app.overlay = null; else app.overlay = { scene: stage.scene, camera: stage.camera, rect: { x: r.x / innerWidth, y: 1 - (r.y + r.h) / innerHeight, w: r.w / innerWidth, h: r.h / innerHeight }, update: (dt) => stage!.update(dt) }; };
    const list = (e: typeof data.equipped): string[] => [e.hat, e.garland, e.trail, e.aura].filter((x): x is string => !!x);
    await openShop(ui, { save, view, wear: (l) => { stage?.show({ skin: l.skin, decorations: list(l), weapon: l.weapon, board: l.board, armour: l.armour }); stage?.focus(kinds[l.tab]); }, spin: (dx) => stage?.spin(dx) }).result;
    app.overlay = null; stage?.dispose(); app.mode?.signal?.('dressed');
  }
  function records(): RecordGroup[] {
    const modes: [ModeId, RecordGroup['icon']][] = [['tower', 'flag'], ['slope', 'board'], ['arena', 'trophy'], ['flood', 'shield'], ['dragon', 'dragon']], groups: RecordGroup[] = [];
    const label = (key: string): string => /^l\d/.test(key) ? s('level', { n: key.slice(1) }) : /^t\d/.test(key) ? s(key as 't1') : key.startsWith('daily') ? s('daily') : key === 'endless' ? s('endless') : key === 'cup' ? s('cup') : key === 'hunt' ? s('d1') : key === 'fly' ? s('d2') : key === 'magnus' ? s('d3') : s('best');
    for (const [m, icon] of modes) {
      const rows = Object.entries(data.records).filter(([k, r]) => k.startsWith(`${m}.`) && r.top.length).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([k, r]) => ({ label: label(k.slice(m.length + 1)), value: format(k, r.top[0].value), name: r.top[0].name, date: r.top[0].date }));
      groups.push({ title: s(m), icon, rows });
    }
    return groups;
  }

  return {
    loading(mode) {
      ui.play(false);
      const l = openLoading(ui, { title: s(mode) });
      return { progress: (p) => l.progress(p), done: async () => { ui.play(true); await l.done(); } };
    },
    async pause(mode, setup) {
      const r = await openPause(ui, { title: s(mode), save, restart: mode !== 'hub' && setup.variant !== 'free', island: mode !== 'hub' }).result;
      if (r === 'resume') app.resume(); else if (r === 'restart') void app.start(mode, setup); else void app.start('hub');
    },
    async result(o: Outcome) {
      app.audio.music(o.won ? 'victory' : 'defeat', 0.4);
      const r = await openResult(ui, { result: o, coinsBefore: data.coins - o.coins, isRecord: o.newRecord }).result;
      if (r === 'next' && o.next) void app.start(o.next.mode, o.next.setup); else if (r === 'again') void app.start(o.mode, o.setup); else void app.start('hub');
    },
    async failed(mode) {
      ui.toast(`${s('failTitle')}. ${s('failText')}`, { icon: 'warning', tone: 'bad' });
      if (mode !== 'hub') void app.start('hub');
    },
    async menu(kind, mode) {
      if (kind === 'shop') return shop();
      if (kind === 'records') return openRecords(ui, { groups: records() }).result;
      if (kind === 'gift') { await openGift(ui, { name: data.name }).result; if (!data.flags.gift) { data.flags.gift = true; save.addCoins(100); ui.sound('coin'); ui.toast(s('giftCoins'), { icon: 'coin', tone: 'good' }); } return; }
      if (kind === 'help') return openControls(ui).result;
      const r = await openSetup(ui, () => setupFor(mode!)).result;
      if (r) { data.setups[mode!] = r; save.commit(); void app.start(mode!, forMode(mode!, r)); }
    },
    async begin() {
      await app.start('hub', { title: true });
      app.input.enabled = false;
      await openTitle(ui).result; app.audio.unlock();
      if (!data.flags.named) { const r = await openName(ui, { name: data.name, lang: getLang() }).result; save.setName(r.name); data.settings.lang = r.lang; data.flags.named = true; save.commit(); }
      app.input.enabled = true; app.input.flush(); app.mode?.signal?.('play');
      if (data.flags.imported === true) { data.flags.imported = 'seen'; save.commit(); setTimeout(() => ui.toast(s('imported'), { icon: 'check', tone: 'good' }), 6500); }
      if (!data.flags.gift) setTimeout(() => ui.toast(s('giftHint'), { icon: 'gift', tone: 'good' }), 3200);
    },
  };
}
