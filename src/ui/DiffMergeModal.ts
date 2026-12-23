import { App, Modal } from 'obsidian';
import {
	applyPreset,
	buildLineDiff,
	buildMergedText,
	countChanges,
	type DiffSegment,
	type DiffSelectionPreset,
} from '../sync/lineDiff';

interface DiffMergeModalOptions {
	filePath: string;
	localText: string;
	remoteText: string;
	localLabel: string;
	remoteLabel: string;
}

type ChangeSegment = Extract<DiffSegment, { type: 'change' }>;

// Unchanged runs longer than 2 * CONTEXT_LINES are collapsed around the changes.
const CONTEXT_LINES = 3;

/**
 * Line-by-line diff between two versions of a text file. The user ticks the lines
 * that go into the final file; the modal resolves with the merged text or null.
 */
export class DiffMergeModal extends Modal {
	private readonly segments: DiffSegment[];
	private resolveResult: (merged: string | null) => void;
	private settled = false;
	private readonly expandedRuns = new Set<number>();
	private summaryEl: HTMLElement | null = null;
	private listEl: HTMLElement | null = null;

	constructor(
		app: App,
		private readonly options: DiffMergeModalOptions,
		resolveResult: (merged: string | null) => void
	) {
		super(app);
		this.resolveResult = resolveResult;
		this.segments = buildLineDiff(options.localText, options.remoteText);
	}

	static merge(app: App, options: DiffMergeModalOptions): Promise<string | null> {
		return new Promise(resolve => {
			new DiffMergeModal(app, options, resolve).open();
		});
	}

	onOpen(): void {
		this.modalEl.addClass('gdrive-sync-diff-modal');
		this.titleEl.setText('Compare and merge');
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
		this.settle(null);
	}

	private settle(value: string | null): void {
		if (this.settled) {
			return;
		}
		this.settled = true;
		this.resolveResult(value);
	}

	private get changes(): ChangeSegment[] {
		return this.segments.filter((segment): segment is ChangeSegment => segment.type === 'change');
	}

	private render(): void {
		const { filePath, localLabel, remoteLabel } = this.options;
		this.contentEl.empty();

		this.contentEl.createEl('p', { text: filePath, cls: 'gdrive-sync-conflict-meta' });

		const changes = this.changes;
		if (changes.length === 0) {
			this.contentEl.createEl('p', { text: 'The two versions have identical text.' });
		} else {
			const legend = this.contentEl.createDiv({ cls: 'gdrive-sync-diff-legend' });
			legend.createSpan({ text: `− ${localLabel}`, cls: 'gdrive-sync-diff-tag gdrive-sync-diff-tag-local' });
			legend.createSpan({ text: `+ ${remoteLabel}`, cls: 'gdrive-sync-diff-tag gdrive-sync-diff-tag-remote' });
			legend.createSpan({
				text: 'Tick the lines that should end up in the merged file.',
				cls: 'gdrive-sync-conflict-meta',
			});

			const bulk = this.contentEl.createDiv({ cls: 'gdrive-sync-button-row gdrive-sync-diff-bulk' });
			this.addPresetButton(bulk, 'All local', 'local');
			this.addPresetButton(bulk, 'All remote', 'remote');
			this.addPresetButton(bulk, 'Keep both', 'both');
		}

		this.listEl = this.contentEl.createDiv({ cls: 'gdrive-sync-diff-list' });
		this.renderSegments();

		this.summaryEl = this.contentEl.createDiv({ cls: 'gdrive-sync-conflict-meta gdrive-sync-diff-summary' });
		this.updateSummary();

		const buttonRow = this.contentEl.createDiv({ cls: 'gdrive-sync-button-row' });
		const cancelButton = buttonRow.createEl('button', { text: 'Cancel' });
		cancelButton.addEventListener('click', () => {
			this.close();
		});
		const applyButton = buttonRow.createEl('button', { text: 'Use merged result' });
		applyButton.addClass('mod-cta');
		applyButton.addEventListener('click', () => {
			this.settle(buildMergedText(this.segments));
			this.close();
		});
	}

	private addPresetButton(container: HTMLElement, text: string, preset: DiffSelectionPreset): void {
		const button = container.createEl('button', { text });
		button.addEventListener('click', () => {
			for (const change of this.changes) {
				applyPreset(change, preset);
			}
			this.renderSegments();
			this.updateSummary();
		});
	}

	private renderSegments(): void {
		const list = this.listEl;
		if (!list) {
			return;
		}
		list.empty();

		let changeNumber = 0;
		for (const [index, segment] of this.segments.entries()) {
			if (segment.type === 'equal') {
				this.renderEqualRun(list, segment.lines, index, index === 0, index === this.segments.length - 1);
				continue;
			}
			changeNumber += 1;
			this.renderChange(list, segment, changeNumber);
		}
	}

	private renderEqualRun(list: HTMLElement, lines: string[], index: number, isFirst: boolean, isLast: boolean): void {
		const collapsible = lines.length > CONTEXT_LINES * 2 && !this.expandedRuns.has(index);
		if (!collapsible) {
			for (const line of lines) {
				this.renderContextLine(list, line);
			}
			return;
		}

		const head = isFirst ? [] : lines.slice(0, CONTEXT_LINES);
		const tail = isLast ? [] : lines.slice(lines.length - CONTEXT_LINES);
		for (const line of head) {
			this.renderContextLine(list, line);
		}
		const hiddenCount = lines.length - head.length - tail.length;
		const expander = list.createDiv({
			text: `… ${hiddenCount} unchanged ${hiddenCount === 1 ? 'line' : 'lines'} (select to show)`,
			cls: 'gdrive-sync-diff-collapsed',
		});
		expander.addEventListener('click', () => {
			this.expandedRuns.add(index);
			this.renderSegments();
		});
		for (const line of tail) {
			this.renderContextLine(list, line);
		}
	}

	private renderContextLine(list: HTMLElement, text: string): void {
		const row = list.createDiv({ cls: 'gdrive-sync-diff-row' });
		row.createSpan({ cls: 'gdrive-sync-diff-gutter' });
		row.createSpan({ text: text.length > 0 ? text : ' ', cls: 'gdrive-sync-diff-text' });
	}

	private renderChange(list: HTMLElement, change: ChangeSegment, number: number): void {
		const block = list.createDiv({ cls: 'gdrive-sync-diff-change' });
		const header = block.createDiv({ cls: 'gdrive-sync-diff-change-header' });
		header.createSpan({ text: `Change ${number}` });
		const actions = header.createSpan({ cls: 'gdrive-sync-diff-change-actions' });
		for (const [label, preset] of [['Local', 'local'], ['Remote', 'remote'], ['Both', 'both']] as const) {
			const button = actions.createEl('button', { text: label });
			button.addEventListener('click', () => {
				applyPreset(change, preset);
				this.renderSegments();
				this.updateSummary();
			});
		}

		for (const line of change.localLines) {
			this.renderChangeLine(block, line, '−', 'gdrive-sync-conflict-local-change');
		}
		for (const line of change.remoteLines) {
			this.renderChangeLine(block, line, '+', 'gdrive-sync-conflict-remote-change');
		}
	}

	private renderChangeLine(
		block: HTMLElement,
		line: { text: string; keep: boolean },
		sign: string,
		cls: string
	): void {
		const row = block.createEl('label', { cls: `gdrive-sync-diff-row ${cls}` });
		const checkbox = row.createEl('input', { type: 'checkbox' });
		checkbox.checked = line.keep;
		checkbox.addEventListener('change', () => {
			line.keep = checkbox.checked;
			row.toggleClass('is-dropped', !line.keep);
			this.updateSummary();
		});
		row.toggleClass('is-dropped', !line.keep);
		row.createSpan({ text: sign, cls: 'gdrive-sync-diff-gutter' });
		row.createSpan({ text: line.text.length > 0 ? line.text : ' ', cls: 'gdrive-sync-diff-text' });
	}

	private updateSummary(): void {
		if (!this.summaryEl) {
			return;
		}
		let kept = 0;
		let total = 0;
		for (const change of this.changes) {
			for (const line of [...change.localLines, ...change.remoteLines]) {
				total += 1;
				if (line.keep) kept += 1;
			}
		}
		this.summaryEl.setText(
			`${countChanges(this.segments)} changes • ${kept} of ${total} differing lines will be kept.`
		);
	}
}
