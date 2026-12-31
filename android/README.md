# 余量 Android v5.0.4 · 三栏版

财务数据检查、累计消费和净存款归因参考 Windows v3.2.15，计算入口在 `mobile-insights.js`。

消费退款沿用 Windows v3.2.14 的可选 `purchaseRefunds` 字段。共用计算在 `refunds.js`，登记入口位于「统计」页。

账户、还款和余额录入使用本地 SVG。微信和支付宝来自 Simple Icons，银行与还款标志沿用 Windows 版的本地品牌资源。

首页录余额与查询三项财务明细，统计按日期查看，最右侧「我的」管理同步、备份、偏好和更新。账务写入入口仅每日余额。早期布局文档与 focus 资源只供历史对照。

在 yuliang-releases/android 运行 `node prepare.cjs`，输入默认指向工作区 .android-release-work/windows-source-323/yuliang-source-v3.2.3-public/build。日常消费卡互转和存取统计按 Windows v3.2.12 的口径实现，逻辑在 `transfer-accounting.js`。

在工作区使用 powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build-preview.ps1。脚本使用本地 SDK 36、D8 和 JDK，生成独立包 cn.yuliang.finance.triopreview3，采用一次性本地证书。重建会产生不同证书和 APK 摘要。不要用于覆盖安装。测试依赖 Node、Playwright、Chrome、原 Windows 构建输入和三栏交付/old 中的旧 Android 基线。先构建再运行所有 test-*.cjs 和 node test-payment-inbox.cjs --ui。详细步骤见三栏交付/验收报告.md。

历史预览包 3.3.28-trio.3 输出到三栏交付/轻简版。余额面板关闭 Android 文本操作菜单，保留金额全选。月度状态内联，微信、支付宝使用本地 Simple Icons。
## 旧版本记录
# 余量 Android v3.3.27

网页资源位于 `android/www`。Android Gradle 工程位于 `android/android`，构建时将网页资源打包到 APK 的 `assets/www`。

从 Windows v3.2.3 源码工程重新生成网页资源时，先运行 Windows 工程的 `node prepare.cjs`，再从本目录运行 `node prepare.cjs "<Windows v3.2.3 工程的 build 目录>"`。

每日余额录入中的微信和支付宝矢量标志内置于 APK，来自 [Simple Icons v15.0.0](https://github.com/simple-icons/simple-icons/tree/15.0.0/icons)。

还款准备功能参考 Windows v3.2.4 的 `workflow-insights.js`，通过 Android 的 `next-month-repayment.js` 增量集成。

报销和特殊支出的计算参考 Windows v3.2.9，通过 Android 的 `spending-reconciliation.js` 增量集成。

使用 JDK 17、Gradle 8.11.1 和 Android SDK 36，在 `android/android` 中运行 `gradle :app:assembleRelease`。安装包需使用历史发布签名才能覆盖安装旧版。

Android 应用从 android-updates 分支读取根目录 android-update.json。发布 APK 后更新该清单，写入 schema（1）、version、size、sha256 和 notes。

## 总览页分行验收

依据 v3.3.22 手机截图检查摘要卡和「需要关注」的断行。

- 本月收入副标题「固定待收 ¥ 4,100.00」按标签和完整金额分组，窄屏可让金额整体换行。
- 本月消费副标题把「截至 12-08」和「余额估算」作为两个完整短语排列，空间不足时整组换行。
- 工资、团队低保的待分配说明按用途和金额分组，右侧合计金额和操作箭头留出独立空间。
- 用截图中的示例、长用途、较大金额和负数复核。覆盖 320–393 px 和 135% 放大，检查币符、正负号、日期、小数位与状态词的完整性。
