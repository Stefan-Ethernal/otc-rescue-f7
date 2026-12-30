import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The first page of a file is loaded on demand, which takes a while when all suites run at once.
configure({ asyncUtilTimeout: 4_000 });

afterEach(cleanup);
