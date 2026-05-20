import { DEFAULT_TEMPERATURE } from '@/utils/app/const';

const MIN_TEMPERATURE = 0;
const MAX_TEMPERATURE = 2;

export const resolveRagChatTemperature = (temperature?: number | null) => {
  if (
    temperature == null ||
    !Number.isFinite(temperature) ||
    temperature < MIN_TEMPERATURE ||
    temperature > MAX_TEMPERATURE
  ) {
    return DEFAULT_TEMPERATURE;
  }

  return temperature;
};
