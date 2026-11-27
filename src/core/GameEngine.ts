import { createQuestion, type Question } from './QuestionGenerator.js';
import type { PlayStyle } from './PlayStyle.js';
import type { Lang } from '../i18n';

export const duration = 60_000;
export const maxErrors = 3;

export class GameEngine {
  score = 0;
  combo = 0;
  correct = 0;
  errors = 0;
  question: Question;
  ended: 'time' | 'errors' | null = null;
  sequenceProgress = 0;
  private questionIndex = 0;
  private deadline: number;
  private questionStartedAt: number;

  constructor(private readonly startedAt: number, private readonly random = Math.random,
    private readonly challenge = false, private readonly style: PlayStyle = 'hybrid',
    private readonly lang: Lang = 'ko') {
    this.deadline = startedAt + duration;
    this.questionStartedAt = startedAt;
    this.question = createQuestion(0, random, style, lang);
  }

  remaining(now: number) {
    return Math.max(0, this.deadline - now);
  }

  tick(now: number) {
    if (!this.ended && this.remaining(now) === 0) this.ended = 'time';
  }

  questionElapsed(now: number) {
    return Math.max(0, now - this.questionStartedAt);
  }

  answer(index: number, now: number) {
    this.tick(now);
    const question = this.question;
    if (this.ended || !Number.isInteger(index) || !question.choices[index]) {
      return null;
    }

    const correct = question.rule === 'sequence'
      ? index === question.answers[this.sequenceProgress]
      : question.answers.includes(index);
    if (correct && question.rule === 'sequence') {
      this.sequenceProgress++;
      if (this.sequenceProgress < question.answers.length) return 'partial';
    }

    return this.finishQuestion(correct, now);
  }

  private finishQuestion(correct: boolean, now: number) {
    this.sequenceProgress = 0;
    if (correct) {
      this.correct++;
      this.combo++;
      this.score += this.combo >= 30 ? 300 : this.combo >= 20 ? 200 :
        this.combo >= 10 ? 150 : this.combo >= 5 ? 120 : 100;
    } else {
      this.errors++;
      this.combo = 0;
      this.deadline -= 5_000;
      if (this.errors === maxErrors) this.ended = 'errors';
    }
    this.tick(now);
    if (!this.ended) {
      this.questionIndex++;
      // Fixed bands of five questions keep a challenge independent of response time.
      const difficultyTime = this.challenge ? this.questionIndex * 3_000 : now - this.startedAt;
      this.question = createQuestion(difficultyTime, this.random, this.style, this.lang);
      this.questionStartedAt = now;
    }
    return correct;
  }
}
