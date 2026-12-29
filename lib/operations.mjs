// Revoking a grant permanently disconnects its reviews, including on re-grant.
export const ddl=`CREATE TABLE IF NOT EXISTS agency_reviews (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 release_id bigint NOT NULL REFERENCES releases(id),
 proposal_id bigint NOT NULL REFERENCES ads_proposals(id),
 reviewer text NOT NULL, grant_email text, grant_release bigint,
 snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'Pending' CHECK(status IN ('Approved','Changes requested','Pending','Withdrawn')),
 decided_at timestamptz, note text,
 FOREIGN KEY(grant_email,grant_release) REFERENCES release_access(email,release_id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_one_pending ON agency_reviews(proposal_id)
 WHERE status='Pending' AND grant_email IS NOT NULL;`
const ready=new WeakMap()
export function initOps(db){
 if(!ready.has(db))ready.set(db,db.query(ddl).catch(e=>{ready.delete(db);throw e}))
 return ready.get(db)
}
const valid=v=>typeof v==='string'&&/^[1-9]\d{0,17}$/.test(v)
const statusSQL=`CASE WHEN v.grant_email IS NULL AND v.status='Pending' THEN 'Access removed' ELSE v.status END`
export async function updateReview(db,user,input){
 if(!user?.email||!valid(input.release))return false
 const {release,action,id}=input
 if(action==='assign'){
 if(!user.admin||!valid(input.proposal)||!input.email||!input.version)return false
 const result=await db.query(`INSERT INTO agency_reviews(release_id,proposal_id,reviewer,grant_email,grant_release,snapshot)
 SELECT r.id,p.id,g.email,g.email,g.release_id,p.data FROM releases r
 JOIN release_access g ON g.release_id=r.id
 JOIN ads_proposals p ON lower(trim(p.data->>'artist'))=lower(trim(r.artist))
 WHERE r.id=$1 AND p.id=$2 AND g.email=$3 AND p.updated_at=$4::timestamptz
 ON CONFLICT DO NOTHING RETURNING id`,[release,input.proposal,input.email,input.version])
 return result.rowCount===1
 }
 if(!valid(id))return false
 if(action==='withdraw'&&user.admin){
 const result=await db.query("UPDATE agency_reviews SET status='Withdrawn',decided_at=now() WHERE id=$1 AND release_id=$2 AND status='Pending' AND grant_email IS NOT NULL",[id,release])
 return result.rowCount===1
 }
 if(user.admin||!['approve','revise'].includes(action)||input.confirm!=='yes')return false
 const note=String(input.note||'').trim()
 if(note.length>1000||action==='revise'&&!note)return false
 const result=await db.query(`UPDATE agency_reviews SET status=$1,decided_at=now(),note=$2
 WHERE id=$3 AND release_id=$4 AND grant_email=$5 AND grant_release=$4 AND status='Pending'
 AND EXISTS(SELECT 1 FROM release_access WHERE email=$5 AND release_id=$4)`,
 [action==='approve'?'Approved':'Changes requested',note,id,release,user.email])
 return result.rowCount===1
}
export async function listReviews(db,user,release){
 const {rows}=await db.query(`SELECT v.id::text,v.snapshot,v.proposal_id::text,v.reviewer,v.created_at,v.decided_at,v.note,
 ${statusSQL} AS status FROM agency_reviews v WHERE v.release_id=$1
 AND ($2::boolean OR (v.grant_email=$3 AND v.grant_release=$1))
 ORDER BY v.created_at DESC`,[release,user.admin,user.email])
 return rows
}
export async function opsSummary(db,artist){
 const {rows}=await db.query(`SELECT r.id::text,r.artist,r.title,
 (SELECT count(*)::int FROM release_access WHERE release_id=r.id) AS members,
 (SELECT count(*)::int FROM campaigns WHERE release_id=r.id) AS campaigns,
 (SELECT max(a.last_success) FROM campaigns c JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id) WHERE c.release_id=r.id) AS synced,
 (SELECT json_agg(reviews) FROM (SELECT v.id::text,v.snapshot->>'title' AS title,
 ${statusSQL} AS status,coalesce(v.decided_at,v.created_at) AS stamp
 FROM agency_reviews v WHERE v.release_id=r.id ORDER BY stamp DESC LIMIT 20) reviews) AS activity
 FROM releases r WHERE lower(trim(r.artist))=lower(trim($1::text)) ORDER BY r.id DESC`,[artist])
 return rows
}
export async function performance(db,id,period){
 const {rows}=await db.query(`SELECT c.name,c.platform,a.currency,a.timezone,a.last_success,
 min(d.day)::text AS first,max(d.day)::text AS last,count(d.day)::int AS days,
 sum(d.spend)::float8 AS spend,sum(d.impressions)::float8 AS impressions,sum(d.clicks)::float8 AS clicks,
 CASE WHEN count(d.lpv)=count(d.day) THEN sum(d.lpv)::float8 END AS visits
 FROM campaigns c JOIN accounts a ON (a.platform,a.id)=(c.platform,c.account_id)
 LEFT JOIN daily_performance d ON (d.platform,d.account_id,d.campaign_id)=(c.platform,c.account_id,c.id)
 AND ($2::integer=0 OR (d.day>=current_date-$2::integer AND d.day<current_date))
 WHERE c.release_id=$1 GROUP BY c.name,c.platform,c.account_id,c.id,a.currency,a.timezone,a.last_success
 ORDER BY a.currency,spend DESC NULLS LAST`,[id,period])
 return rows
}
export function totals(rows){
 const groups=new Map()
 for(const row of rows){
 if(!row.days)continue
 const g=groups.get(row.currency)||{currency:row.currency,spend:0,clicks:0,impressions:0}
 for(const key of ['spend','clicks','impressions'])g[key]+=Number(row[key])
 groups.set(row.currency,g)
 }
 return [...groups.values()]
}
