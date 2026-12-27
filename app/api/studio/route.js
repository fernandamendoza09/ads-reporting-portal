import {timingSafeEqual} from 'node:crypto'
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
 const {rows}=await db.query(`
 SELECT r.title,c.name,c.platform,a.currency,a.last_success AS synced,
 json_agg(json_build_object('date',to_char(d.day,'YYYY-MM-DD'),'spend',d.spend,
 'clicks',d.clicks,'impressions',d.impressions) ORDER BY d.day) AS days
 FROM releases r JOIN campaigns c ON c.release_id=r.id
 JOIN accounts a ON a.id=c.account_id AND a.platform=c.platform
 JOIN daily_performance d ON (d.platform,d.account_id,d.campaign_id)=(c.platform,c.account_id,c.id)
 WHERE lower(trim(r.artist))=lower(trim($1::text))
 AND d.day BETWEEN current_date-89 AND current_date
 GROUP BY r.id,r.title,c.name,c.platform,c.id,c.account_id,a.currency,a.last_success
 ORDER BY max(d.day) DESC,c.name,c.platform,c.account_id,c.id LIMIT 101`,[body.artist])
 return send({campaigns:rows.slice(0,100),more:rows.length>100})
 }catch{return send({},503)}
}
