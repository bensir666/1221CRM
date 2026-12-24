export type RoleType = 'boss' | 'manager' | 'sales' | 'merchandiser' | 'finance' | 'dealer';

export type CommissionType = 'revenue_pct' | 'gross_margin_pct' | 'tiered' | 'custom';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: RoleType;
  activeRole?: RoleType;
  activeStaffId?: string;
  activeDealerId?: string;
  staffCode?: string;
  department?: string;
  isWorkspaceAdmin?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface SystemSettings {
  id?: string;
  ownerId: string;
  companyName: string;
  privatePoolLimit: number;
  firstFollowDays: number;
  inactiveDropDays: number;
  warningBeforeDropDays: number;
  cooldownDays: number;
  depositPermanentProtect: boolean;
  dealerLockDays: number;
  defaultCommissionType: CommissionType;
  defaultCommissionRate: number;
  maskPhoneNumbers: boolean;
  watermarkEnabled: boolean;
  autoBackupEnabled: boolean;
  backupTime: string;
  leadAssignTimeoutHours: number;
  updatedAt?: string;
}

export interface TeamMember {
  id: string;
  ownerId: string;
  name: string;
  staffCode: string;
  email: string;
  role: Exclude<RoleType, 'dealer'>;
  department: string;
  regionFocus: string;
  language: string;
  active: boolean;
  roundRobinOrder: number;
  createdAt: string;
}

export interface Dealer {
  id: string;
  ownerId: string;
  partnerCode: string;
  name: string;
  contactPerson: string;
  whatsapp: string;
  country: string;
  region: string;
  lockDays: number;
  commissionType: CommissionType;
  commissionRate: number;
  referralSlug: string;
  status: 'active' | 'paused';
  createdAt: string;
}

export interface Lead {
  id: string;
  ownerId: string;
  source: 'facebook' | 'instagram' | 'referral' | 'dealer_report' | 'dealer_form' | 'manual';
  customerName: string;
  companyName: string;
  whatsapp: string;
  whatsappNormalized?: string;
  phone?: string;
  email?: string;
  socialId?: string;
  country: string;
  destinationPort?: string;
  categories: string[];
  status: 'unassigned' | 'assigned' | 'converted' | 'invalid';
  assignedStaffId: string;
  assignedStaffName: string;
  channelOwnerType: 'hq_ads' | 'referral' | 'dealer' | 'organic';
  channelOwnerId: string;
  channelOwnerName: string;
  referrerCustomerId?: string;
  assignedAt?: string;
  acceptDeadlineAt?: string;
  invalidReason?: string;
  notes?: string;
  createdAt: string;
}

export interface ContactPerson {
  name: string;
  role: string;
  whatsapp: string;
  phone?: string;
}

export interface Customer {
  id: string;
  ownerId: string;
  customerCode: string;
  name: string;
  companyName: string;
  whatsapp: string;
  whatsappNormalized?: string;
  phone?: string;
  phoneNormalized?: string;
  email?: string;
  socialId?: string;
  country: string;
  destinationPort: string;
  preferredCategories: string[];
  contacts?: ContactPerson[];
  poolStatus: 'private' | 'public';
  salesOwnerId: string;
  salesOwnerName: string;
  coSalesOwnerId?: string;
  coSalesOwnerName?: string;
  splitRatio?: string;
  channelOwnerType: 'hq_ads' | 'referral' | 'dealer' | 'organic';
  channelOwnerId: string;
  channelOwnerName: string;
  dealerLockUntil?: string;
  referrerCustomerId?: string;
  stage: number;
  estimatedValueUsd: number;
  depositPaid: boolean;
  permanentProtected: boolean;
  lastFollowAt: string;
  firstFollowedAt?: string;
  followUpWarning: boolean;
  droppedFromStaffId?: string;
  cooldownUntil?: string;
  showroomVisited: boolean;
  showroomVisitDate?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface FollowUp {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  staffId: string;
  staffName: string;
  type: 'whatsapp' | 'call' | 'showroom_visit' | 'quote' | 'sample' | 'system';
  content: string;
  nextFollowDate?: string;
  attachmentLabel?: string;
  attachmentDataUrl?: string;
  createdAt: string;
}

export interface Dispute {
  id: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  maskedContact: string;
  existingOwnerId: string;
  existingOwnerName: string;
  appellantStaffId: string;
  appellantStaffName: string;
  evidenceSummary: string;
  evidenceTimestamp: string;
  evidenceImageUrl?: string;
  status: 'pending' | 'upheld' | 'reassigned' | 'joint_split';
  decisionNote?: string;
  splitRatio?: string;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface ProcurementItem {
  id: string;
  category: string;
  productSummary: string;
  factoryName: string;
  qtyDesc: string;
  cbm: number;
  status: 'pending' | 'producing' | 'arrived_warehouse';
  arrivedAt?: string;
}

export interface Order {
  id: string;
  ownerId: string;
  orderNo: string;
  customerId: string;
  customerName: string;
  country: string;
  destinationPort: string;
  salesOwnerId: string;
  salesOwnerName: string;
  coSalesOwnerId?: string;
  splitRatio?: string;
  channelOwnerId?: string;
  channelOwnerName?: string;
  stage: number;
  contractAmountUsd: number;
  costAmountUsd: number;
  depositAmountUsd: number;
  depositPaid: boolean;
  depositPaidAt?: string;
  depositVoucherNo?: string;
  balanceAmountUsd: number;
  balancePaid: boolean;
  balancePaidAt?: string;
  balanceVoucherNo?: string;
  procurementItems: ProcurementItem[];
  allGoodsArrived: boolean;
  containerType: string;
  containerNo?: string;
  loadingDate?: string;
  shippingLine?: string;
  blNumber?: string;
  etaDate?: string;
  shippingStatus: 'preparing' | 'ready_for_balance' | 'booked' | 'loaded' | 'shipped' | 'arrived_port' | 'completed';
  createdAt: string;
  updatedAt?: string;
}

export interface Settlement {
  id: string;
  ownerId: string;
  dealerId: string;
  dealerName: string;
  orderId: string;
  orderNo: string;
  customerId: string;
  customerName: string;
  contractAmountUsd: number;
  grossMarginUsd: number;
  commissionType: CommissionType;
  commissionRate: number;
  commissionAmountUsd: number;
  status: 'estimated_on_deposit' | 'payable_on_balance' | 'paid';
  payoutVoucherNo?: string;
  payoutDate?: string;
  payoutNote?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  detail: string;
  createdAt: string;
}

export const ROLE_META: Record<RoleType, { label: string; short: string; desc: string; color: string }> = {
  boss: { label: '老板 / 超级管理员', short: '老板', desc: '全公司数据 · 规则配置 · 仲裁 · 导出与备份', color: '#1d4ed8' },
  manager: { label: '销售主管', short: '主管', desc: '团队数据 · 线索分配 · 撞单仲裁 · 公海调配', color: '#0369a1' },
  sales: { label: '内部业务员', short: '业务员', desc: '仅见个人私海 + 脱敏公海 · 禁止导出', color: '#0f766e' },
  merchandiser: { label: '跟单 / 仓储专员', short: '跟单仓储', desc: '已付订金订单 · 多品类备货齐套 · 订柜装柜', color: '#c2410c' },
  finance: { label: '财务人员', short: '财务', desc: '订金/尾款水单核销 · 经销商分成审核打款', color: '#047857' },
  dealer: { label: '外部经销商（隔离端）', short: '经销商', desc: '仅限自己报备/名下客户 · 透明进度 · 隐藏底价', color: '#b45309' },
};

export const BUILDING_CATEGORIES = ['瓷砖', '卫浴', '灯具', '定制柜/软装', '门窗五金', '石材板材'];

export const AFRICAN_MARKETS = [
  { country: '尼日利亚 (Nigeria)', dial: '+234', ports: ['Lagos (Apapa/Tin Can)', 'Onne Port', 'Port Harcourt'] },
  { country: '肯尼亚 (Kenya)', dial: '+254', ports: ['Mombasa Port'] },
  { country: '加纳 (Ghana)', dial: '+233', ports: ['Tema Port', 'Takoradi Port'] },
  { country: '南非 (South Africa)', dial: '+27', ports: ['Durban Port', 'Cape Town Port'] },
  { country: '坦桑尼亚 (Tanzania)', dial: '+255', ports: ['Dar es Salaam Port'] },
  { country: '科特迪瓦 (Côte d\'Ivoire)', dial: '+225', ports: ['Abidjan Port'] },
  { country: '乌干达 (Uganda)', dial: '+256', ports: ['Mombasa (Transit to Kampala)'] },
  { country: '喀麦隆 (Cameroon)', dial: '+237', ports: ['Douala Port', 'Kribi Port'] },
  { country: '安哥拉 (Angola)', dial: '+244', ports: ['Luanda Port', 'Lobito Port'] },
  { country: '埃及 (Egypt)', dial: '+20', ports: ['Sokhna Port', 'Alexandria Port'] },
  { country: '埃塞俄比亚 (Ethiopia)', dial: '+251', ports: ['Djibouti (Transit to Addis)'] },
  { country: '刚果(金) (DR Congo)', dial: '+243', ports: ['Matadi Port'] },
  { country: '塞内加尔 (Senegal)', dial: '+221', ports: ['Dakar Port'] },
  { country: '赞比亚 (Zambia)', dial: '+260', ports: ['Dar es Salaam / Durban Transit'] },
];

export const PIPELINE_STAGES = [
  { stage: 1, name: '新线索', shortName: '新线索', color: '#64748b' },
  { stage: 2, name: '已建联', shortName: '已建联', color: '#0284c7' },
  { stage: 3, name: '邀约 / 展厅选品', shortName: '展厅选品', color: '#1d4ed8' },
  { stage: 4, name: '报价议价中', shortName: '报价议价', color: '#d97706' },
  { stage: 5, name: '已收订金 · 备货中', shortName: '备货中', color: '#ea580c' },
  { stage: 6, name: '货齐待付尾款', shortName: '待付尾款', color: '#dc2626' },
  { stage: 7, name: '已收尾款 · 订柜装柜', shortName: '订柜装柜', color: '#059669' },
  { stage: 8, name: '已发运 / 目的港提货', shortName: '已发运', color: '#0f766e' },
];
