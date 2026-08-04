import {
	createSystem,
	World,
	Mesh,
	Group,
	BoxGeometry,
	SphereGeometry,
	CylinderGeometry,
	ConeGeometry,
	MeshStandardMaterial,
	MeshBasicMaterial,
	Vector3,
	AmbientLight,
	PointLight,
	FogExp2,
	DoubleSide,
	AdditiveBlending,
	PlaneGeometry,
	RingGeometry,
	TorusGeometry,
	InputComponent,
} from '@iwsdk/core';

const COLOR_SCHEMES = [
	{ name: 'DEEP SEA', primary: 0x00e5ff, accent: 0x76ff03, danger: 0xff4444, bg: 0x000c1e, water: 0x001830 },
	{ name: 'ABYSS', primary: 0x7c4dff, accent: 0xea80fc, danger: 0xff6e40, bg: 0x0a0020, water: 0x0d0028 },
	{ name: 'ARCTIC', primary: 0x80deea, accent: 0xb2ff59, danger: 0xef5350, bg: 0x0a1a2a, water: 0x0e2035 },
	{ name: 'VOLCANIC', primary: 0xff6d00, accent: 0xffd740, danger: 0xd50000, bg: 0x1a0800, water: 0x200c00 },
];

interface GameState {
	mode: 'arcade' | 'speed' | 'zen' | 'challenge';
	difficulty: 'normal' | 'hard' | 'insane';
	colorScheme: number;
	playing: boolean; paused: boolean;
	score: number; lives: number; wave: number;
	waveEnemiesTotal: number; waveEnemiesSpawned: number; waveEnemiesKilled: number;
	waveTimer: number; spawnTimer: number;
	torpedoes: number; maxTorpedoes: number; torpedoReloadTimer: number;
	sonarCharges: number; sonarCooldown: number; sonarActive: number;
	combo: number; comboTimer: number; bestCombo: number;
	depthLevel: number; shieldTimer: number; speedBoostTimer: number;
	spreadShotTimer: number; homingTimer: number; invincibleTimer: number;
	torpedoesFired: number; torpedoHits: number; kills: number;
	depthChargesDodged: number; minesCleared: number; bossesKilled: number;
	powerUpsCollected: number; sonarPulsesUsed: number; speedTimer: number;
	screenShakeTimer: number; screenShakeIntensity: number;
	waveAnnounceTimer: number; waveAnnounceName: string;
	powerUpTextTimer: number; powerUpTextName: string;
}
interface EnemyData { mesh: Group; type: string; hp: number; maxHp: number; speed: number; fireRate: number; fireTimer: number; points: number; depth: number; vx: number; vy: number; phase: number; revealed: boolean; }
interface TorpedoData { mesh: Mesh; vx: number; vy: number; damage: number; isHoming: boolean; isEnemy: boolean; lifetime: number; }
interface DepthChargeData { mesh: Mesh; vy: number; targetDepth: number; }
interface PowerUpData { mesh: Group; type: string; vy: number; phase: number; }
interface ParticleData { mesh: Mesh; vx: number; vy: number; vz: number; life: number; maxLife: number; }
interface BubbleData { mesh: Mesh; vy: number; vx: number; life: number; }
interface JellyfishData { mesh: Group; phase: number; baseY: number; vx: number; pulseRate: number; }
interface FishSchoolData { group: Group; vx: number; vy: number; phase: number; fishCount: number; }
interface ThermalVentData { mesh: Group; x: number; baseY: number; phase: number; nextBurst: number; active: boolean; }
interface CurrentZoneData { mesh: Mesh; x: number; y: number; dx: number; dy: number; width: number; height: number; strength: number; }
interface DebrisData { mesh: Group; x: number; y: number; }
interface TreasureData { mesh: Group; x: number; y: number; vy: number; phase: number; value: number; collected: boolean; }
interface MineChainData { mines: { mesh: Mesh; x: number; y: number; alive: boolean }[]; linkMeshes: Mesh[]; }
interface PlanktonData { mesh: Mesh; x: number; y: number; baseOpacity: number; phase: number; }

const DEPTH_Y = [0, -2.5, -5];
const WAVE_NAMES = ['PATROL WATERS','HOSTILE ZONE','DEEP THREAT','MINE FIELD','DESTROYER FLEET','HUNTER PACK','TORPEDO ALLEY','DARK WATERS','IRON FLEET','LEVIATHAN','SILENT RUNNING','DEPTH CHARGE','WOLF PACK','STORM SURGE','ABYSS','KRAKEN WAKE','DEAD WATER','IRON CURTAIN','FINAL DIVE','NO QUARTER'];

export class GameSystem extends createSystem({}) {
	private _w!: World;
	private state!: GameState;
	private submarine!: Group;
	private propeller!: Mesh;
	private shieldBubble!: Mesh;
	private enemies: EnemyData[] = [];
	private torpedoList: TorpedoData[] = [];
	private depthCharges: DepthChargeData[] = [];
	private powerUpList: PowerUpData[] = [];
	private particles: ParticleData[] = [];
	private bubbles: BubbleData[] = [];
	private terrain: Mesh[] = [];
	private gameContainer!: Group;
	private terrainGroup!: Group;
	private fog!: FogExp2;
	private ambientLight!: AmbientLight;
	private playerLight!: PointLight;
	private borderWalls: Mesh[] = [];
	private lightRays: Mesh[] = [];
	private jellyfish: JellyfishData[] = [];
	private fishSchools: FishSchoolData[] = [];
	private seaweed: Mesh[] = [];
	private causticLight!: PointLight;
	private bossHpBarBg!: Mesh;
	private bossHpBarFill!: Mesh;
	private currentBoss: EnemyData | null = null;
	private thermalVents: ThermalVentData[] = [];
	private currentZones: CurrentZoneData[] = [];
	private debris: DebrisData[] = [];
	private damageOverlay!: Mesh;
	private subDamageState = 0; // 0=pristine, 1=scratched, 2=damaged, 3=critical
	private treasures: TreasureData[] = [];
	private mineChains: MineChainData[] = [];
	private plankton: PlanktonData[] = [];
	private shockwaves: { mesh: Mesh; life: number; maxLife: number; maxRadius: number }[] = [];
	private treasureSpawnTimer = 0;
	private formationTimer = 0;
	private treasuresCollected = 0;

	career = { games: 0, totalScore: 0, highScore: 0, totalKills: 0, totalTorps: 0, totalTorpHits: 0, bestWave: 0, bestCombo: 0, totalDodged: 0, minesCleared: 0, bossesKilled: 0, powerUps: 0, sonarPulses: 0, treasuresFound: 0 };

	init() {
		this._w = (this as any).world;
		this.loadCareer();
		this.initState();
		this.buildEnv();
		this.buildSub();
		this.buildBossBar();
		this.buildDamageOverlay();
		this.spawnAmbientLife();
		this.spawnThermalVents();
		this.spawnDebris();
		this.spawnCurrentZones();
		this.spawnBioluminescence();
		this.spawnMineChains();
		(this._w as any).__gameSystem = this;
	}

	private initState() {
		this.state = { mode:'arcade', difficulty:'normal', colorScheme:0, playing:false, paused:false, score:0, lives:3, wave:0, waveEnemiesTotal:0, waveEnemiesSpawned:0, waveEnemiesKilled:0, waveTimer:0, spawnTimer:0, torpedoes:5, maxTorpedoes:5, torpedoReloadTimer:0, sonarCharges:3, sonarCooldown:0, sonarActive:0, combo:0, comboTimer:0, bestCombo:0, depthLevel:1, shieldTimer:0, speedBoostTimer:0, spreadShotTimer:0, homingTimer:0, invincibleTimer:0, torpedoesFired:0, torpedoHits:0, kills:0, depthChargesDodged:0, minesCleared:0, bossesKilled:0, powerUpsCollected:0, sonarPulsesUsed:0, speedTimer:120, screenShakeTimer:0, screenShakeIntensity:0, waveAnnounceTimer:0, waveAnnounceName:'', powerUpTextTimer:0, powerUpTextName:'' };
	}

	private buildEnv() {
		const scene = this._w.scene;
		this.fog = new FogExp2(0x001830, 0.04);
		scene.fog = this.fog;
		this.ambientLight = new AmbientLight(0x003060, 0.4);
		scene.add(this.ambientLight);
		this.gameContainer = new Group();
		scene.add(this.gameContainer);
		this.terrainGroup = new Group();
		this.gameContainer.add(this.terrainGroup);
		this.playerLight = new PointLight(0x00e5ff, 2, 15);
		this.gameContainer.add(this.playerLight);

		const floor = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0x0a1a2a, roughness: 0.9 }));
		floor.rotation.x = -Math.PI / 2; floor.position.set(0, -8, 0);
		this.gameContainer.add(floor);
		this.genTerrain(-30, 30);

		for (let i = 0; i < 6; i++) {
			const ray = new Mesh(new PlaneGeometry(0.3, 20), new MeshBasicMaterial({ color: 0x40e0d0, transparent: true, opacity: 0.04, side: DoubleSide, blending: AdditiveBlending }));
			ray.position.set((i - 3) * 4 + Math.random() * 2, 4, -5 + Math.random() * 3);
			ray.rotation.z = (Math.random() - 0.5) * 0.3;
			this.lightRays.push(ray);
			this.gameContainer.add(ray);
		}

		const wallMat = new MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.05 });
		for (const xp of [-14, 14]) {
			const w = new Mesh(new PlaneGeometry(0.1, 12), wallMat.clone());
			w.position.set(xp, -2, 0);
			this.gameContainer.add(w);
			this.borderWalls.push(w);
		}

		// Caustic shimmer light on the seabed
		this.causticLight = new PointLight(0x40e0d0, 0.8, 20);
		this.causticLight.position.set(0, -6, 2);
		this.gameContainer.add(this.causticLight);
	}

	private genTerrain(sx: number, ex: number) {
		for (let x = sx; x < ex; x += 3) {
			if (Math.random() < 0.3) {
				const h = 0.5 + Math.random() * 2;
				const rock = new Mesh(new BoxGeometry(0.8 + Math.random() * 1.5, h, 0.8 + Math.random()), new MeshStandardMaterial({ color: 0x1a3040, emissive: 0x001520, emissiveIntensity: 0.2 }));
				rock.position.set(x + Math.random() * 2, -7.5 + h / 2, Math.random() * 2 - 1);
				this.terrainGroup.add(rock); this.terrain.push(rock);
			}
			if (Math.random() < 0.2) {
				const coral = new Group();
				const cc = [0xff4060, 0xff8040, 0xffaa00, 0x40ff80, 0x8040ff];
				const c = cc[Math.floor(Math.random() * cc.length)];
				for (let j = 0; j < 3 + Math.floor(Math.random() * 4); j++) {
					const h = 0.3 + Math.random() * 0.8;
					const br = new Mesh(new CylinderGeometry(0.04, 0.08 + Math.random() * 0.06, h, 5), new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.3 }));
					br.position.set(Math.random() * 0.4 - 0.2, h / 2, Math.random() * 0.4 - 0.2);
					br.rotation.z = (Math.random() - 0.5) * 0.4;
					coral.add(br);
				}
				coral.position.set(x + Math.random() * 2, -7.5, Math.random() - 0.5);
				this.terrainGroup.add(coral);
			}
			if (Math.random() < 0.25) {
				const weed = new Mesh(new CylinderGeometry(0.03, 0.05, 1.5 + Math.random(), 4), new MeshStandardMaterial({ color: 0x00aa44, emissive: 0x004422, emissiveIntensity: 0.3 }));
				weed.position.set(x + Math.random() * 2, -7 + Math.random() * 0.5, Math.random() - 0.5);
				this.terrainGroup.add(weed); this.terrain.push(weed);
				this.seaweed.push(weed);
			}
		}
	}

	private buildSub() {
		this.submarine = new Group();
		const hull = new Mesh(new CylinderGeometry(0.3, 0.25, 1.8, 8), new MeshStandardMaterial({ color: 0x2a4a5a, metalness: 0.7, roughness: 0.3, emissive: 0x001830, emissiveIntensity: 0.2 }));
		hull.rotation.z = Math.PI / 2; this.submarine.add(hull);
		const tower = new Mesh(new BoxGeometry(0.2, 0.25, 0.15), new MeshStandardMaterial({ color: 0x3a5a6a, metalness: 0.6, roughness: 0.3 }));
		tower.position.set(0, 0.35, 0); this.submarine.add(tower);
		const peri = new Mesh(new CylinderGeometry(0.02, 0.02, 0.2, 6), new MeshStandardMaterial({ color: 0x5a7a8a, metalness: 0.8 }));
		peri.position.set(0, 0.55, 0); this.submarine.add(peri);
		const bow = new Mesh(new ConeGeometry(0.25, 0.5, 8), new MeshStandardMaterial({ color: 0x2a4a5a, metalness: 0.7, roughness: 0.3 }));
		bow.rotation.z = -Math.PI / 2; bow.position.set(1.1, 0, 0); this.submarine.add(bow);
		this.propeller = new Mesh(new BoxGeometry(0.02, 0.4, 0.08), new MeshStandardMaterial({ color: 0x8aaaaa, metalness: 0.9 }));
		this.propeller.position.set(-1.0, 0, 0); this.submarine.add(this.propeller);
		for (let i = -1; i <= 1; i += 2) {
			const tube = new Mesh(new CylinderGeometry(0.04, 0.04, 0.15, 6), new MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 0.5 }));
			tube.rotation.z = Math.PI / 2; tube.position.set(0.9, i * 0.12, 0); this.submarine.add(tube);
		}
		for (let i = -1; i <= 1; i++) {
			const lt = new Mesh(new SphereGeometry(0.04, 6, 6), new MeshBasicMaterial({ color: 0x00e5ff }));
			lt.position.set(i * 0.5, -0.2, 0.26); this.submarine.add(lt);
		}
		this.shieldBubble = new Mesh(new SphereGeometry(1.2, 16, 12), new MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0, wireframe: true, blending: AdditiveBlending }));
		this.submarine.add(this.shieldBubble);
		this.submarine.position.set(-5, DEPTH_Y[1], 0);
		this.gameContainer.add(this.submarine);
	}

	private buildBossBar() {
		this.bossHpBarBg = new Mesh(new PlaneGeometry(4, 0.15), new MeshBasicMaterial({ color: 0x333333, transparent: true, opacity: 0.6 }));
		this.bossHpBarBg.position.set(0, 3, -3); this.bossHpBarBg.visible = false;
		this.gameContainer.add(this.bossHpBarBg);
		this.bossHpBarFill = new Mesh(new PlaneGeometry(4, 0.12), new MeshBasicMaterial({ color: 0xff4444 }));
		this.bossHpBarFill.position.set(0, 3, -2.99); this.bossHpBarFill.visible = false;
		this.gameContainer.add(this.bossHpBarFill);
	}

	private buildDamageOverlay() {
		// Red overlay at edges of the camera for damage indication
		this.damageOverlay = new Mesh(
			new PlaneGeometry(30, 20),
			new MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0, side: DoubleSide, blending: AdditiveBlending })
		);
		this.damageOverlay.position.set(0, 0, 11); // just in front of camera
		this.gameContainer.add(this.damageOverlay);
	}

	private spawnThermalVents() {
		// Thermal vents — periodic steam bursts from the seabed
		const ventPositions = [-8, -2, 5, 10];
		for (const x of ventPositions) {
			const g = new Group();
			// Vent mound
			const mound = new Mesh(
				new ConeGeometry(0.5, 0.4, 6),
				new MeshStandardMaterial({ color: 0x3a2510, emissive: 0x401500, emissiveIntensity: 0.3 })
			);
			mound.position.y = 0.2;
			g.add(mound);
			// Glow ring at mouth
			const glow = new Mesh(
				new RingGeometry(0.15, 0.3, 8),
				new MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.4, side: DoubleSide, blending: AdditiveBlending })
			);
			glow.rotation.x = -Math.PI / 2;
			glow.position.y = 0.4;
			g.add(glow);
			const baseY = -7.5;
			g.position.set(x + (Math.random() - 0.5) * 2, baseY, Math.random() - 0.5);
			this.gameContainer.add(g);
			this.thermalVents.push({
				mesh: g, x: g.position.x, baseY,
				phase: Math.random() * Math.PI * 2,
				nextBurst: 3 + Math.random() * 5,
				active: false,
			});
		}
	}

	private spawnCurrentZones() {
		// Underwater current zones — visible swirling indicators that push the sub
		const zones = [
			{ x: -5, y: -1, dx: 2, dy: 0, w: 6, h: 2, str: 1.5 },
			{ x: 4, y: -4, dx: -1, dy: 1, w: 5, h: 2, str: 1.2 },
			{ x: 8, y: -2.5, dx: 0, dy: -2, w: 3, h: 4, str: 1 },
		];
		for (const z of zones) {
			const mesh = new Mesh(
				new PlaneGeometry(z.w, z.h),
				new MeshBasicMaterial({
					color: 0x40e0d0, transparent: true, opacity: 0.02,
					side: DoubleSide, blending: AdditiveBlending,
				})
			);
			mesh.position.set(z.x, z.y, 0.5);
			this.gameContainer.add(mesh);
			this.currentZones.push({
				mesh, x: z.x, y: z.y, dx: z.dx, dy: z.dy,
				width: z.w, height: z.h, strength: z.str,
			});
		}
	}

	private spawnDebris() {
		// Underwater shipwreck debris / anchor chains
		const debrisItems = [
			{ x: -10, y: -7 },
			{ x: 6, y: -7.2 },
			{ x: -3, y: -6.8 },
		];
		for (const d of debrisItems) {
			const g = new Group();
			// Broken hull section
			const hull = new Mesh(
				new BoxGeometry(1.5 + Math.random(), 0.4, 0.8),
				new MeshStandardMaterial({ color: 0x3a3020, roughness: 0.9, metalness: 0.3, emissive: 0x0a0500, emissiveIntensity: 0.1 })
			);
			hull.rotation.z = (Math.random() - 0.5) * 0.4;
			g.add(hull);
			// Broken mast / rigging
			const mast = new Mesh(
				new CylinderGeometry(0.03, 0.04, 1 + Math.random()),
				new MeshStandardMaterial({ color: 0x504030, roughness: 0.8 })
			);
			mast.position.set(0.3, 0.5, 0);
			mast.rotation.z = -0.3 + Math.random() * 0.6;
			g.add(mast);
			// Anchor chain links
			for (let i = 0; i < 3; i++) {
				const link = new Mesh(
					new TorusGeometry(0.08, 0.02, 4, 6),
					new MeshStandardMaterial({ color: 0x604020, metalness: 0.5, roughness: 0.7 })
				);
				link.position.set(-0.5 - i * 0.15, 0.1, 0);
				link.rotation.y = i * Math.PI / 2;
				g.add(link);
			}
			g.position.set(d.x, d.y, Math.random() * 0.5 - 0.25);
			this.gameContainer.add(g);
			this.debris.push({ mesh: g, x: d.x, y: d.y });
		}
	}

	private spawnAmbientLife() {
		// Jellyfish — translucent glowing creatures that drift and pulse
		for (let i = 0; i < 8; i++) {
			const jg = new Group();
			const bellColor = [0xff80ab, 0x80d8ff, 0xb388ff, 0xa5d6a7, 0xffcc80][Math.floor(Math.random() * 5)];
			const bell = new Mesh(
				new SphereGeometry(0.15 + Math.random() * 0.1, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6),
				new MeshStandardMaterial({ color: bellColor, emissive: bellColor, emissiveIntensity: 0.4, transparent: true, opacity: 0.5, side: DoubleSide })
			);
			jg.add(bell);
			// Tentacles
			for (let t = 0; t < 4; t++) {
				const tentacle = new Mesh(
					new CylinderGeometry(0.008, 0.005, 0.4 + Math.random() * 0.3, 3),
					new MeshBasicMaterial({ color: bellColor, transparent: true, opacity: 0.3 })
				);
				tentacle.position.set((Math.random() - 0.5) * 0.1, -0.25, (Math.random() - 0.5) * 0.1);
				jg.add(tentacle);
			}
			const x = (Math.random() - 0.5) * 30;
			const baseY = -1 - Math.random() * 5;
			jg.position.set(x, baseY, -2 + Math.random() * 3);
			this.gameContainer.add(jg);
			this.jellyfish.push({
				mesh: jg, phase: Math.random() * Math.PI * 2, baseY,
				vx: (Math.random() - 0.5) * 0.3,
				pulseRate: 1.5 + Math.random() * 1.5,
			});
		}

		// Fish schools — small groups that swim across
		for (let s = 0; s < 5; s++) {
			const sg = new Group();
			const fishColor = [0x00e5ff, 0xffd740, 0xff8a65, 0x69f0ae, 0xce93d8][Math.floor(Math.random() * 5)];
			const count = 4 + Math.floor(Math.random() * 6);
			for (let f = 0; f < count; f++) {
				const fish = new Mesh(
					new ConeGeometry(0.03, 0.12, 4),
					new MeshStandardMaterial({ color: fishColor, emissive: fishColor, emissiveIntensity: 0.2 })
				);
				fish.rotation.z = Math.PI / 2;
				fish.position.set(
					(Math.random() - 0.5) * 1.2,
					(Math.random() - 0.5) * 0.6,
					(Math.random() - 0.5) * 0.4
				);
				sg.add(fish);
			}
			sg.position.set(
				(Math.random() - 0.5) * 20,
				-2 - Math.random() * 4,
				-1 + Math.random() * 2
			);
			this.gameContainer.add(sg);
			this.fishSchools.push({
				group: sg,
				vx: -(0.5 + Math.random() * 1.5) * (Math.random() > 0.5 ? 1 : -1),
				vy: (Math.random() - 0.5) * 0.3,
				phase: Math.random() * Math.PI * 2,
				fishCount: count,
			});
		}
	}

	getState(): GameState { return this.state; }
	getCareer() { return this.career; }
	getSchemes() { return COLOR_SCHEMES; }
	getTreasuresCollected() { return this.treasuresCollected; }

	startGame() {
		this.clearAll();
		const s = this.state;
		s.playing = true; s.paused = false; s.score = 0; s.wave = 0; s.kills = 0;
		s.torpedoesFired = 0; s.torpedoHits = 0; s.depthChargesDodged = 0; s.minesCleared = 0;
		s.bossesKilled = 0; s.powerUpsCollected = 0; s.sonarPulsesUsed = 0;
		s.combo = 0; s.comboTimer = 0; s.bestCombo = 0; s.depthLevel = 1;
		s.shieldTimer = 0; s.speedBoostTimer = 0; s.spreadShotTimer = 0; s.homingTimer = 0;
		s.invincibleTimer = 0; s.sonarCharges = 3; s.sonarCooldown = 0; s.sonarActive = 0;
		s.speedTimer = 120; s.torpedoes = 5; s.maxTorpedoes = 5; s.torpedoReloadTimer = 0;
		switch (s.mode) {
			case 'arcade': s.lives = s.difficulty === 'normal' ? 3 : s.difficulty === 'hard' ? 2 : 1; break;
			case 'speed': s.lives = 3; break;
			case 'zen': s.lives = 99; break;
			case 'challenge': s.lives = 1; break;
		}
		this.submarine.position.set(-5, DEPTH_Y[1], 0);
		this.submarine.visible = true;
		this.nextWave();
	}

	private nextWave() {
		const s = this.state;
		s.wave++;
		const diff = s.difficulty === 'hard' ? 1.3 : s.difficulty === 'insane' ? 1.6 : 1;
		s.waveEnemiesTotal = Math.floor((3 + s.wave * 1.5) * diff);
		if (s.wave % 5 === 0) s.waveEnemiesTotal = 1;
		s.waveEnemiesSpawned = 0; s.waveEnemiesKilled = 0; s.spawnTimer = 1;
		const wIdx = (s.wave - 1) % WAVE_NAMES.length;
		s.waveAnnounceName = s.wave > WAVE_NAMES.length ? `WAVE ${s.wave} — DEEP SIX` : `WAVE ${s.wave} — ${WAVE_NAMES[wIdx]}`;
		s.waveAnnounceTimer = 2.5;
		const audio = (this._w as any).__audioSystem;
		if (audio) audio.playWaveStart();
	}

	private clearAll() {
		for (const e of this.enemies) this.gameContainer.remove(e.mesh);
		for (const t of this.torpedoList) this.gameContainer.remove(t.mesh);
		for (const d of this.depthCharges) this.gameContainer.remove(d.mesh);
		for (const p of this.powerUpList) this.gameContainer.remove(p.mesh);
		for (const p of this.particles) this.gameContainer.remove(p.mesh);
		for (const b of this.bubbles) this.gameContainer.remove(b.mesh);
		for (const t of this.treasures) this.gameContainer.remove(t.mesh);
		for (const sw of this.shockwaves) this.gameContainer.remove(sw.mesh);
		this.enemies = []; this.torpedoList = []; this.depthCharges = [];
		this.powerUpList = []; this.particles = []; this.bubbles = [];
		this.treasures = []; this.shockwaves = [];
		this.treasureSpawnTimer = 0; this.formationTimer = 0; this.treasuresCollected = 0;
		this.currentBoss = null;
		this.bossHpBarBg.visible = false; this.bossHpBarFill.visible = false;
	}

	endGame() {
		const s = this.state; s.playing = false;
		this.career.games++; this.career.totalScore += s.score;
		if (s.score > this.career.highScore) this.career.highScore = s.score;
		this.career.totalKills += s.kills; this.career.totalTorps += s.torpedoesFired;
		this.career.totalTorpHits += s.torpedoHits;
		if (s.wave > this.career.bestWave) this.career.bestWave = s.wave;
		if (s.bestCombo > this.career.bestCombo) this.career.bestCombo = s.bestCombo;
		this.career.totalDodged += s.depthChargesDodged; this.career.minesCleared += s.minesCleared;
		this.career.bossesKilled += s.bossesKilled; this.career.powerUps += s.powerUpsCollected;
		this.career.sonarPulses += s.sonarPulsesUsed;
		this.career.treasuresFound = (this.career.treasuresFound || 0) + this.treasuresCollected;
		this.saveCareer();
	}

	togglePause() { this.state.paused = !this.state.paused; }
	setMode(mode: GameState['mode']) { this.state.mode = mode; }
	setDifficulty(diff: GameState['difficulty']) { this.state.difficulty = diff; }
	setColorScheme(idx: number) { this.state.colorScheme = idx; this.applyScheme(); }

	private applyScheme() {
		const scheme = COLOR_SCHEMES[this.state.colorScheme];
		this.fog.color.set(scheme.water);
		this.ambientLight.color.set(scheme.bg);
		for (const wall of this.borderWalls) (wall.material as MeshBasicMaterial).color.set(scheme.primary);
	}

	update(delta: number, _time: number) {
		if (!this.state.playing || this.state.paused) { this.propeller.rotation.x += delta * 2; return; }
		const dt = Math.min(delta, 0.05);
		this.handleInput(dt);
		this.updateSub(dt);
		this.updateEnemies(dt);
		this.updateTorps(dt);
		this.updateDCs(dt);
		this.updatePUs(dt);
		this.checkCollisions();
		this.handleSpawn(dt);
		this.updateParticles(dt);
		this.updateBubbles(dt);
		this.updateEnv(dt);
		this.updateAmbientLife(dt);
		this.updateDepthEffects();
		this.updateThermalVents(dt);
		this.updateCurrents(dt);
		this.updateDamageVisuals(dt);
		this.updateTreasures(dt);
		this.updateMineChains(dt);
		this.updatePlankton(dt);
		this.updateShockwaves(dt);
		this.updateFormations(dt);
		this.updateTimers(dt);
		this.updateCam(dt);
		if (this.state.mode === 'speed') { this.state.speedTimer -= dt; if (this.state.speedTimer <= 0) this.endGame(); }
		if (this.state.waveEnemiesKilled >= this.state.waveEnemiesTotal && this.enemies.length === 0) {
			this.state.waveTimer += dt;
			if (this.state.waveTimer > 1.5) { this.state.waveTimer = 0; this.nextWave(); }
		}
	}

	private handleInput(dt: number) {
		const kb = this._w.input.keyboard;
		const rightGP = this._w.input.xr.gamepads.right;
		const leftGP = this._w.input.xr.gamepads.left;
		const s = this.state;
		let mx = 0, my = 0;
		if (kb.getKeyPressed('KeyD') || kb.getKeyPressed('ArrowRight')) mx += 1;
		if (kb.getKeyPressed('KeyA') || kb.getKeyPressed('ArrowLeft')) mx -= 1;
		if (kb.getKeyPressed('KeyW') || kb.getKeyPressed('ArrowUp')) my += 1;
		if (kb.getKeyPressed('KeyS') || kb.getKeyPressed('ArrowDown')) my -= 1;
		const ls = leftGP?.getAxesValues(InputComponent.Thumbstick);
		if (ls) { mx += ls.x; my -= ls.y; }
		const speed = s.speedBoostTimer > 0 ? 8 : 5;
		this.submarine.position.x += mx * speed * dt;
		this.submarine.position.y += my * speed * dt;
		this.submarine.position.x = Math.max(-12, Math.min(12, this.submarine.position.x));
		this.submarine.position.y = Math.max(DEPTH_Y[2] - 0.5, Math.min(DEPTH_Y[0] + 0.5, this.submarine.position.y));
		if (this.submarine.position.y > -1.2) s.depthLevel = 0;
		else if (this.submarine.position.y > -3.7) s.depthLevel = 1;
		else s.depthLevel = 2;
		this.submarine.rotation.z = -my * 0.15;
		this.submarine.rotation.y = mx * 0.1;

		if ((kb.getKeyDown('Space') || kb.getKeyDown('KeyK') || rightGP?.getButtonDown(InputComponent.Trigger)) && s.torpedoes > 0) this.fire();
		if ((kb.getKeyDown('KeyE') || kb.getKeyDown('KeyJ') || rightGP?.getButtonDown(InputComponent.A_Button)) && s.sonarCharges > 0 && s.sonarCooldown <= 0) this.sonar();
		if (kb.getKeyDown('KeyQ') || leftGP?.getButtonDown(InputComponent.A_Button)) { if (s.depthLevel > 0) { s.depthLevel--; this.submarine.position.y = DEPTH_Y[s.depthLevel]; } }
		if (kb.getKeyDown('KeyZ') || kb.getKeyDown('KeyX') || leftGP?.getButtonDown(InputComponent.B_Button)) { if (s.depthLevel < 2) { s.depthLevel++; this.submarine.position.y = DEPTH_Y[s.depthLevel]; } }
		if (kb.getKeyDown('Escape') || kb.getKeyDown('KeyP') || rightGP?.getButtonDown(InputComponent.B_Button)) this.togglePause();
	}

	private fire() {
		const s = this.state;
		const spread = s.spreadShotTimer > 0;
		const homing = s.homingTimer > 0;
		const angles = spread ? [-0.2, 0, 0.2] : [0];
		for (const a of angles) {
			if (s.torpedoes <= 0) break;
			s.torpedoes--; s.torpedoesFired++;
			const mesh = new Mesh(new CylinderGeometry(0.05, 0.03, 0.5, 6), new MeshStandardMaterial({ color: homing ? 0xff4444 : 0x00e5ff, emissive: homing ? 0xff4444 : 0x00e5ff, emissiveIntensity: 0.8 }));
			mesh.rotation.z = Math.PI / 2 + a;
			mesh.position.copy(this.submarine.position); mesh.position.x += 1.2;
			this.gameContainer.add(mesh);
			this.torpedoList.push({ mesh, vx: 15 * Math.cos(a), vy: 15 * Math.sin(a), damage: 1, isHoming: homing, isEnemy: false, lifetime: 3 });
		}
		const audio = (this._w as any).__audioSystem; if (audio) audio.playShoot();
	}

	private sonar() {
		const s = this.state; s.sonarCharges--; s.sonarCooldown = 8; s.sonarActive = 3; s.sonarPulsesUsed++;
		for (const e of this.enemies) e.revealed = true;
		const ring = new Mesh(new RingGeometry(0.5, 0.6, 32), new MeshBasicMaterial({ color: 0x76ff03, transparent: true, opacity: 0.8, side: DoubleSide, blending: AdditiveBlending }));
		ring.position.set(this.submarine.position.x, this.submarine.position.y, 0);
		this.gameContainer.add(ring);
		this.particles.push({ mesh: ring, vx: 0, vy: 0, vz: 0, life: 1.5, maxLife: 1.5 });
		const audio = (this._w as any).__audioSystem; if (audio) audio.playSonar();
	}

	private updateSub(dt: number) {
		this.propeller.rotation.x += dt * 15;
		(this.shieldBubble.material as MeshBasicMaterial).opacity = this.state.shieldTimer > 0 ? 0.15 + Math.sin(Date.now() * 0.005) * 0.05 : 0;
		this.playerLight.position.copy(this.submarine.position); this.playerLight.position.z += 2;
		const s = this.state;
		if (s.torpedoes < s.maxTorpedoes) {
			s.torpedoReloadTimer += dt;
			const rt = s.difficulty === 'insane' ? 2.5 : s.difficulty === 'hard' ? 1.8 : 1.2;
			if (s.torpedoReloadTimer >= rt) { s.torpedoReloadTimer = 0; s.torpedoes++; }
		}
		if (Math.random() < 0.3) this.spawnBubble(this.submarine.position.x - 1.1, this.submarine.position.y + (Math.random() - 0.5) * 0.2, 0.03 + Math.random() * 0.04);
		if (s.speedBoostTimer > 0 && Math.random() < 0.5) this.spawnBubble(this.submarine.position.x - 1.2, this.submarine.position.y + (Math.random() - 0.5) * 0.3, 0.05 + Math.random() * 0.05);
	}

	private spawnBubble(x: number, y: number, sz: number) {
		const mesh = new Mesh(new SphereGeometry(sz, 6, 6), new MeshBasicMaterial({ color: 0x80d0ff, transparent: true, opacity: 0.4, blending: AdditiveBlending }));
		mesh.position.set(x, y, Math.random() * 0.5 - 0.25);
		this.gameContainer.add(mesh);
		this.bubbles.push({ mesh, vy: 0.5 + Math.random() * 0.5, vx: (Math.random() - 0.5) * 0.3, life: 2 + Math.random() });
	}

	private handleSpawn(dt: number) {
		const s = this.state;
		if (s.waveEnemiesSpawned >= s.waveEnemiesTotal) return;
		s.spawnTimer -= dt;
		if (s.spawnTimer <= 0) {
			const diff = s.difficulty === 'hard' ? 1.2 : s.difficulty === 'insane' ? 1.5 : 1;
			s.spawnTimer = Math.max(0.4, (2 - s.wave * 0.05) / diff);
			if (s.wave % 5 === 0 && s.waveEnemiesSpawned === 0) this.spawn('boss');
			else {
				const types = ['patrol'] as string[];
				if (s.wave >= 2) types.push('hunter');
				if (s.wave >= 3) types.push('destroyer');
				if (s.wave >= 4) types.push('mine');
				if (s.wave >= 5) types.push('torpedo_boat');
				if (s.wave >= 7) types.push('gunboat');
				this.spawn(types[Math.floor(Math.random() * types.length)]);
			}
			s.waveEnemiesSpawned++;
		}
	}

	private spawn(type: string) {
		const s = this.state;
		const diff = s.difficulty === 'hard' ? 1.3 : s.difficulty === 'insane' ? 1.6 : 1;
		const ws = 1 + s.wave * 0.05;
		let hp = 1, spd = 2, fr = 3, pts = 100;
		const g = new Group();
		const depth = Math.floor(Math.random() * 3);

		if (type === 'patrol') {
			hp = 1; spd = 1.5 * diff; fr = 3 / diff; pts = 100;
			const b = new Mesh(new CylinderGeometry(0.2, 0.18, 1.2, 6), new MeshStandardMaterial({ color: 0x804020, emissive: 0x401000, emissiveIntensity: 0.3 }));
			b.rotation.z = Math.PI / 2; g.add(b);
			const t = new Mesh(new BoxGeometry(0.12, 0.15, 0.1), new MeshStandardMaterial({ color: 0x905030 }));
			t.position.y = 0.25; g.add(t);
		} else if (type === 'hunter') {
			hp = 2; spd = 3 * diff; fr = 2 / diff; pts = 200;
			const b = new Mesh(new CylinderGeometry(0.22, 0.2, 1.4, 6), new MeshStandardMaterial({ color: 0x802020, emissive: 0x600000, emissiveIntensity: 0.4 }));
			b.rotation.z = Math.PI / 2; g.add(b);
			const f = new Mesh(new BoxGeometry(0.02, 0.3, 0.15), new MeshStandardMaterial({ color: 0xaa3030 }));
			f.position.set(-0.5, 0.2, 0); g.add(f);
		} else if (type === 'destroyer') {
			hp = 3; spd = 1.2 * diff; fr = 2.5 / diff; pts = 300;
			g.add(new Mesh(new BoxGeometry(2, 0.3, 0.5), new MeshStandardMaterial({ color: 0x505050, metalness: 0.5 })));
			const cab = new Mesh(new BoxGeometry(0.6, 0.3, 0.3), new MeshStandardMaterial({ color: 0x606060 }));
			cab.position.y = 0.3; g.add(cab);
		} else if (type === 'mine') {
			hp = 1; spd = 0; fr = 999; pts = 50;
			const sp = new Mesh(new SphereGeometry(0.3, 8, 6), new MeshStandardMaterial({ color: 0x808080, emissive: 0xff4444, emissiveIntensity: 0.3 }));
			g.add(sp);
			for (let i = 0; i < 8; i++) {
				const sk = new Mesh(new ConeGeometry(0.05, 0.15, 4), new MeshStandardMaterial({ color: 0xff4444, emissive: 0xff0000, emissiveIntensity: 0.5 }));
				const a = (i / 8) * Math.PI * 2;
				sk.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0); sk.rotation.z = a - Math.PI / 2; g.add(sk);
			}
			const ch = new Mesh(new CylinderGeometry(0.01, 0.01, 2, 4), new MeshStandardMaterial({ color: 0x606060 }));
			ch.position.y = -1.2; g.add(ch);
		} else if (type === 'torpedo_boat') {
			hp = 2; spd = 2.5 * diff; fr = 2 / diff; pts = 250;
			const b = new Mesh(new CylinderGeometry(0.15, 0.12, 1, 6), new MeshStandardMaterial({ color: 0x606040, emissive: 0x303020, emissiveIntensity: 0.3 }));
			b.rotation.z = Math.PI / 2; g.add(b);
			const w = new Mesh(new BoxGeometry(0.3, 0.02, 0.6), new MeshStandardMaterial({ color: 0x707050 }));
			w.position.set(-0.2, 0, 0); g.add(w);
		} else if (type === 'gunboat') {
			hp = 2; spd = 1.8 * diff; fr = 0.8 / diff; pts = 200;
			g.add(new Mesh(new BoxGeometry(1.2, 0.25, 0.4), new MeshStandardMaterial({ color: 0x505030, metalness: 0.4 })));
			const gun = new Mesh(new CylinderGeometry(0.04, 0.04, 0.4, 6), new MeshStandardMaterial({ color: 0x707050 }));
			gun.rotation.z = Math.PI / 2; gun.position.set(0.5, 0.2, 0); g.add(gun);
		} else if (type === 'boss') {
			hp = Math.floor(10 + s.wave * 2); spd = 1 * diff; fr = 1.5 / diff; pts = 1000;
			const b = new Mesh(new CylinderGeometry(0.6, 0.5, 4, 8), new MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.2, emissive: 0xff2200, emissiveIntensity: 0.2 }));
			b.rotation.z = Math.PI / 2; g.add(b);
			const tw = new Mesh(new BoxGeometry(0.5, 0.5, 0.4), new MeshStandardMaterial({ color: 0x3a3a3a, metalness: 0.7 }));
			tw.position.y = 0.7; g.add(tw);
			for (let i = -1; i <= 1; i += 2) {
				const cn = new Mesh(new CylinderGeometry(0.06, 0.06, 0.6, 6), new MeshStandardMaterial({ color: 0xff4444, emissive: 0xff0000, emissiveIntensity: 0.4 }));
				cn.rotation.z = Math.PI / 2; cn.position.set(1.5, i * 0.3, 0); g.add(cn);
			}
			for (let i = -1; i <= 1; i += 2) {
				const eye = new Mesh(new SphereGeometry(0.08, 6, 6), new MeshBasicMaterial({ color: 0xff0000 }));
				eye.position.set(2, i * 0.15, 0.4); g.add(eye);
			}
		}

		hp = Math.ceil(hp * ws);
		let yp: number;
		if (type === 'destroyer' || type === 'gunboat') yp = DEPTH_Y[0] + 0.5;
		else if (type === 'mine') yp = DEPTH_Y[depth] + (Math.random() - 0.5) * 1.5;
		else if (type === 'boss') yp = DEPTH_Y[1];
		else yp = DEPTH_Y[depth] + (Math.random() - 0.5);

		g.position.set(type === 'mine' ? 14 + Math.random() * 8 : 16 + Math.random() * 4, yp, 0);
		this.gameContainer.add(g);
		const enemy: EnemyData = { mesh: g, type, hp, maxHp: hp, speed: spd, fireRate: fr, fireTimer: 1 + Math.random() * fr, points: pts, depth: (type !== 'destroyer' && type !== 'gunboat') ? depth : -1, vx: -spd, vy: 0, phase: 0, revealed: type !== 'mine' };
		this.enemies.push(enemy);
		if (type === 'boss') { this.currentBoss = enemy; this.bossHpBarBg.visible = true; this.bossHpBarFill.visible = true; }
	}

	private updateEnemies(dt: number) {
		for (let i = this.enemies.length - 1; i >= 0; i--) {
			const e = this.enemies[i];
			if (e.type === 'mine') {
				e.mesh.position.y += Math.sin(Date.now() * 0.002 + e.phase) * 0.001;
				e.mesh.rotation.z += dt * 0.3; e.phase += dt; e.mesh.position.x -= 0.3 * dt;
			} else if (e.type === 'boss') {
				e.phase += dt; e.mesh.position.x += e.vx * dt;
				e.mesh.position.y = DEPTH_Y[1] + Math.sin(e.phase * 0.5) * 2;
				if (e.mesh.position.x < 5) e.vx = Math.abs(e.speed) * 0.5;
				if (e.mesh.position.x > 10) e.vx = -Math.abs(e.speed);
				e.fireTimer -= dt;
				const hpRatio = e.hp / e.maxHp;
				// Multi-phase boss — more aggressive at lower HP
				const phaseFireRate = hpRatio > 0.5 ? e.fireRate : hpRatio > 0.25 ? e.fireRate * 0.6 : e.fireRate * 0.35;
				if (e.fireTimer <= 0) {
					e.fireTimer = phaseFireRate;
					if (hpRatio <= 0.25) {
						// Desperate phase: shotgun burst + depth charges
						for (let a = -0.4; a <= 0.4; a += 0.2) this.enemyFireAngled(e, a);
						this.spawnDC(e.mesh.position.x, e.mesh.position.y);
						this.spawnDC(e.mesh.position.x - 1, e.mesh.position.y);
					} else if (hpRatio <= 0.5) {
						// Enraged phase: triple shot + DC
						this.enemyFire(e);
						this.enemyFireAngled(e, 0.15);
						this.enemyFireAngled(e, -0.15);
						this.spawnDC(e.mesh.position.x, e.mesh.position.y);
					} else {
						this.enemyFire(e);
						this.spawnDC(e.mesh.position.x, e.mesh.position.y);
					}
				}
				// Boss eye glow pulsing based on HP
				const eyeIntensity = hpRatio > 0.5 ? 0.5 : hpRatio > 0.25 ? 0.8 : 1;
				for (const child of e.mesh.children) {
					const cm = child as Mesh;
					if (cm.material && (cm.material as MeshBasicMaterial).color) {
						const c = (cm.material as MeshBasicMaterial).color;
						if (c.r > 0.9 && c.g < 0.1) {
							(cm.material as MeshBasicMaterial).opacity = eyeIntensity + Math.sin(Date.now() * 0.01) * 0.2;
						}
					}
				}
				const ratio = e.hp / e.maxHp;
				this.bossHpBarFill.scale.x = Math.max(0, ratio);
				this.bossHpBarFill.position.x = -(1 - ratio) * 2;
			} else if (e.type === 'destroyer') {
				e.mesh.position.x += e.vx * dt; e.fireTimer -= dt;
				if (e.fireTimer <= 0) { e.fireTimer = e.fireRate; this.spawnDC(e.mesh.position.x, e.mesh.position.y - 0.5); }
			} else if (e.type === 'hunter') {
				const dx = this.submarine.position.x - e.mesh.position.x;
				const dy = this.submarine.position.y - e.mesh.position.y;
				const d = Math.sqrt(dx * dx + dy * dy);
				if (d > 0.1) { e.mesh.position.x += (dx / d) * e.speed * dt * 0.5; e.mesh.position.y += (dy / d) * e.speed * dt * 0.3; }
				e.mesh.position.x += e.vx * dt * 0.3;
				e.fireTimer -= dt; if (e.fireTimer <= 0) { e.fireTimer = e.fireRate; this.enemyFire(e); }
			} else {
				e.mesh.position.x += e.vx * dt; e.phase += dt; e.mesh.position.y += Math.sin(e.phase) * dt * 0.3;
				e.fireTimer -= dt; if (e.fireTimer <= 0) { e.fireTimer = e.fireRate; this.enemyFire(e); }
			}
			if (e.mesh.position.x < -16) {
				this.gameContainer.remove(e.mesh); this.enemies.splice(i, 1);
				if (e.type !== 'mine') this.state.waveEnemiesKilled++;
				if (e === this.currentBoss) { this.currentBoss = null; this.bossHpBarBg.visible = false; this.bossHpBarFill.visible = false; }
			}
		}
	}

	private enemyFire(en: EnemyData) {
		const dx = this.submarine.position.x - en.mesh.position.x;
		const dy = this.submarine.position.y - en.mesh.position.y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d < 0.1) return;
		const mesh = new Mesh(new CylinderGeometry(0.04, 0.03, 0.4, 6), new MeshStandardMaterial({ color: 0xff6600, emissive: 0xff4400, emissiveIntensity: 0.6 }));
		mesh.rotation.z = Math.PI / 2; mesh.position.copy(en.mesh.position);
		const sp = en.type === 'boss' ? 8 : 6;
		this.gameContainer.add(mesh);
		this.torpedoList.push({ mesh, vx: (dx / d) * sp, vy: (dy / d) * sp, damage: 1, isHoming: false, isEnemy: true, lifetime: 4 });
		const audio = (this._w as any).__audioSystem; if (audio) audio.playEnemyShoot();
	}

	private enemyFireAngled(en: EnemyData, angleOffset: number) {
		const dx = this.submarine.position.x - en.mesh.position.x;
		const dy = this.submarine.position.y - en.mesh.position.y;
		const d = Math.sqrt(dx * dx + dy * dy);
		if (d < 0.1) return;
		const baseAngle = Math.atan2(dy, dx) + angleOffset;
		const mesh = new Mesh(new CylinderGeometry(0.04, 0.03, 0.4, 6), new MeshStandardMaterial({ color: 0xff8800, emissive: 0xff6600, emissiveIntensity: 0.6 }));
		mesh.rotation.z = Math.PI / 2 + angleOffset; mesh.position.copy(en.mesh.position);
		const sp = en.type === 'boss' ? 7 : 5;
		this.gameContainer.add(mesh);
		this.torpedoList.push({ mesh, vx: Math.cos(baseAngle) * sp, vy: Math.sin(baseAngle) * sp, damage: 1, isHoming: false, isEnemy: true, lifetime: 4 });
	}

	private spawnDC(x: number, y: number) {
		const mesh = new Mesh(new CylinderGeometry(0.12, 0.12, 0.25, 8), new MeshStandardMaterial({ color: 0x606060, emissive: 0xff4400, emissiveIntensity: 0.3 }));
		mesh.position.set(x, y, 0); this.gameContainer.add(mesh);
		this.depthCharges.push({ mesh, vy: -3, targetDepth: DEPTH_Y[1 + Math.floor(Math.random() * 2)] });
	}

	private updateTorps(dt: number) {
		for (let i = this.torpedoList.length - 1; i >= 0; i--) {
			const t = this.torpedoList[i]; t.lifetime -= dt;
			if (t.isHoming && !t.isEnemy) {
				let near: EnemyData | null = null, nd = Infinity;
				for (const e of this.enemies) { const dx = e.mesh.position.x - t.mesh.position.x, dy = e.mesh.position.y - t.mesh.position.y; const d = Math.sqrt(dx * dx + dy * dy); if (d < nd) { nd = d; near = e; } }
				if (near && nd < 10) { const dx = near.mesh.position.x - t.mesh.position.x, dy = near.mesh.position.y - t.mesh.position.y, d = Math.sqrt(dx * dx + dy * dy); t.vx += (dx / d) * 20 * dt; t.vy += (dy / d) * 20 * dt; const sp = Math.sqrt(t.vx * t.vx + t.vy * t.vy); if (sp > 15) { t.vx = (t.vx / sp) * 15; t.vy = (t.vy / sp) * 15; } }
			}
			t.mesh.position.x += t.vx * dt; t.mesh.position.y += t.vy * dt;
			if (!t.isEnemy && Math.random() < 0.6) {
				this.spawnBubble(t.mesh.position.x - 0.3, t.mesh.position.y + (Math.random() - 0.5) * 0.1, 0.02 + Math.random() * 0.02);
				// Extra trail particles for homing torpedoes
				if (t.isHoming && Math.random() < 0.4) this.spawnBubble(t.mesh.position.x - 0.2, t.mesh.position.y + (Math.random() - 0.5) * 0.15, 0.03);
			}
			if (t.lifetime <= 0 || Math.abs(t.mesh.position.x) > 18 || Math.abs(t.mesh.position.y) > 10) { this.gameContainer.remove(t.mesh); this.torpedoList.splice(i, 1); }
		}
	}

	private updateDCs(dt: number) {
		const audio = (this._w as any).__audioSystem;
		for (let i = this.depthCharges.length - 1; i >= 0; i--) {
			const dc = this.depthCharges[i]; dc.mesh.position.y += dc.vy * dt; dc.mesh.rotation.x += dt * 2;
			if (dc.mesh.position.y <= dc.targetDepth) {
				this.boom(dc.mesh.position.x, dc.mesh.position.y, 0xff8800, 8); if (audio) audio.playExplosion();
				const dx = this.submarine.position.x - dc.mesh.position.x, dy = this.submarine.position.y - dc.mesh.position.y;
				if (Math.sqrt(dx * dx + dy * dy) < 2) this.dmgPlayer(); else this.state.depthChargesDodged++;
				this.gameContainer.remove(dc.mesh); this.depthCharges.splice(i, 1);
			} else if (dc.mesh.position.y < -9) { this.gameContainer.remove(dc.mesh); this.depthCharges.splice(i, 1); }
		}
	}

	private updatePUs(dt: number) {
		for (let i = this.powerUpList.length - 1; i >= 0; i--) {
			const p = this.powerUpList[i]; p.phase += dt;
			p.mesh.position.y += Math.sin(p.phase * 2) * dt * 0.3; p.mesh.position.x -= 0.5 * dt; p.mesh.rotation.y += dt * 2;
			const dx = this.submarine.position.x - p.mesh.position.x, dy = this.submarine.position.y - p.mesh.position.y;
			if (Math.sqrt(dx * dx + dy * dy) < 1) { this.collectPU(p); this.gameContainer.remove(p.mesh); this.powerUpList.splice(i, 1); }
			else if (p.mesh.position.x < -16) { this.gameContainer.remove(p.mesh); this.powerUpList.splice(i, 1); }
		}
	}

	private collectPU(p: PowerUpData) {
		const s = this.state; s.powerUpsCollected++;
		if (p.type === 'spread') { s.spreadShotTimer = 10; s.powerUpTextName = 'SPREAD TORPEDOES'; }
		else if (p.type === 'shield') { s.shieldTimer = 12; s.powerUpTextName = 'SHIELD ACTIVE'; }
		else if (p.type === 'speed') { s.speedBoostTimer = 8; s.powerUpTextName = 'SPEED BOOST'; }
		else if (p.type === 'sonar') { s.sonarCharges = Math.min(s.sonarCharges + 2, 5); s.powerUpTextName = 'SONAR +2'; }
		else if (p.type === 'life') { s.lives++; s.powerUpTextName = 'EXTRA LIFE'; }
		else if (p.type === 'homing') { s.homingTimer = 10; s.powerUpTextName = 'HOMING TORPEDOES'; }
		s.powerUpTextTimer = 2;
		this.boom(this.submarine.position.x, this.submarine.position.y, 0x76ff03, 6);
		const audio = (this._w as any).__audioSystem; if (audio) audio.playPowerUp();
	}

	private spawnPU(x: number, y: number) {
		const types = ['spread', 'shield', 'speed', 'sonar', 'life', 'homing'];
		const type = types[Math.floor(Math.random() * types.length)];
		const g = new Group();
		const colors: Record<string, number> = { spread: 0x00e5ff, shield: 0x00e5ff, speed: 0xffd740, sonar: 0x76ff03, life: 0xff4444, homing: 0xff6600 };
		g.add(new Mesh(new SphereGeometry(0.2, 8, 6), new MeshBasicMaterial({ color: colors[type], blending: AdditiveBlending })));
		g.add(new Mesh(new TorusGeometry(0.35, 0.03, 6, 16), new MeshBasicMaterial({ color: colors[type], transparent: true, opacity: 0.6, blending: AdditiveBlending })));
		g.position.set(x, y, 0); this.gameContainer.add(g);
		this.powerUpList.push({ mesh: g, type, vy: 0, phase: Math.random() * Math.PI * 2 });
	}

	private checkCollisions() {
		const s = this.state;
		for (let ti = this.torpedoList.length - 1; ti >= 0; ti--) {
			const t = this.torpedoList[ti]; if (t.isEnemy) continue;
			for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
				const e = this.enemies[ei];
				const dx = t.mesh.position.x - e.mesh.position.x, dy = t.mesh.position.y - e.mesh.position.y;
				const hd = e.type === 'boss' ? 2 : e.type === 'mine' ? 0.5 : 0.8;
				if (Math.sqrt(dx * dx + dy * dy) < hd) {
					e.hp -= t.damage; s.torpedoHits++;
					this.boom(t.mesh.position.x, t.mesh.position.y, 0x00e5ff, 4);
					const audio = (this._w as any).__audioSystem; if (audio) audio.playHit();
					this.gameContainer.remove(t.mesh); this.torpedoList.splice(ti, 1);
					if (e.hp <= 0) this.killEnemy(e, ei);
					break;
				}
			}
		}
		if (s.invincibleTimer <= 0) {
			for (let ti = this.torpedoList.length - 1; ti >= 0; ti--) {
				const t = this.torpedoList[ti]; if (!t.isEnemy) continue;
				const dx = t.mesh.position.x - this.submarine.position.x, dy = t.mesh.position.y - this.submarine.position.y;
				if (Math.sqrt(dx * dx + dy * dy) < 0.8) { this.gameContainer.remove(t.mesh); this.torpedoList.splice(ti, 1); this.dmgPlayer(); }
			}
			for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
				const e = this.enemies[ei]; if (e.type !== 'mine') continue;
				const dx = this.submarine.position.x - e.mesh.position.x, dy = this.submarine.position.y - e.mesh.position.y;
				if (Math.sqrt(dx * dx + dy * dy) < 0.8) { this.killEnemy(e, ei); this.dmgPlayer(); }
			}
		}
		// Mine chain collisions — torpedoes hitting chain mines
		for (let ti = this.torpedoList.length - 1; ti >= 0; ti--) {
			const t = this.torpedoList[ti]; if (t.isEnemy) continue;
			for (const chain of this.mineChains) {
				for (let mi = 0; mi < chain.mines.length; mi++) {
					const mine = chain.mines[mi]; if (!mine.alive) continue;
					const dx = t.mesh.position.x - mine.x;
					const dy = t.mesh.position.y - mine.y;
					if (Math.sqrt(dx * dx + dy * dy) < 0.6) {
						this.gameContainer.remove(t.mesh); this.torpedoList.splice(ti, 1);
						s.torpedoHits++;
						this.triggerMineChainExplosion(chain, mi);
						break;
					}
				}
			}
		}
		// Player colliding with chain mines
		if (s.invincibleTimer <= 0) {
			for (const chain of this.mineChains) {
				for (let mi = 0; mi < chain.mines.length; mi++) {
					const mine = chain.mines[mi]; if (!mine.alive) continue;
					const dx = this.submarine.position.x - mine.x;
					const dy = this.submarine.position.y - mine.y;
					if (Math.sqrt(dx * dx + dy * dy) < 0.7) {
						this.triggerMineChainExplosion(chain, mi);
						this.dmgPlayer();
						break;
					}
				}
			}
		}
	}

	private killEnemy(e: EnemyData, idx: number) {
		const s = this.state;
		const color = e.type === 'mine' ? 0xff4444 : e.type === 'boss' ? 0xff8800 : 0xff6600;
		this.boom(e.mesh.position.x, e.mesh.position.y, color, e.type === 'boss' ? 20 : 10);
		this.spawnShockwave(e.mesh.position.x, e.mesh.position.y, color, e.type === 'boss' ? 5 : 2);
		const audio = (this._w as any).__audioSystem; if (audio) audio.playExplosion();
		s.score += e.points * (1 + s.combo * 0.1); s.kills++; s.waveEnemiesKilled++;
		if (e.type === 'mine') s.minesCleared++;
		if (e.type === 'boss') {
			s.bossesKilled++; this.currentBoss = null; this.bossHpBarBg.visible = false; this.bossHpBarFill.visible = false;
			this.shake(0.4, 0.8);
		} else this.shake(0.15, 0.3);
		s.combo++; s.comboTimer = 3; if (s.combo > s.bestCombo) s.bestCombo = s.combo;
		if (Math.random() < (e.type === 'boss' ? 1 : 0.15)) this.spawnPU(e.mesh.position.x, e.mesh.position.y);
		this.gameContainer.remove(e.mesh); this.enemies.splice(idx, 1);
	}

	private dmgPlayer() {
		const s = this.state; const audio = (this._w as any).__audioSystem;
		if (s.shieldTimer > 0) { s.shieldTimer = 0; this.boom(this.submarine.position.x, this.submarine.position.y, 0x00e5ff, 8); if (audio) audio.playShieldBreak(); return; }
		s.lives--; s.invincibleTimer = 2; s.combo = 0; s.comboTimer = 0;
		this.boom(this.submarine.position.x, this.submarine.position.y, 0xff4444, 10);
		this.shake(0.3, 0.5); if (audio) audio.playDeath();
		if (s.lives <= 0) this.endGame();
	}

	private boom(x: number, y: number, color: number, count: number) {
		for (let i = 0; i < count; i++) {
			const mesh = new Mesh(new SphereGeometry(0.04 + Math.random() * 0.06, 4, 4), new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: AdditiveBlending }));
			mesh.position.set(x, y, (Math.random() - 0.5) * 0.5); this.gameContainer.add(mesh);
			const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4;
			this.particles.push({ mesh, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (Math.random() - 0.5) * 2, life: 0.5 + Math.random() * 0.5, maxLife: 0.5 + Math.random() * 0.5 });
		}
	}

	private updateParticles(dt: number) {
		for (let i = this.particles.length - 1; i >= 0; i--) {
			const p = this.particles[i]; p.life -= dt;
			p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
			if (p.mesh.geometry instanceof RingGeometry) p.mesh.scale.setScalar(1 + (1 - p.life / p.maxLife) * 15);
			(p.mesh.material as MeshBasicMaterial).opacity = Math.max(0, p.life / p.maxLife);
			p.mesh.scale.multiplyScalar(0.98);
			if (p.life <= 0) { this.gameContainer.remove(p.mesh); this.particles.splice(i, 1); }
		}
	}

	private updateBubbles(dt: number) {
		for (let i = this.bubbles.length - 1; i >= 0; i--) {
			const b = this.bubbles[i]; b.life -= dt;
			b.mesh.position.y += b.vy * dt; b.mesh.position.x += b.vx * dt;
			b.vx += (Math.random() - 0.5) * dt * 2;
			(b.mesh.material as MeshBasicMaterial).opacity = Math.max(0, b.life / 3) * 0.4;
			if (b.life <= 0) { this.gameContainer.remove(b.mesh); this.bubbles.splice(i, 1); }
		}
	}

	private shake(i: number, d: number) { this.state.screenShakeTimer = d; this.state.screenShakeIntensity = i; }

	private updateTimers(dt: number) {
		const s = this.state;
		if (s.shieldTimer > 0) s.shieldTimer -= dt;
		if (s.speedBoostTimer > 0) s.speedBoostTimer -= dt;
		if (s.spreadShotTimer > 0) s.spreadShotTimer -= dt;
		if (s.homingTimer > 0) s.homingTimer -= dt;
		if (s.invincibleTimer > 0) { s.invincibleTimer -= dt; this.submarine.visible = Math.sin(Date.now() * 0.02) > 0; } else this.submarine.visible = true;
		if (s.sonarCooldown > 0) s.sonarCooldown -= dt;
		if (s.sonarActive > 0) s.sonarActive -= dt;
		if (s.comboTimer > 0) { s.comboTimer -= dt; if (s.comboTimer <= 0) s.combo = 0; }
		if (s.waveAnnounceTimer > 0) s.waveAnnounceTimer -= dt;
		if (s.powerUpTextTimer > 0) s.powerUpTextTimer -= dt;
		if (s.screenShakeTimer > 0) s.screenShakeTimer -= dt;
	}

	private updateEnv(_dt: number) {
		for (const ray of this.lightRays) (ray.material as MeshBasicMaterial).opacity = 0.03 + Math.sin(Date.now() * 0.001 + ray.position.x) * 0.02;
		if (Math.random() < 0.05) this.spawnBubble(this.submarine.position.x + (Math.random() - 0.5) * 20, -7 + Math.random(), 0.02 + Math.random() * 0.03);
		while (this.bubbles.length > 50) { this.gameContainer.remove(this.bubbles[0].mesh); this.bubbles.shift(); }
		while (this.particles.length > 80) { this.gameContainer.remove(this.particles[0].mesh); this.particles.shift(); }

		// Seaweed sway
		const swayTime = Date.now() * 0.001;
		for (const weed of this.seaweed) {
			weed.rotation.z = Math.sin(swayTime * 0.8 + weed.position.x * 0.5) * 0.15;
			weed.rotation.x = Math.sin(swayTime * 0.6 + weed.position.x * 0.3) * 0.08;
		}

		// Caustic shimmer
		this.causticLight.position.x = this.submarine.position.x + Math.sin(swayTime * 1.2) * 3;
		this.causticLight.intensity = 0.5 + Math.sin(swayTime * 2.5) * 0.3 + Math.sin(swayTime * 1.7) * 0.2;
	}

	private updateAmbientLife(dt: number) {
		// Jellyfish drift and pulse
		for (const jf of this.jellyfish) {
			jf.phase += dt * jf.pulseRate;
			jf.mesh.position.x += jf.vx * dt;
			jf.mesh.position.y = jf.baseY + Math.sin(jf.phase * 0.5) * 0.5;
			// Pulse scale
			const pulse = 1 + Math.sin(jf.phase) * 0.15;
			jf.mesh.scale.set(pulse, 0.8 + Math.sin(jf.phase) * 0.2, pulse);
			// Wrap around
			if (jf.mesh.position.x > 20) jf.mesh.position.x = -20;
			if (jf.mesh.position.x < -20) jf.mesh.position.x = 20;
		}

		// Fish school movement
		for (const fs of this.fishSchools) {
			fs.phase += dt;
			fs.group.position.x += fs.vx * dt;
			fs.group.position.y += Math.sin(fs.phase * 1.5) * dt * 0.2;
			// Slight school wobble
			fs.group.rotation.z = Math.sin(fs.phase * 2) * 0.05;
			// Wrap
			if (fs.vx > 0 && fs.group.position.x > 20) fs.group.position.x = -20;
			if (fs.vx < 0 && fs.group.position.x < -20) fs.group.position.x = 20;
		}
	}

	private updateDepthEffects() {
		const s = this.state;
		const scheme = COLOR_SCHEMES[s.colorScheme];
		// Dynamic fog density based on depth
		const fogDensities = [0.025, 0.04, 0.065];
		const targetDensity = fogDensities[s.depthLevel];
		this.fog.density += (targetDensity - this.fog.density) * 0.05;
		// Ambient light intensity decreases with depth
		const ambientLevels = [0.6, 0.4, 0.2];
		this.ambientLight.intensity += (ambientLevels[s.depthLevel] - this.ambientLight.intensity) * 0.05;
		// Player light radius increases with depth
		const lightDist = [12, 15, 20];
		this.playerLight.distance = lightDist[s.depthLevel];
		// Light ray visibility — dimmer at depth
		const rayOpacityBase = [0.04, 0.02, 0.005];
		for (const ray of this.lightRays) {
			const base = rayOpacityBase[s.depthLevel];
			(ray.material as MeshBasicMaterial).opacity = base + Math.sin(Date.now() * 0.001 + ray.position.x) * base * 0.5;
		}
	}

	private updateThermalVents(dt: number) {
		for (const vent of this.thermalVents) {
			vent.phase += dt;
			vent.nextBurst -= dt;

			// Glow pulsing
			const glowChild = vent.mesh.children[1];
			if (glowChild) {
				(glowChild as Mesh).material = (glowChild as Mesh).material as MeshBasicMaterial;
				((glowChild as Mesh).material as MeshBasicMaterial).opacity = 0.2 + Math.sin(vent.phase * 3) * 0.2;
			}

			if (vent.nextBurst <= 0) {
				vent.active = true;
				vent.nextBurst = 5 + Math.random() * 8;

				// Burst of hot bubbles upward
				for (let i = 0; i < 8; i++) {
					const sz = 0.05 + Math.random() * 0.08;
					const mesh = new Mesh(
						new SphereGeometry(sz, 4, 4),
						new MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0.6, blending: AdditiveBlending })
					);
					mesh.position.set(
						vent.x + (Math.random() - 0.5) * 0.3,
						vent.baseY + 0.5 + Math.random() * 0.3,
						(Math.random() - 0.5) * 0.3
					);
					this.gameContainer.add(mesh);
					this.particles.push({
						mesh, vx: (Math.random() - 0.5) * 0.5,
						vy: 3 + Math.random() * 4, vz: (Math.random() - 0.5) * 0.3,
						life: 1.5 + Math.random(), maxLife: 2,
					});
				}

				// Check if player is above the vent
				const dx = this.submarine.position.x - vent.x;
				const subAboveVent = Math.abs(dx) < 1.5 && this.submarine.position.y < vent.baseY + 4;
				if (subAboveVent && this.state.playing) {
					// Push sub upward and deal minor damage
					this.submarine.position.y = Math.min(DEPTH_Y[0] + 0.5, this.submarine.position.y + 1);
					if (this.state.shieldTimer <= 0 && this.state.invincibleTimer <= 0 && Math.random() < 0.3) {
						this.dmgPlayer();
					}
				}

				const audio = (this._w as any).__audioSystem;
				if (audio) audio.playSfxPublic(200, 'sine', 0.4, 0.08);
			}
		}
	}

	private updateCurrents(dt: number) {
		const t = Date.now() * 0.001;
		for (const zone of this.currentZones) {
			// Visual pulsing of current zone
			const mat = zone.mesh.material as MeshBasicMaterial;
			mat.opacity = 0.015 + Math.sin(t * 2 + zone.x) * 0.01;

			if (!this.state.playing) continue;

			// Check if sub is inside the current zone
			const sx = this.submarine.position.x;
			const sy = this.submarine.position.y;
			const hw = zone.width / 2;
			const hh = zone.height / 2;
			if (sx > zone.x - hw && sx < zone.x + hw && sy > zone.y - hh && sy < zone.y + hh) {
				// Apply current force
				this.submarine.position.x += zone.dx * zone.strength * dt;
				this.submarine.position.y += zone.dy * zone.strength * dt;
				// Clamp position
				this.submarine.position.x = Math.max(-12, Math.min(12, this.submarine.position.x));
				this.submarine.position.y = Math.max(DEPTH_Y[2] - 0.5, Math.min(DEPTH_Y[0] + 0.5, this.submarine.position.y));

				// Spawn current indicator particles
				if (Math.random() < 0.15) {
					const mesh = new Mesh(
						new PlaneGeometry(0.15, 0.02),
						new MeshBasicMaterial({ color: 0x40e0d0, transparent: true, opacity: 0.3, blending: AdditiveBlending, side: DoubleSide })
					);
					mesh.position.set(
						zone.x + (Math.random() - 0.5) * zone.width,
						zone.y + (Math.random() - 0.5) * zone.height,
						(Math.random() - 0.5) * 0.3
					);
					mesh.rotation.z = Math.atan2(zone.dy, zone.dx);
					this.gameContainer.add(mesh);
					this.particles.push({
						mesh, vx: zone.dx * 2, vy: zone.dy * 2, vz: 0,
						life: 1, maxLife: 1,
					});
				}
			}
		}
	}

	private updateDamageVisuals(dt: number) {
		const s = this.state;
		if (!s.playing) {
			(this.damageOverlay.material as MeshBasicMaterial).opacity = 0;
			this.subDamageState = 0;
			return;
		}

		// Determine damage state from lives
		const maxLives = s.mode === 'zen' ? 99 : s.difficulty === 'normal' ? 3 : s.difficulty === 'hard' ? 2 : 1;
		const lifeRatio = s.lives / maxLives;
		if (lifeRatio > 0.66) this.subDamageState = 0;
		else if (lifeRatio > 0.33) this.subDamageState = 1;
		else if (s.lives > 1) this.subDamageState = 2;
		else this.subDamageState = 3;

		// Hull color shift based on damage
		const hullMesh = this.submarine.children[0] as Mesh;
		if (hullMesh) {
			const mat = hullMesh.material as MeshStandardMaterial;
			const dmgColors = [0x2a4a5a, 0x3a4a4a, 0x4a3a3a, 0x5a2a2a];
			mat.color.set(dmgColors[this.subDamageState]);
			mat.emissiveIntensity = this.subDamageState === 3 ? 0.4 + Math.sin(Date.now() * 0.008) * 0.2 : 0.2;
			if (this.subDamageState >= 2) {
				mat.emissive.set(0x300800);
			} else {
				mat.emissive.set(0x001830);
			}
		}

		// Damage overlay flash
		const overlayMat = this.damageOverlay.material as MeshBasicMaterial;
		if (s.invincibleTimer > 1.5) {
			// Just took damage — bright flash
			overlayMat.opacity = Math.max(0, (s.invincibleTimer - 1.5) * 0.3);
		} else if (this.subDamageState === 3) {
			// Critical — pulsing red
			overlayMat.opacity = 0.03 + Math.sin(Date.now() * 0.006) * 0.02;
		} else {
			overlayMat.opacity = Math.max(0, overlayMat.opacity - dt * 2);
		}
		this.damageOverlay.position.set(this._w.camera.position.x, this._w.camera.position.y, this._w.camera.position.z - 1);

		// Smoke/sparks from damaged sub
		if (this.subDamageState >= 2 && Math.random() < 0.1) {
			const mesh = new Mesh(
				new SphereGeometry(0.03 + Math.random() * 0.04, 4, 4),
				new MeshBasicMaterial({ color: this.subDamageState === 3 ? 0xff4400 : 0x666666, transparent: true, opacity: 0.5 })
			);
			mesh.position.set(
				this.submarine.position.x + (Math.random() - 0.5) * 0.8,
				this.submarine.position.y + 0.2,
				(Math.random() - 0.5) * 0.2
			);
			this.gameContainer.add(mesh);
			this.particles.push({
				mesh, vx: (Math.random() - 0.5) * 0.5,
				vy: 0.3 + Math.random() * 0.5, vz: 0,
				life: 0.8 + Math.random() * 0.5, maxLife: 1.3,
			});
		}
	}

	// ── Treasure System ──────────────────────────────────────────
	private spawnTreasure() {
		const x = (Math.random() - 0.5) * 20;
		const y = 4;
		const group = new Group();
		// Chest body
		const body = new Mesh(
			new BoxGeometry(0.5, 0.35, 0.35),
			new MeshStandardMaterial({ color: 0x8b4513, roughness: 0.7, metalness: 0.3 })
		);
		group.add(body);
		// Lid
		const lid = new Mesh(
			new BoxGeometry(0.52, 0.12, 0.37),
			new MeshStandardMaterial({ color: 0xa0522d, roughness: 0.6, metalness: 0.3 })
		);
		lid.position.y = 0.22;
		group.add(lid);
		// Gold trim
		const trim = new Mesh(
			new BoxGeometry(0.54, 0.04, 0.08),
			new MeshStandardMaterial({ color: 0xffd700, emissive: 0xffd700, emissiveIntensity: 0.4, metalness: 0.9 })
		);
		trim.position.y = 0.14;
		group.add(trim);
		// Glow
		const glow = new Mesh(
			new SphereGeometry(0.4, 8, 8),
			new MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.15, blending: AdditiveBlending })
		);
		group.add(glow);
		group.position.set(x, y, 0);
		this.gameContainer.add(group);
		const waveMultiplier = Math.floor(this.state.wave / 3) + 1;
		this.treasures.push({ mesh: group, x, y, vy: -0.4 - Math.random() * 0.3, phase: Math.random() * Math.PI * 2, value: 500 * waveMultiplier, collected: false });
	}

	private updateTreasures(dt: number) {
		this.treasureSpawnTimer += dt;
		const spawnInterval = this.state.mode === 'zen' ? 8 : 15;
		if (this.treasureSpawnTimer >= spawnInterval) {
			this.treasureSpawnTimer = 0;
			this.spawnTreasure();
		}

		const sx = this.submarine.position.x;
		const sy = this.submarine.position.y;
		for (let i = this.treasures.length - 1; i >= 0; i--) {
			const t = this.treasures[i];
			t.phase += dt * 2;
			t.y += t.vy * dt;
			t.mesh.position.y = t.y + Math.sin(t.phase) * 0.15;
			t.mesh.position.x = t.x + Math.sin(t.phase * 0.7) * 0.3;
			t.mesh.rotation.y += dt * 0.8;

			// Proximity glow boost
			const dx = sx - t.mesh.position.x;
			const dy = sy - t.mesh.position.y;
			const dist = Math.sqrt(dx * dx + dy * dy);
			if (dist < 3) {
				const glowChild = t.mesh.children[3] as Mesh;
				if (glowChild) {
					(glowChild.material as MeshBasicMaterial).opacity = 0.15 + (1 - dist / 3) * 0.2;
				}
			}

			// Collect
			if (dist < 1.2 && !t.collected) {
				t.collected = true;
				this.state.score += t.value;
				this.treasuresCollected++;
				this.boom(t.mesh.position.x, t.mesh.position.y, 0xffd700, 15);
				this.spawnShockwave(t.mesh.position.x, t.mesh.position.y, 0xffd700, 3);
				this.state.powerUpTextName = `TREASURE +${t.value}`;
				this.state.powerUpTextTimer = 2;
				const audio = (this._w as any).__audioSystem;
				if (audio) audio.playPowerUp();
				this.gameContainer.remove(t.mesh);
				this.treasures.splice(i, 1);
				continue;
			}

			// Remove if fallen too far
			if (t.y < -10) {
				this.gameContainer.remove(t.mesh);
				this.treasures.splice(i, 1);
			}
		}
	}

	// ── Mine Chains ──────────────────────────────────────────────
	private spawnMineChains() {
		const chainCount = 3;
		for (let c = 0; c < chainCount; c++) {
			const baseX = (Math.random() - 0.5) * 20;
			const baseY = DEPTH_Y[Math.floor(Math.random() * 3)];
			const mineCount = 3 + Math.floor(Math.random() * 3);
			const mines: MineChainData['mines'] = [];
			const linkMeshes: Mesh[] = [];

			for (let m = 0; m < mineCount; m++) {
				const mx = baseX + m * (1.2 + Math.random() * 0.5) * (Math.random() < 0.5 ? 1 : -1);
				const my = baseY + (Math.random() - 0.5) * 2;
				const mineMesh = new Mesh(
					new SphereGeometry(0.25, 8, 8),
					new MeshStandardMaterial({ color: 0x444444, roughness: 0.6, metalness: 0.8 })
				);
				// Spikes
				for (let sp = 0; sp < 6; sp++) {
					const spike = new Mesh(
						new ConeGeometry(0.06, 0.15, 4),
						new MeshStandardMaterial({ color: 0x666666, metalness: 0.7 })
					);
					const phi = (sp / 6) * Math.PI * 2;
					spike.position.set(Math.cos(phi) * 0.25, Math.sin(phi) * 0.25, 0);
					spike.rotation.z = phi - Math.PI / 2;
					mineMesh.add(spike);
				}
				// Red warning light
				const light = new Mesh(
					new SphereGeometry(0.06, 6, 6),
					new MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.8 })
				);
				mineMesh.add(light);
				mineMesh.position.set(mx, my, 0);
				this.gameContainer.add(mineMesh);
				mines.push({ mesh: mineMesh, x: mx, y: my, alive: true });

				// Chain link to previous mine
				if (m > 0) {
					const prev = mines[m - 1];
					const linkMat = new MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.3 });
					const dx = mx - prev.x;
					const dy = my - prev.y;
					const linkLen = Math.sqrt(dx * dx + dy * dy);
					const link = new Mesh(new PlaneGeometry(linkLen, 0.04), linkMat);
					link.position.set((mx + prev.x) / 2, (my + prev.y) / 2, 0);
					link.rotation.z = Math.atan2(dy, dx);
					this.gameContainer.add(link);
					linkMeshes.push(link);
				}
			}
			this.mineChains.push({ mines, linkMeshes });
		}
	}

	private updateMineChains(_dt: number) {
		// Pulsate mine warning lights
		for (const chain of this.mineChains) {
			for (const mine of chain.mines) {
				if (!mine.alive) continue;
				const lightChild = mine.mesh.children[mine.mesh.children.length - 1] as Mesh;
				if (lightChild) {
					(lightChild.material as MeshBasicMaterial).opacity = 0.4 + Math.sin(Date.now() * 0.003 + mine.x) * 0.4;
				}
			}
		}
	}

	private triggerMineChainExplosion(chain: MineChainData, startIdx: number) {
		const detonateQueue = [startIdx];
		const detonated = new Set<number>();
		const detonate = () => {
			if (detonateQueue.length === 0) return;
			const idx = detonateQueue.shift()!;
			if (detonated.has(idx)) return;
			detonated.add(idx);
			const mine = chain.mines[idx];
			if (!mine.alive) return;
			mine.alive = false;
			this.boom(mine.x, mine.y, 0xff6600, 20);
			this.spawnShockwave(mine.x, mine.y, 0xff4400, 4);
			this.shake(0.15, 0.3);
			const audio = (this._w as any).__audioSystem;
			if (audio) audio.playExplosion();
			this.gameContainer.remove(mine.mesh);
			this.state.score += 150;
			this.state.minesCleared++;

			// Damage nearby enemies
			for (const e of this.enemies) {
				const dx = e.mesh.position.x - mine.x;
				const dy = e.mesh.position.y - mine.y;
				if (dx * dx + dy * dy < 9) {
					e.hp -= 2;
				}
			}

			// Queue adjacent mines
			if (idx > 0 && chain.mines[idx - 1].alive) detonateQueue.push(idx - 1);
			if (idx < chain.mines.length - 1 && chain.mines[idx + 1].alive) detonateQueue.push(idx + 1);
			setTimeout(detonate, 150);
		};
		detonate();
		// Remove chain links
		for (const link of chain.linkMeshes) {
			this.gameContainer.remove(link);
		}
		chain.linkMeshes = [];
	}

	// ── Bioluminescent Plankton ──────────────────────────────────
	private spawnBioluminescence() {
		const count = 80;
		for (let i = 0; i < count; i++) {
			const x = (Math.random() - 0.5) * 30;
			const y = -8 + Math.random() * 12;
			const size = 0.02 + Math.random() * 0.04;
			const mesh = new Mesh(
				new SphereGeometry(size, 4, 4),
				new MeshBasicMaterial({
					color: Math.random() < 0.3 ? 0x00ffaa : Math.random() < 0.5 ? 0x00ccff : 0x40e0d0,
					transparent: true,
					opacity: 0.05 + Math.random() * 0.1,
					blending: AdditiveBlending,
				})
			);
			mesh.position.set(x, y, -2 + Math.random() * 4);
			this.gameContainer.add(mesh);
			this.plankton.push({ mesh, x, y, baseOpacity: 0.05 + Math.random() * 0.1, phase: Math.random() * Math.PI * 2 });
		}
	}

	private updatePlankton(dt: number) {
		const sx = this.submarine.position.x;
		const sy = this.submarine.position.y;
		for (const p of this.plankton) {
			p.phase += dt * (0.5 + Math.random() * 0.2);
			p.mesh.position.y = p.y + Math.sin(p.phase) * 0.3;
			p.mesh.position.x = p.x + Math.sin(p.phase * 0.6) * 0.2;
			// React to submarine proximity — glow brighter when sub passes
			const dx = sx - p.mesh.position.x;
			const dy = sy - p.mesh.position.y;
			const dist = Math.sqrt(dx * dx + dy * dy);
			const mat = p.mesh.material as MeshBasicMaterial;
			if (dist < 4) {
				const excitement = 1 - dist / 4;
				mat.opacity = p.baseOpacity + excitement * 0.4;
			} else {
				mat.opacity = p.baseOpacity + Math.sin(p.phase * 2) * 0.03;
			}
		}
	}

	// ── Shockwave Effects ────────────────────────────────────────
	private spawnShockwave(x: number, y: number, color: number, maxRadius: number) {
		const mesh = new Mesh(
			new RingGeometry(0.1, 0.2, 32),
			new MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: DoubleSide, blending: AdditiveBlending })
		);
		mesh.position.set(x, y, 0.1);
		this.gameContainer.add(mesh);
		this.shockwaves.push({ mesh, life: 0, maxLife: 0.8, maxRadius });
	}

	private updateShockwaves(dt: number) {
		for (let i = this.shockwaves.length - 1; i >= 0; i--) {
			const sw = this.shockwaves[i];
			sw.life += dt;
			const t = sw.life / sw.maxLife;
			if (t >= 1) {
				this.gameContainer.remove(sw.mesh);
				this.shockwaves.splice(i, 1);
				continue;
			}
			const radius = sw.maxRadius * t;
			sw.mesh.scale.set(radius, radius, 1);
			(sw.mesh.material as MeshBasicMaterial).opacity = 0.6 * (1 - t);
		}
	}

	// ── Enemy Formations ──────────────────────────────────────────
	private updateFormations(dt: number) {
		if (!this.state.playing || this.state.wave < 4) return;
		this.formationTimer += dt;
		const interval = this.state.difficulty === 'insane' ? 20 : this.state.difficulty === 'hard' ? 30 : 40;
		if (this.formationTimer >= interval) {
			this.formationTimer = 0;
			this.spawnFormation();
		}
	}

	private spawnFormation() {
		const formationType = Math.random();
		const depthIdx = Math.floor(Math.random() * 3);
		const baseY = DEPTH_Y[depthIdx];

		if (formationType < 0.33) {
			// V-formation
			for (let i = 0; i < 5; i++) {
				const offsetX = (i - 2) * 1.5;
				const offsetY = -Math.abs(i - 2) * 0.8;
				const type = i === 2 ? 'destroyer' : 'patrol';
				this.spawnAt(type, 15 + offsetX, baseY + offsetY);
			}
			this.state.waveAnnounceName = '⚠ V-FORMATION INCOMING!';
			this.state.waveAnnounceTimer = 2;
		} else if (formationType < 0.66) {
			// Flanking — enemies from both sides
			for (let i = 0; i < 3; i++) {
				this.spawnAt('hunter', 15, baseY + (i - 1) * 1.5);
				this.spawnAt('hunter', -15, baseY + (i - 1) * 1.5);
			}
			this.state.waveAnnounceName = '⚠ FLANKING MANEUVER!';
			this.state.waveAnnounceTimer = 2;
		} else {
			// Convoy line — single file
			for (let i = 0; i < 6; i++) {
				this.spawnAt(i === 0 ? 'destroyer' : 'patrol', 15 + i * 2.5, baseY);
			}
			this.state.waveAnnounceName = '⚠ CONVOY DETECTED!';
			this.state.waveAnnounceTimer = 2;
		}
		const audio = (this._w as any).__audioSystem;
		if (audio) audio.playWaveStart();
	}

	private spawnAt(type: string, x: number, y: number) {
		this.spawn(type);
		const newEnemy = this.enemies[this.enemies.length - 1];
		if (newEnemy) {
			newEnemy.mesh.position.set(x, y, 0);
		}
	}

	private updateCam(dt: number) {
		const cam = this._w.camera; const s = this.state;
		cam.position.x += (this.submarine.position.x + 3 - cam.position.x) * dt * 2;
		cam.position.y += (this.submarine.position.y + 2 - cam.position.y) * dt * 2;
		cam.position.z = 12;
		cam.lookAt(new Vector3(cam.position.x, cam.position.y - 2, 0));
		if (s.screenShakeTimer > 0) { const i = s.screenShakeIntensity * (s.screenShakeTimer / 0.5); cam.position.x += (Math.random() - 0.5) * i; cam.position.y += (Math.random() - 0.5) * i; }
	}

	private loadCareer() { try { const d = localStorage.getItem('neon-sub-career'); if (d) this.career = JSON.parse(d); } catch { /* */ } }
	private saveCareer() { try { localStorage.setItem('neon-sub-career', JSON.stringify(this.career)); } catch { /* */ } }

	getPerformanceRating(): string {
		const s = this.state;
		const accuracy = s.torpedoesFired > 0 ? s.torpedoHits / s.torpedoesFired : 0;
		const pts = s.score / 1000 + s.wave * 2 + accuracy * 10 + s.bestCombo;
		if (pts >= 50) return 'S'; if (pts >= 30) return 'A'; if (pts >= 15) return 'B'; if (pts >= 5) return 'C'; return 'D';
	}
}
