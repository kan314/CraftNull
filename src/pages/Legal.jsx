/**
 * @file src/pages/Legal.jsx
 * @description หน้าเอกสารกฎหมาย /legal/:doc — สารบัญด้านข้าง (จอใหญ่) ข้อ 1, 2, ... และกล่องเน้นกฎสำคัญ
 * @access Public
 * @dependencies src/lib/legal-config.js, src/data/legal/*.js, src/pages/legal.css
 *
 * [RULE] ข้อมูลผู้ประกอบการทั้งหมดมาจาก LEGAL_CONFIG — ค่าในวงเล็บเหลี่ยม = ยังไม่ได้กรอก (ไฮไลต์สีเหลือง)
 */
import { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { LEGAL_DOCS, LEGAL_CONFIG, legalHref } from '../lib/legal-config.js';
import terms from '../data/legal/terms.js';
import seller from '../data/legal/seller.js';
import ip from '../data/legal/ip.js';
import privacy from '../data/legal/privacy.js';
import cookies from '../data/legal/cookies.js';
import './legal.css';

const DOCS = { terms, 'seller-agreement': seller, 'ip-confidentiality': ip, privacy, cookies };

/* แสดงข้อความ โดยไฮไลต์ค่าที่ยังไม่ได้กรอก [ ... ] */
function Txt({ s }) {
  return String(s).split(/(\[[^\]]+\])/).map((p, i) => (/^\[.*\]$/.test(p) ? <mark key={i} className="lg-ph" title="ยังไม่ได้กรอก — แก้ที่ src/lib/legal-config.js">{p}</mark> : p));
}

function Block({ b }) {
  if (typeof b === 'string') return <p><Txt s={b} /></p>;
  if (b.list) return <ul>{b.list.map((x, i) => <li key={i}><Txt s={x} /></li>)}</ul>;
  if (b.callout) return <aside className="lg-callout"><strong>{b.title}</strong><p><Txt s={b.callout} /></p></aside>;
  if (b.table) return (
    <div className="lg-table"><table>
      <thead><tr>{b.table.head.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{b.table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={/^([a-z_]+|\d+%)$/.test(c) ? 'mono' : undefined}><Txt s={c} /></td>)}</tr>)}</tbody>
    </table></div>
  );
  return null;
}

export default function Legal() {
  const { doc } = useParams();
  const make = DOCS[doc];
  const d = make ? make(LEGAL_CONFIG) : null;
  useEffect(() => { if (d) document.title = `${d.title} — CraftNull`; }, [d?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Navigate to={legalHref('terms')} replace />;
  return (
    <main className="pg-legal">
      <div className="wrap lg-wrap">
        <nav className="lg-docs" aria-label="เอกสารกฎหมาย">
          {LEGAL_DOCS.map(x => <Link key={x.slug} to={legalHref(x.slug)} aria-current={x.slug === doc ? 'page' : undefined}>{x.label}</Link>)}
        </nav>
        <div className="lg-grid">
          <aside className="lg-toc" aria-label="สารบัญ">
            <p className="lg-toc-h">สารบัญ</p>
            <ol>{d.articles.map((a, i) => <li key={i}><a href={`#a${i + 1}`}>ข้อ {i + 1} {a.title}</a></li>)}</ol>
          </aside>
          <article className="card lg-doc">
            <header>
              <h1>{d.title}</h1>
              <p className="lg-meta">มีผลตั้งแต่ <Txt s={LEGAL_CONFIG.effectiveDate} /> · ฉบับ <span className="mono">{LEGAL_CONFIG.version}</span></p>
              <p className="lg-sum"><Txt s={d.summary} /></p>
            </header>
            {d.articles.map((a, i) => (
              <section key={i} id={`a${i + 1}`}>
                <h2>ข้อ {i + 1} {a.title}</h2>
                {a.blocks.map((b, j) => <Block key={j} b={b} />)}
              </section>
            ))}
            <footer className="lg-foot">
              <Txt s={`${LEGAL_CONFIG.companyName} · ทะเบียนเลขที่ ${LEGAL_CONFIG.registrationId} · ${LEGAL_CONFIG.address}`} />
            </footer>
          </article>
        </div>
      </div>
    </main>
  );
}
