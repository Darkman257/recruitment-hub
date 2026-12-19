import type { ComplianceDomain, ActionMode, RiskLevel } from './complianceTypes';

export interface ComplianceAuditLog {
  id: string;
  timestamp: string;
  actor_id: string;
  action_type: string;
  domain: ComplianceDomain;
  resource_id: string;
  mode_applied: ActionMode;
  risk_level: RiskLevel;
  metadata?: Record<string, unknown>;
  is_compliance_violation: boolean;
  compliance_note?: string;
}
