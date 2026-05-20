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
});
