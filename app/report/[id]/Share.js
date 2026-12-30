'use client';
import {useState,useEffect} from 'react';
import {changeLink} from '../../actions';

export default function Share({id,token}) {
  const [origin,setOrigin] = useState('');
  const [message,setMessage] = useState('');
  useEffect(()=>{setOrigin(['ads-reporting-portal-production.up.railway.app','reports.pulsar--agency.com'].includes(window.location.hostname) ? 'https://reports.pulsar--agency.com' : window.location.origin);setMessage('')},[token]);
  const url = origin && token ? origin+'/report/s-'+token : '';
  async function copy(){
    try { await navigator.clipboard.writeText(url); setMessage('Link copied'); }
    catch { setMessage('Select and copy the link above.'); }
  }
  return <details className="panel" style={{marginBottom:20}} open={!!token}>
    <summary style={{cursor:'pointer'}}>Share report · {token?'Public link active':'Private'}</summary>
    <p>Anyone with this link can view all campaigns and dates in this release, including future updates, without signing in. Dashboard filters do not limit access.</p>
    {url && <div className="toolbar">
      <input aria-label="Public report URL" style={{flex:'1 1 260px',minWidth:0}} readOnly value={url} onFocus={e=>e.target.select()}/>
      <button type="button" onClick={copy}>Copy link</button>
      <a href={url} target="_blank" rel="noreferrer">Preview ↗</a>
    </div>}
    <span role="status">{message}</span>
    <form action={changeLink} style={{marginTop:12}}>
      <input type="hidden" name="release" value={id}/>
      <input type="hidden" name="token" value={token || ''}/>
      <button name="operation" value={token?'disable':'enable'}>{token?'Revoke public link':'Create public link'}</button>
    </form>
  </details>;
}
