'use client';
import {useState} from 'react';
import {savePublicViews} from '../../actions';

function DailyForm({release,days}) {
  const [notice,setNotice] = useState('');
  const first = days[0];
  function paste(event) {
    const text = event.clipboardData.getData('text').trim();
    if (!/[\t\n]/.test(text)) return;
    event.preventDefault();
    const form = event.currentTarget;
    const entries = text.split(/\r?\n/).map(line=>line.trim().split(/\t/));
    if (new Set(entries.map(r=>r[0])).size!==entries.length || entries.some(([date,value,...extra])=>
      extra.length || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !form.elements.namedItem(date) || !/^\d{1,12}$/.test(value || ''))) {
      setNotice('Paste two spreadsheet columns with unique dates from this campaign and whole numbers without separators. No changes made.');
      return;
    }
    for (const [date,value] of entries) form.elements.namedItem(date).value=value;
    setNotice(entries.length+' days pasted. Review before saving.');
  }
  return <form action={savePublicViews} onPaste={paste} style={{marginTop:16}}>
    <strong>{first.campaign} · {first.account}</strong>
    <input type="hidden" name="release" value={release}/>
    <input type="hidden" name="account" value={first.account_id}/>
    <input type="hidden" name="campaign" value={first.campaign_id}/>
    <div className="scroller" style={{maxHeight:300,marginBlock:12}}>
      <table><thead><tr><th>Day</th><th>YouTube public views</th></tr></thead><tbody>
        {days.map(r=><tr key={r.day}><td>{r.day}</td><td>
          <input type="hidden" name={'original-'+r.day} value={r.public_views ?? ''}/>
          <input name={r.day} aria-label={'YouTube public views '+r.day} inputMode="numeric" pattern="[0-9]{1,12}" maxLength={12}
            defaultValue={r.public_views ?? ''} placeholder="—" style={{maxWidth:160}}/>
        </td></tr>)}
      </tbody></table>
    </div>
    <p role="status">{notice}</p><button>Save public views</button>
  </form>;
}

export default function PublicViews({release,rows}) {
  if (!rows.length) return null;
  return <details className="panel"><summary style={{cursor:'pointer'}}>Update YouTube public views</summary>
    <p>Use Google Ads campaign results segmented by day. Enter counts or paste two spreadsheet columns into any field below (YYYY-MM-DD and public views, without headers). Save one campaign at a time.</p>
    <p>Enter 0 for a confirmed zero. Leave unknown counts blank. Clearing a saved value removes it. Totals appear when all selected days have counts.</p>
    {[...Map.groupBy(rows,r=>r.ck)].map(([key,days])=><DailyForm key={key} release={release} days={days}/>)}
  </details>;
}
