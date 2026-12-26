import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { Quasar, Notify, Dialog, Dark } from 'quasar';
import '@quasar/extras/material-icons/material-icons.css';
import 'quasar/src/css/index.sass';
import App from './App.vue';
import { applyDocumentLocale, i18n } from './i18n';
import { router } from './router';
import type { AppLocale } from './i18n/messages';
import './style.css';

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.use(i18n);
app.use(Quasar, {
  plugins: { Notify, Dialog, Dark },
});
const locale = i18n.global.locale.value;
applyDocumentLocale(locale === 'fa' || locale === 'ar' ? locale : ('en' as AppLocale));
app.mount('#app');
