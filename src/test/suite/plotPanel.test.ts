import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { isSamePath } from '../../utils/pathKey';
import { PlotPanel, resolveSafeOutputUri } from '../../plotting/PlotPanel';

const SAMPLE_GRAPHML = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:y="http://www.yworks.com/xml/graphml">
  <key id="d0" for="node" yfiles.type="nodegraphics"/>
  <key id="d1" for="edge" yfiles.type="edgegraphics"/>
  <graph edgedefault="directed" id="G">
    <node id="n0">
      <data key="d0">
        <y:ShapeNode>
          <y:Fill color="#FFE9C7"/>
          <y:BorderStyle color="#999999" type="line" width="1"/>
          <y:Shape type="roundrectangle"/>
          <y:NodeLabel textColor="#000000">A</y:NodeLabel>
        </y:ShapeNode>
      </data>
    </node>
    <node id="n1">
      <data key="d0">
        <y:ShapeNode>
          <y:Fill color="#FFE9C7"/>
          <y:BorderStyle color="#999999" type="line" width="1"/>
          <y:Shape type="roundrectangle"/>
          <y:NodeLabel textColor="#000000">B</y:NodeLabel>
        </y:ShapeNode>
      </data>
    </node>
    <edge id="e0" source="n0" target="n1">
      <data key="d1">
        <y:PolyLineEdge>
          <y:LineStyle color="#999999" type="line" width="1"/>
          <y:Arrows source="none" target="standard"/>
        </y:PolyLineEdge>
      </data>
    </edge>
  </graph>
</graphml>
`;

const SAMPLE_REGULATORY_GRAPHML = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:y="http://www.yworks.com/xml/graphml">
  <key id="d0" for="node" yfiles.type="nodegraphics"/>
  <graph edgedefault="directed" id="G">
    <node id="n0">
      <data key="d0">
        <y:ShapeNode>
          <y:Fill color="#FFE9C7"/>
          <y:BorderStyle color="#999999" type="line" width="1"/>
          <y:Shape type="roundrectangle"/>
          <y:NodeLabel textColor="#000000">A()</y:NodeLabel>
        </y:ShapeNode>
      </data>
    </node>
    <node id="n1">
      <data key="d0">
        <y:ShapeNode>
          <y:Fill color="#CC99FF"/>
          <y:BorderStyle color="#999999" type="line" width="1"/>
          <y:Shape type="ellipse"/>
          <y:NodeLabel textColor="#000000"></y:NodeLabel>
        </y:ShapeNode>
      </data>
    </node>
    <node id="n2">
      <data key="d0">
        <y:ShapeNode>
          <y:Fill color="#CC99FF"/>
          <y:BorderStyle color="#999999" type="line" width="1"/>
          <y:Shape type="ellipse"/>
          <y:NodeLabel textColor="#000000"></y:NodeLabel>
        </y:ShapeNode>
      </data>
    </node>
  </graph>
</graphml>
`;

const SAMPLE_MODEL_BNGL = [
    'begin model',
    'begin reaction rules',
    'A() <-> B() kf, kr',
    'namedRule: B() -> C() k2',
    'end reaction rules',
    'end model',
    ''
].join('\n');

const SAMPLE_GDAT = [
    '# time A B',
    '0 1 2',
    '1 3 4',
    ''
].join('\n');

suite('PlotPanel', () => {
    let tmpDir: string;
    const leftoverTmpDirs: string[] = [];
    let modelPath: string;
    let graphmlPath: string;
    let gdatPath: string;
    let regulatoryGraphmlPath: string;
    let rulevizOperationGraphmlPath: string;
    let splitRulevizOperationGraphmlPath: string;
    let splitDualRulevizOperationGraphmlPath: string;
    let splitDualRulevizPatternGraphmlPath: string;

    suiteSetup(async function () {
        this.timeout(30_000);

        const ext = vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension');
        if (ext && !ext.isActive) {
            await ext.activate();
        }
    });

    setup(async () => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bngl-plotpanel-test-'));
        const contactMapDir = path.join(tmpDir, 'contactmap');
        const plotDir = path.join(tmpDir, 'plot');
        const regulatoryDir = path.join(tmpDir, 'regulatory');
        const rulevizDir = path.join(tmpDir, 'ruleviz');
        const splitRulevizDir = path.join(tmpDir, 'ruleviz_split');
        const splitDualRulevizDir = path.join(tmpDir, 'ruleviz_split_dual');

        [contactMapDir, plotDir, regulatoryDir, rulevizDir, splitRulevizDir, splitDualRulevizDir].forEach((dir) => {
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'test_model.bngl'), SAMPLE_MODEL_BNGL, 'utf8');
        });

        modelPath = path.join(contactMapDir, 'test_model.bngl');
        graphmlPath = path.join(contactMapDir, 'test_contactmap.graphml');
        fs.writeFileSync(graphmlPath, SAMPLE_GRAPHML, 'utf8');
        gdatPath = path.join(plotDir, 'test_model.gdat');
        fs.writeFileSync(gdatPath, SAMPLE_GDAT, 'utf8');
        regulatoryGraphmlPath = path.join(regulatoryDir, 'test_model_regulatory.graphml');
        fs.writeFileSync(regulatoryGraphmlPath, SAMPLE_REGULATORY_GRAPHML, 'utf8');
        rulevizOperationGraphmlPath = path.join(rulevizDir, 'test_model_ruleviz_operation.graphml');
        fs.writeFileSync(rulevizOperationGraphmlPath, SAMPLE_GRAPHML, 'utf8');
        splitRulevizOperationGraphmlPath = path.join(splitRulevizDir, 'test_model_ruleviz_operation__R1.graphml');
        fs.writeFileSync(splitRulevizOperationGraphmlPath, SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(path.join(splitRulevizDir, 'test_model_ruleviz_operation__reverse__R1.graphml'), SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(path.join(splitRulevizDir, 'test_model_ruleviz_operation_namedRule.graphml'), SAMPLE_GRAPHML, 'utf8');

        splitDualRulevizOperationGraphmlPath = path.join(splitDualRulevizDir, 'test_model_ruleviz_operation__R1.graphml');
        splitDualRulevizPatternGraphmlPath = path.join(splitDualRulevizDir, 'test_model_ruleviz_pattern__R1.graphml');
        fs.writeFileSync(splitDualRulevizOperationGraphmlPath, SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(path.join(splitDualRulevizDir, 'test_model_ruleviz_operation__reverse__R1.graphml'), SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(path.join(splitDualRulevizDir, 'test_model_ruleviz_operation_namedRule.graphml'), SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(splitDualRulevizPatternGraphmlPath, SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(path.join(splitDualRulevizDir, 'test_model_ruleviz_pattern__reverse__R1.graphml'), SAMPLE_GRAPHML, 'utf8');
        fs.writeFileSync(path.join(splitDualRulevizDir, 'test_model_ruleviz_pattern_namedRule.graphml'), SAMPLE_GRAPHML, 'utf8');
    });

    teardown(async () => {
        Array.from(PlotPanel.currentPanels.values()).forEach((panel) => panel.dispose());
        PlotPanel.currentPanels.clear();

        await vscode.commands.executeCommand('workbench.action.closeAllEditors');
        // Windows can hold file-watcher handles for a while after panels close. Try once here and
        // defer anything still locked to suiteTeardown, so cleanup never blocks or fails a test.
        try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
            leftoverTmpDirs.push(tmpDir);
        }
    });

    suiteTeardown(async function () {
        this.timeout(60_000);
        for (const dir of leftoverTmpDirs.splice(0)) {
            try {
                await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
            } catch (err) {
                // a leftover temp folder is harmless; never fail the suite over it
                console.warn(`Could not remove test folder ${dir}: ${err}`);
            }
        }
    });

    test('uses graph-specific titles and exposes layout/save controls for GraphML', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(graphmlPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = PlotPanel.getPanelForFile(graphmlPath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the explicit GraphML file');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        assert.strictEqual(panel.title, 'test_contactmap');

        const html = panel.webview.html;
        assert.match(html, /id="layout_select"/);
        assert.match(html, /Lock Layout/);
        assert.match(html, /Scale to Fit/);
        assert.match(html, /Night View/);
        assert.match(html, /Hide Components/);
        assert.match(html, /Hide Internal States/);
        assert.match(html, /Save PNG/);
        assert.match(html, /Save GraphML/);
        assert.doesNotMatch(html, /Delete Results/);
        assert.doesNotMatch(html, /Apply Layout/);
        assert.doesNotMatch(html, /Reset View/);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(graphmlPath),
            vscode.ViewColumn.One
        );
        assert.strictEqual(PlotPanel.currentPanels.size, 1, 'expected re-opening to reuse the existing panel');
    });

    test('uses source filenames for plot viewer titles and exposes plot/data toggle controls', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(gdatPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = PlotPanel.getPanelForFile(gdatPath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the GDAT file');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        assert.strictEqual(panel.title, 'test_model.gdat');

        const html = panel.webview.html;
        assert.match(html, /Output file/);
        assert.match(html, /test_model\.gdat/);
        assert.doesNotMatch(html, /id="plot_source_name"/);
        assert.match(html, /id="plot_view_plot_button"/);
        assert.match(html, /id="plot_view_data_button"/);
        assert.match(html, /id="plot_data_table"/);
    });

    test('uses a unified RuleViz title for the standalone browser and reuses one panel across pattern and operation split files', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(splitDualRulevizPatternGraphmlPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = Array.from(PlotPanel.currentPanels.values())[0] as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the split RuleViz GraphML files');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        assert.strictEqual(panel.title, 'test_model_ruleviz');

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(splitDualRulevizOperationGraphmlPath),
            vscode.ViewColumn.One
        );

        assert.strictEqual(PlotPanel.currentPanels.size, 1, 'expected split RuleViz pattern and operation files to share one panel');
    });

    test('can open a viewer for an explicit file without replacing the current model editor', async function () {
        this.timeout(15_000);

        const modelDoc = await vscode.workspace.openTextDocument(modelPath);
        const modelEditor = await vscode.window.showTextDocument(modelDoc, {
            preview: true,
            viewColumn: vscode.ViewColumn.One
        });

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(graphmlPath),
            modelEditor.viewColumn
        );

        const panelWrapper = PlotPanel.getPanelForFile(graphmlPath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the explicit GraphML file');
        // document.fileName uses Uri.fsPath, which lowercases the Windows drive letter
        assert.ok(isSamePath(vscode.window.activeTextEditor?.document.fileName ?? '', modelPath), 'expected the BNGL model editor to stay active');

        const openTextEditors = vscode.window.visibleTextEditors.map((editor) => editor.document.fileName);
        assert.ok(openTextEditors.some((fileName) => isSamePath(fileName, modelPath)), 'expected the BNGL model editor to remain open');
        assert.ok(!openTextEditors.includes(graphmlPath), 'expected the raw GraphML text editor not to be opened');
    });

    test('reports standalone regulatory graph metadata and BNGL rule text for regulatory GraphML', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(regulatoryGraphmlPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = PlotPanel.getPanelForFile(regulatoryGraphmlPath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the regulatory GraphML file');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        const postedMessages: any[] = [];
        const originalPostMessage = panel.webview.postMessage.bind(panel.webview);
        panel.webview.postMessage = ((message: any) => {
            postedMessages.push(message);
            return Promise.resolve(true);
        }) as typeof panel.webview.postMessage;

        try {
            await panelWrapper._send_figure_data();
        } finally {
            panel.webview.postMessage = originalPostMessage;
        }

        const networkMessage = postedMessages.find((message) => message.command === 'network');
        assert.ok(networkMessage, 'expected a network payload to be posted to the webview');
        assert.strictEqual(networkMessage.graphKind, 'regulatory');
        assert.strictEqual(networkMessage.standaloneGraphPaletteKind, 'regulatory');
        assert.strictEqual(networkMessage.regulatoryRuleBnglByLabel._R1, 'A() <-> B() kf, kr');
        assert.strictEqual(networkMessage.regulatoryRuleBnglByLabel._reverse__R1, 'A() <-> B() kf, kr');
        assert.strictEqual(networkMessage.regulatoryRuleBnglByLabel.namedRule, 'namedRule: B() -> C() k2');
    });

    test('reports standalone RuleViz metadata for operation GraphML', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(rulevizOperationGraphmlPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = PlotPanel.getPanelForFile(rulevizOperationGraphmlPath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the RuleViz GraphML file');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        const postedMessages: any[] = [];
        const originalPostMessage = panel.webview.postMessage.bind(panel.webview);
        panel.webview.postMessage = ((message: any) => {
            postedMessages.push(message);
            return Promise.resolve(true);
        }) as typeof panel.webview.postMessage;

        try {
            await panelWrapper._send_figure_data();
        } finally {
            panel.webview.postMessage = originalPostMessage;
        }

        const networkMessage = postedMessages.find((message) => message.command === 'network');
        assert.ok(networkMessage, 'expected a network payload to be posted to the webview');
        assert.strictEqual(networkMessage.graphKind, 'ruleviz_operation');
        assert.strictEqual(networkMessage.standaloneGraphPaletteKind, 'ruleviz_operation');
    });

    test('bundles standalone split RuleViz operation outputs into an ordered browser payload', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(splitRulevizOperationGraphmlPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = Array.from(PlotPanel.currentPanels.values())[0] as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the split RuleViz GraphML files');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        const postedMessages: any[] = [];
        const originalPostMessage = panel.webview.postMessage.bind(panel.webview);
        panel.webview.postMessage = ((message: any) => {
            postedMessages.push(message);
            return Promise.resolve(true);
        }) as typeof panel.webview.postMessage;

        try {
            await panelWrapper._send_figure_data();
        } finally {
            panel.webview.postMessage = originalPostMessage;
        }

        const browserMessage = postedMessages.find((message) => message.command === 'ruleviz-browser');
        assert.ok(browserMessage, 'expected a standalone RuleViz browser payload to be posted to the webview');
        assert.strictEqual(browserMessage.graphKind, 'ruleviz');
        assert.strictEqual(browserMessage.standaloneGraphPaletteKind, 'ruleviz');
        assert.strictEqual(browserMessage.initialView, 'operation');
        assert.strictEqual(browserMessage.views.operation.rows.length, 3);
        assert.strictEqual(browserMessage.views.operation.rows[0].displayLabel, '_R1');
        assert.strictEqual(browserMessage.views.operation.rows[0].bnglText, 'A() <-> B() kf, kr');
        assert.strictEqual(browserMessage.views.operation.rows[1].displayLabel, '_reverse__R1');
        assert.strictEqual(browserMessage.views.operation.rows[1].bnglText, 'A() <-> B() kf, kr');
        assert.strictEqual(browserMessage.views.operation.rows[2].displayLabel, 'namedRule');
        assert.strictEqual(browserMessage.views.operation.rows[2].bnglText, 'namedRule: B() -> C() k2');
        assert.strictEqual(browserMessage.views.pattern, undefined);
    });

    test('defaults dual-view standalone RuleViz browser to pattern even when opened from an operation GraphML', async function () {
        this.timeout(15_000);

        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(splitDualRulevizOperationGraphmlPath),
            vscode.ViewColumn.One
        );

        const panelWrapper = Array.from(PlotPanel.currentPanels.values())[0] as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the dual-view split RuleViz GraphML files');

        const panel = panelWrapper._panel as vscode.WebviewPanel;
        const postedMessages: any[] = [];
        const originalPostMessage = panel.webview.postMessage.bind(panel.webview);
        panel.webview.postMessage = ((message: any) => {
            postedMessages.push(message);
            return Promise.resolve(true);
        }) as typeof panel.webview.postMessage;

        try {
            await panelWrapper._send_figure_data();
        } finally {
            panel.webview.postMessage = originalPostMessage;
        }

        const browserMessage = postedMessages.find((message) => message.command === 'ruleviz-browser');
        assert.ok(browserMessage, 'expected a dual-view standalone RuleViz browser payload to be posted to the webview');
        assert.strictEqual(browserMessage.graphKind, 'ruleviz');
        assert.strictEqual(browserMessage.standaloneGraphPaletteKind, 'ruleviz');
        assert.strictEqual(browserMessage.initialView, 'pattern');
        assert.strictEqual(browserMessage.views.operation.rows.length, 3);
        assert.strictEqual(browserMessage.views.pattern.rows.length, 3);
        assert.strictEqual(browserMessage.views.pattern.rows[0].displayLabel, '_R1');
        assert.strictEqual(browserMessage.views.pattern.rows[0].bnglText, 'A() <-> B() kf, kr');
        assert.strictEqual(browserMessage.views.pattern.rows[1].displayLabel, '_reverse__R1');
        assert.strictEqual(browserMessage.views.pattern.rows[1].bnglText, 'A() <-> B() kf, kr');
        assert.strictEqual(browserMessage.views.pattern.rows[2].displayLabel, 'namedRule');
        assert.strictEqual(browserMessage.views.pattern.rows[2].bnglText, 'namedRule: B() -> C() k2');
    });

    function capturePlotMessages(panelWrapper: any): { messages: any[]; restore: () => void } {
        const webview = (panelWrapper._panel as vscode.WebviewPanel).webview;
        const messages: any[] = [];
        const originalPostMessage = webview.postMessage.bind(webview);
        webview.postMessage = ((message: any) => {
            messages.push(message);
            return Promise.resolve(true);
        }) as typeof webview.postMessage;
        return {
            messages,
            restore: () => {
                if (!panelWrapper._disposed) {
                    webview.postMessage = originalPostMessage;
                }
            }
        };
    }

    async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            if (predicate()) {
                return true;
            }
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return predicate();
    }

    function delay(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    interface FakeWatcher {
        pattern: vscode.GlobPattern;
        disposed: boolean;
        fireChange(uri: vscode.Uri): void;
        fireCreate(uri: vscode.Uri): void;
    }

    // Open a plot whose file watcher is a fake that the test fires by hand. VS Code's real watcher
    // starts asynchronously and, on a busy CI machine, can miss writes made soon after the panel
    // opens; with the fake, these tests exercise only the panel's own refresh logic.
    function openPlotWithFakeWatcher(filePath: string): { panelWrapper: any; watcher: FakeWatcher } {
        const workspace = vscode.workspace as unknown as {
            createFileSystemWatcher: typeof vscode.workspace.createFileSystemWatcher;
        };
        const originalCreateWatcher = workspace.createFileSystemWatcher;
        const watchers: FakeWatcher[] = [];
        workspace.createFileSystemWatcher = ((pattern: vscode.GlobPattern) => {
            const onDidChange = new vscode.EventEmitter<vscode.Uri>();
            const onDidCreate = new vscode.EventEmitter<vscode.Uri>();
            const onDidDelete = new vscode.EventEmitter<vscode.Uri>();
            const fake: FakeWatcher = {
                pattern,
                disposed: false,
                fireChange: (uri) => onDidChange.fire(uri),
                fireCreate: (uri) => onDidCreate.fire(uri),
            };
            watchers.push(fake);
            return {
                ignoreCreateEvents: false,
                ignoreChangeEvents: false,
                ignoreDeleteEvents: false,
                onDidChange: onDidChange.event,
                onDidCreate: onDidCreate.event,
                onDidDelete: onDidDelete.event,
                dispose: () => {
                    fake.disposed = true;
                    onDidChange.dispose();
                    onDidCreate.dispose();
                    onDidDelete.dispose();
                },
            } as vscode.FileSystemWatcher;
        }) as typeof vscode.workspace.createFileSystemWatcher;
        try {
            // PlotPanel creates its watcher synchronously, so no other code runs while the fake is in place
            PlotPanel.create(
                vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
                vscode.Uri.file(filePath),
                vscode.ViewColumn.One
            );
        } finally {
            workspace.createFileSystemWatcher = originalCreateWatcher;
        }
        const panelWrapper = PlotPanel.getPanelForFile(filePath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the data file');
        assert.strictEqual(watchers.length, 1, 'expected the panel to watch its data file');
        return { panelWrapper, watcher: watchers[0] };
    }

    const isPlotUpdateWithRows = (rows: number) => (message: any) => message.command === 'plot'
        && message.update === true
        && Array.isArray(message.data[0])
        && message.data[0].length === rows;

    test('resends the full data when the data file grows after the plot opens', async function () {
        this.timeout(15_000);

        // simulate BNG still writing: only the header and first row exist when the panel opens
        fs.writeFileSync(gdatPath, '# time A B\n0 1 2\n', 'utf8');
        const { panelWrapper, watcher } = openPlotWithFakeWatcher(gdatPath);

        // the panel watches its own data file and nothing else
        const pattern = watcher.pattern as vscode.RelativePattern;
        assert.ok(isSamePath(pattern.baseUri.fsPath, path.dirname(gdatPath)), `unexpected watch folder ${pattern.baseUri.fsPath}`);
        assert.strictEqual(pattern.pattern, path.basename(gdatPath));

        const { messages, restore } = capturePlotMessages(panelWrapper);
        try {
            panelWrapper._webviewReady = true;
            await panelWrapper._send_figure_data();
            const initial = messages.find((message) => message.command === 'plot');
            assert.ok(initial, 'expected an initial plot payload');
            assert.strictEqual(initial.update, false);
            assert.deepStrictEqual(initial.data[0], ['0']);

            fs.appendFileSync(gdatPath, '1 3 4\n', 'utf8');
            fs.appendFileSync(gdatPath, '2 5 6\n', 'utf8');
            watcher.fireChange(vscode.Uri.file(gdatPath));

            const hasAllRows = isPlotUpdateWithRows(3);
            const sawUpdate = await waitFor(() => messages.some(hasAllRows), 5_000);
            assert.ok(sawUpdate, `expected an update with all 3 rows, got ${JSON.stringify(messages)}`);
            const update = messages.filter(hasAllRows).pop();
            assert.deepStrictEqual(update.names, ['time', 'A', 'B']);
            assert.deepStrictEqual(update.data, [['0', '1', '2'], ['1', '3', '5'], ['2', '4', '6']]);

            // the panel also refreshes on create events, e.g. when the data file is deleted and written again
            fs.writeFileSync(gdatPath, '# time A B\n0 1 2\n1 3 4\n2 5 6\n3 7 8\n', 'utf8');
            watcher.fireCreate(vscode.Uri.file(gdatPath));
            const sawCreateUpdate = await waitFor(() => messages.some(isPlotUpdateWithRows(4)), 5_000);
            assert.ok(sawCreateUpdate, `expected an update with all 4 rows after a create event, got ${JSON.stringify(messages)}`);
        } finally {
            restore();
        }
    });

    test('picks up changes to the data file through the VS Code file watcher', async function () {
        this.timeout(30_000);

        fs.writeFileSync(gdatPath, '# time A B\n0 1 2\n', 'utf8');
        PlotPanel.create(
            vscode.extensions.getExtension('BioNetGen-ext.biontegen-vscode-extension')!.extensionUri,
            vscode.Uri.file(gdatPath),
            vscode.ViewColumn.One
        );
        const panelWrapper = PlotPanel.getPanelForFile(gdatPath) as any;
        assert.ok(panelWrapper, 'expected a PlotPanel instance for the GDAT file');

        const { messages, restore } = capturePlotMessages(panelWrapper);
        // a refresh that includes at least one appended row
        const isGrownUpdate = (message: any) => message.command === 'plot'
            && message.update === true
            && Array.isArray(message.data[0])
            && message.data[0].length >= 2;
        try {
            panelWrapper._webviewReady = true;

            // The real watcher starts asynchronously and can take seconds on a busy CI machine,
            // missing any write made before then. Rather than guess how long to wait, keep appending
            // rows, spaced further apart than the refresh debounce, until a refresh arrives.
            let rowCount = 1;
            const deadline = Date.now() + 20_000;
            while (!messages.some(isGrownUpdate) && Date.now() < deadline) {
                fs.appendFileSync(gdatPath, `${rowCount} ${2 * rowCount + 1} ${2 * rowCount + 2}\n`, 'utf8');
                rowCount++;
                await waitFor(() => messages.some(isGrownUpdate), 1_000);
            }
            const update = messages.find(isGrownUpdate);
            assert.ok(update, `expected a refresh within 20 s of appending to the data file (${rowCount} rows written)`);

            // the refresh resends every row in the file, not just the new ones
            const rows: number = update.data[0].length;
            const column = (valueAt: (row: number) => number) => Array.from({ length: rows }, (_, row) => String(valueAt(row)));
            assert.deepStrictEqual(update.names, ['time', 'A', 'B']);
            assert.deepStrictEqual(update.data, [column((row) => row), column((row) => 2 * row + 1), column((row) => 2 * row + 2)]);
        } finally {
            restore();
        }
    });

    test('coalesces bursts of file changes into one refresh and stops after dispose', async function () {
        this.timeout(15_000);

        const { panelWrapper, watcher } = openPlotWithFakeWatcher(gdatPath);
        const dataUri = vscode.Uri.file(gdatPath);

        const originalDebounce = PlotPanel.refreshDebounceMs;
        PlotPanel.refreshDebounceMs = 100;
        const { messages, restore } = capturePlotMessages(panelWrapper);
        const updates = () => messages.filter((message) => message.command === 'plot' && message.update === true);
        try {
            panelWrapper._webviewReady = true;
            watcher.fireChange(dataUri);
            watcher.fireChange(dataUri);
            watcher.fireChange(dataUri);
            const sawRefresh = await waitFor(() => updates().length >= 1, 5_000);
            assert.ok(sawRefresh, 'expected a refresh after the debounce interval');
            // give an uncoalesced burst time to send a second refresh
            await delay(300);
            assert.strictEqual(updates().length, 1, `expected the burst to be coalesced into one refresh, got ${updates().length}`);
            assert.strictEqual(updates()[0].data[0].length, 2);

            watcher.fireChange(dataUri);
            panelWrapper.dispose();
            assert.ok(watcher.disposed, 'expected dispose to stop watching the data file');
            await delay(300);
            assert.strictEqual(updates().length, 1, 'expected no refresh after dispose');
        } finally {
            PlotPanel.refreshDebounceMs = originalDebounce;
            restore();
        }
    });
});

suite('resolveSafeOutputUri', () => {
    const folder = vscode.Uri.file(path.join(os.tmpdir(), 'bngl-output'));

    test('accepts a plain filename and keeps it under the folder', () => {
        const uri = resolveSafeOutputUri(folder, 'figure.png');
        assert.ok(uri, 'expected a plain filename to resolve');
        assert.strictEqual(uri!.fsPath, path.join(folder.fsPath, 'figure.png'));
    });

    test('rejects parent-directory traversal in the filename', () => {
        assert.strictEqual(resolveSafeOutputUri(folder, '../escape.png'), undefined);
        assert.strictEqual(resolveSafeOutputUri(folder, '../../etc/passwd'), undefined);
    });

    test('rejects path separators, absolute paths, and traversal tokens', () => {
        assert.strictEqual(resolveSafeOutputUri(folder, 'sub/figure.png'), undefined);
        assert.strictEqual(resolveSafeOutputUri(folder, path.join(os.tmpdir(), 'abs.png')), undefined);
        assert.strictEqual(resolveSafeOutputUri(folder, '..'), undefined);
        assert.strictEqual(resolveSafeOutputUri(folder, '.'), undefined);
        assert.strictEqual(resolveSafeOutputUri(folder, ''), undefined);
    });
});
