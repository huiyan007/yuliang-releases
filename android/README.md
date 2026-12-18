# 余量 Android v3.3.26

网页资源位于 `android/www`。Android Gradle 工程位于 `android/android`，构建时将网页资源打包到 APK 的 `assets/www`。

从 Windows v3.2.3 源码工程重新生成网页资源时，先运行 Windows 工程的 `node prepare.cjs`，再从本目录运行 `node prepare.cjs "<Windows v3.2.3 工程的 build 目录>"`。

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
