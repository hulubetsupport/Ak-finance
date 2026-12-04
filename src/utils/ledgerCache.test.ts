import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SmsParseMemoCache,
  hashSenderBankMap,
  computeLedgerSnapshotSignature,
} from './ledgerCache';
import { parseBankSms } from './smsParser';
import { Account, AppSettings, PaymentRecord, WithdrawalRecord } from '../types/index';

const baseSettings: AppSettings = {
  serverUrl: 'https://verifiy-server.app.aletcloud.com',
  secretKey: 'tok-123',
  httpMethod: 'GET',
  retryIntervalSeconds: 15,
  mode: 'server',
  deviceRole: 'owner',
  deviceLabel: 'Owner',
  allowedSenders: ['CBE', '127'],
  language: 'en',
  hideBalances: false,
  soundEnabled: true,
  excludeHiddenFromTotal: false,
  startHiddenAfterUnlock: false,
  serviceRunning: true,
  aiEnabled: true,
  aiAutoParseUnknown: false,
  aiModel: 'gemini-4-hydrogen',
};

const baseAccount: Account = {
  id: 'acc-cbe',
  name: 'Commercial Bank of Ethiopia',
  bank: 'CBE',
  type: 'operating',
  accountNumber: '1000****4819',
  maskedNumber: 'CBE · 4819',
  balance: 15000,
  receivedThisMonth: 5000,
  sentThisMonth: 0,
  accent: 'purple',
};

const basePayment: PaymentRecord = {
  id: '101',
  senderAddress: 'CBE',
  bank: 'CBE',
  type: 'received',
  category: 'transfer',
  amount: 2500,
  amountCents: 250000,
  currency: 'ETB',
  counterparty: 'Abebe Kebede',
  reference: 'FT26331V9Y3K',
  ftNumber: 'FT26331V9Y3K',
  rawMessage: 'Dear customer, your account has been credited with ETB 2,500.00.',
  timestamp: 1730000000000,
  date: '2026-11-28T10:00:00.000Z',
  syncStatus: 'sent',
  retryCount: 0,
  source: 'sms',
  isDuplicate: false,
  serverResult: {
    smsId: 101,
    httpCode: 200,
    status: 'Saved',
    usage: 'Unused',
    at: 1730000001000,
  },
};

test('SmsParseMemoCache hits cache for identical sender/body/senderMap and invalidates when senderMap changes', () => {
  const cache = new SmsParseMemoCache(10);
  let calls = 0;
  const wrappedParse = (sender: string, body: string, map?: Record<string, string>) => {
    calls++;
    return parseBankSms(sender, body, map);
  };

  const map1 = { '127': 'Telebirr' };
  const hash1 = hashSenderBankMap(map1);
  const body = 'You have received ETB 500.00 from Abebe on 28/11/2026. Your Telebirr balance is ETB 1200.00. TXN ID: ABC123XYZ.';

  const first = cache.getOrParse('127', body, map1, hash1, wrappedParse);
  const second = cache.getOrParse('127', body, map1, hash1, wrappedParse);

  assert.equal(calls, 1);
  assert.strictEqual(first, second);
  assert.equal(first.amount, 500);

  const map2 = { '127': 'Telebirr', CustomBank: 'Custom' };
  const hash2 = hashSenderBankMap(map2);
  cache.getOrParse('127', body, map2, hash2, wrappedParse);
  assert.equal(calls, 2);
});

test('SmsParseMemoCache respects maxEntries bound cleanly', () => {
  const cache = new SmsParseMemoCache(100);
  for (let i = 0; i < 120; i++) {
    cache.getOrParse('CBE', `ETB ${i + 1}.00 credited`, undefined, '', parseBankSms);
  }
  assert.equal(cache.size, 100);
});

test('computeLedgerSnapshotSignature stays identical for unchanged data and changes on meaningful updates', () => {
  const withdrawals: WithdrawalRecord[] = [];
  const sig1 = computeLedgerSnapshotSignature({
    settings: baseSettings,
    payments: [{ ...basePayment, serverResult: { ...basePayment.serverResult! } }],
    accounts: [{ ...baseAccount }],
    withdrawals,
    hiddenBankIds: [],
    monthlyBudget: null,
  });

  const sig2 = computeLedgerSnapshotSignature({
    settings: { ...baseSettings },
    payments: [{ ...basePayment, serverResult: { ...basePayment.serverResult! } }],
    accounts: [{ ...baseAccount }],
    withdrawals: [],
    hiddenBankIds: [],
    monthlyBudget: null,
  });

  assert.equal(sig1, sig2);

  const sigClaimed = computeLedgerSnapshotSignature({
    settings: baseSettings,
    payments: [
      {
        ...basePayment,
        serverResult: { ...basePayment.serverResult!, usage: 'Used', claimed_by: 'player99' },
      },
    ],
    accounts: [{ ...baseAccount }],
    withdrawals,
    hiddenBankIds: [],
    monthlyBudget: null,
  });

  assert.notEqual(sig1, sigClaimed);
});
