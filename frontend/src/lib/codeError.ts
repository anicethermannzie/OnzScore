// What can go wrong when an e-mailed code is entered or asked for again. The server's `code` decides
// the message on the verification screen; the text it sends is only a fallback.
export type CodeErrorKind =
  | 'invalid_code'        // wrong code, `attemptsLeft` tells how many tries remain
  | 'expired_code'        // older than 15 minutes
  | 'too_many_attempts'   // 5 wrong tries on this code, or too many on the account
  | 'invalid_challenge'   // the request is over, unknown or already used: sign in again
  | 'resend_too_soon'     // "Resend" asked twice within a minute, `retryAfter` seconds to wait
  | 'too_many_sends'      // six codes already sent for this request
  | 'too_many_codes'      // ten code e-mails in an hour for this account
  | 'email_unavailable'   // the e-mail could not be sent
  | 'unknown';

export class CodeError extends Error {
  constructor(
    public readonly kind: CodeErrorKind,
    message: string,
    public readonly attemptsLeft?: number,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'CodeError';
  }
}

const KINDS: readonly string[] = [
  'invalid_code', 'expired_code', 'too_many_attempts', 'invalid_challenge', 'resend_too_soon',
  'too_many_sends', 'too_many_codes', 'email_unavailable',
];

/** Turn an Axios error from the code routes into a CodeError. */
export function toCodeError(err: unknown): CodeError {
  const data = (err as { response?: { data?: { code?: string; error?: string; attemptsLeft?: number; retryAfter?: number } } })?.response?.data;
  const kind = (data?.code && KINDS.includes(data.code) ? data.code : 'unknown') as CodeErrorKind;
  return new CodeError(kind, data?.error ?? 'Something went wrong. Please try again.', data?.attemptsLeft, data?.retryAfter);
}
