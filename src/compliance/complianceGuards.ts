import type { ComplianceGuardResult, ActionMode, RiskLevel } from './complianceTypes';

/**
 * Evaluates recruitment actions based on Egyptian Compliance Guardrails.
 */
type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : {};
}

export const evaluateRecruitmentAction = (actionType: string, payload?: unknown): ComplianceGuardResult => {
  switch (actionType) {
    case 'VIEW_CANDIDATE':
      return { allowed: true, mode: 'read_only', riskLevel: 'low' };
    
    case 'WHATSAPP_OUTREACH': {
      const message = asRecord(payload).message;
      const hasSalaryInfo = typeof message === 'string' && /salary|مرتب|عرض|offer/i.test(message);
      return { 
        allowed: true, 
        mode: hasSalaryInfo ? 'requires_review' : 'read_only', 
        riskLevel: hasSalaryInfo ? 'medium' : 'low',
        message: hasSalaryInfo ? "Message contains financial terms. Review recommended." : undefined
      };
    }

    case 'GENERATE_OFFER':
      return { 
        allowed: true, 
        mode: 'requires_approval', 
        riskLevel: 'high',
        message: "Financial offers must be reviewed by HR/Legal."
      };

    case 'SEND_TO_ONBOARDING':
      return { 
        allowed: true, 
        mode: 'requires_approval', 
        riskLevel: 'medium',
        message: "Transfer to onboarding queue requires verification."
      };

    case 'CREATE_STAFF_DIRECT':
      return { 
        allowed: false, 
        mode: 'blocked', 
        riskLevel: 'critical',
        message: "Direct staff creation from Recruitment is blocked. Use Onboarding Queue."
      };

    default:
      return { allowed: true, mode: 'requires_review', riskLevel: 'medium' };
  }
};

export const classifyCandidateDataRisk = (payload: unknown): RiskLevel => {
  const data = asRecord(payload);
  if (data.national_id || data.salary_expectation) return 'high';
  if (data.phone || data.email) return 'medium';
  return 'low';
};

export const blockAutomaticOnboarding = () => ({
  allowed: false,
  mode: 'blocked' as ActionMode,
  riskLevel: 'critical' as RiskLevel,
  message: "Manual approval required for all onboarding transitions."
});

export const validateOfferIsDraftOnly = () => ({
  allowed: true,
  mode: 'draft' as ActionMode,
  riskLevel: 'high' as RiskLevel,
  message: "This is a non-binding operational draft."
});
