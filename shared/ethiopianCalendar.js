export function getCurrentEthiopianYear(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      calendar: 'ethiopic',
      year: 'numeric',
    }).formatToParts(date);
    const year = Number(parts.find((part) => part.type === 'year')?.value);
    if (Number.isInteger(year) && year > 0) return year;
  } catch {
    // Fall back to the Gregorian-to-Ethiopian year boundary below.
  }

  const gregorianYear = date.getFullYear();
  const boundary = new Date(gregorianYear, 8, 11);
  return gregorianYear - (date >= boundary ? 7 : 8);
}

export function birthYearRange(date = new Date()) {
  const currentYear = getCurrentEthiopianYear(date);
  return { minimum: currentYear - 80, maximum: currentYear - 15 };
}
