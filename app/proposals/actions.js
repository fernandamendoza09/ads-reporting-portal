'use server';

import {randomBytes} from 'node:crypto';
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

export async function createShare(id) {
  if (!(await identity())?.admin) return {error: 'Sign in as an administrator to share proposals.'};
  if (typeof id !== 'string' || !/^\d{1,18}$/.test(id)) return {error: 'Invalid proposal.'};
  await db.query(`INSERT INTO ads_proposal_shares (token, proposal_id, data)
    SELECT $2, id, data FROM ads_proposals WHERE id=$1
    ON CONFLICT (proposal_id) WHERE revoked_at IS NULL DO NOTHING`, [id, randomBytes(32).toString('hex')]);
  return {};
}

export async function revokeShare(token) {
  if (!(await identity())?.admin) return {error: 'Sign in as an administrator to revoke links.'};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return {error: 'Invalid client link.'};
  await db.query('UPDATE ads_proposal_shares SET revoked_at=now() WHERE token=$1 AND revoked_at IS NULL', [token]);
  return {};
}
