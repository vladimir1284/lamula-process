import { corpus, type Sample } from './cotiCorpus';
import type { PpiBlock } from '../src/lib/application/cotiModel';

// Weighted token overlap. Normalize variable values but keep time and date cues.
function tokens(message: string) {
	const words =
		message
			.toLowerCase()
			.normalize('NFD')
			.replace(/\p{M}/gu, '')
			.replace(/\d{4}-\d\d-\d\d/g, ' fecha ')
			.replace(/\d{1,2}(:\d\d\s*(am|pm)?|\s*(am|pm)\b)/g, ' hora ')
			.replace(/\d+([.,]\d+)?°/g, ' angulo ')
			.replace(/\b(coti|de|del|el|la|las|los|por|favor|un|una|a|que)\b/g, ' ')
			.match(/[a-z0-9]+/g) ?? [];
	return new Set(words);
}
const index = corpus
	.filter((row) => row.split === 'prompt')
	.map((row) => ({ row, terms: tokens(row.input.message) }));
const frequency = new Map<string, number>();
for (const { terms } of index)
	for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
function weight(term: string) {
	return Math.log(1 + index.length / (frequency.get(term) ?? 1));
}
function size(terms: Set<string>) {
	return [...terms].reduce((sum, t) => sum + weight(t), 0);
}
const weighted = index.map((item) => ({
	...item,
	total: size(item.terms),
	signature: [...item.terms].join(' ') + Boolean(item.row.input.pendingDate)
}));
export function retrieve(message: string, pendingDate: string, block?: PpiBlock) {
	const query = tokens(message);
	const total = size(query);
	const ranked = weighted
		.filter(({ row }) => !!row.input.block === !!block)
		.map(({ row, terms, signature, total: rowSize }) => {
			let overlap = 0;
			for (const term of terms) if (query.has(term)) overlap += weight(term);
			const score =
				(2 * overlap) / (total + rowSize || 1) +
				(!!pendingDate === !!row.input.pendingDate ? 0.15 : 0);
			return { row, score, signature, overlap };
		})
		.sort((a, b) => b.score - a.score);
	const found: Sample[] = [];
	const seen = new Set<string>();
	// With little vocabulary in common, prefer varied examples to six near-identical downloads.
	const fallbackCategories = new Set<string>();
	for (const { row, signature, overlap } of ranked) {
		if (!block && !overlap) {
			if (fallbackCategories.has(row.category)) continue;
			fallbackCategories.add(row.category);
		}
		if (seen.has(signature)) continue;
		seen.add(signature);
		found.push(row);
		if (found.length === 6) break;
	}
	return found;
}
export function demonstrate(row: Sample) {
	return { entrada: row.input, salida: { date: '', from: '', text: '', ...row.expected } };
}
