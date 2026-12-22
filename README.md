# 《理解分析》第二版 · 简体中文修订本

[在线阅读](https://mrchaofan.github.io/understanding_analysis/)　·　[下载离线 HTML](https://raw.githubusercontent.com/mrchaofan/understanding_analysis/main/index.html)　·　[查看校审记录和校注](校审记录.md)　·　[查看分章稿件](chapters/)

下载并用浏览器打开 `index.html` 即可离线阅读。书中包括 8 章、55 节、467 个习题标题、25 条参考文献和 404 条中英对照索引。整页截图、原页对照面板和 PDF 均未嵌入。书首用文字与几何示意图重新排版。

- 阅读页每次只渲染当前章，顶部进度条显示本章进度。其余章节以文本保存在同一个 HTML 里，离线也能切章。
- 电脑端使用目录或章末链接切章。滚轮和触控板只在当前章内滚动。
- 手机读到章末，直接在正文上继续向上滑动，或在页尾下拉。看到“松开进入”和下一章标题后松手。轻拉后松手会回弹，拉回原处可取消。开启系统的“减少动态效果”可关闭动画。
- 点击目录中的章名或节名可直接跳转，点击章名旁的箭头可展开或收起该章目录。也可使用章末的链接，或在章末按 Page Down、在章首按 Page Up 切章。
- 侧栏的“全书关键词”可跨章搜索，浏览器自带的查找只搜索当前章。正文中的引用编号和索引中的页码可以点击，浏览器的后退键可返回原处。
- 侧栏可输入原书的印刷页码。印刷本中的空白页会提示改用相邻页码。跨页段落一般按起始页定位。
- 61 幅插图和图表保留原有图内标记，点击可放大。宽公式可以横向滑动。页首按钮可调整字号和切换夜间模式。
- 书中标明“校注”的内容由本次审校补充。原书图 4.7 的字母误植已在图注与相邻校注中说明。

## 版本依据

Stephen Abbott 著，*Understanding Analysis* 第二版，2016 年第 2 次印刷修订本，DOI 10.1007/978-1-4939-2712-8。以所给 320 页 PDF 为准，借助同版 EPUB 提取结构和公式。先分章编译初稿，再对读中英文、核查数学内容和术语、回查原书疑点，最后从分章稿生成 HTML。分章稿的英语字段与数学组共用标记，部分公式内的说明词和连接词已译成中文。

审校范围及独立出版终审的边界见[校审记录](校审记录.md)。其中有每一章的复核统计、译文修订举例、44 条校注及书内链接。

## 文件

| 路径 | 用途 |
| --- | --- |
| [chapters/00.json](chapters/00.json) | 书前信息、前言、致谢与目录 |
| [chapters/](chapters/) 中的 01.json 至 08.json | 八章的当前中英文段落、公式、图注与定位信息 |
| [chapters/09.json](chapters/09.json) 和 [chapters/10.json](chapters/10.json) | 参考文献和中英索引 |
| [review/](review/) | 按章记录复核结论和修改字段 |
| [assets/](assets/) | 插图、MathML 缓存、KaTeX 程序、字体和授权文本 |
| [scripts/](scripts/) | HTML 模板、排版样式、浏览器交互、构建与核验脚本 |

## 再次生成

正文修改 `zh`，前后附录和图注修改 `html`，编校说明修改 `erratum`。记录的 `page` 从 PDF 封面算起，第一页为 1。正文中 `【1】`、`【2】` 等依次指向同一条记录的 `math` 数组。每个标记在中英文里各出现一次，顺序可根据语序调整。`tex` 表示行内公式，`display` 表示独立公式。

只改译文时，使用 Python 3 标准库即可离线生成和验证。

```sh
python3 scripts/build.py
python3 scripts/verify.py
```

如果修改了 TeX，先用与当前资源相同版本的 KaTeX 刷新缓存。

```sh
npm install --no-save katex@0.19.1
node scripts/render.cjs
python3 scripts/build.py
python3 scripts/verify.py
```

若要与原 PDF 再次核对索引的 613 个跳转页码，可在装有 PyMuPDF 的环境中传入原文件路径。

```sh
python3 scripts/verify.py "Understanding Analysis.pdf"
```

可选的浏览器测试会在离线环境中检查切章、回弹、目录、检索、历史记录、公式和插图。测试默认使用 macOS 版 Microsoft Edge，其他环境可用 `BROWSER_PATH` 指定 Chromium 内核浏览器的可执行文件。

```sh
npm install --no-save playwright-core@1.66.1
node scripts/test-reader.cjs
```

## 更新网站

GitHub Pages 从 `gh-pages` 分支的根目录发布。更新章稿后，按上面的步骤生成并核验 HTML，提交变更并推送到 `main`。再运行以下命令，即可把已提交的 `index.html` 发布到网站。重复执行时，内容相同会跳过推送。

```sh
sh scripts/publish.sh
```
