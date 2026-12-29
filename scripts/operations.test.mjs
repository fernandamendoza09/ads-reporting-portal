import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {initOps,updateReview,listReviews,opsSummary,performance,totals} from '../lib/operations.mjs'

test('Currency totals exclude missing dates and never combine currencies',()=>{
 const r=(currency,days,spend)=>({currency,days,spend,clicks:3,impressions:15})
 const result=totals([r('USD',2,10),r('MXN',1,9),r('USD',1,2),r('EUR',0,0)])
 assert.deepEqual(result,[{currency:'USD',spend:12,clicks:6,impressions:30},{currency:'MXN',spend:9,clicks:3,impressions:15}])
})
// Integration test uses an isolated in-memory PostgreSQL database only.
test('Client and version boundaries',{skip:process.env.OPS_TEST_DB!=='memory'},async()=>{
 const {PGlite}=await import('@electric-sql/pglite')
 const pg=new PGlite()
 const db={query:async(sql,values)=>{
 if(!values)return pg.exec(sql)
 const result=await pg.query(sql,values)
 return {...result,rowCount:result.affectedRows}
 }}
 try{
 await pg.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
 await initOps(db)
 await pg.exec(`INSERT INTO releases(artist,title) VALUES ('Bloom','One'),('Second','Song');
 INSERT INTO clients VALUES('one@test.com','a'),('two@test.com','b');
 INSERT INTO release_access VALUES ('one@test.com',1),('two@test.com',1);
 INSERT INTO ads_proposals(data) VALUES ('{"artist":"Bloom","title":"Launch"}');
 INSERT INTO accounts(platform,id,name,currency,timezone) VALUES ('meta','1','Account','USD','UTC');
 INSERT INTO campaigns VALUES ('meta','1','2','Launch',1,'traffic');
 INSERT INTO daily_performance(platform,account_id,campaign_id,day,spend,impressions,clicks,lpv) VALUES ('meta','1','2',current_date-1,10,500,70,50),('meta','1','2',current_date-8,15,500,70,NULL);`)
 const admin={admin:true,email:'admin@test.com'},one={admin:false,email:'one@test.com'},two={admin:false,email:'two@test.com'}
 const version=async()=>(await pg.query('SELECT updated_at::text AS version FROM ads_proposals')).rows[0].version
 const req={action:'assign',release:'1',proposal:'1',email:one.email,version:await version()}
 const apply=(u,x)=>updateReview(db,u,x)
 assert.equal(await apply(two,req),false)
 assert.equal(await apply(admin,{...req,release:'2'}),false)
 assert.equal(await apply(admin,req),true)
 assert.equal(await apply(admin,req),false)
 assert.equal((await listReviews(db,two,'1')).length,0)
 const id=(await listReviews(db,one,'1'))[0].id
 const response={id,release:'1',action:'approve',confirm:'yes'}
 assert.equal(await apply(two,response),false)
 assert.equal(await apply(admin,response),false)
 assert.equal(await apply(one,{...response,action:'revise'}),false)
 assert.equal(await apply(one,{...response,confirm:''}),false)
 await pg.exec(`UPDATE ads_proposals SET data='{"artist":"Bloom","title":"Updated"}',updated_at=now()+interval '2 seconds'`)
 assert.equal(await apply(one,response),true)
 assert.equal(await apply(one,{...response,action:'revise',note:'Later'}),false)
 assert.equal((await listReviews(db,admin,'1'))[0].snapshot.title,'Launch')
 assert.equal(await apply(admin,req),false)
 req.version=await version()
 assert.equal(await apply(admin,req),true)
 const pending=(await listReviews(db,one,'1')).find(r=>r.status==='Pending')
 await pg.exec(`DELETE FROM release_access WHERE email='one@test.com'; INSERT INTO release_access VALUES('one@test.com',1)`)
 assert.equal(await apply(one,{...response,id:pending.id}),false)
 assert.equal((await listReviews(db,one,'1')).length,0)
 const ops=await opsSummary(db,'bloom')
 assert.equal(ops.length,1)
 assert(ops[0].activity.some(r=>r.status==='Access removed'))
 assert(!JSON.stringify(ops).includes('@test.com'))
 assert.equal((await performance(db,'1',7))[0].spend,10)
 assert.equal((await performance(db,'1',28))[0].spend,25)
 assert.equal((await performance(db,'1',0))[0].visits,null)
 assert.equal((await performance(db,'2',7)).length,0)
 }finally{await pg.close()}
})

