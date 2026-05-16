import type { ComplianceGuardResult, ActionMode, RiskLevel } from './complianceTypes';

/**
 * Evaluates recruitment actions based on Egyptian Compliance Guardrails.
 */
export const evaluateRecruitmentAction = (actionType: string, payload?: any): ComplianceGuardResult => {
  switch (actionType) {
    case 'VIEW_CANDIDATE':
      return { allowed: true, mode: 'read_only', riskLevel: 'low' };
    
    case 'WHATSAPP_OUTREACH':
      const hasSalaryInfo = payload?.message?.match(/salary|مرتب|عرض|offer/i);
      return { 
        allowed: true, 
        mode: hasSalaryInfo ? 'requires_review' : 'read_only', 
        riskLevel: hasSalaryInfo ? 'medium' : 'low',
        message: hasSalaryInfo ? "Message contains financial terms. Review recommended." : undefined
      };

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

export const classifyCandidateDataRisk = (payload: any): RiskLevel => {
  if (payload?.national_id || payload?.salary_expectation) return 'high';
  if (payload?.phone || payload?.email) return 'medium';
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
