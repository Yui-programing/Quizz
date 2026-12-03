export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface QuizOption {
  key: OptionKey;
  text: string;
}

export interface QuizQuestion {
  id: number;
  stem: string;
  options: QuizOption[];
  correctAnswer: OptionKey;
  originalCorrectKey?: OptionKey;
  explanation?: string;
  imageUrl?: string;
}
