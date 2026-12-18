import {
  Account,
  AppSettings,
  MonthlyBudget,
  PaymentRecord,
  WithdrawalRecord,
} from '../types/index.ts';
import type { ParsedPayment } from './smsParser.ts';

export function hashSenderBankMap(senderMap?: Record<string, string>): string {
  if (!senderMap) return '';
  const keys = Object.keys(senderMap);
  if (keys.length === 0) return '';
  keys.sort();
  return keys.map(k => `${k}=${senderMap[k]}`).join('|');
}

export class SmsParseMemoCache {
  private readonly maxEntries: number;
  private readonly cache = new Map<string, ParsedPayment>();

  constructor(maxEntries: number = 4000) {
    this.maxEntries = Math.max(100, maxEntries);
  }

  public getOrParse(
    sender: string,
    body: string,
    senderMap: Record<string, string> | undefined,
    senderMapHash: string,
    parseFn: (s: string, b: string, m?: Record<string, string>) => ParsedPayment
  ): ParsedPayment {
    const key = `${senderMapHash}\u0000${sender}\u0000${body}`;
    const hit = this.cache.get(key);
    if (hit) {
      return hit;
    }

    const parsed = parseFn(sender, body, senderMap);
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, parsed);
    return parsed;
  }

  public get size(): number {
    return this.cache.size;
  }

  public clear(): void {
    this.cache.clear();
  }
}

export function computeLedgerSnapshotSignature(params: {
  settings: AppSettings;
  payments: PaymentRecord[];
  accounts: Account[];
  withdrawals: WithdrawalRecord[];
  hiddenBankIds: string[];
  monthlyBudget: MonthlyBudget | null;
}): string {
  const { settings, payments, accounts, withdrawals, hiddenBankIds, monthlyBudget } = params;

  const settingsSig = [
    settings.serverUrl,
    settings.secretKey,
    settings.mode,
    settings.deviceRole,
    settings.deviceLabel,
    settings.language,
    settings.hideBalances ? '1' : '0',
    settings.excludeHiddenFromTotal ? '1' : '0',
    settings.aiEnabled ? '1' : '0',
    settings.aiAutoParseUnknown ? '1' : '0',
    settings.aiModel,
    settings.aiProxyUrl || '',
    settings.allowedSenders.join(','),
  ].join('|');

  const paymentSig = payments
    .map(p =>
      [
        p.id,
        p.timestamp,
        p.bank,
        p.type,
        p.category || '',
        p.amountCents ?? p.amount,
        p.reference,
        p.ftNumber || '',
        p.v2Code || '',
        p.counterparty || '',
        p.tag || '',
        p.note || '',
        p.isHidden ? '1' : '0',
        p.isDuplicate ? '1' : '0',
        p.syncStatus,
        p.retryCount || 0,
        p.errorMessage || '',
        p.needsReview ? '1' : '0',
        p.serverResult?.status || '',
        p.serverResult?.usage || '',
        p.serverResult?.ref || '',
        p.serverResult?.v2 || '',
        p.serverResult?.claimed_by || '',
        p.serverResult?.claimed_txn_id || '',
        p.serverResult?.resolving ? '1' : '0',
        p.serverResult?.lastCheckedAt || 0,
      ].join(':')
    )
    .join(';');

  const accountSig = accounts
    .map(a => `${a.id}:${a.balance}:${a.openingBalance ?? ''}:${a.isArchived ? '1' : '0'}`)
    .join(';');

  const withdrawalSig = withdrawals
    .map(w => `${w.id}:${w.amount}:${w.timestamp}`)
    .join(';');

  const budgetSig = monthlyBudget
    ? `${monthlyBudget.month}:${monthlyBudget.overallLimit}:${monthlyBudget.updatedAt}`
    : '';

  return `${settingsSig}#${hiddenBankIds.join(',')}#${accountSig}#${withdrawalSig}#${budgetSig}#${payments.length}#${paymentSig}`;
}
