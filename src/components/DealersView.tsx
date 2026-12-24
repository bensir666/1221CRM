import React, { useMemo, useState } from 'react';
import {
  Handshake,
  Plus,
  Link2,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  DollarSign,
  Copy,
  Download,
  Lock,
} from 'lucide-react';
import {
  AFRICAN_MARKETS,
  BUILDING_CATEGORIES,
  CommissionType,
  Customer,
  Dealer,
  Order,
  PIPELINE_STAGES,
  RoleType,
  Settlement,
} from '../types';
import { apiRequest, downloadAuthorizedCsv } from '../api';
import { formatDateShort, formatUsd, maskPhoneDisplay } from '../utils/format';

interface Props {
  role: RoleType;
  activeDealerId: string;
  dealers: Dealer[];
  customers: Customer[];
  orders: Order[];
  settlements: Settlement[];
  onOpenPublicForm: (slug: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const COMM_TYPE_LABEL: Record<CommissionType, string> = {
  revenue_pct: '按实收货款 %',
  gross_margin_pct: '按订单毛利 %',
  tiered: '按阶梯业绩递增 %',
  custom: '单笔手工约定 %',
};

export const DealersView: React.FC<Props> = ({
  role,
  activeDealerId,
  dealers,
  customers,
  orders,
  settlements,
  onOpenPublicForm,
  onRefresh,
  onToast,
}) => {
  const isDealerPortal = role === 'dealer';
  const [subTab, setSubTab] = useState<'progress' | 'settlements' | 'partners'>(
    isDealerPortal ? 'progress' : 'partners'
  );
  const [showReportModal, setShowReportModal] = useState(false);
  const [showAddDealerModal, setShowAddDealerModal] = useState(false);
  const [payStl, setPayStl] = useState<Settlement | null>(null);
  const [payoutVoucher, setPayoutVoucher] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Dealer customer report form
  const [reportDealerId, setReportDealerId] = useState(activeDealerId || dealers[0]?.id || '');
  const [repName, setRepName] = useState('');
  const [repCompany, setRepCompany] = useState('');
  const [repWa, setRepWa] = useState('');
  const [repCountry, setRepCountry] = useState(AFRICAN_MARKETS[0].country);
  const [repCats, setRepCats] = useState<string[]>(['瓷砖', '卫浴']);
  const [repEvidence, setRepEvidence] = useState('');

  // Add new dealer partner form
  const [dlrName, setDlrName] = useState('');
  const [dlrContact, setDlrContact] = useState('');
  const [dlrWa, setDlrWa] = useState('');
  const [dlrCountry, setDlrCountry] = useState(AFRICAN_MARKETS[0].country);
  const [dlrRegion, setDlrRegion] = useState('');
  const [dlrLockDays, setDlrLockDays] = useState('180');
  const [dlrCommType, setDlrCommType] = useState<CommissionType>('revenue_pct');
  const [dlrCommRate, setDlrCommRate] = useState('5');

  const currentDealer = useMemo(() => {
    if (!isDealerPortal) return null;
    return dealers.find((d) => d.id === activeDealerId) || dealers[0] || null;
  }, [isDealerPortal, dealers, activeDealerId]);

  const scopedCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (isDealerPortal) return c.channelOwnerId === currentDealer?.id;
      return c.channelOwnerType === 'dealer';
    });
  }, [customers, isDealerPortal, currentDealer]);

  const scopedSettlements = useMemo(() => {
    return settlements
      .filter((s) => (isDealerPortal ? s.dealerId === currentDealer?.id : true))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [settlements, isDealerPortal, currentDealer]);

  const canPaySettlement = role === 'boss' || role === 'finance';

  const copyPartnerLink = (slug: string) => {
    const url = `${window.location.origin}/?partner_id=${encodeURIComponent(slug)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    onToast(`专属推广链接已复制：${url}`, 'success');
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const dealerId = isDealerPortal ? currentDealer?.id : reportDealerId;
    if (!dealerId) {
      onToast('请选择报备所属经销商。', 'error');
      return;
    }
    setBusy(true);
    try {
      const market = AFRICAN_MARKETS.find((m) => m.country === repCountry) || AFRICAN_MARKETS[0];
      await apiRequest('/api/customers', {
        method: 'POST',
        body: {
          name: repName,
          companyName: repCompany,
          whatsapp: repWa,
          country: repCountry,
          destinationPort: market.ports[0],
          preferredCategories: repCats,
          channelOwnerType: 'dealer',
          channelOwnerId: dealerId,
          initialNote: repEvidence || '经销商独立端提交报备，已查重锁定渠道归属。',
          evidenceLabel: '经销商引流聊天截图.png',
        },
      });
      await onRefresh();
      setShowReportModal(false);
      setRepName('');
      setRepCompany('');
      setRepWa('');
      setRepEvidence('');
      onToast('全库查重通过！客户报备已成功锁定渠道归属并自动派单给总部跟单业务员。', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '报备被查重驳回：该客户已在总部或其他渠道库中。', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDealer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/dealers', {
        method: 'POST',
        body: {
          name: dlrName.trim(),
          contactPerson: dlrContact.trim(),
          whatsapp: dlrWa.trim(),
          country: dlrCountry,
          region: dlrRegion.trim() || dlrCountry,
          lockDays: Number(dlrLockDays || 180),
          commissionType: dlrCommType,
          commissionRate: Number(dlrCommRate || 5),
        },
      });
      await onRefresh();
      setShowAddDealerModal(false);
      setDlrName('');
      setDlrContact('');
      setDlrWa('');
      setDlrRegion('');
      onToast('新合作经销商已建档并自动生成全局唯一专属推广留资链接！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '新建经销商失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDealerRule = async (dealer: Dealer, rate: number, lockDays: number) => {
    try {
      await apiRequest(`/api/dealers/${dealer.id}`, {
        method: 'PATCH',
        body: { commissionRate: rate, lockDays },
      });
      await onRefresh();
      onToast(`已更新「${dealer.name}」的分成比例与锁客期配置。`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新规则失败', 'error');
    }
  };

  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payStl) return;
    setBusy(true);
    try {
      await apiRequest(`/api/settlements/${payStl.id}/pay`, {
        method: 'POST',
        body: { payoutVoucherNo: payoutVoucher, payoutNote },
      });
      await onRefresh();
      setPayStl(null);
      setPayoutVoucher('');
      setPayoutNote('');
      onToast('经销商分成打款凭证已登记并同步推送至经销商端！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '打款登记失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const totalEst = scopedSettlements.filter((s) => s.status === 'estimated_on_deposit').reduce((a, b) => a + Number(b.commissionAmountUsd || 0), 0);
  const totalPayable = scopedSettlements.filter((s) => s.status === 'payable_on_balance').reduce((a, b) => a + Number(b.commissionAmountUsd || 0), 0);
  const totalPaid = scopedSettlements.filter((s) => s.status === 'paid').reduce((a, b) => a + Number(b.commissionAmountUsd || 0), 0);

  return (
    <div>
      {/* Dealer Portal Isolation Banner */}
      {isDealerPortal && currentDealer && (
        <div className="alert alert-warning" style={{ marginBottom: 18, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <strong>
              <Lock size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              外部经销商独立隔离视图：{currentDealer.name} ({currentDealer.partnerCode})
            </strong>
            <div style={{ fontSize: 12.5, marginTop: 3 }}>
              您仅可查看自己报备/引流的客户进度与分成账单；总部内部采购成本、底价及其他渠道客户已严格物理/逻辑隔离。
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => copyPartnerLink(currentDealer.referralSlug)}>
              <Copy size={13} /> 复制我的专属推广链接
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onOpenPublicForm(currentDealer.referralSlug)}>
              <ExternalLink size={13} /> 预览客户填表页
            </button>
          </div>
        </div>
      )}

      {/* Commission KPI Summary */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>订金计提 · 预计分成（待尾款解锁）</span>
            <DollarSign size={16} color="#d97706" />
          </div>
          <div className="kpi-value mono" style={{ color: '#d97706' }}>{formatUsd(totalEst)}</div>
          <div className="kpi-sub">客户付订金后自动锁定预计收益</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>尾款装柜已解锁 · 可结算分成</span>
            <DollarSign size={16} color="#dc2626" />
          </div>
          <div className="kpi-value mono" style={{ color: '#dc2626' }}>{formatUsd(totalPayable)}</div>
          <div className="kpi-sub">货齐付尾款后自动转为可打款状态</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>财务已打款 · 累计已结算</span>
            <CheckCircle2 size={16} color="#059669" />
          </div>
          <div className="kpi-value mono" style={{ color: '#059669' }}>{formatUsd(totalPaid)}</div>
          <div className="kpi-sub">每笔结算均附财务银行转账水单号</div>
        </div>
      </div>

      {/* Tabs + Actions */}
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <div className="tabs" style={{ marginBottom: 0, borderBottom: 'none' }}>
          {!isDealerPortal && (
            <button type="button" className={`tab-btn ${subTab === 'partners' ? 'active' : ''}`} onClick={() => setSubTab('partners')}>
              <Handshake size={15} /> 合作经销商管理与推广链接 ({dealers.length})
            </button>
          )}
          <button type="button" className={`tab-btn ${subTab === 'progress' ? 'active' : ''}`} onClick={() => setSubTab('progress')}>
            <ShieldCheck size={15} /> 受控进度透明看板 ({scopedCustomers.length})
          </button>
          <button type="button" className={`tab-btn ${subTab === 'settlements' ? 'active' : ''}`} onClick={() => setSubTab('settlements')}>
            <DollarSign size={15} /> 分成结算台账与水单 ({scopedSettlements.length})
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => {
              setReportDealerId(currentDealer?.id || dealers[0]?.id || '');
              setShowReportModal(true);
            }}
          >
            <Plus size={15} /> 经销商报备锁客
          </button>
          {!isDealerPortal && (role === 'boss' || role === 'manager') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowAddDealerModal(true)}>
              <Plus size={15} /> 新增合作经销商
            </button>
          )}
          {canPaySettlement && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() =>
                downloadAuthorizedCsv('settlements')
                  .then(() => onToast('经销商财务对账单 CSV 已导出！', 'success'))
                  .catch((e) => onToast(e.message, 'error'))
              }
            >
              <Download size={14} /> 导出对账单
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Partners & Referral Links (HQ only) */}
      {subTab === 'partners' && !isDealerPortal && (
        <div className="card">
          <div className="card-header">
            <h3>区域投流合作经销商名录（锁客期 & 分成比例单独可配）</h3>
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>经销商 / 区域</th>
                  <th>锁客保护期</th>
                  <th>分成规则配置</th>
                  <th>专属推广留资链接 (?partner_id)</th>
                  <th style={{ textAlign: 'right' }}>快速调整</th>
                </tr>
              </thead>
              <tbody>
                {dealers.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{d.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {d.partnerCode} · {d.contactPerson} · {d.region}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-blue mono">{d.lockDays} 天锁客保护</span>
                    </td>
                    <td>
                      <span className="badge badge-orange">
                        {COMM_TYPE_LABEL[d.commissionType]} · {d.commissionRate}%
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <code className="mono" style={{ fontSize: 11.5, background: '#f1f5f9', padding: '3px 7px', borderRadius: 6 }}>
                          ?partner_id={d.referralSlug}
                        </code>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyPartnerLink(d.referralSlug)}>
                          <Link2 size={13} /> 复制
                        </button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpenPublicForm(d.referralSlug)}>
                          <ExternalLink size={12} /> 模拟客户填表
                        </button>
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {role === 'boss' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => handleUpdateDealerRule(d, Number((d.commissionRate + 0.5).toFixed(1)), d.lockDays)}
                        >
                          比例 +0.5%
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Controlled Transparent Progress Board */}
      {subTab === 'progress' && (
        <div className="card">
          <div className="card-header">
            <h3>报备客户受控进度透明看板（仅展示关键成交节点，隐藏工厂采购底价）</h3>
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>报备客户（脱敏）</th>
                  <th>所属合作经销商</th>
                  <th>总部承接业务员</th>
                  <th>锁客截止日</th>
                  <th>当前透明进度节点</th>
                  <th>收款 / 装柜里程碑</th>
                </tr>
              </thead>
              <tbody>
                {scopedCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                      暂无报备客户记录，点击右上角「经销商报备锁客」即可提交测试。
                    </td>
                  </tr>
                ) : (
                  scopedCustomers.map((c) => {
                    const stageMeta = PIPELINE_STAGES.find((s) => s.stage === c.stage) || PIPELINE_STAGES[0];
                    const relOrder = orders.find((o) => o.customerId === c.id);
                    return (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.name}</strong>
                          <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                            {maskPhoneDisplay(c.whatsapp)} · {c.country}
                          </div>
                        </td>
                        <td style={{ fontSize: 12.5 }}>{c.channelOwnerName}</td>
                        <td>{c.salesOwnerName || '待指派'}</td>
                        <td className="mono" style={{ fontSize: 12, color: '#b45309' }}>
                          {formatDateShort(c.dealerLockUntil)}
                        </td>
                        <td>
                          <span className="badge" style={{ background: `${stageMeta.color}18`, color: stageMeta.color }}>
                            {stageMeta.stage}. {stageMeta.name}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {c.showroomVisited && <span className="badge badge-blue">已到展厅选品</span>}
                            {relOrder?.depositPaid && <span className="badge badge-green">已付订金</span>}
                            {relOrder?.allGoodsArrived && <span className="badge badge-orange">货已齐套</span>}
                            {relOrder?.balancePaid && <span className="badge badge-green">已付尾款装柜</span>}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Settlements Ledger */}
      {subTab === 'settlements' && (
        <div className="card">
          <div className="card-header">
            <h3>经销商分成自动核算与打款水单台账</h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              订金生成预计分成 → 尾款/装柜自动解锁可结算 → 财务打款上传水单
            </span>
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>订单号 / 客户</th>
                  <th>合作经销商</th>
                  <th>合同实收额</th>
                  <th>分成基数与比例</th>
                  <th>应结分成 (USD)</th>
                  <th>状态 / 打款水单</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {scopedSettlements.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                      暂无分成结算台账
                    </td>
                  </tr>
                ) : (
                  scopedSettlements.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="mono" style={{ fontWeight: 700 }}>{s.orderNo}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{s.customerName}</div>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{s.dealerName}</td>
                      <td className="mono">{formatUsd(s.contractAmountUsd)}</td>
                      <td>
                        <span className="badge badge-slate">
                          {COMM_TYPE_LABEL[s.commissionType]} ({s.commissionRate}%)
                        </span>
                      </td>
                      <td className="mono" style={{ fontWeight: 800, fontSize: 14, color: '#059669' }}>
                        {formatUsd(s.commissionAmountUsd)}
                      </td>
                      <td>
                        {s.status === 'estimated_on_deposit' && <span className="badge badge-amber">订金计提 · 待尾款解锁</span>}
                        {s.status === 'payable_on_balance' && <span className="badge badge-red">尾款已到 · 可结算打款</span>}
                        {s.status === 'paid' && (
                          <div>
                            <span className="badge badge-green">已打款结算</span>
                            <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                              水单：{s.payoutVoucherNo} ({formatDateShort(s.payoutDate)})
                            </div>
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {s.status === 'payable_on_balance' && canPaySettlement && (
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            onClick={() => {
                              setPayStl(s);
                              setPayoutVoucher(`PAY-DLR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`);
                              setPayoutNote('已按结算单全额打款至经销商指定收款账户。');
                            }}
                          >
                            <DollarSign size={12} /> 财务打款并传水单
                          </button>
                        )}
                        {s.status === 'paid' && s.payoutNote && (
                          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{s.payoutNote}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dealer Customer Report Modal */}
      {showReportModal && (
        <div className="modal-backdrop" onClick={() => setShowReportModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>外部经销商客户报备与查重锁客</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowReportModal(false)}>关闭</button>
            </div>
            <form onSubmit={handleSubmitReport}>
              <div className="modal-body">
                <div className="alert alert-info" style={{ marginBottom: 14 }}>
                  报备提交时将自动执行全库查重（比对总部私海、公海与其他经销商库）。无重复即立即锁定 <strong>渠道归属</strong> 并在保护期内成交自动计提分成！
                </div>
                <div className="form-grid">
                  {!isDealerPortal && (
                    <div className="form-field full">
                      <label>选择报备所属经销商 *</label>
                      <select className="select" required value={reportDealerId} onChange={(e) => setReportDealerId(e.target.value)}>
                        {dealers.map((d) => (
                          <option key={d.id} value={d.id}>{d.name} ({d.lockDays}天锁客)</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-field">
                    <label>非洲客户姓名 *</label>
                    <input className="input" required value={repName} onChange={(e) => setRepName(e.target.value)} placeholder="如：Babatunde Adeyemi" />
                  </div>
                  <div className="form-field">
                    <label>公司 / 工程项目名</label>
                    <input className="input" value={repCompany} onChange={(e) => setRepCompany(e.target.value)} placeholder="如：Lekki Royale Hotel" />
                  </div>
                  <div className="form-field">
                    <label>客户 WhatsApp 号码 *</label>
                    <input className="input mono" required value={repWa} onChange={(e) => setRepWa(e.target.value)} placeholder="+234 809 112 7788" />
                  </div>
                  <div className="form-field">
                    <label>所在非洲国家</label>
                    <select className="select" value={repCountry} onChange={(e) => setRepCountry(e.target.value)}>
                      {AFRICAN_MARKETS.map((m) => (
                        <option key={m.country} value={m.country}>{m.country}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>意向建材品类</label>
                    <div className="chip-group">
                      {BUILDING_CATEGORIES.map((cat) => (
                        <button
                          type="button"
                          key={cat}
                          className={`chip ${repCats.includes(cat) ? 'selected' : ''}`}
                          onClick={() =>
                            setRepCats((prev) => (prev.includes(cat) ? prev.filter((x) => x !== cat) : [...prev, cat]))
                          }
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="form-field full">
                    <label>投流沟通截图说明与客户需求 *</label>
                    <textarea
                      className="textarea"
                      required
                      value={repEvidence}
                      onChange={(e) => setRepEvidence(e.target.value)}
                      placeholder="请填写 FB/Ins 投流对话摘要与客户预算需求，供总部业务员快速承接跟进..."
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowReportModal(false)}>取消</button>
                <button type="submit" className="btn btn-accent" disabled={busy}>
                  {busy ? '全库查重锁客中...' : '查重并锁定渠道归属'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Dealer Modal */}
      {showAddDealerModal && (
        <div className="modal-backdrop" onClick={() => setShowAddDealerModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>新增外部区域合作经销商</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAddDealerModal(false)}>关闭</button>
            </div>
            <form onSubmit={handleCreateDealer}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>经销商机构 / 合伙人名称 *</label>
                    <input className="input" required value={dlrName} onChange={(e) => setDlrName(e.target.value)} placeholder="如：达累斯萨拉姆建材引流站" />
                  </div>
                  <div className="form-field">
                    <label>负责人姓名 *</label>
                    <input className="input" required value={dlrContact} onChange={(e) => setDlrContact(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>WhatsApp 联系方式</label>
                    <input className="input mono" value={dlrWa} onChange={(e) => setDlrWa(e.target.value)} placeholder="+255 754..." />
                  </div>
                  <div className="form-field">
                    <label>主攻国家</label>
                    <select className="select" value={dlrCountry} onChange={(e) => setDlrCountry(e.target.value)}>
                      {AFRICAN_MARKETS.map((m) => (
                        <option key={m.country} value={m.country}>{m.country}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>覆盖区域描述</label>
                    <input className="input" value={dlrRegion} onChange={(e) => setDlrRegion(e.target.value)} placeholder="东非 · 坦桑尼亚全境" />
                  </div>
                  <div className="form-field">
                    <label>报备锁客保护期 (天)</label>
                    <input className="input mono" type="number" value={dlrLockDays} onChange={(e) => setDlrLockDays(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>分成核算基数</label>
                    <select className="select" value={dlrCommType} onChange={(e) => setDlrCommType(e.target.value as CommissionType)}>
                      <option value="revenue_pct">按订单实收货款 %</option>
                      <option value="gross_margin_pct">按订单毛利 %</option>
                      <option value="tiered">按阶梯业绩递增 %</option>
                      <option value="custom">单笔手工约定 %</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>分成比例 (%)</label>
                    <input className="input mono" type="number" step="0.5" value={dlrCommRate} onChange={(e) => setDlrCommRate(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowAddDealerModal(false)}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>保存并生成专属链接</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Finance Payout Modal */}
      {payStl && (
        <div className="modal-backdrop" onClick={() => setPayStl(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>经销商分成打款结算：{payStl.orderNo}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPayStl(null)}>关闭</button>
            </div>
            <form onSubmit={handlePayoutSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="alert alert-success">
                  收款方：<strong>{payStl.dealerName}</strong>
                  <br />
                  本次应结分成金额：<strong className="mono">{formatUsd(payStl.commissionAmountUsd)}</strong>
                </div>
                <div className="form-field">
                  <label>银行打款水单号 (Payout Voucher No.) *</label>
                  <input className="input mono" required value={payoutVoucher} onChange={(e) => setPayoutVoucher(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>结算备注（经销商端可见）</label>
                  <textarea className="textarea" value={payoutNote} onChange={(e) => setPayoutNote(e.target.value)} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setPayStl(null)}>取消</button>
                <button type="submit" className="btn btn-success" disabled={busy}>确认打款并通知经销商</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
