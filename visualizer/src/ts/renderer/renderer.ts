import { getGameConfig } from "../replay_loader/replayLoader";
import { setup3DScene } from "../renderer3d/scene";

/**
 * Entry point used by the replay loader.
 *
 * The visualizer used to draw a top-down SVG. It now boots a realtime Three.js
 * scene; this facade keeps the existing loader/UI wiring untouched.
 */
export async function setupRenderer(): Promise<void> {
	if (!getGameConfig()) {
		throw new Error("Game configuration not found. Cannot set up renderer.");
	}
	await setup3DScene();
}
