import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { app } from '../server.js';
import { resetLocalDb } from '../lib/localStore.mjs';

const OUT_DIR = path.resolve(process.cwd(), 'docs', 'screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCdp(port, retries = 30) {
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

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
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
    return res?.result?.value;
  }

  async screenshot(filename) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(fullPath, Buffer.from(res.data, 'base64'));
    console.log(`Captured ${filename}`);
    return fullPath;
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  resetLocalDb();
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Recording server running at ${baseUrl}`);

  const cdpPort = 9229;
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

  try {
    const wsUrl = await waitForCdp(cdpPort);
    const cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const navigate = async (url) => {
      await cdp.send('Page.navigate', { url });
      await sleep(1200);
    };

    const clickByText = async (selector, textPart) => {
      await cdp.evalJs(`(() => {
        const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
        const target = els.find((e) => (e.textContent || '').includes(${JSON.stringify(textPart)}));
        if (target) target.click();
        return Boolean(target);
      })()`);
      await sleep(900);
    };

    // 1. Login Page (6 roles)
    await navigate(baseUrl);
    await cdp.screenshot('01_login_6roles.png');

    // 2. Boss Login -> Dashboard
    await clickByText('button', '陈总（老板');
    await sleep(600);
    await cdp.screenshot('02_boss_dashboard.png');

    // 3. Leads Center (Manager/Boss view)
    await clickByText('#nav-leads', '线索');
    await cdp.screenshot('03_manager_leads.png');

    // 4. Customers Anti-Collision Core
    await clickByText('#nav-customers', '客户');
    await cdp.screenshot('04_sales_customers_dedup.png');

    // 5. Showroom Dedup Check-In Tab + Live Collision Trigger
    await clickByText('.tab-btn', '展厅来访强查重核验');
    await cdp.evalJs(`(() => {
      const inp = document.querySelector('input[placeholder*="WhatsApp"]');
      if (inp) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        nativeSetter.call(inp, '0803 882 4195');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await sleep(300);
    await clickByText('button', '立即全库查重');
    await sleep(600);
    await cdp.screenshot('05_showroom_dedup_block.png');

    // 6. Manager Collision Arbitration Tab
    await clickByText('.tab-btn', '撞单申诉与主管仲裁');
    await cdp.screenshot('06_manager_disputes.png');

    // 7. Merchandiser / Warehouse Orders & Container Fulfillment
    await clickByText('#nav-orders', '建材订单');
    await cdp.screenshot('07_warehouse_orders.png');

    // 8. Dealers & Finance Settlements Center (HQ view)
    await clickByText('#nav-dealers', '经销商');
    await clickByText('.tab-btn', '分成结算台账');
    await cdp.screenshot('08_finance_settlements.png');

    // 9. Settings, Configurable Rules & Security Audit Logs
    await clickByText('#nav-settings', '规则配置');
    await cdp.screenshot('09_boss_rules_config.png');
    await clickByText('.tab-btn', '安全审计日志');
    await cdp.screenshot('10_security_audit_logs.png');

    // 10. Logout -> Login as External Dealer (Strict Isolated Portal)
    await clickByText('button', '切换账号');
    await sleep(500);
    await clickByText('button', '拉各斯盛世建材推广中心');
    await sleep(800);
    await cdp.screenshot('11_dealer_isolated_portal.png');

    // 11. Public Partner Referral Form (?partner_id=...)
    await clickByText('button', '预览客户填表页');
    await sleep(800);
    await cdp.screenshot('12_public_partner_form.png');

    cdp.close();

    // Generate HD MP4 Walkthrough Video with ffmpeg if available
    try {
      execSync('which ffmpeg', { stdio: 'ignore' });
      const slides = [
        '01_login_6roles.png',
        '02_boss_dashboard.png',
        '03_manager_leads.png',
        '04_sales_customers_dedup.png',
        '05_showroom_dedup_block.png',
        '06_manager_disputes.png',
        '07_warehouse_orders.png',
        '08_finance_settlements.png',
        '09_boss_rules_config.png',
        '10_security_audit_logs.png',
        '11_dealer_isolated_portal.png',
        '12_public_partner_form.png',
      ];
      const concatPath = path.join(OUT_DIR, 'frames.txt');
      const lines = slides.map((s) => `file '${path.join(OUT_DIR, s)}'\nduration 4`).join('\n') + `\nfile '${path.join(OUT_DIR, slides[slides.length - 1])}'\n`;
      fs.writeFileSync(concatPath, lines, 'utf8');

      const outVideo = path.resolve(process.cwd(), 'docs', '恒建通CRM全角色操作演示视频.mp4');
      execSync(
        `ffmpeg -y -f concat -safe 0 -i "${concatPath}" -vf "scale=1440:900:force_original_aspect_ratio=decrease,pad=1440:900:(ow-iw)/2:(oh-ih)/2,fps=25,format=yuv420p" -c:v libx264 -preset fast -crf 22 -movflags +faststart "${outVideo}"`,
        { stdio: 'pipe' }
      );
      fs.unlinkSync(concatPath);
      console.log(`Generated HD walkthrough video: ${outVideo}`);
    } catch (vidErr) {
      console.warn('Video encoding skipped or failed:', vidErr?.message || vidErr);
    }
  } finally {
    chrome.kill('SIGKILL');
    await new Promise((r) => server.close(r));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
