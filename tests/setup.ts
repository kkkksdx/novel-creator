/**
 * 测试全局 setUp：把运行日志关掉、并把目录挪到临时位置。
 *
 * 不加这一步，跑测试会把真实数据写进 `data/logs/`——第一次接日志时就发生过，
 * 用真实项目的日志目录混进了一堆来自 `tests/*.test.ts` 的假错误，排查时反而误导。
 */
process.env.LOG_ENABLED = 'false';
process.env.LOG_LEVEL = 'error';
process.env.LOG_DIR = `${process.env.TEMP ?? '/tmp'}/novel-creator-test-logs`;
