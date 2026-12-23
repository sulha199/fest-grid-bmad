import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { vi } from 'vitest';

// CI runs these jsdom tests next to the other packages' suites on a small runner, where a test that takes under a second
// locally can take several. The defaults (5000 ms per test, 1000 ms per `waitFor`) then fail tests that are only slow.
vi.setConfig({ testTimeout: 20000 });
configure({ asyncUtilTimeout: 10000 });
