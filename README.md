# ResearchMap

ResearchMap 是个人科研与组会工作台。研究地图、自由画布、离线放映和场次归档共用同一组资料。仓库自带的项目仅使用合成示例。

## 启动

需要 Node.js 22.15 或更新版本。克隆仓库后，在仓库根目录启动。

```sh
npm run dev
```

浏览器打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)。应用没有运行时 npm 依赖，启动时构建到 `dist/` 并从本机提供静态文件。固定使用同一地址、端口和浏览器配置文件可继续访问原有 IndexedDB 工作区。应用资源在本机提供，使用时无需互联网。

需要其它端口时，设置 `RESEARCHMAP_PORT` 后再启动。只构建静态文件可运行 `npm run build`。派生的构建文件与本机工作区数据都在仓库源文件之外。

如果当前环境无法访问回环端口，运行 `npm run build` 后，可在 Chrome 或 Edge 中直接打开 `dist/ResearchMap.html`。这份单文件版无需启动服务。请从同一路径打开，以便继续使用对应的浏览器数据。原 HTTP 地址和单文件版各有独立工作区，已有资料可以通过 ZIP 备份迁移。

`npm run build` 也会生成可直接离线放映的 `dist/ResearchMap-Motion.html`。它使用合成资料演示 HTML 动效。第 2 页按下一步揭示正文，第 4 页按下一步跟随研究节点和连线，第 5 页按下一步绘制曲线。网页编辑器的页面设置可选择景深推进，对象设置可选择遮罩揭示或图表描绘。启用低性能模式时，仍可按相同顺序推进内容。

## 使用流程

1. **维护地图。** 在研究地图新增项目、主题和条目。论文可填 DOI、章节、分割、数据域、指标分母和证据性质。在条目详情创建引用、同题对照或研究决策关系。主题图可定位直接关联，时间线可切换个人研究日期与发表日期。
2. **迁移资料。** 通过「导入与备份」选择所需的 Markdown、结构化 JSON 或工程目录。目录导入只读取 `papers/Sources.md` 以及 `research/`、`notes/`、`experiments/` 下的 Markdown。导入前列出新增与已匹配项，保留现有条目上的手工改动。论文原件、其他附件和旧报告可单独登记。
3. **准备汇报。** 新建六页科研模板，或从封面开始。地图与资料卡片可以插入指定页面。双击元素可进入文字属性，按住 Shift 可多选。右侧面板应用尺寸、样式、内容、动画与地图聚焦设置。拖动左侧缩略图可重排。可用同一页副本测试共享元素跨页过渡。
4. **演讲与归档。** 排练用于试播和计时。「开始汇报」冻结草稿及引用的媒体，形成待确认场次。结束后填写结论与行动项。已归档场次可回放或复制；中途退出的场次可从历史继续。旧 PDF 或 PPTX 可按原件补录。
5. **离线交付。** 组员版 HTML 文件只包含所选演示内容，自用版保留演讲备注和来源链接。导出后可在 Chrome 或 Edge 直接打开。按方向键或空格推进，按 B 黑屏。演讲者视图可单独打开观众窗；浏览器须允许弹出窗口。要发静态 PDF，可点「打印讲义」并在浏览器中另存为 PDF。
6. **换机与恢复。** 导出 ZIP 整库备份。恢复先检查媒体散列、版本和资料引用，确认后才替换当前工作区。本机存储空间由浏览器管理，超过配额或出现多标签冲突时会显示未保存状态，仍可导出当前内容。

### JSON 导入约定

`items` 至少提供 `title` 和 `kind`。可选字段有 `id`、`identifier`、`summary`、`date`、`publication`、`venue`、`source`、`locator`、`evidence`、`domain`、`split`、`denominator`。日期接受年、月和日三种精度。关系通过导入批次内的临时 `id` 相连。

```json
{
  "items": [
    { "id": "a", "kind": "paper", "title": "合成论文 A" },
    { "id": "b", "kind": "question", "title": "研究问题 B" }
  ],
  "relations": [
    { "from": "a", "to": "b", "kind": "inspiration", "note": "供研究设计参考" }
  ]
}
```

条目类型有 `paper`、`question`、`dataset`、`protocol`、`experiment`、`decision`。关系类型有 `citation`、`extension`、`baseline`、`data`、`comparison`、`inspiration`、`validation`。

## 验证

```sh
npm test
npm run test:browser
```

浏览器测试使用 Chrome、Edge 或 Chromium Headless Shell，可用环境变量 `CHROMIUM_PATH` 指定路径。覆盖双视图、资料入稿、备注编辑、正式汇报、归档刷新后可读和单文件 HTML 独立播放。组件还测试归档快照、ZIP 完整性、动画编排和组员版内容边界。

### PPTX 技术验证

`scripts/probe-pptx.mjs` 使用 PptxGenJS 生成一页验收稿，含中文文本、形状、一张图片、内嵌数据工作簿的双系列折线图和原生表格。可在启用 npm 网络的环境临时安装 `pptxgenjs@4.0.1`，或通过 `PPTXGENJS_BUNDLE` 指定同版本官方浏览器 bundle，然后执行 `npm run probe:pptx -- probe.pptx`。

正式接入网页导出前，需要在桌面 PowerPoint 打开、修改数据和单元格、保存并重开，确认中英文排版和原生对象行为。单文件 HTML 是当前可用的演示交付格式。PPTX 导入及协同同步属于后续范围。

## 设计参考

可编辑对象的验证参考 PPT Master，主题预览参考 Frontend Slides，演讲者视图参考归藏 PPT，网页编辑交互参考 Dashi PPT。工作台代码独立实现。 [PPT Master](https://github.com/hugohe3/ppt-master) · [Frontend Slides](https://github.com/zarazhangrui/frontend-slides) · [归藏 PPT](https://github.com/op7418/guizang-ppt-skill) · [Dashi PPT](https://github.com/chuspeeism/dashi-ppt-skill)
