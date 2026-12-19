import React, { useState } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  Globe,
  Loader2,
  ExternalLink,
  ReceiptText,
  Zap,
  Database,
} from 'lucide-react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { PaymentRecord, AppSettings } from '../types/index.ts';
import { parseBankSms, buildOfficialReceiptUrl } from '../utils/smsParser.ts';
import {
  resolveHuluBetEndpointUrl,
  normalizeUsageStatus,
  hasUnresolvedCbeFt,
  HuluBetUsageStatus,
} from '../utils/hulubetSync.ts';

interface LocalVerifyModalProps {
  isOpen: boolean;
  onClose: () => void;
  payments: PaymentRecord[];
  settings?: AppSettings;
  onWakeServer?: (options?: { paymentId?: string; v2OrRef?: string }) => Promise<{
    ok: boolean;
    cbeRetried: boolean;
    refreshedUpdated: number;
    message: string;
    needsAdminToken?: boolean;
  }>;
  onBindManualFt?: (params: {
    paymentId?: string;
    v2Code?: string;
    ftInput: string;
    adminToken?: string;
    saveAdminToken?: boolean;
  }) => Promise<{
    ok: boolean;
    savedLocally: boolean;
    serverSynced: boolean;
    ft?: string;
    needsAdminToken?: boolean;
    message: string;
    error?: string;
  }>;
}

const VERIFY_BANKS = [
  'CBE',
  'Telebirr',
  'CBE Birr',
  'eBirr',
  'COOPay eBirr',
  'M-Pesa',
  'Awash Bank',
  'Dashen Bank',
  'Bank of Abyssinia',
  'Zemen Bank',
  'Siinqee Bank',
  'Bunna Bank',
  'Wegagen Bank',
  'ZamZam Bank',
];

function getUsageBadgeMeta(usage?: HuluBetUsageStatus): { label: string; className: string } | null {
  switch (usage) {
    case 'Unused':
      return {
        label: 'Unused · Ready to Claim',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'Used':
      return {
        label: 'Used · Claimed',
        className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'Payout_Verified':
      return {
        label: 'Used · Payout Verified',
        className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    case 'Sent_Locked':
      return {
        label: 'Sent · Locked',
        className: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    case 'Audit_Only':
      return {
        label: 'Audit Only',
        className: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    default:
      return null;
  }
}

export const LocalVerifyModal: React.FC<LocalVerifyModalProps> = ({
  isOpen,
  onClose,
  payments,
  settings,
  onWakeServer,
  onBindManualFt,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [selectedBank, setSelectedBank] = useState('CBE');
  const [searchTriggered, setSearchTriggered] = useState(false);
  const [matchedPayment, setMatchedPayment] = useState<PaymentRecord | null>(null);

  // Official receipt lookup state
  const [lookingUpReceipt, setLookingUpReceipt] = useState(false);
  const [receiptLookupResult, setReceiptLookupResult] = useState<any | null>(null);
  const [receiptLookupError, setReceiptLookupError] = useState<string | null>(null);

  // Read-only server check state
  const [checkingServer, setCheckingServer] = useState(false);
  const [serverCheckResult, setServerCheckResult] = useState<any | null>(null);
  const [serverCheckError, setServerCheckError] = useState<string | null>(null);

  // Wake & manual FT bind state
  const [waking, setWaking] = useState(false);
  const [wakeNotice, setWakeNotice] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [manualFtInput, setManualFtInput] = useState('');
  const [savingFt, setSavingFt] = useState(false);
  const [manualFtMsg, setManualFtMsg] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [needsAdminToken, setNeedsAdminToken] = useState(false);
  const [adminTokenInput, setAdminTokenInput] = useState('');

  if (!isOpen) return null;

  const extractSearchTarget = (raw: string): { ref: string; extractedAmount?: number; detectedBank?: string } => {
    const text = raw.trim();
    if (!text) return { ref: '' };

    const v2Match = text.match(/\b(v2-[A-Za-z0-9_-]+)/);
    if (v2Match && v2Match[1]) {
      return { ref: v2Match[1], detectedBank: 'CBE' };
    }

    const ftMatch = text.match(/\b(FT[A-Za-z0-9]{8,15})\b/i);
    if (ftMatch && ftMatch[1]) {
      return { ref: ftMatch[1].toUpperCase(), detectedBank: 'CBE' };
    }

    const mpesaUrlMatch = text.match(/m-pesabusiness\.safaricom\.et\/receipt\/([A-Za-z0-9_-]+)/i);
    if (mpesaUrlMatch && mpesaUrlMatch[1]) {
      return { ref: mpesaUrlMatch[1], detectedBank: 'M-Pesa' };
    }

    const cbeBirrTidMatch = text.match(/cbepay1\.cbe\.com\.et\/aureceipt\?TID=([A-Za-z0-9_-]+)/i);
    if (cbeBirrTidMatch && cbeBirrTidMatch[1]) {
      return { ref: cbeBirrTidMatch[1], detectedBank: 'CBE Birr' };
    }

    if (/receipt\.ebirr\.com\/coopay/i.test(text) || /EBIRR-COOPay/i.test(text)) {
      const parsed = parseBankSms('COOPayEBIRR', text);
      if (parsed.reference) {
        return {
          ref: parsed.reference,
          extractedAmount: parsed.amount > 0 ? parsed.amount : undefined,
          detectedBank: 'COOPay eBirr',
        };
      }
    }

    if (/receipt\.ebirr\.com\/kaafi/i.test(text) || /EBIRR-KAAFI/i.test(text)) {
      const parsed = parseBankSms('EBIRR-KAAFI', text);
      if (parsed.reference) {
        return {
          ref: parsed.reference,
          extractedAmount: parsed.amount > 0 ? parsed.amount : undefined,
          detectedBank: 'eBirr',
        };
      }
    }

    if (text.length > 30 && /ETB|Birr|Br\.?|ብር|account|ተቀብለዋል|ልከዋል|Confirmed\./i.test(text)) {
      const parsed = parseBankSms(selectedBank, text);
      if (parsed.reference) {
        return {
          ref: parsed.reference,
          extractedAmount: parsed.amount > 0 ? parsed.amount : undefined,
          detectedBank: parsed.bank,
        };
      }
    }

    const clean = text.replace(/^(Ref|TXN|FT|Id)[\s:#-]+/i, '').trim();
    return { ref: clean };
  };

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    setServerCheckResult(null);
    setServerCheckError(null);
    setReceiptLookupResult(null);
    setReceiptLookupError(null);
    setWakeNotice(null);
    setManualFtMsg(null);
    setNeedsAdminToken(false);

    const { ref: targetRef, extractedAmount, detectedBank } = extractSearchTarget(queryInput);
    if (!targetRef) return;

    if (extractedAmount && !amountInput) setAmountInput(String(extractedAmount));
    if (detectedBank && detectedBank !== 'Unknown') setSelectedBank(detectedBank);

    const normTarget = targetRef.toLowerCase();
    const found = payments.find(p => {
      const pRef = (p.reference || '').toLowerCase().trim();
      const pFt = (p.ftNumber || '').toLowerCase().trim();
      const pV2 = (p.v2Code || '').toLowerCase().trim();
      const pServerRef = (p.serverResult?.ref || '').toLowerCase().trim();
      const pServerV2 = (p.serverResult?.v2 || '').toLowerCase().trim();
      const rawLower = (p.rawMessage || '').toLowerCase();

      return (
        pRef === normTarget ||
        pFt === normTarget ||
        pV2 === normTarget ||
        pServerRef === normTarget ||
        pServerV2 === normTarget ||
        (targetRef.length >= 6 && (pRef.includes(normTarget) || rawLower.includes(normTarget)))
      );
    });

    setMatchedPayment(found || null);
    setManualFtInput(found?.ftNumber && /^FT/i.test(found.ftNumber) ? found.ftNumber : '');
    setSearchTriggered(true);
  };

  const handleOfficialReceiptLookup = async () => {
    const { ref: targetRef } = extractSearchTarget(queryInput);
    const reference = targetRef || matchedPayment?.ftNumber || matchedPayment?.reference || '';
    const bank = matchedPayment?.bank || selectedBank;
    const directUrl = matchedPayment?.receiptUrl || buildOfficialReceiptUrl(bank, reference, matchedPayment?.accountNumber);

    if (!reference && !directUrl) {
      setReceiptLookupError('Enter a transaction reference or receipt URL first.');
      return;
    }

    setLookingUpReceipt(true);
    setReceiptLookupError(null);
    setReceiptLookupResult(null);
    try {
      const resp = await fetch('/api/receipt/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bank, reference, receiptUrl: directUrl }),
      });
      const data = await resp.json();
      setReceiptLookupResult(data);
    } catch (err: any) {
      setReceiptLookupError(err?.message || 'Official receipt lookup failed.');
    } finally {
      setLookingUpReceipt(false);
    }
  };

  const handleCheckWithServerReadOnly = async (overrideRef?: string) => {
    const { ref: targetRef } = extractSearchTarget(queryInput);
    const searchRef = (overrideRef || targetRef || matchedPayment?.reference || '').trim();
    if (!searchRef) return;

    const serverUrl = settings?.serverUrl?.trim();
    const token = settings?.secretKey || '';

    if (!serverUrl) {
      setServerCheckError('No server URL configured in Settings.');
      return;
    }

    setCheckingServer(true);
    setServerCheckError(null);
    setServerCheckResult(null);

    try {
      const endpoint = resolveHuluBetEndpointUrl(serverUrl, '/api/check');
      const checkUrl = `${endpoint}?token=${encodeURIComponent(token.trim())}&ref=${encodeURIComponent(searchRef)}&live=1`;

      let rawText = '';
      if (Capacitor.isNativePlatform()) {
        try {
          const capRes = await CapacitorHttp.get({
            url: checkUrl,
            headers: { Accept: 'application/json' },
            connectTimeout: 10000,
            readTimeout: 10000,
          });
          if (typeof capRes.data === 'string') {
            rawText = capRes.data;
          } else if (capRes.data !== undefined && capRes.data !== null) {
            setServerCheckResult(capRes.data);
            return;
          }
        } catch {}
      }

      if (rawText) {
        try {
          setServerCheckResult(JSON.parse(rawText));
        } catch {
          setServerCheckResult({ rawText });
        }
        return;
      }

      // On web dev/server mode, try the local proxy first to avoid cross-origin blocks
      try {
        const proxyRes = await fetch('/api/sync/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: serverUrl, token: token.trim(), ref: searchRef, live: true }),
        });
        const proxyText = await proxyRes.text();
        if (proxyText && !proxyText.trimStart().startsWith('<') && proxyRes.status !== 404 && proxyRes.status !== 405) {
          const parsedProxy = JSON.parse(proxyText);
          if (parsedProxy?.raw && Object.keys(parsedProxy.raw).length > 0) {
            setServerCheckResult(parsedProxy.raw);
            return;
          }
          if (parsedProxy?.error) {
            setServerCheckError(parsedProxy.error);
            return;
          }
        }
      } catch {}

      const response = await fetch(checkUrl, { method: 'GET', headers: { Accept: 'application/json' } });
      const text = await response.text();
      try {
        setServerCheckResult(JSON.parse(text));
      } catch {
        setServerCheckResult({ rawText: text, status: response.status });
      }
    } catch (err: any) {
      setServerCheckError(err?.message || 'Network request to /api/check failed.');
    } finally {
      setCheckingServer(false);
    }
  };

  const handleWakeAndProbe = async () => {
    if (!onWakeServer) return;
    const { ref: targetRef } = extractSearchTarget(queryInput);
    const v2OrRef =
      serverCheckResult?.v2_code ||
      matchedPayment?.v2Code ||
      matchedPayment?.serverResult?.v2 ||
      targetRef ||
      matchedPayment?.reference;

    setWaking(true);
    setWakeNotice(null);
    try {
      const res = await onWakeServer({
        paymentId: matchedPayment?.id,
        v2OrRef: v2OrRef || undefined,
      });
      setWakeNotice({ type: res.ok ? 'ok' : 'warn', text: res.message });
      if (v2OrRef) {
        await handleCheckWithServerReadOnly(v2OrRef);
      }
    } finally {
      setWaking(false);
    }
  };

  const handleSaveManualFt = async () => {
    if (!onBindManualFt || !manualFtInput.trim()) return;
    const { ref: targetRef } = extractSearchTarget(queryInput);
    const resolvedV2 =
      serverCheckResult?.v2_code ||
      matchedPayment?.v2Code ||
      matchedPayment?.serverResult?.v2 ||
      (targetRef.startsWith('v2-') ? targetRef : undefined);

    setSavingFt(true);
    setManualFtMsg(null);
    try {
      const res = await onBindManualFt({
        paymentId: matchedPayment?.id,
        v2Code: resolvedV2,
        ftInput: manualFtInput.trim(),
        adminToken: adminTokenInput.trim() || undefined,
        saveAdminToken: true,
      });

      if (res.ok) {
        setManualFtMsg({ type: 'ok', text: res.message });
        setNeedsAdminToken(false);
        if (res.ft) {
          setMatchedPayment(prev => (prev ? { ...prev, reference: res.ft!, ftNumber: res.ft! } : prev));
          if (res.serverSynced) {
            await handleCheckWithServerReadOnly(res.ft);
          }
        }
      } else {
        if (res.needsAdminToken) setNeedsAdminToken(true);
        setManualFtMsg({ type: 'warn', text: res.error || res.message });
      }
    } finally {
      setSavingFt(false);
    }
  };

  const liveMatchedPayment = matchedPayment
    ? payments.find(p => p.id === matchedPayment.id) || matchedPayment
    : null;

  const searchedAmount = parseFloat(amountInput.replace(/,/g, ''));
  const hasAmountInput = !isNaN(searchedAmount) && amountInput.trim() !== '';
  const isAmountMatch =
    liveMatchedPayment && hasAmountInput && Math.abs(liveMatchedPayment.amount - searchedAmount) < 0.01;

  const localUsageBadge = getUsageBadgeMeta(liveMatchedPayment?.serverResult?.usage);
  const serverUsage = normalizeUsageStatus(serverCheckResult?.usage);
  const serverUsageBadge = getUsageBadgeMeta(serverUsage);
  const { ref: extractedRef } = extractSearchTarget(queryInput);

  const showManualFtPanel = Boolean(
    onBindManualFt &&
      (serverCheckResult?.status === 'Found_FT_Pending' ||
        (serverCheckResult?.v2_code && !serverCheckResult?.ref_no && !serverCheckResult?.ref) ||
        (liveMatchedPayment && hasUnresolvedCbeFt(liveMatchedPayment)) ||
        extractedRef.startsWith('v2-'))
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl p-5 border border-slate-200 space-y-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0F4C3A] text-white flex items-center justify-center">
              <CheckCircle2 size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Payment &amp; Receipt Verification
              </h3>
              <p className="text-xs text-slate-500">
                Search local store, check Used/Unused status &amp; resolve CBE FT
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close verify modal"
            className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-500 hover:text-slate-900"
          >
            <X size={15} />
          </button>
        </div>

        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2 text-amber-950 text-xs">
          <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Security Reminder: </span>
            Confirm receipts directly with official bank portals when needed; SMS sender labels can be spoofed.
          </div>
        </div>

        <form onSubmit={handleVerify} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Bank Channel</label>
              <select
                value={selectedBank}
                onChange={e => setSelectedBank(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 bg-white"
              >
                {VERIFY_BANKS.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Expected ETB (Optional)</label>
              <input
                type="number"
                step="0.01"
                value={amountInput}
                onChange={e => {
                  setAmountInput(e.target.value);
                  setSearchTriggered(false);
                }}
                placeholder="e.g. 100.00"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Ref / FT / v2 / Receipt Link / Full SMS *
            </label>
            <textarea
              rows={2}
              value={queryInput}
              onChange={e => {
                setQueryInput(e.target.value);
                setSearchTriggered(false);
              }}
              placeholder="Paste ULI83GY8SE, DLI21ZD3IES, 802979534561, FT..., v2-..., receipt URL, or SMS..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#0F4C3A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="submit"
              disabled={!queryInput.trim()}
              className="py-2.5 px-3 rounded-lg bg-[#0F4C3A] text-white text-xs font-semibold hover:bg-[#0B3B2E] disabled:opacity-40 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Search size={13} />
              <span>Search Local Storage</span>
            </button>
            <button
              type="button"
              disabled={!queryInput.trim() || lookingUpReceipt}
              onClick={handleOfficialReceiptLookup}
              className="py-2.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {lookingUpReceipt ? <Loader2 size={13} className="animate-spin" /> : <ReceiptText size={13} />}
              <span>Official Bank Receipt</span>
            </button>
          </div>
        </form>

        {/* Official Receipt Lookup Result */}
        {receiptLookupError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            {receiptLookupError}
          </div>
        )}

        {receiptLookupResult && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                Official Receipt Endpoint ({receiptLookupResult.bank || selectedBank})
              </span>
              {receiptLookupResult.receiptUrl && (
                <a
                  href={receiptLookupResult.receiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0F4C3A] font-semibold hover:underline flex items-center gap-1 whitespace-nowrap"
                >
                  <span>Open Portal</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
            {receiptLookupResult.receiptUrl && (
              <div className="font-mono text-[11px] text-slate-600 break-all bg-white p-2 rounded border border-slate-200">
                {receiptLookupResult.receiptUrl}
              </div>
            )}
            {receiptLookupResult.message && (
              <div className="text-xs text-slate-700">{receiptLookupResult.message}</div>
            )}
            {receiptLookupResult.ok && receiptLookupResult.status && (
              <div className="text-xs font-semibold text-emerald-700">
                Verification response: HTTP {receiptLookupResult.status}
              </div>
            )}
          </div>
        )}

        {/* Local Search Result */}
        {searchTriggered && (
          <div className="space-y-3">
            {liveMatchedPayment ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800">
                    <CheckCircle2 size={14} className="text-emerald-700" />
                    <span>Found in Local Storage</span>
                  </span>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {localUsageBadge && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${localUsageBadge.className}`}
                      >
                        {localUsageBadge.label}
                      </span>
                    )}
                    {hasUnresolvedCbeFt(liveMatchedPayment) && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold bg-indigo-50 text-indigo-800 border-indigo-200">
                        FT Pending
                      </span>
                    )}
                    {hasAmountInput && (
                      isAmountMatch ? (
                        <span className="text-xs font-semibold text-emerald-700">Amount Matches</span>
                      ) : (
                        <span className="text-xs font-semibold text-amber-800">
                          Mismatch (Expected {searchedAmount.toLocaleString()} vs {liveMatchedPayment.amount.toLocaleString()})
                        </span>
                      )
                    )}
                  </div>
                </div>

                {liveMatchedPayment.type === 'sent' && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900">
                    <strong>Outgoing Payment:</strong> This is a debit sent from your account, not an incoming customer payment.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-200">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Bank</span>
                    <span className="font-semibold text-slate-900">{liveMatchedPayment.bank}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Direction</span>
                    <span className="font-semibold capitalize flex items-center gap-1 text-slate-900">
                      {liveMatchedPayment.type === 'received' ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                      {liveMatchedPayment.type} ({liveMatchedPayment.category || 'other'})
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Amount</span>
                    <span className="font-bold text-sm text-[#0F4C3A] tabular-nums">
                      ETB {liveMatchedPayment.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Counterparty</span>
                    <span className="font-semibold text-slate-900 truncate block">{liveMatchedPayment.counterparty || 'None'}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Reference / FT</span>
                    <span className="font-mono font-semibold text-slate-800 truncate block">
                      {liveMatchedPayment.ftNumber || liveMatchedPayment.reference || 'None'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Date &amp; Time</span>
                    <span className="font-mono text-[11px] text-slate-700">
                      {new Date(liveMatchedPayment.timestamp).toLocaleString()}
                    </span>
                  </div>
                  {liveMatchedPayment.serverResult?.claimed_by && (
                    <div className="col-span-2">
                      <span className="text-[11px] text-slate-500 block">Claimed By</span>
                      <span className="font-semibold text-emerald-800">
                        {liveMatchedPayment.serverResult.claimed_by}
                        {liveMatchedPayment.serverResult.claimed_txn_id
                          ? ` (${liveMatchedPayment.serverResult.claimed_txn_id})`
                          : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <span className="text-[11px] font-semibold text-slate-600 block mb-1">Raw Bank SMS</span>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-700 break-words select-all">
                    {liveMatchedPayment.rawMessage}
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-center space-y-1">
                <XCircle size={20} className="text-rose-600 mx-auto" />
                <div className="text-xs font-bold text-rose-900">Not Found in Local Storage</div>
                <p className="text-xs text-rose-700">
                  No captured SMS matches that reference in your local store. You can still check HuluBet or the official bank portal.
                </p>
              </div>
            )}

            {/* HuluBet Server Check, Wake & Manual FT Resolution */}
            {settings?.serverUrl?.trim() && (
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-semibold text-slate-700">HuluBet Server Status Check</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {onWakeServer && (
                      <button
                        type="button"
                        onClick={handleWakeAndProbe}
                        disabled={waking || checkingServer}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
                      >
                        <Zap size={12} className={waking ? 'animate-pulse' : ''} />
                        <span>{waking ? 'Waking...' : 'Wake & Retry FT'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCheckWithServerReadOnly()}
                      disabled={checkingServer}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {checkingServer ? <Loader2 size={12} className="animate-spin" /> : <Globe size={12} />}
                      <span>Check /api/check</span>
                    </button>
                  </div>
                </div>

                {wakeNotice && (
                  <div
                    className={`p-2.5 rounded-lg border text-xs font-medium ${
                      wakeNotice.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {wakeNotice.text}
                  </div>
                )}

                {serverCheckError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-mono">
                    {serverCheckError}
                  </div>
                )}

                {serverCheckResult && (
                  <div className="space-y-2">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {serverUsageBadge ? (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${serverUsageBadge.className}`}
                            >
                              {serverUsageBadge.label}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-700">
                              Status: {String(serverCheckResult.status || 'Unknown')}
                            </span>
                          )}
                          {serverCheckResult.status === 'Found_FT_Pending' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-indigo-200 bg-indigo-50 text-[11px] font-semibold text-indigo-800">
                              Found_FT_Pending
                            </span>
                          )}
                        </div>
                        {serverCheckResult.agent && (
                          <span className="text-[11px] text-slate-500">
                            Device: <strong className="text-slate-800">{serverCheckResult.agent}</strong>
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/80 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">Ref / FT</span>
                          <span className="font-mono font-semibold text-slate-900 break-all">
                            {serverCheckResult.ref_no || serverCheckResult.ref || serverCheckResult.v2_code || 'Pending'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Claimed Info</span>
                          <span className="font-semibold text-slate-900 break-all">
                            {serverCheckResult.claimed_by
                              ? `${serverCheckResult.claimed_by}${serverCheckResult.claimed_txn_id ? ` · ${serverCheckResult.claimed_txn_id}` : ''}`
                              : 'Not claimed yet'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <pre className="p-3 bg-slate-900 text-emerald-400 rounded-lg font-mono text-[11px] whitespace-pre-wrap break-words overflow-x-auto">
                      {JSON.stringify(serverCheckResult, null, 2)}
                    </pre>
                  </div>
                )}

                {showManualFtPanel && (
                  <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                        <Database size={13} className="text-indigo-700" />
                        <span>Save CBE FT -&gt; Database</span>
                      </div>
                      {(serverCheckResult?.v2_code || liveMatchedPayment?.v2Code || liveMatchedPayment?.serverResult?.v2) && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800 truncate max-w-[150px]">
                          {serverCheckResult?.v2_code || liveMatchedPayment?.v2Code || liveMatchedPayment?.serverResult?.v2}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-indigo-900/80 leading-snug">
                      Paste the CBE <span className="font-mono font-semibold">FT...</span> code or{' '}
                      <span className="font-mono">apps.cbe.com.et</span> receipt URL to bind it into HuluBet Postgres immediately.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={manualFtInput}
                        onChange={e => setManualFtInput(e.target.value)}
                        placeholder="FT26331V9Y3K or CBE link"
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={savingFt || !manualFtInput.trim()}
                        onClick={handleSaveManualFt}
                        className="px-3 py-2 rounded-lg bg-[#0F4C3A] text-white text-xs font-semibold hover:bg-[#0B3B2E] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {savingFt ? 'Saving...' : 'Save FT to DB'}
                      </button>
                    </div>
                    {needsAdminToken && (
                      <input
                        type="password"
                        value={adminTokenInput}
                        onChange={e => setAdminTokenInput(e.target.value)}
                        placeholder="Paste Owner SECRET_TOKEN to write to DB..."
                        className="w-full px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-mono"
                      />
                    )}
                    {manualFtMsg && (
                      <div
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                          manualFtMsg.type === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {manualFtMsg.text}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5 pt-2 border-t border-slate-100">
          <ShieldCheck size={12} className="text-emerald-700" />
          <span>Local, official bank &amp; HuluBet database verification.</span>
        </div>
      </div>
    </div>
  );
};
