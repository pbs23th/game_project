import { getTheme, type ThemeId } from '../theme';
import { t } from '../i18n';

export function scoreImage(
  score: number,
  best: string,
  correct: number,
  errors: number,
  themeId: ThemeId = 'lab',
) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');

  const { scoreCard } = getTheme(themeId);
  const background = context.createLinearGradient(0, 0, 960, 540);
  background.addColorStop(0, scoreCard.bgStart);
  background.addColorStop(1, scoreCard.bgEnd);
  context.fillStyle = background;
  context.fillRect(0, 0, 960, 540);

  context.strokeStyle = scoreCard.border;
  context.lineWidth = 2;
  context.strokeRect(48, 48, 864, 444);

  context.textAlign = 'center';
  context.fillStyle = scoreCard.brand;
  context.font = 'bold 42px sans-serif';
  context.fillText('NEVER PRESS', 480, 124);
  context.fillStyle = scoreCard.muted;
  context.font = '28px sans-serif';
  context.fillText(t('common.finalScore'), 480, 200);
  context.fillStyle = scoreCard.text;
  context.font = 'bold 104px sans-serif';
  context.fillText(String(score), 480, 307, 760);

  [
    [t('common.best'), best],
    [t('common.correct'), String(correct)],
    [t('common.errors'), String(errors)],
  ].forEach(([label, value], index) => {
    const x = 208 + index * 272;
    context.fillStyle = scoreCard.muted;
    context.font = '26px sans-serif';
    context.fillText(label, x, 384);
    context.fillStyle = scoreCard.text;
    context.font = 'bold 42px sans-serif';
    context.fillText(value, x, 438, 220);
  });
  return canvas.toDataURL('image/png').split(',')[1];
}
