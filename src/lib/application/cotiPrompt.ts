import { positions } from './cotiTarget';
import { kinds } from './cotiModel';

export const version = 'coti-v6';
export const schema = {
	type: 'object',
	additionalProperties: false,
	required: ['kind', 'date', 'from', 'text'],
	properties: {
		product: { type: 'string', enum: ['dBZ', 'V'] },
		elevation: { type: 'number' },
		target: { type: 'string', enum: positions },
		kind: { type: 'string', enum: kinds },
		date: { type: 'string' },
		from: { type: 'string' },
		text: { type: 'string' }
	}
};
