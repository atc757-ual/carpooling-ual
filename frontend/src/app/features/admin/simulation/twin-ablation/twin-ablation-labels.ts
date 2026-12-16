import { TwinAblation } from '../../../../core/models/admin-simulation.model';
import { formatNumber } from '../simulation-labels';

// Textos de «Con gemelo / sin gemelo». Funciones puras para probarlas sin
// pantalla

export interface TwinAblationRow {
  label: string;
  withTwin: string;
  withoutTwin: string;
  difference: string;
}

export interface TwinAblationVerdict {
  label: string;
  tone: 'success' | 'neutral';
  summary: string;
  detail: string;
}

// Con su signo: «+4,2», «−1,3» o «0»
function signed(value: number, unit: string): string {
  const text = formatNumber(Math.abs(value));
  if (text === '0') {
    return `0${unit}`;
  }
  return `${value > 0 ? '+' : '−'}${text}${unit}`;
}

export function twinAblationRows({
  withTwin,
  withoutTwin,
  recoveryGain,
}: TwinAblation): TwinAblationRow[] {
  return [
    {
      label: 'Encuentran otro viaje',
      withTwin: `${formatNumber(withTwin.recoveryPct.mean)} %`,
      withoutTwin: `${formatNumber(withoutTwin.recoveryPct.mean)} %`,
      difference: signed(recoveryGain.meanDifference, ' puntos'),
    },
    {
      label: 'Espera en la recogida',
      withTwin: `${formatNumber(withTwin.waitMinPerAffected.mean)} min`,
      withoutTwin: `${formatNumber(withoutTwin.waitMinPerAffected.mean)} min`,
      difference: signed(
        withTwin.waitMinPerAffected.mean - withoutTwin.waitMinPerAffected.mean,
        ' min',
      ),
    },
    {
      label: 'Retraso al llegar',
      withTwin: `${formatNumber(withTwin.arrivalDelayMinPerAffected.mean)} min`,
      withoutTwin: `${formatNumber(withoutTwin.arrivalDelayMinPerAffected.mean)} min`,
      difference: signed(
        withTwin.arrivalDelayMinPerAffected.mean - withoutTwin.arrivalDelayMinPerAffected.mean,
        ' min',
      ),
    },
  ];
}

export function twinAblationVerdict({
  affectedPassengers,
  searchedPassengers,
  recoveryGain,
}: TwinAblation): TwinAblationVerdict {
  const affected = formatNumber(affectedPassengers.mean, 0);
  const searched = formatNumber(searchedPassengers.mean, 0);
  return {
    label: recoveryGain.rejectsNull ? 'HE2: mejora demostrada' : 'HE2: mejora no demostrada',
    tone: recoveryGain.rejectsNull ? 'success' : 'neutral',
    summary: `De media, el retraso afecta a ${affected} pasajeros por día y ${searched} buscan otro sin soltar su plaza.`,
    detail: `Contraste pareado por réplica sobre «Encuentran otro viaje»: α = ${formatNumber(recoveryGain.alpha, 2)}, unilateral, ${recoveryGain.replicas} réplicas. La espera y el retraso al llegar son descriptivos, sin contraste.`,
  };
}
