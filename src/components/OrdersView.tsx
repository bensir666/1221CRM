import React, { useMemo, useState } from 'react';
import {
  PackageCheck,
  Ship,
  DollarSign,
  Plus,
  CheckCircle2,
  Clock,
  Anchor,
  AlertCircle,
  Boxes,
} from 'lucide-react';
import {
  BUILDING_CATEGORIES,
  Customer,
  Order,
  PIPELINE_STAGES,
  ProcurementItem,
  RoleType,
} from '../types';
import { apiRequest } from '../api';
import { formatUsd } from '../utils/format';

interface Props {
  role: RoleType;
  activeStaffId: string;
  activeDealerId: string;
  orders: Order[];
  customers: Customer[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const ITEM_STATUS_LABEL: Record<ProcurementItem['status'], { text: string; badge: string }> = {
  pending: { text: '待下单采购', badge: 'badge-slate' },
  producing: { text: '工厂生产中', badge: 'badge-amber' },
  arrived_warehouse: { text: '已到齐入仓', badge: 'badge-green' },
};

const SHIPPING_STATUS_LABEL: Record<Order['shippingStatus'], { text: string; badge: string }> = {
  preparing: { text: '多品类备货集货中', badge: 'badge-orange' },
  ready_for_balance: { text: '货齐待付尾款', badge: 'badge-red' },
  booked: { text: '尾款已到 · 已订柜', badge: 'badge-blue' },
  loaded: { text: '已装柜待开船', badge: 'badge-blue' },
  shipped: { text: '海运在途', badge: 'badge-green' },
  arrived_port: { text: '已抵非洲目的港待提货', badge: 'badge-green' },
  completed: { text: '客户已清关提货完成', badge: 'badge-green' },
};

export const OrdersView: React.FC<Props> = ({
  role,
  activeStaffId,
  activeDealerId,
  orders,
  customers,
  onRefresh,
  onToast,
}) => {
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [payModal, setPayModal] = useState<{ order: Order; type: 'deposit' | 'balance' } | null>(null);
  const [voucherNo, setVoucherNo] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [busy, setBusy] = useState(false);

  // Create order form
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newContractUsd, setNewContractUsd] = useState('45000');
  const [newCostUsd, setNewCostUsd] = useState('31000');
  const [newDepositUsd, setNewDepositUsd] = useState('13500');
  const [newContainerType, setNewContainerType] = useState('40HQ');

  // Container edit state
  const [containerNo, setContainerNo] = useState('');
  const [loadingDate, setLoadingDate] = useState('');
  const [shippingLine, setShippingLine] = useState('');
  const [blNumber, setBlNumber] = useState('');
  const [etaDate, setEtaDate] = useState('');
  const [shippingStatus, setShippingStatus] = useState<Order['shippingStatus']>('booked');

  const canSeeCost = role === 'boss' || role === 'finance';
  const canVerifyPayment = role === 'boss' || role === 'finance';
  const canUpdateFulfillment = role === 'boss' || role === 'merchandiser';

  const scopedOrders = useMemo(() => {
    return orders
      .filter((o) => {
        if (role === 'dealer') return o.channelOwnerId === activeDealerId;
        if (role === 'sales') return o.salesOwnerId === activeStaffId || o.coSalesOwnerId === activeStaffId;
        if (role === 'merchandiser') return o.depositPaid;
        return true;
      })
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  }, [orders, role, activeStaffId, activeDealerId]);

  const activeOrder = useMemo(() => {
    if (!selectedOrder) return null;
    return orders.find((o) => o.id === selectedOrder.id) || selectedOrder;
  }, [orders, selectedOrder]);

  const openOrderDetail = (ord: Order) => {
    setSelectedOrder(ord);
    setContainerNo(ord.containerNo || '');
    setLoadingDate(ord.loadingDate || '');
    setShippingLine(ord.shippingLine || 'Maersk Line');
    setBlNumber(ord.blNumber || '');
    setEtaDate(ord.etaDate || '');
    setShippingStatus(ord.shippingStatus);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerId) {
      onToast('请选择关联客户', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/orders', {
        method: 'POST',
        body: {
          customerId: newCustomerId,
          contractAmountUsd: Number(newContractUsd || 0),
          costAmountUsd: Number(newCostUsd || 0),
          depositAmountUsd: Number(newDepositUsd || 0),
          containerType: newContainerType,
        },
      });
      await onRefresh();
      setShowCreateModal(false);
      onToast('建材报价合同订单已创建，待财务核销客户订金后自动启动多品类备货！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '建单失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProcurementStatus = async (ord: Order, itemId: string) => {
    if (!canUpdateFulfillment) {
      onToast('仅跟单/仓储专员或老板可更新工厂备货齐套状态。', 'error');
      return;
    }
    try {
      const res = await apiRequest<{ allGoodsArrived: boolean }>(`/api/orders/${ord.id}/procurement`, {
        method: 'PATCH',
        body: { itemId },
      });
      await onRefresh();
      if (res.allGoodsArrived && !ord.allGoodsArrived) {
        onToast(`订单 ${ord.orderNo} 全部品类已到仓齐套！系统已自动高亮提醒通知客户支付尾款。`, 'success');
      } else {
        onToast('备货子项状态已更新。', 'info');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新失败', 'error');
    }
  };

  const handleVerifyPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/orders/${payModal.order.id}/verify-payment`, {
        method: 'POST',
        body: {
          paymentType: payModal.type,
          voucherNo,
          amountUsd: Number(payAmount),
        },
      });
      await onRefresh();
      setPayModal(null);
      setVoucherNo('');
      onToast(res.message, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '核销失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    setBusy(true);
    try {
      await apiRequest(`/api/orders/${activeOrder.id}/shipping`, {
        method: 'PATCH',
        body: {
          containerNo: containerNo.trim(),
          loadingDate,
          shippingLine: shippingLine.trim(),
          blNumber: blNumber.trim(),
          etaDate,
          shippingStatus,
        },
      });
      await onRefresh();
      onToast('订柜装柜与海运提单信息已保存同步！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存海运信息失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge badge-orange">
              备货中：{scopedOrders.filter((o) => !o.allGoodsArrived).length} 单
            </span>
            <span className="badge badge-red">
              货齐待付尾款：{scopedOrders.filter((o) => o.allGoodsArrived && !o.balancePaid).length} 单
            </span>
            <span className="badge badge-green">
              尾款已到 / 订柜装柜中：{scopedOrders.filter((o) => o.balancePaid).length} 单
            </span>
          </div>
        </div>
        {(role === 'boss' || role === 'manager' || role === 'sales') && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setNewCustomerId(customers.find((c) => c.poolStatus === 'private')?.id || '');
              setShowCreateModal(true);
            }}
          >
            <Plus size={15} /> 新建建材合同订单
          </button>
        )}
      </div>

      {/* Order Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {scopedOrders.length === 0 ? (
          <div className="card">
            <div className="card-body" style={{ textAlign: 'center', padding: 40, color: 'var(--ink-muted)' }}>
              当前角色视图下暂无订单记录
            </div>
          </div>
        ) : (
          scopedOrders.map((ord) => {
            const totalCbm = (ord.procurementItems || []).reduce((s, i) => s + Number(i.cbm || 0), 0);
            const arrivedCount = (ord.procurementItems || []).filter((i) => i.status === 'arrived_warehouse').length;
            const totalItems = (ord.procurementItems || []).length;
            const shipMeta = SHIPPING_STATUS_LABEL[ord.shippingStatus] || SHIPPING_STATUS_LABEL.preparing;
            const stageMeta = PIPELINE_STAGES.find((s) => s.stage === ord.stage) || PIPELINE_STAGES[4];

            return (
              <div className="card" key={ord.id}>
                <div className="card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontWeight: 800, fontSize: 15, color: 'var(--primary)' }}>
                      {ord.orderNo}
                    </span>
                    <strong>{ord.customerName}</strong>
                    <span className="badge badge-slate">
                      {ord.country} · {ord.destinationPort}
                    </span>
                    <span className={`badge ${shipMeta.badge}`}>{shipMeta.text}</span>
                    <span className="badge badge-slate">
                      阶段 {stageMeta.stage}: {stageMeta.shortName}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {canVerifyPayment && !ord.depositPaid && (
                      <button
                        type="button"
                        className="btn btn-sm btn-accent"
                        onClick={() => {
                          setPayModal({ order: ord, type: 'deposit' });
                          setPayAmount(String(ord.depositAmountUsd));
                          setVoucherNo(`TT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-DEP`);
                        }}
                      >
                        <DollarSign size={13} /> 财务核销订金
                      </button>
                    )}
                    {canVerifyPayment && ord.depositPaid && !ord.balancePaid && (
                      <button
                        type="button"
                        className="btn btn-sm btn-success"
                        onClick={() => {
                          setPayModal({ order: ord, type: 'balance' });
                          setPayAmount(String(ord.balanceAmountUsd));
                          setVoucherNo(`TT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-BAL`);
                        }}
                      >
                        <DollarSign size={13} /> 财务核销尾款（解锁装柜）
                      </button>
                    )}
                    <button type="button" className="btn btn-sm btn-outline" onClick={() => openOrderDetail(ord)}>
                      <Ship size={13} /> 订柜装柜 & 提单追踪
                    </button>
                  </div>
                </div>

                <div className="card-body">
                  {/* Financial & Readiness Summary Row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                      gap: 12,
                      paddingBottom: 14,
                      marginBottom: 14,
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>合同总额</div>
                      <div className="mono" style={{ fontSize: 16, fontWeight: 800 }}>
                        {formatUsd(ord.contractAmountUsd)}
                      </div>
                      {canSeeCost && (
                        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          成本底价 {formatUsd(ord.costAmountUsd)} · 毛利 {formatUsd(ord.contractAmountUsd - ord.costAmountUsd)}
                        </div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>订金节点（入账自动永久锁客）</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        <span className="mono" style={{ fontWeight: 700 }}>{formatUsd(ord.depositAmountUsd)}</span>
                        {ord.depositPaid ? (
                          <span className="badge badge-green"><CheckCircle2 size={11} /> 已入账</span>
                        ) : (
                          <span className="badge badge-amber"><Clock size={11} /> 待付订金</span>
                        )}
                      </div>
                      {ord.depositVoucherNo && (
                        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>水单：{ord.depositVoucherNo}</div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>尾款节点（付清解锁装柜）</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        <span className="mono" style={{ fontWeight: 700 }}>{formatUsd(ord.balanceAmountUsd)}</span>
                        {ord.balancePaid ? (
                          <span className="badge badge-green"><CheckCircle2 size={11} /> 已付清</span>
                        ) : ord.allGoodsArrived ? (
                          <span className="badge badge-red"><AlertCircle size={11} /> 货齐待催款</span>
                        ) : (
                          <span className="badge badge-slate">等待货齐</span>
                        )}
                      </div>
                      {ord.balanceVoucherNo && (
                        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>水单：{ord.balanceVoucherNo}</div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>柜型 / 货柜与提单 (B/L)</div>
                      <div className="mono" style={{ fontWeight: 700 }}>
                        {ord.containerType} · {totalCbm.toFixed(1)} CBM
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                        {ord.containerNo ? `柜号 ${ord.containerNo}` : '尚未分配柜号'}
                        {ord.blNumber ? ` · B/L ${ord.blNumber}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Multi-Category Procurement Readiness Checklist */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Boxes size={15} color="#c2410c" />
                        一站式多品类备货齐套清单（已到仓 {arrivedCount}/{totalItems} 项）
                        {ord.allGoodsArrived && (
                          <span className="badge badge-green">
                            <PackageCheck size={12} /> 全部品类已齐套
                          </span>
                        )}
                      </div>
                      {canUpdateFulfillment && (
                        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          点击各品类状态按钮即可流转：待采购 → 生产中 → 已到仓
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                        gap: 10,
                      }}
                    >
                      {(ord.procurementItems || []).map((item) => {
                        const st = ITEM_STATUS_LABEL[item.status];
                        return (
                          <div
                            key={item.id}
                            style={{
                              border: '1px solid var(--border)',
                              borderRadius: 9,
                              padding: '10px 12px',
                              background: item.status === 'arrived_warehouse' ? '#f0fdf4' : 'var(--surface-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span className="badge badge-blue">{item.category}</span>
                              <button
                                type="button"
                                className={`badge ${st.badge}`}
                                style={{ border: 'none', cursor: canUpdateFulfillment ? 'pointer' : 'default' }}
                                onClick={() => handleToggleProcurementStatus(ord, item.id)}
                                title={canUpdateFulfillment ? '点击切换备货状态' : ''}
                              >
                                {st.text}
                              </button>
                            </div>
                            <div style={{ fontWeight: 600, fontSize: 12.5 }}>{item.productSummary}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', display: 'flex', justifyContent: 'space-between' }}>
                              <span>{role === 'dealer' ? '总部认证工厂' : item.factoryName}</span>
                              <span className="mono">{item.qtyDesc}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Shipping & Container Modal */}
      {activeOrder && (
        <div className="modal-backdrop" onClick={() => setSelectedOrder(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                <Anchor size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                订柜装柜与海运提单追踪 · {activeOrder.orderNo}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedOrder(null)}>关闭</button>
            </div>
            <form onSubmit={handleSaveShipping}>
              <div className="modal-body">
                {!activeOrder.balancePaid && (
                  <div className="alert alert-warning" style={{ marginBottom: 14 }}>
                    注意：该订单尾款尚未由财务核销确认。建议确认客户尾款（提款）到账后再安排装柜放行提单。
                  </div>
                )}
                <div className="form-grid">
                  <div className="form-field">
                    <label>海运出运状态</label>
                    <select
                      className="select"
                      disabled={!canUpdateFulfillment}
                      value={shippingStatus}
                      onChange={(e) => setShippingStatus(e.target.value as Order['shippingStatus'])}
                    >
                      {Object.entries(SHIPPING_STATUS_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>{v.text}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>船公司 (Shipping Line)</label>
                    <input className="input" disabled={!canUpdateFulfillment} value={shippingLine} onChange={(e) => setShippingLine(e.target.value)} placeholder="Maersk / MSC / COSCO / CMA CGM" />
                  </div>
                  <div className="form-field">
                    <label>柜号 (Container No.)</label>
                    <input className="input mono" disabled={!canUpdateFulfillment} value={containerNo} onChange={(e) => setContainerNo(e.target.value)} placeholder="MSKU 8841209" />
                  </div>
                  <div className="form-field">
                    <label>提单号 (B/L Number)</label>
                    <input className="input mono" disabled={!canUpdateFulfillment} value={blNumber} onChange={(e) => setBlNumber(e.target.value)} placeholder="MAEU2612098841" />
                  </div>
                  <div className="form-field">
                    <label>计划装柜日期</label>
                    <input type="date" className="input" disabled={!canUpdateFulfillment} value={loadingDate} onChange={(e) => setLoadingDate(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>预计到非洲目的港时间 (ETA)</label>
                    <input type="date" className="input" disabled={!canUpdateFulfillment} value={etaDate} onChange={(e) => setEtaDate(e.target.value)} />
                  </div>
                </div>
                <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  目的港：<strong>{activeOrder.destinationPort}</strong>（船抵港口后由当地客户凭正本/电放 B/L 清关自提）
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setSelectedOrder(null)}>关闭</button>
                {canUpdateFulfillment && (
                  <button type="submit" className="btn btn-primary" disabled={busy}>保存海运装柜信息</button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Finance Deposit / Balance Verification Modal */}
      {payModal && (
        <div className="modal-backdrop" onClick={() => setPayModal(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                财务收款核销：{payModal.type === 'deposit' ? '订金入账确认' : '尾款入账确认（解锁装柜）'}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPayModal(null)}>关闭</button>
            </div>
            <form onSubmit={handleVerifyPayment}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="alert alert-success">
                  {payModal.type === 'deposit'
                    ? '核销订金后：系统将自动把客户锁定为「永久保护（永不掉公海）」，并为关联经销商自动生成「预计分成」台账！'
                    : '核销尾款后：系统将自动高亮通知仓储「可安排订柜装柜」，并将经销商预计分成自动解锁为「可结算」！'}
                </div>
                <div className="form-field">
                  <label>实收金额 (USD) *</label>
                  <input className="input mono" type="number" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>银行水单凭证号 (TT / SWIFT Slip No.) *</label>
                  <input className="input mono" required value={voucherNo} onChange={(e) => setVoucherNo(e.target.value)} placeholder="TT-20261221-NG88" />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setPayModal(null)}>取消</button>
                <button type="submit" className="btn btn-success" disabled={busy}>确认收款入账</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create New Order Modal */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>新建一站式建材外贸订单</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreateModal(false)}>关闭</button>
            </div>
            <form onSubmit={handleCreateOrder}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>选择已建档客户 *</label>
                    <select className="select" required value={newCustomerId} onChange={(e) => setNewCustomerId(e.target.value)}>
                      <option value="">请选择客户</option>
                      {customers.filter((c) => c.poolStatus === 'private').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.country} · {c.companyName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>合同总金额 (USD) *</label>
                    <input className="input mono" type="number" required value={newContractUsd} onChange={(e) => setNewContractUsd(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>预估订金 (USD, 通常30%)</label>
                    <input className="input mono" type="number" required value={newDepositUsd} onChange={(e) => setNewDepositUsd(e.target.value)} />
                  </div>
                  {canSeeCost && (
                    <div className="form-field">
                      <label>工厂采购总成本 (USD, 对经销商绝对隐藏)</label>
                      <input className="input mono" type="number" value={newCostUsd} onChange={(e) => setNewCostUsd(e.target.value)} />
                    </div>
                  )}
                  <div className="form-field">
                    <label>预计装柜柜型</label>
                    <select className="select" value={newContainerType} onChange={(e) => setNewContainerType(e.target.value)}>
                      <option value="40HQ">40HQ 高柜 (~68 CBM)</option>
                      <option value="20GP">20GP 小柜 (~28 CBM)</option>
                      <option value="LCL">LCL 散货拼柜</option>
                    </select>
                  </div>
                </div>
                <div style={{ marginTop: 12, fontSize: 12, color: 'var(--ink-muted)' }}>
                  建单后将根据客户意向品类（{BUILDING_CATEGORIES.slice(0, 4).join('/')}等）自动拆分多品类备货子项清单。
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowCreateModal(false)}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>创建订单</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
