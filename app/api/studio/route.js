import {timingSafeEqual} from 'node:crypto'
import {initOps,opsSummary} from '../../../lib/operations.mjs'
import db from '../../../lib/db.mjs'

export const dynamic='force-dynamic'
const send=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})

// Only assigned campaigns. Never return account credentials, client records or ad IDs.
export async function POST(req){
 const key=process.env.PULSAR_REPORTS_KEY
 const auth=Buffer.from(req.headers.get('authorization')||'')
 const expected=Buffer.from('Bearer '+key)
 if(!key||key.length<32||auth.length!==expected.length||!timingSafeEqual(auth,expected))return send({},401)
 if(Number(req.headers.get('content-length'))>2048)return send({},413)
 const body=await req.json().catch(()=>null)
 if(typeof body?.artist!=='string'||!body.artist.trim()||body.artist.length>80)return send({},400)
 try{
 if(body.operations===true){
  await initOps(db)
  return send({workspaces:await opsSummary(db,body.artist)})
 }
 const {rows}=await db.query(`
 SELECT r.title,c.name,c.platform,c.objective,a.currency,a.last_success AS synced,
 json_agg(json_build_object('date',to_char(d.day,'YYYY-MM-DD'),'spend',d.spend,
 'clicks',d.clicks,'visits',d.lpv,'views',d.views,'impressions',d.impressions) ORDER BY d.day) AS days
 FROM releases r JOIN campaigns c ON c.release_id=r.id
 JOIN accounts a ON a.id=c.account_id AND a.platform=c.platform
 JOIN daily_performance d ON (d.platform,d.account_id,d.campaign_id)=(c.platform,c.account_id,c.id)
 WHERE lower(trim(r.artist))=lower(trim($1::text))
 AND d.day BETWEEN current_date-89 AND current_date
 GROUP BY r.id,r.title,c.name,c.platform,c.id,c.account_id,c.objective,a.currency,a.last_success
 ORDER BY max(d.day) DESC,c.name,c.platform,c.account_id,c.id LIMIT 101`,[body.artist])
 const result={campaigns:rows.slice(0,100),more:rows.length>100}
 if(body.details===true){
 try{
 const {rows:ads}=await db.query(`
 SELECT r.title,c.name AS campaign,c.platform,c.objective,a.currency,
 ad.name,ad.format,COUNT(*)::int AS days,
 SUM(d.impressions)::float8 AS impressions,SUM(d.clicks)::float8 AS clicks,
 SUM(d.spend)::float8 AS spend,
 CASE WHEN COUNT(d.lpv)=COUNT(*) THEN SUM(d.lpv)::float8 END AS visits,
 CASE WHEN COUNT(d.views)=COUNT(*) THEN SUM(d.views)::float8 END AS views,
 to_char(min(d.day),'YYYY-MM-DD') AS start,to_char(max(d.day),'YYYY-MM-DD') AS "end"
 FROM releases r JOIN campaigns c ON c.release_id=r.id
 JOIN accounts a ON a.id=c.account_id AND a.platform=c.platform
 JOIN ads ad ON (ad.platform,ad.account_id,ad.campaign_id)=(c.platform,c.account_id,c.id)
 JOIN ad_daily d ON (d.platform,d.account_id,d.campaign_id,d.ad_id)=(ad.platform,ad.account_id,ad.campaign_id,ad.id)
 WHERE lower(trim(r.artist))=lower(trim($1::text))
 AND d.day BETWEEN current_date-89 AND current_date
 GROUP BY r.id,r.title,c.platform,c.account_id,c.id,c.name,c.objective,a.currency,ad.id,ad.name,ad.format
 ORDER BY max(d.day) DESC,sum(d.impressions) DESC,ad.id LIMIT 501`,[body.artist])
 result.ads=ads.slice(0,500)
 result.truncated=ads.length>500
 }catch{result.adError=true}
 }
 return send(result)
 }catch{return send({},503)}
}
