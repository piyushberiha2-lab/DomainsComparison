import React, { useMemo, useState } from 'react';
import { Search, RotateCcw, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import { buildCheckoutUrl, getRankedOffersForTld } from '@shared/pricing.js';
import { formatMoney } from '../utils/format.js';

export function ResultsTable({
  results,
  expandAllRows,
  rankMode,
  enabledRegistrars,
  liveVendorPrices,
  includeConditionalPromos,
  currency,
  fxRates,
  cartSet,
  onToggleCart,
  onInspect,
  onRetryDomain
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [tldFilter, setTldFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('order');
  const [expandedRows, setExpandedRows] = useState(new Set());

  const tldsInResults = useMemo(() => {
    const s = new Set();
    results.forEach((r) => s.add(r.tld));
    return Array.from(s).sort();
  }, [results]);

  const enrichedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = [];

    for (const row of results) {
      if (statusFilter !== 'all' && row.status !== statusFilter) continue;
      if (tldFilter !== 'all' && row.tld !== tldFilter) continue;
      if (q && !row.domain.includes(q)) continue;

      const ranked = getRankedOffersForTld(row.tld, {
        rankMode,
        enabledRegistrars,
        liveVendorPrices,
        includeConditionalPromos
      });
      list.push({ ...row, ranked, best: ranked[0] || null });
    }

    list.sort((a, b) => {
      if (sortBy === 'availableFirst') {
        const rank = (s) => (s === 'available' ? 0 : s === 'checking' ? 1 : s === 'error' ? 2 : 3);
        if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
        return a.order - b.order;
      }
      if (sortBy === 'priceAsc') {
        return (a.best?.initialCheckoutUsd ?? 9999) - (b.best?.initialCheckoutUsd ?? 9999);
      }
      if (sortBy === 'tcoAsc') {
        return (a.best?.tco3Usd ?? 9999) - (b.best?.tco3Usd ?? 9999);
      }
      if (sortBy === 'alpha') return a.domain.localeCompare(b.domain);
      return a.order - b.order;
    });

    return list;
  }, [
    results,
    statusFilter,
    tldFilter,
    searchQuery,
    sortBy,
    rankMode,
    enabledRegistrars,
    liveVendorPrices,
    includeConditionalPromos
  ]);

  const toggleRow = (domain) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      return next;
    });
  };

  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <div className="table-toolbar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[
            { id: 'all', label: 'All' },
            { id: 'available', label: 'Available' },
            { id: 'taken', label: 'Taken' },
            { id: 'error', label: 'Errors' }
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`btn btn-sm ${statusFilter === pill.id ? 'btn-dark' : ''}`}
              onClick={() => setStatusFilter(pill.id)}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <input
            type="text"
            className="input font-mono"
            placeholder="Filter domains..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select
            className="select font-mono"
            value={tldFilter}
            onChange={(e) => setTldFilter(e.target.value)}
          >
            <option value="all">All Extensions</option>
            {tldsInResults.map((ext) => (
              <option key={ext} value={ext}>
                {ext}
              </option>
            ))}
          </select>
          <select className="select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="order">Sort: Input Order</option>
            <option value="availableFirst">Sort: Available First</option>
            <option value="priceAsc">Sort: Lowest 1st Year</option>
            <option value="tcoAsc">Sort: Lowest 3-Yr Total</option>
            <option value="alpha">Sort: A–Z</option>
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Domain</th>
              <th>Status &amp; Confidence</th>
              <th>#1 Best Real Deal</th>
              <th>Other Vendors (Real Checkout)</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {enrichedRows.map((row) => {
              const best = row.best;
              const otherOffers = row.ranked.slice(1, 6);
              const inCart = cartSet.has(row.domain);
              const isExpanded = expandAllRows || expandedRows.has(row.domain);

              return (
                <React.Fragment key={row.domain}>
                  <tr>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="font-mono" style={{ fontWeight: 600 }}>
                          {row.domain}
                        </span>
                        <span className="badge badge-neutral font-mono">{row.tld}</span>
                        {best?.minYears === 2 && (
                          <span className="badge badge-error font-mono">2-Yr Min</span>
                        )}
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div>
                          {row.status === 'checking' && (
                            <span className="badge badge-checking">
                              <span className="dot dot-blue dot-pulse" /> Checking
                            </span>
                          )}
                          {row.status === 'available' && (
                            <span className="badge badge-available">
                              <span className="dot dot-green" /> Available
                            </span>
                          )}
                          {row.status === 'taken' && (
                            <span className="badge badge-taken">Taken</span>
                          )}
                          {row.status === 'error' && (
                            <span className="badge badge-error">Lookup Error</span>
                          )}
                        </div>
                        <span className="font-mono text-faint" style={{ fontSize: 11 }}>
                          {row.sourceLabel}
                        </span>
                      </div>
                    </td>

                    <td>
                      {best ? (
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                          <span
                            className="monogram font-mono"
                            style={{ background: best.registrar.badgeColor, marginTop: 2 }}
                          >
                            {best.registrar.monogram}
                          </span>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong>{best.registrar.name}</strong>
                              <span className="font-mono text-emerald tabular" style={{ fontWeight: 700 }}>
                                {formatMoney(best.initialCheckoutUsd, currency, fxRates)}
                              </span>
                              {best.priceConfidence === 'estimated' && (
                                <span className="badge badge-error font-mono" style={{ fontSize: 10 }}>
                                  Est.
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-muted" style={{ fontSize: 11 }}>
                              Renew: {formatMoney(best.renewUsd, currency, fxRates)}/yr • 3Y:{' '}
                              {formatMoney(best.tco3Usd, currency, fxRates)}
                            </div>
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        {otherOffers.map((off) => (
                          <a
                            key={off.registrar.id}
                            href={buildCheckoutUrl(off.registrar, row.domain)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="vendor-chip"
                            title={`Renew: ${formatMoney(off.renewUsd, currency, fxRates)}/yr • 3-Yr: ${formatMoney(
                              off.tco3Usd,
                              currency,
                              fxRates
                            )} (${off.sourceLabel})`}
                          >
                            <span>{off.registrar.name}</span>
                            <strong className="font-mono tabular">
                              {formatMoney(off.initialCheckoutUsd, currency, fxRates)}
                            </strong>
                          </a>
                        ))}

                        <button
                          type="button"
                          className={`btn btn-sm ${isExpanded ? 'btn-dark' : ''}`}
                          onClick={() => toggleRow(row.domain)}
                        >
                          {isExpanded ? (
                            <>
                              Hide Vendors <ChevronUp size={12} />
                            </>
                          ) : (
                            <>
                              All {row.ranked.length} Vendors <ChevronDown size={12} />
                            </>
                          )}
                        </button>
                      </div>
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {row.status === 'error' && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onRetryDomain(row.domain)}
                          >
                            <RotateCcw size={12} /> Retry
                          </button>
                        )}
                        {row.status === 'available' && best && (
                          <>
                            <a
                              href={buildCheckoutUrl(best.registrar, row.domain)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-sm btn-primary"
                              style={{ padding: '5px 10px', fontSize: 12 }}
                            >
                              Buy <ExternalLink size={11} />
                            </a>
                            <button
                              type="button"
                              className={`btn btn-sm ${inCart ? 'btn-emerald' : 'btn-soft-emerald'}`}
                              onClick={() => onToggleCart(row.domain)}
                            >
                              {inCart ? '✓ Saved' : '+ Cart'}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onInspect(row.domain)}
                        >
                          WHOIS
                        </button>
                      </div>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr>
                      <td colSpan={5} style={{ background: 'var(--surface-subtle)' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                            <strong>
                              All {row.ranked.length} Vendors for{' '}
                              <code className="font-mono text-primary">{row.domain}</code>
                            </strong>
                            <span className="font-mono text-muted">1st-Yr • Renewal • 3-Yr &amp; 5-Yr TCO</span>
                          </div>
                          <div className="expanded-grid">
                            {row.ranked.map((off, idx) => (
                              <div key={off.registrar.id} className={`vendor-card ${idx === 0 ? 'winner' : ''}`}>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span
                                      className="monogram font-mono"
                                      style={{
                                        background: off.registrar.badgeColor,
                                        width: 20,
                                        height: 20,
                                        fontSize: 9
                                      }}
                                    >
                                      {off.registrar.monogram}
                                    </span>
                                    <strong style={{ fontSize: 12.5 }}>{off.registrar.name}</strong>
                                    {off.isLiveApi && (
                                      <span className="badge badge-available font-mono" style={{ fontSize: 9.5 }}>
                                        LIVE
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                                    Renew: <strong>{formatMoney(off.renewUsd, currency, fxRates)}</strong>/yr • 3Y:{' '}
                                    {formatMoney(off.tco3Usd, currency, fxRates)} • 5Y:{' '}
                                    {formatMoney(off.tco5Usd, currency, fxRates)}
                                  </div>
                                </div>
                                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                  <div
                                    className={`font-mono tabular ${idx === 0 ? 'text-emerald' : ''}`}
                                    style={{ fontWeight: 700, fontSize: 14 }}
                                  >
                                    {formatMoney(off.initialCheckoutUsd, currency, fxRates)}
                                  </div>
                                  <a
                                    href={buildCheckoutUrl(off.registrar, row.domain)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-primary"
                                    style={{ fontSize: 11, fontWeight: 600, textDecoration: 'none' }}
                                  >
                                    Visit ↗
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {enrichedRows.length === 0 && (
        <div style={{ padding: '44px 20px', textAlign: 'center' }}>
          <div
            style={{
              width: 40,
              height: 40,
              margin: '0 auto 10px',
              borderRadius: 999,
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Search size={18} className="text-muted" />
          </div>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>
            {results.length === 0
              ? 'Enter Domains Above to Check Availability & Real Vendor Prices'
              : 'No Domains Match Current Filter'}
          </h3>
          <p className="text-muted" style={{ margin: 0, fontSize: 12.5 }}>
            {results.length === 0
              ? 'Paste full domains (e.g. smartlivingpath.com or restorelivingpath.info) above. Availability is verified via authoritative RDAP + DNS.'
              : 'Switch the status filter back to All or clear the search filter.'}
          </p>
        </div>
      )}
    </section>
  );
}
