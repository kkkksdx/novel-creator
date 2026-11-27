/** 极简模板替换：{{name}} → 值。缺值直接报错，不静默留空 */
export function render(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = vars[key];
    if (value === undefined) throw new Error(`提示词变量缺失：${key}`);
    return String(value);
  });
}

/** 渲染后仍在的 {{x}} 视为未替换，用于测试与自检 */
export function hasUnresolvedPlaceholder(text: string): boolean {
  return /\{\{\w+\}\}/.test(text);
}
