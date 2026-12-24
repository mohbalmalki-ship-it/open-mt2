/**
 * Validation for the sign-up form. The limits follow the stock client:
 * - the login packet carries the password in a 17-byte field, so at most 16
 *   characters fit, and the client only sends ASCII;
 * - the delete-character packet carries a 7-character private code, which the
 *   server compares with the account's deleteCode.
 */

export type SignupInput = {
    username: string;
    email: string;
    password: string;
    passwordConfirm: string;
    deleteCode: string;
};

export type SignupField = keyof SignupInput;

export type SignupErrors = Partial<Record<SignupField, string>>;

export const USERNAME_MIN = 4;
export const USERNAME_MAX = 16;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 16;
export const DELETE_CODE_LENGTH = 7;
export const EMAIL_MAX = 254;

const USERNAME_PATTERN = new RegExp(`^[A-Za-z0-9]{${USERNAME_MIN},${USERNAME_MAX}}$`);
// Printable ASCII without the space: what the client can type and send.
const PASSWORD_CHARS = /^[\x21-\x7E]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DELETE_CODE_PATTERN = new RegExp(`^[0-9]{${DELETE_CODE_LENGTH}}$`);

export function normalizeSignupInput(raw: Record<string, unknown>): SignupInput {
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    return {
        username: text(raw.username).trim(),
        email: text(raw.email).trim(),
        password: text(raw.password),
        passwordConfirm: text(raw.passwordConfirm),
        deleteCode: text(raw.deleteCode).trim(),
    };
}

/** Returns an empty object when the input is valid. Messages are shown to the player. */
export function validateSignup(input: SignupInput): SignupErrors {
    const errors: SignupErrors = {};

    if (!USERNAME_PATTERN.test(input.username)) {
        errors.username = `اسم الحساب من ${USERNAME_MIN} إلى ${USERNAME_MAX} حرفًا أو رقمًا إنجليزيًا، بلا مسافات أو رموز.`;
    }

    if (input.email.length > EMAIL_MAX || !EMAIL_PATTERN.test(input.email)) {
        errors.email = 'اكتب بريدًا إلكترونيًا صحيحًا.';
    }

    if (input.password.length < PASSWORD_MIN || input.password.length > PASSWORD_MAX) {
        errors.password = `كلمة المرور من ${PASSWORD_MIN} إلى ${PASSWORD_MAX} حرفًا (حد العميل).`;
    } else if (!PASSWORD_CHARS.test(input.password)) {
        errors.password = 'كلمة المرور بأحرف وأرقام ورموز إنجليزية فقط، بلا مسافات.';
    } else if (!/[A-Za-z]/.test(input.password) || !/[0-9]/.test(input.password)) {
        errors.password = 'كلمة المرور تحتاج حرفًا ورقمًا على الأقل.';
    } else if (input.password.toLowerCase() === input.username.toLowerCase()) {
        errors.password = 'كلمة المرور لا تكون نفس اسم الحساب.';
    }

    if (!errors.password && input.passwordConfirm !== input.password) {
        errors.passwordConfirm = 'كلمتا المرور غير متطابقتين.';
    }

    if (!DELETE_CODE_PATTERN.test(input.deleteCode)) {
        errors.deleteCode = `رمز الحذف ${DELETE_CODE_LENGTH} أرقام بالضبط.`;
    }

    return errors;
}
