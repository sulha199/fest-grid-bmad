'use client';

import posthog from 'posthog-js';
import { PostHogProvider as PHProvider } from 'posthog-js/react';
import { ReactNode, useEffect, useState } from 'react';
import { getPostHogEnv } from './env';
import { buildPostHogInitOptions } from './posthog-init-options';

export function PostHogProvider({ children }: { children: ReactNode }) {
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    const { key, host, defaults } = getPostHogEnv();

    if (key && host && defaults) {
      posthog.init(key, buildPostHogInitOptions(host, defaults));
      setIsInitialized(true);
    } else {
      console.warn('PostHog environment variables missing or invalid. Analytics disabled.');
    }
  }, []);

  if (!isInitialized) {
    return <>{children}</>;
  }

  return <PHProvider client={posthog}>{children}</PHProvider>;
}
