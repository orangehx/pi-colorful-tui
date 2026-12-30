import { UserMessageComponent } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { BeautifulConfig } from "./config.ts";

const PATCH_KEY = Symbol.for("pi-colorful-tui.userFrame.v1");
const CONTEXT_KEY = Symbol.for("pi-colorful-tui.userFrame.context.v1");

type FrameContext = {
	getConfig: () => BeautifulConfig;
	getTheme: () => any;
};

function frameRow(line: string, width: number, color: (text: string) => string): string {
	const inner = Math.max(1, width - 4);
	const truncated = truncateToWidth(line, inner, "");
	const pad = " ".repeat(Math.max(0, inner - visibleWidth(truncated)));
	return `${color("│")} ${truncated}${pad} ${color("│")}`;
}

function topBorder(width: number, label: string, color: (text: string) => string, labelColor: (text: string) => string): string {
	const inner = Math.max(0, width - 2);
	const labelWidth = visibleWidth(label);
	const labelPart = `─ ${label} `;
	if (inner <= labelWidth + 3) return color(`╭${"─".repeat(inner)}╮`);
	const fill = Math.max(0, inner - 1 - visibleWidth(labelPart));
	return color("╭─ ") + labelColor(label) + color(` ${"─".repeat(fill)}╮`);
}

function wrapUserLines(rawLines: string[], width: number, label: string, theme: any): string[] {
	if (width < 12 || rawLines.length === 0) return rawLines;
	const border = (s: string) => theme.fg("borderAccent", s);
	const labelColor = (s: string) => theme.fg("accent", theme.bold ? theme.bold(s) : s);

	let lines = [...rawLines];
	let prefix = "";
	let suffix = "";
	const prefixMatch = lines[0]!.match(/^(?:\x1b\]133;[ABC]\x07)+/);
	if (prefixMatch) {
		prefix = prefixMatch[0];
		lines[0] = lines[0]!.slice(prefix.length);
	}
	const lastIdx = lines.length - 1;
	const suffixMatch = lines[lastIdx]!.match(/(?:\x1b\]133;[ABC]\x07)+$/);
	if (suffixMatch) {
		suffix = suffixMatch[0];
		lines[lastIdx] = lines[lastIdx]!.slice(0, lines[lastIdx]!.length - suffix.length);
	}

	const out: string[] = [];
	out.push(prefix + topBorder(width, label, border, labelColor));
	for (const line of lines) out.push(frameRow(line, width, border));
	out.push(border("╰" + "─".repeat(Math.max(0, width - 2)) + "╯") + suffix);
	return out;
}

/** Draw a thin line frame around user messages so they stand out without a filled background. */
export function installUserFrame(getConfig: () => BeautifulConfig, getTheme: () => any): void {
	const g = globalThis as any;
	g[CONTEXT_KEY] = { getConfig, getTheme } satisfies FrameContext;

	const proto = (UserMessageComponent as any)?.prototype;
	if (!proto || typeof proto.render !== "function") return;
	if (proto.render[PATCH_KEY]) return; // already installed (survives /reload)

	const original = proto.render;
	const patched = function (this: any, width: number): string[] {
		const ctx: FrameContext | undefined = (globalThis as any)[CONTEXT_KEY];
		const config = ctx?.getConfig();
		if (!config?.enabled || !config.userFrame) return original.call(this, width);
		const theme = ctx?.getTheme();
		if (!theme || typeof theme.fg !== "function") return original.call(this, width);
		const innerWidth = Math.max(1, width - 4);
		const lines = original.call(this, innerWidth);
		const label = config.settingsLanguage === "zh" ? "你" : "you";
		return wrapUserLines(lines, width, label, theme);
	};
	(patched as any)[PATCH_KEY] = original;
	proto.render = patched;
}
