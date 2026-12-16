import { Khutba } from '../types';
import { MONTH_10_SHAWWAL } from './months/month10Shawwal';
import { MONTH_11_DHUL_QADAH } from './months/month11DhulQadah';
import { MONTH_12_DHUL_HIJJAH } from './months/month12DhulHijjah';

export const KHUTBAS_BATCH_4: Khutba[] = [
  ...MONTH_10_SHAWWAL,
  ...MONTH_11_DHUL_QADAH,
  ...MONTH_12_DHUL_HIJJAH,
];
