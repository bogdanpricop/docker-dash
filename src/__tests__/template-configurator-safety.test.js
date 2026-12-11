'use strict';

const vm = require('vm'), fs = require('fs'), path = require('path');
const context = { window: {}, URL, Utils: { escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;') } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../public/js/components/template-configurator.js'), 'utf8') + '\nglobalThis.configurator = TemplateConfigurator;', context);
const form = context.configurator;

test.each(['"127.0.0.1:18080:8080"', "'127.0.0.1:18080:8080/tcp'"])(
  'editing a local-only port preserves the bind address: %s', mapping => {
    const yaml = `services:\n  web:\n    image: example:test\n    ports:\n      - ${mapping}\n`;
    const fields = form._parseCompose(yaml), port = fields.find(f => f.type === 'port');
    expect(port.hostIp).toBe('127.0.0.1');
    port.value = '18185';
    expect(form._buildYaml(fields, yaml)).toContain('127.0.0.1:18185:8080');
  });

test('legacy port bindings stay editable', () => {
  const yaml = 'services:\n  web:\n    image: nginx\n    ports:\n      - "8080:80"\n';
  const fields = form._parseCompose(yaml);
  fields.find(f => f.type === 'port').value = '8081';
  expect(form._buildYaml(fields, yaml)).toContain('"8081:80"');
});

test('installation help escapes content, blocks unsafe URLs and cannot interpolate a shell stack name', () => {
  const html = form._guideHtml({ id: 'sitewatcher', guide: { summary: '<script>bad</script>', steps: ['<img src=x onerror=bad>'], sourceUrl: 'javascript:bad()', documentationUrl: 'https://example.org/guide', contributor: '<bad>' } }, 'unsafe; command');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('javascript:');
  expect(html).not.toContain('unsafe; command');
  expect(html).toContain('docker exec -it sitewatcher-web sitewatcher setup');
  expect(html).toContain('rel="noopener noreferrer"');
});
