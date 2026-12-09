import './style.css';

export const metadata = {title: 'Campaign reports', description: 'Release advertising reports'};

export default function Layout({children}) {
  const brand = process.env.BRAND_NAME || 'Signal Studio';
  const accent = process.env.BRAND_ACCENT;
  const logo = process.env.BRAND_LOGO_URL;
  return <html lang="en"><body style={{'--accent': /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : '#d6f76f'}}>
    <header><div className="frame masthead"><a href="/" className="brand">
      {logo ? <img src={logo} alt="" /> : <span className="mark" aria-hidden="true">↗</span>}
      {brand}
    </a><span>Campaign reports</span></div></header>
    <main className="frame">{children}</main>
  </body></html>;
}
