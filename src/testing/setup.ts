import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/dom';

// Async queries wait 1000 ms by default, which is too short when the
// test pool runs under host load, so the shared setup raises it.
configure({ asyncUtilTimeout: 10000 });
