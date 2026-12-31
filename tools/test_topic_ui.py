"""在临时目录验证同步，不改工作台发布页。"""
import contextlib
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import topic_ui as ui


class TopicStyleTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.base = ui.BASE + ' */\n[data-topic]{color:black}\n'
        self.write('common/topic-ui/topic.css', self.base)

    def write(self, name, content):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content.encode())
        return path

    def command(self, *args):
        with patch.object(ui, 'ROOT', self.root), patch.object(sys, 'argv', ['topic_ui.py', *args]), \
                contextlib.redirect_stdout(io.StringIO()):
            ui.main()

    def test_check_sync_and_idempotence(self):
        gold = ui.PROJECTS['gold']
        self.write(gold + '/src/gold.css', '.gold{color:gold}')
        body = '</head>\r\n<body><script>const label="原文"</script></body>'
        page = self.write(gold + '/output/gold-terminal.html', '<head>' + body)
        with self.assertRaises(SystemExit) as exit_status:
            self.command('--only', 'gold', '--check')
        self.assertEqual(exit_status.exception.code, 1)
        self.assertEqual(ui.read(page), '<head>' + body)
        self.command('--only', 'gold', '--sync')
        html = ui.read(page)
        self.assertIn(self.base, html)
        self.assertTrue(html.endswith(body))
        self.assertEqual(html.count(ui.START), 1)
        self.assertEqual(ui.plan(self.root, ['gold'])[1], {})

    def electricity_fixture(self):
        project = ui.PROJECTS['electricity']
        self.write(project + '/src/electricity.css', '.shared{}')
        parts = {}
        for name in ('breadcrumb', 'meta', 'footer'):
            self.write(f'{project}/src/ui/{name}.html', f'<div>{name}</div>')
            parts[name] = f'<!-- TOPIC_PART:{name} -->old<!-- /TOPIC_PART:{name} -->'
        pages = {}
        for name in ('index', 'framework', 'by_source'):
            self.write(f'{project}/src/ui/{name}.css', f'.{name}{{}}')
            body = parts['breadcrumb'] if name == 'framework' else ''.join(parts.values())
            pages[name] = self.write(f'{project}/output/{name}.html',
                                     '<head></head>' + body + '<script>const data="研究内容"</script>')
        return pages

    def test_electricity_page_styles_and_shared_parts(self):
        pages = self.electricity_fixture()
        self.command('--sync', '--only', 'electricity')
        for name, path in pages.items():
            content = ui.read(path)
            self.assertIn('.shared{}', content)
            self.assertIn('<div>breadcrumb</div>', content)
            self.assertEqual('<div>footer</div>' in content, name != 'framework')
            for other in pages:
                self.assertEqual('.' + other + '{}' in content, name == other)
            self.assertTrue(content.endswith('<script>const data="研究内容"</script>'))
        self.assertEqual(ui.plan(self.root, ['electricity'])[1], {})

    def test_preflight_rejects_damaged_markers_before_writing(self):
        pages = self.electricity_fixture()
        before = pages['index'].read_bytes()
        pages['framework'].write_text('<head>' + ui.START + '</head>')
        with self.assertRaisesRegex(SystemExit, 'framework.html'):
            self.command('--sync', '--only', 'electricity')
        self.assertEqual(pages['index'].read_bytes(), before)
        with self.assertRaises(ValueError):
            ui.marked(ui.START + '<style></style><script>keep()</script>' + ui.END, self.base)

    def test_electricity_rejects_missing_or_unsafe_parts(self):
        pages = self.electricity_fixture()
        target = pages['by_source']
        target.write_text(ui.read(target).replace('<!-- /TOPIC_PART:meta -->', ''))
        with self.assertRaisesRegex(ValueError, 'meta'):
            ui.plan(self.root, ['electricity'])
        self.write(ui.PROJECTS['electricity'] + '/src/ui/footer.html', '<script>alert(1)</script>')
        with self.assertRaisesRegex(ValueError, 'footer'):
            ui.plan(self.root, ['electricity'])

    def test_preserve_framework_and_local_css(self):
        old = '<style>.old{}' + self.base + '\n[data-topic=oil]{color:blue}</style>'
        new = ui.embedded(old, self.base + 'p{}\n', stop='\n[data-topic=oil]')
        self.assertEqual(new, old.replace(self.base, self.base + 'p{}\n'))
        for broken in (old + old, old.replace('[data-topic=oil]', 'body')):
            with self.assertRaises(ValueError):
                ui.embedded(broken, self.base, stop='\n[data-topic=oil]')

    def test_oil_page_styles_and_standalone_copy(self):
        project = ui.PROJECTS['oil']
        folder = project + '/src/pipeline/templates/'
        self.write(folder + 'oil.css', '.oil{}')
        backup = self.write(folder + 'topic.css', 'old')
        layouts = {'crude_oil_dashboard': 'dashboard', 'framework': 'framework',
                   'oil_data_inventory': 'inventory'}
        pages = {}
        for page, layout in layouts.items():
            self.write(folder + layout + '.css', '.' + layout + '{}')
            pages[layout] = self.write(project + '/output/' + page + '.html',
                '<style>' + self.base + 'old</style></head><main>正文</main><script>keep()</script>')
        self.command('--only', 'oil', '--sync')
        self.assertEqual(ui.read(backup), self.base)
        for layout, page in pages.items():
            expected = '<style>' + self.base + '\n.oil{}\n.' + layout + '{}'
            self.assertEqual(ui.read(page), expected + '</style></head><main>正文</main><script>keep()</script>')
        self.assertFalse(ui.plan(self.root, ['oil'])[1])
        self.write(folder + 'inventory.css', '')
        with self.assertRaisesRegex(ValueError, 'inventory.css'):
            ui.plan(self.root, ['oil'])

    def test_rates_sync_keeps_framework_and_data_page_styles_separate(self):
        project = ui.PROJECTS['rates'] + '/'
        folder = project + 'pipeline/'
        self.write(project + 'rates.css', '.theme{}')
        self.write(folder + 'styles.json',
                   '{"output/framework.html":["framework.css"],'
                   '"output/flows.html":["report.css","flows.css"]}')
        for name in ('framework', 'report', 'flows'):
            self.write(folder + name + '.css', '.' + name + '{}')
        head = '<style id="rates-ui">' + self.base
        tail = '</style></head><body><script>keep()</script></body>'
        frame = self.write(project + 'output/framework.html', head + 'old' + tail)
        flows = self.write(project + 'output/flows.html', head + 'old' + tail)
        self.command('--only', 'rates', '--sync')
        self.assertEqual(ui.read(self.root / folder / 'topic.css'), self.base)
        self.assertEqual(ui.read(frame), head + '\n.theme{}\n.framework{}' + tail)
        self.assertEqual(ui.read(flows), head + '\n.theme{}\n.report{}\n.flows{}' + tail)
        self.assertFalse(ui.plan(self.root, ['rates'])[1])
        self.write(folder + 'flows.css', '.flows{color:red}')
        self.assertEqual(set(ui.plan(self.root, ['rates'])[1]), {flows})

    def test_shipping_standalone_fallback_and_legacy_styles(self):
        project = ui.PROJECTS['shipping']
        self.write(project + '/src/weekly.css', '.weekly{}')
        self.write(project + '/src/weekly_sse.css', '.sse{}')
        self.write(project + '/src/weekly_series.css', '.series{}')
        backup = self.write(project + '/src/topic.css', 'outdated')
        for name in ('drewry', 'alphaliner', 'sse'):
            self.write(project + '/output/' + name + '-weekly.html',
                       '<style>.legacy{}' + self.base + '.old{}</style></head>report')
        self.command('--only', 'shipping', '--sync')
        self.assertEqual(ui.read(backup), self.base)
        for page in (self.root / project / 'output').glob('*.html'):
            layout = '.sse{}' if page.name == 'sse-weekly.html' else '.series{}'
            expected = '<style>.legacy{}' + self.base + '\n.weekly{}\n' + layout
            self.assertEqual(ui.read(page), expected + '\n</style></head>report')
        self.assertFalse(ui.plan(self.root, ['shipping'])[1])

    def test_cloud_only_replaces_css(self):
        project = ui.PROJECTS['cloud']
        original = '<style>[data-topic]{}</style></head><script>const model=1</script>'
        page = self.write(project + '/index.html', original)
        with patch.object(ui, 'cloud_css', return_value='[data-topic]{color:red}'):
            self.command('--sync', '--only', 'cloud')
        self.assertEqual(ui.read(page), original.replace('{}', '{color:red}'))
        self.assertFalse((page.parent / 'web/dist/index.html').exists())
