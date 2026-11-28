import type { SelectorSpec } from '@veripath/core';
import type { Locator, Page } from 'playwright';

const CSS_SHORTHAND_PATTERN =
  /^(?:main|header|nav|footer|aside|section|article|form|table|dialog|h[1-6]|button|input|textarea|select|a|ul|ol|li|body)$|^[#.[]|[>+~:]/;

export function resolveLocator(page: Page, selector: SelectorSpec): Locator {
  if (typeof selector === 'string') {
    const trimmed = selector.trim();
    if (trimmed.startsWith('testid:')) {
      return page.getByTestId(trimmed.slice('testid:'.length).trim()).first();
    }
    if (trimmed.startsWith('label:')) {
      return page.getByLabel(trimmed.slice('label:'.length).trim()).first();
    }
    if (trimmed.startsWith('placeholder:')) {
      return page.getByPlaceholder(trimmed.slice('placeholder:'.length).trim()).first();
    }
    if (trimmed.startsWith('text:')) {
      return page.getByText(trimmed.slice('text:'.length).trim()).first();
    }
    if (trimmed.startsWith('css:')) {
      return page.locator(trimmed.slice('css:'.length).trim()).first();
    }
    if (trimmed.startsWith('role:')) {
      const rest = trimmed.slice('role:'.length).trim();
      const match = rest.match(/^([a-z]+)\[name=["'](.+)["']\]$/i);
      if (match?.[1]) {
        return page
          .getByRole(match[1] as Parameters<Page['getByRole']>[0], { name: match[2] })
          .first();
      }
      return page.getByRole(rest as Parameters<Page['getByRole']>[0]).first();
    }
    if (CSS_SHORTHAND_PATTERN.test(trimmed)) {
      return page.locator(trimmed).first();
    }
    return page.getByText(trimmed).first();
  }

  if ('role' in selector) {
    return page
      .getByRole(selector.role as Parameters<Page['getByRole']>[0], {
        name: selector.name,
        exact: selector.exact,
      })
      .first();
  }
  if ('label' in selector) {
    return page.getByLabel(selector.label, { exact: selector.exact }).first();
  }
  if ('placeholder' in selector) {
    return page.getByPlaceholder(selector.placeholder, { exact: selector.exact }).first();
  }
  if ('text' in selector) {
    return page.getByText(selector.text, { exact: selector.exact }).first();
  }
  if ('testId' in selector) {
    return page.getByTestId(selector.testId).first();
  }
  return page.locator(selector.css).first();
}
