import React, { useState } from 'react';
import { RefreshCw, Moon, Sun, Terminal, Database, Flame } from 'lucide-react';
import { CURRENCY_META } from '@shared/catalog.js';

export function Header({
  storageMode,
  porkbunCount,
  syncingPrices,
  onSyncPrices,
  currency,
  onCurrencyChange,
  theme,
  onToggleTheme,
  flashDealsCount,
  onOpenDealsTab,
  logs,
  onClearLogs,
  groundingSources
}) {
  const [logsOpen, setLogsOpen] = useState(false);

  return (
    <header className="topbar">
      <div className="container">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-logo font-mono">TS</div>
            <div>
              <h1 className="brand-title">TLDScout Pro</h1>
              <p className="brand-sub">MERN Bulk Domain Check &amp; Live 10-Vendor Pricing</p>
            </div>
          </div>

          <div className="header-controls">
            <div className="telemetry-pill font-mono" title="Backend Storage & Live Pricing Feed">
              <Database size={13} />
              <span>{storageMode === 'mongodb' ? 'MongoDB' : 'Local Store'}</span>
              <span className="text-faint">•</span>
              <span className={porkbunCount > 0 ? 'text-emerald' : 'text-muted'}>
                {porkbunCount > 0 ? `Porkbun: ${porkbunCount} TLDs` : 'Catalog Verified'}
              </span>
            </div>

            {flashDealsCount > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: 'var(--amber-soft)',
                  borderColor: 'var(--amber-border)',
                  color: 'var(--amber)'
                }}
                onClick={onOpenDealsTab}
                title="View active real-time deals & redeem codes"
              >
                <Flame size={13} />
                <span>{flashDealsCount} Live Deals</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-soft-emerald"
              onClick={onSyncPrices}
              disabled={syncingPrices}
              title="Refresh Porkbun Live API and optional Gemini Search Grounding prices"
            >
              <RefreshCw size={13} className={syncingPrices ? 'dot-pulse' : ''} />
              <span>{syncingPrices ? 'Syncing...' : 'Sync Live Prices'}</span>
            </button>

            <select
              aria-label="Currency"
              className="select font-mono"
              value={currency}
              onChange={(e) => onCurrencyChange(e.target.value)}
            >
              {Object.entries(CURRENCY_META).map(([code, meta]) => (
                <option key={code} value={code}>
                  {code} ({meta.symbol})
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <button type="button" className="btn" onClick={() => setLogsOpen((v) => !v)}>
              <Terminal size={14} />
              <span>API Logs</span>
              <span className="count-badge font-mono">{logs.length}</span>
            </button>
          </div>
        </div>
      </div>

      {logsOpen && (
        <div className="logs-drawer">
          <div className="container" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="font-mono text-muted" style={{ fontSize: 12, fontWeight: 600 }}>
                Express API Proxy • Authoritative IANA RDAP • Node DNS • Porkbun API v3 • Frankfurter FX
              </span>
              <button type="button" className="btn btn-sm" onClick={onClearLogs}>
                Clear
              </button>
            </div>

            {groundingSources.length > 0 && (
              <div className="subtle-box" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 12 }}>
                <strong>Verified Sources:</strong>
                {groundingSources.slice(0, 6).map((s) => (
                  <a
                    key={s.uri}
                    href={s.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vendor-chip"
                  >
                    {s.title} ↗
                  </a>
                ))}
              </div>
            )}

            <div className="logs-list font-mono">
              {logs.length === 0 ? (
                <div className="text-faint">Waiting for API activity...</div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '4px 0',
                      borderBottom: '1px solid var(--border)'
                    }}
                  >
                    <span>
                      <span className="text-faint">[{entry.time}]</span>{' '}
                      <strong className="text-primary">{entry.api}</strong>{' '}
                      <span>{entry.detail}</span>
                    </span>
                    <span className="tabular">
                      <strong className={entry.status >= 200 && entry.status < 400 ? 'text-emerald' : 'text-amber'}>
                        {entry.status}
                      </strong>{' '}
                      <span className="text-muted">{entry.ms}ms</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
