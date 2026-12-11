# 和梵高一起画画

在《星夜》里绕一颗星画一道弧。抬手后，“梵高”会沿着这道弧的走向，在附近添上一笔。每一轮由人和程序各画一笔。可以在手机上继续画、放大看笔触，或把合画保存成 PNG。

**[打开画室](https://createwithhao.github.io/app-studio-van-gogh/)** · [从空白画布开始](https://createwithhao.github.io/app-studio-van-gogh/#blank) · [研发复盘与下一位艺术家](./DEVELOPMENT.md)

## 进入画室

- 从《星夜》《麦田与柏树》《向日葵》《阿尔勒的卧室》《鸢尾花》《橄榄树》中任选一幅。每幅画有 12 个从图像取出的颜色，也可以借用其他作品的色板。
- 手指轻点或拖动即可绘画。用户和程序共用厚涂、短触和旋纹笔刷。程序会沿笔势附近挑选回应位置，并结合那里的底色与作品色板调出颜料。“撤销”会一起收回双方的一笔。
- 在专注模式用双指缩放、移动，点“画笔”即可换色和保存。电脑上可用滚轮缩放，按住空格拖动画布。点“还原全图”可返回完整构图。原标签页刷新可以恢复画稿，长期留存请导出 PNG。
- 点“播放配乐”开始听，点曲名旁的 ⓘ 查看当前录音的演奏资料、来源和授权。音乐按需加载。

## 在本地运行

下载仓库后，在项目目录启动静态服务器。

```sh
python3 -m http.server 8000
```

在浏览器打开 [本地画室](http://localhost:8000/)。画布、画作和音乐都由静态文件提供。笔刷与接笔逻辑使用 Canvas 2D，在浏览器内运行，无需模型服务或 API 密钥。

## 素材与参考

画作信息见大都会艺术博物馆、纽约现代艺术博物馆、伦敦国家美术馆及芝加哥艺术博物馆的馆藏页。每幅作品的链接、图像及色板记录在[画作清单](./artworks.js)。搭档头像取自[《戴草帽的自画像》](https://www.metmuseum.org/art/collection/search/436532)。

六份配乐使用公有领域或 CC0 录音，保留完整乐曲或乐章。[配乐清单](./music-tracks.js)逐项列出作品、演奏资料、授权证据和原始录音。

手机界面参考了 Tayasui Sketches 对画布和工具的安排。笔刷设计研究了 p5.brush 的纹理和 Harmony 的程序化绘画思路。项目中的笔刷与回应算法见[实现代码](./brush.js)。[Tayasui Sketches](https://www.tayasui.com/sketches/help/-basics-.html) · [p5.brush](https://github.com/acamposuribe/p5.brush) · [Harmony](https://github.com/mrdoob/harmony)
