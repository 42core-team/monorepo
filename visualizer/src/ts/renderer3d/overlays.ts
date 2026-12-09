import * as THREE from "three";
import type { TickAction } from "../replay_loader/action";
import type { TickObject, UnitObject } from "../replay_loader/object";
import { getTeamIndex, getTeamPalette } from "./teams";
import {
	clamp,
	glowSprite,
	gridToWorld,
	markerPlane,
} from "./utils";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function disposeObject3D(root: THREE.Object3D): void {
	root.traverse((child) => {
		// Sprites share a single internal geometry in three.js — never dispose it.
		if (child instanceof THREE.Mesh && child.geometry) {
			child.geometry.dispose();
		}
		const material = (child as THREE.Mesh).material as
			| THREE.Material
			| THREE.Material[]
			| undefined;
		if (Array.isArray(material)) {
			for (const mat of material) mat.dispose();
		} else if (material) {
			material.dispose();
		}
	});
	root.clear();
}

function beam(
	from: THREE.Vector3,
	to: THREE.Vector3,
	color: string,
	height = 0.55,
	radius = 0.028,
): THREE.Mesh {
	const mid = from.clone().lerp(to, 0.5);
	mid.y += height + from.distanceTo(to) * 0.18;
	const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
	const geometry = new THREE.TubeGeometry(curve, 20, radius, 5, false);
	const material = new THREE.MeshBasicMaterial({
		color,
		transparent: true,
		opacity: 0.72,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		fog: false,
	});
	const mesh = new THREE.Mesh(geometry, material);
	mesh.renderOrder = 11;
	return mesh;
}

/* ------------------------------------------------------------------ */
/* Predictions                                                         */
/* ------------------------------------------------------------------ */

export interface PredictionPathRequest {
	unit: UnitObject;
	next?: TickObject;
	strong: boolean;
}

export interface PredictionRebuildOptions {
	requests: PredictionPathRequest[];
	affordanceFor?: UnitObject;
	objectsByTile: Map<string, TickObject>;
	gridSize: number;
}

interface PathMover {
	sprite: THREE.Sprite;
	curve: THREE.CatmullRomCurve3;
	offset: number;
	speed: number;
}

interface PathPulse {
	object: THREE.Object3D;
	baseScale: number;
	baseOpacity: number;
	phase: number;
}

export class PredictionLayer {
	readonly root = new THREE.Group();
	private movers: PathMover[] = [];
	private pulses: PathPulse[] = [];
	private hasContent = false;

	constructor(scene: THREE.Scene) {
		this.root.name = "predictions";
		this.root.renderOrder = 10;
		scene.add(this.root);
	}

	clear(): void {
		for (const child of [...this.root.children]) {
			disposeObject3D(child);
		}
		this.root.clear();
		this.movers = [];
		this.pulses = [];
		this.hasContent = false;
	}

	rebuild(options: PredictionRebuildOptions): void {
		this.clear();
		const { gridSize, requests, objectsByTile, affordanceFor } = options;
		const seen = new Set<number>();

		for (const request of requests) {
			if (seen.has(request.unit.id)) continue;
			seen.add(request.unit.id);
			this.buildPath(request, gridSize);
		}

		if (affordanceFor) {
			this.buildAffordances(affordanceFor, gridSize, objectsByTile);
		}
		this.hasContent = this.root.children.length > 0;
	}

	private normalizePath(
		unit: UnitObject,
		next: TickObject | undefined,
	): { x: number; y: number }[] {
		const raw = Array.isArray(unit.debug_path) ? unit.debug_path : [];
		const result: { x: number; y: number }[] = [];
		const push = (x: number, y: number) => {
			const last = result[result.length - 1];
			if (!last || last.x !== x || last.y !== y) result.push({ x, y });
		};
		push(unit.x, unit.y);
		for (const step of raw) {
			if (typeof step?.x === "number" && typeof step?.y === "number") {
				push(step.x, step.y);
			}
		}
		if (next && (next.x !== unit.x || next.y !== unit.y)) {
			push(next.x, next.y);
		}
		return result.slice(0, 80);
	}

	private buildPath(request: PredictionPathRequest, gridSize: number): void {
		const { unit, next, strong } = request;
		const points = this.normalizePath(unit, next);
		if (points.length < 2) return;
		const palette = getTeamPalette(unit.teamId);
		const group = new THREE.Group();
		group.name = `path-${unit.id}`;
		this.root.add(group);

		const worldPoints = points.map((p) =>
			gridToWorld(p.x, p.y, gridSize, 0.13),
		);
		const curve = new THREE.CatmullRomCurve3(
			worldPoints,
			false,
			"centripetal",
			0.12,
		);
		const tube = new THREE.Mesh(
			new THREE.TubeGeometry(
				curve,
				Math.min(240, Math.max(8, worldPoints.length * 7)),
				strong ? 0.034 : 0.019,
				5,
				false,
			),
			new THREE.MeshBasicMaterial({
				color: palette.glow,
				transparent: true,
				opacity: strong ? 0.82 : 0.3,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
				fog: false,
			}),
		);
		tube.renderOrder = 9;
		group.add(tube);

		// Waypoint diamonds, faded towards the destination.
		const total = points.length;
		for (let i = 0; i < total; i++) {
			if (!strong && i % 2 === 1) continue;
			const p = worldPoints[i];
			const diamond = new THREE.Mesh(
				new THREE.OctahedronGeometry(strong ? 0.055 : 0.035, 0),
				new THREE.MeshBasicMaterial({
					color: palette.light,
					transparent: true,
					opacity: (strong ? 0.75 : 0.3) * (1 - (i / total) * 0.55),
					depthWrite: false,
					fog: false,
				}),
			);
			diamond.position.copy(p);
			diamond.position.y = 0.16;
			diamond.renderOrder = 10;
			group.add(diamond);
		}

		// Direction arrows every few tiles.
		for (let i = 3; i < worldPoints.length; i += 4) {
			const prev = worldPoints[i - 1];
			const cur = worldPoints[i];
			const angle = Math.atan2(cur.x - prev.x, cur.z - prev.z);
			const arrow = new THREE.Group();
			arrow.position.copy(cur);
			arrow.position.y = 0.17;
			arrow.rotation.y = angle;
			const cone = new THREE.Mesh(
				new THREE.ConeGeometry(strong ? 0.075 : 0.045, strong ? 0.2 : 0.13, 5),
				new THREE.MeshBasicMaterial({
					color: palette.light,
					transparent: true,
					opacity: strong ? 0.85 : 0.35,
					depthWrite: false,
					fog: false,
				}),
			);
			cone.rotation.x = Math.PI / 2;
			arrow.add(cone);
			group.add(arrow);
		}

		// Destination beacon.
		const destination = worldPoints[worldPoints.length - 1];
		const destMarker = markerPlane(palette.css, strong ? 0.95 : 0.65);
		destMarker.position.copy(destination);
		destMarker.position.y = 0.04;
		group.add(destMarker);
		const destGlow = glowSprite(palette.css, strong ? 1.5 : 0.8, strong ? 0.7 : 0.25);
		destGlow.position.copy(destination);
		destGlow.position.y = 0.2;
		group.add(destGlow);
		this.pulses.push({
			object: destGlow,
			baseScale: strong ? 1.5 : 0.8,
			baseOpacity: strong ? 0.7 : 0.25,
			phase: unit.id,
		});
		this.pulses.push({
			object: destMarker,
			baseScale: strong ? 0.95 : 0.65,
			baseOpacity: strong ? 0.8 : 0.3,
			phase: unit.id + 1,
		});

		if (strong && worldPoints.length >= 3) {
			for (let i = 0; i < 3; i++) {
				const mover = glowSprite(palette.light, 0.42, 0.85);
				mover.position.copy(worldPoints[0]);
				mover.position.y = 0.2;
				group.add(mover);
				this.movers.push({
					sprite: mover,
					curve,
					offset: i / 3,
					speed: 0.115,
				});
			}
		}
	}

	private buildAffordances(
		unit: UnitObject,
		gridSize: number,
		objectsByTile: Map<string, TickObject>,
	): void {
		const directions: [number, number][] = [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
		];
		for (const [dx, dy] of directions) {
			const x = unit.x + dx;
			const y = unit.y + dy;
			if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) continue;
			const occupant = objectsByTile.get(`${x},${y}`);
			let color = "#63e08b";
			if (occupant) {
				const friendly =
					"teamId" in occupant && occupant.teamId === unit.teamId;
				color = friendly ? "#5f9bff" : "#ff6a5e";
			}
			const marker = markerPlane(color, 0.84);
			const world = gridToWorld(x, y, gridSize);
			marker.position.copy(world);
			marker.position.y = 0.032;
			(marker.material as THREE.MeshBasicMaterial).opacity = 0.42;
			this.root.add(marker);
		}
	}

	update(elapsed: number): void {
		if (!this.hasContent) return;
		for (const mover of this.movers) {
			const t = (elapsed * mover.speed + mover.offset) % 1;
			const point = mover.curve.getPointAt(t);
			mover.sprite.position.set(point.x, 0.22, point.z);
			const fade = Math.sin(t * Math.PI);
			mover.sprite.material.opacity = 0.2 + fade * 0.8;
			mover.sprite.scale.setScalar(0.25 + fade * 0.28);
		}
		for (const pulse of this.pulses) {
			const t = elapsed * 2.2 + pulse.phase;
			const scale = pulse.baseScale * (1 + Math.sin(t) * 0.12);
			pulse.object.scale.setScalar(scale);
			const material = (pulse.object as THREE.Mesh).material as
				| THREE.MeshBasicMaterial
				| undefined;
			if (material && "opacity" in material)
				material.opacity = pulse.baseOpacity * (0.7 + Math.sin(t) * 0.2);
		}
	}
}

/* ------------------------------------------------------------------ */
/* Next-tick telegraphs                                                */
/* ------------------------------------------------------------------ */

interface TelegraphPulse {
	object: THREE.Object3D;
	baseScale: number;
	baseOpacity: number;
	phase: number;
}

export class TelegraphLayer {
	readonly root = new THREE.Group();
	private pulses: TelegraphPulse[] = [];
	private hasContent = false;

	constructor(scene: THREE.Scene) {
		this.root.name = "telegraphs";
		scene.add(this.root);
	}

	clear(): void {
		for (const child of [...this.root.children]) disposeObject3D(child);
		this.root.clear();
		this.pulses = [];
		this.hasContent = false;
	}

	rebuild(
		actionsByExecutor: Record<number, TickAction[]>,
		objectsById: Map<number, TickObject>,
		gridSize: number,
	): void {
		this.clear();
		for (const [executorKey, actions] of Object.entries(actionsByExecutor)) {
			const executor = objectsById.get(Number(executorKey));
			if (!executor) continue;
			for (const action of actions) {
				this.buildAction(action, executor, objectsById, gridSize);
			}
		}
		this.hasContent = this.root.children.length > 0;
	}

	private addPulse(
		object: THREE.Object3D,
		baseScale: number,
		baseOpacity: number,
		phase: number,
	): void {
		this.pulses.push({ object, baseScale, baseOpacity, phase });
	}

	private buildAction(
		action: TickAction,
		executor: TickObject,
		objectsById: Map<number, TickObject>,
		gridSize: number,
	): void {
		if (action.type === "create") return;
		const from = gridToWorld(executor.x, executor.y, gridSize, 0.5);
		let targetX: number | undefined;
		let targetY: number | undefined;

		if (action.type === "move" || action.type === "build") {
			targetX = action.x;
			targetY = action.y;
		} else if (action.type === "transfer_gems") {
			targetX = action.x;
			targetY = action.y;
		} else if (action.type === "attack") {
			const target = objectsById.get(action.target_id);
			if (target) {
				targetX = target.x;
				targetY = target.y;
			}
		}
		if (targetX === undefined || targetY === undefined) return;

		const to = gridToWorld(targetX, targetY, gridSize, 0.5);
		const teamId = "teamId" in executor ? executor.teamId : undefined;
		const palette = getTeamPalette(teamId);

		if (action.type === "attack") {
			const beamMesh = beam(from, to, "#ff6a5e", 0.35, 0.03);
			this.root.add(beamMesh);
			const impact = markerPlane("#ff6a5e", 0.82);
			impact.position.copy(to);
			impact.position.y = 0.045;
			this.root.add(impact);
			this.addPulse(impact, 0.82, 0.7, action.unit_id);
			const glow = glowSprite("#ff9a72", 1.05, 0.65);
			glow.position.copy(to);
			glow.position.y = 0.45;
			this.root.add(glow);
			this.addPulse(glow, 1.05, 0.65, action.unit_id + 0.4);
			return;
		}

		if (action.type === "build") {
			const ghostMaterial = new THREE.MeshBasicMaterial({
				color: palette.light,
				transparent: true,
				opacity: 0.22,
				depthWrite: false,
				fog: false,
			});
			const ghost = new THREE.Mesh(
				new THREE.BoxGeometry(0.65, 0.62, 0.65),
				ghostMaterial,
			);
			ghost.position.set(to.x, 0.33, to.z);
			this.root.add(ghost);
			const wire = new THREE.Mesh(
				new THREE.BoxGeometry(0.68, 0.65, 0.68),
				new THREE.MeshBasicMaterial({
					color: palette.light,
					transparent: true,
					opacity: 0.65,
					wireframe: true,
					depthWrite: false,
					fog: false,
				}),
			);
			wire.position.copy(ghost.position);
			this.root.add(wire);
			const marker = markerPlane(palette.css, 0.9);
			marker.position.set(to.x, 0.04, to.z);
			this.root.add(marker);
			this.addPulse(marker, 0.9, 0.55, executor.id);
			return;
		}

		if (action.type === "transfer_gems") {
			const beamMesh = beam(
				from.clone().setY(0.45),
				to.clone().setY(0.35),
				"#ffd166",
				0.4,
				0.024,
			);
			this.root.add(beamMesh);
			const marker = markerPlane("#ffd166", 0.8);
			marker.position.set(to.x, 0.04, to.z);
			this.root.add(marker);
			this.addPulse(marker, 0.8, 0.55, executor.id);
			return;
		}

		if (action.type === "move") {
			// A faint destination beacon. The unit itself animates along the route.
			const marker = markerPlane(palette.css, 0.6);
			marker.position.set(to.x, 0.035, to.z);
			(marker.material as THREE.MeshBasicMaterial).opacity = 0.24;
			this.root.add(marker);
			const arrow = new THREE.Group();
			arrow.position.set(to.x, 0.15, to.z);
			arrow.rotation.y = Math.atan2(
				action.x - executor.x,
				action.y - executor.y,
			);
			const cone = new THREE.Mesh(
				new THREE.ConeGeometry(0.065, 0.16, 4),
				new THREE.MeshBasicMaterial({
					color: palette.light,
					transparent: true,
					opacity: 0.45,
					depthWrite: false,
					fog: false,
				}),
			);
			cone.rotation.x = Math.PI / 2;
			arrow.add(cone);
			this.root.add(arrow);
		}
	}

	update(elapsed: number): void {
		if (!this.hasContent) return;
		for (const pulse of this.pulses) {
			const t = elapsed * 2.8 + pulse.phase;
			pulse.object.scale.setScalar(
				pulse.baseScale * (1 + Math.sin(t) * 0.15),
			);
			const material = (pulse.object as THREE.Mesh).material as
				| THREE.MeshBasicMaterial
				| undefined;
			if (material && "opacity" in material) {
				material.opacity =
					pulse.baseOpacity * (0.55 + Math.abs(Math.sin(t)) * 0.45);
			}
		}
	}
}

/* ------------------------------------------------------------------ */
/* Impact sparks                                                       */
/* ------------------------------------------------------------------ */

interface Spark {
	sprite: THREE.Sprite;
	velocity: THREE.Vector3;
	life: number;
	maxLife: number;
	baseScale: number;
}

export class EffectsLayer {
	private readonly sparks: Spark[] = [];

	constructor(scene: THREE.Scene) {
		for (let i = 0; i < 96; i++) {
			const sprite = glowSprite("#ffffff", 0.2, 0);
			sprite.visible = false;
			scene.add(sprite);
			this.sparks.push({
				sprite,
				velocity: new THREE.Vector3(),
				life: 0,
				maxLife: 1,
				baseScale: 0.2,
			});
		}
	}

	burst(
		position: THREE.Vector3,
		color: string,
		count = 6,
		power = 1,
	): void {
		let spawns = 0;
		for (const spark of this.sparks) {
			if (spawns >= count) break;
			if (spark.life > 0) continue;
			spawns++;
			spark.life = 0.45 + Math.random() * 0.35;
			spark.maxLife = spark.life;
			spark.baseScale = 0.12 + Math.random() * 0.19 * power;
			spark.sprite.visible = true;
			spark.sprite.material.color.set(color);
			spark.sprite.position.copy(position);
			spark.sprite.position.y += 0.35 + Math.random() * 0.25;
			spark.sprite.scale.setScalar(spark.baseScale);
			spark.sprite.material.opacity = 0.9;
			const angle = Math.random() * Math.PI * 2;
			const speed = (0.8 + Math.random() * 1.4) * power;
			spark.velocity.set(
				Math.cos(angle) * speed,
				0.9 + Math.random() * 1.8 * power,
				Math.sin(angle) * speed,
			);
		}
	}

	update(dt: number): void {
		for (const spark of this.sparks) {
			if (spark.life <= 0) continue;
			spark.life -= dt;
			if (spark.life <= 0) {
				spark.sprite.visible = false;
				continue;
			}
			spark.velocity.y -= 3.8 * dt;
			spark.sprite.position.addScaledVector(spark.velocity, dt);
			const t = 1 - spark.life / spark.maxLife;
			spark.sprite.material.opacity = clamp(1 - t, 0, 1) * 0.92;
			spark.sprite.scale.setScalar(
				spark.baseScale * (0.7 + t * 1.6),
			);
		}
	}

	clear(): void {
		for (const spark of this.sparks) {
			spark.life = 0;
			spark.sprite.visible = false;
		}
	}
}
