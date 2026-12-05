/**
 * Procedural Web Audio Engine for Gensokyo Ante
 * Zero external audio assets — synthesizes Touhou-inspired BGM (incl. ZUN-pet brass lead)
 * and escalating pitch Balatro × Danmaku SFX.
 */

export type BgmMode = 'none' | 'title' | 'stage' | 'boss' | 'shop';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private bgmVol = 0.34;
  private sfxVol = 0.65;
  private muted = false;
  private unlocked = false;

  private mode: BgmMode = 'none';
  private timerId: number | null = null;
  private step = 0;
  private nextNoteTime = 0;

  public unlock(): void {
    if (this.unlocked && this.ctx?.state === 'running') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      // Subtle atmospheric shrine echo delay
      this.delayNode = this.ctx.createDelay(0.6);
      this.delayNode.delayTime.value = 0.21;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.24;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 0.26;

      this.delaySend.connect(this.delayNode);
      this.delayNode.connect(lp);
      lp.connect(fb);
      fb.connect(this.delayNode);
      lp.connect(this.masterGain);

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.applyVolumes();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;

    if (this.mode !== 'none' && this.timerId === null) {
      this.startScheduler();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  public configure(opts: { bgmVolume?: number; sfxVolume?: number; muted?: boolean }): void {
    if (opts.bgmVolume !== undefined) this.bgmVol = opts.bgmVolume;
    if (opts.sfxVolume !== undefined) this.sfxVol = opts.sfxVolume;
    if (opts.muted !== undefined) this.muted = opts.muted;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, now, 0.03);
    this.bgmGain.gain.setTargetAtTime(this.bgmVol * 0.52, now, 0.06);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.02);
  }

  public setBgm(mode: BgmMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.step = 0;
    if (this.ctx && this.unlocked) {
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      if (mode === 'none') {
        this.stopScheduler();
      } else if (this.timerId === null) {
        this.startScheduler();
      }
    }
  }

  private startScheduler(): void {
    if (!this.ctx) return;
    this.stopScheduler();
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.timerId = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.mode === 'none') return;
      const lookahead = 0.14;
      while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
        this.scheduleBgmStep(this.mode, this.step, this.nextNoteTime);
        const stepDur = this.getStepDuration(this.mode);
        this.nextNoteTime += stepDur;
        this.step = (this.step + 1) % 64;
      }
    }, 35);
  }

  private stopScheduler(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private getStepDuration(mode: BgmMode): number {
    // 16th note duration in seconds
    switch (mode) {
      case 'title':
        return 60 / 106 / 4;
      case 'stage':
        return 60 / 142 / 4;
      case 'boss':
        return 60 / 154 / 4;
      case 'shop':
        return 60 / 94 / 4;
      default:
        return 0.125;
    }
  }

  // ---- BGM SYNTH VOICES ----
  private playTone(
    freq: number,
    time: number,
    dur: number,
    vol: number,
    type: OscillatorType,
    dest: AudioNode,
    opts?: {
      detune?: number;
      attack?: number;
      filterHz?: number;
      filterEndHz?: number;
      echo?: number;
      vibrato?: boolean;
    },
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (opts?.detune) osc.detune.setValueAtTime(opts.detune, time);

    if (opts?.vibrato) {
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(6.8, time);
      lfoGain.gain.setValueAtTime(freq * 0.014, time);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(time + 0.04);
      lfo.stop(time + dur + 0.05);
    }

    const gain = this.ctx.createGain();
    const atk = opts?.attack ?? 0.008;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + atk);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    let last: AudioNode = osc;
    if (opts?.filterHz) {
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(opts.filterHz, time);
      if (opts.filterEndHz) {
        flt.frequency.exponentialRampToValueAtTime(opts.filterEndHz, time + dur);
      }
      flt.Q.value = 1.8;
      osc.connect(flt);
      last = flt;
    }

    last.connect(gain);
    gain.connect(dest);
    if (opts?.echo && this.delaySend) {
      const send = this.ctx.createGain();
      send.gain.value = opts.echo * (this.bgmVol * 0.65);
      gain.connect(send);
      send.connect(this.delaySend);
    }

    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  /** Signature Touhou-style ZUN-pet brassy trumpet voice */
  private playZunPet(midi: number, time: number, dur: number, vol: number): void {
    if (!this.bgmGain) return;
    const hz = midiToHz(midi);
    this.playTone(hz, time, dur, vol * 0.62, 'sawtooth', this.bgmGain, {
      detune: -7,
      attack: 0.015,
      filterHz: 3200,
      filterEndHz: 1150,
      echo: 0.45,
      vibrato: true,
    });
    this.playTone(hz, time, dur, vol * 0.45, 'square', this.bgmGain, {
      detune: 8,
      attack: 0.02,
      filterHz: 2400,
      filterEndHz: 900,
      vibrato: true,
    });
  }

  private playDrumKick(time: number, vol: number): void {
    if (!this.ctx || !this.bgmGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(g);
    g.connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  private playDrumHat(time: number, vol: number, open = false): void {
    if (!this.ctx || !this.bgmGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6200 : 8400, time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0008, time + (open ? 0.12 : 0.04));
    src.connect(hp);
    hp.connect(g);
    g.connect(this.bgmGain);
    src.start(time);
    src.stop(time + (open ? 0.14 : 0.05));
  }

  private playDrumSnare(time: number, vol: number): void {
    if (!this.ctx || !this.bgmGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850, time);
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.bgmGain);
    src.start(time);
    src.stop(time + 0.12);
  }

  private scheduleBgmStep(mode: BgmMode, step: number, time: number): void {
    if (!this.bgmGain) return;
    const dur = this.getStepDuration(mode);

    if (mode === 'title') {
      // Mystical D minor Japanese-Gothic shrine bell arpeggio
      const chords = [
        [50, 57, 62, 65, 69], // Dm
        [46, 53, 58, 62, 65], // Bb
        [48, 55, 60, 64, 67], // C
        [45, 52, 57, 61, 64], // A7
      ];
      const bar = Math.floor(step / 16) % 4;
      const beat = step % 16;
      const chord = chords[bar];
      if (beat === 0) {
        this.playTone(midiToHz(chord[0] - 12), time, dur * 15, 0.22, 'triangle', this.bgmGain, {
          attack: 0.08,
          filterHz: 600,
        });
      }
      if (beat % 2 === 0) {
        const idx = [0, 1, 2, 3, 4, 3, 2, 1][(beat / 2) % 8];
        this.playTone(midiToHz(chord[idx]), time, dur * 3.2, 0.11, 'triangle', this.bgmGain, {
          filterHz: 2200,
          echo: 0.5,
        });
      }
      const melody: Record<number, number> = {
        0: 74,
        6: 77,
        8: 76,
        12: 74,
        16: 70,
        22: 74,
        24: 72,
        32: 72,
        38: 76,
        40: 79,
        44: 76,
        48: 73,
        56: 76,
        60: 79,
      };
      if (melody[step]) {
        this.playTone(midiToHz(melody[step]), time, dur * 5.5, 0.14, 'sine', this.bgmGain, {
          attack: 0.015,
          echo: 0.65,
        });
        this.playTone(midiToHz(melody[step] + 12), time, dur * 2.2, 0.04, 'triangle', this.bgmGain, {
          echo: 0.5,
        });
      }
      return;
    }

    if (mode === 'shop') {
      // Cozy Kourindou antique music box (Fmaj7 - Dm7 - Bbmaj7 - C9)
      const prog = [
        [53, 60, 64, 69],
        [50, 57, 60, 65],
        [46, 53, 57, 62],
        [48, 55, 58, 64],
      ];
      const bar = Math.floor(step / 16) % 4;
      const b = step % 16;
      const ch = prog[bar];
      if (b === 0) {
        for (const n of ch) {
          this.playTone(midiToHz(n), time, dur * 12, 0.065, 'sine', this.bgmGain, {
            attack: 0.05,
          });
        }
      }
      if (b % 4 === 2) {
        this.playDrumHat(time, 0.028);
      }
      const box = [72, 0, 76, 0, 77, 0, 81, 0, 79, 0, 77, 0, 76, 0, 72, 0];
      const shift = [0, -3, -5, -2][bar];
      if (box[b] > 0 && (step % 3 !== 1 || b === 0)) {
        this.playTone(midiToHz(box[b] + shift), time, dur * 3.4, 0.09, 'triangle', this.bgmGain, {
          filterHz: 3400,
          echo: 0.5,
        });
      }
      return;
    }

    if (mode === 'stage') {
      // Driving Touhou Stage Theme (Dm - Bb - C - A, 142 BPM)
      const roots = [38, 34, 36, 33];
      const bar = Math.floor(step / 16) % 4;
      const b = step % 16;
      const root = roots[bar];

      // Octave driving bass
      if (b % 2 === 0) {
        const oct = b % 4 === 2 ? 12 : 0;
        this.playTone(midiToHz(root + oct), time, dur * 1.6, 0.22, 'sawtooth', this.bgmGain, {
          filterHz: 780,
          filterEndHz: 260,
        });
      }
      // Piano fast ostinato
      const arpOffsets = [12, 19, 24, 19, 15, 19, 24, 19];
      const third = bar === 1 || bar === 2 ? 16 : bar === 3 ? 16 : 15;
      const off = b % 8 === 4 ? third : arpOffsets[b % 8];
      if (b % 2 === 1) {
        this.playTone(midiToHz(root + off + 12), time, dur * 1.5, 0.08, 'triangle', this.bgmGain, {
          filterHz: 2800,
          echo: 0.25,
        });
      }
      // Drums
      if (b % 4 === 0) this.playDrumKick(time, 0.26);
      if (b === 4 || b === 12) this.playDrumSnare(time, 0.13);
      if (b % 2 === 1) this.playDrumHat(time, 0.045, b === 15);

      // Lead sparkling Touhou melody
      const lead: number[] = [
        74, 0, 77, 0, 81, 0, 77, 79, 76, 0, 74, 0, 72, 0, 69, 0,
        70, 0, 74, 0, 77, 0, 74, 76, 72, 0, 70, 0, 69, 0, 65, 0,
        72, 0, 76, 0, 79, 0, 81, 79, 76, 0, 72, 0, 74, 0, 76, 0,
        73, 0, 76, 0, 81, 0, 79, 77, 76, 0, 73, 0, 69, 0, 73, 0,
      ];
      const n = lead[step];
      if (n > 0) {
        this.playTone(midiToHz(n), time, dur * 2.4, 0.11, 'square', this.bgmGain, {
          filterHz: 2200,
          filterEndHz: 950,
          echo: 0.38,
        });
      }
      return;
    }

    if (mode === 'boss') {
      // Intense Scarlet Boss Theme with ZUN-pet brass! (154 BPM, D harmonic minor)
      const roots = [38, 34, 31, 33]; // Dm - Bb - Gm - A7
      const bar = Math.floor(step / 16) % 4;
      const b = step % 16;
      const root = roots[bar];

      // Rapid 16th-drive bass
      const bassOct = b % 2 === 1 ? 12 : 0;
      this.playTone(midiToHz(root + bassOct), time, dur * 0.95, b % 2 === 0 ? 0.22 : 0.13, 'sawtooth', this.bgmGain, {
        filterHz: 980,
        filterEndHz: 300,
      });

      // Dramatic piano counter-arpeggio
      const third = bar === 1 || bar === 3 ? 4 : 3;
      const chordSeq = [0, third, 7, 12, 7, third, 12, 15];
      const pNote = root + 24 + chordSeq[b % 8];
      this.playTone(midiToHz(pNote), time, dur * 0.9, 0.055, 'triangle', this.bgmGain, {
        filterHz: 3600,
      });

      // Intense percussion
      if (b % 4 === 0 || (bar === 3 && b === 14)) this.playDrumKick(time, 0.3);
      if (b === 4 || b === 12 || (bar === 3 && (b === 13 || b === 15))) {
        this.playDrumSnare(time, 0.17);
      }
      this.playDrumHat(time, b % 2 === 0 ? 0.032 : 0.055, b === 10);

      // ZUN-pet soaring brass lead!
      const zunLead: Array<[number, number]> = [
        [0, 81], [2, 82], [4, 81], [6, 79], [8, 77], [10, 76], [12, 74], [14, 77],
        [16, 82], [18, 86], [20, 84], [22, 82], [24, 81], [26, 77], [28, 74], [30, 77],
        [32, 79], [34, 82], [36, 86], [38, 84], [40, 82], [42, 81], [44, 79], [46, 77],
        [48, 76], [50, 79], [52, 81], [54, 85], [56, 88], [60, 85], [62, 81],
      ];
      for (const [s, m] of zunLead) {
        if (s === step) {
          this.playZunPet(m, time, dur * (s === 56 ? 3.8 : 2.1), 0.145);
          break;
        }
      }
    }
  }

  // ---- TACTILE & TOUHOU SIGNATURE SFX ----
  private ensureSfx(): { ctx: AudioContext; out: AudioNode; now: number } | null {
    if (this.muted) return null;
    if (!this.ctx || !this.sfxGain) {
      this.unlock();
    }
    if (!this.ctx || !this.sfxGain) return null;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return { ctx: this.ctx, out: this.sfxGain, now: this.ctx.currentTime };
  }

  public sfxHover(): void {
    const a = this.ensureSfx();
    if (!a) return;
    this.playTone(920, a.now, 0.032, 0.055, 'triangle', a.out, { filterHz: 2400 });
  }

  public sfxSelect(count = 1): void {
    const a = this.ensureSfx();
    if (!a) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const hz = scale[Math.min(scale.length - 1, Math.max(0, count - 1))];
    this.playTone(hz, a.now, 0.08, 0.16, 'triangle', a.out);
    this.playTone(hz * 1.5, a.now + 0.015, 0.06, 0.07, 'sine', a.out);
  }

  public sfxDeselect(): void {
    const a = this.ensureSfx();
    if (!a) return;
    this.playTone(420, a.now, 0.06, 0.11, 'triangle', a.out);
  }

  public sfxSort(): void {
    const a = this.ensureSfx();
    if (!a) return;
    [520, 660, 790].forEach((hz, i) => {
      this.playTone(hz, a.now + i * 0.028, 0.045, 0.08, 'triangle', a.out);
    });
  }

  public sfxPlay(): void {
    const a = this.ensureSfx();
    if (!a) return;
    const osc = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, a.now);
    osc.frequency.exponentialRampToValueAtTime(620, a.now + 0.11);
    g.gain.setValueAtTime(0.18, a.now);
    g.gain.exponentialRampToValueAtTime(0.001, a.now + 0.13);
    osc.connect(g);
    g.connect(a.out);
    osc.start(a.now);
    osc.stop(a.now + 0.14);
  }

  public sfxDiscard(): void {
    const a = this.ensureSfx();
    if (!a || !this.noiseBuffer) return;
    const src = a.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = a.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, a.now);
    bp.frequency.exponentialRampToValueAtTime(520, a.now + 0.14);
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.18, a.now);
    g.gain.exponentialRampToValueAtTime(0.001, a.now + 0.15);
    src.connect(bp);
    bp.connect(g);
    g.connect(a.out);
    src.start(a.now);
    src.stop(a.now + 0.16);
  }

  /** Escalating pitch Balatro-style chip chime */
  public sfxChip(combo: number): void {
    const a = this.ensureSfx();
    if (!a) return;
    const hz = 460 * Math.pow(1.068, Math.min(combo, 18));
    this.playTone(hz, a.now, 0.11, 0.2, 'triangle', a.out);
    this.playTone(hz * 2, a.now, 0.075, 0.08, 'sine', a.out);
  }

  /** Punchy crimson +Mult pop */
  public sfxMult(combo: number): void {
    const a = this.ensureSfx();
    if (!a) return;
    const hz = 340 * Math.pow(1.072, Math.min(combo, 18));
    this.playTone(hz, a.now, 0.13, 0.22, 'sawtooth', a.out, {
      filterHz: 2400,
      filterEndHz: 700,
    });
    this.playTone(hz * 1.5, a.now + 0.015, 0.11, 0.12, 'triangle', a.out);
  }

  /** Explosive ×Mult harmonic impact */
  public sfxXMult(combo: number): void {
    const a = this.ensureSfx();
    if (!a) return;
    const root = 293.66 * Math.pow(1.065, Math.min(combo, 14));
    [1, 1.25, 1.5, 2].forEach((ratio, idx) => {
      this.playTone(root * ratio, a.now + idx * 0.012, 0.24, 0.13, 'sawtooth', a.out, {
        filterHz: 3800,
        filterEndHz: 900,
        echo: 0.4,
      });
    });
  }

  /** Touhou signature electric GRAZE crackle ("지지직!") */
  public sfxGraze(combo = 0): void {
    const a = this.ensureSfx();
    if (!a || !this.noiseBuffer) return;
    const src = a.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = a.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(5200 + combo * 180, a.now);
    hp.Q.value = 2.4;
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.24, a.now);
    g.gain.exponentialRampToValueAtTime(0.001, a.now + 0.07);
    src.connect(hp);
    hp.connect(g);
    g.connect(a.out);
    src.start(a.now);
    src.stop(a.now + 0.08);
    this.playTone(1760 * Math.pow(1.05, Math.min(combo, 10)), a.now, 0.055, 0.12, 'sine', a.out);
  }

  /** Touhou signature death/hit sound ("피츙-!") */
  public sfxHit(): void {
    const a = this.ensureSfx();
    if (!a) return;
    const osc = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, a.now);
    osc.frequency.exponentialRampToValueAtTime(110, a.now + 0.34);
    g.gain.setValueAtTime(0.22, a.now);
    g.gain.exponentialRampToValueAtTime(0.001, a.now + 0.36);
    const flt = a.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(2200, a.now);
    flt.frequency.exponentialRampToValueAtTime(300, a.now + 0.34);
    osc.connect(flt);
    flt.connect(g);
    g.connect(a.out);
    osc.start(a.now);
    osc.stop(a.now + 0.38);

    if (this.noiseBuffer) {
      const n = a.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const ng = a.ctx.createGain();
      ng.gain.setValueAtTime(0.2, a.now);
      ng.gain.exponentialRampToValueAtTime(0.001, a.now + 0.22);
      n.connect(ng);
      ng.connect(a.out);
      n.start(a.now);
      n.stop(a.now + 0.24);
    }
  }

  /** Yukari boundary balance shimmer */
  public sfxBalance(): void {
    const a = this.ensureSfx();
    if (!a) return;
    [440, 554.37, 659.25, 880, 1108.73].forEach((hz, i) => {
      this.playTone(hz, a.now + i * 0.035, 0.28, 0.14, 'sine', a.out, { echo: 0.6 });
    });
  }

  public sfxTotal(big = false): void {
    const a = this.ensureSfx();
    if (!a) return;
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25];
    notes.forEach((hz, i) => {
      this.playTone(hz, a.now + i * 0.035, big ? 0.38 : 0.2, 0.18, 'triangle', a.out, {
        echo: 0.45,
      });
    });
  }

  public sfxCoin(): void {
    const a = this.ensureSfx();
    if (!a) return;
    this.playTone(1174.66, a.now, 0.08, 0.16, 'sine', a.out);
    this.playTone(1567.98, a.now + 0.055, 0.16, 0.16, 'sine', a.out);
  }

  public sfxBreak(): void {
    const a = this.ensureSfx();
    if (!a) return;
    [1800, 1420, 2240, 960].forEach((hz, i) => {
      this.playTone(hz, a.now + i * 0.025, 0.09, 0.12, 'sawtooth', a.out, { filterHz: 4000 });
    });
  }

  /** Boss Spell Card declaration */
  public sfxSpellDeclare(): void {
    const a = this.ensureSfx();
    if (!a) return;
    // Deep shrine gong + ascending sparkle
    this.playTone(146.83, a.now, 0.85, 0.28, 'triangle', a.out, { echo: 0.6 });
    this.playTone(220, a.now, 0.7, 0.16, 'sawtooth', a.out, {
      filterHz: 1100,
      filterEndHz: 240,
    });
    [587.33, 698.46, 880, 1174.66, 1396.91].forEach((hz, i) => {
      this.playTone(hz, a.now + 0.06 + i * 0.045, 0.35, 0.12, 'sine', a.out, { echo: 0.55 });
    });
  }

  /** Player Bomb / 영격 unleashing */
  public sfxBomb(): void {
    const a = this.ensureSfx();
    if (!a) return;
    const sub = a.ctx.createOscillator();
    const sg = a.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(220, a.now);
    sub.frequency.exponentialRampToValueAtTime(36, a.now + 0.58);
    sg.gain.setValueAtTime(0.42, a.now);
    sg.gain.exponentialRampToValueAtTime(0.001, a.now + 0.65);
    sub.connect(sg);
    sg.connect(a.out);
    sub.start(a.now);
    sub.stop(a.now + 0.68);

    if (this.noiseBuffer) {
      const n = a.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = a.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, a.now);
      bp.frequency.exponentialRampToValueAtTime(4800, a.now + 0.42);
      const ng = a.ctx.createGain();
      ng.gain.setValueAtTime(0.28, a.now);
      ng.gain.exponentialRampToValueAtTime(0.001, a.now + 0.55);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(a.out);
      n.start(a.now);
      n.stop(a.now + 0.58);
    }

    [587.33, 880, 1174.66, 1760].forEach((hz, i) => {
      this.playTone(hz, a.now + 0.08 + i * 0.055, 0.45, 0.15, 'triangle', a.out, { echo: 0.65 });
    });
  }

  /** Spell Break + cascading point-item vacuum chime! */
  public sfxSpellBreak(): void {
    const a = this.ensureSfx();
    if (!a) return;
    this.playTone(196, a.now, 0.5, 0.28, 'sawtooth', a.out, {
      filterHz: 1800,
      filterEndHz: 260,
    });
    const notes = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98];
    notes.forEach((hz, i) => {
      this.playTone(hz, a.now + 0.1 + i * 0.05, 0.22, 0.13, 'sine', a.out, { echo: 0.5 });
    });
  }

  public sfxBuy(): void {
    const a = this.ensureSfx();
    if (!a) return;
    this.playTone(783.99, a.now, 0.09, 0.17, 'triangle', a.out);
    this.playTone(1046.5, a.now + 0.06, 0.14, 0.18, 'triangle', a.out);
    this.playTone(1567.98, a.now + 0.12, 0.22, 0.14, 'sine', a.out, { echo: 0.4 });
  }

  public sfxError(): void {
    const a = this.ensureSfx();
    if (!a) return;
    this.playTone(210, a.now, 0.09, 0.15, 'sawtooth', a.out, { filterHz: 700 });
    this.playTone(165, a.now + 0.07, 0.12, 0.15, 'sawtooth', a.out, { filterHz: 600 });
  }
}

export const soundEngine = new SoundEngine();
