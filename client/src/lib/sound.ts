// Web Audio API による効果音・アンビエントBGMシンセサイザー（外部音声ファイル不要）

const SE_MUTE_KEY = 'socratesla_se_muted';
const BGM_ENABLED_KEY = 'socratesla_bgm_enabled';

class SoundManager {
  private ctx: AudioContext | null = null;
  private seMuted: boolean;
  private bgmEnabled: boolean;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;

  constructor() {
    this.seMuted = localStorage.getItem(SE_MUTE_KEY) === 'true';
    this.bgmEnabled = localStorage.getItem(BGM_ENABLED_KEY) === 'true';
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume = 0.12,
    delay = 0,
    endFreq?: number
  ) {
    if (this.seMuted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  isSeMuted(): boolean {
    return this.seMuted;
  }

  isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  setSeMuted(muted: boolean) {
    this.seMuted = muted;
    localStorage.setItem(SE_MUTE_KEY, String(muted));
  }

  setBgmEnabled(enabled: boolean) {
    this.bgmEnabled = enabled;
    localStorage.setItem(BGM_ENABLED_KEY, String(enabled));
    if (enabled) {
      this.startBgm();
    } else {
      this.stopBgm();
    }
  }

  startBgm() {
    if (!this.bgmEnabled || this.bgmTimer) return;
    const ctx = this.getContext();
    if (!ctx) return;

    // 古代ギリシャ〜バロック風の落ち着いたアルペジオ（Dマイナー進行）
    const notes = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 440.0, 261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 220.0];
    this.bgmTimer = setInterval(() => {
      if (!this.bgmEnabled) return;
      const c = this.getContext();
      if (!c || c.state !== 'running') return;
      const freq = notes[this.bgmStep % notes.length];
      this.bgmStep += 1;

      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.035, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    }, 460);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  /** ユーザー操作時にBGM設定がONなら自動開始する */
  ensureBgmRunning() {
    if (this.bgmEnabled && !this.bgmTimer) {
      this.startBgm();
    }
  }

  playSelect() {
    this.ensureBgmRunning();
    this.playTone(660, 0.06, 'triangle', 0.08, 0, 820);
  }

  playTurnStart() {
    this.playTone(523.25, 0.12, 'sine', 0.09, 0);
    this.playTone(659.25, 0.18, 'sine', 0.09, 0.09);
  }

  playSummon(totalStats = 2500) {
    this.ensureBgmRunning();
    if (totalStats >= 3600) {
      // 超強豪キメラ：地響き＋雷鳴ファンファーレ
      this.playTone(98, 0.45, 'sawtooth', 0.11, 0, 146.83);
      this.playTone(196, 0.42, 'sawtooth', 0.09, 0.04, 293.66);
      this.playTone(392, 0.38, 'triangle', 0.12, 0.1);
      this.playTone(587.33, 0.45, 'sine', 0.12, 0.16);
      this.playTone(783.99, 0.52, 'triangle', 0.12, 0.22);
    } else {
      // 標準召喚和音
      this.playTone(196, 0.28, 'sawtooth', 0.08, 0, 293.66);
      this.playTone(293.66, 0.32, 'triangle', 0.12, 0.05);
      this.playTone(440, 0.35, 'triangle', 0.11, 0.11);
      this.playTone(587.33, 0.42, 'sine', 0.12, 0.16);
    }
  }

  playUrgentTick() {
    this.playTone(987.77, 0.05, 'sine', 0.05, 0);
  }

  playReaction() {
    this.playTone(880, 0.06, 'sine', 0.06, 0, 1174.66);
  }

  playIntercept() {
    this.ensureBgmRunning();
    // 剣戟のような鋭い立ち上がり
    this.playTone(880, 0.09, 'square', 0.07, 0, 440);
    this.playTone(587.33, 0.22, 'sawtooth', 0.08, 0.07, 783.99);
  }

  playVictory() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this.playTone(f, 0.22, 'triangle', 0.11, idx * 0.07);
    });
  }

  playDefeat() {
    this.playTone(349.23, 0.18, 'sawtooth', 0.08, 0, 293.66);
    this.playTone(261.63, 0.35, 'triangle', 0.1, 0.14, 196);
  }

  playDraw() {
    this.playTone(440, 0.16, 'sine', 0.09, 0);
    this.playTone(440, 0.22, 'sine', 0.08, 0.16);
  }

  playSteal() {
    this.playTone(783.99, 0.1, 'sine', 0.1, 0);
    this.playTone(1046.5, 0.18, 'triangle', 0.11, 0.08);
  }

  playHallOfFame() {
    // 殿堂入りの壮大なファンファーレ
    const seq = [
      { f: 392.0, d: 0.14, t: 0 },
      { f: 523.25, d: 0.14, t: 0.11 },
      { f: 659.25, d: 0.16, t: 0.22 },
      { f: 783.99, d: 0.45, t: 0.34 },
      { f: 1046.5, d: 0.55, t: 0.42 },
    ];
    seq.forEach(n => this.playTone(n.f, n.d, 'triangle', 0.12, n.t));
  }

  playGameOver(won: boolean) {
    if (won) {
      this.playHallOfFame();
    } else {
      this.playDefeat();
    }
  }
}

export const soundManager = new SoundManager();
