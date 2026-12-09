import React from 'react';
import { X, Copy, ArrowRight } from 'lucide-react';
import { extractTld } from '@shared/parser.js';
import { copyText } from '../utils/format.js';

export function InspectorDrawer({
  domain,
  loading,
  payload,
  onClose,
  onOpenMatrixForDomain,
  onNotify
}) {
  if (!domain) return null;

  const rdap = payload?.rdap || {};
  const dns = payload?.dns || {};

  let registrarName = 'Unregistered / Not Listed';
  if (Array.isArray(rdap.entities)) {
    for (const ent of rdap.entities) {
      if (Array.isArray(ent.roles) && ent.roles.includes('registrar')) {
        const fn = ent.vcardArray?.[1]?.find((item) => item[0] === 'fn');
        if (fn && fn[3]) registrarName = fn[3];
      }
    }
  }

  const events = Array.isArray(rdap.events) ? rdap.events : [];
  const regDate = events.find((e) => e.eventAction === 'registration')?.eventDate || '—';
  const expDate = events.find((e) => e.eventAction === 'expiration')?.eventDate || '—';
  const statuses = Array.isArray(rdap.status) ? rdap.status : [];
  const rawJsonStr = payload ? JSON.stringify(payload, null, 2) : '';

  const renderDnsList = (label, items) => {
    const arr = Array.isArray(items) ? items : [];
    if (arr.length === 0) {
      return (
        <div className="font-mono text-faint" style={{ fontSize: 12 }}>
          No {label} records
        </div>
      );
    }
    return arr.map((val, i) => (
      <div
        key={`${label}-${i}`}
        className="font-mono"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 10,
          fontSize: 12,
          padding: '5px 0',
          borderBottom: '1px solid var(--border)'
        }}
      >
        <strong className="text-primary">{label}</strong>
        <span style={{ wordBreak: 'break-all' }}>
          {typeof val === 'object' ? JSON.stringify(val) : String(val)}
        </span>
      </div>
    ));
  };

  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="drawer">
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <div>
            <div className="text-primary" style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
              Authoritative RDAP &amp; DNS Lookup
            </div>
            <h3 className="font-mono" style={{ margin: '2px 0 0', fontSize: 18 }}>
              {domain}
            </h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} /> Close
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {loading ? (
            <div className="subtle-box" style={{ padding: 32, textAlign: 'center' }}>
              <div className="font-mono text-primary dot-pulse" style={{ fontWeight: 600 }}>
                Querying IANA RDAP &amp; DNS Resolvers...
              </div>
              <p className="text-muted" style={{ fontSize: 12, marginTop: 6 }}>
                Fetching registration metadata and A / AAAA / NS / MX / TXT / SOA records.
              </p>
            </div>
          ) : (
            <>
              <div className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 12, textTransform: 'uppercase' }} className="text-muted">
                    ICANN RDAP Summary
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => onOpenMatrixForDomain(domain, extractTld(domain))}
                  >
                    Extension Table <ArrowRight size={12} />
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {[
                    { k: 'Registrar', v: registrarName },
                    { k: 'Status', v: statuses.length ? statuses.join(', ') : rdap.statusNote || 'Available' },
                    { k: 'Registered', v: regDate },
                    { k: 'Expires', v: expDate }
                  ].map((item) => (
                    <div
                      key={item.k}
                      style={{
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 9,
                        padding: 10,
                        fontSize: 12
                      }}
                    >
                      <div className="text-faint">{item.k}</div>
                      <div className="font-mono" style={{ fontWeight: 600, marginTop: 2, wordBreak: 'break-word' }}>
                        {item.v}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ fontSize: 12, textTransform: 'uppercase' }} className="text-muted">
                  Live DNS Records
                </strong>
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 9, padding: 12 }}>
                  {renderDnsList('NS', dns.NS)}
                  {renderDnsList('A', dns.A)}
                  {renderDnsList('AAAA', dns.AAAA)}
                  {renderDnsList('MX', dns.MX)}
                  {renderDnsList('TXT', dns.TXT)}
                  {dns.SOA && renderDnsList('SOA', [dns.SOA])}
                </div>
              </div>

              <div className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 12, textTransform: 'uppercase' }} className="text-muted">
                    Raw API JSON
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      await copyText(rawJsonStr);
                      onNotify(`Copied ${domain} JSON`);
                    }}
                  >
                    <Copy size={12} /> Copy JSON
                  </button>
                </div>
                <pre
                  className="font-mono"
                  style={{
                    margin: 0,
                    maxHeight: 220,
                    overflow: 'auto',
                    background: '#0f172a',
                    color: '#e2e8f0',
                    padding: 12,
                    borderRadius: 9,
                    fontSize: 11
                  }}
                >
                  {rawJsonStr}
                </pre>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
