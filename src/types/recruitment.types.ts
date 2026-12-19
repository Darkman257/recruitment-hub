export type CandidateStatus = 'screening' | 'shortlisted' | 'interviewing' | 'accepted' | 'rejected' | 'on_hold';
export type CallStatus = 'pending' | 'no_answer' | 'busy' | 'connected' | 'wrong_number' | 'ready_for_followup';

export interface JobPosition {
  id: string;
  organization_id?: string;
  title: string;
  department?: string;
  status: 'open' | 'filled' | 'paused' | 'closed';
  requirements?: string;
  created_at?: string;
}

export interface Candidate {
  id: string;
  full_name: string;
  phone: string | null;
  email?: string;
  cv_url?: string;
  status: CandidateStatus;
  call_status: CallStatus;
  position_id?: string;
  source?: string;
  source_date?: string;
  pool_visibility?: 'platform_only' | 'organization_only' | 'shared';
  sharing_consent_status?: 'unknown' | 'pending' | 'consented' | 'withdrawn';
  sharing_consent_recorded_at?: string | null;
  sharing_consent_source?: string | null;
  sharing_consent_note?: string | null;
  screening_score: number;
  summary?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
  // Arabic C.V Cover optional fields
  target_role?: string;
  years_exp?: string | number;
  education?: string;
  software_skills?: string;
  executive_summary_ar?: string;
  call_priority?: string;
  decision?: string;
  source_file?: string;
}

export interface OnboardingItem {
  id: string;
  candidate_id: string;
  mapped_payload: Record<string, unknown>;
  is_approved: boolean;
  approved_at?: string;
  omega_staff_id?: string;
  created_at?: string;
}
