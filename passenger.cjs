'use strict';

/*
 * Target Tutors DirectAdmin / CloudLinux Passenger bootstrap.
 *
 * CloudLinux Node.js Selector uses Phusion Passenger, whose startup loader
 * expects a CommonJS entry point. The application itself remains ESM.
 * This wrapper is intentionally CommonJS (.cjs) and dynamically imports
 * the existing ESM app.js.
 */
import('./app.js').catch((error) => {
  console.error('[Target Tutors] Passenger bootstrap failed:', error);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 50);
});
