import http, { IncomingMessage, ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import { AddressInfo } from 'node:net';
import { messagePage, signupPage, STYLE_CSS, successPage } from './pages';
import { SignupInput, normalizeSignupInput, validateSignup } from './signup/SignupValidator';
import { SignupResult } from './signup/SignupService';

const MAX_BODY_BYTES = 8 * 1024;
const CSRF_COOKIE = 'csrf';
const CSRF_MAX_AGE_SECONDS = 2 * 60 * 60;
const CSRF_PATTERN = /^[a-f0-9]{64}$/;

export type WebServerConfig = {
    serverName: string;
    /** Behind HTTPS: mark the cookie Secure and send HSTS. */
    secureCookies: boolean;
    /**
     * Behind a reverse proxy that overwrites X-Forwarded-For (Caddy does by
     * default): read the client address from the last entry.
     */
    trustProxy: boolean;
};

export type WebServerDeps = {
    signupService: { createAccount(input: SignupInput): Promise<SignupResult> };
    /** Every sign-up attempt, valid or not. */
    attemptLimiter: { hit(id: string): Promise<boolean> };
    /** Attempts that passed validation, so roughly accounts created. */
    accountLimiter: { hit(id: string): Promise<boolean> };
    logger: { info(message: string): void; error(message: unknown, ...params: unknown[]): void };
    config: WebServerConfig;
};

class BodyTooLargeError extends Error {}

export default class WebServer {
    private readonly deps: WebServerDeps;
    private readonly server: http.Server;

    constructor(deps: WebServerDeps) {
        this.deps = deps;
        this.server = http.createServer((req, res) => {
            this.handle(req, res).catch((error) => {
                this.deps.logger.error('[WEB] request failed', error);
                if (!res.headersSent) {
                    this.html(
                        res,
                        500,
                        messagePage({ ...this.names(), title: 'خطأ', message: 'حدث خطأ، حاول لاحقًا.' }),
                    );
                } else {
                    res.end();
                }
            });
        });
        this.server.headersTimeout = 10_000;
        this.server.requestTimeout = 15_000;
    }

    listen(port: number, host = '0.0.0.0'): Promise<number> {
        return new Promise((resolve) => {
            this.server.listen(port, host, () => resolve((this.server.address() as AddressInfo).port));
        });
    }

    close(): Promise<void> {
        return new Promise((resolve, reject) => this.server.close((error) => (error ? reject(error) : resolve())));
    }

    private names() {
        return { serverName: this.deps.config.serverName };
    }

    private async handle(req: IncomingMessage, res: ServerResponse) {
        const path = (req.url ?? '/').split('?')[0];

        if (path === '/healthz') {
            res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end('ok');
            return;
        }

        if (path === '/style.css') {
            res.writeHead(200, {
                'Content-Type': 'text/css; charset=utf-8',
                'Cache-Control': 'public, max-age=3600',
                'X-Content-Type-Options': 'nosniff',
            });
            res.end(STYLE_CSS);
            return;
        }

        if (path !== '/') {
            this.html(
                res,
                404,
                messagePage({ ...this.names(), title: 'غير موجود', message: 'هذه الصفحة غير موجودة.' }),
            );
            return;
        }

        if (req.method === 'GET' || req.method === 'HEAD') {
            const token = this.readCsrfCookie(req) ?? this.newToken();
            this.html(res, 200, signupPage({ ...this.names(), csrfToken: token }), token);
            return;
        }

        if (req.method === 'POST') {
            await this.handleSignup(req, res);
            return;
        }

        res.setHeader('Allow', 'GET, HEAD, POST');
        this.html(res, 405, messagePage({ ...this.names(), title: 'غير مسموح', message: 'طريقة الطلب غير مدعومة.' }));
    }

    private async handleSignup(req: IncomingMessage, res: ServerResponse) {
        const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
        if (contentType !== 'application/x-www-form-urlencoded') {
            this.html(
                res,
                415,
                messagePage({ ...this.names(), title: 'طلب غير صالح', message: 'نوع الطلب غير مدعوم.' }),
            );
            return;
        }

        let rawBody: string;
        try {
            rawBody = await this.readBody(req);
        } catch (error) {
            if (error instanceof BodyTooLargeError) {
                // The rest of the body is never read, so the connection cannot be reused.
                res.setHeader('Connection', 'close');
                res.once('finish', () => req.destroy());
                this.html(
                    res,
                    413,
                    messagePage({ ...this.names(), title: 'طلب غير صالح', message: 'الطلب أكبر من المسموح.' }),
                );
                return;
            }
            throw error;
        }

        const form = Object.fromEntries(new URLSearchParams(rawBody));
        const cookieToken = this.readCsrfCookie(req);

        if (!cookieToken || typeof form.csrf !== 'string' || !this.sameToken(cookieToken, form.csrf)) {
            const token = this.newToken();
            this.html(
                res,
                403,
                signupPage({
                    ...this.names(),
                    csrfToken: token,
                    formError: 'انتهت صلاحية النموذج. أعد إدخال بياناتك وأرسله مرة أخرى.',
                }),
                token,
            );
            return;
        }

        const ip = this.clientIp(req);

        if (!(await this.deps.attemptLimiter.hit(ip))) {
            this.html(
                res,
                429,
                messagePage({
                    ...this.names(),
                    title: 'محاولات كثيرة',
                    message: 'محاولات كثيرة من جهازك. انتظر قليلًا ثم حاول.',
                }),
            );
            return;
        }

        const input = normalizeSignupInput(form);
        const values = { username: input.username, email: input.email };

        // Bots fill every field, including the one people cannot see.
        if (typeof form.website === 'string' && form.website !== '') {
            this.html(
                res,
                400,
                signupPage({ ...this.names(), csrfToken: cookieToken, values, formError: 'تعذّر إنشاء الحساب.' }),
            );
            return;
        }

        const errors = validateSignup(input);
        if (Object.keys(errors).length > 0) {
            this.html(res, 400, signupPage({ ...this.names(), csrfToken: cookieToken, values, errors }));
            return;
        }

        if (!(await this.deps.accountLimiter.hit(ip))) {
            this.html(
                res,
                429,
                messagePage({
                    ...this.names(),
                    title: 'حد الحسابات',
                    message: 'أُنشئ عدد كبير من الحسابات من جهازك اليوم. حاول غدًا.',
                }),
            );
            return;
        }

        const result = await this.deps.signupService.createAccount(input);

        if (!result.ok) {
            this.html(
                res,
                409,
                signupPage({
                    ...this.names(),
                    csrfToken: cookieToken,
                    values,
                    errors: { username: 'اسم الحساب مستخدم، اختر اسمًا آخر.' },
                }),
            );
            return;
        }

        this.deps.logger.info(`[WEB] account created: ${input.username} (id ${result.accountId}) from ${ip}`);
        // A fresh token, so the success page cannot be replayed as a second sign-up.
        const token = this.newToken();
        this.html(res, 200, successPage({ ...this.names(), username: input.username }), token);
    }

    private html(res: ServerResponse, status: number, body: string, csrfToken?: string) {
        const headers: Record<string, string> = {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Security-Policy':
                "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'no-referrer',
        };
        if (this.deps.config.secureCookies) {
            headers['Strict-Transport-Security'] = 'max-age=31536000';
        }
        if (csrfToken) {
            headers['Set-Cookie'] = [
                `${CSRF_COOKIE}=${csrfToken}`,
                'Path=/',
                'HttpOnly',
                'SameSite=Strict',
                `Max-Age=${CSRF_MAX_AGE_SECONDS}`,
                ...(this.deps.config.secureCookies ? ['Secure'] : []),
            ].join('; ');
        }
        res.writeHead(status, headers);
        res.end(body);
    }

    private readBody(req: IncomingMessage): Promise<string> {
        return new Promise((resolve, reject) => {
            const chunks: Buffer[] = [];
            let size = 0;
            const onData = (chunk: Buffer) => {
                size += chunk.length;
                if (size > MAX_BODY_BYTES) {
                    // Stop reading; the caller answers 413 and then closes the socket.
                    req.off('data', onData);
                    req.pause();
                    reject(new BodyTooLargeError());
                    return;
                }
                chunks.push(chunk);
            };
            req.on('data', onData);
            req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
            req.on('error', reject);
        });
    }

    private readCsrfCookie(req: IncomingMessage): string | null {
        const header = req.headers.cookie ?? '';
        for (const part of header.split(';')) {
            const [name, ...rest] = part.trim().split('=');
            if (name === CSRF_COOKIE) {
                const value = rest.join('=');
                return CSRF_PATTERN.test(value) ? value : null;
            }
        }
        return null;
    }

    private newToken(): string {
        return crypto.randomBytes(32).toString('hex');
    }

    private sameToken(a: string, b: string): boolean {
        const left = Buffer.from(a);
        const right = Buffer.from(b);
        return left.length === right.length && crypto.timingSafeEqual(left, right);
    }

    private clientIp(req: IncomingMessage): string {
        if (this.deps.config.trustProxy) {
            const forwarded = req.headers['x-forwarded-for'];
            const value = Array.isArray(forwarded) ? forwarded[forwarded.length - 1] : forwarded;
            const last = value?.split(',').pop()?.trim();
            if (last) return last;
        }
        return req.socket.remoteAddress ?? 'unknown';
    }
}
