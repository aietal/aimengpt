import { DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { resolveRagChatTemperature } from '@/utils/server/rag-chat-options';

import { describe, expect, it } from 'vitest';

describe('resolveRagChatTemperature', () => {
  it('keeps an explicit caller-provided temperature', () => {
    expect(resolveRagChatTemperature(0.7)).toBe(0.7);
  });

  it('falls back to the default temperature when omitted', () => {
    expect(resolveRagChatTemperature(undefined)).toBe(DEFAULT_TEMPERATURE);
    expect(resolveRagChatTemperature(null)).toBe(DEFAULT_TEMPERATURE);
  });

  it('falls back to the default temperature when the value is invalid', () => {
    expect(resolveRagChatTemperature(Number.NaN)).toBe(DEFAULT_TEMPERATURE);
    expect(resolveRagChatTemperature(Number.POSITIVE_INFINITY)).toBe(
      DEFAULT_TEMPERATURE,
    );
    expect(resolveRagChatTemperature(-0.1)).toBe(DEFAULT_TEMPERATURE);
    expect(resolveRagChatTemperature(2.1)).toBe(DEFAULT_TEMPERATURE);
  });
});
