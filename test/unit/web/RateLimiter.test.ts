import { expect } from 'chai';
import sinon from 'sinon';
import RateLimiter from '@/web/RateLimiter';

describe('RateLimiter', () => {
    function memoryStore() {
        const counts = new Map<string, number>();
        return {
            counts,
            incr: sinon.spy(async (key: string) => {
                const next = (counts.get(key) ?? 0) + 1;
                counts.set(key, next);
                return next;
            }),
            expire: sinon.stub().resolves(1),
        };
    }

    it('allows up to the limit and refuses after it', async () => {
        const store = memoryStore();
        const limiter = new RateLimiter({ store, prefix: 'p', limit: 2, windowSeconds: 60 });

        expect(await limiter.hit('1.2.3.4')).to.equal(true);
        expect(await limiter.hit('1.2.3.4')).to.equal(true);
        expect(await limiter.hit('1.2.3.4')).to.equal(false);
    });

    it('counts each id separately under its prefix', async () => {
        const store = memoryStore();
        const limiter = new RateLimiter({ store, prefix: 'p', limit: 1, windowSeconds: 60 });

        await limiter.hit('a');
        expect(await limiter.hit('b')).to.equal(true);
        expect([...store.counts.keys()]).to.deep.equal(['p:a', 'p:b']);
    });

    it('starts the window on the first hit only', async () => {
        const store = memoryStore();
        const limiter = new RateLimiter({ store, prefix: 'p', limit: 5, windowSeconds: 600 });

        await limiter.hit('a');
        await limiter.hit('a');

        expect(store.expire.calledOnceWith('p:a', 600)).to.equal(true);
    });
});
