/**
 * Browser half of the task library: a `资料库` sidebar panel over the task root
 * (folders first, documents second), DSH document previews for the selected
 * document, and a document action menu in the preview header. The same module
 * keeps the `新建任务` trigger beside the New Session row.
 */
window.__ModuleLoader__.load({
  id: 'dsh-new-task',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const primitives = require('@deepseek-ai/dsh-client-ui-primitives')
    const Modal = primitives.Modal
    const Button = primitives.Button

    const NS = 'dsh-new-task'
    const PANEL_ID = 'dsh-library'
    const NEW_CATEGORY = '__dsh_new_task_new_category__'

    /** Survives the panel unmounting while a document opens in the conversation view. */
    const panelMemory = { selectedTask: null, selectedFile: null, query: '', favoritesOnly: false, error: null, paneWidth: 244, previewWidth: 480 }

    /** Panel stylesheet: tokens only, so light and dark themes both read correctly. */
    const PANEL_CSS = `
:root {
  --dshlib-fg: var(--dsw-alias-label-primary, inherit);
  --dshlib-fg2: var(--dsw-alias-label-secondary, rgba(127,127,127,.88));
  --dshlib-border: var(--dsw-alias-border-l1, rgba(127,127,127,.22));
  --dshlib-hover: var(--dsw-alias-interactive-bg-hover-solid, rgba(127,127,127,.12));
  --dshlib-selected: var(--dsw-alias-interactive-bg-hover-solid, rgba(127,127,127,.18));
  --dshlib-brand: var(--dsw-alias-brand-primary, #3b82f6);
  --dshlib-menu-bg: var(--dsw-alias-bg-layer-2, Canvas);
}
.dshlib-root { display:flex; flex-direction:column; height:100%; min-height:0; font-size:13px; color:var(--dshlib-fg); }
.dshlib-header { display:flex; align-items:center; gap:8px; padding:9px 12px; border-bottom:1px solid var(--dshlib-border); }
.dshlib-title { font-size:14px; font-weight:600; letter-spacing:.01em; }
.dshlib-spacer { flex:1 1 auto; }
.dshlib-btn { height:26px; padding:0 10px; border-radius:7px; border:1px solid var(--dshlib-border); background:transparent; color:inherit; font-size:12.5px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; }
.dshlib-btn:hover { background:var(--dshlib-hover); }
.dshlib-btn:disabled { opacity:.5; cursor:default; }
.dshlib-check { display:inline-flex; align-items:center; gap:5px; font-size:12px; color:var(--dshlib-fg2); }
.dshlib-body { flex:1 1 auto; display:flex; min-height:0; }
.dshlib-tasks { flex:0 0 228px; min-width:0; border-right:1px solid var(--dshlib-border); overflow:auto; padding:8px 6px; }
.dshlib-task { display:flex; align-items:center; gap:8px; width:100%; padding:6px 8px; border:none; border-radius:7px; background:transparent; color:inherit; text-align:left; cursor:pointer; font-size:13px; }
.dshlib-task:hover { background:var(--dshlib-hover); }
.dshlib-task[data-active="true"] { background:var(--dshlib-selected); }
.dshlib-task-icon { flex:0 0 auto; display:inline-flex; opacity:.72; }
.dshlib-task-name { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshlib-pill { flex:0 0 auto; min-width:20px; text-align:center; padding:1px 6px; border-radius:999px; font-size:10.5px; background:var(--dshlib-hover); color:var(--dshlib-fg2); }
.dshlib-star { flex:0 0 auto; color:#dfa32b; font-size:11px; }
.dshlib-main { flex:1 1 auto; display:flex; flex-direction:column; min-width:0; min-height:0; }
.dshlib-toolbar { display:flex; align-items:center; gap:10px; padding:8px 12px 6px; }
.dshlib-path { font-size:11.5px; color:var(--dshlib-fg2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshlib-search { height:28px; width:190px; padding:0 9px; border-radius:7px; border:1px solid var(--dshlib-border); background:transparent; color:inherit; font-size:12.5px; outline:none; }
.dshlib-search:focus { border-color:var(--dshlib-brand); }
.dshlib-files { flex:1 1 auto; overflow:auto; padding:0 8px 10px; }
.dshlib-group { display:flex; align-items:center; gap:6px; width:100%; margin:2px 0; padding:5px 8px; border:none; border-radius:6px; background:transparent; color:var(--dshlib-fg2); font-size:11.5px; cursor:pointer; }
.dshlib-group:hover { background:var(--dshlib-hover); }
.dshlib-chev { display:inline-block; width:10px; }
.dshlib-file { display:flex; align-items:center; gap:10px; padding:6px 8px; border-radius:7px; cursor:pointer; }
.dshlib-file:hover { background:var(--dshlib-hover); }
.dshlib-file[data-active="true"] { background:var(--dshlib-selected); }
.dshlib-tile { flex:0 0 auto; width:28px; height:28px; border-radius:7px; display:grid; place-items:center; font-size:9px; font-weight:700; letter-spacing:.02em; background:var(--dshlib-hover); color:var(--dshlib-fg2); }
.dshlib-tile[data-group="报告"] { color:#2f6feb; background:color-mix(in srgb,#2f6feb 12%,transparent); }
.dshlib-tile[data-group="数据"] { color:#1a9e6b; background:color-mix(in srgb,#1a9e6b 12%,transparent); }
.dshlib-tile[data-group="代码"] { color:#7a5af8; background:color-mix(in srgb,#7a5af8 12%,transparent); }
.dshlib-tile[data-group="技能"] { color:#d08a1f; background:color-mix(in srgb,#d08a1f 14%,transparent); }
.dshlib-tile[data-group="图片"] { color:#d1478f; background:color-mix(in srgb,#d1478f 12%,transparent); }
.dshlib-file-main { flex:1 1 auto; min-width:0; }
.dshlib-file-name { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshlib-file-rel { display:block; margin-top:1px; font-size:11px; color:var(--dshlib-fg2); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshlib-size { flex:0 0 auto; width:60px; text-align:right; font-size:11.5px; color:var(--dshlib-fg2); }
.dshlib-iconbtn { flex:0 0 auto; width:24px; height:24px; border:none; border-radius:6px; background:transparent; color:var(--dshlib-fg2); cursor:pointer; font-size:15px; line-height:1; display:inline-flex; align-items:center; justify-content:center; }
.dshlib-iconbtn:hover { background:var(--dshlib-hover); color:var(--dshlib-fg); }
.dshlib-menu { position:fixed; z-index:4000; min-width:190px; padding:4px; border-radius:9px; background:var(--dshlib-menu-bg); border:1px solid var(--dshlib-border); box-shadow:0 10px 30px rgba(0,0,0,.18); }
.dshlib-menuitem { display:block; width:100%; padding:6px 10px; border:none; border-radius:6px; background:transparent; color:inherit; text-align:left; font-size:13px; cursor:pointer; }
.dshlib-menuitem:hover { background:var(--dshlib-hover); }
.dshlib-footer { display:flex; align-items:center; gap:8px; padding:6px 12px; border-top:1px solid var(--dshlib-border); font-size:11.5px; color:var(--dshlib-fg2); }
.dshlib-empty { padding:26px 18px; text-align:center; color:var(--dshlib-fg2); font-size:12.5px; line-height:1.7; }
.dshlib-preview { flex:0 0 46%; min-width:320px; max-width:58%; display:flex; flex-direction:column; min-height:0; border-left:1px solid var(--dshlib-border); }
.dshlib-prevhead { display:flex; align-items:center; gap:6px; padding:7px 8px 7px 12px; border-bottom:1px solid var(--dshlib-border); }
.dshlib-prevname { flex:1 1 auto; min-width:0; font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshlib-prevbody { flex:1 1 auto; min-height:0; overflow:hidden; }
.dshlib-pre { height:100%; margin:0; padding:14px; box-sizing:border-box; overflow:auto; white-space:pre; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12.5px; line-height:1.55; }
.dshlib-banner { flex:0 0 auto; padding:6px 10px; font-size:11.5px; line-height:1.5; border-bottom:1px solid var(--dshlib-border); display:flex; align-items:center; gap:10px; }
.dshlib-banner[data-tone="warn"] { color:#b57912; background:color-mix(in srgb,#d08a1f 10%,transparent); }
.dshlib-center { display:grid; place-items:center; height:100%; color:var(--dshlib-fg2); font-size:12.5px; padding:20px; text-align:center; line-height:1.7; }
.dshlib-notice { position:fixed; left:50%; bottom:28px; transform:translateX(-50%); z-index:4000; padding:7px 14px; border-radius:8px; background:var(--dshlib-menu-bg); color:var(--dshlib-fg); border:1px solid var(--dshlib-border); box-shadow:0 6px 24px rgba(0,0,0,.22); font-size:12.5px; max-width:70vw; pointer-events:none; }
`

    function PanelStyles() {
      return h('style', null, PANEL_CSS + `
:root {
  --dshlib-surface: var(--dsw-alias-bg-layer-1, transparent);
  --dshlib-accent: var(--dsw-alias-brand-primary, #3b82f6);
  --dshlib-accent-soft: color-mix(in srgb, var(--dshlib-accent) 12%, transparent);
}
.dshlib-header { height:48px; padding:0 14px; gap:10px; background:var(--dshlib-surface); border-bottom:1px solid var(--dshlib-border); }
.dshlib-title { font-size:15px; font-weight:650; letter-spacing:.01em; }
.dshlib-btn { height:28px; padding:0 12px; border-radius:8px; font-size:12.5px; transition:background .12s ease, border-color .12s ease; }
.dshlib-btn:hover { background:var(--dshlib-hover); }
.dshlib-check { gap:6px; font-size:12px; }
.dshlib-tasks { flex:0 0 244px; padding:10px 8px; }
.dshlib-task { height:38px; padding:0 8px; border-radius:9px; gap:9px; }
.dshlib-task-icon { width:28px; height:28px; border-radius:8px; display:grid; place-items:center; background:var(--dshlib-hover); opacity:1; }
.dshlib-task[data-active="true"] { background:var(--dshlib-accent-soft); }
.dshlib-pill { padding:1px 7px; background:var(--dshlib-accent-soft); color:var(--dshlib-accent); font-weight:600; }
.dshlib-toolbar { padding:10px 14px 8px; }
.dshlib-search { height:30px; width:200px; border-radius:8px; }
.dshlib-search:focus { border-color:var(--dshlib-accent); box-shadow:0 0 0 3px var(--dshlib-accent-soft); }
.dshlib-files { padding:0 10px 12px; }
.dshlib-group { height:30px; padding:0 8px; font-size:11.5px; letter-spacing:.02em; }
.dshlib-file { min-height:44px; padding:6px 8px; border-radius:9px; gap:11px; }
.dshlib-file[data-active="true"] { background:var(--dshlib-accent-soft); }
.dshlib-tile { width:30px; height:30px; border-radius:9px; font-size:9.5px; }
.dshlib-file-name { font-weight:500; }
.dshlib-iconbtn { width:26px; height:26px; border-radius:7px; }
.dshlib-preview { background:var(--dshlib-surface); }
.dshlib-prevhead { height:44px; padding:0 8px 0 14px; }
.dshlib-menu { border-radius:10px; padding:5px; box-shadow:0 12px 32px rgba(16,24,40,.16); }
.dshlib-menuitem { border-radius:7px; padding:7px 10px; }
.dshlib-footer { height:32px; padding:0 14px; }
.dshlib-empty { padding:40px 20px; }
.dshlib-splitter { flex:0 0 6px; margin-left:-3px; margin-right:-3px; cursor:col-resize; position:relative; z-index:3; border-radius:3px; }
.dshlib-md { height:100%; overflow:auto; padding:24px 28px; line-height:1.78; font-size:13.5px; color:var(--dshlib-fg); }
.dshlib-md h1, .dshlib-md h2, .dshlib-md h3, .dshlib-md h4 { margin:1.2em 0 .5em; line-height:1.35; font-weight:650; }
.dshlib-md h1 { font-size:23px; padding-bottom:.35em; border-bottom:1px solid var(--dshlib-border); }
.dshlib-md h2 { font-size:18px; padding-bottom:.25em; border-bottom:1px solid var(--dshlib-border); }
.dshlib-md h3 { font-size:15.5px; }
.dshlib-md h4 { font-size:14px; }
.dshlib-md p { margin:.7em 0; }
.dshlib-md ul, .dshlib-md ol { margin:.6em 0; padding-left:1.6em; }
.dshlib-md li { margin:.25em 0; }
.dshlib-md code { padding:1px 5px; border-radius:4px; background:var(--dshlib-hover); font-family:ui-monospace,Consolas,monospace; font-size:12.5px; }
.dshlib-md-code { margin:.8em 0; padding:12px 14px; border-radius:8px; background:var(--dshlib-hover); overflow:auto; }
.dshlib-md-code code { padding:0; background:transparent; white-space:pre; }
.dshlib-md blockquote { margin:.8em 0; padding:.1em 0 .1em 12px; border-left:3px solid var(--dshlib-accent, #038DEC); color:var(--dshlib-fg2); }
.dshlib-md hr { margin:1.2em 0; border:none; border-top:1px solid var(--dshlib-border); }
.dshlib-md a { color:var(--dshlib-accent, #038DEC); text-decoration:none; }
.dshlib-md a:hover { text-decoration:underline; }
.dshlib-md table { border-collapse:collapse; margin:.8em 0; }
.dshlib-md th, .dshlib-md td { border:1px solid var(--dshlib-border); padding:5px 10px; }
.dshlib-md th { background:var(--dshlib-hover); font-weight:600; }
.dshlib-outline { flex:0 0 168px; overflow:auto; padding:10px 8px; border-right:1px solid var(--dshlib-border); }
.dshlib-outline-item { display:block; width:100%; text-align:left; border:none; background:transparent; color:var(--dshlib-fg2); font-size:12px; padding:3px 8px; border-radius:6px; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshlib-outline-item:hover { background:var(--dshlib-hover); color:var(--dshlib-fg); }
.dshlib-outline-item[data-level="1"] { font-weight:600; }
.dshlib-outline-item[data-level="2"] { padding-left:18px; }
.dshlib-outline-item[data-level="3"] { padding-left:28px; }
.dshlib-outline-item[data-level="4"] { padding-left:38px; }
.dshlib-kw { color:#2f6feb; }
.dshlib-str { color:#1a9e6b; }
.dshlib-com { opacity:.6; font-style:italic; }
.dshlib-num { color:#d08a1f; }
.dshlib-splitter:hover, .dshlib-splitter[data-dragging="true"] { background:color-mix(in srgb, currentColor 16%, transparent); }
`)
    }

    function FolderIcon({ size }) {
      const edge = typeof size === 'number' ? size : 15
      return h('svg', {
        viewBox: '0 0 16 16', width: edge, height: edge, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M2 3.6c0-.6.5-1.1 1.1-1.1h3l1.3 1.4h4.5c.6 0 1.1.5 1.1 1.1v6.4c0 .6-.5 1.1-1.1 1.1H3.1c-.6 0-1.1-.5-1.1-1.1z' }))
    }

    const zh = {
      'action.label': '新建任务',
      'action.aria': '新建任务文件夹并开始对话',
      'dialog.title': '新建任务',
      'dialog.description': '在任务根目录下创建「任务简称-YYMMDD」文件夹，并把它作为工作区打开一个新对话。之后这个任务的产物都写在该文件夹里。',
      'dialog.nameLabel': '任务简称',
      'dialog.placeholder': '例如：点云质检',
      'dialog.categoryLabel': '分类（可选）',
      'dialog.categoryNone': '不分类',
      'dialog.categoryNew': '＋ 新建分类…',
      'dialog.categoryPlaceholder': '新分类名，例如：质检',
      'dialog.previewEmpty': '文件夹名形如「点云质检-261202」。',
      'dialog.preview': '将创建：{folder}',
      'dialog.location': '位置：{root}',
      'dialog.cancel': '取消',
      'dialog.create': '创建并开始',
      'dialog.creating': '正在创建…',
      'dialog.close': '关闭',
      'error.create': '创建失败：{message}',
      'error.network': '无法连接本地 Host，请稍后再试。',
      'error.badAnswer': 'Host 返回了无法识别的结果。',
      'error.workspace': '文件夹已创建，但登记为工作区失败：{message}',
      'error.open': '工作区已登记，但打开新对话失败：{message}',
      'error.needCategory': '请输入新分类名，或选择「不分类」。',
      'panel.label': '资料库',
      'panel.title': '资料库',
      'panel.refresh': '刷新',
      'panel.refreshing': '刷新中…',
      'panel.back': '返回对话',
      'panel.updated': '更新于 {time}',
      'panel.search': '搜索文件…',
      'panel.empty': '还没有任务。开一个新对话，或点「新建任务」建一个。',
      'panel.emptyTask': '这个任务里还没有文档。',
      'panel.loading': '正在读取资料库…',
      'panel.tasks': '任务',
      'panel.files': '文档',
      'panel.favorites': '只看收藏',
      'panel.export': '导出',
      'panel.import': '导入',
      'export.title': '导出资料库',
      'export.description': '把资料库打包成 zip：包含所有任务文档、收藏与会话映射。可以放到网盘，换电脑后导入。',
      'export.sessions': '同时导出历史对话（会话记录）',
      'export.sessionsHint': '勾选后会一并打包 DSH 的会话数据，文件会大一些；导入后需要重启 DSH 才能看到这些对话。',
      'export.start': '导出',
      'export.downloading': '已开始下载，请稍候…',
      'import.title': '导入资料库',
      'import.running': '正在导入…',
      'import.done': '已导入 {files} 个文件（跳过已存在 {skipped} 个）',
      'import.sessionsDone': '已导入 {count} 个会话文件',
      'import.restart': '历史对话已导入。请完整退出 DSH（含托盘后台进程）再启动，会话列表才会出现它们。',
      'import.restartTitle': '需要重启 DSH',
      'import.ok': '知道了',
      'panel.root': '根目录：{root}',
      'panel.noSession': '先在左侧打开一个会话，才能在右侧预览文档。',
      'panel.noTask': '从左侧选择一个任务。',
      'file.preview': '预览',
      'file.open': '用默认应用打开',
      'file.reveal': '在文件夹中显示',
      'file.download': '下载',
      'file.copyPath': '复制路径',
      'file.copyLink': '复制链接',
      'file.copyMarkdown': '复制 Markdown',
      'file.favoriteOn': '收藏',
      'file.favoriteOff': '取消收藏',
      'file.info': '文档信息',
      'file.float': '在浮动窗口打开',
      'file.more': '更多操作',
      'info.title': '文档信息',
      'info.name': '名称',
      'info.path': '位置',
      'info.size': '大小',
      'info.mtime': '修改时间',
      'notice.copied': '已复制',
      'notice.copiedTruncated': '已复制前 8 MiB（文件较大）',
      'notice.refreshed': '已刷新：{tasks} 个任务',
      'notice.organized': '已按类型整理 {moved} 项到子文件夹',
      'preview.loading': '正在加载预览…',
      'preview.truncated': '文件较大（{size}），这里只显示前 {shown}；可下载或用默认应用打开完整文件。',
      'preview.partial': '内容较大，已显示前 {chars} 个字符。',
      'preview.showAll': '显示全部（{size}）',
      'preview.unsupported': '这种格式暂不支持面板内预览。可以下载、用默认应用打开，或在右侧栏预览。',
      'preview.rightSidebar': '在右侧栏预览',
      'preview.close': '关闭预览',
      'preview.download': '下载',
      'preview.open': '用默认应用打开',
      'notice.failed': '操作失败：{message}',
      'notice.downloaded': '已开始下载',
    }

    const en = {
      'action.label': 'New task',
      'action.aria': 'Create a task folder and start a conversation',
      'dialog.title': 'New task',
      'dialog.description': 'Creates “task-YYMMDD” under the task root, registers it as a Workspace, and opens a new conversation there.',
      'dialog.nameLabel': 'Task short name',
      'dialog.placeholder': 'e.g. point-cloud QC',
      'dialog.categoryLabel': 'Category (optional)',
      'dialog.categoryNone': 'No category',
      'dialog.categoryNew': '＋ New category…',
      'dialog.categoryPlaceholder': 'New category, e.g. QC',
      'dialog.previewEmpty': 'The folder looks like “pointcloud-261202”.',
      'dialog.preview': 'Will create: {folder}',
      'dialog.location': 'Location: {root}',
      'dialog.cancel': 'Cancel',
      'dialog.create': 'Create and start',
      'dialog.creating': 'Creating…',
      'dialog.close': 'Close',
      'error.create': 'Could not create the folder: {message}',
      'error.network': 'Cannot reach the local Host.',
      'error.badAnswer': 'The Host answered with an unrecognized result.',
      'error.workspace': 'The folder exists but registering it failed: {message}',
      'error.open': 'The Workspace is registered but opening a conversation failed: {message}',
      'error.needCategory': 'Enter a new category name, or choose “No category”.',
      'panel.label': 'Library',
      'panel.title': 'Library',
      'panel.refresh': 'Refresh',
      'panel.refreshing': 'Refreshing…',
      'panel.back': 'Back to chat',
      'panel.updated': 'Updated {time}',
      'panel.search': 'Search files…',
      'panel.empty': 'No tasks yet. Start a conversation or use “New task”.',
      'panel.emptyTask': 'This task has no documents yet.',
      'panel.loading': 'Reading the library…',
      'panel.tasks': 'Tasks',
      'panel.files': 'Documents',
      'panel.favorites': 'Favorites only',
      'panel.export': 'Export',
      'panel.import': 'Import',
      'export.title': 'Export library',
      'export.description': 'Pack the library into a zip: every task document, favorites and session mapping. Keep it in cloud storage and import it on another machine.',
      'export.sessions': 'Also export conversation history',
      'export.sessionsHint': 'Adds the DSH session store to the archive; the archive is bigger and the imported conversations appear after a DSH restart.',
      'export.start': 'Export',
      'export.downloading': 'Download started…',
      'import.title': 'Import library',
      'import.running': 'Importing…',
      'import.done': 'Imported {files} files ({skipped} skipped)',
      'import.sessionsDone': 'Imported {count} session files',
      'import.restart': 'Conversation history was imported. Fully quit DSH (including the tray process) and start it again to see those conversations.',
      'import.restartTitle': 'Restart DSH',
      'import.ok': 'OK',
      'panel.root': 'Root: {root}',
      'panel.noSession': 'Open a conversation first to preview documents here.',
      'panel.noTask': 'Select a task on the left.',
      'file.preview': 'Preview',
      'file.open': 'Open with default app',
      'file.reveal': 'Show in folder',
      'file.download': 'Download',
      'file.copyPath': 'Copy path',
      'file.copyLink': 'Copy link',
      'file.copyMarkdown': 'Copy Markdown',
      'file.favoriteOn': 'Favorite',
      'file.favoriteOff': 'Unfavorite',
      'file.info': 'Document info',
      'file.float': 'Open in floating panel',
      'file.more': 'More actions',
      'info.title': 'Document info',
      'info.name': 'Name',
      'info.path': 'Location',
      'info.size': 'Size',
      'info.mtime': 'Modified',
      'notice.copied': 'Copied',
      'notice.copiedTruncated': 'Copied the first 8 MiB (large file)',
      'notice.refreshed': 'Refreshed: {tasks} tasks',
      'notice.organized': 'Grouped {moved} items into subfolders',
      'preview.loading': 'Loading preview…',
      'preview.truncated': 'This file is large ({size}); only the first {shown} is shown. Download it or open it with the default app for the whole file.',
      'preview.partial': 'The content is large; the first {chars} characters are shown.',
      'preview.showAll': 'Show all ({size})',
      'preview.unsupported': 'This format cannot be previewed in the panel. Download it, open it with the default app, or preview it in the right sidebar.',
      'preview.rightSidebar': 'Preview in right sidebar',
      'preview.close': 'Close preview',
      'preview.download': 'Download',
      'preview.open': 'Open with default app',
      'notice.failed': 'Action failed: {message}',
      'notice.downloaded': 'Download started',
    }

    function dateCode(now) {
      const year = String(now.getFullYear() % 100).padStart(2, '0')
      const month = String(now.getMonth() + 1).padStart(2, '0')
      const day = String(now.getDate()).padStart(2, '0')
      return year + month + day
    }

    function routeUrl(relative) {
      return new URL(relative, document.baseURI).href
    }

    function carrierFetch() {
      const carrier = globalThis.__DSH_TRANSPORT__
      return carrier && typeof carrier.fetch === 'function' ? carrier.fetch : undefined
    }

    function decode(text, status) {
      try {
        const value = JSON.parse(text)
        if (value !== null && typeof value === 'object') return value
      } catch {
        // Fall through to the protocol failure below.
      }
      return { ok: false, error: { reason: 'bad-answer', message: `HTTP ${status}` } }
    }

    function requestJson(relative, init) {
      const carrier = carrierFetch()
      if (carrier !== undefined) {
        return carrier(routeUrl(relative), init).then(
          response => response.text().then(text => decode(text, response.status)),
          () => ({ ok: false, error: { reason: 'network', message: '' } }),
        )
      }
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest()
        xhr.open(init.method ?? 'GET', routeUrl(relative))
        for (const [name, value] of Object.entries(init.headers ?? {})) xhr.setRequestHeader(name, value)
        xhr.onload = () => { resolve(decode(xhr.responseText, xhr.status)) }
        xhr.onerror = () => { resolve({ ok: false, error: { reason: 'network', message: '' } }) }
        xhr.ontimeout = () => { resolve({ ok: false, error: { reason: 'network', message: '' } }) }
        xhr.send(init.body)
      })
    }

    function translate(props, key, params) {
      return typeof props.t === 'function' ? props.t(key, params) : key
    }

    function fileAddress(sessionId, path) {
      const normalized = String(path).replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
      const encoded = normalized.split('/')
        .map(segment => encodeURIComponent(segment).replace(/%3A/gi, ':'))
        .join('/')
      return `dsh-resource://file/session/${encodeURIComponent(String(sessionId))}/${encoded}`
    }

    function rawUrl(path) {
      return routeUrl(`api/dsh-library/raw?path=${encodeURIComponent(path)}`)
    }

    const TEXT_EXTENSIONS = new Set([
      'txt', 'md', 'markdown', 'json', 'jsonl', 'csv', 'tsv', 'log', 'py', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
      'css', 'scss', 'less', 'xml', 'yml', 'yaml', 'ini', 'conf', 'cfg', 'sh', 'ps1', 'bat', 'cmd', 'sql', 'toml',
      'gitignore', 'env', 'properties', 'rst', 'tex', 'c', 'h', 'cpp', 'hpp', 'java', 'go', 'rs', 'rb', 'php',
    ])

    function previewKind(ext) {
      const value = String(ext || '').toLowerCase()
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg'].includes(value)) return 'image'
      if (value === 'pdf') return 'pdf'
      if (value === 'html' || value === 'htm') return 'html'
      if (value === 'xlsx') return 'sheet'
      if (['doc', 'docx', 'xls', 'ppt', 'pptx'].includes(value)) return 'office'
      if (['mp3', 'wav', 'm4a', 'ogg'].includes(value)) return 'audio'
      if (['mp4', 'webm', 'mov'].includes(value)) return 'video'
      if (TEXT_EXTENSIONS.has(value)) return 'text'
      return 'other'
    }

    function humanSize(bytes) {      const value = Number(bytes)
      if (!Number.isFinite(value) || value < 0) return ''
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
      return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`
    }

    function humanTime(ms) {
      const value = Number(ms)
      if (!Number.isFinite(value) || value <= 0) return ''
      const date = new Date(value)
      const pad = number => String(number).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function typeLabel(ext) {
      const value = String(ext || '').toUpperCase()
      return value.length > 4 ? value.slice(0, 4) : value || 'FILE'
    }

    function stripDateSuffix(name) {
      return String(name)
    }

    const GROUP_ORDER = ['报告', '数据', '代码', '技能', '图片', '其他']

    /** Stable fingerprint of one tree answer: unchanged answers skip re-rendering. */
    function librarySignature(answer) {
      const tasks = answer?.tasks ?? []
      const base = tasks
        .map(task => `${task.name}:${task.fileCount}:${Math.round(Number(task.updatedAt) || 0)}:${task.favorite === true ? 1 : 0}`)
        .join('|')
      const favorites = Array.isArray(answer?.favorites) ? answer.favorites.join(',') : ''
      return `${base}#${favorites}`
    }

    /** One transient message shared by the panel and the document menu. */
    function Notice({ notice }) {
      if (notice === null) return null
      return h('div', { role: 'status', className: 'dshlib-notice' }, notice)
    }

    function useNotice() {
      const [notice, setNotice] = React.useState(null)
      const timer = React.useRef(null)
      const show = React.useCallback((text) => {
        setNotice(text)
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = setTimeout(() => { setNotice(null) }, 2200)
      }, [])
      React.useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current) }, [])
      return [notice, show]
    }

    const listStyle = { listStyle: 'none', margin: 0, padding: 0 }

    const triggerStyle = {
      flex: '0 0 auto',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 32,
      height: 32,
      marginLeft: 4,
      padding: 0,
      border: '1px solid color-mix(in srgb, currentColor 22%, transparent)',
      borderRadius: 8,
      background: 'transparent',
      color: 'inherit',
      cursor: 'pointer',
    }

    const controlStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '7px 9px',
      border: '1px solid color-mix(in srgb, currentColor 26%, transparent)',
      borderRadius: 8,
      background: 'transparent',
      color: 'inherit',
      font: 'inherit',
      fontSize: 14,
    }

    const inputStyle = { ...controlStyle, padding: '6px 9px', fontSize: 13 }

    const labelStyle = { display: 'block', marginBottom: 6, fontSize: 13 }

    const hintStyle = {
      margin: '10px 0 0',
      fontSize: 12.5,
      lineHeight: 1.5,
      opacity: 0.72,
      wordBreak: 'break-all',
    }

    const errorStyle = {
      margin: '10px 0 0',
      fontSize: 12.5,
      lineHeight: 1.5,
      color: '#e5484d',
      wordBreak: 'break-word',
    }

    function FolderPlusIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 15, height: 15, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M2 3.6c0-.6.5-1.1 1.1-1.1h3l1.3 1.4h4.5c.6 0 1.1.5 1.1 1.1v6.4c0 .6-.5 1.1-1.1 1.1H3.1c-.6 0-1.1-.5-1.1-1.1z' }),
        h('path', { d: 'M8 7.4v3.2M6.4 9h3.2' }),
      )
    }

    function LibraryIcon({ size, active, goHome }) {
      const edge = typeof size === 'number' ? size : 18
      return h('svg', {
        viewBox: '0 0 16 16', width: edge, height: edge, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
        onClick: (event) => {
          if (active !== true) return
          // A second click on the active entry returns to the Conversation; the
          // sidebar row would otherwise just re-select this panel.
          event.preventDefault()
          event.stopPropagation()
          if (typeof goHome === 'function') goHome()
        },
      },
        h('path', { d: 'M2.5 3.2c1.6-.6 3.2-.6 4.6 0 .7.3 1.2.7 1.4 1v9c-.2-.3-.7-.7-1.4-1-1.4-.6-3-.6-4.6 0z' }),
        h('path', { d: 'M13.5 3.2c-1.6-.6-3.2-.6-4.6 0-.7.3-1.2.7-1.4 1v9c.2-.3.7-.7 1.4-1 1.4-.6 3-.6 4.6 0z' }),
      )
    }

    function NewTaskAction(props) {
      const { children } = props
      const [open, setOpen] = React.useState(false)
      const [sequence, setSequence] = React.useState(0)
      const label = translate(props, 'action.label')
      const trigger = h('button', {
        type: 'button',
        style: triggerStyle,
        title: label,
        'aria-label': translate(props, 'action.aria'),
        onClick: () => {
          setSequence(value => value + 1)
          setOpen(true)
        },
      }, h(FolderPlusIcon))
      return h(React.Fragment, null,
        children,
        trigger,
        open
          ? h(NewTaskDialog, {
            key: sequence,
            t: props.t,
            createTask: props.createTask,
            onClose: () => { setOpen(false) },
          })
          : null,
      )
    }

    function NewTaskDialog({ t, createTask, onClose }) {
      const props = { t }
      const [name, setName] = React.useState('')
      const [category, setCategory] = React.useState('')
      const [creatingCategory, setCreatingCategory] = React.useState(false)
      const [customCategory, setCustomCategory] = React.useState('')
      const [categories, setCategories] = React.useState([])
      const [root, setRoot] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      React.useEffect(() => {
        let alive = true
        requestJson('api/dsh-new-task/config', { method: 'GET' }).then((answer) => {
          if (!alive || answer?.ok !== true) return
          if (typeof answer.rootDirectory === 'string') setRoot(answer.rootDirectory)
          if (Array.isArray(answer.categories)) setCategories(answer.categories.filter(item => typeof item === 'string'))
        })
        return () => { alive = false }
      }, [])
      const trimmed = name.trim()
      const chosenCategory = creatingCategory ? customCategory.trim() : category
      const folder = trimmed === '' ? '' : `${trimmed}-${dateCode(new Date())}`
      const location = [root, chosenCategory].filter(part => part !== '').join('\\')
      const submit = () => {
        if (busy || trimmed === '') return
        if (creatingCategory && chosenCategory === '') {
          setError(translate(props, 'error.needCategory'))
          return
        }
        setBusy(true)
        setError(null)
        createTask(trimmed, chosenCategory).then((result) => {
          if (result?.ok === true) {
            onClose()
            return
          }
          setBusy(false)
          setError(failureText(props, result))
        }, (failure) => {
          setBusy(false)
          setError(translate(props, 'error.create', { message: failure?.message ?? String(failure) }))
        })
      }
      const categoryControl = h(React.Fragment, null,
        h('select', {
          id: 'dsh-new-task-category',
          style: { ...controlStyle, marginBottom: creatingCategory ? 8 : 0 },
          value: creatingCategory ? NEW_CATEGORY : category,
          disabled: busy,
          onChange: (event) => {
            setError(null)
            if (event.target.value === NEW_CATEGORY) {
              setCreatingCategory(true)
              return
            }
            setCreatingCategory(false)
            setCategory(event.target.value)
          },
        },
          h('option', { value: '' }, translate(props, 'dialog.categoryNone')),
          ...categories.map(item => h('option', { key: item, value: item }, item)),
          h('option', { value: NEW_CATEGORY }, translate(props, 'dialog.categoryNew')),
        ),
        creatingCategory
          ? h('input', {
            style: controlStyle,
            value: customCategory,
            disabled: busy,
            placeholder: translate(props, 'dialog.categoryPlaceholder'),
            spellCheck: false,
            onChange: (event) => { setCustomCategory(event.target.value); setError(null) },
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            },
          })
          : null,
      )
      const footer = h(React.Fragment, null,
        h(Button, { variant: 'outline', disabled: busy, onClick: () => { if (!busy) onClose() } }, translate(props, 'dialog.cancel')),
        h(Button, { variant: 'primary', disabled: busy || trimmed === '', onClick: submit },
          busy ? translate(props, 'dialog.creating') : translate(props, 'dialog.create')),
      )
      return h(Modal, {
        open: true,
        onClose: () => { if (!busy) onClose() },
        closeLabel: translate(props, 'dialog.close'),
        title: translate(props, 'dialog.title'),
        description: translate(props, 'dialog.description'),
        footer,
      },
        h('div', null,
          h('label', { htmlFor: 'dsh-new-task-name', style: labelStyle }, translate(props, 'dialog.nameLabel')),
          h('input', {
            id: 'dsh-new-task-name',
            style: { ...controlStyle, marginBottom: 14 },
            value: name,
            autoFocus: true,
            'data-modal-autofocus': true,
            disabled: busy,
            placeholder: translate(props, 'dialog.placeholder'),
            spellCheck: false,
            onChange: (event) => { setName(event.target.value); setError(null) },
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            },
          }),
          h('label', { htmlFor: 'dsh-new-task-category', style: labelStyle }, translate(props, 'dialog.categoryLabel')),
          categoryControl,
          h('p', { style: hintStyle }, folder === ''
            ? translate(props, 'dialog.previewEmpty')
            : translate(props, 'dialog.preview', { folder })),
          location === '' ? null : h('p', { style: hintStyle }, translate(props, 'dialog.location', { root: location })),
          error === null ? null : h('p', { role: 'alert', style: errorStyle }, error),
        ))
    }

    function failureText(props, result) {
      const reason = result?.error?.reason
      const message = result?.error?.message || String(reason ?? 'unknown')
      if (reason === 'network') return translate(props, 'error.network')
      if (reason === 'bad-answer') return translate(props, 'error.badAnswer')
      if (reason === 'workspace-failed') return translate(props, 'error.workspace', { message })
      if (reason === 'open-failed') return translate(props, 'error.open', { message })
      return translate(props, 'error.create', { message })
    }

    /** Row of the task list on the left of the panel. */
    function TaskRow({ task, selected, onSelect, t }) {
      return h('li', { style: listStyle },
        h('button', {
          type: 'button',
          className: 'dshlib-task',
          'data-active': selected === true ? 'true' : 'false',
          onClick: onSelect,
          title: task.path,
        },
          h('span', { className: 'dshlib-task-icon' }, h(FolderIcon, { size: 14 })),
          h('span', { className: 'dshlib-task-name' }, task.name),
          task.favorite === true ? h('span', { className: 'dshlib-star', title: t('file.favoriteOn') }, '★') : null,
          h('span', { className: 'dshlib-pill' }, String(task.fileCount))))
    }

    const sheetHead = {
      position: 'sticky', top: 0, background: 'var(--dshlib-hover)', color: 'var(--dshlib-fg2)', fontWeight: 600,
      padding: '4px 8px', borderBottom: '1px solid var(--dshlib-border)', fontSize: 11.5, textAlign: 'center', zIndex: 1,
    }
    const sheetCell = {
      padding: '4px 8px', borderBottom: '1px solid var(--dshlib-border)', whiteSpace: 'nowrap',
      maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12.5,
    }

    function columnName(index) {
      let name = ''
      let value = index + 1
      while (value > 0) {
        const remainder = (value - 1) % 26
        name = String.fromCharCode(65 + remainder) + name
        value = Math.floor((value - 1) / 26)
      }
      return name
    }

    /** Rendered spreadsheet grid for .xlsx documents, with sheet tabs and formatting. */
    function SheetTable({ sheet }) {
      const [active, setActive] = React.useState(0)
      const sheets = Array.isArray(sheet.sheets) ? sheet.sheets : []
      const current = sheets[Math.min(active, sheets.length - 1)]
      if (current === undefined) return h('div', { className: 'dshlib-center' }, '没有可显示的工作表')
      const rows = current.rows ?? []
      const columns = rows.reduce((max, row) => Math.max(max, row.length), 0)
      const widths = current.widths ?? []
      return h('div', { style: { height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 } },
        h('div', { style: { flex: '1 1 auto', minHeight: 0, overflow: 'auto' } },
          h('table', { style: { borderCollapse: 'collapse', minWidth: '100%' } },
            h('colgroup', null,
              h('col', { style: { width: 46 } }),
              Array.from({ length: columns }, (_, column) => h('col', {
                key: column,
                style: { width: `${widths[column] ?? 96}px` },
              }))),
            h('thead', null, h('tr', null,
              h('th', { style: { ...sheetHead, left: 0, zIndex: 2 } }, ''),
              Array.from({ length: columns }, (_, column) => h('th', { key: column, style: sheetHead }, columnName(column))))),
            h('tbody', null, rows.map((row, rowIndex) => h('tr', { key: rowIndex },
              h('th', { style: { ...sheetHead, left: 0, zIndex: 2, textAlign: 'right' } }, String(rowIndex + 1)),
              row.map((cell, column) => {
                if (cell === undefined || cell === null || cell.skip === 1) return null
                const style = {
                  ...sheetCell,
                  ...(cell.b === 1 ? { fontWeight: 700 } : {}),
                  ...(cell.f === undefined ? {} : { background: cell.f }),
                  ...(cell.a === 'center' ? { textAlign: 'center' } : {}),
                  ...(cell.a === 'right' ? { textAlign: 'right' } : {}),
                }
                return h('td', {
                  key: column,
                  style,
                  title: String(cell.v ?? ''),
                  colSpan: cell.cs > 1 ? cell.cs : undefined,
                  rowSpan: cell.rs > 1 ? cell.rs : undefined,
                }, cell.v ?? '')
              })))))),
        h('div', {
          style: {
            flex: '0 0 auto', display: 'flex', gap: 2, overflowX: 'auto', padding: '4px 6px',
            borderTop: '1px solid var(--dshlib-border)',
          },
        }, sheets.map((item, index) => h('button', {
          key: item.name,
          type: 'button',
          onClick: () => { setActive(index) },
          style: {
            border: 'none', borderRadius: 6, padding: '3px 10px', fontSize: 11.5, cursor: 'pointer',
            whiteSpace: 'nowrap',
            background: index === active ? 'var(--dshlib-accent-soft)' : 'transparent',
            color: index === active ? 'var(--dshlib-accent)' : 'inherit',
          },
        }, item.name))),
      )
    }

    function isMarkdown(ext) {
      return ['md', 'markdown', 'mdown'].includes(String(ext ?? '').toLowerCase())
    }

    function escapeHtml(text) {
      return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    }

    function inlineMarkdown(text) {
      return escapeHtml(text)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    }

    /** Minimal, dependency-free Markdown renderer for the preview pane. */
    function renderMarkdown(source) {
      const lines = source.split(/\r?\n/)
      const html = []
      let list = null
      let inCode = false
      const closeList = () => {
        if (list !== null) { html.push(`</${list}>`); list = null }
      }
      for (const line of lines) {
        if (/^```/.test(line)) {
          closeList()
          if (inCode) { html.push('</code></pre>'); inCode = false } else { html.push('<pre class="dshlib-md-code"><code>'); inCode = true }
          continue
        }
        if (inCode) { html.push(`${escapeHtml(line)}\n`); continue }
        if (/^\s*$/.test(line)) { closeList(); continue }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading !== null) {
          closeList()
          const level = heading[1].length
          html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`)
          continue
        }
        if (/^\s*([-*_])\s*\1\s*\1[\s\S]*$/.test(line)) { closeList(); html.push('<hr/>'); continue }
        const quote = /^>\s?(.*)$/.exec(line)
        if (quote !== null) { closeList(); html.push(`<blockquote>${inlineMarkdown(quote[1])}</blockquote>`); continue }
        const bullet = /^\s*[-*+]\s+(.*)$/.exec(line)
        const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
        if (bullet !== null || ordered !== null) {
          const wanted = bullet !== null ? 'ul' : 'ol'
          if (list !== wanted) { closeList(); html.push(`<${wanted}>`); list = wanted }
          html.push(`<li>${inlineMarkdown((bullet ?? ordered)[1])}</li>`)
          continue
        }
        closeList()
        html.push(`<p>${inlineMarkdown(line)}</p>`)
      }
      closeList()
      if (inCode) html.push('</code></pre>')
      return html.join('\n')
    }

    /** Highlight common code syntax without a dependency. */
    function highlightCode(source) {
      const pattern = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`|#[^\n]*|\/\/[^\n]*|\b\d+(?:\.\d+)?\b|\b(?:def|class|import|from|return|if|elif|else|for|while|in|not|and|or|None|True|False|async|await|with|as|lambda|try|except|finally|raise|yield|pass|const|let|var|function|new|this|typeof|instanceof|export|default|switch|case|break|continue|throw|catch|public|private|static|void|int|float|string|bool|struct|func|package|type|interface)\b)/g
      let output = ''
      let last = 0
      let match = pattern.exec(source)
      while (match !== null) {
        output += escapeHtml(source.slice(last, match.index))
        const token = match[0]
        const kind = /^['"`]/.test(token) ? 'str' : /^(#|\/\/)/.test(token) ? 'com' : /^\d/.test(token) ? 'num' : 'kw'
        output += `<span class="dshlib-${kind}">${escapeHtml(token)}</span>`
        last = match.index + token.length
        match = pattern.exec(source)
      }
      return output + escapeHtml(source.slice(last))
    }

    function isCodeExt(ext) {
      return ['py', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'sh', 'bash', 'ps1', 'yml', 'yaml', 'toml', 'ini', 'css', 'sql', 'go', 'rs', 'java', 'c', 'h', 'cpp'].includes(String(ext ?? '').toLowerCase())
    }

    /** One document row with its action menu. */
    function FileRow({ file, selected, onOpen, onAction, t }) {
      const [menuOpen, setMenuOpen] = React.useState(false)
      const buttonRef = React.useRef(null)
      const [anchor, setAnchor] = React.useState(null)
      const openMenu = (event) => {
        event.stopPropagation()
        const rect = buttonRef.current?.getBoundingClientRect()
        setAnchor(rect === undefined || rect === null ? null : { top: rect.bottom + 4, left: Math.max(8, rect.right - 190) })
        setMenuOpen(true)
      }
      React.useEffect(() => {
        if (!menuOpen) return undefined
        const close = () => { setMenuOpen(false) }
        document.addEventListener('mousedown', close)
        document.addEventListener('keydown', close)
        return () => {
          document.removeEventListener('mousedown', close)
          document.removeEventListener('keydown', close)
        }
      }, [menuOpen])
      const items = [
        { key: 'preview', label: t('file.preview'), run: () => { onOpen(file) } },
        { key: 'download', label: t('file.download'), run: () => { onAction('download', file) } },
        { key: 'open', label: t('file.open'), run: () => { onAction('open', file) } },
        { key: 'reveal', label: t('file.reveal'), run: () => { onAction('reveal', file) } },
        { key: 'copyPath', label: t('file.copyPath'), run: () => { onAction('copyPath', file) } },
        { key: 'favorite', label: file.favorite === true ? t('file.favoriteOff') : t('file.favoriteOn'), run: () => { onAction('favorite', file) } },
        { key: 'info', label: t('file.info'), run: () => { onAction('info', file) } },
      ]
      return h('li', { style: listStyle },
        h('div', {
          role: 'button',
          tabIndex: 0,
          className: 'dshlib-file',
          'data-active': selected === true ? 'true' : 'false',
          onClick: () => { onOpen(file) },
          onKeyDown: (event) => { if (event.key === 'Enter') onOpen(file) },
        },
          h('span', { className: 'dshlib-tile', 'data-group': typeof file.group === 'string' ? file.group : '其他' }, typeLabel(file.ext)),
          h('span', { className: 'dshlib-file-main' },
            h('span', { className: 'dshlib-file-name' }, file.name)),
          file.favorite === true ? h('span', { className: 'dshlib-star', title: t('file.favoriteOn') }, '★') : null,
          h('span', { className: 'dshlib-size' }, humanSize(file.size)),
          h('button', {
            ref: buttonRef,
            type: 'button',
            className: 'dshlib-iconbtn',
            title: t('file.more'),
            'aria-label': t('file.more'),
            onClick: openMenu,
            onMouseDown: (event) => { event.stopPropagation() },
          }, '···'),
        ),
        menuOpen && anchor !== null
          ? h('div', {
            className: 'dshlib-menu',
            style: { top: anchor.top, left: anchor.left },
            onMouseDown: (event) => { event.stopPropagation() },
          }, items.map(item => h('button', {
            key: item.key,
            type: 'button',
            className: 'dshlib-menuitem',
            onClick: () => {
              setMenuOpen(false)
              item.run()
            },
          }, item.label)))
          : null,
      )
    }

    /**
     * In-panel document preview: images, PDF, HTML, media and text render
     * directly; Office files are converted to PDF by the Host; everything else
     * offers download/native-open/right-sidebar actions.
     * @param props - the file, localized text, and injected host calls.
     * @returns the preview column.
     */
    function PreviewPane({ file, t, renderOffice, openDocument, fileAction, onClose }) {
      const kind = previewKind(file.ext)
      const [state, setState] = React.useState({ phase: 'loading' })
      const [expanded, setExpanded] = React.useState(false)
      const mdRef = React.useRef(null)
      const headings = React.useMemo(() => {
        if (!isMarkdown(file.ext)) return []
        return [...String(state.text ?? '').matchAll(/^(#{1,6})\s+(.+)$/gm)]
          .map(match => ({ level: match[1].length, text: match[2] }))
      }, [state.text, file.ext])
      React.useEffect(() => {
        let alive = true
        let objectUrl = null
        const controller = new AbortController()
        setState({ phase: 'loading' })
        if (kind === 'image' || kind === 'pdf' || kind === 'html' || kind === 'audio' || kind === 'video') {
          setState({ phase: 'ready', url: rawUrl(file.path) })
        } else if (kind === 'text') {
          requestJson(`api/dsh-library/text?path=${encodeURIComponent(file.path)}`, { method: 'GET' }).then((answer) => {
            if (!alive) return
            if (answer?.ok === true) {
              setState({
                phase: 'ready',
                text: answer.text,
                truncated: answer.truncated === true,
                size: answer.size,
              })
            } else {
              setState({ phase: 'error', message: answer?.error?.message ?? '读取失败' })
            }
          }, (error) => {
            if (alive) setState({ phase: 'error', message: error?.message ?? String(error) })
          })
        } else if (kind === 'sheet') {
          requestJson(`api/dsh-library/sheet?path=${encodeURIComponent(file.path)}`, { method: 'GET' }).then((answer) => {
            if (!alive) return
            if (answer?.ok === true) setState({ phase: 'ready', sheet: answer })
            else setState({ phase: 'error', message: answer?.error?.message ?? '表格读取失败' })
          }, (error) => {
            if (alive) setState({ phase: 'error', message: error?.message ?? String(error) })
          })
        } else if (kind === 'office' && typeof renderOffice === 'function') {
          Promise.resolve(renderOffice(file.path, controller.signal)).then((result) => {
            if (!alive) return
            if (result?.ok !== true) {
              setState({ phase: 'error', message: result?.error?.message ?? 'Office 转换失败' })
              return
            }
            objectUrl = URL.createObjectURL(new Blob([result.value?.data], { type: 'application/pdf' }))
            setState({ phase: 'ready', url: objectUrl })
          }, (error) => {
            if (alive) setState({ phase: 'error', message: error?.message ?? String(error) })
          })
        } else {
          setState({ phase: 'unsupported' })
        }
        return () => {
          alive = false
          controller.abort()
          if (objectUrl !== null) URL.revokeObjectURL(objectUrl)
        }
      }, [file.path, kind])
      const header = h('div', { className: 'dshlib-prevhead' },
        h('span', { className: 'dshlib-prevname', title: file.path }, file.rel),
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          onClick: () => { openDocument(file.path) },
        }, t('preview.rightSidebar')),
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          onClick: () => { fileAction('open', file) },
        }, '用默认应用编辑'),
        state.text === undefined
          ? null
          : h('button', {
            type: 'button',
            className: 'dshlib-btn',
            onClick: () => { void navigator.clipboard?.writeText(state.text) },
          }, '复制全文'),
        h('button', {
          type: 'button',
          className: 'dshlib-iconbtn',
          title: t('preview.close'),
          'aria-label': t('preview.close'),
          onClick: onClose,
        }, '×'),
      )
      const actions = h('div', { style: { display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' } },
        h('button', { type: 'button', className: 'dshlib-btn', onClick: () => { fileAction('download', file) } }, t('preview.download')),
        h('button', { type: 'button', className: 'dshlib-btn', onClick: () => { fileAction('open', file) } }, t('preview.open')),
      )
      let body = null
      if (state.phase === 'loading') {
        body = h('div', { className: 'dshlib-center' }, t('preview.loading'))
      } else if (state.phase === 'error') {
        body = h('div', { className: 'dshlib-center', style: { display: 'block', paddingTop: 24 } },
          h('div', { style: { color: '#e5484d', lineHeight: 1.7, wordBreak: 'break-word' } }, state.message),
          actions)
      } else if (state.phase === 'unsupported') {
        body = h('div', { className: 'dshlib-center', style: { display: 'block', paddingTop: 24 } },
          h('div', null, t('preview.unsupported')),
          actions)
      } else if (state.phase === 'ready') {
        if (state.sheet !== undefined) {
          body = h(SheetTable, { sheet: state.sheet })
        } else if (state.text !== undefined) {
          // Very large text is rendered in full only on request: laying out
          // millions of characters on every panel update made the view janky.
          const full = state.text
          const collapsed = expanded !== true && full.length > 200000
          const shown = collapsed ? full.slice(0, 200000) : full
          body = h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
            state.truncated === true
              ? h('div', { className: 'dshlib-banner', 'data-tone': 'warn' },
                t('preview.truncated', { size: humanSize(state.size), shown: humanSize(8 * 1024 * 1024) }))
              : null,
            collapsed
              ? h('div', { className: 'dshlib-banner' },
                h('span', { style: { opacity: 0.75 } }, t('preview.partial', { chars: shown.length.toLocaleString() })),
                h('button', {
                  type: 'button',
                  className: 'dshlib-btn',
                  onClick: () => { setExpanded(true) },
                }, t('preview.showAll', { size: humanSize(state.size) })))
              : null,
            h('div', { style: { flex: '1 1 auto', minHeight: 0, display: 'flex' } },
              headings.length > 0
                ? h('div', { className: 'dshlib-outline' }, headings.map((heading, index) => h('button', {
                  key: `${index}-${heading.text}`,
                  type: 'button',
                  className: 'dshlib-outline-item',
                  'data-level': String(heading.level),
                  onClick: () => {
                    const target = mdRef.current?.querySelectorAll('h1,h2,h3,h4').item(index)
                    if (target !== null && target !== undefined) target.scrollIntoView({ block: 'start', behavior: 'smooth' })
                  },
                }, heading.text)))
                : null,
              isMarkdown(file.ext)
                ? h('div', { ref: mdRef, className: 'dshlib-md', dangerouslySetInnerHTML: { __html: renderMarkdown(shown) } })
                : h('pre', {
                  className: 'dshlib-pre',
                  ...(isCodeExt(file.ext) && shown.length < 400000
                    ? { dangerouslySetInnerHTML: { __html: highlightCode(shown) } }
                    : { children: shown }),
                })))
        } else if (kind === 'image') {
          body = h('div', { style: { height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, overflow: 'auto' } },
            h('img', { src: state.url, alt: file.name, style: { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' } }))
        } else if (kind === 'audio') {
          body = h('div', { style: { padding: 20 } }, h('audio', { src: state.url, controls: true, style: { width: '100%' } }))
        } else if (kind === 'video') {
          body = h('div', { style: { padding: 12 } }, h('video', { src: state.url, controls: true, style: { width: '100%', maxHeight: '100%' } }))
        } else {
          body = h('iframe', {
            src: state.url,
            sandbox: kind === 'html' ? '' : undefined,
            style: { width: '100%', height: '100%', border: 'none', display: 'block', background: '#fff' },
            title: file.name,
          })
        }
      }
      return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
        header,
        h('div', { className: 'dshlib-prevbody' }, body),
      )
    }

    /**
     * Memoized preview: panel-level state changes (notices, favorites, polling)
     * must not re-render a possibly huge document body.
     */
    const PreviewPaneMemo = typeof React.memo === 'function'
      ? React.memo(PreviewPane, (previous, next) => previous.file.path === next.file.path)
      : PreviewPane

    /**
     * The 资料库 panel: task folders on the left, their documents on the right.
     * @param props - panel owner props, session hooks, and injected actions.
     * @returns the panel.
     */    function LibraryPanel(props) {
      const { list, openDocument, renderOffice, organize, fileAction, createTask, goHome } = props
      const t = typeof props.t === 'function' ? props.t : key => key
      const [notice, showNotice] = useNotice()
      const [state, setState] = React.useState({ phase: 'loading', data: null, error: null })
      const [selectedTask, setSelectedTask] = React.useState(panelMemory.selectedTask)
      const [selectedFile, setSelectedFile] = React.useState(panelMemory.selectedFile)
      const [query, setQuery] = React.useState(panelMemory.query)
      const [favoritesOnly, setFavoritesOnly] = React.useState(panelMemory.favoritesOnly)
      const [paneWidth, setPaneWidth] = React.useState(panelMemory.paneWidth ?? 244)
      const [previewWidth, setPreviewWidth] = React.useState(panelMemory.previewWidth ?? 480)
      const [refreshing, setRefreshing] = React.useState(false)
      const [updatedAt, setUpdatedAt] = React.useState(0)
      const [info, setInfo] = React.useState(null)
      const [showNewTask, setShowNewTask] = React.useState(false)
      const [exportOpen, setExportOpen] = React.useState(false)
      const [includeSessionsInExport, setIncludeSessionsInExport] = React.useState(true)
      const [importing, setImporting] = React.useState(false)
      const [restartNotice, setRestartNotice] = React.useState(false)
      const fileInputRef = React.useRef(null)
      React.useEffect(() => { panelMemory.selectedTask = selectedTask }, [selectedTask])
      React.useEffect(() => { panelMemory.selectedFile = selectedFile }, [selectedFile])
      React.useEffect(() => { panelMemory.query = query }, [query])
      React.useEffect(() => { panelMemory.favoritesOnly = favoritesOnly }, [favoritesOnly])
      React.useEffect(() => { panelMemory.paneWidth = paneWidth }, [paneWidth])
      React.useEffect(() => { panelMemory.previewWidth = previewWidth }, [previewWidth])
      React.useEffect(() => {
        if (panelMemory.error === null) return
        showNotice(t('notice.failed', { message: panelMemory.error }))
        panelMemory.error = null
      }, [showNotice, t])
      const listRef = React.useRef(list)
      listRef.current = list
      const tRef = React.useRef(t)
      tRef.current = t
      const signatureRef = React.useRef('')
      const load = React.useCallback((silent) => {
        const started = Date.now()
        if (silent !== true) setRefreshing(true)
        const settle = (callback) => {
          // Keep the manual refresh visibly busy for a moment even on a fast reply.
          const wait = silent === true ? 0 : Math.max(0, 450 - (Date.now() - started))
          setTimeout(callback, wait)
        }
        listRef.current().then((answer) => {
          settle(() => {
            setRefreshing(false)
            if (answer?.ok === true) {
              const signature = librarySignature(answer)
              if (signature !== signatureRef.current) {
                signatureRef.current = signature
                setState({ phase: 'ready', data: answer, error: null })
                setSelectedTask(current => current ?? (answer.tasks?.[0]?.name ?? null))
                setUpdatedAt(Date.now())
              } else if (silent !== true) {
                setUpdatedAt(Date.now())
              }
              if (silent !== true) showNotice(tRef.current('notice.refreshed', { tasks: String(answer.tasks?.length ?? 0) }))
            } else {
              setState({ phase: 'error', data: null, error: answer?.error?.message ?? '无法连接本地 Host' })
            }
          })
        }, (error) => {
          settle(() => {
            setRefreshing(false)
            setState({ phase: 'error', data: null, error: error?.message ?? String(error) })
          })
        })
      }, [showNotice])
      React.useEffect(() => {
        load(true)
        const id = setInterval(() => { if (document.hidden !== true) load(true) }, 8000)
        return () => { clearInterval(id) }
      }, [load])
      const tasks = state.data?.tasks ?? []
      const visibleTasks = favoritesOnly
        ? tasks.filter(task => task.favorite === true || task.files.some(file => file.favorite === true))
        : tasks
      const task = visibleTasks.find(item => item.name === selectedTask) ?? visibleTasks[0] ?? null
      const files = (task?.files ?? [])
        .filter(file => (favoritesOnly ? file.favorite === true : true))
        .filter(file => query === ''
          || file.name.toLowerCase().includes(query.toLowerCase())
          || file.rel.toLowerCase().includes(query.toLowerCase()))
      const previewFile = selectedFile === null
        ? null
        : (task?.files ?? []).find(file => file.path === selectedFile) ?? null
      const attemptedOrganize = React.useRef(new Set())
      React.useEffect(() => {
        if (task === null || task.organized === true) return
        if (attemptedOrganize.current.has(task.path)) return
        attemptedOrganize.current.add(task.path)
        Promise.resolve(organize(task.path)).then((answer) => {
          if (answer?.ok !== true || answer.skipped === true) return
          showNotice(t('notice.organized', { moved: String(answer.moved ?? 0) }))
          setSelectedFile(null)
          load(true)
        }, () => {})
      }, [task, organize, load, showNotice, t])
      const [closedGroups, setClosedGroups] = React.useState({})
      const grouped = (() => {
        const map = new Map()
        for (const file of files) {
          const group = typeof file.group === 'string' && file.group !== '' ? file.group : '其他'
          if (!map.has(group)) map.set(group, [])
          map.get(group).push(file)
        }
        return [...map.entries()].sort((left, right) => {
          const leftIndex = GROUP_ORDER.indexOf(left[0])
          const rightIndex = GROUP_ORDER.indexOf(right[0])
          return (leftIndex === -1 ? 99 : leftIndex) - (rightIndex === -1 ? 99 : rightIndex)
        })
      })()
      const open = (file) => {
        setSelectedFile(file.path)
      }
      const startExport = () => {
        const url = routeUrl(`api/dsh-library/export?sessions=${includeSessionsInExport ? '1' : '0'}`)
        const link = document.createElement('a')
        link.href = url
        link.rel = 'noopener'
        document.body.appendChild(link)
        link.click()
        link.remove()
        setExportOpen(false)
        showNotice(t('export.downloading'))
      }
      const startImport = (event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file === undefined || file === null) return
        const started = Date.now()
        setImporting(true)
        requestJson('api/dsh-library/import?sessions=1&overwrite=0', {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream' },
          body: file,
        }).then((answer) => {
          setImporting(false)
          if (answer?.ok !== true) {
            showNotice(t('notice.failed', { message: answer?.error?.message ?? '导入失败' }))
            return
          }
          showNotice(t('import.done', { files: String(answer.imported), skipped: String(answer.skipped) }))
          if (Number(answer.sessionsImported) > 0) setRestartNotice(true)
          void started
          load(true)
        }, (error) => {
          setImporting(false)
          showNotice(t('notice.failed', { message: error?.message ?? String(error) }))
        })
      }
      const setFavoriteOptimistically = (path, value) => {
        signatureRef.current = ''
        setState((current) => {
          if (current.data === null) return current
          const nextTasks = current.data.tasks.map(task => ({
            ...task,
            files: task.files.map(file => (file.path === path ? { ...file, favorite: value } : file)),
          }))
          const favorites = value === true
            ? [...new Set([...(current.data.favorites ?? []), path])]
            : (current.data.favorites ?? []).filter(item => item !== path)
          return { ...current, data: { ...current.data, tasks: nextTasks, favorites } }
        })
      }
      const onAction = (kind, file) => {
        const favorite = kind === 'favorite'
        const nextFavorite = favorite ? file.favorite !== true : undefined
        if (favorite) setFavoriteOptimistically(file.path, nextFavorite)
        Promise.resolve(fileAction(kind, file)).then((result) => {
          if (result?.kind === 'info') {
            setInfo(result.info)
            return
          }
          if (result?.error !== undefined) {
            if (favorite) setFavoriteOptimistically(file.path, nextFavorite !== true)
            showNotice(t('notice.failed', { message: result.error }))
            return
          }
          if (result?.notice !== undefined) showNotice(result.notice)
        }, (error) => {
          if (favorite) setFavoriteOptimistically(file.path, nextFavorite !== true)
          showNotice(t('notice.failed', { message: error?.message ?? String(error) }))
        })
      }
      const startResize = (event) => {
        event.preventDefault()
        const startX = event.clientX
        const startWidth = paneWidth
        const move = (moveEvent) => {
          setPaneWidth(Math.min(520, Math.max(180, startWidth + moveEvent.clientX - startX)))
        }
        const stop = () => {
          document.removeEventListener('mousemove', move)
          document.removeEventListener('mouseup', stop)
          document.body.style.cursor = ''
          document.body.style.userSelect = ''
        }
        document.addEventListener('mousemove', move)
        document.addEventListener('mouseup', stop)
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
      }
      const startPreviewResize = (event) => {
        event.preventDefault()
        const startX = event.clientX
        const startWidth = previewWidth
        const move = (moveEvent) => {
          setPreviewWidth(Math.min(900, Math.max(280, startWidth - (moveEvent.clientX - startX))))
        }
        const stop = () => {
          document.removeEventListener('mousemove', move)
          document.removeEventListener('mouseup', stop)
          document.body.style.cursor = ''
          document.body.style.userSelect = ''
        }
        document.addEventListener('mousemove', move)
        document.addEventListener('mouseup', stop)
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
      }
      const head = h('div', { className: 'dshlib-header' },
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          title: t('panel.back'),
          onClick: () => { if (typeof goHome === 'function') goHome() },
        }, '←'),
        h('strong', { className: 'dshlib-title' }, t('panel.title')),
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          onClick: () => { setShowNewTask(true) },
        }, t('action.label')),
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          onClick: () => { setExportOpen(true) },
        }, t('panel.export')),
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          disabled: importing,
          onClick: () => { fileInputRef.current?.click() },
        }, importing ? t('import.running') : t('panel.import')),
        h('input', {
          ref: fileInputRef,
          type: 'file',
          accept: '.zip,application/zip',
          style: { display: 'none' },
          onChange: startImport,
        }),
        h('span', { className: 'dshlib-spacer' }),
        h('label', { className: 'dshlib-check' },
          h('input', {
            type: 'checkbox',
            checked: favoritesOnly,
            onChange: (event) => { setFavoritesOnly(event.target.checked) },
          }),
          t('panel.favorites')),
        h('button', {
          type: 'button',
          className: 'dshlib-btn',
          onClick: () => { load() },
          disabled: refreshing,
        }, refreshing ? t('panel.refreshing') : t('panel.refresh')),
      )
      if (state.phase === 'loading' && state.data === null) {
        return h('div', { className: 'dshlib-root' }, h(PanelStyles), head,
          h('div', { className: 'dshlib-center' }, t('panel.loading')))
      }
      if (state.phase === 'error') {
        return h('div', { className: 'dshlib-root' }, h(PanelStyles), head,
          h('div', { className: 'dshlib-center', style: { color: '#e5484d' } }, state.error))
      }
      return h('div', { className: 'dshlib-root' },
        h(PanelStyles),
        head,
        h('div', { className: 'dshlib-body' },
          h('div', { className: 'dshlib-tasks', style: { flex: `0 0 ${paneWidth}px` } },
            visibleTasks.length === 0
              ? h('div', { className: 'dshlib-empty' }, t('panel.empty'))
              : h('ul', { style: listStyle }, visibleTasks.map(item => h(TaskRow, {
                key: item.name,
                task: item,
                selected: task !== null && item.name === task.name,
                t,
                onSelect: () => { setSelectedTask(item.name); setSelectedFile(null) },
              })))),
          h('div', {
            className: 'dshlib-splitter',
            role: 'separator',
            'aria-orientation': 'vertical',
            title: '拖动调整任务栏宽度',
            onMouseDown: startResize,
          }),
          h('div', { className: 'dshlib-main' },
            h('div', { className: 'dshlib-toolbar' },
              h('span', { className: 'dshlib-path' }, task === null ? t('panel.noTask') : task.path),
              h('span', { className: 'dshlib-spacer' }),
              h('input', {
                className: 'dshlib-search',
                value: query,
                onChange: (event) => { setQuery(event.target.value) },
                placeholder: t('panel.search'),
              }),
            ),
            h('div', { className: 'dshlib-files' },
              task === null
                ? h('div', { className: 'dshlib-empty' }, t('panel.noTask'))
                : files.length === 0
                  ? h('div', { className: 'dshlib-empty' }, t('panel.emptyTask'))
                  : h('div', null, grouped.map(([group, groupFiles]) => {
                    const closed = closedGroups[group] === true
                    return h('div', { key: group },
                      h('button', {
                        type: 'button',
                        className: 'dshlib-group',
                        onClick: () => { setClosedGroups(current => ({ ...current, [group]: closed !== true })) },
                      },
                        h('span', { className: 'dshlib-chev' }, closed ? '▸' : '▾'),
                        h('span', null, group),
                        h('span', { style: { opacity: 0.6 } }, String(groupFiles.length))),
                      closed
                        ? null
                        : h('ul', { style: listStyle }, groupFiles.map(file => h(FileRow, {
                          key: file.path,
                          file,
                          t,
                          selected: selectedFile === file.path,
                          onOpen: open,
                          onAction,
                        }))))
                  }))),
          ),
          previewFile === null
            ? null
            : h('div', {
              className: 'dshlib-splitter',
              role: 'separator',
              'aria-orientation': 'vertical',
              title: '拖动调整预览宽度',
              onMouseDown: startPreviewResize,
            }),
          previewFile === null
            ? null
            : h('div', { className: 'dshlib-preview', style: { flex: `0 0 ${previewWidth}px`, maxWidth: '72%' } }, h(PreviewPaneMemo, {
              key: previewFile.path,
              file: previewFile,
              t,
              renderOffice,
              openDocument,
              fileAction,
              onClose: () => { setSelectedFile(null) },
            })),
        ),
        h('div', { className: 'dshlib-footer' }, t('panel.root', { root: state.data?.root ?? '' })
          + (updatedAt === 0 ? '' : ` · ${t('panel.updated', { time: humanTime(updatedAt) })}`)),
        showNewTask
          ? h(NewTaskDialog, {
            t: props.t,
            createTask,
            onClose: () => { setShowNewTask(false); load() },
          })
          : null,
        exportOpen
          ? h(Modal, {
            open: true,
            onClose: () => { setExportOpen(false) },
            closeLabel: t('dialog.close'),
            title: t('export.title'),
            description: t('export.description'),
            footer: h(React.Fragment, null,
              h(Button, { variant: 'outline', onClick: () => { setExportOpen(false) } }, t('dialog.cancel')),
              h(Button, { variant: 'primary', onClick: startExport }, t('export.start'))),
          },
            h('label', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 } },
              h('input', {
                type: 'checkbox',
                checked: includeSessionsInExport,
                onChange: (event) => { setIncludeSessionsInExport(event.target.checked) },
              }),
              t('export.sessions')),
            h('p', { style: hintStyle }, t('export.sessionsHint')))
          : null,
        restartNotice
          ? h(Modal, {
            open: true,
            onClose: () => { setRestartNotice(false) },
            closeLabel: t('import.ok'),
            title: t('import.restartTitle'),
            footer: h(Button, { variant: 'primary', onClick: () => { setRestartNotice(false) } }, t('import.ok')),
          }, h('p', { style: { fontSize: 13, lineHeight: 1.7 } }, t('import.restart')))
          : null,
        info === null ? null : h(Modal, {
          open: true,
          onClose: () => { setInfo(null) },
          closeLabel: t('dialog.close'),
          title: t('info.title'),
          footer: h(Button, { variant: 'primary', onClick: () => { setInfo(null) } }, t('dialog.close')),
        },
          h('div', { style: { fontSize: 13, lineHeight: 1.9, wordBreak: 'break-all' } },
            h('div', null, h('strong', null, t('info.name')), '：', info.name ?? ''),
            h('div', null, h('strong', null, t('info.path')), '：', info.path ?? ''),
            h('div', null, h('strong', null, t('info.size')), '：', humanSize(info.size)),
            h('div', null, h('strong', null, t('info.mtime')), '：', humanTime(info.mtime)),
          )),
        h(Notice, { notice }),
      )
    }

    /** The `···` menu in the document preview header. */
    function LibraryDocActions(props) {
      const t = typeof props.t === 'function' ? props.t : key => key
      const { fileAction } = props
      const [open, setOpen] = React.useState(false)
      const [anchor, setAnchor] = React.useState(null)
      const [notice, showNotice] = useNotice()
      const [info, setInfo] = React.useState(null)
      const buttonRef = React.useRef(null)
      const path = typeof props.absolutePath === 'string' ? props.absolutePath : ''
      React.useEffect(() => {
        if (!open) return undefined
        const close = () => { setOpen(false) }
        document.addEventListener('mousedown', close)
        document.addEventListener('keydown', close)
        return () => {
          document.removeEventListener('mousedown', close)
          document.removeEventListener('keydown', close)
        }
      }, [open])
      const toggle = (event) => {
        event.stopPropagation()
        const rect = buttonRef.current?.getBoundingClientRect()
        setAnchor(rect === undefined || rect === null ? null : { top: rect.bottom + 4, left: Math.max(8, rect.right - 210) })
        setOpen(value => !value)
      }
      const run = (kind) => {
        setOpen(false)
        Promise.resolve(fileAction(kind, { path, name: path.split('\\').pop() })).then((result) => {
          if (result?.kind === 'info') setInfo(result.info)
          else if (result?.notice !== undefined) showNotice(result.notice)
          else if (result?.error !== undefined) showNotice(t('notice.failed', { message: result.error }))
        }, (error) => showNotice(t('notice.failed', { message: error?.message ?? String(error) })))
      }
      const items = [
        ['float', t('file.float')],
        ['open', t('file.open')],
        ['reveal', t('file.reveal')],
        ['copyLink', t('file.copyLink')],
        ['copyPath', t('file.copyPath')],
        ['copyMarkdown', t('file.copyMarkdown')],
        ['download', t('file.download')],
        ['favorite', t('file.favoriteOn')],
        ['info', t('file.info')],
      ]
      return h(React.Fragment, null,
        h(PanelStyles),
        h('button', {
          ref: buttonRef,
          type: 'button',
          className: 'dshlib-iconbtn',
          title: t('file.more'),
          'aria-label': t('file.more'),
          onClick: toggle,
        }, '···'),
        open && anchor !== null
          ? h('div', {
            className: 'dshlib-menu',
            style: { top: anchor.top, left: anchor.left },
            onMouseDown: (event) => { event.stopPropagation() },
          }, items.map(([kind, label]) => h('button', {
            key: kind,
            type: 'button',
            className: 'dshlib-menuitem',
            onClick: () => { run(kind) },
          }, label)))
          : null,
        info === null ? null : h(Modal, {
          open: true,
          onClose: () => { setInfo(null) },
          closeLabel: t('dialog.close'),
          title: t('info.title'),
          footer: h(Button, { variant: 'primary', onClick: () => { setInfo(null) } }, t('dialog.close')),
        },
          h('div', { style: { fontSize: 13, lineHeight: 1.9, wordBreak: 'break-all' } },
            h('div', null, h('strong', null, t('info.name')), '：', info.name ?? ''),
            h('div', null, h('strong', null, t('info.path')), '：', info.path ?? ''),
            h('div', null, h('strong', null, t('info.size')), '：', humanSize(info.size)),
            h('div', null, h('strong', null, t('info.mtime')), '：', humanTime(info.mtime)),
          )),
        h(Notice, { notice }),
      )
    }

    return {
      inject: ['slots', 'locale', 'workspaces', 'uiWorkspace', 'sessions', 'sidebarRight', 'remote', 'remote.session', 'layout'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-new-task: dictionaries')
        const t = ctx.locale.bind(NS)

        const createTask = async (name, category) => {
          const created = await requestJson('api/dsh-new-task/folder', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name, category: category ?? '' }),
          })
          if (created?.ok !== true) return created ?? { ok: false, error: { reason: 'unknown', message: '' } }
          let workspace
          try {
            workspace = await ctx.workspaces.create({ path: created.path })
          } catch (failure) {
            return { ok: false, error: { reason: 'workspace-failed', message: failure?.message ?? String(failure) } }
          }
          try {
            await ctx.uiWorkspace.openWorkspace(workspace.workspaceId)
          } catch (failure) {
            return { ok: false, error: { reason: 'open-failed', message: failure?.message ?? String(failure) } }
          }
          return { ok: true, path: created.path, workspaceId: workspace.workspaceId }
        }

        const sessionId = () => {
          const snapshot = ctx.sessions.list.getSnapshot()
          const rows = Object.values(snapshot?.byId ?? {})
          const retained = rows.find(row => (row.retainedBy?.mainView ?? 0) > 0)
          if (retained !== undefined) return retained.id
          return rows[0]?.id
        }

        let officeRender = null
        ctx.inject(['remote.officeKit'], (scope) => {
          officeRender = (id, path, signal) => scope.remote.officeKit.render(id, path, 'foreground', signal)
          return () => { officeRender = null }
        })

        const renderOffice = (path, signal) => {
          const id = sessionId()
          if (id === undefined) {
            return Promise.resolve({ ok: false, error: { message: '请先打开一个会话，Office 预览需要会话作用域' } })
          }
          if (officeRender === null) {
            return Promise.resolve({ ok: false, error: { message: 'Office 预览服务不可用' } })
          }
          return Promise.resolve(officeRender(id, path, signal)).catch(error => ({
            ok: false, error: { message: error?.message ?? String(error) },
          }))
        }

        const openPreview = (path, destination) => {
          const id = sessionId()
          if (id === undefined) return { ok: false, error: 'no-session' }
          try {
            ctx.sidebarRight.openResource(fileAddress(id, path), destination === undefined ? undefined : { destination })
            return { ok: true }
          } catch (error) {
            return { ok: false, error: error?.message ?? String(error) }
          }
        }

        const goHome = () => {
          try {
            ctx.layout.selectPanel(null)
          } catch {
            // The layout service is optional; the sidebar itself still navigates.
          }
        }

        /**
         * Show the Conversation again, then open the document in its right
         * sidebar: a global main panel has no mounted session surface, so the
         * preview can only open once the Session is on screen.
         */
        const openDocument = async (path) => {
          const id = sessionId()
          if (id === undefined) return { ok: false, error: 'no-session' }
          let switched = false
          try {
            ctx.layout.selectPanel(null)
            switched = true
          } catch {
            switched = false
          }
          for (let attempt = 0; attempt < 40; attempt += 1) {
            try {
              const mounted = ctx.sidebarRight.mounted?.getSnapshot?.()
              const target = typeof mounted === 'string' && mounted !== '' ? mounted : id
              ctx.sidebarRight.openResource(fileAddress(target, path))
              return { ok: true }
            } catch (error) {
              if (attempt === 39) {
                const message = error?.message ?? String(error)
                panelMemory.error = message
                if (switched) {
                  try {
                    ctx.layout.selectPanel(PANEL_ID)
                  } catch {
                    // Ignore: the panel registration itself is still live.
                  }
                }
                return { ok: false, error: message }
              }
              await new Promise(resolve => setTimeout(resolve, 50))
            }
          }
          return { ok: false, error: 'timeout' }
        }

        const copyText = async (text) => {
          try {
            await navigator.clipboard.writeText(text)
            return true
          } catch {
            return false
          }
        }

        const sessionPath = (path, action) => {
          const invoke = ctx.remote?.session?.openWorkspacePath
          if (typeof invoke !== 'function') return Promise.resolve({ ok: false, error: { message: 'native open unavailable' } })
          return invoke(action === undefined ? { path } : { path, action }, new AbortController().signal)
        }

        const fileAction = async (kind, file) => {
          const path = file.path
          try {
            if (kind === 'preview') return openDocument(path)
            if (kind === 'float') return openPreview(path, 'float')
            if (kind === 'open') {
              const result = await sessionPath(path)
              return result?.ok === true ? {} : { error: result?.error?.message ?? 'open failed' }
            }
            if (kind === 'reveal') {
              const result = await sessionPath(path, 'reveal')
              return result?.ok === true ? {} : { error: result?.error?.message ?? 'reveal failed' }
            }
            if (kind === 'download') {
              const link = document.createElement('a')
              link.href = routeUrl(`api/dsh-library/download?path=${encodeURIComponent(path)}`)
              link.rel = 'noopener'
              document.body.appendChild(link)
              link.click()
              link.remove()
              return { notice: t('notice.downloaded') }
            }
            if (kind === 'copyPath') {
              return (await copyText(path)) ? { notice: t('notice.copied') } : { error: 'clipboard unavailable' }
            }
            if (kind === 'copyLink') {
              const id = sessionId()
              const link = id === undefined
                ? path
                : `dsh-resource://file/session/${encodeURIComponent(String(id))}/${path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').split('/').map(segment => encodeURIComponent(segment).replace(/%3A/gi, ':')).join('/')}`
              return (await copyText(link)) ? { notice: t('notice.copied') } : { error: 'clipboard unavailable' }
            }
            if (kind === 'copyMarkdown') {
              const answer = await requestJson(`api/dsh-library/text?path=${encodeURIComponent(path)}`, { method: 'GET' })
              if (answer?.ok !== true) return { error: answer?.error?.message ?? 'read failed' }
              const copied = await copyText(answer.text)
              if (!copied) return { error: 'clipboard unavailable' }
              return { notice: answer.truncated === true ? t('notice.copiedTruncated') : t('notice.copied') }
            }
            if (kind === 'favorite') {
              const answer = await requestJson('api/dsh-library/favorite', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ path, favorite: file.favorite !== true }),
              })
              if (answer?.ok !== true) return { error: answer?.error?.message ?? 'favorite failed' }
              return { notice: answer.favorite === true ? t('file.favoriteOn') : t('file.favoriteOff') }
            }
            if (kind === 'info') {
              const answer = await requestJson(`api/dsh-library/meta?path=${encodeURIComponent(path)}`, { method: 'GET' })
              if (answer?.ok !== true) return { error: answer?.error?.message ?? 'meta failed' }
              return { kind: 'info', info: answer }
            }
            return { error: `unknown action ${kind}` }
          } catch (error) {
            return { error: error?.message ?? String(error) }
          }
        }

        const list = () => requestJson('api/dsh-library/tree', { method: 'GET' })
        const organize = taskPath => requestJson('api/dsh-library/organize', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskPath }),
        })
        const injectedLibrary = () => ({ list, openPreview, openDocument, renderOffice, organize, fileAction, createTask, goHome })

        ctx.slots.inject('sidebar.session.action', () => ctx.slots.register({
          name: 'sidebar.session.action',
          id: 'dsh-new-task',
          locale: NS,
          inject: () => ({ createTask }),
        }, NewTaskAction))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: injectedLibrary,
        }, LibraryPanel))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          locale: NS,
          label: () => t('panel.label'),
          inject: () => ({ goHome }),
        }, LibraryIcon))

        ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register({
          name: 'sidebar.right.tab.document.actions',
          id: 'dsh-library',
          locale: NS,
          inject: injectedLibrary,
        }, LibraryDocActions))
      },
    }
  },
})

