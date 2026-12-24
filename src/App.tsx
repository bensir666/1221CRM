import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Inbox,
  Users,
  Ship,
  Handshake,
  Settings,
  ShieldCheck,
  LogIn,
  LogOut,
  Menu,
  X,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, getStoredToken, setStoredToken } from './api';
import {
  AuditLog,
  Customer,
  Dealer,
  Dispute,
  FollowUp,
  Lead,
  Order,
  ROLE_META,
  RoleType,
  Settlement,
  SystemSettings,
  TeamMember,
  UserProfile,
} from './types';
import { WatermarkOverlay } from './components/WatermarkOverlay';
import { PublicPartnerForm } from './components/PublicPartnerForm';
import { DashboardView } from './components/DashboardView';
import { LeadsView } from './components/LeadsView';
import { CustomersView } from './components/CustomersView';
import { OrdersView } from './components/OrdersView';
import { DealersView } from './components/DealersView';
import { SettingsView } from './components/SettingsView';

type TabKey = 'dashboard' | 'leads' | 'customers' | 'orders' | 'dealers' | 'settings';

interface ToastMsg {
  id: number;
  text: string;
  type: 'info' | 'success' | 'error';
}

interface PresetAccount {
  username: string;
  role: RoleType;
  displayName: string;
  staffCode: string;
  department: string;
}

interface WorkspacePayload {
  userProfile: UserProfile;
  settings: SystemSettings;
  teamMembers: TeamMember[];
  dealers: Dealer[];
  leads: Lead[];
  customers: Customer[];
  followUps: FollowUp[];
  disputes: Dispute[];
  orders: Order[];
  settlements: Settlement[];
  auditLogs: AuditLog[];
}

export const App: React.FC = () => {
  const [partnerSlug, setPartnerSlug] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('partner_id') || '';
  });

  const [accounts, setAccounts] = useState<PresetAccount[]>([]);
  const [username, setUsername] = useState('boss');
  const [password, setPassword] = useState('123456');
  const [loggingIn, setLoggingIn] = useState(false);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const showToast = useCallback((text: string, type: 'info' | 'success' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const data = await apiRequest<WorkspacePayload>('/api/workspace');
      setUserProfile(data.userProfile);
      setSettings(data.settings);
      setTeamMembers(data.teamMembers);
      setDealers(data.dealers);
      setLeads(data.leads);
      setCustomers(data.customers);
      setFollowUps(data.followUps);
      setDisputes(data.disputes);
      setOrders(data.orders);
      setSettlements(data.settlements);
      setAuditLogs(data.auditLogs);
    } catch {
      setStoredToken('');
      setUserProfile(null);
    }
  }, []);

  useEffect(() => {
    apiRequest<{ accounts: PresetAccount[] }>('/api/auth/accounts', { requireAuth: false })
      .then((res) => setAccounts(res.accounts || []))
      .catch(() => {});

    if (getStoredToken()) {
      refreshWorkspace();
    }
  }, [refreshWorkspace]);

  const activeRole: RoleType = userProfile?.activeRole || userProfile?.role || 'boss';
  const activeStaffId = userProfile?.activeStaffId || teamMembers[0]?.id || '';
  const activeDealerId = userProfile?.activeDealerId || dealers[0]?.id || '';

  useEffect(() => {
    if (activeRole === 'dealer' && !['dealers', 'orders'].includes(activeTab)) {
      setActiveTab('dealers');
    } else if (activeRole === 'merchandiser' && !['dashboard', 'orders'].includes(activeTab)) {
      setActiveTab('orders');
    }
  }, [activeRole, activeTab]);

  const performLogin = async (u: string, p: string) => {
    setLoggingIn(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        requireAuth: false,
        body: { username: u, password: p },
      });
      setStoredToken(res.token);
      setUserProfile(res.user);
      await refreshWorkspace();
      setActiveTab(res.user.role === 'dealer' ? 'dealers' : res.user.role === 'merchandiser' ? 'orders' : 'dashboard');
      showToast(`已登录本地私有化 CRM：${res.user.displayName}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '登录失败', 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(username, password);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken('');
    setUserProfile(null);
    showToast('已安全退出当前角色账号。', 'info');
  };

  const handleSwitchRole = async (value: string) => {
    const [role, staffId, dealerId] = value.split('|');
    try {
      await apiRequest('/api/workspace/switch-role', {
        method: 'POST',
        body: { role, staffId: staffId || '', dealerId: dealerId || '' },
      });
      await refreshWorkspace();
      const meta = ROLE_META[role as RoleType];
      showToast(`已切换演练视角：${meta?.label || role}（权限与数据已实时隔离）`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '切换视角失败', 'error');
    }
  };

  const openPartnerForm = (slug: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('partner_id', slug);
    window.history.pushState({}, '', url.toString());
    setPartnerSlug(slug);
  };

  const exitPartnerForm = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('partner_id');
    window.history.pushState({}, '', url.toString());
    setPartnerSlug('');
    refreshWorkspace();
  };

  const watermarkText = useMemo(() => {
    const name = userProfile?.displayName || '恒建通员工';
    const code = userProfile?.staffCode || 'EMP-001';
    return `${name} · ${code} · ${new Date().toISOString().slice(0, 10)}`;
  }, [userProfile]);

  if (partnerSlug) {
    return <PublicPartnerForm partnerSlug={partnerSlug} onExitPublic={exitPartnerForm} />;
  }

  // Clean Local Private Login Screen with 1-Click 6-Role Login Cards
  if (!userProfile) {
    return (
      <div className="public-page" style={{ alignItems: 'flex-start', paddingTop: 44 }}>
        <div className="public-card" style={{ maxWidth: 880 }}>
          <div className="public-hero">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <span className="badge" style={{ background: 'rgba(255,255,255,0.18)', color: '#fff' }}>
                <ShieldCheck size={13} /> 公司本地主机私有化部署 · 离线可用 · 零第三方云依赖
              </span>
              <span className="mono" style={{ fontSize: 12, opacity: 0.85 }}>本地数据文件：data/crm_db.json</span>
            </div>
            <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 6 }}>
              恒建通 · 一站式建材外贸私有化 CRM 管理系统
            </h1>
            <p style={{ fontSize: 13.5, opacity: 0.88 }}>
              主攻非洲市场（瓷砖 / 卫浴 / 灯具 / 软装）· 5 维强查重防抢客 · 8 阶段备货装柜履约 · 外部经销商独立报备与透明分成
            </p>
          </div>

          <div style={{ padding: 28, display: 'grid', gridTemplateColumns: 'minmax(260px, 320px) 1fr', gap: 28 }}>
            {/* Password Login Form */}
            <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                <KeyRound size={17} color="#1d4ed8" /> 内部 / 经销商账号登录
              </h2>
              <div className="form-field">
                <label htmlFor="login-username">登录账号</label>
                <input
                  id="login-username"
                  className="input mono"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="boss / manager / sales1 / warehouse / finance / dealer_ng"
                />
              </div>
              <div className="form-field">
                <label htmlFor="login-password">登录密码（演示默认 123456）</label>
                <input
                  id="login-password"
                  className="input mono"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loggingIn} style={{ marginTop: 4 }}>
                <LogIn size={15} /> {loggingIn ? '登录中...' : '立即登录本地系统'}
              </button>
              <div className="alert alert-info" style={{ fontSize: 12 }}>
                提示：所有数据 100% 存储在您本机硬盘 <code className="mono">data/crm_db.json</code>，重启不丢失，可随时在「规则配置与安全审计」中一键重置测试数据。
              </div>
            </form>

            {/* Quick 1-Click 6-Role Test Login Grid */}
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>
                6 大核心角色一键快速登录测试（密码均为 123456）
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                {accounts.map((acc) => {
                  const meta = ROLE_META[acc.role];
                  return (
                    <button
                      key={acc.username}
                      type="button"
                      disabled={loggingIn}
                      onClick={() => performLogin(acc.username, '123456')}
                      style={{
                        textAlign: 'left',
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: '1px solid var(--border-strong)',
                        background: 'var(--surface-subtle)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        transition: 'border-color 0.15s, background 0.15s',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span className="badge badge-blue" style={{ background: `${meta.color}18`, color: meta.color }}>
                          {meta.short}
                        </span>
                        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{acc.username}</span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--ink)' }}>{acc.displayName}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{meta.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="toast-container">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.type}`}>
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode; badge?: number; alert?: boolean; roles: RoleType[] }> = [
    { key: 'dashboard', label: '老板驾驶舱', icon: <LayoutDashboard size={17} />, roles: ['boss', 'manager', 'sales', 'merchandiser', 'finance'] },
    { key: 'leads', label: '线索获取与分配', icon: <Inbox size={17} />, badge: leads.filter((l) => l.status === 'unassigned').length, roles: ['boss', 'manager', 'sales'] },
    { key: 'customers', label: '客户与防撞单核心', icon: <Users size={17} />, badge: disputes.filter((d) => d.status === 'pending').length, alert: disputes.some((d) => d.status === 'pending'), roles: ['boss', 'manager', 'sales'] },
    { key: 'orders', label: '建材订单与装柜履约', icon: <Ship size={17} />, badge: orders.filter((o) => o.allGoodsArrived && !o.balancePaid).length, alert: orders.some((o) => o.allGoodsArrived && !o.balancePaid), roles: ['boss', 'manager', 'sales', 'merchandiser', 'finance', 'dealer'] },
    { key: 'dealers', label: activeRole === 'dealer' ? '经销商独立报备与分成端' : '经销商合作与分成', icon: <Handshake size={17} />, badge: settlements.filter((s) => s.status === 'payable_on_balance').length, roles: ['boss', 'manager', 'finance', 'dealer'] },
    { key: 'settings', label: '规则配置与安全审计', icon: <Settings size={17} />, roles: ['boss', 'manager'] },
  ];

  const visibleNavItems = navItems.filter((item) => item.roles.includes(activeRole));

  const pageTitles: Record<TabKey, { title: string; subtitle: string }> = {
    dashboard: { title: '老板驾驶舱与经营报表', subtitle: '非洲一站式建材全链路漏斗、收款预警与团队/渠道业绩排行' },
    leads: { title: '多渠道线索获取与统一分配中心', subtitle: 'FB/Ins 广告批量导入 · 老客转介 · 主管手动/自动轮询派单' },
    customers: { title: '客户管理与防撞单核心', subtitle: '多维度非洲区号强查重 · 展厅来访核验 · 双归属私海 · 公海流转与主管仲裁' },
    orders: { title: '一站式建材商机与备货装柜履约', subtitle: '瓷砖/卫浴/灯具多品类齐套追踪 · 订金/尾款水单核销 · 40HQ/20GP 订柜与提单' },
    dealers: { title: '外部经销商独立隔离端与分成结算中心', subtitle: '客户报备锁客 · 受控进度透明看板 · 订金计提与尾款解锁打款 · 专属推广留资链接' },
    settings: { title: '系统规则配置、RBAC 组织与安全防泄密审计', subtitle: '公海回收/锁客分成后台可配 · 离职一键交接 · 暗水印 · 不可篡改审计日志与本地备份' },
  };

  const currentRoleSelectValue = `${activeRole}|${activeStaffId}|${activeDealerId}`;

  return (
    <div className="app-shell">
      <WatermarkOverlay enabled={settings ? settings.watermarkEnabled : true} label={watermarkText} />

      <aside className={`sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">恒</div>
          <div className="brand-text">
            <h1>恒建通建材 CRM</h1>
            <span>本地私有化管理系统</span>
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: '#fff' }}
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="nav-section">
          <div className="nav-group-label">一期六大核心业务模块</div>
          {visibleNavItems.map((item) => (
            <button
              key={item.key}
              type="button"
              id={`nav-${item.key}`}
              className={`nav-item ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(item.key);
                setMobileNavOpen(false);
              }}
            >
              <span className="nav-item-left">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className={`nav-badge ${item.alert ? 'alert' : ''}`}>{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="security-pill">
            <ShieldCheck size={16} />
            <div>
              <div style={{ color: '#e2e8f0', fontWeight: 600 }}>本地私有库 · 防泄密运行中</div>
              <div>号码脱敏 · 暗水印 · 审计留痕</div>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="mobile-menu-btn" onClick={() => setMobileNavOpen(true)}>
              <Menu size={18} />
            </button>
            <div className="page-title-block">
              <h2>{pageTitles[activeTab].title}</h2>
              <p>{pageTitles[activeTab].subtitle}</p>
            </div>
          </div>

          <div className="topbar-right">
            {userProfile.isWorkspaceAdmin && (
              <div className="role-switcher" title="老板演示快捷切换 6 类角色视图">
                <label htmlFor="role-preview-select">切换角色视角:</label>
                <select
                  id="role-preview-select"
                  value={currentRoleSelectValue}
                  onChange={(e) => handleSwitchRole(e.target.value)}
                >
                  <option value={`boss|${teamMembers.find((m) => m.role === 'boss')?.id || ''}|`}>
                    老板 / 超级管理员（全权）
                  </option>
                  <option value={`manager|${teamMembers.find((m) => m.role === 'manager')?.id || ''}|`}>
                    销售主管（林志强 · 仲裁/派单）
                  </option>
                  {teamMembers
                    .filter((m) => m.role === 'sales' && m.active)
                    .slice(0, 3)
                    .map((s) => (
                      <option key={s.id} value={`sales|${s.id}|`}>
                        内部业务员（{s.name} · 仅个人私海）
                      </option>
                    ))}
                  <option value={`merchandiser|${teamMembers.find((m) => m.role === 'merchandiser')?.id || ''}|`}>
                    跟单 / 仓储专员（备货/装柜）
                  </option>
                  <option value={`finance|${teamMembers.find((m) => m.role === 'finance')?.id || ''}|`}>
                    财务人员（收款核销/分成打款）
                  </option>
                  {dealers.map((d) => (
                    <option key={d.id} value={`dealer||${d.id}`}>
                      外部经销商隔离端（{d.partnerCode} · {d.country.split(' ')[0]}）
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button type="button" className="btn btn-ghost btn-sm" onClick={refreshWorkspace} title="刷新数据">
              <RefreshCw size={14} />
            </button>
            <span className="badge badge-blue">{ROLE_META[activeRole].short}</span>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{userProfile.displayName}</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
              <LogOut size={13} /> 切换账号
            </button>
          </div>
        </header>

        <main className="content-body">
          {activeTab === 'dashboard' && (
            <DashboardView
              role={activeRole}
              customers={customers}
              leads={leads}
              orders={orders}
              settlements={settlements}
              disputes={disputes}
              teamMembers={teamMembers}
              dealers={dealers}
              onNavigate={(tab) => setActiveTab(tab as TabKey)}
            />
          )}

          {activeTab === 'leads' && (
            <LeadsView
              role={activeRole}
              activeStaffId={activeStaffId}
              leads={leads}
              teamMembers={teamMembers}
              maskPhones={settings?.maskPhoneNumbers !== false}
              onRefresh={refreshWorkspace}
              onToast={showToast}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              role={activeRole}
              activeStaffId={activeStaffId}
              activeDealerId={activeDealerId}
              customers={customers}
              followUps={followUps}
              disputes={disputes}
              teamMembers={teamMembers}
              dealers={dealers}
              settings={settings}
              onRefresh={refreshWorkspace}
              onToast={showToast}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              role={activeRole}
              activeStaffId={activeStaffId}
              activeDealerId={activeDealerId}
              orders={orders}
              customers={customers}
              onRefresh={refreshWorkspace}
              onToast={showToast}
            />
          )}

          {activeTab === 'dealers' && (
            <DealersView
              role={activeRole}
              activeDealerId={activeDealerId}
              dealers={dealers}
              customers={customers}
              orders={orders}
              settlements={settlements}
              onOpenPublicForm={openPartnerForm}
              onRefresh={refreshWorkspace}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              role={activeRole}
              settings={settings}
              teamMembers={teamMembers}
              customers={customers}
              auditLogs={auditLogs}
              onRefresh={refreshWorkspace}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
