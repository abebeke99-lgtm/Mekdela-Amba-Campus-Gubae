export function passwordLengthError(password) {
  if (!password) return 'Password is required.';
  if (Array.from(password).length < 8) return 'Password must be at least 8 characters.';
  if (new TextEncoder().encode(password).length > 72) return 'Password must use no more than 72 UTF-8 bytes.';
  return '';
}