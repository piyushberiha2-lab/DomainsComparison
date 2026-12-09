import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, Clock, Copy, ExternalLink, Flame, Tag } from 'lucide-react';
import { CORE_TLDS, DEFAULT_VENDOR_IDS, REGISTRARS } from '@shared/catalog.js';
import { copyText, formatMoney } from '../utils/format.js';

export function formatRemainingTime(expiresAtIso, nowMs) {
  const diff = new Date(expiresAtIso).getTime() - nowMs;
  if (!Number.isFinite(diff) || diff <= 0) {
    return { expired: true, urgent: false, label: 'Expired', ms: 0 };
  }

  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n) => String(n).padStart(2, '0');
  const label =
    days > 0
      ? `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s left`
      : `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s left`;

  return {
    expired: false,
    urgent: diff < 12 * 60 * 60 * 1000,
    label,
    ms: diff
  };
}

export function DealsSection({
  deals,
  liveVendorStatus,
  nowMs,
  currency,
  fxRates,
  liveAlertsEnabled,
  onToggleLiveAlerts,
  onNotify,
  resetSignal = 0
}) {
  const [extFilter, setExtFilter] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [flashOnly, setFlashOnly] = useState(false);
  const [liveApiOnly, setLiveApiOnly] = useState(false);

  useEffect(() => {
    if (resetSignal > 0) {
      setExtFilter('all');
      setVendorFilter('all');
      setFlashOnly(false);
      setLiveApiOnly(false);
    }
  }, [resetSignal]);

  // Pre-filter by extension/flash/liveApi so the right-side vendor list shows matching counts
  const baseFiltered = useMemo(() => {
    return deals.filter((deal) => {
      if (extFilter !== 'all' && !deal.extensions.includes(extFilter)) return false;
      if (flashOnly && !deal.isFlash) return false;
      if (liveApiOnly && !deal.isLiveApi) return false;
      return true;
    });
  }, [deals, extFilter, flashOnly, liveApiOnly]);

  const vendorCounts = useMemo(() => {
    const counts = new Map();
    for (const d of baseFiltered) {
      counts.set(d.vendorId, (counts.get(d.vendorId) || 0) + 1);
    }
    return counts;
  }, [baseFiltered]);

  const orderedVendors = useMemo(() => {
    const preferred = REGISTRARS.filter((r) => DEFAULT_VENDOR_IDS.includes(r.id));
    const extras = REGISTRARS.filter((r) => !DEFAULT_VENDOR_IDS.includes(r.id) && (vendorCounts.get(r.id) || 0) > 0);
    return [...preferred, ...extras].sort(
      (a, b) => (vendorCounts.get(b.id) || 0) - (vendorCounts.get(a.id) || 0)
    );
  }, [vendorCounts]);

  const filteredDeals = useMemo(() => {
    if (vendorFilter === 'all') return baseFiltered;
    return baseFiltered.filter((d) => d.vendorId === vendorFilter);
  }, [baseFiltered, vendorFilter]);

  const groupedByVendor = useMemo(() => {
    const groups = new Map();
    for (const deal of filteredDeals) {
      if (!groups.has(deal.vendorId)) {
        groups.set(deal.vendorId, {
          vendorId: deal.vendorId,
          vendorName: deal.vendorName,
          badgeColor: deal.badgeColor,
          monogram: deal.monogram,
          hasLiveApi: false,
          items: []
        });
      }
      const g = groups.get(deal.vendorId);
      if (deal.isLiveApi) g.hasLiveApi = true;
      g.items.push(deal);
    }
    return Array.from(groups.values()).sort((a, b) => {
      if (a.hasLiveApi !== b.hasLiveApi) return a.hasLiveApi ? -1 : 1;
      return b.items.length - a.items.length;
    });
  }, [filteredDeals]);

  const urgentCount = useMemo(
    () => deals.filter((d) => !formatRemainingTime(d.expiresAt, nowMs).expired && formatRemainingTime(d.expiresAt, nowMs).urgent).length,
    [deals, nowMs]
  );

  return (
    <section id="dealsSectionAnchor" className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header Row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Real-Time Domain Deals &amp; Promo Alerts</h2>
            <span className="badge badge-available font-mono">{deals.length} Active Offers</span>
            {urgentCount > 0 && (
              <span className="badge badge-error font-mono">
                <Flame size={11} /> {urgentCount} Ending &lt;12h
              </span>
            )}
          </div>
          <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
            Select a vendor on the right or browse all vendor offers below with live countdowns and redeem codes.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${liveAlertsEnabled ? 'btn-soft-emerald' : ''}`}
            onClick={onToggleLiveAlerts}
          >
            {liveAlertsEnabled ? <BellRing size={13} /> : <Bell size={13} />}
            <span>{liveAlertsEnabled ? 'Real-Time Alerts: ON' : 'Real-Time Alerts: OFF'}</span>
          </button>

          <button
            type="button"
            className={`btn btn-sm ${liveApiOnly ? 'btn-dark' : ''}`}
            onClick={() => setLiveApiOnly((v) => !v)}
          >
            Live API Offers Only
          </button>

          <button
            type="button"
            className={`btn btn-sm ${flashOnly ? 'btn-dark' : ''}`}
            onClick={() => setFlashOnly((v) => !v)}
          >
            <Flame size={13} /> Flash Deals Only
          </button>
        </div>
      </div>

      {/* Top Split: Left = Extensions & Live Feed Status, Right = Vendor Names Directory */}
      <div className="deals-top-split">
        {/* LEFT: Extension Filters + Feed Status */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 12.5 }}>Filter by Extension</strong>
              {extFilter !== 'all' && (
                <button type="button" className="btn btn-sm" onClick={() => setExtFilter('all')}>
                  Reset Extension
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm font-mono ${extFilter === 'all' ? 'btn-dark' : ''}`}
                onClick={() => setExtFilter('all')}
              >
                All TLDs
              </button>
              {CORE_TLDS.map((t) => (
                <button
                  key={t.ext}
                  type="button"
                  className={`btn btn-sm font-mono ${extFilter === t.ext ? 'btn-dark' : ''}`}
                  onClick={() => setExtFilter(t.ext)}
                >
                  {t.ext}
                </button>
              ))}
            </div>
          </div>

          {liveVendorStatus && (
            <div
              className="subtle-box font-mono"
              style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 11.5 }}
            >
              <strong>Live Feed Status:</strong>
              <span className={`badge ${liveVendorStatus.porkbun?.ok ? 'badge-available' : 'badge-error'}`}>
                Porkbun: {liveVendorStatus.porkbun?.ok ? `Live (${liveVendorStatus.porkbun.count})` : 'Pending'}
              </span>
              <span className={`badge ${liveVendorStatus.spaceship?.ok ? 'badge-available' : 'badge-neutral'}`}>
                Spaceship: {liveVendorStatus.spaceship?.ok ? `Live (${liveVendorStatus.spaceship.count})` : 'Baseline'}
              </span>
              <span className={`badge ${liveVendorStatus.dynadot?.ok ? 'badge-available' : 'badge-error'}`}>
                Dynadot: {liveVendorStatus.dynadot?.ok ? `Live (${liveVendorStatus.dynadot.count})` : 'Baseline'}
              </span>
              <span className={`badge ${liveVendorStatus.namecom?.ok ? 'badge-available' : 'badge-neutral'}`}>
                Name.com: {liveVendorStatus.namecom?.ok ? `Live (${liveVendorStatus.namecom.count})` : 'Baseline'}
              </span>
              <span className={`badge ${liveVendorStatus.cloudflare?.ok ? 'badge-available' : 'badge-neutral'}`}>
                Cloudflare: {liveVendorStatus.cloudflare?.ok ? `Live (${liveVendorStatus.cloudflare.count})` : 'Baseline'}
              </span>
            </div>
          )}
        </div>

        {/* RIGHT SIDE: Vendor Name Panel */}
        <div className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 12.5 }}>Vendors ({orderedVendors.length})</strong>
            <button
              type="button"
              className={`btn btn-sm ${vendorFilter === 'all' ? 'btn-dark' : ''}`}
              onClick={() => setVendorFilter('all')}
            >
              All Vendors ({baseFiltered.length})
            </button>
          </div>

          <div className="vendor-pill-grid">
            {orderedVendors.map((reg) => {
              const count = vendorCounts.get(reg.id) || 0;
              const active = vendorFilter === reg.id;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setVendorFilter(active ? 'all' : reg.id)}
                  className={`btn btn-sm ${active ? 'btn-dark' : ''}`}
                  style={{
                    justifyContent: 'space-between',
                    width: '100%',
                    opacity: count === 0 ? 0.5 : 1
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span
                      className="monogram font-mono"
                      style={{ background: reg.badgeColor, width: 18, height: 18, fontSize: 9 }}
                    >
                      {reg.monogram}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{reg.name}</span>
                  </span>
                  <span className="count-badge font-mono tabular">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* BELOW: All Offers Grouped Under Each Vendor Name */}
      {groupedByVendor.length === 0 ? (
        <div className="subtle-box" style={{ padding: 36, textAlign: 'center' }}>
          <Tag size={22} className="text-muted" style={{ marginBottom: 6 }} />
          <div style={{ fontWeight: 600 }}>No active offers match the selected extension or vendor filter.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {groupedByVendor.map((group) => (
            <div key={group.vendorId} className="vendor-group-section">
              <div className="vendor-group-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="monogram font-mono" style={{ background: group.badgeColor }}>
                    {group.monogram}
                  </span>
                  <strong style={{ fontSize: 15 }}>{group.vendorName}</strong>
                  {group.hasLiveApi && (
                    <span className="badge badge-available font-mono" style={{ fontSize: 10.5 }}>
                      LIVE API
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="badge badge-neutral font-mono">
                    {group.items.length} offer{group.items.length === 1 ? '' : 's'}
                  </span>
                  {vendorFilter !== 'all' && (
                    <button type="button" className="btn btn-sm" onClick={() => setVendorFilter('all')}>
                      Show All Vendors
                    </button>
                  )}
                </div>
              </div>

              <div className="buckets-grid" style={{ padding: 14 }}>
                {group.items.map((deal) => {
                  const countdown = formatRemainingTime(deal.expiresAt, nowMs);
                  const savePct =
                    deal.regularPriceUsd > deal.promoPriceUsd
                      ? Math.round(((deal.regularPriceUsd - deal.promoPriceUsd) / deal.regularPriceUsd) * 100)
                      : 0;

                  return (
                    <article
                      key={deal.id}
                      className="subtle-box"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 10,
                        borderColor: countdown.urgent ? 'var(--amber-border)' : 'var(--border)'
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <strong style={{ fontSize: 13.5 }}>{deal.title}</strong>
                          <span
                            className={`badge font-mono tabular ${
                              countdown.expired
                                ? 'badge-taken'
                                : countdown.urgent
                                ? 'badge-error'
                                : 'badge-available'
                            }`}
                          >
                            <Clock size={11} />
                            <span>{countdown.label}</span>
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {deal.extensions.map((ext) => (
                            <span key={ext} className="badge badge-checking font-mono">
                              {ext}
                            </span>
                          ))}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'baseline',
                            flexWrap: 'wrap',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'var(--surface)',
                            border: '1px solid var(--border)'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                            <strong className="font-mono text-emerald tabular" style={{ fontSize: 19 }}>
                              {formatMoney(deal.promoPriceUsd, currency, fxRates)}
                            </strong>
                            {deal.regularPriceUsd > deal.promoPriceUsd && (
                              <span
                                className="font-mono text-faint tabular"
                                style={{ fontSize: 12.5, textDecoration: 'line-through' }}
                              >
                                {formatMoney(deal.regularPriceUsd, currency, fxRates)}
                              </span>
                            )}
                            {savePct > 0 && (
                              <span className="badge badge-available font-mono">-{savePct}%</span>
                            )}
                          </div>
                          <span className="font-mono text-muted" style={{ fontSize: 11.5 }}>
                            Renew: {formatMoney(deal.renewPriceUsd, currency, fxRates)}/yr
                          </span>
                        </div>

                        <p className="text-muted" style={{ margin: 0, fontSize: 12 }}>
                          {deal.condition}
                        </p>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          paddingTop: 8,
                          borderTop: '1px solid var(--border)'
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-sm font-mono"
                          style={{ borderStyle: 'dashed' }}
                          onClick={async () => {
                            await copyText(deal.redeemCode);
                            onNotify(`Copied redeem code: ${deal.redeemCode}`);
                          }}
                        >
                          <span>
                            Code: <strong>{deal.redeemCode}</strong>
                          </span>
                          <Copy size={12} />
                        </button>

                        <a
                          href={deal.claimUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-primary"
                          style={{ padding: '6px 12px', fontSize: 12 }}
                        >
                          Claim Offer <ExternalLink size={11} />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
