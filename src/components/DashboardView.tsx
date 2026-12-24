import React from 'react';
import {
  TrendingUp,
  AlertTriangle,
  Ship,
  DollarSign,
  Users,
  Award,
  ShieldAlert,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { Customer, Dealer, Dispute, Lead, Order, PIPELINE_STAGES, RoleType, Settlement, TeamMember } from '../types';
import { formatUsd } from '../utils/format';

interface Props {
  role: RoleType;
  customers: Customer[];
  leads: Lead[];
  orders: Order[];
  settlements: Settlement[];
  disputes: Dispute[];
  teamMembers: TeamMember[];
  dealers: Dealer[];
  onNavigate: (tab: string) => void;
}

export const DashboardView: React.FC<Props> = ({
  role,
  customers,
  leads,
  orders,
  settlements,
  disputes,
  teamMembers,
  dealers,
  onNavigate,
}) => {
  const totalContract = orders.reduce((s, o) => s + Number(o.contractAmountUsd || 0), 0);
  const totalDeposit = orders.filter((o) => o.depositPaid).reduce((s, o) => s + Number(o.depositAmountUsd || 0), 0);
  const totalBalancePaid = orders.filter((o) => o.balancePaid).reduce((s, o) => s + Number(o.balanceAmountUsd || 0), 0);
  const readyForBalanceOrders = orders.filter((o) => o.allGoodsArrived && !o.balancePaid);
  const pendingLoadingOrders = orders.filter((o) => o.balancePaid && ['booked', 'preparing', 'ready_for_balance'].includes(o.shippingStatus));
  const warningCustomers = customers.filter((c) => c.poolStatus === 'private' && c.followUpWarning);
  const pendingDisputes = disputes.filter((d) => d.status === 'pending');
  const unassignedLeads = leads.filter((l) => l.status === 'unassigned');

  const maxStageCount = Math.max(
    1,
    ...PIPELINE_STAGES.map((st) => customers.filter((c) => c.stage === st.stage).length)
  );

  // Sales leaderboard
  const salesRoster = teamMembers.filter((m) => m.role === 'sales');
  const salesRanking = salesRoster
    .map((m) => {
      const owned = customers.filter((c) => c.salesOwnerId === m.id && c.poolStatus === 'private');
      const deals = orders.filter((o) => o.salesOwnerId === m.id);
      const rev = deals.reduce((sum, o) => sum + Number(o.contractAmountUsd || 0), 0);
      return {
        id: m.id,
        name: m.name,
        region: m.regionFocus,
        privateCount: owned.length,
        dealCount: deals.length,
        revenue: rev,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.privateCount - a.privateCount);

  // Channel ROI comparison
  const channelStats = [
    {
      name: '总部 Facebook / Instagram 投流',
      customers: customers.filter((c) => c.channelOwnerType === 'hq_ads').length,
      leads: leads.filter((l) => l.source === 'facebook' || l.source === 'instagram').length,
      revenue: orders
        .filter((o) => !o.channelOwnerId)
        .reduce((s, o) => s + Number(o.contractAmountUsd || 0), 0),
    },
    {
      name: '老客户转介',
      customers: customers.filter((c) => c.channelOwnerType === 'referral').length,
      leads: leads.filter((l) => l.source === 'referral').length,
      revenue: customers
        .filter((c) => c.channelOwnerType === 'referral')
        .reduce((s, c) => s + Number(c.estimatedValueUsd || 0), 0),
    },
    ...dealers.map((d) => ({
      name: d.name,
      customers: customers.filter((c) => c.channelOwnerId === d.id).length,
      leads: leads.filter((l) => l.channelOwnerId === d.id).length,
      revenue: orders
        .filter((o) => o.channelOwnerId === d.id)
        .reduce((s, o) => s + Number(o.contractAmountUsd || 0), 0),
    })),
  ];

  // Dealer settlement summary
  const dealerSettlementRows = dealers.map((d) => {
    const items = settlements.filter((s) => s.dealerId === d.id);
    const totalSales = items.reduce((sum, s) => sum + Number(s.contractAmountUsd || 0), 0);
    const paid = items.filter((s) => s.status === 'paid').reduce((sum, s) => sum + Number(s.commissionAmountUsd || 0), 0);
    const payable = items.filter((s) => s.status === 'payable_on_balance').reduce((sum, s) => sum + Number(s.commissionAmountUsd || 0), 0);
    const estimated = items.filter((s) => s.status === 'estimated_on_deposit').reduce((sum, s) => sum + Number(s.commissionAmountUsd || 0), 0);
    return { dealer: d, totalSales, paid, payable, estimated };
  });

  return (
    <div>
      {/* Executive KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>累计合同额 / 实收货款</span>
            <DollarSign size={17} color="#059669" />
          </div>
          <div className="kpi-value tabular">{formatUsd(totalContract)}</div>
          <div className="kpi-sub tabular">
            已收订金 {formatUsd(totalDeposit)} · 已收尾款 {formatUsd(totalBalancePaid)}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>在库客户 / 永久保护</span>
            <Users size={17} color="#1d4ed8" />
          </div>
          <div className="kpi-value tabular">
            {customers.filter((c) => c.poolStatus === 'private').length}{' '}
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-muted)' }}>
              私海 / {customers.filter((c) => c.poolStatus === 'public').length} 公海
            </span>
          </div>
          <div className="kpi-sub">
            已付订金永久保护 {customers.filter((c) => c.permanentProtected).length} 家 · 待分配线索 {unassignedLeads.length} 条
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>货齐催尾款 / 待装柜预警</span>
            <Ship size={17} color="#c2410c" />
          </div>
          <div className="kpi-value tabular" style={{ color: readyForBalanceOrders.length > 0 ? '#c2410c' : 'var(--ink)' }}>
            {readyForBalanceOrders.length} 单货齐
          </div>
          <div className="kpi-sub">
            待订柜/装柜 {pendingLoadingOrders.length} 柜 · 备货中 {orders.filter((o) => !o.allGoodsArrived).length} 单
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>防撞单仲裁 / 掉公海预警</span>
            <ShieldAlert size={17} color="#dc2626" />
          </div>
          <div className="kpi-value tabular" style={{ color: pendingDisputes.length > 0 ? '#dc2626' : 'var(--ink)' }}>
            {pendingDisputes.length} 件待仲裁
          </div>
          <div className="kpi-sub">
            即将超期掉公海客户 {warningCustomers.length} 家
          </div>
        </div>
      </div>

      {/* Urgent Action Banners */}
      {(readyForBalanceOrders.length > 0 || pendingDisputes.length > 0 || warningCustomers.length > 0) && (
        <div className="grid-3" style={{ marginBottom: 20 }}>
          <div className="alert alert-warning" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>货齐待催尾款预警 ({readyForBalanceOrders.length})</strong>
              <div style={{ fontSize: 12, marginTop: 2 }}>
                {readyForBalanceOrders.length
                  ? `${readyForBalanceOrders[0].orderNo} (${readyForBalanceOrders[0].customerName}) 多品类已齐套，待付尾款 ${formatUsd(readyForBalanceOrders[0].balanceAmountUsd)}`
                  : '当前无积压尾款订单'}
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => onNavigate('orders')}>
              处理 <ArrowRight size={12} />
            </button>
          </div>

          <div className="alert alert-danger" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>撞单申诉待主管仲裁 ({pendingDisputes.length})</strong>
              <div style={{ fontSize: 12, marginTop: 2 }}>
                {pendingDisputes.length
                  ? `${pendingDisputes[0].appellantStaffName} 对 ${pendingDisputes[0].customerName} 发起归属仲裁申请`
                  : '当前无未决撞单争议'}
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => onNavigate('customers')}>
              仲裁 <ArrowRight size={12} />
            </button>
          </div>

          <div className="alert alert-info" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>私海超期掉公海预警 ({warningCustomers.length})</strong>
              <div style={{ fontSize: 12, marginTop: 2 }}>
                {warningCustomers.length
                  ? `${warningCustomers[0].name} 等 ${warningCustomers.length} 位客户即将触发自动回收`
                  : '私海客户跟进节奏健康'}
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => onNavigate('customers')}>
              查看 <ArrowRight size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Main 2-column analytics */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        {/* 8-Stage Funnel */}
        <div className="card">
          <div className="card-header">
            <h3>
              <TrendingUp size={16} color="#1d4ed8" /> 一站式建材 8 阶段商机漏斗
            </h3>
            <span className="badge badge-blue">非洲出口全链路</span>
          </div>
          <div className="card-body">
            {PIPELINE_STAGES.map((st) => {
              const stageCusts = customers.filter((c) => c.stage === st.stage);
              const stageVal = stageCusts.reduce((s, c) => s + Number(c.estimatedValueUsd || 0), 0);
              const pct = Math.max(stageCusts.length > 0 ? 14 : 0, Math.round((stageCusts.length / maxStageCount) * 100));
              return (
                <div className="funnel-row" key={st.stage}>
                  <div className="funnel-label">
                    {st.stage}. {st.name}
                  </div>
                  <div className="funnel-track">
                    <div className="funnel-fill" style={{ width: `${pct}%`, background: st.color }}>
                      {stageCusts.length > 0 ? `${stageCusts.length} 客户` : ''}
                    </div>
                  </div>
                  <div className="funnel-meta mono">{formatUsd(stageVal)}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sales Team Leaderboard */}
        <div className="card">
          <div className="card-header">
            <h3>
              <Award size={16} color="#c2410c" /> 内部业务员业绩与私海排行
            </h3>
            <span className="badge badge-slate">20人团队管理</span>
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>业务员</th>
                  <th>主攻非洲区域</th>
                  <th>私海客户</th>
                  <th>成单数</th>
                  <th style={{ textAlign: 'right' }}>成单额 (USD)</th>
                </tr>
              </thead>
              <tbody>
                {salesRanking.map((row, idx) => (
                  <tr key={row.id}>
                    <td>
                      <strong>
                        {idx + 1}. {row.name}
                      </strong>
                    </td>
                    <td style={{ color: 'var(--ink-muted)' }}>{row.region}</td>
                    <td className="mono">{row.privateCount} 家</td>
                    <td className="mono">{row.dealCount} 单</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: '#059669' }}>
                      {formatUsd(row.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Channel ROI & Dealer Pending Settlement Summary */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3>渠道获客与成单转化对比</h3>
            <span className="badge badge-slate">FB / Ins / 老客转介 / 经销商</span>
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>获客渠道</th>
                  <th>在库客户</th>
                  <th>待转线索</th>
                  <th style={{ textAlign: 'right' }}>贡献合同/预估额</th>
                </tr>
              </thead>
              <tbody>
                {channelStats.map((ch) => (
                  <tr key={ch.name}>
                    <td><strong>{ch.name}</strong></td>
                    <td className="mono">{ch.customers}</td>
                    <td className="mono">{ch.leads}</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {formatUsd(ch.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {(role === 'boss' || role === 'finance' || role === 'manager') && (
          <div className="card">
            <div className="card-header">
              <h3>经销商待结算分成汇总表</h3>
              <button type="button" className="btn btn-sm btn-outline" onClick={() => onNavigate('dealers')}>
                前往结算中心
              </button>
            </div>
            <div className="table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>合作经销商</th>
                    <th>累计业绩</th>
                    <th>订金预计</th>
                    <th>可结算待付</th>
                    <th>已打款</th>
                  </tr>
                </thead>
                <tbody>
                  {dealerSettlementRows.map((row) => (
                    <tr key={row.dealer.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{row.dealer.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{row.dealer.country}</div>
                      </td>
                      <td className="mono">{formatUsd(row.totalSales)}</td>
                      <td className="mono" style={{ color: '#d97706' }}>{formatUsd(row.estimated)}</td>
                      <td className="mono" style={{ color: '#dc2626', fontWeight: 700 }}>{formatUsd(row.payable)}</td>
                      <td className="mono" style={{ color: '#059669' }}>
                        <CheckCircle2 size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                        {formatUsd(row.paid)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {role !== 'boss' && role !== 'finance' && role !== 'manager' && (
          <div className="card">
            <div className="card-header">
              <h3>
                <AlertTriangle size={16} color="#d97706" /> 当前角色待办提示
              </h3>
            </div>
            <div className="card-body">
              <p style={{ color: 'var(--ink-secondary)', marginBottom: 12 }}>
                系统已按当前角色权限自动隔离敏感财务汇总与底价数据，请点击左侧模块处理您的日常业务。
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => onNavigate('customers')}>
                  进入客户防撞单管理
                </button>
                <button type="button" className="btn btn-outline" onClick={() => onNavigate('orders')}>
                  查看订单与装柜进度
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
