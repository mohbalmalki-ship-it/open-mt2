import {
    DELETE_CODE_LENGTH,
    EMAIL_MAX,
    PASSWORD_MAX,
    PASSWORD_MIN,
    SignupErrors,
    USERNAME_MAX,
    USERNAME_MIN,
} from './signup/SignupValidator';

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function layout(serverName: string, title: string, body: string): string {
    const name = escapeHtml(serverName);
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · ${name}</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main class="card">
<header>
<p class="server">${name}</p>
<h1>${escapeHtml(title)}</h1>
</header>
${body}
</main>
<footer>سيرفر خاص غير رسمي، لا علاقة له بـ Webzen أو Gameforge.</footer>
</body>
</html>`;
}

function field({
    name,
    label,
    type,
    value = '',
    error,
    hint,
    attrs = '',
}: {
    name: string;
    label: string;
    type: string;
    value?: string;
    error?: string;
    hint?: string;
    attrs?: string;
}): string {
    const describedBy = [hint ? `${name}-hint` : '', error ? `${name}-error` : ''].filter(Boolean).join(' ');
    return `<div class="field${error ? ' invalid' : ''}">
<label for="${name}">${escapeHtml(label)}</label>
<input id="${name}" name="${name}" type="${type}" dir="ltr" value="${escapeHtml(value)}" required${
        describedBy ? ` aria-describedby="${describedBy}"` : ''
    }${error ? ' aria-invalid="true"' : ''} ${attrs}>
${hint ? `<p class="hint" id="${name}-hint">${escapeHtml(hint)}</p>` : ''}
${error ? `<p class="error" id="${name}-error">${escapeHtml(error)}</p>` : ''}
</div>`;
}

export function signupPage({
    serverName,
    csrfToken,
    values = {},
    errors = {},
    formError,
}: {
    serverName: string;
    csrfToken: string;
    values?: { username?: string; email?: string };
    errors?: SignupErrors;
    formError?: string;
}): string {
    const body = `<form method="post" action="/" novalidate>
${formError ? `<p class="form-error" role="alert">${escapeHtml(formError)}</p>` : ''}
<input type="hidden" name="csrf" value="${escapeHtml(csrfToken)}">
<div class="hp" aria-hidden="true"><label for="website">اترك هذا الحقل فارغًا</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
${field({
    name: 'username',
    label: 'اسم الحساب',
    type: 'text',
    value: values.username,
    error: errors.username,
    hint: `تكتبه عند الدخول في اللعبة. ${USERNAME_MIN}–${USERNAME_MAX} حرفًا أو رقمًا إنجليزيًا.`,
    attrs: `minlength="${USERNAME_MIN}" maxlength="${USERNAME_MAX}" autocomplete="username" autocapitalize="off" spellcheck="false"`,
})}
${field({
    name: 'email',
    label: 'البريد الإلكتروني',
    type: 'email',
    value: values.email,
    error: errors.email,
    attrs: `maxlength="${EMAIL_MAX}" autocomplete="email"`,
})}
${field({
    name: 'password',
    label: 'كلمة المرور',
    type: 'password',
    error: errors.password,
    hint: `${PASSWORD_MIN}–${PASSWORD_MAX} حرفًا، فيها حرف ورقم على الأقل. العميل لا يقبل أطول من ${PASSWORD_MAX}.`,
    attrs: `minlength="${PASSWORD_MIN}" maxlength="${PASSWORD_MAX}" autocomplete="new-password"`,
})}
${field({
    name: 'passwordConfirm',
    label: 'تأكيد كلمة المرور',
    type: 'password',
    error: errors.passwordConfirm,
    attrs: `maxlength="${PASSWORD_MAX}" autocomplete="new-password"`,
})}
${field({
    name: 'deleteCode',
    label: 'رمز حذف الشخصية',
    type: 'text',
    error: errors.deleteCode,
    hint: `${DELETE_CODE_LENGTH} أرقام تطلبها اللعبة عند حذف شخصية. احفظها، فلا يمكن استرجاعها من هنا.`,
    attrs: `inputmode="numeric" pattern="[0-9]{${DELETE_CODE_LENGTH}}" minlength="${DELETE_CODE_LENGTH}" maxlength="${DELETE_CODE_LENGTH}" autocomplete="off"`,
})}
<button type="submit">إنشاء الحساب</button>
</form>`;
    return layout(serverName, 'إنشاء حساب جديد', body);
}

export function successPage({ serverName, username }: { serverName: string; username: string }): string {
    const body = `<div class="done" role="status">
<p>أُنشئ الحساب <strong dir="ltr">${escapeHtml(username)}</strong>.</p>
<p>ادخل الآن من عميل اللعبة باسم الحساب وكلمة المرور.</p>
<p class="hint">احتفظ برمز حذف الشخصية في مكان آمن.</p>
</div>
<a class="again" href="/">إنشاء حساب آخر</a>`;
    return layout(serverName, 'تم إنشاء حسابك', body);
}

export function messagePage({
    serverName,
    title,
    message,
}: {
    serverName: string;
    title: string;
    message: string;
}): string {
    return layout(
        serverName,
        title,
        `<p class="form-error" role="alert">${escapeHtml(message)}</p><a class="again" href="/">العودة</a>`,
    );
}

export const STYLE_CSS = `:root{color-scheme:dark;--bg:#111317;--card:#1b1e24;--line:#2c3038;--text:#ebe7df;--muted:#a3a7ae;--accent:#d8a23e;--accent-ink:#1a1408;--error:#ff8f85}
*{box-sizing:border-box}
html{font-family:"Segoe UI",Tahoma,"Noto Naskh Arabic","Noto Sans Arabic",system-ui,sans-serif;background:var(--bg);color:var(--text)}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 16px;gap:20px}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:28px 28px 24px}
header{margin-bottom:22px}
.server{margin:0 0 4px;color:var(--accent);font-size:14px;letter-spacing:.02em}
h1{margin:0;font-size:24px;font-weight:700}
.field{margin-bottom:16px}
label{display:block;font-size:15px;margin-bottom:6px}
input{width:100%;font:inherit;font-size:16px;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:11px 12px;text-align:left}
input:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:transparent}
.invalid input{border-color:var(--error)}
.hint{margin:6px 0 0;font-size:13px;line-height:1.6;color:var(--muted)}
.error{margin:6px 0 0;font-size:13px;line-height:1.6;color:var(--error)}
.form-error{margin:0 0 18px;padding:10px 12px;border-radius:9px;border:1px solid var(--error);color:var(--error);font-size:14px;line-height:1.6}
button{width:100%;margin-top:6px;font:inherit;font-size:16px;font-weight:700;color:var(--accent-ink);background:var(--accent);border:0;border-radius:9px;padding:12px;cursor:pointer}
button:hover{filter:brightness(1.08)}
button:focus-visible{outline:2px solid var(--text);outline-offset:2px}
.done p{margin:0 0 10px;line-height:1.7}
.again{display:inline-block;margin-top:14px;color:var(--accent)}
.hp{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
footer{max-width:440px;text-align:center;font-size:12px;line-height:1.6;color:var(--muted)}
`;
