import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Briefcase,
  Box,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  BookOpen,
  Search,
  Plus,
  SquarePen,
  Trash2,
  Link2,
  Settings,
  Moon,
  Sun,
  Terminal,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Download,
  Upload,
  Edit3,
  Image,
  RefreshCw,
  X,
  Save,
  Layers,
  Clock,
  ArrowUpDown,
  AlertCircle,
  Hash,
} from 'lucide-react';
import {
  Exam,
  ExamAttempt,
  ExamCategory,
  LIBRARY_SUBJECTS,
  SiteBranding,
  DEFAULT_SITE_BRANDING,
} from '../types/exam';
import { compressImageDataUriIfNeeded } from '../utils/docxHelper';
import { MAX_LOGO_CHARS, sanitizeDocId } from '../firebase';
import { GitHubSyncConfig } from '../utils/githubSync';

interface DashboardViewProps {
  exams: Exam[];
  attempts: ExamAttempt[];
  isAdmin: boolean;
  branding?: SiteBranding;
  onUpdateBranding?: (branding: Partial<SiteBranding>) => void;
  isLibraryOpen: boolean;
  onOpenLibrary: () => void;
  onCloseLibrary: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onClearFilters: () => void;
  onStartExam: (examId: string, previewOnly?: boolean) => void;
  onReviewAttempt: (attempt: ExamAttempt) => void;
  onEditExam: (exam: Exam) => void;
  onCreateNewExam: () => void;
  onToggleFavorite: (examId: string) => void;
  onDeleteExam: (examId: string) => void;
  onExportExamsJson?: () => void;
  onImportExamsJson?: (exams: Exam[], importedBranding?: Partial<SiteBranding>) => void;
  onSyncCloud?: () => Promise<void>;
  isSyncingCloud?: boolean;
  githubConfig?: GitHubSyncConfig;
  onUpdateGitHubConfig?: (partial: Partial<GitHubSyncConfig>) => GitHubSyncConfig;
  onSyncGitHub?: (overrideCfg?: Partial<GitHubSyncConfig>) => Promise<boolean>;
  isSyncingGitHub?: boolean;
  cloudSynced?: boolean;
  isLoadingExams?: boolean;
  cloudLoadError?: string | null;
  onReloadFromCloud?: () => Promise<void>;
  syncFeedbackMessage?: string | null;
  onDismissSyncFeedback?: () => void;
  unsyncedExamIds?: string[];
  onRetrySyncExam?: (exam: Exam) => Promise<void>;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  lastActiveExamId?: string | null;
  savedLibraryScrollY?: number;
  restoreScrollTrigger?: number;
}

type SortField = 'id' | 'category' | 'title' | 'date';
type SortOrder = 'asc' | 'desc';

const MANUAL_DONE_STORAGE_KEY = 'luyende_manual_done_exams_prod_v1';

function normalizeSubjectCategory(cat: ExamCategory): ExamCategory {
  if ((LIBRARY_SUBJECTS as string[]).includes(cat)) {
    return cat;
  }
  if (cat === 'Lớp 12' || cat === 'Lớp 11' || cat === 'Lớp 10') {
    return 'Lịch sử';
  }
  if (cat === 'Đề thi THPT') {
    return 'Sinh học';
  }
  if (cat === 'Đại Học') {
    return 'Toán';
  }
  return 'Lịch sử';
}

function getExamDisplayCode(exam: Exam): string {
  if (exam.examCode && String(exam.examCode).trim()) {
    return String(exam.examCode).trim();
  }
  let hash = 0;
  for (let i = 0; i < exam.id.length; i++) {
    hash = (hash * 31 + exam.id.charCodeAt(i)) >>> 0;
  }
  return String(10000 + (hash % 90000));
}

const DefaultBrandEmblem: React.FC<{ className?: string }> = ({
  className = 'w-full h-full',
}) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <circle cx="32" cy="32" r="29" fill="#fff" stroke="#dc2626" strokeWidth="3.5" />
    <circle
      cx="32"
      cy="32"
      r="23"
      fill="#eff6ff"
      stroke="#0284c7"
      strokeWidth="1.5"
      strokeDasharray="3 2"
    />
    <path
      d="M16 40 C22 37, 28 38, 32 41 C36 38, 42 37, 48 40 L48 45 C42 42, 36 43, 32 46 C28 43, 22 42, 16 45 Z"
      fill="#0284c7"
    />
    <path
      d="M32 16 C35 21, 37 24, 34 29 C36 27, 37 30, 32 34 C27 30, 28 27, 30 29 C27 24, 29 21, 32 16 Z"
      fill="#ef4444"
    />
    <rect x="30.5" y="33" width="3" height="7" rx="1" fill="#dc2626" />
  </svg>
);

export const DashboardView: React.FC<DashboardViewProps> = ({
  exams,
  attempts,
  isAdmin,
  branding = DEFAULT_SITE_BRANDING,
  onUpdateBranding,
  isLibraryOpen,
  onOpenLibrary,
  onCloseLibrary,
  searchQuery,
  onSearchChange,
  onStartExam,
  onReviewAttempt,
  onEditExam,
  onCreateNewExam,
  onDeleteExam,
  onExportExamsJson,
  onImportExamsJson,
  isSyncingCloud = false,
  githubConfig,
  onUpdateGitHubConfig,
  onSyncGitHub,
  isSyncingGitHub = false,
  cloudSynced = false,
  isLoadingExams = false,
  cloudLoadError = null,
  onReloadFromCloud,
  syncFeedbackMessage,
  onDismissSyncFeedback,
  unsyncedExamIds = [],
  onRetrySyncExam,
  darkMode = true,
  onToggleDarkMode,
  lastActiveExamId = null,
  savedLibraryScrollY = 0,
  restoreScrollTrigger = 0,
}) => {
  const [filterNotDone, setFilterNotDone] = useState<boolean>(true);
  const [filterDone, setFilterDone] = useState<boolean>(true);
  const [mobileFiltersExpanded, setMobileFiltersExpanded] = useState<boolean>(false);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSubjectPresetRef = useRef<ExamCategory | null>(null);
  const [quickCodeInput, setQuickCodeInput] = useState<string>('');
  const [quickCodeError, setQuickCodeError] = useState<string>('');

  // Mặc định lúc mới mở thư viện không tích chọn toàn bộ đề các môn
  const [selectedSubjects, setSelectedSubjects] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    LIBRARY_SUBJECTS.forEach((s) => {
      map[s] = false;
    });
    return map;
  });

  useEffect(() => {
    if (isLibraryOpen) {
      const resetMap: Record<string, boolean> = {};
      LIBRARY_SUBJECTS.forEach((s) => {
        resetMap[s] = false;
      });
      if (pendingSubjectPresetRef.current) {
        resetMap[pendingSubjectPresetRef.current] = true;
        pendingSubjectPresetRef.current = null;
      }
      setSelectedSubjects(resetMap);
      setMobileFiltersExpanded(false);
    }
  }, [isLibraryOpen]);

  const [manualDoneMap, setManualDoneMap] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(MANUAL_DONE_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {};
  });

  const [sortField, setSortField] = useState<SortField>('date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [copiedExamId, setCopiedExamId] = useState<string | null>(null);
  const [showAdminHint, setShowAdminHint] = useState<boolean>(false);
  const [isEditingBranding, setIsEditingBranding] = useState<boolean>(false);
  const [isEditingGitHubConfig, setIsEditingGitHubConfig] = useState<boolean>(false);
  const [examPendingDelete, setExamPendingDelete] = useState<Exam | null>(null);
  const [editTitle, setEditTitle] = useState<string>(branding.title);
  const [editSubtitle, setEditSubtitle] = useState<string>(branding.subtitle);
  const [editVersion, setEditVersion] = useState<string>(branding.version);
  const [editLogoUrl, setEditLogoUrl] = useState<string>(branding.logoUrl || '');
  const [brandingLogoError, setBrandingLogoError] = useState<string>('');
  const [retryingExamId, setRetryingExamId] = useState<string | null>(null);
  const brandingLogoInputRef = useRef<HTMLInputElement | null>(null);

  const [ghToken, setGhToken] = useState<string>(githubConfig?.token || '');
  const [ghOwner, setGhOwner] = useState<string>(githubConfig?.owner || 'kongwuengcpp');
  const [ghRepo, setGhRepo] = useState<string>(
    githubConfig?.repo || 'KwuengVibeCode.github.io'
  );
  const [ghBranch, setGhBranch] = useState<string>(githubConfig?.branch || 'main');
  const [ghFilePath, setGhFilePath] = useState<string>(
    githubConfig?.filePath || 'public/exams.json'
  );
  const [ghAutoSync, setGhAutoSync] = useState<boolean>(
    githubConfig?.autoSync ?? true
  );

  useEffect(() => {
    if (!githubConfig) return;
    setGhToken(githubConfig.token || '');
    setGhOwner(githubConfig.owner || 'kongwuengcpp');
    setGhRepo(githubConfig.repo || 'KwuengVibeCode.github.io');
    setGhBranch(githubConfig.branch || 'main');
    setGhFilePath(githubConfig.filePath || 'public/exams.json');
    setGhAutoSync(githubConfig.autoSync ?? true);
  }, [githubConfig]);

  const unsyncedSet = useMemo(() => {
    const s = new Set<string>();
    unsyncedExamIds.forEach((id) => {
      s.add(id);
      s.add(sanitizeDocId(id));
    });
    return s;
  }, [unsyncedExamIds]);

  useEffect(() => {
    setEditTitle(branding.title);
    setEditSubtitle(branding.subtitle);
    setEditVersion(branding.version);
    setEditLogoUrl(branding.logoUrl || '');
    setBrandingLogoError('');
  }, [branding]);

  useEffect(() => {
    if (!isEditingBranding && !isEditingGitHubConfig && !examPendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (examPendingDelete) setExamPendingDelete(null);
        else if (isEditingGitHubConfig) setIsEditingGitHubConfig(false);
        else if (isEditingBranding) setIsEditingBranding(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditingBranding, isEditingGitHubConfig, examPendingDelete]);

  const hasGitHubToken = Boolean(githubConfig?.token?.trim());

  const handleTriggerGitHubSyncClick = () => {
    if (!hasGitHubToken) {
      setIsEditingGitHubConfig(true);
      return;
    }
    if (onSyncGitHub) {
      void onSyncGitHub();
    }
  };

  // Khôi phục đúng vị trí cuộn của đề vừa làm khi nhấn Quay lại từ màn hình làm bài / chỉnh sửa
  useEffect(() => {
    if (!isLibraryOpen || !restoreScrollTrigger) return;
    const raf = window.requestAnimationFrame(() => {
      if (typeof savedLibraryScrollY === 'number' && savedLibraryScrollY > 0) {
        window.scrollTo({ top: savedLibraryScrollY, behavior: 'instant' });
      }
      if (lastActiveExamId) {
        const nodes = document.querySelectorAll<HTMLElement>('[data-exam-id]');
        let targetEl: HTMLElement | null = null;
        nodes.forEach((node) => {
          const attr = node.getAttribute('data-exam-id') || '';
          if (
            (attr === lastActiveExamId ||
              sanitizeDocId(attr) === sanitizeDocId(lastActiveExamId)) &&
            node.offsetParent !== null
          ) {
            targetEl = node;
          }
        });
        if (targetEl) {
          const rect = (targetEl as HTMLElement).getBoundingClientRect();
          const inViewport =
            rect.top >= 72 && rect.bottom <= window.innerHeight - 24;
          if (!inViewport || !savedLibraryScrollY) {
            (targetEl as HTMLElement).scrollIntoView({
              block: 'center',
              behavior: 'instant',
            });
          }
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isLibraryOpen, restoreScrollTrigger, lastActiveExamId, savedLibraryScrollY]);

  const handleSaveBranding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateBranding) return;
    if (editLogoUrl.trim().length > MAX_LOGO_CHARS) {
      setBrandingLogoError(
        `Ảnh logo quá lớn (${Math.ceil(editLogoUrl.length / 1024)} KB). Hãy chọn ảnh nhỏ hơn.`
      );
      return;
    }
    onUpdateBranding({
      title: editTitle.trim() || DEFAULT_SITE_BRANDING.title,
      subtitle: editSubtitle.trim() || DEFAULT_SITE_BRANDING.subtitle,
      version: editVersion.trim() || DEFAULT_SITE_BRANDING.version,
      logoUrl: editLogoUrl.trim(),
    });
    setIsEditingBranding(false);
  };

  const handleResetBranding = () => {
    if (!onUpdateBranding) return;
    onUpdateBranding(DEFAULT_SITE_BRANDING);
    setEditTitle(DEFAULT_SITE_BRANDING.title);
    setEditSubtitle(DEFAULT_SITE_BRANDING.subtitle);
    setEditVersion(DEFAULT_SITE_BRANDING.version);
    setEditLogoUrl('');
    setBrandingLogoError('');
    setIsEditingBranding(false);
  };

  const handleLogoUpload = (file: File) => {
    setBrandingLogoError('');
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const compressed = await compressImageDataUriIfNeeded(reader.result, 350_000);
        if (compressed.length > MAX_LOGO_CHARS) {
          setBrandingLogoError(
            `Ảnh logo quá lớn (${Math.ceil(compressed.length / 1024)} KB) sau khi nén. Hãy chọn ảnh PNG/JPG/WebP nhẹ hơn.`
          );
          return;
        }
        setEditLogoUrl(compressed);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleManualDone = (examId: string) => {
    setManualDoneMap((prev) => {
      const next = { ...prev, [examId]: !prev[examId] };
      try {
        localStorage.setItem(MANUAL_DONE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleSubject = (subject: string) => {
    setSelectedSubjects((prev) => ({
      ...prev,
      [subject]: !prev[subject],
    }));
  };

  const clearAllSubjectFilters = () => {
    const resetMap: Record<string, boolean> = {};
    LIBRARY_SUBJECTS.forEach((s) => {
      resetMap[s] = false;
    });
    setSelectedSubjects(resetMap);
  };

  const handleOpenLibraryWithSubject = (subject: ExamCategory) => {
    pendingSubjectPresetRef.current = subject;
    onOpenLibrary();
  };

  const handleQuickCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickCodeInput.trim();
    if (!raw) return;
    setQuickCodeError('');

    let targetKey = raw;
    try {
      if (raw.includes('http://') || raw.includes('https://')) {
        const u = new URL(raw);
        targetKey = u.searchParams.get('de') || raw;
      } else if (raw.includes('de=')) {
        const m = raw.match(/[?&]de=([^&#]+)/);
        if (m?.[1]) targetKey = decodeURIComponent(m[1]);
      }
    } catch {
      // keep raw
    }

    const found = exams.find(
      (item) =>
        item.id === targetKey ||
        sanitizeDocId(item.id) === sanitizeDocId(targetKey) ||
        getExamDisplayCode(item) === targetKey
    );

    if (found) {
      setQuickCodeInput('');
      onStartExam(found.id, false);
    } else {
      setQuickCodeError(`Không tìm thấy đề thi có mã "${targetKey}".`);
    }
  };

  const handleSortClick = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const handleCopyExamLink = (examId: string) => {
    const basePath = window.location.pathname
      .replace(/\/index\.html$/i, '')
      .replace(/\/(?:thu-vien|(?:nguoi-dung\/)?tao-de)\/?$/i, '')
      .replace(/\/+$/, '');
    const url = `${window.location.origin}${basePath}/?de=${encodeURIComponent(examId)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedExamId(examId);
    window.setTimeout(() => {
      setCopiedExamId((prev) => (prev === examId ? null : prev));
    }, 2000);
  };

  const handleJsonFileUpload = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && onImportExamsJson) {
        onImportExamsJson(parsed as Exam[]);
      } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.exams) && onImportExamsJson) {
        onImportExamsJson(parsed.exams as Exam[], parsed.branding);
      }
    } catch {
      // ignore invalid json
    } finally {
      if (jsonInputRef.current) {
        jsonInputRef.current.value = '';
      }
    }
  };

  // Compute subject counts across all exams
  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    LIBRARY_SUBJECTS.forEach((s) => {
      counts[s] = 0;
    });
    exams.forEach((exam) => {
      const subj = normalizeSubjectCategory(exam.category);
      counts[subj] = (counts[subj] || 0) + 1;
    });
    return counts;
  }, [exams]);

  const activeSubjects = useMemo(
    () =>
      LIBRARY_SUBJECTS.filter((s) => (subjectCounts[s] || 0) > 0).sort(
        (a, b) => (subjectCounts[b] || 0) - (subjectCounts[a] || 0)
      ),
    [subjectCounts]
  );

  // Map latest attempt per examId
  const latestAttemptByExamId = useMemo(() => {
    const map: Record<string, ExamAttempt> = {};
    for (const att of attempts) {
      if (!map[att.examId]) {
        map[att.examId] = att;
      }
    }
    return map;
  }, [attempts]);

  const completedExamCount = useMemo(
    () =>
      exams.filter(
        (e) => Boolean(latestAttemptByExamId[e.id]) || Boolean(manualDoneMap[e.id])
      ).length,
    [exams, latestAttemptByExamId, manualDoneMap]
  );

  const selectedSubjectCount = useMemo(
    () => LIBRARY_SUBJECTS.filter((s) => Boolean(selectedSubjects[s])).length,
    [selectedSubjects]
  );

  // Filter and sort exams for Thư Viện Đề Thi
  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const hasActiveSubjectFilter = selectedSubjectCount > 0;

    const list = exams.filter((exam) => {
      const subj = normalizeSubjectCategory(exam.category);
      if (hasActiveSubjectFilter && !selectedSubjects[subj]) return false;

      const hasAttempt = Boolean(latestAttemptByExamId[exam.id]);
      const isDone = hasAttempt || Boolean(manualDoneMap[exam.id]);

      if (isDone && !filterDone) return false;
      if (!isDone && !filterNotDone) return false;

      if (q) {
        const code = (exam.examCode || exam.id).toLowerCase();
        const matchTitle = exam.title.toLowerCase().includes(q);
        const matchSubj = subj.toLowerCase().includes(q);
        const matchCode = code.includes(q);
        if (!matchTitle && !matchSubj && !matchCode) return false;
      }

      return true;
    });

    const extractIdTs = (id: string) => {
      const m = id.match(/(\d{10,})/);
      return m ? Number(m[1]) : 0;
    };

    const parseDateScore = (e: Exam) => {
      const parts = (e.createdAt || '').split('/');
      const d = /^\d+$/.test(parts[0] || '') ? parts[0].padStart(2, '0') : '01';
      const m = /^\d+$/.test(parts[1] || '') ? parts[1].padStart(2, '0') : '01';
      const y = /^\d{4}$/.test(parts[2] || '') ? parts[2] : '2026';
      const tParts = (e.uploadTime || '11:00').split(':');
      const hh = /^\d+$/.test(tParts[0] || '') ? tParts[0].padStart(2, '0') : '11';
      const mm = /^\d+$/.test(tParts[1] || '') ? tParts[1].padStart(2, '0') : '00';
      const score = Number(`${y}${m}${d}${hh}${mm}`);
      return Number.isFinite(score) ? score : 0;
    };

    return [...list].sort((a, b) => {
      const dir = sortOrder === 'asc' ? 1 : -1;
      if (sortField === 'id') {
        const cmp = getExamDisplayCode(a).localeCompare(getExamDisplayCode(b));
        if (cmp !== 0) return cmp * dir;
      } else if (sortField === 'category') {
        const catA = normalizeSubjectCategory(a.category);
        const catB = normalizeSubjectCategory(b.category);
        const cmp = catA.localeCompare(catB, 'vi');
        if (cmp !== 0) return cmp * dir;
      } else if (sortField === 'title') {
        const cmp = a.title.localeCompare(b.title, 'vi');
        if (cmp !== 0) return cmp * dir;
      } else {
        const diff = parseDateScore(a) - parseDateScore(b);
        if (diff !== 0) return diff * dir;
      }

      const tsDiff = extractIdTs(a.id) - extractIdTs(b.id);
      if (tsDiff !== 0) return tsDiff * dir;
      return a.id.localeCompare(b.id) * dir;
    });
  }, [
    exams,
    selectedSubjects,
    selectedSubjectCount,
    latestAttemptByExamId,
    manualDoneMap,
    filterDone,
    filterNotDone,
    searchQuery,
    sortField,
    sortOrder,
  ]);

  // Unified GitHub Config Modal
  const renderGitHubConfigModal = () => {
    if (!isEditingGitHubConfig || !isAdmin) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="github-config-modal-title"
        onClick={() => setIsEditingGitHubConfig(false)}
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="app-modal w-full max-w-lg rounded-2xl p-6 sm:p-7 space-y-5 text-left"
        >
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4" />
              </div>
              <div>
                <h3
                  id="github-config-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  Cấu hình đồng bộ GitHub
                </h3>
                <p className="text-xs text-slate-500">
                  Đẩy trực tiếp vào <code className="font-mono">public/exams.json</code> trên GitHub
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsEditingGitHubConfig(false)}
              aria-label="Đóng cửa sổ"
              className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-3.5 text-xs text-slate-700 space-y-1.5 leading-relaxed">
            <div className="font-bold text-[#1d4ed8]">
              Hướng dẫn lấy GitHub Token (chỉ thiết lập 1 lần):
            </div>
            <div>
              1. GitHub &rarr; <strong>Settings</strong> &rarr; <strong>Developer settings</strong> &rarr; <strong>Personal access tokens</strong> &rarr; <strong>Tokens (classic)</strong>.
            </div>
            <div>
              2. Bấm <strong>Generate new token (classic)</strong> &rarr; Tích chọn ô <strong>repo</strong> &rarr; Dán mã <code className="font-mono">ghp_...</code> vào bên dưới.
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const nextCfg: Partial<GitHubSyncConfig> = {
                token: ghToken.trim(),
                owner: ghOwner.trim() || 'kongwuengcpp',
                repo: ghRepo.trim() || 'KwuengVibeCode.github.io',
                branch: ghBranch.trim() || 'main',
                filePath: ghFilePath.trim() || 'public/exams.json',
                autoSync: ghAutoSync,
              };
              onUpdateGitHubConfig?.(nextCfg);
              setIsEditingGitHubConfig(false);
              if (nextCfg.token && onSyncGitHub) {
                await onSyncGitHub(nextCfg);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="gh-token-input"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                GitHub Personal Access Token
              </label>
              <input
                id="gh-token-input"
                type="password"
                value={ghToken}
                onChange={(e) => setGhToken(e.target.value)}
                placeholder="Dán mã ghp_... hoặc github_pat_..."
                className="app-input w-full rounded-xl px-3.5 py-2.5 text-xs font-mono"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gh-owner-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Tài khoản GitHub (Owner)
                </label>
                <input
                  id="gh-owner-input"
                  type="text"
                  value={ghOwner}
                  onChange={(e) => setGhOwner(e.target.value)}
                  placeholder="kongwuengcpp"
                  className="app-input w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="gh-repo-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Tên Repository
                </label>
                <input
                  id="gh-repo-input"
                  type="text"
                  value={ghRepo}
                  onChange={(e) => setGhRepo(e.target.value)}
                  placeholder="KwuengVibeCode.github.io"
                  className="app-input w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gh-branch-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Nhánh (Branch)
                </label>
                <input
                  id="gh-branch-input"
                  type="text"
                  value={ghBranch}
                  onChange={(e) => setGhBranch(e.target.value)}
                  placeholder="main"
                  className="app-input w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="gh-path-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Đường dẫn file đề tĩnh
                </label>
                <input
                  id="gh-path-input"
                  type="text"
                  value={ghFilePath}
                  onChange={(e) => setGhFilePath(e.target.value)}
                  placeholder="public/exams.json"
                  className="app-input w-full rounded-xl px-3.5 py-2 text-xs font-mono"
                  required
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={ghAutoSync}
                onChange={(e) => setGhAutoSync(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8] accent-[#1d4ed8] cursor-pointer"
              />
              <span>
                Tự động đẩy lên GitHub khi Tạo mới, Sửa hoặc Xoá đề thi
              </span>
            </label>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateGitHubConfig?.({
                    token: ghToken.trim(),
                    owner: ghOwner.trim() || 'kongwuengcpp',
                    repo: ghRepo.trim() || 'KwuengVibeCode.github.io',
                    branch: ghBranch.trim() || 'main',
                    filePath: ghFilePath.trim() || 'public/exams.json',
                    autoSync: ghAutoSync,
                  });
                  setIsEditingGitHubConfig(false);
                }}
                className="app-btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Chỉ lưu cấu hình
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingGitHubConfig(false)}
                  className="app-btn-secondary px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isSyncingGitHub}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGitHub ? 'animate-spin' : ''}`} />
                  <span>Lưu &amp; Đồng bộ ngay</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  };

  // Unified Branding Modal shared between View 1 & View 2
  const renderBrandingModal = () => {
    if (!isEditingBranding || !isAdmin) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="branding-modal-title"
        onClick={() => setIsEditingBranding(false)}
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="app-modal w-full max-w-lg rounded-2xl p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-[#1d4ed8] flex items-center justify-center shrink-0">
                <Edit3 className="w-4 h-4" />
              </div>
              <div>
                <h3 id="branding-modal-title" className="text-base font-extrabold text-slate-900">
                  Chỉnh sửa thông tin trang
                </h3>
                <p className="text-xs text-slate-500">
                  Thay đổi tên trang, mục giới thiệu/ghi công, phiên bản và logo
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsEditingBranding(false)}
              aria-label="Đóng cửa sổ"
              className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveBranding} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Logo / Biểu tượng trang
              </label>
              <div className="flex items-center gap-4 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-1 overflow-hidden shrink-0">
                  {editLogoUrl ? (
                    <img
                      src={editLogoUrl}
                      alt="Logo xem trước"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain rounded-lg"
                    />
                  ) : (
                    <DefaultBrandEmblem />
                  )}
                </div>

                <div className="flex-1 space-y-1.5">
                  <input
                    ref={brandingLogoInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Tải ảnh logo từ máy"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleLogoUpload(file);
                    }}
                    className="sr-only"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => brandingLogoInputRef.current?.click()}
                      className="app-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Image className="w-3.5 h-3.5 text-[#1d4ed8]" />
                      <span>Tải ảnh mới</span>
                    </button>
                    {editLogoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditLogoUrl('');
                          setBrandingLogoError('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Dùng logo mặc định
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Hỗ trợ PNG, JPG, SVG hoặc WebP vuông tỉ lệ 1:1
                  </p>
                  {brandingLogoError && (
                    <p className="text-xs font-semibold text-rose-600">{brandingLogoError}</p>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="edit-site-title" className="block text-xs font-bold text-slate-700 mb-1.5">
                Tiêu đề chính trang web
              </label>
              <input
                id="edit-site-title"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault();
                }}
                placeholder="Ví dụ: Ôn Tập Online"
                className="app-input w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="edit-site-subtitle" className="block text-xs font-bold text-slate-700">
                  Mục giới thiệu / Người tạo / Ghi công đóng góp
                </label>
                <span className="text-[11px] font-medium text-slate-400">
                  Nhấn Enter để xuống dòng
                </span>
              </div>
              <textarea
                id="edit-site-subtitle"
                rows={4}
                value={editSubtitle}
                onChange={(e) => setEditSubtitle(e.target.value)}
                placeholder={
                  'Ví dụ:\nFrom : NguyenCongQuang\nMục tri ân người đóng góp sửa chữa đáp án :\n- Bạn A\n- Bạn B'
                }
                className="app-input w-full rounded-xl px-3.5 py-2.5 text-sm font-medium leading-relaxed resize-y"
                required
              />
            </div>

            <div>
              <label htmlFor="edit-site-version" className="block text-xs font-bold text-slate-700 mb-1.5">
                Nhãn phiên bản
              </label>
              <input
                id="edit-site-version"
                type="text"
                value={editVersion}
                onChange={(e) => setEditVersion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault();
                }}
                placeholder="Ví dụ: VERSION 4.16"
                className="app-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono font-medium"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleResetBranding}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Khôi phục mặc định</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingBranding(false)}
                  className="app-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="app-btn-primary inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu thay đổi</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    );
  };

  // =========================================================================
  // VIEW 1: Entrance Workspace (Editorial Split Showcase)
  // =========================================================================
  if (!isLibraryOpen) {
    return (
      <div className="min-h-screen flex flex-col app-canvas">
        {/* Clean Minimal Top Bar */}
        <header className="app-header sticky top-0 z-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 overflow-hidden shrink-0">
                {branding.logoUrl ? (
                  <img
                    src={branding.logoUrl}
                    alt="Logo trang"
                    className="w-full h-full object-contain rounded-sm"
                  />
                ) : (
                  <DefaultBrandEmblem />
                )}
              </div>
              <span className="text-sm font-extrabold text-slate-900 truncate">
                {branding.title}
              </span>
              {branding.version && (
                <span className="hidden sm:inline font-mono text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                  · {branding.version}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  onClick={onCreateNewExam}
                  className="app-btn-secondary hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <Box className="w-3.5 h-3.5 text-[#1d4ed8]" />
                  <span>Công cụ tạo đề</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAdminHint((prev) => !prev)}
                aria-label="Cài đặt hệ thống"
                title="Thông tin hệ thống & Quyền Admin"
                className="app-btn-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
              >
                <Settings className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onToggleDarkMode?.()}
                aria-label={darkMode ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
                title={darkMode ? 'Chế độ sáng' : 'Chế độ tối'}
                className="app-btn-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        {showAdminHint && (
          <div className="fixed top-16 right-4 sm:right-6 z-30 max-w-xs app-modal rounded-xl p-4 text-xs space-y-2">
            <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#1d4ed8]" />
                <span>Trạng thái quyền hạn</span>
              </span>
              <button
                type="button"
                onClick={() => setShowAdminHint(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {isAdmin ? (
              <p className="text-emerald-700 font-medium leading-relaxed">
                Đang bật quyền <strong>Admin</strong>. Các công cụ soạn đề, chỉnh sửa thông tin trang và đồng bộ GitHub đã sẵn sàng.
              </p>
            ) : (
              <p className="text-slate-600 leading-relaxed">
                Chỉ Admin mới có quyền tạo và đồng bộ đề thi. Mở Console (F12) và nhập lệnh{' '}
                <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-900">
                  admin(&quot;...&quot;)
                </code>{' '}
                để mở khoá.
              </p>
            )}
          </div>
        )}

        {/* Main Entrance Canvas */}
        <main className="flex-1 bg-academic-grid flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-5xl space-y-4">
            {syncFeedbackMessage && (
              <div className="px-4 py-3 rounded-xl text-xs font-semibold bg-slate-900 text-white shadow-lg flex items-center justify-between gap-3">
                <span className="leading-relaxed">{syncFeedbackMessage}</span>
                {onDismissSyncFeedback && (
                  <button
                    type="button"
                    onClick={onDismissSyncFeedback}
                    aria-label="Đóng thông báo"
                    className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className="app-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
              {/* Left Column: Brand Identity, Credits & Real Data Metrics (7 cols) */}
              <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-8">
                <div className="space-y-6">
                  {/* Identity Header */}
                  <div className="flex items-start gap-4 sm:gap-5">
                    <div className="relative shrink-0">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white border border-slate-200 flex items-center justify-center p-1.5 overflow-hidden">
                        {branding.logoUrl ? (
                          <img
                            src={branding.logoUrl}
                            alt="Logo trang ôn tập"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain rounded-xl"
                          />
                        ) : (
                          <DefaultBrandEmblem />
                        )}
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setIsEditingBranding(true)}
                          title="Chỉnh sửa logo, tên trang, giới thiệu & phiên bản"
                          className="absolute -top-2 -right-2 w-7 h-7 rounded-lg bg-[#1d4ed8] hover:bg-blue-800 text-white flex items-center justify-center shadow-xs cursor-pointer transition-transform hover:scale-105"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="min-w-0 pt-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-semibold text-slate-400 uppercase tracking-wider">
                        <span>Nền tảng luyện đề trực tuyến</span>
                        {branding.version && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{branding.version}</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
                          {branding.title}
                        </h1>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setIsEditingBranding(true)}
                          className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Chỉnh sửa thông tin &amp; mục ghi công</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Credits & Introduction Block */}
                  <div className="pt-5 border-t border-slate-200/80 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Giới thiệu &amp; Đóng góp
                    </div>
                    <p className="text-sm sm:text-[15px] font-medium text-slate-700 whitespace-pre-line leading-relaxed">
                      {branding.subtitle}
                    </p>
                  </div>
                </div>

                {/* Live Data Summary Strip (Purely real dataset counts, tabular numerals) */}
                <div className="pt-5 border-t border-slate-200/80 grid grid-cols-3 divide-x divide-slate-200/80">
                  <div className="pr-3 sm:pr-5">
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-mono-num">
                      {exams.length}
                    </div>
                    <div className="text-[11px] sm:text-xs font-medium text-slate-500 mt-0.5">
                      Đề thi sẵn sàng
                    </div>
                  </div>
                  <div className="px-3 sm:px-5">
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-mono-num">
                      {activeSubjects.length}
                    </div>
                    <div className="text-[11px] sm:text-xs font-medium text-slate-500 mt-0.5">
                      Môn học
                    </div>
                  </div>
                  <div className="pl-3 sm:pl-5">
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 font-mono-num">
                      {completedExamCount}
                    </div>
                    <div className="text-[11px] sm:text-xs font-medium text-slate-500 mt-0.5">
                      Đề đã làm
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Action Panel (5 cols) */}
              <div className="lg:col-span-5 app-surface-subtle border-t lg:border-t-0 lg:border-l border-slate-200/80 p-6 sm:p-9 flex flex-col justify-between gap-6">
                <div className="space-y-6">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                      Truy cập thư viện
                    </div>
                    <button
                      type="button"
                      onClick={onOpenLibrary}
                      className="app-btn-primary w-full py-4 px-5 rounded-xl font-bold text-sm flex items-center justify-between gap-3 shadow-sm cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Briefcase className="w-4 h-4 shrink-0" />
                        <span className="uppercase tracking-[0.04em]">MỞ THƯ VIỆN ĐỀ THI</span>
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                    <p className="text-xs text-slate-500 mt-2.5 leading-relaxed">
                      Hỗ trợ đầy đủ 3 phần: Trắc nghiệm, Đúng/Sai và Trả lời ngắn kèm bảng số liệu.
                    </p>
                  </div>

                  {/* Subject Quick Jump (Interactive tabs backed by actual active exams) */}
                  {activeSubjects.length > 0 && (
                    <div className="pt-5 border-t border-slate-200/80 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        <span>Vào nhanh theo môn</span>
                        <span className="font-mono-num">{activeSubjects.length} môn</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeSubjects.slice(0, 6).map((subject) => (
                          <button
                            key={subject}
                            type="button"
                            onClick={() => handleOpenLibraryWithSubject(subject)}
                            className="app-btn-secondary px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>{subject}</span>
                            <span className="font-mono-num text-[11px] text-slate-400">
                              {subjectCounts[subject]}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quick Exam Code / Link Jump */}
                  <div className="pt-5 border-t border-slate-200/80 space-y-2">
                    <label
                      htmlFor="quick-exam-code-input"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      Mở nhanh bằng mã đề
                    </label>
                    <form onSubmit={handleQuickCodeSubmit} className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="quick-exam-code-input"
                          type="text"
                          value={quickCodeInput}
                          onChange={(e) => {
                            setQuickCodeInput(e.target.value);
                            if (quickCodeError) setQuickCodeError('');
                          }}
                          placeholder="Nhập mã 5 số hoặc link ?de=..."
                          className="app-input w-full rounded-xl pl-8 pr-3 py-2 text-xs font-mono"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={!quickCodeInput.trim()}
                        className="app-btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Vào đề
                      </button>
                    </form>
                    {quickCodeError && (
                      <p className="text-xs font-medium text-rose-600">{quickCodeError}</p>
                    )}
                  </div>
                </div>

                {/* Admin Quick Controls (Visible only when Admin console key unlocked) */}
                {isAdmin && (
                  <div className="pt-5 border-t border-slate-200/80 space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                      Quản trị viên (Admin)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onCreateNewExam}
                        className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-[#1d4ed8] text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Box className="w-3.5 h-3.5 shrink-0" />
                        <span>MỞ CÔNG CỤ TẠO ĐỀ</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleTriggerGitHubSyncClick}
                        disabled={isSyncingGitHub}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-700 text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 shrink-0 ${isSyncingGitHub ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {isSyncingGitHub
                            ? 'Đang đẩy...'
                            : hasGitHubToken
                            ? 'Đồng bộ GitHub'
                            : 'Cấu hình GitHub'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsEditingGitHubConfig(true)}
                        title="Cấu hình GitHub Token & Repository"
                        className="app-btn-secondary px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Token
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>

        {renderBrandingModal()}
        {renderGitHubConfigModal()}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: Exam Library (Clean Split Workspace)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col app-canvas">
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Nhập dữ liệu đề thi (.json)"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleJsonFileUpload(f);
        }}
        className="sr-only"
      />

      {/* Top Bar Contract: Zone 1 Brand | Zone 2 Search | Zone 3 Actions */}
      <header className="app-header sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-3.5 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-3">
          {/* Zone 1: Title & Sync State */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onCloseLibrary}
              title="Về trang giới thiệu"
              className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/80 text-[#1d4ed8] flex items-center justify-center shrink-0 cursor-pointer hover:bg-blue-100/70 transition-colors"
            >
              <Briefcase className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight truncate">
                Thư Viện Đề Thi
              </h1>
              <p
                className={`text-[11px] font-medium truncate flex items-center gap-1 ${
                  cloudLoadError
                    ? 'text-rose-600'
                    : isLoadingExams && !cloudSynced
                    ? 'text-amber-700'
                    : cloudSynced
                    ? 'text-emerald-700'
                    : 'text-slate-400'
                }`}
              >
                {cloudLoadError ? (
                  <>
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>Kết nối gián đoạn · Nhấn tải lại</span>
                  </>
                ) : isLoadingExams && !cloudSynced ? (
                  <>
                    <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                    <span>Đang tải đề thi...</span>
                  </>
                ) : cloudSynced ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span>Đã đồng bộ dữ liệu</span>
                  </>
                ) : (
                  <span>Đang kết nối...</span>
                )}
              </p>
            </div>
          </div>

          {/* Zone 2 & 3: Search + Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:block relative w-52 md:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Tìm kiếm đề thi"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Tìm tên đề, mã ID..."
                className="app-input w-full rounded-xl pl-8 pr-3 py-1.5 text-xs"
              />
            </div>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleTriggerGitHubSyncClick}
                  disabled={isSyncingGitHub || isSyncingCloud}
                  title={
                    hasGitHubToken
                      ? `Đẩy toàn bộ đề vào public/exams.json (${githubConfig?.owner}/${githubConfig?.repo})`
                      : 'Cấu hình GitHub Token'
                  }
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      isSyncingGitHub || isSyncingCloud ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {isSyncingGitHub
                      ? 'Đang đẩy...'
                      : hasGitHubToken
                      ? 'Đồng bộ GitHub'
                      : 'Cấu hình GitHub'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingGitHubConfig(true)}
                  title="Cấu hình GitHub Token"
                  className="app-btn-secondary hidden sm:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Token</span>
                </button>

                {onExportExamsJson && (
                  <button
                    type="button"
                    onClick={onExportExamsJson}
                    title="Xuất file exams.json sao lưu"
                    className="app-btn-secondary hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-[#1d4ed8]" />
                    <span>Xuất JSON</span>
                  </button>
                )}

                {onImportExamsJson && (
                  <button
                    type="button"
                    onClick={() => jsonInputRef.current?.click()}
                    title="Nhập dữ liệu đề thi từ file .json"
                    className="app-btn-secondary hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Nhập JSON</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onCreateNewExam}
                  className="app-btn-primary hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>TẠO ĐỀ MỚI</span>
                </button>
              </>
            )}

            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
                title={darkMode ? 'Chế độ sáng' : 'Chế độ tối'}
                className="app-btn-secondary w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onCloseLibrary}
              className="app-btn-secondary inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>TRANG CHỦ</span>
            </button>
          </div>
        </div>

        {/* Mobile Admin Toolbar (cleanly separated row below header so title never overlaps) */}
        {isAdmin && (
          <div className="px-3.5 pb-2 flex items-center gap-2 sm:hidden">
            <button
              type="button"
              onClick={onCreateNewExam}
              className="app-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>TẠO ĐỀ MỚI</span>
            </button>

            <button
              type="button"
              onClick={handleTriggerGitHubSyncClick}
              disabled={isSyncingGitHub || isSyncingCloud}
              aria-label="Đồng bộ GitHub"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isSyncingGitHub || isSyncingCloud ? 'animate-spin' : ''
                }`}
              />
              <span>{hasGitHubToken ? 'Đồng bộ' : 'GitHub'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsEditingGitHubConfig(true)}
              aria-label="Cấu hình GitHub Token"
              className="app-btn-secondary w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Mobile Search & Filter Toggle Row */}
        <div className="px-3.5 pb-2.5 flex items-center gap-2 lg:hidden">
          <div className="relative flex-1 sm:hidden">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Tìm kiếm đề thi trên điện thoại"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm tên đề, môn học, mã ID..."
              className="app-input w-full rounded-xl pl-8 pr-3 py-2 text-xs"
            />
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersExpanded((prev) => !prev)}
            aria-expanded={mobileFiltersExpanded}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              selectedSubjectCount > 0 || mobileFiltersExpanded
                ? 'bg-blue-50 border-blue-200 text-[#1d4ed8]'
                : 'app-btn-secondary'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              Bộ lọc{selectedSubjectCount > 0 ? ` (${selectedSubjectCount})` : ''}
            </span>
            {mobileFiltersExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {syncFeedbackMessage && (
          <div className="max-w-[1440px] mx-auto px-3.5 sm:px-6 pb-2.5">
            <div className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 text-white shadow-md flex items-center justify-between gap-2">
              <span>{syncFeedbackMessage}</span>
              {onDismissSyncFeedback && (
                <button
                  type="button"
                  onClick={onDismissSyncFeedback}
                  aria-label="Đóng thông báo"
                  className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main 2-Column Content */}
      <div className="max-w-[1440px] mx-auto w-full flex-1 flex flex-col lg:flex-row">
        {/* Left Sidebar Filters */}
        <aside
          className={`${
            mobileFiltersExpanded ? 'block' : 'hidden'
          } lg:block w-full lg:w-[256px] shrink-0 app-surface border-b lg:border-b-0 lg:border-r border-slate-200 p-4 sm:p-5 space-y-6`}
        >
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Trạng thái làm bài</span>
            </div>
            <div className="flex flex-wrap lg:flex-col gap-4 lg:gap-2.5">
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filterNotDone}
                  onChange={() => setFilterNotDone(!filterNotDone)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8] accent-[#1d4ed8] cursor-pointer"
                />
                <span>Chưa làm</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filterDone}
                  onChange={() => setFilterDone(!filterDone)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8] accent-[#1d4ed8] cursor-pointer"
                />
                <span>Đã làm / Đã lưu</span>
              </label>
            </div>
          </div>

          <hr className="border-slate-200/80" />

          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Môn học</span>
              </div>
              {selectedSubjectCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllSubjectFilters}
                  className="text-[11px] font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  Đặt lại ({selectedSubjectCount})
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5">
              {LIBRARY_SUBJECTS.map((subject) => {
                const count = subjectCounts[subject] || 0;
                const isChecked = Boolean(selectedSubjects[subject]);
                return (
                  <label
                    key={subject}
                    className={`flex items-center justify-between gap-2 text-xs font-semibold px-2.5 py-1.5 rounded-lg cursor-pointer select-none transition-colors ${
                      isChecked
                        ? 'bg-blue-50/80 text-[#1d4ed8]'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSubject(subject)}
                        className="w-4 h-4 rounded border-slate-300 text-[#1d4ed8] accent-[#1d4ed8] cursor-pointer shrink-0"
                      />
                      <span className="truncate">{subject}</span>
                    </div>
                    <span className="font-mono-num text-[11px] font-semibold text-slate-400 shrink-0">
                      {count}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Content Area */}
        <main className="flex-1 p-3.5 sm:p-6 overflow-x-hidden space-y-4">
          {/* Quick Horizontal Subject Filter Tabs on Mobile/Tablet (< lg) */}
          <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={clearAllSubjectFilters}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedSubjectCount === 0
                  ? 'app-btn-primary'
                  : 'app-btn-secondary'
              }`}
            >
              Tất cả ({exams.length})
            </button>
            {LIBRARY_SUBJECTS.filter(
              (subject) => (subjectCounts[subject] || 0) > 0 || Boolean(selectedSubjects[subject])
            ).map((subject) => {
              const isSelected = Boolean(selectedSubjects[subject]);
              const count = subjectCounts[subject] || 0;
              return (
                <button
                  key={subject}
                  type="button"
                  onClick={() => toggleSubject(subject)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected ? 'app-btn-primary' : 'app-btn-secondary'
                  }`}
                >
                  {subject} ({count})
                </button>
              );
            })}
          </div>

          {/* Subheader Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-600">
                Hiển thị{' '}
                <strong className="text-slate-900 font-mono-num">
                  {filteredExams.length}
                </strong>{' '}
                / <span className="font-mono-num">{exams.length}</span> đề thi
              </span>
              {(selectedSubjectCount > 0 || searchQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    clearAllSubjectFilters();
                    onSearchChange('');
                  }}
                  className="text-xs font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  Xoá bộ lọc
                </button>
              )}
            </div>

            <div className="hidden md:inline-flex items-center gap-1.5 text-slate-500">
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Bấm tiêu đề cột để sắp xếp</span>
            </div>
          </div>

          {/* MOBILE CARD LIST (< md) */}
          <div className="md:hidden space-y-3">
            {filteredExams.length === 0 ? (
              <div className="app-card rounded-2xl p-8 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  {exams.length === 0
                    ? isLoadingExams
                      ? 'Đang tải danh sách đề thi...'
                      : 'Chưa có đề thi nào hiển thị hoặc kết nối mạng bị gián đoạn.'
                    : 'Không tìm thấy đề thi nào phù hợp với bộ lọc hiện tại.'}
                </p>
                {cloudLoadError && exams.length === 0 && (
                  <p className="text-xs text-rose-600 font-medium">
                    Chi tiết: {cloudLoadError}
                  </p>
                )}
                {exams.length === 0 && (
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                    {onReloadFromCloud && (
                      <button
                        type="button"
                        disabled={isLoadingExams}
                        onClick={() => void onReloadFromCloud()}
                        className="app-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isLoadingExams ? 'animate-spin' : ''}`}
                        />
                        <span>{isLoadingExams ? 'Đang tải...' : 'Tải lại danh sách đề'}</span>
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={onCreateNewExam}
                        className="app-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tạo đề đầu tiên</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              filteredExams.map((exam) => {
                const displayCode = getExamDisplayCode(exam);
                const subj = normalizeSubjectCategory(exam.category);
                const latestAttempt = latestAttemptByExamId[exam.id];
                const isManuallyDone = Boolean(manualDoneMap[exam.id]);
                const isCompleted = Boolean(latestAttempt) || isManuallyDone;
                const isUnsynced =
                  unsyncedSet.has(exam.id) || unsyncedSet.has(sanitizeDocId(exam.id));
                const isRecentlyActive = Boolean(
                  lastActiveExamId &&
                    (exam.id === lastActiveExamId ||
                      sanitizeDocId(exam.id) === sanitizeDocId(lastActiveExamId))
                );

                return (
                  <div
                    key={exam.id}
                    data-exam-id={exam.id}
                    className={`app-card rounded-2xl p-4 space-y-3 transition-colors ${
                      isRecentlyActive ? 'ring-2 ring-[#1d4ed8]/50 border-[#1d4ed8]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-500 min-w-0">
                        <span className="font-mono-num text-slate-400">#{displayCode}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-[#1d4ed8]">{subj}</span>
                        {isUnsynced && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-bold">Chưa đồng bộ</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isUnsynced && isAdmin && onRetrySyncExam && (
                          <button
                            type="button"
                            disabled={retryingExamId === exam.id}
                            onClick={async () => {
                              setRetryingExamId(exam.id);
                              try {
                                await onRetrySyncExam(exam);
                              } finally {
                                setRetryingExamId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            {retryingExamId === exam.id ? 'Đang gửi...' : 'Đồng bộ lại'}
                          </button>
                        )}
                        {latestAttempt ? (
                          <button
                            type="button"
                            onClick={() => onReviewAttempt(latestAttempt)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold font-mono-num cursor-pointer"
                          >
                            {latestAttempt.scoreTen.toFixed(1)}đ ({latestAttempt.scorePercent}%)
                          </button>
                        ) : isManuallyDone ? (
                          <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Đã làm</span>
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">Chưa làm</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => onStartExam(exam.id, false)}
                        className="text-left text-sm font-extrabold text-slate-900 hover:text-[#1d4ed8] leading-snug cursor-pointer"
                      >
                        {exam.title}
                      </button>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400 font-mono-num">
                        <span>{exam.questions.length} câu</span>
                        <span aria-hidden="true">·</span>
                        <span>{exam.durationMinutes} phút</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {exam.uploadTime || '11:30'} {exam.createdAt}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartExam(exam.id, false)}
                        className="app-btn-primary flex-1 min-h-[40px] py-2 px-4 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer"
                      >
                        LÀM BÀI
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleManualDone(exam.id)}
                        aria-label={`Đánh dấu hoàn thành ${exam.title}`}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          isCompleted
                            ? 'bg-emerald-600 text-white'
                            : 'app-btn-secondary text-emerald-700'
                        }`}
                      >
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      </button>

                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyExamLink(exam.id)}
                            aria-label={`Copy link đề ${exam.title}`}
                            className="app-btn-secondary w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
                          >
                            {copiedExamId === exam.id ? (
                              <Check className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Link2 className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditExam(exam)}
                            aria-label={`Chỉnh sửa ${exam.title}`}
                            className="app-btn-secondary w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <SquarePen className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExamPendingDelete(exam)}
                            aria-label={`Xoá ${exam.title}`}
                            className="app-btn-secondary w-10 h-10 rounded-xl text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* DESKTOP EXAM TABLE (md+) */}
          <div className="hidden md:block app-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-bold text-slate-600 select-none">
                    <th
                      onClick={() => handleSortClick('id')}
                      className="py-3.5 px-5 w-24 cursor-pointer hover:text-slate-900 whitespace-nowrap"
                    >
                      Mã đề {sortField === 'id' && (sortOrder === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      onClick={() => handleSortClick('category')}
                      className="py-3.5 px-4 w-36 cursor-pointer hover:text-slate-900 whitespace-nowrap"
                    >
                      Môn học {sortField === 'category' && (sortOrder === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      onClick={() => handleSortClick('title')}
                      className="py-3.5 px-4 cursor-pointer hover:text-slate-900"
                    >
                      Tên Đề Thi {sortField === 'title' && (sortOrder === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      onClick={() => handleSortClick('date')}
                      className="py-3.5 px-4 w-36 text-center cursor-pointer hover:text-slate-900 whitespace-nowrap"
                    >
                      Ngày đăng {sortField === 'date' ? (sortOrder === 'asc' ? '▲' : '▼') : '▼'}
                    </th>
                    <th className="py-3.5 px-4 w-36 text-center whitespace-nowrap">
                      Kết Quả
                    </th>
                    <th className="py-3.5 px-5 w-48 text-right whitespace-nowrap">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredExams.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-14 px-6 text-center text-sm text-slate-500">
                        <div className="space-y-3">
                          <p>
                            {exams.length === 0
                              ? isLoadingExams
                                ? 'Đang tải danh sách đề thi...'
                                : 'Chưa có đề thi nào trong thư viện.'
                              : 'Không tìm thấy đề thi nào phù hợp với bộ lọc hiện tại.'}
                          </p>
                          {cloudLoadError && exams.length === 0 && (
                            <p className="text-xs text-rose-600 font-medium">
                              Chi tiết: {cloudLoadError}
                            </p>
                          )}
                          {exams.length === 0 && (
                            <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                              {onReloadFromCloud && (
                                <button
                                  type="button"
                                  disabled={isLoadingExams}
                                  onClick={() => void onReloadFromCloud()}
                                  className="app-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60"
                                >
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${
                                      isLoadingExams ? 'animate-spin' : ''
                                    }`}
                                  />
                                  <span>
                                    {isLoadingExams ? 'Đang tải...' : 'Tải lại danh sách đề'}
                                  </span>
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={onCreateNewExam}
                                  className="app-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                  <span>Tạo đề thi đầu tiên</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredExams.map((exam) => {
                      const displayCode = getExamDisplayCode(exam);
                      const subj = normalizeSubjectCategory(exam.category);
                      const latestAttempt = latestAttemptByExamId[exam.id];
                      const isManuallyDone = Boolean(manualDoneMap[exam.id]);
                      const isCompleted = Boolean(latestAttempt) || isManuallyDone;
                      const isUnsynced =
                        unsyncedSet.has(exam.id) || unsyncedSet.has(sanitizeDocId(exam.id));
                      const isRecentlyActive = Boolean(
                        lastActiveExamId &&
                          (exam.id === lastActiveExamId ||
                            sanitizeDocId(exam.id) === sanitizeDocId(lastActiveExamId))
                      );

                      return (
                        <tr
                          key={exam.id}
                          data-exam-id={exam.id}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            isRecentlyActive ? 'bg-blue-50/50' : ''
                          }`}
                        >
                          {/* Mã đề */}
                          <td className="py-3.5 px-5 text-xs font-semibold text-slate-400 font-mono-num">
                            #{displayCode}
                          </td>

                          {/* Môn học (Unboxed clean category text) */}
                          <td className="py-3.5 px-4 text-xs font-bold text-[#1d4ed8] whitespace-nowrap">
                            {subj}
                          </td>

                          {/* Tên Đề Thi + Unboxed metadata */}
                          <td className="py-3.5 px-4">
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onStartExam(exam.id, false)}
                                  className="text-left font-bold text-slate-900 hover:text-[#1d4ed8] transition-colors cursor-pointer leading-snug"
                                >
                                  {exam.title}
                                </button>
                                {isUnsynced && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                                    · Chưa đồng bộ
                                  </span>
                                )}
                                {isUnsynced && isAdmin && onRetrySyncExam && (
                                  <button
                                    type="button"
                                    disabled={retryingExamId === exam.id}
                                    onClick={async () => {
                                      setRetryingExamId(exam.id);
                                      try {
                                        await onRetrySyncExam(exam);
                                      } finally {
                                        setRetryingExamId(null);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    <RefreshCw
                                      className={`w-3 h-3 ${
                                        retryingExamId === exam.id ? 'animate-spin' : ''
                                      }`}
                                    />
                                    <span>
                                      {retryingExamId === exam.id ? 'Đang gửi...' : 'Đồng bộ lại'}
                                    </span>
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono-num">
                                <span className="inline-flex items-center gap-1">
                                  <Layers className="w-3 h-3" />
                                  {exam.questions.length} câu
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {exam.durationMinutes} phút
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Ngày đăng */}
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="text-xs font-semibold text-slate-600 font-mono-num">
                              {exam.createdAt}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono-num">
                              {exam.uploadTime || '11:30'}
                            </div>
                          </td>

                          {/* Kết Quả */}
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {latestAttempt ? (
                              <button
                                type="button"
                                onClick={() => onReviewAttempt(latestAttempt)}
                                title="Nhấn để xem lại chi tiết bài làm"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-100 transition-colors cursor-pointer font-mono-num"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {latestAttempt.scoreTen.toFixed(1)}đ ({latestAttempt.scorePercent}%)
                                </span>
                              </button>
                            ) : isManuallyDone ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Đã làm</span>
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-slate-400">Chưa làm</span>
                            )}
                          </td>

                          {/* Thao tác */}
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onStartExam(exam.id, false)}
                                className="app-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide cursor-pointer"
                              >
                                LÀM BÀI
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleManualDone(exam.id)}
                                aria-label={`Đánh dấu hoàn thành ${exam.title}`}
                                title={
                                  isCompleted
                                    ? 'Đã hoàn thành (nhấn để đổi trạng thái)'
                                    : 'Đánh dấu đã làm'
                                }
                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                  isCompleted
                                    ? 'bg-emerald-600 text-white'
                                    : 'app-btn-secondary text-emerald-700'
                                }`}
                              >
                                <Check className="w-4 h-4 stroke-[2.5]" />
                              </button>

                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyExamLink(exam.id)}
                                    aria-label={`Copy link đề ${exam.title}`}
                                    title="Copy link trực tiếp của đề"
                                    className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
                                  >
                                    {copiedExamId === exam.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Link2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onEditExam(exam)}
                                    aria-label={`Chỉnh sửa ${exam.title}`}
                                    title="Chỉnh sửa đề thi (Admin)"
                                    className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
                                  >
                                    <SquarePen className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setExamPendingDelete(exam)}
                                    aria-label={`Xoá ${exam.title}`}
                                    title="Xoá đề thi (Admin)"
                                    className="app-btn-secondary w-8 h-8 rounded-lg text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      {renderBrandingModal()}

      {/* Modal xác nhận xoá đề thi */}
      {examPendingDelete && isAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-exam-modal-title"
          onClick={() => setExamPendingDelete(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="app-modal w-full max-w-md rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="delete-exam-modal-title"
                    className="text-base font-extrabold text-slate-900"
                  >
                    Xác nhận xoá đề thi?
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Thao tác này sẽ xoá vĩnh viễn đề thi khỏi hệ thống
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExamPendingDelete(null)}
                aria-label="Đóng thông báo xoá đề"
                className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3.5 space-y-1">
              <div className="text-sm font-bold text-slate-900 leading-snug">
                {examPendingDelete.title}
              </div>
              <div className="text-xs font-medium text-slate-600">
                Môn: <strong>{normalizeSubjectCategory(examPendingDelete.category)}</strong> ·{' '}
                {examPendingDelete.questions.length} câu hỏi
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Đề thi sẽ bị xoá trên máy này và đồng bộ Cloud, <strong>không thể khôi phục lại</strong> sau khi xoá.
            </p>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setExamPendingDelete(null)}
                className="app-btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Huỷ bỏ
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = examPendingDelete.id;
                  setExamPendingDelete(null);
                  onDeleteExam(targetId);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xác nhận xoá</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {renderGitHubConfigModal()}
    </div>
  );
};
