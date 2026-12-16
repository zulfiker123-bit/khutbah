import { Khutba } from '../types';
import { MONTH_07_RAJAB } from './months/month07Rajab';
import { MONTH_08_SHABAN } from './months/month08Shaban';
import { MONTH_09_RAMADAN } from './months/month09Ramadan';

export const KHUTBAS_BATCH_3: Khutba[] = [
  ...MONTH_07_RAJAB,
  ...MONTH_08_SHABAN,
  ...MONTH_09_RAMADAN,
];
