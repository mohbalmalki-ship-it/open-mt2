import { expect } from 'chai';
import sinon from 'sinon';
import WebServer, { WebServerDeps } from '@/web/WebServer';

describe('WebServer', () => {
    let server: WebServer;
    let base: string;
    let deps: WebServerDeps & {
        signupService: { createAccount: sinon.SinonStub };
        attemptLimiter: { hit: sinon.SinonStub };
        accountLimiter: { hit: sinon.SinonStub };
    };

    const validForm = {
        username: 'player01',
        email: 'player@example.com',
        password: 'goodpass1',
        passwordConfirm: 'goodpass1',
        deleteCode: '1234567',
        website: '',
    };

    async function start(config: Partial<WebServerDeps['config']> = {}) {
        deps = {
            signupService: { createAccount: sinon.stub().resolves({ ok: true, accountId: 7 }) },
            attemptLimiter: { hit: sinon.stub().resolves(true) },
            accountLimiter: { hit: sinon.stub().resolves(true) },
            logger: { info: sinon.stub(), error: sinon.stub() },
            config: { serverName: 'Test <Server>', secureCookies: false, trustProxy: false, ...config },
        } as any;
        server = new WebServer(deps);
        const port = await server.listen(0, '127.0.0.1');
        base = `http://127.0.0.1:${port}`;
    }

    /** GET the form and return the CSRF token from the cookie and the page. */
    async function getToken(): Promise<string> {
        const res = await fetch(`${base}/`);
        const cookie = res.headers.get('set-cookie') ?? '';
        const token = /csrf=([a-f0-9]{64})/.exec(cookie)?.[1];
        expect(token, 'the form sets a CSRF cookie').to.be.a('string');
        expect(await res.text()).to.include(`value="${token}"`);
        return token as string;
    }

    async function post(form: Record<string, string>, { cookieToken, headers = {} } = {} as any) {
        return fetch(`${base}/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                ...(cookieToken ? { Cookie: `csrf=${cookieToken}` } : {}),
                ...headers,
            },
            body: new URLSearchParams(form).toString(),
            redirect: 'manual',
        });
    }

    afterEach(async () => {
        sinon.restore();
        await server?.close();
    });

    it('serves the form with strict security headers and escapes the server name', async () => {
        await start();
        const res = await fetch(`${base}/`);
        const body = await res.text();

        expect(res.status).to.equal(200);
        expect(res.headers.get('content-security-policy')).to.include("default-src 'none'");
        expect(res.headers.get('x-frame-options')).to.equal('DENY');
        expect(res.headers.get('set-cookie')).to.include('HttpOnly').and.include('SameSite=Strict');
        expect(res.headers.get('set-cookie')).to.not.include('Secure');
        expect(body).to.include('Test &lt;Server&gt;').and.not.include('Test <Server>');
    });

    it('marks the cookie Secure and sends HSTS behind HTTPS', async () => {
        await start({ secureCookies: true });
        const res = await fetch(`${base}/`);
        expect(res.headers.get('set-cookie')).to.include('Secure');
        expect(res.headers.get('strict-transport-security')).to.include('max-age=');
    });

    it('creates the account for a valid form with a matching CSRF token', async () => {
        await start();
        const token = await getToken();
        const res = await post({ ...validForm, csrf: token }, { cookieToken: token });

        expect(res.status).to.equal(200);
        expect(await res.text()).to.include('player01');
        expect(deps.signupService.createAccount.calledOnce).to.equal(true);
        expect(deps.signupService.createAccount.firstCall.args[0]).to.deep.equal({
            username: 'player01',
            email: 'player@example.com',
            password: 'goodpass1',
            passwordConfirm: 'goodpass1',
            deleteCode: '1234567',
        });
        // A new token, so the same form cannot be replayed with the old one.
        expect(res.headers.get('set-cookie')).to.not.include(token);
    });

    it('refuses a form without a matching CSRF cookie', async () => {
        await start();
        const token = await getToken();

        const missing = await post({ ...validForm, csrf: token });
        const mismatch = await post({ ...validForm, csrf: token }, { cookieToken: 'a'.repeat(64) });

        expect(missing.status).to.equal(403);
        expect(mismatch.status).to.equal(403);
        expect(deps.signupService.createAccount.called).to.equal(false);
    });

    it('shows field errors and keeps the username and email, never the password', async () => {
        await start();
        const token = await getToken();
        const res = await post({ ...validForm, deleteCode: '12', csrf: token }, { cookieToken: token });
        const body = await res.text();

        expect(res.status).to.equal(400);
        expect(body).to.include('رمز الحذف');
        expect(body).to.include('value="player01"').and.include('value="player@example.com"');
        expect(body).to.not.include('goodpass1');
        expect(deps.signupService.createAccount.called).to.equal(false);
    });

    it('refuses a form whose hidden honeypot field is filled', async () => {
        await start();
        const token = await getToken();
        const res = await post({ ...validForm, website: 'http://spam', csrf: token }, { cookieToken: token });

        expect(res.status).to.equal(400);
        expect(deps.signupService.createAccount.called).to.equal(false);
    });

    it('answers a taken username with 409', async () => {
        await start();
        deps.signupService.createAccount.resolves({ ok: false, reason: 'taken' });
        const token = await getToken();
        const res = await post({ ...validForm, csrf: token }, { cookieToken: token });

        expect(res.status).to.equal(409);
        expect(await res.text()).to.include('مستخدم');
    });

    it('stops at the attempt limit before validating', async () => {
        await start();
        deps.attemptLimiter.hit.resolves(false);
        const token = await getToken();
        const res = await post({ ...validForm, csrf: token }, { cookieToken: token });

        expect(res.status).to.equal(429);
        expect(deps.signupService.createAccount.called).to.equal(false);
    });

    it('stops at the account limit before creating', async () => {
        await start();
        deps.accountLimiter.hit.resolves(false);
        const token = await getToken();
        const res = await post({ ...validForm, csrf: token }, { cookieToken: token });

        expect(res.status).to.equal(429);
        expect(deps.signupService.createAccount.called).to.equal(false);
    });

    it('limits by the socket address, ignoring X-Forwarded-For unless told to trust the proxy', async () => {
        await start();
        const token = await getToken();
        await post({ ...validForm, csrf: token }, { cookieToken: token, headers: { 'X-Forwarded-For': '9.9.9.9' } });

        expect(deps.attemptLimiter.hit.firstCall.args[0]).to.match(/127\.0\.0\.1/);
    });

    it('uses the last X-Forwarded-For entry behind a trusted proxy', async () => {
        await start({ trustProxy: true });
        const token = await getToken();
        await post(
            { ...validForm, csrf: token },
            { cookieToken: token, headers: { 'X-Forwarded-For': '6.6.6.6, 203.0.113.9' } },
        );

        expect(deps.attemptLimiter.hit.firstCall.args[0]).to.equal('203.0.113.9');
    });

    it('rejects an oversized body and a wrong content type', async () => {
        await start();
        const token = await getToken();

        const big = await post({ ...validForm, csrf: token, email: 'x'.repeat(10_000) }, { cookieToken: token });
        const json = await fetch(`${base}/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: `csrf=${token}` },
            body: '{}',
        });

        expect(big.status).to.equal(413);
        expect(json.status).to.equal(415);
        expect(deps.signupService.createAccount.called).to.equal(false);
    });

    it('answers a server error without leaking details', async () => {
        await start();
        deps.signupService.createAccount.rejects(new Error('ER_ACCESS_DENIED secret'));
        const token = await getToken();
        const res = await post({ ...validForm, csrf: token }, { cookieToken: token });

        expect(res.status).to.equal(500);
        expect(await res.text()).to.not.include('secret');
        expect(deps.logger.error.calledOnce).to.equal(true);
    });

    it('serves the stylesheet and a health check, and 404s other paths', async () => {
        await start();
        expect((await fetch(`${base}/style.css`)).headers.get('content-type')).to.include('text/css');
        expect(await (await fetch(`${base}/healthz`)).text()).to.equal('ok');
        expect((await fetch(`${base}/admin`)).status).to.equal(404);
    });
});
