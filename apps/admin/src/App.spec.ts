import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import App from './App.vue';

describe('Admin shell', () => {
  it('renders the Phase 1 administration heading', () => {
    const wrapper = mount(App);

    expect(wrapper.get('h1').text()).toBe('WeAreHere Admin');
    expect(wrapper.text()).toContain('Phase 1 foundation shell');
  });
});
