import {
  PaymentRecord,
  Account,
  WithdrawalRecord,
  AppSettings,
  SyncLogEntry,
  SyncStatus,
  ServerResultRecord,
  MonthlyBudget,
  PaymentCategory,
  PaymentType,
} from '../types/index.ts';
import {
  parseBankSms,
  buildOfficialReceiptUrl,
  isCbeBank,
} from '../utils/smsParser.ts';
import { SmsParseMemoCache, hashSenderBankMap } from '../utils/ledgerCache.ts';
import {
  resolveAllowedAiModel,
} from '../constants/aiModels.ts';
import {
  normalizeEpochTimestamp,
  parseAkFinanceCsvFiles,
  CsvImportInspection,
} from '../utils/csvImport.ts';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  DEFAULT_HULUBET_SERVER_URL,
  normalizeDefaultHuluBetUrl,
  resolveHuluBetEndpointUrl,
  isTelebirrOrCbeSms,
  classifyHuluBetWebhookResponse,
  computeExponentialBackoffMs,
  isQueueItemDueForRetry,
  normalizeHuluBetServerRecord,
  extractRecentArrayFromPayload,
  normalizeRefKey,
  isInvalidHealthcheckSyncResult,
  normalizeManualFtInput,
  resolveAiApiEndpoint,
  HuluBetNormalizedRecord,
  HuluBetEndpointPath,
} from '../utils/hulubetSync.ts';
import {
  NativeSmsMessage,
  NativeServerResult,
  getNativeSettings,
  saveNativeSettings,
  getNativeMessages,
  deleteNativeMessage,
  clearAllNativeMessages,
  clearAllNativeState,
  insertNativeTestSmsWithId,
  importNativeMessagesBatch,
  updateNativeMessageStatus,
  getNativeOpeningBalances,
  saveNativeOpeningBalance,
  saveNativeOpeningBalancesBatch,
  getNativeSmsOverrides,
  saveNativeSmsOverride,
  saveNativeSmsOverridesBatch,
  getNativeSenderBankMap,
  saveNativeSenderBankMap,
  saveNativeSenderBankMapBatch,
  deleteNativeSenderBankMap,
  getNativeCounterpartyTags,
  saveNativeCounterpartyTag,
  saveNativeCounterpartyTagsBatch,
  getNativeServerResults,
  saveNativeServerResult,
  mergeNativeServerResult,
  mergeNativeServerResultsBatch,
  saveNativeServerResultsBatch,
  invalidateNativeLookupCaches,
  getAiParsedCache,
  saveAiParsedCacheEntry,
  isAndroidNative,
} from '../utils/nativeBridge.ts';

const LOCAL_STORAGE_KEYS = {
  CUSTOM_ACCOUNTS: 'ak_custom_accounts_v2',
  ARCHIVED_ACCOUNTS: 'ak_archived_accounts_v2',
  HIDDEN_BANKS: 'ak_hidden_banks_v2',
  ACCOUNT_ORDER: 'ak_account_order_v2',
  WITHDRAWALS: 'ak_withdrawals_v2',
  LOGS: 'ak_sync_logs_v2',
  UI_PREFS: 'ak_ui_prefs_v2',
  BUDGETS: 'ak_monthly_budgets_v2',
};

export const DEFAULT_BANK_ACCOUNTS: Omit<Account, 'balance' | 'receivedThisMonth' | 'sentThisMonth' | 'hasSyncedBalance'>[] = [
  {
    id: 'acc-telebirr',
    name: 'Telebirr',
    bank: 'Telebirr',
    shortCode: 'TLB',
    senderIds: ['127', 'Telebirr'],
    type: 'mobile',
    accountNumber: '127',
    maskedNumber: '127 · Telebirr',
    accent: 'blue',
    brandColor: '#009EDB',
    logoUrl: '/assets/aistudio/unnamed__2__485a8cc8.jpg',
    orderIndex: 0,
  },
  {
    id: 'acc-cbe',
    name: 'Commercial Bank of Ethiopia',
    bank: 'CBE',
    shortCode: 'CBE',
    senderIds: ['CBE'],
    type: 'operating',
    accountNumber: '1000****4819',
    maskedNumber: 'CBE · 4819',
    accent: 'purple',
    brandColor: '#7A1C5A',
    logoUrl: '/assets/aistudio/images__1__1__5e8bafae.jpg',
    orderIndex: 1,
  },
  {
    id: 'acc-cbebirr',
    name: 'CBE Birr',
    bank: 'CBE Birr',
    shortCode: 'CBR',
    senderIds: ['CBEBirr', 'CBE_Birr', 'CBE Birr'],
    type: 'mobile',
    accountNumber: 'CBEBirr',
    maskedNumber: 'CBE Birr · Wallet',
    accent: 'purple',
    brandColor: '#7E22CE',
    logoUrl: '/assets/aistudio/unnamed_7fff1002.png',
    orderIndex: 2,
  },
  {
    id: 'acc-ebirr',
    name: 'eBirr (KAAFI)',
    bank: 'eBirr',
    shortCode: 'EBR',
    senderIds: ['eBirr', 'EBIRR', 'EBIRR-KAAFI'],
    type: 'mobile',
    accountNumber: 'EBIRR-KAAFI',
    maskedNumber: 'eBirr · KAAFI',
    accent: 'emerald',
    brandColor: '#169641',
    logoUrl: '/assets/aistudio/images__4__b528dec8.png',
    orderIndex: 3,
  },
  {
    id: 'acc-coopay-ebirr',
    name: 'COOPay eBirr',
    bank: 'COOPay eBirr',
    shortCode: 'CPE',
    senderIds: ['COOPayEBIRR', 'EBIRR-COOPay'],
    type: 'mobile',
    accountNumber: 'COOPayEBIRR',
    maskedNumber: 'COOPay · eBirr',
    accent: 'cyan',
    brandColor: '#0B7DA8',
    logoUrl: '/assets/aistudio/20261219_134127_1da26fe1.jpg',
    orderIndex: 4,
  },
  {
    id: 'acc-mpesa',
    name: 'Safaricom M-Pesa',
    bank: 'M-Pesa',
    shortCode: 'MPS',
    senderIds: ['M-PESA', 'MPESA'],
    type: 'mobile',
    accountNumber: 'M-PESA',
    maskedNumber: 'M-Pesa · Safaricom',
    accent: 'emerald',
    brandColor: '#16A34A',
    logoUrl: '/assets/aistudio/images__2__44b668db.png',
    orderIndex: 5,
  },
  {
    id: 'acc-awash',
    name: 'Awash Bank',
    bank: 'Awash Bank',
    shortCode: 'AWH',
    senderIds: ['AwashBank', 'Awash'],
    type: 'operating',
    accountNumber: '0132****3321',
    maskedNumber: 'Awash · 3321',
    accent: 'amber',
    brandColor: '#E67300',
    logoUrl: '/assets/aistudio/images__1__3__de75fa72.jpg',
    orderIndex: 6,
  },
  {
    id: 'acc-dashen',
    name: 'Dashen Bank',
    bank: 'Dashen Bank',
    shortCode: 'DSH',
    senderIds: ['Dashen', 'DashenBank'],
    type: 'operating',
    accountNumber: '0021****5510',
    maskedNumber: 'Dashen · 5510',
    accent: 'cyan',
    brandColor: '#0B2055',
    logoUrl: '/assets/aistudio/images__1__2__b5cc990f.jpg',
    orderIndex: 7,
  },
  {
    id: 'acc-boa',
    name: 'Bank of Abyssinia',
    bank: 'Bank of Abyssinia',
    shortCode: 'BOA',
    senderIds: ['BOA', 'Abyssinia'],
    type: 'operating',
    accountNumber: '0412****9901',
    maskedNumber: 'BOA · 9901',
    accent: 'gold',
    brandColor: '#E49600',
    logoUrl: '/assets/aistudio/images__1__4__6fad4b0d.jpg',
    orderIndex: 8,
  },
];

class DatabaseService {
  private readonly smsParseCache = new SmsParseMemoCache(4000);

  private getUiPrefs(): Record<string, any> {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.UI_PREFS);
      if (stored) return JSON.parse(stored);
    } catch {}
    return {};
  }

  private saveUiPrefs(prefs: Record<string, any>): void {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.UI_PREFS, JSON.stringify(prefs));
    } catch {}
  }

  public async getSettings(): Promise<AppSettings> {
    const native = await getNativeSettings();
    const uiPrefs = this.getUiPrefs();

    const baseSenders = (native.senders || 'CBE,127,Telebirr,CBEBirr,eBirr,EBIRR-KAAFI,COOPayEBIRR,EBIRR-COOPay,M-PESA,MPESA,AwashBank,Dashen,BOA')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const archivedSet = new Set(this.getArchivedBankIds());
    const walletSendersToEnsure: Array<[string, string]> = [
      ['acc-cbebirr', 'CBEBirr'],
      ['acc-ebirr', 'eBirr'],
      ['acc-ebirr', 'EBIRR-KAAFI'],
      ['acc-coopay-ebirr', 'COOPayEBIRR'],
      ['acc-coopay-ebirr', 'EBIRR-COOPay'],
      ['acc-mpesa', 'M-PESA'],
      ['acc-mpesa', 'MPESA'],
    ];
    const sendersLower = new Set(baseSenders.map(s => s.toLowerCase()));
    const sendersArr = [...baseSenders];
    for (const [accId, code] of walletSendersToEnsure) {
      if (!archivedSet.has(accId) && !sendersLower.has(code.toLowerCase())) {
        sendersArr.push(code);
        sendersLower.add(code.toLowerCase());
      }
    }

    const deviceRole: 'owner' | 'agent' = uiPrefs.deviceRole === 'agent' ? 'agent' : 'owner';
    const roleTokens: { owner?: string; agent?: string } = {
      ...(uiPrefs.roleTokens && typeof uiPrefs.roleTokens === 'object' ? uiPrefs.roleTokens : {}),
    };
    if (native.token && !roleTokens[deviceRole]) {
      roleTokens[deviceRole] = native.token;
    }

    const activeToken = native.token || roleTokens[deviceRole] || '';
    const defaultLabel = deviceRole === 'owner' ? 'Owner' : 'Agent 1';

    return {
      serverUrl: normalizeDefaultHuluBetUrl(native.url),
      secretKey: activeToken,
      httpMethod: 'GET',
      retryIntervalSeconds: native.interval,
      mode: native.mode,
      deviceRole,
      deviceLabel: typeof uiPrefs.deviceLabel === 'string' && uiPrefs.deviceLabel.trim() ? uiPrefs.deviceLabel.trim() : defaultLabel,
      roleTokens,
      allowedSenders: sendersArr,
      language: uiPrefs.language === 'am' ? 'am' : 'en',
      hideBalances: !!uiPrefs.hideBalances,
      soundEnabled: uiPrefs.soundEnabled !== false,
      excludeHiddenFromTotal: !!uiPrefs.excludeHiddenFromTotal,
      startHiddenAfterUnlock: !!uiPrefs.startHiddenAfterUnlock,
      serviceRunning: true,
      aiEnabled: uiPrefs.aiEnabled !== false,
      aiAutoParseUnknown: !!uiPrefs.aiAutoParseUnknown,
      aiModel: resolveAllowedAiModel(uiPrefs.aiModel),
      aiProxyUrl: typeof uiPrefs.aiProxyUrl === 'string' ? uiPrefs.aiProxyUrl.trim() : '',
    };
  }

  public async saveSettings(newSettings: Partial<AppSettings>): Promise<AppSettings> {
    const uiPrefs = this.getUiPrefs();
    const currentRole: 'owner' | 'agent' = newSettings.deviceRole === 'agent'
      ? 'agent'
      : newSettings.deviceRole === 'owner'
        ? 'owner'
        : uiPrefs.deviceRole === 'agent'
          ? 'agent'
          : 'owner';

    const existingRoleTokens: { owner?: string; agent?: string } = {
      ...(uiPrefs.roleTokens && typeof uiPrefs.roleTokens === 'object' ? uiPrefs.roleTokens : {}),
      ...(newSettings.roleTokens || {}),
    };

    const toNative: any = { method: 'GET' };
    if (newSettings.serverUrl !== undefined) toNative.url = newSettings.serverUrl;
    if (newSettings.secretKey !== undefined) {
      toNative.token = newSettings.secretKey;
      existingRoleTokens[currentRole] = newSettings.secretKey;
    } else if (newSettings.deviceRole !== undefined && existingRoleTokens[currentRole] !== undefined) {
      toNative.token = existingRoleTokens[currentRole] || '';
    }
    if (newSettings.retryIntervalSeconds !== undefined) toNative.interval = newSettings.retryIntervalSeconds;
    if (newSettings.mode !== undefined) toNative.mode = newSettings.mode;
    if (newSettings.allowedSenders !== undefined) toNative.senders = newSettings.allowedSenders.join(',');

    await saveNativeSettings(toNative);

    uiPrefs.deviceRole = currentRole;
    uiPrefs.roleTokens = existingRoleTokens;
    if (newSettings.deviceLabel !== undefined) uiPrefs.deviceLabel = newSettings.deviceLabel;
    if (newSettings.language !== undefined) uiPrefs.language = newSettings.language;
    if (newSettings.hideBalances !== undefined) uiPrefs.hideBalances = newSettings.hideBalances;
    if (newSettings.soundEnabled !== undefined) uiPrefs.soundEnabled = newSettings.soundEnabled;
    if (newSettings.excludeHiddenFromTotal !== undefined) uiPrefs.excludeHiddenFromTotal = newSettings.excludeHiddenFromTotal;
    if (newSettings.startHiddenAfterUnlock !== undefined) uiPrefs.startHiddenAfterUnlock = newSettings.startHiddenAfterUnlock;
    if (newSettings.aiEnabled !== undefined) uiPrefs.aiEnabled = newSettings.aiEnabled;
    if (newSettings.aiAutoParseUnknown !== undefined) uiPrefs.aiAutoParseUnknown = newSettings.aiAutoParseUnknown;
    if (newSettings.aiModel !== undefined) uiPrefs.aiModel = resolveAllowedAiModel(newSettings.aiModel);
    if (newSettings.aiProxyUrl !== undefined) uiPrefs.aiProxyUrl = String(newSettings.aiProxyUrl || '').trim();
    this.saveUiPrefs(uiPrefs);

    return this.getSettings();
  }

  public async getSenderBankMap(): Promise<Record<string, string>> {
    return getNativeSenderBankMap();
  }

  public async saveSenderBankMapping(sender: string, bankName: string): Promise<void> {
    await saveNativeSenderBankMap(sender, bankName);
    const settings = await this.getSettings();
    if (!settings.allowedSenders.some(s => s.toLowerCase() === sender.toLowerCase())) {
      const updated = [...settings.allowedSenders, sender];
      await this.saveSettings({ allowedSenders: updated });
    }
  }

  public async deleteSenderBankMapping(sender: string): Promise<void> {
    await deleteNativeSenderBankMap(sender);
  }

  public async getOpeningBalances(): Promise<Record<string, number>> {
    return getNativeOpeningBalances();
  }

  public async saveOpeningBalance(bank: string, amount: number): Promise<void> {
    await saveNativeOpeningBalance(bank, amount);
  }

  public async saveSmsOverride(
    smsId: string,
    override: {
      counterparty?: string | null;
      direction?: string | null;
      note?: string;
      tag?: string;
      isHidden?: boolean;
      reference?: string;
      category?: string;
    }
  ): Promise<void> {
    await saveNativeSmsOverride(
      Number(smsId),
      override.counterparty ?? null,
      override.direction ?? null,
      override.note || '',
      !!override.isHidden,
      override.tag || '',
      override.reference || '',
      override.category
    );
    if (override.tag && override.counterparty) {
      await saveNativeCounterpartyTag(override.counterparty.trim(), override.tag.trim());
    }
  }

  public async getCounterpartyTags(): Promise<Record<string, string>> {
    return getNativeCounterpartyTags();
  }

  public async saveCounterpartyTag(counterparty: string, tag: string): Promise<void> {
    await saveNativeCounterpartyTag(counterparty, tag);
  }

  public async getAllPayments(includeHidden = false): Promise<PaymentRecord[]> {
    const [messages, overrides, senderMap, counterpartyTags, serverResults] = await Promise.all([
      getNativeMessages(),
      getNativeSmsOverrides(),
      getNativeSenderBankMap(),
      getNativeCounterpartyTags(),
      getNativeServerResults(),
    ]);
    const aiCache = getAiParsedCache();
    const senderMapHash = hashSenderBankMap(senderMap);

    const parsedList: PaymentRecord[] = messages.map(msg => {
      const parsed = this.smsParseCache.getOrParse(
        msg.sender || 'Bank',
        msg.body || '',
        senderMap,
        senderMapHash,
        parseBankSms
      );
      const aiEntry = aiCache[String(msg.id)];

      let status: SyncStatus = 'local';
      if (msg.status === 'sent') status = 'sent';
      else if (msg.status === 'local') status = 'local';
      else if (msg.status === 'failed') status = 'failed';
      else status = 'pending';

      const ov = overrides[String(msg.id)];
      const sr = serverResults[String(msg.id)];

      // Merge AI cached extraction only when local deterministic parser could not extract amount or bank
      let bank = parsed.bank;
      let amount = parsed.amount;
      let amountCents = parsed.amountCents;
      let amountSantim = parsed.amountSantim ?? parsed.amountCents;
      let fee = parsed.fee;
      let feeCents = parsed.feeCents;
      let balance = parsed.balance;
      let balanceSantim = parsed.balanceSantim;
      let counterparty = parsed.counterparty;
      let type: PaymentType = parsed.type;
      let category: PaymentCategory = parsed.category;
      let ftNumber = parsed.ftNumber;
      let v2Code = parsed.v2Code;
      let reference = parsed.reference || `SMS-${msg.id}`;
      let receiptUrl = parsed.receiptUrl;
      let aiParsed = false;

      if (aiEntry && (parsed.amount === 0 || parsed.bank === 'Unknown' || parsed.category === 'alert')) {
        if (aiEntry.bank && (parsed.bank === 'Unknown' || !parsed.bank)) bank = aiEntry.bank;
        if (typeof aiEntry.amount === 'number' && aiEntry.amount > 0 && parsed.amount === 0) {
          amount = aiEntry.amount;
          amountCents = Math.round(aiEntry.amount * 100);
          amountSantim = amountCents;
        }
        if (typeof aiEntry.fee === 'number' && aiEntry.fee > 0 && fee === undefined) {
          fee = aiEntry.fee;
          feeCents = Math.round(aiEntry.fee * 100);
        }
        if (typeof aiEntry.balance === 'number' && balance === undefined) {
          balance = aiEntry.balance;
          balanceSantim = Math.round(aiEntry.balance * 100);
        }
        if (aiEntry.counterparty && !counterparty) counterparty = aiEntry.counterparty;
        if (aiEntry.type && type === 'unknown') type = aiEntry.type;
        if (aiEntry.category && (category === 'other' || category === 'alert')) {
          category = aiEntry.category as PaymentCategory;
        }
        if (aiEntry.reference && reference.startsWith('SMS-')) reference = aiEntry.reference;
        if (aiEntry.receiptUrl && !receiptUrl) receiptUrl = aiEntry.receiptUrl;
        aiParsed = true;
      }

      let serverResultObj: ServerResultRecord | undefined = undefined;
      if (sr) {
        let parsedRaw: any = {};
        if (sr.raw) {
          try {
            parsedRaw = JSON.parse(sr.raw);
          } catch {}
        }
        serverResultObj = {
          smsId: sr.smsId,
          httpCode: sr.httpCode,
          status: (sr.status as any) || 'Unknown',
          ref: sr.ref || parsedRaw.ref,
          reason: sr.reason || parsedRaw.reason,
          raw: sr.raw,
          at: sr.at,
          resolving: !!parsedRaw.resolving,
          v2: (sr as any).v2 || parsedRaw.v2 || parsedRaw.v2_code,
          bank: sr.bank || parsedRaw.bank,
          type: sr.type || parsedRaw.type,
          amount: sr.amount ?? parsedRaw.amount,
          balance: sr.balance ?? parsedRaw.balance,
          agent: sr.agent || parsedRaw.agent,
          usage: sr.usage || parsedRaw.usage,
          claimed_by: sr.claimed_by || parsedRaw.claimed_by,
          claimed_txn_id: sr.claimed_txn_id || parsedRaw.claimed_txn_id,
          needsReview: sr.needsReview ?? parsedRaw.needsReview,
          needsReviewReason: sr.needsReviewReason || parsedRaw.needsReviewReason,
          lastCheckedAt: sr.lastCheckedAt,
        };

        if (serverResultObj.ref) {
          if (isCbeBank(bank)) ftNumber = serverResultObj.ref;
          reference = serverResultObj.ref;
        }
        if (serverResultObj.v2 && !v2Code) {
          v2Code = serverResultObj.v2;
        }
        if (serverResultObj.balance !== undefined && balance === undefined) {
          balance = serverResultObj.balance;
          balanceSantim = Math.round(serverResultObj.balance * 100);
        }
      }

      if (ov?.reference) {
        if (isCbeBank(bank)) ftNumber = ov.reference;
        reference = ov.reference;
      }

      const isHidden = ov ? !!ov.isHidden : false;
      if (ov?.counterparty) counterparty = ov.counterparty;
      if (ov?.direction) type = ov.direction as PaymentType;
      if (ov?.category) category = ov.category as PaymentCategory;
      const note = ov?.note || undefined;

      let fakeRootSyncError: string | undefined;
      if (isInvalidHealthcheckSyncResult(msg.status, serverResultObj)) {
        status = 'failed';
        fakeRootSyncError = 'Hit server / healthcheck instead of /webhook/sms. Tap Sync to resend.';
      }

      // Saved or Duplicate are ALWAYS Synced (never ignored/failed).
      // Only explicit Ignored responses with Missing Ref / Missing Amount trigger "Needs review".
      const needsReview = Boolean(serverResultObj?.needsReview);
      const needsReviewReason = needsReview ? (serverResultObj?.needsReviewReason || serverResultObj?.reason) : undefined;
      const serverIgnored = false;
      const serverIgnoredReason = undefined;

      const localIsAlert = (category === 'alert' || amount === 0) && !ov?.direction;
      if (localIsAlert) {
        category = 'alert';
        type = 'unknown';
        receiptUrl = undefined;
        if (!counterparty || counterparty.toLowerCase().includes('unknown')) {
          counterparty = bank === 'Bank of Abyssinia' || bank === 'BOA' ? 'BOA Service Alert' : `${bank} Service Alert`;
        }
      }

      if (!receiptUrl && !localIsAlert && category !== 'alert') {
        receiptUrl = buildOfficialReceiptUrl(bank, v2Code || reference, parsed.accountNumber);
      }

      const hasRealName = Boolean(counterparty && counterparty.trim().length > 0);
      const cleanCp = hasRealName ? counterparty.trim() : '';
      const rememberedTag = cleanCp
        ? counterpartyTags[cleanCp] || counterpartyTags[cleanCp.toLowerCase()]
        : undefined;

      let tag: string | undefined = undefined;
      if (ov?.tag && (hasRealName || (parsed.accountNumber && parsed.accountNumber.length > 0))) {
        tag = ov.tag;
      }
      const suggestedTag = !tag && rememberedTag ? rememberedTag : undefined;
      const isOverridden = !!(ov && (ov.counterparty || ov.direction || ov.note || ov.tag || ov.isHidden || ov.reference));

      return {
        id: String(msg.id),
        senderAddress: msg.sender || '',
        bank,
        type,
        category,
        amount,
        amountCents,
        amountSantim,
        fee,
        feeCents,
        currency: 'ETB',
        counterparty,
        reference,
        ftNumber,
        v2Code,
        receiptUrl,
        accountNumber: parsed.accountNumber,
        balance,
        balanceSantim,
        extractedBalance: balance,
        rawMessage: msg.body || '',
        timestamp: msg.ts || Date.now(),
        date: parsed.date || new Date(msg.ts || Date.now()).toISOString(),
        syncStatus: status,
        serverIgnored,
        serverIgnoredReason,
        needsReview,
        needsReviewReason,
        authError: Boolean(msg.authError),
        nextRetryAt: msg.nextRetryAt,
        retryCount: msg.tries || 0,
        errorMessage: fakeRootSyncError || msg.err || (msg.code && msg.code !== 200 ? `HTTP ${msg.code}` : undefined),
        serverResponse: msg.code ? `HTTP ${msg.code}` : undefined,
        serverResult: serverResultObj,
        source: 'sms',
        isDuplicate: false,
        note,
        tag,
        suggestedTag,
        isHidden,
        isOverridden,
        aiParsed,
      };
    });

    parsedList.sort((a, b) => a.timestamp - b.timestamp);

    const seenRefs = new Set<string>();
    for (const p of parsedList) {
      if (p.reference && !p.reference.startsWith('SMS-')) {
        const cleanRef = p.reference.toUpperCase().trim();
        if (seenRefs.has(cleanRef)) {
          p.isDuplicate = true;
        } else {
          seenRefs.add(cleanRef);
          p.isDuplicate = false;
        }
      }
    }

    parsedList.sort((a, b) => b.timestamp - a.timestamp);

    if (!includeHidden) {
      return parsedList.filter(p => !p.isHidden);
    }
    return parsedList;
  }

  public async getPaymentById(id: string): Promise<PaymentRecord | null> {
    const list = await this.getAllPayments(true);
    return list.find(p => p.id === id) || null;
  }

  private isFlushingQueue = false;
  private activeRefreshPromise: Promise<{
    ok: boolean;
    updatedCount: number;
    totalFetched: number;
    httpCode: number;
    error?: string;
  }> | null = null;

  /**
   * Forward an SMS to HuluBet (`GET /webhook/sms?token=T&sender=S&message=...` via proxy).
   * - Saved / Duplicate -> Synced ('sent'), never ignored/failed
   * - Ignored ("Not a payment SMS") -> skip silently & remove from retry queue
   * - Ignored ("Missing Ref" / "Missing Amount") -> mark Needs review & remove from retry queue
   * - 401 -> wrong-token error, NO auto-retry
   * - 400 / 500 / network error -> retry with exponential backoff (15s, 30s, 60s ... max 5m)
   */
  public async syncPaymentToServer(
    paymentId: string,
    preloaded?: { settings?: AppSettings; message?: NativeSmsMessage }
  ): Promise<{
    ok: boolean;
    status: string;
    message: string;
    authError?: boolean;
    needsReview?: boolean;
    networkError?: boolean;
  }> {
    const settings = preloaded?.settings ?? (await this.getSettings());
    let msg = preloaded?.message;
    if (!msg) {
      const messages = await getNativeMessages();
      msg = messages.find(m => String(m.id) === String(paymentId));
    }
    if (!msg) return { ok: false, status: 'Error', message: 'Record not found in local storage.' };

    const targetUrl = (settings.serverUrl || '').trim();
    if (!targetUrl) {
      return {
        ok: false,
        status: 'NoServer',
        message: 'No HuluBet server URL configured in Settings. Saved locally.',
      };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const nextRetryAt = Date.now() + computeExponentialBackoffMs((msg.tries || 0) + 1);
      await updateNativeMessageStatus(msg.id, 'failed', 0, 'Offline — queued for automatic retry', {
        nextRetryAt,
        authError: false,
        incrementTries: true,
      });
      return { ok: false, status: 'Offline', networkError: true, message: 'Offline — queued for automatic retry.' };
    }

    try {
      const data = await this.callHuluBetForward(targetUrl, settings.secretKey || '', msg.sender || '', msg.body || '');
      const httpCode = Number(data?.httpCode || 0);
      const parsedReply = data?.parsed || {};
      const replyStatus = parsedReply.status || data?.status || (data?.ok ? 'Saved' : 'Unknown');
      const reason = parsedReply.reason || data?.reason || '';
      const ref = parsedReply.ref || data?.ref || '';
      const agent = parsedReply.agent || data?.agent || settings.deviceLabel || undefined;
      const cls = classifyHuluBetWebhookResponse(httpCode, replyStatus, reason, data?.error);
      const rawBody = typeof data?.raw === 'string' ? data.raw : JSON.stringify(data);

      if (cls.outcome === 'synced') {
        await saveNativeServerResult(msg.id, httpCode || 200, cls.serverStatus, ref, reason, rawBody, {
          bank: parsedReply.bank || data?.bank,
          type: parsedReply.type || data?.type,
          amount: parsedReply.amount ?? data?.amount,
          balance: parsedReply.balance ?? data?.balance,
          agent,
          usage: parsedReply.usage || data?.usage,
          claimed_by: parsedReply.claimed_by || data?.claimed_by,
          claimed_txn_id: parsedReply.claimed_txn_id || data?.claimed_txn_id,
          needsReview: false,
          needsReviewReason: undefined,
        });
        await updateNativeMessageStatus(msg.id, 'sent', httpCode || 200, null, {
          authError: false,
          nextRetryAt: 0,
          incrementTries: false,
        });
        return {
          ok: true,
          status: cls.serverStatus,
          message: `Synced to HuluBet (${cls.serverStatus}${ref ? ` · ${ref}` : ''}).`,
        };
      }

      if (cls.outcome === 'silent_skip') {
        await saveNativeServerResult(msg.id, httpCode || 200, 'Ignored', ref, reason, rawBody, {
          agent,
          needsReview: false,
          needsReviewReason: undefined,
        });
        await updateNativeMessageStatus(msg.id, 'sent', httpCode || 200, null, {
          authError: false,
          nextRetryAt: 0,
          incrementTries: false,
        });
        return {
          ok: true,
          status: 'Skipped',
          message: 'Non-payment SMS skipped silently.',
        };
      }

      if (cls.outcome === 'needs_review') {
        await saveNativeServerResult(msg.id, httpCode || 200, 'Ignored', ref, reason, rawBody, {
          agent,
          needsReview: true,
          needsReviewReason: cls.needsReviewReason || reason || 'Needs review',
        });
        await updateNativeMessageStatus(msg.id, 'sent', httpCode || 200, null, {
          authError: false,
          nextRetryAt: 0,
          incrementTries: false,
        });
        return {
          ok: true,
          status: 'NeedsReview',
          needsReview: true,
          message: `Marked Needs review: ${cls.needsReviewReason || reason}`,
        };
      }

      if (cls.outcome === 'auth_error') {
        const errMsg = cls.errorMessage || 'Wrong token (HTTP 401). Update token in Settings.';
        await updateNativeMessageStatus(msg.id, 'failed', 401, errMsg, {
          authError: true,
          nextRetryAt: 0,
          incrementTries: false,
        });
        return {
          ok: false,
          status: 'AuthError',
          authError: true,
          message: errMsg,
        };
      }

      // Retryable error (400 / 500 / network) -> keep in queue with exponential backoff (15s, 30s, 60s ... 5m)
      const nextRetryAt = Date.now() + computeExponentialBackoffMs((msg.tries || 0) + 1);
      const errMsg = cls.errorMessage || `HTTP ${httpCode || 500}`;
      await updateNativeMessageStatus(msg.id, 'failed', httpCode || 500, errMsg, {
        authError: false,
        nextRetryAt,
        incrementTries: true,
      });
      return { ok: false, status: 'Failed', networkError: httpCode === 0, message: errMsg };
    } catch (err: any) {
      const nextRetryAt = Date.now() + computeExponentialBackoffMs((msg.tries || 0) + 1);
      const errMsg = err?.message || 'Network sync failed';
      await updateNativeMessageStatus(msg.id, 'failed', 0, errMsg, {
        authError: false,
        nextRetryAt,
        incrementTries: true,
      });
      return { ok: false, status: 'Failed', networkError: true, message: errMsg };
    }
  }

  public async processOfflineRetryQueue(force: boolean = false): Promise<{
    retried: number;
    synced: number;
    failed: number;
    authError?: boolean;
    hasMore?: boolean;
  }> {
    if (this.isFlushingQueue) return { retried: 0, synced: 0, failed: 0 };
    const settings = await this.getSettings();
    if (settings.mode !== 'server' || !settings.serverUrl?.trim()) {
      return { retried: 0, synced: 0, failed: 0 };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { retried: 0, synced: 0, failed: 0 };
    }

    this.isFlushingQueue = true;
    let retried = 0;
    let synced = 0;
    let failed = 0;
    let authError = false;
    let hasMore = false;
    try {
      const [messages, senderMap, serverResults] = await Promise.all([
        getNativeMessages(),
        getNativeSenderBankMap(),
        getNativeServerResults(),
      ]);
      const now = Date.now();
      const dueMessages: NativeSmsMessage[] = [];
      for (const msg of messages) {
        if (msg.authError) continue;
        const sr = serverResults[String(msg.id)];
        const isFakeRootSync = isInvalidHealthcheckSyncResult(msg.status, sr);
        if (!isFakeRootSync) {
          if (msg.status !== 'pending' && msg.status !== 'failed') continue;
          if (!force && !isQueueItemDueForRetry(msg, now)) continue;
        }
        if (!isTelebirrOrCbeSms(msg.sender, msg.body, senderMap) && msg.status !== 'pending') continue;
        dueMessages.push(msg);
      }

      const MAX_QUEUE_BATCH = 12;
      const batch = dueMessages.slice(0, MAX_QUEUE_BATCH);
      hasMore = dueMessages.length > MAX_QUEUE_BATCH;

      let consecutiveNetErrors = 0;
      const CONCURRENCY = 3;
      for (let i = 0; i < batch.length; i += CONCURRENCY) {
        const chunk = batch.slice(i, i + CONCURRENCY);
        const results = await Promise.all(
          chunk.map(msg => this.syncPaymentToServer(String(msg.id), { settings, message: msg }))
        );
        for (const res of results) {
          retried++;
          if (res.ok) {
            synced++;
            consecutiveNetErrors = 0;
          } else {
            failed++;
            if (res.authError) {
              authError = true;
            }
            if (res.networkError) {
              consecutiveNetErrors++;
            }
          }
        }
        if (authError || consecutiveNetErrors >= 2) break;
        if (i + CONCURRENCY < batch.length) {
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }
      return { retried, synced, failed, authError, hasMore };
    } finally {
      this.isFlushingQueue = false;
    }
  }

  private async tryLocalSyncProxy(proxyPath: string, payload: Record<string, unknown>): Promise<any | null> {
    if (isAndroidNative() || Capacitor.isNativePlatform()) {
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    try {
      const response = await fetch(proxyPath, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await response.text();
      if (!rawText || rawText.trimStart().startsWith('<') || response.status === 404 || response.status === 405) {
        return null;
      }
      return JSON.parse(rawText);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async directHuluBetGet(
    serverUrl: string,
    endpointPath: HuluBetEndpointPath,
    query: Record<string, string | number>
  ): Promise<{ httpCode: number; ok: boolean; rawText: string; parsedJson: any }> {
    const endpointBase = resolveHuluBetEndpointUrl(serverUrl, endpointPath);
    const qs = Object.entries(query)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    const fullUrl = qs ? `${endpointBase}?${qs}` : endpointBase;

    let httpCode = 0;
    let rawText = '';
    let directData: any = null;

    if (Capacitor.isNativePlatform() || isAndroidNative()) {
      try {
        const res = await CapacitorHttp.get({
          url: fullUrl,
          headers: { Accept: 'application/json' },
          connectTimeout: 10000,
          readTimeout: 10000,
        });
        httpCode = Number(res.status || 0);
        if (typeof res.data === 'string') {
          rawText = res.data;
        } else if (res.data !== undefined && res.data !== null) {
          directData = res.data;
          rawText = JSON.stringify(res.data);
        }
      } catch {
        // Fall through to standard fetch below if CapacitorHttp bridge is unavailable
      }
    }

    if (httpCode === 0 && !rawText) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(fullUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        httpCode = response.status;
        rawText = await response.text();
      } finally {
        clearTimeout(timer);
      }
    }

    let parsedJson: any = directData ?? {};
    if (!directData && rawText) {
      if (rawText.trimStart().startsWith('<')) {
        throw new Error('Server returned HTML instead of JSON. Check your Server URL.');
      }
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        parsedJson = {};
      }
    }

    return {
      httpCode,
      ok: httpCode >= 200 && httpCode < 300,
      rawText,
      parsedJson,
    };
  }

  private async callHuluBetForward(serverUrl: string, token: string, sender: string, message: string): Promise<any> {
    const proxied = await this.tryLocalSyncProxy('/api/sync/forward', {
      url: serverUrl,
      serverUrl,
      token,
      sender,
      message,
      ts: Date.now(),
    });
    if (proxied) return proxied;

    const { httpCode, ok, rawText, parsedJson } = await this.directHuluBetGet(serverUrl, '/webhook/sms', {
      token: token.trim(),
      sender: sender || '',
      message: message || '',
    });
    const norm = normalizeHuluBetServerRecord(parsedJson) || {};
    const rawStatus = (norm.status || (typeof parsedJson?.status === 'string' ? parsedJson.status : '')).trim();
    const mappedStatus =
      rawStatus === 'Saved' || rawStatus === 'Duplicate' || rawStatus === 'Ignored'
        ? rawStatus
        : ok
          ? 'Saved'
          : 'Unknown';

    const errDetail =
      typeof parsedJson?.error === 'string'
        ? parsedJson.error
        : typeof parsedJson?.message === 'string' && !ok
          ? parsedJson.message
          : !ok
            ? httpCode === 401
              ? 'Wrong token (HTTP 401 Unauthorized)'
              : `HTTP ${httpCode || 'Error'}`
            : undefined;

    return {
      ok,
      httpCode,
      status: mappedStatus,
      reason: norm.reason,
      ref: norm.ref,
      bank: norm.bank,
      type: norm.type,
      amount: norm.amount,
      balance: norm.balance,
      agent: norm.agent,
      usage: norm.usage,
      claimed_by: norm.claimed_by,
      claimed_txn_id: norm.claimed_txn_id,
      error: errDetail,
      raw: rawText,
      parsed: { status: mappedStatus, ...norm },
    };
  }

  private async callHuluBetRecent(serverUrl: string, token: string, limit: number): Promise<any> {
    const proxied = await this.tryLocalSyncProxy('/api/sync/recent', {
      url: serverUrl,
      token: token.trim(),
      limit,
    });
    if (proxied) return proxied;

    const { httpCode, ok, parsedJson } = await this.directHuluBetGet(serverUrl, '/api/recent', {
      token: token.trim(),
      limit,
    });
    const items = ok ? extractRecentArrayFromPayload(parsedJson) : [];
    const topAgent =
      typeof parsedJson?.agent === 'string' && parsedJson.agent.trim()
        ? parsedJson.agent.trim()
        : typeof parsedJson?.role === 'string' && parsedJson.role.trim()
          ? parsedJson.role.trim()
          : items.find(i => i.agent)?.agent;

    const errDetail = !ok
      ? typeof parsedJson?.error === 'string'
        ? parsedJson.error
        : typeof parsedJson?.message === 'string'
          ? parsedJson.message
          : httpCode === 401
            ? 'Wrong token (HTTP 401 Unauthorized)'
            : `HTTP ${httpCode || 'Error'}`
      : undefined;

    return {
      ok,
      httpCode,
      agent: topAgent,
      items,
      error: errDetail,
    };
  }

  private async callHuluBetCheck(serverUrl: string, token: string, ref: string, live: boolean = false): Promise<any> {
    const proxied = await this.tryLocalSyncProxy('/api/sync/check', {
      url: serverUrl,
      token: token.trim(),
      ref,
      live,
    });
    if (proxied) return proxied;

    const query: Record<string, string | number> = {
      token: token.trim(),
      ref,
    };
    if (live) query.live = 1;

    const { httpCode, ok, parsedJson } = await this.directHuluBetGet(serverUrl, '/api/check', query);
    const candidateObj = parsedJson?.transaction || parsedJson?.item || parsedJson?.data || parsedJson;
    const normalized = ok ? normalizeHuluBetServerRecord(candidateObj) : null;
    const errDetail = !ok
      ? typeof parsedJson?.error === 'string'
        ? parsedJson.error
        : httpCode === 401
          ? 'Wrong token (HTTP 401 Unauthorized)'
          : `HTTP ${httpCode || 'Error'}`
      : undefined;

    return {
      ok,
      httpCode,
      record: normalized,
      raw: parsedJson,
      error: errDetail,
    };
  }

  private async callHuluBetCbeRetry(serverUrl: string, adminToken: string): Promise<any> {
    const proxied = await this.tryLocalSyncProxy('/api/sync/cbe-retry', {
      url: serverUrl,
      token: adminToken.trim(),
    });
    if (proxied) return proxied;

    try {
      await this.directHuluBetGet(serverUrl, '/', {});
    } catch {}

    const { httpCode, ok, parsedJson } = await this.directHuluBetGet(serverUrl, '/api/cbe/retry', {
      token: adminToken.trim(),
    });
    return {
      ok,
      httpCode,
      data: parsedJson,
      error: !ok
        ? typeof parsedJson?.error === 'string'
          ? parsedJson.error
          : httpCode === 401
            ? 'Owner token required (HTTP 401 Unauthorized)'
            : `HTTP ${httpCode || 'Error'}`
        : undefined,
    };
  }

  private async callHuluBetCbeResolve(serverUrl: string, adminToken: string, v2: string, ft: string): Promise<any> {
    const proxied = await this.tryLocalSyncProxy('/api/sync/cbe-resolve', {
      url: serverUrl,
      token: adminToken.trim(),
      v2,
      ft,
    });
    if (proxied) return proxied;

    const { httpCode, ok, parsedJson } = await this.directHuluBetGet(serverUrl, '/api/cbe/resolve', {
      token: adminToken.trim(),
      v2,
      ft,
    });
    return {
      ok,
      httpCode,
      data: parsedJson,
      ft,
      error: !ok
        ? typeof parsedJson?.error === 'string'
          ? parsedJson.error
          : httpCode === 401
            ? 'Owner token required (HTTP 401 Unauthorized)'
            : httpCode === 404
              ? parsedJson?.status || 'Not pending on server'
              : `HTTP ${httpCode || 'Error'}`
        : undefined,
    };
  }

  public async testHuluBetConnection(
    serverUrl: string,
    token: string,
    roleLabel: string
  ): Promise<{ ok: boolean; httpCode: number; role?: string; message: string }> {
    const cleanUrl = (serverUrl || '').trim();
    if (!cleanUrl) {
      return { ok: false, httpCode: 0, message: 'Server URL is required.' };
    }
    try {
      const data = await this.callHuluBetRecent(cleanUrl, token.trim(), 1);
      const httpCode = Number(data?.httpCode || 0);
      if (data?.ok) {
        const connectedRole = data.agent || roleLabel || 'Device';
        return {
          ok: true,
          httpCode,
          role: connectedRole,
          message: `Connected as ${connectedRole}`,
        };
      }
      return {
        ok: false,
        httpCode,
        message: data?.error || (httpCode === 401 ? 'Wrong token (HTTP 401 Unauthorized)' : `HTTP ${httpCode || 'Error'}`),
      };
    } catch (err: any) {
      return {
        ok: false,
        httpCode: 0,
        message: err?.message || 'Unable to reach server.',
      };
    }
  }

  public async refreshRecentFromHuluBet(): Promise<{
    ok: boolean;
    updatedCount: number;
    totalFetched: number;
    httpCode: number;
    error?: string;
  }> {
    if (this.activeRefreshPromise) {
      return this.activeRefreshPromise;
    }

    const run = async () => {
      const settings = await this.getSettings();
      const targetUrl = (settings.serverUrl || '').trim();
      const token = (settings.secretKey || '').trim();
      if (!targetUrl || !token) {
        return { ok: false, updatedCount: 0, totalFetched: 0, httpCode: 0, error: 'Server URL and token are required.' };
      }

      try {
        const data = await this.callHuluBetRecent(targetUrl, token, 50);
        const httpCode = Number(data?.httpCode || 0);
        if (!data?.ok) {
          return {
            ok: false,
            updatedCount: 0,
            totalFetched: 0,
            httpCode,
            error: data?.error || (httpCode === 401 ? 'Wrong token (HTTP 401)' : `HTTP ${httpCode}`),
          };
        }

        const items: HuluBetNormalizedRecord[] = Array.isArray(data.items) ? data.items : [];
        const payments = await this.getAllPayments(true);
        const refMap = new Map<string, PaymentRecord[]>();
        for (const p of payments) {
          const candidates = [p.reference, p.ftNumber, p.v2Code, p.serverResult?.ref, p.serverResult?.v2];
          for (const c of candidates) {
            const k = normalizeRefKey(c);
            if (!k || k.startsWith('SMS-')) continue;
            const arr = refMap.get(k) || [];
            if (!arr.includes(p)) arr.push(p);
            refMap.set(k, arr);
          }
        }

        const updates: Array<{ smsId: number; patch: Partial<NativeServerResult> }> = [];
        const seenSmsIds = new Set<number>();
        const now = Date.now();
        for (const item of items) {
          const matchedSet = new Set<PaymentRecord>();
          for (const lookupKey of [normalizeRefKey(item.ref), normalizeRefKey(item.v2)]) {
            if (!lookupKey) continue;
            const hits = refMap.get(lookupKey);
            if (hits) hits.forEach(p => matchedSet.add(p));
          }
          if (matchedSet.size === 0) continue;
          for (const matchedPayment of matchedSet) {
            const smsId = Number(matchedPayment.id);
            if (!Number.isFinite(smsId) || seenSmsIds.has(smsId)) continue;
            seenSmsIds.add(smsId);
            updates.push({
              smsId,
              patch: {
                ...(item.ref ? { ref: item.ref } : {}),
                ...(item.v2 ? { v2: item.v2 } : {}),
                ...(item.bank ? { bank: item.bank } : {}),
                ...(item.type ? { type: item.type } : {}),
                ...(item.amount !== undefined ? { amount: item.amount } : {}),
                ...(item.balance !== undefined ? { balance: item.balance } : {}),
                ...(item.agent ? { agent: item.agent } : {}),
                ...(item.usage ? { usage: item.usage } : {}),
                ...(item.claimed_by ? { claimed_by: item.claimed_by } : {}),
                ...(item.claimed_txn_id ? { claimed_txn_id: item.claimed_txn_id } : {}),
                lastCheckedAt: now,
              },
            });
          }
        }

        const updatedCount = await mergeNativeServerResultsBatch(updates);
        return { ok: true, updatedCount, totalFetched: items.length, httpCode };
      } catch (err: any) {
        return {
          ok: false,
          updatedCount: 0,
          totalFetched: 0,
          httpCode: 0,
          error: err?.message || 'Failed fetching /api/recent',
        };
      }
    };

    this.activeRefreshPromise = run().finally(() => {
      this.activeRefreshPromise = null;
    });
    return this.activeRefreshPromise;
  }

  public async checkTransactionStatus(
    paymentId: string,
    ref: string,
    live: boolean = false
  ): Promise<{ ok: boolean; record?: HuluBetNormalizedRecord | null; httpCode: number; error?: string }> {
    const cleanRef = (ref || '').trim();
    if (!cleanRef || cleanRef.startsWith('SMS-')) {
      return { ok: false, httpCode: 0, error: 'No transaction reference to check.' };
    }
    const settings = await this.getSettings();
    const targetUrl = (settings.serverUrl || '').trim();
    const token = (settings.secretKey || '').trim();
    if (!targetUrl || !token) {
      return { ok: false, httpCode: 0, error: 'Server URL and token are required.' };
    }

    try {
      const data = await this.callHuluBetCheck(targetUrl, token, cleanRef, live);
      const httpCode = Number(data?.httpCode || 0);
      if (!data?.ok) {
        return {
          ok: false,
          httpCode,
          error: data?.error || (httpCode === 401 ? 'Wrong token (HTTP 401)' : `HTTP ${httpCode}`),
        };
      }

      const norm = data.record ? normalizeHuluBetServerRecord(data.record) : null;
      const smsId = Number(paymentId);
      if (norm && Number.isFinite(smsId)) {
        await mergeNativeServerResult(smsId, {
          ...(norm.ref ? { ref: norm.ref } : {}),
          ...(norm.v2 ? { v2: norm.v2 } : {}),
          ...(norm.bank ? { bank: norm.bank } : {}),
          ...(norm.type ? { type: norm.type } : {}),
          ...(norm.amount !== undefined ? { amount: norm.amount } : {}),
          ...(norm.balance !== undefined ? { balance: norm.balance } : {}),
          ...(norm.agent ? { agent: norm.agent } : {}),
          ...(norm.usage ? { usage: norm.usage } : {}),
          ...(norm.claimed_by ? { claimed_by: norm.claimed_by } : {}),
          ...(norm.claimed_txn_id ? { claimed_txn_id: norm.claimed_txn_id } : {}),
          lastCheckedAt: Date.now(),
        });
      }
      return { ok: true, record: norm, httpCode };
    } catch (err: any) {
      return { ok: false, httpCode: 0, error: err?.message || 'Failed checking /api/check' };
    }
  }

  /**
   * Wake verify-server, flush offline queue, trigger CBE FT retry resolver (when Owner token is available),
   * optionally probe a specific reference live (?live=1), and pull fresh /api/recent statuses.
   */
  public async wakeAndRetryServerFT(options?: {
    paymentId?: string;
    v2OrRef?: string;
    adminToken?: string;
  }): Promise<{
    ok: boolean;
    cbeRetried: boolean;
    refreshedUpdated: number;
    message: string;
    needsAdminToken?: boolean;
  }> {
    const settings = await this.getSettings();
    const targetUrl = (settings.serverUrl || '').trim();
    if (!targetUrl) {
      return {
        ok: false,
        cbeRetried: false,
        refreshedUpdated: 0,
        message: 'HuluBet server URL is not configured in Settings.',
      };
    }

    const activeToken = (settings.secretKey || '').trim();
    const ownerToken = (
      options?.adminToken ||
      (settings.deviceRole === 'owner' ? settings.secretKey : settings.roleTokens?.owner) ||
      ''
    ).trim();

    let cbeRetried = false;
    let needsAdminToken = false;

    await this.processOfflineRetryQueue(true);

    if (ownerToken) {
      try {
        const retryRes = await this.callHuluBetCbeRetry(targetUrl, ownerToken);
        if (retryRes?.ok) {
          cbeRetried = true;
        } else if (retryRes?.httpCode === 401) {
          needsAdminToken = true;
        }
      } catch {}
    } else if (activeToken) {
      needsAdminToken = true;
    }

    if (options?.v2OrRef && activeToken) {
      await this.checkTransactionStatus(options.paymentId || '0', options.v2OrRef, true);
    }

    const refreshRes = await this.refreshRecentFromHuluBet();
    if (!refreshRes.ok && !cbeRetried) {
      return {
        ok: false,
        cbeRetried,
        refreshedUpdated: 0,
        needsAdminToken,
        message: refreshRes.error || 'Could not wake HuluBet server.',
      };
    }

    const parts: string[] = ['Server woken'];
    if (cbeRetried) parts.push('CBE FT retry triggered');
    if (options?.v2OrRef) parts.push('live /api/check ran');
    if (refreshRes.ok) parts.push(`${refreshRes.updatedCount} matched from recent`);
    if (needsAdminToken && !cbeRetried && !options?.v2OrRef) {
      parts.push('set Owner token in Settings for batch /api/cbe/retry');
    }

    return {
      ok: true,
      cbeRetried,
      refreshedUpdated: refreshRes.updatedCount,
      needsAdminToken,
      message: parts.join(' · '),
    };
  }

  /**
   * Special Solution: Save manual CBE FT locally AND push/bind directly into the HuluBet Postgres database
   * via GET /api/cbe/resolve?token=OWNER_TOKEN&v2=v2-...&ft=FT...
   */
  public async bindManualCbeFtToServer(params: {
    paymentId?: string;
    v2Code?: string;
    ftInput: string;
    adminToken?: string;
    saveAdminToken?: boolean;
  }): Promise<{
    ok: boolean;
    savedLocally: boolean;
    serverSynced: boolean;
    ft?: string;
    needsAdminToken?: boolean;
    message: string;
    error?: string;
  }> {
    const normFt = normalizeManualFtInput(params.ftInput);
    if (!normFt.ok || !normFt.ft) {
      return {
        ok: false,
        savedLocally: false,
        serverSynced: false,
        error: normFt.error || 'Invalid CBE FT reference.',
        message: normFt.error || 'Invalid CBE FT reference.',
      };
    }

    const cleanFt = normFt.ft;
    const settings = await this.getSettings();
    let payment: PaymentRecord | null = null;
    if (params.paymentId) {
      payment = await this.getPaymentById(params.paymentId);
    }

    const v2FromRaw = payment?.rawMessage?.match(/\b(v2-[A-Za-z0-9_-]+)\b/)?.[1];
    const resolvedV2 = (params.v2Code || payment?.v2Code || payment?.serverResult?.v2 || v2FromRaw || '').trim();

    // 1. Save FT locally immediately while preserving any existing override fields
    let savedLocally = false;
    if (params.paymentId) {
      const overrides = await getNativeSmsOverrides();
      const prev = overrides[String(params.paymentId)];
      await this.saveSmsOverride(params.paymentId, {
        counterparty: prev?.counterparty ?? payment?.counterparty ?? null,
        direction: prev?.direction ?? payment?.type ?? null,
        note: prev?.note ?? payment?.note ?? '',
        tag: prev?.tag ?? payment?.tag ?? '',
        isHidden: prev?.isHidden ?? false,
        category: prev?.category ?? payment?.category,
        reference: cleanFt,
      });

      const smsId = Number(params.paymentId);
      if (Number.isFinite(smsId)) {
        await mergeNativeServerResult(smsId, {
          ref: cleanFt,
          ...(resolvedV2 ? { v2: resolvedV2 } : {}),
          lastCheckedAt: Date.now(),
        });
      }
      savedLocally = true;
    }

    if (params.saveAdminToken && params.adminToken?.trim()) {
      await this.saveSettings({
        roleTokens: {
          ...(settings.roleTokens || {}),
          owner: params.adminToken.trim(),
        },
        ...(settings.deviceRole === 'owner' ? { secretKey: params.adminToken.trim() } : {}),
      });
    }

    const targetUrl = (settings.serverUrl || '').trim();
    if (!targetUrl) {
      return {
        ok: savedLocally,
        savedLocally,
        serverSynced: false,
        ft: cleanFt,
        message: `Saved ${cleanFt} locally (no server URL configured).`,
      };
    }

    const ownerToken = (
      params.adminToken ||
      (settings.deviceRole === 'owner' ? settings.secretKey : settings.roleTokens?.owner) ||
      ''
    ).trim();

    if (resolvedV2 && resolvedV2.startsWith('v2-')) {
      if (!ownerToken) {
        return {
          ok: false,
          savedLocally,
          serverSynced: false,
          ft: cleanFt,
          needsAdminToken: true,
          error: `Saved ${cleanFt} locally. Enter Owner Token to bind it to ${resolvedV2} in server database.`,
          message: `Saved ${cleanFt} locally. Owner Token required to update server database.`,
        };
      }

      try {
        const res = await this.callHuluBetCbeResolve(targetUrl, ownerToken, resolvedV2, cleanFt);
        if (res?.httpCode === 401) {
          return {
            ok: false,
            savedLocally,
            serverSynced: false,
            ft: cleanFt,
            needsAdminToken: true,
            error: 'Owner Token rejected (HTTP 401). Enter the Owner SECRET_TOKEN to write to server database.',
            message: 'Saved locally. Owner Token rejected (HTTP 401).',
          };
        }

        if (res?.ok) {
          if (params.paymentId) {
            await this.checkTransactionStatus(params.paymentId, cleanFt, false);
          }
          await this.refreshRecentFromHuluBet();
          return {
            ok: true,
            savedLocally,
            serverSynced: true,
            ft: cleanFt,
            message: `Saved ${cleanFt} in Ak Finance & HuluBet database (${resolvedV2}).`,
          };
        }

        // If server returned 404 Not_Pending, check if server already resolved this FT
        if (res?.httpCode === 404 && params.paymentId) {
          const chk = await this.checkTransactionStatus(params.paymentId, cleanFt, true);
          await this.refreshRecentFromHuluBet();
          if (chk.ok && chk.record?.ref) {
            return {
              ok: true,
              savedLocally,
              serverSynced: true,
              ft: chk.record.ref,
              message: `Server already resolved ${chk.record.ref} (${chk.record.usage || 'Synced'}).`,
            };
          }
        }

        return {
          ok: false,
          savedLocally,
          serverSynced: false,
          ft: cleanFt,
          error: res?.error || 'Could not update server database.',
          message: `Saved ${cleanFt} locally, but server returned: ${res?.error || 'error'}`,
        };
      } catch (err: any) {
        return {
          ok: false,
          savedLocally,
          serverSynced: false,
          ft: cleanFt,
          error: err?.message || 'Network error calling /api/cbe/resolve',
          message: `Saved ${cleanFt} locally, server offline (${err?.message || 'network error'}).`,
        };
      }
    }

    // Fallback when no v2- code exists: sync via /webhook/sms or check existing FT on server
    if (params.paymentId) {
      await this.syncPaymentToServer(params.paymentId);
      await this.checkTransactionStatus(params.paymentId, cleanFt, true);
    }
    return {
      ok: true,
      savedLocally,
      serverSynced: true,
      ft: cleanFt,
      message: `Saved ${cleanFt} locally and checked server.`,
    };
  }

  public async syncAllLocalToServer(): Promise<{ synced: number; needsReview: number; failed: number; error?: string }> {
    const settings = await this.getSettings();
    if (!settings.serverUrl?.trim()) {
      return { synced: 0, needsReview: 0, failed: 0, error: 'HuluBet server URL is not configured in Settings.' };
    }
    const [payments, messages, senderMap] = await Promise.all([
      this.getAllPayments(true),
      getNativeMessages(),
      getNativeSenderBankMap(),
    ]);
    const msgById = new Map<string, NativeSmsMessage>();
    for (const m of messages) {
      msgById.set(String(m.id), m);
    }

    const unsynced = payments.filter(
      p =>
        (p.syncStatus === 'local' || p.syncStatus === 'pending' || p.syncStatus === 'failed') &&
        isTelebirrOrCbeSms(p.senderAddress, p.rawMessage, senderMap)
    );
    let synced = 0;
    let needsReview = 0;
    let failed = 0;
    let authErrorMessage: string | undefined;
    let consecutiveNetErrors = 0;

    const CONCURRENCY = 3;
    for (let i = 0; i < unsynced.length; i += CONCURRENCY) {
      const chunk = unsynced.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        chunk.map(p => this.syncPaymentToServer(p.id, { settings, message: msgById.get(p.id) }))
      );
      for (const res of results) {
        if (res.ok) {
          consecutiveNetErrors = 0;
          if (res.needsReview) needsReview++;
          else synced++;
        } else {
          failed++;
          if (res.authError && !authErrorMessage) {
            authErrorMessage = res.message;
          }
          if (res.networkError) {
            consecutiveNetErrors++;
          }
        }
      }
      if (authErrorMessage) {
        return { synced, needsReview, failed, error: authErrorMessage };
      }
      if (consecutiveNetErrors >= 3) {
        return { synced, needsReview, failed, error: 'Server unreachable — remaining items queued for background retry.' };
      }
      if (i + CONCURRENCY < unsynced.length) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    return { synced, needsReview, failed };
  }

  /**
   * Invoke server-side Gemini AI (`/api/ai/parse-sms`) to extract structured fields for an unrecognized SMS
   */
  public async parseUnknownSmsWithAi(paymentId: string): Promise<{ ok: boolean; error?: string }> {
    const [settings, messages] = await Promise.all([this.getSettings(), getNativeMessages()]);
    const msg = messages.find(m => String(m.id) === String(paymentId));
    if (!msg) return { ok: false, error: 'Message not found' };

    const endpoint = resolveAiApiEndpoint('/api/ai/parse-sms', settings.aiProxyUrl);
    if (!endpoint.url) {
      return {
        ok: false,
        error:
          endpoint.reason === 'missing_apk_backend'
            ? 'Set an AI Backend URL in Settings (your Verify Server or deployed web server) so the Android app can reach /api/ai.'
            : 'Invalid AI Backend URL in Settings.',
      };
    }

    try {
      const resp = await fetch(endpoint.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: msg.sender,
          message: msg.body,
          model: settings.aiModel || 'gemini-4-hydrogen',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok || !data?.parsed) {
        return { ok: false, error: data?.error || 'AI parsing unavailable' };
      }
      saveAiParsedCacheEntry(String(msg.id), {
        ...data.parsed,
        updatedAt: Date.now(),
      });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'AI request failed' };
    }
  }

  public async analyzeRawSmsWithAi(sender: string, message: string): Promise<{ ok: boolean; parsed?: any; error?: string }> {
    const settings = await this.getSettings();
    const endpoint = resolveAiApiEndpoint('/api/ai/parse-sms', settings.aiProxyUrl);
    if (!endpoint.url) {
      return {
        ok: false,
        error:
          endpoint.reason === 'missing_apk_backend'
            ? 'Set an AI Backend URL in Settings (your Verify Server or deployed web server) so the Android app can reach /api/ai.'
            : 'Invalid AI Backend URL in Settings.',
      };
    }
    try {
      const resp = await fetch(endpoint.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender,
          message,
          model: settings.aiModel || 'gemini-4-hydrogen',
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok || !data?.parsed) {
        return { ok: false, error: data?.error || 'AI parsing unavailable' };
      }
      return { ok: true, parsed: data.parsed };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'AI request failed' };
    }
  }

  public getHiddenBankIds(): string[] {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.HIDDEN_BANKS);
      if (stored) {
        const arr = JSON.parse(stored);
        if (Array.isArray(arr)) return arr;
      }
    } catch {}
    return [];
  }

  public isBankHidden(bankId: string): boolean {
    return this.getHiddenBankIds().includes(bankId);
  }

  public async toggleBankHidden(bankId: string): Promise<boolean> {
    const list = this.getHiddenBankIds();
    const index = list.indexOf(bankId);
    let isHiddenNow = false;
    if (index >= 0) {
      list.splice(index, 1);
      isHiddenNow = false;
    } else {
      list.push(bankId);
      isHiddenNow = true;
    }
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.HIDDEN_BANKS, JSON.stringify(list));
    } catch {}
    return isHiddenNow;
  }

  public getArchivedBankIds(): string[] {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.ARCHIVED_ACCOUNTS);
      if (stored) {
        const arr = JSON.parse(stored);
        if (Array.isArray(arr)) return arr;
      }
    } catch {}
    return [];
  }

  public async archiveAccount(id: string): Promise<void> {
    const list = this.getArchivedBankIds();
    if (!list.includes(id)) {
      list.push(id);
      try {
        localStorage.setItem(LOCAL_STORAGE_KEYS.ARCHIVED_ACCOUNTS, JSON.stringify(list));
      } catch {}
    }

    const accounts = await this.getAccounts(true);
    const target = accounts.find(a => a.id === id);
    if (target && target.senderIds && target.senderIds.length > 0) {
      const settings = await this.getSettings();
      const sendersToRemove = new Set(target.senderIds.map(s => s.toLowerCase().trim()));
      const updatedSenders = settings.allowedSenders.filter(s => !sendersToRemove.has(s.toLowerCase().trim()));
      await this.saveSettings({ allowedSenders: updatedSenders });
    }
  }

  public async restoreAccount(id: string): Promise<void> {
    let list = this.getArchivedBankIds();
    list = list.filter(item => item !== id);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ARCHIVED_ACCOUNTS, JSON.stringify(list));
    } catch {}

    const accounts = await this.getAccounts(true);
    const target = accounts.find(a => a.id === id);
    if (target && target.senderIds && target.senderIds.length > 0) {
      const settings = await this.getSettings();
      const existing = new Set(settings.allowedSenders.map(s => s.toLowerCase().trim()));
      const toAdd = target.senderIds.filter(s => !existing.has(s.toLowerCase().trim()));
      if (toAdd.length > 0) {
        await this.saveSettings({ allowedSenders: [...settings.allowedSenders, ...toAdd] });
      }
    }
  }

  public async reorderAccounts(accountIds: string[]): Promise<void> {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.ACCOUNT_ORDER, JSON.stringify(accountIds));
    } catch {}
  }

  public async saveAccount(account: Account): Promise<void> {
    if (account.openingBalance !== undefined) {
      await this.saveOpeningBalance(account.bank, account.openingBalance);
    }

    let userAdded: Account[] = [];
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS);
      if (stored) userAdded = JSON.parse(stored);
    } catch {}

    const index = userAdded.findIndex(a => a.id === account.id);
    if (index >= 0) {
      userAdded[index] = { ...userAdded[index], ...account };
    } else {
      userAdded.push(account);
    }
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS, JSON.stringify(userAdded));
    } catch {}

    if (account.senderIds && account.senderIds.length > 0) {
      for (const s of account.senderIds) {
        const cleanS = s.trim();
        if (cleanS) await this.saveSenderBankMapping(cleanS, account.bank);
      }
      const settings = await this.getSettings();
      const existing = new Set(settings.allowedSenders.map(s => s.toLowerCase().trim()));
      const toAdd = account.senderIds.filter(s => s.trim() && !existing.has(s.toLowerCase().trim()));
      if (toAdd.length > 0) {
        await this.saveSettings({ allowedSenders: [...settings.allowedSenders, ...toAdd] });
      }
    }
  }

  public async getAccounts(includeArchived: boolean = false, preloadedPayments?: PaymentRecord[]): Promise<Account[]> {
    const [payments, openingBalances] = await Promise.all([
      preloadedPayments ? Promise.resolve(preloadedPayments) : this.getAllPayments(false),
      this.getOpeningBalances(),
    ]);

    let userAdded: Account[] = [];
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS);
      if (stored) userAdded = JSON.parse(stored);
    } catch {}

    const baseMap = new Map<string, any>();
    for (const d of DEFAULT_BANK_ACCOUNTS) {
      baseMap.set(d.id, { ...d });
    }
    for (const u of userAdded) {
      baseMap.set(u.id, { ...(baseMap.get(u.id) || {}), ...u });
    }

    let baseAccounts = Array.from(baseMap.values());

    const archivedIds = new Set(this.getArchivedBankIds());
    if (!includeArchived) {
      baseAccounts = baseAccounts.filter(a => !archivedIds.has(a.id));
    } else {
      baseAccounts = baseAccounts.map(a => ({
        ...a,
        isArchived: archivedIds.has(a.id),
      }));
    }

    try {
      const storedOrder = localStorage.getItem(LOCAL_STORAGE_KEYS.ACCOUNT_ORDER);
      if (storedOrder) {
        const orderArr: string[] = JSON.parse(storedOrder);
        const orderMap = new Map<string, number>();
        orderArr.forEach((id, idx) => orderMap.set(id, idx));
        baseAccounts.sort((a, b) => {
          const aIdx = orderMap.has(a.id) ? orderMap.get(a.id)! : 999;
          const bIdx = orderMap.has(b.id) ? orderMap.get(b.id)! : 999;
          return aIdx - bIdx;
        });
      }
    } catch {}

    const currentMonth = new Date().getMonth();
    const currentYear = new Date().getFullYear();

    return baseAccounts.map(base => {
      const bankNorm = base.bank.trim().toUpperCase();
      const bankPayments = payments.filter(p => {
        const pBankNorm = p.bank.trim().toUpperCase();
        return pBankNorm === bankNorm || (bankNorm === 'CBE' && pBankNorm.includes('COMMERCIAL BANK'));
      });

      const nonDuplicatePayments = bankPayments.filter(p => !p.isDuplicate && p.category !== 'alert');

      let receivedCentsThisMonth = 0;
      let sentCentsThisMonth = 0;
      let totalReceivedCents = 0;
      let totalSentCents = 0;

      for (const p of nonDuplicatePayments) {
        const d = new Date(p.timestamp);
        const isCurrentMonth = d.getMonth() === currentMonth && d.getFullYear() === currentYear;
        const pCents = p.amountCents ?? Math.round(p.amount * 100);

        if (p.type === 'received') {
          totalReceivedCents += pCents;
          if (isCurrentMonth) receivedCentsThisMonth += pCents;
        } else if (p.type === 'sent') {
          totalSentCents += pCents;
          if (isCurrentMonth) sentCentsThisMonth += pCents;
        }
      }

      const receivedThisMonth = receivedCentsThisMonth / 100;
      const sentThisMonth = sentCentsThisMonth / 100;

      const sortedByTimeDesc = [...bankPayments].sort((a, b) => b.timestamp - a.timestamp);
      const latestSmsWithBalance = sortedByTimeDesc.find(
        p => p.extractedBalance !== undefined && p.extractedBalance !== null && p.category !== 'alert'
      );

      let currentBalance = 0;
      let hasSyncedBalance = false;
      const openingBal = openingBalances[base.bank] ?? openingBalances[base.name];

      if (latestSmsWithBalance && latestSmsWithBalance.extractedBalance !== undefined) {
        currentBalance = latestSmsWithBalance.extractedBalance;
        hasSyncedBalance = true;
      } else if (openingBal !== undefined) {
        const openCents = Math.round(openingBal * 100);
        currentBalance = (openCents + totalReceivedCents - totalSentCents) / 100;
        hasSyncedBalance = true;
      } else {
        currentBalance = (totalReceivedCents - totalSentCents) / 100;
        hasSyncedBalance = false;
      }

      return {
        ...base,
        isArchived: archivedIds.has(base.id),
        balance: currentBalance,
        receivedThisMonth,
        sentThisMonth,
        openingBalance: openingBal,
        hasSyncedBalance,
      };
    });
  }

  public async addCustomAccount(newAccount: Omit<Account, 'balance' | 'receivedThisMonth' | 'sentThisMonth' | 'hasSyncedBalance'>): Promise<void> {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS);
      const list: any[] = stored ? JSON.parse(stored) : [];
      list.push(newAccount);
      localStorage.setItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS, JSON.stringify(list));
    } catch {}

    if (newAccount.senderIds && newAccount.senderIds.length > 0) {
      for (const s of newAccount.senderIds) {
        if (s.trim()) await this.saveSenderBankMapping(s.trim(), newAccount.bank);
      }
      const settings = await this.getSettings();
      const existing = new Set(settings.allowedSenders.map(s => s.toLowerCase().trim()));
      const toAdd = newAccount.senderIds.filter(s => s.trim() && !existing.has(s.toLowerCase().trim()));
      if (toAdd.length > 0) {
        await this.saveSettings({ allowedSenders: [...settings.allowedSenders, ...toAdd] });
      }
    }
  }

  public async insertAndTriggerBackgroundSync(sender: string, body: string): Promise<{
    saved: boolean;
    id: number | null;
    shouldSync: boolean;
    syncPromise: Promise<{ ok: boolean; status: string; message: string; needsReview?: boolean } | null>;
  }> {
    const id = await insertNativeTestSmsWithId(sender, body);
    if (id === null) {
      return { saved: false, id: null, shouldSync: false, syncPromise: Promise.resolve(null) };
    }

    const [settings, senderMap] = await Promise.all([this.getSettings(), getNativeSenderBankMap()]);
    const shouldSync =
      settings.mode === 'server' &&
      Boolean(settings.serverUrl?.trim()) &&
      isTelebirrOrCbeSms(sender, body, senderMap);

    if (!shouldSync) {
      if (settings.mode === 'server' && settings.serverUrl?.trim()) {
        await updateNativeMessageStatus(id, 'local', 0, null, { incrementTries: false });
      }
      return { saved: true, id, shouldSync: false, syncPromise: Promise.resolve(null) };
    }

    // Fire server forward completely asynchronously so UI never blocks
    const syncPromise = this.syncPaymentToServer(String(id), {
      settings,
      message: {
        id,
        sender,
        body,
        ts: Date.now(),
        status: 'pending',
        tries: 0,
        err: null,
        code: 0,
      },
    }).catch(() => null);

    return { saved: true, id, shouldSync: true, syncPromise };
  }

  public async insertTestSms(sender: string, body: string): Promise<boolean> {
    const { saved, syncPromise } = await this.insertAndTriggerBackgroundSync(sender, body);
    if (!saved) return false;
    await syncPromise;
    return true;
  }

  public async deletePayment(id: string): Promise<void> {
    await deleteNativeMessage(Number(id));
  }

  public async clearAllPayments(): Promise<void> {
    await clearAllNativeMessages();
    invalidateNativeLookupCaches();
  }

  public async clearAllDemoData(): Promise<void> {
    await clearAllNativeMessages();
    invalidateNativeLookupCaches();
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEYS.WITHDRAWALS);
      localStorage.removeItem(LOCAL_STORAGE_KEYS.LOGS);
    } catch {}
  }

  public async getAllWithdrawals(): Promise<WithdrawalRecord[]> {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.WITHDRAWALS);
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  }

  public async addWithdrawal(record: Omit<WithdrawalRecord, 'id' | 'timestamp'>): Promise<WithdrawalRecord> {
    const withdrawals = await this.getAllWithdrawals();
    const newRecord: WithdrawalRecord = {
      ...record,
      id: 'wth-' + Date.now(),
      timestamp: Date.now(),
    };
    withdrawals.unshift(newRecord);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.WITHDRAWALS, JSON.stringify(withdrawals));
    } catch {}
    return newRecord;
  }

  public async deleteWithdrawal(id: string): Promise<void> {
    const withdrawals = await this.getAllWithdrawals();
    const filtered = withdrawals.filter(w => w.id !== id);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.WITHDRAWALS, JSON.stringify(filtered));
    } catch {}
  }

  public async getMonthlyBudgets(): Promise<MonthlyBudget[]> {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.BUDGETS);
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  }

  public async getMonthlyBudget(monthStr?: string): Promise<MonthlyBudget> {
    const targetMonth = monthStr || new Date().toISOString().slice(0, 7);
    const budgets = await this.getMonthlyBudgets();
    const existing = budgets.find(b => b.month === targetMonth);
    if (existing) return existing;

    return {
      id: `budget-${targetMonth}`,
      month: targetMonth,
      overallLimit: 50000,
      categoryLimits: {
        Transfer: 25000,
        Supplies: 12000,
        Rent: 8000,
        Airtime: 3000,
        Personal: 2000,
      },
      updatedAt: Date.now(),
    };
  }

  public async saveMonthlyBudget(budget: MonthlyBudget): Promise<void> {
    const list = await this.getMonthlyBudgets();
    const filtered = list.filter(b => b.month !== budget.month);
    filtered.push({ ...budget, updatedAt: Date.now() });
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.BUDGETS, JSON.stringify(filtered));
    } catch {}
  }

  public async getSyncLogs(): Promise<SyncLogEntry[]> {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.LOGS);
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  }

  public async exportPaymentsCsv(): Promise<string> {
    const list = await this.getAllPayments(true);
    const header = [
      'Date',
      'Time',
      'Timestamp (ms)',
      'Bank',
      'Sender',
      'Direction',
      'Amount (ETB)',
      'Fee (ETB)',
      'Counterparty',
      'Category',
      'Tag',
      'Note',
      'Ref/FT',
      'Receipt URL',
      'Balance',
      'Sync Status',
      'Server Ignored',
      'Raw SMS',
    ];

    const rows = list.map(p => {
      const d = new Date(p.timestamp);
      const direction = p.category === 'alert' ? 'Alert' : p.type === 'received' ? 'Received' : p.type === 'sent' ? 'Sent' : 'Unknown';
      const ref = p.ftNumber || p.v2Code || p.reference || '';
      const balanceStr = p.balance !== undefined ? p.balance.toFixed(2) : '';
      const feeStr = p.fee !== undefined ? p.fee.toFixed(2) : '';
      const serverStatus = p.serverResult?.status || (p.syncStatus === 'sent' ? 'Synced' : p.syncStatus === 'local' ? 'Local' : p.syncStatus);
      const category = p.category ? p.category.toUpperCase() : 'TRANSFER';

      return [
        `"${d.toISOString().slice(0, 10)}"`,
        `"${d.toTimeString().slice(0, 8)}"`,
        p.timestamp,
        `"${p.bank}"`,
        `"${p.senderAddress || ''}"`,
        `"${direction}"`,
        p.amount.toFixed(2),
        `"${feeStr}"`,
        `"${(p.counterparty || '').replace(/"/g, '""')}"`,
        `"${category}"`,
        `"${(p.tag || '').replace(/"/g, '""')}"`,
        `"${(p.note || '').replace(/"/g, '""')}"`,
        `"${ref.replace(/"/g, '""')}"`,
        `"${(p.receiptUrl || '').replace(/"/g, '""')}"`,
        `"${balanceStr}"`,
        `"${serverStatus}"`,
        p.serverIgnored ? 'YES' : 'NO',
        `"${p.rawMessage.replace(/"/g, '""')}"`,
      ].join(',');
    });

    return '\uFEFF' + [header.join(','), ...rows].join('\r\n');
  }

  public async exportFullBackupJson(includeSecretKey: boolean = false): Promise<string> {
    const [
      messages,
      serverResults,
      openingBalances,
      overrides,
      senderBankMap,
      counterpartyTags,
      withdrawals,
      settings,
      allPayments,
      budgets,
    ] = await Promise.all([
      getNativeMessages(),
      getNativeServerResults(),
      getNativeOpeningBalances(),
      getNativeSmsOverrides(),
      getNativeSenderBankMap(),
      getNativeCounterpartyTags(),
      this.getAllWithdrawals(),
      this.getSettings(),
      this.getAllPayments(true),
      this.getMonthlyBudgets(),
    ]);

    let customAccounts: any[] = [];
    let hiddenBanks: string[] = [];
    let archivedAccounts: string[] = [];
    let accountOrder: string[] = [];
    try {
      const ca = localStorage.getItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS);
      if (ca) customAccounts = JSON.parse(ca);
      hiddenBanks = this.getHiddenBankIds();
      archivedAccounts = this.getArchivedBankIds();
      const ao = localStorage.getItem(LOCAL_STORAGE_KEYS.ACCOUNT_ORDER);
      if (ao) accountOrder = JSON.parse(ao);
    } catch {}

    let totalReceivedCents = 0;
    let totalSentCents = 0;
    for (const p of allPayments) {
      if (p.isDuplicate || p.isHidden || p.category === 'alert') continue;
      const c = p.amountCents ?? Math.round(p.amount * 100);
      if (p.type === 'received') totalReceivedCents += c;
      else if (p.type === 'sent') totalSentCents += c;
    }

    const now = new Date();
    const backup = {
      app: 'Ak Finance',
      version: 5,
      appVersion: '3.0.0',
      exportedAt: now.toISOString(),
      exportedAtISO: now.toISOString(),
      exportedAtLocal: now.toLocaleString('en-US', {
        dateStyle: 'full',
        timeStyle: 'long',
      }),
      exportedTimestamp: now.getTime(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Addis_Ababa',
      deviceTimeFormatted: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      financialSummary: {
        totalTransactions: allPayments.length,
        nonDuplicateCount: allPayments.filter(p => !p.isDuplicate).length,
        totalReceivedETB: (totalReceivedCents / 100).toFixed(2),
        totalSentETB: (totalSentCents / 100).toFixed(2),
        netCashETB: ((totalReceivedCents - totalSentCents) / 100).toFixed(2),
        currency: 'ETB',
        activeBanksCount: Object.keys(openingBalances).length || 5,
      },
      stats: {
        paymentsCount: messages.length || allPayments.length,
        banksCount: customAccounts.length + 5,
        tagsCount: Object.keys(counterpartyTags).length,
        withdrawalsCount: withdrawals.length,
        budgetsCount: budgets.length,
      },
      settings: {
        ...settings,
        secretKey: includeSecretKey ? settings.secretKey || '' : '',
      },
      payments: allPayments.map(p => ({
        id: p.id,
        sender: p.senderAddress,
        body: p.rawMessage,
        timestamp: p.timestamp,
        dateFormatted: p.date,
        bank: p.bank,
        direction: p.type,
        amount: p.amount,
        amountFormatted: p.amount.toFixed(2),
        fee: p.fee,
        currency: p.currency || 'ETB',
        counterparty: p.counterparty || '',
        category: p.category,
        reference: p.reference,
        ftNumber: p.ftNumber,
        v2Code: p.v2Code,
        receiptUrl: p.receiptUrl,
        balance: p.balance,
        extractedBalance: p.extractedBalance,
        syncStatus: p.syncStatus,
        serverStatus: p.serverResult?.status || (p.syncStatus === 'sent' ? 'Saved' : p.syncStatus === 'local' ? 'Local' : 'Pending'),
        serverIgnored: Boolean(p.serverIgnored),
        serverResult: p.serverResult || null,
        tag: p.tag || '',
        note: p.note || '',
        isDuplicate: Boolean(p.isDuplicate),
        isHidden: Boolean(p.isHidden),
        isOverridden: Boolean(p.isOverridden),
      })),
      messages,
      serverResults,
      openingBalances,
      overrides,
      senderBankMap,
      counterpartyTags,
      customAccounts,
      withdrawals,
      budgets,
      hiddenBanks,
      archivedAccounts,
      accountOrder,
      uiPrefs: this.getUiPrefs(),
    };

    return JSON.stringify(backup, null, 2);
  }

  public inspectBackupJson(jsonString: string): {
    valid: boolean;
    version?: number;
    paymentsCount: number;
    sentCount: number;
    localCount: number;
    pendingOrFailedCount: number;
    serverIgnoredCount: number;
    banksCount: number;
    tagsCount: number;
    minTimestamp?: number;
    maxTimestamp?: number;
    hasSecretKey: boolean;
    error?: string;
    data?: any;
  } {
    try {
      const data = JSON.parse(jsonString);
      if (!data || typeof data !== 'object') {
        return {
          valid: false,
          paymentsCount: 0,
          sentCount: 0,
          localCount: 0,
          pendingOrFailedCount: 0,
          serverIgnoredCount: 0,
          banksCount: 0,
          tagsCount: 0,
          hasSecretKey: false,
          error: 'File is not a valid JSON object.',
        };
      }

      const version = data.version || 1;
      if (typeof version === 'number' && version > 5) {
        return {
          valid: false,
          version,
          paymentsCount: 0,
          sentCount: 0,
          localCount: 0,
          pendingOrFailedCount: 0,
          serverIgnoredCount: 0,
          banksCount: 0,
          tagsCount: 0,
          hasSecretKey: false,
          error: `Unsupported backup version (${version}). Please update Ak Finance first.`,
        };
      }

      const rawRecords: any[] =
        Array.isArray(data.messages) && data.messages.length > 0
          ? data.messages
          : Array.isArray(data.payments)
            ? data.payments
            : [];

      const paymentsCount = rawRecords.length;
      let sentCount = 0;
      let localCount = 0;
      let pendingOrFailedCount = 0;
      let minTimestamp: number | undefined;
      let maxTimestamp: number | undefined;

      for (const item of rawRecords) {
        const srStat = String(item?.serverStatus || item?.serverResult?.status || '').toLowerCase();
        let st = String(item?.status || item?.syncStatus || '').toLowerCase();
        if (!st) {
          if (srStat === 'saved' || srStat === 'duplicate' || srStat === 'ignored' || srStat === 'synced') st = 'sent';
          else if (srStat === 'pending') st = 'pending';
          else if (srStat === 'failed') st = 'failed';
          else st = 'local';
        }
        if (st === 'sent') sentCount++;
        else if (st === 'pending' || st === 'failed') pendingOrFailedCount++;
        else localCount++;

        const ts = normalizeEpochTimestamp(
          item?.ts ?? item?.timestamp,
          item?.dateFormatted ?? item?.date,
          undefined,
          item?.body || item?.rawMessage
        );
        if (ts > 0) {
          if (minTimestamp === undefined || ts < minTimestamp) minTimestamp = ts;
          if (maxTimestamp === undefined || ts > maxTimestamp) maxTimestamp = ts;
        }
      }

      let serverIgnoredCount = 0;
      if (data.serverResults && typeof data.serverResults === 'object') {
        for (const sr of Object.values(data.serverResults as Record<string, any>)) {
          if (!sr) continue;
          if (
            sr.status === 'Ignored' ||
            (sr.reason && /not\s*a\s*payment|not\s*financial|ignored|unsupported/i.test(String(sr.reason)))
          ) {
            serverIgnoredCount++;
          }
        }
      } else if (Array.isArray(data.payments)) {
        serverIgnoredCount = data.payments.filter(
          (p: any) => p?.serverIgnored || p?.serverResult?.status === 'Ignored'
        ).length;
      }

      const banksCount =
        data.openingBalances && typeof data.openingBalances === 'object'
          ? Object.keys(data.openingBalances).length
          : data.senderBankMap
            ? Object.keys(data.senderBankMap).length
            : 5;
      const tagsCount =
        data.counterpartyTags && typeof data.counterpartyTags === 'object'
          ? Object.keys(data.counterpartyTags).length
          : Array.isArray(data.payments)
            ? new Set(data.payments.map((p: any) => String(p?.tag || '').trim()).filter(Boolean)).size
            : 0;
      const hasSecretKey = Boolean(data.settings && data.settings.secretKey && data.settings.secretKey.trim().length > 0);

      return {
        valid: true,
        version,
        paymentsCount,
        sentCount,
        localCount,
        pendingOrFailedCount,
        serverIgnoredCount,
        banksCount,
        tagsCount,
        minTimestamp,
        maxTimestamp,
        hasSecretKey,
        data,
      };
    } catch (e: any) {
      return {
        valid: false,
        paymentsCount: 0,
        sentCount: 0,
        localCount: 0,
        pendingOrFailedCount: 0,
        serverIgnoredCount: 0,
        banksCount: 0,
        tagsCount: 0,
        hasSecretKey: false,
        error: e?.message || 'Failed to parse JSON file.',
      };
    }
  }

  public async importFullBackupJson(
    jsonString: string,
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<{ success: boolean; count: number; localCount: number; banksCount: number; tagsCount: number; error?: string }> {
    const inspection = this.inspectBackupJson(jsonString);
    if (!inspection.valid || !inspection.data) {
      return {
        success: false,
        count: 0,
        localCount: 0,
        banksCount: 0,
        tagsCount: 0,
        error: inspection.error || 'Invalid backup file.',
      };
    }

    const data = inspection.data;
    let restoredPaymentsCount = 0;

    try {
      // Safety snapshot before mutating anything
      try {
        const safetySnapshot = await this.exportFullBackupJson(true);
        localStorage.setItem('ak_finance_safety_snapshot', safetySnapshot);
        localStorage.setItem('ak_finance_safety_snapshot_time', new Date().toISOString());
      } catch {}

      if (mode === 'replace') {
        await clearAllNativeState();
        try {
          localStorage.removeItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS);
          localStorage.removeItem(LOCAL_STORAGE_KEYS.HIDDEN_BANKS);
          localStorage.removeItem(LOCAL_STORAGE_KEYS.ARCHIVED_ACCOUNTS);
          localStorage.removeItem(LOCAL_STORAGE_KEYS.ACCOUNT_ORDER);
          localStorage.removeItem(LOCAL_STORAGE_KEYS.WITHDRAWALS);
          localStorage.removeItem(LOCAL_STORAGE_KEYS.BUDGETS);
        } catch {}
      }

      // 1. Messages FIRST (preserve exact original IDs, timestamps & statuses without altering local/sent)
      const msgSource: Array<{
        id?: number;
        sender: string;
        body: string;
        ts?: number;
        status?: 'sent' | 'pending' | 'failed' | 'local';
        tries?: number;
        err?: string | null;
        code?: number;
      }> =
        Array.isArray(data.messages) && data.messages.length > 0
          ? data.messages.map((m: any) => ({
              id: Number(m.id) || undefined,
              sender: m.sender || 'UNKNOWN',
              body: m.body || '',
              ts: normalizeEpochTimestamp(m.ts ?? m.timestamp, m.dateFormatted ?? m.date, undefined, m.body),
              status:
                m.status === 'sent' || m.status === 'pending' || m.status === 'failed' || m.status === 'local'
                  ? m.status
                  : 'local',
              tries: Number(m.tries) || 0,
              err: m.err ?? null,
              code: Number(m.code) || 0,
            }))
          : Array.isArray(data.payments) && data.payments.length > 0
            ? data.payments.map((p: any) => {
                const srStat = String(p.serverStatus || p.serverResult?.status || '').toLowerCase();
                const derivedStatus: 'sent' | 'pending' | 'failed' | 'local' =
                  p.syncStatus === 'sent' || p.syncStatus === 'pending' || p.syncStatus === 'failed' || p.syncStatus === 'local'
                    ? p.syncStatus
                    : srStat === 'saved' || srStat === 'duplicate' || srStat === 'ignored' || srStat === 'synced'
                      ? 'sent'
                      : 'local';
                return {
                  id: Number(p.id) || undefined,
                  sender: p.sender || p.senderAddress || 'UNKNOWN',
                  body: p.body || p.rawMessage || '',
                  ts: normalizeEpochTimestamp(
                    p.timestamp ?? p.ts,
                    p.dateFormatted ?? p.date,
                    undefined,
                    p.body || p.rawMessage
                  ),
                  status: derivedStatus,
                };
              })
            : [];

      let idRemap: Record<string, number> = {};
      if (msgSource.length > 0) {
        const batchRes = await importNativeMessagesBatch(msgSource, mode);
        restoredPaymentsCount = batchRes.importedCount;
        idRemap = batchRes.idRemap;
      }

      // 2. Server Results (mapped with idRemap so each result stays linked to its exact message)
      if (data.serverResults && typeof data.serverResults === 'object') {
        await saveNativeServerResultsBatch(data.serverResults, mode, idRemap);
      } else if (Array.isArray(data.payments)) {
        const fallbackResults: Record<string, any> = {};
        for (const p of data.payments) {
          if (p?.id && p?.serverResult) {
            fallbackResults[String(p.id)] = { ...p.serverResult, smsId: Number(p.id) || p.id };
          }
        }
        if (Object.keys(fallbackResults).length > 0) {
          await saveNativeServerResultsBatch(fallbackResults, mode, idRemap);
        }
      }

      // 3. Overrides (custom counterparties, tags, notes, hidden flags, categories, references)
      if (data.overrides && typeof data.overrides === 'object') {
        await saveNativeSmsOverridesBatch(data.overrides, mode, idRemap);
      } else if (Array.isArray(data.payments)) {
        const fallbackOverrides: Record<string, any> = {};
        for (const p of data.payments) {
          if (p?.id && (p.isOverridden || p.isHidden || p.tag || p.note)) {
            fallbackOverrides[String(p.id)] = {
              counterparty: p.counterparty ?? null,
              direction: p.direction ?? null,
              note: p.note || '',
              tag: p.tag || '',
              isHidden: !!p.isHidden,
              reference: p.reference,
              category: p.category,
            };
          }
        }
        if (Object.keys(fallbackOverrides).length > 0) {
          await saveNativeSmsOverridesBatch(fallbackOverrides, mode, idRemap);
        }
      }

      // 4. Opening Balances, Sender Bank Map & Counterparty Tags
      if (data.openingBalances && typeof data.openingBalances === 'object') {
        await saveNativeOpeningBalancesBatch(data.openingBalances, mode);
      }
      if (data.senderBankMap && typeof data.senderBankMap === 'object') {
        await saveNativeSenderBankMapBatch(data.senderBankMap, mode);
      }
      if (data.counterpartyTags && typeof data.counterpartyTags === 'object') {
        await saveNativeCounterpartyTagsBatch(data.counterpartyTags, mode);
      }

      // 5. UI Prefs & Settings
      if (data.uiPrefs && typeof data.uiPrefs === 'object') {
        const existingUi = this.getUiPrefs();
        const mergedUi = mode === 'replace' ? { ...data.uiPrefs } : { ...data.uiPrefs, ...existingUi };
        if (mergedUi.aiModel) mergedUi.aiModel = resolveAllowedAiModel(mergedUi.aiModel);
        this.saveUiPrefs(mergedUi);
      }

      const senderMapKeys =
        data.senderBankMap && typeof data.senderBankMap === 'object' ? Object.keys(data.senderBankMap) : [];
      const currentSettings = await this.getSettings();
      const incomingSettings = data.settings && typeof data.settings === 'object' ? data.settings : {};

      // CRITICAL: Never auto-sync imported local SMS records to the server.
      // Preserve webhook URL/method/senders so the user can manually choose and sync records,
      // while forcing mode: 'local' on import.
      const settingsToSave: Partial<AppSettings> = {
        serverUrl: incomingSettings.serverUrl || currentSettings.serverUrl,
        httpMethod: 'GET',
        retryIntervalSeconds: incomingSettings.retryIntervalSeconds || currentSettings.retryIntervalSeconds,
        mode: 'local',
        deviceRole: incomingSettings.deviceRole || currentSettings.deviceRole,
        deviceLabel: incomingSettings.deviceLabel || currentSettings.deviceLabel,
        roleTokens: incomingSettings.roleTokens || currentSettings.roleTokens,
        allowedSenders: Array.from(
          new Set([
            ...(currentSettings.allowedSenders || []),
            ...(Array.isArray(incomingSettings.allowedSenders) ? incomingSettings.allowedSenders : []),
            ...senderMapKeys,
          ])
        ),
        aiEnabled: incomingSettings.aiEnabled ?? currentSettings.aiEnabled,
        aiAutoParseUnknown: incomingSettings.aiAutoParseUnknown ?? currentSettings.aiAutoParseUnknown,
        aiModel: resolveAllowedAiModel(incomingSettings.aiModel || currentSettings.aiModel),
        aiProxyUrl: incomingSettings.aiProxyUrl ?? currentSettings.aiProxyUrl,
      };

      if (incomingSettings.secretKey && String(incomingSettings.secretKey).trim().length > 0) {
        settingsToSave.secretKey = incomingSettings.secretKey;
      } else if (mode === 'replace') {
        settingsToSave.secretKey = currentSettings.secretKey;
      }

      await this.saveSettings(settingsToSave);
      try {
        localStorage.removeItem('ak_settings_draft_v3');
      } catch {}

      // 6. Custom Accounts, Hidden Banks, Archived Accounts, Account Order
      if (Array.isArray(data.customAccounts)) {
        try {
          if (mode === 'replace') {
            localStorage.setItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS, JSON.stringify(data.customAccounts));
          } else {
            const existingRaw = localStorage.getItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS);
            const existing: Account[] = existingRaw ? JSON.parse(existingRaw) : [];
            const accMap = new Map<string, Account>();
            for (const a of existing) accMap.set(a.id, a);
            for (const a of data.customAccounts) {
              if (a && a.id && !accMap.has(a.id)) accMap.set(a.id, a);
            }
            localStorage.setItem(LOCAL_STORAGE_KEYS.CUSTOM_ACCOUNTS, JSON.stringify(Array.from(accMap.values())));
          }
        } catch {}
      }

      if (Array.isArray(data.hiddenBanks)) {
        try {
          const merged =
            mode === 'replace' ? data.hiddenBanks : Array.from(new Set([...this.getHiddenBankIds(), ...data.hiddenBanks]));
          localStorage.setItem(LOCAL_STORAGE_KEYS.HIDDEN_BANKS, JSON.stringify(merged));
        } catch {}
      }

      if (Array.isArray(data.archivedAccounts)) {
        try {
          const merged =
            mode === 'replace'
              ? data.archivedAccounts
              : Array.from(new Set([...this.getArchivedBankIds(), ...data.archivedAccounts]));
          localStorage.setItem(LOCAL_STORAGE_KEYS.ARCHIVED_ACCOUNTS, JSON.stringify(merged));
        } catch {}
      }

      if (Array.isArray(data.accountOrder)) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEYS.ACCOUNT_ORDER, JSON.stringify(data.accountOrder));
        } catch {}
      }

      // 7. Withdrawals (merge or replace without duplicates)
      if (Array.isArray(data.withdrawals)) {
        try {
          if (mode === 'replace') {
            localStorage.setItem(LOCAL_STORAGE_KEYS.WITHDRAWALS, JSON.stringify(data.withdrawals));
          } else {
            const currentW = await this.getAllWithdrawals();
            const wMap = new Map<string, WithdrawalRecord>();
            for (const w of currentW) wMap.set(w.id, w);
            for (const w of data.withdrawals) {
              if (w && w.id && !wMap.has(w.id)) wMap.set(w.id, w);
            }
            localStorage.setItem(LOCAL_STORAGE_KEYS.WITHDRAWALS, JSON.stringify(Array.from(wMap.values())));
          }
        } catch {}
      }

      // 8. Monthly Budgets
      if (Array.isArray(data.budgets)) {
        try {
          const currentBudgets = await this.getMonthlyBudgets();
          const budgetMap = new Map<string, MonthlyBudget>();
          if (mode !== 'replace') {
            for (const b of currentBudgets) budgetMap.set(b.month, b);
          }
          for (const b of data.budgets) {
            if (b && b.month && typeof b.overallLimit === 'number') {
              if (mode === 'replace' || !budgetMap.has(b.month)) {
                budgetMap.set(b.month, b);
              }
            }
          }
          localStorage.setItem(LOCAL_STORAGE_KEYS.BUDGETS, JSON.stringify(Array.from(budgetMap.values())));
        } catch {}
      }

      return {
        success: true,
        count: restoredPaymentsCount || inspection.paymentsCount,
        localCount: inspection.localCount,
        banksCount: inspection.banksCount,
        tagsCount: inspection.tagsCount,
      };
    } catch (e: any) {
      return {
        success: false,
        count: 0,
        localCount: 0,
        banksCount: 0,
        tagsCount: 0,
        error: e?.message || 'Failed restoring backup data',
      };
    }
  }

  public inspectCsvImport(csvTexts: string[]): CsvImportInspection {
    return parseAkFinanceCsvFiles(csvTexts);
  }

  public async importCsvFiles(
    csvTexts: string[],
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<{ success: boolean; count: number; localCount: number; banksCount: number; tagsCount: number; error?: string }> {
    const inspection = this.inspectCsvImport(csvTexts);
    if (!inspection.valid || inspection.records.length === 0) {
      return {
        success: false,
        count: 0,
        localCount: 0,
        banksCount: 0,
        tagsCount: 0,
        error: inspection.error || 'No valid transactions found in CSV file.',
      };
    }

    try {
      try {
        const safetySnapshot = await this.exportFullBackupJson(true);
        localStorage.setItem('ak_finance_safety_snapshot', safetySnapshot);
        localStorage.setItem('ak_finance_safety_snapshot_time', new Date().toISOString());
      } catch {}

      if (mode === 'replace') {
        await clearAllNativeState();
      }

      const msgPayload = inspection.records.map(r => ({
        id: r.id,
        sender: r.sender,
        body: r.body,
        ts: r.ts,
        status: r.status,
      }));

      const batchRes = await importNativeMessagesBatch(msgPayload, mode);
      const overridesBatch: Record<string, any> = {};
      const counterpartyTagsBatch: Record<string, string> = {};
      const serverResultsBatch: Record<string, any> = {};
      const senderBankMapBatch: Record<string, string> = {};

      inspection.records.forEach((rec, idx) => {
        const assignedId = batchRes.assignedIds[idx] || (rec.id ? batchRes.idRemap[String(rec.id)] ?? rec.id : 0);
        if (rec.sender && rec.bank) {
          senderBankMapBatch[rec.sender] = rec.bank;
        }
        if (rec.counterparty && rec.tag) {
          counterpartyTagsBatch[rec.counterparty.trim()] = rec.tag.trim();
        }
        if (!assignedId) return;

        const key = String(assignedId);
        if (rec.note || rec.tag || rec.counterparty || rec.direction || rec.reference || rec.category) {
          overridesBatch[key] = {
            counterparty: rec.counterparty ?? null,
            direction: rec.direction ?? null,
            note: rec.note || '',
            tag: rec.tag || '',
            isHidden: false,
            reference: rec.reference || undefined,
            category: rec.category || undefined,
          };
        }

        if (rec.serverStatus === 'Saved' || rec.serverStatus === 'Duplicate' || rec.serverStatus === 'Ignored') {
          serverResultsBatch[key] = {
            smsId: assignedId,
            httpCode: 200,
            status: rec.serverStatus,
            ref: rec.reference || '',
            reason: rec.serverIgnored ? 'Imported as server ignored' : '',
            raw: '',
            at: rec.ts,
            bank: rec.bank,
            amount: rec.amount,
          };
        }
      });

      if (Object.keys(senderBankMapBatch).length > 0) {
        await saveNativeSenderBankMapBatch(senderBankMapBatch, mode);
      }
      if (Object.keys(counterpartyTagsBatch).length > 0) {
        await saveNativeCounterpartyTagsBatch(counterpartyTagsBatch, mode);
      }
      if (Object.keys(overridesBatch).length > 0) {
        await saveNativeSmsOverridesBatch(overridesBatch, mode);
      }
      if (Object.keys(serverResultsBatch).length > 0) {
        await saveNativeServerResultsBatch(serverResultsBatch, mode);
      }

      return {
        success: true,
        count: batchRes.importedCount || inspection.paymentsCount,
        localCount: inspection.localCount,
        banksCount: inspection.banksCount,
        tagsCount: inspection.tagsCount,
      };
    } catch (e: any) {
      return {
        success: false,
        count: 0,
        localCount: 0,
        banksCount: 0,
        tagsCount: 0,
        error: e?.message || 'Failed importing CSV data.',
      };
    }
  }
}

export const db = new DatabaseService();
