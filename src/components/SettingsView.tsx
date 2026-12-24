import React, { useEffect, useState } from 'react';
import {
  Settings,
  Users,
  Shield,
  HardDriveDownload,
  Save,
  UserX,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { AuditLog, CommissionType, Customer, ROLE_META, RoleType, SystemSettings, TeamMember } from '../types';
import { apiRequest } from '../api';
import { formatDateTime } from '../utils/format';

interface Props {
  role: RoleType;
  settings: SystemSettings | null;
  teamMembers: TeamMember[];
  customers: Customer[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const SettingsView: React.FC<Props> = ({
  role,
  settings,
  teamMembers,
  customers,
  auditLogs,
  onRefresh,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'rules' | 'team' | 'audit'>('rules');
  const [busy, setBusy] = useState(false);

  // Editable business rules
  const [companyName, setCompanyName] = useState(settings?.companyName || '恒建通一站式建材外贸有限公司');
  const [privatePoolLimit, setPrivatePoolLimit] = useState(settings?.privatePoolLimit ?? 100);
  const [firstFollowDays, setFirstFollowDays] = useState(settings?.firstFollowDays ?? 3);
  const [inactiveDropDays, setInactiveDropDays] = useState(settings?.inactiveDropDays ?? 15);
  const [warningBeforeDropDays, setWarningBeforeDropDays] = useState(settings?.warningBeforeDropDays ?? 3);
  const [cooldownDays, setCooldownDays] = useState(settings?.cooldownDays ?? 7);
  const [depositPermanentProtect, setDepositPermanentProtect] = useState(settings?.depositPermanentProtect !== false);
  const [dealerLockDays, setDealerLockDays] = useState(settings?.dealerLockDays ?? 180);
  const [defaultCommissionType, setDefaultCommissionType] = useState<CommissionType>(settings?.defaultCommissionType || 'revenue_pct');
  const [defaultCommissionRate, setDefaultCommissionRate] = useState(settings?.defaultCommissionRate ?? 5);
  const [maskPhoneNumbers, setMaskPhoneNumbers] = useState(settings?.maskPhoneNumbers !== false);
  const [watermarkEnabled, setWatermarkEnabled] = useState(settings?.watermarkEnabled !== false);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(settings?.autoBackupEnabled !== false);
  const [backupTime, setBackupTime] = useState(settings?.backupTime || '03:00');
  const [leadAssignTimeoutHours, setLeadAssignTimeoutHours] = useState(settings?.leadAssignTimeoutHours ?? 24);

  // Add staff modal
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stRole, setStRole] = useState<TeamMember['role']>('sales');
  const [stDept, setStDept] = useState('非洲外贸一部');
  const [stRegion, setStRegion] = useState('西非 / 尼日利亚');

  // Offboarding handover modal
  const [handoverMember, setHandoverMember] = useState<TeamMember | null>(null);
  const [handoverTargetId, setHandoverTargetId] = useState('');

  useEffect(() => {
    if (!settings) return;
    setCompanyName(settings.companyName);
    setPrivatePoolLimit(settings.privatePoolLimit);
    setFirstFollowDays(settings.firstFollowDays);
    setInactiveDropDays(settings.inactiveDropDays);
    setWarningBeforeDropDays(settings.warningBeforeDropDays);
    setCooldownDays(settings.cooldownDays);
    setDepositPermanentProtect(settings.depositPermanentProtect);
    setDealerLockDays(settings.dealerLockDays);
    setDefaultCommissionType(settings.defaultCommissionType);
    setDefaultCommissionRate(settings.defaultCommissionRate);
    setMaskPhoneNumbers(settings.maskPhoneNumbers);
    setWatermarkEnabled(settings.watermarkEnabled);
    setAutoBackupEnabled(settings.autoBackupEnabled);
    setBackupTime(settings.backupTime);
    setLeadAssignTimeoutHours(settings.leadAssignTimeoutHours);
  }, [settings]);

  const isBoss = role === 'boss';

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBoss) {
      onToast('仅老板/超级管理员可修改公司全局业务规则。', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: {
          companyName: companyName.trim(),
          privatePoolLimit: Number(privatePoolLimit),
          firstFollowDays: Number(firstFollowDays),
          inactiveDropDays: Number(inactiveDropDays),
          warningBeforeDropDays: Number(warningBeforeDropDays),
          cooldownDays: Number(cooldownDays),
          depositPermanentProtect,
          dealerLockDays: Number(dealerLockDays),
          defaultCommissionType,
          defaultCommissionRate: Number(defaultCommissionRate),
          maskPhoneNumbers,
          watermarkEnabled,
          autoBackupEnabled,
          backupTime,
          leadAssignTimeoutHours: Number(leadAssignTimeoutHours),
        },
      });
      await onRefresh();
      onToast('全局公海/防撞单/经销商分成与安全策略配置已即时生效！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '保存配置失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/team', {
        method: 'POST',
        body: {
          name: stName.trim(),
          email: stEmail.trim(),
          role: stRole,
          department: stDept.trim(),
          regionFocus: stRegion.trim(),
        },
      });
      await onRefresh();
      setShowAddStaff(false);
      setStName('');
      setStEmail('');
      onToast('新成员已加入组织架构并分配 RBAC 角色权限。', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '新增员工失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverMember || !handoverTargetId) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ handedOverCount: number }>(`/api/team/${handoverMember.id}/handover`, {
        method: 'POST',
        body: { toStaffId: handoverTargetId },
      });
      await onRefresh();
      setHandoverMember(null);
      onToast(`已禁用「${handoverMember.name}」账号，并将名下 ${res.handedOverCount} 位客户一键批量交接完成！`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '离职交接失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReactivateStaff = async (member: TeamMember) => {
    try {
      await apiRequest(`/api/team/${member.id}/reactivate`, { method: 'PATCH' });
      await onRefresh();
      onToast(`已重新启用账号「${member.name}」。`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{ totalDocs: number; snapshot: unknown }>('/api/system/backup', {
        method: 'POST',
      });
      await onRefresh();
      const blob = new Blob([JSON.stringify(res.snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hengjiantong_crm_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast(`全量加密备份包生成成功（共 ${res.totalDocs} 条业务记录），已下载至本地并记录审计日志。`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '生成备份失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResetDemo = async () => {
    if (!window.confirm('确定要重置为初始非洲建材 CRM 演示数据吗？现有测试修改将被还原。')) return;
    setBusy(true);
    try {
      await apiRequest('/api/workspace/bootstrap', { method: 'POST', body: { forceReset: true } });
      await onRefresh();
      onToast('演示数据已完整还原！', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '重置失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="tabs">
        <button type="button" className={`tab-btn ${subTab === 'rules' ? 'active' : ''}`} onClick={() => setSubTab('rules')}>
          <Settings size={15} /> 公海与经销商规则配置中心
        </button>
        <button type="button" className={`tab-btn ${subTab === 'team' ? 'active' : ''}`} onClick={() => setSubTab('team')}>
          <Users size={15} /> 组织架构 RBAC 与离职交接 ({teamMembers.length})
        </button>
        <button type="button" className={`tab-btn ${subTab === 'audit' ? 'active' : ''}`} onClick={() => setSubTab('audit')}>
          <Shield size={15} /> 防泄密安全审计日志与备份 ({auditLogs.length})
        </button>
      </div>

      {/* Tab 1: Configurable Rules */}
      {subTab === 'rules' && (
        <form onSubmit={handleSaveRules} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {!isBoss && (
            <div className="alert alert-warning">
              当前为非老板角色，以下后台业务规则处于只读查看模式；如需修改请切换至「老板 / 超级管理员」视图。
            </div>
          )}
          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <h3>一、公海 / 私海自动流转规则（后台随时可调）</h3>
              </div>
              <div className="card-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>企业主体名称</label>
                    <input className="input" disabled={!isBoss} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>每人私海未成交上限（人）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={privatePoolLimit} onChange={(e) => setPrivatePoolLimit(Number(e.target.value))} />
                  </div>
                  <div className="form-field">
                    <label>新客首跟时限（天未跟掉公海）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={firstFollowDays} onChange={(e) => setFirstFollowDays(Number(e.target.value))} />
                  </div>
                  <div className="form-field">
                    <label>意向客连续未跟回收天数（天）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={inactiveDropDays} onChange={(e) => setInactiveDropDays(Number(e.target.value))} />
                  </div>
                  <div className="form-field">
                    <label>掉公海提前预警天数（天）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={warningBeforeDropDays} onChange={(e) => setWarningBeforeDropDays(Number(e.target.value))} />
                  </div>
                  <div className="form-field">
                    <label>掉公海原业务员冷却期（天）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={cooldownDays} onChange={(e) => setCooldownDays(Number(e.target.value))} />
                  </div>
                  <div className="form-field">
                    <label>线索派发接单超时（小时）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={leadAssignTimeoutHours} onChange={(e) => setLeadAssignTimeoutHours(Number(e.target.value))} />
                  </div>
                  <div className="form-field full">
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input type="checkbox" disabled={!isBoss} checked={depositPermanentProtect} onChange={(e) => setDepositPermanentProtect(e.target.checked)} />
                      <span>已付订金 / 成交客户自动开启「永久保护（永不掉公海）」</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3>二、经销商默认分成 & 数据防泄密策略</h3>
              </div>
              <div className="card-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label>经销商默认报备锁客期（天）</label>
                    <input className="input mono" type="number" disabled={!isBoss} value={dealerLockDays} onChange={(e) => setDealerLockDays(Number(e.target.value))} />
                  </div>
                  <div className="form-field">
                    <label>默认分成比例（%）</label>
                    <input className="input mono" type="number" step="0.5" disabled={!isBoss} value={defaultCommissionRate} onChange={(e) => setDefaultCommissionRate(Number(e.target.value))} />
                  </div>
                  <div className="form-field full">
                    <label>默认分成核算基数</label>
                    <select className="select" disabled={!isBoss} value={defaultCommissionType} onChange={(e) => setDefaultCommissionType(e.target.value as CommissionType)}>
                      <option value="revenue_pct">按订单实收货款百分比</option>
                      <option value="gross_margin_pct">按订单毛利百分比</option>
                      <option value="tiered">按阶梯业绩递增</option>
                      <option value="custom">单笔手工约定</option>
                    </select>
                  </div>
                  <div className="form-field full" style={{ gap: 10, paddingTop: 6 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input type="checkbox" disabled={!isBoss} checked={maskPhoneNumbers} onChange={(e) => setMaskPhoneNumbers(e.target.checked)} />
                      <span>全站列表自动脱敏隐藏 WhatsApp / 手机号中间 4 位（点击查看强制审计）</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input type="checkbox" disabled={!isBoss} checked={watermarkEnabled} onChange={(e) => setWatermarkEnabled(e.target.checked)} />
                      <span>开启全站动态防拍屏暗水印（叠加登录人姓名 + 工号 + 当日日期）</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input type="checkbox" disabled={!isBoss} checked={autoBackupEnabled} onChange={(e) => setAutoBackupEnabled(e.target.checked)} />
                      <span>开启每日凌晨本地主机定时加密备份（计划时间：{backupTime}）</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {isBoss && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={handleResetDemo}>
                <RotateCcw size={14} /> 重置为初始非洲建材演示数据
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Save size={15} /> {busy ? '保存生效中...' : '保存全局规则配置'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* Tab 2: Org Roster & Handover */}
      {subTab === 'team' && (
        <div className="card">
          <div className="card-header">
            <h3>内部 20 人组织架构、RBAC 角色与离职交接中心</h3>
            {isBoss && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setShowAddStaff(true)}>
                <Plus size={14} /> 新增员工账号
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>工号 / 姓名</th>
                  <th>部门与非洲市场分工</th>
                  <th>RBAC 权限角色</th>
                  <th>名下私海客户数</th>
                  <th>账号状态</th>
                  <th style={{ textAlign: 'right' }}>离职风控操作</th>
                </tr>
              </thead>
              <tbody>
                {teamMembers.map((m) => {
                  const custCount = customers.filter((c) => c.salesOwnerId === m.id && c.poolStatus === 'private').length;
                  const meta = ROLE_META[m.role];
                  return (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.name}</strong>{' '}
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{m.staffCode}</span>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{m.email}</div>
                      </td>
                      <td>
                        <div>{m.department}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{m.regionFocus}</div>
                      </td>
                      <td>
                        <span className="badge badge-blue">{meta.label}</span>
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>{custCount} 家</td>
                      <td>
                        {m.active ? <span className="badge badge-green">在职启用</span> : <span className="badge badge-red">已离职禁用</span>}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {isBoss && m.role !== 'boss' && m.active && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => {
                              setHandoverMember(m);
                              setHandoverTargetId(teamMembers.find((t) => t.id !== m.id && t.active && t.role === 'sales')?.id || '');
                            }}
                          >
                            <UserX size={13} /> 离职禁用并交接客户
                          </button>
                        )}
                        {isBoss && !m.active && (
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => handleReactivateStaff(m)}>
                            重新启用
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Security Audit Logs & Local Backup */}
      {subTab === 'audit' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <h3>私有化数据备份与安全防泄密审计中心</h3>
              {isBoss && (
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={handleDownloadBackup}>
                  <HardDriveDownload size={14} /> 立即生成并下载全量备份包 (.json)
                </button>
              )}
            </div>
            <div className="table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <th>发生时间</th>
                    <th>操作人 / 角色</th>
                    <th>安全事件类型</th>
                    <th>涉及对象</th>
                    <th>审计详情（服务端不可篡改记录）</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs
                    .slice()
                    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
                    .map((log) => (
                      <tr key={log.id}>
                        <td className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td>
                          <strong>{log.actorName}</strong>
                          <span className="badge badge-slate" style={{ marginLeft: 6 }}>{log.actorRole}</span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              ['DEDUP_BLOCK', 'EXPORT_DENIED'].includes(log.action)
                                ? 'badge-red'
                                : ['REVEAL_CONTACT', 'EXPORT_DATA'].includes(log.action)
                                ? 'badge-amber'
                                : 'badge-blue'
                            }`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{log.targetLabel || '—'}</td>
                        <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{log.detail}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Staff Modal */}
      {showAddStaff && (
        <div className="modal-backdrop" onClick={() => setShowAddStaff(false)}>
          <div className="modal-card" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>新增内部团队成员</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAddStaff(false)}>关闭</button>
            </div>
            <form onSubmit={handleAddStaff}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label>员工姓名 *</label>
                    <input className="input" required value={stName} onChange={(e) => setStName(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>企业邮箱 *</label>
                    <input className="input" type="email" required value={stEmail} onChange={(e) => setStEmail(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>分配 RBAC 角色</label>
                    <select className="select" value={stRole} onChange={(e) => setStRole(e.target.value as TeamMember['role'])}>
                      <option value="sales">内部业务员</option>
                      <option value="manager">销售主管</option>
                      <option value="merchandiser">跟单 / 仓储专员</option>
                      <option value="finance">财务人员</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label>所属部门</label>
                    <input className="input" value={stDept} onChange={(e) => setStDept(e.target.value)} />
                  </div>
                  <div className="form-field full">
                    <label>负责非洲区域 / 职责</label>
                    <input className="input" value={stRegion} onChange={(e) => setStRegion(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowAddStaff(false)}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>保存员工</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Offboarding Bulk Handover Modal */}
      {handoverMember && (
        <div className="modal-backdrop" onClick={() => setHandoverMember(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>员工离职禁用与客户一键交接：{handoverMember.name}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHandoverMember(null)}>关闭</button>
            </div>
            <form onSubmit={handleHandover}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="alert alert-danger">
                  执行后将立即禁用 <strong>{handoverMember.name}</strong> 的登录与轮询派单资格，并将其名下全部私海客户无缝转移给指定同事，杜绝离职带走客户。
                </div>
                <div className="form-field">
                  <label>选择接手客户的新跟单业务员 *</label>
                  <select className="select" required value={handoverTargetId} onChange={(e) => setHandoverTargetId(e.target.value)}>
                    {teamMembers
                      .filter((t) => t.id !== handoverMember.id && t.active && t.role === 'sales')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.staffCode} · {t.regionFocus})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setHandoverMember(null)}>取消</button>
                <button type="submit" className="btn btn-danger" disabled={busy}>确认禁用并批量交接</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
