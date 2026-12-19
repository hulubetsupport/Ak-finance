import test from 'node:test';
import assert from 'node:assert/strict';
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
  computeHuluBetOverviewStats,
  isInvalidHealthcheckSyncResult,
  normalizeUsageStatus,
  normalizeManualFtInput,
  hasUnresolvedCbeFt,
  hasMeaningfulServerResultChange,
  buildMergedServerResult,
  formatSyncedToastText,
  resolveAiApiEndpoint,
} from './hulubetSync.ts';
import type { PaymentRecord } from '../types/index.ts';

test('DEFAULT_HULUBET_SERVER_URL uses /webhook/sms and normalizes legacy bare URLs', () => {
  assert.equal(DEFAULT_HULUBET_SERVER_URL, 'https://verifiy-server.app.aletcloud.com/webhook/sms');
  assert.equal(normalizeDefaultHuluBetUrl(''), DEFAULT_HULUBET_SERVER_URL);
  assert.equal(normalizeDefaultHuluBetUrl('https://verifiy-server.app.aletcloud.com'), DEFAULT_HULUBET_SERVER_URL);
  assert.equal(normalizeDefaultHuluBetUrl('https://verifiy-server.app.aletcloud.com/'), DEFAULT_HULUBET_SERVER_URL);
  assert.equal(normalizeDefaultHuluBetUrl('https://custom.example.com'), 'https://custom.example.com');
});

test('resolveHuluBetEndpointUrl normalizes base URL and path overrides cleanly', () => {
  assert.equal(
    resolveHuluBetEndpointUrl(DEFAULT_HULUBET_SERVER_URL, '/webhook/sms'),
    'https://verifiy-server.app.aletcloud.com/webhook/sms'
  );
  assert.equal(
    resolveHuluBetEndpointUrl(DEFAULT_HULUBET_SERVER_URL, '/api/recent'),
    'https://verifiy-server.app.aletcloud.com/api/recent'
  );
  assert.equal(
    resolveHuluBetEndpointUrl('https://verifiy-server.app.aletcloud.com/webhook/sms?foo=1', '/api/recent'),
    'https://verifiy-server.app.aletcloud.com/api/recent'
  );
  assert.equal(
    resolveHuluBetEndpointUrl('https://verifiy-server.app.aletcloud.com/', '/api/check'),
    'https://verifiy-server.app.aletcloud.com/api/check'
  );
  assert.equal(
    resolveHuluBetEndpointUrl('https://verifiy-server.app.aletcloud.com/webhook/sms', '/api/cbe/retry'),
    'https://verifiy-server.app.aletcloud.com/api/cbe/retry'
  );
  assert.equal(
    resolveHuluBetEndpointUrl('https://verifiy-server.app.aletcloud.com/api/cbe/retry', '/api/cbe/resolve'),
    'https://verifiy-server.app.aletcloud.com/api/cbe/resolve'
  );
});

test('normalizeUsageStatus handles Used, Unused, Sent_Locked, Payout_Verified, and Audit_Only', () => {
  assert.equal(normalizeUsageStatus('Unused'), 'Unused');
  assert.equal(normalizeUsageStatus('Used'), 'Used');
  assert.equal(normalizeUsageStatus('Sent_Locked'), 'Sent_Locked');
  assert.equal(normalizeUsageStatus('Payout_Verified'), 'Payout_Verified');
  assert.equal(normalizeUsageStatus('Audit_Only'), 'Audit_Only');
});

test('normalizeManualFtInput extracts and validates CBE FT references and receipt links', () => {
  assert.deepEqual(normalizeManualFtInput('ft26331v9y3k'), { ok: true, ft: 'FT26331V9Y3K' });
  assert.deepEqual(
    normalizeManualFtInput('https://apps.cbe.com.et:100/?id=FT26331V9Y3K12345678'),
    { ok: true, ft: 'FT26331V9Y3K' }
  );
  assert.equal(normalizeManualFtInput('v2-hfHCx0nk8Ga0kn9oXgZg').ok, false);
  assert.equal(normalizeManualFtInput('12345').ok, false);
});

test('hasUnresolvedCbeFt detects CBE rows stuck on v2- or missing FT while ignoring Telebirr and resolved FTs', () => {
  assert.equal(
    hasUnresolvedCbeFt({ bank: 'CBE', category: 'transfer', v2Code: 'v2-hfHCx0nk8Ga0kn9oXgZg', reference: 'v2-hfHCx0nk8Ga0kn9oXgZg' }),
    true
  );
  assert.equal(
    hasUnresolvedCbeFt({ bank: 'CBE', category: 'received', v2Code: 'v2-abc', reference: 'v2-abc', serverResult: { ref: 'FT26331V9Y3K' } }),
    false
  );
  assert.equal(hasUnresolvedCbeFt({ bank: 'CBE', category: 'atm-card', reference: 'SMS-1' }), false);
  assert.equal(hasUnresolvedCbeFt({ bank: 'Telebirr', category: 'received', reference: 'DK06LG3250' }), false);
});

test('isTelebirrOrCbeSms matches both incoming and outgoing Telebirr (127) and CBE messages', () => {
  assert.equal(isTelebirrOrCbeSms('127', 'You have received ETB 500.00 from Abebe'), true);
  assert.equal(isTelebirrOrCbeSms('127', 'Dear Aymen The request to withdraw ETB 100.00 ...'), true);
  assert.equal(isTelebirrOrCbeSms('CBE', 'Your account 1000****4819 has been credited with ETB 2,000.00'), true);
  assert.equal(isTelebirrOrCbeSms('CBE', 'Your account 1000****4819 has been debited ETB 1,500.00'), true);
  assert.equal(isTelebirrOrCbeSms('AwashBank', 'Your Awash Bank account was credited with ETB 300.00'), false);
});

test('classifyHuluBetWebhookResponse implements Saved, Duplicate, Ignored, 401, and 500 rules', () => {
  const saved = classifyHuluBetWebhookResponse(200, 'Saved');
  assert.equal(saved.outcome, 'synced');
  assert.equal(saved.serverStatus, 'Saved');
  assert.equal(saved.needsReview, false);

  const dup = classifyHuluBetWebhookResponse(200, 'Duplicate');
  assert.equal(dup.outcome, 'synced');
  assert.equal(dup.serverStatus, 'Duplicate');

  const notPayment = classifyHuluBetWebhookResponse(200, 'Ignored', 'Not a payment SMS');
  assert.equal(notPayment.outcome, 'silent_skip');
  assert.equal(notPayment.silentSkip, true);
  assert.equal(notPayment.needsReview, false);
  assert.equal(notPayment.noAutoRetry, true);

  const missingRef = classifyHuluBetWebhookResponse(200, 'Ignored', 'Missing Ref');
  assert.equal(missingRef.outcome, 'needs_review');
  assert.equal(missingRef.needsReview, true);
  assert.equal(missingRef.needsReviewReason, 'Missing Ref');
  assert.equal(missingRef.noAutoRetry, true);

  const missingAmt = classifyHuluBetWebhookResponse(200, 'Ignored', 'Missing Amount');
  assert.equal(missingAmt.outcome, 'needs_review');
  assert.equal(missingAmt.needsReview, true);

  const wrongToken = classifyHuluBetWebhookResponse(401, 'Unknown', '', 'Invalid token');
  assert.equal(wrongToken.outcome, 'auth_error');
  assert.equal(wrongToken.noAutoRetry, true);

  const srv500 = classifyHuluBetWebhookResponse(500, 'Unknown', '', 'Internal Server Error');
  assert.equal(srv500.outcome, 'retry');
  assert.equal(srv500.noAutoRetry, false);
});

test('computeExponentialBackoffMs follows 15s, 30s, 60s ... capped at 5 min (300s)', () => {
  assert.equal(computeExponentialBackoffMs(1), 15_000);
  assert.equal(computeExponentialBackoffMs(2), 30_000);
  assert.equal(computeExponentialBackoffMs(3), 60_000);
  assert.equal(computeExponentialBackoffMs(4), 120_000);
  assert.equal(computeExponentialBackoffMs(5), 240_000);
  assert.equal(computeExponentialBackoffMs(6), 300_000);
  assert.equal(computeExponentialBackoffMs(10), 300_000);
});

test('isQueueItemDueForRetry blocks auth errors and respects nextRetryAt timestamp', () => {
  const now = 1_000_000;
  assert.equal(isQueueItemDueForRetry({ status: 'failed', authError: true, nextRetryAt: 0 }, now), false);
  assert.equal(isQueueItemDueForRetry({ status: 'sent', nextRetryAt: 0 }, now), false);
  assert.equal(isQueueItemDueForRetry({ status: 'failed', nextRetryAt: now + 5000 }, now), false);
  assert.equal(isQueueItemDueForRetry({ status: 'failed', nextRetryAt: now }, now), true);
  assert.equal(isQueueItemDueForRetry({ status: 'pending' }, now), true);
});

test('normalizeHuluBetServerRecord omits empty fields and preserves valid ones', () => {
  const rec = normalizeHuluBetServerRecord({
    ref: 'DK06LG3250',
    bank: 'Telebirr',
    type: 'deposit',
    usage: 'Used',
    claimed_by: '@player12',
    claimed_txn_id: '',
    agent: 'Owner',
  });
  assert.deepEqual(rec, {
    ref: 'DK06LG3250',
    bank: 'Telebirr',
    type: 'deposit',
    usage: 'Used',
    claimed_by: '@player12',
    agent: 'Owner',
  });
  assert.equal('claimed_txn_id' in rec!, false);
});

test('extractRecentArrayFromPayload supports array or wrapped object payloads', () => {
  const fromArray = extractRecentArrayFromPayload([{ ref: 'R1', usage: 'Unused' }]);
  assert.equal(fromArray.length, 1);
  assert.equal(fromArray[0].usage, 'Unused');

  const fromWrapped = extractRecentArrayFromPayload({
    items: [{ ref: 'FT123', usage: 'Payout_Verified', claimed_txn_id: 'WD-99' }],
  });
  assert.equal(fromWrapped.length, 1);
  assert.equal(fromWrapped[0].claimed_txn_id, 'WD-99');
});

test('computeHuluBetOverviewStats aggregates claimed deposits, verified withdrawals, pending, needs review, and latest balances', () => {
  const sample: PaymentRecord[] = [
    {
      id: '1',
      senderAddress: '127',
      bank: 'Telebirr',
      type: 'received',
      category: 'received',
      amount: 1200,
      currency: 'ETB',
      counterparty: 'Abebe',
      reference: 'TLB1',
      balance: 4500,
      rawMessage: 'r1',
      timestamp: 2000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
      serverResult: { smsId: '1', httpCode: 200, status: 'Saved', usage: 'Used', claimed_by: 'alex', at: 2000 },
    },
    {
      id: '2',
      senderAddress: 'CBE',
      bank: 'CBE',
      type: 'sent',
      category: 'transfer',
      amount: 800,
      currency: 'ETB',
      counterparty: 'Bekele',
      reference: 'FT2',
      balance: 19200,
      rawMessage: 'r2',
      timestamp: 3000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
      serverResult: { smsId: '2', httpCode: 200, status: 'Saved', usage: 'Payout_Verified', claimed_txn_id: 'W7', at: 3000 },
    },
    {
      id: '3',
      senderAddress: '127',
      bank: 'Telebirr',
      type: 'received',
      category: 'received',
      amount: 500,
      currency: 'ETB',
      counterparty: 'Chala',
      reference: 'TLB3',
      rawMessage: 'r3',
      timestamp: 1000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
      serverResult: { smsId: '3', httpCode: 200, status: 'Saved', usage: 'Unused', at: 1000 },
    },
    {
      id: '4',
      senderAddress: 'CBE',
      bank: 'CBE',
      type: 'received',
      category: 'received',
      amount: 300,
      currency: 'ETB',
      counterparty: 'Unknown',
      reference: 'SMS-4',
      rawMessage: 'r4',
      timestamp: 4000,
      date: '',
      syncStatus: 'sent',
      needsReview: true,
      needsReviewReason: 'Missing Ref',
      retryCount: 0,
      source: 'sms',
    },
    {
      id: '5',
      senderAddress: 'CBE',
      bank: 'CBE',
      type: 'sent',
      category: 'transfer',
      amount: 100,
      currency: 'ETB',
      counterparty: 'Demo',
      reference: 'FT5',
      rawMessage: 'r5',
      timestamp: 500,
      date: '',
      syncStatus: 'failed',
      retryCount: 2,
      source: 'sms',
    },
    {
      id: '6',
      senderAddress: 'CBE',
      bank: 'CBE',
      type: 'sent',
      category: 'transfer',
      amount: 250,
      currency: 'ETB',
      counterparty: 'Meron',
      reference: 'v2-locked',
      rawMessage: 'r6',
      timestamp: 400,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
      serverResult: { smsId: '6', httpCode: 200, status: 'Saved', usage: 'Sent_Locked', at: 400 },
    },
  ];

  const stats = computeHuluBetOverviewStats(sample);
  assert.equal(stats.depositsClaimedEtb, 1200);
  assert.equal(stats.depositsClaimedCount, 1);
  assert.equal(stats.withdrawalsVerifiedEtb, 800);
  assert.equal(stats.withdrawalsVerifiedCount, 1);
  assert.equal(stats.pendingUnclaimedCount, 1);
  assert.equal(stats.pendingUnclaimedEtb, 500);
  assert.equal(stats.needsReviewCount, 1);
  assert.equal(stats.syncErrorsCount, 1);
  assert.equal(stats.latestTelebirrBalance, 4500);
  assert.equal(stats.latestCbeBalance, 19200);
});

test('isInvalidHealthcheckSyncResult flags sent rows whose server reply was root {"status":"ok"}', () => {
  assert.equal(
    isInvalidHealthcheckSyncResult('sent', { status: 'Unknown', raw: '{"status":"ok"}' }),
    true
  );
  assert.equal(
    isInvalidHealthcheckSyncResult('sent', { status: 'ok', raw: '{"status": "ok"}' }),
    true
  );
  assert.equal(
    isInvalidHealthcheckSyncResult('sent', {
      status: 'Saved',
      ref: 'DKS1RXM2ZH',
      bank: 'Telebirr',
      raw: '{"status":"Saved","bank":"Telebirr","ref":"DKS1RXM2ZH"}',
    }),
    false
  );
  assert.equal(
    isInvalidHealthcheckSyncResult('sent', {
      status: 'Ignored',
      raw: '{"status":"Ignored","reason":"Not a payment SMS"}',
    }),
    false
  );
});

test('extractRecentArrayFromPayload and normalizeHuluBetServerRecord handle { cbe, telebirr } with ref_no and v2_code', () => {
  const recent = extractRecentArrayFromPayload({
    status: 'OK',
    cbe: [
      {
        ref_no: 'FT26331V9Y3K',
        v2_code: 'v2-hfHCxOlTBRFm8JKu3ToC',
        tx_type: 'Received',
        amount: '50.00',
        status: 'Used',
        agent: 'Owner',
      },
    ],
    telebirr: [
      {
        ref_no: 'DKS1S3RDZF',
        tx_type: 'Transferred',
        amount: '100.00',
        status: 'Sent_Locked',
        agent: 'Owner',
      },
    ],
  });
  assert.equal(recent.length, 2);
  assert.equal(recent[0].bank, 'CBE');
  assert.equal(recent[0].ref, 'FT26331V9Y3K');
  assert.equal(recent[0].v2, 'v2-hfHCxOlTBRFm8JKu3ToC');
  assert.equal(recent[0].usage, 'Used');
  assert.equal(recent[1].bank, 'Telebirr');
  assert.equal(recent[1].ref, 'DKS1S3RDZF');
  assert.equal(recent[1].usage, 'Sent_Locked');
});

test('hasMeaningfulServerResultChange skips lastCheckedAt-only updates and detects real usage/ref updates', () => {
  const existing = {
    smsId: 10,
    httpCode: 200,
    status: 'Saved' as const,
    ref: 'FT26331V9Y3K',
    usage: 'Unused' as const,
    at: 1000,
  };

  assert.equal(
    hasMeaningfulServerResultChange(existing, {
      ref: 'FT26331V9Y3K',
      usage: 'Unused',
      lastCheckedAt: 2000,
    }),
    false
  );

  assert.equal(
    hasMeaningfulServerResultChange(existing, {
      usage: 'Used',
      claimed_by: '@player9',
      lastCheckedAt: 2000,
    }),
    true
  );

  assert.equal(hasMeaningfulServerResultChange(undefined, { usage: 'Unused' }), true);
});

test('buildMergedServerResult embeds usage and claimed_by inside serialized raw JSON', () => {
  const merged = buildMergedServerResult(
    42,
    {
      smsId: 42,
      httpCode: 200,
      status: 'Saved',
      raw: '{"status":"Saved","bank":"CBE"}',
      at: 1000,
    },
    {
      ref: 'FT26331V9Y3K',
      usage: 'Used',
      claimed_by: '@user5',
    },
    2000
  );

  assert.equal(merged.ref, 'FT26331V9Y3K');
  assert.equal(merged.usage, 'Used');
  assert.equal(merged.claimed_by, '@user5');
  const parsedRaw = JSON.parse(merged.raw || '{}');
  assert.equal(parsedRaw.usage, 'Used');
  assert.equal(parsedRaw.claimed_by, '@user5');
  assert.equal(parsedRaw.bank, 'CBE');
});

test('formatSyncedToastText formats concise Synced badge copy', () => {
  assert.equal(formatSyncedToastText(1, false), 'Synced');
  assert.equal(formatSyncedToastText(4, false), 'Synced · 4');
  assert.equal(formatSyncedToastText(1, true), 'Synced');
  assert.equal(formatSyncedToastText(3, true), 'Synced · 3 ተመሳስሏል');
});

test('isTelebirrOrCbeSms accepts CBE Birr, eBirr (KAAFI/COOPay), and M-Pesa for verify-server sync', () => {
  assert.equal(
    isTelebirrOrCbeSms('EBIRR-KAAFI', 'Id: 802979534561, You sent ETB5, Your Balance is ETB15.94'),
    true
  );
  assert.equal(
    isTelebirrOrCbeSms('EBIRR-COOPay', 'Ref:3033647937 Confirmed. ETB2 Received from BILAL'),
    true
  );
  assert.equal(
    isTelebirrOrCbeSms('MPESA', '400.00 ብር ለAbenezer Hailu Chaka በ 18/12/26 በ1:27 PM ላይ ልከዋል።'),
    true
  );
  assert.equal(
    isTelebirrOrCbeSms('CBEBirr', 'ዉድ ደንበኛ 5.00Br. ለ BILAL SEID በደረሰኝ ቁጥር DLI21ZD3IES ልከዋል።'),
    true
  );
});

test('extractRecentArrayFromPayload and computeHuluBetOverviewStats support cbebirr, ebirr, and mpesa wallets', () => {
  const recent = extractRecentArrayFromPayload({
    cbebirr: [{ ref_no: 'DLI21ZD3IES', tx_type: 'Sent', amount: '5.00', status: 'Sent_Locked' }],
    ebirr: [{ ref_no: '3033647937', tx_type: 'Received', amount: '2.00', status: 'Unused' }],
    mpesa: [{ ref_no: 'ULI83GY8SE', tx_type: 'Sent', amount: '400.00', status: 'Payout_Verified' }],
  });
  assert.equal(recent.length, 3);
  assert.equal(recent[0].bank, 'CBE Birr');
  assert.equal(recent[1].bank, 'eBirr');
  assert.equal(recent[2].bank, 'M-Pesa');

  const stats = computeHuluBetOverviewStats([
    {
      id: '10',
      senderAddress: 'CBEBirr',
      bank: 'CBE Birr',
      type: 'sent',
      category: 'transfer',
      amount: 5,
      currency: 'ETB',
      counterparty: 'BILAL SEID',
      reference: 'DLI21ZD3IES',
      balance: 12.06,
      rawMessage: 'cbe birr',
      timestamp: 5000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
    },
    {
      id: '11',
      senderAddress: 'EBIRR-KAAFI',
      bank: 'eBirr',
      type: 'sent',
      category: 'transfer',
      amount: 5,
      currency: 'ETB',
      counterparty: 'BILAL SEID ABDU',
      reference: '802979534561',
      balance: 15.94,
      rawMessage: 'ebirr',
      timestamp: 6000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
    },
    {
      id: '12',
      senderAddress: 'MPESA',
      bank: 'M-Pesa',
      type: 'sent',
      category: 'transfer',
      amount: 400,
      currency: 'ETB',
      counterparty: 'Abenezer Hailu Chaka',
      reference: 'ULI83GY8SE',
      balance: 100.82,
      rawMessage: 'mpesa',
      timestamp: 7000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
    },
  ]);

  assert.equal(stats.latestCbeBirrBalance, 12.06);
  assert.equal(stats.latestEbirrBalance, 15.94);
  assert.equal(stats.latestMpesaBalance, 100.82);
});

test('extractRecentArrayFromPayload merges wallets[] returned alongside cbe[] and telebirr[] by wallets.js and separates COOPay eBirr from KAAFI', () => {
  const recent = extractRecentArrayFromPayload({
    status: 'OK',
    cbe: [{ ref_no: 'FT26331V9Y3K', tx_type: 'Received', amount: '500.00', status: 'Unused' }],
    telebirr: [{ ref_no: 'DKS1S3RDZF', tx_type: 'Received', amount: '200.00', status: 'Used' }],
    wallets: [
      { bank: 'CBEBirr', wallet: 'cbebirr', ref_no: 'DLI21ZD3IES', tx_type: 'Transferred', amount: '5.00', status: 'Sent_Locked' },
      { bank: 'eBirr-KAAFI', wallet: 'kaafi', provider: 'KAAFI', ref_no: '802979534561', tx_type: 'Transferred', amount: '5.00', status: 'Sent_Locked' },
      { bank: 'eBirr-COOPay', wallet: 'coopay', provider: 'COOPay', ref_no: '3036931924', tx_type: 'Received', amount: '1.00', status: 'Unused' },
      { bank: 'M-Pesa', wallet: 'mpesa', ref_no: 'ULI83GY8SE', tx_type: 'Transferred', amount: '400.00', status: 'Payout_Verified' },
    ],
  });
  assert.equal(recent.length, 6);
  assert.equal(recent[2].bank, 'CBE Birr');
  assert.equal(recent[2].ref, 'DLI21ZD3IES');
  assert.equal(recent[3].bank, 'eBirr');
  assert.equal(recent[4].bank, 'COOPay eBirr');
  assert.equal(recent[5].bank, 'M-Pesa');
  assert.equal(recent[5].usage, 'Payout_Verified');

  const stats = computeHuluBetOverviewStats([
    {
      id: '21',
      senderAddress: 'EBIRR',
      bank: 'eBirr',
      type: 'received',
      category: 'received',
      amount: 10,
      currency: 'ETB',
      counterparty: 'BILAL',
      reference: '802985225049',
      balance: 15.94,
      rawMessage: 'kaafi',
      timestamp: 1000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
    },
    {
      id: '22',
      senderAddress: 'COOPayEBIRR',
      bank: 'COOPay eBirr',
      type: 'received',
      category: 'received',
      amount: 1,
      currency: 'ETB',
      counterparty: 'BILAL',
      reference: '3036931924',
      balance: 1.99,
      rawMessage: 'coopay',
      timestamp: 2000,
      date: '',
      syncStatus: 'sent',
      retryCount: 0,
      source: 'sms',
    },
  ]);
  assert.equal(stats.latestEbirrBalance, 15.94);
  assert.equal(stats.latestCoopayEbirrBalance, 1.99);
});

test('resolveAiApiEndpoint resolves relative web routes and custom APK proxy backend URLs cleanly', () => {
  assert.deepEqual(resolveAiApiEndpoint('/api/ai/chat', ''), { url: '/api/ai/chat' });
  assert.deepEqual(resolveAiApiEndpoint('/api/ai/status', 'https://verifiy-server.app.aletcloud.com/webhook/sms'), {
    url: 'https://verifiy-server.app.aletcloud.com/api/ai/status',
  });
  assert.deepEqual(resolveAiApiEndpoint('/api/ai/parse-sms', 'https://ais-pre-demo.run.app/'), {
    url: 'https://ais-pre-demo.run.app/api/ai/parse-sms',
  });
});




