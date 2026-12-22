// Static preview only. Never forward arbitrary paths, cookies or authorization headers.
const http = require('node:http');
const { createHmac, randomBytes } = require('node:crypto');
const host = process.env.COTI_PREVIEW_HOST;
if (!/^[a-z0-9-]+\.trycloudflare\.com$/.test(host || '') || !process.argv[2])
	throw Error('preview configuration');
const serve = require('../node_modules/.pnpm/node_modules/sirv')(process.argv[2], {
	gzip: true,
	etag: true
});
const local = '127.0.0.1:59431';
const key = randomBytes(32);
let minute = 0,
	writes = 0;
http
	.createServer(async (req, res) => {
		const deny = (code = 403) => res.writeHead(code).end();
		if (req.headers.host !== host) return deny();
		const feedback = req.url === '/api/coti/feedback';
		if (!feedback && req.url !== '/api/coti') {
			if (!['GET', 'HEAD'].includes(req.method) || /^\/(api|coti-review|\.)/.test(req.url))
				return deny();
			return serve(req, res, () => deny(404));
		}
		if (
			req.method !== 'POST' ||
			req.headers.origin !== 'https://' + host ||
			req.headers['content-type'] !== 'application/json'
		)
			return deny();
		let body = '';
		try {
			req.setEncoding('utf8');
			for await (const chunk of req) {
				body += chunk;
				if (body.length > 4096) return deny(413);
			}
			if (feedback) {
				const now = Math.floor(Date.now() / 60000);
				if (minute !== now) {
					minute = now;
					writes = 0;
				}
				if (++writes > 120) return deny(429);
				const event = JSON.parse(body);
				if (typeof event.session !== 'string' || !/^[-a-f0-9]{36}$/.test(event.session))
					return deny(400);
				// A public client cannot address an existing local session.
				event.session = createHmac('sha256', key).update(event.session).digest('hex').slice(0, 36);
				body = JSON.stringify(event);
			}
		} catch {
			return deny(400);
		}
		const proxy = http.request(
			{
				hostname: '127.0.0.1',
				port: 59431,
				path: feedback ? '/api/coti/local-history' : '/api/coti',
				method: 'POST',
				headers: { host: local, origin: 'http://' + local, 'content-type': 'application/json' }
			},
			(r) => {
				res.writeHead(r.statusCode, {
					'content-type': 'application/json',
					'cache-control': 'no-store',
					...(r.headers['x-coti-model'] ? { 'x-coti-model': r.headers['x-coti-model'] } : {})
				});
				if (feedback) {
					r.resume();
					res.end();
				} else r.pipe(res);
			}
		);
		proxy.on('error', () => (res.headersSent ? res.end() : deny(502)));
		proxy.end(body);
	})
	.listen(59432, '127.0.0.1');
