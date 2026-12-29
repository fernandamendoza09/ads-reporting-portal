import {redirect,notFound} from 'next/navigation'
import db from '../../lib/db.mjs'
import {identity} from '../../lib/auth'
import {initOps,updateReview,listReviews,performance,totals} from '../../lib/operations.mjs'
import ProposalPreview from '../proposals/ProposalPreview'
import Print from './Print'
import '../proposals/proposals.css'
import './operations.css'

export const dynamic='force-dynamic'
export const metadata={title:'Release workspace',robots:{index:false,follow:false}}
const amount=(n,code)=>n==null?'—':new Intl.NumberFormat('en',{style:'currency',currency:code,currencyDisplay:'code'}).format(n)
const format=n=>n==null?'—':Number(n).toLocaleString('en-US')
const stamp=d=>new Date(d).toISOString().slice(0,16).replace('T',' ')+' UTC'
const link=(id,period=7)=>'/operations?release='+id+'&period='+period

async function decide(form){
 'use server'
 const user=await identity()
 if(!user)redirect('/')
 await initOps(db)
 const input=Object.fromEntries(form)
 const ok=await updateReview(db,user,input)
 redirect(link(encodeURIComponent(input.release),['0','7','28'].includes(input.period)?input.period:7)+'&result='+(ok?'saved':'check')+'#reviews')
}
export default async function Operations({searchParams}){
 const user=await identity()
 if(!user)redirect('/')
 await initOps(db)
 const params=await searchParams
 const id=params.release
 const period=['0','7','28'].includes(params.period)?Number(params.period):7
 const {rows:releases}=await db.query(`SELECT r.id::text,r.artist,r.title,
 (SELECT count(*) FROM agency_reviews v WHERE v.release_id=r.id AND v.grant_email IS NOT NULL AND v.status='Pending'
 AND ($1::boolean OR v.grant_email=$2)) AS pending FROM releases r WHERE $1::boolean OR EXISTS
 (SELECT 1 FROM release_access g WHERE g.release_id=r.id AND g.email=$2) ORDER BY r.id DESC`,[user.admin,user.email])
 const release=releases.find(r=>r.id===id)
 if(id&&!release)notFound()
 if(!release)return <div className="ops"><div className="intro"><a href="/">← Reporting portal</a><h1>Release workspaces</h1>
 <p>Choose a release to see its report and proposal decisions.</p></div>
 {user.admin&&<div className="toolbar"><a className="button" href="/admin">Manage access</a><a className="button secondary" href="/proposals">Build proposal</a></div>}
 {!releases.length&&<p>No releases assigned yet.</p>}
 {releases.map(r=><a className="panel report-link" key={r.id} href={link(r.id)}><span>{r.artist} / {r.title}</span><strong>{Number(r.pending)?r.pending+' pending · ':''}Open ↗</strong></a>)}</div>
 const presenting=params.view==='present'
 const rows=await performance(db,id,period)
 const groups=totals(rows)
 const reviews=presenting?[]:await listReviews(db,user,id)
 const admin=user.admin&&!presenting
 const clients=admin?(await db.query('SELECT email FROM release_access WHERE release_id=$1 ORDER BY email',[id])).rows:[]
 const plans=admin?(await db.query(`SELECT id::text,updated_at::text AS version,data FROM ads_proposals WHERE lower(trim(data->>'artist'))=lower(trim($1::text)) ORDER BY updated_at DESC`,[release.artist])).rows:[]
 const fields=<><input type="hidden" name="release" value={id}/><input type="hidden" name="period" value={period}/></>
 return <div className="ops">
 <div className="toolbar opsControls"><a href={presenting?link(id,period):'/operations'}>← {presenting?'Workspace':'All releases'}</a>
 {!presenting&&<><a href={'/report/'+id}>Detailed report</a><a href="#reviews">Decisions ({release.pending} pending)</a></>}
 {admin&&<a href="/admin">Manage access</a>}
 {presenting?<Print/>:<a className="button" href={link(id,period)+'&view=present'}>Present report</a>}</div>
 <section className="opsHero"><small>PAID MEDIA REPORT　/　{period?'Last '+period+' completed dates':'All reported dates'}</small>
 <h1>{release.title}</h1><p>{release.artist}</p>
 <div className="toolbar opsControls">{[7,28,0].map(n=><a className={period===n?'button':'button secondary'} key={n} href={link(id,n)+(presenting?'&view=present':'')}>{n?n+' days':'All time'}</a>)}</div></section>
 {!groups.length&&<p className="panel">No performance rows for these dates. Try a longer window or check campaign assignments.</p>}
 {groups.map(g=><section key={g.currency} className="panel opsStats">
 {Object.entries({'Reported spend':amount(g.spend,g.currency),Impressions:format(g.impressions),Clicks:format(g.clicks),'Cost per click':g.clicks?amount(g.spend/g.clicks,g.currency):'—'}).map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</section>)}
 {!!rows.length&&<section><h2>Campaign performance</h2>{rows.map((r,i)=><article key={i} className="panel opsRow">
 <div><small>{r.platform} · {r.timezone}</small><h3>{r.name}</h3><small>{r.days?r.first+' – '+r.last+' · '+r.days+' reported days':'No reported days'}</small></div>
 <div><strong>{amount(r.spend,r.currency)}</strong><p>{format(r.clicks)} clicks · {format(r.visits)} landing-page views</p><small>{r.last_success?'Synced '+stamp(r.last_success):'Sync pending'}</small></div></article>)}
 <small>Reports refresh on open using synced account dates. Totals include reported data only. A dash means unavailable.</small></section>}
 {!presenting&&<section id="reviews"><h2>Proposal decisions</h2>
 {params.result&&<p className="panel" role="status">{params.result==='saved'?'Decision history updated.':'No changes saved. Check your access, the current version and any pending request. Include a note when requesting changes.'}</p>}
 {admin&&<article className="panel"><h3>Request a decision</h3>
 <p>Choose one assigned client to review a saved version. Other viewers only see reports. No email is sent and no advertising is launched.</p>
 <div className="toolbar"><a href="/proposals">Create or edit proposals ↗</a><a href="/admin">Manage client access ↗</a></div>
 {!clients.length?<p>Grant release access to a client first.</p>:!plans.length?<p>Save a proposal with the same artist name first.</p>:plans.map(p=><details key={p.id}><summary>{p.data.title} · {p.data.currency} {p.data.budget} · Review before assigning</summary>
 <ProposalPreview proposal={p.data} brand={process.env.BRAND_NAME||'Pulsar Agency'}/>
 <form action={decide} className="toolbar">{fields}<input type="hidden" name="proposal" value={p.id}/><input type="hidden" name="version" value={p.version}/>
 <label>Approver<select name="email" required defaultValue=""><option value="" disabled>Select a client</option>{clients.map(c=><option key={c.email}>{c.email}</option>)}</select></label>
 <button name="action" value="assign">Assign for review</button></form></details>)}</article>}
 {!reviews.length&&<p>No review requests for this account.</p>}
 {reviews.map(v=><article className="panel" key={v.id}><div className="opsRow"><h3>{v.snapshot.title}</h3><strong>{v.status}</strong></div>
 <p>Request #{v.id} · {v.reviewer} · {stamp(v.decided_at||v.created_at)}</p>
 {v.note&&<blockquote>{v.note}</blockquote>}
 <details open={!admin&&v.status==='Pending'}><summary>View submitted version</summary>
 <ProposalPreview proposal={v.snapshot} brand={process.env.BRAND_NAME||'Pulsar Agency'}/>
 </details>
 {v.status==='Pending'&&<form action={decide}>{fields}<input type="hidden" name="id" value={v.id}/>
 {admin?<button className="secondary" name="action" value="withdraw">Withdraw request</button>:<>
 <label>Feedback (required for changes)<textarea name="note" maxLength={1000}/></label>
 <label className="opsConfirm"><input type="checkbox" required name="confirm" value="yes"/> I have reviewed this version and am authorized to record this decision.</label>
 <div className="toolbar"><button name="action" value="approve">Approve proposal</button><button name="action" value="revise" className="secondary">Request changes</button></div>
 <small>Your decision is recorded against this version. Approval does not launch advertising.</small></>}
 </form>}</article>)}</section>}
 </div>
}
