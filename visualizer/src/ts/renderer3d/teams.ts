import { getStateAt } from "../replay_loader/replayLoader";

export type AssetTeam = 0 | 1;

export interface TeamPalette {
	/** Main team colour used for cloth, crystals and banners. */
	primary: number;
	/** Darker team colour used for armour trim and shadows. */
	secondary: number;
	/** Bright highlight for rim light, sparks and energy. */
	light: number;
	/** Deep colour for cores / void areas. */
	dark: number;
	/** Additive glow colour (sprites, trails, points). */
	glow: number;
	css: string;
	emoji: string;
	label: string;
}

/**
 * Team index 0 is the right-hand core (purple), index 1 the left-hand core
 * (orange). This mirrors the old SVG visualizer so existing screenshots,
 * winner emojis and muscle memory keep working.
 */
export const TEAM_PALETTES: [TeamPalette, TeamPalette] = [
	{
		primary: 0x9a6bff,
		secondary: 0x4b2a9e,
		light: 0xdbc9ff,
		dark: 0x1b0d3a,
		glow: 0xb995ff,
		css: "#b995ff",
		emoji: "🟣",
		label: "Void",
	},
	{
		primary: 0xffa64d,
		secondary: 0xa34c12,
		light: 0xffe0b3,
		dark: 0x3d1a05,
		glow: 0xffb877,
		css: "#ffb877",
		emoji: "🟠",
		label: "Ember",
	},
];

const teamIdMapping: Map<number, AssetTeam> = new Map();

/** Determine which side each team spawned on. Should be called once per replay. */
export function initializeTeamMapping(): void {
	teamIdMapping.clear();
	let objs: ReturnType<typeof getStateAt>["objects"] = [];
	try {
		objs = getStateAt(0)?.objects ?? [];
	} catch {
		return;
	}
	const cores = objs.filter((o) => o.type === 0);
	if (cores.length === 0) return;

	cores.sort((a, b) => a.x - b.x || a.y - b.y);
	const leftCore = cores[0];
	const rightCore = cores[cores.length - 1];

	if (leftCore && leftCore.teamId !== undefined)
		teamIdMapping.set(leftCore.teamId, 1);
	if (rightCore && rightCore.teamId !== undefined)
		teamIdMapping.set(rightCore.teamId, 0);

	// Fallback for single-core / malformed replays: assign any remaining team id.
	for (const core of cores) {
		if (core.teamId !== undefined && !teamIdMapping.has(core.teamId)) {
			teamIdMapping.set(core.teamId, teamIdMapping.size === 0 ? 0 : 1);
		}
	}
}

export function getTeamIndex(teamId: number | undefined): AssetTeam {
	if (teamId === undefined) return 0;
	return teamIdMapping.get(teamId) ?? 0;
}

export function getTeamPalette(teamId: number | undefined): TeamPalette {
	return TEAM_PALETTES[getTeamIndex(teamId)];
}

export function getTeamColorCss(teamId: number | undefined): string {
	return getTeamPalette(teamId).css;
}
