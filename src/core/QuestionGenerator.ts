import type { PlayStyle } from './PlayStyle.js';
import type { Lang } from '../i18n';

const colorDefs = [
  { hex: '#ff777e', ko: { name: '빨강', adj: '빨간' }, en: { name: 'RED', adj: 'Red' }, ja: { name: '赤', adj: '赤' } },
  { hex: '#7bb4ff', ko: { name: '파랑', adj: '파란' }, en: { name: 'BLUE', adj: 'Blue' }, ja: { name: '青', adj: '青' } },
  { hex: '#7ce0b0', ko: { name: '초록', adj: '초록' }, en: { name: 'GREEN', adj: 'Green' }, ja: { name: '緑', adj: '緑' } },
  { hex: '#f5d76d', ko: { name: '노랑', adj: '노란' }, en: { name: 'YELLOW', adj: 'Yellow' }, ja: { name: '黄', adj: '黄' } },
];

const basicRules = ['color', 'position'] as const;
const mixedRules = [
  ...basicRules, 'exclude-color', 'relative-position', 'size', 'number', 'parity',
  'color-pair', 'center', 'edges', 'label',
] as const;
const lateRules = [...mixedRules, 'between', 'farthest'] as const;
const finalRules = [...lateRules, 'sequence', 'motion', 'number-neighbor'] as const;
const physicalBasic = [...basicRules, 'size'] as const;
const physicalRules = [...physicalBasic, 'motion', 'label'] as const;
type Rule = (typeof finalRules)[number];

interface Choice {
  hex: string;
  label: string;
  size?: number;
  moving?: boolean;
}

export interface Question {
  rule: Rule;
  prompt: string;
  choices: readonly Choice[];
  answers: readonly number[];
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

export function createQuestion(
  elapsed: number,
  random: () => number,
  style: PlayStyle = 'hybrid',
  lang: Lang = 'ko',
): Question {
  const hybridRules = elapsed < 15_000 ? basicRules : elapsed < 30_000 ? mixedRules :
    elapsed < 45_000 ? lateRules : finalRules;
  const rules = style === 'hybrid' ? hybridRules : elapsed < 15_000 ? physicalBasic : physicalRules;
  const rule = rules[Math.floor(random() * rules.length)];
  const palette = shuffle(colorDefs, random).map(c => ({ hex: c.hex, name: c[lang].name, adj: c[lang].adj }));
  const choices = palette.map(color => ({ hex: color.hex, label: color.name }));
  const target = Math.floor(random() * choices.length);

  switch (rule) {
    case 'label': {
      const offset = 1 + Math.floor(random() * (choices.length - 1));
      const labeledChoices = choices.map((choice, index) => ({
        ...choice,
        label: choices[(index + offset) % choices.length].label,
      }));
      const word = labeledChoices[target].label;
      const prompt = lang === 'en' ? `Word “${word}”` : lang === 'ja' ? `「${word}」の文字` : `“${word}” 글자`;
      return { rule, choices: labeledChoices, answers: [target], prompt };
    }
    case 'color': {
      const prompt = lang === 'en'
        ? `${palette[target].adj} button`
        : lang === 'ja'
          ? `${palette[target].adj}のボタン`
          : `${palette[target].adj} 버튼`;
      return { rule, choices, answers: [target], prompt };
    }
    case 'position': {
      const right = random() < 0.5;
      const prompt = lang === 'en'
        ? (right ? 'Far right button' : 'Far left button')
        : lang === 'ja'
          ? (right ? '一番右のボタン' : '一番左のボタン')
          : `맨 ${right ? '오른쪽' : '왼쪽'} 버튼`;
      return { rule, choices, answers: [right ? choices.length - 1 : 0], prompt };
    }
    case 'exclude-color': {
      const prompt = lang === 'en'
        ? `Any except ${palette[target].adj}`
        : lang === 'ja'
          ? `${palette[target].name}以外を1つ`
          : `${palette[target].name} 배경만 빼고 하나`;
      return {
        rule,
        choices,
        answers: choices.map((_, index) => index).filter(index => index !== target),
        prompt,
      };
    }
    case 'relative-position': {
      const right = target === choices.length - 1 || (target !== 0 && random() < 0.5);
      const anchor = target + (right ? -1 : 1);
      const prompt = lang === 'en'
        ? `${right ? 'Right' : 'Left'} of ${palette[anchor].adj}`
        : lang === 'ja'
          ? `${palette[anchor].adj}のすぐ${right ? '右' : '左'}`
          : `${palette[anchor].adj} 버튼 바로 ${right ? '오른쪽' : '왼쪽'}`;
      return { rule, choices, answers: [target], prompt };
    }
    case 'size': {
      const sizes = shuffle([0.55, 0.7, 0.85, 1], random);
      const largest = random() < 0.5;
      const prompt = lang === 'en'
        ? `${largest ? 'Largest' : 'Smallest'} button`
        : lang === 'ja'
          ? `一番${largest ? '大きい' : '小さい'}ボタン`
          : `가장 ${largest ? '큰' : '작은'} 버튼`;
      return {
        rule,
        choices: choices.map((choice, index) => ({ ...choice, size: sizes[index] })),
        answers: [sizes.indexOf(largest ? Math.max(...sizes) : Math.min(...sizes))],
        prompt,
      };
    }
    case 'number':
    case 'parity': {
      const pool = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], random);
      const numbers = rule === 'number' ? pool.slice(0, choices.length) : shuffle([
        ...pool.filter(value => value % 2 === 0).slice(0, 2),
        ...pool.filter(value => value % 2 === 1).slice(0, 2),
      ], random);
      const numberedChoices = choices.map((choice, index) => ({ ...choice, label: String(numbers[index]) }));
      if (rule === 'number') {
        const largest = random() < 0.5;
        const prompt = lang === 'en'
          ? `${largest ? 'Largest' : 'Smallest'} number`
          : lang === 'ja'
            ? `一番${largest ? '大きい' : '小さい'}数字`
            : `가장 ${largest ? '큰' : '작은'} 숫자`;
        return {
          rule,
          choices: numberedChoices,
          answers: [numbers.indexOf(largest ? Math.max(...numbers) : Math.min(...numbers))],
          prompt,
        };
      }
      const parity = random() < 0.5 ? 0 : 1;
      const prompt = lang === 'en'
        ? `Any ${parity === 0 ? 'even' : 'odd'} number`
        : lang === 'ja'
          ? `${parity === 0 ? '偶数' : '奇数'}を1つ`
          : `${parity === 0 ? '짝수' : '홀수'} 하나`;
      return {
        rule,
        choices: numberedChoices,
        answers: numbers.flatMap((value, index) => value % 2 === parity ? [index] : []),
        prompt,
      };
    }
    case 'sequence': {
      const answers = shuffle(choices.map((_, index) => index), random).slice(0, 3);
      return {
        rule,
        choices,
        answers,
        prompt: answers.map(index => choices[index].label).join(' → '),
      };
    }
    case 'motion': {
      const prompt = lang === 'en' ? 'Moving button' : lang === 'ja' ? '動くボタン' : '움직이는 버튼';
      return {
        rule,
        choices: choices.map((choice, index) => ({ ...choice, moving: index === target })),
        answers: [target],
        prompt,
      };
    }
    case 'color-pair': {
      const other = (target + 1 + Math.floor(random() * 3)) % 4;
      const prompt = lang === 'en'
        ? `${palette[target].adj} or ${palette[other].adj}`
        : lang === 'ja'
          ? `${palette[target].name}か${palette[other].name}`
          : `${palette[target].name} 또는 ${palette[other].name}`;
      return { rule, choices, answers: [target, other], prompt };
    }
    case 'center': {
      const prompt = lang === 'en'
        ? 'One of the middle two'
        : lang === 'ja'
          ? '真ん中2つのどちらか'
          : '가운데 두 버튼 중 하나';
      return { rule, choices, answers: [1, 2], prompt };
    }
    case 'edges': {
      const prompt = lang === 'en'
        ? 'Either end button'
        : lang === 'ja'
          ? '両端のどちらか'
          : '양 끝 버튼 중 하나';
      return { rule, choices, answers: [0, 3], prompt };
    }
    case 'between': {
      const left = target % 2;
      const prompt = lang === 'en'
        ? `Between ${palette[left].adj} and ${palette[left + 2].adj}`
        : lang === 'ja'
          ? `${palette[left].name}と${palette[left + 2].name}の間`
          : `${palette[left].name}과 ${palette[left + 2].name} 사이`;
      return { rule, choices, answers: [left + 1], prompt };
    }
    case 'farthest': {
      const prompt = lang === 'en'
        ? `Farthest from ${palette[target].adj}`
        : lang === 'ja'
          ? `${palette[target].adj}から一番遠いボタン`
          : `${palette[target].adj} 버튼에서 가장 먼 버튼`;
      return { rule, choices, answers: [target < 2 ? 3 : 0], prompt };
    }
    case 'number-neighbor': {
      const base = 1 + Math.floor(random() * 9);
      const values = shuffle([base, base + 1, base + 2, base + 3], random);
      const anchor = target % 3;
      const prompt = lang === 'en'
        ? `Right of ${values[anchor]}`
        : lang === 'ja'
          ? `${values[anchor]}のすぐ右`
          : `${values[anchor]} 버튼 바로 오른쪽`;
      return {
        rule,
        choices: choices.map((choice, index) => ({ ...choice, label: String(values[index]) })),
        answers: [anchor + 1],
        prompt,
      };
    }
  }
}
