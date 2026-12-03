import type { OptionKey, QuizQuestion } from '../types/quiz';

export interface SessionState {
  questions: QuizQuestion[];
  currentIndex: number;
  answers: Record<number, OptionKey>;
  completed: boolean;
}

export interface PersistedQuizState {
  version: 1;
  fileName: string;
  allQuestions: QuizQuestion[];
  activePartIndex: number;
  partSessions: Record<number, SessionState>;
  retrySession: SessionState | null;
}

const STORAGE_KEY = 'qz_quiz_progress_v1';

function stripImageUrls(questions: readonly QuizQuestion[]): QuizQuestion[] {
  return questions.map(({ imageUrl: _unused, ...rest }) => rest);
}

function stripSessionImages(session: SessionState): SessionState {
  return {
    ...session,
    questions: stripImageUrls(session.questions),
  };
}

function rehydrateSessionImages(
  session: SessionState,
  imageMap: Map<number, string>
): SessionState {
  return {
    ...session,
    questions: session.questions.map((q) => {
      const imageUrl = q.imageUrl ?? imageMap.get(q.id);
      return imageUrl ? { ...q, imageUrl } : q;
    }),
  };
}

export function serializeQuizState(state: PersistedQuizState): string {
  const partSessions: Record<number, SessionState> = {};
  for (const [key, session] of Object.entries(state.partSessions)) {
    partSessions[Number(key)] = stripSessionImages(session);
  }

  const compact: PersistedQuizState = {
    ...state,
    partSessions,
    retrySession: state.retrySession
      ? stripSessionImages(state.retrySession)
      : null,
  };

  return JSON.stringify(compact);
}

export function deserializeQuizState(raw: string): PersistedQuizState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedQuizState> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.fileName !== 'string' ||
      !Array.isArray(parsed.allQuestions) ||
      parsed.allQuestions.length === 0 ||
      typeof parsed.activePartIndex !== 'number' ||
      !parsed.partSessions ||
      typeof parsed.partSessions !== 'object'
    ) {
      return null;
    }

    const imageMap = new Map<number, string>();
    for (const q of parsed.allQuestions) {
      if (q.imageUrl) {
        imageMap.set(q.id, q.imageUrl);
      }
    }

    const partSessions: Record<number, SessionState> = {};
    for (const [key, session] of Object.entries(parsed.partSessions)) {
      if (session && Array.isArray(session.questions)) {
        partSessions[Number(key)] = rehydrateSessionImages(session, imageMap);
      }
    }

    const retrySession =
      parsed.retrySession && Array.isArray(parsed.retrySession.questions)
        ? rehydrateSessionImages(parsed.retrySession, imageMap)
        : null;

    return {
      version: 1,
      fileName: parsed.fileName,
      allQuestions: parsed.allQuestions,
      activePartIndex: parsed.activePartIndex,
      partSessions,
      retrySession,
    };
  } catch {
    return null;
  }
}

export function saveQuizProgress(state: PersistedQuizState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeQuizState(state));
  } catch {
    // Bỏ qua lỗi khi trình duyệt tắt localStorage (ẩn danh) hoặc đầy bộ nhớ
  }
}

export function loadQuizProgress(): PersistedQuizState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return deserializeQuizState(raw);
  } catch {
    return null;
  }
}
