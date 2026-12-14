import type messages from '../../messages/en.json';

// Makes a missing or misspelled message key a type error.
declare module 'next-intl' {
  interface AppConfig {
    Messages: typeof messages;
  }
}
