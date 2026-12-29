import {
	CustomEditor,
	type ExtensionAPI,
	type ExtensionContext,
	type KeybindingsManager,
	type Theme,
} from "@earendil-works/pi-coding-agent";
import type { EditorTheme, TUI } from "@earendil-works/pi-tui";
import { CURSOR_MARKER, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { BeautifulConfig } from "./config.ts";
import {
	getStyle,
	getThinkingPaint,
	type BeautifulThinkingLevel,
	type StyleDef,
} from "./styles.ts";
import { findBottomBorderIndex, isEditorBorderLine } from "./utils.ts";

function fillLine(content: string, width: number): string {
	const truncated = truncateToWidth(content, Math.max(0, width), "");
	const pad = " ".repeat(Math.max(0, width - visibleWidth(truncated)));
	return `${truncated}${pad}`;
}

const CURSOR_SHAPE_CODES: Record<string, number> = {
	bar: 6,
	underline: 4,
	block: 2,
};

// pi-tui fake cursor markers (not exported from the package index except via renderFakeCursor).
const FAKE_CURSOR_START = "\x1b_pi:fc\x07";
const FAKE_CURSOR_END = "\x1b_pi:/fc\x07";
const BOX_CURSOR_RE = /(\x1b_pi:c\x07)?\x1b_pi:fc\x07([\s\S]*?)(?:\x1b_pi:\/fc\x07|$)/g;
const ENCLOSING_SQUARE = "\u20DE";

export class BeautifulEditor extends CustomEditor {
	private readonly fullTheme: Theme;
	private readonly getStyle: () => StyleDef;
	private readonly getThinkingLevel: () => BeautifulThinkingLevel;
	private readonly tui: TUI;
	private readonly getCursor: () => string;
	private appliedCursor: string | undefined;

	constructor(
		tui: TUI,
		editorTheme: EditorTheme,
		keybindings: KeybindingsManager,
		fullTheme: Theme,
		getStyleDef: () => StyleDef,
		getThinkingLevel: () => BeautifulThinkingLevel,
		getCursor: () => string = () => "bar",
	) {
		super(tui, editorTheme, keybindings, { paddingX: 0 });
		this.fullTheme = fullTheme;
		this.getStyle = getStyleDef;
		this.getThinkingLevel = getThinkingLevel;
		this.tui = tui;
		this.getCursor = getCursor;
		this.applyCursorShape();
	}

	/** Use the terminal's native cursor so bar/underline/hollow shapes do not paint over text. */
	private applyCursorShape(): void {
		const cursor = this.getCursor();
		if (cursor === this.appliedCursor) return;
		this.appliedCursor = cursor;
		if (cursor === "box") {
			// DECSCUSR has no hollow-block code (vte only maps 0-6), so draw this one ourselves:
			// keep the text and overlay a combining enclosing square in the cursor color.
			this.tui.setShowHardwareCursor(false);
			return;
		}
		this.tui.setShowHardwareCursor(true);
		const terminal = (this.tui as unknown as { terminal?: { write?: (data: string) => void } }).terminal;
		const code = CURSOR_SHAPE_CODES[cursor] ?? CURSOR_SHAPE_CODES.bar!;
		const sequence = `\x1b[${code} q`;
		if (terminal?.write) terminal.write(sequence);
		else process.stdout.write(sequence);
	}

	override setPaddingX(_padding: number): void {
		super.setPaddingX(0);
	}

	private borderPaint(style: StyleDef): (s: string) => string {
		// Pi treats a leading ! as bash mode. Keep its dedicated semantic color.
		if (this.getText().trimStart().startsWith("!")) return (text) => this.borderColor(text);
		return getThinkingPaint(this.fullTheme, style, this.getThinkingLevel());
	}

	render(width: number): string[] {
		this.applyCursorShape();
		if (width < 4) return super.render(width);

		const style = this.getStyle();
		const borderPaint = this.borderPaint(style);
		const rail = borderPaint(style.frame.rail);
		const innerWidth = Math.max(0, width - 4);
		let baseLines = super.render(innerWidth);
		if (this.getCursor() === "box") {
			const box = this.fullTheme.fg("accent", ENCLOSING_SQUARE);
			baseLines = baseLines.map((line) =>
				line.includes(FAKE_CURSOR_START)
					? line.replace(BOX_CURSOR_RE, (_m, marker: string | undefined, grapheme: string) => `${marker ?? CURSOR_MARKER}${grapheme ?? ""}${box}`)
					: line,
			);
		}
		const bottomIdx = findBottomBorderIndex(baseLines);

		const result: string[] = [];
		const TOP = style.frame.edTL;
		const TR = style.frame.edTR;
		const BL = style.frame.edBL;
		const BR = style.frame.edBR;
		const HR = style.frame.hr;

		result.push(
			borderPaint(truncateToWidth(`${TOP}${HR.repeat(Math.max(0, width - 2))}${TR}`, width, "")),
		);

		for (let i = 1; i < bottomIdx; i++) {
			const line = baseLines[i] ?? "";
			if (isEditorBorderLine(line)) {
				result.push(`${rail} ${fillLine("", innerWidth)} ${rail}`);
			} else {
				result.push(`${rail} ${fillLine(line, innerWidth)} ${rail}`);
			}
		}

		result.push(
			borderPaint(truncateToWidth(`${BL}${HR.repeat(Math.max(0, width - 2))}${BR}`, width, "")),
		);

		for (let i = bottomIdx + 1; i < baseLines.length; i++) {
			result.push(baseLines[i]!);
		}

		return result.map((line) => truncateToWidth(line, width, ""));
	}
}

export function installEditor(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	getConfig: () => BeautifulConfig,
): () => void {
	ctx.ui.setEditorComponent((tui, editorTheme, keybindings) =>
		new BeautifulEditor(
			tui,
			editorTheme,
			keybindings,
			ctx.ui.theme,
			() => getStyle(getConfig().style),
			() => pi.getThinkingLevel(),
			() => getConfig().editorCursor,
		),
	);
	return () => {
		ctx.ui.setEditorComponent(undefined);
	};
}