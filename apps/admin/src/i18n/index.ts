import { createI18n } from 'vue-i18n';
import { messages, type AppLocale } from './messages';

const stored =
  typeof localStorage === 'undefined' ? null : localStorage.getItem('wah.admin.locale');
const initial: AppLocale = stored === 'fa' || stored === 'ar' || stored === 'en' ? stored : 'en';

export const i18n = createI18n({
  legacy: false,
  locale: initial,
  fallbackLocale: 'en',
  messages,
});

export function applyDocumentLocale(locale: AppLocale): void {
  if (typeof document === 'undefined') {
    return;
  }
  const rtl = locale !== 'en';
  document.documentElement.lang = locale;
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  if (document.body) {
    document.body.dir = rtl ? 'rtl' : 'ltr';
    document.body.style.direction = rtl ? 'rtl' : 'ltr';
  }
}

applyDocumentLocale(initial);
