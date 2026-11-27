export type ThemeId = 'lab' | 'tactile' | 'minimal';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  colorScheme: 'dark' | 'light';
  themeColor: string;
  swatches: readonly [string, string, string, string];
  meter: {
    track: number;
    fill: number;
    danger: number;
  };
  scoreCard: {
    bgStart: string;
    bgEnd: string;
    border: string;
    brand: string;
    muted: string;
    text: string;
  };
}

export const themes: readonly ThemeDefinition[] = [
  {
    id: 'lab',
    name: '실험실 아케이드',
    tagline: '다크 · 네온 글로우',
    colorScheme: 'dark',
    themeColor: '#0b1017',
    swatches: ['#0b1017', '#5bf0c4', '#4d9cff', '#ff5f73'],
    meter: { track: 0x1d2b3a, fill: 0x5bf0c4, danger: 0xff5f73 },
    scoreCard: {
      bgStart: '#142230',
      bgEnd: '#0b1017',
      border: '#2d4b5e',
      brand: '#5bf0c4',
      muted: '#8ea8bd',
      text: '#eef6fc',
    },
  },
  {
    id: 'tactile',
    name: '택타일 아케이드',
    tagline: '입체 · 3D 물리 버튼',
    colorScheme: 'dark',
    themeColor: '#1b202c',
    swatches: ['#1e2433', '#ff6e57', '#4cc9f0', '#5be3a9'],
    meter: { track: 0x2c3447, fill: 0xffb74d, danger: 0xff5c5c },
    scoreCard: {
      bgStart: '#283044',
      bgEnd: '#181d28',
      border: '#495672',
      brand: '#ff8a65',
      muted: '#a4b0c7',
      text: '#f8fafc',
    },
  },
  {
    id: 'minimal',
    name: '모던 미니멀',
    tagline: '라이트 · 에디토리얼 카드',
    colorScheme: 'light',
    themeColor: '#f6f5f0',
    swatches: ['#f6f5f0', '#181b20', '#2b7a62', '#d25342'],
    meter: { track: 0xe3e0d6, fill: 0x181b20, danger: 0xc94236 },
    scoreCard: {
      bgStart: '#faf9f5',
      bgEnd: '#efede6',
      border: '#d5d1c6',
      brand: '#1e6b54',
      muted: '#656970',
      text: '#181b20',
    },
  },
];

export const defaultTheme: ThemeId = 'lab';

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'lab' || value === 'tactile' || value === 'minimal';
}

export function getTheme(id: ThemeId): ThemeDefinition {
  return themes.find(theme => theme.id === id) ?? themes[0];
}

export function applyTheme(id: ThemeId) {
  const theme = getTheme(id);
  document.documentElement.dataset.theme = theme.id;
  document.documentElement.style.colorScheme = theme.colorScheme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = theme.themeColor;
  return theme;
}
