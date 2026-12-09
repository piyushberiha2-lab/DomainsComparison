import React, { useMemo, useState } from 'react';
import { RefreshCw, Copy, ExternalLink } from 'lucide-react';
import { CORE_TLDS, REGISTRARS } from '@shared/catalog.js';
import { buildCheckoutUrl, getMinYearsForTld, getRankedOffersForTld } from '@shared/pricing.js';
import { copyText, formatMoney } from '../utils/format.js';

export function VendorMatrix({
  selectedTld,
  onSelectTld,
  targetDomain,
  customTldsSeen,
  enabledRegistrars,
  onToggleRegistrar,
  onRegistrarPreset,
  rankMode,
  liveVendorPrices,
  includeConditionalPromos,
  currency,
  fxRates,
  onSyncTld,
  onNotify
}) {
  const [perkFilters, setPerkFilters] = useState(new Set());

  const allTlds = useMemo(
    () => [...CORE_TLDS.map((c) => c.ext), ...Array.from(customTldsSeen)],
    [customTldsSeen]
  );

  const opts = useMemo(
    () => ({ rankMode, enabledRegistrars, liveVendorPrices, includeConditionalPromos }),
    [rankMode, enabledRegistrars, liveVendorPrices, includeConditionalPromos]
  );

  const allOffers = useMemo(() => getRankedOffersForTld(selectedTld, opts), [selectedTld, opts]);
  const bestFirst = useMemo(
    () => getRankedOffersForTld(selectedTld, { ...opts, rankMode: 'firstYear' })[0],
    [selectedTld, opts]
  );
  const bestRenew = useMemo(
    () => getRankedOffersForTld(selectedTld, { ...opts, rankMode: 'renewal' })[0],
    [selectedTld, opts]
  );
  const bestTco = useMemo(
    () => getRankedOffersForTld(selectedTld, { ...opts, rankMode: 'tco3' })[0],
    [selectedTld, opts]
  );

  const filteredOffers = useMemo(() => {
    return allOffers.filter((offer) => {
      for (const perk of perkFilters) {
        if (perk === 'zeroHike') {
          if (offer.hikePct > 15) return false;
        } else if (!offer.registrar.perks.includes(perk)) {
          return false;
        }
      }
      return true;
    });
  }, [allOffers, perkFilters]);

  const togglePerk = (perk) => {
    setPerkFilters((prev) => {
      const next = new Set(prev);
      if (next.has(perk)) next.delete(perk);
      else next.add(perk);
      return next;
    });
  };

  const checkoutDomain = targetDomain || `example${selectedTld}`;

  return (
    <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Real Price Comparison Across {enabledRegistrars.size} Vendors
            </h2>
            <span className="badge badge-checking font-mono">{selectedTld.toUpperCase()}</span>
            {targetDomain && <span className="badge badge-available font-mono">{targetDomain}</span>}
            {getMinYearsForTld(selectedTld) === 2 && (
              <span className="badge badge-error font-mono">2-Year Minimum Registration</span>
            )}
          </div>
          <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
            Live Porkbun API + curated 2026 rates for 1st-year checkout, annual renewal, 3-year &amp; 5-year TCO.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm btn-soft-emerald"
            onClick={() => onSyncTld(selectedTld)}
          >
            <RefreshCw size={12} /> Refresh {selectedTld} Live
          </button>
          {[
            { id: 'Free WHOIS Privacy', label: 'Free WHOIS' },
            { id: 'Free SSL', label: 'Free SSL' },
            { id: 'zeroHike', label: 'Low Renewal Hike (≤15%)' }
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${perkFilters.has(p.id) ? 'btn-primary' : ''}`}
              style={perkFilters.has(p.id) ? { padding: '5px 10px', fontSize: 12 } : {}}
              onClick={() => togglePerk(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Vendor Customization */}
      <details className="subtle-box">
        <summary style={{ cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}>
          Customize Active Vendors ({enabledRegistrars.size}/{REGISTRARS.length} enabled)
        </summary>
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" className="btn btn-sm btn-primary" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => onRegistrarPreset('top10')}>
              My 10 Vendors
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onRegistrarPreset('all')}>
              All {REGISTRARS.length}
            </button>
            <button type="button" className="btn btn-sm btn-soft-emerald" onClick={() => onRegistrarPreset('notraps')}>
              Honest Renewals (No Traps)
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onRegistrarPreset('india')}>
              India &amp; Global
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {REGISTRARS.map((reg) => {
              const enabled = enabledRegistrars.has(reg.id);
              return (
                <button
                  key={reg.id}
                  type="button"
                  className={`btn btn-sm ${enabled ? '' : 'text-faint'}`}
                  style={{
                    borderColor: enabled ? 'var(--primary)' : 'var(--border)',
                    opacity: enabled ? 1 : 0.55
                  }}
                  onClick={() => onToggleRegistrar(reg.id)}
                >
                  <span
                    className="monogram font-mono"
                    style={{ background: reg.badgeColor, width: 18, height: 18, fontSize: 9 }}
                  >
                    {reg.monogram}
                  </span>
                  <span>{reg.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </details>

      {/* Extension Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {allTlds.map((ext) => {
          const active = selectedTld === ext;
          const best = getRankedOffersForTld(ext, opts)[0];
          return (
            <button
              key={ext}
              type="button"
              className={`btn btn-sm font-mono ${active ? 'btn-dark' : ''}`}
              onClick={() => onSelectTld(ext)}
            >
              <span>{ext}</span>
              {best && (
                <span style={{ opacity: 0.75, fontSize: 11 }}>
                  {formatMoney(best.initialCheckoutUsd, currency, fxRates)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 3 Spotlight Cards */}
      {bestFirst && bestRenew && bestTco && (
        <div className="spotlight-grid">
          {[
            {
              title: 'Lowest 1st-Year Real Price',
              offer: bestFirst,
              metric: formatMoney(bestFirst.initialCheckoutUsd, currency, fxRates),
              sub: bestFirst.minYears === 2 ? '2-Year Min Total' : '1-Year Checkout',
              tone: 'emerald'
            },
            {
              title: 'Lowest Annual Renewal',
              offer: bestRenew,
              metric: `${formatMoney(bestRenew.renewUsd, currency, fxRates)}/yr`,
              sub: bestRenew.sourceLabel,
              tone: 'blue'
            },
            {
              title: 'Lowest 3-Year Total',
              offer: bestTco,
              metric: formatMoney(bestTco.tco3Usd, currency, fxRates),
              sub: `5-Yr: ${formatMoney(bestTco.tco5Usd, currency, fxRates)}`,
              tone: 'indigo'
            }
          ].map((c) => (
            <div key={c.title} className={`spotlight-card ${c.tone}`}>
              <div style={{ fontSize: 12, fontWeight: 600 }} className="text-muted">
                {c.title}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                <strong style={{ fontSize: 16 }}>{c.offer.registrar.name}</strong>
                <strong className="font-mono tabular" style={{ fontSize: 18 }}>
                  {c.metric}
                </strong>
              </div>
              <div
                className="font-mono text-muted"
                style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginTop: 6 }}
              >
                <span>{c.sub}</span>
                <span>Renew: {formatMoney(c.offer.renewUsd, currency, fxRates)}/yr</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full Matrix Table */}
      <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 12 }}>
        <table>
          <thead>
            <tr>
              <th>Vendor</th>
              <th>Real Checkout</th>
              <th>Annual Renewal</th>
              <th>3-Yr / 5-Yr Total</th>
              <th>Source &amp; Perks</th>
              <th>Coupon / Note</th>
              <th style={{ textAlign: 'right' }}>Checkout</th>
            </tr>
          </thead>
          <tbody>
            {filteredOffers.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-muted" style={{ textAlign: 'center', padding: 32 }}>
                  No vendors match the selected filters for {selectedTld}.
                </td>
              </tr>
            ) : (
              filteredOffers.map((offer, idx) => (
                <tr
                  key={offer.registrar.id}
                  style={idx === 0 ? { background: 'var(--emerald-soft)' } : undefined}
                >
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="monogram font-mono" style={{ background: offer.registrar.badgeColor }}>
                        {offer.registrar.monogram}
                      </span>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong>{offer.registrar.name}</strong>
                          {idx === 0 && <span className="badge badge-available font-mono">#1 BEST</span>}
                          {idx === 1 && <span className="badge badge-neutral font-mono">#2</span>}
                          {idx === 2 && <span className="badge badge-neutral font-mono">#3</span>}
                        </div>
                        <div className="text-muted" style={{ fontSize: 12 }}>
                          {offer.registrar.categoryTag}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="font-mono">
                    <strong className="text-emerald tabular" style={{ fontSize: 14 }}>
                      {formatMoney(offer.initialCheckoutUsd, currency, fxRates)}
                    </strong>
                    <div className="text-faint" style={{ fontSize: 11 }}>
                      {offer.minYears === 2
                        ? '2-Yr Total'
                        : offer.usingCondPromo
                        ? `Conditional (Std ${formatMoney(offer.stdFirstUsd, currency, fxRates)})`
                        : '1-Yr Standard'}
                    </div>
                  </td>

                  <td className="font-mono">
                    <strong className="tabular">
                      {formatMoney(offer.renewUsd, currency, fxRates)}/yr
                    </strong>
                    <div
                      className={offer.hikePct > 35 ? 'text-amber' : 'text-faint'}
                      style={{ fontSize: 11 }}
                    >
                      {offer.hikePct <= 0 ? '0% hike' : `+${offer.hikePct}% vs Year 1`}
                    </div>
                  </td>

                  <td className="font-mono tabular">
                    <strong>{formatMoney(offer.tco3Usd, currency, fxRates)}</strong>
                    <div className="text-faint" style={{ fontSize: 11 }}>
                      5-Yr: {formatMoney(offer.tco5Usd, currency, fxRates)}
                    </div>
                  </td>

                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      <span
                        className={`badge font-mono ${
                          offer.priceConfidence === 'live'
                            ? 'badge-available'
                            : offer.priceConfidence === 'estimated'
                            ? 'badge-error'
                            : 'badge-neutral'
                        }`}
                      >
                        {offer.sourceLabel}
                      </span>
                      {offer.registrar.perks.map((p) => (
                        <span key={p} className="badge badge-neutral">
                          {p}
                        </span>
                      ))}
                    </div>
                    {offer.registrar.renewalWarning && (
                      <div className="text-amber" style={{ fontSize: 11.5, marginTop: 4 }}>
                        {offer.registrar.renewalWarning}
                      </div>
                    )}
                  </td>

                  <td>
                    <button
                      type="button"
                      className="btn btn-sm font-mono"
                      onClick={async () => {
                        await copyText(offer.code);
                        onNotify(`Copied ${offer.code}`);
                      }}
                    >
                      {offer.code} <Copy size={11} />
                    </button>
                  </td>

                  <td style={{ textAlign: 'right' }}>
                    <a
                      href={buildCheckoutUrl(offer.registrar, checkoutDomain)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm btn-primary"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                    >
                      Visit <ExternalLink size={11} />
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
