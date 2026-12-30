import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { BeautifulConfig } from "./config.ts";

type Component = {
	render(width: number): string[];
	invalidate?(): void;
	handleMouse?(event: any): any;
};

type ToolRenderer = {
	renderCall?(args: any, theme: Theme, context: any): Component;
	renderResult?(result: any, options: any, theme: Theme, context: any): Component;
};

interface FrameState {
	hasResult: boolean;
	isError: boolean;
	callComp?: Component;
	resultComp?: Component;
}

const FRAME_KEY = "__piBeautifulToolFrame";

function getFrameState(state: any): FrameState {
	if (!state[FRAME_KEY]) {
		state[FRAME_KEY] = { hasResult: false, isError: false } satisfies FrameState;
	}
	return state[FRAME_KEY];
}

/** Give the wrapped renderer its own `lastComponent` while keeping the shared state/invalidate. */
function proxyContext(context: any, frame: FrameState, role: "call" | "result"): any {
	const ctx = Object.create(context);
	Object.defineProperty(ctx, "lastComponent", {
		configurable: true,
		get: () => (role === "call" ? frame.callComp : frame.resultComp),
	});
	return ctx;
}

function isBlank(line: string): boolean {
	return line.replace(/\x1b\[[0-9;]*m/g, "").trim() === "";
}

function trimBlankEdges(lines: string[]): string[] {
	let start = 0;
	let end = lines.length;
	while (start < end && isBlank(lines[start]!)) start++;
	while (end > start && isBlank(lines[end - 1]!)) end--;
	return lines.slice(start, end);
}

function borderToken(frame: FrameState, color: string): string {
	return frame.hasResult && frame.isError ? "error" : color;
}

function fgOpening(theme: Theme, token: string): string {
	try {
		const probe = theme.fg(token, "\u0001");
		const idx = probe.indexOf("\u0001");
		return idx >= 0 ? probe.slice(0, idx) : "";
	} catch {
		return "";
	}
}

/** Recolor the theme's blue toolTitle/accent text inside a tool call to the chosen token. */
function recolorToolContent(lines: string[], theme: Theme, token: string): string[] {
	if (!token || token === "theme") return lines;
	const target = fgOpening(theme, token);
	if (!target) return lines;
	const sources = [fgOpening(theme, "toolTitle"), fgOpening(theme, "accent")].filter(Boolean);
	let out = lines;
	for (const src of sources) {
		out = out.map((line) => (line.includes(src) ? line.split(src).join(target) : line));
	}
	return out;
}

function borderLine(theme: Theme, width: number, left: string, right: string, token: string): string {
	const inner = Math.max(0, width - 2);
	return theme.fg(token, `${left}${"─".repeat(inner)}${right}`);
}

function frameRow(theme: Theme, line: string, width: number, token: string): string {
	const inner = Math.max(1, width - 4);
	const truncated = truncateToWidth(line, inner, "");
	const pad = " ".repeat(Math.max(0, inner - visibleWidth(truncated)));
	return `${theme.fg(token, "│")} ${truncated}${pad} ${theme.fg(token, "│")}`;
}

function makeFrameComponent(
	theme: Theme,
	frame: FrameState,
	getComp: () => Component | undefined,
	position: "call" | "result",
	getColor: () => string,
	getContentColor: () => string,
): Component {
	return {
		render(width: number): string[] {
			const raw: string[] = [];
			const comp = getComp();
			if (comp) {
				try {
					raw.push(...comp.render(Math.max(1, width - 4)));
				} catch {
					// Fall back to the raw layout if a wrapped renderer draws outside its width.
					raw.push(...comp.render(width));
				}
			}
			const body = trimBlankEdges(recolorToolContent(raw, theme, getContentColor()));
			if (width < 12) return body;
			const token = borderToken(frame, getColor());
			const out: string[] = [];
			if (position === "call") {
				if (body.length === 0 && !frame.hasResult) return [];
				out.push(borderLine(theme, width, "╭", "╮", token));
				for (const line of body) out.push(frameRow(theme, line, width, token));
				if (!frame.hasResult) out.push(borderLine(theme, width, "╰", "╯", token));
				return out;
			}
			for (const line of body) out.push(frameRow(theme, line, width, token));
			out.push(borderLine(theme, width, "╰", "╯", token));
			return out;
		},
		invalidate(): void {
			getComp()?.invalidate?.();
		},
	};
}

/**
 * Draw a thin line frame around every tool call and its result, replacing the
 * filled background blocks that Pi paints via the tool*Bg theme colors.
 */
export function installToolFrames(pi: ExtensionAPI, getConfig: () => BeautifulConfig): void {
	pi.registerToolRenderer((_toolName: string, next: () => ToolRenderer | undefined) => {
		const base = next();
		if (!base || !base.renderCall || !base.renderResult) return base;
		const active = () => {
			const config = getConfig();
			return config.enabled && config.toolFrame;
		};

		const baseCall = base.renderCall;
		const baseResult = base.renderResult;

		return {
			renderCall(args: any, theme: Theme, context: any): Component {
				if (!active()) return baseCall(args, theme, context);
				const frame = getFrameState(context.state);
				const comp = baseCall(args, theme, proxyContext(context, frame, "call"));
				frame.callComp = comp;
				return makeFrameComponent(
					theme,
					frame,
					() => frame.callComp,
					"call",
					() => getConfig().toolFrameColor,
					() => getConfig().toolContentColor,
				);
			},
			renderResult(result: any, options: any, theme: Theme, context: any): Component {
				if (!active()) return baseResult(result, options, theme, context);
				const frame = getFrameState(context.state);
				frame.hasResult = true;
				// The renderer context carries the settled error flag; keep it in sync on every result render.
				frame.isError = !!(context?.isError || result?.isError || options?.isError);
				const comp = baseResult(result, options, theme, proxyContext(context, frame, "result"));
				frame.resultComp = comp;
				return makeFrameComponent(
					theme,
					frame,
					() => frame.resultComp,
					"result",
					() => getConfig().toolFrameColor,
					() => getConfig().toolContentColor,
				);
			},
		};
	});
}
