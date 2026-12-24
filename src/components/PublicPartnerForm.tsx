import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Globe, MessageSquare, ShieldCheck, ArrowLeft } from 'lucide-react';
import { AFRICAN_MARKETS, BUILDING_CATEGORIES } from '../types';
import { apiRequest } from '../api';

interface PartnerMeta {
  dealerId: string;
  partnerCode: string;
  dealerName: string;
  country: string;
  region: string;
  status: string;
}

interface Props {
  partnerSlug: string;
  onExitPublic: () => void;
}

export const PublicPartnerForm: React.FC<Props> = ({ partnerSlug, onExitPublic }) => {
  const [partner, setPartner] = useState<PartnerMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState(AFRICAN_MARKETS[0].country);
  const [destinationPort, setDestinationPort] = useState(AFRICAN_MARKETS[0].ports[0]);
  const [categories, setCategories] = useState<string[]>(['瓷砖', '卫浴']);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<PartnerMeta>(`/api/public/partner/${encodeURIComponent(partnerSlug)}`, { requireAuth: false })
      .then((data) => {
        if (!active) return;
        setPartner(data);
        const market = AFRICAN_MARKETS.find((m) => m.country === data.country) || AFRICAN_MARKETS[0];
        setCountry(market.country);
        setDestinationPort(market.ports[0]);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message || '推广渠道链接无效');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [partnerSlug]);

  const toggleCategory = (cat: string) => {
    setCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/public/partner-lead', {
        method: 'POST',
        requireAuth: false,
        body: {
          partnerSlug,
          customerName,
          companyName,
          whatsapp,
          email,
          country,
          destinationPort,
          categories,
          notes,
        },
      });
      setSubmittedMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMarket = AFRICAN_MARKETS.find((m) => m.country === country) || AFRICAN_MARKETS[0];

  return (
    <div className="public-page">
      <div className="public-card">
        <div className="public-hero">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <span className="badge" style={{ background: 'rgba(255,255,255,0.18)', color: '#fff' }}>
              <Building2 size={13} /> One-Stop Building Materials Export · Foshan Showroom
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.14)', color: '#fff' }}
              onClick={onExitPublic}
            >
              <ArrowLeft size={13} /> 返回 CRM 后台
            </button>
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 6 }}>
            Factory-Direct Tiles, Sanitary Ware & Lighting Quote
          </h1>
          <p style={{ fontSize: 13.5, opacity: 0.88 }}>
            一站式非洲建材出口选品与整柜报价通道 · 佛山展厅直供 · 门到港装柜服务
          </p>
          {partner && (
            <div
              style={{
                marginTop: 14,
                padding: '10px 14px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.12)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
              }}
            >
              <ShieldCheck size={16} />
              <span>
                Authorized Partner Channel / 授权合作渠道：<strong>{partner.dealerName}</strong> ({partner.partnerCode})
              </span>
            </div>
          )}
        </div>

        <div style={{ padding: 28 }}>
          {loading ? (
            <p style={{ color: 'var(--ink-muted)', textAlign: 'center', padding: 24 }}>正在校验经销商专属推广通道...</p>
          ) : error && !partner ? (
            <div className="alert alert-danger">{error}</div>
          ) : submittedMsg ? (
            <div style={{ textAlign: 'center', padding: '20px 8px' }}>
              <CheckCircle2 size={48} color="#059669" style={{ margin: '0 auto 12px' }} />
              <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>询盘提交成功 / Inquiry Submitted!</h2>
              <p style={{ color: 'var(--ink-secondary)', marginBottom: 18 }}>{submittedMsg}</p>
              <div className="alert alert-success" style={{ textAlign: 'left', marginBottom: 18 }}>
                系统已自动通过专属参数 <code className="mono">?partner_id={partnerSlug}</code> 锁定渠道归属为{' '}
                <strong>{partner?.dealerName}</strong>，并同步进入总部线索池。
              </div>
              <button type="button" className="btn btn-primary" onClick={onExitPublic}>
                返回 CRM 查看已入库线索
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {error && (
                <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                  {error}
                </div>
              )}
              <div className="form-grid">
                <div className="form-field">
                  <label>Full Name / 您的姓名 *</label>
                  <input
                    className="input"
                    required
                    placeholder="e.g. Ibrahim Adewale"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label>Company / Project Name / 公司或项目名</label>
                  <input
                    className="input"
                    placeholder="e.g. Victoria Estates Development"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label>WhatsApp Number / WhatsApp 号码 *</label>
                  <input
                    className="input mono"
                    required
                    placeholder={`${selectedMarket.dial} 803 123 4567`}
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label>Email / 电子邮箱</label>
                  <input
                    className="input"
                    type="email"
                    placeholder="buyer@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label>Country / 所在国家</label>
                  <select
                    className="select"
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      const found = AFRICAN_MARKETS.find((m) => m.country === e.target.value);
                      if (found) setDestinationPort(found.ports[0]);
                    }}
                  >
                    {AFRICAN_MARKETS.map((m) => (
                      <option key={m.country} value={m.country}>
                        {m.country}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label>Destination Port / 目的港</label>
                  <select
                    className="select"
                    value={destinationPort}
                    onChange={(e) => setDestinationPort(e.target.value)}
                  >
                    {selectedMarket.ports.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field full">
                  <label>Building Materials Needed / 采购品类</label>
                  <div className="chip-group">
                    {BUILDING_CATEGORIES.map((cat) => (
                      <button
                        type="button"
                        key={cat}
                        className={`chip ${categories.includes(cat) ? 'selected' : ''}`}
                        onClick={() => toggleCategory(cat)}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="form-field full">
                  <label>Project Details & Estimated Volume / 需求与柜量说明</label>
                  <textarea
                    className="textarea"
                    placeholder="e.g. Building 2 villas in Lagos, need 1x40HQ mixed tiles, bathroom vanities, chandeliers. Planning to visit showroom next month."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Globe size={14} /> Direct WhatsApp Response within 2 Hours
                </span>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <MessageSquare size={15} />
                  {submitting ? 'Submitting...' : 'Get Factory Catalog & Quote / 提交留资'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
