import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Clock,
  GraduationCap,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowLeft,
  HelpCircle,
  Award,
  Sparkles,
  Minus,
  Plus,
  CheckSquare,
  Type,
  ZoomIn,
  X,
  Shuffle,
  Check,
  LayoutGrid,
  ChevronRight,
  Moon,
  Sun,
  Layers,
  Lock,
} from 'lucide-react';
import {
  DEFAULT_SITE_BRANDING,
  Exam,
  ExamAttempt,
  OPTION_KEYS,
  OptionKey,
  Question,
  QuestionType,
  SiteBranding,
  TrueFalseAnswerMap,
  UserAnswerValue,
} from '../types/exam';
import {
  createShuffledExam,
  formatCorrectAnswerLabel,
  formatUserAnswerLabel,
  getQuestionTrueKeys,
  gradeExam,
  groupQuestionsIntoSections,
  isQuestionAnswered,
  isQuestionCorrect,
  isTrueFalseAnswerMap,
  organizeQuestionsBySection,
  shouldShowInstantFeedback,
  isQuestionAnswerLocked,
  collectRevealedQuestionLocks,
} from '../utils/examParser';
import { QuestionDataTable } from './QuestionDataTable';

interface ExamTakeViewProps {
  exam: Exam;
  branding?: SiteBranding;
  initialAttempt?: ExamAttempt | null;
  previewMode?: boolean;
  onCompleteAttempt: (attempt: ExamAttempt) => void;
  onBackToDashboard: () => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

interface SavedInProgressAttempt {
  examId: string;
  answers: Record<string, UserAnswerValue>;
  confirmedQuestions: Record<string, boolean>;
  lockedQuestions?: Record<string, boolean>;
  instantFeedback?: boolean;
  questionOrder: Array<{
    id: string;
    options: Record<OptionKey, string>;
    correctAnswer: OptionKey;
    correctAnswers?: OptionKey[];
  }>;
  deadline: number;
  startedAt: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

function getAttemptStorageKey(examId: string): string {
  return `luyende_attempt_${examId}`;
}

export const ExamTakeView: React.FC<ExamTakeViewProps> = ({
  exam,
  branding = DEFAULT_SITE_BRANDING,
  initialAttempt = null,
  previewMode = false,
  onCompleteAttempt,
  onBackToDashboard,
  darkMode = true,
  onToggleDarkMode,
}) => {
  const [answers, setAnswers] = useState<Record<string, UserAnswerValue>>(
    initialAttempt ? { ...initialAttempt.answers } : {}
  );
  const [confirmedQuestions, setConfirmedQuestions] = useState<Record<string, boolean>>(
    {}
  );
  const [lockedQuestions, setLockedQuestions] = useState<Record<string, boolean>>({});
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(
    Boolean(exam.shuffleQuestions)
  );
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(
    Boolean(exam.shuffleOptions)
  );
  const [activeQuestions, setActiveQuestions] = useState<Question[]>(() => {
    if (initialAttempt?.questionsSnapshot && initialAttempt.questionsSnapshot.length > 0) {
      return organizeQuestionsBySection(initialAttempt.questionsSnapshot);
    }
    return createShuffledExam(exam, {
      shuffleQuestions: Boolean(exam.shuffleQuestions),
      shuffleOptions: Boolean(exam.shuffleOptions),
    }).questions;
  });

  const [isStarted, setIsStarted] = useState<boolean>(!previewMode && !initialAttempt);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(Boolean(initialAttempt));
  const [attemptResult, setAttemptResult] = useState<ExamAttempt | null>(initialAttempt);
  const [instantFeedback, setInstantFeedback] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState<boolean>(false);
  const [resultFilter, setResultFilter] = useState<'all' | 'correct' | 'wrong' | 'unanswered'>('all');
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [pendingShuffleAction, setPendingShuffleAction] = useState<{
    nextSQ: boolean;
    nextSO: boolean;
  } | null>(null);
  const [savedProgressToResume, setSavedProgressToResume] =
    useState<SavedInProgressAttempt | null>(null);

  const totalSeconds = exam.durationMinutes * 60;
  const [remainingSeconds, setRemainingSeconds] = useState<number>(totalSeconds);
  const startTimeRef = useRef<number>(Date.now());
  const deadlineRef = useRef<number>(Date.now() + totalSeconds * 1000);
  const questionListScrollRef = useRef<HTMLDivElement | null>(null);

  const scrollToTopInstant = () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    questionListScrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      questionListScrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
  };

  useEffect(() => {
    scrollToTopInstant();
    document.documentElement.classList.add('exam-pc-independent-scroll');
    return () => {
      document.documentElement.classList.remove('exam-pc-independent-scroll');
    };
  }, []);

  useEffect(() => {
    scrollToTopInstant();
    if (initialAttempt) {
      setAnswers({ ...initialAttempt.answers });
      setConfirmedQuestions({});
      setLockedQuestions({});
      setActiveQuestions(
        initialAttempt.questionsSnapshot && initialAttempt.questionsSnapshot.length > 0
          ? organizeQuestionsBySection(initialAttempt.questionsSnapshot)
          : organizeQuestionsBySection(exam.questions)
      );
      setIsSubmitted(true);
      setAttemptResult(initialAttempt);
      setIsStarted(false);
      setSavedProgressToResume(null);
    } else {
      const initSQ = Boolean(exam.shuffleQuestions);
      const initSO = Boolean(exam.shuffleOptions);
      setShuffleQuestions(initSQ);
      setShuffleOptions(initSO);
      setActiveQuestions(
        createShuffledExam(exam, {
          shuffleQuestions: initSQ,
          shuffleOptions: initSO,
        }).questions
      );
      setAnswers({});
      setConfirmedQuestions({});
      setLockedQuestions({});
      setIsSubmitted(false);
      setAttemptResult(null);
      setIsStarted(!previewMode);
      const nextDurationSec = exam.durationMinutes * 60;
      setRemainingSeconds(nextDurationSec);
      const now = Date.now();
      startTimeRef.current = now;
      deadlineRef.current = now + nextDurationSec * 1000;

      if (!previewMode) {
        try {
          const raw = localStorage.getItem(getAttemptStorageKey(exam.id));
          if (raw) {
            const parsed = JSON.parse(raw) as SavedInProgressAttempt;
            if (
              parsed &&
              parsed.examId === exam.id &&
              typeof parsed.deadline === 'number' &&
              parsed.deadline > now &&
              parsed.answers &&
              Object.keys(parsed.answers).length > 0
            ) {
              setSavedProgressToResume(parsed);
            } else {
              localStorage.removeItem(getAttemptStorageKey(exam.id));
              setSavedProgressToResume(null);
            }
          } else {
            setSavedProgressToResume(null);
          }
        } catch {
          setSavedProgressToResume(null);
        }
      } else {
        setSavedProgressToResume(null);
      }
    }
    setResultFilter('all');
    setMobilePaletteOpen(false);
    setPendingShuffleAction(null);
  }, [exam.id, initialAttempt, previewMode]);

  useEffect(() => {
    if (!isStarted || isSubmitted) return;

    const updateRemainingFromDeadline = () => {
      const nextRem = Math.max(
        0,
        Math.round((deadlineRef.current - Date.now()) / 1000)
      );
      setRemainingSeconds(nextRem);
    };

    updateRemainingFromDeadline();
    const timer = window.setInterval(updateRemainingFromDeadline, 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateRemainingFromDeadline();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isStarted, isSubmitted]);

  useEffect(() => {
    if (isStarted && !isSubmitted && remainingSeconds === 0) {
      handleSubmitExam();
    }
  }, [remainingSeconds, isStarted, isSubmitted]);

  useEffect(() => {
    if (!isStarted || isSubmitted || previewMode || savedProgressToResume) return;
    if (Object.keys(answers).length === 0) return;

    const handle = window.setTimeout(() => {
      try {
        const payload: SavedInProgressAttempt = {
          examId: exam.id,
          answers,
          confirmedQuestions,
          lockedQuestions,
          instantFeedback,
          questionOrder: activeQuestions.map((q) => ({
            id: q.id,
            options: q.options,
            correctAnswer: q.correctAnswer,
            correctAnswers: q.correctAnswers,
          })),
          deadline: deadlineRef.current,
          startedAt: startTimeRef.current,
          shuffleQuestions,
          shuffleOptions,
        };
        localStorage.setItem(getAttemptStorageKey(exam.id), JSON.stringify(payload));
      } catch {
        // ignore quota errors
      }
    }, 500);

    return () => window.clearTimeout(handle);
  }, [
    exam.id,
    isStarted,
    isSubmitted,
    previewMode,
    savedProgressToResume,
    answers,
    confirmedQuestions,
    lockedQuestions,
    instantFeedback,
    activeQuestions,
    shuffleQuestions,
    shuffleOptions,
  ]);

  useEffect(() => {
    const hasProgress =
      isStarted && !isSubmitted && Object.keys(answers).length > 0;
    if (!hasProgress) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isStarted, isSubmitted, answers]);

  useEffect(() => {
    if (
      !zoomedImageUrl &&
      !mobilePaletteOpen &&
      !pendingShuffleAction &&
      !savedProgressToResume
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedImageUrl) setZoomedImageUrl(null);
        else if (pendingShuffleAction) setPendingShuffleAction(null);
        else if (mobilePaletteOpen) setMobilePaletteOpen(false);
        else if (savedProgressToResume) setSavedProgressToResume(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedImageUrl, mobilePaletteOpen, pendingShuffleAction, savedProgressToResume]);

  const handleResumeSavedProgress = (saved: SavedInProgressAttempt) => {
    const baseById = new Map<string, Question>();
    for (const q of exam.questions) {
      baseById.set(q.id, q);
    }
    const restoredQuestions: Question[] = [];
    for (const item of saved.questionOrder || []) {
      const base = baseById.get(item.id);
      if (base) {
        restoredQuestions.push({
          ...base,
          options: item.options || base.options,
          correctAnswer: item.correctAnswer || base.correctAnswer,
          correctAnswers: item.correctAnswers ?? base.correctAnswers,
        });
      }
    }
    let finalQuestions = activeQuestions;
    if (restoredQuestions.length === exam.questions.length) {
      finalQuestions = restoredQuestions.map((q, idx) => ({
        ...q,
        number: idx + 1,
      }));
      setActiveQuestions(finalQuestions);
    }
    const restoredAnswers = saved.answers || {};
    const restoredConfirmed = saved.confirmedQuestions || {};
    const restoredInstant =
      typeof saved.instantFeedback === 'boolean' ? saved.instantFeedback : instantFeedback;
    const restoredLocks = collectRevealedQuestionLocks(
      finalQuestions,
      restoredAnswers,
      restoredConfirmed,
      saved.lockedQuestions || {},
      restoredInstant
    );
    setShuffleQuestions(Boolean(saved.shuffleQuestions));
    setShuffleOptions(Boolean(saved.shuffleOptions));
    setAnswers(restoredAnswers);
    setConfirmedQuestions(restoredConfirmed);
    setLockedQuestions(restoredLocks);
    if (typeof saved.instantFeedback === 'boolean') {
      setInstantFeedback(saved.instantFeedback);
    }
    deadlineRef.current = saved.deadline;
    startTimeRef.current = saved.startedAt || Date.now();
    setRemainingSeconds(
      Math.max(1, Math.round((saved.deadline - Date.now()) / 1000))
    );
    setIsStarted(true);
    setIsSubmitted(false);
    setSavedProgressToResume(null);

    let furthestNumber = 0;
    for (const q of finalQuestions) {
      if (isQuestionAnswered(q, restoredAnswers[q.id])) {
        if (q.number > furthestNumber) {
          furthestNumber = q.number;
        }
      }
    }

    if (furthestNumber > 0) {
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          scrollToQuestion(furthestNumber);
        }, 60);
      });
    } else {
      scrollToTopInstant();
    }
  };

  const handleDiscardSavedProgress = () => {
    try {
      localStorage.removeItem(getAttemptStorageKey(exam.id));
    } catch {
      // ignore
    }
    setSavedProgressToResume(null);
    setAnswers({});
    setConfirmedQuestions({});
    setLockedQuestions({});
    const now = Date.now();
    startTimeRef.current = now;
    deadlineRef.current = now + exam.durationMinutes * 60 * 1000;
    setRemainingSeconds(exam.durationMinutes * 60);
    scrollToTopInstant();
  };

  const ensureExamStarted = () => {
    if (!isStarted) {
      setIsStarted(true);
      const now = Date.now();
      startTimeRef.current = now;
      deadlineRef.current = now + exam.durationMinutes * 60 * 1000;
    }
  };

  const handleStartExam = () => {
    setIsStarted(true);
    setIsSubmitted(false);
    setAttemptResult(null);
    const now = Date.now();
    startTimeRef.current = now;
    deadlineRef.current = now + exam.durationMinutes * 60 * 1000;
  };

  const handleToggleInstantFeedback = () => {
    const next = !instantFeedback;
    if (next && !isSubmitted) {
      setLockedQuestions((prev) =>
        collectRevealedQuestionLocks(activeQuestions, answers, confirmedQuestions, prev, true)
      );
    }
    setInstantFeedback(next);
  };

  const handleSelectSingleOption = (questionId: string, optionKey: OptionKey) => {
    const targetQuestion = activeQuestions.find((q) => q.id === questionId);
    if (!targetQuestion) return;
    if (
      isQuestionAnswerLocked(targetQuestion, answers[questionId], {
        isSubmitted,
        instantFeedback,
        isConfirmed: Boolean(confirmedQuestions[questionId]),
        isExplicitlyLocked: Boolean(lockedQuestions[questionId]),
      })
    ) {
      return;
    }
    ensureExamStarted();
    setAnswers((prev) => ({
      ...prev,
      [questionId]: optionKey,
    }));
    if (instantFeedback) {
      setLockedQuestions((prev) => ({
        ...prev,
        [questionId]: true,
      }));
    }
  };

  const handleSelectTrueFalseOption = (
    questionId: string,
    optionKey: OptionKey,
    value: boolean
  ) => {
    const targetQuestion = activeQuestions.find((q) => q.id === questionId);
    if (!targetQuestion) return;
    if (
      isQuestionAnswerLocked(targetQuestion, answers[questionId], {
        isSubmitted,
        instantFeedback,
        isConfirmed: Boolean(confirmedQuestions[questionId]),
        isExplicitlyLocked: Boolean(lockedQuestions[questionId]),
      })
    ) {
      return;
    }
    ensureExamStarted();
    setConfirmedQuestions((prev) => ({
      ...prev,
      [questionId]: false,
    }));
    setAnswers((prev) => {
      const current = prev[questionId];
      let nextMap: TrueFalseAnswerMap = {};
      if (isTrueFalseAnswerMap(current)) {
        nextMap = { ...current };
      } else if (Array.isArray(current)) {
        OPTION_KEYS.forEach((k) => {
          nextMap[k] = current.includes(k);
        });
      }
      nextMap[optionKey] = value;
      return {
        ...prev,
        [questionId]: nextMap,
      };
    });
  };

  const handleChangeShortAnswer = (questionId: string, value: string) => {
    const targetQuestion = activeQuestions.find((q) => q.id === questionId);
    if (!targetQuestion) return;
    if (
      isQuestionAnswerLocked(targetQuestion, answers[questionId], {
        isSubmitted,
        instantFeedback,
        isConfirmed: Boolean(confirmedQuestions[questionId]),
        isExplicitlyLocked: Boolean(lockedQuestions[questionId]),
      })
    ) {
      return;
    }
    ensureExamStarted();
    setConfirmedQuestions((prev) => ({
      ...prev,
      [questionId]: false,
    }));
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value,
    }));
  };

  const handleConfirmQuestion = (question: Question) => {
    if (
      isQuestionAnswerLocked(question, answers[question.id], {
        isSubmitted,
        instantFeedback,
        isConfirmed: Boolean(confirmedQuestions[question.id]),
        isExplicitlyLocked: Boolean(lockedQuestions[question.id]),
      })
    ) {
      return;
    }
    if (!isQuestionAnswered(question, answers[question.id])) return;
    ensureExamStarted();
    setConfirmedQuestions((prev) => ({
      ...prev,
      [question.id]: true,
    }));
    if (instantFeedback) {
      setLockedQuestions((prev) => ({
        ...prev,
        [question.id]: true,
      }));
    }
  };

  const handleSubmitExam = () => {
    if (isSubmitted) return;
    try {
      localStorage.removeItem(getAttemptStorageKey(exam.id));
    } catch {
      // ignore
    }
    const elapsedSeconds = Math.max(
      1,
      Math.round((Date.now() - startTimeRef.current) / 1000)
    );
    const examWithActiveQuestions: Exam = {
      ...exam,
      questions: activeQuestions,
    };
    const graded = gradeExam(examWithActiveQuestions, answers, elapsedSeconds, new Date());
    setAttemptResult(graded);
    setIsSubmitted(true);
    setIsStarted(false);
    setMobilePaletteOpen(false);
    onCompleteAttempt(graded);
    questionListScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const applyShuffleAndReset = (nextSQ: boolean, nextSO: boolean) => {
    try {
      localStorage.removeItem(getAttemptStorageKey(exam.id));
    } catch {
      // ignore
    }
    setShuffleQuestions(nextSQ);
    setShuffleOptions(nextSO);
    const nextExam = createShuffledExam(exam, {
      shuffleQuestions: nextSQ,
      shuffleOptions: nextSO,
    });
    setActiveQuestions(nextExam.questions);
    setAnswers({});
    setConfirmedQuestions({});
    setLockedQuestions({});
    setIsSubmitted(false);
    setAttemptResult(null);
    setResultFilter('all');
    const nextDurationSec = exam.durationMinutes * 60;
    setRemainingSeconds(nextDurationSec);
    const now = Date.now();
    startTimeRef.current = now;
    deadlineRef.current = now + nextDurationSec * 1000;
  };

  const requestShuffle = (nextSQ: boolean, nextSO: boolean) => {
    if (isSubmitted || Object.keys(answers).length === 0) {
      applyShuffleAndReset(nextSQ, nextSO);
      return;
    }
    setPendingShuffleAction({ nextSQ, nextSO });
  };

  const handleRetakeExam = () => {
    try {
      localStorage.removeItem(getAttemptStorageKey(exam.id));
    } catch {
      // ignore
    }
    const nextExam = createShuffledExam(exam, {
      shuffleQuestions,
      shuffleOptions,
    });
    setActiveQuestions(nextExam.questions);
    setAnswers({});
    setConfirmedQuestions({});
    setLockedQuestions({});
    setIsSubmitted(false);
    setAttemptResult(null);
    setIsStarted(true);
    const nextDurationSec = exam.durationMinutes * 60;
    setRemainingSeconds(nextDurationSec);
    setResultFilter('all');
    setMobilePaletteOpen(false);
    const now = Date.now();
    startTimeRef.current = now;
    deadlineRef.current = now + nextDurationSec * 1000;
    scrollToTopInstant();
  };

  const scrollToQuestion = (questionNumber: number) => {
    setMobilePaletteOpen(false);
    const el = document.getElementById(`question-block-${questionNumber}`);
    if (!el) return;
    const container = questionListScrollRef.current;
    if (container && window.matchMedia('(min-width: 1024px)').matches) {
      const top =
        el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
      container.scrollTo({
        top: Math.max(0, top - (container.clientHeight - el.offsetHeight) / 2),
        behavior: 'smooth',
      });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(remSecs).padStart(2, '0')}`;
  };

  const answeredCount = activeQuestions.filter((q) =>
    isQuestionAnswered(q, answers[q.id])
  ).length;
  const progressPercent =
    exam.questions.length > 0
      ? Math.round((answeredCount / exam.questions.length) * 100)
      : 0;

  const timerToneClass =
    remainingSeconds <= 60
      ? 'bg-rose-50 border-rose-200 text-rose-700 animate-pulse'
      : remainingSeconds <= 300
      ? 'bg-amber-50 border-amber-200 text-amber-800'
      : 'bg-[var(--accent-tint)] border-[var(--accent-border)] text-[var(--accent-text)]';

  const filteredQuestions = activeQuestions.filter((q) => {
    if (!isSubmitted || resultFilter === 'all') return true;
    const userAns = answers[q.id];
    const hasAns = isQuestionAnswered(q, userAns);
    if (resultFilter === 'unanswered') return !hasAns;
    const isCorr = isQuestionCorrect(q, userAns);
    if (resultFilter === 'correct') return isCorr;
    if (resultFilter === 'wrong') return hasAns && !isCorr;
    return true;
  });

  const renderPaletteNumbers = () => {
    const paletteSections = groupQuestionsIntoSections(activeQuestions).filter(
      (sec) => sec.items.length > 0
    );

    return (
      <div className="space-y-4">
        {paletteSections.map((sec) => {
          const labelTone =
            sec.type === 'single'
              ? 'text-[var(--accent-text)]'
              : sec.type === 'multiple'
              ? 'text-indigo-700'
              : 'text-amber-800';

          return (
            <div key={sec.type} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${labelTone}`}>
                  {sec.shortTitle}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--text-muted)] font-semibold">
                  {sec.items.length} câu
                </span>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-1.5">
                {sec.items.map(({ question: q }) => {
                  const userAns = answers[q.id];
                  const hasAns = isQuestionAnswered(q, userAns);
                  const isCorr = isQuestionCorrect(q, userAns);
                  const isConf = Boolean(confirmedQuestions[q.id]);
                  const isExplicitlyLocked = Boolean(lockedQuestions[q.id]);
                  const qType: QuestionType = q.type || 'single';
                  const needsConfirm = qType === 'multiple' || qType === 'short';
                  const showEval =
                    isExplicitlyLocked ||
                    shouldShowInstantFeedback(q, userAns, {
                      isSubmitted,
                      instantFeedback,
                      isConfirmed: isConf,
                    });

                  let btnClass =
                    'app-surface-subtle border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-text)]';

                  if (showEval) {
                    if (isCorr) {
                      btnClass = 'bg-emerald-600 border-emerald-600 text-white font-bold';
                    } else if (hasAns) {
                      btnClass = 'bg-rose-600 border-rose-600 text-white font-bold';
                    } else {
                      btnClass = 'bg-amber-50 border-amber-300 text-amber-800';
                    }
                  } else if (hasAns) {
                    if (needsConfirm && !isConf) {
                      btnClass =
                        'bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-text)] font-bold';
                    } else {
                      btnClass =
                        'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white font-bold';
                    }
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => scrollToQuestion(q.number)}
                      aria-label={`Đi tới câu ${q.number}`}
                      className={`h-9 lg:h-8 rounded-lg border font-mono-num text-xs font-semibold transition-colors cursor-pointer ${btnClass}`}
                    >
                      {q.number}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col app-canvas">
      {/* Lightbox Modal for Enlarged Question Image */}
      {zoomedImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
          onClick={() => setZoomedImageUrl(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="app-modal relative rounded-2xl p-4 max-w-4xl max-h-[90vh] overflow-auto"
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              aria-label="Đóng ảnh phóng to"
              className="absolute top-3 right-3 w-8 h-8 rounded-lg bg-slate-900/85 text-white hover:bg-slate-900 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={zoomedImageUrl}
              alt="Hình minh hoạ câu hỏi phóng to"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[82vh] object-contain mx-auto rounded-lg"
            />
          </div>
        </div>
      )}

      {/* Confirmation Dialog before Shuffling when Answers Exist */}
      {pendingShuffleAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shuffle-confirm-title"
          onClick={() => setPendingShuffleAction(null)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="app-modal w-full max-w-md rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
                  <Shuffle className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="shuffle-confirm-title"
                    className="text-base font-extrabold text-[var(--text-primary)]"
                  >
                    Xác nhận đổi chế độ xáo trộn?
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono-num">
                    Đã trả lời {answeredCount}/{exam.questions.length} câu hỏi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingShuffleAction(null)}
                aria-label="Đóng thông báo xáo trộn"
                className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Đổi chế độ xáo trộn sẽ <strong>xóa toàn bộ đáp án đã chọn</strong> và{' '}
              <strong>đặt lại đồng hồ</strong> về ban đầu. Tiếp tục?
            </p>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingShuffleAction(null)}
                className="app-btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Huỷ bỏ
              </button>
              <button
                type="button"
                onClick={() => {
                  const { nextSQ, nextSO } = pendingShuffleAction;
                  setPendingShuffleAction(null);
                  applyShuffleAndReset(nextSQ, nextSO);
                }}
                className="app-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Tiếp tục xáo trộn</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resume Saved In-Progress Attempt Dialog */}
      {savedProgressToResume && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="resume-attempt-title"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="app-modal w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3
                  id="resume-attempt-title"
                  className="text-base font-extrabold text-[var(--text-primary)]"
                >
                  Tiếp tục bài đang làm dở?
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono-num">
                  Đã lưu tự động {Object.keys(savedProgressToResume.answers).length} câu đã chọn
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Hệ thống tìm thấy bài làm đang dở của bạn cho đề{' '}
              <strong>{exam.title}</strong>. Bạn muốn tiếp tục làm tiếp hay bắt đầu lại từ đầu?
            </p>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleDiscardSavedProgress}
                className="app-btn-secondary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Làm lại từ đầu
              </button>
              <button
                type="button"
                onClick={() => handleResumeSavedProgress(savedProgressToResume)}
                className="app-btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Tiếp tục làm bài
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up Question Palette Drawer */}
      {mobilePaletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bảng câu hỏi trên điện thoại"
          onClick={() => setMobilePaletteOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex flex-col justify-end lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="app-modal rounded-t-3xl max-h-[82vh] flex flex-col"
          >
            <div className="w-10 h-1 bg-[var(--border-strong)] rounded-full mx-auto mt-2.5 mb-1 shrink-0" />
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center">
                  <LayoutGrid className="w-4 h-4" />
                </span>
                <span className="text-sm font-extrabold text-[var(--text-primary)]">
                  Bảng Câu Hỏi{' '}
                  <span className="font-mono-num text-[var(--text-muted)]">
                    ({answeredCount}/{exam.questions.length})
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobilePaletteOpen(false)}
                aria-label="Đóng bảng câu hỏi"
                className="app-btn-secondary w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    Hiển thị kết quả ngay sau khi trả lời
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Chấm, hiện giải &amp; khóa đáp án đã chọn
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={instantFeedback}
                  aria-label="Hiển thị kết quả ngay sau khi trả lời (Mobile)"
                  onClick={handleToggleInstantFeedback}
                  className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                    instantFeedback ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                      instantFeedback ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {!isSubmitted && (
                <div className="app-surface-subtle rounded-xl border border-[var(--border-subtle)] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Xáo trộn câu hỏi
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shuffleQuestions}
                      onClick={() => requestShuffle(!shuffleQuestions, shuffleOptions)}
                      className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                        shuffleQuestions ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                          shuffleQuestions ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Xáo trộn đáp án (A, B, C, D)
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shuffleOptions}
                      onClick={() => requestShuffle(shuffleQuestions, !shuffleOptions)}
                      className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                        shuffleOptions ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                          shuffleOptions ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}

              {renderPaletteNumbers()}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Top Header */}
      <header className="app-header px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30 shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] truncate">
              {exam.title}
            </h1>
            <p className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)] truncate">
              <span className="hidden sm:inline">{branding.title} · </span>
              <span>{exam.category}</span>
              <span className="mx-1.5 opacity-60">·</span>
              <span className="font-mono-num">{exam.questions.length} câu</span>
              <span className="mx-1.5 opacity-60">·</span>
              <span className="font-mono-num">{exam.durationMinutes} phút</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isSubmitted && (
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border font-mono-num text-xs font-extrabold whitespace-nowrap ${timerToneClass}`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>
          )}

          {!isSubmitted && (
            <button
              type="button"
              onClick={handleSubmitExam}
              className="app-btn-primary hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Nộp bài</span>
              <span className="font-mono-num opacity-90">
                ({answeredCount}/{exam.questions.length})
              </span>
            </button>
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
            onClick={onBackToDashboard}
            className="app-btn-secondary inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Quay lại</span>
            <span className="sm:hidden">Thoát</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1380px] w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-5 pb-24 lg:pb-5 flex-1 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden">
        {/* Main 2-Column Exam Layout (Independent Scroll on PC lg+) */}
        <div className="flex flex-col lg:flex-row items-start lg:items-stretch gap-5 lg:gap-6 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
          {/* Left Column: Independent Scrollable Exam Content & Result Summary */}
          <div
            ref={questionListScrollRef}
            className="relative w-full flex-1 lg:h-full lg:overflow-y-auto lg:pr-2 space-y-5 custom-scroll"
          >
            {/* Instant Result Summary Panel */}
            {isSubmitted && attemptResult && (
              <section
                aria-label="Kết quả chấm bài"
                className="app-card rounded-2xl p-4 sm:p-7"
              >
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 pb-5 border-b border-[var(--border-subtle)]">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                      <Award className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                        Kết quả hoàn thành bài thi · {branding.title}
                      </div>
                      <h2 className="text-lg sm:text-xl font-extrabold text-[var(--text-primary)] mt-0.5">
                        {exam.title}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        Hoàn thành ngày {attemptResult.completedAt}
                        <span className="mx-1.5 opacity-60">·</span>
                        Thời gian:{' '}
                        <strong className="text-[var(--text-primary)] font-mono-num">
                          {formatTimer(attemptResult.durationSeconds)}
                        </strong>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="bg-blue-50 border border-blue-200/80 rounded-xl px-3 py-2.5 text-center">
                      <div className="text-[11px] font-semibold text-[#1d4ed8]">Điểm hệ 10</div>
                      <div className="text-lg sm:text-xl font-extrabold text-[#1d4ed8] font-mono-num mt-0.5">
                        {attemptResult.scoreTen.toFixed(2)}
                      </div>
                    </div>
                    <div className="app-surface-subtle border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 text-center">
                      <div className="text-[11px] font-semibold text-[var(--text-muted)]">Tỉ lệ đúng</div>
                      <div className="text-lg sm:text-xl font-extrabold text-[var(--text-primary)] font-mono-num mt-0.5">
                        {attemptResult.scorePercent}%
                      </div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200/80 rounded-xl px-3 py-2.5 text-center">
                      <div className="text-[11px] font-semibold text-emerald-700">Câu đúng</div>
                      <div className="text-lg sm:text-xl font-bold text-emerald-700 font-mono-num mt-0.5">
                        {attemptResult.correctCount}
                      </div>
                    </div>
                    <div className="bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2.5 text-center">
                      <div className="text-[11px] font-semibold text-rose-700">Câu sai</div>
                      <div className="text-lg sm:text-xl font-bold text-rose-700 font-mono-num mt-0.5">
                        {attemptResult.wrongCount}
                      </div>
                    </div>
                    <div className="bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2.5 text-center col-span-2 sm:col-span-1">
                      <div className="text-[11px] font-semibold text-amber-800">Chưa làm</div>
                      <div className="text-lg sm:text-xl font-bold text-amber-800 font-mono-num mt-0.5">
                        {attemptResult.unansweredCount}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setResultFilter('all')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        resultFilter === 'all'
                          ? 'bg-[var(--accent-primary)] text-white'
                          : 'app-btn-secondary'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Tất cả</span>
                      <span className="font-mono-num">({exam.questions.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultFilter('correct')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        resultFilter === 'correct'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Câu đúng</span>
                      <span className="font-mono-num">({attemptResult.correctCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultFilter('wrong')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        resultFilter === 'wrong'
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Câu sai</span>
                      <span className="font-mono-num">({attemptResult.wrongCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultFilter('unanswered')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        resultFilter === 'unanswered'
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Chưa làm</span>
                      <span className="font-mono-num">({attemptResult.unansweredCount})</span>
                    </button>
                  </div>

                  <div className="hidden sm:flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleRetakeExam}
                      className="app-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Làm lại đề này</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Exam Paper Card & Grouped Question Sections */}
            <div className="app-card w-full rounded-2xl p-4 sm:p-7">
              <div className="pb-4 sm:pb-5 border-b border-[var(--border-subtle)] flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-2xl font-extrabold text-[var(--text-primary)] leading-snug">
                    {exam.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-[var(--text-muted)] mt-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--accent-text)]" />
                      <span className="font-mono-num">{exam.questions.length} câu hỏi</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--accent-text)]" />
                      <span className="font-mono-num">{exam.durationMinutes} phút</span>
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1.5 font-medium">
                      <GraduationCap className="w-4 h-4 text-[var(--accent-text)]" />
                      <span>Trắc nghiệm · Đúng/Sai · Trả lời ngắn</span>
                    </span>
                  </div>
                </div>

                {branding.version && (
                  <span className="font-mono-num text-[11px] font-semibold tracking-wider uppercase text-[var(--text-muted)] shrink-0">
                    {branding.version}
                  </span>
                )}
              </div>

              {/* Mobile Quick Practice Toggle Bar */}
              <div className="lg:hidden mt-3.5 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                    Hiện kết quả ngay sau khi trả lời
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    Chấm, hiện giải &amp; khóa đáp án đã chọn
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={instantFeedback}
                  aria-label="Hiển thị kết quả ngay sau khi trả lời"
                  onClick={handleToggleInstantFeedback}
                  className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                    instantFeedback ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                      instantFeedback ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Mobile Shuffle Questions & Options Controls */}
              {!isSubmitted && (
                <div className="lg:hidden mt-2.5 app-surface-subtle rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Xáo trộn câu hỏi
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shuffleQuestions}
                      aria-label="Xáo trộn câu hỏi (Mobile)"
                      onClick={() => requestShuffle(!shuffleQuestions, shuffleOptions)}
                      className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                        shuffleQuestions ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                          shuffleQuestions ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      Xáo trộn đáp án (A, B, C, D)
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shuffleOptions}
                      aria-label="Xáo trộn đáp án (A, B, C, D) (Mobile)"
                      onClick={() => requestShuffle(shuffleQuestions, !shuffleOptions)}
                      className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                        shuffleOptions ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                          shuffleOptions ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}

              {/* Questions List Grouped into Sections */}
              <div className="mt-5 sm:mt-6 space-y-6 sm:space-y-8">
                {filteredQuestions.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                    Không có câu hỏi nào trong bộ lọc này.
                  </div>
                ) : (
                  groupQuestionsIntoSections(filteredQuestions)
                    .filter((sec) => sec.items.length > 0)
                    .map((section) => {
                      const topAccentClass =
                        section.type === 'single'
                          ? 'border-t-2 border-t-[#1d4ed8]'
                          : section.type === 'multiple'
                          ? 'border-t-2 border-t-indigo-600'
                          : 'border-t-2 border-t-amber-600';

                      const partBadgeTone =
                        section.type === 'single'
                          ? 'bg-[#1d4ed8] text-white'
                          : section.type === 'multiple'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-amber-600 text-white';

                      return (
                        <section
                          key={section.type}
                          aria-label={`${section.partLabel}. ${section.title}`}
                          className={`app-surface rounded-2xl border border-[var(--border-subtle)] ${topAccentClass} overflow-hidden`}
                        >
                          {/* Section Header */}
                          <div className="app-surface-subtle px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tracking-wide uppercase ${partBadgeTone}`}
                                >
                                  {section.partLabel}
                                </span>
                                <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
                                  {section.title}
                                </h3>
                              </div>
                              <p className="text-xs text-[var(--text-muted)]">
                                {section.description}
                              </p>
                            </div>

                            <span className="font-mono-num text-xs font-bold text-[var(--text-secondary)] shrink-0">
                              {section.items.length} câu hỏi
                            </span>
                          </div>

                          {/* Questions inside Section */}
                          <div className="divide-y divide-[var(--border-subtle)] px-4 sm:px-6">
                            {section.items.map(({ question, sectionNumber }) => {
                              const qType: QuestionType = question.type || 'single';
                              const userAnswer = answers[question.id];
                              const hasAnswered = isQuestionAnswered(question, userAnswer);
                              const isCorrect = isQuestionCorrect(question, userAnswer);
                              const isConfirmed = Boolean(confirmedQuestions[question.id]);
                              const isExplicitlyLocked = Boolean(lockedQuestions[question.id]);
                              const showAnswerFeedback =
                                isExplicitlyLocked ||
                                shouldShowInstantFeedback(question, userAnswer, {
                                  isSubmitted,
                                  instantFeedback,
                                  isConfirmed,
                                });
                              const isAnswerLocked = isQuestionAnswerLocked(
                                question,
                                userAnswer,
                                {
                                  isSubmitted,
                                  instantFeedback,
                                  isConfirmed,
                                  isExplicitlyLocked,
                                }
                              );

                              const cleanQuestionText = question.text.replace(
                                /^(?:Câu\s*\d+\s*[.:)\-]\s*)/i,
                                ''
                              );

                              return (
                                <div
                                  key={question.id}
                                  id={`question-block-${question.number}`}
                                  className="py-5 sm:py-6 scroll-mt-20"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                      <span className="font-mono-num font-bold uppercase tracking-wider text-[11px] text-[var(--accent-text)]">
                                        {section.partLabel}
                                      </span>
                                      <span className="text-[var(--text-muted)] opacity-60">·</span>
                                      <span className="font-mono-num text-[var(--text-muted)] font-medium">
                                        Câu {sectionNumber}/{section.items.length}
                                      </span>
                                      {qType === 'multiple' && (
                                        <>
                                          <span className="text-[var(--text-muted)] opacity-60">·</span>
                                          <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                                            <CheckSquare className="w-3.5 h-3.5" />
                                            <span>Đúng / Sai</span>
                                          </span>
                                        </>
                                      )}
                                      {qType === 'short' && (
                                        <>
                                          <span className="text-[var(--text-muted)] opacity-60">·</span>
                                          <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                            <Type className="w-3.5 h-3.5" />
                                            <span>Trả lời ngắn</span>
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    {showAnswerFeedback && (
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                                          isCorrect
                                            ? 'text-emerald-700'
                                            : hasAnswered
                                            ? 'text-rose-600'
                                            : 'text-amber-700'
                                        }`}
                                      >
                                        {isCorrect ? (
                                          <>
                                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                                            <span>
                                              Chính xác (Đáp án: {formatCorrectAnswerLabel(question)})
                                            </span>
                                          </>
                                        ) : hasAnswered ? (
                                          <>
                                            <XCircle className="w-4 h-4 shrink-0" />
                                            <span>
                                              Sai (Bạn chọn: {formatUserAnswerLabel(question, userAnswer)} · Đáp án đúng:{' '}
                                              {formatCorrectAnswerLabel(question)})
                                            </span>
                                          </>
                                        ) : (
                                          <>
                                            <HelpCircle className="w-4 h-4 shrink-0" />
                                            <span>
                                              Chưa trả lời · Đáp án đúng: {formatCorrectAnswerLabel(question)}
                                            </span>
                                          </>
                                        )}
                                        {isAnswerLocked && !isSubmitted && (
                                          <span
                                            className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded app-surface-recessed border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)]"
                                            title="Đáp án đã bị khóa sau khi hiện kết quả để tránh sửa lại"
                                          >
                                            <Lock className="w-2.5 h-2.5 shrink-0" />
                                            <span>Đã khóa</span>
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-[15px] sm:text-base text-[var(--text-primary)] font-normal leading-[1.7] max-w-[74ch] mb-3.5 whitespace-pre-line">
                                    <strong className="font-bold">Câu {question.number}.</strong>{' '}
                                    {cleanQuestionText}
                                  </p>

                                  {/* Question Image */}
                                  {question.imageUrl && (
                                    <div className="mb-4">
                                      <div className="app-surface-subtle inline-block relative group rounded-xl border border-[var(--border-subtle)] p-2 sm:p-2.5 max-w-full">
                                        <img
                                          src={question.imageUrl}
                                          alt={`Hình minh hoạ câu ${question.number}`}
                                          loading="lazy"
                                          decoding="async"
                                          referrerPolicy="no-referrer"
                                          onClick={() => setZoomedImageUrl(question.imageUrl || null)}
                                          className="max-h-60 sm:max-h-64 w-auto max-w-full rounded-lg object-contain cursor-zoom-in"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setZoomedImageUrl(question.imageUrl || null)}
                                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                        >
                                          <ZoomIn className="w-3 h-3" />
                                          <span>Nhấn vào ảnh để phóng to</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {/* Question Data Table */}
                                  {question.tableData && (
                                    <div className="mb-4">
                                      <QuestionDataTable tableData={question.tableData} />
                                    </div>
                                  )}

                                  {/* Single-Choice Options */}
                                  {qType === 'single' && (
                                    <div
                                      className="space-y-2.5"
                                      role="radiogroup"
                                      aria-label={`Câu ${question.number}`}
                                    >
                                      {OPTION_KEYS.map((optKey) => {
                                        const isSelected = userAnswer === optKey;
                                        const isCorrectOption = question.correctAnswer === optKey;

                                        let rowStyle = isAnswerLocked
                                          ? 'border border-[var(--border-subtle)] app-surface-subtle text-[var(--text-primary)] rounded-xl px-3.5 py-3 sm:py-2.5'
                                          : 'border border-[var(--border-subtle)] app-surface-subtle hover:border-[var(--accent-primary)] text-[var(--text-primary)] rounded-xl px-3.5 py-3 sm:py-2.5';
                                        let circleStyle = 'border-[var(--border-strong)] bg-[var(--bg-surface)]';

                                        if (showAnswerFeedback) {
                                          if (isCorrectOption) {
                                            rowStyle =
                                              'bg-emerald-50/90 border border-emerald-300 rounded-xl px-3.5 py-3 sm:py-2.5 text-emerald-950 font-semibold';
                                            circleStyle = 'border-emerald-600 bg-emerald-600';
                                          } else if (isSelected && !isCorrectOption) {
                                            rowStyle =
                                              'bg-rose-50/90 border border-rose-300 rounded-xl px-3.5 py-3 sm:py-2.5 text-rose-950 font-medium';
                                            circleStyle = 'border-rose-600 bg-rose-600';
                                          } else {
                                            rowStyle =
                                              'border border-[var(--border-subtle)] app-surface-recessed rounded-xl px-3.5 py-3 sm:py-2.5 text-[var(--text-muted)]';
                                          }
                                        } else if (isSelected) {
                                          rowStyle =
                                            'bg-blue-50/80 border border-[var(--accent-primary)] rounded-xl px-3.5 py-3 sm:py-2.5 text-[var(--text-primary)] font-semibold';
                                          circleStyle =
                                            'border-[var(--accent-primary)] bg-[var(--accent-primary)]';
                                        }

                                        return (
                                          <label
                                            key={optKey}
                                            className={`relative flex items-start justify-between gap-3 text-[14.5px] sm:text-[15px] min-h-[44px] transition-colors select-none ${
                                              isSubmitted
                                                ? 'cursor-default'
                                                : isAnswerLocked
                                                ? 'cursor-not-allowed'
                                                : 'cursor-pointer'
                                            } ${rowStyle}`}
                                          >
                                            <div className="flex items-start gap-3 min-w-0 flex-1">
                                              <input
                                                type="radio"
                                                name={`question-${question.id}`}
                                                value={optKey}
                                                checked={isSelected}
                                                disabled={isAnswerLocked}
                                                onChange={() =>
                                                  handleSelectSingleOption(question.id, optKey)
                                                }
                                                className="sr-only"
                                              />
                                              <span
                                                className={`w-4 h-4 mt-1 rounded-full border flex items-center justify-center shrink-0 transition-colors ${circleStyle}`}
                                                aria-hidden="true"
                                              >
                                                {(isSelected || (showAnswerFeedback && isCorrectOption)) && (
                                                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                                )}
                                              </span>
                                              <span className="leading-relaxed whitespace-pre-line">
                                                <strong className="font-bold">{optKey}.</strong>{' '}
                                                {question.options[optKey]}
                                              </span>
                                            </div>

                                            {showAnswerFeedback && isCorrectOption && (
                                              <CheckCircle2
                                                className="w-4 h-4 text-emerald-700 shrink-0 mt-1"
                                                aria-hidden="true"
                                              />
                                            )}
                                            {showAnswerFeedback && isSelected && !isCorrectOption && (
                                              <XCircle
                                                className="w-4 h-4 text-rose-600 shrink-0 mt-1"
                                                aria-hidden="true"
                                              />
                                            )}
                                          </label>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {/* True/False Multiple-Statement Options */}
                                  {qType === 'multiple' && (
                                    <div
                                      className="space-y-2.5"
                                      role="group"
                                      aria-label={`Câu ${question.number} (Chọn Đúng hoặc Sai cho từng ý)`}
                                    >
                                      <div className="text-xs text-[var(--text-muted)] mb-1 flex items-center justify-between">
                                        <span>
                                          Chọn <strong>Đúng</strong> hoặc <strong>Sai</strong> cho từng ý A, B, C, D:
                                        </span>
                                        <span className="text-[11px] font-semibold">Đúng / Sai</span>
                                      </div>

                                      {OPTION_KEYS.map((optKey) => {
                                        const targetTrueKeys = getQuestionTrueKeys(question);
                                        const isTrueStatement = targetTrueKeys.includes(optKey);

                                        let userChoice: boolean | undefined;
                                        if (isTrueFalseAnswerMap(userAnswer)) {
                                          userChoice = userAnswer[optKey];
                                        } else if (Array.isArray(userAnswer)) {
                                          userChoice = userAnswer.includes(optKey);
                                        }

                                        const isStatementCorrect =
                                          typeof userChoice === 'boolean' &&
                                          userChoice === isTrueStatement;

                                        let rowStyle =
                                          'p-3 sm:px-3.5 sm:py-2.5 text-[var(--text-primary)] border border-[var(--border-subtle)] app-surface-subtle rounded-xl';

                                        if (showAnswerFeedback) {
                                          if (isStatementCorrect) {
                                            rowStyle =
                                              'bg-emerald-50/80 border border-emerald-300 rounded-xl p-3 sm:px-3.5 sm:py-2.5 text-emerald-950';
                                          } else {
                                            rowStyle =
                                              'bg-rose-50/80 border border-rose-300 rounded-xl p-3 sm:px-3.5 sm:py-2.5 text-rose-950';
                                          }
                                        } else if (typeof userChoice === 'boolean') {
                                          rowStyle =
                                            'bg-blue-50/50 border border-[var(--accent-border)] rounded-xl p-3 sm:px-3.5 sm:py-2.5 text-[var(--text-primary)]';
                                        }

                                        let trueBtnStyle =
                                          'app-btn-secondary hover:border-[var(--accent-primary)] hover:text-[var(--accent-text)]';
                                        if (showAnswerFeedback) {
                                          if (isTrueStatement) {
                                            trueBtnStyle =
                                              'bg-emerald-600 border border-emerald-600 text-white font-bold';
                                          } else if (userChoice === true) {
                                            trueBtnStyle =
                                              'bg-rose-600 border border-rose-600 text-white font-bold';
                                          } else {
                                            trueBtnStyle =
                                              'app-surface border border-[var(--border-subtle)] text-[var(--text-muted)] opacity-70';
                                          }
                                        } else if (userChoice === true) {
                                          trueBtnStyle =
                                            'bg-[var(--accent-primary)] border border-[var(--accent-primary)] text-white font-bold';
                                        }

                                        let falseBtnStyle =
                                          'app-btn-secondary hover:border-rose-400 hover:text-rose-700';
                                        if (showAnswerFeedback) {
                                          if (!isTrueStatement) {
                                            falseBtnStyle =
                                              'bg-emerald-600 border border-emerald-600 text-white font-bold';
                                          } else if (userChoice === false) {
                                            falseBtnStyle =
                                              'bg-rose-600 border border-rose-600 text-white font-bold';
                                          } else {
                                            falseBtnStyle =
                                              'app-surface border border-[var(--border-subtle)] text-[var(--text-muted)] opacity-70';
                                          }
                                        } else if (userChoice === false) {
                                          falseBtnStyle =
                                            'bg-rose-600 border border-rose-600 text-white font-bold';
                                        }

                                        return (
                                          <div
                                            key={optKey}
                                            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-[14.5px] sm:text-[15px] transition-colors ${rowStyle}`}
                                          >
                                            <div className="flex items-start gap-2.5 flex-1">
                                              <span className="font-bold text-[var(--text-secondary)] shrink-0">
                                                {optKey}.
                                              </span>
                                              <span className="leading-relaxed whitespace-pre-line">
                                                {question.options[optKey]}
                                              </span>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                                              <button
                                                type="button"
                                                disabled={isAnswerLocked}
                                                aria-label={`Chọn Đúng cho ý ${optKey} câu ${question.number}`}
                                                aria-pressed={userChoice === true}
                                                onClick={() =>
                                                  handleSelectTrueFalseOption(
                                                    question.id,
                                                    optKey,
                                                    true
                                                  )
                                                }
                                                className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-4 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-bold transition-colors ${
                                                  isSubmitted
                                                    ? 'cursor-default'
                                                    : isAnswerLocked
                                                    ? 'cursor-not-allowed'
                                                    : 'cursor-pointer'
                                                } ${trueBtnStyle}`}
                                              >
                                                Đúng
                                              </button>

                                              <button
                                                type="button"
                                                disabled={isAnswerLocked}
                                                aria-label={`Chọn Sai cho ý ${optKey} câu ${question.number}`}
                                                aria-pressed={userChoice === false}
                                                onClick={() =>
                                                  handleSelectTrueFalseOption(
                                                    question.id,
                                                    optKey,
                                                    false
                                                  )
                                                }
                                                className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-4 sm:px-3 py-1.5 sm:py-1 rounded-lg text-xs font-bold transition-colors ${
                                                  isSubmitted
                                                    ? 'cursor-default'
                                                    : isAnswerLocked
                                                    ? 'cursor-not-allowed'
                                                    : 'cursor-pointer'
                                                } ${falseBtnStyle}`}
                                              >
                                                Sai
                                              </button>

                                              {showAnswerFeedback && (
                                                <span
                                                  className={`inline-flex items-center gap-1 text-[11px] font-bold min-w-[64px] justify-end ${
                                                    isStatementCorrect
                                                      ? 'text-emerald-700'
                                                      : 'text-rose-600'
                                                  }`}
                                                >
                                                  {isStatementCorrect ? (
                                                    <>
                                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                                      <span>Đúng</span>
                                                    </>
                                                  ) : (
                                                    <span>Đ/A: {isTrueStatement ? 'Đúng' : 'Sai'}</span>
                                                  )}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}

                                      {!isSubmitted && (
                                        <div className="pt-1.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                                          <button
                                            type="button"
                                            aria-label={`Xác nhận câu ${question.number}`}
                                            disabled={!hasAnswered || isConfirmed || isAnswerLocked}
                                            onClick={() => handleConfirmQuestion(question)}
                                            className={`w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-colors ${
                                              isAnswerLocked
                                                ? 'app-surface-recessed text-[var(--text-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                                                : isConfirmed
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                                : hasAnswered
                                                ? 'app-btn-primary cursor-pointer'
                                                : 'app-surface-recessed text-[var(--text-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                                            }`}
                                          >
                                            {isAnswerLocked ? (
                                              <Lock className="w-3.5 h-3.5" />
                                            ) : (
                                              <Check className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              {isAnswerLocked
                                                ? 'Đã xác nhận & khóa đáp án'
                                                : isConfirmed
                                                ? 'Đã xác nhận câu trả lời'
                                                : 'Xác nhận'}
                                            </span>
                                          </button>

                                          {!isConfirmed && !isAnswerLocked && (
                                            <span className="text-[11px] text-[var(--text-muted)]">
                                              {hasAnswered
                                                ? 'Nhấn "Xác nhận" sau khi đã chọn xong Đúng/Sai cho các ý'
                                                : 'Chọn Đúng hoặc Sai cho từng ý rồi nhấn "Xác nhận"'}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Short Answer Input */}
                                  {qType === 'short' && (
                                    <div className="mt-2 max-w-lg space-y-2">
                                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                        <input
                                          type="text"
                                          aria-label={`Điền đáp án câu ${question.number}`}
                                          disabled={isAnswerLocked}
                                          readOnly={isAnswerLocked}
                                          value={typeof userAnswer === 'string' ? userAnswer : ''}
                                          onChange={(e) =>
                                            handleChangeShortAnswer(question.id, e.target.value)
                                          }
                                          onKeyDown={(e) => {
                                            if (
                                              e.key === 'Enter' &&
                                              hasAnswered &&
                                              !isConfirmed &&
                                              !isAnswerLocked
                                            ) {
                                              e.preventDefault();
                                              handleConfirmQuestion(question);
                                            }
                                          }}
                                          placeholder="Nhập câu trả lời ngắn / từ cần điền..."
                                          className={`flex-1 min-h-[42px] rounded-xl border px-3.5 py-2 text-sm focus:outline-none ${
                                            isAnswerLocked && !isSubmitted ? 'cursor-not-allowed ' : ''
                                          }${
                                            showAnswerFeedback
                                              ? isCorrect
                                                ? 'border-emerald-400 bg-emerald-50/70 text-emerald-900 font-semibold'
                                                : 'border-rose-300 bg-rose-50/60 text-rose-900'
                                              : 'app-input'
                                          }`}
                                        />

                                        {!isSubmitted && (
                                          <button
                                            type="button"
                                            aria-label={`Xác nhận câu ${question.number}`}
                                            disabled={!hasAnswered || isConfirmed || isAnswerLocked}
                                            onClick={() => handleConfirmQuestion(question)}
                                            className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors ${
                                              isAnswerLocked
                                                ? 'app-surface-recessed text-[var(--text-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                                                : isConfirmed
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                                : hasAnswered
                                                ? 'app-btn-primary cursor-pointer'
                                                : 'app-surface-recessed text-[var(--text-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                                            }`}
                                          >
                                            {isAnswerLocked ? (
                                              <Lock className="w-3.5 h-3.5" />
                                            ) : (
                                              <Check className="w-3.5 h-3.5" />
                                            )}
                                            <span>
                                              {isAnswerLocked
                                                ? 'Đã khóa'
                                                : isConfirmed
                                                ? 'Đã xác nhận'
                                                : 'Xác nhận'}
                                            </span>
                                          </button>
                                        )}
                                      </div>

                                      {!isSubmitted && !isConfirmed && !isAnswerLocked && hasAnswered && (
                                        <div className="text-[11px] text-[var(--text-muted)]">
                                          Nhấn nút <strong>Xác nhận</strong> (hoặc phím <strong>Enter</strong>) để chốt câu trả lời
                                        </div>
                                      )}

                                      {showAnswerFeedback && (
                                        <div className="text-xs text-[var(--text-secondary)]">
                                          Đáp án chuẩn:{' '}
                                          <strong className="text-emerald-700">
                                            {question.shortAnswer}
                                          </strong>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {showAnswerFeedback && question.explanation && (
                                    <div className="mt-3.5 bg-blue-50/60 border border-blue-200/70 rounded-xl px-4 py-3 text-xs text-[var(--text-secondary)] leading-relaxed flex items-start gap-2 max-w-[74ch]">
                                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5" />
                                      <div>
                                        <strong className="text-[var(--text-primary)]">
                                          Giải thích:{' '}
                                        </strong>
                                        {question.explanation}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })
                )}
              </div>
            </div>
          </div>

          {/* Right Sidebar: Independent Scrollable Question Palette & Controls on PC */}
          <aside className="w-full lg:w-[340px] shrink-0 lg:h-full lg:flex lg:flex-col lg:min-h-0">
            <div className="app-card rounded-2xl overflow-hidden lg:max-h-full lg:flex lg:flex-col">
              <div className="app-surface-subtle border-b border-[var(--border-subtle)] px-5 py-3.5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center">
                    <LayoutGrid className="w-4 h-4" />
                  </span>
                  <span className="text-sm font-extrabold text-[var(--text-primary)]">
                    Bảng Câu Hỏi
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {isStarted && !isSubmitted && (
                    <span
                      className={`px-2.5 py-1 rounded-lg border font-mono-num text-xs font-extrabold ${timerToneClass}`}
                    >
                      {formatTimer(remainingSeconds)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                    aria-label={sidebarCollapsed ? 'Mở rộng bảng câu hỏi' : 'Thu gọn bảng câu hỏi'}
                    className="app-btn-secondary w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer"
                  >
                    {sidebarCollapsed ? <Plus className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {!sidebarCollapsed && (
                <div className="relative p-5 space-y-4 lg:overflow-y-auto lg:flex-1 lg:min-h-0 custom-scroll">
                  {/* Live Progress Meter */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-muted)]">
                        Tiến độ hoàn thành
                      </span>
                      <span className="font-mono-num font-bold text-[var(--text-primary)]">
                        {answeredCount}/{exam.questions.length} ({progressPercent}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full app-surface-recessed overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-300"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Practice & Shuffle Controls */}
                  <div className="space-y-2.5">
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">
                          Hiển thị kết quả ngay sau khi trả lời
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Chấm, hiện giải &amp; khóa đáp án đã chọn
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={instantFeedback}
                        aria-label="Hiển thị kết quả ngay sau khi trả lời"
                        onClick={handleToggleInstantFeedback}
                        className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                          instantFeedback ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                            instantFeedback ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {!isSubmitted && (
                      <div className="app-surface-subtle rounded-xl border border-[var(--border-subtle)] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-secondary)]">
                            Xáo trộn câu hỏi
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={shuffleQuestions}
                            aria-label="Xáo trộn câu hỏi"
                            onClick={() =>
                              requestShuffle(!shuffleQuestions, shuffleOptions)
                            }
                            className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                              shuffleQuestions ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                                shuffleQuestions ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-secondary)]">
                            Xáo trộn đáp án (A, B, C, D)
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={shuffleOptions}
                            aria-label="Xáo trộn đáp án"
                            onClick={() =>
                              requestShuffle(shuffleQuestions, !shuffleOptions)
                            }
                            className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                              shuffleOptions ? 'bg-[var(--accent-primary)]' : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white shadow-2xs transition-transform ${
                                shuffleOptions ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => requestShuffle(true, true)}
                          className="app-btn-secondary w-full py-1.5 px-3 rounded-lg text-xs font-bold text-[var(--accent-text)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" />
                          <span>Đảo câu hỏi &amp; đáp án ngay</span>
                        </button>
                        <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                          Câu hỏi được đảo riêng trong từng phần, không trộn lẫn giữa các phần.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 5-Column Question Number Grid */}
                  {renderPaletteNumbers()}

                  {/* Quick Navigation Row */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <button
                      type="button"
                      disabled
                      className="app-surface-recessed px-3 py-1.5 rounded-lg text-[var(--text-muted)] font-semibold cursor-not-allowed opacity-70"
                    >
                      Quay lại
                    </button>
                    <span className="font-mono-num text-[var(--text-muted)] font-semibold">
                      Trang 1/1
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextUnanswered = activeQuestions.find(
                          (q) => !isQuestionAnswered(q, answers[q.id])
                        );
                        if (nextUnanswered) {
                          scrollToQuestion(nextUnanswered.number);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent-tint)] border border-[var(--accent-border)] text-[var(--accent-text)] font-bold transition-colors cursor-pointer"
                    >
                      Tiếp theo
                    </button>
                  </div>

                  {/* Primary Action Button */}
                  {!isStarted && !isSubmitted && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleStartExam}
                        className="app-btn-primary w-full py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-wide cursor-pointer"
                      >
                        Bắt đầu làm bài
                      </button>
                      {answeredCount > 0 && (
                        <button
                          type="button"
                          onClick={handleSubmitExam}
                          className="app-btn-secondary w-full py-2.5 px-4 rounded-xl font-bold text-xs cursor-pointer"
                        >
                          Nộp bài &amp; Xem điểm ({answeredCount}/{exam.questions.length})
                        </button>
                      )}
                    </div>
                  )}

                  {isStarted && !isSubmitted && (
                    <button
                      type="button"
                      onClick={handleSubmitExam}
                      className="app-btn-primary w-full py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-wide cursor-pointer"
                    >
                      Nộp bài &amp; Xem kết quả ngay
                    </button>
                  )}

                  {isSubmitted && (
                    <button
                      type="button"
                      onClick={handleRetakeExam}
                      className="app-btn-primary w-full py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-wide cursor-pointer"
                    >
                      Làm lại bài thi
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Fixed Mobile Bottom Action Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 app-header border-t border-b-0 border-[var(--border-subtle)] px-3 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobilePaletteOpen(true)}
          aria-label="Mở bảng câu hỏi"
          className="app-btn-secondary min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <LayoutGrid className="w-4 h-4 text-[var(--accent-text)]" />
          <span className="font-mono-num">
            Câu hỏi ({answeredCount}/{exam.questions.length})
          </span>
        </button>

        {!isSubmitted ? (
          <>
            <button
              type="button"
              onClick={() => {
                const nextUnanswered = activeQuestions.find(
                  (q) => !isQuestionAnswered(q, answers[q.id])
                );
                if (nextUnanswered) {
                  scrollToQuestion(nextUnanswered.number);
                }
              }}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-tint)] text-[var(--accent-text)] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Câu tiếp</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleSubmitExam}
              className="app-btn-primary flex-1 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wide cursor-pointer whitespace-nowrap"
            >
              NỘP BÀI
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={handleRetakeExam}
            className="app-btn-primary flex-1 min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Làm lại đề này</span>
          </button>
        )}
      </div>
    </div>
  );
};
