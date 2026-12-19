import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Clock3, FileText, RefreshCw, ShieldCheck, UploadCloud,
} from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { supabase } from '@/lib/supabase';

const BUCKET = 'recruitment-media';
const MAX_FILE_SIZE = 15 * 1024 * 1024;
const ACCEPTED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
]);

type IntakeJob = {
  id: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  status: 'uploaded' | 'queued' | 'processing' | 'parsed' | 'needs_review' | 'failed';
  error_message: string | null;
  candidate_id: string | null;
  extracted_data: Record<string, unknown>;
  created_at: string;
};

function resolveMimeType(file: File): string | null {
  if (ACCEPTED_MIME_TYPES.has(file.type)) return file.type;
  const extension = file.name.split('.').pop()?.toLowerCase();
  const byExtension: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
  };
  return extension ? byExtension[extension] ?? null : null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(status: IntakeJob['status']): string {
  const labels: Record<IntakeJob['status'], string> = {
    uploaded: 'مرفوع - بانتظار الاستخراج',
    queued: 'في قائمة المعالجة',
    processing: 'جاري تحليل السيرة',
    parsed: 'تم استخراج البيانات',
    needs_review: 'يحتاج مراجعة',
    failed: 'فشل التحليل',
  };
  return labels[status];
}

export default function CvIntake() {
  const [files, setFiles] = useState<File[]>([]);
  const [jobs, setJobs] = useState<IntakeJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [openingJobId, setOpeningJobId] = useState<string | null>(null);
  const [reviewingJobId, setReviewingJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const totalSize = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);

  const loadJobs = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('recruitment_cv_ingestion_jobs')
      .select('id, original_filename, mime_type, file_size, storage_path, status, error_message, candidate_id, extracted_data, created_at')
      .order('created_at', { ascending: false })
      .limit(50);

    if (queryError) setError(queryError.message);
    else setJobs((data ?? []) as IntakeJob[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadJobs);
  }, [loadJobs]);

  const openSourceCv = async (job: IntakeJob) => {
    if (openingJobId) return;
    const previewWindow = window.open('about:blank', '_blank');
    if (!previewWindow) {
      setError('Allow pop-ups to open the private source CV.');
      return;
    }

    setOpeningJobId(job.id);
    setError('');
    const { data, error: signedUrlError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(job.storage_path, 120);

    if (signedUrlError || !data?.signedUrl) {
      previewWindow.close();
      setError(`Could not open ${job.original_filename}: ${signedUrlError?.message ?? 'Private URL unavailable'}`);
    } else {
      previewWindow.opener = null;
      previewWindow.location.href = data.signedUrl;
    }
    setOpeningJobId(null);
  };

  const approveProfile = async (job: IntakeJob) => {
    if (!job.candidate_id || reviewingJobId) return;
    setReviewingJobId(job.id);
    setError('');
    setNotice('');

    const { error: reviewError } = await supabase.rpc('review_recruitment_candidate_profile', {
      p_candidate_id: job.candidate_id,
      p_decision: 'approved',
      p_review_notes: 'Reviewed by Nexus owner in CV Intake.',
    });

    if (reviewError) {
      setError(`Could not approve profile for ${job.original_filename}: ${reviewError.message}`);
    } else {
      setNotice(`Candidate profile approved for matching: ${job.original_filename}`);
    }

    await loadJobs();
    setReviewingJobId(null);
  };

  const retryDispatch = async (job: IntakeJob) => {
    if (retryingJobId || !['uploaded', 'failed'].includes(job.status)) return;
    setRetryingJobId(job.id);
    setError('');
    setNotice('');

    const { data, error: dispatchError } = await supabase.functions.invoke('dispatch-cv-intake', {
      body: { job_id: job.id },
    });

    if (dispatchError || data?.status !== 'queued') {
      setError(`Could not dispatch ${job.original_filename}. Confirm the parser webhook configuration and retry. ${dispatchError?.message ?? data?.error ?? ''}`);
    } else {
      setNotice(`Queued ${job.original_filename} for CV extraction.`);
    }

    await loadJobs();
    setRetryingJobId(null);
  };

  const addFiles = (incoming: FileList | File[]) => {
    const next = Array.from(incoming);
    setError('');
    setNotice('');
    setFiles((current) => {
      const existing = new Set(current.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
      return [...current, ...next.filter((file) => !existing.has(`${file.name}:${file.size}:${file.lastModified}`))];
    });
  };

  const uploadFiles = async () => {
    if (!files.length || uploading) return;
    setError('');
    setNotice('');

    const invalid = files.filter((file) => !resolveMimeType(file) || file.size <= 0 || file.size > MAX_FILE_SIZE);
    if (invalid.length) {
      setError(`ملفات غير مقبولة: ${invalid.map((file) => file.name).join('، ')}. المسموح PDF / DOC / DOCX / JPG / PNG بحد أقصى 15MB للملف.`);
      return;
    }

    setUploading(true);
    setProgress({ done: 0, total: files.length });
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      setError(userError?.message ?? 'جلسة الدخول غير صالحة. سجل الدخول مرة أخرى.');
      setUploading(false);
      return;
    }

    const failed: string[] = [];
    let uploadedCount = 0;
    let queuedCount = 0;
    let pendingParserCount = 0;

    for (const file of files) {
      const mimeType = resolveMimeType(file);
      if (!mimeType) continue;

      const safeName = file.name.trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'cv';
      const storagePath = `incoming/${userData.user.id}/${crypto.randomUUID()}-${safeName}`;

      const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, file, { contentType: mimeType, upsert: false });

      if (storageError) {
        failed.push(`${file.name}: ${storageError.message}`);
        setProgress((current) => ({ ...current, done: current.done + 1 }));
        continue;
      }

      const { data: job, error: insertError } = await supabase
        .from('recruitment_cv_ingestion_jobs')
        .insert({
          original_filename: file.name,
          storage_path: storagePath,
          mime_type: mimeType,
          file_size: file.size,
          uploaded_by: userData.user.id,
          status: 'uploaded',
        })
        .select('id')
        .single();

      if (insertError || !job) {
        await supabase.storage.from(BUCKET).remove([storagePath]);
        failed.push(`${file.name}: ${insertError?.message ?? 'Could not create intake record'}`);
      } else {
        uploadedCount += 1;
        const { data: dispatchData, error: dispatchError } = await supabase.functions.invoke('dispatch-cv-intake', {
          body: { job_id: job.id },
        });
        if (!dispatchError && dispatchData?.status === 'queued') {
          queuedCount += 1;
        } else {
          pendingParserCount += 1;
        }
      }
      setProgress((current) => ({ ...current, done: current.done + 1 }));
    }

    setFiles([]);
    if (uploadedCount) {
      const queueMessage = queuedCount
        ? ` وتم إرسال ${queuedCount} إلى محرك التحليل.`
        : '';
      const pendingMessage = pendingParserCount
        ? ` ${pendingParserCount} ملف محفوظ ولم يتم إرساله لمحرك التحليل بعد؛ راجع الاتصال وأعد المحاولة من قائمة الملفات.`
        : '';
      setNotice(`تم رفع وحفظ ${uploadedCount} ملف في المخزن الخاص.${queueMessage}${pendingMessage}`);
    }
    if (failed.length) setError(failed.join(' | '));
    setUploading(false);
    await loadJobs();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black tracking-tight text-white">
            <UploadCloud className="text-cyan-400" size={21} /> CV INTAKE
          </h2>
          <p className="mt-1 text-xs font-bold uppercase tracking-widest text-slate-500">
            Bulk CV upload · Private storage · Central talent pool
          </p>
        </div>
        <button
          onClick={() => { setLoading(true); void loadJobs(); }}
          disabled={loading}
          className="flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-bold text-slate-300 hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <GlassCard className="space-y-5 p-6">
        <div className="flex items-start gap-3 rounded-xl border border-cyan-500/15 bg-cyan-500/5 p-4">
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-cyan-400" />
          <div>
            <p className="text-xs font-black text-cyan-300">Private CV vault</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              الملفات لا تُنشر بروابط عامة. الوصول محكوم بحسابات Nexus المصرح لها. الحد الأقصى 15MB للملف.
            </p>
          </div>
        </div>

        <label
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            addFiles(event.dataTransfer.files);
          }}
          className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-cyan-500/30 bg-black/20 px-5 py-8 text-center transition hover:border-cyan-400/60 hover:bg-cyan-500/[0.03]"
        >
          <input
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            className="hidden"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/20 bg-cyan-500/10 text-cyan-400">
            <UploadCloud size={23} />
          </div>
          <p className="text-sm font-black text-white">اسحب ملفات السير الذاتية هنا</p>
          <p className="mt-1 text-xs text-slate-500">أو اضغط لاختيار مجموعة ملفات مرة واحدة</p>
          <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-slate-600">PDF · DOC · DOCX · JPG · PNG</p>
        </label>

        {files.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-white">Selected files ({files.length})</span>
              <span className="font-mono text-slate-500">{formatBytes(totalSize)}</span>
            </div>
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {files.map((file, index) => (
                <div key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center gap-3 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
                  <FileText size={15} className="shrink-0 text-cyan-400" />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-300">{file.name}</span>
                  <span className="text-[10px] font-mono text-slate-600">{formatBytes(file.size)}</span>
                  {!uploading && (
                    <button type="button" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))} className="text-[10px] text-slate-500 hover:text-red-400">Remove</button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-4">
              <p className="text-[10px] text-slate-500">Files are stored first; extraction is a separate processing step.</p>
              <button
                onClick={() => void uploadFiles()}
                disabled={uploading}
                className="flex h-10 items-center gap-2 rounded-xl bg-cyan-600 px-5 text-xs font-black uppercase tracking-wider text-white transition hover:bg-cyan-500 disabled:opacity-50"
              >
                {uploading ? <RefreshCw size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                {uploading ? `Uploading ${progress.done}/${progress.total}` : 'Upload CVs'}
              </button>
            </div>
          </div>
        )}

        {notice && <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300"><CheckCircle2 size={15} />{notice}</p>}
        {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/5 p-3 text-xs leading-relaxed text-red-300"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</p>}
      </GlassCard>

      <GlassCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
          <div>
            <h3 className="text-xs font-black uppercase tracking-widest text-white">Ingestion Queue</h3>
            <p className="mt-1 text-[10px] text-slate-500">Latest 50 uploaded CV files</p>
          </div>
          <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-mono text-slate-400">{jobs.length} FILES</span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading intake queue...</div>
        ) : jobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-10 text-center text-slate-600">
            <FileText size={28} className="mb-3 text-slate-700" />
            <p className="text-xs font-bold text-slate-400">لا توجد ملفات مرفوعة حتى الآن</p>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {jobs.map((job) => {
              const extractedCandidate = job.extracted_data?.candidate;
              const candidate = extractedCandidate && typeof extractedCandidate === 'object' && !Array.isArray(extractedCandidate)
                ? extractedCandidate as Record<string, unknown>
                : {};
              const evidenceValue = job.extracted_data?.field_evidence;
              const evidence = evidenceValue && typeof evidenceValue === 'object' && !Array.isArray(evidenceValue)
                ? evidenceValue as Record<string, unknown>
                : {};
              const reviewValue = job.extracted_data?._review;
              const review = reviewValue && typeof reviewValue === 'object' && !Array.isArray(reviewValue)
                ? reviewValue as Record<string, unknown>
                : {};
              const reviewReasons = Array.isArray(review.reasons) ? review.reasons.filter((item): item is string => typeof item === 'string') : [];
              const fields = [
                ['Name', 'full_name'],
                ['Current role', 'current_role'],
                ['Target role', 'target_role'],
                ['Experience', 'years_experience'],
                ['Education', 'education'],
                ['Last company', 'last_company'],
                ['Skills', 'skills'],
              ] as const;

              return (
                <div key={job.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <FileText size={17} className="shrink-0 text-cyan-400" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-200">{job.original_filename}</p>
                      <p className="mt-1 text-[10px] text-slate-600">
                        {formatBytes(job.file_size)} · {new Date(job.created_at).toLocaleString()}
                        {job.candidate_id ? ` · Candidate ${job.candidate_id.slice(0, 8)}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/15 bg-amber-500/5 px-2.5 py-1.5 text-[10px] font-bold text-amber-300">
                        <Clock3 size={12} /> {statusLabel(job.status)}
                      </div>
                      <button
                        type="button"
                        onClick={() => void openSourceCv(job)}
                        disabled={openingJobId !== null}
                        className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] font-bold text-slate-300 hover:bg-white/5 disabled:opacity-40"
                      >
                        <FileText size={11} /> {openingJobId === job.id ? 'Opening...' : 'Open source CV'}
                      </button>
                      {job.candidate_id && review.profile_review_status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void approveProfile(job)}
                          disabled={reviewingJobId !== null}
                          className="flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-40"
                        >
                          <CheckCircle2 size={11} /> {reviewingJobId === job.id ? 'Approving...' : 'Approve for matching'}
                        </button>
                      )}
                      {review.profile_review_status === 'approved' && (
                        <span className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-[10px] font-bold text-emerald-300">
                          Profile approved
                        </span>
                      )}
                      {['uploaded', 'failed'].includes(job.status) && (
                        <button
                          type="button"
                          onClick={() => void retryDispatch(job)}
                          disabled={retryingJobId !== null}
                          className="flex items-center gap-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-40"
                        >
                          <RefreshCw size={11} className={retryingJobId === job.id ? 'animate-spin' : ''} />
                          {retryingJobId === job.id ? 'Retrying...' : 'Retry dispatch'}
                        </button>
                      )}
                    </div>
                  </div>

                  {(Object.keys(candidate).length > 0 || job.error_message) && (
                    <details className="rounded-lg border border-white/5 bg-black/20 p-3">
                      <summary className="cursor-pointer text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        Review extracted data and evidence
                      </summary>
                      {job.error_message && (
                        <p className="mt-3 rounded-md border border-amber-500/15 bg-amber-500/5 p-2 text-[10px] text-amber-300">
                          {job.error_message}
                        </p>
                      )}
                      {reviewReasons.length > 0 && (
                        <p className="mt-2 text-[10px] text-amber-300">Review flags: {reviewReasons.join(' · ')}</p>
                      )}
                      {!job.candidate_id && (
                        <p className="mt-2 text-[10px] text-amber-300">
                          No candidate record was created. Missing name or possible duplicate requires manual resolution before matching.
                        </p>
                      )}
                      {job.candidate_id && review.profile_review_status !== 'approved' && (
                        <p className="mt-2 text-[10px] text-slate-500">
                          Open the original CV and verify the extracted values and evidence before approving this profile for matching.
                        </p>
                      )}
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        {fields.map(([label, key]) => {
                          const value = candidate[key];
                          const displayValue = Array.isArray(value) ? value.join(', ') : value === null || value === undefined || value === '' ? '—' : String(value);
                          const rawEvidence = evidence[key];
                          const fieldEvidence = rawEvidence && typeof rawEvidence === 'object' && !Array.isArray(rawEvidence)
                            ? rawEvidence as Record<string, unknown>
                            : {};
                          const sourceText = typeof fieldEvidence.source_text === 'string' ? fieldEvidence.source_text : '';
                          const page = typeof fieldEvidence.page === 'number' ? ` · page ${fieldEvidence.page}` : '';
                          const confidence = typeof fieldEvidence.confidence === 'number' ? ` · confidence ${Math.round(fieldEvidence.confidence * 100)}%` : '';

                          return (
                            <div key={key} className="min-w-0">
                              <p className="text-[9px] font-black uppercase tracking-wider text-slate-500">{label}</p>
                              <p className="mt-1 break-words text-xs text-slate-200">{displayValue}</p>
                              {(sourceText || page || confidence) && (
                                <p className="mt-1 break-words text-[10px] leading-relaxed text-slate-500">
                                  Evidence: {sourceText || 'Source excerpt unavailable'}{page}{confidence}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {typeof review.possible_duplicate_candidate_id === 'string' && (
                        <p className="mt-3 text-[10px] text-amber-300">
                          Possible duplicate candidate: {review.possible_duplicate_candidate_id}
                        </p>
                      )}
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
