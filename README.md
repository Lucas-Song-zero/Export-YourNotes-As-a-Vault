# Export Notes with Attachments（Obsidian 插件）

将当前笔记、文件管理器中选中的笔记，或通过列表勾选的笔记，连同嵌入附件一并导出到库内指定文件夹，并保持原有目录结构。

## 仓库结构

| 路径 | 说明 |
|------|------|
| `obsidian-export-notes-with-attachments/` | **插件源码与构建入口**（`main.ts`、`manifest.json`、`styles.css` 等） |
| `架构设计总结.md` | 中文架构说明 |
| `Export_Plugin_Architecture.md` | 较详细的架构与流程说明 |
| `release/` | 本地打包后的 ZIP 输出目录（仅 `.zip` 被忽略，不提交到 Git） |

本地测试用的 `Test_Vault/`、重复的 `plugin/` 构建副本、`.claude/` 等已在 `.gitignore` 中排除，请勿将个人笔记库或密钥提交到远程仓库。

## 从源码安装

1. 克隆本仓库。
2. 在插件目录安装依赖并构建：

```bash
cd obsidian-export-notes-with-attachments
npm ci
npm run build
```

3. 将文件夹 `obsidian-export-notes-with-attachments` 整体复制到目标库的 `.obsidian/plugins/` 下（若目录名不是插件 ID，请保持与 `manifest.json` 里 `id` 一致：`export-notes-with-attachments`）。
4. 在 Obsidian：**设置 → 第三方插件** 中启用该插件。

构建产物为同目录下的 `main.js`（由 `main.ts` 生成）。

## 本地打开发布包（ZIP）

用于手动上传到 [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) 或侧载分发：

```bash
cd obsidian-export-notes-with-attachments
npm ci
npm run build
npm run release:zip
```

会在仓库根目录的 `release/` 下生成 `export-notes-with-attachments-<version>.zip`，压缩包根目录包含 `main.js`、`manifest.json`、`styles.css`（符合 Obsidian 社区插件常见布局）。

## GitHub Release（CI）

推送以 `v` 开头的标签（例如 `v1.0.0`）后，GitHub Actions 会执行构建、打包 ZIP，并将该 ZIP 作为 Release 资源上传（需仓库开启 Actions 且默认 `GITHUB_TOKEN` 具备 `contents: write` 权限）。

```bash
git tag v1.0.0
git push origin v1.0.0
```

发布前请在 `obsidian-export-notes-with-attachments/manifest.json` 中更新 `version`，并与标签版本保持一致。

## 开发

```bash
cd obsidian-export-notes-with-attachments
npm ci
npm run dev
```

`dev` 为 esbuild watch 模式，修改 `main.ts` 后会自动重新生成 `main.js`。

## 许可证

MIT（见 `obsidian-export-notes-with-attachments/package.json`）。

## manifest 维护

将 `manifest.json` 中的 `author`、`authorUrl` 替换为你自己的信息后再对外发布。
