import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Clock, Copy, Flame, X } from 'lucide-react';
import { CORE_TLDS, DEFAULT_VENDOR_IDS, REGISTRARS, getActiveDeals } from '@shared/catalog.js';
import { buildTargetList } from '@shared/parser.js';
import { getRankedOffersForTld } from '@shared/pricing.js';
import { ApiClient } from './services/api.js';
import { copyText, formatMoney } from './utils/format.js';
import { Header } from './components/Header.jsx';
import { SearchPanel } from './components/SearchPanel.jsx';
import { ResultsTable } from './components/ResultsTable.jsx';
import { VendorMatrix } from './components/VendorMatrix.jsx';
import { SplitCart } from './components/SplitCart.jsx';
import { ScanHistory } from './components/ScanHistory.jsx';
import { DealsSection, formatRemainingTime } from './components/DealsSection.jsx';
import { InspectorDrawer } from './components/InspectorDrawer.jsx';

const ALL_REG_IDS = REGISTRARS.map((r) => r.id);

export default function App() {
  const [health, setHealth] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('tldscout_theme') || 'light');
  const [currency, setCurrency] = useState('USD');
  const [fxRates, setFxRates] = useState({ USD: 1, INR: 84.5, EUR: 0.92, GBP: 0.79, CAD: 1.39, AUD: 1.53, JPY: 153.2, SGD: 1.34 });
  const [rankMode, setRankMode] = useState('firstYear');
  const [includeConditionalPromos, setIncludeConditionalPromos] = useState(false);
  const [expandFullDomains, setExpandFullDomains] = useState(false);
  const [autoScanEnabled, setAutoScanEnabled] = useState(true);
  const [concurrency, setConcurrency] = useState(6);

  const [rawInput, setRawInput] = useState('');
  const [selectedTlds, setSelectedTlds] = useState(() => new Set());
  const [enabledRegistrars, setEnabledRegistrars] = useState(() => new Set(DEFAULT_VENDOR_IDS));
  const [liveVendorPrices, setLiveVendorPrices] = useState(() => new Map());
  const [liveVendorStatus, setLiveVendorStatus] = useState(null);
  const [porkbunCount, setPorkbunCount] = useState(0);
  const [syncingPrices, setSyncingPrices] = useState(false);
  const [groundingSources, setGroundingSources] = useState([]);

  const [activeTab, setActiveTab] = useState('results');
  const [expandAllRows, setExpandAllRows] = useState(false);

  const [results, setResults] = useState([]);
  const [isScanning, setIsScanning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [scanRate, setScanRate] = useState('0.0');

  const [matrixSelectedTld, setMatrixSelectedTld] = useState('.com');
  const [matrixTargetDomain, setMatrixTargetDomain] = useState(null);

  const [deals, setDeals] = useState(() => getActiveDeals());
  const [dealsResetSignal, setDealsResetSignal] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [liveAlertsEnabled, setLiveAlertsEnabled] = useState(true);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [tickerIndex, setTickerIndex] = useState(0);

  const [cartDomains, setCartDomains] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('tldscout_cart') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [history, setHistory] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('tldscout_history') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [logs, setLogs] = useState([]);
  const [toasts, setToasts] = useState([]);

  const [inspectorState, setInspectorState] = useState({ domain: null, loading: false, payload: null });

  const scanRef = useRef({
    runId: 0,
    paused: false,
    running: false,
    startTime: 0,
    resultsMap: new Map()
  });
  const autoScanTimerRef = useRef(null);
  const prefsSaveTimerRef = useRef(null);
  const notifiedDealIdsRef = useRef(new Set());

  const notify = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const appendLog = useCallback((api, detail, status, ms) => {
    const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
    const id = `${Date.now()}-${Math.random()}`;
    setLogs((prev) => [{ id, time, api, detail, status, ms: Math.round(ms || 0) }, ...prev].slice(0, 80));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tldscout_theme', theme);
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('tldscout_cart', JSON.stringify(cartDomains));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartDomains]);

  useEffect(() => {
    try {
      localStorage.setItem('tldscout_history', JSON.stringify(history.slice(0, 25)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  // 1-second live countdown clock for Deals & Flash Notification Banner
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Rotate spotlight deal in notification ticker every 8 seconds
  const flashDeals = useMemo(
    () =>
      deals.filter((d) => {
        const rem = formatRemainingTime(d.expiresAt, nowMs);
        return !rem.expired && (d.isFlash || rem.urgent);
      }),
    [deals, nowMs]
  );

  useEffect(() => {
    if (flashDeals.length <= 1) return;
    const rotator = setInterval(() => {
      setTickerIndex((i) => (i + 1) % flashDeals.length);
    }, 8000);
    return () => clearInterval(rotator);
  }, [flashDeals.length]);

  // Real-time deal alert notification stream
  useEffect(() => {
    if (!liveAlertsEnabled || flashDeals.length === 0) return;

    const fireNextAlert = () => {
      const nextDeal = flashDeals.find((d) => !notifiedDealIdsRef.current.has(d.id)) || flashDeals[0];
      if (!nextDeal) return;
      notifiedDealIdsRef.current.add(nextDeal.id);
      const rem = formatRemainingTime(nextDeal.expiresAt, Date.now());
      if (!rem.expired) {
        notify(
          `Flash Offer: ${nextDeal.vendorName} (${nextDeal.extensions.join(', ')}) — Code ${nextDeal.redeemCode} • ${rem.label}`,
          'warning'
        );
      }
    };

    const initialTimer = setTimeout(fireNextAlert, 2500);
    const periodicTimer = setInterval(fireNextAlert, 45000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(periodicTimer);
    };
  }, [liveAlertsEnabled, flashDeals, notify]);

  const applyLiveVendorResponse = useCallback(
    (data, elapsedMs, { showWarnings = false } = {}) => {
      const vendors = data?.vendors || {};
      setLiveVendorStatus(vendors);
      const vendorLabels = {
        porkbun: 'Porkbun Live API',
        spaceship: 'Spaceship Live API',
        cloudflare: 'Cloudflare Live Feed',
        dynadot: 'Dynadot Live API',
        namecom: 'Name.com Live API'
      };

      setLiveVendorPrices((prev) => {
        const next = new Map(prev);
        for (const [vid, label] of Object.entries(vendorLabels)) {
          const entry = vendors[vid];
          if (entry?.ok && entry?.pricing) {
            for (const [ext, info] of Object.entries(entry.pricing)) {
              next.set(`${vid}:${ext}`, {
                first: info.first,
                condPromo: info.condPromo ?? null,
                promoCode: info.promoCode || null,
                renew: info.renew,
                transfer: info.transfer ?? null,
                source: label,
                code: info.code || 'Live API Rate'
              });
            }
          }
        }
        return next;
      });

      if (vendors.porkbun?.ok) {
        setPorkbunCount(vendors.porkbun.count || 0);
        appendLog('Porkbun API v3', `Loaded ${vendors.porkbun.count} TLDs`, 200, vendors.porkbun.latencyMs || elapsedMs);
      }
      if (vendors.cloudflare?.ok) {
        appendLog('Cloudflare Feed', `Loaded ${vendors.cloudflare.count} wholesale TLDs`, 200, vendors.cloudflare.latencyMs || elapsedMs);
      }
      if (vendors.dynadot?.ok) {
        appendLog(
          'Dynadot API v3',
          `Loaded ${vendors.dynadot.count} TLDs (${vendors.dynadot.priceLevel || 'USD'})`,
          200,
          vendors.dynadot.latencyMs || elapsedMs
        );
      } else if (vendors.dynadot?.configured) {
        const errMsg = vendors.dynadot.error || 'Check IP whitelist';
        appendLog('Dynadot API v3', errMsg, 502, vendors.dynadot.latencyMs || 0);
        if (showWarnings) notify(`Dynadot: ${errMsg}`, 'warning');
      }
      if (vendors.namecom?.ok) {
        appendLog('Name.com API v4', `Loaded ${vendors.namecom.count} TLDs`, 200, vendors.namecom.latencyMs || elapsedMs);
      } else if (vendors.namecom?.missing) {
        appendLog('Name.com API v4', `Missing ${vendors.namecom.missing} in .env`, 400, 0);
      }
      if (vendors.spaceship?.ok) {
        appendLog('Spaceship API v1', `Loaded ${vendors.spaceship.count} TLDs`, 200, vendors.spaceship.latencyMs || elapsedMs);
      } else if (vendors.spaceship?.missing) {
        appendLog('Spaceship API', `Missing ${vendors.spaceship.missing} in .env`, 400, 0);
      } else if (vendors.spaceship?.configured) {
        appendLog('Spaceship API v1', vendors.spaceship.error || 'Error', 502, vendors.spaceship.latencyMs || 0);
      }
    },
    [appendLog, notify]
  );

  // Initial load from Express + MongoDB/Fallback
  useEffect(() => {
    (async () => {
      try {
        const { data } = await ApiClient.getHealth();
        setHealth(data);
        appendLog('Express Health', `Storage: ${data.storage?.mode}`, 200, 5);
      } catch {
        appendLog('Express Health', 'Backend offline', 503, 0);
      }

      try {
        const { data } = await ApiClient.getPreferences();
        if (data?.preferences) {
          const p = data.preferences;
          if (p.theme) setTheme(p.theme);
          if (p.currency) setCurrency(p.currency);
          if (p.rankMode) setRankMode(p.rankMode);
          if (typeof p.includeConditionalPromos === 'boolean') setIncludeConditionalPromos(p.includeConditionalPromos);
          if (typeof p.expandFullDomains === 'boolean') setExpandFullDomains(p.expandFullDomains);
          if (typeof p.concurrency === 'number') setConcurrency(p.concurrency);
          if (Array.isArray(p.enabledRegistrars) && p.enabledRegistrars.length > 0) {
            const validIds = p.enabledRegistrars.filter((id) => ALL_REG_IDS.includes(id));
            if (validIds.length > 0) setEnabledRegistrars(new Set(validIds));
          }
        }
      } catch {
        // Use default prefs
      }

      try {
        const { data } = await ApiClient.getDeals();
        if (Array.isArray(data.deals) && data.deals.length > 0) {
          setDeals(data.deals);
          appendLog('Deals Feed', `Loaded ${data.deals.length} active offers`, 200, 4);
        }
      } catch {
        // Keep shared deals fallback
      }

      try {
        const { data } = await ApiClient.getCart();
        if (Array.isArray(data.items) && data.items.length > 0) {
          setCartDomains(data.items.map((i) => i.domain));
        }
      } catch {
        // Keep localStorage cart
      }

      try {
        const { data } = await ApiClient.getHistory();
        if (Array.isArray(data.items) && data.items.length > 0) {
          setHistory(data.items);
        }
      } catch {
        // Keep localStorage history
      }

      try {
        const t0 = performance.now();
        const { data } = await ApiClient.getFxRates();
        if (data?.rates) {
          setFxRates((prev) => ({ ...prev, ...data.rates }));
          appendLog('FX Proxy', data.source || 'Live FX', 200, performance.now() - t0);
        }
      } catch {
        // Keep built-in fallback rates
      }

      setSyncingPrices(true);
      try {
        const t0 = performance.now();
        const { data } = await ApiClient.getAllLivePricing();
        if (data?.ok) {
          applyLiveVendorResponse(data, performance.now() - t0);
          const freshDeals = await ApiClient.getDeals().catch(() => null);
          if (Array.isArray(freshDeals?.data?.deals) && freshDeals.data.deals.length > 0) {
            setDeals(freshDeals.data.deals);
          }
        }
      } catch {
        appendLog('Live Pricing', 'Using curated baseline', 502, 0);
      } finally {
        setSyncingPrices(false);
      }
    })();
  }, [appendLog, applyLiveVendorResponse]);

  // Persist user preferences cleanly (debounced)
  useEffect(() => {
    if (prefsSaveTimerRef.current) clearTimeout(prefsSaveTimerRef.current);
    prefsSaveTimerRef.current = setTimeout(() => {
      ApiClient.savePreferences({
        theme,
        currency,
        rankMode,
        includeConditionalPromos,
        expandFullDomains,
        concurrency,
        enabledRegistrars: Array.from(enabledRegistrars)
      }).catch(() => {});
    }, 500);
    return () => clearTimeout(prefsSaveTimerRef.current);
  }, [theme, currency, rankMode, includeConditionalPromos, expandFullDomains, concurrency, enabledRegistrars]);

  const parsedInfo = useMemo(
    () => buildTargetList(rawInput, { selectedTlds, expandFullDomains }),
    [rawInput, selectedTlds, expandFullDomains]
  );

  const customTldsSeen = useMemo(() => {
    const s = new Set();
    for (const r of results) {
      if (!CORE_TLDS.some((c) => c.ext === r.tld)) s.add(r.tld);
    }
    return s;
  }, [results]);

  const cartSet = useMemo(() => new Set(cartDomains), [cartDomains]);

  const stats = useMemo(() => {
    let available = 0;
    let taken = 0;
    let checking = 0;
    let bestAvailUsdSum = 0;

    for (const r of results) {
      if (r.status === 'available') {
        available += 1;
        const best = getRankedOffersForTld(r.tld, {
          rankMode,
          enabledRegistrars,
          liveVendorPrices,
          includeConditionalPromos
        })[0];
        if (best) bestAvailUsdSum += best.initialCheckoutUsd;
      } else if (r.status === 'taken') {
        taken += 1;
      } else if (r.status === 'checking') {
        checking += 1;
      }
    }

    const done = results.length - checking;
    return {
      total: results.length,
      available,
      taken,
      checking,
      done,
      rate: scanRate,
      bestAvailUsdSum
    };
  }, [results, rankMode, enabledRegistrars, liveVendorPrices, includeConditionalPromos, scanRate]);

  const flushResults = useCallback(() => {
    const arr = Array.from(scanRef.current.resultsMap.values()).sort((a, b) => a.order - b.order);
    setResults(arr);
    const doneCount = arr.filter((r) => r.status !== 'checking').length;
    const elapsed = Math.max(0.15, (performance.now() - scanRef.current.startTime) / 1000);
    setScanRate(doneCount > 0 ? (doneCount / elapsed).toFixed(1) : '0.0');
  }, []);

  const startBulkScan = useCallback(
    async (targetsToScan, { silentEmpty = false } = {}) => {
      if (!targetsToScan || targetsToScan.length === 0) {
        scanRef.current.runId += 1;
        scanRef.current.running = false;
        scanRef.current.paused = false;
        scanRef.current.resultsMap = new Map();
        setResults([]);
        setIsScanning(false);
        setIsPaused(false);
        setScanRate('0.0');
        if (!silentEmpty) notify('Paste or type at least one valid domain.', 'warning');
        return;
      }

      const runId = ++scanRef.current.runId;
      scanRef.current.running = true;
      scanRef.current.paused = false;
      scanRef.current.startTime = performance.now();

      const map = new Map();
      targetsToScan.forEach((item, idx) => {
        map.set(item.domain, {
          order: idx,
          domain: item.domain,
          tld: item.tld,
          status: 'checking',
          confidence: 'unknown',
          sourceLabel: 'Checking RDAP/DNS...'
        });
      });
      scanRef.current.resultsMap = map;

      setIsScanning(true);
      setIsPaused(false);
      setActiveTab('results');
      flushResults();

      let cursor = 0;
      const workerCount = Math.min(concurrency, targetsToScan.length);

      const worker = async () => {
        while (scanRef.current.runId === runId && scanRef.current.running) {
          if (scanRef.current.paused) {
            await new Promise((r) => setTimeout(r, 150));
            continue;
          }
          const idx = cursor++;
          if (idx >= targetsToScan.length) break;

          const item = targetsToScan[idx];
          const t0 = performance.now();
          try {
            const { status, data } = await ApiClient.checkDomain(item.domain);
            if (scanRef.current.runId !== runId) return;
            const prev = scanRef.current.resultsMap.get(item.domain);
            if (prev) {
              scanRef.current.resultsMap.set(item.domain, {
                ...prev,
                status: data.status || 'error',
                confidence: data.confidence || 'unknown',
                sourceLabel: data.sourceLabel || 'Checked'
              });
            }
            appendLog('Check API', `${item.domain} -> ${data.status} (${data.sourceLabel})`, status, performance.now() - t0);
          } catch {
            if (scanRef.current.runId !== runId) return;
            const prev = scanRef.current.resultsMap.get(item.domain);
            if (prev) {
              scanRef.current.resultsMap.set(item.domain, {
                ...prev,
                status: 'error',
                confidence: 'unknown',
                sourceLabel: 'Network Error'
              });
            }
            appendLog('Check API', `${item.domain} -> error`, 502, performance.now() - t0);
          }
          flushResults();
        }
      };

      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      if (scanRef.current.runId === runId) {
        scanRef.current.running = false;
        setIsScanning(false);
        setIsPaused(false);
        flushResults();

        const finalDomains = Array.from(scanRef.current.resultsMap.values()).map((r) => ({
          domain: r.domain,
          tld: r.tld,
          status: r.status,
          confidence: r.confidence,
          sourceLabel: r.sourceLabel
        }));
        if (finalDomains.length > 0) {
          ApiClient.saveHistory({
            title:
              finalDomains.length === 1
                ? finalDomains[0].domain
                : `${finalDomains[0].domain} (+${finalDomains.length - 1} more)`,
            domains: finalDomains
          })
            .then(({ data }) => {
              if (data?.item) setHistory((prev) => [data.item, ...prev].slice(0, 25));
            })
            .catch(() => {});
        }
      }
    },
    [concurrency, flushResults, appendLog, notify]
  );

  const scheduleAutoScan = useCallback(
    (nextText, nextTlds = selectedTlds, nextExpand = expandFullDomains) => {
      if (autoScanTimerRef.current) clearTimeout(autoScanTimerRef.current);
      if (!autoScanEnabled) return;
      autoScanTimerRef.current = setTimeout(() => {
        const parsed = buildTargetList(nextText, {
          selectedTlds: nextTlds,
          expandFullDomains: nextExpand
        });
        startBulkScan(parsed.targets, { silentEmpty: true });
      }, 450);
    },
    [autoScanEnabled, selectedTlds, expandFullDomains, startBulkScan]
  );

  const handleInputChange = (val, immediate = false) => {
    setRawInput(val);
    if (immediate) {
      const parsed = buildTargetList(val, { selectedTlds, expandFullDomains });
      startBulkScan(parsed.targets, { silentEmpty: true });
    } else {
      scheduleAutoScan(val);
    }
  };

  const handleRetryDomain = async (domain) => {
    const prev = scanRef.current.resultsMap.get(domain);
    if (!prev) return;
    scanRef.current.resultsMap.set(domain, { ...prev, status: 'checking', sourceLabel: 'Retrying...' });
    flushResults();
    try {
      const { data } = await ApiClient.checkDomain(domain);
      scanRef.current.resultsMap.set(domain, {
        ...prev,
        status: data.status || 'error',
        confidence: data.confidence || 'unknown',
        sourceLabel: data.sourceLabel || 'Checked'
      });
    } catch {
      scanRef.current.resultsMap.set(domain, { ...prev, status: 'error', sourceLabel: 'Retry Failed' });
    }
    flushResults();
  };

  const handleSyncPrices = async (specificTlds = null) => {
    setSyncingPrices(true);
    try {
      const t0 = performance.now();
      const { data } = await ApiClient.getAllLivePricing();
      if (data?.ok) {
        applyLiveVendorResponse(data, performance.now() - t0, { showWarnings: true });
      }

      if (health?.geminiConfigured) {
        const tldsToSync = Array.isArray(specificTlds) && specificTlds.length > 0 ? specificTlds : [matrixSelectedTld];
        const t1 = performance.now();
        const syncRes = await ApiClient.syncGeminiPrices({
          tlds: tldsToSync,
          vendorIds: ALL_REG_IDS
        });
        if (syncRes.data?.ok && syncRes.data?.prices) {
          setLiveVendorPrices((prev) => {
            const next = new Map(prev);
            for (const [rawExt, vendorsMap] of Object.entries(syncRes.data.prices)) {
              const ext = rawExt.startsWith('.') ? rawExt.toLowerCase() : `.${rawExt.toLowerCase()}`;
              if (!vendorsMap || typeof vendorsMap !== 'object') continue;
              for (const [vid, entry] of Object.entries(vendorsMap)) {
                if (!entry || typeof entry !== 'object') continue;
                if (vid === 'porkbun' && next.has(`porkbun:${ext}`)) continue;
                const f = Number(entry.first);
                const r = Number(entry.renew);
                if (Number.isFinite(f) && Number.isFinite(r) && f >= 0.5 && r >= 0.5) {
                  next.set(`${vid}:${ext}`, {
                    first: Number(f.toFixed(2)),
                    renew: Number(r.toFixed(2)),
                    source: 'Web Live Sync',
                    code: 'Live Verified'
                  });
                }
              }
            }
            return next;
          });
          if (Array.isArray(syncRes.data.sources)) {
            setGroundingSources((prev) => {
              const map = new Map(prev.map((s) => [s.uri, s]));
              syncRes.data.sources.forEach((s) => map.set(s.uri, s));
              return Array.from(map.values());
            });
          }
          appendLog('Gemini Grounding', `Synced ${tldsToSync.join(', ')}`, 200, performance.now() - t1);
        }
      }

      const dealsRes = await ApiClient.getDeals().catch(() => null);
      if (dealsRes?.data?.deals) {
        setDeals(dealsRes.data.deals);
      }
      notify('Live prices & deals updated');
    } catch (err) {
      notify(err.message || 'Price sync partially unavailable', 'warning');
    } finally {
      setSyncingPrices(false);
    }
  };

  const handleToggleCart = async (domain) => {
    const exists = cartSet.has(domain);
    try {
      const { data } = exists
        ? await ApiClient.removeFromCart(domain)
        : await ApiClient.addToCart([domain]);
      if (Array.isArray(data.items)) {
        setCartDomains(data.items.map((i) => i.domain));
      }
    } catch {
      setCartDomains((prev) => (exists ? prev.filter((d) => d !== domain) : [domain, ...prev]));
    }
  };

  const handleAddAllAvailable = async () => {
    const avail = results.filter((r) => r.status === 'available' && !cartSet.has(r.domain)).map((r) => r.domain);
    if (avail.length === 0) {
      notify('No new available domains to add.', 'warning');
      return;
    }
    try {
      const { data } = await ApiClient.addToCart(avail);
      if (Array.isArray(data.items)) setCartDomains(data.items.map((i) => i.domain));
    } catch {
      setCartDomains((prev) => Array.from(new Set([...avail, ...prev])));
    }
    setActiveTab('portfolio');
    notify(`Added ${avail.length} available domain(s) to Split Cart`);
  };

  const handleInspect = async (domain) => {
    setInspectorState({ domain, loading: true, payload: null });
    const t0 = performance.now();
    try {
      const { status, data } = await ApiClient.inspectDomain(domain);
      setInspectorState({ domain, loading: false, payload: data });
      appendLog('Inspect API', `RDAP + DNS for ${domain}`, status, performance.now() - t0);
    } catch (err) {
      setInspectorState({
        domain,
        loading: false,
        payload: { rdap: { statusNote: err.message || 'Lookup failed' }, dns: {} }
      });
    }
  };

  const handleAddIdeas = async (cleanSeed) => {
    const t0 = performance.now();
    const res = await fetch(`https://api.datamuse.com/words?ml=${encodeURIComponent(cleanSeed)}&max=6`);
    const words = await res.json();
    appendLog('Datamuse API', `ml=${cleanSeed} (${words.length} ideas)`, res.status, performance.now() - t0);

    const exts = selectedTlds.size > 0 ? Array.from(selectedTlds) : ['.com'];
    const suggestions = [];
    words
      .map((w) => String(w.word || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter((w) => w.length >= 3 && w.length <= 10)
      .slice(0, 4)
      .forEach((w) => exts.forEach((ext) => suggestions.push(`${cleanSeed}${w}${ext}`)));

    if (suggestions.length === 0) {
      notify('No domain ideas generated for that word.', 'warning');
      return;
    }

    const nextText = rawInput.trim() ? `${rawInput.trim()}\n${suggestions.join('\n')}` : suggestions.join('\n');
    handleInputChange(nextText, true);
    notify(`Added ${suggestions.length} domain ideas`);
  };

  const tabsBarRef = useRef(null);

  const openDealsSection = useCallback(() => {
    setActiveTab('deals');
    setDealsResetSignal((n) => n + 1);
    ApiClient.getDeals()
      .then(({ data }) => {
        if (Array.isArray(data?.deals) && data.deals.length > 0) {
          setDeals(data.deals);
        }
      })
      .catch(() => {});
    setTimeout(() => {
      tabsBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);

  const spotlightDeal = flashDeals.length > 0 ? flashDeals[tickerIndex % flashDeals.length] : null;
  const spotlightCountdown = spotlightDeal ? formatRemainingTime(spotlightDeal.expiresAt, nowMs) : null;

  return (
    <div>
      <Header
        storageMode={health?.storage?.mode || 'json-fallback'}
        porkbunCount={porkbunCount}
        syncingPrices={syncingPrices}
        onSyncPrices={() => handleSyncPrices()}
        currency={currency}
        onCurrencyChange={setCurrency}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        flashDealsCount={deals.length}
        onOpenDealsTab={openDealsSection}
        logs={logs}
        onClearLogs={() => setLogs([])}
        groundingSources={groundingSources}
      />

      <main className="container main-content">
        {/* Live Deal Notification Banner */}
        {!bannerDismissed && spotlightDeal && spotlightCountdown && !spotlightCountdown.expired && (
          <div
            className="card"
            style={{
              padding: '10px 14px',
              background: 'var(--amber-soft)',
              borderColor: 'var(--amber-border)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="badge badge-error font-mono">
                <Flame size={12} /> LIVE OFFER
              </span>
              <strong style={{ fontSize: 13 }}>{spotlightDeal.vendorName}:</strong>
              <span style={{ fontSize: 13 }}>
                {spotlightDeal.title} (
                <strong className="font-mono">
                  {formatMoney(spotlightDeal.promoPriceUsd, currency, fxRates)}
                </strong>
                )
              </span>
              {spotlightDeal.extensions.slice(0, 4).map((ext) => (
                <span key={ext} className="badge badge-checking font-mono">
                  {ext}
                </span>
              ))}
              <button
                type="button"
                className="btn btn-sm font-mono"
                style={{ borderStyle: 'dashed' }}
                onClick={async () => {
                  await copyText(spotlightDeal.redeemCode);
                  notify(`Copied redeem code: ${spotlightDeal.redeemCode}`);
                }}
              >
                Code: <strong>{spotlightDeal.redeemCode}</strong> <Copy size={11} />
              </button>
              <span className="badge badge-error font-mono tabular">
                <Clock size={11} /> {spotlightCountdown.label}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={openDealsSection}>
                <BellRing size={12} /> All Deals ({deals.length})
              </button>
              <button
                type="button"
                aria-label="Dismiss deal alert"
                onClick={() => setBannerDismissed(true)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        <SearchPanel
          rawInput={rawInput}
          onInputChange={handleInputChange}
          parsedInfo={parsedInfo}
          autoScanEnabled={autoScanEnabled}
          onToggleAutoScan={setAutoScanEnabled}
          onClearInput={() => {
            setRawInput('');
            startBulkScan([], { silentEmpty: true });
          }}
          onStartScan={() => startBulkScan(parsedInfo.targets)}
          isScanning={isScanning}
          isPaused={isPaused}
          onTogglePause={() => {
            scanRef.current.paused = !scanRef.current.paused;
            setIsPaused(scanRef.current.paused);
          }}
          onStopScan={() => {
            scanRef.current.runId += 1;
            scanRef.current.running = false;
            scanRef.current.paused = false;
            setIsScanning(false);
            setIsPaused(false);
            notify('Scan stopped', 'warning');
          }}
          selectedTlds={selectedTlds}
          onToggleTld={(ext) => {
            const next = new Set(selectedTlds);
            if (next.has(ext)) next.delete(ext);
            else next.add(ext);
            setSelectedTlds(next);
            scheduleAutoScan(rawInput, next, expandFullDomains);
          }}
          onTldPreset={(preset) => {
            const next = new Set();
            if (preset === 'popular') CORE_TLDS.filter((c) => c.popular).forEach((c) => next.add(c.ext));
            else if (preset === 'all') CORE_TLDS.forEach((c) => next.add(c.ext));
            setSelectedTlds(next);
            scheduleAutoScan(rawInput, next, expandFullDomains);
          }}
          expandFullDomains={expandFullDomains}
          onToggleExpandFullDomains={(checked) => {
            setExpandFullDomains(checked);
            scheduleAutoScan(rawInput, selectedTlds, checked);
          }}
          rankMode={rankMode}
          onRankModeChange={setRankMode}
          includeConditionalPromos={includeConditionalPromos}
          onToggleConditionalPromos={setIncludeConditionalPromos}
          concurrency={concurrency}
          onConcurrencyChange={setConcurrency}
          currency={currency}
          fxRates={fxRates}
          enabledRegistrars={enabledRegistrars}
          liveVendorPrices={liveVendorPrices}
          stats={stats}
          onAddIdeas={handleAddIdeas}
        />

        {/* Navigation Tabs */}
        <div ref={tabsBarRef} className="tabs-bar">
          <div className="tabs-group">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'results' ? 'active' : ''}`}
              onClick={() => setActiveTab('results')}
            >
              <span>Bulk Results &amp; Vendor Prices</span>
              <span className="count-badge font-mono tabular">{results.length}</span>
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'matrix' ? 'active' : ''}`}
              onClick={() => setActiveTab('matrix')}
            >
              <span>Extension Price Table ({enabledRegistrars.size} Vendors)</span>
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'deals' ? 'active' : ''}`}
              onClick={() => setActiveTab('deals')}
            >
              <Flame size={14} className="text-amber" />
              <span>Deals &amp; Live Offers</span>
              <span className="count-badge font-mono tabular">{deals.length}</span>
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'portfolio' ? 'active' : ''}`}
              onClick={() => setActiveTab('portfolio')}
            >
              <span>Split Cart</span>
              <span className="count-badge font-mono tabular">{cartDomains.length}</span>
            </button>

            <button
              type="button"
              className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              <span>Scan History</span>
              <span className="count-badge font-mono tabular">{history.length}</span>
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className={`btn ${expandAllRows ? 'btn-dark' : ''}`}
              onClick={() => setExpandAllRows((v) => !v)}
            >
              {expandAllRows ? 'Collapse Vendor Rows' : `Expand All ${enabledRegistrars.size} Vendors per Row`}
            </button>
            <button type="button" className="btn btn-emerald" onClick={handleAddAllAvailable}>
              + Add All Available to Cart
            </button>
          </div>
        </div>

        {activeTab === 'results' && (
          <ResultsTable
            results={results}
            expandAllRows={expandAllRows}
            rankMode={rankMode}
            enabledRegistrars={enabledRegistrars}
            liveVendorPrices={liveVendorPrices}
            includeConditionalPromos={includeConditionalPromos}
            currency={currency}
            fxRates={fxRates}
            cartSet={cartSet}
            onToggleCart={handleToggleCart}
            onInspect={handleInspect}
            onRetryDomain={handleRetryDomain}
          />
        )}

        {activeTab === 'matrix' && (
          <VendorMatrix
            selectedTld={matrixSelectedTld}
            onSelectTld={(ext) => {
              setMatrixTargetDomain(null);
              setMatrixSelectedTld(ext);
            }}
            targetDomain={matrixTargetDomain}
            customTldsSeen={customTldsSeen}
            enabledRegistrars={enabledRegistrars}
            onToggleRegistrar={(id) => {
              setEnabledRegistrars((prev) => {
                if (prev.has(id) && prev.size <= 1) {
                  notify('Keep at least 1 vendor enabled.', 'warning');
                  return prev;
                }
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            onRegistrarPreset={(preset) => {
              if (preset === 'top10') {
                setEnabledRegistrars(new Set(DEFAULT_VENDOR_IDS));
              } else if (preset === 'notraps') {
                setEnabledRegistrars(new Set(REGISTRARS.filter((r) => !r.steepTrap).map((r) => r.id)));
              } else if (preset === 'india') {
                setEnabledRegistrars(
                  new Set(['bigrock', 'seekahost', 'hostinger', 'spaceship', 'porkbun', 'cloudflare', 'namecheap', 'dynadot', 'namecom', 'godaddy'])
                );
              } else {
                setEnabledRegistrars(new Set(ALL_REG_IDS));
              }
            }}
            rankMode={rankMode}
            liveVendorPrices={liveVendorPrices}
            includeConditionalPromos={includeConditionalPromos}
            currency={currency}
            fxRates={fxRates}
            onSyncTld={(tld) => handleSyncPrices([tld])}
            onNotify={notify}
          />
        )}

        {activeTab === 'deals' && (
          <DealsSection
            deals={deals}
            liveVendorStatus={liveVendorStatus}
            resetSignal={dealsResetSignal}
            nowMs={nowMs}
            currency={currency}
            fxRates={fxRates}
            liveAlertsEnabled={liveAlertsEnabled}
            onToggleLiveAlerts={() => {
              setLiveAlertsEnabled((v) => !v);
              notify(!liveAlertsEnabled ? 'Real-time offer alerts enabled' : 'Real-time offer alerts paused');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'portfolio' && (
          <SplitCart
            cartDomains={cartDomains}
            rankMode={rankMode}
            enabledRegistrars={enabledRegistrars}
            liveVendorPrices={liveVendorPrices}
            includeConditionalPromos={includeConditionalPromos}
            currency={currency}
            fxRates={fxRates}
            onRemoveDomain={handleToggleCart}
            onClearCart={async () => {
              await ApiClient.clearCart().catch(() => {});
              setCartDomains([]);
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'history' && (
          <ScanHistory
            history={history}
            onLoadScan={(item) => {
              const domainsText = (item.domains || []).map((d) => d.domain).join('\n');
              setRawInput(domainsText);
              const parsed = buildTargetList(domainsText, { selectedTlds, expandFullDomains });
              startBulkScan(parsed.targets, { silentEmpty: true });
            }}
            onDeleteHistory={async (id) => {
              try {
                const { data } = await ApiClient.deleteHistory(id);
                if (Array.isArray(data.items)) setHistory(data.items);
              } catch {
                setHistory((prev) => prev.filter((h) => h._id !== id));
              }
            }}
          />
        )}
      </main>

      <InspectorDrawer
        domain={inspectorState.domain}
        loading={inspectorState.loading}
        payload={inspectorState.payload}
        onClose={() => setInspectorState({ domain: null, loading: false, payload: null })}
        onOpenMatrixForDomain={(dom, tld) => {
          setInspectorState({ domain: null, loading: false, payload: null });
          setMatrixTargetDomain(dom);
          setMatrixSelectedTld(tld);
          setActiveTab('matrix');
        }}
        onNotify={notify}
      />

      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
