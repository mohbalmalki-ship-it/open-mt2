import { expect } from 'chai';
import { normalizeSignupInput, SignupInput, validateSignup } from '@/web/signup/SignupValidator';

describe('SignupValidator', () => {
    const valid: SignupInput = {
        username: 'player01',
        email: 'player@example.com',
        password: 'goodpass1',
        passwordConfirm: 'goodpass1',
        deleteCode: '1234567',
    };

    it('accepts a valid sign-up', () => {
        expect(validateSignup(valid)).to.deep.equal({});
    });

    describe('username', () => {
        for (const username of ['abc', 'a'.repeat(17), 'has space', 'naïve', 'semi;colon', '']) {
            it(`rejects "${username}"`, () => {
                expect(validateSignup({ ...valid, username })).to.have.property('username');
            });
        }

        it('accepts 4 and 16 characters', () => {
            expect(validateSignup({ ...valid, username: 'abcd' })).to.deep.equal({});
            expect(validateSignup({ ...valid, username: 'a'.repeat(15) + '1' })).to.deep.equal({});
        });
    });

    describe('password', () => {
        it('rejects more than 16 characters, which the client cannot send', () => {
            const password = 'abcdefgh12345678x';
            expect(validateSignup({ ...valid, password, passwordConfirm: password })).to.have.property('password');
        });

        it('accepts exactly 16 characters', () => {
            const password = 'abcdefgh12345678';
            expect(validateSignup({ ...valid, password, passwordConfirm: password })).to.deep.equal({});
        });

        for (const password of ['short1', 'with space1', 'كلمةمرور1', 'lettersonly', '12345678']) {
            it(`rejects "${password}"`, () => {
                expect(validateSignup({ ...valid, password, passwordConfirm: password })).to.have.property('password');
            });
        }

        it('rejects a password equal to the username, ignoring case', () => {
            expect(
                validateSignup({ ...valid, username: 'Player01', password: 'player01', passwordConfirm: 'player01' }),
            ).to.have.property('password');
        });

        it('rejects a confirmation that does not match', () => {
            expect(validateSignup({ ...valid, passwordConfirm: 'goodpass2' })).to.have.property('passwordConfirm');
        });
    });

    describe('email', () => {
        for (const email of ['', 'no-at-sign', 'a@b', 'a b@c.d', `${'a'.repeat(250)}@b.cd`]) {
            it(`rejects "${email.slice(0, 20)}"`, () => {
                expect(validateSignup({ ...valid, email })).to.have.property('email');
            });
        }
    });

    describe('delete code', () => {
        for (const deleteCode of ['123456', '12345678', 'abcdefg', '123 456']) {
            it(`rejects "${deleteCode}"`, () => {
                expect(validateSignup({ ...valid, deleteCode })).to.have.property('deleteCode');
            });
        }
    });

    describe('normalizeSignupInput', () => {
        it('trims names and codes but keeps passwords as typed, and ignores non-strings', () => {
            expect(
                normalizeSignupInput({
                    username: ' player01 ',
                    email: ' p@e.com ',
                    password: ' pass ',
                    passwordConfirm: ['array'],
                    deleteCode: ' 1234567 ',
                }),
            ).to.deep.equal({
                username: 'player01',
                email: 'p@e.com',
                password: ' pass ',
                passwordConfirm: '',
                deleteCode: '1234567',
            });
        });
    });
});
