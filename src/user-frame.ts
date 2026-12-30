import { UserMessageComponent } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { BeautifulConfig } from "./config.ts";

const PATCH_KEY = Symbol.for("pi-colorful-tui.userFrame.original.v1");
const LEGACY_PATCH_KEY = Symbol.for("pi-colorful-tui.userFrame.v1");
const PATCH_VERSION_KEY = Symbol.for("pi-colorful-tui.userFrame.version.v1");
const CONTEXT_KEY = Symbol.for("pi-colorful-tui.userFrame.context.v1");
const PATCH_VERSION = 3;

type FrameContext = {
	getConfig: () => BeautifulConfig;
	getTheme: () => any;
	render: (component: any, original: (width: number) => string[], width: number) => string[];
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
	// "╭" + "─ " + label + " " + fill + "╮" must total exactly `width` columns.
	if (inner < labelWidth + 4) return color(`╭${"─".repeat(inner)}╮`);
	const fill = width - 5 - labelWidth;
	return color("╭─ ") + labelColor(label) + color(` ${"─".repeat(fill)}╮`);
}

function wrapUserLines(rawLines: string[], width: number, label: string, theme: any, colorToken: string): string[] {
	if (width < 14 || rawLines.length === 0) return rawLines;
	// Tool calls sit inside pi's Box with outputPad=1 on both sides, so inset the user frame
	// by the same single column to keep both frame widths identical.
	const frameWidth = Math.max(1, width - 2);
	const border = (s: string) => theme.fg(colorToken, s);
	const labelColor = (s: string) => theme.fg(colorToken, theme.bold ? theme.bold(s) : s);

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
	out.push(prefix + " " + topBorder(frameWidth, label, border, labelColor));
	for (const line of lines) out.push(" " + frameRow(line, frameWidth, border));
	out.push(" " + border("╰" + "─".repeat(Math.max(0, frameWidth - 2)) + "╯") + suffix);
	return out;
}

/** Draw a thin line frame around user messages so they stand out without a filled background. */
export function installUserFrame(getConfig: () => BeautifulConfig, getTheme: () => any): void {
	const g = globalThis as any;
	const context: FrameContext = {
		getConfig,
		getTheme,
		render(component, original, width) {
			const config = getConfig();
			if (!config?.enabled || !config.userFrame) return original.call(component, width);
			const theme = getTheme();
			if (!theme || typeof theme.fg !== "function") return original.call(component, width);
			// Match the tool frame inset (1 column each side), then 1 space + border + space inside.
			const innerWidth = Math.max(1, width - 6);
			const lines = original.call(component, innerWidth);
			const label = config.settingsLanguage === "zh" ? "你" : "you";
			return wrapUserLines(lines, width, label, theme, config.userFrameColor ?? "borderAccent");
		},
	};
	g[CONTEXT_KEY] = context;

	const proto = (UserMessageComponent as any)?.prototype;
	if (!proto || typeof proto.render !== "function") return;

	// Already on the current patch version? Keep the prototype, but the implementation above is
	// looked up globally on every render so /reload picks up new code without stacking wrappers.
	if (proto.render[PATCH_VERSION_KEY] === PATCH_VERSION) return;

	// Unwrap every previous generation of our own patch, so reloads never stack frames.
	let trueOriginal = proto.render;
	const seen = new Set<Function>();
	while (
		trueOriginal &&
		(trueOriginal[PATCH_KEY] || trueOriginal[LEGACY_PATCH_KEY]) &&
		!seen.has(trueOriginal)
	) {
		seen.add(trueOriginal);
		trueOriginal = trueOriginal[PATCH_KEY] ?? trueOriginal[LEGACY_PATCH_KEY];
	}
	const patched = function (this: any, width: number): string[] {
		const ctx: FrameContext | undefined = (globalThis as any)[CONTEXT_KEY];
		if (ctx) return ctx.render(this, trueOriginal, width);
		return trueOriginal.call(this, width);
	};
	(patched as any)[PATCH_KEY] = trueOriginal;
	(patched as any)[PATCH_VERSION_KEY] = PATCH_VERSION;
	proto.render = patched;
}
