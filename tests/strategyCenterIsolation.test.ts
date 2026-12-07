import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PlatformUser } from '../src/engine/platformTypes.ts';
import { StrategyResearchCenterPage } from '../src/strategy-center/components/StrategyResearchCenterPage.tsx';
import { displayFieldValue } from '../src/strategy-center/utils/displayFieldValue.ts';

const rootFile = (repoPath: string) => fileURLToPath(new URL('../' + repoPath, import.meta.url));

function listFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = directory + '/' + name;
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

describe('Strategy Research Center isolation', () => {
  it('preserves the existing App.tsx byte-for-byte after removing only the three additive registrations', () => {
    let app = readFileSync(rootFile('src/App.tsx'), 'utf8');
    const importAddition = "import { StrategyResearchCenterPage } from './strategy-center/components/StrategyResearchCenterPage.tsx';\n";
    const routeAddition = `  if (currentUser.role === 'admin' && pathname === '/admin/strategy-research-center') {
    return (
      <StrategyResearchCenterPage
        lang={lang}
        onToggleLang={handleToggleLanguage}
        currentUser={currentUser}
        onNavigate={navigatePath}
        onLogout={handleLogout}
      />
    );
  }

`;
    const navigationAddition = `              <button
                type="button"
                onClick={() => navigatePath('/admin/strategy-research-center')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/10 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 whitespace-nowrap shrink-0 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{isAr ? 'مكتبة الاستراتيجيات' : 'Strategy Research'}</span>
              </button>
`;
    expect(app.includes(importAddition)).toBe(true);
    expect(app.includes(routeAddition)).toBe(true);
    expect(app.includes(navigationAddition)).toBe(true);
    app = app.replace(importAddition, '').replace(routeAddition, '').replace(navigationAddition, '');
    const bytes = Buffer.from(app, 'utf8');
    const gitBlobSha = createHash('sha1')
      .update(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes]))
      .digest('hex');
    expect(gitBlobSha).toBe('4e2127387d4f40a05669f25043457e51d8c8419c');
  });

  it('renders missing registry field values as undocumented instead of throwing', () => {
    expect(displayFieldValue(undefined, 'ar')).toBe('غير موثق');
    expect(displayFieldValue(null, 'en')).toBe('Undocumented');
    expect(displayFieldValue('  ', 'ar')).toBe('غير موثق');
    expect(displayFieldValue('verified detail', 'en')).toBe('verified detail');
  });

  it('renders RTL and LTR markup with responsive mobile/tablet layout classes', () => {
    const props = {
      onToggleLang: () => undefined,
      currentUser: { displayName: 'Test Admin' } as unknown as PlatformUser,
      onNavigate: () => undefined,
      onLogout: () => undefined,
    };
    const rtl = renderToStaticMarkup(createElement(StrategyResearchCenterPage, { ...props, lang: 'ar' }));
    const ltr = renderToStaticMarkup(createElement(StrategyResearchCenterPage, { ...props, lang: 'en' }));
    expect(rtl).toContain('dir="rtl"');
    expect(ltr).toContain('dir="ltr"');
    expect(rtl).toContain('sm:px-');
    expect(rtl).toContain('lg:p-');
    expect(rtl).toContain('overflow-x-auto');
    expect(rtl).toContain('مركز بحث وتوثيق الاستراتيجيات');
  });

  it('contains no database mutations, POST requests, or trading-service imports', () => {
    const files = listFiles(rootFile('src/strategy-center'));
    const source = files.map((file) => readFileSync(file, 'utf8')).join('\n');
    expect(source).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i);
    expect(source).not.toMatch(/method\s*:\s*['"]POST['"]/i);
    expect(source).not.toMatch(/from\s+['"][^'"]*(?:binanceClient|paperTrading|scannerRunner|platformStore|telegramService|orderExecution)[^'"]*['"]/i);
  });
});
