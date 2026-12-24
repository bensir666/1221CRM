import React, { useMemo, useState } from 'react';
import {
  Search,
  ShieldAlert,
  ShieldCheck,
  Plus,
  Eye,
  MessageCircle,
  Scale,
  Building,
  RefreshCw,
  UserCheck,
  Clock,
  Lock,
  Download,
  FileUp,
  Send,
  AlertTriangle,
} from 'lucide-react';
import {
  AFRICAN_MARKETS,
  BUILDING_CATEGORIES,
  Customer,
  Dealer,
  Dispute,
  FollowUp,
  PIPELINE_STAGES,
  RoleType,
  SystemSettings,
  TeamMember,
} from '../types';
import { apiRequest, downloadAuthorizedCsv } from '../api';
import { daysSince, daysUntil, formatDateShort, formatDateTime, formatUsd, maskPhoneDisplay } from '../utils/format';

interface Props {
  role: RoleType;
  activeStaffId: string;
  activeDealerId: string;
  customers: Customer[];
  followUps: FollowUp[];
  disputes: Dispute[];
  teamMembers: TeamMember[];
  dealers: Dealer[];
  settings: SystemSettings | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

interface DedupResult {
  status: 'clear' | 'public_pool' | 'own_private' | 'blocked_private';
  matchField?: string;
  normalizedWhatsapp?: string;
  customerId?: string;
  customerName?: string;
  companyName?: string;
  country?: string;
  maskedContact?: string;
  maskedOwnerName?: string;
  createdDate?: string;
  cooldownBlocked?: boolean;
  cooldownUntil?: string;
  message: string;
}

export const CustomersView: React.FC<Props> = ({
  role,
  activeStaffId,
  activeDealerId,
  customers,
  followUps,
  disputes,
  dealers,
  settings,
  onRefresh,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'private' | 'warning' | 'public' | 'showroom' | 'disputes'>('private');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [revealedContacts, setRevealedContacts] = useState<Record<string, { whatsapp: string; waLink: string }>>({});
  const [busy, setBusy] = useState(false);

  // Add Customer + Real-Time Dedup Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [dedupResult, setDedupResult] = useState<DedupResult | null>(null);
  const [formName, setFormName] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formWa, setFormWa] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formSocial, setFormSocial] = useState('');
  const [formCountry, setFormCountry] = useState(AFRICAN_MARKETS[0].country);
  const [formPort, setFormPort] = useState(AFRICAN_MARKETS[0].ports[0]);
  const [formCats, setFormCats] = useState<string[]>(['瓷砖', '卫浴']);
  const [formChannelType, setFormChannelType] = useState<Customer['channelOwnerType']>('hq_ads');
  const [formDealerId, setFormDealerId] = useState('');
  const [formReferrerId, setFormReferrerId] = useState('');
  const [formEstValue, setFormEstValue] = useState('35000');
  const [formInitialNote, setFormInitialNote] = useState('');

  // Showroom Check-in state
  const [showroomInput, setShowroomInput] = useState('');
  const [showroomCountry, setShowroomCountry] = useState(AFRICAN_MARKETS[0].country);
  const [showroomResult, setShowroomResult] = useState<DedupResult | null>(null);

  // Follow-up form inside drawer
  const [fuType, setFuType] = useState<FollowUp['type']>('whatsapp');
  const [fuContent, setFuContent] = useState('');
  const [fuNextDate, setFuNextDate] = useState('');
  const [fuAttachLabel, setFuAttachLabel] = useState('');

  // Dispute appeal modal
  const [appealTarget, setAppealTarget] = useState<{ customerId: string; customerName: string; maskedOwner?: string } | null>(null);
  const [appealSummary, setAppealSummary] = useState('');
  const [appealTimestamp, setAppealTimestamp] = useState(new Date().toISOString().slice(0, 16).replace('T', ' '));

  // Arbitration modal
  const [arbDispute, setArbDispute] = useState<Dispute | null>(null);
  const [arbDecision, setArbDecision] = useState<'upheld' | 'reassigned' | 'joint_split'>('joint_split');
  const [arbRatio, setArbRatio] = useState('60% / 40%');
  const [arbNote, setArbNote] = useState('');

  const maskEnabled = settings?.maskPhoneNumbers !== false;
  const canArbitrate = role === 'boss' || role === 'manager';

  // Role-filtered customers
  const scopedCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (role === 'dealer') return c.channelOwnerId === activeDealerId;
      if (role === 'sales') {
        if (c.poolStatus === 'public') return true;
        return c.salesOwnerId === activeStaffId || c.coSalesOwnerId === activeStaffId;
      }
      return true;
    });
  }, [customers, role, activeStaffId, activeDealerId]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedCustomers
      .filter((c) => {
        if (subTab === 'private') return c.poolStatus === 'private';
        if (subTab === 'warning') return c.poolStatus === 'private' && c.followUpWarning && !c.permanentProtected;
        if (subTab === 'public') return c.poolStatus === 'public';
        return true;
      })
      .filter((c) => (stageFilter === 'all' ? true : String(c.stage) === stageFilter))
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.companyName || '').toLowerCase().includes(q) ||
          (c.country || '').toLowerCase().includes(q) ||
          (c.salesOwnerName || '').toLowerCase().includes(q) ||
          (c.channelOwnerName || '').toLowerCase().includes(q) ||
          (c.customerCode || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  }, [scopedCustomers, subTab, stageFilter, search]);

  const activeCustomerObj = useMemo(() => {
    if (!selectedCustomer) return null;
    return customers.find((c) => c.id === selectedCustomer.id) || selectedCustomer;
  }, [customers, selectedCustomer]);

  const customerFollowUps = useMemo(() => {
    if (!activeCustomerObj) return [];
    return followUps
      .filter((f) => f.customerId === activeCustomerObj.id)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [followUps, activeCustomerObj]);

  const handleRunDedup = async (isShowroom = false) => {
    setBusy(true);
    try {
      const payload = isShowroom
        ? { whatsapp: showroomInput, phone: showroomInput, email: showroomInput.includes('@') ? showroomInput : '', country: showroomCountry, mode: 'showroom' }
        : { whatsapp: formWa, phone: formWa, email: formEmail, socialId: formSocial, companyName: formCompany, country: formCountry, mode: 'create' };
      const res = await apiRequest<DedupResult>('/api/dedup/check', {
        method: 'POST',
        body: payload,
      });
      if (isShowroom) {
        setShowroomResult(res);
      } else {
        setDedupResult(res);
      }
      await onRefresh();
      if (res.status === 'blocked_private') {
        onToast('强查重命中他人私海！系统已执行硬拦截并写入审计日志。', 'error');
      } else if (res.status === 'public_pool') {
        onToast('命中公海池客户，可直接一键领取。', 'info');
      } else {
        onToast('全库查重通过，无冲突！', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '查重请求失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/customers', {
        method: 'POST',
        body: {
          name: formName,
          companyName: formCompany,
          whatsapp: formWa,
          email: formEmail,
          socialId: formSocial,
          country: formCountry,
          destinationPort: formPort,
          preferredCategories: formCats,
          channelOwnerType: formChannelType,
          channelOwnerId: formChannelType === 'dealer' ? formDealerId : '',
          referrerCustomerId: formChannelType === 'referral' ? formReferrerId : '',
          estimatedValueUsd: Number(formEstValue || 0),
          initialNote: formInitialNote,
          showroomVisited: subTab === 'showroom',
        },
      });
      await onRefresh();
      setShowCreateModal(false);
      setDedupResult(null);
      setFormName('');
      setFormCompany('');
      setFormWa('');
      setFormEmail('');
      setFormSocial('');
      setFormInitialNote('');
      onToast('强查重通过！新客户已建档并自动锁定跟单归属。', 'success');
    } catch (err: unknown) {
      const apiErr = err as Error & { duplicate?: { customerId: string; customerName: string; maskedOwnerName: string; poolStatus: string } };
      onToast(apiErr.message || '新建客户失败', 'error');
      if (apiErr.duplicate && apiErr.duplicate.poolStatus === 'private') {
        setDedupResult({
          status: 'blocked_private',
          customerId: apiErr.duplicate.customerId,
          customerName: apiErr.duplicate.customerName,
          maskedOwnerName: apiErr.duplicate.maskedOwnerName,
          message: apiErr.message,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRevealContact = async (cust: Customer) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ whatsapp: string; waLink: string }>(`/api/customers/${cust.id}/reveal-contact`, {
        method: 'POST',
      });
      setRevealedContacts((prev) => ({ ...prev, [cust.id]: res }));
      await onRefresh();
      onToast('已解锁完整号码，本次查看已强制记入老板安全审计日志。', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '无权查看完整号码', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimPublic = async (custId: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/customers/${custId}/claim`, { method: 'POST' });
      await onRefresh();
      onToast('已成功从公海领取进入您的私海，首跟倒计时已开启！', 'success');
      setShowroomResult(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '领取失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReleasePublic = async (cust: Customer) => {
    setBusy(true);
    try {
      await apiRequest(`/api/customers/${cust.id}/release`, { method: 'POST' });
      await onRefresh();
      setSelectedCustomer(null);
      onToast(`客户「${cust.name}」已释放至公海池，原归属业务员进入冷却期。`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '释放失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePoolSweep = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{ droppedCount: number; warnedCount: number }>('/api/system/run-pool-sweep', {
        method: 'POST',
      });
      await onRefresh();
      onToast(
        `公海巡检完成：自动回收超期未跟客户 ${res.droppedCount} 家，触发即将掉公海预警 ${res.warnedCount} 家。`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '执行公海巡检失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomerObj || !fuContent.trim()) return;
    setBusy(true);
    try {
      await apiRequest('/api/follow-ups', {
        method: 'POST',
        body: {
          customerId: activeCustomerObj.id,
          type: fuType,
          content: fuContent.trim(),
          nextFollowDate: fuNextDate,
          attachmentLabel: fuAttachLabel.trim(),
        },
      });
      await onRefresh();
      setFuContent('');
      setFuAttachLabel('');
      setFuNextDate('');
      onToast('跟进记录已写入时间轴，客户公海超期计时已自动刷新。', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存跟进记录失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateStage = async (cust: Customer, newStage: number) => {
    try {
      await apiRequest(`/api/customers/${cust.id}/stage`, {
        method: 'PATCH',
        body: { stage: newStage },
      });
      await onRefresh();
      onToast(`客户阶段已更新为「${PIPELINE_STAGES.find((s) => s.stage === newStage)?.name}」`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新阶段失败', 'error');
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appealTarget) return;
    setBusy(true);
    try {
      await apiRequest('/api/disputes', {
        method: 'POST',
        body: {
          customerId: appealTarget.customerId,
          evidenceSummary: appealSummary,
          evidenceTimestamp: appealTimestamp,
        },
      });
      await onRefresh();
      setAppealTarget(null);
      setAppealSummary('');
      setSubTab('disputes');
      onToast('撞单申诉已提交，已通知销售主管审核仲裁。', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '提交申诉失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleArbitrate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arbDispute) return;
    setBusy(true);
    try {
      await apiRequest(`/api/disputes/${arbDispute.id}/arbitrate`, {
        method: 'POST',
        body: {
          decision: arbDecision,
          decisionNote: arbNote,
          splitRatio: arbRatio,
        },
      });
      await onRefresh();
      setArbDispute(null);
      setArbNote('');
      onToast('撞单仲裁已生效并同步更新客户归属与审计日志！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '仲裁操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportAttempt = async () => {
    try {
      await downloadAuthorizedCsv('customers');
      onToast('客户全景底表 CSV 已导出并记录审计日志。', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '禁止导出', 'error');
    }
  };

  const privateCount = scopedCustomers.filter((c) => c.poolStatus === 'private').length;
  const warningCount = scopedCustomers.filter((c) => c.poolStatus === 'private' && c.followUpWarning && !c.permanentProtected).length;
  const publicCount = scopedCustomers.filter((c) => c.poolStatus === 'public').length;
  const pendingDisputeCount = disputes.filter((d) => d.status === 'pending').length;

  return (
    <div>
      {/* Sub-navigation tabs */}
      <div className="tabs">
        <button type="button" className={`tab-btn ${subTab === 'private' ? 'active' : ''}`} onClick={() => setSubTab('private')}>
          <ShieldCheck size={15} /> 私海客户 ({privateCount})
        </button>
        <button type="button" className={`tab-btn ${subTab === 'warning' ? 'active' : ''}`} onClick={() => setSubTab('warning')}>
          <AlertTriangle size={15} color={warningCount > 0 ? '#d97706' : undefined} /> 即将掉公海预警 ({warningCount})
        </button>
        <button type="button" className={`tab-btn ${subTab === 'public' ? 'active' : ''}`} onClick={() => setSubTab('public')}>
          <RefreshCw size={15} /> 公海客户池 ({publicCount})
        </button>
        <button type="button" className={`tab-btn ${subTab === 'showroom' ? 'active' : ''}`} onClick={() => setSubTab('showroom')}>
          <Building size={15} /> 展厅来访强查重核验
        </button>
        <button type="button" className={`tab-btn ${subTab === 'disputes' ? 'active' : ''}`} onClick={() => setSubTab('disputes')}>
          <Scale size={15} /> 撞单申诉与主管仲裁 ({pendingDisputeCount} 待审)
        </button>
      </div>

      {/* Showroom Check-In Tab */}
      {subTab === 'showroom' && (
        <div className="card">
          <div className="card-header">
            <h3>
              <Building size={16} color="#1d4ed8" /> 佛山展厅现场来访查重核验台（防展厅现场抢单）
            </h3>
            <span className="badge badge-blue">支持非洲区号自动标准化</span>
          </div>
          <div className="card-body">
            <p style={{ color: 'var(--ink-secondary)', marginBottom: 16 }}>
              客户抵达展厅选品或预约到访前，前台或接待业务员在此输入客户 WhatsApp 号、手机号或邮箱一键全库检索——系统自动统一国家区号并比对总部私海、公海及全部经销商报备库。
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
              <select
                className="select"
                style={{ maxWidth: 220 }}
                value={showroomCountry}
                onChange={(e) => setShowroomCountry(e.target.value)}
              >
                {AFRICAN_MARKETS.map((m) => (
                  <option key={m.country} value={m.country}>
                    {m.country} ({m.dial})
                  </option>
                ))}
              </select>
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 260 }}
                placeholder="输入客户 WhatsApp / 手机号 / 邮箱（试试输入 0803 882 4195 或 +225 07 58 29 11 40）"
                value={showroomInput}
                onChange={(e) => setShowroomInput(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !showroomInput.trim()}
                onClick={() => handleRunDedup(true)}
              >
                <Search size={15} /> {busy ? '全库核验中...' : '立即全库查重'}
              </button>
            </div>

            {showroomResult && (
              <div
                className={`alert ${
                  showroomResult.status === 'blocked_private'
                    ? 'alert-danger'
                    : showroomResult.status === 'clear'
                    ? 'alert-success'
                    : 'alert-info'
                }`}
                style={{ flexDirection: 'column', gap: 10 }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>{showroomResult.message}</div>
                {showroomResult.normalizedWhatsapp && (
                  <div style={{ fontSize: 12.5 }}>
                    标准化号码：<code className="mono">{showroomResult.normalizedWhatsapp}</code>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {showroomResult.status === 'clear' && (
                    <button
                      type="button"
                      className="btn btn-sm btn-success"
                      onClick={() => {
                        setFormWa(showroomInput);
                        setFormCountry(showroomCountry);
                        setDedupResult(showroomResult);
                        setShowCreateModal(true);
                      }}
                    >
                      <Plus size={13} /> 立即登记新客并锁定展厅归属
                    </button>
                  )}
                  {showroomResult.status === 'public_pool' && showroomResult.customerId && !showroomResult.cooldownBlocked && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => handleClaimPublic(showroomResult.customerId!)}
                    >
                      <UserCheck size={13} /> 一键从公海领取并接待
                    </button>
                  )}
                  {showroomResult.status === 'blocked_private' && showroomResult.customerId && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        setAppealTarget({
                          customerId: showroomResult.customerId!,
                          customerName: showroomResult.customerName || '目标客户',
                          maskedOwner: showroomResult.maskedOwnerName,
                        })
                      }
                    >
                      <Scale size={13} /> 存在归属争议？发起撞单申诉 / 申请联合跟单
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disputes & Arbitration Tab */}
      {subTab === 'disputes' && (
        <div className="card">
          <div className="card-header">
            <h3>
              <Scale size={16} color="#dc2626" /> 撞单申诉与主管仲裁中心
            </h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              主管可依据带时间戳聊天截图裁定：维持原判 / 变更归属 / 联合跟单按比例拆分业绩
            </span>
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>争议客户（脱敏）</th>
                  <th>原归属人 vs 申诉人</th>
                  <th>时间戳与举证说明</th>
                  <th>仲裁状态 / 业绩拆分</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {disputes.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                      暂无撞单申诉记录
                    </td>
                  </tr>
                ) : (
                  disputes.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{d.customerName}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{d.maskedContact}</div>
                      </td>
                      <td>
                        <div>原归属：<strong>{d.existingOwnerName}</strong></div>
                        <div style={{ color: '#c2410c' }}>申诉人：<strong>{d.appellantStaffName}</strong></div>
                      </td>
                      <td style={{ maxWidth: 340 }}>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--primary)', marginBottom: 3 }}>
                          证据时间：{d.evidenceTimestamp}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{d.evidenceSummary}</div>
                        {d.decisionNote && (
                          <div style={{ fontSize: 12, color: '#059669', marginTop: 4 }}>
                            仲裁意见：{d.decisionNote}（{d.decidedBy}）
                          </div>
                        )}
                      </td>
                      <td>
                        {d.status === 'pending' && <span className="badge badge-red">待主管仲裁</span>}
                        {d.status === 'upheld' && <span className="badge badge-slate">维持原判</span>}
                        {d.status === 'reassigned' && <span className="badge badge-blue">已改派给申诉人</span>}
                        {d.status === 'joint_split' && (
                          <span className="badge badge-green">联合跟单 ({d.splitRatio || '50%/50%'})</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {d.status === 'pending' && canArbitrate ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              setArbDispute(d);
                              setArbDecision('joint_split');
                              setArbRatio('60% / 40%');
                              setArbNote('');
                            }}
                          >
                            <Scale size={12} /> 立即仲裁
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                            {d.status === 'pending' ? '等待主管处理' : formatDateShort(d.decidedAt)}
                          </span>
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

      {/* Private / Warning / Public Pool List */}
      {['private', 'warning', 'public'].includes(subTab) && (
        <>
          <div className="toolbar">
            <div className="toolbar-left">
              <div className="search-box">
                <Search size={15} />
                <input
                  className="input"
                  placeholder="搜索客户名、公司、非洲国家、业务员或经销商..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="select"
                style={{ width: 175 }}
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
              >
                <option value="all">全部商机阶段</option>
                {PIPELINE_STAGES.map((s) => (
                  <option key={s.stage} value={String(s.stage)}>
                    {s.stage}. {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(role === 'boss' || role === 'manager') && (
                <button type="button" className="btn btn-outline" disabled={busy} onClick={handlePoolSweep}>
                  <RefreshCw size={14} /> 执行公海超期巡检
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleExportAttempt}
                title={role === 'boss' ? '老板权限：可导出并留痕' : '普通角色测试导出将被安全拦截'}
              >
                <Download size={14} /> {role === 'boss' ? '导出底表 CSV' : '测试导出(防泄密拦截)'}
              </button>
              {role !== 'merchandiser' && role !== 'finance' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setDedupResult(null);
                    setShowCreateModal(true);
                  }}
                >
                  <Plus size={15} /> 查重并录入新客户
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3>
                {subTab === 'private' && '双归属私海客户全景表（渠道归属 + 跟单归属）'}
                {subTab === 'warning' && '即将超期掉公海预警名单（请尽快补充有效跟进）'}
                {subTab === 'public' && '公海池（全员脱敏展示 · 领取遵守冷却期规则）'}
              </h3>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                私海上限 {settings?.privatePoolLimit ?? 100} 人 · 首跟 {settings?.firstFollowDays ?? 3} 天 · 回收 {settings?.inactiveDropDays ?? 15} 天 · 冷却 {settings?.cooldownDays ?? 7} 天
              </span>
            </div>
            <div className="table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>客户 / 公司与目的港</th>
                    <th>双归属（跟单 / 渠道）</th>
                    <th>WhatsApp (脱敏)</th>
                    <th>建材漏斗阶段</th>
                    <th>保护状态 / 上次跟进</th>
                    <th style={{ textAlign: 'right' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredList.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                        当前视图下暂无客户记录
                      </td>
                    </tr>
                  ) : (
                    filteredList.map((cust) => {
                      const stageMeta = PIPELINE_STAGES.find((s) => s.stage === cust.stage) || PIPELINE_STAGES[0];
                      const revealed = revealedContacts[cust.id];
                      const idleDays = daysSince(cust.lastFollowAt);
                      const cooldownDaysLeft = cust.cooldownUntil ? daysUntil(cust.cooldownUntil) : 0;
                      const isInCooldown =
                        cust.poolStatus === 'public' &&
                        cust.droppedFromStaffId === activeStaffId &&
                        cooldownDaysLeft > 0;

                      return (
                        <tr key={cust.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <strong>{cust.name}</strong>
                              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                                {cust.customerCode}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                              {cust.companyName || '个人/别墅工程'}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                              {cust.country} · {cust.destinationPort} · {(cust.preferredCategories || []).join('/')}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12.5 }}>
                              跟单：
                              <strong>
                                {cust.poolStatus === 'public' ? '公海待领' : cust.salesOwnerName || '未指派'}
                              </strong>
                              {cust.coSalesOwnerName && (
                                <span className="badge badge-blue" style={{ marginLeft: 5 }}>
                                  联合:{cust.coSalesOwnerName} ({cust.splitRatio})
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                              渠道：
                              <span
                                className={`badge ${
                                  cust.channelOwnerType === 'dealer'
                                    ? 'badge-orange'
                                    : cust.channelOwnerType === 'referral'
                                    ? 'badge-green'
                                    : 'badge-slate'
                                }`}
                              >
                                {cust.channelOwnerName || '总部投流'}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className="mono" style={{ fontSize: 12.5 }}>
                                {revealed
                                  ? revealed.whatsapp
                                  : maskEnabled || cust.poolStatus === 'public'
                                  ? maskPhoneDisplay(cust.whatsapp)
                                  : cust.whatsapp}
                              </span>
                              {cust.poolStatus === 'private' && !revealed && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '2px 6px' }}
                                  title="点击查看完整号码（强制记录安全审计日志）"
                                  onClick={() => handleRevealContact(cust)}
                                >
                                  <Eye size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td>
                            <span
                              className="badge"
                              style={{ background: `${stageMeta.color}18`, color: stageMeta.color }}
                            >
                              {stageMeta.stage}. {stageMeta.shortName}
                            </span>
                            <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                              预估 {formatUsd(cust.estimatedValueUsd)}
                            </div>
                          </td>
                          <td>
                            {cust.permanentProtected ? (
                              <span className="badge badge-green">
                                <Lock size={11} /> 已付订金 · 永久保护
                              </span>
                            ) : cust.poolStatus === 'public' ? (
                              isInCooldown ? (
                                <span className="badge badge-red">冷却期剩 {cooldownDaysLeft} 天</span>
                              ) : (
                                <span className="badge badge-blue">公海可领取</span>
                              )
                            ) : cust.followUpWarning ? (
                              <span className="badge badge-amber">
                                <Clock size={11} /> {idleDays} 天未跟 · 预警
                              </span>
                            ) : (
                              <span className="badge badge-slate">{idleDays} 天前跟进</span>
                            )}
                            {cust.dealerLockUntil && (
                              <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                                经销商锁客至 {formatDateShort(cust.dealerLockUntil)}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              {cust.poolStatus === 'public' ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={busy || isInCooldown}
                                  onClick={() => handleClaimPublic(cust.id)}
                                >
                                  <UserCheck size={12} /> {isInCooldown ? '冷却期内' : '一键领取'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline"
                                  onClick={() => setSelectedCustomer(cust)}
                                >
                                  全景档案 / 跟进
                                </button>
                              )}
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
        </>
      )}

      {/* Customer 360° Slide-Over Drawer */}
      {activeCustomerObj && (
        <div className="drawer-backdrop" onClick={() => setSelectedCustomer(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {activeCustomerObj.name}
                  <span className="badge badge-slate mono">{activeCustomerObj.customerCode}</span>
                </h3>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  {activeCustomerObj.companyName} · {activeCustomerObj.country} ({activeCustomerObj.destinationPort})
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedCustomer(null)}>
                关闭
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Dual Ownership & Quick WhatsApp Card */}
              <div className="card" style={{ background: 'var(--surface-subtle)' }}>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>跟单归属（内部业务员）</div>
                      <div style={{ fontWeight: 700 }}>
                        {activeCustomerObj.salesOwnerName || '公海'}
                        {activeCustomerObj.coSalesOwnerName && (
                          <span style={{ color: 'var(--primary)', marginLeft: 6 }}>
                            + 联合跟单：{activeCustomerObj.coSalesOwnerName} ({activeCustomerObj.splitRatio})
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>渠道归属（经销商/老客/投流）</div>
                      <div style={{ fontWeight: 700, color: '#b45309' }}>{activeCustomerObj.channelOwnerName}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 10, borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>WhatsApp 联系方式</div>
                      <div className="mono" style={{ fontWeight: 700 }}>
                        {revealedContacts[activeCustomerObj.id]
                          ? revealedContacts[activeCustomerObj.id].whatsapp
                          : maskPhoneDisplay(activeCustomerObj.whatsapp)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {!revealedContacts[activeCustomerObj.id] ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => handleRevealContact(activeCustomerObj)}
                        >
                          <Eye size={13} /> 查看完整号码（审计留痕）
                        </button>
                      ) : (
                        <a
                          href={revealedContacts[activeCustomerObj.id].waLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-success"
                          style={{ textDecoration: 'none' }}
                        >
                          <MessageCircle size={13} /> wa.me 一键唤起 WhatsApp
                        </a>
                      )}
                      {!activeCustomerObj.permanentProtected && role !== 'dealer' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => handleReleasePublic(activeCustomerObj)}
                        >
                          释放回公海
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Pipeline Stage Selector */}
              {role !== 'dealer' && (
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 8 }}>
                    建材商机阶段（点击切换）
                  </label>
                  <div className="chip-group">
                    {PIPELINE_STAGES.map((st) => (
                      <button
                        key={st.stage}
                        type="button"
                        className={`chip ${activeCustomerObj.stage === st.stage ? 'selected' : ''}`}
                        onClick={() => handleUpdateStage(activeCustomerObj, st.stage)}
                      >
                        {st.stage}. {st.shortName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Follow-up Form */}
              {role !== 'dealer' && (
                <form className="card" onSubmit={handleAddFollowUp}>
                  <div className="card-header" style={{ padding: '12px 16px' }}>
                    <h3 style={{ fontSize: 13.5 }}>写新跟进记录（自动重置公海超期计时）</h3>
                  </div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="form-grid">
                      <div className="form-field">
                        <label>沟通方式</label>
                        <select className="select" value={fuType} onChange={(e) => setFuType(e.target.value as FollowUp['type'])}>
                          <option value="whatsapp">WhatsApp 沟通</option>
                          <option value="showroom_visit">佛山展厅邀约/选品</option>
                          <option value="quote">发送报价单 / 议价</option>
                          <option value="sample">寄样 / 拍视频验货</option>
                          <option value="call">国际电话</option>
                        </select>
                      </div>
                      <div className="form-field">
                        <label>下次跟进日期</label>
                        <input type="date" className="input" value={fuNextDate} onChange={(e) => setFuNextDate(e.target.value)} />
                      </div>
                    </div>
                    <textarea
                      className="textarea"
                      required
                      placeholder="记录客户反馈的瓷砖/卫浴/灯具偏好、目标价格、装柜船期需求..."
                      value={fuContent}
                      onChange={(e) => setFuContent(e.target.value)}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                        <FileUp size={14} color="#64748b" />
                        <input
                          className="input"
                          style={{ padding: '6px 10px', fontSize: 12.5 }}
                          placeholder="附件名/WhatsApp截图说明（如：展厅选品清单.pdf）"
                          value={fuAttachLabel}
                          onChange={(e) => setFuAttachLabel(e.target.value)}
                        />
                      </div>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                        <Send size={13} /> 提交跟进
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Follow-up Timeline */}
              <div>
                <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 12 }}>
                  沟通时间轴 ({customerFollowUps.length})
                </h4>
                {customerFollowUps.length === 0 ? (
                  <p style={{ color: 'var(--ink-muted)', fontSize: 13 }}>暂无跟进记录，请尽快完成首跟避免超期掉公海。</p>
                ) : (
                  <div className="timeline">
                    {customerFollowUps.map((f) => (
                      <div className="timeline-item" key={f.id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                          <strong>
                            {f.staffName} ·{' '}
                            <span className="badge badge-slate">{f.type}</span>
                          </strong>
                          <span className="mono" style={{ color: 'var(--ink-muted)' }}>{formatDateTime(f.createdAt)}</span>
                        </div>
                        <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{f.content}</p>
                        {f.attachmentLabel && (
                          <div style={{ marginTop: 4 }}>
                            <span className="badge badge-blue">附件：{f.attachmentLabel}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Customer Modal with Multi-Dim Dedup */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>多维强查重 & 录入新客户</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreateModal(false)}>关闭</button>
            </div>
            <form onSubmit={handleCreateCustomer}>
              <div className="modal-body">
                <div className="alert alert-info" style={{ marginBottom: 14 }}>
                  提交前建议点击“先全库强查重”：自动去空格、统一非洲区号，同步检索 WhatsApp、手机、邮箱、FB/Ins ID 与公司名。
                </div>

                {dedupResult && (
                  <div
                    className={`alert ${
                      dedupResult.status === 'blocked_private'
                        ? 'alert-danger'
                        : dedupResult.status === 'clear'
                        ? 'alert-success'
                        : 'alert-warning'
                    }`}
                    style={{ marginBottom: 14, flexDirection: 'column', gap: 8 }}
                  >
                    <div><strong>{dedupResult.message}</strong></div>
                    {dedupResult.status === 'blocked_private' && dedupResult.customerId && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        style={{ alignSelf: 'flex-start' }}
                        onClick={() => {
                          setShowCreateModal(false);
                          setAppealTarget({
                            customerId: dedupResult.customerId!,
                            customerName: dedupResult.customerName || formName,
                            maskedOwner: dedupResult.maskedOwnerName,
                          });
                        }}
                      >
                        <Scale size={13} /> 上传时间戳截图 · 发起撞单申诉
                      </button>
                    )}
                  </div>
                )}

                <div className="form-grid">
                  <div className="form-field">
                    <label>客户姓名 *</label>
                    <input className="input" required value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="如：Oluwaseun Bakare" />
                  </div>
                  <div className="form-field">
                    <label>公司 / 项目名称</label>
                    <input className="input" value={formCompany} onChange={(e) => setFormCompany(e.target.value)} placeholder="如：Ikoyi Luxury Residences" />
                  </div>
                  <div className="form-field">
                    <label>WhatsApp / 手机号 *</label>
                    <input className="input mono" required value={formWa} onChange={(e) => setFormWa(e.target.value)} placeholder="+234 803 882 4195" />
                  </div>
                  <div className="form-field">
                    <label>电子邮箱</label>
                    <input className="input" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} placeholder="buyer@company.ng" />
                  </div>
                  <div className="form-field">
                    <label>Facebook / Instagram ID</label>
                    <input className="input" value={formSocial} onChange={(e) => setFormSocial(e.target.value)} placeholder="fb.username / @ig_handle" />
                  </div>
                  <div className="form-field">
                    <label>预估订单金额 (USD)</label>
                    <input className="input mono" type="number" value={formEstValue} onChange={(e) => setFormEstValue(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>非洲目标国家</label>
                    <select
                      className="select"
                      value={formCountry}
                      onChange={(e) => {
                        setFormCountry(e.target.value);
                        const found = AFRICAN_MARKETS.find((m) => m.country === e.target.value);
                        if (found) setFormPort(found.ports[0]);
                      }}
                    >
                      {AFRICAN_MARKETS.map((m) => (
                        <option key={m.country} value={m.country}>{m.country}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>非洲目的港</label>
                    <select className="select" value={formPort} onChange={(e) => setFormPort(e.target.value)}>
                      {(AFRICAN_MARKETS.find((m) => m.country === formCountry)?.ports || ['Lagos']).map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>渠道归属类型</label>
                    <select
                      className="select"
                      value={formChannelType}
                      onChange={(e) => setFormChannelType(e.target.value as Customer['channelOwnerType'])}
                    >
                      <option value="hq_ads">总部 FB/Ins 社媒投流</option>
                      <option value="referral">老客户转介（自动校验老客归属）</option>
                      <option value="dealer">外部区域经销商带客</option>
                      <option value="organic">自主开发 / 展会</option>
                    </select>
                  </div>
                  {formChannelType === 'dealer' && (
                    <div className="form-field">
                      <label>关联合作经销商</label>
                      <select className="select" value={formDealerId} onChange={(e) => setFormDealerId(e.target.value)}>
                        <option value="">请选择经销商</option>
                        {dealers.map((d) => (
                          <option key={d.id} value={d.id}>{d.name} ({d.country})</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {formChannelType === 'referral' && (
                    <div className="form-field">
                      <label>关联推荐老客户</label>
                      <select className="select" value={formReferrerId} onChange={(e) => setFormReferrerId(e.target.value)}>
                        <option value="">请选择推荐人老客</option>
                        {customers.filter((c) => c.poolStatus === 'private').map((c) => (
                          <option key={c.id} value={c.id}>{c.name}（原跟单：{c.salesOwnerName}）</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-field full">
                    <label>意向建材品类</label>
                    <div className="chip-group">
                      {BUILDING_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`chip ${formCats.includes(cat) ? 'selected' : ''}`}
                          onClick={() =>
                            setFormCats((prev) => (prev.includes(cat) ? prev.filter((x) => x !== cat) : [...prev, cat]))
                          }
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="form-field full">
                    <label>首次沟通备注（填写即自动完成首跟）</label>
                    <textarea className="textarea" value={formInitialNote} onChange={(e) => setFormInitialNote(e.target.value)} placeholder="记录客户需求详情、预算、预计装柜时间..." />
                  </div>
                </div>
              </div>
              <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={busy || (!formWa && !formEmail && !formSocial && !formCompany)}
                  onClick={() => handleRunDedup(false)}
                >
                  <ShieldAlert size={14} /> 先全库强查重
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-outline" onClick={() => setShowCreateModal(false)}>取消</button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={busy || dedupResult?.status === 'blocked_private'}
                  >
                    {busy ? '校验建档中...' : '确认建档并锁定私海'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collision Appeal Modal */}
      {appealTarget && (
        <div className="modal-backdrop" onClick={() => setAppealTarget(null)}>
          <div className="modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>发起撞单申诉：{appealTarget.customerName}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAppealTarget(null)}>关闭</button>
            </div>
            <form onSubmit={handleSubmitAppeal}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="alert alert-warning">
                  原归属人（脱敏）：<strong>{appealTarget.maskedOwner || '已隐藏'}</strong>。请提交您首次联系的带时间戳聊天记录说明，主管将在后台公正仲裁。
                </div>
                <div className="form-field">
                  <label>聊天截图 / 展厅接待时间戳 *</label>
                  <input className="input mono" required value={appealTimestamp} onChange={(e) => setAppealTimestamp(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>举证说明与申诉诉求 *</label>
                  <textarea
                    className="textarea"
                    required
                    placeholder="例如：我在展厅全程接待客户 3 小时并已添加 WhatsApp 发送图册，申请主管核实时间线或设为联合跟单..."
                    value={appealSummary}
                    onChange={(e) => setAppealSummary(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setAppealTarget(null)}>取消</button>
                <button type="submit" className="btn btn-danger" disabled={busy}>提交主管仲裁</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manager Arbitration Modal */}
      {arbDispute && (
        <div className="modal-backdrop" onClick={() => setArbDispute(null)}>
          <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>主管撞单仲裁：{arbDispute.customerName}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArbDispute(null)}>关闭</button>
            </div>
            <form onSubmit={handleArbitrate}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="alert alert-info">
                  原归属：<strong>{arbDispute.existingOwnerName}</strong> vs 申诉人：<strong>{arbDispute.appellantStaffName}</strong>
                  <br />
                  举证：{arbDispute.evidenceSummary}
                </div>
                <div className="form-field">
                  <label>仲裁裁定方案</label>
                  <select className="select" value={arbDecision} onChange={(e) => setArbDecision(e.target.value as 'upheld' | 'reassigned' | 'joint_split')}>
                    <option value="upheld">维持原判（仍归原业务员独享）</option>
                    <option value="reassigned">变更归属（划转给申诉人跟进）</option>
                    <option value="joint_split">设为联合跟单（按比例拆分业绩）</option>
                  </select>
                </div>
                {arbDecision === 'joint_split' && (
                  <div className="form-field">
                    <label>业绩拆分比例（主跟单 / 副跟单）</label>
                    <select className="select" value={arbRatio} onChange={(e) => setArbRatio(e.target.value)}>
                      <option value="50% / 50%">50% / 50% 均分</option>
                      <option value="60% / 40%">60% / 40%</option>
                      <option value="70% / 30%">70% / 30%</option>
                    </select>
                  </div>
                )}
                <div className="form-field">
                  <label>仲裁理由备注（记入审计日志）</label>
                  <textarea className="textarea" required value={arbNote} onChange={(e) => setArbNote(e.target.value)} placeholder="说明核验 WhatsApp/展厅记录后的裁定依据..." />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setArbDispute(null)}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>确认裁定并生效</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
