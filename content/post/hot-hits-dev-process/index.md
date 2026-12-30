---
title: 从海外热点到公众号文章
slug: hot-hits-dev-process
description: 从抓海外热点、接 LLM、防事实幻觉，到做出一套带人工审核的中文公众号出稿流水线——记录 Hot Hits 桌面应用的完整开发过程，含全部工具与踩坑详解。
date: 2026-08-14T10:00:00+08:00
image: ''
categories:
  - 桌面应用
  - 效率工具
  - 个人项目
tags:
  - Electron
  - React
  - TypeScript
  - AI 写作
  - 开发记录
links:
  - title: 代码仓库
    website: https://github.com/beitian-xhx/Hot-hits
---

之前想做一个能自动出稿的小工具：把 YouTube、国际新闻这些海外热点收进来，转成本土化的中文公众号底稿，每天批量出 1–3 篇。刚开始我还以为核心就是接个 LLM 让它帮我写，真做起来才发现，最费劲的压根不是「怎么写」，而是「怎么让它别瞎编」，以及「怎么把审核真正卡住」。中间折腾的地方比写核心逻辑还多，趁记得清楚整理一遍，工具清单放最后。

## 一、先把海外内容抓下来

第一步得解决来源问题。最早打算 Reddit 和 YouTube 两条路一起走，结果 Reddit 官方 API 要人工审批，免费档还限制非商用，干脆放弃了。YouTube Data API v3 每天有 1 万配额，`videos.list` 和 `commentThreads.list` 各只占 1 配额，日常跑完全够用。后面又补了 Google News RSS（免 key）和 GDELT DOC 2.0（免 key，不过有每 5 秒 1 次的硬限速）当新闻源。

用 YouTube 接口时很快发现个问题：它的 `mostPopular` 从 2025 年起明显偏向音乐、影视和游戏，想追综合热点只能走 `search.list`（独立限额每天 100 次），或者按新闻频道定向去抓。最后我选了频道模式，填上一串新闻频道 ID（像 BBC、Reuters、Al Jazeera 这些），顺着 `channels → playlistItems → videos + commentThreads` 拉下来，直接把频道最新上传当选题池。

另一个绕不开的问题是网络。国内直连 YouTube 本身就不通，外部请求必须走应用内代理：用 Electron 的 `net.fetch`（走的 Chromium 网络栈）配 `session.setProxy({mode:'fixed_servers', proxyRules})`，填个简写的 `127.0.0.1:7890` 就会自动转成 `http=...;https=...`。如果误用了 Node 原生 fetch，它默认不跟着系统代理走，跑起来就是一片超时。

## 二、接模型时，接口协议也得挨个试

LLM 走的是 OpenCode Go，Base URL 是 `https://opencode.ai/zen/go/v1`。麻烦在于同一家的不同模型协议并不一样：`deepseek-v4-flash` 这批走 `/chat/completions`，`gpt-5.6-luna` 走 `/responses`，返回的响应结构不同，只能分别做解析。

Base URL 在测试时也被我各种填错——填官网首页的、多带了 `/chat/completions` 的、漏写 `/v1` 的，404 和授权失败轮番报过一遍。后来干脆做了自动补 `/v1` 和旧配置迁移，超时时间也拉到 180 秒并加上自动重试，这才消停。180 秒是拿真实出稿试出来的：一篇 1800–2600 字的稿子，模型单次生成确实要跑一阵，超时设短了就会频繁报「网络请求失败」。

## 三、最难的还是「别让它瞎编」

模型刚接通那一版，跑出来的效果其实挺吓人：文章读着倒是很顺，但里面的数字、日期、人名有一大半都是模型自己编的。公众号稿子要是事实出错，发出去基本就白忙活了。

想了一阵才琢磨明白：**不能让 LLM 自己决定哪些是事实**。于是我在写作之前硬插了一个 extract 阶段，先把来源文本里确定性的信息（数字、日期、姓名、引语）抽出来做成一张 `factList` 素材卡，顺便算个 `factsHash`，后面所有扩写步骤都只能围着这张卡写。程序还会加一道硬核对：标题里出现的数字必须都在事实清单里，不然直接丢弃。机器检查也分成了两档——事实 diff、敏感词、事实哈希对不上，直接拦住「批准出稿」；字数和小节数则只给警告，不卡死流程。

## 四、从「能出稿」到「能真正审核」

把文章生成出来其实只算开头，真正花时间的是后面的审核流程。每篇草稿都要走过一整条状态机：`collected → scored → selected → material → expanded → formatted → deai → machine_checked → human_review → approved/rejected → bundle_exported`。每一步都留记录，而且只要人工改过内容，状态就会自动退回 `human_review` 重跑一遍检查。

这部分有不少隐蔽问题，都是后面做 Reviewer 复查时一个个翻出来的：

- 调度器写好了却忘了挂载，定时任务压根没触发过；
- IPC 入口没做校验，renderer 传过来什么就信什么；
- JSON 文件损坏时会静默清空，后来改成了原子写入（tmp + rename）配 `schemaVersion` 迁移；
- 事实检查不够严，正文里被改动过的数字漏查了；
- 单个任务报错会把整批拖垮，加上批次状态推导（`partial_failed` / `empty`）后，失败的那一条可以单独重试。

界面也跟着实际用起来的感受改了几轮：把 `alert / prompt / confirm` 全换成了页内状态提示；版本历史从「全文预览」改成了真正的逐行 diff；驳回理由会持久化存下来，下次让模型重写时直接当成最高优先级要求塞进去。另外还加了一道「去 AI 味」的检查，把「值得一提」「赋能」「闭环」这类套话词直接 lint 掉。

## 五、把整条流程串起来看

`YouTube/Google News/GDELT → 代理抓取（net.fetch）→ 评分去重（跨批次）→ 选题 1–3 篇 → 素材卡（factList + factsHash）→ LLM 扩写 1800–2600 字 → 排版 → 去 AI 味 → 机器检查 → 人工审核（approve/reject/regenerate）→ 导出出稿包（定稿 MD + 配图需求 JSON/MD）`

工程上有一点我一直坚持了下来：业务逻辑不引第三方运行时依赖，存储就用 JSON 文件加 Node 原生模块（`fs/promises`、`crypto`、`node:test`），49 项自动化测试全走 fake transport，不发真实网络请求。最后用 electron-builder 打包成 `Hot Hits.exe`，填上自己的 API key 就能实际出稿，整条链路已经在本地跑通过。

## 六、工具清单

| 工具 | 用途 | 下载链接 |
| --- | --- | --- |
| Node.js | 运行环境 | https://nodejs.org/ |
| Electron | 桌面应用框架 | https://www.electronjs.org/ |
| electron-vite | 构建工具链 | https://electron-vite.org/ |
| React | 界面 | https://react.dev/ |
| TypeScript | 类型与工程化 | https://www.typescriptlang.org/ |
| Zustand | 状态管理 | https://github.com/pmndrs/zustand |
| OpenCode Go | LLM 套餐 | https://opencode.ai/auth |
| YouTube Data API v3 | 视频源 | https://developers.google.com/youtube/v3 |
| Google News RSS | 新闻源 | https://news.google.com/ |
| GDELT DOC 2.0 | 新闻源 | https://www.gdeltproject.org/ |
| electron-builder | 打包 EXE | https://www.electron.build/ |

## 结尾

整个项目做完回头想，其实最有收获的是把分工理顺了：**生成交给 AI，事实交给程序，判断留给人**。AI 用来扩写和理顺表达，程序负责把事实清单锁住、跑完机器检查，最后能不能发永远由人来拍板。这样既省了大半力气，也不用把内容准确性赌在一个随时可能产生幻觉的模型身上。
