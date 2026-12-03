import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FormattedText } from './components/FormattedText';
import type { OptionKey, QuizQuestion } from './types/quiz';
import { parseQuizPdf } from './utils/pdfParser';
import {
  loadQuizProgress,
  saveQuizProgress,
  type SessionState,
} from './utils/quizStorage';

type Screen = 'loading' | 'upload' | 'quiz' | 'result';

interface WrongRecord {
  question: QuizQuestion;
  chosen: OptionKey;
}

const DEFAULT_PDF_URL = '/de-006.pdf';
const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

const KEY_TO_OPTION: Record<string, OptionKey> = {
  '1': 'A',
  a: 'A',
  A: 'A',
  '2': 'B',
  b: 'B',
  B: 'B',
  '3': 'C',
  c: 'C',
  C: 'C',
  '4': 'D',
  d: 'D',
  D: 'D',
};

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function prepareShuffledSession(source: readonly QuizQuestion[]): QuizQuestion[] {
  return shuffleArray(source).map((q) => {
    const originalCorrectKey = q.originalCorrectKey ?? q.correctAnswer;
    const taggedOptions = q.options.map((opt) => ({
      text: opt.text,
      isCorrect: opt.key === q.correctAnswer,
    }));
    const shuffledOptions = shuffleArray(taggedOptions);

    let newCorrect: OptionKey = 'A';
    const reassignedOptions = shuffledOptions.map((item, idx) => {
      const key = OPTION_KEYS[idx];
      if (item.isCorrect) {
        newCorrect = key;
      }
      return { key, text: item.text };
    });

    return {
      ...q,
      options: reassignedOptions,
      correctAnswer: newCorrect,
      originalCorrectKey,
    };
  });
}

function createSession(source: readonly QuizQuestion[]): SessionState {
  return {
    questions: prepareShuffledSession(source),
    currentIndex: 0,
    answers: {},
    completed: false,
  };
}

function splitIntoThreeParts(source: readonly QuizQuestion[]): QuizQuestion[][] {
  const total = source.length;
  if (total === 0) return [];
  const slices: QuizQuestion[][] = [];
  for (let i = 0; i < 3; i++) {
    const start = Math.floor((i * total) / 3);
    const end = Math.floor(((i + 1) * total) / 3);
    const chunk = source.slice(start, end);
    if (chunk.length > 0) {
      slices.push(chunk);
    }
  }
  return slices;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [fileName, setFileName] = useState<string>('Mã đề 006 (VOAI 2025)');
  const [allQuestions, setAllQuestions] = useState<QuizQuestion[]>([]);
  const [activePartIndex, setActivePartIndex] = useState<number>(0);
  const [partSessions, setPartSessions] = useState<Record<number, SessionState>>(
    {}
  );
  const [retrySession, setRetrySession] = useState<SessionState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parts = useMemo(
    () => splitIntoThreeParts(allQuestions),
    [allQuestions]
  );

  const isRetryWrongMode = retrySession !== null;
  const activeSession = retrySession ?? partSessions[activePartIndex];
  const questions = activeSession?.questions ?? [];
  const currentIndex = activeSession
    ? Math.min(activeSession.currentIndex, Math.max(0, questions.length - 1))
    : 0;
  const answers = activeSession?.answers ?? {};

  const initializeFromParsedPdf = useCallback(
    (parsed: QuizQuestion[], label: string) => {
      if (parsed.length === 0) {
        setErrorMsg(
          'Không tìm thấy câu hỏi nào trong file PDF. Vui lòng kiểm tra định dạng đề (Câu 1., A., B., C., D.).'
        );
        setScreen('upload');
        return;
      }
      const computedParts = splitIntoThreeParts(parsed);
      const initialSessions: Record<number, SessionState> = {};
      computedParts.forEach((part, idx) => {
        initialSessions[idx] = createSession(part);
      });

      setAllQuestions(parsed);
      setFileName(label);
      setActivePartIndex(0);
      setPartSessions(initialSessions);
      setRetrySession(null);
      setErrorMsg(null);
      setScreen('quiz');
      window.scrollTo({ top: 0 });
    },
    []
  );

  const loadDefaultPdf = useCallback(async () => {
    setScreen('loading');
    setErrorMsg(null);
    try {
      const res = await fetch(DEFAULT_PDF_URL);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const buffer = await res.arrayBuffer();
      const parsed = await parseQuizPdf(buffer);
      initializeFromParsedPdf(parsed, 'Mã đề 006 (VOAI 2025)');
    } catch (err) {
      setErrorMsg(
        `Không thể tải đề mặc định (${err instanceof Error ? err.message : 'Lỗi không xác định'}). Hãy tải lên file PDF của bạn.`
      );
      setScreen('upload');
    }
  }, [initializeFromParsedPdf]);

  // Khôi phục tiến trình đã lưu khi mở/reload lại trang; chỉ nạp PDF mặc định khi chưa có dữ liệu lưu
  useEffect(() => {
    const saved = loadQuizProgress();
    if (saved) {
      const computedParts = splitIntoThreeParts(saved.allQuestions);
      const safePartIndex =
        saved.activePartIndex >= 0 && saved.activePartIndex < computedParts.length
          ? saved.activePartIndex
          : 0;
      const restoredSessions: Record<number, SessionState> = {
        ...saved.partSessions,
      };
      if (!restoredSessions[safePartIndex] && computedParts[safePartIndex]) {
        restoredSessions[safePartIndex] = createSession(
          computedParts[safePartIndex]
        );
      }

      const active = saved.retrySession ?? restoredSessions[safePartIndex];
      setFileName(saved.fileName);
      setAllQuestions(saved.allQuestions);
      setActivePartIndex(safePartIndex);
      setPartSessions(restoredSessions);
      setRetrySession(saved.retrySession);
      setErrorMsg(null);
      setScreen(active?.completed ? 'result' : 'quiz');
      return;
    }

    void loadDefaultPdf();
  }, [loadDefaultPdf]);

  // Tự động lưu toàn bộ tiến trình vào localStorage mỗi khi trạng thái thay đổi
  useEffect(() => {
    if (allQuestions.length === 0 || Object.keys(partSessions).length === 0) {
      return;
    }
    saveQuizProgress({
      version: 1,
      fileName,
      allQuestions,
      activePartIndex,
      partSessions,
      retrySession,
    });
  }, [fileName, allQuestions, activePartIndex, partSessions, retrySession]);

  // Theo dõi trạng thái mạng (Online / Offline)
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handlePdfFile = async (file: File) => {
    setScreen('loading');
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseQuizPdf(buffer);
      initializeFromParsedPdf(parsed, file.name);
    } catch (err) {
      setErrorMsg(
        `Lỗi đọc file PDF: ${err instanceof Error ? err.message : 'Vui lòng thử file khác.'}`
      );
      setScreen('upload');
    }
  };

  const updateActiveSession = useCallback(
    (updater: (prev: SessionState) => SessionState) => {
      if (retrySession !== null) {
        setRetrySession((prev) => (prev ? updater(prev) : prev));
      } else {
        setPartSessions((prev) => {
          const cur = prev[activePartIndex];
          if (!cur) return prev;
          return { ...prev, [activePartIndex]: updater(cur) };
        });
      }
    },
    [activePartIndex, retrySession]
  );

  const handleSelectPart = (partIdx: number) => {
    const targetPart = parts[partIdx];
    if (!targetPart) return;
    setRetrySession(null);
    setActivePartIndex(partIdx);

    const existing = partSessions[partIdx];
    if (existing) {
      setScreen(existing.completed ? 'result' : 'quiz');
    } else {
      const nextSession = createSession(targetPart);
      setPartSessions((prev) => ({ ...prev, [partIdx]: nextSession }));
      setScreen('quiz');
    }
    window.scrollTo({ top: 0 });
  };

  const handleRestartCurrentPart = () => {
    const targetPart = parts[activePartIndex] ?? allQuestions;
    if (targetPart.length === 0) return;
    const fresh = createSession(targetPart);
    setRetrySession(null);
    setPartSessions((prev) => ({ ...prev, [activePartIndex]: fresh }));
    setScreen('quiz');
    window.scrollTo({ top: 0 });
  };

  const currentQuestion = questions[currentIndex];
  const selectedAnswer = currentQuestion
    ? answers[currentQuestion.id]
    : undefined;
  const isAnswered = selectedAnswer !== undefined;

  const isShortOptions = useMemo(() => {
    if (!currentQuestion) return false;
    return currentQuestion.options.every(
      (o) => !o.text.includes('```') && o.text.length <= 32
    );
  }, [currentQuestion]);

  const handleSelectOption = useCallback(
    (key: OptionKey) => {
      if (!currentQuestion) return;
      updateActiveSession((prev) => {
        if (prev.answers[currentQuestion.id] !== undefined) {
          return prev;
        }
        return {
          ...prev,
          answers: { ...prev.answers, [currentQuestion.id]: key },
        };
      });
    },
    [currentQuestion, updateActiveSession]
  );

  const handleNext = useCallback(() => {
    if (!currentQuestion || answers[currentQuestion.id] === undefined) {
      return;
    }
    if (currentIndex + 1 < questions.length) {
      updateActiveSession((prev) => ({
        ...prev,
        currentIndex: prev.currentIndex + 1,
      }));
      window.scrollTo({ top: 0 });
    } else {
      updateActiveSession((prev) => ({
        ...prev,
        completed: true,
      }));
      setScreen('result');
      window.scrollTo({ top: 0 });
    }
  }, [
    answers,
    currentIndex,
    currentQuestion,
    questions.length,
    updateActiveSession,
  ]);

  // Phím tắt bàn phím: 1-4 / A-D để chọn đáp án; Enter / → để qua câu tiếp theo
  useEffect(() => {
    if (screen !== 'quiz' || !currentQuestion) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (!isAnswered) {
        const mapped = KEY_TO_OPTION[e.key];
        if (
          mapped &&
          currentQuestion.options.some((opt) => opt.key === mapped)
        ) {
          e.preventDefault();
          handleSelectOption(mapped);
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, currentQuestion, isAnswered, handleSelectOption, handleNext]);

  const { correctCount, wrongRecords } = useMemo(() => {
    let correct = 0;
    const wrong: WrongRecord[] = [];
    for (const q of questions) {
      const chosen = answers[q.id];
      if (chosen === q.correctAnswer) {
        correct++;
      } else if (chosen !== undefined) {
        wrong.push({ question: q, chosen });
      }
    }
    return { correctCount: correct, wrongRecords: wrong };
  }, [answers, questions]);

  const handleRetryWrong = () => {
    if (wrongRecords.length === 0) return;
    const wrongQuestions = wrongRecords.map((w) => w.question);
    setRetrySession(createSession(wrongQuestions));
    setScreen('quiz');
    window.scrollTo({ top: 0 });
  };

  const triggerNewFileUpload = () => {
    setErrorMsg(null);
    setScreen('upload');
  };

  const returnToSavedSession = () => {
    if (!activeSession) return;
    setErrorMsg(null);
    setScreen(activeSession.completed ? 'result' : 'quiz');
  };

  const activePartLabel = isRetryWrongMode
    ? `Làm lại câu sai (Phần ${activePartIndex + 1})`
    : parts.length > 1
      ? `Phần ${activePartIndex + 1} / ${parts.length}`
      : fileName;

  return (
    <div className="min-h-dvh bg-[#E9EEF4] text-[#253346] px-3 py-3 pb-24 sm:px-4 sm:py-8 sm:pb-8">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handlePdfFile(file);
          }
          e.target.value = '';
        }}
      />

      {!isOnline && (
        <div className="mx-auto mb-3 max-w-4xl rounded-lg border border-[#D4B46A] bg-[#F7EED6] px-3.5 py-2 text-center text-xs sm:text-sm font-medium text-[#6B5016]">
          Đang mất kết nối mạng — tiến trình làm bài vẫn được lưu tự động trên thiết bị.
        </div>
      )}

      <main className="mx-auto max-w-4xl">
        {/* Màn hình Loading */}
        {screen === 'loading' && (
          <div className="rounded-xl border border-[#D8E0EA] bg-[#F4F6F9] p-6 sm:p-8 text-center shadow-sm">
            <p className="text-base font-medium text-[#253346]">
              Đang phân tích file PDF...
            </p>
            <p className="mt-1 text-sm text-[#5A6A80]">
              Đang trích xuất câu hỏi và bảng đáp án hoàn toàn trên trình duyệt.
            </p>
          </div>
        )}

        {/* Màn hình Tải file mới */}
        {screen === 'upload' && (
          <div className="rounded-xl border border-[#D8E0EA] bg-[#F4F6F9] p-5 sm:p-8 shadow-sm">
            <h1 className="text-lg sm:text-xl font-semibold text-[#253346]">
              Tải file đề trắc nghiệm (.pdf)
            </h1>
            <p className="mt-1.5 text-sm text-[#5A6A80]">
              File được xử lý hoàn toàn tại trình duyệt (client-side), không gửi
              dữ liệu lên máy chủ.
            </p>

            {errorMsg && (
              <div className="mt-4 rounded-lg border border-[#D9534F]/40 bg-[#F9E1DF] px-4 py-3 text-sm text-[#6E1F1D]">
                {errorMsg}
              </div>
            )}

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file && file.type === 'application/pdf') {
                  void handlePdfFile(file);
                } else {
                  setErrorMsg('Vui lòng chọn đúng định dạng file .pdf.');
                }
              }}
              className="mt-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#C5D1DF] bg-[#EDF1F6] px-4 py-10 sm:px-6 sm:py-12 text-center"
            >
              <p className="text-sm sm:text-base font-medium text-[#253346]">
                Chọn hoặc kéo thả file PDF vào đây
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 min-h-11 cursor-pointer rounded-lg bg-[#3B6FD8] px-5 py-2.5 text-sm font-medium text-[#F8FAFC] touch-manipulation active:scale-[0.99] sm:hover:bg-[#315FC0]"
              >
                Chọn file PDF từ máy
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              {allQuestions.length > 0 && activeSession ? (
                <button
                  type="button"
                  onClick={returnToSavedSession}
                  className="cursor-pointer py-1 text-sm font-medium text-[#3B6FD8] touch-manipulation hover:underline"
                >
                  ← Quay lại bài đang làm
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => void loadDefaultPdf()}
                className="cursor-pointer py-1 text-sm font-medium text-[#3B6FD8] touch-manipulation hover:underline"
              >
                Mở lại đề mặc định (Mã đề 006)
              </button>
            </div>
          </div>
        )}

        {/* Màn hình 2: Làm bài trắc nghiệm (Quiz Screen) */}
        {screen === 'quiz' && currentQuestion && (
          <div>
            {/* Thanh chọn 3 phần */}
            {parts.length > 1 && (
              <div className="mb-3.5 grid grid-cols-3 gap-1.5 rounded-xl bg-[#DCE4EE] p-1">
                {parts.map((part, idx) => {
                  const isActive = !isRetryWrongMode && idx === activePartIndex;
                  const partSession = partSessions[idx];
                  const answeredCount = partSession
                    ? Object.keys(partSession.answers).length
                    : 0;
                  const countText =
                    answeredCount > 0
                      ? `${answeredCount}/${part.length}`
                      : `${part.length}`;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectPart(idx)}
                      className={`min-h-10 cursor-pointer rounded-lg px-2 py-2 text-xs sm:text-sm font-medium touch-manipulation transition-colors ${
                        isActive
                          ? 'bg-[#3B6FD8] text-[#F8FAFC] shadow-xs'
                          : 'text-[#334155] sm:hover:bg-[#EDF1F6]'
                      }`}
                    >
                      Phần {idx + 1} ({countText})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Thanh tiến trình & Chỉ số câu */}
            <div className="mb-4 sm:mb-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-sm sm:text-base font-semibold text-[#253346]">
                    Câu {currentIndex + 1} / {questions.length}
                  </span>
                  <span className="text-xs text-[#5A6A80]">
                    {activePartLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleRestartCurrentPart}
                    className="cursor-pointer py-1 text-xs font-medium text-[#3B6FD8] touch-manipulation hover:underline"
                  >
                    Trộn / Làm lại
                  </button>
                  <button
                    type="button"
                    onClick={triggerNewFileUpload}
                    className="cursor-pointer py-1 text-xs font-medium text-[#3B6FD8] touch-manipulation hover:underline"
                  >
                    Tải file mới
                  </button>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#D5DEE9]">
                <div
                  className="h-full bg-[#3B6FD8]"
                  style={{
                    width: `${((currentIndex + 1) / questions.length) * 100}%`,
                  }}
                />
              </div>
            </div>

            {/* Khung câu hỏi */}
            <div className="rounded-xl border border-[#D8E0EA] bg-[#F4F6F9] p-4 sm:p-8 shadow-sm">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-[#3B6FD8]">
                <span>Câu {currentQuestion.id}</span>
                <span className="hidden sm:inline font-normal normal-case text-[#5A6A80]">
                  {fileName}
                </span>
              </div>

              <FormattedText
                text={currentQuestion.stem}
                className="text-base sm:text-xl font-medium leading-relaxed text-[#253346]"
              />

              {currentQuestion.imageUrl && (
                <div className="my-4 flex justify-center">
                  <img
                    src={currentQuestion.imageUrl}
                    alt={`Hình minh họa Câu ${currentQuestion.id}`}
                    className="max-h-64 sm:max-h-80 w-auto max-w-full rounded-lg border border-[#D8E0EA] object-contain"
                  />
                </div>
              )}

              {/* 4 nút đáp án xếp 2 cột 2 hàng: A - B / C - D */}
              <div
                className={`mt-5 sm:mt-6 grid gap-2.5 sm:gap-3.5 ${
                  isShortOptions
                    ? 'grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {currentQuestion.options.map((opt) => {
                  const isCorrectOpt = opt.key === currentQuestion.correctAnswer;
                  const isChosenOpt = opt.key === selectedAnswer;

                  let buttonClasses =
                    'border-[#D5DEE8] bg-[#EDF1F6] text-[#253346] sm:hover:border-[#5B8DEF] sm:hover:bg-[#E4ECF7] cursor-pointer';
                  let badgeClasses =
                    'border-[#C6D2E1] bg-[#F4F6F9] text-[#334155]';

                  if (isAnswered) {
                    if (isCorrectOpt) {
                      buttonClasses =
                        'border-2 border-[#2E9E5E] bg-[#DCF2E4] text-[#184D2E] cursor-default';
                      badgeClasses =
                        'border-[#2E9E5E] bg-[#2E9E5E] text-[#F4F6F9]';
                    } else if (isChosenOpt) {
                      buttonClasses =
                        'border-2 border-[#D9534F] bg-[#F9E1DF] text-[#6E1F1D] cursor-default';
                      badgeClasses =
                        'border-[#D9534F] bg-[#D9534F] text-[#F4F6F9]';
                    } else {
                      buttonClasses =
                        'border-[#DCE3EC] bg-[#EEF2F6]/70 text-[#7B8A9E] cursor-default';
                      badgeClasses =
                        'border-[#DCE3EC] bg-[#EEF2F6] text-[#8C9AAE]';
                    }
                  }

                  return (
                    <button
                      key={`${currentQuestion.id}-${opt.key}`}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleSelectOption(opt.key)}
                      className={`flex h-full min-h-12 w-full items-start gap-2.5 sm:gap-3.5 rounded-lg border px-3 py-3 sm:px-4 sm:py-3.5 text-left touch-manipulation active:scale-[0.99] ${buttonClasses}`}
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-sm font-semibold ${badgeClasses}`}
                      >
                        {opt.key}
                      </span>
                      <div className="min-w-0 flex-1 text-sm sm:text-base leading-relaxed">
                        <FormattedText text={opt.text} compact />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Hộp ghi chú giải thích (nếu có trong mục "Các câu cần đọc kỹ") */}
              {isAnswered && currentQuestion.explanation && (
                <div className="mt-5 rounded-lg border border-[#BBD0F2] bg-[#E6EEF9] px-3.5 py-3 sm:px-4 text-sm leading-relaxed text-[#253346]">
                  <span className="font-semibold text-[#2F5EC4]">
                    Ghi chú (Câu cần đọc kỹ):{' '}
                  </span>
                  {currentQuestion.explanation}
                  {currentQuestion.originalCorrectKey &&
                    currentQuestion.originalCorrectKey !==
                      currentQuestion.correctAnswer && (
                      <span className="mt-1 block text-xs text-[#4A638A]">
                        (Đáp án gốc trên đề là {currentQuestion.originalCorrectKey}, sau khi trộn đang ở vị trí {currentQuestion.correctAnswer}.)
                      </span>
                    )}
                </div>
              )}

              {/* Thanh điều hướng: cố định ở đáy trên điện thoại, nằm trong thẻ trên desktop */}
              <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#CFD9E6] bg-[#F4F6F9]/95 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:static sm:mt-6 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:border-t sm:border-[#DCE3EC] sm:bg-transparent sm:px-0 sm:pt-5 sm:pb-0">
                <p className="hidden sm:block text-xs text-[#5A6A80]">
                  Phím tắt: 1–4 hoặc A–D để chọn • Enter hoặc → để tiếp tục
                </p>
                <button
                  type="button"
                  disabled={!isAnswered}
                  onClick={handleNext}
                  className="min-h-11 w-full sm:w-auto cursor-pointer rounded-lg bg-[#3B6FD8] px-5 py-2.5 text-sm font-medium text-[#F8FAFC] touch-manipulation active:scale-[0.99] sm:hover:bg-[#315FC0] disabled:cursor-not-allowed disabled:bg-[#DCE3EC] disabled:text-[#8C9AAE]"
                >
                  {currentIndex + 1 < questions.length
                    ? 'Câu tiếp theo'
                    : 'Xem kết quả'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Màn hình 3: Kết quả (Result Screen) */}
        {screen === 'result' && (
          <div className="space-y-5 sm:space-y-6">
            <div className="rounded-xl border border-[#D8E0EA] bg-[#F4F6F9] p-5 sm:p-8 text-center shadow-sm">
              <p className="text-xs sm:text-sm font-medium text-[#5A6A80]">
                {fileName} • {activePartLabel}
              </p>
              <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#253346]">
                {correctCount} / {questions.length} câu đúng
              </h1>
              <p className="mt-1 text-sm text-[#5A6A80]">
                {wrongRecords.length === 0
                  ? 'Bạn đã trả lời đúng tất cả các câu hỏi.'
                  : `Bạn có ${wrongRecords.length} câu làm sai cần xem lại.`}
              </p>

              <div className="mt-6 grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  disabled={wrongRecords.length === 0}
                  onClick={handleRetryWrong}
                  className="min-h-11 cursor-pointer rounded-lg bg-[#3B6FD8] px-5 py-2.5 text-sm font-medium text-[#F8FAFC] touch-manipulation sm:hover:bg-[#315FC0] disabled:cursor-not-allowed disabled:bg-[#DCE3EC] disabled:text-[#8C9AAE]"
                >
                  Làm lại các câu sai
                </button>
                <button
                  type="button"
                  onClick={handleRestartCurrentPart}
                  className="min-h-11 cursor-pointer rounded-lg border border-[#C6D2E1] bg-[#EDF1F6] px-5 py-2.5 text-sm font-medium text-[#253346] touch-manipulation sm:hover:bg-[#E2E8F0]"
                >
                  Làm lại phần này
                </button>
                {activePartIndex + 1 < parts.length && (
                  <button
                    type="button"
                    onClick={() => handleSelectPart(activePartIndex + 1)}
                    className="min-h-11 cursor-pointer rounded-lg border border-[#BBD0F2] bg-[#E6EEF9] px-5 py-2.5 text-sm font-medium text-[#2F5EC4] touch-manipulation sm:hover:bg-[#D9E6F7]"
                  >
                    Sang Phần {activePartIndex + 2}
                  </button>
                )}
                <button
                  type="button"
                  onClick={triggerNewFileUpload}
                  className="min-h-11 cursor-pointer rounded-lg border border-[#C6D2E1] bg-[#EDF1F6] px-5 py-2.5 text-sm font-medium text-[#253346] touch-manipulation sm:hover:bg-[#E2E8F0]"
                >
                  Tải file mới
                </button>
              </div>
            </div>

            {wrongRecords.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-base font-semibold text-[#253346]">
                  Xem lại các câu đã làm sai ({wrongRecords.length})
                </h2>

                {wrongRecords.map(({ question, chosen }) => {
                  const chosenOpt = question.options.find(
                    (o) => o.key === chosen
                  );
                  const correctOpt = question.options.find(
                    (o) => o.key === question.correctAnswer
                  );

                  return (
                    <div
                      key={question.id}
                      className="rounded-xl border border-[#D8E0EA] bg-[#F4F6F9] p-4 sm:p-6 shadow-sm"
                    >
                      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#3B6FD8]">
                        Câu {question.id}
                      </div>
                      <FormattedText
                        text={question.stem}
                        className="text-sm sm:text-base font-medium leading-relaxed text-[#253346]"
                      />

                      {question.imageUrl && (
                        <div className="my-3 flex justify-center">
                          <img
                            src={question.imageUrl}
                            alt={`Hình minh họa Câu ${question.id}`}
                            className="max-h-64 w-auto max-w-full rounded-lg border border-[#D8E0EA] object-contain"
                          />
                        </div>
                      )}

                      <div className="mt-4 space-y-2 text-sm">
                        <div className="rounded-lg border border-[#D9534F]/40 bg-[#F9E1DF] px-3.5 py-2.5 text-[#253346]">
                          <span className="font-semibold text-[#B93834]">
                            Đáp án bạn chọn ({chosen}):{' '}
                          </span>
                          <FormattedText
                            text={chosenOpt?.text ?? ''}
                            compact
                            className="mt-1"
                          />
                        </div>
                        <div className="rounded-lg border border-[#2E9E5E]/40 bg-[#DCF2E4] px-3.5 py-2.5 text-[#253346]">
                          <span className="font-semibold text-[#217A47]">
                            Đáp án đúng ({question.correctAnswer}):{' '}
                          </span>
                          <FormattedText
                            text={correctOpt?.text ?? ''}
                            compact
                            className="mt-1"
                          />
                        </div>
                      </div>

                      {question.explanation && (
                        <div className="mt-3 rounded-lg border border-[#BBD0F2] bg-[#E6EEF9] px-3.5 py-2.5 text-sm text-[#253346]">
                          <span className="font-semibold text-[#2F5EC4]">
                            Ghi chú:{' '}
                          </span>
                          {question.explanation}
                          {question.originalCorrectKey &&
                            question.originalCorrectKey !==
                              question.correctAnswer && (
                              <span className="mt-1 block text-xs text-[#4A638A]">
                                (Đáp án gốc trên đề là {question.originalCorrectKey}, sau khi trộn đang ở vị trí {question.correctAnswer}.)
                              </span>
                            )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
