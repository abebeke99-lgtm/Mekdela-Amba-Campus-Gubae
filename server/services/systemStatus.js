import { HttpError } from '../errors.js';

export async function readSystemStatus(database) {
  let result;
  try {
    result = await database.query(
      `SELECT is_open AS "isOpen", closed_message AS "closedMessage",
              updated_at AS "updatedAt"
       FROM system_settings
       WHERE id = 1`,
    );
  } catch (error) {
    if (error?.code === '42P01') {
      throw new HttpError(503, 'System availability settings are unavailable.');
    }
    throw error;
  }
  if (!result.rowCount) throw new HttpError(503, 'System availability settings are unavailable.');
  return result.rows[0];
}

export function systemClosedError(status) {
  return new HttpError(503, 'Student services are temporarily closed.', {
    ...(status.closedMessage ? { closedMessage: status.closedMessage } : {}),
  });
}
