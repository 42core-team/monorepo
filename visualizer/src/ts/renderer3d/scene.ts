import * as THREE from "three";
import {
	getCurrentTickData,
	getPlaybackSpeed,
} from "../input_manager/timeManager";
import type { TickAction } from "../replay_loader/action";
import {
	formatObjectData,
	type TickObject,
	type UnitObject,
} from "../replay_loader/object";
import {
	getActionsByExecutor,
	getGameConfig,
	getGameMisc,
	getStateAt,
	getTotalReplayTicks,
} from "../replay_loader/replayLoader";
import { CameraRig } from "./cameraRig";
import { EffectsLayer, PredictionLayer, TelegraphLayer, type PredictionPathRequest } from "./overlays";
import { ObjectView, SpawnPreview, type ResolvedAction } from "./objectView";
import {
	getTeamIndex,
	getTeamPalette,
	initializeTeamMapping,
} from "./teams";
import {
	getMarkerTexture,
	getTileFlavor,
	gridToWorld,
	markerPlane,
} from "./utils";
import { buildWorld, type SceneTheme, type WorldHandles } from "./world";

type PathsMode = "selected" | "all" | "off";

const DEFAULT_ACCENT = "#b9c9ff";

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function objectTitle(obj: TickObject): string {
	switch (obj.type) {
		case 0:
			return `Core ${obj.id}`;
		case 1:
			return `${obj.name ? `${obj.name} ` : ""}Unit ${obj.id}`;
		case 2:
			return `Gem Deposit ${obj.id}`;
		case 3:
			return `Wall ${obj.id}`;
		case 4:
			return `Gem Pile ${obj.id}`;
	}
}

function maxHpFor(obj: TickObject): number | null {
	const config = getGameConfig();
	switch (obj.type) {
		case 0:
			return config?.coreHp ?? null;
		case 1:
			return obj.properties.hp;
		case 2:
			return config?.depositHp ?? null;
		case 3:
			return config?.wallHp ?? null;
		default:
			return null;
	}
}

class Core3DScene {
	private renderer: THREE.WebGLRenderer | null = null;
	private readonly scene = new THREE.Scene();
	private camera: THREE.PerspectiveCamera | null = null;
	private rig: CameraRig | null = null;
	private world: WorldHandles | null = null;
	private predictions: PredictionLayer | null = null;
	private telegraphs: TelegraphLayer | null = null;
	private effects: EffectsLayer | null = null;
	private canvas: HTMLCanvasElement | null = null;
	private tooltip: HTMLDivElement | null = null;
	private selectionPanel: HTMLDivElement | null = null;

	private readonly views = new Map<number, ObjectView>();
	private readonly previews = new Map<number, SpawnPreviewHandle>();
	private readonly currentObjectsById = new Map<number, TickObject>();
	private readonly currentObjectsByTile = new Map<string, TickObject>();
	private readonly nextObjectsByTile = new Map<string, TickObject>();

	private gridSize = 20;
	private seed = 1;
	private theme: SceneTheme = "dark";
	private selectedId: number | null = null;
	private hoveredId: number | null = null;
	private pathsMode: PathsMode = "all";
	private intentOn = true;
	private labelsOn = true;
	private labelsVisible = true;
	private victoryMode = false;
	private initialized = false;
	private running = false;
	private lastFrame = 0;
	private elapsed = 0;
	private lastStateTick = -1;
	private lastHoverTick = -1;
	private lastFxTick = -1;
	private victoryFxTimer = 0;
	private lastPredictionSignature = "";
	private lastTelegraphSignature = "";
	private lastSelectionSignature = "";
	private lastTooltipTarget = "";
	private accentTimer = 0;
	private hintTimer = 0;
	private hoverTileMarker: THREE.Mesh | null = null;
	private resizeObserver: ResizeObserver | null = null;
	private pointerInside = false;
	private lastClient = { x: 0, y: 0 };
	private pointerDown = { x: 0, y: 0, time: 0 };
	private readonly raycaster = new THREE.Raycaster();
	private readonly pointerNdc = new THREE.Vector2();

	async init(): Promise<void> {
		if (this.initialized) return;
		const canvas = document.getElementById("scene-canvas");
		if (!(canvas instanceof HTMLCanvasElement)) {
			throw new Error("scene-canvas element not found");
		}
		this.canvas = canvas;
		this.tooltip = document.getElementById("tooltip") as HTMLDivElement | null;
		this.selectionPanel = document.getElementById(
			"selection-panel",
		) as HTMLDivElement | null;

		const renderer = new THREE.WebGLRenderer({
			canvas,
			antialias: true,
			alpha: false,
			powerPreference: "high-performance",
		});
		renderer.outputColorSpace = THREE.SRGBColorSpace;
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.toneMappingExposure = 1.04;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFSoftShadowMap;
		renderer.setClearColor(0x0a0d14, 1);
		this.renderer = renderer;

		const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 210);
		this.camera = camera;
		this.rig = new CameraRig(camera, canvas);
		this.predictions = new PredictionLayer(this.scene);
		this.telegraphs = new TelegraphLayer(this.scene);
		this.effects = new EffectsLayer(this.scene);

		this.hoverTileMarker = markerPlane(DEFAULT_ACCENT, 1.08);
		this.hoverTileMarker.position.y = 0.036;
		this.hoverTileMarker.visible = false;
		this.scene.add(this.hoverTileMarker);

		this.setupUi();
		this.bindInput();
		this.observeEnvironment();
		this.resize();
		this.updateTeamLabelColors();
		this.initialized = true;
		this.running = true;
		this.lastFrame = performance.now();
		requestAnimationFrame(this.animate);
	}

	/** Rebuild everything that depends on the currently loaded replay. */
	loadReplay(): void {
		const config = getGameConfig();
		if (!config) throw new Error("Game config missing from replay");
		this.gridSize = Math.max(2, config.gridSize ?? 20);
		this.seed = config.seed ?? 1;

		initializeTeamMapping();

		for (const view of this.views.values()) {
			view.root.removeFromParent();
			view.dispose();
		}
		this.views.clear();
		for (const preview of this.previews.values()) {
			preview.preview.root.removeFromParent();
			preview.preview.dispose();
		}
		this.previews.clear();
		this.world?.dispose();
		this.world = null;
		this.predictions?.clear();
		this.telegraphs?.clear();
		this.effects?.clear();

		this.selectedId = null;
		this.hoveredId = null;
		this.lastStateTick = -1;
		this.lastHoverTick = -1;
		this.lastFxTick = -1;
		this.lastPredictionSignature = "";
		this.lastTelegraphSignature = "";
		this.lastSelectionSignature = "";
		this.lastTooltipTarget = "";
		this.hideTooltip();
		this.updateSelectionPanel();

		const theme = this.currentTheme();
		this.theme = theme;
		this.world = buildWorld(this.scene, this.gridSize, theme, this.seed);
		this.world.setAccent(this.readAccent());
		this.syncGridFromDom();
		this.syncLabels();

		if (this.rig && this.camera) {
			const size = this.gridSize;
			this.rig.setHome(
				new THREE.Vector3(0, 0, size * 0.02),
				new THREE.Vector3(size * 0.775, size * 0.9, size * 1.075),
			);
			this.rig.reset(true);
			this.rig.follow(null);
		}
		this.victoryMode = false;
		this.rig?.setAutoRotate(false);
		this.updateTeamLabels();
		this.updateTeamLabelColors();
		this.syncButtons();
		this.resize();
	}

	private currentTheme(): SceneTheme {
		return document.documentElement.getAttribute("data-theme") === "light"
			? "light"
			: "dark";
	}

	private readAccent(): string {
		const value = getComputedStyle(document.documentElement)
			.getPropertyValue("--theme-color")
			.trim();
		return value || DEFAULT_ACCENT;
	}

	private safeState(tick: number) {
		try {
			return getStateAt(tick);
		} catch {
			return null;
		}
	}

	private safeActions(tick: number): Record<number, TickAction[]> {
		try {
			return getActionsByExecutor(tick);
		} catch {
			return {};
		}
	}

	private animate = (): void => {
		if (!this.running) return;
		requestAnimationFrame(this.animate);
		const now = performance.now();
		const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
		this.lastFrame = now;
		this.elapsed += dt;

		if (!this.renderer || !this.camera || !this.rig || !this.world) return;

		let tickInfo = { tick: 0, tickProgress: 0 };
		try {
			tickInfo = getCurrentTickData();
		} catch {
			/* replay is between states */
		}

		let total = 0;
		try {
			total = getTotalReplayTicks();
		} catch {
			/* ignore */
		}
		const onLastTick = total > 0 && tickInfo.tick >= total - 1;
		const atEnd = onLastTick && tickInfo.tickProgress >= 0.999;
		const freeze = onLastTick;
		const stateTick = onLastTick
			? Math.max(0, total - 1)
			: Math.min(tickInfo.tick, Math.max(0, total - 1));
		const progress = atEnd ? 1 : tickInfo.tickProgress;

		const current = this.safeState(stateTick);
		const next = freeze ? current : this.safeState(stateTick + 1);
		if (!current) {
			this.renderer.render(this.scene, this.camera);
			return;
		}

		this.currentObjectsById.clear();
		this.currentObjectsByTile.clear();
		for (const obj of current.objects) {
			this.currentObjectsById.set(obj.id, obj);
			this.currentObjectsByTile.set(`${obj.x},${obj.y}`, obj);
		}
		this.nextObjectsByTile.clear();
		const nextById = new Map<number, TickObject>();
		if (next) {
			for (const obj of next.objects) {
				nextById.set(obj.id, obj);
				if (!this.currentObjectsByTile.has(`${obj.x},${obj.y}`)) {
					this.nextObjectsByTile.set(`${obj.x},${obj.y}`, obj);
				}
			}
		}

		const actionsByExecutor = freeze
			? {}
			: this.safeActions(stateTick + 1);
		this.syncViews(
			current.objects,
			nextById,
			actionsByExecutor,
			progress,
			stateTick,
			dt,
			freeze,
		);
		this.syncPreviews(current.objects, nextById, progress, freeze);
		this.syncOverlays(current, next, actionsByExecutor, stateTick, freeze);
		this.emitDamageEffects(current.objects, nextById, stateTick);
		this.updateSelectionPanel();
		this.refreshHoverOnTick(stateTick);

		if (stateTick !== this.lastStateTick) {
			this.lastStateTick = stateTick;
		}

		// Environment / accent
		this.accentTimer -= dt;
		if (this.accentTimer <= 0) {
			this.accentTimer = 0.35;
			const accent = this.readAccent();
			this.world.setAccent(accent);
			if (this.hoverTileMarker) {
				const material = this.hoverTileMarker
					.material as THREE.MeshBasicMaterial;
				material.map = getMarkerTexture(accent);
				material.needsUpdate = true;
			}
		}

		this.world.update(dt, this.elapsed, this.camera);
		this.predictions?.update(this.elapsed);
		this.telegraphs?.update(this.elapsed);
		this.effects?.update(dt);

		if (atEnd !== this.victoryMode) {
			this.victoryMode = atEnd;
			if (atEnd) {
				this.rig.setAutoRotate(true);
				this.rig.reset();
				this.burstWinnerFireworks();
			} else {
				this.rig.setAutoRotate(false);
			}
		}

		if (this.victoryMode && this.effects) {
			this.victoryFxTimer -= dt;
			if (this.victoryFxTimer <= 0) {
				this.victoryFxTimer = 0.3 + Math.random() * 0.35;
				this.emitVictoryBurst();
			}
		}

		const followView =
			this.rig.followedId !== null
				? this.views.get(this.rig.followedId)
				: undefined;
		this.rig.update(dt, followView?.position ?? null);
		this.renderer.render(this.scene, this.camera);
	};

	private syncViews(
		objects: TickObject[],
		nextById: Map<number, TickObject>,
		actionsByExecutor: Record<number, TickAction[]>,
		progress: number,
		stateTick: number,
		dt: number,
		atEnd: boolean,
	): void {
		const selected = this.selectedId;
		const hovered = this.hoveredId;
		for (const obj of objects) {
			let view = this.views.get(obj.id);
			if (view && view.isDying) {
				view.root.removeFromParent();
				view.dispose();
				this.views.delete(obj.id);
				view = undefined;
			}
			if (!view) {
				view = new ObjectView(obj, this.gridSize);
				this.scene.add(view.root);
				this.views.set(obj.id, view);
				view.setLabelsVisible(this.labelsVisible);
			}
			const next = atEnd ? obj : nextById.get(obj.id);
			const actions = this.resolveActions(
				actionsByExecutor[obj.id] ?? [],
				this.currentObjectsById,
			);
			view.update(
				obj,
				next,
				progress,
				actions,
				this.elapsed,
				dt,
				this.gridSize,
				this.camera as THREE.PerspectiveCamera,
				selected === obj.id,
				hovered === obj.id,
			);
		}

		const presentIds = new Set(objects.map((o) => o.id));
		for (const [id, view] of [...this.views.entries()]) {
			if (presentIds.has(id)) continue;
			if (!view.isDying) {
				this.effects?.burst(
					view.position.clone().setY(0.45),
					view.cssColor,
					8,
					1.1,
				);
				view.beginDeath();
			} else {
				view.updateDeath(dt);
			}
			if (view.dead) {
				view.root.removeFromParent();
				view.dispose();
				this.views.delete(id);
			}
		}

		// If the selection vanished (death, rewind), clear it.
		if (this.selectedId !== null && !presentIds.has(this.selectedId)) {
			this.selectedId = null;
			this.rig?.follow(null);
			this.lastSelectionSignature = "";
		}
		if (this.hoveredId !== null && !presentIds.has(this.hoveredId)) {
			this.hoveredId = null;
			this.lastTooltipTarget = "";
		}
		void stateTick;
	}

	private syncPreviews(
		currentObjects: TickObject[],
		nextById: Map<number, TickObject>,
		progress: number,
		atEnd: boolean,
	): void {
		if (atEnd) {
			for (const preview of this.previews.values()) {
				preview.preview.root.removeFromParent();
				preview.preview.dispose();
			}
			this.previews.clear();
			return;
		}
		const currentIds = new Set(currentObjects.map((o) => o.id));
		for (const [id, preview] of [...this.previews.entries()]) {
			if (!nextById.has(id) || currentIds.has(id)) {
				preview.preview.root.removeFromParent();
				preview.preview.dispose();
				this.previews.delete(id);
			}
		}
		for (const [id, obj] of nextById) {
			if (currentIds.has(id)) continue;
			let preview = this.previews.get(id);
			if (!preview) {
				preview = { preview: new SpawnPreview(obj, this.gridSize) };
				this.scene.add(preview.preview.root);
				this.previews.set(id, preview);
			}
			preview.preview.update(progress, this.elapsed);
		}
	}

	private resolveActions(
		actions: TickAction[],
		objectsById: Map<number, TickObject>,
	): ResolvedAction[] {
		return actions.map((action) => {
			if (action.type === "attack") {
				const target = objectsById.get(action.target_id);
				return {
					type: action.type,
					x: target?.x,
					y: target?.y,
				};
			}
			if ("x" in action && "y" in action) {
				return { type: action.type, x: action.x, y: action.y };
			}
			return { type: action.type };
		});
	}

	private syncOverlays(
		current: { objects: TickObject[]; actions: TickAction[] },
		next: { objects: TickObject[]; actions: TickAction[] } | null,
		actionsByExecutor: Record<number, TickAction[]>,
		stateTick: number,
		atEnd: boolean,
	): void {
		const selected = this.selectedId
			? this.currentObjectsById.get(this.selectedId)
			: undefined;
		const hovered = this.hoveredId
			? this.currentObjectsById.get(this.hoveredId)
			: undefined;
		const selectedUnit =
			selected && selected.type === 1 ? (selected as UnitObject) : undefined;
		const hoveredUnit =
			hovered && hovered.type === 1 ? (hovered as UnitObject) : undefined;

		const requests: PredictionPathRequest[] = [];
		if (this.pathsMode !== "off" && !atEnd) {
			if (selectedUnit) {
				requests.push({
					unit: selectedUnit,
					next: next?.objects.find((o) => o.id === selectedUnit.id),
					strong: true,
				});
			}
			if (hoveredUnit && hoveredUnit.id !== selectedUnit?.id) {
				requests.push({
					unit: hoveredUnit,
					next: next?.objects.find((o) => o.id === hoveredUnit.id),
					strong: !selectedUnit,
				});
			}
			if (this.pathsMode === "all") {
				for (const obj of current.objects) {
					if (obj.type !== 1) continue;
					if (obj.id === selectedUnit?.id || obj.id === hoveredUnit?.id)
						continue;
					const nextObj = next?.objects.find((o) => o.id === obj.id);
					const hasPath =
						(Array.isArray(obj.debug_path) && obj.debug_path.length > 0) ||
						(nextObj && (nextObj.x !== obj.x || nextObj.y !== obj.y));
					if (!hasPath) continue;
					requests.push({
						unit: obj as UnitObject,
						next: nextObj,
						strong: false,
					});
				}
			}
		}

		const affordance =
			this.pathsMode !== "off" && !atEnd ? selectedUnit : undefined;
		const pathSignature = [
			stateTick,
			this.pathsMode,
			this.selectedId ?? -1,
			this.hoveredId ?? -1,
			selectedUnit?.debug_path?.length ?? 0,
			hoveredUnit?.debug_path?.length ?? 0,
			requests.length,
		].join("|");
		if (pathSignature !== this.lastPredictionSignature) {
			this.lastPredictionSignature = pathSignature;
			this.predictions?.rebuild({
				requests,
				affordanceFor: affordance,
				objectsByTile: this.currentObjectsByTile,
				gridSize: this.gridSize,
			});
		}

		const telegraphSignature = `${stateTick}|${this.intentOn}|${atEnd}`;
		if (telegraphSignature !== this.lastTelegraphSignature) {
			this.lastTelegraphSignature = telegraphSignature;
			if (this.intentOn && !atEnd) {
				this.telegraphs?.rebuild(
					actionsByExecutor,
					this.currentObjectsById,
					this.gridSize,
				);
			} else {
				this.telegraphs?.clear();
			}
		}
	}

	private emitDamageEffects(
		objects: TickObject[],
		nextById: Map<number, TickObject>,
		stateTick: number,
	): void {
		if (stateTick === this.lastFxTick) return;
		this.lastFxTick = stateTick;
		let budget = 24;
		for (const obj of objects) {
			if (budget <= 0) break;
			const next = nextById.get(obj.id);
			if (!next || next.hp >= obj.hp) continue;
			const damage = obj.hp - next.hp;
			budget -= 1;
			this.effects?.burst(
				gridToWorld(obj.x, obj.y, this.gridSize, 0.3),
				next.hp <= 0 ? "#ff7a6a" : "#ffb37a",
				Math.min(9, 3 + Math.ceil(damage / 3)),
				0.7 + Math.min(0.8, damage / 12),
			);
		}
		if (budget < 24) {
			// A tiny screen-wide tick is enough; individual bursts already read well.
			void getPlaybackSpeed;
		}
	}

	/* -------------------------------------------------------------- */
	/* Interaction                                                     */
	/* -------------------------------------------------------------- */

	private bindInput(): void {
		const canvas = this.canvas;
		if (!canvas) return;
		canvas.addEventListener("pointermove", (event) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
			this.pointerInside = true;
			this.lastClient = { x: event.clientX, y: event.clientY };
			this.pointerNdc.set(
				(x / rect.width) * 2 - 1,
				-(y / rect.height) * 2 + 1,
			);
			this.updateHoverAt(event.clientX, event.clientY);
		});
		canvas.addEventListener("pointerleave", () => {
			this.pointerInside = false;
			this.hideTooltip();
		});
		canvas.addEventListener("pointerdown", (event) => {
			this.pointerDown = {
				x: event.clientX,
				y: event.clientY,
				time: performance.now(),
			};
			canvas.style.cursor = "grabbing";
		});
		canvas.addEventListener("pointerup", (event) => {
			canvas.style.cursor = "grab";
			const dist = Math.hypot(
				event.clientX - this.pointerDown.x,
				event.clientY - this.pointerDown.y,
			);
			const elapsed = performance.now() - this.pointerDown.time;
			if (dist > 7 || elapsed > 550) return;
			this.handleClick(event.clientX, event.clientY);
		});
		canvas.addEventListener("dblclick", (event) => {
			const hit = this.pick(event.clientX, event.clientY);
			if (hit.objectId !== null) {
				this.selectObject(hit.objectId);
				this.focusSelected();
			} else if (hit.tile) {
				this.rig?.focusOn(
					gridToWorld(hit.tile.x, hit.tile.y, this.gridSize),
					12,
				);
			}
		});
		canvas.addEventListener("contextmenu", (event) => event.preventDefault());
		canvas.style.cursor = "grab";

		window.addEventListener("keydown", (event) => {
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			const target = event.target as HTMLElement | null;
			if (
				target &&
				["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
			)
				return;
			const key = event.key.toLowerCase();
			if (key === "h") {
				this.rig?.reset();
				this.syncButtons();
				event.preventDefault();
			} else if (key === "y") {
				const mode = this.rig?.toggleMode();
				this.syncButtons();
				this.showHint(
					mode === "tactical"
						? "Tactical view — the whole board at a glance"
						: "Overview — cinematic isometric view",
				);
				event.preventDefault();
			} else if (key === "v") {
				this.toggleFollow();
				event.preventDefault();
			} else if (key === "p") {
				this.cyclePaths();
				event.preventDefault();
			} else if (key === "x") {
				this.intentOn = !this.intentOn;
				this.lastTelegraphSignature = "";
				this.syncButtons();
				this.showHint(`Intent telegraphs ${this.intentOn ? "on" : "off"}`);
				event.preventDefault();
			} else if (key === "l") {
				this.labelsOn = !this.labelsOn;
				this.syncLabels();
				this.syncButtons();
				event.preventDefault();
			} else if (key === "1") {
				this.focusCore(1);
				event.preventDefault();
			} else if (key === "2") {
				this.focusCore(0);
				event.preventDefault();
			} else if (key === "escape") {
				this.selectObject(null);
				event.preventDefault();
			}
		});
	}

	private handleClick(clientX: number, clientY: number): void {
		const hit = this.pick(clientX, clientY);
		if (hit.objectId !== null) {
			this.selectObject(hit.objectId);
		} else {
			this.selectObject(null);
		}
	}

	private selectObject(id: number | null): void {
		this.selectedId = id;
		this.lastSelectionSignature = "";
		if (id === null) {
			this.rig?.follow(null);
		} else {
			const obj = this.currentObjectsById.get(id);
			if (obj) {
				this.showHint(
					`${objectTitle(obj)} selected · double-click to focus · V to follow`,
					2600,
				);
			}
		}
		this.updateSelectionPanel();
		this.syncButtons();
	}

	private toggleFollow(): void {
		const rig = this.rig;
		if (!rig) return;
		if (this.selectedId === null) {
			this.showHint("Select a unit or core first to follow it");
			return;
		}
		if (rig.followedId === this.selectedId) {
			rig.follow(null);
			this.showHint("Camera following stopped");
		} else {
			rig.follow(this.selectedId);
			this.showHint("Camera following selection");
		}
		this.lastSelectionSignature = "";
		this.updateSelectionPanel();
		this.syncButtons();
	}

	private cyclePaths(): void {
		if (this.pathsMode === "selected") this.pathsMode = "all";
		else if (this.pathsMode === "all") this.pathsMode = "off";
		else this.pathsMode = "selected";
		this.lastPredictionSignature = "";
		this.syncButtons();
		this.showHint(
			this.pathsMode === "off"
				? "Prediction traces hidden"
				: this.pathsMode === "all"
					? "Showing every unit's known route"
					: "Showing routes for selected / hovered units",
		);
	}

	private focusSelected(): void {
		if (this.selectedId === null || !this.rig) return;
		const view = this.views.get(this.selectedId);
		const obj = this.currentObjectsById.get(this.selectedId);
		if (!view || !obj) return;
		this.rig.focusOn(view.position, obj.type === 0 ? 14 : 9.5);
	}

	private focusCore(assetTeam: 0 | 1): void {
		for (const obj of this.currentObjectsById.values()) {
			if (obj.type !== 0) continue;
			if (getTeamIndex(obj.teamId) !== assetTeam) continue;
			const view = this.views.get(obj.id);
			if (!view) continue;
			this.selectObject(obj.id);
			this.rig?.focusOn(view.position, 15);
			return;
		}
	}

	private focusWinnerCore(): void {
		const results = getGameMisc()?.team_results ?? [];
		const winner = results.find((team) => team.place === 0);
		if (!winner) return;
		for (const obj of this.currentObjectsById.values()) {
			if (obj.type === 0 && obj.teamId === winner.id) {
				const view = this.views.get(obj.id);
				if (view) {
					this.rig?.focusOn(view.position, 17);
					return;
				}
			}
		}
	}

	private burstWinnerFireworks(): void {
		this.victoryFxTimer = 0.05;
	}

	private emitVictoryBurst(): void {
		if (!this.effects) return;
		const results = getGameMisc()?.team_results ?? [];
		const winner = results.find((team) => team.place === 0);
		let center: THREE.Vector3 | null = null;
		let teamId = winner?.id ?? 0;
		for (const obj of this.currentObjectsById.values()) {
			if (obj.type !== 0) continue;
			const view = this.views.get(obj.id);
			if (!view) continue;
			if (winner && obj.teamId !== winner.id) continue;
			center = view.position;
			teamId = obj.teamId;
			break;
		}
		if (!center) return;

		const palette = getTeamPalette(teamId);
		const burstAt = center.clone();
		burstAt.x += (Math.random() - 0.5) * 5.5;
		burstAt.z += (Math.random() - 0.5) * 5.5;
		burstAt.y += 1.1 + Math.random() * 1.7;
		this.effects.burst(
			burstAt,
			Math.random() > 0.45 ? palette.css : "#ffe9a8",
			16,
			1.6,
		);
	}

	private refreshHoverOnTick(stateTick: number): void {
		if (stateTick === this.lastHoverTick) return;
		this.lastHoverTick = stateTick;
		if (!this.pointerInside || !this.canvas) return;
		this.updateHoverAt(this.lastClient.x, this.lastClient.y);
	}

	private updateHoverAt(clientX: number, clientY: number): void {
		const hit = this.pick(clientX, clientY);
		if (hit.objectId !== null) {
			const obj =
				this.currentObjectsById.get(hit.objectId) ??
				this.nextObjectsByTile.get(`${hit.tile?.x},${hit.tile?.y}`);
			if (obj) {
				this.hoveredId = obj.id;
				if (this.hoverTileMarker) this.hoverTileMarker.visible = false;
				this.lastClient = { x: clientX, y: clientY };
				this.showObjectTooltip(obj, clientX, clientY);
				return;
			}
		}
		this.hoveredId = null;
		if (hit.tile) {
			const occupant =
				this.currentObjectsByTile.get(`${hit.tile.x},${hit.tile.y}`) ??
				this.nextObjectsByTile.get(`${hit.tile.x},${hit.tile.y}`);
			if (occupant) {
				this.showObjectTooltip(occupant, clientX, clientY);
			} else {
				this.showTileTooltip(hit.tile.x, hit.tile.y, clientX, clientY);
			}
			if (this.hoverTileMarker) {
				this.hoverTileMarker.visible = !occupant;
				this.hoverTileMarker.position.copy(
					gridToWorld(hit.tile.x, hit.tile.y, this.gridSize, 0.036),
				);
			}
		} else {
			this.hideTooltip();
		}
		this.lastClient = { x: clientX, y: clientY };
	}

	private pick(
		clientX: number,
		clientY: number,
	): {
		objectId: number | null;
		tile: { x: number; y: number } | null;
	} {
		if (!this.canvas || !this.camera) {
			return { objectId: null, tile: null };
		}
		const rect = this.canvas.getBoundingClientRect();
		this.pointerNdc.set(
			((clientX - rect.left) / rect.width) * 2 - 1,
			-((clientY - rect.top) / rect.height) * 2 + 1,
		);
		this.raycaster.setFromCamera(this.pointerNdc, this.camera);

		const roots: THREE.Object3D[] = [];
		for (const view of this.views.values()) {
			if (!view.isDying) roots.push(view.root);
		}
		const hits = this.raycaster.intersectObjects(roots, true);
		for (const hit of hits) {
			let node: THREE.Object3D | null = hit.object;
			while (node) {
				if (typeof node.userData.objectId === "number") {
					const objectId = node.userData.objectId as number;
					const obj = this.currentObjectsById.get(objectId);
					if (obj) return { objectId, tile: { x: obj.x, y: obj.y } };
				}
				node = node.parent;
			}
		}

		if (!this.world) return { objectId: null, tile: null };
		const planeHits = this.raycaster.intersectObject(this.world.pickPlane, false);
		if (planeHits.length === 0) return { objectId: null, tile: null };
		const point = planeHits[0].point;
		const half = this.gridSize / 2;
		const x = Math.floor(point.x + half);
		const y = Math.floor(point.z + half);
		if (x < 0 || y < 0 || x >= this.gridSize || y >= this.gridSize) {
			return { objectId: null, tile: null };
		}
		return { objectId: null, tile: { x, y } };
	}

	private showObjectTooltip(
		obj: TickObject,
		clientX: number,
		clientY: number,
	): void {
		const tooltip = this.tooltip;
		if (!tooltip) return;
		const key = `${obj.id}|${obj.hp}|${"gems" in obj ? obj.gems : ""}|${obj.x}|${obj.y}|${this.lastStateTick}`;
		if (key !== this.lastTooltipTarget) {
			tooltip.innerHTML = formatObjectData(obj);
			this.lastTooltipTarget = key;
		}
		this.positionTooltip(tooltip, clientX, clientY);
	}

	private showTileTooltip(x: number, y: number, clientX: number, clientY: number): void {
		const tooltip = this.tooltip;
		if (!tooltip) return;
		const key = `tile|${x}|${y}`;
		if (key !== this.lastTooltipTarget) {
			const flavor = getTileFlavor(x, y, this.seed);
			tooltip.innerHTML = `<strong>✨ ${escapeHtml(flavor)}</strong><br><span style="opacity:0.8">Grid [x: ${x}, y: ${y}]</span><br><span style="opacity:0.55">Click to clear selection · Double-click to focus</span>`;
			this.lastTooltipTarget = key;
		}
		this.positionTooltip(tooltip, clientX, clientY);
	}

	private positionTooltip(
		tooltip: HTMLDivElement,
		clientX: number,
		clientY: number,
	): void {
		tooltip.style.display = "block";
		const width = tooltip.offsetWidth;
		const height = tooltip.offsetHeight;
		let left = clientX + 18;
		let top = clientY + 18;
		if (left + width > window.innerWidth - 12) left = clientX - width - 18;
		if (top + height > window.innerHeight - 12) top = clientY - height - 18;
		tooltip.style.left = `${Math.max(8, left)}px`;
		tooltip.style.top = `${Math.max(8, top)}px`;
	}

	private hideTooltip(): void {
		this.hoveredId = null;
		this.lastTooltipTarget = "";
		if (this.tooltip) this.tooltip.style.display = "none";
		if (this.hoverTileMarker) this.hoverTileMarker.visible = false;
	}

	/* -------------------------------------------------------------- */
	/* HUD / UI                                                        */
	/* -------------------------------------------------------------- */

	private setupUi(): void {
		const toolbar = document.getElementById("scene-toolbar");
		toolbar?.addEventListener("click", (event) => {
			const target = (event.target as HTMLElement).closest(
				"button[data-scene-action]",
			) as HTMLButtonElement | null;
			if (!target) return;
			const action = target.dataset.sceneAction;
			if (action === "home") {
				this.rig?.reset();
				this.syncButtons();
			} else if (action === "view") {
				this.rig?.toggleMode();
				this.syncButtons();
			} else if (action === "paths") {
				this.cyclePaths();
			} else if (action === "intent") {
				this.intentOn = !this.intentOn;
				this.lastTelegraphSignature = "";
				this.syncButtons();
			} else if (action === "labels") {
				this.labelsOn = !this.labelsOn;
				this.syncLabels();
				this.syncButtons();
			} else if (action === "grid") {
				this.toggleGrid();
			} else if (action === "follow") {
				this.toggleFollow();
			}
		});

		this.selectionPanel?.addEventListener("click", (event) => {
			const target = (event.target as HTMLElement).closest(
				"button[data-sel]",
			) as HTMLButtonElement | null;
			if (!target) return;
			const action = target.dataset.sel;
			if (action === "close") this.selectObject(null);
			else if (action === "focus") this.focusSelected();
			else if (action === "follow") this.toggleFollow();
		});

		this.syncButtons();
		this.syncLabels();
	}

	private toggleGrid(): void {
		const current =
			document.documentElement.getAttribute("data-gridlines") === "on";
		const next = !current;
		document.documentElement.setAttribute(
			"data-gridlines",
			next ? "on" : "off",
		);
		localStorage.setItem("ui.gridlines", next ? "on" : "off");
		this.syncGridFromDom();
		this.syncButtons();
		this.showHint(next ? "Grid overlay on" : "Grid overlay off");
	}

	private syncGridFromDom(): void {
		this.world?.setGridVisible(
			document.documentElement.getAttribute("data-gridlines") === "on",
		);
	}

	private syncLabels(): void {
		this.labelsVisible = this.labelsOn;
		for (const view of this.views.values()) {
			view.setLabelsVisible(this.labelsVisible);
		}
	}

	private syncButtons(): void {
		const set = (
			id: string,
			label: string,
			pressed: boolean,
		) => {
			const button = document.getElementById(id) as HTMLButtonElement | null;
			if (!button) return;
			button.setAttribute("aria-pressed", pressed ? "true" : "false");
			button.classList.toggle("is-active", pressed);
			const labelEl = button.querySelector(".scene-button-label");
			if (labelEl) labelEl.textContent = label;
		};
		set(
			"scene-view-button",
			this.rig?.modeName === "tactical" ? "View · Tactical" : "View · Overview",
			this.rig?.modeName === "tactical",
		);
		set(
			"scene-paths-button",
			this.pathsMode === "selected"
				? "Paths · Selected"
				: this.pathsMode === "all"
					? "Paths · All"
					: "Paths · Off",
			this.pathsMode !== "off",
		);
		set(
			"scene-intent-button",
			this.intentOn ? "Intent · On" : "Intent · Off",
			this.intentOn,
		);
		set(
			"scene-labels-button",
			this.labelsOn ? "Labels · On" : "Labels · Off",
			this.labelsOn,
		);
		const gridOn =
			document.documentElement.getAttribute("data-gridlines") === "on";
		set("scene-grid-button", gridOn ? "Grid · On" : "Grid · Off", gridOn);
		set(
			"scene-follow-button",
			this.rig?.followedId !== null ? "Following" : "Follow",
			this.rig?.followedId !== null,
		);
	}

	private updateSelectionPanel(): void {
		const panel = this.selectionPanel;
		if (!panel) return;
		if (this.selectedId === null) {
			panel.style.display = "none";
			panel.innerHTML = "";
			this.lastSelectionSignature = "";
			return;
		}
		const obj = this.currentObjectsById.get(this.selectedId);
		if (!obj) {
			panel.style.display = "none";
			return;
		}
		const palette = getTeamPalette(
			"teamId" in obj ? obj.teamId : undefined,
		);
		const teamName =
			"teamId" in obj
				? (getGameMisc()?.team_results.find((t) => t.id === obj.teamId)?.name ??
					`Team ${obj.teamId}`)
				: "Neutral";
		const maxHp = maxHpFor(obj);
		const cooldown =
			"ActionCooldown" in obj
				? obj.ActionCooldown
				: "SpawnCooldown" in obj
					? obj.SpawnCooldown
					: null;
		const debugPath =
			obj.type === 1 && Array.isArray(obj.debug_path) ? obj.debug_path : [];
		const components =
			obj.type === 1
				? (() => {
						const counts = new Map<string, number>();
						for (const id of obj.components ?? [])
							counts.set(id, (counts.get(id) ?? 0) + 1);
						return [...counts.entries()]
							.map(
								([id, count]) =>
									`<span class="component-chip">${escapeHtml(id)}${count > 1 ? ` ×${count}` : ""}</span>`,
							)
							.join("");
					})()
				: "";
		const following = this.rig?.followedId === obj.id;
		const signature = [
			obj.id,
			obj.hp,
			"gems" in obj ? obj.gems : "",
			cooldown ?? "",
			obj.x,
			obj.y,
			following,
			debugPath.length,
			this.lastStateTick,
			this.pathsMode,
		].join("|");
		if (signature === this.lastSelectionSignature) return;
		this.lastSelectionSignature = signature;

		panel.style.display = "block";
		panel.innerHTML = `
			<div class="selection-head">
				<span class="selection-dot" style="background:${palette.css};box-shadow:0 0 10px ${palette.css}"></span>
				<div class="selection-heading">
					<strong>${escapeHtml(objectTitle(obj))}</strong>
					<span>${escapeHtml(teamName)} · [x: ${obj.x}, y: ${obj.y}]</span>
				</div>
				<button class="selection-close" data-sel="close" aria-label="Close selection">×</button>
			</div>
			<div class="selection-stats">
				<div><span>HP</span><strong>${obj.hp}${maxHp ? ` / ${maxHp}` : ""}</strong></div>
				${"gems" in obj ? `<div><span>Gems</span><strong>${obj.gems}</strong></div>` : ""}
				${cooldown !== null ? `<div><span>Cooldown</span><strong>${cooldown}</strong></div>` : ""}
				${debugPath.length > 0 ? `<div><span>Known route</span><strong>${debugPath.length} steps</strong></div>` : ""}
			</div>
			${components ? `<div class="selection-components">${components}</div>` : ""}
			<div class="selection-actions">
				<button data-sel="focus">Focus</button>
				<button data-sel="follow" class="${following ? "is-active" : ""}" aria-pressed="${following ? "true" : "false"}">${following ? "Following" : "Follow"}</button>
			</div>
		`;
	}

	private updateTeamLabels(): void {
		const teamOne = document.getElementById("team-one-name");
		const teamTwo = document.getElementById("team-two-name");
		if (!teamOne || !teamTwo) return;
		const misc = getGameMisc();
		const results = new Map(
			(misc?.team_results ?? []).map((team) => [team.id, team]),
		);
		const initial = this.safeState(0);
		const cores = (initial?.objects ?? [])
			.filter((obj) => obj.type === 0)
			.sort((a, b) => a.x - b.x || a.y - b.y);
		const assign = (el: HTMLElement, teamId: number | undefined) => {
			if (teamId === undefined) return;
			const team = results.get(teamId);
			const palette = getTeamPalette(teamId);
			el.textContent = `${palette.emoji} ${team?.name ?? `Team ${teamId}`}`;
			el.style.setProperty("--team-color", palette.css);
			el.style.setProperty("--team-glow", `${palette.css}66`);
			el.dataset.teamIndex = String(getTeamIndex(teamId));
		};
		const leftCore = cores[0];
		const rightCore = cores[cores.length - 1];
		if (leftCore) assign(teamOne, leftCore.teamId);
		else if (misc?.team_results?.[0]) assign(teamOne, misc.team_results[0].id);
		if (rightCore && rightCore.id !== leftCore?.id)
			assign(teamTwo, rightCore.teamId);
		else if (misc?.team_results?.[1]) assign(teamTwo, misc.team_results[1].id);
	}

	private updateTeamLabelColors(): void {
		// Inline styles are set in updateTeamLabels; this only fills in the
		// default accent before a replay has been loaded.
		const paletteByIndex = getTeamPalette(undefined).css;
		for (const id of ["team-one-name", "team-two-name"]) {
			const el = document.getElementById(id);
			if (!el) continue;
			if (!el.style.getPropertyValue("--team-color")) {
				el.style.setProperty("--team-color", paletteByIndex);
			}
		}
	}

	private showHint(message: string, duration = 3400): void {
		const hint = document.getElementById("scene-hint");
		if (!hint) return;
		hint.textContent = message;
		hint.classList.add("is-visible");
		window.clearTimeout(this.hintTimer);
		this.hintTimer = window.setTimeout(
			() => hint.classList.remove("is-visible"),
			duration,
		);
	}

	/* -------------------------------------------------------------- */
	/* Environment / resize                                            */
	/* -------------------------------------------------------------- */

	private observeEnvironment(): void {
		const root = document.documentElement;
		const observer = new MutationObserver(() => {
			const theme = this.currentTheme();
			if (theme !== this.theme) {
				this.theme = theme;
				this.world?.setTheme(theme);
			}
			this.syncGridFromDom();
			this.updateTeamLabelColors();
		});
		observer.observe(root, {
			attributes: true,
			attributeFilter: ["data-theme", "data-gridlines", "style"],
		});

		window.addEventListener("resize", () => this.resize());
		const container = this.canvas?.parentElement;
		if (container && "ResizeObserver" in window) {
			this.resizeObserver = new ResizeObserver(() => this.resize());
			this.resizeObserver.observe(container);
		}
	}

	private resize(): void {
		if (!this.renderer || !this.camera || !this.canvas) return;
		const parent = this.canvas.parentElement;
		const width = parent?.clientWidth || this.canvas.clientWidth || 1;
		const height = parent?.clientHeight || this.canvas.clientHeight || 1;
		if (width < 2 || height < 2) return;
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		this.renderer.setSize(width, height, false);
		this.camera.aspect = width / height;
		this.camera.updateProjectionMatrix();
	}

	dispose(): void {
		this.running = false;
		this.resizeObserver?.disconnect();
		this.rig?.dispose();
		this.world?.dispose();
		this.predictions?.clear();
		this.telegraphs?.clear();
		this.effects?.clear();
		for (const view of this.views.values()) {
			view.root.removeFromParent();
			view.dispose();
		}
		this.views.clear();
		this.renderer?.dispose();
	}
}

interface SpawnPreviewHandle {
	preview: {
		root: THREE.Group;
		update: (progress: number, elapsed: number) => void;
		dispose: () => void;
	};
}

let sceneInstance: Core3DScene | null = null;

export async function setup3DScene(): Promise<void> {
	if (!sceneInstance) {
		sceneInstance = new Core3DScene();
		await sceneInstance.init();
	}
	sceneInstance.loadReplay();
}

export function getSceneInstance(): Core3DScene | null {
	return sceneInstance;
}
