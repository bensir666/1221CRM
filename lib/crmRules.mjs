export const AFRICAN_COUNTRIES = [
  { name: '尼日利亚 (Nigeria)', code: 'NG', dial: '+234', ports: ['Lagos (Apapa/Tin Can)', 'Onne Port', 'Port Harcourt'] },
  { name: '肯尼亚 (Kenya)', code: 'KE', dial: '+254', ports: ['Mombasa Port'] },
  { name: '加纳 (Ghana)', code: 'GH', dial: '+233', ports: ['Tema Port', 'Takoradi Port'] },
  { name: '南非 (South Africa)', code: 'ZA', dial: '+27', ports: ['Durban Port', 'Cape Town Port', 'Port Elizabeth'] },
  { name: '坦桑尼亚 (Tanzania)', code: 'TZ', dial: '+255', ports: ['Dar es Salaam Port'] },
  { name: '乌干达 (Uganda)', code: 'UG', dial: '+256', ports: ['Mombasa (Transit to Kampala)'] },
  { name: '科特迪瓦 (Côte d\'Ivoire)', code: 'CI', dial: '+225', ports: ['Abidjan Port'] },
  { name: '喀麦隆 (Cameroon)', code: 'CM', dial: '+237', ports: ['Douala Port', 'Kribi Port'] },
  { name: '埃塞俄比亚 (Ethiopia)', code: 'ET', dial: '+251', ports: ['Djibouti (Transit to Addis)'] },
  { name: '安哥拉 (Angola)', code: 'AO', dial: '+244', ports: ['Luanda Port', 'Lobito Port'] },
  { name: '刚果(金) (DR Congo)', code: 'CD', dial: '+243', ports: ['Matadi Port'] },
  { name: '埃及 (Egypt)', code: 'EG', dial: '+20', ports: ['Alexandria Port', 'Sokhna Port'] },
  { name: '塞内加尔 (Senegal)', code: 'SN', dial: '+221', ports: ['Dakar Port'] },
  { name: '摩洛哥 (Morocco)', code: 'MA', dial: '+212', ports: ['Casablanca Port', 'Tanger-Med'] },
  { name: '赞比亚 (Zambia)', code: 'ZM', dial: '+260', ports: ['Dar es Salaam / Durban Transit'] },
  { name: '津巴布韦 (Zimbabwe)', code: 'ZW', dial: '+263', ports: ['Beira / Durban Transit'] },
  { name: '卢旺达 (Rwanda)', code: 'RW', dial: '+250', ports: ['Mombasa / Dar es Salaam Transit'] },
];

export const DIAL_MAP = new Map([
  ['尼日利亚', '+234'], ['nigeria', '+234'], ['ng', '+234'],
  ['肯尼亚', '+254'], ['kenya', '+254'], ['ke', '+254'],
  ['加纳', '+233'], ['ghana', '+233'], ['gh', '+233'],
  ['南非', '+27'], ['south africa', '+27'], ['za', '+27'],
  ['坦桑尼亚', '+255'], ['tanzania', '+255'], ['tz', '+255'],
  ['乌干达', '+256'], ['uganda', '+256'], ['ug', '+256'],
  ['科特迪瓦', '+225'], ['cote d\'ivoire', '+225'], ['ivory coast', '+225'], ['ci', '+225'],
  ['喀麦隆', '+237'], ['cameroon', '+237'], ['cm', '+237'],
  ['埃塞俄比亚', '+251'], ['ethiopia', '+251'], ['et', '+251'],
  ['安哥拉', '+244'], ['angola', '+244'], ['ao', '+244'],
  ['刚果', '+243'], ['dr congo', '+243'], ['congo', '+243'], ['cd', '+243'],
  ['埃及', '+20'], ['egypt', '+20'], ['eg', '+20'],
  ['塞内加尔', '+221'], ['senegal', '+221'], ['sn', '+221'],
  ['摩洛哥', '+212'], ['morocco', '+212'], ['ma', '+212'],
  ['赞比亚', '+260'], ['zambia', '+260'], ['zm', '+260'],
  ['津巴布韦', '+263'], ['zimbabwe', '+263'], ['zw', '+263'],
  ['卢旺达', '+250'], ['rwanda', '+250'], ['rw', '+250'],
  ['中国', '+86'], ['china', '+86'], ['cn', '+86'],
]);

const KNOWN_DIALS = ['234', '254', '233', '255', '256', '225', '237', '251', '244', '243', '221', '212', '260', '263', '250', '27', '20', '86'];

export function resolveCountryDial(countryHint = '') {
  if (!countryHint) return '';
  const lower = String(countryHint).trim().toLowerCase();
  for (const [key, dial] of DIAL_MAP.entries()) {
    if (key.length <= 2) {
      if (lower === key) return dial;
    } else if (lower.includes(key)) {
      return dial;
    }
  }
  return '';
}

export function normalizePhone(raw, countryHint = '') {
  if (!raw) return '';
  let cleaned = String(raw).trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';

  for (const dial of KNOWN_DIALS) {
    if (digits.startsWith(dial) && digits.length >= dial.length + 7) {
      return `+${digits}`;
    }
  }

  const hintDial = resolveCountryDial(countryHint);
  if (hintDial) {
    const stripped = digits.startsWith('0') ? digits.slice(1) : digits;
    return `${hintDial}${stripped}`;
  }

  return `+${digits}`;
}

export function normalizeEmail(raw) {
  if (!raw) return '';
  return String(raw).trim().toLowerCase();
}

export function normalizeSocialId(raw) {
  if (!raw) return '';
  return String(raw).trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, '');
}

export function normalizeCompany(raw) {
  if (!raw) return '';
  return String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function maskPhone(raw) {
  if (!raw) return '';
  const normalized = normalizePhone(raw) || String(raw).trim();
  if (normalized.length <= 7) {
    return normalized.slice(0, 2) + '****' + normalized.slice(-2);
  }
  const prefix = normalized.slice(0, Math.min(7, normalized.length - 4));
  const suffix = normalized.slice(-3);
  return `${prefix}****${suffix}`;
}

export function maskStaffName(name = '') {
  const s = String(name).trim();
  if (!s) return '未知业务员';
  if (s.length === 1) return `${s}*`;
  return s[0] + '*'.repeat(Math.min(3, s.length - 1));
}

export function findDuplicateCustomer(input, existingCustomers = []) {
  const waNorm = normalizePhone(input.whatsapp, input.country);
  const phoneNorm = normalizePhone(input.phone, input.country);
  const emailNorm = normalizeEmail(input.email);
  const socialNorm = normalizeSocialId(input.socialId);
  const companyNorm = normalizeCompany(input.companyName);

  for (const cust of existingCustomers) {
    if (input.excludeCustomerId && cust.id === input.excludeCustomerId) continue;

    const cWa = cust.whatsappNormalized || normalizePhone(cust.whatsapp, cust.country);
    const cPhone = cust.phoneNormalized || normalizePhone(cust.phone, cust.country);
    const cEmail = normalizeEmail(cust.email);
    const cSocial = normalizeSocialId(cust.socialId);
    const cCompany = normalizeCompany(cust.companyName);

    const extraPhones = Array.isArray(cust.contacts)
      ? cust.contacts.flatMap((ct) => [
          normalizePhone(ct.whatsapp, cust.country),
          normalizePhone(ct.phone, cust.country),
        ]).filter(Boolean)
      : [];

    if (waNorm && (waNorm === cWa || waNorm === cPhone || extraPhones.includes(waNorm))) {
      return { matched: true, matchField: 'WhatsApp 号码', customer: cust };
    }
    if (phoneNorm && (phoneNorm === cWa || phoneNorm === cPhone || extraPhones.includes(phoneNorm))) {
      return { matched: true, matchField: '手机号', customer: cust };
    }
    if (emailNorm && cEmail && emailNorm === cEmail) {
      return { matched: true, matchField: '电子邮箱', customer: cust };
    }
    if (socialNorm && cSocial && socialNorm === cSocial) {
      return { matched: true, matchField: 'FB/Ins 社媒 ID', customer: cust };
    }
    if (companyNorm && companyNorm.length >= 4 && cCompany && companyNorm === cCompany) {
      return { matched: true, matchField: '公司名称', customer: cust };
    }
  }

  return { matched: false, matchField: null, customer: null };
}

export function evaluatePoolSweep(customers = [], settings = {}, nowMs = Date.now()) {
  const firstFollowDays = Number(settings.firstFollowDays ?? 3);
  const inactiveDropDays = Number(settings.inactiveDropDays ?? 15);
  const warningBeforeDropDays = Number(settings.warningBeforeDropDays ?? 3);
  const cooldownDays = Number(settings.cooldownDays ?? 7);
  const depositPermanentProtect = settings.depositPermanentProtect !== false;
  const DAY_MS = 86400000;

  const updates = [];
  let droppedCount = 0;
  let warnedCount = 0;

  for (const c of customers) {
    if (c.poolStatus !== 'private') continue;
    if ((c.depositPaid || c.permanentProtected) && depositPermanentProtect) {
      if (c.followUpWarning) {
        updates.push({ id: c.id, patch: { followUpWarning: false }, reason: 'deposit_protected' });
      }
      continue;
    }

    const createdMs = Date.parse(c.createdAt || '') || nowMs;
    const lastFollowMs = Date.parse(c.lastFollowAt || '') || createdMs;
    const daysSinceCreate = (nowMs - createdMs) / DAY_MS;
    const daysSinceFollow = (nowMs - lastFollowMs) / DAY_MS;

    const shouldDropFirstFollow = !c.firstFollowedAt && daysSinceCreate >= firstFollowDays;
    const shouldDropInactive = Boolean(c.firstFollowedAt) && daysSinceFollow >= inactiveDropDays;

    if (shouldDropFirstFollow || shouldDropInactive) {
      droppedCount += 1;
      const cooldownUntil = new Date(nowMs + cooldownDays * DAY_MS).toISOString();
      updates.push({
        id: c.id,
        patch: {
          poolStatus: 'public',
          droppedFromStaffId: c.salesOwnerId || '',
          salesOwnerId: '',
          salesOwnerName: '',
          followUpWarning: false,
          cooldownUntil,
          updatedAt: new Date(nowMs).toISOString(),
        },
        reason: shouldDropFirstFollow
          ? `新客超过 ${firstFollowDays} 天未首跟，自动掉入公海`
          : `连续 ${inactiveDropDays} 天无实质跟进，自动掉入公海`,
        customerName: c.name,
        previousOwnerName: c.salesOwnerName || '未知',
      });
      continue;
    }

    const warnThreshold = Math.max(1, inactiveDropDays - warningBeforeDropDays);
    const shouldWarn =
      (!c.firstFollowedAt && daysSinceCreate >= Math.max(1, firstFollowDays - 1)) ||
      (Boolean(c.firstFollowedAt) && daysSinceFollow >= warnThreshold);

    if (shouldWarn !== Boolean(c.followUpWarning)) {
      if (shouldWarn) warnedCount += 1;
      updates.push({
        id: c.id,
        patch: { followUpWarning: shouldWarn, updatedAt: new Date(nowMs).toISOString() },
        reason: shouldWarn ? '即将掉公海预警' : '解除预警',
        customerName: c.name,
      });
    }
  }

  return { updates, droppedCount, warnedCount };
}

export function calculateDealerCommission(order, dealer = {}, settings = {}) {
  const commissionType = dealer.commissionType || settings.defaultCommissionType || 'revenue_pct';
  const baseRate = Number(dealer.commissionRate ?? settings.defaultCommissionRate ?? 5);
  const contractAmount = Number(order.contractAmountUsd || 0);
  const costAmount = Number(order.costAmountUsd || 0);
  const grossMargin = Math.max(0, contractAmount - costAmount);

  let effectiveRate = baseRate;
  let amount = 0;

  if (commissionType === 'gross_margin_pct') {
    amount = grossMargin * (effectiveRate / 100);
  } else if (commissionType === 'tiered') {
    if (contractAmount >= 50000) effectiveRate = baseRate + 2;
    else if (contractAmount >= 20000) effectiveRate = baseRate + 1;
    amount = contractAmount * (effectiveRate / 100);
  } else if (commissionType === 'custom') {
    amount = contractAmount * (effectiveRate / 100);
  } else {
    amount = contractAmount * (effectiveRate / 100);
  }

  return {
    commissionType,
    commissionRate: Number(effectiveRate.toFixed(2)),
    grossMarginUsd: Number(grossMargin.toFixed(2)),
    commissionAmountUsd: Number(amount.toFixed(2)),
  };
}

export const ROLE_PERMISSIONS = {
  boss: {
    label: '老板 / 超级管理员',
    canExportCustomers: true,
    canExportFinance: true,
    canManageSettings: true,
    canManageTeam: true,
    canArbitrateDispute: true,
    canAssignLeads: true,
    canVerifyPayments: true,
    canSettleCommission: true,
    canUpdateProcurement: true,
    canSeeCostPrice: true,
    canBackup: true,
  },
  manager: {
    label: '销售主管',
    canExportCustomers: false,
    canExportFinance: false,
    canManageSettings: false,
    canManageTeam: false,
    canArbitrateDispute: true,
    canAssignLeads: true,
    canVerifyPayments: false,
    canSettleCommission: false,
    canUpdateProcurement: false,
    canSeeCostPrice: false,
    canBackup: false,
  },
  sales: {
    label: '内部业务员',
    canExportCustomers: false,
    canExportFinance: false,
    canManageSettings: false,
    canManageTeam: false,
    canArbitrateDispute: false,
    canAssignLeads: false,
    canVerifyPayments: false,
    canSettleCommission: false,
    canUpdateProcurement: false,
    canSeeCostPrice: false,
    canBackup: false,
  },
  merchandiser: {
    label: '跟单 / 仓储专员',
    canExportCustomers: false,
    canExportFinance: false,
    canManageSettings: false,
    canManageTeam: false,
    canArbitrateDispute: false,
    canAssignLeads: false,
    canVerifyPayments: false,
    canSettleCommission: false,
    canUpdateProcurement: true,
    canSeeCostPrice: false,
    canBackup: false,
  },
  finance: {
    label: '财务人员',
    canExportCustomers: false,
    canExportFinance: true,
    canManageSettings: false,
    canManageTeam: false,
    canArbitrateDispute: false,
    canAssignLeads: false,
    canVerifyPayments: true,
    canSettleCommission: true,
    canUpdateProcurement: false,
    canSeeCostPrice: true,
    canBackup: false,
  },
  dealer: {
    label: '外部经销商（隔离端）',
    canExportCustomers: false,
    canExportFinance: false,
    canManageSettings: false,
    canManageTeam: false,
    canArbitrateDispute: false,
    canAssignLeads: false,
    canVerifyPayments: false,
    canSettleCommission: false,
    canUpdateProcurement: false,
    canSeeCostPrice: false,
    canBackup: false,
  },
};

export function checkRolePermission(role, permissionKey) {
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;
  return Boolean(perms[permissionKey]);
}

export const PIPELINE_STAGES = [
  { stage: 1, name: '新线索', shortName: '新线索', color: '#64748b' },
  { stage: 2, name: '已建联', shortName: '已建联', color: '#0284c7' },
  { stage: 3, name: '邀约 / 展厅选品', shortName: '展厅选品', color: '#2563eb' },
  { stage: 4, name: '报价议价中', shortName: '报价议价', color: '#d97706' },
  { stage: 5, name: '已收订金 · 备货中', shortName: '备货中', color: '#ea580c' },
  { stage: 6, name: '货齐待付尾款', shortName: '待付尾款', color: '#dc2626' },
  { stage: 7, name: '已收尾款 · 订柜装柜', shortName: '订柜装柜', color: '#059669' },
  { stage: 8, name: '已发运 / 目的港提货', shortName: '已发运', color: '#0f766e' },
];
