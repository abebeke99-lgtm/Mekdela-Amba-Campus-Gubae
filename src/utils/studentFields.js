export const GENDER_OPTIONS = [
  { value: 'M', label: 'Male' },
  { value: 'F', label: 'Female' },
];

export function genderLabel(value) {
  return GENDER_OPTIONS.find((option) => option.value === value)?.label || 'Not provided';
}
