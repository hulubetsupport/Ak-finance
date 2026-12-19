import type { PaymentRecord } from '../types/index.ts';
import { isCbeBank, parseBankSms } from './smsParser.ts';

export const DEFAULT_HULUBET_SERVER_URL = 'https://verifiy-server.app.aletcloud.com/webhook/sms';

export function normalizeDefaultHuluBetUrl(rawUrl?: string | null): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return DEFAULT_HULUBET_SERVER_URL;
  try {
    const parsed = new URL(clean);
    if (
      parsed.origin.toLowerCase() === 'https://verifiy-server.app.aletcloud.com' &&
      (parsed.pathname === '' || parsed.pathname === '/')
    ) {
      return DEFAULT_HULUBET_SERVER_URL;
    }
  } catch {
    // Preserve custom user draft
  }
  return clean;
}

export type DeviceRole = 'owner' | 'agent';

export type HuluBetUsageStatus = 'Unused' | 'Used' | 'Sent_Locked' | 'Payout_Verified' | 'Audit_Only';

export type HuluBetSendOutcome =
  | 'synced'
  | 'needs_review'
  | 'silent_skip'
  | 'auth_error'
  | 'retry';

export interface HuluBetWebhookClassification {
  outcome: HuluBetSendOutcome;
  serverStatus: 'Saved' | 'Duplicate' | 'Ignored' | 'Unknown';
  needsReview: boolean;
  needsReviewReason?: string;
  silentSkip: boolean;
  noAutoRetry: boolean;
  errorMessage?: string;
}

export interface HuluBetNormalizedRecord {
  ref?: string;
  v2?: string;
  bank?: string;
  type?: string;
  amount?: number;
  balance?: number;
  agent?: string;
  usage?: HuluBetUsageStatus;
  claimed_by?: string;
  claimed_txn_id?: string;
  reason?: string;
  status?: 'Saved' | 'Duplicate' | 'Ignored' | 'Unknown';
}

export interface HuluBetOverviewStats {
  depositsClaimedEtb: number;
  depositsClaimedCount: number;
  withdrawalsVerifiedEtb: number;
  withdrawalsVerifiedCount: number;
  pendingUnclaimedCount: number;
  pendingUnclaimedEtb: number;
  needsReviewCount: number;
  syncErrorsCount: number;
  latestTelebirrBalance: number | null;
  latestCbeBalance: number | null;
  latestCbeBirrBalance: number | null;
  latestEbirrBalance: number | null;
  latestCoopayEbirrBalance: number | null;
  latestMpesaBalance: number | null;
}

export type HuluBetEndpointPath =
  | '/'
  | '/webhook/sms'
  | '/api/recent'
  | '/api/check'
  | '/api/cbe/retry'
  | '/api/cbe/resolve';

/**
 * Resolve exact HuluBet endpoint URL regardless of whether the user entered the bare origin
 * (`https://verifiy-server.app.aletcloud.com`) or a full path (`/webhook/sms`).
 */
export function resolveHuluBetEndpointUrl(
  baseOrFullUrl: string,
  endpointPath: HuluBetEndpointPath
): string {
  const cleaned = (baseOrFullUrl || '').trim();
  const parsed = new URL(cleaned);
  // Strip any known trailing HuluBet path before appending requested endpoint
  const basePath = parsed.pathname
    .replace(/\/+(webhook\/sms|api\/recent|api\/check|api\/cbe\/retry|api\/cbe\/resolve)\/?$/i, '')
    .replace(/\/+$/, '');
  parsed.pathname = endpointPath === '/' ? basePath || '/' : `${basePath}${endpointPath}`;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

export type AiEndpointPath = '/api/ai/status' | '/api/ai/chat' | '/api/ai/parse-sms';

/**
 * Resolve AI proxy endpoint URL:
 * - On Web / Dev Server: returns relative `/api/ai/*` unless `aiProxyUrl` is explicitly set.
 * - On packaged Android APK (`https://localhost` with no port or `capacitor:`): uses `aiProxyUrl` when configured.
 */
export function resolveAiApiEndpoint(
  endpointPath: AiEndpointPath,
  aiProxyUrl?: string | null
): { url: string | null; reason?: 'missing_apk_backend' | 'invalid_url' } {
  const custom = (aiProxyUrl || '').trim();
  if (custom) {
    try {
      const normalized = /^https?:\/\//i.test(custom) ? custom : `https://${custom}`;
      const parsed = new URL(normalized);
      const basePath = parsed.pathname
        .replace(/\/+(api\/ai\/(status|chat|parse-sms)|webhook\/sms|api\/recent|api\/check)\/?$/i, '')
        .replace(/\/+$/, '');
      parsed.pathname = `${basePath}${endpointPath}`;
      parsed.search = '';
      parsed.hash = '';
      return { url: parsed.toString() };
    } catch {
      return { url: null, reason: 'invalid_url' };
    }
  }

  const isPackagedMobileOrigin =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'capacitor:' ||
      (window.location.hostname === 'localhost' && !window.location.port));

  if (isPackagedMobileOrigin) {
    return { url: null, reason: 'missing_apk_backend' };
  }

  return { url: endpointPath };
}

/**
 * Extract and normalize a CBE FT reference from direct user input or an apps.cbe.com.et URL.
 */
export function normalizeManualFtInput(raw: string): { ok: boolean; ft?: string; error?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a CBE FT number (e.g. FT26331V9Y3K).' };
  }

  // Handle full CBE PDF receipt link (?id=FT26331V9Y3K12345678 or ?id=FT26331V9Y3K)
  const idParamMatch = trimmed.match(/[?&]id=([A-Za-z0-9]+)/i);
  const candidate = (idParamMatch?.[1] || trimmed).toUpperCase().replace(/[^A-Z0-9-]/g, '');

  if (candidate.startsWith('V2-')) {
    return { ok: false, error: 'That is a v2 code. Enter the resolved CBE FT number (starting with FT).' };
  }

  // Standard CBE PDF links append 8 account digits after a 12-char FT code -> 20 chars
  if (/^FT[A-Z0-9]{10}\d{8}$/.test(candidate)) {
    return { ok: true, ft: candidate.slice(0, 12) };
  }

  const ftMatch = trimmed.toUpperCase().match(/\b(FT[A-Z0-9]{8,14})\b/);
  if (ftMatch?.[1]) {
    if (/^FT[A-Z0-9]{10}\d{8}$/.test(ftMatch[1])) {
      return { ok: true, ft: ftMatch[1].slice(0, 12) };
    }
    return { ok: true, ft: ftMatch[1] };
  }

  if (/^FT[A-Z0-9]{8,14}$/.test(candidate)) {
    return { ok: true, ft: candidate };
  }

  return { ok: false, error: 'Invalid CBE FT format. It must start with FT followed by 8–14 letters/digits.' };
}

/**
 * Detect whether a CBE payment still needs an FT reference (either missing ref OR stuck on `v2-`).
 */
export function hasUnresolvedCbeFt(payment: {
  bank: string;
  category?: string;
  ftNumber?: string;
  v2Code?: string;
  reference?: string;
  serverResult?: { ref?: string };
}): boolean {
  if (!isCbeBank(payment.bank)) return false;
  if (payment.category === 'alert' || payment.category === 'atm-card') return false;
  const candidates = [payment.ftNumber, payment.serverResult?.ref, payment.reference];
  for (const c of candidates) {
    if (c && /^FT[A-Z0-9]{6,}$/i.test(c.trim())) {
      return false;
    }
  }
  return true;
}

/**
 * Determine whether an SMS is eligible for automatic forwarding to the HuluBet verify server.
 * Covers Telebirr (127), CBE, CBE Birr, eBirr (KAAFI & COOPay), and M-Pesa Ethiopia, incoming AND outgoing.
 */
export function isTelebirrOrCbeSms(
  sender: string,
  body: string,
  senderMap?: Record<string, string>
): boolean {
  const s = (sender || '').trim().toLowerCase();
  const sFlat = s.replace(/[^a-z0-9]/g, '');
  const b = (body || '').trim().toLowerCase();

  if (
    s === '127' ||
    s.includes('telebirr') ||
    s === 'cbe' ||
    s.includes('commercial bank') ||
    sFlat.startsWith('cbebirr') ||
    sFlat.startsWith('ebirr') ||
    sFlat.startsWith('coopay') ||
    sFlat.startsWith('mpesa') ||
    b.includes('telebirr') ||
    b.includes('commercial bank of ethiopia') ||
    b.includes('mbreciept.cbe.com.et') ||
    b.includes('apps.cbe.com.et') ||
    b.includes('transactioninfo.ethiotelecom.et') ||
    b.includes('cbepay1.cbe.com.et') ||
    b.includes('cbe birr') ||
    b.includes('cbebirr') ||
    b.includes('receipt.ebirr.com') ||
    b.includes('ebirr') ||
    b.includes('coopay') ||
    b.includes('m-pesabusiness.safaricom.et') ||
    b.includes('m-pesa') ||
    b.includes('mpesa')
  ) {
    return true;
  }

  const parsed = parseBankSms(sender || 'Bank', body || '', senderMap);
  return (
    parsed.bank === 'Telebirr' ||
    isCbeBank(parsed.bank) ||
    parsed.bank === 'CBE Birr' ||
    parsed.bank === 'eBirr' ||
    parsed.bank === 'COOPay eBirr' ||
    parsed.bank === 'M-Pesa'
  );
}

export const isVerifyServerSms = isTelebirrOrCbeSms;

/**
 * Classify `/webhook/sms` HTTP + JSON response according to HuluBet rules:
 * - Saved or Duplicate -> synced (never ignored/failed)
 * - Ignored "Not a payment SMS" -> skip silently (remove from retry queue)
 * - Ignored "Missing Ref" or "Missing Amount" -> mark "Needs review" with reason (remove from retry queue)
 * - 401 -> wrong-token error, NO auto-retry
 * - 400 / 500 / 502 / 0 / network error -> retry with exponential backoff
 */
export function classifyHuluBetWebhookResponse(
  httpCode: number,
  rawStatus?: string,
  reason?: string,
  networkOrHttpError?: string
): HuluBetWebhookClassification {
  if (httpCode === 401) {
    return {
      outcome: 'auth_error',
      serverStatus: 'Unknown',
      needsReview: false,
      silentSkip: false,
      noAutoRetry: true,
      errorMessage: networkOrHttpError || 'Wrong or invalid token (HTTP 401). Check your role token in Settings.',
    };
  }

  const normalizedStatus = (rawStatus || '').trim().toLowerCase();
  const cleanReason = (reason || '').trim();

  if (httpCode >= 200 && httpCode < 300) {
    if (normalizedStatus === 'saved' || normalizedStatus.includes('save') || normalizedStatus === 'ok' || normalizedStatus === 'success') {
      return {
        outcome: 'synced',
        serverStatus: 'Saved',
        needsReview: false,
        silentSkip: false,
        noAutoRetry: true,
      };
    }

    if (normalizedStatus === 'duplicate' || normalizedStatus.includes('dup')) {
      return {
        outcome: 'synced',
        serverStatus: 'Duplicate',
        needsReview: false,
        silentSkip: false,
        noAutoRetry: true,
      };
    }

    if (normalizedStatus === 'ignored' || normalizedStatus.includes('ignor')) {
      if (/missing\s*(ref|amount)/i.test(cleanReason)) {
        return {
          outcome: 'needs_review',
          serverStatus: 'Ignored',
          needsReview: true,
          needsReviewReason: cleanReason || 'Missing Ref or Amount',
          silentSkip: false,
          noAutoRetry: true,
        };
      }

      if (/not\s*a\s*payment/i.test(cleanReason) || cleanReason === '') {
        return {
          outcome: 'silent_skip',
          serverStatus: 'Ignored',
          needsReview: false,
          silentSkip: true,
          noAutoRetry: true,
          needsReviewReason: cleanReason || 'Not a payment SMS',
        };
      }

      // Any other explicit Ignored reason defaults to Needs review so nothing gets lost silently
      return {
        outcome: 'needs_review',
        serverStatus: 'Ignored',
        needsReview: true,
        needsReviewReason: cleanReason,
        silentSkip: false,
        noAutoRetry: true,
      };
    }

    // 2xx OK without explicit Ignored wording counts as Saved
    return {
      outcome: 'synced',
      serverStatus: 'Saved',
      needsReview: false,
      silentSkip: false,
      noAutoRetry: true,
    };
  }

  return {
    outcome: 'retry',
    serverStatus: 'Unknown',
    needsReview: false,
    silentSkip: false,
    noAutoRetry: false,
    errorMessage: networkOrHttpError || (httpCode > 0 ? `HTTP ${httpCode}` : 'Network error reaching HuluBet server'),
  };
}

/**
 * Exponential backoff delay in ms for HuluBet offline queue:
 * 15s -> 30s -> 60s -> 120s -> 240s -> 300s (max 5 minutes)
 */
export function computeExponentialBackoffMs(failedTries: number): number {
  const safeTries = Math.max(1, Math.floor(failedTries || 1));
  const seconds = Math.min(300, 15 * Math.pow(2, safeTries - 1));
  return seconds * 1000;
}

export function isQueueItemDueForRetry(
  item: { status: string; tries?: number; nextRetryAt?: number; authError?: boolean },
  now: number = Date.now()
): boolean {
  if (item.authError) return false;
  if (item.status !== 'pending' && item.status !== 'failed') return false;
  if (!item.nextRetryAt || item.nextRetryAt <= 0) return true;
  return now >= item.nextRetryAt;
}

export function normalizeUsageStatus(raw?: unknown): HuluBetUsageStatus | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const v = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (v === 'unused') return 'Unused';
  if (v === 'used' || v === 'claimed') return 'Used';
  if (v === 'sent_locked' || v === 'locked') return 'Sent_Locked';
  if (v === 'payout_verified' || v === 'verified') return 'Payout_Verified';
  if (v === 'audit_only' || v === 'audit') return 'Audit_Only';
  return undefined;
}

/**
 * Detect rows that accidentally hit `GET /` (healthcheck `{"status":"ok"}`) instead of `/webhook/sms`.
 * Older native background sync called base URL without appending `/webhook/sms` and treated HTTP 200 as `sent`.
 */
export function isInvalidHealthcheckSyncResult(
  msgStatus?: string | null,
  serverResult?: { status?: string; raw?: string; ref?: string; bank?: string; usage?: string } | null
): boolean {
  if (msgStatus !== 'sent' || !serverResult) return false;
  const raw = (serverResult.raw || '').trim();
  const st = (serverResult.status || '').trim().toLowerCase();
  if (raw === '{"status":"ok"}' || raw === '{"status": "ok"}') return true;
  if ((st === 'ok' || st === 'unknown') && !serverResult.ref && !serverResult.bank && !serverResult.usage) {
    try {
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && String(parsed.status || '').toLowerCase() === 'ok' && !parsed.bank && !parsed.ref) {
        return true;
      }
    } catch {}
  }
  return false;
}

/**
 * Sanitize optional HuluBet server record payload: preserve non-empty fields only.
 */
export function normalizeHuluBetServerRecord(raw: unknown): HuluBetNormalizedRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const pickStr = (val: unknown): string | undefined =>
    typeof val === 'string' && val.trim() ? val.trim() : undefined;
  const pickNum = (val: unknown): number | undefined => {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() && Number.isFinite(Number(val))) return Number(val);
    return undefined;
  };

  const ref = pickStr(r.ref ?? r.ref_no ?? r.reference);
  const v2 = pickStr(r.v2 ?? r.v2_code ?? r.v2Code);
  const bank = pickStr(r.bank);
  const type = pickStr(r.type ?? r.tx_type);
  const amount = pickNum(r.amount);
  const balance = pickNum(r.balance);
  const agent = pickStr(r.agent);
  const usage = normalizeUsageStatus(r.usage ?? r.status);
  const claimedBy = pickStr(r.claimed_by ?? r.claimedBy);
  const claimedTxnId = pickStr(r.claimed_txn_id ?? r.claimedTxnId);
  const reason = pickStr(r.reason);

  const rawStatus = pickStr(r.status)?.toLowerCase();
  let status: 'Saved' | 'Duplicate' | 'Ignored' | 'Unknown' | undefined;
  if (rawStatus === 'saved' || rawStatus === 'ok' || rawStatus === 'success') status = 'Saved';
  else if (rawStatus === 'duplicate') status = 'Duplicate';
  else if (rawStatus === 'ignored') status = 'Ignored';

  return {
    ...(ref ? { ref } : {}),
    ...(v2 ? { v2 } : {}),
    ...(bank ? { bank } : {}),
    ...(type ? { type } : {}),
    ...(amount !== undefined ? { amount } : {}),
    ...(balance !== undefined ? { balance } : {}),
    ...(agent ? { agent } : {}),
    ...(usage ? { usage } : {}),
    ...(claimedBy ? { claimed_by: claimedBy } : {}),
    ...(claimedTxnId ? { claimed_txn_id: claimedTxnId } : {}),
    ...(reason ? { reason } : {}),
    ...(status ? { status } : {}),
  };
}

export function normalizeRefKey(ref?: string | null): string {
  return (ref || '').trim().toUpperCase();
}

function normalizeWalletBankLabel(rawBank?: unknown, rawWallet?: unknown, rawProvider?: unknown): string | undefined {
  const bFlat = typeof rawBank === 'string' ? rawBank.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const wFlat = typeof rawWallet === 'string' ? rawWallet.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const pFlat = typeof rawProvider === 'string' ? rawProvider.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (!bFlat && !wFlat && !pFlat) return undefined;
  if (bFlat === 'cbebirr' || wFlat === 'cbebirr') return 'CBE Birr';
  if (bFlat.includes('coopay') || wFlat.includes('coopay') || pFlat.includes('coopay')) return 'COOPay eBirr';
  if (bFlat === 'ebirr' || bFlat.includes('kaafi') || wFlat === 'ebirr' || wFlat.includes('kaafi') || pFlat.includes('kaafi')) return 'eBirr';
  if (bFlat === 'mpesa' || wFlat === 'mpesa') return 'M-Pesa';
  return typeof rawBank === 'string' && rawBank.trim() ? rawBank.trim() : typeof rawWallet === 'string' ? rawWallet.trim() : undefined;
}

export function extractRecentArrayFromPayload(payload: unknown): HuluBetNormalizedRecord[] {
  let rawItems: unknown[] = [];
  if (Array.isArray(payload)) {
    rawItems = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const bucketDefs: Array<[string, string | null]> = [
      ['cbe', 'CBE'],
      ['telebirr', 'Telebirr'],
      ['cbebirr', 'CBE Birr'],
      ['cbe_birr', 'CBE Birr'],
      ['ebirr', 'eBirr'],
      ['kaafi', 'eBirr'],
      ['coopay', 'COOPay eBirr'],
      ['ebirr_coopay', 'COOPay eBirr'],
      ['ebirrcoopay', 'COOPay eBirr'],
      ['mpesa', 'M-Pesa'],
      ['m_pesa', 'M-Pesa'],
      ['wallets', null],
    ];
    const hasBucket = bucketDefs.some(([key]) => Array.isArray(obj[key]));
    if (hasBucket) {
      const combined: unknown[] = [];
      for (const [key, defaultBankName] of bucketDefs) {
        const list = obj[key];
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              const normalizedBank =
                normalizeWalletBankLabel(rec.bank, rec.wallet, rec.provider) || defaultBankName || undefined;
              combined.push(normalizedBank ? { ...rec, bank: normalizedBank } : rec);
            } else {
              combined.push(item);
            }
          }
        }
      }
      rawItems = combined;
    } else {
      const candidate = obj.items ?? obj.rows ?? obj.transactions ?? obj.records ?? obj.recent ?? obj.data;
      if (Array.isArray(candidate)) {
        rawItems = candidate;
      }
    }
  }
  return rawItems
    .map(normalizeHuluBetServerRecord)
    .filter((item): item is HuluBetNormalizedRecord => Boolean(item));
}

export function computeHuluBetOverviewStats(payments: PaymentRecord[]): HuluBetOverviewStats {
  let depositsClaimedEtb = 0;
  let depositsClaimedCount = 0;
  let withdrawalsVerifiedEtb = 0;
  let withdrawalsVerifiedCount = 0;
  let pendingUnclaimedCount = 0;
  let pendingUnclaimedEtb = 0;
  let needsReviewCount = 0;
  let syncErrorsCount = 0;
  let latestTelebirrBalance: number | null = null;
  let latestTelebirrTs = -1;
  let latestCbeBalance: number | null = null;
  let latestCbeTs = -1;
  let latestCbeBirrBalance: number | null = null;
  let latestCbeBirrTs = -1;
  let latestEbirrBalance: number | null = null;
  let latestEbirrTs = -1;
  let latestCoopayEbirrBalance: number | null = null;
  let latestCoopayEbirrTs = -1;
  let latestMpesaBalance: number | null = null;
  let latestMpesaTs = -1;

  for (const p of payments) {
    if (p.isHidden) continue;

    if (p.needsReview) {
      needsReviewCount++;
    }
    if (p.syncStatus === 'failed' || p.authError) {
      syncErrorsCount++;
    }

    const usage = p.serverResult?.usage;
    const isDup = Boolean(p.isDuplicate);
    const amt = Number(p.amount) || 0;

    if (!isDup && p.category !== 'alert') {
      if (usage === 'Used') {
        depositsClaimedEtb += amt;
        depositsClaimedCount++;
      } else if (usage === 'Payout_Verified') {
        withdrawalsVerifiedEtb += amt;
        withdrawalsVerifiedCount++;
      } else if (usage === 'Unused') {
        pendingUnclaimedCount++;
        pendingUnclaimedEtb += amt;
      } else if (p.syncStatus === 'pending' && p.type !== 'sent') {
        pendingUnclaimedCount++;
        pendingUnclaimedEtb += amt;
      }
    }

    const bal = p.balance ?? p.extractedBalance;
    if (bal !== undefined && Number.isFinite(bal) && p.category !== 'alert') {
      const bankLower = (p.bank || '').toLowerCase();
      if (bankLower.includes('telebirr') && p.timestamp > latestTelebirrTs) {
        latestTelebirrTs = p.timestamp;
        latestTelebirrBalance = bal;
      } else if (isCbeBank(p.bank) && p.timestamp > latestCbeTs) {
        latestCbeTs = p.timestamp;
        latestCbeBalance = bal;
      } else if ((bankLower.includes('cbe birr') || bankLower.includes('cbebirr')) && p.timestamp > latestCbeBirrTs) {
        latestCbeBirrTs = p.timestamp;
        latestCbeBirrBalance = bal;
      } else if (bankLower.includes('coopay') && p.timestamp > latestCoopayEbirrTs) {
        latestCoopayEbirrTs = p.timestamp;
        latestCoopayEbirrBalance = bal;
      } else if (bankLower.includes('ebirr') && p.timestamp > latestEbirrTs) {
        latestEbirrTs = p.timestamp;
        latestEbirrBalance = bal;
      } else if ((bankLower.includes('m-pesa') || bankLower.includes('mpesa')) && p.timestamp > latestMpesaTs) {
        latestMpesaTs = p.timestamp;
        latestMpesaBalance = bal;
      }
    }
  }

  return {
    depositsClaimedEtb,
    depositsClaimedCount,
    withdrawalsVerifiedEtb,
    withdrawalsVerifiedCount,
    pendingUnclaimedCount,
    pendingUnclaimedEtb,
    needsReviewCount,
    syncErrorsCount,
    latestTelebirrBalance,
    latestCbeBalance,
    latestCbeBirrBalance,
    latestEbirrBalance,
    latestCoopayEbirrBalance,
    latestMpesaBalance,
  };
}

export interface MergeableServerResult {
  smsId: number;
  httpCode: number;
  status: 'Saved' | 'Duplicate' | 'Ignored' | 'Unknown';
  ref?: string;
  v2?: string;
  reason?: string;
  raw?: string;
  at: number;
  bank?: string;
  type?: string;
  amount?: number;
  balance?: number;
  agent?: string;
  usage?: HuluBetUsageStatus;
  claimed_by?: string;
  claimed_txn_id?: string;
  needsReview?: boolean;
  needsReviewReason?: string;
  lastCheckedAt?: number;
}

/**
 * Check whether applying `patch` changes any meaningful server field (ignoring `lastCheckedAt`).
 * Prevents redundant SQLite writes, localStorage serialization, and full-ledger UI re-renders.
 */
export function hasMeaningfulServerResultChange(
  prev: Partial<MergeableServerResult> | undefined,
  patch: Partial<MergeableServerResult>
): boolean {
  if (!prev) return true;
  if (patch.ref && patch.ref !== prev.ref) return true;
  if (patch.v2 && patch.v2 !== prev.v2) return true;
  if (patch.bank && patch.bank !== prev.bank) return true;
  if (patch.type && patch.type !== prev.type) return true;
  if (patch.amount !== undefined && patch.amount !== prev.amount) return true;
  if (patch.balance !== undefined && patch.balance !== prev.balance) return true;
  if (patch.agent && patch.agent !== prev.agent) return true;
  if (patch.usage && patch.usage !== prev.usage) return true;
  if (patch.claimed_by !== undefined && patch.claimed_by !== prev.claimed_by) return true;
  if (patch.claimed_txn_id !== undefined && patch.claimed_txn_id !== prev.claimed_txn_id) return true;
  if (patch.needsReview !== undefined && patch.needsReview !== prev.needsReview) return true;
  if (patch.needsReviewReason !== undefined && patch.needsReviewReason !== prev.needsReviewReason) return true;
  if (patch.status && patch.status !== prev.status) return true;
  return false;
}

/**
 * Merge a server patch into an existing serverResult entry while preserving serialized fields in `raw`
 * so SQLite rows on Android retain usage/claimed_by/v2 metadata cleanly across restarts.
 */
export function buildMergedServerResult(
  smsId: number,
  prev: Partial<MergeableServerResult> | undefined,
  patch: Partial<MergeableServerResult>,
  now: number = Date.now()
): MergeableServerResult {
  const base: MergeableServerResult = {
    smsId,
    httpCode: 200,
    status: 'Saved',
    at: now,
    ...(prev || {}),
  };

  const merged: MergeableServerResult = {
    ...base,
    ...patch,
    smsId,
    ref: patch.ref || base.ref || '',
    v2: patch.v2 || base.v2,
    at: patch.at ?? base.at ?? now,
  };

  let parsedRaw: Record<string, unknown> = {};
  if (base.raw) {
    try {
      const obj = JSON.parse(base.raw);
      if (obj && typeof obj === 'object') parsedRaw = obj as Record<string, unknown>;
    } catch {}
  }
  const mergedRawObj: Record<string, unknown> = {
    ...parsedRaw,
    ...(merged.ref ? { ref: merged.ref } : {}),
    ...(merged.v2 ? { v2: merged.v2 } : {}),
    ...(merged.bank ? { bank: merged.bank } : {}),
    ...(merged.type ? { type: merged.type } : {}),
    ...(merged.amount !== undefined ? { amount: merged.amount } : {}),
    ...(merged.balance !== undefined ? { balance: merged.balance } : {}),
    ...(merged.agent ? { agent: merged.agent } : {}),
    ...(merged.usage ? { usage: merged.usage } : {}),
    ...(merged.claimed_by ? { claimed_by: merged.claimed_by } : {}),
    ...(merged.claimed_txn_id ? { claimed_txn_id: merged.claimed_txn_id } : {}),
    ...(merged.needsReview !== undefined ? { needsReview: merged.needsReview } : {}),
    ...(merged.needsReviewReason ? { needsReviewReason: merged.needsReviewReason } : {}),
    status: merged.status || 'Saved',
  };
  merged.raw = JSON.stringify(mergedRawObj);
  return merged;
}

export function formatSyncedToastText(count: number = 1, isAmharic: boolean = false): string {
  const safeCount = Math.max(0, Math.floor(count));
  if (isAmharic) {
    return safeCount > 1 ? `Synced · ${safeCount} ተመሳስሏል` : 'Synced';
  }
  return safeCount > 1 ? `Synced · ${safeCount}` : 'Synced';
}

