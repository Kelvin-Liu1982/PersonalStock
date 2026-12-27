export type CarrierKey = 'telecom' | 'mobile' | 'unicom';
export type DataTier = 'DISCLOSED' | 'THIRD_PARTY' | 'ESTIMATED' | 'ILLUSTRATIVE' | 'MISSING';
export type UnitMode = 'yi' | 'million';

export interface CarrierMeta {
  key: CarrierKey;
  name: string;
  cloudName: string;
  ticker: string;
  color: string;
}

export interface AuditCheck {
  name: string;
  status: 'PASS' | 'FAIL';
  severity: 'ERROR' | 'WARN';
  detail: string;
}

export interface FinancialRow {
  carrier: CarrierKey;
  ticker: string;
  period: string;
  periodType: 'FY' | 'H1';
  operatingRevenue: number;
  serviceRevenue: number;
  profitAttributable: number;
  ebitda: number;
  depreciationAmort: number;
  capex: number;
  operatingCashFlow: number;
  fcfReported: number;
  fcfDefNote: string;
  arGross: number | null;
  arAllowance: number | null;
  arNet: number;
  contractAssets: number | null;
  leasePayment: number | null;
  leaseScopeNote: string;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  equityAttr: number | null;
  nci: number | null;
  dpsCurrency: 'RMB' | 'HKD';
  dpsValue: number;
  payoutRatioPct: number | null;
  cloudOrComputeRev: number | null;
  cloudRevLabel: string;
  cloudRevYoYPct: number | null;
  daScopeNote: string;
  tier: DataTier;
  source: string;
}

export interface History2023Row {
  carrier: CarrierKey;
  ticker: string;
  period: string;
  operatingRevenue: number;
  profitAttributable: number;
  ebitda: number;
  depreciationAmort: number | null;
  capex: number;
  arGross: number | null;
  arAllowance: number | null;
  arNet: number;
  source: string;
  tier: DataTier;
}

export interface H1OpBridgeItem {
  key: string;
  label: string;
  v25: number;
  v26: number;
}

export interface H1OpBridgeRow {
  carrier: CarrierKey;
  ticker: string;
  rev25H1: number;
  rev26H1: number;
  opEx25H1: number;
  opEx26H1: number;
  np25H1: number;
  np26H1: number;
  ebitda25H1: number;
  ebitda26H1: number;
  creditImpairment25H1: number | null;
  creditImpairment26H1: number | null;
  source: string;
  items: H1OpBridgeItem[];
}

export interface NineMonthRow {
  carrier: CarrierKey;
  ticker: string;
  period: string;
  operatingRevenue: number;
  revYoYPct: number;
  serviceRevenue: number | null;
  profitAttributable: number;
  profitYoYPct: number;
  ebitda: number | null;
  ebitdaYoYPct: number | null;
  operatingCashFlow: number | null;
  q3RevReported: number;
  q3ProfitReported: number;
  aiCloudNote: string;
  source: string;
  tier: DataTier;
}

export interface ArAgingRow {
  period: string;
  d0_30: number;
  d31_60: number;
  d61_90: number;
  d91_365: number;
  over_365: number;
  tier: DataTier;
  source: string;
}

export interface CloudTrajectoryRow {
  year: number;
  telecom: number;
  telecomTier: DataTier;
  mobile: number;
  mobileScope: string;
  mobileTier: DataTier;
  unicom: number;
  unicomTier: DataTier;
  note: string;
}

export interface AiComputeRow {
  carrier: CarrierKey;
  period: string;
  selfOwned: number | null;
  partnerOrAccess: number | null;
  total: number;
  splitDisclosed: boolean;
  tier: DataTier;
  note: string;
}

export interface CapexRow {
  carrier: CarrierKey;
  period: string;
  periodType: 'FY' | 'PLAN' | 'H1' | 'H2';
  totalCapex: number;
  aiCapex: number | null;
  aiBoundType: 'EXACT' | 'APPROX' | 'LOWER_BOUND' | 'MISSING';
  tier: DataTier;
  note: string;
}

export interface MarketShareRow {
  segment: string;
  segmentLabel: string;
  period: string;
  vendor: string;
  sharePct: number;
  isCarrier: boolean;
  tier: DataTier;
  source: string;
  note: string;
}

export interface ExternalCloudPeer {
  vendor: string;
  vendorKey: string;
  ticker: string;
  color: string;
  period: string;
  fiscalNote: string;
  revenueM: number;
  externalRevenueM?: number;
  revYoYPct: number;
  revenueScope: string;
  profitMetricM: number | null;
  profitLabel: string;
  marginPct: number | null;
  aiHighlight: string;
  capexNote: string;
  tier: DataTier;
  source: string;
}

export interface AidcPeer {
  vendor: string;
  vendorKey: string;
  ticker: string;
  color: string;
  model: string;
  period: string;
  revenueM: number;
  revYoYPct: number;
  adjEbitdaM: number | null;
  ebitdaMarginPct: number | null;
  daM: number;
  capexM: number;
  arM: number;
  arScope: 'NET' | 'GROSS';
  netProfitM: number | null;
  recurringNote: string;
  utilizationLabel: string;
  capacityLabel: string;
  h1_2026Note: string;
  scopeNote: string;
  tier: DataTier;
  source: string;
}

export interface H1WorkingCapitalRow {
  carrier: CarrierKey;
  ticker: string;
  ar25H1: number;
  ar26H1: number;
  contract25H1: number | null;
  contract26H1: number | null;
  rev25H1: number;
  rev26H1: number;
  lease25H1: number;
  lease26H1: number | null;
  tier: DataTier;
  source: string;
}

export interface CloudH1Signal {
  carrier: CarrierKey;
  metric: string;
  aiDetail: string;
  vatNote: string;
}

export interface DepreciationPolicyItem {
  date: string;
  carrier: CarrierKey;
  change: string;
  impact: string;
}

export interface TimelineItem {
  year: number;
  carrier: CarrierKey;
  event: string;
  tier: DataTier;
}

export interface QuarantinedItem {
  item: string;
  reason: string;
  status: string;
  action: string;
}

export interface ReconciliationItem {
  id: string;
  severity: 'CRITICAL' | 'MAJOR' | 'MINOR';
  target: string;
  before: string;
  after: string;
  evidence: string;
}

export interface DictItem {
  module: string;
  key: string;
  label: string;
  unit: string;
  definition: string;
  source: string;
}

export interface WorkbenchDataset {
  meta: {
    title: string;
    version: string;
    generatedAt: string;
    accountingStandard: string;
    currency: string;
    financialUnit: string;
    displayUnitHint: string;
    carriers: CarrierMeta[];
    dataTiers: Record<DataTier, { label: string; desc: string }>;
  };
  validationSummary: { total: number; passed: number; failed: number };
  auditChecks: AuditCheck[];
  financialsHK: FinancialRow[];
  history2023: History2023Row[];
  h1OpBridge: H1OpBridgeRow[];
  hkex2026_9M: NineMonthRow[];
  mobileArAging: ArAgingRow[];
  cloudTrajectory: CloudTrajectoryRow[];
  aiCompute: AiComputeRow[];
  capex: CapexRow[];
  marketShare: MarketShareRow[];
  externalCloudPeers: ExternalCloudPeer[];
  aidcPeers: AidcPeer[];
  h1WorkingCapital: H1WorkingCapitalRow[];
  cloudH1Signals: CloudH1Signal[];
  depreciationPolicyLog: DepreciationPolicyItem[];
  timeline: TimelineItem[];
  quarantinedLegacy: QuarantinedItem[];
  reconciliationLog: ReconciliationItem[];
  dataDictionary: DictItem[];
}
