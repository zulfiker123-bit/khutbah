import { Khutba } from '../types';
import { MONTH_04_RABIUS_SANI } from './months/month04RabiusSani';
import { MONTH_05_JUMADAL_ULA } from './months/month05JumadalUla';
import { MONTH_06_JUMADAS_SANIYA } from './months/month06JumadasSaniya';

export const KHUTBAS_BATCH_2: Khutba[] = [
  ...MONTH_04_RABIUS_SANI,
  ...MONTH_05_JUMADAL_ULA,
  ...MONTH_06_JUMADAS_SANIYA,
];
