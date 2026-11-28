import fs from 'node:fs';
import path from 'node:path';
import type {
  JourneyDefinition,
  JourneyStep,
  NormalizedVeripathConfig,
  SelectorSpec,
} from '@veripath/core';
import { resolveSafePath, sanitizeSlug } from '@veripath/core';

function selectorToPlaywrightExpr(selector: SelectorSpec): string {
  if (typeof selector === 'string') {
    const trimmed = selector.trim();
    if (trimmed.startsWith('testid:')) {
      return `page.getByTestId(${JSON.stringify(trimmed.slice(7).trim())}).first()`;
    }
    if (trimmed.startsWith('label:')) {
      return `page.getByLabel(${JSON.stringify(trimmed.slice(6).trim())}).first()`;
    }
    if (trimmed.startsWith('placeholder:')) {
      return `page.getByPlaceholder(${JSON.stringify(trimmed.slice(12).trim())}).first()`;
    }
    if (trimmed.startsWith('text:')) {
      return `page.getByText(${JSON.stringify(trimmed.slice(5).trim())}).first()`;
    }
    if (trimmed.startsWith('css:')) {
      return `page.locator(${JSON.stringify(trimmed.slice(4).trim())}).first()`;
    }
    if (
      /^(?:main|header|nav|footer|aside|section|article|form|table|dialog|h[1-6]|button|input|textarea|select|a|ul|ol|li|body)$|^[#.[]|[>+~:]/.test(
        trimmed,
      )
    ) {
      return `page.locator(${JSON.stringify(trimmed)}).first()`;
    }
    return `page.getByText(${JSON.stringify(trimmed)}).first()`;
  }
  if ('role' in selector) {
    const opts = selector.name
      ? `, { name: ${JSON.stringify(selector.name)}, exact: ${Boolean(selector.exact)} }`
      : '';
    return `page.getByRole(${JSON.stringify(selector.role)}${opts}).first()`;
  }
  if ('label' in selector) {
    return `page.getByLabel(${JSON.stringify(selector.label)}, { exact: ${Boolean(selector.exact)} }).first()`;
  }
  if ('placeholder' in selector) {
    return `page.getByPlaceholder(${JSON.stringify(selector.placeholder)}, { exact: ${Boolean(selector.exact)} }).first()`;
  }
  if ('text' in selector) {
    return `page.getByText(${JSON.stringify(selector.text)}, { exact: ${Boolean(selector.exact)} }).first()`;
  }
  if ('testId' in selector) {
    return `page.getByTestId(${JSON.stringify(selector.testId)}).first()`;
  }
  return `page.locator(${JSON.stringify(selector.css)}).first()`;
}

function stepToPlaywrightLines(step: JourneyStep): string[] {
  if ('open' in step) {
    return [`  await page.goto(${JSON.stringify(step.open)});`];
  }
  if ('click' in step) {
    return [`  await ${selectorToPlaywrightExpr(step.click)}.click();`];
  }
  if ('fill' in step) {
    if (/\$\{[A-Z0-9_]+\}/.test(step.fill.value)) {
      const match = step.fill.value.match(/\$\{([A-Z0-9_]+)\}/);
      const envName = match?.[1] ?? 'VERIPATH_VALUE';
      return [
        `  await ${selectorToPlaywrightExpr(step.fill.target)}.fill(process.env[${JSON.stringify(envName)}] ?? '');`,
      ];
    }
    return [
      `  await ${selectorToPlaywrightExpr(step.fill.target)}.fill(${JSON.stringify(step.fill.value)});`,
    ];
  }
  if ('select' in step) {
    return [
      `  await ${selectorToPlaywrightExpr(step.select.target)}.selectOption(${JSON.stringify(step.select.value)});`,
    ];
  }
  if ('check' in step) {
    return [`  await ${selectorToPlaywrightExpr(step.check)}.check();`];
  }
  if ('uncheck' in step) {
    return [`  await ${selectorToPlaywrightExpr(step.uncheck)}.uncheck();`];
  }
  if ('press' in step) {
    if (step.press.target) {
      return [
        `  await ${selectorToPlaywrightExpr(step.press.target)}.press(${JSON.stringify(step.press.key)});`,
      ];
    }
    return [`  await page.keyboard.press(${JSON.stringify(step.press.key)});`];
  }
  if ('waitFor' in step) {
    const lines: string[] = [];
    if (step.waitFor.visible) {
      lines.push(
        `  await ${selectorToPlaywrightExpr(step.waitFor.visible)}.waitFor({ state: 'visible' });`,
      );
    }
    if (step.waitFor.hidden) {
      lines.push(
        `  await ${selectorToPlaywrightExpr(step.waitFor.hidden)}.waitFor({ state: 'hidden' });`,
      );
    }
    if (step.waitFor.url) {
      lines.push(`  await page.waitForURL(${JSON.stringify(`**${step.waitFor.url}`)});`);
    }
    return lines;
  }
  if ('expect' in step) {
    const lines: string[] = [];
    if (step.expect.url) {
      lines.push(`  await expect(page).toHaveURL(new RegExp(${JSON.stringify(step.expect.url)}));`);
    }
    if (step.expect.visible) {
      lines.push(`  await expect(${selectorToPlaywrightExpr(step.expect.visible)}).toBeVisible();`);
    }
    if (step.expect.hidden) {
      lines.push(`  await expect(${selectorToPlaywrightExpr(step.expect.hidden)}).toBeHidden();`);
    }
    if (step.expect.text) {
      if (typeof step.expect.text === 'string') {
        lines.push(
          `  await expect(page.locator('body')).toContainText(${JSON.stringify(step.expect.text)});`,
        );
      } else if (step.expect.text.target) {
        lines.push(
          `  await expect(${selectorToPlaywrightExpr(step.expect.text.target)}).toContainText(${JSON.stringify(step.expect.text.contains)});`,
        );
      } else {
        lines.push(
          `  await expect(page.locator('body')).toContainText(${JSON.stringify(step.expect.text.contains)});`,
        );
      }
    }
    if (step.expect.noHorizontalOverflow) {
      lines.push(
        `  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);`,
      );
    }
    return lines;
  }
  return ['  // Unsupported step'];
}

export function renderPlaywrightSpec(journey: JourneyDefinition, baseUrl: string): string {
  const lines = [
    `import { test, expect } from '@playwright/test';`,
    '',
    `// Exported from VeriPath journey "${journey.id}"`,
    `test.use({ baseURL: ${JSON.stringify(baseUrl)} });`,
    '',
    `test(${JSON.stringify(journey.title)}, async ({ page }) => {`,
  ];

  for (const step of journey.steps) {
    lines.push(...stepToPlaywrightLines(step));
  }

  lines.push('});', '');
  return lines.join('\n');
}

export function exportJourneysToPlaywright(
  config: NormalizedVeripathConfig,
  outDirRelative: string,
  journeyIds?: string[],
): { outputDir: string; files: string[] } {
  const outputDir = resolveSafePath(config.projectRoot, outDirRelative);
  fs.mkdirSync(outputDir, { recursive: true });

  const selected =
    journeyIds && journeyIds.length > 0
      ? config.journeys.filter((j) => journeyIds.includes(j.id))
      : config.journeys;

  const files: string[] = [];
  for (const journey of selected) {
    const fileName = `${sanitizeSlug(journey.id)}.spec.ts`;
    const filePath = resolveSafePath(outputDir, fileName);
    const content = renderPlaywrightSpec(journey, config.project.baseUrl);
    fs.writeFileSync(filePath, content, 'utf8');
    files.push(path.relative(config.projectRoot, filePath).replace(/\\/g, '/'));
  }

  return { outputDir, files };
}
