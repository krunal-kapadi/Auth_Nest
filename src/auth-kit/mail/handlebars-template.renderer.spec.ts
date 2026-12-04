import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergeWithDefaults } from '../auth-kit.options';
import { HandlebarsTemplateRenderer } from './handlebars-template.renderer';

describe('HandlebarsTemplateRenderer', () => {
  it('renders built-in HTML and plain-text templates', async () => {
    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      mail: { appName: 'MyApp' },
    });

    const renderer = new HandlebarsTemplateRenderer(options);
    const rendered = await renderer.render('verify-account', {
      otp: '654321',
      ttlMinutes: 10,
    });

    expect(rendered.subject).toContain('MyApp');
    expect(rendered.html).toContain('654321');
    expect(rendered.text).toContain('654321');
  });

  it('supports overriding templates via templatesPath', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ak-tpl-'));
    try {
      mkdirSync(join(dir, 'en'), { recursive: true });
      writeFileSync(join(dir, 'en', 'welcome.html.hbs'), '<p>Custom HTML {{appName}}</p>');
      writeFileSync(join(dir, 'en', 'welcome.text.hbs'), 'Custom Text {{appName}}');

      const options = mergeWithDefaults({
        jwt: {
          issuer: 'auth-kit',
          audience: 'app',
          accessSecret: 'a'.repeat(32),
          refreshSecret: 'b'.repeat(32),
        },
        otp: { pepper: 'c'.repeat(16) },
        mail: { appName: 'CustomApp', templatesPath: dir },
      });

      const renderer = new HandlebarsTemplateRenderer(options);
      const rendered = await renderer.render('welcome', {});

      expect(rendered.html).toBe('<p>Custom HTML CustomApp</p>');
      expect(rendered.text).toBe('Custom Text CustomApp');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
