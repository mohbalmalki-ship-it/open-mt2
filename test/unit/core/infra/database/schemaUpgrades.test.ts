import { expect } from 'chai';
import sinon from 'sinon';
import { addGmLevelColumn, addUniqueUsername, ensureWebUser } from '@/core/infra/database/schemaUpgrades';

describe('schemaUpgrades', () => {
    let logger;

    beforeEach(() => {
        logger = { info: sinon.stub(), error: sinon.stub() };
    });

    // Answers information_schema lookups from the given flags and records
    // every ALTER it is asked to run.
    function fakeDb({ hasColumn = false, hasIndex = false, duplicates = [] as string[] }) {
        const alters: string[] = [];
        const query = sinon.spy(async (sql: string) => {
            if (sql.includes('information_schema.columns')) return [[{ count: hasColumn ? 1 : 0 }], []];
            if (sql.includes('information_schema.statistics')) return [[{ count: hasIndex ? 1 : 0 }], []];
            if (sql.includes('HAVING COUNT(*) > 1')) return [duplicates.map((username) => ({ username })), []];
            if (sql.startsWith('ALTER TABLE')) {
                alters.push(sql);
                return [[], []];
            }
            throw new Error(`unexpected query: ${sql}`);
        });
        return { query: query as any, alters };
    }

    describe('addGmLevelColumn', () => {
        it('adds the column when it is missing', async () => {
            const db = fakeDb({ hasColumn: false });
            await addGmLevelColumn(db.query, logger);
            expect(db.alters).to.have.length(1);
            expect(db.alters[0]).to.include('ADD COLUMN gmLevel');
        });

        it('does nothing when the column exists', async () => {
            const db = fakeDb({ hasColumn: true });
            await addGmLevelColumn(db.query, logger);
            expect(db.alters).to.deep.equal([]);
        });
    });

    describe('addUniqueUsername', () => {
        it('adds the unique index when it is missing and names are unique', async () => {
            const db = fakeDb({ hasIndex: false });
            await addUniqueUsername(db.query, logger);
            expect(db.alters).to.deep.equal(['ALTER TABLE auth.account ADD UNIQUE KEY uq_account_username (username)']);
        });

        it('does nothing when the index exists', async () => {
            const db = fakeDb({ hasIndex: true });
            await addUniqueUsername(db.query, logger);
            expect(db.alters).to.deep.equal([]);
        });

        it('reports duplicates instead of deleting accounts or failing', async () => {
            const db = fakeDb({ hasIndex: false, duplicates: ['bob', 'eve'] });
            await addUniqueUsername(db.query, logger);
            expect(db.alters).to.deep.equal([]);
            expect(logger.error.calledOnce).to.equal(true);
            expect(logger.error.firstCall.args[0]).to.include('bob, eve');
        });
    });

    describe('ensureWebUser', () => {
        it('grants only SELECT and INSERT on accounts and SELECT on statuses, passing the password as a parameter', async () => {
            const query = sinon.stub().resolves([[], []]);
            await ensureWebUser(query as any, logger, "p4ss'word-long-enough");

            const statements = query.getCalls().map((call) => call.args[0]);
            expect(statements.filter((sql) => sql.startsWith('GRANT'))).to.deep.equal([
                "GRANT SELECT, INSERT ON auth.account TO ?@'%'",
                "GRANT SELECT ON auth.account_status TO ?@'%'",
            ]);
            expect(statements.join(' ')).to.not.include('p4ss');
            expect(query.firstCall.args[1]).to.deep.equal(['web', "p4ss'word-long-enough"]);
        });
    });
});
