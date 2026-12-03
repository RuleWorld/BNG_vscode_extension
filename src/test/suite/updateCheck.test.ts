import * as assert from 'assert';
import { isNewerVersion, parseSha256Digest, parseVersion, pickVsixAsset } from '../../utils/updateCheck';

suite('Update check', () => {
    test('parseVersion accepts release tags with or without a leading v', () => {
        assert.deepStrictEqual(parseVersion('v0.8.5'), [0, 8, 5]);
        assert.deepStrictEqual(parseVersion('0.10.12'), [0, 10, 12]);
        assert.strictEqual(parseVersion('0.9.0-beta.1'), undefined);
        assert.strictEqual(parseVersion('latest'), undefined);
    });

    test('isNewerVersion compares numerically, part by part', () => {
        assert.ok(isNewerVersion('0.8.6', '0.8.5'));
        assert.ok(isNewerVersion('v0.10.0', '0.9.9'));
        assert.ok(isNewerVersion('1.0.0', '0.99.99'));
        assert.ok(!isNewerVersion('0.8.5', '0.8.5'));
        assert.ok(!isNewerVersion('0.8.4', '0.8.5'));
        assert.ok(!isNewerVersion('0.9.0-rc1', '0.8.5'), 'pre-release tags are never offered');
        assert.ok(!isNewerVersion('garbage', '0.8.5'));
    });

    test('pickVsixAsset needs exactly one .vsix', () => {
        const vsix = { name: 'biontegen-vscode-extension-0.8.6.vsix', browser_download_url: 'https://example.invalid/a.vsix' };
        const notes = { name: 'notes.txt', browser_download_url: 'https://example.invalid/notes.txt' };
        assert.strictEqual(pickVsixAsset([notes, vsix]), vsix);
        assert.strictEqual(pickVsixAsset([notes]), undefined);
        assert.strictEqual(pickVsixAsset([vsix, { ...vsix, name: 'other.VSIX' }]), undefined);
    });

    test('parseSha256Digest reads GitHub asset digests', () => {
        const hex = 'ecefaaa87165f59415dab29de87cdd9e991abed332d099aa1ca72042199422f6';
        assert.strictEqual(parseSha256Digest(`sha256:${hex}`), hex);
        assert.strictEqual(parseSha256Digest(`sha256:${hex.toUpperCase()}`), hex);
        assert.strictEqual(parseSha256Digest(null), undefined);
        assert.strictEqual(parseSha256Digest('sha1:abc'), undefined);
    });
});
