import React from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';

export function ScanHistory({ history, onLoadScan, onDeleteHistory }) {
  return (
    <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 18 }}>Saved Scan History</h2>
        <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 12.5 }}>
          Completed bulk checks are persisted in MongoDB (or local store fallback) so you can reload past searches anytime.
        </p>
      </div>

      {history.length === 0 ? (
        <div className="subtle-box" style={{ padding: 40, textAlign: 'center' }}>
          <History size={24} className="text-muted" style={{ marginBottom: 8 }} />
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>No Saved Scans Yet</h3>
          <p className="text-muted" style={{ margin: 0, fontSize: 12.5 }}>
            Run a bulk domain check and it will automatically appear here.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {history.map((item) => (
            <div
              key={item._id}
              className="subtle-box"
              style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{item.title}</strong>
                  <span className="badge badge-available font-mono">{item.availableCount} available</span>
                  <span className="badge badge-taken font-mono">{item.takenCount} taken</span>
                </div>
                <div className="font-mono text-muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                  {new Date(item.createdAt).toLocaleString()} •{' '}
                  {(item.domains || [])
                    .slice(0, 4)
                    .map((d) => d.domain)
                    .join(', ')}
                  {item.domainsCount > 4 ? ` +${item.domainsCount - 4} more` : ''}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-sm btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => onLoadScan(item)}>
                  <RotateCcw size={12} /> Reload Domains
                </button>
                <button type="button" className="btn btn-sm btn-soft-danger" onClick={() => onDeleteHistory(item._id)}>
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
