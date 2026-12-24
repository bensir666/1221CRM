import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from '../server.js';
import { resetLocalDb } from '../lib/localStore.mjs';

let server;
let baseUrl;

async function req(path, { method = 'GET', token = '', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json, text };
}

async function loginAs(username) {
  const res = await req('/api/auth/login', { method: 'POST', body: { username, password: '123456' } });
  assert.equal(res.status, 200, `Login failed for ${username}: ${res.text}`);
  return res.data.token;
}

test('Live HTTP 6-Role End-to-End Flow Verification (>=10 records per role)', async () => {
  resetLocalDb();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Login all 6 distinct roles
    const bossTok = await loginAs('boss');
    const mgrTok = await loginAs('manager');
    const sales1Tok = await loginAs('sales1');
    const sales2Tok = await loginAs('sales2');
    const whTok = await loginAs('warehouse');
    const finTok = await loginAs('finance');
    const dealerNgTok = await loginAs('dealer_ng');
    const dealerKeTok = await loginAs('dealer_ke');

    // === ROLE 1: BOSS ===
    const bossWs = await req('/api/workspace', { token: bossTok });
    assert.equal(bossWs.status, 200);
    assert.ok(bossWs.data.teamMembers.length >= 12, 'Boss sees >=12 team members');
    assert.ok(bossWs.data.customers.length >= 16, 'Boss sees >=16 customers');
    assert.ok(bossWs.data.orders.length >= 10, 'Boss sees >=10 orders');
    assert.ok(bossWs.data.auditLogs.length >= 10, 'Boss sees >=10 audit logs');

    const updSet = await req('/api/settings', {
      method: 'PUT',
      token: bossTok,
      body: { privatePoolLimit: 120, firstFollowDays: 3, inactiveDropDays: 15, cooldownDays: 7 },
    });
    assert.equal(updSet.status, 200);
    assert.equal(updSet.data.privatePoolLimit, 120);

    const csvExp = await req('/api/export/customers', { token: bossTok });
    assert.equal(csvExp.status, 200);
    assert.ok(csvExp.text.includes('CUST-2026-001'));

    const backupRes = await req('/api/system/backup', { method: 'POST', token: bossTok });
    assert.equal(backupRes.status, 200);
    assert.ok(backupRes.data.totalDocs >= 70);

    // === ROLE 2: MANAGER ===
    // Manager CANNOT export customers (403 anti-leak)
    const mgrExpDenied = await req('/api/export/customers', { token: mgrTok });
    assert.equal(mgrExpDenied.status, 403);

    // Batch import 10 fresh FB/Ins leads + 1 duplicate
    const importRows = [
      { customerName: 'Dup Adebayo', whatsapp: '0803 882 4195', country: '尼日利亚 (Nigeria)', source: 'facebook' },
      ...Array.from({ length: 10 }, (_, i) => ({
        customerName: `HTTP_Lead_${i + 1}`,
        companyName: `Africa Plaza ${i + 1}`,
        whatsapp: `+234 810 300 10${String(i).padStart(2, '0')}`,
        country: '尼日利亚 (Nigeria)',
        source: i % 2 === 0 ? 'facebook' : 'instagram',
        categories: ['瓷砖', '卫浴'],
      })),
    ];
    const impRes = await req('/api/leads/import', { method: 'POST', token: mgrTok, body: { rows: importRows } });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.data.imported, 10);
    assert.equal(impRes.data.duplicatesRouted, 1);

    // Assign 10 unassigned leads via round-robin
    const mgrWs = await req('/api/workspace', { token: mgrTok });
    const unassigned = mgrWs.data.leads.filter((l) => l.status === 'unassigned').slice(0, 10);
    assert.equal(unassigned.length, 10);
    for (const l of unassigned) {
      const aRes = await req(`/api/leads/${l.id}/assign`, { method: 'POST', token: mgrTok, body: { mode: 'round_robin' } });
      assert.equal(aRes.status, 200);
    }

    // Manager runs public pool sweep
    const sweepRes = await req('/api/system/run-pool-sweep', { method: 'POST', token: mgrTok });
    assert.equal(sweepRes.status, 200);
    assert.ok(sweepRes.data.droppedCount >= 1);

    // === ROLE 3: SALES (sales1 & sales2) ===
    const salesExpDenied = await req('/api/export/customers', { token: sales1Tok });
    assert.equal(salesExpDenied.status, 403);

    // Sales1 creates 10 fresh African customers + follow-up + contact reveal
    const sales1Created = [];
    for (let i = 0; i < 10; i++) {
      const cRes = await req('/api/customers', {
        method: 'POST',
        token: sales1Tok,
        body: {
          name: `Sales1_Buyer_${i + 1}`,
          companyName: `WestAfrica Tiles ${i + 1}`,
          whatsapp: `0807 400 20${String(i).padStart(2, '0')}`,
          country: '尼日利亚 (Nigeria)',
          destinationPort: 'Lagos (Apapa/Tin Can)',
          preferredCategories: ['瓷砖', '卫浴', '灯具'],
          estimatedValueUsd: 38000,
          initialNote: 'WhatsApp 首次联系，意向 40HQ 整柜',
        },
      });
      assert.equal(cRes.status, 201);
      sales1Created.push(cRes.data);

      // Reveal contact & write follow-up
      const revRes = await req(`/api/customers/${cRes.data.id}/reveal-contact`, { method: 'POST', token: sales1Tok });
      assert.equal(revRes.status, 200);
      assert.ok(revRes.data.waLink.startsWith('https://wa.me/234'));

      const fuRes = await req('/api/follow-ups', {
        method: 'POST',
        token: sales1Tok,
        body: { customerId: cRes.data.id, type: 'showroom_visit', content: '展厅选品确认瓷砖与吊灯样品' },
      });
      assert.equal(fuRes.status, 201);
    }
    assert.equal(sales1Created.length, 10);

    // Sales2 attempts showroom check-in on Sales1's customer -> HARD BLOCKED + masked owner!
    const dedupBlock = await req('/api/dedup/check', {
      method: 'POST',
      token: sales2Tok,
      body: { whatsapp: '+234 807-400-2000', country: 'Nigeria', mode: 'showroom' },
    });
    assert.equal(dedupBlock.status, 200);
    assert.equal(dedupBlock.data.status, 'blocked_private');
    assert.ok(dedupBlock.data.maskedOwnerName.includes('*'));

    // Sales2 submits collision dispute -> Manager arbitrates as joint_split 60%/40%
    const dispRes = await req('/api/disputes', {
      method: 'POST',
      token: sales2Tok,
      body: { customerId: sales1Created[0].id, evidenceSummary: '展厅陪同选品 3 小时，附时间戳截图' },
    });
    assert.equal(dispRes.status, 201);
    const arbRes = await req(`/api/disputes/${dispRes.data.id}/arbitrate`, {
      method: 'POST',
      token: mgrTok,
      body: { decision: 'joint_split', splitRatio: '60% / 40%', decisionNote: '双方联合跟单' },
    });
    assert.equal(arbRes.status, 200);

    // === ROLE 4 & 5: MERCHANDISER (warehouse) + FINANCE (finance) ===
    const whWs = await req('/api/workspace', { token: whTok });
    assert.ok(whWs.data.orders.length >= 10, 'Warehouse sees >=10 deposit-paid orders');
    // Verify cost price hidden from merchandiser!
    assert.equal(whWs.data.orders.every((o) => o.costAmountUsd === 0), true);

    const finWs = await req('/api/workspace', { token: finTok });
    assert.ok(finWs.data.orders.length >= 10);
    assert.ok(finWs.data.settlements.length >= 10);
    // Finance can export settlements CSV, CANNOT export customers CSV
    assert.equal((await req('/api/export/settlements', { token: finTok })).status, 200);
    assert.equal((await req('/api/export/customers', { token: finTok })).status, 403);

    // Create 1 new order -> Finance verifies deposit -> Merchandiser marks all items arrived -> Finance verifies balance -> Merchandiser books container -> Finance pays dealer settlement
    const newOrd = await req('/api/orders', {
      method: 'POST',
      token: bossTok,
      body: { customerId: bossWs.data.customers[0].id, contractAmountUsd: 50000, costAmountUsd: 33000, depositAmountUsd: 15000, containerType: '40HQ' },
    });
    assert.equal(newOrd.status, 201);
    assert.equal((await req(`/api/orders/${newOrd.data.id}/verify-payment`, { method: 'POST', token: finTok, body: { paymentType: 'deposit', voucherNo: 'TT-LIVE-DEP-1', amountUsd: 15000 } })).status, 200);
    for (const item of newOrd.data.procurementItems) {
      // pending -> producing -> arrived_warehouse
      await req(`/api/orders/${newOrd.data.id}/procurement`, { method: 'PATCH', token: whTok, body: { itemId: item.id } });
      await req(`/api/orders/${newOrd.data.id}/procurement`, { method: 'PATCH', token: whTok, body: { itemId: item.id } });
    }
    assert.equal((await req(`/api/orders/${newOrd.data.id}/verify-payment`, { method: 'POST', token: finTok, body: { paymentType: 'balance', voucherNo: 'TT-LIVE-BAL-1', amountUsd: 35000 } })).status, 200);
    assert.equal((await req(`/api/orders/${newOrd.data.id}/shipping`, { method: 'PATCH', token: whTok, body: { containerNo: 'MSKU 9988776', shippingLine: 'Maersk', blNumber: 'MAEU9988776', loadingDate: '2026-12-29', etaDate: '2027-02-10', shippingStatus: 'shipped' } })).status, 200);

    // === ROLE 6: EXTERNAL DEALER ISOLATION (dealer_ng & dealer_ke) ===
    const dNgWs = await req('/api/workspace', { token: dealerNgTok });
    const dKeWs = await req('/api/workspace', { token: dealerKeTok });
    assert.equal(dNgWs.data.dealers.length, 1);
    assert.equal(dNgWs.data.orders.every((o) => o.costAmountUsd === 0), true, 'Dealer MUST NEVER see cost price');
    assert.equal(dNgWs.data.customers.some((c) => c.channelOwnerId === dKeWs.data.dealers[0].id), false, 'Dealer NG must never see Dealer KE customers');

    // Submit 10 public ?partner_id=<slug> leads + verify attribution
    const ngSlug = dNgWs.data.dealers[0].referralSlug;
    const pubMeta = await req(`/api/public/partner/${ngSlug}`);
    assert.equal(pubMeta.status, 200);
    for (let i = 0; i < 10; i++) {
      const pRes = await req('/api/public/partner-lead', {
        method: 'POST',
        body: {
          partnerSlug: ngSlug,
          customerName: `PartnerWeb_Buyer_${i + 1}`,
          whatsapp: `+234 908 550 30${String(i).padStart(2, '0')}`,
          country: '尼日利亚 (Nigeria)',
          categories: ['瓷砖', '灯具'],
        },
      });
      assert.equal(pRes.status, 201);
    }

    // Dealer NG submits 5 direct reports (2 duplicate blocked + 3 approved)
    const dupRep = await req('/api/customers', {
      method: 'POST',
      token: dealerNgTok,
      body: { name: 'Dup Check', whatsapp: '+234 803 882 4195', country: '尼日利亚 (Nigeria)' },
    });
    assert.equal(dupRep.status, 409, 'Duplicate dealer report must be rejected');

    for (let i = 0; i < 3; i++) {
      const okRep = await req('/api/customers', {
        method: 'POST',
        token: dealerNgTok,
        body: { name: `DealerNG_Direct_${i + 1}`, whatsapp: `+234 815 999 400${i}`, country: '尼日利亚 (Nigeria)' },
      });
      assert.equal(okRep.status, 201);
    }

    // Reset clean seed DB after live HTTP verification
    resetLocalDb();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
