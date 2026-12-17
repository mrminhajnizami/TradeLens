import type { Values } from './model';

export interface FeePreset {
  id:string;
  name:string;
  marketplace:string;
  marketRate:number;
  fixedFee:number;
  paymentRate:number;
  paymentFixed:number;
  feeBase:'Total revenue'|'Item price';
}

export function presetValues(preset:FeePreset):Values {
  return {marketRate:preset.marketRate,fixedFee:preset.fixedFee,paymentRate:preset.paymentRate,paymentFixed:preset.paymentFixed,feeBase:preset.feeBase};
}

export function validatePreset(preset:FeePreset) {
  if (!preset.name.trim()) throw new Error('Enter a name for the preset.');
  if (![preset.marketRate,preset.paymentRate].every(value=>Number.isFinite(value)&&value>=0&&value<=100))
    throw new Error('Percentage fees must be between 0 and 100.');
  if (preset.marketRate+preset.paymentRate>=100) throw new Error('The combined percentage fee must be below 100%.');
  if (![preset.fixedFee,preset.paymentFixed].every(value=>Number.isFinite(value)&&value>=0))
    throw new Error('Fixed fees must be valid nonnegative numbers.');
}
