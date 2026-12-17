import re
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

from server import Handler


class PublicAssetsTests(unittest.TestCase):
    def test_page_dependencies_are_served_but_private_paths_stay_blocked(self):
        class QuietHandler(Handler):
            def log_message(self, *_):
                pass

        server = ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{server.server_port}'
        root = Path(__file__).resolve().parent.parent
        try:
            page = (root / 'index.html').read_text(encoding='utf-8')
            scripts = [s for s in re.findall(r'<script[^>]+src="([^"]+)"', page) if not s.startswith('https:')]
            script_paths = [s.split('?')[0] for s in scripts]
            self.assertIn('market-brief.js', script_paths)
            self.assertIn('day-map.js', script_paths)
            self.assertIn('marker-details.js', script_paths)
            self.assertIn('reversal-context.js', script_paths)
            self.assertIn('reversal-chart.js', script_paths)
            for script in scripts:
                with self.subTest(script=script), urllib.request.urlopen(base + '/' + script) as response:
                    self.assertEqual(response.status, 200)
                    self.assertEqual(response.read(), (root / script.split('?')[0]).read_bytes())
            for name in ['llms.txt', 'gold-ai-guide.txt']:
                with self.subTest(guide=name), urllib.request.urlopen(base + '/' + name) as response:
                    self.assertEqual(response.status, 200)
                    self.assertEqual(response.headers.get_content_type(), 'text/plain')
                    body = response.read()
                    self.assertEqual(body, (root / name).read_bytes())
                    self.assertIn('GOLD', body.decode('utf-8'))
            for private in ['/.runtime/test.json', '/.git/config', '/AGENTS.md', '/%2e%2e/AGENTS.md', '/SHA256SUMS.txt']:
                with self.subTest(private=private), self.assertRaises(urllib.error.HTTPError) as error:
                    urllib.request.urlopen(base + private)
                self.assertEqual(error.exception.code, 404)
                error.exception.close()
            import json
            meta = json.loads((root / 'downloads/mt5-latest.json').read_text(encoding='utf-8'))
            for name in ['mt5.html', 'downloads/mt5-latest.json', 'downloads/' + meta['file']]:
                with self.subTest(download=name), urllib.request.urlopen(base + '/' + name) as response:
                    self.assertEqual(response.read(), (root / name).read_bytes())
            import hashlib
            import io
            import zipfile
            home = json.loads((root / 'downloads/mt5-home-latest.json').read_text(encoding='utf-8'))
            self.assertFalse(home['emailBridgeIncluded'])
            self.assertIn('href="mt5.html#home"', page)
            with urllib.request.urlopen(base + '/downloads/' + home['file']) as response:
                archive = response.read()
            self.assertEqual(hashlib.sha256(archive).hexdigest(), home['sha256'])
            self.assertEqual(len(archive), home['bytes'])
            with zipfile.ZipFile(io.BytesIO(archive)) as package:
                manifest = json.loads(package.read('manifest.json'))
                self.assertEqual(manifest['version'], home['version'])
                self.assertEqual(set(package.namelist()), set(manifest['files']) | {'manifest.json'})
                for name, digest in manifest['files'].items():
                    self.assertEqual(hashlib.sha256(package.read(name)).hexdigest(), digest)
                self.assertEqual(manifest['files']['MultiAnalyzerGoldHome.ex5'], home['compiledSha256'])
                self.assertEqual(package.read('gold-ai-guide.txt').decode('utf-8'), (root / 'gold-ai-guide.txt').read_text(encoding='utf-8'))
                self.assertIn('EARLY_M3_RECOVERY_SPEC.md', manifest['files'])
                self.assertIn('EARLY_M3_FOCUS_SPEC.md', manifest['files'])
                self.assertIn('EARLY_M3_PRICE_SPEC.md', manifest['files'])
                self.assertEqual(home['optionalSignalSpec'], 'early-dual-v5')
                self.assertEqual(home['watchSpec'], 'm3-watch-v1')
                self.assertFalse(home['watchDefaults']['reviewPopupsOnly'])
                self.assertEqual(home['focusSpec'], 'm3-focus-v1')
                self.assertFalse(home['focusDefaults']['enabled'])
                for name in ['MAM3Watch.mqh', 'MAEarlyDualCore.mqh', 'MAM3Focus.mqh', 'MAEarlyDualView.mqh', 'MAEarlyWavePaint.mqh', 'MultiAnalyzerGoldHome.mq5']:
                    self.assertEqual(package.read(name).decode('utf-8'), (root / 'mt5' / 'home' / name).read_text(encoding='utf-8'))
            with urllib.request.urlopen(base + '/downloads/mt5-home-latest.json') as response:
                self.assertEqual(json.load(response), home)
            with urllib.request.urlopen(base + '/downloads/mt5-session-vwap-latest.json') as response:
                vwap = json.load(response)
            with urllib.request.urlopen(base + '/mt5.html') as response:
                downloads = response.read().decode('utf-8')
            self.assertIn('XM向け・最新配布', downloads)
            self.assertIn(f'href="downloads/{home["file"]}"', downloads)
            self.assertIn(f'href="downloads/{vwap["file"]}"', downloads)
            with urllib.request.urlopen(base + '/downloads/' + vwap['file']) as response:
                archive = response.read()
            self.assertEqual(hashlib.sha256(archive).hexdigest(), vwap['sha256'])
            self.assertEqual(len(archive), vwap['bytes'])
            with zipfile.ZipFile(io.BytesIO(archive)) as package:
                manifest = json.loads(package.read('manifest.json'))
                self.assertEqual(manifest['version'], vwap['version'])
                self.assertIn('MultiAnalyzerSessionVWAP.ex5', manifest['files'])
                self.assertEqual(set(package.namelist()), set(manifest['files']) | {'manifest.json'})
                for name, digest in manifest['files'].items():
                    self.assertEqual(hashlib.sha256(package.read(name)).hexdigest(), digest)
            for private in ['/downloads/other.zip', '/downloads/MultiAnalyzerGoldHome-1.0.0-home.999.zip', '/downloads/../.runtime/test.json', '/mt5/MultiAnalyzerGold.log']:
                with self.subTest(private=private), self.assertRaises(urllib.error.HTTPError) as error:
                    urllib.request.urlopen(base + private)
                self.assertEqual(error.exception.code, 404)
                error.exception.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=3)


if __name__ == '__main__':
    unittest.main()
