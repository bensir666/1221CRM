import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFRICAN_COUNTRIES, normalizePhone, calculateDealerCommission } from './crmRules.mjs';
import { buildSeedWorkspace } from './seedData.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'crm_db.json');

export const LOCAL_OWNER_ID = 'local_hq';

export const PRESET_ACCOUNTS = [
  {
    username: 'boss',
    password: '123456',
    role: 'boss',
    displayName: '陈总（老板 / 超级管理员）',
    staffId: `staff_${LOCAL_OWNER_ID}_boss`,
    dealerId: '',
    staffCode: 'EMP-001',
    department: '总经办',
    isWorkspaceAdmin: true,
  },
  {
    username: 'manager',
    password: '123456',
    role: 'manager',
    displayName: '林志强（销售主管）',
    staffId: `staff_${LOCAL_OWNER_ID}_mgr1`,
    dealerId: '',
    staffCode: 'EMP-002',
    department: '非洲外贸一部',
    isWorkspaceAdmin: false,
  },
  {
    username: 'sales1',
    password: '123456',
    role: 'sales',
    displayName: '张伟（西非业务员）',
    staffId: `staff_${LOCAL_OWNER_ID}_s1`,
    dealerId: '',
    staffCode: 'EMP-003',
    department: '西非业务组',
    isWorkspaceAdmin: false,
  },
  {
    username: 'sales2',
    password: '123456',
    role: 'sales',
    displayName: '李娜（东非业务员）',
    staffId: `staff_${LOCAL_OWNER_ID}_s2`,
    dealerId: '',
    staffCode: 'EMP-004',
    department: '东非业务组',
    isWorkspaceAdmin: false,
  },
  {
    username: 'warehouse',
    password: '123456',
    role: 'merchandiser',
    displayName: '赵建国（跟单 / 仓储专员）',
    staffId: `staff_${LOCAL_OWNER_ID}_m1`,
    dealerId: '',
    staffCode: 'EMP-015',
    department: '跟单仓储部',
    isWorkspaceAdmin: false,
  },
  {
    username: 'finance',
    password: '123456',
    role: 'finance',
    displayName: '吴雅琴（财务结算）',
    staffId: `staff_${LOCAL_OWNER_ID}_f1`,
    dealerId: '',
    staffCode: 'EMP-019',
    department: '财务结算部',
    isWorkspaceAdmin: false,
  },
  {
    username: 'dealer_ng',
    password: '123456',
    role: 'dealer',
    displayName: '拉各斯盛世建材推广中心（尼日利亚经销商）',
    staffId: '',
    dealerId: `dealer_${LOCAL_OWNER_ID}_ng`,
    staffCode: 'DLR-NG01',
    department: '外部合作经销商',
    isWorkspaceAdmin: false,
  },
  {
    username: 'dealer_ke',
    password: '123456',
    role: 'dealer',
    displayName: '内罗毕东非筑家渠道部（肯尼亚经销商）',
    staffId: '',
    dealerId: `dealer_${LOCAL_OWNER_ID}_ke`,
    staffCode: 'DLR-KE02',
    department: '外部合作经销商',
    isWorkspaceAdmin: false,
  },
];

function daysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000).toISOString();
}

/**
 * Generates an enriched local workspace where EVERY ONE of the 6 roles has >= 10 realistic records
 * ready to inspect and test immediately on localhost.
 */
export function createEnrichedLocalDb() {
  const base = buildSeedWorkspace(LOCAL_OWNER_ID, 'boss@hengjiantong.cn', '陈总');

  // Enrich team to 12+ members
  base.teamMembers.push({
    id: `staff_${LOCAL_OWNER_ID}_s7`,
    ownerId: LOCAL_OWNER_ID,
    name: '郑凯文',
    staffCode: 'EMP-009',
    email: 'zhengkw@hengjiantong.cn',
    role: 'sales',
    department: '东非业务组',
    regionFocus: '埃塞俄比亚 / 卢旺达',
    language: '中/英',
    active: true,
    roundRobinOrder: 7,
    createdAt: daysAgo(90),
  });

  // Enrich leads to 12+ records (for Manager & Sales testing)
  const extraLeadBuyers = [
    { name: 'Ibrahim Musa', company: 'Abuja Royal Towers', country: AFRICAN_COUNTRIES[0], wa: '+234 806 211 9001', src: 'facebook', cats: ['瓷砖', '卫浴'] },
    { name: 'Faith Njeri', company: 'Westlands Luxury Suites', country: AFRICAN_COUNTRIES[1], wa: '+254 714 509 320', src: 'instagram', cats: ['灯具', '定制柜/软装'] },
    { name: 'Yaw Boateng', company: 'Tema Harbour Commercial Plaza', country: AFRICAN_COUNTRIES[2], wa: '+233 20 887 6102', src: 'facebook', cats: ['瓷砖', '门窗五金'] },
    { name: 'Sipho Dlamini', company: 'Umhlanga Sea View Villas', country: AFRICAN_COUNTRIES[3], wa: '+27 82 501 7743', src: 'instagram', cats: ['卫浴', '灯具'] },
    { name: 'Asha Juma', company: 'Zanzibar Boutique Resort', country: AFRICAN_COUNTRIES[4], wa: '+255 713 609 221', src: 'dealer_form', cats: ['瓷砖', '卫浴', '灯具'] },
    { name: 'Patrick Okello', company: 'Kampala Hilltop Mall', country: AFRICAN_COUNTRIES[5], wa: '+256 772 340 812', src: 'facebook', cats: ['瓷砖', '石材板材'] },
    { name: 'Moussa Traore', company: 'Abidjan Plateau Residence', country: AFRICAN_COUNTRIES[6], wa: '+225 05 44 82 19 03', src: 'instagram', cats: ['灯具', '卫浴'] },
    { name: 'Paul Biya Jr Studio', company: 'Douala Modern Homes', country: AFRICAN_COUNTRIES[7], wa: '+237 677 891 440', src: 'referral', cats: ['瓷砖', '卫浴'] },
    { name: 'Dawit Bekele', company: 'Addis Bole Business Center', country: AFRICAN_COUNTRIES[8], wa: '+251 911 234 890', src: 'dealer_report', cats: ['瓷砖', '灯具', '门窗五金'] },
  ];

  extraLeadBuyers.forEach((b, idx) => {
    const dealer = base.dealers[idx % base.dealers.length];
    const isDealer = b.src === 'dealer_form' || b.src === 'dealer_report';
    base.leads.push({
      id: `lead_${LOCAL_OWNER_ID}_x${idx + 1}`,
      ownerId: LOCAL_OWNER_ID,
      source: b.src,
      customerName: b.name,
      companyName: b.company,
      whatsapp: b.wa,
      whatsappNormalized: normalizePhone(b.wa, b.country.name),
      phone: b.wa,
      email: `${b.name.toLowerCase().replace(/\s+/g, '.')}@africa-build.com`,
      socialId: `fb_${b.name.toLowerCase().replace(/\s+/g, '_')}`,
      country: b.country.name,
      destinationPort: b.country.ports[0],
      categories: b.cats,
      status: idx < 6 ? 'unassigned' : 'assigned',
      assignedStaffId: idx < 6 ? '' : `staff_${LOCAL_OWNER_ID}_s${(idx % 4) + 1}`,
      assignedStaffName: idx < 6 ? '' : ['张伟', '李娜', '王浩然', '周诗雨'][idx % 4],
      channelOwnerType: isDealer ? 'dealer' : b.src === 'referral' ? 'referral' : 'hq_ads',
      channelOwnerId: isDealer ? dealer.id : '',
      channelOwnerName: isDealer ? dealer.name : b.src === 'referral' ? '老客转介' : b.src === 'instagram' ? '总部 Instagram 投流' : '总部 Facebook 投流',
      referrerCustomerId: '',
      assignedAt: idx < 6 ? '' : daysAgo(0.5),
      acceptDeadlineAt: idx < 6 ? '' : daysFromNow(0.5),
      invalidReason: '',
      notes: `非洲${b.country.name.split(' ')[0]}工程采购询盘，意向品类：${b.cats.join('、')}，预计采购 1 个 40HQ 整柜。`,
      createdAt: daysAgo(idx * 0.2 + 0.1),
    });
  });

  // Enrich customers so total >= 16 (and dealer_ng has >= 6, sales1 has >= 10)
  const extraCustomers = [
    { name: 'Chukwudi Nnamdi', company: 'Lekki Atlantic Heights', market: AFRICAN_COUNTRIES[0], wa: '+234 809 774 2210', sales: 0, dealerIdx: 0, stage: 5, val: 54000, paid: true },
    { name: 'Ngozi Eze', company: 'Port Harcourt Villa Estate', market: AFRICAN_COUNTRIES[0], wa: '+234 802 553 8911', sales: 0, dealerIdx: 0, stage: 6, val: 46500, paid: true },
    { name: 'Sadiq Bello', company: 'Kano Grand Hotel Project', market: AFRICAN_COUNTRIES[0], wa: '+234 813 902 6641', sales: 0, dealerIdx: 0, stage: 7, val: 72000, paid: true },
    { name: 'Wanjiru Kamau', company: 'Karen Luxury Villas Kenya', market: AFRICAN_COUNTRIES[1], wa: '+254 720 441 887', sales: 1, dealerIdx: 1, stage: 5, val: 39800, paid: true },
    { name: 'Brian Ochieng', company: 'Kisumu Lakefront Residences', market: AFRICAN_COUNTRIES[1], wa: '+254 733 912 005', sales: 1, dealerIdx: 1, stage: 6, val: 41200, paid: true },
    { name: 'Kwabena Owusu', company: 'Accra Airport City Offices', market: AFRICAN_COUNTRIES[2], wa: '+233 54 331 9082', sales: 0, dealerIdx: 2, stage: 7, val: 58900, paid: true },
    { name: 'Lerato Khumalo', company: 'Pretoria Diplomatic Homes', market: AFRICAN_COUNTRIES[3], wa: '+27 72 604 3391', sales: 2, dealerIdx: 3, stage: 8, val: 64500, paid: true },
    { name: 'Abdoulaye Diallo', company: 'Dakar Almadies Villas', market: AFRICAN_COUNTRIES[12], wa: '+221 77 458 9012', sales: 3, dealerIdx: 0, stage: 4, val: 33000, paid: false },
  ];

  const salesPool = [
    { id: `staff_${LOCAL_OWNER_ID}_s1`, name: '张伟' },
    { id: `staff_${LOCAL_OWNER_ID}_s2`, name: '李娜' },
    { id: `staff_${LOCAL_OWNER_ID}_s3`, name: '王浩然' },
    { id: `staff_${LOCAL_OWNER_ID}_s4`, name: '周诗雨' },
  ];

  extraCustomers.forEach((ec, idx) => {
    const custId = `cust_${LOCAL_OWNER_ID}_x${idx + 1}`;
    const sales = salesPool[ec.sales];
    const dealer = base.dealers[ec.dealerIdx];
    const custObj = {
      id: custId,
      ownerId: LOCAL_OWNER_ID,
      customerCode: `CUST-2026-0${10 + idx}`,
      name: ec.name,
      companyName: ec.company,
      whatsapp: ec.wa,
      whatsappNormalized: normalizePhone(ec.wa, ec.market.name),
      phone: ec.wa,
      phoneNormalized: normalizePhone(ec.wa, ec.market.name),
      email: `${ec.name.toLowerCase().replace(/\s+/g, '.')}@buildafrica.com`,
      socialId: `ig_${ec.name.toLowerCase().replace(/\s+/g, '_')}`,
      country: ec.market.name,
      destinationPort: ec.market.ports[0],
      preferredCategories: ['瓷砖', '卫浴', '灯具', '定制柜/软装'],
      contacts: [],
      poolStatus: 'private',
      salesOwnerId: sales.id,
      salesOwnerName: sales.name,
      coSalesOwnerId: '',
      coSalesOwnerName: '',
      splitRatio: '100%',
      channelOwnerType: 'dealer',
      channelOwnerId: dealer.id,
      channelOwnerName: dealer.name,
      dealerLockUntil: daysFromNow(150),
      referrerCustomerId: '',
      stage: ec.stage,
      estimatedValueUsd: ec.val,
      depositPaid: ec.paid,
      permanentProtected: ec.paid,
      lastFollowAt: daysAgo(idx % 4 + 1),
      firstFollowedAt: daysAgo(20 + idx),
      followUpWarning: false,
      droppedFromStaffId: '',
      cooldownUntil: '',
      showroomVisited: true,
      showroomVisitDate: daysAgo(15 + idx),
      createdAt: daysAgo(25 + idx),
      updatedAt: daysAgo(1),
    };
    base.customers.push(custObj);

    base.followUps.push({
      id: `fu_${LOCAL_OWNER_ID}_x${idx + 1}`,
      ownerId: LOCAL_OWNER_ID,
      customerId: custId,
      customerName: ec.name,
      staffId: sales.id,
      staffName: sales.name,
      type: idx % 2 === 0 ? 'whatsapp' : 'showroom_visit',
      content: `已完成${ec.company}展厅选品与装柜清单核对，总计预算 $${ec.val.toLocaleString()}，发往 ${ec.market.ports[0]}。`,
      nextFollowDate: daysFromNow(2).slice(0, 10),
      attachmentLabel: `PI_${custObj.customerCode}.pdf`,
      attachmentDataUrl: '',
      createdAt: daysAgo(idx % 5 + 1),
    });

    if (ec.paid) {
      const ordId = `ord_${LOCAL_OWNER_ID}_x${idx + 1}`;
      const depAmt = Math.round(ec.val * 0.3);
      const balAmt = ec.val - depAmt;
      const costAmt = Math.round(ec.val * 0.67);
      const allArrived = ec.stage >= 6;
      const balPaid = ec.stage >= 7;
      const ordObj = {
        id: ordId,
        ownerId: LOCAL_OWNER_ID,
        orderNo: `ORD-2026-08${30 + idx}`,
        customerId: custId,
        customerName: ec.name,
        country: ec.market.name,
        destinationPort: ec.market.ports[0],
        salesOwnerId: sales.id,
        salesOwnerName: sales.name,
        coSalesOwnerId: '',
        splitRatio: '100%',
        channelOwnerId: dealer.id,
        channelOwnerName: dealer.name,
        stage: ec.stage,
        contractAmountUsd: ec.val,
        costAmountUsd: costAmt,
        depositAmountUsd: depAmt,
        depositPaid: true,
        depositPaidAt: daysAgo(14 + idx),
        depositVoucherNo: `TT-2026120${idx + 1}-DEP`,
        balanceAmountUsd: balAmt,
        balancePaid: balPaid,
        balancePaidAt: balPaid ? daysAgo(2) : '',
        balanceVoucherNo: balPaid ? `TT-2026122${idx}-BAL` : '',
        procurementItems: [
          { id: `pix-${idx}-1`, category: '瓷砖', productSummary: '750x1500 通体大理石砖 900㎡', factoryName: '佛山新中源代工厂', qtyDesc: '450 箱 / 21 CBM', cbm: 21, status: 'arrived_warehouse', arrivedAt: daysAgo(3) },
          { id: `pix-${idx}-2`, category: '卫浴', productSummary: '轻奢浴室柜 + 智能马桶 14 套', factoryName: '潮州宏达卫浴厂', qtyDesc: '28 件 / 16 CBM', cbm: 16, status: allArrived ? 'arrived_warehouse' : 'producing', arrivedAt: allArrived ? daysAgo(2) : '' },
          { id: `pix-${idx}-3`, category: '灯具', productSummary: '客厅工程水晶吊灯 + 防眩筒灯', factoryName: '中山古镇照明厂', qtyDesc: '24 箱 / 11 CBM', cbm: 11, status: allArrived ? 'arrived_warehouse' : 'pending', arrivedAt: allArrived ? daysAgo(1) : '' },
        ],
        allGoodsArrived: allArrived,
        containerType: idx % 3 === 0 ? '20GP' : '40HQ',
        containerNo: balPaid ? `MSKU ${7720100 + idx}` : '',
        loadingDate: balPaid ? '2026-12-26' : '',
        shippingLine: idx % 2 === 0 ? 'Maersk Line' : 'MSC Shipping',
        blNumber: balPaid ? `MAEU261208${30 + idx}` : '',
        etaDate: balPaid ? '2027-02-02' : '',
        shippingStatus: ec.stage === 8 ? 'shipped' : balPaid ? 'booked' : allArrived ? 'ready_for_balance' : 'preparing',
        createdAt: daysAgo(16 + idx),
        updatedAt: daysAgo(1),
      };
      base.orders.push(ordObj);

      const calc = calculateDealerCommission(ordObj, dealer, base.settings);
      base.settlements.push({
        id: `stl_${LOCAL_OWNER_ID}_x${idx + 1}`,
        ownerId: LOCAL_OWNER_ID,
        dealerId: dealer.id,
        dealerName: dealer.name,
        orderId: ordId,
        orderNo: ordObj.orderNo,
        customerId: custId,
        customerName: ec.name,
        contractAmountUsd: ec.val,
        grossMarginUsd: calc.grossMarginUsd,
        commissionType: calc.commissionType,
        commissionRate: calc.commissionRate,
        commissionAmountUsd: calc.commissionAmountUsd,
        status: ec.stage === 8 ? 'paid' : balPaid ? 'payable_on_balance' : 'estimated_on_deposit',
        payoutVoucherNo: ec.stage === 8 ? `PAY-DLR-202612${10 + idx}` : '',
        payoutDate: ec.stage === 8 ? daysAgo(2) : '',
        payoutNote: ec.stage === 8 ? '已打款至经销商离岸美金账户，水单可核对。' : '',
        createdAt: ordObj.depositPaidAt,
        updatedAt: daysAgo(1),
      });
    }
  });

  // Add extra audit logs so boss audit table starts with >= 10 entries
  for (let i = 1; i <= 5; i++) {
    base.auditLogs.push({
      id: `log_${LOCAL_OWNER_ID}_x${i}`,
      ownerId: LOCAL_OWNER_ID,
      actorId: `staff_${LOCAL_OWNER_ID}_s${(i % 4) + 1}`,
      actorName: ['张伟', '李娜', '王浩然', '周诗雨'][i % 4],
      actorRole: 'sales',
      action: i % 2 === 0 ? 'REVEAL_CONTACT' : 'SHOWROOM_CHECKIN',
      targetType: 'customer',
      targetId: `cust_${LOCAL_OWNER_ID}_x${i}`,
      targetLabel: extraCustomers[i - 1].name,
      detail: i % 2 === 0 ? '查看客户完整 WhatsApp 号码并跳转 wa.me 沟通，审计自动留痕。' : '佛山展厅到访核验归属通过，已防撞单锁定。',
      createdAt: daysAgo(i * 0.5),
    });
  }

  return {
    settings: base.settings,
    teamMembers: base.teamMembers,
    dealers: base.dealers,
    customers: base.customers,
    leads: base.leads,
    orders: base.orders,
    settlements: base.settlements,
    followUps: base.followUps,
    disputes: base.disputes,
    auditLogs: base.auditLogs,
  };
}

let cachedDb = null;

export function loadLocalDb() {
  if (cachedDb) return cachedDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      cachedDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      return cachedDb;
    } catch {
      // recreate if corrupted
    }
  }
  cachedDb = createEnrichedLocalDb();
  saveLocalDb(cachedDb);
  return cachedDb;
}

export function saveLocalDb(dbObj) {
  cachedDb = dbObj;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(dbObj, null, 2), 'utf8');
}

export function resetLocalDb() {
  cachedDb = createEnrichedLocalDb();
  saveLocalDb(cachedDb);
  return cachedDb;
}
