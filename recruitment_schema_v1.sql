-- ==========================================
-- NEXUS RECRUITMENT HUB SCHEMA V1
-- Isolated System Node: recruitment_ prefix
-- Project Target: Command Center unified
-- ==========================================

-- 1. Job Vector Matrix
CREATE TABLE IF NOT EXISTS recruitment_job_positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    department TEXT,
    status TEXT DEFAULT 'open' CHECK (status IN ('open', 'filled', 'paused', 'closed')),
    requirements TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Main Candidate Roster
CREATE TABLE IF NOT EXISTS recruitment_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    cv_url TEXT,
    status TEXT DEFAULT 'screening' CHECK (status IN ('screening', 'shortlisted', 'interviewing', 'accepted', 'rejected', 'on_hold')),
    call_status TEXT DEFAULT 'pending' CHECK (call_status IN ('pending', 'no_answer', 'busy', 'connected', 'wrong_number', 'ready_for_followup')),
    position_id UUID REFERENCES recruitment_job_positions(id) ON DELETE SET NULL,
    source TEXT, -- whatsapp, email, direct, linkedin
    source_date DATE DEFAULT CURRENT_DATE,
    screening_score INTEGER DEFAULT 0,
    summary TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Secure Document Vault
CREATE TABLE IF NOT EXISTS recruitment_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id UUID NOT NULL REFERENCES recruitment_candidates(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    type TEXT NOT NULL, -- cv, national_id, certificate, license
    url TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Deep Profiles (Scanned Resume Metadata)
CREATE TABLE IF NOT EXISTS recruitment_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id UUID UNIQUE NOT NULL REFERENCES recruitment_candidates(id) ON DELETE CASCADE,
    years_experience INTEGER DEFAULT 0,
    skills TEXT[] DEFAULT '{}',
    education TEXT,
    last_company TEXT,
    raw_text TEXT, -- CV extracted content for indexing
    ai_summary TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Telemetry Stream (Outreach Tracker)
CREATE TABLE IF NOT EXISTS recruitment_call_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id UUID NOT NULL REFERENCES recruitment_candidates(id) ON DELETE CASCADE,
    call_date TIMESTAMPTZ DEFAULT now(),
    duration_seconds INTEGER DEFAULT 0,
    outcome TEXT NOT NULL,
    notes TEXT,
    follow_up_date DATE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. Interview Scheduler Pipeline
CREATE TABLE IF NOT EXISTS recruitment_interviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id UUID NOT NULL REFERENCES recruitment_candidates(id) ON DELETE CASCADE,
    interview_date TIMESTAMPTZ NOT NULL,
    type TEXT DEFAULT 'hr' CHECK (type IN ('phone', 'technical', 'hr', 'cultural', 'final')),
    status TEXT DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show')),
    feedback TEXT,
    rating INTEGER, -- 1-5 scoring
    interviewer_name TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. Automated Audit History
CREATE TABLE IF NOT EXISTS recruitment_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id UUID NOT NULL REFERENCES recruitment_candidates(id) ON DELETE CASCADE,
    old_status TEXT,
    new_status TEXT NOT NULL,
    changed_by TEXT DEFAULT 'system',
    changed_at TIMESTAMPTZ DEFAULT now()
);

-- 8. OMEGA BRIDGE — STAGING AREA
CREATE TABLE IF NOT EXISTS recruitment_onboarding_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id UUID UNIQUE NOT NULL REFERENCES recruitment_candidates(id) ON DELETE CASCADE,
    mapped_payload JSONB NOT NULL, -- Final aggregated staff table fields
    is_approved BOOLEAN DEFAULT false, -- Awaits manual approval in Omega Dashboard
    approved_at TIMESTAMPTZ,
    omega_staff_id UUID, -- Links back only upon final staff entry generation
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 9. AI Agent Settings
CREATE TABLE IF NOT EXISTS recruitment_agent_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 10. AI Agent Logs
CREATE TABLE IF NOT EXISTS recruitment_agent_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event TEXT NOT NULL,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Automatic updated_at functions/triggers
CREATE OR REPLACE FUNCTION set_recruitment_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER tr_recruitment_job_positions_update
    BEFORE UPDATE ON recruitment_job_positions
    FOR EACH ROW
    EXECUTE FUNCTION set_recruitment_updated_at();

CREATE OR REPLACE TRIGGER tr_recruitment_candidates_update
    BEFORE UPDATE ON recruitment_candidates
    FOR EACH ROW
    EXECUTE FUNCTION set_recruitment_updated_at();
