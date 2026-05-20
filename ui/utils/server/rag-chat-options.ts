import { DEFAULT_TEMPERATURE } from '@/utils/app/const';

export const resolveRagChatTemperature = (temperature?: number | null) =>
  temperature == null ? DEFAULT_TEMPERATURE : temperature;
