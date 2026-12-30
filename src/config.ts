import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { STYLE_IDS, type StyleId } from "./styles.ts";

export type SettingsLanguage = "en" | "zh";

/** Theme color tokens selectable for the tool call frame lines. */
export const TOOL_FRAME_COLORS = [
	"borderAccent",
	"accent",
	"toolTitle",
	"success",
	"warning",
	"error",
	"muted",
	"borderMuted",
] as const;

export type ToolFrameColor = (typeof TOOL_FRAME_COLORS)[number];

/** Tool content colors: "theme" keeps the theme's own toolTitle/accent colors. */
export const TOOL_CONTENT_COLORS = ["theme", "text", ...TOOL_FRAME_COLORS] as const;

export type ToolContentColor = (typeof TOOL_CONTENT_COLORS)[number];

/** Editor cursor shapes supported by the input box. */
export const EDITOR_CURSORS = ["bar", "underline", "block", "terminal"] as const;

export type EditorCursor = (typeof EDITOR_CURSORS)[number];

export interface FooterSegments {
	/** Working directory segment */
	cwd: boolean;
	/** Session name segment (from ctx.sessionManager.getSessionName()) */
	sessionName: boolean;
	/** Context usage progress bar */
	context: boolean;
	/** Token counts (input/output) */
	tokens: boolean;
	/** Cost */
	cost: boolean;
	/** Working/done duration segment */
	timer: boolean;
	/** Statuses published by other extensions through ctx.ui.setStatus() */
	extensionStatuses: boolean;
}

export interface TelemetryConfig {
	enabled: boolean;
	tps: boolean;
	ttft: boolean;
	duration: boolean;
	tokens: boolean;
	stalls: boolean;
	cost: boolean;
}

export interface BeautifulConfig {
	enabled: boolean;
	settingsLanguage: SettingsLanguage;
	style: StyleId;
	/** Draw thin line frames around tool calls instead of filled background blocks. */
	toolFrame: boolean;
	/** Theme color token used for the tool frame lines (errors always use the error token). */
	toolFrameColor: ToolFrameColor;
	/** Shape of the input editor cursor. */
	editorCursor: EditorCursor;
	/** Draw thin line frames around user messages. */
	userFrame: boolean;
	/** Theme color token used for user message frame lines. */
	userFrameColor: ToolFrameColor;
	/** Color token for tool call titles/primary content ("theme" = keep theme colors). */
	toolContentColor: ToolContentColor;
	footerSegments: FooterSegments;
	telemetry: TelemetryConfig;
}

export const DEFAULT_CONFIG: BeautifulConfig = {
	enabled: true,
	settingsLanguage: "zh",
	style: "open-tui",
	toolFrame: true,
	toolFrameColor: "borderAccent",
	editorCursor: "bar",
	userFrame: true,
	userFrameColor: "borderAccent",
	toolContentColor: "muted",
	footerSegments: {
		cwd: true,
		sessionName: true,
		context: true,
		tokens: true,
		cost: true,
		timer: true,
		extensionStatuses: false,
	},
	telemetry: {
		enabled: true,
		tps: true,
		ttft: true,
		duration: true,
		tokens: true,
		stalls: true,
		cost: true,
	},
};

export function getConfigPath(): string {
	const agentDir = getAgentDir();
	return join(agentDir, "pi-colorful-tui.json");
}

function deepMerge<T>(base: T, override: unknown): T {
	if (typeof base !== "object" || base === null || Array.isArray(base)) {
		return (override as T) ?? base;
	}
	if (typeof override !== "object" || override === null || Array.isArray(override)) {
		return base;
	}
	const result = { ...(base as Record<string, unknown>) };
	const overrideRec = override as Record<string, unknown>;
	// Iterate the schema (base), not arbitrary file keys. This drops obsolete
	// fields cleanly when settings are removed or renamed.
	for (const key of Object.keys(base as Record<string, unknown>)) {
		const baseVal = (base as Record<string, unknown>)[key];
		const overVal = overrideRec[key];
		if (
			typeof baseVal === "object" && baseVal !== null && !Array.isArray(baseVal)
			&& typeof overVal === "object" && overVal !== null && !Array.isArray(overVal)
		) {
			result[key] = deepMerge(baseVal, overVal);
		} else if (overVal !== undefined) {
			result[key] = overVal;
		}
	}
	return result as T;
}

export function ensureConfigExists(): void {
	const path = getConfigPath();
	if (existsSync(path)) return;
	try {
		const agentDir = getAgentDir();
		if (!existsSync(agentDir)) mkdirSync(agentDir, { recursive: true });
		writeFileSync(path, JSON.stringify(DEFAULT_CONFIG, null, 2) + "\n", "utf8");
	} catch {
		// best-effort
	}
}

export function loadConfig(notify?: (msg: string, level: "warning" | "info") => void): BeautifulConfig {
	const path = getConfigPath();
	if (!existsSync(path)) {
		ensureConfigExists();
		return structuredClone(DEFAULT_CONFIG);
	}

	try {
		const raw = readFileSync(path, "utf8");
		const parsed: unknown = JSON.parse(raw);
		const config = deepMerge(DEFAULT_CONFIG, parsed);
		if (config.settingsLanguage !== "en" && config.settingsLanguage !== "zh") {
			config.settingsLanguage = DEFAULT_CONFIG.settingsLanguage;
		}
		if (!STYLE_IDS.includes(config.style)) {
			config.style = DEFAULT_CONFIG.style;
		}
		if (!TOOL_FRAME_COLORS.includes(config.toolFrameColor)) {
			config.toolFrameColor = DEFAULT_CONFIG.toolFrameColor;
		}
		if (!EDITOR_CURSORS.includes(config.editorCursor)) {
			config.editorCursor = DEFAULT_CONFIG.editorCursor;
		}
		if (!TOOL_FRAME_COLORS.includes(config.userFrameColor)) {
			config.userFrameColor = DEFAULT_CONFIG.userFrameColor;
		}
		if (!TOOL_CONTENT_COLORS.includes(config.toolContentColor)) {
			config.toolContentColor = DEFAULT_CONFIG.toolContentColor;
		}
		return config;
	} catch (err) {
		notify?.(
			`pi-colorful-tui config parse error: ${err instanceof Error ? err.message : String(err)}`,
			"warning",
		);
		return structuredClone(DEFAULT_CONFIG);
	}
}

export function saveConfig(config: BeautifulConfig): void {
	const path = getConfigPath();
	try {
		const agentDir = getAgentDir();
		if (!existsSync(agentDir)) mkdirSync(agentDir, { recursive: true });
		writeFileSync(path, JSON.stringify(config, null, 2) + "\n", "utf8");
	} catch {
		// best-effort
	}
}