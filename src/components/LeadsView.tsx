import React, { useState } from 'react';
import {
  Inbox,
  Upload,
  Plus,
  RefreshCw,
  UserPlus,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
} from 'lucide-react';
import { AFRICAN_MARKETS, BUILDING_CATEGORIES, Lead, RoleType, TeamMember } from '../types';
import { apiRequest } from '../api';
import { formatDateTime, maskPhoneDisplay, parseCsvLeads } from '../utils/format';

interface Props {
  role: RoleType;
  activeStaffId: string;
  leads: Lead[];
  teamMembers: TeamMember[];
  maskPhones: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const SOURCE_LABELS: Record<Lead['source'], string> = {
  facebook: 'Facebook 投流',
  instagram: 'Instagram 投流',
  referral: '老客户转介',
  dealer_report: '经销商手动报备',
  dealer_form: '经销商专属表单',
  manual: '手动录入',
};

const SAMPLE_CSV = `姓名,公司名,WhatsApp,国家,来源,采购品类,备注
Musa Abdullahi,Kano Grand Mall,+234 806 551 7721,尼日利亚 (Nigeria),facebook,瓷砖|卫浴,FB 留资：新建商场需要 2x40HQ 工程瓷砖
Beatrice Otieno,Mombasa Coastal Villas,+254 718 442 910,肯尼亚 (Kenya),instagram,灯具|定制柜/软装,IG 广告私信：海景别墅整体灯具与软装定制`;

export const LeadsView: React.FC<Props> = ({
  role,
  activeStaffId,
  leads,
  teamMembers,
  maskPhones,
  onRefresh,
  onToast,
}) => {
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [assignModalLead, setAssignModalLead] = useState<Lead | null>(null);
  const [invalidModalLead, setInvalidModalLead] = useState<Lead | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [invalidReason, setInvalidReason] = useState('空号 / 联系不上');
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [busy, setBusy] = useState(false);

  // Add lead form state
  const [customerName, setCustomerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [country, setCountry] = useState(AFRICAN_MARKETS[0].country);
  const [source, setSource] = useState<Lead['source']>('facebook');
  const [categories, setCategories] = useState<string[]>(['瓷砖', '卫浴']);
  const [notes, setNotes] = useState('');

  const canAssign = role === 'boss' || role === 'manager';
  const activeSales = teamMembers.filter((m) => m.role === 'sales' && m.active);

  const visibleLeads = leads
    .filter((l) => {
      if (role === 'sales') {
        return l.assignedStaffId === activeStaffId || l.status === 'unassigned';
      }
      return true;
    })
    .filter((l) => (filterStatus === 'all' ? true : l.status === filterStatus))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const market = AFRICAN_MARKETS.find((m) => m.country === country) || AFRICAN_MARKETS[0];
      await apiRequest('/api/leads', {
        method: 'POST',
        body: {
          source,
          customerName: customerName.trim(),
          companyName: companyName.trim(),
          whatsapp: whatsapp.trim(),
          country,
          destinationPort: market.ports[0],
          categories,
          channelOwnerName: SOURCE_LABELS[source],
          notes: notes.trim(),
        },
      });
      await onRefresh();
      setShowAddModal(false);
      setCustomerName('');
      setCompanyName('');
      setWhatsapp('');
      setNotes('');
      onToast('新线索已进入公共线索池，等待主管分配或自动轮询。', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '录入线索失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCsvImport = async () => {
    const parsed = parseCsvLeads(csvText);
    if (!parsed.length) {
      onToast('未解析到有效 CSV 行，请检查格式。', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ imported: number; duplicatesRouted: number }>('/api/leads/import', {
        method: 'POST',
        body: { rows: parsed },
      });
      await onRefresh();
      setShowImportModal(false);
      onToast(
        `批量导入完成：新增 ${res.imported} 条公共线索，自动查重过滤已有老客 ${res.duplicatesRouted} 条。`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '批量导入失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (leadId: string, mode: 'round_robin' | 'manual', staffId?: string) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ assignedStaffName: string }>(`/api/leads/${leadId}/assign`, {
        method: 'POST',
        body: { mode, staffId },
      });
      await onRefresh();
      setAssignModalLead(null);
      onToast(`线索已${mode === 'round_robin' ? '自动轮询' : '手动'}派发给「${res.assignedStaffName}」`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '分配失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (lead: Lead) => {
    setBusy(true);
    try {
      await apiRequest(`/api/leads/${lead.id}/convert`, { method: 'POST' });
      await onRefresh();
      onToast(`线索「${lead.customerName}」已通过全库查重，成功转为正式私海客户！`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '转化客户失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkInvalid = async () => {
    if (!invalidModalLead) return;
    setBusy(true);
    try {
      await apiRequest(`/api/leads/${invalidModalLead.id}/invalid`, {
        method: 'PATCH',
        body: { invalidReason },
      });
      await onRefresh();
      setInvalidModalLead(null);
      onToast('已标记为无效线索并退回归档。', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <div className="chip-group">
            {[
              { id: 'all', label: `全部线索 (${leads.length})` },
              { id: 'unassigned', label: `待分配 (${leads.filter((l) => l.status === 'unassigned').length})` },
              { id: 'assigned', label: `待接单转化 (${leads.filter((l) => l.status === 'assigned').length})` },
              { id: 'converted', label: `已转正式客户 (${leads.filter((l) => l.status === 'converted').length})` },
              { id: 'invalid', label: `无效退回 (${leads.filter((l) => l.status === 'invalid').length})` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip ${filterStatus === item.id ? 'selected' : ''}`}
                onClick={() => setFilterStatus(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={() => setShowImportModal(true)}>
            <Upload size={15} /> FB/Ins 广告表批量导入
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShowAddModal(true)}>
            <Plus size={15} /> 录入新线索
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>
            <Inbox size={16} color="#1d4ed8" /> 多渠道线索池与统一分配中心
          </h3>
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            支持 Facebook / Instagram 导入、老客转介与经销商专属链接自动入池
          </span>
        </div>
        <div className="table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <th>客户 / 公司</th>
                <th>来源渠道</th>
                <th>国家与品类</th>
                <th>WhatsApp (脱敏)</th>
                <th>分配状态 / 跟单人</th>
                <th>入池时间</th>
                <th style={{ textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {visibleLeads.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
                    暂无符合条件的线索记录
                  </td>
                </tr>
              ) : (
                visibleLeads.map((lead) => (
                  <tr key={lead.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{lead.customerName}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{lead.companyName || '个人/别墅业主'}</div>
                      {lead.notes && (
                        <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 3, maxWidth: 260 }}>
                          {lead.notes}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          lead.channelOwnerType === 'dealer'
                            ? 'badge-orange'
                            : lead.source === 'facebook'
                            ? 'badge-blue'
                            : 'badge-amber'
                        }`}
                      >
                        {SOURCE_LABELS[lead.source]}
                      </span>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                        {lead.channelOwnerName}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{lead.country}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {(lead.categories || []).join(' · ')}
                      </div>
                    </td>
                    <td className="mono">{maskPhones ? maskPhoneDisplay(lead.whatsapp) : lead.whatsapp}</td>
                    <td>
                      {lead.status === 'unassigned' && <span className="badge badge-amber">待主管分配</span>}
                      {lead.status === 'assigned' && (
                        <div>
                          <span className="badge badge-blue">已指派：{lead.assignedStaffName}</span>
                          {lead.acceptDeadlineAt && (
                            <div style={{ fontSize: 11, color: '#c2410c', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>
                              <Clock size={11} /> 截止 {formatDateTime(lead.acceptDeadlineAt)}
                            </div>
                          )}
                        </div>
                      )}
                      {lead.status === 'converted' && (
                        <span className="badge badge-green">
                          <CheckCircle2 size={11} /> 已转私海 ({lead.assignedStaffName})
                        </span>
                      )}
                      {lead.status === 'invalid' && (
                        <div>
                          <span className="badge badge-slate">
                            <XCircle size={11} /> 无效退回
                          </span>
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{lead.invalidReason}</div>
                        </div>
                      )}
                    </td>
                    <td className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {formatDateTime(lead.createdAt)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {lead.status === 'unassigned' && canAssign && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={busy}
                              onClick={() => handleAssign(lead.id, 'round_robin')}
                            >
                              <RefreshCw size={12} /> 自动轮询
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              disabled={busy}
                              onClick={() => {
                                setAssignModalLead(lead);
                                setSelectedStaffId(activeSales[0]?.id || '');
                              }}
                            >
                              <UserPlus size={12} /> 手动指派
                            </button>
                          </>
                        )}
                        {(lead.status === 'assigned' || (lead.status === 'unassigned' && !canAssign)) && (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm btn-success"
                              disabled={busy}
                              onClick={() => handleConvert(lead)}
                            >
                              <Sparkles size={12} /> 转为正式客户
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              disabled={busy}
                              onClick={() => setInvalidModalLead(lead)}
                            >
                              无效退回
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Lead Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>录入公共社媒 / 转介新线索</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAddModal(false)}>
                关闭
              </button>
            </div>
            <form onSubmit={handleAddLead}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label>客户姓名 *</label>
                    <input className="input" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="如：Chinedu Okafor" />
                  </div>
                  <div className="form-field">
                    <label>公司 / 项目名称</label>
                    <input className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="如：Lagos Golden Plaza" />
                  </div>
                  <div className="form-field">
                    <label>WhatsApp / 手机号 *</label>
                    <input className="input mono" required value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+234 803 123 4567" />
                  </div>
                  <div className="form-field">
                    <label>获客来源</label>
                    <select className="select" value={source} onChange={(e) => setSource(e.target.value as Lead['source'])}>
                      <option value="facebook">Facebook 投流</option>
                      <option value="instagram">Instagram 投流</option>
                      <option value="referral">老客户转介</option>
                      <option value="manual">其他手动录入</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>非洲目标国家</label>
                    <select className="select" value={country} onChange={(e) => setCountry(e.target.value)}>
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
                          key={cat}
                          type="button"
                          className={`chip ${categories.includes(cat) ? 'selected' : ''}`}
                          onClick={() =>
                            setCategories((prev) => (prev.includes(cat) ? prev.filter((x) => x !== cat) : [...prev, cat]))
                          }
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="form-field full">
                    <label>线索需求备注</label>
                    <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="记录客户预算、所需建材型号或预计来华看展厅时间..." />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowAddModal(false)}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? '保存中...' : '保存入线索池'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Batch Import Modal */}
      {showImportModal && (
        <div className="modal-backdrop" onClick={() => setShowImportModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Facebook / Instagram 广告线索 CSV 批量导入</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowImportModal(false)}>关闭</button>
            </div>
            <div className="modal-body">
              <div className="alert alert-info" style={{ marginBottom: 14 }}>
                系统导入时将自动标准化非洲区号并与全库客户强查重，已存在老客将被自动拦截去重，不重复派发。
              </div>
              <div className="form-field">
                <label>粘贴 CSV 表格内容（列顺序：姓名,公司名,WhatsApp,国家,来源,品类,备注）</label>
                <textarea
                  className="textarea mono"
                  style={{ minHeight: 160, fontSize: 12 }}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setShowImportModal(false)}>取消</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={handleCsvImport}>
                <Upload size={14} /> {busy ? '查重导入中...' : '执行查重并批量导入'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Assign Modal */}
      {assignModalLead && (
        <div className="modal-backdrop" onClick={() => setAssignModalLead(null)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>手动指派线索：{assignModalLead.customerName}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAssignModalLead(null)}>关闭</button>
            </div>
            <div className="modal-body">
              <div className="form-field">
                <label>选择承接业务员（按非洲区域/语种匹配）</label>
                <select className="select" value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)}>
                  {activeSales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.staffCode}) — {s.regionFocus} [{s.language}]
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setAssignModalLead(null)}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !selectedStaffId}
                onClick={() => handleAssign(assignModalLead.id, 'manual', selectedStaffId)}
              >
                确认指派
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invalid Lead Modal */}
      {invalidModalLead && (
        <div className="modal-backdrop" onClick={() => setInvalidModalLead(null)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>标记无效线索：{invalidModalLead.customerName}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInvalidModalLead(null)}>关闭</button>
            </div>
            <div className="modal-body">
              <div className="form-field">
                <label>无效退回原因</label>
                <select className="select" value={invalidReason} onChange={(e) => setInvalidReason(e.target.value)}>
                  <option value="空号 / 联系不上">空号 / 联系不上</option>
                  <option value="非目标非洲市场 / 预算过低">非目标非洲市场 / 预算过低</option>
                  <option value="同行套价 / 广告垃圾消息">同行套价 / 广告垃圾消息</option>
                  <option value="暂无明确建材采购计划">暂无明确建材采购计划</option>
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline" onClick={() => setInvalidModalLead(null)}>取消</button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={handleMarkInvalid}>
                确认标记无效
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
