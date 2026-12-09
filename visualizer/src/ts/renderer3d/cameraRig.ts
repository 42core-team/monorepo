import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type CameraMode = "overview" | "tactical";

interface CameraTween {
	fromPosition: THREE.Vector3;
	toPosition: THREE.Vector3;
	fromTarget: THREE.Vector3;
	toTarget: THREE.Vector3;
	t: number;
	duration: number;
}

export class CameraRig {
	readonly controls: OrbitControls;
	private readonly camera: THREE.PerspectiveCamera;
	private readonly doubleClickSuppressor = { down: 0 };
	private tween: CameraTween | null = null;
	private followId: number | null = null;
	private mode: CameraMode = "overview";
	private homeTarget = new THREE.Vector3(0, 0, 0.4);
	private homePosition = new THREE.Vector3(15.5, 18, 21.5);

	constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
		this.camera = camera;
		this.controls = new OrbitControls(camera, domElement);
		const controls = this.controls;
		controls.enableDamping = true;
		controls.dampingFactor = 0.085;
		controls.rotateSpeed = 0.55;
		controls.panSpeed = 0.95;
		controls.zoomSpeed = 0.85;
		controls.screenSpacePanning = true;
		controls.minDistance = 3.5;
		controls.maxDistance = 52;
		controls.minPolarAngle = 0.1;
		controls.maxPolarAngle = Math.PI * 0.48;
		controls.target.copy(this.homeTarget);
		camera.position.copy(this.homePosition);
		controls.mouseButtons = {
			LEFT: THREE.MOUSE.ROTATE,
			MIDDLE: THREE.MOUSE.DOLLY,
			RIGHT: THREE.MOUSE.PAN,
		};
		controls.touches = {
			ONE: THREE.TOUCH.ROTATE,
			TWO: THREE.TOUCH.DOLLY_PAN,
		};
		controls.addEventListener("start", () => {
			this.tween = null;
			controls.autoRotate = false;
			void this.doubleClickSuppressor;
		});
		controls.update();
	}

	get modeName(): CameraMode {
		return this.mode;
	}

	setHome(
		target: THREE.Vector3,
		position: THREE.Vector3,
	): void {
		this.homeTarget.copy(target);
		this.homePosition.copy(position);
	}

	reset(instant = false): void {
		this.mode = "overview";
		this.followId = null;
		this.controls.autoRotate = false;
		if (instant) {
			this.tween = null;
			this.controls.target.copy(this.homeTarget);
			this.camera.position.copy(this.homePosition);
			this.controls.update();
		} else {
			this.tweenTo(this.homePosition, this.homeTarget, 0.7);
		}
	}

	toggleMode(): CameraMode {
		if (this.mode === "overview") {
			this.mode = "tactical";
			const target = new THREE.Vector3(0, 0, 0.2);
			const position = new THREE.Vector3(0.01, 28, 6.5);
			this.tweenTo(position, target, 0.75);
		} else {
			this.mode = "overview";
			this.tweenTo(this.homePosition, this.homeTarget, 0.75);
		}
		return this.mode;
	}

	focusOn(position: THREE.Vector3, distance = 11): void {
		const target = position.clone();
		target.y += 0.35;
		const direction = this.camera.position.clone().sub(this.controls.target);
		if (direction.lengthSq() < 0.01) direction.set(0.7, 1, 0.7);
		direction.y = Math.max(direction.y, direction.length() * 0.55);
		direction.normalize();
		const camPosition = target
			.clone()
			.add(direction.multiplyScalar(Math.max(5, distance)));
		this.tweenTo(camPosition, target, 0.65);
	}

	follow(id: number | null): void {
		this.followId = id;
	}

	get followedId(): number | null {
		return this.followId;
	}

	setAutoRotate(enabled: boolean): void {
		this.controls.autoRotate = enabled;
		// Keep it slow and cinematic rather than distracting.
		this.controls.autoRotateSpeed = 0.45;
	}

	private tweenTo(
		position: THREE.Vector3,
		target: THREE.Vector3,
		duration: number,
	): void {
		this.tween = {
			fromPosition: this.camera.position.clone(),
			toPosition: position.clone(),
			fromTarget: this.controls.target.clone(),
			toTarget: target.clone(),
			t: 0,
			duration,
		};
	}

	update(dt: number, followPosition?: THREE.Vector3 | null): void {
		if (this.tween) {
			this.tween.t = Math.min(
				1,
				this.tween.t + dt / Math.max(0.001, this.tween.duration),
			);
			const t = 1 - (1 - this.tween.t) ** 3;
			this.camera.position.lerpVectors(
				this.tween.fromPosition,
				this.tween.toPosition,
				t,
			);
			this.controls.target.lerpVectors(
				this.tween.fromTarget,
				this.tween.toTarget,
				t,
			);
			if (this.tween.t >= 1) this.tween = null;
		} else if (this.followId !== null && followPosition) {
			const desired = followPosition.clone();
			desired.y += 0.35;
			const prev = this.controls.target.clone();
			const k = 1 - Math.exp(-8 * dt);
			this.controls.target.lerp(desired, k);
			const delta = this.controls.target.clone().sub(prev);
			this.camera.position.add(delta);
		}

		this.controls.update();
	}

	dispose(): void {
		this.controls.dispose();
	}
}
