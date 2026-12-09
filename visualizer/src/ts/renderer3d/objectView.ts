import * as THREE from "three";
import type { TickAction } from "../replay_loader/action";
import {
	getGameConfig,
	getGameMisc,
} from "../replay_loader/replayLoader";
import type {
	CoreObject,
	DepositObject,
	GemPileObject,
	TickObject,
	UnitObject,
	WallObject,
} from "../replay_loader/object";
import { getTeamPalette, getTeamIndex, type TeamPalette } from "./teams";
import {
	clamp,
	easeInOutCubic,
	getGlowTexture,
	glowSprite,
	gridToWorld,
	makeTextSprite,
	markerPlane,
	roundRect,
} from "./utils";

/* ------------------------------------------------------------------ */
/* Shared resources                                                    */
/* ------------------------------------------------------------------ */

const GEO = {
	box: new THREE.BoxGeometry(1, 1, 1),
	sphere: new THREE.SphereGeometry(1, 10, 8),
	sphereLow: new THREE.SphereGeometry(1, 6, 4),
	cylinder: new THREE.CylinderGeometry(1, 1, 1, 8),
	cylinderLow: new THREE.CylinderGeometry(1, 1, 1, 6),
	cone: new THREE.ConeGeometry(1, 1, 6),
	coneLow: new THREE.ConeGeometry(1, 1, 4),
	octa: new THREE.OctahedronGeometry(1, 0),
	octaDetail: new THREE.OctahedronGeometry(1, 1),
	dodeca: new THREE.DodecahedronGeometry(1, 0),
	torus: new THREE.TorusGeometry(1, 0.08, 6, 24),
	plane: new THREE.PlaneGeometry(1, 1),
	capsule: new THREE.CapsuleGeometry(1, 1, 3, 6),
};

const sharedMaterial = {
	metal: new THREE.MeshStandardMaterial({
		color: 0xc4ccd6,
		metalness: 0.68,
		roughness: 0.32,
		flatShading: true,
	}),
	darkMetal: new THREE.MeshStandardMaterial({
		color: 0x4d5560,
		metalness: 0.65,
		roughness: 0.45,
		flatShading: true,
	}),
	wood: new THREE.MeshStandardMaterial({
		color: 0x6b4a2e,
		roughness: 0.9,
		flatShading: true,
	}),
	skin: new THREE.MeshStandardMaterial({
		color: 0xe0b48c,
		roughness: 0.85,
		flatShading: true,
	}),
	boot: new THREE.MeshStandardMaterial({
		color: 0x3a2c22,
		roughness: 0.9,
		flatShading: true,
	}),
	stone: new THREE.MeshStandardMaterial({
		color: 0x6b6e66,
		roughness: 0.95,
		flatShading: true,
	}),
	stoneDark: new THREE.MeshStandardMaterial({
		color: 0x444b47,
		roughness: 0.98,
		flatShading: true,
	}),
	moss: new THREE.MeshStandardMaterial({
		color: 0x4f6b3f,
		roughness: 1,
		flatShading: true,
	}),
	gold: new THREE.MeshStandardMaterial({
		color: 0xffcc6a,
		metalness: 0.75,
		roughness: 0.28,
		emissive: 0x4b2c00,
		emissiveIntensity: 0.35,
		flatShading: true,
	}),
	gemTeal: new THREE.MeshStandardMaterial({
		color: 0x7beeff,
		emissive: 0x2dc9e6,
		emissiveIntensity: 1.5,
		roughness: 0.18,
		metalness: 0.12,
		flatShading: true,
	}),
	gemGold: new THREE.MeshStandardMaterial({
		color: 0xffdd7a,
		emissive: 0xc47c12,
		emissiveIntensity: 1.4,
		roughness: 0.22,
		metalness: 0.25,
		flatShading: true,
	}),
	heart: new THREE.MeshStandardMaterial({
		color: 0xff8fbd,
		emissive: 0xff2e78,
		emissiveIntensity: 1.5,
		roughness: 0.25,
		flatShading: true,
	}),
	spark: new THREE.MeshBasicMaterial({
		color: 0xffef9a,
		transparent: true,
		opacity: 0.95,
		fog: false,
	}),
	hitbox: new THREE.MeshBasicMaterial({
		transparent: true,
		opacity: 0,
		depthWrite: false,
		colorWrite: false,
	}),
};

const teamMaterials: Array<{
	cloth: THREE.MeshStandardMaterial;
	clothDark: THREE.MeshStandardMaterial;
	clothLight: THREE.MeshStandardMaterial;
	emissive: THREE.MeshStandardMaterial;
	flag: THREE.MeshStandardMaterial;
}> = [];
function getTeamMaterial(teamIndex: 0 | 1, palette: TeamPalette) {
	if (!teamMaterials[teamIndex]) {
		teamMaterials[teamIndex] = {
			cloth: new THREE.MeshStandardMaterial({
				color: palette.primary,
				roughness: 0.82,
				metalness: 0.04,
				flatShading: true,
			}),
			clothDark: new THREE.MeshStandardMaterial({
				color: palette.secondary,
				roughness: 0.78,
				metalness: 0.1,
				flatShading: true,
			}),
			clothLight: new THREE.MeshStandardMaterial({
				color: palette.light,
				roughness: 0.7,
				metalness: 0.05,
				flatShading: true,
			}),
			emissive: new THREE.MeshStandardMaterial({
				color: palette.primary,
				emissive: palette.glow,
				emissiveIntensity: 1.4,
				roughness: 0.2,
				metalness: 0.1,
				flatShading: true,
			}),
			flag: new THREE.MeshStandardMaterial({
				color: palette.primary,
				side: THREE.DoubleSide,
				roughness: 0.8,
				flatShading: true,
			}),
		};
	}
	return teamMaterials[teamIndex];
}

/* ------------------------------------------------------------------ */
/* Small mesh helpers                                                  */
/* ------------------------------------------------------------------ */

function mesh(
	geometry: THREE.BufferGeometry,
	material: THREE.Material,
	scale: [number, number, number] | number = 1,
	position: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
	const m = new THREE.Mesh(geometry, material);
	if (typeof scale === "number") m.scale.setScalar(scale);
	else m.scale.set(scale[0], scale[1], scale[2]);
	m.position.set(position[0], position[1], position[2]);
	m.castShadow = true;
	m.receiveShadow = true;
	return m;
}

function addHitbox(root: THREE.Group, id: number, height = 1.5, radius = 0.45) {
	const hitbox = new THREE.Mesh(
		new THREE.CylinderGeometry(radius, radius, height, 6),
		sharedMaterial.hitbox,
	);
	hitbox.position.y = height / 2;
	hitbox.userData.objectId = id;
	root.add(hitbox);
}

/* ------------------------------------------------------------------ */
/* Health bar                                                          */
/* ------------------------------------------------------------------ */

const barGeometry = new THREE.PlaneGeometry(1, 1);

function makeBarFill(color: number, opacity = 1) {
	const material = new THREE.MeshBasicMaterial({
		color,
		transparent: true,
		opacity,
		depthWrite: false,
		fog: false,
	});
	const fill = new THREE.Mesh(barGeometry, material);
	fill.renderOrder = 18;
	return fill;
}

class HealthBar {
	readonly group = new THREE.Group();
	private readonly background: THREE.Mesh;
	private readonly hpFill: THREE.Mesh;
	private readonly gemsFill: THREE.Mesh;
	private readonly cooldownFill: THREE.Mesh;
	private readonly trimLeft: THREE.Mesh;
	private readonly trimRight: THREE.Mesh;
	private scaleFactor = 1;

	constructor(teamColor: string) {
		this.background = new THREE.Mesh(
			barGeometry,
			new THREE.MeshBasicMaterial({
				color: 0x05070c,
				transparent: true,
				opacity: 0.66,
				depthWrite: false,
				fog: false,
			}),
		);
		this.background.scale.set(1, 0.19, 1);
		this.background.renderOrder = 16;

		this.hpFill = makeBarFill(0x63e07b);
		this.gemsFill = makeBarFill(0x5fd8ff);
		this.cooldownFill = makeBarFill(0xffc765);

		const trimMaterial = new THREE.MeshBasicMaterial({
			color: teamColor,
			transparent: true,
			opacity: 0.95,
			depthWrite: false,
			fog: false,
		});
		this.trimLeft = new THREE.Mesh(barGeometry, trimMaterial);
		this.trimRight = new THREE.Mesh(barGeometry, trimMaterial.clone());
		this.trimLeft.scale.set(0.022, 0.19, 1);
		this.trimRight.scale.set(0.022, 0.19, 1);
		this.trimLeft.position.x = -0.489;
		this.trimRight.position.x = 0.489;
		this.trimLeft.renderOrder = 17;
		this.trimRight.renderOrder = 17;

		this.group.add(
			this.background,
			this.hpFill,
			this.gemsFill,
			this.cooldownFill,
			this.trimLeft,
			this.trimRight,
		);
		this.group.visible = false;
		this.group.renderOrder = 16;
	}

	private setWidth(fill: THREE.Mesh, ratio: number, y: number, fullWidth = 0.9) {
		const w = clamp(ratio, 0, 1) * fullWidth;
		fill.scale.set(Math.max(0.0001, w), 0.052, 1);
		fill.position.set(-fullWidth / 2 + w / 2, y, 0.001);
		fill.visible = w > 0.001;
	}

	setVisible(visible: boolean) {
		this.group.visible = visible;
	}

	setScale(scale: number) {
		this.scaleFactor = scale;
		this.group.scale.setScalar(scale);
	}

	update(
		obj: TickObject,
		selected: boolean,
		hovered: boolean,
	): void {
		const config = getGameConfig();
		let hpMax = -1;
		let showGems = false;
		let gemsRatio = 0;
		let showCooldown = false;
		let cooldownRatio = 0;

		if (obj.type === 0) {
			hpMax = config?.coreHp ?? 100;
			showGems = obj.gems > 0;
			gemsRatio = obj.gems / Math.max(500, obj.gems);
			if (obj.SpawnCooldownLastResetTo > 0 && obj.SpawnCooldown > 0) {
				showCooldown = true;
				cooldownRatio =
					obj.SpawnCooldown /
					Math.max(obj.SpawnCooldownLastResetTo, obj.SpawnCooldown);
			}
		} else if (obj.type === 1) {
			hpMax = obj.properties.hp;
			showGems = obj.gems > 0;
			gemsRatio = obj.gems / Math.max(1, obj.properties.maxGems);
			const step = Math.max(1, obj.properties.gemsPerCooldownStep);
			const calc = Math.max(
				1,
				obj.properties.baseActionCooldown + Math.floor(obj.gems / step),
			);
			const denom = Math.max(calc, obj.ActionCooldown);
			cooldownRatio = Math.max(0, obj.ActionCooldown) / denom;
			showCooldown = cooldownRatio > 0;
		} else if (obj.type === 2) {
			hpMax = config?.depositHp ?? 30;
		} else if (obj.type === 3) {
			hpMax = config?.wallHp ?? 40;
		}

		const hpRatio = hpMax > 0 ? clamp(obj.hp / hpMax, 0, 1) : 1;
		const damaged = hpMax > 0 && obj.hp < hpMax;
		const alwaysVisible = obj.type === 0 || obj.type === 1;
		const visible =
			obj.type !== 4 &&
			(alwaysVisible || damaged || selected || hovered);
		this.setVisible(visible);
		if (!visible) return;

		const hpColor = new THREE.Color().setHSL(
			0.03 + hpRatio * 0.3,
			0.78,
			0.53,
		);
		(this.hpFill.material as THREE.MeshBasicMaterial).color.copy(hpColor);
		this.setWidth(this.hpFill, hpRatio, 0.062);
		this.setWidth(this.gemsFill, showGems ? gemsRatio : 0, 0.002);
		this.setWidth(this.cooldownFill, showCooldown ? cooldownRatio : 0, -0.058);
	}

	dispose() {
		for (const child of this.group.children) {
			const m = child as THREE.Mesh;
			const material = m.material as THREE.Material | THREE.Material[];
			if (Array.isArray(material)) {
				for (const mat of material) mat.dispose();
			} else {
				material.dispose();
			}
		}
	}
}

/* ------------------------------------------------------------------ */
/* Unit figure                                                         */
/* ------------------------------------------------------------------ */

type ComponentCount = { id: string; count: number };

function componentCounts(unit: UnitObject): ComponentCount[] {
	const counts = new Map<string, number>();
	for (const id of unit.components ?? []) {
		counts.set(id, (counts.get(id) ?? 0) + 1);
	}
	return [...counts.entries()]
		.map(([id, count]) => ({ id, count }))
		.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

function makeSword(count: number): THREE.Group {
	const group = new THREE.Group();
	const blade = mesh(
		GEO.box,
		sharedMaterial.metal,
		[0.045, 0.44, 0.075],
		[0, 0.25, 0],
	);
	const tip = mesh(
		GEO.coneLow,
		sharedMaterial.metal,
		[0.055, 0.09, 0.09],
		[0, 0.52, 0],
	);
	tip.rotation.x = Math.PI;
	const guard = mesh(
		GEO.box,
		sharedMaterial.gold,
		[0.2, 0.03, 0.055],
		[0, 0.03, 0],
	);
	const grip = mesh(
		GEO.cylinder,
		sharedMaterial.wood,
		[0.024, 0.12, 0.024],
		[0, -0.055, 0],
	);
	const gem = mesh(
		GEO.octa,
		sharedMaterial.gemGold,
		[0.035, 0.045, 0.035],
		[0, -0.13, 0],
	);
	group.add(blade, tip, guard, grip, gem);
	group.scale.setScalar(1 + Math.min(2, count - 1) * 0.09);
	return group;
}

function makeAxe(count: number): THREE.Group {
	const group = new THREE.Group();
	const handle = mesh(
		GEO.cylinder,
		sharedMaterial.wood,
		[0.026, 0.52, 0.026],
		[0, 0.18, 0],
	);
	const head = new THREE.Group();
	head.position.set(0.08, 0.4, 0);
	const bladeA = mesh(
		GEO.box,
		sharedMaterial.metal,
		[0.2, 0.18, 0.035],
		[0.09, 0, 0],
	);
	bladeA.rotation.z = -0.55;
	const bladeB = mesh(
		GEO.box,
		sharedMaterial.metal,
		[0.12, 0.12, 0.03],
		[-0.02, 0.02, 0],
	);
	bladeB.rotation.z = 0.7;
	const trim = mesh(
		GEO.box,
		sharedMaterial.gold,
		[0.05, 0.12, 0.05],
		[0.01, 0, 0],
	);
	head.add(bladeA, bladeB, trim);
	group.add(handle, head);
	group.rotation.z = -0.15;
	group.scale.setScalar(1 + Math.min(2, count - 1) * 0.08);
	return group;
}

function makePickaxe(count: number): THREE.Group {
	const group = new THREE.Group();
	const handle = mesh(
		GEO.cylinder,
		sharedMaterial.wood,
		[0.024, 0.5, 0.024],
		[0, 0.18, 0],
	);
	const headA = mesh(
		GEO.box,
		sharedMaterial.darkMetal,
		[0.23, 0.035, 0.04],
		[0.09, 0.43, 0],
	);
	headA.rotation.z = -0.42;
	const headB = mesh(
		GEO.box,
		sharedMaterial.darkMetal,
		[0.23, 0.035, 0.04],
		[-0.09, 0.43, 0],
	);
	headB.rotation.z = 0.42;
	const wrap = mesh(
		GEO.cylinder,
		sharedMaterial.gold,
		[0.032, 0.04, 0.032],
		[0, 0.34, 0],
	);
	group.add(handle, headA, headB, wrap);
	group.rotation.z = 0.12;
	group.scale.setScalar(1 + Math.min(2, count - 1) * 0.08);
	return group;
}

function makeShield(count: number, teamIndex: 0 | 1, palette: TeamPalette) {
	const team = getTeamMaterial(teamIndex, palette);
	const group = new THREE.Group();
	const face = mesh(
		GEO.cylinderLow,
		team.clothDark,
		[0.16, 0.035, 0.16],
		[0, 0, 0],
	);
	face.rotation.z = Math.PI / 2;
	const rim = mesh(GEO.torus, sharedMaterial.gold, [0.16, 0.16, 0.16]);
	rim.rotation.y = Math.PI / 2;
	const boss = mesh(
		GEO.sphereLow,
		sharedMaterial.gold,
		[0.055, 0.055, 0.055],
		[-0.03, 0, 0],
	);
	const stripe = mesh(
		GEO.box,
		team.clothLight,
		[0.035, 0.03, 0.2],
		[-0.03, 0, 0],
	);
	group.add(face, rim, boss, stripe);
	group.rotation.z = 0.1;
	group.scale.setScalar(1 + Math.min(2, count - 1) * 0.07);
	return group;
}

function makeLightning() {
	const group = new THREE.Group();
	for (let i = 0; i < 3; i++) {
		const bolt = mesh(
			GEO.octa,
			sharedMaterial.spark,
			[0.025, 0.08, 0.025],
			[0.12 + i * 0.025, 0.32 + i * 0.11, -0.14],
		);
		bolt.rotation.z = 0.4 + i * 0.2;
		group.add(bolt);
	}
	const glow = glowSprite("#ffe88c", 0.65, 0.55);
	glow.position.set(0.13, 0.42, -0.13);
	group.add(glow);
	return group;
}

function makeFeather(count: number, teamIndex: 0 | 1, palette: TeamPalette) {
	const team = getTeamMaterial(teamIndex, palette);
	const group = new THREE.Group();
	for (let i = 0; i < Math.min(3, count); i++) {
		const plume = mesh(
			GEO.cone,
			team.clothLight,
			[0.045, 0.28 - i * 0.04, 0.02],
			[0, 0.09 - i * 0.03, -0.04 - i * 0.035],
		);
		plume.rotation.x = -0.45;
		plume.rotation.z = -0.1 + i * 0.16;
		group.add(plume);
	}
	return group;
}

function makeBag(count: number) {
	const group = new THREE.Group();
	const bag = mesh(
		GEO.sphereLow,
		sharedMaterial.wood,
		[0.16, 0.19, 0.13],
		[0, 0, -0.17],
	);
	const strap = mesh(
		GEO.torus,
		sharedMaterial.gold,
		[0.15, 0.15, 0.15],
		[0, 0, -0.1],
	);
	strap.rotation.x = Math.PI / 2;
	strap.scale.y = 0.5;
	const pouch = mesh(
		GEO.sphereLow,
		sharedMaterial.wood,
		[0.08, 0.09, 0.07],
		[0.12, -0.06, -0.11],
	);
	group.add(bag, strap, pouch);
	group.scale.setScalar(1 + Math.min(2, count - 1) * 0.08);
	return group;
}

function createUnitFigure(
	unit: UnitObject,
): { figure: THREE.Group; weapon: THREE.Group | null; floaters: THREE.Object3D[] } {
	const palette = getTeamPalette(unit.teamId);
	const teamIndex = getTeamIndex(unit.teamId);
	const team = getTeamMaterial(teamIndex, palette);
	const counts = componentCounts(unit);
	const countMap = new Map(counts.map((c) => [c.id, c.count]));
	const figure = new THREE.Group();

	// legs
	const legL = mesh(
		GEO.cylinderLow,
		sharedMaterial.boot,
		[0.042, 0.18, 0.042],
		[-0.07, 0.14, 0],
	);
	const legR = mesh(
		GEO.cylinderLow,
		sharedMaterial.boot,
		[0.042, 0.18, 0.042],
		[0.07, 0.14, 0],
	);
	figure.add(legL, legR);

	// cloak / robe
	const cloak = mesh(
		new THREE.ConeGeometry(1, 1, 7, 1, true),
		team.cloth,
		[0.22, 0.5, 0.22],
		[0, 0.34, -0.015],
	);
	cloak.rotation.y = Math.PI / 7;
	figure.add(cloak);

	// torso
	const torso = mesh(
		GEO.cylinderLow,
		team.clothDark,
		[0.14, 0.3, 0.14],
		[0, 0.42, 0],
	);
	figure.add(torso);

	// belt
	const belt = mesh(
		GEO.cylinderLow,
		sharedMaterial.gold,
		[0.15, 0.025, 0.15],
		[0, 0.29, 0],
	);
	figure.add(belt);

	// shoulders
	for (const side of [-1, 1]) {
		const shoulder = mesh(
			GEO.sphereLow,
			team.cloth,
			[0.1, 0.08, 0.1],
			[side * 0.16, 0.5, 0],
		);
		figure.add(shoulder);
	}

	// arms
	const armL = mesh(
		GEO.cylinderLow,
		team.clothDark,
		[0.034, 0.18, 0.034],
		[-0.19, 0.39, 0.02],
	);
	armL.rotation.z = 0.2;
	const armR = mesh(
		GEO.cylinderLow,
		team.clothDark,
		[0.034, 0.18, 0.034],
		[0.19, 0.39, 0.02],
	);
	armR.rotation.z = -0.2;
	const handL = mesh(
		GEO.sphereLow,
		sharedMaterial.skin,
		[0.045, 0.045, 0.045],
		[-0.21, 0.3, 0.03],
	);
	const handR = mesh(
		GEO.sphereLow,
		sharedMaterial.skin,
		[0.045, 0.045, 0.045],
		[0.21, 0.3, 0.03],
	);
	figure.add(armL, armR, handL, handR);

	// head + helmet
	const head = mesh(
		GEO.sphereLow,
		sharedMaterial.skin,
		[0.105, 0.115, 0.105],
		[0, 0.66, 0.01],
	);
	const helmet = mesh(
		GEO.coneLow,
		team.clothDark,
		[0.135, 0.18, 0.135],
		[0, 0.77, 0],
	);
	const helmetRim = mesh(
		GEO.torus,
		sharedMaterial.gold,
		[0.11, 0.11, 0.11],
		[0, 0.68, 0],
	);
	helmetRim.rotation.x = Math.PI / 2;
	figure.add(head, helmet, helmetRim);

	// eyes (glowing team light)
	for (const side of [-1, 1]) {
		const eye = mesh(
			GEO.sphereLow,
			team.emissive,
			[0.018, 0.014, 0.018],
			[side * 0.04, 0.67, 0.105],
		);
		figure.add(eye);
	}

	// weapon + accessories
	let weapon: THREE.Group | null = null;
	const weaponComponent =
		(countMap.get("combat") ?? 0) >= (countMap.get("siege") ?? 0) &&
		(countMap.get("combat") ?? 0) >= (countMap.get("demolition") ?? 0)
			? "combat"
			: (countMap.get("siege") ?? 0) >= (countMap.get("demolition") ?? 0)
				? "siege"
				: "demolition";
	const weaponCount = countMap.get(weaponComponent) ?? 0;
	if (weaponCount > 0) {
		weapon =
			weaponComponent === "combat"
				? makeSword(weaponCount)
				: weaponComponent === "siege"
					? makeAxe(weaponCount)
					: makePickaxe(weaponCount);
		weapon.position.set(0.22, 0.3, 0.04);
		if (weaponComponent === "combat") weapon.rotation.z = -0.35;
		if (weaponComponent === "siege") weapon.rotation.z = -0.2;
		figure.add(weapon);
	}

	if ((countMap.get("armor") ?? 0) > 0) {
		const shield = makeShield(countMap.get("armor") ?? 1, teamIndex, palette);
		shield.position.set(-0.23, 0.38, 0.03);
		figure.add(shield);
	}
	if ((countMap.get("health") ?? 0) > 0) {
		const heart = glowSprite("#ff9bc6", 0.5, 0.9);
		heart.position.set(-0.13, 0.62, 0.15);
		figure.add(heart);
		const heartCore = mesh(
			GEO.octa,
			sharedMaterial.heart,
			[0.045, 0.06, 0.045],
			[-0.13, 0.62, 0.15],
		);
		figure.add(heartCore);
	}
	if ((countMap.get("speed") ?? 0) > 0) {
		const sparks = makeLightning();
		sparks.position.set(0, 0, 0);
		figure.add(sparks);
	}
	if ((countMap.get("gem_speed") ?? 0) > 0) {
		const feather = makeFeather(countMap.get("gem_speed") ?? 1, teamIndex, palette);
		feather.position.set(0, 0.7, -0.025);
		figure.add(feather);
	}
	if ((countMap.get("max_gems") ?? 0) > 0) {
		const bag = makeBag(countMap.get("max_gems") ?? 1);
		bag.position.set(0, 0.44, 0);
		figure.add(bag);
	}

	const floaters: THREE.Object3D[] = [];
	const glow = glowSprite(palette.css, 0.38, 0.16);
	glow.position.y = 0.32;
	figure.add(glow);
	void floaters;
	return { figure, weapon, floaters };
}

/* ------------------------------------------------------------------ */
/* Core figure                                                         */
/* ------------------------------------------------------------------ */

function createCoreFigure(core: CoreObject): {
	figure: THREE.Group;
	orbiters: THREE.Object3D[];
	rings: THREE.Object3D[];
	flag: THREE.Object3D | null;
	light: THREE.PointLight;
	name: THREE.Sprite;
} {
	const palette = getTeamPalette(core.teamId);
	const teamIndex = getTeamIndex(core.teamId);
	const team = getTeamMaterial(teamIndex, palette);
	const figure = new THREE.Group();

	const platform = mesh(
		GEO.dodeca,
		sharedMaterial.stoneDark,
		[0.58, 0.24, 0.58],
		[0, 0.1, 0],
	);
	platform.rotation.y = 0.4;
	const platform2 = mesh(
		GEO.cylinderLow,
		sharedMaterial.stone,
		[0.44, 0.22, 0.44],
		[0, 0.24, 0],
	);
	figure.add(platform, platform2);

	const coreGroup = new THREE.Group();
	coreGroup.position.y = 0.32;
	const mainCrystal = mesh(
		GEO.octaDetail,
		team.emissive,
		[0.28, 0.9, 0.28],
		[0, 0.78, 0],
	);
	const sideA = mesh(
		GEO.octa,
		team.emissive,
		[0.14, 0.52, 0.14],
		[-0.28, 0.5, 0.08],
	);
	sideA.rotation.z = 0.35;
	const sideB = mesh(
		GEO.octa,
		team.emissive,
		[0.11, 0.42, 0.11],
		[0.26, 0.46, -0.09],
	);
	sideB.rotation.z = -0.3;
	const crown = mesh(
		GEO.octa,
		sharedMaterial.gemGold,
		[0.09, 0.15, 0.09],
		[0, 1.68, 0],
	);
	coreGroup.add(mainCrystal, sideA, sideB, crown);
	figure.add(coreGroup);

	const ringA = mesh(
		GEO.torus,
		team.emissive,
		[0.58, 0.58, 0.58],
		[0, 0.46, 0],
	);
	ringA.rotation.x = Math.PI / 2;
	const ringB = mesh(
		GEO.torus,
		sharedMaterial.gold,
		[0.42, 0.42, 0.42],
		[0, 1.06, 0],
	);
	ringB.rotation.x = Math.PI / 2;
	ringB.rotation.z = 0.2;
	figure.add(ringA, ringB);

	const orbiters: THREE.Object3D[] = [];
	for (let i = 0; i < 3; i++) {
		const gem = mesh(
			GEO.octa,
			i === 1 ? sharedMaterial.gemGold : team.emissive,
			[0.075, 0.11, 0.075],
			[0, 0, 0],
		);
		figure.add(gem);
		orbiters.push(gem);
	}

	const glow = glowSprite(palette.css, 2.6, 0.5);
	glow.position.y = 0.75;
	figure.add(glow);
	const baseGlow = glowSprite(palette.css, 1.8, 0.4);
	baseGlow.position.y = 0.15;
	figure.add(baseGlow);

	const light = new THREE.PointLight(palette.light, 7, 7, 2);
	light.position.set(0, 1.2, 0);
	figure.add(light);

	// banner
	const banner = new THREE.Group();
	banner.position.set(-0.55, 0.0, -0.28);
	const pole = mesh(
		GEO.cylinder,
		sharedMaterial.wood,
		[0.024, 1.5, 0.024],
		[0, 0.75, 0],
	);
	const flag = mesh(
		GEO.plane,
		team.flag,
		[0.52, 0.3, 0.52],
		[0.27, 1.3, 0],
	);
	flag.castShadow = false;
	banner.add(pole, flag);
	figure.add(banner);

	const teamName =
		getGameMisc()?.team_results.find((t) => t.id === core.teamId)?.name ??
		`Team ${core.teamId}`;
	const name = makeTextSprite(
		`${palette.emoji} ${teamName}`.slice(0, 30),
		{
			color: palette.css,
			background: "rgba(5, 8, 15, 0.72)",
			border: palette.css,
			fontSize: 34,
			scale: 0.3,
		},
	);
	name.position.y = 2.5;
	if (name.scale.x > 3.4) name.scale.x = 3.4;
	figure.add(name);

	return { figure, orbiters, rings: [ringA, ringB], flag, light, name };
}

/* ------------------------------------------------------------------ */
/* Deposit / wall / gem pile                                           */
/* ------------------------------------------------------------------ */

function createDepositFigure(deposit: DepositObject): {
	figure: THREE.Group;
	floaters: THREE.Object3D[];
} {
	const figure = new THREE.Group();
	const rand = (n: number) => {
		const x = Math.sin(deposit.id * 12.9898 + n * 78.233) * 43758.5453;
		return x - Math.floor(x);
	};
	const rocks = 4;
	for (let i = 0; i < rocks; i++) {
		const rock = mesh(
			GEO.dodeca,
			i % 2 === 0 ? sharedMaterial.stone : sharedMaterial.stoneDark,
			[0.18 + rand(i) * 0.15, 0.13 + rand(i + 2) * 0.12, 0.18 + rand(i + 4) * 0.15],
			[
				(rand(i + 6) - 0.5) * 0.55,
				0.08 + rand(i + 8) * 0.06,
				(rand(i + 10) - 0.5) * 0.55,
			],
		);
		rock.rotation.set(rand(i + 12) * 3, rand(i + 14) * 3, rand(i + 16) * 3);
		figure.add(rock);
	}
	const floaters: THREE.Object3D[] = [];
	const crystalCount = 5;
	for (let i = 0; i < crystalCount; i++) {
		const h = 0.35 + rand(i + 21) * 0.6;
		const crystal = mesh(
			GEO.octa,
			sharedMaterial.gemTeal,
			[0.1 + rand(i + 22) * 0.06, h, 0.1 + rand(i + 23) * 0.06],
			[
				(rand(i + 24) - 0.5) * 0.6,
				0.15 + h * 0.45,
				(rand(i + 25) - 0.5) * 0.6,
			],
		);
		crystal.rotation.set(
			(rand(i + 26) - 0.5) * 0.6,
			rand(i + 27) * Math.PI,
			(rand(i + 28) - 0.5) * 0.6,
		);
		crystal.castShadow = true;
		figure.add(crystal);
		floaters.push(crystal);
	}
	const glow = glowSprite("#7beeff", 1.6, 0.34);
	glow.position.y = 0.45;
	figure.add(glow);
	return { figure, floaters };
}

function createWallFigure(): { figure: THREE.Group } {
	const figure = new THREE.Group();
	const blocks = [
		{ x: -0.21, y: 0.12, z: -0.18, s: [0.4, 0.24, 0.38] },
		{ x: 0.2, y: 0.12, z: -0.16, s: [0.38, 0.24, 0.4] },
		{ x: -0.16, y: 0.36, z: 0.17, s: [0.42, 0.24, 0.4] },
		{ x: 0.21, y: 0.36, z: 0.2, s: [0.36, 0.22, 0.36] },
		{ x: 0.02, y: 0.59, z: 0.01, s: [0.44, 0.23, 0.42] },
	];
	for (let i = 0; i < blocks.length; i++) {
		const b = blocks[i];
		const block = mesh(
			GEO.box,
			i % 2 === 0 ? sharedMaterial.stone : sharedMaterial.stoneDark,
			b.s as [number, number, number],
			[b.x, b.y, b.z],
		);
		block.rotation.y = (i % 3 - 1) * 0.16;
		figure.add(block);
	}
	const moss = mesh(
		GEO.box,
		sharedMaterial.moss,
		[0.46, 0.035, 0.44],
		[0.02, 0.715, 0.01],
	);
	moss.rotation.y = 0.08;
	figure.add(moss);
	return { figure };
}

function createGemPileFigure(pile: GemPileObject): {
	figure: THREE.Group;
	floaters: THREE.Object3D[];
} {
	const figure = new THREE.Group();
	const rand = (n: number) => {
		const x = Math.sin(pile.id * 4.898 + n * 33.233) * 43758.5453;
		return x - Math.floor(x);
	};
	const mound = mesh(
		GEO.sphereLow,
		sharedMaterial.stoneDark,
		[0.48, 0.16, 0.48],
		[0, 0.02, 0],
	);
	figure.add(mound);
	const floaters: THREE.Object3D[] = [];
	for (let i = 0; i < 6; i++) {
		const gem = mesh(
			GEO.octa,
			i % 3 === 0 ? sharedMaterial.gemGold : sharedMaterial.gemTeal,
			[0.07, 0.1 + rand(i + 3) * 0.06, 0.07],
			[
				(rand(i + 5) - 0.5) * 0.5,
				0.2 + rand(i + 7) * 0.35,
				(rand(i + 9) - 0.5) * 0.5,
			],
		);
		gem.rotation.set(rand(i + 11) * 3, rand(i + 13) * 3, rand(i + 15) * 3);
		figure.add(gem);
		floaters.push(gem);
	}
	const glow = glowSprite("#ffdd7a", 1.2, 0.32);
	glow.position.y = 0.35;
	figure.add(glow);
	return { figure, floaters };
}

/* ------------------------------------------------------------------ */
/* Object view                                                         */
/* ------------------------------------------------------------------ */

export interface ResolvedAction {
	type: string;
	x?: number;
	y?: number;
}

export class ObjectView {
	readonly id: number;
	readonly kind: number;
	readonly root = new THREE.Group();
	readonly figure = new THREE.Group();
	readonly bar: HealthBar;
	private readonly selectionMarker: THREE.Mesh;
	private readonly hoverMarker: THREE.Mesh;
	private readonly teamColor: string;
	private readonly floaters: THREE.Object3D[] = [];
	private readonly rings: THREE.Object3D[] = [];
	private readonly orbiters: THREE.Object3D[] = [];
	private readonly baseObj: TickObject;
	private orgId: number;
	private facing = 0;
	private spawnProgress = 0;
	private dying = false;
	private deathProgress = 0;
	private lastHp: number;
	private weapon: THREE.Group | null = null;
	private flag: THREE.Object3D | null = null;
	private coreLight: THREE.PointLight | null = null;
	private coreName: THREE.Sprite | null = null;
	private hitFlash = 0;

	constructor(obj: TickObject, gridSize: number) {
		this.id = obj.id;
		this.orgId = obj.id;
		this.kind = obj.type;
		this.baseObj = obj;
		this.lastHp = obj.hp;
		const palette = getTeamPalette("teamId" in obj ? obj.teamId : undefined);
		const hasTeam = "teamId" in obj;
		this.teamColor = hasTeam ? palette.css : "#d8caa0";
		const markerColor = hasTeam ? palette.css : "#e6d8a8";
		this.root.userData.objectId = obj.id;
		this.root.name = `object-${obj.id}`;
		this.root.add(this.figure);

		if (obj.type === 1) {
			const unit = obj as UnitObject;
			const { figure, weapon } = createUnitFigure(unit);
			this.weapon = weapon;
			this.figure.add(figure);
			this.facing = getTeamIndex(unit.teamId) === 0 ? -Math.PI / 2 : Math.PI / 2;
			this.root.add(this.makeBaseRing(palette.css));
			addHitbox(this.root, obj.id, 1.2, 0.42);
		} else if (obj.type === 0) {
			const core = obj as CoreObject;
			const { figure, orbiters, rings, flag, light, name } =
				createCoreFigure(core);
			this.figure.add(figure);
			this.orbiters.push(...orbiters);
			this.rings.push(...rings);
			this.flag = flag;
			this.coreLight = light;
			this.coreName = name;
			addHitbox(this.root, obj.id, 2.2, 0.55);
		} else if (obj.type === 2) {
			const { figure, floaters } = createDepositFigure(obj as DepositObject);
			this.figure.add(figure);
			this.floaters.push(...floaters);
			addHitbox(this.root, obj.id, 1.15, 0.46);
		} else if (obj.type === 3) {
			const { figure } = createWallFigure();
			this.figure.add(figure);
			addHitbox(this.root, obj.id, 0.9, 0.46);
		} else {
			const { figure, floaters } = createGemPileFigure(obj as GemPileObject);
			this.figure.add(figure);
			this.floaters.push(...floaters);
			addHitbox(this.root, obj.id, 0.7, 0.4);
		}

		this.bar = new HealthBar(this.teamColor);
		this.bar.group.position.y =
			obj.type === 0 ? 2.03 : obj.type === 1 ? 0.98 : obj.type === 2 ? 1.15 : 0.95;
		if (obj.type === 0) this.bar.setScale(1.15);
		this.root.add(this.bar.group);

		this.selectionMarker = markerPlane(markerColor, 1.08);
		this.selectionMarker.position.y = 0.035;
		this.selectionMarker.visible = false;
		this.root.add(this.selectionMarker);

		this.hoverMarker = markerPlane("#ffffff", 1.03);
		this.hoverMarker.position.y = 0.033;
		this.hoverMarker.visible = false;
		this.root.add(this.hoverMarker);

		const world = gridToWorld(obj.x, obj.y, gridSize);
		this.root.position.copy(world);
		this.spawnProgress = 0.01;
		this.root.scale.setScalar(0.01);
		this.figure.position.y = 0;
	}

	private makeBaseRing(color: string): THREE.Mesh {
		const material = new THREE.MeshBasicMaterial({
			color,
			transparent: true,
			opacity: 0.34,
			depthWrite: false,
			fog: false,
			blending: THREE.AdditiveBlending,
		});
		const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.014, 4, 20), material);
		ring.rotation.x = Math.PI / 2;
		ring.position.y = 0.035;
		ring.renderOrder = 4;
		return ring;
	}

	beginDeath() {
		if (this.dying) return;
		this.dying = true;
		this.deathProgress = 0;
		this.bar.setVisible(false);
		this.selectionMarker.visible = false;
		this.hoverMarker.visible = false;
		if (this.coreLight) this.coreLight.intensity = 0;
	}

	get isDying(): boolean {
		return this.dying;
	}

	get cssColor(): string {
		return this.teamColor;
	}

	get assetTeam(): 0 | 1 {
		return getTeamIndex("teamId" in this.baseObj ? this.baseObj.teamId : undefined);
	}

	setLabelsVisible(visible: boolean): void {
		if (this.coreName) this.coreName.visible = visible;
	}

	get position(): THREE.Vector3 {
		return this.root.position;
	}

	setSelected(selected: boolean) {
		this.selectionMarker.visible = selected && !this.dying;
	}

	setHovered(hovered: boolean) {
		this.hoverMarker.visible = hovered && !this.dying;
	}

	update(
		obj: TickObject,
		next: TickObject | undefined,
		progress: number,
		resolvedActions: ResolvedAction[],
		elapsed: number,
		dt: number,
		gridSize: number,
		camera: THREE.Camera,
		selected: boolean,
		hovered: boolean,
	): void {
		if (this.dying) {
			this.updateDeath(dt);
			return;
		}

		const p = clamp(progress, 0, 1);
		const ease = easeInOutCubic(p);
		let tx = obj.x;
		let ty = obj.y;
		let moving = false;
		let targetFacing = this.facing;

		if (next && next.state !== "dead" && next.hp > 0) {
			if (next.x !== obj.x || next.y !== obj.y) {
				tx = obj.x + (next.x - obj.x) * ease;
				ty = obj.y + (next.y - obj.y) * ease;
				moving = true;
				targetFacing = Math.atan2(next.x - obj.x, next.y - obj.y);
			}
		}

		const base = gridToWorld(tx, ty, gridSize);
		this.root.position.copy(base);

		// face attacks / builds / transfers
		for (const action of resolvedActions) {
			if (
				action.type === "attack" ||
				action.type === "build" ||
				action.type === "transfer_gems"
			) {
				if (typeof action.x === "number" && typeof action.y === "number") {
					const dx = action.x - obj.x;
					const dy = action.y - obj.y;
					if (dx !== 0 || dy !== 0) targetFacing = Math.atan2(dx, dy);
				}
			}
		}

		let diff = ((targetFacing - this.facing + Math.PI) % (Math.PI * 2)) - Math.PI;
		if (diff < -Math.PI) diff += Math.PI * 2;
		this.facing += diff * Math.min(1, dt * 11);
		this.root.rotation.y = this.facing;

		// spawn / idle animation
		this.spawnProgress = Math.min(1, this.spawnProgress + dt * 5.5);
		const spawnEase = 1 - (1 - this.spawnProgress) ** 3;
		const bob =
			obj.type === 1
				? Math.sin(elapsed * 2.4 + this.id * 0.7) * 0.016
				: Math.sin(elapsed * 1.5 + this.id * 0.4) * 0.02;
		const hop = moving ? Math.sin(Math.PI * p) * 0.075 : 0;
		this.figure.position.y = bob + hop;
		this.root.scale.setScalar(Math.max(0.001, spawnEase));
		this.figure.scale.setScalar(1);

		// attack / build lunge
		if (resolvedActions.length > 0) {
			const punch = Math.sin(Math.PI * p) * 0.16;
			const first = resolvedActions.find(
				(a) =>
					(a.type === "attack" || a.type === "build" || a.type === "transfer_gems") &&
					typeof a.x === "number" &&
					typeof a.y === "number",
			);
			if (first) {
				const dx = (first.x as number) - obj.x;
				const dy = (first.y as number) - obj.y;
				const len = Math.hypot(dx, dy) || 1;
				this.figure.position.x = (dx / len) * punch;
				this.figure.position.z = (dy / len) * punch;
			}
			if (this.weapon && first?.type === "attack") {
				this.weapon.rotation.x = Math.sin(Math.PI * p) * 0.9;
			}
		} else {
			this.figure.position.x = 0;
			this.figure.position.z = 0;
			if (this.weapon) this.weapon.rotation.x = 0;
		}

		// death wobble if the object will die in the next tick
		if (!next || next.state === "dead" || next.hp <= 0) {
			if (p > 0.55 && obj.type !== 0) {
				const t = (p - 0.55) / 0.45;
				this.figure.rotation.z = Math.sin(t * Math.PI) * 0.3;
				this.figure.scale.setScalar(1 - t * 0.25);
			}
		} else if (!this.dying) {
			this.figure.rotation.z = 0;
		}

		// team ring + selection feedback
		for (let i = 0; i < this.root.children.length; i++) {
			const child = this.root.children[i];
			const m = child as THREE.Mesh;
			if (
				m.material instanceof THREE.MeshBasicMaterial &&
				m.geometry instanceof THREE.TorusGeometry
			) {
				m.rotation.z += dt * 0.4;
				m.material.opacity = 0.25 + Math.sin(elapsed * 2 + this.id) * 0.08;
			}
		}

		this.selectionMarker.visible = selected && !this.dying;
		this.hoverMarker.visible = hovered && !this.dying && !selected;
		if (selected) {
			const pulse = 1 + Math.sin(elapsed * 3.2) * 0.035;
			this.selectionMarker.scale.setScalar(pulse);
			(this.selectionMarker.material as THREE.MeshBasicMaterial).opacity =
				0.65 + Math.sin(elapsed * 3.2) * 0.25;
		}
		if (hovered && !selected) {
			(this.hoverMarker.material as THREE.MeshBasicMaterial).opacity =
				0.5 + Math.sin(elapsed * 4.1) * 0.2;
		}

		// health bar faces the camera (compensate for the root's facing rotation)
		this.bar.group.quaternion
			.copy(camera.quaternion)
			.premultiply(this.root.quaternion.clone().invert());
		this.bar.update(obj, selected, hovered);
		const hpRatio =
			obj.type === 1
				? obj.hp / Math.max(1, (obj as UnitObject).properties.hp)
				: obj.type === 0
					? obj.hp / Math.max(1, getGameConfig()?.coreHp ?? 1)
					: 1;
		if (obj.hp < this.lastHp) this.hitFlash = 1;
		this.lastHp = obj.hp;
		this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
		void hpRatio;

		// core animation
		if (this.kind === 0 && !this.dying) {
			const t = elapsed * 0.9 + this.id;
			this.orbiters.forEach((orbiter, i) => {
				const angle = t + (i / this.orbiters.length) * Math.PI * 2;
				orbiter.position.set(
					Math.cos(angle) * 0.75,
					1.15 + Math.sin(t * 1.7 + i) * 0.16,
					Math.sin(angle) * 0.75,
				);
				orbiter.rotation.y += dt * 1.8;
				orbiter.rotation.x += dt * 0.6;
			});
			this.rings.forEach((ring, i) => {
				ring.rotation.z += dt * (i === 0 ? 0.55 : -0.4);
			});
			if (this.flag) {
				this.flag.rotation.y = Math.sin(elapsed * 1.5 + this.id) * 0.16;
			}
			if (this.coreName) {
				this.coreName.position.y = 2.5 + Math.sin(elapsed * 1.2) * 0.04;
			}
		}

		// deposit / gem pile float
		if (this.kind === 2 || this.kind === 4) {
			this.floaters.forEach((floater, i) => {
				floater.rotation.y += dt * (0.3 + i * 0.07);
				const baseY =
					typeof floater.userData.baseY === "number"
						? floater.userData.baseY
						: (floater.userData.baseY = floater.position.y);
				floater.position.y =
					baseY + Math.sin(elapsed * 1.6 + i + this.id) * 0.035;
			});
		}
	}

	updateDeath(dt: number): void {
		this.deathProgress = Math.min(1, this.deathProgress + dt * 2.7);
		const t = this.deathProgress;
		const scale = (1 - t) ** 2;
		this.root.scale.setScalar(Math.max(0.001, scale));
		this.root.rotation.y += dt * 5.5;
		this.figure.position.y = t * 0.28;
		this.bar.group.visible = false;
		this.selectionMarker.visible = false;
		this.hoverMarker.visible = false;
	}

	get dead(): boolean {
		return this.dying && this.deathProgress >= 1;
	}

	dispose(): void {
		this.bar.dispose();
		const disposeMaterial = (material: THREE.Material | THREE.Material[]) => {
			if (Array.isArray(material)) {
				for (const m of material) m.dispose();
			} else {
				material.dispose();
			}
		};
		disposeMaterial(this.selectionMarker.material as THREE.Material);
		disposeMaterial(this.hoverMarker.material as THREE.Material);
		if (this.coreLight) this.coreLight.dispose();
		void this.orgId;
		void this.baseObj;
		void this.hitFlash;
		void roundRect;
		void getGlowTexture;
	}
}

/* ------------------------------------------------------------------ */
/* Spawn preview                                                       */
/* ------------------------------------------------------------------ */

export class SpawnPreview {
	readonly root = new THREE.Group();
	private readonly figure = new THREE.Group();
	private readonly glow: THREE.Sprite;
	private readonly color: string;

	constructor(obj: TickObject, gridSize: number) {
		const palette = getTeamPalette("teamId" in obj ? obj.teamId : undefined);
		this.color = palette.css;
		const world = gridToWorld(obj.x, obj.y, gridSize);
		this.root.position.copy(world);

		const material = new THREE.MeshBasicMaterial({
			color: palette.primary,
			transparent: true,
			opacity: 0.22,
			depthWrite: false,
			fog: false,
		});
		const ghost = new THREE.Mesh(
			obj.type === 0 ? new THREE.ConeGeometry(0.3, 1.4, 6) : new THREE.ConeGeometry(0.25, 0.85, 6),
			material,
		);
		ghost.position.y = 0.42;
		this.figure.add(ghost);
		const ring = markerPlane(palette.css, 1.05);
		ring.position.y = 0.04;
		this.figure.add(ring);
		this.root.add(this.figure);

		this.glow = glowSprite(palette.css, 1.7, 0.42);
		this.glow.position.y = 0.25;
		this.root.add(this.glow);
	}

	update(progress: number, elapsed: number): void {
		const p = clamp(progress, 0, 1);
		this.figure.scale.setScalar(0.55 + p * 0.65);
		this.figure.position.y = (1 - p) * 0.12;
		this.glow.material.opacity = 0.2 + p * 0.5 + Math.sin(elapsed * 3.2) * 0.06;
		this.root.rotation.y = elapsed * 0.6;
	}

	dispose(): void {
		this.root.traverse((child) => {
			if (child instanceof THREE.Mesh && child.geometry) {
				child.geometry.dispose();
			}
			const material = (child as THREE.Mesh).material as
				| THREE.Material
				| THREE.Material[]
				| undefined;
			if (Array.isArray(material)) for (const mat of material) mat.dispose();
			else if (material) material.dispose();
		});
		void this.color;
	}
}
