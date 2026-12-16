import { Khutba } from '../types';
import { MONTH_01_MUHARRAM } from './months/month01Muharram';
import { MONTH_02_SAFAR } from './months/month02Safar';
import { MONTH_03_RABIUL_AWWAL } from './months/month03RabiulAwwal';

export const KHUTBAS_BATCH_1: Khutba[] = [
  ...MONTH_01_MUHARRAM,
  ...MONTH_02_SAFAR,
  ...MONTH_03_RABIUL_AWWAL,
];
