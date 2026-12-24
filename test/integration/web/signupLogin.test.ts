import { expect } from 'chai';
import mysql from 'mysql2/promise';
import * as redis from 'redis';
import SocketClient from '../../support/SocketClient';
import BufferWriter from '@/core/interface/networking/buffer/BufferWriter';
import BufferReader from '@/core/interface/networking/buffer/BufferReader';
import PacketHeaderEnum from '@/core/enum/PacketHeaderEnum';
import { ConnectionStateEnum } from '@/core/enum/ConnectionStateEnum';
import WebServer from '@/web/WebServer';
import RateLimiter from '@/web/RateLimiter';
import SignupService from '@/web/signup/SignupService';

/**
 * An account made on the sign-up page must work in the game: this signs up
 * through the real web server, against MySQL and Redis, then logs in through
 * the auth server (started by test/setup.integration.ts) with the binary
 * protocol the stock client uses.
 *
 * Needs MySQL + Redis up (docker) and the auth port free.
 */
describe('Sign-up page creates accounts the auth server accepts', function () {
    this.timeout(30000);

    const USERNAME = 'signupit' + Date.now().toString().slice(-6);
    const PASSWORD = 'webPass123';

    let pool: mysql.Pool;
    let cache: redis.RedisClientType;
    let server: WebServer;
    let base: string;

    before(async () => {
        pool = mysql.createPool({
            host: process.env.DB_HOST,
            port: Number(process.env.DB_PORT),
            user: process.env.DB_USER,
            password: process.env.DB_ROOT_PASSWORD,
        });
        cache = redis.createClient({
            socket: { host: process.env.CACHE_HOST, port: Number(process.env.CACHE_PORT) },
        });
        await cache.connect();
        await cache.del([`it:attempts:127.0.0.1`, `it:accounts:127.0.0.1`, `it:attempts:::ffff:127.0.0.1`]);

        server = new WebServer({
            signupService: new SignupService({ pool }),
            attemptLimiter: new RateLimiter({ store: cache, prefix: 'it:attempts', limit: 20, windowSeconds: 60 }),
            accountLimiter: new RateLimiter({ store: cache, prefix: 'it:accounts', limit: 20, windowSeconds: 60 }),
            logger: { info: () => undefined, error: () => undefined },
            config: { serverName: 'IT', secureCookies: false, trustProxy: false },
        });
        base = `http://127.0.0.1:${await server.listen(0, '127.0.0.1')}`;
    });

    after(async () => {
        await pool?.query('DELETE FROM auth.account WHERE username = ?', [USERNAME]);
        await server?.close();
        await cache?.quit();
        await pool?.end();
    });

    async function signUp(username: string) {
        const page = await fetch(`${base}/`);
        const token = /csrf=([a-f0-9]{64})/.exec(page.headers.get('set-cookie') ?? '')![1];
        return fetch(`${base}/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: `csrf=${token}` },
            body: new URLSearchParams({
                csrf: token,
                username,
                email: `${username}@example.com`,
                password: PASSWORD,
                passwordConfirm: PASSWORD,
                deleteCode: '7654321',
                website: '',
            }).toString(),
        });
    }

    /** Walks the stock client's auth handshake and returns the login result byte. */
    async function login(username: string, password: string): Promise<{ success: boolean; status?: string }> {
        const client = new SocketClient();
        await client.connect(process.env.AUTH_SERVER_ADDRESS as string, Number(process.env.AUTH_SERVER_PORT));
        try {
            const readState = async () => {
                const reader = new BufferReader();
                reader.setBuffer(await client.nextMessage(2));
                return reader.readUInt8();
            };

            expect(await readState()).to.equal(ConnectionStateEnum.HANDSHAKE);
            const handshake = new BufferReader();
            handshake.setBuffer(await client.nextMessage(13));
            const id = handshake.readUInt32LE();
            const time = handshake.readUInt32LE();
            const delta = handshake.readUInt32LE();
            client.sendMessage(
                new BufferWriter(PacketHeaderEnum.HANDSHAKE, 13)
                    .writeUint32LE(id)
                    .writeUint32LE(time)
                    .writeUint32LE(delta)
                    .getBuffer(),
            );
            expect(await readState()).to.equal(ConnectionStateEnum.AUTH);

            const writer = new BufferWriter(PacketHeaderEnum.LOGIN_REQUEST, 66);
            writer.writeString(username, 31);
            writer.writeString(password, 16);
            writer.writeUint32LE(123);
            client.sendMessage(writer.getBuffer());

            const header = await client.nextMessage(1);
            if (header[0] === PacketHeaderEnum.LOGIN_SUCCESS) {
                await client.nextMessage(5);
                return { success: true };
            }
            const reader = new BufferReader();
            reader.setBuffer(await client.nextMessage(9));
            return { success: false, status: reader.readString() };
        } finally {
            await client.close();
        }
    }

    it('creates the account with a bcrypt hash and the chosen delete code', async () => {
        const res = await signUp(USERNAME);
        expect(res.status).to.equal(200);

        const [rows] = await pool.query<any[]>(
            'SELECT password, deleteCode, gmLevel FROM auth.account WHERE username = ?',
            [USERNAME],
        );
        expect(rows).to.have.length(1);
        expect(rows[0].password).to.match(/^\$2[aby]\$11\$/);
        expect(rows[0].password).to.not.include(PASSWORD);
        expect(rows[0].deleteCode).to.equal('7654321');
        expect(rows[0].gmLevel, 'a new account is never a GM').to.equal(0);
    });

    it('lets that account log in through the auth server', async () => {
        expect(await login(USERNAME, PASSWORD)).to.deep.equal({ success: true });
    });

    it('still refuses a wrong password for it', async () => {
        const result = await login(USERNAME, 'wrongPass1');
        expect(result.success).to.equal(false);
    });

    it('refuses the same username again, in any letter case', async () => {
        expect((await signUp(USERNAME)).status).to.equal(409);
        expect((await signUp(USERNAME.toUpperCase())).status).to.equal(409);

        const [rows] = await pool.query<any[]>('SELECT COUNT(*) AS count FROM auth.account WHERE username = ?', [
            USERNAME,
        ]);
        expect(Number(rows[0].count)).to.equal(1);
    });
});
