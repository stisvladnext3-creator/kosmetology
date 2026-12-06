#!/usr/bin/env python3
"""Build a PHP hosting archive with the site's shared assets and defaults."""

import argparse
import json
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SKIP = {'config.php', 'install-key.php', '.install.lock'}


def bundled_content():
    command = '''
        import { cleanContent } from './src/content.js';
        import { initialContent } from './src/initial-content.js';
        import * as schema from './public/editor-schema.js';
        process.stdout.write(JSON.stringify({ seed: cleanContent(initialContent), schema }));
    '''
    output = subprocess.check_output(['node', '--input-type=module', '-e', command], cwd=ROOT)
    json.loads(output)
    return output


def archive_files():
    for source, prefix in [('php', ''), ('public', ''), ('src/admin', 'app/admin/')]:
        directory = ROOT / source
        for path in sorted(directory.rglob('*')):
            if path.is_file() and path.name not in SKIP:
                yield prefix + path.relative_to(directory).as_posix(), path.read_bytes()
    yield 'app/site-data.json', bundled_content()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?', default=ROOT / 'kosmetology-php.zip')
    output = parser.parse_args().output
    with ZipFile(output, 'w') as archive:
        for name, content in archive_files():
            entry = ZipInfo(name, date_time=(2025, 1, 1, 0, 0, 0))
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, content, compress_type=ZIP_DEFLATED, compresslevel=8)
    print(output)


if __name__ == '__main__':
    main()
