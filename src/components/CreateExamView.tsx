import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  FileUp,
  SquarePen,
  FileText,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Save,
  Play,
  ImagePlus,
  X,
  Shuffle,
  Box,
  ArrowLeft,
  Moon,
  Sun,
} from 'lucide-react';
import {
  Exam,
  ExamCategory,
  LIBRARY_SUBJECTS,
  OPTION_KEYS,
  OptionKey,
  Question,
  QuestionType,
  SiteBranding,
  DEFAULT_SITE_BRANDING,
} from '../types/exam';
import {
  getQuestionTrueKeys,
  groupQuestionsIntoSections,
  organizeQuestionsBySection,
  parseExamText,
} from '../utils/examParser';
import {
  compressImageDataUriIfNeeded,
  extractDocxWithReport,
  MAX_SINGLE_IMAGE_BYTES,
} from '../utils/docxHelper';
import {
  estimateExamBytes,
  MAX_EXAM_DOC_BYTES,
  MAX_QUESTIONS,
} from '../firebase';
import { QuestionTableEditor } from './QuestionDataTable';

interface AutoResizeTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
}

const AutoResizeTextarea: React.FC<AutoResizeTextareaProps> = ({
  value,
  className = '',
  onChange,
  ...rest
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(36, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  useEffect(() => {
    window.addEventListener('resize', adjustHeight);
    return () => window.removeEventListener('resize', adjustHeight);
  }, [adjustHeight]);

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      value={value}
      onChange={(e) => {
        onChange?.(e);
        adjustHeight();
      }}
      className={`overflow-hidden resize-none leading-relaxed ${className}`}
      {...rest}
    />
  );
};

interface CreateExamViewProps {
  branding?: SiteBranding;
  editingExam?: Exam | null;
  onSaveExam: (
    exam: Exam,
    startImmediately: boolean,
    saveOfflineOnly?: boolean
  ) => Promise<{ ok: boolean; error?: string; offlineAvailable?: boolean }>;
  onCancel: () => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

type DigitizerTab = 'docx' | 'pdf' | 'ocr' | 'text';

function inferSubjectFromText(input: string): ExamCategory | null {
  const s = input.toLowerCase();
  if (/(?:\blịch\s*sử\b|\bsử\b)/.test(s)) return 'Lịch sử';
  if (/(?:\bvật\s*l[ýí]\b|\bl[ýí]\s*1[012]\b)/.test(s)) return 'Vật lí';
  if (/(?:\bhó[aá]\s*học\b|\bhó[aá]\s*1[012]\b)/.test(s)) return 'Hóa học';
  if (/(?:\bsinh\s*học\b|\bsinh\s*1[012]\b)/.test(s)) return 'Sinh học';
  if (/(?:\btoán\b)/.test(s)) return 'Toán';
  if (/(?:\bđịa\s*l[ýí]\b|\bđịa\s*1[012]\b)/.test(s)) return 'Địa lí';
  if (/(?:\btiếng\s*anh\b|\banh\s*văn\b|\benglish\b)/.test(s)) return 'Tiếng Anh';
  if (/(?:\bgdkt|\bkinh\s*tế\s*pháp\s*luật\b|\bgdcd\b)/.test(s)) return 'GDKT & PL';
  if (/(?:\btin\s*học\b|\btin\s*1[012]\b)/.test(s)) return 'Tin học';
  if (/(?:\bcông\s*nghệ\s*nn\b|\bnông\s*nghiệp\b)/.test(s)) return 'Công nghệ NN';
  if (/(?:\bcông\s*nghệ\b)/.test(s)) return 'Công nghệ CN';
  return null;
}

export const CreateExamView: React.FC<CreateExamViewProps> = ({
  branding = DEFAULT_SITE_BRANDING,
  editingExam = null,
  onSaveExam,
  onCancel,
  darkMode = true,
  onToggleDarkMode,
}) => {
  const [mode, setMode] = useState<'digitize' | 'manual'>(
    editingExam ? 'manual' : 'digitize'
  );
  const [activeTab, setActiveTab] = useState<DigitizerTab>('docx');

  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [rawExtractedText, setRawExtractedText] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractProgress, setExtractProgress] = useState<string>('');
  const [digitizeNotice, setDigitizeNotice] = useState<string>('');
  const [digitizeWarnings, setDigitizeWarnings] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState<string>(editingExam ? editingExam.title : '');
  const [category, setCategory] = useState<ExamCategory>(
    editingExam ? editingExam.category : 'Lịch sử'
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(
    editingExam ? editingExam.durationMinutes : 45
  );
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(
    editingExam ? Boolean(editingExam.shuffleQuestions) : false
  );
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(
    editingExam ? Boolean(editingExam.shuffleOptions) : false
  );
  const [questions, setQuestions] = useState<Question[]>(
    editingExam
      ? organizeQuestionsBySection(editingExam.questions)
      : [
          {
            id: `q-init-1`,
            number: 1,
            type: 'single',
            text: '',
            options: {
              A: '',
              B: '',
              C: '',
              D: '',
            },
            correctAnswer: 'A',
            explanation: '',
          },
        ]
  );
  const [formError, setFormError] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [canSaveOffline, setCanSaveOffline] = useState<boolean>(false);

  const estimatedBytes = useMemo(() => {
    const draftExam: Exam = {
      id: editingExam ? editingExam.id : 'exam-draft',
      examCode: editingExam?.examCode || '10000',
      title: title.trim() || 'Đề nháp',
      category,
      durationMinutes: Math.max(1, Number(durationMinutes) || 45),
      createdAt: editingExam?.createdAt || '01/01/2026',
      uploadTime: editingExam?.uploadTime || '12:00',
      isFavorite: Boolean(editingExam?.isFavorite),
      shuffleQuestions,
      shuffleOptions,
      sourceType: selectedFileName.toLowerCase().endsWith('.docx') ? 'docx' : 'manual',
      fileName: selectedFileName || editingExam?.fileName,
      questions,
    };
    return estimateExamBytes(draftExam);
  }, [
    editingExam,
    title,
    category,
    durationMinutes,
    shuffleQuestions,
    shuffleOptions,
    selectedFileName,
    questions,
  ]);

  const estimatedKb = Math.ceil(estimatedBytes / 1024);
  const maxKb = Math.floor(MAX_EXAM_DOC_BYTES / 1024);
  const usageRatio = estimatedBytes / MAX_EXAM_DOC_BYTES;
  const isOverSizeLimit =
    estimatedBytes > MAX_EXAM_DOC_BYTES || questions.length > MAX_QUESTIONS;

  const capacityBadgeClass =
    usageRatio > 1 || questions.length > MAX_QUESTIONS
      ? 'bg-rose-50 border-rose-200 text-rose-700'
      : usageRatio > 0.7
      ? 'bg-amber-50 border-amber-200 text-amber-800'
      : 'bg-emerald-50 border-emerald-200 text-emerald-700';

  const handleTitleChangeWithAutoSubject = (nextTitle: string) => {
    setTitle(nextTitle);
    const inferred = inferSubjectFromText(nextTitle);
    if (inferred) {
      setCategory(inferred);
    }
  };

  const handleDocxFileSelect = async (file: File) => {
    setFormError('');
    setCanSaveOffline(false);
    setDigitizeNotice('');
    setDigitizeWarnings([]);

    if (activeTab === 'docx' && !file.name.toLowerCase().endsWith('.docx')) {
      setFormError(
        'Chỉ nhận file Word .docx (không hỗ trợ file .doc cũ hoặc định dạng khác). Hãy mở bằng Word và chọn Save As -> .docx.'
      );
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setIsExtracting(true);
    setExtractProgress('Đang đọc file...');
    setSelectedFileName(file.name);

    const cleanName = file.name.replace(/\.(docx|pdf|txt)$/i, '').replace(/[_-]+/g, ' ');
    const inferredFromFile = inferSubjectFromText(cleanName);
    if (inferredFromFile) {
      setCategory(inferredFromFile);
    }

    try {
      if (file.name.toLowerCase().endsWith('.docx')) {
        const buffer = await file.arrayBuffer();
        const report = await extractDocxWithReport(buffer, {
          onProgress: (current, total) => {
            setExtractProgress(`Đang nén ảnh ${current}/${total}...`);
          },
        });
        setRawExtractedText(report.text);
        const previewParse = parseExamText(report.text);
        if (!title.trim()) {
          setTitle(cleanName);
        }
        const combinedWarnings = [...report.warnings, ...previewParse.warnings];
        setDigitizeWarnings(combinedWarnings);

        if (previewParse.questions.length === 0) {
          setFormError(
            `Đã đọc file "${file.name}" nhưng phát hiện 0 câu hỏi. Hãy kiểm tra định dạng bắt đầu bằng "Câu 1: ..." hoặc "Câu 1. ...".`
          );
        } else {
          setDigitizeNotice(
            `Đọc được ${previewParse.questions.length} câu, ${report.imageCount} ảnh, ${report.skippedImages} ảnh bị bỏ qua từ "${file.name}". Nhấn "Số hoá ngay" để kiểm tra và lưu đề.`
          );
        }
      } else {
        const text = await file.text();
        setRawExtractedText(text);
        const previewParse = parseExamText(text);
        if (!title.trim()) {
          setTitle(cleanName);
        }
        setDigitizeWarnings(previewParse.warnings);
        if (previewParse.questions.length === 0) {
          setFormError(
            `Đã đọc tài liệu "${file.name}" nhưng phát hiện 0 câu hỏi. Hãy đảm bảo mỗi câu bắt đầu bằng "Câu 1: ...".`
          );
        } else {
          setDigitizeNotice(
            `Đã đọc tài liệu "${file.name}" (${previewParse.questions.length} câu hỏi). Nhấn "Số hoá ngay" để tiếp tục.`
          );
        }
      }
    } catch {
      setFormError('Không thể đọc file Word (.docx) này. Vui lòng kiểm tra lại định dạng file.');
    } finally {
      setIsExtracting(false);
      setExtractProgress('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleClearDigitizer = () => {
    setSelectedFileName('');
    setRawExtractedText('');
    setDigitizeNotice('');
    setDigitizeWarnings([]);
    setFormError('');
    setCanSaveOffline(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRunDigitize = () => {
    setFormError('');
    const sourceText = rawExtractedText.trim();
    if (!sourceText) {
      setFormError(
        activeTab === 'docx'
          ? 'Vui lòng chọn file Word (.docx) trước khi số hoá.'
          : 'Vui lòng nhập hoặc tải nội dung đề thi trước khi số hoá.'
      );
      return;
    }

    const result = parseExamText(sourceText);
    if (result.questions.length === 0) {
      setFormError(
        'Không tìm thấy câu hỏi nào. Hãy đảm bảo đề có định dạng "Câu 1: ...".'
      );
      return;
    }

    setQuestions(organizeQuestionsBySection(result.questions));
    setDigitizeWarnings((prev) => {
      const merged = [...prev];
      for (const w of result.warnings) {
        if (!merged.includes(w)) merged.push(w);
      }
      return merged;
    });
    const nextTitle = title.trim()
      ? title.trim()
      : selectedFileName
      ? selectedFileName.replace(/\.(docx|pdf|txt)$/i, '').replace(/[_-]+/g, ' ')
      : `Đề thi số hoá (${result.questions.length} câu)`;
    setTitle(nextTitle);
    const inferred =
      inferSubjectFromText(nextTitle) || inferSubjectFromText(sourceText.slice(0, 300));
    if (inferred) {
      setCategory(inferred);
    }
    setMode('manual');
    setDigitizeNotice(
      `Đã trích xuất và phân tách thành công ${result.questions.length} câu hỏi vào từng phần (Trắc nghiệm, Đúng/Sai, Trả lời ngắn). Bạn có thể rà soát lại bên dưới và nhấn Lưu đề thi.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddQuestion = (qType: QuestionType = 'single') => {
    const nextNum = questions.length + 1;
    setQuestions((prev) =>
      organizeQuestionsBySection([
        ...prev,
        {
          id: `q-${Date.now()}-${nextNum}`,
          number: nextNum,
          type: qType,
          text: '',
          options: { A: '', B: '', C: '', D: '' },
          correctAnswer: 'A',
          correctAnswers: qType === 'multiple' ? ['A'] : undefined,
          shortAnswer: qType === 'short' ? '' : undefined,
          explanation: '',
        },
      ])
    );
  };

  const handleRemoveQuestion = (index: number) => {
    if (questions.length <= 1) return;
    const next = organizeQuestionsBySection(
      questions.filter((_, idx) => idx !== index)
    );
    setQuestions(next);
  };

  const handleUpdateQuestion = (
    index: number,
    updater: (q: Question) => Question
  ) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? updater(q) : q))
    );
  };

  const handleImageFileUpload = (index: number, file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const compressed = await compressImageDataUriIfNeeded(
          reader.result,
          MAX_SINGLE_IMAGE_BYTES
        );
        setQuestions((prev) => {
          const next = prev.map((q, idx) =>
            idx === index ? { ...q, imageUrl: compressed } : q
          );
          const nextBytes = estimateExamBytes({
            id: editingExam ? editingExam.id : 'exam-draft',
            title: title.trim() || 'Đề nháp',
            category,
            durationMinutes: Math.max(1, Number(durationMinutes) || 45),
            createdAt: '01/01/2026',
            isFavorite: false,
            questions: next,
          });
          if (nextBytes > MAX_EXAM_DOC_BYTES) {
            setFormError(
              `Tổng dung lượng đề (${Math.ceil(nextBytes / 1024)} KB) đã vượt giới hạn ${maxKb} KB của Cloud sau khi thêm ảnh câu ${index + 1}. Hãy xoá bớt ảnh hoặc dùng ảnh nhẹ hơn.`
            );
          }
          return next;
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSetStatementTrueFalse = (
    index: number,
    key: OptionKey,
    isTrue: boolean
  ) => {
    handleUpdateQuestion(index, (old) => {
      const currentList = getQuestionTrueKeys(old);
      const nextList = isTrue
        ? (Array.from(new Set([...currentList, key])).sort() as OptionKey[])
        : currentList.filter((k) => k !== key);
      return {
        ...old,
        correctAnswer: nextList[0] || 'A',
        correctAnswers: nextList,
      };
    });
  };

  const handleShuffleQuestionsInEditor = (targetSection?: QuestionType) => {
    setQuestions((prev) =>
      organizeQuestionsBySection(prev, {
        shuffleQuestions: true,
        targetSectionToShuffle: targetSection,
      })
    );
    setDigitizeNotice(
      targetSection
        ? 'Đã đảo vị trí câu hỏi trong phần đã chọn (không trộn lẫn sang phần khác).'
        : 'Đã đảo vị trí câu hỏi riêng biệt trong từng phần (Trắc nghiệm, Đúng/Sai, Trả lời ngắn).'
    );
  };

  const handleShuffleOptionsInEditor = (targetSection?: QuestionType) => {
    setQuestions((prev) =>
      organizeQuestionsBySection(prev, {
        shuffleOptions: true,
        targetSectionToShuffle: targetSection,
      })
    );
    setDigitizeNotice(
      'Đã xáo trộn vị trí các đáp án A, B, C, D và tự động cập nhật đáp án đúng tương ứng.'
    );
  };

  const handleFinalSave = async (startImmediately: boolean, saveOfflineOnly = false) => {
    if (isSaving) return;
    setFormError('');
    setCanSaveOffline(false);
    if (!title.trim()) {
      setFormError('Vui lòng nhập tên đề thi.');
      return;
    }
    if (questions.length === 0) {
      setFormError('Đề thi phải có ít nhất 1 câu hỏi.');
      return;
    }
    if (questions.length > MAX_QUESTIONS) {
      setFormError(
        `Đề có ${questions.length} câu hỏi, vượt giới hạn tối đa ${MAX_QUESTIONS} câu/đề. Hãy tách thành nhiều đề nhỏ hơn.`
      );
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.text.trim()) {
        setFormError(`Câu ${i + 1} chưa có nội dung câu hỏi.`);
        return;
      }
      if (q.type === 'short' && !(q.shortAnswer || '').trim()) {
        setFormError(`Câu ${i + 1} (Điền từ) chưa có đáp án đúng.`);
        return;
      }
    }

    const now = new Date();
    const formattedDate = `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()}`;
    const formattedTime = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const organizedForSave = organizeQuestionsBySection(questions);
    const newExam: Exam = {
      id: editingExam ? editingExam.id : `exam-${Date.now()}`,
      examCode:
        editingExam?.examCode ||
        String(Math.floor(10000 + (Date.now() % 90000))),
      title: title.trim(),
      category,
      durationMinutes: Math.max(1, Number(durationMinutes) || 45),
      createdAt: editingExam ? editingExam.createdAt : formattedDate,
      uploadTime: editingExam?.uploadTime || formattedTime,
      isFavorite: editingExam ? editingExam.isFavorite : false,
      shuffleQuestions,
      shuffleOptions,
      sourceType: selectedFileName.toLowerCase().endsWith('.docx') ? 'docx' : 'manual',
      fileName: selectedFileName || editingExam?.fileName,
      questions: organizedForSave.map((q, idx) => {
        const qType: QuestionType = q.type || 'single';
        return {
          ...q,
          number: idx + 1,
          type: qType,
          text: (q.text || '').trim(),
          imageUrl: q.imageUrl?.trim() || undefined,
          tableData: q.tableData,
          options: {
            A: (q.options?.A || '').trim() || (qType === 'short' ? '' : 'Phương án A'),
            B: (q.options?.B || '').trim() || (qType === 'short' ? '' : 'Phương án B'),
            C: (q.options?.C || '').trim() || (qType === 'short' ? '' : 'Phương án C'),
            D: (q.options?.D || '').trim() || (qType === 'short' ? '' : 'Phương án D'),
          },
          correctAnswers:
            qType === 'multiple' ? getQuestionTrueKeys(q) : undefined,
          shortAnswer: qType === 'short' ? (q.shortAnswer || '').trim() : undefined,
        };
      }),
    };

    setIsSaving(true);
    try {
      const res = await onSaveExam(newExam, startImmediately, saveOfflineOnly);
      if (!res.ok) {
        setFormError(res.error || 'Không thể lưu đề thi lên Cloud. Vui lòng thử lại.');
        setCanSaveOffline(Boolean(res.offlineAvailable));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen app-canvas flex flex-col">
      {/* Top Bar */}
      <header className="app-header px-3 sm:px-6 py-2.5 sm:py-3 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Box className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] tracking-tight truncate">
                  {editingExam ? 'Chỉnh Sửa Đề Thi' : 'Công Cụ Tạo Đề Thi'}
                </h1>
                <span className="hidden sm:inline text-[11px] font-bold uppercase tracking-wider text-[var(--accent-text)] shrink-0">
                  · Admin
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[var(--text-muted)] font-medium truncate">
                {branding.title}
                {branding.subtitle && (
                  <>
                    <span className="mx-1.5 opacity-60">·</span>
                    <span>{branding.subtitle.split(/\r?\n/)[0]}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {mode === 'manual' && (
              <>
                <span
                  className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border font-mono-num text-[11px] font-bold ${capacityBadgeClass}`}
                >
                  {isOverSizeLimit ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {estimatedKb}/{maxKb} KB
                  </span>
                </span>
                <button
                  type="button"
                  disabled={isSaving || isOverSizeLimit}
                  onClick={() => void handleFinalSave(false)}
                  className="app-btn-primary inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Đang lưu...' : 'Lưu đề thi'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving || isOverSizeLimit}
                  onClick={() => void handleFinalSave(true)}
                  className="app-btn-secondary hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>{isSaving ? 'Đang lưu...' : 'Lưu & Làm bài ngay'}</span>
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
              onClick={onCancel}
              className="app-btn-secondary inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex-1">
        <div className="flex flex-col lg:flex-row items-start gap-5 sm:gap-6">
          {/* Left Sidebar Navigation */}
          <aside className="app-card w-full lg:w-[290px] shrink-0 rounded-2xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
            <div className="hidden lg:block">
              <div className="flex items-center gap-2">
                <span
                  className="w-1 h-4 bg-[var(--accent-primary)] rounded-full"
                  aria-hidden="true"
                />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                  Chế Độ Tạo Đề
                </h2>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Chọn phương thức nhập liệu hoặc chỉnh sửa câu hỏi
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-1 gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('digitize');
                  setFormError('');
                }}
                className={`w-full text-left p-2.5 sm:p-3.5 rounded-xl border transition-all flex items-center lg:items-start gap-2.5 sm:gap-3 cursor-pointer ${
                  mode === 'digitize'
                    ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'app-surface hover:border-[var(--border-strong)] text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    mode === 'digitize'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'app-surface-recessed text-[var(--text-muted)]'
                  }`}
                >
                  <FileUp className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div
                    className={`text-xs sm:text-sm font-bold truncate ${
                      mode === 'digitize'
                        ? 'text-[var(--accent-text)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    Số hoá đề cũ
                  </div>
                  <div className="hidden sm:block text-xs text-[var(--text-muted)] mt-0.5">
                    Trích xuất từ Word (.docx), PDF, văn bản
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('manual');
                  setFormError('');
                }}
                className={`w-full text-left p-2.5 sm:p-3.5 rounded-xl border transition-all flex items-center lg:items-start gap-2.5 sm:gap-3 cursor-pointer ${
                  mode === 'manual'
                    ? 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'app-surface hover:border-[var(--border-strong)] text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    mode === 'manual'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'app-surface-recessed text-[var(--text-muted)]'
                  }`}
                >
                  <SquarePen className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div
                    className={`text-xs sm:text-sm font-bold truncate ${
                      mode === 'manual'
                        ? 'text-[var(--accent-text)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    Tạo thủ công{' '}
                    <span className="font-mono-num">({questions.length} câu)</span>
                  </div>
                  <div className="hidden sm:block text-xs text-[var(--text-muted)] mt-0.5">
                    Trắc nghiệm, Đúng/Sai, Điền từ &amp; Ảnh
                  </div>
                </div>
              </button>
            </div>
          </aside>

          {/* Right Main Content Area */}
          <section className="app-card w-full flex-1 rounded-2xl p-4 sm:p-7">
            {mode === 'digitize' ? (
              <div>
                <div className="mb-5">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tracking-tight">
                    Số hoá đề cũ
                  </h2>
                  <p className="text-sm text-[var(--text-muted)] mt-1">
                    Hỗ trợ trích xuất câu hỏi Trắc nghiệm, Nhiều lựa chọn (Đúng/Sai), Điền từ (Trả lời ngắn) và Hình ảnh từ file Word (.docx)
                  </p>
                </div>

                <div className="app-surface-subtle border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center gap-6 border-b border-[var(--border-subtle)] text-sm font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('docx');
                        setFormError('');
                      }}
                      className={`pb-3 border-b-2 transition-colors cursor-pointer ${
                        activeTab === 'docx'
                          ? 'border-[var(--accent-primary)] text-[var(--accent-text)]'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Word (.docx)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('pdf');
                        setFormError('');
                      }}
                      className={`pb-3 border-b-2 transition-colors cursor-pointer ${
                        activeTab === 'pdf'
                          ? 'border-[var(--accent-primary)] text-[var(--accent-text)]'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('ocr');
                        setFormError('');
                      }}
                      className={`pb-3 border-b-2 transition-colors cursor-pointer ${
                        activeTab === 'ocr'
                          ? 'border-[var(--accent-primary)] text-[var(--accent-text)]'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Ảnh OCR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('text');
                        setFormError('');
                      }}
                      className={`pb-3 border-b-2 transition-colors cursor-pointer ${
                        activeTab === 'text'
                          ? 'border-[var(--accent-primary)] text-[var(--accent-text)]'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Văn bản
                    </button>
                  </div>

                  {formError && (
                    <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  {digitizeNotice && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{digitizeNotice}</span>
                    </div>
                  )}

                  {digitizeWarnings.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-xs space-y-1">
                      <div className="font-bold">Lưu ý khi trích xuất:</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {digitizeWarnings.slice(0, 6).map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Quick Metadata Bar inside Digitize Tab */}
                  <div className="app-surface grid grid-cols-1 md:grid-cols-4 gap-3 p-4 rounded-xl border border-[var(--border-subtle)]">
                    <div className="md:col-span-2">
                      <label
                        htmlFor="digitize-title-input"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                      >
                        Tên đề thi (tuỳ chọn - tự động lấy theo tên file)
                      </label>
                      <input
                        id="digitize-title-input"
                        type="text"
                        value={title}
                        onChange={(e) => handleTitleChangeWithAutoSubject(e.target.value)}
                        placeholder="Ví dụ: Đề ôn tập Lịch sử 12 Giữa Kì 1"
                        className="app-input w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="digitize-subject-select"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                      >
                        Môn học
                      </label>
                      <select
                        id="digitize-subject-select"
                        aria-label="Môn học"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as ExamCategory)}
                        className="app-input w-full rounded-xl px-3.5 py-2 text-sm"
                      >
                        {LIBRARY_SUBJECTS.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="digitize-duration-input"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                      >
                        Thời gian (phút)
                      </label>
                      <input
                        id="digitize-duration-input"
                        type="number"
                        min={1}
                        max={300}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value))}
                        className="app-input font-mono-num w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {activeTab === 'docx' && (
                    <div className="space-y-5">
                      <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) {
                            handleDocxFileSelect(dropped);
                          }
                        }}
                        className="app-surface border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-primary)] rounded-2xl p-8 sm:p-10 text-center transition-colors"
                      >
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          aria-label="Chọn file Word (.docx)"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              handleDocxFileSelect(file);
                            }
                          }}
                          className="sr-only"
                        />

                        <div className="w-16 h-16 rounded-2xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center mx-auto mb-4">
                          <FileText className="w-8 h-8" />
                        </div>

                        <h3 className="text-base font-bold text-[var(--text-primary)]">
                          Tải lên tài liệu Word (.docx) để số hoá đề thi
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] mt-1.5 max-w-lg mx-auto">
                          Hỗ trợ trích xuất: Trắc nghiệm 1 lựa chọn, Nhiều lựa chọn (Đúng/Sai - gạch chân/tô đỏ nhiều ý), Điền từ (`Đáp án: ...`) và Hình ảnh đính kèm trong file Word.
                        </p>

                        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isExtracting}
                            className="app-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            {isExtracting
                              ? extractProgress || 'Đang đọc file .docx...'
                              : 'Chọn file Word (.docx)'}
                          </button>
                        </div>

                        <p className="text-xs text-[var(--text-muted)] mt-3">
                          {selectedFileName
                            ? `File đã nạp: ${selectedFileName}`
                            : 'Hoặc kéo và thả file .docx vào đây'}
                        </p>
                      </div>

                      {rawExtractedText && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="docx-extracted-preview"
                              className="text-xs font-bold text-[var(--text-secondary)]"
                            >
                              Nội dung trích xuất từ file Word (.docx):
                            </label>
                            <span className="font-mono-num text-xs text-[var(--accent-text)] font-bold">
                              Phát hiện {parseExamText(rawExtractedText).questions.length} câu hỏi
                            </span>
                          </div>
                          <textarea
                            id="docx-extracted-preview"
                            rows={8}
                            value={rawExtractedText}
                            onChange={(e) => setRawExtractedText(e.target.value)}
                            className="app-input w-full rounded-xl p-3.5 text-xs font-mono"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'text' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="raw-exam-text"
                          className="text-xs font-bold text-[var(--text-secondary)]"
                        >
                          Dán nội dung đề thi (Trắc nghiệm, Đúng/Sai nhiều dấu *, Điền từ) vào bên dưới:
                        </label>
                      </div>
                      <textarea
                        id="raw-exam-text"
                        rows={12}
                        value={rawExtractedText}
                        onChange={(e) => setRawExtractedText(e.target.value)}
                        className="app-input w-full rounded-xl p-4 text-sm font-mono"
                      />
                    </div>
                  )}

                  {(activeTab === 'pdf' || activeTab === 'ocr') && (
                    <div className="app-surface border-2 border-dashed border-[var(--border-strong)] rounded-2xl p-10 text-center">
                      <div className="w-16 h-16 rounded-2xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center mx-auto mb-4">
                        <FileText className="w-8 h-8" />
                      </div>
                      <h3 className="text-base font-bold text-[var(--text-primary)]">
                        {activeTab === 'pdf'
                          ? 'Tải lên tài liệu PDF để số hoá đề thi'
                          : 'Tải lên ảnh chụp đề thi (OCR) để số hoá'}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        Khuyên dùng tab <strong>Word (.docx)</strong> để trích xuất chính xác 100% câu hỏi, hình ảnh và đáp án gạch chân.
                      </p>
                      <div className="mt-5 flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveTab('docx')}
                          className="app-btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Chuyển sang nhập Word (.docx)
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleClearDigitizer}
                        className="px-4 py-2 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Xoá
                      </button>
                      <button
                        type="button"
                        onClick={onCancel}
                        className="app-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Quay lại
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleRunDigitize}
                      className="app-btn-primary px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Số hoá ngay
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Manual / Post-Digitization Review & Edit Form */
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tracking-tight">
                      {editingExam ? 'Chỉnh sửa đề thi' : 'Kiểm tra & Soạn đề thi'}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Hỗ trợ Trắc nghiệm 1 lựa chọn, Nhiều lựa chọn (Đúng/Sai), Điền từ (Trả lời ngắn) và câu hỏi có Hình ảnh
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono-num text-xs font-bold ${capacityBadgeClass}`}
                    >
                      {isOverSizeLimit ? (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        Dung lượng: {estimatedKb} / {maxKb} KB
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={isSaving || isOverSizeLimit}
                      onClick={() => void handleFinalSave(false)}
                      className="app-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Đang lưu...' : 'Lưu đề thi'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || isOverSizeLimit}
                      onClick={() => void handleFinalSave(true)}
                      className="app-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Đang lưu...' : 'Lưu & Làm bài ngay'}</span>
                    </button>
                  </div>
                </div>

                {isOverSizeLimit && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {questions.length > MAX_QUESTIONS
                        ? `Đề thi có ${questions.length} câu, vượt giới hạn tối đa ${MAX_QUESTIONS} câu/đề. Hãy tách thành nhiều đề nhỏ hơn.`
                        : `Dung lượng đề (${estimatedKb} KB) vượt giới hạn ${maxKb} KB của Cloud. Hãy xoá bớt ảnh hoặc dùng ảnh nhẹ hơn để có thể lưu.`}
                    </span>
                  </div>
                )}

                {formError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-medium flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                    {canSaveOffline && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleFinalSave(false, true)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                      >
                        Lưu tạm trên máy
                      </button>
                    )}
                  </div>
                )}

                {digitizeNotice && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{digitizeNotice}</span>
                  </div>
                )}

                {digitizeWarnings.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-xs space-y-1">
                    <div className="font-bold">Lưu ý khi trích xuất:</div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {digitizeWarnings.slice(0, 5).map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Exam Metadata & Shuffle Configuration */}
                <div className="app-surface-subtle p-5 rounded-2xl border border-[var(--border-subtle)] space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="md:col-span-2">
                      <label
                        htmlFor="exam-title-input"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                      >
                        Tên đề thi *
                      </label>
                      <input
                        id="exam-title-input"
                        type="text"
                        value={title}
                        onChange={(e) => handleTitleChangeWithAutoSubject(e.target.value)}
                        placeholder="Ví dụ: Ôn thi TN THPT Thành phố Huế - Đề số 8"
                        className="app-input w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="exam-subject-select"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                      >
                        Môn học
                      </label>
                      <select
                        id="exam-subject-select"
                        aria-label="Môn học"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as ExamCategory)}
                        className="app-input w-full rounded-xl px-3.5 py-2 text-sm"
                      >
                        {LIBRARY_SUBJECTS.map((subj) => (
                          <option key={subj} value={subj}>
                            {subj}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="exam-duration-input"
                        className="block text-xs font-bold text-[var(--text-secondary)] mb-1"
                      >
                        Thời gian (phút)
                      </label>
                      <input
                        id="exam-duration-input"
                        type="number"
                        min={1}
                        max={300}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value))}
                        className="app-input font-mono-num w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {/* Shuffle Settings & Quick Shuffle Actions */}
                  <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-5">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shuffleQuestions}
                          onChange={(e) => setShuffleQuestions(e.target.checked)}
                          className="w-4 h-4 rounded accent-[var(--accent-primary)]"
                        />
                        <span>Tự động xáo trộn câu hỏi khi thi</span>
                      </label>

                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shuffleOptions}
                          onChange={(e) => setShuffleOptions(e.target.checked)}
                          className="w-4 h-4 rounded accent-[var(--accent-primary)]"
                        />
                        <span>Tự động xáo trộn đáp án (A, B, C, D) khi thi</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleShuffleQuestionsInEditor()}
                        className="app-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>Đảo vị trí câu hỏi ngay (theo từng phần)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShuffleOptionsInEditor()}
                        className="app-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Đảo vị trí đáp án A-D ngay</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Questions Editor Grouped into 3 Separate Sections */}
                <div className="space-y-6">
                  {groupQuestionsIntoSections(questions).map((section) => {
                    const topAccentClass =
                      section.type === 'single'
                        ? 'border-t-2 border-t-[#1d4ed8]'
                        : section.type === 'multiple'
                        ? 'border-t-2 border-t-indigo-600'
                        : 'border-t-2 border-t-amber-600';

                    const secBadgeStyle =
                      section.type === 'single'
                        ? 'bg-[#1d4ed8] text-white'
                        : section.type === 'multiple'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-amber-600 text-white';

                    const addBtnLabel =
                      section.type === 'single'
                        ? 'Thêm câu Trắc nghiệm'
                        : section.type === 'multiple'
                        ? 'Thêm câu Đúng/Sai'
                        : 'Thêm câu Trả lời ngắn';

                    return (
                      <div
                        key={section.type}
                        className={`app-surface rounded-2xl border border-[var(--border-subtle)] ${topAccentClass} overflow-hidden`}
                      >
                        {/* Section Header */}
                        <div className="app-surface-subtle px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide ${secBadgeStyle}`}
                              >
                                {section.partLabel}
                              </span>
                              <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
                                {section.title}
                              </h3>
                              <span className="font-mono-num text-xs font-bold text-[var(--text-muted)]">
                                · {section.items.length} câu
                              </span>
                            </div>
                            <p className="text-xs text-[var(--text-muted)] mt-0.5">
                              {section.description}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {section.items.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleShuffleQuestionsInEditor(section.type)}
                                className="app-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                              >
                                <Shuffle className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                <span>Đảo câu phần này</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleAddQuestion(section.type)}
                              className="app-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                              <span>{addBtnLabel}</span>
                            </button>
                          </div>
                        </div>

                        {/* Section Body */}
                        <div className="p-3.5 sm:p-5 space-y-4">
                          {section.items.length === 0 ? (
                            <div className="app-surface-subtle rounded-xl border border-dashed border-[var(--border-strong)] py-6 px-4 text-center space-y-2">
                              <p className="text-xs text-[var(--text-muted)]">
                                Chưa có câu hỏi nào trong {section.partLabel} ({section.title}).
                              </p>
                              <button
                                type="button"
                                onClick={() => handleAddQuestion(section.type)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] text-xs font-bold cursor-pointer transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{addBtnLabel}</span>
                              </button>
                            </div>
                          ) : (
                            section.items.map(
                              ({ question: q, globalIndex: index, sectionNumber }) => {
                                const qType: QuestionType = q.type || 'single';
                                const multiCorrectList = getQuestionTrueKeys(q);

                                return (
                                  <div
                                    key={q.id}
                                    className="app-surface-subtle rounded-2xl border border-[var(--border-subtle)] p-4 sm:p-5 space-y-3.5 hover:border-[var(--border-strong)] transition-colors"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono-num text-xs font-extrabold text-[var(--accent-text)]">
                                          Câu {index + 1}
                                        </span>
                                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                                          · {section.partLabel} (Câu {sectionNumber})
                                        </span>

                                        {/* Question Type Selector */}
                                        <select
                                          aria-label={`Loại câu hỏi ${index + 1}`}
                                          value={qType}
                                          onChange={(e) => {
                                            const nextType = e.target.value as QuestionType;
                                            setQuestions((prev) =>
                                              organizeQuestionsBySection(
                                                prev.map((item, idx) =>
                                                  idx === index
                                                    ? {
                                                        ...item,
                                                        type: nextType,
                                                        correctAnswers:
                                                          nextType === 'multiple'
                                                            ? Array.isArray(item.correctAnswers)
                                                              ? item.correctAnswers
                                                              : [item.correctAnswer]
                                                            : undefined,
                                                        shortAnswer:
                                                          nextType === 'short'
                                                            ? item.shortAnswer || ''
                                                            : undefined,
                                                      }
                                                    : item
                                                )
                                              )
                                            );
                                          }}
                                          className="app-input rounded-xl px-3 py-1.5 text-xs font-semibold"
                                        >
                                          <option value="single">Trắc nghiệm (1 lựa chọn)</option>
                                          <option value="multiple">
                                            Nhiều lựa chọn (Câu hỏi Đúng/Sai)
                                          </option>
                                          <option value="short">Điền từ (Trả lời ngắn)</option>
                                        </select>

                                        {/* Image Upload Trigger */}
                                        <label className="app-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer">
                                          <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                          <span>{q.imageUrl ? 'Đổi ảnh' : 'Thêm ảnh'}</span>
                                          <input
                                            type="file"
                                            accept="image/*"
                                            aria-label={`Tải ảnh cho câu ${index + 1}`}
                                            onChange={(e) => {
                                              const file = e.target.files?.[0];
                                              if (file) {
                                                handleImageFileUpload(index, file);
                                              }
                                            }}
                                            className="sr-only"
                                          />
                                        </label>
                                      </div>

                                      <div className="flex items-center gap-3">
                                        {qType === 'single' && (
                                          <div className="flex items-center gap-1 text-xs">
                                            <span className="text-[var(--text-muted)] mr-1">
                                              Đáp án đúng:
                                            </span>
                                            {OPTION_KEYS.map((k) => (
                                              <button
                                                key={k}
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateQuestion(index, (old) => ({
                                                    ...old,
                                                    correctAnswer: k,
                                                  }))
                                                }
                                                className={`w-6 h-6 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                                                  q.correctAnswer === k
                                                    ? 'bg-[var(--accent-primary)] text-white'
                                                    : 'app-surface border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]'
                                                }`}
                                              >
                                                {k}
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {qType === 'multiple' && (
                                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                            <span className="text-[var(--text-muted)] mr-0.5">
                                              Đặt nhanh:
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateQuestion(index, (old) => ({
                                                  ...old,
                                                  correctAnswer: 'A',
                                                  correctAnswers: ['A', 'B', 'C', 'D'],
                                                }))
                                              }
                                              className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors cursor-pointer ${
                                                multiCorrectList.length === 4
                                                  ? 'bg-emerald-600 text-white'
                                                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                                              }`}
                                            >
                                              Toàn Đúng
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateQuestion(index, (old) => ({
                                                  ...old,
                                                  correctAnswer: 'A',
                                                  correctAnswers: [],
                                                }))
                                              }
                                              className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors cursor-pointer ${
                                                multiCorrectList.length === 0
                                                  ? 'bg-rose-600 text-white'
                                                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                                              }`}
                                            >
                                              Toàn Sai
                                            </button>
                                          </div>
                                        )}

                                        {questions.length > 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveQuestion(index)}
                                            aria-label={`Xoá câu ${index + 1}`}
                                            className="p-1 text-[var(--text-muted)] hover:text-rose-600 transition-colors cursor-pointer"
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Auto-Expanding Question Prompt Input */}
                                    <div>
                                      <AutoResizeTextarea
                                        aria-label={`Nội dung câu ${index + 1}`}
                                        value={q.text}
                                        onChange={(e) =>
                                          handleUpdateQuestion(index, (old) => ({
                                            ...old,
                                            text: e.target.value,
                                          }))
                                        }
                                        placeholder={`Nhập nội dung câu hỏi số ${index + 1} (tự động xuống dòng và mở rộng khi câu hỏi dài)...`}
                                        className="app-input w-full rounded-xl px-3.5 py-2 text-sm"
                                      />
                                    </div>

                                    {/* Image Preview */}
                                    {q.imageUrl && (
                                      <div className="app-surface border border-[var(--border-subtle)] rounded-xl p-3 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-xs font-semibold text-[var(--text-secondary)]">
                                            Hình ảnh đính kèm câu {index + 1}:
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdateQuestion(index, (old) => ({
                                                ...old,
                                                imageUrl: undefined,
                                              }))
                                            }
                                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                            <span>Xoá ảnh</span>
                                          </button>
                                        </div>
                                        <img
                                          src={q.imageUrl}
                                          alt={`Ảnh câu ${index + 1}`}
                                          loading="lazy"
                                          decoding="async"
                                          referrerPolicy="no-referrer"
                                          className="max-h-48 rounded-lg border border-[var(--border-subtle)] p-1 object-contain"
                                        />
                                      </div>
                                    )}

                                    {/* Data Table Editor */}
                                    <div>
                                      <QuestionTableEditor
                                        tableData={q.tableData}
                                        onChange={(nextTable) =>
                                          handleUpdateQuestion(index, (old) => ({
                                            ...old,
                                            tableData: nextTable,
                                          }))
                                        }
                                      />
                                    </div>

                                    {/* Single-Choice Options */}
                                    {qType === 'single' && (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {OPTION_KEYS.map((optKey) => {
                                          const isMarkedCorrect = q.correctAnswer === optKey;

                                          return (
                                            <div key={optKey} className="flex items-start gap-2.5">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleUpdateQuestion(index, (old) => ({
                                                    ...old,
                                                    correctAnswer: optKey,
                                                  }))
                                                }
                                                title={`Chọn ${optKey} làm đáp án đúng`}
                                                className={`w-6 h-6 mt-1.5 rounded-full text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                                  isMarkedCorrect
                                                    ? 'bg-[var(--accent-primary)] text-white'
                                                    : 'app-surface border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]'
                                                }`}
                                              >
                                                {optKey}
                                              </button>
                                              <AutoResizeTextarea
                                                aria-label={`Phương án ${optKey} câu ${index + 1}`}
                                                value={q.options[optKey]}
                                                onChange={(e) =>
                                                  handleUpdateQuestion(index, (old) => ({
                                                    ...old,
                                                    options: {
                                                      ...old.options,
                                                      [optKey]: e.target.value,
                                                    },
                                                  }))
                                                }
                                                placeholder={`Phương án ${optKey}...`}
                                                className="app-input w-full rounded-xl px-3 py-2 text-xs"
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {/* Multiple-Choice (Đúng/Sai) Options */}
                                    {qType === 'multiple' && (
                                      <div className="space-y-2.5">
                                        <div className="text-xs text-[var(--text-muted)]">
                                          Thiết lập đáp án <strong>Đúng</strong> hoặc{' '}
                                          <strong>Sai</strong> cho từng ý A, B, C, D:
                                        </div>
                                        {OPTION_KEYS.map((optKey) => {
                                          const isMarkedTrue = multiCorrectList.includes(optKey);

                                          return (
                                            <div
                                              key={optKey}
                                              className="app-surface flex flex-col sm:flex-row sm:items-start gap-2.5 p-2.5 rounded-xl border border-[var(--border-subtle)]"
                                            >
                                              <div className="flex items-start gap-2.5 flex-1">
                                                <span
                                                  className={`w-6 h-6 mt-1 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                                                    isMarkedTrue
                                                      ? 'bg-emerald-600 text-white'
                                                      : 'bg-rose-600 text-white'
                                                  }`}
                                                >
                                                  {optKey}
                                                </span>
                                                <AutoResizeTextarea
                                                  aria-label={`Phương án ${optKey} câu ${index + 1}`}
                                                  value={q.options[optKey]}
                                                  onChange={(e) =>
                                                    handleUpdateQuestion(index, (old) => ({
                                                      ...old,
                                                      options: {
                                                        ...old.options,
                                                        [optKey]: e.target.value,
                                                      },
                                                    }))
                                                  }
                                                  placeholder={`Phát biểu ${optKey} (Đáp án đang chọn: ${isMarkedTrue ? 'ĐÚNG' : 'SAI'})...`}
                                                  className="app-input w-full rounded-xl px-3 py-2 text-xs"
                                                />
                                              </div>

                                              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                                                <button
                                                  type="button"
                                                  aria-label={`Đặt ý ${optKey} câu ${index + 1} là Đúng`}
                                                  aria-pressed={isMarkedTrue}
                                                  onClick={() =>
                                                    handleSetStatementTrueFalse(index, optKey, true)
                                                  }
                                                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                                                    isMarkedTrue
                                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                                      : 'app-btn-secondary hover:bg-emerald-50 hover:text-emerald-700'
                                                  }`}
                                                >
                                                  Đúng
                                                </button>
                                                <button
                                                  type="button"
                                                  aria-label={`Đặt ý ${optKey} câu ${index + 1} là Sai`}
                                                  aria-pressed={!isMarkedTrue}
                                                  onClick={() =>
                                                    handleSetStatementTrueFalse(index, optKey, false)
                                                  }
                                                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                                                    !isMarkedTrue
                                                      ? 'bg-rose-600 border-rose-600 text-white'
                                                      : 'app-btn-secondary hover:bg-rose-50 hover:text-rose-700'
                                                  }`}
                                                >
                                                  Sai
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {qType === 'short' && (
                                      <div className="bg-amber-50/50 border border-amber-200/80 rounded-xl p-3 space-y-1.5">
                                        <label className="block text-xs font-bold text-amber-900">
                                          Đáp án điền từ / trả lời ngắn (Nếu có nhiều cách viết đúng, ngăn cách bằng dấu chấm phẩy `;`):
                                        </label>
                                        <AutoResizeTextarea
                                          aria-label={`Đáp án điền từ câu ${index + 1}`}
                                          value={q.shortAnswer || ''}
                                          onChange={(e) =>
                                            handleUpdateQuestion(index, (old) => ({
                                              ...old,
                                              shortAnswer: e.target.value,
                                            }))
                                          }
                                          placeholder="Ví dụ: 1995 hoặc Lê-nin; Lênin; Lenin"
                                          className="app-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                                        />
                                      </div>
                                    )}

                                    {/* Auto-Expanding Explanation Input */}
                                    <div>
                                      <AutoResizeTextarea
                                        aria-label={`Giải thích câu ${index + 1}`}
                                        value={q.explanation || ''}
                                        onChange={(e) =>
                                          handleUpdateQuestion(index, (old) => ({
                                            ...old,
                                            explanation: e.target.value,
                                          }))
                                        }
                                        placeholder="Lời giải chi tiết (hiển thị sau khi nộp bài - không bắt buộc)..."
                                        className="app-input w-full rounded-xl px-3 py-2 text-xs"
                                      />
                                    </div>
                                  </div>
                                );
                              }
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddQuestion('single')}
                      className="app-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-[var(--accent-text)]" />
                      <span>Thêm câu Trắc nghiệm</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddQuestion('multiple')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/80 text-xs font-bold text-indigo-800 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm câu Đúng/Sai</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddQuestion('short')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/80 text-xs font-bold text-amber-800 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm câu Điền từ</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono-num text-xs font-bold ${capacityBadgeClass}`}
                    >
                      {isOverSizeLimit ? (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {estimatedKb} / {maxKb} KB
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onCancel}
                      className="app-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Huỷ
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || isOverSizeLimit}
                      onClick={() => void handleFinalSave(false)}
                      className="app-btn-secondary px-4 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold cursor-pointer"
                    >
                      {isSaving ? 'Đang lưu...' : 'Lưu đề thi'}
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || isOverSizeLimit}
                      onClick={() => void handleFinalSave(true)}
                      className="app-btn-primary px-5 py-2 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold cursor-pointer"
                    >
                      {isSaving ? 'Đang lưu...' : 'Lưu & Làm bài ngay'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
