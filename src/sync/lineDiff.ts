import DiffMatchPatch from 'diff-match-patch';

/** A line that exists on only one side of a change, with the user's merge choice. */
export interface DiffLine {
	text: string;
	keep: boolean;
}

export type DiffSegment =
	| { type: 'equal'; lines: string[] }
	| { type: 'change'; localLines: DiffLine[]; remoteLines: DiffLine[] };

const DIFF_DELETE = -1;
const DIFF_EQUAL = 0;
const DIFF_INSERT = 1;

function splitDiffText(text: string): string[] {
	if (!text) {
		return [];
	}
	const lines = text.split('\n');
	// Every line handed to the differ is newline-terminated, so the last piece is empty.
	if (lines[lines.length - 1] === '') {
		lines.pop();
	}
	return lines;
}

/**
 * Line-level diff between the local and remote text.
 * Local-only lines default to "keep", remote-only lines to "drop" (= keep local).
 */
export function buildLineDiff(localText: string, remoteText: string): DiffSegment[] {
	const dmp = new DiffMatchPatch();
	const local = `${localText}\n`;
	const remote = `${remoteText}\n`;
	const encoded = dmp.diff_linesToChars_(local, remote);
	const diffs = dmp.diff_main(encoded.chars1, encoded.chars2, false);
	dmp.diff_charsToLines_(diffs, encoded.lineArray);

	const segments: DiffSegment[] = [];
	let pending: Extract<DiffSegment, { type: 'change' }> | null = null;

	const flush = (): void => {
		if (pending) {
			segments.push(pending);
			pending = null;
		}
	};

	for (const [operation, text] of diffs) {
		const lines = splitDiffText(text);
		if (lines.length === 0) {
			continue;
		}
		if (operation === DIFF_EQUAL) {
			flush();
			const previous = segments[segments.length - 1];
			if (previous && previous.type === 'equal') {
				previous.lines.push(...lines);
			} else {
				segments.push({ type: 'equal', lines });
			}
			continue;
		}

		pending ??= { type: 'change', localLines: [], remoteLines: [] };
		if (operation === DIFF_DELETE) {
			pending.localLines.push(...lines.map(line => ({ text: line, keep: true })));
		} else if (operation === DIFF_INSERT) {
			pending.remoteLines.push(...lines.map(line => ({ text: line, keep: false })));
		}
	}
	flush();

	return segments;
}

export function countChanges(segments: DiffSegment[]): number {
	return segments.filter(segment => segment.type === 'change').length;
}

/** Joins equal lines and the lines the user chose to keep (local before remote in each change). */
export function buildMergedText(segments: DiffSegment[]): string {
	const lines: string[] = [];
	for (const segment of segments) {
		if (segment.type === 'equal') {
			lines.push(...segment.lines);
			continue;
		}
		for (const line of segment.localLines) {
			if (line.keep) lines.push(line.text);
		}
		for (const line of segment.remoteLines) {
			if (line.keep) lines.push(line.text);
		}
	}
	return lines.join('\n');
}

export type DiffSelectionPreset = 'local' | 'remote' | 'both';

export function applyPreset(segment: Extract<DiffSegment, { type: 'change' }>, preset: DiffSelectionPreset): void {
	for (const line of segment.localLines) {
		line.keep = preset !== 'remote';
	}
	for (const line of segment.remoteLines) {
		line.keep = preset !== 'local';
	}
}
