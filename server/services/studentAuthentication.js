import bcrypt from 'bcryptjs';

export async function authenticateStudentByFirstName(database, firstName, password) {
  const result = await database.query(
    `SELECT id, username, first_name, middle_name, last_name, email, password_hash, is_active
     FROM students
     WHERE lower(btrim(first_name)) = lower($1)
     ORDER BY id`,
    [firstName.trim()],
  );
  const matches = [];
  for (const candidate of result.rows) {
    if (await bcrypt.compare(password, candidate.password_hash) && candidate.is_active) {
      matches.push(candidate);
    }
  }
  return {
    student: matches.length === 1 ? matches[0] : null,
    ambiguous: matches.length > 1,
  };
}
