import * as vscode from 'vscode';
import * as https from 'https';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

// While the extension is not on the Visual Studio Marketplace, VS Code cannot update it.
// This module checks the GitHub releases instead and offers to install a newer .vsix.

export const RELEASES_API_URL = 'https://api.github.com/repos/RuleWorld/BNG_vscode_extension/releases/latest';
export const RELEASES_PAGE_URL = 'https://github.com/RuleWorld/BNG_vscode_extension/releases';

const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const LAST_CHECK_KEY = 'bng.updateCheck.lastCheck';
const SKIPPED_VERSION_KEY = 'bng.updateCheck.skippedVersion';

export interface ReleaseAsset {
    name: string;
    browser_download_url: string;
    size?: number;
    digest?: string | null;
}

export interface ReleaseInfo {
    tag_name: string;
    html_url: string;
    draft?: boolean;
    prerelease?: boolean;
    assets: ReleaseAsset[];
}

/** Parse "v0.8.5" or "0.8.5" into [0, 8, 5]. Returns undefined for anything else, including pre-release tags. */
export function parseVersion(version: string): number[] | undefined {
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
    if (!match) {
        return undefined;
    }
    return match.slice(1, 4).map(Number);
}

/** True when `latest` is a strictly higher release version than `current`. */
export function isNewerVersion(latest: string, current: string): boolean {
    const a = parseVersion(latest);
    const b = parseVersion(current);
    if (!a || !b) {
        return false;
    }
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) {
            return a[i] > b[i];
        }
    }
    return false;
}

/** The release's .vsix asset, if it has exactly one. */
export function pickVsixAsset(assets: ReleaseAsset[]): ReleaseAsset | undefined {
    const vsix = assets.filter((asset) => asset.name.toLowerCase().endsWith('.vsix'));
    return vsix.length === 1 ? vsix[0] : undefined;
}

/** The hex SHA-256 from a GitHub asset digest such as "sha256:abc...", or undefined. */
export function parseSha256Digest(digest: string | null | undefined): string | undefined {
    const match = /^sha256:([0-9a-f]{64})$/i.exec(digest ?? '');
    return match ? match[1].toLowerCase() : undefined;
}

function httpsGet(url: string, accept: string, redirects = 0): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const request = https.get(url, {
            headers: { 'User-Agent': 'BioNetGen-VSCode-Extension', Accept: accept },
            timeout: REQUEST_TIMEOUT_MS,
        }, (response) => {
            const status = response.statusCode ?? 0;
            const location = response.headers.location;
            if (status >= 300 && status < 400 && location) {
                response.resume();
                if (redirects >= MAX_REDIRECTS) {
                    reject(new Error('Too many redirects'));
                    return;
                }
                const next = new URL(location, url);
                if (next.protocol !== 'https:') {
                    reject(new Error(`Refusing non-HTTPS redirect to ${next.origin}`));
                    return;
                }
                httpsGet(next.toString(), accept, redirects + 1).then(resolve, reject);
                return;
            }
            if (status !== 200) {
                response.resume();
                reject(new Error(`HTTP ${status} from ${new URL(url).host}`));
                return;
            }
            const chunks: Buffer[] = [];
            response.on('data', (chunk: Buffer) => chunks.push(chunk));
            response.on('end', () => resolve(Buffer.concat(chunks)));
            response.on('error', reject);
        });
        request.on('timeout', () => request.destroy(new Error('Request timed out')));
        request.on('error', reject);
    });
}

async function fetchLatestRelease(): Promise<ReleaseInfo> {
    const body = await httpsGet(RELEASES_API_URL, 'application/vnd.github+json');
    return JSON.parse(body.toString('utf8')) as ReleaseInfo;
}

async function downloadAndInstall(
    context: vscode.ExtensionContext,
    release: ReleaseInfo,
    version: string,
    channel?: vscode.OutputChannel,
): Promise<void> {
    const asset = pickVsixAsset(release.assets);
    if (!asset) {
        throw new Error('The release has no single .vsix file');
    }

    const data = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `Downloading BioNetGen extension ${version} ...` },
        () => httpsGet(asset.browser_download_url, 'application/octet-stream'),
    );

    if (asset.size !== undefined && data.length !== asset.size) {
        throw new Error(`Downloaded ${data.length} bytes, expected ${asset.size}`);
    }
    const expectedSha = parseSha256Digest(asset.digest);
    if (expectedSha) {
        const actualSha = crypto.createHash('sha256').update(data).digest('hex');
        if (actualSha !== expectedSha) {
            throw new Error('The downloaded file does not match the SHA-256 published with the release');
        }
    }

    const dir = context.globalStorageUri.fsPath;
    await fs.promises.mkdir(dir, { recursive: true });
    const vsixPath = path.join(dir, path.basename(asset.name));
    await fs.promises.writeFile(vsixPath, data);
    channel?.appendLine(`Downloaded ${asset.name} (${data.length} bytes${expectedSha ? ', SHA-256 verified' : ''}).`);

    try {
        await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(vsixPath));
    } finally {
        fs.promises.unlink(vsixPath).catch(() => undefined);
    }

    const reload = await vscode.window.showInformationMessage(
        `BioNetGen extension ${version} is installed. Reload the window to start using it.`,
        'Reload Window',
    );
    if (reload === 'Reload Window') {
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
}

/**
 * Check GitHub for a newer release and offer to install it.
 * Automatic checks run at most once a day, respect `bngl.general.check_for_updates`, stay silent on errors
 * and skip a version the user chose to skip. A manual check (the command) always runs and reports the result.
 */
export async function checkForUpdates(
    context: vscode.ExtensionContext,
    options: { manual: boolean; channel?: vscode.OutputChannel },
): Promise<void> {
    const { manual, channel } = options;
    const config = vscode.workspace.getConfiguration('bngl');

    if (!manual) {
        if (!config.get<boolean>('general.check_for_updates', true)) {
            return;
        }
        const lastCheck = context.globalState.get<number>(LAST_CHECK_KEY, 0);
        if (Date.now() - lastCheck < CHECK_INTERVAL_MS) {
            return;
        }
    }

    const current: string = context.extension.packageJSON.version;
    let release: ReleaseInfo;
    try {
        release = await fetchLatestRelease();
        await context.globalState.update(LAST_CHECK_KEY, Date.now());
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        channel?.appendLine(`Update check failed: ${message}`);
        if (manual) {
            vscode.window.showWarningMessage(`Could not check for BioNetGen extension updates: ${message}`);
        }
        return;
    }

    const latest = release.tag_name.replace(/^v/, '');
    if (release.draft || release.prerelease || !isNewerVersion(latest, current)) {
        if (manual) {
            vscode.window.showInformationMessage(`The BioNetGen extension is up to date (version ${current}).`);
        }
        return;
    }

    if (!manual && context.globalState.get<string>(SKIPPED_VERSION_KEY) === latest) {
        return;
    }

    const canInstall = pickVsixAsset(release.assets) !== undefined;
    const actions = canInstall
        ? ['Install', 'Release Notes', 'Skip This Version']
        : ['Release Notes', 'Skip This Version'];
    const choice = await vscode.window.showInformationMessage(
        `BioNetGen extension ${latest} is available (you have ${current}).`,
        ...actions,
    );

    if (choice === 'Install') {
        try {
            await downloadAndInstall(context, release, latest, channel);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            channel?.appendLine(`Update install failed: ${message}`);
            const open = await vscode.window.showErrorMessage(
                `Could not install BioNetGen extension ${latest}: ${message}`,
                'Open Releases Page',
            );
            if (open) {
                await vscode.env.openExternal(vscode.Uri.parse(release.html_url || RELEASES_PAGE_URL));
            }
        }
    } else if (choice === 'Release Notes') {
        await vscode.env.openExternal(vscode.Uri.parse(release.html_url || RELEASES_PAGE_URL));
    } else if (choice === 'Skip This Version') {
        await context.globalState.update(SKIPPED_VERSION_KEY, latest);
    }
}
