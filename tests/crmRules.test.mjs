import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone,
  maskPhone,
  maskStaffName,
  findDuplicateCustomer,
  evaluatePoolSweep,
  calculateDealerCommission,
  checkRolePermission,
} from '../lib/crmRules.mjs';

test('African phone normalization unifies local, spaces, dashes, and 00 prefixes', () => {
  assert.equal(normalizePhone('+234 803-882-4195', '尼日利亚 (Nigeria)'), '+2348038824195');
  assert.equal(normalizePhone('00234 803 882 4195', 'Nigeria'), '+2348038824195');
  assert.equal(normalizePhone('2348038824195', ''), '+2348038824195');
  assert.equal(normalizePhone('0803 882 4195', '尼日利亚 (Nigeria)'), '+2348038824195');
  assert.equal(normalizePhone('0722 904 118', '肯尼亚 (Kenya)'), '+254722904118');
  assert.equal(normalizePhone('024 892 3104', 'Ghana'), '+233248923104');
});

test('Phone and staff name masking hides sensitive info on collision block', () => {
  const maskedWa = maskPhone('+234 803 882 4195');
  assert.ok(maskedWa.includes('****'));
  assert.ok(!maskedWa.includes('8824'));
  assert.equal(maskStaffName('张伟'), '张*');
  assert.equal(maskStaffName('周诗雨'), '周**');
});

test('Multi-dimensional strong deduplication matches WhatsApp, email, socialId, company, and extra contacts', () => {
  const existing = [
    {
      id: 'c1',
      name: 'Adebayo Ogunleye',
      companyName: 'Victoria Island Luxury Villas Ltd',
      whatsapp: '+234 803 882 4195',
      whatsappNormalized: '+2348038824195',
      email: 'adebayo@viluxuryvillas.ng',
      socialId: 'fb.adebayo.villas',
      country: '尼日利亚 (Nigeria)',
      contacts: [{ name: 'Tunde', whatsapp: '+234 809 331 0042' }],
    },
  ];

  // Local Nigerian format hits normalized WhatsApp!
  const dupLocal = findDuplicateCustomer({ whatsapp: '0803-882-4195', country: 'Nigeria' }, existing);
  assert.equal(dupLocal.matched, true);
  assert.equal(dupLocal.matchField, 'WhatsApp 号码');

  // Extra contact number hits!
  const dupExtra = findDuplicateCustomer({ whatsapp: '002348093310042' }, existing);
  assert.equal(dupExtra.matched, true);

  // Email case-insensitive match!
  const dupEmail = findDuplicateCustomer({ email: 'ADEBAYO@viluxuryvillas.ng' }, existing);
  assert.equal(dupEmail.matched, true);
  assert.equal(dupEmail.matchField, '电子邮箱');

  // Social handle with @ prefix match!
  const dupSocial = findDuplicateCustomer({ socialId: '@fb.adebayo.villas' }, existing);
  assert.equal(dupSocial.matched, true);
  assert.equal(dupSocial.matchField, 'FB/Ins 社媒 ID');

  // Company name match!
  const dupCompany = findDuplicateCustomer({ companyName: '  victoria island luxury villas ltd ' }, existing);
  assert.equal(dupCompany.matched, true);
  assert.equal(dupCompany.matchField, '公司名称');

  // Truly new customer clears!
  const clear = findDuplicateCustomer(
    { whatsapp: '+254 799 000 111', email: 'new@buyer.ke', companyName: 'New Safari Tiles' },
    existing
  );
  assert.equal(clear.matched, false);
});

test('Public pool sweep enforces first-follow timeout, inactive drop, warning window, cooldown, and deposit permanent protection', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const day = 86400000;
  const settings = {
    firstFollowDays: 3,
    inactiveDropDays: 15,
    warningBeforeDropDays: 3,
    cooldownDays: 7,
    depositPermanentProtect: true,
  };

  const customers = [
    // 1. No first follow-up after 4 days -> MUST DROP
    {
      id: 'c_no_first',
      name: 'Timeout First Follow',
      poolStatus: 'private',
      salesOwnerId: 's1',
      salesOwnerName: '张伟',
      depositPaid: false,
      permanentProtected: false,
      createdAt: new Date(now - 4 * day).toISOString(),
      lastFollowAt: new Date(now - 4 * day).toISOString(),
      firstFollowedAt: '',
      followUpWarning: false,
    },
    // 2. Inactive for 16 days -> MUST DROP with 7-day cooldown
    {
      id: 'c_inactive',
      name: 'Inactive 16d',
      poolStatus: 'private',
      salesOwnerId: 's2',
      salesOwnerName: '李娜',
      depositPaid: false,
      permanentProtected: false,
      createdAt: new Date(now - 25 * day).toISOString(),
      lastFollowAt: new Date(now - 16 * day).toISOString(),
      firstFollowedAt: new Date(now - 24 * day).toISOString(),
      followUpWarning: true,
    },
    // 3. Inactive for 13 days (within 3-day warning window before 15 days) -> MUST WARN
    {
      id: 'c_warn',
      name: 'Warn 13d',
      poolStatus: 'private',
      salesOwnerId: 's1',
      salesOwnerName: '张伟',
      depositPaid: false,
      permanentProtected: false,
      createdAt: new Date(now - 20 * day).toISOString(),
      lastFollowAt: new Date(now - 13 * day).toISOString(),
      firstFollowedAt: new Date(now - 19 * day).toISOString(),
      followUpWarning: false,
    },
    // 4. Deposit paid, inactive 40 days -> PERMANENTLY PROTECTED (NEVER DROPS!)
    {
      id: 'c_paid',
      name: 'Deposit Protected',
      poolStatus: 'private',
      salesOwnerId: 's1',
      salesOwnerName: '张伟',
      depositPaid: true,
      permanentProtected: true,
      createdAt: new Date(now - 60 * day).toISOString(),
      lastFollowAt: new Date(now - 40 * day).toISOString(),
      firstFollowedAt: new Date(now - 59 * day).toISOString(),
      followUpWarning: false,
    },
  ];

  const res = evaluatePoolSweep(customers, settings, now);
  assert.equal(res.droppedCount, 2);
  assert.equal(res.warnedCount, 1);

  const drop1 = res.updates.find((u) => u.id === 'c_no_first');
  assert.equal(drop1.patch.poolStatus, 'public');
  assert.equal(drop1.patch.droppedFromStaffId, 's1');
  assert.equal(drop1.patch.cooldownUntil, new Date(now + 7 * day).toISOString());

  const drop2 = res.updates.find((u) => u.id === 'c_inactive');
  assert.equal(drop2.patch.poolStatus, 'public');

  const warn = res.updates.find((u) => u.id === 'c_warn');
  assert.equal(warn.patch.followUpWarning, true);

  const paidUpdate = res.updates.find((u) => u.id === 'c_paid');
  assert.equal(paidUpdate, undefined);
});

test('Dealer commission calculation handles revenue %, gross margin %, and tiered modes accurately', () => {
  const order = { contractAmountUsd: 60000, costAmountUsd: 40000 };

  const revCalc = calculateDealerCommission(order, { commissionType: 'revenue_pct', commissionRate: 5 });
  assert.equal(revCalc.commissionAmountUsd, 3000);

  const marginCalc = calculateDealerCommission(order, { commissionType: 'gross_margin_pct', commissionRate: 15 });
  assert.equal(marginCalc.grossMarginUsd, 20000);
  assert.equal(marginCalc.commissionAmountUsd, 3000);

  const tieredCalc = calculateDealerCommission(order, { commissionType: 'tiered', commissionRate: 4.5 });
  // >= $50,000 gets +2% => 6.5% of 60,000 = 3,900
  assert.equal(tieredCalc.commissionRate, 6.5);
  assert.equal(tieredCalc.commissionAmountUsd, 3900);
});

test('6-Role RBAC matrix enforces strict anti-leak permissions', () => {
  // Only boss can export customers or run full backup or edit settings
  assert.equal(checkRolePermission('boss', 'canExportCustomers'), true);
  assert.equal(checkRolePermission('manager', 'canExportCustomers'), false);
  assert.equal(checkRolePermission('sales', 'canExportCustomers'), false);
  assert.equal(checkRolePermission('dealer', 'canExportCustomers'), false);

  // Finance & boss can export finance statements, verify payments, and settle dealer commissions
  assert.equal(checkRolePermission('finance', 'canExportFinance'), true);
  assert.equal(checkRolePermission('finance', 'canVerifyPayments'), true);
  assert.equal(checkRolePermission('finance', 'canSettleCommission'), true);
  assert.equal(checkRolePermission('sales', 'canVerifyPayments'), false);

  // Merchandiser can update procurement readiness but cannot see factory cost or verify payments
  assert.equal(checkRolePermission('merchandiser', 'canUpdateProcurement'), true);
  assert.equal(checkRolePermission('merchandiser', 'canSeeCostPrice'), false);

  // Dealer cannot see cost price, arbitrate, assign leads, or export
  assert.equal(checkRolePermission('dealer', 'canSeeCostPrice'), false);
  assert.equal(checkRolePermission('dealer', 'canArbitrateDispute'), false);
  assert.equal(checkRolePermission('dealer', 'canExportFinance'), false);
});
