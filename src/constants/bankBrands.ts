/**
 * Ethiopian Bank & Mobile Money Brand Registry
 * Covers major Ethiopian banks & wallets informed by ethiobank-receipts and cheki.
 */

export interface BankBrand {
  name: string;
  shortCode: string;
  fullName: string;
  primaryColor: string;
  accentColor: string;
  gradientClass: string;
  badgeClass: string;
  patternType: 'guilloche' | 'waves' | 'dots' | 'grid' | 'radiating';
  logoUrl?: string;
  defaultSenders?: string[];
  receiptHint?: string;
}

export const BANK_BRANDS: Record<string, BankBrand> = {
  'CBE': {
    name: 'CBE',
    shortCode: 'CBE',
    fullName: 'Commercial Bank of Ethiopia',
    primaryColor: '#7A1C5A',
    accentColor: '#D4A017',
    gradientClass: 'from-[#4A156B] via-[#6B2C91] to-[#8637B5]',
    badgeClass: 'bg-[#D4A017]/20 text-[#FFD700] border-[#D4A017]/40',
    patternType: 'guilloche',
    logoUrl: '/assets/aistudio/images__1__1__5e8bafae.jpg',
    defaultSenders: ['CBE'],
    receiptHint: 'mbreciept.cbe.com.et / FT + last 8 account digits',
  },
  'Commercial Bank of Ethiopia': {
    name: 'CBE',
    shortCode: 'CBE',
    fullName: 'Commercial Bank of Ethiopia',
    primaryColor: '#7A1C5A',
    accentColor: '#D4A017',
    gradientClass: 'from-[#4A156B] via-[#6B2C91] to-[#8637B5]',
    badgeClass: 'bg-[#D4A017]/20 text-[#FFD700] border-[#D4A017]/40',
    patternType: 'guilloche',
    logoUrl: '/assets/aistudio/images__1__1__5e8bafae.jpg',
    defaultSenders: ['CBE'],
    receiptHint: 'mbreciept.cbe.com.et / FT + last 8 account digits',
  },
  'Telebirr': {
    name: 'Telebirr',
    shortCode: 'TLB',
    fullName: 'Ethio Telecom Telebirr',
    primaryColor: '#009EDB',
    accentColor: '#5BC0DE',
    gradientClass: 'from-[#074D8A] via-[#0A6DC2] to-[#258EE8]',
    badgeClass: 'bg-sky-400/20 text-sky-200 border-sky-300/40',
    patternType: 'waves',
    logoUrl: '/assets/aistudio/unnamed__2__485a8cc8.jpg',
    defaultSenders: ['127', 'Telebirr'],
    receiptHint: 'transactioninfo.ethiotelecom.et/receipt/{ref}',
  },
  '127': {
    name: 'Telebirr',
    shortCode: 'TLB',
    fullName: 'Telebirr (127)',
    primaryColor: '#009EDB',
    accentColor: '#5BC0DE',
    gradientClass: 'from-[#074D8A] via-[#0A6DC2] to-[#258EE8]',
    badgeClass: 'bg-sky-400/20 text-sky-200 border-sky-300/40',
    patternType: 'waves',
    logoUrl: '/assets/aistudio/unnamed__2__485a8cc8.jpg',
    defaultSenders: ['127'],
    receiptHint: 'transactioninfo.ethiotelecom.et/receipt/{ref}',
  },
  'Awash Bank': {
    name: 'Awash Bank',
    shortCode: 'AWH',
    fullName: 'Awash International Bank',
    primaryColor: '#E67300',
    accentColor: '#1B3A6B',
    gradientClass: 'from-[#C45E0B] via-[#F58220] to-[#FA9C4D]',
    badgeClass: 'bg-[#1B3A6B]/40 text-white border-white/30',
    patternType: 'grid',
    logoUrl: '/assets/aistudio/images__1__3__de75fa72.jpg',
    defaultSenders: ['AwashBank', 'Awash'],
    receiptHint: 'awashpay.awashbank.com:8225/-{token}',
  },
  'Dashen Bank': {
    name: 'Dashen Bank',
    shortCode: 'DSH',
    fullName: 'Dashen Bank',
    primaryColor: '#0B2055',
    accentColor: '#38BDF8',
    gradientClass: 'from-[#062459] via-[#0B3A8A] to-[#1E56B3]',
    badgeClass: 'bg-sky-400/20 text-sky-200 border-sky-300/40',
    patternType: 'dots',
    logoUrl: '/assets/aistudio/images__1__2__b5cc990f.jpg',
    defaultSenders: ['Dashen', 'DashenBank'],
    receiptHint: 'receipts.dashenbanksc.com/receipt/{ftRef}',
  },
  'Bank of Abyssinia': {
    name: 'Bank of Abyssinia',
    shortCode: 'BOA',
    fullName: 'Bank of Abyssinia',
    primaryColor: '#E49600',
    accentColor: '#1E293B',
    gradientClass: 'from-[#A17300] via-[#E0A100] to-[#F5BE2E]',
    badgeClass: 'bg-[#1E293B]/40 text-white border-white/30',
    patternType: 'radiating',
    logoUrl: '/assets/aistudio/images__1__4__6fad4b0d.jpg',
    defaultSenders: ['BOA', 'Abyssinia'],
    receiptHint: 'cs.bankofabyssinia.com/slip/?trx={ref}',
  },
  'Zemen Bank': {
    name: 'Zemen Bank',
    shortCode: 'ZMN',
    fullName: 'Zemen Bank S.C.',
    primaryColor: '#BE123C',
    accentColor: '#FECDD3',
    gradientClass: 'from-[#881337] via-[#BE123C] to-[#E11D48]',
    badgeClass: 'bg-rose-950/40 text-rose-100 border-rose-300/40',
    patternType: 'guilloche',
    defaultSenders: ['Zemen', 'ZemenBank'],
    receiptHint: 'share.zemenbank.com/rt/{ref}/pdf',
  },
  'Siinqee Bank': {
    name: 'Siinqee Bank',
    shortCode: 'SNQ',
    fullName: 'Siinqee Bank S.C.',
    primaryColor: '#0D9488',
    accentColor: '#99F6E4',
    gradientClass: 'from-[#115E59] via-[#0D9488] to-[#14B8A6]',
    badgeClass: 'bg-teal-950/40 text-teal-100 border-teal-300/40',
    patternType: 'waves',
    defaultSenders: ['Siinqee', 'Sinqee', 'SiinqeeBank'],
    receiptHint: 'receipts.siinqeebank.com:871/generate/{ref}',
  },
  'eBirr': {
    name: 'eBirr',
    shortCode: 'EBR',
    fullName: 'eBirr Mobile Money (KAAFI)',
    primaryColor: '#169641',
    accentColor: '#BBF7D0',
    gradientClass: 'from-[#106B2E] via-[#169641] to-[#22C55E]',
    badgeClass: 'bg-green-950/40 text-green-100 border-green-300/40',
    patternType: 'dots',
    logoUrl: '/assets/aistudio/images__4__b528dec8.png',
    defaultSenders: ['eBirr', 'EBIRR', 'EBIRR-KAAFI'],
    receiptHint: 'receipt.ebirr.com/kaafimf/{token}',
  },
  'COOPay eBirr': {
    name: 'COOPay eBirr',
    shortCode: 'CPE',
    fullName: 'COOPay eBirr (Coop Bank of Oromia)',
    primaryColor: '#0B7DA8',
    accentColor: '#BAE6FD',
    gradientClass: 'from-[#0F6E32] via-[#0B7DA8] to-[#00A3E0]',
    badgeClass: 'bg-sky-950/40 text-sky-100 border-sky-300/40',
    patternType: 'waves',
    logoUrl: '/assets/aistudio/20261219_134127_1da26fe1.jpg',
    defaultSenders: ['COOPayEBIRR', 'EBIRR-COOPay', 'eBirr-COOPay', 'COOPay eBirr'],
    receiptHint: 'receipt.ebirr.com/coopay/{token}',
  },
  'ZamZam Bank': {
    name: 'ZamZam Bank',
    shortCode: 'ZAM',
    fullName: 'ZamZam Bank S.C.',
    primaryColor: '#15803D',
    accentColor: '#BBF7D0',
    gradientClass: 'from-[#14532D] via-[#15803D] to-[#22C55E]',
    badgeClass: 'bg-green-950/40 text-green-100 border-green-300/40',
    patternType: 'guilloche',
    defaultSenders: ['ZamZam', 'ZamZamBank'],
    receiptHint: 'receipt.zamzambank.com.et/receipt/{id}',
  },
  'CBE Birr': {
    name: 'CBE Birr',
    shortCode: 'CBR',
    fullName: 'Commercial Bank of Ethiopia - CBE Birr',
    primaryColor: '#7E22CE',
    accentColor: '#E9D5FF',
    gradientClass: 'from-[#581C87] via-[#7E22CE] to-[#A855F7]',
    badgeClass: 'bg-purple-950/40 text-purple-100 border-purple-300/40',
    patternType: 'guilloche',
    logoUrl: '/assets/aistudio/unnamed_7fff1002.png',
    defaultSenders: ['CBEBirr', 'CBE_Birr', 'CBE Birr'],
    receiptHint: 'cbepay1.cbe.com.et/aureceipt?TID={tid}',
  },
  'Bunna Bank': {
    name: 'Bunna Bank',
    shortCode: 'BNA',
    fullName: 'Bunna Bank S.C.',
    primaryColor: '#78350F',
    accentColor: '#FDE68A',
    gradientClass: 'from-[#451A03] via-[#78350F] to-[#B45309]',
    badgeClass: 'bg-amber-950/40 text-amber-100 border-amber-300/40',
    patternType: 'dots',
    defaultSenders: ['Bunna', 'BunnaBank'],
    receiptHint: 'online.bunnabanksc.com/receipt/#/{token}',
  },
  'Wegagen Bank': {
    name: 'Wegagen Bank',
    shortCode: 'WGG',
    fullName: 'Wegagen Bank S.C.',
    primaryColor: '#C2410C',
    accentColor: '#FED7AA',
    gradientClass: 'from-[#7C2D12] via-[#C2410C] to-[#EA580C]',
    badgeClass: 'bg-orange-950/40 text-orange-100 border-orange-300/40',
    patternType: 'grid',
    defaultSenders: ['Wegagen', 'WegagenBank'],
    receiptHint: 'transinfo.wegagenbanksc.com.et:8183/?id={id}',
  },
  'M-Pesa': {
    name: 'M-Pesa',
    shortCode: 'MPS',
    fullName: 'Safaricom M-Pesa Ethiopia',
    primaryColor: '#16A34A',
    accentColor: '#FECACA',
    gradientClass: 'from-[#0E6030] via-[#16A34A] to-[#22C55E]',
    badgeClass: 'bg-emerald-950/40 text-emerald-100 border-emerald-300/40',
    patternType: 'dots',
    logoUrl: '/assets/aistudio/images__2__44b668db.png',
    defaultSenders: ['M-PESA', 'MPESA'],
    receiptHint: 'm-pesabusiness.safaricom.et/receipt/{ref}',
  },
  'Tsedey Bank': {
    name: 'Tsedey Bank',
    shortCode: 'TSD',
    fullName: 'Tsedey Bank S.C.',
    primaryColor: '#009A93',
    accentColor: '#F59E0B',
    gradientClass: 'from-[#00605B] via-[#009A93] to-[#0D9488]',
    badgeClass: 'bg-amber-400/20 text-amber-200 border-amber-300/40',
    patternType: 'waves',
    logoUrl: '/assets/aistudio/images__1__5__5d32e7a8.jpg',
    defaultSenders: ['Tsedey', 'TSEDEY'],
  },
  'Abay Bank': {
    name: 'Abay Bank',
    shortCode: 'ABY',
    fullName: 'Abay Bank S.C.',
    primaryColor: '#047857',
    accentColor: '#A7F3D0',
    gradientClass: 'from-[#064E3B] via-[#047857] to-[#10B981]',
    badgeClass: 'bg-emerald-950/40 text-emerald-100 border-emerald-300/40',
    patternType: 'waves',
    defaultSenders: ['AbayBank', 'Abay'],
  },
  'Nib Bank': {
    name: 'Nib Bank',
    shortCode: 'NIB',
    fullName: 'Nib International Bank',
    primaryColor: '#A16207',
    accentColor: '#FEF08A',
    gradientClass: 'from-[#713F12] via-[#A16207] to-[#CA8A04]',
    badgeClass: 'bg-yellow-950/40 text-yellow-100 border-yellow-300/40',
    patternType: 'dots',
    defaultSenders: ['NibBank', 'NIB'],
  },
  'Hibret Bank': {
    name: 'Hibret Bank',
    shortCode: 'HBR',
    fullName: 'Hibret Bank S.C.',
    primaryColor: '#1D4ED8',
    accentColor: '#BFDBFE',
    gradientClass: 'from-[#1E3A8A] via-[#1D4ED8] to-[#3B82F6]',
    badgeClass: 'bg-blue-950/40 text-blue-100 border-blue-300/40',
    patternType: 'grid',
    defaultSenders: ['Hibret', 'HibretBank', 'UnitedBank'],
  },
  'Coop Bank': {
    name: 'Coop Bank',
    shortCode: 'COP',
    fullName: 'Cooperative Bank of Oromia',
    primaryColor: '#0F766E',
    accentColor: '#99F6E4',
    gradientClass: 'from-[#134E4A] via-[#0F766E] to-[#14B8A6]',
    badgeClass: 'bg-teal-950/40 text-teal-100 border-teal-300/40',
    patternType: 'waves',
    defaultSenders: ['CoopBank', 'COOP', 'CBO'],
  },
  'Cooperative Bank of Oromia': {
    name: 'Coop Bank',
    shortCode: 'COP',
    fullName: 'Cooperative Bank of Oromia',
    primaryColor: '#0F766E',
    accentColor: '#99F6E4',
    gradientClass: 'from-[#134E4A] via-[#0F766E] to-[#14B8A6]',
    badgeClass: 'bg-teal-950/40 text-teal-100 border-teal-300/40',
    patternType: 'waves',
    defaultSenders: ['CoopBank', 'COOP', 'CBO'],
  },
  'Addis Bank': {
    name: 'Addis Bank',
    shortCode: 'ADB',
    fullName: 'Addis International Bank',
    primaryColor: '#0369A1',
    accentColor: '#BAE6FD',
    gradientClass: 'from-[#0C4A6E] via-[#0369A1] to-[#0284C7]',
    badgeClass: 'bg-sky-950/40 text-sky-100 border-sky-300/40',
    patternType: 'grid',
    defaultSenders: ['AddisBank', 'AdIB'],
  },
  'Amhara Bank': {
    name: 'Amhara Bank',
    shortCode: 'AMB',
    fullName: 'Amhara Bank S.C.',
    primaryColor: '#1E40AF',
    accentColor: '#DBEAFE',
    gradientClass: 'from-[#1E3A8A] via-[#1E40AF] to-[#2563EB]',
    badgeClass: 'bg-blue-950/40 text-blue-100 border-blue-300/40',
    patternType: 'radiating',
    defaultSenders: ['AmharaBank', 'AB'],
  },
  'Berhan Bank': {
    name: 'Berhan Bank',
    shortCode: 'BRH',
    fullName: 'Berhan Bank S.C.',
    primaryColor: '#9A3412',
    accentColor: '#FDBA74',
    gradientClass: 'from-[#7C2D12] via-[#9A3412] to-[#C2410C]',
    badgeClass: 'bg-orange-950/40 text-orange-100 border-orange-300/40',
    patternType: 'radiating',
    defaultSenders: ['BerhanBank', 'Berhan'],
  },
  'Enat Bank': {
    name: 'Enat Bank',
    shortCode: 'ENT',
    fullName: 'Enat Bank S.C.',
    primaryColor: '#86198F',
    accentColor: '#F5D0FE',
    gradientClass: 'from-[#701A75] via-[#86198F] to-[#A21CAF]',
    badgeClass: 'bg-fuchsia-950/40 text-fuchsia-100 border-fuchsia-300/40',
    patternType: 'waves',
    defaultSenders: ['EnatBank', 'Enat'],
  },
};

export const DEFAULT_BRAND: BankBrand = {
  name: 'Ak Finance',
  shortCode: 'BNK',
  fullName: 'Bank Account',
  primaryColor: '#0E4D3B',
  accentColor: '#34D399',
  gradientClass: 'from-[#0B3328] via-[#0E4D3B] to-[#1C6E56]',
  badgeClass: 'bg-emerald-950/40 text-emerald-100 border-emerald-300/40',
  patternType: 'guilloche',
};

export const BANK_PRESETS = [
  { name: 'Commercial Bank of Ethiopia', shortCode: 'CBE', senders: 'CBE', color: '#7A1C5A', logoUrl: '/assets/aistudio/images__1__1__5e8bafae.jpg', accent: 'purple' },
  { name: 'Telebirr', shortCode: 'TLB', senders: '127, Telebirr', color: '#009EDB', logoUrl: '/assets/aistudio/unnamed__2__485a8cc8.jpg', accent: 'blue' },
  { name: 'Awash Bank', shortCode: 'AWH', senders: 'AwashBank, Awash', color: '#E67300', logoUrl: '/assets/aistudio/images__1__3__de75fa72.jpg', accent: 'amber' },
  { name: 'Dashen Bank', shortCode: 'DSH', senders: 'Dashen, DashenBank', color: '#0B2055', logoUrl: '/assets/aistudio/images__1__2__b5cc990f.jpg', accent: 'cyan' },
  { name: 'Bank of Abyssinia', shortCode: 'BOA', senders: 'BOA, Abyssinia', color: '#E49600', logoUrl: '/assets/aistudio/images__1__4__6fad4b0d.jpg', accent: 'gold' },
  { name: 'Zemen Bank', shortCode: 'ZMN', senders: 'Zemen, ZemenBank', color: '#BE123C', logoUrl: '', accent: 'red' },
  { name: 'Siinqee Bank', shortCode: 'SNQ', senders: 'Siinqee, Sinqee', color: '#0D9488', logoUrl: '', accent: 'emerald' },
  { name: 'eBirr', shortCode: 'EBR', senders: 'eBirr, EBIRR, EBIRR-KAAFI', color: '#169641', logoUrl: '/assets/aistudio/images__4__b528dec8.png', accent: 'emerald' },
  { name: 'COOPay eBirr', shortCode: 'CPE', senders: 'COOPayEBIRR, EBIRR-COOPay', color: '#0B7DA8', logoUrl: '/assets/aistudio/20261219_134127_1da26fe1.jpg', accent: 'cyan' },
  { name: 'ZamZam Bank', shortCode: 'ZAM', senders: 'ZamZam, ZamZamBank', color: '#15803D', logoUrl: '', accent: 'emerald' },
  { name: 'CBE Birr', shortCode: 'CBR', senders: 'CBEBirr, CBE_Birr', color: '#7E22CE', logoUrl: '/assets/aistudio/unnamed_7fff1002.png', accent: 'purple' },
  { name: 'Bunna Bank', shortCode: 'BNA', senders: 'Bunna, BunnaBank', color: '#78350F', logoUrl: '', accent: 'amber' },
  { name: 'Wegagen Bank', shortCode: 'WGG', senders: 'Wegagen, WegagenBank', color: '#C2410C', logoUrl: '', accent: 'amber' },
  { name: 'M-Pesa', shortCode: 'MPS', senders: 'M-PESA, MPESA', color: '#16A34A', logoUrl: '/assets/aistudio/images__2__44b668db.png', accent: 'emerald' },
  { name: 'Tsedey Bank', shortCode: 'TSD', senders: 'Tsedey, TSEDEY', color: '#009A93', logoUrl: '/assets/aistudio/images__1__5__5d32e7a8.jpg', accent: 'emerald' },
  { name: 'Coop Bank', shortCode: 'COP', senders: 'CoopBank, COOP', color: '#0F766E', logoUrl: '', accent: 'indigo' },
  { name: 'Abay Bank', shortCode: 'ABY', senders: 'AbayBank, Abay', color: '#047857', logoUrl: '', accent: 'emerald' },
  { name: 'Nib Bank', shortCode: 'NIB', senders: 'NibBank, NIB', color: '#A16207', logoUrl: '', accent: 'gold' },
  { name: 'Hibret Bank', shortCode: 'HBR', senders: 'Hibret, HibretBank', color: '#1D4ED8', logoUrl: '', accent: 'blue' },
];

export function getBankBrand(bankName: string): BankBrand {
  if (!bankName) return DEFAULT_BRAND;
  const upper = bankName.trim().toUpperCase();
  const entries = Object.entries(BANK_BRANDS);

  // Pass 1: Exact match against key, brand name, shortCode, or defaultSenders
  for (const [key, brand] of entries) {
    if (
      upper === key.toUpperCase() ||
      upper === brand.name.toUpperCase() ||
      upper === brand.shortCode.toUpperCase() ||
      brand.defaultSenders?.some((s) => s.toUpperCase() === upper)
    ) {
      return brand;
    }
  }

  // Pass 2: Longest key/name contained inside input bankName (e.g. "CBE Birr" before "CBE", "eBirr Mobile Money" -> "eBirr")
  const byLongestKey = [...entries].sort((a, b) => b[0].length - a[0].length);
  for (const [key, brand] of byLongestKey) {
    const kUpper = key.toUpperCase();
    const nUpper = brand.name.toUpperCase();
    if (upper.includes(kUpper) || upper.includes(nUpper)) {
      return brand;
    }
  }

  // Pass 3: Word-boundary prefix match when input is shorter than key (prevents "TELEBIRR" matching "EBIRR")
  const escaped = upper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRegex = new RegExp(`(?:^|[\\s_-])${escaped}(?:$|[\\s_-])`);
  for (const [key, brand] of byLongestKey) {
    if (wordRegex.test(key.toUpperCase()) || wordRegex.test(brand.fullName.toUpperCase())) {
      return brand;
    }
  }

  return {
    ...DEFAULT_BRAND,
    name: bankName,
    shortCode: bankName.substring(0, 3).toUpperCase(),
    fullName: bankName,
  };
}

