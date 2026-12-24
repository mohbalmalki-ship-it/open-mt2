export type CounterStore = {
    incr(key: string): Promise<number>;
    expire(key: string, seconds: number): Promise<unknown>;
};

/**
 * Fixed-window counter per key, kept in Redis so it survives a restart of the
 * web service and is shared if more than one instance runs.
 */
export default class RateLimiter {
    private readonly store: CounterStore;
    private readonly prefix: string;
    private readonly limit: number;
    private readonly windowSeconds: number;

    constructor({
        store,
        prefix,
        limit,
        windowSeconds,
    }: {
        store: CounterStore;
        prefix: string;
        limit: number;
        windowSeconds: number;
    }) {
        this.store = store;
        this.prefix = prefix;
        this.limit = limit;
        this.windowSeconds = windowSeconds;
    }

    /** Counts one hit and returns whether it is still within the limit. */
    async hit(id: string): Promise<boolean> {
        const key = `${this.prefix}:${id}`;
        const count = await this.store.incr(key);
        if (count === 1) {
            await this.store.expire(key, this.windowSeconds);
        }
        return count <= this.limit;
    }
}
