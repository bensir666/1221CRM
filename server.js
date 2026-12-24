import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  normalizePhone,
  maskPhone,
  maskStaffName,
  findDuplicateCustomer,
  evaluatePoolSweep,
  calculateDealerCommission,
  checkRolePermission,
} from './lib/crmRules.mjs';
import {
  LOCAL_OWNER_ID,
  PRESET_ACCOUNTS,
  loadLocalDb,
  saveLocalDb,
  resetLocalDb,
} from './lib/localStore.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '6mb' }));

// In-memory session tokens for local private deployment
const sessions = new Map();

function createSession(account) {
  const token = crypto.randomBytes(24).toString('hex');
  const session = {
    token,
    uid: `local_${account.username}`,
    ownerId: LOCAL_OWNER_ID,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    activeRole: account.role,
    activeStaffId: account.staffId || '',
    activeDealerId: account.dealerId || '',
    staffCode: account.staffCode || 'EMP-001',
    department: account.department || '',
    isWorkspaceAdmin: Boolean(account.isWorkspaceAdmin),
    createdAt: new Date().toISOString(),
  };
  sessions.set(token, session);
  return session;
}

function randomId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function appendAudit(db, actor, action, targetType, targetId, targetLabel, detail) {
  const record = {
    id: randomId('log'),
    ownerId: LOCAL_OWNER_ID,
    actorId: actor.staffId || actor.uid || 'system',
    actorName: actor.name || actor.displayName || '系统',
    actorRole: actor.role || 'boss',
    action,
    targetType,
    targetId: targetId || '',
    targetLabel: targetLabel || '',
    detail: String(detail || '').slice(0, 980),
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(record);
  return record;
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '请先登录系统账号。' });
  }
  const token = authHeader.slice(7).trim();
  const sess = sessions.get(token);
  if (!sess) {
    return res.status(401).json({ error: '登录会话已失效，请重新登录。' });
  }
  req.authUser = {
    ...sess,
    role: sess.isWorkspaceAdmin ? sess.activeRole || sess.role : sess.role,
  };
  next();
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', mode: 'local_private', timestamp: new Date().toISOString() });
});

// List preset demo accounts (for quick 6-role login on local test screen)
app.get('/api/auth/accounts', (_req, res) => {
  res.json({
    accounts: PRESET_ACCOUNTS.map(({ username, role, displayName, staffCode, department }) => ({
      username,
      role,
      displayName,
      staffCode,
      department,
    })),
  });
});

// Local username + password login
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const acc = PRESET_ACCOUNTS.find((a) => a.username === String(username || '').trim());
  if (!acc || String(password || '') !== acc.password) {
    return res.status(401).json({ error: '账号或密码错误（默认测试密码均为 123456）。' });
  }
  const session = createSession(acc);
  return res.json({
    token: session.token,
    user: {
      uid: session.uid,
      email: `${session.username}@hengjiantong.local`,
      displayName: session.displayName,
      role: session.role,
      activeRole: session.activeRole,
      activeStaffId: session.activeStaffId,
      activeDealerId: session.activeDealerId,
      staffCode: session.staffCode,
      department: session.department,
      isWorkspaceAdmin: session.isWorkspaceAdmin,
      createdAt: session.createdAt,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  sessions.delete(req.authUser.token);
  res.json({ ok: true });
});

// Unified workspace state endpoint with strict server-side role isolation
app.get('/api/workspace', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const u = req.authUser;
  const role = u.role;
  const canSeeCost = checkRolePermission(role, 'canSeeCostPrice');

  let customers = db.customers;
  let orders = db.orders;
  let settlements = db.settlements;
  let leads = db.leads;
  let dealers = db.dealers;
  let disputes = db.disputes;
  let auditLogs = db.auditLogs;

  if (role === 'dealer') {
    const dId = u.activeDealerId || db.dealers[0]?.id || '';
    customers = db.customers.filter((c) => c.channelOwnerId === dId);
    orders = db.orders
      .filter((o) => o.channelOwnerId === dId)
      .map((o) => ({ ...o, costAmountUsd: 0 }));
    settlements = db.settlements
      .filter((s) => s.dealerId === dId)
      .map((s) => ({ ...s, grossMarginUsd: 0 }));
    leads = db.leads.filter((l) => l.channelOwnerId === dId);
    dealers = db.dealers.filter((d) => d.id === dId);
    disputes = [];
    auditLogs = [];
  } else if (role === 'sales') {
    customers = db.customers.filter(
      (c) => c.poolStatus === 'public' || c.salesOwnerId === u.activeStaffId || c.coSalesOwnerId === u.activeStaffId
    );
    orders = db.orders
      .filter((o) => o.salesOwnerId === u.activeStaffId || o.coSalesOwnerId === u.activeStaffId)
      .map((o) => ({ ...o, costAmountUsd: 0 }));
    settlements = [];
    auditLogs = [];
  } else if (role === 'merchandiser') {
    orders = db.orders.filter((o) => o.depositPaid).map((o) => ({ ...o, costAmountUsd: 0 }));
    settlements = [];
    auditLogs = [];
  } else if (!canSeeCost) {
    orders = db.orders.map((o) => ({ ...o, costAmountUsd: 0 }));
  }

  // Mask phone numbers for public pool or when masking is enabled (full numbers only via reveal-contact API)
  const maskEnabled = db.settings.maskPhoneNumbers !== false;
  const safeCustomers = customers.map((c) => ({
    ...c,
    whatsapp: maskEnabled || c.poolStatus === 'public' ? maskPhone(c.whatsapp) : c.whatsapp,
    phone: maskEnabled || c.poolStatus === 'public' ? maskPhone(c.phone || c.whatsapp) : c.phone,
  }));

  res.json({
    userProfile: {
      uid: u.uid,
      email: `${u.username}@hengjiantong.local`,
      displayName: u.displayName,
      role: u.isWorkspaceAdmin ? 'boss' : u.role,
      activeRole: u.role,
      activeStaffId: u.activeStaffId,
      activeDealerId: u.activeDealerId,
      staffCode: u.staffCode,
      department: u.department,
      isWorkspaceAdmin: u.isWorkspaceAdmin,
      createdAt: u.createdAt,
    },
    settings: db.settings,
    teamMembers: db.teamMembers,
    dealers,
    leads,
    customers: safeCustomers,
    followUps: db.followUps,
    disputes,
    orders,
    settlements,
    auditLogs,
  });
});

// Bootstrap or force reset local JSON database
app.post('/api/workspace/bootstrap', requireAuth, (req, res) => {
  if (req.body?.forceReset) {
    resetLocalDb();
    return res.json({ seeded: true, message: '已重置为初始非洲建材全量演示数据' });
  }
  loadLocalDb();
  return res.json({ seeded: false, message: '本地私有数据库已就绪' });
});

// Switch preview role (workspace admin boss only)
app.post('/api/workspace/switch-role', requireAuth, (req, res) => {
  if (!req.authUser.isWorkspaceAdmin) {
    return res.status(403).json({ error: '仅老板/超级管理员可一键切换视角（普通角色请退出后用对应账号登录）。' });
  }
  const { role, staffId, dealerId } = req.body || {};
  const validRoles = ['boss', 'manager', 'sales', 'merchandiser', 'finance', 'dealer'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ error: '无效的角色类型。' });
  }
  const sess = sessions.get(req.authUser.token);
  if (sess) {
    sess.activeRole = role;
    sess.activeStaffId = staffId || sess.activeStaffId;
    sess.activeDealerId = dealerId || '';
  }
  return res.json({ ok: true, activeRole: role, activeStaffId: staffId, activeDealerId: dealerId });
});

// Update Global System Settings (Boss only)
app.put('/api/settings', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canManageSettings')) {
    return res.status(403).json({ error: '仅老板/超级管理员可修改全局规则配置。' });
  }
  const db = loadLocalDb();
  const body = req.body || {};
  db.settings = {
    ...db.settings,
    companyName: String(body.companyName || db.settings.companyName).slice(0, 120),
    privatePoolLimit: Math.max(5, Math.round(Number(body.privatePoolLimit ?? db.settings.privatePoolLimit))),
    firstFollowDays: Math.max(1, Math.round(Number(body.firstFollowDays ?? db.settings.firstFollowDays))),
    inactiveDropDays: Math.max(2, Math.round(Number(body.inactiveDropDays ?? db.settings.inactiveDropDays))),
    warningBeforeDropDays: Math.max(1, Math.round(Number(body.warningBeforeDropDays ?? db.settings.warningBeforeDropDays))),
    cooldownDays: Math.max(0, Math.round(Number(body.cooldownDays ?? db.settings.cooldownDays))),
    depositPermanentProtect: Boolean(body.depositPermanentProtect ?? db.settings.depositPermanentProtect),
    dealerLockDays: Math.max(1, Math.round(Number(body.dealerLockDays ?? db.settings.dealerLockDays))),
    defaultCommissionType: body.defaultCommissionType || db.settings.defaultCommissionType,
    defaultCommissionRate: Number(body.defaultCommissionRate ?? db.settings.defaultCommissionRate),
    maskPhoneNumbers: Boolean(body.maskPhoneNumbers ?? db.settings.maskPhoneNumbers),
    watermarkEnabled: Boolean(body.watermarkEnabled ?? db.settings.watermarkEnabled),
    autoBackupEnabled: Boolean(body.autoBackupEnabled ?? db.settings.autoBackupEnabled),
    backupTime: String(body.backupTime || db.settings.backupTime).slice(0, 16),
    leadAssignTimeoutHours: Math.max(1, Math.round(Number(body.leadAssignTimeoutHours ?? db.settings.leadAssignTimeoutHours))),
    updatedAt: new Date().toISOString(),
  };
  appendAudit(db, req.authUser, 'SETTINGS_UPDATE', 'system_settings', db.settings.id, '全局业务规则', '老板更新了公海流转、经销商分成与安全防泄密规则配置。');
  saveLocalDb(db);
  return res.json(db.settings);
});

// Add Team Member (Boss only)
app.post('/api/team', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canManageTeam')) {
    return res.status(403).json({ error: '仅老板可新增团队成员。' });
  }
  const db = loadLocalDb();
  const body = req.body || {};
  const member = {
    id: randomId('staff'),
    ownerId: LOCAL_OWNER_ID,
    name: String(body.name || '').trim().slice(0, 80),
    staffCode: `EMP-${String(db.teamMembers.length + 1).padStart(3, '0')}`,
    email: String(body.email || '').trim().slice(0, 160),
    role: ['boss', 'manager', 'sales', 'merchandiser', 'finance'].includes(body.role) ? body.role : 'sales',
    department: String(body.department || '非洲外贸部').slice(0, 80),
    regionFocus: String(body.regionFocus || '非洲区域').slice(0, 80),
    language: String(body.language || '中/英').slice(0, 60),
    active: true,
    roundRobinOrder: body.role === 'sales' ? db.teamMembers.length + 1 : 0,
    createdAt: new Date().toISOString(),
  };
  db.teamMembers.push(member);
  appendAudit(db, req.authUser, 'TEAM_ADD', 'team_member', member.id, member.name, `新增内部成员 ${member.name} (${member.staffCode} · ${member.role})。`);
  saveLocalDb(db);
  return res.status(201).json(member);
});

app.patch('/api/team/:id/reactivate', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canManageTeam')) {
    return res.status(403).json({ error: '仅老板可重新启用员工账号。' });
  }
  const db = loadLocalDb();
  const m = db.teamMembers.find((t) => t.id === req.params.id);
  if (!m) return res.status(404).json({ error: '员工不存在。' });
  m.active = true;
  saveLocalDb(db);
  return res.json(m);
});

app.post('/api/team/:id/handover', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canManageTeam')) {
    return res.status(403).json({ error: '仅老板/超级管理员可执行员工离职交接。' });
  }
  const { toStaffId } = req.body || {};
  const db = loadLocalDb();
  const fromMember = db.teamMembers.find((t) => t.id === req.params.id);
  const toMember = db.teamMembers.find((t) => t.id === toStaffId);
  if (!fromMember || !toMember || fromMember.id === toMember.id) {
    return res.status(400).json({ error: '请选择有效的离职员工与接手业务员。' });
  }
  fromMember.active = false;
  let handedOverCount = 0;
  const now = new Date().toISOString();
  db.customers.forEach((c) => {
    if (c.salesOwnerId === fromMember.id) {
      c.salesOwnerId = toMember.id;
      c.salesOwnerName = toMember.name;
      c.updatedAt = now;
      handedOverCount += 1;
    }
  });
  appendAudit(
    db,
    req.authUser,
    'STAFF_HANDOVER',
    'team_member',
    fromMember.id,
    fromMember.name,
    `禁用离职员工「${fromMember.name}」账号，并将名下 ${handedOverCount} 位客户一键交接给「${toMember.name}」。`
  );
  saveLocalDb(db);
  return res.json({ ok: true, handedOverCount });
});

// Global Anti-Collision Deduplication Check (Creation & Showroom Check-in)
app.post('/api/dedup/check', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, displayName, role } = req.authUser;
  const { whatsapp, phone, email, socialId, companyName, country, mode } = req.body || {};
  const normalizedWa = normalizePhone(whatsapp, country);
  const normalizedPhone = normalizePhone(phone, country);

  const dup = findDuplicateCustomer({ whatsapp, phone, email, socialId, companyName, country }, db.customers);
  if (!dup.matched) {
    return res.json({
      status: 'clear',
      normalizedWhatsapp: normalizedWa,
      normalizedPhone,
      message: '全库无重复记录，可立即录入并锁定跟单归属。',
    });
  }

  const mc = dup.customer;
  if (mc.poolStatus === 'public') {
    const cooldownBlocked =
      mc.droppedFromStaffId === activeStaffId && mc.cooldownUntil && Date.parse(mc.cooldownUntil) > Date.now();
    return res.json({
      status: 'public_pool',
      matchField: dup.matchField,
      normalizedWhatsapp: normalizedWa,
      customerId: mc.id,
      customerName: mc.name,
      companyName: mc.companyName,
      country: mc.country,
      cooldownBlocked,
      cooldownUntil: mc.cooldownUntil || '',
      message: cooldownBlocked
        ? `该客户在公海池，但您在冷却期内（解禁日期：${mc.cooldownUntil.slice(0, 10)}），暂不可领回。`
        : `命中公海池客户「${mc.name}」（匹配字段：${dup.matchField}），可直接一键领取进入私海！`,
    });
  }

  const isOwn = mc.salesOwnerId === activeStaffId || mc.coSalesOwnerId === activeStaffId;
  const maskedOwner = maskStaffName(mc.salesOwnerName || '内部业务员');
  const createdDate = (mc.createdAt || '').slice(0, 10);

  if (!isOwn) {
    appendAudit(
      db,
      { staffId: activeStaffId, name: displayName, role },
      mode === 'showroom' ? 'SHOWROOM_CHECKIN' : 'DEDUP_BLOCK',
      'customer',
      mc.id,
      mc.name,
      `${mode === 'showroom' ? '展厅来访核验' : '录入查重'}命中他人私海（${dup.matchField}匹配，原归属：${maskedOwner}），已执行硬拦截并隐藏号码。`
    );
    saveLocalDb(db);
  }

  return res.json({
    status: isOwn ? 'own_private' : 'blocked_private',
    matchField: dup.matchField,
    normalizedWhatsapp: normalizedWa,
    customerId: mc.id,
    customerName: mc.name,
    maskedContact: maskPhone(mc.whatsapp),
    maskedOwnerName: maskedOwner,
    createdDate,
    message: isOwn
      ? `该客户「${mc.name}」已在您的私海名下，可直接跟进。`
      : `系统硬拦截：该客户（${dup.matchField}匹配）已由 ${maskedOwner} 于 ${createdDate} 录入跟进中。严禁重复建档；如有异议请发起撞单申诉。`,
  });
});

// Create Customer with Dedup, Quota, Referral & Dealer Lock
app.post('/api/customers', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, activeDealerId, role, displayName } = req.authUser;
  const body = req.body || {};
  const settings = db.settings;

  const actingMember = db.teamMembers.find((m) => m.id === activeStaffId) || db.teamMembers.find((m) => m.role === 'sales');
  const dup = findDuplicateCustomer(body, db.customers);
  if (dup.matched) {
    const mc = dup.customer;
    const maskedOwner = maskStaffName(mc.salesOwnerName || '原归属人');
    appendAudit(
      db,
      { staffId: activeStaffId, name: actingMember?.name || displayName, role },
      'DEDUP_BLOCK',
      'customer',
      mc.id,
      mc.name,
      `建档提交被强查重拦截（${dup.matchField}），归属：${mc.poolStatus === 'public' ? '公海池' : maskedOwner}`
    );
    saveLocalDb(db);
    return res.status(409).json({
      error:
        mc.poolStatus === 'public'
          ? `该客户已在公海池中（${dup.matchField}重复），请直接从公海池领取。`
          : `硬拦截：该客户已由 ${maskedOwner} 于 ${(mc.createdAt || '').slice(0, 10)} 录入，禁止重复建档。`,
      duplicate: {
        customerId: mc.id,
        customerName: mc.name,
        poolStatus: mc.poolStatus,
        maskedOwnerName: maskedOwner,
        maskedContact: maskPhone(mc.whatsapp),
        matchField: dup.matchField,
      },
    });
  }

  let assignedSalesId = body.salesOwnerId || (role === 'dealer' ? '' : actingMember?.id || activeStaffId);
  let assignedSalesName = body.salesOwnerName || (role === 'dealer' ? '' : actingMember?.name || displayName);
  let channelOwnerType = body.channelOwnerType || (role === 'dealer' ? 'dealer' : 'hq_ads');
  let channelOwnerId = body.channelOwnerId || (role === 'dealer' ? activeDealerId : '');
  let channelOwnerName = body.channelOwnerName || (role === 'dealer' ? '' : '总部社媒/自主开发');
  let dealerLockUntil = '';

  if (channelOwnerType === 'referral' && body.referrerCustomerId) {
    const refCust = db.customers.find((c) => c.id === body.referrerCustomerId);
    if (refCust) {
      channelOwnerName = `老客转介 · ${refCust.name}`;
      if (refCust.salesOwnerId) {
        assignedSalesId = refCust.salesOwnerId;
        assignedSalesName = refCust.salesOwnerName;
      }
    }
  }

  if (channelOwnerType === 'dealer' && channelOwnerId) {
    const dealer = db.dealers.find((d) => d.id === channelOwnerId);
    if (dealer) {
      channelOwnerName = dealer.name;
      dealerLockUntil = new Date(Date.now() + Number(dealer.lockDays || settings.dealerLockDays || 180) * 86400000).toISOString();
    }
    if (!assignedSalesId) {
      const activeSales = db.teamMembers.filter((m) => m.role === 'sales' && m.active);
      if (activeSales.length) {
        const picked = activeSales[db.customers.length % activeSales.length];
        assignedSalesId = picked.id;
        assignedSalesName = picked.name;
      }
    }
  }

  if (assignedSalesId) {
    const currentPrivateCount = db.customers.filter(
      (c) => c.poolStatus === 'private' && c.salesOwnerId === assignedSalesId && !c.depositPaid
    ).length;
    if (currentPrivateCount >= Number(settings.privatePoolLimit || 100)) {
      return res.status(400).json({ error: `私海容量已达上限（${settings.privatePoolLimit}人），请先释放旧客户。` });
    }
  }

  const now = new Date().toISOString();
  const newCust = {
    id: randomId('cust'),
    ownerId: LOCAL_OWNER_ID,
    customerCode: `CUST-${new Date().getFullYear()}-${String(db.customers.length + 1).padStart(3, '0')}`,
    name: String(body.name || '').trim().slice(0, 120),
    companyName: String(body.companyName || '').trim().slice(0, 160),
    whatsapp: String(body.whatsapp || '').trim().slice(0, 40),
    whatsappNormalized: normalizePhone(body.whatsapp, body.country),
    phone: String(body.phone || body.whatsapp || '').trim().slice(0, 40),
    phoneNormalized: normalizePhone(body.phone || body.whatsapp, body.country),
    email: String(body.email || '').trim().slice(0, 160),
    socialId: String(body.socialId || '').trim().slice(0, 120),
    country: String(body.country || '尼日利亚 (Nigeria)').slice(0, 80),
    destinationPort: String(body.destinationPort || 'Lagos (Apapa/Tin Can)').slice(0, 80),
    preferredCategories: Array.isArray(body.preferredCategories) ? body.preferredCategories : ['瓷砖'],
    contacts: Array.isArray(body.contacts) ? body.contacts : [],
    poolStatus: 'private',
    salesOwnerId: assignedSalesId,
    salesOwnerName: assignedSalesName,
    coSalesOwnerId: '',
    coSalesOwnerName: '',
    splitRatio: '100%',
    channelOwnerType,
    channelOwnerId,
    channelOwnerName,
    dealerLockUntil,
    referrerCustomerId: body.referrerCustomerId || '',
    stage: Number(body.stage || (body.showroomVisited ? 3 : 1)),
    estimatedValueUsd: Number(body.estimatedValueUsd || 0),
    depositPaid: false,
    permanentProtected: false,
    lastFollowAt: now,
    firstFollowedAt: body.initialNote ? now : '',
    followUpWarning: false,
    droppedFromStaffId: '',
    cooldownUntil: '',
    showroomVisited: Boolean(body.showroomVisited),
    showroomVisitDate: body.showroomVisited ? now : '',
    createdAt: now,
    updatedAt: now,
  };
  db.customers.unshift(newCust);

  if (body.initialNote) {
    db.followUps.unshift({
      id: randomId('fu'),
      ownerId: LOCAL_OWNER_ID,
      customerId: newCust.id,
      customerName: newCust.name,
      staffId: assignedSalesId,
      staffName: assignedSalesName || displayName,
      type: body.showroomVisited ? 'showroom_visit' : 'whatsapp',
      content: String(body.initialNote).slice(0, 1800),
      nextFollowDate: '',
      attachmentLabel: body.evidenceLabel || '',
      attachmentDataUrl: '',
      createdAt: now,
    });
  }

  appendAudit(
    db,
    { staffId: activeStaffId, name: actingMember?.name || displayName, role },
    role === 'dealer' ? 'DEALER_REPORT' : 'CREATE_CUSTOMER',
    'customer',
    newCust.id,
    newCust.name,
    role === 'dealer'
      ? `经销商「${channelOwnerName}」报备锁客成功，已派单给内部业务员「${assignedSalesName}」。`
      : `强查重通过并新建客户档案（跟单：${assignedSalesName}，渠道：${channelOwnerName}）。`
  );
  saveLocalDb(db);
  return res.status(201).json(newCust);
});

app.patch('/api/customers/:id/stage', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const cust = db.customers.find((c) => c.id === req.params.id);
  if (!cust) return res.status(404).json({ error: '客户不存在。' });
  const stage = Math.min(8, Math.max(1, Math.round(Number(req.body?.stage || cust.stage))));
  cust.stage = stage;
  cust.updatedAt = new Date().toISOString();
  saveLocalDb(db);
  return res.json(cust);
});

app.post('/api/customers/:id/reveal-contact', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, activeDealerId, role, displayName } = req.authUser;
  const cust = db.customers.find((c) => c.id === req.params.id);
  if (!cust) return res.status(404).json({ error: '客户不存在。' });

  if (role === 'dealer' && cust.channelOwnerId !== activeDealerId) {
    return res.status(403).json({ error: '无权查看非名下客户联系方式。' });
  }
  if (role === 'sales' && cust.poolStatus === 'private' && cust.salesOwnerId !== activeStaffId && cust.coSalesOwnerId !== activeStaffId) {
    return res.status(403).json({ error: '严禁越权查看他人私海客户联系方式。' });
  }
  if (role === 'sales' && cust.poolStatus === 'public') {
    return res.status(403).json({ error: '公海客户号码已脱敏保护，请先领取到私海后再查看完整号码。' });
  }

  const actorMember = db.teamMembers.find((m) => m.id === activeStaffId);
  appendAudit(
    db,
    { staffId: activeStaffId, name: actorMember?.name || displayName, role },
    'REVEAL_CONTACT',
    'customer',
    cust.id,
    cust.name,
    `点击查看完整 WhatsApp 号码（${maskPhone(cust.whatsapp)}），已触发防泄密审计留痕。`
  );
  saveLocalDb(db);

  return res.json({
    whatsapp: cust.whatsapp,
    phone: cust.phone,
    email: cust.email,
    waLink: `https://wa.me/${String(cust.whatsappNormalized || cust.whatsapp).replace(/\D/g, '')}`,
  });
});

app.post('/api/customers/:id/claim', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, role, displayName } = req.authUser;
  if (['dealer', 'merchandiser', 'finance'].includes(role)) {
    return res.status(403).json({ error: '当前角色无权领取公海客户。' });
  }
  const cust = db.customers.find((c) => c.id === req.params.id);
  if (!cust) return res.status(404).json({ error: '客户不存在。' });
  if (cust.poolStatus !== 'public') return res.status(400).json({ error: '该客户不在公海池中。' });

  const targetStaffId = req.body?.targetStaffId || activeStaffId;
  if (role === 'sales' && cust.droppedFromStaffId === targetStaffId && cust.cooldownUntil && Date.parse(cust.cooldownUntil) > Date.now()) {
    return res.status(403).json({ error: `您在 ${db.settings.cooldownDays} 天掉公海冷却期内（解禁日期：${cust.cooldownUntil.slice(0, 10)}），暂不可领回。` });
  }

  const targetMember = db.teamMembers.find((m) => m.id === targetStaffId);
  const targetName = targetMember?.name || displayName;
  const now = new Date().toISOString();
  cust.poolStatus = 'private';
  cust.salesOwnerId = targetStaffId;
  cust.salesOwnerName = targetName;
  cust.lastFollowAt = now;
  cust.firstFollowedAt = '';
  cust.followUpWarning = false;
  cust.updatedAt = now;

  appendAudit(db, { staffId: activeStaffId, name: targetName, role }, 'POOL_CLAIM', 'customer', cust.id, cust.name, `从公海领取客户进入「${targetName}」私海。`);
  saveLocalDb(db);
  return res.json({ ok: true, salesOwnerId: targetStaffId, salesOwnerName: targetName });
});

app.post('/api/customers/:id/release', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, role, displayName } = req.authUser;
  const cust = db.customers.find((c) => c.id === req.params.id);
  if (!cust) return res.status(404).json({ error: '客户不存在。' });
  if (cust.permanentProtected && role !== 'boss') {
    return res.status(400).json({ error: '已付订金永久保护客户不可退回公海。' });
  }
  const now = new Date().toISOString();
  cust.poolStatus = 'public';
  cust.droppedFromStaffId = cust.salesOwnerId || activeStaffId;
  cust.salesOwnerId = '';
  cust.salesOwnerName = '';
  cust.coSalesOwnerId = '';
  cust.coSalesOwnerName = '';
  cust.followUpWarning = false;
  cust.cooldownUntil = new Date(Date.now() + Number(db.settings.cooldownDays || 7) * 86400000).toISOString();
  cust.updatedAt = now;

  appendAudit(db, { staffId: activeStaffId, name: displayName, role }, 'POOL_DROP', 'customer', cust.id, cust.name, `释放客户至公海池，原归属人进入 ${db.settings.cooldownDays} 天冷却期。`);
  saveLocalDb(db);
  return res.json({ ok: true });
});

app.post('/api/follow-ups', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, role, displayName } = req.authUser;
  const { customerId, type, content, nextFollowDate, attachmentLabel } = req.body || {};
  const cust = db.customers.find((c) => c.id === customerId);
  if (!cust) return res.status(404).json({ error: '客户不存在。' });
  const staff = db.teamMembers.find((m) => m.id === activeStaffId);
  const now = new Date().toISOString();
  const fu = {
    id: randomId('fu'),
    ownerId: LOCAL_OWNER_ID,
    customerId: cust.id,
    customerName: cust.name,
    staffId: activeStaffId,
    staffName: staff?.name || displayName,
    type: type || 'whatsapp',
    content: String(content || '').trim().slice(0, 2000),
    nextFollowDate: nextFollowDate || '',
    attachmentLabel: String(attachmentLabel || '').slice(0, 160),
    attachmentDataUrl: '',
    createdAt: now,
  };
  db.followUps.unshift(fu);

  cust.lastFollowAt = now;
  cust.firstFollowedAt = cust.firstFollowedAt || now;
  cust.followUpWarning = false;
  cust.updatedAt = now;
  if (type === 'showroom_visit') {
    cust.showroomVisited = true;
    cust.showroomVisitDate = now;
    cust.stage = Math.max(cust.stage, 3);
  } else if (type === 'quote') {
    cust.stage = Math.max(cust.stage, 4);
  } else if (cust.stage === 1) {
    cust.stage = 2;
  }

  saveLocalDb(db);
  return res.status(201).json(fu);
});

app.post('/api/system/run-pool-sweep', requireAuth, (req, res) => {
  if (!['boss', 'manager'].includes(req.authUser.role)) {
    return res.status(403).json({ error: '仅老板或销售主管可执行公海巡检。' });
  }
  const db = loadLocalDb();
  const result = evaluatePoolSweep(db.customers, db.settings, Date.now());
  for (const item of result.updates) {
    const cust = db.customers.find((c) => c.id === item.id);
    if (cust) {
      Object.assign(cust, item.patch);
      if (item.patch.poolStatus === 'public') {
        appendAudit(db, req.authUser, 'POOL_DROP', 'customer', cust.id, cust.name, `${item.reason}（原归属：${item.previousOwnerName}）`);
      }
    }
  }
  saveLocalDb(db);
  return res.json({ droppedCount: result.droppedCount, warnedCount: result.warnedCount, totalUpdated: result.updates.length });
});

app.post('/api/disputes', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const { activeStaffId, role, displayName } = req.authUser;
  const { customerId, evidenceSummary, evidenceTimestamp } = req.body || {};
  const cust = db.customers.find((c) => c.id === customerId);
  if (!cust) return res.status(404).json({ error: '目标客户不存在。' });
  const actor = db.teamMembers.find((m) => m.id === activeStaffId);
  const now = new Date().toISOString();
  const disp = {
    id: randomId('disp'),
    ownerId: LOCAL_OWNER_ID,
    customerId: cust.id,
    customerName: cust.name,
    maskedContact: maskPhone(cust.whatsapp),
    existingOwnerId: cust.salesOwnerId || '',
    existingOwnerName: cust.salesOwnerName || '原归属人',
    appellantStaffId: activeStaffId,
    appellantStaffName: actor?.name || displayName,
    evidenceSummary: String(evidenceSummary || '').slice(0, 1450),
    evidenceTimestamp: String(evidenceTimestamp || now.slice(0, 16).replace('T', ' ')),
    evidenceImageUrl: '',
    status: 'pending',
    decisionNote: '',
    splitRatio: '',
    decidedBy: '',
    decidedAt: '',
    createdAt: now,
  };
  db.disputes.unshift(disp);
  appendAudit(db, { staffId: activeStaffId, name: disp.appellantStaffName, role }, 'DISPUTE_SUBMIT', 'dispute', disp.id, cust.name, `发起撞单申诉，等待主管仲裁。`);
  saveLocalDb(db);
  return res.status(201).json(disp);
});

app.post('/api/disputes/:id/arbitrate', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canArbitrateDispute')) {
    return res.status(403).json({ error: '仅老板或销售主管有权执行撞单仲裁。' });
  }
  const db = loadLocalDb();
  const disp = db.disputes.find((d) => d.id === req.params.id);
  if (!disp) return res.status(404).json({ error: '申诉记录不存在。' });
  const { decision, decisionNote, splitRatio } = req.body || {};
  if (!['upheld', 'reassigned', 'joint_split'].includes(decision)) {
    return res.status(400).json({ error: '无效的仲裁结果。' });
  }
  const now = new Date().toISOString();
  const actor = db.teamMembers.find((m) => m.id === req.authUser.activeStaffId);
  disp.status = decision;
  disp.decisionNote = String(decisionNote || '').slice(0, 950);
  disp.splitRatio = decision === 'joint_split' ? String(splitRatio || '50% / 50%') : '';
  disp.decidedBy = `${actor?.name || req.authUser.displayName} (${req.authUser.role === 'boss' ? '老板' : '销售主管'})`;
  disp.decidedAt = now;

  const cust = db.customers.find((c) => c.id === disp.customerId);
  if (cust) {
    if (decision === 'reassigned') {
      cust.salesOwnerId = disp.appellantStaffId;
      cust.salesOwnerName = disp.appellantStaffName;
      cust.coSalesOwnerId = '';
      cust.coSalesOwnerName = '';
      cust.splitRatio = '100%';
      cust.updatedAt = now;
    } else if (decision === 'joint_split') {
      cust.coSalesOwnerId = disp.appellantStaffId;
      cust.coSalesOwnerName = disp.appellantStaffName;
      cust.splitRatio = disp.splitRatio;
      cust.updatedAt = now;
    }
  }
  appendAudit(db, req.authUser, 'DISPUTE_DECISION', 'dispute', disp.id, disp.customerName, `仲裁结果：${decision}（${disp.decisionNote || '无备注'}）`);
  saveLocalDb(db);
  return res.json({ ok: true, decision });
});

// Leads CRUD + CSV Import + Dispatch + Convert
app.post('/api/leads', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const body = req.body || {};
  const lead = {
    id: randomId('lead'),
    ownerId: LOCAL_OWNER_ID,
    source: body.source || 'facebook',
    customerName: String(body.customerName || '').trim().slice(0, 120),
    companyName: String(body.companyName || '').trim().slice(0, 160),
    whatsapp: String(body.whatsapp || '').trim().slice(0, 40),
    whatsappNormalized: normalizePhone(body.whatsapp, body.country).slice(0, 32),
    phone: String(body.whatsapp || '').trim().slice(0, 40),
    email: String(body.email || '').trim().slice(0, 160),
    socialId: String(body.socialId || '').trim().slice(0, 120),
    country: String(body.country || '尼日利亚 (Nigeria)').slice(0, 80),
    destinationPort: String(body.destinationPort || 'Lagos (Apapa/Tin Can)').slice(0, 80),
    categories: Array.isArray(body.categories) ? body.categories.slice(0, 10) : ['瓷砖'],
    status: 'unassigned',
    assignedStaffId: '',
    assignedStaffName: '',
    channelOwnerType: body.source === 'referral' ? 'referral' : 'hq_ads',
    channelOwnerId: '',
    channelOwnerName: body.channelOwnerName || '总部社媒投流',
    referrerCustomerId: '',
    assignedAt: '',
    acceptDeadlineAt: '',
    invalidReason: '',
    notes: String(body.notes || '').slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  db.leads.unshift(lead);
  saveLocalDb(db);
  return res.status(201).json(lead);
});

app.post('/api/leads/import', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  let imported = 0;
  let duplicatesRouted = 0;
  const now = new Date().toISOString();

  for (const row of rows.slice(0, 100)) {
    if (!String(row.customerName || '').trim() || !String(row.whatsapp || '').trim()) continue;
    const dup = findDuplicateCustomer(row, db.customers);
    if (dup.matched) {
      duplicatesRouted += 1;
      continue;
    }
    db.leads.unshift({
      id: randomId('lead'),
      ownerId: LOCAL_OWNER_ID,
      source: ['facebook', 'instagram', 'referral', 'dealer_report', 'dealer_form', 'manual'].includes(row.source) ? row.source : 'facebook',
      customerName: String(row.customerName).trim().slice(0, 120),
      companyName: String(row.companyName || '').slice(0, 160),
      whatsapp: String(row.whatsapp).trim().slice(0, 40),
      whatsappNormalized: normalizePhone(row.whatsapp, row.country).slice(0, 32),
      phone: String(row.whatsapp).trim().slice(0, 40),
      email: String(row.email || '').slice(0, 160),
      socialId: String(row.socialId || '').slice(0, 120),
      country: String(row.country || '尼日利亚 (Nigeria)').slice(0, 80),
      destinationPort: String(row.destinationPort || 'Lagos (Apapa/Tin Can)').slice(0, 80),
      categories: Array.isArray(row.categories) ? row.categories.slice(0, 10) : ['瓷砖', '卫浴'],
      status: 'unassigned',
      assignedStaffId: '',
      assignedStaffName: '',
      channelOwnerType: 'hq_ads',
      channelOwnerId: '',
      channelOwnerName: row.source === 'instagram' ? '总部 Instagram 投流' : '总部 Facebook 投流',
      referrerCustomerId: '',
      assignedAt: '',
      acceptDeadlineAt: '',
      invalidReason: '',
      notes: String(row.notes || '社媒广告表批量导入').slice(0, 950),
      createdAt: now,
    });
    imported += 1;
  }

  appendAudit(db, req.authUser, 'LEAD_IMPORT', 'lead', '', '社媒线索批量导入', `导入 ${imported} 条新线索，去重拦截 ${duplicatesRouted} 条重复老客。`);
  saveLocalDb(db);
  return res.json({ imported, duplicatesRouted });
});

app.post('/api/leads/:id/assign', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canAssignLeads')) {
    return res.status(403).json({ error: '仅老板或销售主管可分配线索。' });
  }
  const db = loadLocalDb();
  const lead = db.leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: '线索不存在。' });

  const { mode, staffId } = req.body || {};
  const activeSales = db.teamMembers.filter((m) => m.role === 'sales' && m.active);
  let chosen = null;
  if (mode === 'round_robin') {
    const counts = new Map(activeSales.map((s) => [s.id, 0]));
    db.leads.forEach((l) => {
      if (counts.has(l.assignedStaffId)) counts.set(l.assignedStaffId, counts.get(l.assignedStaffId) + 1);
    });
    activeSales.sort((a, b) => (counts.get(a.id) || 0) - (counts.get(b.id) || 0));
    chosen = activeSales[0];
  } else {
    chosen = activeSales.find((s) => s.id === staffId);
  }
  if (!chosen) return res.status(400).json({ error: '未找到可分配的在职业务员。' });

  const now = new Date().toISOString();
  lead.status = 'assigned';
  lead.assignedStaffId = chosen.id;
  lead.assignedStaffName = chosen.name;
  lead.assignedAt = now;
  lead.acceptDeadlineAt = new Date(Date.now() + Number(db.settings.leadAssignTimeoutHours || 24) * 3600000).toISOString();

  appendAudit(db, req.authUser, 'LEAD_ASSIGN', 'lead', lead.id, lead.customerName, `${mode === 'round_robin' ? '自动轮询' : '手动'}分配给「${chosen.name}」。`);
  saveLocalDb(db);
  return res.json({ ok: true, assignedStaffId: chosen.id, assignedStaffName: chosen.name });
});

app.post('/api/leads/:id/convert', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const lead = db.leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: '线索不存在。' });
  const dup = findDuplicateCustomer(lead, db.customers);
  if (dup.matched) {
    return res.status(409).json({ error: `转化拦截：客户库中已存在重复记录（${dup.matchField}匹配，原归属：${maskStaffName(dup.customer.salesOwnerName)}）。` });
  }
  const salesId = lead.assignedStaffId || req.authUser.activeStaffId;
  const salesMember = db.teamMembers.find((m) => m.id === salesId);
  const salesName = lead.assignedStaffName || salesMember?.name || req.authUser.displayName;
  let dealerLockUntil = '';
  if (lead.channelOwnerType === 'dealer' && lead.channelOwnerId) {
    const dealer = db.dealers.find((d) => d.id === lead.channelOwnerId);
    const lockDays = dealer ? Number(dealer.lockDays || db.settings.dealerLockDays || 180) : 180;
    dealerLockUntil = new Date(Date.now() + lockDays * 86400000).toISOString();
  }
  const now = new Date().toISOString();
  const newCust = {
    id: randomId('cust'),
    ownerId: LOCAL_OWNER_ID,
    customerCode: `CUST-${new Date().getFullYear()}-${String(db.customers.length + 1).padStart(3, '0')}`,
    name: lead.customerName,
    companyName: lead.companyName || '',
    whatsapp: lead.whatsapp,
    whatsappNormalized: normalizePhone(lead.whatsapp, lead.country),
    phone: lead.phone || lead.whatsapp,
    phoneNormalized: normalizePhone(lead.phone || lead.whatsapp, lead.country),
    email: lead.email || '',
    socialId: lead.socialId || '',
    country: lead.country || '尼日利亚 (Nigeria)',
    destinationPort: lead.destinationPort || 'Lagos (Apapa/Tin Can)',
    preferredCategories: lead.categories || ['瓷砖'],
    contacts: [],
    poolStatus: 'private',
    salesOwnerId: salesId,
    salesOwnerName: salesName,
    coSalesOwnerId: '',
    coSalesOwnerName: '',
    splitRatio: '100%',
    channelOwnerType: lead.channelOwnerType || 'hq_ads',
    channelOwnerId: lead.channelOwnerId || '',
    channelOwnerName: lead.channelOwnerName || '公共线索池转化',
    dealerLockUntil,
    referrerCustomerId: lead.referrerCustomerId || '',
    stage: 2,
    estimatedValueUsd: 28000,
    depositPaid: false,
    permanentProtected: false,
    lastFollowAt: now,
    firstFollowedAt: now,
    followUpWarning: false,
    droppedFromStaffId: '',
    cooldownUntil: '',
    showroomVisited: false,
    showroomVisitDate: '',
    createdAt: now,
    updatedAt: now,
  };
  db.customers.unshift(newCust);
  lead.status = 'converted';
  appendAudit(db, req.authUser, 'LEAD_CONVERT', 'customer', newCust.id, newCust.name, `线索正式转为私海客户（跟单：${salesName}）。`);
  saveLocalDb(db);
  return res.json({ customerId: newCust.id, customer: newCust });
});

app.patch('/api/leads/:id/invalid', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const lead = db.leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: '线索不存在。' });
  lead.status = 'invalid';
  lead.invalidReason = String(req.body?.invalidReason || '无效线索').slice(0, 200);
  saveLocalDb(db);
  return res.json(lead);
});

// Orders CRUD + Procurement Readiness + Shipping + Finance Payment Verify
app.post('/api/orders', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const body = req.body || {};
  const cust = db.customers.find((c) => c.id === body.customerId);
  if (!cust) return res.status(404).json({ error: '关联客户不存在。' });
  const contractAmt = Number(body.contractAmountUsd || 0);
  const depositAmt = Math.min(contractAmt, Number(body.depositAmountUsd || Math.round(contractAmt * 0.3)));
  const balanceAmt = Math.max(0, contractAmt - depositAmt);
  const now = new Date().toISOString();
  const cats = cust.preferredCategories?.length ? cust.preferredCategories : ['瓷砖', '卫浴'];
  const ord = {
    id: randomId('ord'),
    ownerId: LOCAL_OWNER_ID,
    orderNo: `ORD-${new Date().getFullYear()}-${String(db.orders.length + 840)}`,
    customerId: cust.id,
    customerName: cust.name,
    country: cust.country,
    destinationPort: cust.destinationPort,
    salesOwnerId: cust.salesOwnerId || req.authUser.activeStaffId,
    salesOwnerName: cust.salesOwnerName || req.authUser.displayName,
    coSalesOwnerId: cust.coSalesOwnerId || '',
    splitRatio: cust.splitRatio || '100%',
    channelOwnerId: cust.channelOwnerId || '',
    channelOwnerName: cust.channelOwnerName || '',
    stage: 4,
    contractAmountUsd: contractAmt,
    costAmountUsd: Number(body.costAmountUsd || Math.round(contractAmt * 0.67)),
    depositAmountUsd: depositAmt,
    depositPaid: false,
    depositPaidAt: '',
    depositVoucherNo: '',
    balanceAmountUsd: balanceAmt,
    balancePaid: false,
    balancePaidAt: '',
    balanceVoucherNo: '',
    procurementItems: cats.map((cat, idx) => ({
      id: `pi-${Date.now()}-${idx}`,
      category: cat,
      productSummary: `${cat} 展厅确认选品批次`,
      factoryName: cat === '瓷砖' ? '佛山合作陶瓷厂' : cat === '灯具' ? '中山古镇照明厂' : '潮州/顺德配套厂',
      qtyDesc: '14 CBM',
      cbm: 14,
      status: 'pending',
      arrivedAt: '',
    })),
    allGoodsArrived: false,
    containerType: body.containerType || '40HQ',
    containerNo: '',
    loadingDate: '',
    shippingLine: '',
    blNumber: '',
    etaDate: '',
    shippingStatus: 'preparing',
    createdAt: now,
    updatedAt: now,
  };
  db.orders.unshift(ord);
  saveLocalDb(db);
  return res.status(201).json(ord);
});

app.patch('/api/orders/:id/procurement', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canUpdateProcurement')) {
    return res.status(403).json({ error: '仅跟单/仓储专员或老板可更新备货齐套状态。' });
  }
  const db = loadLocalDb();
  const ord = db.orders.find((o) => o.id === req.params.id);
  if (!ord) return res.status(404).json({ error: '订单不存在。' });
  const { itemId } = req.body || {};
  const nextMap = { pending: 'producing', producing: 'arrived_warehouse', arrived_warehouse: 'pending' };
  const now = new Date().toISOString();
  ord.procurementItems = ord.procurementItems.map((it) => {
    if (it.id !== itemId) return it;
    const next = nextMap[it.status] || 'producing';
    return { ...it, status: next, arrivedAt: next === 'arrived_warehouse' ? now : '' };
  });
  const allArrived = ord.procurementItems.length > 0 && ord.procurementItems.every((i) => i.status === 'arrived_warehouse');
  ord.allGoodsArrived = allArrived;
  ord.shippingStatus = allArrived ? (ord.balancePaid ? ord.shippingStatus : 'ready_for_balance') : 'preparing';
  ord.stage = allArrived ? Math.max(ord.stage, 6) : Math.min(ord.stage, 5);
  ord.updatedAt = now;
  const cust = db.customers.find((c) => c.id === ord.customerId);
  if (cust && allArrived) {
    cust.stage = Math.max(cust.stage, 6);
    cust.updatedAt = now;
  }
  saveLocalDb(db);
  return res.json({ order: ord, allGoodsArrived: allArrived });
});

app.patch('/api/orders/:id/shipping', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canUpdateProcurement')) {
    return res.status(403).json({ error: '仅跟单/仓储专员或老板可更新订柜与海运提单信息。' });
  }
  const db = loadLocalDb();
  const ord = db.orders.find((o) => o.id === req.params.id);
  if (!ord) return res.status(404).json({ error: '订单不存在。' });
  const { containerNo, loadingDate, shippingLine, blNumber, etaDate, shippingStatus } = req.body || {};
  const now = new Date().toISOString();
  ord.containerNo = String(containerNo || '').trim();
  ord.loadingDate = loadingDate || '';
  ord.shippingLine = String(shippingLine || '').trim();
  ord.blNumber = String(blNumber || '').trim();
  ord.etaDate = etaDate || '';
  ord.shippingStatus = shippingStatus || ord.shippingStatus;
  const nextStage = ['shipped', 'arrived_port', 'completed'].includes(ord.shippingStatus) ? 8 : 7;
  ord.stage = Math.max(ord.stage, nextStage);
  ord.updatedAt = now;
  const cust = db.customers.find((c) => c.id === ord.customerId);
  if (cust && nextStage === 8) {
    cust.stage = 8;
    cust.updatedAt = now;
  }
  saveLocalDb(db);
  return res.json(ord);
});

app.post('/api/orders/:id/verify-payment', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canVerifyPayments')) {
    return res.status(403).json({ error: '仅财务人员或老板有权核销订金与尾款。' });
  }
  const db = loadLocalDb();
  const ord = db.orders.find((o) => o.id === req.params.id);
  if (!ord) return res.status(404).json({ error: '订单不存在。' });
  const { paymentType, voucherNo, amountUsd } = req.body || {};
  if (!['deposit', 'balance'].includes(paymentType) || !voucherNo) {
    return res.status(400).json({ error: '请填写完整的收款类型与水单凭证号。' });
  }
  const now = new Date().toISOString();
  const cust = db.customers.find((c) => c.id === ord.customerId);
  let auditDetail = '';

  if (paymentType === 'deposit') {
    const depAmt = Number(amountUsd || ord.depositAmountUsd);
    ord.depositPaid = true;
    ord.depositAmountUsd = depAmt;
    ord.depositPaidAt = now;
    ord.depositVoucherNo = String(voucherNo).slice(0, 80);
    ord.stage = Math.max(ord.stage || 4, 5);
    ord.updatedAt = now;
    if (cust) {
      cust.depositPaid = true;
      cust.permanentProtected = db.settings.depositPermanentProtect !== false;
      cust.followUpWarning = false;
      cust.stage = Math.max(cust.stage, 5);
      cust.updatedAt = now;
    }
    if (ord.channelOwnerId) {
      const dealer = db.dealers.find((d) => d.id === ord.channelOwnerId);
      if (dealer && !db.settlements.some((s) => s.orderId === ord.id)) {
        const calc = calculateDealerCommission(ord, dealer, db.settings);
        db.settlements.unshift({
          id: randomId('stl'),
          ownerId: LOCAL_OWNER_ID,
          dealerId: dealer.id,
          dealerName: dealer.name,
          orderId: ord.id,
          orderNo: ord.orderNo,
          customerId: ord.customerId,
          customerName: ord.customerName,
          contractAmountUsd: ord.contractAmountUsd,
          grossMarginUsd: calc.grossMarginUsd,
          commissionType: calc.commissionType,
          commissionRate: calc.commissionRate,
          commissionAmountUsd: calc.commissionAmountUsd,
          status: 'estimated_on_deposit',
          payoutVoucherNo: '',
          payoutDate: '',
          payoutNote: '',
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    auditDetail = `财务核销订金 $${depAmt.toLocaleString()}（水单：${voucherNo}），客户自动永久保护并计提经销商预计分成。`;
  } else {
    const balAmt = Number(amountUsd || ord.balanceAmountUsd);
    ord.balancePaid = true;
    ord.balanceAmountUsd = balAmt;
    ord.balancePaidAt = now;
    ord.balanceVoucherNo = String(voucherNo).slice(0, 80);
    ord.stage = Math.max(ord.stage || 6, 7);
    ord.shippingStatus = ['preparing', 'ready_for_balance'].includes(ord.shippingStatus) ? 'booked' : ord.shippingStatus;
    ord.updatedAt = now;
    if (cust) {
      cust.stage = Math.max(cust.stage, 7);
      cust.updatedAt = now;
    }
    db.settlements.forEach((s) => {
      if (s.orderId === ord.id && s.status === 'estimated_on_deposit') {
        s.status = 'payable_on_balance';
        s.updatedAt = now;
      }
    });
    auditDetail = `财务核销尾款 $${balAmt.toLocaleString()}（水单：${voucherNo}），已解锁订柜装柜并解锁经销商可结算分成。`;
  }

  appendAudit(db, req.authUser, 'PAYMENT_VERIFY', 'order', ord.id, ord.orderNo, auditDetail);
  saveLocalDb(db);
  return res.json({ ok: true, message: auditDetail });
});

app.post('/api/settlements/:id/pay', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canSettleCommission')) {
    return res.status(403).json({ error: '仅财务人员或老板有权打款结算经销商分成。' });
  }
  const db = loadLocalDb();
  const stl = db.settlements.find((s) => s.id === req.params.id);
  if (!stl) return res.status(404).json({ error: '结算单不存在。' });
  const { payoutVoucherNo, payoutNote } = req.body || {};
  const now = new Date().toISOString();
  stl.status = 'paid';
  stl.payoutVoucherNo = String(payoutVoucherNo || '').slice(0, 80);
  stl.payoutDate = now;
  stl.payoutNote = String(payoutNote || '').slice(0, 480);
  stl.updatedAt = now;
  appendAudit(db, req.authUser, 'PAYOUT_SETTLE', 'settlement', stl.id, `${stl.dealerName} · ${stl.orderNo}`, `已打款 $${stl.commissionAmountUsd}，水单号：${stl.payoutVoucherNo}`);
  saveLocalDb(db);
  return res.json({ ok: true });
});

// Dealers Create & Update
app.post('/api/dealers', requireAuth, (req, res) => {
  if (!['boss', 'manager'].includes(req.authUser.role)) {
    return res.status(403).json({ error: '仅老板或销售主管可新增合作经销商。' });
  }
  const db = loadLocalDb();
  const body = req.body || {};
  const slug = `partner-${Date.now().toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 5)}`;
  const dealer = {
    id: randomId('dealer'),
    ownerId: LOCAL_OWNER_ID,
    partnerCode: `DLR-${String(db.dealers.length + 1).padStart(3, '0')}`,
    name: String(body.name || '').trim().slice(0, 120),
    contactPerson: String(body.contactPerson || '').trim().slice(0, 80),
    whatsapp: String(body.whatsapp || '').trim().slice(0, 40),
    country: String(body.country || '尼日利亚 (Nigeria)').slice(0, 80),
    region: String(body.region || body.country || '').slice(0, 80),
    lockDays: Math.max(1, Math.round(Number(body.lockDays || 180))),
    commissionType: body.commissionType || 'revenue_pct',
    commissionRate: Number(body.commissionRate ?? 5),
    referralSlug: slug,
    status: 'active',
    createdAt: new Date().toISOString(),
  };
  db.dealers.push(dealer);
  appendAudit(db, req.authUser, 'CREATE_DEALER', 'dealer', dealer.id, dealer.name, `新增经销商（锁客 ${dealer.lockDays} 天，分成 ${dealer.commissionRate}%）。`);
  saveLocalDb(db);
  return res.status(201).json(dealer);
});

app.patch('/api/dealers/:id', requireAuth, (req, res) => {
  if (req.authUser.role !== 'boss') return res.status(403).json({ error: '仅老板可调整经销商分成规则。' });
  const db = loadLocalDb();
  const d = db.dealers.find((x) => x.id === req.params.id);
  if (!d) return res.status(404).json({ error: '经销商不存在。' });
  if (req.body?.commissionRate !== undefined) d.commissionRate = Number(req.body.commissionRate);
  if (req.body?.lockDays !== undefined) d.lockDays = Number(req.body.lockDays);
  saveLocalDb(db);
  return res.json(d);
});

// Strict RBAC CSV Export
app.get('/api/export/:type', requireAuth, (req, res) => {
  const db = loadLocalDb();
  const exportType = req.params.type;
  if (exportType === 'customers' && !checkRolePermission(req.authUser.role, 'canExportCustomers')) {
    appendAudit(db, req.authUser, 'EXPORT_DENIED', 'customer', '', '越权导出拦截', `角色「${req.authUser.role}」尝试导出客户底表已被强制拦截！`);
    saveLocalDb(db);
    return res.status(403).json({ error: '数据防泄密管控：当前角色禁止导出客户底表，仅老板拥有导出权限。' });
  }
  if (exportType === 'settlements' && !checkRolePermission(req.authUser.role, 'canExportFinance')) {
    return res.status(403).json({ error: '仅老板或财务人员可导出财务分成对账单。' });
  }

  let csv = '';
  if (exportType === 'customers') {
    const header = ['客户编号', '客户姓名', '公司名', '国家', '目的港', 'WhatsApp', '跟单业务员', '渠道归属', '阶段', '预估金额(USD)', '是否付订金'];
    const rows = db.customers.map((c) => [c.customerCode, c.name, c.companyName, c.country, c.destinationPort, c.whatsapp, c.salesOwnerName, c.channelOwnerName, c.stage, c.estimatedValueUsd, c.depositPaid ? '是' : '否']);
    csv = '\uFEFF' + [header, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  } else {
    const header = ['订单号', '经销商', '客户姓名', '合同额(USD)', '毛利(USD)', '分成模式', '分成比例(%)', '分成金额(USD)', '状态', '水单号'];
    const rows = db.settlements.map((s) => [s.orderNo, s.dealerName, s.customerName, s.contractAmountUsd, s.grossMarginUsd, s.commissionType, s.commissionRate, s.commissionAmountUsd, s.status, s.payoutVoucherNo]);
    csv = '\uFEFF' + [header, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  }

  appendAudit(db, req.authUser, 'EXPORT_DATA', exportType, '', `${exportType}.csv`, `成功导出 ${exportType} 报表并留痕。`);
  saveLocalDb(db);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="hengjiantong_${exportType}_${new Date().toISOString().slice(0, 10)}.csv"`);
  return res.send(csv);
});

// Boss Full Backup Snapshot
app.post('/api/system/backup', requireAuth, (req, res) => {
  if (!checkRolePermission(req.authUser.role, 'canBackup')) {
    return res.status(403).json({ error: '仅老板/超级管理员可执行全量数据备份。' });
  }
  const db = loadLocalDb();
  const totalDocs =
    1 +
    db.teamMembers.length +
    db.dealers.length +
    db.leads.length +
    db.customers.length +
    db.followUps.length +
    db.disputes.length +
    db.orders.length +
    db.settlements.length +
    db.auditLogs.length;

  appendAudit(db, req.authUser, 'BACKUP_EXPORT', 'system', 'manual_backup', '全量私有数据备份包', `导出本地全量加密归档包，共 ${totalDocs} 条记录。`);
  saveLocalDb(db);
  return res.json({ totalDocs, snapshot: { exportedAt: new Date().toISOString(), version: '1.0', collections: db } });
});

// Public Partner Referral Landing Page (?partner_id=slug)
app.get('/api/public/partner/:slug', (req, res) => {
  const db = loadLocalDb();
  const dealer = db.dealers.find((d) => d.referralSlug === String(req.params.slug || '').trim());
  if (!dealer) return res.status(404).json({ error: '未找到对应的授权经销商渠道，请确认链接是否正确。' });
  return res.json({
    partnerCode: dealer.partnerCode,
    dealerName: dealer.name,
    country: dealer.country,
    region: dealer.region,
    status: dealer.status,
  });
});

app.post('/api/public/partner-lead', (req, res) => {
  const db = loadLocalDb();
  const { partnerSlug, customerName, companyName, whatsapp, email, country, destinationPort, categories, notes } = req.body || {};
  if (!partnerSlug || !customerName || !whatsapp) {
    return res.status(400).json({ error: 'Please fill in your name and WhatsApp number / 请填写姓名与 WhatsApp 号码。' });
  }
  const dealer = db.dealers.find((d) => d.referralSlug === String(partnerSlug).trim());
  if (!dealer) return res.status(404).json({ error: 'Invalid partner referral code.' });

  const dup = findDuplicateCustomer({ whatsapp, email, companyName, country }, db.customers);
  if (dup.matched) {
    return res.json({
      ok: true,
      duplicate: true,
      message: 'Thank you! Our team already has your project on file and your dedicated consultant will contact you shortly on WhatsApp.',
    });
  }

  const lead = {
    id: randomId('lead'),
    ownerId: LOCAL_OWNER_ID,
    source: 'dealer_form',
    customerName: String(customerName).trim().slice(0, 120),
    companyName: String(companyName || '').trim().slice(0, 160),
    whatsapp: String(whatsapp).trim().slice(0, 40),
    whatsappNormalized: normalizePhone(whatsapp, country || dealer.country).slice(0, 32),
    phone: String(whatsapp).trim().slice(0, 40),
    email: String(email || '').trim().slice(0, 160),
    socialId: '',
    country: String(country || dealer.country).slice(0, 80),
    destinationPort: String(destinationPort || '').slice(0, 80),
    categories: Array.isArray(categories) && categories.length ? categories.slice(0, 10) : ['瓷砖', '卫浴'],
    status: 'unassigned',
    assignedStaffId: '',
    assignedStaffName: '',
    channelOwnerType: 'dealer',
    channelOwnerId: dealer.id,
    channelOwnerName: dealer.name,
    referrerCustomerId: '',
    assignedAt: '',
    acceptDeadlineAt: '',
    invalidReason: '',
    notes: String(notes || '通过经销商专属推广表单自动留资').slice(0, 950),
    createdAt: new Date().toISOString(),
  };
  db.leads.unshift(lead);
  appendAudit(db, { staffId: dealer.id, name: dealer.name, role: 'dealer' }, 'DEALER_FORM_LEAD', 'lead', lead.id, customerName, `非洲客户通过专属链接 (?partner_id=${partnerSlug}) 自主留资，自动锁定渠道归属。`);
  saveLocalDb(db);
  return res.status(201).json({
    ok: true,
    leadId: lead.id,
    message: 'Inquiry received! Your dedicated building-materials consultant will reach out via WhatsApp within 2 hours.',
  });
});

// Serve built React app
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';

if (process.env.NODE_ENV !== 'test') {
  loadLocalDb();
  app.listen(PORT, HOST, () => {
    console.log(`恒建通私有化 CRM 本地服务已启动: http://localhost:${PORT}`);
    console.log(`本地数据文件: ${path.join(__dirname, 'data', 'crm_db.json')}`);
  });
}

export { app };
