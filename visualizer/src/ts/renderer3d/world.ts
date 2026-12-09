import * as THREE from "three";
import {
	clamp,
	createGroundTexture,
	getGlowTexture,
	glowSprite,
	hash2D,
	hexToCss,
	lerp,
	mulberry32,
	roundRect,
	smoothstep,
} from "./utils";

export type SceneTheme = "light" | "dark";

export interface WorldHandles {
	root: THREE.Group;
	pickPlane: THREE.Mesh;
	grid: THREE.Group;
	sun: THREE.DirectionalLight;
	setGridVisible: (visible: boolean) => void;
	setTheme: (theme: SceneTheme) => void;
	setAccent: (cssColor: string) => void;
	update: (
		dt: number,
		elapsed: number,
		camera: THREE.Camera,
	) => void;
	dispose: () => void;
}

const DAY = {
	skyTop: new THREE.Color("#3f76b4"),
	skyBottom: new THREE.Color("#d6e7ec"),
	fog: new THREE.Color("#b6cec9"),
	groundTint: new THREE.Color("#ffffff"),
	sun: new THREE.Color("#ffe2b8"),
	sunIntensity: 2.65,
	hemiSky: new THREE.Color("#c5ddff"),
	hemiGround: new THREE.Color("#3d4a37"),
	hemiIntensity: 1.15,
	ambient: 0.12,
	stars: 0,
	glow: 0.3,
};

const NIGHT = {
	skyTop: new THREE.Color("#071026"),
	skyBottom: new THREE.Color("#223a63"),
	fog: new THREE.Color("#101d33"),
	groundTint: new THREE.Color("#9db3dc"),
	sun: new THREE.Color("#b9d0ff"),
	sunIntensity: 2.1,
	hemiSky: new THREE.Color("#4d6ba8"),
	hemiGround: new THREE.Color("#1a2540"),
	hemiIntensity: 1.05,
	ambient: 0.18,
	stars: 0.95,
	glow: 1,
};

interface Firefly {
	base: THREE.Vector3;
	phase: number;
	speed: number;
	radius: number;
}

export function buildWorld(
	scene: THREE.Scene,
	gridSize: number,
	theme: SceneTheme,
	seed: number,
): WorldHandles {
	const root = new THREE.Group();
	root.name = "world";
	scene.add(root);

	const half = gridSize / 2;
	const rand = mulberry32(seed ^ 0x9e3779b9);

	/* -------------------------------------------------------------- */
	/* Sky, stars, fog                                                 */
	/* -------------------------------------------------------------- */

	const skyMaterial = new THREE.ShaderMaterial({
		side: THREE.BackSide,
		depthWrite: false,
		uniforms: {
			uTopDay: { value: DAY.skyTop.clone() },
			uBottomDay: { value: DAY.skyBottom.clone() },
			uTopNight: { value: NIGHT.skyTop.clone() },
			uBottomNight: { value: NIGHT.skyBottom.clone() },
			uNight: { value: theme === "dark" ? 1 : 0 },
		},
		vertexShader: /* glsl */ `
			varying vec3 vWorldPosition;
			void main() {
				vec4 worldPosition = modelMatrix * vec4(position, 1.0);
				vWorldPosition = worldPosition.xyz;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
		fragmentShader: /* glsl */ `
			uniform vec3 uTopDay;
			uniform vec3 uBottomDay;
			uniform vec3 uTopNight;
			uniform vec3 uBottomNight;
			uniform float uNight;
			varying vec3 vWorldPosition;
			void main() {
				float h = normalize(vWorldPosition).y;
				float t = smoothstep(-0.08, 0.72, h);
				vec3 day = mix(uBottomDay, uTopDay, t);
				vec3 night = mix(uBottomNight, uTopNight, t);
				gl_FragColor = vec4(mix(day, night, uNight), 1.0);
			}
		`,
	});
	const sky = new THREE.Mesh(new THREE.SphereGeometry(88, 32, 18), skyMaterial);
	sky.name = "sky";
	root.add(sky);

	const starGeometry = new THREE.BufferGeometry();
	const starPositions: number[] = [];
	for (let i = 0; i < 900; i++) {
		const theta = rand() * Math.PI * 2;
		const phi = Math.acos(rand() * 0.92);
		const radius = 76 + rand() * 8;
		starPositions.push(
			Math.sin(phi) * Math.cos(theta) * radius,
			Math.cos(phi) * radius,
			Math.sin(phi) * Math.sin(theta) * radius,
		);
	}
	starGeometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(starPositions, 3),
	);
	const starMaterial = new THREE.PointsMaterial({
		map: getGlowTexture("#dce9ff"),
		color: 0xdce9ff,
		size: 0.55,
		transparent: true,
		opacity: theme === "dark" ? 0.95 : 0,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: false,
		sizeAttenuation: true,
	});
	const stars = new THREE.Points(starGeometry, starMaterial);
	root.add(stars);

	const sunSprite = glowSprite("#ffe6bd", 12, 0.65);
	sunSprite.position.set(-34, 34, -46);
	root.add(sunSprite);

	scene.fog = new THREE.Fog(DAY.fog.clone(), 33, 72);

	/* -------------------------------------------------------------- */
	/* Lights                                                           */
	/* -------------------------------------------------------------- */

	const hemi = new THREE.HemisphereLight(
		DAY.hemiSky.clone(),
		DAY.hemiGround.clone(),
		DAY.hemiIntensity,
	);
	scene.add(hemi);

	const ambient = new THREE.AmbientLight(0xffffff, DAY.ambient);
	scene.add(ambient);

	const sun = new THREE.DirectionalLight(DAY.sun.clone(), DAY.sunIntensity);
	sun.position.set(-13, 23, 12);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.camera.left = -half - 4;
	sun.shadow.camera.right = half + 4;
	sun.shadow.camera.top = half + 4;
	sun.shadow.camera.bottom = -half - 4;
	sun.shadow.camera.near = 1;
	sun.shadow.camera.far = 70;
	sun.shadow.bias = -0.0006;
	sun.shadow.normalBias = 0.025;
	scene.add(sun);
	scene.add(sun.target);
	sun.target.position.set(0, 0, 0);

	/* -------------------------------------------------------------- */
	/* Outer land                                                       */
	/* -------------------------------------------------------------- */

	const outerSize = 78;
	const outerSegments = 96;
	const terrainGeometry = new THREE.PlaneGeometry(
		outerSize,
		outerSize,
		outerSegments,
		outerSegments,
	);
	terrainGeometry.rotateX(-Math.PI / 2);

	const terrainHeight = (x: number, z: number): number => {
		const d = Math.max(Math.abs(x), Math.abs(z));
		const edge = smoothstep(half + 0.25, half + 3.2, d);
		const hills =
			(Math.sin(x * 0.17 + z * 0.07) * 0.5 +
				Math.sin(z * 0.23 - x * 0.11) * 0.32 +
				Math.sin((x + z) * 0.41) * 0.12) *
			0.85 +
			0.45;
		const mountain = smoothstep(half + 5, half + 18, d);
		return -0.62 + edge * 0.62 + Math.max(0, hills) * mountain * 2.1;
	};

	const terrainPositions = terrainGeometry.attributes.position;
	const terrainColors: number[] = [];
	const moss = new THREE.Color("#4a664d");
	const soil = new THREE.Color("#4b4433");
	const rock = new THREE.Color("#5b5d52");
	const darkMoss = new THREE.Color("#2f4a3c");
	for (let i = 0; i < terrainPositions.count; i++) {
		const x = terrainPositions.getX(i);
		const z = terrainPositions.getZ(i);
		const y = terrainHeight(x, z);
		terrainPositions.setY(i, y);

		const n = hash2D(Math.round(x * 4), Math.round(z * 4), seed);
		const n2 = hash2D(Math.round(x * 11), Math.round(z * 11), seed + 19);
		const base = moss.clone().lerp(darkMoss, n * 0.55);
		if (n2 > 0.72) base.lerp(soil, 0.5);
		if (n2 < 0.17) base.lerp(rock, 0.32);
		if (y > 0.9) base.lerp(rock, smoothstep(0.9, 2.2, y) * 0.55);
		terrainColors.push(base.r, base.g, base.b);
	}
	terrainGeometry.setAttribute(
		"color",
		new THREE.Float32BufferAttribute(terrainColors, 3),
	);
	terrainGeometry.computeVertexNormals();

	const terrainMaterial = new THREE.MeshStandardMaterial({
		vertexColors: true,
		roughness: 1,
		metalness: 0,
		flatShading: false,
	});
	const outerTerrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
	outerTerrain.position.y = -0.02;
	outerTerrain.receiveShadow = true;
	outerTerrain.name = "outer-terrain";
	root.add(outerTerrain);

	/* -------------------------------------------------------------- */
	/* Arena plinth + play surface                                      */
	/* -------------------------------------------------------------- */

	const stoneMaterial = new THREE.MeshStandardMaterial({
		color: 0x5d615e,
		roughness: 0.88,
		metalness: 0.03,
		flatShading: true,
	});
	const stoneDark = new THREE.MeshStandardMaterial({
		color: 0x363c3b,
		roughness: 0.95,
		metalness: 0.02,
		flatShading: true,
	});

	const plinth = new THREE.Mesh(
		new THREE.BoxGeometry(gridSize + 1.6, 1.15, gridSize + 1.6),
		stoneDark,
	);
	plinth.position.y = -0.6;
	plinth.receiveShadow = true;
	plinth.castShadow = true;
	root.add(plinth);

	const rim = new THREE.Mesh(
		new THREE.BoxGeometry(gridSize + 1.05, 0.22, gridSize + 1.05),
		stoneMaterial,
	);
	rim.position.y = -0.05;
	rim.receiveShadow = true;
	rim.castShadow = true;
	root.add(rim);

	// irregular stones around the plinth to break up the square silhouette
	const rimStoneGeometry = new THREE.DodecahedronGeometry(0.55, 0);
	const rimStoneMaterial = new THREE.MeshStandardMaterial({
		color: 0x4e5350,
		roughness: 0.96,
		flatShading: true,
	});
	const rimStoneCount = 64;
	const rimStones = new THREE.InstancedMesh(
		rimStoneGeometry,
		rimStoneMaterial,
		rimStoneCount,
	);
	const rimMatrix = new THREE.Matrix4();
	const rimQuat = new THREE.Quaternion();
	const rimScale = new THREE.Vector3();
	const rimPos = new THREE.Vector3();
	for (let i = 0; i < rimStoneCount; i++) {
		const t = i / rimStoneCount;
		const side = Math.floor(t * 4);
		const along = (t * 4) % 1;
		const edge = half + 0.55;
		if (side === 0) rimPos.set(-edge + along * edge * 2, -0.38, -edge);
		else if (side === 1) rimPos.set(edge, -0.38, -edge + along * edge * 2);
		else if (side === 2) rimPos.set(edge - along * edge * 2, -0.38, edge);
		else rimPos.set(-edge, -0.38, edge - along * edge * 2);
		rimQuat.setFromEuler(
			new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
		);
		rimScale.set(
			0.5 + rand() * 1.35,
			0.35 + rand() * 0.65,
			0.5 + rand() * 1.1,
		);
		rimMatrix.compose(rimPos, rimQuat, rimScale);
		rimStones.setMatrixAt(i, rimMatrix);
	}
	rimStones.receiveShadow = true;
	rimStones.castShadow = true;
	root.add(rimStones);

	const groundTexture = createGroundTexture(seed, 1024);
	try {
		groundTexture.anisotropy = 8;
	} catch {
		/* renderer capabilities are applied later if needed */
	}
	const surfaceMaterial = new THREE.MeshStandardMaterial({
		map: groundTexture,
		color: 0xffffff,
		roughness: 0.97,
		metalness: 0.02,
	});
	const surfaces = new THREE.Group();
	surfaces.name = "arena-surface";
	root.add(surfaces);
	const surface = new THREE.Mesh(
		new THREE.PlaneGeometry(gridSize, gridSize, 1, 1),
		surfaceMaterial,
	);
	surface.rotation.x = -Math.PI / 2;
	surface.position.y = 0.006;
	surface.receiveShadow = true;
	surfaces.add(surface);

	/* -------------------------------------------------------------- */
	/* Grid + decorative border                                         */
	/* -------------------------------------------------------------- */

	const grid = new THREE.Group();
	grid.name = "grid";
	root.add(grid);

	const accentMaterial = new THREE.LineBasicMaterial({
		color: 0xb9c9ff,
		transparent: true,
		opacity: 0.16,
		depthWrite: false,
		fog: true,
	});
	const accentMajorMaterial = new THREE.LineBasicMaterial({
		color: 0xb9c9ff,
		transparent: true,
		opacity: 0.28,
		depthWrite: false,
		fog: true,
	});
	const minorPoints: number[] = [];
	const majorPoints: number[] = [];
	for (let i = 0; i <= gridSize; i++) {
		const p = -half + i;
		if (i > 0 && i < gridSize) {
			const target = i % 5 === 0 ? majorPoints : minorPoints;
			target.push(p, 0.035, -half, p, 0.035, half);
			target.push(-half, 0.035, p, half, 0.035, p);
		}
	}
	const minorGeometry = new THREE.BufferGeometry();
	minorGeometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(minorPoints, 3),
	);
	const majorGeometry = new THREE.BufferGeometry();
	majorGeometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(majorPoints, 3),
	);
	const minorGrid = new THREE.LineSegments(minorGeometry, accentMaterial);
	const majorGrid = new THREE.LineSegments(majorGeometry, accentMajorMaterial);
	minorGrid.renderOrder = 3;
	majorGrid.renderOrder = 3;
	grid.add(minorGrid, majorGrid);

	const borderPoints = [
		new THREE.Vector3(-half + 0.03, 0.04, -half + 0.03),
		new THREE.Vector3(half - 0.03, 0.04, -half + 0.03),
		new THREE.Vector3(half - 0.03, 0.04, half - 0.03),
		new THREE.Vector3(-half + 0.03, 0.04, half - 0.03),
	];
	const borderGeometry = new THREE.BufferGeometry().setFromPoints(borderPoints);
	const borderMaterial = new THREE.LineBasicMaterial({
		color: 0xb9c9ff,
		transparent: true,
		opacity: 0.5,
		depthWrite: false,
		fog: false,
	});
	const borderLine = new THREE.LineLoop(borderGeometry, borderMaterial);
	borderLine.name = "border-line";
	root.add(borderLine);

	// Four rune pylons just outside the corners.
	const pylonRoot = new THREE.Group();
	pylonRoot.name = "pylons";
	root.add(pylonRoot);
	const pylonGlowMaterial = new THREE.MeshBasicMaterial({
		color: 0x9fe8ff,
		transparent: true,
		opacity: 0.8,
		fog: false,
	});
	const pylonCrystalMaterial = new THREE.MeshStandardMaterial({
		color: 0x8fe6ff,
		emissive: 0x4bc8e8,
		emissiveIntensity: 1.4,
		roughness: 0.25,
		metalness: 0.1,
		flatShading: true,
	});
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 1]) {
			const group = new THREE.Group();
			const base = new THREE.Mesh(
				new THREE.CylinderGeometry(0.28, 0.4, 0.35, 6),
				stoneMaterial,
			);
			base.position.y = 0.17;
			base.castShadow = true;
			base.receiveShadow = true;
			const shaft = new THREE.Mesh(
				new THREE.CylinderGeometry(0.13, 0.18, 1.15, 6),
				stoneDark,
			);
			shaft.position.y = 0.95;
			shaft.castShadow = true;
			const crystal = new THREE.Mesh(
				new THREE.OctahedronGeometry(0.2, 0),
				pylonCrystalMaterial,
			);
			crystal.scale.set(0.8, 1.7, 0.8);
			crystal.position.y = 1.72;
			crystal.castShadow = false;
			const glow = glowSprite("#9fe8ff", 1.7, 0.65);
			glow.position.y = 1.72;
			group.add(base, shaft, crystal, glow);
			group.position.set(
				sx * (half + 1.05),
				0,
				sz * (half + 1.05),
			);
			pylonRoot.add(group);
			void pylonGlowMaterial;
		}
	}

	/* -------------------------------------------------------------- */
	/* Scatter props inside the board                                   */
	/* -------------------------------------------------------------- */

	const propRoot = new THREE.Group();
	propRoot.name = "inside-props";
	root.add(propRoot);

	type Placement = {
		x: number;
		z: number;
		scale: number;
		rot: number;
		color: THREE.Color;
	};

	const tileOffsets = (gx: number, gy: number) => {
		const cx = gx - (gridSize - 1) / 2;
		const cz = gy - (gridSize - 1) / 2;
		const corner = Math.floor(hash2D(gx, gy, seed + 7) * 4);
		const ox = corner === 0 || corner === 3 ? 0.32 : -0.32;
		const oz = corner === 0 || corner === 1 ? 0.32 : -0.32;
		return { x: cx + ox, z: cz + oz };
	};

	const grassPlacements: Placement[] = [];
	const pebblePlacements: Placement[] = [];
	const flowerPlacements: Placement[] = [];
	const grassPalette = ["#5b7f4d", "#6b8b52", "#476d47", "#7a8c52"];
	const flowerPalette = ["#e6b4d9", "#f2e3a0", "#b9d8ff", "#e8d5ff"];
	for (let gy = 0; gy < gridSize; gy++) {
		for (let gx = 0; gx < gridSize; gx++) {
			const roll = hash2D(gx, gy, seed + 31);
			if (roll > 0.73) continue;
			const pos = tileOffsets(gx, gy);
			const kind = hash2D(gx, gy, seed + 71);
			const color = new THREE.Color(
				grassPalette[Math.floor(roll * grassPalette.length)],
			);
			if (kind < 0.62) {
				grassPlacements.push({
					...pos,
					scale: 0.65 + hash2D(gx, gy, seed + 92) * 1.1,
					rot: hash2D(gx, gy, seed + 12) * Math.PI * 2,
					color,
				});
			} else if (kind < 0.86) {
				pebblePlacements.push({
					...pos,
					scale: 0.35 + hash2D(gx, gy, seed + 44) * 0.85,
					rot: hash2D(gx, gy, seed + 55) * Math.PI,
					color: new THREE.Color("#73776c"),
				});
			} else {
				flowerPlacements.push({
					...pos,
					scale: 0.7 + hash2D(gx, gy, seed + 63) * 0.8,
					rot: hash2D(gx, gy, seed + 74) * Math.PI,
					color: new THREE.Color(
						flowerPalette[
							Math.floor(hash2D(gx, gy, seed + 89) * flowerPalette.length)
						],
					),
				});
			}
		}
	}

	const addPlacements = (
		placements: Placement[],
		geometry: THREE.BufferGeometry,
		baseColor: number,
		y: number,
		castShadow = false,
	) => {
		if (placements.length === 0) return;
		const material = new THREE.MeshStandardMaterial({
			color: baseColor,
			roughness: 0.95,
			metalness: 0,
			flatShading: true,
		});
		const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
		const matrix = new THREE.Matrix4();
		const quat = new THREE.Quaternion();
		const pos = new THREE.Vector3();
		const scale = new THREE.Vector3();
		for (let i = 0; i < placements.length; i++) {
			const p = placements[i];
			pos.set(p.x, y, p.z);
			quat.setFromEuler(new THREE.Euler(0, p.rot, 0));
			scale.setScalar(p.scale);
			matrix.compose(pos, quat, scale);
			mesh.setMatrixAt(i, matrix);
			mesh.setColorAt(i, p.color);
		}
		mesh.instanceMatrix.needsUpdate = true;
		if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		mesh.receiveShadow = true;
		mesh.castShadow = castShadow;
		propRoot.add(mesh);
	};

	addPlacements(
		grassPlacements,
		new THREE.ConeGeometry(0.075, 0.3, 4),
		0xffffff,
		0.15,
	);
	addPlacements(
		pebblePlacements,
		new THREE.DodecahedronGeometry(0.09, 0),
		0xffffff,
		0.06,
	);
	addPlacements(
		flowerPlacements,
		new THREE.OctahedronGeometry(0.055, 0),
		0xffffff,
		0.22,
	);

	/* -------------------------------------------------------------- */
	/* Forest, rocks, crystal outcrops and distant mountains            */
	/* -------------------------------------------------------------- */

	const treeCount = 130;
	const treeTrunkGeometry = new THREE.CylinderGeometry(0.06, 0.11, 0.7, 5);
	const treeTrunkMaterial = new THREE.MeshStandardMaterial({
		color: 0x5a4230,
		roughness: 0.95,
		flatShading: true,
	});
	const treeCanopyGeometry = new THREE.ConeGeometry(0.55, 1.2, 6);
	const treeCanopyMaterial = new THREE.MeshStandardMaterial({
		color: 0xffffff,
		roughness: 0.9,
		flatShading: true,
	});
	const trunks = new THREE.InstancedMesh(
		treeTrunkGeometry,
		treeTrunkMaterial,
		treeCount,
	);
	const canopies = new THREE.InstancedMesh(
		treeCanopyGeometry,
		treeCanopyMaterial,
		treeCount * 3,
	);
	canopies.castShadow = true;
	trunks.castShadow = false;
	const treeMatrix = new THREE.Matrix4();
	const treeQuat = new THREE.Quaternion();
	const treePos = new THREE.Vector3();
	const treeScale = new THREE.Vector3();
	const canopyPalette = [
		new THREE.Color("#365a44"),
		new THREE.Color("#2f4f3d"),
		new THREE.Color("#42705a"),
		new THREE.Color("#4c6a43"),
		new THREE.Color("#335f53"),
	];
	let canopyIndex = 0;
	for (let i = 0; i < treeCount; i++) {
		const angle = rand() * Math.PI * 2;
		const radius = half + 2.6 + rand() * 11;
		let x = Math.cos(angle) * radius;
		let z = Math.sin(angle) * radius;
		if (Math.max(Math.abs(x), Math.abs(z)) < half + 1.7) {
			x += Math.sign(x || 1) * (half + 2.2);
			z += Math.sign(z || 1) * (half + 2.2);
		}
		const y = terrainHeight(x, z);
		const s = 0.75 + rand() * 1.35;
		const rotation = rand() * Math.PI * 2;
		treeQuat.setFromEuler(new THREE.Euler(0, rotation, 0));

		treePos.set(x, y + 0.3 * s, z);
		treeScale.set(s, s, s);
		treeMatrix.compose(treePos, treeQuat, treeScale);
		trunks.setMatrixAt(i, treeMatrix);

		for (let layer = 0; layer < 3; layer++) {
			const layerScale = s * (1.15 - layer * 0.24);
			treePos.set(x, y + (0.86 + layer * 0.52) * s, z);
			treeScale.set(layerScale, layerScale * 0.95, layerScale);
			treeMatrix.compose(treePos, treeQuat, treeScale);
			canopies.setMatrixAt(canopyIndex, treeMatrix);
			canopies.setColorAt(
				canopyIndex,
				canopyPalette[Math.floor(rand() * canopyPalette.length)],
			);
			canopyIndex++;
		}
	}
	trunks.instanceMatrix.needsUpdate = true;
	canopies.instanceMatrix.needsUpdate = true;
	if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
	root.add(trunks, canopies);

	const rockCount = 52;
	const rockGeometry = new THREE.DodecahedronGeometry(0.6, 0);
	const rockMaterial = new THREE.MeshStandardMaterial({
		color: 0xffffff,
		roughness: 0.98,
		flatShading: true,
	});
	const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, rockCount);
	const rockPalette = [0x6a6d64, 0x545a52, 0x7a786b, 0x474f4b];
	for (let i = 0; i < rockCount; i++) {
		const angle = rand() * Math.PI * 2;
		const radius = half + 1.8 + rand() * 14;
		const x = Math.cos(angle) * radius;
		const z = Math.sin(angle) * radius;
		const y = terrainHeight(x, z);
		const s = 0.35 + rand() * 1.65;
		treePos.set(x, y + s * 0.35, z);
		treeQuat.setFromEuler(
			new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
		);
		treeScale.set(s, s * (0.55 + rand() * 0.6), s);
		treeMatrix.compose(treePos, treeQuat, treeScale);
		rocks.setMatrixAt(i, treeMatrix);
		rocks.setColorAt(i, new THREE.Color(rockPalette[i % rockPalette.length]));
	}
	rocks.instanceMatrix.needsUpdate = true;
	rocks.castShadow = true;
	rocks.receiveShadow = true;
	if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
	root.add(rocks);

	// Glowing crystal outcrops in the wild.
	const outcropCount = 26;
	const outcropGeometry = new THREE.OctahedronGeometry(0.35, 0);
	const outcropMaterial = new THREE.MeshStandardMaterial({
		color: 0x8df3ff,
		emissive: 0x33c9e8,
		emissiveIntensity: 1.7,
		roughness: 0.2,
		metalness: 0.1,
		flatShading: true,
	});
	const outcrops = new THREE.InstancedMesh(
		outcropGeometry,
		outcropMaterial,
		outcropCount * 3,
	);
	const outcropPalette = [0x8df3ff, 0xb18cff, 0xffd27a];
	let outcropIndex = 0;
	for (let i = 0; i < outcropCount; i++) {
		const angle = rand() * Math.PI * 2;
		const radius = half + 3 + rand() * 13;
		const x = Math.cos(angle) * radius;
		const z = Math.sin(angle) * radius;
		const y = terrainHeight(x, z);
		for (let shard = 0; shard < 3; shard++) {
			const s = 0.5 + rand() * 1.5;
			treePos.set(
				x + (rand() - 0.5) * 1.1,
				y + s * 0.3,
				z + (rand() - 0.5) * 1.1,
			);
			treeQuat.setFromEuler(
				new THREE.Euler(
					(rand() - 0.5) * 0.5,
					rand() * Math.PI,
					(rand() - 0.5) * 0.5,
				),
			);
			treeScale.set(s * 0.6, s * 1.5, s * 0.6);
			treeMatrix.compose(treePos, treeQuat, treeScale);
			outcrops.setMatrixAt(outcropIndex, treeMatrix);
			outcrops.setColorAt(
				outcropIndex,
				new THREE.Color(outcropPalette[i % outcropPalette.length]),
			);
			outcropIndex++;
		}
	}
	outcrops.instanceMatrix.needsUpdate = true;
	if (outcrops.instanceColor) outcrops.instanceColor.needsUpdate = true;
	root.add(outcrops);

	// Mountains far away: silhouettes in the fog.
	const mountainRoot = new THREE.Group();
	mountainRoot.name = "mountains";
	root.add(mountainRoot);
	const mountainMaterial = new THREE.MeshStandardMaterial({
		color: 0x2a3f46,
		roughness: 1,
		flatShading: true,
	});
	for (let i = 0; i < 18; i++) {
		const angle = (i / 18) * Math.PI * 2 + rand() * 0.18;
		const radius = 36 + rand() * 13;
		const height = 8 + rand() * 12;
		const width = 5 + rand() * 8;
		const mountain = new THREE.Mesh(
			new THREE.ConeGeometry(width, height, 5 + Math.floor(rand() * 2)),
			mountainMaterial,
		);
		mountain.position.set(
			Math.cos(angle) * radius,
			-1 + height / 2,
			Math.sin(angle) * radius,
		);
		mountain.rotation.y = rand() * Math.PI;
		mountainRoot.add(mountain);
	}

	/* -------------------------------------------------------------- */
	/* Fireflies                                                        */
	/* -------------------------------------------------------------- */

	const fireflyCount = 170;
	const fireflyPositions = new Float32Array(fireflyCount * 3);
	const fireflies: Firefly[] = [];
	for (let i = 0; i < fireflyCount; i++) {
		const angle = rand() * Math.PI * 2;
		const radius = rand() * (half + 12);
		const x = Math.cos(angle) * radius;
		const z = Math.sin(angle) * radius;
		const y = 0.35 + rand() * 2.6;
		fireflyPositions[i * 3] = x;
		fireflyPositions[i * 3 + 1] = y;
		fireflyPositions[i * 3 + 2] = z;
		fireflies.push({
			base: new THREE.Vector3(x, y, z),
			phase: rand() * Math.PI * 2,
			speed: 0.3 + rand() * 0.8,
			radius: 0.25 + rand() * 0.8,
		});
	}
	const fireflyGeometry = new THREE.BufferGeometry();
	fireflyGeometry.setAttribute(
		"position",
		new THREE.BufferAttribute(fireflyPositions, 3),
	);
	const fireflyMaterial = new THREE.PointsMaterial({
		map: getGlowTexture("#ffe6a8"),
		color: 0xffe6a8,
		size: 0.16,
		transparent: true,
		opacity: 0.75,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: true,
		sizeAttenuation: true,
	});
	const fireflyPoints = new THREE.Points(fireflyGeometry, fireflyMaterial);
	fireflyPoints.name = "fireflies";
	root.add(fireflyPoints);

	/* -------------------------------------------------------------- */
	/* Pick plane                                                       */
	/* -------------------------------------------------------------- */

	const pickPlane = new THREE.Mesh(
		new THREE.PlaneGeometry(gridSize, gridSize),
		new THREE.MeshBasicMaterial({
			transparent: true,
			opacity: 0,
			depthWrite: false,
			side: THREE.DoubleSide,
		}),
	);
	pickPlane.rotation.x = -Math.PI / 2;
	pickPlane.position.y = 0.045;
	pickPlane.name = "pick-plane";
	root.add(pickPlane);

	/* -------------------------------------------------------------- */
	/* State + update                                                   */
	/* -------------------------------------------------------------- */

	let night = theme === "dark" ? 1 : 0;
	let nightTarget = night;
	let elapsedTime = 0;
	let accentColor = new THREE.Color("#b9c9ff");

	const setGridVisible = (visible: boolean) => {
		grid.visible = visible;
	};
	setGridVisible(
		document.documentElement.getAttribute("data-gridlines") === "on",
	);

	const setTheme = (next: SceneTheme) => {
		nightTarget = next === "dark" ? 1 : 0;
	};

	const setAccent = (cssColor: string) => {
		try {
			accentColor = new THREE.Color().setStyle(cssColor);
		} catch {
			return;
		}
		accentMaterial.color.copy(accentColor);
		accentMajorMaterial.color.copy(accentColor);
		borderMaterial.color.copy(accentColor);
	};

	const update = (dt: number, elapsed: number, camera: THREE.Camera) => {
		elapsedTime = elapsed;
		night = THREE.MathUtils.damp(night, nightTarget, 2.6, dt);

		// sky
		skyMaterial.uniforms.uNight.value = night;
		(starMaterial as THREE.PointsMaterial).opacity = NIGHT.stars * night;
		// tone mapped? Points with additive blending read nicely anyway.
		sunSprite.material.opacity = lerp(0.65, 0.5, night);
		sunSprite.material.color.copy(
			new THREE.Color(DAY.sun).lerp(new THREE.Color("#c9d9ff"), night),
		);
		sunSprite.position.y = lerp(34, 42, night);

		// fog + ground tint
		if (scene.fog instanceof THREE.Fog) {
			scene.fog.color.copy(DAY.fog).lerp(NIGHT.fog, night);
			scene.fog.near = lerp(33, 31, night);
			scene.fog.far = lerp(72, 74, night);
		}
		surfaceMaterial.color.copy(DAY.groundTint).lerp(NIGHT.groundTint, night);
		terrainMaterial.color.copy(DAY.groundTint).lerp(NIGHT.groundTint, night);
		outerTerrain.material = terrainMaterial;

		// lights
		hemi.color.copy(DAY.hemiSky).lerp(NIGHT.hemiSky, night);
		hemi.groundColor.copy(DAY.hemiGround).lerp(NIGHT.hemiGround, night);
		hemi.intensity = lerp(DAY.hemiIntensity, NIGHT.hemiIntensity, night);
		ambient.intensity = lerp(DAY.ambient, NIGHT.ambient, night);
		sun.color.copy(DAY.sun).lerp(NIGHT.sun, night);
		sun.intensity = lerp(DAY.sunIntensity, NIGHT.sunIntensity, night);
		sun.position.set(
			lerp(-13, 15, night),
			lerp(23, 19, night),
			lerp(12, -13, night),
		);

		// fireflies drift
		const positions = fireflyGeometry.attributes.position as THREE.BufferAttribute;
		for (let i = 0; i < fireflies.length; i++) {
			const f = fireflies[i];
			const a = elapsedTime * f.speed + f.phase;
			positions.setXYZ(
				i,
				f.base.x + Math.sin(a * 1.3) * f.radius,
				f.base.y + Math.sin(a * 2.1 + 1.4) * 0.35,
				f.base.z + Math.cos(a * 1.7) * f.radius,
			);
		}
		positions.needsUpdate = true;
		fireflyMaterial.opacity = lerp(0.38, 0.92, night);

		// rune / border pulse
		borderMaterial.opacity = 0.32 + Math.sin(elapsedTime * 1.35) * 0.1 + night * 0.18;
		accentMajorMaterial.opacity = 0.24 + Math.sin(elapsedTime * 0.7) * 0.05;

		// Pylons beam gently with the theme.
		const crystalIntensity = 1.1 + night * 1.1 + Math.sin(elapsedTime * 2.1) * 0.12;
		pylonCrystalMaterial.emissiveIntensity = crystalIntensity;

		void camera;
	};

	const dispose = () => {
		scene.remove(root);
		root.traverse((obj) => {
			// Sprites share one internal geometry in three.js: skip it.
			if (obj instanceof THREE.Mesh && obj.geometry) obj.geometry.dispose();
			const material = (obj as THREE.Mesh).material as
				| THREE.Material
				| THREE.Material[]
				| undefined;
			if (Array.isArray(material)) {
				for (const m of material) m.dispose();
			} else if (material) {
				material.dispose();
			}
		});
		groundTexture.dispose();
		scene.remove(hemi, ambient, sun);
		scene.remove(sun.target);
	};

	// expose seed-flavoured helper for the scene's hover tooltips
	void hexToCss;
	void clamp;
	void roundRect;

	return {
		root,
		pickPlane,
		grid,
		sun,
		setGridVisible,
		setTheme,
		setAccent,
		update,
		dispose,
	};
}
