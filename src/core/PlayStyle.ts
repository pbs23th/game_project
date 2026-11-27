export const playStyles = {
  physical: '순수 피지컬',
  hybrid: '피지컬 + 뇌지컬',
} as const;

export type PlayStyle = keyof typeof playStyles;
