import { App, Plugin, PluginSettingTab, Setting, TFile, Notice, Modal, SuggestModal, Menu, MenuItem } from 'obsidian';

const FILE_EXPLORER_TYPE = 'file-explorer';

interface ExportNotesSettings {
	targetFolderName: string;
	includeLinkedNotes: boolean;
	autoZip: boolean;
}

const DEFAULT_SETTINGS: ExportNotesSettings = {
	targetFolderName: 'Exported_Vault',
	includeLinkedNotes: false,
	autoZip: false
}

export default class ExportNotesPlugin extends Plugin {
	settings: ExportNotesSettings;

	async onload() {
		await this.loadSettings();

		// Add command to export current file
		this.addCommand({
			id: 'export-current-note-with-attachments',
			name: 'Export current note with attachments',
			callback: () => this.exportCurrentNote(),
		});

		// Add command to export selected files from file explorer
		this.addCommand({
			id: 'export-selected-notes-with-attachments',
			name: 'Export selected notes with attachments',
			checkCallback: (checking: boolean) => {
				const selectedFiles = this.getSelectedFiles();
				if (checking) {
					return selectedFiles.length > 0;
				}
				if (selectedFiles.length === 0) {
					new Notice('No files selected in file explorer.');
					return false;
				}
				this.exportSelectedNotes();
				return true;
			}
		});

		// Add context menu item for files
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file, source) => {
			if (file instanceof TFile && source === 'file-explorer') {
				menu.addItem((item) => {
					item
						.setTitle('Export note with attachments')
						.setIcon('download')
						.onClick(() => this.exportNotes([file]));
				});
			}
		}));

		// Add command for file selection modal
		this.addCommand({
			id: 'export-with-file-selection',
			name: 'Export with file selection',
			callback: () => {
				const modal = new FileSelectionModal(this.app, this);
				modal.open();
			}
		});

		// Add settings tab
		this.addSettingTab(new ExportNotesSettingTab(this.app, this));
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	private async ensureDirectoryForFile(targetPath: string) {
		const vault = this.app.vault;
		const dirPath = targetPath.replace(/\/[^\/]+$/, '');
		if (dirPath && dirPath !== targetPath) {
			try {
				await vault.adapter.mkdir(dirPath);
			} catch (e) {
				// Directory may already exist, ignore
			}
		}
	}

	async exportCurrentNote() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) {
			new Notice('No active file.');
			return;
		}
		await this.exportNotes([activeFile]);
	}

	async exportSelectedNotes() {
		const selectedFiles = this.getSelectedFiles();
		if (selectedFiles.length === 0) {
			new Notice('No files selected in file explorer.');
			return;
		}
		await this.exportNotes(selectedFiles);
	}

	private getSelectedFiles(): TFile[] {
		const leaves = this.app.workspace.getLeavesOfType(FILE_EXPLORER_TYPE);
		if (leaves.length === 0) return [];
		const fileExplorer = leaves[0].view;
		if (!fileExplorer) return [];
		const tree = (fileExplorer as any).tree;
		if (!tree) return [];
		const selectedDoms = tree.selectedDoms;
		if (!selectedDoms || selectedDoms.size === 0) {
			// If nothing selected, return empty array
			return [];
		}
		const files: TFile[] = [];
		for (const item of selectedDoms.values()) {
			const file = item.file;
			if (file instanceof TFile) {
				files.push(file);
			}
		}
		return files;
	}

	async exportNotes(files: TFile[]) {
		if (files.length === 0) {
			new Notice('No files selected.');
			return;
		}

		// Collect all attachments from selected files
		const attachments = new Set<string>();
		const processedFiles = new Set<string>();
		const queue = [...files];

		while (queue.length > 0) {
			const currentFile = queue.shift()!;
			if (processedFiles.has(currentFile.path)) continue;
			processedFiles.add(currentFile.path);

			const fileCache = this.app.metadataCache.getFileCache(currentFile);
			if (!fileCache) continue;

			// Process embedded attachments
			if (fileCache.embeds) {
				for (const embed of fileCache.embeds) {
					const linkedFile = this.app.metadataCache.getFirstLinkpathDest(embed.link, currentFile.path);
					if (linkedFile) {
						// Check if it's an attachment (non-markdown file)
						if (linkedFile.extension !== 'md') {
							attachments.add(linkedFile.path);
						} else if (this.settings.includeLinkedNotes && linkedFile.extension === 'md') {
							// If option is enabled, add linked notes to queue
							queue.push(linkedFile);
						}
					}
				}
			}

			// Also process links (for [[file]] links that might be attachments)
			if (fileCache.links) {
				for (const link of fileCache.links) {
					const linkedFile = this.app.metadataCache.getFirstLinkpathDest(link.link, currentFile.path);
					if (linkedFile && linkedFile.extension !== 'md') {
						attachments.add(linkedFile.path);
					}
				}
			}
		}

		// Show confirmation modal with results
		const modal = new ExportConfirmationModal(this.app, files, attachments, this);
		modal.open();
	}

	async performExport(files: TFile[], attachments: Set<string>) {
		const targetFolder = this.settings.targetFolderName;
		const vault = this.app.vault;

		// Create target folder if it doesn't exist
		try {
			await vault.createFolder(targetFolder);
		} catch (e) {
			// Folder may already exist, ignore
		}

		// Copy markdown files
		for (const file of files) {
			const content = await vault.read(file);
			const targetPath = `${targetFolder}/${file.path}`;
			await this.ensureDirectoryForFile(targetPath);
			await vault.adapter.write(targetPath, content);
		}

		// Copy attachments
		for (const attachmentPath of attachments) {
			const attachment = this.app.vault.getAbstractFileByPath(attachmentPath);
			if (attachment && attachment instanceof TFile) {
				const content = await vault.readBinary(attachment);
				const targetPath = `${targetFolder}/${attachment.path}`;
				await this.ensureDirectoryForFile(targetPath);
				await vault.adapter.writeBinary(targetPath, content);
			}
		}

		new Notice(`Exported ${files.length} note(s) and ${attachments.size} attachment(s) to ${targetFolder}/`);
	}
}

class ExportConfirmationModal extends Modal {
	files: TFile[];
	attachments: Set<string>;
	plugin: ExportNotesPlugin;

	constructor(app: App, files: TFile[], attachments: Set<string>, plugin: ExportNotesPlugin) {
		super(app);
		this.files = files;
		this.attachments = attachments;
		this.plugin = plugin;
	}

	onOpen() {
		const {contentEl} = this;
		contentEl.createEl('h2', {text: 'Export Notes with Attachments'});

		contentEl.createEl('p', {text: `The following ${this.files.length} note(s) will be exported:`});
		const fileList = contentEl.createEl('ul');
		this.files.forEach(file => {
			fileList.createEl('li', {text: file.path});
		});

		contentEl.createEl('p', {text: `Found ${this.attachments.size} attachment(s):`});
		const attachmentList = contentEl.createEl('ul');
		this.attachments.forEach(path => {
			attachmentList.createEl('li', {text: path});
		});

		const buttonContainer = contentEl.createEl('div', {cls: 'modal-button-container'});
		const exportButton = buttonContainer.createEl('button', {text: 'Export'});
		exportButton.addEventListener('click', () => {
			this.plugin.performExport(this.files, this.attachments);
			this.close();
		});

		const cancelButton = buttonContainer.createEl('button', {text: 'Cancel'});
		cancelButton.addEventListener('click', () => {
			this.close();
		});
	}

	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}

class ExportNotesSettingTab extends PluginSettingTab {
	plugin: ExportNotesPlugin;

	constructor(app: App, plugin: ExportNotesPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		containerEl.createEl('h2', {text: 'Export Notes with Attachments Settings'});

		new Setting(containerEl)
			.setName('Target folder name')
			.setDesc('Name of the folder where exported notes will be saved')
			.addText(text => text
				.setPlaceholder('Exported_Vault')
				.setValue(this.plugin.settings.targetFolderName)
				.onChange(async (value) => {
					this.plugin.settings.targetFolderName = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Include linked notes')
			.setDesc('When enabled, also export notes that are linked from the selected notes')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.includeLinkedNotes)
				.onChange(async (value) => {
					this.plugin.settings.includeLinkedNotes = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Auto ZIP export')
			.setDesc('Automatically create a ZIP archive of the exported folder (not implemented yet)')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.autoZip)
				.onChange(async (value) => {
					this.plugin.settings.autoZip = value;
					await this.plugin.saveSettings();
				}));
	}
}

class FileSelectionModal extends Modal {
	private allFiles: TFile[];
	private selectedFiles: Set<string> = new Set();
	private plugin: ExportNotesPlugin;

	constructor(app: App, plugin: ExportNotesPlugin) {
		super(app);
		this.plugin = plugin;
		this.allFiles = this.app.vault.getMarkdownFiles();
	}

	onOpen() {
		const {contentEl} = this;

		// 标题
		contentEl.createEl('h2', {text: 'Select Files to Export'});

		// 全选控制
		const controlsContainer = contentEl.createEl('div', {cls: 'file-selection-controls'});
		const selectAllContainer = controlsContainer.createEl('div', {cls: 'select-all-container'});
		const selectAllCheckbox = selectAllContainer.createEl('input', {
			type: 'checkbox',
			id: 'select-all-files'
		});
		selectAllContainer.createEl('label', {
			text: 'Select All',
			attr: {for: 'select-all-files'}
		});

		// 选择计数
		const selectedCount = controlsContainer.createEl('div', {
			cls: 'selected-count',
			text: `Selected: 0 / ${this.allFiles.length}`
		});

		// 文件列表容器
		const fileListContainer = contentEl.createEl('div', {cls: 'file-list-container'});

		// 渲染文件列表
		this.renderFileList(fileListContainer, selectedCount);

		// 全选事件
		selectAllCheckbox.addEventListener('change', () => {
			if (selectAllCheckbox.checked) {
				// 选择所有文件
				this.allFiles.forEach(file => {
					this.selectedFiles.add(file.path);
				});
			} else {
				// 取消所有选择
				this.selectedFiles.clear();
			}
			this.renderFileList(fileListContainer, selectedCount);
		});

		// 按钮区域
		const buttonContainer = contentEl.createEl('div', {cls: 'modal-button-container'});
		const exportButton = buttonContainer.createEl('button', {text: 'Export Selected'});
		const cancelButton = buttonContainer.createEl('button', {text: 'Cancel'});

		// 导出按钮事件
		exportButton.addEventListener('click', () => {
			const selectedFiles = this.getSelectedFiles();
			if (selectedFiles.length === 0) {
				new Notice('Please select at least one file to export.');
				return;
			}

			this.close();
			this.plugin.exportNotes(selectedFiles);
		});

		// 取消按钮事件
		cancelButton.addEventListener('click', () => {
			this.close();
		});
	}

	private renderFileList(container: HTMLElement, countElement: HTMLElement) {
		container.empty();

		this.allFiles.forEach(file => {
			const fileItem = container.createEl('div', {cls: 'file-item'});

			// 复选框
			const checkbox = fileItem.createEl('input', {
				type: 'checkbox',
				value: file.path,
				checked: this.selectedFiles.has(file.path)
			});

			// 文件图标和名称
			const label = fileItem.createEl('label');
			label.createSpan({cls: 'file-icon', text: '📄'});
			label.createSpan({cls: 'file-name', text: file.path});

			// 点击文件项切换选择
			fileItem.addEventListener('click', (e) => {
				if (e.target !== checkbox) {
					checkbox.checked = !checkbox.checked;
					checkbox.dispatchEvent(new Event('change'));
				}
			});

			// 复选框变化事件
			checkbox.addEventListener('change', () => {
				if (checkbox.checked) {
					this.selectedFiles.add(file.path);
				} else {
					this.selectedFiles.delete(file.path);
				}
				this.updateSelectedCount(countElement);
			});
		});

		this.updateSelectedCount(countElement);
	}

	private updateSelectedCount(element: HTMLElement) {
		element.setText(`Selected: ${this.selectedFiles.size} / ${this.allFiles.length}`);
	}

	private getSelectedFiles(): TFile[] {
		return this.allFiles.filter(file => this.selectedFiles.has(file.path));
	}

	onClose() {
		const {contentEl} = this;
		contentEl.empty();
	}
}