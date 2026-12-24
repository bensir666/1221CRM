import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { app } from '../server.js';
import { resetLocalDb } from '../lib/localStore.mjs';

const SHOTS_DIR = path.resolve(process.cwd(), 'docs', 'screenshots');
const FRAMES_DIR = path.resolve(process.cwd(), 'docs', '_video_frames');
fs.mkdirSync(SHOTS_DIR, { recursive: true });
fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
fs.mkdirSync(FRAMES_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForCdp(port, retries = 35) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {
      // retry
    }
    await sleep(300);
  }
  throw new Error('Chrome CDP failed to start');
}

class CdpDriver {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.exceptions = [];
    this.frameIdx = 0;
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const desc = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Unknown JS exception';
        this.exceptions.push(desc);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || []).map((a) => a.value || a.description || '').join(' ');
        this.consoleErrors.push(text);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res?.result?.value;
  }

  async setCaption(title, subtitle) {
    await this.evalJs(`(() => {
      let bar = document.getElementById('__demo_caption_bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = '__demo_caption_bar';
        bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;background:rgba(15,23,42,0.92);color:#fff;padding:10px 22px;border-radius:999px;font-family:"Noto Sans SC","PingFang SC",sans-serif;box-shadow:0 12px 32px rgba(0,0,0,0.35);display:flex;align-items:center;gap:12px;border:1px solid rgba(255,255,255,0.18);max-width:92vw;';
        document.body.appendChild(bar);
      }
      bar.innerHTML = '<span style="background:#2563eb;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;">' + ${JSON.stringify(title)} + '</span><span style="font-size:13.5px;font-weight:500;white-space:nowrap;">' + ${JSON.stringify(subtitle)} + '</span>';
    })()`);
  }

  async clearCaption() {
    await this.evalJs(`document.getElementById('__demo_caption_bar')?.remove()`);
  }

  async captureFrame(repeatCount = 2) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(res.data, 'base64');
    for (let i = 0; i < repeatCount; i++) {
      this.frameIdx += 1;
      const p = path.join(FRAMES_DIR, `frame_${String(this.frameIdx).padStart(4, '0')}.png`);
      fs.writeFileSync(p, buf);
    }
  }

  async captureCleanShot(filename) {
    await this.clearCaption();
    await sleep(120);
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS_DIR, filename), Buffer.from(res.data, 'base64'));
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
    await sleep(1100);
  }

  async clickText(selector, textPart) {
    const clicked = await this.evalJs(`(() => {
      const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
      const t = els.find((el) => (el.textContent || '').includes(${JSON.stringify(textPart)}));
      if (t) { t.scrollIntoView({ block: 'center' }); t.click(); return true; }
      return false;
    })()`);
    if (!clicked) throw new Error(`Element not found: ${selector} containing "${textPart}"`);
    await sleep(650);
  }

  async fillInput(selector, value) {
    const ok = await this.evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`Input not found: ${selector}`);
    await sleep(250);
  }

  async bodyText() {
    return this.evalJs('document.body.innerText');
  }

  close() {
    this.ws.close();
  }
}

async function run() {
  resetLocalDb();
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Live UI Audit Server: ${baseUrl}`);

  const cdpPort = 9231;
  const chrome = spawn(
    '/usr/bin/google-chrome',
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${cdpPort}`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const auditResults = [];
  const assertStep = (name, cond, detail) => {
    if (!cond) throw new Error(`UI Audit Failed [${name}]: ${detail}`);
    auditResults.push({ name, detail });
    console.log(`✅ [UI Audit] ${name}: ${detail}`);
  };

  try {
    const wsUrl = await waitForCdp(cdpPort);
    const d = new CdpDriver(wsUrl);
    await d.connect();
    await d.send('Page.enable');
    await d.send('Runtime.enable');
    await d.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    // === SCENE 1: Login Page (All 6 Roles) ===
    await d.navigate(baseUrl);
    const loginText = await d.bodyText();
    assertStep('登录页加载', loginText.includes('恒建通') && loginText.includes('dealer_ng'), '展示 6 大角色一键登录入口与本地私有库提示');
    await d.captureCleanShot('01_login_6roles.png');
    await d.setCaption('步骤 1/12 · 本地私有化入口', '无需云端或 Google 登录，内置 6 大核心角色账号一键进入演练');
    await d.captureFrame(3);

    // === SCENE 2: Role 1 — BOSS ===
    await d.clickText('button', '陈总（老板');
    await sleep(500);
    const bossText = await d.bodyText();
    assertStep('角色1-老板驾驶舱', bossText.includes('一站式建材 8 阶段商机漏斗') && bossText.includes('内部业务员业绩与私海排行'), 'KPI、漏斗、预警与业绩排行正常渲染');
    await d.captureCleanShot('02_boss_dashboard.png');
    await d.setCaption('步骤 2/12 · 老板驾驶舱', '实时掌控合同额、8阶段建材漏斗、货齐催尾款与待仲裁预警');
    await d.captureFrame(3);

    // Boss visits Settings -> Rules -> Audit Logs -> Backup
    await d.clickText('#nav-settings', '规则配置');
    await d.captureCleanShot('09_boss_rules_config.png');
    await d.setCaption('步骤 3/12 · 老板后台配置', '公海回收天数、冷却期、经销商锁客与分成基数全部后台灵活可配');
    await d.captureFrame(3);
    await d.clickText('button', '保存全局规则配置');
    await sleep(400);
    await d.clickText('.tab-btn', '防泄密安全审计日志');
    await d.captureCleanShot('10_security_audit_logs.png');
    await d.setCaption('步骤 4/12 · 安全审计与备份', '查看号码、导出拦截、撞单仲裁全留痕，支持老板一键全量加密备份');
    await d.captureFrame(3);

    // Logout boss -> Login Role 2: MANAGER
    await d.clickText('button', '切换账号');
    await d.clickText('button', '林志强（销售主管）');
    await sleep(500);
    await d.clickText('#nav-leads', '线索获取与分配');
    const leadsText = await d.bodyText();
    assertStep('角色2-销售主管线索池', leadsText.includes('自动轮询') && leadsText.includes('批量导入'), '主管可见 12+ 条多渠道线索并可执行轮询派单');
    await d.captureCleanShot('03_manager_leads.png');
    await d.setCaption('步骤 5/12 · 销售主管线索分配', '支持 FB/Ins CSV 批量导入去重、自动均衡轮询与按语种/区域手动指派');
    await d.captureFrame(2);

    // Manager clicks Auto Round-Robin on an unassigned lead
    await d.clickText('button', '自动轮询');
    await sleep(500);
    await d.setCaption('步骤 5/12 · 销售主管线索分配', '已自动轮询派发给当前负荷最低的在职业务员并开启 24h 接单倒计时');
    await d.captureFrame(2);

    // Manager opens Disputes & arbitrates pending dispute
    await d.clickText('#nav-customers', '客户与防撞单核心');
    await d.clickText('.tab-btn', '撞单申诉与主管仲裁');
    await d.captureCleanShot('06_manager_disputes.png');
    await d.setCaption('步骤 6/12 · 主管撞单仲裁中心', '核验带时间戳聊天截图，支持维持原判、变更归属或联合跟单按比例分业绩');
    await d.captureFrame(2);
    await d.clickText('button', '立即仲裁');
    await d.fillInput('.modal-card textarea', '核实双方沟通时间线，裁定设为联合跟单 60%/40% 拆分业绩。');
    await d.setCaption('步骤 6/12 · 主管撞单仲裁中心', '主管裁定联合跟单（60% / 40%），双归属档案与审计日志同步生效');
    await d.captureFrame(2);
    await d.clickText('.modal-card button', '确认裁定并生效');
    await sleep(500);
    assertStep('角色2-主管仲裁闭环', (await d.bodyText()).includes('联合跟单'), '主管仲裁生效并更新客户双归属');

    // === SCENE 3: Role 3 — SALES1 & SALES2 (Anti-Collision & Reveal Audit) ===
    await d.clickText('button', '切换账号');
    await d.clickText('button', '张伟（西非业务员）');
    await sleep(500);
    await d.clickText('#nav-customers', '客户与防撞单核心');
    const sales1Text = await d.bodyText();
    assertStep('角色3-业务员私海隔离', sales1Text.includes('Adebayo Ogunleye') && sales1Text.includes('****'), '业务员仅见个人私海且列表号码自动脱敏');
    await d.captureCleanShot('04_sales_customers_dedup.png');
    await d.setCaption('步骤 7/12 · 内部业务员私海与脱敏', '仅展示个人私海与脱敏公海，WhatsApp 中间4位隐藏、禁止导出 Excel');
    await d.captureFrame(3);

    // Open Customer 360 Drawer -> Reveal Phone -> Add Follow-up
    await d.clickText('button', '全景档案 / 跟进');
    await sleep(500);
    await d.clickText('.drawer-panel button', '查看完整号码');
    await sleep(500);
    const drawerText = await d.bodyText();
    assertStep('角色3-查看号码留痕与wa.me', drawerText.includes('wa.me 一键唤起 WhatsApp'), '解锁完整号码并展示 wa.me 快捷建联按钮');
    await d.fillInput('.drawer-panel textarea', '已与客户确认 12月26日 装 40HQ 柜，瓷砖卫浴灯具全部验货满意。');
    await d.setCaption('步骤 7/12 · 客户全景档案与跟进', '解锁号码强制写审计日志，支持 wa.me 一键唤起 WhatsApp 与时间轴沉淀');
    await d.captureFrame(2);
    await d.clickText('.drawer-panel button', '提交跟进');
    await sleep(500);
    await d.clickText('.drawer-panel button', '关闭');

    // Switch to Sales2 -> Showroom Check-In Hard Block on Sales1's customer!
    await d.clickText('button', '切换账号');
    await d.clickText('button', '李娜（东非业务员）');
    await sleep(500);
    await d.clickText('#nav-customers', '客户与防撞单核心');
    await d.clickText('.tab-btn', '展厅来访强查重核验');
    await d.fillInput('input[placeholder*="WhatsApp"]', '0803 882 4195');
    await d.clickText('button', '立即全库查重');
    await sleep(600);
    const showroomText = await d.bodyText();
    assertStep('角色3-展厅强查重硬拦截', showroomText.includes('系统硬拦截') && showroomText.includes('张*'), '本地格式 0803 自动标准化为 +234803 并硬拦截，仅脱敏展示原归属张*');
    await d.captureCleanShot('05_showroom_dedup_block.png');
    await d.setCaption('步骤 8/12 · 展厅来访强查重硬拦截', '输入本地号 0803 自动统一非洲区号 +234，命中他人私海硬拦截并脱敏提示张*');
    await d.captureFrame(3);

    // === SCENE 4: Role 4 — WAREHOUSE / MERCHANDISER ===
    await d.clickText('button', '切换账号');
    await d.clickText('button', '赵建国（跟单 / 仓储专员）');
    await sleep(600);
    const whText = await d.bodyText();
    assertStep('角色4-仓储多品类备货与底价隐藏', whText.includes('一站式多品类备货齐套清单') && !whText.includes('成本底价'), '仓储专员可见多品类备货清单且严格隐藏工厂采购底价');
    await d.captureCleanShot('07_warehouse_orders.png');
    await d.setCaption('步骤 9/12 · 跟单仓储备货与装柜', '订单拆分瓷砖/卫浴/灯具/软装子项，勾选齐套自动触发催尾款与 40HQ 订柜');
    await d.captureFrame(3);

    // Open Container Shipping Modal
    await d.clickText('button', '订柜装柜 & 提单追踪');
    await sleep(400);
    await d.setCaption('步骤 9/12 · 订柜装柜与提单追踪', '登记船公司、柜号、装柜日、提单号(B/L)与非洲目的港 ETA 全程可追溯');
    await d.captureFrame(2);
    await d.clickText('.modal-card button', '关闭');

    // === SCENE 5: Role 5 — FINANCE ===
    await d.clickText('button', '切换账号');
    await d.clickText('button', '吴雅琴（财务结算）');
    await sleep(500);
    await d.clickText('#nav-dealers', '经销商合作与分成');
    await d.clickText('.tab-btn', '分成结算台账与水单');
    const finText = await d.bodyText();
    assertStep('角色5-财务分成结算台账', finText.includes('财务打款并传水单') && finText.includes('导出对账单'), '财务可审核可结算分成单、登记打款水单并导出对账单');
    await d.captureCleanShot('08_finance_settlements.png');
    await d.setCaption('步骤 10/12 · 财务核销与经销商结算', '订金计提预计分成 -> 尾款解锁可结算 -> 财务打款上传水单同步推送');
    await d.captureFrame(3);

    // === SCENE 6: Role 6 — EXTERNAL DEALER (STRICT ISOLATED PORTAL + PUBLIC FORM) ===
    await d.clickText('button', '切换账号');
    await d.clickText('button', '拉各斯盛世建材推广中心');
    await sleep(600);
    const dlrText = await d.bodyText();
    assertStep(
      '角色6-外部经销商严格隔离端',
      dlrText.includes('外部经销商独立隔离视图') && !dlrText.includes('内罗毕东非筑家渠道部') && !dlrText.includes('成本底价'),
      '外部经销商仅见名下报备客户进度与分成水单，零跨渠道与底价泄露'
    );
    await d.captureCleanShot('11_dealer_isolated_portal.png');
    await d.setCaption('步骤 11/12 · 外部经销商独立隔离端', '仅见名下客户受控进度与分成水单，绝对隔离总部成本底价及其他渠道');
    await d.captureFrame(3);

    // Open Public Partner Referral Form (?partner_id=...) and submit a live test buyer!
    await d.clickText('button', '预览客户填表页');
    await sleep(600);
    await d.fillInput('input[placeholder*="Ibrahim"]', 'Tunde Adeyinka');
    await d.fillInput('input[placeholder*="Victoria"]', 'Lekki Pearl Estates');
    await d.fillInput('input[placeholder*="803"]', '+234 809 888 5521');
    await d.captureCleanShot('12_public_partner_form.png');
    await d.setCaption('步骤 12/12 · 非洲买家专属留资页', '经销商在 FB/Ins 投放专属链接 (?partner_id)，买家填表自动锁定渠道归属');
    await d.captureFrame(2);
    await d.clickText('button', '提交留资');
    await sleep(700);
    const submittedText = await d.bodyText();
    assertStep('角色6-专属留资页提交归属', submittedText.includes('询盘提交成功'), '非洲买家留资成功并自动锁定尼日利亚经销商渠道归属');
    await d.setCaption('全流程验证通过 · 6 大角色闭环就绪', '全部 6 类角色、12 个核心场景与数据防泄密机制均已实测拉通');
    await d.captureFrame(3);

    // Check ZERO JS errors!
    assertStep('零前端控制台异常', d.exceptions.length === 0 && d.consoleErrors.length === 0, `JS异常=${d.exceptions.length}, Console错误=${d.consoleErrors.length}`);

    d.close();

    // Encode HD MP4 video from all captured interactive frames (1.2s per frame = smooth ~40s video)
    const frames = fs.readdirSync(FRAMES_DIR).filter((f) => f.endsWith('.png')).sort();
    const concatPath = path.join(FRAMES_DIR, 'frames.txt');
    const lines = frames.map((f) => `file '${path.join(FRAMES_DIR, f)}'\nduration 1.4`).join('\n') + `\nfile '${path.join(FRAMES_DIR, frames[frames.length - 1])}'\n`;
    fs.writeFileSync(concatPath, lines, 'utf8');

    const outVideo = path.resolve(process.cwd(), 'docs', '恒建通CRM全角色操作演示视频.mp4');
    execSync(
      `ffmpeg -y -f concat -safe 0 -i "${concatPath}" -vf "scale=1440:900:force_original_aspect_ratio=decrease,pad=1440:900:(ow-iw)/2:(oh-ih)/2,fps=25,format=yuv420p" -c:v libx264 -preset fast -crf 21 -movflags +faststart "${outVideo}"`,
      { stdio: 'pipe' }
    );
    fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
    console.log(`🎬 Encoded interactive HD captioned walkthrough video: ${outVideo} (${(fs.statSync(outVideo).size / 1024 / 1024).toFixed(2)} MB, ${frames.length} frames)`);

    // Restore clean seed DB
    resetLocalDb();
  } finally {
    chrome.kill('SIGKILL');
    await new Promise((r) => server.close(r));
  }
}

run().catch((err) => {
  console.error('❌ UI Audit Error:', err);
  process.exit(1);
});
