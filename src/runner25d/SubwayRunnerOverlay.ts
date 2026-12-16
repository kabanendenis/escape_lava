import { getMenuLanguage } from '../game/ui/menuLanguage';
import {
  formatRunnerTime,
  getRunnerLeaderboard,
  getRunnerPlayerName,
  saveRunnerPlayerName,
} from './leaderboard';
import { SubwayRunnerEngine } from './SubwayRunnerEngine';
import { RunnerHudSnapshot, RunnerMode, RunnerPowerUpKind } from './types';

let activeOverlay: SubwayRunnerOverlay | null = null;

const POWERUP_META: Record<
  RunnerPowerUpKind,
  { icon: string; ru: string; en: string; color: string }
> = {
  magnet: { icon: '🧲', ru: 'МАГНИТ', en: 'MAGNET', color: '#f43f5e' },
  shield: { icon: '🛡', ru: 'ЩИТ', en: 'SHIELD', color: '#38bdf8' },
  jetpack: { icon: '🚀', ru: 'ДЖЕТПАК', en: 'JETPACK', color: '#ff8a00' },
  boots: { icon: '👟', ru: 'ПРЫЖОК+', en: 'SUPER JUMP', color: '#4ade80' },
  freeze: { icon: '❄️', ru: 'ЗАМОРОЗКА', en: 'FREEZE', color: '#67e8f9' },
  skateboard: { icon: '🛹', ru: 'СКЕЙТ', en: 'HOVERBOARD', color: '#facc15' },
};

const STYLE_ID = 'escape-lava-subway-25d-styles-v2';

function ensureStyles(): void {
  const existing = document.getElementById(STYLE_ID);
  if (existing) return;
  document.getElementById('escape-lava-subway-25d-styles')?.remove();

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #subway-25d-root {
      position: fixed;
      inset: 0;
      z-index: 40;
      overflow: hidden;
      background: #0c0610;
      font-family: Rubik, system-ui, sans-serif;
      color: #fff7ed;
      user-select: none;
      -webkit-user-select: none;
    }
    #subway-25d-canvas-wrap {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    #subway-25d-canvas-wrap canvas {
      width: 100% !important;
      height: 100% !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      display: block;
    }
    .s25-danger-vignette {
      position: absolute;
      inset: 0;
      pointer-events: none;
      transition: opacity 140ms ease;
      background: radial-gradient(ellipse at center, transparent 48%, rgba(239, 68, 68, 0.55) 100%);
      opacity: 0;
    }
    .s25-hud-top {
      position: absolute;
      top: 12px;
      left: 14px;
      right: 14px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      pointer-events: none;
      z-index: 6;
    }
    .s25-stats-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: stretch;
    }
    .s25-pill {
      background: rgba(7, 15, 29, 0.82);
      border: 1.5px solid rgba(103, 232, 249, 0.28);
      border-radius: 14px;
      padding: 6px 12px;
      backdrop-filter: blur(6px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      min-width: 88px;
    }
    .s25-pill-btn {
      pointer-events: auto;
      cursor: pointer;
      text-align: left;
      transition: transform 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
    }
    .s25-pill-btn:hover {
      border-color: #facc15;
      transform: translateY(-1px);
    }
    .s25-pill-btn.active {
      border-color: #facc15;
      box-shadow: 0 0 18px rgba(250, 204, 21, 0.45);
      background: rgba(54, 34, 8, 0.88);
    }
    .s25-pill-label {
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #94a3b8;
      display: block;
    }
    .s25-pill-val {
      font-family: "Russo One", Impact, sans-serif;
      font-size: 19px;
      line-height: 1.15;
      color: #ffd166;
      display: block;
    }
    .s25-pill-val.cyan { color: #67e8f9; }
    .s25-pill-val.green { color: #4ade80; }
    .s25-lava-bar-wrap {
      width: 108px;
      height: 7px;
      margin-top: 4px;
      border-radius: 99px;
      background: rgba(148, 163, 184, 0.25);
      overflow: hidden;
    }
    .s25-lava-bar {
      height: 100%;
      width: 100%;
      background: linear-gradient(90deg, #ef4444, #f97316, #ffd166);
      transform-origin: left center;
      transition: transform 90ms linear;
    }
    .s25-actions {
      display: flex;
      gap: 7px;
      pointer-events: auto;
    }
    .s25-icon-btn {
      border: 1.5px solid rgba(103, 232, 249, 0.38);
      background: rgba(7, 15, 29, 0.84);
      color: #fff7ed;
      border-radius: 12px;
      padding: 8px 12px;
      font-family: "Russo One", sans-serif;
      font-size: 13px;
      cursor: pointer;
      backdrop-filter: blur(6px);
      transition: transform 120ms ease, border-color 120ms ease, background 120ms ease;
    }
    .s25-icon-btn:hover {
      border-color: #fb923c;
      background: rgba(24, 34, 58, 0.94);
      transform: translateY(-1px);
    }
    .s25-biome-chip {
      position: absolute;
      top: 74px;
      left: 14px;
      z-index: 4;
      pointer-events: none;
      padding: 4px 11px;
      border-radius: 999px;
      background: rgba(7, 15, 29, 0.72);
      border: 1px solid rgba(251, 146, 60, 0.35);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #fed7aa;
    }
    .s25-boss-bar {
      position: absolute;
      top: 76px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 8;
      pointer-events: none;
      width: min(440px, 86vw);
      background: rgba(22, 7, 12, 0.88);
      border: 2px solid #f97316;
      border-radius: 16px;
      padding: 8px 14px;
      box-shadow: 0 0 28px rgba(239, 68, 68, 0.45);
      display: none;
    }
    .s25-boss-bar.visible { display: block; }
    .s25-boss-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: "Russo One", sans-serif;
      font-size: 14px;
      color: #ffd166;
      margin-bottom: 5px;
    }
    .s25-boss-track {
      height: 11px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      overflow: hidden;
    }
    .s25-boss-fill {
      height: 100%;
      background: linear-gradient(90deg, #dc2626, #f97316, #facc15);
      transition: width 160ms ease;
    }
    .s25-boss-tip {
      margin-top: 5px;
      font-size: 11px;
      color: #67e8f9;
      text-align: center;
      font-weight: 700;
    }
    .s25-race-bar {
      position: absolute;
      top: 76px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 8;
      pointer-events: none;
      width: min(460px, 86vw);
      background: rgba(7, 15, 29, 0.84);
      border: 1.5px solid rgba(56, 189, 248, 0.45);
      border-radius: 14px;
      padding: 8px 14px;
      display: none;
    }
    .s25-race-bar.visible { display: block; }
    .s25-race-top {
      display: flex;
      justify-content: space-between;
      font-family: "Russo One", sans-serif;
      font-size: 13px;
      color: #ffd166;
      margin-bottom: 7px;
    }
    .s25-race-track {
      position: relative;
      height: 8px;
      border-radius: 99px;
      background: rgba(148, 163, 184, 0.25);
    }
    .s25-race-dot {
      position: absolute;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid #070f1d;
    }
    .s25-race-dot.player {
      width: 18px;
      height: 18px;
      border-color: #ffffff;
      box-shadow: 0 0 12px #38bdf8;
      z-index: 2;
    }
    .s25-powerups {
      position: absolute;
      top: 108px;
      left: 14px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      pointer-events: none;
      z-index: 5;
    }
    .s25-pu-badge {
      display: flex;
      align-items: center;
      gap: 8px;
      background: rgba(7, 15, 29, 0.85);
      border-radius: 12px;
      padding: 6px 11px;
      border: 1.5px solid rgba(255, 255, 255, 0.2);
      min-width: 158px;
    }
    .s25-pu-bar-bg {
      flex: 1;
      height: 6px;
      background: rgba(255, 255, 255, 0.14);
      border-radius: 99px;
      overflow: hidden;
    }
    .s25-pu-bar {
      height: 100%;
      border-radius: 99px;
    }
    .s25-toast-layer {
      position: absolute;
      top: 150px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      pointer-events: none;
      z-index: 12;
    }
    .s25-toast {
      font-family: "Russo One", sans-serif;
      font-size: clamp(16px, 2.4vw, 23px);
      text-shadow: 0 3px 16px rgba(0, 0, 0, 0.85);
      padding: 5px 16px;
      border-radius: 999px;
      background: rgba(7, 15, 29, 0.78);
      border: 1px solid rgba(255, 209, 102, 0.42);
      animation: s25ToastPop 1.45s ease forwards;
      white-space: nowrap;
    }
    @keyframes s25ToastPop {
      0% { opacity: 0; transform: translateY(10px) scale(0.88); }
      15% { opacity: 1; transform: translateY(0) scale(1.04); }
      75% { opacity: 1; transform: translateY(-6px) scale(1); }
      100% { opacity: 0; transform: translateY(-20px) scale(0.96); }
    }
    .s25-controls-bar {
      position: absolute;
      bottom: 12px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 5;
      pointer-events: none;
      background: rgba(7, 15, 29, 0.76);
      border: 1px solid rgba(103, 232, 249, 0.24);
      border-radius: 999px;
      padding: 6px 16px;
      font-size: 12px;
      color: #cbd5e1;
      white-space: nowrap;
      backdrop-filter: blur(4px);
    }
    .s25-controls-bar b { color: #ffd166; }
    .s25-modal-backdrop {
      position: absolute;
      inset: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background: radial-gradient(circle at center, rgba(12, 6, 16, 0.34), rgba(7, 10, 22, 0.82));
      transition: opacity 180ms ease;
    }
    .s25-modal-backdrop.hidden {
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }
    .s25-layout {
      display: grid;
      grid-template-columns: minmax(320px, 500px) minmax(270px, 340px);
      gap: 16px;
      max-width: 96vw;
      max-height: 92vh;
      align-items: stretch;
    }
    @media (max-width: 860px) {
      .s25-layout {
        grid-template-columns: 1fr;
        overflow-y: auto;
      }
    }
    .s25-card, .s25-lb-card {
      background: linear-gradient(155deg, rgba(13, 22, 41, 0.95), rgba(32, 11, 20, 0.95));
      border: 2px solid rgba(251, 146, 60, 0.52);
      border-radius: 22px;
      padding: 20px 22px;
      box-shadow: 0 24px 70px rgba(0, 0, 0, 0.6), 0 0 36px rgba(249, 115, 22, 0.18);
      backdrop-filter: blur(8px);
    }
    .s25-card { text-align: center; }
    .s25-lb-card {
      border-color: rgba(103, 232, 249, 0.42);
      display: flex;
      flex-direction: column;
    }
    .s25-badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(249, 115, 22, 0.22);
      border: 1px solid rgba(251, 146, 60, 0.6);
      color: #ffd166;
      font-family: "Russo One", sans-serif;
      font-size: 11px;
      letter-spacing: 0.08em;
      margin-bottom: 6px;
    }
    .s25-title {
      margin: 0;
      font-family: "Russo One", Impact, sans-serif;
      font-size: clamp(24px, 3.6vw, 34px);
      letter-spacing: 0.04em;
      color: #fff7ed;
      text-shadow: 0 4px 20px rgba(249, 115, 22, 0.5);
    }
    .s25-subtitle {
      margin: 8px 0 12px;
      font-size: 13px;
      line-height: 1.42;
      color: #bae6fd;
    }
    .s25-mode-switch {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin: 10px 0 12px;
    }
    .s25-mode-btn {
      border: 1.5px solid rgba(103, 232, 249, 0.35);
      background: rgba(15, 23, 42, 0.8);
      color: #cbd5e1;
      border-radius: 14px;
      padding: 9px 10px;
      cursor: pointer;
      text-align: center;
      transition: all 120ms ease;
    }
    .s25-mode-btn strong {
      display: block;
      font-family: "Russo One", sans-serif;
      font-size: 13px;
      color: #fff7ed;
    }
    .s25-mode-btn span {
      display: block;
      font-size: 11px;
      color: #94a3b8;
      margin-top: 2px;
    }
    .s25-mode-btn.active {
      border-color: #ffd166;
      background: linear-gradient(180deg, rgba(154, 52, 18, 0.85), rgba(67, 20, 7, 0.92));
      box-shadow: 0 0 18px rgba(249, 115, 22, 0.32);
    }
    .s25-mode-btn.active span { color: #fde68a; }
    .s25-name-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-bottom: 12px;
    }
    .s25-name-row label {
      font-size: 12px;
      color: #94a3b8;
      font-weight: 700;
    }
    .s25-name-input {
      width: 170px;
      padding: 6px 11px;
      border-radius: 10px;
      border: 1.5px solid rgba(103, 232, 249, 0.45);
      background: rgba(2, 6, 23, 0.78);
      color: #fff7ed;
      font-family: Rubik, sans-serif;
      font-weight: 700;
      font-size: 14px;
      text-align: center;
      outline: none;
    }
    .s25-name-input:focus {
      border-color: #ffd166;
    }
    .s25-legend {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 7px;
      margin-bottom: 14px;
      text-align: left;
    }
    .s25-legend-item {
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(56, 189, 248, 0.22);
      border-radius: 11px;
      padding: 7px 9px;
      font-size: 11px;
      color: #e2e8f0;
    }
    .s25-legend-item strong {
      display: block;
      color: #ffd166;
      font-size: 11.5px;
      margin-bottom: 2px;
    }
    .s25-result-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 9px;
      margin: 12px 0 14px;
    }
    .s25-result-box {
      background: rgba(15, 23, 42, 0.78);
      border: 1px solid rgba(103, 232, 249, 0.24);
      border-radius: 13px;
      padding: 9px;
    }
    .s25-result-box span {
      display: block;
      font-size: 10.5px;
      color: #94a3b8;
      text-transform: uppercase;
    }
    .s25-result-box strong {
      display: block;
      margin-top: 2px;
      font-family: "Russo One", sans-serif;
      font-size: 20px;
      color: #ffd166;
    }
    .s25-btn-row {
      display: flex;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .s25-primary-btn {
      min-width: 185px;
      border: 2px solid #ffd166;
      border-radius: 15px;
      background: linear-gradient(180deg, #ea580c, #9a3412);
      color: #fff7ed;
      padding: 12px 22px;
      font-family: "Russo One", sans-serif;
      font-size: 18px;
      letter-spacing: 0.04em;
      cursor: pointer;
      box-shadow: 0 12px 30px rgba(234, 88, 12, 0.42);
      transition: transform 120ms ease, filter 120ms ease;
    }
    .s25-primary-btn:hover {
      filter: brightness(1.12);
      transform: translateY(-2px);
    }
    .s25-secondary-btn {
      min-width: 126px;
      border: 1.5px solid rgba(103, 232, 249, 0.45);
      border-radius: 15px;
      background: rgba(15, 23, 42, 0.85);
      color: #e0f2fe;
      padding: 12px 16px;
      font-family: "Russo One", sans-serif;
      font-size: 14px;
      cursor: pointer;
      transition: transform 120ms ease, border-color 120ms ease;
    }
    .s25-secondary-btn:hover {
      border-color: #67e8f9;
      transform: translateY(-1px);
    }
    .s25-lb-title {
      font-family: "Russo One", sans-serif;
      font-size: 17px;
      color: #ffd166;
      margin: 0 0 10px;
      text-align: center;
    }
    .s25-lb-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-bottom: 10px;
    }
    .s25-lb-tab {
      border: 1px solid rgba(103, 232, 249, 0.3);
      background: rgba(15, 23, 42, 0.72);
      color: #94a3b8;
      border-radius: 10px;
      padding: 6px;
      font-family: "Russo One", sans-serif;
      font-size: 11px;
      cursor: pointer;
    }
    .s25-lb-tab.active {
      background: rgba(14, 116, 144, 0.45);
      border-color: #67e8f9;
      color: #fff7ed;
    }
    .s25-lb-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 5px;
      flex: 1;
      overflow-y: auto;
    }
    .s25-lb-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: rgba(15, 23, 42, 0.68);
      border: 1px solid rgba(103, 232, 249, 0.16);
      border-radius: 10px;
      padding: 6px 9px;
      font-size: 12px;
    }
    .s25-lb-row.top1 { border-color: rgba(255, 209, 102, 0.6); background: rgba(66, 32, 6, 0.45); }
    .s25-lb-name {
      font-weight: 700;
      color: #fff7ed;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 116px;
    }
    .s25-lb-val {
      font-family: "JetBrains Mono", monospace;
      font-weight: 700;
      color: #67e8f9;
      white-space: nowrap;
    }
    .s25-lb-empty {
      color: #94a3b8;
      font-size: 12px;
      text-align: center;
      padding: 28px 8px;
    }
  `;
  document.head.appendChild(style);
}

export class SubwayRunnerOverlay {
  private root: HTMLDivElement;
  private engine: SubwayRunnerEngine;
  private onExit: () => void;
  private isEn: boolean;

  private distEl!: HTMLElement;
  private bestEl!: HTMLElement;
  private coinsEl!: HTMLElement;
  private armorEl!: HTMLElement;
  private skateBtn!: HTMLButtonElement;
  private skateValEl!: HTMLElement;
  private lavaTextEl!: HTMLElement;
  private lavaBarEl!: HTMLElement;
  private biomeEl!: HTMLElement;
  private bossBarEl!: HTMLElement;
  private bossTitleEl!: HTMLElement;
  private bossHpTextEl!: HTMLElement;
  private bossFillEl!: HTMLElement;
  private bossTipEl!: HTMLElement;
  private raceBarEl!: HTMLElement;
  private racePlaceEl!: HTMLElement;
  private raceTimeEl!: HTMLElement;
  private raceTrackEl!: HTMLElement;
  private powerUpsEl!: HTMLElement;
  private toastLayer!: HTMLElement;
  private vignetteEl!: HTMLElement;
  private soundBtn!: HTMLButtonElement;
  private musicBtn!: HTMLButtonElement;
  private modalEl!: HTMLDivElement;
  private cardEl!: HTMLDivElement;
  private lbCardEl!: HTMLDivElement;

  private closing = false;
  private lastStateRendered = '';
  private lastModeRendered: RunnerMode = 'endless';
  private leaderboardTab: RunnerMode = 'endless';
  private latestSnapshot: RunnerHudSnapshot | null = null;

  constructor(onExit: () => void, initialMode?: RunnerMode) {
    ensureStyles();
    this.onExit = onExit;
    this.isEn = getMenuLanguage() === 'en';

    this.root = document.createElement('div');
    this.root.id = 'subway-25d-root';
    this.root.innerHTML = `
      <div id="subway-25d-canvas-wrap"></div>
      <div class="s25-danger-vignette" data-role="vignette"></div>
      <div class="s25-hud-top">
        <div class="s25-stats-row">
          <div class="s25-pill">
            <span class="s25-pill-label">${this.isEn ? 'DISTANCE' : 'ДИСТАНЦИЯ'}</span>
            <strong class="s25-pill-val cyan" data-role="dist">0 м</strong>
          </div>
          <div class="s25-pill">
            <span class="s25-pill-label">${this.isEn ? 'BEST' : 'РЕКОРД'}</span>
            <strong class="s25-pill-val" data-role="best">0 м</strong>
          </div>
          <div class="s25-pill">
            <span class="s25-pill-label">${this.isEn ? 'COINS' : 'МОНЕТЫ'}</span>
            <strong class="s25-pill-val" data-role="coins">🪙 0</strong>
          </div>
          <div class="s25-pill">
            <span class="s25-pill-label">${this.isEn ? 'DEFENSE' : 'ЗАЩИТА'}</span>
            <strong class="s25-pill-val green" data-role="armor">🛡 0</strong>
          </div>
          <button type="button" class="s25-pill s25-pill-btn" data-action="skate" title="B / Q / 2×Space">
            <span class="s25-pill-label">${this.isEn ? 'BOARD [B]' : 'СКЕЙТ [B]'}</span>
            <strong class="s25-pill-val" data-role="skateVal">🛹 2</strong>
          </button>
          <div class="s25-pill">
            <span class="s25-pill-label">${this.isEn ? 'LAVA GAP' : 'ДО ЛАВЫ'}</span>
            <strong class="s25-pill-val" data-role="lavaText">28 м</strong>
            <div class="s25-lava-bar-wrap"><div class="s25-lava-bar" data-role="lavaBar"></div></div>
          </div>
        </div>
        <div class="s25-actions">
          <button class="s25-icon-btn" type="button" data-action="sound" title="SFX">🔊</button>
          <button class="s25-icon-btn" type="button" data-action="music" title="Music">♪</button>
          <button class="s25-icon-btn" type="button" data-action="pause" title="Pause">⏸</button>
          <button class="s25-icon-btn" type="button" data-action="menu">${this.isEn ? '← MENU' : '← МЕНЮ'}</button>
        </div>
      </div>

      <div class="s25-biome-chip" data-role="biome">🌋 ВУЛКАНИЧЕСКИЙ КАНЬОН</div>

      <div class="s25-boss-bar" data-role="bossBar">
        <div class="s25-boss-head">
          <span data-role="bossTitle">🐉 ЛАВОВЫЙ ДРАКОН</span>
          <span data-role="bossHpText">5 / 5 HP</span>
        </div>
        <div class="s25-boss-track"><div class="s25-boss-fill" data-role="bossFill" style="width:100%"></div></div>
        <div class="s25-boss-tip" data-role="bossTip">⚔ Жми F / Клик чтобы отбить огненный шар!</div>
      </div>

      <div class="s25-race-bar" data-role="raceBar">
        <div class="s25-race-top">
          <span data-role="racePlace">🏁 МЕСТО: 1 / 4</span>
          <span data-role="raceTime">0:00.0</span>
        </div>
        <div class="s25-race-track" data-role="raceTrack"></div>
      </div>

      <div class="s25-powerups" data-role="powerups"></div>
      <div class="s25-toast-layer" data-role="toasts"></div>
      <div class="s25-controls-bar">
        ${
          this.isEn
            ? '<b>A/D ◀▶</b> Lanes · <b>W/▲/Space</b> Jump · <b>S/▼</b> Roll · <b>F/Shift/Click</b> Sword · <b>B/Q/2×Space</b> 🛹 Board'
            : '<b>A/D ◀▶</b> Дорожки · <b>W/▲/Пробел</b> Прыжок · <b>S/▼</b> Перекат · <b>F/Shift/Клик</b> Меч · <b>B/Q/2×Пробел</b> 🛹 Скейт'
        }
      </div>
      <div class="s25-modal-backdrop" data-role="modal">
        <div class="s25-layout">
          <div class="s25-card" data-role="card"></div>
          <div class="s25-lb-card" data-role="lbCard"></div>
        </div>
      </div>
    `;

    document.body.appendChild(this.root);

    this.distEl = this.root.querySelector('[data-role="dist"]')!;
    this.bestEl = this.root.querySelector('[data-role="best"]')!;
    this.coinsEl = this.root.querySelector('[data-role="coins"]')!;
    this.armorEl = this.root.querySelector('[data-role="armor"]')!;
    this.skateBtn = this.root.querySelector('[data-action="skate"]')!;
    this.skateValEl = this.root.querySelector('[data-role="skateVal"]')!;
    this.lavaTextEl = this.root.querySelector('[data-role="lavaText"]')!;
    this.lavaBarEl = this.root.querySelector('[data-role="lavaBar"]')!;
    this.biomeEl = this.root.querySelector('[data-role="biome"]')!;
    this.bossBarEl = this.root.querySelector('[data-role="bossBar"]')!;
    this.bossTitleEl = this.root.querySelector('[data-role="bossTitle"]')!;
    this.bossHpTextEl = this.root.querySelector('[data-role="bossHpText"]')!;
    this.bossFillEl = this.root.querySelector('[data-role="bossFill"]')!;
    this.bossTipEl = this.root.querySelector('[data-role="bossTip"]')!;
    this.raceBarEl = this.root.querySelector('[data-role="raceBar"]')!;
    this.racePlaceEl = this.root.querySelector('[data-role="racePlace"]')!;
    this.raceTimeEl = this.root.querySelector('[data-role="raceTime"]')!;
    this.raceTrackEl = this.root.querySelector('[data-role="raceTrack"]')!;
    this.powerUpsEl = this.root.querySelector('[data-role="powerups"]')!;
    this.toastLayer = this.root.querySelector('[data-role="toasts"]')!;
    this.vignetteEl = this.root.querySelector('[data-role="vignette"]')!;
    this.soundBtn = this.root.querySelector('[data-action="sound"]')!;
    this.musicBtn = this.root.querySelector('[data-action="music"]')!;
    this.modalEl = this.root.querySelector('[data-role="modal"]')!;
    this.cardEl = this.root.querySelector('[data-role="card"]')!;
    this.lbCardEl = this.root.querySelector('[data-role="lbCard"]')!;

    this.skateBtn.addEventListener('click', () => this.engine.activateSkateboard());
    this.soundBtn.addEventListener('click', () => this.engine.toggleSound());
    this.musicBtn.addEventListener('click', () => this.engine.toggleMusic());
    this.root.querySelector('[data-action="pause"]')?.addEventListener('click', () => {
      this.engine.togglePause();
    });
    this.root.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
      this.close();
    });

    const canvasWrap = this.root.querySelector('#subway-25d-canvas-wrap') as HTMLElement;
    this.engine = new SubwayRunnerEngine(
      canvasWrap,
      {
        onHudUpdate: (snap) => this.renderHud(snap),
        onToast: (text, color) => this.showToast(text, color),
        onScoreRecorded: () => this.renderLeaderboardCard(),
      },
      initialMode
    );
  }

  private showToast(text: string, color = '#ffd166'): void {
    const el = document.createElement('div');
    el.className = 's25-toast';
    el.textContent = text;
    el.style.color = color;
    this.toastLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1500);
  }

  private renderHud(snap: RunnerHudSnapshot): void {
    this.latestSnapshot = snap;
    const unit = this.isEn ? 'm' : 'м';
    this.distEl.textContent = snap.race.active
      ? `${snap.distance}/${snap.race.finishDistance}${unit}`
      : `${snap.distance} ${unit}`;
    this.bestEl.textContent = `${snap.bestDistance} ${unit}`;
    this.coinsEl.textContent = `🪙 ${snap.coins}${snap.combo > 1 ? ` x${snap.combo}` : ''}`;
    const shieldLabel = snap.shieldActive ? '⚡+' : '';
    this.armorEl.textContent = `🛡 ${shieldLabel}${snap.armorCharges}`;

    this.skateValEl.textContent = snap.skateboardActive ? '🛹 ON!' : `🛹 ${snap.skateboardsLeft}`;
    this.skateBtn.classList.toggle('active', snap.skateboardActive);

    this.lavaTextEl.textContent = `${snap.lavaGap} ${unit}`;
    const ratio = Math.max(0, Math.min(1, snap.lavaGap / snap.maxLavaGap));
    this.lavaBarEl.style.transform = `scaleX(${ratio})`;
    this.vignetteEl.style.opacity = ratio < 0.35 ? String((0.35 - ratio) * 2.5) : '0';

    this.biomeEl.textContent = `🌋 ${this.isEn ? snap.biome.nameEn : snap.biome.nameRu}`;
    this.soundBtn.textContent = snap.soundMuted ? '🔇' : '🔊';
    this.musicBtn.textContent = snap.musicMuted ? '✕' : '♪';

    // Boss HP Bar
    this.bossBarEl.classList.toggle('visible', snap.dragon.active);
    if (snap.dragon.active) {
      this.bossTitleEl.textContent = this.isEn
        ? `🐉 LAVA DRAGON LV.${snap.dragon.level}`
        : `🐉 ЛАВОВЫЙ ДРАКОН LV.${snap.dragon.level}`;
      this.bossHpTextEl.textContent = `${snap.dragon.hp} / ${snap.dragon.maxHp} HP`;
      const hpPct = Math.max(0, (snap.dragon.hp / Math.max(1, snap.dragon.maxHp)) * 100);
      this.bossFillEl.style.width = `${hpPct}%`;

      if (snap.dragon.attackWarningLane !== null) {
        const laneName =
          snap.dragon.attackWarningLane === -1
            ? this.isEn
              ? '◀ LEFT TRACK!'
              : '◀ ОГОНЬ ПО ЛЕВОЙ!'
            : snap.dragon.attackWarningLane === 1
              ? this.isEn
                ? 'RIGHT TRACK ▶!'
                : 'ОГОНЬ ПО ПРАВОЙ ▶!'
              : this.isEn
                ? '▲ CENTER TRACK!'
                : '▲ ОГОНЬ ПО ЦЕНТРУ!';
        this.bossTipEl.textContent = `🔥 ${laneName} • ${this.isEn ? 'F/Click to deflect!' : 'Жми F/Клик чтобы отбить!'}`;
        this.bossTipEl.style.color = '#fbbf24';
      } else {
        this.bossTipEl.textContent = this.isEn
          ? '⚔ Press F/Click to deflect fireballs or grab blue plasma orbs!'
          : '⚔ Отбивай огненные шары (F/Клик) или собирай синие сферы!';
        this.bossTipEl.style.color = '#67e8f9';
      }
    }

    // Race tracker bar
    this.raceBarEl.classList.toggle('visible', snap.race.active && !snap.dragon.active);
    if (snap.race.active) {
      this.racePlaceEl.textContent = this.isEn
        ? `🏁 PLACE: ${snap.race.placement} / ${snap.race.totalRacers}`
        : `🏁 МЕСТО: ${snap.race.placement} / ${snap.race.totalRacers}`;
      this.raceTimeEl.textContent = formatRunnerTime(snap.race.elapsedMs);
      this.raceTrackEl.innerHTML = snap.race.racers
        .map((r) => {
          const left = Math.max(2, Math.min(98, r.progress * 100));
          return `<div class="s25-race-dot ${r.isPlayer ? 'player' : ''}" style="left:${left}%;background:${r.color}" title="${r.name}"></div>`;
        })
        .join('');
    }

    // Active PowerUps list
    this.powerUpsEl.innerHTML = snap.activePowerUps
      .map((pu) => {
        const meta = POWERUP_META[pu.kind];
        const pct = Math.max(0, Math.min(100, (pu.remainingMs / pu.durationMs) * 100));
        return `
          <div class="s25-pu-badge" style="border-color:${meta.color}">
            <span style="font-size:16px">${meta.icon}</span>
            <span style="font-size:11px;font-weight:800;color:${meta.color};min-width:64px">${this.isEn ? meta.en : meta.ru}</span>
            <div class="s25-pu-bar-bg">
              <div class="s25-pu-bar" style="width:${pct}%;background:${meta.color}"></div>
            </div>
          </div>
        `;
      })
      .join('');

    if (snap.state === 'running') {
      this.modalEl.classList.add('hidden');
      this.lastStateRendered = 'running';
      return;
    }

    this.modalEl.classList.remove('hidden');
    if (this.lastStateRendered !== snap.state || this.lastModeRendered !== snap.mode) {
      this.lastStateRendered = snap.state;
      this.lastModeRendered = snap.mode;
      this.leaderboardTab = snap.mode;
      this.renderModalCard(snap);
      this.renderLeaderboardCard();
    }
  }

  private renderLeaderboardCard(): void {
    const entries = getRunnerLeaderboard(this.leaderboardTab);
    const medals = ['🥇', '🥈', '🥉'];
    const unit = this.isEn ? 'm' : 'м';

    const listHtml =
      entries.length === 0
        ? `<div class="s25-lb-empty">${
            this.isEn
              ? 'No records yet.<br>Finish a run to claim #1!'
              : 'Рекордов пока нет.<br>Сделай первый забег и займи 1 место!'
          }</div>`
        : `<ul class="s25-lb-list">
            ${entries
              .map((entry, idx) => {
                const pos = medals[idx] ?? `${idx + 1}.`;
                const val =
                  this.leaderboardTab === 'endless'
                    ? `${entry.distance}${unit}${entry.dragons > 0 ? ` 🐉${entry.dragons}` : ''}`
                    : `#${entry.placement ?? 1} · ${formatRunnerTime(entry.timeMs)}`;
                return `
                  <li class="s25-lb-row ${idx === 0 ? 'top1' : ''}">
                    <span class="s25-lb-name">${pos} ${this.escapeHtml(entry.name)}</span>
                    <span class="s25-lb-val">${val}</span>
                  </li>
                `;
              })
              .join('')}
          </ul>`;

    this.lbCardEl.innerHTML = `
      <h3 class="s25-lb-title">🏆 ${this.isEn ? 'TOP 10 • 2.5D' : 'ТОП 10 • 2.5D'}</h3>
      <div class="s25-lb-tabs">
        <button type="button" class="s25-lb-tab ${this.leaderboardTab === 'endless' ? 'active' : ''}" data-lb-tab="endless">
          🌋 ${this.isEn ? 'ENDLESS' : 'МЕТРЫ'}
        </button>
        <button type="button" class="s25-lb-tab ${this.leaderboardTab === 'race' ? 'active' : ''}" data-lb-tab="race">
          🏁 ${this.isEn ? 'BOT RACE' : 'ГОНКИ'}
        </button>
      </div>
      ${listHtml}
    `;

    this.lbCardEl.querySelectorAll<HTMLButtonElement>('[data-lb-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.lbTab as RunnerMode;
        if (next && next !== this.leaderboardTab) {
          this.leaderboardTab = next;
          this.renderLeaderboardCard();
        }
      });
    });
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private renderModalCard(snap: RunnerHudSnapshot): void {
    const unit = this.isEn ? 'm' : 'м';
    const currentName = this.escapeHtml(getRunnerPlayerName());

    if (snap.state === 'ready') {
      this.cardEl.innerHTML = `
        <div class="s25-badge">ESCAPE LAVA 2.5D • SUBWAY EDITION</div>
        <h2 class="s25-title">${this.isEn ? 'VOLCANO SURFER' : 'ПОБЕГ ОТ ЛАВЫ 2.5D'}</h2>

        <div class="s25-mode-switch">
          <button type="button" class="s25-mode-btn ${snap.mode === 'endless' ? 'active' : ''}" data-select-mode="endless">
            <strong>🌋 ${this.isEn ? 'ENDLESS + DRAGON' : 'БЕСКОНЕЧНЫЙ'}</strong>
            <span>${this.isEn ? 'Dragon Boss at 500m!' : 'Босс Дракон на 500 м!'}</span>
          </button>
          <button type="button" class="s25-mode-btn ${snap.mode === 'race' ? 'active' : ''}" data-select-mode="race">
            <strong>🏁 ${this.isEn ? 'BOT RACE (650m)' : 'ГОНКА С БОТАМИ'}</strong>
            <span>${this.isEn ? 'Beat 3 rival bots!' : 'Обгони 3 ботов до финиша!'}</span>
          </button>
        </div>

        <div class="s25-name-row">
          <label for="s25-player-name">${this.isEn ? 'Runner:' : 'Имя игрока:'}</label>
          <input id="s25-player-name" class="s25-name-input" maxlength="14" value="${currentName}" />
        </div>

        <div class="s25-legend">
          <div class="s25-legend-item">
            <strong>◀ ▶ / A D</strong>
            ${this.isEn ? 'Switch between 3 tracks' : 'Прыгай между 3 дорожками'}
          </div>
          <div class="s25-legend-item">
            <strong>▲ / W / Space & ▼ / S</strong>
            ${this.isEn ? 'Jump trains · Roll under arches' : 'Прыжок на поезда · Перекат'}
          </div>
          <div class="s25-legend-item">
            <strong>B / Q / 2×Space 🛹</strong>
            ${this.isEn ? 'Activate Hover-Skateboard!' : 'Включить Ховер-Скейтборд!'}
          </div>
          <div class="s25-legend-item">
            <strong>F / Shift / Click ⚔</strong>
            ${this.isEn ? 'Slash zombies & deflect Dragon fire!' : 'Руби зомби и отбивай огонь Дракона!'}
          </div>
        </div>
        <div class="s25-btn-row">
          <button class="s25-primary-btn" type="button" data-modal-action="start">
            🔥 ${this.isEn ? 'RUN!' : 'ПОГНАЛИ!'}
          </button>
          <button class="s25-secondary-btn" type="button" data-modal-action="exit">
            ${this.isEn ? '← MENU' : '← В МЕНЮ'}
          </button>
        </div>
      `;
    } else if (snap.state === 'paused') {
      this.cardEl.innerHTML = `
        <div class="s25-badge">${this.isEn ? 'PAUSED' : 'ПАУЗА'}</div>
        <h2 class="s25-title">${this.isEn ? 'THE LAVA WAITS' : 'ЛАВА ЖДЁТ!'}</h2>
        <p class="s25-subtitle">${snap.distance} ${unit} • 🪙 ${snap.coins} • 🛹 ${snap.skateboardsLeft}</p>
        <div class="s25-btn-row">
          <button class="s25-primary-btn" type="button" data-modal-action="resume">
            ▶ ${this.isEn ? 'RESUME' : 'ПРОДОЛЖИТЬ'}
          </button>
          <button class="s25-secondary-btn" type="button" data-modal-action="start">
            ↻ ${this.isEn ? 'RESTART' : 'ЗАНОВО'}
          </button>
          <button class="s25-secondary-btn" type="button" data-modal-action="exit">
            ${this.isEn ? '← MENU' : '← В МЕНЮ'}
          </button>
        </div>
      `;
    } else {
      const isRaceWin = snap.race.active && snap.race.finished;
      const badgeText = isRaceWin
        ? snap.race.won
          ? this.isEn
            ? '🏆 RACE CHAMPION!'
            : '🏆 ЧЕМПИОН ГОНКИ!'
          : this.isEn
            ? `🏁 FINISHED #${snap.race.placement}!`
            : `🏁 ФИНИШ: ${snap.race.placement} МЕСТО!`
        : snap.isNewRecord
          ? this.isEn
            ? '🏆 NEW RECORD!'
            : '🏆 НОВЫЙ РЕКОРД!'
          : this.isEn
            ? 'CAUGHT BY LAVA!'
            : 'ЛАВА ДОГНАЛА!';

      const headline = isRaceWin
        ? snap.race.won
          ? this.isEn
            ? 'YOU BEAT ALL BOTS!'
            : 'ТЫ ОБОГНАЛ ВСЕХ БОТОВ!'
          : this.isEn
            ? `PLACE ${snap.race.placement} OF ${snap.race.totalRacers}`
            : `МЕСТО ${snap.race.placement} ИЗ ${snap.race.totalRacers}`
        : snap.isNewRecord
          ? this.isEn
            ? 'AWESOME RUN!'
            : 'КРУТОЙ РЕКОРД!'
          : this.isEn
            ? 'TRY AGAIN!'
            : 'ПОПРОБУЙ ЕЩЁ!';

      this.cardEl.innerHTML = `
        <div class="s25-badge">${badgeText}</div>
        <h2 class="s25-title">${headline}</h2>
        <div class="s25-result-grid">
          <div class="s25-result-box">
            <span>${isRaceWin ? (this.isEn ? 'Race Time' : 'Время гонки') : this.isEn ? 'Distance' : 'Дистанция'}</span>
            <strong style="color:#67e8f9">${isRaceWin ? formatRunnerTime(snap.race.elapsedMs) : `${snap.distance} ${unit}`}</strong>
          </div>
          <div class="s25-result-box">
            <span>${this.isEn ? 'Coins Earned' : 'Заработано'}</span>
            <strong>+${snap.coins} 🪙</strong>
          </div>
          <div class="s25-result-box">
            <span>${this.isEn ? 'Dragons Slain' : 'Драконов побеждено'}</span>
            <strong style="color:#fb923c">🐉 ${snap.dragonsDefeated}</strong>
          </div>
          <div class="s25-result-box">
            <span>${this.isEn ? 'Zombies Slashed' : 'Зомби срублено'}</span>
            <strong style="color:#4ade80">⚔ ${snap.zombiesSlashed}</strong>
          </div>
        </div>

        <div class="s25-mode-switch" style="margin-bottom:12px">
          <button type="button" class="s25-mode-btn ${snap.mode === 'endless' ? 'active' : ''}" data-select-mode="endless">
            <strong>🌋 ${this.isEn ? 'ENDLESS' : 'БЕСКОНЕЧНЫЙ'}</strong>
            <span>${this.isEn ? 'Dragon at 500m' : 'Дракон 500м'}</span>
          </button>
          <button type="button" class="s25-mode-btn ${snap.mode === 'race' ? 'active' : ''}" data-select-mode="race">
            <strong>🏁 ${this.isEn ? 'BOT RACE' : 'ГОНКА С БОТАМИ'}</strong>
            <span>${this.isEn ? '650m Sprint' : 'Спринт 650м'}</span>
          </button>
        </div>

        <p class="s25-subtitle" style="margin:0 0 12px">
          ${this.isEn ? 'Bank:' : 'Банк монет:'} <strong style="color:#ffd166">🪙 ${snap.bankCoins}</strong>
        </p>
        <div class="s25-btn-row">
          <button class="s25-primary-btn" type="button" data-modal-action="start">
            🔥 ${this.isEn ? 'PLAY AGAIN' : 'ЕЩЁ РАЗ!'}
          </button>
          <button class="s25-secondary-btn" type="button" data-modal-action="exit">
            ${this.isEn ? '← MENU' : '← В МЕНЮ'}
          </button>
        </div>
      `;
    }

    const nameInput = this.cardEl.querySelector<HTMLInputElement>('#s25-player-name');
    if (nameInput) {
      nameInput.addEventListener('change', () => {
        saveRunnerPlayerName(nameInput.value);
      });
      nameInput.addEventListener('input', () => {
        saveRunnerPlayerName(nameInput.value);
      });
    }

    this.cardEl.querySelectorAll<HTMLButtonElement>('[data-select-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.selectMode as RunnerMode;
        if (!nextMode) return;
        this.leaderboardTab = nextMode;
        this.engine.setMode(nextMode);
        if (this.latestSnapshot) {
          this.renderModalCard({ ...this.latestSnapshot, mode: nextMode });
          this.renderLeaderboardCard();
        }
      });
    });

    this.cardEl.querySelector('[data-modal-action="start"]')?.addEventListener('click', () => {
      if (nameInput) saveRunnerPlayerName(nameInput.value);
      this.engine.startRun();
    });
    this.cardEl.querySelector('[data-modal-action="resume"]')?.addEventListener('click', () => {
      this.engine.resume();
    });
    this.cardEl.querySelector('[data-modal-action="exit"]')?.addEventListener('click', () => {
      this.close();
    });
  }

  public close(): void {
    this.closeInternal(true);
  }

  /** Hub-driven close: stops the engine and hides the overlay without re-firing onExit. */
  public closeFromHub(): void {
    this.closeInternal(false);
  }

  public setEngineMode(mode: RunnerMode): void {
    this.engine.setMode(mode);
  }

  private closeInternal(notifyExit: boolean): void {
    if (this.closing) return;
    this.closing = true;
    this.engine.destroy();
    this.root.remove();
    if (activeOverlay === this) activeOverlay = null;
    if (notifyExit) {
      this.onExit();
    } else {
      const gameContainer = document.getElementById('game-container');
      if (gameContainer) gameContainer.style.visibility = 'visible';
    }
  }
}

/**
 * Open the 2.5D runner. New form: (mode, onExit). Legacy form (onExit) still
 * works so existing callers/deep links keep launching in endless mode.
 */
export function openSubwayRunner25D(mode?: RunnerMode | (() => void), onExit?: () => void): void {
  const resolvedMode: RunnerMode | undefined = typeof mode === 'string' ? mode : undefined;
  const resolvedExit = typeof mode === 'function' ? mode : onExit;
  if (activeOverlay) {
    if (resolvedMode) activeOverlay.setEngineMode(resolvedMode);
    return;
  }
  const gameContainer = document.getElementById('game-container');
  if (gameContainer) gameContainer.style.visibility = 'hidden';

  activeOverlay = new SubwayRunnerOverlay(
    () => {
      if (gameContainer) gameContainer.style.visibility = 'visible';
      resolvedExit?.();
    },
    resolvedMode
  );
}

/** Stop the engine and hide the overlay (hub return path; safe when already closed). */
export function closeSubwayRunner25D(): void {
  activeOverlay?.closeFromHub();
}

export function isSubwayRunnerOpen(): boolean {
  return activeOverlay !== null;
}
