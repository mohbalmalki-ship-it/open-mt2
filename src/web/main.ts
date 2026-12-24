import mysql from 'mysql2/promise';
import * as redis from 'redis';
import WinstonLoggerAdapter from '@/core/infra/logger/WinstonLoggerAdapter';
import RateLimiter from './RateLimiter';
import SignupService from './signup/SignupService';
import WebServer from './WebServer';

/**
 * Player sign-up page. Writes accounts into auth.account, which the auth
 * server reads at login. Meant to run behind an HTTPS reverse proxy; see
 * docker-compose.prod.yml.
 *
 * Environment: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD (or DB_ROOT_PASSWORD), CACHE_HOST,
 * CACHE_PORT, and optionally WEB_PORT (8080), SERVER_NAME, WEB_SECURE_COOKIES=1,
 * WEB_TRUST_PROXY=1, SIGNUP_ATTEMPTS_PER_10_MIN (20), SIGNUP_ACCOUNTS_PER_DAY (5).
 */

const env = process.env;
const logger = new WinstonLoggerAdapter();

async function main() {
    const pool = mysql.createPool({
        host: env.DB_HOST,
        port: Number(env.DB_PORT ?? 3306),
        user: env.DB_USER,
        password: env.DB_PASSWORD ?? env.DB_ROOT_PASSWORD,
        connectionLimit: 5,
    });

    const cache = redis.createClient({ socket: { host: env.CACHE_HOST, port: Number(env.CACHE_PORT ?? 6379) } });
    cache.on('error', (error) => logger.error('[WEB] cache error', error));
    await cache.connect();

    const server = new WebServer({
        signupService: new SignupService({ pool }),
        attemptLimiter: new RateLimiter({
            store: cache,
            prefix: 'web:signup:attempts',
            limit: Number(env.SIGNUP_ATTEMPTS_PER_10_MIN ?? 20),
            windowSeconds: 10 * 60,
        }),
        accountLimiter: new RateLimiter({
            store: cache,
            prefix: 'web:signup:accounts',
            limit: Number(env.SIGNUP_ACCOUNTS_PER_DAY ?? 5),
            windowSeconds: 24 * 60 * 60,
        }),
        logger,
        config: {
            serverName: env.SERVER_NAME || 'Open MT2',
            secureCookies: env.WEB_SECURE_COOKIES === '1',
            trustProxy: env.WEB_TRUST_PROXY === '1',
        },
    });

    const port = await server.listen(Number(env.WEB_PORT ?? 8080));
    logger.info(`[WEB] sign-up page listening on ${port}`);

    const shutdown = () => {
        void server
            .close()
            .then(() => Promise.all([pool.end(), cache.quit()]))
            .then(() => process.exit(0))
            .catch(() => process.exit(1));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

main().catch((error) => {
    logger.error('[WEB] failed to start', error);
    process.exit(1);
});
