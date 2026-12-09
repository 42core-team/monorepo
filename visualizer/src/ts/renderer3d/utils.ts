import * as THREE from "three";

/* ------------------------------------------------------------------ */
/* Deterministic randomness                                            */
/* ------------------------------------------------------------------ */

export function hashString(input: string): number {
	let h = 2166136261;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function hash2D(x: number, y: number, seed = 1337): number {
	let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
	h = (h ^ (h >>> 13)) * 1274126177;
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash3D(x: number, y: number, z: number, seed = 7331): number {
	return hash2D(x + z * 131.17, y - z * 71.53, seed);
}

/* ------------------------------------------------------------------ */
/* Math helpers                                                        */
/* ------------------------------------------------------------------ */

export function clamp(v: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, v));
}

export function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
	return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
	const p = clamp(t, 0, 1);
	return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
}

export function easeOutCubic(t: number): number {
	const p = clamp(t, 0, 1);
	return 1 - (1 - p) ** 3;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
	return THREE.MathUtils.damp(current, target, lambda, dt);
}

export function gridToWorld(
	gx: number,
	gy: number,
	gridSize: number,
	y = 0,
): THREE.Vector3 {
	return new THREE.Vector3(gx - (gridSize - 1) / 2, y, gy - (gridSize - 1) / 2);
}

/* ------------------------------------------------------------------ */
/* Canvas / texture helpers                                            */
/* ------------------------------------------------------------------ */

function createCanvas(width: number, height: number) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("2D canvas context unavailable");
	return { canvas, ctx };
}

export function canvasTexture(
	canvas: HTMLCanvasElement,
	opts: { srgb?: boolean; repeat?: boolean; anisotropy?: number } = {},
): THREE.CanvasTexture {
	const texture = new THREE.CanvasTexture(canvas);
	if (opts.srgb !== false) texture.colorSpace = THREE.SRGBColorSpace;
	if (opts.repeat) {
		texture.wrapS = THREE.RepeatWrapping;
		texture.wrapT = THREE.RepeatWrapping;
	}
	if (opts.anisotropy) texture.anisotropy = opts.anisotropy;
	texture.needsUpdate = true;
	return texture;
}

/**
 * Soft radial sprite used for every glow in the scene. One texture per colour
 * is enough and keeps the number of GPU textures tiny.
 */
const glowTextureCache = new Map<string, THREE.CanvasTexture>();

export function getGlowTexture(
	color: string | number,
	softness = 0.42,
): THREE.CanvasTexture {
	const css = toCssColor(color);
	const key = `${css}|${softness}`;
	const cached = glowTextureCache.get(key);
	if (cached) return cached;

	const size = 128;
	const { canvas, ctx } = createCanvas(size, size);
	const gradient = ctx.createRadialGradient(
		size / 2,
		size / 2,
		0,
		size / 2,
		size / 2,
		size / 2,
	);
	gradient.addColorStop(0, css);
	gradient.addColorStop(Math.min(0.85, softness), css);
	gradient.addColorStop(1, "rgba(0,0,0,0)");
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, size, size);

	const tex = canvasTexture(canvas, { srgb: true });
	glowTextureCache.set(key, tex);
	return tex;
}

export function glowSprite(
	color: string | number,
	size = 1,
	opacity = 1,
): THREE.Sprite {
	const material = new THREE.SpriteMaterial({
		map: getGlowTexture(color),
		color: 0xffffff,
		transparent: true,
		opacity,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: false,
	});
	const sprite = new THREE.Sprite(material);
	sprite.scale.set(size, size, 1);
	return sprite;
}

const markerTextureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Accepts a CSS colour or a packed hex number (palettes store numbers) and
 * returns something a 2D canvas context understands. Without this, passing a
 * numeric palette entry to a gradient or stroke throws an InvalidColor error.
 */
export function toCssColor(color: string | number): string {
	if (typeof color === "string") return color;
	return `#${color.toString(16).padStart(6, "0")}`;
}

/**
 * A square tile marker with ornate corner brackets. Used for selection, hover,
 * movement affordances and threat hints.
 */
export function getMarkerTexture(
	color: string | number,
	style: "full" | "corners" = "full",
): THREE.CanvasTexture {
	const css = toCssColor(color);
	const key = `${css}|${style}`;
	const cached = markerTextureCache.get(key);
	if (cached) return cached;

	const size = 256;
	const { canvas, ctx } = createCanvas(size, size);
	const pad = 26;
	const len = 54;
	ctx.strokeStyle = css;
	ctx.lineWidth = 10;
	ctx.lineCap = "round";
	ctx.shadowColor = css;
	ctx.shadowBlur = 26;

	if (style === "full") {
		ctx.globalAlpha = 0.55;
		ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
		ctx.globalAlpha = 1;
	} else {
		ctx.globalAlpha = 0.4;
		ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
		ctx.globalAlpha = 1;
	}

	ctx.beginPath();
	ctx.moveTo(pad, pad + len);
	ctx.lineTo(pad, pad);
	ctx.lineTo(pad + len, pad);

	ctx.moveTo(size - pad - len, pad);
	ctx.lineTo(size - pad, pad);
	ctx.lineTo(size - pad, pad + len);

	ctx.moveTo(size - pad, size - pad - len);
	ctx.lineTo(size - pad, size - pad);
	ctx.lineTo(size - pad - len, size - pad);

	ctx.moveTo(pad + len, size - pad);
	ctx.lineTo(pad, size - pad);
	ctx.lineTo(pad, size - pad - len);
	ctx.stroke();

	// Small centre diamond so the marker also reads when the corners are tiny.
	ctx.globalAlpha = 0.8;
	ctx.beginPath();
	ctx.moveTo(size / 2, size / 2 - 13);
	ctx.lineTo(size / 2 + 13, size / 2);
	ctx.lineTo(size / 2, size / 2 + 13);
	ctx.lineTo(size / 2 - 13, size / 2);
	ctx.closePath();
	ctx.fillStyle = color;
	ctx.fill();

	const tex = canvasTexture(canvas, { srgb: true });
	markerTextureCache.set(key, tex);
	return tex;
}

export function markerPlane(color: string, size = 1.02): THREE.Mesh {
	const material = new THREE.MeshBasicMaterial({
		map: getMarkerTexture(color),
		transparent: true,
		opacity: 0.9,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: false,
		polygonOffset: true,
		polygonOffsetFactor: -2,
	});
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
	mesh.rotation.x = -Math.PI / 2;
	mesh.renderOrder = 5;
	return mesh;
}

/** Mottled, organic ground texture. No checkerboard, only soft fantasy soil. */
export function createGroundTexture(seed: number, size = 1024): THREE.CanvasTexture {
	const { canvas, ctx } = createCanvas(size, size);
	const rand = mulberry32(seed);
	const base = ctx.createLinearGradient(0, 0, size, size);
	base.addColorStop(0, "#3d5a44");
	base.addColorStop(0.38, "#476348");
	base.addColorStop(0.68, "#3a5541");
	base.addColorStop(1, "#425b40");
	ctx.fillStyle = base;
	ctx.fillRect(0, 0, size, size);

	const palette = [
		"#476b4b",
		"#3a5b42",
		"#546b45",
		"#5d5d43",
		"#4e4b38",
		"#37604f",
		"#63724d",
	];
	for (let i = 0; i < 260; i++) {
		const x = rand() * size;
		const y = rand() * size;
		const r = 18 + rand() * 105;
		const color = palette[Math.floor(rand() * palette.length)];
		const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
		gradient.addColorStop(0, color);
		gradient.addColorStop(1, "rgba(0,0,0,0)");
		ctx.globalAlpha = 0.16 + rand() * 0.24;
		ctx.fillStyle = gradient;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;

	// Earthy trails / cracks.
	for (let i = 0; i < 26; i++) {
		let x = rand() * size;
		let y = rand() * size;
		ctx.beginPath();
		ctx.moveTo(x, y);
		const steps = 5 + Math.floor(rand() * 8);
		for (let s = 0; s < steps; s++) {
			x += (rand() - 0.5) * 90;
			y += (rand() - 0.5) * 90;
			ctx.lineTo(x, y);
		}
		ctx.strokeStyle = rand() > 0.5 ? "rgba(40, 32, 24, 0.14)" : "rgba(24, 50, 32, 0.16)";
		ctx.lineWidth = 1 + rand() * 3;
		ctx.stroke();
	}

	// Fine speckles: moss, tiny stones, petals.
	for (let i = 0; i < 2600; i++) {
		const x = rand() * size;
		const y = rand() * size;
		const r = 0.8 + rand() * 2.4;
		ctx.globalAlpha = 0.2 + rand() * 0.5;
		ctx.fillStyle =
			rand() > 0.78
				? "#8e9860"
				: rand() > 0.5
					? "#2e4635"
					: "#6c7157";
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;

	// Soft vignette so the arena reads as a lit stage.
	const vignette = ctx.createRadialGradient(
		size / 2,
		size / 2,
		size * 0.2,
		size / 2,
		size / 2,
		size * 0.72,
	);
	vignette.addColorStop(0, "rgba(0,0,0,0)");
	vignette.addColorStop(1, "rgba(4, 12, 10, 0.42)");
	ctx.fillStyle = vignette;
	ctx.fillRect(0, 0, size, size);

	return canvasTexture(canvas, { srgb: true });
}

const textSpriteCache = new Map<string, THREE.Sprite>();

export function makeTextSprite(
	text: string,
	options: {
		color?: string;
		background?: string;
		fontSize?: number;
		scale?: number;
		border?: string;
	} = {},
): THREE.Sprite {
	const key = `${text}|${options.color ?? ""}|${options.background ?? ""}|${options.fontSize ?? ""}|${options.scale ?? ""}|${options.border ?? ""}`;
	const cached = textSpriteCache.get(key);
	if (cached) return cached;

	const fontSize = options.fontSize ?? 42;
	const padX = 26;
	const padY = 14;
	const { canvas, ctx } = createCanvas(16, 16);
	ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
	const width = Math.ceil(ctx.measureText(text).width + padX * 2);
	const height = fontSize + padY * 2;
	canvas.width = Math.max(2, width);
	canvas.height = Math.max(2, height);
	ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";

	if (options.background) {
		ctx.fillStyle = options.background;
		roundRect(ctx, 2, 2, canvas.width - 4, canvas.height - 4, 16);
		ctx.fill();
	}
	if (options.border) {
		ctx.strokeStyle = options.border;
		ctx.lineWidth = 3;
		roundRect(ctx, 2, 2, canvas.width - 4, canvas.height - 4, 16);
		ctx.stroke();
	}

	ctx.fillStyle = options.color ?? "#ffffff";
	ctx.shadowColor = "rgba(0,0,0,0.8)";
	ctx.shadowBlur = 8;
	ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

	const texture = canvasTexture(canvas, { srgb: true });
	const material = new THREE.SpriteMaterial({
		map: texture,
		transparent: true,
		depthWrite: false,
		depthTest: true,
		fog: false,
	});
	const sprite = new THREE.Sprite(material);
	const scale = options.scale ?? 1;
	const aspect = canvas.width / canvas.height;
	sprite.scale.set(scale * aspect, scale, 1);
	sprite.renderOrder = 20;
	textSpriteCache.set(key, sprite);
	return sprite;
}

export function roundRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
): void {
	const radius = Math.min(r, w / 2, h / 2);
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.arcTo(x + w, y, x + w, y + h, radius);
	ctx.arcTo(x + w, y + h, x, y + h, radius);
	ctx.arcTo(x, y + h, x, y, radius);
	ctx.arcTo(x, y, x + w, y, radius);
	ctx.closePath();
}

/* ------------------------------------------------------------------ */
/* Flavour text                                                        */
/* ------------------------------------------------------------------ */

const FLAVOR_A = [
	"Whispering",
	"Ember",
	"Moonlit",
	"Ancient",
	"Frost",
	"Golden",
	"Hollow",
	"Verdant",
	"Sunken",
	"Runic",
	"Storm",
	"Silent",
];

const FLAVOR_B = [
	"Grove",
	"Hollow",
	"Reach",
	"Vale",
	"Glade",
	"Barrens",
	"Spring",
	"Ridge",
	"Thicket",
	"Crossing",
	"Fall",
	"Sanctum",
];

export function getTileFlavor(x: number, y: number, seed: number): string {
	const a = FLAVOR_A[Math.floor(hash2D(x, y, seed) * FLAVOR_A.length)];
	const b = FLAVOR_B[Math.floor(hash2D(x, y, seed + 97) * FLAVOR_B.length)];
	return `${a} ${b}`;
}

export function hexToCss(color: number): string {
	return `#${color.toString(16).padStart(6, "0")}`;
}
