import type { Candidate } from '@/types/recruitment.types';
import { User, Briefcase, Award, GraduationCap, ClipboardList, Shield } from 'lucide-react';

interface CandidateCvCoverProps {
  candidate: Candidate;
}

export function CandidateCvCover({ candidate }: CandidateCvCoverProps) {
  type CandidateData = Record<string, unknown>;
  const asRecord = (value: unknown): CandidateData | null =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? value as CandidateData
      : null;

  const candidateRecord = candidate as unknown as CandidateData;
  let parsedNotes: CandidateData | null = null;
  if (candidate.notes?.trim().startsWith('{')) {
    try {
      parsedNotes = asRecord(JSON.parse(candidate.notes) as unknown);
    } catch {
      // Notes are plain text or invalid JSON; retain the original value.
    }
  }

  const f = (val: unknown): string => {
    if (val === null || val === undefined) return "غير متاح";
    const s = String(val).trim();
    if (s === "" || s.toLowerCase() === "nan" || s.toLowerCase() === "undefined" || s.toLowerCase() === "null" || s === "—") {
      return "غير متاح";
    }
    return s;
  };

  const getCandidateField = (candidateObj: CandidateData, aliases: string[], fallback: string = "غير متاح"): string => {
    const checkValue = (val: unknown) => {
      if (val === null || val === undefined) return null;
      const s = String(val).trim();
      if (s === "" || s.toLowerCase() === "nan" || s.toLowerCase() === "undefined" || s.toLowerCase() === "null" || s === "—") {
        return null;
      }
      return s;
    };

    for (const alias of aliases) {
      const val = checkValue(candidateObj[alias]);
      if (val !== null) return val;
    }

    const extSources = [
      asRecord(candidateObj.metadata),
      asRecord(candidateObj.raw),
      asRecord(candidateObj.import_payload),
      parsedNotes,
    ];
    for (const source of extSources) {
      if (!source) continue;
      for (const alias of aliases) {
        const val = checkValue(source[alias]);
        if (val !== null) return val;
      }
    }

    return fallback;
  };

  // Mapped Values
  const name = getCandidateField(candidateRecord, ['full_name', 'name', 'candidate_name']);
  const phone = getCandidateField(candidateRecord, ['primary_phone', 'phone', 'mobile', 'phone_number']);
  const email = getCandidateField(candidateRecord, ['email']);
  const targetRole = getCandidateField(candidateRecord, ['target_role', 'targetRole', 'position', 'applied_position', 'job_title']);
  const yearsExp = getCandidateField(candidateRecord, ['years_exp', 'yearsExperience', 'years_of_experience', 'experience_years']);
  const education = getCandidateField(candidateRecord, ['education', 'qualification', 'degree']);
  const softwareSkills = getCandidateField(candidateRecord, ['software_skills', 'technical_skills', 'skills', 'tools']);
  const execSummary = getCandidateField(candidateRecord, ['executive_summary_ar', 'executive_summary', 'summary', 'cv_summary']);
  const sourceFile = getCandidateField(candidateRecord, ['source_file', 'cv_file', 'file_name', 'source']);
  const decision = getCandidateField(candidateRecord, ['decision', 'import_decision', 'status']);
  const callPriority = getCandidateField(candidateRecord, ['call_priority', 'priority']);

  let displayStrengths = "غير متاح";
  const rawNotes = parsedNotes?.raw_notes;
  if (rawNotes && f(rawNotes) !== "غير متاح") {
    displayStrengths = f(rawNotes);
  } else if (candidate.notes && !candidate.notes.trim().startsWith('{') && f(candidate.notes) !== "غير متاح") {
    displayStrengths = f(candidate.notes);
  } else if (softwareSkills !== "غير متاح") {
    displayStrengths = `خبرة واضحة في: ${softwareSkills}`;
  }

  return (
    <div dir="rtl" className="w-full text-right font-sans print-container text-slate-200 space-y-6">
      {/* Dynamic CSS Print Styles integrated */}
      <style>{`
        @media print {
          body {
            background: white !important;
            color: black !important;
          }
          .print-container {
            color: black !important;
            background: white !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .print-card {
            background: white !important;
            border: 1px solid #e2e8f0 !important;
            box-shadow: none !important;
            color: black !important;
          }
          .print-header {
            border-bottom: 2px solid #0891b2 !important;
            color: black !important;
          }
          .print-accent {
            color: #0891b2 !important;
          }
          .print-label {
            color: #475569 !important;
          }
          .print-val {
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Header Banner */}
      <div dir="ltr" className="border-b border-cyan-500/30 pb-5 print-header flex items-center justify-between">
        {/* Logo Block (Left) */}
        <div className="flex-shrink-0 text-left">
          <div className="text-left leading-none"><div className="text-3xl font-black tracking-[0.18em] text-cyan-400 print:text-black">OMEGA</div><div className="mt-1 text-[8px] font-bold tracking-[0.28em] text-slate-500 print:text-slate-600">CONTRACTING &amp; TRADING</div></div>
        </div>

        {/* Title Block (Right) */}
        <div dir="rtl" className="text-right flex flex-col items-end">
          <div className="text-left font-mono text-[10px] font-bold text-slate-500 print-label mb-2">
            ID: {candidate.id.substring(0, 8).toUpperCase()}
          </div>
          <h2 className="text-xl font-black text-white print-val uppercase tracking-tight">
            غلاف السيرة الذاتية / C.V COVER
          </h2>
          <span className="text-[11px] font-bold text-cyan-400 print-accent block mt-1">
            تقرير داخلي لإدارة الموارد البشرية
          </span>
        </div>
      </div>

      {/* Grid Layout of Cover */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* Card 1: البيانات الشخصية */}
        <div className="glass-card rounded-xl p-5 border border-white/5 bg-white/[0.01] print-card space-y-3.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-400 print-accent flex items-center gap-2 border-b border-white/5 pb-2">
            <User size={13} /> البيانات الشخصية
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">الاسم:</span>
              <span className="font-bold text-white print-val">{name}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">التليفون:</span>
              <span className="font-bold text-white print-val font-mono">{phone}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">البريد الإلكتروني:</span>
              <span className="font-bold text-white print-val font-mono">{email}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">المسمى الوظيفي:</span>
              <span className="font-bold text-white print-val">{targetRole}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">العنوان:</span>
              <span className="font-bold text-white print-val">{"غير متاح"}</span>
            </div>
          </div>
        </div>

        {/* Card 2: الملخص المهني */}
        <div className="glass-card rounded-xl p-5 border border-white/5 bg-white/[0.01] print-card space-y-3.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-400 print-accent flex items-center gap-2 border-b border-white/5 pb-2">
            <Briefcase size={13} /> الملخص المهني
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">سنوات الخبرة:</span>
              <span className="font-bold text-white print-val">
                {yearsExp} {yearsExp !== "غير متاح" && !yearsExp.includes("سنوات") && !yearsExp.includes("years") ? "سنوات" : ""}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">التخصص / الدور المستهدف:</span>
              <span className="font-bold text-white print-val">{targetRole}</span>
            </div>
            <div className="space-y-1 pt-1.5">
              <span className="text-slate-500 print-label block">الملخص التنفيذي:</span>
              <p className="text-[11px] leading-relaxed text-slate-300 print-val bg-white/[0.01] print:bg-transparent border border-white/5 print:border-none p-2.5 rounded-lg font-bold">
                {execSummary}
              </p>
            </div>
          </div>
        </div>

        {/* Card 3: الكفاءات الأساسية */}
        <div className="glass-card rounded-xl p-5 border border-white/5 bg-white/[0.01] print-card space-y-3.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-400 print-accent flex items-center gap-2 border-b border-white/5 pb-2">
            <Award size={13} /> الكفاءات الأساسية
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="space-y-1">
              <span className="text-slate-500 print-label block">المهارات والبرامج:</span>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {softwareSkills !== "غير متاح" ? (
                  softwareSkills.split(/[,،\n]/).map((skill, index) => {
                    const cleanSkill = skill.trim();
                    if (!cleanSkill) return null;
                    return (
                      <span key={index} className="text-[10px] font-black uppercase px-2.5 py-1 border border-cyan-500/20 bg-cyan-500/5 text-cyan-400 print-card print:border-slate-300 print:text-black rounded-md tracking-wider">
                        {cleanSkill}
                      </span>
                    );
                  })
                ) : (
                  <span className="text-slate-400 print-val font-bold">غير متاح</span>
                )}
              </div>
            </div>
            <div className="space-y-1 pt-1.5">
              <span className="text-slate-500 print-label block">نقاط القوة (من البيانات الموجودة):</span>
              <p className="text-[11px] leading-relaxed text-slate-300 print-val bg-white/[0.01] print:bg-transparent border border-white/5 print:border-none p-2.5 rounded-lg font-bold">
                {displayStrengths}
              </p>
            </div>
          </div>
        </div>

        {/* Card 4: التعليم والمهارات */}
        <div className="glass-card rounded-xl p-5 border border-white/5 bg-white/[0.01] print-card space-y-3.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-cyan-400 print-accent flex items-center gap-2 border-b border-white/5 pb-2">
            <GraduationCap size={13} /> التعليم والمهارات
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">المؤهل الدراسي:</span>
              <span className="font-bold text-white print-val">{education}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">المهارات التقنية:</span>
              <span className="font-bold text-white print-val">{softwareSkills}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500 print-label">اللغات:</span>
              <span className="font-bold text-white print-val">{"غير متاح"}</span>
            </div>
          </div>
        </div>

      </div>

      {/* Internal Placement Metadata Card */}
      <div className="glass-card rounded-xl p-5 border border-cyan-500/10 bg-cyan-950/[0.02] print-card space-y-3.5 md:col-span-2">
        <h3 className="text-xs font-black uppercase tracking-wider text-cyan-400 print-accent flex items-center gap-2 border-b border-white/5 pb-2">
          <ClipboardList size={13} /> بيانات التوظيف الداخلية
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="flex justify-between items-center md:flex-col md:items-start md:gap-1">
            <span className="text-slate-500 print-label">أولوية الاتصال:</span>
            <span className="font-black text-white print-val bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded uppercase text-[10px] tracking-widest">{callPriority}</span>
          </div>
          <div className="flex justify-between items-center md:flex-col md:items-start md:gap-1">
            <span className="text-slate-500 print-label">قرار التوظيف الحالي:</span>
            <span className="font-black text-white print-val bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded uppercase text-[10px] tracking-widest">{decision}</span>
          </div>
          <div className="flex justify-between items-center md:flex-col md:items-start md:gap-1 col-span-1">
            <span className="text-slate-500 print-label">ملف المصدر:</span>
            <span className="font-bold text-slate-400 print-val font-mono truncate max-w-[180px] block">{sourceFile}</span>
          </div>
        </div>
      </div>

      {/* Compliance Advisory */}
      <div className="p-3 bg-cyan-500/5 border border-cyan-500/10 rounded-xl flex gap-2.5 items-start no-print">
        <Shield size={12} className="text-cyan-400 shrink-0 mt-0.5" />
        <p className="text-[9px] font-black text-cyan-500/70 uppercase leading-tight">
          سرية البيانات: هذا الغلاف يحتوي على معلومات سيرة ذاتية سرية ومخصصة للاستخدام الداخلي فقط بشركة Omega.
        </p>
      </div>
    </div>
  );
}

