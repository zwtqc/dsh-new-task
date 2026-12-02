# 发布说明（npm + GitHub + 插件市场）

本目录已经是一个可直接发布的 DSH 插件包。发布需要两类凭据，当前机器上**没有**：npm 账号 token、GitHub token（也没有 git / gh 命令）。

## 1. 发布到 npm

包名 `dsh-new-task` 在 npm 上可用（已核对返回 404）。`package.json` 已去掉 `private`，并声明了 `publishConfig`、`engines`、`files`。

```bash
npm publish --registry=https://registry.npmjs.org/
```

- 需要先 `npm login`（或提供 `NPM_TOKEN`）。
- 本机没有 npm；DSH 运行时自带 pnpm，可用：
  `pnpm publish --no-git-checks`
- 发布后核对：`npm view dsh-new-task version`。

## 2. 发布到 GitHub

```bash
git init
git add .
git commit -m "feat: task library plugin for DeepSeek Harness"
git branch -M main
git remote add origin https://github.com/<user>/dsh-new-task.git
git push -u origin main
```

- 需要 GitHub 账号与 PAT（scope: `repo`）；仓库名建议 `dsh-new-task`。
- 发布后把 `package.json` 的 `repository`、市场索引的 `repository`/`homepage` 填上。

## 3. 让 DSH 插件市场搜到

DSH 的「发现」读取用户添加的 **索引源**（http(s) 上的 JSON，format 1）。本仓库已生成 `market/index.json`：

```bash
# 校验（可选，需要 DSH 安装目录里的 validator）
node gen-market-index.mjs   # 本仓库不附带，索引已生成
```

1. 把 `market/index.json` 托管到任意静态地址，例如 GitHub Pages：
   `https://<user>.github.io/dsh-new-task/market/index.json`
2. DSH →「发现」→ 添加索引源 → 填上面的 URL → 搜索 `dsh-new-task` 或「资料库」→ 安装。
3. 安装的是 npm 包；所以第 1 步必须先完成。

版本号变化时要重新生成索引里的 `publishTimestamp` 与 `versions`，并同步 `package.json` 的 `version`。

## 4. 新电脑快速安装（不经过市场）

- 把 `dsh-new-task-1.0.0.zip` 复制到新电脑，解压得到含 `package.json` 的目录；
- DSH 插件面板 →「添加插件」→ 选择该目录 → 启用 → 重启 DSH；
- 资料库的导出 zip（见插件内「导出」）单独导入即可恢复文档与收藏。
