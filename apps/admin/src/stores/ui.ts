import { defineStore } from 'pinia';
import { Dark } from 'quasar';
import { i18n, applyDocumentLocale } from '../i18n';
import type { AppLocale } from '../i18n/messages';

export const useUiStore = defineStore('ui', {
  state: () => ({
    locale: (i18n.global.locale.value === 'fa' || i18n.global.locale.value === 'ar'
      ? i18n.global.locale.value
      : 'en') as AppLocale,
    dark: typeof localStorage !== 'undefined' && localStorage.getItem('wah.admin.theme') === 'dark',
    jalali: typeof localStorage !== 'undefined' && localStorage.getItem('wah.admin.jalali') === '1',
  }),
  actions: {
    hydrate(): void {
      Dark.set(this.dark);
      applyDocumentLocale(this.locale);
    },
    setLocale(locale: AppLocale): void {
      this.locale = locale;
      i18n.global.locale.value = locale;
      localStorage.setItem('wah.admin.locale', locale);
      applyDocumentLocale(locale);
    },
    setDark(dark: boolean): void {
      this.dark = dark;
      Dark.set(dark);
      localStorage.setItem('wah.admin.theme', dark ? 'dark' : 'light');
    },
    setJalali(enabled: boolean): void {
      this.jalali = enabled;
      localStorage.setItem('wah.admin.jalali', enabled ? '1' : '0');
    },
  },
});
