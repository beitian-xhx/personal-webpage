---
title: "时光相册 · 个人摄影站点"
description: "一个用 Astro 搭建的静态摄影作品站点，支持深色模式与响应式画廊，是我学习前端内容路由与构建优化的练习作品。"
date: "2026-06-15"
slug: "photo-journal-web"
categories: []
tags: ["Web 开发", "个人项目", "Astro", "Tailwind CSS", "Markdown", "摄影"]
image: "/img/article-covers/photo-journal-web.svg"
gradient:
  a: "#0f4c5c"
  b: "#5fbdb0"
hidden: true
toc: true
comments: false
license: false
---

## 项目简介

这是一个用来放摄影作品的静态站点，也是我练习内容驱动建站的一个小项目。文章和图集都用 Markdown 来管，构建的时候自动生成对应页面，后面加新照片不用反复去改模板。

## 做完以后的收获

整个项目跑下来，主要是把 Astro 的内容集合（Content Collections）和路由生成摸清楚了；顺带用 Tailwind 搭了一套响应式网格和深浅主题，把静态站从本地构建到自动部署的流程也完整走了一遍。

## 在展馆拍一张照片

后来我给[作品宇宙里的光影暗房]({{< relref "/page/hall" >}}?exhibit=photo)也放了一台相机。打开取景器，走到顺眼的角度按下快门，拍出来的画面会直接显在相机背面，离开展馆前还可以保存到本机。
