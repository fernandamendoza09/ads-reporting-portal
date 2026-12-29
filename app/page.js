import {login, logout} from './actions';
import {identity} from '../lib/auth';
import db from '../lib/db.mjs';

export const dynamic = 'force-dynamic';
export default async function Home({searchParams}) {
  const user = await identity();
  const params = await searchParams;
  let releases = [];
  if (user && process.env.DATABASE_URL) {
    const result = await db.query(`SELECT id,artist,title FROM releases r
      WHERE $1::boolean OR EXISTS (SELECT 1 FROM release_access a WHERE a.release_id=r.id AND a.email=$2)
      ORDER BY id DESC`, [user.admin, user.email]);
    releases = result.rows;
  }
  return <><div className="intro"><h1>Release reports</h1><p>Paid media performance by artist and release.</p></div>
    {user ? <><div className="toolbar"><a className="button" href="/operations">Workspaces & decisions</a>{user.admin && <><a className="button" href="/admin">Manage reports</a><a className="button secondary" href="/proposals">Ads Proposals</a></>}
      <form action={logout}><button className="secondary">Sign out</button></form></div>
      {releases.length === 0 && <p>No releases have been assigned yet.</p>}
      {releases.map((item) => <a className="panel report-link" key={item.id} href={'/operations?release=' + item.id}><span>{item.artist}</span><strong>{item.title} ↗</strong></a>)}
    </> : <form className="panel login" action={login}><h2>Client sign in</h2>
      {params.login === 'failed' && <p role="alert">Sign-in failed. Check your email and password.</p>}
      <label>Email<input name="email" type="email" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={256} /></label>
      <button>Sign in</button>
    </form>}
    {user?.admin && <a className="panel report-link" href="/report/demo"><span>Demo report · fictional data</span><strong>Iris Vale / After the Signal ↗</strong></a>}
  </>;
}
