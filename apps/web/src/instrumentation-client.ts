import { reportError } from '@/lib/error-report';

// What breaks outside of drawing the page, for example after a click.
window.addEventListener('error', ({ error }) => reportError(error));
window.addEventListener('unhandledrejection', ({ reason }) => reportError(reason));
