import React, { useMemo } from 'react';
import { Download, Trash2, ExternalLink, X } from 'lucide-react';
import { buildCheckoutUrl, optimizeSplitCart } from '@shared/pricing.js';
import { downloadTextFile, formatMoney } from '../utils/format.js';

export function SplitCart({
  cartDomains,
  rankMode,
  enabledRegistrars,
  liveVendorPrices,
  includeConditionalPromos,
  currency,
  fxRates,
  onRemoveDomain,
  onClearCart,
  onNotify
}) {
  const plan = useMemo(
    () =>
      optimizeSplitCart(cartDomains, {
        rankMode,
        enabledRegistrars,
        liveVendorPrices,
        includeConditionalPromos
      }),
    [cartDomains, rankMode, enabledRegistrars, liveVendorPrices, includeConditionalPromos]
  );

  const handleExport = (format) => {
    if (cartDomains.length === 0) return;

    const flatRows = plan.vendorBuckets.flatMap((b) =>
      b.items.map((it) => ({
        domain: it.domain,
        tld: it.offer.tld,
        registrar: b.registrar.name,
        initialUsd: it.offer.initialCheckoutUsd,
        renewUsd: it.offer.renewUsd,
        tco3Usd: it.offer.tco3Usd,
        tco5Usd: it.offer.tco5Usd,
        source: it.offer.sourceLabel
      }))
    );

    if (format === 'json') {
      downloadTextFile('tldscout-cart.json', JSON.stringify(flatRows, null, 2), 'application/json');
    } else if (format === 'md') {
      const lines = [
        '# TLDScout Pro — Split Cart Plan',
        '',
        `- **Domains**: ${plan.count}`,
        `- **Split Initial Total**: ${formatMoney(plan.splitInitialTotal, currency, fxRates)}`,
        `- **3-Year TCO**: ${formatMoney(plan.splitTco3Total, currency, fxRates)}`,
        `- **5-Year TCO**: ${formatMoney(plan.splitTco5Total, currency, fxRates)}`,
        '',
        '| Domain | Registrar | Initial | Annual Renewal | 3-Yr Total | Source |',
        '|---|---|---:|---:|---:|---|',
        ...flatRows.map(
          (r) =>
            `| \`${r.domain}\` | ${r.registrar} | ${formatMoney(r.initialUsd, currency, fxRates)} | ${formatMoney(
              r.renewUsd,
              currency,
              fxRates
            )} | ${formatMoney(r.tco3Usd, currency, fxRates)} | ${r.source} |`
        )
      ];
      downloadTextFile('tldscout-cart.md', lines.join('\n'), 'text/markdown');
    } else {
      const csv = [
        'Domain,TLD,Best_Registrar,Initial_USD,Annual_Renewal_USD,TCO_3Yr_USD,TCO_5Yr_USD,Source',
        ...flatRows.map(
          (r) =>
            `"${r.domain}","${r.tld}","${r.registrar}",${r.initialUsd},${r.renewUsd},${r.tco3Usd},${r.tco5Usd},"${r.source}"`
        )
      ].join('\n');
      downloadTextFile('tldscout-cart.csv', csv, 'text/csv');
    }
    onNotify(`Downloaded tldscout-cart.${format}`);
  };

  return (
    <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Multi-Vendor Split Cart Optimizer</h2>
          <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
            Persisted in database. Routes each domain to its cheapest registrar and computes savings vs single-vendor checkout.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn btn-sm" disabled={cartDomains.length === 0} onClick={() => handleExport('csv')}>
            <Download size={12} /> CSV
          </button>
          <button type="button" className="btn btn-sm" disabled={cartDomains.length === 0} onClick={() => handleExport('json')}>
            <Download size={12} /> JSON
          </button>
          <button type="button" className="btn btn-sm" disabled={cartDomains.length === 0} onClick={() => handleExport('md')}>
            <Download size={12} /> Markdown
          </button>
          <button type="button" className="btn btn-sm btn-soft-danger" disabled={cartDomains.length === 0} onClick={onClearCart}>
            <Trash2 size={12} /> Clear Cart
          </button>
        </div>
      </div>

      {cartDomains.length === 0 ? (
        <div className="subtle-box" style={{ padding: 40, textAlign: 'center' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Your Split Cart is Empty</h3>
          <p className="text-muted" style={{ margin: 0, fontSize: 12.5 }}>
            Click <strong>+ Cart</strong> next to any available domain in Bulk Results, or click{' '}
            <strong>+ Add All Available to Cart</strong>.
          </p>
        </div>
      ) : (
        <>
          <div className="spotlight-grid">
            <div className="spotlight-card emerald">
              <div style={{ fontSize: 12, fontWeight: 600 }}>Optimal Split Initial Total</div>
              <div className="font-mono tabular" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                {formatMoney(plan.splitInitialTotal, currency, fxRates)}
              </div>
              <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
                {plan.count} domain(s) across {plan.vendorBuckets.length} vendor(s)
              </div>
            </div>

            <div className="spotlight-card blue">
              <div style={{ fontSize: 12, fontWeight: 600 }}>3-Year &amp; 5-Year TCO</div>
              <div className="font-mono tabular" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                {formatMoney(plan.splitTco3Total, currency, fxRates)}
              </div>
              <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
                5-Yr Total: {formatMoney(plan.splitTco5Total, currency, fxRates)}
              </div>
            </div>

            <div className="spotlight-card indigo">
              <div style={{ fontSize: 12, fontWeight: 600 }}>Estimated Split Savings</div>
              <div className="font-mono tabular" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                {formatMoney(plan.savingsVsHighestSingle, currency, fxRates)}
              </div>
              <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
                {plan.cheapestSingle
                  ? `Saves ${formatMoney(plan.savingsVsCheapestSingle, currency, fxRates)} vs ${plan.cheapestSingle.registrar.name}`
                  : 'Across mixed extensions'}
              </div>
            </div>
          </div>

          <div className="buckets-grid">
            {plan.vendorBuckets.map((bucket) => (
              <div key={bucket.registrar.id} className="subtle-box" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: 10,
                    borderBottom: '1px solid var(--border)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="monogram font-mono" style={{ background: bucket.registrar.badgeColor }}>
                      {bucket.registrar.monogram}
                    </span>
                    <div>
                      <strong>{bucket.registrar.name}</strong>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        {bucket.items.length} domain(s)
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular" style={{ textAlign: 'right' }}>
                    <strong className="text-emerald">
                      {formatMoney(bucket.subtotalInitial, currency, fxRates)}
                    </strong>
                    <div className="text-muted" style={{ fontSize: 11 }}>
                      3-Yr: {formatMoney(bucket.subtotalTco3, currency, fxRates)}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {bucket.items.map((it) => (
                    <div
                      key={it.domain}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        fontSize: 12.5
                      }}
                    >
                      <strong className="font-mono">{it.domain}</strong>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <strong className="font-mono text-emerald tabular">
                          {formatMoney(it.offer.initialCheckoutUsd, currency, fxRates)}
                        </strong>
                        <a
                          href={buildCheckoutUrl(bucket.registrar, it.domain)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary"
                          style={{ fontWeight: 600, textDecoration: 'none', fontSize: 12 }}
                        >
                          Buy <ExternalLink size={11} />
                        </a>
                        <button
                          type="button"
                          onClick={() => onRemoveDomain(it.domain)}
                          title="Remove from cart"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            color: 'var(--text-faint)'
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
