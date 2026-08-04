import { createSystem, UIKitMLAsset } from '@iwsdk/core';
import { GameSystem } from './game-system.js';
import { AudioSystem } from './audio-system.js';

type PanelName = 'menu' | 'hud' | 'pause' | 'results' | 'settings' | 'stats';

export class UISystem extends createSystem({}) {
	private _w: any;
	private game!: GameSystem;
	private audio!: AudioSystem;
	private panels: Record<PanelName, UIKitMLAsset | null> = {
		menu: null, hud: null, pause: null,
		results: null, settings: null, stats: null,
	};
	private activePanel: PanelName = 'menu';
	private lastState = '';
	private wired = false;
	private shakeEnabled = true;
	private previousPlaying = false;

	init() {
		this._w = (this as any).world;
		this.loadSettings();
	}

	update(_delta: number, _time: number) {
		if (!this.wired) {
			this.tryWirePanels();
		}

		const game = this.game;
		if (!game) return;

		const s = game.getState();

		// Detect state changes
		if (s.playing && !this.previousPlaying) {
			this.showOnly('hud');
			this.audio?.startMusic();
		} else if (!s.playing && this.previousPlaying) {
			this.showOnly('results');
			this.audio?.stopMusic();
			this.updateResults();
		} else if (s.playing && s.paused) {
			this.showOnly('pause');
		} else if (s.playing && !s.paused && this.activePanel === 'pause') {
			this.showOnly('hud');
		}
		this.previousPlaying = s.playing;

		// Update HUD
		if (s.playing && this.panels.hud) {
			this.updateHud(s);
		}
	}

	private tryWirePanels() {
		try {
			this.panels.menu = this._w.getSceneObject('menu-panel') ?? null;
			this.panels.hud = this._w.getSceneObject('hud-panel') ?? null;
			this.panels.pause = this._w.getSceneObject('pause-panel') ?? null;
			this.panels.results = this._w.getSceneObject('results-panel') ?? null;
			this.panels.settings = this._w.getSceneObject('settings-panel') ?? null;
			this.panels.stats = this._w.getSceneObject('stats-panel') ?? null;
		} catch { return; }

		if (!this.panels.menu) return;

		// Get system references
		this.game = (this.world as any).__gameSystem;
		this.audio = (this.world as any).__audioSystem;
		if (!this.game) return;

		this.wired = true;
		this.wireMenu();
		this.wirePause();
		this.wireResults();
		this.wireSettings();
		this.wireStats();
		this.showOnly('menu');
		this.updateMenuHighscore();
	}

	private showOnly(panel: PanelName) {
		this.activePanel = panel;
		for (const [name, p] of Object.entries(this.panels)) {
			if (p) p.visible = name === panel;
		}
	}

	// ── Menu Wiring ──────────────────────────────────────────────
	private wireMenu() {
		const p = this.panels.menu;
		if (!p) return;

		p.getElementById('btn-play')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.game.startGame();
		});

		p.getElementById('btn-settings')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.showOnly('settings');
		});

		p.getElementById('btn-stats')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.updateStats();
			this.showOnly('stats');
		});

		// Mode buttons
		const modes = ['arcade', 'speed', 'zen', 'challenge'] as const;
		for (const mode of modes) {
			const btnId = mode === 'challenge' ? 'mode-challenge' : `mode-${mode}`;
			p.getElementById(btnId)?.addEventListener('click', () => {
				this.audio?.playMenuSelect();
				this.game.setMode(mode);
				this.updateModeButtons();
			});
		}

		// Difficulty buttons
		const diffs = ['normal', 'hard', 'insane'] as const;
		for (const diff of diffs) {
			p.getElementById(`diff-${diff}`)?.addEventListener('click', () => {
				this.audio?.playMenuSelect();
				this.game.setDifficulty(diff);
				this.updateDiffButtons();
			});
		}
	}

	private updateMenuHighscore() {
		const p = this.panels.menu;
		if (!p) return;
		const career = this.game.getCareer();
		p.getElementById('highscore')?.setProperties({ text: `BEST: ${career.highScore}` });
	}

	private updateModeButtons() {
		const p = this.panels.menu;
		if (!p) return;
		// We can't change CSS classes dynamically easily, so just update text color
		const s = this.game.getState();
		const modes = ['arcade', 'speed', 'zen', 'challenge'] as const;
		for (const mode of modes) {
			const btnId = mode === 'challenge' ? 'mode-challenge' : `mode-${mode}`;
			const el = p.getElementById(btnId);
			if (el) {
				el.setProperties({
					backgroundColor: s.mode === mode
						? 'rgba(0, 180, 220, 0.35)'
						: 'rgba(0, 100, 160, 0.2)',
				});
			}
		}
	}

	private updateDiffButtons() {
		const p = this.panels.menu;
		if (!p) return;
		const s = this.game.getState();
		const diffs = ['normal', 'hard', 'insane'] as const;
		for (const diff of diffs) {
			const el = p.getElementById(`diff-${diff}`);
			if (el) {
				el.setProperties({
					backgroundColor: s.difficulty === diff
						? 'rgba(0, 180, 220, 0.35)'
						: 'rgba(0, 100, 160, 0.2)',
				});
			}
		}
	}

	// ── HUD Updates ──────────────────────────────────────────────
	private updateHud(s: any) {
		const p = this.panels.hud;
		if (!p) return;

		p.getElementById('score')?.setProperties({ text: `${Math.floor(s.score)}` });
		p.getElementById('wave')?.setProperties({ text: `${s.wave}` });

		const hearts = '♥'.repeat(Math.max(0, Math.min(s.lives, 10)));
		p.getElementById('lives')?.setProperties({ text: hearts || '—' });

		const torps = '●'.repeat(Math.max(0, s.torpedoes));
		p.getElementById('torpedoes')?.setProperties({ text: torps || '—' });

		const depthNames = ['SURFACE', 'SHALLOW', 'DEEP'];
		p.getElementById('depth')?.setProperties({ text: depthNames[s.depthLevel] });

		// Sonar status
		let sonarText = 'READY';
		if (s.sonarCooldown > 0) sonarText = `COOLDOWN ${Math.ceil(s.sonarCooldown)}s`;
		else if (s.sonarCharges <= 0) sonarText = 'EMPTY';
		else sonarText = `READY (${s.sonarCharges})`;
		p.getElementById('sonar')?.setProperties({ text: sonarText });

		// Combo
		if (s.combo > 1) {
			p.getElementById('combo')?.setProperties({ text: `COMBO x${s.combo}!` });
		} else {
			p.getElementById('combo')?.setProperties({ text: '' });
		}

		// Wave announcement
		if (s.waveAnnounceTimer > 0) {
			p.getElementById('wave-announce')?.setProperties({ text: s.waveAnnounceName });
		} else {
			p.getElementById('wave-announce')?.setProperties({ text: '' });
		}

		// Power-up text
		if (s.powerUpTextTimer > 0) {
			p.getElementById('powerup-text')?.setProperties({ text: s.powerUpTextName });
		} else {
			p.getElementById('powerup-text')?.setProperties({ text: '' });
		}

		// Warning
		let warning = '';
		if (s.lives <= 1) warning = '⚠ CRITICAL DAMAGE';
		if (s.mode === 'speed' && s.speedTimer <= 10) warning = `⏱ ${Math.ceil(s.speedTimer)}s`;

		// Check if sub is in a current zone
		const game = this.game as any;
		if (game.currentZones) {
			for (const zone of game.currentZones) {
				const sx = game.submarine?.position?.x ?? 0;
				const sy = game.submarine?.position?.y ?? 0;
				const hw = zone.width / 2;
				const hh = zone.height / 2;
				if (sx > zone.x - hw && sx < zone.x + hw && sy > zone.y - hh && sy < zone.y + hh) {
					if (!warning) warning = '〰 CURRENT ZONE';
					break;
				}
			}
		}

		p.getElementById('warning')?.setProperties({ text: warning });
	}

	// ── Pause Wiring ─────────────────────────────────────────────
	private wirePause() {
		const p = this.panels.pause;
		if (!p) return;

		p.getElementById('btn-resume')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.game.togglePause();
		});

		p.getElementById('btn-restart')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.game.startGame();
		});

		p.getElementById('btn-quit')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.game.endGame();
			this.showOnly('menu');
			this.updateMenuHighscore();
			this.audio?.stopMusic();
		});
	}

	// ── Results Wiring ───────────────────────────────────────────
	private wireResults() {
		const p = this.panels.results;
		if (!p) return;

		p.getElementById('btn-retry')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.game.startGame();
		});

		p.getElementById('btn-menu')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.showOnly('menu');
			this.updateMenuHighscore();
		});
	}

	private updateResults() {
		const p = this.panels.results;
		if (!p) return;
		const s = this.game.getState();

		p.getElementById('final-score')?.setProperties({ text: `${Math.floor(s.score)}` });
		p.getElementById('wave')?.setProperties({ text: `${s.wave}` });
		p.getElementById('kills')?.setProperties({ text: `${s.kills}` });
		p.getElementById('torpedoes-fired')?.setProperties({ text: `${s.torpedoesFired}` });

		const accuracy = s.torpedoesFired > 0
			? Math.round((s.torpedoHits / s.torpedoesFired) * 100) : 0;
		p.getElementById('accuracy')?.setProperties({ text: `${accuracy}%` });
		p.getElementById('best-combo')?.setProperties({ text: `${s.bestCombo}x` });
		p.getElementById('dodged')?.setProperties({ text: `${s.depthChargesDodged}` });
		p.getElementById('treasures-found')?.setProperties({ text: `${this.game.getTreasuresCollected()}` });

		const rating = this.game.getPerformanceRating();
		p.getElementById('rating')?.setProperties({ text: rating });

		const ratingColors: Record<string, string> = {
			S: '#ffd740', A: '#76ff03', B: '#00e5ff', C: '#ffffff', D: '#ff4444',
		};
		p.getElementById('rating')?.setProperties({ color: ratingColors[rating] || '#ffffff' });
	}

	// ── Settings Wiring ──────────────────────────────────────────
	private wireSettings() {
		const p = this.panels.settings;
		if (!p) return;

		p.getElementById('sfx-up')?.addEventListener('click', () => {
			const v = Math.min(1, this.audio.getSfxVolume() + 0.1);
			this.audio.setSfxVolume(v);
			this.updateSettingsDisplay();
		});

		p.getElementById('sfx-down')?.addEventListener('click', () => {
			const v = Math.max(0, this.audio.getSfxVolume() - 0.1);
			this.audio.setSfxVolume(v);
			this.updateSettingsDisplay();
		});

		p.getElementById('music-up')?.addEventListener('click', () => {
			const v = Math.min(1, this.audio.getMusicVolume() + 0.1);
			this.audio.setMusicVolume(v);
			this.updateSettingsDisplay();
		});

		p.getElementById('music-down')?.addEventListener('click', () => {
			const v = Math.max(0, this.audio.getMusicVolume() - 0.1);
			this.audio.setMusicVolume(v);
			this.updateSettingsDisplay();
		});

		p.getElementById('shake-toggle')?.addEventListener('click', () => {
			this.shakeEnabled = !this.shakeEnabled;
			this.saveSettings();
			this.updateSettingsDisplay();
		});

		const schemes = this.game.getSchemes();
		p.getElementById('scheme-next')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			const s = this.game.getState();
			this.game.setColorScheme((s.colorScheme + 1) % schemes.length);
			this.updateSettingsDisplay();
		});

		p.getElementById('scheme-prev')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			const s = this.game.getState();
			this.game.setColorScheme((s.colorScheme - 1 + schemes.length) % schemes.length);
			this.updateSettingsDisplay();
		});

		p.getElementById('btn-back')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.showOnly('menu');
		});

		this.updateSettingsDisplay();
	}

	private updateSettingsDisplay() {
		const p = this.panels.settings;
		if (!p) return;

		p.getElementById('sfx-vol')?.setProperties({
			text: `${Math.round(this.audio.getSfxVolume() * 100)}%`,
		});
		p.getElementById('music-vol')?.setProperties({
			text: `${Math.round(this.audio.getMusicVolume() * 100)}%`,
		});
		p.getElementById('shake-val')?.setProperties({
			text: this.shakeEnabled ? 'ON' : 'OFF',
		});

		const schemes = this.game.getSchemes();
		const s = this.game.getState();
		p.getElementById('scheme-name')?.setProperties({
			text: schemes[s.colorScheme].name,
		});
	}

	// ── Stats Wiring ─────────────────────────────────────────────
	private wireStats() {
		const p = this.panels.stats;
		if (!p) return;

		p.getElementById('btn-back')?.addEventListener('click', () => {
			this.audio?.playMenuSelect();
			this.showOnly('menu');
		});
	}

	private updateStats() {
		const p = this.panels.stats;
		if (!p) return;
		const c = this.game.getCareer();

		p.getElementById('games')?.setProperties({ text: `${c.games}` });
		p.getElementById('total-score')?.setProperties({ text: `${c.totalScore}` });
		p.getElementById('high-score')?.setProperties({ text: `${c.highScore}` });
		p.getElementById('total-kills')?.setProperties({ text: `${c.totalKills}` });
		p.getElementById('total-torps')?.setProperties({ text: `${c.totalTorps}` });

		const accuracy = c.totalTorps > 0
			? Math.round((c.totalTorpHits / c.totalTorps) * 100) : 0;
		p.getElementById('avg-accuracy')?.setProperties({ text: `${accuracy}%` });
		p.getElementById('best-wave')?.setProperties({ text: `${c.bestWave}` });
		p.getElementById('best-combo')?.setProperties({ text: `${c.bestCombo}x` });
		p.getElementById('total-dodged')?.setProperties({ text: `${c.totalDodged}` });
		p.getElementById('mines-cleared')?.setProperties({ text: `${c.minesCleared}` });
		p.getElementById('bosses')?.setProperties({ text: `${c.bossesKilled}` });
		p.getElementById('powerups')?.setProperties({ text: `${c.powerUps}` });
		p.getElementById('sonars')?.setProperties({ text: `${c.sonarPulses}` });
		p.getElementById('treasures')?.setProperties({ text: `${c.treasuresFound || 0}` });
	}

	// ── Settings Persistence ─────────────────────────────────────
	private loadSettings() {
		try {
			const d = localStorage.getItem('neon-sub-settings');
			if (d) {
				const o = JSON.parse(d);
				this.shakeEnabled = o.shake ?? true;
			}
		} catch { /* ignore */ }
	}

	private saveSettings() {
		try {
			localStorage.setItem('neon-sub-settings', JSON.stringify({
				shake: this.shakeEnabled,
			}));
		} catch { /* ignore */ }
	}
}
