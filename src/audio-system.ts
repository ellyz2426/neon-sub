import { createSystem } from '@iwsdk/core';

export class AudioSystem extends createSystem({}) {
	private ctx: AudioContext | null = null;
	private masterGain!: GainNode;
	private sfxGain!: GainNode;
	private musicGain!: GainNode;
	private musicOscs: OscillatorNode[] = [];
	private musicPlaying = false;
	private sfxVolume = 1;
	private musicVolume = 0.5;

	init() {
		const w = (this as any).world;
		(w as any).__audioSystem = this;

		try {
			this.ctx = new AudioContext();
			this.masterGain = this.ctx.createGain();
			this.masterGain.connect(this.ctx.destination);

			this.sfxGain = this.ctx.createGain();
			this.sfxGain.connect(this.masterGain);

			this.musicGain = this.ctx.createGain();
			this.musicGain.gain.value = this.musicVolume;
			this.musicGain.connect(this.masterGain);
		} catch { /* no audio */ }

		this.loadVolumes();
	}

	private ensureCtx() {
		if (this.ctx?.state === 'suspended') this.ctx.resume();
	}

	setSfxVolume(v: number) {
		this.sfxVolume = v;
		if (this.sfxGain) this.sfxGain.gain.value = v;
		this.saveVolumes();
	}

	setMusicVolume(v: number) {
		this.musicVolume = v;
		if (this.musicGain) this.musicGain.gain.value = v;
		this.saveVolumes();
	}

	getSfxVolume() { return this.sfxVolume; }
	getMusicVolume() { return this.musicVolume; }

	private loadVolumes() {
		try {
			const d = localStorage.getItem('neon-sub-audio');
			if (d) {
				const o = JSON.parse(d);
				this.sfxVolume = o.sfx ?? 1;
				this.musicVolume = o.music ?? 0.5;
				if (this.sfxGain) this.sfxGain.gain.value = this.sfxVolume;
				if (this.musicGain) this.musicGain.gain.value = this.musicVolume;
			}
		} catch { /* ignore */ }
	}

	private saveVolumes() {
		try {
			localStorage.setItem('neon-sub-audio', JSON.stringify({
				sfx: this.sfxVolume, music: this.musicVolume,
			}));
		} catch { /* ignore */ }
	}

	startMusic() {
		if (!this.ctx || this.musicPlaying) return;
		this.ensureCtx();
		this.musicPlaying = true;

		const now = this.ctx.currentTime;

		// Deep ambient drone
		const drone = this.ctx.createOscillator();
		drone.type = 'sine';
		drone.frequency.value = 55;
		const droneGain = this.ctx.createGain();
		droneGain.gain.value = 0.12;
		drone.connect(droneGain).connect(this.musicGain);
		drone.start(now);
		this.musicOscs.push(drone);

		// Sub bass pulse
		const sub = this.ctx.createOscillator();
		sub.type = 'sine';
		sub.frequency.value = 36;
		const subGain = this.ctx.createGain();
		subGain.gain.value = 0.08;
		// LFO on sub gain
		const lfo = this.ctx.createOscillator();
		lfo.type = 'sine';
		lfo.frequency.value = 0.15;
		const lfoGain = this.ctx.createGain();
		lfoGain.gain.value = 0.04;
		lfo.connect(lfoGain).connect(subGain.gain);
		lfo.start(now);
		sub.connect(subGain).connect(this.musicGain);
		sub.start(now);
		this.musicOscs.push(sub, lfo);

		// Ethereal pad
		const pad = this.ctx.createOscillator();
		pad.type = 'triangle';
		pad.frequency.value = 110;
		const padGain = this.ctx.createGain();
		padGain.gain.value = 0.05;
		const padFilter = this.ctx.createBiquadFilter();
		padFilter.type = 'lowpass';
		padFilter.frequency.value = 300;
		padFilter.Q.value = 2;
		pad.connect(padFilter).connect(padGain).connect(this.musicGain);
		pad.start(now);
		this.musicOscs.push(pad);

		// Slow arpeggio
		const arp = this.ctx.createOscillator();
		arp.type = 'sine';
		const arpGain = this.ctx.createGain();
		arpGain.gain.value = 0.03;
		const notes = [220, 262, 330, 392, 440, 392, 330, 262];
		const noteLen = 2;
		for (let i = 0; i < 200; i++) {
			arp.frequency.setValueAtTime(notes[i % notes.length], now + i * noteLen);
		}
		arp.connect(arpGain).connect(this.musicGain);
		arp.start(now);
		this.musicOscs.push(arp);

		// Sonar ping rhythm (periodic high ping)
		const ping = this.ctx.createOscillator();
		ping.type = 'sine';
		ping.frequency.value = 1200;
		const pingGain = this.ctx.createGain();
		pingGain.gain.value = 0;
		for (let i = 0; i < 600; i++) {
			const t = now + i * 4;
			pingGain.gain.setValueAtTime(0, t);
			pingGain.gain.linearRampToValueAtTime(0.03, t + 0.05);
			pingGain.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
		}
		ping.connect(pingGain).connect(this.musicGain);
		ping.start(now);
		this.musicOscs.push(ping);
	}

	stopMusic() {
		for (const osc of this.musicOscs) {
			try { osc.stop(); } catch { /* ignore */ }
		}
		this.musicOscs = [];
		this.musicPlaying = false;
	}

	private playSfx(freq: number, type: OscillatorType, duration: number, volume: number = 0.15) {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		const osc = this.ctx.createOscillator();
		osc.type = type;
		osc.frequency.value = freq;
		const gain = this.ctx.createGain();
		gain.gain.setValueAtTime(volume, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
		osc.connect(gain).connect(this.sfxGain);
		osc.start(now);
		osc.stop(now + duration);
	}

	playShoot() {
		this.playSfx(800, 'square', 0.12, 0.1);
		this.playSfx(600, 'sine', 0.08, 0.08);
	}

	playEnemyShoot() {
		this.playSfx(400, 'sawtooth', 0.1, 0.06);
	}

	playHit() {
		this.playSfx(300, 'square', 0.15, 0.12);
		this.playSfx(150, 'sine', 0.1, 0.08);
	}

	playExplosion() {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		// Noise burst
		const bufferSize = this.ctx.sampleRate * 0.3;
		const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < bufferSize; i++) {
			data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
		}
		const noise = this.ctx.createBufferSource();
		noise.buffer = buffer;
		const noiseGain = this.ctx.createGain();
		noiseGain.gain.setValueAtTime(0.2, now);
		noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
		const filter = this.ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.frequency.value = 800;
		noise.connect(filter).connect(noiseGain).connect(this.sfxGain);
		noise.start(now);

		this.playSfx(80, 'sine', 0.4, 0.15);
	}

	playDeath() {
		this.playSfx(200, 'sawtooth', 0.5, 0.15);
		this.playSfx(100, 'sine', 0.6, 0.12);
		this.playExplosion();
	}

	playPowerUp() {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		const osc = this.ctx.createOscillator();
		osc.type = 'sine';
		osc.frequency.setValueAtTime(400, now);
		osc.frequency.linearRampToValueAtTime(800, now + 0.15);
		osc.frequency.linearRampToValueAtTime(1200, now + 0.3);
		const gain = this.ctx.createGain();
		gain.gain.setValueAtTime(0.1, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
		osc.connect(gain).connect(this.sfxGain);
		osc.start(now);
		osc.stop(now + 0.35);
	}

	playSonar() {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		const osc = this.ctx.createOscillator();
		osc.type = 'sine';
		osc.frequency.value = 1200;
		const gain = this.ctx.createGain();
		gain.gain.setValueAtTime(0.15, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
		osc.connect(gain).connect(this.sfxGain);
		osc.start(now);
		osc.stop(now + 1.5);
	}

	playShieldBreak() {
		this.playSfx(500, 'triangle', 0.3, 0.15);
		this.playSfx(250, 'sine', 0.4, 0.1);
	}

	playMenuSelect() {
		this.playSfx(600, 'sine', 0.1, 0.08);
	}

	playWaveStart() {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		const osc = this.ctx.createOscillator();
		osc.type = 'triangle';
		osc.frequency.setValueAtTime(300, now);
		osc.frequency.linearRampToValueAtTime(600, now + 0.2);
		const gain = this.ctx.createGain();
		gain.gain.setValueAtTime(0.08, now);
		gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
		osc.connect(gain).connect(this.sfxGain);
		osc.start(now);
		osc.stop(now + 0.4);
	}

	playSfxPublic(freq: number, type: OscillatorType, duration: number, volume: number) {
		this.playSfx(freq, type, duration, volume);
	}

	playCurrentWhoosh() {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		// Filtered noise for water current
		const bufferSize = Math.floor(this.ctx.sampleRate * 0.4);
		const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < bufferSize; i++) {
			data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize) * 0.3;
		}
		const noise = this.ctx.createBufferSource();
		noise.buffer = buffer;
		const noiseGain = this.ctx.createGain();
		noiseGain.gain.setValueAtTime(0.04, now);
		noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
		const filter = this.ctx.createBiquadFilter();
		filter.type = 'bandpass';
		filter.frequency.value = 400;
		filter.Q.value = 1;
		noise.connect(filter).connect(noiseGain).connect(this.sfxGain);
		noise.start(now);
	}

	playTreasureCollect() {
		if (!this.ctx) return;
		this.ensureCtx();
		const now = this.ctx.currentTime;
		// Sparkly ascending arpeggio
		const notes = [523, 659, 784, 1047];
		for (let i = 0; i < notes.length; i++) {
			const osc = this.ctx.createOscillator();
			osc.type = 'sine';
			osc.frequency.value = notes[i];
			const gain = this.ctx.createGain();
			gain.gain.setValueAtTime(0.08, now + i * 0.08);
			gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.3);
			osc.connect(gain).connect(this.sfxGain);
			osc.start(now + i * 0.08);
			osc.stop(now + i * 0.08 + 0.3);
		}
	}

	update() {
		// Dynamic music intensity based on depth
		if (this.musicPlaying && this.ctx && this.musicGain) {
			const game = ((this as any).world as any).__gameSystem;
			if (game) {
				const s = game.getState();
				if (s.playing) {
					const depthFactor = 1 + s.depthLevel * 0.15;
					const comboPulse = s.combo > 3 ? 1.1 : 1;
					const targetVol = this.musicVolume * depthFactor * comboPulse;
					const current = this.musicGain.gain.value;
					this.musicGain.gain.value = current + (targetVol - current) * 0.02;
				}
			}
		}
	}
}
