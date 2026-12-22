import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armourPrice, armourShield, BOARDS, DECORATIONS, itemById, SKINS, WEAPONS } from './catalog';
import { importOldGame, Save, SAVE_KEY } from './save';

const storage = (): Storage => {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
};
// What a real save of the 2D game (version 3) looks like after some months of play.
const OLD = {
  version: 3, scores: { HARD: { time: 45000, date: '2026-12-01T10:00:00.000Z' } }, endlessBestFloor: 42, dailyBestTimes: { '2026-12-15': 60000 },
  coins: 1777, unlockedSkins: ['cyber', 'phoenix', 'basslava', 'some_removed_skin'], selectedSkin: 'basslava',
  unlockedDecorations: ['frost_hat', 'snow_trail', 'winter_aura'], equippedDecorations: ['frost_hat', 'snow_trail'],
  achievements: ['first_win', 'skin_buyer'], soundMuted: true, musicMuted: false, ghosts: { HARD: [{ t: 0, x: 1, y: 2 }] }, tutorialShown: true, playerName: 'Эрик',
  unlockedArmors: ['none', 'paper', 'iron'], selectedArmor: 'iron', armorPlates: [true, true, false, true],
  unlockedWeapons: ['none', 'copper', 'axe_iron', 'axe_obsidian_kb2'], selectedWeapon: 'axe_obsidian_kb2', customLevels: [],
};
const PROFILE = { version: 1, totalXp: 640, settings: { musicVolume: 0.35, sfxVolume: 0.8, uiVolume: 0.6, theme: 'obsidian', reduceMotion: true, showTouchControls: 'auto', lang: 'en' }, lastModeId: 'tower' };

let ls: Storage;
beforeEach(() => { ls = storage(); vi.stubGlobal('localStorage', ls); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('import from the old game', () => {
  it('keeps everything Erik bought and leaves the old keys alone', () => {
    ls.setItem('escape_lava_data', JSON.stringify(OLD)); ls.setItem('escape_lava_profile_v1', JSON.stringify(PROFILE)); ls.setItem('escape_lava_language', 'en');
    const s = new Save(), d = s.data;
    expect([d.name, d.coins]).toEqual(['Эрик', 1777]);
    for (const id of ['cyber', 'phoenix', 'basslava', 'frost_hat', 'snow_trail', 'winter_aura', 'copper', 'axe_iron', 'axe_obsidian_kb2']) expect(s.owns(id), id).toBe(true);
    expect(s.owns('some_removed_skin')).toBe(false);
    expect(d.equipped).toMatchObject({ skin: 'basslava', weapon: 'axe_obsidian_kb2', hat: 'frost_hat', trail: 'snow_trail', aura: null });
    expect(d.armour).toBe(6 + 3);
    expect(d.settings).toMatchObject({ lang: 'en', music: 0.35, sfx: 0, calm: true });
    expect(d.flags.imported).toBe(true);
    expect(ls.getItem('escape_lava_data')).toBe(JSON.stringify(OLD));
    expect(ls.getItem('escape_lava_profile_v1')).toBe(JSON.stringify(PROFILE));
  });
  it('happens once: later changes in the old game do not come back', () => {
    ls.setItem('escape_lava_data', JSON.stringify(OLD));
    const a = new Save(); a.spend(1000); a.flush();
    ls.setItem('escape_lava_data', JSON.stringify({ ...OLD, coins: 5 }));
    expect(new Save().data.coins).toBe(777);
  });
  it('survives rubbish', () => {
    expect(importOldGame(() => null)).toBeNull();
    expect(importOldGame(() => '{broken')).not.toBeUndefined();
    const d = importOldGame((k) => (k === 'escape_lava_data' ? JSON.stringify({ version: 1, coins: 'many', unlockedSkins: 7, selectedSkin: 'toString' }) : null))!;
    expect([d.coins, d.equipped.skin, d.armour]).toEqual([0, 'hero_knight', 0]);
  });
  it('reads a version 1 save without decorations, weapons or plates', () => {
    const d = importOldGame((k) => (k === 'escape_lava_data' ? JSON.stringify({ version: 1, coins: 12, unlockedSkins: ['cyber', 'magma'], selectedSkin: 'magma' }) : null))!;
    expect([d.coins, d.equipped.skin, d.equipped.weapon, d.armour]).toEqual([12, 'magma', 'none', 0]);
  });
});

describe('save', () => {
  it('writes once for many changes and reads it back', () => {
    const s = new Save(), spy = vi.spyOn(ls, 'setItem'), heard = vi.fn(); s.on(heard);
    s.addCoins(100); s.addCoins(20.9); s.setName('  Эрик  Второй <b> очень длинный'); s.set({ music: 7 });
    expect(heard).toHaveBeenCalledTimes(4); expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400); expect(spy).toHaveBeenCalledTimes(1);
    const again = new Save().data; expect([again.coins, again.name, again.settings.music]).toEqual([120, 'Эрик Второй b', 1]);
  });
  it('works when storage is blocked', () => {
    vi.stubGlobal('localStorage', new Proxy({}, { get() { throw new Error('denied'); } }));
    const s = new Save(); s.addCoins(50); s.flush(); expect([s.persistent, s.data.coins]).toEqual([false, 50]);
  });
  it('keeps a copy of a broken save', () => {
    ls.setItem(SAVE_KEY, '{oops'); const s = new Save(); expect(s.data.coins).toBe(0); expect(ls.getItem(`${SAVE_KEY}_broken`)).toBe('{oops');
  });
  it('buys, wears and refuses', () => {
    const s = new Save(); s.addCoins(900);
    expect([s.buy('phoenix'), s.buy('phoenix'), s.buy('basslava'), s.buy('axe_obsidian_kb1'), s.buy('nope')]).toEqual(['ok', 'owned', 'poor', 'trophy', 'unknown']);
    expect(s.data.coins).toBe(700); expect(s.equip('phoenix')).toBe(true); expect(s.equip('basslava')).toBe(false); expect(s.isEquipped('phoenix')).toBe(true);
    expect(s.grant('axe_obsidian_kb1')).toBe(true); expect(s.equip('axe_obsidian_kb1')).toBe(true);
    expect(s.buyArmour()).toBe('ok'); expect([s.data.armour, s.data.coins]).toEqual([1, 640]);
  });
  it('knows a record in both directions and keeps the best crystals', () => {
    const s = new Save();
    expect([s.record('t', 50, 'low'), s.record('t', 60, 'low'), s.record('t', 40, 'low')]).toEqual([true, false, true]); expect(s.best('t')).toBe(40);
    expect([s.record('h', 5, 'high'), s.record('h', 5, 'high'), s.record('h', NaN, 'high')]).toEqual([true, false, false]);
    expect([s.setStars('tower', 1, 2), s.setStars('tower', 1, 1), s.stars('tower', 1)]).toEqual([true, false, 2]);
  });
});

describe('catalogue', () => {
  it('has unique ids and both languages', () => {
    const items = [...SKINS, ...DECORATIONS, ...WEAPONS, ...BOARDS]; expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const i of items) { expect(itemById(i.id)).toBe(i); for (const t of [i.name, i.desc]) { expect(t.ru.length).toBeGreaterThan(1); expect(t.en).not.toMatch(/[а-яё]/i); } }
    expect(DECORATIONS).toHaveLength(15); expect(SKINS.filter((s) => !s.plain)).toHaveLength(13);
  });
  it('armour never stops growing in price or strength', () => {
    for (let l = 0; l < 300; l++) { expect(armourPrice(l + 1)).toBeGreaterThan(armourPrice(l)); expect(armourShield(l + 5)).toBeGreaterThan(armourShield(l)); }
  });
});
