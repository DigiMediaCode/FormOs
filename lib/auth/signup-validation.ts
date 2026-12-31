import "server-only";

// Signup input checks. The browser's type="email" is not a security boundary:
// scanners post straight to the server action, so everything is re-checked here.

const EMAIL_MAX_LENGTH = 254;
const NAME_MAX_LENGTH = 80;

// Deliberately stricter than RFC 5322: a plain local part, dot-separated domain
// labels, and a letters-only TLD. Rejects shell, PHP and HTML payloads outright.
const EMAIL_PATTERN =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$/;

// Names end up in emails FormOS sends, so block markup, template braces and
// links that would let a signup turn our emails into spam or phishing.
const NAME_FORBIDDEN_PATTERN = /[<>{}\\$`|;]|:\/\/|www\./i;

export function normalizeSignupEmail(value: FormDataEntryValue | null) {
  const email = String(value ?? "").trim().toLowerCase();

  if (
    !email ||
    email.length > EMAIL_MAX_LENGTH ||
    !EMAIL_PATTERN.test(email) ||
    email.includes("..")
  ) {
    return null;
  }

  return email;
}

export function validateSignupName(value: FormDataEntryValue | null) {
  const name = String(value ?? "").trim();

  if (
    name.length > NAME_MAX_LENGTH ||
    NAME_FORBIDDEN_PATTERN.test(name) ||
    /\p{Cc}/u.test(name)
  ) {
    return { ok: false as const, name: "" };
  }

  return { ok: true as const, name };
}

// Hidden field that humans never see or fill. Automated scanners fill every
// input they find.
export const SIGNUP_HONEYPOT_FIELD = "formos_hp_check";

export function isSignupHoneypotFilled(formData: FormData) {
  return String(formData.get(SIGNUP_HONEYPOT_FIELD) ?? "").trim().length > 0;
}
