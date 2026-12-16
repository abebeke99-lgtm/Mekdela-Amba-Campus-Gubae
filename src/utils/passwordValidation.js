export function passwordLengthError(password) {
  if (!password) return 'Password is required.';
  if (password.length < 4) return 'Password must be at least 4 characters.';
  if (password.length > 8) return 'Password must be no more than 8 characters.';
  return '';
}