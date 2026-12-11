'use server';

import {identity} from '../../lib/auth';
import db from '../../lib/db.mjs';
import {validateProposal} from '../../lib/proposals';

export async function saveProposal(id, input) {
  if (!(await identity())?.admin) return {error: 'Sign in as an administrator to save proposals.'};
  let data;
  try {
    data = validateProposal(input);
  } catch (error) {
    return {error: error.message};
  }
  if (id !== null && (typeof id !== 'string' || !/^\d{1,18}$/.test(id))) return {error: 'Invalid proposal.'};
  const result = id === null
    ? await db.query('INSERT INTO ads_proposals (data) VALUES ($1) RETURNING id::text', [JSON.stringify(data)])
    : await db.query('UPDATE ads_proposals SET data=$2, updated_at=now() WHERE id=$1 RETURNING id::text', [id, JSON.stringify(data)]);
  return result.rows[0] ?? {error: 'Proposal no longer exists.'};
}
