import { ArmorTier, PowerUpKind } from '../types';
import { getAudioPrefs, setAudioPrefs } from '../utils';

interface MusicNote {
  frequency: number;
  time: number;
  duration: number;
  volume: number;
  type: OscillatorType;
}

export class SoundEngine {
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private soundMuted: boolean;
  private musicMuted: boolean;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private step = 0;
  private dangerLevel = 0;
  private paused = false;

  constructor() {
    const prefs = getAudioPrefs();
    this.soundMuted = prefs.soundMuted;
    this.musicMuted = prefs.musicMuted;
  }

  unlock(): void {
    if (!this.context) {
      const AudioContextCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) {
        return;
      }

      this.context = new AudioContextCtor();
      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = 0.82;
      this.masterGain.connect(this.context.destination);

      this.sfxGain = this.context.createGain();
      this.sfxGain.gain.value = this.soundMuted ? 0 : 0.72;
      this.sfxGain.connect(this.masterGain);

      this.musicFilter = this.context.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 1200;
      this.musicFilter.Q.value = 1.2;
      this.musicFilter.connect(this.masterGain);

      this.musicGain = this.context.createGain();
      this.musicGain.gain.value = this.musicMuted ? 0 : 0.34;
      this.musicGain.connect(this.musicFilter);
    }

    if (this.context.state === 'suspended') {
      void this.context.resume();
    }
  }

  setSoundMuted(muted: boolean): void {
    this.soundMuted = muted;
    setAudioPrefs(this.soundMuted, this.musicMuted);
    if (this.context && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.context.currentTime, 0.015);
    }
  }

  setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    setAudioPrefs(this.soundMuted, this.musicMuted);
    if (muted) {
      this.stopMusic();
    } else if (this.context && this.musicGain) {
      this.musicGain.gain.setTargetAtTime(
        this.paused ? 0.09 : 0.34,
        this.context.currentTime,
        0.03
      );
    }
  }

  isSoundMuted(): boolean {
    return this.soundMuted;
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  playJump(): void {
    this.tone(260, 0.13, 'square', 0.14, 0, 520);
    this.tone(130, 0.08, 'triangle', 0.08, 0, 210);
  }

  playAirJump(): void {
    this.tone(360, 0.12, 'square', 0.13, 0, 720);
    this.tone(720, 0.08, 'sine', 0.07, 0.035, 980);
  }

  playWallJump(): void {
    this.noise(0.055, 0.08, 900);
    this.tone(310, 0.11, 'sawtooth', 0.11, 0, 590);
  }

  playBounce(): void {
    this.tone(220, 0.18, 'sine', 0.15, 0, 610);
    this.tone(440, 0.1, 'triangle', 0.08, 0.025, 760);
  }

  playLand(): void {
    this.noise(0.04, 0.12, 500);
    this.tone(105, 0.07, 'triangle', 0.11, 0, 70);
  }

  playCoin(combo = 1): void {
    const pentatonic = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
    const interval = pentatonic[Math.min(Math.max(combo - 1, 0), pentatonic.length - 1)];
    const frequency = 660 * Math.pow(2, interval / 12);
    this.tone(frequency, 0.09, 'square', 0.11, 0, frequency * 1.4);
    this.tone(frequency * 2, 0.12, 'sine', 0.07, 0.025, frequency * 2.05);
  }

  playHeart(): void {
    this.tone(420, 0.12, 'sine', 0.11, 0, 620);
    this.tone(630, 0.16, 'sine', 0.1, 0.08, 840);
  }

  playPowerUp(kind: PowerUpKind): void {
    if (kind === 'shield') {
      this.tone(260, 0.24, 'triangle', 0.12, 0, 520);
      this.tone(520, 0.2, 'sine', 0.09, 0.06, 780);
    } else if (kind === 'magnet') {
      this.tone(360, 0.1, 'sawtooth', 0.09, 0, 260);
      this.tone(260, 0.1, 'sawtooth', 0.09, 0.09, 460);
      this.tone(460, 0.15, 'square', 0.08, 0.18, 690);
    } else {
      this.tone(980, 0.18, 'sine', 0.1, 0, 390);
      this.noise(0.14, 0.045, 4200);
    }
  }

  playPortal(): void {
    this.tone(180, 0.22, 'sawtooth', 0.09, 0, 720);
    this.tone(720, 0.18, 'sine', 0.08, 0.05, 240);
    this.noise(0.16, 0.04, 1800);
  }

  playCrumble(): void {
    this.noise(0.16, 0.13, 700);
    this.tone(120, 0.12, 'triangle', 0.08, 0, 70);
  }

  playHurt(): void {
    this.tone(250, 0.16, 'sawtooth', 0.16, 0, 110);
    this.noise(0.11, 0.12, 900);
  }

  playShieldBreak(): void {
    this.tone(740, 0.12, 'square', 0.1, 0, 260);
    this.noise(0.18, 0.11, 2600);
  }

  playCountdown(isGo = false): void {
    if (isGo) {
      this.tone(660, 0.22, 'square', 0.13, 0, 990);
      this.tone(990, 0.25, 'sine', 0.11, 0.04, 1320);
    } else {
      this.tone(440, 0.11, 'square', 0.11);
    }
  }

  playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.tone(frequency, 0.22, 'square', 0.1, index * 0.095, frequency);
      this.tone(frequency * 2, 0.2, 'sine', 0.045, index * 0.095, frequency * 2);
    });
    this.tone(1318.5, 0.45, 'sine', 0.1, 0.42, 1568);
  }

  playLose(): void {
    const notes = [392, 329.63, 261.63, 196];
    notes.forEach((frequency, index) => {
      this.tone(frequency, 0.22, 'sawtooth', 0.09, index * 0.13, frequency * 0.88);
    });
    this.noise(0.4, 0.06, 420);
  }

  playUiClick(): void {
    this.tone(720, 0.045, 'square', 0.07, 0, 920);
  }

  playUiHover(): void {
    this.tone(520, 0.035, 'sine', 0.035, 0, 590);
  }

  playBuy(): void {
    this.playCoin(5);
    this.tone(880, 0.18, 'sine', 0.08, 0.09, 1174);
  }

  playSwordSwing(): void {
    this.noise(0.09, 0.09, 2400);
    this.tone(760, 0.07, 'sawtooth', 0.055, 0, 260);
  }

  playAxeSwing(): void {
    this.noise(0.14, 0.13, 1300);
    this.tone(170, 0.18, 'sawtooth', 0.13, 0, 72);
    this.tone(74, 0.11, 'triangle', 0.11, 0.05, 48);
  }

  playCrit(): void {
    this.tone(1180, 0.09, 'square', 0.09, 0, 1560);
    this.tone(720, 0.12, 'sawtooth', 0.07, 0.03, 340);
    this.noise(0.08, 0.1, 3800, 0.012);
  }

  playBurn(): void {
    this.noise(0.34, 0.12, 2600);
    this.noise(0.18, 0.07, 700, 0.05);
    this.tone(190, 0.2, 'sawtooth', 0.045, 0, 120);
  }

  playLootChest(): void {
    [523, 659, 784, 1046].forEach((frequency, index) => {
      this.tone(frequency, 0.18, 'triangle', 0.09, index * 0.07, frequency * 1.2);
    });
    this.noise(0.1, 0.04, 4200, 0.25);
  }

  playZombieStomp(): void {
    this.tone(210, 0.12, 'square', 0.13, 0, 92);
    this.tone(92, 0.08, 'triangle', 0.1, 0.04, 58);
    this.noise(0.09, 0.1, 650, 0.015);
  }

  playZombieDefeat(): void {
    this.tone(330, 0.09, 'square', 0.1, 0, 620);
    this.tone(620, 0.13, 'square', 0.08, 0.07, 180);
    this.noise(0.14, 0.09, 1500, 0.02);
  }

  playArmorHit(tier: ArmorTier): void {
    if (tier === 'paper') {
      this.noise(0.08, 0.11, 3200);
      this.tone(520, 0.05, 'triangle', 0.04, 0, 390);
    } else if (tier === 'copper' || tier === 'iron') {
      this.tone(
        tier === 'copper' ? 420 : 520,
        0.12,
        'square',
        0.1,
        0,
        tier === 'copper' ? 260 : 340
      );
      this.noise(0.08, 0.07, 2100);
    } else {
      this.tone(880, 0.15, 'sine', 0.1, 0, 1320);
      this.tone(1320, 0.12, 'sine', 0.065, 0.04, 1760);
      this.noise(0.05, 0.035, 4200);
    }
  }

  startMusic(): void {
    if (this.musicMuted) {
      return;
    }
    this.unlock();
    if (!this.context || this.musicTimer !== null) {
      return;
    }

    this.step = 0;
    this.nextStepTime = this.context.currentTime + 0.06;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 60);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  setDangerLevel(level: number): void {
    this.dangerLevel = Math.max(0, Math.min(1, level));
    if (this.context && this.musicFilter) {
      const frequency = 1100 + this.dangerLevel * 3300;
      this.musicFilter.frequency.setTargetAtTime(frequency, this.context.currentTime, 0.18);
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.context && this.musicGain && !this.musicMuted) {
      this.musicGain.gain.setTargetAtTime(paused ? 0.09 : 0.34, this.context.currentTime, 0.04);
    }
  }

  private scheduleMusic(): void {
    if (!this.context || this.musicMuted || this.context.state === 'suspended') {
      return;
    }

    const lookahead = 0.14;
    while (this.nextStepTime < this.context.currentTime + lookahead) {
      const bpm = 124 + this.dangerLevel * 28;
      const stepDuration = 60 / bpm / 4;
      this.scheduleMusicStep(this.step, this.nextStepTime, stepDuration);
      this.nextStepTime += stepDuration;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleMusicStep(step: number, time: number, stepDuration: number): void {
    const barStep = step % 16;
    const bassline = [55, 55, 0, 55, 65.41, 0, 55, 0, 49, 49, 0, 49, 58.27, 0, 73.42, 0];
    const bassFrequency = bassline[barStep];
    if (bassFrequency > 0) {
      this.musicTone({
        frequency: bassFrequency,
        time,
        duration: stepDuration * 0.82,
        volume: 0.23,
        type: 'sawtooth',
      });
    }

    const chordRoots = [220, 174.61, 196, 246.94];
    const root = chordRoots[Math.floor(step / 16) % chordRoots.length];
    const arpeggio = [1, 1.1892, 1.4983, 2];
    if (step % 2 === 0) {
      const index = (step / 2 + Math.floor(step / 16)) % arpeggio.length;
      this.musicTone({
        frequency: root * arpeggio[index] * (this.dangerLevel > 0.65 ? 2 : 1),
        time: time + 0.01,
        duration: stepDuration * 0.55,
        volume: 0.045 + this.dangerLevel * 0.035,
        type: 'square',
      });
    }

    if (barStep === 0 || barStep === 4 || barStep === 8 || barStep === 12) {
      this.musicKick(time);
    }
    if (barStep % 2 === 1) {
      this.musicNoise(time, 0.025, 0.018 + this.dangerLevel * 0.018, 6200);
    }
    if (barStep === 14 && this.dangerLevel > 0.35) {
      this.musicNoise(time, 0.09, 0.035, 2800);
    }
  }

  private musicTone(note: MusicNote): void {
    if (!this.context || !this.musicGain) {
      return;
    }
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = note.type;
    oscillator.frequency.setValueAtTime(note.frequency, note.time);
    gain.gain.setValueAtTime(0.0001, note.time);
    gain.gain.exponentialRampToValueAtTime(note.volume, note.time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, note.time + note.duration);
    oscillator.connect(gain);
    gain.connect(this.musicGain);
    oscillator.start(note.time);
    oscillator.stop(note.time + note.duration + 0.03);
  }

  private musicKick(time: number): void {
    if (!this.context || !this.musicGain) {
      return;
    }
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(130, time);
    oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.09);
    gain.gain.setValueAtTime(0.22, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    oscillator.connect(gain);
    gain.connect(this.musicGain);
    oscillator.start(time);
    oscillator.stop(time + 0.13);
  }

  private musicNoise(time: number, duration: number, volume: number, frequency: number): void {
    if (!this.context || !this.musicGain) {
      return;
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.getNoiseBuffer();
    filter.type = 'highpass';
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    source.start(time);
    source.stop(time + duration + 0.02);
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    endFrequency?: number
  ): void {
    if (this.soundMuted) {
      return;
    }
    this.unlock();
    if (!this.context || !this.sfxGain) {
      return;
    }

    try {
      const start = this.context.currentTime + delay;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFrequency),
          start + duration
        );
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(this.sfxGain);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    } catch {
      // AudioContext edge errors must never interrupt gameplay or UI.
    }
  }

  private noise(duration: number, volume: number, frequency: number, delay = 0): void {
    if (this.soundMuted) {
      return;
    }
    this.unlock();
    if (!this.context || !this.sfxGain) {
      return;
    }

    try {
      const start = this.context.currentTime + delay;
      const source = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      source.buffer = this.getNoiseBuffer();
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      source.start(start);
      source.stop(start + duration + 0.02);
    } catch {
      // AudioContext edge errors must never interrupt gameplay or UI.
    }
  }

  private getNoiseBuffer(): AudioBuffer {
    if (!this.context) {
      throw new Error('AudioContext is not initialized');
    }
    if (!this.noiseBuffer) {
      const length = this.context.sampleRate;
      this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let index = 0; index < length; index++) {
        data[index] = Math.random() * 2 - 1;
      }
    }
    return this.noiseBuffer;
  }
}

export const soundEngine = new SoundEngine();
