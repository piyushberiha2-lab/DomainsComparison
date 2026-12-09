import React, { useState } from 'react';
import { Play, Pause, Square, Upload, Sparkles, X } from 'lucide-react';
import { CORE_TLDS } from '@shared/catalog.js';
import { getRankedOffersForTld } from '@shared/pricing.js';
import { formatMoney } from '../utils/format.js';

export function SearchPanel({
  rawInput,
  onInputChange,
  parsedInfo,
  autoScanEnabled,
  onToggleAutoScan,
  onClearInput,
  onStartScan,
  isScanning,
  isPaused,
  onTogglePause,
  onStopScan,
  selectedTlds,
  onToggleTld,
  onTldPreset,
  expandFullDomains,
  onToggleExpandFullDomains,
  rankMode,
  onRankModeChange,
  includeConditionalPromos,
  onToggleConditionalPromos,
  concurrency,
  onConcurrencyChange,
  currency,
  fxRates,
  enabledRegistrars,
  liveVendorPrices,
  stats,
  onAddIdeas
}) {
  const [dragOver, setDragOver] = useState(false);
  const [seedWord, setSeedWord] = useState('');
  const [loadingIdeas, setLoadingIdeas] = useState(false);

  const handleFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      onInputChange(String(ev.target?.result || ''), true);
    };
    reader.readAsText(file);
  };

  const handleGenerateIdeas = async () => {
    const clean = seedWord.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!clean) return;
    setLoadingIdeas(true);
    try {
      await onAddIdeas(clean);
      setSeedWord('');
    } finally {
      setLoadingIdeas(false);
    }
  };

  const rate = fxRates[currency] || 1;
  const pct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

  return (
    <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="search-grid">
        {/* LEFT: Bulk Input */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <label htmlFor="bulkInput" style={{ fontWeight: 600, fontSize: 14, display: 'block' }}>
                Bulk Domains or Keywords
              </label>
              <span className="text-muted" style={{ fontSize: 12 }}>
                Paste full domains (e.g. <code className="font-mono">smartlivingpath.com</code>,{' '}
                <code className="font-mono">restorelivingpath.info</code>) one per line or CSV.
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoScanEnabled}
                  onChange={(e) => onToggleAutoScan(e.target.checked)}
                />
                <span>Real-time auto-check</span>
              </label>
              <button type="button" className="btn btn-sm btn-soft-danger" onClick={onClearInput}>
                <X size={13} /> Clear
              </button>
            </div>
          </div>

          <div
            className={`dropzone ${dragOver ? 'drag-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFile(e.dataTransfer?.files?.[0]);
            }}
          >
            <textarea
              id="bulkInput"
              className="bulk-textarea font-mono"
              spellCheck={false}
              placeholder="Paste or type domains here (one per line)..."
              value={rawInput}
              onChange={(e) => onInputChange(e.target.value, false)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  onStartScan();
                }
              }}
            />
            <div className="dropzone-footer">
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {parsedInfo.targets.length === 0 && parsedInfo.keywords.length === 0 ? (
                  <span className="text-faint">Ready — input is blank by default.</span>
                ) : parsedInfo.targets.length === 0 && parsedInfo.keywords.length > 0 ? (
                  <span className="text-amber" style={{ fontWeight: 500 }}>
                    {parsedInfo.keywords.length} keyword(s) typed — select an extension on the right (or include .com).
                  </span>
                ) : (
                  <>
                    <strong>{parsedInfo.targets.length} domain(s) queued</strong>
                    {parsedInfo.targets.slice(0, 3).map((t) => (
                      <span key={t.domain} className="badge badge-checking font-mono">
                        {t.domain}
                      </span>
                    ))}
                    {parsedInfo.targets.length > 3 && (
                      <span className="text-muted">+{parsedInfo.targets.length - 3} more</span>
                    )}
                  </>
                )}
              </div>

              <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={12} />
                <span>Upload .TXT / .CSV</span>
                <input
                  type="file"
                  accept=".txt,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn btn-primary" onClick={onStartScan}>
                <Play size={14} />
                <span>Check Domains &amp; Live Prices</span>
                <span className="font-mono" style={{ fontSize: 11, opacity: 0.85 }}>Ctrl+↵</span>
              </button>
              <button type="button" className="btn" disabled={!isScanning} onClick={onTogglePause}>
                <Pause size={13} />
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                className="btn btn-soft-danger"
                disabled={!isScanning}
                onClick={onStopScan}
              >
                <Square size={13} />
                <span>Stop</span>
              </button>
            </div>

            <details style={{ fontSize: 12 }}>
              <summary className="text-muted" style={{ cursor: 'pointer', fontWeight: 500 }}>
                More tools (Ideas &amp; Workers)
              </summary>
              <div className="subtle-box" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    className="input font-mono"
                    placeholder="Seed word (e.g. craft, nova)..."
                    value={seedWord}
                    onChange={(e) => setSeedWord(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleGenerateIdeas();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={loadingIdeas}
                    onClick={handleGenerateIdeas}
                  >
                    <Sparkles size={12} />
                    <span>{loadingIdeas ? '...' : '+ Ideas'}</span>
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="text-muted">
                    Workers: <strong>{concurrency}</strong>
                  </span>
                  <input
                    type="range"
                    min="2"
                    max="10"
                    value={concurrency}
                    onChange={(e) => onConcurrencyChange(Number(e.target.value))}
                  />
                </div>
              </div>
            </details>
          </div>
        </div>

        {/* RIGHT: Optional Extensions + Ranking */}
        <div className="search-right">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                  Optional Extensions ({selectedTlds.size}/{CORE_TLDS.length})
                </div>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  None selected by default. Select only to expand bare keywords.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" className="btn btn-sm" onClick={() => onTldPreset('none')}>
                  Clear
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onTldPreset('popular')}>
                  Popular
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onTldPreset('all')}>
                  All
                </button>
              </div>
            </div>

            <div className="tld-grid">
              {CORE_TLDS.map((item) => {
                const active = selectedTlds.has(item.ext);
                const best = getRankedOffersForTld(item.ext, {
                  rankMode,
                  enabledRegistrars,
                  liveVendorPrices,
                  includeConditionalPromos
                })[0];
                return (
                  <button
                    key={item.ext}
                    type="button"
                    className={`tld-pill ${active ? 'active' : ''}`}
                    onClick={() => onToggleTld(item.ext)}
                  >
                    <span className="font-mono">{item.ext}</span>
                    <span className="font-mono tabular" style={{ fontSize: 10.5, opacity: 0.85 }}>
                      {best ? formatMoney(best.initialCheckoutUsd, currency, fxRates) : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={expandFullDomains}
                onChange={(e) => onToggleExpandFullDomains(e.target.checked)}
              />
              <span>Also check selected extensions on full domains</span>
            </label>
          </div>

          <div className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <label htmlFor="rankModeSelect" style={{ fontSize: 12, fontWeight: 600, display: 'block' }}>
                  Rank Vendors By
                </label>
                <span className="font-mono text-muted" style={{ fontSize: 11 }}>
                  1 USD = {currency === 'JPY' ? Math.round(rate) : rate.toFixed(2)} {currency}
                </span>
              </div>
              <select
                id="rankModeSelect"
                className="select"
                value={rankMode}
                onChange={(e) => onRankModeChange(e.target.value)}
              >
                <option value="firstYear">Lowest 1st-Year Real Price</option>
                <option value="renewal">Lowest Annual Renewal</option>
                <option value="tco3">Lowest 3-Year Total</option>
                <option value="tco5">Lowest 5-Year Total</option>
              </select>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 7,
                fontSize: 12,
                cursor: 'pointer',
                paddingTop: 8,
                borderTop: '1px solid var(--border)'
              }}
            >
              <input
                type="checkbox"
                checked={includeConditionalPromos}
                onChange={(e) => onToggleConditionalPromos(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span>
                Include conditional 1st-domain / multi-yr promos
                <span className="text-faint" style={{ display: 'block', fontSize: 11 }}>
                  Off by default so real bulk prices show instead of $1 single-domain traps.
                </span>
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Progress & KPIs */}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className={`dot ${
                stats.total === 0
                  ? 'dot-slate'
                  : stats.checking > 0
                  ? 'dot-blue dot-pulse'
                  : 'dot-green'
              }`}
            />
            <span className="text-muted">
              {stats.total === 0
                ? 'No domains queued yet'
                : isPaused
                ? `Paused (${stats.done}/${stats.total})`
                : stats.checking > 0
                ? `Checking authoritative RDAP & DNS... ${stats.done}/${stats.total} (${pct}%)`
                : `Checked ${stats.total}/${stats.total} domain(s)`}
            </span>
          </div>
          <span className="font-mono text-muted">
            Speed: <strong>{stats.rate}/s</strong>
          </span>
        </div>

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label text-muted">Total Queued</div>
            <div className="kpi-val font-mono tabular">{stats.total}</div>
          </div>
          <div className="kpi-card emerald">
            <div className="kpi-label">Available</div>
            <div className="kpi-val font-mono tabular">{stats.available}</div>
          </div>
          <div className="kpi-card rose">
            <div className="kpi-label">Taken</div>
            <div className="kpi-val font-mono tabular">{stats.taken}</div>
          </div>
          <div className="kpi-card blue">
            <div className="kpi-label">Best Real Total (Available)</div>
            <div className="kpi-val font-mono tabular">
              {formatMoney(stats.bestAvailUsdSum, currency, fxRates)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
