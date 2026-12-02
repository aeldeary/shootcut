import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { I18nProvider } from './i18n';
import App from './App';
import { findTool } from './lib/tools';
import { STUDIOS } from './lib/studios';

const go = (hash: string) =>
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

beforeEach(() => {
  localStorage.setItem('shootcut:lang', 'en');
  window.location.hash = '';
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the home page', () => {
  it('is the landing: a search box, 8 featured tools, five collapsible sections, eight studios', () => {
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );
    expect(document.querySelector('#tool-search')).toBeTruthy();
    expect(document.querySelectorAll('.sc-ft').length).toBe(8);
    expect(document.querySelectorAll('.sc-ac').length).toBe(5);
    expect(document.querySelectorAll('.sc-studio').length).toBe(8);
    expect(document.querySelector('.sc-ft')?.getAttribute('href')).toMatch(/^#\//);
    expect(document.querySelector('.features-banner')).toBeNull();
    // the Features page stays one click away in the header
    expect(document.querySelector('a.nav-features[href="#/features"]')).toBeTruthy();
  });

  it('links every landing card to a real tool or studio', () => {
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );
    // open each section in turn (one is open at a time), show all its tools, and collect every link
    const hrefs = new Set<string>();
    const n = document.querySelectorAll('.sc-ac').length;
    for (let i = 0; i < n; i++) {
      const sec = () => document.querySelectorAll('.sc-ac')[i];
      if (sec().querySelector('button')!.getAttribute('aria-expanded') !== 'true') fireEvent.click(sec().querySelector('button')!);
      const more = sec().querySelector('.sc-more');
      if (more) fireEvent.click(more);
      for (const a of sec().querySelectorAll('.sc-lrow')) hrefs.add(a.getAttribute('href')!);
    }
    for (const a of document.querySelectorAll('.sc-ft')) hrefs.add(a.getAttribute('href')!);
    expect(hrefs.size).toBe(58);
    for (const h of hrefs) {
      const id = h.slice(2);
      expect(findTool(id)?.status, id).toBe('ready');
    }
    for (const a of document.querySelectorAll('.sc-studio')) {
      const id = a.getAttribute('href')!.replace('#/studio/', '');
      expect(STUDIOS.some((x) => x.id === id), id).toBe(true);
    }
  });

  it('puts the studios at the end of the section they belong to', async () => {
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );
    go('#/video');
    await waitFor(() => expect(document.querySelectorAll('[data-studio]').length).toBe(2));
    go('#/image');
    await waitFor(() => expect(document.querySelectorAll('[data-studio]').length).toBe(1));
    go('#/office');
    await waitFor(() => expect(document.querySelectorAll('[data-studio]').length).toBe(1));
    go('#/eng');
    await waitFor(() => expect(document.querySelectorAll('[data-studio]').length).toBe(1));
  });

  it('keeps the section marked on a studio page, so the person always knows where they are', async () => {
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );
    go('#/studio/film');
    await waitFor(() => expect(document.querySelector('.main-tab.is-active')?.textContent).toBe('Video, audio & editing'));
    go('#/studio/cad');
    await waitFor(() => expect(document.querySelector('.main-tab.is-active')?.textContent).toBe('Engineering'));
  });

  it('splits the PDF tools into creating and organizing pages', async () => {
    localStorage.setItem('shootcut-edition', 'light');
    render(
      <I18nProvider>
        <App />
      </I18nProvider>,
    );
    go('#/pdf');
    await waitFor(() => expect(document.querySelector('#g-pages')).toBeTruthy());
    expect(document.querySelector('#g-create')!.textContent).toBe('Create & convert');
    expect(document.querySelector('#g-pages')!.textContent).toBe('Organize pages');
    expect(document.querySelector('#g-create')!.parentElement!.querySelector('a[href="#/merge"]')).toBeTruthy();
    expect(document.querySelector('#g-pages')!.parentElement!.querySelector('a[href="#/organize"]')).toBeTruthy();
  });
});
